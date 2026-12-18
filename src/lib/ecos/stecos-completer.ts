import {
  ECOS_COMPETENCES,
  getSddFamilyByNumber,
  normalizeEcosCompetence,
  type EcosCompetence,
} from "@/types/database";
import { OFFICIAL_R2C_SDD_CATALOG } from "@/lib/vr-production/sdd-data-356";
import { formatSddCode } from "@/lib/vr-production/constants";
import { GEMINI_MODEL } from "@/lib/gemini/config";
import {
  callUnifiedAi,
  GROQ_DEFAULT_MAX_USER_CHARS,
  type AiExecutionMeta,
  type AiProvider,
} from "@/lib/ai/provider";
import { repairAndParseJson } from "@/lib/ecos/gemini-analyzer";
import type {
  StecosCommunicationItem,
  StecosConditionalRow,
  StecosGlobalPerformanceLevel,
  StecosStation,
} from "@/lib/ecos/stecos-generator";

export type CompletionSectionId =
  | "communication"
  | "performance_globale"
  | "consignes"
  | "participant_standardise"
  | "metadonnees";

export interface MissingSectionReport {
  id: CompletionSectionId;
  label: string;
  shortLabel: string;
  targetTab: "informations" | "synopsis" | "grille";
  missingDetails: string[];
}

export interface ProposedConsignesPatch {
  etudiant_role?: string;
  etudiant_lieu?: string;
  etudiant_contexte_clinique?: string;
  etudiant_consignes_vous_devez?: string[];
  etudiant_consignes_vous_ne_devez_pas?: string[];
  examinateur_explication_scenario?: string;
  examinateur_consignes_examinateur?: string;
}

export interface ProposedPsPatch {
  installation?: string;
  attitude_etat_esprit?: string;
  phrase_demarrage?: string;
  phrases_relance?: string[];
  tableau_conditionnel?: StecosConditionalRow[];
  reponses_neutres_imprevues?: string;
}

export interface ProposedMetadataPatch {
  sdd_numero?: number;
  sdd_code?: string;
  sdd_intitule?: string;
  domaine_principal?: EcosCompetence;
  domaine_secondaire?: EcosCompetence | null;
  items_r2c?: string[];
  tranche_age?: string;
  lieu_de_soins?: string;
  references_francaises?: string[];
}

export interface EcosCompletionProposal {
  requestedSections: CompletionSectionId[];
  communication_attitudes?: StecosCommunicationItem[];
  performance_globale?: StecosGlobalPerformanceLevel[];
  consignes?: ProposedConsignesPatch;
  participant_standardise?: ProposedPsPatch;
  metadonnees?: ProposedMetadataPatch;
  aiMeta: AiExecutionMeta;
}

/**
 * Référentiel des 14 aptitudes officielles de communication et attitudes (UNESS / Vadémécum ECOS).
 */
export const UNESS_COMMUNICATION_APTITUDES = [
  "Aptitude à écouter",
  "Aptitude à questionner",
  "Aptitude à fournir les renseignements au patient",
  "Aptitude à structurer l'entrevue",
  "Communication non verbale",
  "Aptitude à communiquer avec les pairs (communication interprofessionnelle)",
  "Aptitude à faire une synthèse structurée",
  "Aptitude à mener un examen clinique",
  "Aptitude à planifier les soins",
  "Aptitude à proposer une prise en charge",
  "Aptitude à réaliser un geste technique / une procédure",
  "Aptitude à exposer oralement",
  "Aptitude à mener une démarche d'éducation / prévention",
  "Aptitude à annoncer une information sensible / mauvaise nouvelle",
] as const;

const GLOBAL_LEVEL_DEFAULTS: Array<{ score: 0 | 1 | 2 | 3 | 4; label: string }> = [
  { score: 0, label: "Insuffisante" },
  { score: 1, label: "Limite" },
  { score: 2, label: "Satisfaisante" },
  { score: 3, label: "Très satisfaisante" },
  { score: 4, label: "Remarquable" },
];

const COMM_LEVEL_KEYS = [
  "niveau_0",
  "niveau_0_25",
  "niveau_0_5",
  "niveau_0_75",
  "niveau_1",
] as const;

const GENERIC_COMM_LABELS = new Set([
  "communication",
  "attitude",
  "attitudes",
  "communication et attitudes",
  "communication / attitudes",
  "aptitude",
  "aptitude de communication",
  "aptitudes de communication",
  "critere de communication",
  "critere communication",
  "savoir-etre",
  "savoir etre",
  "non renseigne",
  "non precise",
  "a completer",
  "a definir",
  "aucun",
  "n/a",
  "na",
]);

function normalizeForCompare(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ");
}

/**
 * Détecte un intitulé d'aptitude de communication vide ou trop générique.
 */
