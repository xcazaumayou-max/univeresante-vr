"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface LoginVrRingsProps {
  loading?: boolean;
  className?: string;
}

const CENTER = 450;

/**
 * Construit un tracé SVG de graduations radiales HUD autour du centre.
 */
function buildTickMarks(
  count: number,
  innerR: number,
  outerR: number,
  majorEvery: number,
  majorExtra: number
): { minorPath: string; majorPath: string } {
  const minor: string[] = [];
  const major: string[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i * Math.PI * 2) / count - Math.PI / 2;
    const isMajor = majorEvery > 0 && i % majorEvery === 0;
    const r0 = isMajor ? innerR - majorExtra : innerR;
    const r1 = outerR;

    const x1 = CENTER + Math.cos(angle) * r0;
    const y1 = CENTER + Math.sin(angle) * r0;
    const x2 = CENTER + Math.cos(angle) * r1;
    const y2 = CENTER + Math.sin(angle) * r1;

    const seg = `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
    if (isMajor) {
      major.push(seg);
    } else {
      minor.push(seg);
    }
  }

  return {
    minorPath: minor.join(" "),
    majorPath: major.join(" "),
  };
}

// Graduations HUD pré-calculées (zéro coût CPU au rendu)
const OUTER_TICKS = buildTickMarks(72, 396, 405, 6, 7);
const INNER_TICKS = buildTickMarks(36, 267, 274, 3, 5);

/**
 * Anneaux concentriques rotatifs HUD VR affichés derrière la carte de connexion.
 * - Au repos : 4 anneaux en rotation linéaire continue à vitesses et sens alternés (24s, 16s, 10s, 14s).
 * - Pendant la connexion (`loading = true`) : rotation accélérée (2.2s–4s) et halo cyan intensifié.
 * - Strictement `pointer-events-none`, `overflow-hidden`, `z-0`, et compatible `prefers-reduced-motion`.
 */
export function LoginVrRings({ loading = false, className }: LoginVrRingsProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden select-none",
        className
      )}
    >
      {/* Halo radial d'initialisation VR centré derrière la carte */}
      <div
        className={cn(
          "absolute h-[540px] w-[540px] sm:h-[680px] sm:w-[680px] rounded-full blur-3xl transition-all duration-500",
          loading
            ? "scale-105 bg-[#22d3ee]/24 opacity-100"
            : "scale-100 bg-[#38bdf8]/12 opacity-80"
        )}
      />

      {/* Conteneur carré parfaitement centré pour les 4 anneaux concentriques */}
      <div
        className={cn(
          "relative h-[640px] w-[640px] sm:h-[820px] sm:w-[820px] lg:h-[890px] lg:w-[890px] shrink-0 transition-[filter,opacity] duration-500",
          loading
            ? "opacity-100 drop-shadow-[0_0_24px_rgba(34,211,238,0.68)]"
            : "opacity-85 drop-shadow-[0_0_12px_rgba(56,189,248,0.38)]"
        )}
      >
        {/* ===================================================================
            COUCHE STATIQUE : Repères cardinaux de visée VR
        =================================================================== */}
        <svg
          viewBox="0 0 900 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0 h-full w-full"
        >
          <g
            stroke="#38bdf8"
            strokeOpacity={loading ? "0.52" : "0.28"}
            strokeWidth="1.2"
            strokeLinecap="round"
          >
            <line x1="450" y1="18" x2="450" y2="62" />
            <line x1="450" y1="838" x2="450" y2="882" />
            <line x1="18" y1="450" x2="62" y2="450" />
            <line x1="838" y1="450" x2="882" y2="450" />
          </g>
          {/* Petits chevrons de centrage */}
          <path
            d="M443 72 L450 80 L457 72 M443 828 L450 820 L457 828 M72 443 L80 450 L72 457 M828 443 L820 450 L828 457"
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.8" : "0.42"}
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* ===================================================================
            ANNEAU 1 (EXTERNE) : Sens horaire — 24s repos / 4s chargement
        =================================================================== */}
        <svg
          viewBox="0 0 900 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={cn(
            "absolute inset-0 h-full w-full will-change-transform",
            loading ? "animate-vr-ring-outer-fast" : "animate-vr-ring-outer"
          )}
        >
          {/* Rail externe discontinu cyan */}
          <circle
            cx="450"
            cy="450"
            r="418"
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.78" : "0.42"}
            strokeWidth={loading ? "2" : "1.5"}
            strokeDasharray="145 78 36 62 110 95"
            strokeLinecap="round"
          />
          {/* Rail fin continu d'assise */}
          <circle
            cx="450"
            cy="450"
            r="406"
            stroke="#38bdf8"
            strokeOpacity={loading ? "0.35" : "0.18"}
            strokeWidth="1"
          />
          {/* Graduations HUD périphériques */}
          <path
            d={OUTER_TICKS.minorPath}
            stroke="#38bdf8"
            strokeOpacity={loading ? "0.52" : "0.28"}
            strokeWidth="1"
            strokeLinecap="round"
          />
          <path
            d={OUTER_TICKS.majorPath}
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.88" : "0.52"}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* 4 balises orbitales lumineuses */}
          {[0, 90, 180, 270].map((deg) => {
            const rad = ((deg - 45) * Math.PI) / 180;
            const x = CENTER + Math.cos(rad) * 418;
            const y = CENTER + Math.sin(rad) * 418;
            return (
              <circle
                key={deg}
                cx={x.toFixed(1)}
                cy={y.toFixed(1)}
                r={loading ? "3.4" : "2.6"}
                fill="#E0F2FE"
                stroke="#22d3ee"
                strokeWidth="1.2"
              />
            );
          })}
        </svg>

        {/* ===================================================================
            ANNEAU 2 (INTERMÉDIAIRE EXTERNE) : Anti-horaire — 16s / 3s
        =================================================================== */}
        <svg
          viewBox="0 0 900 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={cn(
            "absolute inset-0 h-full w-full will-change-transform",
            loading ? "animate-vr-ring-mid-fast" : "animate-vr-ring-mid"
          )}
        >
          {/* Arcs principaux segmentés bleu électrique */}
          <circle
            cx="450"
            cy="450"
            r="354"
            stroke="#38bdf8"
            strokeOpacity={loading ? "0.86" : "0.52"}
            strokeWidth={loading ? "2.4" : "1.8"}
            strokeDasharray="175 68 24 46 125 88"
            strokeLinecap="round"
          />
          {/* Arcs d'accentuation opposés façon visière VR */}
          <circle
            cx="450"
            cy="450"
            r="364"
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.92" : "0.58"}
            strokeWidth={loading ? "3.2" : "2.6"}
            strokeDasharray="88 1055"
            strokeDashoffset="-110"
            strokeLinecap="round"
          />
          {/* Piste pointillée fine interne */}
          <circle
            cx="450"
            cy="450"
            r="340"
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.62" : "0.32"}
            strokeWidth="1.2"
            strokeDasharray="4 11"
          />
        </svg>

        {/* ===================================================================
            ANNEAU 3 (INTERNE PROCHE CARTE) : Sens horaire — 10s / 2.2s
        =================================================================== */}
        <svg
          viewBox="0 0 900 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={cn(
            "absolute inset-0 h-full w-full will-change-transform",
            loading ? "animate-vr-ring-inner-fast" : "animate-vr-ring-inner"
          )}
        >
          {/* Arcs lumineux cyan autour de la carte */}
          <circle
            cx="450"
            cy="450"
            r="286"
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.92" : "0.56"}
            strokeWidth={loading ? "2.3" : "1.75"}
            strokeDasharray="115 56 18 38 142 74"
            strokeLinecap="round"
          />
          {/* Graduations fines internes */}
          <path
            d={INNER_TICKS.minorPath}
            stroke="#38bdf8"
            strokeOpacity={loading ? "0.55" : "0.28"}
            strokeWidth="1"
            strokeLinecap="round"
          />
          <path
            d={INNER_TICKS.majorPath}
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.85" : "0.5"}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          {/* 3 nœuds lumineux de balayage */}
          {[30, 150, 270].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x = CENTER + Math.cos(rad) * 286;
            const y = CENTER + Math.sin(rad) * 286;
            return (
              <circle
                key={deg}
                cx={x.toFixed(1)}
                cy={y.toFixed(1)}
                r={loading ? "3.2" : "2.4"}
                fill="#FFFFFF"
                stroke="#22d3ee"
                strokeWidth="1.2"
              />
            );
          })}
        </svg>

        {/* ===================================================================
            ANNEAU 4 (NOYAU DE CHARGEMENT) : Anti-horaire — 14s / 2.6s
        =================================================================== */}
        <svg
          viewBox="0 0 900 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={cn(
            "absolute inset-0 h-full w-full will-change-transform",
            loading ? "animate-vr-ring-core-fast" : "animate-vr-ring-core"
          )}
        >
          <circle
            cx="450"
            cy="450"
            r="224"
            stroke="#38bdf8"
            strokeOpacity={loading ? "0.85" : "0.42"}
            strokeWidth={loading ? "2.1" : "1.5"}
            strokeDasharray="82 48 16 34 64 52"
            strokeLinecap="round"
          />
          <circle
            cx="450"
            cy="450"
            r="212"
            stroke="#22d3ee"
            strokeOpacity={loading ? "0.5" : "0.22"}
            strokeWidth="1"
            strokeDasharray="2 9"
          />
        </svg>
      </div>
    </div>
  );
}
