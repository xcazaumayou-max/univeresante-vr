"use client";

export type SupportedDocumentType = "pdf" | "docx" | "pptx";

export interface DocumentExtractionResult {
  text: string;
  fileType: SupportedDocumentType;
  fileName: string;
  fileSizeBytes: number;
  unitCount: number; // nombre de pages (PDF), de diapos (PPTX) ou de paragraphes (DOCX)
  unitLabel: string;
  charCount: number;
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
    const lines = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (lines) {
      pageTexts.push(`--- Page ${pageNum} ---\n${lines}`);
    }
  }

  return {
    text: pageTexts.join("\n\n"),
    pages: pdf.numPages,
  };
}

async function extractDocxText(
  arrayBuffer: ArrayBuffer
): Promise<{ text: string; paragraphs: number }> {
  const mammothModule = await import("mammoth");
  const mammoth = mammothModule.default ?? mammothModule;
  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = (result.value ?? "").trim();
  const paragraphs = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean).length;

  return { text, paragraphs };
}

function extractXmlTextNodes(xmlString: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, "application/xml");

  // Extraire tous les nœuds texte PowerPoint (<a:t>) par paragraphe (<a:p>)
  const paragraphs = Array.from(doc.getElementsByTagName("a:p"));
  if (paragraphs.length > 0) {
    return paragraphs
      .map((p) => {
        const runs = Array.from(p.getElementsByTagName("a:t"));
        return runs
          .map((node) => node.textContent ?? "")
          .join("")
          .trim();
      })
      .filter(Boolean)
      .join("\n");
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
      notesBody ? `[Notes présentateur] ${notesBody}` : "",
    ]
      .filter(Boolean)
      .join("\n");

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
 * Extrait intégralement le texte d'un fichier PDF, DOCX ou PPTX dans le navigateur
 * sans aucun envoi du fichier binaire vers un serveur (Zero-Cost).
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
    };
  }

  if (fileType === "docx") {
    const { text, paragraphs } = await extractDocxText(arrayBuffer);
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
      unitLabel: paragraphs > 1 ? "paragraphes" : "paragraphe",
      charCount: text.length,
    };
  }

  const { text, slides } = await extractPptxText(arrayBuffer);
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
  };
}
