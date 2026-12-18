import {
  getSddFamilyByNumber,
  inferEcosCaseFolder,
  isEcosCaseFolder,
  normalizeEcosCompetence,
  type EcosCase,
  type EcosCaseFolder,
  type EcosCompetence,
  type SddFamily,
} from "@/types/database";
import { OFFICIAL_R2C_SDD_CATALOG } from "@/lib/vr-production/sdd-data-356";
import { formatSddCode } from "@/lib/vr-production/constants";
import type { EcosCriterionItem } from "@/lib/ecos/types";
import { GEMINI_MODEL } from "@/lib/gemini/config";
import {
  callUnifiedAi,
  type AiExecutionMeta,
  type AiProvider,
} from "@/lib/ai/provider";

export const STECOS_GEMINI_MODEL = GEMINI_MODEL;

export type StecosPsFormat =
  | "Personnage interprété"
  | "Dossier médical"
  | "Mannequin";

export interface StecosConditionalRow {
  id: string;
  action_question_etudiant: string;
  reaction_reponse_ps: string;
}

export interface StecosClinicalItem {
  id: string;
  libelle: string;
  criteres_acceptation: string;
  /** Barème numérique exact extrait du document source (défaut : 1 pt en STECOS binaire) */
  points?: number;
  /** Libellé libre du barème si précisé dans une grille facultaire (ex: "0 / 1", "0 / 0,5 / 1", "2 pts") */
  bareme?: string;
}

export interface StecosCommunicationItem {
  id: string;
  libelle: string;
  niveau_0: string;
  niveau_0_25: string;
  niveau_0_5: string;
  niveau_0_75: string;
  niveau_1: string;
}

export interface StecosGlobalPerformanceLevel {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  descripteur: string;
}

export interface StecosStation {
  savedCaseId?: string;
  clientKey?: string;
  /** Origine de la station : import de document ou génération IA */
  origin?: "import" | "ai_generated";
  /** Fichier source d'origine lors d'un import (.pdf, .docx, .pptx ou Saisie directe) */
  source_filename?: string | null;
  /** Durée de la station en minutes (8 min par défaut en STECOS) */
  duration_minutes?: number;
  /** Compatibilité VR */
  vr_compatible?: boolean;
  /** Sous-dossier de classement dans la Base ECOS (pré-sélectionné sur 'ECOS IA' pour le générateur) */
  folder?: EcosCaseFolder;
  aiMeta?: AiExecutionMeta;
  informations_et_liens: {
    titre_station: string;
    sdd_numero: number;
    sdd_code: string;
    sdd_intitule: string;
    sdd_famille: SddFamily;
    domaine_principal: EcosCompetence;
    domaine_secondaire: EcosCompetence | null;
    specialite: string;
    items_r2c: string[];
    tranche_age: string;
    lieu_de_soins: string;
  };
  synopsis: {
    etudiant: {
      role: string;
      lieu: string;
      contexte_clinique: string;
      consignes_vous_devez: string[];
      consignes_vous_ne_devez_pas: string[];
    };
    examinateur: {
      explication_scenario: string;
      consignes_examinateur: string;
    };
    participant_standardise: {
      format: StecosPsFormat;
      installation: string;
      histoire_clinique: string;
      attitude_etat_esprit: string;
      phrase_demarrage: string;
      phrases_relance: string[];
      tableau_conditionnel: StecosConditionalRow[];
      reponses_neutres_imprevues: string;
    };
    documents_et_materiel: {
      documents_debut: string[];
      documents_en_cours: string[];
      accessoires_materiel: string[];
    };
  };
  grille_evaluation: {
    aptitudes_cliniques: StecosClinicalItem[];
    communication_attitudes: StecosCommunicationItem[];
    performance_globale: StecosGlobalPerformanceLevel[];
  };
  /** Principales références françaises mobilisées (R2C / fiches LiSA, HAS, Collèges nationaux) */
  references_francaises?: string[];
}

export interface StecosGenerationParams {
  provider?: AiProvider;
  groqApiKey?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  /** Alias rétrocompatible pour geminiApiKey */
  apiKey?: string;
  sddNumber: number;
  primaryCompetence: EcosCompetence;
  secondaryCompetence: EcosCompetence | null;
  specialty: string;
  additionalContext?: string;
  referenceCases?: EcosCase[];
}

