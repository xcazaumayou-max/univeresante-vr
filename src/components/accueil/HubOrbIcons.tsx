"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface HubOrbIconProps {
  active?: boolean;
  className?: string;
}

/**
 * Génère un tracé SVG géométriquement parfait pour un engrenage à N dents.
 */
function buildGearPath(
  cx: number,
  cy: number,
  teeth: number,
  outerR: number,
  innerR: number
): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];

  for (let i = 0; i < teeth; i++) {
    const base = i * step - Math.PI / 2;
    const a0 = base;
    const a1 = base + step * 0.18;
    const a2 = base + step * 0.3;
    const a3 = base + step * 0.56;
    const a4 = base + step * 0.68;

    const coords: Array<[number, number]> = [
      [cx + Math.cos(a0) * innerR, cy + Math.sin(a0) * innerR],
      [cx + Math.cos(a1) * innerR, cy + Math.sin(a1) * innerR],
      [cx + Math.cos(a2) * outerR, cy + Math.sin(a2) * outerR],
      [cx + Math.cos(a3) * outerR, cy + Math.sin(a3) * outerR],
      [cx + Math.cos(a4) * innerR, cy + Math.sin(a4) * innerR],
    ];

    for (let j = 0; j < coords.length; j++) {
      const [x, y] = coords[j];
      const cmd = i === 0 && j === 0 ? "M" : "L";
      pts.push(`${cmd}${x.toFixed(2)} ${y.toFixed(2)}`);
    }
  }

  return `${pts.join(" ")} Z`;
}

const LARGE_GEAR_PATH = buildGearPath(63, 21, 8, 12.2, 8.9);
const SMALL_GEAR_PATH = buildGearPath(46, 48, 8, 9.6, 6.9);

function iconClasses(active?: boolean, className?: string) {
  return cn(
    "h-12 w-[64px] sm:h-[50px] sm:w-[67px] xl:h-[54px] xl:w-[72px] overflow-visible transition-all duration-300",
    active
      ? "scale-[1.05] drop-shadow-[0_0_10px_rgba(34,211,238,0.92)]"
      : "drop-shadow-[0_0_5px_rgba(34,211,238,0.52)]",
    className
  );
}

/**
 * 1. Base ECOS & Analyse (haut-gauche)
 * Fiches/documents superposés, graphique camembert, petit histogramme en barres
 * et écran avec tracé ECG.
 */
