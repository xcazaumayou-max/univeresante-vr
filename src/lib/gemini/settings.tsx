"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { buildGeminiModelUrl, GEMINI_MODEL } from "@/lib/gemini/config";
import {
  GROQ_MODELS_URL,
  GROQ_PRIMARY_MODEL,
  type AiProvider,
} from "@/lib/ai/provider";

export const GEMINI_STORAGE_KEY = "univeresante_vr_gemini_settings_v1";

export const GEMINI_MODELS = [
  {
    id: GEMINI_MODEL,
    label: "Gemini 3.5 Flash-Lite",
    badge: "Recommandé",
    description:
      "Modèle rapide et gratuit Google AI Studio, idéal en complément de Groq notamment pour les très longs PDF.",
  },
  {
    id: "gemini-1.5-flash",
    label: "Gemini 1.5 Flash",
    badge: "Compatibilité",
    description:
      "Modèle de repli compatible pour l'extraction et le test de prompts.",
  },
] as const;

export type GeminiModelId = (typeof GEMINI_MODELS)[number]["id"];

export interface GeminiSettings {
  /** Fournisseur IA par défaut : "groq" (recommandé) ou "gemini" */
  provider: AiProvider;
  /** Clé API Google Gemini (stockée uniquement dans localStorage) */
  apiKey: string;
  model: GeminiModelId;
  lastVerifiedAt: string | null;
  /** Clé API Groq (stockée uniquement dans localStorage) */
  groqApiKey: string;
  groqLastVerifiedAt: string | null;
}

export interface GeminiTestResult {
  ok: boolean;
  message: string;
  modelName?: string;
}

interface GeminiContextValue {
  settings: GeminiSettings;
  hydrated: boolean;
  /** True dès qu'au moins une clé IA (Groq ou Google Gemini) est configurée */
  isConfigured: boolean;
  isGeminiConfigured: boolean;
  isGroqConfigured: boolean;
  /** Fournisseur effectivement actif au regard des clés renseignées */
  effectiveProvider: AiProvider;
  saveSettings: (next: Partial<GeminiSettings>) => void;
  clearApiKey: () => void;
  clearGroqApiKey: () => void;
  testConnection: (
    apiKey?: string,
    model?: GeminiModelId
  ) => Promise<GeminiTestResult>;
  testGroqConnection: (groqApiKey?: string) => Promise<GeminiTestResult>;
}

const DEFAULT_SETTINGS: GeminiSettings = {
  provider: "groq",
  apiKey: "",
  model: GEMINI_MODEL,
  lastVerifiedAt: null,
  groqApiKey: "",
  groqLastVerifiedAt: null,
};

const GeminiContext = createContext<GeminiContextValue | undefined>(undefined);

