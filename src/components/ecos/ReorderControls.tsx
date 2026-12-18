"use client";

import React from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

interface ReorderControlsProps {
  index: number;
  total: number;
  itemLabel?: string;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDragHandleMouseDown?: () => void;
  onDragHandleMouseUp?: () => void;
  className?: string;
}

/**
 * Contrôles compacts de réorganisation pour une ligne de grille ECOS ou de tableau PS :
 * - Poignée glisser-déposer (⋮⋮)
 * - Boutons Monter (↑) et Descendre (↓), désactivés aux extrémités.
 */
export function ReorderControls({
  index,
  total,
  itemLabel = "cet élément",
  onMoveUp,
  onMoveDown,
  onDragHandleMouseDown,
  onDragHandleMouseUp,
  className,
}: ReorderControlsProps) {
  const isFirst = index <= 0;
  const isLast = index >= total - 1;

  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-[#E2E8F0] bg-white p-0.5",
        className
      )}
    >
      {onDragHandleMouseDown && (
        <span
          role="button"
          tabIndex={-1}
          aria-label={`Glisser-déposer ${itemLabel}`}
          title="Glisser-déposer pour réordonner"
          onMouseDown={onDragHandleMouseDown}
          onMouseUp={onDragHandleMouseUp}
          className="inline-flex h-6 w-5 cursor-grab items-center justify-center rounded text-[#94A3B8] transition hover:bg-[#F1F5F9] hover:text-[#475569] active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
      )}

      <button
        type="button"
        disabled={isFirst}
        onClick={onMoveUp}
        title="Monter (↑)"
        aria-label={`Monter ${itemLabel}`}
        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#475569] transition hover:bg-[#EEF9FE] hover:text-[#0369A1] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#475569]"
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        disabled={isLast}
        onClick={onMoveDown}
        title="Descendre (↓)"
        aria-label={`Descendre ${itemLabel}`}
        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#475569] transition hover:bg-[#EEF9FE] hover:text-[#0369A1] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#475569]"
      >
        <ArrowDown className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
