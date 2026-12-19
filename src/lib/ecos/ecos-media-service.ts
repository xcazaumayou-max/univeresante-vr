"use client";

import { createClient } from "@/lib/supabase/client";
import {
  CLINICAL_MEDIA_MODALITIES,
  normalizeClinicalModality,
} from "@/types/database";
import { isNativeClinicalModality } from "@/lib/mediatheque/constants";
import {
  compressMedicalImageToWebp,
  ECOS_HIGH_SHARPNESS_MAX_PX,
  ECOS_HIGH_SHARPNESS_WEBP_QUALITY,
} from "@/lib/mediatheque/image-compressor";
import {
  buildSafeMediaDownloadFilename,
  type LinkedEcosMediaItem,
  type PendingEcosMediaDraft,
} from "@/lib/ecos/media-extractor";

export interface UploadSelectedEcosImagesParams {
  ecosCaseId: string;
  selectedImages: PendingEcosMediaDraft[];
  specialty: string;
  sddNumber: number | null;
  sddCode: string | null;
  sddTitle: string | null;
  sddId: string | null;
  userId: string | null;
  creatorName: string;
  isPreviewMode: boolean;
  supabaseConfigured: boolean;
}

export interface UploadSelectedEcosImagesResult {
  uploaded: LinkedEcosMediaItem[];
  uploadedDraftIds: string[];
  warnings: string[];
}

/** Stockage en mémoire locale pour le mode aperçu hors Supabase */
const localPreviewLinksByCaseId = new Map<string, LinkedEcosMediaItem[]>();

/**
 * Charge dynamiquement tous les dossiers/catégories disponibles de la Médiathèque Clinique :
 * les 5 modalités natives + toutes les modalités personnalisées déjà enregistrées dans `clinical_media`.
 */
export async function fetchMediathequeFolders(): Promise<string[]> {
  const fallback = [...CLINICAL_MEDIA_MODALITIES];
  try {
    const supabase = createClient();
    if (!supabase) return fallback;

    const { data, error } = await supabase
      .from("clinical_media")
      .select("modality");

    if (error || !Array.isArray(data)) return fallback;

    const customMap = new Map<string, string>();
    for (const row of data) {
      if (typeof row.modality !== "string" || !row.modality.trim()) continue;
      const mod = normalizeClinicalModality(row.modality);
      if (!isNativeClinicalModality(mod)) {
        const key = mod.toLowerCase();
        if (!customMap.has(key)) customMap.set(key, mod);
      }
    }

    const sortedCustom = Array.from(customMap.values()).sort((a, b) =>
      a.localeCompare(b, "fr", { sensitivity: "base" })
    );
    return [...CLINICAL_MEDIA_MODALITIES, ...sortedCustom];
  } catch {
    return fallback;
  }
}

/**
 * Traite UNIQUEMENT les images cochées :
 * 1. Compression WebP haute netteté (max 2400 px, qualité 0.92)
 * 2. Upload dans Supabase Storage (bucket `clinical-media`)
 * 3. Création dans `public.clinical_media` avec titre exact et dossier choisi
 * 4. Liaison dans `public.ecos_media_links` avec légende optionnelle
 */
