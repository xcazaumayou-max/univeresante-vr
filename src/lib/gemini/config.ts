/**
 * Constante unique centralisant le modèle Google Gemini utilisé dans toute
 * l'application UNIVEReSANTE VR (Générateur STECOS, Analyse ECOS, Promptothèque, Paramètres).
 */
export const GEMINI_MODEL = "gemini-3.5-flash-lite" as const;

export const GEMINI_FALLBACK_MODELS = [
  GEMINI_MODEL,
  "gemini-1.5-flash",
] as const;

export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta";

/**
 * Construit l'URL officielle Google Gemini (`models/gemini-3.5-flash-lite`).
 */
export function buildGeminiModelUrl(
  action: "generateContent" | "info",
  apiKey: string,
  model: string = GEMINI_MODEL
): string {
  const encodedModel = encodeURIComponent(model);
  const encodedKey = encodeURIComponent(apiKey.trim());
  if (action === "info") {
    return `${GEMINI_API_BASE_URL}/models/${encodedModel}?key=${encodedKey}`;
  }
  return `${GEMINI_API_BASE_URL}/models/${encodedModel}:generateContent?key=${encodedKey}`;
}
