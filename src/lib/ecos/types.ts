import {
  getSddFamilyByNumber,
  inferEcosCaseFolder,
  isEcosCaseFolder,
  normalizeEcosCompetence,
  normalizeEcosCompetencesList,
  type EcosCase,
  type EcosCaseFolder,
  type EcosCaseStatus,
  type EcosCompetence,
  type EcosDifficulty,
  type SddFamily,
} from "@/types/database";
import { OFFICIAL_R2C_SDD_CATALOG } from "@/lib/vr-production/sdd-data-356";
import { formatSddCode } from "@/lib/vr-production/constants";

export interface EcosCriterionItem {
  id: string;
  competence: EcosCompetence;
  criterion: string;
  type: "binaire" | "points";
  points: number;
  expected_detail: string;
}

export interface EcosCandidateBrief {
  duration_minutes: number;
  context: string;
  mission: string;
  do_not: string;
}

export interface EcosPatientProfile {
  identity: string;
  attitude: string;
  spontaneous_statements: string;
  answers_open_questions: string;
  answers_closed_questions: string;
  clinical_constants: string;
}

export interface EcosDocimologyAnalysis {
  summary: string;
  strengths: string[];
  improvements: string[];
  vr_suitability_reason: string;
  vr_environment_suggestion: string;
  vr_pedagogical_objective: string;
  vr_pitch: string;
}

export interface EcosFolderStyleMeta {
  label: EcosCaseFolder;
  shortDesc: string;
  badgeCls: string;
  activeTabCls: string;
  countBadgeCls: string;
}

export const ECOS_FOLDER_META: Record<EcosCaseFolder, EcosFolderStyleMeta> = {
  "ECOS facultaire": {
    label: "ECOS facultaire",
    shortDesc: "Annales et stations facultaires UVSQ",
    badgeCls: "bg-sky-50 text-[#0369A1] ring-1 ring-[#00A3E0]/30",
    activeTabCls:
      "border-[#00A3E0] bg-[#EEF9FE] text-[#0B1E36] ring-1 ring-[#00A3E0]/30",
    countBadgeCls: "bg-[#00A3E0]/15 text-[#0369A1]",
  },
  "ECOS TACFA": {
    label: "ECOS TACFA",
    shortDesc: "Stations et entraînements TACFA",
    badgeCls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    activeTabCls:
      "border-amber-400 bg-amber-50/80 text-[#0B1E36] ring-1 ring-amber-300/60",
    countBadgeCls: "bg-amber-100 text-amber-800",
  },
  "ECOS CCA": {
    label: "ECOS CCA",
    shortDesc: "Stations conçues par les CCA",
    badgeCls: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/25",
    activeTabCls:
      "border-[#8B0E3E] bg-[#FDF2F6] text-[#0B1E36] ring-1 ring-[#8B0E3E]/25",
    countBadgeCls: "bg-[#8B0E3E]/15 text-[#8B0E3E]",
  },
  "ECOS IA": {
    label: "ECOS IA",
    shortDesc: "Stations générées via l'assistant IA",
    badgeCls: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
    activeTabCls:
      "border-violet-400 bg-violet-50/80 text-[#0B1E36] ring-1 ring-violet-300/60",
    countBadgeCls: "bg-violet-100 text-violet-700",
  },
};

export interface StructuredEcosDraft {
  id?: string;
  clientKey?: string;
  title: string;
  folder: EcosCaseFolder;
  sdd_number: number | null;
  sdd_code: string;
  sdd_title: string;
  sdd_famille: SddFamily | null;
  specialty: string;
  competences: EcosCompetence[];
  difficulty: EcosDifficulty;
  duration_minutes: number;
  source_filename: string | null;
  tags: string[];
  vr_compatible: boolean;
  status: EcosCaseStatus;
  candidate_brief: EcosCandidateBrief;
  patient_profile: EcosPatientProfile;
  examiner_grid: EcosCriterionItem[];
  docimology: EcosDocimologyAnalysis;
  created_by?: string | null;
  created_by_name?: string | null;
  created_at?: string;
}

