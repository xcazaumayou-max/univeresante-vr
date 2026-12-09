import {
  getItemCompetences,
  type EcosSdd,
  type EcosSddMetadata,
  type VrPriority,
  type VrStatus,
} from "@/types/database";

export interface VrStageConfig {
  id: Exclude<VrStatus, "archive">;
  step: number;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  dotClass: string;
  columnHeaderClass: string;
  progressBarClass: string;
}

export const VR_PIPELINE_STAGES: VrStageConfig[] = [
  {
    id: "non_selectionne",
    step: 0,
    label: "Non sélectionné",
    shortLabel: "Non sélectionné",
    description: "SDD à pourvoir, en attente de prise en charge par un créateur.",
    badgeClass: "bg-slate-100 text-slate-600 ring-1 ring-slate-200/90",
    dotClass: "bg-slate-400",
    columnHeaderClass: "border-t-slate-400 bg-slate-100/80",
    progressBarClass: "bg-slate-400",
  },
  {
    id: "a_definir",
    step: 1,
    label: "À scénariser",
    shortLabel: "À scénariser",
    description: "SDD attribuée, cahier des charges pédagogique à rédiger.",
    badgeClass: "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30",
    dotClass: "bg-[#00A3E0]",
    columnHeaderClass: "border-t-[#00A3E0] bg-[#EEF9FE]/80",
    progressBarClass: "bg-[#00A3E0]",
  },
  {
    id: "scenarisation",
    step: 2,
    label: "Storyboard / Dialogues",
    shortLabel: "Storyboard",
    description: "Arbre décisionnel, répliques patient et interactions VR en cours.",
    badgeClass: "bg-sky-50 text-sky-800 ring-1 ring-[#38BDF8]/40",
    dotClass: "bg-[#38BDF8]",
    columnHeaderClass: "border-t-[#38BDF8] bg-sky-50/70",
    progressBarClass: "bg-[#38BDF8]",
  },
  {
    id: "en_production",
    step: 3,
    label: "Tournage 360° / Modélisation 3D",
    shortLabel: "360° / 3D",
    description: "Captation vidéo 360°, assets 3D, audio spatial et intégration Unity.",
    badgeClass: "bg-[#0B1E36]/10 text-[#0B1E36] ring-1 ring-[#0B1E36]/20",
    dotClass: "bg-[#0B1E36]",
    columnHeaderClass: "border-t-[#0B1E36] bg-[#0B1E36]/[0.05]",
    progressBarClass: "bg-[#0B1E36]",
  },
  {
    id: "recette_clinique",
    step: 4,
    label: "Test pédagogique",
    shortLabel: "Test péda.",
    description: "Relecture clinique, test d'ergonomie casque et validation ECOS.",
    badgeClass: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/25",
    dotClass: "bg-[#8B0E3E]",
    columnHeaderClass: "border-t-[#8B0E3E] bg-[#FDF2F6]/70",
    progressBarClass: "bg-[#8B0E3E]",
  },
  {
    id: "publie",
    step: 5,
    label: "Validé / Casque",
    shortLabel: "Validé / Casque",
    description: "Scénario validé, compilé et disponible sur la flotte de casques VR.",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    dotClass: "bg-emerald-500",
    columnHeaderClass: "border-t-emerald-500 bg-emerald-50/60",
    progressBarClass: "bg-emerald-500",
  },
];

export const VR_ACTIVE_STAGES = VR_PIPELINE_STAGES.filter((s) => s.step >= 1);

export const VR_STAGE_BY_ID: Record<VrStatus, VrStageConfig> = {
  non_selectionne: VR_PIPELINE_STAGES[0],
  a_definir: VR_PIPELINE_STAGES[1],
  scenarisation: VR_PIPELINE_STAGES[2],
  en_production: VR_PIPELINE_STAGES[3],
  recette_clinique: VR_PIPELINE_STAGES[4],
  publie: VR_PIPELINE_STAGES[5],
  archive: {
    id: "non_selectionne",
    step: 0,
    label: "Archivé",
    shortLabel: "Archivé",
    description: "Scénario archivé.",
    badgeClass: "bg-slate-100 text-slate-500 ring-1 ring-slate-200",
    dotClass: "bg-slate-300",
    columnHeaderClass: "border-t-slate-300 bg-slate-50",
    progressBarClass: "bg-slate-300",
  },
};

