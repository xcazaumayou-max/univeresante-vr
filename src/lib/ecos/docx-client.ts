"use client";

import type { StecosStation } from "@/lib/ecos/stecos-generator";
import {
  exportEcosStationToDocx,
  type EcosDocxMediaLegend,
} from "@/lib/ecos/docx-exporter";
import { fetchLinkedEcosMedia } from "@/lib/ecos/ecos-media-service";

/**
 * Exporte une station ECOS complète au format Word (.docx) côté client,
 * en incluant automatiquement les légendes d'iconographies cliniques associées
 * (via `ecos_media_links` et `clinical_media`) si la fiche possède un identifiant en base.
 */
export async function exportStationWithMediaToDocx(
  station: StecosStation,
  ecosCaseId?: string | null
): Promise<string> {
  const linked = await fetchLinkedEcosMedia(ecosCaseId ?? station.savedCaseId);
  const mediaLegends: EcosDocxMediaLegend[] = linked.map((m) => ({
    title: m.title,
    modality: m.folder,
    clinical_notes: m.caption,
  }));
  return exportEcosStationToDocx(station, { mediaLegends });
}
