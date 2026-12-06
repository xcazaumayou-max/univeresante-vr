"use client";

import React from "react";

interface MarkdownRendererProps {
  content: string;
}

/**
 * Rend le formatage inline : **gras**, *italique*, `code`.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0B1E36]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#EEF9FE] px-1 py-0.5 font-mono text-[11px] font-semibold text-[#0369A1]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#334155]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return (
    cells.length > 0 &&
    cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, "")))
  );
}

/**
 * Moteur de rendu Markdown sécurisé (100 % JSX React, zéro dangerouslySetInnerHTML)
 * conçu pour afficher proprement les cas ECOS, scripts patients, tableaux de notation et storyboards VR.
 */
export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      i++;
      continue;
    }

    // Bloc de code ```
    if (line.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-xl bg-[#0B1E36] p-3.5 font-mono text-[11px] leading-relaxed text-slate-100"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Ligne horizontale --- / ***
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(
        <hr key={`hr-${i}`} className="my-2 border-t border-[#E2E8F0]" />
      );
      i++;
      continue;
    }

    // Titres #, ##, ###, ####
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const titleText = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h3
            key={`h1-${i}`}
            className="border-b border-[#E2E8F0] pb-1.5 font-display text-sm font-bold text-[#0B1E36]"
          >
            {renderInline(titleText)}
          </h3>
        );
      } else if (level === 2) {
        blocks.push(
          <h4
            key={`h2-${i}`}
            className="mt-2 font-display text-[13px] font-bold text-[#0369A1]"
          >
            {renderInline(titleText)}
          </h4>
        );
      } else {
        blocks.push(
          <h5
            key={`h3-${i}`}
            className="mt-1.5 font-display text-xs font-bold text-[#8B0E3E]"
          >
            {renderInline(titleText)}
          </h5>
        );
      }
      i++;
      continue;
    }

    // Tableau Markdown
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        const rowLine = lines[i].trim();
        if (!rowLine) break;
        rows.push(splitTableRow(rowLine));
        i++;
      }

      blocks.push(
        <div
          key={`tbl-${i}`}
          className="overflow-x-auto rounded-xl border border-[#CBD5E1]"
        >
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className="bg-[#0B1E36] text-white">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="border-b border-[#122B4A] px-3 py-2 font-semibold"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] bg-white">
              {rows.map((cells, rIdx) => (
                <tr key={rIdx} className="even:bg-[#F8FAFC]">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-2 align-top text-[#334155]"
                    >
                      {renderInline(cells[cIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Citation >
    if (line.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="rounded-r-xl border-l-4 border-[#00A3E0] bg-[#EEF9FE]/60 px-3.5 py-2 text-xs italic text-[#0B1E36]"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInline(ql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Liste à puces (- ou *)
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#334155] marker:text-[#00A3E0]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Liste numérotée (1. 2. ...)
    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-[#334155] marker:font-semibold marker:text-[#0B1E36]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraphe standard (regroupe les lignes contiguës simples)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|```|>|-{3,}|\*{3,})/.test(
        lines[i].trim()
      ) &&
      !(
        lines[i].trim().includes("|") &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-xs leading-relaxed text-[#334155]">
        {renderInline(paraLines.join(" "))}
      </p>
    );
  }

  return <div className="space-y-2.5">{blocks}</div>;
}
