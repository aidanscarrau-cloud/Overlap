import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { matchGraphic, type GPlayer, type GraphicKind } from "@/app/match-graphics";
import { formationFor } from "@/lib/formations";
import { teamStyle } from "@/lib/style";

/* Matchday graphics for the club's socials. Coaching staff only: they decide what goes public. */
const KINDS: GraphicKind[] = ["fixture", "lineup", "goal", "result", "potm"];
const uuid = /^[0-9a-f-]{36}$/i;

export async function GET(req: NextRequest, { params }: { params: Promise<{ match: string; kind: string }> }) {
  const { match, kind } = await params;
  if (!uuid.test(match) || !KINDS.includes(kind as GraphicKind)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("matches")
    .select("id,club_id,team_id,date,kickoff,opponent,home_away,venue,competition,round,format,status,our_score,their_score,formation,potm_player_id")
    .eq("id", match)
    .maybeSingle();
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: staff } = await supabase.rpc("is_coaching_staff", { c: m.club_id });
  if (!staff) return NextResponse.json({ error: "Coaching staff only" }, { status: 403 });

  const [{ data: c }, { data: tm }, { data: mp }, { data: ev }] = await Promise.all([
    supabase.from("clubs").select("name,logo_url,brand_primary,brand_accent").eq("id", m.club_id).maybeSingle(),
    supabase.from("teams").select("name,age_group,style").eq("id", m.team_id).maybeSingle(),
    supabase.from("match_players").select("player_id,role,slot,minutes,goals,assists").eq("match_id", m.id),
    supabase.from("live_events").select("id,kind,minute,player_id,assist_id,our_score,their_score,created_at").eq("match_id", m.id).order("created_at"),
  ]);
  const rows = (mp ?? []) as { player_id: string; role: string; slot: number | null; minutes: number | null; goals: number; assists: number }[];
  const events = (ev ?? []) as { id: string; kind: string; minute: number | null; player_id: string | null; assist_id: string | null; our_score: number; their_score: number }[];
  const ids = new Set<string>([...rows.map((r) => r.player_id), ...events.flatMap((e) => [e.player_id, e.assist_id]).filter((x): x is string => !!x)]);
  if (m.potm_player_id) ids.add(m.potm_player_id);
  const { data: ps } = ids.size ? await supabase.from("players").select("id,full_name,shirt_number,position").in("id", [...ids]) : { data: [] };
  const people = new Map<string, GPlayer>(
    ((ps ?? []) as { id: string; full_name: string; shirt_number: number | null; position: string | null }[]).map((p) => {
      const [first, ...rest] = p.full_name.trim().split(/\s+/);
      return [p.id, { first, last: rest.join(" "), shirt: p.shirt_number, position: p.position }];
    }),
  );
  const pro = teamStyle(tm as { age_group: string; style: "junior" | "pro" | null } | null) === "pro";

  const d = new Date(`${m.date}T12:00:00`);
  const date = d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "").toUpperCase();
  const [hh, mm] = String(m.kickoff).split(":").map(Number);
  const kickoff = `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")}${hh < 12 ? "AM" : "PM"}`;

  // The goal: a chosen live event, or the latest one.
  const goals = events.filter((e) => e.kind === "goal");
  const want = req.nextUrl.searchParams.get("event");
  const goal = (want && goals.find((g) => g.id === want)) || goals[goals.length - 1] || null;
  const last = events[events.length - 1];
  const atGoal = kind === "goal" && goal;
  const ourScore = atGoal ? goal.our_score : (m.our_score ?? last?.our_score ?? null);
  const theirScore = atGoal ? goal.their_score : (m.their_score ?? last?.their_score ?? null);

  // Scorers with minutes from the live feed, or from the result sheet.
  const scorerMap = new Map<string, (number | null)[]>();
  if (goals.length) goals.forEach((g) => g.player_id && scorerMap.set(g.player_id, [...(scorerMap.get(g.player_id) ?? []), g.minute]));
  else rows.forEach((r) => r.goals > 0 && scorerMap.set(r.player_id, Array(r.goals).fill(null)));

  const formation = formationFor((m.format ?? "11") as "11", m.formation);
  const starters = rows
    .filter((r) => r.role === "start" && r.slot != null && formation.slots[r.slot] && people.get(r.player_id))
    .map((r) => ({ x: formation.slots[r.slot!].x, y: formation.slots[r.slot!].y, p: { ...people.get(r.player_id)!, position: formation.slots[r.slot!].pos } }));
  const bench = rows.filter((r) => r.role === "bench").map((r) => people.get(r.player_id)).filter((p): p is GPlayer => !!p);
  const potmRow = rows.find((r) => r.player_id === m.potm_player_id);
  const potmGoals = m.potm_player_id ? (scorerMap.get(m.potm_player_id)?.length ?? potmRow?.goals ?? 0) : 0;

  if (kind === "lineup" && !starters.length) return NextResponse.json({ error: "Pick the starting line-up first" }, { status: 409 });
  if (kind === "potm" && !m.potm_player_id) return NextResponse.json({ error: "Choose the player of the match first" }, { status: 409 });

  // The team's clean sheets this season up to and including this match.
  const { count: cleanSheets } =
    kind === "result" && theirScore === 0
      ? await supabase.from("matches").select("id", { count: "exact", head: true }).eq("team_id", m.team_id).eq("their_score", 0).not("our_score", "is", null).gte("date", `${m.date.slice(0, 4)}-01-01`).lte("date", m.date)
      : { count: null };

  const round = m.round ? (/^\d+$/.test(m.round) ? `Round ${m.round}` : m.round) : "";
  return matchGraphic(kind as GraphicKind, {
    club: { name: c?.name ?? "", logo: c?.logo_url, primary: c?.brand_primary, accent: c?.brand_accent },
    team: tm?.name ?? "",
    pro,
    opponent: m.opponent,
    homeAway: m.home_away,
    date,
    kickoff,
    venue: m.venue ?? "",
    competition: [m.competition, round].filter(Boolean).join(" · "),
    ourScore,
    theirScore,
    starters,
    bench,
    formation: m.formation || formation.name,
    scorer: goal?.player_id ? people.get(goal.player_id) : null,
    assist: goal?.assist_id ? people.get(goal.assist_id) : null,
    minute: goal?.minute ?? null,
    scorers: [...scorerMap].map(([id, minutes]) => ({ p: people.get(id)!, minutes })).filter((s) => s.p),
    potm: m.potm_player_id ? { ...people.get(m.potm_player_id)! } : null,
    cleanSheets: cleanSheets ?? undefined,
    potmStats: [
      { n: potmGoals, l: potmGoals === 1 ? "Goal" : "Goals" },
      { n: potmRow?.assists ?? 0, l: (potmRow?.assists ?? 0) === 1 ? "Assist" : "Assists" },
      ...(potmRow?.minutes ? [{ n: `${potmRow.minutes}'`, l: "Minutes" }] : []),
    ],
  });
}
