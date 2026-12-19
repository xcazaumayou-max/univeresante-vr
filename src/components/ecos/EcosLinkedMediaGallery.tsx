"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Unlink,
  X,
} from "lucide-react";
import { getClinicalModalityMeta } from "@/lib/mediatheque/constants";
import type { LinkedEcosMediaItem } from "@/lib/ecos/media-extractor";
import {
  downloadMediaFileReliably,
  fetchLinkedEcosMedia,
  unlinkEcosMedia,
} from "@/lib/ecos/ecos-media-service";
import { cn } from "@/lib/utils";

interface EcosLinkedMediaGalleryProps {
  ecosCaseId?: string | null;
  /** Incrémenter ce compteur force le rechargement (ex. juste après upload) */
  refreshKey?: number;
  readOnly?: boolean;
  /** Affichage compact pour la modale Consulter l'ECOS */
  compact?: boolean;
  /** Callback optionnel indiquant le nombre d'images associées chargées */
  onCountChange?: (count: number) => void;
}

export function EcosLinkedMediaGallery({
  ecosCaseId,
  refreshKey = 0,
  readOnly = true,
  compact = false,
  onCountChange,
}: EcosLinkedMediaGalleryProps) {
  const [items, setItems] = useState<LinkedEcosMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const loadMedia = useCallback(async () => {
    if (!ecosCaseId) {
      setItems([]);
      onCountChange?.(0);
      return;
    }
    setLoading(true);
    try {
      const linked = await fetchLinkedEcosMedia(ecosCaseId);
      setItems(linked);
      onCountChange?.(linked.length);
    } finally {
      setLoading(false);
    }
  }, [ecosCaseId, onCountChange]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia, refreshKey]);

  const activeItem =
    lightboxIndex !== null ? items[lightboxIndex] ?? null : null;

  // Navigation clavier dans la visionneuse plein écran (capture phase pour ne pas fermer la modale ECOS parente)
  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setLightboxIndex(null);
      } else if (e.key === "ArrowRight" && items.length > 1) {
        e.preventDefault();
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % items.length
        );
      } else if (e.key === "ArrowLeft" && items.length > 1) {
        e.preventDefault();
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + items.length) % items.length
        );
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [lightboxIndex, items.length]);

  const handleDownload = async (item: LinkedEcosMediaItem) => {
    setDownloadError(null);
    setDownloadingId(item.mediaId);
    try {
      await downloadMediaFileReliably(item.publicUrl, item.title);
      setDownloadedId(item.mediaId);
      window.setTimeout(() => {
        setDownloadedId((cur) => (cur === item.mediaId ? null : cur));
      }, 2200);
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : "Impossible de télécharger l'image."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleUnlink = async (item: LinkedEcosMediaItem) => {
    if (readOnly || !ecosCaseId) return;
    setUnlinkingId(item.mediaId);
    try {
      const ok = await unlinkEcosMedia({
        ecosCaseId,
        mediaId: item.mediaId,
        linkId: item.linkId,
      });
      if (ok) {
        setItems((prev) => {
          const next = prev.filter((m) => m.mediaId !== item.mediaId);
          onCountChange?.(next.length);
          return next;
        });
        setLightboxIndex(null);
      }
    } finally {
      setUnlinkingId(null);
    }
  };

  if (!ecosCaseId) return null;
  if (!loading && items.length === 0) return null;

  return (
    <>
      <section
        className={cn(
          "rounded-2xl border border-[#E2E8F0] bg-white shadow-card",
          compact ? "p-4" : "p-4 sm:p-5"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0B1E36]">
            <ImageIcon className="h-4 w-4 text-[#00A3E0]" />
            Iconographies &amp; Documents cliniques associés
            {!loading && (
              <span className="rounded-full bg-[#EEF9FE] px-2 py-0.5 text-[10.5px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                {items.length}
              </span>
            )}
          </h4>
          <span className="text-[11px] text-[#64748B]">
            Cliquer pour ouvrir en plein écran
          </span>
        </div>

        {downloadError && (
          <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700">
            {downloadError}
          </p>
        )}

        {loading ? (
          <div className="mt-3 flex items-center gap-2 text-xs text-[#64748B]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00A3E0]" />
            Chargement des images cliniques associées…
          </div>
        ) : (
          <div
            className={cn(
              "mt-3 grid grid-cols-1 gap-3",
              compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"
            )}
          >
            {items.map((item, idx) => {
              const modalityStyle = getClinicalModalityMeta(item.folder);
              const isDownloading = downloadingId === item.mediaId;
              const isDownloaded = downloadedId === item.mediaId;

              return (
                <article
                  key={item.mediaId}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] transition hover:border-[#00A3E0]/50 hover:shadow-sm"
                >
                  {/* Vignette cliquable -> Lightbox plein écran */}
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="relative flex h-44 w-full items-center justify-center overflow-hidden bg-[#0B1E36] p-2 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.publicUrl}
                      alt={item.title}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain transition duration-300 group-hover:scale-[1.02]"
                    />
                    <span
                      className={cn(
                        "absolute left-2 top-2 rounded-md px-2 py-0.5 text-[10px] font-bold",
                        modalityStyle.overlayBadgeClass
                      )}
                    >
                      {item.folder}
                    </span>
                    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-[#0B1E36]/85 px-2 py-1 text-[10px] font-semibold text-white opacity-0 ring-1 ring-white/20 transition group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3 text-[#38BDF8]" />
                      Plein écran
                    </span>
                  </button>

                  {/* Métadonnées + Actions */}
                  <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold leading-snug text-[#0B1E36]">
                        {item.title}
                      </p>
                      {item.caption && (
                        <p className="text-[11px] leading-relaxed text-[#475569]">
                          {item.caption}
                        </p>
                      )}
                    </div>

                    <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0]/80 pt-2">
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => void handleDownload(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#00A3E0]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE] disabled:opacity-60"
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : isDownloaded ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Download className="h-3 w-3 text-[#00A3E0]" />
                        )}
                        {isDownloaded ? "Téléchargé" : "Télécharger"}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(idx)}
                          className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#475569] hover:bg-slate-200/70 hover:text-[#0B1E36]"
                        >
                          Agrandir
                        </button>
                        {!readOnly && (
                          <button
                            type="button"
                            disabled={unlinkingId === item.mediaId}
                            onClick={() => void handleUnlink(item)}
                            title="Dissocier de cette fiche ECOS (reste dans la Médiathèque)"
                            className="rounded-lg p-1 text-[#94A3B8] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                          >
                            {unlinkingId === item.mediaId ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Unlink className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Visionneuse plein écran (Lightbox) */}
      {activeItem && (
        <div
          className="fixed inset-0 z-[80] flex flex-col bg-[#060E1A]/95 text-white backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`Visionneuse : ${activeItem.title}`}
          onClick={() => setLightboxIndex(null)}
        >
          {/* Barre supérieure Lightbox */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B1E36]/90 px-4 py-3 sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0 flex items-center gap-2.5">
              <span
                className={cn(
                  "shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-bold",
                  getClinicalModalityMeta(activeItem.folder).overlayBadgeClass
                )}
              >
                {activeItem.folder}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">
                  {activeItem.title}
                </p>
                {activeItem.caption && (
                  <p className="truncate text-xs text-slate-300">
                    {activeItem.caption}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {items.length > 1 && lightboxIndex !== null && (
                <span className="rounded-md bg-white/10 px-2 py-1 font-mono text-[11px] text-slate-200">
                  {lightboxIndex + 1} / {items.length}
                </span>
              )}
              {activeItem.width && activeItem.height && (
                <span className="hidden sm:inline rounded-md bg-white/10 px-2 py-1 font-mono text-[11px] text-slate-300">
                  {activeItem.width} × {activeItem.height} px
                </span>
              )}
              <button
                type="button"
                disabled={downloadingId === activeItem.mediaId}
                onClick={() => void handleDownload(activeItem)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#00A3E0]/25 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#00A3E0]/45 disabled:opacity-60"
              >
                {downloadingId === activeItem.mediaId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : downloadedId === activeItem.mediaId ? (
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[#7DD3FC]" />
                )}
                Télécharger
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Fermer la visionneuse plein écran"
                title="Fermer (Échap)"
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Image plein écran + flèches gauche/droite */}
          <div
            className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            {items.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null
                      ? null
                      : (prev - 1 + items.length) % items.length
                  )
                }
                aria-label="Image précédente"
                className="absolute left-3 z-10 rounded-full border border-white/15 bg-[#0B1E36]/80 p-2.5 text-white shadow-lg transition hover:bg-[#00A3E0]/40 sm:left-6"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeItem.publicUrl}
              alt={activeItem.title}
              className="max-h-[82vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
            />

            {items.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? null : (prev + 1) % items.length
                  )
                }
                aria-label="Image suivante"
                className="absolute right-3 z-10 rounded-full border border-white/15 bg-[#0B1E36]/80 p-2.5 text-white shadow-lg transition hover:bg-[#00A3E0]/40 sm:right-6"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
