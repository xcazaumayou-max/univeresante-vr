"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Box,
  BrainCircuit,
  Cog,
  FileText,
  FolderHeart,
  Glasses,
  MessageSquareText,
  Sparkles,
  Stethoscope,
  Video,
} from "lucide-react";

interface CockpitOrbConfig {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  positionClass: string;
  accentHue: "cyan" | "bordeaux";
  renderIcons: () => React.ReactNode;
}

const COCKPIT_ORBS: CockpitOrbConfig[] = [
  {
    id: "ecos",
    title: "Base ECOS & Analyse",
    subtitle: "Import PDF/DOCX · IA R2C",
    href: "/ecos",
    positionClass: "lg:left-[6%] xl:left-[10%] lg:top-[8%]",
    accentHue: "cyan",
    renderIcons: () => (
      <div className="relative flex items-center justify-center gap-2">
        <FileText className="h-5 w-5 text-[#38BDF8]/85 -translate-y-1 transition-transform duration-300 group-hover:-translate-y-1.5" />
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#00A3E0]/20 ring-1 ring-[#38BDF8]/50 shadow-[0_0_20px_rgba(0,163,224,0.45)] transition-all duration-300 group-hover:bg-[#00A3E0]/30 group-hover:shadow-[0_0_28px_rgba(56,189,248,0.75)]">
          <Activity className="h-6 w-6 text-[#38BDF8]" />
        </div>
        <BarChart3 className="h-5 w-5 text-[#00A3E0] translate-y-1 transition-transform duration-300 group-hover:translate-y-0.5" />
      </div>
    ),
  },
  {
    id: "vr-production",
    title: "Référentiel & Production VR",
    subtitle: "356 SDD · Pipeline Kanban",
    href: "/vr-production",
    positionClass: "lg:right-[6%] xl:right-[10%] lg:top-[8%]",
    accentHue: "cyan",
    renderIcons: () => (
      <div className="relative flex items-center justify-center gap-2">
        <Cog className="h-5 w-5 text-[#00A3E0] -translate-y-1 transition-transform duration-500 group-hover:rotate-90" />
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#00A3E0]/20 ring-1 ring-[#38BDF8]/50 shadow-[0_0_20px_rgba(0,163,224,0.45)] transition-all duration-300 group-hover:bg-[#00A3E0]/30 group-hover:shadow-[0_0_28px_rgba(56,189,248,0.75)]">
          <Glasses className="h-6 w-6 text-[#38BDF8]" />
        </div>
        <Box className="h-5 w-5 text-[#38BDF8]/90 translate-y-1 transition-transform duration-300 group-hover:scale-110" />
      </div>
    ),
  },
  {
    id: "prompts",
    title: "Promptothèque IA",
    subtitle: "Modèles ECOS · Test Gemini",
    href: "/prompts",
    positionClass: "lg:left-[6%] xl:left-[10%] lg:bottom-[10%]",
    accentHue: "bordeaux",
    renderIcons: () => (
      <div className="relative flex items-center justify-center gap-2">
        <Sparkles className="h-4 w-4 text-rose-300/90 -translate-y-1.5 transition-transform duration-300 group-hover:scale-125" />
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#00A3E0]/20 ring-1 ring-[#38BDF8]/50 shadow-[0_0_20px_rgba(0,163,224,0.45)] transition-all duration-300 group-hover:bg-[#00A3E0]/30 group-hover:shadow-[0_0_28px_rgba(56,189,248,0.75)]">
          <BrainCircuit className="h-6 w-6 text-[#38BDF8]" />
        </div>
        <MessageSquareText className="h-5 w-5 text-[#00A3E0] translate-y-1 transition-transform duration-300 group-hover:translate-y-0.5" />
      </div>
    ),
  },
  {
    id: "mediatheque",
    title: "Médiathèque Clinique",
    subtitle: "Imagerie WebP · Visionneuse",
    href: "/mediatheque",
    positionClass: "lg:right-[6%] xl:right-[10%] lg:bottom-[10%]",
    accentHue: "cyan",
    renderIcons: () => (
      <div className="relative flex items-center justify-center gap-2">
        <Stethoscope className="h-5 w-5 text-[#38BDF8]/85 -translate-y-1 transition-transform duration-300 group-hover:-translate-y-1.5" />
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#00A3E0]/20 ring-1 ring-[#38BDF8]/50 shadow-[0_0_20px_rgba(0,163,224,0.45)] transition-all duration-300 group-hover:bg-[#00A3E0]/30 group-hover:shadow-[0_0_28px_rgba(56,189,248,0.75)]">
          <FolderHeart className="h-6 w-6 text-[#38BDF8]" />
        </div>
        <Video className="h-5 w-5 text-[#00A3E0] translate-y-1 transition-transform duration-300 group-hover:translate-y-0.5" />
      </div>
    ),
  },
];

