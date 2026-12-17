"use client";

import { adultTeam } from "@/lib/style";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../AppProvider";
import { NoTeams } from "../views/Overview";
import { pingPush } from "@/lib/push-client";
import { errMsg, todayIso } from "@/lib/format";
import { DutyButtons } from "./DutyButtons";
import { dutyWhen, open, useDuties, type Duty } from "./useDuties";

/* The volunteer roster. Parents: every duty for their children's teams, with "I'll do it".
 * Coaches and admins: add duties to games, see who's on, ask for help, and see which families haven't helped. */
const PRESETS = ["Canteen", "Oranges", "Linesman", "Ground setup", "Pack up", "Team manager"];

export function Roster() {
  const { data, isAdmin, team, canDo } = useApp();
  const { duties, reload, missing } = useDuties(70);
  // Players in adult teams take jobs themselves (update 68); in junior teams volunteering is for parents.
  const adultPlayer = data.role === "player" && data.teams.some((t) => adultTeam(t) && data.myTeamIds.includes(t.id));
  if (data.role === "player" && !adultPlayer)
    return (
      <div className="empty">
        Volunteering is for parents. <a href="/home">Back to home</a>
      </div>
    );
  const staff = data.role === "admin" || data.role === "coach" || data.role === "assistant";
  if (staff && !team) return <NoTeams isAdmin={isAdmin} />;
  const manage = staff && !!team && (isAdmin || canDo("matches.edit", team.id));
  return (
    <div className="roster">
      <div className="phead">
        <div>
          <div className="eyebrow">{staff && team ? team.name : data.club.name}</div>
          <h1>Volunteers</h1>
        </div>
      </div>
      {missing ? (
        <p className="empty">The volunteer roster needs the latest database update (57).</p>
      ) : duties === null ? (
        <p className="muted">Loading…</p>
      ) : manage && team ? (
        <StaffRoster teamId={team.id} duties={duties.filter((d) => d.team_id === team.id)} reload={reload} />
      ) : (
        <ParentRoster duties={duties} reload={reload} />
      )}
    </div>
  );
}

function groupByDay(list: Duty[]) {
  const m = new Map<string, Duty[]>();
  list.forEach((d) => m.set(d.date + "|" + (d.match_id ?? d.team_id), [...(m.get(d.date + "|" + (d.match_id ?? d.team_id)) ?? []), d]));
  return [...m.values()];
}

