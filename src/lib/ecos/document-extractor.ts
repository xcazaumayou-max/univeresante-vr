"use client";

import {
  extractImagesFromZipBuffer,
  type ExtractedRawImage,
} from "@/lib/ecos/media-extractor";

export type SupportedDocumentType = "pdf" | "docx" | "pptx";

export interface DocumentExtractionResult {
  text: string;
  fileType: SupportedDocumentType;
  fileName: string;
  fileSizeBytes: number;
  unitCount: number; // nombre de pages (PDF), de diapos (PPTX) ou de paragraphes/lignes (DOCX)
  unitLabel: string;
  charCount: number;
  /** Images embarquées détectées dans `word/media/` (.docx) ou `ppt/media/` (.pptx) */
  extractedImages: ExtractedRawImage[];
}

export const MAX_RECOMMENDED_FILE_SIZE_MB = 25;
export const MAX_RECOMMENDED_FILE_SIZE_BYTES =
  MAX_RECOMMENDED_FILE_SIZE_MB * 1024 * 1024;

export function detectSupportedFileType(
  fileName: string
): SupportedDocumentType | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".pptx")) return "pptx";
  return null;
}

interface PositionedPdfToken {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Reconstruit une page PDF en lignes ordonnées (haut -> bas, gauche -> droite)
 * en insérant un séparateur de colonnes ` | ` dès qu'un écart horizontal significatif
 * est détecté (grilles d'évaluation, tableaux conditionnels PS, barèmes).
 */
export function reconstructPdfLinesFromItems(
  rawItems: ReadonlyArray<unknown>
): string {
  const tokens: PositionedPdfToken[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as {
      str?: unknown;
      transform?: unknown;
      width?: unknown;
      height?: unknown;
    };
    if (typeof item.str !== "string") continue;
    const text = item.str.replace(/\u00A0/g, " ");
    if (!text.trim()) continue;

    const tr = Array.isArray(item.transform) ? item.transform : [];
    const x = typeof tr[4] === "number" ? tr[4] : 0;
    const y = typeof tr[5] === "number" ? tr[5] : 0;
    const height =
      typeof item.height === "number" && item.height > 0
        ? item.height
        : Math.abs(typeof tr[3] === "number" ? tr[3] : 10) || 10;
    const width =
      typeof item.width === "number" && item.width >= 0
        ? item.width
        : text.length * (height * 0.48);

    tokens.push({ str: text.trim(), x, y, width, height });
  }

  if (tokens.length === 0) return "";

  // Tri vertical décroissant (PDF y=0 en bas de page), puis horizontal croissant
  tokens.sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 3.5) return dy;
    return a.x - b.x;
  });

  // Regroupement en lignes visuelles (tolérance verticale adaptative)
  const rows: Array<{ y: number; avgH: number; items: PositionedPdfToken[] }> =
    [];

  for (const tok of tokens) {
    const lastRow = rows[rows.length - 1];
    const tolerance = lastRow ? Math.max(3.5, lastRow.avgH * 0.45) : 4;
    if (lastRow && Math.abs(tok.y - lastRow.y) <= tolerance) {
      lastRow.items.push(tok);
      lastRow.avgH = (lastRow.avgH + tok.height) / 2;
    } else {
      rows.push({ y: tok.y, avgH: tok.height, items: [tok] });
    }
  }

  const formattedLines: string[] = [];

  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);

    let line = "";
    let prevRight = 0;
    let prevAvgCharW = 5;

    for (let i = 0; i < row.items.length; i++) {
      const tok = row.items[i];
      const charW =
        tok.str.length > 0
          ? Math.max(3, tok.width / tok.str.length)
          : Math.max(3, tok.height * 0.48);

      if (i === 0) {
        line = tok.str;
      } else {
        const gap = tok.x - prevRight;
        // Un grand espace horizontal entre deux blocs sur la même ligne indique une colonne de tableau
        const columnThreshold = Math.max(18, Math.max(charW, prevAvgCharW) * 3.2);
        if (gap >= columnThreshold) {
          line += ` | ${tok.str}`;
        } else if (gap > Math.max(1.2, charW * 0.22)) {
          line += ` ${tok.str}`;
        } else {
          // Deux fragments du même mot ou ponctuation collée
          line += tok.str;
        }
      }

      prevRight = Math.max(prevRight, tok.x + tok.width);
      prevAvgCharW = charW;
    }

    const cleaned = line.replace(/[ \t]+/g, " ").trim();
    if (cleaned) {
      formattedLines.push(cleaned);
    }
  }

  return formattedLines.join("\n");
}

