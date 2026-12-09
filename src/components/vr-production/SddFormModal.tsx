"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarCheck2,
  Check,
  Database,
  Info,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import {
  ECOS_COMPETENCES,
  getItemCompetences,
  getSddFamilyByNumber,
  isActiveVrScenario,
  normalizeEcosCompetence,
  normalizeEcosCompetencesList,
  type EcosCompetence,
  type EcosSdd,
  type EcosSddMetadata,
  type SddFamily,
  type VrPriority,
  type VrStatus,
} from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import {
  formatSddCode,
  formatValidationDateFr,
  getTodayIsoDate,
  MEDICAL_SPECIALTIES,
  VR_ENVIRONMENTS,
  VR_FORMATS,
  VR_PIPELINE_STAGES,
  VR_PRIORITIES,
  VR_STAGE_BY_ID,
} from "@/lib/vr-production/constants";
import {
  buildMergedSddCatalog,
  normalizeSearchText,
  parseSddNumberInput,
  type SddReferenceEntry,
} from "@/lib/vr-production/sdd-referentiel";
import { cn } from "@/lib/utils";

export interface SddFormPayload {
  sdd_number: number;
  code: string;
  title: string;
  famille: SddFamily;
  competence: EcosCompetence;
  competences: EcosCompetence[];
  specialties: string[];
  vr_status: Exclude<VrStatus, "archive">;
  vr_priority: VrPriority;
  vr_environment: string | null;
  vr_scenario_summary: string | null;
  vr_build_url: string | null;
  target_release_date: string | null;
  validation_date: string | null;
  metadata: EcosSddMetadata;
}

interface TakenCompetenceInfo {
  scenarioIndex: number;
  scenarioId: string;
  creatorName: string | null;
  stageLabel: string;
}

interface SddFormModalProps {
  open: boolean;
  editingItem: EcosSdd | null;
  existingSddItems: EcosSdd[];
  currentCreatorName: string;
  onClose: () => void;
  onSubmit: (
    payload: SddFormPayload,
    editingId?: string
  ) => Promise<string | null>;
}

