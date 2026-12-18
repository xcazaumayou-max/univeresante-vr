import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  convertMillimetersToTwip,
} from "docx";
import type { StecosStation } from "@/lib/ecos/stecos-generator";

export interface EcosDocxMediaLegend {
  title: string;
  modality?: string;
  clinical_notes?: string | null;
}

export interface EcosDocxExportOptions {
  /** Légendes d'iconographies / médias cliniques associés éventuels */
  mediaLegends?: EcosDocxMediaLegend[];
}

// Palette institutionnelle UNIVEReSANTE-VR
const COLOR_NAVY = "0B1E36";
const COLOR_NAVY_SOFT = "1E3A5F";
const COLOR_CYAN = "00A3E0";
const COLOR_CYAN_DARK = "0369A1";
const COLOR_CYAN_BG = "EEF9FE";
const COLOR_BORDEAUX = "8B0E3E";
const COLOR_BORDEAUX_BG = "FDF2F6";
const COLOR_EMERALD = "047857";
const COLOR_SLATE_TEXT = "334155";
const COLOR_SLATE_MUTED = "64748B";
const COLOR_ROW_ALT = "F8FAFC";
const COLOR_BORDER = "CBD5E1";

const FONT_FAMILY = "Calibri";
// Largeur utile sur A4 (210 mm - 2 x 20 mm = 170 mm)
const CONTENT_WIDTH_TWIPS = convertMillimetersToTwip(170);

const THIN_CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  left: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  right: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
} as const;

const CELL_MARGINS = {
  top: 90,
  bottom: 90,
  left: 120,
  right: 120,
} as const;

function sanitizeFilenameSegment(raw: string): string {
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned || "Station";
}

/**
 * Génère un nom de fichier propre pour l'export Word (.docx) :
 * ex. `ECOS_Douleur_thoracique_aigue_aux_urgences.docx`
 */
export function buildEcosDocxFilename(station: StecosStation): string {
  const title = station.informations_et_liens.titre_station?.trim() || "";
  const sdd = station.informations_et_liens.sdd_code?.trim() || "";
  const rawBase = title || sdd || "Station";
  return `ECOS_${sanitizeFilenameSegment(rawBase)}.docx`;
}

function splitParagraphLines(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

function makeTextParagraphs(
  text: string,
  options?: {
    size?: number;
    color?: string;
    italics?: boolean;
    bold?: boolean;
    spacingAfter?: number;
  }
): Paragraph[] {
  const lines = splitParagraphLines(text);
  if (lines.length === 0) return [];
  return lines.map(
    (line, idx) =>
      new Paragraph({
        spacing: {
          before: idx === 0 ? 0 : 40,
          after: idx === lines.length - 1 ? (options?.spacingAfter ?? 100) : 40,
          line: 260,
        },
        children: [
          new TextRun({
            text: line,
            font: FONT_FAMILY,
            size: options?.size ?? 20, // 10 pt
            color: options?.color ?? COLOR_SLATE_TEXT,
            italics: options?.italics,
            bold: options?.bold,
          }),
        ],
      })
  );
}

function makeSectionHeading(
  numberLabel: string,
  title: string,
  accentHex: string = COLOR_NAVY
): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 260, after: 120 },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 10,
        color: accentHex,
        space: 4,
      },
    },
    children: [
      new TextRun({
        text: `${numberLabel} `,
        font: FONT_FAMILY,
        size: 24,
        bold: true,
        color: accentHex === COLOR_BORDEAUX ? COLOR_BORDEAUX : COLOR_CYAN_DARK,
      }),
      new TextRun({
        text: title.toUpperCase(),
        font: FONT_FAMILY,
        size: 24, // 12 pt
        bold: true,
        color: accentHex,
      }),
    ],
  });
}

function makeSubHeading(title: string, colorHex: string = COLOR_NAVY): Paragraph {
  return new Paragraph({
    keepNext: true,
    spacing: { before: 160, after: 70 },
    children: [
      new TextRun({
        text: title,
        font: FONT_FAMILY,
        size: 21, // 10.5 pt
        bold: true,
        color: colorHex,
      }),
    ],
  });
}

function makeBulletParagraphs(
  items: string[],
  bulletColor: string = COLOR_CYAN_DARK
): Paragraph[] {
  return items
    .map((item) => item.trim())
    .filter(Boolean)
    .map(
      (item) =>
        new Paragraph({
          spacing: { before: 25, after: 55, line: 250 },
          indent: { left: 360, hanging: 180 },
          children: [
            new TextRun({
              text: "•  ",
              font: FONT_FAMILY,
              size: 20,
              bold: true,
              color: bulletColor,
            }),
            new TextRun({
              text: item,
              font: FONT_FAMILY,
              size: 20,
              color: COLOR_SLATE_TEXT,
            }),
          ],
        })
    );
}

