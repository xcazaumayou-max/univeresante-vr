"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCheck,
  Edit3,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useGeminiSettings } from "@/lib/gemini/settings";
import { formatAiModelBadge } from "@/lib/ai/provider";
import { AiFallbackNotice } from "@/components/ai/AiFallbackNotice";
import type { StecosStation } from "@/lib/ecos/stecos-generator";
import {
  applyCompletionSectionToStation,
  completeMissingEcosSections,
  detectMissingEcosSections,
  type CompletionSectionId,
  type EcosCompletionProposal,
  type MissingSectionReport,
} from "@/lib/ecos/stecos-completer";

interface EcosCompletionAssistantProps {
  station: StecosStation;
  externalTrigger?: {
    section: CompletionSectionId;
    allowEnrich?: boolean;
    nonce: number;
  } | null;
  onLoadingChange?: (target: "all" | CompletionSectionId | null) => void;
  onApplyStation: (
    nextStation: StecosStation,
    appliedSections: CompletionSectionId[],
    snapshotBefore: StecosStation
  ) => void;
  onNavigateTab: (tab: "informations" | "synopsis" | "grille") => void;
}

const SECTION_TAB_MAP: Record<
  CompletionSectionId,
  "informations" | "synopsis" | "grille"
> = {
  communication: "grille",
  performance_globale: "grille",
  consignes: "synopsis",
  participant_standardise: "synopsis",
  metadonnees: "informations",
};

const SECTION_TITLES: Record<CompletionSectionId, string> = {
  communication: "Communication et attitudes (référentiel UNESS)",
  performance_globale: "Échelle de Performance globale (0 à 4)",
  consignes: "Consignes étudiant / examinateur",
  participant_standardise: "Participant Standardisé (PS)",
  metadonnees: "Métadonnées & Références françaises",
};

function getAvailableProposalSections(
  proposal: EcosCompletionProposal | null
): CompletionSectionId[] {
  if (!proposal) return [];
  const ids: CompletionSectionId[] = [];
  if (
    proposal.communication_attitudes &&
    proposal.communication_attitudes.length > 0
  ) {
    ids.push("communication");
  }
  if (proposal.performance_globale && proposal.performance_globale.length > 0) {
    ids.push("performance_globale");
  }
  if (proposal.consignes && Object.keys(proposal.consignes).length > 0) {
    ids.push("consignes");
  }
  if (
    proposal.participant_standardise &&
    Object.keys(proposal.participant_standardise).length > 0
  ) {
    ids.push("participant_standardise");
  }
  if (proposal.metadonnees && Object.keys(proposal.metadonnees).length > 0) {
    ids.push("metadonnees");
  }
  return ids;
}

function removeSectionFromProposal(
  proposal: EcosCompletionProposal,
  sectionId: CompletionSectionId
): EcosCompletionProposal | null {
  const next: EcosCompletionProposal = { ...proposal };
  if (sectionId === "communication") delete next.communication_attitudes;
  if (sectionId === "performance_globale") delete next.performance_globale;
  if (sectionId === "consignes") delete next.consignes;
  if (sectionId === "participant_standardise")
    delete next.participant_standardise;
  if (sectionId === "metadonnees") delete next.metadonnees;

  return getAvailableProposalSections(next).length > 0 ? next : null;
}

