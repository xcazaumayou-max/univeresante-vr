"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
} from "lucide-react";
import {
  GEMINI_MODELS,
  useGeminiSettings,
  type GeminiModelId,
  type GeminiTestResult,
} from "@/lib/gemini/settings";
import { useAuth } from "@/components/auth/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import {
  isSuperAdminEmail,
  normalizeAccountStatus,
  normalizeUserRole,
  SUPER_ADMIN_EMAIL,
  USER_ROLE_LABELS,
  type AccountStatus,
  type UserRole,
} from "@/types/database";
import { cn, getInitials } from "@/lib/utils";

interface ManagedUserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  status: AccountStatus;
  created_at: string;
}

export default function ParametresPage() {
  const {
    settings,
    hydrated,
    isConfigured: isGeminiConfigured,
    saveSettings,
    clearApiKey,
    testConnection,
  } = useGeminiSettings();

  const {
    user,
    profile,
    role,
    isSuperAdmin,
    supabaseConfigured,
    isPreviewMode,
    refreshProfile,
    updateLocalProfile,
    signOut,
  } = useAuth();

  // Accès EXCLUSIF à la gestion des utilisateurs pour admin@univeresante.fr
  const canManageUsers =
    isSuperAdmin &&
    (user?.email ?? "").trim().toLowerCase() === SUPER_ADMIN_EMAIL;

  // État gestion des utilisateurs (Super-Admin uniquement)
  const [managedUsers, setManagedUsers] = useState<ManagedUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [usersMsg, setUsersMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // État formulaire d'invitation collaborateur (Super-Admin exclusif)
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editeur" | "lecteur">("editeur");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [inviteMsg, setInviteMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // État formulaire Gemini
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [selectedModel, setSelectedModel] =
    useState<GeminiModelId>("gemini-3.5-flash-lite");
  const [showKey, setShowKey] = useState(false);
  const [geminiSavedMsg, setGeminiSavedMsg] = useState<string | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);
  const [testResult, setTestResult] = useState<GeminiTestResult | null>(null);

  // État formulaire Profil
  const [fullName, setFullName] = useState("");
  const [institution, setInstitution] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (hydrated) {
      setApiKeyInput(settings.apiKey);
      setSelectedModel(settings.model);
    }
  }, [hydrated, settings.apiKey, settings.model]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name ?? "");
      setInstitution(profile.institution ?? "");
      setSpecialty(profile.specialty ?? "");
    }
  }, [profile]);

  const fetchManagedUsers = useCallback(async () => {
    if (!canManageUsers || !supabaseConfigured || isPreviewMode) return;
    const supabase = createClient();
    if (!supabase) return;

    setLoadingUsers(true);
    setUsersMsg(null);
    try {
      const queryRes = await supabase
        .from("profiles")
        .select("id, email, full_name, role, status, created_at")
        .order("created_at", { ascending: false });

      // Fallback si la colonne status n'existe pas encore (avant exécution migration 014)
      if (
        queryRes.error &&
        queryRes.error.message.toLowerCase().includes("status")
      ) {
        const legacyRes = await supabase
          .from("profiles")
          .select("id, email, full_name, role, created_at")
          .order("created_at", { ascending: false });

        if (legacyRes.error) {
          setUsersMsg({
            type: "error",
            text: `Impossible de charger les comptes : ${legacyRes.error.message}`,
          });
          return;
        }

        const legacyRows = (
          (legacyRes.data as Array<{
            id: string;
            email: string;
            full_name: string | null;
            role: string | null;
            created_at: string;
          }>) ?? []
        ).map((row) => ({
          ...row,
          role: normalizeUserRole(row.role, row.email),
          status: "actif" as AccountStatus,
        }));

        setManagedUsers(legacyRows);
        return;
      }

      if (queryRes.error) {
        setUsersMsg({
          type: "error",
          text: `Impossible de charger les comptes : ${queryRes.error.message}`,
        });
        return;
      }

      const rows = (
        (queryRes.data as Array<{
          id: string;
          email: string;
          full_name: string | null;
          role: string | null;
          status?: string | null;
          created_at: string;
        }>) ?? []
      ).map((row) => ({
        id: row.id,
        email: row.email,
        full_name: row.full_name,
        created_at: row.created_at,
        role: normalizeUserRole(row.role, row.email),
        status: normalizeAccountStatus(row.status, row.email),
      }));

      setManagedUsers(rows);
    } finally {
      setLoadingUsers(false);
    }
  }, [canManageUsers, supabaseConfigured, isPreviewMode]);

  useEffect(() => {
    if (canManageUsers) {
      void fetchManagedUsers();
    }
  }, [canManageUsers, fetchManagedUsers]);

  const handleUpdateUserRole = async (
    target: ManagedUserRow,
    nextRole: "lecteur" | "editeur"
  ) => {
    if (!canManageUsers || target.role === nextRole) return;
    if (isSuperAdminEmail(target.email) || target.id === user?.id) {
      setUsersMsg({
        type: "error",
        text: "Le statut Super-Administrateur est exclusif et verrouillé sur le compte principal.",
      });
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setUpdatingUserId(target.id);
    setUsersMsg(null);

    try {
      const { data: updatedRow, error } = await supabase
        .from("profiles")
        .update({ role: nextRole })
        .eq("id", target.id)
        .select("id, role")
        .maybeSingle();

      if (error || !updatedRow) {
        setUsersMsg({
          type: "error",
          text: error
            ? `Échec de la mise à jour des droits (${error.message}). Exécutez supabase/migrations/011_super_admin_exclusive_user_management.sql dans le SQL Editor de Supabase.`
            : "Modification refusée par Supabase RLS (0 ligne mise à jour). Exécutez supabase/migrations/011_super_admin_exclusive_user_management.sql dans le SQL Editor de Supabase.",
        });
        return;
      }

      setManagedUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, role: nextRole } : u))
      );
      setUsersMsg({
        type: "success",
        text: `Droits mis à jour pour ${target.email} → ${USER_ROLE_LABELS[nextRole]}.`,
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleApprovePendingUser = async (
    target: ManagedUserRow,
    approvedRole: "editeur" | "lecteur"
  ) => {
    if (!canManageUsers) return;
    const supabase = createClient();
    if (!supabase) return;

    setUpdatingUserId(target.id);
    setUsersMsg(null);

    try {
      const { data: updatedRow, error } = await supabase
        .from("profiles")
        .update({ status: "actif", role: approvedRole })
        .eq("id", target.id)
        .select("id, role, status")
        .maybeSingle();

      if (error || !updatedRow) {
        setUsersMsg({
          type: "error",
          text: error
            ? `Impossible de valider ce compte (${error.message}). Vérifiez que la migration supabase/migrations/014_account_approval_status.sql a été exécutée.`
            : "Validation refusée par Supabase RLS (0 ligne mise à jour). Exécutez supabase/migrations/014_account_approval_status.sql dans le SQL Editor.",
        });
        return;
      }

      setManagedUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? { ...u, status: "actif", role: approvedRole }
            : u
        )
      );
      setUsersMsg({
        type: "success",
        text: `Compte validé pour ${target.email} → ${USER_ROLE_LABELS[approvedRole]}.`,
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleRejectOrDeleteUser = async (target: ManagedUserRow) => {
    if (!canManageUsers || isSuperAdminEmail(target.email)) return;

    setUpdatingUserId(target.id);
    setUsersMsg(null);

    try {
      const response = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: target.id, email: target.email }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        deleted?: boolean;
        fallbackToRefuse?: boolean;
        error?: string;
      };

      if (response.ok && payload.success) {
        setManagedUsers((prev) => prev.filter((u) => u.id !== target.id));
        setUsersMsg({
          type: "success",
          text: `Demande refusée et compte supprimé pour ${target.email}.`,
        });
        return;
      }

      // Fallback propre si SUPABASE_SERVICE_ROLE_KEY n'est pas configurée : marque status = 'refuse'
      if (payload.fallbackToRefuse) {
        const supabase = createClient();
        if (supabase) {
          const { data: refusedRow, error: refuseErr } = await supabase
            .from("profiles")
            .update({ status: "refuse", role: "lecteur" })
            .eq("id", target.id)
            .select("id, status")
            .maybeSingle();

          if (!refuseErr && refusedRow) {
            setManagedUsers((prev) =>
              prev.map((u) =>
                u.id === target.id
                  ? { ...u, status: "refuse", role: "lecteur" }
                  : u
              )
            );
            setUsersMsg({
              type: "success",
              text: `Accès refusé pour ${target.email} (statut passé à « refusé »).`,
            });
            return;
          }
        }
      }

      setUsersMsg({
        type: "error",
        text:
          payload.error ||
          `Impossible de refuser/supprimer le compte ${target.email}.`,
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) return;

    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail) return;

    setSendingInvite(true);
    setInviteMsg(null);

    try {
      const response = await fetch("/api/invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: cleanEmail,
          role: inviteRole,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
      };

      if (!response.ok || !payload.success) {
        setInviteMsg({
          type: "error",
          text:
            payload.error ||
            "Impossible d'envoyer l'invitation. Vérifiez la configuration serveur Supabase.",
        });
        return;
      }

      setInviteMsg({
        type: "success",
        text:
          payload.message || `Invitation envoyée avec succès à ${cleanEmail}`,
      });
      setInviteEmail("");
      setInviteRole("editeur");
      await fetchManagedUsers();
    } catch (err) {
      setInviteMsg({
        type: "error",
        text:
          err instanceof Error
            ? `Erreur réseau : ${err.message}`
            : "Erreur réseau lors de l'envoi de l'invitation.",
      });
    } finally {
      setSendingInvite(false);
    }
  };

  const pendingUsers = useMemo(
    () =>
      managedUsers.filter(
        (u) => !isSuperAdminEmail(u.email) && u.status === "en_attente"
      ),
    [managedUsers]
  );

  const activeUsers = useMemo(
    () =>
      managedUsers.filter(
        (u) => isSuperAdminEmail(u.email) || u.status === "actif"
      ),
    [managedUsers]
  );

  const filteredManagedUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return activeUsers;
    return activeUsers.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        (u.full_name ?? "").toLowerCase().includes(q) ||
        USER_ROLE_LABELS[u.role].toLowerCase().includes(q)
    );
  }, [activeUsers, userSearch]);

  const editorCount = useMemo(
    () =>
      activeUsers.filter(
        (u) => u.role === "editeur" || u.role === "super_admin"
      ).length,
    [activeUsers]
  );

  const handleSaveGemini = (e: React.FormEvent) => {
    e.preventDefault();
    setTestResult(null);
    saveSettings({
      apiKey: apiKeyInput.trim(),
      model: selectedModel,
      lastVerifiedAt:
        apiKeyInput.trim() === settings.apiKey ? settings.lastVerifiedAt : null,
    });
    setGeminiSavedMsg(
      apiKeyInput.trim()
        ? "Clé API Gemini et modèle enregistrés localement dans ce navigateur."
        : "Préférences enregistrées (aucune clé API active)."
    );
  };

  const handleTestGemini = async () => {
    setGeminiSavedMsg(null);
    setTestingGemini(true);
    setTestResult(null);

    try {
      const result = await testConnection(apiKeyInput.trim(), selectedModel);
      setTestResult(result);
    } finally {
      setTestingGemini(false);
    }
  };

  const handleClearGemini = () => {
    clearApiKey();
    setApiKeyInput("");
    setTestResult(null);
    setGeminiSavedMsg("La clé API Gemini a été supprimée du stockage local.");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);

    try {
      if (isPreviewMode || !supabaseConfigured || !user) {
        updateLocalProfile({
          full_name: fullName.trim() || null,
          institution: institution.trim() || null,
          specialty: specialty.trim() || null,
        });
        setProfileMsg({
          type: "success",
          text: "Profil mis à jour en mode aperçu local (connectez Supabase pour la persistance cloud).",
        });
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim() || null,
          institution: institution.trim() || null,
          specialty: specialty.trim() || null,
        })
        .eq("id", user.id);

      if (error) {
        setProfileMsg({
          type: "error",
          text: `Impossible de mettre à jour le profil : ${error.message}`,
        });
        return;
      }

      await refreshProfile();
      setProfileMsg({
        type: "success",
        text: "Votre profil utilisateur a été synchronisé avec Supabase.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const formattedVerifiedDate = settings.lastVerifiedAt
    ? new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(settings.lastVerifiedAt))
    : null;

  return (
    <div className="space-y-6">
      {/* SECTION 1 : Configuration locale clé API Google Gemini */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-soft">
        <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[#0B1E36]">
                  Clé API Google Gemini (Google AI Studio)
                </h2>
                {hydrated && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      isGeminiConfigured
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                        : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        isGeminiConfigured ? "bg-emerald-500" : "bg-amber-500"
                      )}
                    />
                    {isGeminiConfigured ? "Configurée" : "Non configurée"}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-[#64748B]">
                Alimente l&apos;analyse IA des sujets ECOS et le banc de test de
                la Promptothèque, sans aucun coût serveur.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/Tutoriel_Activation_IA_UNIVEReSANTE_VR.pdf"
              download="Tutoriel_Activation_IA_UNIVEReSANTE_VR.pdf"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0B1E36] text-cyan-400 border border-cyan-500/40 hover:bg-[#122B4A] transition-all"
            >
              📥 Tutoriel Activation Clé IA (PDF)
            </a>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/60 hover:text-[#0369A1]"
            >
              Obtenir une clé gratuite
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Bandeau d'accueil discret si la clé Gemini n'est pas encore configurée */}
        {hydrated && !isGeminiConfigured && (
          <div className="mt-5 flex flex-col gap-3 rounded-xl border border-cyan-500/35 bg-[#0B1E36] px-4 py-3.5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-200">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <p>
                <strong className="font-semibold text-white">
                  Bienvenue dans l&apos;équipe UNIVEReSANTE VR !
                </strong>{" "}
                Pour activer l&apos;analyse automatique des stations ECOS,
                activez votre clé gratuite avec notre guide.
              </p>
            </div>
            <a
              href="/Tutoriel_Activation_IA_UNIVEReSANTE_VR.pdf"
              download="Tutoriel_Activation_IA_UNIVEReSANTE_VR.pdf"
              className="inline-flex w-fit shrink-0 items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-cyan-600/20 text-cyan-400 border border-cyan-500/30 hover:bg-cyan-600/30 transition-all"
            >
              📥 Tutoriel Activation Clé IA (PDF)
            </a>
          </div>
        )}

        <form onSubmit={handleSaveGemini} className="mt-6 space-y-6">
          {/* Champ Clé API */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="geminiApiKey"
                className="text-xs font-semibold text-[#0B1E36]"
              >
                Clé API Google AI Studio
              </label>
              {formattedVerifiedDate && (
                <span className="text-[11px] font-medium text-emerald-700">
                  Vérifiée le {formattedVerifiedDate}
                </span>
              )}
            </div>

            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="geminiApiKey"
                type={showKey ? "text" : "password"}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setGeminiSavedMsg(null);
                }}
                placeholder="AIzaSy..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-11 font-mono text-sm text-[#0B1E36] placeholder:font-sans placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={
                  showKey ? "Masquer la clé API" : "Afficher la clé API"
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-white hover:text-[#0B1E36]"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Sélecteur de modèle Gemini */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-[#0B1E36]">
              Modèle Gemini par défaut
            </span>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {GEMINI_MODELS.map((model) => {
                const isSelected = selectedModel === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => {
                      setSelectedModel(model.id);
                      setGeminiSavedMsg(null);
                    }}
                    className={cn(
                      "rounded-xl border p-3.5 text-left transition-all",
                      isSelected
                        ? "border-[#00A3E0] bg-[#EEF9FE]/70 ring-2 ring-[#00A3E0]/20"
                        : "border-[#E2E8F0] bg-[#F8FAFC]/60 hover:border-[#CBD5E1] hover:bg-white"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-[#0B1E36]">
                        {model.label}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          isSelected
                            ? "bg-[#00A3E0] text-white"
                            : "bg-white text-[#64748B] border border-[#E2E8F0]"
                        )}
                      >
                        {model.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                      {model.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Retours visuels */}
          {geminiSavedMsg && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{geminiSavedMsg}</span>
            </div>
          )}

          {testResult && (
            <div
              role={testResult.ok ? "status" : "alert"}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs",
                testResult.ok
                  ? "border-emerald-200 bg-emerald-50/80 text-emerald-800"
                  : "border-red-200 bg-red-50/80 text-red-700"
              )}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          {/* Actions Gemini */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
              >
                <Save className="h-4 w-4" />
                Enregistrer localement
              </button>

              <button
                type="button"
                disabled={testingGemini || !apiKeyInput.trim()}
                onClick={() => void handleTestGemini()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {testingGemini ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#00A3E0]" />
                    Test en cours…
                  </>
                ) : (
                  <>
                    <Wifi className="h-4 w-4 text-[#00A3E0]" />
                    Tester la connexion
                  </>
                )}
              </button>
            </div>

            {isGeminiConfigured && (
              <button
                type="button"
                onClick={handleClearGemini}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#8B0E3E] transition hover:bg-[#FDF2F6]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Supprimer la clé
              </button>
            )}
          </div>

          {/* Encart confidentialité */}
          <div className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#475569]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00A3E0]" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#0B1E36]">
                Stockage 100 % local (Zero-Cost &amp; Confidentialité) :
              </strong>{" "}
              Votre clé API Google Gemini est sauvegardée exclusivement dans le{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] border border-[#E2E8F0]">
                localStorage
              </code>{" "}
              de votre navigateur. Elle n&apos;est jamais enregistrée dans la
              base de données Supabase ni transmise à un serveur intermédiaire.
            </p>
          </div>
        </form>
      </section>

      {/* SECTION SUPER-ADMIN EXCLUSIF (admin@univeresante.fr) : Gestion des utilisateurs & Droits d'accès */}
      {canManageUsers && (
        <section className="rounded-2xl border border-[#00A3E0]/30 bg-white p-6 sm:p-7 shadow-soft">
          <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-sm">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-[#0B1E36]">
                    Gestion des utilisateurs &amp; Droits d&apos;accès
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#0B1E36] px-2.5 py-0.5 text-[11px] font-semibold text-[#38BDF8] ring-1 ring-[#00A3E0]/40">
                    <Shield className="h-3 w-3 text-[#00A3E0]" />
                    Super-Admin exclusif
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                  Attribuez en un clic le statut{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    Lecteur (Lecture seule)
                  </strong>{" "}
                  ou{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    Éditeur pédagogique (Édition complète)
                  </strong>{" "}
                  à vos collègues. Seul votre compte super-administrateur voit
                  et contrôle ce panneau.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pendingUsers.length > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                  {pendingUsers.length} en attente
                </span>
              )}
              <span className="rounded-full bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#0B1E36] ring-1 ring-[#E2E8F0]">
                {activeUsers.length} actif{activeUsers.length > 1 ? "s" : ""} ·{" "}
                {editorCount} éditeur{editorCount > 1 ? "s" : ""}
              </span>
              <button
                type="button"
                disabled={loadingUsers}
                onClick={() => void fetchManagedUsers()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50 disabled:opacity-50"
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5 text-[#00A3E0]",
                    loadingUsers && "animate-spin"
                  )}
                />
                Actualiser
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            {/* SECTION DÉDIÉE : Demandes d'accès en attente de validation Super-Admin */}
            <div
              className={cn(
                "rounded-2xl border p-4 sm:p-5 space-y-3.5",
                pendingUsers.length > 0
                  ? "border-amber-300/80 bg-gradient-to-br from-amber-50/80 via-white to-[#FFFBEB]/60"
                  : "border-[#E2E8F0] bg-[#F8FAFC]/70"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-lg",
                      pendingUsers.length > 0
                        ? "bg-amber-500 text-white shadow-sm"
                        : "bg-[#E2E8F0] text-[#64748B]"
                    )}
                  >
                    <Clock className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B1E36]">
                      👥 Demandes d&apos;accès en attente ({pendingUsers.length})
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Nouveaux comptes inscrits via le portail public en attente
                      de votre approbation.
                    </p>
                  </div>
                </div>
              </div>

              {pendingUsers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-white/80 px-4 py-3 text-xs text-[#64748B]">
                  Aucune demande d&apos;accès en attente pour le moment.
                </p>
              ) : (
                <div className="divide-y divide-amber-200/70 overflow-hidden rounded-xl border border-amber-200/90 bg-white">
                  {pendingUsers.map((pending) => {
                    const isUpdating = updatingUserId === pending.id;
                    const displayName =
                      pending.full_name?.trim() ||
                      pending.email.split("@")[0] ||
                      "Utilisateur";
                    const createdLabel = pending.created_at
                      ? new Intl.DateTimeFormat("fr-FR", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(pending.created_at))
                      : "—";

                    return (
                      <div
                        key={pending.id}
                        className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-white">
                            {getInitials(displayName)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-semibold text-[#0B1E36]">
                                {displayName}
                              </p>
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                En attente
                              </span>
                            </div>
                            <p className="truncate text-xs text-[#64748B]">
                              {pending.email} · Demandé le {createdLabel}
                            </p>
                          </div>
                        </div>

                        {/* 3 actions rapides : Valider Éditeur / Valider Lecteur / Refuser & Supprimer */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isUpdating && (
                            <Loader2 className="h-4 w-4 animate-spin text-[#00A3E0]" />
                          )}
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() =>
                              void handleApprovePendingUser(pending, "editeur")
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            ✅ Valider comme Éditeur
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() =>
                              void handleApprovePendingUser(pending, "lecteur")
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0284C7] px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-[#0369A1] disabled:opacity-50"
                          >
                            👁️ Valider comme Lecteur
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() =>
                              void handleRejectOrDeleteUser(pending)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                          >
                            ❌ Refuser / Supprimer
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Formulaire d'invitation par e-mail (Super-Admin exclusif) */}
            <form
              onSubmit={handleSendInvite}
              className="rounded-2xl border border-[#00A3E0]/25 bg-gradient-to-br from-[#F8FAFC] via-white to-[#EEF9FE]/60 p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1E36] text-[#38BDF8]">
                    <UserPlus className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B1E36]">
                      ✉️ Inviter un nouveau collaborateur
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Envoie un e-mail d&apos;invitation Supabase avec
                      attribution automatique du rôle sélectionné.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
                <div className="lg:col-span-5">
                  <label
                    htmlFor="inviteCollabEmail"
                    className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                  >
                    Adresse e-mail du collaborateur
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                    <input
                      id="inviteCollabEmail"
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => {
                        setInviteEmail(e.target.value);
                        setInviteMsg(null);
                      }}
                      placeholder="prenom.nom@uvsq.fr"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2.5 pl-10 pr-3 text-xs sm:text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                    />
                  </div>
                </div>

                <div className="lg:col-span-4">
                  <span className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                    Rôle attribué à l&apos;inscription
                  </span>
                  <div
                    className="grid grid-cols-2 rounded-xl border border-[#E2E8F0] bg-white p-1"
                    role="group"
                    aria-label="Choix du rôle pour le collaborateur invité"
                  >
                    <button
                      type="button"
                      disabled={sendingInvite}
                      onClick={() => setInviteRole("editeur")}
                      className={cn(
                        "rounded-lg px-2.5 py-2 text-xs font-semibold transition",
                        inviteRole === "editeur"
                          ? "bg-gradient-to-r from-[#00A3E0] to-[#0284C7] text-white shadow-sm"
                          : "text-[#475569] hover:text-[#0B1E36]"
                      )}
                    >
                      ✏️ Éditeur (défaut)
                    </button>
                    <button
                      type="button"
                      disabled={sendingInvite}
                      onClick={() => setInviteRole("lecteur")}
                      className={cn(
                        "rounded-lg px-2.5 py-2 text-xs font-semibold transition",
                        inviteRole === "lecteur"
                          ? "bg-[#0B1E36] text-white shadow-sm"
                          : "text-[#475569] hover:text-[#0B1E36]"
                      )}
                    >
                      👁️ Lecteur
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <button
                    type="submit"
                    disabled={sendingInvite || !inviteEmail.trim()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {sendingInvite ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Envoi en cours…
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        Envoyer l&apos;invitation
                      </>
                    )}
                  </button>
                </div>
              </div>

              {inviteMsg && (
                <div
                  role={inviteMsg.type === "success" ? "status" : "alert"}
                  className={cn(
                    "flex items-start gap-2 rounded-xl border px-4 py-3 text-xs",
                    inviteMsg.type === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-red-200 bg-red-50 text-red-700"
                  )}
                >
                  {inviteMsg.type === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                  )}
                  <span>{inviteMsg.text}</span>
                </div>
              )}
            </form>

            {/* Liste des comptes déjà actifs + recherche rapide */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="font-display text-sm font-bold text-[#0B1E36]">
                Comptes actifs ({activeUsers.length})
              </h3>
              <div className="relative w-full max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filtrer les comptes actifs par email, nom ou rôle…"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-10 pr-3 text-xs sm:text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />
              </div>
            </div>

            {usersMsg && (
              <div
                role={usersMsg.type === "success" ? "status" : "alert"}
                className={cn(
                  "flex items-start gap-2 rounded-xl border px-4 py-3 text-xs",
                  usersMsg.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                )}
              >
                {usersMsg.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                )}
                <span>{usersMsg.text}</span>
              </div>
            )}

            {loadingUsers && managedUsers.length === 0 ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-10 text-xs text-[#64748B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#00A3E0]" />
                Chargement de la liste des utilisateurs…
              </div>
            ) : filteredManagedUsers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] py-8 text-center text-xs text-[#64748B]">
                Aucun compte utilisateur ne correspond à votre recherche.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                <div className="divide-y divide-[#E2E8F0]">
                  {filteredManagedUsers.map((account) => {
                    const isSelf = account.id === user?.id;
                    const isRowSuperAdmin = isSuperAdminEmail(account.email);
                    const isUpdating = updatingUserId === account.id;
                    const displayName =
                      account.full_name?.trim() ||
                      account.email.split("@")[0] ||
                      "Utilisateur";
                    const createdLabel = account.created_at
                      ? new Intl.DateTimeFormat("fr-FR", {
                          dateStyle: "medium",
                        }).format(new Date(account.created_at))
                      : "—";

                    return (
                      <div
                        key={account.id}
                        className="flex flex-col gap-3 bg-white px-4 py-3.5 transition hover:bg-[#F8FAFC]/80 md:flex-row md:items-center md:justify-between"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={cn(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white",
                              isRowSuperAdmin
                                ? "bg-gradient-to-br from-[#0B1E36] via-[#0284C7] to-[#00A3E0]"
                                : account.role === "editeur"
                                ? "bg-emerald-600"
                                : "bg-slate-500"
                            )}
                          >
                            {getInitials(displayName)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-semibold text-[#0B1E36]">
                                {displayName}
                              </p>
                              {isSelf && (
                                <span className="rounded-full bg-[#0B1E36] px-2 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                                  Session active
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs text-[#64748B]">
                              {account.email} · Inscrit le {createdLabel}
                            </p>
                          </div>
                        </div>

                        {/* Sélecteur 1-clic Lecteur / Éditeur (ou badge verrouillé Super-Admin) */}
                        <div className="flex items-center gap-2 shrink-0">
                          {isRowSuperAdmin ? (
                            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#00A3E0]/40 bg-[#0B1E36] px-3 py-1.5 text-[11px] font-semibold text-[#38BDF8]">
                              ⚡ Super-Administrateur (Exclusif)
                            </span>
                          ) : (
                            <>
                              {isUpdating && (
                                <Loader2 className="h-4 w-4 animate-spin text-[#00A3E0]" />
                              )}
                              <div
                                className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1"
                                role="group"
                                aria-label={`Droits d'accès de ${account.email}`}
                              >
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  title="Définir en lecture seule (Lecteur)"
                                  onClick={() =>
                                    void handleUpdateUserRole(
                                      account,
                                      "lecteur"
                                    )
                                  }
                                  className={cn(
                                    "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition",
                                    account.role === "lecteur"
                                      ? "bg-[#0B1E36] text-white shadow-sm"
                                      : "text-[#475569] hover:text-[#0B1E36]"
                                  )}
                                >
                                  👁️ Lecteur (Lecture seule)
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  title="Accorder les droits complets d'édition sur les 4 onglets (sans gestion des utilisateurs)"
                                  onClick={() =>
                                    void handleUpdateUserRole(
                                      account,
                                      "editeur"
                                    )
                                  }
                                  className={cn(
                                    "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition",
                                    account.role === "editeur"
                                      ? "bg-gradient-to-r from-[#00A3E0] to-[#0284C7] text-white shadow-sm"
                                      : "text-[#475569] hover:text-[#0B1E36]"
                                  )}
                                >
                                  ✏️ Éditeur (Édition complète)
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2 & 3 : Profil utilisateur + Statut Supabase */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Profil utilisateur */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-card lg:col-span-2">
          <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF2F6] text-[#8B0E3E]">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1E36]">
                Profil utilisateur &amp; Session
              </h2>
              <p className="text-xs text-[#64748B]">
                Informations associées à votre compte dans{" "}
                <code className="font-mono text-[11px]">public.profiles</code>
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profileEmail"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Adresse e-mail
                </label>
                <input
                  id="profileEmail"
                  type="email"
                  disabled
                  value={profile?.email ?? user?.email ?? ""}
                  className="w-full cursor-not-allowed rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#64748B]"
                />
              </div>

              <div>
                <label
                  htmlFor="profileRole"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Rôle attribué
                </label>
                <input
                  id="profileRole"
                  type="text"
                  disabled
                  value={USER_ROLE_LABELS[role]}
                  className="w-full cursor-not-allowed rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#64748B]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profileFullName"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Nom complet
              </label>
              <input
                id="profileFullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Camille Laurent"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profileInstitution"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Faculté / CHU / Institution
                </label>
                <input
                  id="profileInstitution"
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="UFR Santé / CHU"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="profileSpecialty"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Spécialité médicale / Pédagogie
                </label>
                <input
                  id="profileSpecialty"
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="Cardiologie, Urgences, Simulation VR…"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />
              </div>
            </div>

            {profileMsg && (
              <div
                role={profileMsg.type === "success" ? "status" : "alert"}
                className={cn(
                  "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
                  profileMsg.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                )}
              >
                {profileMsg.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                )}
                <span>{profileMsg.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0B1E36] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#122B4A] disabled:opacity-60"
              >
                {savingProfile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Mettre à jour le profil
              </button>

              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#475569] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                {isPreviewMode ? "Quitter l'aperçu" : "Se déconnecter"}
              </button>
            </div>
          </form>
        </section>

        {/* Statut Stack Zero-Cost */}
        <aside className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-card flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF9FE] text-[#00A3E0]">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#0B1E36]">
                  Stack Zero-Cost
                </h2>
                <p className="text-xs text-[#64748B]">État des services</p>
              </div>
            </div>

            <ul className="mt-4 space-y-3 text-xs">
              <li className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className="font-medium text-[#0B1E36]">
                  Supabase Auth &amp; DB
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    supabaseConfigured
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                      : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                  )}
                >
                  {supabaseConfigured ? "Connecté" : "À configurer"}
                </span>
              </li>

              <li className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className="font-medium text-[#0B1E36]">
                  Google Gemini API
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    isGeminiConfigured
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                      : "bg-slate-100 text-slate-600 ring-1 ring-slate-200"
                  )}
                >
                  {isGeminiConfigured ? "Clé locale OK" : "En attente"}
                </span>
              </li>

              <li className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
                <span className="font-medium text-[#0B1E36]">
                  Déploiement Vercel
                </span>
                <span className="rounded-full bg-[#EEF9FE] px-2 py-0.5 text-[10px] font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                  Prêt (Hobby)
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-[11px] leading-relaxed text-[#64748B]">
            <p className="font-semibold text-[#0B1E36]">Script SQL fourni</p>
            <p className="mt-1">
              Exécutez{" "}
              <code className="rounded bg-white px-1 py-0.5 font-mono text-[#0B1E36] border border-[#E2E8F0]">
                supabase/schema.sql
              </code>{" "}
              dans l&apos;éditeur SQL de Supabase pour créer les 6 tables, le
              bucket Storage{" "}
              <code className="rounded bg-white px-1 py-0.5 font-mono text-[#0B1E36] border border-[#E2E8F0]">
                clinical-media
              </code>{" "}
              et toutes les politiques RLS.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
