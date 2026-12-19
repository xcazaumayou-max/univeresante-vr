"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileDown,
  FileText,
  Folder,
  Glasses,
  Info,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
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
import {
  OFFICIAL_R2C_SDD_CATALOG,
  normalizeSearchText,
  parseSddNumberInput,
} from "@/lib/vr-production/sdd-referentiel";
import { formatSddCode } from "@/lib/vr-production/constants";
import { formatAiModelBadge } from "@/lib/ai/provider";
import { moveArrayItem } from "@/lib/ecos/reorder";
import { exportStationWithMediaToDocx } from "@/lib/ecos/docx-client";
import {
  detectMissingEcosSections,
  type CompletionSectionId,
} from "@/lib/ecos/stecos-completer";
import { AiFallbackNotice } from "@/components/ai/AiFallbackNotice";
import { EcosCompletionAssistant } from "@/components/ecos/EcosCompletionAssistant";
import { EcosExtractedImagesPanel } from "@/components/ecos/EcosExtractedImagesPanel";
import { EcosLinkedMediaGallery } from "@/components/ecos/EcosLinkedMediaGallery";
import { ReorderControls } from "@/components/ecos/ReorderControls";
import type { PendingEcosMediaDraft } from "@/lib/ecos/media-extractor";
import { cn } from "@/lib/utils";

type StecosTab = "informations" | "synopsis" | "grille";
type DragSection = "ps" | "clinical" | "comm";

interface StecosStationEditorProps {
  station: StecosStation;
  saving: boolean;
  readOnly?: boolean;
  creatingVr?: boolean;
  closeLabel?: string;
  /** Images extraites du document ou ajoutées manuellement en attente d'enregistrement */
  pendingImages?: PendingEcosMediaDraft[];
  /** Dossiers / catégories disponibles dans la Médiathèque Clinique */
  availableMediaFolders?: string[];
  onChangePendingImages?: (next: PendingEcosMediaDraft[]) => void;
  /** Compteur permettant de rafraîchir la galerie des images liées après upload */
  linkedMediaRefreshKey?: number;
  onChange: (next: StecosStation) => void;
  onSaveToDatabase: () => Promise<void>;
  onCreateVrScenario?: () => Promise<void>;
  onClose: () => void;
}

const DEFAULT_GLOBAL_PERFORMANCE_LEVELS = [
  { score: 0 as const, label: "Insuffisante", descripteur: "" },
  { score: 1 as const, label: "Limite", descripteur: "" },
  { score: 2 as const, label: "Satisfaisante", descripteur: "" },
  { score: 3 as const, label: "Très satisfaisante", descripteur: "" },
  { score: 4 as const, label: "Remarquable", descripteur: "" },
];

