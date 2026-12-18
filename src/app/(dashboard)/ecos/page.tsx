"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGeminiSettings } from "@/lib/gemini/settings";
import {
  getItemCompetences,
  getSddFamilyByNumber,
  inferEcosCaseFolder,
  isActiveVrScenario,
  normalizeEcosCompetence,
  normalizeEcosCompetencesList,
  type EcosCase,
  type EcosCaseFolder,
  type EcosCompetence,
  type EcosSdd,
} from "@/types/database";
import {
  extractDocumentTextLocally,
  type DocumentExtractionResult,
} from "@/lib/ecos/document-extractor";
import {
  analyzeEcosWithAi,
  createDemoMultiEcosDrafts,
  ECOS_GEMINI_PRIMARY_MODEL,
} from "@/lib/ecos/gemini-analyzer";
import {
  formatAiModelBadge,
  GROQ_PRIMARY_MODEL,
  type AiExecutionMeta,
} from "@/lib/ai/provider";
import { AiFallbackNotice } from "@/components/ai/AiFallbackNotice";
import {
  ecosDraftToDbPayload,
  type StructuredEcosDraft,
} from "@/lib/ecos/types";
import { formatSddCode } from "@/lib/vr-production/constants";
import type { ProfileSummary } from "@/lib/vr-production/sdd-referentiel";
import { EcosUploadDropzone } from "@/components/ecos/EcosUploadDropzone";
import {
  AnalysisStepper,
  type AnalysisStage,
} from "@/components/ecos/AnalysisStepper";
import {
  getDraftKey,
  MultiEcosReviewPanel,
} from "@/components/ecos/MultiEcosReviewPanel";
import { EcosCaseEditor } from "@/components/ecos/EcosCaseEditor";
import { EcosCasesLibrary } from "@/components/ecos/EcosCasesLibrary";
import {
  StecosGeneratorForm,
  type StecosFormSubmitValues,
} from "@/components/ecos/StecosGeneratorForm";
import { StecosStationEditor } from "@/components/ecos/StecosStationEditor";
import {
  ScenarioAssignModal,
  type AssignModalTarget,
} from "@/components/assignments/ScenarioAssignModal";
import { useScenarioAssignments } from "@/lib/assignments/useScenarioAssignments";
import {
  generateStecosStationWithGemini,
  stecosStationToDbPayload,
  type StecosStation,
} from "@/lib/ecos/stecos-generator";
import { cn } from "@/lib/utils";

type EcosWorkspaceTab = "import" | "generate";

function isMissingFolderColumnError(error: { message?: string } | null | undefined): boolean {
  const msg = (error?.message ?? "").toLowerCase();
  return msg.includes("folder") && (msg.includes("column") || msg.includes("schema cache"));
}

function stripTopLevelFolder<T extends Record<string, unknown>>(payload: T): Omit<T, "folder"> {
  const clone = { ...payload };
  delete clone.folder;
  return clone;
}

