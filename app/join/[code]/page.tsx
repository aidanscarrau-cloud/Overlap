import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/AuthShell";

// Invite links look like /join/ABCD2345. Signed in: straight to joining. Signed out (and link previews in
// WhatsApp or Messages): who's inviting them, then create an account or sign in.

type Preview = { club: string; logo: string | null; primary: string | null; accent: string | null; team: string | null; role: string };

async function preview(code: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("invite_preview", { p_code: code });
  return (data as Preview | null) ?? null;
}

const roleWords: Record<string, string> = { parent: "as a parent", player: "as a player", coach: "as a coach", assistant: "as an assistant coach", admin: "as a club admin" };

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const p = await preview((await params).code);
  const title = p ? `Join ${p.club} on Overlap` : "Join your club on Overlap";
  const description = p
    ? `${p.team ? `${p.team}: ` : ""}reply to training, see the schedule and chat with the team. Free for families, any phone.`
    : "Reply to training, see the schedule and chat with the team. Free for families, any phone.";
  return { title: { absolute: title }, description, robots: { index: false }, openGraph: { title, description, siteName: "Overlap", type: "website" }, twitter: { card: "summary_large_image", title, description } };
}

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (auth?.user) redirect(`/onboarding?code=${encodeURIComponent(code)}`);
  const p = await preview(code);
  const next = encodeURIComponent(`/join/${code}`);
  return (
    <AuthShell club={p ? { name: p.club, logo: p.logo, primary: p.primary || "#17181c", accent: p.accent || "#f29130" } : null}>
      <div className="auth-card">
        {p ? (
          <>
            <h1 style={{ margin: 0 }}>You&apos;re invited to join {p.club}</h1>
            <p className="muted" style={{ margin: 0 }}>
              {p.team ? `${p.team}, ` : ""}
              {roleWords[p.role] ?? ""}. Reply to training in one tap, see the schedule and chat with the team. It&apos;s free and works on any phone.
            </p>
            <Link className="btn primary" href={`/login?next=${next}&mode=signup`}>
              Create my account
            </Link>
            <Link className="btn" href={`/login?next=${next}`}>
              I already have an account
            </Link>
          </>
        ) : (
          <>
            <h1 style={{ margin: 0 }}>This invite has expired</h1>
            <p className="muted" style={{ margin: 0 }}>Invite links work for a limited time. Ask your club for a new one.</p>
            <Link className="btn" href="/login">
              Sign in
            </Link>
          </>
        )}
      </div>
    </AuthShell>
  );
}
