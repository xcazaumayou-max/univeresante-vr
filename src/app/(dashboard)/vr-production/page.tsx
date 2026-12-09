"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CalendarCheck2,
  CheckCircle2,
  Download,
  FilterX,
  Glasses,
  Hash,
  Kanban,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  ECOS_COMPETENCES,
  getItemCompetences,
  getSddFamilyByNumber,
  isActiveVrScenario,
  normalizeEcosCompetence,
  normalizeEcosCompetencesList,
  normalizeVrStatus,
  SDD_FAMILIES,
  type EcosCase,
  type EcosCompetence,
  type EcosSdd,
  type SddFamily,
  type VrPriority,
  type VrStatus,
} from "@/types/database";
import {
  exportSddToCsv,
  formatValidationDateFr,
  FRENCH_MONTHS,
  getAcademicCampaignRange,
  getVrStageConfig,
  MEDICAL_SPECIALTIES,
  PRIORITY_BY_ID,
  SAMPLE_SDD_SCENARIOS,
  VR_PIPELINE_STAGES,
  VR_PRIORITIES,
  VR_STAGE_BY_ID,
  VR_TOTAL_STEPS,
} from "@/lib/vr-production/constants";
import {
  resolveCreatorName,
  type ProfileSummary,
} from "@/lib/vr-production/sdd-referentiel";
import {
  SddCatalogTable,
  type SortDirection,
  type SortField,
} from "@/components/vr-production/SddCatalogTable";
import { VrKanbanBoard } from "@/components/vr-production/VrKanbanBoard";
import { SddDetailDrawer } from "@/components/vr-production/SddDetailDrawer";
import {
  SddFormModal,
  type SddFormPayload,
} from "@/components/vr-production/SddFormModal";
import {
  ValidationDateModal,
  type ValidationDateModalTarget,
} from "@/components/vr-production/ValidationDateModal";
import { resolveAssignmentLabel } from "@/components/assignments/AssignmentBadges";
import {
  ScenarioAssignModal,
  type AssignModalTarget,
} from "@/components/assignments/ScenarioAssignModal";
import { useScenarioAssignments } from "@/lib/assignments/useScenarioAssignments";
import { cn } from "@/lib/utils";

type ViewMode = "table" | "kanban";

function translatePostgresError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("ecos_sdd_sdd_number_key") ||
    lower.includes("ecos_sdd_code_key")
  ) {
    return "Pour créer plusieurs scénarios VR sur une même SDD (avec des compétences différentes), exécutez la migration SQL `supabase/migrations/004_multi_competences_and_sdd_scenarios.sql` dans Supabase.";
  }
  if (lower.includes("ecos_sdd_vr_status_check")) {
    return "Pour enregistrer les nouveaux statuts du pipeline VR (« En cours de création », etc.), exécutez la migration SQL `supabase/migrations/018_merge_vr_stages.sql` dans Supabase.";
  }
  if (lower.includes("validation_date")) {
    return "Pour enregistrer la date de validation, exécutez la migration SQL `supabase/migrations/017_scenario_validation_date.sql` dans Supabase.";
  }
  if (lower.includes("row-level security")) {
    return "Action refusée par les règles RLS Supabase. Vérifiez que vous êtes bien connecté.";
  }
  return message;
}

function normalizeSddRow(raw: Record<string, unknown>): EcosSdd {
  const competenceValue =
    typeof raw.competence === "string"
      ? raw.competence
      : typeof raw.category === "string"
      ? raw.category
      : null;

  const base = raw as unknown as EcosSdd;
  const familleValue =
    typeof raw.famille === "string" &&
    (SDD_FAMILIES as readonly string[]).includes(raw.famille)
      ? (raw.famille as SddFamily)
      : getSddFamilyByNumber(base.sdd_number);

  const competencesList = normalizeEcosCompetencesList(
    raw.competences ?? base.metadata?.competences,
    competenceValue
  );

  // Regroupe par défaut en Étape 0 ("non_selectionne") toute fiche SDD sans créateur/utilisateur assigné,
  // et normalise les anciennes étapes 1/2/3 (`a_definir`, `scenarisation`, `en_production`) en `en_cours_de_creation`
  const rawStatus = typeof raw.vr_status === "string" ? raw.vr_status.trim().toLowerCase() : "";
  const hasNoCreator = !base.created_by && !base.created_by_name?.trim();
  const normalizedStatus: VrStatus =
    rawStatus === "non_selectionne" ||
    (rawStatus === "a_definir" &&
      hasNoCreator &&
      !isActiveVrScenario(base))
      ? "non_selectionne"
      : normalizeVrStatus(rawStatus);

  return {
    ...base,
    vr_status: normalizedStatus,
    famille: familleValue,
    competence:
      competencesList[0] ?? normalizeEcosCompetence(competenceValue),
    competences: competencesList,
  };
}

function buildPreviewSamples(): EcosSdd[] {
  const now = new Date().toISOString();
  return SAMPLE_SDD_SCENARIOS.map((seed, index) => {
    const isUnassigned = seed.vr_status === "non_selectionne";
    return {
      ...seed,
      vr_status: seed.vr_status,
      famille: getSddFamilyByNumber(seed.sdd_number),
      competences: [seed.competence],
      id: `preview-sdd-${index + 1}`,
      validation_date: seed.vr_status === "publie" ? "2026-12-01" : null,
      assigned_to: null,
      created_by: isUnassigned ? null : "preview-local-user",
      created_by_name: isUnassigned ? null : "Dr. Camille Laurent",
      metadata: {
        ...seed.metadata,
        competences: [seed.competence],
        is_vr_scenario: !isUnassigned,
      },
      created_at: now,
      updated_at: now,
    };
  });
}