function ParentRoster({ duties, reload }: { duties: Duty[]; reload: () => void }) {
  const { data } = useApp();
  const tName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? "";
  if (!duties.length) return <p className="empty">No volunteer jobs posted yet. Your coaches will add them before game days.</p>;
  const mine = duties.filter((d) => d.mine).length;
  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        {mine ? `You're helping with ${mine} ${mine === 1 ? "job" : "jobs"}. Thank you!` : "Clubs run on volunteers. Pick a job that suits you."} You&apos;ll get a reminder the day before.
      </p>
      {groupByDay(duties).map((g) => (
        <section key={g[0].date + g[0].id} className="duty-game">
          <h2>
            {tName(g[0].team_id)} {g[0].label} <small>{[dutyWhen(g[0]), g[0].venue].filter(Boolean).join(" · ")}</small>
          </h2>
          {g.map((d) => (
            <div key={d.id} className={`duty-row${d.mine ? " mine" : ""}`}>
              <span className="duty-main">
                <b>{d.role}</b>
                <small>
                  {d.volunteers.length ? d.volunteers.map((v) => v.name).join(", ") : "Nobody yet"}
                  {d.needed > 1 ? ` · ${d.volunteers.length} of ${d.needed}` : ""}
                  {d.note ? ` · ${d.note}` : ""}
                </small>
              </span>
              <DutyButtons d={d} onDone={reload} />
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function StaffRoster({ teamId, duties, reload }: { teamId: string; duties: Duty[]; reload: () => void }) {
  const { data, supabase, toast } = useApp();
  const today = todayIso();
  const games = useMemo(
    () => data.matches.filter((m) => m.team_id === teamId && m.status === "scheduled" && m.date >= today).sort((a, b) => (a.date + a.kickoff).localeCompare(b.date + b.kickoff)),
    [data.matches, teamId, today],
  );
  const [adding, setAdding] = useState(false);
  // Home games start ticked (that's where the canteen and oranges are); with none coming up, all of them.
  const [pick, setPick] = useState<Set<string>>(() => {
    const home = games.filter((m) => m.home_away !== "away");
    return new Set((home.length ? home : games).map((m) => m.id));
  });
  const [roles, setRoles] = useState<Set<string>>(new Set(["Canteen", "Oranges"]));
  const [custom, setCustom] = useState("");
  const [needed, setNeeded] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [fair, setFair] = useState<{ player: string; parents: string; done: number }[] | null>(null);

  // Parents in this team (the players themselves in an adult team), for putting someone on a job by hand.
  const team = data.teams.find((t) => t.id === teamId);
  const adult = adultTeam(team);
  const teamPlayers = new Set(data.players.filter((p) => p.team_ids.includes(teamId)).map((p) => p.id));
  const parents = data.members.filter((m) => (m.role === "parent" || (adult && m.role === "player")) && m.player_ids.some((id) => teamPlayers.has(id))).sort((a, b) => a.full_name.localeCompare(b.full_name));

  useEffect(() => {
    supabase.rpc("duty_fair_share", { p_team: teamId }).then(({ data: rows }) => setFair((rows ?? []) as { player: string; parents: string; done: number }[]));
  }, [supabase, teamId, duties]);

  async function add() {
    const list = [...roles, ...custom.split(",").map((r) => r.trim()).filter(Boolean)];
    if (!pick.size || !list.length) return toast("Choose at least one game and one job.");
    setBusy("add");
    const { data: n, error } = await supabase.rpc("add_duties", { p_matches: [...pick], p_roles: list, p_needed: needed, p_note: "" });
    setBusy(null);
    if (error) return toast(errMsg(error));
    toast(n ? `Added ${n} ${n === 1 ? "job" : "jobs"}` : "Those games already have those jobs");
    setAdding(false);
    setCustom("");
    reload();
  }
  async function rpc(key: string, fn: string, args: Record<string, unknown>, done: (r: unknown) => string) {
    setBusy(key);
    const { data: r, error } = await supabase.rpc(fn, args);
    setBusy(null);
    if (error) return toast(errMsg(error));
    pingPush(); // "Ask for help" notifications go out straight away
    toast(done(r));
    reload();
  }
  async function remove(d: Duty) {
    if (!confirm(`Delete the ${d.role} job${d.volunteers.length ? ` (${d.volunteers.map((v) => v.name).join(", ")} will be taken off)` : ""}?`)) return;
    setBusy(d.id);
    const { error } = await supabase.from("duty_slots").delete().eq("id", d.id);
    setBusy(null);
    if (error) return toast(errMsg(error));
    reload();
  }

  const open_ = duties.filter(open).length;
  return (
    <>
      <div className="roster-bar">
        <p className="muted" style={{ margin: 0 }}>
          {duties.length ? `${duties.length - open_} of ${duties.length} jobs filled.` : "No jobs yet."} Only {adult ? "players" : "parents"} see the roster. Everyone on a job gets a reminder the day before.
        </p>
        <button type="button" className="btn primary" onClick={() => setAdding((a) => !a)} disabled={!games.length}>
          {games.length ? "Add jobs to games" : "No upcoming games"}
        </button>
      </div>

      {adding && (
        <section className="roster-add">
          <h2>Add jobs</h2>
          <div className="field">
            <span>Jobs</span>
            <div className="chips">
              {PRESETS.map((r) => (
                <button key={r} type="button" className="chip" aria-pressed={roles.has(r)} onClick={() => setRoles((s) => { const n = new Set(s); if (n.has(r)) n.delete(r); else n.add(r); return n; })}>
                  {r}
                </button>
              ))}
            </div>
            <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={120} placeholder="Something else? e.g. BBQ, Photos (separate with commas)" />
          </div>
          <label className="field" style={{ maxWidth: 220 }}>
            <span>People needed for each job</span>
            <select className="input" value={needed} onChange={(e) => setNeeded(+e.target.value)}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>Games</span>
            <div className="roster-games">
              {games.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" checked={pick.has(m.id)} onChange={(e) => setPick((s) => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} />
                  {new Date(m.date + "T12:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} vs {m.opponent} <small className="muted">({m.home_away})</small>
                </label>
              ))}
            </div>
          </div>
          <div>
            <button type="button" className="btn primary" disabled={busy === "add" || !pick.size} onClick={add}>
              {busy === "add" ? "Adding…" : `Add to ${pick.size} ${pick.size === 1 ? "game" : "games"}`}
            </button>
          </div>
        </section>
      )}

      {groupByDay(duties).map((g) => (
        <section key={g[0].date + g[0].id} className="duty-game">
          <h2>
            {g[0].label || "Club day"} <small>{[dutyWhen(g[0]), g[0].venue].filter(Boolean).join(" · ")}</small>
          </h2>
          {g.map((d) => (
            <div key={d.id} className="duty-row staff">
              <span className="duty-main">
                <b>
                  {d.role} {d.needed > 1 && <small className="muted">({d.volunteers.length}/{d.needed})</small>}
                </b>
                <span className="duty-people">
                  {d.volunteers.map((v) => (
                    <span key={v.user_id} className="duty-person">
                      {v.name}
                      <button type="button" aria-label={`Take ${v.name} off ${d.role}`} onClick={() => rpc(d.id, "unassign_duty", { p_slot: d.id, p_user: v.user_id }, () => `${v.name} taken off`)}>
                        ✕
                      </button>
                    </span>
                  ))}
                  {!d.volunteers.length && <small className="muted">Nobody yet</small>}
                </span>
              </span>
              <span className="duty-acts">
                {open(d) && (
                  <>
                    <button type="button" className="btn sm" disabled={!!busy} onClick={() => rpc(d.id, "ask_for_duty", { p_slot: d.id }, (n) => (n ? `Asked ${n} ${adult ? (n === 1 ? "player" : "players") : n === 1 ? "parent" : "parents"}` : "Everyone's already been asked today"))}>
                      Ask for help
                    </button>
                    {parents.length > 0 && (
                      <select
                        className="input sm"
                        value=""
                        aria-label={`Put ${adult ? "a player" : "a parent"} on ${d.role}`}
                        onChange={(e) => e.target.value && rpc(d.id, "assign_duty", { p_slot: d.id, p_user: e.target.value }, () => "Added")}
                      >
                        <option value="">{adult ? "Add a player…" : "Add a parent…"}</option>
                        {parents
                          .filter((p) => !d.volunteers.some((v) => v.user_id === p.user_id))
                          .map((p) => (
                            <option key={p.user_id} value={p.user_id}>
                              {p.full_name}
                            </option>
                          ))}
                      </select>
                    )}
                  </>
                )}
                <button type="button" className="icon-btn" aria-label={`Delete ${d.role}`} disabled={!!busy} onClick={() => remove(d)}>
                  🗑
                </button>
              </span>
            </div>
          ))}
        </section>
      ))}
      {fair && fair.length > 0 && duties.length > 0 && (
        <section className="duty-game">
          <h2>
            Fair share <small>jobs done this year, fewest first</small>
          </h2>
          <ul className="fair">
            {fair.map((f) => (
              <li key={f.player}>
                <span>
                  <b>{f.player}</b> <small className="muted">{f.parents || (adult ? "Not on Overlap yet" : "No parent on Overlap yet")}</small>
                </span>
                <span className={`pill${f.done ? "" : " accent"}`}>{f.done}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
