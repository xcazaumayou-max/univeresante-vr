"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { MAIN_NAV_ITEMS, SETTINGS_NAV_ITEM } from "@/lib/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { cn, getInitials } from "@/lib/utils";

export function TopNavbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { profile, user, isPreviewMode, supabaseConfigured, signOut } =
    useAuth();
  const {
    isConfigured: isGeminiConfigured,
    hydrated: geminiHydrated,
    settings,
  } = useGeminiSettings();

  const isSettingsActive =
    pathname === SETTINGS_NAV_ITEM.href ||
    pathname.startsWith(`${SETTINGS_NAV_ITEM.href}/`);

  const displayName =
    profile?.full_name ||
    user?.email?.split("@")[0] ||
    (isPreviewMode ? "Dr. Camille Laurent" : "Utilisateur");

  return (
    <header className="no-print sticky top-0 z-40 w-full bg-[#0B1E36]/95 text-white backdrop-blur-xl border-b border-[#00A3E0]/30 shadow-[0_6px_30px_rgba(0,163,224,0.14)]">
      {/* Liseré lumineux supérieur institutionnel très fin */}
      <div className="h-[2px] w-full bg-gradient-to-r from-[#8B0E3E] via-[#00A3E0] to-[#38BDF8]" />

      <div className="mx-auto flex h-[66px] w-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* GAUCHE : Logo compact UNIVEReSANTE + VR Simulation Hub */}
        <Link
          href="/accueil"
          onClick={() => setMobileMenuOpen(false)}
          className="shrink-0 transition hover:opacity-95 focus:outline-none"
        >
          <Logo variant="dark" size="sm" subtitle="VR Simulation Hub" />
        </Link>

        {/* CENTRE : Onglets horizontaux de navigation */}
        <nav
          aria-label="Navigation principale"
          className="hidden xl:flex h-full items-center gap-1"
        >
          {MAIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.id}
                href={item.href}
                className={cn(
                  "group relative flex h-full items-center gap-2 px-3.5 text-[13px] font-medium transition-colors",
                  isActive
                    ? "text-white font-semibold"
                    : "text-slate-300/85 hover:text-white"
                )}
              >
                <span
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2.5 py-1.5 transition-all",
                    isActive
                      ? "bg-[#00A3E0]/15 text-white ring-1 ring-[#00A3E0]/35"
                      : "group-hover:bg-white/[0.06]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      isActive
                        ? "text-[#38BDF8]"
                        : "text-slate-400 group-hover:text-[#38BDF8]"
                    )}
                  />
                  <span className="whitespace-nowrap">{item.label}</span>
                </span>

                {/* Soulignement lumineux cyan électrique sur l'onglet actif */}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-3 right-3 h-[3px] rounded-t-full bg-gradient-to-r from-[#00A3E0] via-[#38BDF8] to-[#00A3E0] shadow-[0_0_12px_rgba(0,163,224,0.95)]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Version compacte Tablette / Laptop moyen (lg -> xl) */}
        <nav
          aria-label="Navigation principale compacte"
          className="hidden lg:flex xl:hidden h-full items-center gap-0.5"
        >
          {MAIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.id}
                href={item.href}
                title={item.label}
                className={cn(
                  "group relative flex h-full items-center px-2.5 text-xs font-medium transition-colors",
                  isActive
                    ? "text-white font-semibold"
                    : "text-slate-300/85 hover:text-white"
                )}
              >
                <span
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-all",
                    isActive
                      ? "bg-[#00A3E0]/15 text-white ring-1 ring-[#00A3E0]/35"
                      : "group-hover:bg-white/[0.06]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      isActive
                        ? "text-[#38BDF8]"
                        : "text-slate-400 group-hover:text-[#38BDF8]"
                    )}
                  />
                  <span className="whitespace-nowrap">{item.shortLabel}</span>
                </span>

                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-2 right-2 h-[3px] rounded-t-full bg-gradient-to-r from-[#00A3E0] via-[#38BDF8] to-[#00A3E0] shadow-[0_0_12px_rgba(0,163,224,0.95)]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* DROITE : Statut API / Connexion + Bouton Paramètres + Session */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Statut API Gemini & Connexion Supabase */}
          {geminiHydrated && (
            <Link
              href="/parametres"
              title={
                isGeminiConfigured
                  ? `API Gemini connectée (${settings.model}) · ${
                      supabaseConfigured ? "Supabase actif" : "Mode aperçu"
                    }`
                  : "Clé API Gemini non configurée — cliquez pour paramétrer"
              }
              className={cn(
                "hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                isGeminiConfigured
                  ? "border-[#00A3E0]/40 bg-[#00A3E0]/12 text-[#38BDF8] hover:bg-[#00A3E0]/20"
                  : "border-[#8B0E3E]/60 bg-[#8B0E3E]/25 text-rose-200 hover:bg-[#8B0E3E]/40"
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  isGeminiConfigured
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                    : "bg-amber-400"
                )}
              />
              <Sparkles className="h-3 w-3 hidden md:inline" />
              <span className="hidden 2xl:inline">
                {isGeminiConfigured ? "API Gemini OK" : "Clé Gemini"}
              </span>
              <span className="2xl:hidden">
                {isGeminiConfigured ? "API OK" : "API"}
              </span>
            </Link>
          )}

          {/* Indicateur connexion Supabase / Aperçu local */}
          <span
            title={
              isPreviewMode || !supabaseConfigured
                ? "Mode aperçu local"
                : "Connecté à Supabase"
            }
            className={cn(
              "hidden md:inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold",
              isPreviewMode || !supabaseConfigured
                ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
            )}
          >
            <Wifi className="h-3 w-3" />
            <span className="hidden 2xl:inline">
              {isPreviewMode || !supabaseConfigured ? "Aperçu" : "Cloud"}
            </span>
          </span>

          {/* Bouton Paramètres */}
          <Link
            href={SETTINGS_NAV_ITEM.href}
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
              isSettingsActive
                ? "border-[#00A3E0] bg-[#00A3E0]/20 text-white shadow-[0_0_14px_rgba(0,163,224,0.35)]"
                : "border-white/15 bg-[#122B4A]/80 text-slate-200 hover:border-[#00A3E0]/60 hover:bg-[#122B4A] hover:text-white"
            )}
          >
            <Settings
              className={cn(
                "h-3.5 w-3.5",
                isSettingsActive ? "text-[#38BDF8]" : "text-slate-300"
              )}
            />
            <span className="hidden sm:inline">Paramètres</span>
          </Link>

          {/* Avatar utilisateur & déconnexion rapide */}
          <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#122B4A]/65 py-1 pl-1.5 pr-1">
            <span
              title={displayName}
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#00A3E0] to-[#0284C7] text-[10px] font-bold text-white"
            >
              {getInitials(displayName)}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              title={isPreviewMode ? "Quitter le mode aperçu" : "Se déconnecter"}
              aria-label="Se déconnecter"
              className="rounded-lg p-1 text-slate-300 transition hover:bg-[#8B0E3E]/40 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Bouton menu mobile (< lg) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label={
              mobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu de navigation"
            }
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#00A3E0]/35 bg-[#122B4A] text-white transition hover:border-[#00A3E0] hover:bg-[#00A3E0]/20 lg:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {/* Halo inférieur cyan subtil */}
      <div
        aria-hidden="true"
        className="pointer-events-none h-[1px] w-full bg-gradient-to-r from-transparent via-[#00A3E0]/75 to-transparent"
      />

      {/* Menu déroulant responsive mobile & tablette */}
      {mobileMenuOpen && (
        <div className="border-t border-white/10 bg-[#0B1E36] px-4 py-3 shadow-2xl lg:hidden">
          <nav className="space-y-1">
            {MAIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                    isActive
                      ? "bg-[#00A3E0]/15 text-white ring-1 ring-[#00A3E0]/45"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        isActive ? "text-[#38BDF8]" : "text-slate-400"
                      )}
                    />
                    {item.label}
                  </span>
                  {isActive && (
                    <span className="h-2 w-2 rounded-full bg-[#38BDF8] shadow-[0_0_8px_#00A3E0]" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#00A3E0] to-[#0284C7] text-[11px] font-bold text-white">
                {getInitials(displayName)}
              </span>
              <span className="truncate text-xs font-medium text-slate-200">
                {displayName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void signOut();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#8B0E3E]/40 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