async function extractPdfText(
  arrayBuffer: ArrayBuffer
): Promise<{ text: string; pages: number }> {
  // Import dynamique côté client uniquement pour éviter tout chargement SSR de DOMMatrix
  const pdfjs = await import("pdfjs-dist");

  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
  }

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
  });

  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const reconstructed = reconstructPdfLinesFromItems(content.items);

    if (reconstructed) {
      pageTexts.push(`--- Page ${pageNum} ---\n${reconstructed}`);
    }
  }

  return {
    text: pageTexts.join("\n\n"),
    pages: pdf.numPages,
  };
}

function normalizeCellInlineText(raw: string): string {
  return raw
    .replace(/\u00A0/g, " ")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join(" ; ")
    .replace(/\|/g, "/")
    .trim();
}

/**
 * Convertit le HTML structuré produit par `mammoth.convertToHtml` en texte Markdown
 * propre qui préserve intégralement les titres, listes et surtout TOUS les tableaux
 * ligne par ligne et colonne par colonne avec le séparateur `|`.
 */
export function convertDocxHtmlToStructuredText(html: string): string {
  if (!html.trim() || typeof DOMParser === "undefined") {
    return "";
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const blocks: string[] = [];

  const extractCellText = (cell: Element): string => {
    const subParts: string[] = [];
    const collect = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const val = (node.textContent ?? "").replace(/\u00A0/g, " ");
        if (val) subParts.push(val);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === "br") {
        subParts.push("\n");
        return;
      }
      if (tag === "li") {
        subParts.push("\n- ");
        Array.from(el.childNodes).forEach(collect);
        subParts.push("\n");
        return;
      }
      if (tag === "p" || tag === "div") {
        if (subParts.length > 0) subParts.push("\n");
        Array.from(el.childNodes).forEach(collect);
        subParts.push("\n");
        return;
      }
      Array.from(el.childNodes).forEach(collect);
    };

    Array.from(cell.childNodes).forEach(collect);
    return normalizeCellInlineText(subParts.join(""));
  };

  const renderTable = (tableEl: Element): string => {
    const rows = Array.from(tableEl.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr, :scope > tr"));
    if (rows.length === 0) return "";

    const renderedRows: string[] = [];
    let maxCols = 0;

    rows.forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll(":scope > th, :scope > td")).map(
        (cell) => extractCellText(cell)
      );
      if (cells.every((c) => !c)) return;
      maxCols = Math.max(maxCols, cells.length);
      renderedRows.push(`| ${cells.join(" | ")} |`);
    });

    if (renderedRows.length === 0) return "";

    // Ajoute une ligne de séparation d'en-tête Markdown si le tableau a au moins 2 lignes
    if (renderedRows.length >= 2 && maxCols > 0) {
      const sep = `| ${Array.from({ length: maxCols }, () => "---").join(" | ")} |`;
      return [renderedRows[0], sep, ...renderedRows.slice(1)].join("\n");
    }

    return renderedRows.join("\n");
  };

  const walkElement = (el: Element) => {
    const tag = el.tagName.toLowerCase();

    if (tag === "table") {
      const tbl = renderTable(el);
      if (tbl) blocks.push(tbl);
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Number.parseInt(tag[1], 10) || 2;
      const headingText = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (headingText) {
        blocks.push(`${"#".repeat(Math.min(level, 4))} ${headingText}`);
      }
      return;
    }

    if (tag === "ul" || tag === "ol") {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === "li")
        .map((li, idx) => {
          const text = (li.textContent ?? "").replace(/\s+/g, " ").trim();
          if (!text) return "";
          return tag === "ol" ? `${idx + 1}. ${text}` : `- ${text}`;
        })
        .filter(Boolean);
      if (items.length > 0) {
        blocks.push(items.join("\n"));
      }
      return;
    }

    if (tag === "p") {
      const text = (el.textContent ?? "")
        .replace(/\u00A0/g, " ")
        .replace(/[ \t]+/g, " ")
        .trim();
      if (text) blocks.push(text);
      return;
    }

    // Conteneurs génériques (div, section, body…)
    if (el.children.length > 0) {
      Array.from(el.children).forEach(walkElement);
    } else {
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) blocks.push(text);
    }
  };

  Array.from(doc.body.children).forEach(walkElement);
  return blocks.join("\n\n").trim();
}

