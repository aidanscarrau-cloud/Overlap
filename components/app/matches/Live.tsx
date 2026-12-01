"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "../AppProvider";
import { pingPush } from "@/lib/push-client";
import { errMsg } from "@/lib/format";
import type { Match, Player } from "@/lib/types";

/* Live scores from the sideline. LiveScore: what families (and everyone in the team) see, updating itself every
 * 20 seconds while the match is on. LiveConsole: the coach's buttons. */
type Ev = { id: string; kind: "start" | "goal" | "their_goal" | "ht" | "second_half" | "ft"; minute: number | null; our: number; their: number; scorer: string | null; assist: string | null };
type Feed = { state: "live" | "ht" | null; status: string; our: number | null; their: number | null; minute: number | null; events: Ev[] };

function useFeed(matchId: string, follow: boolean) {
  const { supabase } = useApp();
  const [feed, setFeed] = useState<Feed | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("live_feed", { p_match: matchId });
    if (!error && data) setFeed(data as Feed);
  }, [supabase, matchId]);
  useEffect(() => {
    load();
    if (!follow) return;
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20000);
    const v = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", v);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", v);
    };
  }, [load, follow]);
  return { feed, reload: load };
}

const evText = (e: Ev, opp: string) =>
  e.kind === "goal"
    ? `⚽ ${e.scorer ?? "Goal"}${e.assist ? ` (assist ${e.assist})` : ""}`
    : e.kind === "their_goal"
      ? `${opp} score`
      : e.kind === "ht"
        ? "Half-time"
        : e.kind === "second_half"
          ? "Second half"
          : e.kind === "ft"
            ? "Full time"
            : "Kick-off";

function Board({ m, feed }: { m: Match; feed: Feed }) {
  const { data } = useApp();
  const team = data.teams.find((t) => t.id === m.team_id)?.name ?? "Us";
  const state = feed.state === "live" ? `LIVE${feed.minute ? ` ${feed.minute}'` : ""}` : feed.state === "ht" ? "HALF-TIME" : feed.status === "played" ? "FULL TIME" : "";
  const goals = feed.events.filter((e) => e.kind === "goal" || e.kind === "their_goal");
  return (
    <div className="live-board">
      <span className={`live-state${feed.state === "live" ? " on" : ""}`}>{state}</span>
      <div className="live-score">
        <span>{team}</span>
        <b>
          {feed.our ?? 0}–{feed.their ?? 0}
        </b>
        <span>{m.opponent}</span>
      </div>
      {goals.length > 0 && (
        <ul className="live-events">
          {goals.map((e) => (
            <li key={e.id} className={e.kind === "their_goal" ? "them" : ""}>
              <span className="tnum">{e.minute ? `${e.minute}'` : ""}</span> {evText(e, m.opponent)} <small>
                {e.our}–{e.their}
              </small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** For families and everyone in the team: shown while the match is live (and at full time, that day). */
export function LiveScore({ m }: { m: Match }) {
  // Shown on match day only, so it keeps checking (while the page is on screen) for kick-off and goals.
  const { feed } = useFeed(m.id, true);
  if (!feed || (!feed.state && !feed.events.length)) return null;
  return <Board m={m} feed={feed} />;
}

/** The coach's live screen: start, goals (with scorer and assist), half-time, full time, undo. */
export function LiveConsole({ m }: { m: Match }) {
  const { data, supabase, squadOf, toast, refresh } = useApp();
  const { feed, reload } = useFeed(m.id, true);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<null | "scorer" | "assist">(null);
  const [scorer, setScorer] = useState<string | null>(null);
  const squad = squadOf(m.id);
  const byId = new Map(data.players.map((p) => [p.id, p]));
  // The match squad if there is one, otherwise the whole team.
  const players: Player[] = (squad.length ? squad.map((r) => byId.get(r.player_id)) : data.players.filter((p) => p.team_ids.includes(m.team_id)))
    .filter((p): p is Player => !!p)
    .sort((a, b) => (a.shirt_number ?? 99) - (b.shirt_number ?? 99));

  async function act(kind: string, player?: string | null, assist?: string | null) {
    setBusy(true);
    const { error } = await supabase.rpc("live_event", { p_match: m.id, p_kind: kind, p_player: player ?? null, p_assist: assist ?? null });
    setBusy(false);
    setPicking(null);
    setScorer(null);
    if (error) return toast(/live_event/.test(error.message) ? "Live scores need the latest database update (59)." : errMsg(error));
    pingPush(); // families hear about it now, not at the next check
    await reload();
    if (kind === "ft" || kind === "start" || kind === "undo") refresh();
  }

  if (!feed) return <p className="muted">Loading…</p>;
  const started = !!feed.state || feed.events.length > 0;
  const finished = feed.status === "played";
  const short = (p: Player) => `${p.shirt_number != null ? p.shirt_number + " " : ""}${p.full_name.split(" ")[0]}`;

  if (picking)
    return (
      <div className="live-pick">
        <h3>{picking === "scorer" ? "Who scored?" : `Who set it up for ${byId.get(scorer!)?.full_name.split(" ")[0] ?? "them"}?`}</h3>
        <div className="live-grid">
          {players
            .filter((p) => p.id !== scorer)
            .map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  if (picking === "scorer") {
                    setScorer(p.id);
                    setPicking("assist");
                  } else act("goal", scorer, p.id);
                }}
              >
                {short(p)}
              </button>
            ))}
        </div>
        <div className="live-row">
          {picking === "scorer" ? (
            <button type="button" className="btn" disabled={busy} onClick={() => act("goal")}>
              Not sure / own goal
            </button>
          ) : (
            <button type="button" className="btn primary" disabled={busy} onClick={() => act("goal", scorer)}>
              No assist
            </button>
          )}
          <button type="button" className="btn" onClick={() => (setPicking(null), setScorer(null))}>
            Cancel
          </button>
        </div>
      </div>
    );

  return (
    <div className="live-console">
      {started && <Board m={m} feed={feed} />}
      {!started && (
        <div className="live-intro">
          <p>Tap the buttons as the game happens. Families get each goal, half-time and the final score on their phones, and the result saves itself at full time.</p>
          <button type="button" className="btn primary live-big" disabled={busy} onClick={() => act("start")}>
            🟢 Start match
          </button>
        </div>
      )}
      {started && !finished && (
        <>
          <div className="live-row">
            <button type="button" className="btn primary live-big" disabled={busy} onClick={() => setPicking("scorer")}>
              ⚽ We scored
            </button>
            <button type="button" className="btn live-big" disabled={busy} onClick={() => act("their_goal")}>
              They scored
            </button>
          </div>
          <div className="live-row">
            {feed.state === "live" ? (
              <button type="button" className="btn" disabled={busy} onClick={() => act("ht")}>
                Half-time
              </button>
            ) : (
              <button type="button" className="btn" disabled={busy} onClick={() => act("second_half")}>
                Start second half
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={() => confirm(`Full time, ${feed.our ?? 0}–${feed.their ?? 0}? This saves the result and tells everyone.`) && act("ft")}>
              Full time
            </button>
            <button type="button" className="btn ghost" disabled={busy || !feed.events.length} onClick={() => act("undo")}>
              ↶ Undo last
            </button>
          </div>
        </>
      )}
      {finished && (
        <div className="live-row">
          <p className="muted" style={{ margin: 0 }}>
            Full time. The result, scorers and assists are saved; add minutes and cards on Result &amp; stats.
          </p>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => act("undo")}>
            ↶ Undo full time
          </button>
        </div>
      )}
    </div>
  );
}
