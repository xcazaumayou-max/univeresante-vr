import React from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/AppShell";
import { isSuperAdminEmail } from "@/types/database";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Défense en profondeur côté serveur : aucune route protégée ne s'affiche sans session Supabase valide
  const supabase = await createClient();
  if (!supabase) {
    redirect("/login");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Blocage serveur des comptes en attente de validation ou refusés (hors Super-Admin)
  if (!isSuperAdminEmail(user.email)) {
    const { data: profileRow, error } = await supabase
      .from("profiles")
      .select("status")
      .eq("id", user.id)
      .maybeSingle();

    if (!error && profileRow) {
      const status = (profileRow as { status?: string | null }).status;
      if (status === "en_attente" || status === "refuse") {
        redirect("/en-attente");
      }
    }
  }

  return <AppShell>{children}</AppShell>;
}
