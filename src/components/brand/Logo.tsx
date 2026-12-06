import React from "react";
import { cn } from "@/lib/utils";

interface LogoProps {
  compact?: boolean;
  variant?: "dark" | "light";
  className?: string;
}

export function Logo({
  compact = false,
  variant = "dark",
  className,
}: LogoProps) {
  const isDark = variant === "dark";

  return (
    <div className={cn("flex items-center gap-3 select-none", className)}>
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#00A3E0] via-[#0284C7] to-[#0B1E36] ring-1 ring-[#38BDF8]/40 shadow-glow">
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6 text-white"
          aria-hidden="true"
        >
          {/* Visière VR stylisée */}
          <rect
            x="4"
            y="10"
            width="28"
            height="16"
            rx="6"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          {/* Impulsion clinique / ECG intégrée */}
          <path
            d="M9 18H13.2L15.2 14L17.8 22L20.1 16.5L21.8 18H27"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Point focal institutionnel bordeaux / cyan */}
          <circle cx="18" cy="6.2" r="1.6" fill="#38BDF8" />
        </svg>
      </div>

      {!compact && (
        <div className="flex flex-col leading-tight">
          <span className="font-display text-[17px] font-bold tracking-tight">
            <span className={isDark ? "text-white" : "text-[#0B1E36]"}>
              UNIVER
            </span>
            <span className="mx-[0.5px] font-normal italic text-[#38BDF8]">
              e
            </span>
            <span className="text-[#00A3E0]">SANTE</span>{" "}
            <span className="rounded bg-[#00A3E0]/20 px-1.5 py-0.5 text-[11px] font-extrabold tracking-wider text-[#38BDF8] ring-1 ring-[#00A3E0]/40">
              VR
            </span>
          </span>
          <span
            className={cn(
              "mt-0.5 flex items-center gap-1.5 text-[10px] font-medium tracking-wide",
              isDark ? "text-slate-300/80" : "text-[#64748B]"
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#8B0E3E]" />
            UVSQ · Simone Veil Santé
          </span>
        </div>
      )}
    </div>
  );
}
