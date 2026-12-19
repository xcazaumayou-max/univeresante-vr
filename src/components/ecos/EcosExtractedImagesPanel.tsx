"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckSquare,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { CLINICAL_MEDIA_MODALITIES } from "@/types/database";
import { formatFileSize } from "@/lib/mediatheque/image-compressor";
import {
  createPendingMediaDraftFromFile,
  type PendingEcosMediaDraft,
} from "@/lib/ecos/media-extractor";
import { cn } from "@/lib/utils";

const NEW_FOLDER_SENTINEL = "__new_mediatheque_folder__";

interface EcosExtractedImagesPanelProps {
  images: PendingEcosMediaDraft[];
  availableFolders: string[];
  stationTitle?: string;
  disabled?: boolean;
  onChange: (next: PendingEcosMediaDraft[]) => void;
}

export function EcosExtractedImagesPanel({
  images,
  availableFolders,
  stationTitle,
  disabled = false,
  onChange,
}: EcosExtractedImagesPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewItem, setPreviewItem] = useState<PendingEcosMediaDraft | null>(
    null
  );
  const [customFolderModeIds, setCustomFolderModeIds] = useState<Set<string>>(
    () => new Set()
  );

  const folderOptions =
    availableFolders.length > 0
      ? availableFolders
      : [...CLINICAL_MEDIA_MODALITIES];
  const defaultFolder = folderOptions[0] ?? "Biologie";

  const selectedCount = images.filter((img) => img.selected).length;
  const docCount = images.filter((img) => img.source === "document").length;

  useEffect(() => {
    if (!previewItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPreviewItem(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [previewItem]);

  const updateItem = (
    id: string,
    patch: Partial<PendingEcosMediaDraft>
  ) => {
    onChange(
      images.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleToggleSelect = (item: PendingEcosMediaDraft) => {
    if (disabled) return;
    updateItem(item.id, { selected: !item.selected });
  };

  const handleSelectAll = (checked: boolean) => {
    if (disabled) return;
    onChange(images.map((item) => ({ ...item, selected: checked })));
  };

  const handleRemoveManual = (item: PendingEcosMediaDraft) => {
    if (disabled) return;
    URL.revokeObjectURL(item.previewUrl);
    onChange(images.filter((img) => img.id !== item.id));
  };

  const handleAddManualFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    const added: PendingEcosMediaDraft[] = [];
    Array.from(fileList).forEach((file, offset) => {
      if (!file.type.startsWith("image/")) return;
      added.push(
        createPendingMediaDraftFromFile(file, {
          stationTitle,
          defaultFolder,
          index: images.length + offset,
        })
      );
    });
    if (added.length > 0) {
      onChange([...images, ...added]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <section className="no-print rounded-2xl border border-[#00A3E0]/25 bg-gradient-to-br from-[#F8FAFC] via-white to-[#EEF9FE]/40 p-4 sm:p-5">
      {/* En-tête de la section */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B1E36] text-[#38BDF8]">
              <ImageIcon className="h-4 w-4" />
            </span>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1E36]">
              Images détectées dans le document
            </h4>
            <span className="rounded-full bg-[#EEF9FE] px-2.5 py-0.5 text-[11px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/30">
              {selectedCount} sélectionnée{selectedCount > 1 ? "s" : ""} /{" "}
              {images.length}
            </span>
          </div>
          <p className="text-[11.5px] leading-relaxed text-[#64748B]">
            {docCount > 0
              ? "Les vignettes extraites sont décochées par défaut pour ignorer les logos et en-têtes. Cochez uniquement les documents cliniques utiles (bilan biologique, ECG, imagerie) : ils seront compressés en WebP haute netteté (max 2400 px, qualité 0,92), ajoutés à la Médiathèque Clinique et liés à cette fiche ECOS lors de l'enregistrement."
              : "Aucune image embarquée détectée dans ce fichier. Vous pouvez ajouter manuellement un document clinique (bilan biologique, ECG, radiographie…) depuis votre ordinateur."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {images.length > 1 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleSelectAll(selectedCount < images.length)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#334155] transition hover:border-[#00A3E0] hover:text-[#0B1E36] disabled:opacity-50"
            >
              {selectedCount < images.length ? (
                <>
                  <CheckSquare className="h-3.5 w-3.5 text-[#00A3E0]" />
                  Tout cocher
                </>
              ) : (
                <>
                  <Square className="h-3.5 w-3.5 text-[#64748B]" />
                  Tout décocher
                </>
              )}
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
            multiple
            className="hidden"
            onChange={(e) => handleAddManualFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#00A3E0]/40 bg-[#EEF9FE] px-3 py-1.5 text-xs font-semibold text-[#0369A1] shadow-sm transition hover:border-[#00A3E0] hover:bg-[#E0F2FE] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-[#00A3E0]" />
            Ajouter une image depuis l&apos;ordinateur
          </button>
        </div>
      </div>

      {/* Liste des vignettes extraites / ajoutées */}
      {images.length > 0 && (
        <div className="mt-4 space-y-3">
          {images.map((item, idx) => {
            const titleMissing = item.selected && !item.title.trim();
            const isCustomFolder =
              customFolderModeIds.has(item.id) ||
              (item.folder.trim().length > 0 &&
                !folderOptions.some(
                  (f) => f.toLowerCase() === item.folder.trim().toLowerCase()
                ));

            return (
              <div
                key={item.id}
                className={cn(
                  "rounded-xl border p-3 transition-all",
                  item.selected
                    ? titleMissing
                      ? "border-red-300 bg-red-50/30 shadow-sm"
                      : "border-[#00A3E0]/50 bg-white shadow-sm ring-1 ring-[#00A3E0]/15"
                    : "border-[#E2E8F0] bg-[#F8FAFC]/80 opacity-80 hover:opacity-100"
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  {/* Case à cocher + Vignette cliquable */}
                  <div className="flex items-start gap-3 shrink-0">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.selected}
                      aria-label={`Sélectionner l'image ${item.originalFilename}`}
                      disabled={disabled}
                      onClick={() => handleToggleSelect(item)}
                      className={cn(
                        "mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                        item.selected
                          ? "border-[#00A3E0] bg-[#00A3E0] text-white"
                          : "border-[#CBD5E1] bg-white text-transparent hover:border-[#00A3E0]"
                      )}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                    </button>

                    <div className="group relative h-24 w-32 shrink-0 overflow-hidden rounded-lg border border-[#CBD5E1] bg-[#0B1E36]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.title || item.originalFilename}
                        className="h-full w-full object-contain p-1"
                      />
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        title="Agrandir l'aperçu"
                        className="absolute inset-0 flex items-center justify-center bg-[#0B1E36]/0 text-white opacity-0 transition group-hover:bg-[#0B1E36]/55 group-hover:opacity-100"
                      >
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E36]/90 px-2 py-1 text-[10px] font-semibold ring-1 ring-white/25">
                          <Maximize2 className="h-3 w-3 text-[#38BDF8]" />
                          Aperçu
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Contenu à droite : résumé si décochée, champs complets si cochée */}
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono font-semibold text-[#0B1E36]">
                          #{idx + 1} · {item.originalFilename}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                          {formatFileSize(item.sizeBytes)}
                        </span>
                        <span
                          className={cn(
                            "rounded-md px-1.5 py-0.5 text-[10px] font-semibold",
                            item.source === "manual"
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/25"
                          )}
                        >
                          {item.source === "manual"
                            ? "Ajout manuel"
                            : "Extrait du document"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleToggleSelect(item)}
                          className={cn(
                            "rounded-lg px-2 py-1 text-[11px] font-semibold transition",
                            item.selected
                              ? "bg-[#EEF9FE] text-[#0369A1] hover:bg-[#E0F2FE]"
                              : "border border-[#CBD5E1] bg-white text-[#475569] hover:border-[#00A3E0] hover:text-[#0369A1]"
                          )}
                        >
                          {item.selected ? "Conservée" : "Ignorée (cliquer pour inclure)"}
                        </button>
                        {item.source === "manual" && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleRemoveManual(item)}
                            title="Retirer cette image"
                            className="rounded-lg p-1 text-[#64748B] hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {item.selected ? (
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {/* Champ 1 : Titre dans la Médiathèque (obligatoire) */}
                        <div className="md:col-span-2">
                          <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#334155]">
                            <span>
                              Titre dans la Médiathèque{" "}
                              <span className="text-red-500">*</span>
                            </span>
                            {titleMissing && (
                              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-red-600">
                                <AlertCircle className="h-3 w-3" />
                                Obligatoire
                              </span>
                            )}
                          </label>
                          <input
                            type="text"
                            disabled={disabled}
                            value={item.title}
                            onChange={(e) =>
                              updateItem(item.id, { title: e.target.value })
                            }
                            placeholder="Ex. Bilan biologique initial — Mme D. (SDD-161)"
                            className={cn(
                              "w-full rounded-lg border px-2.5 py-1.5 text-xs text-[#0B1E36] focus:outline-none",
                              titleMissing
                                ? "border-red-400 bg-white focus:border-red-500"
                                : "border-[#CBD5E1] bg-white focus:border-[#00A3E0]"
                            )}
                          />
                        </div>

                        {/* Champ 2 : Dossier de destination (Médiathèque Clinique) */}
                        <div>
                          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#334155]">
                            <FolderOpen className="h-3 w-3 text-[#00A3E0]" />
                            Dossier de destination (Médiathèque)
                          </label>
                          {!isCustomFolder ? (
                            <select
                              disabled={disabled}
                              value={item.folder}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === NEW_FOLDER_SENTINEL) {
                                  setCustomFolderModeIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(item.id);
                                    return next;
                                  });
                                  updateItem(item.id, { folder: "" });
                                } else {
                                  updateItem(item.id, { folder: val });
                                }
                              }}
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                            >
                              {folderOptions.map((folderName) => (
                                <option key={folderName} value={folderName}>
                                  {folderName}
                                </option>
                              ))}
                              <option value={NEW_FOLDER_SENTINEL}>
                                + Créer un nouveau dossier…
                              </option>
                            </select>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                disabled={disabled}
                                value={item.folder}
                                onChange={(e) =>
                                  updateItem(item.id, { folder: e.target.value })
                                }
                                placeholder="Ex. Gazométrie / IRM…"
                                className="w-full rounded-lg border border-[#00A3E0] bg-white px-2.5 py-1.5 text-xs text-[#0B1E36] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() => {
                                  setCustomFolderModeIds((prev) => {
                                    const next = new Set(prev);
                                    next.delete(item.id);
                                    return next;
                                  });
                                  updateItem(item.id, { folder: defaultFolder });
                                }}
                                title="Revenir à la liste des dossiers"
                                className="shrink-0 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#475569] hover:bg-slate-50"
                              >
                                Liste
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Champ 3 : Légende optionnelle sur la fiche ECOS */}
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#334155]">
                            Légende sur la fiche ECOS{" "}
                            <span className="font-normal text-[#94A3B8]">
                              (optionnel)
                            </span>
                          </label>
                          <input
                            type="text"
                            disabled={disabled}
                            value={item.caption}
                            onChange={(e) =>
                              updateItem(item.id, { caption: e.target.value })
                            }
                            placeholder="Ex. Remis en début de station (ECG 12 dérivations)"
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] italic text-[#64748B]">
                        Non sélectionnée — cette image (ex. logo, bandeau ou
                        illustration décorative) ne sera pas enregistrée dans la
                        Médiathèque.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Aperçu Lightbox rapide avant enregistrement */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-[#060E1A]/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="relative flex max-h-[90vh] max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0B1E36] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-white">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">
                  {previewItem.title || previewItem.originalFilename}
                </p>
                <p className="text-[11px] text-slate-300">
                  {previewItem.originalFilename} ·{" "}
                  {formatFileSize(previewItem.sizeBytes)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleToggleSelect(previewItem);
                    setPreviewItem((prev) =>
                      prev ? { ...prev, selected: !prev.selected } : null
                    );
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    previewItem.selected
                      ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                      : "bg-[#00A3E0] text-white hover:bg-[#0284C7]"
                  )}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {previewItem.selected
                    ? "Sélectionnée pour la Médiathèque"
                    : "Sélectionner cette image"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
                  aria-label="Fermer l'aperçu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-[#060E1A] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewItem.previewUrl}
                alt={previewItem.title || previewItem.originalFilename}
                className="max-h-[75vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
