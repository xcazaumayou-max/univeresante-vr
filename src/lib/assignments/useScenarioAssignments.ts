"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type {
  ScenarioAssignment,
  ScenarioAssignmentType,
} from "@/types/database";

interface UseScenarioAssignmentsOptions {
  scenarioType: ScenarioAssignmentType;
  supabaseConfigured: boolean;
  isPreviewMode: boolean;
  currentUserId: string | null;
  canAssign: boolean;
}

export function useScenarioAssignments({
  scenarioType,
  supabaseConfigured,
  isPreviewMode,
  currentUserId,
  canAssign,
}: UseScenarioAssignmentsOptions) {
  const [assignments, setAssignments] = useState<ScenarioAssignment[]>([]);

  const fetchAssignments = useCallback(async () => {
    if (isPreviewMode || !supabaseConfigured) return;
    const supabase = createClient();
    if (!supabase) return;

    const { data, error } = await supabase
      .from("scenario_assignments")
      .select("*")
      .eq("scenario_type", scenarioType)
      .order("assigned_at", { ascending: true });

    if (!error && data) {
      setAssignments(data as ScenarioAssignment[]);
    }
  }, [isPreviewMode, supabaseConfigured, scenarioType]);

  useEffect(() => {
    void fetchAssignments();

    if (isPreviewMode || !supabaseConfigured) return;
    const supabase = createClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`univeresante-assignments-${scenarioType}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "scenario_assignments",
          filter: `scenario_type=eq.${scenarioType}`,
        },
        () => {
          void fetchAssignments();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchAssignments, isPreviewMode, supabaseConfigured, scenarioType]);

  const assignmentsByScenarioId = useMemo(() => {
    const map: Record<string, ScenarioAssignment[]> = {};
    assignments.forEach((row) => {
      if (!map[row.scenario_id]) {
        map[row.scenario_id] = [];
      }
      map[row.scenario_id].push(row);
    });
    return map;
  }, [assignments]);

  const myAssignedScenarioIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentUserId) return set;
    assignments.forEach((row) => {
      if (row.user_id === currentUserId) {
        set.add(row.scenario_id);
      }
    });
    return set;
  }, [assignments, currentUserId]);

  const assignRegisteredUser = useCallback(
    async (
      scenarioId: string,
      type: ScenarioAssignmentType,
      userId: string
    ): Promise<string | null> => {
      if (!canAssign) {
        return "Action réservée au Super-Administrateur.";
      }

      if (isPreviewMode || !supabaseConfigured) {
        const created: ScenarioAssignment = {
          id: `local-assign-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          scenario_id: scenarioId,
          scenario_type: type,
          user_id: userId,
          external_name: null,
          assigned_by: currentUserId,
          assigned_at: new Date().toISOString(),
        };
        setAssignments((prev) => [...prev, created]);
        return null;
      }

      const supabase = createClient();
      if (!supabase) return "Client Supabase indisponible.";

      const { data, error } = await supabase
        .from("scenario_assignments")
        .insert({
          scenario_id: scenarioId,
          scenario_type: type,
          user_id: userId,
          external_name: null,
          assigned_by: currentUserId,
        })
        .select("*")
        .single();

      if (error) {
        if (error.message.toLowerCase().includes("scenario_assignments")) {
          return "Exécutez d'abord supabase/migrations/016_scenario_assignments.sql dans le SQL Editor de Supabase.";
        }
        return error.message;
      }

      if (data) {
        setAssignments((prev) => [...prev, data as ScenarioAssignment]);
      }
      return null;
    },
    [canAssign, currentUserId, isPreviewMode, supabaseConfigured]
  );

  const assignExternalName = useCallback(
    async (
      scenarioId: string,
      type: ScenarioAssignmentType,
      externalName: string
    ): Promise<string | null> => {
      if (!canAssign) {
        return "Action réservée au Super-Administrateur.";
      }
      const clean = externalName.trim();
      if (!clean) return "Veuillez saisir un nom.";

      // Vérifie doublon local insensible à la casse
      const duplicate = (assignmentsByScenarioId[scenarioId] ?? []).some(
        (a) =>
          !a.user_id &&
          (a.external_name ?? "").trim().toLowerCase() === clean.toLowerCase()
      );
      if (duplicate) {
        return `« ${clean} » est déjà attribué à ce scénario.`;
      }

      if (isPreviewMode || !supabaseConfigured) {
        const created: ScenarioAssignment = {
          id: `local-ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          scenario_id: scenarioId,
          scenario_type: type,
          user_id: null,
          external_name: clean,
          assigned_by: currentUserId,
          assigned_at: new Date().toISOString(),
        };
        setAssignments((prev) => [...prev, created]);
        return null;
      }

      const supabase = createClient();
      if (!supabase) return "Client Supabase indisponible.";

      const { data, error } = await supabase
        .from("scenario_assignments")
        .insert({
          scenario_id: scenarioId,
          scenario_type: type,
          user_id: null,
          external_name: clean,
          assigned_by: currentUserId,
        })
        .select("*")
        .single();

      if (error) {
        if (error.message.toLowerCase().includes("scenario_assignments")) {
          return "Exécutez d'abord supabase/migrations/016_scenario_assignments.sql dans le SQL Editor de Supabase.";
        }
        if (error.message.toLowerCase().includes("duplicate")) {
          return `« ${clean} » est déjà attribué à ce scénario.`;
        }
        return error.message;
      }

      if (data) {
        setAssignments((prev) => [...prev, data as ScenarioAssignment]);
      }
      return null;
    },
    [
      assignmentsByScenarioId,
      canAssign,
      currentUserId,
      isPreviewMode,
      supabaseConfigured,
    ]
  );

  const removeAssignment = useCallback(
    async (assignmentId: string): Promise<string | null> => {
      if (!canAssign) {
        return "Action réservée au Super-Administrateur.";
      }

      if (isPreviewMode || !supabaseConfigured) {
        setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
        return null;
      }

      const supabase = createClient();
      if (!supabase) return "Client Supabase indisponible.";

      const { error } = await supabase
        .from("scenario_assignments")
        .delete()
        .eq("id", assignmentId);

      if (error) {
        return error.message;
      }

      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      return null;
    },
    [canAssign, isPreviewMode, supabaseConfigured]
  );

  return {
    assignments,
    assignmentsByScenarioId,
    myAssignedScenarioIds,
    assignRegisteredUser,
    assignExternalName,
    removeAssignment,
    refreshAssignments: fetchAssignments,
  };
}
