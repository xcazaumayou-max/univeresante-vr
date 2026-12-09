import {
  buildGeminiModelUrl,
  GEMINI_FALLBACK_MODELS,
  GEMINI_MODEL,
} from "@/lib/gemini/config";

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
 * Seuil à partir duquel un document extrait est considéré comme « très long »
 * pour prioriser Google Gemini s'il est configuré (Groq gratuit ≈ 8 000 TPM).
 */
export const LONG_DOCUMENT_CHAR_THRESHOLD = 14_000;

/**
 * Limite de troncature propre du contenu utilisateur lorsque l'appel passe sur Groq
 * afin d'éviter les erreurs HTTP 429 (quota 8 000 tokens/minute sur le palier gratuit).
 */
export const GROQ_DEFAULT_MAX_USER_CHARS = 12_000;

export interface AiExecutionMeta {
  provider: AiProvider;
  providerLabel: string;
  modelUsed: string;
  failoverFrom?: AiProvider;
  truncatedForGroq?: boolean;
}

export interface UnifiedAiCallParams {
  /** Fournisseur par défaut choisi par l'utilisateur dans Paramètres */
  provider: AiProvider;
  groqApiKey?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  systemPrompt?: string;
  /** Prompt système allégé optionnel pour Groq (préserve le budget de 8 000 TPM) */
  groqSystemPrompt?: string;
  userPrompt: string;
  /** Longueur maximale du prompt utilisateur si l'appel passe sur Groq */
  groqMaxUserChars?: number;
  /**
   * Pour l'import de très longs PDF dans Base ECOS & Analyse :
   * priorise Google Gemini si sa clé est renseignée et que le texte dépasse le seuil.
   */
  preferGeminiForLongInput?: boolean;
  longInputThresholdChars?: number;
  /** Active le mode JSON structuré (Groq response_format / Gemini responseMimeType) */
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
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyProviderError(
  status: number,
  message: string
): ProviderAttemptError {
  const lower = message.toLowerCase();

  const isInvalidKey =
    status === 401 ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid api key") ||
    lower.includes("invalid_api_key") ||
    lower.includes("authentication failed");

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
  };
}

function truncateTextCleanlyForGroq(
  text: string,
  maxChars: number
): { text: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }
  // Coupe sur un saut de ligne ou un espace proche pour ne pas couper un mot
  const slice = text.slice(0, maxChars);
  const lastBreak = Math.max(slice.lastIndexOf("\n\n"), slice.lastIndexOf(". "));
  const cleanCut =
    lastBreak > maxChars * 0.75 ? slice.slice(0, lastBreak + 1) : slice;
  return {
    text: `${cleanCut.trim()}\n\n[... texte tronqué proprement à ${cleanCut.length} caractères pour respecter le quota gratuit Groq (8 000 tokens/min) ...]`,
    truncated: true,
  };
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
    response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(buildBody(params.jsonMode)),
    });
  } catch {
    return {
      ok: false,
      error: classifyProviderError(
        503,
        "Impossible de joindre l'API Groq. Vérifiez votre connexion internet."
      ),
    };
  }

  let payload = (await response.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string; code?: string; type?: string };
  };

  // Si le modèle Groq refuse `response_format: { type: "json_object" }` (HTTP 400),
  // on retente immédiatement sans ce paramètre tout en conservant l'instruction JSON du prompt.
  if (
    !response.ok &&
    response.status === 400 &&
    params.jsonMode &&
    (payload.error?.message ?? "").toLowerCase().includes("json")
  ) {
    try {
      response = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(buildBody(false)),
      });
      payload = (await response.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        error?: { message?: string; code?: string; type?: string };
      };
    } catch {
      // Laisse tomber dans la gestion d'erreur normale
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

    // Passe au modèle de secours Groq si le modèle est indisponible ou surchargé
    const hasNext = i < GROQ_FALLBACK_MODELS.length - 1;
    if (!hasNext || (!res.error.isModelUnavailable && !res.error.isOverloadOrQuota)) {
      return { ok: false, error: res.error };
    }
  }

  return { ok: false, error: lastError };
}