export interface PriorityConfig {
  id: VrPriority;
  label: string;
  badgeClass: string;
  dotClass: string;
  weight: number;
}

export const VR_PRIORITIES: PriorityConfig[] = [
  {
    id: "critique",
    label: "Urgence vitale / Critique",
    badgeClass: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/30",
    dotClass: "bg-[#8B0E3E]",
    weight: 4,
  },
  {
    id: "haute",
    label: "Priorité haute",
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    dotClass: "bg-amber-500",
    weight: 3,
  },
  {
    id: "moyenne",
    label: "Priorité moyenne",
    badgeClass: "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30",
    dotClass: "bg-[#00A3E0]",
    weight: 2,
  },
  {
    id: "basse",
    label: "Priorité basse",
    badgeClass: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
    dotClass: "bg-slate-400",
    weight: 1,
  },
];

export const PRIORITY_BY_ID: Record<VrPriority, PriorityConfig> = {
  critique: VR_PRIORITIES[0],
  haute: VR_PRIORITIES[1],
  moyenne: VR_PRIORITIES[2],
  basse: VR_PRIORITIES[3],
};

export const MEDICAL_SPECIALTIES = [
  "Médecine d'urgence",
  "Cardiologie",
  "Pneumologie",
  "Neurologie",
  "Médecine interne",
  "Médecine générale",
  "Anesthésie-Réanimation",
  "Pédiatrie",
  "Psychiatrie",
  "Hépato-Gastro-Entérologie",
  "Gynécologie-Obstétrique",
  "Chirurgie",
  "Infectiologie",
  "Gériatrie",
  "Oncologie",
  "Dermatologie",
  "Néphrologie",
  "Endocrinologie",
] as const;

export { ECOS_COMPETENCES } from "@/types/database";

export const VR_ENVIRONMENTS = [
  "Box des urgences",
  "Salle de déchoquage (SAUV)",
  "Cabinet de médecine générale",
  "Chambre hospitalière CHU",
  "Salle d'annonce / Consultation",
  "Bloc opératoire / SSPI",
  "Domicile patient / EHPAD",
  "Ambulance SMUR / Pré-hospitalier",
] as const;

export const VR_FORMATS = [
  { id: "360_video", label: "Tournage Vidéo 360°" },
  { id: "3d_realtime", label: "Modélisation 3D temps réel" },
  { id: "hybride", label: "Hybride (360° + Interactions 3D)" },
] as const;

export function getVrFormatLabel(
  format?: EcosSddMetadata["vr_format"]
): string {
  return (
    VR_FORMATS.find((f) => f.id === format)?.label ?? "Non précisé"
  );
}