// =============================================================================
// PROMPT SYSTÈME INTERNE CACHÉ (Vadémécum ECOS officiel & Modèle STECOS)
// Strictement encapsulé côté code — jamais affiché ni exposé dans l'interface.
// =============================================================================
const HIDDEN_STECOS_SYSTEM_PROMPT = `Tu es un expert reconnu en pédagogie médicale universitaire française et en conception d'ECOS nationaux (Réforme du 2e Cycle des études médicales — R2C), maîtrisant parfaitement le Vadémécum officiel des ECOS (UNESS / CNG / Conférence des Doyens) et le modèle structuré STECOS.

MISSION :
Concevoir de toutes pièces une station ECOS nationale complète, médicalement irréprochable, conforme aux recommandations françaises en vigueur (HAS, Collèges nationaux), rigoureusement calibrée selon le modèle STECOS et les règles docimologiques du Vadémécum ECOS.

RÈGLES IMPÉRATIVES DU VADÉMÉCUM ECOS, MODÈLE STECOS & CONFORMITÉ MÉDICALE FRANÇAISE :
0. EXIGENCES MÉDICALES & RÉFÉRENTIELS FRANÇAIS (PRIORITÉ ABSOLUE) :
   - ANCRAGE STRICT SUR LES RECOMMANDATIONS FRANÇAISES EN VIGUEUR : toute la démarche clinique, les examens complémentaires, les seuils décisionnels, les prises en charge thérapeutiques et l'ensemble des items de la grille d'évaluation DOIVENT être strictement conformes aux référentiels français en vigueur (programme officiel R2C / fiches LiSA de l'UNESS, recommandations de la HAS, et référentiels des Collèges nationaux des enseignants des spécialités médicales).
   - NIVEAU DE CONNAISSANCE ATTENDU (FIN DE 2e CYCLE — DFASM EN FRANCE) : calibre la station pour un étudiant en fin de DFASM. Évalue EN PRIORITÉ les connaissances fondamentales indispensables relevant du RANG A ; n'intègre des notions plus spécialisées (RANG B) que lorsqu'elles sont directement pertinentes et nécessaires à la prise en charge de la situation de départ demandée (sans jamais exiger de surspécialité de 3e cycle/internat).
   - EXCLUSION EXPLICITE DES BIAIS ANGLO-SAXONS (USMLE) : interdis formellement tout protocole, arbre décisionnel, seuil biologique/clinique, score, unité non usuelle ou conduite à tenir propre aux examens nord-américains (USMLE / recommandations américaines) dès lors qu'il diffère des pratiques et recommandations françaises. Emploie exclusivement la terminologie médicale française, les unités usuelles françaises et les DCI françaises (ex. paracétamol et jamais « acetaminophen », adrénaline et jamais « epinephrine », salbutamol et jamais « albuterol », SAMU/15 et jamais « 911 »).
   - RÉFÉRENCES FRANÇAISES MOBILISÉES : renseigne en fin d'objet JSON un tableau concis \`references_francaises\` (2 à 5 entrées) listant les principales références françaises mobilisées pour construire cette station (ex. « Référentiel du Collège [nom] — Item R2C XXX (fiche LiSA) », « Recommandation HAS — [intitulé] »).
1. CONTRAINTE TEMPORELLE STRICTE :
   - La station est calibrée pour exactement 8 MINUTES (lecture de la vignette porte incluse, soit ~1 min de lecture + 7 min de réalisation).
   - L'examinateur reste STRICTEMENT SILENCIEUX et observateur : AUCUNE question orale de l'examinateur n'est autorisée (sauf remise silencieuse d'un document prévu à un moment précis).
2. INFORMATIONS & LIENS :
   - Titre clinique clair et évocateur (sans dévoiler le diagnostic si la compétence est diagnostique).
   - Ancrage exact sur la SDD demandée (numéro, intitulé officiel, famille), le domaine principal (et le domaine secondaire éventuel), la spécialité, les items R2C pertinents (avec leur numéro officiel), la tranche d'âge et le lieu de soins précis.
3. SYNOPSIS — ÉTUDIANT ÉVALUÉ :
   - Rôle précis de l'étudiant (ex : « Vous êtes interne / externe de médecine générale… »).
   - Lieu précis et contexte clinique concis, réaliste et lisible en 45 secondes.
   - Consignes explicites et sans ambiguïté formulées en deux listes distinctes :
     * « Vous devez… » (tâches attendues pendant les 8 minutes).
     * « Vous ne devez pas… » (limites claires : ex. ne pas réaliser d'examen gynécologique, ne pas prescrire de traitement médicamenteux si hors périmètre, etc.).
4. SYNOPSIS — EXAMINATEUR :
   - Explication pédagogique et clinique complète du scénario (diagnostic sous-jacent, objectifs docimologiques, pièges classiques).
   - Consignes strictes réservées à l'examinateur (posture neutre, absence de question orale, moment exact de remise des documents éventuels, gestion du chronomètre).
5. SYNOPSIS — PARTICIPANT STANDARDISÉ (PS) :
   - Format : exactement l'une des 3 valeurs : "Personnage interprété", "Dossier médical", ou "Mannequin".
   - Installation physique / mise en scène précise dans la salle.
   - Histoire clinique détaillée et cohérente (antécédents, traitements, mode de vie, histoire de la maladie actuelle).
   - Attitude et état d'esprit (émotion, posture, débit de parole, préoccupations cachées).
   - Phrase de démarrage exacte (prononcée dès l'entrée de l'étudiant).
   - 2 à 4 phrases de relance standardisées (si l'étudiant bloque ou s'écarte).
   - Tableau conditionnel structuré (6 à 10 lignes) : « Action / Question de l'étudiant » → « Réaction / Réponse précise du PS ».
   - Réponses neutres standardisées à donner face aux questions imprévues (pour ne pas induire l'étudiant en erreur).
6. SYNOPSIS — DOCUMENTS ET MATÉRIEL :
   - Documents remis au début de la station (vignette porte, dossier initial…).
   - Documents remis en cours de station (constantes, biologie, ECG, imagerie, uniquement si demandés ou à un jalon précis).
   - Accessoires et matériel nécessaires dans la salle.
7. GRILLE D'ÉVALUATION — 12 À 20 ÉLÉMENTS STRICTEMENT AU TOTAL (Aptitudes cliniques + Communication/attitudes) :
   - APTITUDES CLINIQUES ET TECHNIQUES : STRICTEMENT entre 10 et 15 items à 1 point chacun (Observé = 1 / Non observé = 0, ZÉRO point négatif, ZÉRO demi-point). Sélectionne uniquement les critères les plus discriminants pour respecter ce plafond de 10 à 15 items.
     * RÈGLE D'ATOMICITÉ STRICTE (1 ITEM = 1 SEUL CRITÈRE OBSERVABLE) :
       - Chaque item DOIT impérativement commencer par un VERBE D'ACTION (ex : « Recherche… », « Interroge… », « Évalue… », « Prescrit… », « Explique… », « Vérifie… » ou à l'infinitif « Rechercher… ») et évaluer UNE SEULE action ou UN SEUL concept clinique distinct.
       - INTERDICTION ABSOLUE DES CRITÈRES DOUBLES : interdis les libellés combinant deux éléments distincts reliés par « et », « ainsi que », « ou », « / » qui obligeraient l'examinateur à vérifier deux actions différentes pour 1 seul point.
       - Exemple interdit : « Interroger sur le mode de début et la chronologie de la douleur ».
       - Formulation conforme : génère soit deux items distincts (« Interroge sur le mode de début de la douleur » + « Interroge sur l'évolution chronologique de la douleur »), soit un seul critère précis et atomique si la grille approche déjà des 15 items.
     * RÈGLE D'ACCEPTATION OBLIGATOIRE EN CAS DE LISTE EXCEPTIONNELLE :
       - Si un item porte exceptionnellement sur une énumération incontournable (ex : recherche de signes de gravité ou d'étiologies principales), tu DOIS obligatoirement préciser entre parenthèses dans le libellé (et reprendre dans \`criteres_acceptation\`) la règle exacte de validation pour l'examinateur, par exemple : « (Validé si au moins 2 signes sur 3 sont recherchés) » ou « (Validé uniquement si les 2 éléments sont évoqués) ».
     * Critères d'acceptation (\`criteres_acceptation\`) : précis, univoques et directement vérifiables par l'examinateur, indiquant exactement ce qui valide le point (Observé = 1) vs ce qui ne le valide pas (Non observé = 0).
   - COMMUNICATION ET ATTITUDES : STRICTEMENT entre 2 et 5 items issus de la banque officielle des aptitudes de communication ECOS (ex : Écoute active et empathie, Structuration de l'entretien, Clarté et adaptation du langage, Prise en compte des représentations/inquiétudes du patient, Vérification de la compréhension / décision partagée, Communication interprofessionnelle structurée SBAR…).
     * Le total (nombre d'aptitudes cliniques + nombre d'éléments de communication) DOIT être STRICTEMENT compris entre 12 et 20.
     * Chaque item comporte 5 descripteurs comportementaux précis correspondant aux 5 niveaux officiels : 0, 0.25, 0.5, 0.75 et 1.
   - PERFORMANCE GLOBALE (1 échelle, HORS calcul de note) :
     * Exactement 5 niveaux :
       0 : "Insuffisante"
       1 : "Limite"
       2 : "Satisfaisante"
       3 : "Très satisfaisante"
       4 : "Remarquable"
     * Chaque niveau possède un descripteur clinique spécifiquement adapté à CETTE station.
8. LANGUE & FORMAT :
   - Français médical universitaire irréprochable.
   - Renvoie UNIQUEMENT un objet JSON strictement valide, sans aucun texte explicatif ni bloc markdown autour.

SCHÉMA JSON STRICT ATTENDU :
{
  "informations_et_liens": {
    "titre_station": "string",
    "items_r2c": ["Item XXX : Intitulé officiel", "..."],
    "tranche_age": "string",
    "lieu_de_soins": "string"
  },
  "synopsis": {
    "etudiant": {
      "role": "string",
      "lieu": "string",
      "contexte_clinique": "string",
      "consignes_vous_devez": ["Vous devez ...", "..."],
      "consignes_vous_ne_devez_pas": ["Vous ne devez pas ...", "..."]
    },
    "examinateur": {
      "explication_scenario": "string",
      "consignes_examinateur": "string"
    },
    "participant_standardise": {
      "format": "Personnage interprété | Dossier médical | Mannequin",
      "installation": "string",
      "histoire_clinique": "string",
      "attitude_etat_esprit": "string",
      "phrase_demarrage": "string",
      "phrases_relance": ["string", "..."],
      "tableau_conditionnel": [
        {
          "action_question_etudiant": "string",
          "reaction_reponse_ps": "string"
        }
      ],
      "reponses_neutres_imprevues": "string"
    },
    "documents_et_materiel": {
      "documents_debut": ["string"],
      "documents_en_cours": ["string"],
      "accessoires_materiel": ["string"]
    }
  },
  "grille_evaluation": {
    "aptitudes_cliniques": [
      {
        "libelle": "Verbe d'action + 1 seul critère observable atomique (si énumération incontournable, ajouter la règle entre parenthèses : ex. (Validé si au moins 2 signes sur 3 sont recherchés))",
        "criteres_acceptation": "Observé (1) si ... ; Non observé (0) sinon."
      }
    ],
    "communication_attitudes": [
      {
        "libelle": "Intitulé officiel de l'aptitude de communication",
        "niveau_0": "Descripteur niveau 0",
        "niveau_0_25": "Descripteur niveau 0,25",
        "niveau_0_5": "Descripteur niveau 0,5",
        "niveau_0_75": "Descripteur niveau 0,75",
        "niveau_1": "Descripteur niveau 1"
      }
    ],
    "performance_globale": [
      { "score": 0, "label": "Insuffisante", "descripteur": "..." },
      { "score": 1, "label": "Limite", "descripteur": "..." },
      { "score": 2, "label": "Satisfaisante", "descripteur": "..." },
      { "score": 3, "label": "Très satisfaisante", "descripteur": "..." },
      { "score": 4, "label": "Remarquable", "descripteur": "..." }
    ]
  },
  "references_francaises": [
    "Référentiel du Collège national concerné — Item R2C XXX (fiche LiSA, rang A)",
    "Recommandation HAS en vigueur — Intitulé"
  ]
}`;

