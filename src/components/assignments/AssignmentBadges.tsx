"use client";

import React from "react";
import { UserCheck, UserPlus, UserRound } from "lucide-react";
import type { ScenarioAssignment } from "@/types/database";
import type { ProfileSummary } from "@/lib/vr-production/sdd-referentiel";
import { cn } from "@/lib/utils";

interface AssignmentBadgesProps {
  assignments: ScenarioAssignment[];
  profilesById: Record<string, ProfileSummary>;
  currentUserId?: string | null;
  canAssign?: boolean;
  onOpenAssign?: () => void;
  maxVisible?: number;
  compact?: boolean;
}

export function resolveAssignmentLabel(
  assignment: ScenarioAssignment,
  profilesById: Record<string, ProfileSummary>
): { label: string; isExternal: boolean; subtitle?: string } {
  if (assignment.user_id) {
    const profile = profilesById[assignment.user_id];
    const name =
      profile?.full_name?.trim() ||
      profile?.email?.split("@")[0] ||
      "Compte inscrit";
    return {
      label: name,
      isExternal: false,
      subtitle: profile?.email,
    };
  }
  return {
    label: assignment.external_name?.trim() || "Intervenant externe",
    isExternal: true,
    subtitle: "Externe (sans compte)",
  };
}

export function AssignmentBadges({
  assignments,
  profilesById,
  currentUserId,
  canAssign = false,
  onOpenAssign,
  maxVisible = 3,
  compact = false,
}: AssignmentBadgesProps) {
  const visible = assignments.slice(0, maxVisible);
  const hiddenCount = Math.max(0, assignments.length - visible.length);

  return (
    <div className="flex flex-wrap items-center gap-1">
      {assignments.length === 0 ? (
        <span
          className={cn(
            "inline-flex items-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] font-medium text-[#64748B]",
            compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
          )}
        >
          Non attribué
        </span>
      ) : (
        <>
          {visible.map((assignment) => {
            const { label, isExternal, subtitle } = resolveAssignmentLabel(
              assignment,
              profilesById
            );
            const isCurrentUser =
              Boolean(currentUserId) && assignment.user_id === currentUserId;

            if (isExternal) {
              return (
                <span
                  key={assignment.id}
                  title={`${label} (Externe)`}
                  className={cn(
                    "inline-flex max-w-[200px] items-center gap-1 rounded-md border border-dashed border-amber-400/75 bg-amber-50/90 font-semibold text-amber-900",
                    compact
                      ? "px-1.5 py-0.5 text-[10px]"
                      : "px-2 py-0.5 text-[11px]"
                  )}
                >
                  <UserRound className="h-3 w-3 shrink-0 text-amber-600" />
                  <span className="truncate">{label}</span>
                  <span className="shrink-0 rounded bg-amber-200/70 px-1 py-[1px] text-[9px] font-medium text-amber-900">
                    Externe
                  </span>
                </span>
              );
            }

            return (
              <span
                key={assignment.id}
                title={subtitle ? `${label} (${subtitle})` : label}
                className={cn(
                  "inline-flex max-w-[165px] items-center gap-1 rounded-md font-semibold",
                  isCurrentUser
                    ? "bg-[#0B1E36] text-[#38BDF8] ring-1 ring-[#00A3E0]/50"
                    : "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30",
                  compact
                    ? "px-1.5 py-0.5 text-[10px]"
                    : "px-2 py-0.5 text-[11px]"
                )}
              >
                <UserCheck
                  className={cn(
                    "h-3 w-3 shrink-0",
                    isCurrentUser ? "text-[#38BDF8]" : "text-[#00A3E0]"
                  )}
                />
                <span className="truncate">{label}</span>
              </span>
            );
          })}

          {hiddenCount > 0 && (
            <span
              title={`${hiddenCount} autre${hiddenCount > 1 ? "s" : ""} personne${
                hiddenCount > 1 ? "s" : ""
              } attribuée${hiddenCount > 1 ? "s" : ""}`}
              className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-[#475569]"
            >
              +{hiddenCount}
            </span>
          )}
        </>
      )}

      {canAssign && onOpenAssign && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAssign();
          }}
          title="Gérer les attributions (comptes inscrits & intervenants externes)"
          className={cn(
            "inline-flex items-center gap-1 rounded-md border border-[#00A3E0]/40 bg-white font-semibold text-[#0369A1] transition hover:border-[#00A3E0] hover:bg-[#EEF9FE]",
            compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
          )}
        >
          <UserPlus className="h-3 w-3 text-[#00A3E0]" />
          Attribuer…
        </button>
      )}
    </div>
  );
}
