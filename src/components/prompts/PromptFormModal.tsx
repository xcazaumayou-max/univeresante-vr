"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  FolderPlus,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import {
  ECOS_COMPETENCES,
  isRemovedPromptCategory,
  normalizePromptCategory,
  PROMPT_LIBRARY_CATEGORIES,
  type EcosCompetence,
  type PromptLibraryCategory,
  type PromptLibraryItem,
} from "@/types/database";
import {
  extractPromptVariables,
  getPromptCategoryMeta,
  isNativePromptCategory,
  QUICK_VARIABLE_PRESETS,
} from "@/lib/prompts/constants";
import { ECOS_GEMINI_PRIMARY_MODEL } from "@/lib/ecos/gemini-analyzer";

const CREATE_NEW_CATEGORY_VALUE = "__create_new__";

export interface PromptFormPayload {
  title: string;
  description: string;
  category: PromptLibraryCategory;
  prompt_content: string;
  competence_tags: EcosCompetence[];
  variables: string[];
  recommended_model: string;
  is_public: boolean;
}

interface PromptFormModalProps {
  open: boolean;
  editingPrompt: PromptLibraryItem | null;
  availableCategories: string[];
  onClose: () => void;
  onSubmit: (
    payload: PromptFormPayload,
    editingId?: string
  ) => Promise<string | null>;
}

