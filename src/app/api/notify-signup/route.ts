import { NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";

const DEFAULT_ADMIN_ALERT_EMAIL = "x.cazaumayou@gmail.com";
const DEFAULT_FROM_EMAIL = "UNIVEReSANTE RV <onboarding@resend.dev>";

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(request: Request) {
  try {
    let body: { email?: unknown; fullName?: unknown };
    try {
      body = (await request.json()) as { email?: unknown; fullName?: unknown };
    } catch {
      return NextResponse.json(
        { error: "Corps de requête JSON invalide." },
        { status: 400 }
      );
    }

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !isValidEmail(email)) {
      return NextResponse.json(
        { error: "Adresse e-mail invalide." },
        { status: 400 }
      );
    }

    const rawName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const displayName = rawName || email.split("@")[0] || "Nouvel utilisateur";

    // Défense anti-spam : si SERVICE_ROLE_KEY est présente, vérifie que l'utilisateur existe bien en base
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (supabaseUrl && serviceRoleKey) {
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

      const { data: existingProfile } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();

      if (!existingProfile) {
        // Laisse passer uniquement si la ligne n'a pas encore été répliquée, ou retourne poliment
        const { data: usersList } = await supabaseAdmin.auth.admin.listUsers({
          page: 1,
          perPage: 100,
        });
        const existsInAuth = usersList?.users?.some(
          (u) => (u.email ?? "").toLowerCase() === email
        );
        if (!existsInAuth) {
          return NextResponse.json(
            { error: "Compte non trouvé." },
            { status: 404 }
          );
        }
      }
    }

    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    if (!resendApiKey) {
      return NextResponse.json({
        success: false,
        skipped: true,
        message:
          "RESEND_API_KEY non configurée : e-mail d'alerte ignoré (le compte reste bien en attente dans Paramètres).",
      });
    }

    const adminEmail =
      process.env.ADMIN_ALERT_EMAIL?.trim() || DEFAULT_ADMIN_ALERT_EMAIL;
    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL;
    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      "https://univeresante-vr.vercel.app"
    ).replace(/\/+$/, "");

    const subject = `🔔 Nouvelle inscription sur UNIVEReSANTE RV : ${displayName}`;
    const textContent = `Un nouvel utilisateur vient de créer un compte : ${email}. Rendez-vous dans vos Paramètres pour valider son compte et lui attribuer son rôle (Éditeur ou Lecteur).\n\nAccès direct Paramètres : ${siteUrl}/parametres`;

    const safeName = escapeHtml(displayName);
    const safeEmail = escapeHtml(email);
    const safeSettingsUrl = escapeHtml(`${siteUrl}/parametres`);

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#0B1E36; padding:32px 16px; color:#0B1E36;">
        <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:16px; overflow:hidden; border:1px solid #E2E8F0;">
          <div style="background:linear-gradient(135deg, #0B1E36 0%, #0284C7 100%); padding:22px 24px; color:#ffffff;">
            <p style="margin:0; font-size:11px; letter-spacing:0.12em; text-transform:uppercase; color:#38BDF8; font-weight:700;">UNIVEReSANTE RV · Validation Super Admin</p>
            <h1 style="margin:6px 0 0; font-size:18px; font-weight:700;">🔔 Nouvelle demande d'accès</h1>
          </div>
          <div style="padding:24px; font-size:14px; line-height:1.6; color:#334155;">
            <p style="margin:0 0 14px;">Un nouvel utilisateur vient de créer un compte sur la plateforme <strong>UNIVEReSANTE RV</strong> et attend votre validation :</p>
            <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px; padding:14px 16px; margin:0 0 18px;">
              <p style="margin:0 0 4px;"><strong>Nom :</strong> ${safeName}</p>
              <p style="margin:0;"><strong>E-mail :</strong> ${safeEmail}</p>
            </div>
            <p style="margin:0 0 20px;">Rendez-vous dans vos <strong>Paramètres</strong> pour valider son compte et lui attribuer son rôle (<strong>Éditeur</strong> ou <strong>Lecteur</strong>), ou refuser la demande.</p>
            <a href="${safeSettingsUrl}" style="display:inline-block; background:#00A3E0; color:#ffffff; text-decoration:none; font-weight:700; font-size:13px; padding:12px 20px; border-radius:10px;">
              Ouvrir Paramètres → Demandes en attente
            </a>
          </div>
        </div>
      </div>
    `;

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [adminEmail],
        subject,
        text: textContent,
        html: htmlContent,
      }),
    });

    if (!resendRes.ok) {
      const errBody = await resendRes.text().catch(() => "");
      return NextResponse.json(
        {
          success: false,
          error: `Erreur Resend (${resendRes.status}) : ${errBody}`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Notification envoyée au Super Admin.",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur serveur inattendue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
