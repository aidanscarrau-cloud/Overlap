"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { PublicLive } from "@/lib/public-live";

/* The public live score page: a scoreboard that updates by itself every 15 seconds while the page is open. */
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
};
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function LivePublic({ token, initial }: { token: string; initial: PublicLive }) {
  const [m, setM] = useState(initial);
  const [flash, setFlash] = useState<string | null>(null);
  const seen = useRef(new Set(initial.events.map((e) => e.id)));

  useEffect(() => {
    const supabase = createClient();
    let stop = false;
    async function tick() {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabase.rpc("public_live", { p_token: token });
      if (stop || !data) return;
      const next = data as PublicLive;
      const fresh = next.events.find((e) => !seen.current.has(e.id) && (e.kind === "goal" || e.kind === "their_goal"));
      next.events.forEach((e) => seen.current.add(e.id));
      if (fresh) {
        setFlash(fresh.kind === "goal" ? `GOAL${fresh.scorer ? ` · ${fresh.scorer}` : ""}` : `Goal ${next.opponent}`);
        setTimeout(() => setFlash(null), 6000);
      }
      setM(next);
    }
    const id = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      stop = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [token]);

  const awayFirst = m.home_away === "away";
  const us = `${m.club}${m.team ? ` ${m.team}` : ""}`;
  const left = awayFirst ? { name: m.opponent, score: m.their } : { name: us, score: m.our };
  const right = awayFirst ? { name: us, score: m.our } : { name: m.opponent, score: m.their };
  const started = !!m.state || m.events.length > 0 || m.status === "played";
  const ended = !m.state && (m.status === "played" || m.events.some((e) => e.kind === "ft"));
  const status = m.state === "live" ? `Live${m.minute ? ` · ${m.minute}'` : ""}` : m.state === "ht" ? "Half time" : ended ? "Full time" : started ? "Live" : `Kick-off ${clock(m.kickoff)}`;
  // Scores read the same way round as the scoreboard: the home team first.
  const sc = (e: { our: number; their: number }) => (awayFirst ? `${e.their}–${e.our}` : `${e.our}–${e.their}`);
  const size = (n: string) => (n.length > 22 ? { fontSize: 14 } : n.length > 14 ? { fontSize: 16 } : undefined);
  const label = (e: PublicLive["events"][number]) => {
    const min = e.minute != null ? `${e.minute}'` : "";
    if (e.kind === "goal") return { min, icon: "⚽", text: `${e.scorer ?? "Goal"}${e.assist ? ` (assist ${e.assist})` : ""}`, ours: true, score: sc(e) };
    if (e.kind === "their_goal") return { min, icon: "⚽", text: `${m.opponent} goal`, ours: false, score: sc(e) };
    if (e.kind === "ht") return { min: "HT", icon: "", text: "Half time", ours: null, score: sc(e) };
    if (e.kind === "second_half") return { min, icon: "", text: "Second half under way", ours: null, score: "" };
    if (e.kind === "ft") return { min: "FT", icon: "", text: "Full time", ours: null, score: sc(e) };
    return { min: "KO", icon: "", text: "Kick-off", ours: null, score: "" };
  };

  return (
    <div className="plive">
      <section className={`plive-board${m.pro ? " pro" : ""}`} aria-live="polite">
        <div className="plive-meta">{[m.competition, m.round && (/^\d+$/.test(m.round) ? `Round ${m.round}` : m.round)].filter(Boolean).join(" · ") || day(m.date)}</div>
        <div className="plive-teams">
          <div className="plive-team" style={size(left.name)}>{left.name}</div>
          <div className="plive-score">
            {started ? (
              <>
                <b>{left.score}</b>
                <i>–</i>
                <b>{right.score}</b>
              </>
            ) : (
              <span className="plive-vs">vs</span>
            )}
          </div>
          <div className="plive-team" style={size(right.name)}>{right.name}</div>
        </div>
        <div className={`plive-status${m.state === "live" ? " on" : ""}`}>{status}</div>
        {flash && <div className={`plive-flash${m.pro ? " pro" : ""}`}>{flash}</div>}
      </section>

      {m.events.length > 0 ? (
        <ol className="plive-events">
          {m.events.map((e) => {
            const l = label(e);
            return (
              <li key={e.id} className={l.ours === true ? "us" : l.ours === false ? "them" : "mark"}>
                <span className="plive-min">{l.min}</span>
                <span className="plive-what">
                  {l.icon && <span aria-hidden>{l.icon} </span>}
                  {l.text}
                </span>
                <span className="plive-sc">{l.score}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="plive-wait">
          {day(m.date)}, kick-off {clock(m.kickoff)}
          {m.venue ? ` at ${m.venue}` : ""}. The score shows here as soon as the match starts. Keep this page open: it updates by itself.
        </p>
      )}
      {started && !ended && <p className="plive-note">Updates by itself every few seconds.</p>}
    </div>
  );
}
