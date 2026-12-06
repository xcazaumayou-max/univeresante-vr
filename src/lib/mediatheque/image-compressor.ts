"use client";

export interface CompressedImageResult {
  blob: Blob;
  webpFileName: string;
  previewUrl: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  savingsPercent: number;
  width: number;
  height: number;
}

export const MAX_IMAGE_WIDTH_PX = 1920;
export const WEBP_QUALITY = 0.8;

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 o";
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1).replace(".", ",")} Ko`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1).replace(".", ",")} Mo`;
}

export function slugifyFileName(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, "");
  const clean = withoutExt
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  return clean || "examen-clinique";
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Impossible de décoder cette image médicale."));
    };
    img.src = objectUrl;
  });
}

/**
 * Compresse automatiquement une image médicale côté client via HTML Canvas
 * en format WebP (largeur max 1920 px, qualité 80 %) sans perte diagnostique visible.
 */
export async function compressMedicalImageToWebp(
  file: File
): Promise<CompressedImageResult> {
  if (!file.type.startsWith("image/")) {
    throw new Error(
      "Veuillez sélectionner une image (PNG, JPG, JPEG, WebP, BMP)."
    );
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error("Dimensions de l'image invalides.");
  }

  const scale =
    srcWidth > MAX_IMAGE_WIDTH_PX ? MAX_IMAGE_WIDTH_PX / srcWidth : 1;
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Contexte Canvas 2D indisponible dans ce navigateur.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) {
          reject(new Error("Échec de l'encodage WebP dans le navigateur."));
          return;
        }
        resolve(result);
      },
      "image/webp",
      WEBP_QUALITY
    );
  });

  const originalSizeBytes = file.size;
  const compressedSizeBytes = blob.size;
  const savingsPercent =
    originalSizeBytes > 0
      ? Math.max(
          0,
          Math.round(
            ((originalSizeBytes - compressedSizeBytes) / originalSizeBytes) *
              100
          )
        )
      : 0;

  const previewUrl = URL.createObjectURL(blob);
  const webpFileName = `${slugifyFileName(file.name)}-${Date.now()}.webp`;

  return {
    blob,
    webpFileName,
    previewUrl,
    originalSizeBytes,
    compressedSizeBytes,
    savingsPercent,
    width: targetWidth,
    height: targetHeight,
  };
}
