import {
  PROMPT_LIBRARY_CATEGORIES,
  type NativePromptLibraryCategory,
  type PromptLibraryCategory,
  type PromptLibraryItem,
} from "@/types/database";
import { GEMINI_MODEL } from "@/lib/gemini/config";
import {
  callUnifiedAi,
  type AiExecutionMeta,
  type AiProvider,
} from "@/lib/ai/provider";

export interface PromptCategoryStyleMeta {
  badgeClass: string;
  shortLabel: string;
  description: string;
  isCustom: boolean;
}

export const PROMPT_CATEGORY_META: Record<
  NativePromptLibraryCategory,
  PromptCategoryStyleMeta
> = {
  "Simulation Patient / Script d'acteur": {
    badgeClass: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/25",
    shortLabel: "Simulation Patient",
    description:
      "Briefs comédiens, répliques spontanées et posture émotionnelle.",
    isCustom: false,
  },
  "Scénario immersif & Dialogues VR": {
    badgeClass: "bg-[#0B1E36]/10 text-[#0B1E36] ring-1 ring-[#0B1E36]/20",
    shortLabel: "Scénario VR",
    description:
      "Arbres décisionnels 360°/3D, dialogues et interactions casque VR.",
    isCustom: false,
  },
};

export function isNativePromptCategory(
  category: string
): category is NativePromptLibraryCategory {
  return (PROMPT_LIBRARY_CATEGORIES as readonly string[]).includes(category);
}

/**
 * Retourne le style de badge pour une catégorie native ou personnalisée.
 * Les catégories personnalisées reçoivent un badge UNIVEReSANTE (bleu marine translucide + contour cyan #00A3E0).
 */
export function getPromptCategoryMeta(
  category: PromptLibraryCategory
): PromptCategoryStyleMeta {
  if (isNativePromptCategory(category)) {
    return PROMPT_CATEGORY_META[category];
  }
  return {
    badgeClass:
      "bg-[#0B1E36]/[0.07] text-[#0B1E36] ring-1 ring-[#00A3E0]/55 shadow-[inset_0_0_0_1px_rgba(0,163,224,0.12)]",
    shortLabel: category,
    description: "Catégorie personnalisée créée par l'équipe pédagogique.",
    isCustom: true,
  };
}

export const QUICK_VARIABLE_PRESETS = [
  "[SDD: 4 - Douleur abdominale]",
  "[Niveau: DFASM2]",
  "[Spécialité: Médecine d'urgence]",
  "[Rôle patient: Anxieux]",
  "[Durée: 8 minutes]",
  "[Environnement VR: Box des urgences]",
] as const;

export interface ParsedPromptVariable {
  /** Identifiant / libellé de la variable (ex: "SDD", "Niveau", "Rôle patient") */
  key: string;
  /** Valeur par défaut éventuelle issue de `[Clé: Valeur]` */
  defaultValue: string;
  /** Token brut entre crochets */
  rawToken: string;
}

const VARIABLE_TOKEN_REGEX = /\[([^\[\]\n]{1,90})\]/g;

/**
 * Découpe un token `[Clé: Valeur par défaut]` ou `[Clé]`.
 */
export function parseVariableTokenContent(inner: string): {
  key: string;
  defaultValue: string;
} {
  const colonIdx = inner.indexOf(":");
  if (colonIdx > 0) {
    const key = inner.slice(0, colonIdx).trim();
    const defaultValue = inner.slice(colonIdx + 1).trim();
    if (key) {
      return { key, defaultValue };
    }
  }
  return { key: inner.trim(), defaultValue: "" };
}

/**
 * Extrait toutes les variables uniques d'un template de prompt, avec leur éventuelle valeur par défaut.
 */
export function parsePromptVariables(template: string): ParsedPromptVariable[] {
  const found: ParsedPromptVariable[] = [];
  const seen = new Set<string>();
  const regex = new RegExp(VARIABLE_TOKEN_REGEX.source, "g");
  let match: RegExpExecArray | null;

  while ((match = regex.exec(template)) !== null) {
    const { key, defaultValue } = parseVariableTokenContent(match[1]);
    if (key && !seen.has(key)) {
      seen.add(key);
      found.push({
        key,
        defaultValue,
        rawToken: match[0],
      });
    }
  }
  return found;
}

/**
 * Retourne uniquement les noms de variables (compatible stockage `text[]` Supabase).
 */
export function extractPromptVariables(template: string): string[] {
  return parsePromptVariables(template).map((v) => v.key);
}

/**
 * Interpole le template en remplaçant chaque `[Clé]` ou `[Clé: Défaut]` par la valeur saisie
 * (ou par sa valeur par défaut si elle existe).
 */