export function EcosCompletionAssistant({
  station,
  externalTrigger = null,
  onLoadingChange,
  onApplyStation,
  onNavigateTab,
}: EcosCompletionAssistantProps) {
  const { settings: aiSettings, isConfigured: isAiConfigured } =
    useGeminiSettings();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastHandledNonceRef = useRef<number>(0);

  const [loadingTarget, setLoadingTarget] = useState<
    "all" | CompletionSectionId | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [proposal, setProposal] = useState<EcosCompletionProposal | null>(null);

  useEffect(() => {
    onLoadingChange?.(loadingTarget);
  }, [loadingTarget, onLoadingChange]);

  // Réinitialise une proposition en attente si l'utilisateur bascule sur une autre station
  const stationIdentity = station.savedCaseId || station.clientKey || "";
  useEffect(() => {
    setProposal(null);
    setErrorMsg(null);
    setLoadingTarget(null);
  }, [stationIdentity]);

  const missingSections: MissingSectionReport[] = useMemo(
    () => detectMissingEcosSections(station),
    [station]
  );

  const pendingSectionIds = useMemo(
    () => getAvailableProposalSections(proposal),
    [proposal]
  );

  const handleRunCompletion = useCallback(
    async (target: "all" | CompletionSectionId, allowEnrich = false) => {
      if (!isAiConfigured) {
        setErrorMsg(
          "Aucune clé API IA configurée. Ajoutez une clé Google Gemini ou Groq dans Paramètres."
        );
        return;
      }

      setErrorMsg(null);
      setLoadingTarget(target);

      try {
        const result = await completeMissingEcosSections({
          station,
          sections: target === "all" ? undefined : [target],
          allowEnrich,
          provider: aiSettings.provider,
          groqApiKey: aiSettings.groqApiKey,
          geminiApiKey: aiSettings.apiKey,
          geminiModel: aiSettings.model,
        });

        const produced = getAvailableProposalSections(result);
        if (produced.length === 0) {
          setErrorMsg(
            "L'IA n'a proposé aucun complément supplémentaire exploitable pour cette section."
          );
          return;
        }

        // Fusionne avec d'éventuelles autres sections déjà en prévisualisation
        setProposal((prev) =>
          prev
            ? {
                ...prev,
                ...result,
                requestedSections: Array.from(
                  new Set([
                    ...prev.requestedSections,
                    ...result.requestedSections,
                  ])
                ),
              }
            : result
        );

        window.setTimeout(() => {
          containerRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }, 60);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Erreur lors de la complétion déduite par l'IA."
        );
      } finally {
        setLoadingTarget(null);
      }
    },
    [aiSettings, isAiConfigured, station]
  );

  // Déclencheur externe depuis un bouton dédié dans une section (ex. Communication et attitudes)
  useEffect(() => {
    if (!externalTrigger || externalTrigger.nonce === lastHandledNonceRef.current) {
      return;
    }
    lastHandledNonceRef.current = externalTrigger.nonce;
    void handleRunCompletion(
      externalTrigger.section,
      Boolean(externalTrigger.allowEnrich)
    );
  }, [externalTrigger, handleRunCompletion]);

  if (
    missingSections.length === 0 &&
    pendingSectionIds.length === 0 &&
    loadingTarget === null &&
    !errorMsg
  ) {
    return null;
  }

  const handleAcceptSection = (
    sectionId: CompletionSectionId,
    openTabAfter = false
  ) => {
    if (!proposal) return;
    const nextStation = applyCompletionSectionToStation(
      station,
      sectionId,
      proposal
    );
    onApplyStation(nextStation, [sectionId], station);
    setProposal((prev) =>
      prev ? removeSectionFromProposal(prev, sectionId) : null
    );
    if (openTabAfter) {
      onNavigateTab(SECTION_TAB_MAP[sectionId]);
    }
  };

  const handleDiscardSection = (sectionId: CompletionSectionId) => {
    setProposal((prev) =>
      prev ? removeSectionFromProposal(prev, sectionId) : null
    );
  };

  const handleAcceptAll = () => {
    if (!proposal || pendingSectionIds.length === 0) return;
    let nextStation = station;
    for (const secId of pendingSectionIds) {
      nextStation = applyCompletionSectionToStation(
        nextStation,
        secId,
        proposal
      );
    }
    onApplyStation(nextStation, pendingSectionIds, station);
    setProposal(null);
  };

  const isLoading = loadingTarget !== null;

  return (
    <div
      ref={containerRef}
      className="border-b border-violet-200/80 bg-gradient-to-r from-violet-50/75 via-[#EEF9FE]/60 to-white px-5 py-4 sm:px-6 space-y-3.5"
    >
      {/* Bandeau principal de détection des sections manquantes */}
      {missingSections.length > 0 && (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-bold text-violet-800 ring-1 ring-violet-200">
                <Wand2 className="h-3 w-3" />
                Complétion optionnelle
              </span>
              <p className="text-xs font-bold text-[#0B1E36]">
                Éléments manquants détectés (
                {missingSections.map((s) => s.label).join(", ")}) — Proposer un
                remplissage déduit
              </p>
            </div>
            <p className="text-[11px] text-[#475569]">
              Le contenu extrait du document source n&apos;est jamais modifié :
              seuls les champs vides reçoivent une suggestion à valider avant
              enregistrement.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleRunCompletion("all")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-[#0284C7] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingTarget === "all" ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Déduction IA en cours…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Compléter avec l&apos;IA
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Boutons ciblés par section manquante */}
      {missingSections.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-semibold text-[#64748B] mr-1">
            Ou compléter uniquement :
          </span>
          {missingSections.map((sec) => {
            const busyThis = loadingTarget === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                disabled={isLoading}
                onClick={() => void handleRunCompletion(sec.id)}
                title={`Champs manquants : ${sec.missingDetails.join(", ")}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-800 transition hover:border-violet-400 hover:bg-violet-50 disabled:opacity-50"
              >
                {busyThis ? (
                  <Loader2 className="h-3 w-3 animate-spin text-violet-600" />
                ) : (
                  <Sparkles className="h-3 w-3 text-violet-500" />
                )}
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Message d'erreur éventuel */}
      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <span>{errorMsg}</span>
          </div>
          {!isAiConfigured && (
            <Link
              href="/parametres"
              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] ring-1 ring-[#00A3E0]/30 hover:bg-[#EEF9FE]"
            >
              Configurer une clé IA
            </Link>
          )}
        </div>
      )}

      {/* Panneau de prévisualisation et validation des suggestions IA */}
      {proposal && pendingSectionIds.length > 0 && (
        <div className="rounded-2xl border border-violet-300/80 bg-white p-4 shadow-card space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800 ring-1 ring-violet-300/70">
                <Sparkles className="h-3 w-3" />
                Suggéré par l&apos;IA
              </span>
              <h4 className="font-display text-sm font-bold text-[#0B1E36]">
                Prévisualisation avant intégration ({pendingSectionIds.length}{" "}
                section{pendingSectionIds.length > 1 ? "s" : ""})
              </h4>
              <span className="rounded-md bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]">
                {formatAiModelBadge(proposal.aiMeta)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAcceptAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Tout accepter
              </button>
              <button
                type="button"
                onClick={() => setProposal(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Tout effacer
              </button>
            </div>
          </div>

          {proposal.aiMeta.fallbackUsed && (
            <AiFallbackNotice meta={proposal.aiMeta} />
          )}

          <div className="space-y-3">
            {pendingSectionIds.map((secId) => (
              <div
                key={secId}
                className="rounded-xl border border-violet-200 bg-violet-50/25 p-3.5 space-y-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                      <Sparkles className="h-2.5 w-2.5" />
                      Suggéré par l&apos;IA
                    </span>
                    <span className="text-xs font-bold text-[#0B1E36]">
                      {SECTION_TITLES[secId]}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAcceptSection(secId, false)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <Check className="h-3 w-3" />
                      Accepter
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAcceptSection(secId, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#00A3E0]/40 bg-[#EEF9FE] px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] transition hover:bg-[#DCF3FD]"
                    >
                      <Edit3 className="h-3 w-3" />
                      Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDiscardSection(secId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#64748B] transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3 w-3" />
                      Effacer
                    </button>
                  </div>
                </div>

                {/* Prévisualisation : Communication et attitudes */}
                {secId === "communication" &&
                  proposal.communication_attitudes && (
                    <div className="space-y-2.5">
                      {proposal.communication_attitudes.map((comm, idx) => (
                        <div
                          key={comm.id}
                          className="rounded-lg border border-[#8B0E3E]/20 bg-white p-3 space-y-2"
                        >
                          <p className="text-xs font-bold text-[#8B0E3E]">
                            C{idx + 1}. {comm.libelle}
                          </p>
                          <div className="grid grid-cols-1 gap-1.5 md:grid-cols-5 text-[11px]">
                            {[
                              { k: "0", v: comm.niveau_0 },
                              { k: "0,25", v: comm.niveau_0_25 },
                              { k: "0,5", v: comm.niveau_0_5 },
                              { k: "0,75", v: comm.niveau_0_75 },
                              { k: "1", v: comm.niveau_1 },
                            ].map((lvl) => (
                              <div
                                key={lvl.k}
                                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2"
                              >
                                <span className="font-mono text-[10px] font-bold text-[#8B0E3E]">
                                  Niveau {lvl.k}
                                </span>
                                <p className="mt-0.5 text-[#334155] leading-snug">
                                  {lvl.v}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Prévisualisation : Performance globale */}
                {secId === "performance_globale" &&
                  proposal.performance_globale && (
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-5 text-[11px]">
                      {proposal.performance_globale.map((lvl) => (
                        <div
                          key={lvl.score}
                          className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-[#0B1E36]">
                              {lvl.label}
                            </span>
                            <span className="rounded bg-[#0B1E36] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#38BDF8]">
                              {lvl.score}/4
                            </span>
                          </div>
                          <p className="text-[#475569] leading-snug">
                            {lvl.descripteur}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Prévisualisation : Consignes étudiant / examinateur */}
                {secId === "consignes" && proposal.consignes && (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2 text-xs">
                    {proposal.consignes.etudiant_role && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Rôle étudiant
                        </span>
                        <p className="mt-0.5 text-[#0B1E36]">
                          {proposal.consignes.etudiant_role}
                        </p>
                      </div>
                    )}
                    {proposal.consignes.etudiant_lieu && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Lieu étudiant
                        </span>
                        <p className="mt-0.5 text-[#0B1E36]">
                          {proposal.consignes.etudiant_lieu}
                        </p>
                      </div>
                    )}
                    {proposal.consignes.etudiant_contexte_clinique && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 md:col-span-2">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Contexte clinique
                        </span>
                        <p className="mt-0.5 whitespace-pre-line text-[#0B1E36]">
                          {proposal.consignes.etudiant_contexte_clinique}
                        </p>
                      </div>
                    )}
                    {proposal.consignes.etudiant_consignes_vous_devez && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-emerald-700">
                          Vous devez
                        </span>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[#334155]">
                          {proposal.consignes.etudiant_consignes_vous_devez.map(
                            (c, i) => (
                              <li key={i}>{c}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}
                    {proposal.consignes.etudiant_consignes_vous_ne_devez_pas && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#8B0E3E]">
                          Vous ne devez pas
                        </span>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[#334155]">
                          {proposal.consignes.etudiant_consignes_vous_ne_devez_pas.map(
                            (c, i) => (
                              <li key={i}>{c}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}
                    {proposal.consignes.examinateur_explication_scenario && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Explication scénario (examinateur)
                        </span>
                        <p className="mt-0.5 text-[#334155]">
                          {proposal.consignes.examinateur_explication_scenario}
                        </p>
                      </div>
                    )}
                    {proposal.consignes.examinateur_consignes_examinateur && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Consignes réservées à l&apos;examinateur
                        </span>
                        <p className="mt-0.5 text-[#334155]">
                          {proposal.consignes.examinateur_consignes_examinateur}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Prévisualisation : Participant Standardisé */}
                {secId === "participant_standardise" &&
                  proposal.participant_standardise && (
                    <div className="space-y-2 text-xs">
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {proposal.participant_standardise.installation && (
                          <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                            <span className="text-[10px] font-bold uppercase text-[#64748B]">
                              Installation PS
                            </span>
                            <p className="mt-0.5 text-[#334155]">
                              {proposal.participant_standardise.installation}
                            </p>
                          </div>
                        )}
                        {proposal.participant_standardise
                          .attitude_etat_esprit && (
                          <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                            <span className="text-[10px] font-bold uppercase text-[#64748B]">
                              Attitude / État d&apos;esprit
                            </span>
                            <p className="mt-0.5 text-[#334155]">
                              {
                                proposal.participant_standardise
                                  .attitude_etat_esprit
                              }
                            </p>
                          </div>
                        )}
                        {proposal.participant_standardise.phrase_demarrage && (
                          <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                            <span className="text-[10px] font-bold uppercase text-[#64748B]">
                              Phrase de démarrage
                            </span>
                            <p className="mt-0.5 italic text-[#0B1E36]">
                              «{" "}
                              {proposal.participant_standardise.phrase_demarrage}{" "}
                              »
                            </p>
                          </div>
                        )}
                        {proposal.participant_standardise
                          .reponses_neutres_imprevues && (
                          <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                            <span className="text-[10px] font-bold uppercase text-[#64748B]">
                              Réponses neutres imprévues
                            </span>
                            <p className="mt-0.5 text-[#334155]">
                              {
                                proposal.participant_standardise
                                  .reponses_neutres_imprevues
                              }
                            </p>
                          </div>
                        )}
                      </div>

                      {proposal.participant_standardise.tableau_conditionnel &&
                        proposal.participant_standardise.tableau_conditionnel
                          .length > 0 && (
                          <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                            <table className="w-full border-collapse text-left text-[11px]">
                              <thead>
                                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                                  <th className="px-2.5 py-1.5 font-semibold text-[#475569] w-1/2">
                                    Action / Question de l&apos;étudiant
                                  </th>
                                  <th className="px-2.5 py-1.5 font-semibold text-[#475569] w-1/2">
                                    Réaction / Réponse du PS
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E2E8F0]">
                                {proposal.participant_standardise.tableau_conditionnel.map(
                                  (row) => (
                                    <tr key={row.id}>
                                      <td className="px-2.5 py-1.5 font-medium text-[#0B1E36]">
                                        {row.action_question_etudiant}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-[#334155]">
                                        {row.reaction_reponse_ps}
                                      </td>
                                    </tr>
                                  )
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                    </div>
                  )}

                {/* Prévisualisation : Métadonnées & Références */}
                {secId === "metadonnees" && proposal.metadonnees && (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2 text-xs">
                    {proposal.metadonnees.sdd_code && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          SDD R2C suggérée
                        </span>
                        <p className="mt-0.5 font-semibold text-[#0369A1]">
                          {proposal.metadonnees.sdd_code}
                          {proposal.metadonnees.sdd_intitule
                            ? ` — ${proposal.metadonnees.sdd_intitule}`
                            : ""}
                        </p>
                      </div>
                    )}
                    {proposal.metadonnees.domaine_secondaire && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Domaine secondaire
                        </span>
                        <p className="mt-0.5 text-[#0B1E36]">
                          {proposal.metadonnees.domaine_secondaire}
                        </p>
                      </div>
                    )}
                    {proposal.metadonnees.tranche_age && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Tranche d&apos;âge
                        </span>
                        <p className="mt-0.5 text-[#0B1E36]">
                          {proposal.metadonnees.tranche_age}
                        </p>
                      </div>
                    )}
                    {proposal.metadonnees.lieu_de_soins && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Lieu de soins
                        </span>
                        <p className="mt-0.5 text-[#0B1E36]">
                          {proposal.metadonnees.lieu_de_soins}
                        </p>
                      </div>
                    )}
                    {proposal.metadonnees.items_r2c && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Items R2C liés
                        </span>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[#334155]">
                          {proposal.metadonnees.items_r2c.map((it, i) => (
                            <li key={i}>{it}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {proposal.metadonnees.references_francaises && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#64748B]">
                          Références françaises
                        </span>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[#334155]">
                          {proposal.metadonnees.references_francaises.map(
                            (ref, i) => (
                              <li key={i}>{ref}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
