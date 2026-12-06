import {
  ECOS_COMPETENCES,
  getSddFamilyByNumber,
  normalizeEcosCompetence,
  normalizeEcosCompetencesList,
  type EcosCompetence,
  type EcosDifficulty,
} from "@/types/database";
import { OFFICIAL_R2C_SDD_CATALOG } from "@/lib/vr-production/sdd-data-356";
import {
  formatSddCode,
  MEDICAL_SPECIALTIES,
} from "@/lib/vr-production/constants";
import type { GeminiModelId } from "@/lib/gemini/settings";
import type { EcosCriterionItem, StructuredEcosDraft } from "@/lib/ecos/types";

const MAX_INPUT_CHARS = 120_000;

export const ECOS_GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";
export const ECOS_GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-1.5-flash",
] as const;

/**
 * Construit un extrait compact de l'index des 356 SDD pour ancrer Gemini
 * sur la nomenclature exacte de l'arrêté ministériel R2C.
 */
function buildCompactSddReferenceIndex(): string {
  return OFFICIAL_R2C_SDD_CATALOG.map((s) => `${s.sdd_number}:${s.title}`).join(
    " | "
  );
}

const SYSTEM_PROMPT_ECOS_R2C = `Tu es un médecin enseignant universitaire, expert en docimologie médicale, en réforme du 2e cycle des études médicales (R2C) et en conception de stations ECOS (Examens Cliniques Objectifs Structurés) et de simulation en Réalité Virtuelle (UniverESante VR).

Ta mission : analyser L'INTÉGRALITÉ du texte brut extrait d'un document pédagogique médical (PDF, Word ou PowerPoint) pouvant contenir UN OU PLUSIEURS cas / stations ECOS à la suite, détecter TOUTES les stations ou situations cliniques distinctes présentes dans le document, et renvoyer un objet JSON strict contenant un tableau \`ecos_cases: [...]\`.

RÈGLES IMPÉRATIVES :
1. Détection exhaustive multi-stations : parcours l'ensemble du document du début à la fin. Si le document contient 1 seule station, renvoie un tableau \`ecos_cases\` de 1 élément. S'il contient 2, 3, 5, 10 stations ou plus, extrais CHAQUE station séparément dans le tableau \`ecos_cases\` sans en omettre ni les fusionner.
2. Situation de Départ (SDD) : pour CHAQUE cas, identifie le numéro EXACT (entre 1 et 356) et l'intitulé OFFICIEL parmi la liste nationale des 356 SDD R2C fournie ci-dessous.
3. Compétences ECOS : pour CHAQUE cas, sélectionne 1 à 4 compétences STRICTEMENT parmi cette liste exacte (respecte l'orthographe au caractère près) :
${ECOS_COMPETENCES.map((c) => `   - "${c}"`).join("\n")}
4. Consignes pour le candidat : durée standard de 7 ou 8 minutes, contexte clinique clair (lieu, rôle, âge/sexe du patient), mission précise, et limites éventuelles (ce qu'il ne faut pas faire).
5. Rôle et comportement du patient standardisé : identité, état émotionnel/attitude, éléments à dire spontanément dès l'entrée de l'étudiant, réponses aux questions ouvertes, réponses délivrées UNIQUEMENT sur questions fermées/ciblées, et constantes/examen physique à remettre si demandés.
6. Grille critériée d'évaluation : pour CHAQUE cas, construis une grille docimologique structurée de 8 à 16 critères observables, répartis par compétence, dont la SOMME TOTALE fait EXACTEMENT 20 points (critères binaires OUI/NON ou pondérés). Chaque critère doit être objectif, non ambigu et directement évaluable par un examinateur.
7. Analyse docimologique & Potentiel VR : résume la pertinence du cas, cite 2-3 points forts, 2-3 axes d'amélioration, évalue si le scénario se prête à la Réalité Virtuelle (vr_compatible: true/false), et propose un pitch VR, un objectif pédagogique d'immersion et un décor 3D/360° adapté.
8. Langue : français médical universitaire impeccable. Si certaines informations manquent dans le document source pour une station, formule-les de manière cliniquement rigoureuse et cohérente avec les recommandations françaises (HAS / collèges).

RÉFÉRENTIEL OFFICIEL DES 356 SDD R2C (numéro:intitulé) :
${buildCompactSddReferenceIndex()}

FORMAT DE SORTIE JSON STRICT (renvoie UNIQUEMENT un objet JSON valide, sans texte ni balise markdown autour) :
{
  "ecos_cases": [
    {
      "title": "Titre concis et clinique de la station ECOS",
      "sdd_number": 4,
      "sdd_title": "Douleur abdominale",
      "specialty": "Une des spécialités médicales (ex: ${MEDICAL_SPECIALTIES.slice(0, 8).join(", ")})",
      "competences": ["Stratégie diagnostique", "Entretien/Interrogatoire"],
      "difficulty": "debutant | intermediaire | avance",
      "duration_minutes": 8,
      "tags": ["mot-cle-1", "mot-cle-2", "mot-cle-3"],
      "vr_compatible": true,
      "candidate_brief": {
        "duration_minutes": 8,
        "context": "Lieu, rôle de l'étudiant, présentation du patient...",
        "mission": "Ce que l'étudiant doit accomplir pendant les 7-8 minutes...",
        "do_not": "Ce qui n'est pas attendu (ex: ne pas pratiquer de geste invasif)..."
      },
      "patient_profile": {
        "identity": "Nom fictif, âge, profession, motif de consultation...",
        "attitude": "Posture, émotion, ton de voix, angoisse ou réticence...",
        "spontaneous_statements": "Ce que le patient dit spontanément au début de la station...",
        "answers_open_questions": "Informations fournies si l'étudiant pose des questions ouvertes...",
        "answers_closed_questions": "Informations révélées uniquement si l'étudiant pose la question précise...",
        "clinical_constants": "Constantes vitales (TA, FC, SpO2, T°, FR) et éléments d'examen physique..."
      },
      "examiner_grid": [
        {
          "competence": "Entretien/Interrogatoire",
          "criterion": "Énoncé observable précis du critère",
          "type": "binaire",
          "points": 2,
          "expected_detail": "Ce qui valide précisément le critère (OUI/NON)"
        }
      ],
      "docimology": {
        "summary": "Synthèse pédagogique et docimologique du cas...",
        "strengths": ["Point fort 1", "Point fort 2"],
        "improvements": ["Axe d'amélioration 1", "Axe d'amélioration 2"],
        "vr_suitability_reason": "Pourquoi ce cas est pertinent (ou non) en réalité virtuelle...",
        "vr_environment_suggestion": "Ex: Box des urgences, Cabinet de médecine générale, Salle d'annonce...",
        "vr_pedagogical_objective": "Objectif pédagogique d'immersion VR...",
        "vr_pitch": "Pitch clinique concis pour un scénario de réalité virtuelle..."
      }
    }
  ]
}`;

