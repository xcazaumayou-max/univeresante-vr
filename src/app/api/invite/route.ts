import { NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";
import { isSuperAdminEmail } from "@/types/database";

type InvitableRole = "editeur" | "lecteur";

const FORBIDDEN_RESPONSE = {
  error: "Accès refusé. Action réservée à l'administrateur.",
};

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(request: Request) {
  try {
    // 1. VÉRIFICATION DE SÉCURITÉ OBLIGATOIRE : session active + Super-Admin exclusif
    const supabaseServer = await createServerSupabaseClient();
    if (!supabaseServer) {
      return NextResponse.json(
        { error: "Configuration Supabase manquante sur le serveur." },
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

    // Double vérification du profil en base si disponible (défense en profondeur)
    const { data: callerProfile } = await supabaseServer
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const callerRole = (callerProfile as { role?: string } | null)?.role;
    if (
      callerRole &&
      callerRole !== "super_admin" &&
      callerRole !== "admin" &&
      !isSuperAdminEmail(user.email)
    ) {
      return NextResponse.json(FORBIDDEN_RESPONSE, { status: 403 });
    }

    // 2. Lecture & validation du corps de la requête
    let body: { email?: unknown; role?: unknown };
    try {
      body = (await request.json()) as { email?: unknown; role?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Corps de requête JSON invalide." },
        { status: 400 }
      );
    }

    const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!rawEmail || !isValidEmail(rawEmail)) {
      return NextResponse.json(
        { error: "Veuillez saisir une adresse e-mail valide." },
        { status: 400 }
      );
    }

    if (isSuperAdminEmail(rawEmail)) {
      return NextResponse.json(
        {
          error:
            "Impossible d'inviter l'adresse du compte super-administrateur principal.",
        },
        { status: 400 }
      );
    }

    const targetRole: InvitableRole =
      body.role === "lecteur" ? "lecteur" : "editeur";

    // 3. Initialisation du client Supabase Admin (SERVICE_ROLE_KEY côté serveur uniquement)
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        {
          error:
            "Clé serveur SUPABASE_SERVICE_ROLE_KEY manquante. Ajoutez-la dans vos variables d'environnement (.env.local et Vercel) pour envoyer des invitations.",
        },
        { status: 500 }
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

    // 4. Envoi de l'invitation par e-mail via Supabase Auth Admin
    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      "https://univeresante-vr.vercel.app"
    ).replace(/\/+$/, "");

    const { data: inviteData, error: inviteError } =
      await supabaseAdmin.auth.admin.inviteUserByEmail(rawEmail, {
        data: {
          role: targetRole,
          invited_by: user.email,
        },
        redirectTo: `${siteUrl}/set-password`,
      });

    if (inviteError) {
      const lower = inviteError.message.toLowerCase();
      if (
        lower.includes("already been registered") ||
        lower.includes("already exists")
      ) {
        return NextResponse.json(
          {
            error: `Un compte existe déjà pour ${rawEmail}. Vous pouvez modifier son rôle directement dans la liste ci-dessous.`,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: `Échec de l'envoi de l'invitation Supabase : ${inviteError.message}`,
        },
        { status: 400 }
      );
    }

    // 5. Synchronisation immédiate dans public.profiles avec le rôle choisi et status = 'actif'
    //    (les comptes invités directement par le Super-Admin sont pré-approuvés)
    const invitedUser = inviteData.user;
    if (invitedUser?.id) {
      const defaultName = rawEmail.split("@")[0] || "Collaborateur";
      const { error: profileUpsertError } = await supabaseAdmin
        .from("profiles")
        .upsert(
          {
            id: invitedUser.id,
            email: rawEmail,
            full_name: defaultName,
            role: targetRole,
            status: "actif",
          },
          { onConflict: "id" }
        );

      if (profileUpsertError) {
        const lowerErr = profileUpsertError.message.toLowerCase();
        // Fallback si la colonne status n'existe pas encore (avant migration 014)
        if (lowerErr.includes("status")) {
          await supabaseAdmin.from("profiles").upsert(
            {
              id: invitedUser.id,
              email: rawEmail,
              full_name: defaultName,
              role: targetRole,
            },
            { onConflict: "id" }
          );
        } else if (
          targetRole === "editeur" &&
          lowerErr.includes("profiles_role_check")
        ) {
          await supabaseAdmin.from("profiles").upsert(
            {
              id: invitedUser.id,
              email: rawEmail,
              full_name: defaultName,
              role: "admin",
            },
            { onConflict: "id" }
          );
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `Invitation envoyée avec succès à ${rawEmail}`,
      invitedUser: invitedUser
        ? {
            id: invitedUser.id,
            email: rawEmail,
            role: targetRole,
          }
        : null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur serveur inattendue.";
    return NextResponse.json(
      { error: `Impossible d'envoyer l'invitation : ${message}` },
      { status: 500 }
    );
  }
}
