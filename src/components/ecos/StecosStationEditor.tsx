"use client";

import React, { useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileText,
  Folder,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  ECOS_CASE_FOLDERS,
  ECOS_COMPETENCES,
  type EcosCaseFolder,
  type EcosCompetence,
} from "@/types/database";
import { ECOS_FOLDER_META } from "@/lib/ecos/types";
import {
  formatStecosToMarkdown,
  type StecosClinicalItem,
  type StecosCommunicationItem,
  type StecosConditionalRow,
  type StecosPsFormat,
  type StecosStation,
} from "@/lib/ecos/stecos-generator";
import { formatAiModelBadge } from "@/lib/ai/provider";
import { moveArrayItem } from "@/lib/ecos/reorder";
import { AiFallbackNotice } from "@/components/ai/AiFallbackNotice";
import { ReorderControls } from "@/components/ecos/ReorderControls";
import { cn } from "@/lib/utils";

type StecosTab = "informations" | "synopsis" | "grille";
type DragSection = "ps" | "clinical" | "comm";

interface StecosStationEditorProps {
  station: StecosStation;
  saving: boolean;
  onChange: (next: StecosStation) => void;
  onSaveToDatabase: () => Promise<void>;
  onClose: () => void;
}

function linesToArray(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function StecosStationEditor({
  station,
  saving,
  onChange,
  onSaveToDatabase,
  onClose,
}: StecosStationEditorProps) {
  const [activeTab, setActiveTab] = useState<StecosTab>("informations");
  const [copied, setCopied] = useState(false);
  const [armedDrag, setArmedDrag] = useState<{
    section: DragSection;
    index: number;
  } | null>(null);
  const [dragging, setDragging] = useState<{
    section: DragSection;
    index: number;
  } | null>(null);
  const [dragOver, setDragOver] = useState<{
    section: DragSection;
    index: number;
  } | null>(null);

  const { informations_et_liens: info, synopsis, grille_evaluation: grille } =
    station;

  const clinicalCount = grille.aptitudes_cliniques.length;
  const commCount = grille.communication_attitudes.length;
  const totalGridItems = clinicalCount + commCount;
  const gridInTargetRange = totalGridItems >= 12 && totalGridItems <= 20;
  const selectedFolder: EcosCaseFolder = station.folder ?? "ECOS IA";

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(formatStecosToMarkdown(station));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleDownloadMarkdown = () => {
    const md = formatStecosToMarkdown(station);
    const safeTitle = info.titre_station
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 60);
    const filename = `${info.sdd_code || "ECOS"}_${safeTitle || "station"}.md`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Helpers de mise à jour des sous-structures
  const updateInfo = (
    patch: Partial<StecosStation["informations_et_liens"]>
  ) => {
    onChange({
      ...station,
      informations_et_liens: { ...info, ...patch },
    });
  };

  const updateEtudiant = (
    patch: Partial<StecosStation["synopsis"]["etudiant"]>
  ) => {
    onChange({
      ...station,
      synopsis: {
        ...synopsis,
        etudiant: { ...synopsis.etudiant, ...patch },
      },
    });
  };

  const updateExaminateur = (
    patch: Partial<StecosStation["synopsis"]["examinateur"]>
  ) => {
    onChange({
      ...station,
      synopsis: {
        ...synopsis,
        examinateur: { ...synopsis.examinateur, ...patch },
      },
    });
  };

  const updatePs = (
    patch: Partial<StecosStation["synopsis"]["participant_standardise"]>
  ) => {
    onChange({
      ...station,
      synopsis: {
        ...synopsis,
        participant_standardise: {
          ...synopsis.participant_standardise,
          ...patch,
        },
      },
    });
  };

  const updateDocs = (
    patch: Partial<StecosStation["synopsis"]["documents_et_materiel"]>
  ) => {
    onChange({
      ...station,
      synopsis: {
        ...synopsis,
        documents_et_materiel: {
          ...synopsis.documents_et_materiel,
          ...patch,
        },
      },
    });
  };

  const updateConditionalRow = (
    id: string,
    patch: Partial<StecosConditionalRow>
  ) => {
    updatePs({
      tableau_conditionnel: synopsis.participant_standardise.tableau_conditionnel.map(
        (r) => (r.id === id ? { ...r, ...patch } : r)
      ),
    });
  };

  const addConditionalRow = () => {
    updatePs({
      tableau_conditionnel: [
        ...synopsis.participant_standardise.tableau_conditionnel,
        {
          id: `cond-${Date.now()}`,
          action_question_etudiant: "",
          reaction_reponse_ps: "",
        },
      ],
    });
  };

  const removeConditionalRow = (id: string) => {
    updatePs({
      tableau_conditionnel: synopsis.participant_standardise.tableau_conditionnel.filter(
        (r) => r.id !== id
      ),
    });
  };

  const moveConditionalRow = (fromIndex: number, toIndex: number) => {
    updatePs({
      tableau_conditionnel: moveArrayItem(
        synopsis.participant_standardise.tableau_conditionnel,
        fromIndex,
        toIndex
      ),
    });
  };

  const updateClinicalItem = (
    id: string,
    patch: Partial<StecosClinicalItem>
  ) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        aptitudes_cliniques: grille.aptitudes_cliniques.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      },
    });
  };

  const addClinicalItem = () => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        aptitudes_cliniques: [
          ...grille.aptitudes_cliniques,
          {
            id: `clin-${Date.now()}`,
            libelle: "",
            criteres_acceptation: "",
          },
        ],
      },
    });
  };

  const removeClinicalItem = (id: string) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        aptitudes_cliniques: grille.aptitudes_cliniques.filter(
          (item) => item.id !== id
        ),
      },
    });
  };

  const moveClinicalItem = (fromIndex: number, toIndex: number) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        aptitudes_cliniques: moveArrayItem(
          grille.aptitudes_cliniques,
          fromIndex,
          toIndex
        ),
      },
    });
  };

  const updateCommItem = (
    id: string,
    patch: Partial<StecosCommunicationItem>
  ) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        communication_attitudes: grille.communication_attitudes.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      },
    });
  };

  const addCommItem = () => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        communication_attitudes: [
          ...grille.communication_attitudes,
          {
            id: `comm-${Date.now()}`,
            libelle: "",
            niveau_0: "Non observé / inadapté",
            niveau_0_25: "Insuffisant / très partiel",
            niveau_0_5: "Partiellement adapté",
            niveau_0_75: "Globalement adapté",
            niveau_1: "Parfaitement maîtrisé",
          },
        ],
      },
    });
  };

  const removeCommItem = (id: string) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        communication_attitudes: grille.communication_attitudes.filter(
          (item) => item.id !== id
        ),
      },
    });
  };

  const moveCommItem = (fromIndex: number, toIndex: number) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        communication_attitudes: moveArrayItem(
          grille.communication_attitudes,
          fromIndex,
          toIndex
        ),
      },
    });
  };

  const clearDragState = () => {
    setArmedDrag(null);
    setDragging(null);
    setDragOver(null);
  };

  const handleSectionDrop = (section: DragSection, targetIndex: number) => {
    if (!dragging || dragging.section !== section) {
      clearDragState();
      return;
    }
    if (dragging.index !== targetIndex) {
      if (section === "ps") moveConditionalRow(dragging.index, targetIndex);
      else if (section === "clinical")
        moveClinicalItem(dragging.index, targetIndex);
      else moveCommItem(dragging.index, targetIndex);
    }
    clearDragState();
  };

  const updateGlobalDescriptor = (score: number, descripteur: string) => {
    onChange({
      ...station,
      grille_evaluation: {
        ...grille,
        performance_globale: grille.performance_globale.map((lvl) =>
          lvl.score === score ? { ...lvl, descripteur } : lvl
        ),
      },
    });
  };

  return (
    <section className="no-print overflow-hidden rounded-2xl border border-[#00A3E0]/35 bg-white shadow-soft">
      {/* Barre d'actions supérieure */}
      <div className="flex flex-col gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-3 w-3" />
              {station.savedCaseId
                ? "Enregistrée dans la Base ECOS"
                : "Station générée — Prête à relire"}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                ECOS_FOLDER_META[selectedFolder].badgeCls
              )}
            >
              {selectedFolder === "ECOS IA" ? (
                <Sparkles className="h-3 w-3" />
              ) : (
                <Folder className="h-3 w-3" />
              )}
              {selectedFolder}
            </span>
            <span className="rounded-md bg-[#EEF9FE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
              {info.sdd_code}
            </span>
            <span className="rounded-md bg-[#0B1E36] px-2 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
              8 min · STECOS
            </span>
            {station.aiMeta && (
              <span
                title="Fournisseur et modèle IA utilisés pour cette génération"
                className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]"
              >
                {formatAiModelBadge(station.aiMeta)}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 truncate font-display text-lg font-bold text-[#0B1E36]">
            {info.titre_station}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155]">
            <Folder className="h-3.5 w-3.5 text-violet-600" />
            <span>Dossier :</span>
            <select
              aria-label="Sous-dossier d'enregistrement dans la Base ECOS"
              value={selectedFolder}
              disabled={saving}
              onChange={(e) =>
                onChange({
                  ...station,
                  folder: e.target.value as EcosCaseFolder,
                })
              }
              className="rounded-md bg-[#F8FAFC] px-1.5 py-0.5 text-xs font-bold text-[#0B1E36] focus:outline-none disabled:opacity-60"
            >
              {ECOS_CASE_FOLDERS.map((folder) => (
                <option key={folder} value={folder}>
                  {folder}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copié !
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#00A3E0]" />
                Copier texte
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50"
          >
            <Download className="h-3.5 w-3.5 text-[#00A3E0]" />
            Exporter (.md)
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
            {station.savedCaseId
              ? "Mettre à jour dans la Base ECOS"
              : "Enregistrer dans la Base ECOS"}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            title="Effacer le brouillon généré"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#475569] transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Annuler / Réinitialiser
          </button>
        </div>
      </div>

      {/* Annotation visible uniquement en cas de bascule sur Groq (avec le motif exact) */}
      {station.aiMeta?.fallbackUsed && (
        <div className="border-b border-amber-200/80 bg-amber-50/40 px-5 py-3 sm:px-6">
          <AiFallbackNotice meta={station.aiMeta} />
        </div>
      )}

      {/* Onglets internes : Informations & Liens / Synopsis / Grille d'évaluation */}
      <div className="flex overflow-x-auto border-b border-[#E2E8F0] bg-[#F8FAFC]/70 px-5 sm:px-6">
        {[
          {
            id: "informations",
            label: "1. Informations & Liens",
            icon: Info,
          },
          {
            id: "synopsis",
            label: "2. Synopsis (Étudiant · Examinateur · PS · Matériel)",
            icon: UserRound,
          },
          {
            id: "grille",
            label: `3. Grille d'évaluation (${totalGridItems} éléments)`,
            icon: ClipboardCheck,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as StecosTab)}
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

      {/* Contenu éditable de l'onglet actif */}
      <div className="p-5 sm:p-6">
        {activeTab === "informations" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Titre de la station ECOS
                </label>
                <input
                  type="text"
                  value={info.titre_station}
                  onChange={(e) =>
                    updateInfo({ titre_station: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-sm font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="lg:col-span-5">
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  SDD ciblée (R2C)
                </label>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
                  <span className="rounded bg-[#0B1E36] px-2 py-0.5 font-mono font-bold text-[#38BDF8]">
                    {info.sdd_code}
                  </span>
                  <span className="font-semibold text-[#0B1E36]">
                    {info.sdd_intitule}
                  </span>
                  <span className="text-[11px] text-[#64748B]">
                    ({info.sdd_famille})
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Domaine principal
                </label>
                <select
                  value={info.domaine_principal}
                  onChange={(e) =>
                    updateInfo({
                      domaine_principal: e.target.value as EcosCompetence,
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                >
                  {ECOS_COMPETENCES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Domaine secondaire
                </label>
                <select
                  value={info.domaine_secondaire ?? ""}
                  onChange={(e) =>
                    updateInfo({
                      domaine_secondaire: e.target.value
                        ? (e.target.value as EcosCompetence)
                        : null,
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                >
                  <option value="">Aucun</option>
                  {ECOS_COMPETENCES.filter(
                    (c) => c !== info.domaine_principal
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Spécialité médicale
                </label>
                <input
                  type="text"
                  value={info.specialite}
                  onChange={(e) => updateInfo({ specialite: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Tranche d&apos;âge
                </label>
                <input
                  type="text"
                  value={info.tranche_age}
                  onChange={(e) => updateInfo({ tranche_age: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Lieu de soins
                </label>
                <input
                  type="text"
                  value={info.lieu_de_soins}
                  onChange={(e) =>
                    updateInfo({ lieu_de_soins: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Items R2C liés (1 item par ligne)
              </label>
              <textarea
                rows={3}
                value={info.items_r2c.join("\n")}
                onChange={(e) =>
                  updateInfo({ items_r2c: linesToArray(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {activeTab === "synopsis" && (
          <div className="space-y-6">
            {/* A. Étudiant évalué */}
            <div className="rounded-2xl border border-[#00A3E0]/25 bg-[#EEF9FE]/30 p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1E36]">
                <FileText className="h-4 w-4 text-[#00A3E0]" />
                Étudiant évalué (Vignette porte — 8 minutes, lecture incluse)
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Rôle de l&apos;étudiant
                  </label>
                  <input
                    type="text"
                    value={synopsis.etudiant.role}
                    onChange={(e) => updateEtudiant({ role: e.target.value })}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Lieu
                  </label>
                  <input
                    type="text"
                    value={synopsis.etudiant.lieu}
                    onChange={(e) => updateEtudiant({ lieu: e.target.value })}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                  Contexte clinique
                </label>
                <textarea
                  rows={3}
                  value={synopsis.etudiant.contexte_clinique}
                  onChange={(e) =>
                    updateEtudiant({ contexte_clinique: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-emerald-800">
                    Consignes « Vous devez… » (1 par ligne)
                  </label>
                  <textarea
                    rows={4}
                    value={synopsis.etudiant.consignes_vous_devez.join("\n")}
                    onChange={(e) =>
                      updateEtudiant({
                        consignes_vous_devez: linesToArray(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-emerald-200 bg-white p-3 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#8B0E3E]">
                    Consignes « Vous ne devez pas… » (1 par ligne)
                  </label>
                  <textarea
                    rows={4}
                    value={synopsis.etudiant.consignes_vous_ne_devez_pas.join(
                      "\n"
                    )}
                    onChange={(e) =>
                      updateEtudiant({
                        consignes_vous_ne_devez_pas: linesToArray(
                          e.target.value
                        ),
                      })
                    }
                    className="w-full rounded-xl border border-[#8B0E3E]/25 bg-white p-3 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* B. Examinateur */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]/80 p-4 sm:p-5 space-y-3.5">
              <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                Examinateur (Silencieux — aucune question orale)
              </h4>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                  Explication du scénario
                </label>
                <textarea
                  rows={3}
                  value={synopsis.examinateur.explication_scenario}
                  onChange={(e) =>
                    updateExaminateur({ explication_scenario: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                  Consignes réservées à l&apos;examinateur
                </label>
                <textarea
                  rows={2}
                  value={synopsis.examinateur.consignes_examinateur}
                  onChange={(e) =>
                    updateExaminateur({ consignes_examinateur: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                />
              </div>
            </div>

            {/* C. Participant Standardisé (PS) */}
            <div className="rounded-2xl border border-[#8B0E3E]/20 bg-[#FDF2F6]/30 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-[#8B0E3E]">
                  Participant Standardisé (PS)
                </h4>
                <select
                  aria-label="Format du Participant Standardisé"
                  value={synopsis.participant_standardise.format}
                  onChange={(e) =>
                    updatePs({ format: e.target.value as StecosPsFormat })
                  }
                  className="rounded-lg border border-[#8B0E3E]/30 bg-white px-2.5 py-1 text-xs font-semibold text-[#8B0E3E] focus:border-[#00A3E0] focus:outline-none"
                >
                  <option value="Personnage interprété">
                    Personnage interprété
                  </option>
                  <option value="Dossier médical">Dossier médical</option>
                  <option value="Mannequin">Mannequin</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Installation
                  </label>
                  <textarea
                    rows={2}
                    value={synopsis.participant_standardise.installation}
                    onChange={(e) => updatePs({ installation: e.target.value })}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Attitude &amp; État d&apos;esprit
                  </label>
                  <textarea
                    rows={2}
                    value={
                      synopsis.participant_standardise.attitude_etat_esprit
                    }
                    onChange={(e) =>
                      updatePs({ attitude_etat_esprit: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                  Histoire clinique complète
                </label>
                <textarea
                  rows={3}
                  value={synopsis.participant_standardise.histoire_clinique}
                  onChange={(e) =>
                    updatePs({ histoire_clinique: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Phrase de démarrage
                  </label>
                  <textarea
                    rows={2}
                    value={synopsis.participant_standardise.phrase_demarrage}
                    onChange={(e) =>
                      updatePs({ phrase_demarrage: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Phrases de relance (1 par ligne)
                  </label>
                  <textarea
                    rows={2}
                    value={synopsis.participant_standardise.phrases_relance.join(
                      "\n"
                    )}
                    onChange={(e) =>
                      updatePs({
                        phrases_relance: linesToArray(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                  />
                </div>
              </div>

              {/* Tableau conditionnel (Action étudiant -> Réponse PS) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0B1E36]">
                    Tableau conditionnel (Action / Question étudiant → Réaction
                    / Réponse du PS)
                  </span>
                  <button
                    type="button"
                    onClick={addConditionalRow}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#00A3E0]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] hover:bg-[#EEF9FE]"
                  >
                    <Plus className="h-3 w-3" />
                    Ajouter une ligne
                  </button>
                </div>

                <div className="space-y-2">
                  {synopsis.participant_standardise.tableau_conditionnel.map(
                    (row, idx) => {
                      const totalRows =
                        synopsis.participant_standardise.tableau_conditionnel
                          .length;
                      const isDraggingRow =
                        dragging?.section === "ps" && dragging.index === idx;
                      const isOverRow =
                        dragOver?.section === "ps" &&
                        dragOver.index === idx &&
                        dragging?.index !== idx;

                      return (
                        <div
                          key={row.id}
                          draggable={
                            armedDrag?.section === "ps" &&
                            armedDrag.index === idx
                          }
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", String(idx));
                            setDragging({ section: "ps", index: idx });
                          }}
                          onDragOver={(e) => {
                            if (dragging?.section !== "ps") return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (dragOver?.index !== idx) {
                              setDragOver({ section: "ps", index: idx });
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleSectionDrop("ps", idx);
                          }}
                          onDragEnd={clearDragState}
                          className={cn(
                            "flex flex-col gap-2 rounded-xl border bg-white p-2.5 transition md:flex-row md:items-center",
                            isOverRow
                              ? "border-[#00A3E0] ring-2 ring-[#00A3E0]/35"
                              : "border-[#E2E8F0]",
                            isDraggingRow && "opacity-55"
                          )}
                        >
                          <div className="flex items-center gap-1.5 shrink-0">
                            <ReorderControls
                              index={idx}
                              total={totalRows}
                              itemLabel={`la ligne ${idx + 1} du tableau conditionnel`}
                              onMoveUp={() =>
                                moveConditionalRow(idx, idx - 1)
                              }
                              onMoveDown={() =>
                                moveConditionalRow(idx, idx + 1)
                              }
                              onDragHandleMouseDown={() =>
                                setArmedDrag({ section: "ps", index: idx })
                              }
                              onDragHandleMouseUp={() => setArmedDrag(null)}
                            />
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FDF2F6] font-mono text-[10px] font-bold text-[#8B0E3E] ring-1 ring-[#8B0E3E]/20">
                              {idx + 1}
                            </span>
                          </div>
                          <div className="grid flex-1 grid-cols-1 gap-2 md:grid-cols-2">
                            <input
                              type="text"
                              value={row.action_question_etudiant}
                              onChange={(e) =>
                                updateConditionalRow(row.id, {
                                  action_question_etudiant: e.target.value,
                                })
                              }
                              placeholder="Si l'étudiant demande / fait…"
                              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                            />
                            <input
                              type="text"
                              value={row.reaction_reponse_ps}
                              onChange={(e) =>
                                updateConditionalRow(row.id, {
                                  reaction_reponse_ps: e.target.value,
                                })
                              }
                              placeholder="Réponse / réaction du PS…"
                              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeConditionalRow(row.id)}
                            aria-label="Supprimer cette ligne"
                            className="self-end rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600 md:self-auto"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                  Réponses neutres aux questions imprévues
                </label>
                <textarea
                  rows={2}
                  value={
                    synopsis.participant_standardise.reponses_neutres_imprevues
                  }
                  onChange={(e) =>
                    updatePs({ reponses_neutres_imprevues: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                />
              </div>
            </div>

            {/* D. Documents et Matériel */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3">
              <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                Documents et Matériel (1 élément par ligne)
              </h4>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Remis au début
                  </label>
                  <textarea
                    rows={3}
                    value={synopsis.documents_et_materiel.documents_debut.join(
                      "\n"
                    )}
                    onChange={(e) =>
                      updateDocs({
                        documents_debut: linesToArray(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Remis en cours de station
                  </label>
                  <textarea
                    rows={3}
                    value={synopsis.documents_et_materiel.documents_en_cours.join(
                      "\n"
                    )}
                    onChange={(e) =>
                      updateDocs({
                        documents_en_cours: linesToArray(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0B1E36]">
                    Accessoires &amp; matériel
                  </label>
                  <textarea
                    rows={3}
                    value={synopsis.documents_et_materiel.accessoires_materiel.join(
                      "\n"
                    )}
                    onChange={(e) =>
                      updateDocs({
                        accessoires_materiel: linesToArray(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "grille" && (
          <div className="space-y-6">
            {/* Synthèse docimologique STECOS */}
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-bold",
                  gridInTargetRange
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                )}
              >
                Total grille : {totalGridItems} éléments (cible STECOS : 12–20)
              </span>
              <span className="rounded-full bg-[#EEF9FE] px-2.5 py-1 text-[11px] font-semibold text-[#0369A1]">
                {clinicalCount} aptitudes cliniques (binaire 0 / 1)
              </span>
              <span className="rounded-full bg-[#FDF2F6] px-2.5 py-1 text-[11px] font-semibold text-[#8B0E3E]">
                {commCount} communication (5 niveaux : 0 → 1)
              </span>
              <span className="rounded-full bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] ring-1 ring-[#E2E8F0]">
                + 1 échelle Performance globale (0–4, hors note)
              </span>
            </div>

            {/* 1. Aptitudes cliniques et techniques (10-15 binaires) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                    Aptitudes cliniques et techniques ({clinicalCount} items ·
                    Observé = 1 / Non observé = 0)
                  </h4>
                  <p className="text-[11px] text-[#64748B]">
                    Verbe d&apos;action observable, notation binaire sans point
                    négatif.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addClinicalItem}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#00A3E0]/35 bg-[#EEF9FE] px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-[#DCF3FD]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter un item
                </button>
              </div>

              <div className="space-y-2.5">
                {grille.aptitudes_cliniques.map((item, idx) => {
                  const isDraggingRow =
                    dragging?.section === "clinical" &&
                    dragging.index === idx;
                  const isOverRow =
                    dragOver?.section === "clinical" &&
                    dragOver.index === idx &&
                    dragging?.index !== idx;

                  return (
                    <div
                      key={item.id}
                      draggable={
                        armedDrag?.section === "clinical" &&
                        armedDrag.index === idx
                      }
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                        setDragging({ section: "clinical", index: idx });
                      }}
                      onDragOver={(e) => {
                        if (dragging?.section !== "clinical") return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOver?.index !== idx) {
                          setDragOver({ section: "clinical", index: idx });
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleSectionDrop("clinical", idx);
                      }}
                      onDragEnd={clearDragState}
                      className={cn(
                        "rounded-xl border bg-[#F8FAFC]/80 p-3 space-y-2 transition",
                        isOverRow
                          ? "border-[#00A3E0] ring-2 ring-[#00A3E0]/35"
                          : "border-[#E2E8F0]",
                        isDraggingRow && "opacity-55"
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                        <ReorderControls
                          index={idx}
                          total={clinicalCount}
                          itemLabel={`l'item clinique ${idx + 1}`}
                          onMoveUp={() => moveClinicalItem(idx, idx - 1)}
                          onMoveDown={() => moveClinicalItem(idx, idx + 1)}
                          onDragHandleMouseDown={() =>
                            setArmedDrag({ section: "clinical", index: idx })
                          }
                          onDragHandleMouseUp={() => setArmedDrag(null)}
                        />
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0B1E36] font-mono text-[10px] font-bold text-[#38BDF8]">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={item.libelle}
                          onChange={(e) =>
                            updateClinicalItem(item.id, {
                              libelle: e.target.value,
                            })
                          }
                          placeholder="Verbe d'action + comportement clinique observable…"
                          className="min-w-0 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                        />
                        <span className="hidden shrink-0 rounded bg-emerald-50 px-2 py-1 font-mono text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200 sm:inline">
                          0 / 1 pt
                        </span>
                        <button
                          type="button"
                          onClick={() => removeClinicalItem(item.id)}
                          aria-label="Supprimer cet item clinique"
                          className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={item.criteres_acceptation}
                        onChange={(e) =>
                          updateClinicalItem(item.id, {
                            criteres_acceptation: e.target.value,
                          })
                        }
                        placeholder="Critères d'acceptation précis pour valider Observé (1)…"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569] focus:border-[#00A3E0] focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Communication et attitudes (2-5 items à 5 niveaux) */}
            <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#8B0E3E]">
                    Communication et attitudes ({commCount} éléments · 5
                    niveaux : 0 / 0,25 / 0,5 / 0,75 / 1)
                  </h4>
                  <p className="text-[11px] text-[#64748B]">
                    Issus de la banque officielle des aptitudes de communication
                    ECOS.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addCommItem}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#8B0E3E]/30 bg-[#FDF2F6] px-3 py-1.5 text-xs font-semibold text-[#8B0E3E] hover:bg-[#FCE7F0]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter un élément
                </button>
              </div>

              <div className="space-y-3">
                {grille.communication_attitudes.map((item, idx) => {
                  const isDraggingRow =
                    dragging?.section === "comm" && dragging.index === idx;
                  const isOverRow =
                    dragOver?.section === "comm" &&
                    dragOver.index === idx &&
                    dragging?.index !== idx;

                  return (
                    <div
                      key={item.id}
                      draggable={
                        armedDrag?.section === "comm" &&
                        armedDrag.index === idx
                      }
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                        setDragging({ section: "comm", index: idx });
                      }}
                      onDragOver={(e) => {
                        if (dragging?.section !== "comm") return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOver?.index !== idx) {
                          setDragOver({ section: "comm", index: idx });
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleSectionDrop("comm", idx);
                      }}
                      onDragEnd={clearDragState}
                      className={cn(
                        "rounded-xl border bg-[#FDF2F6]/30 p-3.5 space-y-3 transition",
                        isOverRow
                          ? "border-[#8B0E3E] ring-2 ring-[#8B0E3E]/30"
                          : "border-[#8B0E3E]/20",
                        isDraggingRow && "opacity-55"
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                        <ReorderControls
                          index={idx}
                          total={commCount}
                          itemLabel={`l'élément de communication C${idx + 1}`}
                          onMoveUp={() => moveCommItem(idx, idx - 1)}
                          onMoveDown={() => moveCommItem(idx, idx + 1)}
                          onDragHandleMouseDown={() =>
                            setArmedDrag({ section: "comm", index: idx })
                          }
                          onDragHandleMouseUp={() => setArmedDrag(null)}
                        />
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#8B0E3E] font-mono text-[10px] font-bold text-white">
                          C{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={item.libelle}
                          onChange={(e) =>
                            updateCommItem(item.id, { libelle: e.target.value })
                          }
                          placeholder="Aptitude de communication…"
                          className="min-w-0 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removeCommItem(item.id)}
                          aria-label="Supprimer cet élément de communication"
                          className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
                        {(
                          [
                            { key: "niveau_0", label: "0" },
                            { key: "niveau_0_25", label: "0,25" },
                            { key: "niveau_0_5", label: "0,5" },
                            { key: "niveau_0_75", label: "0,75" },
                            { key: "niveau_1", label: "1" },
                          ] as const
                        ).map((lvl) => (
                          <div key={lvl.key}>
                            <span className="mb-1 block font-mono text-[10px] font-bold text-[#8B0E3E]">
                              Niveau {lvl.label}
                            </span>
                            <textarea
                              rows={3}
                              value={item[lvl.key]}
                              onChange={(e) =>
                                updateCommItem(item.id, {
                                  [lvl.key]: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-[11px] leading-snug text-[#334155] focus:border-[#00A3E0] focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Échelle de Performance globale (5 niveaux 0..4, hors calcul de note) */}
            <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
              <div>
                <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                  Échelle de Performance globale (0 à 4 — Hors calcul de note)
                </h4>
                <p className="text-[11px] text-[#64748B]">
                  Appréciation globale de l&apos;examinateur sur 5 niveaux
                  adaptés au cas clinique.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-5">
                {grille.performance_globale.map((lvl) => (
                  <div
                    key={lvl.score}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#0B1E36]">
                        {lvl.label}
                      </span>
                      <span className="rounded bg-[#0B1E36] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#38BDF8]">
                        {lvl.score}/4
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={lvl.descripteur}
                      onChange={(e) =>
                        updateGlobalDescriptor(lvl.score, e.target.value)
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-[11px] leading-snug text-[#334155] focus:border-[#00A3E0] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Note discrète de synthèse : principales références françaises mobilisées */}
      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC]/80 px-5 py-3.5 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="stecos-french-references"
              className="block text-[11px] font-semibold text-[#475569]"
            >
              Références françaises mobilisées (R2C / LiSA, HAS, Collèges)
            </label>
            <textarea
              id="stecos-french-references"
              rows={Math.max(
                2,
                Math.min(4, (station.references_francaises ?? []).length || 2)
              )}
              value={(station.references_francaises ?? []).join("\n")}
              onChange={(e) =>
                onChange({
                  ...station,
                  references_francaises: e.target.value
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Une référence française par ligne (ex. Collège concerné, fiche LiSA, recommandation HAS)…"
              className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-[11px] leading-relaxed text-[#475569] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/15"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