export function interpolatePrompt(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(VARIABLE_TOKEN_REGEX, (full, inner: string) => {
    const { key, defaultValue } = parseVariableTokenContent(inner);
    const custom = values[key]?.trim();
    if (custom) return custom;
    if (defaultValue) return defaultValue;
    return full;
  });
}

export function getVariablePlaceholder(variable: string): string {
  const lower = variable.toLowerCase();
  if (lower.includes("sdd")) return "Ex : 4 - Douleur abdominale";
  if (lower.includes("spécialité") || lower.includes("specialite")) {
    return "Ex : Cardiologie / Médecine d'urgence";
  }
  if (lower.includes("urgence") || lower.includes("criticit")) {
    return "Ex : Urgence vitale / Critique";
  }
  if (lower.includes("durée") || lower.includes("duree")) return "Ex : 8 minutes";
  if (lower.includes("rôle") || lower.includes("role") || lower.includes("émotion") || lower.includes("posture")) {
    return "Ex : Anxieux, douloureux, réticent";
  }
  if (lower.includes("environnement") || lower.includes("décor")) {
    return "Ex : Box des urgences (SAUV)";
  }
  if (lower.includes("public") || lower.includes("niveau")) {
    return "Ex : DFASM2 / Pré-ECOS";
  }
  return `Saisir une valeur pour ${variable}…`;
}

export async function runAiPromptTest(params: {
  prompt: string;
  provider?: AiProvider;
  groqApiKey?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  /** Alias rétrocompatible pour geminiApiKey */
  apiKey?: string;
}): Promise<{ text: string; modelUsed: string; aiMeta: AiExecutionMeta }> {
  const res = await callUnifiedAi({
    provider: params.provider ?? "groq",
    groqApiKey: params.groqApiKey,
    geminiApiKey: params.geminiApiKey ?? params.apiKey,
    geminiModel: params.geminiModel ?? GEMINI_MODEL,
    userPrompt: params.prompt,
    groqMaxUserChars: 12_000,
    jsonMode: false,
    temperature: 0.4,
    maxTokens: 4096,
  });

  return {
    text: res.text,
    modelUsed: res.modelUsed,
    aiMeta: {
      provider: res.provider,
      providerLabel: res.providerLabel,
      modelUsed: res.modelUsed,
      fallbackUsed: res.fallbackUsed,
      fallbackReason: res.fallbackReason,
      failoverFrom: res.failoverFrom,
      truncatedForGroq: res.truncatedForGroq,
    },
  };
}

export const runGeminiPromptTest = runAiPromptTest;

export type StarterPromptSeed = Omit<
  PromptLibraryItem,
  "id" | "created_by" | "created_by_name" | "created_at" | "updated_at"
>;

/**
 * 5 prompts modèles officiels prêts à l'emploi pour les enseignants
 * UVSQ / UFR Simone Veil – Santé et concepteurs VR UNIVEReSANTE.
 */
