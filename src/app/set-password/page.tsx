"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { USER_ROLE_LABELS } from "@/types/database";

const WELCOME_TOAST_STORAGE_KEY = "univeresante_welcome_toast";

function parseHashParams(hash: string): URLSearchParams {
  const clean = hash.startsWith("#") ? hash.slice(1) : hash;
  return new URLSearchParams(clean);
}

function SetPasswordContent() {
  const router = useRouter();
  const { user, role, refreshProfile, supabaseConfigured } = useAuth();

  const [initializing, setInitializing] = useState(true);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) {
      setInitError(
        "Authentification Supabase non configurée sur cet environnement."
      );
      setInitializing(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setInitError("Client Supabase indisponible.");
      setInitializing(false);
      return;
    }

    let cancelled = false;

    const establishSessionFromUrl = async () => {
      try {
        const hashParams = parseHashParams(window.location.hash);
        const searchParams = new URLSearchParams(window.location.search);

        // 1. Vérifier si Supabase a retourné une erreur explicite dans le hash ou la query
        const urlErrorDesc =
          hashParams.get("error_description") ||
          searchParams.get("error_description") ||
          hashParams.get("error") ||
          searchParams.get("error");

        if (urlErrorDesc) {
          if (!cancelled) {
            setInitError(
              "Ce lien d'invitation ou de réinitialisation a expiré ou a déjà été utilisé. Demandez une nouvelle invitation à l'administrateur."
            );
            setInitializing(false);
          }
          return;
        }

        // 2. Flux Implicit / Hash (#access_token=...&refresh_token=...&type=invite|recovery)
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (accessToken && refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          // Nettoie immédiatement les jetons sensibles de la barre d'adresse
          window.history.replaceState(null, "", "/set-password");

          if (error || !data.session?.user) {
            if (!cancelled) {
              setInitError(
                "Impossible de valider votre jeton d'invitation. Le lien a peut-être expiré."
              );
              setInitializing(false);
            }
            return;
          }

          if (!cancelled) {
            setSessionEmail(data.session.user.email ?? null);
            await refreshProfile();
            setInitializing(false);
          }
          return;
        }

        // 3. Flux OTP token_hash (?token_hash=...&type=invite|recovery)
        const tokenHash = searchParams.get("token_hash");
        const rawType = searchParams.get("type");
        if (tokenHash && rawType) {
          const otpType = rawType as EmailOtpType;
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          });

          window.history.replaceState(null, "", "/set-password");

          if (error || !data.session?.user) {
            if (!cancelled) {
              setInitError(
                "Ce lien d'invitation n'est plus valide ou a déjà été utilisé."
              );
              setInitializing(false);
            }
            return;
          }

          if (!cancelled) {
            setSessionEmail(data.session.user.email ?? null);
            await refreshProfile();
            setInitializing(false);
          }
          return;
        }

        // 4. Flux PKCE (?code=...)
        const code = searchParams.get("code");
        if (code) {
          const { data, error } =
            await supabase.auth.exchangeCodeForSession(code);

          window.history.replaceState(null, "", "/set-password");

          if (error || !data.session?.user) {
            if (!cancelled) {
              setInitError(
                "Ce lien d'invitation a expiré ou a déjà été validé."
              );
              setInitializing(false);
            }
            return;
          }

          if (!cancelled) {
            setSessionEmail(data.session.user.email ?? null);
            await refreshProfile();
            setInitializing(false);
          }
          return;
        }

        // 5. Session déjà établie (ex: après /auth/callback ou auto-détection Supabase)
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user) {
          if (!cancelled) {
            setSessionEmail(session.user.email ?? null);
            await refreshProfile();
            setInitializing(false);
          }
          return;
        }

        // Aucun jeton ni session active
        if (!cancelled) {
          setInitError(
            "Aucun lien d'invitation actif détecté. Ouvrez le lien reçu dans votre e-mail d'invitation ou connectez-vous."
          );
          setInitializing(false);
        }
      } catch {
        if (!cancelled) {
          setInitError(
            "Erreur lors de la vérification de votre invitation. Réessayez depuis le lien reçu par e-mail."
          );
          setInitializing(false);
        }
      }
    };

    void establishSessionFromUrl();

    return () => {
      cancelled = true;
    };
  }, [refreshProfile, supabaseConfigured]);

  const effectiveEmail = sessionEmail ?? user?.email ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg(
        "Le mot de passe doit contenir au moins 6 caractères pour sécuriser votre accès."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg("Les deux mots de passe ne correspondent pas.");
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setErrorMsg("Client Supabase indisponible.");
      return;
    }

    setSubmitting(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("same password") || lower.includes("different from")) {
          setErrorMsg("Veuillez choisir un nouveau mot de passe différent.");
        } else {
          setErrorMsg(
            `Impossible d'enregistrer le mot de passe : ${error.message}`
          );
        }
        return;
      }

      await refreshProfile();

      const welcomeMessage =
        "Votre compte est validé ! Bienvenue dans l'équipe.";
      setSuccessMsg(welcomeMessage);

      try {
        window.sessionStorage.setItem(
          WELCOME_TOAST_STORAGE_KEY,
          welcomeMessage
        );
      } catch {
        // Ignoré si sessionStorage indisponible
      }

      window.setTimeout(() => {
        router.replace("/accueil");
        router.refresh();
      }, 900);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0B1E36] px-4 py-10 text-white">
      {/* Arrière-plan Cockpit VR identique à /login */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 64% at 50% 48%, rgba(0, 163, 224, 0.22) 0%, rgba(11, 30, 54, 0.92) 45%, rgba(5, 14, 28, 0.98) 78%, #020710 100%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#8B0E3E]/12 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-navy-grid opacity-30"
      />

      {/* Anneaux de visée cyan */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="absolute h-[760px] w-[760px] rounded-full border border-[#00A3E0]/15 animate-hud-spin-slow" />
        <div className="absolute h-[600px] w-[600px] rounded-full border border-dashed border-[#00A3E0]/30 animate-hud-spin-reverse" />
        <div className="absolute h-[480px] w-[480px] rounded-full border border-[#38BDF8]/25 shadow-[0_0_60px_rgba(0,163,224,0.16)] animate-pulse" />
      </div>

      {/* Vignette périphérique casque VR */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow:
            "inset 0 0 160px 50px rgba(2, 7, 16, 0.92), inset 0 0 60px 8px rgba(0, 163, 224, 0.08)",
        }}
      />

      {/* Carte centrale Glassmorphism sombre */}
      <main className="relative z-10 w-full max-w-[460px]">
        <div className="relative overflow-hidden rounded-3xl border border-[#00A3E0]/45 bg-[#081A32]/75 p-7 sm:p-8 shadow-[0_0_70px_rgba(0,163,224,0.24),inset_0_0_32px_rgba(56,189,248,0.08)] backdrop-blur-2xl">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#00A3E0] to-transparent"
          />

          <div className="flex flex-col items-center text-center">
            <Logo
              variant="dark"
              subtitle="Portail Simulation Médicale & ECOS"
              className="justify-center"
            />

            <div className="mt-5 h-[1px] w-full bg-gradient-to-r from-transparent via-[#00A3E0]/35 to-transparent" />

            <div className="mt-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00A3E0]/35 bg-[#00A3E0]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
                <ShieldCheck className="h-3 w-3" />
                Finalisation de votre accès
              </span>
              <h1 className="mt-2.5 font-display text-lg sm:text-xl font-bold tracking-tight text-white">
                Bienvenue sur UNIVEReSANTE VR
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Définissez votre mot de passe pour finaliser votre accès
              </p>
            </div>
          </div>

          {initializing ? (
            <div className="mt-8 flex flex-col items-center justify-center gap-3 py-6 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#38BDF8]" />
              <p className="text-xs text-slate-300">
                Vérification sécurisée de votre lien d&apos;invitation…
              </p>
            </div>
          ) : initError ? (
            <div className="mt-6 space-y-5">
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-400/40 bg-[#8B0E3E]/30 px-4 py-3.5 text-xs text-rose-100"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <span className="leading-relaxed">{initError}</span>
              </div>

              <Link
                href="/login"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#00A3E0]/40 bg-[#00A3E0]/15 px-4 py-2.5 text-xs font-semibold text-[#38BDF8] transition hover:bg-[#00A3E0]/25"
              >
                Retour à la page de connexion
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {/* Rappel du compte invité + rôle attribué */}
              {effectiveEmail && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#040E1D]/65 px-3.5 py-2.5 text-xs">
                  <span className="truncate font-medium text-slate-200">
                    {effectiveEmail}
                  </span>
                  <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                    {USER_ROLE_LABELS[role]}
                  </span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-400/40 bg-[#8B0E3E]/30 px-3.5 py-3 text-xs text-rose-100"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-3 text-xs font-medium text-emerald-100"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  <span className="leading-relaxed">{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1.5 block text-xs font-semibold text-slate-200"
                  >
                    Nouveau mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#38BDF8]/70" />
                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Minimum 6 caractères"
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

                <div>
                  <label
                    htmlFor="confirm-password"
                    className="mb-1.5 block text-xs font-semibold text-slate-200"
                  >
                    Confirmation du mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#38BDF8]/70" />
                    <input
                      id="confirm-password"
                      type={showConfirm ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Répétez votre mot de passe"
                      className="w-full rounded-xl border border-white/15 bg-[#040E1D]/75 py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-400/70 transition focus:border-[#00A3E0] focus:bg-[#051226] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={
                        showConfirm
                          ? "Masquer la confirmation"
                          : "Afficher la confirmation"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-[#38BDF8]"
                    >
                      {showConfirm ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || Boolean(successMsg)}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-3 text-sm font-semibold text-white shadow-[0_0_20px_rgba(0,163,224,0.4)] transition-all duration-200 hover:brightness-110 hover:shadow-[0_0_30px_rgba(56,189,248,0.65)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Validation en cours…</span>
                    </>
                  ) : successMsg ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Redirection vers le Cockpit…</span>
                    </>
                  ) : (
                    <>
                      <span>Définir mon mot de passe</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </main>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#020710]"
      />
    </div>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0B1E36]">
          <Loader2 className="h-7 w-7 animate-spin text-[#00A3E0]" />
        </div>
      }
    >
      <SetPasswordContent />
    </Suspense>
  );
}
