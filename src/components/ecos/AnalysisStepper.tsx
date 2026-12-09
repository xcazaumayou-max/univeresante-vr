"use client";

import React from "react";
import {
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
  ClipboardCheck,
} from "lucide-react";
import type { DocumentExtractionResult } from "@/lib/ecos/document-extractor";
import {
  formatAiModelBadge,
  type AiExecutionMeta,
} from "@/lib/ai/provider";
import { cn } from "@/lib/utils";

export type AnalysisStage = "idle" | "extracting" | "analyzing" | "ready";

interface AnalysisStepperProps {
  stage: AnalysisStage;
  extractionInfo: DocumentExtractionResult | null;
  modelName: string;
  aiMeta?: AiExecutionMeta | null;
  detectedCount?: number;
}

const STEPS = [
  {
    id: "extracting",
    stepNumber: 1,
    label: "Lecture locale du document...",
    doneLabel: "Document lu localement",
    icon: FileText,
  },
  {
    id: "analyzing",
    stepNumber: 2,
    label: "Analyse clinique & docimologique par IA...",
    doneLabel: "Analyse IA terminée",
    icon: Sparkles,
  },
  {
    id: "ready",
    stepNumber: 3,
    label: "Fiche ECOS prête !",
    doneLabel: "Fiche ECOS prête !",
    icon: ClipboardCheck,
  },
] as const;

function getStageRank(stage: AnalysisStage): number {
  if (stage === "extracting") return 1;
  if (stage === "analyzing") return 2;
  if (stage === "ready") return 3;
  return 0;
}

export function AnalysisStepper({
  stage,
  extractionInfo,
  modelName,
  aiMeta,
  detectedCount = 0,
}: AnalysisStepperProps) {
  if (stage === "idle") return null;

  const currentRank = getStageRank(stage);
  const progressPercent =
    stage === "extracting" ? 33 : stage === "analyzing" ? 72 : 100;

  return (
    <div className="no-print rounded-2xl border border-[#00A3E0]/25 bg-white p-5 shadow-soft">
      {/* Barre de progression animée */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-xs font-bold text-[#0B1E36]">
          {stage !== "ready" ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#00A3E0]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          )}
          {stage === "extracting" && "Lecture locale du document..."}
          {stage === "analyzing" &&
            `Analyse clinique & docimologique par IA (${modelName})...`}
          {stage === "ready" && (
            <>
              <span>
                {detectedCount > 1
                  ? `${detectedCount} fiches ECOS prêtes !`
                  : "Fiche ECOS prête !"}
              </span>
              {aiMeta && (
                <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 font-mono text-[10px] font-medium text-[#475569] ring-1 ring-[#E2E8F0]">
                  {formatAiModelBadge(aiMeta)}
                  {aiMeta.truncatedForGroq ? " · extrait tronqué" : ""}
                </span>
              )}
            </>
          )}
        </span>

        {extractionInfo && (
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#F8FAFC] px-3 py-1 text-[11px] font-medium text-[#475569] ring-1 ring-[#E2E8F0]">
            <span>{extractionInfo.fileName}</span>
            <span>·</span>
            <span>
              {extractionInfo.unitCount} {extractionInfo.unitLabel}
            </span>
            <span>·</span>
            <span>
              {extractionInfo.charCount.toLocaleString("fr-FR")} car.
            </span>
          </span>
        )}
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
        <div
          className={cn(
            "h-full rounded-full bg-gradient-to-r from-[#8B0E3E] via-[#00A3E0] to-[#38BDF8] transition-all duration-500",
            stage !== "ready" && "animate-pulse"
          )}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* 3 étapes détaillées */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {STEPS.map((step) => {
          const isCompleted =
            currentRank > step.stepNumber ||
            (stage === "ready" && step.stepNumber === 3);
          const isActive = currentRank === step.stepNumber && stage !== "ready";
          const Icon = step.icon;

          return (
            <div
              key={step.id}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all",
                isCompleted
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                  : isActive
                  ? "border-[#00A3E0] bg-[#EEF9FE]/80 text-[#0369A1] shadow-card"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]"
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  isCompleted
                    ? "bg-emerald-500 text-white"
                    : isActive
                    ? "bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white"
                    : "bg-[#E2E8F0] text-[#64748B]"
                )}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : isActive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Icon className="h-3.5 w-3.5" />
                )}
              </span>

              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                  Étape {step.stepNumber}
                </p>
                <p className="truncate text-xs font-semibold">
                  {isCompleted ? step.doneLabel : step.label}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
