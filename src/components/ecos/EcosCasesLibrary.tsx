"use client";

import React, { useMemo, useState } from "react";
import {
  ClipboardCheck,
  Clock,
  Eye,
  FileSearch,
  FilterX,
  Folder,
  FolderOpen,
  Glasses,
  Hash,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  ECOS_CASE_FOLDERS,
  ECOS_COMPETENCES,
  type EcosCase,
  type EcosCaseFolder,
  type EcosCompetence,
  type ScenarioAssignment,
} from "@/types/database";
import {
  computeGridTotalPoints,
  dbCaseToEcosDraft,
  ECOS_FOLDER_META,
  type StructuredEcosDraft,
} from "@/lib/ecos/types";
import {
  normalizeSearchText,
  type ProfileSummary,
} from "@/lib/vr-production/sdd-referentiel";
import { MEDICAL_SPECIALTIES } from "@/lib/vr-production/constants";
import {
  AssignmentBadges,
  resolveAssignmentLabel,
} from "@/components/assignments/AssignmentBadges";
import { cn, getInitials } from "@/lib/utils";

interface EcosCasesLibraryProps {
  cases: EcosCase[];
  loading: boolean;
  readOnly?: boolean;
  getCreatorName: (c: EcosCase) => string;
  onOpenCase: (draft: StructuredEcosDraft) => void;
  onDeleteCase: (c: EcosCase) => void;
  onMoveFolder?: (c: EcosCase, nextFolder: EcosCaseFolder) => Promise<void>;
  movingCaseId?: string | null;
  assignmentsByCaseId?: Record<string, ScenarioAssignment[]>;
  myAssignedCaseIds?: Set<string>;
  profilesById?: Record<string, ProfileSummary>;
  currentUserId?: string | null;
  canAssign?: boolean;
  onOpenAssign?: (c: EcosCase) => void;
}

const DIFFICULTY_BADGE: Record<
  EcosCase["difficulty"],
  { label: string; cls: string }
> = {
  debutant: {
    label: "Débutant",
    cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  },
  intermediaire: {
    label: "Intermédiaire",
    cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  },
  avance: {
    label: "Avancé",
    cls: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/25",
  },
};