const DEFAULT_GLOBAL_LABELS: Array<{ score: 0 | 1 | 2 | 3 | 4; label: string }> =
  [
    { score: 0, label: "Insuffisante" },
    { score: 1, label: "Limite" },
    { score: 2, label: "Satisfaisante" },
    { score: 3, label: "Très satisfaisante" },
    { score: 4, label: "Remarquable" },
  ];

function asNonEmptyString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
}

function normalizePsFormat(raw: unknown): StecosPsFormat {
  const s = typeof raw === "string" ? raw.toLowerCase() : "";
  if (s.includes("dossier")) return "Dossier médical";
  if (s.includes("mannequin")) return "Mannequin";
  return "Personnage interprété";
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<
        string,
        unknown
      >;
    }
    throw new Error(
      "La réponse de l'IA n'est pas un JSON structuré valide. Veuillez relancer la génération."
    );
  }
}

function buildReferenceExamplesBlock(referenceCases: EcosCase[]): string {
  if (!referenceCases.length) return "";

  const excerpts = referenceCases.slice(0, 2).map((c, idx) => {
    const gridSample = Array.isArray(c.examiner_grid)
      ? c.examiner_grid
          .slice(0, 5)
          .map((item) => {
            const rec = item as Record<string, unknown>;
            return typeof rec.criterion === "string" ? `- ${rec.criterion}` : "";
          })
          .filter(Boolean)
          .join("\n")
      : "";

    return [
      `--- Modèle d'inspiration #${idx + 1} (pour le style et le niveau de précision uniquement, ne pas copier le cas clinique) ---`,
      `Titre : ${c.title}`,
      `Spécialité : ${c.specialty} | Domaine : ${c.domain}`,
      c.student_instructions
        ? `Extrait consignes étudiant : ${c.student_instructions.slice(0, 450)}`
        : "",
      c.patient_script
        ? `Extrait script patient : ${c.patient_script.slice(0, 450)}`
        : "",
      gridSample ? `Extrait critères :\n${gridSample}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  return `\n\nMODÈLES D'INSPIRATION DE FORMAT ISSUS DE LA BASE ECOS :\n${excerpts.join(
    "\n\n"
  )}`;
}

export async function generateStecosStationWithGemini(
  params: StecosGenerationParams
): Promise<StecosStation> {
  const officialSdd = OFFICIAL_R2C_SDD_CATALOG.find(
    (s) => s.sdd_number === params.sddNumber
  );
  if (!officialSdd) {
    throw new Error("Veuillez sélectionner une Situation de Départ (SDD) valide.");
  }

  const sddCode = formatSddCode(officialSdd.sdd_number);
  const sddFamille = getSddFamilyByNumber(officialSdd.sdd_number);

  const userPromptLines = [
    "Génère une station ECOS nationale complète au format JSON STECOS strict avec les paramètres suivants :",
    `- SDD ciblée : ${sddCode} — ${officialSdd.title} (Famille : ${sddFamille})`,
    `- Domaine de compétence principal : ${params.primaryCompetence}`,
    params.secondaryCompetence
      ? `- Domaine de compétence secondaire : ${params.secondaryCompetence}`
      : "- Domaine de compétence secondaire : Aucun",
    `- Spécialité médicale : ${params.specialty}`,
    params.additionalContext?.trim()
      ? `- Précisions ou contexte particulier demandé par l'enseignant : ${params.additionalContext.trim()}`
      : "",
    "- Durée impérative : 8 minutes (lecture de la vignette incluse), sans question orale de l'examinateur.",
    "- Conformité médicale : strictement alignée sur les référentiels français en vigueur (R2C / fiches LiSA, HAS, Collèges nationaux), niveau fin de DFASM (priorité rang A, rang B uniquement si pertinent), sans biais ni protocoles anglo-saxons (USMLE).",
    "- Grille d'évaluation : 10 à 15 aptitudes cliniques binaires à 1 point (Observé = 1 / Non observé = 0) STRICTEMENT ATOMIQUES (1 item = 1 seul critère observable commençant par un verbe d'action, aucun critère double avec 'et'/'ainsi que'/'ou'/'/' ; si liste exceptionnelle, règle de validation obligatoire entre parenthèses) + 2 à 5 éléments de communication (5 niveaux : 0 / 0.25 / 0.5 / 0.75 / 1), soit 12 à 20 éléments au total + 1 échelle de performance globale (0 à 4) + champ `references_francaises` citant les principales sources françaises mobilisées.",
  ]
    .filter(Boolean)
    .join("\n");

  const referenceBlock = buildReferenceExamplesBlock(
    params.referenceCases ?? []
  );

  const aiResult = await callUnifiedAi({
    provider: params.provider ?? "groq",
    groqApiKey: params.groqApiKey,
    geminiApiKey: params.geminiApiKey ?? params.apiKey,
    geminiModel: params.geminiModel ?? STECOS_GEMINI_MODEL,
    systemPrompt: HIDDEN_STECOS_SYSTEM_PROMPT,
    userPrompt: `${userPromptLines}${referenceBlock}`,
    groqMaxUserChars: 10_000,
    jsonMode: true,
    temperature: 0.45,
    maxTokens: 16384,
  });

  const parsed = extractJsonObject(aiResult.text);

  const infoRaw = (parsed.informations_et_liens ?? {}) as Record<
    string,
    unknown
  >;
  const synopsisRaw = (parsed.synopsis ?? {}) as Record<string, unknown>;
  const etudiantRaw = (synopsisRaw.etudiant ?? {}) as Record<string, unknown>;
  const examinateurRaw = (synopsisRaw.examinateur ?? {}) as Record<
    string,
    unknown
  >;
  const psRaw = (synopsisRaw.participant_standardise ?? {}) as Record<
    string,
    unknown
  >;
  const docsRaw = (synopsisRaw.documents_et_materiel ?? {}) as Record<
    string,
    unknown
  >;
  const grilleRaw = (parsed.grille_evaluation ?? {}) as Record<string, unknown>;

  // Normalisation du tableau conditionnel PS
  const rawConditional = Array.isArray(psRaw.tableau_conditionnel)
    ? psRaw.tableau_conditionnel
    : [];
  const conditionalRows: StecosConditionalRow[] = rawConditional
    .map((row, idx) => {
      const rec = (row ?? {}) as Record<string, unknown>;
      return {
        id: `cond-${idx + 1}`,
        action_question_etudiant: asNonEmptyString(
          rec.action_question_etudiant
        ),
        reaction_reponse_ps: asNonEmptyString(rec.reaction_reponse_ps),
      };
    })
    .filter((r) => r.action_question_etudiant || r.reaction_reponse_ps);

  // Normalisation des aptitudes cliniques (10 à 15 items binaires)
  const rawClinical = Array.isArray(grilleRaw.aptitudes_cliniques)
    ? grilleRaw.aptitudes_cliniques
    : [];
  const aptitudesCliniques: StecosClinicalItem[] = rawClinical
    .map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      return {
        id: `clin-${idx + 1}`,
        libelle: asNonEmptyString(rec.libelle),
        criteres_acceptation: asNonEmptyString(rec.criteres_acceptation),
      };
    })
    .filter((item) => item.libelle);

  // Normalisation des éléments de communication (2 à 5 items sur 5 niveaux)
  const rawComm = Array.isArray(grilleRaw.communication_attitudes)
    ? grilleRaw.communication_attitudes
    : [];
  const communicationAttitudes: StecosCommunicationItem[] = rawComm
    .map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      return {
        id: `comm-${idx + 1}`,
        libelle: asNonEmptyString(rec.libelle),
        niveau_0: asNonEmptyString(rec.niveau_0, "Non observé / inadapté"),
        niveau_0_25: asNonEmptyString(rec.niveau_0_25, "Insuffisant / très partiel"),
        niveau_0_5: asNonEmptyString(rec.niveau_0_5, "Partiellement adapté"),
        niveau_0_75: asNonEmptyString(rec.niveau_0_75, "Globalement adapté"),
        niveau_1: asNonEmptyString(rec.niveau_1, "Parfaitement maîtrisé"),
      };
    })
    .filter((item) => item.libelle);

  // Normalisation de l'échelle de performance globale (5 niveaux 0..4)
  const rawGlobal = Array.isArray(grilleRaw.performance_globale)
    ? grilleRaw.performance_globale
    : [];
  const performanceGlobale: StecosGlobalPerformanceLevel[] =
    DEFAULT_GLOBAL_LABELS.map(({ score, label }) => {
      const match = rawGlobal.find((entry) => {
        const rec = (entry ?? {}) as Record<string, unknown>;
        return Number(rec.score) === score;
      }) as Record<string, unknown> | undefined;

      return {
        score,
        label: asNonEmptyString(match?.label, label),
        descripteur: asNonEmptyString(match?.descripteur),
      };
    });

  return {
    informations_et_liens: {
      titre_station: asNonEmptyString(
        infoRaw.titre_station,
        `${sddCode} — ${officialSdd.title}`
      ),
      sdd_numero: officialSdd.sdd_number,
      sdd_code: sddCode,
      sdd_intitule: officialSdd.title,
      sdd_famille: sddFamille,
      domaine_principal: normalizeEcosCompetence(params.primaryCompetence),
      domaine_secondaire: params.secondaryCompetence
        ? normalizeEcosCompetence(params.secondaryCompetence)
        : null,
      specialite: params.specialty.trim() || "Médecine générale",
      items_r2c: asStringArray(infoRaw.items_r2c),
      tranche_age: asNonEmptyString(infoRaw.tranche_age, "Adulte"),
      lieu_de_soins: asNonEmptyString(
        infoRaw.lieu_de_soins,
        "Consultation hospitalière"
      ),
    },
    synopsis: {
      etudiant: {
        role: asNonEmptyString(etudiantRaw.role),
        lieu: asNonEmptyString(
          etudiantRaw.lieu,
          asNonEmptyString(infoRaw.lieu_de_soins)
        ),
        contexte_clinique: asNonEmptyString(etudiantRaw.contexte_clinique),
        consignes_vous_devez: asStringArray(etudiantRaw.consignes_vous_devez),
        consignes_vous_ne_devez_pas: asStringArray(
          etudiantRaw.consignes_vous_ne_devez_pas
        ),
      },
      examinateur: {
        explication_scenario: asNonEmptyString(
          examinateurRaw.explication_scenario
        ),
        consignes_examinateur: asNonEmptyString(
          examinateurRaw.consignes_examinateur
        ),
      },
      participant_standardise: {
        format: normalizePsFormat(psRaw.format),
        installation: asNonEmptyString(psRaw.installation),
        histoire_clinique: asNonEmptyString(psRaw.histoire_clinique),
        attitude_etat_esprit: asNonEmptyString(psRaw.attitude_etat_esprit),
        phrase_demarrage: asNonEmptyString(psRaw.phrase_demarrage),
        phrases_relance: asStringArray(psRaw.phrases_relance),
        tableau_conditionnel: conditionalRows,
        reponses_neutres_imprevues: asNonEmptyString(
          psRaw.reponses_neutres_imprevues
        ),
      },
      documents_et_materiel: {
        documents_debut: asStringArray(docsRaw.documents_debut),
        documents_en_cours: asStringArray(docsRaw.documents_en_cours),
        accessoires_materiel: asStringArray(docsRaw.accessoires_materiel),
      },
    },
    grille_evaluation: {
      aptitudes_cliniques: aptitudesCliniques,
      communication_attitudes: communicationAttitudes,
      performance_globale: performanceGlobale,
    },
    references_francaises: asStringArray(parsed.references_francaises),
    origin: "ai_generated",
    duration_minutes: 8,
    vr_compatible: true,
    folder: "ECOS IA",
    aiMeta: {
      provider: aiResult.provider,
      providerLabel: aiResult.providerLabel,
      modelUsed: aiResult.modelUsed,
      fallbackUsed: aiResult.fallbackUsed,
      fallbackReason: aiResult.fallbackReason,
      failoverFrom: aiResult.failoverFrom,
      truncatedForGroq: aiResult.truncatedForGroq,
    },
  };
}

