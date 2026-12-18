export const SUPER_ADMIN_EMAIL = "admin@univeresante.fr" as const;

export type UserRole = "lecteur" | "editeur" | "super_admin";

export function isSuperAdminEmail(email?: string | null): boolean {
  return (email ?? "").trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export function normalizeUserRole(
  raw?: string | null,
  email?: string | null
): UserRole {
  if (isSuperAdminEmail(email)) return "super_admin";
  const normalized = (raw ?? "").trim().toLowerCase();
  if (
    normalized === "editeur" ||
    normalized === "editor" ||
    normalized === "admin" ||
    normalized === "super_admin"
  ) {
    return "editeur";
  }
  return "lecteur";
}

export const VR_STATUSES = [
  "non_selectionne",
  "en_cours_de_creation",
  "recette_clinique",
  "publie",
] as const;

export type VrStatus = (typeof VR_STATUSES)[number];

/**
 * Normalise un statut VR brut issu de Supabase (y compris les anciennes clés
 * `a_definir`, `scenarisation`, `en_production` fusionnées en `en_cours_de_creation`).
 */
export function normalizeVrStatus(raw: unknown): VrStatus {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    val === "en_cours_de_creation" ||
    val === "a_definir" ||
    val === "scenarisation" ||
    val === "en_production"
  ) {
    return "en_cours_de_creation";
  }
  if (val === "recette_clinique") return "recette_clinique";
  if (val === "publie") return "publie";
  return "non_selectionne";
}

export type VrPriority = "basse" | "moyenne" | "haute" | "critique";

export type EcosDifficulty = "debutant" | "intermediaire" | "avance";

export type EcosCaseStatus = "brouillon" | "analyse_ia" | "valide" | "archive";

export const ECOS_CASE_FOLDERS = [
  "ECOS facultaire",
  "ECOS TACFA",
  "ECOS CCA",
  "ECOS IA",
] as const;

export type EcosCaseFolder = (typeof ECOS_CASE_FOLDERS)[number];

export function isEcosCaseFolder(value: unknown): value is EcosCaseFolder {
  return (
    typeof value === "string" &&
    (ECOS_CASE_FOLDERS as readonly string[]).includes(value)
  );
}

/**
 * Détermine de façon fiable le sous-dossier d'une fiche ECOS (colonne SQL `folder`,
 * repli dans `ai_analysis.folder`, puis détection automatique des stations STECOS IA).
 */
export function inferEcosCaseFolder(
  ecosCase?: Partial<Pick<EcosCase, "folder" | "ai_analysis" | "source_filename" | "tags">> | null
): EcosCaseFolder {
  if (!ecosCase) return "ECOS facultaire";
  if (isEcosCaseFolder(ecosCase.folder)) return ecosCase.folder;

  const analysis = (ecosCase.ai_analysis ?? {}) as Record<string, unknown>;
  if (isEcosCaseFolder(analysis.folder)) return analysis.folder;

  const hasStecosStation =
    Boolean(analysis.stecos_station) &&
    typeof analysis.stecos_station === "object";
  const srcLower = (ecosCase.source_filename ?? "").toLowerCase();
  const tags = Array.isArray(ecosCase.tags) ? ecosCase.tags : [];

  if (
    hasStecosStation ||
    srcLower.includes("stecos") ||
    tags.some((t) => t.toLowerCase() === "généré ia" || t.toLowerCase() === "genere ia")
  ) {
    return "ECOS IA";
  }

  return "ECOS facultaire";
}

export type PromptCategory =
  | "analyse_ecos"
  | "scenarisation_vr"
  | "patient_virtuel"
  | "debriefing"
  | "autre";

export type ClinicalExamType =
  | "ecg"
  | "radiographie"
  | "scanner"
  | "irm"
  | "echographie"
  | "biologie"
  | "endoscopie"
  | "dermatologie"
  | "auscultation_audio"
  | "video_clinique"
  | "document_pdf"
  | "autre";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  institution: string | null;
  specialty: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface EcosSddMetadata {
  pedagogical_objective?: string;
  prerequisites?: string;
  vr_format?: "360_video" | "3d_realtime" | "hybride";
  target_headset?: string;
  estimated_duration_min?: number;
  competences?: EcosCompetence[];
  is_vr_scenario?: boolean;
  [key: string]: unknown;
}

export const SDD_FAMILIES = [
  "Symptômes et signes cliniques",
  "Données paracliniques",
  "Prise en charge aiguë et chronique",
  "Prévention",
  "Situations diverses et relationnelles",
] as const;

export type SddFamily = (typeof SDD_FAMILIES)[number];

export function getSddFamilyByNumber(sddNumber: number): SddFamily {
  if (sddNumber <= 177) return "Symptômes et signes cliniques";
  if (sddNumber <= 237) return "Données paracliniques";
  if (sddNumber <= 301) return "Prise en charge aiguë et chronique";
  if (sddNumber <= 325) return "Prévention";
  return "Situations diverses et relationnelles";
}

