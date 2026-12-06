import {
  PROMPT_LIBRARY_CATEGORIES,
  type NativePromptLibraryCategory,
  type PromptLibraryCategory,
  type PromptLibraryItem,
} from "@/types/database";
import {
  ECOS_GEMINI_FALLBACK_MODELS,
  ECOS_GEMINI_PRIMARY_MODEL,
} from "@/lib/ecos/gemini-analyzer";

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
  "Génération de cas ECOS": {
    badgeClass: "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30",
    shortLabel: "Cas ECOS",
    description: "Conception complète de stations ECOS conformes R2C.",
    isCustom: false,
  },
  "Simulation Patient / Script d'acteur": {
    badgeClass: "bg-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/25",
    shortLabel: "Simulation Patient",
    description:
      "Briefs comédiens, répliques spontanées et posture émotionnelle.",
    isCustom: false,
  },
  "Grille critériée d'évaluation": {
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    shortLabel: "Grille d'évaluation",
    description:
      "Critères observables binaires OUI/NON et barèmes sur 20 points.",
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

export async function runGeminiPromptTest(params: {
  prompt: string;
  apiKey: string;
}): Promise<{ text: string; modelUsed: string }> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error(
      "Clé API Google Gemini non configurée. Renseignez-la dans l'onglet Paramètres."
    );
  }

  const models = [ECOS_GEMINI_PRIMARY_MODEL, ...ECOS_GEMINI_FALLBACK_MODELS].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );

  let lastError = "Erreur lors de l'appel à l'API Google Gemini.";

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: params.prompt }] }],
        generationConfig: { temperature: 0.4 },
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      error?: { message?: string };
    };

    if (response.ok) {
      const text =
        payload.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";

      if (!text) {
        throw new Error("Gemini a renvoyé une réponse vide.");
      }
      return { text, modelUsed: model };
    }

    const msg =
      payload.error?.message || `Erreur API Gemini (HTTP ${response.status}).`;
    lastError = msg;

    const lower = msg.toLowerCase();
    const isInvalidKey =
      response.status === 401 ||
      lower.includes("api key not valid") ||
      lower.includes("api_key_invalid");

    if (isInvalidKey) {
      throw new Error(
        "Clé API Google Gemini invalide. Vérifiez votre clé dans Paramètres."
      );
    }

    if (response.status === 429) {
      throw new Error(
        "Quota temporairement atteint sur Google AI Studio. Réessayez dans quelques instants."
      );
    }

    const canFallback =
      i < models.length - 1 &&
      (response.status === 404 ||
        response.status === 503 ||
        lower.includes("no longer available") ||
        lower.includes("not found") ||
        lower.includes("deprecated"));

    if (!canFallback) {
      throw new Error(msg);
    }
  }

  throw new Error(lastError);
}

export type StarterPromptSeed = Omit<
  PromptLibraryItem,
  "id" | "created_by" | "created_by_name" | "created_at" | "updated_at"
>;

/**
 * 10 prompts modèles complets (2 à 3 par catégorie) prêts à l'emploi pour les enseignants
 * UVSQ / UFR Simone Veil – Santé et concepteurs VR UNIVEReSANTE.
 */