export function isGenericOrEmptyCommLabel(label?: string | null): boolean {
  const norm = normalizeForCompare(label ?? "");
  if (!norm || norm.length < 4) return true;
  if (/^[-–—_.•*?/]+$/.test(norm)) return true;
  return GENERIC_COMM_LABELS.has(norm);
}

/**
 * Vérifie si un descripteur de niveau (0, 0.25, 0.5, 0.75, 1) est réellement renseigné.
 */
export function isFilledCommDescriptor(value?: string | null): boolean {
  const norm = normalizeForCompare(value ?? "");
  if (!norm || norm.length < 3) return false;
  if (/^[-–—_.•*?/]+$/.test(norm)) return false;
  if (
    norm === "n/a" ||
    norm === "na" ||
    norm === "non renseigne" ||
    norm === "non precise" ||
    norm === "a completer"
  ) {
    return false;
  }
  return true;
}

/**
 * Compte le nombre de niveaux comportementaux (sur 5) réellement renseignés pour une aptitude.
 */
export function countFilledCommLevels(item: StecosCommunicationItem): number {
  return COMM_LEVEL_KEYS.reduce(
    (count, key) => count + (isFilledCommDescriptor(item[key]) ? 1 : 0),
    0
  );
}

/**
 * Détecte automatiquement toutes les sections vides ou incomplètes d'une station ECOS
 * par rapport au schéma complet STECOS.
 */
export function detectMissingEcosSections(
  station: StecosStation
): MissingSectionReport[] {
  const reports: MissingSectionReport[] = [];
  const { informations_et_liens: info, synopsis, grille_evaluation: grille } =
    station;

  // 1. Communication et attitudes (détection stricte sur présence, titres et 5 niveaux)
  const commItems = Array.isArray(grille?.communication_attitudes)
    ? grille.communication_attitudes
    : [];
  const commIssues: string[] = [];

  const validTitledItems = commItems.filter(
    (item) => !isGenericOrEmptyCommLabel(item?.libelle)
  );
  const genericOrEmptyCount = commItems.length - validTitledItems.length;
  const incompleteLevelsCount = commItems.filter(
    (item) => countFilledCommLevels(item) < 5
  ).length;

  if (commItems.length === 0) {
    commIssues.push("Aucune échelle présente (2 à 5 recommandées)");
  } else if (validTitledItems.length < 2) {
    commIssues.push(
      `Moins de 2 aptitudes valides (${validTitledItems.length}/2 minimum)`
    );
  }

  if (genericOrEmptyCount > 0) {
    commIssues.push(
      `${genericOrEmptyCount} élément${
        genericOrEmptyCount > 1 ? "s" : ""
      } au titre vide ou générique`
    );
  }

  if (incompleteLevelsCount > 0) {
    commIssues.push(
      `5 niveaux (0 à 1) incomplets sur ${incompleteLevelsCount} aptitude${
        incompleteLevelsCount > 1 ? "s" : ""
      }`
    );
  }

  if (commIssues.length > 0) {
    reports.push({
      id: "communication",
      label: "Communication et attitudes",
      shortLabel: "Communication",
      targetTab: "grille",
      missingDetails: commIssues,
    });
  }

  // 2. Performance globale (manquante ou descripteurs vides)
  const validGlobalLevels = grille.performance_globale.filter(
    (lvl) => lvl.descripteur.trim().length > 0
  ).length;
  if (grille.performance_globale.length < 5 || validGlobalLevels < 5) {
    reports.push({
      id: "performance_globale",
      label: "Performance globale",
      shortLabel: "Perf. globale",
      targetTab: "grille",
      missingDetails: [
        grille.performance_globale.length === 0
          ? "Échelle 0 à 4 absente"
          : `Descripteurs incomplets (${validGlobalLevels}/5)`,
      ],
    });
  }

  // 3. Consignes étudiant ou consignes examinateur incomplètes
  const consignesMissing: string[] = [];
  if (!synopsis.etudiant.role.trim()) consignesMissing.push("Rôle étudiant");
  if (!synopsis.etudiant.lieu.trim()) consignesMissing.push("Lieu étudiant");
  if (!synopsis.etudiant.contexte_clinique.trim())
    consignesMissing.push("Contexte clinique");
  if (synopsis.etudiant.consignes_vous_devez.length === 0)
    consignesMissing.push("Consignes « Vous devez »");
  if (synopsis.etudiant.consignes_vous_ne_devez_pas.length === 0)
    consignesMissing.push("Consignes « Vous ne devez pas »");
  if (!synopsis.examinateur.explication_scenario.trim())
    consignesMissing.push("Explication scénario examinateur");
  if (!synopsis.examinateur.consignes_examinateur.trim())
    consignesMissing.push("Consignes examinateur");

  if (consignesMissing.length > 0) {
    reports.push({
      id: "consignes",
      label: "Consignes étudiant / examinateur",
      shortLabel: "Consignes",
      targetTab: "synopsis",
      missingDetails: consignesMissing,
    });
  }

  // 4. Participant Standardisé (PS) incomplet
  const ps = synopsis.participant_standardise;
  const psMissing: string[] = [];
  if (!ps.attitude_etat_esprit.trim())
    psMissing.push("État d'esprit / attitude");
  if (!ps.phrase_demarrage.trim()) psMissing.push("Phrase de démarrage");
  if (ps.tableau_conditionnel.length === 0)
    psMissing.push("Tableau conditionnel (Action → Réponse PS)");
  if (!ps.installation.trim()) psMissing.push("Installation PS");
  if (!ps.reponses_neutres_imprevues.trim())
    psMissing.push("Réponses neutres imprévues");

  if (psMissing.length > 0) {
    reports.push({
      id: "participant_standardise",
      label: "Participant Standardisé (PS)",
      shortLabel: "PS",
      targetTab: "synopsis",
      missingDetails: psMissing,
    });
  }

  // 5. Métadonnées & Références manquantes
  const metaMissing: string[] = [];
  if (!info.sdd_numero || info.sdd_numero <= 0) metaMissing.push("SDD R2C");
  if (!info.domaine_principal) metaMissing.push("Domaine principal");
  if (info.items_r2c.length === 0) metaMissing.push("Items R2C");
  if (!info.tranche_age.trim()) metaMissing.push("Tranche d'âge");
  if (!info.lieu_de_soins.trim()) metaMissing.push("Lieu de soins");
  if ((station.references_francaises ?? []).length === 0)
    metaMissing.push("Références françaises");

  if (metaMissing.length > 0) {
    reports.push({
      id: "metadonnees",
      label: "Métadonnées & Références",
      shortLabel: "Métadonnées",
      targetTab: "informations",
      missingDetails: metaMissing,
    });
  }

  return reports;
}

