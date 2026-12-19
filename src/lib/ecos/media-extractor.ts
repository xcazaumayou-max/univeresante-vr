/**
 * Extraction locale des images embarquées dans les archives Office Open XML
 * (`.docx` -> `word/media/*`, `.pptx` -> `ppt/media/*`) via JSZip,
 * ainsi que helpers purs pour les brouillons de sélection et noms de téléchargement.
 */

export interface ExtractedRawImage {
  id: string;
  sourcePath: string;
  originalFilename: string;
  mimeType: string;
  bytes: Uint8Array;
  sizeBytes: number;
}

export interface PendingEcosMediaDraft {
  id: string;
  source: "document" | "manual";
  sourcePath: string;
  originalFilename: string;
  mimeType: string;
  blob: Blob;
  previewUrl: string;
  sizeBytes: number;
  /** Décoché par défaut pour les images extraites du document (évite logos/en-têtes) */
  selected: boolean;
  /** Titre obligatoire si cochée — enregistré tel quel dans la Médiathèque Clinique */
  title: string;
  /** Dossier / catégorie de destination dans la Médiathèque Clinique (colonne `modality`) */
  folder: string;
  /** Légende optionnelle affichée sous l'image sur la fiche ECOS */
  caption: string;
}

export interface LinkedEcosMediaItem {
  linkId: string | null;
  mediaId: string;
  ecosCaseId: string;
  title: string;
  folder: string;
  caption: string | null;
  publicUrl: string;
  storagePath: string;
  width: number | null;
  height: number | null;
  displayOrder: number;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

function getExtension(filename: string): string {
  const match = filename.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

export function getImageMimeTypeFromName(filename: string): string | null {
  const ext = getExtension(filename);
  return MIME_BY_EXTENSION[ext] ?? null;
}

/** Hash FNV-1a 32-bit rapide pour dédupliquer deux images binaires identiques (ex. logos répétés) */
function computeBytesSignature(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  const step = bytes.length > 65536 ? Math.floor(bytes.length / 4096) : 1;
  for (let i = 0; i < bytes.length; i += step) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return `${bytes.length}:${(hash >>> 0).toString(16)}`;
}

/** Tri naturel (`image1.png`, `image2.png`, ..., `image10.png`) */
function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" });
}

/**
 * Extrait toutes les images raster/web exploitables depuis `word/media/` (`.docx`)
 * ou `ppt/media/` (`.pptx`) en ignorant les fichiers vectoriels propriétaires (.emf/.wmf)
 * et en dédupliquant les doublons binaires exacts.
 */
export async function extractImagesFromZipBuffer(
  arrayBuffer: ArrayBuffer | Uint8Array,
  fileType: "docx" | "pptx"
): Promise<ExtractedRawImage[]> {
  const JSZipModule = await import("jszip");
  const JSZip = JSZipModule.default ?? JSZipModule;

  const zip = await JSZip.loadAsync(arrayBuffer);
  const mediaRegex =
    fileType === "docx" ? /^word\/media\/.+$/i : /^ppt\/media\/.+$/i;

  const matchingPaths = Object.keys(zip.files)
    .filter((entryPath) => {
      const entry = zip.files[entryPath];
      if (!entry || entry.dir) return false;
      if (!mediaRegex.test(entryPath)) return false;
      return getImageMimeTypeFromName(entryPath) !== null;
    })
    .sort(naturalCompare);

  const results: ExtractedRawImage[] = [];
  const seenSignatures = new Set<string>();

  for (let i = 0; i < matchingPaths.length; i++) {
    const entryPath = matchingPaths[i];
    const entry = zip.files[entryPath];
    const mimeType = getImageMimeTypeFromName(entryPath);
    if (!entry || !mimeType) continue;

    try {
      const bytes = await entry.async("uint8array");
      if (!bytes || bytes.length === 0) continue;

      const sig = computeBytesSignature(bytes);
      if (seenSignatures.has(sig)) continue;
      seenSignatures.add(sig);

      const originalFilename = entryPath.split("/").pop() || `image-${i + 1}`;
      results.push({
        id: `doc-img-${i + 1}-${sig.replace(":", "-")}`,
        sourcePath: entryPath,
        originalFilename,
        mimeType,
        bytes,
        sizeBytes: bytes.length,
      });
    } catch {
      // Ignore une entrée corrompue sans bloquer l'extraction du reste du document
    }
  }

  return results;
}

/**
 * Génère un titre par défaut propre pour une image extraite d'un ECOS.
 */
export function buildDefaultMediaTitle(params: {
  stationTitle?: string;
  originalFilename: string;
  index: number;
  source: "document" | "manual";
}): string {
  const cleanFileBase = params.originalFilename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const isGenericOfficeName =
    /^image\s*\d+$/i.test(cleanFileBase) ||
    /^media\s*\d+$/i.test(cleanFileBase) ||
    /^picture\s*\d+$/i.test(cleanFileBase);

  if (params.source === "manual" && cleanFileBase && !isGenericOfficeName) {
    return cleanFileBase.slice(0, 120);
  }

  const baseStation = params.stationTitle?.trim();
  if (baseStation) {
    return `${baseStation} — Document ${params.index + 1}`.slice(0, 120);
  }

  if (cleanFileBase && !isGenericOfficeName) {
    return cleanFileBase.slice(0, 120);
  }

  return `Document clinique ${params.index + 1}`;
}

/**
 * Construit les brouillons UI (décochés par défaut pour les images du document)
 * avec URL d'aperçu ObjectURL côté navigateur.
 */
export function createPendingMediaDraftsFromExtracted(
  rawImages: ExtractedRawImage[],
  options: {
    stationTitle?: string;
    defaultFolder: string;
  }
): PendingEcosMediaDraft[] {
  return rawImages.map((raw, idx) => {
    const copy = new Uint8Array(raw.bytes.byteLength);
    copy.set(raw.bytes);
    const blob = new Blob([copy], { type: raw.mimeType });
    const previewUrl = URL.createObjectURL(blob);
    return {
      id: `${raw.id}-${Date.now()}-${idx}`,
      source: "document",
      sourcePath: raw.sourcePath,
      originalFilename: raw.originalFilename,
      mimeType: raw.mimeType,
      blob,
      previewUrl,
      sizeBytes: raw.sizeBytes,
      selected: false, // Décoché par défaut pour ignorer logos et en-têtes
      title: buildDefaultMediaTitle({
        stationTitle: options.stationTitle,
        originalFilename: raw.originalFilename,
        index: idx,
        source: "document",
      }),
      folder: options.defaultFolder,
      caption: "",
    };
  });
}

/**
 * Crée un brouillon (coché par défaut) à partir d'une image ajoutée manuellement depuis l'ordinateur.
 */
export function createPendingMediaDraftFromFile(
  file: File,
  options: {
    stationTitle?: string;
    defaultFolder: string;
    index: number;
  }
): PendingEcosMediaDraft {
  const previewUrl = URL.createObjectURL(file);
  return {
    id: `manual-img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    source: "manual",
    sourcePath: "manual",
    originalFilename: file.name,
    mimeType: file.type || getImageMimeTypeFromName(file.name) || "image/png",
    blob: file,
    previewUrl,
    sizeBytes: file.size,
    selected: true, // Ajouté volontairement par l'éditeur -> coché par défaut
    title: buildDefaultMediaTitle({
      stationTitle: options.stationTitle,
      originalFilename: file.name,
      index: options.index,
      source: "manual",
    }),
    folder: options.defaultFolder,
    caption: "",
  };
}

/**
 * Nettoie un titre utilisateur pour produire un nom de fichier de téléchargement fiable.
 */
export function buildSafeMediaDownloadFilename(
  title: string,
  mimeOrUrl?: string
): string {
  const cleanTitle = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 _-]+/g, " ")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 90);

  let ext = "webp";
  const lower = (mimeOrUrl ?? "").toLowerCase();
  if (lower.includes("png") || lower.endsWith(".png")) ext = "png";
  else if (
    lower.includes("jpeg") ||
    lower.includes("jpg") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg")
  )
    ext = "jpg";
  else if (lower.includes("gif") || lower.endsWith(".gif")) ext = "gif";
  else if (lower.includes("svg") || lower.endsWith(".svg")) ext = "svg";
  else if (lower.includes("webp") || lower.endsWith(".webp")) ext = "webp";

  return `${cleanTitle || "Document_clinique"}.${ext}`;
}

/**
 * Valide que toutes les images cochées disposent bien d'un titre et d'un dossier Médiathèque.
 */
export function validateSelectedMediaDrafts(
  drafts: PendingEcosMediaDraft[]
): { valid: true; selected: PendingEcosMediaDraft[] } | { valid: false; error: string } {
  const selected = drafts.filter((d) => d.selected);
  for (let i = 0; i < selected.length; i++) {
    const item = selected[i];
    if (!item.title.trim()) {
      return {
        valid: false,
        error: `Veuillez saisir un « Titre dans la Médiathèque » pour l'image cochée « ${item.originalFilename} ».`,
      };
    }
    if (!item.folder.trim()) {
      return {
        valid: false,
        error: `Veuillez choisir un « Dossier de destination (Médiathèque) » pour « ${item.title.trim()} ».`,
      };
    }
  }
  return { valid: true, selected };
}
