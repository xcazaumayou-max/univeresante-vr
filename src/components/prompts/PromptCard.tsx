"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  normalizePromptCategory,
  type PromptLibraryItem,
} from "@/types/database";
import {
  getPromptCategoryMeta,
  getVariablePlaceholder,
  interpolatePrompt,
  parsePromptVariables,
  parseVariableTokenContent,
  runAiPromptTest,
} from "@/lib/prompts/constants";
import {
  formatAiModelBadge,
  GROQ_PRIMARY_MODEL,
  type AiExecutionMeta,
} from "@/lib/ai/provider";
import { AiFallbackNotice } from "@/components/ai/AiFallbackNotice";
import { ECOS_GEMINI_PRIMARY_MODEL } from "@/lib/ecos/gemini-analyzer";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { MarkdownRenderer } from "@/components/prompts/MarkdownRenderer";
import { cn } from "@/lib/utils";

interface PromptCardProps {
  prompt: PromptLibraryItem;
  canManage: boolean;
  onEdit: (prompt: PromptLibraryItem) => void;
  onDelete: (prompt: PromptLibraryItem) => void;
  onCopied?: (promptTitle: string) => void;
}

interface InlineEditablePromptProps {
  text: string;
  values: Record<string, string>;
  onChangeValue: (key: string, nextValue: string) => void;
}

/**
 * Affiche le corps du prompt avec chaque variable `[Clé: Valeur]` sous forme de badge
 * directement cliquable et modifiable en ligne.
 */
