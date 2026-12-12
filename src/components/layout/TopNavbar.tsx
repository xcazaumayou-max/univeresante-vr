"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, Settings, X } from "lucide-react";
import { MAIN_NAV_ITEMS, SETTINGS_NAV_ITEM } from "@/lib/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { GROQ_PRIMARY_MODEL } from "@/lib/ai/provider";
import { cn, getInitials } from "@/lib/utils";

export function TopNavbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    profile,
    user,
    role,
    isSuperAdmin,
    canEdit,
    loading: authLoading,
    isPreviewMode,
    supabaseConfigured,
    signOut,
  } = useAuth();

  const roleBadge = isSuperAdmin
    ? {
        icon: "⚡",
        shortLabel: "Super-Admin",
        title:
          "Super-Administrateur : édition complète + gestion exclusive des utilisateurs",
        cls: "border-[#00A3E0]/55 bg-[#00A3E0]/20 text-[#38BDF8] shadow-[0_0_10px_rgba(0,163,224,0.3)]",
      }
    : canEdit || role === "editeur"
    ? {
        icon: "✏️",
        shortLabel: "Éditeur",
        title:
          "Éditeur pédagogique : droits complets d'édition sur les 4 onglets",
        cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
      }
    : {
        icon: "👁️",
        shortLabel: "Mode Consultation",
        title: "Statut Lecteur : consultation en lecture seule",
        cls: "border-white/15 bg-white/[0.06] text-slate-200",
      };
  const {
    isConfigured: isGeminiConfigured,
    hydrated: geminiHydrated,
    effectiveProvider,
    settings,
  } = useGeminiSettings();

  const isSettingsActive =
    pathname === SETTINGS_NAV_ITEM.href ||
    pathname.startsWith(`${SETTINGS_NAV_ITEM.href}/`);

  const displayName =
    profile?.full_name ||
    user?.email?.split("@")[0] ||
    (isPreviewMode ? "Dr. Camille Laurent" : "Utilisateur");

  const apiStatusTitle = !geminiHydrated
    ? "Vérification du statut API…"
    : isGeminiConfigured
    ? `IA active : ${
        effectiveProvider === "groq"
          ? `Groq (${GROQ_PRIMARY_MODEL})`
          : `Google Gemini (${settings.model})`
      } · ${
        supabaseConfigured && !isPreviewMode ? "Supabase actif" : "Aperçu local"
      }`
    : "Clé API IA (Groq ou Gemini) non configurée — ouvrir Paramètres";

  return (
    <header className="no-print sticky top-0 z-40 w-full bg-[#0B1E36]/95 text-white backdrop-blur-xl border-b border-[#00A3E0]/30 shadow-[0_6px_28px_rgba(0,163,224,0.14)]">
      {/* Liseré lumineux supérieur fin */}
      <div className="h-[2px] w-full bg-gradient-to-r from-[#8B0E3E] via-[#00A3E0] to-[#38BDF8]" />

      {/* Conteneur principal compact : aucune barre de défilement horizontale */}
      <div
        className={cn(
          "mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 overflow-hidden",
          pathname === "/accueil" || pathname === "/" ? "h-14" : "h-16"
        )}
      >
        {/* GAUCHE : Logo compact UNIVEReSANTE sur une seule ligne */}
        <Link
          href="/accueil"
          onClick={() => setMobileMenuOpen(false)}
          className="flex shrink-0 items-center gap-2 select-none transition hover:opacity-95 focus:outline-none"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#00A3E0] via-[#0284C7] to-[#0B1E36] ring-1 ring-[#38BDF8]/45 shadow-glow">
            <svg
              viewBox="0 0 36 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5 text-white"
              aria-hidden="true"
            >
              <rect
                x="4"
                y="10"
                width="28"
                height="16"
                rx="6"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <path
                d="M9 18H13.2L15.2 14L17.8 22L20.1 16.5L21.8 18H27"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="18" cy="6.2" r="1.6" fill="#38BDF8" />
            </svg>
          </span>

          <span className="whitespace-nowrap font-display text-sm sm:text-base font-semibold tracking-tight">
            <span className="text-white">UNIVER</span>
            <span className="font-normal italic text-[#38BDF8]">e</span>
            <span className="text-[#00A3E0]">SANTE</span>
            <span className="ml-1 rounded bg-[#00A3E0]/20 px-1 py-0.5 text-[10px] font-bold tracking-wider text-[#38BDF8] ring-1 ring-[#00A3E0]/40">
              VR
            </span>
          </span>
        </Link>

        {/* CENTRE : 6 onglets compacts en une seule ligne (md et +) */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex h-full min-w-0 items-center gap-0.5 lg:gap-1"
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
                  "group relative flex h-full shrink-0 items-center",
                  isActive ? "text-white" : "text-slate-300/85 hover:text-white"
                )}
              >
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 lg:px-2.5 py-1.5 text-xs font-medium tracking-tight transition-all",
                    isActive
                      ? "bg-[#00A3E0]/15 font-semibold text-white ring-1 ring-[#00A3E0]/40"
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
                  <span>{item.shortLabel}</span>
                </span>

                {/* Soulignement lumineux cyan électrique sur l'onglet actif */}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-gradient-to-r from-[#00A3E0] via-[#38BDF8] to-[#00A3E0] shadow-[0_0_10px_rgba(0,163,224,0.95)]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* DROITE : Badge Rôle + Paramètres + Déconnexion */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Badge discret du rôle actif (Super-Admin / Éditeur / Consultation) */}
          {!authLoading && (
            <span
              title={roleBadge.title}
              className={cn(
                "hidden sm:inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-tight",
                roleBadge.cls
              )}
            >
              <span>{roleBadge.icon}</span>
              <span className="hidden lg:inline">{roleBadge.shortLabel}</span>
            </span>
          )}

          {/* Bouton iconique compact Paramètres */}
          <Link
            href={SETTINGS_NAV_ITEM.href}
            onClick={() => setMobileMenuOpen(false)}
            title={`Paramètres · ${apiStatusTitle}`}
            aria-label="Paramètres"
            className={cn(
              "relative inline-flex items-center justify-center rounded-lg border p-2 transition",
              isSettingsActive
                ? "border-[#00A3E0] bg-[#00A3E0]/20 text-[#38BDF8] shadow-[0_0_12px_rgba(0,163,224,0.4)]"
                : "border-white/15 bg-[#122B4A]/75 text-slate-200 hover:border-[#00A3E0]/60 hover:bg-[#122B4A] hover:text-[#38BDF8]"
            )}
          >
            <Settings className="h-4 w-4" />
            {geminiHydrated && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-[#0B1E36]",
                  isGeminiConfigured ? "bg-emerald-400" : "bg-[#8B0E3E]"
                )}
              />
            )}
          </Link>

          {/* Bouton discret Déconnexion (à côté de Paramètres) */}
          <button
            type="button"
            onClick={() => void signOut()}
            title={`Déconnexion (${displayName})`}
            aria-label="Déconnexion"
            className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-[#122B4A]/65 px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:border-[#8B0E3E]/60 hover:bg-[#8B0E3E]/35 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="hidden xl:inline">Déconnexion</span>
          </button>

          {/* Bouton menu mobile (< md) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label={
              mobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu de navigation"
            }
            aria-expanded={mobileMenuOpen}
            className="inline-flex items-center justify-center rounded-lg border border-[#00A3E0]/35 bg-[#122B4A] p-2 text-white transition hover:border-[#00A3E0] hover:bg-[#00A3E0]/20 md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Halo inférieur cyan subtil */}
      <div
        aria-hidden="true"
        className="pointer-events-none h-[1px] w-full bg-gradient-to-r from-transparent via-[#00A3E0]/75 to-transparent"
      />

      {/* Menu déroulant mobile (< md) */}
      {mobileMenuOpen && (
        <div className="border-t border-white/10 bg-[#0B1E36] px-4 py-3 shadow-2xl md:hidden">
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
                    "flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition",
                    isActive
                      ? "bg-[#00A3E0]/15 text-white ring-1 ring-[#00A3E0]/45"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Icon
                      className={cn(
                        "h-4 w-4",
                        isActive ? "text-[#38BDF8]" : "text-slate-400"
                      )}
                    />
                    {item.shortLabel}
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
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#00A3E0] to-[#0284C7] text-[10px] font-bold text-white">
                {getInitials(displayName)}
              </span>
              <div className="min-w-0">
                <span className="block truncate text-xs font-medium text-slate-200">
                  {displayName}
                </span>
                <span className="block text-[10px] text-[#38BDF8]">
                  {roleBadge.icon} {roleBadge.shortLabel}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void signOut();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-[#8B0E3E]/40 hover:text-white"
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
