import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { seasonCard, type SeasonRecap } from "@/app/og-card";
import { teamStyle } from "@/lib/style";

/* A player's season card. Only their family and their coaches get one: season_recap() checks. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ player: string }> }) {
  const { player } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(player)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const y = Number(req.nextUrl.searchParams.get("year"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("season_recap", { p_player: player, ...(y >= 2000 && y <= 2100 ? { p_year: y } : {}) });
  if (error || !data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: me } = await supabase.from("players").select("club_id,team_id").eq("id", player).maybeSingle();
  const { data: tm } = me ? await supabase.from("teams").select("age_group,style").eq("id", me.team_id).maybeSingle() : { data: null };
  const { data: c } = me ? await supabase.from("clubs").select("name,logo_url,brand_primary,brand_accent").eq("id", me.club_id).maybeSingle() : { data: null };
  return seasonCard(data as SeasonRecap, { name: c?.name ?? "", logo: c?.logo_url, primary: c?.brand_primary, accent: c?.brand_accent }, teamStyle(tm as { age_group: string; style: "junior" | "pro" | null } | null) === "pro");
}
