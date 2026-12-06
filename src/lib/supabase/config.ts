export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

  const isConfigured =
    Boolean(url) &&
    Boolean(anonKey) &&
    url.startsWith("https://") &&
    !url.includes("votre-projet-id") &&
    !anonKey.includes("votre-cle-publique");

  return {
    url,
    anonKey,
    isConfigured,
  };
}

export const PREVIEW_COOKIE_NAME = "univeresante_preview_mode";