async function callGeminiSingleModel(params: {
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
  const endpoint = buildGeminiModelUrl("generateContent", params.apiKey, params.model);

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
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      error: classifyProviderError(
        503,
        "Impossible de joindre Google AI Studio. Vérifiez votre connexion internet."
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

  return { ok: true, text, modelUsed: params.model };
}

async function callGeminiChain(params: {
  apiKey: string;
  preferredModel?: string;
  systemPrompt?: string;
  userPrompt: string;
  jsonMode: boolean;
  temperature: number;
  maxTokens: number;
}): Promise<
  | { ok: true; text: string; modelUsed: string }
  | { ok: false; error: ProviderAttemptError }
> {
  const chain: string[] = [];
  if (params.preferredModel) chain.push(params.preferredModel);
  for (const m of [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS]) {
    if (!chain.includes(m)) chain.push(m);
  }

  let lastError: ProviderAttemptError = classifyProviderError(
    503,
    "Aucun modèle Google Gemini disponible."
  );

  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    const res = await callGeminiSingleModel({
      apiKey: params.apiKey,
      model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      jsonMode: params.jsonMode,
      temperature: params.temperature,
      maxTokens: params.maxTokens,
    });

    if (res.ok) return res;

    lastError = res.error;
    if (res.error.isInvalidKey) {
      return { ok: false, error: res.error };
    }

    const hasNext = i < chain.length - 1;
    // Sur surcharge 503 / high demand / modèle indisponible, tente le modèle de secours
    if (!hasNext || (!res.error.isModelUnavailable && !res.error.isOverloadOrQuota)) {
      return { ok: false, error: res.error };
    }
  }

  return { ok: false, error: lastError };
}

function formatReadableError(
  provider: AiProvider,
  error: ProviderAttemptError
): string {
  const label = AI_PROVIDER_LABELS[provider];
  if (error.isInvalidKey) {
    return `Clé API ${label} invalide ou expirée. Vérifiez votre clé dans l'onglet Paramètres.`;
  }
  if (error.isOverloadOrQuota) {
    return `${label} est temporairement surchargé ou le quota gratuit est atteint (${error.message}). Renseignez une seconde clé (Groq ou Gemini) dans Paramètres pour activer la bascule automatique.`;
  }
  return `Erreur ${label} : ${error.message}`;
}

/**
 * Service d'appel IA unifié pour toute l'application UNIVEReSANTE VR
 * (Générateur STECOS, Analyse d'annales ECOS, Promptothèque IA).
 *
 * - Supporte Groq (`openai/gpt-oss-120b` + secours `llama-3.3-70b-versatile`, `qwen/qwen3.8-27b`)
 *   et Google Gemini (`gemini-3.5-flash-lite`).
 * - Bascule automatique (failover) sur l'autre fournisseur en cas d'erreur 503 / 429 / "high demand",
 *   ou réessai unique après 2 secondes si un seul fournisseur est configuré.
 * - Priorise Google Gemini pour les très longs PDF (si configuré) et tronque proprement
 *   le texte si l'appel passe sur Groq (limite 8 000 tokens/min en palier gratuit).
 */
export async function callUnifiedAi(
  params: UnifiedAiCallParams
): Promise<UnifiedAiResult> {
  const groqKey = (params.groqApiKey ?? "").trim();
  const geminiKey = (params.geminiApiKey ?? "").trim();
  const hasGroq = Boolean(groqKey);
  const hasGemini = Boolean(geminiKey);

  if (!hasGroq && !hasGemini) {
    throw new Error(
      "Aucune clé API IA n'est configurée. Renseignez une clé gratuite Groq ou Google Gemini dans l'onglet Paramètres."
    );
  }

  const threshold = params.longInputThresholdChars ?? LONG_DOCUMENT_CHAR_THRESHOLD;
  const isLongInput =
    Boolean(params.preferGeminiForLongInput) &&
    params.userPrompt.length > threshold;

  let primary: AiProvider;
  let secondary: AiProvider | null = null;

  if (isLongInput && hasGemini) {
    primary = "gemini";
    secondary = hasGroq ? "groq" : null;
  } else if (params.provider === "groq") {
    primary = hasGroq ? "groq" : "gemini";
    secondary = hasGroq && hasGemini ? "gemini" : null;
  } else {
    primary = hasGemini ? "gemini" : "groq";
    secondary = hasGemini && hasGroq ? "groq" : null;
  }

  const temperature = params.temperature ?? 0.3;
  const maxTokens = params.maxTokens ?? 16384;
  const jsonMode = Boolean(params.jsonMode);
  const groqMaxChars = params.groqMaxUserChars ?? GROQ_DEFAULT_MAX_USER_CHARS;

  const invokeProvider = async (
    target: AiProvider
  ): Promise<
    | { ok: true; text: string; modelUsed: string; truncated?: boolean }
    | { ok: false; error: ProviderAttemptError }
  > => {
    if (target === "groq") {
      return callGroqChain({
        apiKey: groqKey,
        systemPrompt: params.groqSystemPrompt ?? params.systemPrompt,
        userPrompt: params.userPrompt,
        maxUserChars: groqMaxChars,
        jsonMode,
        temperature,
        maxTokens,
      });
    }
    return callGeminiChain({
      apiKey: geminiKey,
      preferredModel: params.geminiModel ?? GEMINI_MODEL,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      jsonMode,
      temperature,
      maxTokens,
    });
  };

  // 1. Tentative sur le fournisseur principal
  const firstAttempt = await invokeProvider(primary);
  if (firstAttempt.ok) {
    return {
      text: firstAttempt.text,
      provider: primary,
      providerLabel: AI_PROVIDER_LABELS[primary],
      modelUsed: firstAttempt.modelUsed,
      truncatedForGroq: firstAttempt.truncated,
    };
  }

  // 2. Si erreur de surcharge / quota (503, 429, "high demand") :
  //    a) bascule automatique sur l'autre fournisseur si configuré
  //    b) sinon, réessaie une fois après 2 secondes
  if (firstAttempt.error.isOverloadOrQuota) {
    if (secondary) {
      const failoverAttempt = await invokeProvider(secondary);
      if (failoverAttempt.ok) {
        return {
          text: failoverAttempt.text,
          provider: secondary,
          providerLabel: AI_PROVIDER_LABELS[secondary],
          modelUsed: failoverAttempt.modelUsed,
          failoverFrom: primary,
          truncatedForGroq: failoverAttempt.truncated,
        };
      }
      // Si les deux fournisseurs sont surchargés, on remonte un message clair
      throw new Error(
        `Surcharge sur ${AI_PROVIDER_LABELS[primary]} puis échec de la bascule sur ${AI_PROVIDER_LABELS[secondary]} : ${failoverAttempt.error.message}`
      );
    }

    // Un seul fournisseur configuré -> réessai unique après 2 secondes
    await sleep(2000);
    const retryAttempt = await invokeProvider(primary);
    if (retryAttempt.ok) {
      return {
        text: retryAttempt.text,
        provider: primary,
        providerLabel: AI_PROVIDER_LABELS[primary],
        modelUsed: retryAttempt.modelUsed,
        truncatedForGroq: retryAttempt.truncated,
      };
    }
    throw new Error(formatReadableError(primary, retryAttempt.error));
  }

  // 3. Si le modèle principal a échoué pour une autre raison non-clé mais qu'un autre fournisseur est dispo
  if (!firstAttempt.error.isInvalidKey && secondary) {
    const failoverAttempt = await invokeProvider(secondary);
    if (failoverAttempt.ok) {
      return {
        text: failoverAttempt.text,
        provider: secondary,
        providerLabel: AI_PROVIDER_LABELS[secondary],
        modelUsed: failoverAttempt.modelUsed,
        failoverFrom: primary,
        truncatedForGroq: failoverAttempt.truncated,
      };
    }
  }

  throw new Error(formatReadableError(primary, firstAttempt.error));
}

export function formatAiModelBadge(meta: AiExecutionMeta): string {
  const base = `${meta.providerLabel} · ${meta.modelUsed}`;
  return meta.failoverFrom ? `${base} (bascule auto)` : base;
}
