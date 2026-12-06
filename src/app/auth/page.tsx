"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  FolderHeart,
  Glasses,
  Info,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  Building2,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import type { UserRole } from "@/types/database";

type AuthMode = "login" | "signup" | "reset";

function translateSupabaseError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Adresse e-mail ou mot de passe incorrect.";
  }
  if (lower.includes("email not confirmed")) {
    return "Votre adresse e-mail n'est pas encore confirmée. Vérifiez votre boîte de réception.";
  }
  if (lower.includes("user already registered")) {
    return "Un compte existe déjà avec cette adresse e-mail. Essayez de vous connecter.";
  }
  if (lower.includes("password should be at least")) {
    return "Le mot de passe doit contenir au moins 6 caractères.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Trop de tentatives récentes. Veuillez patienter quelques instants.";
  }
  return message;
}

const HIGHLIGHTS = [
  {
    icon: FileSearch,
    title: "Base ECOS & Analyse IA",
    description:
      "Importez vos sujets ECOS et structurez automatiquement grilles et scénarios avec Gemini.",
    color: "text-[#38BDF8] bg-[#00A3E0]/15 ring-1 ring-[#00A3E0]/30",
  },
  {
    icon: Glasses,
    title: "Référentiel SDD & Production VR",
    description:
      "Pilotez le cycle de vie de vos environnements de simulation médicale en réalité virtuelle.",
    color: "text-[#38BDF8] bg-[#00A3E0]/15 ring-1 ring-[#00A3E0]/30",
  },
  {
    icon: Sparkles,
    title: "Promptothèque Pédagogique",
    description:
      "Centralisez, partagez et testez vos meilleurs prompts de création de cas cliniques.",
    color: "text-rose-200 bg-[#8B0E3E]/35 ring-1 ring-[#8B0E3E]/60",
  },
  {
    icon: FolderHeart,
    title: "Médiathèque Clinique",
    description:
      "Organisez vos ECG, imageries et bilans anonymisés compressés WebP dans un espace dédié.",
    color: "text-[#38BDF8] bg-[#00A3E0]/15 ring-1 ring-[#00A3E0]/30",
  },
];

function AuthPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { supabaseConfigured, enterPreviewMode } = useAuth();

  const redirectTo = useMemo(() => {
    const raw = searchParams.get("redirectTo");
    return raw && raw.startsWith("/") ? raw : "/accueil";
  }, [searchParams]);

  const callbackError = searchParams.get("error");

  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Exclude<UserRole, "admin">>("enseignant");
  const [institution, setInstitution] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    callbackError === "auth_callback_failed"
      ? "Le lien de confirmation a expiré ou est invalide. Veuillez réessayer."
      : null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!supabaseConfigured) {
      setErrorMsg(
        "Supabase n'est pas encore configuré. Créez .env.local ou utilisez le mode aperçu local ci-dessous."
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setSubmitting(true);

    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          setErrorMsg(translateSupabaseError(error.message));
          return;
        }

        router.push(redirectTo);
        router.refresh();
      } else if (mode === "signup") {
        if (password.length < 6) {
          setErrorMsg("Le mot de passe doit contenir au moins 6 caractères.");
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              full_name: fullName.trim() || email.trim().split("@")[0],
              role,
              institution: institution.trim() || null,
            },
          },
        });

        if (error) {
          setErrorMsg(translateSupabaseError(error.message));
          return;
        }

        if (data.session) {
          router.push("/ecos");
          router.refresh();
        } else {
          setSuccessMsg(
            "Compte créé avec succès ! Vérifiez votre boîte e-mail pour confirmer votre inscription avant de vous connecter."
          );
          setMode("login");
        }
      } else if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/auth/callback?next=/parametres`,
          }
        );

        if (error) {
          setErrorMsg(translateSupabaseError(error.message));
          return;
        }

        setSuccessMsg(
          "Si un compte est associé à cette adresse, un lien de réinitialisation vient d'être envoyé."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] bg-scientific-grid flex flex-col lg:flex-row">
      {/* Panneau gauche : Identité scientifique Bleu Nuit UNIVEReSANTE (UVSQ / Paris-Saclay) */}
      <aside className="relative hidden lg:flex lg:w-[48%] xl:w-[50%] flex-col justify-between overflow-hidden border-r border-white/10 bg-[#0B1E36] bg-navy-grid text-white p-10 xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#00A3E0]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-20 h-96 w-96 rounded-full bg-[#8B0E3E]/25 blur-3xl"
        />

        <div className="relative z-10">
          <Logo variant="dark" />

          <div className="mt-12 max-w-lg">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#8B0E3E]/60 bg-[#8B0E3E]/25 px-3.5 py-1.5 text-xs font-semibold text-rose-100">
              <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
              UVSQ · UFR Simone Veil – Santé · Université Paris-Saclay
            </div>

            <h1 className="mt-5 font-display text-3xl xl:text-4xl font-bold tracking-tight text-white leading-[1.18]">
              Concevez vos{" "}
              <span className="bg-gradient-to-r from-[#00A3E0] to-[#38BDF8] bg-clip-text text-transparent">
                ECOS immersifs
              </span>{" "}
              avec rigueur clinique et IA.
            </h1>

            <p className="mt-4 text-sm xl:text-[15px] leading-relaxed text-slate-300">
              UNIVEReSANTE VR réunit les enseignants cliniciens et les
              concepteurs pédagogiques autour d&apos;un espace unifié pour
              analyser les sujets ECOS, aligner les 356 Situations de Départ
              (SDD) et produire des scénarios de réalité virtuelle.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 xl:grid-cols-2 gap-4">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/10 bg-[#122B4A]/70 p-4 backdrop-blur-sm transition-colors hover:border-[#00A3E0]/40 hover:bg-[#122B4A]"
                >
                  <div
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${item.color}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <h2 className="mt-3 font-display text-sm font-semibold text-white">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300/85">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 mt-10 flex items-center justify-between border-t border-white/10 pt-6 text-xs text-slate-300/80">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#00A3E0]" />
            <span>Authentification &amp; RLS sécurisés via Supabase</span>
          </div>
          <span>Cafés Simulation UNIVEReSANTE</span>
        </div>
      </aside>

      {/* Panneau droit : Formulaire de connexion / inscription */}
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex justify-center lg:hidden">
            <Logo variant="light" />
          </div>

          {!supabaseConfigured && (
            <div className="mb-5 rounded-2xl border border-[#00A3E0]/35 bg-[#EEF9FE] p-4 text-xs text-[#0369A1]">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#00A3E0]" />
                <div className="space-y-2">
                  <p className="font-semibold text-[#0B1E36]">
                    Configuration Supabase en attente
                  </p>
                  <p className="leading-relaxed text-[#334155]">
                    Renseignez{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#0B1E36] border border-[#CBD5E1]">
                      .env.local
                    </code>{" "}
                    (d&apos;après{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#0B1E36] border border-[#CBD5E1]">
                      .env.example
                    </code>
                    ) pour activer l&apos;authentification Supabase, ou explorez
                    l&apos;interface dès maintenant.
                  </p>
                  <button
                    type="button"
                    onClick={enterPreviewMode}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
                  >
                    Ouvrir en mode aperçu local
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-7 sm:p-8 shadow-soft">
            {/* Sélecteur d'onglets Connexion / Inscription */}
            {mode !== "reset" ? (
              <div className="mb-6 grid grid-cols-2 rounded-xl bg-[#F8FAFC] p-1 border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className={`rounded-lg py-2 text-sm font-medium transition ${
                    mode === "login"
                      ? "bg-white text-[#0B1E36] shadow-card"
                      : "text-[#64748B] hover:text-[#0B1E36]"
                  }`}
                >
                  Connexion
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className={`rounded-lg py-2 text-sm font-medium transition ${
                    mode === "signup"
                      ? "bg-white text-[#0B1E36] shadow-card"
                      : "text-[#64748B] hover:text-[#0B1E36]"
                  }`}
                >
                  Créer un compte
                </button>
              </div>
            ) : (
              <div className="mb-6">
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="text-xs font-medium text-[#00A3E0] hover:text-[#0284C7]"
                >
                  ← Retour à la connexion
                </button>
              </div>
            )}

            <div className="mb-6">
              <h2 className="font-display text-xl font-bold text-[#0B1E36]">
                {mode === "login" && "Accéder à votre espace"}
                {mode === "signup" && "Rejoindre UNIVEReSANTE VR"}
                {mode === "reset" && "Réinitialiser le mot de passe"}
              </h2>
              <p className="mt-1 text-sm text-[#64748B]">
                {mode === "login" &&
                  "Connectez-vous pour retrouver vos cas ECOS, SDD et médias cliniques."}
                {mode === "signup" &&
                  "Créez votre profil enseignant, concepteur VR ou étudiant."}
                {mode === "reset" &&
                  "Saisissez votre e-mail pour recevoir un lien de réinitialisation."}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-3 text-xs text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3 text-xs text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <>
                  <div>
                    <label
                      htmlFor="fullName"
                      className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                    >
                      Nom complet
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                      <input
                        id="fullName"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Dr. Marie Dupont"
                        className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-3.5 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="role"
                        className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                      >
                        Rôle pédagogique
                      </label>
                      <select
                        id="role"
                        value={role}
                        onChange={(e) =>
                          setRole(e.target.value as Exclude<UserRole, "admin">)
                        }
                        className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                      >
                        <option value="enseignant">Enseignant / Clinicien</option>
                        <option value="concepteur_vr">Concepteur VR</option>
                        <option value="etudiant">Étudiant en santé</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="institution"
                        className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                      >
                        Faculté / CHU{" "}
                        <span className="font-normal text-[#94A3B8]">
                          (optionnel)
                        </span>
                      </label>
                      <div className="relative">
                        <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                        <input
                          id="institution"
                          type="text"
                          value={institution}
                          onChange={(e) => setInstitution(e.target.value)}
                          placeholder="UFR Santé / CHU"
                          className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-9 pr-3 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Adresse e-mail
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="prenom.nom@univ-sante.fr"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-3.5 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                  />
                </div>
              </div>

              {mode !== "reset" && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="password"
                      className="block text-xs font-semibold text-[#0B1E36]"
                    >
                      Mot de passe
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => switchMode("reset")}
                        className="text-xs font-medium text-[#8B0E3E] hover:text-[#9F1239]"
                      >
                        Mot de passe oublié ?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete={
                        mode === "login" ? "current-password" : "new-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-10 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? "Masquer le mot de passe"
                          : "Afficher le mot de passe"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Traitement en cours…</span>
                  </>
                ) : (
                  <>
                    <span>
                      {mode === "login" && "Se connecter"}
                      {mode === "signup" && "Créer mon compte"}
                      {mode === "reset" && "Envoyer le lien"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>

          <p className="mt-6 text-center text-xs text-[#64748B]">
            UNIVEReSANTE VR · UVSQ / UFR Simone Veil – Santé · Université Paris-Saclay
          </p>
        </div>
      </main>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
          <Loader2 className="h-6 w-6 animate-spin text-[#00A3E0]" />
        </div>
      }
    >
      <AuthPageContent />
    </Suspense>
  );
}
