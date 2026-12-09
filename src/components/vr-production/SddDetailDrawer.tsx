"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Calendar,
  CalendarCheck2,
  Check,
  Clock,
  Cpu,
  Edit3,
  ExternalLink,
  Eye,
  FileSearch,
  Glasses,
  GraduationCap,
  Layers,
  ListChecks,
  Pencil,
  Stethoscope,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  getItemCompetences,
  getSddFamilyByNumber,
  type EcosCase,
  type EcosSdd,
  type ScenarioAssignment,
  type VrStatus,
} from "@/types/database";
import type { ProfileSummary } from "@/lib/vr-production/sdd-referentiel";
import { AssignmentBadges } from "@/components/assignments/AssignmentBadges";
import {
  formatValidationDateFr,
  getVrFormatLabel,
  getVrStageConfig,
  VR_PIPELINE_STAGES,
  VR_TOTAL_STEPS,
} from "@/lib/vr-production/constants";
import {
  VrPriorityBadge,
  VrStatusBadge,
} from "@/components/vr-production/VrStatusBadge";
import { EcosCaseViewerModal } from "@/components/vr-production/EcosCaseViewerModal";
import { cn } from "@/lib/utils";

interface SddDetailDrawerProps {
  item: EcosSdd | null;
  creatorName: string;
  linkedCases: EcosCase[];
  loadingCases: boolean;
  updatingStatus: boolean;
  readOnly?: boolean;
  assignments?: ScenarioAssignment[];
  profilesById?: Record<string, ProfileSummary>;
  currentUserId?: string | null;
  canAssign?: boolean;
  onOpenAssign?: (item: EcosSdd) => void;
  onClose: () => void;
  onEdit: (item: EcosSdd) => void;
  onClaim: (item: EcosSdd) => void;
  onDelete: (item: EcosSdd) => void;
  onChangeStatus: (
    item: EcosSdd,
    nextStatus: VrStatus
  ) => void;
  onEditValidationDate?: (item: EcosSdd) => void;
}

