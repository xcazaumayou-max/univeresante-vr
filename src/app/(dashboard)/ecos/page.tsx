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
  createPendingMediaDraftsFromExtracted,
  validateSelectedMediaDrafts,
  type PendingEcosMediaDraft,
} from "@/lib/ecos/media-extractor";
import {
  fetchMediathequeFolders,
  uploadAndLinkSelectedEcosImages,
} from "@/lib/ecos/ecos-media-service";
import { CLINICAL_MEDIA_MODALITIES } from "@/types/database";
import {
  analyzeEcosWithAi,
  createDemoMultiEcosStations,
  ECOS_GEMINI_PRIMARY_MODEL,
} from "@/lib/ecos/gemini-analyzer";
import {
  formatAiModelBadge,
  GROQ_PRIMARY_MODEL,
  type AiExecutionMeta,
} from "@/lib/ai/provider";
import { AiFallbackNotice } from "@/components/ai/AiFallbackNotice";
import { formatSddCode } from "@/lib/vr-production/constants";
import type { ProfileSummary } from "@/lib/vr-production/sdd-referentiel";
import { EcosUploadDropzone } from "@/components/ecos/EcosUploadDropzone";
import {
  AnalysisStepper,
  type AnalysisStage,
} from "@/components/ecos/AnalysisStepper";
import {
  getStationKey,
  MultiEcosReviewPanel,
} from "@/components/ecos/MultiEcosReviewPanel";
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
  ecosCaseToStecosStation,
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

  // Session d'édition unifiée multi-stations (import document ou ouverture depuis la bibliothèque)
  const [importedStations, setImportedStations] = useState<StecosStation[]>([]);
  const [activeStationIndex, setActiveStationIndex] = useState(0);
  const [selectedStationKeys, setSelectedStationKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [isBatchReviewSession, setIsBatchReviewSession] = useState(false);

  // Images extraites du document (.docx/.pptx) ou ajoutées manuellement + dossiers Médiathèque
  const [mediathequeFolders, setMediathequeFolders] = useState<string[]>([
    ...CLINICAL_MEDIA_MODALITIES,
  ]);
  const [pendingImportImages, setPendingImportImages] = useState<
    PendingEcosMediaDraft[]
  >([]);
  const [pendingGeneratedImages, setPendingGeneratedImages] = useState<
    PendingEcosMediaDraft[]
  >([]);
  const [linkedMediaRefreshKey, setLinkedMediaRefreshKey] = useState(0);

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

  const activeImportedStation = importedStations[activeStationIndex] ?? null;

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
    void fetchMediathequeFolders().then(setMediathequeFolders);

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

  const replacePendingImportImages = useCallback(
    (next: PendingEcosMediaDraft[]) => {
      setPendingImportImages((prev) => {
        const nextIds = new Set(next.map((item) => item.id));
        prev.forEach((item) => {
          if (!nextIds.has(item.id)) {
            URL.revokeObjectURL(item.previewUrl);
          }
        });
        return next;
      });
    },
    []
  );

  const replacePendingGeneratedImages = useCallback(
    (next: PendingEcosMediaDraft[]) => {
      setPendingGeneratedImages((prev) => {
        const nextIds = new Set(next.map((item) => item.id));
        prev.forEach((item) => {
          if (!nextIds.has(item.id)) {
            URL.revokeObjectURL(item.previewUrl);
          }
        });
        return next;
      });
    },
    []
  );

  const openAnalyzedStations = (nextStations: StecosStation[]) => {
    setImportedStations(nextStations);
    setActiveStationIndex(0);
    setSelectedStationKeys(
      new Set(nextStations.map((s, idx) => getStationKey(s, idx)))
    );
    setIsBatchReviewSession(true);
    setAnalysisStage("ready");
  };

  // Flux 1 : Extraction & analyse stricte d'un fichier (.pdf / .docx / .pptx) — format unifié STECOS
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
    replacePendingImportImages([]);
    setAnalysisStage("extracting");

    try {
      // Étape 1 : Extraction locale 100 % navigateur (tableaux | + images word/media ou ppt/media)
      const extracted = await extractDocumentTextLocally(file);
      setExtractionInfo(extracted);

      // Étape 2 : Extraction exhaustive zéro-invention via le service IA unifié
      setAnalysisStage("analyzing");
      setLastAnalysisAiMeta(null);
      const { stations: results, aiMeta } = await analyzeEcosWithAi({
        extractedText: extracted.text,
        sourceFilename: extracted.fileName,
        folder: importFolder,
        provider: geminiSettings.provider,
        groqApiKey: geminiSettings.groqApiKey,
        geminiApiKey: geminiSettings.apiKey,
        model: geminiSettings.model ?? ECOS_GEMINI_PRIMARY_MODEL,
      });

      // Étape 3 : Prépare les vignettes d'images extraites (décochées par défaut)
      const freshFolders = await fetchMediathequeFolders();
      setMediathequeFolders(freshFolders);
      if (extracted.extractedImages.length > 0) {
        const drafts = createPendingMediaDraftsFromExtracted(
          extracted.extractedImages,
          {
            stationTitle: results[0]?.informations_et_liens.titre_station,
            defaultFolder: freshFolders[0] ?? "Biologie",
          }
        );
        replacePendingImportImages(drafts);
      }

      // Étape 4 : 1 ou plusieurs stations ECOS complètes prêtes à relire !
      setLastAnalysisAiMeta(aiMeta);
      openAnalyzedStations(results);
      const imgSuffix =
        extracted.extractedImages.length > 0
          ? ` · ${extracted.extractedImages.length} image${
              extracted.extractedImages.length > 1 ? "s" : ""
            } détectée${extracted.extractedImages.length > 1 ? "s" : ""} (à sélectionner)`
          : "";
      showToast(
        "success",
        `${results.length} station${results.length > 1 ? "s" : ""} ECOS extraite${
          results.length > 1 ? "s" : ""
        } depuis ${extracted.fileName} — dossier « ${importFolder} »${imgSuffix} (${formatAiModelBadge(aiMeta)}).`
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

  // Flux 2 : Extraction d'un texte brut collé (mono ou multi-stations)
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
    replacePendingImportImages([]);
    setExtractionInfo({
      text: rawText,
      fileType: "docx",
      fileName: "Saisie directe",
      fileSizeBytes: rawText.length,
      unitCount: 1,
      unitLabel: "extrait",
      charCount: rawText.length,
      extractedImages: [],
    });
    setAnalysisStage("analyzing");
    setLastAnalysisAiMeta(null);

    try {
      const { stations: results, aiMeta } = await analyzeEcosWithAi({
        extractedText: rawText,
        sourceFilename: "Saisie directe",
        folder: importFolder,
        provider: geminiSettings.provider,
        groqApiKey: geminiSettings.groqApiKey,
        geminiApiKey: geminiSettings.apiKey,
        model: geminiSettings.model ?? ECOS_GEMINI_PRIMARY_MODEL,
      });
      setLastAnalysisAiMeta(aiMeta);
      openAnalyzedStations(results);
      showToast(
        "success",
        `${results.length} station${results.length > 1 ? "s" : ""} ECOS structurée${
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

  // Flux 3 : Charger un exemple multi-stations (2 stations ECOS facultaires complètes)
  const handleLoadDemo = () => {
    if (!isAdmin) return;
    const targetFolder: EcosCaseFolder = importFolder || "ECOS facultaire";
    if (!importFolder) {
      setImportFolder(targetFolder);
    }
    setAnalysisError(null);
    setCreatedVrLink(null);
    setExtractionInfo(null);
    replacePendingImportImages([]);
    const demoStations = createDemoMultiEcosStations(targetFolder);
    openAnalyzedStations(demoStations);
    showToast(
      "success",
      `Livret d'exemple chargé (${demoStations.length} stations ECOS prêtes à relire · ${targetFolder}).`
    );
  };

  const handleChangeBatchFolder = (nextFolder: EcosCaseFolder) => {
    if (!isAdmin) return;
    setImportFolder(nextFolder);
    setImportedStations((prev) =>
      prev.map((item) => ({ ...item, folder: nextFolder }))
    );
  };

  // Déplacement rapide d'une station ECOS existante vers un autre sous-dossier
  const handleMoveCaseFolder = async (
    targetCase: EcosCase,
    nextFolder: EcosCaseFolder
  ) => {
    if (!isAdmin) return;
    setMovingCaseId(targetCase.id);

    const existingAnalysis = (targetCase.ai_analysis ?? {}) as Record<
      string,
      unknown
    >;
    const existingStecos = existingAnalysis.stecos_station;
    const nextAnalysis: Record<string, unknown> = {
      ...existingAnalysis,
      folder: nextFolder,
      ...(existingStecos && typeof existingStecos === "object"
        ? {
            stecos_station: {
              ...(existingStecos as Record<string, unknown>),
              folder: nextFolder,
            },
          }
        : {}),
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
        setImportedStations((prev) =>
          prev.map((s) =>
            s.savedCaseId === targetCase.id ? { ...s, folder: nextFolder } : s
          )
        );
        setGeneratedStation((prev) =>
          prev && prev.savedCaseId === targetCase.id
            ? { ...prev, folder: nextFolder }
            : prev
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
        setImportedStations((prev) =>
          prev.map((s) =>
            s.savedCaseId === updated.id ? { ...s, folder: nextFolder } : s
          )
        );
        setGeneratedStation((prev) =>
          prev && prev.savedCaseId === updated.id
            ? { ...prev, folder: nextFolder }
            : prev
        );
      }

      showToast("success", `Station déplacée dans « ${nextFolder} ».`);
    } finally {
      setMovingCaseId(null);
    }
  };

  const handleUpdateActiveImportedStation = (updated: StecosStation) => {
    if (!isAdmin) return;
    setImportedStations((prev) =>
      prev.map((item, idx) => (idx === activeStationIndex ? updated : item))
    );
  };

  const handleToggleSelectKey = (key: string) => {
    setSelectedStationKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    const allKeys = importedStations.map((s, idx) => getStationKey(s, idx));
    const allChecked = allKeys.every((k) => selectedStationKeys.has(k));
    setSelectedStationKeys(allChecked ? new Set() : new Set(allKeys));
  };

  // Traite et associe uniquement les images cochées (compression WebP 2400px / 0.92 + Médiathèque + ecos_media_links)
  const syncCheckedImagesForCase = async (params: {
    ecosCaseId: string;
    station: StecosStation;
    matchedSddId: string | null;
    drafts: PendingEcosMediaDraft[];
    replaceDrafts: (next: PendingEcosMediaDraft[]) => void;
  }): Promise<{ uploadedCount: number; warnings: string[] }> => {
    const selected = params.drafts.filter((d) => d.selected);
    if (selected.length === 0) {
      return { uploadedCount: 0, warnings: [] };
    }

    const info = params.station.informations_et_liens;
    const res = await uploadAndLinkSelectedEcosImages({
      ecosCaseId: params.ecosCaseId,
      selectedImages: selected,
      specialty: info.specialite || "Médecine Générale",
      sddNumber: info.sdd_numero > 0 ? info.sdd_numero : null,
      sddCode: info.sdd_code || (info.sdd_numero > 0 ? formatSddCode(info.sdd_numero) : null),
      sddTitle: info.sdd_intitule || null,
      sddId: params.matchedSddId,
      userId: user?.id ?? null,
      creatorName: currentCreatorName,
      isPreviewMode,
      supabaseConfigured,
    });

    if (res.uploadedDraftIds.length > 0) {
      const doneSet = new Set(res.uploadedDraftIds);
      params.replaceDrafts(params.drafts.filter((d) => !doneSet.has(d.id)));
      setLinkedMediaRefreshKey((k) => k + 1);
      void fetchMediathequeFolders().then(setMediathequeFolders);
    }

    return {
      uploadedCount: res.uploaded.length,
      warnings: res.warnings,
    };
  };

  // Enregistrement EN LOT (batch insert) de toutes les stations sélectionnées dans `public.ecos_cases`
  const handleBatchSaveSelected = async () => {
    if (!isAdmin) return;
    const selectedEntries = importedStations
      .map((station, idx) => ({
        station,
        idx,
        key: getStationKey(station, idx),
      }))
      .filter((entry) => selectedStationKeys.has(entry.key));

    if (selectedEntries.length === 0) {
      showToast("error", "Sélectionnez au moins une station ECOS à enregistrer.");
      return;
    }

    const mediaValidation = validateSelectedMediaDrafts(pendingImportImages);
    if (!mediaValidation.valid) {
      showToast("error", mediaValidation.error);
      return;
    }

    setSavingBatch(true);

    try {
      if (isPreviewMode || !supabaseConfigured) {
        const now = new Date().toISOString();
        const createdBatch: EcosCase[] = [];
        const updatedIds = new Map<number, string>();

        selectedEntries.forEach(({ station, idx }, offset) => {
          const payload = stecosStationToDbPayload(station, {
            userId: "preview-local-user",
            creatorName: currentCreatorName,
            matchedSddId: null,
          });
          if (station.savedCaseId) {
            setCases((prev) =>
              prev.map((c) =>
                c.id === station.savedCaseId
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
          setImportedStations((prev) =>
            prev.map((s, idx) =>
              updatedIds.has(idx)
                ? { ...s, savedCaseId: updatedIds.get(idx) }
                : s
            )
          );
        }

        showToast(
          "success",
          `${selectedEntries.length} station${
            selectedEntries.length > 1 ? "s" : ""
          } ECOS enregistrée${selectedEntries.length > 1 ? "s" : ""} en lot (aperçu local).`
        );
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      // Résout en une seule requête tous les `sdd_id` correspondants dans `public.ecos_sdd`
      const uniqueSddNumbers = Array.from(
        new Set(
          selectedEntries
            .map((e) => e.station.informations_et_liens.sdd_numero)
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

      const toInsertEntries = selectedEntries.filter(
        (e) => !e.station.savedCaseId
      );
      const toUpdateEntries = selectedEntries.filter((e) =>
        Boolean(e.station.savedCaseId)
      );

      const insertedIdByIdx = new Map<number, string>();
      const newlyInsertedCases: EcosCase[] = [];

      // 1. Batch INSERT en une seule requête Supabase
      if (toInsertEntries.length > 0) {
        const insertPayloads = toInsertEntries.map(({ station }) => {
          const sddNum = station.informations_et_liens.sdd_numero;
          return stecosStationToDbPayload(station, {
            userId: user?.id ?? null,
            creatorName: currentCreatorName,
            matchedSddId:
              sddNum > 0 ? sddIdByNumber.get(sddNum) ?? null : null,
          });
        });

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
            insertedIdByIdx.set(correspondingEntry.idx, row.id);
          }
          newlyInsertedCases.push(row);
        });
      }

      // 2. Mise à jour des stations déjà enregistrées éventuellement cochées
      const updatedCasesMap = new Map<string, EcosCase>();
      for (const { station } of toUpdateEntries) {
        const sddNum = station.informations_et_liens.sdd_numero;
        const payload = stecosStationToDbPayload(station, {
          userId: user?.id ?? null,
          creatorName: currentCreatorName,
          matchedSddId: sddNum > 0 ? sddIdByNumber.get(sddNum) ?? null : null,
        });

        let updateRes = await supabase
          .from("ecos_cases")
          .update(payload)
          .eq("id", station.savedCaseId!)
          .select("*")
          .single();

        if (updateRes.error && isMissingFolderColumnError(updateRes.error)) {
          updateRes = await supabase
            .from("ecos_cases")
            .update(stripTopLevelFolder(payload))
            .eq("id", station.savedCaseId!)
            .select("*")
            .single();
        }

        const { data, error } = updateRes;

        if (!error && data) {
          const updated = data as EcosCase;
          updatedCasesMap.set(updated.id, updated);
        }
      }

      if (insertedIdByIdx.size > 0) {
        setImportedStations((prev) =>
          prev.map((s, idx) =>
            insertedIdByIdx.has(idx)
              ? { ...s, savedCaseId: insertedIdByIdx.get(idx) }
              : s
          )
        );
      }

      setCases((prev) => {
        const refreshed = prev.map((c) => updatedCasesMap.get(c.id) ?? c);
        const existingIds = new Set(refreshed.map((c) => c.id));
        const fresh = newlyInsertedCases.filter((c) => !existingIds.has(c.id));
        return [...fresh, ...refreshed];
      });

      // Associe les éventuelles images cochées à la station active (ou première station sauvegardée)
      let mediaSuffix = "";
      if (mediaValidation.selected.length > 0) {
        const activeEntry =
          selectedEntries.find((e) => e.idx === activeStationIndex) ??
          selectedEntries[0];
        const targetCaseId =
          activeEntry.station.savedCaseId ??
          insertedIdByIdx.get(activeEntry.idx) ??
          null;
        if (targetCaseId) {
          const sddNum = activeEntry.station.informations_et_liens.sdd_numero;
          const mediaRes = await syncCheckedImagesForCase({
            ecosCaseId: targetCaseId,
            station: activeEntry.station,
            matchedSddId:
              sddNum > 0 ? sddIdByNumber.get(sddNum) ?? null : null,
            drafts: pendingImportImages,
            replaceDrafts: replacePendingImportImages,
          });
          if (mediaRes.uploadedCount > 0) {
            mediaSuffix = ` + ${mediaRes.uploadedCount} image${
              mediaRes.uploadedCount > 1 ? "s" : ""
            } ajoutée${mediaRes.uploadedCount > 1 ? "s" : ""} à la Médiathèque`;
          }
          if (mediaRes.warnings.length > 0) {
            showToast("error", mediaRes.warnings[0]);
            return;
          }
        }
      }

      showToast(
        "success",
        `${selectedEntries.length} station${
          selectedEntries.length > 1 ? "s" : ""
        } ECOS enregistrée${selectedEntries.length > 1 ? "s" : ""} dans la Base ECOS${mediaSuffix} !`
      );
    } finally {
      setSavingBatch(false);
    }
  };

  // Sauvegarde individuelle de la station active dans `public.ecos_cases`
  const handleSaveSingleActive = async () => {
    if (!isAdmin || !activeImportedStation) return;

    const mediaValidation = validateSelectedMediaDrafts(pendingImportImages);
    if (!mediaValidation.valid) {
      showToast("error", mediaValidation.error);
      return;
    }

    setSavingCase(true);

    try {
      const targetFolder = activeImportedStation.folder ?? "ECOS facultaire";

      if (isPreviewMode || !supabaseConfigured) {
        const now = new Date().toISOString();
        const payload = stecosStationToDbPayload(activeImportedStation, {
          userId: "preview-local-user",
          creatorName: currentCreatorName,
          matchedSddId: null,
        });

        let previewCaseId = activeImportedStation.savedCaseId ?? "";
        const wasUpdate = Boolean(activeImportedStation.savedCaseId);
        if (wasUpdate) {
          setCases((prev) =>
            prev.map((c) =>
              c.id === activeImportedStation.savedCaseId
                ? ({ ...c, ...payload, updated_at: now } as EcosCase)
                : c
            )
          );
        } else {
          previewCaseId = `preview-ecos-${Date.now()}`;
          const created = {
            ...payload,
            id: previewCaseId,
            created_at: now,
            updated_at: now,
          } as EcosCase;
          setCases((prev) => [created, ...prev]);
          handleUpdateActiveImportedStation({
            ...activeImportedStation,
            savedCaseId: previewCaseId,
          });
        }

        const mediaRes = await syncCheckedImagesForCase({
          ecosCaseId: previewCaseId,
          station: activeImportedStation,
          matchedSddId: null,
          drafts: pendingImportImages,
          replaceDrafts: replacePendingImportImages,
        });
        const imgPart =
          mediaRes.uploadedCount > 0
            ? ` + ${mediaRes.uploadedCount} image${mediaRes.uploadedCount > 1 ? "s" : ""} WebP`
            : "";
        showToast(
          "success",
          `Fiche ECOS ${wasUpdate ? "mise à jour" : "enregistrée"} dans « ${targetFolder} »${imgPart} (aperçu local).`
        );
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      let matchedSddId: string | null = null;
      const sddNum = activeImportedStation.informations_et_liens.sdd_numero;
      if (sddNum > 0) {
        const { data: sddRow } = await supabase
          .from("ecos_sdd")
          .select("id")
          .eq("sdd_number", sddNum)
          .limit(1)
          .maybeSingle();
        matchedSddId = (sddRow as { id?: string } | null)?.id ?? null;
      }

      const payload = stecosStationToDbPayload(activeImportedStation, {
        userId: user?.id ?? null,
        creatorName: currentCreatorName,
        matchedSddId,
      });

      if (activeImportedStation.savedCaseId) {
        let updateRes = await supabase
          .from("ecos_cases")
          .update(payload)
          .eq("id", activeImportedStation.savedCaseId)
          .select("*")
          .single();

        if (updateRes.error && isMissingFolderColumnError(updateRes.error)) {
          updateRes = await supabase
            .from("ecos_cases")
            .update(stripTopLevelFolder(payload))
            .eq("id", activeImportedStation.savedCaseId)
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

        const mediaRes = await syncCheckedImagesForCase({
          ecosCaseId: activeImportedStation.savedCaseId,
          station: activeImportedStation,
          matchedSddId,
          drafts: pendingImportImages,
          replaceDrafts: replacePendingImportImages,
        });
        if (mediaRes.warnings.length > 0) {
          showToast("error", mediaRes.warnings[0]);
          return;
        }
        const imgPart =
          mediaRes.uploadedCount > 0
            ? ` + ${mediaRes.uploadedCount} image${mediaRes.uploadedCount > 1 ? "s" : ""} classée${mediaRes.uploadedCount > 1 ? "s" : ""} dans la Médiathèque`
            : "";
        showToast(
          "success",
          `Fiche ECOS mise à jour dans « ${payload.folder} »${imgPart}.`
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

        let createdId: string | null = null;
        if (data) {
          const created = data as EcosCase;
          createdId = created.id;
          setCases((prev) => [created, ...prev]);
          handleUpdateActiveImportedStation({
            ...activeImportedStation,
            savedCaseId: created.id,
          });
        }

        let imgPart = "";
        if (createdId) {
          const mediaRes = await syncCheckedImagesForCase({
            ecosCaseId: createdId,
            station: activeImportedStation,
            matchedSddId,
            drafts: pendingImportImages,
            replaceDrafts: replacePendingImportImages,
          });
          if (mediaRes.warnings.length > 0) {
            showToast("error", mediaRes.warnings[0]);
            return;
          }
          if (mediaRes.uploadedCount > 0) {
            imgPart = ` + ${mediaRes.uploadedCount} image${mediaRes.uploadedCount > 1 ? "s" : ""} classée${mediaRes.uploadedCount > 1 ? "s" : ""} dans la Médiathèque`;
          }
        }

        showToast(
          "success",
          `Fiche ECOS enregistrée dans « ${payload.folder} »${imgPart} !`
        );
      }
    } finally {
      setSavingCase(false);
    }
  };

  // Passerelle 1-clic : Créer un scénario VR dans `public.ecos_sdd` à partir de la station active
  const handleCreateVrScenario = async () => {
    if (!isAdmin || !activeImportedStation) return;

    const info = activeImportedStation.informations_et_liens;
    if (!info.sdd_numero || info.sdd_numero <= 0) {
      showToast(
        "error",
        "Sélectionnez d'abord une Situation de Départ (SDD) dans « 1. Informations & Liens » avant de créer le scénario VR."
      );
      return;
    }

    setCreatingVr(true);
    setCreatedVrLink(null);

    try {
      const sddNum = info.sdd_numero;
      const sddCode = formatSddCode(sddNum);
      const sddTitle = info.sdd_intitule || info.titre_station;
      const stationCompetences: EcosCompetence[] = info.domaine_secondaire
        ? [info.domaine_principal, info.domaine_secondaire]
        : [info.domaine_principal];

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

      const availableComps = stationCompetences.filter(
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
        specialties: info.specialite ? [info.specialite] : [],
        vr_status: "en_cours_de_creation",
        vr_priority: availableComps.includes("Urgence vitale")
          ? "critique"
          : "haute",
        vr_environment:
          info.lieu_de_soins ||
          activeImportedStation.synopsis.etudiant.lieu ||
          "Box des urgences",
        vr_scenario_summary:
          activeImportedStation.synopsis.examinateur.explication_scenario ||
          activeImportedStation.synopsis.etudiant.contexte_clinique,
        created_by: user?.id ?? null,
        created_by_name: currentCreatorName,
        metadata: {
          is_vr_scenario: true,
          competences: availableComps,
          pedagogical_objective:
            activeImportedStation.synopsis.etudiant.consignes_vous_devez.join(
              " · "
            ),
          prerequisites: `Basé sur la fiche ECOS « ${info.titre_station} »`,
          vr_format: "3d_realtime",
          target_headset: "Meta Quest 3",
          estimated_duration_min: activeImportedStation.duration_minutes || 8,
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
        setImportedStations((prev) =>
          prev.filter((s) => s.savedCaseId !== target.id)
        );
        setGeneratedStation((prev) =>
          prev && prev.savedCaseId === target.id ? null : prev
        );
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
      setImportedStations((prev) =>
        prev.filter((s) => s.savedCaseId !== target.id)
      );
      setGeneratedStation((prev) =>
        prev && prev.savedCaseId === target.id ? null : prev
      );
      setDeleteTarget(null);
      showToast("success", "Cas ECOS supprimé de Supabase.");
    } finally {
      setDeleting(false);
    }
  };

  const closeEditorSession = () => {
    setImportedStations([]);
    setActiveStationIndex(0);
    setSelectedStationKeys(new Set());
    setIsBatchReviewSession(false);
    setAnalysisStage("idle");
    setCreatedVrLink(null);
    replacePendingImportImages([]);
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

    const mediaValidation = validateSelectedMediaDrafts(pendingGeneratedImages);
    if (!mediaValidation.valid) {
      showToast("error", mediaValidation.error);
      return;
    }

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
        const mediaRes = await syncCheckedImagesForCase({
          ecosCaseId: localId,
          station: generatedStation,
          matchedSddId: null,
          drafts: pendingGeneratedImages,
          replaceDrafts: replacePendingGeneratedImages,
        });
        const imgPart =
          mediaRes.uploadedCount > 0
            ? ` + ${mediaRes.uploadedCount} image${mediaRes.uploadedCount > 1 ? "s" : ""} WebP`
            : "";
        showToast(
          "success",
          `Station STECOS enregistrée${imgPart} (aperçu local).`
        );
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

        const mediaRes = await syncCheckedImagesForCase({
          ecosCaseId: generatedStation.savedCaseId,
          station: generatedStation,
          matchedSddId,
          drafts: pendingGeneratedImages,
          replaceDrafts: replacePendingGeneratedImages,
        });
        if (mediaRes.warnings.length > 0) {
          showToast("error", mediaRes.warnings[0]);
          return;
        }
        const imgPart =
          mediaRes.uploadedCount > 0
            ? ` + ${mediaRes.uploadedCount} image${mediaRes.uploadedCount > 1 ? "s" : ""} classée${mediaRes.uploadedCount > 1 ? "s" : ""} dans la Médiathèque`
            : "";
        showToast(
          "success",
          `Station ECOS mise à jour dans « ${payload.folder} »${imgPart} !`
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

        let createdId: string | null = null;
        if (data) {
          const created = data as EcosCase;
          createdId = created.id;
          setCases((prev) => [created, ...prev]);
          setGeneratedStation((prev) =>
            prev ? { ...prev, savedCaseId: created.id } : prev
          );
        }

        let imgPart = "";
        if (createdId) {
          const mediaRes = await syncCheckedImagesForCase({
            ecosCaseId: createdId,
            station: generatedStation,
            matchedSddId,
            drafts: pendingGeneratedImages,
            replaceDrafts: replacePendingGeneratedImages,
          });
          if (mediaRes.warnings.length > 0) {
            showToast("error", mediaRes.warnings[0]);
            return;
          }
          if (mediaRes.uploadedCount > 0) {
            imgPart = ` + ${mediaRes.uploadedCount} image${mediaRes.uploadedCount > 1 ? "s" : ""} classée${mediaRes.uploadedCount > 1 ? "s" : ""} dans la Médiathèque`;
          }
        }

        showToast(
          "success",
          `Station ECOS enregistrée dans « ${payload.folder} »${imgPart} !`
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
              pendingImages={pendingGeneratedImages}
              availableMediaFolders={mediathequeFolders}
              onChangePendingImages={replacePendingGeneratedImages}
              linkedMediaRefreshKey={linkedMediaRefreshKey}
              onChange={setGeneratedStation}
              onSaveToDatabase={handleSaveStecosStation}
              onClose={() => {
                setGeneratedStation(null);
                setGenerationError(null);
                replacePendingGeneratedImages([]);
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
          detectedCount={importedStations.length}
        />
      )}

      {/* Annotation visible en cas de bascule sur Groq lors de l'analyse ECOS */}
      {isAdmin &&
        workspaceTab === "import" &&
        analysisStage === "ready" &&
        lastAnalysisAiMeta?.fallbackUsed && (
          <AiFallbackNotice meta={lastAnalysisAiMeta} />
        )}

      {/* Panneau récapitulatif multi-stations avec cases à cocher & enregistrement en lot (Admin uniquement) */}
      {isAdmin &&
        workspaceTab === "import" &&
        isBatchReviewSession &&
        importedStations.length > 0 && (
          <MultiEcosReviewPanel
            stations={importedStations}
            activeIndex={activeStationIndex}
            selectedKeys={selectedStationKeys}
            savingBatch={savingBatch}
            onSelectActiveIndex={(idx) => {
              setActiveStationIndex(idx);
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

      {/* Vue unifiée d'affichage & édition (même composant STECOS pour importés et IA) */}
      {activeImportedStation && (workspaceTab === "import" || !isAdmin) && (
        <StecosStationEditor
          station={activeImportedStation}
          saving={savingCase}
          readOnly={!isAdmin}
          creatingVr={creatingVr}
          closeLabel={activeImportedStation.savedCaseId ? "Fermer" : "Annuler / Réinitialiser"}
          pendingImages={pendingImportImages}
          availableMediaFolders={mediathequeFolders}
          onChangePendingImages={isAdmin ? replacePendingImportImages : undefined}
          linkedMediaRefreshKey={linkedMediaRefreshKey}
          onChange={handleUpdateActiveImportedStation}
          onSaveToDatabase={handleSaveSingleActive}
          onCreateVrScenario={isAdmin ? handleCreateVrScenario : undefined}
          onClose={closeEditorSession}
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
        onOpenCase={(ecosCase) => {
          const unified = ecosCaseToStecosStation(ecosCase);
          replacePendingImportImages([]);
          setWorkspaceTab("import");
          setImportedStations([unified]);
          setActiveStationIndex(0);
          setSelectedStationKeys(new Set([getStationKey(unified, 0)]));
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
