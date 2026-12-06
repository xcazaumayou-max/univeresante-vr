import {
  CLINICAL_MEDIA_MODALITIES,
  type ClinicalMediaModality,
  type NativeClinicalMediaModality,
} from "@/types/database";

export interface ClinicalModalityStyleMeta {
  /** Badge sur fond clair (ex. aperçu formulaire / listes) */
  badgeClass: string;
  /** Badge sur miniature sombre #0A192F dans la galerie */
  overlayBadgeClass: string;
  isCustom: boolean;
}

export const NATIVE_MODALITY_STYLES: Record<
  NativeClinicalMediaModality,
  ClinicalModalityStyleMeta
> = {
  ECG: {
    badgeClass: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/30",
    overlayBadgeClass: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/35",
    isCustom: false,
  },
  Radiographie: {
    badgeClass: "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30",
    overlayBadgeClass: "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/40",
    isCustom: false,
  },
  Scanner: {
    badgeClass: "bg-[#0B1E36] text-[#38BDF8] ring-1 ring-[#38BDF8]/35",
    overlayBadgeClass: "bg-[#0B1E36]/95 text-[#38BDF8] ring-1 ring-[#38BDF8]/40",
    isCustom: false,
  },
  Biologie: {
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    overlayBadgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    isCustom: false,
  },
  "Photo clinique": {
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    overlayBadgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    isCustom: false,
  },
};

export const QUICK_MODALITY_SUGGESTIONS = [
  "Échographie / Écho-Doppler",
  "IRM",
  "Endoscopie",
  "Monitorage / Scope",
  "EEG",
] as const;

export function isNativeClinicalModality(
  modality: string
): modality is NativeClinicalMediaModality {
  return (CLINICAL_MEDIA_MODALITIES as readonly string[]).includes(modality);
}

/**
 * Retourne le style UNIVEReSANTE d'une modalité standard ou personnalisée.
 * Les modalités personnalisées arborent un badge Bleu Nuit / Cyan Électrique #00A3E0 très lisible.
 */
export function getClinicalModalityMeta(
  modality: ClinicalMediaModality
): ClinicalModalityStyleMeta {
  if (isNativeClinicalModality(modality)) {
    return NATIVE_MODALITY_STYLES[modality];
  }
  return {
    badgeClass:
      "bg-[#0B1E36]/[0.07] text-[#0B1E36] ring-1 ring-[#00A3E0]/60 shadow-[inset_0_0_0_1px_rgba(0,163,224,0.12)]",
    overlayBadgeClass:
      "bg-[#0B1E36]/90 text-[#38BDF8] ring-1 ring-[#00A3E0]/70 backdrop-blur-sm shadow-sm",
    isCustom: true,
  };
}