export const ECOS_COMPETENCES = [
  "Entretien/Interrogatoire",
  "Examen clinique",
  "Urgence vitale",
  "Synthèse de résultats d’examen paracliniques",
  "Stratégie pertinente de la prise en charge",
  "Stratégie diagnostique",
  "Procédure",
  "Iconographie",
  "Education/prévention",
  "Annonce/ Information au patient",
  "Communication interprofessionnelle",
] as const;

export type EcosCompetence = (typeof ECOS_COMPETENCES)[number];

export function isEcosCompetence(value: unknown): value is EcosCompetence {
  return (
    typeof value === "string" &&
    (ECOS_COMPETENCES as readonly string[]).includes(value)
  );
}

export function normalizeEcosCompetence(
  value?: string | null
): EcosCompetence {
  if (!value) return "Stratégie diagnostique";
  const trimmed = value.trim();
  if (isEcosCompetence(trimmed)) return trimmed;

  // Normalisation apostrophe droite -> apostrophe typographique
  const typographic = trimmed.replace(/'/g, "’");
  if (isEcosCompetence(typographic)) return typographic;

  const lower = trimmed.toLowerCase();
  if (lower.includes("urgence")) return "Urgence vitale";
  if (lower.includes("annonce") || lower.includes("information")) {
    return "Annonce/ Information au patient";
  }
  if (lower.includes("interprofession")) {
    return "Communication interprofessionnelle";
  }
  if (lower.includes("entretien") || lower.includes("interrogatoire") || lower.includes("éthique")) {
    return "Entretien/Interrogatoire";
  }
  if (lower.includes("examen clinique") || lower.includes("sémiologie")) {
    return "Examen clinique";
  }
  if (lower.includes("procédure") || lower.includes("geste")) {
    return "Procédure";
  }
  if (lower.includes("iconographie")) return "Iconographie";
  if (lower.includes("paraclinique") || lower.includes("synthèse")) {
    return "Synthèse de résultats d’examen paracliniques";
  }
  if (lower.includes("prévention") || lower.includes("education") || lower.includes("éducation") || lower.includes("chronique")) {
    return "Education/prévention";
  }
  if (lower.includes("prise en charge")) {
    return "Stratégie pertinente de la prise en charge";
  }
  return "Stratégie diagnostique";
}

export interface EcosSdd {
  id: string;
  sdd_number: number;
  code: string;
  title: string;
  famille?: SddFamily | null;
  competence: EcosCompetence;
  competences?: EcosCompetence[];
  specialties: string[];
  vr_status: VrStatus;
  vr_priority: VrPriority;
  vr_environment: string | null;
  vr_scenario_summary: string | null;
  vr_build_url: string | null;
  target_release_date: string | null;
  validation_date?: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_by_name?: string | null;
  metadata: EcosSddMetadata;
  created_at: string;
  updated_at: string;
}

export function normalizeEcosCompetencesList(
  list?: unknown,
  fallbackSingle?: string | null
): EcosCompetence[] {
  const unique = new Set<EcosCompetence>();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === "string" && item.trim()) {
        unique.add(normalizeEcosCompetence(item));
      }
    }
  }
  if (unique.size === 0 && fallbackSingle) {
    unique.add(normalizeEcosCompetence(fallbackSingle));
  }
  return Array.from(unique);
}

export function getItemCompetences(item: Pick<EcosSdd, "competence" | "competences" | "metadata">): EcosCompetence[] {
  if (Array.isArray(item.competences) && item.competences.length > 0) {
    return normalizeEcosCompetencesList(item.competences, item.competence);
  }
  if (Array.isArray(item.metadata?.competences) && item.metadata.competences.length > 0) {
    return normalizeEcosCompetencesList(item.metadata.competences, item.competence);
  }
  return [normalizeEcosCompetence(item.competence)];
}

/**
 * Détermine si une ligne de `public.ecos_sdd` correspond à un véritable scénario VR
 * créé/édité par l'équipe (et non à une simple fiche de référence issue du seed 356 SDD).
 */
export function isActiveVrScenario(item: EcosSdd): boolean {
  const raw = String(item.vr_status ?? "").trim();
  if (raw === "non_selectionne" || raw === "archive") return false;
  if (item.metadata?.is_vr_scenario === true) return true;
  if (
    raw === "en_cours_de_creation" ||
    raw === "scenarisation" ||
    raw === "en_production" ||
    raw === "recette_clinique" ||
    raw === "publie"
  ) {
    return true;
  }
  if (item.created_by || item.created_by_name?.trim()) return true;
  if (item.vr_scenario_summary?.trim()) return true;
  if (item.metadata?.pedagogical_objective?.trim()) return true;
  if (item.vr_build_url?.trim()) return true;
  return false;
}

