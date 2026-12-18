"use client";

import React from "react";
import {
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Database,
  Folder,
  Loader2,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  ECOS_CASE_FOLDERS,
  type EcosCaseFolder,
} from "@/types/database";
import { ECOS_FOLDER_META } from "@/lib/ecos/types";
import type { StecosStation } from "@/lib/ecos/stecos-generator";
import { cn } from "@/lib/utils";

interface MultiEcosReviewPanelProps {
  stations: StecosStation[];
  activeIndex: number;
  selectedKeys: Set<string>;
  savingBatch: boolean;
  onSelectActiveIndex: (index: number) => void;
  onToggleSelectKey: (key: string) => void;
  onToggleSelectAll: () => void;
  onChangeBatchFolder: (folder: EcosCaseFolder) => void;
  onBatchSave: () => Promise<void>;
  onDismissBatch: () => void;
}

export function getStationKey(station: StecosStation, index: number): string {
  return station.clientKey || station.savedCaseId || `station-${index}`;
}

export function computeStationTotalPoints(station: StecosStation): number {
  const clinicalPts = station.grille_evaluation.aptitudes_cliniques.reduce(
    (sum, item) =>
      sum +
      (typeof item.points === "number" && Number.isFinite(item.points)
        ? item.points
        : 1),
    0
  );
  const commPts = station.grille_evaluation.communication_attitudes.length;
  return Math.round((clinicalPts + commPts) * 100) / 100;
}

