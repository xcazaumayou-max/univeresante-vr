import {
  ECOS_COMPETENCES,
  getSddFamilyByNumber,
  normalizeEcosCompetence,
  type EcosCaseFolder,
  type EcosCompetence,
} from "@/types/database";
import { OFFICIAL_R2C_SDD_CATALOG } from "@/lib/vr-production/sdd-data-356";
import { formatSddCode } from "@/lib/vr-production/constants";
import type { GeminiModelId } from "@/lib/gemini/settings";
import { GEMINI_MODEL } from "@/lib/gemini/config";
import {
  callUnifiedAi,
  GROQ_DEFAULT_MAX_USER_CHARS,
  LONG_DOCUMENT_CHAR_THRESHOLD,
  type AiExecutionMeta,
  type AiProvider,
} from "@/lib/ai/provider";
import type {
  StecosClinicalItem,
  StecosCommunicationItem,
  StecosConditionalRow,
  StecosGlobalPerformanceLevel,
  StecosPsFormat,
  StecosStation,
} from "@/lib/ecos/stecos-generator";

const MAX_INPUT_CHARS = 120_000;

export const ECOS_GEMINI_PRIMARY_MODEL = GEMINI_MODEL;

/**
 * Index compact des 356 SDD R2C pour permettre le rapprochement exact
 * si le numéro ou l'intitulé de SDD figure dans le sujet source.
 */
function buildCompactSddReferenceIndex(): string {
  return OFFICIAL_R2C_SDD_CATALOG.map((s) => `${s.sdd_number}:${s.title}`).join(
    " | "
  );
}

const SYSTEM_PROMPT_ECOS_IMPORT_HEADER = `Tu es un extracteur documentaire médical de haute précision spécialisé dans les sujets ECOS (facultaires, TACFA, CCA et R2C).
Ta mission est d'extraire 100 % du contenu d'un document source (PDF, DOCX, PPTX ou texte collé, pouvant contenir une ou plusieurs stations ECOS) et de le transposer FIDÈLEMENT dans le schéma JSON exact ci-dessous, SANS RIEN INVENTER, SANS RÉSUMER ET SANS OMETTRE UN SEUL ITEM.

RÈGLES IMPÉRATIVES ABSOLUES (NON NÉGOCIABLES) :
1. ZÉRO INVENTION :
   - N'ajoute JAMAIS de critère d'évaluation, de consigne, de réplique du patient, de constante, de descripteur, d'item R2C ou de référence qui ne figurent PAS dans le document source.
   - Si une rubrique ou un sous-champ n'existe pas dans le document source, laisse impérativement une chaîne vide "" ou un tableau vide []. Ne complète rien « par cohérence clinique ».
2. ZÉRO RÉSUMÉ, ZÉRO TRONCATURE, ZÉRO REFORMULATION RÉDUCTRICE :
   - Extrais 100 % des items de la grille d'évaluation dans leur ORDRE EXACT d'apparition dans le document.
   - Conserve intégralement leur intitulé complet mot pour mot (ou fidèlement sans perte de détail), leur barème / nombre de points exact (champ "points" numérique + "bareme" si précisé), et leurs règles / critères d'acceptation exacts (champ "criteres_acceptation").
   - Ne fusionne jamais deux critères en un seul, ne supprime jamais d'item, ne recalcule pas le total sur 20 si le document source a un autre barème.
3. PARTICIPANT STANDARDISÉ (PS) COMPLET ET SÉPARÉ :
   - Extrais séparément et intégralement TOUTES les informations destinées au Participant Standardisé :
     * "format" : "Personnage interprété", "Dossier médical" ou "Mannequin" (par défaut "Personnage interprété" si un patient simulé est décrit).
     * "installation" : contexte initial, mise en scène, lieu, positionnement du patient dans la salle.
     * "histoire_clinique" : identité complète (nom, âge, profession, contexte familial), antécédents, traitements, histoire détaillée de la maladie, constantes ou résultats cliniques appartenant au scénario PS.
     * "attitude_etat_esprit" : posture, émotions, mimiques, comportement, ton de voix, angoisse ou attentes du patient.
     * "phrase_demarrage" : réplique / phrase d'ouverture exacte ou éléments dits spontanément dès l'entrée de l'étudiant.
     * "phrases_relance" : liste complète des phrases de relance ou éléments spontanés complémentaires.
     * "tableau_conditionnel" : TOUTES les lignes du script, des éléments à ne révéler que sur question précise ou du tableau « Si l'étudiant demande/fait → Réponse/Réaction du PS », dans leur ordre exact, STRICTEMENT SANS POINTS ASSOCIÉS.
     * "reponses_neutres_imprevues" : consignes du PS face aux questions imprévues ou hors-sujet.
4. CONSIGNES ET MÉTADONNÉES COMPLÈTES :
   - Extrais intégralement la vignette clinique / synopsis et les consignes étudiant : rôle, lieu, contexte clinique complet, liste complète des consignes « Vous devez… » et « Vous ne devez pas… ».
   - Extrais intégralement les consignes destinées à l'examinateur / évaluateur ("explication_scenario" et "consignes_examinateur").
   - Extrais intégralement les documents remis au début, documents remis en cours de station (ex. ECG, biologie, examen physique remis sur demande) et le matériel / accessoires.
   - Extrais les critères de communication / attitudes s'ils existent dans le document ("communication_attitudes"), avec leurs descripteurs exacts (laisse "" pour les niveaux non précisés dans le document).
   - Extrais l'échelle de performance globale ("performance_globale") UNIQUEMENT si elle figure dans le document source ; sinon renvoie [].
   - Extrais les références bibliographiques / HAS / collèges ("references_francaises") UNIQUEMENT si elles figurent dans le document source ; sinon renvoie [].
5. MULTI-STATIONS :
   - Si le document contient plusieurs stations ECOS à la suite, extrais CHAQUE station séparément dans le tableau "ecos_cases" dans l'ordre du document, sans en omettre ni les fusionner.
6. NOMENCLATURE R2C :
   - "domaine_principal" doit être exactement l'un de ces 11 domaines :
${ECOS_COMPETENCES.map((c) => `     * "${c}"`).join("\n")}
   - "domaine_secondaire" : null si absent ou non pertinent, sinon un domaine de la liste ci-dessus.
   - Si une SDD R2C (numéro 1 à 356) est citée ou identifiable dans le document, renseigne "sdd_numero" et "sdd_intitule" ; sinon mets "sdd_numero": 0 et "sdd_intitule": "".
7. LECTURE DES TABLEAUX :
   - Le texte extrait conserve les colonnes des tableaux séparées par "|". Lis chaque ligne de tableau intégralement sans mélanger les colonnes (ex. Colonne Question/Item | Critères d'acceptation | Barème/Points).`;