export async function uploadAndLinkSelectedEcosImages(
  params: UploadSelectedEcosImagesParams
): Promise<UploadSelectedEcosImagesResult> {
  const selected = params.selectedImages.filter((item) => item.selected);
  if (selected.length === 0) {
    return { uploaded: [], uploadedDraftIds: [], warnings: [] };
  }

  const uploaded: LinkedEcosMediaItem[] = [];
  const uploadedDraftIds: string[] = [];
  const warnings: string[] = [];

  if (params.isPreviewMode || !params.supabaseConfigured) {
    const existingLocal = localPreviewLinksByCaseId.get(params.ecosCaseId) ?? [];
    for (let i = 0; i < selected.length; i++) {
      const item = selected[i];
      const compressed = await compressMedicalImageToWebp(item.blob, {
        maxDimensionPx: ECOS_HIGH_SHARPNESS_MAX_PX,
        quality: ECOS_HIGH_SHARPNESS_WEBP_QUALITY,
        baseFileName: item.title,
      });
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result ?? ""));
        reader.readAsDataURL(compressed.blob);
      });
      URL.revokeObjectURL(compressed.previewUrl);

      const linked: LinkedEcosMediaItem = {
        linkId: `preview-link-${Date.now()}-${i}`,
        mediaId: `preview-media-${Date.now()}-${i}`,
        ecosCaseId: params.ecosCaseId,
        title: item.title.trim(),
        folder: item.folder.trim(),
        caption: item.caption.trim() || null,
        publicUrl: dataUrl,
        storagePath: `local/${compressed.webpFileName}`,
        width: compressed.width,
        height: compressed.height,
        displayOrder: existingLocal.length + i,
      };
      uploaded.push(linked);
      uploadedDraftIds.push(item.id);
    }
    localPreviewLinksByCaseId.set(params.ecosCaseId, [
      ...existingLocal,
      ...uploaded,
    ]);
    return { uploaded, uploadedDraftIds, warnings };
  }

  const supabase = createClient();
  if (!supabase) {
    return {
      uploaded: [],
      uploadedDraftIds: [],
      warnings: ["Client Supabase indisponible."],
    };
  }

  // Détermine l'ordre d'affichage initial pour ne pas écraser l'ordre des images déjà liées
  let baseDisplayOrder = 0;
  try {
    const { count } = await supabase
      .from("ecos_media_links")
      .select("id", { count: "exact", head: true })
      .eq("ecos_case_id", params.ecosCaseId);
    if (typeof count === "number") baseDisplayOrder = count;
  } catch {
    baseDisplayOrder = 0;
  }

  const folderPrefix = params.userId ?? "shared";

  for (let i = 0; i < selected.length; i++) {
    const item = selected[i];
    const cleanTitle = item.title.trim();
    const cleanFolder = normalizeClinicalModality(item.folder.trim());
    const cleanCaption = item.caption.trim() || null;

    let storagePath: string | null = null;
    try {
      const compressed = await compressMedicalImageToWebp(item.blob, {
        maxDimensionPx: ECOS_HIGH_SHARPNESS_MAX_PX,
        quality: ECOS_HIGH_SHARPNESS_WEBP_QUALITY,
        baseFileName: cleanTitle,
      });
      URL.revokeObjectURL(compressed.previewUrl);

      storagePath = `${folderPrefix}/${compressed.webpFileName}`;
      const { error: uploadError } = await supabase.storage
        .from("clinical-media")
        .upload(storagePath, compressed.blob, {
          contentType: "image/webp",
          cacheControl: "31536000",
          upsert: false,
        });

      if (uploadError) {
        warnings.push(
          `Upload impossible pour « ${cleanTitle} » : ${uploadError.message}`
        );
        continue;
      }

      const { data: publicUrlData } = supabase.storage
        .from("clinical-media")
        .getPublicUrl(storagePath);

      const { data: insertedMedia, error: mediaErr } = await supabase
        .from("clinical_media")
        .insert({
          title: cleanTitle,
          modality: cleanFolder,
          specialty: params.specialty?.trim() || "Médecine Générale",
          sdd_number: params.sddNumber && params.sddNumber > 0 ? params.sddNumber : null,
          sdd_code: params.sddCode?.trim() || null,
          sdd_title: params.sddTitle?.trim() || null,
          ecos_case_id: params.ecosCaseId,
          sdd_id: params.sddId,
          public_url: publicUrlData.publicUrl,
          storage_path: storagePath,
          original_size_bytes: compressed.originalSizeBytes,
          compressed_size_bytes: compressed.compressedSizeBytes,
          width: compressed.width,
          height: compressed.height,
          clinical_notes: cleanCaption,
          created_by: params.userId,
          created_by_name: params.creatorName,
        })
        .select("*")
        .single();

      if (mediaErr || !insertedMedia) {
        await supabase.storage.from("clinical-media").remove([storagePath]);
        warnings.push(
          `Enregistrement Médiathèque impossible pour « ${cleanTitle} » : ${
            mediaErr?.message ?? "erreur inconnue"
          }`
        );
        continue;
      }

      const mediaRow = insertedMedia as {
        id: string;
        public_url: string;
        storage_path: string;
        width: number | null;
        height: number | null;
      };

      const displayOrder = baseDisplayOrder + uploaded.length;
      const { data: insertedLink, error: linkErr } = await supabase
        .from("ecos_media_links")
        .insert({
          ecos_case_id: params.ecosCaseId,
          media_id: mediaRow.id,
          caption: cleanCaption,
          display_order: displayOrder,
          created_by: params.userId,
        })
        .select("id")
        .single();

      if (linkErr) {
        // Ne bloque pas : la relation `clinical_media.ecos_case_id` reste active en secours
        const msg = linkErr.message.toLowerCase();
        if (msg.includes("ecos_media_links")) {
          warnings.push(
            `Image « ${cleanTitle} » ajoutée à la Médiathèque (pensez à exécuter la migration 021_ecos_media_links.sql dans Supabase pour la table de liaison dédiée).`
          );
        } else {
          warnings.push(
            `Liaison ecos_media_links non enregistrée pour « ${cleanTitle} » : ${linkErr.message}`
          );
        }
      }

      uploaded.push({
        linkId: (insertedLink as { id?: string } | null)?.id ?? null,
        mediaId: mediaRow.id,
        ecosCaseId: params.ecosCaseId,
        title: cleanTitle,
        folder: cleanFolder,
        caption: cleanCaption,
        publicUrl: mediaRow.public_url,
        storagePath: mediaRow.storage_path,
        width: mediaRow.width,
        height: mediaRow.height,
        displayOrder,
      });
      uploadedDraftIds.push(item.id);
    } catch (err) {
      if (storagePath) {
        await supabase.storage.from("clinical-media").remove([storagePath]);
      }
      warnings.push(
        `Erreur traitement image « ${cleanTitle} » : ${
          err instanceof Error ? err.message : "erreur inconnue"
        }`
      );
    }
  }

  return { uploaded, uploadedDraftIds, warnings };
}