export const STARTER_MEDICAL_PROMPTS: StarterPromptSeed[] = [
  // =========================================================================
  // 1. Simulation Patient / Script d'acteur (3 prompts)
  // =========================================================================
  {
    title: "Script détaillé de Patient Standardisé (Comédien)",
    description:
      "Rédige le jeu d'acteur complet : répliques spontanées, réponses aux questions ouvertes/fermées et réactions émotionnelles réalistes.",
    category: "Simulation Patient / Script d'acteur",
    prompt_content:
      "Agis comme un formateur de patients standardisés en faculté de médecine. Rédige la fiche de rôle complète d'un patient consultant pour [SDD: 4 - Douleur abdominale] en [Spécialité: Médecine d'urgence] avec la posture suivante : [Rôle patient: Anxieux et réticent]. Inclus en Markdown : ## 1. Identité, profession, antécédents et contexte socio-familial ; ## 2. Attitude corporelle et ton de voix ; ## 3. Phrase d'ouverture spontanée ; ## 4. Réponses aux questions ouvertes ; ## 5. Informations révélées UNIQUEMENT sur questions fermées précises ; ## 6. Deux questions difficiles posées à l'étudiant pour tester son empathie.",
    competence_tags: [
      "Entretien/Interrogatoire",
      "Annonce/ Information au patient",
    ],
    variables: ["SDD", "Spécialité", "Rôle patient"],
    recommended_model: GEMINI_MODEL,
    is_public: true,
    is_official: true,
    usage_count: 15,
  },
  {
    title: "Consultation d'annonce difficile (Protocole SPIKES)",
    description:
      "Prépare une simulation d'annonce diagnostique grave ou de maladie chronique avec réactions émotionnelles graduées et reformulations.",
    category: "Simulation Patient / Script d'acteur",
    prompt_content:
      "Conçois un script de simulation relationnelle selon le protocole SPIKES pour [SDD: 327 - Annonce d'un diagnostic de maladie grave] en [Spécialité: Oncologie / Médecine interne], avec un patient au profil [Rôle patient: Sidéré puis en colère]. Détaille en Markdown : ## Scénario émotionnel en 3 phases ; ## Répliques exactes du comédien selon l'attitude de l'étudiant ; ## Formulations empathiques attendues ; ## Maladresses verbales (jargon, fausse réassurance) déclenchant un blocage.",
    competence_tags: ["Annonce/ Information au patient"],
    variables: ["SDD", "Spécialité", "Rôle patient"],
    recommended_model: GEMINI_MODEL,
    is_public: true,
    is_official: true,
    usage_count: 12,
  },
  {
    title: "Brief Aidant / Proche inquiet aux Urgences",
    description:
      "Crée le script d'un proche accompagnant (parent d'enfant fébrile ou conjoint stressé) pour travailler la communication sous pression.",
    category: "Simulation Patient / Script d'acteur",
    prompt_content:
      "Rédige le guide d'acteur d'un proche accompagnant pour une station sur [SDD: 44 - Hyperthermie / fièvre] en [Spécialité: Pédiatrie], avec l'attitude [Rôle patient: Très inquiet et pressant]. Structure en Markdown : ## Contexte familial et motif d'inquiétude caché ; ## Comportement non verbal ; ## Chronologie exacte des symptômes connue par le proche ; ## Conditions permettant à l'étudiant d'apaiser l'échange et d'obtenir son alliance thérapeutique.",
    competence_tags: [
      "Annonce/ Information au patient",
      "Entretien/Interrogatoire",
    ],
    variables: ["SDD", "Spécialité", "Rôle patient"],
    recommended_model: GEMINI_MODEL,
    is_public: true,
    is_official: true,
    usage_count: 7,
  },

  // =========================================================================
  // 2. Scénario immersif & Dialogues VR (2 prompts)
  // =========================================================================
  {
    title: "Storyboard & Arbre décisionnel immersif VR",
    description:
      "Transforme une SDD en scénario interactif 360°/3D avec embranchements cliniques, alarmes monitorage et débriefing post-casque.",
    category: "Scénario immersif & Dialogues VR",
    prompt_content:
      "Agis comme un ingénieur pédagogique spécialisé en Réalité Virtuelle médicale (UNIVEReSANTE VR). Transforme la situation [SDD: 161 - Douleur thoracique] ([Spécialité: Cardiologie], niveau [Niveau: DFASM2]) en scénario immersif situé dans le décor [Environnement VR: Box des urgences (SAUV)]. Structure en Markdown : ## 1. Plus-value pédagogique de la VR ; ## 2. Mise en scène initiale (scope, posture patient, ambiance sonore) ; ## 3. Arbre décisionnel en 4 scènes clés (bonne décision vs erreur clinique et évolution des constantes) ; ## 4. Dialogues courts adaptés au tournage 360° / voix de synthèse ; ## 5. 3 axes de débriefing à chaud.",
    competence_tags: ["Urgence vitale", "Communication interprofessionnelle"],
    variables: ["SDD", "Spécialité", "Niveau", "Environnement VR"],
    recommended_model: GEMINI_MODEL,
    is_public: true,
    is_official: true,
    usage_count: 25,
  },
  {
    title: "Dialogues interprofessionnels IDE / Médecin en VR (SBAR)",
    description:
      "Génère des échanges SBAR réalistes entre l'étudiant et une infirmière virtuelle dans un environnement de crise médicale.",
    category: "Scénario immersif & Dialogues VR",
    prompt_content:
      "Rédige un script de dialogues immersifs en réalité virtuelle dans [Environnement VR: Chambre d'hospitalisation] pour [SDD: 162 - Dyspnée] ([Spécialité: Pneumologie], profil : [Rôle patient: Angoissé et polypnéique]) mettant en scène une collaboration médecin-infirmière (outil SBAR / SAED). Inclus en Markdown : ## Transmissions initiales SBAR de l'IDE ; ## 3 prescriptions orales en boucle fermée (closed-loop) ; ## Un aléa clinique réaliste (allergie ou désaturation rapide) ; ## Critères d'évaluation du leadership clinique.",
    competence_tags: ["Communication interprofessionnelle", "Urgence vitale"],
    variables: ["Environnement VR", "SDD", "Spécialité", "Rôle patient"],
    recommended_model: GEMINI_MODEL,
    is_public: true,
    is_official: true,
    usage_count: 10,
  },
];
