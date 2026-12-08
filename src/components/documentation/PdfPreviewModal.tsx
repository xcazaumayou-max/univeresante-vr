"use client";

import React, { useEffect } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import type { DocFile } from "@/types/database";

interface PdfPreviewModalProps {
  file: DocFile | null;
  signedUrl: string | null;
  loading: boolean;
  onClose: () => void;
  onDownload: (file: DocFile) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 o";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function PdfPreviewModal({
  file,
  signedUrl,
  loading,
  onClose,
  onDownload,
}: PdfPreviewModalProps) {
  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [file, onClose]);

  if (!file) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0A192F]/96 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Aperçu PDF : ${file.name}`}
    >
      {/* Barre supérieure visionneuse */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B1E36]/95 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8B0E3E]/30 text-rose-300 ring-1 ring-rose-400/35">
            <FileText className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-bold text-white">
              {file.name}
            </h2>
            <p className="text-[11px] text-slate-400">
              Document PDF · {formatBytes(file.file_size)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {signedUrl && (
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-[#00A3E0]/60 hover:bg-white/10 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#38BDF8]" />
              Ouvrir dans un onglet
            </a>
          )}

          <button
            type="button"
            onClick={() => void onDownload(file)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" />
            Télécharger
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'aperçu PDF"
            className="rounded-lg border border-white/15 bg-white/10 p-2 text-white transition hover:bg-red-500/30"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Zone de rendu PDF */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-3 sm:p-5">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="h-7 w-7 animate-spin text-[#38BDF8]" />
            <p className="text-xs font-medium">
              Génération du lien sécurisé PDF…
            </p>
          </div>
        ) : signedUrl ? (
          <iframe
            src={signedUrl}
            title={file.name}
            className="h-full w-full rounded-xl border border-white/10 bg-white shadow-2xl"
          />
        ) : (
          <div className="rounded-2xl border border-rose-400/30 bg-[#8B0E3E]/25 px-6 py-5 text-center text-xs text-rose-100">
            Impossible d&apos;afficher l&apos;aperçu de ce document PDF. Essayez
            de le télécharger directement.
          </div>
        )}
      </div>
    </div>
  );
}