export function SddFormModal({
  open,
  editingItem,
  existingSddItems,
  currentCreatorName,
  onClose,
  onSubmit,
}: SddFormModalProps) {
  const [sddNumberInput, setSddNumberInput] = useState("");
  const [code, setCode] = useState("SDD-");
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [title, setTitle] = useState("");
  const [selectedCompetences, setSelectedCompetences] = useState<
    EcosCompetence[]
  >([]);
  const [specialties, setSpecialties] = useState<string[]>([
    "Médecine d'urgence",
  ]);
  const [customSpecialty, setCustomSpecialty] = useState("");
  const [vrPriority, setVrPriority] = useState<VrPriority>("haute");
  const [vrStatus, setVrStatus] =
    useState<Exclude<VrStatus, "archive">>("a_definir");
  const [vrEnvironment, setVrEnvironment] = useState<string>(
    VR_ENVIRONMENTS[0]
  );
  const [vrFormat, setVrFormat] =
    useState<NonNullable<EcosSddMetadata["vr_format"]>>("3d_realtime");
  const [targetHeadset, setTargetHeadset] = useState("Meta Quest 3");
  const [estimatedDuration, setEstimatedDuration] = useState("8");
  const [targetReleaseDate, setTargetReleaseDate] = useState("");
  const [validationDate, setValidationDate] = useState("");
  const [keepValidationDateOnRevert, setKeepValidationDateOnRevert] =
    useState(false);
  const [vrBuildUrl, setVrBuildUrl] = useState("");
  const [pedagogicalObjective, setPedagogicalObjective] = useState("");
  const [pitch, setPitch] = useState("");
  const [prerequisites, setPrerequisites] = useState("");

  // États d'auto-complétion bidirectionnelle (locale + requête Supabase live)
  const [numberDropdownOpen, setNumberDropdownOpen] = useState(false);
  const [titleDropdownOpen, setTitleDropdownOpen] = useState(false);
  const [numberActiveIdx, setNumberActiveIdx] = useState(0);
  const [titleActiveIdx, setTitleActiveIdx] = useState(0);
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);
  const [remoteMatches, setRemoteMatches] = useState<SddReferenceEntry[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  // Scénarios déjà enregistrés en base Supabase pour la SDD actuellement sélectionnée
  const [liveSddScenarios, setLiveSddScenarios] = useState<EcosSdd[]>([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);

  const numberComboRef = useRef<HTMLDivElement>(null);
  const titleComboRef = useRef<HTMLDivElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSddNumber = useMemo(
    () => parseSddNumberInput(sddNumberInput),
    [sddNumberInput]
  );

  // Analyse temps réel Supabase des scénarios VR existants pour cette SDD spécifique
  useEffect(() => {
    if (!open || activeSddNumber === null) {
      setLiveSddScenarios([]);
      setCheckingDuplicates(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLiveSddScenarios([]);
      setCheckingDuplicates(false);
      return;
    }

    let cancelled = false;
    setCheckingDuplicates(true);

    const fetchScenariosForSdd = async () => {
      try {
        const { data, error } = await supabase
          .from("ecos_sdd")
          .select("*")
          .eq("sdd_number", activeSddNumber)
          .neq("vr_status", "archive")
          .order("created_at", { ascending: true });

        if (cancelled || error || !data) return;

        const normalized: EcosSdd[] = (data as Record<string, unknown>[]).map(
          (raw) => {
            const base = raw as unknown as EcosSdd;
            const compVal =
              typeof raw.competence === "string"
                ? raw.competence
                : typeof raw.category === "string"
                ? raw.category
                : null;
            const list = normalizeEcosCompetencesList(
              raw.competences ?? base.metadata?.competences,
              compVal
            );
            return {
              ...base,
              competence: list[0] ?? normalizeEcosCompetence(compVal),
              competences: list,
            };
          }
        );

        setLiveSddScenarios(normalized);
      } finally {
        if (!cancelled) setCheckingDuplicates(false);
      }
    };

    void fetchScenariosForSdd();

    return () => {
      cancelled = true;
    };
  }, [open, activeSddNumber]);

  // Fusion des scénarios locaux + Supabase pour la SDD active (pour zéro latence + fraîcheur temps réel)
  const activeScenariosForSdd = useMemo(() => {
    if (activeSddNumber === null) return [];

    const byId = new Map<string, EcosSdd>();
    existingSddItems
      .filter((row) => row.sdd_number === activeSddNumber)
      .forEach((row) => byId.set(row.id, row));
    liveSddScenarios.forEach((row) => byId.set(row.id, row));

    return Array.from(byId.values())
      .filter((row) => isActiveVrScenario(row))
      .sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
  }, [activeSddNumber, existingSddItems, liveSddScenarios]);

  // Carte des compétences déjà couvertes par d'AUTRES scénarios sur cette SDD
  // En mode Édition, le scénario en cours (`editingItem.id`) est exclu pour ne pas se bloquer lui-même.
  const takenCompetencesMap = useMemo(() => {
    const map = new Map<EcosCompetence, TakenCompetenceInfo>();

    activeScenariosForSdd.forEach((scenario, idx) => {
      // Mode édition : ne pas bloquer ses propres compétences actuelles
      if (editingItem && scenario.id === editingItem.id) {
        return;
      }

      const scenarioIndex = idx + 1;
      const stageLabel =
        VR_STAGE_BY_ID[scenario.vr_status]?.shortLabel ?? "En cours";
      const covered = getItemCompetences(scenario);

      for (const comp of covered) {
        if (!map.has(comp)) {
          map.set(comp, {
            scenarioIndex,
            scenarioId: scenario.id,
            creatorName: scenario.created_by_name ?? null,
            stageLabel,
          });
        }
      }
    });

    return map;
  }, [activeScenariosForSdd, editingItem]);

  // Toutes les compétences pour cette SDD sont-elles déjà couvertes par d'autres scénarios ?
  const allCompetencesCovered = useMemo(() => {
    if (activeSddNumber === null) return false;
    return ECOS_COMPETENCES.every((comp) => takenCompetencesMap.has(comp));
  }, [activeSddNumber, takenCompetencesMap]);

  // Détection de conflit en temps réel si une compétence sélectionnée est déjà prise
  const conflictingCompetences = useMemo(
    () => selectedCompetences.filter((comp) => takenCompetencesMap.has(comp)),
    [selectedCompetences, takenCompetencesMap]
  );

  // Catalogue fusionné : table Supabase `ecos_sdd` + Référentiel officiel des 356 SDD R2C + résultats distants
  const sddCatalog = useMemo(() => {
    const base = buildMergedSddCatalog(existingSddItems);
    if (remoteMatches.length === 0) return base;
    const byNum = new Map(base.map((item) => [item.sdd_number, item]));
    remoteMatches.forEach((remote) => {
      byNum.set(remote.sdd_number, { ...remote, inDatabase: true });
    });
    return Array.from(byNum.values()).sort(
      (a, b) => a.sdd_number - b.sdd_number
    );
  }, [existingSddItems, remoteMatches]);

  // Requête Supabase instantanée (debounced) sur la table `ecos_sdd` par numéro ou mot-clé
  useEffect(() => {
    if (!open) return;
    const activeQuery = titleDropdownOpen
      ? title.trim()
      : numberDropdownOpen
      ? sddNumberInput.trim()
      : "";

    if (!activeQuery) {
      setRemoteMatches([]);
      setSearchingRemote(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    let cancelled = false;
    setSearchingRemote(true);

    const timer = window.setTimeout(async () => {
      try {
        const parsedNum = parseSddNumberInput(activeQuery);
        const safeLike = activeQuery.replace(/[%_,()]/g, "").trim();

        let query = supabase
          .from("ecos_sdd")
          .select(
            "sdd_number, code, title, famille, competence, specialties"
          )
          .order("sdd_number", { ascending: true })
          .limit(12);

        if (parsedNum !== null) {
          query = query.or(
            `sdd_number.eq.${parsedNum},code.ilike.%${parsedNum}%,title.ilike.%${safeLike}%`
          );
        } else if (safeLike) {
          query = query.or(
            `title.ilike.%${safeLike}%,code.ilike.%${safeLike}%`
          );
        }

        const { data, error } = await query;
        if (cancelled || error || !data) return;

        const mapped: SddReferenceEntry[] = (
          data as Array<{
            sdd_number: number;
            code: string;
            title: string;
            famille?: SddFamily | null;
            competence?: string | null;
            specialties?: string[] | null;
          }>
        ).map((row) => ({
          sdd_number: row.sdd_number,
          code: row.code || formatSddCode(row.sdd_number),
          title: row.title,
          famille: row.famille ?? getSddFamilyByNumber(row.sdd_number),
          competence: normalizeEcosCompetence(row.competence),
          specialties: row.specialties ?? [],
          inDatabase: true,
        }));

        setRemoteMatches(mapped);
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, title, sddNumberInput, titleDropdownOpen, numberDropdownOpen]);

  // Suggestions filtrées pour le champ Numéro / Code SDD
  const numberSuggestions = useMemo(() => {
    const raw = sddNumberInput.trim();
    if (!raw) return sddCatalog.slice(0, 10);

    const parsedNum = parseSddNumberInput(raw);
    const digitsOnly = raw.replace(/\D/g, "");
    const norm = normalizeSearchText(raw);

    return sddCatalog
      .filter((entry) => {
        if (parsedNum !== null && entry.sdd_number === parsedNum) return true;
        if (digitsOnly && String(entry.sdd_number).startsWith(digitsOnly)) {
          return true;
        }
        if (digitsOnly && entry.code.toLowerCase().includes(digitsOnly)) {
          return true;
        }
        return (
          normalizeSearchText(entry.code).includes(norm) ||
          normalizeSearchText(entry.title).includes(norm)
        );
      })
      .sort((a, b) => {
        if (parsedNum !== null) {
          if (a.sdd_number === parsedNum) return -1;
          if (b.sdd_number === parsedNum) return 1;
        }
        return a.sdd_number - b.sdd_number;
      })
      .slice(0, 10);
  }, [sddCatalog, sddNumberInput]);

  // Suggestions filtrées pour le champ Intitulé SDD
  const titleSuggestions = useMemo(() => {
    const norm = normalizeSearchText(title);
    if (!norm) return sddCatalog.slice(0, 10);

    const parsedNum = parseSddNumberInput(title);

    return sddCatalog
      .filter((entry) => {
        if (parsedNum !== null && entry.sdd_number === parsedNum) return true;
        const normTitle = normalizeSearchText(entry.title);
        const normCode = normalizeSearchText(entry.code);
        const normSpecs = normalizeSearchText(entry.specialties.join(" "));
        return (
          normTitle.includes(norm) ||
          normCode.includes(norm) ||
          normSpecs.includes(norm)
        );
      })
      .sort((a, b) => {
        const aStarts = normalizeSearchText(a.title).startsWith(norm) ? 0 : 1;
        const bStarts = normalizeSearchText(b.title).startsWith(norm) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.sdd_number - b.sdd_number;
      })
      .slice(0, 10);
  }, [sddCatalog, title]);

  // Initialisation de la modale à l'ouverture
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setAutoFillNotice(null);
    setNumberDropdownOpen(false);
    setTitleDropdownOpen(false);

    if (editingItem) {
      const meta = editingItem.metadata ?? {};
      setSddNumberInput(String(editingItem.sdd_number));
      setCode(editingItem.code);
      setCodeManuallyEdited(true);
      setTitle(editingItem.title);
      setSelectedCompetences(getItemCompetences(editingItem));
      setSpecialties(editingItem.specialties ?? []);
      setVrPriority(editingItem.vr_priority);
      setVrStatus(
        editingItem.vr_status === "archive"
          ? "a_definir"
          : editingItem.vr_status
      );
      setVrEnvironment(editingItem.vr_environment ?? "");
      setVrFormat(meta.vr_format ?? "3d_realtime");
      setTargetHeadset(meta.target_headset ?? "Meta Quest 3");
      setEstimatedDuration(
        meta.estimated_duration_min ? String(meta.estimated_duration_min) : "8"
      );
      setTargetReleaseDate(editingItem.target_release_date ?? "");
      setValidationDate(
        editingItem.validation_date ??
          (editingItem.vr_status === "publie" ? getTodayIsoDate() : "")
      );
      setKeepValidationDateOnRevert(false);
      setVrBuildUrl(editingItem.vr_build_url ?? "");
      setPedagogicalObjective(meta.pedagogical_objective ?? "");
      setPitch(editingItem.vr_scenario_summary ?? "");
      setPrerequisites(meta.prerequisites ?? "");
    } else {
      setSddNumberInput("");
      setCode("SDD-");
      setCodeManuallyEdited(false);
      setTitle("");
      setSelectedCompetences([]);
      setSpecialties([]);
      setCustomSpecialty("");
      setVrPriority("haute");
      setVrStatus("a_definir");
      setVrEnvironment(VR_ENVIRONMENTS[0]);
      setVrFormat("3d_realtime");
      setTargetHeadset("Meta Quest 3");
      setEstimatedDuration("8");
      setTargetReleaseDate("");
      setValidationDate("");
      setKeepValidationDateOnRevert(false);
      setVrBuildUrl("");
      setPedagogicalObjective("");
      setPitch("");
      setPrerequisites("");
    }
  }, [open, editingItem]);

  // Fermeture des combobox au clic extérieur
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        numberComboRef.current &&
        !numberComboRef.current.contains(target)
      ) {
        setNumberDropdownOpen(false);
      }
      if (titleComboRef.current && !titleComboRef.current.contains(target)) {
        setTitleDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  // Fermeture à la touche Escape
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (numberDropdownOpen || titleDropdownOpen) {
          setNumberDropdownOpen(false);
          setTitleDropdownOpen(false);
          return;
        }
        if (!submitting) onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose, numberDropdownOpen, titleDropdownOpen]);

  if (!open) return null;

  // Calcule localement les compétences déjà prises pour un numéro SDD donné (instantané lors de l'auto-complétion)
  const getTakenCompetencesForNumber = (sddNum: number): Set<EcosCompetence> => {
    const taken = new Set<EcosCompetence>();
    existingSddItems
      .filter(
        (row) =>
          row.sdd_number === sddNum &&
          isActiveVrScenario(row) &&
          (!editingItem || row.id !== editingItem.id)
      )
      .forEach((row) => {
        getItemCompetences(row).forEach((c) => taken.add(c));
      });
    return taken;
  };

  const applySddEntry = (
    entry: SddReferenceEntry,
    source: "number" | "title"
  ) => {
    setSddNumberInput(String(entry.sdd_number));
    setCode(entry.code || formatSddCode(entry.sdd_number));
    setCodeManuallyEdited(false);
    setTitle(entry.title);
    if (entry.specialties.length > 0) {
      setSpecialties(entry.specialties);
    }

    // Pré-remplit la compétence suggérée uniquement si elle n'est pas déjà couverte par un scénario existant
    const takenForTarget = getTakenCompetencesForNumber(entry.sdd_number);
    const suggested = normalizeEcosCompetence(entry.competence);
    if (!editingItem) {
      if (!takenForTarget.has(suggested)) {
        setSelectedCompetences([suggested]);
      } else {
        setSelectedCompetences((prev) =>
          prev.filter((c) => !takenForTarget.has(c))
        );
      }
    }

    setNumberDropdownOpen(false);
    setTitleDropdownOpen(false);
    setAutoFillNotice(
      source === "number"
        ? `${entry.code} reconnu : intitulé « ${entry.title} » et spécialités renseignés.`
        : `${entry.code} sélectionné : numéro SDD et spécialités renseignés.`
    );
  };

  // Direction 1 : Saisie du numéro ou code SDD ("4", "04", "SDD 4", "SDD4")
  const handleNumberInputChange = (val: string) => {
    setSddNumberInput(val);
    setNumberDropdownOpen(true);
    setNumberActiveIdx(0);

    const parsed = parseSddNumberInput(val);
    if (parsed !== null) {
      if (!codeManuallyEdited) {
        setCode(formatSddCode(parsed));
      }
      const exactMatch = sddCatalog.find((e) => e.sdd_number === parsed);
      if (exactMatch) {
        setTitle(exactMatch.title);
        if (exactMatch.specialties.length > 0) {
          setSpecialties(exactMatch.specialties);
        }
        const takenForTarget = getTakenCompetencesForNumber(parsed);
        const suggested = normalizeEcosCompetence(exactMatch.competence);
        if (!editingItem) {
          if (!takenForTarget.has(suggested)) {
            setSelectedCompetences([suggested]);
          } else {
            setSelectedCompetences((prev) =>
              prev.filter((c) => !takenForTarget.has(c))
            );
          }
        }
        setAutoFillNotice(
          `${exactMatch.code} détecté automatiquement : « ${exactMatch.title} ».`
        );
      } else {
        setAutoFillNotice(null);
      }
    } else {
      setAutoFillNotice(null);
    }
  };

  // Direction 2 : Saisie de l'intitulé SDD ("douleur abdominale"...)
  const handleTitleInputChange = (val: string) => {
    setTitle(val);
    setTitleDropdownOpen(true);
    setTitleActiveIdx(0);

    const norm = normalizeSearchText(val);
    if (!norm) {
      setAutoFillNotice(null);
      return;
    }

    const exactTitleMatch = sddCatalog.find(
      (e) => normalizeSearchText(e.title) === norm
    );
    if (exactTitleMatch) {
      setSddNumberInput(String(exactTitleMatch.sdd_number));
      setCode(
        exactTitleMatch.code || formatSddCode(exactTitleMatch.sdd_number)
      );
      setCodeManuallyEdited(false);
      if (exactTitleMatch.specialties.length > 0) {
        setSpecialties(exactTitleMatch.specialties);
      }
      const takenForTarget = getTakenCompetencesForNumber(
        exactTitleMatch.sdd_number
      );
      const suggested = normalizeEcosCompetence(exactTitleMatch.competence);
      if (!editingItem) {
        if (!takenForTarget.has(suggested)) {
          setSelectedCompetences([suggested]);
        } else {
          setSelectedCompetences((prev) =>
            prev.filter((c) => !takenForTarget.has(c))
          );
        }
      }
      setAutoFillNotice(
        `Correspondance exacte : ${exactTitleMatch.code} — numéro SDD et spécialités renseignés.`
      );
    } else {
      setAutoFillNotice(null);
    }
  };

  const toggleCompetence = (comp: EcosCompetence) => {
    // Bloque la sélection d'une compétence déjà couverte par un autre scénario sur cette SDD
    if (takenCompetencesMap.has(comp)) return;

    setSelectedCompetences((prev) =>
      prev.includes(comp) ? prev.filter((c) => c !== comp) : [...prev, comp]
    );
    setErrorMsg(null);
  };

  const removeCompetence = (comp: EcosCompetence) => {
    setSelectedCompetences((prev) => prev.filter((c) => c !== comp));
    setErrorMsg(null);
  };

  const toggleSpecialty = (spec: string) => {
    setSpecialties((prev) =>
      prev.includes(spec) ? prev.filter((s) => s !== spec) : [...prev, spec]
    );
  };

  const addCustomSpecialty = () => {
    const trimmed = customSpecialty.trim();
    if (!trimmed) return;
    if (!specialties.includes(trimmed)) {
      setSpecialties((prev) => [...prev, trimmed]);
    }
    setCustomSpecialty("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsedNum = parseSddNumberInput(sddNumberInput);
    if (parsedNum === null) {
      setErrorMsg(
        "Veuillez saisir un numéro SDD valide (ex. 4, 04, SDD 4 ou SDD-004)."
      );
      return;
    }

    const cleanCode = code.trim().toUpperCase() || formatSddCode(parsedNum);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg("L'intitulé de la Situation de Départ est requis.");
      return;
    }

    if (allCompetencesCovered) {
      setErrorMsg(
        "Toutes les compétences pour cette SDD ont déjà fait l'objet d'un scénario VR."
      );
      return;
    }

    if (selectedCompetences.length === 0) {
      setErrorMsg(
        "Veuillez sélectionner au moins une compétence ECOS disponible pour ce scénario VR."
      );
      return;
    }

    const blocked = selectedCompetences.filter((c) =>
      takenCompetencesMap.has(c)
    );
    if (blocked.length > 0) {
      const details = blocked
        .map((c) => {
          const info = takenCompetencesMap.get(c);
          return `« ${c} » (scénario #${info?.scenarioIndex ?? "?"})`;
        })
        .join(", ");
      setErrorMsg(
        `Doublon interdit sur ${formatSddCode(
          parsedNum
        )} : compétence(s) déjà attribuée(s) — ${details}.`
      );
      return;
    }

    const parsedDuration = Number.parseInt(estimatedDuration, 10);

    const payload: SddFormPayload = {
      sdd_number: parsedNum,
      code: cleanCode === "SDD-" ? formatSddCode(parsedNum) : cleanCode,
      title: cleanTitle,
      famille: getSddFamilyByNumber(parsedNum),
      competence: selectedCompetences[0],
      competences: selectedCompetences,
      specialties,
      vr_status: vrStatus,
      vr_priority: vrPriority,
      vr_environment: vrEnvironment.trim() || null,
      vr_scenario_summary: pitch.trim() || null,
      vr_build_url: vrBuildUrl.trim() || null,
      target_release_date: targetReleaseDate || null,
      validation_date:
        vrStatus === "publie"
          ? validationDate.trim() || getTodayIsoDate()
          : keepValidationDateOnRevert && validationDate.trim()
          ? validationDate.trim()
          : null,
      metadata: {
        ...(editingItem?.metadata ?? {}),
        competences: selectedCompetences,
        is_vr_scenario: true,
        pedagogical_objective: pedagogicalObjective.trim() || undefined,
        prerequisites: prerequisites.trim() || undefined,
        vr_format: vrFormat,
        target_headset: targetHeadset.trim() || undefined,
        estimated_duration_min:
          Number.isFinite(parsedDuration) && parsedDuration > 0
            ? parsedDuration
            : undefined,
      },
    };

    setSubmitting(true);
    try {
      const err = await onSubmit(payload, editingItem?.id);
      if (err) {
        setErrorMsg(err);
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit =
    !submitting &&
    !allCompetencesCovered &&
    selectedCompetences.length > 0 &&
    conflictingCompetences.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sdd-modal-title"
    >
      <div
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
          <div>
            <h2
              id="sdd-modal-title"
              className="font-display text-lg font-bold text-[#0B1E36]"
            >
              {editingItem
                ? `Modifier le scénario VR · ${editingItem.code}`
                : "Nouveau scénario VR / Situation de Départ"}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span>
                Auto-complétion SDD &amp; contrôle anti-doublon temps réel par
                compétence.
              </span>
              {!editingItem && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#0B1E36] ring-1 ring-[#E2E8F0]">
                  <UserCheck className="h-3 w-3 text-[#00A3E0]" />
                  Créateur : {currentCreatorName}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#64748B] transition hover:text-[#0B1E36]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
        >
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Identification SDD intelligente (Auto-complétion bidirectionnelle) */}
          <div className="space-y-3 rounded-2xl border border-[#00A3E0]/25 bg-gradient-to-br from-[#EEF9FE]/70 via-white to-[#FDF2F6]/30 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0369A1]">
                <Sparkles className="h-3.5 w-3.5 text-[#00A3E0]" />
                Sélection intelligente de la Situation de Départ (Numéro ⇄ Intitulé)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B]">
                {(searchingRemote || checkingDuplicates) && (
                  <Loader2 className="h-3 w-3 animate-spin text-[#00A3E0]" />
                )}
                {sddCatalog.length} SDD officielles indexées
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              {/* Combobox 1 : Numéro / Code SDD */}
              <div ref={numberComboRef} className="relative sm:col-span-4">
                <label
                  htmlFor="sddNumber"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Numéro SDD *{" "}
                  <span className="font-normal text-[#64748B]">
                    (ex. 4, 04, SDD 4)
                  </span>
                </label>
                <div className="relative">
                  <input
                    id="sddNumber"
                    type="text"
                    required
                    autoComplete="off"
                    value={sddNumberInput}
                    onFocus={() => setNumberDropdownOpen(true)}
                    onChange={(e) => handleNumberInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (!numberDropdownOpen) return;
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setNumberActiveIdx((i) =>
                          Math.min(
                            i + 1,
                            Math.max(numberSuggestions.length - 1, 0)
                          )
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setNumberActiveIdx((i) => Math.max(i - 1, 0));
                      } else if (
                        e.key === "Enter" &&
                        numberSuggestions[numberActiveIdx]
                      ) {
                        e.preventDefault();
                        applySddEntry(
                          numberSuggestions[numberActiveIdx],
                          "number"
                        );
                      }
                    }}
                    placeholder="4, 04, SDD 4…"
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 pr-20 font-mono text-sm text-[#0B1E36] placeholder:font-sans placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                  />
                  {activeSddNumber !== null && (
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                      {code === "SDD-"
                        ? formatSddCode(activeSddNumber)
                        : code}
                    </span>
                  )}
                </div>

                {numberDropdownOpen && numberSuggestions.length > 0 && (
                  <ul
                    role="listbox"
                    className="absolute left-0 right-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl sm:w-[340px]"
                  >
                    {numberSuggestions.map((entry, idx) => (
                      <li key={entry.sdd_number}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySddEntry(entry, "number");
                          }}
                          className={cn(
                            "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition",
                            idx === numberActiveIdx
                              ? "bg-[#EEF9FE] text-[#0B1E36]"
                              : "hover:bg-[#F8FAFC] text-[#334155]"
                          )}
                        >
                          <span className="mt-0.5 shrink-0 rounded bg-[#0B1E36] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {entry.code}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-[#0B1E36]">
                              {entry.title}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[#64748B]">
                              {entry.famille}
                              {entry.inDatabase && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-[#FDF2F6] px-1 text-[9px] font-semibold text-[#8B0E3E]">
                                  <Database className="h-2.5 w-2.5" />
                                  Base
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Combobox 2 : Intitulé de la Situation de Départ */}
              <div ref={titleComboRef} className="relative sm:col-span-8">
                <label
                  htmlFor="sddTitle"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Intitulé de la Situation de Départ (SDD) *
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    id="sddTitle"
                    type="text"
                    required
                    autoComplete="off"
                    value={title}
                    onFocus={() => setTitleDropdownOpen(true)}
                    onChange={(e) => handleTitleInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (!titleDropdownOpen) return;
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setTitleActiveIdx((i) =>
                          Math.min(
                            i + 1,
                            Math.max(titleSuggestions.length - 1, 0)
                          )
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setTitleActiveIdx((i) => Math.max(i - 1, 0));
                      } else if (
                        e.key === "Enter" &&
                        titleSuggestions[titleActiveIdx]
                      ) {
                        e.preventDefault();
                        applySddEntry(titleSuggestions[titleActiveIdx], "title");
                      }
                    }}
                    placeholder="Tapez ex. « douleur abdominale », « dyskaliémie », « annonce »…"
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-9 pr-3.5 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                  />
                </div>

                {titleDropdownOpen && titleSuggestions.length > 0 && (
                  <ul
                    role="listbox"
                    className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl"
                  >
                    {titleSuggestions.map((entry, idx) => (
                      <li key={entry.sdd_number}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySddEntry(entry, "title");
                          }}
                          className={cn(
                            "flex w-full items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition",
                            idx === titleActiveIdx
                              ? "bg-[#EEF9FE] text-[#0B1E36]"
                              : "hover:bg-[#F8FAFC] text-[#334155]"
                          )}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="mt-0.5 shrink-0 rounded bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                              {entry.code}
                            </span>
                            <div className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-[#0B1E36]">
                                {entry.title}
                              </span>
                              <span className="mt-0.5 block truncate text-[10px] text-[#64748B]">
                                {entry.famille} · {entry.competence}
                              </span>
                            </div>
                          </div>

                          <span
                            className={cn(
                              "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                              entry.inDatabase
                                ? "bg-[#FDF2F6] text-[#8B0E3E]"
                                : "bg-slate-100 text-slate-600"
                            )}
                          >
                            {entry.inDatabase ? "Base ECOS" : "Réf. R2C"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {autoFillNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-[#00A3E0]/30 bg-white/95 px-3 py-2 text-[11px] font-medium text-[#0369A1]">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>{autoFillNotice}</span>
              </div>
            )}
          </div>

          {/* Code SDD, Statut, Priorité */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="sddCode"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Code SDD normalisé
              </label>
              <input
                id="sddCode"
                type="text"
                required
                value={code}
                onChange={(e) => {
                  setCodeManuallyEdited(true);
                  setCode(e.target.value);
                }}
                placeholder="SDD-004"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm font-mono uppercase text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div>
              <label
                htmlFor="vrStatus"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Étape du pipeline VR
              </label>
              <select
                id="vrStatus"
                value={vrStatus}
                onChange={(e) => {
                  const next = e.target.value as Exclude<VrStatus, "archive">;
                  setVrStatus(next);
                  if (next === "publie" && !validationDate) {
                    setValidationDate(getTodayIsoDate());
                  }
                }}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              >
                {VR_PIPELINE_STAGES.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.step}. {stage.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="vrPriority"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Urgence / Priorité
              </label>
              <select
                id="vrPriority"
                value={vrPriority}
                onChange={(e) => setVrPriority(e.target.value as VrPriority)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              >
                {VR_PRIORITIES.map((prio) => (
                  <option key={prio.id} value={prio.id}>
                    {prio.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date de validation (affichée dès que le statut est « Validé / Casque ») */}
          {vrStatus === "publie" ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="validationDate"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900"
                >
                  <CalendarCheck2 className="h-4 w-4 text-emerald-600" />
                  Date de validation du scénario
                </label>
                <button
                  type="button"
                  onClick={() => setValidationDate(getTodayIsoDate())}
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  Aujourd&apos;hui ({formatValidationDateFr(getTodayIsoDate())})
                </button>
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  id="validationDate"
                  type="date"
                  value={validationDate}
                  onChange={(e) => setValidationDate(e.target.value)}
                  className="w-full sm:w-56 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-medium text-[#0B1E36] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                <p className="text-[11px] text-emerald-800/90">
                  {validationDate ? (
                    <>
                      Affiché sur la fiche :{" "}
                      <strong>
                        Validé le {formatValidationDateFr(validationDate)}
                      </strong>{" "}
                      (modifiable librement, y compris pour une date antérieure).
                    </>
                  ) : (
                    "Pré-remplie automatiquement avec la date du jour à l'enregistrement."
                  )}
                </p>
              </div>
            </div>
          ) : (
            editingItem?.vr_status === "publie" &&
            Boolean(validationDate) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                <span>
                  Ce scénario quitte le statut <strong>Validé</strong> (ancienne
                  date :{" "}
                  <strong>{formatValidationDateFr(validationDate)}</strong>).
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={keepValidationDateOnRevert}
                    onChange={(e) =>
                      setKeepValidationDateOnRevert(e.target.checked)
                    }
                    className="h-3.5 w-3.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                  />
                  Conserver cette date en historique
                </label>
              </div>
            )
          )}

          {/* SÉLECTION MULTIPLE DES COMPÉTENCES (ECOS) + ANTI-DOUBLON DYNAMIQUE */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#0B1E36]">
                  Compétences (ECOS) *
                </span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    selectedCompetences.length > 0
                      ? "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30"
                      : "bg-slate-100 text-slate-600 ring-1 ring-slate-200"
                  )}
                >
                  {selectedCompetences.length} sélectionnée
                  {selectedCompetences.length > 1 ? "s" : ""}
                </span>
              </div>

              {activeSddNumber !== null && (
                <span className="text-[11px] text-[#64748B]">
                  {takenCompetencesMap.size > 0
                    ? `${takenCompetencesMap.size} / ${ECOS_COMPETENCES.length} déjà couverte${
                        takenCompetencesMap.size > 1 ? "s" : ""
                      } sur ${formatSddCode(activeSddNumber)}`
                    : `Toutes les ${ECOS_COMPETENCES.length} compétences disponibles sur ${formatSddCode(
                        activeSddNumber
                      )}`}
                </span>
              )}
            </div>

            {/* Alerte si les 11 compétences sont toutes déjà couvertes sur cette SDD */}
            {allCompetencesCovered && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Toutes les compétences pour cette SDD ont déjà fait
                  l&apos;objet d&apos;un scénario VR.
                </span>
              </div>
            )}

            {/* Alerte si une compétence cochée entre en conflit avec un autre scénario */}
            {conflictingCompetences.length > 0 && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                <div>
                  <p className="font-semibold">
                    Compétence déjà attribuée sur cette SDD :
                  </p>
                  <p className="mt-0.5">
                    Retirez{" "}
                    {conflictingCompetences.map((c) => `« ${c} »`).join(", ")}{" "}
                    avant de valider le formulaire.
                  </p>
                </div>
              </div>
            )}

            {/* Résumé des compétences sélectionnées (retirables en un clic) */}
            {selectedCompetences.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedCompetences.map((comp) => {
                  const hasConflict = takenCompetencesMap.has(comp);
                  return (
                    <span
                      key={`selected-${comp}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold shadow-sm",
                        hasConflict
                          ? "bg-[#8B0E3E] text-white"
                          : "bg-gradient-to-r from-[#00A3E0] to-[#0284C7] text-white"
                      )}
                    >
                      <span>{comp}</span>
                      <button
                        type="button"
                        onClick={() => removeCompetence(comp)}
                        aria-label={`Retirer la compétence ${comp}`}
                        className="ml-0.5 rounded-full p-0.5 hover:bg-white/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Grille de puces cliquables (même pattern UI que Spécialités médicales) */}
            <div className="flex flex-wrap gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              {ECOS_COMPETENCES.map((comp) => {
                const isSelected = selectedCompetences.includes(comp);
                const takenInfo = takenCompetencesMap.get(comp);
                const isDisabled = Boolean(takenInfo);

                return (
                  <button
                    key={comp}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => toggleCompetence(comp)}
                    title={
                      takenInfo
                        ? `Déjà couvert par le scénario #${
                            takenInfo.scenarioIndex
                          }${
                            takenInfo.creatorName
                              ? ` (${takenInfo.creatorName})`
                              : ""
                          } · ${takenInfo.stageLabel}`
                        : isSelected
                        ? `Cliquez pour retirer « ${comp} »`
                        : `Cliquez pour sélectionner « ${comp} »`
                    }
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition text-left",
                      isDisabled
                        ? "cursor-not-allowed bg-slate-100 text-slate-400 ring-1 ring-slate-200/90 opacity-80"
                        : isSelected
                        ? "bg-[#00A3E0] text-white shadow-sm hover:bg-[#0284C7]"
                        : "bg-white text-[#475569] ring-1 ring-[#E2E8F0] hover:border-[#00A3E0] hover:text-[#0B1E36]"
                    )}
                  >
                    {isDisabled ? (
                      <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                    ) : isSelected ? (
                      <Check className="h-3 w-3 shrink-0 text-white" />
                    ) : null}

                    <span>{comp}</span>

                    {takenInfo && (
                      <span className="ml-1 rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                        Déjà couvert par le scénario #{takenInfo.scenarioIndex}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Spécialités médicales */}
          <div>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-xs font-semibold text-[#0B1E36]">
                Spécialités médicales associées
              </span>
              <span className="inline-flex items-center rounded-full bg-[#0B1E36]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0B1E36] ring-1 ring-[#0B1E36]/20">
                {specialties.length} sélectionnée
                {specialties.length > 1 ? "s" : ""}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              {MEDICAL_SPECIALTIES.map((spec) => {
                const selected = specialties.includes(spec);
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => toggleSpecialty(spec)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "bg-[#0B1E36] text-white shadow-sm"
                        : "bg-white text-[#475569] ring-1 ring-[#E2E8F0] hover:text-[#0B1E36]"
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}
              {specialties
                .filter(
                  (spec) =>
                    !(MEDICAL_SPECIALTIES as readonly string[]).includes(spec)
                )
                .map((spec) => (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => toggleSpecialty(spec)}
                    className="rounded-lg bg-[#00A3E0] px-2.5 py-1 text-xs font-medium text-white shadow-sm"
                  >
                    {spec} ×
                  </button>
                ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={customSpecialty}
                onChange={(e) => setCustomSpecialty(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomSpecialty();
                  }
                }}
                placeholder="Ajouter une autre spécialité…"
                className="flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomSpecialty}
                className="inline-flex items-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:border-[#00A3E0] hover:text-[#0B1E36]"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>
          </div>

          {/* Contenu pédagogique de la fiche VR */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="pedagogicalObjective"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Objectif pédagogique d&apos;immersion
              </label>
              <textarea
                id="pedagogicalObjective"
                rows={2}
                value={pedagogicalObjective}
                onChange={(e) => setPedagogicalObjective(e.target.value)}
                placeholder="Ex : Reconnaître les signes de gravité immédiate en environnement réaliste et hiérarchiser la prise en charge…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div>
              <label
                htmlFor="clinicalPitch"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Pitch clinique du scénario VR
              </label>
              <textarea
                id="clinicalPitch"
                rows={3}
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
                placeholder="Décrivez le contexte patient, la situation clinique initiale, les interactions clés et l'évolution attendue…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div>
              <label
                htmlFor="prerequisites"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Prérequis cliniques &amp; pédagogiques
              </label>
              <textarea
                id="prerequisites"
                rows={2}
                value={prerequisites}
                onChange={(e) => setPrerequisites(e.target.value)}
                placeholder="Ex : Cours de sémiologie, lecture ECG de base, AFGSU…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>
          </div>

          {/* Paramètres techniques VR */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="vrEnvironment"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Environnement / Décor VR
              </label>
              <input
                id="vrEnvironment"
                list="vr-environment-presets"
                value={vrEnvironment}
                onChange={(e) => setVrEnvironment(e.target.value)}
                placeholder="Ex : Box des urgences"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
              <datalist id="vr-environment-presets">
                {VR_ENVIRONMENTS.map((env) => (
                  <option key={env} value={env} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="vrFormat"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Format de production VR
              </label>
              <select
                id="vrFormat"
                value={vrFormat}
                onChange={(e) =>
                  setVrFormat(
                    e.target.value as NonNullable<EcosSddMetadata["vr_format"]>
                  )
                }
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              >
                {VR_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="targetHeadset"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Casque VR cible
              </label>
              <input
                id="targetHeadset"
                type="text"
                value={targetHeadset}
                onChange={(e) => setTargetHeadset(e.target.value)}
                placeholder="Meta Quest 3 / Pico 4"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="estimatedDuration"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Durée (min)
                </label>
                <input
                  id="estimatedDuration"
                  type="number"
                  min={1}
                  max={120}
                  value={estimatedDuration}
                  onChange={(e) => setEstimatedDuration(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="targetReleaseDate"
                  className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
                >
                  Date cible
                </label>
                <input
                  id="targetReleaseDate"
                  type="date"
                  value={targetReleaseDate}
                  onChange={(e) => setTargetReleaseDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="vrBuildUrl"
                className="mb-1.5 block text-xs font-semibold text-[#0B1E36]"
              >
                Lien vers le storyboard / build VR{" "}
                <span className="font-normal text-[#94A3B8]">(optionnel)</span>
              </label>
              <input
                id="vrBuildUrl"
                type="url"
                value={vrBuildUrl}
                onChange={(e) => setVrBuildUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>
          </div>

          {/* Pied de modal */}
          <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#475569] transition hover:bg-[#F8FAFC] hover:text-[#0B1E36]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Enregistrement…
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {editingItem
                    ? "Enregistrer les modifications"
                    : "Créer le scénario VR"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
