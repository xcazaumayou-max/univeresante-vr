"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookMarked,
  Check,
  KeyRound,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  ECOS_COMPETENCES,
  getSddFamilyByNumber,
  type EcosCase,
  type EcosCompetence,
} from "@/types/database";
import {
  OFFICIAL_R2C_SDD_CATALOG,
  normalizeSearchText,
  parseSddNumberInput,
} from "@/lib/vr-production/sdd-referentiel";
import {
  formatSddCode,
  MEDICAL_SPECIALTIES,
} from "@/lib/vr-production/constants";
import { cn } from "@/lib/utils";

export interface StecosFormSubmitValues {
  sddNumber: number;
  primaryCompetence: EcosCompetence;
  secondaryCompetence: EcosCompetence | null;
  specialty: string;
  additionalContext: string;
  referenceCaseIds: string[];
}

interface StecosGeneratorFormProps {
  existingCases: EcosCase[];
  isGeminiConfigured: boolean;
  generating: boolean;
  error: string | null;
  onGenerate: (values: StecosFormSubmitValues) => Promise<void>;
}

const SORTED_COMPETENCES: EcosCompetence[] = [...ECOS_COMPETENCES].sort(
  (a, b) => a.localeCompare(b, "fr")
);

const SORTED_SPECIALTIES: string[] = [...MEDICAL_SPECIALTIES].sort((a, b) =>
  a.localeCompare(b, "fr")
);

