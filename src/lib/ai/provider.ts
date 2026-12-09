import { buildGeminiModelUrl, GEMINI_MODEL } from "@/lib/gemini/config";

export type AiProvider = "groq" | "gemini";

export const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
export const GROQ_CONSOLE_KEYS_URL = "https://console.groq.com/keys";

export const GROQ_PRIMARY_MODEL = "openai/gpt-oss-120b" as const;
export const GROQ_FALLBACK_MODELS = [
  GROQ_PRIMARY_MODEL,
  "llama-3.3-70b-versatile",
  "qwen/qwen3.8-27b",
] as const;

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  groq: "Groq",
  gemini: "Google Gemini",
};

/**
 * Limite de troncature propre du contenu utilisateur lorsque l'appel bascule sur Groq
 * (~18 000 caractères maximum) afin de respecter le plafond gratuit de tokens/minute (429).
 */
export const GROQ_DEFAULT_MAX_USER_CHARS = 18_000;
export const LONG_DOCUMENT_CHAR_THRESHOLD = 18_000;

/** Délai maximal (ms) avant de considérer Google Gemini en dépassement de délai */
const GEMINI_TIMEOUT_MS = 45_000;
const GROQ_TIMEOUT_MS = 45_000;

export interface AiExecutionMeta {
  provider: AiProvider;
  providerLabel: string;
  modelUsed: string;
  /** True dès que la réponse a été produite par Groq (clé Gemini absente ou erreur/indisponibilité Gemini) */
  fallbackUsed: boolean;
  /** Motif précis en français affiché dans l'annotation visible en cas de passage sur Groq */
  fallbackReason?: string;
  failoverFrom?: AiProvider;
  truncatedForGroq?: boolean;
}