async function extractDocxText(
  arrayBuffer: ArrayBuffer
): Promise<{ text: string; paragraphs: number }> {
  const mammothModule = await import("mammoth");
  const mammoth = mammothModule.default ?? mammothModule;

  // Privilégie convertToHtml pour conserver 100 % des tableaux (grille d'évaluation et PS)
  // avec séparation stricte par ligne et par colonne (`|`).
  let structuredText = "";
  try {
    const htmlRes = await mammoth.convertToHtml({ arrayBuffer });
    structuredText = convertDocxHtmlToStructuredText(htmlRes.value ?? "");
  } catch {
    structuredText = "";
  }

  let text = structuredText;
  if (!text) {
    const rawRes = await mammoth.extractRawText({ arrayBuffer });
    text = (rawRes.value ?? "").trim();
  }

  const paragraphs = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean).length;

  return { text, paragraphs };
}

function extractXmlTextNodes(xmlString: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, "application/xml");
  const blocks: string[] = [];

  // 1. Extraire d'abord les tableaux PowerPoint (<a:tbl>) avec séparation `|` par cellule
  const tables = Array.from(doc.getElementsByTagName("a:tbl"));
  const tableParagraphs = new Set<Element>();

  for (const tbl of tables) {
    const rows = Array.from(tbl.getElementsByTagName("a:tr"));
    const renderedRows: string[] = [];
    for (const tr of rows) {
      const cells = Array.from(tr.getElementsByTagName("a:tc")).map((tc) => {
        const ps = Array.from(tc.getElementsByTagName("a:p"));
        ps.forEach((p) => tableParagraphs.add(p));
        const cellLines = ps
          .map((p) =>
            Array.from(p.getElementsByTagName("a:t"))
              .map((t) => t.textContent ?? "")
              .join("")
              .trim()
          )
          .filter(Boolean);
        return normalizeCellInlineText(cellLines.join("\n"));
      });
      if (cells.some(Boolean)) {
        renderedRows.push(`| ${cells.join(" | ")} |`);
      }
    }
    if (renderedRows.length > 0) {
      blocks.push(renderedRows.join("\n"));
    }
  }

  // 2. Extraire tous les autres paragraphes (<a:p>) hors tableaux
  const paragraphs = Array.from(doc.getElementsByTagName("a:p"));
  const nonTableLines: string[] = [];

  for (const p of paragraphs) {
    if (tableParagraphs.has(p)) continue;
    const runs = Array.from(p.getElementsByTagName("a:t"));
    const line = runs
      .map((node) => node.textContent ?? "")
      .join("")
      .trim();
    if (line) nonTableLines.push(line);
  }

  if (nonTableLines.length > 0) {
    blocks.unshift(nonTableLines.join("\n"));
  }

  if (blocks.length > 0) {
    return blocks.join("\n\n").trim();
  }

  const allTextNodes = Array.from(doc.getElementsByTagName("a:t"));
  return allTextNodes
    .map((node) => node.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

async function extractPptxText(
  arrayBuffer: ArrayBuffer
): Promise<{ text: string; slides: number }> {
  const JSZipModule = await import("jszip");
  const JSZip = JSZipModule.default ?? JSZipModule;

  const zip = await JSZip.loadAsync(arrayBuffer);

  // Trie les diapositives par numéro (slide1.xml, slide2.xml, ..., slide10.xml)
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number.parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      const numB = Number.parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      return numA - numB;
    });

  const slideTexts: string[] = [];

  for (let i = 0; i < slideEntries.length; i++) {
    const entryName = slideEntries[i];
    const slideNum =
      Number.parseInt(entryName.match(/slide(\d+)\.xml/i)?.[1] ?? `${i + 1}`, 10);
    const xml = await zip.files[entryName].async("string");
    const slideBody = extractXmlTextNodes(xml);

    // Notes du présentateur éventuelles associées à la diapositive
    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let notesBody = "";
    if (zip.files[notesPath]) {
      const notesXml = await zip.files[notesPath].async("string");
      notesBody = extractXmlTextNodes(notesXml);
    }

    const combined = [
      slideBody,
      notesBody ? `[Notes présentateur]\n${notesBody}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    if (combined) {
      slideTexts.push(`--- Diapositive ${slideNum} ---\n${combined}`);
    }
  }

  return {
    text: slideTexts.join("\n\n"),
    slides: slideEntries.length,
  };
}

/**
 * Extrait intégralement le texte structuré (tableaux inclus avec séparateur `|`)
 * d'un fichier PDF, DOCX ou PPTX dans le navigateur sans envoi serveur.
 */
export async function extractDocumentTextLocally(
  file: File
): Promise<DocumentExtractionResult> {
  const fileType = detectSupportedFileType(file.name);
  if (!fileType) {
    throw new Error(
      "Format non pris en charge. Formats acceptés : PDF (.pdf), Word (.docx) et PowerPoint (.pptx)."
    );
  }

  const arrayBuffer = await file.arrayBuffer();

  if (fileType === "pdf") {
    const { text, pages } = await extractPdfText(arrayBuffer);
    if (!text.trim()) {
      throw new Error(
        "Aucun texte sélectionnable trouvé dans ce PDF (il s'agit peut-être d'un PDF scanné en image)."
      );
    }
    return {
      text,
      fileType,
      fileName: file.name,
      fileSizeBytes: file.size,
      unitCount: pages,
      unitLabel: pages > 1 ? "pages" : "page",
      charCount: text.length,
      extractedImages: [],
    };
  }

  if (fileType === "docx") {
    const [{ text, paragraphs }, extractedImages] = await Promise.all([
      extractDocxText(arrayBuffer),
      extractImagesFromZipBuffer(arrayBuffer, "docx"),
    ]);
    if (!text.trim()) {
      throw new Error(
        "Le document Word (.docx) ne contient aucun texte exploitable."
      );
    }
    return {
      text,
      fileType,
      fileName: file.name,
      fileSizeBytes: file.size,
      unitCount: paragraphs,
      unitLabel: paragraphs > 1 ? "lignes/blocs" : "bloc",
      charCount: text.length,
      extractedImages,
    };
  }

  const [{ text, slides }, extractedImages] = await Promise.all([
    extractPptxText(arrayBuffer),
    extractImagesFromZipBuffer(arrayBuffer, "pptx"),
  ]);
  if (!text.trim()) {
    throw new Error(
      "La présentation PowerPoint (.pptx) ne contient aucun texte exploitable."
    );
  }
  return {
    text,
    fileType,
    fileName: file.name,
    fileSizeBytes: file.size,
    unitCount: slides,
    unitLabel: slides > 1 ? "diapositives" : "diapositive",
    charCount: text.length,
    extractedImages,
  };
}
