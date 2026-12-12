"use client";

import React, { useEffect, useRef } from "react";

export interface ElectricArcsCanvasProps {
  containerRef: React.RefObject<HTMLElement | null>;
  centerRef: React.RefObject<HTMLDivElement | null>;
  orbIds: string[];
  orbRefs: React.MutableRefObject<Record<string, HTMLElement | null>>;
  hoveredOrbId: string | null;
  flashingOrbId: string | null;
}

interface AnchorPair {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  length: number;
  nx: number; // normale unitaire X
  ny: number; // normale unitaire Y
}

interface Point {
  x: number;
  y: number;
}

interface Branch {
  points: Point[];
  alpha: number;
  width: number;
}

interface Spark {
  orbId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface CachedBolt {
  main: Point[];
  secondary: Point[];
  branches: Branch[];
  lastUpdate: number;
}

/**
 * Génère une polyligne d'éclair par déplacement récursif du point milieu
 * le long de la normale entre deux points d'ancrage.
 */
function buildLightningPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  nx: number,
  ny: number,
  segments: number,
  roughness: number,
  phase: number,
  waveAmp: number
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI); // 0 aux extrémités, 1 au milieu
    const smoothWave =
      Math.sin(t * Math.PI * 3 + phase) * waveAmp * envelope +
      Math.cos(t * Math.PI * 5 - phase * 1.4) * (waveAmp * 0.42) * envelope;
    const jitter =
      i === 0 || i === segments
        ? 0
        : (Math.random() - 0.5) * 2 * roughness * envelope;
    const offset = smoothWave + jitter;
    pts.push({
      x: x1 + (x2 - x1) * t + nx * offset,
      y: y1 + (y2 - y1) * t + ny * offset,
    });
  }
  return pts;
}

/**
 * Génère des micro-ramifications (branches électriques) à partir des nœuds
 * intermédiaires d'un arc actif ou en sursaut de clic.
 */
function buildBranches(
  mainPoints: Point[],
  count: number,
  baseLength: number
): Branch[] {
  const branches: Branch[] = [];
  if (mainPoints.length < 5) return branches;

  for (let b = 0; b < count; b++) {
    const idx = Math.floor(
      2 + Math.random() * Math.max(1, mainPoints.length - 4)
    );
    const origin = mainPoints[idx];
    const next = mainPoints[Math.min(idx + 1, mainPoints.length - 1)];
    const baseAngle = Math.atan2(next.y - origin.y, next.x - origin.x);
    const side = Math.random() < 0.5 ? -1 : 1;
    let angle = baseAngle + side * (0.42 + Math.random() * 0.55);

    const steps = 3 + Math.floor(Math.random() * 3);
    const stepLen = (baseLength * (0.12 + Math.random() * 0.14)) / steps;
    const pts: Point[] = [{ x: origin.x, y: origin.y }];
    let cx = origin.x;
    let cy = origin.y;

    for (let s = 0; s < steps; s++) {
      angle += (Math.random() - 0.5) * 0.65;
      cx += Math.cos(angle) * stepLen;
      cy += Math.sin(angle) * stepLen;
      pts.push({ x: cx, y: cy });
    }

    branches.push({
      points: pts,
      alpha: 0.45 + Math.random() * 0.45,
      width: 0.8 + Math.random() * 0.9,
    });
  }

  return branches;
}

function strokePolyline(ctx: CanvasRenderingContext2D, pts: Point[]) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
}