export function EcosCasesLibrary({
  cases,
  loading,
  readOnly = false,
  getCreatorName,
  onOpenCase,
  onDeleteCase,
  onMoveFolder,
  movingCaseId = null,
  assignmentsByCaseId = {},
  myAssignedCaseIds,
  profilesById = {},
  currentUserId = null,
  canAssign = false,
  onOpenAssign,
}: EcosCasesLibraryProps) {
  const [activeFolder, setActiveFolder] = useState<"all" | EcosCaseFolder>(
    "all"
  );
  const [textQuery, setTextQuery] = useState("");
  const [sddFilter, setSddFilter] = useState("");
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [competenceFilter, setCompetenceFilter] = useState<
    "all" | EcosCompetence
  >("all");
  const [onlyMyAssigned, setOnlyMyAssigned] = useState(false);

  const parsedCases = useMemo(
    () =>
      cases.map((raw) => ({
        raw,
        draft: dbCaseToEcosDraft(raw),
      })),
    [cases]
  );

  const folderCounts = useMemo(() => {
    const counts: Record<EcosCaseFolder, number> = {
      "ECOS facultaire": 0,
      "ECOS TACFA": 0,
      "ECOS CCA": 0,
      "ECOS IA": 0,
    };
    parsedCases.forEach(({ draft }) => {
      counts[draft.folder] = (counts[draft.folder] ?? 0) + 1;
    });
    return counts;
  }, [parsedCases]);

  const availableSpecialties = useMemo(() => {
    const set = new Set<string>(MEDICAL_SPECIALTIES);
    parsedCases.forEach(({ draft }) => {
      if (draft.specialty) set.add(draft.specialty);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [parsedCases]);

  const filteredCases = useMemo(() => {
    const normText = normalizeSearchText(textQuery);
    const normSdd = normalizeSearchText(sddFilter);
    const sddDigits = sddFilter.replace(/\D/g, "");

    return parsedCases.filter(({ raw, draft }) => {
      if (activeFolder !== "all" && draft.folder !== activeFolder) {
        return false;
      }
      if (onlyMyAssigned && !myAssignedCaseIds?.has(raw.id)) {
        return false;
      }
      if (specialtyFilter !== "all" && draft.specialty !== specialtyFilter) {
        return false;
      }

      if (
        competenceFilter !== "all" &&
        !draft.competences.includes(competenceFilter)
      ) {
        return false;
      }

      if (normSdd) {
        const sddMatch =
          normalizeSearchText(draft.sdd_code).includes(normSdd) ||
          normalizeSearchText(draft.sdd_title).includes(normSdd) ||
          (sddDigits.length > 0 &&
            draft.sdd_number !== null &&
            String(draft.sdd_number).includes(sddDigits));
        if (!sddMatch) return false;
      }

      if (normText) {
        const assignedLabels = (assignmentsByCaseId[raw.id] ?? []).map(
          (a) => resolveAssignmentLabel(a, profilesById).label
        );
        const haystack = normalizeSearchText(
          [
            draft.title,
            draft.folder,
            draft.sdd_code,
            draft.sdd_title,
            draft.specialty,
            ...draft.competences,
            ...draft.tags,
            ...assignedLabels,
            draft.candidate_brief.context,
            draft.candidate_brief.mission,
            getCreatorName(raw),
          ].join(" ")
        );
        if (!haystack.includes(normText)) return false;
      }

      return true;
    });
  }, [
    parsedCases,
    activeFolder,
    onlyMyAssigned,
    myAssignedCaseIds,
    specialtyFilter,
    competenceFilter,
    sddFilter,
    textQuery,
    getCreatorName,
    assignmentsByCaseId,
    profilesById,
  ]);

  const hasFilters =
    Boolean(textQuery.trim()) ||
    Boolean(sddFilter.trim()) ||
    specialtyFilter !== "all" ||
    competenceFilter !== "all" ||
    onlyMyAssigned;

  const resetFilters = () => {
    setTextQuery("");
    setSddFilter("");
    setSpecialtyFilter("all");
    setCompetenceFilter("all");
    setOnlyMyAssigned(false);
  };

  return (
    <section className="no-print space-y-4">
      {/* En-tête + Barre de filtres */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-[#0B1E36]">
              Bibliothèque des cas ECOS enregistrés ({filteredCases.length}
              {filteredCases.length !== cases.length ? ` / ${cases.length}` : ""})
            </h3>
            <p className="text-xs text-[#64748B]">
              {readOnly
                ? "Consultez, filtrez et imprimez les stations ECOS enregistrées (mode lecture seule)."
                : "Consultez, filtrez, rééditez ou imprimez vos stations ECOS analysées."}
            </p>
          </div>

          {currentUserId && (
            <button
              type="button"
              onClick={() => setOnlyMyAssigned((prev) => !prev)}
              className={cn(
                "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                onlyMyAssigned
                  ? "bg-gradient-to-r from-[#00A3E0] to-[#0284C7] text-white shadow-sm"
                  : "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/35 hover:bg-[#DCF3FD]"
              )}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Mes scénarios attribués</span>
              <span
                className={cn(
                  "rounded-full px-1.5 text-[10px]",
                  onlyMyAssigned
                    ? "bg-white/25 text-white"
                    : "bg-white text-[#0369A1]"
                )}
              >
                {myAssignedCaseIds?.size ?? 0}
              </span>
            </button>
          )}
        </div>

        {/* Navigation par sous-dossiers ECOS (Tous + 4 sous-dossiers avec compteurs) */}
        <div
          role="tablist"
          aria-label="Sous-dossiers de classement ECOS"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeFolder === "all"}
            onClick={() => setActiveFolder("all")}
            className={cn(
              "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition",
              activeFolder === "all"
                ? "border-[#0B1E36] bg-[#0B1E36] text-white shadow-sm"
                : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#CBD5E1] hover:bg-white"
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <FolderOpen
                className={cn(
                  "h-4 w-4 shrink-0",
                  activeFolder === "all" ? "text-[#38BDF8]" : "text-[#64748B]"
                )}
              />
              <span className="truncate text-xs font-bold">Tous</span>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold",
                activeFolder === "all"
                  ? "bg-white/15 text-white"
                  : "bg-white text-[#0B1E36] ring-1 ring-[#E2E8F0]"
              )}
            >
              {cases.length}
            </span>
          </button>

          {ECOS_CASE_FOLDERS.map((folder) => {
            const meta = ECOS_FOLDER_META[folder];
            const isSelected = activeFolder === folder;
            const count = folderCounts[folder] ?? 0;
            const isAiFolder = folder === "ECOS IA";

            return (
              <button
                key={folder}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveFolder(folder)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition",
                  isSelected
                    ? meta.activeTabCls
                    : "border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#CBD5E1] hover:bg-white"
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {isAiFolder ? (
                    <Sparkles
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isSelected ? "text-violet-600" : "text-violet-500/80"
                      )}
                    />
                  ) : isSelected ? (
                    <FolderOpen className="h-4 w-4 shrink-0 text-[#00A3E0]" />
                  ) : (
                    <Folder className="h-4 w-4 shrink-0 text-[#64748B]" />
                  )}
                  <span className="truncate text-xs font-bold">{folder}</span>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold",
                    isSelected
                      ? meta.countBadgeCls
                      : "bg-white text-[#475569] ring-1 ring-[#E2E8F0]"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Recherche textuelle */}
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={textQuery}
              onChange={(e) => setTextQuery(e.target.value)}
              placeholder="Rechercher titre, mot-clé, consigne, créateur…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-10 pr-3 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          {/* Filtre SDD (numéro ou nom) */}
          <div className="relative md:col-span-3">
            <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={sddFilter}
              onChange={(e) => setSddFilter(e.target.value)}
              placeholder="SDD (n° ou intitulé, ex. 161, douleur…)"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          {/* Filtre Spécialité */}
          <div className="md:col-span-2">
            <select
              aria-label="Filtrer par spécialité"
              value={specialtyFilter}
              onChange={(e) => setSpecialtyFilter(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
            >
              <option value="all">Toutes spécialités</option>
              {availableSpecialties.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>
          </div>

          {/* Filtre Compétence */}
          <div className="flex gap-2 md:col-span-3">
            <select
              aria-label="Filtrer par compétence ECOS"
              value={competenceFilter}
              onChange={(e) =>
                setCompetenceFilter(e.target.value as "all" | EcosCompetence)
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
            >
              <option value="all">Toutes compétences</option>
              {ECOS_COMPETENCES.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="Réinitialiser les filtres"
                className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#475569] hover:bg-white hover:text-[#0B1E36]"
              >
                <FilterX className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Grille des cas ECOS */}
      {loading ? (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white py-14 text-center text-sm text-[#64748B] shadow-card">
          Chargement de la base ECOS depuis Supabase…
        </div>
      ) : filteredCases.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center shadow-card">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF9FE] text-[#00A3E0]">
            <FileSearch className="h-6 w-6" />
          </div>
          <h4 className="mt-3 font-display text-base font-bold text-[#0B1E36]">
            {cases.length === 0
              ? "Aucun cas ECOS encore enregistré"
              : activeFolder !== "all" && !hasFilters
              ? `Aucune station dans le dossier « ${activeFolder} »`
              : "Aucun cas ECOS ne correspond à vos filtres"}
          </h4>
          <p className="mt-1 max-w-md text-xs text-[#64748B]">
            {cases.length === 0
              ? readOnly
                ? "Aucune fiche ECOS n'a encore été publiée par un administrateur."
                : "Déposez un sujet PDF, Word ou PowerPoint dans la zone ci-dessus (ou cliquez sur « Exemple ECOS ») pour créer votre première fiche."
              : activeFolder !== "all" && !hasFilters
              ? "Sélectionnez un autre sous-dossier, affichez « Tous » ou importez / générez une nouvelle station dans ce dossier."
              : "Essayez d'élargir vos critères de recherche ou réinitialisez les filtres."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCases.map(({ raw, draft }) => {
            const diffBadge = DIFFICULTY_BADGE[draft.difficulty];
            const folderMeta = ECOS_FOLDER_META[draft.folder];
            const totalPts = computeGridTotalPoints(draft.examiner_grid);
            const creatorName = getCreatorName(raw);
            const isMoving = movingCaseId === raw.id;

            return (
              <article
                key={raw.id}
                onClick={() => onOpenCase(draft)}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card transition-all hover:border-[#00A3E0]/50 hover:shadow-soft"
              >
                <div>
                  {/* En-tête carte */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          folderMeta.badgeCls
                        )}
                      >
                        {draft.folder === "ECOS IA" ? (
                          <Sparkles className="h-2.5 w-2.5" />
                        ) : (
                          <Folder className="h-2.5 w-2.5" />
                        )}
                        {draft.folder}
                      </span>
                      {draft.sdd_code && (
                        <span className="rounded-md bg-[#EEF9FE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                          {draft.sdd_code}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${diffBadge.cls}`}
                      >
                        {diffBadge.label}
                      </span>
                      {draft.vr_compatible && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#0B1E36] px-2 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                          <Glasses className="h-3 w-3" />
                          VR
                        </span>
                      )}
                    </div>

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCase(raw);
                        }}
                        title="Supprimer ce cas ECOS"
                        className="rounded-lg p-1.5 text-[#94A3B8] opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Titre & SDD */}
                  <h4 className="mt-3 font-display text-sm font-bold leading-snug text-[#0B1E36] group-hover:text-[#00A3E0]">
                    {draft.title}
                  </h4>

                  {draft.sdd_title && (
                    <p className="mt-1 text-xs font-medium text-[#475569]">
                      SDD : {draft.sdd_title}
                    </p>
                  )}

                  {draft.candidate_brief.context && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#64748B]">
                      {draft.candidate_brief.context}
                    </p>
                  )}

                  {/* Compétences */}
                  <div className="mt-3 flex flex-wrap gap-1">
                    {draft.competences.slice(0, 3).map((comp) => (
                      <span
                        key={comp}
                        className="rounded-full border border-[#00A3E0]/25 bg-[#EEF9FE]/70 px-2 py-0.5 text-[10px] font-semibold text-[#0369A1]"
                      >
                        {comp}
                      </span>
                    ))}
                    {draft.competences.length > 3 && (
                      <span className="rounded-full bg-[#EEF9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#0369A1]">
                        +{draft.competences.length - 3}
                      </span>
                    )}
                  </div>

                  {/* Personnes attribuées + bouton Super-Admin "Attribuer…" */}
                  <div
                    className="mt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <AssignmentBadges
                      assignments={assignmentsByCaseId[raw.id] ?? []}
                      profilesById={profilesById}
                      currentUserId={currentUserId}
                      canAssign={canAssign}
                      onOpenAssign={
                        onOpenAssign ? () => onOpenAssign(raw) : undefined
                      }
                      maxVisible={3}
                      compact
                    />
                  </div>
                </div>

                {/* Pied de carte */}
                <div className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-3">
                  {!readOnly && onMoveFolder && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] px-2.5 py-1.5 ring-1 ring-[#E2E8F0]/80"
                    >
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                        <Folder className="h-3 w-3 text-[#00A3E0]" />
                        Dossier
                      </span>
                      <select
                        aria-label={`Déplacer « ${draft.title} » vers un dossier ECOS`}
                        value={draft.folder}
                        disabled={isMoving}
                        onChange={(e) =>
                          void onMoveFolder(
                            raw,
                            e.target.value as EcosCaseFolder
                          )
                        }
                        className="rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none disabled:opacity-60"
                      >
                        {ECOS_CASE_FOLDERS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    <span className="rounded-md bg-[#F8FAFC] px-2 py-0.5 font-medium text-[#334155] ring-1 ring-[#E2E8F0]">
                      {draft.specialty}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#00A3E0]" />
                        {draft.duration_minutes} min
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ClipboardCheck className="h-3 w-3 text-[#8B0E3E]" />
                        {totalPts}/20
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-[10px] font-bold text-white">
                        {getInitials(creatorName)}
                      </span>
                      <span className="truncate text-[11px] font-medium text-[#475569]">
                        {creatorName}
                      </span>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#00A3E0] group-hover:text-[#0284C7]">
                      <Eye className="h-3.5 w-3.5" />
                      Ouvrir
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
