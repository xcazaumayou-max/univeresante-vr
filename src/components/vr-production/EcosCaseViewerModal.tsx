"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileDown,
  FileText,
  Folder,
  Glasses,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Loader2,
  MessageSquareText,
  Sparkles,
  Stethoscope,
  UserRound,
  X,
} from "lucide-react";
import type { EcosCase } from "@/types/database";
import {
  computeGridTotalPoints,
  dbCaseToEcosDraft,
  ECOS_FOLDER_META,
} from "@/lib/ecos/types";
import {
  ecosCaseToStecosStation,
  formatStecosToMarkdown,
  type StecosStation,
} from "@/lib/ecos/stecos-generator";
import { exportStationWithMediaToDocx } from "@/lib/ecos/docx-client";
import { EcosLinkedMediaGallery } from "@/components/ecos/EcosLinkedMediaGallery";
import { cn } from "@/lib/utils";

type ViewerTab = "candidat" | "patient" | "grille" | "docimologie";

interface EcosCaseViewerModalProps {
  ecosCase: EcosCase | null;
  sddCode?: string;
  sddTitle?: string;
  onClose: () => void;
}

function extractStecosStation(ecosCase: EcosCase): StecosStation | null {
  const analysis = (ecosCase.ai_analysis ?? {}) as Record<string, unknown>;
  const candidate = analysis.stecos_station;
  if (
    candidate &&
    typeof candidate === "object" &&
    "informations_et_liens" in candidate &&
    "synopsis" in candidate &&
    "grille_evaluation" in candidate
  ) {
    return candidate as StecosStation;
  }
  return null;
}