/**
 * Formate la station STECOS complète en texte / Markdown propre prêt à exporter ou copier.
 */
export function formatStecosToMarkdown(station: StecosStation): string {
  const { informations_et_liens: info, synopsis, grille_evaluation: grille } =
    station;

  const durationMin = station.duration_minutes ?? 8;
  const lines: string[] = [
    `# Station ECOS — ${info.titre_station}`,
    "",
    "## 1. Informations & Liens",
    info.sdd_code
      ? `- **SDD ciblée** : ${info.sdd_code}${info.sdd_intitule ? ` — ${info.sdd_intitule}` : ""}${info.sdd_famille ? ` (*${info.sdd_famille}*)` : ""}`
      : "",
    `- **Domaine principal** : ${info.domaine_principal}`,
    info.domaine_secondaire
      ? `- **Domaine secondaire** : ${info.domaine_secondaire}`
      : "",
    `- **Spécialité** : ${info.specialite}`,
    `- **Durée** : ${durationMin} minutes`,
    info.tranche_age ? `- **Tranche d'âge** : ${info.tranche_age}` : "",
    info.lieu_de_soins ? `- **Lieu de soins** : ${info.lieu_de_soins}` : "",
    info.items_r2c.length > 0
      ? `- **Items R2C liés** : ${info.items_r2c.join(" ; ")}`
      : "",
    "",
    "## 2. Synopsis",
    "",
    "### Étudiant évalué",
    `- **Rôle** : ${synopsis.etudiant.role}`,
    `- **Lieu** : ${synopsis.etudiant.lieu}`,
    "",
    "**Contexte clinique :**",
    synopsis.etudiant.contexte_clinique,
    "",
    "**Vous devez :**",
    ...synopsis.etudiant.consignes_vous_devez.map((c) => `- ${c}`),
    "",
    "**Vous ne devez pas :**",
    ...synopsis.etudiant.consignes_vous_ne_devez_pas.map((c) => `- ${c}`),
    "",
    "### Examinateur",
    "**Explication du scénario :**",
    synopsis.examinateur.explication_scenario,
    "",
    "**Consignes réservées à l'examinateur :**",
    synopsis.examinateur.consignes_examinateur,
    "",
    `### Participant Standardisé (${synopsis.participant_standardise.format})`,
    `- **Installation** : ${synopsis.participant_standardise.installation}`,
    `- **Attitude / État d'esprit** : ${synopsis.participant_standardise.attitude_etat_esprit}`,
    `- **Phrase de démarrage** : « ${synopsis.participant_standardise.phrase_demarrage} »`,
    "",
    "**Histoire clinique :**",
    synopsis.participant_standardise.histoire_clinique,
    "",
    "**Phrases de relance :**",
    ...synopsis.participant_standardise.phrases_relance.map((r) => `- ${r}`),
    "",
    "**Tableau conditionnel :**",
    "| Action / Question de l'étudiant | Réaction / Réponse du PS |",
    "| --- | --- |",
    ...synopsis.participant_standardise.tableau_conditionnel.map(
      (row) =>
        `| ${row.action_question_etudiant.replace(/\|/g, "\\|")} | ${row.reaction_reponse_ps.replace(
          /\|/g,
          "\\|"
        )} |`
    ),
    "",
    `**Réponses neutres aux questions imprévues :** ${synopsis.participant_standardise.reponses_neutres_imprevues}`,
    "",
    "### Documents et Matériel",
    "- **Documents remis au début** : " +
      (synopsis.documents_et_materiel.documents_debut.join(" ; ") || "Aucun"),
    "- **Documents remis en cours de station** : " +
      (synopsis.documents_et_materiel.documents_en_cours.join(" ; ") ||
        "Aucun"),
    "- **Accessoires / Matériel** : " +
      (synopsis.documents_et_materiel.accessoires_materiel.join(" ; ") ||
        "Aucun"),
    "",
    `## 3. Grille d'évaluation (${
      grille.aptitudes_cliniques.length + grille.communication_attitudes.length
    } éléments)`,
    "",
    `### Aptitudes cliniques et techniques (${grille.aptitudes_cliniques.length} items)`,
    ...grille.aptitudes_cliniques.map((item, idx) => {
      const pts =
        typeof item.points === "number" && Number.isFinite(item.points)
          ? item.points
          : 1;
      const ptsLabel = item.bareme?.trim()
        ? item.bareme.trim()
        : pts === 1
        ? "0 ou 1 pt"
        : `${pts} pt${pts > 1 ? "s" : ""}`;
      return `${idx + 1}. **${item.libelle}** *(${ptsLabel})*${
        item.criteres_acceptation
          ? `\n   - Critères d'acceptation : ${item.criteres_acceptation}`
          : ""
      }`;
    }),
    "",
    `### Communication et attitudes (${grille.communication_attitudes.length} éléments — 5 niveaux : 0 / 0,25 / 0,5 / 0,75 / 1)`,
    ...grille.communication_attitudes.map(
      (item, idx) =>
        `${idx + 1}. **${item.libelle}**\n   - **0** : ${item.niveau_0}\n   - **0,25** : ${item.niveau_0_25}\n   - **0,5** : ${item.niveau_0_5}\n   - **0,75** : ${item.niveau_0_75}\n   - **1** : ${item.niveau_1}`
    ),
    "",
    "### Performance globale (hors calcul de note — échelle 0 à 4)",
    ...grille.performance_globale.map(
      (lvl) => `- **${lvl.score} — ${lvl.label}** : ${lvl.descripteur}`
    ),
    ...(station.references_francaises && station.references_francaises.length > 0
      ? [
          "",
          "## Références françaises mobilisées (R2C / HAS / Collèges)",
          ...station.references_francaises.map((ref) => `- ${ref}`),
        ]
      : []),
  ];

  return lines.filter((line) => line !== "").join("\n");
}

/**
 * Convertit une station STECOS vers le schéma de `public.ecos_cases` tout en
 * préservant l'intégralité de la structure STECOS dans `ai_analysis.stecos_station`.
 */
export function stecosStationToDbPayload(
  station: StecosStation,
  options: {
    userId: string | null;
    creatorName: string;
    matchedSddId: string | null;
  }
) {
  const { informations_et_liens: info, synopsis, grille_evaluation: grille } =
    station;

  const competences: EcosCompetence[] = info.domaine_secondaire
    ? [info.domaine_principal, info.domaine_secondaire]
    : [info.domaine_principal];

  const missionText = synopsis.etudiant.consignes_vous_devez
    .map((line) => `• ${line}`)
    .join("\n");

  const doNotText = synopsis.etudiant.consignes_vous_ne_devez_pas
    .map((line) => `• ${line}`)
    .join("\n");

  const contextText = [
    synopsis.etudiant.role ? `Rôle : ${synopsis.etudiant.role}` : "",
    synopsis.etudiant.lieu ? `Lieu : ${synopsis.etudiant.lieu}` : "",
    synopsis.etudiant.contexte_clinique,
  ]
    .filter(Boolean)
    .join("\n\n");

  const durationMin = Math.max(
    1,
    Math.min(60, Math.round(station.duration_minutes ?? 8) || 8)
  );
  const isImported = station.origin === "import";

  const studentInstructions = [
    `Durée impartie : ${durationMin} minutes`,
    contextText,
    missionText ? `Vous devez :\n${missionText}` : "",
    doNotText ? `Vous ne devez pas :\n${doNotText}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const conditionalText = synopsis.participant_standardise.tableau_conditionnel
    .map(
      (r) =>
        `• Si l'étudiant : ${r.action_question_etudiant}\n  → Réponse PS : ${r.reaction_reponse_ps}`
    )
    .join("\n");

  const patientScript = [
    synopsis.participant_standardise.format
      ? `Format PS : ${synopsis.participant_standardise.format}`
      : "",
    synopsis.participant_standardise.installation
      ? `Installation : ${synopsis.participant_standardise.installation}`
      : "",
    synopsis.participant_standardise.histoire_clinique
      ? `Histoire clinique :\n${synopsis.participant_standardise.histoire_clinique}`
      : "",
    synopsis.participant_standardise.attitude_etat_esprit
      ? `Attitude / État d'esprit :\n${synopsis.participant_standardise.attitude_etat_esprit}`
      : "",
    synopsis.participant_standardise.phrase_demarrage
      ? `Phrase de démarrage : « ${synopsis.participant_standardise.phrase_demarrage} »`
      : "",
    synopsis.participant_standardise.phrases_relance.length > 0
      ? `Phrases de relance :\n${synopsis.participant_standardise.phrases_relance
          .map((p) => `• ${p}`)
          .join("\n")}`
      : "",
    conditionalText ? `Tableau conditionnel :\n${conditionalText}` : "",
    synopsis.participant_standardise.reponses_neutres_imprevues
      ? `Réponses neutres aux questions imprévues :\n${synopsis.participant_standardise.reponses_neutres_imprevues}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  // Mappe les items vers examiner_grid dans l'ordre exact pour compatibilité totale avec la Bibliothèque ECOS
  const examinerGrid: EcosCriterionItem[] = [
    ...grille.aptitudes_cliniques.map((item, idx) => {
      const pts =
        typeof item.points === "number" &&
        Number.isFinite(item.points) &&
        item.points >= 0
          ? item.points
          : 1;
      return {
        id: item.id || `stecos-clin-${idx + 1}`,
        competence: info.domaine_principal,
        criterion: item.libelle,
        type: pts === 1 ? ("binaire" as const) : ("points" as const),
        points: pts,
        expected_detail: item.criteres_acceptation,
      };
    }),
    ...grille.communication_attitudes.map((item, idx) => ({
      id: item.id || `stecos-comm-${idx + 1}`,
      competence: (info.domaine_secondaire ??
        "Annonce/ Information au patient") as EcosCompetence,
      criterion: `[Communication] ${item.libelle}`,
      type: "points" as const,
      points: 1,
      expected_detail: [
        item.niveau_0 ? `0: ${item.niveau_0}` : "",
        item.niveau_0_5 ? `0,5: ${item.niveau_0_5}` : "",
        item.niveau_1 ? `1: ${item.niveau_1}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    })),
  ];

  const markdownFull = formatStecosToMarkdown(station);
  const folder: EcosCaseFolder = isEcosCaseFolder(station.folder)
    ? station.folder
    : isImported
    ? "ECOS facultaire"
    : "ECOS IA";

  return {
    title:
      info.titre_station.trim() ||
      (info.sdd_code
        ? `${info.sdd_code}${info.sdd_intitule ? ` — ${info.sdd_intitule}` : ""}`
        : "Station ECOS sans titre"),
    folder,
    sdd_id: options.matchedSddId,
    sdd_codes: info.sdd_code ? [info.sdd_code] : [],
    specialty: info.specialite.trim() || "Médecine générale",
    domain: info.domaine_principal,
    difficulty: "intermediaire" as const,
    duration_minutes: durationMin,
    source_filename:
      station.source_filename ??
      (isImported
        ? "Import document ECOS"
        : `Génération IA STECOS (${STECOS_GEMINI_MODEL})`),
    source_storage_path: null,
    raw_content: markdownFull,
    student_instructions: studentInstructions,
    patient_script: patientScript,
    examiner_grid: examinerGrid,
    ai_analysis: {
      folder,
      sdd_number: info.sdd_numero > 0 ? info.sdd_numero : null,
      sdd_code: info.sdd_code,
      sdd_title: info.sdd_intitule,
      sdd_famille: info.sdd_famille,
      competences,
      candidate_brief: {
        duration_minutes: durationMin,
        context: contextText,
        mission: missionText,
        do_not: doNotText,
      },
      patient_profile: {
        identity: [
          synopsis.participant_standardise.format,
          info.tranche_age,
        ]
          .filter(Boolean)
          .join(" · ")
          .concat(
            synopsis.participant_standardise.histoire_clinique
              ? `\n${synopsis.participant_standardise.histoire_clinique}`
              : ""
          )
          .trim(),
        attitude: synopsis.participant_standardise.attitude_etat_esprit,
        spontaneous_statements: synopsis.participant_standardise.phrase_demarrage
          ? `« ${synopsis.participant_standardise.phrase_demarrage} »`
          : "",
        answers_open_questions:
          synopsis.participant_standardise.phrases_relance.join("\n"),
        answers_closed_questions: conditionalText,
        clinical_constants: [
          ...synopsis.documents_et_materiel.documents_debut.map(
            (d) => `[Début] ${d}`
          ),
          ...synopsis.documents_et_materiel.documents_en_cours.map(
            (d) => `[En cours] ${d}`
          ),
          ...synopsis.documents_et_materiel.accessoires_materiel.map(
            (a) => `[Matériel] ${a}`
          ),
        ].join("\n"),
      },
      docimology: {
        summary: synopsis.examinateur.explication_scenario,
        strengths: info.items_r2c,
        improvements: [synopsis.examinateur.consignes_examinateur].filter(
          Boolean
        ),
        vr_suitability_reason: "",
        vr_environment_suggestion: info.lieu_de_soins,
        vr_pedagogical_objective: "",
        vr_pitch: "",
      },
      stecos_station: {
        ...station,
        folder,
        duration_minutes: durationMin,
      },
      created_by_name: options.creatorName,
    },
    tags: [
      isImported ? folder : "STECOS",
      !isImported ? "Généré IA" : "",
      info.sdd_code,
      info.specialite,
    ].filter(Boolean),
    vr_compatible: station.vr_compatible ?? true,
    status: "analyse_ia" as const,
    created_by: options.userId,
  };
}