export function EcosAnalysisIcon({ active, className }: HubOrbIconProps) {
  return (
    <svg
      viewBox="0 0 88 66"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={iconClasses(active, className)}
    >
      {/* Fiche arrière légèrement inclinée */}
      <g transform="rotate(-10 22 31)">
        <path
          d="M9.5 10.5 H27.5 L33.5 16.5 V51.5 H9.5 Z"
          fill="#04152B"
          fillOpacity="0.62"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M27.5 10.5 V16.5 H33.5"
          stroke="#FFFFFF"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <rect
          x="13.5"
          y="15"
          width="8.5"
          height="10.5"
          rx="1.2"
          fill="#22d3ee"
          fillOpacity="0.24"
          stroke="#22d3ee"
          strokeWidth="1.2"
        />
        <path
          d="M13.5 30 H29.5 M13.5 34.5 H29.5 M13.5 39 H27.5 M13.5 43.5 H25.5"
          stroke="#E0F2FE"
          strokeOpacity="0.85"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </g>

      {/* Écran moniteur ECG (haut-droite) */}
      <g>
        <rect
          x="46"
          y="8.5"
          width="33.5"
          height="22.5"
          rx="2.6"
          fill="#04162D"
          fillOpacity="0.82"
          stroke="#FFFFFF"
          strokeWidth="1.45"
        />
        {/* Indicateurs supérieurs de l'écran */}
        <path
          d="M49.5 12.5 H57.5"
          stroke="#22d3ee"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <circle
          cx="73.5"
          cy="13.5"
          r="2.4"
          fill="#22d3ee"
          fillOpacity="0.28"
          stroke="#22d3ee"
          strokeWidth="1.15"
        />
        {/* Tracé ECG */}
        <path
          d="M48.5 22 H53.8 L55.8 19.3 L57.5 23 L60 13.5 L62.6 27 L64.9 19.6 L66.8 22 H77"
          stroke={active ? "#FFFFFF" : "#F0F9FF"}
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Fiche principale avant avec graphique camembert */}
      <g>
        <path
          d="M24.5 19.5 H45.5 L52 26 V59.5 H24.5 Z"
          fill="#04162D"
          fillOpacity="0.9"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M45.5 19.5 V26 H52"
          stroke="#FFFFFF"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        {/* Camembert (pie chart) */}
        <circle
          cx="35.5"
          cy="32"
          r="7.4"
          fill="#22d3ee"
          fillOpacity="0.16"
          stroke="#22d3ee"
          strokeWidth="1.35"
        />
        <path
          d="M35.5 32 L35.5 24.6 A7.4 7.4 0 0 1 42.3 34.9 Z"
          fill="#22d3ee"
          fillOpacity="0.45"
          stroke="#FFFFFF"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M35.5 32 L30.2 37.1"
          stroke="#22d3ee"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        {/* Lignes d'analyse sous le camembert */}
        <path
          d="M28.5 44 H47.5 M28.5 48 H44.5 M28.5 52 H47 M28.5 55.8 H40.5"
          stroke="#22d3ee"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <rect
          x="43.5"
          y="53.6"
          width="4.5"
          height="3.2"
          rx="0.6"
          fill="#22d3ee"
          fillOpacity="0.45"
        />
      </g>

      {/* Histogramme en barres + flèche de tendance (bas-droite) */}
      <g>
        <path
          d="M55.5 44.5 Q64 42.5 72.5 35.5"
          stroke="#22d3ee"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M69.6 35.3 H73 V38.7"
          stroke="#22d3ee"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="56"
          y="49.5"
          width="4.2"
          height="9"
          rx="0.8"
          fill="#22d3ee"
          fillOpacity="0.22"
          stroke="#22d3ee"
          strokeWidth="1.3"
        />
        <rect
          x="62.2"
          y="45.5"
          width="4.2"
          height="13"
          rx="0.8"
          fill="#22d3ee"
          fillOpacity="0.26"
          stroke="#22d3ee"
          strokeWidth="1.3"
        />
        <rect
          x="68.4"
          y="41.5"
          width="4.2"
          height="17"
          rx="0.8"
          fill="#22d3ee"
          fillOpacity="0.32"
          stroke="#22d3ee"
          strokeWidth="1.3"
        />
        <rect
          x="74.6"
          y="36.5"
          width="4.2"
          height="22"
          rx="0.8"
          fill="#22d3ee"
          fillOpacity="0.38"
          stroke="#22d3ee"
          strokeWidth="1.3"
        />
        <path
          d="M54.5 59 H80.5"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/**
 * 2. Référentiel & Production VR (haut-droite)
 * Casque de réalité virtuelle (VR), deux engrenages et cube 3D filaire avec sommets.
 */
export function VrProductionIcon({ active, className }: HubOrbIconProps) {
  return (
    <svg
      viewBox="0 0 88 66"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={iconClasses(active, className)}
    >
      {/* Casque VR (haut-gauche) */}
      <g>
        {/* Sangle supérieure */}
        <path
          d="M17.5 17 C20.5 11.2 35.5 11.2 38.5 17"
          stroke="#22d3ee"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M21 15.5 H35"
          stroke="#FFFFFF"
          strokeOpacity="0.7"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        {/* Attaches latérales */}
        <path
          d="M9.5 22.5 C8.2 23 7.8 29.5 9.5 30.5 M46.5 22.5 C47.8 23 48.2 29.5 46.5 30.5"
          stroke="#FFFFFF"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
        {/* Visière principale VR avec découpe nasale */}
        <path
          d="M14.5 17.5 H41.5 C44.2 17.5 46 19.4 46 22.2 V31.6 C46 34.5 43.9 36.6 40.8 36.6 H34.4 C32.5 36.6 31.4 35.3 30.3 33.6 C29.4 32.1 26.6 32.1 25.7 33.6 C24.6 35.3 23.5 36.6 21.6 36.6 H15.2 C12.1 36.6 10 34.5 10 31.6 V22.2 C10 19.4 11.8 17.5 14.5 17.5 Z"
          fill="#E0F2FE"
          fillOpacity={active ? "0.22" : "0.14"}
          stroke="#FFFFFF"
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        {/* Liseré frontal cyan de la visière */}
        <path
          d="M14.5 21.5 H41.5"
          stroke="#22d3ee"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M15 32.5 H21.5 M34.5 32.5 H41"
          stroke="#22d3ee"
          strokeOpacity="0.85"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </g>

      {/* Grand engrenage (haut-droite) */}
      <g>
        <path
          d={LARGE_GEAR_PATH}
          fill="#04162D"
          fillOpacity="0.65"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <circle
          cx="63"
          cy="21"
          r="4.7"
          stroke="#22d3ee"
          strokeWidth="1.35"
        />
        <circle cx="63" cy="21" r="1.6" fill="#22d3ee" />
      </g>

      {/* Petit engrenage (bas-centre) */}
      <g>
        <path
          d={SMALL_GEAR_PATH}
          fill="#04162D"
          fillOpacity="0.72"
          stroke="#FFFFFF"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <circle
          cx="46"
          cy="48"
          r="3.6"
          stroke="#22d3ee"
          strokeWidth="1.3"
        />
        <circle cx="46" cy="48" r="1.3" fill="#22d3ee" />
      </g>

      {/* Cube 3D filaire avec sommets (bas-droite) */}
      <g>
        {/* Arêtes arrière en pointillés discrets */}
        <path
          d="M68 35.5 V47 M68 47 L58 52.8 M68 47 L78 52.8"
          stroke="#22d3ee"
          strokeOpacity="0.4"
          strokeWidth="1"
          strokeDasharray="1.8 1.8"
          strokeLinecap="round"
        />
        {/* Contour isométrique externe */}
        <polygon
          points="68,35.5 78,41.2 78,52.8 68,58.5 58,52.8 58,41.2"
          fill="#22d3ee"
          fillOpacity="0.09"
          stroke="#22d3ee"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* Arêtes avant */}
        <path
          d="M58 41.2 L68 47 L78 41.2 M68 47 V58.5"
          stroke="#FFFFFF"
          strokeOpacity="0.92"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Sommets lumineux */}
        {[
          [68, 35.5],
          [78, 41.2],
          [78, 52.8],
          [68, 58.5],
          [58, 52.8],
          [58, 41.2],
          [68, 47],
        ].map(([vx, vy], idx) => (
          <circle
            key={idx}
            cx={vx}
            cy={vy}
            r="1.65"
            fill="#FFFFFF"
            stroke="#22d3ee"
            strokeWidth="0.9"
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * 3. Promptothèque IA (bas-gauche)
 * Cerveau moitié organique / moitié circuit neuronal au centre,
 * entouré de bulles de dialogue, des lettres « IA » et d'une fenêtre de code/prompt.
 */
export function PromptothequeAiIcon({ active, className }: HubOrbIconProps) {
  return (
    <svg
      viewBox="0 0 88 66"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={iconClasses(active, className)}
    >
      {/* Connexions filaires discrètes entre modules */}
      <path
        d="M20 24.5 V31.5 H26.5 M38.5 43 V48.5 H35 M50.5 43 V46.5"
        stroke="#22d3ee"
        strokeOpacity="0.72"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="31.5" r="1.5" fill="#22d3ee" />

      {/* Bulle de dialogue haut-gauche (lignes de texte) */}
      <g>
        <path
          d="M11 9.5 H28.5 C29.9 9.5 31 10.6 31 12 V20.5 C31 21.9 29.9 23 28.5 23 H26.2 L28 27.2 L22.5 23 H11 C9.6 23 8.5 21.9 8.5 20.5 V12 C8.5 10.6 9.6 9.5 11 9.5 Z"
          fill="#04162D"
          fillOpacity="0.78"
          stroke="#22d3ee"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M12.2 13.5 H27 M12.2 16.5 H25 M12.2 19.5 H22"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </g>

      {/* Bulle de dialogue haut-droite (3 points) */}
      <g>
        <path
          d="M61 9.5 H77.5 C78.9 9.5 80 10.6 80 12 V20.5 C80 21.9 78.9 23 77.5 23 H65.5 L60.5 27.2 L62.3 23 H61 C59.6 23 58.5 21.9 58.5 20.5 V12 C58.5 10.6 59.6 9.5 61 9.5 Z"
          fill="#04162D"
          fillOpacity="0.78"
          stroke="#FFFFFF"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <circle cx="64.8" cy="16.3" r="1.45" fill="#22d3ee" />
        <circle cx="69.3" cy="16.3" r="1.45" fill="#22d3ee" />
        <circle cx="73.8" cy="16.3" r="1.45" fill="#22d3ee" />
      </g>

      {/* Cerveau central : moitié gauche organique / moitié droite circuit neuronal */}
      <g>
        {/* Hémisphère gauche (organique) */}
        <path
          d="M43 13.5 C36.5 13 31.8 17.3 32.3 22.8 C29.3 24.8 29.3 31.2 32.3 33.4 C31.8 38.8 36.8 42.8 43 41.8 Z"
          fill="#04162D"
          fillOpacity="0.78"
          stroke="#FFFFFF"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        {/* Circonvolutions organiques */}
        <path
          d="M39.5 17.5 C36.2 18 35.4 20.8 37.8 22.2 M34.2 26.2 C36.6 24.9 39.4 26.2 38.9 28.8 C38.6 30.2 36.8 30.8 35.4 30.4 M35.5 34.4 C37.8 33.2 40.3 34.4 40.1 37.5"
          stroke="#E0F2FE"
          strokeWidth="1.15"
          strokeLinecap="round"
        />

        {/* Hémisphère droit (circuit neuronal) */}
        <path
          d="M45 13.5 C51.5 13 56.2 17.3 55.7 22.8 C58.7 24.8 58.7 31.2 55.7 33.4 C56.2 38.8 51.2 42.8 45 41.8 Z"
          fill="#22d3ee"
          fillOpacity={active ? "0.2" : "0.12"}
          stroke="#22d3ee"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        {/* Traces de circuit neuronal + nœuds */}
        <path
          d="M45.5 19.5 H49.5 L51.5 17.5 M45.5 26.5 H53.2 M45.5 32 H49.2 L51.8 34.6 M49.5 26.5 V31.5"
          stroke="#22d3ee"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="52" cy="17.2" r="1.45" fill="#FFFFFF" />
        <circle cx="53.8" cy="26.5" r="1.45" fill="#FFFFFF" />
        <circle cx="52.2" cy="35" r="1.45" fill="#FFFFFF" />
      </g>

      {/* Lettres « IA » en tracé géométrique filaire (bas-gauche) */}
      <g>
        {/* I */}
        <rect
          x="12.5"
          y="40"
          width="3.6"
          height="15.5"
          rx="0.8"
          stroke="#FFFFFF"
          strokeWidth="1.4"
        />
        {/* A */}
        <path
          d="M19.8 55.5 L24.6 40 H28.2 L33 55.5 H29.4 L28.4 51.9 H24.4 L23.4 55.5 Z"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M25.2 49.1 H27.6 L26.4 44.3 Z"
          stroke="#22d3ee"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </g>

      {/* Fenêtre de code / prompt (bas-droite) */}
      <g>
        <rect
          x="47.5"
          y="38.5"
          width="32"
          height="19.5"
          rx="2.4"
          fill="#04162D"
          fillOpacity="0.86"
          stroke="#22d3ee"
          strokeWidth="1.4"
        />
        <path d="M47.5 43.3 H79.5" stroke="#22d3ee" strokeWidth="1.15" />
        <circle cx="50.7" cy="40.9" r="0.95" fill="#FFFFFF" />
        <circle cx="53.5" cy="40.9" r="0.95" fill="#22d3ee" />
        <circle cx="56.3" cy="40.9" r="0.95" fill="#22d3ee" />
        {/* Chevron prompt >_ et lignes de code */}
        <path
          d="M50.8 46.5 L53 48.2 L50.8 49.9"
          stroke="#FFFFFF"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M55.5 48.2 H69.5 M51 52.5 H75 M51 55.3 H65"
          stroke="#E0F2FE"
          strokeOpacity="0.9"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <path
          d="M71.5 48.2 H75.5 M68 55.3 H74.5"
          stroke="#22d3ee"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/**
 * 4. Médiathèque Clinique (bas-droite)
 * Dossier marqué d'une croix médicale, vignettes lecteur vidéo (bouton play)
 * et stéthoscope.
 */
export function MediathequeCliniqueIcon({
  active,
  className,
}: HubOrbIconProps) {
  return (
    <svg
      viewBox="0 0 88 66"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={iconClasses(active, className)}
    >
      {/* Dossier médical avec croix (haut-gauche) */}
      <g>
        <path
          d="M11 10.5 H22.5 L25.5 14.5 H41.5 C43 14.5 44 15.6 44 17 V37 C44 38.4 43 39.5 41.5 39.5 H11 C9.6 39.5 8.5 38.4 8.5 37 V13 C8.5 11.6 9.6 10.5 11 10.5 Z"
          fill="#04162D"
          fillOpacity="0.78"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 18.8 H44"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="1.1"
        />
        {/* Croix médicale */}
        <path
          d="M24 22.8 H28.5 V26.3 H32 V30.8 H28.5 V34.3 H24 V30.8 H20.5 V26.3 H24 Z"
          fill="#22d3ee"
          fillOpacity={active ? "0.35" : "0.22"}
          stroke="#FFFFFF"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </g>

      {/* Vignette lecteur vidéo 1 (haut-droite) */}
      <g>
        <rect
          x="48"
          y="10.5"
          width="29"
          height="19"
          rx="2.4"
          fill="#04162D"
          fillOpacity="0.82"
          stroke="#FFFFFF"
          strokeWidth="1.45"
        />
        <polygon
          points="59.8,15.3 67.6,19.7 59.8,24.1"
          fill="#22d3ee"
          fillOpacity="0.28"
          stroke="#22d3ee"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M51.5 26.5 H73.5"
          stroke="#22d3ee"
          strokeOpacity="0.7"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <circle cx="57.5" cy="26.5" r="1.2" fill="#FFFFFF" />
      </g>

      {/* Vignette lecteur vidéo 2 (bas-centre) */}
      <g>
        <rect
          x="24.5"
          y="36"
          width="28.5"
          height="20"
          rx="2.4"
          fill="#04162D"
          fillOpacity="0.92"
          stroke="#22d3ee"
          strokeWidth="1.45"
        />
        <polygon
          points="36.2,41.3 44,45.8 36.2,50.3"
          fill="#FFFFFF"
          fillOpacity="0.2"
          stroke="#FFFFFF"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M28 53 H49.5"
          stroke="#FFFFFF"
          strokeOpacity="0.65"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <circle cx="36.5" cy="53" r="1.2" fill="#22d3ee" />
      </g>

      {/* Stéthoscope (bas-droite) */}
      <g>
        {/* Embouts auriculaires */}
        <circle cx="60.5" cy="34" r="1.4" fill="#FFFFFF" />
        <circle cx="70.5" cy="34" r="1.4" fill="#FFFFFF" />
        {/* Lyre binaurale */}
        <path
          d="M60.5 34 C57.2 35.2 57.2 43.2 65.5 46.5 C73.8 43.2 73.8 35.2 70.5 34"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Tubulure courbe vers le pavillon */}
        <path
          d="M65.5 46.5 V51.2 C65.5 57.8 77.5 57.8 77.5 51.6 V50.6"
          stroke="#22d3ee"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Pavillon du stéthoscope */}
        <circle
          cx="77.5"
          cy="46.5"
          r="4.1"
          fill="#04162D"
          fillOpacity="0.88"
          stroke="#FFFFFF"
          strokeWidth="1.45"
        />
        <circle
          cx="77.5"
          cy="46.5"
          r="1.7"
          fill="#22d3ee"
          fillOpacity="0.35"
          stroke="#22d3ee"
          strokeWidth="1.1"
        />
      </g>
    </svg>
  );
}

/**
 * 5. Emblème central UNIVEReSANTE-VR
 * Cerveau stylisé posé au-dessus d'un livre ouvert, présenté dans un badge blanc
 * aux coins arrondis (assorti au visuel officiel du Hub spatial).
 */
export function UniveresanteCoreEmblem({
  active,
  className,
}: HubOrbIconProps) {
  return (
    <div
      className={cn(
        "relative z-10 flex h-11 w-[54px] sm:h-12 sm:w-[58px] xl:h-[54px] xl:w-[66px] items-center justify-center rounded-xl bg-white/95 p-1.5 ring-1 transition-all duration-300",
        active
          ? "scale-[1.04] ring-[#7DD3FC] shadow-[0_0_26px_rgba(56,189,248,0.88)]"
          : "ring-[#7DD3FC]/75 shadow-[0_0_18px_rgba(0,163,224,0.58)]",
        className
      )}
    >
      <svg
        viewBox="0 0 72 54"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-full w-full"
      >
        {/* === Cerveau stylisé (2 hémisphères symétriques avec circonvolutions) === */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Hémisphère gauche */}
          <path
            d="M34.6 7.5 C29.8 6.8 25.4 9.2 24.4 13.3 C20.8 14.3 19 18.2 20.5 21.6 C18.6 24.4 19.6 28.8 22.8 30.2 C23.9 33.4 28.4 35.1 32.3 33.4 C33.5 32.8 34.4 31.8 34.6 30.4 Z"
            fill="#E0F2FE"
            fillOpacity="0.65"
            stroke="#0B3A53"
            strokeWidth="2.1"
          />
          {/* Circonvolutions gauches */}
          <path
            d="M31.6 11.4 C28.2 11.6 26.8 14.3 28.8 16.4 M23.8 18.2 C26.6 17.5 29.4 19.2 28.8 21.8 C28.3 23.6 25.8 24.3 24 23.4 M24.8 27.6 C27.2 26.4 30.4 27.2 30.6 30"
            stroke="#0088C2"
            strokeWidth="1.75"
          />
          <path
            d="M31.8 21.4 C30.6 22.8 30.8 24.8 32.6 25.6"
            stroke="#0B3A53"
            strokeWidth="1.6"
          />

          {/* Hémisphère droit */}
          <path
            d="M37.4 7.5 C42.2 6.8 46.6 9.2 47.6 13.3 C51.2 14.3 53 18.2 51.5 21.6 C53.4 24.4 52.4 28.8 49.2 30.2 C48.1 33.4 43.6 35.1 39.7 33.4 C38.5 32.8 37.6 31.8 37.4 30.4 Z"
            fill="#E0F2FE"
            fillOpacity="0.65"
            stroke="#0B3A53"
            strokeWidth="2.1"
          />
          {/* Circonvolutions droites */}
          <path
            d="M40.4 11.4 C43.8 11.6 45.2 14.3 43.2 16.4 M48.2 18.2 C45.4 17.5 42.6 19.2 43.2 21.8 C43.7 23.6 46.2 24.3 48 23.4 M47.2 27.6 C44.8 26.4 41.6 27.2 41.4 30"
            stroke="#0088C2"
            strokeWidth="1.75"
          />
          <path
            d="M40.2 21.4 C41.4 22.8 41.2 24.8 39.4 25.6"
            stroke="#0B3A53"
            strokeWidth="1.6"
          />
        </g>

        {/* === Livre ouvert sous le cerveau (feuillets courbés symétriques) === */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Page supérieure gauche & droite */}
          <path
            d="M36 41.5 C31.5 36.2 22.8 34.4 13.5 36.2"
            stroke="#0096C7"
            strokeWidth="2"
          />
          <path
            d="M36 41.5 C40.5 36.2 49.2 34.4 58.5 36.2"
            stroke="#0096C7"
            strokeWidth="2"
          />

          {/* Page médiane gauche & droite */}
          <path
            d="M36 44.8 C30.5 40 21.2 38.6 10.5 40.8"
            stroke="#0B3A53"
            strokeWidth="2.1"
          />
          <path
            d="M36 44.8 C41.5 40 50.8 38.6 61.5 40.8"
            stroke="#0B3A53"
            strokeWidth="2.1"
          />

          {/* Couverture inférieure gauche & droite */}
          <path
            d="M36 48.2 C29.8 44 20.5 43.2 9 45.8"
            stroke="#0B3A53"
            strokeWidth="2.2"
          />
          <path
            d="M36 48.2 C42.2 44 51.5 43.2 63 45.8"
            stroke="#0B3A53"
            strokeWidth="2.2"
          />

          {/* Reliure centrale subtile */}
          <path d="M36 41.2 V48.6" stroke="#00A3E0" strokeWidth="1.8" />
        </g>
      </svg>
    </div>
  );
}