function extractJsonPayload(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const objStart = cleaned.indexOf("{");
    const objEnd = cleaned.lastIndexOf("}");
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(cleaned.slice(objStart, objEnd + 1));
    }
    const arrStart = cleaned.indexOf("[");
    const arrEnd = cleaned.lastIndexOf("]");
    if (arrStart !== -1 && arrEnd > arrStart) {
      return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
    }
    throw new Error(
      "La réponse de Google Gemini n'est pas un JSON valide. Réessayez l'analyse."
    );
  }
}

function isInvalidApiKeyError(status: number, message: string): boolean {
  const lower = message.toLowerCase();
  if (
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid api key")
  ) {
    return true;
  }
  return status === 401;
}

function isModelUnavailableError(status: number, message: string): boolean {
  if (isInvalidApiKeyError(status, message)) return false;
  const lower = message.toLowerCase();
  if (status === 404 || status === 503) return true;
  return (
    lower.includes("no longer available") ||
    lower.includes("not found") ||
    lower.includes("not supported") ||
    lower.includes("deprecated") ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("does not exist") ||
    (lower.includes("models/") && (status === 400 || status === 403))
  );
}

async function requestGeminiWithModel(params: {
  model: string;
  apiKey: string;
  sourceFilename: string | null;
  truncatedText: string;
}): Promise<
  | { ok: true; rawText: string; modelUsed: string }
  | { ok: false; status: number; message: string; retryableFallback: boolean }
> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: SYSTEM_PROMPT_ECOS_R2C }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Voici l'intégralité du texte extrait localement du document "${
                params.sourceFilename ?? "Saisie manuelle"
              }". Identifie TOUTES les stations / cas ECOS présents et renvoie-les dans le tableau JSON \`ecos_cases\` :\n\n${params.truncatedText}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 32768,
        responseMimeType: "application/json",
      },
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
    error?: { message?: string; status?: string };
  };

  if (!response.ok) {
    const rawErrorMessage =
      payload.error?.message ||
      `Erreur API Google Gemini (HTTP ${response.status}).`;

    return {
      ok: false,
      status: response.status,
      message: rawErrorMessage,
      retryableFallback: isModelUnavailableError(
        response.status,
        rawErrorMessage
      ),
    };
  }

  const rawText =
    payload.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("") ?? "";

  if (!rawText.trim()) {
    return {
      ok: false,
      status: 500,
      message:
        "Google Gemini a renvoyé une réponse vide. Vérifiez le document ou réessayez.",
      retryableFallback: false,
    };
  }

  return { ok: true, rawText, modelUsed: params.model };
}

function normalizeRawEcosCase(
  parsed: Record<string, unknown>,
  index: number,
  sourceFilename: string | null
): StructuredEcosDraft {
  const parsedSddNum =
    typeof parsed.sdd_number === "number" &&
    parsed.sdd_number >= 1 &&
    parsed.sdd_number <= 356
      ? Math.round(parsed.sdd_number)
      : typeof parsed.sdd_number === "string"
      ? (() => {
          const n = Number.parseInt(parsed.sdd_number.replace(/\D/g, ""), 10);
          return Number.isFinite(n) && n >= 1 && n <= 356 ? n : null;
        })()
      : null;

  const officialSdd = parsedSddNum
    ? OFFICIAL_R2C_SDD_CATALOG.find((s) => s.sdd_number === parsedSddNum) ??
      null
    : null;

  const competences = normalizeEcosCompetencesList(
    parsed.competences,
    officialSdd?.competence ?? "Stratégie diagnostique"
  );

  const rawDifficulty = String(
    parsed.difficulty ?? "intermediaire"
  ).toLowerCase();
  const difficulty: EcosDifficulty =
    rawDifficulty === "debutant" || rawDifficulty === "avance"
      ? rawDifficulty
      : "intermediaire";

  const durationMinutes =
    typeof parsed.duration_minutes === "number" &&
    parsed.duration_minutes >= 5 &&
    parsed.duration_minutes <= 20
      ? Math.round(parsed.duration_minutes)
      : 8;

  const briefObj = (parsed.candidate_brief ?? {}) as Record<string, unknown>;
  const patientObj = (parsed.patient_profile ?? {}) as Record<string, unknown>;
  const docObj = (parsed.docimology ?? {}) as Record<string, unknown>;

  const rawGrid = Array.isArray(parsed.examiner_grid)
    ? parsed.examiner_grid
    : [];

  const stamp = Date.now();
  const examinerGrid: EcosCriterionItem[] = rawGrid.map((row, idx) => {
    const rec = (row ?? {}) as Record<string, unknown>;
    return {
      id: `crit-${stamp}-${index + 1}-${idx + 1}`,
      competence: normalizeEcosCompetence(
        typeof rec.competence === "string"
          ? rec.competence
          : competences[0] ?? "Stratégie diagnostique"
      ),
      criterion:
        typeof rec.criterion === "string"
          ? rec.criterion
          : `Critère clinique ${idx + 1}`,
      type: rec.type === "points" ? "points" : "binaire",
      points:
        typeof rec.points === "number" && rec.points > 0
          ? Math.round(rec.points * 10) / 10
          : 1.5,
      expected_detail:
        typeof rec.expected_detail === "string" ? rec.expected_detail : "",
    };
  });

  const tags = Array.isArray(parsed.tags)
    ? parsed.tags
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .slice(0, 8)
    : [];

  return {
    clientKey: `draft-${stamp}-${index + 1}`,
    title:
      typeof parsed.title === "string" && parsed.title.trim()
        ? parsed.title.trim()
        : officialSdd
        ? `Station ECOS #${index + 1} — ${officialSdd.title}`
        : `Station ECOS #${index + 1}`,
    sdd_number: parsedSddNum,
    sdd_code: parsedSddNum ? formatSddCode(parsedSddNum) : "",
    sdd_title:
      officialSdd?.title ??
      (typeof parsed.sdd_title === "string" ? parsed.sdd_title : ""),
    sdd_famille: parsedSddNum ? getSddFamilyByNumber(parsedSddNum) : null,
    specialty:
      typeof parsed.specialty === "string" && parsed.specialty.trim()
        ? parsed.specialty.trim()
        : officialSdd?.specialties[0] ?? "Médecine générale",
    competences:
      competences.length > 0
        ? (competences as EcosCompetence[])
        : ["Stratégie diagnostique"],
    difficulty,
    duration_minutes: durationMinutes,
    source_filename: sourceFilename,
    tags,
    vr_compatible: Boolean(parsed.vr_compatible ?? true),
    status: "analyse_ia",
    candidate_brief: {
      duration_minutes:
        typeof briefObj.duration_minutes === "number"
          ? briefObj.duration_minutes
          : durationMinutes,
      context: typeof briefObj.context === "string" ? briefObj.context : "",
      mission: typeof briefObj.mission === "string" ? briefObj.mission : "",
      do_not: typeof briefObj.do_not === "string" ? briefObj.do_not : "",
    },
    patient_profile: {
      identity:
        typeof patientObj.identity === "string" ? patientObj.identity : "",
      attitude:
        typeof patientObj.attitude === "string" ? patientObj.attitude : "",
      spontaneous_statements:
        typeof patientObj.spontaneous_statements === "string"
          ? patientObj.spontaneous_statements
          : "",
      answers_open_questions:
        typeof patientObj.answers_open_questions === "string"
          ? patientObj.answers_open_questions
          : "",
      answers_closed_questions:
        typeof patientObj.answers_closed_questions === "string"
          ? patientObj.answers_closed_questions
          : "",
      clinical_constants:
        typeof patientObj.clinical_constants === "string"
          ? patientObj.clinical_constants
          : "",
    },
    examiner_grid: examinerGrid,
    docimology: {
      summary: typeof docObj.summary === "string" ? docObj.summary : "",
      strengths: Array.isArray(docObj.strengths)
        ? docObj.strengths.filter((s): s is string => typeof s === "string")
        : [],
      improvements: Array.isArray(docObj.improvements)
        ? docObj.improvements.filter((s): s is string => typeof s === "string")
        : [],
      vr_suitability_reason:
        typeof docObj.vr_suitability_reason === "string"
          ? docObj.vr_suitability_reason
          : "",
      vr_environment_suggestion:
        typeof docObj.vr_environment_suggestion === "string"
          ? docObj.vr_environment_suggestion
          : "Box des urgences",
      vr_pedagogical_objective:
        typeof docObj.vr_pedagogical_objective === "string"
          ? docObj.vr_pedagogical_objective
          : "",
      vr_pitch: typeof docObj.vr_pitch === "string" ? docObj.vr_pitch : "",
    },
  };
}

