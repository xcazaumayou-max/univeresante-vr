"use client";

import React, { useState } from "react";
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Glasses,
  GripVertical,
  Link2,
  Pencil,
  UserPlus,
} from "lucide-react";
import {
  getItemCompetences,
  type EcosSdd,
  type ScenarioAssignment,
  type VrStatus,
} from "@/types/database";
import type { ProfileSummary } from "@/lib/vr-production/sdd-referentiel";
import { AssignmentBadges } from "@/components/assignments/AssignmentBadges";
import {
  formatValidationDateFr,
  VR_PIPELINE_STAGES,
} from "@/lib/vr-production/constants";
import { VrPriorityBadge } from "@/components/vr-production/VrStatusBadge";
import { cn } from "@/lib/utils";

interface VrKanbanBoardProps {
  items: EcosSdd[];
  linkedEcosCountBySdd: Record<string, number>;
  getCreatorName: (item: EcosSdd) => string;
  onSelect: (item: EcosSdd) => void;
  onEdit: (item: EcosSdd) => void;
  onClaim: (item: EcosSdd) => void;
  onMoveStage: (item: EcosSdd, nextStatus: Exclude<VrStatus, "archive">) => void;
  onEditValidationDate?: (item: EcosSdd) => void;
  updatingId: string | null;
  readOnly?: boolean;
  assignmentsByScenarioId?: Record<string, ScenarioAssignment[]>;
  profilesById?: Record<string, ProfileSummary>;
  currentUserId?: string | null;
  canAssign?: boolean;
  onOpenAssign?: (item: EcosSdd) => void;
}

