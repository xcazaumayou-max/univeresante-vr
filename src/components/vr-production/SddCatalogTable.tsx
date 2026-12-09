"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Glasses,
  Pencil,
  Trash2,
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
import {
  VrPriorityBadge,
  VrStageProgressBar,
  VrStatusBadge,
} from "@/components/vr-production/VrStatusBadge";

export type SortField =
  | "sdd_number"
  | "title"
  | "vr_priority"
  | "vr_status"
  | "validation_date"
  | "creator";
export type SortDirection = "asc" | "desc";

interface SddCatalogTableProps {
  items: EcosSdd[];
  linkedEcosCountBySdd: Record<string, number>;
  getCreatorName: (item: EcosSdd) => string;
  sortField: SortField;
  sortDirection: SortDirection;
  onToggleSort: (field: SortField) => void;
  onSelect: (item: EcosSdd) => void;
  onEdit: (item: EcosSdd) => void;
  onClaim: (item: EcosSdd) => void;
  onDelete: (item: EcosSdd) => void;
  onQuickStatusChange: (item: EcosSdd, nextStatus: Exclude<VrStatus, "archive">) => void;
  onEditValidationDate?: (item: EcosSdd) => void;
  updatingId: string | null;
  readOnly?: boolean;
  assignmentsByScenarioId?: Record<string, ScenarioAssignment[]>;
  profilesById?: Record<string, ProfileSummary>;
  currentUserId?: string | null;
  canAssign?: boolean;
  onOpenAssign?: (item: EcosSdd) => void;
}

