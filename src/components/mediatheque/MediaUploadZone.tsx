"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Tag,
  UploadCloud,
  X,
} from "lucide-react";
import {
  CLINICAL_MEDIA_MODALITIES,
  normalizeClinicalModality,
  type ClinicalMediaModality,
} from "@/types/database";
import {
  getClinicalModalityMeta,
  isNativeClinicalModality,
  QUICK_MODALITY_SUGGESTIONS,
} from "@/lib/mediatheque/constants";
import {
  compressMedicalImageToWebp,
  formatFileSize,
  type CompressedImageResult,
} from "@/lib/mediatheque/image-compressor";
import { MEDICAL_SPECIALTIES } from "@/lib/vr-production/constants";
import {
  OFFICIAL_R2C_SDD_CATALOG,
  normalizeSearchText,
  parseSddNumberInput,
} from "@/lib/vr-production/sdd-referentiel";
import { cn } from "@/lib/utils";

const CREATE_NEW_MODALITY_VALUE = "__create_new__";

export interface MediaUploadSubmission {
  compressed: CompressedImageResult;
  title: string;
  modality: ClinicalMediaModality;
  specialty: string;
  sddNumber: number | null;
  sddCode: string | null;
  sddTitle: string | null;
  clinicalNotes: string;
}

interface MediaUploadZoneProps {
  uploading: boolean;
  uploadProgress: number;
  availableModalities: string[];
  onUpload: (submission: MediaUploadSubmission) => Promise<boolean>;
}

