import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { TrialFrame } from "@/components/trials/Public";
import { LivePublic } from "@/components/live/LivePublic";
import { tokenOk, type PublicLive } from "@/lib/public-live";

/* A match's live score for anyone with the link: no sign-in. The coach makes and can turn off the link. */
async function load(token: string) {
  if (!tokenOk(token)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_live", { p_token: token });
  return (data as PublicLive | null) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const m = await load((await params).token);
  if (!m) return { title: "Live score", robots: { index: false } };
  const title = `${m.club} ${m.team} vs ${m.opponent} · Live`;
  const description = `Follow ${m.club} ${m.team} vs ${m.opponent} live: the score and the goals as they happen.`;
  return { title: { absolute: title }, description, robots: { index: false }, openGraph: { title, description, siteName: "Overlap", type: "website" }, twitter: { card: "summary_large_image", title, description } };
}

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const m = await load(token);
  if (!m)
    return (
      <TrialFrame club={null}>
        <div className="tp-card">
          <h1>Link not found</h1>
          <p>This live score link isn&apos;t valid or has been turned off. Please check with the club.</p>
        </div>
      </TrialFrame>
    );
  return (
    <TrialFrame club={{ name: m.club, logo: m.logo, primary: m.primary, accent: m.accent }}>
      <LivePublic token={token} initial={m} />
    </TrialFrame>
  );
}
