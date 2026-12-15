// Adds a coach (Casey Coach) and a player account to the club the end-to-end tests made (e2e/.state.json), so the
// app can be tried as every role. Password for both: walk-Through-1. Run after the e2e tests, with .env.local loaded.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
const s = JSON.parse(readFileSync(new URL("../../e2e/.state.json", import.meta.url), "utf8"));
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const pw = "walk-Through-1";
async function person(email, name, role, team, player) {
  const u = await db.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { full_name: name } });
  const id = u.data.user?.id ?? (await db.auth.admin.listUsers()).data.users.find((x) => x.email === email).id;
  await db.from("profiles").upsert({ id, full_name: name });
  const m = await db.from("memberships").upsert({ club_id: s.clubId, user_id: id, role }, { onConflict: "club_id,user_id" }).select("id").single();
  if (m.error) throw m.error;
  if (team) await db.from("member_teams").upsert({ membership_id: m.data.id, team_id: team, club_id: s.clubId });
  if (player) await db.from("member_players").upsert({ membership_id: m.data.id, player_id: player, club_id: s.clubId });
}
const { data: kid } = await db.from("players").select("id,full_name").eq("team_id", s.u12Team).order("full_name").range(3, 3).single();
await person(`coach-${s.run}@example.com`, "Casey Coach", "coach", s.u12Team, null);
await person(`player-${s.run}@example.com`, kid.full_name, "player", s.u12Team, kid.id);
console.log(JSON.stringify({ coach: `coach-${s.run}@example.com`, player: `player-${s.run}@example.com`, pw, kid: kid.full_name }));
