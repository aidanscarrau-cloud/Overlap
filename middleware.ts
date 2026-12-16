import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";

// Pages and files that work without signing in. The daily job checks its own secret.
const PUBLIC_PATHS = ["/login", "/auth", "/api/cron", "/api/calendar", "/api/match-video/callback", "/api/training/callback", "/t/", "/api/trials/public", "/get-app", "/welcome", "/api/contact", "/help", "/privacy", "/offline.html", "/join/", "/api/reply", "/reply", "/api/push/hook", "/live/"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    // Without Supabase settings nothing can work: explain what to add.
    if (request.nextUrl.pathname === "/setup") return response;
    const setup = request.nextUrl.clone();
    setup.pathname = "/setup";
    setup.search = "";
    return NextResponse.redirect(setup);
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims() checks the signed session token locally (no network call on projects using
  // Supabase's JWT signing keys); it falls back to asking Supabase on older projects.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;

  const path = request.nextUrl.pathname;
  // The main address is the public front page for everyone; the club app lives at /home.
  if (path === "/") {
    const welcome = request.nextUrl.clone();
    welcome.pathname = "/welcome";
    return NextResponse.rewrite(welcome);
  }
  // Already signed in: the sign-in page goes straight to the club.
  if (user && path === "/login") {
    const next = request.nextUrl.searchParams.get("next");
    const to = request.nextUrl.clone();
    const dest = safeNext(next);
    to.pathname = dest.split("?")[0];
    to.search = dest.includes("?") ? dest.slice(dest.indexOf("?")) : "";
    return NextResponse.redirect(to);
  }
  // Two-step sign-in: signed in with a password, but this account also has an authenticator app and the code
  // hasn't been entered yet. (The database also refuses club data until it is: update 47.)
  if (user && user.aal !== "aal2" && !path.startsWith("/login") && !path.startsWith("/auth") && !path.startsWith("/api/") && !PUBLIC_PATHS.some((p) => path.startsWith(p))) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const verify = request.nextUrl.clone();
      verify.pathname = "/login/verify";
      verify.search = "";
      verify.searchParams.set("next", path + request.nextUrl.search);
      return NextResponse.redirect(verify);
    }
  }
  if (!user && !PUBLIC_PATHS.some((p) => path.startsWith(p))) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    if (path !== "/home") login.searchParams.set("next", path + request.nextUrl.search);
    // Invite links are mostly for people who don't have an account yet.
    if (path.startsWith("/join/")) login.searchParams.set("mode", "signup");
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|sw.js|manifest.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)"],
};
