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
  isSuperAdminEmail,
  normalizeAccountStatus,
  normalizeUserRole,
  type AccountStatus,
  type Profile,
  type UserRole,
} from "@/types/database";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  role: UserRole;
  accountStatus: AccountStatus;
  /** Droits d'édition complets sur les 4 onglets cliniques ('editeur' ou 'super_admin' avec compte actif) */
  canEdit: boolean;
  /** Alias historique de canEdit pour débloquer l'édition sur les 4 onglets */
  isAdmin: boolean;
  /** Réservé EXCLUSIVEMENT à admin@univeresante.fr (accès panneau Gestion des utilisateurs) */
  isSuperAdmin: boolean;
  loading: boolean;
  supabaseConfigured: boolean;
  isPreviewMode: boolean;
  refreshProfile: () => Promise<void>;
  updateLocalProfile: (partial: Partial<Profile>) => void;
  enterPreviewMode: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export { isSuperAdminEmail };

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
      const effectiveRole = normalizeUserRole(
        row.role,
        authUser.email ?? row.email
      );
      const effectiveStatus: AccountStatus = superAdmin
        ? "actif"
        : row.status !== undefined && row.status !== null
        ? normalizeAccountStatus(row.status, authUser.email ?? row.email)
        : "actif";

      // Si le compte super-admin n'a pas encore 'super_admin' en base, tente une synchro silencieuse
      if (superAdmin && row.role !== "super_admin") {
        void supabase
          .from("profiles")
          .update({ role: "super_admin" })
          .eq("id", authUser.id);
      }

      setProfile({
        ...row,
        role: effectiveRole,
        status: effectiveStatus,
      });
      return;
    }

    // Fallback sécurisé : 'super_admin'/'actif' pour admin@univeresante.fr, sinon 'lecteur'/'en_attente'
    setProfile({
      id: authUser.id,
      email: authUser.email ?? "",
      full_name:
        (authUser.user_metadata?.full_name as string | undefined) ??
        authUser.email?.split("@")[0] ??
        "Utilisateur",
      role: superAdmin ? "super_admin" : "lecteur",
      status: superAdmin ? "actif" : "en_attente",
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
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isMounted) return;

      const currentUser = session?.user ?? null;
      setUser(currentUser);

      if (currentUser) {
        await fetchProfile(currentUser);
      } else {
        setProfile(null);
      }
      setLoading(false);

      // Si Supabase signale un flux de définition/réinitialisation de mot de passe,
      // bascule automatiquement vers l'écran dédié /set-password
      if (
        event === "PASSWORD_RECOVERY" &&
        typeof window !== "undefined" &&
        window.location.pathname !== "/set-password"
      ) {
        router.replace("/set-password");
      }
    });

    // Détection défensive d'un hash #access_token / type=invite|recovery sur n'importe quelle route
    if (
      typeof window !== "undefined" &&
      window.location.pathname !== "/set-password"
    ) {
      const hash = window.location.hash || "";
      if (
        hash.includes("access_token=") ||
        hash.includes("type=invite") ||
        hash.includes("type=recovery")
      ) {
        window.location.replace(
          `/set-password${window.location.search}${hash}`
        );
      }
    }

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile, isConfigured, router]);

  const enterPreviewMode = useCallback(() => {
    router.replace("/login");
  }, [router]);

  const updateLocalProfile = useCallback((partial: Partial<Profile>) => {
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            ...partial,
            role: normalizeUserRole(partial.role ?? prev.role, prev.email),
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

  const isSuperAdmin = Boolean(user) && isSuperAdminEmail(user?.email);
  const role: UserRole = isSuperAdmin
    ? "super_admin"
    : normalizeUserRole(profile?.role, user?.email ?? profile?.email);
  const accountStatus: AccountStatus = isSuperAdmin
    ? "actif"
    : profile?.status !== undefined
    ? normalizeAccountStatus(profile.status, user?.email ?? profile?.email)
    : "en_attente";
  const canEdit =
    Boolean(user) &&
    accountStatus === "actif" &&
    (role === "editeur" || role === "super_admin");
  const isAdmin = canEdit;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      role,
      accountStatus,
      canEdit,
      isAdmin,
      isSuperAdmin,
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
      accountStatus,
      canEdit,
      isAdmin,
      isSuperAdmin,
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