export function formatCandidateInstructionsText(
  brief: EcosCandidateBrief
): string {
  const parts = [
    `Durée impartie : ${brief.duration_minutes} minutes`,
    brief.context ? `Contexte clinique :\n${brief.context}` : "",
    brief.mission ? `Mission du candidat :\n${brief.mission}` : "",
    brief.do_not ? `Consignes particulières / Limites :\n${brief.do_not}` : "",
  ].filter(Boolean);
  return parts.join("\n\n");
}

export function formatPatientScriptText(profile: EcosPatientProfile): string {
  const parts = [
    profile.identity ? `Identité & Motif :\n${profile.identity}` : "",
    profile.attitude ? `Attitude & Comportement :\n${profile.attitude}` : "",
    profile.spontaneous_statements
      ? `Éléments à dire spontanément :\n${profile.spontaneous_statements}`
      : "",
    profile.answers_open_questions
      ? `Réponses aux questions ouvertes :\n${profile.answers_open_questions}`
      : "",
    profile.answers_closed_questions
      ? `Réponses uniquement sur questions ciblées/fermées :\n${profile.answers_closed_questions}`
      : "",
    profile.clinical_constants
      ? `Constantes & Examen physique :\n${profile.clinical_constants}`
      : "",
  ].filter(Boolean);
  return parts.join("\n\n");
}

export function computeGridTotalPoints(grid: EcosCriterionItem[]): number {
  const sum = grid.reduce(
    (acc, item) => acc + (Number.isFinite(item.points) ? item.points : 0),
    0
  );
  return Math.round(sum * 10) / 10;
}

export function lookupOfficialSdd(sddNumber: number | null | undefined) {
  if (!sddNumber || !Number.isFinite(sddNumber)) return null;
  return (
    OFFICIAL_R2C_SDD_CATALOG.find((entry) => entry.sdd_number === sddNumber) ??
    null
  );
}

export function ecosDraftToDbPayload(
  draft: StructuredEcosDraft,
  options: {
    userId: string | null;
    creatorName: string;
    matchedSddId: string | null;
  }
) {
  const official = lookupOfficialSdd(draft.sdd_number);
  const sddCode =
    draft.sdd_code.trim() ||
    (draft.sdd_number ? formatSddCode(draft.sdd_number) : "");
  const sddCodes = sddCode ? [sddCode] : [];

  const competences =
    draft.competences.length > 0
      ? draft.competences
      : (["Stratégie diagnostique"] as EcosCompetence[]);

  const folder: EcosCaseFolder = isEcosCaseFolder(draft.folder)
    ? draft.folder
    : "ECOS facultaire";

  return {
    title: draft.title.trim() || "Cas ECOS sans titre",
    folder,
    sdd_id: options.matchedSddId,
    sdd_codes: sddCodes,
    specialty: draft.specialty.trim() || "Médecine générale",
    domain: competences[0],
    difficulty: draft.difficulty,
    duration_minutes: Math.max(1, Math.min(30, draft.duration_minutes || 8)),
    source_filename: draft.source_filename,
    source_storage_path: null,
    raw_content: null,
    student_instructions: formatCandidateInstructionsText(
      draft.candidate_brief
    ),
    patient_script: formatPatientScriptText(draft.patient_profile),
    examiner_grid: draft.examiner_grid,
    ai_analysis: {
      folder,
      sdd_number: draft.sdd_number,
      sdd_code: sddCode,
      sdd_title: official?.title ?? draft.sdd_title,
      sdd_famille:
        draft.sdd_famille ??
        (draft.sdd_number ? getSddFamilyByNumber(draft.sdd_number) : null),
      competences,
      candidate_brief: draft.candidate_brief,
      patient_profile: draft.patient_profile,
      docimology: draft.docimology,
      created_by_name: draft.created_by_name || options.creatorName,
    },
    tags: draft.tags,
    vr_compatible: draft.vr_compatible,
    status: draft.status === "brouillon" ? "analyse_ia" : draft.status,
    created_by: draft.created_by ?? options.userId,
  };
}

