import { createClient } from "@/lib/supabase/server";
import { tokenOk, type PublicLive } from "@/lib/public-live";
import { ogCard, ogSize } from "../../og-card";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Live score";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const supabase = await createClient();
  const { data } = tokenOk(token) ? await supabase.rpc("public_live", { p_token: token }) : { data: null };
  const m = data as PublicLive | null;
  if (!m) return ogCard({ kicker: "Live score", title: "Follow the match live", sub: "On Overlap." });
  return ogCard({
    kicker: m.state ? "Live now" : m.status === "played" ? "Full time" : "Live score",
    club: m.club, logo: m.logo, primary: m.primary, accent: m.accent,
    // Home team first, like the scoreboard.
    title: m.home_away === "away" ? `${m.opponent} vs ${m.team}` : `${m.team} vs ${m.opponent}`,
    sub: m.state || m.status === "played" ? (m.home_away === "away" ? `${m.their} – ${m.our}` : `${m.our} – ${m.their}`) : "The score and the goals as they happen.",
    action: "Follow live",
  });
}
