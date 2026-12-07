import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./config";
import { isSuperAdminEmail } from "@/types/database";

interface CookieToSet {
  name: string;
  value: string;
  options: CookieOptions;
}

const PUBLIC_PATHS = [
  "/login",
  "/auth/callback",
  "/set-password",
  "/api/notify-signup",
];

const PENDING_ALLOWED_PATHS = [
  "/en-attente",
  "/auth/callback",
  "/set-password",
  "/api/notify-signup",
];

function matchesPathList(pathname: string, list: string[]): boolean {
  return list.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

function isPublicPath(pathname: string): boolean {
  return matchesPathList(pathname, PUBLIC_PATHS);
}

export async function updateSession(request: NextRequest) {
  const { url, anonKey, isConfigured } = getSupabaseConfig();
  const pathname = request.nextUrl.pathname;

  // Ancienne URL /auth redirigée proprement vers /login
  if (pathname === "/auth") {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  // Verrouillage strict : si Supabase n'est pas configuré, aucune route protégée n'est accessible
  if (!isConfigured) {
    if (!isPublicPath(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = "";
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Vérification cryptographique de la session active auprès de Supabase Auth
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Utilisateur non authentifié : blocage total
  // - Sur les routes API : renvoie un HTTP 403 JSON propre (pas de redirection HTML)
  // - Sur les pages : redirection immédiate vers /login
  if (!user && !isPublicPath(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Accès refusé. Action réservée à l'administrateur." },
        { status: 403 }
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    if (pathname !== "/" && pathname !== "/accueil") {
      loginUrl.searchParams.set("redirectTo", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Vérification du statut d'approbation (en_attente / refuse) pour tout utilisateur connecté hors Super-Admin
  if (user) {
    let isPendingOrRefused = false;

    if (!isSuperAdminEmail(user.email)) {
      const { data: profileRow, error: profileErr } = await supabase
        .from("profiles")
        .select("status")
        .eq("id", user.id)
        .maybeSingle();

      if (!profileErr && profileRow) {
        const status = (profileRow as { status?: string | null }).status;
        if (status === "en_attente" || status === "refuse") {
          isPendingOrRefused = true;
        }
      }
    }

    if (isPendingOrRefused) {
      if (!matchesPathList(pathname, PENDING_ALLOWED_PATHS)) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json(
            {
              error:
                "Votre compte est en attente de validation par le Super Admin.",
            },
            { status: 403 }
          );
        }
        const pendingUrl = request.nextUrl.clone();
        pendingUrl.pathname = "/en-attente";
        pendingUrl.search = "";
        return NextResponse.redirect(pendingUrl);
      }
      return supabaseResponse;
    }

    // Compte actif (ou Super-Admin) accédant à /login ou /en-attente -> redirection vers l'accueil
    if (pathname === "/login" || pathname === "/en-attente") {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/accueil";
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }
  }

  return supabaseResponse;
}
