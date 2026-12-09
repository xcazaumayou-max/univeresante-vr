"use client";

import React from "react";
import { Zap } from "lucide-react";
import {
  formatGroqFallbackNotice,
  type AiExecutionMeta,
} from "@/lib/ai/provider";
import { cn } from "@/lib/utils";

interface AiFallbackNoticeProps {
  meta?: AiExecutionMeta | null;
  className?: string;
}

/**
 * Affiche un encart d'annotation clair et lisible UNIQUEMENT lorsque l'appel IA
 * a basculé sur Groq (avec le modèle utilisé et la raison exacte en français).
 * Ne rend rien lorsque la réponse a été générée normalement via Google Gemini.
 */
export function AiFallbackNotice({ meta, className }: AiFallbackNoticeProps) {
  const message = formatGroqFallbackNotice(meta);
  if (!message) return null;

  return (
    <div
      role="status"
      className={cn(
        "no-print flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950 shadow-sm",
        className
      )}
    >
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-500/20 text-amber-700">
        <Zap className="h-3.5 w-3.5" />
      </span>
      <p className="leading-relaxed font-medium">{message}</p>
    </div>
  );
}
