"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { createClient } from "@/lib/supabase/client";

export default function EnAttentePage() {
  const router = useRouter();
  const { user, profile, accountStatus, refreshProfile, signOut } = useAuth();
  const [checking, setChecking] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const isRefused = accountStatus === "refuse";
  const email = profile?.email ?? user?.email ?? null;

  const handleCheckApproval = async () => {
    setChecking(true);
    setStatusFeedback(null);
    try {
      const supabase = createClient();
      if (supabase && user) {
        const { data } = await supabase
          .from("profiles")
          .select("status")
          .eq("id", user.id)
          .maybeSingle();

        const currentStatus = (data as { status?: string } | null)?.status;
        await refreshProfile();

        if (currentStatus === "actif") {
          router.replace("/accueil");
          router.refresh();
          return;
        }
        if (currentStatus === "refuse") {
          setStatusFeedback(
            "Votre demande d'accès n'a pas été approuvée par le Super Admin."
          );
          return;
        }
      }

      setStatusFeedback(
        "Votre compte est toujours en attente de validation par le Super Admin."
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0B1E36] px-4 py-10 text-white">
      {/* Arrière-plan Cockpit VR */}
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

      {/* Anneaux concentriques cyan */}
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

      {/* Carte centrale Glassmorphism */}
      <main className="relative z-10 w-full max-w-[500px]">
        <div className="relative overflow-hidden rounded-3xl border border-[#00A3E0]/45 bg-[#081A32]/78 p-7 sm:p-9 shadow-[0_0_70px_rgba(0,163,224,0.24),inset_0_0_32px_rgba(56,189,248,0.08)] backdrop-blur-2xl">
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

            <div
              className={
                isRefused
                  ? "mt-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-400/40 bg-[#8B0E3E]/35 text-rose-300"
                  : "mt-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.2)]"
              }
            >
              {isRefused ? (
                <ShieldAlert className="h-7 w-7" />
              ) : (
                <Clock className="h-7 w-7" />
              )}
            </div>

            <span
              className={
                isRefused
                  ? "mt-4 inline-flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-[#8B0E3E]/30 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-200"
                  : "mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-200"
              }
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isRefused ? "Accès non approuvé" : "Validation Super Admin requise"}
            </span>

            <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-white">
              {isRefused
                ? "Demande d'accès refusée"
                : "Compte en attente de validation"}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              {isRefused
                ? "Votre demande d'accès à UNIVEReSANTE RV n'a pas été validée par le Super Admin. Contactez l'équipe pédagogique si vous pensez qu'il s'agit d'une erreur."
                : "⏳ Votre compte a été créé avec succès ! Il est actuellement en attente de validation par le Super Admin d'UNIVEReSANTE RV. Vous pourrez accéder aux cas et à la simulation dès son approbation."}
            </p>

            {email && (
              <div className="mt-5 w-full rounded-xl border border-white/10 bg-[#040E1D]/70 px-4 py-2.5 text-xs text-slate-300">
                Compte connecté :{" "}
                <strong className="font-semibold text-[#38BDF8]">
                  {email}
                </strong>
              </div>
            )}

            {statusFeedback && (
              <p className="mt-4 rounded-xl border border-[#00A3E0]/30 bg-[#00A3E0]/10 px-3.5 py-2 text-xs text-[#38BDF8]">
                {statusFeedback}
              </p>
            )}

            <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
              {!isRefused && (
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => void handleCheckApproval()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(0,163,224,0.35)] transition hover:brightness-110 disabled:opacity-60"
                >
                  {checking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  Vérifier mon statut
                </button>
              )}

              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-rose-400/50 hover:bg-[#8B0E3E]/40 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                Se déconnecter
              </button>
            </div>
          </div>
        </div>
      </main>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#020710]"
      />
    </div>
  );
}
