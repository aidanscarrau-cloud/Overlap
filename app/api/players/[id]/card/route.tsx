import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { playerCardImage, type SeasonRecap } from "@/app/og-card";
import { cardStats } from "@/app/og-card-tiles";
import { teamStyle } from "@/lib/style";
import { AREAS, overall, type Ratings } from "@/lib/idp";

/* A player's card as a picture. Only their family and their coaches get it: season_recap() checks. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const year = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(new Date()));
  const { data, error } = await supabase.rpc("season_recap", { p_player: id, p_year: year });
  if (error || !data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = data as SeasonRecap;
  const { data: pl } = await supabase.from("players").select("full_name,shirt_number,position,club_id,team_id").eq("id", id).maybeSingle();
  if (!pl) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: c } = await supabase.from("clubs").select("name,logo_url,brand_primary,brand_accent").eq("id", pl.club_id).maybeSingle();
  const [first, ...rest] = String(pl.full_name).split(" ");
  // Pro / NPL teams: the latest coach review as an overall rating and attributes (only reviews this person may see).
  const { data: tm } = await supabase.from("teams").select("age_group,style").eq("id", pl.team_id).maybeSingle();
  const pro = teamStyle(tm as { age_group: string; style: "junior" | "pro" | null } | null) === "pro";
  const { data: ev } = pro
    ? await supabase.from("player_evaluations").select("ratings").eq("player_id", id).order("evaluated_on", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const ratings = (ev?.ratings ?? null) as Ratings | null;
  const r99 = (v: number | null | undefined) => (typeof v === "number" ? Math.min(99, Math.round(v * 10)) : null);
  const ovr = ratings ? r99(overall(ratings)) : null;
  const short: Record<string, string> = { technical: "TEC", tactical: "TAC", physical: "PHY", psychological: "MEN", social: "SOC" };
  return playerCardImage(
    {
      first, last: rest.join(" "), shirt: pl.shirt_number, position: pl.position ?? "", team: r.team ?? "", year,
      stats: ovr != null ? AREAS.map((a) => ({ n: r99(ratings?.[a.key]) ?? "–", l: short[a.key] })) : cardStats(r, pl.position),
      ovr,
      potm: r.potm,
    },
    { name: c?.name ?? "", logo: c?.logo_url, primary: c?.brand_primary, accent: c?.brand_accent },
  );
}