export function dbCaseToEcosDraft(dbCase: EcosCase): StructuredEcosDraft {
  const analysis = (dbCase.ai_analysis ?? {}) as Record<string, unknown>;

  const rawSddNum =
    typeof analysis.sdd_number === "number"
      ? analysis.sdd_number
      : dbCase.sdd_codes?.[0]
      ? Number.parseInt(dbCase.sdd_codes[0].replace(/\D/g, ""), 10) || null
      : null;

  const official = lookupOfficialSdd(rawSddNum);

  const competences = normalizeEcosCompetencesList(
    analysis.competences,
    dbCase.domain
  );

  const briefRaw = (analysis.candidate_brief ?? {}) as Partial<EcosCandidateBrief>;
  const patientRaw = (analysis.patient_profile ??
    {}) as Partial<EcosPatientProfile>;
  const docRaw = (analysis.docimology ?? {}) as Partial<EcosDocimologyAnalysis>;

  const rawGrid = Array.isArray(dbCase.examiner_grid)
    ? dbCase.examiner_grid
    : [];

  const examinerGrid: EcosCriterionItem[] = rawGrid.map((item, idx) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    return {
      id: typeof rec.id === "string" ? rec.id : `crit-${idx + 1}`,
      competence: normalizeEcosCompetence(
        typeof rec.competence === "string" ? rec.competence : competences[0]
      ),
      criterion: typeof rec.criterion === "string" ? rec.criterion : "",
      type: rec.type === "points" ? "points" : "binaire",
      points: typeof rec.points === "number" ? rec.points : 1,
      expected_detail:
        typeof rec.expected_detail === "string" ? rec.expected_detail : "",
    };
  });

  return {
    id: dbCase.id,
    title: dbCase.title,
    folder: inferEcosCaseFolder(dbCase),
    sdd_number: rawSddNum,
    sdd_code:
      (typeof analysis.sdd_code === "string" && analysis.sdd_code) ||
      dbCase.sdd_codes?.[0] ||
      (rawSddNum ? formatSddCode(rawSddNum) : ""),
    sdd_title:
      (typeof analysis.sdd_title === "string" && analysis.sdd_title) ||
      official?.title ||
      "",
    sdd_famille:
      (typeof analysis.sdd_famille === "string"
        ? (analysis.sdd_famille as SddFamily)
        : null) ?? (rawSddNum ? getSddFamilyByNumber(rawSddNum) : null),
    specialty: dbCase.specialty,
    competences:
      competences.length > 0 ? competences : ["Stratégie diagnostique"],
    difficulty: dbCase.difficulty,
    duration_minutes: dbCase.duration_minutes || 8,
    source_filename: dbCase.source_filename,
    tags: dbCase.tags ?? [],
    vr_compatible: dbCase.vr_compatible,
    status: dbCase.status,
    candidate_brief: {
      duration_minutes: briefRaw.duration_minutes ?? dbCase.duration_minutes ?? 8,
      context: briefRaw.context ?? dbCase.student_instructions ?? "",
      mission: briefRaw.mission ?? "",
      do_not: briefRaw.do_not ?? "",
    },
    patient_profile: {
      identity: patientRaw.identity ?? "",
      attitude: patientRaw.attitude ?? "",
      spontaneous_statements:
        patientRaw.spontaneous_statements ?? dbCase.patient_script ?? "",
      answers_open_questions: patientRaw.answers_open_questions ?? "",
      answers_closed_questions: patientRaw.answers_closed_questions ?? "",
      clinical_constants: patientRaw.clinical_constants ?? "",
    },
    examiner_grid: examinerGrid,
    docimology: {
      summary: docRaw.summary ?? "",
      strengths: Array.isArray(docRaw.strengths) ? docRaw.strengths : [],
      improvements: Array.isArray(docRaw.improvements)
        ? docRaw.improvements
        : [],
      vr_suitability_reason: docRaw.vr_suitability_reason ?? "",
      vr_environment_suggestion: docRaw.vr_environment_suggestion ?? "",
      vr_pedagogical_objective: docRaw.vr_pedagogical_objective ?? "",
      vr_pitch: docRaw.vr_pitch ?? "",
    },
    created_by: dbCase.created_by,
    created_by_name:
      typeof analysis.created_by_name === "string"
        ? analysis.created_by_name
        : null,
    created_at: dbCase.created_at,
  };
}
