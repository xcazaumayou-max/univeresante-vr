"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Sparkles, Database } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { findNavItemByPath } from "@/lib/navigation";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { useAuth } from "@/components/auth/AuthProvider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const activeNav = findNavItemByPath(pathname);
  const {
    isConfigured: isGeminiConfigured,
    hydrated: geminiHydrated,
    settings,
  } = useGeminiSettings();
  const { isPreviewMode } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0B1E36]">
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-h-screen flex-col lg:pl-72">
        {/* Barre supérieure institutionnelle */}
        <header className="sticky top-0 z-20 flex h-[74px] items-center justify-between gap-4 border-b border-[#CBD5E1]/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir la navigation"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-display text-base sm:text-lg font-bold tracking-tight text-[#0B1E36]">
                  {activeNav.label}
                </h1>
                <span className="hidden xl:inline-flex items-center gap-1 rounded-full bg-[#FDF2F6] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8B0E3E] ring-1 ring-[#8B0E3E]/20">
                  Cafés Simulation · UVSQ
                </span>
              </div>
              <p className="hidden truncate text-xs text-[#64748B] sm:block">
                {activeNav.shortDescription}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {isPreviewMode && (
              <Link
                href="/parametres"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#8B0E3E]/25 bg-[#FDF2F6] px-3 py-1.5 text-xs font-semibold text-[#8B0E3E] transition hover:bg-[#FCE7EF]"
              >
                <Database className="h-3.5 w-3.5 text-[#8B0E3E]" />
                <span>Aperçu local</span>
              </Link>
            )}

            {geminiHydrated && (
              <Link
                href="/parametres"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  isGeminiConfigured
                    ? "border-[#00A3E0]/35 bg-[#EEF9FE] text-[#0369A1] hover:bg-[#DAF1FC]"
                    : "border-[#CBD5E1] bg-white text-[#0B1E36] hover:border-[#00A3E0] hover:text-[#00A3E0]"
                }`}
              >
                <Sparkles
                  className={`h-3.5 w-3.5 ${
                    isGeminiConfigured ? "text-[#00A3E0]" : "text-[#8B0E3E]"
                  }`}
                />
                <span className="hidden sm:inline">
                  {isGeminiConfigured
                    ? `Gemini prêt (${settings.model})`
                    : "Configurer la clé Gemini"}
                </span>
                <span className="sm:hidden">
                  {isGeminiConfigured ? "Gemini OK" : "Clé Gemini"}
                </span>
              </Link>
            )}
          </div>
        </header>

        {/* Zone principale */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