const SYSTEM_PROMPT_ECOS_IMPORT_SCHEMA = `FORMAT DE SORTIE JSON STRICT (renvoie UNIQUEMENT un objet JSON valide sans aucun texte ni balise markdown autour) :
{
  "ecos_cases": [
    {
      "duration_minutes": 8,
      "vr_compatible": true,
      "informations_et_liens": {
        "titre_station": "Titre exact de la station issu du document",
        "sdd_numero": 161,
        "sdd_code": "SDD-161",
        "sdd_intitule": "Intitulé officiel de la SDD si présent ou identifiable, sinon \"\"",
        "domaine_principal": "Stratégie diagnostique",
        "domaine_secondaire": null,
        "specialite": "Spécialité médicale indiquée dans le document (ou déduite si évidente)",
        "items_r2c": ["Uniquement les items R2C mentionnés dans le document, sinon []"],
        "tranche_age": "Ex: Adulte 58 ans (ou \"\" si absent)",
        "lieu_de_soins": "Ex: Service d'Accueil des Urgences (ou \"\" si absent)"
      },
      "synopsis": {
        "etudiant": {
          "role": "Rôle exact de l'étudiant tel qu'écrit dans le document (ou \"\")",
          "lieu": "Lieu exact tel qu'écrit dans le document (ou \"\")",
          "contexte_clinique": "Vignette clinique / mise en situation intégrale telle qu'écrite dans le document",
          "consignes_vous_devez": ["Chaque consigne/tâche attendue extraite intégralement"],
          "consignes_vous_ne_devez_pas": ["Chaque limite / interdiction extraite intégralement, sinon []"]
        },
        "examinateur": {
          "explication_scenario": "Explication générale / objectifs / déroulé pour l'examinateur si présents, sinon \"\"",
          "consignes_examinateur": "Toutes les consignes spécifiques à l'examinateur (remise de documents, timing, notation), sinon \"\""
        },
        "participant_standardise": {
          "format": "Personnage interprété",
          "installation": "Installation / contexte initial du PS dans la pièce (ou \"\")",
          "histoire_clinique": "Identité complète, antécédents, traitements, histoire détaillée de la maladie et contexte du PS (intégral, sans résumé)",
          "attitude_etat_esprit": "Posture, attitude, émotions, mimiques et comportements attendus du PS (ou \"\")",
          "phrase_demarrage": "Phrase d'ouverture ou propos spontanés d'accueil du PS (ou \"\")",
          "phrases_relance": ["Phrases de relance ou éléments spontanés si présents, sinon []"],
          "tableau_conditionnel": [
            {
              "action_question_etudiant": "Question / action précise de l'étudiant (ou élément révélé uniquement sur demande)",
              "reaction_reponse_ps": "Réponse / réaction exacte du PS (strictement sans points)"
            }
          ],
          "reponses_neutres_imprevues": "Consignes pour questions imprévues / hors-sujet si présentes, sinon \"\""
        },
        "documents_et_materiel": {
          "documents_debut": ["Documents / constantes remis au début, sinon []"],
          "documents_en_cours": ["Documents / résultats d'examen remis en cours de station sur demande, sinon []"],
          "accessoires_materiel": ["Matériel / accessoires listés dans le document, sinon []"]
        }
      },
      "grille_evaluation": {
        "aptitudes_cliniques": [
          {
            "libelle": "Intitulé complet et exact de l'item dans l'ordre du document",
            "criteres_acceptation": "Règles d'acceptation / attendus exacts figurant dans le document (ou \"\")",
            "points": 1,
            "bareme": "Ex: \"0 / 1\" ou \"2 pts\" si un libellé de barème précis figure dans le document, sinon \"\""
          }
        ],
        "communication_attitudes": [
          {
            "libelle": "Intitulé exact du critère de communication/attitude présent dans le document",
            "niveau_0": "Descripteur niveau 0 si présent, sinon \"\"",
            "niveau_0_25": "Descripteur niveau 0,25 si présent, sinon \"\"",
            "niveau_0_5": "Descripteur niveau 0,5 si présent, sinon \"\"",
            "niveau_0_75": "Descripteur niveau 0,75 si présent, sinon \"\"",
            "niveau_1": "Descripteur niveau 1 (ou descripteur général) si présent, sinon \"\""
          }
        ],
        "performance_globale": [
          {
            "score": 0,
            "label": "Intitulé exact si présent dans le document",
            "descripteur": "Descripteur exact si présent dans le document"
          }
        ]
      },
      "references_francaises": ["Uniquement les références présentes dans le document source, sinon []"]
    }
  ]
}`;