export async function analyzeEcosWithGemini(params: {
  extractedText: string;
  sourceFilename: string | null;
  apiKey: string;
  model?: GeminiModelId;
}): Promise<StructuredEcosDraft[]> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error(
      "Clé API Google Gemini manquante. Saisissez-la ci-dessous ou dans l'onglet Paramètres."
    );
  }

  const trimmedText = params.extractedText.trim();
  if (trimmedText.length < 30) {
    throw new Error(
      "Le texte extrait du document est trop court pour être analysé (minimum 30 caractères)."
    );
  }

  const truncatedText =
    trimmedText.length > MAX_INPUT_CHARS
      ? `${trimmedText.slice(0, MAX_INPUT_CHARS)}\n\n[... contenu tronqué à ${MAX_INPUT_CHARS} caractères pour optimiser l'analyse ...]`
      : trimmedText;

  // Modèle principal recommandé : gemini-3.5-flash-lite, avec secours automatique sur gemini-2.5-flash puis gemini-1.5-flash
  const modelChain: string[] = [ECOS_GEMINI_PRIMARY_MODEL];
  if (params.model && !modelChain.includes(params.model)) {
    modelChain.push(params.model);
  }
  for (const fallback of ECOS_GEMINI_FALLBACK_MODELS) {
    if (!modelChain.includes(fallback)) {
      modelChain.push(fallback);
    }
  }

  let rawText = "";
  let lastErrorMessage = "";
  let lastErrorStatus = 0;

  for (let i = 0; i < modelChain.length; i++) {
    const candidateModel = modelChain[i];
    const result = await requestGeminiWithModel({
      model: candidateModel,
      apiKey,
      sourceFilename: params.sourceFilename,
      truncatedText,
    });

    if (result.ok) {
      rawText = result.rawText;
      break;
    }

    lastErrorMessage = result.message;
    lastErrorStatus = result.status;

    const hasNextFallback = i < modelChain.length - 1;
    if (!result.retryableFallback || !hasNextFallback) {
      if (isInvalidApiKeyError(result.status, result.message)) {
        throw new Error(
          "Clé API Google Gemini invalide ou refusée. Vérifiez votre clé dans Google AI Studio ou dans Paramètres."
        );
      }
      if (result.status === 429) {
        throw new Error(
          "Quota temporairement atteint sur l'API Gemini. Patientez quelques secondes avant de relancer."
        );
      }
      throw new Error(result.message);
    }
  }

  if (!rawText.trim()) {
    throw new Error(
      lastErrorMessage ||
        `Aucun modèle Gemini disponible (HTTP ${lastErrorStatus || 503}).`
    );
  }

  const decoded = extractJsonPayload(rawText);

  let rawCaseList: Record<string, unknown>[] = [];
  if (Array.isArray(decoded)) {
    rawCaseList = decoded.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object"
    );
  } else if (decoded && typeof decoded === "object") {
    const obj = decoded as Record<string, unknown>;
    if (Array.isArray(obj.ecos_cases)) {
      rawCaseList = obj.ecos_cases.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object"
      );
    } else if (Array.isArray(obj.cases)) {
      rawCaseList = obj.cases.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object"
      );
    } else if (typeof obj.title === "string" || obj.candidate_brief) {
      rawCaseList = [obj];
    }
  }

  if (rawCaseList.length === 0) {
    throw new Error(
      "Aucun cas ECOS exploitable n'a pu être identifié dans ce document."
    );
  }

  return rawCaseList.map((rawItem, idx) =>
    normalizeRawEcosCase(rawItem, idx, params.sourceFilename)
  );
}

