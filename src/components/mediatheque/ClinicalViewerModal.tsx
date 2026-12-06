"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Contrast,
  Copy,
  FileSearch,
  Glasses,
  Link2,
  Loader2,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ClinicalMediaItem, EcosCase, EcosSdd } from "@/types/database";
import { formatFileSize } from "@/lib/mediatheque/image-compressor";
import { cn } from "@/lib/utils";

interface ClinicalViewerModalProps {
  item: ClinicalMediaItem | null;
  ecosCases: Pick<EcosCase, "id" | "title" | "sdd_codes">[];
  vrScenarios: Pick<EcosSdd, "id" | "code" | "title">[];
  readOnly?: boolean;
  onClose: () => void;
  onAssociate: (
    mediaId: string,
    links: { ecos_case_id: string | null; sdd_id: string | null }
  ) => Promise<void>;
}

export function ClinicalViewerModal({
  item,
  ecosCases,
  vrScenarios,
  readOnly = false,
  onClose,
  onAssociate,
}: ClinicalViewerModalProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [invertColors, setInvertColors] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [selectedEcosId, setSelectedEcosId] = useState<string>("");
  const [selectedVrId, setSelectedVrId] = useState<string>("");
  const [savingAssoc, setSavingAssoc] = useState(false);
  const [assocSaved, setAssocSaved] = useState(false);

  useEffect(() => {
    if (!item) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setInvertColors(false);
    setCopiedUrl(false);
    setSelectedEcosId(item.ecos_case_id ?? "");
    setSelectedVrId(item.sdd_id ?? "");
    setAssocSaved(false);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100));
      }
      if (e.key === "-") {
        setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
      }
      if (e.key === "0") {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const savingsPct =
    item.original_size_bytes > 0
      ? Math.max(
          0,
          Math.round(
            ((item.original_size_bytes - item.compressed_size_bytes) /
              item.original_size_bytes) *
              100
          )
        )
      : 0;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(item.public_url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleSaveAssociation = async () => {
    if (readOnly) return;
    setSavingAssoc(true);
    setAssocSaved(false);
    try {
      await onAssociate(item.id, {
        ecos_case_id: selectedEcosId || null,
        sdd_id: selectedVrId || null,
      });
      setAssocSaved(true);
      window.setTimeout(() => setAssocSaved(false), 3000);
    } finally {
      setSavingAssoc(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0A192F]/97 text-white backdrop-blur-md lg:flex-row"
      role="dialog"
      aria-modal="true"
      aria-label={`Visionneuse clinique : ${item.title}`}
    >
      {/* Zone d'imagerie principale (Zoom / Pan) */}
      <div className="relative flex flex-1 flex-col overflow-hidden">
        {/* Barre d'outils radiologique supérieure */}
        <div className="z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B1E36]/95 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="rounded-md bg-[#00A3E0]/20 px-2 py-0.5 text-xs font-bold text-[#38BDF8] ring-1 ring-[#00A3E0]/40">
              {item.modality}
            </span>
            <h2 className="truncate font-display text-sm font-bold text-white">
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setZoom((z) =>
                  Math.max(0.5, Math.round((z - 0.25) * 100) / 100)
                )
              }
              title="Dézoomer (-)"
              className="rounded-lg border border-white/15 bg-white/5 p-2 text-slate-200 hover:bg-white/15"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-[52px] text-center font-mono text-xs font-semibold text-[#38BDF8]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))
              }
              title="Zoomer (+)"
              className="rounded-lg border border-white/15 bg-white/5 p-2 text-slate-200 hover:bg-white/15"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              title="Réinitialiser la vue (0)"
              className="rounded-lg border border-white/15 bg-white/5 p-2 text-slate-200 hover:bg-white/15"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setInvertColors((v) => !v)}
              title="Inverser le contraste (mode négatif radio)"
              className={cn(
                "rounded-lg border p-2 transition",
                invertColors
                  ? "border-[#00A3E0] bg-[#00A3E0]/25 text-[#38BDF8]"
                  : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              )}
            >
              <Contrast className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la visionneuse"
              className="ml-2 rounded-lg border border-white/15 bg-white/10 p-2 text-white hover:bg-red-500/30"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Canevas interactif Zoom / Pan */}
        <div
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.2 : -0.2;
            setZoom((z) =>
              Math.min(4, Math.max(0.5, Math.round((z + delta) * 100) / 100))
            );
          }}
          onPointerDown={(e) => {
            setDragging(true);
            setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            setOffset({
              x: e.clientX - dragStart.x,
              y: e.clientY - dragStart.y,
            });
          }}
          onPointerUp={() => setDragging(false)}
          onPointerLeave={() => setDragging(false)}
          className={cn(
            "relative flex flex-1 items-center justify-center overflow-hidden select-none",
            dragging ? "cursor-grabbing" : "cursor-grab"
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.public_url}
            alt={item.title}
            draggable={false}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              filter: invertColors ? "invert(1)" : undefined,
            }}
            className="max-h-[82vh] max-w-[92%] object-contain transition-transform duration-75"
          />

          <div className="pointer-events-none absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-[#0B1E36]/85 px-3 py-1 text-[11px] text-slate-300 ring-1 ring-white/10">
            <Maximize2 className="h-3 w-3 text-[#38BDF8]" />
            Molette pour zoomer · Cliquer-glisser pour déplacer
          </div>
        </div>
      </div>

      {/* Panneau latéral droit : Métadonnées, Copie URL & Association ECOS / VR */}
      <aside className="flex w-full flex-col justify-between overflow-y-auto border-t border-white/10 bg-[#0B1E36] p-5 lg:w-80 lg:border-l lg:border-t-0">
        <div className="space-y-5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#38BDF8]">
              Détails cliniques
            </p>
            <h3 className="mt-1 font-display text-base font-bold text-white">
              {item.title}
            </h3>

            <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-slate-200">
                {item.specialty}
              </span>
              {item.sdd_code && (
                <span className="rounded-md bg-[#00A3E0]/20 px-2 py-0.5 font-mono text-[#38BDF8]">
                  {item.sdd_code}
                </span>
              )}
            </div>

            {item.sdd_title && (
              <p className="mt-2 text-xs text-slate-300">
                SDD : {item.sdd_title}
              </p>
            )}

            {item.clinical_notes && (
              <p className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-slate-300">
                {item.clinical_notes}
              </p>
            )}
          </div>

          {/* Statistiques WebP */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs space-y-1.5">
            <p className="font-semibold text-slate-200">
              Optimisation WebP client
            </p>
            <p className="text-slate-400">
              Original : {formatFileSize(item.original_size_bytes)} ➔ WebP :{" "}
              <strong className="text-emerald-400">
                {formatFileSize(item.compressed_size_bytes)} (-{savingsPct} %)
              </strong>
            </p>
            {item.width && item.height && (
              <p className="font-mono text-[11px] text-slate-400">
                Résolution : {item.width} × {item.height} px
              </p>
            )}
          </div>

          {/* Copier URL publique */}
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
          >
            {copiedUrl ? (
              <>
                <Check className="h-4 w-4" />
                URL publique copiée !
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copier l&apos;URL publique du média
              </>
            )}
          </button>

          {/* Associer à un cas ECOS ou scénario VR (Admin : édition ; Lecteur : consultation) */}
          {!readOnly ? (
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#122B4A]/70 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Link2 className="h-4 w-4 text-[#38BDF8]" />
                Associer à un cas ECOS / scénario VR
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-300">
                  <FileSearch className="h-3 w-3 text-[#38BDF8]" />
                  Cas ECOS associé
                </label>
                <select
                  value={selectedEcosId}
                  onChange={(e) => setSelectedEcosId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A192F] px-2.5 py-2 text-xs text-white focus:border-[#00A3E0] focus:outline-none"
                >
                  <option value="">Aucun cas ECOS lié</option>
                  {ecosCases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.sdd_codes?.[0] ? `[${c.sdd_codes[0]}] ` : ""}
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-300">
                  <Glasses className="h-3 w-3 text-[#F472B6]" />
                  Scénario VR associé
                </label>
                <select
                  value={selectedVrId}
                  onChange={(e) => setSelectedVrId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0A192F] px-2.5 py-2 text-xs text-white focus:border-[#00A3E0] focus:outline-none"
                >
                  <option value="">Aucun scénario VR lié</option>
                  {vrScenarios.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={savingAssoc}
                onClick={() => void handleSaveAssociation()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#00A3E0]/40 bg-[#00A3E0]/15 px-3 py-2 text-xs font-semibold text-[#38BDF8] transition hover:bg-[#00A3E0]/25 disabled:opacity-50"
              >
                {savingAssoc ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : assocSaved ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                {assocSaved ? "Association enregistrée !" : "Enregistrer l'association"}
              </button>
            </div>
          ) : (
            (item.ecos_case_id || item.sdd_id) && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#122B4A]/50 p-3.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-200">
                  <Link2 className="h-3.5 w-3.5 text-[#38BDF8]" />
                  Associations pédagogiques
                </div>
                {item.ecos_case_id && (
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <FileSearch className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                    <span className="truncate">
                      {ecosCases.find((c) => c.id === item.ecos_case_id)
                        ?.title ?? "Cas ECOS associé"}
                    </span>
                  </p>
                )}
                {item.sdd_id && (
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <Glasses className="h-3.5 w-3.5 shrink-0 text-[#F472B6]" />
                    <span className="truncate">
                      {(() => {
                        const vr = vrScenarios.find(
                          (s) => s.id === item.sdd_id
                        );
                        return vr
                          ? `${vr.code} — ${vr.title}`
                          : "Scénario VR associé";
                      })()}
                    </span>
                  </p>
                )}
              </div>
            )
          )}
        </div>

        <p className="mt-5 border-t border-white/10 pt-3 text-[11px] text-slate-400">
          Ajouté par {item.created_by_name || "Équipe pédagogique"}
        </p>
      </aside>
    </div>
  );
}