export function ElectricArcsCanvas({
  containerRef,
  centerRef,
  orbIds,
  orbRefs,
  hoveredOrbId,
  flashingOrbId,
}: ElectricArcsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoveredRef = useRef<string | null>(hoveredOrbId);
  const flashingRef = useRef<string | null>(flashingOrbId);
  const orbIdsRef = useRef<string[]>(orbIds);

  hoveredRef.current = hoveredOrbId;
  flashingRef.current = flashingOrbId;
  orbIdsRef.current = orbIds;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;

    let width = 0;
    let height = 0;
    let anchors: AnchorPair[] = [];
    const boltCache: Record<string, CachedBolt> = {};
    let sparks: Spark[] = [];
    let rafId: number | null = null;
    let lastFrameTime = performance.now();

    const resizeCanvas = () => {
      const containerRect = container.getBoundingClientRect();
      width = Math.max(1, Math.round(containerRect.width));
      height = Math.max(1, Math.round(containerRect.height));

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    /**
     * Recalcule les points d'ancrage exacts bord-à-bord à chaque frame
     * pour suivre parfaitement la rotation/orbite des 4 bulles en temps réel.
     */
    const computeAnchors = () => {
      const containerRect = container.getBoundingClientRect();
      const centerEl = centerRef.current;
      if (!centerEl) {
        anchors = [];
        return;
      }

      const cRect = centerEl.getBoundingClientRect();
      const cx = cRect.left - containerRect.left + cRect.width / 2;
      const cy = cRect.top - containerRect.top + cRect.height / 2;
      const coreR = Math.min(cRect.width, cRect.height) * 0.44;

      const nextAnchors: AnchorPair[] = [];
      for (const id of orbIdsRef.current) {
        const orbEl = orbRefs.current[id];
        if (!orbEl) continue;
        const oRect = orbEl.getBoundingClientRect();
        if (oRect.width === 0 || oRect.height === 0) continue;

        const ox = oRect.left - containerRect.left + oRect.width / 2;
        const oy = oRect.top - containerRect.top + oRect.height / 2;
        const orbR = Math.min(oRect.width, oRect.height) * 0.46;

        const dx = ox - cx;
        const dy = oy - cy;
        const dist = Math.hypot(dx, dy);
        if (dist <= coreR + orbR + 6) continue;

        const ux = dx / dist;
        const uy = dy / dist;
        const startX = cx + ux * coreR;
        const startY = cy + uy * coreR;
        const endX = ox - ux * orbR;
        const endY = oy - uy * orbR;

        nextAnchors.push({
          id,
          startX,
          startY,
          endX,
          endY,
          length: Math.hypot(endX - startX, endY - startY),
          nx: -uy,
          ny: ux,
        });
      }

      anchors = nextAnchors;
    };

    const drawTerminalGlow = (
      x: number,
      y: number,
      radius: number,
      intensity: number
    ) => {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * intensity})`);
      grad.addColorStop(0.32, `rgba(125, 211, 252, ${0.75 * intensity})`);
      grad.addColorStop(0.7, `rgba(0, 163, 224, ${0.28 * intensity})`);
      grad.addColorStop(1, "rgba(0, 163, 224, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    const renderStaticReducedMotion = () => {
      ctx.clearRect(0, 0, width, height);
      const hovered = hoveredRef.current;
      const flashing = flashingRef.current;

      for (const anchor of anchors) {
        const isFlash = flashing === anchor.id;
        const isHover = hovered === anchor.id;
        const isDimmed = Boolean(hovered && !isHover && !isFlash);
        const intensity = isFlash ? 1.25 : isHover ? 1.0 : isDimmed ? 0.28 : 0.62;

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Halo externe
        ctx.strokeStyle = `rgba(0, 163, 224, ${0.35 * intensity})`;
        ctx.lineWidth = isFlash ? 9 : isHover ? 7 : 4.5;
        ctx.shadowColor = "rgba(56, 189, 248, 0.85)";
        ctx.shadowBlur = isHover || isFlash ? 18 : 10;
        ctx.beginPath();
        ctx.moveTo(anchor.startX, anchor.startY);
        ctx.lineTo(anchor.endX, anchor.endY);
        ctx.stroke();

        // Filament central clair
        ctx.strokeStyle = `rgba(224, 242, 254, ${0.9 * intensity})`;
        ctx.lineWidth = isFlash ? 2.8 : isHover ? 2 : 1.2;
        ctx.shadowBlur = 6;
        ctx.stroke();
        ctx.restore();

        drawTerminalGlow(
          anchor.startX,
          anchor.startY,
          isHover || isFlash ? 12 : 8,
          intensity
        );
        drawTerminalGlow(
          anchor.endX,
          anchor.endY,
          isHover || isFlash ? 14 : 8,
          intensity
        );
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;
      const timeSec = now * 0.001;

      // Recalcule les ancrages bord-à-bord à chaque frame pour suivre la rotation en temps réel
      computeAnchors();
      ctx.clearRect(0, 0, width, height);

      const hovered = hoveredRef.current;
      const flashing = flashingRef.current;

      for (let aIdx = 0; aIdx < anchors.length; aIdx++) {
        const anchor = anchors[aIdx];
        const isFlash = flashing === anchor.id;
        const isHover = hovered === anchor.id;
        const isDimmed = Boolean((hovered || flashing) && !isHover && !isFlash);

        // Recalcule la géométrie d'éclair à chaque image pour rester collé aux bulles en orbite
        // et régénère les micro-ramifications à cadence naturelle
        const segments = Math.max(
          10,
          Math.min(24, Math.round(anchor.length / 14))
        );
        const roughness = isFlash
          ? 20
          : isHover
          ? 14
          : isDimmed
          ? 4.2
          : 6.8;
        const waveAmp = isFlash ? 9 : isHover ? 7 : isDimmed ? 2.8 : 4.6;
        const phase = timeSec * (isHover || isFlash ? 8 : 3.2) + aIdx * 1.7;

        const refreshIntervalMs = isFlash ? 24 : isHover ? 42 : 76;
        const cached = boltCache[anchor.id];
        const shouldReseed =
          !cached || now - cached.lastUpdate >= refreshIntervalMs;

        // Reconstruit toujours la polyligne sur les ancrages temps réel ;
        // lisse le jitter entre deux ticks pour éviter le bruit excessif tout en suivant la rotation
        const main = buildLightningPath(
          anchor.startX,
          anchor.startY,
          anchor.endX,
          anchor.endY,
          anchor.nx,
          anchor.ny,
          segments,
          shouldReseed ? roughness : roughness * 0.32,
          phase,
          waveAmp
        );

        const secondary =
          isHover || isFlash || !isDimmed
            ? buildLightningPath(
                anchor.startX,
                anchor.startY,
                anchor.endX,
                anchor.endY,
                anchor.nx,
                anchor.ny,
                Math.max(8, Math.round(segments * 0.75)),
                shouldReseed ? roughness * 1.2 : roughness * 0.35,
                -phase * 1.15,
                waveAmp * 0.8
              )
            : [];

        const branchCount = isFlash
          ? 5
          : isHover
          ? 3
          : !isDimmed && Math.random() < 0.22
          ? 1
          : 0;
        const branches = shouldReseed
          ? branchCount > 0
            ? buildBranches(main, branchCount, anchor.length)
            : []
          : cached?.branches ?? [];

        if (shouldReseed) {
          boltCache[anchor.id] = {
            main,
            secondary,
            branches,
            lastUpdate: now,
          };

          // Émission d'étincelles électriques rapides sur survol ou clic
          if (isHover || isFlash) {
            const spawnCount = isFlash ? 6 : 2;
            for (let s = 0; s < spawnCount; s++) {
              const p =
                main[
                  Math.floor(1 + Math.random() * Math.max(1, main.length - 2))
                ];
              const speed = (isFlash ? 95 : 55) + Math.random() * 65;
              const angle = Math.random() * Math.PI * 2;
              sparks.push({
                orbId: anchor.id,
                x: p.x,
                y: p.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0,
                maxLife: 0.16 + Math.random() * 0.22,
                size: (isFlash ? 2.4 : 1.5) + Math.random() * 1.4,
              });
            }
          }
        }

        const bolt = { main, secondary, branches };

        const baseAlpha = isFlash ? 1 : isHover ? 0.96 : isDimmed ? 0.24 : 0.68;

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // 1. Halo plasma externe cyan
        ctx.strokeStyle = isFlash
          ? "rgba(56, 189, 248, 0.78)"
          : `rgba(0, 163, 224, ${0.42 * baseAlpha})`;
        ctx.lineWidth = isFlash ? 13 : isHover ? 9.5 : isDimmed ? 4 : 6;
        ctx.shadowColor = isFlash
          ? "rgba(224, 242, 254, 0.95)"
          : "rgba(0, 163, 224, 0.95)";
        ctx.shadowBlur = isFlash ? 28 : isHover ? 22 : isDimmed ? 6 : 14;
        strokePolyline(ctx, bolt.main);

        // 2. Arc intermédiaire bleu électrique
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.88 * baseAlpha})`;
        ctx.lineWidth = isFlash ? 4.4 : isHover ? 3 : isDimmed ? 1.1 : 1.9;
        ctx.shadowColor = "rgba(56, 189, 248, 0.9)";
        ctx.shadowBlur = isFlash ? 16 : isHover ? 12 : 7;
        strokePolyline(ctx, bolt.main);

        // 3. Cœur incandescent blanc-cyan
        ctx.strokeStyle = isFlash
          ? "rgba(255, 255, 255, 1)"
          : `rgba(240, 249, 255, ${0.95 * baseAlpha})`;
        ctx.lineWidth = isFlash ? 2.2 : isHover ? 1.4 : isDimmed ? 0.55 : 0.9;
        ctx.shadowBlur = isFlash ? 10 : 4;
        strokePolyline(ctx, bolt.main);

        // 4. Filament secondaire entrelacé (donne le côté courant vivant)
        if (bolt.secondary.length > 1) {
          ctx.strokeStyle = isFlash
            ? "rgba(186, 230, 253, 0.85)"
            : isHover
            ? "rgba(125, 211, 252, 0.62)"
            : "rgba(56, 189, 248, 0.25)";
          ctx.lineWidth = isFlash ? 1.8 : isHover ? 1.2 : 0.75;
          ctx.shadowBlur = isHover || isFlash ? 10 : 5;
          strokePolyline(ctx, bolt.secondary);
        }

        // 5. Micro-ramifications électriques (hover / flash)
        for (const branch of bolt.branches) {
          ctx.strokeStyle = isFlash
            ? `rgba(224, 242, 254, ${branch.alpha})`
            : `rgba(125, 211, 252, ${branch.alpha * baseAlpha})`;
          ctx.lineWidth = isFlash ? branch.width * 1.4 : branch.width;
          ctx.shadowColor = "rgba(56, 189, 248, 0.9)";
          ctx.shadowBlur = 10;
          strokePolyline(ctx, branch.points);
        }

        // 6. Impulsions d'énergie glissant le long de la liaison
        if (!isDimmed && bolt.main.length > 2) {
          const pulseCount = isHover || isFlash ? 2 : 1;
          for (let p = 0; p < pulseCount; p++) {
            const speed = isFlash ? 2.4 : isHover ? 1.15 : 0.45;
            const progress = (timeSec * speed + aIdx * 0.27 + p * 0.5) % 1;
            const fIdx = progress * (bolt.main.length - 1);
            const i0 = Math.floor(fIdx);
            const i1 = Math.min(bolt.main.length - 1, i0 + 1);
            const frac = fIdx - i0;
            const px = bolt.main[i0].x + (bolt.main[i1].x - bolt.main[i0].x) * frac;
            const py = bolt.main[i0].y + (bolt.main[i1].y - bolt.main[i0].y) * frac;
            drawTerminalGlow(
              px,
              py,
              isFlash ? 14 : isHover ? 10 : 6.5,
              isFlash ? 1.1 : isHover ? 0.95 : 0.7
            );
          }
        }

        // 7. Points d'ancrage lumineux sur le noyau et sur la bulle
        drawTerminalGlow(
          anchor.startX,
          anchor.startY,
          isFlash ? 22 : isHover ? 16 : isDimmed ? 6 : 10,
          baseAlpha
        );
        drawTerminalGlow(
          anchor.endX,
          anchor.endY,
          isFlash ? 24 : isHover ? 18 : isDimmed ? 6 : 11,
          baseAlpha
        );

        ctx.restore();
      }

      // 8. Mise à jour et rendu des étincelles électriques
      if (sparks.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const alive: Spark[] = [];
        for (const sp of sparks) {
          sp.life += dt;
          if (sp.life >= sp.maxLife) continue;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          const alpha = 1 - sp.life / sp.maxLife;
          ctx.fillStyle = `rgba(224, 242, 254, ${alpha})`;
          ctx.shadowColor = "rgba(56, 189, 248, 0.95)";
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.size * alpha, 0, Math.PI * 2);
          ctx.fill();
          alive.push(sp);
        }
        sparks = alive.slice(-80);
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const start = () => {
      resizeCanvas();
      computeAnchors();
      if (reducedMotion) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        renderStaticReducedMotion();
      } else if (rafId === null) {
        lastFrameTime = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const ro = new ResizeObserver(() => {
      resizeCanvas();
      computeAnchors();
      if (reducedMotion) renderStaticReducedMotion();
    });
    ro.observe(container);
    if (centerRef.current) ro.observe(centerRef.current);
    for (const id of orbIdsRef.current) {
      const el = orbRefs.current[id];
      if (el) ro.observe(el);
    }

    const handleResize = () => {
      resizeCanvas();
      computeAnchors();
      if (reducedMotion) renderStaticReducedMotion();
    };
    window.addEventListener("resize", handleResize);

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      start();
    };
    motionQuery.addEventListener("change", handleMotionChange);

    // Mesure différée après paint initial (fonts / layout)
    const initTimer = window.setTimeout(start, 60);
    start();

    return () => {
      window.clearTimeout(initTimer);
      ro.disconnect();
      window.removeEventListener("resize", handleResize);
      motionQuery.removeEventListener("change", handleMotionChange);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [containerRef, centerRef, orbRefs]);

  // En mode prefers-reduced-motion, redessine immédiatement lors d'un changement de survol/clic
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!motionQuery.matches) return;
    window.dispatchEvent(new Event("resize"));
  }, [hoveredOrbId, flashingOrbId]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