/**
 * Récupère toutes les images cliniques associées à une fiche ECOS
 * (via `public.ecos_media_links` + fusion idempotente des éventuels liens directs
 * `public.clinical_media.ecos_case_id`).
 */
export async function fetchLinkedEcosMedia(
  ecosCaseId?: string | null
): Promise<LinkedEcosMediaItem[]> {
  if (!ecosCaseId) return [];

  if (localPreviewLinksByCaseId.has(ecosCaseId)) {
    return localPreviewLinksByCaseId.get(ecosCaseId) ?? [];
  }

  try {
    const supabase = createClient();
    if (!supabase) return [];

    const byMediaId = new Map<string, LinkedEcosMediaItem>();

    // 1. Table de liaison dédiée `ecos_media_links` jointe à `clinical_media`
    const { data: linkRows, error: linkErr } = await supabase
      .from("ecos_media_links")
      .select(
        "id, ecos_case_id, media_id, caption, display_order, clinical_media ( id, title, modality, public_url, storage_path, width, height, clinical_notes )"
      )
      .eq("ecos_case_id", ecosCaseId)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (!linkErr && Array.isArray(linkRows)) {
      for (const raw of linkRows as Array<Record<string, unknown>>) {
        const cmRaw = raw.clinical_media;
        const cm = (Array.isArray(cmRaw) ? cmRaw[0] : cmRaw) as
          | Record<string, unknown>
          | null
          | undefined;
        if (!cm || typeof cm.id !== "string" || typeof cm.public_url !== "string") {
          continue;
        }
        const caption =
          typeof raw.caption === "string" && raw.caption.trim()
            ? raw.caption.trim()
            : typeof cm.clinical_notes === "string" && cm.clinical_notes.trim()
            ? cm.clinical_notes.trim()
            : null;
        byMediaId.set(cm.id, {
          linkId: typeof raw.id === "string" ? raw.id : null,
          mediaId: cm.id,
          ecosCaseId,
          title: typeof cm.title === "string" ? cm.title : "Document clinique",
          folder:
            typeof cm.modality === "string"
              ? normalizeClinicalModality(cm.modality)
              : "Biologie",
          caption,
          publicUrl: cm.public_url,
          storagePath: typeof cm.storage_path === "string" ? cm.storage_path : "",
          width: typeof cm.width === "number" ? cm.width : null,
          height: typeof cm.height === "number" ? cm.height : null,
          displayOrder:
            typeof raw.display_order === "number" ? raw.display_order : 0,
        });
      }
    }

    // 2. Fusion des médias associés directement via `clinical_media.ecos_case_id`
    const { data: directRows, error: directErr } = await supabase
      .from("clinical_media")
      .select("id, title, modality, public_url, storage_path, width, height, clinical_notes")
      .eq("ecos_case_id", ecosCaseId)
      .order("created_at", { ascending: true });

    if (!directErr && Array.isArray(directRows)) {
      for (const row of directRows as Array<Record<string, unknown>>) {
        if (typeof row.id !== "string" || typeof row.public_url !== "string") {
          continue;
        }
        if (byMediaId.has(row.id)) continue;
        byMediaId.set(row.id, {
          linkId: null,
          mediaId: row.id,
          ecosCaseId,
          title: typeof row.title === "string" ? row.title : "Document clinique",
          folder:
            typeof row.modality === "string"
              ? normalizeClinicalModality(row.modality)
              : "Biologie",
          caption:
            typeof row.clinical_notes === "string" && row.clinical_notes.trim()
              ? row.clinical_notes.trim()
              : null,
          publicUrl: row.public_url,
          storagePath:
            typeof row.storage_path === "string" ? row.storage_path : "",
          width: typeof row.width === "number" ? row.width : null,
          height: typeof row.height === "number" ? row.height : null,
          displayOrder: byMediaId.size,
        });
      }
    }

    return Array.from(byMediaId.values()).sort(
      (a, b) => a.displayOrder - b.displayOrder
    );
  } catch {
    return [];
  }
}