/**
 * Prompt système dédié UNIQUEMENT à la complétion optionnelle des rubriques manquantes
 * (totalement séparé du prompt d'import initial et du prompt du générateur complet).
 */
const SYSTEM_PROMPT_ECOS_COMPLETION = `Tu es un expert en pédagogie médicale française (R2C / Vadémécum ECOS / UNESS).
On te fournit une station ECOS DÉJÀ EXTRAITE d'un document source ainsi qu'une liste précise de sections MANQUANTES ou INCOMPLÈTES à compléter.

RÈGLES IMPÉRATIVES :
1. NE MODIFIE ET NE RÉÉCRIS JAMAIS le contenu déjà présent dans la station source. Tu proposes UNIQUEMENT des compléments pour les champs vides des sections demandées.
2. COHÉRENCE CLINIQUE STRICTE : toutes tes propositions doivent être 100 % cohérentes avec le scénario, la spécialité, la SDD et les items cliniques déjà extraits, sans inventer de données médicales contradictoires, et strictement conformes aux recommandations françaises en vigueur (R2C / fiches LiSA / HAS / Collèges nationaux).
3. SECTION "communication" (si demandée) :
   - Conserve les aptitudes déjà présentes dans la station :
     * Si une aptitude existante a un ou plusieurs niveaux vides parmi 0 / 0,25 / 0,5 / 0,75 / 1, renvoie cette aptitude avec le MÊME libelle exact et remplis uniquement ses niveaux vides avec des descripteurs comportementaux observables adaptés au cas.
   - Ajoute autant d'aptitudes complémentaires pertinentes pour le domaine et le scénario afin d'atteindre 2 à 5 échelles complètes au total, sélectionnées STRICTEMENT parmi les 14 aptitudes officielles du référentiel UNESS / Vadémécum ECOS :
${UNESS_COMMUNICATION_APTITUDES.map((a) => `     * "${a}"`).join("\n")}
   - Chaque aptitude renvoyée DOIT avoir ses 5 niveaux standards (0 / 0,25 / 0,5 / 0,75 / 1 point) intégralement renseignés avec des descripteurs comportementaux observables précis adaptés au cas clinique.
4. SECTION "performance_globale" (si demandée) :
   - Propose exactement les 5 niveaux de l'échelle de performance globale (hors calcul de note) :
     0 = "Insuffisante", 1 = "Limite", 2 = "Satisfaisante", 3 = "Très satisfaisante", 4 = "Remarquable",
     avec un descripteur synthétique précis adapté au domaine principal et au cas clinique.
5. SECTION "consignes" (si demandée) :
   - Déduis uniquement les champs manquants parmi : rôle, lieu, contexte clinique, consignes « Vous devez… », consignes « Vous ne devez pas… », explication du scénario et consignes examinateur.
6. SECTION "participant_standardise" (si demandée) :
   - Déduis uniquement les champs PS manquants (installation, attitude/état d'esprit, phrase de démarrage, phrases de relance, tableau conditionnel Action/Question étudiant → Réponse PS sans aucun point, réponses neutres aux questions imprévues) en cohérence stricte avec l'histoire clinique et la grille déjà extraites.
7. SECTION "metadonnees" (si demandée) :
   - Propose uniquement les métadonnées manquantes : numéro SDD R2C officiel (1 à 356), domaine principal / secondaire (parmi les 11 domaines R2C officiels), items R2C liés, tranche d'âge, lieu de soins et principales références françaises (HAS, Collèges, fiches LiSA).
   - Domaines R2C autorisés :
${ECOS_COMPETENCES.map((c) => `     * "${c}"`).join("\n")}

FORMAT DE SORTIE JSON STRICT (renvoie UNIQUEMENT un objet JSON valide sans texte autour, contenant UNIQUEMENT les clés correspondant aux sections demandées) :
{
  "communication_attitudes": [
    {
      "libelle": "Nom exact parmi les 14 aptitudes UNESS",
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
  ],
  "consignes": {
    "etudiant_role": "...",
    "etudiant_lieu": "...",
    "etudiant_contexte_clinique": "...",
    "etudiant_consignes_vous_devez": ["..."],
    "etudiant_consignes_vous_ne_devez_pas": ["..."],
    "examinateur_explication_scenario": "...",
    "examinateur_consignes_examinateur": "..."
  },
  "participant_standardise": {
    "installation": "...",
    "attitude_etat_esprit": "...",
    "phrase_demarrage": "...",
    "phrases_relance": ["..."],
    "tableau_conditionnel": [
      {
        "action_question_etudiant": "...",
        "reaction_reponse_ps": "..."
      }
    ],
    "reponses_neutres_imprevues": "..."
  },
  "metadonnees": {
    "sdd_numero": 161,
    "domaine_principal": "Urgence vitale",
    "domaine_secondaire": null,
    "items_r2c": ["Item 339 — Syndromes coronariens aigus"],
    "tranche_age": "Adulte (58 ans)",
    "lieu_de_soins": "Service d'Accueil des Urgences",
    "references_francaises": ["CNEC — Item 339", "HAS — ..."]
  }
}`;

