import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { playerCardImage, type SeasonRecap } from "@/app/og-card";

/* A player's card as a picture. Only their family and their coaches get it: season_recap() checks. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const year = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(new Date()));
  const { data, error } = await supabase.rpc("season_recap", { p_player: id, p_year: year });
  if (error || !data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = data as SeasonRecap;
  const { data: pl } = await supabase.from("players").select("full_name,shirt_number,position,club_id").eq("id", id).maybeSingle();
  if (!pl) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: c } = await supabase.from("clubs").select("name,logo_url,brand_primary,brand_accent").eq("id", pl.club_id).maybeSingle();
  const [first, ...rest] = String(pl.full_name).split(" ");
  return playerCardImage(
    {
      first, last: rest.join(" "), shirt: pl.shirt_number, position: pl.position ?? "", team: r.team ?? "", year,
      stats: [{ n: r.matches, l: "Games" }, { n: r.goals, l: "Goals" }, { n: r.assists, l: "Assists" }, { n: r.attended, l: "Trainings" }],
      potm: r.potm,
    },
    { name: c?.name ?? "", logo: c?.logo_url, primary: c?.brand_primary, accent: c?.brand_accent },
  );
}
