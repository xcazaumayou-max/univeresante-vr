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
  /** Angle initial (en radians) sur l'orbite autour du noyau central */
  baseAngleRad: number;
  accentHue: "cyan" | "bordeaux";
  renderIcons: (active: boolean) => React.ReactNode;
}

const COCKPIT_ORBS: CockpitOrbConfig[] = [
  {
    id: "ecos",
    title: "Base ECOS & Analyse",
    subtitle: "Import PDF/DOCX · IA R2C",
    href: "/ecos",
    baseAngleRad: (-142 * Math.PI) / 180, // Haut-gauche
    accentHue: "cyan",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-1.5">
        <FileText className="h-4 w-4 text-[#7DD3FC]/90 -translate-y-0.5 transition-transform duration-300 group-hover:-translate-y-1" />
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full border border-[#38BDF8]/65 bg-[#00A3E0]/25 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/45 shadow-[0_0_24px_rgba(56,189,248,0.95)]"
              : "shadow-[0_0_16px_rgba(0,163,224,0.48)]"
          )}
        >
          <Activity className="h-5 w-5 text-[#F0F9FF]" />
        </div>
        <BarChart3 className="h-4 w-4 text-[#38BDF8] translate-y-0.5 transition-transform duration-300 group-hover:translate-y-0" />
      </div>
    ),
  },
  {
    id: "vr-production",
    title: "Référentiel & Production VR",
    subtitle: "356 SDD · Pipeline Kanban",
    href: "/vr-production",
    baseAngleRad: (-38 * Math.PI) / 180, // Haut-droite
    accentHue: "cyan",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-1.5">
        <Cog className="h-4 w-4 text-[#38BDF8] -translate-y-0.5 transition-transform duration-500 group-hover:rotate-90" />
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full border border-[#38BDF8]/65 bg-[#00A3E0]/25 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/45 shadow-[0_0_24px_rgba(56,189,248,0.95)]"
              : "shadow-[0_0_16px_rgba(0,163,224,0.48)]"
          )}
        >
          <Glasses className="h-5 w-5 text-[#F0F9FF]" />
        </div>
        <Box className="h-4 w-4 text-[#7DD3FC]/90 translate-y-0.5 transition-transform duration-300 group-hover:scale-110" />
      </div>
    ),
  },
  {
    id: "prompts",
    title: "Promptothèque IA",
    subtitle: "Modèles ECOS · Test IA",
    href: "/prompts",
    baseAngleRad: (142 * Math.PI) / 180, // Bas-gauche
    accentHue: "bordeaux",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-sky-200 -translate-y-1 transition-transform duration-300 group-hover:scale-125" />
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full border border-[#38BDF8]/65 bg-[#00A3E0]/25 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/45 shadow-[0_0_24px_rgba(56,189,248,0.95)]"
              : "shadow-[0_0_16px_rgba(0,163,224,0.48)]"
          )}
        >
          <BrainCircuit className="h-5 w-5 text-[#F0F9FF]" />
        </div>
        <MessageSquareText className="h-4 w-4 text-[#38BDF8] translate-y-0.5 transition-transform duration-300 group-hover:translate-y-0" />
      </div>
    ),
  },
  {
    id: "mediatheque",
    title: "Médiathèque Clinique",
    subtitle: "Imagerie WebP · Visionneuse",
    href: "/mediatheque",
    baseAngleRad: (38 * Math.PI) / 180, // Bas-droite
    accentHue: "cyan",
    renderIcons: (active) => (
      <div className="relative flex items-center justify-center gap-1.5">
        <Stethoscope className="h-4 w-4 text-[#7DD3FC]/90 -translate-y-0.5 transition-transform duration-300 group-hover:-translate-y-1" />
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full border border-[#38BDF8]/65 bg-[#00A3E0]/25 transition-all duration-300",
            active
              ? "bg-[#00A3E0]/45 shadow-[0_0_24px_rgba(56,189,248,0.95)]"
              : "shadow-[0_0_16px_rgba(0,163,224,0.48)]"
          )}
        >
          <FolderHeart className="h-5 w-5 text-[#F0F9FF]" />
        </div>
        <Video className="h-4 w-4 text-[#38BDF8] translate-y-0.5 transition-transform duration-300 group-hover:translate-y-0" />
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
        "group relative flex aspect-square w-full max-w-[152px] sm:max-w-[166px] lg:h-[162px] lg:w-[162px] xl:h-[178px] xl:w-[178px] cursor-pointer flex-col items-center justify-center rounded-full text-center transition-[transform,opacity] duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:ring-offset-2 focus-visible:ring-offset-[#020814]",
        isFlashing
          ? "scale-[1.07]"
          : isHovered
          ? "scale-105"
          : isDimmed
          ? "opacity-75 hover:opacity-100"
          : "hover:scale-105"
      )}
    >
      {/* Halo lumineux externe néon cyan */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -inset-3 rounded-full blur-2xl transition-all duration-300",
          isFlashing
            ? "bg-[#7DD3FC]/60 scale-110"
            : isHovered
            ? "bg-[#00A3E0]/45 scale-105"
            : "bg-[#00A3E0]/15"
        )}
      />

      {/* Onde de pulsation cyan électrique au survol */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -inset-1 rounded-full border transition-opacity duration-300",
          isEnergized
            ? "border-[#7DD3FC]/85 opacity-100 animate-hud-pulse-ring"
            : "border-[#38BDF8]/0 opacity-0"
        )}
      />

      {/* Anneau HUD rotatif discret */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 rounded-full border border-dashed transition-colors duration-300 animate-hud-spin-slow",
          isFlashing
            ? "border-white/95"
            : isHovered
            ? "border-[#7DD3FC]/95"
            : "border-[#38BDF8]/45"
        )}
      />

      {/* Bulle circulaire glassmorphism sombre translucide + bordure lumineuse cyan */}
      <div
        className={cn(
          "relative flex h-[91%] w-[91%] flex-col items-center justify-center overflow-hidden rounded-full border px-3 py-2.5 backdrop-blur-xl transition-all duration-300",
          isFlashing
            ? "border-white bg-[#072342]/88 shadow-[0_0_64px_rgba(125,211,252,0.95),inset_0_0_34px_rgba(224,242,254,0.45)]"
            : isHovered
            ? "border-[#7DD3FC] bg-[#061C38]/85 shadow-[0_0_46px_rgba(0,163,224,0.78),inset_0_0_28px_rgba(56,189,248,0.34)]"
            : "border-[#38BDF8]/65 bg-[#041226]/78 shadow-[0_0_26px_rgba(0,163,224,0.34),inset_0_0_20px_rgba(56,189,248,0.18)]"
        )}
      >
        {/* Reflet vitré spéculaire supérieur */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-1 h-[38%] rounded-full bg-gradient-to-b from-white/20 via-[#7DD3FC]/10 to-transparent blur-[1px]"
        />

        {/* Liseré néon interne */}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-[4px] rounded-full border transition-colors duration-300",
            isEnergized ? "border-[#7DD3FC]/55" : "border-[#38BDF8]/22"
          )}
        />

        {/* Touche subtile cyan / bordeaux */}
        <span
          aria-hidden="true"
          className={cn(
            "relative z-10 mb-1.5 h-[3px] w-7 rounded-full transition-all duration-300",
            orb.accentHue === "bordeaux"
              ? "bg-gradient-to-r from-[#8B0E3E] via-[#38BDF8] to-[#7DD3FC]"
              : "bg-gradient-to-r from-[#00A3E0] via-[#7DD3FC] to-[#00A3E0]",
            isEnergized && "w-9 shadow-[0_0_10px_rgba(125,211,252,0.95)]"
          )}
        />

        {/* Groupe d'icônes métier */}
        <div className="relative z-10 mb-1.5">{orb.renderIcons(isEnergized)}</div>

        {/* Intitulé principal */}
        <h2 className="relative z-10 font-display text-[11px] sm:text-xs xl:text-[13px] font-bold leading-tight tracking-tight text-white drop-shadow-[0_2px_8px_rgba(2,8,20,0.9)] transition-colors group-hover:text-[#F0F9FF]">
          {orb.title}
        </h2>

        {/* Micro sous-titre */}
        <p className="relative z-10 mt-0.5 text-[9px] xl:text-[9.5px] font-medium tracking-wide text-[#7DD3FC]/90 transition-colors group-hover:text-[#E0F2FE]">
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
  const orbWrapperRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const navTimerRef = useRef<number | null>(null);

  const [hoveredOrbId, setHoveredOrbId] = useState<string | null>(null);
  const [flashingOrbId, setFlashingOrbId] = useState<string | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const flashingRef = useRef<string | null>(null);

  hoveredRef.current = hoveredOrbId;
  flashingRef.current = flashingOrbId;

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

  // Interaction d'orbite / rotation fluide des 4 bulles autour du noyau central (Desktop / VR >= 1024px)
  // Rayon proportionnel à la hauteur de l'écran (~24vh à 27vh) et borné strictement dans la scène
  // pour garantir qu'aucune bulle ne touche la barre supérieure ni la barre inférieure pendant la rotation.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktopQuery = window.matchMedia("(min-width: 1024px)");

    let angleOffset = 0;
    let currentSpeed = 0.055; // rad/s : orbite lente et élégante
    let rafId: number | null = null;
    let lastTime = performance.now();

    const applyOrbitPositions = () => {
      const isDesktop = desktopQuery.matches;
      if (!isDesktop) {
        for (const orb of COCKPIT_ORBS) {
          const wrap = orbWrapperRefs.current[orb.id];
          if (wrap) {
            wrap.style.left = "";
            wrap.style.top = "";
            wrap.style.transform = "";
          }
        }
        return;
      }

      const rect = scene.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;

      const sampleOrb = orbRefs.current[COCKPIT_ORBS[0].id];
      const orbDiameter = sampleOrb ? sampleOrb.getBoundingClientRect().height : 170;
      const orbRadius = orbDiameter / 2;
      const coreDiameter = centerCoreRef.current
        ? centerCoreRef.current.getBoundingClientRect().height
        : 224;
      const coreRadius = coreDiameter / 2;

      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const minDim = Math.min(vw, vh);

      // Marge de sécurité (y compris le scale 1.07 au survol/clic) pour ne jamais toucher les barres
      const maxSafeRy = Math.max(120, rect.height / 2 - orbRadius * 1.08 - 10);
      const maxSafeRx = Math.max(180, rect.width / 2 - orbRadius * 1.08 - 16);

      // Rayon vertical basé sur ~25vh–27vh, borné dans la hauteur utile de la scène
      const minNoOverlap = coreRadius + orbRadius + 16;
      const desiredRy = Math.max(minNoOverlap * 0.85, Math.min(vh * 0.26, minDim * 0.28));
      const ry = Math.min(desiredRy, maxSafeRy);

      // Rayon horizontal légèrement elliptique pour une composition spatiale équilibrée
      const desiredRx = Math.max(ry * 1.45, Math.min(vw * 0.24, 370));
      const rx = Math.min(desiredRx, maxSafeRx);

      for (const orb of COCKPIT_ORBS) {
        const wrap = orbWrapperRefs.current[orb.id];
        if (!wrap) continue;
        const theta = orb.baseAngleRad + angleOffset;
        const x = cx + Math.cos(theta) * rx;
        const y = cy + Math.sin(theta) * ry;
        wrap.style.left = `${x}px`;
        wrap.style.top = `${y}px`;
        wrap.style.transform = "translate(-50%, -50%)";
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const isPaused = Boolean(hoveredRef.current || flashingRef.current);
      const targetSpeed =
        motionQuery.matches || !desktopQuery.matches || isPaused ? 0 : 0.055;

      currentSpeed += (targetSpeed - currentSpeed) * Math.min(1, dt * 6);
      angleOffset = (angleOffset + currentSpeed * dt) % (Math.PI * 2);

      applyOrbitPositions();

      if (!motionQuery.matches) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const syncMode = () => {
      applyOrbitPositions();
      if (motionQuery.matches) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (rafId === null) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const ro = new ResizeObserver(() => applyOrbitPositions());
    ro.observe(scene);
    desktopQuery.addEventListener("change", syncMode);
    motionQuery.addEventListener("change", syncMode);

    syncMode();

    return () => {
      ro.disconnect();
      desktopQuery.removeEventListener("change", syncMode);
      motionQuery.removeEventListener("change", syncMode);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Au clic : bref flash électrique sur l'arc avant d'ouvrir le module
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
    <div className="relative flex flex-1 min-h-[calc(100vh-59px)] lg:h-full lg:min-h-0 w-full flex-col items-center justify-between overflow-x-hidden lg:overflow-hidden bg-[#020814] px-4 py-4 sm:px-6 lg:py-2">
      {/* =====================================================================
          COUCHE 1 : Image d'arrière-plan plein écran Hub UNIVEReSANTE-VR
      ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage:
            "url('/images/hub_accueil_univeresante_vr_sans_url.png')",
        }}
      />

      {/* Voile sombre uniforme subtil pour garantir une lisibilité irréprochable */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#020A18]/55 backdrop-blur-[1.5px]"
      />

      {/* Vignette périphérique douce type visière VR */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow:
            "inset 0 0 140px 32px rgba(2, 8, 20, 0.85), inset 0 0 56px 8px rgba(0, 163, 224, 0.1)",
        }}
      />

      {/* =====================================================================
          COUCHE 2 : Scène Hub Spatial VR occupant 100 % de la hauteur utile
      ===================================================================== */}
      <section
        ref={sceneRef}
        aria-label="Hub spatial de navigation UNIVEReSANTE-VR"
        className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 min-h-0 flex-col items-center justify-center"
      >
        {/* Éclairs électriques interactifs recalculés à chaque image */}
        <ElectricArcsCanvas
          containerRef={sceneRef}
          centerRef={centerCoreRef}
          orbIds={orbIds}
          orbRefs={orbRefs}
          hoveredOrbId={hoveredOrbId}
          flashingOrbId={flashingOrbId}
        />

        {/* ===================================================================
            NOYAU CENTRAL UNIVEReSANTE-VR (diamètre réduit ~18-20 %)
        =================================================================== */}
        <div
          ref={centerCoreRef}
          className="relative z-20 flex h-44 w-44 sm:h-48 sm:w-48 lg:h-[218px] lg:w-[218px] xl:h-[242px] xl:w-[242px] items-center justify-center"
        >
          {/* Halo rétroéclairé dynamique */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -inset-8 rounded-full blur-3xl transition-all duration-300",
              flashingOrbId
                ? "bg-[#7DD3FC]/50 scale-110"
                : coreEnergized
                ? "bg-[#00A3E0]/42 scale-105"
                : "bg-[#00A3E0]/24 animate-pulse motion-reduce:animate-none"
            )}
          />

          {/* Anneau holographique externe (rotation lente) */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 rounded-full border-2 border-dashed transition-colors duration-300 animate-hud-spin-slow",
              coreEnergized ? "border-[#7DD3FC]/90" : "border-[#38BDF8]/65"
            )}
          />

          {/* Anneau lumineux intermédiaire (rotation inverse) */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-2.5 rounded-full border border-b-transparent transition-colors duration-300 animate-hud-spin-reverse",
              coreEnergized
                ? "border-[#7DD3FC]/80 border-t-white"
                : "border-[#38BDF8]/55 border-t-[#7DD3FC]"
            )}
          />

          {/* Disque central vitré sombre translucide + bordure néon cyan */}
          <div
            className={cn(
              "relative flex h-[84%] w-[84%] flex-col items-center justify-center overflow-hidden rounded-full border-2 bg-[#041226]/84 px-4 text-center backdrop-blur-2xl transition-all duration-300",
              flashingOrbId
                ? "border-white shadow-[0_0_72px_rgba(125,211,252,0.95),inset_0_0_40px_rgba(224,242,254,0.45)]"
                : coreEnergized
                ? "border-[#7DD3FC] shadow-[0_0_58px_rgba(0,163,224,0.78),inset_0_0_34px_rgba(56,189,248,0.34)]"
                : "border-[#38BDF8]/85 shadow-[0_0_46px_rgba(0,163,224,0.55),inset_0_0_28px_rgba(56,189,248,0.24)]"
            )}
          >
            {/* Reflet spéculaire vitré */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-1.5 h-[36%] rounded-full bg-gradient-to-b from-white/20 via-[#7DD3FC]/10 to-transparent blur-[1px]"
            />

            {/* Emblème officiel UNIVEReSANTE (ajusté proportionnellement) */}
            <div className="relative z-10 mb-2 flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#00A3E0] via-[#0284C7] to-[#0B1E36] ring-1 ring-[#7DD3FC]/75 shadow-[0_0_22px_rgba(56,189,248,0.75)]">
              <svg
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-6 w-6 text-white"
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
            <h1 className="relative z-10 font-display text-[15px] sm:text-base lg:text-[17px] xl:text-[19px] font-extrabold tracking-tight text-white drop-shadow-[0_0_14px_rgba(56,189,248,0.65)]">
              <span>UNIVER</span>
              <span className="font-normal italic text-[#7DD3FC]">e</span>
              <span className="text-[#38BDF8]">SANTE</span>
              <span className="ml-0.5 text-[#7DD3FC]">-VR</span>
            </h1>

            <div className="relative z-10 mt-1.5 h-[1.5px] w-20 bg-gradient-to-r from-transparent via-[#38BDF8] to-transparent" />

            <p className="relative z-10 mt-1.5 text-[9px] sm:text-[9.5px] font-semibold uppercase tracking-[0.16em] text-slate-200/95">
              VR Simulation Hub
            </p>

            {/* Micro-pastille institutionnelle compacte */}
            <span className="relative z-10 mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#8B0E3E]/65 bg-[#8B0E3E]/30 px-2 py-0.5 text-[8.5px] font-semibold tracking-wider text-rose-100">
              <span className="h-1.5 w-1.5 rounded-full bg-[#7DD3FC] shadow-[0_0_6px_#7DD3FC]" />
              UVSQ · Simone Veil Santé
            </span>
          </div>
        </div>

        {/* ===================================================================
            LES 4 BULLES EN ORBITE (Desktop/VR >= lg) & GRILLE 2x2 (< lg)
        =================================================================== */}
        <div className="mt-6 grid w-full max-w-sm sm:max-w-md grid-cols-2 place-items-center gap-4 sm:gap-5 lg:mt-0 lg:contents">
          {COCKPIT_ORBS.map((orb) => (
            <div
              key={orb.id}
              ref={(node) => {
                orbWrapperRefs.current[orb.id] = node;
              }}
              className="relative z-20 flex w-full justify-center lg:absolute lg:w-auto"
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

      {/* Barre inférieure compacte : Documentation & Paramètres */}
      <nav
        aria-label="Accès rapides Documentation et Paramètres"
        className="relative z-20 mt-4 lg:mt-0 shrink-0 flex items-center gap-2 py-1"
      >
        <Link
          href="/documentation"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/40 bg-[#041226]/78 px-3 py-1 text-[11px] font-semibold text-slate-100 backdrop-blur-xl transition-all hover:border-[#7DD3FC] hover:bg-[#082447]/90 hover:text-white hover:shadow-[0_0_16px_rgba(56,189,248,0.48)]"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#38BDF8]" />
          Documentation
        </Link>
        <Link
          href="/parametres"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/40 bg-[#041226]/78 px-3 py-1 text-[11px] font-semibold text-slate-100 backdrop-blur-xl transition-all hover:border-[#7DD3FC] hover:bg-[#082447]/90 hover:text-white hover:shadow-[0_0_16px_rgba(56,189,248,0.48)]"
        >
          <Settings className="h-3.5 w-3.5 text-[#38BDF8]" />
          Paramètres
        </Link>
      </nav>
    </div>
  );
}