/**
 * Convertit n'importe quelle fiche enregistrée `public.ecos_cases` (importée STECOS,
 * générée IA ou héritée de l'ancien format) vers le format unifié `StecosStation`
 * afin que toutes les fiches utilisent le même composant de consultation et d'édition.
 */
export function ecosCaseToStecosStation(dbCase: EcosCase): StecosStation {
  const analysis = (dbCase.ai_analysis ?? {}) as Record<string, unknown>;
  const folder = inferEcosCaseFolder(dbCase);
  const candidate = analysis.stecos_station;

  if (
    candidate &&
    typeof candidate === "object" &&
    "informations_et_liens" in candidate &&
    "synopsis" in candidate &&
    "grille_evaluation" in candidate
  ) {
    const existing = candidate as StecosStation;
    return {
      ...existing,
      savedCaseId: dbCase.id,
      folder,
      source_filename: existing.source_filename ?? dbCase.source_filename,
      duration_minutes:
        existing.duration_minutes ?? dbCase.duration_minutes ?? 8,
      vr_compatible: existing.vr_compatible ?? dbCase.vr_compatible,
    };
  }

  // Repli sans perte pour les fiches héritées de l'ancien schéma avant unification
  const rawSddNum =
    typeof analysis.sdd_number === "number"
      ? analysis.sdd_number
      : dbCase.sdd_codes?.[0]
      ? Number.parseInt(dbCase.sdd_codes[0].replace(/\D/g, ""), 10) || 0
      : 0;
  const official =
    rawSddNum > 0
      ? OFFICIAL_R2C_SDD_CATALOG.find((e) => e.sdd_number === rawSddNum) ?? null
      : null;

  const rawCompetences = Array.isArray(analysis.competences)
    ? analysis.competences.filter((c): c is string => typeof c === "string")
    : [];
  const primaryComp = normalizeEcosCompetence(
    rawCompetences[0] ?? dbCase.domain
  );
  const secondaryComp = rawCompetences[1]
    ? normalizeEcosCompetence(rawCompetences[1])
    : null;

  const briefRaw = (analysis.candidate_brief ?? {}) as Record<string, unknown>;
  const patientRaw = (analysis.patient_profile ?? {}) as Record<
    string,
    unknown
  >;
  const docRaw = (analysis.docimology ?? {}) as Record<string, unknown>;

  const missionLines =
    typeof briefRaw.mission === "string"
      ? briefRaw.mission
          .split(/\n+/)
          .map((l) => l.replace(/^[•\-*]\s*/, "").trim())
          .filter(Boolean)
      : [];
  const doNotLines =
    typeof briefRaw.do_not === "string"
      ? briefRaw.do_not
          .split(/\n+/)
          .map((l) => l.replace(/^[•\-*]\s*/, "").trim())
          .filter(Boolean)
      : [];

  const rawGrid = Array.isArray(dbCase.examiner_grid)
    ? dbCase.examiner_grid
    : [];

  const clinicalItems: StecosClinicalItem[] = [];
  const commItems: StecosCommunicationItem[] = [];

  rawGrid.forEach((entry, idx) => {
    const rec = (entry ?? {}) as Record<string, unknown>;
    const critText = typeof rec.criterion === "string" ? rec.criterion : "";
    const detail =
      typeof rec.expected_detail === "string" ? rec.expected_detail : "";
    const pts =
      typeof rec.points === "number" && Number.isFinite(rec.points)
        ? rec.points
        : 1;

    if (critText.startsWith("[Communication]")) {
      commItems.push({
        id: typeof rec.id === "string" ? rec.id : `comm-${idx + 1}`,
        libelle: critText.replace(/^\[Communication\]\s*/i, "").trim(),
        niveau_0: "",
        niveau_0_25: "",
        niveau_0_5: detail,
        niveau_0_75: "",
        niveau_1: "",
      });
    } else {
      clinicalItems.push({
        id: typeof rec.id === "string" ? rec.id : `clin-${idx + 1}`,
        libelle: critText,
        criteres_acceptation: detail,
        points: pts,
      });
    }
  });

  const closedRaw =
    typeof patientRaw.answers_closed_questions === "string"
      ? patientRaw.answers_closed_questions.trim()
      : "";
  const conditionalRows: StecosConditionalRow[] = closedRaw
    ? closedRaw
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line, idx) => {
          const arrowParts = line.split(/\s*(?:→|->|:)\s*/);
          return {
            id: `cond-legacy-${idx + 1}`,
            action_question_etudiant:
              arrowParts.length > 1
                ? arrowParts[0].replace(/^[•\-*]\s*/, "").trim()
                : "Sur question ciblée",
            reaction_reponse_ps:
              arrowParts.length > 1
                ? arrowParts.slice(1).join(" : ").trim()
                : line.replace(/^[•\-*]\s*/, "").trim(),
          };
        })
    : [];

  return {
    savedCaseId: dbCase.id,
    origin: folder === "ECOS IA" ? "ai_generated" : "import",
    folder,
    source_filename: dbCase.source_filename,
    duration_minutes: dbCase.duration_minutes || 8,
    vr_compatible: dbCase.vr_compatible,
    informations_et_liens: {
      titre_station: dbCase.title,
      sdd_numero: rawSddNum,
      sdd_code:
        (typeof analysis.sdd_code === "string" && analysis.sdd_code) ||
        dbCase.sdd_codes?.[0] ||
        (rawSddNum > 0 ? formatSddCode(rawSddNum) : ""),
      sdd_intitule:
        (typeof analysis.sdd_title === "string" && analysis.sdd_title) ||
        official?.title ||
        "",
      sdd_famille:
        rawSddNum > 0
          ? getSddFamilyByNumber(rawSddNum)
          : "Symptômes et signes cliniques",
      domaine_principal: primaryComp,
      domaine_secondaire:
        secondaryComp && secondaryComp !== primaryComp ? secondaryComp : null,
      specialite: dbCase.specialty || "Médecine générale",
      items_r2c: [],
      tranche_age: "",
      lieu_de_soins:
        typeof docRaw.vr_environment_suggestion === "string"
          ? docRaw.vr_environment_suggestion
          : "",
    },
    synopsis: {
      etudiant: {
        role: "",
        lieu:
          typeof docRaw.vr_environment_suggestion === "string"
            ? docRaw.vr_environment_suggestion
            : "",
        contexte_clinique:
          typeof briefRaw.context === "string"
            ? briefRaw.context
            : dbCase.student_instructions ?? "",
        consignes_vous_devez: missionLines,
        consignes_vous_ne_devez_pas: doNotLines,
      },
      examinateur: {
        explication_scenario:
          typeof docRaw.summary === "string" ? docRaw.summary : "",
        consignes_examinateur: Array.isArray(docRaw.improvements)
          ? docRaw.improvements
              .filter((s): s is string => typeof s === "string")
              .join("\n")
          : "",
      },
      participant_standardise: {
        format: "Personnage interprété",
        installation: "",
        histoire_clinique:
          typeof patientRaw.identity === "string"
            ? patientRaw.identity
            : dbCase.patient_script ?? "",
        attitude_etat_esprit:
          typeof patientRaw.attitude === "string" ? patientRaw.attitude : "",
        phrase_demarrage:
          typeof patientRaw.spontaneous_statements === "string"
            ? patientRaw.spontaneous_statements
            : "",
        phrases_relance:
          typeof patientRaw.answers_open_questions === "string"
            ? patientRaw.answers_open_questions
                .split(/\n+/)
                .map((l) => l.trim())
                .filter(Boolean)
            : [],
        tableau_conditionnel: conditionalRows,
        reponses_neutres_imprevues: "",
      },
      documents_et_materiel: {
        documents_debut:
          typeof patientRaw.clinical_constants === "string" &&
          patientRaw.clinical_constants.trim()
            ? patientRaw.clinical_constants
                .split(/\n+/)
                .map((l) => l.trim())
                .filter(Boolean)
            : [],
        documents_en_cours: [],
        accessoires_materiel: [],
      },
    },
    grille_evaluation: {
      aptitudes_cliniques: clinicalItems,
      communication_attitudes: commItems,
      performance_globale: [],
    },
    references_francaises: [],
  };
}
