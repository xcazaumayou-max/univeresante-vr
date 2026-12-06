"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  FilterX,
  FolderHeart,
  Glasses,
  HardDrive,
  Loader2,
  Maximize2,
  Search,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CLINICAL_MEDIA_MODALITIES,
  normalizeClinicalModality,
  type ClinicalMediaItem,
  type ClinicalMediaModality,
  type EcosCase,
  type EcosSdd,
} from "@/types/database";
import {
  getClinicalModalityMeta,
  isNativeClinicalModality,
} from "@/lib/mediatheque/constants";
import { formatFileSize } from "@/lib/mediatheque/image-compressor";
import {
  MediaUploadZone,
  type MediaUploadSubmission,
} from "@/components/mediatheque/MediaUploadZone";
import { ClinicalViewerModal } from "@/components/mediatheque/ClinicalViewerModal";
import { MEDICAL_SPECIALTIES } from "@/lib/vr-production/constants";
import { normalizeSearchText } from "@/lib/vr-production/sdd-referentiel";
import { cn } from "@/lib/utils";

export default function MediathequePage() {
  const { user, profile, isAdmin, supabaseConfigured, isPreviewMode } =
    useAuth();

  const [items, setItems] = useState<ClinicalMediaItem[]>([]);
  const [ecosCases, setEcosCases] = useState<
    Pick<EcosCase, "id" | "title" | "sdd_codes">[]
  >([]);
  const [vrScenarios, setVrScenarios] = useState<
    Pick<EcosSdd, "id" | "code" | "title">[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Upload
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Filtres
  const [searchQuery, setSearchQuery] = useState("");
  const [modalityFilter, setModalityFilter] = useState<
    "all" | ClinicalMediaModality
  >("all");
  const [specialtyFilter, setSpecialtyFilter] = useState("all");

  // Visionneuse, Copie & Suppression
  const [viewerItem, setViewerItem] = useState<ClinicalMediaItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClinicalMediaItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const currentCreatorName = useMemo(() => {
    const full = profile?.full_name?.trim();
    if (full) return full;
    if (profile?.email?.trim()) return profile.email.trim();
    if (user?.email?.trim()) return user.email.trim();
    return "Dr. Camille Laurent";
  }, [profile, user]);

  const fetchAll = useCallback(async () => {
    setFetchError(null);
    if (isPreviewMode || !supabaseConfigured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const [mediaRes, casesRes, vrRes] = await Promise.all([
        supabase
          .from("clinical_media")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("ecos_cases")
          .select("id, title, sdd_codes")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("ecos_sdd")
          .select("id, code, title")
          .neq("vr_status", "non_selectionne")
          .neq("vr_status", "archive")
          .order("sdd_number", { ascending: true })
          .limit(100),
      ]);

      if (mediaRes.error) {
        if (mediaRes.error.message.toLowerCase().includes("clinical_media")) {
          setFetchError(
            "La table `public.clinical_media` n'existe pas encore dans Supabase. Exécutez la migration `supabase/migrations/006_clinical_media_and_prompts_library.sql` dans le SQL Editor."
          );
        } else {
          setFetchError(mediaRes.error.message);
        }
      } else {
        const normalizedMedia = ((mediaRes.data as ClinicalMediaItem[]) ?? []).map(
          (row) => ({
            ...row,
            modality: normalizeClinicalModality(row.modality),
          })
        );
        setItems(normalizedMedia);
      }

      if (!casesRes.error && casesRes.data) {
        setEcosCases(
          casesRes.data as Pick<EcosCase, "id" | "title" | "sdd_codes">[]
        );
      }

      if (!vrRes.error && vrRes.data) {
        setVrScenarios(vrRes.data as Pick<EcosSdd, "id" | "code" | "title">[]);
      }
    } finally {
      setLoading(false);
    }
  }, [isPreviewMode, supabaseConfigured]);

  useEffect(() => {
    void fetchAll();

    if (isPreviewMode || !supabaseConfigured) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel("univeresante-clinical-media-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "clinical_media" },
        () => {
          void fetchAll();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchAll, isPreviewMode, supabaseConfigured]);

  const handleUpload = async (
    submission: MediaUploadSubmission
  ): Promise<boolean> => {
    if (!isAdmin) return false;
    setUploading(true);
    setUploadProgress(20);

    try {
      const { compressed } = submission;

      if (isPreviewMode || !supabaseConfigured) {
        setUploadProgress(75);
        // Stocke une Data URL locale pour l'aperçu hors Supabase
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result ?? ""));
          reader.readAsDataURL(compressed.blob);
        });

        const now = new Date().toISOString();
        const created: ClinicalMediaItem = {
          id: `preview-media-${Date.now()}`,
          title: submission.title,
          modality: submission.modality,
          specialty: submission.specialty,
          sdd_number: submission.sddNumber,
          sdd_code: submission.sddCode,
          sdd_title: submission.sddTitle,
          ecos_case_id: null,
          sdd_id: null,
          public_url: dataUrl,
          storage_path: `local/${compressed.webpFileName}`,
          original_size_bytes: compressed.originalSizeBytes,
          compressed_size_bytes: compressed.compressedSizeBytes,
          width: compressed.width,
          height: compressed.height,
          clinical_notes: submission.clinicalNotes || null,
          created_by: "preview-local-user",
          created_by_name: currentCreatorName,
          created_at: now,
          updated_at: now,
        };
        setItems((prev) => [created, ...prev]);
        setUploadProgress(100);
        showToast(
          "success",
          `Image WebP ajoutée (-${compressed.savingsPercent} % de poids, mode aperçu).`
        );
        return true;
      }

      const supabase = createClient();
      if (!supabase) return false;

      const folderPrefix = user?.id ?? "shared";
      const storagePath = `${folderPrefix}/${compressed.webpFileName}`;

      setUploadProgress(45);
      const { error: uploadError } = await supabase.storage
        .from("clinical-media")
        .upload(storagePath, compressed.blob, {
          contentType: "image/webp",
          cacheControl: "31536000",
          upsert: false,
        });

      if (uploadError) {
        showToast(
          "error",
          `Erreur Supabase Storage (bucket clinical-media) : ${uploadError.message}`
        );
        return false;
      }

      setUploadProgress(75);
      const { data: publicUrlData } = supabase.storage
        .from("clinical-media")
        .getPublicUrl(storagePath);

      const { data: insertedRow, error: dbError } = await supabase
        .from("clinical_media")
        .insert({
          title: submission.title,
          modality: submission.modality,
          specialty: submission.specialty,
          sdd_number: submission.sddNumber,
          sdd_code: submission.sddCode,
          sdd_title: submission.sddTitle,
          public_url: publicUrlData.publicUrl,
          storage_path: storagePath,
          original_size_bytes: compressed.originalSizeBytes,
          compressed_size_bytes: compressed.compressedSizeBytes,
          width: compressed.width,
          height: compressed.height,
          clinical_notes: submission.clinicalNotes || null,
          created_by: user?.id ?? null,
          created_by_name: currentCreatorName,
        })
        .select("*")
        .single();

      if (dbError) {
        // Nettoie le fichier Storage en cas d'erreur d'insertion DB
        await supabase.storage.from("clinical-media").remove([storagePath]);
        if (dbError.message.toLowerCase().includes("clinical_media_modality_check")) {
          showToast(
            "error",
            "Pour enregistrer une nouvelle modalité personnalisée dans Supabase, exécutez la migration `supabase/migrations/008_dynamic_clinical_modalities.sql` dans le SQL Editor."
          );
        } else {
          showToast(
            "error",
            `Erreur enregistrement métadonnées : ${dbError.message}`
          );
        }
        return false;
      }

      setUploadProgress(100);
      if (insertedRow) {
        const normalizedRow: ClinicalMediaItem = {
          ...(insertedRow as ClinicalMediaItem),
          modality: normalizeClinicalModality(
            (insertedRow as ClinicalMediaItem).modality
          ),
        };
        setItems((prev) => [normalizedRow, ...prev]);
      }
      showToast(
        "success",
        `Examen « ${submission.modality} » téléversé en WebP (${formatFileSize(
          compressed.compressedSizeBytes
        )}, -${compressed.savingsPercent} %) !`
      );
      return true;
    } finally {
      window.setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
      }, 300);
    }
  };

  const handleAssociate = async (
    mediaId: string,
    links: { ecos_case_id: string | null; sdd_id: string | null }
  ) => {
    if (!isAdmin) return;
    if (isPreviewMode || !supabaseConfigured) {
      setItems((prev) =>
        prev.map((m) => (m.id === mediaId ? { ...m, ...links } : m))
      );
      setViewerItem((prev) =>
        prev && prev.id === mediaId ? { ...prev, ...links } : prev
      );
      showToast("success", "Association mise à jour (aperçu local).");
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    const { error } = await supabase
      .from("clinical_media")
      .update(links)
      .eq("id", mediaId);

    if (error) {
      showToast("error", `Erreur association : ${error.message}`);
      return;
    }

    setItems((prev) =>
      prev.map((m) => (m.id === mediaId ? { ...m, ...links } : m))
    );
    setViewerItem((prev) =>
      prev && prev.id === mediaId ? { ...prev, ...links } : prev
    );
    showToast("success", "Média clinique associé avec succès.");
  };

  const handleConfirmDelete = async () => {
    if (!isAdmin || !deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);

    try {
      if (isPreviewMode || !supabaseConfigured) {
        setItems((prev) => prev.filter((m) => m.id !== target.id));
        if (viewerItem?.id === target.id) setViewerItem(null);
        setDeleteTarget(null);
        showToast("success", "Examen supprimé (aperçu local).");
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      const { error: dbErr } = await supabase
        .from("clinical_media")
        .delete()
        .eq("id", target.id);

      if (dbErr) {
        showToast("error", `Erreur suppression : ${dbErr.message}`);
        return;
      }

      if (target.storage_path) {
        await supabase.storage
          .from("clinical-media")
          .remove([target.storage_path]);
      }

      setItems((prev) => prev.filter((m) => m.id !== target.id));
      if (viewerItem?.id === target.id) setViewerItem(null);
      setDeleteTarget(null);
      showToast("success", "Examen supprimé de Supabase et du Storage.");
    } finally {
      setDeleting(false);
    }
  };

  const handleQuickCopyUrl = async (item: ClinicalMediaItem) => {
    try {
      await navigator.clipboard.writeText(item.public_url);
      setCopiedId(item.id);
      showToast("success", "URL publique du média copiée !");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast("error", "Impossible d'accéder au presse-papiers.");
    }
  };

  // Agrégation dynamique : 5 modalités standard + toutes les modalités personnalisées de `clinical_media`
  const allModalities = useMemo(() => {
    const customMap = new Map<string, string>();
    items.forEach((item) => {
      const mod = normalizeClinicalModality(item.modality);
      if (!isNativeClinicalModality(mod)) {
        const key = mod.toLowerCase();
        if (!customMap.has(key)) {
          customMap.set(key, mod);
        }
      }
    });
    const sortedCustom = Array.from(customMap.values()).sort((a, b) =>
      a.localeCompare(b, "fr", { sensitivity: "base" })
    );
    return [...CLINICAL_MEDIA_MODALITIES, ...sortedCustom];
  }, [items]);

  // Réinitialise le filtre si une modalité personnalisée n'a plus aucun fichier
  useEffect(() => {
    if (
      modalityFilter !== "all" &&
      !allModalities.some(
        (m) => m.toLowerCase() === modalityFilter.toLowerCase()
      )
    ) {
      setModalityFilter("all");
    }
  }, [allModalities, modalityFilter]);

  const availableSpecialties = useMemo(() => {
    const set = new Set<string>(MEDICAL_SPECIALTIES);
    items.forEach((m) => {
      if (m.specialty) set.add(m.specialty);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [items]);

  const filteredItems = useMemo(() => {
    const norm = normalizeSearchText(searchQuery);
    return items.filter((item) => {
      if (
        modalityFilter !== "all" &&
        normalizeClinicalModality(item.modality).toLowerCase() !==
          modalityFilter.toLowerCase()
      ) {
        return false;
      }
      if (specialtyFilter !== "all" && item.specialty !== specialtyFilter) {
        return false;
      }
      if (norm) {
        const haystack = normalizeSearchText(
          [
            item.title,
            item.modality,
            item.specialty,
            item.sdd_code ?? "",
            item.sdd_title ?? "",
            item.clinical_notes ?? "",
          ].join(" ")
        );
        if (!haystack.includes(norm)) return false;
      }
      return true;
    });
  }, [items, modalityFilter, specialtyFilter, searchQuery]);

  const storageStats = useMemo(() => {
    const totalOrig = items.reduce((a, m) => a + m.original_size_bytes, 0);
    const totalComp = items.reduce((a, m) => a + m.compressed_size_bytes, 0);
    const avgSavings =
      totalOrig > 0
        ? Math.max(0, Math.round(((totalOrig - totalComp) / totalOrig) * 100))
        : 0;
    return { totalOrig, totalComp, avgSavings };
  }, [items]);

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    modalityFilter !== "all" ||
    specialtyFilter !== "all";

  return (
    <div className="space-y-6">
      {/* Toast */}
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

      {/* KPI Stockage & Compression WebP */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Examens cliniques indexés</span>
            <FolderHeart className="h-4 w-4 text-[#8B0E3E]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1E36]">
            {items.length}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Bucket public <code className="font-mono">clinical-media</code>
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Stockage WebP utilisé</span>
            <HardDrive className="h-4 w-4 text-[#00A3E0]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1E36]">
            {formatFileSize(storageStats.totalComp)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Au lieu de {formatFileSize(storageStats.totalOrig)} avant compression
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Économie moyenne WebP</span>
            <Activity className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-emerald-600">
            {storageStats.avgSavings > 0 ? `-${storageStats.avgSavings} %` : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Compression HTML Canvas ≤ 1920 px · qualité 80 %
          </p>
        </div>
      </section>

      {/* Zone Upload Drag & Drop + Aperçu compression WebP (Admin uniquement) */}
      {isAdmin && (
        <MediaUploadZone
          uploading={uploading}
          uploadProgress={uploadProgress}
          availableModalities={allModalities}
          onUpload={handleUpload}
        />
      )}

      {fetchError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Barre de filtres Explorateur */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setModalityFilter("all")}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition",
              modalityFilter === "all"
                ? "bg-[#0B1E36] text-white shadow-sm"
                : "bg-[#F8FAFC] text-[#475569] ring-1 ring-[#E2E8F0] hover:bg-white hover:text-[#0B1E36]"
            )}
          >
            Toutes les modalités ({items.length})
          </button>

          {allModalities.map((mod) => {
            const count = items.filter(
              (i) =>
                normalizeClinicalModality(i.modality).toLowerCase() ===
                mod.toLowerCase()
            ).length;
            const active =
              modalityFilter !== "all" &&
              modalityFilter.toLowerCase() === mod.toLowerCase();
            const isCustom = !isNativeClinicalModality(mod);

            return (
              <button
                key={mod}
                type="button"
                onClick={() =>
                  setModalityFilter((prev) =>
                    prev.toLowerCase() === mod.toLowerCase() ? "all" : mod
                  )
                }
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                  active
                    ? "bg-[#0B1E36] text-white shadow-sm ring-1 ring-[#00A3E0]/60"
                    : isCustom
                    ? "bg-[#0B1E36]/[0.06] text-[#0B1E36] ring-1 ring-[#00A3E0]/55 hover:bg-[#EEF9FE]"
                    : "bg-[#F8FAFC] text-[#475569] ring-1 ring-[#E2E8F0] hover:bg-white hover:text-[#0B1E36]"
                )}
              >
                {isCustom && (
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      active ? "bg-[#38BDF8]" : "bg-[#00A3E0]"
                    )}
                  />
                )}
                <span>{mod}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px]",
                    active
                      ? "bg-white/20 text-white"
                      : isCustom
                      ? "bg-white text-[#0369A1]"
                      : "bg-white text-[#64748B]"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-7">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un examen, code SDD, interprétation clinique…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-10 pr-3 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          <div className="flex gap-2 md:col-span-5">
            <select
              aria-label="Filtrer par spécialité médicale"
              value={specialtyFilter}
              onChange={(e) => setSpecialtyFilter(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
            >
              <option value="all">Toutes les spécialités médicales</option>
              {availableSpecialties.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setModalityFilter("all");
                  setSpecialtyFilter("all");
                }}
                title="Réinitialiser les filtres"
                className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#475569] hover:bg-white hover:text-[#0B1E36]"
              >
                <FilterX className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Grille Galerie Médiathèque */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white py-16 shadow-card">
          <Loader2 className="h-6 w-6 animate-spin text-[#00A3E0]" />
          <p className="mt-2.5 text-sm text-[#64748B]">
            Chargement de la médiathèque clinique…
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center shadow-card">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF2F6] text-[#8B0E3E]">
            <FolderHeart className="h-6 w-6" />
          </div>
          <h3 className="mt-3 font-display text-base font-bold text-[#0B1E36]">
            {items.length === 0
              ? "Votre médiathèque clinique est vide"
              : "Aucun examen ne correspond à vos filtres"}
          </h3>
          <p className="mt-1 max-w-md text-xs text-[#64748B]">
            {items.length === 0
              ? isAdmin
                ? "Glissez-déposez un ECG, une radiographie, un scanner ou une photo clinique ci-dessus : l'image sera compressée en WebP automatiquement."
                : "Aucun examen clinique n'a encore été publié par un administrateur."
              : "Modifiez la modalité, la spécialité ou les mots-clés recherchés."}
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const savings =
              item.original_size_bytes > 0
                ? Math.max(
                    0,
                    Math.round(
                      ((item.original_size_bytes - item.compressed_size_bytes) /
                        item.original_size_bytes) *
                        100
                    )
                  )
                : 0;

            const modalityMeta = getClinicalModalityMeta(item.modality);

            return (
              <article
                key={item.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-card transition-all hover:border-[#00A3E0]/50 hover:shadow-soft"
              >
                {/* Miniature cliquable -> Visionneuse plein écran */}
                <div
                  onClick={() => setViewerItem(item)}
                  className="relative h-48 cursor-pointer overflow-hidden bg-[#0A192F]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.public_url}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.03]"
                  />

                  <span
                    className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${modalityMeta.overlayBadgeClass}`}
                  >
                    {modalityMeta.isCustom && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#00A3E0]" />
                    )}
                    {item.modality}
                  </span>

                  <span className="absolute bottom-2.5 left-2.5 rounded-md bg-[#0B1E36]/85 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-sm">
                    {formatFileSize(item.compressed_size_bytes)} (-{savings} %)
                  </span>

                  <div className="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewerItem(item);
                      }}
                      title="Ouvrir en plein écran (Zoom / Pan)"
                      className="rounded-lg bg-[#0B1E36]/85 p-1.5 text-white backdrop-blur-sm hover:bg-[#00A3E0]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(item);
                        }}
                        title="Supprimer cet examen"
                        className="rounded-lg bg-[#0B1E36]/85 p-1.5 text-white backdrop-blur-sm hover:bg-[#8B0E3E]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Métadonnées carte */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h4
                      onClick={() => setViewerItem(item)}
                      className="cursor-pointer font-display text-sm font-bold leading-snug text-[#0B1E36] group-hover:text-[#00A3E0]"
                    >
                      {item.title}
                    </h4>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#334155] ring-1 ring-[#E2E8F0]">
                        {item.specialty}
                      </span>
                      {item.sdd_code && (
                        <span className="rounded-md bg-[#EEF9FE] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                          {item.sdd_code}
                        </span>
                      )}
                      {item.ecos_case_id && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-[#EEF9FE] px-1.5 py-0.5 text-[10px] font-semibold text-[#0369A1]">
                          <FileSearch className="h-3 w-3" />
                          ECOS lié
                        </span>
                      )}
                      {item.sdd_id && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-[#0B1E36] px-1.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                          <Glasses className="h-3 w-3" />
                          VR lié
                        </span>
                      )}
                    </div>

                    {item.clinical_notes && (
                      <p className="mt-2 line-clamp-2 text-xs text-[#64748B]">
                        {item.clinical_notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                    <button
                      type="button"
                      onClick={() => void handleQuickCopyUrl(item)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#00A3E0]"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span className="text-emerald-700">URL copiée</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copier URL
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setViewerItem(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0B1E36] ring-1 ring-[#E2E8F0] hover:bg-[#EEF9FE] hover:text-[#0369A1]"
                    >
                      <Maximize2 className="h-3 w-3 text-[#00A3E0]" />
                      Visionneuse
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Visionneuse d'imagerie clinique plein écran (Zoom / Pan / Association) */}
      <ClinicalViewerModal
        item={viewerItem}
        ecosCases={ecosCases}
        vrScenarios={vrScenarios}
        readOnly={!isAdmin}
        onClose={() => setViewerItem(null)}
        onAssociate={handleAssociate}
      />

      {/* Confirmation suppression (Admin uniquement) */}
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
                  Supprimer cet examen clinique ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Le fichier WebP et la fiche{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    « {deleteTarget.title} »
                  </strong>{" "}
                  seront définitivement supprimés.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