export function VrKanbanBoard({
  items,
  linkedEcosCountBySdd,
  onSelect,
  onEdit,
  onClaim,
  onMoveStage,
  onEditValidationDate,
  updatingId,
  readOnly = false,
  assignmentsByScenarioId = {},
  profilesById = {},
  currentUserId = null,
  canAssign = false,
  onOpenAssign,
}: VrKanbanBoardProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [visibleLimitByStage, setVisibleLimitByStage] = useState<
    Record<string, number>
  >({});

  const getStageLimit = (stageId: string) => visibleLimitByStage[stageId] ?? 25;

  const handleDragStart = (e: React.DragEvent, id: string) => {
    if (readOnly) {
      e.preventDefault();
      return;
    }
    setDraggedId(id);
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (
    e: React.DragEvent,
    targetStage: Exclude<VrStatus, "archive">
  ) => {
    e.preventDefault();
    if (readOnly) return;
    const id = e.dataTransfer.getData("text/plain") || draggedId;
    setDraggedId(null);
    setDragOverStage(null);

    if (!id) return;
    const item = items.find((row) => row.id === id);
    if (!item || item.vr_status === targetStage) return;
    onMoveStage(item, targetStage);
  };

  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[1440px] grid-cols-6 gap-3.5">
        {VR_PIPELINE_STAGES.map((stage, stageIndex) => {
          const columnItems = items.filter(
            (item) => item.vr_status === stage.id
          );
          const stageLimit = getStageLimit(stage.id);
          const visibleItems = columnItems.slice(0, stageLimit);
          const remainingCount = columnItems.length - visibleItems.length;
          const isDropTarget = dragOverStage === stage.id;
          const isUnassignedColumn = stage.id === "non_selectionne";

          return (
            <div
              key={stage.id}
              onDragOver={(e) => {
                if (readOnly) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverStage !== stage.id) setDragOverStage(stage.id);
              }}
              onDragLeave={() => {
                if (readOnly) return;
                if (dragOverStage === stage.id) setDragOverStage(null);
              }}
              onDrop={(e) => {
                if (readOnly) return;
                handleDrop(e, stage.id);
              }}
              className={cn(
                "flex min-h-[480px] flex-col rounded-2xl border transition-all",
                isUnassignedColumn
                  ? "border-dashed border-[#CBD5E1] bg-slate-50/90"
                  : "border-[#E2E8F0] bg-[#F8FAFC]/80",
                isDropTarget &&
                  "border-solid border-[#00A3E0] bg-[#EEF9FE]/50 ring-2 ring-[#00A3E0]/20"
              )}
            >
              {/* En-tête de colonne */}
              <div
                className={cn(
                  "rounded-t-2xl border-b border-[#E2E8F0] border-t-4 px-3 py-3",
                  stage.columnHeaderClass
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1E36]">
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white",
                        stage.progressBarClass
                      )}
                    >
                      {stage.step}
                    </span>
                    <span className="leading-tight">{stage.label}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#475569] ring-1 ring-[#E2E8F0]">
                    {columnItems.length}
                  </span>
                </div>
                {isUnassignedColumn && (
                  <p className="mt-1 text-[10px] text-[#64748B]">
                    {readOnly
                      ? "À pourvoir (consultation seule)"
                      : "À pourvoir — cliquez ou glissez à droite pour vous l'attribuer"}
                  </p>
                )}
              </div>

              {/* Cartes SDD */}
              <div className="flex-1 space-y-3 p-2.5">
                {columnItems.length === 0 ? (
                  <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] px-3 text-center text-xs text-[#94A3B8]">
                    {isUnassignedColumn
                      ? "Aucune SDD en attente"
                      : readOnly
                      ? "Aucun scénario à cette étape"
                      : "Glissez un scénario ici"}
                  </div>
                ) : (
                  <>
                    {visibleItems.map((item) => {
                      const prevStage =
                        stageIndex > 0
                          ? VR_PIPELINE_STAGES[stageIndex - 1]
                          : null;
                      const nextStage =
                        stageIndex < VR_PIPELINE_STAGES.length - 1
                          ? VR_PIPELINE_STAGES[stageIndex + 1]
                          : null;
                      const linkedCount = linkedEcosCountBySdd[item.id] ?? 0;
                      const isUpdating = updatingId === item.id;

                      return (
                        <article
                          key={item.id}
                          draggable={!readOnly && !isUpdating}
                          onDragStart={(e) => handleDragStart(e, item.id)}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverStage(null);
                          }}
                          onClick={() => onSelect(item)}
                          className={cn(
                            "group cursor-pointer rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-card transition-all hover:border-[#00A3E0]/50 hover:shadow-soft",
                            draggedId === item.id && "opacity-50",
                            isUpdating && "pointer-events-none opacity-60"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF9FE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                              {!readOnly && (
                                <GripVertical className="h-3 w-3 text-[#00A3E0]/70" />
                              )}
                              {item.code}
                            </span>

                            {!readOnly && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEdit(item);
                                }}
                                title="Modifier le scénario"
                                className="rounded-md p-1 text-[#94A3B8] opacity-0 transition group-hover:opacity-100 hover:bg-[#F8FAFC] hover:text-[#0B1E36]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          <h4 className="mt-2 font-display text-[13px] font-semibold leading-snug text-[#0B1E36] group-hover:text-[#00A3E0]">
                            {item.title}
                          </h4>

                          <div className="mt-2 flex flex-wrap gap-1">
                            <VrPriorityBadge priority={item.vr_priority} />
                            {getItemCompetences(item)
                              .slice(0, 2)
                              .map((comp) => (
                                <span
                                  key={comp}
                                  title={`Compétence : ${comp}`}
                                  className="inline-flex max-w-full truncate rounded-full border border-[#00A3E0]/25 bg-[#EEF9FE]/80 px-2 py-0.5 text-[10px] font-semibold text-[#0369A1]"
                                >
                                  {comp}
                                </span>
                              ))}
                            {getItemCompetences(item).length > 2 && (
                              <span
                                title={getItemCompetences(item)
                                  .slice(2)
                                  .join(", ")}
                                className="inline-flex rounded-full bg-[#EEF9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#0369A1]"
                              >
                                +{getItemCompetences(item).length - 2}
                              </span>
                            )}
                          </div>

                          {(item.specialties ?? []).length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {item.specialties.slice(0, 2).map((spec) => (
                                <span
                                  key={spec}
                                  className="rounded bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#475569] ring-1 ring-[#E2E8F0]"
                                >
                                  {spec}
                                </span>
                              ))}
                              {item.specialties.length > 2 && (
                                <span className="rounded bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                                  +{item.specialties.length - 2}
                                </span>
                              )}
                            </div>
                          )}

                          {item.vr_environment && (
                            <div className="mt-2 flex items-center gap-1 text-[11px] text-[#64748B]">
                              <Glasses className="h-3 w-3 shrink-0 text-[#00A3E0]" />
                              <span className="truncate">
                                {item.vr_environment}
                              </span>
                            </div>
                          )}

                          {item.vr_status === "publie" && (
                            <div
                              className="mt-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {!readOnly && onEditValidationDate ? (
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => onEditValidationDate(item)}
                                  title="Modifier la date de validation sans changer le statut"
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  <CalendarCheck2 className="h-3 w-3 shrink-0 text-emerald-600" />
                                  <span>
                                    {item.validation_date
                                      ? `Validé le ${formatValidationDateFr(item.validation_date)}`
                                      : "Définir date"}
                                  </span>
                                  <Pencil className="h-2.5 w-2.5 shrink-0 opacity-65" />
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  <CalendarCheck2 className="h-3 w-3 shrink-0 text-emerald-600" />
                                  <span>
                                    {item.validation_date
                                      ? `Validé le ${formatValidationDateFr(item.validation_date)}`
                                      : "Date non renseignée"}
                                  </span>
                                </span>
                              )}
                            </div>
                          )}

                          {/* Badges des personnes attribuées + bouton Super-Admin "Attribuer…" */}
                          <div
                            className="mt-2.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <AssignmentBadges
                              assignments={assignmentsByScenarioId[item.id] ?? []}
                              profilesById={profilesById}
                              currentUserId={currentUserId}
                              canAssign={canAssign}
                              onOpenAssign={
                                onOpenAssign
                                  ? () => onOpenAssign(item)
                                  : undefined
                              }
                              maxVisible={2}
                              compact
                            />
                          </div>

                          {/* Étape 0 : Bouton rapide "Prendre en charge" */}
                          {isUnassignedColumn && !readOnly && (
                            <div
                              className="mt-2.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => onClaim(item)}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-50"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                Prendre en charge
                              </button>
                            </div>
                          )}

                          {/* Pied de carte : ECOS liés + navigation rapide d'étape */}
                          <div
                            className="mt-2.5 flex items-center justify-between border-t border-[#E2E8F0]/80 pt-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                              <Link2 className="h-3 w-3 text-[#00A3E0]" />
                              {linkedCount} ECOS
                            </span>

                            {!readOnly && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={!prevStage || isUpdating}
                                  onClick={() =>
                                    prevStage && onMoveStage(item, prevStage.id)
                                  }
                                  title={
                                    prevStage
                                      ? `Revenir à : ${prevStage.label}`
                                      : "Première étape"
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] transition hover:border-[#00A3E0] hover:bg-white hover:text-[#0B1E36] disabled:cursor-not-allowed disabled:opacity-35"
                                >
                                  <ChevronLeft className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!nextStage || isUpdating}
                                  onClick={() =>
                                    nextStage && onMoveStage(item, nextStage.id)
                                  }
                                  title={
                                    nextStage
                                      ? `Avancer vers : ${nextStage.label}`
                                      : "Dernière étape atteinte"
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] transition hover:border-[#00A3E0] hover:bg-white hover:text-[#0B1E36] disabled:cursor-not-allowed disabled:opacity-35"
                                >
                                  <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                    {remainingCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleLimitByStage((prev) => ({
                            ...prev,
                            [stage.id]: (prev[stage.id] ?? 25) + 30,
                          }))
                        }
                        className="w-full rounded-xl border border-dashed border-[#CBD5E1] bg-white py-2 text-xs font-semibold text-[#475569] transition hover:border-[#00A3E0] hover:text-[#0369A1]"
                      >
                        Afficher plus ({remainingCount} restante
                        {remainingCount > 1 ? "s" : ""})
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