export function formatSddCode(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return "SDD-001";
  return `SDD-${String(Math.floor(num)).padStart(3, "0")}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatValidationDateFr(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return trimmed;
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

export const FRENCH_MONTHS = [
  { value: "01", label: "Janvier" },
  { value: "02", label: "Février" },
  { value: "03", label: "Mars" },
  { value: "04", label: "Avril" },
  { value: "05", label: "Mai" },
  { value: "06", label: "Juin" },
  { value: "07", label: "Juillet" },
  { value: "08", label: "Août" },
  { value: "09", label: "Septembre" },
  { value: "10", label: "Octobre" },
  { value: "11", label: "Novembre" },
  { value: "12", label: "Décembre" },
] as const;

export function getAcademicCampaignRange(
  campaign: string
): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{4})$/.exec(campaign);
  if (!match) return null;
  return {
    from: `${match[1]}-09-01`,
    to: `${match[2]}-08-31`,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  if (str.includes(";") || str.includes('"') || str.includes(",")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSddToCsv(
  rows: EcosSdd[],
  options?: {
    filenamePrefix?: string;
    getCreatorName?: (row: EcosSdd) => string;
  }
) {
  const filenamePrefix = options?.filenamePrefix ?? "univeresante-vr-sdd";
  const getCreatorName =
    options?.getCreatorName ??
    ((row: EcosSdd) => row.created_by_name?.trim() || "Non renseigné");

  const headers = [
    "Code SDD",
    "Numéro",
    "Intitulé SDD",
    "Famille R2C",
    "Compétence",
    "Spécialités",
    "Urgence / Priorité",
    "Étape Production VR",
    "Progression (%)",
    "Créé par",
    "Environnement VR",
    "Format VR",
    "Casque cible",
    "Objectif pédagogique d'immersion",
    "Pitch clinique",
    "Prérequis",
    "Date cible",
    "Date de validation",
    "Lien build / ressource",
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(";"),
    ...rows.map((row) => {
      const stage = VR_STAGE_BY_ID[row.vr_status];
      const priority = PRIORITY_BY_ID[row.vr_priority];
      const progress = Math.round((stage.step / 5) * 100);
      const meta = row.metadata ?? {};

      return [
        row.code,
        row.sdd_number,
        row.title,
        row.famille ?? "",
        getItemCompetences(row).join(" | "),
        (row.specialties ?? []).join(" | "),
        priority.label,
        stage.label,
        `${progress}%`,
        getCreatorName(row),
        row.vr_environment ?? "",
        getVrFormatLabel(meta.vr_format),
        meta.target_headset ?? "",
        meta.pedagogical_objective ?? "",
        row.vr_scenario_summary ?? "",
        meta.prerequisites ?? "",
        row.target_release_date ?? "",
        formatValidationDateFr(row.validation_date) ?? "",
        row.vr_build_url ?? "",
      ]
        .map(escapeCsvCell)
        .join(";");
    }),
  ];

  const bom = "\uFEFF";
  const blob = new Blob([bom + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filenamePrefix}-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export type SampleSddSeed = Omit<
  EcosSdd,
  "id" | "assigned_to" | "created_by" | "created_by_name" | "created_at" | "updated_at"
>;

export const SAMPLE_SDD_SCENARIOS: SampleSddSeed[] = [
  {
    sdd_number: 4,
    code: "SDD-004",
    title: "Douleur abdominale",
    competence: "Stratégie diagnostique",
    specialties: ["Hépato-Gastro-Entérologie", "Chirurgie", "Médecine d'urgence"],
    vr_status: "a_definir",
    vr_priority: "haute",
    vr_environment: "Box des urgences",
    vr_scenario_summary:
      "Patient de 34 ans consultant aux urgences pour une douleur abdominale aiguë débutée en région péri-ombilicale puis migrée en fosse iliaque droite avec fébricule à 38,2 °C et défense localisée. L'étudiant conduit l'interrogatoire, évalue les signes péritonéaux et prescrit l'imagerie adaptée.",
    vr_build_url: null,
    target_release_date: "2027-04-01",
    metadata: {
      pedagogical_objective:
        "Hiérarchiser les hypothèses devant une douleur abdominale aiguë et identifier les signes d'urgence chirurgicale en situation d'examen immersif.",
      prerequisites:
        "Sémiologie digestive, examen physique abdominal, item R2C 269 (Douleurs abdominales aiguës).",
      vr_format: "360_video",
      target_headset: "Pico 4 Enterprise",
      estimated_duration_min: 8,
    },
  },
  {
    sdd_number: 38,
    code: "SDD-038",
    title: "État de mort apparente (Arrêt cardio-respiratoire)",
    competence: "Urgence vitale",
    specialties: ["Anesthésie-Réanimation", "Médecine d'urgence", "Cardiologie"],
    vr_status: "a_definir",
    vr_priority: "critique",
    vr_environment: "Chambre hospitalière CHU",
    vr_scenario_summary:
      "Chambre de service de médecine : un patient s'effondre devant l'infirmière. L'apprenant doit vérifier la conscience et la ventilation, déclencher l'alerte, coordonner le massage cardiaque externe et utiliser le défibrillateur semi-automatique.",
    vr_build_url: null,
    target_release_date: "2027-03-10",
    metadata: {
      pedagogical_objective:
        "Assurer le leadership d'équipe (CRM) durant les 5 premières minutes d'un arrêt cardiaque intra-hospitalier.",
      prerequisites:
        "AFGSU niveau 2, algorithme ERC de réanimation cardio-pulmonaire spécialisée.",
      vr_format: "3d_realtime",
      target_headset: "Meta Quest 3",
      estimated_duration_min: 10,
    },
  },
  {
    sdd_number: 121,
    code: "SDD-121",
    title: "Déficit neurologique sensitif et/ou moteur",
    competence: "Examen clinique",
    specialties: ["Neurologie", "Médecine d'urgence"],
    vr_status: "scenarisation",
    vr_priority: "critique",
    vr_environment: "Box des urgences",
    vr_scenario_summary:
      "Patient de 66 ans amené par les pompiers pour hémiparésie droite brutale et aphasie débutées il y a 1h40. L'étudiant réalise un score NIHSS guidé, vérifie l'heure exacte de début et la glycémie capillaire, puis organise l'IRM cérébrale en extrême urgence.",
    vr_build_url: null,
    target_release_date: "2027-02-15",
    metadata: {
      pedagogical_objective:
        "Exécuter un examen neurologique ciblé rapide (NIHSS) et coordonner la filière thrombolyse / thrombectomie dans les délais critiques.",
      prerequisites:
        "Examen neurologique standardisé, connaissance des contre-indications à la thrombolyse.",
      vr_format: "3d_realtime",
      target_headset: "Meta Quest 3",
      estimated_duration_min: 8,
    },
  },
  {
    sdd_number: 161,
    code: "SDD-161",
    title: "Douleur thoracique",
    competence: "Urgence vitale",
    specialties: ["Cardiologie", "Médecine d'urgence"],
    vr_status: "publie",
    vr_priority: "critique",
    vr_environment: "Box des urgences",
    vr_scenario_summary:
      "Patient de 58 ans, tabagique et hypertendu, présentant une douleur rétrosternale constrictive irradiant dans la mâchoire depuis 45 minutes avec sueurs. L'étudiant doit évaluer les constantes en temps réel, prescrire et interpréter l'ECG 18 dérivations en moins de 10 minutes et déclencher la filière SCA ST+.",
    vr_build_url: "https://vr.univeresante.fr/builds/sdd-161-sca",
    target_release_date: "2026-11-15",
    metadata: {
      pedagogical_objective:
        "Reconnaître les signes de gravité immédiate d'un syndrome coronarien aigu en environnement stressant et prioriser l'ECG et l'alerte cardiologique.",
      prerequisites:
        "Sémiologie cardiovasculaire (DFGSM3), lecture d'ECG de base, algorithme SCA ST+ ESC.",
      vr_format: "3d_realtime",
      target_headset: "Meta Quest 3",
      estimated_duration_min: 10,
    },
  },
  {
    sdd_number: 162,
    code: "SDD-162",
    title: "Dyspnée",
    competence: "Stratégie pertinente de la prise en charge",
    specialties: ["Pneumologie", "Médecine d'urgence"],
    vr_status: "recette_clinique",
    vr_priority: "haute",
    vr_environment: "Salle de déchoquage (SAUV)",
    vr_scenario_summary:
      "Patiente de 72 ans atteinte de BPCO stade III admise pour détresse respiratoire aiguë avec SpO2 à 84 % en air ambiant, polypnée à 32/min et cyanose. L'apprenant doit ajuster l'oxygénothérapie titrée, reconnaître les signes de lutte et initier la VNI.",
    vr_build_url: null,
    target_release_date: "2026-12-20",
    metadata: {
      pedagogical_objective:
        "Identifier cliniquement une détresse respiratoire aiguë sur BPCO et éviter l'hyperoxie délétère grâce au monitorage multiparamétrique immersif.",
      prerequisites:
        "Auscultation pulmonaire, interprétation des gaz du sang artériels, principes de l'oxygénothérapie.",
      vr_format: "hybride",
      target_headset: "Meta Quest 3 / Pico 4",
      estimated_duration_min: 8,
    },
  },
  {
    sdd_number: 327,
    code: "SDD-327",
    title: "Annonce d'un diagnostic de maladie grave au patient et/ou à sa famille",
    competence: "Annonce/ Information au patient",
    specialties: ["Oncologie", "Médecine générale", "Pneumologie"],
    vr_status: "en_production",
    vr_priority: "haute",
    vr_environment: "Salle d'annonce / Consultation",
    vr_scenario_summary:
      "Consultation d'annonce d'un adénocarcinome bronchique chez un patient de 54 ans accompagné de son épouse. Travail sur l'empathie, la gestion des silences, la reformulation des émotions et le protocole SPIKES face à des réactions émotionnelles réalistes filmées en 360°.",
    vr_build_url: null,
    target_release_date: "2027-01-30",
    metadata: {
      pedagogical_objective:
        "Maîtriser la posture relationnelle, l'écoute active et la structuration d'une consultation d'annonce (protocole SPIKES) sans jargon médical.",
      prerequisites:
        "Bases de la communication clinique et du dispositif d'annonce en cancérologie.",
      vr_format: "360_video",
      target_headset: "Meta Quest 3",
      estimated_duration_min: 12,
    },
  },
];
