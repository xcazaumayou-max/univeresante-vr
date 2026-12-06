"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig, PREVIEW_COOKIE_NAME } from "@/lib/supabase/config";
import type { Profile } from "@/types/database";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  supabaseConfigured: boolean;
  isPreviewMode: boolean;
  refreshProfile: () => Promise<void>;
  updateLocalProfile: (partial: Partial<Profile>) => void;
  enterPreviewMode: () => void;
  signOut: () => Promise<void>;
}

const DEMO_PROFILE: Profile = {
  id: "preview-local-user",
  email: "dr.demo@univeresante-vr.fr",
  full_name: "Dr. Camille Laurent",
  role: "enseignant",
  institution: "Faculté de Médecine — Mode Aperçu",
  specialty: "Pédagogie Médicale & Simulation VR",
  avatar_url: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readPreviewCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split("; ")
    .some((cookie) => cookie === `${PREVIEW_COOKIE_NAME}=1`);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isConfigured } = getSupabaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  const fetchProfile = useCallback(async (authUser: User) => {
    const supabase = createClient();
    if (!supabase) return;

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as Profile);
      return;
    }

    // Fallback si le profil n'est pas encore créé (ex: script SQL non exécuté)
    setProfile({
      id: authUser.id,
      email: authUser.email ?? "",
      full_name:
        (authUser.user_metadata?.full_name as string | undefined) ??
        authUser.email?.split("@")[0] ??
        "Utilisateur",
      role:
        (authUser.user_metadata?.role as Profile["role"] | undefined) ??
        "enseignant",
      institution:
        (authUser.user_metadata?.institution as string | undefined) ?? null,
      specialty:
        (authUser.user_metadata?.specialty as string | undefined) ?? null,
      avatar_url: null,
      created_at: authUser.created_at,
      updated_at: authUser.created_at,
    });
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await fetchProfile(user);
    }
  }, [fetchProfile, user]);

  useEffect(() => {
    if (!isConfigured) {
      const preview = readPreviewCookie();
      setIsPreviewMode(preview);
      setProfile(preview ? DEMO_PROFILE : null);
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    const initSession = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!isMounted) return;

        const currentUser = session?.user ?? null;
        setUser(currentUser);

        if (currentUser) {
          await fetchProfile(currentUser);
        } else {
          setProfile(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!isMounted) return;

      const currentUser = session?.user ?? null;
      setUser(currentUser);

      if (currentUser) {
        await fetchProfile(currentUser);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile, isConfigured]);

  const enterPreviewMode = useCallback(() => {
    if (isConfigured) return;
    document.cookie = `${PREVIEW_COOKIE_NAME}=1; path=/; max-age=86400; SameSite=Lax`;
    setIsPreviewMode(true);
    setProfile(DEMO_PROFILE);
    router.push("/accueil");
    router.refresh();
  }, [isConfigured, router]);

  const updateLocalProfile = useCallback((partial: Partial<Profile>) => {
    setProfile((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  const signOut = useCallback(async () => {
    if (!isConfigured) {
      document.cookie = `${PREVIEW_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
      setIsPreviewMode(false);
      setProfile(null);
      router.push("/auth");
      router.refresh();
      return;
    }

    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setProfile(null);
    router.push("/auth");
    router.refresh();
  }, [isConfigured, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      supabaseConfigured: isConfigured,
      isPreviewMode,
      refreshProfile,
      updateLocalProfile,
      enterPreviewMode,
      signOut,
    }),
    [
      user,
      profile,
      loading,
      isConfigured,
      isPreviewMode,
      refreshProfile,
      updateLocalProfile,
      enterPreviewMode,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth doit être utilisé dans un AuthProvider");
  }
  return ctx;
}
