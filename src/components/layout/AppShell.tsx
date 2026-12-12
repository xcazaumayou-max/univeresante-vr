"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";
import { TopNavbar } from "@/components/layout/TopNavbar";

const WELCOME_TOAST_STORAGE_KEY = "univeresante_welcome_toast";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isCockpitHome = pathname === "/accueil" || pathname === "/";
  const [welcomeToast, setWelcomeToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(WELCOME_TOAST_STORAGE_KEY);
      if (stored) {
        setWelcomeToast(stored);
        window.sessionStorage.removeItem(WELCOME_TOAST_STORAGE_KEY);
      }
    } catch {
      // Ignoré si sessionStorage indisponible
    }
  }, [pathname]);

  useEffect(() => {
    if (!welcomeToast) return;
    const timer = window.setTimeout(() => setWelcomeToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [welcomeToast]);

  return (
    <div
      className={
        isCockpitHome
          ? "flex min-h-screen lg:h-screen lg:max-h-screen lg:overflow-hidden flex-col bg-[#02060D] text-white"
          : "flex min-h-screen flex-col bg-[#F8FAFC] text-[#0B1E36]"
      }
    >
      <TopNavbar />

      {welcomeToast && (
        <div
          role="status"
          className="no-print fixed right-5 top-20 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-emerald-400/50 bg-[#0B1E36]/95 px-4 py-3 text-xs font-semibold text-emerald-100 shadow-[0_12px_36px_rgba(0,0,0,0.45)] backdrop-blur-xl"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="leading-relaxed">{welcomeToast}</span>
          <button
            type="button"
            onClick={() => setWelcomeToast(null)}
            aria-label="Fermer la notification"
            className="ml-1 rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {isCockpitHome ? (
        <main className="relative flex flex-1 min-h-0 flex-col lg:overflow-hidden">
          {children}
        </main>
      ) : (
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      )}
    </div>
  );
}