export function SddDetailDrawer({
  item,
  linkedCases,
  loadingCases,
  updatingStatus,
  readOnly = false,
  assignments = [],
  profilesById = {},
  currentUserId = null,
  canAssign = false,
  onOpenAssign,
  onClose,
  onEdit,
  onClaim,
  onDelete,
  onChangeStatus,
  onEditValidationDate,
}: SddDetailDrawerProps) {
  const [consultedEcosCase, setConsultedEcosCase] = useState<EcosCase | null>(
    null
  );

  // Réinitialise la consultation ECOS si la SDD affichée change ou se ferme
  useEffect(() => {
    setConsultedEcosCase(null);
  }, [item?.id]);

  useEffect(() => {
    if (!item || consultedEcosCase) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [item, consultedEcosCase, onClose]);

  if (!item) return null;

  const meta = item.metadata ?? {};
  const currentStep = getVrStageConfig(item.vr_status).step;
  const isUnassigned = item.vr_status === "non_selectionne";
  const formattedTargetDate = item.target_release_date
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(
        new Date(item.target_release_date)
      )
    : "Non planifiée";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sdd-drawer-title"
    >
      {/* Overlay */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
      />

      {/* Panneau latéral */}
      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl border-l border-[#E2E8F0]">
        {/* En-tête fixe */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-lg border border-[#00A3E0]/30 bg-[#EEF9FE] px-2.5 py-1 font-mono text-xs font-bold text-[#0369A1]">
                {item.code}
              </span>
              <VrPriorityBadge priority={item.vr_priority} />
              <VrStatusBadge status={item.vr_status} compact />
              {item.vr_status === "publie" &&
                (!readOnly && onEditValidationDate ? (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => onEditValidationDate(item)}
                    title="Modifier la date de validation sans changer le statut"
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <CalendarCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      {item.validation_date
                        ? `Validé le ${formatValidationDateFr(item.validation_date)}`
                        : "Définir date de validation"}
                    </span>
                    <Pencil className="h-3 w-3 opacity-70" />
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <CalendarCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      {item.validation_date
                        ? `Validé le ${formatValidationDateFr(item.validation_date)}`
                        : "Date de validation non renseignée"}
                    </span>
                  </span>
                ))}
            </div>

            <h2
              id="sdd-drawer-title"
              className="mt-3 font-display text-xl font-bold tracking-tight text-[#0B1E36]"
            >
              {item.title}
            </h2>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
                <span className="text-[#94A3B8]">Famille :</span>
                {item.famille ?? getSddFamilyByNumber(item.sdd_number)}
              </span>
              {getItemCompetences(item).map((comp) => (
                <span
                  key={comp}
                  className="inline-flex items-center gap-1 rounded-md border border-[#00A3E0]/30 bg-[#EEF9FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                >
                  {comp}
                </span>
              ))}
              {(item.specialties ?? []).map((spec) => (
                <span
                  key={spec}
                  className="rounded-md bg-[#0B1E36]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0B1E36]"
                >
                  {spec}
                </span>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              {isUnassigned && !readOnly ? (
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => onClaim(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Prendre en charge
                </button>
              ) : (
                item.created_at && (
                  <span className="text-xs text-[#64748B]">
                    Ajouté le{" "}
                    {new Intl.DateTimeFormat("fr-FR", {
                      dateStyle: "medium",
                    }).format(new Date(item.created_at))}
                  </span>
                )
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche"
            className="rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#0B1E36]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenu défilant */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Attributions du scénario (comptes inscrits & intervenants externes) */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              Personnes attribuées à ce scénario
            </h3>
            <AssignmentBadges
              assignments={assignments}
              profilesById={profilesById}
              currentUserId={currentUserId}
              canAssign={canAssign}
              onOpenAssign={onOpenAssign ? () => onOpenAssign(item) : undefined}
              maxVisible={12}
            />
          </section>

          {/* Stepper interactif du pipeline VR */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                {readOnly
                  ? "Pipeline de production VR (lecture seule)"
                  : "Pipeline de production VR (cliquez pour changer d'étape)"}
              </h3>
              <span className="text-xs font-bold text-[#00A3E0]">
                Étape {currentStep} / {VR_TOTAL_STEPS}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {VR_PIPELINE_STAGES.map((stage) => {
                const isCompleted = stage.step < currentStep;
                const isCurrent = stage.id === item.vr_status;

                return (
                  <button
                    key={stage.id}
                    type="button"
                    disabled={readOnly || updatingStatus}
                    onClick={() => !readOnly && onChangeStatus(item, stage.id)}
                    className={cn(
                      "flex flex-col items-start rounded-xl border p-2.5 text-left transition-all",
                      readOnly ? "cursor-default" : "disabled:opacity-60",
                      isCurrent
                        ? "border-[#00A3E0] bg-white ring-2 ring-[#00A3E0]/20 shadow-card"
                        : isCompleted
                        ? "border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50"
                        : "border-[#E2E8F0] bg-white/70 hover:border-[#CBD5E1] hover:bg-white"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white",
                        isCompleted
                          ? "bg-emerald-500"
                          : isCurrent
                          ? stage.progressBarClass
                          : "bg-slate-300"
                      )}
                    >
                      {isCompleted ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        stage.step
                      )}
                    </span>
                    <span
                      className={cn(
                        "mt-1.5 text-[11px] font-semibold leading-tight",
                        isCurrent
                          ? "text-[#0B1E36]"
                          : isCompleted
                          ? "text-emerald-800"
                          : "text-[#64748B]"
                      )}
                    >
                      {stage.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Objectif pédagogique d'immersion */}
          <section className="rounded-2xl border border-[#00A3E0]/25 bg-gradient-to-br from-[#EEF9FE]/80 via-white to-[#FDF2F6]/30 p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0369A1]">
              <GraduationCap className="h-4 w-4 text-[#00A3E0]" />
              Objectif pédagogique d&apos;immersion
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[#0B1E36]">
              {meta.pedagogical_objective?.trim() ? (
                meta.pedagogical_objective
              ) : (
                <span className="italic text-[#64748B]">
                  Aucun objectif pédagogique d&apos;immersion renseigné pour le
                  moment. Cliquez sur « Modifier » pour compléter cette fiche.
                </span>
              )}
            </p>
          </section>

          {/* Pitch clinique */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
              <Stethoscope className="h-4 w-4 text-[#8B0E3E]" />
              Pitch clinique du scénario
            </div>
            <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
              {item.vr_scenario_summary?.trim() ? (
                item.vr_scenario_summary
              ) : (
                <span className="italic text-[#94A3B8]">
                  Pitch clinique non encore rédigé.
                </span>
              )}
            </p>
          </section>

          {/* Prérequis */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
              <ListChecks className="h-4 w-4 text-[#00A3E0]" />
              Prérequis pédagogiques &amp; cliniques
            </div>
            <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
              {meta.prerequisites?.trim() ? (
                meta.prerequisites
              ) : (
                <span className="italic text-[#94A3B8]">
                  Aucun prérequis spécifié.
                </span>
              )}
            </p>
          </section>

          {/* Spécifications techniques VR */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
              <Glasses className="h-4 w-4 text-[#0B1E36]" />
              Spécifications de production VR
            </h3>

            <dl className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                  <Layers className="h-3.5 w-3.5 text-[#00A3E0]" />
                  Environnement / Décor
                </dt>
                <dd className="mt-1 text-xs font-semibold text-[#0B1E36]">
                  {item.vr_environment || "Non défini"}
                </dd>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                  <BookOpen className="h-3.5 w-3.5 text-[#8B0E3E]" />
                  Format de captation
                </dt>
                <dd className="mt-1 text-xs font-semibold text-[#0B1E36]">
                  {getVrFormatLabel(meta.vr_format)}
                </dd>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                  <Cpu className="h-3.5 w-3.5 text-[#00A3E0]" />
                  Casque cible &amp; Durée
                </dt>
                <dd className="mt-1 text-xs font-semibold text-[#0B1E36]">
                  {meta.target_headset || "Meta Quest / WebXR"}
                  {meta.estimated_duration_min
                    ? ` · ${meta.estimated_duration_min} min`
                    : ""}
                </dd>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                  <Calendar className="h-3.5 w-3.5 text-[#8B0E3E]" />
                  Date cible de déploiement
                </dt>
                <dd className="mt-1 text-xs font-semibold text-[#0B1E36]">
                  {formattedTargetDate}
                </dd>
              </div>

              {item.vr_status === "publie" && (
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div>
                    <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                      <CalendarCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                      Date de validation du scénario
                    </dt>
                    <dd className="mt-1 text-xs font-bold text-emerald-950">
                      {item.validation_date
                        ? `Validé le ${formatValidationDateFr(item.validation_date)}`
                        : "Non renseignée"}
                    </dd>
                  </div>
                  {!readOnly && onEditValidationDate && (
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => onEditValidationDate(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Modifier la date
                    </button>
                  )}
                </div>
              )}
            </dl>

            {item.vr_build_url && (
              <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-[#00A3E0]/30 bg-[#EEF9FE]/70 px-3.5 py-2.5">
                <span className="truncate text-xs font-medium text-[#0369A1]">
                  Build / Storyboard : {item.vr_build_url}
                </span>
                <a
                  href={item.vr_build_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/30 hover:bg-[#EEF9FE]"
                >
                  Ouvrir
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </section>

          {/* Cas ECOS associés */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
                <FileSearch className="h-4 w-4 text-[#00A3E0]" />
                Cas ECOS associés ({linkedCases.length})
              </div>
              <Link
                href="/ecos"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#00A3E0] hover:text-[#0284C7]"
              >
                Ouvrir la Base ECOS
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            {loadingCases ? (
              <p className="mt-3 text-xs text-[#64748B]">
                Recherche des cas ECOS associés dans Supabase…
              </p>
            ) : linkedCases.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs text-[#64748B]">
                Aucun cas ECOS n&apos;est encore rattaché à{" "}
                <strong className="font-semibold text-[#0B1E36]">
                  {item.code}
                </strong>
                . Les cas importés dans l&apos;onglet{" "}
                <Link
                  href="/ecos"
                  className="font-semibold text-[#00A3E0] underline-offset-2 hover:underline"
                >
                  Base ECOS &amp; Analyse
                </Link>{" "}
                associés à cette SDD apparaîtront automatiquement ici.
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {linkedCases.map((ecosCase) => (
                  <li
                    key={ecosCase.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0B1E36]">
                        {ecosCase.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                        <span>{ecosCase.specialty}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {ecosCase.duration_minutes} min
                        </span>
                        <span>·</span>
                        <span className="capitalize">
                          {ecosCase.difficulty}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConsultedEcosCase(ecosCase)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#00A3E0]/35 bg-white px-3 py-1.5 text-xs font-semibold text-[#0369A1] shadow-sm transition hover:border-[#00A3E0] hover:bg-[#EEF9FE] hover:text-[#0B1E36]"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#00A3E0]" />
                      Consulter l&apos;ECOS
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Pied de tiroir : Actions (Admin uniquement) */}
        {!readOnly && (
          <div className="flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
            <button
              type="button"
              onClick={() => onDelete(item)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B0E3E]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#8B0E3E] transition hover:bg-[#FDF2F6]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer
            </button>

            <button
              type="button"
              onClick={() => onEdit(item)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Modifier la fiche VR
            </button>
          </div>
        )}
      </div>

      {/* Panneau superposé de consultation complète d'une fiche ECOS (sans quitter la SDD) */}
      <EcosCaseViewerModal
        ecosCase={consultedEcosCase}
        sddCode={item.code}
        sddTitle={item.title}
        onClose={() => setConsultedEcosCase(null)}
      />
    </div>
  );
}