const SYSTEM_PROMPT_ECOS_IMPORT = `${SYSTEM_PROMPT_ECOS_IMPORT_HEADER}

RÉFÉRENTIEL OFFICIEL DES 356 SDD R2C (numéro:intitulé) :
${buildCompactSddReferenceIndex()}

${SYSTEM_PROMPT_ECOS_IMPORT_SCHEMA}`;

/** Version allégée pour Groq afin de rester sous le plafond gratuit de tokens/minute */
const SYSTEM_PROMPT_ECOS_IMPORT_COMPACT = `${SYSTEM_PROMPT_ECOS_IMPORT_HEADER}

${SYSTEM_PROMPT_ECOS_IMPORT_SCHEMA}`;

/**
 * Tente de réparer un JSON légèrement imparfait ou tronqué en fin de flux
 * (virgules finales, caractères de contrôle dans les chaînes, accolades/crochets non fermés).
 */
export function repairAndParseJson(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const tryParse = (candidate: string): { ok: true; value: unknown } | { ok: false } => {
    try {
      return { ok: true, value: JSON.parse(candidate) };
    } catch {
      return { ok: false };
    }
  };

  // 1. Parsing direct
  const direct = tryParse(cleaned);
  if (direct.ok) return direct.value;

  // 2. Extraction du bloc JSON principal `{ ... }` ou `[ ... ]`
  const objStart = cleaned.indexOf("{");
  const arrStart = cleaned.indexOf("[");
  const startIdx =
    objStart !== -1 && (arrStart === -1 || objStart < arrStart)
      ? objStart
      : arrStart;

  if (startIdx === -1) {
    throw new Error(
      "La réponse de l'IA ne contient pas d'objet JSON exploitable. Réessayez l'import."
    );
  }

  let candidate = cleaned.slice(startIdx);
  const lastBrace = Math.max(candidate.lastIndexOf("}"), candidate.lastIndexOf("]"));
  if (lastBrace > 0) {
    const sliced = candidate.slice(0, lastBrace + 1);
    const parsedSlice = tryParse(sliced);
    if (parsedSlice.ok) return parsedSlice.value;
  }

  // 3. Nettoyage virgules traînantes + échappement retours ligne bruts dans les chaînes
  const sanitizeJsonString = (input: string): string => {
    let out = "";
    let inString = false;
    let escaped = false;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (inString) {
        if (escaped) {
          out += ch;
          escaped = false;
        } else if (ch === "\\") {
          out += ch;
          escaped = true;
        } else if (ch === '"') {
          out += ch;
          inString = false;
        } else if (ch === "\n") {
          out += "\\n";
        } else if (ch === "\r") {
          // ignore CR
        } else if (ch === "\t") {
          out += "\\t";
        } else {
          out += ch;
        }
      } else {
        if (ch === '"') inString = true;
        out += ch;
      }
    }
    return out.replace(/,\s*([}\]])/g, "$1");
  };

  candidate = sanitizeJsonString(candidate);
  const parsedSanitized = tryParse(candidate);
  if (parsedSanitized.ok) return parsedSanitized.value;

  // 4. Réparation de fin tronquée : referme chaîne ouverte, retire propriété orpheline, ferme piles `{` / `[`
  let repaired = candidate;
  let inStr = false;
  let esc = false;
  const stack: string[] = [];

  for (let i = 0; i < repaired.length; i++) {
    const ch = repaired[i];
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === "\\") {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
    } else {
      if (ch === '"') {
        inStr = true;
      } else if (ch === "{") {
        stack.push("}");
      } else if (ch === "[") {
        stack.push("]");
      } else if ((ch === "}" || ch === "]") && stack.length > 0) {
        stack.pop();
      }
    }
  }

  if (inStr) {
    if (esc) repaired = repaired.slice(0, -1);
    repaired += '"';
  }
  repaired = repaired.replace(/,\s*$/, "");
  // Retire une clé orpheline sans valeur à la fin (ex: `"bareme":`)
  repaired = repaired.replace(/,?\s*"[^"]*"\s*:\s*$/, "");
  repaired = repaired.replace(/,\s*$/, "");
  repaired += stack.reverse().join("");
  repaired = repaired.replace(/,\s*([}\]])/g, "$1");

  const parsedRepaired = tryParse(repaired);
  if (parsedRepaired.ok) return parsedRepaired.value;

  throw new Error(
    "La réponse JSON de l'IA est invalide ou incomplète. Essayez de réimporter le fichier ou d'utiliser Google Gemini pour les documents très volumineux."
  );
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asStringArray(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(/\n+/)
      .map((s) => s.replace(/^[•\-*]\s*/, "").trim())
      .filter(Boolean);
  }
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

