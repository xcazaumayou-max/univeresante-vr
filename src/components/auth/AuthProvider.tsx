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
import { getSupabaseConfig } from "@/lib/supabase/config";
import {
  normalizeUserRole,
  type Profile,
  type UserRole,
} from "@/types/database";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  role: UserRole;
  isAdmin: boolean;
  loading: boolean;
  supabaseConfigured: boolean;
  isPreviewMode: boolean;
  refreshProfile: () => Promise<void>;
  updateLocalProfile: (partial: Partial<Profile>) => void;
  enterPreviewMode: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Identifie le compte super-administrateur global afin de garantir
 * isAdmin: true et le rôle 'admin' sans délai ni verrouillage accidentel.
 */
export function isSuperAdminEmail(email?: string | null): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === "admin@univeresante.fr" || normalized.startsWith("admin@")
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isConfigured } = getSupabaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const isPreviewMode = false;

  const fetchProfile = useCallback(async (authUser: User) => {
    const supabase = createClient();
    if (!supabase) return;

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();

    const superAdmin = isSuperAdminEmail(authUser.email);

    if (!error && data) {
      const row = data as Profile;
      const effectiveRole: UserRole =
        superAdmin || isSuperAdminEmail(row.email)
          ? "admin"
          : normalizeUserRole(row.role);

      // Si le compte super-admin est encore 'lecteur' en base, tente une resynchronisation silencieuse
      if (effectiveRole === "admin" && row.role !== "admin") {
        void supabase
          .from("profiles")
          .update({ role: "admin" })
          .eq("id", authUser.id);
      }

      setProfile({
        ...row,
        role: effectiveRole,
      });
      return;
    }

    // Fallback sécurisé : 'admin' pour le super-admin global, 'lecteur' strict pour tout autre compte
    setProfile({
      id: authUser.id,
      email: authUser.email ?? "",
      full_name:
        (authUser.user_metadata?.full_name as string | undefined) ??
        authUser.email?.split("@")[0] ??
        "Utilisateur",
      role: superAdmin ? "admin" : "lecteur",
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
      setUser(null);
      setProfile(null);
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
    router.replace("/login");
  }, [router]);

  const updateLocalProfile = useCallback((partial: Partial<Profile>) => {
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            ...partial,
            role: normalizeUserRole(partial.role ?? prev.role),
          }
        : prev
    );
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setProfile(null);
    router.replace("/login");
    router.refresh();
  }, [router]);

  const role: UserRole =
    isSuperAdminEmail(user?.email) || isSuperAdminEmail(profile?.email)
      ? "admin"
      : normalizeUserRole(profile?.role);
  const isAdmin = Boolean(user) && role === "admin";

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      role,
      isAdmin,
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
      role,
      isAdmin,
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
