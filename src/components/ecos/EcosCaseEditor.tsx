"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Folder,
  Glasses,
  Loader2,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import {
  ECOS_CASE_FOLDERS,
  ECOS_COMPETENCES,
  getSddFamilyByNumber,
  type EcosCaseFolder,
  type EcosCompetence,
  type EcosDifficulty,
} from "@/types/database";
import {
  computeGridTotalPoints,
  ECOS_FOLDER_META,
  type EcosCriterionItem,
  type StructuredEcosDraft,
} from "@/lib/ecos/types";
import { moveArrayItem } from "@/lib/ecos/reorder";
import { ReorderControls } from "@/components/ecos/ReorderControls";
import {
  OFFICIAL_R2C_SDD_CATALOG,
  normalizeSearchText,
  parseSddNumberInput,
} from "@/lib/vr-production/sdd-referentiel";
import { formatSddCode, MEDICAL_SPECIALTIES } from "@/lib/vr-production/constants";
import { cn } from "@/lib/utils";

type EditorTab = "candidat" | "patient" | "grille" | "docimologie";

interface EcosCaseEditorProps {
  draft: StructuredEcosDraft;
  readOnly?: boolean;
  onChange: (next: StructuredEcosDraft) => void;
  onSaveToDatabase: () => Promise<void>;
  onCreateVrScenario: () => Promise<void>;
  onOpenStecosEditor?: () => void;
  onClose: () => void;
  saving: boolean;
  creatingVr: boolean;
}