function InlineEditablePrompt({
  text,
  values,
  onChangeValue,
}: InlineEditablePromptProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const parts = text.split(/(\[[^\[\]\n]{1,90}\])/g);

  return (
    <div className="whitespace-pre-line text-xs leading-relaxed text-[#334155]">
      {parts.map((part, idx) => {
        if (/^\[[^\[\]\n]{1,90}\]$/.test(part)) {
          const { key, defaultValue } = parseVariableTokenContent(
            part.slice(1, -1)
          );
          const currentValue = values[key] ?? defaultValue;
          const isEditing = editingKey === `${idx}-${key}`;
          const isCustomized =
            values[key] !== undefined && values[key].trim() !== defaultValue;

          if (isEditing) {
            return (
              <span
                key={idx}
                className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-[#00A3E0] bg-white px-1.5 py-0.5 align-baseline shadow-sm ring-2 ring-[#00A3E0]/20"
              >
                <span className="font-mono text-[10px] font-bold text-[#8B0E3E]">
                  {key}:
                </span>
                <input
                  type="text"
                  autoFocus
                  value={currentValue}
                  onChange={(e) => onChangeValue(key, e.target.value)}
                  onBlur={() => setEditingKey(null)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") {
                      setEditingKey(null);
                    }
                  }}
                  placeholder={getVariablePlaceholder(key)}
                  className="w-40 bg-transparent font-mono text-[11px] font-semibold text-[#0B1E36] focus:outline-none"
                />
              </span>
            );
          }

          return (
            <button
              key={idx}
              type="button"
              onClick={() => setEditingKey(`${idx}-${key}`)}
              title={`Cliquez pour modifier la variable « ${key} »`}
              className={cn(
                "mx-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold transition align-baseline",
                isCustomized
                  ? "bg-[#00A3E0] text-white shadow-sm hover:bg-[#0284C7]"
                  : "bg-gradient-to-r from-[#EEF9FE] to-[#FDF2F6] text-[#8B0E3E] ring-1 ring-[#8B0E3E]/25 hover:ring-[#00A3E0]"
              )}
            >
              <span>
                [{key}
                {currentValue ? `: ${currentValue}` : ""}]
              </span>
              <Pencil className="h-2.5 w-2.5 opacity-75" />
            </button>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </div>
  );
}

export function PromptCard({
  prompt,
  canManage,
  onEdit,
  onDelete,
  onCopied,
}: PromptCardProps) {
  const { settings, isConfigured, effectiveProvider } = useGeminiSettings();
  const activeModelDisplay =
    effectiveProvider === "groq"
      ? `Groq · ${GROQ_PRIMARY_MODEL}`
      : `Google Gemini · ${settings.model ?? ECOS_GEMINI_PRIMARY_MODEL}`;

  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [testerOpen, setTesterOpen] = useState(false);
  const [variableValues, setVariableValues] = useState<Record<string, string>>(
    {}
  );
  const [runningTest, setRunningTest] = useState(false);
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testAiMeta, setTestAiMeta] = useState<AiExecutionMeta | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const parsedVariables = useMemo(() => {
    const fromText = parsePromptVariables(prompt.prompt_content);
    if (fromText.length > 0) return fromText;
    return (prompt.variables ?? []).map((v) => ({
      key: v,
      defaultValue: "",
      rawToken: `[${v}]`,
    }));
  }, [prompt.prompt_content, prompt.variables]);

  const normalizedCategory = normalizePromptCategory(prompt.category);
  const categoryMeta = getPromptCategoryMeta(normalizedCategory);

  const interpolated = useMemo(
    () => interpolatePrompt(prompt.prompt_content, variableValues),
    [prompt.prompt_content, variableValues]
  );

  const hasCustomValues = Object.values(variableValues).some((v) =>
    Boolean(v.trim())
  );

  const handleVariableChange = (key: string, nextValue: string) => {
    setVariableValues((prev) => ({
      ...prev,
      [key]: nextValue,
    }));
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(interpolated);
      setCopiedPrompt(true);
      onCopied?.(prompt.title);
      window.setTimeout(() => setCopiedPrompt(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleRunTest = async () => {
    setTestError(null);
    setTestOutput(null);
    setTestAiMeta(null);
    setRunningTest(true);

    try {
      const res = await runAiPromptTest({
        prompt: interpolated,
        provider: settings.provider,
        groqApiKey: settings.groqApiKey,
        geminiApiKey: settings.apiKey,
        geminiModel: settings.model,
      });
      setTestOutput(res.text);
      setTestAiMeta(res.aiMeta);
    } catch (err) {
      setTestError(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'exécution du prompt IA."
      );
    } finally {
      setRunningTest(false);
    }
  };

  const handleCopyOutput = async () => {
    if (!testOutput) return;
    try {
      await navigator.clipboard.writeText(testOutput);
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <article className="flex flex-col rounded-2xl border border-[#CBD5E1]/90 bg-white shadow-card transition-all hover:border-[#00A3E0]/60 hover:shadow-soft">
      {/* Corps principal de la fiche */}
      <div className="flex-1 p-5 space-y-3.5">
        {/* En-tête : Catégorie + Badges + Actions édition */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${categoryMeta.badgeClass}`}
            >
              {categoryMeta.isCustom && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#00A3E0]" />
              )}
              {normalizedCategory}
            </span>
            {prompt.is_official && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#475569] ring-1 ring-[#E2E8F0]">
                <Sparkles className="h-2.5 w-2.5 text-[#8B0E3E]" />
                Modèle UNIVEReSANTE
              </span>
            )}
          </div>

          {canManage && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onEdit(prompt)}
                title="Modifier ce prompt"
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#0B1E36]/10 hover:text-[#0B1E36]"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(prompt)}
                title="Supprimer ce prompt"
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#FDF2F6] hover:text-[#8B0E3E]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Titre & Description */}
        <div>
          <h3 className="font-display text-base font-bold text-[#0B1E36]">
            {prompt.title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
            {prompt.description}
          </p>
        </div>

        {/* Tags de compétences */}
        {(prompt.competence_tags ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {prompt.competence_tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-[#00A3E0]/25 bg-[#EEF9FE]/70 px-2 py-0.5 text-[10px] font-semibold text-[#0369A1]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Contenu du prompt avec badges de variables cliquables & modifiables */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2 text-[10px] font-medium text-[#64748B]">
            <span>
              Cliquez sur un badge{" "}
              <span className="font-mono font-semibold text-[#8B0E3E]">
                [Variable]
              </span>{" "}
              pour personnaliser en direct :
            </span>
            {hasCustomValues && (
              <button
                type="button"
                onClick={() => setVariableValues({})}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#00A3E0] hover:text-[#0284C7]"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Réinitialiser
              </button>
            )}
          </div>
          <InlineEditablePrompt
            text={prompt.prompt_content}
            values={variableValues}
            onChangeValue={handleVariableChange}
          />
        </div>

        {/* Résumé des badges de variables détectées */}
        {parsedVariables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
            <span className="font-medium">Variables :</span>
            {parsedVariables.map((v) => {
              const displayVal = variableValues[v.key]?.trim() || v.defaultValue;
              return (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => setTesterOpen(true)}
                  className="rounded-md bg-[#FDF2F6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#8B0E3E] ring-1 ring-[#8B0E3E]/20 transition hover:ring-[#00A3E0]"
                >
                  [{v.key}
                  {displayVal ? `: ${displayVal}` : ""}]
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Barre d'actions : Copier + Tester ce prompt */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC]/80 px-5 py-3">
        <span className="text-[11px] text-[#64748B]">
          {prompt.created_by_name
            ? `Par ${prompt.created_by_name}`
            : "UNIVEReSANTE VR"}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/60"
          >
            {copiedPrompt ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                <span className="text-emerald-700">Copié !</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#00A3E0]" />
                Copier le prompt
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTesterOpen((o) => !o)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
              testerOpen
                ? "bg-[#0B1E36] text-white"
                : "bg-gradient-to-r from-[#00A3E0] to-[#0284C7] text-white shadow-sm hover:shadow-glow"
            )}
          >
            <Play className="h-3 w-3" />
            Tester ce prompt
            {testerOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Zone rétractable : Banc de test direct IA (Groq / Gemini) + Rendu Markdown */}
      {testerOpen && (
        <div className="rounded-b-2xl border-t border-[#00A3E0]/25 bg-gradient-to-b from-[#EEF9FE]/60 via-[#F8FAFC] to-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0369A1]">
              <Sparkles className="h-3.5 w-3.5 text-[#00A3E0]" />
              Testeur IA en direct · {activeModelDisplay}
            </span>

            {!isConfigured && (
              <Link
                href="/parametres"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B0E3E] hover:underline"
              >
                <KeyRound className="h-3 w-3" />
                Configurer une clé IA (Groq / Gemini) →
              </Link>
            )}
          </div>

          {/* Champs de saisie pour chaque variable dynamique */}
          {parsedVariables.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {parsedVariables.map((variable) => (
                <div key={variable.key}>
                  <label className="mb-1 block text-[11px] font-semibold text-[#0B1E36]">
                    {variable.key}
                  </label>
                  <input
                    type="text"
                    value={variableValues[variable.key] ?? variable.defaultValue}
                    onChange={(e) =>
                      handleVariableChange(variable.key, e.target.value)
                    }
                    placeholder={
                      variable.defaultValue ||
                      getVariablePlaceholder(variable.key)
                    }
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#64748B]">
              IA active : <code className="font-mono text-[#0B1E36]">{activeModelDisplay}</code>
            </span>
            <button
              type="button"
              disabled={runningTest || !isConfigured}
              onClick={() => void handleRunTest()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50"
            >
              {runningTest ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Exécution en cours…
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Exécuter
                </>
              )}
            </button>
          </div>

          {testError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#8B0E3E]/25 bg-[#FDF2F6] px-3.5 py-2.5 text-xs text-[#8B0E3E]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#8B0E3E]" />
              <span>{testError}</span>
            </div>
          )}

          {testOutput && (
            <div className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-card">
              <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#0B1E36] px-4 py-2.5 text-white">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                  <Sparkles className="h-3.5 w-3.5 text-[#38BDF8]" />
                  Réponse générée (Markdown)
                  {testAiMeta && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-normal text-[#38BDF8]">
                      {formatAiModelBadge(testAiMeta)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyOutput()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#00A3E0]"
                >
                  {copiedOutput ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-300" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copier Markdown
                    </>
                  )}
                </button>
              </div>
              {testAiMeta?.fallbackUsed && (
                <div className="border-b border-amber-200/80 bg-amber-50/40 px-4 py-2.5">
                  <AiFallbackNotice meta={testAiMeta} />
                </div>
              )}
              <div className="max-h-96 overflow-y-auto p-4">
                <MarkdownRenderer content={testOutput} />
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
