"use client";

import React, { useEffect, useState } from "react";
import { CalendarCheck2, Loader2, RotateCcw, X } from "lucide-react";
import type { EcosSdd } from "@/types/database";
import {
  formatValidationDateFr,
  getTodayIsoDate,
} from "@/lib/vr-production/constants";

export interface ValidationDateModalTarget {
  item: EcosSdd;
  mode: "transition" | "edit";
}

interface ValidationDateModalProps {
  target: ValidationDateModalTarget | null;
  saving: boolean;
  onClose: () => void;
  onConfirm: (item: EcosSdd, validationDate: string | null) => Promise<void> | void;
}

export function ValidationDateModal({
  target,
  saving,
  onClose,
  onConfirm,
}: ValidationDateModalProps) {
  const [dateValue, setDateValue] = useState("");

  useEffect(() => {
    if (!target) return;
    setDateValue(target.item.validation_date || getTodayIsoDate());
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, saving, onClose]);

  if (!target) return null;

  const { item, mode } = target;
  const isTransition = mode === "transition";
  const formattedPreview = formatValidationDateFr(dateValue);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(item, dateValue.trim() || null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="validation-date-modal-title"
    >
      <div
        onClick={() => !saving && onClose()}
        className="fixed inset-0 bg-[#0B1E36]/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-emerald-50/70 px-5 py-4 rounded-t-2xl">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-md bg-white/90 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                {item.code}
              </span>
              <h3
                id="validation-date-modal-title"
                className="mt-1 font-display text-base font-bold text-[#0B1E36]"
              >
                {isTransition
                  ? "Confirmer le passage en « Validé »"
                  : "Modifier la date de validation"}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-xl border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:text-[#0B1E36] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs leading-relaxed text-[#475569]">
            {isTransition ? (
              <>
                Indiquez la date de validation du scénario{" "}
                <strong className="font-semibold text-[#0B1E36]">
                  « {item.title} »
                </strong>
                . La date du jour est pré-remplie, mais vous pouvez saisir une
                date antérieure.
              </>
            ) : (
              <>
                Ajustez librement la date de validation du scénario{" "}
                <strong className="font-semibold text-[#0B1E36]">
                  « {item.title} »
                </strong>{" "}
                sans modifier son statut actuel.
              </>
            )}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="modal-validation-date"
                className="text-xs font-semibold text-[#0B1E36]"
              >
                Date de validation
              </label>
              <button
                type="button"
                onClick={() => setDateValue(getTodayIsoDate())}
                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Aujourd&apos;hui ({formatValidationDateFr(getTodayIsoDate())})
              </button>
            </div>

            <input
              id="modal-validation-date"
              type="date"
              required={isTransition}
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
              className="w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3.5 py-2.5 text-sm font-medium text-[#0B1E36] focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />

            {formattedPreview && (
              <p className="text-[11px] font-medium text-emerald-700">
                Affichage sur la fiche : <strong>Validé le {formattedPreview}</strong>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
            {!isTransition && item.validation_date ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onConfirm(item, null)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#64748B] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Effacer la date
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] transition hover:bg-[#F8FAFC] hover:text-[#0B1E36] disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving || (isTransition && !dateValue)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isTransition
                  ? "Valider le scénario"
                  : "Enregistrer la date"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