export function SddCatalogTable({
  items,
  linkedEcosCountBySdd,
  sortField,
  sortDirection,
  onToggleSort,
  onSelect,
  onEdit,
  onClaim,
  onDelete,
  onQuickStatusChange,
  onEditValidationDate,
  updatingId,
  readOnly = false,
  assignmentsByScenarioId = {},
  profilesById = {},
  currentUserId = null,
  canAssign = false,
  onOpenAssign,
}: SddCatalogTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => {
    setPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const paginatedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  const startIndex = items.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, items.length);
  const renderSortButton = (field: SortField, label: string) => {
    const active = sortField === field;
    return (
      <button
        type="button"
        onClick={() => onToggleSort(field)}
        className={`inline-flex items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wider transition ${
          active ? "text-[#0B1E36]" : "text-[#64748B] hover:text-[#0B1E36]"
        }`}
      >
        {label}
        <ArrowUpDown
          className={`h-3 w-3 ${
            active
              ? sortDirection === "asc"
                ? "text-[#00A3E0]"
                : "text-[#8B0E3E]"
              : "opacity-50"
          }`}
        />
      </button>
    );
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1060px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]/90">
              <th className="px-4 py-3.5 w-[110px]">
                {renderSortButton("sdd_number", "Code SDD")}
              </th>
              <th className="px-4 py-3.5">
                {renderSortButton("title", "Situation de Départ & Pitch")}
              </th>
              <th className="px-4 py-3.5 w-[180px]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Spécialités
                </span>
              </th>
              <th className="px-4 py-3.5 w-[185px]">
                {renderSortButton("vr_priority", "Urgence & Compétence")}
              </th>
              <th className="px-4 py-3.5 w-[225px]">
                {renderSortButton("vr_status", "Étape Pipeline VR")}
              </th>
              <th className="px-4 py-3.5 w-[215px]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Attributions
                </span>
              </th>
              <th className="px-4 py-3.5 w-[110px] text-right">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Actions
                </span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E2E8F0]">
            {paginatedItems.map((item) => {
              const linkedCount = linkedEcosCountBySdd[item.id] ?? 0;
              const isUpdating = updatingId === item.id;

              return (
                <tr
                  key={item.id}
                  onClick={() => onSelect(item)}
                  className="group cursor-pointer transition-colors hover:bg-[#F8FAFC]"
                >
                  {/* Code SDD */}
                  <td className="px-4 py-3.5 align-top">
                    <span className="inline-flex items-center rounded-lg border border-[#00A3E0]/25 bg-[#EEF9FE] px-2.5 py-1 font-mono text-xs font-bold text-[#0369A1]">
                      {item.code}
                    </span>
                    <div className="mt-1.5 text-[11px] text-[#64748B]">
                      {linkedCount > 0 ? (
                        <span className="font-semibold text-[#8B0E3E]">
                          {linkedCount} ECOS lié{linkedCount > 1 ? "s" : ""}
                        </span>
                      ) : (
                        <span>0 ECOS lié</span>
                      )}
                    </div>
                  </td>

                  {/* Titre & Pitch */}
                  <td className="px-4 py-3.5 align-top">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-sm font-semibold text-[#0B1E36] group-hover:text-[#00A3E0] transition-colors">
                          {item.title}
                        </p>
                        {item.vr_scenario_summary ? (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#64748B]">
                            {item.vr_scenario_summary}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs italic text-[#94A3B8]">
                            Pitch clinique à renseigner
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {item.famille && (
                            <span className="inline-flex items-center rounded-md bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]">
                              {item.famille}
                            </span>
                          )}
                          {item.vr_environment && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569] ring-1 ring-[#E2E8F0]">
                              <Glasses className="h-3 w-3 text-[#00A3E0]" />
                              {item.vr_environment}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Spécialités */}
                  <td className="px-4 py-3.5 align-top">
                    <div className="flex flex-wrap gap-1.5">
                      {(item.specialties ?? []).length > 0 ? (
                        item.specialties.map((spec) => (
                          <span
                            key={spec}
                            className="inline-flex rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-[#334155]"
                          >
                            {spec}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-[#94A3B8]">—</span>
                      )}
                    </div>
                  </td>

                  {/* Priorité & Compétences */}
                  <td className="px-4 py-3.5 align-top">
                    <VrPriorityBadge priority={item.vr_priority} />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {getItemCompetences(item)
                        .slice(0, 2)
                        .map((comp) => (
                          <span
                            key={comp}
                            title={`Compétence : ${comp}`}
                            className="inline-flex max-w-[180px] items-center truncate rounded-md border border-[#00A3E0]/25 bg-[#EEF9FE]/80 px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                          >
                            {comp}
                          </span>
                        ))}
                      {getItemCompetences(item).length > 2 && (
                        <span
                          title={getItemCompetences(item).slice(2).join(", ")}
                          className="inline-flex items-center rounded-md bg-[#EEF9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#0369A1]"
                        >
                          +{getItemCompetences(item).length - 2}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Pipeline VR */}
                  <td
                    className="px-4 py-3.5 align-top"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <VrStatusBadge status={item.vr_status} compact />
                      </div>
                      {item.vr_status === "publie" && (
                        <div>
                          {!readOnly && onEditValidationDate ? (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => onEditValidationDate(item)}
                              title="Modifier la date de validation sans changer le statut"
                              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <CalendarCheck2 className="h-3 w-3 shrink-0 text-emerald-600" />
                              <span>
                                {item.validation_date
                                  ? `Validé le ${formatValidationDateFr(item.validation_date)}`
                                  : "Définir date de validation"}
                              </span>
                              <Pencil className="h-2.5 w-2.5 shrink-0 opacity-65" />
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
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
                      <VrStageProgressBar status={item.vr_status} />
                      {!readOnly && (
                        <select
                          aria-label={`Changer l'étape VR de ${item.code}`}
                          disabled={isUpdating}
                          value={
                            item.vr_status === "archive"
                              ? "non_selectionne"
                              : item.vr_status
                          }
                          onChange={(e) =>
                            onQuickStatusChange(
                              item,
                              e.target.value as Exclude<VrStatus, "archive">
                            )
                          }
                          className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#334155] transition focus:border-[#00A3E0] focus:bg-white focus:outline-none disabled:opacity-50"
                        >
                          {VR_PIPELINE_STAGES.map((stage) => (
                            <option key={stage.id} value={stage.id}>
                              {stage.step}. {stage.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </td>

                  {/* Attributions (personnes assignées uniquement, sans mention d'auteur) */}
                  <td
                    className="px-4 py-3.5 align-top space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <AssignmentBadges
                      assignments={assignmentsByScenarioId[item.id] ?? []}
                      profilesById={profilesById}
                      currentUserId={currentUserId}
                      canAssign={canAssign}
                      onOpenAssign={
                        onOpenAssign ? () => onOpenAssign(item) : undefined
                      }
                      compact
                    />

                    {item.vr_status === "non_selectionne" && !readOnly && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => onClaim(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-2.5 py-1 text-[10px] font-semibold text-white shadow-sm transition hover:shadow-glow disabled:opacity-50"
                      >
                        <UserPlus className="h-3 w-3" />
                        M&apos;attribuer
                      </button>
                    )}
                  </td>

                  {/* Actions */}
                  <td
                    className="px-4 py-3.5 align-top text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onSelect(item)}
                        title="Ouvrir la fiche scénario VR"
                        aria-label={`Ouvrir la fiche de ${item.code}`}
                        className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#EEF9FE] hover:text-[#00A3E0]"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            title="Modifier"
                            aria-label={`Modifier ${item.code}`}
                            className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#0B1E36]/10 hover:text-[#0B1E36]"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(item)}
                            title="Supprimer"
                            aria-label={`Supprimer ${item.code}`}
                            className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Barre de pagination */}
      <div className="flex flex-col gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC]/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
          <span>
            Affichage{" "}
            <strong className="font-semibold text-[#0B1E36]">
              {startIndex}–{endIndex}
            </strong>{" "}
            sur{" "}
            <strong className="font-semibold text-[#0B1E36]">
              {items.length}
            </strong>{" "}
            SDD
          </span>

          <label className="inline-flex items-center gap-1.5">
            <span>Par page :</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-semibold text-[#0B1E36] focus:border-[#00A3E0] focus:outline-none"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] transition hover:border-[#00A3E0] hover:text-[#0B1E36] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Précédent
          </button>

          <span className="px-2.5 text-xs font-semibold tabular-nums text-[#475569]">
            Page {page} / {totalPages}
          </span>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] transition hover:border-[#00A3E0] hover:text-[#0B1E36] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Suivant
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