function CockpitOrb({ orb }: { orb: CockpitOrbConfig }) {
  return (
    <Link
      href={orb.href}
      className="group relative flex aspect-square w-full max-w-[185px] sm:max-w-[205px] lg:h-[208px] lg:w-[208px] xl:h-[224px] xl:w-[224px] cursor-pointer flex-col items-center justify-center rounded-full text-center transition-all duration-300 ease-out hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#040B16]"
    >
      {/* Aura lumineuse externe au survol */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-full bg-[#00A3E0]/0 blur-2xl transition-all duration-300 group-hover:bg-[#00A3E0]/30"
      />

      {/* Onde de pulsation cyan électrique au survol */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1 rounded-full border border-[#38BDF8]/0 opacity-0 transition-opacity duration-300 group-hover:border-[#38BDF8]/65 group-hover:opacity-100 group-hover:animate-hud-pulse-ring"
      />

      {/* Anneau HUD rotatif discret */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-[#00A3E0]/35 transition-colors duration-300 group-hover:border-[#38BDF8]/80 animate-hud-spin-slow"
      />

      {/* Corps circulaire en verre holographique */}
      <div className="relative flex h-[92%] w-[92%] flex-col items-center justify-center rounded-full border border-[#00A3E0]/45 bg-gradient-to-b from-[#0E2747]/90 via-[#081A33]/92 to-[#040E1E]/95 px-4 py-4 shadow-[0_0_32px_rgba(0,163,224,0.22),inset_0_0_26px_rgba(56,189,248,0.14)] backdrop-blur-xl transition-all duration-300 group-hover:border-[#38BDF8] group-hover:shadow-[0_0_46px_rgba(0,163,224,0.55),inset_0_0_30px_rgba(56,189,248,0.28)]">
        {/* Touche subtile bordeaux / cyan en haut de l'orbe */}
        <span
          aria-hidden="true"
          className={
            orb.accentHue === "bordeaux"
              ? "mb-2.5 h-1 w-8 rounded-full bg-gradient-to-r from-[#8B0E3E] via-[#00A3E0] to-[#38BDF8]"
              : "mb-2.5 h-1 w-8 rounded-full bg-gradient-to-r from-[#00A3E0] via-[#38BDF8] to-[#00A3E0]"
          }
        />

        {/* Groupe d'icônes métier */}
        <div className="mb-2.5">{orb.renderIcons()}</div>

        {/* Intitulé principal */}
        <h2 className="font-display text-xs sm:text-[13px] lg:text-[14px] font-bold leading-snug tracking-tight text-white transition-colors group-hover:text-[#E0F2FE]">
          {orb.title}
        </h2>

        {/* Micro sous-titre */}
        <p className="mt-1 text-[10px] font-medium tracking-wide text-[#38BDF8]/80 transition-colors group-hover:text-[#38BDF8]">
          {orb.subtitle}
        </p>
      </div>
    </Link>
  );
}

export default function AccueilCockpitPage() {
  return (
    <div className="relative flex min-h-[calc(100vh-69px)] w-full flex-col items-center justify-center overflow-hidden bg-[#02060D] px-4 py-8 sm:px-6 lg:px-8">
      {/* =====================================================================
          COUCHE 1 : Fond spatial / médical profond + rétroéclairage radial
      ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 62% at 50% 48%, rgba(0, 163, 224, 0.22) 0%, rgba(11, 30, 54, 0.82) 42%, rgba(4, 11, 22, 0.96) 76%, #02060D 100%)",
        }}
      />

      {/* Lueur subtile bordeaux universitaire sur l'horizon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[540px] w-[540px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#8B0E3E]/12 blur-[120px]"
      />

      {/* Grille stellaire/scientifique ultra-fine */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-navy-grid opacity-30"
      />

      {/* =====================================================================
          COUCHE 2 : Synapses neurales & Silhouettes de soignants en arrière-plan
      ===================================================================== */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 820"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-80"
      >
        <defs>
          <radialGradient id="nodeGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#00A3E0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="synapseGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00A3E0" stopOpacity="0.05" />
            <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#8B0E3E" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="silhouetteFadeLeft" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.14" />
            <stop offset="65%" stopColor="#0B1E36" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#02060D" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="silhouetteFadeRight" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#00A3E0" stopOpacity="0.13" />
            <stop offset="65%" stopColor="#0B1E36" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#02060D" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Réseau de synapses neurales gauche */}
        <g stroke="url(#synapseGrad)" strokeWidth="1.2">
          <path d="M-20 140 C 160 175, 250 280, 420 260 S 600 350, 720 410" />
          <path d="M40 380 C 190 340, 290 420, 460 390 S 610 430, 720 410" />
          <path d="M-10 620 C 180 560, 290 520, 440 560 S 600 470, 720 410" />
          <path d="M180 60 C 260 180, 340 210, 470 190" />
          <path d="M150 740 C 270 650, 360 610, 500 625" />
        </g>

        {/* Réseau de synapses neurales droite */}
        <g stroke="url(#synapseGrad)" strokeWidth="1.2">
          <path d="M1460 150 C 1280 185, 1180 285, 1020 265 S 840 355, 720 410" />
          <path d="M1410 400 C 1260 350, 1140 430, 980 395 S 830 430, 720 410" />
          <path d="M1450 640 C 1260 570, 1150 530, 1000 565 S 840 470, 720 410" />
          <path d="M1260 65 C 1180 185, 1090 215, 970 195" />
          <path d="M1290 745 C 1170 655, 1080 615, 940 630" />
        </g>

        {/* Nœuds synaptiques lumineux */}
        {[
          [165, 180, 5],
          [295, 255, 3.5],
          [420, 260, 4.5],
          [190, 365, 3.5],
          [460, 390, 4],
          [245, 555, 4.5],
          [440, 560, 3.5],
          [1275, 185, 5],
          [1140, 260, 3.5],
          [1020, 265, 4.5],
          [1240, 375, 3.5],
          [980, 395, 4],
          [1190, 565, 4.5],
          [1000, 565, 3.5],
        ].map(([cx, cy, r], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r={r * 3.5} fill="url(#nodeGlow)" opacity="0.45" />
            <circle cx={cx} cy={cy} r={r * 0.65} fill="#38BDF8" opacity="0.85" />
          </g>
        ))}

        {/* Silhouette stylisée soignant / clinicien (gauche) */}
        <g fill="url(#silhouetteFadeLeft)" opacity="0.55">
          {/* Tête */}
          <circle cx="118" cy="435" r="34" />
          {/* Épaules & blouse médicale */}
          <path d="M42 620 C 44 520, 76 484, 118 484 C 160 484, 192 520, 196 620 L 204 790 L 34 790 Z" />
          {/* Col blouse & stéthoscope discret */}
          <path
            d="M95 495 C 95 545, 141 545, 141 495"
            stroke="#38BDF8"
            strokeOpacity="0.28"
            strokeWidth="2.5"
            fill="none"
          />
          <circle cx="118" cy="548" r="7" stroke="#38BDF8" strokeOpacity="0.3" strokeWidth="2" fill="none" />
        </g>

        {/* Silhouette stylisée soignant / équipe simulation VR (droite) */}
        <g fill="url(#silhouetteFadeRight)" opacity="0.55">
          {/* Tête avec visière VR discrète */}
          <circle cx="1322" cy="432" r="34" />
          <rect
            x="1294"
            y="420"
            width="56"
            height="18"
            rx="8"
            fill="#00A3E0"
            fillOpacity="0.22"
            stroke="#38BDF8"
            strokeOpacity="0.35"
            strokeWidth="1.5"
          />
          {/* Épaules & blouse médicale */}
          <path d="M1244 620 C 1248 520, 1280 484, 1322 484 C 1364 484, 1396 520, 1398 620 L 1406 790 L 1236 790 Z" />
        </g>

        {/* Arcs latéraux façon visière HUD casque VR */}
        <path
          d="M 76 170 A 560 560 0 0 0 76 650"
          stroke="#00A3E0"
          strokeOpacity="0.22"
          strokeWidth="2"
          strokeDasharray="6 10"
        />
        <path
          d="M 1364 170 A 560 560 0 0 1 1364 650"
          stroke="#00A3E0"
          strokeOpacity="0.22"
          strokeWidth="2"
          strokeDasharray="6 10"
        />
      </svg>

      {/* =====================================================================
          COUCHE 3 : Effet vignette arrondie type masque de casque VR
      ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow:
            "inset 0 0 150px 45px rgba(2, 6, 13, 0.92), inset 0 0 60px 10px rgba(0, 163, 224, 0.08)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 sm:inset-5 lg:inset-6 rounded-[44px] sm:rounded-[68px] lg:rounded-[96px] border border-[#00A3E0]/15 shadow-[inset_0_0_80px_rgba(2,6,13,0.75)]"
      />

      {/* =====================================================================
          COUCHE 4 : Scène Cockpit HUD interactive (Orbite Desktop/VR + 2x2 Mobile)
      ===================================================================== */}
      <section
        aria-label="Cockpit de navigation UNIVEReSANTE VR"
        className="relative z-10 mx-auto flex w-full max-w-[1180px] flex-col items-center justify-center lg:h-[640px] xl:h-[680px]"
      >
        {/* Rayons optiques reliant le noyau central aux 4 orbes (Desktop / Casques VR) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1180 680"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
        >
          <defs>
            <linearGradient id="beamCyan" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#00A3E0" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.65" />
            </linearGradient>
          </defs>

          {/* Grand cercle orbital subtil passant par les 4 modules */}
          <circle
            cx="590"
            cy="340"
            r="260"
            stroke="#00A3E0"
            strokeOpacity="0.16"
            strokeWidth="1.2"
            strokeDasharray="4 8"
          />
          <circle
            cx="590"
            cy="340"
            r="195"
            stroke="#38BDF8"
            strokeOpacity="0.12"
            strokeWidth="1"
          />

          {/* 4 faisceaux radiaux reliant le noyau aux 4 quadrants */}
          <line
            x1="470"
            y1="265"
            x2="265"
            y2="165"
            stroke="url(#beamCyan)"
            strokeWidth="1.6"
          />
          <line
            x1="710"
            y1="265"
            x2="915"
            y2="165"
            stroke="url(#beamCyan)"
            strokeWidth="1.6"
          />
          <line
            x1="470"
            y1="415"
            x2="265"
            y2="510"
            stroke="url(#beamCyan)"
            strokeWidth="1.6"
          />
          <line
            x1="710"
            y1="415"
            x2="915"
            y2="510"
            stroke="url(#beamCyan)"
            strokeWidth="1.6"
          />

          {/* Points d'ancrage lumineux */}
          {[
            [470, 265],
            [710, 265],
            [470, 415],
            [710, 415],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3.5" fill="#38BDF8" />
          ))}
        </svg>

        {/* ===================================================================
            NOYAU CENTRAL HOLOGRAPHIQUE RÉTROÉCLAIRÉ
        =================================================================== */}
        <div className="relative z-20 flex h-56 w-56 sm:h-64 sm:w-64 lg:h-72 lg:w-72 xl:h-[304px] xl:w-[304px] items-center justify-center">
          {/* Halo rétroéclairé cyan électrique */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-8 rounded-full bg-[#00A3E0]/25 blur-3xl animate-pulse"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-tr from-[#8B0E3E]/25 via-transparent to-[#38BDF8]/30 blur-xl"
          />

          {/* Anneau holographique externe (rotation lente) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-[#00A3E0]/55 animate-hud-spin-slow"
          />

          {/* Anneau lumineux intermédiaire (rotation inverse) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-full border border-[#38BDF8]/45 border-t-[#38BDF8] border-b-transparent animate-hud-spin-reverse"
          />

          {/* Disque central holographique */}
          <div className="relative flex h-[84%] w-[84%] flex-col items-center justify-center rounded-full border-2 border-[#00A3E0]/80 bg-gradient-to-b from-[#0D2544]/95 via-[#081931]/95 to-[#040D1C]/98 px-5 text-center shadow-[0_0_55px_rgba(0,163,224,0.5),inset_0_0_36px_rgba(56,189,248,0.22)] backdrop-blur-xl">
            {/* Emblème officiel UNIVEReSANTE (Visière VR + tracé ECG) */}
            <div className="mb-3 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#00A3E0] via-[#0284C7] to-[#0B1E36] ring-1 ring-[#38BDF8]/65 shadow-[0_0_24px_rgba(0,163,224,0.65)]">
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
                <circle cx="18" cy="6.2" r="1.7" fill="#38BDF8" />
              </svg>
            </div>

            {/* Titre principal UNIVEReSANTE -VR */}
            <h1 className="font-display text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-white drop-shadow-[0_0_16px_rgba(56,189,248,0.55)]">
              <span>UNIVER</span>
              <span className="font-normal italic text-[#38BDF8]">e</span>
              <span className="text-[#00A3E0]">SANTE</span>
              <span className="ml-1 text-[#38BDF8]">-VR</span>
            </h1>

            <div className="mt-2 h-[1.5px] w-24 bg-gradient-to-r from-transparent via-[#00A3E0] to-transparent" />

            <p className="mt-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-300/90">
              VR Simulation Hub
            </p>

            {/* Micro-pastille institutionnelle discrète */}
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#8B0E3E]/55 bg-[#8B0E3E]/25 px-2.5 py-0.5 text-[9px] sm:text-[10px] font-semibold tracking-wider text-rose-200">
              <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
              UVSQ · Simone Veil Santé
            </span>
          </div>
        </div>

        {/* ===================================================================
            LES 4 ORBES EN ORBITE (Desktop & Casques VR >= lg)
        =================================================================== */}
        <div className="hidden lg:block">
          {COCKPIT_ORBS.map((orb) => (
            <div
              key={orb.id}
              className={`absolute z-20 ${orb.positionClass}`}
            >
              <CockpitOrb orb={orb} />
            </div>
          ))}
        </div>

        {/* ===================================================================
            GRILLE 2x2 RESPONSIVE (Smartphone & Tablette < lg)
        =================================================================== */}
        <div className="mt-8 grid w-full max-w-md sm:max-w-lg grid-cols-2 place-items-center gap-4 sm:gap-6 lg:hidden">
          {COCKPIT_ORBS.map((orb) => (
            <CockpitOrb key={orb.id} orb={orb} />
          ))}
        </div>
      </section>

      {/* Fondu bas d'écran totalement épuré dans le noir profond (aucun encadré ni URL) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-[#02060D]"
      />
    </div>
  );
}