export function GeminiProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<GeminiSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(GEMINI_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GeminiSettings>;
        const validModel = GEMINI_MODELS.some((m) => m.id === parsed.model)
          ? (parsed.model as GeminiModelId)
          : DEFAULT_SETTINGS.model;
        const geminiKey = typeof parsed.apiKey === "string" ? parsed.apiKey : "";
        const groqKey =
          typeof parsed.groqApiKey === "string" ? parsed.groqApiKey : "";

        // Si un utilisateur existant avait déjà une clé Gemini sans préférence sauvegardée
        // et sans clé Groq, on garde "gemini" par défaut jusqu'à ce qu'il ajoute Groq.
        const resolvedProvider: AiProvider =
          parsed.provider === "groq" || parsed.provider === "gemini"
            ? parsed.provider
            : groqKey.trim()
            ? "groq"
            : geminiKey.trim()
            ? "gemini"
            : "groq";

        setSettings({
          provider: resolvedProvider,
          apiKey: geminiKey,
          model: validModel,
          lastVerifiedAt:
            typeof parsed.lastVerifiedAt === "string"
              ? parsed.lastVerifiedAt
              : null,
          groqApiKey: groqKey,
          groqLastVerifiedAt:
            typeof parsed.groqLastVerifiedAt === "string"
              ? parsed.groqLastVerifiedAt
              : null,
        });
      }
    } catch {
      // Ignore les erreurs de parsing localStorage
    } finally {
      setHydrated(true);
    }
  }, []);

  const saveSettings = useCallback((partial: Partial<GeminiSettings>) => {
    setSettings((prev) => {
      const next: GeminiSettings = {
        ...prev,
        ...partial,
        apiKey:
          partial.apiKey !== undefined ? partial.apiKey.trim() : prev.apiKey,
        groqApiKey:
          partial.groqApiKey !== undefined
            ? partial.groqApiKey.trim()
            : prev.groqApiKey,
      };
      try {
        window.localStorage.setItem(GEMINI_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore les erreurs de quota / navigation privée
      }
      return next;
    });
  }, []);

  const clearApiKey = useCallback(() => {
    saveSettings({
      apiKey: "",
      lastVerifiedAt: null,
    });
  }, [saveSettings]);

  const clearGroqApiKey = useCallback(() => {
    saveSettings({
      groqApiKey: "",
      groqLastVerifiedAt: null,
    });
  }, [saveSettings]);

  const testConnection = useCallback(
    async (
      keyOverride?: string,
      modelOverride?: GeminiModelId
    ): Promise<GeminiTestResult> => {
      const keyToTest = (keyOverride ?? settings.apiKey).trim();
      const modelToTest = modelOverride ?? settings.model;

      if (!keyToTest) {
        return {
          ok: false,
          message: "Veuillez saisir une clé API Google Gemini avant de tester.",
        };
      }

      try {
        const endpoint = buildGeminiModelUrl("info", keyToTest, modelToTest);

        const response = await fetch(endpoint, {
          method: "GET",
          headers: {
            Accept: "application/json",
          },
        });

        const payload = (await response.json().catch(() => ({}))) as {
          displayName?: string;
          name?: string;
          error?: { message?: string; status?: string };
        };

        if (!response.ok) {
          const rawMessage = payload.error?.message ?? "";
          if (response.status === 400 || response.status === 403) {
            return {
              ok: false,
              message:
                "Clé API invalide ou non autorisée. Vérifiez votre clé dans Google AI Studio.",
            };
          }
          if (response.status === 429) {
            return {
              ok: false,
              message:
                "Quota temporairement atteint sur cette clé Gemini. Réessayez dans quelques instants.",
            };
          }
          return {
            ok: false,
            message:
              rawMessage ||
              `Erreur de connexion à l'API Gemini (HTTP ${response.status}).`,
          };
        }

        const now = new Date().toISOString();
        saveSettings({
          apiKey: keyToTest,
          model: modelToTest,
          lastVerifiedAt: now,
        });

        return {
          ok: true,
          message: `Connexion Google Gemini établie avec succès (${payload.displayName ?? modelToTest}).`,
          modelName: payload.displayName ?? modelToTest,
        };
      } catch {
        return {
          ok: false,
          message:
            "Impossible de joindre Google AI Studio. Vérifiez votre connexion internet.",
        };
      }
    },
    [saveSettings, settings.apiKey, settings.model]
  );

  const testGroqConnection = useCallback(
    async (groqKeyOverride?: string): Promise<GeminiTestResult> => {
      const keyToTest = (groqKeyOverride ?? settings.groqApiKey).trim();

      if (!keyToTest) {
        return {
          ok: false,
          message: "Veuillez saisir une clé API Groq avant de tester.",
        };
      }

      try {
        const response = await fetch(GROQ_MODELS_URL, {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${keyToTest}`,
          },
        });

        const payload = (await response.json().catch(() => ({}))) as {
          data?: Array<{ id?: string }>;
          error?: { message?: string };
        };

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            return {
              ok: false,
              message:
                "Clé API Groq invalide ou révoquée. Vérifiez votre clé sur console.groq.com/keys.",
            };
          }
          if (response.status === 429) {
            return {
              ok: false,
              message:
                "Quota temporairement atteint sur cette clé Groq. Réessayez dans quelques secondes.",
            };
          }
          return {
            ok: false,
            message:
              payload.error?.message ||
              `Erreur de connexion à l'API Groq (HTTP ${response.status}).`,
          };
        }

        const availableIds = (payload.data ?? []).map((m) => m.id ?? "");
        const hasPrimary = availableIds.includes(GROQ_PRIMARY_MODEL);
        const now = new Date().toISOString();

        saveSettings({
          groqApiKey: keyToTest,
          groqLastVerifiedAt: now,
        });

        return {
          ok: true,
          message: hasPrimary
            ? `Connexion Groq établie avec succès (${GROQ_PRIMARY_MODEL} disponible).`
            : `Connexion Groq établie avec succès (${availableIds.length} modèles disponibles).`,
          modelName: GROQ_PRIMARY_MODEL,
        };
      } catch {
        return {
          ok: false,
          message:
            "Impossible de joindre l'API Groq (api.groq.com). Vérifiez votre connexion internet.",
        };
      }
    },
    [saveSettings, settings.groqApiKey]
  );

  const isGeminiConfigured = Boolean(settings.apiKey.trim());
  const isGroqConfigured = Boolean(settings.groqApiKey.trim());
  const isConfigured = isGroqConfigured || isGeminiConfigured;
  const effectiveProvider: AiProvider =
    settings.provider === "groq"
      ? isGroqConfigured || !isGeminiConfigured
        ? "groq"
        : "gemini"
      : isGeminiConfigured || !isGroqConfigured
      ? "gemini"
      : "groq";

  const value = useMemo<GeminiContextValue>(
    () => ({
      settings,
      hydrated,
      isConfigured,
      isGeminiConfigured,
      isGroqConfigured,
      effectiveProvider,
      saveSettings,
      clearApiKey,
      clearGroqApiKey,
      testConnection,
      testGroqConnection,
    }),
    [
      settings,
      hydrated,
      isConfigured,
      isGeminiConfigured,
      isGroqConfigured,
      effectiveProvider,
      saveSettings,
      clearApiKey,
      clearGroqApiKey,
      testConnection,
      testGroqConnection,
    ]
  );

  return (
    <GeminiContext.Provider value={value}>{children}</GeminiContext.Provider>
  );
}

export function useGeminiSettings() {
  const ctx = useContext(GeminiContext);
  if (!ctx) {
    throw new Error(
      "useGeminiSettings doit être utilisé dans un GeminiProvider"
    );
  }
  return ctx;
}
