"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  BrainCircuit,
  Cog,
  FileText,
  FolderHeart,
  Glasses,
  MessageSquareText,
  Settings,
  Sparkles,
  Stethoscope,
  Video,
} from "lucide-react";
import { ElectricArcsCanvas } from "@/components/accueil/ElectricArcsCanvas";
import { cn } from "@/lib/utils";

interface CockpitOrbConfig {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  positionClass: string;
  accentHue: "cyan" | "bordeaux";
  renderIcons: (active: boolean) => React.ReactNode;
}

const COCKPIT_ORBS: CockpitOrbConfig[] = [
  {
    id: "ecos",
    title: "Base ECOS & Analyse",
    subtitle: "Import PDF/DOCX · IA R2C",
    href: "/ecos",
    positionClass: "lg:left-[5%] xl:left-[9%] lg:top-[7%]",
    accentHue: "cyan",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-2">
        <FileText className="h-5 w-5 text-[#7DD3FC]/85 -translate-y-1 transition-transform duration-300 group-hover:-translate-y-1.5" />
        <div
          className={cn(
            "flex h-11 w-11 items-center justify-center rounded-full border border-[#38BDF8]/60 bg-[#00A3E0]/20 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/40 shadow-[0_0_28px_rgba(56,189,248,0.9)]"
              : "shadow-[0_0_18px_rgba(0,163,224,0.45)]"
          )}
        >
          <Activity className="h-6 w-6 text-[#E0F2FE]" />
        </div>
        <BarChart3 className="h-5 w-5 text-[#38BDF8] translate-y-1 transition-transform duration-300 group-hover:translate-y-0.5" />
      </div>
    ),
  },
  {
    id: "vr-production",
    title: "Référentiel & Production VR",
    subtitle: "356 SDD · Pipeline Kanban",
    href: "/vr-production",
    positionClass: "lg:right-[5%] xl:right-[9%] lg:top-[7%]",
    accentHue: "cyan",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-2">
        <Cog className="h-5 w-5 text-[#38BDF8] -translate-y-1 transition-transform duration-500 group-hover:rotate-90" />
        <div
          className={cn(
            "flex h-11 w-11 items-center justify-center rounded-full border border-[#38BDF8]/60 bg-[#00A3E0]/20 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/40 shadow-[0_0_28px_rgba(56,189,248,0.9)]"
              : "shadow-[0_0_18px_rgba(0,163,224,0.45)]"
          )}
        >
          <Glasses className="h-6 w-6 text-[#E0F2FE]" />
        </div>
        <Box className="h-5 w-5 text-[#7DD3FC]/90 translate-y-1 transition-transform duration-300 group-hover:scale-110" />
      </div>
    ),
  },
  {
    id: "prompts",
    title: "Promptothèque IA",
    subtitle: "Modèles ECOS · Test IA",
    href: "/prompts",
    positionClass: "lg:left-[5%] xl:left-[9%] lg:bottom-[9%]",
    accentHue: "bordeaux",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-2">
        <Sparkles className="h-4 w-4 text-sky-200 -translate-y-1.5 transition-transform duration-300 group-hover:scale-125" />
        <div
          className={cn(
            "flex h-11 w-11 items-center justify-center rounded-full border border-[#38BDF8]/60 bg-[#00A3E0]/20 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/40 shadow-[0_0_28px_rgba(56,189,248,0.9)]"
              : "shadow-[0_0_18px_rgba(0,163,224,0.45)]"
          )}
        >
          <BrainCircuit className="h-6 w-6 text-[#E0F2FE]" />
        </div>
        <MessageSquareText className="h-5 w-5 text-[#38BDF8] translate-y-1 transition-transform duration-300 group-hover:translate-y-0.5" />
      </div>
    ),
  },
  {
    id: "mediatheque",
    title: "Médiathèque Clinique",
    subtitle: "Imagerie WebP · Visionneuse",
    href: "/mediatheque",
    positionClass: "lg:right-[5%] xl:right-[9%] lg:bottom-[9%]",
    accentHue: "cyan",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-2">
        <Stethoscope className="h-5 w-5 text-[#7DD3FC]/85 -translate-y-1 transition-transform duration-300 group-hover:-translate-y-1.5" />
        <div
          className={cn(
            "flex h-11 w-11 items-center justify-center rounded-full border border-[#38BDF8]/60 bg-[#00A3E0]/20 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/40 shadow-[0_0_28px_rgba(56,189,248,0.9)]"
              : "shadow-[0_0_18px_rgba(0,163,224,0.45)]"
          )}
        >
          <FolderHeart className="h-6 w-6 text-[#E0F2FE]" />
        </div>
        <Video className="h-5 w-5 text-[#38BDF8] translate-y-1 transition-transform duration-300 group-hover:translate-y-0.5" />
      </div>
    ),
  },
];