export function EcosCaseViewerModal({
  ecosCase,
  sddCode,
  sddTitle,
  onClose,
}: EcosCaseViewerModalProps) {
  const [activeTab, setActiveTab] = useState<ViewerTab>("candidat");
  const [copied, setCopied] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [docxExported, setDocxExported] = useState(false);
  const [linkedMediaCount, setLinkedMediaCount] = useState(0);

  // Réinitialise l'onglet à chaque ouverture d'un nouveau cas ECOS
  useEffect(() => {
    if (ecosCase) {
      setActiveTab("candidat");
      setCopied(false);
      setDocxExported(false);
      setLinkedMediaCount(0);
    }
  }, [ecosCase]);

  // Touche Échap : ferme UNIQUEMENT la vue ECOS pour revenir à la fiche SDD
  useEffect(() => {
    if (!ecosCase) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [ecosCase, onClose]);

  const stecosStation = useMemo(
    () => (ecosCase ? extractStecosStation(ecosCase) : null),
    [ecosCase]
  );

  const draft = useMemo(
    () => (ecosCase ? dbCaseToEcosDraft(ecosCase) : null),
    [ecosCase]
  );

  if (!ecosCase || !draft) return null;

  const totalPoints = computeGridTotalPoints(draft.examiner_grid);

  const handleCopyStationText = async () => {
    try {
      const content = stecosStation
        ? formatStecosToMarkdown(stecosStation)
        : [
            `# ${draft.title}`,
            `SDD : ${draft.sdd_code}${draft.sdd_title ? ` — ${draft.sdd_title}` : ""}`,
            `Spécialité : ${draft.specialty} · Durée : ${draft.duration_minutes} min`,
            "",
            "## Consignes Étudiant",
            draft.candidate_brief.context,
            draft.candidate_brief.mission,
            draft.candidate_brief.do_not ? `Limites : ${draft.candidate_brief.do_not}` : "",
            "",
            "## Participant Standardisé",
            draft.patient_profile.identity,
            draft.patient_profile.attitude,
            draft.patient_profile.spontaneous_statements,
            draft.patient_profile.answers_open_questions,
            draft.patient_profile.answers_closed_questions,
            draft.patient_profile.clinical_constants,
            "",
            "## Grille d'évaluation",
            ...draft.examiner_grid.map(
              (g, i) =>
                `${i + 1}. [${g.points} pt] ${g.criterion}${
                  g.expected_detail ? ` — ${g.expected_detail}` : ""
                }`
            ),
          ]
            .filter(Boolean)
            .join("\n\n");

      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleExportDocx = async () => {
    if (exportingDocx) return;
    setExportingDocx(true);
    try {
      const stationForExport = stecosStation ?? ecosCaseToStecosStation(ecosCase);
      await exportStationWithMediaToDocx(stationForExport, ecosCase.id);
      setDocxExported(true);
      window.setTimeout(() => setDocxExported(false), 2500);
    } catch {
      // Ignore export errors
    } finally {
      setExportingDocx(false);
    }
  };

  const tabs: Array<{
    id: ViewerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }> = stecosStation
    ? [
        { id: "candidat", label: "Étudiant & Examinateur", icon: FileText },
        { id: "patient", label: "Participant Standardisé", icon: UserRound },
        {
          id: "grille",
          label: "Grille STECOS",
          icon: ClipboardCheck,
          badge: `${
            stecosStation.grille_evaluation.aptitudes_cliniques.length +
            stecosStation.grille_evaluation.communication_attitudes.length
          } items`,
        },
        { id: "docimologie", label: "Infos, R2C & Matériel", icon: Layers },
      ]
    : [
        { id: "candidat", label: "Consignes Étudiant", icon: FileText },
        { id: "patient", label: "Scénario Patient", icon: UserRound },
        {
          id: "grille",
          label: "Grille d'évaluation",
          icon: ClipboardCheck,
          badge: `${totalPoints} pts`,
        },
        { id: "docimologie", label: "Docimologie & VR", icon: Sparkles },
      ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ecos-viewer-modal-title"
    >
      {/* Overlay sombre superposé au tiroir SDD */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#0B1E36]/65 backdrop-blur-[3px]"
      />

      {/* Fenêtre de consultation complète de la fiche ECOS */}
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#00A3E0]/35 bg-white shadow-2xl">
        {/* Barre supérieure de retour vers la SDD */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00A3E0]/20 bg-[#0B1E36] px-5 py-3 text-white">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-[#00A3E0] hover:bg-[#00A3E0]/25"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>
              Retour à la SDD{sddCode ? ` (${sddCode})` : ""}
            </span>
          </button>

          {sddTitle && (
            <span className="hidden md:inline truncate max-w-md text-[11px] text-slate-300">
              {sddCode ? `${sddCode} · ` : ""}
              {sddTitle}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exportingDocx}
              onClick={() => void handleExportDocx()}
              title="Télécharger cette station ECOS au format Word (.docx)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#00A3E0]/20 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:border-[#38BDF8] hover:bg-[#00A3E0]/35 disabled:opacity-60"
            >
              {exportingDocx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7DD3FC]" />
              ) : docxExported ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <FileDown className="h-3.5 w-3.5 text-[#7DD3FC]" />
              )}
              {docxExported ? "Word téléchargé" : "Exporter (.docx)"}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyStationText()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:bg-white/20"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                  Copié
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#38BDF8]" />
                  Copier la fiche
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la consultation ECOS"
              title="Fermer et revenir à la SDD (Échap)"
              className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* En-tête fiche ECOS */}
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                ECOS_FOLDER_META[draft.folder].badgeCls
              )}
            >
              {draft.folder === "ECOS IA" ? (
                <Sparkles className="h-3 w-3" />
              ) : (
                <Folder className="h-3 w-3" />
              )}
              {draft.folder}
            </span>
            {draft.sdd_code && (
              <span className="rounded-md border border-[#00A3E0]/30 bg-[#EEF9FE] px-2.5 py-0.5 font-mono text-xs font-bold text-[#0369A1]">
                {draft.sdd_code}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0B1E36] ring-1 ring-[#E2E8F0]">
              <Stethoscope className="h-3 w-3 text-[#8B0E3E]" />
              {draft.specialty}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#475569] ring-1 ring-[#E2E8F0]">
              <Clock className="h-3 w-3 text-[#00A3E0]" />
              {draft.duration_minutes} min
            </span>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#475569] ring-1 ring-[#E2E8F0]">
              {draft.difficulty}
            </span>
            {stecosStation && (
              <span className="rounded-full bg-[#0B1E36] px-2.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                Modèle STECOS
              </span>
            )}
            {draft.vr_compatible && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <Glasses className="h-3 w-3" />
                Compatible VR
              </span>
            )}
            {linkedMediaCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF9FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/30">
                <ImageIcon className="h-3 w-3 text-[#00A3E0]" />
                {linkedMediaCount} image{linkedMediaCount > 1 ? "s" : ""}
              </span>
            )}
          </div>

          <h2
            id="ecos-viewer-modal-title"
            className="mt-2.5 font-display text-lg sm:text-xl font-bold tracking-tight text-[#0B1E36]"
          >
            {draft.title}
          </h2>

          {draft.competences.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {draft.competences.map((comp) => (
                <span
                  key={comp}
                  className="rounded-md border border-[#00A3E0]/25 bg-[#EEF9FE]/80 px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                >
                  {comp}
                </span>
              ))}
            </div>
          )}

          {/* Barre d'onglets de la fiche ECOS */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                    active
                      ? "bg-[#0B1E36] text-white shadow-sm"
                      : "bg-white text-[#475569] ring-1 ring-[#E2E8F0] hover:border-[#00A3E0]/40 hover:text-[#0B1E36]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5",
                      active ? "text-[#38BDF8]" : "text-[#00A3E0]"
                    )}
                  />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px]",
                        active
                          ? "bg-white/20 text-white"
                          : "bg-[#F1F5F9] text-[#475569]"
                      )}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Contenu défilant détaillé */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-5">
          {/* Images cliniques associées à la fiche ECOS (lightbox plein écran + téléchargement) */}
          <EcosLinkedMediaGallery
            ecosCaseId={ecosCase.id}
            readOnly
            compact
            onCountChange={setLinkedMediaCount}
          />

          {stecosStation ? (
            <>
              {/* VUE STECOS COMPLÈTE */}
              {activeTab === "candidat" && (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-[#00A3E0]/25 bg-[#EEF9FE]/50 p-4 sm:p-5 space-y-3">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0369A1]">
                      <GraduationCap className="h-4 w-4 text-[#00A3E0]" />
                      Synopsis — Étudiant évalué
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Rôle
                        </p>
                        <p className="mt-1 text-sm text-[#0B1E36]">
                          {stecosStation.synopsis.etudiant.role || "—"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Lieu
                        </p>
                        <p className="mt-1 text-sm text-[#0B1E36]">
                          {stecosStation.synopsis.etudiant.lieu || "—"}
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Contexte clinique (vignette porte)
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                        {stecosStation.synopsis.etudiant.contexte_clinique || "—"}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                        <p className="text-xs font-bold text-emerald-900">
                          Vous devez…
                        </p>
                        <ul className="mt-2 space-y-1.5 text-xs text-emerald-950 list-disc pl-4">
                          {stecosStation.synopsis.etudiant.consignes_vous_devez.map(
                            (c, i) => (
                              <li key={i}>{c}</li>
                            )
                          )}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-[#8B0E3E]/25 bg-[#FDF2F6]/60 p-3.5">
                        <p className="text-xs font-bold text-[#8B0E3E]">
                          Vous ne devez pas…
                        </p>
                        <ul className="mt-2 space-y-1.5 text-xs text-[#6B0B30] list-disc pl-4">
                          {stecosStation.synopsis.etudiant.consignes_vous_ne_devez_pas.map(
                            (c, i) => (
                              <li key={i}>{c}</li>
                            )
                          )}
                        </ul>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3 shadow-card">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
                      <ListChecks className="h-4 w-4 text-[#8B0E3E]" />
                      Synopsis — Examinateur
                    </h3>
                    <div>
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Explication du scénario
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                        {stecosStation.synopsis.examinateur.explication_scenario ||
                          "—"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Consignes réservées à l&apos;examinateur
                      </p>
                      <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#334155]">
                        {stecosStation.synopsis.examinateur.consignes_examinateur ||
                          "—"}
                      </p>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === "patient" && (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3.5 shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
                        <UserRound className="h-4 w-4 text-[#00A3E0]" />
                        Participant Standardisé (PS)
                      </h3>
                      <span className="rounded-full bg-[#EEF9FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                        {stecosStation.synopsis.participant_standardise.format}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Installation / Mise en scène
                        </p>
                        <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#334155]">
                          {stecosStation.synopsis.participant_standardise
                            .installation || "—"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Attitude &amp; État d&apos;esprit
                        </p>
                        <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#334155]">
                          {stecosStation.synopsis.participant_standardise
                            .attitude_etat_esprit || "—"}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Histoire clinique complète
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                        {stecosStation.synopsis.participant_standardise
                          .histoire_clinique || "—"}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#00A3E0]/30 bg-[#EEF9FE]/60 p-3.5">
                      <p className="text-[11px] font-bold text-[#0369A1]">
                        Phrase de démarrage
                      </p>
                      <p className="mt-1 text-sm italic font-medium text-[#0B1E36]">
                        « {stecosStation.synopsis.participant_standardise.phrase_demarrage} »
                      </p>
                    </div>

                    {stecosStation.synopsis.participant_standardise.phrases_relance
                      .length > 0 && (
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Phrases de relance
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs text-[#334155] list-disc pl-4">
                          {stecosStation.synopsis.participant_standardise.phrases_relance.map(
                            (p, i) => (
                              <li key={i}>{p}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                    {stecosStation.synopsis.participant_standardise
                      .tableau_conditionnel.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-bold text-[#0B1E36]">
                          Tableau conditionnel (Action étudiant → Réponse PS)
                        </p>
                        <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                                <th className="px-2.5 py-2 font-semibold text-[#475569] w-10 text-center">
                                  #
                                </th>
                                <th className="px-3 py-2 font-semibold text-[#475569] w-1/2">
                                  Action / Question de l&apos;étudiant
                                </th>
                                <th className="px-3 py-2 font-semibold text-[#475569] w-1/2">
                                  Réaction / Réponse du PS
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0]">
                              {stecosStation.synopsis.participant_standardise.tableau_conditionnel.map(
                                (row, idx) => (
                                  <tr key={row.id || idx} className="bg-white">
                                    <td className="px-2.5 py-2 align-top text-center font-mono text-[11px] font-bold text-[#8B0E3E]">
                                      {idx + 1}
                                    </td>
                                    <td className="px-3 py-2 align-top font-medium text-[#0B1E36]">
                                      {row.action_question_etudiant}
                                    </td>
                                    <td className="px-3 py-2 align-top text-[#334155]">
                                      {row.reaction_reponse_ps}
                                    </td>
                                  </tr>
                                )
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {stecosStation.synopsis.participant_standardise
                      .reponses_neutres_imprevues && (
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Réponses neutres aux questions imprévues
                        </p>
                        <p className="mt-1 whitespace-pre-line text-xs text-[#334155]">
                          {
                            stecosStation.synopsis.participant_standardise
                              .reponses_neutres_imprevues
                          }
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeTab === "grille" && (
                <div className="space-y-5">
                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0369A1]">
                        <ClipboardCheck className="h-4 w-4 text-[#00A3E0]" />
                        Aptitudes cliniques &amp; techniques (Observé = 1 / Non
                        observé = 0)
                      </h3>
                      <span className="rounded-full bg-[#EEF9FE] px-2.5 py-0.5 text-[11px] font-bold text-[#0369A1]">
                        {
                          stecosStation.grille_evaluation.aptitudes_cliniques
                            .length
                        }{" "}
                        items
                      </span>
                    </div>

                    <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                      {stecosStation.grille_evaluation.aptitudes_cliniques.map(
                        (item, idx) => {
                          const pts =
                            typeof item.points === "number" &&
                            Number.isFinite(item.points)
                              ? item.points
                              : 1;
                          const badgeText = item.bareme?.trim()
                            ? item.bareme.trim()
                            : pts === 1
                            ? "0 / 1"
                            : `${pts} pt${pts > 1 ? "s" : ""}`;
                          return (
                            <div
                              key={item.id || idx}
                              className="flex items-start justify-between gap-3 p-3 bg-white"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#0B1E36]">
                                  {idx + 1}. {item.libelle}
                                </p>
                                {item.criteres_acceptation && (
                                  <p className="mt-1 text-[11px] text-[#64748B]">
                                    {item.criteres_acceptation}
                                  </p>
                                )}
                              </div>
                              <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                                {badgeText}
                              </span>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </section>

                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-3">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#8B0E3E]">
                      <MessageSquareText className="h-4 w-4 text-[#8B0E3E]" />
                      Communication &amp; attitudes (5 niveaux : 0 à 1)
                    </h3>
                    <div className="space-y-3">
                      {stecosStation.grille_evaluation.communication_attitudes.map(
                        (comm, idx) => (
                          <div
                            key={comm.id || idx}
                            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2"
                          >
                            <p className="text-xs font-bold text-[#0B1E36]">
                              C{idx + 1}. {comm.libelle}
                            </p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-[11px]">
                              {[
                                { k: "0", v: comm.niveau_0 },
                                { k: "0,25", v: comm.niveau_0_25 },
                                { k: "0,5", v: comm.niveau_0_5 },
                                { k: "0,75", v: comm.niveau_0_75 },
                                { k: "1", v: comm.niveau_1 },
                              ].map((lvl) => (
                                <div
                                  key={lvl.k}
                                  className="rounded-lg border border-[#E2E8F0] bg-white p-2"
                                >
                                  <span className="font-mono font-bold text-[#8B0E3E]">
                                    {lvl.k}
                                  </span>
                                  <p className="mt-0.5 text-[#475569] leading-snug">
                                    {lvl.v || "—"}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </section>

                  <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5 space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                      Performance globale (hors calcul de note · 0 à 4)
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-[11px]">
                      {stecosStation.grille_evaluation.performance_globale.map(
                        (lvl) => (
                          <div
                            key={lvl.score}
                            className="rounded-xl border border-[#E2E8F0] bg-white p-2.5"
                          >
                            <p className="font-bold text-[#0B1E36]">
                              {lvl.score} · {lvl.label}
                            </p>
                            <p className="mt-1 text-[#64748B] leading-snug">
                              {lvl.descripteur || "—"}
                            </p>
                          </div>
                        )
                      )}
                    </div>
                  </section>
                </div>
              )}

              {activeTab === "docimologie" && (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                      Informations &amp; Liens R2C
                    </h3>
                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <dt className="text-[#64748B]">Tranche d&apos;âge</dt>
                        <dd className="mt-1 font-semibold text-[#0B1E36]">
                          {stecosStation.informations_et_liens.tranche_age || "—"}
                        </dd>
                      </div>
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <dt className="text-[#64748B]">Lieu de soins</dt>
                        <dd className="mt-1 font-semibold text-[#0B1E36]">
                          {stecosStation.informations_et_liens.lieu_de_soins ||
                            "—"}
                        </dd>
                      </div>
                    </dl>
                    {stecosStation.informations_et_liens.items_r2c.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-[#64748B]">
                          Items R2C liés
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {stecosStation.informations_et_liens.items_r2c.map(
                            (it, i) => (
                              <span
                                key={i}
                                className="rounded-md bg-[#EEF9FE] px-2 py-0.5 text-[11px] font-medium text-[#0369A1] ring-1 ring-[#00A3E0]/25"
                              >
                                {it}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                      Documents &amp; Matériel requis
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <p className="font-bold text-[#0B1E36]">
                          Remis au début
                        </p>
                        <ul className="mt-1.5 space-y-1 text-[#475569] list-disc pl-4">
                          {stecosStation.synopsis.documents_et_materiel
                            .documents_debut.length > 0 ? (
                            stecosStation.synopsis.documents_et_materiel.documents_debut.map(
                              (d, i) => <li key={i}>{d}</li>
                            )
                          ) : (
                            <li className="list-none italic text-[#94A3B8]">
                              Aucun
                            </li>
                          )}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <p className="font-bold text-[#0B1E36]">
                          Remis en cours
                        </p>
                        <ul className="mt-1.5 space-y-1 text-[#475569] list-disc pl-4">
                          {stecosStation.synopsis.documents_et_materiel
                            .documents_en_cours.length > 0 ? (
                            stecosStation.synopsis.documents_et_materiel.documents_en_cours.map(
                              (d, i) => <li key={i}>{d}</li>
                            )
                          ) : (
                            <li className="list-none italic text-[#94A3B8]">
                              Aucun
                            </li>
                          )}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                        <p className="font-bold text-[#0B1E36]">
                          Accessoires &amp; Matériel
                        </p>
                        <ul className="mt-1.5 space-y-1 text-[#475569] list-disc pl-4">
                          {stecosStation.synopsis.documents_et_materiel
                            .accessoires_materiel.length > 0 ? (
                            stecosStation.synopsis.documents_et_materiel.accessoires_materiel.map(
                              (d, i) => <li key={i}>{d}</li>
                            )
                          ) : (
                            <li className="list-none italic text-[#94A3B8]">
                              Aucun
                            </li>
                          )}
                        </ul>
                      </div>
                    </div>
                  </section>

                  {stecosStation.references_francaises &&
                    stecosStation.references_francaises.length > 0 && (
                      <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3.5 text-[11px] text-[#475569]">
                        <h3 className="font-bold uppercase tracking-wider text-[10px] text-[#64748B]">
                          Références françaises mobilisées (R2C / HAS / Collèges)
                        </h3>
                        <ul className="mt-1.5 space-y-1 list-disc pl-4">
                          {stecosStation.references_francaises.map((ref, idx) => (
                            <li key={idx}>{ref}</li>
                          ))}
                        </ul>
                      </section>
                    )}
                </div>
              )}
            </>
          ) : (
            <>
              {/* VUE FICHE ECOS STANDARD (importée / analysée) */}
              {activeTab === "candidat" && (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-[#00A3E0]/25 bg-[#EEF9FE]/50 p-4 sm:p-5 space-y-3.5">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0369A1]">
                      <FileText className="h-4 w-4 text-[#00A3E0]" />
                      Consignes pour le candidat ({draft.candidate_brief.duration_minutes}{" "}
                      min)
                    </h3>

                    <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Contexte clinique
                      </p>
                      <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                        {draft.candidate_brief.context?.trim() || (
                          <span className="italic text-[#94A3B8]">
                            Non renseigné.
                          </span>
                        )}
                      </p>
                    </div>

                    {draft.candidate_brief.mission?.trim() && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          Mission attendue
                        </p>
                        <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-emerald-950">
                          {draft.candidate_brief.mission}
                        </p>
                      </div>
                    )}

                    {draft.candidate_brief.do_not?.trim() && (
                      <div className="rounded-xl border border-[#8B0E3E]/25 bg-[#FDF2F6]/60 p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#8B0E3E]">
                          Limites / Ce qui n&apos;est pas attendu
                        </p>
                        <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#6B0B30]">
                          {draft.candidate_brief.do_not}
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeTab === "patient" && (
                <div className="space-y-3.5">
                  {[
                    {
                      label: "Identité & Motif de consultation",
                      value: draft.patient_profile.identity,
                    },
                    {
                      label: "Attitude & Comportement",
                      value: draft.patient_profile.attitude,
                    },
                    {
                      label: "Éléments dits spontanément",
                      value: draft.patient_profile.spontaneous_statements,
                    },
                    {
                      label: "Réponses aux questions ouvertes",
                      value: draft.patient_profile.answers_open_questions,
                    },
                    {
                      label: "Réponses uniquement sur questions ciblées / fermées",
                      value: draft.patient_profile.answers_closed_questions,
                    },
                    {
                      label: "Constantes vitales & Examen physique",
                      value: draft.patient_profile.clinical_constants,
                    },
                  ].map((block) => (
                    <section
                      key={block.label}
                      className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-card"
                    >
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                        {block.label}
                      </h4>
                      <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                        {block.value?.trim() || (
                          <span className="italic text-[#94A3B8]">
                            Non renseigné.
                          </span>
                        )}
                      </p>
                    </section>
                  ))}
                </div>
              )}

              {activeTab === "grille" && (
                <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
                      <ClipboardCheck className="h-4 w-4 text-[#00A3E0]" />
                      Grille critériée d&apos;évaluation ({draft.examiner_grid.length}{" "}
                      critères)
                    </h3>
                    <span className="rounded-full bg-[#EEF9FE] px-3 py-0.5 text-xs font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/30">
                      Total : {totalPoints} pts
                    </span>
                  </div>

                  {draft.examiner_grid.length === 0 ? (
                    <p className="text-xs italic text-[#94A3B8]">
                      Aucun critère renseigné dans cette grille.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                      {draft.examiner_grid.map((crit, idx) => (
                        <div
                          key={crit.id || idx}
                          className="flex items-start justify-between gap-3 p-3.5 bg-white"
                        >
                          <div className="min-w-0 space-y-1">
                            <span className="inline-flex rounded-md bg-[#EEF9FE] px-2 py-0.5 text-[10px] font-semibold text-[#0369A1]">
                              {crit.competence}
                            </span>
                            <p className="text-xs font-semibold text-[#0B1E36]">
                              {idx + 1}. {crit.criterion}
                            </p>
                            {crit.expected_detail && (
                              <p className="text-[11px] text-[#64748B]">
                                {crit.expected_detail}
                              </p>
                            )}
                          </div>
                          <span className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-700">
                            {crit.points} pt{crit.points > 1 ? "s" : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {activeTab === "docimologie" && (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-card space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                      Synthèse docimologique
                    </h3>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                      {draft.docimology.summary?.trim() || (
                        <span className="italic text-[#94A3B8]">
                          Aucune synthèse docimologique renseignée.
                        </span>
                      )}
                    </p>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Points forts
                        </p>
                        <ul className="mt-2 space-y-1 text-xs text-emerald-950 list-disc pl-4">
                          {draft.docimology.strengths.length > 0 ? (
                            draft.docimology.strengths.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))
                          ) : (
                            <li className="list-none italic text-[#64748B]">
                              Non précisés
                            </li>
                          )}
                        </ul>
                      </div>

                      <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                        <p className="text-xs font-bold text-amber-900">
                          Axes d&apos;amélioration
                        </p>
                        <ul className="mt-2 space-y-1 text-xs text-amber-950 list-disc pl-4">
                          {draft.docimology.improvements.length > 0 ? (
                            draft.docimology.improvements.map((imp, i) => (
                              <li key={i}>{imp}</li>
                            ))
                          ) : (
                            <li className="list-none italic text-[#64748B]">
                              Non précisés
                            </li>
                          )}
                        </ul>
                      </div>
                    </div>
                  </section>

                  {(draft.docimology.vr_suitability_reason ||
                    draft.docimology.vr_pedagogical_objective ||
                    draft.docimology.vr_pitch) && (
                    <section className="rounded-2xl border border-[#00A3E0]/25 bg-gradient-to-br from-[#EEF9FE]/70 via-white to-[#FDF2F6]/30 p-4 sm:p-5 space-y-3">
                      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0369A1]">
                        <Glasses className="h-4 w-4 text-[#00A3E0]" />
                        Potentiel &amp; Déclinaison Réalité Virtuelle
                      </h3>
                      {draft.docimology.vr_environment_suggestion && (
                        <p className="text-xs text-[#475569]">
                          <strong className="text-[#0B1E36]">
                            Décor suggéré :
                          </strong>{" "}
                          {draft.docimology.vr_environment_suggestion}
                        </p>
                      )}
                      {draft.docimology.vr_pedagogical_objective && (
                        <p className="text-xs leading-relaxed text-[#334155]">
                          <strong className="text-[#0B1E36]">
                            Objectif d&apos;immersion :
                          </strong>{" "}
                          {draft.docimology.vr_pedagogical_objective}
                        </p>
                      )}
                      {draft.docimology.vr_pitch && (
                        <p className="text-xs leading-relaxed text-[#334155]">
                          <strong className="text-[#0B1E36]">Pitch VR :</strong>{" "}
                          {draft.docimology.vr_pitch}
                        </p>
                      )}
                      {draft.docimology.vr_suitability_reason && (
                        <p className="text-xs leading-relaxed text-[#475569]">
                          {draft.docimology.vr_suitability_reason}
                        </p>
                      )}
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Pied de fenêtre */}
        <div className="flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5 sm:px-6">
          <span className="text-[11px] text-[#64748B]">
            Consultation en surimpression — la fermeture vous ramène directement
            sur la fiche SDD.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1E36] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#122B4A]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#38BDF8]" />
            Fermer et revenir à la SDD
          </button>
        </div>
      </div>
    </div>
  );
}
