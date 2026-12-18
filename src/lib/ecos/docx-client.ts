"use client";

import { createClient } from "@/lib/supabase/client";
import type { StecosStation } from "@/lib/ecos/stecos-generator";
import {
  exportEcosStationToDocx,
  type EcosDocxMediaLegend,
} from "@/lib/ecos/docx-exporter";

/**
 * Récupère discrètement les légendes des iconographies cliniques associées à une
 * fiche ECOS (si elle est enregistrée en base). Ne bloque jamais l'export en cas
 * d'absence de médias ou d'erreur réseau.
 */
async function fetchAssociatedMediaLegends(
  ecosCaseId?: string | null
): Promise<EcosDocxMediaLegend[]> {
  if (!ecosCaseId) return [];
  try {
    const supabase = createClient();
    if (!supabase) return [];
    const { data, error } = await supabase
      .from("clinical_media")
      .select("title, modality, clinical_notes")
      .eq("ecos_case_id", ecosCaseId)
      .order("created_at", { ascending: true });

    if (error || !Array.isArray(data)) return [];
    return data
      .filter((row) => typeof row.title === "string" && row.title.trim().length > 0)
      .map((row) => ({
        title: String(row.title),
        modality: typeof row.modality === "string" ? row.modality : undefined,
        clinical_notes:
          typeof row.clinical_notes === "string" ? row.clinical_notes : null,
      }));
  } catch {
    return [];
  }
}

/**
 * Exporte une station ECOS complète au format Word (.docx) côté client,
 * en incluant automatiquement les légendes d'iconographies cliniques associées
 * si la fiche possède un identifiant en base.
 */
export async function exportStationWithMediaToDocx(
  station: StecosStation,
  ecosCaseId?: string | null
): Promise<string> {
  const mediaLegends = await fetchAssociatedMediaLegends(
    ecosCaseId ?? station.savedCaseId
  );
  return exportEcosStationToDocx(station, { mediaLegends });
}