function asTrimmedString(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function asStringList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
}

/**
 * Construit un résumé JSON propre de ce qui est DÉJÀ extrait dans la station
 * (sans données superflues) pour le transmettre à l'IA lors de la complétion.
 */
function buildStationContextPayload(
  station: StecosStation,
  targetSections: CompletionSectionId[],
  missingReports: MissingSectionReport[]
): string {
  const requestedReports = missingReports.filter((r) =>
    targetSections.includes(r.id)
  );

  const compactStation = {
    informations_et_liens: station.informations_et_liens,
    synopsis: station.synopsis,
    grille_evaluation: {
      aptitudes_cliniques: station.grille_evaluation.aptitudes_cliniques.map(
        (item, idx) => ({
          numero: idx + 1,
          libelle: item.libelle,
          criteres_acceptation: item.criteres_acceptation,
          points: item.points ?? 1,
        })
      ),
      communication_attitudes_existantes:
        station.grille_evaluation.communication_attitudes.map((c) => ({
          libelle: c.libelle,
          niveau_0: c.niveau_0,
          niveau_0_25: c.niveau_0_25,
          niveau_0_5: c.niveau_0_5,
          niveau_0_75: c.niveau_0_75,
          niveau_1: c.niveau_1,
          niveaux_remplis: countFilledCommLevels(c),
        })),
      performance_globale_existante:
        station.grille_evaluation.performance_globale.length,
    },
    references_francaises_existantes: station.references_francaises ?? [],
  };

  const sectionDescriptions = targetSections.map((secId) => {
    const rep = requestedReports.find((r) => r.id === secId);
    if (rep) {
      return `- ${rep.id} (${rep.label}) : ${rep.missingDetails.join(", ")}`;
    }
    return `- ${secId} : enrichir / compléter avec des éléments supplémentaires pertinents sans modifier l'existant`;
  });

  return [
    "SECTIONS À COMPLÉTER / ENRICHIR UNIQUEMENT :",
    ...sectionDescriptions,
    "",
    "CONTENU DÉJÀ EXTRAIT DE LA STATION ECOS (NE PAS MODIFIER) :",
    JSON.stringify(compactStation, null, 2),
  ].join("\n");
}

/**
 * Appelle le service IA unifié (Gemini prioritaire / Groq secours) pour proposer
 * un remplissage déduit UNIQUEMENT des sections vides ou ciblées.
 */