function makeCalloutBox(params: {
  title?: string;
  body: string;
  bgHex: string;
  borderHex: string;
  italics?: boolean;
}): Table {
  const children: Paragraph[] = [];
  if (params.title) {
    children.push(
      new Paragraph({
        keepNext: true,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: params.title,
            font: FONT_FAMILY,
            size: 19,
            bold: true,
            color: params.borderHex,
          }),
        ],
      })
    );
  }
  children.push(
    ...makeTextParagraphs(params.body, {
      size: 20,
      color: COLOR_NAVY,
      italics: params.italics,
      spacingAfter: 0,
    })
  );

  return new Table({
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
            shading: {
              type: ShadingType.CLEAR,
              color: "auto",
              fill: params.bgHex,
            },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
              right: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
              left: { style: BorderStyle.SINGLE, size: 24, color: params.borderHex },
            },
            margins: { top: 110, bottom: 110, left: 160, right: 140 },
            children,
          }),
        ],
      }),
    ],
  });
}

function makeHeaderCell(
  text: string,
  widthTwips: number,
  fillHex: string,
  align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT
): TableCell {
  return new TableCell({
    width: { size: widthTwips, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: { type: ShadingType.CLEAR, color: "auto", fill: fillHex },
    borders: THIN_CELL_BORDERS,
    margins: CELL_MARGINS,
    children: [
      new Paragraph({
        alignment: align,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: 18, // 9 pt
            bold: true,
            color: "FFFFFF",
          }),
        ],
      }),
    ],
  });
}

function makeBodyCell(
  paragraphs: Paragraph[],
  widthTwips: number,
  options?: {
    fillHex?: string;
    verticalAlign?:
      | typeof VerticalAlign.TOP
      | typeof VerticalAlign.CENTER
      | typeof VerticalAlign.BOTTOM;
    columnSpan?: number;
  }
): TableCell {
  return new TableCell({
    width: { size: widthTwips, type: WidthType.DXA },
    columnSpan: options?.columnSpan,
    verticalAlign: options?.verticalAlign ?? VerticalAlign.TOP,
    shading: options?.fillHex
      ? { type: ShadingType.CLEAR, color: "auto", fill: options.fillHex }
      : undefined,
    borders: THIN_CELL_BORDERS,
    margins: CELL_MARGINS,
    children:
      paragraphs.length > 0
        ? paragraphs
        : [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({
                  text: "—",
                  font: FONT_FAMILY,
                  size: 18,
                  color: COLOR_SLATE_MUTED,
                }),
              ],
            }),
          ],
  });
}

function formatPointsNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace(".", ",");
}

/**
 * Construit le document Word (.docx) A4 complet et prêt à imprimer à partir
 * du schéma unifié `StecosStation` (importé ou généré par IA), en conservant
 * 100 % des sections renseignées et en masquant les sections vides.
 */
