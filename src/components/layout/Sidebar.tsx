"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { MAIN_NAV_ITEMS, SETTINGS_NAV_ITEM } from "@/lib/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { cn, getInitials } from "@/lib/utils";
import { USER_ROLE_LABELS } from "@/types/database";

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { profile, user, isPreviewMode, loading, signOut } = useAuth();
  const { isConfigured: isGeminiConfigured, hydrated: geminiHydrated } =
    useGeminiSettings();

  const displayName =
    profile?.full_name ||
    user?.email?.split("@")[0] ||
    (isPreviewMode ? "Dr. Camille Laurent" : "Utilisateur");

  const displayEmail = profile?.email || user?.email || "Session active";
  const displayRole = profile?.role
    ? USER_ROLE_LABELS[profile.role]
    : "Enseignant / Clinicien";

  const initials = getInitials(profile?.full_name, profile?.email || user?.email);

  const isSettingsActive =
    pathname === SETTINGS_NAV_ITEM.href ||
    pathname.startsWith(`${SETTINGS_NAV_ITEM.href}/`);

  const SettingsIcon = SETTINGS_NAV_ITEM.icon;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1E36] text-white border-r border-white/10">
      {/* Fine ligne supérieure aux couleurs institutionnelles (Bordeaux Paris-Saclay -> Cyan VR) */}
      <div className="h-1 w-full bg-gradient-to-r from-[#8B0E3E] via-[#00A3E0] to-[#38BDF8]" />

      {/* En-tête : Logo UNIVEReSANTE VR */}
      <div className="flex h-[70px] shrink-0 items-center justify-between border-b border-white/10 px-5">
        <Link
          href="/ecos"
          onClick={onCloseMobile}
          className="focus:outline-none"
        >
          <Logo variant="dark" />
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fermer le menu de navigation"
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation principale : 4 onglets */}
      <nav
        aria-label="Navigation principale"
        className="flex-1 overflow-y-auto px-3.5 py-5 space-y-1.5"
      >
        <div className="flex items-center justify-between px-3 pb-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Simulation &amp; ECOS
          </span>
          <span className="rounded-full bg-[#8B0E3E]/30 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-200 ring-1 ring-[#8B0E3E]/60">
            Paris-Saclay
          </span>
        </div>

        {MAIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={onCloseMobile}
              className={cn(
                "group relative flex items-start gap-3 rounded-xl px-3 py-2.5 transition-all",
                isActive
                  ? "bg-[#00A3E0]/15 text-[#38BDF8] ring-1 ring-[#00A3E0]/30 shadow-sm"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#00A3E0] shadow-[0_0_10px_#00A3E0]"
                />
              )}

              <span
                className={cn(
                  "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                  isActive
                    ? "bg-[#00A3E0]/20 text-[#00A3E0] ring-1 ring-[#00A3E0]/40"
                    : "bg-white/5 text-slate-400 ring-1 ring-white/10 group-hover:bg-white/10 group-hover:text-[#38BDF8]"
                )}
              >
                <Icon className="h-4 w-4" />
              </span>

              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block truncate text-sm font-semibold leading-snug",
                    isActive
                      ? "text-[#38BDF8]"
                      : "text-slate-100 group-hover:text-white"
                  )}
                >
                  {item.label}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block truncate text-[11px]",
                    isActive ? "text-sky-200/80" : "text-slate-400"
                  )}
                >
                  {item.shortDescription}
                </span>
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Bas de barre latérale : Paramètres + État de session utilisateur */}
      <div className="shrink-0 border-t border-white/10 p-3.5 space-y-3 bg-[#08172B]/70">
        <Link
          href={SETTINGS_NAV_ITEM.href}
          onClick={onCloseMobile}
          className={cn(
            "group relative flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
            isSettingsActive
              ? "bg-[#00A3E0]/15 text-[#38BDF8] ring-1 ring-[#00A3E0]/30"
              : "text-slate-300 hover:bg-white/5 hover:text-white"
          )}
        >
          {isSettingsActive && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#00A3E0]"
            />
          )}

          <span className="flex items-center gap-3 min-w-0">
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                isSettingsActive
                  ? "bg-[#00A3E0]/20 text-[#00A3E0] ring-1 ring-[#00A3E0]/40"
                  : "bg-white/5 text-slate-400 ring-1 ring-white/10 group-hover:bg-white/10 group-hover:text-[#38BDF8]"
              )}
            >
              <SettingsIcon className="h-4 w-4" />
            </span>
            <span className="truncate font-semibold">
              {SETTINGS_NAV_ITEM.label}
            </span>
          </span>

          {geminiHydrated && (
            <span
              title={
                isGeminiConfigured
                  ? "Clé API Gemini configurée localement"
                  : "Clé API Gemini non configurée"
              }
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                isGeminiConfigured
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30"
                  : "bg-[#8B0E3E]/40 text-rose-200 ring-1 ring-[#8B0E3E]/70"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isGeminiConfigured ? "bg-emerald-400" : "bg-rose-400"
                )}
              />
              {isGeminiConfigured ? "IA OK" : "Clé IA"}
            </span>
          )}
        </Link>

        {/* Carte d'état de session utilisateur */}
        <div className="rounded-xl border border-white/10 bg-[#122B4A]/70 p-3">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#00A3E0] to-[#0284C7] text-xs font-bold text-white shadow-sm ring-1 ring-[#38BDF8]/40">
              {initials}
              <span
                title={isPreviewMode ? "Mode aperçu local" : "Session active"}
                className={cn(
                  "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#122B4A]",
                  isPreviewMode ? "bg-amber-400" : "bg-emerald-400"
                )}
              />
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">
                {loading ? "Chargement…" : displayName}
              </p>
              <p className="truncate text-[11px] text-[#38BDF8]/90">
                {isPreviewMode ? "Mode aperçu local" : displayRole}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition hover:bg-[#8B0E3E]/40 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 truncate border-t border-white/10 pt-2 text-[11px] text-slate-400">
            {displayEmail}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Barre latérale fixe sur Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 lg:block">
        {sidebarContent}
      </aside>

      {/* Tiroir rétractable sur Mobile & Tablette */}
      <div
        className={cn(
          "fixed inset-0 z-50 lg:hidden transition-opacity duration-200",
          mobileOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className="absolute inset-0 bg-[#0B1E36]/60 backdrop-blur-[2px]"
        />
        <aside
          className={cn(
            "relative h-full w-72 max-w-[85vw] shadow-2xl transition-transform duration-200 ease-out",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {sidebarContent}
        </aside>
      </div>
    </>
  );
}