export function EcosCaseEditor({
  draft,
  readOnly = false,
  onChange,
  onSaveToDatabase,
  onCreateVrScenario,
  onOpenStecosEditor,
  onClose,
  saving,
  creatingVr,
}: EcosCaseEditorProps) {
  const safeChange = (next: StructuredEcosDraft) => {
    if (readOnly) return;
    onChange(next);
  };
  const [activeTab, setActiveTab] = useState<EditorTab>("candidat");
  const [armedDragIndex, setArmedDragIndex] = useState<number | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [sddQuery, setSddQuery] = useState(
    draft.sdd_number ? `${draft.sdd_code} — ${draft.sdd_title}` : ""
  );
  const [sddDropdownOpen, setSddDropdownOpen] = useState(false);

  // Synchronise le champ SDD lorsqu'on bascule sur une autre station du lot multi-cas
  useEffect(() => {
    setSddQuery(
      draft.sdd_number
        ? `${draft.sdd_code || formatSddCode(draft.sdd_number)} — ${
            draft.sdd_title
          }`
        : ""
    );
    setSddDropdownOpen(false);
  }, [draft.clientKey, draft.id, draft.sdd_number, draft.sdd_code, draft.sdd_title]);

  const totalPoints = useMemo(
    () => computeGridTotalPoints(draft.examiner_grid),
    [draft.examiner_grid]
  );

  const sddSuggestions = useMemo(() => {
    const raw = sddQuery.trim();
    if (!raw) return OFFICIAL_R2C_SDD_CATALOG.slice(0, 12);
    const parsedNum = parseSddNumberInput(raw);
    const norm = normalizeSearchText(raw);

    return OFFICIAL_R2C_SDD_CATALOG.filter((entry) => {
      if (parsedNum !== null && entry.sdd_number === parsedNum) return true;
      return (
        normalizeSearchText(entry.code).includes(norm) ||
        normalizeSearchText(entry.title).includes(norm) ||
        String(entry.sdd_number).includes(raw.replace(/\D/g, "") || "___")
      );
    }).slice(0, 12);
  }, [sddQuery]);

  const toggleCompetence = (comp: EcosCompetence) => {
    if (readOnly) return;
    const exists = draft.competences.includes(comp);
    const next = exists
      ? draft.competences.filter((c) => c !== comp)
      : [...draft.competences, comp];
    safeChange({
      ...draft,
      competences: next.length > 0 ? next : [comp],
    });
  };

  const updateCriterion = (
    id: string,
    patch: Partial<EcosCriterionItem>
  ) => {
    if (readOnly) return;
    safeChange({
      ...draft,
      examiner_grid: draft.examiner_grid.map((row) =>
        row.id === id ? { ...row, ...patch } : row
      ),
    });
  };

  const addCriterion = () => {
    if (readOnly) return;
    const newItem: EcosCriterionItem = {
      id: `crit-${Date.now()}`,
      competence: draft.competences[0] ?? "Stratégie diagnostique",
      criterion: "",
      type: "binaire",
      points: 1,
      expected_detail: "",
    };
    safeChange({
      ...draft,
      examiner_grid: [...draft.examiner_grid, newItem],
    });
  };

  const removeCriterion = (id: string) => {
    if (readOnly) return;
    safeChange({
      ...draft,
      examiner_grid: draft.examiner_grid.filter((row) => row.id !== id),
    });
  };

  const moveCriterion = (fromIndex: number, toIndex: number) => {
    if (readOnly) return;
    safeChange({
      ...draft,
      examiner_grid: moveArrayItem(draft.examiner_grid, fromIndex, toIndex),
    });
  };

  const clearDragState = () => {
    setArmedDragIndex(null);
    setDraggingIndex(null);
    setDragOverIndex(null);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* =====================================================================
          VUE ÉDITEUR INTERACTIVE (masquée à l'impression)
      ===================================================================== */}
      <section className="no-print overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-soft">
        {/* Barre d'actions supérieure */}
        <div className="flex flex-col gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                {draft.id ? "Fiche enregistrée" : "Brouillon analysé"}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                  ECOS_FOLDER_META[draft.folder].badgeCls
                )}
              >
                {draft.folder === "ECOS IA" ? (
                  <Sparkles className="h-3 w-3" />
                ) : (
                  <Folder className="h-3 w-3" />
                )}
                {draft.folder}
              </span>
              {draft.sdd_code && (
                <span className="rounded-md bg-[#EEF9FE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                  {draft.sdd_code}
                </span>
              )}
              {draft.source_filename && (
                <span className="truncate text-[11px] text-[#64748B]">
                  Source : {draft.source_filename}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 font-display text-lg font-bold text-[#0B1E36]">
              {readOnly
                ? "Consultation de Fiche ECOS (Lecture seule)"
                : "Éditeur de Fiche ECOS — Relecture & Validation"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50"
            >
              <Printer className="h-3.5 w-3.5 text-[#00A3E0]" />
              Exporter en PDF / Impression
            </button>

            {!readOnly && (
              <>
                {onOpenStecosEditor && (
                  <button
                    type="button"
                    onClick={onOpenStecosEditor}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-50 px-3.5 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Éditeur STECOS complet
                  </button>
                )}

                <button
                  type="button"
                  disabled={creatingVr}
                  onClick={() => void onCreateVrScenario()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B0E3E]/25 bg-[#FDF2F6] px-3.5 py-2 text-xs font-semibold text-[#8B0E3E] transition hover:bg-[#FCE7F0] disabled:opacity-50"
                >
                  {creatingVr ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Glasses className="h-3.5 w-3.5" />
                  )}
                  Créer un scénario VR à partir de cette fiche
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void onSaveToDatabase()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {draft.id
                    ? "Mettre à jour la Base ECOS"
                    : "Enregistrer dans la Base ECOS"}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Fermer l'éditeur"
              className="rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#64748B] hover:text-[#0B1E36]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Métadonnées générales de la station ECOS */}
        <div className="border-b border-[#E2E8F0] p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Titre */}
            <div className="lg:col-span-6">
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Titre de la station ECOS *
              </label>
              <input
                type="text"
                readOnly={readOnly}
                value={draft.title}
                onChange={(e) => safeChange({ ...draft, title: e.target.value })}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-sm font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            {/* Sélecteur intelligent SDD (356 officielles) */}
            <div className="relative lg:col-span-6">
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Situation de Départ (SDD R2C — 356 officielles)
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  readOnly={readOnly}
                  value={sddQuery}
                  onFocus={() => {
                    if (!readOnly) setSddDropdownOpen(true);
                  }}
                  onBlur={() =>
                    window.setTimeout(() => setSddDropdownOpen(false), 180)
                  }
                  onChange={(e) => {
                    if (readOnly) return;
                    setSddQuery(e.target.value);
                    setSddDropdownOpen(true);
                  }}
                  placeholder="Rechercher par numéro (ex. 4, 161) ou intitulé…"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-9 pr-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />
              </div>

              {!readOnly && sddDropdownOpen && sddSuggestions.length > 0 && (
                <ul className="absolute left-0 right-0 z-30 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl">
                  {sddSuggestions.map((entry) => (
                    <li key={entry.sdd_number}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onChange({
                            ...draft,
                            sdd_number: entry.sdd_number,
                            sdd_code: formatSddCode(entry.sdd_number),
                            sdd_title: entry.title,
                            sdd_famille: getSddFamilyByNumber(entry.sdd_number),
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
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Sous-dossier ECOS *
              </label>
              <select
                aria-label="Sous-dossier ECOS"
                disabled={readOnly}
                value={draft.folder}
                onChange={(e) =>
                  safeChange({
                    ...draft,
                    folder: e.target.value as EcosCaseFolder,
                  })
                }
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none disabled:cursor-default disabled:opacity-90"
              >
                {ECOS_CASE_FOLDERS.map((folder) => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Spécialité médicale
              </label>
              <input
                list="ecos-specialty-presets"
                readOnly={readOnly}
                value={draft.specialty}
                onChange={(e) =>
                  safeChange({ ...draft, specialty: e.target.value })
                }
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
              />
              <datalist id="ecos-specialty-presets">
                {MEDICAL_SPECIALTIES.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Niveau de difficulté
              </label>
              <select
                disabled={readOnly}
                value={draft.difficulty}
                onChange={(e) =>
                  safeChange({
                    ...draft,
                    difficulty: e.target.value as EcosDifficulty,
                  })
                }
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none disabled:cursor-default disabled:opacity-90"
              >
                <option value="debutant">Débutant (DFGSM3 / DFASM1)</option>
                <option value="intermediaire">Intermédiaire (DFASM2)</option>
                <option value="avance">Avancé (DFASM3 / Pré-ECOS)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Temps imparti (min)
              </label>
              <input
                type="number"
                readOnly={readOnly}
                min={5}
                max={20}
                value={draft.duration_minutes}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10) || 8;
                  safeChange({
                    ...draft,
                    duration_minutes: val,
                    candidate_brief: {
                      ...draft.candidate_brief,
                      duration_minutes: val,
                    },
                  });
                }}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-end">
              <label
                className={cn(
                  "flex w-full items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0B1E36]",
                  readOnly ? "cursor-default" : "cursor-pointer"
                )}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Glasses className="h-4 w-4 text-[#00A3E0]" />
                  Compatible VR
                </span>
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={draft.vr_compatible}
                  onChange={(e) =>
                    safeChange({ ...draft, vr_compatible: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#00A3E0]"
                />
              </label>
            </div>
          </div>

          {/* Compétences ECOS évaluées (multi-sélection 11 compétences) */}
          <div>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-xs font-semibold text-[#0B1E36]">
                Compétences ECOS évaluées
              </span>
              <span className="rounded-full bg-[#EEF9FE] px-2 py-0.5 text-[11px] font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                {draft.competences.length} sélectionnée
                {draft.competences.length > 1 ? "s" : ""}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
              {ECOS_COMPETENCES.map((comp) => {
                const selected = draft.competences.includes(comp);
                return (
                  <button
                    key={comp}
                    type="button"
                    disabled={readOnly}
                    onClick={() => toggleCompetence(comp)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                      selected
                        ? "bg-[#00A3E0] text-white shadow-sm"
                        : "bg-white text-[#475569] ring-1 ring-[#E2E8F0] hover:text-[#0B1E36]",
                      readOnly && "cursor-default"
                    )}
                  >
                    {selected && <Check className="h-3 w-3" />}
                    {comp}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Navigation par onglets de la fiche */}
        <div className="flex overflow-x-auto border-b border-[#E2E8F0] bg-[#F8FAFC]/70 px-5 sm:px-6">
          {[
            { id: "candidat", label: "Consignes Candidat", icon: FileText },
            { id: "patient", label: "Patient Standardisé", icon: UserRound },
            {
              id: "grille",
              label: `Grille d'évaluation (${totalPoints}/20)`,
              icon: ClipboardCheck,
            },
            {
              id: "docimologie",
              label: "Analyse IA & Potentiel VR",
              icon: Sparkles,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as EditorTab)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold transition",
                  active
                    ? "border-[#00A3E0] text-[#0B1E36]"
                    : "border-transparent text-[#64748B] hover:text-[#0B1E36]"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4",
                    active ? "text-[#00A3E0]" : "text-[#94A3B8]"
                  )}
                />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Contenu de l'onglet actif */}
        <div className="p-5 sm:p-6">
          {activeTab === "candidat" && (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-xl bg-[#EEF9FE] px-3.5 py-2 text-xs font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                <Clock className="h-4 w-4 text-[#00A3E0]" />
                Temps imparti au candidat : {draft.duration_minutes} minutes
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Contexte clinique (lieu, rôle, patient)
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.candidate_brief.context}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      candidate_brief: {
                        ...draft.candidate_brief,
                        context: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Mission du candidat
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.candidate_brief.mission}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      candidate_brief: {
                        ...draft.candidate_brief,
                        mission: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Consignes particulières / Ce qui n&apos;est pas attendu
                </label>
                <textarea
                  rows={2}
                  readOnly={readOnly}
                  value={draft.candidate_brief.do_not}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      candidate_brief: {
                        ...draft.candidate_brief,
                        do_not: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {activeTab === "patient" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Identité, antécédents &amp; motif
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.patient_profile.identity}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      patient_profile: {
                        ...draft.patient_profile,
                        identity: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Attitude, émotion &amp; comportement
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.patient_profile.attitude}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      patient_profile: {
                        ...draft.patient_profile,
                        attitude: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Éléments à dire spontanément dès le début de la station
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.patient_profile.spontaneous_statements}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      patient_profile: {
                        ...draft.patient_profile,
                        spontaneous_statements: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Réponses aux questions ouvertes
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.patient_profile.answers_open_questions}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      patient_profile: {
                        ...draft.patient_profile,
                        answers_open_questions: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Réponses uniquement sur questions fermées / ciblées
                </label>
                <textarea
                  rows={3}
                  readOnly={readOnly}
                  value={draft.patient_profile.answers_closed_questions}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      patient_profile: {
                        ...draft.patient_profile,
                        answers_closed_questions: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Constantes vitales &amp; éléments d&apos;examen physique (fournis si demandés)
                </label>
                <textarea
                  rows={2}
                  readOnly={readOnly}
                  value={draft.patient_profile.clinical_constants}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      patient_profile: {
                        ...draft.patient_profile,
                        clinical_constants: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {activeTab === "grille" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-bold",
                      Math.abs(totalPoints - 20) < 0.01
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                        : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                    )}
                  >
                    Total grille : {totalPoints} / 20 pts
                  </span>
                  <span className="text-xs text-[#64748B]">
                    {draft.examiner_grid.length} critère
                    {draft.examiner_grid.length > 1 ? "s" : ""} observables
                  </span>
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={addCriterion}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#00A3E0]/35 bg-[#EEF9FE] px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-[#DCF3FD]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter un critère
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {draft.examiner_grid.map((item, idx) => {
                  const isDraggingRow = draggingIndex === idx;
                  const isOverRow =
                    dragOverIndex === idx && draggingIndex !== idx;

                  return (
                    <div
                      key={item.id}
                      draggable={!readOnly && armedDragIndex === idx}
                      onDragStart={(e) => {
                        if (readOnly) return;
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                        setDraggingIndex(idx);
                      }}
                      onDragOver={(e) => {
                        if (readOnly || draggingIndex === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverIndex !== idx) {
                          setDragOverIndex(idx);
                        }
                      }}
                      onDrop={(e) => {
                        if (readOnly || draggingIndex === null) return;
                        e.preventDefault();
                        if (draggingIndex !== idx) {
                          moveCriterion(draggingIndex, idx);
                        }
                        clearDragState();
                      }}
                      onDragEnd={clearDragState}
                      className={cn(
                        "rounded-xl border bg-[#F8FAFC]/80 p-3.5 space-y-2.5 transition",
                        isOverRow
                          ? "border-[#00A3E0] ring-2 ring-[#00A3E0]/35"
                          : "border-[#E2E8F0]",
                        isDraggingRow && "opacity-55"
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
                        <div className="flex shrink-0 items-center gap-1.5">
                          {!readOnly && (
                            <ReorderControls
                              index={idx}
                              total={draft.examiner_grid.length}
                              itemLabel={`le critère ${idx + 1}`}
                              onMoveUp={() => moveCriterion(idx, idx - 1)}
                              onMoveDown={() => moveCriterion(idx, idx + 1)}
                              onDragHandleMouseDown={() =>
                                setArmedDragIndex(idx)
                              }
                              onDragHandleMouseUp={() =>
                                setArmedDragIndex(null)
                              }
                            />
                          )}
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0B1E36] font-mono text-[10px] font-bold text-[#38BDF8]">
                            {idx + 1}
                          </span>
                        </div>

                        <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
                          <div className="lg:col-span-5">
                            <input
                              type="text"
                              readOnly={readOnly}
                              value={item.criterion}
                              onChange={(e) =>
                                updateCriterion(item.id, {
                                  criterion: e.target.value,
                                })
                              }
                              placeholder={`Critère #${idx + 1} observable…`}
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                            />
                          </div>

                          <div className="lg:col-span-3">
                            <select
                              disabled={readOnly}
                              value={item.competence}
                              onChange={(e) =>
                                updateCriterion(item.id, {
                                  competence: e.target.value as EcosCompetence,
                                })
                              }
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#334155] focus:border-[#00A3E0] focus:outline-none disabled:cursor-default disabled:opacity-90"
                            >
                              {ECOS_COMPETENCES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="lg:col-span-2">
                            <select
                              disabled={readOnly}
                              value={item.type}
                              onChange={(e) =>
                                updateCriterion(item.id, {
                                  type: e.target.value as "binaire" | "points",
                                })
                              }
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#334155] focus:border-[#00A3E0] focus:outline-none disabled:cursor-default disabled:opacity-90"
                            >
                              <option value="binaire">OUI / NON</option>
                              <option value="points">Points pondérés</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-1.5 lg:col-span-2">
                            <input
                              type="number"
                              readOnly={readOnly}
                              step="0.5"
                              min="0"
                              max="20"
                              value={item.points}
                              onChange={(e) =>
                                updateCriterion(item.id, {
                                  points:
                                    Number.parseFloat(e.target.value) || 0,
                                })
                              }
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                            />
                            <span className="text-[11px] text-[#64748B]">
                              pts
                            </span>
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={() => removeCriterion(item.id)}
                                aria-label="Supprimer ce critère"
                                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <input
                        type="text"
                        readOnly={readOnly}
                        value={item.expected_detail}
                        onChange={(e) =>
                          updateCriterion(item.id, {
                            expected_detail: e.target.value,
                          })
                        }
                        placeholder="Attendu précis de l'examinateur pour valider le critère…"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569] focus:border-[#00A3E0] focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "docimologie" && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Synthèse docimologique (IA)
                </label>
                <textarea
                  rows={2}
                  readOnly={readOnly}
                  value={draft.docimology.summary}
                  onChange={(e) =>
                    safeChange({
                      ...draft,
                      docimology: {
                        ...draft.docimology,
                        summary: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                  <p className="text-xs font-bold text-emerald-800">
                    Points forts pédagogiques
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-emerald-900">
                    {draft.docimology.strengths.length > 0 ? (
                      draft.docimology.strengths.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))
                    ) : (
                      <li className="italic text-[#64748B]">Non renseigné</li>
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4">
                  <p className="text-xs font-bold text-amber-800">
                    Axes d&apos;amélioration docimologique
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-900">
                    {draft.docimology.improvements.length > 0 ? (
                      draft.docimology.improvements.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))
                    ) : (
                      <li className="italic text-[#64748B]">Non renseigné</li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="rounded-2xl border border-[#8B0E3E]/20 bg-gradient-to-br from-[#FDF2F6]/60 via-white to-[#EEF9FE]/60 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#8B0E3E]">
                  <Glasses className="h-4 w-4 text-[#00A3E0]" />
                  Transposition en Scénario de Réalité Virtuelle (VR)
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0B1E36]">
                      Décor VR suggéré
                    </label>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={draft.docimology.vr_environment_suggestion}
                      onChange={(e) =>
                        safeChange({
                          ...draft,
                          docimology: {
                            ...draft.docimology,
                            vr_environment_suggestion: e.target.value,
                          },
                        })
                      }
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0B1E36]">
                      Pertinence VR
                    </label>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={draft.docimology.vr_suitability_reason}
                      onChange={(e) =>
                        safeChange({
                          ...draft,
                          docimology: {
                            ...draft.docimology,
                            vr_suitability_reason: e.target.value,
                          },
                        })
                      }
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#0B1E36]">
                    Objectif pédagogique d&apos;immersion VR
                  </label>
                  <textarea
                    rows={2}
                    readOnly={readOnly}
                    value={draft.docimology.vr_pedagogical_objective}
                    onChange={(e) =>
                      safeChange({
                        ...draft,
                        docimology: {
                          ...draft.docimology,
                          vr_pedagogical_objective: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#0B1E36]">
                    Pitch clinique VR
                  </label>
                  <textarea
                    rows={2}
                    readOnly={readOnly}
                    value={draft.docimology.vr_pitch}
                    onChange={(e) =>
                      safeChange({
                        ...draft,
                        docimology: {
                          ...draft.docimology,
                          vr_pitch: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          VUE IMPRESSION / EXPORT PDF A4 PROPRE (uniquement visible à l'impression)
      ===================================================================== */}
      <article className="print-only hidden text-[#0B1E36]">
        <div className="border-b-2 border-[#0B1E36] pb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-[#00A3E0]">
            UNIVEReSANTE VR · UVSQ / Paris-Saclay — Fiche Station ECOS (R2C)
          </p>
          <h1 className="mt-1 text-2xl font-bold">{draft.title}</h1>
          <p className="mt-1 text-xs text-[#475569]">
            {draft.sdd_code ? `${draft.sdd_code} — ${draft.sdd_title} · ` : ""}
            Spécialité : {draft.specialty} · Durée : {draft.duration_minutes}{" "}
            min · Compétences : {draft.competences.join(", ")}
          </p>
        </div>

        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#0369A1]">
            1. Consignes pour le candidat ({draft.duration_minutes} minutes)
          </h2>
          <p className="mt-2 whitespace-pre-line text-xs leading-relaxed">
            <strong>Contexte :</strong> {draft.candidate_brief.context}
          </p>
          <p className="mt-2 whitespace-pre-line text-xs leading-relaxed">
            <strong>Mission :</strong> {draft.candidate_brief.mission}
          </p>
          {draft.candidate_brief.do_not && (
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed">
              <strong>Consignes particulières :</strong>{" "}
              {draft.candidate_brief.do_not}
            </p>
          )}
        </section>

        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#8B0E3E]">
            2. Rôle &amp; Script du Patient Standardisé
          </h2>
          <p className="mt-2 whitespace-pre-line text-xs leading-relaxed">
            <strong>Identité :</strong> {draft.patient_profile.identity}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Attitude :</strong> {draft.patient_profile.attitude}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Spontané :</strong>{" "}
            {draft.patient_profile.spontaneous_statements}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Questions ouvertes :</strong>{" "}
            {draft.patient_profile.answers_open_questions}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Questions fermées :</strong>{" "}
            {draft.patient_profile.answers_closed_questions}
          </p>
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Constantes / Examen :</strong>{" "}
            {draft.patient_profile.clinical_constants}
          </p>
        </section>

        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1E36]">
            3. Grille critériée d&apos;évaluation ({totalPoints} / 20 points)
          </h2>
          <table className="mt-2 w-full border-collapse border border-[#CBD5E1] text-left text-[11px]">
            <thead>
              <tr className="bg-[#F1F5F9]">
                <th className="border border-[#CBD5E1] p-2">Critère observable</th>
                <th className="border border-[#CBD5E1] p-2">Compétence</th>
                <th className="border border-[#CBD5E1] p-2 w-16 text-center">
                  Barème
                </th>
                <th className="border border-[#CBD5E1] p-2 w-16 text-center">
                  OUI/NON
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.examiner_grid.map((c, idx) => (
                <tr key={c.id}>
                  <td className="border border-[#CBD5E1] p-2">
                    <div className="font-semibold">
                      {idx + 1}. {c.criterion}
                    </div>
                    {c.expected_detail && (
                      <div className="text-[10px] text-[#475569]">
                        {c.expected_detail}
                      </div>
                    )}
                  </td>
                  <td className="border border-[#CBD5E1] p-2">{c.competence}</td>
                  <td className="border border-[#CBD5E1] p-2 text-center font-bold">
                    {c.points} pt{c.points > 1 ? "s" : ""}
                  </td>
                  <td className="border border-[#CBD5E1] p-2 text-center">
                    ☐ / ☐
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </article>
    </div>
  );
}