export function buildEcosDocxDocument(
  station: StecosStation,
  options?: EcosDocxExportOptions
): Document {
  const { informations_et_liens: info, synopsis, grille_evaluation: grille } =
    station;
  const folder =
    station.folder ??
    (station.origin === "import" ? "ECOS facultaire" : "ECOS IA");
  const durationMinutes = station.duration_minutes ?? 8;

  const children: Array<Paragraph | Table> = [];

  // =========================================================================
  // EN-TÊTE INSTITUTIONNEL & TITRE DE LA STATION
  // =========================================================================
  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
              shading: {
                type: ShadingType.CLEAR,
                color: "auto",
                fill: COLOR_NAVY,
              },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 12, color: COLOR_CYAN },
                bottom: {
                  style: BorderStyle.SINGLE,
                  size: 18,
                  color: COLOR_CYAN,
                },
                left: { style: BorderStyle.NONE, size: 0, color: COLOR_NAVY },
                right: { style: BorderStyle.NONE, size: 0, color: COLOR_NAVY },
              },
              margins: { top: 160, bottom: 160, left: 200, right: 200 },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: "UNIVEReSANTE-VR  ·  FICHE STATION ECOS",
                      font: FONT_FAMILY,
                      size: 17,
                      bold: true,
                      color: "7DD3FC",
                    }),
                    new TextRun({
                      text: `   |   ${folder.toUpperCase()}`,
                      font: FONT_FAMILY,
                      size: 17,
                      bold: true,
                      color: "FFFFFF",
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({
                      text:
                        info.titre_station?.trim() || "Station ECOS sans titre",
                      font: FONT_FAMILY,
                      size: 30, // 15 pt
                      bold: true,
                      color: "FFFFFF",
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: [
                        info.sdd_code
                          ? `${info.sdd_code}${
                              info.sdd_intitule ? ` — ${info.sdd_intitule}` : ""
                            }`
                          : "",
                        info.specialite,
                        `${durationMinutes} min`,
                      ]
                        .filter(Boolean)
                        .join("   ·   "),
                      font: FONT_FAMILY,
                      size: 19,
                      color: "E0F2FE",
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { before: 120, after: 40 } }));

  // =========================================================================
  // TABLEAU DES MÉTADONNÉES (uniquement les lignes renseignées)
  // =========================================================================
  const metaRows: Array<[string, string]> = [
    ["Dossier de classement", folder],
    info.sdd_code || info.sdd_intitule
      ? [
          "SDD associée (R2C)",
          [
            info.sdd_code,
            info.sdd_intitule,
            info.sdd_numero > 0 && info.sdd_famille
              ? `(${info.sdd_famille})`
              : "",
          ]
            .filter(Boolean)
            .join(" — ")
            .replace(" — (", " ("),
        ]
      : ["", ""],
    info.domaine_principal
      ? ["Domaine principal", info.domaine_principal]
      : ["", ""],
    info.domaine_secondaire
      ? ["Domaine secondaire", info.domaine_secondaire]
      : ["", ""],
    info.specialite ? ["Spécialité médicale", info.specialite] : ["", ""],
    ["Durée de la station", `${durationMinutes} minutes`],
    info.tranche_age ? ["Tranche d'âge", info.tranche_age] : ["", ""],
    info.lieu_de_soins ? ["Lieu de soins", info.lieu_de_soins] : ["", ""],
    info.items_r2c.length > 0
      ? ["Items R2C liés", info.items_r2c.join(" ; ")]
      : ["", ""],
  ].filter(([k, v]) => Boolean(k && v.trim())) as Array<[string, string]>;

  if (metaRows.length > 0) {
    const colLabelW = Math.round(CONTENT_WIDTH_TWIPS * 0.3);
    const colValueW = CONTENT_WIDTH_TWIPS - colLabelW;

    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [colLabelW, colValueW],
        layout: TableLayoutType.FIXED,
        rows: metaRows.map(
          ([label, value]) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeBodyCell(
                  [
                    new Paragraph({
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: label,
                          font: FONT_FAMILY,
                          size: 18,
                          bold: true,
                          color: COLOR_NAVY,
                        }),
                      ],
                    }),
                  ],
                  colLabelW,
                  { fillHex: COLOR_ROW_ALT }
                ),
                makeBodyCell(
                  [
                    new Paragraph({
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: value,
                          font: FONT_FAMILY,
                          size: 19,
                          color: COLOR_SLATE_TEXT,
                        }),
                      ],
                    }),
                  ],
                  colValueW,
                  { fillHex: "FFFFFF" }
                ),
              ],
            })
        ),
      })
    );
  }

  let sectionIndex = 1;

  // =========================================================================
  // SYNOPSIS / VIGNETTE CLINIQUE & CONSIGNES ÉTUDIANT
  // =========================================================================
  const etu = synopsis.etudiant;
  const hasStudentSection = Boolean(
    etu.role.trim() ||
      etu.lieu.trim() ||
      etu.contexte_clinique.trim() ||
      etu.consignes_vous_devez.length > 0 ||
      etu.consignes_vous_ne_devez_pas.length > 0
  );

  if (hasStudentSection) {
    children.push(
      makeSectionHeading(
        `${sectionIndex++}.`,
        `Synopsis & Consignes pour l'étudiant (${durationMinutes} min)`,
        COLOR_NAVY
      )
    );

    const roleLieuParts = [
      etu.role.trim() ? `Rôle : ${etu.role.trim()}` : "",
      etu.lieu.trim() ? `Lieu : ${etu.lieu.trim()}` : "",
    ].filter(Boolean);

    if (roleLieuParts.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 40, after: 100 },
          children: roleLieuParts.flatMap((part, idx) => {
            const [prefix, ...rest] = part.split(" : ");
            const runs: TextRun[] = [];
            if (idx > 0) {
              runs.push(
                new TextRun({
                  text: "    ·    ",
                  font: FONT_FAMILY,
                  size: 20,
                  color: COLOR_SLATE_MUTED,
                })
              );
            }
            runs.push(
              new TextRun({
                text: `${prefix} : `,
                font: FONT_FAMILY,
                size: 20,
                bold: true,
                color: COLOR_NAVY,
              }),
              new TextRun({
                text: rest.join(" : "),
                font: FONT_FAMILY,
                size: 20,
                color: COLOR_SLATE_TEXT,
              })
            );
            return runs;
          }),
        })
      );
    }

    if (etu.contexte_clinique.trim()) {
      children.push(
        makeCalloutBox({
          title: "Vignette clinique / Contexte",
          body: etu.contexte_clinique,
          bgHex: COLOR_CYAN_BG,
          borderHex: COLOR_CYAN,
        })
      );
      children.push(new Paragraph({ spacing: { before: 40, after: 40 } }));
    }

    if (etu.consignes_vous_devez.length > 0) {
      children.push(makeSubHeading("Vous devez :", COLOR_EMERALD));
      children.push(
        ...makeBulletParagraphs(etu.consignes_vous_devez, COLOR_EMERALD)
      );
    }

    if (etu.consignes_vous_ne_devez_pas.length > 0) {
      children.push(makeSubHeading("Vous ne devez pas :", COLOR_BORDEAUX));
      children.push(
        ...makeBulletParagraphs(etu.consignes_vous_ne_devez_pas, COLOR_BORDEAUX)
      );
    }
  }

  // =========================================================================
  // CONSIGNES POUR L'EXAMINATEUR
  // =========================================================================
  const exam = synopsis.examinateur;
  const hasExaminerSection = Boolean(
    exam.explication_scenario.trim() || exam.consignes_examinateur.trim()
  );

  if (hasExaminerSection) {
    children.push(
      makeSectionHeading(
        `${sectionIndex++}.`,
        "Consignes pour l'examinateur",
        COLOR_NAVY
      )
    );

    if (exam.explication_scenario.trim()) {
      children.push(makeSubHeading("Explication du scénario", COLOR_NAVY_SOFT));
      children.push(...makeTextParagraphs(exam.explication_scenario));
    }

    if (exam.consignes_examinateur.trim()) {
      children.push(
        makeSubHeading("Consignes réservées à l'examinateur", COLOR_NAVY_SOFT)
      );
      children.push(...makeTextParagraphs(exam.consignes_examinateur));
    }
  }

  // =========================================================================
  // DOCUMENTS ET MATÉRIEL (affiché uniquement si renseigné)
  // =========================================================================
  const docs = synopsis.documents_et_materiel;
  const hasDocsSection =
    docs.documents_debut.length > 0 ||
    docs.documents_en_cours.length > 0 ||
    docs.accessoires_materiel.length > 0;

  if (hasDocsSection) {
    children.push(
      makeSectionHeading(
        `${sectionIndex++}.`,
        "Documents et Matériel",
        COLOR_NAVY
      )
    );

    if (docs.documents_debut.length > 0) {
      children.push(makeSubHeading("Documents remis au début", COLOR_CYAN_DARK));
      children.push(...makeBulletParagraphs(docs.documents_debut));
    }
    if (docs.documents_en_cours.length > 0) {
      children.push(
        makeSubHeading("Documents remis en cours de station", COLOR_CYAN_DARK)
      );
      children.push(...makeBulletParagraphs(docs.documents_en_cours));
    }
    if (docs.accessoires_materiel.length > 0) {
      children.push(makeSubHeading("Accessoires & Matériel", COLOR_NAVY_SOFT));
      children.push(...makeBulletParagraphs(docs.accessoires_materiel));
    }
  }

  // =========================================================================
  // PARTICIPANT STANDARDISÉ (PS) + TABLEAU CONDITIONNEL WORD
  // =========================================================================
  const ps = synopsis.participant_standardise;
  const hasPsSection = Boolean(
    ps.installation.trim() ||
      ps.histoire_clinique.trim() ||
      ps.attitude_etat_esprit.trim() ||
      ps.phrase_demarrage.trim() ||
      ps.phrases_relance.length > 0 ||
      ps.tableau_conditionnel.length > 0 ||
      ps.reponses_neutres_imprevues.trim()
  );

  if (hasPsSection) {
    children.push(
      makeSectionHeading(
        `${sectionIndex++}.`,
        `Participant Standardisé (${ps.format || "Personnage interprété"})`,
        COLOR_BORDEAUX
      )
    );

    if (ps.installation.trim()) {
      children.push(makeSubHeading("Installation", COLOR_BORDEAUX));
      children.push(...makeTextParagraphs(ps.installation));
    }

    if (ps.histoire_clinique.trim()) {
      children.push(
        makeSubHeading("Profil & Histoire clinique complète", COLOR_BORDEAUX)
      );
      children.push(...makeTextParagraphs(ps.histoire_clinique));
    }

    if (ps.attitude_etat_esprit.trim()) {
      children.push(
        makeSubHeading("Attitude, posture et émotions attendues", COLOR_BORDEAUX)
      );
      children.push(...makeTextParagraphs(ps.attitude_etat_esprit));
    }

    if (ps.phrase_demarrage.trim()) {
      children.push(
        makeCalloutBox({
          title: "Phrase de démarrage (accueil de l'étudiant)",
          body: `« ${ps.phrase_demarrage.trim()} »`,
          bgHex: COLOR_BORDEAUX_BG,
          borderHex: COLOR_BORDEAUX,
          italics: true,
        })
      );
      children.push(new Paragraph({ spacing: { before: 40, after: 40 } }));
    }

    if (ps.phrases_relance.length > 0) {
      children.push(makeSubHeading("Phrases de relance", COLOR_BORDEAUX));
      children.push(...makeBulletParagraphs(ps.phrases_relance, COLOR_BORDEAUX));
    }

    if (ps.tableau_conditionnel.length > 0) {
      children.push(
        makeSubHeading(
          "Script conditionnel (Action / Question de l'étudiant → Réponse du PS)",
          COLOR_BORDEAUX
        )
      );

      const colLeftW = Math.round(CONTENT_WIDTH_TWIPS * 0.45);
      const colRightW = CONTENT_WIDTH_TWIPS - colLeftW;

      children.push(
        new Table({
          width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
          columnWidths: [colLeftW, colRightW],
          layout: TableLayoutType.FIXED,
          rows: [
            new TableRow({
              tableHeader: true,
              cantSplit: true,
              children: [
                makeHeaderCell(
                  "Action / Question de l'étudiant",
                  colLeftW,
                  COLOR_BORDEAUX
                ),
                makeHeaderCell(
                  "Réponse / Réaction du PS",
                  colRightW,
                  COLOR_BORDEAUX
                ),
              ],
            }),
            ...ps.tableau_conditionnel.map(
              (row, idx) =>
                new TableRow({
                  cantSplit: true,
                  children: [
                    makeBodyCell(
                      makeTextParagraphs(row.action_question_etudiant, {
                        size: 19,
                        bold: true,
                        color: COLOR_NAVY,
                        spacingAfter: 0,
                      }),
                      colLeftW,
                      { fillHex: idx % 2 === 1 ? COLOR_ROW_ALT : "FFFFFF" }
                    ),
                    makeBodyCell(
                      makeTextParagraphs(row.reaction_reponse_ps, {
                        size: 19,
                        color: COLOR_SLATE_TEXT,
                        spacingAfter: 0,
                      }),
                      colRightW,
                      { fillHex: idx % 2 === 1 ? COLOR_ROW_ALT : "FFFFFF" }
                    ),
                  ],
                })
            ),
          ],
        })
      );
    }

    if (ps.reponses_neutres_imprevues.trim()) {
      children.push(
        makeSubHeading(
          "Réponses neutres aux questions imprévues",
          COLOR_BORDEAUX
        )
      );
      children.push(...makeTextParagraphs(ps.reponses_neutres_imprevues));
    }
  }

  // =========================================================================
  // GRILLE D'ÉVALUATION COMPLÈTE (dans l'ordre exact actuel)
  // =========================================================================
  const hasClinical = grille.aptitudes_cliniques.length > 0;
  const hasComm = grille.communication_attitudes.length > 0;
  const hasGlobal = grille.performance_globale.length > 0;

  if (hasClinical || hasComm || hasGlobal) {
    const totalClinicalPts =
      Math.round(
        grille.aptitudes_cliniques.reduce(
          (sum, item) =>
            sum +
            (typeof item.points === "number" && Number.isFinite(item.points)
              ? item.points
              : 1),
          0
        ) * 100
      ) / 100;
    const totalCommPts = grille.communication_attitudes.length;
    const totalGridPts =
      Math.round((totalClinicalPts + totalCommPts) * 100) / 100;

    children.push(
      makeSectionHeading(
        `${sectionIndex++}.`,
        "Grille d'évaluation complète",
        COLOR_NAVY
      )
    );

    // 5.1 Aptitudes cliniques et techniques
    if (hasClinical) {
      children.push(
        makeSubHeading(
          `Aptitudes cliniques et techniques (${grille.aptitudes_cliniques.length} items — ${formatPointsNumber(
            totalClinicalPts
          )} pts)`,
          COLOR_NAVY
        )
      );

      const wNum = Math.round(CONTENT_WIDTH_TWIPS * 0.07);
      const wCrit = Math.round(CONTENT_WIDTH_TWIPS * 0.42);
      const wAcc = Math.round(CONTENT_WIDTH_TWIPS * 0.35);
      const wScore = CONTENT_WIDTH_TWIPS - wNum - wCrit - wAcc;

      children.push(
        new Table({
          width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
          columnWidths: [wNum, wCrit, wAcc, wScore],
          layout: TableLayoutType.FIXED,
          rows: [
            new TableRow({
              tableHeader: true,
              cantSplit: true,
              children: [
                makeHeaderCell("N°", wNum, COLOR_NAVY, AlignmentType.CENTER),
                makeHeaderCell("Critère / Item observable", wCrit, COLOR_NAVY),
                makeHeaderCell("Règles d'acceptation", wAcc, COLOR_NAVY),
                makeHeaderCell(
                  "Score (1 / 0)",
                  wScore,
                  COLOR_NAVY,
                  AlignmentType.CENTER
                ),
              ],
            }),
            ...grille.aptitudes_cliniques.map((item, idx) => {
              const pts =
                typeof item.points === "number" && Number.isFinite(item.points)
                  ? item.points
                  : 1;
              const scoreText = item.bareme?.trim()
                ? `☐ ${item.bareme.trim()}`
                : `☐ ${formatPointsNumber(pts)}  /  ☐ 0`;
              const rowFill = idx % 2 === 1 ? COLOR_ROW_ALT : "FFFFFF";

              return new TableRow({
                cantSplit: true,
                children: [
                  makeBodyCell(
                    [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: String(idx + 1),
                            font: FONT_FAMILY,
                            size: 18,
                            bold: true,
                            color: COLOR_NAVY,
                          }),
                        ],
                      }),
                    ],
                    wNum,
                    { fillHex: rowFill, verticalAlign: VerticalAlign.CENTER }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(item.libelle, {
                      size: 19,
                      bold: true,
                      color: COLOR_NAVY,
                      spacingAfter: 0,
                    }),
                    wCrit,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(item.criteres_acceptation, {
                      size: 18,
                      color: COLOR_SLATE_TEXT,
                      spacingAfter: 0,
                    }),
                    wAcc,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: scoreText,
                            font: FONT_FAMILY,
                            size: 18,
                            bold: true,
                            color: COLOR_EMERALD,
                          }),
                        ],
                      }),
                    ],
                    wScore,
                    { fillHex: rowFill, verticalAlign: VerticalAlign.CENTER }
                  ),
                ],
              });
            }),
            // Ligne de sous-total clinique
            new TableRow({
              cantSplit: true,
              children: [
                makeBodyCell(
                  [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: "Sous-total Aptitudes cliniques et techniques",
                          font: FONT_FAMILY,
                          size: 18,
                          bold: true,
                          color: COLOR_NAVY,
                        }),
                      ],
                    }),
                  ],
                  wNum + wCrit + wAcc,
                  { fillHex: COLOR_CYAN_BG, columnSpan: 3 }
                ),
                makeBodyCell(
                  [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: `___ / ${formatPointsNumber(totalClinicalPts)}`,
                          font: FONT_FAMILY,
                          size: 19,
                          bold: true,
                          color: COLOR_CYAN_DARK,
                        }),
                      ],
                    }),
                  ],
                  wScore,
                  { fillHex: COLOR_CYAN_BG, verticalAlign: VerticalAlign.CENTER }
                ),
              ],
            }),
          ],
        })
      );
    }

    // 5.2 Communication et attitudes (5 niveaux : 0, 0,25, 0,5, 0,75, 1)
    if (hasComm) {
      children.push(
        makeSubHeading(
          `Communication et attitudes (${grille.communication_attitudes.length} élément${
            grille.communication_attitudes.length > 1 ? "s" : ""
          } — 5 niveaux : 0 / 0,25 / 0,5 / 0,75 / 1)`,
          COLOR_BORDEAUX
        )
      );

      const wApt = Math.round(CONTENT_WIDTH_TWIPS * 0.2);
      const wLvl = Math.floor((CONTENT_WIDTH_TWIPS - wApt) / 5);
      const wLvlLast = CONTENT_WIDTH_TWIPS - wApt - wLvl * 4;

      children.push(
        new Table({
          width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
          columnWidths: [wApt, wLvl, wLvl, wLvl, wLvl, wLvlLast],
          layout: TableLayoutType.FIXED,
          rows: [
            new TableRow({
              tableHeader: true,
              cantSplit: true,
              children: [
                makeHeaderCell("Aptitude", wApt, COLOR_BORDEAUX),
                makeHeaderCell("0", wLvl, COLOR_BORDEAUX, AlignmentType.CENTER),
                makeHeaderCell(
                  "0,25",
                  wLvl,
                  COLOR_BORDEAUX,
                  AlignmentType.CENTER
                ),
                makeHeaderCell(
                  "0,5",
                  wLvl,
                  COLOR_BORDEAUX,
                  AlignmentType.CENTER
                ),
                makeHeaderCell(
                  "0,75",
                  wLvl,
                  COLOR_BORDEAUX,
                  AlignmentType.CENTER
                ),
                makeHeaderCell(
                  "1",
                  wLvlLast,
                  COLOR_BORDEAUX,
                  AlignmentType.CENTER
                ),
              ],
            }),
            ...grille.communication_attitudes.map((comm, idx) => {
              const rowFill = idx % 2 === 1 ? COLOR_BORDEAUX_BG : "FFFFFF";
              return new TableRow({
                cantSplit: true,
                children: [
                  makeBodyCell(
                    [
                      new Paragraph({
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: `C${idx + 1}. ${comm.libelle}`,
                            font: FONT_FAMILY,
                            size: 17,
                            bold: true,
                            color: COLOR_BORDEAUX,
                          }),
                        ],
                      }),
                    ],
                    wApt,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(comm.niveau_0, {
                      size: 16,
                      spacingAfter: 0,
                    }),
                    wLvl,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(comm.niveau_0_25, {
                      size: 16,
                      spacingAfter: 0,
                    }),
                    wLvl,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(comm.niveau_0_5, {
                      size: 16,
                      spacingAfter: 0,
                    }),
                    wLvl,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(comm.niveau_0_75, {
                      size: 16,
                      spacingAfter: 0,
                    }),
                    wLvl,
                    { fillHex: rowFill }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(comm.niveau_1, {
                      size: 16,
                      spacingAfter: 0,
                    }),
                    wLvlLast,
                    { fillHex: rowFill }
                  ),
                ],
              });
            }),
          ],
        })
      );
    }

    // 5.3 Performance globale (hors note)
    if (hasGlobal) {
      children.push(
        makeSubHeading(
          "Performance globale (échelle 0 à 4 — hors calcul de note)",
          COLOR_NAVY_SOFT
        )
      );

      const wScoreCol = Math.round(CONTENT_WIDTH_TWIPS * 0.11);
      const wLabelCol = Math.round(CONTENT_WIDTH_TWIPS * 0.24);
      const wDescCol = CONTENT_WIDTH_TWIPS - wScoreCol - wLabelCol;

      children.push(
        new Table({
          width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
          columnWidths: [wScoreCol, wLabelCol, wDescCol],
          layout: TableLayoutType.FIXED,
          rows: [
            new TableRow({
              tableHeader: true,
              cantSplit: true,
              children: [
                makeHeaderCell(
                  "Note",
                  wScoreCol,
                  COLOR_NAVY_SOFT,
                  AlignmentType.CENTER
                ),
                makeHeaderCell("Niveau", wLabelCol, COLOR_NAVY_SOFT),
                makeHeaderCell("Descripteur comportemental", wDescCol, COLOR_NAVY_SOFT),
              ],
            }),
            ...grille.performance_globale.map((lvl, idx) => {
              const rowFill = idx % 2 === 1 ? COLOR_ROW_ALT : "FFFFFF";
              return new TableRow({
                cantSplit: true,
                children: [
                  makeBodyCell(
                    [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: `☐ ${lvl.score} / 4`,
                            font: FONT_FAMILY,
                            size: 18,
                            bold: true,
                            color: COLOR_NAVY,
                          }),
                        ],
                      }),
                    ],
                    wScoreCol,
                    { fillHex: rowFill, verticalAlign: VerticalAlign.CENTER }
                  ),
                  makeBodyCell(
                    [
                      new Paragraph({
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: lvl.label,
                            font: FONT_FAMILY,
                            size: 18,
                            bold: true,
                            color: COLOR_NAVY,
                          }),
                        ],
                      }),
                    ],
                    wLabelCol,
                    { fillHex: rowFill, verticalAlign: VerticalAlign.CENTER }
                  ),
                  makeBodyCell(
                    makeTextParagraphs(lvl.descripteur, {
                      size: 18,
                      spacingAfter: 0,
                    }),
                    wDescCol,
                    { fillHex: rowFill }
                  ),
                ],
              });
            }),
          ],
        })
      );
    }

    // Rappel récapitulatif du total sur 20
    children.push(new Paragraph({ spacing: { before: 100, after: 40 } }));
    children.push(
      makeCalloutBox({
        title: "Récapitulatif de notation",
        body:
          totalGridPts === 20
            ? `Score total de la grille : ___ / 20 points (Aptitudes cliniques : ${formatPointsNumber(
                totalClinicalPts
              )} pts${
                hasComm ? ` + Communication : ${totalCommPts} pts` : ""
              }). La Performance globale (0 à 4) est hors calcul de note.`
            : `Score brut de la grille : ___ / ${formatPointsNumber(
                totalGridPts
              )} points (Aptitudes cliniques : ${formatPointsNumber(
                totalClinicalPts
              )} pts${
                hasComm ? ` + Communication : ${totalCommPts} pts` : ""
              }) — Note finale ramenée sur 20 : ___ / 20. La Performance globale (0 à 4) est hors calcul de note.`,
        bgHex: COLOR_CYAN_BG,
        borderHex: COLOR_NAVY,
      })
    );
  }

  // =========================================================================
  // RÉFÉRENCES & ICONOGRAPHIES ASSOCIÉES (affiché uniquement si renseigné)
  // =========================================================================
  const refs = (station.references_francaises ?? []).filter((r) => r.trim());
  const mediaLegends = (options?.mediaLegends ?? []).filter((m) =>
    m.title.trim()
  );

  if (refs.length > 0 || mediaLegends.length > 0) {
    children.push(
      makeSectionHeading(
        `${sectionIndex++}.`,
        mediaLegends.length > 0
          ? "Références & Iconographies associées"
          : "Références",
        COLOR_NAVY
      )
    );

    if (refs.length > 0) {
      if (mediaLegends.length > 0) {
        children.push(
          makeSubHeading(
            "Références françaises mobilisées (R2C / LiSA, HAS, Collèges)",
            COLOR_NAVY_SOFT
          )
        );
      }
      children.push(...makeBulletParagraphs(refs, COLOR_CYAN_DARK));
    }

    if (mediaLegends.length > 0) {
      children.push(
        makeSubHeading("Iconographies cliniques associées", COLOR_CYAN_DARK)
      );
      children.push(
        ...makeBulletParagraphs(
          mediaLegends.map((m) =>
            [
              m.modality ? `[${m.modality}]` : "",
              m.title,
              m.clinical_notes?.trim() ? `— ${m.clinical_notes.trim()}` : "",
            ]
              .filter(Boolean)
              .join(" ")
          ),
          COLOR_CYAN_DARK
        )
      );
    }
  }

  return new Document({
    creator: "UNIVEReSANTE-VR",
    title: info.titre_station?.trim() || "Station ECOS",
    description: `Fiche station ECOS (${folder}) générée par UNIVEReSANTE-VR`,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: 20,
            color: COLOR_SLATE_TEXT,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(20),
              bottom: convertMillimetersToTwip(20),
              left: convertMillimetersToTwip(20),
              right: convertMillimetersToTwip(20),
              footer: convertMillimetersToTwip(10),
            },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: {
                  top: {
                    style: BorderStyle.SINGLE,
                    size: 4,
                    color: COLOR_BORDER,
                    space: 6,
                  },
                },
                spacing: { before: 40, after: 0 },
                children: [
                  new TextRun({
                    text: "UNIVEReSANTE-VR   ·   ",
                    font: FONT_FAMILY,
                    size: 17, // 8.5 pt
                    bold: true,
                    color: COLOR_NAVY_SOFT,
                  }),
                  new TextRun({
                    text: `${folder}   ·   Page `,
                    font: FONT_FAMILY,
                    size: 17,
                    color: COLOR_SLATE_MUTED,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: FONT_FAMILY,
                    size: 17,
                    bold: true,
                    color: COLOR_NAVY_SOFT,
                  }),
                  new TextRun({
                    text: " / ",
                    font: FONT_FAMILY,
                    size: 17,
                    color: COLOR_SLATE_MUTED,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: FONT_FAMILY,
                    size: 17,
                    bold: true,
                    color: COLOR_NAVY_SOFT,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
}

/**
 * Génère le fichier `.docx` côté client (zéro appel serveur) et déclenche
 * son téléchargement natif dans le navigateur.
 */
export async function exportEcosStationToDocx(
  station: StecosStation,
  options?: EcosDocxExportOptions
): Promise<string> {
  const doc = buildEcosDocxDocument(station, options);
  const blob = await Packer.toBlob(doc);
  const filename = buildEcosDocxFilename(station);

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