export function MediaUploadZone({
  uploading,
  uploadProgress,
  availableModalities,
  onUpload,
}: MediaUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [compressed, setCompressed] = useState<CompressedImageResult | null>(
    null
  );

  // Formulaire de métadonnées
  const [title, setTitle] = useState("");
  const [modality, setModality] = useState<ClinicalMediaModality>("ECG");
  const [isCreatingModality, setIsCreatingModality] = useState(false);
  const [newModalityName, setNewModalityName] = useState("");
  const [specialty, setSpecialty] = useState<string>("Cardiologie");
  const [sddQuery, setSddQuery] = useState("");
  const [sddDropdownOpen, setSddDropdownOpen] = useState(false);
  const [selectedSdd, setSelectedSdd] = useState<{
    number: number;
    code: string;
    title: string;
  } | null>(null);
  const [clinicalNotes, setClinicalNotes] = useState("");

  const existingCustomModalities = useMemo(
    () =>
      availableModalities.filter(
        (mod) => !isNativeClinicalModality(mod) && mod.trim().length > 0
      ),
    [availableModalities]
  );

  useEffect(() => {
    return () => {
      if (compressed?.previewUrl) {
        URL.revokeObjectURL(compressed.previewUrl);
      }
    };
  }, [compressed?.previewUrl]);

  const sddSuggestions = useMemo(() => {
    const raw = sddQuery.trim();
    if (!raw) return OFFICIAL_R2C_SDD_CATALOG.slice(0, 10);
    const parsedNum = parseSddNumberInput(raw);
    const norm = normalizeSearchText(raw);
    return OFFICIAL_R2C_SDD_CATALOG.filter((entry) => {
      if (parsedNum !== null && entry.sdd_number === parsedNum) return true;
      return (
        normalizeSearchText(entry.code).includes(norm) ||
        normalizeSearchText(entry.title).includes(norm)
      );
    }).slice(0, 10);
  }, [sddQuery]);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    setCompressing(true);

    try {
      const result = await compressMedicalImageToWebp(file);
      if (compressed?.previewUrl) {
        URL.revokeObjectURL(compressed.previewUrl);
      }
      setCompressed(result);
      const defaultTitle = file.name
        .replace(/\.[^.]+$/, "")
        .replace(/[_-]+/g, " ")
        .trim();
      setTitle(defaultTitle || "Examen clinique");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible de compresser cette image."
      );
    } finally {
      setCompressing(false);
    }
  };

  const resetForm = () => {
    if (compressed?.previewUrl) {
      URL.revokeObjectURL(compressed.previewUrl);
    }
    setCompressed(null);
    setTitle("");
    setIsCreatingModality(false);
    setNewModalityName("");
    setSddQuery("");
    setSelectedSdd(null);
    setClinicalNotes("");
    setErrorMsg(null);
  };

  const handleModalitySelectChange = (value: string) => {
    if (value === CREATE_NEW_MODALITY_VALUE) {
      setIsCreatingModality(true);
      setErrorMsg(null);
    } else {
      setIsCreatingModality(false);
      setModality(value);
      setNewModalityName("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compressed) return;
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg("Le titre de l'examen médical est requis.");
      return;
    }

    let resolvedModality: ClinicalMediaModality = modality;
    if (isCreatingModality) {
      const cleanedNew = newModalityName.trim().replace(/\s+/g, " ");
      if (!cleanedNew) {
        setErrorMsg("Veuillez saisir le libellé de la nouvelle modalité.");
        return;
      }
      if (cleanedNew.length > 80) {
        setErrorMsg(
          "Le libellé de la modalité ne doit pas dépasser 80 caractères."
        );
        return;
      }
      const existingMatch = availableModalities.find(
        (m) => m.toLowerCase() === cleanedNew.toLowerCase()
      );
      resolvedModality = existingMatch ?? normalizeClinicalModality(cleanedNew);
    }

    const ok = await onUpload({
      compressed,
      title: title.trim(),
      modality: resolvedModality,
      specialty: specialty.trim() || "Médecine générale",
      sddNumber: selectedSdd?.number ?? null,
      sddCode: selectedSdd?.code ?? null,
      sddTitle: selectedSdd?.title ?? null,
      clinicalNotes: clinicalNotes.trim(),
    });

    if (ok) {
      setModality(resolvedModality);
      resetForm();
    }
  };

  const previewModalityMeta = getClinicalModalityMeta(
    newModalityName.trim() || "Nouvelle modalité"
  );

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-soft space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8B0E3E]/20 bg-[#FDF2F6] px-3 py-0.5 text-[11px] font-semibold text-[#8B0E3E]">
              <Sparkles className="h-3.5 w-3.5 text-[#8B0E3E]" />
              Compression WebP locale automatique (≤ 1920px · 80 %)
            </span>
          </div>
          <h2 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#0B1E36]">
            Importer un examen clinique dans la Médiathèque
          </h2>
          <p className="text-xs text-[#64748B]">
            Chaque image est optimisée dans votre navigateur en WebP avant envoi
            vers le bucket public{" "}
            <code className="rounded bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[11px] text-[#0B1E36] border border-[#E2E8F0]">
              clinical-media
            </code>
            .
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!compressed ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!compressing && !uploading) setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          onClick={() => !compressing && !uploading && inputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-all",
            dragActive
              ? "border-[#00A3E0] bg-[#EEF9FE]/70 ring-4 ring-[#00A3E0]/15"
              : "border-[#CBD5E1] bg-[#F8FAFC]/80 hover:border-[#00A3E0]/70 hover:bg-[#EEF9FE]/30",
            (compressing || uploading) && "pointer-events-none opacity-60"
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/bmp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = "";
            }}
          />

          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-glow">
            {compressing ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : (
              <ImagePlus className="h-7 w-7" />
            )}
          </div>

          <p className="mt-3.5 font-display text-base font-bold text-[#0B1E36]">
            {compressing
              ? "Compression WebP haute précision en cours…"
              : "Glissez-déposez une image médicale ici (ECG, Radio, Scanner, Biologie, Photo)"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            PNG, JPG, JPEG ou WebP — redimensionné automatiquement à 1920 px max
            en WebP (qualité 80 %) sans perte diagnostique visible.
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Aperçu avant/après compression */}
          <div className="space-y-3 lg:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-[#CBD5E1] bg-[#0A192F]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={compressed.previewUrl}
                alt="Aperçu compressé WebP"
                className="h-60 w-full object-contain"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={resetForm}
                title="Changer d'image"
                className="absolute right-2.5 top-2.5 rounded-lg bg-[#0B1E36]/85 p-1.5 text-white backdrop-blur-sm hover:bg-[#0B1E36]"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="absolute bottom-2.5 left-2.5 rounded-md bg-[#0B1E36]/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                {compressed.width} × {compressed.height} px · WebP
              </span>
            </div>

            {/* Badge comparatif Avant / Après avec taux de compression en direct */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/85 p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-800">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  Compression WebP prête
                </span>
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
                  -{compressed.savingsPercent} % d&apos;espace économisé
                </span>
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#0B1E36]">
                <span>
                  Original : {formatFileSize(compressed.originalSizeBytes)}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#00A3E0]" />
                <span className="text-emerald-700">
                  WebP : {formatFileSize(compressed.compressedSizeBytes)}
                </span>
              </p>
            </div>
          </div>

          {/* Formulaire métadonnées */}
          <div className="space-y-4 lg:col-span-7">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Titre de l&apos;examen clinique *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex : ECG 12 dérivations — Sus-décalage ST antérieur"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="clinicalModalitySelect"
                    className="text-xs font-semibold text-[#0B1E36]"
                  >
                    Modalité *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingModality((prev) => !prev);
                      setErrorMsg(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00A3E0] transition hover:text-[#0284C7]"
                  >
                    {isCreatingModality ? (
                      <>Choisir existante</>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" />
                        Nouvelle modalité
                      </>
                    )}
                  </button>
                </div>
                <select
                  id="clinicalModalitySelect"
                  value={
                    isCreatingModality ? CREATE_NEW_MODALITY_VALUE : modality
                  }
                  onChange={(e) => handleModalitySelectChange(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                >
                  <optgroup label="Modalités standard">
                    {CLINICAL_MEDIA_MODALITIES.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </optgroup>

                  {existingCustomModalities.length > 0 && (
                    <optgroup label="Modalités personnalisées">
                      {existingCustomModalities.map((mod) => (
                        <option key={mod} value={mod}>
                          {mod}
                        </option>
                      ))}
                    </optgroup>
                  )}

                  <option value={CREATE_NEW_MODALITY_VALUE}>
                    + Ajouter une nouvelle modalité
                  </option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Spécialité médicale *
                </label>
                <input
                  list="media-specialty-list"
                  required
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
                <datalist id="media-specialty-list">
                  {MEDICAL_SPECIALTIES.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Champ dynamique de création d'une nouvelle modalité */}
            {isCreatingModality && (
              <div className="rounded-xl border border-[#00A3E0]/45 bg-gradient-to-r from-[#EEF9FE]/75 via-white to-[#0B1E36]/[0.03] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="newModalityInput"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1E36]"
                  >
                    <FolderPlus className="h-4 w-4 text-[#00A3E0]" />
                    Libellé de la nouvelle modalité *
                  </label>
                  {newModalityName.trim() && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${previewModalityMeta.badgeClass}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#00A3E0]" />
                      {newModalityName.trim()}
                    </span>
                  )}
                </div>

                <input
                  id="newModalityInput"
                  type="text"
                  autoFocus
                  maxLength={80}
                  value={newModalityName}
                  onChange={(e) => {
                    setNewModalityName(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="Ex : Échographie / Écho-Doppler, IRM, Endoscopie, Monitorage / Scope, EEG…"
                  className="w-full rounded-xl border border-[#00A3E0]/50 bg-white px-3.5 py-2 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />

                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#64748B]">
                  <Tag className="h-3 w-3 text-[#00A3E0]" />
                  <span>Suggestions :</span>
                  {QUICK_MODALITY_SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => setNewModalityName(suggestion)}
                      className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 font-medium text-[#0B1E36] transition hover:border-[#00A3E0] hover:text-[#0369A1]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* SDD associée optionnelle */}
            <div className="relative">
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                SDD associée{" "}
                <span className="font-normal text-[#94A3B8]">(optionnel)</span>
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  value={sddQuery}
                  onFocus={() => setSddDropdownOpen(true)}
                  onBlur={() =>
                    window.setTimeout(() => setSddDropdownOpen(false), 180)
                  }
                  onChange={(e) => {
                    setSddQuery(e.target.value);
                    setSelectedSdd(null);
                    setSddDropdownOpen(true);
                  }}
                  placeholder="Rechercher parmi les 356 SDD (ex. 161, douleur thoracique)…"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-9 pr-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              {sddDropdownOpen && sddSuggestions.length > 0 && (
                <ul className="absolute left-0 right-0 z-30 mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl">
                  {sddSuggestions.map((entry) => (
                    <li key={entry.sdd_number}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSelectedSdd({
                            number: entry.sdd_number,
                            code: entry.code,
                            title: entry.title,
                          });
                          setSddQuery(`${entry.code} — ${entry.title}`);
                          setSddDropdownOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#EEF9FE]"
                      >
                        <span className="shrink-0 rounded bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1]">
                          {entry.code}
                        </span>
                        <span className="truncate font-semibold text-[#0B1E36]">
                          {entry.title}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Interprétation / Notes cliniques{" "}
                <span className="font-normal text-[#94A3B8]">(optionnel)</span>
              </label>
              <textarea
                rows={2}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Ex : Anonymisé. Sus-décalage ST convexe V1–V4 avec miroir inférieur…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Barre de progression upload */}
            {uploading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#0369A1]">
                  <span>Téléversement vers Supabase Storage…</span>
                  <span>{uploadProgress} %</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#00A3E0] to-[#38BDF8] transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={uploading}
                onClick={resetForm}
                className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
                )}
                Téléverser dans la Médiathèque
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