/**
 * Dissocie une image d'une fiche ECOS (sans la supprimer de la Médiathèque Clinique).
 */
export async function unlinkEcosMedia(params: {
  ecosCaseId: string;
  mediaId: string;
  linkId?: string | null;
}): Promise<boolean> {
  if (localPreviewLinksByCaseId.has(params.ecosCaseId)) {
    const next = (localPreviewLinksByCaseId.get(params.ecosCaseId) ?? []).filter(
      (m) => m.mediaId !== params.mediaId
    );
    localPreviewLinksByCaseId.set(params.ecosCaseId, next);
    return true;
  }

  try {
    const supabase = createClient();
    if (!supabase) return false;

    if (params.linkId) {
      await supabase
        .from("ecos_media_links")
        .delete()
        .eq("id", params.linkId);
    } else {
      await supabase
        .from("ecos_media_links")
        .delete()
        .eq("ecos_case_id", params.ecosCaseId)
        .eq("media_id", params.mediaId);
    }

    await supabase
      .from("clinical_media")
      .update({ ecos_case_id: null })
      .eq("id", params.mediaId)
      .eq("ecos_case_id", params.ecosCaseId);

    return true;
  } catch {
    return false;
  }
}

/**
 * Télécharge de façon fiable une image (y compris cross-origin Supabase Storage)
 * via `fetch` -> `Blob` -> `URL.createObjectURL`, en imposant le titre choisi
 * comme nom de fichier.
 */
export async function downloadMediaFileReliably(
  url: string,
  title: string
): Promise<void> {
  const response = await fetch(url, { mode: "cors" });
  if (!response.ok) {
    throw new Error(`Téléchargement impossible (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  const filename = buildSafeMediaDownloadFilename(
    title,
    blob.type || url
  );

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}
