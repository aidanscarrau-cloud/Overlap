import { createClient } from "@/lib/supabase/server";
import type { PublicTrial } from "@/lib/trials";
import { ogCard, ogSize } from "../../og-card";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Trial sign-up";

const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("trial_public", { p_slug: (await params).slug.slice(0, 40) });
  const t = data as PublicTrial | null;
  if (!t) return ogCard({ kicker: "Trials", title: "Football trials", sub: "Sign up on Overlap." });
  const dates = (t.dates ?? []).slice(0, 3).map((d) => day(d.date)).join(" · ");
  return ogCard({ kicker: "Trials", club: t.club.name, logo: t.club.logo, primary: t.club.primary, accent: t.club.accent, title: t.title, sub: [t.team, dates].filter(Boolean).join(" · ") || "Sign up in two minutes.", action: "Sign up" });
}
