import { NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";
import { isSuperAdminEmail } from "@/types/database";

const FORBIDDEN_RESPONSE = {
  error: "Accès refusé. Action réservée au Super Admin.",
};

export async function DELETE(request: Request) {
  try {
    // 1. Vérification stricte Super-Admin exclusif
    const supabaseServer = await createServerSupabaseClient();
    if (!supabaseServer) {
      return NextResponse.json(
        { error: "Configuration Supabase manquante." },
        { status: 500 }
      );
    }

    const {
      data: { user },
      error: authError,
    } = await supabaseServer.auth.getUser();

    if (authError || !user || !isSuperAdminEmail(user.email)) {
      return NextResponse.json(FORBIDDEN_RESPONSE, { status: 403 });
    }

    let body: { userId?: unknown; email?: unknown };
    try {
      body = (await request.json()) as { userId?: unknown; email?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Corps de requête JSON invalide." },
        { status: 400 }
      );
    }

    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const targetEmail =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!userId) {
      return NextResponse.json(
        { error: "Identifiant utilisateur manquant." },
        { status: 400 }
      );
    }

    if (userId === user.id || isSuperAdminEmail(targetEmail)) {
      return NextResponse.json(
        { error: "Impossible de supprimer le compte Super-Administrateur." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        {
          error: "SUPABASE_SERVICE_ROLE_KEY non configurée.",
          fallbackToRefuse: true,
        },
        { status: 503 }
      );
    }

    const supabaseAdmin = createSupabaseAdminClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { error: deleteError } =
      await supabaseAdmin.auth.admin.deleteUser(userId);

    if (deleteError) {
      return NextResponse.json(
        { error: `Impossible de supprimer le compte : ${deleteError.message}` },
        { status: 400 }
      );
    }

    // Nettoyage défensif dans public.profiles (au cas où ON DELETE CASCADE ne s'est pas déclenché)
    await supabaseAdmin.from("profiles").delete().eq("id", userId);

    return NextResponse.json({
      success: true,
      deleted: true,
      message: "Compte refusé et supprimé avec succès.",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur serveur inattendue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