export const STARTER_MEDICAL_PROMPTS: StarterPromptSeed[] = [
  // =========================================================================
  // 1. Génération de cas ECOS (3 prompts)
  // =========================================================================
  {
    title: "Créateur de station ECOS complète R2C",
    description:
      "Génère une station ECOS clé en main (consignes candidat, contexte, éléments cliniques et pièges) alignée sur une SDD officielle.",
    category: "Génération de cas ECOS",
    prompt_content:
      "Agis comme un enseignant universitaire expert en docimologie médicale (réforme R2C). Conçois une station ECOS complète de [Durée: 8 minutes] portant sur la Situation de Départ [SDD: 4 - Douleur abdominale] en [Spécialité: Hépato-gastro-entérologie] pour un étudiant de niveau [Niveau: DFASM2]. Structure ta réponse en Markdown en 4 sections : ## 1. Consignes pour le candidat (contexte, mission précise, limites) ; ## 2. Données cliniques et paracliniques clés à délivrer sur demande ; ## 3. Pièges diagnostiques ou relationnels fréquents ; ## 4. Synthèse des recommandations HAS / Collège correspondantes.",
    competence_tags: ["Stratégie diagnostique", "Entretien/Interrogatoire"],
    variables: ["Durée", "SDD", "Spécialité", "Niveau"],
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 18,
  },
  {
    title: "Station ECOS Urgence Vitale & Hiérarchisation ABCDE",
    description:
      "Conçoit une vignette d'urgence aiguë évaluant la reconnaissance des signes de gravité immédiate et la priorisation thérapeutique.",
    category: "Génération de cas ECOS",
    prompt_content:
      "Agis comme un PUPH de médecine d'urgence. Rédige une station ECOS centrée sur la gestion d'une urgence vitale autour de [SDD: 161 - Douleur thoracique] en [Spécialité: Médecine d'urgence] pour le niveau [Niveau: DFASM3]. Inclus en Markdown : ## Contexte d'accueil (SAUV / Box d'urgences) ; ## Constantes vitales initiales et évolutives à T+4 min ; ## Actions immédiates attendues selon l'approche ABCDE ; ## Résultats paracliniques (ECG / gazométrie) à commenter par l'étudiant.",
    competence_tags: [
      "Urgence vitale",
      "Synthèse de résultats d’examen paracliniques",
    ],
    variables: ["SDD", "Spécialité", "Niveau"],
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 14,
  },
  {
    title: "Station ECOS Éducation thérapeutique & Prévention",
    description:
      "Structure une consultation de prévention, d'observance thérapeutique ou d'éducation du patient chronique (entretien motivationnel).",
    category: "Génération de cas ECOS",
    prompt_content:
      "Élabore une station ECOS de [Durée: 8 minutes] axée sur l'éducation thérapeutique et la prévention pour la situation [SDD: 309 - Prévention des risques liés au tabac] en [Spécialité: Médecine générale], niveau [Niveau: DFASM2]. Présente en Markdown : ## Profil du patient et freins à l'adhésion ; ## Consignes candidat ; ## Objectifs pédagogiques de l'entretien motivationnel ; ## Messages clés validés et plan de suivi personnalisé.",
    competence_tags: ["Education/prévention", "Entretien/Interrogatoire"],
    variables: ["Durée", "SDD", "Spécialité", "Niveau"],
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 9,
  },

  // =========================================================================
  // 2. Simulation Patient / Script d'acteur (3 prompts)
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
    recommended_model: "gemini-3.5-flash-lite",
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
    recommended_model: "gemini-3.5-flash-lite",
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
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 7,
  },

  // =========================================================================
  // 3. Grille critériée d'évaluation (2 prompts)
  // =========================================================================
  {
    title: "Grille critériée docimologique sur 20 points",
    description:
      "Construit une grille d'évaluation ECOS objective (critères binaires OUI/NON pondérés) en tableau Markdown sans ambiguïté pour l'examinateur.",
    category: "Grille critériée d'évaluation",
    prompt_content:
      "Agis comme un expert en docimologie ECOS R2C. Élabore une grille critériée d'évaluation sur exactement 20 points pour une station portant sur [SDD: 4 - Douleur abdominale] en [Spécialité: Chirurgie digestive] (niveau : [Niveau: DFASM2]). Produis un tableau Markdown comportant 12 à 15 critères strictement observables (colonnes : N° | Compétence ECOS | Critère observable | Attendu précis | Barème) dont la somme fait exactement 20 points, suivi de 3 critères d'aptitude globale de communication (échelle de Likert 1 à 5).",
    competence_tags: [
      "Stratégie pertinente de la prise en charge",
      "Examen clinique",
    ],
    variables: ["SDD", "Spécialité", "Niveau"],
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 22,
  },
  {
    title: "Audit docimologique & Optimisation d'une grille ECOS",
    description:
      "Relit une station ou une compétence ciblée pour éliminer les critères subjectifs, équilibrer le barème et définir les critères éliminatoires.",
    category: "Grille critériée d'évaluation",
    prompt_content:
      "En tant que membre du comité docimologique ECOS, propose une grille de notation dédiée à la compétence [Compétence: Synthèse de résultats d’examen paracliniques] appliquée à [SDD: 185 - Réalisation et interprétation d'un électrocardiogramme (ECG)] pour le niveau [Niveau: DFASM2]. Présente en Markdown : ## 1. Tableau de 10 critères binaires OUI/NON pondérés sur 20 points ; ## 2. 2 critères critiques de sécurité patient (erreurs graves à signaler au débriefing) ; ## 3. Conseils de calibrage inter-examinateurs.",
    competence_tags: [
      "Synthèse de résultats d’examen paracliniques",
      "Iconographie",
    ],
    variables: ["Compétence", "SDD", "Niveau"],
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 11,
  },

  // =========================================================================
  // 4. Scénario immersif & Dialogues VR (2 prompts)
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
    recommended_model: "gemini-3.5-flash-lite",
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
    recommended_model: "gemini-3.5-flash-lite",
    is_public: true,
    is_official: true,
    usage_count: 10,
  },
];
