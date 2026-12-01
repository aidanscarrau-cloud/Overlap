import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";
import { addSampleData } from "../lib/sample";

/* Builds a fresh test club through the app's own rules: an admin who creates the club (with the sample
 * teams, players and sessions), a parent invite code, and a trial with an offer waiting. Unique per run, so it
 * also works on a database that's been used before. Saves what the tests need to e2e/.state.json. */

export type E2EState = {
  run: string;
  clubId: string;
  clubName: string;
  admin: { email: string; password: string };
  parent: { email: string; password: string; name: string; code: string; child: string };
  offerToken: string;
  offerPlayer: string;
  u12Team: string;
  childId: string;
};

export default async function globalSetup() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!url || !anon || !service) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY for the tests.");
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const run = Date.now().toString(36);
  const password = "e2e-Correct-horse-1";
  const adminEmail = `e2e-admin-${run}@example.com`;
  const parentEmail = `e2e-parent-${run}@example.com`;

  for (const email of [adminEmail, parentEmail]) {
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: email.startsWith("e2e-admin") ? "Alex Admin" : "Pat Parent" } });
    if (error) throw new Error(`create user: ${error.message}`);
  }
  // Let this test account create a club (clubs are normally invite-only).
  await admin.from("app_settings").update({ allow_new_clubs: true }).eq("id", 1);

  const asAdmin = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = await asAdmin.auth.signInWithPassword({ email: adminEmail, password });
  if (signIn.error) throw new Error(`sign in: ${signIn.error.message}`);
  const clubName = `E2E FC ${run}`;
  const club = await asAdmin.rpc("create_club", { club_name: clubName, your_name: "Alex Admin" });
  if (club.error) throw new Error(`create club: ${club.error.message}`);
  const clubId = club.data as string;
  await admin.from("app_settings").update({ allow_new_clubs: false }).eq("id", 1);
  await addSampleData(asAdmin, clubId);
  // Pro, so line-ups (and dragging players onto the pitch) can be tested. Only the service key can do this.
  await admin.from("clubs").update({ plan: "pro" }).eq("id", clubId);
  // A fixture next week for the U12s.
  const { data: u12 } = await asAdmin.from("teams").select("id").eq("club_id", clubId).eq("name", "U12 Mixed").single();
  const fx = await asAdmin.from("matches").insert({ club_id: clubId, team_id: u12!.id, opponent: "Drag Test FC", date: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), kickoff: "09:00" });
  if (fx.error) throw new Error(`fixture: ${fx.error.message}`);
  // A game today (club time), for the live score.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const lv = await asAdmin.from("matches").insert({ club_id: clubId, team_id: u12!.id, opponent: "Live Test FC", date: today, kickoff: "09:00" });
  if (lv.error) throw new Error(`live fixture: ${lv.error.message}`);

  // A parent invite for the first player in the U12s.
  const { data: team } = await asAdmin.from("teams").select("id").eq("club_id", clubId).eq("name", "U12 Mixed").single();
  const { data: kid } = await asAdmin.from("players").select("id,full_name").eq("team_id", team!.id).order("full_name").limit(1).single();
  const inv = await asAdmin.from("invites").insert({ club_id: clubId, role: "parent", team_id: team!.id, player_id: kid!.id, max_uses: 2 }).select("code").single();
  if (inv.error) throw new Error(`invite: ${inv.error.message}`);

  // A trial with an offer waiting for a family.
  const trial = await asAdmin.from("trials").insert({ club_id: clubId, team_id: team!.id, title: "E2E trials" }).select("id").single();
  if (trial.error) throw new Error(`trial: ${trial.error.message}`);
  const app = await asAdmin
    .from("trial_applicants")
    .insert({ trial_id: trial.data.id, club_id: clubId, team_id: team!.id, full_name: "Zion Trialist", parent_name: "Linzy Parent", parent_email: `e2e-offer-${run}@example.com`, status: "offered", offered_at: new Date().toISOString() })
    .select("offer_token")
    .single();
  if (app.error) throw new Error(`applicant: ${app.error.message}`);

  const state: E2EState = {
    run,
    clubId,
    clubName,
    admin: { email: adminEmail, password },
    parent: { email: parentEmail, password, name: "Pat Parent", code: inv.data.code, child: kid!.full_name },
    offerToken: app.data.offer_token,
    offerPlayer: "Zion",
    u12Team: u12!.id,
    childId: kid!.id,
  };
  writeFileSync("e2e/.state.json", JSON.stringify(state, null, 1));
}
