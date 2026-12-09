"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Loader2,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import type {
  ScenarioAssignment,
  ScenarioAssignmentType,
} from "@/types/database";
import type { ProfileSummary } from "@/lib/vr-production/sdd-referentiel";
import { resolveAssignmentLabel } from "@/components/assignments/AssignmentBadges";
import { cn, getInitials } from "@/lib/utils";

export interface AssignModalTarget {
  scenarioId: string;
  scenarioType: ScenarioAssignmentType;
  code?: string;
  title: string;
}

interface ScenarioAssignModalProps {
  target: AssignModalTarget | null;
  assignments: ScenarioAssignment[];
  profiles: ProfileSummary[];
  profilesById: Record<string, ProfileSummary>;
  onClose: () => void;
  onAssignRegisteredUser: (
    scenarioId: string,
    scenarioType: ScenarioAssignmentType,
    userId: string
  ) => Promise<string | null>;
  onAssignExternalName: (
    scenarioId: string,
    scenarioType: ScenarioAssignmentType,
    externalName: string
  ) => Promise<string | null>;
  onRemoveAssignment: (assignmentId: string) => Promise<string | null>;
}

export function ScenarioAssignModal({
  target,
  assignments,
  profiles,
  profilesById,
  onClose,
  onAssignRegisteredUser,
  onAssignExternalName,
  onRemoveAssignment,
}: ScenarioAssignModalProps) {
  const [userSearch, setUserSearch] = useState("");
  const [externalInput, setExternalInput] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setUserSearch("");
    setExternalInput("");
    setErrorMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, onClose]);

  const assignedUserMap = useMemo(() => {
    const map = new Map<string, ScenarioAssignment>();
    assignments.forEach((a) => {
      if (a.user_id) map.set(a.user_id, a);
    });
    return map;
  }, [assignments]);

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const sorted = [...profiles].sort((a, b) => {
      const nameA = a.full_name?.trim() || a.email;
      const nameB = b.full_name?.trim() || b.email;
      return nameA.localeCompare(nameB, "fr");
    });
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        (p.full_name ?? "").toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
    );
  }, [profiles, userSearch]);

  if (!target) return null;

  const handleToggleUser = async (profileId: string) => {
    setErrorMsg(null);
    setBusyKey(`user-${profileId}`);
    try {
      const existing = assignedUserMap.get(profileId);
      const err = existing
        ? await onRemoveAssignment(existing.id)
        : await onAssignRegisteredUser(
            target.scenarioId,
            target.scenarioType,
            profileId
          );
      if (err) setErrorMsg(err);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = externalInput.trim();
    if (!clean) return;
    setErrorMsg(null);
    setBusyKey("external-add");
    try {
      const err = await onAssignExternalName(
        target.scenarioId,
        target.scenarioType,
        clean
      );
      if (err) {
        setErrorMsg(err);
      } else {
        setExternalInput("");
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemove = async (assignmentId: string) => {
    setErrorMsg(null);
    setBusyKey(`rm-${assignmentId}`);
    try {
      const err = await onRemoveAssignment(assignmentId);
      if (err) setErrorMsg(err);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Attribuer ${target.title}`}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#0B1E36]/60 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-white shadow-sm">
              <UserPlus className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-display text-base font-bold text-[#0B1E36]">
                  Attribuer le scénario
                </h3>
                {target.code && (
                  <span className="rounded bg-[#EEF9FE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0369A1] ring-1 ring-[#00A3E0]/25">
                    {target.code}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-[#64748B]">
                {target.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#0B1E36]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Attributions actuelles (suppression en 1 clic) */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#0B1E36]">
              Attributions actuelles ({assignments.length})
            </span>

            {assignments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]">
                Aucune personne attribuée — statut actuel :{" "}
                <strong>Non attribué</strong>.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/80 p-2.5">
                {assignments.map((a) => {
                  const { label, isExternal } = resolveAssignmentLabel(
                    a,
                    profilesById
                  );
                  const removing = busyKey === `rm-${a.id}`;
                  return (
                    <span
                      key={a.id}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold",
                        isExternal
                          ? "border border-dashed border-amber-400 bg-amber-50 text-amber-900"
                          : "bg-[#EEF9FE] text-[#0369A1] ring-1 ring-[#00A3E0]/30"
                      )}
                    >
                      {isExternal ? (
                        <UserRound className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5 text-[#00A3E0]" />
                      )}
                      <span>{label}</span>
                      {isExternal && (
                        <span className="rounded bg-amber-200/70 px-1 py-[1px] text-[9px] font-medium text-amber-900">
                          Externe
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => void handleRemove(a.id)}
                        aria-label={`Retirer ${label}`}
                        className="ml-0.5 rounded p-0.5 hover:bg-black/10 disabled:opacity-50"
                      >
                        {removing ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <X className="h-3 w-3" />
                        )}
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* 1. Utilisateurs inscrits (multi-sélection) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1E36]">
                <UserCheck className="h-3.5 w-3.5 text-[#00A3E0]" />
                Utilisateurs inscrits sur l&apos;application
              </span>
              <span className="text-[11px] text-[#64748B]">
                {profiles.length} compte{profiles.length > 1 ? "s" : ""}
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filtrer par nom ou e-mail…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="max-h-48 divide-y divide-[#E2E8F0] overflow-y-auto rounded-xl border border-[#E2E8F0]">
              {filteredProfiles.length === 0 ? (
                <p className="py-5 text-center text-xs text-[#64748B]">
                  Aucun compte trouvé.
                </p>
              ) : (
                filteredProfiles.map((p) => {
                  const displayName =
                    p.full_name?.trim() || p.email.split("@")[0] || "Utilisateur";
                  const isAssigned = assignedUserMap.has(p.id);
                  const isBusy = busyKey === `user-${p.id}`;

                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleUser(p.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition",
                        isAssigned
                          ? "bg-[#EEF9FE]/70 hover:bg-[#EEF9FE]"
                          : "bg-white hover:bg-[#F8FAFC]"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0B1E36] to-[#00A3E0] text-[10px] font-bold text-white">
                          {getInitials(displayName)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#0B1E36]">
                            {displayName}
                          </p>
                          <p className="truncate text-[11px] text-[#64748B]">
                            {p.email}
                          </p>
                        </div>
                      </div>

                      <span
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                          isAssigned
                            ? "border-[#00A3E0] bg-[#00A3E0] text-white"
                            : "border-[#CBD5E1] bg-white text-transparent"
                        )}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin text-[#00A3E0]" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* 2. Intervenants externes en texte libre (sans compte) */}
          <form
            onSubmit={handleAddExternal}
            className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5"
          >
            <label
              htmlFor="external-assignee-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-amber-950"
            >
              <UserRound className="h-3.5 w-3.5 text-amber-600" />
              Ajouter une personne externe (texte libre, sans compte)
            </label>
            <div className="flex gap-2">
              <input
                id="external-assignee-input"
                type="text"
                value={externalInput}
                onChange={(e) => setExternalInput(e.target.value)}
                placeholder="Ex. Dr Martin (externe), Pr Dupont…"
                className="flex-1 rounded-xl border border-amber-300/80 bg-white px-3 py-2 text-xs text-[#0B1E36] placeholder:text-[#94A3B8] focus:border-[#00A3E0] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyKey === "external-add" || !externalInput.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0B1E36] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#122B4A] disabled:opacity-50"
              >
                {busyKey === "external-add" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Ajouter
              </button>
            </div>
          </form>
        </div>

        {/* Pied */}
        <div className="flex justify-end border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#0B1E36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122B4A]"
          >
            Terminer
          </button>
        </div>
      </div>
    </div>
  );
}