export interface UnifiedAiCallParams {
  /** Conservé pour rétrocompatibilité ; la priorité stricte reste Google Gemini puis bascule Groq */
  provider?: AiProvider;
  groqApiKey?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  systemPrompt?: string;
  /** Prompt système allégé optionnel lorsque l'appel bascule sur Groq */
  groqSystemPrompt?: string;
  userPrompt: string;
  /** Longueur maximale du texte transmis à Groq (~18 000 car.) */
  groqMaxUserChars?: number;
  preferGeminiForLongInput?: boolean;
  longInputThresholdChars?: number;
  /** Active la sortie structurée JSON (Gemini responseMimeType / Groq response_format) */
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export interface UnifiedAiResult extends AiExecutionMeta {
  text: string;
}

interface ProviderAttemptError {
  status: number;
  message: string;
  isInvalidKey: boolean;
  isOverloadOrQuota: boolean;
  isModelUnavailable: boolean;
  isTimeout: boolean;
  isNetworkError: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyProviderError(
  status: number,
  message: string,
  extra?: { isTimeout?: boolean; isNetworkError?: boolean }
): ProviderAttemptError {
  const lower = message.toLowerCase();
  const isTimeout = Boolean(extra?.isTimeout);
  const isNetworkError = Boolean(extra?.isNetworkError);

  const isInvalidKey =
    !isTimeout &&
    !isNetworkError &&
    (status === 401 ||
      (status === 403 && !lower.includes("quota")) ||
      lower.includes("api key not valid") ||
      lower.includes("api_key_invalid") ||
      lower.includes("invalid api key") ||
      lower.includes("invalid_api_key") ||
      lower.includes("authentication failed"));

  const isOverloadOrQuota =
    !isInvalidKey &&
    (status === 429 ||
      status === 503 ||
      status === 529 ||
      lower.includes("high demand") ||
      lower.includes("overloaded") ||
      lower.includes("rate limit") ||
      lower.includes("rate_limit") ||
      lower.includes("too many requests") ||
      lower.includes("tokens per minute") ||
      lower.includes("request too large") ||
      lower.includes("quota") ||
      lower.includes("resource_exhausted") ||
      lower.includes("temporarily unavailable"));

  const isModelUnavailable =
    !isInvalidKey &&
    (status === 404 ||
      lower.includes("model_not_found") ||
      lower.includes("model not found") ||
      lower.includes("decommissioned") ||
      lower.includes("no longer available") ||
      lower.includes("not found") ||
      lower.includes("not supported") ||
      lower.includes("deprecated") ||
      lower.includes("does not exist") ||
      (lower.includes("models/") && (status === 400 || status === 403)));

  return {
    status,
    message,
    isInvalidKey,
    isOverloadOrQuota,
    isModelUnavailable,
    isTimeout,
    isNetworkError,
  };
}

/**
 * Construit un motif explicite en français expliquant pourquoi l'appel a basculé sur Groq.
 */
function buildGeminiFallbackReason(error: ProviderAttemptError): string {
  const lower = error.message.toLowerCase();

  if (error.isTimeout) {
    return "Délai d'attente Google Gemini dépassé.";
  }
  if (error.isNetworkError) {
    return "Google Gemini injoignable (erreur réseau).";
  }
  if (error.isInvalidKey) {
    return `Clé API Google Gemini invalide ou refusée (erreur ${error.status || 401}).`;
  }
  if (
    error.status === 429 ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit")
  ) {
    return "Quota Google Gemini dépassé (erreur 429).";
  }
  if (
    error.status === 503 ||
    error.status === 529 ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("temporarily unavailable")
  ) {
    return "Google Gemini temporairement saturé (erreur 503 / high demand).";
  }
  if (error.status === 404 || error.isModelUnavailable) {
    return `Modèle Google Gemini (${GEMINI_MODEL}) introuvable ou indisponible (erreur 404).`;
  }
  if (error.status >= 500) {
    return `Erreur serveur Google Gemini (erreur ${error.status}).`;
  }
  return `Erreur Google Gemini (${error.message}).`;
}

function buildGroqErrorReason(error: ProviderAttemptError): string {
  if (error.isTimeout) {
    return "Délai d'attente Groq dépassé.";
  }
  if (error.isNetworkError) {
    return "API Groq injoignable (erreur réseau).";
  }
  if (error.isInvalidKey) {
    return "Clé API Groq invalide ou expirée.";
  }
  if (error.status === 429 || error.isOverloadOrQuota) {
    return `Quota ou surcharge Groq (HTTP ${error.status || 429} : ${error.message}).`;
  }
  return error.message;
}

function truncateTextCleanlyForGroq(
  text: string,
  maxChars: number
): { text: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }
  const slice = text.slice(0, maxChars);
  const lastBreak = Math.max(slice.lastIndexOf("\n\n"), slice.lastIndexOf(". "));
  const cleanCut =
    lastBreak > maxChars * 0.75 ? slice.slice(0, lastBreak + 1) : slice;
  return {
    text: `${cleanCut.trim()}\n\n[... texte tronqué proprement à ${cleanCut.length} caractères pour respecter la limite gratuite de tokens/minute de Groq ...]`,
    truncated: true,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGroqSingleModel(params: {
  apiKey: string;
  model: string;
  systemPrompt?: string;
  userPrompt: string;
  jsonMode: boolean;
  temperature: number;
  maxTokens: number;
}): Promise<
  | { ok: true; text: string; modelUsed: string }
  | { ok: false; error: ProviderAttemptError }
> {
  const messages: Array<{ role: "system" | "user"; content: string }> = [];
  if (params.systemPrompt?.trim()) {
    messages.push({ role: "system", content: params.systemPrompt.trim() });
  }
  messages.push({ role: "user", content: params.userPrompt });

  const buildBody = (useJsonObjectFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: params.model,
      messages,
      temperature: params.temperature,
      max_tokens: Math.min(params.maxTokens, 8192),
    };
    if (useJsonObjectFormat) {
      body.response_format = { type: "json_object" };
    }
    return body;
  };

  let response: Response;
  try {
    response = await fetchWithTimeout(
      GROQ_API_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(buildBody(params.jsonMode)),
      },
      GROQ_TIMEOUT_MS
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      error: classifyProviderError(
        503,
        isAbort
          ? "Délai d'attente dépassé sur l'API Groq."
          : "Impossible de joindre l'API Groq. Vérifiez votre connexion internet.",
        { isTimeout: isAbort, isNetworkError: !isAbort }
      ),
    };
  }