export async function completeMissingEcosSections(params: {
  station: StecosStation;
  sections?: CompletionSectionId[];
  /** Autorise l'enrichissement manuel d'une section ciblée même si elle n'est pas vide */
  allowEnrich?: boolean;
  provider?: AiProvider;
  groqApiKey?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}): Promise<EcosCompletionProposal> {
  const detected = detectMissingEcosSections(params.station);
  const targetSections =
    params.sections && params.sections.length > 0
      ? params.allowEnrich
        ? params.sections
        : params.sections.filter((s) => detected.some((d) => d.id === s))
      : detected.map((d) => d.id);

  if (targetSections.length === 0) {
    throw new Error("Aucune rubrique manquante à compléter sur cette fiche.");
  }

  const userPrompt = buildStationContextPayload(
    params.station,
    targetSections,
    detected
  );

  const aiResult = await callUnifiedAi({
    provider: params.provider ?? "gemini",
    groqApiKey: params.groqApiKey,
    geminiApiKey: params.geminiApiKey,
    geminiModel: params.geminiModel ?? GEMINI_MODEL,
    systemPrompt: SYSTEM_PROMPT_ECOS_COMPLETION,
    userPrompt,
    groqMaxUserChars: GROQ_DEFAULT_MAX_USER_CHARS,
    jsonMode: true,
    temperature: 0.25,
    maxTokens: 8192,
  });

  const decoded = repairAndParseJson(aiResult.text);
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
    throw new Error(
      "Réponse JSON inattendue lors de la complétion IA. Veuillez réessayer."
    );
  }

  const parsed = decoded as Record<string, unknown>;
  const stamp = Date.now();
  const proposal: EcosCompletionProposal = {
    requestedSections: targetSections,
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

  // 1. Communication et attitudes (complète les niveaux vides des aptitudes existantes + propose de nouvelles aptitudes UNESS)
  if (targetSections.includes("communication")) {
    const existingByNorm = new Map(
      params.station.grille_evaluation.communication_attitudes.map((c) => [
        normalizeForCompare(c.libelle),
        c,
      ])
    );
    const seenReturned = new Set<string>();
    const rawComm = Array.isArray(parsed.communication_attitudes)
      ? parsed.communication_attitudes
      : [];

    const commItems: StecosCommunicationItem[] = rawComm
      .map((entry, idx): StecosCommunicationItem | null => {
        const rec = (entry ?? {}) as Record<string, unknown>;
        const libelle = asTrimmedString(rec.libelle);
        if (isGenericOrEmptyCommLabel(libelle)) return null;
        const normKey = normalizeForCompare(libelle);
        if (seenReturned.has(normKey)) return null;

        const existingMatch = existingByNorm.get(normKey);
        // Si cette aptitude existe déjà et a déjà ses 5 niveaux complets, inutile de la reproposer
        if (existingMatch && countFilledCommLevels(existingMatch) >= 5) {
          return null;
        }

        seenReturned.add(normKey);
        return {
          id: existingMatch?.id || `sug-comm-${stamp}-${idx + 1}`,
          libelle: existingMatch?.libelle || libelle,
          niveau_0:
            (existingMatch && isFilledCommDescriptor(existingMatch.niveau_0)
              ? existingMatch.niveau_0
              : asTrimmedString(rec.niveau_0)) || "Non observé / inadapté",
          niveau_0_25:
            (existingMatch && isFilledCommDescriptor(existingMatch.niveau_0_25)
              ? existingMatch.niveau_0_25
              : asTrimmedString(rec.niveau_0_25)) ||
            "Insuffisant / très partiel",
          niveau_0_5:
            (existingMatch && isFilledCommDescriptor(existingMatch.niveau_0_5)
              ? existingMatch.niveau_0_5
              : asTrimmedString(rec.niveau_0_5)) || "Partiellement adapté",
          niveau_0_75:
            (existingMatch && isFilledCommDescriptor(existingMatch.niveau_0_75)
              ? existingMatch.niveau_0_75
              : asTrimmedString(rec.niveau_0_75)) || "Globalement adapté",
          niveau_1:
            (existingMatch && isFilledCommDescriptor(existingMatch.niveau_1)
              ? existingMatch.niveau_1
              : asTrimmedString(rec.niveau_1)) || "Parfaitement maîtrisé",
        };
      })
      .filter((item): item is StecosCommunicationItem => item !== null)
      .slice(0, 5);

    if (commItems.length > 0) {
      proposal.communication_attitudes = commItems;
    }
  }

  // 2. Performance globale (5 niveaux 0..4)
  if (targetSections.includes("performance_globale")) {
    const rawPerf = Array.isArray(parsed.performance_globale)
      ? parsed.performance_globale
      : [];
    const byScore = new Map<number, { label?: string; descripteur?: string }>();
    rawPerf.forEach((entry, idx) => {
      const rec = (entry ?? {}) as Record<string, unknown>;
      const score =
        typeof rec.score === "number" && rec.score >= 0 && rec.score <= 4
          ? Math.round(rec.score)
          : idx;
      if (score >= 0 && score <= 4) {
        byScore.set(score, {
          label: asTrimmedString(rec.label),
          descripteur: asTrimmedString(rec.descripteur),
        });
      }
    });

    const levels: StecosGlobalPerformanceLevel[] = GLOBAL_LEVEL_DEFAULTS.map(
      (def) => {
        const found = byScore.get(def.score);
        return {
          score: def.score,
          label: found?.label || def.label,
          descripteur: found?.descripteur || "",
        };
      }
    );

    if (levels.some((l) => l.descripteur.length > 0)) {
      proposal.performance_globale = levels;
    }
  }

  // 3. Consignes étudiant / examinateur (UNIQUEMENT les champs vides)
  if (targetSections.includes("consignes") && parsed.consignes) {
    const rawC = parsed.consignes as Record<string, unknown>;
    const etu = params.station.synopsis.etudiant;
    const exam = params.station.synopsis.examinateur;
    const patch: ProposedConsignesPatch = {};

    if (!etu.role.trim() && asTrimmedString(rawC.etudiant_role)) {
      patch.etudiant_role = asTrimmedString(rawC.etudiant_role);
    }
    if (!etu.lieu.trim() && asTrimmedString(rawC.etudiant_lieu)) {
      patch.etudiant_lieu = asTrimmedString(rawC.etudiant_lieu);
    }
    if (
      !etu.contexte_clinique.trim() &&
      asTrimmedString(rawC.etudiant_contexte_clinique)
    ) {
      patch.etudiant_contexte_clinique = asTrimmedString(
        rawC.etudiant_contexte_clinique
      );
    }
    if (
      etu.consignes_vous_devez.length === 0 &&
      asStringList(rawC.etudiant_consignes_vous_devez).length > 0
    ) {
      patch.etudiant_consignes_vous_devez = asStringList(
        rawC.etudiant_consignes_vous_devez
      );
    }
    if (
      etu.consignes_vous_ne_devez_pas.length === 0 &&
      asStringList(rawC.etudiant_consignes_vous_ne_devez_pas).length > 0
    ) {
      patch.etudiant_consignes_vous_ne_devez_pas = asStringList(
        rawC.etudiant_consignes_vous_ne_devez_pas
      );
    }
    if (
      !exam.explication_scenario.trim() &&
      asTrimmedString(rawC.examinateur_explication_scenario)
    ) {
      patch.examinateur_explication_scenario = asTrimmedString(
        rawC.examinateur_explication_scenario
      );
    }
    if (
      !exam.consignes_examinateur.trim() &&
      asTrimmedString(rawC.examinateur_consignes_examinateur)
    ) {
      patch.examinateur_consignes_examinateur = asTrimmedString(
        rawC.examinateur_consignes_examinateur
      );
    }

    if (Object.keys(patch).length > 0) {
      proposal.consignes = patch;
    }
  }

  // 4. Participant Standardisé (UNIQUEMENT les champs vides)
  if (
    targetSections.includes("participant_standardise") &&
    parsed.participant_standardise
  ) {
    const rawPs = parsed.participant_standardise as Record<string, unknown>;
    const ps = params.station.synopsis.participant_standardise;
    const patch: ProposedPsPatch = {};

    if (!ps.installation.trim() && asTrimmedString(rawPs.installation)) {
      patch.installation = asTrimmedString(rawPs.installation);
    }
    if (
      !ps.attitude_etat_esprit.trim() &&
      asTrimmedString(rawPs.attitude_etat_esprit)
    ) {
      patch.attitude_etat_esprit = asTrimmedString(rawPs.attitude_etat_esprit);
    }
    if (
      !ps.phrase_demarrage.trim() &&
      asTrimmedString(rawPs.phrase_demarrage)
    ) {
      patch.phrase_demarrage = asTrimmedString(rawPs.phrase_demarrage);
    }
    if (
      ps.phrases_relance.length === 0 &&
      asStringList(rawPs.phrases_relance).length > 0
    ) {
      patch.phrases_relance = asStringList(rawPs.phrases_relance);
    }
    if (
      ps.tableau_conditionnel.length === 0 &&
      Array.isArray(rawPs.tableau_conditionnel)
    ) {
      const rows = rawPs.tableau_conditionnel
        .map((row, idx): StecosConditionalRow | null => {
          const r = (row ?? {}) as Record<string, unknown>;
          const q = asTrimmedString(r.action_question_etudiant);
          const a = asTrimmedString(r.reaction_reponse_ps);
          if (!q && !a) return null;
          return {
            id: `sug-cond-${stamp}-${idx + 1}`,
            action_question_etudiant: q,
            reaction_reponse_ps: a,
          };
        })
        .filter((r): r is StecosConditionalRow => r !== null);
      if (rows.length > 0) patch.tableau_conditionnel = rows;
    }
    if (
      !ps.reponses_neutres_imprevues.trim() &&
      asTrimmedString(rawPs.reponses_neutres_imprevues)
    ) {
      patch.reponses_neutres_imprevues = asTrimmedString(
        rawPs.reponses_neutres_imprevues
      );
    }

    if (Object.keys(patch).length > 0) {
      proposal.participant_standardise = patch;
    }
  }

  // 5. Métadonnées & Références (UNIQUEMENT les champs vides)
  if (targetSections.includes("metadonnees") && parsed.metadonnees) {
    const rawM = parsed.metadonnees as Record<string, unknown>;
    const info = params.station.informations_et_liens;
    const patch: ProposedMetadataPatch = {};

    if (!info.sdd_numero || info.sdd_numero <= 0) {
      let sddNum = 0;
      if (
        typeof rawM.sdd_numero === "number" &&
        rawM.sdd_numero >= 1 &&
        rawM.sdd_numero <= 356
      ) {
        sddNum = Math.round(rawM.sdd_numero);
      } else if (typeof rawM.sdd_numero === "string") {
        const n = Number.parseInt(rawM.sdd_numero.replace(/\D/g, ""), 10);
        if (Number.isFinite(n) && n >= 1 && n <= 356) sddNum = n;
      }
      if (sddNum > 0) {
        const official = OFFICIAL_R2C_SDD_CATALOG.find(
          (e) => e.sdd_number === sddNum
        );
        patch.sdd_numero = sddNum;
        patch.sdd_code = formatSddCode(sddNum);
        patch.sdd_intitule = official?.title ?? "";
      }
    }

    if (!info.domaine_secondaire && asTrimmedString(rawM.domaine_secondaire)) {
      const sec = normalizeEcosCompetence(
        asTrimmedString(rawM.domaine_secondaire)
      );
      if (sec !== info.domaine_principal) {
        patch.domaine_secondaire = sec;
      }
    }

    if (info.items_r2c.length === 0 && asStringList(rawM.items_r2c).length > 0) {
      patch.items_r2c = asStringList(rawM.items_r2c);
    }
    if (!info.tranche_age.trim() && asTrimmedString(rawM.tranche_age)) {
      patch.tranche_age = asTrimmedString(rawM.tranche_age);
    }
    if (!info.lieu_de_soins.trim() && asTrimmedString(rawM.lieu_de_soins)) {
      patch.lieu_de_soins = asTrimmedString(rawM.lieu_de_soins);
    }
    if (
      (params.station.references_francaises ?? []).length === 0 &&
      asStringList(rawM.references_francaises).length > 0
    ) {
      patch.references_francaises = asStringList(rawM.references_francaises);
    }

    if (Object.keys(patch).length > 0) {
      proposal.metadonnees = patch;
    }
  }

  return proposal;
}