export function PromptFormModal({
  open,
  editingPrompt,
  availableCategories,
  onClose,
  onSubmit,
}: PromptFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(
    PROMPT_LIBRARY_CATEGORIES[0]
  );
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [promptContent, setPromptContent] = useState("");
  const [competenceTags, setCompetenceTags] = useState<EcosCompetence[]>([]);
  const [isPublic, setIsPublic] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const existingCustomCategories = useMemo(
    () =>
      availableCategories.filter(
        (cat) =>
          !isNativePromptCategory(cat) &&
          !isRemovedPromptCategory(cat) &&
          cat.trim().length > 0
      ),
    [availableCategories]
  );

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setIsCreatingCategory(false);
    setNewCategoryName("");

    if (editingPrompt) {
      setTitle(editingPrompt.title);
      setDescription(editingPrompt.description);
      setCategory(
        isRemovedPromptCategory(editingPrompt.category)
          ? PROMPT_LIBRARY_CATEGORIES[0]
          : normalizePromptCategory(editingPrompt.category)
      );
      setPromptContent(editingPrompt.prompt_content);
      setCompetenceTags(
        (editingPrompt.competence_tags ?? []).filter((t): t is EcosCompetence =>
          (ECOS_COMPETENCES as readonly string[]).includes(t)
        )
      );
      setIsPublic(editingPrompt.is_public);
    } else {
      setTitle("");
      setDescription("");
      setCategory(PROMPT_LIBRARY_CATEGORIES[0]);
      setPromptContent("");
      setCompetenceTags(["Stratégie diagnostique"]);
      setIsPublic(true);
    }
  }, [open, editingPrompt]);

  const detectedVariables = useMemo(
    () => extractPromptVariables(promptContent),
    [promptContent]
  );

  if (!open) return null;

  const insertVariable = (token: string) => {
    setPromptContent((prev) =>
      prev.endsWith(" ") || prev.length === 0
        ? `${prev}${token}`
        : `${prev} ${token}`
    );
  };

  const toggleTag = (comp: EcosCompetence) => {
    setCompetenceTags((prev) =>
      prev.includes(comp) ? prev.filter((c) => c !== comp) : [...prev, comp]
    );
  };

  const handleCategorySelectChange = (value: string) => {
    if (value === CREATE_NEW_CATEGORY_VALUE) {
      setIsCreatingCategory(true);
      setErrorMsg(null);
    } else {
      setIsCreatingCategory(false);
      setCategory(value);
      setNewCategoryName("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let resolvedCategory = category.trim();

    if (isCreatingCategory) {
      const cleanedNew = newCategoryName.trim().replace(/\s+/g, " ");
      if (!cleanedNew) {
        setErrorMsg("Veuillez saisir l'intitulé de la nouvelle catégorie.");
        return;
      }
      if (cleanedNew.length > 80) {
        setErrorMsg(
          "L'intitulé de la catégorie ne doit pas dépasser 80 caractères."
        );
        return;
      }
      if (isRemovedPromptCategory(cleanedNew)) {
        setErrorMsg(
          "Cette catégorie a été retirée de la Promptothèque. Veuillez choisir un autre intitulé."
        );
        return;
      }
      // Réutilise la casse existante si la catégorie existe déjà (insensible à la casse)
      const existingMatch = availableCategories.find(
        (c) => c.toLowerCase() === cleanedNew.toLowerCase()
      );
      resolvedCategory = existingMatch ?? normalizePromptCategory(cleanedNew);
    }

    if (!title.trim() || !description.trim() || !promptContent.trim()) {
      setErrorMsg(
        "Le titre, la description et le contenu du prompt sont obligatoires."
      );
      return;
    }

    setSubmitting(true);
    try {
      const err = await onSubmit(
        {
          title: title.trim(),
          description: description.trim(),
          category: resolvedCategory,
          prompt_content: promptContent.trim(),
          competence_tags: competenceTags,
          variables: detectedVariables,
          recommended_model: ECOS_GEMINI_PRIMARY_MODEL,
          is_public: isPublic,
        },
        editingPrompt?.id
      );
      if (err) {
        setErrorMsg(err);
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const previewBadgeMeta = getPromptCategoryMeta(
    newCategoryName.trim() || "Nouvelle catégorie"
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-modal-title"
    >
      <div
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0B1E36] px-6 py-4 text-white">
          <div>
            <h2
              id="prompt-modal-title"
              className="font-display text-lg font-bold text-white"
            >
              {editingPrompt
                ? "Modifier le prompt pédagogique"
                : "Créer un prompt personnalisé"}
            </h2>
            <p className="text-xs text-slate-300">
              Enregistré dans{" "}
              <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-[#38BDF8]">
                public.prompts_library
              </code>{" "}
              avec catégories dynamiques et variables{" "}
              <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-[#38BDF8]">
                [Variable]
              </code>
              .
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="rounded-xl border border-white/15 bg-white/10 p-2 text-slate-200 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#8B0E3E]/25 bg-[#FDF2F6] px-3.5 py-2.5 text-xs text-[#8B0E3E]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#8B0E3E]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
                Titre du prompt *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex : Générateur de débriefing VR post-ECOS"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="promptCategorySelect"
                  className="text-xs font-semibold text-[#0B1E36]"
                >
                  Catégorie *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingCategory((prev) => !prev);
                    setErrorMsg(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00A3E0] transition hover:text-[#0284C7]"
                >
                  {isCreatingCategory ? (
                    <>Choisir existante</>
                  ) : (
                    <>
                      <Plus className="h-3 w-3" />
                      Nouvelle catégorie
                    </>
                  )}
                </button>
              </div>
              <select
                id="promptCategorySelect"
                value={
                  isCreatingCategory ? CREATE_NEW_CATEGORY_VALUE : category
                }
                onChange={(e) => handleCategorySelectChange(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              >
                <optgroup label="Catégories par défaut">
                  {PROMPT_LIBRARY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>

                {existingCustomCategories.length > 0 && (
                  <optgroup label="Catégories personnalisées">
                    {existingCustomCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </optgroup>
                )}

                <option value={CREATE_NEW_CATEGORY_VALUE}>
                  + Créer une nouvelle catégorie
                </option>
              </select>
            </div>
          </div>

          {/* Champ dynamique de création d'une nouvelle catégorie */}
          {isCreatingCategory && (
            <div className="rounded-xl border border-[#00A3E0]/45 bg-gradient-to-r from-[#EEF9FE]/75 via-white to-[#0B1E36]/[0.03] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="newCategoryInput"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1E36]"
                >
                  <FolderPlus className="h-4 w-4 text-[#00A3E0]" />
                  Intitulé de la nouvelle catégorie *
                </label>
                {newCategoryName.trim() && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${previewBadgeMeta.badgeClass}`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#00A3E0]" />
                    {newCategoryName.trim()}
                  </span>
                )}
              </div>

              <input
                id="newCategoryInput"
                type="text"
                autoFocus
                maxLength={80}
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Ex : Débriefing simulation, Communication interprofessionnelle, Éthique clinique…"
                className="w-full rounded-xl border border-[#00A3E0]/50 bg-white px-3.5 py-2 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
              />

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#64748B]">
                <Tag className="h-3 w-3 text-[#00A3E0]" />
                <span>Suggestions rapides :</span>
                {[
                  "Débriefing simulation",
                  "Communication interprofessionnelle",
                  "Éthique clinique",
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setNewCategoryName(suggestion)}
                    className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 font-medium text-[#0B1E36] transition hover:border-[#00A3E0] hover:text-[#0369A1]"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
              Description courte *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="À quoi sert ce prompt pédagogique et dans quel contexte l'utiliser ?"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#0B1E36]">
                Contenu du prompt *
              </label>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] text-[#64748B]">Insérer :</span>
                {QUICK_VARIABLE_PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => insertVariable(v)}
                    className="rounded-md bg-[#FDF2F6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#8B0E3E] hover:bg-[#FCE7F0]"
                  >
                    + {v}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={6}
              required
              value={promptContent}
              onChange={(e) => setPromptContent(e.target.value)}
              placeholder="Utilisez des crochets pour les variables modifiables : ex. « Conçois une station ECOS sur [SDD: 4 - Douleur abdominale] pour [Niveau: DFASM2] avec [Rôle patient: Anxieux]… »"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />

            {detectedVariables.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
                <Sparkles className="h-3.5 w-3.5 text-[#00A3E0]" />
                <span>Variables détectées :</span>
                {detectedVariables.map((v) => (
                  <span
                    key={v}
                    className="rounded bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25"
                  >
                    [{v}]
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Tags de compétences */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#0B1E36]">
              Tags de compétences ECOS
            </span>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
              {ECOS_COMPETENCES.map((comp) => {
                const selected = competenceTags.includes(comp);
                return (
                  <button
                    key={comp}
                    type="button"
                    onClick={() => toggleTag(comp)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "bg-[#00A3E0] text-white shadow-sm"
                        : "bg-white text-[#475569] ring-1 ring-[#E2E8F0] hover:text-[#0B1E36]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                    {comp}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#0B1E36]">
            <span>Partager ce prompt avec toute l&apos;équipe pédagogique</span>
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="h-4 w-4 accent-[#00A3E0]"
            />
          </label>

          <div className="flex justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {editingPrompt ? "Mettre à jour" : "Enregistrer le prompt"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