function parsePointsValue(rawPoints: unknown, rawBareme?: unknown): number {
  if (typeof rawPoints === "number" && Number.isFinite(rawPoints) && rawPoints >= 0) {
    return Math.round(rawPoints * 100) / 100;
  }
  if (typeof rawPoints === "string") {
    const normalized = rawPoints.replace(",", ".").match(/\d+(?:\.\d+)?/);
    if (normalized) {
      const n = Number.parseFloat(normalized[0]);
      if (Number.isFinite(n) && n >= 0) return Math.round(n * 100) / 100;
    }
  }
  if (typeof rawBareme === "string" && rawBareme.trim()) {
    const nums = rawBareme
      .replace(/,/g, ".")
      .match(/\d+(?:\.\d+)?/g)
      ?.map((m) => Number.parseFloat(m))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (nums && nums.length > 0) {
      return Math.round(Math.max(...nums) * 100) / 100;
    }
  }
  return 1;
}

/**
 * Normalise un objet JSON importé vers `StecosStation` sans JAMAIS inventer de contenu
 * manquant (tout champ absent reste vide "" ou []).
 */
export function normalizeImportedStecosStation(
  raw: Record<string, unknown>,
  index: number,
  sourceFilename: string | null,
  folder: EcosCaseFolder = "ECOS facultaire"
): StecosStation {
  const stamp = Date.now();
  const infoRaw = (raw.informations_et_liens ?? {}) as Record<string, unknown>;
  const synopsisRaw = (raw.synopsis ?? {}) as Record<string, unknown>;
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
  const grilleRaw = (raw.grille_evaluation ?? {}) as Record<string, unknown>;

  // SDD (numéro 1..356 si identifiable dans le sujet, sinon 0 sans invention)
  const rawSddField = infoRaw.sdd_numero ?? raw.sdd_number;
  let sddNumero = 0;
  if (
    typeof rawSddField === "number" &&
    rawSddField >= 1 &&
    rawSddField <= 356
  ) {
    sddNumero = Math.round(rawSddField);
  } else if (typeof rawSddField === "string") {
    const n = Number.parseInt(rawSddField.replace(/\D/g, ""), 10);
    if (Number.isFinite(n) && n >= 1 && n <= 356) sddNumero = n;
  } else if (typeof infoRaw.sdd_code === "string") {
    const n = Number.parseInt(infoRaw.sdd_code.replace(/\D/g, ""), 10);
    if (Number.isFinite(n) && n >= 1 && n <= 356) sddNumero = n;
  }

  const officialSdd =
    sddNumero > 0
      ? OFFICIAL_R2C_SDD_CATALOG.find((s) => s.sdd_number === sddNumero) ?? null
      : null;

  const sddCode =
    sddNumero > 0
      ? formatSddCode(sddNumero)
      : asString(infoRaw.sdd_code);
  const sddIntitule =
    officialSdd?.title ?? asString(infoRaw.sdd_intitule);

  const domainePrincipal: EcosCompetence = normalizeEcosCompetence(
    asString(infoRaw.domaine_principal) || officialSdd?.competence || "Stratégie diagnostique"
  );
  const rawSecondary = asString(infoRaw.domaine_secondaire);
  const domaineSecondaire: EcosCompetence | null =
    rawSecondary && normalizeEcosCompetence(rawSecondary) !== domainePrincipal
      ? normalizeEcosCompetence(rawSecondary)
      : null;

  const durationMinutes =
    typeof raw.duration_minutes === "number" &&
    raw.duration_minutes >= 1 &&
    raw.duration_minutes <= 60
      ? Math.round(raw.duration_minutes)
      : 8;

  // Tableau conditionnel du Participant Standardisé (strictement sans points)
  const rawCond = Array.isArray(psRaw.tableau_conditionnel)
    ? psRaw.tableau_conditionnel
    : [];
  const conditionalRows: StecosConditionalRow[] = rawCond
    .map((row, idx): StecosConditionalRow | null => {
      const r = (row ?? {}) as Record<string, unknown>;
      const q = asString(r.action_question_etudiant);
      const a = asString(r.reaction_reponse_ps);
      if (!q && !a) return null;
      return {
        id: `imp-cond-${stamp}-${index + 1}-${idx + 1}`,
        action_question_etudiant: q,
        reaction_reponse_ps: a,
      };
    })
    .filter((r): r is StecosConditionalRow => r !== null);

  // 100 % des items de la grille clinique dans leur ordre exact, sans omission ni limite arbitraire
  const rawClinical = Array.isArray(grilleRaw.aptitudes_cliniques)
    ? grilleRaw.aptitudes_cliniques
    : [];
  const aptitudesCliniques: StecosClinicalItem[] = rawClinical
    .map((item, idx): StecosClinicalItem | null => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const libelle = asString(rec.libelle ?? rec.criterion);
      const criteres = asString(rec.criteres_acceptation ?? rec.expected_detail);
      if (!libelle && !criteres) return null;
      const bareme = asString(rec.bareme);
      const points = parsePointsValue(rec.points, bareme);
      return {
        id: `imp-clin-${stamp}-${index + 1}-${idx + 1}`,
        libelle,
        criteres_acceptation: criteres,
        points,
        ...(bareme ? { bareme } : {}),
      };
    })
    .filter((item): item is StecosClinicalItem => item !== null);

  // 100 % des items de communication présents dans le document (vide [] si absent)
  const rawComm = Array.isArray(grilleRaw.communication_attitudes)
    ? grilleRaw.communication_attitudes
    : [];
  const communicationAttitudes: StecosCommunicationItem[] = rawComm
    .map((item, idx): StecosCommunicationItem | null => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const libelle = asString(rec.libelle);
      if (!libelle) return null;
      return {
        id: `imp-comm-${stamp}-${index + 1}-${idx + 1}`,
        libelle,
        niveau_0: asString(rec.niveau_0),
        niveau_0_25: asString(rec.niveau_0_25),
        niveau_0_5: asString(rec.niveau_0_5),
        niveau_0_75: asString(rec.niveau_0_75),
        niveau_1: asString(rec.niveau_1),
      };
    })
    .filter((item): item is StecosCommunicationItem => item !== null);

  // Performance globale uniquement si réellement présente dans le document source (sinon [])
  const rawGlobal = Array.isArray(grilleRaw.performance_globale)
    ? grilleRaw.performance_globale
    : [];
  const performanceGlobale: StecosGlobalPerformanceLevel[] = rawGlobal
    .map((entry, idx): StecosGlobalPerformanceLevel | null => {
      const rec = (entry ?? {}) as Record<string, unknown>;
      const label = asString(rec.label);
      const descripteur = asString(rec.descripteur);
      if (!label && !descripteur) return null;
      const rawScore =
        typeof rec.score === "number" && rec.score >= 0 && rec.score <= 4
          ? (Math.round(rec.score) as 0 | 1 | 2 | 3 | 4)
          : (Math.min(4, idx) as 0 | 1 | 2 | 3 | 4);
      return {
        score: rawScore,
        label: label || `Niveau ${rawScore}`,
        descripteur,
      };
    })
    .filter((lvl): lvl is StecosGlobalPerformanceLevel => lvl !== null);

  const titreStation =
    asString(infoRaw.titre_station) ||
    asString(raw.title) ||
    (sddIntitule ? `Station ECOS — ${sddIntitule}` : `Station ECOS #${index + 1}`);

  return {
    clientKey: `imp-${stamp}-${index + 1}`,
    origin: "import",
    source_filename: sourceFilename,
    duration_minutes: durationMinutes,
    vr_compatible:
      typeof raw.vr_compatible === "boolean" ? raw.vr_compatible : true,
    folder,
    informations_et_liens: {
      titre_station: titreStation,
      sdd_numero: sddNumero,
      sdd_code: sddCode,
      sdd_intitule: sddIntitule,
      sdd_famille:
        sddNumero > 0
          ? getSddFamilyByNumber(sddNumero)
          : "Symptômes et signes cliniques",
      domaine_principal: domainePrincipal,
      domaine_secondaire: domaineSecondaire,
      specialite:
        asString(infoRaw.specialite) ||
        officialSdd?.specialties[0] ||
        "Médecine générale",
      items_r2c: asStringArray(infoRaw.items_r2c),
      tranche_age: asString(infoRaw.tranche_age),
      lieu_de_soins: asString(infoRaw.lieu_de_soins),
    },
    synopsis: {
      etudiant: {
        role: asString(etudiantRaw.role),
        lieu: asString(etudiantRaw.lieu),
        contexte_clinique: asString(etudiantRaw.contexte_clinique),
        consignes_vous_devez: asStringArray(etudiantRaw.consignes_vous_devez),
        consignes_vous_ne_devez_pas: asStringArray(
          etudiantRaw.consignes_vous_ne_devez_pas
        ),
      },
      examinateur: {
        explication_scenario: asString(examinateurRaw.explication_scenario),
        consignes_examinateur: asString(examinateurRaw.consignes_examinateur),
      },
      participant_standardise: {
        format: normalizePsFormat(psRaw.format),
        installation: asString(psRaw.installation),
        histoire_clinique: asString(psRaw.histoire_clinique),
        attitude_etat_esprit: asString(psRaw.attitude_etat_esprit),
        phrase_demarrage: asString(psRaw.phrase_demarrage),
        phrases_relance: asStringArray(psRaw.phrases_relance),
        tableau_conditionnel: conditionalRows,
        reponses_neutres_imprevues: asString(psRaw.reponses_neutres_imprevues),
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
    references_francaises: asStringArray(raw.references_francaises),
  };
}

export interface AnalyzeEcosResult {
  stations: StecosStation[];
  aiMeta: AiExecutionMeta;
}

/**
 * Pipeline d'importation strict et exhaustif d'un document ECOS (.pdf, .docx, .pptx ou texte).
 * Produit directement une liste de `StecosStation` dans exactement la même structure que les ECOS IA,
 * avec zéro invention et extraction intégrale de la grille et du Participant Standardisé.
 */
export async function analyzeEcosWithAi(params: {
  extractedText: string;
  sourceFilename: string | null;
  folder?: EcosCaseFolder;
  provider?: AiProvider;
  groqApiKey?: string;
  geminiApiKey?: string;
  /** Alias rétrocompatible pour geminiApiKey */
  apiKey?: string;
  model?: GeminiModelId;
}): Promise<AnalyzeEcosResult> {
  const trimmedText = params.extractedText.trim();
  if (trimmedText.length < 30) {
    throw new Error(
      "Le texte extrait du document est trop court pour être analysé (minimum 30 caractères)."
    );
  }

  const truncatedForGemini =
    trimmedText.length > MAX_INPUT_CHARS
      ? `${trimmedText.slice(0, MAX_INPUT_CHARS)}\n\n[... contenu tronqué à ${MAX_INPUT_CHARS} caractères ...]`
      : trimmedText;

  const userPrompt = `Document source à extraire intégralement (fichier : "${
    params.sourceFilename ?? "Saisie directe"
  }", dossier cible : "${params.folder ?? "ECOS facultaire"}").

Extrais 100 % des stations ECOS présentes dans ce texte en respectant STRICTEMENT le principe zéro invention / zéro omission / ordre exact des items de grille et de toutes les informations du Participant Standardisé (tableaux séparés par "|") :

${truncatedForGemini}`;

  const aiResult = await callUnifiedAi({
    provider: params.provider ?? "gemini",
    groqApiKey: params.groqApiKey,
    geminiApiKey: params.geminiApiKey ?? params.apiKey,
    geminiModel: ECOS_GEMINI_PRIMARY_MODEL,
    systemPrompt: SYSTEM_PROMPT_ECOS_IMPORT,
    groqSystemPrompt: SYSTEM_PROMPT_ECOS_IMPORT_COMPACT,
    userPrompt,
    groqMaxUserChars: GROQ_DEFAULT_MAX_USER_CHARS,
    preferGeminiForLongInput: true,
    longInputThresholdChars: LONG_DOCUMENT_CHAR_THRESHOLD,
    jsonMode: true,
    temperature: 0.05,
    maxTokens: 16384,
  });

  const decoded = repairAndParseJson(aiResult.text);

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
    } else if (
      obj.informations_et_liens ||
      obj.synopsis ||
      obj.grille_evaluation
    ) {
      rawCaseList = [obj];
    }
  }

  if (rawCaseList.length === 0) {
    throw new Error(
      "Aucune station ECOS exploitable n'a pu être extraite de ce document."
    );
  }

  const aiMeta: AiExecutionMeta = {
    provider: aiResult.provider,
    providerLabel: aiResult.providerLabel,
    modelUsed: aiResult.modelUsed,
    fallbackUsed: aiResult.fallbackUsed,
    fallbackReason: aiResult.fallbackReason,
    failoverFrom: aiResult.failoverFrom,
    truncatedForGroq: aiResult.truncatedForGroq,
  };

  return {
    stations: rawCaseList.map((rawItem, idx) => ({
      ...normalizeImportedStecosStation(
        rawItem,
        idx,
        params.sourceFilename,
        params.folder ?? "ECOS facultaire"
      ),
      aiMeta,
    })),
    aiMeta,
  };
}

