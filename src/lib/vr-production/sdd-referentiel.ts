import {
  getSddFamilyByNumber,
  normalizeEcosCompetence,
  type EcosSdd,
} from "@/types/database";
import { formatSddCode } from "@/lib/vr-production/constants";
import {
  OFFICIAL_R2C_SDD_CATALOG,
  type SddReferenceEntry,
} from "@/lib/vr-production/sdd-data-356";

export { OFFICIAL_R2C_SDD_CATALOG, type SddReferenceEntry };

export interface ProfileSummary {
  id: string;
  full_name: string | null;
  email: string;
}

/**
 * Normalise une chaîne pour une recherche tolérante aux accents et à la casse.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Parse un champ numéro/code SDD tolérant :
 * "4", "04", "004", "SDD 4", "SDD4", "SDD-4", "SDD-004", "sdd 04" -> 4
 */
export function parseSddNumberInput(raw: string): number | null {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;

  const match = cleaned.match(/^(?:SDD[\s\-_]*)?0*(\d{1,3})$/);
  if (!match) return null;

  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * Fusionne les SDD enregistrées dans Supabase (`public.ecos_sdd`) avec le
 * référentiel national officiel des 356 SDD R2C.
 */
export function buildMergedSddCatalog(dbItems: EcosSdd[]): SddReferenceEntry[] {
  const byNumber = new Map<number, SddReferenceEntry>();

  for (const ref of OFFICIAL_R2C_SDD_CATALOG) {
    byNumber.set(ref.sdd_number, { ...ref, inDatabase: false });
  }

  for (const item of dbItems) {
    const existing = byNumber.get(item.sdd_number);
    byNumber.set(item.sdd_number, {
      sdd_number: item.sdd_number,
      code: item.code || formatSddCode(item.sdd_number),
      title: item.title,
      famille: item.famille ?? existing?.famille ?? getSddFamilyByNumber(item.sdd_number),
      specialties:
        (item.specialties ?? []).length > 0
          ? item.specialties
          : existing?.specialties ?? [],
      competence: normalizeEcosCompetence(
        item.competence ?? existing?.competence
      ),
      inDatabase: true,
    });
  }

  return Array.from(byNumber.values()).sort(
    (a, b) => a.sdd_number - b.sdd_number
  );
}

/**
 * Résout le nom d'affichage du créateur d'un scénario VR :
 * 1. `item.created_by_name` (stocké en base)
 * 2. `profiles.full_name` (si `created_by` correspond à un profil chargé)
 * 3. `profiles.email` (repli email)
 * 4. "Non renseigné"
 */
export function resolveCreatorName(
  item: Pick<EcosSdd, "created_by" | "created_by_name">,
  profilesById?: Record<string, ProfileSummary>
): string {
  const direct = item.created_by_name?.trim();
  if (direct) return direct;

  if (item.created_by && profilesById?.[item.created_by]) {
    const prof = profilesById[item.created_by];
    const full = prof.full_name?.trim();
    if (full) return full;
    if (prof.email?.trim()) return prof.email.trim();
  }

  return "Non renseigné";
}