export function createDemoMultiEcosDrafts(): StructuredEcosDraft[] {
  const stamp = Date.now();
  return [
    {
      clientKey: `demo-${stamp}-1`,
      title: "Douleur thoracique aiguë aux urgences — Suspicion SCA ST+",
      sdd_number: 161,
      sdd_code: "SDD-161",
      sdd_title: "Douleur thoracique",
      sdd_famille: "Symptômes et signes cliniques",
      specialty: "Cardiologie",
      competences: [
        "Urgence vitale",
        "Entretien/Interrogatoire",
        "Synthèse de résultats d’examen paracliniques",
      ],
      difficulty: "intermediaire",
      duration_minutes: 8,
      source_filename: "Livret_ECOS_MultiStations_Demo.docx",
      tags: ["SCA ST+", "ECG", "Urgence vitale", "Cardiologie"],
      vr_compatible: true,
      status: "analyse_ia",
      candidate_brief: {
        duration_minutes: 8,
        context:
          "Vous êtes interne au Service d'Accueil des Urgences (box 3). M. Bernard Morel, 58 ans, vient d'être installé par l'IOA pour une douleur thoracique évoluant depuis 45 minutes.",
        mission:
          "Menez un interrogatoire ciblé, évaluez la gravité immédiate, demandez et interprétez l'examen clé de première intention, puis annoncez votre prise en charge urgente au patient.",
        do_not:
          "Ne réalisez pas de geste technique invasif. L'auscultation et l'ECG vous seront remis sur demande explicite.",
      },
      patient_profile: {
        identity:
          "M. Bernard Morel, 58 ans, chef de chantier, marié, 2 enfants. Fumeur actif (35 PA), HTA traitée de façon irrégulière.",
        attitude:
          "Crispé, main posée à plat sur le sternum, légèrement essoufflé, anxieux, sueurs au front.",
        spontaneous_statements:
          "« Docteur, ça me serre fort dans la poitrine depuis presque une heure, comme un étau, j'ai l'impression que ça monte jusque dans la mâchoire. »",
        answers_open_questions:
          "La douleur a débuté au repos devant la télévision, elle ne varie pas avec la respiration ni la position, intensité 8/10, accompagnée de nausées.",
        answers_closed_questions:
          "Antécédent d'infarctus chez le père à 62 ans. Pas de fièvre, pas d'alitement ni de voyage récent, pas de douleur au mollet, pas d'allergie connue.",
        clinical_constants:
          "TA 152/94 mmHg (symétrique), FC 98/min régulière, SpO2 97 % AA, FR 20/min, T° 36,9 °C. ECG 18 dérivations : sus-décalage ST convexe en V1–V4 avec miroir inférieur.",
      },
      examiner_grid: [
        {
          id: `demo-${stamp}-1-1`,
          competence: "Urgence vitale",
          criterion:
            "Évalue immédiatement les constantes vitales et les signes de gravité hémodynamique",
          type: "binaire",
          points: 2.5,
          expected_detail:
            "Demande TA aux 2 bras, FC, SpO2, signes de choc/insuffisance cardiaque",
        },
        {
          id: `demo-${stamp}-1-2`,
          competence: "Entretien/Interrogatoire",
          criterion:
            "Caractérise précisément la douleur thoracique (siège, type, irradiation, durée, intensité)",
          type: "binaire",
          points: 3,
          expected_detail:
            "Rétrosternale constrictive, irradiation mâchoire, > 20 min, au repos",
        },
        {
          id: `demo-${stamp}-1-3`,
          competence: "Entretien/Interrogatoire",
          criterion:
            "Recherche les facteurs de risque cardiovasculaires et élimine les diagnostics différentiels",
          type: "binaire",
          points: 2.5,
          expected_detail:
            "Tabac, HTA, hérédité ; élimine EP, dissection aortique, péricardite",
        },
        {
          id: `demo-${stamp}-1-4`,
          competence: "Synthèse de résultats d’examen paracliniques",
          criterion:
            "Prescrit un ECG 18 dérivations en urgence (< 10 min) et identifie le SCA ST+ antérieur",
          type: "binaire",
          points: 6,
          expected_detail:
            "Demande immédiate de l'ECG sans attendre la troponine + sus-décalage ST V1–V4",
        },
        {
          id: `demo-${stamp}-1-5`,
          competence: "Urgence vitale",
          criterion:
            "Déclenche immédiatement la filière de reperfusion coronaire et la mise en condition",
          type: "binaire",
          points: 4,
          expected_detail:
            "Appel cardiologue / coronarographie + scope + VVP + antalgie + protocole anti-thrombotique",
        },
        {
          id: `demo-${stamp}-1-6`,
          competence: "Annonce/ Information au patient",
          criterion:
            "Informe et rassure le patient avec empathie, clarté et sans jargon anxiogène",
          type: "binaire",
          points: 2,
          expected_detail:
            "Explique simplement l'urgence coronaire et le transfert rapide",
        },
      ],
      docimology: {
        summary:
          "Station ECOS de haute validité clinique centrée sur la reconnaissance rapide d'un SCA ST+ et la priorisation de l'ECG sans délai.",
        strengths: [
          "Critères observables et binaires bien alignés sur les recommandations ESC",
          "Articulation claire entre interrogatoire ciblé, lecture ECG et décision urgente",
        ],
        improvements: [
          "Préciser le délai de transfert vers la salle de coronarographie (< 120 min)",
        ],
        vr_suitability_reason:
          "Fort potentiel immersif en box des urgences avec monitorage temps réel.",
        vr_environment_suggestion: "Box des urgences",
        vr_pedagogical_objective:
          "Identifier en situation immersive stressante un SCA ST+ et déclencher la filière de reperfusion en moins de 10 minutes.",
        vr_pitch:
          "Box des urgences : M. Morel, 58 ans, présente une douleur rétrosternale constrictive depuis 45 min avec sueurs. L'apprenant évalue les constantes, interprète l'ECG 18 dérivations et active la filière cardiologique.",
      },
    },
    {
      clientKey: `demo-${stamp}-2`,
      title: "Douleur abdominale aiguë en fosse iliaque droite — Suspicion appendicite",
      sdd_number: 4,
      sdd_code: "SDD-004",
      sdd_title: "Douleur abdominale",
      sdd_famille: "Symptômes et signes cliniques",
      specialty: "Hépato-Gastro-Entérologie",
      competences: [
        "Stratégie diagnostique",
        "Examen clinique",
        "Entretien/Interrogatoire",
      ],
      difficulty: "debutant",
      duration_minutes: 8,
      source_filename: "Livret_ECOS_MultiStations_Demo.docx",
      tags: ["Douleur abdominale", "FID", "Appendicite", "Urgence chirurgicale"],
      vr_compatible: true,
      status: "analyse_ia",
      candidate_brief: {
        duration_minutes: 8,
        context:
          "Vous recevez aux urgences Mme Léa Martin, 24 ans, étudiante, consultant pour une douleur abdominale apparue il y a 18 heures.",
        mission:
          "Conduisez l'interrogatoire, indiquez les temps clés de votre examen clinique, hiérarchisez vos hypothèses diagnostiques (y compris gynécologiques) et proposez la stratégie paraclinique initiale.",
        do_not:
          "Ne réalisez pas de toucher pelvien durant la station. Les résultats de l'examen abdominal sont remis sur demande.",
      },
      patient_profile: {
        identity:
          "Mme Léa Martin, 24 ans, sans antécédent chirurgical, contraception orale œstroprogestative avec oubli possible il y a 3 semaines.",
        attitude:
          "Légèrement penchée en avant, se tenant le bas-ventre droit, nauséeuse, inquiète à l'idée d'une opération.",
        spontaneous_statements:
          "« Bonjour docteur, j'ai très mal au ventre depuis hier soir. Au début c'était autour du nombril et maintenant c'est vraiment en bas à droite. »",
        answers_open_questions:
          "Douleur continue d'intensité 6/10 majorée à la toux et à la marche, perte d'appétit depuis ce matin, un épisode de vomissement alimentaire.",
        answers_closed_questions:
          "Dernières règles il y a 5 semaines (retard de quelques jours). Pas de brûlure mictionnelle, pas de diarrhée, pas de leucorrhées.",
        clinical_constants:
          "T° 38,1 °C, TA 118/72 mmHg, FC 92/min, SpO2 99 %. Abdomen : douleur provoquée et défense localisée en fosse iliaque droite (signe de Blumberg positif), pas de contracture généralisée.",
      },
      examiner_grid: [
        {
          id: `demo-${stamp}-2-1`,
          competence: "Entretien/Interrogatoire",
          criterion:
            "Analyse la chronologie typique de la douleur (migration péri-ombilicale → FID) et les signes digestifs",
          type: "binaire",
          points: 4,
          expected_detail:
            "Début épigastrique/péri-ombilical puis migration FID, anorexie, nausées/vomissements",
        },
        {
          id: `demo-${stamp}-2-2`,
          competence: "Entretien/Interrogatoire",
          criterion:
            "Recherche systématiquement la date des dernières règles et le risque de grossesse (GEU)",
          type: "binaire",
          points: 4,
          expected_detail:
            "Date des dernières règles, contraception, oubli de pilule, métrorragies",
        },
        {
          id: `demo-${stamp}-2-3`,
          competence: "Examen clinique",
          criterion:
            "Évalue les constantes (fièvre, hémodynamique) et recherche une défense/contracture abdominale",
          type: "binaire",
          points: 4,
          expected_detail:
            "Température, TA/FC, palpation douce en commençant à distance de la zone douloureuse",
        },
        {
          id: `demo-${stamp}-2-4`,
          competence: "Stratégie diagnostique",
          criterion:
            "Prescrit un test de grossesse (β-hCG) systématique, un bilan biologique inflammatoire et une imagerie adaptée",
          type: "binaire",
          points: 5,
          expected_detail:
            "β-hCG indispensable chez toute femme en âge de procréer + NFS/CRP + échographie abdomino-pelvienne en 1re intention",
        },
        {
          id: `demo-${stamp}-2-5`,
          competence: "Stratégie pertinente de la prise en charge",
          criterion:
            "Met la patiente à jeun, pose une VVP, prescrit un antalgique et sollicite un avis chirurgical",
          type: "binaire",
          points: 3,
          expected_detail:
            "À jeun pré-opératoire, antalgie adaptée, avis chirurgie viscérale",
        },
      ],
      docimology: {
        summary:
          "Station classique d'apprentissage du raisonnement diagnostique devant une douleur de FID chez une femme jeune, intégrant le réflexe β-hCG.",
        strengths: [
          "Mise en évidence du piège classique de la grossesse extra-utérine",
          "Barème clair centré sur la sécurité diagnostique",
        ],
        improvements: [
          "Ajouter un critère de bandelette urinaire pour éliminer une pyélonéphrite aiguë",
        ],
        vr_suitability_reason:
          "Très pertinent en VR pour l'examen sémiologique progressif et la prescription raisonnée.",
        vr_environment_suggestion: "Box des urgences",
        vr_pedagogical_objective:
          "Hiérarchiser les diagnostics devant une douleur de fosse iliaque droite chez la femme jeune sans omettre le test β-hCG.",
        vr_pitch:
          "Box des urgences : Mme Martin, 24 ans, consulte pour douleur migrée en FID avec fébricule à 38,1 °C et retard de règles. L'étudiant mène l'entretien, repère la défense localisée et prescrit β-hCG et échographie.",
      },
    },
  ];
}