/**
 * Fusionne STRICTEMENT une section proposée dans la station en ne remplissant
 * QUE les champs vides (zéro écrasement de ce qui provient du fichier source).
 */
export function applyCompletionSectionToStation(
  station: StecosStation,
  sectionId: CompletionSectionId,
  proposal: EcosCompletionProposal
): StecosStation {
  if (sectionId === "communication" && proposal.communication_attitudes) {
    const proposalByNorm = new Map<string, StecosCommunicationItem>();
    proposal.communication_attitudes.forEach((item) => {
      proposalByNorm.set(normalizeForCompare(item.libelle), item);
    });

    const consumedKeys = new Set<string>();

    // 1. Conserve toutes les aptitudes existantes en ne complétant QUE leurs niveaux vides
    const updatedExisting =
      station.grille_evaluation.communication_attitudes.map((existing) => {
        const normKey = normalizeForCompare(existing.libelle);
        const match = proposalByNorm.get(normKey);
        if (!match) return existing;
        consumedKeys.add(normKey);
        return {
          ...existing,
          niveau_0: isFilledCommDescriptor(existing.niveau_0)
            ? existing.niveau_0
            : match.niveau_0,
          niveau_0_25: isFilledCommDescriptor(existing.niveau_0_25)
            ? existing.niveau_0_25
            : match.niveau_0_25,
          niveau_0_5: isFilledCommDescriptor(existing.niveau_0_5)
            ? existing.niveau_0_5
            : match.niveau_0_5,
          niveau_0_75: isFilledCommDescriptor(existing.niveau_0_75)
            ? existing.niveau_0_75
            : match.niveau_0_75,
          niveau_1: isFilledCommDescriptor(existing.niveau_1)
            ? existing.niveau_1
            : match.niveau_1,
        };
      });

    // 2. Ajoute les nouvelles aptitudes UNESS manquantes (sans dépasser 5 échelles au total)
    const remainingSlots = Math.max(0, 5 - updatedExisting.length);
    const toAppend = proposal.communication_attitudes
      .filter((item) => {
        const normKey = normalizeForCompare(item.libelle);
        return (
          !isGenericOrEmptyCommLabel(item.libelle) &&
          !consumedKeys.has(normKey) &&
          !updatedExisting.some(
            (e) => normalizeForCompare(e.libelle) === normKey
          )
        );
      })
      .slice(0, remainingSlots);

    return {
      ...station,
      grille_evaluation: {
        ...station.grille_evaluation,
        communication_attitudes: [...updatedExisting, ...toAppend],
      },
    };
  }

  if (sectionId === "performance_globale" && proposal.performance_globale) {
    const existingByScore = new Map(
      station.grille_evaluation.performance_globale.map((l) => [l.score, l])
    );
    const merged: StecosGlobalPerformanceLevel[] =
      proposal.performance_globale.map((propLvl) => {
        const existing = existingByScore.get(propLvl.score);
        if (existing && existing.descripteur.trim()) {
          return existing;
        }
        return propLvl;
      });
    return {
      ...station,
      grille_evaluation: {
        ...station.grille_evaluation,
        performance_globale: merged,
      },
    };
  }

  if (sectionId === "consignes" && proposal.consignes) {
    const p = proposal.consignes;
    const etu = station.synopsis.etudiant;
    const exam = station.synopsis.examinateur;
    return {
      ...station,
      synopsis: {
        ...station.synopsis,
        etudiant: {
          ...etu,
          role: etu.role.trim() ? etu.role : p.etudiant_role ?? "",
          lieu: etu.lieu.trim() ? etu.lieu : p.etudiant_lieu ?? "",
          contexte_clinique: etu.contexte_clinique.trim()
            ? etu.contexte_clinique
            : p.etudiant_contexte_clinique ?? "",
          consignes_vous_devez:
            etu.consignes_vous_devez.length > 0
              ? etu.consignes_vous_devez
              : p.etudiant_consignes_vous_devez ?? [],
          consignes_vous_ne_devez_pas:
            etu.consignes_vous_ne_devez_pas.length > 0
              ? etu.consignes_vous_ne_devez_pas
              : p.etudiant_consignes_vous_ne_devez_pas ?? [],
        },
        examinateur: {
          ...exam,
          explication_scenario: exam.explication_scenario.trim()
            ? exam.explication_scenario
            : p.examinateur_explication_scenario ?? "",
          consignes_examinateur: exam.consignes_examinateur.trim()
            ? exam.consignes_examinateur
            : p.examinateur_consignes_examinateur ?? "",
        },
      },
    };
  }

  if (sectionId === "participant_standardise" && proposal.participant_standardise) {
    const p = proposal.participant_standardise;
    const ps = station.synopsis.participant_standardise;
    return {
      ...station,
      synopsis: {
        ...station.synopsis,
        participant_standardise: {
          ...ps,
          installation: ps.installation.trim()
            ? ps.installation
            : p.installation ?? "",
          attitude_etat_esprit: ps.attitude_etat_esprit.trim()
            ? ps.attitude_etat_esprit
            : p.attitude_etat_esprit ?? "",
          phrase_demarrage: ps.phrase_demarrage.trim()
            ? ps.phrase_demarrage
            : p.phrase_demarrage ?? "",
          phrases_relance:
            ps.phrases_relance.length > 0
              ? ps.phrases_relance
              : p.phrases_relance ?? [],
          tableau_conditionnel:
            ps.tableau_conditionnel.length > 0
              ? ps.tableau_conditionnel
              : p.tableau_conditionnel ?? [],
          reponses_neutres_imprevues: ps.reponses_neutres_imprevues.trim()
            ? ps.reponses_neutres_imprevues
            : p.reponses_neutres_imprevues ?? "",
        },
      },
    };
  }

  if (sectionId === "metadonnees" && proposal.metadonnees) {
    const p = proposal.metadonnees;
    const info = station.informations_et_liens;
    const nextSddNum =
      info.sdd_numero > 0 ? info.sdd_numero : p.sdd_numero ?? 0;

    return {
      ...station,
      informations_et_liens: {
        ...info,
        sdd_numero: nextSddNum,
        sdd_code:
          info.sdd_numero > 0
            ? info.sdd_code
            : p.sdd_code ?? (nextSddNum > 0 ? formatSddCode(nextSddNum) : ""),
        sdd_intitule:
          info.sdd_numero > 0 ? info.sdd_intitule : p.sdd_intitule ?? "",
        sdd_famille:
          info.sdd_numero > 0
            ? info.sdd_famille
            : nextSddNum > 0
            ? getSddFamilyByNumber(nextSddNum)
            : info.sdd_famille,
        domaine_secondaire: info.domaine_secondaire ?? p.domaine_secondaire ?? null,
        items_r2c:
          info.items_r2c.length > 0 ? info.items_r2c : p.items_r2c ?? [],
        tranche_age: info.tranche_age.trim()
          ? info.tranche_age
          : p.tranche_age ?? "",
        lieu_de_soins: info.lieu_de_soins.trim()
          ? info.lieu_de_soins
          : p.lieu_de_soins ?? "",
      },
      references_francaises:
        (station.references_francaises ?? []).length > 0
          ? station.references_francaises
          : p.references_francaises ?? [],
    };
  }

  return station;
}