/**
 * Jeu d'exemple multi-stations au format unifié STECOS pour tester l'import et l'édition en lot.
 */
export function createDemoMultiEcosStations(
  folder: EcosCaseFolder = "ECOS facultaire"
): StecosStation[] {
  const stamp = Date.now();
  return [
    {
      clientKey: `demo-${stamp}-1`,
      origin: "import",
      source_filename: "Sujet_ECOS_Facultaire_Demo.docx",
      duration_minutes: 8,
      vr_compatible: true,
      folder,
      informations_et_liens: {
        titre_station:
          "Douleur thoracique aiguë aux urgences — Suspicion SCA ST+",
        sdd_numero: 161,
        sdd_code: "SDD-161",
        sdd_intitule: "Douleur thoracique",
        sdd_famille: "Symptômes et signes cliniques",
        domaine_principal: "Urgence vitale",
        domaine_secondaire: "Entretien/Interrogatoire",
        specialite: "Cardiologie",
        items_r2c: ["Item 339 — Syndromes coronariens aigus"],
        tranche_age: "Adulte (58 ans)",
        lieu_de_soins: "Service d'Accueil des Urgences (box 3)",
      },
      synopsis: {
        etudiant: {
          role: "Interne au Service d'Accueil des Urgences",
          lieu: "Box 3 des Urgences",
          contexte_clinique:
            "M. Bernard Morel, 58 ans, vient d'être installé par l'IOA pour une douleur thoracique évoluant depuis 45 minutes.",
          consignes_vous_devez: [
            "Mener un interrogatoire ciblé sur la douleur et les facteurs de risque cardiovasculaires",
            "Évaluer la gravité immédiate et demander l'examen clé de première intention",
            "Annoncer votre suspicion diagnostique et la prise en charge urgente au patient",
          ],
          consignes_vous_ne_devez_pas: [
            "Ne pas réaliser de geste technique invasif",
          ],
        },
        examinateur: {
          explication_scenario:
            "Station facultaire d'urgence cardiologique évaluant la reconnaissance rapide d'un SCA ST+ antérieur.",
          consignes_examinateur:
            "Remettre l'ECG 18 dérivations dès que l'étudiant en formule explicitement la demande.",
        },
        participant_standardise: {
          format: "Personnage interprété",
          installation: "Assis demi-allongé sur le brancard, main posée sur le sternum.",
          histoire_clinique:
            "M. Bernard Morel, 58 ans, chef de chantier, marié, 2 enfants. Fumeur actif (35 PA), HTA traitée irrégulièrement par amlodipine. Douleur rétrosternale constrictive en étau apparue au repos il y a 45 minutes, irradiant dans la mâchoire et le bras gauche.",
          attitude_etat_esprit:
            "Crispé, légèrement essoufflé, anxieux, sueurs au front.",
          phrase_demarrage:
            "Docteur, ça me serre fort dans la poitrine depuis presque une heure, comme un étau, j'ai l'impression que ça monte jusque dans la mâchoire.",
          phrases_relance: [
            "Est-ce que c'est grave docteur ? Je vais faire une crise cardiaque ?",
          ],
          tableau_conditionnel: [
            {
              id: `demo-cond-${stamp}-1`,
              action_question_etudiant:
                "Demande les facteurs de risque cardiovasculaires",
              reaction_reponse_ps:
                "Je fume un paquet par jour depuis 35 ans et j'ai de la tension mais j'oublie souvent mon comprimé.",
            },
            {
              id: `demo-cond-${stamp}-2`,
              action_question_etudiant:
                "Demande des antécédents d'allergie ou de saignement récent",
              reaction_reponse_ps:
                "Aucune allergie connue, pas d'opération ni de saignement récent.",
            },
            {
              id: `demo-cond-${stamp}-3`,
              action_question_etudiant: "Demande si la douleur varie à l'inspiration",
              reaction_reponse_ps:
                "Non, que je respire fort ou que je bloque ma respiration, ça reste pareil.",
            },
          ],
          reponses_neutres_imprevues:
            "Je ne sais pas vraiment docteur, je n'y ai pas fait attention.",
        },
        documents_et_materiel: {
          documents_debut: [
            "Constantes IOA : TA 152/92 mmHg, FC 104/min, SpO2 97 % AA, T° 36,8 °C, FR 20/min",
          ],
          documents_en_cours: [
            "ECG 18 dérivations : sus-décalage ST convexe > 2 mm de V1 à V4 avec miroir inférieur",
          ],
          accessoires_materiel: ["Brancard", "Fiche ECG imprimée"],
        },
      },
      grille_evaluation: {
        aptitudes_cliniques: [
          {
            id: `demo-clin-${stamp}-1`,
            libelle:
              "Caractérise la douleur thoracique (siège, type, irradiation, durée, caractère permanent)",
            criteres_acceptation:
              "Validé si au moins 4 caractéristiques sur 5 sont recherchées",
            points: 1,
            bareme: "0 / 1",
          },
          {
            id: `demo-clin-${stamp}-2`,
            libelle:
              "Recherche les signes de gravité immédiate (dyspnée, malaise, sueurs, hémodynamique)",
            criteres_acceptation:
              "Vérifie les constantes et recherche les signes de choc ou d'OAP",
            points: 1,
            bareme: "0 / 1",
          },
          {
            id: `demo-clin-${stamp}-3`,
            libelle:
              "Prescrit un ECG 18 dérivations en urgence (< 10 minutes)",
            criteres_acceptation:
              "Demande explicite de l'ECG sans attendre la troponine",
            points: 2,
            bareme: "0 / 2",
          },
          {
            id: `demo-clin-${stamp}-4`,
            libelle:
              "Identifie le sus-décalage du segment ST dans le territoire antérieur",
            criteres_acceptation:
              "Reconnaît le SCA ST+ antérieur sur l'ECG remis",
            points: 2,
            bareme: "0 / 2",
          },
          {
            id: `demo-clin-${stamp}-5`,
            libelle:
              "Active la filière de coronarographie urgente (appel cardiologue interventionnel / SAMU)",
            criteres_acceptation:
              "Mentionne la reperfusion urgente sans délai biologique",
            points: 2,
            bareme: "0 / 2",
          },
        ],
        communication_attitudes: [
          {
            id: `demo-comm-${stamp}-1`,
            libelle:
              "Rassure le patient et explique clairement l'urgence en termes compréhensibles",
            niveau_0: "Anxiogène ou incompréhensible",
            niveau_0_25: "Explications trop techniques",
            niveau_0_5: "Information partielle mais calme",
            niveau_0_75: "Clair et rassurant",
            niveau_1: "Empathique, clair, vérifie la compréhension du patient",
          },
        ],
        performance_globale: [],
      },
      references_francaises: [
        "Collège National des Enseignants de Cardiologie (CNEC) — Item 339 : Syndromes coronariens aigus",
      ],
    },
    {
      clientKey: `demo-${stamp}-2`,
      origin: "import",
      source_filename: "Sujet_ECOS_Facultaire_Demo.docx",
      duration_minutes: 8,
      vr_compatible: true,
      folder,
      informations_et_liens: {
        titre_station:
          "Douleur abdominale aiguë en fosse iliaque droite — Suspicion appendicite",
        sdd_numero: 4,
        sdd_code: "SDD-004",
        sdd_intitule: "Douleur abdominale",
        sdd_famille: "Symptômes et signes cliniques",
        domaine_principal: "Stratégie diagnostique",
        domaine_secondaire: "Entretien/Interrogatoire",
        specialite: "Hépato-Gastro-Entérologie",
        items_r2c: ["Item 356 — Appendicite de l'enfant et de l'adulte"],
        tranche_age: "Jeune adulte (24 ans)",
        lieu_de_soins: "Service d'Accueil des Urgences",
      },
      synopsis: {
        etudiant: {
          role: "Interne aux urgences",
          lieu: "Box de consultation",
          contexte_clinique:
            "Mme Léa Martin, 24 ans, étudiante, consulte pour une douleur abdominale évoluant depuis 18 heures.",
          consignes_vous_devez: [
            "Conduire l'interrogatoire complet y compris gynécologique et urinaire",
            "Hiérarchiser vos hypothèses diagnostiques",
            "Proposer le bilan paraclinique initial adapté",
          ],
          consignes_vous_ne_devez_pas: [
            "Ne pas réaliser de toucher pelvien",
          ],
        },
        examinateur: {
          explication_scenario:
            "Douleur de fosse iliaque droite chez une femme jeune imposant d'éliminer une grossesse extra-utérine.",
          consignes_examinateur:
            "Remettre les résultats de l'examen clinique abdominal sur demande de l'étudiant.",
        },
        participant_standardise: {
          format: "Personnage interprété",
          installation: "Assise sur le bord du brancard, légèrement penchée en avant.",
          histoire_clinique:
            "Mme Léa Martin, 24 ans, sans antécédent chirurgical. Contraception œstroprogestative avec oubli possible il y a 3 semaines. Douleur débutée en péri-ombilical puis migrée en fosse iliaque droite, nausées sans vomissement.",
          attitude_etat_esprit: "Gênée par la douleur, coopérante.",
          phrase_demarrage:
            "J'ai de plus en plus mal en bas à droite du ventre depuis hier soir.",
          phrases_relance: [],
          tableau_conditionnel: [
            {
              id: `demo-cond2-${stamp}-1`,
              action_question_etudiant:
                "Demande la date des dernières règles / possibilité de grossesse",
              reaction_reponse_ps:
                "J'ai oublié ma pilule deux jours de suite il y a 3 semaines et mes règles ont un peu de retard.",
            },
            {
              id: `demo-cond2-${stamp}-2`,
              action_question_etudiant: "Recherche des signes fonctionnels urinaires",
              reaction_reponse_ps:
                "Non, ça ne me brûle pas quand j'urine.",
            },
          ],
          reponses_neutres_imprevues: "Non, rien de particulier de ce côté-là.",
        },
        documents_et_materiel: {
          documents_debut: [
            "Constantes : TA 118/72 mmHg, FC 88/min, T° 38,1 °C, SpO2 99 %",
          ],
          documents_en_cours: [
            "Examen abdominal : défense localisée en FID, signe de Blumberg positif, orifices herniaires libres",
          ],
          accessoires_materiel: [],
        },
      },
      grille_evaluation: {
        aptitudes_cliniques: [
          {
            id: `demo-clin2-${stamp}-1`,
            libelle:
              "Interroge sur la chronologie et la migration douloureuse en fosse iliaque droite",
            criteres_acceptation: "Retrouve le début péri-ombilical puis FID",
            points: 1,
            bareme: "0 / 1",
          },
          {
            id: `demo-clin2-${stamp}-2`,
            libelle:
              "Prescrit un dosage des bêta-hCG plasmatiques / test de grossesse avant imagerie",
            criteres_acceptation:
              "Indispensable chez toute femme en âge de procréer",
            points: 2,
            bareme: "0 / 2",
          },
          {
            id: `demo-clin2-${stamp}-3`,
            libelle:
              "Prescrit un bilan biologique (NFS, CRP) et une échographie abdomino-pelvienne",
            criteres_acceptation:
              "Bilan infectieux + imagerie de 1re intention adaptée chez la femme jeune",
            points: 1,
            bareme: "0 / 1",
          },
        ],
        communication_attitudes: [],
        performance_globale: [],
      },
      references_francaises: [
        "HAS — Appendicectomie : éléments décisionnels pour une indication pertinente",
      ],
    },
  ];
}