  let payload = (await response.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string; code?: string; type?: string };
  };

  if (
    !response.ok &&
    response.status === 400 &&
    params.jsonMode &&
    (payload.error?.message ?? "").toLowerCase().includes("json")
  ) {
    try {
      response = await fetchWithTimeout(
        GROQ_API_URL,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${params.apiKey}`,
          },
          body: JSON.stringify(buildBody(false)),
        },
        GROQ_TIMEOUT_MS
      );
      payload = (await response.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        error?: { message?: string; code?: string; type?: string };
      };
    } catch {
      // Laisse la gestion d'erreur normale prendre le relais
    }
  }

  if (!response.ok) {
    const rawMsg =
      payload.error?.message || `Erreur API Groq (HTTP ${response.status}).`;
    return {
      ok: false,
      error: classifyProviderError(response.status, rawMsg),
    };
  }

  const text = (payload.choices?.[0]?.message?.content ?? "").trim();
  if (!text) {
    return {
      ok: false,
      error: classifyProviderError(
        500,
        `Groq (${params.model}) a renvoyé une réponse vide.`
      ),
    };
  }

  return { ok: true, text, modelUsed: params.model };
}

async function callGroqChain(params: {
  apiKey: string;
  systemPrompt?: string;
  userPrompt: string;
  maxUserChars: number;
  jsonMode: boolean;
  temperature: number;
  maxTokens: number;
}): Promise<
  | { ok: true; text: string; modelUsed: string; truncated: boolean }
  | { ok: false; error: ProviderAttemptError }
> {
  const { text: safeUserPrompt, truncated } = truncateTextCleanlyForGroq(
    params.userPrompt,
    params.maxUserChars
  );

  let lastError: ProviderAttemptError = classifyProviderError(
    503,
    "Aucun modèle Groq n'a pu répondre."
  );

  for (let i = 0; i < GROQ_FALLBACK_MODELS.length; i++) {
    const model = GROQ_FALLBACK_MODELS[i];
    const res = await callGroqSingleModel({
      apiKey: params.apiKey,
      model,
      systemPrompt: params.systemPrompt,
      userPrompt: safeUserPrompt,
      jsonMode: params.jsonMode,
      temperature: params.temperature,
      maxTokens: params.maxTokens,
    });

    if (res.ok) {
      return {
        ok: true,
        text: res.text,
        modelUsed: res.modelUsed,
        truncated,
      };
    }

    lastError = res.error;
    if (res.error.isInvalidKey) {
      return { ok: false, error: res.error };
    }

    const hasNext = i < GROQ_FALLBACK_MODELS.length - 1;
    if (
      !hasNext ||
      (!res.error.isModelUnavailable &&
        !res.error.isOverloadOrQuota &&
        !res.error.isTimeout)
    ) {
      return { ok: false, error: res.error };
    }
  }

  return { ok: false, error: lastError };
}

async function callGeminiPrimary(params: {
  apiKey: string;
  systemPrompt?: string;
  userPrompt: string;
  jsonMode: boolean;
  temperature: number;
  maxTokens: number;
}): Promise<
  | { ok: true; text: string; modelUsed: string }
  | { ok: false; error: ProviderAttemptError }
> {
  const endpoint = buildGeminiModelUrl(
    "generateContent",
    params.apiKey,
    GEMINI_MODEL
  );

  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [{ text: params.userPrompt }],
      },
    ],
    generationConfig: {
      temperature: params.temperature,
      maxOutputTokens: params.maxTokens,
      ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (params.systemPrompt?.trim()) {
    body.systemInstruction = {
      parts: [{ text: params.systemPrompt.trim() }],
    };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      GEMINI_TIMEOUT_MS
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      error: classifyProviderError(
        503,
        isAbort
          ? "Délai d'attente Google Gemini dépassé."
          : "Google Gemini injoignable (erreur réseau).",
        { isTimeout: isAbort, isNetworkError: !isAbort }
      ),
    };
  }

  const payload = (await response.json().catch(() => ({}))) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    error?: { message?: string; status?: string };
  };

  if (!response.ok) {
    const rawMsg =
      payload.error?.message ||
      `Erreur API Google Gemini (HTTP ${response.status}).`;
    return {
      ok: false,
      error: classifyProviderError(response.status, rawMsg),
    };
  }

  const text =
    payload.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim() ?? "";

  if (!text) {
    return {
      ok: false,
      error: classifyProviderError(
        500,
        "Google Gemini a renvoyé une réponse vide."
      ),
    };
  }

  return { ok: true, text, modelUsed: GEMINI_MODEL };
}

/**
 * Service d'appel IA unifié pour UNIVEReSANTE VR
 * (Générateur d'ECOS STECOS, Import/Analyse de documents ECOS, Promptothèque IA).
 *
 * Règle stricte de priorité et de transparence :
 * 1. Utilise TOUJOURS Google Gemini (`gemini-3.5-flash-lite`) en priorité si une clé Gemini est configurée.
 * 2. Bascule automatiquement sur Groq (`openai/gpt-oss-120b`, secours `llama-3.3-70b-versatile` / `qwen/qwen3.8-27b`)
 *    dès qu'aucune clé Gemini n'est renseignée OU que Gemini échoue (erreur réseau, surcharge 503 / high demand,
 *    quota 429, erreur serveur 500, modèle introuvable 404 ou délai dépassé).
 * 3. Tronque proprement le texte (~18 000 car. max) lorsque l'appel passe sur Groq.
 * 4. Retourne `fallbackUsed: true` et `fallbackReason` en français clair dès que Groq est utilisé.
 */
export async function callUnifiedAi(
  params: UnifiedAiCallParams
): Promise<UnifiedAiResult> {
  const geminiKey = (params.geminiApiKey ?? "").trim();
  const groqKey = (params.groqApiKey ?? "").trim();
  const hasGemini = Boolean(geminiKey);
  const hasGroq = Boolean(groqKey);

  if (!hasGemini && !hasGroq) {
    throw new Error(
      "Aucune clé API IA n'est configurée. Renseignez une clé Google Gemini (prioritaire) et/ou une clé Groq de secours dans l'onglet Paramètres."
    );
  }

  const temperature = params.temperature ?? 0.3;
  const maxTokens = params.maxTokens ?? 16384;
  const jsonMode = Boolean(params.jsonMode);
  const groqMaxChars = params.groqMaxUserChars ?? GROQ_DEFAULT_MAX_USER_CHARS;

  // Cas 1 : Aucune clé Gemini renseignée -> passage direct sur Groq avec annotation transparente
  if (!hasGemini && hasGroq) {
    const groqRes = await callGroqChain({
      apiKey: groqKey,
      systemPrompt: params.groqSystemPrompt ?? params.systemPrompt,
      userPrompt: params.userPrompt,
      maxUserChars: groqMaxChars,
      jsonMode,
      temperature,
      maxTokens,
    });

    if (groqRes.ok) {
      return {
        text: groqRes.text,
        provider: "groq",
        providerLabel: AI_PROVIDER_LABELS.groq,
        modelUsed: groqRes.modelUsed,
        fallbackUsed: true,
        fallbackReason: "Clé API Google Gemini non renseignée.",
        truncatedForGroq: groqRes.truncated,
      };
    }

    // Si seul Groq est configuré et temporairement saturé, réessaie une fois après 2s
    if (groqRes.error.isOverloadOrQuota) {
      await sleep(2000);
      const retryGroq = await callGroqChain({
        apiKey: groqKey,
        systemPrompt: params.groqSystemPrompt ?? params.systemPrompt,
        userPrompt: params.userPrompt,
        maxUserChars: groqMaxChars,
        jsonMode,
        temperature,
        maxTokens,
      });
      if (retryGroq.ok) {
        return {
          text: retryGroq.text,
          provider: "groq",
          providerLabel: AI_PROVIDER_LABELS.groq,
          modelUsed: retryGroq.modelUsed,
          fallbackUsed: true,
          fallbackReason: "Clé API Google Gemini non renseignée.",
          truncatedForGroq: retryGroq.truncated,
        };
      }
      throw new Error(
        `Échec de l'appel IA — Google Gemini : Clé API non renseignée. | Groq : ${buildGroqErrorReason(
          retryGroq.error
        )}`
      );
    }

    throw new Error(
      `Échec de l'appel IA — Google Gemini : Clé API non renseignée. | Groq : ${buildGroqErrorReason(
        groqRes.error
      )}`
    );
  }

  // Cas 2 : Clé Google Gemini renseignée -> Priorité #1 à Google Gemini (gemini-3.5-flash-lite)
  const geminiAttempt = await callGeminiPrimary({
    apiKey: geminiKey,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    jsonMode,
    temperature,
    maxTokens,
  });

  if (geminiAttempt.ok) {
    return {
      text: geminiAttempt.text,
      provider: "gemini",
      providerLabel: AI_PROVIDER_LABELS.gemini,
      modelUsed: geminiAttempt.modelUsed,
      fallbackUsed: false,
    };
  }

  const geminiReason = buildGeminiFallbackReason(geminiAttempt.error);

  // Bascule automatique vers Groq dès que Gemini échoue et qu'une clé Groq est configurée
  if (hasGroq) {
    const groqFallback = await callGroqChain({
      apiKey: groqKey,
      systemPrompt: params.groqSystemPrompt ?? params.systemPrompt,
      userPrompt: params.userPrompt,
      maxUserChars: groqMaxChars,
      jsonMode,
      temperature,
      maxTokens,
    });

    if (groqFallback.ok) {
      return {
        text: groqFallback.text,
        provider: "groq",
        providerLabel: AI_PROVIDER_LABELS.groq,
        modelUsed: groqFallback.modelUsed,
        fallbackUsed: true,
        fallbackReason: geminiReason,
        failoverFrom: "gemini",
        truncatedForGroq: groqFallback.truncated,
      };
    }

    // Les deux fournisseurs ont échoué : message regroupant la cause pour chacun
    throw new Error(
      `Échec sur les deux fournisseurs IA — Google Gemini : ${geminiReason} | Groq : ${buildGroqErrorReason(
        groqFallback.error
      )}`
    );
  }

  // Aucune clé Groq de secours : sur surcharge Gemini, on tente un réessai unique après 2 secondes
  if (geminiAttempt.error.isOverloadOrQuota) {
    await sleep(2000);
    const retryGemini = await callGeminiPrimary({
      apiKey: geminiKey,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      jsonMode,
      temperature,
      maxTokens,
    });
    if (retryGemini.ok) {
      return {
        text: retryGemini.text,
        provider: "gemini",
        providerLabel: AI_PROVIDER_LABELS.gemini,
        modelUsed: retryGemini.modelUsed,
        fallbackUsed: false,
      };
    }
    const retryReason = buildGeminiFallbackReason(retryGemini.error);
    throw new Error(
      `Google Gemini : ${retryReason} | Groq : Aucune clé Groq de secours configurée dans Paramètres.`
    );
  }

  throw new Error(
    `Google Gemini : ${geminiReason} | Groq : Aucune clé Groq de secours configurée dans Paramètres.`
  );
}

export function formatAiModelBadge(meta: AiExecutionMeta): string {
  const base = `${meta.providerLabel} · ${meta.modelUsed}`;
  return meta.fallbackUsed ? `${base} (secours)` : base;
}

/**
 * Retourne le texte d'annotation complet en français uniquement lorsqu'une bascule
 * sur Groq a eu lieu (retourne null si la réponse provient de Google Gemini).
 */
export function formatGroqFallbackNotice(
  meta?: AiExecutionMeta | null
): string | null {
  if (!meta || !meta.fallbackUsed) return null;
  const reason =
    meta.fallbackReason || "Google Gemini temporairement indisponible.";
  const suffix = meta.truncatedForGroq
    ? " (texte source tronqué à ~18 000 car. pour le palier gratuit Groq)"
    : "";
  return `Généré via Groq (${meta.modelUsed}) — Raison : ${reason}${suffix}`;
}
