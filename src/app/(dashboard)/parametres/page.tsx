"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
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
import { USER_ROLE_LABELS } from "@/types/database";
import { cn } from "@/lib/utils";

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
    supabaseConfigured,
    isPreviewMode,
    refreshProfile,
    updateLocalProfile,
    signOut,
  } = useAuth();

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
                  value={
                    profile?.role
                      ? USER_ROLE_LABELS[profile.role]
                      : "Enseignant / Clinicien"
                  }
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
