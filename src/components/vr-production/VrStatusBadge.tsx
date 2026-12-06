"use client";

import React from "react";
import type { VrPriority, VrStatus } from "@/types/database";
import {
  PRIORITY_BY_ID,
  VR_ACTIVE_STAGES,
  VR_PIPELINE_STAGES,
  VR_STAGE_BY_ID,
} from "@/lib/vr-production/constants";
import { cn } from "@/lib/utils";

export function VrStatusBadge({
  status,
  compact = false,
}: {
  status: VrStatus;
  compact?: boolean;
}) {
  const stage = VR_STAGE_BY_ID[status] ?? VR_PIPELINE_STAGES[0];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap",
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        stage.badgeClass
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", stage.dotClass)} />
      {compact ? stage.shortLabel : stage.label}
    </span>
  );
}

export function VrPriorityBadge({ priority }: { priority: VrPriority }) {
  const config = PRIORITY_BY_ID[priority] ?? PRIORITY_BY_ID.moyenne;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        config.badgeClass
      )}
    >
      <span
        className={cn("h-1.5 w-1.5 rounded-full shrink-0", config.dotClass)}
      />
      {config.label}
    </span>
  );
}

export function VrStageProgressBar({ status }: { status: VrStatus }) {
  const currentStep = VR_STAGE_BY_ID[status]?.step ?? 0;

  return (
    <div
      className="flex items-center gap-1"
      title={`Étape ${currentStep}/5 — ${VR_STAGE_BY_ID[status]?.label ?? ""}`}
    >
      {VR_ACTIVE_STAGES.map((stage) => {
        const filled = stage.step <= currentStep;
        return (
          <span
            key={stage.id}
            className={cn(
              "h-1.5 flex-1 rounded-full transition-colors",
              filled ? stage.progressBarClass : "bg-[#E2E8F0]"
            )}
          />
        );
      })}
      <span className="ml-1.5 text-[11px] font-semibold tabular-nums text-[#64748B]">
        {currentStep}/5
      </span>
    </div>
  );
}