export interface EcosCase {
  id: string;
  title: string;
  sdd_id: string | null;
  sdd_codes: string[];
  specialty: string;
  domain: string | null;
  difficulty: EcosDifficulty;
  duration_minutes: number;
  source_filename: string | null;
  source_storage_path: string | null;
  raw_content: string | null;
  student_instructions: string | null;
  patient_script: string | null;
  examiner_grid: unknown[];
  ai_analysis: Record<string, unknown>;
  tags: string[];
  vr_compatible: boolean;
  folder?: EcosCaseFolder;
  status: EcosCaseStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiPrompt {
  id: string;
  title: string;
  description: string | null;
  category: PromptCategory;
  prompt_template: string;
  system_instruction: string | null;
  variables: unknown[];
  recommended_model: string;
  tags: string[];
  is_public: boolean;
  is_favorite: boolean;
  usage_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaFolder {
  id: string;
  name: string;
  parent_id: string | null;
  description: string | null;
  specialty: string | null;
  color: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaFile {
  id: string;
  folder_id: string | null;
  ecos_case_id: string | null;
  sdd_id: string | null;
  title: string;
  description: string | null;
  exam_type: ClinicalExamType;
  storage_bucket: string;
  storage_path: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  clinical_findings: string | null;
  is_anonymized: boolean;
  tags: string[];
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export const CLINICAL_MEDIA_MODALITIES = [
  "ECG",
  "Radiographie",
  "Scanner",
  "Biologie",
  "Photo clinique",
] as const;

export type NativeClinicalMediaModality =
  (typeof CLINICAL_MEDIA_MODALITIES)[number];

/** Modalités standard + modalités personnalisées créées dynamiquement par l'équipe */
export type ClinicalMediaModality =
  | NativeClinicalMediaModality
  | (string & {});

export function normalizeClinicalModality(
  raw?: string | null
): ClinicalMediaModality {
  const trimmed = raw?.trim();
  if (!trimmed) return "ECG";

  const lower = trimmed.toLowerCase();
  const nativeMatch = CLINICAL_MEDIA_MODALITIES.find(
    (mod) => mod.toLowerCase() === lower
  );
  if (nativeMatch) return nativeMatch;

  return trimmed;
}

export interface ClinicalMediaItem {
  id: string;
  title: string;
  modality: ClinicalMediaModality;
  specialty: string;
  sdd_number: number | null;
  sdd_code: string | null;
  sdd_title: string | null;
  ecos_case_id: string | null;
  sdd_id: string | null;
  public_url: string;
  storage_path: string;
  original_size_bytes: number;
  compressed_size_bytes: number;
  width: number | null;
  height: number | null;
  clinical_notes: string | null;
  created_by: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export const PROMPT_LIBRARY_CATEGORIES = [
  "Simulation Patient / Script d'acteur",
  "Scénario immersif & Dialogues VR",
] as const;

export type NativePromptLibraryCategory =
  (typeof PROMPT_LIBRARY_CATEGORIES)[number];

/** Catégories natives + catégories personnalisées créées dynamiquement par l'équipe */
export type PromptLibraryCategory =
  | NativePromptLibraryCategory
  | (string & {});

/**
 * Détecte les deux anciennes catégories retirées de la Promptothèque
 * (« Génération de cas ECOS / d'ECOS » et « Grille critériée d'évaluation »)
 * quelles que soient la casse, les accents ou les apostrophes.
 */
export function isRemovedPromptCategory(raw?: string | null): boolean {
  if (!raw) return false;
  const normalized = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ");

  return (
    normalized === "generation de cas ecos" ||
    normalized === "generation de cas d'ecos" ||
    normalized === "grille criteriee d'evaluation" ||
    normalized === "grille d'evaluation" ||
    normalized === "grille_evaluation" ||
    normalized === "cas_clinique"
  );
}

export function normalizePromptCategory(raw?: string | null): PromptLibraryCategory {
  const trimmed = raw?.trim();
  if (!trimmed) return "Simulation Patient / Script d'acteur";

  const lower = trimmed.toLowerCase();
  if (lower === "patient standardisé / script d'acteur") {
    return "Simulation Patient / Script d'acteur";
  }

  const nativeMatch = PROMPT_LIBRARY_CATEGORIES.find(
    (cat) => cat.toLowerCase() === lower
  );
  if (nativeMatch) return nativeMatch;

  return trimmed;
}

export interface PromptLibraryItem {
  id: string;
  title: string;
  description: string;
  category: PromptLibraryCategory;
  prompt_content: string;
  competence_tags: string[];
  variables: string[];
  recommended_model: string;
  is_public: boolean;
  is_official: boolean;
  usage_count: number;
  created_by: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocFolder {
  id: string;
  name: string;
  parent_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DocFile {
  id: string;
  name: string;
  folder_id: string | null;
  storage_path: string;
  file_size: number;
  uploaded_by: string | null;
  created_at: string;
}

export type ScenarioAssignmentType = "vr_sdd" | "ecos_case";

export interface ScenarioAssignment {
  id: string;
  scenario_id: string;
  scenario_type: ScenarioAssignmentType;
  user_id: string | null;
  external_name: string | null;
  assigned_by: string | null;
  assigned_at: string;
}

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  lecteur: "Lecteur (Lecture seule)",
  editeur: "Éditeur pédagogique (Édition complète)",
  super_admin: "Super-Administrateur",
};