export function StecosGeneratorForm({
  existingCases,
  isGeminiConfigured,
  generating,
  error,
  onGenerate,
}: StecosGeneratorFormProps) {
  // 1. SDD parmi les 356 officielles
  const [selectedSddNumber, setSelectedSddNumber] = useState<number | null>(
    null
  );
  const [sddQuery, setSddQuery] = useState("");
  const [sddOpen, setSddOpen] = useState(false);

  // 2. Compétence principale + secondaire optionnelle
  const [primaryCompetence, setPrimaryCompetence] = useState<
    EcosCompetence | ""
  >("");
  const [secondaryCompetence, setSecondaryCompetence] = useState<
    EcosCompetence | ""
  >("");

  // 3. Spécialité médicale
  const [specialty, setSpecialty] = useState("");

  // 4. Précisions optionnelles & 1-2 fiches modèles existantes
  const [additionalContext, setAdditionalContext] = useState("");
  const [selectedReferenceIds, setSelectedReferenceIds] = useState<string[]>(
    []
  );

  const selectedSdd = useMemo(() => {
    if (!selectedSddNumber) return null;
    return (
      OFFICIAL_R2C_SDD_CATALOG.find(
        (entry) => entry.sdd_number === selectedSddNumber
      ) ?? null
    );
  }, [selectedSddNumber]);

  const sddSuggestions = useMemo(() => {
    const raw = sddQuery.trim();
    if (!raw) return OFFICIAL_R2C_SDD_CATALOG.slice(0, 15);
    const parsedNum = parseSddNumberInput(raw);
    const norm = normalizeSearchText(raw);
    const digits = raw.replace(/\D/g, "");

    return OFFICIAL_R2C_SDD_CATALOG.filter((entry) => {
      if (parsedNum !== null && entry.sdd_number === parsedNum) return true;
      const fam = getSddFamilyByNumber(entry.sdd_number);
      return (
        normalizeSearchText(entry.code).includes(norm) ||
        normalizeSearchText(entry.title).includes(norm) ||
        normalizeSearchText(fam).includes(norm) ||
        (digits.length > 0 && String(entry.sdd_number).includes(digits))
      );
    }).slice(0, 18);
  }, [sddQuery]);

  const secondaryOptions = useMemo(
    () => SORTED_COMPETENCES.filter((c) => c !== primaryCompetence),
    [primaryCompetence]
  );

  const handleToggleReferenceCase = (caseId: string) => {
    setSelectedReferenceIds((prev) => {
      if (prev.includes(caseId)) {
        return prev.filter((id) => id !== caseId);
      }
      if (prev.length >= 2) {
        return [prev[1], caseId];
      }
      return [...prev, caseId];
    });
  };

  const canSubmit =
    !generating &&
    isGeminiConfigured &&
    selectedSddNumber !== null &&
    Boolean(primaryCompetence) &&
    Boolean(specialty.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !selectedSddNumber || !primaryCompetence) return;

    await onGenerate({
      sddNumber: selectedSddNumber,
      primaryCompetence,
      secondaryCompetence:
        secondaryCompetence && secondaryCompetence !== primaryCompetence
          ? secondaryCompetence
          : null,
      specialty: specialty.trim(),
      additionalContext: additionalContext.trim(),
      referenceCaseIds: selectedReferenceIds,
    });
  };

  return (
    <section className="no-print rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-soft space-y-5">
      <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#0B1E36]">
              Générer une station ECOS complète par IA
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Sélectionnez une Situation de Départ (356 SDD R2C), un domaine de
              compétence et une spécialité pour créer une station calibrée 8 min
              au format officiel.
            </p>
          </div>
        </div>

        <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-[#EEF9FE] px-3 py-1 text-[11px] font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
          8 min · Modèle STECOS
        </span>
      </div>

      {!isGeminiConfigured && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Configurez une clé API gratuite <strong>Groq</strong> ou{" "}
              <strong>Google Gemini</strong> dans <strong>Paramètres</strong>{" "}
              pour générer une station ECOS.
            </span>
          </div>
          <Link
            href="/parametres"
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-[#0B1E36] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#122B4A]"
          >
            Ouvrir Paramètres
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* 1. Sélecteur SDD (356 officielles : numéro, titre, famille) */}
        <div className="relative">
          <label
            htmlFor="stecos-sdd-search"
            className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
          >
            Situation de Départ (SDD R2C — 356 officielles) *
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              id="stecos-sdd-search"
              type="text"
              value={sddQuery}
              onFocus={() => setSddOpen(true)}
              onBlur={() => window.setTimeout(() => setSddOpen(false), 180)}
              onChange={(e) => {
                setSddQuery(e.target.value);
                setSelectedSddNumber(null);
                setSddOpen(true);
              }}
              placeholder="Rechercher par numéro (ex. 4, 161), titre ou famille…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-9 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
            {sddQuery && (
              <button
                type="button"
                onClick={() => {
                  setSddQuery("");
                  setSelectedSddNumber(null);
                }}
                aria-label="Effacer la SDD"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0B1E36]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {selectedSdd && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#00A3E0]/30 bg-[#EEF9FE]/60 px-3 py-2 text-xs">
              <span className="rounded bg-[#0B1E36] px-2 py-0.5 font-mono text-[11px] font-bold text-[#38BDF8]">
                {formatSddCode(selectedSdd.sdd_number)}
              </span>
              <span className="font-semibold text-[#0B1E36]">
                {selectedSdd.title}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                {getSddFamilyByNumber(selectedSdd.sdd_number)}
              </span>
            </div>
          )}

          {sddOpen && sddSuggestions.length > 0 && (
            <ul className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl">
              {sddSuggestions.map((entry) => {
                const fam = getSddFamilyByNumber(entry.sdd_number);
                const isSelected = selectedSddNumber === entry.sdd_number;
                return (
                  <li key={entry.sdd_number}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSelectedSddNumber(entry.sdd_number);
                        setSddQuery(`${entry.code} — ${entry.title}`);
                        setSddOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-[#EEF9FE]",
                        isSelected && "bg-[#EEF9FE]"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0 rounded bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1]">
                          {entry.code}
                        </span>
                        <span className="truncate font-semibold text-[#0B1E36]">
                          {entry.title}
                        </span>
                      </div>
                      <span className="hidden shrink-0 rounded-full bg-[#F8FAFC] px-2 py-0.5 text-[10px] text-[#64748B] ring-1 ring-[#E2E8F0] sm:inline">
                        {fam}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 2. Compétence principale, secondaire optionnelle & Spécialité médicale */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="stecos-primary-comp"
              className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
            >
              Domaine de compétence principal *
            </label>
            <select
              id="stecos-primary-comp"
              required
              value={primaryCompetence}
              onChange={(e) => {
                const next = e.target.value as EcosCompetence | "";
                setPrimaryCompetence(next);
                if (next && next === secondaryCompetence) {
                  setSecondaryCompetence("");
                }
              }}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            >
              <option value="">Sélectionner un domaine…</option>
              {SORTED_COMPETENCES.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="stecos-secondary-comp"
              className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
            >
              Domaine secondaire{" "}
              <span className="font-normal text-[#64748B]">(optionnel)</span>
            </label>
            <select
              id="stecos-secondary-comp"
              value={secondaryCompetence}
              onChange={(e) =>
                setSecondaryCompetence(e.target.value as EcosCompetence | "")
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            >
              <option value="">Aucun</option>
              {secondaryOptions.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="stecos-specialty"
              className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
            >
              Spécialité médicale *
            </label>
            <input
              id="stecos-specialty"
              list="stecos-medical-specialties"
              required
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="Ex. Cardiologie, Urgences, Pédiatrie…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
            <datalist id="stecos-medical-specialties">
              {SORTED_SPECIALTIES.map((spec) => (
                <option key={spec} value={spec} />
              ))}
            </datalist>
          </div>
        </div>

        {/* 3. Précisions optionnelles & Modèles d'inspiration (max 2 fiches ECOS existantes) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label
              htmlFor="stecos-extra-context"
              className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
            >
              Précisions ou contexte particulier{" "}
              <span className="font-normal text-[#64748B]">(optionnel)</span>
            </label>
            <input
              id="stecos-extra-context"
              type="text"
              value={additionalContext}
              onChange={(e) => setAdditionalContext(e.target.value)}
              placeholder="Ex. Patient âgé polymédiqué aux urgences, annonce difficile, garde de nuit…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          <div className="lg:col-span-6">
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="stecos-ref-select"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1E36]"
              >
                <BookMarked className="h-3.5 w-3.5 text-[#00A3E0]" />
                Fiches modèles d&apos;inspiration{" "}
                <span className="font-normal text-[#64748B]">
                  (optionnel, max 2)
                </span>
              </label>
              {selectedReferenceIds.length > 0 && (
                <span className="text-[11px] font-semibold text-[#0369A1]">
                  {selectedReferenceIds.length}/2 sélectionnée
                  {selectedReferenceIds.length > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {existingCases.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]">
                Aucune fiche enregistrée dans la Base ECOS pour le moment.
              </p>
            ) : (
              <div className="space-y-2">
                <select
                  id="stecos-ref-select"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleToggleReferenceCase(e.target.value);
                    }
                  }}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                >
                  <option value="">
                    Ajouter une fiche ECOS existante comme modèle de format…
                  </option>
                  {existingCases.map((c) => {
                    const already = selectedReferenceIds.includes(c.id);
                    return (
                      <option key={c.id} value={c.id}>
                        {already ? "✓ " : ""}
                        {c.sdd_codes?.[0] ? `[${c.sdd_codes[0]}] ` : ""}
                        {c.title} ({c.specialty})
                      </option>
                    );
                  })}
                </select>

                {selectedReferenceIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedReferenceIds.map((id) => {
                      const found = existingCases.find((c) => c.id === id);
                      if (!found) return null;
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#00A3E0]/30 bg-[#EEF9FE] px-2.5 py-1 text-[11px] font-semibold text-[#0369A1]"
                        >
                          <Check className="h-3 w-3 text-[#00A3E0]" />
                          <span className="max-w-[210px] truncate">
                            {found.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleReferenceCase(id)}
                            aria-label={`Retirer ${found.title}`}
                            className="rounded p-0.5 text-[#0369A1] hover:bg-white"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 4. Bouton principal Générer la station ECOS */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
          <p className="text-[11px] text-[#64748B]">
            La station générée reste entièrement relisible et modifiable avant
            enregistrement dans la Base ECOS.
          </p>

          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-55"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Génération de la station ECOS…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Générer la station ECOS
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