interface CockpitOrbProps {
  orb: CockpitOrbConfig;
  isHovered: boolean;
  isFlashing: boolean;
  isDimmed: boolean;
  onHoverStart: (id: string) => void;
  onHoverEnd: (id: string) => void;
  onOrbClick: (e: React.MouseEvent<HTMLAnchorElement>, orb: CockpitOrbConfig) => void;
  registerRef: (id: string, node: HTMLAnchorElement | null) => void;
}

function CockpitOrb({
  orb,
  isHovered,
  isFlashing,
  isDimmed,
  onHoverStart,
  onHoverEnd,
  onOrbClick,
  registerRef,
}: CockpitOrbProps) {
  const isEnergized = isHovered || isFlashing;

  return (
    <Link
      ref={(node) => registerRef(orb.id, node)}
      href={orb.href}
      onMouseEnter={() => onHoverStart(orb.id)}
      onMouseLeave={() => onHoverEnd(orb.id)}
      onFocus={() => onHoverStart(orb.id)}
      onBlur={() => onHoverEnd(orb.id)}
      onClick={(e) => onOrbClick(e, orb)}
      className={cn(
        "group relative flex aspect-square w-full max-w-[178px] sm:max-w-[202px] lg:h-[212px] lg:w-[212px] xl:h-[228px] xl:w-[228px] cursor-pointer flex-col items-center justify-center rounded-full text-center transition-all duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020814]",
        isFlashing
          ? "scale-[1.08]"
          : isHovered
          ? "scale-105"
          : isDimmed
          ? "opacity-75 hover:opacity-100"
          : "hover:scale-105"
      )}
    >
      {/* Halo volumétrique néon cyan externe */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -inset-4 rounded-full blur-2xl transition-all duration-300",
          isFlashing
            ? "bg-[#7DD3FC]/55 scale-110"
            : isHovered
            ? "bg-[#00A3E0]/40 scale-105"
            : "bg-[#00A3E0]/12"
        )}
      />

      {/* Onde de pulsation cyan électrique active au survol */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -inset-1.5 rounded-full border transition-opacity duration-300",
          isEnergized
            ? "border-[#7DD3FC]/80 opacity-100 animate-hud-pulse-ring"
            : "border-[#38BDF8]/0 opacity-0"
        )}
      />

      {/* Anneau HUD rotatif discret autour de la bulle */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 rounded-full border border-dashed transition-colors duration-300 animate-hud-spin-slow",
          isFlashing
            ? "border-white/95"
            : isHovered
            ? "border-[#7DD3FC]/90"
            : "border-[#00A3E0]/40"
        )}
      />

      {/* Sphère circulaire néon cyan / bleu vitré (glassmorphism) */}
      <div
        className={cn(
          "relative flex h-[91%] w-[91%] flex-col items-center justify-center overflow-hidden rounded-full border px-4 py-4 backdrop-blur-2xl transition-all duration-300",
          isFlashing
            ? "border-white bg-gradient-to-b from-[#164A80]/90 via-[#0B2A4F]/92 to-[#051428]/96 shadow-[0_0_68px_rgba(125,211,252,0.95),inset_0_0_38px_rgba(224,242,254,0.45)]"
            : isHovered
            ? "border-[#7DD3FC] bg-gradient-to-b from-[#113A66]/88 via-[#092140]/92 to-[#041022]/96 shadow-[0_0_52px_rgba(0,163,224,0.7),inset_0_0_32px_rgba(56,189,248,0.34)]"
            : "border-[#38BDF8]/50 bg-gradient-to-b from-[#0E2D52]/82 via-[#071A34]/88 to-[#030D1C]/94 shadow-[0_0_30px_rgba(0,163,224,0.28),inset_0_0_24px_rgba(56,189,248,0.16)]"
        )}
      >
        {/* Reflet vitré spéculaire incurvé en partie supérieure */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-1.5 h-[42%] rounded-full bg-gradient-to-b from-white/20 via-[#7DD3FC]/10 to-transparent blur-[1px]"
        />

        {/* Liseré néon interne fin */}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-[5px] rounded-full border transition-colors duration-300",
            isEnergized ? "border-[#7DD3FC]/45" : "border-[#38BDF8]/18"
          )}
        />

        {/* Touche subtile cyan / bordeaux en haut de la bulle */}
        <span
          aria-hidden="true"
          className={cn(
            "relative z-10 mb-2.5 h-1 w-8 rounded-full transition-all duration-300",
            orb.accentHue === "bordeaux"
              ? "bg-gradient-to-r from-[#8B0E3E] via-[#38BDF8] to-[#7DD3FC]"
              : "bg-gradient-to-r from-[#00A3E0] via-[#7DD3FC] to-[#00A3E0]",
            isEnergized && "w-11 shadow-[0_0_12px_rgba(125,211,252,0.9)]"
          )}
        />

        {/* Groupe d'icônes métier */}
        <div className="relative z-10 mb-2.5">{orb.renderIcons(isEnergized)}</div>

        {/* Intitulé principal */}
        <h2 className="relative z-10 font-display text-xs sm:text-[13px] lg:text-[14px] font-bold leading-snug tracking-tight text-white drop-shadow-[0_1px_8px_rgba(0,163,224,0.45)] transition-colors group-hover:text-[#F0F9FF]">
          {orb.title}
        </h2>

        {/* Micro sous-titre */}
        <p className="relative z-10 mt-1 text-[10px] font-medium tracking-wide text-[#7DD3FC]/85 transition-colors group-hover:text-[#E0F2FE]">
          {orb.subtitle}
        </p>
      </div>
    </Link>
  );
}

