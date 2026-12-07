"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";

type LoginMode = "login" | "signup" | "reset";

function translateSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid credentials")
  ) {
    return "Identifiants invalides. Vérifiez votre adresse e-mail et votre mot de passe.";
  }
  if (lower.includes("email not confirmed")) {
    return "Compte non confirmé. Vérifiez votre boîte de réception pour valider votre adresse e-mail.";
  }
  if (
    lower.includes("user already registered") ||
    lower.includes("already been registered")
  ) {
    return "Un compte existe déjà avec cette adresse e-mail. Connectez-vous pour accéder au cockpit.";
  }
  if (lower.includes("password should be at least")) {
    return "Le mot de passe doit contenir au moins 6 caractères.";
  }
  if (lower.includes("unable to validate email address")) {
    return "Adresse e-mail invalide.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Trop de tentatives récentes. Veuillez patienter quelques instants avant de réessayer.";
  }
  return message;
}

function resolveLoginIdentifier(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (trimmed.toLowerCase() === "admin") {
    return "admin@univeresante.fr";
  }
  return trimmed;
}

function LoginCockpitContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { supabaseConfigured } = useAuth();

  const redirectTo = useMemo(() => {
    const raw = searchParams.get("redirectTo");
    return raw && raw.startsWith("/") && !raw.startsWith("/login") ? raw : "/";
  }, [searchParams]);

  const callbackError = searchParams.get("error");

  const [mode, setMode] = useState<LoginMode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [redirectingInvite, setRedirectingInvite] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    callbackError === "auth_callback_failed"
      ? "Le lien de confirmation a expiré ou est invalide. Veuillez vous reconnecter."
      : null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Détection automatique des liens d'invitation ou de récupération Supabase
  // (#access_token=...&type=invite|recovery ou ?type=invite|recovery ou ?token_hash=...)
  useEffect(() => {
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    const hashParams = new URLSearchParams(
      hash.startsWith("#") ? hash.slice(1) : hash
    );
    const searchParams = new URLSearchParams(search);

    const hashType = (hashParams.get("type") || "").toLowerCase();
    const searchType = (searchParams.get("type") || "").toLowerCase();
    const hasAccessToken = hashParams.has("access_token");
    const hasTokenHash = searchParams.has("token_hash");

    const isInviteOrRecovery =
      hashType === "invite" ||
      hashType === "recovery" ||
      searchType === "invite" ||
      searchType === "recovery" ||
      hasAccessToken ||
      hasTokenHash;

    if (isInviteOrRecovery) {
      setRedirectingInvite(true);
      window.location.replace(`/set-password${search}${hash}`);
    }
  }, []);

  const switchMode = (nextMode: LoginMode) => {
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
        "Authentification Supabase non configurée sur cet environnement (variables NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY manquantes)."
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setErrorMsg("Client Supabase indisponible.");
      return;
    }

    setSubmitting(true);

    try {
      if (mode === "login") {
        const resolvedEmail = resolveLoginIdentifier(email);
        const { error } = await supabase.auth.signInWithPassword({
          email: resolvedEmail,
          password,
        });

        if (error) {
          setErrorMsg(translateSupabaseAuthError(error.message));
          return;
        }

        router.replace(redirectTo);
        router.refresh();
        return;
      }

      if (mode === "signup") {
        const cleanEmail = email.trim().toLowerCase();
        const cleanFullName = fullName.trim() || cleanEmail.split("@")[0];

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              full_name: cleanFullName,
              role: "lecteur",
            },
          },
        });

        if (error) {
          setErrorMsg(translateSupabaseAuthError(error.message));
          return;
        }

        // Notifie automatiquement le Super Admin par e-mail via Resend
        try {
          await fetch("/api/notify-signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: cleanEmail,
              fullName: cleanFullName,
            }),
          });
        } catch {
          // Ne bloque jamais la création de compte en cas d'indisponibilité e-mail
        }

        if (data.session) {
          router.replace("/en-attente");
          router.refresh();
          return;
        }

        setSuccessMsg(
          "⏳ Votre compte a été créé avec succès ! Confirmez votre adresse via l'e-mail reçu ; votre accès sera ensuite activé dès validation par le Super Admin d'UNIVEReSANTE RV."
        );
        setMode("login");
        setPassword("");
        return;
      }

      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/auth/callback?next=/set-password`,
          }
        );

        if (error) {
          setErrorMsg(translateSupabaseAuthError(error.message));
          return;
        }

        setSuccessMsg(
          "Un lien de réinitialisation vient d'être envoyé à votre adresse e-mail."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (redirectingInvite) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0B1E36] px-4 text-center text-white">
        <Loader2 className="h-7 w-7 animate-spin text-[#38BDF8]" />
        <p className="text-sm font-medium text-slate-200">
          Ouverture de votre espace d&apos;activation UNIVEReSANTE VR…
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0B1E36] px-4 py-10 text-white">
      {/* =====================================================================
          ARRIÈRE-PLAN COCKPIT VR : Bleu Nuit très profond + réticules cyan
      ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 64% at 50% 48%, rgba(0, 163, 224, 0.22) 0%, rgba(11, 30, 54, 0.92) 45%, rgba(5, 14, 28, 0.98) 78%, #020710 100%)",
        }}
      />

      {/* Lueur subtile bordeaux universitaire en profondeur */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#8B0E3E]/12 blur-[120px]"
      />

      {/* Grille neurale fine */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-navy-grid opacity-30"
      />

      {/* Cercles concentriques de visée cyan (#00A3E0) & pulsations douces */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        {/* Grand anneau externe */}
        <div className="absolute h-[780px] w-[780px] rounded-full border border-[#00A3E0]/15 animate-hud-spin-slow" />
        {/* Anneau pointillé de visée */}
        <div className="absolute h-[620px] w-[620px] rounded-full border border-dashed border-[#00A3E0]/30 animate-hud-spin-reverse" />
        {/* Anneau pulsant intermédiaire */}
        <div className="absolute h-[490px] w-[490px] rounded-full border border-[#38BDF8]/25 shadow-[0_0_60px_rgba(0,163,224,0.16)] animate-pulse" />
        {/* Réticule interne */}
        <svg
          viewBox="0 0 800 800"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-[740px] w-[740px] max-w-[140vw] opacity-50"
        >
          {/* Axes de visée HUD fins */}
          <line
            x1="400"
            y1="25"
            x2="400"
            y2="135"
            stroke="#00A3E0"
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
          <line
            x1="400"
            y1="665"
            x2="400"
            y2="775"
            stroke="#00A3E0"
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
          <line
            x1="25"
            y1="400"
            x2="135"
            y2="400"
            stroke="#00A3E0"
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
          <line
            x1="665"
            y1="400"
            x2="775"
            y2="400"
            stroke="#00A3E0"
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
          {/* Arcs latéraux de visière VR */}
          <path
            d="M 110 230 A 330 330 0 0 0 110 570"
            stroke="#38BDF8"
            strokeOpacity="0.35"
            strokeWidth="2"
            strokeDasharray="6 10"
          />
          <path
            d="M 690 230 A 330 330 0 0 1 690 570"
            stroke="#38BDF8"
            strokeOpacity="0.35"
            strokeWidth="2"
            strokeDasharray="6 10"
          />
        </svg>
      </div>

      {/* Vignette arrondie périphérique façon casque VR */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow:
            "inset 0 0 160px 50px rgba(2, 7, 16, 0.92), inset 0 0 60px 8px rgba(0, 163, 224, 0.08)",
        }}
      />

      {/* =====================================================================
          CARTE CENTRALE GLASSMORPHISM SOMBRE (Bordure cyan lumineuse)
      ===================================================================== */}
      <main className="relative z-10 w-full max-w-[430px]">
        <div className="relative overflow-hidden rounded-3xl border border-[#00A3E0]/45 bg-[#081A32]/72 p-7 sm:p-8 shadow-[0_0_70px_rgba(0,163,224,0.24),inset_0_0_32px_rgba(56,189,248,0.08)] backdrop-blur-2xl">
          {/* Liseré lumineux supérieur */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#00A3E0] to-transparent"
          />

          {/* En-tête : Logo UNIVEReSANTE VR + sous-titre officiel */}
          <div className="flex flex-col items-center text-center">
            <Logo
              variant="dark"
              subtitle="Portail Simulation Médicale & ECOS"
              className="justify-center"
            />

            <div className="mt-5 h-[1px] w-full bg-gradient-to-r from-transparent via-[#00A3E0]/35 to-transparent" />

            <div className="mt-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00A3E0]/30 bg-[#00A3E0]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#38BDF8]">
                <ShieldCheck className="h-3 w-3" />
                Accès Sécurisé
              </span>
              <h1 className="mt-2 font-display text-lg font-bold tracking-tight text-white">
                {mode === "login" && "Authentification Cockpit VR"}
                {mode === "signup" && "Créer votre accès enseignant"}
                {mode === "reset" && "Réinitialiser le mot de passe"}
              </h1>
            </div>
          </div>

          {/* Messages d'erreur / succès Supabase */}
          {errorMsg && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-400/40 bg-[#8B0E3E]/30 px-3.5 py-3 text-xs text-rose-100 backdrop-blur-md"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-3 text-xs text-emerald-100 backdrop-blur-md"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
              <span className="leading-relaxed">{successMsg}</span>
            </div>
          )}

          {/* Formulaire */}
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="login-fullname"
                  className="mb-1.5 block text-xs font-semibold text-slate-200"
                >
                  Nom complet
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#38BDF8]/70" />
                  <input
                    id="login-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Camille Laurent"
                    className="w-full rounded-xl border border-white/15 bg-[#040E1D]/75 py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/70 transition focus:border-[#00A3E0] focus:bg-[#051226] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/30"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold text-slate-200"
              >
                {mode === "login" ? "Identifiant ou Email" : "Email"}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#38BDF8]/70" />
                <input
                  id="login-email"
                  type={mode === "login" ? "text" : "email"}
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    mode === "login"
                      ? "admin ou prenom.nom@uvsq.fr"
                      : "prenom.nom@uvsq.fr"
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#040E1D]/75 py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/70 transition focus:border-[#00A3E0] focus:bg-[#051226] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/30"
                />
              </div>
            </div>

            {mode !== "reset" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Mot de passe
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="text-[11px] font-medium text-[#38BDF8]/85 transition hover:text-[#38BDF8]"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#38BDF8]/70" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/15 bg-[#040E1D]/75 py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-400/70 transition focus:border-[#00A3E0] focus:bg-[#051226] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? "Masquer le mot de passe"
                        : "Afficher le mot de passe"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-[#38BDF8]"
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
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-3 text-sm font-semibold text-white shadow-[0_0_20px_rgba(0,163,224,0.4)] transition-all duration-200 hover:brightness-110 hover:shadow-[0_0_30px_rgba(56,189,248,0.65)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Vérification en cours…</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "login" && "Connexion au Cockpit"}
                    {mode === "signup" && "Créer un compte"}
                    {mode === "reset" && "Envoyer le lien de réinitialisation"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Lien bascule Connexion / Création de compte */}
          <div className="mt-6 border-t border-white/10 pt-5 text-center text-xs text-slate-300">
            {mode === "login" ? (
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className="font-medium text-slate-300 transition hover:text-white"
              >
                Pas encore d&apos;accès ?{" "}
                <span className="font-semibold text-[#38BDF8] underline-offset-4 hover:underline">
                  Créer un compte
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="font-medium text-slate-300 transition hover:text-white"
              >
                Déjà un compte ?{" "}
                <span className="font-semibold text-[#38BDF8] underline-offset-4 hover:underline">
                  Se connecter
                </span>
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Fondu bas totalement épuré dans le noir profond (aucun bandeau ni URL) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#020710]"
      />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0B1E36]">
          <Loader2 className="h-7 w-7 animate-spin text-[#00A3E0]" />
        </div>
      }
    >
      <LoginCockpitContent />
    </Suspense>
  );
}