export default function EcosPage() {
  const {
    user,
    profile,
    isAdmin,
    isSuperAdmin,
    supabaseConfigured,
    isPreviewMode,
  } = useAuth();
  const {
    settings: geminiSettings,
    isConfigured: isGeminiConfigured,
    effectiveProvider,
  } = useGeminiSettings();

  // Attributions de stations ECOS (comptes inscrits + personnes externes)
  const {
    assignmentsByScenarioId: assignmentsByCaseId,
    myAssignedScenarioIds: myAssignedCaseIds,
    assignRegisteredUser,
    assignExternalName,
    removeAssignment,
  } = useScenarioAssignments({
    scenarioType: "ecos_case",
    supabaseConfigured,
    isPreviewMode,
    currentUserId: user?.id ?? null,
    canAssign: isSuperAdmin,
  });
  const [assignTarget, setAssignTarget] = useState<AssignModalTarget | null>(
    null
  );

  // Sous-onglet actif dans Base ECOS & Analyse (Importer/Analyser vs Générer une station IA)
  const [workspaceTab, setWorkspaceTab] = useState<EcosWorkspaceTab>("import");
  // Dossier cible obligatoire avant import d'un sujet (.pdf, .docx, .pptx ou texte brut)
  const [importFolder, setImportFolder] = useState<EcosCaseFolder | "">("");
  const [movingCaseId, setMovingCaseId] = useState<string | null>(null);

  // État Générateur IA STECOS (gemini-3.5-flash-lite)
  const [generatingStation, setGeneratingStation] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generatedStation, setGeneratedStation] =
    useState<StecosStation | null>(null);
  const [savingGeneratedStation, setSavingGeneratedStation] = useState(false);

  // Données de la base ECOS
  const [cases, setCases] = useState<EcosCase[]>([]);
  const [profilesById, setProfilesById] = useState<
    Record<string, ProfileSummary>
  >({});
  const [loadingCases, setLoadingCases] = useState(true);

  // Pipeline d'analyse
  const [analysisStage, setAnalysisStage] = useState<AnalysisStage>("idle");
  const [extractionInfo, setExtractionInfo] =
    useState<DocumentExtractionResult | null>(null);
  const [lastAnalysisAiMeta, setLastAnalysisAiMeta] =
    useState<AiExecutionMeta | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Session d'édition multi-cas (ou mono-cas depuis la bibliothèque)
  const [drafts, setDrafts] = useState<StructuredEcosDraft[]>([]);
  const [activeDraftIndex, setActiveDraftIndex] = useState(0);
  const [selectedDraftKeys, setSelectedDraftKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [isBatchReviewSession, setIsBatchReviewSession] = useState(false);

  const [savingCase, setSavingCase] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [creatingVr, setCreatingVr] = useState(false);
  const [createdVrLink, setCreatedVrLink] = useState<string | null>(null);

  // Suppression & Toast
  const [deleteTarget, setDeleteTarget] = useState<EcosCase | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const activeDraft = drafts[activeDraftIndex] ?? null;

  const activeSavedStecosStation = useMemo<StecosStation | null>(() => {
    if (!activeDraft?.id) return null;
    const matched = cases.find((c) => c.id === activeDraft.id);
    if (!matched) return null;
    const analysis = (matched.ai_analysis ?? {}) as Record<string, unknown>;
    const candidate = analysis.stecos_station;
    if (
      candidate &&
      typeof candidate === "object" &&
      "informations_et_liens" in candidate &&
      "synopsis" in candidate &&
      "grille_evaluation" in candidate
    ) {
      return {
        ...(candidate as StecosStation),
        savedCaseId: matched.id,
        folder: inferEcosCaseFolder(matched),
      };
    }
    return null;
  }, [activeDraft?.id, cases]);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const currentCreatorName = useMemo(() => {
    const full = profile?.full_name?.trim();
    if (full) return full;
    if (profile?.email?.trim()) return profile.email.trim();
    if (user?.email?.trim()) return user.email.trim();
    return "Dr. Camille Laurent";
  }, [profile, user]);

  const getCreatorName = useCallback(
    (c: EcosCase): string => {
      const analysis = (c.ai_analysis ?? {}) as Record<string, unknown>;
      if (
        typeof analysis.created_by_name === "string" &&
        analysis.created_by_name.trim()
      ) {
        return analysis.created_by_name.trim();
      }
      if (c.created_by && profilesById[c.created_by]) {
        const p = profilesById[c.created_by];
        return p.full_name?.trim() || p.email;
      }
      return "Enseignant";
    },
    [profilesById]
  );

  // Chargement initial + Realtime Supabase sur public.ecos_cases
  const fetchCases = useCallback(async () => {
    if (isPreviewMode || !supabaseConfigured) {
      setLoadingCases(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoadingCases(false);
      return;
    }

    try {
      const [casesRes, profilesRes] = await Promise.all([
        supabase
          .from("ecos_cases")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name, email"),
      ]);

      if (!casesRes.error && casesRes.data) {
        setCases(casesRes.data as EcosCase[]);
      }

      if (!profilesRes.error && profilesRes.data) {
        const map: Record<string, ProfileSummary> = {};
        (profilesRes.data as ProfileSummary[]).forEach((p) => {
          map[p.id] = p;
        });
        setProfilesById(map);
      }
    } finally {
      setLoadingCases(false);
    }
  }, [isPreviewMode, supabaseConfigured]);

  useEffect(() => {
    void fetchCases();

    if (isPreviewMode || !supabaseConfigured) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel("univeresante-ecos-cases-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ecos_cases" },
        () => {
          void fetchCases();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchCases, isPreviewMode, supabaseConfigured]);

  const openAnalyzedDrafts = (nextDrafts: StructuredEcosDraft[]) => {
    setDrafts(nextDrafts);
    setActiveDraftIndex(0);
    setSelectedDraftKeys(
      new Set(nextDrafts.map((d, idx) => getDraftKey(d, idx)))
    );
    setIsBatchReviewSession(true);
    setAnalysisStage("ready");
  };

  // Flux 1 : Analyse d'un fichier déposé (.pdf / .docx / .pptx) — mono ou multi-stations
  const handleSelectFile = async (file: File) => {
    if (!isAdmin) return;
    if (!importFolder) {
      setAnalysisError(
        "Veuillez sélectionner un sous-dossier de classement avant d'importer votre sujet."
      );
      return;
    }
    setAnalysisError(null);
    setCreatedVrLink(null);
    setExtractionInfo(null);
    setAnalysisStage("extracting");

    try {
      // Étape 1 : Extraction locale 100 % navigateur
      const extracted = await extractDocumentTextLocally(file);
      setExtractionInfo(extracted);

      // Étape 2 : Analyse par le service IA unifié (Groq / Google Gemini + bascule auto)
      setAnalysisStage("analyzing");
      setLastAnalysisAiMeta(null);
      const { drafts: results, aiMeta } = await analyzeEcosWithAi({
        extractedText: extracted.text,
        sourceFilename: extracted.fileName,
        folder: importFolder,
        provider: geminiSettings.provider,
        groqApiKey: geminiSettings.groqApiKey,
        geminiApiKey: geminiSettings.apiKey,
        model: geminiSettings.model ?? ECOS_GEMINI_PRIMARY_MODEL,
      });

      // Étape 3 : 1 ou plusieurs fiches ECOS prêtes !
      setLastAnalysisAiMeta(aiMeta);
      openAnalyzedDrafts(results);
      showToast(
        "success",
        `${results.length} cas ECOS détecté${
          results.length > 1 ? "s" : ""
        } depuis ${extracted.fileName} — dossier « ${importFolder} » (${formatAiModelBadge(aiMeta)}).`
      );
    } catch (err) {
      setAnalysisStage("idle");
      const msg =
        err instanceof Error
          ? err.message
          : "Erreur inattendue lors de l'analyse du document.";
      setAnalysisError(msg);
    }
  };

  // Flux 2 : Analyse d'un texte brut collé (mono ou multi-stations)
  const handleAnalyzeRawText = async (rawText: string) => {
    if (!isAdmin) return;
    if (!importFolder) {
      setAnalysisError(
        "Veuillez sélectionner un sous-dossier de classement avant de lancer l'analyse."
      );
      return;
    }
    setAnalysisError(null);
    setCreatedVrLink(null);
    setExtractionInfo({
      text: rawText,
      fileType: "docx",
      fileName: "Saisie directe",
      fileSizeBytes: rawText.length,
      unitCount: 1,
      unitLabel: "extrait",
      charCount: rawText.length,
    });
    setAnalysisStage("analyzing");
    setLastAnalysisAiMeta(null);

    try {
      const { drafts: results, aiMeta } = await analyzeEcosWithAi({
        extractedText: rawText,
        sourceFilename: "Saisie directe",
        folder: importFolder,
        provider: geminiSettings.provider,
        groqApiKey: geminiSettings.groqApiKey,
        geminiApiKey: geminiSettings.apiKey,
        model: geminiSettings.model ?? ECOS_GEMINI_PRIMARY_MODEL,
      });
      setLastAnalysisAiMeta(aiMeta);
      openAnalyzedDrafts(results);
      showToast(
        "success",
        `${results.length} cas ECOS structuré${
          results.length > 1 ? "s" : ""
        } — dossier « ${importFolder} » (${formatAiModelBadge(aiMeta)}).`
      );
    } catch (err) {
      setAnalysisStage("idle");
      setAnalysisError(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'analyse du texte par l'IA."
      );
    }
  };

  // Flux 3 : Charger un exemple multi-stations (2 cas ECOS) pour tester l'éditeur & le batch insert
  const handleLoadDemo = () => {
    if (!isAdmin) return;
    const targetFolder: EcosCaseFolder = importFolder || "ECOS facultaire";
    if (!importFolder) {
      setImportFolder(targetFolder);
    }
    setAnalysisError(null);
    setCreatedVrLink(null);
    setExtractionInfo(null);
    const demoDrafts = createDemoMultiEcosDrafts(targetFolder);
    openAnalyzedDrafts(demoDrafts);
    showToast(
      "success",
      `Livret d'exemple chargé (${demoDrafts.length} cas ECOS prêts à relire · ${targetFolder}).`
    );
  };

  const handleChangeBatchFolder = (nextFolder: EcosCaseFolder) => {
    if (!isAdmin) return;
    setImportFolder(nextFolder);
    setDrafts((prev) => prev.map((item) => ({ ...item, folder: nextFolder })));
  };

  // Déplacement rapide d'une station ECOS existante vers un autre sous-dossier
  const handleMoveCaseFolder = async (
    targetCase: EcosCase,
    nextFolder: EcosCaseFolder
  ) => {
    if (!isAdmin) return;
    setMovingCaseId(targetCase.id);

    const nextAnalysis = {
      ...((targetCase.ai_analysis ?? {}) as Record<string, unknown>),
      folder: nextFolder,
    };

    try {
      if (isPreviewMode || !supabaseConfigured) {
        const now = new Date().toISOString();
        setCases((prev) =>
          prev.map((c) =>
            c.id === targetCase.id
              ? {
                  ...c,
                  folder: nextFolder,
                  ai_analysis: nextAnalysis,
                  updated_at: now,
                }
              : c
          )
        );
        setDrafts((prev) =>
          prev.map((d) =>
            d.id === targetCase.id ? { ...d, folder: nextFolder } : d
          )
        );
        showToast(
          "success",
          `Station déplacée dans « ${nextFolder} » (aperçu local).`
        );
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      let res = await supabase
        .from("ecos_cases")
        .update({ folder: nextFolder, ai_analysis: nextAnalysis })
        .eq("id", targetCase.id)
        .select("*")
        .single();

      if (res.error && isMissingFolderColumnError(res.error)) {
        res = await supabase
          .from("ecos_cases")
          .update({ ai_analysis: nextAnalysis })
          .eq("id", targetCase.id)
          .select("*")
          .single();
      }

      if (res.error) {
        showToast(
          "error",
          `Impossible de déplacer la station : ${res.error.message}`
        );
        return;
      }

      if (res.data) {
        const updated = {
          ...(res.data as EcosCase),
          folder: nextFolder,
        };
        setCases((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
        setDrafts((prev) =>
          prev.map((d) =>
            d.id === updated.id ? { ...d, folder: nextFolder } : d
          )
        );
      }

      showToast("success", `Station déplacée dans « ${nextFolder} ».`);
    } finally {
      setMovingCaseId(null);
    }
  };

  const handleUpdateActiveDraft = (updated: StructuredEcosDraft) => {
    if (!isAdmin) return;
    setDrafts((prev) =>
      prev.map((item, idx) => (idx === activeDraftIndex ? updated : item))
    );
  };

  const handleToggleSelectKey = (key: string) => {
    setSelectedDraftKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    const allKeys = drafts.map((d, idx) => getDraftKey(d, idx));
    const allChecked = allKeys.every((k) => selectedDraftKeys.has(k));
    setSelectedDraftKeys(allChecked ? new Set() : new Set(allKeys));
  };

  // Enregistrement EN LOT (batch insert) de tous les cas sélectionnés dans `public.ecos_cases`
  const handleBatchSaveSelected = async () => {
    if (!isAdmin) return;
    const selectedEntries = drafts
      .map((draft, idx) => ({
        draft,
        idx,
        key: getDraftKey(draft, idx),
      }))
      .filter((entry) => selectedDraftKeys.has(entry.key));

    if (selectedEntries.length === 0) {
      showToast("error", "Sélectionnez au moins un cas ECOS à enregistrer.");
      return;
    }

    setSavingBatch(true);

    try {
      if (isPreviewMode || !supabaseConfigured) {
        const now = new Date().toISOString();
        const createdBatch: EcosCase[] = [];
        const updatedIds = new Map<number, string>();

        selectedEntries.forEach(({ draft, idx }, offset) => {
          const payload = ecosDraftToDbPayload(draft, {
            userId: "preview-local-user",
            creatorName: currentCreatorName,
            matchedSddId: null,
          });
          if (draft.id) {
            setCases((prev) =>
              prev.map((c) =>
                c.id === draft.id
                  ? ({ ...c, ...payload, updated_at: now } as EcosCase)
                  : c
              )
            );
          } else {
            const newId = `preview-ecos-${Date.now()}-${offset}`;
            updatedIds.set(idx, newId);
            createdBatch.push({
              ...payload,
              id: newId,
              created_at: now,
              updated_at: now,
            } as EcosCase);
          }
        });

        if (createdBatch.length > 0) {
          setCases((prev) => [...createdBatch, ...prev]);
          setDrafts((prev) =>
            prev.map((d, idx) =>
              updatedIds.has(idx) ? { ...d, id: updatedIds.get(idx) } : d
            )
          );
        }

        showToast(
          "success",
          `${selectedEntries.length} cas ECOS enregistrés en lot (aperçu local).`
        );
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      // Résout en une seule requête tous les `sdd_id` correspondants dans `public.ecos_sdd`
      const uniqueSddNumbers = Array.from(
        new Set(
          selectedEntries
            .map((e) => e.draft.sdd_number)
            .filter((n): n is number => typeof n === "number" && n > 0)
        )
      );

      const sddIdByNumber = new Map<number, string>();
      if (uniqueSddNumbers.length > 0) {
        const { data: sddRows } = await supabase
          .from("ecos_sdd")
          .select("id, sdd_number")
          .in("sdd_number", uniqueSddNumbers);

        ((sddRows as Array<{ id: string; sdd_number: number }>) ?? []).forEach(
          (row) => {
            if (!sddIdByNumber.has(row.sdd_number)) {
              sddIdByNumber.set(row.sdd_number, row.id);
            }
          }
        );
      }

      const toInsertEntries = selectedEntries.filter((e) => !e.draft.id);
      const toUpdateEntries = selectedEntries.filter((e) => Boolean(e.draft.id));

      const insertedIdByDraftIdx = new Map<number, string>();
      const newlyInsertedCases: EcosCase[] = [];

      // 1. Batch INSERT en une seule requête Supabase pour tous les nouveaux cas
      if (toInsertEntries.length > 0) {
        const insertPayloads = toInsertEntries.map(({ draft }) =>
          ecosDraftToDbPayload(draft, {
            userId: user?.id ?? null,
            creatorName: currentCreatorName,
            matchedSddId: draft.sdd_number
              ? sddIdByNumber.get(draft.sdd_number) ?? null
              : null,
          })
        );

        let insertRes = await supabase
          .from("ecos_cases")
          .insert(insertPayloads)
          .select("*");

        if (insertRes.error && isMissingFolderColumnError(insertRes.error)) {
          insertRes = await supabase
            .from("ecos_cases")
            .insert(insertPayloads.map((p) => stripTopLevelFolder(p)))
            .select("*");
        }

        const { data, error } = insertRes;

        if (error) {
          showToast(
            "error",
            `Erreur lors de l'enregistrement en lot Supabase : ${error.message}`
          );
          return;
        }

        const insertedRows = (data as EcosCase[]) ?? [];
        insertedRows.forEach((row, i) => {
          const correspondingEntry = toInsertEntries[i];
          if (correspondingEntry) {
            insertedIdByDraftIdx.set(correspondingEntry.idx, row.id);
          }
          newlyInsertedCases.push(row);
        });
      }

      // 2. Mise à jour des cas déjà enregistrés éventuellement cochés
      const updatedCasesMap = new Map<string, EcosCase>();
      for (const { draft } of toUpdateEntries) {
        const payload = ecosDraftToDbPayload(draft, {
          userId: user?.id ?? null,
          creatorName: currentCreatorName,
          matchedSddId: draft.sdd_number
            ? sddIdByNumber.get(draft.sdd_number) ?? null
            : null,
        });

        let updateRes = await supabase
          .from("ecos_cases")
          .update(payload)
          .eq("id", draft.id!)
          .select("*")
          .single();

        if (updateRes.error && isMissingFolderColumnError(updateRes.error)) {
          updateRes = await supabase
            .from("ecos_cases")
            .update(stripTopLevelFolder(payload))
            .eq("id", draft.id!)
            .select("*")
            .single();
        }

        const { data, error } = updateRes;

        if (!error && data) {
          const updated = data as EcosCase;
          updatedCasesMap.set(updated.id, updated);
        }
      }

      // Synchronise les IDs dans les brouillons + la bibliothèque
      if (insertedIdByDraftIdx.size > 0) {
        setDrafts((prev) =>
          prev.map((d, idx) =>
            insertedIdByDraftIdx.has(idx)
              ? { ...d, id: insertedIdByDraftIdx.get(idx) }
              : d
          )
        );
      }

      setCases((prev) => {
        const refreshed = prev.map((c) => updatedCasesMap.get(c.id) ?? c);
        const existingIds = new Set(refreshed.map((c) => c.id));
        const fresh = newlyInsertedCases.filter((c) => !existingIds.has(c.id));
        return [...fresh, ...refreshed];
      });

      showToast(
        "success",
        `${selectedEntries.length} cas ECOS enregistré${
          selectedEntries.length > 1 ? "s" : ""
        } dans la Base ECOS !`
      );
    } finally {
      setSavingBatch(false);
    }
  };

  // Sauvegarde individuelle de la fiche active dans `public.ecos_cases`
  const handleSaveSingleActive = async () => {
    if (!isAdmin || !activeDraft) return;
    setSavingCase(true);

    try {
      if (isPreviewMode || !supabaseConfigured) {
        const now = new Date().toISOString();
        const payload = ecosDraftToDbPayload(activeDraft, {
          userId: "preview-local-user",
          creatorName: currentCreatorName,
          matchedSddId: null,
        });

        if (activeDraft.id) {
          setCases((prev) =>
            prev.map((c) =>
              c.id === activeDraft.id
                ? ({ ...c, ...payload, updated_at: now } as EcosCase)
                : c
            )
          );
          showToast("success", "Fiche ECOS mise à jour (aperçu local).");
        } else {
          const id = `preview-ecos-${Date.now()}`;
          const created = {
            ...payload,
            id,
            created_at: now,
            updated_at: now,
          } as EcosCase;
          setCases((prev) => [created, ...prev]);
          handleUpdateActiveDraft({ ...activeDraft, id });
          showToast(
            "success",
            "Fiche ECOS enregistrée dans la base (aperçu local)."
          );
        }
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      let matchedSddId: string | null = null;
      if (activeDraft.sdd_number) {
        const { data: sddRow } = await supabase
          .from("ecos_sdd")
          .select("id")
          .eq("sdd_number", activeDraft.sdd_number)
          .limit(1)
          .maybeSingle();
        matchedSddId = (sddRow as { id?: string } | null)?.id ?? null;
      }

      const payload = ecosDraftToDbPayload(activeDraft, {
        userId: user?.id ?? null,
        creatorName: currentCreatorName,
        matchedSddId,
      });

      if (activeDraft.id) {
        let updateRes = await supabase
          .from("ecos_cases")
          .update(payload)
          .eq("id", activeDraft.id)
          .select("*")
          .single();

        if (updateRes.error && isMissingFolderColumnError(updateRes.error)) {
          updateRes = await supabase
            .from("ecos_cases")
            .update(stripTopLevelFolder(payload))
            .eq("id", activeDraft.id)
            .select("*")
            .single();
        }

        const { data, error } = updateRes;

        if (error) {
          showToast(
            "error",
            `Erreur lors de la mise à jour Supabase : ${error.message}`
          );
          return;
        }

        if (data) {
          const updated = data as EcosCase;
          setCases((prev) =>
            prev.map((c) => (c.id === updated.id ? updated : c))
          );
        }
        showToast(
          "success",
          `Fiche ECOS mise à jour dans « ${activeDraft.folder} ».`
        );
      } else {
        let insertRes = await supabase
          .from("ecos_cases")
          .insert(payload)
          .select("*")
          .single();

        if (insertRes.error && isMissingFolderColumnError(insertRes.error)) {
          insertRes = await supabase
            .from("ecos_cases")
            .insert(stripTopLevelFolder(payload))
            .select("*")
            .single();
        }

        const { data, error } = insertRes;

        if (error) {
          showToast(
            "error",
            `Erreur lors de l'enregistrement Supabase : ${error.message}`
          );
          return;
        }

        if (data) {
          const created = data as EcosCase;
          setCases((prev) => [created, ...prev]);
          handleUpdateActiveDraft({ ...activeDraft, id: created.id });
        }
        showToast(
          "success",
          `Fiche ECOS enregistrée dans « ${activeDraft.folder} » !`
        );
      }
    } finally {
      setSavingCase(false);
    }
  };

  // Passerelle 1-clic : Créer un scénario VR dans `public.ecos_sdd` à partir de la fiche active
  const handleCreateVrScenario = async () => {
    if (!isAdmin || !activeDraft) return;

    if (!activeDraft.sdd_number) {
      showToast(
        "error",
        "Sélectionnez d'abord une Situation de Départ (SDD) dans la fiche ECOS avant de créer le scénario VR."
      );
      return;
    }

    setCreatingVr(true);
    setCreatedVrLink(null);

    try {
      const sddNum = activeDraft.sdd_number;
      const sddCode = formatSddCode(sddNum);
      const sddTitle = activeDraft.sdd_title || activeDraft.title;

      if (isPreviewMode || !supabaseConfigured) {
        setCreatedVrLink(sddCode);
        showToast(
          "success",
          `Scénario VR prêt pour ${sddCode} (connectez Supabase pour la synchronisation cloud).`
        );
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      const { data: existingRows } = await supabase
        .from("ecos_sdd")
        .select("*")
        .eq("sdd_number", sddNum)
        .neq("vr_status", "archive");

      const normalizedRows = (
        (existingRows as Record<string, unknown>[]) ?? []
      ).map((raw) => {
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
      });

      const takenCompetences = new Set<EcosCompetence>();
      normalizedRows.filter(isActiveVrScenario).forEach((sc) => {
        getItemCompetences(sc).forEach((c) => takenCompetences.add(c));
      });

      const availableComps = activeDraft.competences.filter(
        (c) => !takenCompetences.has(c)
      );

      if (availableComps.length === 0) {
        showToast(
          "error",
          `Les compétences de cette fiche ECOS sont déjà couvertes par un scénario VR existant sur ${sddCode}.`
        );
        return;
      }

      const vrPayload: Record<string, unknown> = {
        sdd_number: sddNum,
        code: sddCode,
        title: sddTitle,
        famille: getSddFamilyByNumber(sddNum),
        competence: availableComps[0],
        competences: availableComps,
        specialties: activeDraft.specialty ? [activeDraft.specialty] : [],
        vr_status: "en_cours_de_creation",
        vr_priority: availableComps.includes("Urgence vitale")
          ? "critique"
          : "haute",
        vr_environment:
          activeDraft.docimology.vr_environment_suggestion ||
          "Box des urgences",
        vr_scenario_summary:
          activeDraft.docimology.vr_pitch || activeDraft.candidate_brief.context,
        created_by: user?.id ?? null,
        created_by_name: currentCreatorName,
        metadata: {
          is_vr_scenario: true,
          competences: availableComps,
          pedagogical_objective:
            activeDraft.docimology.vr_pedagogical_objective ||
            activeDraft.candidate_brief.mission,
          prerequisites: `Basé sur la fiche ECOS « ${activeDraft.title} »`,
          vr_format: "3d_realtime",
          target_headset: "Meta Quest 3",
          estimated_duration_min: activeDraft.duration_minutes || 8,
        },
      };

      const untouchedSeed = normalizedRows.find((r) => !isActiveVrScenario(r));

      let writeRes = untouchedSeed
        ? await supabase
            .from("ecos_sdd")
            .update(vrPayload)
            .eq("id", untouchedSeed.id)
            .select("id")
            .single()
        : await supabase
            .from("ecos_sdd")
            .insert(vrPayload)
            .select("id")
            .single();

      if (writeRes.error) {
        const msg = writeRes.error.message.toLowerCase();
        const fallback = { ...vrPayload };
        let changed = false;
        if (msg.includes("competences")) {
          delete fallback.competences;
          changed = true;
        }
        if (msg.includes("famille")) {
          delete fallback.famille;
          changed = true;
        }
        if (msg.includes("created_by_name")) {
          delete fallback.created_by_name;
          changed = true;
        }
        if (changed) {
          writeRes = untouchedSeed
            ? await supabase
                .from("ecos_sdd")
                .update(fallback)
                .eq("id", untouchedSeed.id)
                .select("id")
                .single()
            : await supabase
                .from("ecos_sdd")
                .insert(fallback)
                .select("id")
                .single();
        }
      }

      if (writeRes.error) {
        showToast(
          "error",
          `Impossible de créer le scénario VR : ${writeRes.error.message}`
        );
        return;
      }

      setCreatedVrLink(sddCode);
      showToast(
        "success",
        `Scénario VR créé pour ${sddCode} (étape « En cours de création ») et attribué à ${currentCreatorName} !`
      );
    } finally {
      setCreatingVr(false);
    }
  };

  // Suppression d'un cas ECOS
  const handleConfirmDelete = async () => {
    if (!isAdmin || !deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);

    try {
      if (isPreviewMode || !supabaseConfigured) {
        setCases((prev) => prev.filter((c) => c.id !== target.id));
        setDrafts((prev) => prev.filter((d) => d.id !== target.id));
        setDeleteTarget(null);
        showToast("success", "Cas ECOS supprimé (aperçu local).");
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      const { error } = await supabase
        .from("ecos_cases")
        .delete()
        .eq("id", target.id);

      if (error) {
        showToast("error", `Erreur suppression : ${error.message}`);
        return;
      }

      setCases((prev) => prev.filter((c) => c.id !== target.id));
      setDrafts((prev) => prev.filter((d) => d.id !== target.id));
      setDeleteTarget(null);
      showToast("success", "Cas ECOS supprimé de Supabase.");
    } finally {
      setDeleting(false);
    }
  };

  const closeEditorSession = () => {
    setDrafts([]);
    setActiveDraftIndex(0);
    setSelectedDraftKeys(new Set());
    setIsBatchReviewSession(false);
    setAnalysisStage("idle");
    setCreatedVrLink(null);
  };

  // Génération IA STECOS (gemini-3.5-flash-lite, prompt système caché)
  const handleGenerateStecosStation = async (
    values: StecosFormSubmitValues
  ) => {
    if (!isAdmin) return;
    setGenerationError(null);
    setGeneratingStation(true);

    try {
      const referenceCases = values.referenceCaseIds
        .map((id) => cases.find((c) => c.id === id))
        .filter((c): c is EcosCase => Boolean(c));

      const station = await generateStecosStationWithGemini({
        provider: geminiSettings.provider,
        groqApiKey: geminiSettings.groqApiKey,
        geminiApiKey: geminiSettings.apiKey,
        geminiModel: geminiSettings.model,
        sddNumber: values.sddNumber,
        primaryCompetence: values.primaryCompetence,
        secondaryCompetence: values.secondaryCompetence,
        specialty: values.specialty,
        additionalContext: values.additionalContext,
        referenceCases,
      });

      setGeneratedStation(station);
      showToast(
        "success",
        `Station ECOS « ${station.informations_et_liens.titre_station} » générée${
          station.aiMeta ? ` (${formatAiModelBadge(station.aiMeta)})` : ""
        } !`
      );
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : "Erreur inattendue lors de la génération de la station ECOS."
      );
    } finally {
      setGeneratingStation(false);
    }
  };

  // Sauvegarde d'une station STECOS générée dans `public.ecos_cases`
  const handleSaveStecosStation = async () => {
    if (!isAdmin || !generatedStation) return;
    setSavingGeneratedStation(true);

    try {
      const supabase = createClient();
      if (!supabase || !supabaseConfigured || isPreviewMode) {
        const now = new Date().toISOString();
        const payload = stecosStationToDbPayload(generatedStation, {
          userId: user?.id ?? null,
          creatorName: currentCreatorName,
          matchedSddId: null,
        });
        const localId =
          generatedStation.savedCaseId || `local-stecos-${Date.now()}`;
        const localRecord = {
          ...payload,
          id: localId,
          created_at: now,
          updated_at: now,
        } as EcosCase;

        setCases((prev) => {
          const exists = prev.some((c) => c.id === localId);
          return exists
            ? prev.map((c) => (c.id === localId ? localRecord : c))
            : [localRecord, ...prev];
        });
        setGeneratedStation((prev) =>
          prev ? { ...prev, savedCaseId: localId } : prev
        );
        showToast("success", "Station STECOS enregistrée (aperçu local).");
        return;
      }

      let matchedSddId: string | null = null;
      const sddNum = generatedStation.informations_et_liens.sdd_numero;
      if (sddNum) {
        const { data: sddRow } = await supabase
          .from("ecos_sdd")
          .select("id")
          .eq("sdd_number", sddNum)
          .limit(1)
          .maybeSingle();
        matchedSddId = (sddRow as { id?: string } | null)?.id ?? null;
      }

      const payload = stecosStationToDbPayload(generatedStation, {
        userId: user?.id ?? null,
        creatorName: currentCreatorName,
        matchedSddId,
      });

      if (generatedStation.savedCaseId) {
        let updateRes = await supabase
          .from("ecos_cases")
          .update(payload)
          .eq("id", generatedStation.savedCaseId)
          .select("*")
          .single();

        if (updateRes.error && isMissingFolderColumnError(updateRes.error)) {
          updateRes = await supabase
            .from("ecos_cases")
            .update(stripTopLevelFolder(payload))
            .eq("id", generatedStation.savedCaseId)
            .select("*")
            .single();
        }

        const { data, error } = updateRes;

        if (error) {
          showToast(
            "error",
            `Erreur lors de la mise à jour Supabase : ${error.message}`
          );
          return;
        }

        if (data) {
          const updated = data as EcosCase;
          setCases((prev) =>
            prev.map((c) => (c.id === updated.id ? updated : c))
          );
        }
        showToast(
          "success",
          `Station ECOS mise à jour dans « ${payload.folder} » !`
        );
      } else {
        let insertRes = await supabase
          .from("ecos_cases")
          .insert(payload)
          .select("*")
          .single();

        if (insertRes.error && isMissingFolderColumnError(insertRes.error)) {
          insertRes = await supabase
            .from("ecos_cases")
            .insert(stripTopLevelFolder(payload))
            .select("*")
            .single();
        }

        const { data, error } = insertRes;

        if (error) {
          showToast(
            "error",
            `Erreur lors de l'enregistrement Supabase : ${error.message}`
          );
          return;
        }

        if (data) {
          const created = data as EcosCase;
          setCases((prev) => [created, ...prev]);
          setGeneratedStation((prev) =>
            prev ? { ...prev, savedCaseId: created.id } : prev
          );
        }
        showToast(
          "success",
          `Station ECOS enregistrée dans « ${payload.folder} » !`
        );
      }
    } finally {
      setSavingGeneratedStation(false);
    }
  };

  const isBusy = analysisStage === "extracting" || analysisStage === "analyzing";

  return (
    <div className="space-y-6">
      {/* Notification Toast */}
      {toast && (
        <div
          role={toast.type === "success" ? "status" : "alert"}
          className={cn(
            "no-print fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-soft backdrop-blur-md",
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

      {/* Barre de sous-onglets Base ECOS & Analyse (Éditeurs & Administrateurs) */}
      {isAdmin && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-2 shadow-card">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Outils Base ECOS & Analyse"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === "import"}
              onClick={() => setWorkspaceTab("import")}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition",
                workspaceTab === "import"
                  ? "bg-[#0B1E36] text-white shadow-sm"
                  : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0B1E36]"
              )}
            >
              <FileUp
                className={cn(
                  "h-4 w-4",
                  workspaceTab === "import"
                    ? "text-[#38BDF8]"
                    : "text-[#64748B]"
                )}
              />
              Importer &amp; Analyser des annales
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === "generate"}
              onClick={() => setWorkspaceTab("generate")}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition",
                workspaceTab === "generate"
                  ? "bg-gradient-to-r from-[#00A3E0] to-[#0284C7] text-white shadow-sm"
                  : "text-[#475569] hover:bg-[#EEF9FE]/70 hover:text-[#0369A1]"
              )}
            >
              <Sparkles
                className={cn(
                  "h-4 w-4",
                  workspaceTab === "generate" ? "text-white" : "text-[#00A3E0]"
                )}
              />
              Générer une station IA
            </button>
          </div>

          <span className="hidden pr-2 text-[11px] font-medium text-[#64748B] md:inline">
            {workspaceTab === "import"
              ? "Import PDF / DOCX / PPTX & structuration multi-stations"
              : "Création guidée d'une station ECOS 8 min (modèle STECOS)"}
          </span>
        </div>
      )}

      {/* =====================================================================
          SOUS-ONGLET 2 : GÉNÉRER UNE STATION IA (STECOS / Groq & Gemini 3.5 Flash-Lite)
      ===================================================================== */}
      {isAdmin && workspaceTab === "generate" && (
        <div className="space-y-6">
          <StecosGeneratorForm
            existingCases={cases}
            isGeminiConfigured={isGeminiConfigured}
            generating={generatingStation}
            error={generationError}
            onGenerate={handleGenerateStecosStation}
          />

          {generatedStation && (
            <StecosStationEditor
              station={generatedStation}
              saving={savingGeneratedStation}
              onChange={setGeneratedStation}
              onSaveToDatabase={handleSaveStecosStation}
              onClose={() => {
                setGeneratedStation(null);
                setGenerationError(null);
              }}
            />
          )}
        </div>
      )}

      {/* =====================================================================
          SOUS-ONGLET 1 : IMPORTATION & ANALYSE D'ANNALES EXISTANTE
      ===================================================================== */}
      {isAdmin && workspaceTab === "import" && (
        <EcosUploadDropzone
          disabled={isBusy}
          selectedFolder={importFolder}
          onSelectFolder={setImportFolder}
          onSelectFile={(file) => void handleSelectFile(file)}
          onAnalyzeRawText={(txt) => void handleAnalyzeRawText(txt)}
          onLoadDemo={handleLoadDemo}
        />
      )}

      {/* Erreur d'extraction ou d'analyse Gemini */}
      {isAdmin && workspaceTab === "import" && analysisError && (
        <div
          role="alert"
          className="no-print flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <div>
            <p className="font-semibold">
              Impossible de finaliser l&apos;analyse
            </p>
            <p className="mt-0.5">{analysisError}</p>
          </div>
        </div>
      )}

      {/* Stepper animé 3 étapes (Admin uniquement) */}
      {isAdmin && workspaceTab === "import" && (
        <AnalysisStepper
          stage={analysisStage}
          extractionInfo={extractionInfo}
          modelName={
            effectiveProvider === "groq"
              ? `Groq · ${GROQ_PRIMARY_MODEL}`
              : `Google Gemini · ${ECOS_GEMINI_PRIMARY_MODEL}`
          }
          aiMeta={lastAnalysisAiMeta}
          detectedCount={drafts.length}
        />
      )}

      {/* Annotation visible en cas de bascule sur Groq lors de l'analyse ECOS */}
      {isAdmin &&
        workspaceTab === "import" &&
        analysisStage === "ready" &&
        lastAnalysisAiMeta?.fallbackUsed && (
          <AiFallbackNotice meta={lastAnalysisAiMeta} />
        )}

      {/* Panneau récapitulatif multi-cas avec cases à cocher & enregistrement en lot (Admin uniquement) */}
      {isAdmin &&
        workspaceTab === "import" &&
        isBatchReviewSession &&
        drafts.length > 0 && (
          <MultiEcosReviewPanel
            drafts={drafts}
            activeIndex={activeDraftIndex}
            selectedKeys={selectedDraftKeys}
            savingBatch={savingBatch}
            onSelectActiveIndex={(idx) => {
              setActiveDraftIndex(idx);
              setCreatedVrLink(null);
            }}
            onToggleSelectKey={handleToggleSelectKey}
            onToggleSelectAll={handleToggleSelectAll}
            onChangeBatchFolder={handleChangeBatchFolder}
            onBatchSave={handleBatchSaveSelected}
            onDismissBatch={closeEditorSession}
          />
        )}

      {/* Bannière de confirmation après création d'un scénario VR */}
      {isAdmin && workspaceTab === "import" && createdVrLink && (
        <div className="no-print flex flex-col gap-3 rounded-2xl border border-[#00A3E0]/30 bg-gradient-to-r from-[#EEF9FE] via-white to-[#FDF2F6]/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#0B1E36]">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span>
              Scénario VR <strong>{createdVrLink}</strong> créé et ajouté dans
              la colonne « En cours de création » de votre pipeline VR !
            </span>
          </div>
          <Link
            href="/vr-production"
            className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
          >
            Voir dans Référentiel &amp; Production VR
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Vue résultat / Éditeur de la fiche ECOS active */}
      {activeDraft && (workspaceTab === "import" || !isAdmin) && (
        <EcosCaseEditor
          draft={activeDraft}
          readOnly={!isAdmin}
          onChange={handleUpdateActiveDraft}
          onSaveToDatabase={handleSaveSingleActive}
          onCreateVrScenario={handleCreateVrScenario}
          onOpenStecosEditor={
            isAdmin && activeSavedStecosStation
              ? () => {
                  setGeneratedStation(activeSavedStecosStation);
                  setWorkspaceTab("generate");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              : undefined
          }
          onClose={closeEditorSession}
          saving={savingCase}
          creatingVr={creatingVr}
        />
      )}

      {/* Moteur de recherche & Bibliothèque des cas ECOS existants */}
      <EcosCasesLibrary
        cases={cases}
        loading={loadingCases}
        readOnly={!isAdmin}
        getCreatorName={getCreatorName}
        onMoveFolder={isAdmin ? handleMoveCaseFolder : undefined}
        movingCaseId={movingCaseId}
        assignmentsByCaseId={assignmentsByCaseId}
        myAssignedCaseIds={myAssignedCaseIds}
        profilesById={profilesById}
        currentUserId={user?.id ?? null}
        canAssign={isSuperAdmin}
        onOpenAssign={(c) =>
          setAssignTarget({
            scenarioId: c.id,
            scenarioType: "ecos_case",
            code: c.sdd_codes?.[0],
            title: c.title,
          })
        }
        onOpenCase={(draft) => {
          setWorkspaceTab("import");
          setDrafts([draft]);
          setActiveDraftIndex(0);
          setSelectedDraftKeys(new Set([getDraftKey(draft, 0)]));
          setIsBatchReviewSession(false);
          setAnalysisStage("ready");
          setCreatedVrLink(null);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onDeleteCase={(c) => {
          if (isAdmin) setDeleteTarget(c);
        }}
      />

      {/* Modale d'attribution de station ECOS (Super-Admin exclusif) */}
      {isSuperAdmin && (
        <ScenarioAssignModal
          target={assignTarget}
          assignments={
            assignTarget
              ? assignmentsByCaseId[assignTarget.scenarioId] ?? []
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
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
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
                  Supprimer cette fiche ECOS ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Vous allez supprimer définitivement{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    « {deleteTarget.title} »
                  </strong>{" "}
                  de la Base ECOS.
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
