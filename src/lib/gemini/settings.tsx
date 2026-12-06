"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export const GEMINI_STORAGE_KEY = "univeresante_vr_gemini_settings_v1";

export const GEMINI_MODELS = [
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    badge: "Recommandé",
    description: "Modèle rapide et gratuit Google AI Studio, recommandé pour l'analyse ECOS.",
  },
  {
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    badge: "Secours",
    description: "Modèle de secours pour les comptes disposant encore de l'accès 2.5 Flash.",
  },
  {
    id: "gemini-1.5-flash",
    label: "Gemini 1.5 Flash",
    badge: "Compatibilité",
    description: "Modèle de repli compatible pour l'extraction et le test de prompts.",
  },
] as const;

export type GeminiModelId = (typeof GEMINI_MODELS)[number]["id"];

export interface GeminiSettings {
  apiKey: string;
  model: GeminiModelId;
  lastVerifiedAt: string | null;
}

export interface GeminiTestResult {
  ok: boolean;
  message: string;
  modelName?: string;
}

interface GeminiContextValue {
  settings: GeminiSettings;
  hydrated: boolean;
  isConfigured: boolean;
  saveSettings: (next: Partial<GeminiSettings>) => void;
  clearApiKey: () => void;
  testConnection: (apiKey?: string, model?: GeminiModelId) => Promise<GeminiTestResult>;
}

const DEFAULT_SETTINGS: GeminiSettings = {
  apiKey: "",
  model: "gemini-3.5-flash-lite",
  lastVerifiedAt: null,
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
        const isLegacyDefault =
          parsed.model === "gemini-2.5-flash" && !parsed.lastVerifiedAt;
        const validModel =
          !isLegacyDefault &&
          GEMINI_MODELS.some((m) => m.id === parsed.model)
            ? (parsed.model as GeminiModelId)
            : DEFAULT_SETTINGS.model;

        setSettings({
          apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
          model: validModel,
          lastVerifiedAt:
            typeof parsed.lastVerifiedAt === "string"
              ? parsed.lastVerifiedAt
              : null,
        });
      }
    } catch {
      // Ignore les erreurs de parsing localStorage
    } finally {
      setHydrated(true);
    }
  }, []);

  const persist = useCallback((next: GeminiSettings) => {
    setSettings(next);
    try {
      window.localStorage.setItem(GEMINI_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore les erreurs de quota/navigation privée
    }
  }, []);

  const saveSettings = useCallback(
    (partial: Partial<GeminiSettings>) => {
      setSettings((prev) => {
        const next: GeminiSettings = {
          ...prev,
          ...partial,
          apiKey:
            partial.apiKey !== undefined ? partial.apiKey.trim() : prev.apiKey,
        };
        try {
          window.localStorage.setItem(GEMINI_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
    },
    []
  );

  const clearApiKey = useCallback(() => {
    persist({
      ...settings,
      apiKey: "",
      lastVerifiedAt: null,
    });
  }, [persist, settings]);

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
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          modelToTest
        )}?key=${encodeURIComponent(keyToTest)}`;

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
          message: `Connexion établie avec succès (${payload.displayName ?? modelToTest}).`,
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

  const value = useMemo<GeminiContextValue>(
    () => ({
      settings,
      hydrated,
      isConfigured: Boolean(settings.apiKey.trim()),
      saveSettings,
      clearApiKey,
      testConnection,
    }),
    [settings, hydrated, saveSettings, clearApiKey, testConnection]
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
