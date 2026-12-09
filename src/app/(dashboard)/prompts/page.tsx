"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FilterX,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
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
  isNativePromptCategory,
  STARTER_MEDICAL_PROMPTS,
} from "@/lib/prompts/constants";
import { ECOS_GEMINI_PRIMARY_MODEL } from "@/lib/ecos/gemini-analyzer";
import { GROQ_PRIMARY_MODEL } from "@/lib/ai/provider";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { PromptCard } from "@/components/prompts/PromptCard";
import {
  PromptFormModal,
  type PromptFormPayload,
} from "@/components/prompts/PromptFormModal";
import { normalizeSearchText } from "@/lib/vr-production/sdd-referentiel";
import { cn } from "@/lib/utils";

function buildLocalStarterPrompts(): PromptLibraryItem[] {
  const now = new Date().toISOString();
  return STARTER_MEDICAL_PROMPTS.map((seed, idx) => ({
    ...seed,
    id: `starter-prompt-${idx + 1}`,
    created_by: null,
    created_by_name: "UniverESante VR",
    created_at: now,
    updated_at: now,
  }));
}

export default function PromptsPage() {
  const { user, profile, isAdmin, supabaseConfigured, isPreviewMode } =
    useAuth();
  const { effectiveProvider, settings: aiSettings } = useGeminiSettings();
  const activeAiBadge =
    effectiveProvider === "groq"
      ? `Groq · ${GROQ_PRIMARY_MODEL}`
      : `Google Gemini · ${aiSettings.model ?? ECOS_GEMINI_PRIMARY_MODEL}`;

  const [dbPrompts, setDbPrompts] = useState<PromptLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Filtres
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | PromptLibraryCategory
  >("all");
  const [competenceFilter, setCompetenceFilter] = useState<
    "all" | EcosCompetence
  >("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modales & Toast
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<PromptLibraryItem | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<PromptLibraryItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const currentCreatorName = useMemo(() => {
    const full = profile?.full_name?.trim();
    if (full) return full;
    if (profile?.email?.trim()) return profile.email.trim();
    if (user?.email?.trim()) return user.email.trim();
    return "Dr. Camille Laurent";
  }, [profile, user]);

  const fetchPrompts = useCallback(async () => {
    setFetchError(null);
    if (isPreviewMode || !supabaseConfigured) {
      setDbPrompts((prev) =>
        prev.length > 0 ? prev : buildLocalStarterPrompts()
      );
      setLoading(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("prompts_library")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        if (error.message.toLowerCase().includes("prompts_library")) {
          setFetchError(
            "La table `public.prompts_library` n'existe pas encore dans Supabase. Exécutez `supabase/migrations/006_clinical_media_and_prompts_library.sql` dans le SQL Editor (les 6 prompts officiels restent utilisables ci-dessous)."
          );
        } else {
          setFetchError(error.message);
        }
      } else {
        const normalized = ((data as PromptLibraryItem[]) ?? []).map((row) => ({
          ...row,
          category: normalizePromptCategory(row.category),
        }));
        setDbPrompts(normalized);
      }
    } finally {
      setLoading(false);
    }
  }, [isPreviewMode, supabaseConfigured]);

  useEffect(() => {
    void fetchPrompts();

    if (isPreviewMode || !supabaseConfigured) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel("univeresante-prompts-library-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "prompts_library" },
        () => {
          void fetchPrompts();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchPrompts, isPreviewMode, supabaseConfigured]);

  // Affiche les prompts enregistrés en base (hors anciennes catégories retirées) ;
  // si la table est vide, affiche les prompts officiels prêts à tester !
  const displayedPrompts = useMemo(() => {
    const activeDbPrompts = dbPrompts.filter(
      (p) => !isRemovedPromptCategory(p.category)
    );
    if (activeDbPrompts.length > 0) return activeDbPrompts;
    return buildLocalStarterPrompts();
  }, [dbPrompts]);

  // Agrégation dynamique : catégories natives + catégories personnalisées (hors catégories retirées)
  const allCategories = useMemo(() => {
    const customSet = new Map<string, string>();
    displayedPrompts.forEach((p) => {
      const cat = normalizePromptCategory(p.category);
      if (!isNativePromptCategory(cat) && !isRemovedPromptCategory(cat)) {
        const key = cat.toLowerCase();
        if (!customSet.has(key)) {
          customSet.set(key, cat);
        }
      }
    });
    const sortedCustom = Array.from(customSet.values()).sort((a, b) =>
      a.localeCompare(b, "fr", { sensitivity: "base" })
    );
    return [...PROMPT_LIBRARY_CATEGORIES, ...sortedCustom];
  }, [displayedPrompts]);

  // Réinitialise le filtre si une catégorie personnalisée est supprimée avec son dernier prompt
  useEffect(() => {
    if (
      categoryFilter !== "all" &&
      !allCategories.some(
        (cat) => cat.toLowerCase() === categoryFilter.toLowerCase()
      )
    ) {
      setCategoryFilter("all");
    }
  }, [allCategories, categoryFilter]);

  const isShowingLocalFallback =
    !isPreviewMode && supabaseConfigured && !loading && dbPrompts.length === 0;

  const filteredPrompts = useMemo(() => {
    const norm = normalizeSearchText(searchQuery);
    return displayedPrompts.filter((p) => {
      if (
        categoryFilter !== "all" &&
        normalizePromptCategory(p.category).toLowerCase() !==
          categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        competenceFilter !== "all" &&
        !(p.competence_tags ?? []).includes(competenceFilter)
      ) {
        return false;
      }
      if (norm) {
        const haystack = normalizeSearchText(
          [
            p.title,
            p.description,
            p.category,
            p.prompt_content,
            ...(p.competence_tags ?? []),
            ...(p.variables ?? []),
          ].join(" ")
        );
        if (!haystack.includes(norm)) return false;
      }
      return true;
    });
  }, [displayedPrompts, categoryFilter, competenceFilter, searchQuery]);

  const handleSavePrompt = async (
    payload: PromptFormPayload,
    editingId?: string
  ): Promise<string | null> => {
    if (!isAdmin) return "Action réservée aux administrateurs.";
    if (isPreviewMode || !supabaseConfigured) {
      const now = new Date().toISOString();
      if (editingId) {
        setDbPrompts((prev) =>
          prev.map((p) =>
            p.id === editingId ? { ...p, ...payload, updated_at: now } : p
          )
        );
        showToast("success", "Prompt mis à jour (aperçu local).");
      } else {
        const created: PromptLibraryItem = {
          ...payload,
          id: `preview-prompt-${Date.now()}`,
          is_official: false,
          usage_count: 0,
          created_by: "preview-local-user",
          created_by_name: currentCreatorName,
          created_at: now,
          updated_at: now,
        };
        setDbPrompts((prev) => [created, ...prev]);
        showToast("success", "Prompt ajouté à la bibliothèque (aperçu local).");
      }
      return null;
    }

    const supabase = createClient();
    if (!supabase) return "Client Supabase indisponible.";

    if (editingId && !editingId.startsWith("starter-prompt-")) {
      const { data, error } = await supabase
        .from("prompts_library")
        .update(payload)
        .eq("id", editingId)
        .select("*")
        .single();

      if (error) {
        if (error.message.toLowerCase().includes("prompts_library_category_check")) {
          return "Pour autoriser les catégories personnalisées dans Supabase, exécutez la migration `supabase/migrations/007_dynamic_prompt_categories.sql` dans le SQL Editor.";
        }
        return error.message;
      }
      if (data) {
        const normalizedRow = {
          ...(data as PromptLibraryItem),
          category: normalizePromptCategory((data as PromptLibraryItem).category),
        };
        setDbPrompts((prev) =>
          prev.map((p) => (p.id === editingId ? normalizedRow : p))
        );
      }
      showToast("success", "Prompt mis à jour dans Supabase.");
      return null;
    }

    const { data, error } = await supabase
      .from("prompts_library")
      .insert({
        ...payload,
        is_official: false,
        created_by: user?.id ?? null,
        created_by_name: currentCreatorName,
      })
      .select("*")
      .single();

    if (error) {
      if (error.message.toLowerCase().includes("prompts_library_category_check")) {
        return "Pour enregistrer une catégorie personnalisée dans Supabase, exécutez la migration `supabase/migrations/007_dynamic_prompt_categories.sql` dans le SQL Editor.";
      }
      return error.message;
    }
    if (data) {
      const normalizedRow = {
        ...(data as PromptLibraryItem),
        category: normalizePromptCategory((data as PromptLibraryItem).category),
      };
      setDbPrompts((prev) => [normalizedRow, ...prev]);
    }
    showToast(
      "success",
      `Prompt enregistré dans la catégorie « ${payload.category} » !`
    );
    return null;
  };

  const handleSeedStarterPrompts = async () => {
    if (!isAdmin) return;
    const supabase = createClient();
    if (!supabase) return;
    setSeeding(true);

    try {
      const rows = STARTER_MEDICAL_PROMPTS.map((seed) => ({
        ...seed,
        created_by: user?.id ?? null,
        created_by_name: "UniverESante VR",
      }));

      const { data, error } = await supabase
        .from("prompts_library")
        .insert(rows)
        .select("*");

      if (error) {
        showToast("error", `Impossible d'importer : ${error.message}`);
        return;
      }

      if (data) {
        setDbPrompts(data as PromptLibraryItem[]);
      }
      showToast(
        "success",
        `${STARTER_MEDICAL_PROMPTS.length} prompts modèles officiels importés dans public.prompts_library !`
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!isAdmin || !deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);

    try {
      if (
        isPreviewMode ||
        !supabaseConfigured ||
        target.id.startsWith("starter-prompt-")
      ) {
        setDbPrompts((prev) => prev.filter((p) => p.id !== target.id));
        setDeleteTarget(null);
        showToast("success", "Prompt supprimé.");
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      const { error } = await supabase
        .from("prompts_library")
        .delete()
        .eq("id", target.id);

      if (error) {
        showToast("error", `Erreur suppression : ${error.message}`);
        return;
      }

      setDbPrompts((prev) => prev.filter((p) => p.id !== target.id));
      setDeleteTarget(null);
      showToast("success", "Prompt supprimé de Supabase.");
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters =
    categoryFilter !== "all" ||
    competenceFilter !== "all" ||
    Boolean(searchQuery.trim());

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div
          role={toast.type === "success" ? "status" : "alert"}
          className={cn(
            "fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-soft backdrop-blur-md",
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50/95 text-emerald-800"
              : "border-red-200 bg-red-50/95 text-red-700"
          )}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* En-tête & Actions */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-soft lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00A3E0]/25 bg-[#EEF9FE] px-3 py-0.5 text-[11px] font-semibold text-[#0369A1]">
              <Sparkles className="h-3.5 w-3.5 text-[#00A3E0]" />
              Promptothèque IA · {activeAiBadge}
            </span>
          </div>
          <h2 className="mt-2 font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0B1E36]">
            Répertoire de Prompts Pédagogiques ECOS &amp; VR
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-[#64748B]">
            Copiez en un clic, injectez vos variables cliniques{" "}
            <code className="rounded bg-[#FDF2F6] px-1.5 py-0.5 font-mono text-[11px] text-[#8B0E3E]">
              [SDD: 4 - Douleur abdominale]
            </code>{" "}
            et testez vos prompts directement via Groq ou Google Gemini (bascule
            automatique).
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            {isShowingLocalFallback && !fetchError && (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedStarterPrompts()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1E36] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]/50 disabled:opacity-60"
              >
                {seeding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00A3E0]" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#8B0E3E]" />
                )}
                Importer les {STARTER_MEDICAL_PROMPTS.length} prompts dans Supabase
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingPrompt(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
            >
              <Plus className="h-4 w-4" />
              Nouveau prompt
            </button>
          </div>
        )}
      </section>

      {fetchError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Filtres dynamiques : catégories natives + catégories personnalisées en base */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition",
              categoryFilter === "all"
                ? "bg-[#0B1E36] text-white shadow-sm"
                : "bg-[#F8FAFC] text-[#475569] ring-1 ring-[#E2E8F0] hover:bg-white hover:text-[#0B1E36]"
            )}
          >
            Toutes les catégories ({displayedPrompts.length})
          </button>

          {allCategories.map((cat) => {
            const count = displayedPrompts.filter(
              (p) =>
                normalizePromptCategory(p.category).toLowerCase() ===
                cat.toLowerCase()
            ).length;
            const active =
              categoryFilter !== "all" &&
              categoryFilter.toLowerCase() === cat.toLowerCase();
            const isCustom = !isNativePromptCategory(cat);

            return (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  setCategoryFilter((prev) =>
                    prev.toLowerCase() === cat.toLowerCase() ? "all" : cat
                  )
                }
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                  active
                    ? "bg-[#0B1E36] text-white shadow-sm ring-1 ring-[#00A3E0]/60"
                    : isCustom
                    ? "bg-[#0B1E36]/[0.06] text-[#0B1E36] ring-1 ring-[#00A3E0]/50 hover:bg-[#EEF9FE]"
                    : "bg-[#F8FAFC] text-[#475569] ring-1 ring-[#E2E8F0] hover:bg-white hover:text-[#0B1E36]"
                )}
              >
                {isCustom && (
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      active ? "bg-[#38BDF8]" : "bg-[#00A3E0]"
                    )}
                  />
                )}
                <span>{cat}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px]",
                    active
                      ? "bg-white/20 text-white"
                      : isCustom
                      ? "bg-white text-[#0369A1]"
                      : "bg-white text-[#64748B]"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-7">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un prompt, une variable ([SDD]…), un mot-clé…"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-10 pr-3 text-sm text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00A3E0]/20"
            />
          </div>

          <div className="flex gap-2 md:col-span-5">
            <select
              aria-label="Filtrer par compétence ECOS"
              value={competenceFilter}
              onChange={(e) =>
                setCompetenceFilter(e.target.value as "all" | EcosCompetence)
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1E36] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
            >
              <option value="all">Toutes les compétences ECOS</option>
              {ECOS_COMPETENCES.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setCompetenceFilter("all");
                  setSearchQuery("");
                }}
                title="Réinitialiser les filtres"
                className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#475569] hover:bg-white hover:text-[#0B1E36]"
              >
                <FilterX className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Liste / Grille de fiches de prompts */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white py-16 shadow-card">
          <Loader2 className="h-6 w-6 animate-spin text-[#00A3E0]" />
          <p className="mt-2.5 text-sm text-[#64748B]">
            Chargement de la Promptothèque IA…
          </p>
        </div>
      ) : filteredPrompts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center shadow-card">
          <Sparkles className="h-8 w-8 text-[#94A3B8]" />
          <h3 className="mt-3 font-display text-base font-bold text-[#0B1E36]">
            Aucun prompt ne correspond à vos critères
          </h3>
          <p className="mt-1 text-xs text-[#64748B]">
            Modifiez vos filtres ou créez un nouveau prompt pédagogique adapté à
            votre spécialité.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {filteredPrompts.map((prompt) => {
            const canManage =
              isAdmin && !prompt.id.startsWith("starter-prompt-");

            return (
              <PromptCard
                key={prompt.id}
                prompt={prompt}
                canManage={canManage}
                onEdit={(p) => {
                  if (!isAdmin) return;
                  setEditingPrompt(p);
                  setModalOpen(true);
                }}
                onDelete={(p) => {
                  if (isAdmin) setDeleteTarget(p);
                }}
                onCopied={(title) =>
                  showToast("success", `Prompt « ${title} » copié dans le presse-papiers !`)
                }
              />
            );
          })}
        </section>
      )}

      {/* Modal création / édition de prompt (Admin uniquement) */}
      {isAdmin && (
        <PromptFormModal
          open={modalOpen}
          editingPrompt={editingPrompt}
          availableCategories={allCategories}
          onClose={() => {
            setModalOpen(false);
            setEditingPrompt(null);
          }}
          onSubmit={handleSavePrompt}
        />
      )}

      {/* Confirmation suppression (Admin uniquement) */}
      {isAdmin && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF2F6] text-[#8B0E3E]">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1E36]">
                  Supprimer ce prompt ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Vous allez supprimer définitivement{" "}
                  <strong className="font-semibold text-[#0B1E36]">
                    « {deleteTarget.title} »
                  </strong>{" "}
                  de la Promptothèque IA.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