export function MultiEcosReviewPanel({
  stations,
  activeIndex,
  selectedKeys,
  savingBatch,
  onSelectActiveIndex,
  onToggleSelectKey,
  onToggleSelectAll,
  onChangeBatchFolder,
  onBatchSave,
  onDismissBatch,
}: MultiEcosReviewPanelProps) {
  if (stations.length === 0) return null;

  const totalDetected = stations.length;
  const selectedCount = stations.filter((s, idx) =>
    selectedKeys.has(getStationKey(s, idx))
  ).length;
  const allSelected = selectedCount === totalDetected;
  const savedCount = stations.filter((s) => Boolean(s.savedCaseId)).length;
  const uniqueFolders = Array.from(
    new Set(stations.map((s) => s.folder ?? "ECOS facultaire"))
  );
  const batchFolderValue: EcosCaseFolder | "" =
    uniqueFolders.length === 1 ? uniqueFolders[0] : "";

  return (
    <section className="no-print rounded-2xl border border-[#00A3E0]/30 bg-gradient-to-br from-[#EEF9FE]/70 via-white to-[#FDF2F6]/40 p-5 shadow-soft space-y-4">
      {/* Bannière récapitulative + Action batch insert */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#0B1E36]">
              {totalDetected} station{totalDetected > 1 ? "s" : ""} ECOS extraite
              {totalDetected > 1 ? "s" : ""} du document
            </h3>
            {savedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                {savedCount}/{totalDetected} enregistrée
                {savedCount > 1 ? "s" : ""}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#475569]">
            Cliquez sur une station pour la consulter et l&apos;ajuster dans le
            format complet ci-dessous, cochez les fiches à conserver puis
            enregistrez-les en lot dans Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155]">
            <Folder className="h-3.5 w-3.5 text-[#00A3E0]" />
            <span>Dossier du lot :</span>
            <select
              aria-label="Dossier de destination pour tout le lot"
              value={batchFolderValue}
              onChange={(e) => {
                const next = e.target.value as EcosCaseFolder;
                if (next) onChangeBatchFolder(next);
              }}
              className="rounded-md bg-[#F8FAFC] px-1.5 py-0.5 text-xs font-bold text-[#0B1E36] focus:outline-none"
            >
              {batchFolderValue === "" && (
                <option value="" disabled>
                  Mixte (personnalisé)
                </option>
              )}
              {ECOS_CASE_FOLDERS.map((folder) => (
                <option key={folder} value={folder}>
                  {folder}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onToggleSelectAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#334155] transition hover:border-[#00A3E0] hover:text-[#0B1E36]"
          >
            {allSelected ? (
              <CheckSquare className="h-3.5 w-3.5 text-[#00A3E0]" />
            ) : (
              <Square className="h-3.5 w-3.5 text-[#94A3B8]" />
            )}
            {allSelected ? "Tout désélectionner" : "Tout sélectionner"} (
            {selectedCount}/{totalDetected})
          </button>

          <button
            type="button"
            disabled={savingBatch || selectedCount === 0}
            onClick={() => void onBatchSave()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00A3E0] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingBatch ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Enregistrement en lot…
              </>
            ) : (
              <>
                <Database className="h-3.5 w-3.5" />
                {selectedCount > 1
                  ? `Enregistrer les ${selectedCount} stations dans la Base ECOS`
                  : selectedCount === 1
                  ? "Enregistrer la station dans la Base ECOS"
                  : "Sélectionnez au moins 1 station"}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onDismissBatch}
            title="Fermer la session d'import"
            aria-label="Fermer la session d'import"
            className="rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#64748B] hover:text-[#0B1E36]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Grille de cartes / onglets avec cases à cocher */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stations.map((station, idx) => {
          const key = getStationKey(station, idx);
          const isChecked = selectedKeys.has(key);
          const isActive = idx === activeIndex;
          const folder = station.folder ?? "ECOS facultaire";
          const totalItems =
            station.grille_evaluation.aptitudes_cliniques.length +
            station.grille_evaluation.communication_attitudes.length;
          const totalPts = computeStationTotalPoints(station);
          const info = station.informations_et_liens;

          return (
            <div
              key={key}
              onClick={() => onSelectActiveIndex(idx)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectActiveIndex(idx);
                }
              }}
              className={cn(
                "group relative flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all",
                isActive
                  ? "border-[#00A3E0] bg-white ring-2 ring-[#00A3E0]/25 shadow-card"
                  : "border-[#E2E8F0] bg-white/85 hover:border-[#00A3E0]/50 hover:bg-white",
                !isChecked && "opacity-70"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    aria-label={
                      isChecked
                        ? `Désélectionner la station #${idx + 1}`
                        : `Sélectionner la station #${idx + 1}`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelectKey(key);
                    }}
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                      isChecked
                        ? "border-[#00A3E0] bg-[#00A3E0] text-white"
                        : "border-[#CBD5E1] bg-white text-transparent hover:border-[#00A3E0]"
                    )}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>

                  <span className="rounded-md bg-[#0B1E36] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    Station #{idx + 1}
                  </span>

                  {info.sdd_code && (
                    <span className="rounded-md bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                      {info.sdd_code}
                    </span>
                  )}
                </div>

                {station.savedCaseId ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    <CheckCircle2 className="h-3 w-3" />
                    Enregistrée
                  </span>
                ) : (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      isActive
                        ? "bg-[#FDF2F6] text-[#8B0E3E]"
                        : "bg-slate-100 text-slate-600"
                    )}
                  >
                    {isActive ? "En cours d'édition" : "À relire"}
                  </span>
                )}
              </div>

              <h4 className="mt-2.5 line-clamp-2 font-display text-xs font-bold leading-snug text-[#0B1E36]">
                {info.titre_station}
              </h4>

              {info.sdd_intitule && (
                <p className="mt-1 truncate text-[11px] text-[#64748B]">
                  SDD : {info.sdd_intitule}
                </p>
              )}

              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E2E8F0]/80 pt-2 text-[10px] text-[#64748B]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold",
                      ECOS_FOLDER_META[folder].badgeCls
                    )}
                  >
                    {folder === "ECOS IA" ? (
                      <Sparkles className="h-2.5 w-2.5" />
                    ) : (
                      <Folder className="h-2.5 w-2.5" />
                    )}
                    {folder}
                  </span>
                  <span className="truncate font-medium text-[#334155]">
                    {info.specialite}
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#8B0E3E]">
                  <ClipboardCheck className="h-3 w-3" />
                  {totalItems} items · {totalPts} pts
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