export default function AccueilCockpitPage() {
  const router = useRouter();
  const sceneRef = useRef<HTMLElement | null>(null);
  const centerCoreRef = useRef<HTMLDivElement | null>(null);
  const orbRefs = useRef<Record<string, HTMLElement | null>>({});
  const navTimerRef = useRef<number | null>(null);

  const [hoveredOrbId, setHoveredOrbId] = useState<string | null>(null);
  const [flashingOrbId, setFlashingOrbId] = useState<string | null>(null);

  const orbIds = useMemo(() => COCKPIT_ORBS.map((o) => o.id), []);

  const registerOrbRef = useCallback(
    (id: string, node: HTMLAnchorElement | null) => {
      orbRefs.current[id] = node;
    },
    []
  );

  const handleHoverStart = useCallback((id: string) => {
    setHoveredOrbId(id);
  }, []);

  const handleHoverEnd = useCallback((id: string) => {
    setHoveredOrbId((prev) => (prev === id ? null : prev));
  }, []);

  // Au clic : déclenche un bref sursaut / flash électrique sur l'arc juste avant d'ouvrir le module
  const handleOrbClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, orb: CockpitOrbConfig) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        e.button !== 0
      ) {
        return;
      }

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) {
        return;
      }

      e.preventDefault();
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
      setHoveredOrbId(orb.id);
      setFlashingOrbId(orb.id);

      navTimerRef.current = window.setTimeout(() => {
        router.push(orb.href);
      }, 190);
    },
    [router]
  );

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  const coreEnergized = Boolean(hoveredOrbId || flashingOrbId);

  return (
    <div className="relative flex min-h-[calc(100vh-67px)] w-full flex-col items-center justify-center overflow-hidden bg-[#020814] px-4 py-8 sm:px-6 lg:px-8">
      {/* =====================================================================
          COUCHE 1 : Ambiance bleu nuit spatiale & médicale profonde
      ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 60% at 50% 48%, rgba(0, 163, 224, 0.28) 0%, rgba(11, 34, 68, 0.86) 38%, rgba(4, 13, 28, 0.96) 74%, #020814 100%)",
        }}
      />

      {/* Lueur ambiante bordeaux / cyan en profondeur */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#00A3E0]/15 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[24%] bottom-[12%] h-[320px] w-[320px] rounded-full bg-[#8B0E3E]/12 blur-[120px]"
      />

      {/* Grille scientifique ultra-fine */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-navy-grid opacity-25"
      />

      {/* =====================================================================
          COUCHE 2 : Réseaux neuronaux lumineux, molécules, silhouettes médicales
                     et visière HUD casque VR (graduations & courbes de visée)
      ===================================================================== */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 820"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          <radialGradient id="vrNodeGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#00A3E0" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#00A3E0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="vrSynapseGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00A3E0" stopOpacity="0.06" />
            <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id="vrSilhouetteLeft" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.16" />
            <stop offset="60%" stopColor="#0B2242" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#020814" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="vrSilhouetteRight" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#00A3E0" stopOpacity="0.16" />
            <stop offset="60%" stopColor="#0B2242" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#020814" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Réseaux neuronaux lumineux gauche & droite */}
        <g stroke="url(#vrSynapseGrad)" strokeWidth="1.25">
          <path d="M-20 120 C 160 165, 255 270, 425 255 S 600 350, 720 410" />
          <path d="M35 370 C 195 330, 300 415, 465 385 S 615 430, 720 410" />
          <path d="M-15 635 C 185 565, 295 520, 445 555 S 600 470, 720 410" />
          <path d="M165 55 C 260 175, 345 205, 475 185" />
          <path d="M145 755 C 275 655, 365 615, 505 625" />

          <path d="M1460 130 C 1280 175, 1185 275, 1015 260 S 840 355, 720 410" />
          <path d="M1405 390 C 1255 345, 1140 425, 975 390 S 825 430, 720 410" />
          <path d="M1455 645 C 1255 570, 1145 525, 995 560 S 840 470, 720 410" />
          <path d="M1275 60 C 1180 180, 1095 210, 965 190" />
          <path d="M1295 755 C 1165 655, 1075 615, 935 625" />
        </g>

        {/* Structures moléculaires hexagonales & liaisons chimiques subtiles (faible opacité) */}
        <g
          stroke="#38BDF8"
          strokeOpacity="0.16"
          strokeWidth="1.2"
          fill="none"
        >
          {/* Molécule haut-gauche */}
          <polygon points="210,92 234,106 234,134 210,148 186,134 186,106" />
          <polygon points="258,120 282,134 282,162 258,176 234,162 234,134" />
          <line x1="210" y1="92" x2="210" y2="68" />
          <line x1="282" y1="134" x2="306" y2="120" />
          <circle cx="210" cy="68" r="3" fill="#7DD3FC" fillOpacity="0.45" />
          <circle cx="306" cy="120" r="3" fill="#7DD3FC" fillOpacity="0.45" />

          {/* Molécule bas-droite */}
          <polygon points="1225,655 1249,669 1249,697 1225,711 1201,697 1201,669" />
          <polygon points="1177,683 1201,697 1201,725 1177,739 1153,725 1153,697" />
          <line x1="1249" y1="669" x2="1274" y2="654" />
          <line x1="1153" y1="725" x2="1128" y2="739" />
          <circle cx="1274" cy="654" r="3" fill="#7DD3FC" fillOpacity="0.45" />
          <circle cx="1128" cy="739" r="3" fill="#7DD3FC" fillOpacity="0.45" />

          {/* Micro-hexagone haut-droite */}
          <polygon points="1228,118 1248,130 1248,154 1228,166 1208,154 1208,130" />
          <line x1="1208" y1="154" x2="1186" y2="168" />
          <circle cx="1186" cy="168" r="2.5" fill="#7DD3FC" fillOpacity="0.4" />

          {/* Double hélice ADN stylisée très discrète (flanc bas-gauche) */}
          <path
            d="M175 650 Q 210 675, 175 700 T 175 750 T 175 800"
            strokeOpacity="0.14"
          />
          <path
            d="M210 650 Q 175 675, 210 700 T 210 750 T 210 800"
            strokeOpacity="0.14"
          />
          <line x1="184" y1="665" x2="201" y2="665" strokeOpacity="0.12" />
          <line x1="184" y1="688" x2="201" y2="688" strokeOpacity="0.12" />
          <line x1="184" y1="715" x2="201" y2="715" strokeOpacity="0.12" />
          <line x1="184" y1="738" x2="201" y2="738" strokeOpacity="0.12" />
        </g>

        {/* Nœuds synaptiques lumineux */}
        {[
          [165, 178, 4.8],
          [295, 250, 3.5],
          [425, 255, 4.5],
          [192, 360, 3.5],
          [465, 385, 4],
          [245, 558, 4.5],
          [445, 555, 3.5],
          [1275, 180, 4.8],
          [1140, 255, 3.5],
          [1015, 260, 4.5],
          [1240, 370, 3.5],
          [975, 390, 4],
          [1190, 565, 4.5],
          [995, 560, 3.5],
        ].map(([cx, cy, r], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r={r * 3.8} fill="url(#vrNodeGlow)" opacity="0.45" />
            <circle cx={cx} cy={cy} r={r * 0.65} fill="#E0F2FE" opacity="0.85" />
          </g>
        ))}

        {/* Silhouette médicale subtile gauche (soignant + stéthoscope) */}
        <g fill="url(#vrSilhouetteLeft)" opacity="0.42">
          <circle cx="114" cy="435" r="33" />
          <path d="M38 625 C 42 522, 74 484, 114 484 C 154 484, 186 522, 190 625 L 198 800 L 30 800 Z" />
          <path
            d="M92 496 C 92 544, 136 544, 136 496"
            stroke="#38BDF8"
            strokeOpacity="0.26"
            strokeWidth="2.2"
            fill="none"
          />
          <circle
            cx="114"
            cy="548"
            r="6.5"
            stroke="#38BDF8"
            strokeOpacity="0.28"
            strokeWidth="1.8"
            fill="none"
          />
        </g>

        {/* Silhouette médicale subtile droite (soignant équipé d'un casque VR) */}
        <g fill="url(#vrSilhouetteRight)" opacity="0.42">
          <circle cx="1326" cy="432" r="33" />
          <rect
            x="1298"
            y="420"
            width="56"
            height="18"
            rx="8"
            fill="#00A3E0"
            fillOpacity="0.22"
            stroke="#7DD3FC"
            strokeOpacity="0.34"
            strokeWidth="1.5"
          />
          <path d="M1250 625 C 1254 522, 1286 484, 1326 484 C 1366 484, 1398 522, 1400 625 L 1408 800 L 1242 800 Z" />
        </g>

        {/* Visière HUD périphérique gauche & droite avec courbes de visée et graduations */}
        <g stroke="#38BDF8" fill="none">
          {/* Arcs externes */}
          <path
            d="M 74 140 A 590 590 0 0 0 74 680"
            strokeOpacity="0.26"
            strokeWidth="1.8"
          />
          <path
            d="M 94 175 A 550 550 0 0 0 94 645"
            strokeOpacity="0.16"
            strokeWidth="1.2"
            strokeDasharray="4 10"
          />
          <path
            d="M 1366 140 A 590 590 0 0 1 1366 680"
            strokeOpacity="0.26"
            strokeWidth="1.8"
          />
          <path
            d="M 1346 175 A 550 550 0 0 1 1346 645"
            strokeOpacity="0.16"
            strokeWidth="1.2"
            strokeDasharray="4 10"
          />

          {/* Graduations fines (ticks) sur les bords gauche et droit */}
          {[220, 260, 300, 340, 380, 410, 440, 480, 520, 560, 600].map(
            (y, i) => {
              const isMajor = i % 2 === 0;
              const len = isMajor ? 14 : 7;
              return (
                <g key={y} strokeOpacity={isMajor ? 0.34 : 0.18} strokeWidth={isMajor ? 1.5 : 1}>
                  <line x1={52} y1={y} x2={52 + len} y2={y} />
                  <line x1={1388 - len} y1={y} x2={1388} y2={y} />
                </g>
              );
            }
          )}

          {/* Crochets de visée HUD dans les 4 coins */}
          <g strokeOpacity="0.3" strokeWidth="1.6">
            <path d="M 48 82 L 48 52 L 88 52" />
            <path d="M 1392 82 L 1392 52 L 1352 52" />
            <path d="M 48 738 L 48 768 L 88 768" />
            <path d="M 1392 738 L 1392 768 L 1352 768" />
          </g>
        </g>
      </svg>

      {/* =====================================================================
          COUCHE 3 : Vignette visière de casque VR sur les bords
      ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow:
            "inset 0 0 160px 48px rgba(2, 8, 20, 0.92), inset 0 0 68px 12px rgba(0, 163, 224, 0.1)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 sm:inset-5 lg:inset-6 rounded-[44px] sm:rounded-[68px] lg:rounded-[96px] border border-[#38BDF8]/15 shadow-[inset_0_0_84px_rgba(2,8,20,0.72)]"
      />

      {/* =====================================================================
          COUCHE 4 : Scène Hub Spatial VR + Éclairs électriques Canvas HTML5
      ===================================================================== */}
      <section
        ref={sceneRef}
        aria-label="Hub spatial de navigation UNIVEReSANTE-VR"
        className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-col items-center justify-center lg:h-[640px] xl:h-[680px]"
      >
        {/* Anneaux orbitaux discrets en arrière-plan du Hub (Desktop / Casques VR) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 680"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
        >
          <circle
            cx="600"
            cy="340"
            r="272"
            stroke="#00A3E0"
            strokeOpacity="0.16"
            strokeWidth="1.2"
            strokeDasharray="4 9"
          />
          <circle
            cx="600"
            cy="340"
            r="204"
            stroke="#38BDF8"
            strokeOpacity="0.12"
            strokeWidth="1"
          />
        </svg>

        {/* Arcs électriques / éclairs animés en temps réel entre le noyau central et les 4 bulles */}
        <ElectricArcsCanvas
          containerRef={sceneRef}
          centerRef={centerCoreRef}
          orbIds={orbIds}
          orbRefs={orbRefs}
          hoveredOrbId={hoveredOrbId}
          flashingOrbId={flashingOrbId}
        />

        {/* ===================================================================
            NOYAU CENTRAL UNIVEReSANTE-VR (verre néon cyan + rotation HUD)
        =================================================================== */}
        <div
          ref={centerCoreRef}
          className="relative z-20 flex h-56 w-56 sm:h-64 sm:w-64 lg:h-72 lg:w-72 xl:h-[304px] xl:w-[304px] items-center justify-center"
        >
          {/* Halo rétroéclairé dynamique (s'intensifie au survol / clic d'un pôle) */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -inset-10 rounded-full blur-3xl transition-all duration-300",
              flashingOrbId
                ? "bg-[#7DD3FC]/45 scale-110"
                : coreEnergized
                ? "bg-[#00A3E0]/40 scale-105"
                : "bg-[#00A3E0]/25 animate-pulse motion-reduce:animate-none"
            )}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-tr from-[#8B0E3E]/25 via-transparent to-[#7DD3FC]/35 blur-xl"
          />

          {/* Anneau holographique externe (rotation lente conservée) */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 rounded-full border-2 border-dashed transition-colors duration-300 animate-hud-spin-slow",
              coreEnergized ? "border-[#7DD3FC]/85" : "border-[#00A3E0]/60"
            )}
          />

          {/* Anneau lumineux intermédiaire (rotation inverse conservée) */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-3 rounded-full border border-b-transparent transition-colors duration-300 animate-hud-spin-reverse",
              coreEnergized
                ? "border-[#7DD3FC]/75 border-t-white"
                : "border-[#38BDF8]/50 border-t-[#7DD3FC]"
            )}
          />

          {/* Disque central vitré néon cyan (glassmorphism) */}
          <div
            className={cn(
              "relative flex h-[84%] w-[84%] flex-col items-center justify-center overflow-hidden rounded-full border-2 bg-gradient-to-b from-[#10325A]/90 via-[#081C36]/94 to-[#030D1C]/98 px-5 text-center backdrop-blur-2xl transition-all duration-300",
              flashingOrbId
                ? "border-white shadow-[0_0_80px_rgba(125,211,252,0.9),inset_0_0_46px_rgba(224,242,254,0.42)]"
                : coreEnergized
                ? "border-[#7DD3FC] shadow-[0_0_68px_rgba(0,163,224,0.75),inset_0_0_42px_rgba(56,189,248,0.34)]"
                : "border-[#38BDF8]/80 shadow-[0_0_54px_rgba(0,163,224,0.52),inset_0_0_34px_rgba(56,189,248,0.24)]"
            )}
          >
            {/* Reflet spéculaire vitré incurvé */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-5 top-2 h-[38%] rounded-full bg-gradient-to-b from-white/20 via-[#7DD3FC]/10 to-transparent blur-[1px]"
            />

            {/* Emblème officiel UNIVEReSANTE (Visière VR + tracé ECG) */}
            <div className="relative z-10 mb-3 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#00A3E0] via-[#0284C7] to-[#0B1E36] ring-1 ring-[#7DD3FC]/70 shadow-[0_0_26px_rgba(56,189,248,0.7)]">
              <svg
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-7 w-7 sm:h-8 sm:w-8 text-white"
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
                <circle cx="18" cy="6.2" r="1.7" fill="#7DD3FC" />
              </svg>
            </div>

            {/* Titre principal UNIVEReSANTE-VR */}
            <h1 className="relative z-10 font-display text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-white drop-shadow-[0_0_18px_rgba(56,189,248,0.65)]">
              <span>UNIVER</span>
              <span className="font-normal italic text-[#7DD3FC]">e</span>
              <span className="text-[#38BDF8]">SANTE</span>
              <span className="ml-1 text-[#7DD3FC]">-VR</span>
            </h1>

            <div className="relative z-10 mt-2 h-[1.5px] w-24 bg-gradient-to-r from-transparent via-[#38BDF8] to-transparent" />

            <p className="relative z-10 mt-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-200/90">
              VR Simulation Hub
            </p>

            {/* Micro-pastille institutionnelle discrète */}
            <span className="relative z-10 mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#8B0E3E]/60 bg-[#8B0E3E]/25 px-2.5 py-0.5 text-[9px] sm:text-[10px] font-semibold tracking-wider text-rose-200">
              <span className="h-1.5 w-1.5 rounded-full bg-[#7DD3FC] shadow-[0_0_8px_#7DD3FC]" />
              UVSQ · Simone Veil Santé
            </span>
          </div>
        </div>

        {/* ===================================================================
            LES 4 BULLES EN QUADRANTS (Desktop/VR >= lg) & GRILLE 2x2 (< lg)
            Un seul jeu d'éléments DOM afin que les arcs électriques restent
            toujours exactement ancrés sur chaque taille d'écran.
        =================================================================== */}
        <div className="mt-8 grid w-full max-w-md sm:max-w-lg grid-cols-2 place-items-center gap-5 sm:gap-7 lg:mt-0 lg:contents">
          {COCKPIT_ORBS.map((orb) => (
            <div
              key={orb.id}
              className={cn(
                "relative z-20 flex w-full justify-center lg:absolute lg:w-auto",
                orb.positionClass
              )}
            >
              <CockpitOrb
                orb={orb}
                isHovered={hoveredOrbId === orb.id}
                isFlashing={flashingOrbId === orb.id}
                isDimmed={Boolean(
                  (hoveredOrbId || flashingOrbId) &&
                    hoveredOrbId !== orb.id &&
                    flashingOrbId !== orb.id
                )}
                onHoverStart={handleHoverStart}
                onHoverEnd={handleHoverEnd}
                onOrbClick={handleOrbClick}
                registerRef={registerOrbRef}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Accès rapides HUD discrets : Documentation & Paramètres (en complément de la Navbar) */}
      <nav
        aria-label="Accès rapides Documentation et Paramètres"
        className="relative z-20 mt-6 lg:mt-1 flex items-center gap-2.5"
      >
        <Link
          href="/documentation"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/30 bg-[#071A34]/75 px-3.5 py-1.5 text-[11px] font-semibold text-slate-200 backdrop-blur-xl transition-all hover:border-[#7DD3FC] hover:bg-[#0D2C54]/85 hover:text-white hover:shadow-[0_0_18px_rgba(56,189,248,0.4)]"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#38BDF8]" />
          Documentation
        </Link>
        <Link
          href="/parametres"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/30 bg-[#071A34]/75 px-3.5 py-1.5 text-[11px] font-semibold text-slate-200 backdrop-blur-xl transition-all hover:border-[#7DD3FC] hover:bg-[#0D2C54]/85 hover:text-white hover:shadow-[0_0_18px_rgba(56,189,248,0.4)]"
        >
          <Settings className="h-3.5 w-3.5 text-[#38BDF8]" />
          Paramètres
        </Link>
      </nav>

      {/* Fondu bas d'écran épuré dans le bleu nuit profond (aucun encadré ni URL) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#020814]"
      />
    </div>
  );
}