export default function VrProductionPage() {
  const { user, profile, isAdmin, isSuperAdmin, supabaseConfigured, isPreviewMode } =
    useAuth();

  // Attributions de scénarios VR (utilisateurs inscrits + intervenants externes)
  const {
    assignmentsByScenarioId,
    myAssignedScenarioIds,
    assignRegisteredUser,
    assignExternalName,
    removeAssignment,
  } = useScenarioAssignments({
    scenarioType: "vr_sdd",
    supabaseConfigured,
    isPreviewMode,
    currentUserId: user?.id ?? null,
    canAssign: isSuperAdmin,
  });
  const [onlyMyAssigned, setOnlyMyAssigned] = useState(false);
  const [assignTarget, setAssignTarget] = useState<AssignModalTarget | null>(
    null
  );

  // Données principales
  const [items, setItems] = useState<EcosSdd[]>([]);
  const [ecosCases, setEcosCases] = useState<EcosCase[]>([]);
  const [profilesById, setProfilesById] = useState<
    Record<string, ProfileSummary>
  >({});
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "preview" | "error"
  >("connecting");
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Vue & Filtres
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [sddCodeFilter, setSddCodeFilter] = useState("");
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [familleFilter, setFamilleFilter] = useState<"all" | SddFamily>("all");
  const [competenceFilter, setCompetenceFilter] = useState<
    "all" | EcosCompetence
  >("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | VrPriority>("all");
  const [stageFilter, setStageFilter] = useState<"all" | VrStatus>("all");
  const [valDateFrom, setValDateFrom] = useState("");
  const [valDateTo, setValDateTo] = useState("");
  const [valMonthFilter, setValMonthFilter] = useState<string>("all");
  const [valYearFilter, setValYearFilter] = useState<string>("all");
  const [valCampaignFilter, setValCampaignFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("sdd_number");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Interactions (Drawer, Modal, Delete, Validation Date, Toast)
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EcosSdd | null>(null);
  const [validationModalTarget, setValidationModalTarget] =
    useState<ValidationDateModalTarget | null>(null);
  const [savingValidationDate, setSavingValidationDate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EcosSdd | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const fetchData = useCallback(async () => {
    setFetchError(null);

    if (isPreviewMode || !supabaseConfigured) {
      setItems((prev) => (prev.length > 0 ? prev : buildPreviewSamples()));
      setEcosCases([]);
      setRealtimeStatus("preview");
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const [sddResult, casesResult, profilesResult] = await Promise.all([
        supabase
          .from("ecos_sdd")
          .select("*")
          .neq("vr_status", "archive")
          .order("sdd_number", { ascending: true }),
        supabase
          .from("ecos_cases")
          .select(
            "id, title, sdd_id, sdd_codes, specialty, domain, difficulty, duration_minutes, status, vr_compatible, tags, examiner_grid, ai_analysis, created_by, created_at, updated_at, source_filename, source_storage_path, raw_content, student_instructions, patient_script"
          )
          .order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name, email"),
      ]);

      if (sddResult.error) {
        setFetchError(
          `Erreur lors du chargement des SDD : ${sddResult.error.message}`
        );
      } else {
        const rows = ((sddResult.data as Record<string, unknown>[]) ?? []).map(
          normalizeSddRow
        );
        setItems(rows);
      }

      if (!casesResult.error && casesResult.data) {
        setEcosCases(casesResult.data as EcosCase[]);
      }

      if (!profilesResult.error && profilesResult.data) {
        const map: Record<string, ProfileSummary> = {};
        (profilesResult.data as ProfileSummary[]).forEach((p) => {
          map[p.id] = p;
        });
        setProfilesById(map);
      }
    } finally {
      setLoading(false);
    }
  }, [isPreviewMode, supabaseConfigured]);

  // Chargement initial + abonnement Supabase Realtime
  useEffect(() => {
    void fetchData();

    if (isPreviewMode || !supabaseConfigured) return;

    const supabase = createClient();
    if (!supabase) return;

    setRealtimeStatus("connecting");

    const channel = supabase
      .channel("univeresante-vr-sdd-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ecos_sdd" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const rawNew = payload.new as Record<string, unknown>;
            if (rawNew.vr_status === "archive") return;
            const inserted = normalizeSddRow(rawNew);
            setItems((prev) => {
              if (prev.some((row) => row.id === inserted.id)) {
                return prev.map((row) =>
                  row.id === inserted.id ? inserted : row
                );
              }
              return [...prev, inserted].sort(
                (a, b) => a.sdd_number - b.sdd_number
              );
            });
          } else if (payload.eventType === "UPDATE") {
            const rawNew = payload.new as Record<string, unknown>;
            const updated = normalizeSddRow(rawNew);
            setItems((prev) => {
              if (rawNew.vr_status === "archive") {
                return prev.filter((row) => row.id !== updated.id);
              }
              const exists = prev.some((row) => row.id === updated.id);
              const next = exists
                ? prev.map((row) => (row.id === updated.id ? updated : row))
                : [...prev, updated];
              return next.sort((a, b) => a.sdd_number - b.sdd_number);
            });
          } else if (payload.eventType === "DELETE") {
            const oldRecord = payload.old as { id?: string };
            if (oldRecord?.id) {
              setItems((prev) => prev.filter((row) => row.id !== oldRecord.id));
              setSelectedId((prev) => (prev === oldRecord.id ? null : prev));
            }
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ecos_cases" },
        () => {
          void fetchData();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("error");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchData, isPreviewMode, supabaseConfigured]);

  // Spécialités disponibles (existantes + référentiel médical)
  const availableSpecialties = useMemo(() => {
    const set = new Set<string>(MEDICAL_SPECIALTIES);
    items.forEach((item) => {
      (item.specialties ?? []).forEach((s) => set.add(s));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [items]);

  // Association SDD <-> Cas ECOS
  const linkedCasesBySddId = useMemo(() => {
    const map: Record<string, EcosCase[]> = {};
    for (const sdd of items) {
      const codeUpper = sdd.code.toUpperCase();
      map[sdd.id] = ecosCases.filter(
        (c) =>
          c.sdd_id === sdd.id ||
          (c.sdd_codes ?? []).some((code) => code.toUpperCase() === codeUpper)
      );
    }
    return map;
  }, [items, ecosCases]);

  const linkedEcosCountBySdd = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [id, list] of Object.entries(linkedCasesBySddId)) {
      counts[id] = list.length;
    }
    return counts;
  }, [linkedCasesBySddId]);

  const currentCreatorName = useMemo(() => {
    const full = profile?.full_name?.trim();
    if (full) return full;
    if (profile?.email?.trim()) return profile.email.trim();
    if (user?.email?.trim()) return user.email.trim();
    return "Utilisateur connecté";
  }, [profile, user]);

  const getCreatorName = useCallback(
    (item: EcosSdd) => resolveCreatorName(item, profilesById),
    [profilesById]
  );

  // Années et campagnes disponibles pour le filtre des scénarios validés
  const { validationYearOptions, validationCampaignOptions } = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const yearSet = new Set<number>([
      currentYear - 1,
      currentYear,
      currentYear + 1,
    ]);
    const campaignSet = new Set<string>([
      `${currentYear - 1}-${currentYear}`,
      `${currentYear}-${currentYear + 1}`,
      `${currentYear + 1}-${currentYear + 2}`,
    ]);

    items.forEach((item) => {
      if (!item.validation_date) return;
      const yearNum = Number.parseInt(item.validation_date.slice(0, 4), 10);
      const monthNum = Number.parseInt(item.validation_date.slice(5, 7), 10);
      if (Number.isFinite(yearNum)) {
        yearSet.add(yearNum);
        if (Number.isFinite(monthNum)) {
          const startYear = monthNum >= 9 ? yearNum : yearNum - 1;
          campaignSet.add(`${startYear}-${startYear + 1}`);
        }
      }
    });

    return {
      validationYearOptions: Array.from(yearSet)
        .sort((a, b) => b - a)
        .map(String),
      validationCampaignOptions: Array.from(campaignSet).sort((a, b) =>
        b.localeCompare(a)
      ),
    };
  }, [items]);

  const hasActiveValidationDateFilters =
    Boolean(valDateFrom) ||
    Boolean(valDateTo) ||
    valMonthFilter !== "all" ||
    valYearFilter !== "all" ||
    valCampaignFilter !== "all";

  const resetValidationDateFilters = useCallback(() => {
    setValDateFrom("");
    setValDateTo("");
    setValMonthFilter("all");
    setValYearFilter("all");
    setValCampaignFilter("all");
  }, []);

  const handleSelectStageFilter = useCallback(
    (nextStage: "all" | VrStatus) => {
      setStageFilter(nextStage);
      if (nextStage === "publie") {
        setSortField("validation_date");
        setSortDirection("desc");
      } else {
        setSortField((prev) => (prev === "validation_date" ? "sdd_number" : prev));
        setSortDirection((prev) =>
          sortField === "validation_date" ? "asc" : prev
        );
      }
    },
    [sortField]
  );

  // Filtrage et tri
  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const codeQuery = sddCodeFilter.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (onlyMyAssigned && !myAssignedScenarioIds.has(item.id)) return false;
      if (stageFilter !== "all" && item.vr_status !== stageFilter) return false;
      if (stageFilter === "publie") {
        const vDate = item.validation_date?.slice(0, 10) ?? "";
        if (valDateFrom && (!vDate || vDate < valDateFrom)) return false;
        if (valDateTo && (!vDate || vDate > valDateTo)) return false;
        if (
          valMonthFilter !== "all" &&
          (!vDate || vDate.slice(5, 7) !== valMonthFilter)
        ) {
          return false;
        }
        if (
          valYearFilter !== "all" &&
          (!vDate || vDate.slice(0, 4) !== valYearFilter)
        ) {
          return false;
        }
      }
      if (priorityFilter !== "all" && item.vr_priority !== priorityFilter)
        return false;
      if (
        specialtyFilter !== "all" &&
        !(item.specialties ?? []).includes(specialtyFilter)
      ) {
        return false;
      }
      if (
        familleFilter !== "all" &&
        (item.famille ?? getSddFamilyByNumber(item.sdd_number)) !== familleFilter
      ) {
        return false;
      }
      if (
        competenceFilter !== "all" &&
        !getItemCompetences(item).includes(competenceFilter)
      ) {
        return false;
      }

      if (codeQuery) {
        const matchCode =
          item.code.toLowerCase().includes(codeQuery) ||
          String(item.sdd_number).includes(codeQuery);
        if (!matchCode) return false;
      }

      if (query) {
        const meta = item.metadata ?? {};
        const assignedLabels = (assignmentsByScenarioId[item.id] ?? []).map(
          (a) => resolveAssignmentLabel(a, profilesById).label
        );
        const haystack = [
          item.code,
          String(item.sdd_number),
          item.title,
          item.famille ?? "",
          ...getItemCompetences(item),
          getCreatorName(item),
          ...assignedLabels,
          item.vr_environment ?? "",
          item.vr_scenario_summary ?? "",
          meta.pedagogical_objective ?? "",
          meta.prerequisites ?? "",
          ...(item.specialties ?? []),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "sdd_number") {
        cmp = a.sdd_number - b.sdd_number;
      } else if (sortField === "title") {
        cmp = a.title.localeCompare(b.title, "fr");
      } else if (sortField === "vr_priority") {
        cmp =
          PRIORITY_BY_ID[a.vr_priority].weight -
          PRIORITY_BY_ID[b.vr_priority].weight;
      } else if (sortField === "vr_status") {
        cmp =
          getVrStageConfig(a.vr_status).step -
          getVrStageConfig(b.vr_status).step;
      } else if (sortField === "validation_date") {
        const aDate = a.validation_date?.slice(0, 10) ?? "";
        const bDate = b.validation_date?.slice(0, 10) ?? "";
        // Place toujours les scénarios sans date renseignée en fin de liste
        if (!aDate && !bDate) return a.sdd_number - b.sdd_number;
        if (!aDate) return 1;
        if (!bDate) return -1;
        cmp = aDate.localeCompare(bDate);
        if (cmp === 0) return a.sdd_number - b.sdd_number;
      } else if (sortField === "creator") {
        cmp = getCreatorName(a).localeCompare(getCreatorName(b), "fr");
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [
    items,
    stageFilter,
    valDateFrom,
    valDateTo,
    valMonthFilter,
    valYearFilter,
    priorityFilter,
    specialtyFilter,
    familleFilter,
    competenceFilter,
    sddCodeFilter,
    searchQuery,
    sortField,
    sortDirection,
    getCreatorName,
    onlyMyAssigned,
    myAssignedScenarioIds,
    assignmentsByScenarioId,
    profilesById,
  ]);

  // KPI globaux
  const kpis = useMemo(() => {
    const total = items.length;
    const unassigned = items.filter(
      (i) => i.vr_status === "non_selectionne"
    ).length;
    const activeItems = items.filter((i) => i.vr_status !== "non_selectionne");
    const inCreation = items.filter(
      (i) => i.vr_status === "en_cours_de_creation"
    ).length;
    const inTesting = items.filter(
      (i) => i.vr_status === "recette_clinique"
    ).length;
    const deployed = items.filter((i) => i.vr_status === "publie").length;
    const avgProgress =
      activeItems.length === 0
        ? 0
        : Math.round(
            (activeItems.reduce(
              (acc, cur) => acc + getVrStageConfig(cur.vr_status).step,
              0
            ) /
              (activeItems.length * VR_TOTAL_STEPS)) *
              100
          );

    const countByStage: Record<string, number> = {};
    VR_PIPELINE_STAGES.forEach((st) => {
      countByStage[st.id] = items.filter((i) => i.vr_status === st.id).length;
    });

    return {
      total,
      unassigned,
      activeCount: activeItems.length,
      inCreation,
      inTesting,
      deployed,
      avgProgress,
      countByStage,
    };
  }, [items]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(sddCodeFilter.trim()) ||
    specialtyFilter !== "all" ||
    familleFilter !== "all" ||
    competenceFilter !== "all" ||
    priorityFilter !== "all" ||
    stageFilter !== "all" ||
    hasActiveValidationDateFilters ||
    onlyMyAssigned;

  const resetFilters = () => {
    setSearchQuery("");
    setSddCodeFilter("");
    setSpecialtyFilter("all");
    setFamilleFilter("all");
    setCompetenceFilter("all");
    setPriorityFilter("all");
    setStageFilter("all");
    resetValidationDateFilters();
    setOnlyMyAssigned(false);
    if (sortField === "validation_date") {
      setSortField("sdd_number");
      setSortDirection("asc");
    }
  };

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(
        field === "vr_priority" || field === "validation_date" ? "desc" : "asc"
      );
    }
  };

  // Création / Modification Supabase (multi-compétences + multi-scénarios sans doublon de compétence par SDD)
  const handleSaveScenario = async (
    payload: SddFormPayload,
    editingId?: string
  ): Promise<string | null> => {
    if (!isAdmin) {
      return "Action réservée aux administrateurs (Mode Consultation actif).";
    }
    // Double garde-fou anti-doublon côté page avant écriture
    const otherActiveScenarios = items.filter(
      (row) =>
        row.sdd_number === payload.sdd_number &&
        isActiveVrScenario(row) &&
        row.id !== editingId
    );
    const takenCompetences = new Set<EcosCompetence>();
    otherActiveScenarios.forEach((sc) => {
      getItemCompetences(sc).forEach((c) => takenCompetences.add(c));
    });
    const duplicateComps = payload.competences.filter((c) =>
      takenCompetences.has(c)
    );
    if (duplicateComps.length > 0) {
      return `Impossible de valider : compétence(s) déjà couverte(s) sur ${payload.code} (${duplicateComps.join(
        ", "
      )}).`;
    }

    // Une fiche issue uniquement du seed 356 SDD (non encore transformée en scénario VR) est réutilisée pour le 1er scénario de cette SDD
    const untouchedSeedRow = !editingId
      ? items.find(
          (row) =>
            row.sdd_number === payload.sdd_number && !isActiveVrScenario(row)
        )
      : undefined;

    const targetUpdateId = editingId ?? untouchedSeedRow?.id;

    if (isPreviewMode || !supabaseConfigured) {
      const now = new Date().toISOString();
      if (targetUpdateId) {
        setItems((prev) =>
          prev
            .map((row) =>
              row.id === targetUpdateId
                ? {
                    ...row,
                    ...payload,
                    created_by: row.created_by ?? "preview-local-user",
                    created_by_name: row.created_by_name ?? currentCreatorName,
                    updated_at: now,
                  }
                : row
            )
            .sort((a, b) => a.sdd_number - b.sdd_number)
        );
        showToast(
          "success",
          `Scénario ${payload.code} mis à jour (aperçu local).`
        );
      } else {
        const created: EcosSdd = {
          ...payload,
          id: `preview-sdd-${Date.now()}`,
          assigned_to: null,
          created_by: "preview-local-user",
          created_by_name: currentCreatorName,
          created_at: now,
          updated_at: now,
        };
        setItems((prev) =>
          [...prev, created].sort((a, b) => a.sdd_number - b.sdd_number)
        );
        showToast("success", `Scénario ${payload.code} ajouté (aperçu local).`);
      }
      return null;
    }

    const supabase = createClient();
    if (!supabase) return "Client Supabase indisponible.";

    const sanitizeMissingColumns = (
      source: Record<string, unknown>,
      errMessage: string
    ) => {
      const msg = errMessage.toLowerCase();
      const next = { ...source };
      let changed = false;
      if (msg.includes("competences")) {
        delete next.competences;
        changed = true;
      }
      if (msg.includes("famille")) {
        delete next.famille;
        changed = true;
      }
      if (msg.includes("created_by_name")) {
        delete next.created_by_name;
        changed = true;
      }
      if (msg.includes("validation_date")) {
        delete next.validation_date;
        changed = true;
      }
      if (
        msg.includes("column \"competence\"") ||
        (msg.includes("competence") && !msg.includes("competences"))
      ) {
        next.category = payload.competence;
        delete next.competence;
        changed = true;
      }
      return { next, changed };
    };

    if (targetUpdateId) {
      let updatePayload: Record<string, unknown> = { ...payload };
      if (untouchedSeedRow && !untouchedSeedRow.created_by) {
        updatePayload.created_by = user?.id ?? null;
        updatePayload.created_by_name = currentCreatorName;
      }

      let updateRes = await supabase
        .from("ecos_sdd")
        .update(updatePayload)
        .eq("id", targetUpdateId)
        .select("*")
        .single();

      for (let attempt = 0; attempt < 3 && updateRes.error; attempt++) {
        const { next, changed } = sanitizeMissingColumns(
          updatePayload,
          updateRes.error.message
        );
        if (!changed) break;
        updatePayload = next;
        updateRes = await supabase
          .from("ecos_sdd")
          .update(updatePayload)
          .eq("id", targetUpdateId)
          .select("*")
          .single();
      }

      if (updateRes.error) {
        return translatePostgresError(updateRes.error.message);
      }

      if (updateRes.data) {
        const updated = normalizeSddRow(
          updateRes.data as Record<string, unknown>
        );
        setItems((prev) =>
          prev
            .map((row) => (row.id === updated.id ? updated : row))
            .sort((a, b) => a.sdd_number - b.sdd_number)
        );
      }
      showToast(
        "success",
        untouchedSeedRow
          ? `Scénario VR enregistré sur la fiche ${payload.code} du référentiel.`
          : `Scénario ${payload.code} synchronisé avec Supabase.`
      );
      return null;
    }

    let insertRow: Record<string, unknown> = {
      ...payload,
      created_by: user?.id ?? null,
      created_by_name: currentCreatorName,
    };

    let insertRes = await supabase
      .from("ecos_sdd")
      .insert(insertRow)
      .select("*")
      .single();

    for (let attempt = 0; attempt < 3 && insertRes.error; attempt++) {
      const { next, changed } = sanitizeMissingColumns(
        insertRow,
        insertRes.error.message
      );
      if (!changed) break;
      insertRow = next;
      insertRes = await supabase
        .from("ecos_sdd")
        .insert(insertRow)
        .select("*")
        .single();
    }

    if (insertRes.error) {
      return translatePostgresError(insertRes.error.message);
    }

    if (insertRes.data) {
      const created = normalizeSddRow(
        insertRes.data as Record<string, unknown>
      );
      setItems((prev) => {
        if (prev.some((row) => row.id === created.id)) return prev;
        return [...prev, created].sort((a, b) => a.sdd_number - b.sdd_number);
      });
    }
    showToast("success", `Nouveau scénario VR créé pour ${payload.code}.`);
    return null;
  };

  // Changement d'étape rapide (Tableau, Kanban Drag&Drop, Bouton "Prendre en charge" ou Drawer)
  const handleChangeStage = async (
    item: EcosSdd,
    nextStatus: VrStatus,
    overrideValidationDate?: string | null
  ) => {
    if (!isAdmin || item.vr_status === nextStatus) return;

    // Lors du passage au statut « Validé / Casque », ouvre le sélecteur de date (pré-rempli à aujourd'hui)
    if (nextStatus === "publie" && overrideValidationDate === undefined) {
      setValidationModalTarget({ item, mode: "transition" });
      return;
    }

    const previousSnapshot = {
      vr_status: item.vr_status,
      validation_date: item.validation_date ?? null,
      created_by: item.created_by,
      created_by_name: item.created_by_name,
      metadata: item.metadata,
    };

    const isClaimingFromUnassigned =
      nextStatus !== "non_selectionne" &&
      (item.vr_status === "non_selectionne" ||
        (!item.created_by && !item.created_by_name?.trim()));

    const isReturningToUnassigned = nextStatus === "non_selectionne";
    const isLeavingValidated =
      item.vr_status === "publie" && nextStatus !== "publie";

    const nextValidationDate =
      nextStatus === "publie"
        ? overrideValidationDate ?? null
        : isLeavingValidated
        ? null
        : item.validation_date ?? null;

    const nextCreatedBy = isReturningToUnassigned
      ? null
      : isClaimingFromUnassigned
      ? user?.id ?? (isPreviewMode ? "preview-local-user" : null)
      : item.created_by;

    const nextCreatedByName = isReturningToUnassigned
      ? null
      : isClaimingFromUnassigned
      ? currentCreatorName
      : item.created_by_name;

    const nextMetadata = {
      ...(item.metadata ?? {}),
      is_vr_scenario: !isReturningToUnassigned,
    };

    setUpdatingId(item.id);

    // Mise à jour optimiste immédiate
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? {
              ...row,
              vr_status: nextStatus,
              validation_date: nextValidationDate,
              created_by: nextCreatedBy,
              created_by_name: nextCreatedByName,
              metadata: nextMetadata,
            }
          : row
      )
    );

    if (isPreviewMode || !supabaseConfigured) {
      setUpdatingId(null);
      showToast(
        "success",
        nextStatus === "publie" && nextValidationDate
          ? `${item.code} validé le ${formatValidationDateFr(nextValidationDate)}.`
          : isClaimingFromUnassigned
          ? `${item.code} attribué à ${currentCreatorName} → « ${VR_STAGE_BY_ID[nextStatus].label} ».`
          : `${item.code} déplacé vers « ${VR_STAGE_BY_ID[nextStatus].label} ».`
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setUpdatingId(null);
      return;
    }

    const updateFields: Record<string, unknown> = {
      vr_status: nextStatus,
      metadata: nextMetadata,
    };

    if (nextStatus === "publie" || isLeavingValidated) {
      updateFields.validation_date = nextValidationDate;
    }

    if (isClaimingFromUnassigned || isReturningToUnassigned) {
      updateFields.created_by = nextCreatedBy;
      updateFields.created_by_name = nextCreatedByName;
    }

    let updateRes = await supabase
      .from("ecos_sdd")
      .update(updateFields)
      .eq("id", item.id);

    let missingValidationDateColumn = false;

    // Repli gracieux si `created_by_name` ou `validation_date` n'a pas encore été ajouté en base
    for (let attempt = 0; attempt < 2 && updateRes.error; attempt++) {
      const errMsg = updateRes.error.message.toLowerCase();
      const fallbackFields = { ...updateFields };
      let removed = false;
      if (errMsg.includes("created_by_name") && "created_by_name" in fallbackFields) {
        delete fallbackFields.created_by_name;
        removed = true;
      }
      if (errMsg.includes("validation_date") && "validation_date" in fallbackFields) {
        delete fallbackFields.validation_date;
        missingValidationDateColumn = true;
        removed = true;
      }
      if (!removed) break;
      Object.keys(updateFields).forEach((k) => {
        if (!(k in fallbackFields)) delete updateFields[k];
      });
      updateRes = await supabase
        .from("ecos_sdd")
        .update(fallbackFields)
        .eq("id", item.id);
    }

    setUpdatingId(null);

    if (updateRes.error) {
      // Rollback optimiste
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, ...previousSnapshot } : row
        )
      );
      showToast("error", translatePostgresError(updateRes.error.message));
      return;
    }

    if (missingValidationDateColumn && nextStatus === "publie") {
      showToast(
        "error",
        "Statut mis à jour, mais exécutez la migration SQL 017_scenario_validation_date.sql dans Supabase pour sauvegarder la date de validation."
      );
      return;
    }

    showToast(
      "success",
      nextStatus === "publie" && nextValidationDate
        ? `${item.code} validé le ${formatValidationDateFr(nextValidationDate)}`
        : isClaimingFromUnassigned
        ? `${item.code} pris en charge par ${currentCreatorName} → ${VR_STAGE_BY_ID[nextStatus].label}`
        : `${item.code} → ${VR_STAGE_BY_ID[nextStatus].label}`
    );
  };

  // Modification directe de la date de validation sur un scénario déjà validé (sans changer le statut)
  const handleUpdateValidationDate = async (
    item: EcosSdd,
    nextValidationDate: string | null
  ) => {
    if (!isAdmin) return;
    const previousDate = item.validation_date ?? null;

    setUpdatingId(item.id);
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? { ...row, validation_date: nextValidationDate }
          : row
      )
    );

    if (isPreviewMode || !supabaseConfigured) {
      setUpdatingId(null);
      showToast(
        "success",
        nextValidationDate
          ? `${item.code} : date de validation mise à jour (${formatValidationDateFr(nextValidationDate)}).`
          : `${item.code} : date de validation effacée.`
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setUpdatingId(null);
      return;
    }

    const { error } = await supabase
      .from("ecos_sdd")
      .update({ validation_date: nextValidationDate })
      .eq("id", item.id);

    setUpdatingId(null);

    if (error) {
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, validation_date: previousDate } : row
        )
      );
      showToast("error", translatePostgresError(error.message));
      return;
    }

    showToast(
      "success",
      nextValidationDate
        ? `${item.code} : Validé le ${formatValidationDateFr(nextValidationDate)}`
        : `${item.code} : date de validation réinitialisée.`
    );
  };

  const handleConfirmValidationDateModal = async (
    item: EcosSdd,
    nextValidationDate: string | null
  ) => {
    if (!validationModalTarget) return;
    const currentMode = validationModalTarget.mode;
    setSavingValidationDate(true);
    try {
      if (currentMode === "transition") {
        await handleChangeStage(item, "publie", nextValidationDate);
      } else {
        await handleUpdateValidationDate(item, nextValidationDate);
      }
      setValidationModalTarget(null);
    } finally {
      setSavingValidationDate(false);
    }
  };

  const handleClaimScenario = (item: EcosSdd) => {
    void handleChangeStage(item, "en_cours_de_creation");
  };

  // Suppression
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);

    if (isPreviewMode || !supabaseConfigured) {
      setItems((prev) => prev.filter((row) => row.id !== target.id));
      if (selectedId === target.id) setSelectedId(null);
      setDeleteTarget(null);
      setDeleting(false);
      showToast("success", `Scénario ${target.code} supprimé (aperçu local).`);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setDeleting(false);
      return;
    }

    const { error } = await supabase
      .from("ecos_sdd")
      .delete()
      .eq("id", target.id);

    setDeleting(false);

    if (error) {
      showToast("error", translatePostgresError(error.message));
      return;
    }

    setItems((prev) => prev.filter((row) => row.id !== target.id));
    if (selectedId === target.id) setSelectedId(null);
    setDeleteTarget(null);
    showToast("success", `Scénario ${target.code} supprimé de Supabase.`);
  };

  // Import d'un jeu d'exemples SDD R2C
  const handleImportSamples = async () => {
    setSeeding(true);

    if (isPreviewMode || !supabaseConfigured) {
      setItems(buildPreviewSamples());
      setSeeding(false);
      showToast("success", "6 scénarios SDD exemples chargés en mode aperçu.");
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setSeeding(false);
      return;
    }

    const rowsToInsert = SAMPLE_SDD_SCENARIOS.map((seed) => ({
      ...seed,
      created_by: user?.id ?? null,
      created_by_name: currentCreatorName,
    }));

    let upsertRes = await supabase
      .from("ecos_sdd")
      .upsert(rowsToInsert, { onConflict: "sdd_number" })
      .select("*");

    if (upsertRes.error) {
      const msg = upsertRes.error.message.toLowerCase();
      if (msg.includes("created_by_name") || msg.includes("competence")) {
        const fallbackRows = SAMPLE_SDD_SCENARIOS.map((seed) => {
          const row: Record<string, unknown> = {
            ...seed,
            created_by: user?.id ?? null,
            created_by_name: currentCreatorName,
          };
          if (msg.includes("created_by_name")) {
            delete row.created_by_name;
          }
          if (msg.includes("competence")) {
            row.category = seed.competence;
            delete row.competence;
          }
          return row;
        });
        upsertRes = await supabase
          .from("ecos_sdd")
          .upsert(fallbackRows, { onConflict: "sdd_number" })
          .select("*");
      }
    }

    setSeeding(false);

    if (upsertRes.error) {
      showToast("error", translatePostgresError(upsertRes.error.message));
      return;
    }

    if (upsertRes.data) {
      const inserted = (upsertRes.data as Record<string, unknown>[]).map(
        normalizeSddRow
      );
      setItems((prev) => {
        const byId = new Map(prev.map((row) => [row.id, row]));
        inserted.forEach((row) => byId.set(row.id, row));
        return Array.from(byId.values()).sort(
          (a, b) => a.sdd_number - b.sdd_number
        );
      });
    }
    showToast(
      "success",
      "6 Situations de Départ R2C importées dans votre base Supabase."
    );
  };

  const handleExportCsv = () => {
    if (filteredItems.length === 0) {
      showToast("error", "Aucune ligne à exporter avec les filtres actuels.");
      return;
    }
    exportSddToCsv(filteredItems, { getCreatorName });
    showToast(
      "success",
      `Export CSV généré (${filteredItems.length} scénario${
        filteredItems.length > 1 ? "s" : ""
      }).`
    );
  };

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId]
  );

  return (
    <div className="space-y-6">
      {/* Notification Toast */}
      {toast && (
        <div
          role={toast.type === "success" ? "status" : "alert"}
          className={cn(
            "fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-soft backdrop-blur-md",
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50/95 text-emerald-800"
              : "border-red-200 bg-red-50/95 text-red-700"
          )}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Bandeau d'en-tête & Actions principales */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-soft lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8B0E3E]/20 bg-[#FDF2F6] px-3 py-0.5 text-[11px] font-semibold text-[#8B0E3E]">
              <Glasses className="h-3.5 w-3.5" />
              Référentiel SDD ECOS · R2C
            </span>

            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                realtimeStatus === "connected"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : realtimeStatus === "preview"
                  ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                  : "bg-slate-100 text-slate-600 ring-1 ring-slate-200"
              )}
            >
              <Radio
                className={cn(
                  "h-3 w-3",
                  realtimeStatus === "connected" && "animate-pulse text-emerald-500"
                )}
              />
              {realtimeStatus === "connected" && "Temps réel Supabase actif"}
              {realtimeStatus === "connecting" && "Connexion temps réel…"}
              {realtimeStatus === "preview" && "Mode aperçu local"}
              {realtimeStatus === "error" && "Synchro manuelle active"}
            </span>
          </div>

          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0B1E36]">
            Catalogue des Situations de Départ &amp; Pipeline VR
          </h2>
          <p className="text-xs sm:text-sm text-[#64748B]">
            Pilotez la transformation de vos SDD ECOS en scénarios immersifs, du
            cahier des charges jusqu&apos;au déploiement sur casque.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchData()}
            title="Actualiser depuis Supabase"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#475569] transition hover:border-[#00A3E0]/40 hover:bg-white hover:text-[#0B1E36]"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span className="hidden sm:inline">Actualiser</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#00A3E0]" />
            Exporter CSV
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
            >
              <Plus className="h-4 w-4" />
              Nouveau scénario VR
            </button>
          )}
        </div>
      </section>

      {/* Cartes KPI */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card">
          <p className="text-xs font-medium text-[#64748B]">
            Référentiel SDD ({kpis.activeCount} en cours)
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-2xl font-bold text-[#0B1E36]">
              {kpis.total}
            </span>
            <span className="text-xs font-semibold text-[#64748B]">
              {kpis.unassigned} à pourvoir
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00A3E0] to-[#38BDF8] transition-all"
              style={{ width: `${kpis.avgProgress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            handleSelectStageFilter(
              stageFilter === "en_cours_de_creation"
                ? "all"
                : "en_cours_de_creation"
            )
          }
          className={cn(
            "rounded-2xl border bg-white p-4 sm:p-5 text-left shadow-card transition hover:border-[#00A3E0]",
            stageFilter === "en_cours_de_creation"
              ? "border-[#00A3E0] ring-2 ring-[#00A3E0]/20"
              : "border-[#E2E8F0]"
          )}
        >
          <p className="text-xs font-medium text-[#64748B]">
            {VR_STAGE_BY_ID.en_cours_de_creation.label}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-2xl font-bold text-[#00A3E0]">
              {kpis.inCreation}
            </span>
            <span className="text-[11px] font-medium text-[#64748B]">
              Étape {VR_STAGE_BY_ID.en_cours_de_creation.step}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#64748B]">
            Scénarisation, storyboard &amp; production 360°/3D
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            handleSelectStageFilter(
              stageFilter === "recette_clinique" ? "all" : "recette_clinique"
            )
          }
          className={cn(
            "rounded-2xl border bg-white p-4 sm:p-5 text-left shadow-card transition hover:border-[#8B0E3E]/60",
            stageFilter === "recette_clinique"
              ? "border-[#8B0E3E] ring-2 ring-[#8B0E3E]/20"
              : "border-[#E2E8F0]"
          )}
        >
          <p className="text-xs font-medium text-[#64748B]">
            {VR_STAGE_BY_ID.recette_clinique.label}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-2xl font-bold text-[#8B0E3E]">
              {kpis.inTesting}
            </span>
            <span className="text-[11px] font-medium text-[#64748B]">
              Étape {VR_STAGE_BY_ID.recette_clinique.step}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#64748B]">
            Recette clinique &amp; ergonomie VR
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            handleSelectStageFilter(stageFilter === "publie" ? "all" : "publie")
          }
          className={cn(
            "rounded-2xl border bg-white p-4 sm:p-5 text-left shadow-card transition hover:border-emerald-400",
            stageFilter === "publie"
              ? "border-emerald-500 ring-2 ring-emerald-500/20"
              : "border-[#E2E8F0]"
          )}
        >
          <p className="text-xs font-medium text-[#64748B]">
            {VR_STAGE_BY_ID.publie.label}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-2xl font-bold text-emerald-600">
              {kpis.deployed}
            </span>
            <span className="text-[11px] font-medium text-[#64748B]">
              Étape {VR_STAGE_BY_ID.publie.step}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#64748B]">
            {stageFilter === "publie"
              ? "Filtre Validés actif (cliquer pour tout voir)"
              : "Cliquer pour filtrer & trier par date"}
          </p>
        </button>
      </section>

      {/* Barre de filtres + sélecteur de vue Tableau / Kanban */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-4">
        {/* Pilules d'étapes du pipeline VR + Filtre rapide Mes scénarios attribués */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {user && (
              <button
                type="button"
                onClick={() => setOnlyMyAssigned((prev) => !prev)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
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
                  {myAssignedScenarioIds.size}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectStageFilter("all")}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                stageFilter === "all"
                  ? "bg-[#0B1E36] text-white shadow-sm"
                  : "bg-[#F8FAFC] text-[#475569] ring-1 ring-[#E2E8F0] hover:bg-white hover:text-[#0B1E36]"
              )}
            >
              Toutes les étapes ({items.length})
            </button>

            {VR_PIPELINE_STAGES.map((stage) => {
              const active = stageFilter === stage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() =>
                    handleSelectStageFilter(
                      stageFilter === stage.id ? "all" : stage.id
                    )
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                    active
                      ? "bg-[#0B1E36] text-white shadow-sm"
                      : "bg-[#F8FAFC] text-[#475569] ring-1 ring-[#E2E8F0] hover:bg-white hover:text-[#0B1E36]"
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      active ? "bg-[#38BDF8]" : stage.dotClass
                    )}
                  />
                  <span>
                    {stage.step}. {stage.shortLabel}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 text-[10px]",
                      active ? "bg-white/20 text-white" : "bg-white text-[#64748B]"
                    )}
                  >
                    {kpis.countByStage[stage.id] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Commutateur Tableau / Kanban */}
          <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                viewMode === "table"
                  ? "bg-white text-[#0B1E36] shadow-card"
                  : "text-[#64748B] hover:text-[#0B1E36]"
              )}
            >
              <Table2 className="h-3.5 w-3.5 text-[#00A3E0]" />
              Catalogue
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                viewMode === "kanban"
                  ? "bg-white text-[#0B1E36] shadow-card"
                  : "text-[#64748B] hover:text-[#0B1E36]"
              )}
            >
              <Kanban className="h-3.5 w-3.5 text-[#8B0E3E]" />
              Pipeline Kanban
            </button>
          </div>
        </div>

        {/* Champs de filtrage */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Recherche textuelle */}
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher SDD, intitulé, mot-clé, créateur…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-10 pr-3 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          {/* Numéro / Code SDD */}
          <div className="relative md:col-span-2">
            <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={sddCodeFilter}
              onChange={(e) => setSddCodeFilter(e.target.value)}
              placeholder="N° / Code SDD"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-9 pr-3 font-mono text-xs text-[#0B1E36] placeholder:font-sans placeholder:text-[#94A3B8] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          {/* Famille R2C (5 familles officielles) */}
          <div className="md:col-span-3">
            <select
              aria-label="Filtrer par famille R2C"
              value={familleFilter}
              onChange={(e) =>
                setFamilleFilter(e.target.value as "all" | SddFamily)
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            >
              <option value="all">Toutes les familles R2C</option>
              {SDD_FAMILIES.map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </select>
          </div>

          {/* Compétence ECOS */}
          <div className="md:col-span-3">
            <select
              aria-label="Filtrer par compétence ECOS"
              value={competenceFilter}
              onChange={(e) =>
                setCompetenceFilter(e.target.value as "all" | EcosCompetence)
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            >
              <option value="all">Toutes les compétences</option>
              {ECOS_COMPETENCES.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>

          {/* Spécialité médicale */}
          <div className="md:col-span-6">
            <select
              aria-label="Filtrer par spécialité médicale"
              value={specialtyFilter}
              onChange={(e) => setSpecialtyFilter(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            >
              <option value="all">Toutes les spécialités médicales</option>
              {availableSpecialties.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>
          </div>

          {/* Urgence / Priorité */}
          <div className="md:col-span-6 flex gap-2">
            <select
              aria-label="Filtrer par niveau d'urgence ou priorité"
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as "all" | VrPriority)
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            >
              <option value="all">Toutes les priorités</option>
              {VR_PRIORITIES.map((prio) => (
                <option key={prio.id} value={prio.id}>
                  {prio.label}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="Réinitialiser tous les filtres"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#475569] transition hover:bg-white hover:text-[#0B1E36]"
              >
                <FilterX className="h-4 w-4" />
                <span className="hidden sm:inline">Réinitialiser</span>
              </button>
            )}
          </div>
        </div>

        {/* Barre dédiée de filtrage & tri par date de validation (vue Scénarios Validés) */}
        {stageFilter === "publie" && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                </span>
                <div>
                  <h3 className="text-xs font-bold text-emerald-950">
                    Filtrer &amp; trier les scénarios validés par date
                  </h3>
                  <p className="text-[11px] text-emerald-800/80">
                    {filteredItems.length} scénario
                    {filteredItems.length > 1 ? "s" : ""} validé
                    {filteredItems.length > 1 ? "s" : ""} affiché
                    {filteredItems.length > 1 ? "s" : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Tri chronologique */}
                <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSortField("validation_date");
                      setSortDirection("desc");
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition",
                      sortField === "validation_date" &&
                        sortDirection === "desc"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-emerald-900 hover:bg-emerald-50"
                    )}
                  >
                    <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                    Plus récents
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortField("validation_date");
                      setSortDirection("asc");
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition",
                      sortField === "validation_date" &&
                        sortDirection === "asc"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-emerald-900 hover:bg-emerald-50"
                    )}
                  >
                    <ArrowUpNarrowWide className="h-3.5 w-3.5" />
                    Plus anciens
                  </button>
                </div>

                {hasActiveValidationDateFilters && (
                  <button
                    type="button"
                    onClick={resetValidationDateFilters}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
                  >
                    <FilterX className="h-3.5 w-3.5" />
                    Réinitialiser les dates
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              {/* Plage de dates : Du … au … */}
              <div className="lg:col-span-5 grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="val-date-from"
                    className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-emerald-900/80"
                  >
                    Du
                  </label>
                  <input
                    id="val-date-from"
                    type="date"
                    value={valDateFrom}
                    onChange={(e) => {
                      setValDateFrom(e.target.value);
                      setValCampaignFilter("all");
                    }}
                    className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1E36] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="val-date-to"
                    className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-emerald-900/80"
                  >
                    Au
                  </label>
                  <input
                    id="val-date-to"
                    type="date"
                    value={valDateTo}
                    onChange={(e) => {
                      setValDateTo(e.target.value);
                      setValCampaignFilter("all");
                    }}
                    className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1E36] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              {/* Campagne annuelle universitaire (Sept -> Août) */}
              <div className="lg:col-span-3">
                <label
                  htmlFor="val-campaign"
                  className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-emerald-900/80"
                >
                  Campagne annuelle
                </label>
                <select
                  id="val-campaign"
                  value={valCampaignFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setValCampaignFilter(next);
                    if (next === "all") {
                      setValDateFrom("");
                      setValDateTo("");
                    } else {
                      const range = getAcademicCampaignRange(next);
                      if (range) {
                        setValDateFrom(range.from);
                        setValDateTo(range.to);
                        setValMonthFilter("all");
                        setValYearFilter("all");
                      }
                    }
                  }}
                  className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1E36] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="all">Toutes les campagnes</option>
                  {validationCampaignOptions.map((camp) => (
                    <option key={camp} value={camp}>
                      Campagne {camp} (sept.–août)
                    </option>
                  ))}
                </select>
              </div>

              {/* Mois */}
              <div className="lg:col-span-2">
                <label
                  htmlFor="val-month"
                  className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-emerald-900/80"
                >
                  Mois
                </label>
                <select
                  id="val-month"
                  value={valMonthFilter}
                  onChange={(e) => {
                    setValMonthFilter(e.target.value);
                    if (e.target.value !== "all" && valCampaignFilter !== "all") {
                      setValCampaignFilter("all");
                      setValDateFrom("");
                      setValDateTo("");
                    }
                  }}
                  className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1E36] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="all">Tous les mois</option>
                  {FRENCH_MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Année */}
              <div className="lg:col-span-2">
                <label
                  htmlFor="val-year"
                  className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-emerald-900/80"
                >
                  Année
                </label>
                <select
                  id="val-year"
                  value={valYearFilter}
                  onChange={(e) => {
                    setValYearFilter(e.target.value);
                    if (e.target.value !== "all" && valCampaignFilter !== "all") {
                      setValCampaignFilter("all");
                      setValDateFrom("");
                      setValDateTo("");
                    }
                  }}
                  className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1E36] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="all">Toutes</option>
                  {validationYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Message d'erreur Supabase éventuel */}
      {fetchError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <div>
            <p className="font-semibold">Impossible de charger les scénarios VR</p>
            <p className="mt-0.5">{fetchError}</p>
          </div>
        </div>
      )}

      {/* Corps principal : Chargement / Vide / Tableau / Kanban */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white py-20 shadow-card">
          <Loader2 className="h-7 w-7 animate-spin text-[#00A3E0]" />
          <p className="mt-3 text-sm font-medium text-[#64748B]">
            Chargement du référentiel SDD depuis Supabase…
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-16 text-center shadow-card">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-glow">
            <Glasses className="h-7 w-7" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#0B1E36]">
            Aucun scénario VR dans votre référentiel
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-[#64748B]">
            Créez votre première Situation de Départ (SDD) ou importez notre jeu
            de 6 scénarios médicaux R2C pour démarrer immédiatement votre
            pipeline de production VR.
          </p>
          {isAdmin && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
              >
                <Plus className="h-4 w-4" />
                Créer un scénario VR
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleImportSamples()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/60 disabled:opacity-60"
              >
                {seeding ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#00A3E0]" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#8B0E3E]" />
                )}
                Importer 6 exemples SDD R2C
              </button>
            </div>
          )}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white px-6 py-14 text-center shadow-card">
          <Search className="h-8 w-8 text-[#94A3B8]" />
          <h3 className="mt-3 font-display text-base font-bold text-[#0B1E36]">
            Aucun scénario ne correspond à vos filtres
          </h3>
          <p className="mt-1 text-xs text-[#64748B]">
            Essayez d&apos;élargir votre recherche ou réinitialisez les filtres
            actifs.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1E36] hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50"
          >
            <FilterX className="h-3.5 w-3.5" />
            Réinitialiser les filtres
          </button>
        </div>
      ) : viewMode === "table" ? (
        <SddCatalogTable
          items={filteredItems}
          linkedEcosCountBySdd={linkedEcosCountBySdd}
          getCreatorName={getCreatorName}
          sortField={sortField}
          sortDirection={sortDirection}
          onToggleSort={handleToggleSort}
          onSelect={(item) => setSelectedId(item.id)}
          onEdit={(item) => {
            if (!isAdmin) return;
            setEditingItem(item);
            setModalOpen(true);
          }}
          onClaim={handleClaimScenario}
          onDelete={(item) => isAdmin && setDeleteTarget(item)}
          onQuickStatusChange={(item, nextStatus) =>
            void handleChangeStage(item, nextStatus)
          }
          onEditValidationDate={
            isAdmin
              ? (item) => setValidationModalTarget({ item, mode: "edit" })
              : undefined
          }
          updatingId={updatingId}
          readOnly={!isAdmin}
          assignmentsByScenarioId={assignmentsByScenarioId}
          profilesById={profilesById}
          currentUserId={user?.id ?? null}
          canAssign={isSuperAdmin}
          onOpenAssign={(item) =>
            setAssignTarget({
              scenarioId: item.id,
              scenarioType: "vr_sdd",
              code: item.code,
              title: item.title,
            })
          }
        />
      ) : (
        <VrKanbanBoard
          items={filteredItems}
          linkedEcosCountBySdd={linkedEcosCountBySdd}
          getCreatorName={getCreatorName}
          onSelect={(item) => setSelectedId(item.id)}
          onEdit={(item) => {
            if (!isAdmin) return;
            setEditingItem(item);
            setModalOpen(true);
          }}
          onClaim={handleClaimScenario}
          onMoveStage={(item, nextStatus) =>
            void handleChangeStage(item, nextStatus)
          }
          onEditValidationDate={
            isAdmin
              ? (item) => setValidationModalTarget({ item, mode: "edit" })
              : undefined
          }
          updatingId={updatingId}
          readOnly={!isAdmin}
          assignmentsByScenarioId={assignmentsByScenarioId}
          profilesById={profilesById}
          currentUserId={user?.id ?? null}
          canAssign={isSuperAdmin}
          onOpenAssign={(item) =>
            setAssignTarget({
              scenarioId: item.id,
              scenarioType: "vr_sdd",
              code: item.code,
              title: item.title,
            })
          }
        />
      )}

      {/* Tiroir de fiche détaillée VR */}
      <SddDetailDrawer
        item={selectedItem}
        creatorName={selectedItem ? getCreatorName(selectedItem) : ""}
        linkedCases={selectedItem ? linkedCasesBySddId[selectedItem.id] ?? [] : []}
        loadingCases={loading}
        updatingStatus={Boolean(selectedItem && updatingId === selectedItem.id)}
        assignments={
          selectedItem ? assignmentsByScenarioId[selectedItem.id] ?? [] : []
        }
        profilesById={profilesById}
        currentUserId={user?.id ?? null}
        canAssign={isSuperAdmin}
        onOpenAssign={(item) =>
          setAssignTarget({
            scenarioId: item.id,
            scenarioType: "vr_sdd",
            code: item.code,
            title: item.title,
          })
        }
        readOnly={!isAdmin}
        onClose={() => setSelectedId(null)}
        onEdit={(item) => {
          if (!isAdmin) return;
          setEditingItem(item);
          setModalOpen(true);
        }}
        onClaim={handleClaimScenario}
        onDelete={(item) => isAdmin && setDeleteTarget(item)}
        onChangeStatus={(item, nextStatus) =>
          void handleChangeStage(item, nextStatus)
        }
        onEditValidationDate={
          isAdmin
            ? (item) => setValidationModalTarget({ item, mode: "edit" })
            : undefined
        }
      />

      {/* Modale saisie / édition de la date de validation (Éditeur & Super-Admin) */}
      {isAdmin && (
        <ValidationDateModal
          target={validationModalTarget}
          saving={savingValidationDate}
          onClose={() => !savingValidationDate && setValidationModalTarget(null)}
          onConfirm={handleConfirmValidationDateModal}
        />
      )}

      {/* Modal création / édition (Admin uniquement) */}
      {isAdmin && (
        <SddFormModal
          open={modalOpen}
          editingItem={editingItem}
          existingSddItems={items}
          currentCreatorName={currentCreatorName}
          onClose={() => {
            setModalOpen(false);
            setEditingItem(null);
          }}
          onSubmit={handleSaveScenario}
        />
      )}

      {/* Modale d'attribution de scénario (Super-Admin exclusif) */}
      {isSuperAdmin && (
        <ScenarioAssignModal
          target={assignTarget}
          assignments={
            assignTarget
              ? assignmentsByScenarioId[assignTarget.scenarioId] ?? []
              : []
          }
          profiles={Object.values(profilesById)}
          profilesById={profilesById}
          onClose={() => setAssignTarget(null)}
          onAssignRegisteredUser={assignRegisteredUser}
          onAssignExternalName={assignExternalName}
          onRemoveAssignment={removeAssignment}
        />
      )}

      {/* Dialog de confirmation de suppression (Admin uniquement) */}
      {isAdmin && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF2F6] text-[#8B0E3E]">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1E36]">
                  Supprimer {deleteTarget.code} ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Vous êtes sur le point de supprimer définitivement le scénario
                  VR{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    « {deleteTarget.title} »
                  </strong>
                  . Les cas ECOS existants ne seront pas supprimés.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