function linesToArray(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function StecosStationEditor({
  station,
  saving,
  readOnly = false,
  creatingVr = false,
  closeLabel,
  pendingImages,
  availableMediaFolders,
  onChangePendingImages,
  linkedMediaRefreshKey = 0,
  onChange,
  onSaveToDatabase,
  onCreateVrScenario,
  onClose,
}: StecosStationEditorProps) {
  const safeChange = (next: StecosStation) => {
    if (readOnly) return;
    onChange(next);
  };

  const [activeTab, setActiveTab] = useState<StecosTab>("informations");
  const [copied, setCopied] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [docxExported, setDocxExported] = useState(false);
  const [sddQuery, setSddQuery] = useState(
    station.informations_et_liens.sdd_numero > 0
      ? `${station.informations_et_liens.sdd_code || formatSddCode(station.informations_et_liens.sdd_numero)} — ${station.informations_et_liens.sdd_intitule}`
      : ""
  );
  const [sddDropdownOpen, setSddDropdownOpen] = useState(false);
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
  const [suggestedSections, setSuggestedSections] = useState<
    Partial<Record<CompletionSectionId, StecosStation>>
  >({});
  const [completionTrigger, setCompletionTrigger] = useState<{
    section: CompletionSectionId;
    allowEnrich?: boolean;
    nonce: number;
  } | null>(null);
  const [completionLoadingTarget, setCompletionLoadingTarget] = useState<
    "all" | CompletionSectionId | null
  >(null);

  const { informations_et_liens: info, synopsis, grille_evaluation: grille } =
    station;

  const commMissingReport = useMemo(
    () =>
      detectMissingEcosSections(station).find(
        (rep) => rep.id === "communication"
      ) ?? null,
    [station]
  );

  useEffect(() => {
    setSuggestedSections({});
  }, [station.clientKey, station.savedCaseId]);

  const handleApplyCompletion = (
    nextStation: StecosStation,
    appliedSections: CompletionSectionId[],
    snapshotBefore: StecosStation
  ) => {
    setSuggestedSections((prev) => {
      const next = { ...prev };
      appliedSections.forEach((sec) => {
        if (!next[sec]) {
          next[sec] = snapshotBefore;
        }
      });
      return next;
    });
    safeChange(nextStation);
  };

  const handleRevertSuggestedSection = (sectionId: CompletionSectionId) => {
    const snap = suggestedSections[sectionId];
    if (!snap) return;

    let reverted: StecosStation = station;
    if (sectionId === "communication") {
      reverted = {
        ...station,
        grille_evaluation: {
          ...station.grille_evaluation,
          communication_attitudes: snap.grille_evaluation.communication_attitudes,
        },
      };
    } else if (sectionId === "performance_globale") {
      reverted = {
        ...station,
        grille_evaluation: {
          ...station.grille_evaluation,
          performance_globale: snap.grille_evaluation.performance_globale,
        },
      };
    } else if (sectionId === "consignes") {
      reverted = {
        ...station,
        synopsis: {
          ...station.synopsis,
          etudiant: snap.synopsis.etudiant,
          examinateur: snap.synopsis.examinateur,
        },
      };
    } else if (sectionId === "participant_standardise") {
      reverted = {
        ...station,
        synopsis: {
          ...station.synopsis,
          participant_standardise: snap.synopsis.participant_standardise,
        },
      };
    } else if (sectionId === "metadonnees") {
      reverted = {
        ...station,
        informations_et_liens: snap.informations_et_liens,
        references_francaises: snap.references_francaises,
      };
    }

    setSuggestedSections((prev) => {
      const next = { ...prev };
      delete next[sectionId];
      return next;
    });
    safeChange(reverted);
  };

  const renderSuggestedPill = (sectionId: CompletionSectionId) => {
    if (!suggestedSections[sectionId]) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-bold text-violet-800 ring-1 ring-violet-200">
        <Sparkles className="h-3 w-3" />
        Suggéré par l&apos;IA
        {!readOnly && (
          <button
            type="button"
            onClick={() => handleRevertSuggestedSection(sectionId)}
            title="Annuler le remplissage suggéré pour cette section"
            className="ml-0.5 rounded px-1 text-[10px] font-semibold text-violet-700 underline-offset-2 hover:bg-violet-200/70 hover:text-red-700 hover:underline"
          >
            Effacer
          </button>
        )}
      </span>
    );
  };

  useEffect(() => {
    setSddQuery(
      info.sdd_numero > 0
        ? `${info.sdd_code || formatSddCode(info.sdd_numero)} — ${info.sdd_intitule}`
        : ""
    );
    setSddDropdownOpen(false);
  }, [
    station.clientKey,
    station.savedCaseId,
    info.sdd_numero,
    info.sdd_code,
    info.sdd_intitule,
  ]);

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

  const clinicalCount = grille.aptitudes_cliniques.length;
  const commCount = grille.communication_attitudes.length;
  const totalGridItems = clinicalCount + commCount;
  const totalClinicalPoints = useMemo(
    () =>
      Math.round(
        grille.aptitudes_cliniques.reduce(
          (sum, item) =>
            sum +
            (typeof item.points === "number" && Number.isFinite(item.points)
              ? item.points
              : 1),
          0
        ) * 100
      ) / 100,
    [grille.aptitudes_cliniques]
  );
  const totalPoints = Math.round((totalClinicalPoints + commCount) * 100) / 100;
  const gridInTargetRange = totalGridItems >= 12 && totalGridItems <= 20;
  const selectedFolder: EcosCaseFolder =
    station.folder ?? (station.origin === "import" ? "ECOS facultaire" : "ECOS IA");
  const durationMinutes = station.duration_minutes ?? 8;
  const isImported = station.origin === "import";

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

  const handleDownloadDocx = async () => {
    if (exportingDocx) return;
    setExportingDocx(true);
    try {
      await exportStationWithMediaToDocx(station, station.savedCaseId);
      setDocxExported(true);
      window.setTimeout(() => setDocxExported(false), 2500);
    } catch {
      // Silencieux : l'utilisateur peut réessayer
    } finally {
      setExportingDocx(false);
    }
  };

  // Helpers de mise à jour des sous-structures
  const updateInfo = (
    patch: Partial<StecosStation["informations_et_liens"]>
  ) => {
    safeChange({
      ...station,
      informations_et_liens: { ...info, ...patch },
    });
  };

  const updateEtudiant = (
    patch: Partial<StecosStation["synopsis"]["etudiant"]>
  ) => {
    safeChange({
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
    safeChange({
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
    safeChange({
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
    safeChange({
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
    safeChange({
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
    safeChange({
      ...station,
      grille_evaluation: {
        ...grille,
        aptitudes_cliniques: [
          ...grille.aptitudes_cliniques,
          {
            id: `clin-${Date.now()}`,
            libelle: "",
            criteres_acceptation: "",
            points: 1,
          },
        ],
      },
    });
  };

  const removeClinicalItem = (id: string) => {
    safeChange({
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
    safeChange({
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
    safeChange({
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
    safeChange({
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
    safeChange({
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
    safeChange({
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
    if (readOnly || !dragging || dragging.section !== section) {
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
    safeChange({
      ...station,
      grille_evaluation: {
        ...grille,
        performance_globale: grille.performance_globale.map((lvl) =>
          lvl.score === score ? { ...lvl, descripteur } : lvl
        ),
      },
    });
  };

  const initGlobalPerformanceScale = () => {
    safeChange({
      ...station,
      grille_evaluation: {
        ...grille,
        performance_globale: DEFAULT_GLOBAL_PERFORMANCE_LEVELS,
      },
    });
  };

  return (
    <div className="space-y-6">
    <section className="no-print overflow-hidden rounded-2xl border border-[#00A3E0]/35 bg-white shadow-soft">
      {/* Barre d'actions supérieure */}
      <div className="flex flex-col gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-3 w-3" />
              {station.savedCaseId
                ? readOnly
                  ? "Consultation (lecture seule)"
                  : "Enregistrée dans la Base ECOS"
                : isImported
                ? "Station extraite — Prête à relire"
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
            {info.sdd_code && (
              <span className="rounded-md bg-[#EEF9FE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                {info.sdd_code}
              </span>
            )}
            <span className="rounded-md bg-[#0B1E36] px-2 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
              {durationMinutes} min · {isImported ? "Fiche ECOS" : "STECOS"}
            </span>
            {station.source_filename && isImported && (
              <span className="truncate max-w-[200px] text-[11px] text-[#64748B]">
                Source : {station.source_filename}
              </span>
            )}
            {station.aiMeta && (
              <span
                title="Fournisseur et modèle IA utilisés"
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
          {!readOnly && (
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155]">
              <Folder className="h-3.5 w-3.5 text-violet-600" />
              <span>Dossier :</span>
              <select
                aria-label="Sous-dossier d'enregistrement dans la Base ECOS"
                value={selectedFolder}
                disabled={saving}
                onChange={(e) =>
                  safeChange({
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
          )}

          <button
            type="button"
            disabled={exportingDocx}
            onClick={() => void handleDownloadDocx()}
            title="Télécharger la fiche ECOS complète au format Microsoft Word (.docx)"
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-blue-900 transition hover:border-blue-400 hover:bg-blue-100/80 disabled:opacity-60"
          >
            {exportingDocx ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
            ) : docxExported ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <FileDown className="h-3.5 w-3.5 text-blue-700" />
            )}
            {docxExported ? "Word téléchargé !" : "Exporter (.docx)"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50"
          >
            <Printer className="h-3.5 w-3.5 text-[#00A3E0]" />
            PDF / Imprimer
          </button>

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

          {!readOnly && onCreateVrScenario && (
            <button
              type="button"
              disabled={creatingVr}
              onClick={() => void onCreateVrScenario()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B0E3E]/25 bg-[#FDF2F6] px-3 py-2 text-xs font-semibold text-[#8B0E3E] transition hover:bg-[#FCE7F0] disabled:opacity-50"
            >
              {creatingVr ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Glasses className="h-3.5 w-3.5" />
              )}
              Créer un scénario VR
            </button>
          )}

          {!readOnly && (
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
                ? "Enregistrer les modifications"
                : "Enregistrer dans la Base ECOS"}
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            title={closeLabel ?? "Fermer / Effacer le brouillon"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#475569] transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
          >
            {closeLabel === "Fermer" ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            {closeLabel ?? "Annuler / Réinitialiser"}
          </button>
        </div>
      </div>

      {/* Annotation visible uniquement en cas de bascule sur Groq (avec le motif exact) */}
      {station.aiMeta?.fallbackUsed && (
        <div className="border-b border-amber-200/80 bg-amber-50/40 px-5 py-3 sm:px-6">
          <AiFallbackNotice meta={station.aiMeta} />
        </div>
      )}

      {/* Complétion intelligente optionnelle des rubriques manquantes (éditeurs uniquement) */}
      {!readOnly && (
        <EcosCompletionAssistant
          station={station}
          externalTrigger={completionTrigger}
          onLoadingChange={setCompletionLoadingTarget}
          onApplyStation={handleApplyCompletion}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
      )}

      {/* Images détectées dans le document (.docx / .pptx) ou ajout manuel (éditeurs) */}
      {!readOnly && onChangePendingImages && (
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC]/50 px-5 py-4 sm:px-6">
          <EcosExtractedImagesPanel
            images={pendingImages ?? []}
            availableFolders={availableMediaFolders ?? []}
            stationTitle={info.titre_station}
            disabled={saving}
            onChange={onChangePendingImages}
          />
        </div>
      )}

      {/* Galerie des iconographies & documents cliniques déjà associés à cette fiche ECOS */}
      {station.savedCaseId && (
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC]/40 px-5 py-4 sm:px-6">
          <EcosLinkedMediaGallery
            ecosCaseId={station.savedCaseId}
            refreshKey={linkedMediaRefreshKey}
            readOnly={readOnly}
          />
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
            {suggestedSections.metadonnees && (
              <div className="flex items-center justify-between gap-2">
                {renderSuggestedPill("metadonnees")}
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Titre de la station ECOS
                </label>
                <input
                  type="text"
                  readOnly={readOnly}
                  value={info.titre_station}
                  onChange={(e) =>
                    updateInfo({ titre_station: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-sm font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="relative lg:col-span-5">
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  SDD ciblée (R2C — 356 officielles)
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
                    placeholder="Rechercher par n° (ex. 161) ou intitulé…"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs sm:text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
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
                            updateInfo({
                              sdd_numero: entry.sdd_number,
                              sdd_code: formatSddCode(entry.sdd_number),
                              sdd_intitule: entry.title,
                              sdd_famille: getSddFamilyByNumber(
                                entry.sdd_number
                              ),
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Domaine principal
                </label>
                <select
                  disabled={readOnly}
                  value={info.domaine_principal}
                  onChange={(e) =>
                    updateInfo({
                      domaine_principal: e.target.value as EcosCompetence,
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none disabled:cursor-default disabled:opacity-90"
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
                  disabled={readOnly}
                  value={info.domaine_secondaire ?? ""}
                  onChange={(e) =>
                    updateInfo({
                      domaine_secondaire: e.target.value
                        ? (e.target.value as EcosCompetence)
                        : null,
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none disabled:cursor-default disabled:opacity-90"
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
                  readOnly={readOnly}
                  value={info.specialite}
                  onChange={(e) => updateInfo({ specialite: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Durée (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  readOnly={readOnly}
                  value={durationMinutes}
                  onChange={(e) =>
                    safeChange({
                      ...station,
                      duration_minutes:
                        Number.parseInt(e.target.value, 10) || 8,
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                  Tranche d&apos;âge
                </label>
                <input
                  type="text"
                  readOnly={readOnly}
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
                  readOnly={readOnly}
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
                readOnly={readOnly}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-sm font-bold text-[#0B1E36]">
                  <FileText className="h-4 w-4 text-[#00A3E0]" />
                  Étudiant évalué (Vignette porte — {durationMinutes} minutes, lecture incluse)
                </div>
                {renderSuggestedPill("consignes")}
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
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-display text-sm font-bold text-[#8B0E3E]">
                    Participant Standardisé (PS)
                  </h4>
                  {renderSuggestedPill("participant_standardise")}
                </div>
                <select
                  aria-label="Format du Participant Standardisé"
                  disabled={readOnly}
                  value={synopsis.participant_standardise.format}
                  onChange={(e) =>
                    updatePs({ format: e.target.value as StecosPsFormat })
                  }
                  className="rounded-lg border border-[#8B0E3E]/30 bg-white px-2.5 py-1 text-xs font-semibold text-[#8B0E3E] focus:border-[#00A3E0] focus:outline-none disabled:cursor-default disabled:opacity-90"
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
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={addConditionalRow}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#00A3E0]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] hover:bg-[#EEF9FE]"
                    >
                      <Plus className="h-3 w-3" />
                      Ajouter une ligne
                    </button>
                  )}
                </div>

                {synopsis.participant_standardise.tableau_conditionnel.length ===
                0 ? (
                  <p className="rounded-xl border border-dashed border-[#E2E8F0] bg-white p-3 text-xs italic text-[#64748B]">
                    Aucune ligne conditionnelle renseignée dans ce sujet.
                  </p>
                ) : (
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
                              !readOnly &&
                              armedDrag?.section === "ps" &&
                              armedDrag.index === idx
                            }
                            onDragStart={(e) => {
                              if (readOnly) return;
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", String(idx));
                              setDragging({ section: "ps", index: idx });
                            }}
                            onDragOver={(e) => {
                              if (readOnly || dragging?.section !== "ps") return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = "move";
                              if (dragOver?.index !== idx) {
                                setDragOver({ section: "ps", index: idx });
                              }
                            }}
                            onDrop={(e) => {
                              if (readOnly) return;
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
                              {!readOnly && (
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
                              )}
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FDF2F6] font-mono text-[10px] font-bold text-[#8B0E3E] ring-1 ring-[#8B0E3E]/20">
                                {idx + 1}
                              </span>
                            </div>
                            <div className="grid flex-1 grid-cols-1 gap-2 md:grid-cols-2">
                              <input
                                type="text"
                                readOnly={readOnly}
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
                                readOnly={readOnly}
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
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={() => removeConditionalRow(row.id)}
                                aria-label="Supprimer cette ligne"
                                className="self-end rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600 md:self-auto"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      }
                    )}
                  </div>
                )}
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
            {/* Synthèse docimologique */}
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-bold",
                  isImported || gridInTargetRange
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                )}
              >
                Total grille : {totalGridItems} éléments · {totalPoints} pts
                {!isImported ? " (cible STECOS : 12–20)" : ""}
              </span>
              <span className="rounded-full bg-[#EEF9FE] px-2.5 py-1 text-[11px] font-semibold text-[#0369A1]">
                {clinicalCount} aptitudes cliniques ({totalClinicalPoints} pts)
              </span>
              <span className="rounded-full bg-[#FDF2F6] px-2.5 py-1 text-[11px] font-semibold text-[#8B0E3E]">
                {commCount} communication
              </span>
              {grille.performance_globale.length > 0 && (
                <span className="rounded-full bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] ring-1 ring-[#E2E8F0]">
                  + Échelle Performance globale ({grille.performance_globale.length} niveaux)
                </span>
              )}
            </div>

            {/* 1. Aptitudes cliniques et techniques */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                    Aptitudes cliniques et techniques ({clinicalCount} items ·{" "}
                    {totalClinicalPoints} pts)
                  </h4>
                  <p className="text-[11px] text-[#64748B]">
                    Intitulé complet, barème exact et critères d&apos;acceptation
                    dans l&apos;ordre de la grille.
                  </p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={addClinicalItem}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#00A3E0]/35 bg-[#EEF9FE] px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-[#DCF3FD]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter un item
                  </button>
                )}
              </div>

              {grille.aptitudes_cliniques.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs italic text-[#64748B]">
                  Aucun item clinique renseigné.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {grille.aptitudes_cliniques.map((item, idx) => {
                    const isDraggingRow =
                      dragging?.section === "clinical" &&
                      dragging.index === idx;
                    const isOverRow =
                      dragOver?.section === "clinical" &&
                      dragOver.index === idx &&
                      dragging?.index !== idx;
                    const itemPoints =
                      typeof item.points === "number" &&
                      Number.isFinite(item.points)
                        ? item.points
                        : 1;

                    return (
                      <div
                        key={item.id}
                        draggable={
                          !readOnly &&
                          armedDrag?.section === "clinical" &&
                          armedDrag.index === idx
                        }
                        onDragStart={(e) => {
                          if (readOnly) return;
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(idx));
                          setDragging({ section: "clinical", index: idx });
                        }}
                        onDragOver={(e) => {
                          if (readOnly || dragging?.section !== "clinical")
                            return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOver?.index !== idx) {
                            setDragOver({ section: "clinical", index: idx });
                          }
                        }}
                        onDrop={(e) => {
                          if (readOnly) return;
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
                          {!readOnly && (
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
                          )}
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0B1E36] font-mono text-[10px] font-bold text-[#38BDF8]">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            readOnly={readOnly}
                            value={item.libelle}
                            onChange={(e) =>
                              updateClinicalItem(item.id, {
                                libelle: e.target.value,
                              })
                            }
                            placeholder="Verbe d'action + comportement clinique observable…"
                            className="min-w-0 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                          />
                          <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1">
                            <input
                              type="number"
                              readOnly={readOnly}
                              step="0.5"
                              min="0"
                              max="20"
                              aria-label={`Points pour l'item ${idx + 1}`}
                              value={itemPoints}
                              onChange={(e) =>
                                updateClinicalItem(item.id, {
                                  points:
                                    Number.parseFloat(e.target.value) || 0,
                                  bareme: undefined,
                                })
                              }
                              className="w-11 bg-transparent text-right font-mono text-[11px] font-bold text-emerald-800 focus:outline-none"
                            />
                            <span className="font-mono text-[10px] font-semibold text-emerald-700">
                              pt{itemPoints > 1 ? "s" : ""}
                            </span>
                          </div>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => removeClinicalItem(item.id)}
                              aria-label="Supprimer cet item clinique"
                              className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <input
                          type="text"
                          readOnly={readOnly}
                          value={item.criteres_acceptation}
                          onChange={(e) =>
                            updateClinicalItem(item.id, {
                              criteres_acceptation: e.target.value,
                            })
                          }
                          placeholder="Critères d'acceptation / attendus précis (vide si non précisé dans le sujet)…"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569] focus:border-[#00A3E0] focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Communication et attitudes */}
            <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-sm font-bold text-[#8B0E3E]">
                      Communication et attitudes ({commCount} éléments)
                    </h4>
                    {commMissingReport && (
                      <span
                        title={commMissingReport.missingDetails.join(" · ")}
                        className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-800 ring-1 ring-amber-200"
                      >
                        Incomplet : {commMissingReport.missingDetails[0]}
                      </span>
                    )}
                    {renderSuggestedPill("communication")}
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Éléments de communication et descripteurs (0 / 0,25 / 0,5 /
                    0,75 / 1).
                  </p>
                </div>
                {!readOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    {(commCount < 5 || Boolean(commMissingReport)) && (
                      <button
                        type="button"
                        disabled={completionLoadingTarget !== null}
                        onClick={() =>
                          setCompletionTrigger({
                            section: "communication",
                            allowEnrich: true,
                            nonce: Date.now(),
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-[#0284C7] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {completionLoadingTarget === "communication" ||
                        completionLoadingTarget === "all" ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Suggestion IA en cours…
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            Compléter / Enrichir avec l&apos;IA
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={addCommItem}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#8B0E3E]/30 bg-[#FDF2F6] px-3 py-1.5 text-xs font-semibold text-[#8B0E3E] hover:bg-[#FCE7F0]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter un élément
                    </button>
                  </div>
                )}
              </div>

              {grille.communication_attitudes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs italic text-[#64748B]">
                  Aucun critère de communication distinct dans ce sujet.
                </p>
              ) : (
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
                          !readOnly &&
                          armedDrag?.section === "comm" &&
                          armedDrag.index === idx
                        }
                        onDragStart={(e) => {
                          if (readOnly) return;
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(idx));
                          setDragging({ section: "comm", index: idx });
                        }}
                        onDragOver={(e) => {
                          if (readOnly || dragging?.section !== "comm") return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOver?.index !== idx) {
                            setDragOver({ section: "comm", index: idx });
                          }
                        }}
                        onDrop={(e) => {
                          if (readOnly) return;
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
                          {!readOnly && (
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
                          )}
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#8B0E3E] font-mono text-[10px] font-bold text-white">
                            C{idx + 1}
                          </span>
                          <input
                            type="text"
                            readOnly={readOnly}
                            value={item.libelle}
                            onChange={(e) =>
                              updateCommItem(item.id, {
                                libelle: e.target.value,
                              })
                            }
                            placeholder="Aptitude de communication…"
                            className="min-w-0 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
                          />
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => removeCommItem(item.id)}
                              aria-label="Supprimer cet élément de communication"
                              className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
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
                                readOnly={readOnly}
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
              )}
            </div>

            {/* 3. Échelle de Performance globale */}
            <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                      Échelle de Performance globale (0 à 4 — Hors calcul de note)
                    </h4>
                    {renderSuggestedPill("performance_globale")}
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Appréciation globale de l&apos;examinateur sur 5 niveaux.
                  </p>
                </div>
                {!readOnly && grille.performance_globale.length === 0 && (
                  <button
                    type="button"
                    onClick={initGlobalPerformanceScale}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:border-[#00A3E0] hover:text-[#0B1E36]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter l&apos;échelle 0–4
                  </button>
                )}
              </div>

              {grille.performance_globale.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs italic text-[#64748B]">
                  Non présente dans le document source.
                </p>
              ) : (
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
                        readOnly={readOnly}
                        value={lvl.descripteur}
                        onChange={(e) =>
                          updateGlobalDescriptor(lvl.score, e.target.value)
                        }
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-[11px] leading-snug text-[#334155] focus:border-[#00A3E0] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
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
              Références mobilisées (R2C / LiSA, HAS, Collèges)
            </label>
            <textarea
              id="stecos-french-references"
              readOnly={readOnly}
              rows={Math.max(
                2,
                Math.min(4, (station.references_francaises ?? []).length || 2)
              )}
              value={(station.references_francaises ?? []).join("\n")}
              onChange={(e) =>
                safeChange({
                  ...station,
                  references_francaises: e.target.value
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Une référence par ligne (vide si non mentionnée dans le sujet source)…"
              className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-[11px] leading-relaxed text-[#475569] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/15"
            />
          </div>
        </div>
      </div>
    </section>

    {/* =====================================================================
        VUE IMPRESSION / EXPORT PDF A4 PROPRE (uniquement visible à l'impression)
    ===================================================================== */}
    <article className="print-only hidden text-[#0B1E36]">
      <div className="border-b-2 border-[#0B1E36] pb-3">
        <p className="text-xs font-bold uppercase tracking-wider text-[#00A3E0]">
          UNIVEReSANTE VR · {selectedFolder} — Fiche Station ECOS
        </p>
        <h1 className="mt-1 text-2xl font-bold">{info.titre_station}</h1>
        <p className="mt-1 text-xs text-[#475569]">
          {info.sdd_code
            ? `${info.sdd_code}${info.sdd_intitule ? ` — ${info.sdd_intitule}` : ""} · `
            : ""}
          Spécialité : {info.specialite} · Durée : {durationMinutes} min ·
          Domaine : {info.domaine_principal}
          {info.domaine_secondaire ? ` / ${info.domaine_secondaire}` : ""}
        </p>
      </div>

      <section className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#0369A1]">
          1. Consignes Étudiant ({durationMinutes} minutes)
        </h2>
        {synopsis.etudiant.role && (
          <p className="mt-1.5 text-xs">
            <strong>Rôle :</strong> {synopsis.etudiant.role}
          </p>
        )}
        {synopsis.etudiant.lieu && (
          <p className="mt-1 text-xs">
            <strong>Lieu :</strong> {synopsis.etudiant.lieu}
          </p>
        )}
        {synopsis.etudiant.contexte_clinique && (
          <p className="mt-2 whitespace-pre-line text-xs leading-relaxed">
            <strong>Contexte :</strong> {synopsis.etudiant.contexte_clinique}
          </p>
        )}
        {synopsis.etudiant.consignes_vous_devez.length > 0 && (
          <div className="mt-2 text-xs">
            <strong>Vous devez :</strong>
            <ul className="mt-1 list-disc pl-5 space-y-0.5">
              {synopsis.etudiant.consignes_vous_devez.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        {synopsis.etudiant.consignes_vous_ne_devez_pas.length > 0 && (
          <div className="mt-2 text-xs">
            <strong>Vous ne devez pas :</strong>
            <ul className="mt-1 list-disc pl-5 space-y-0.5">
              {synopsis.etudiant.consignes_vous_ne_devez_pas.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#8B0E3E]">
          2. Participant Standardisé ({synopsis.participant_standardise.format})
        </h2>
        {synopsis.participant_standardise.installation && (
          <p className="mt-1.5 text-xs">
            <strong>Installation :</strong>{" "}
            {synopsis.participant_standardise.installation}
          </p>
        )}
        {synopsis.participant_standardise.histoire_clinique && (
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Histoire clinique :</strong>{" "}
            {synopsis.participant_standardise.histoire_clinique}
          </p>
        )}
        {synopsis.participant_standardise.attitude_etat_esprit && (
          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed">
            <strong>Attitude / État d&apos;esprit :</strong>{" "}
            {synopsis.participant_standardise.attitude_etat_esprit}
          </p>
        )}
        {synopsis.participant_standardise.phrase_demarrage && (
          <p className="mt-1.5 text-xs italic">
            <strong>Phrase de démarrage :</strong> «{" "}
            {synopsis.participant_standardise.phrase_demarrage} »
          </p>
        )}
        {synopsis.participant_standardise.tableau_conditionnel.length > 0 && (
          <table className="mt-2 w-full border-collapse border border-[#CBD5E1] text-left text-[11px]">
            <thead>
              <tr className="bg-[#F1F5F9]">
                <th className="border border-[#CBD5E1] p-1.5 w-8 text-center">
                  #
                </th>
                <th className="border border-[#CBD5E1] p-1.5 w-1/2">
                  Action / Question de l&apos;étudiant
                </th>
                <th className="border border-[#CBD5E1] p-1.5 w-1/2">
                  Réponse / Réaction du PS
                </th>
              </tr>
            </thead>
            <tbody>
              {synopsis.participant_standardise.tableau_conditionnel.map(
                (row, i) => (
                  <tr key={row.id || i}>
                    <td className="border border-[#CBD5E1] p-1.5 text-center font-bold">
                      {i + 1}
                    </td>
                    <td className="border border-[#CBD5E1] p-1.5">
                      {row.action_question_etudiant}
                    </td>
                    <td className="border border-[#CBD5E1] p-1.5">
                      {row.reaction_reponse_ps}
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        )}
      </section>

      <section className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1E36]">
          3. Grille d&apos;évaluation ({totalGridItems} items · {totalPoints}{" "}
          pts)
        </h2>
        <table className="mt-2 w-full border-collapse border border-[#CBD5E1] text-left text-[11px]">
          <thead>
            <tr className="bg-[#F1F5F9]">
              <th className="border border-[#CBD5E1] p-2">Item observable</th>
              <th className="border border-[#CBD5E1] p-2 w-16 text-center">
                Barème
              </th>
              <th className="border border-[#CBD5E1] p-2 w-16 text-center">
                Observé
              </th>
            </tr>
          </thead>
          <tbody>
            {grille.aptitudes_cliniques.map((item, idx) => {
              const pts =
                typeof item.points === "number" && Number.isFinite(item.points)
                  ? item.points
                  : 1;
              return (
                <tr key={item.id || idx}>
                  <td className="border border-[#CBD5E1] p-2">
                    <div className="font-semibold">
                      {idx + 1}. {item.libelle}
                    </div>
                    {item.criteres_acceptation && (
                      <div className="text-[10px] text-[#475569]">
                        {item.criteres_acceptation}
                      </div>
                    )}
                  </td>
                  <td className="border border-[#CBD5E1] p-2 text-center font-bold">
                    {pts} pt{pts > 1 ? "s" : ""}
                  </td>
                  <td className="border border-[#CBD5E1] p-2 text-center">
                    ☐ / ☐
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </article>
    </div>
  );
}
