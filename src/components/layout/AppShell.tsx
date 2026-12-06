"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { TopNavbar } from "@/components/layout/TopNavbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isCockpitHome = pathname === "/accueil" || pathname === "/";

  return (
    <div
      className={
        isCockpitHome
          ? "flex min-h-screen flex-col bg-[#02060D] text-white"
          : "flex min-h-screen flex-col bg-[#F8FAFC] text-[#0B1E36]"
      }
    >
      <TopNavbar />

      {isCockpitHome ? (
        <main className="relative flex flex-1 flex-col overflow-hidden">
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
