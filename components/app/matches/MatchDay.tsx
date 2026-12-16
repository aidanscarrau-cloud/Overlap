"use client";

import Link from "next/link";
import { useApp } from "../AppProvider";
import { Pitch } from "./Pitch";
import { MatchGraphics } from "./Graphics";
import { ShareLive } from "./ShareLive";
import { LiveConsole } from "./Live";
import { Weather } from "../Weather";
import { RemindButton } from "../RemindButton";
import { formationFor } from "@/lib/formations";
import { HA_LABEL } from "@/lib/matches";
import { clock, parseD, todayIso } from "@/lib/format";
import type { Player } from "@/lib/types";

/* Match day: everything a coach needs at the ground on one screen. When and where (with directions and the
 * weather), who's coming, the line-up, and the live score. Coaching staff only. */
const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

export function MatchDay({ id }: { id: string }) {
  const { data, squad, squadOf, matchRepliesFor, canDo, open } = useApp();
  const m = data.matches.find((x) => x.id === id);
  const staff = ["admin", "coach", "assistant"].includes(data.role);
  if (!m || !staff)
    return (
      <div className="empty">
        {m ? "The match day screen is for coaching staff." : "That match can't be found."} <Link href="/matches">Back to matches</Link>
      </div>
    );
  const team = data.teams.find((t) => t.id === m.team_id);
  const today = todayIso();
  const canEdit = canDo("matches.edit", m.team_id);
  const replies = matchRepliesFor(m.id);
  const players = squad(m.team_id);
  const byId = new Map(data.players.map((p) => [p.id, p]));
  const rows = squadOf(m.id);
  const formation = formationFor("11", m.formation);
  const bySlot = new Map<number, Player>();
  rows.forEach((r) => r.role === "start" && r.slot !== null && byId.get(r.player_id) && bySlot.set(r.slot, byId.get(r.player_id)!));
  const bench = rows.filter((r) => r.role === "bench").map((r) => byId.get(r.player_id)).filter((p): p is Player => !!p);
  const yes = players.filter((p) => replies.get(p.id)?.going === true);
  const no = players.filter((p) => replies.get(p.id)?.going === false);
  const wait = players.filter((p) => !replies.has(p.id));
  const first = (p: Player) => `${p.shirt_number != null ? `${p.shirt_number} ` : ""}${p.full_name}`;
  const isToday = m.date === today;
  const upcoming = m.status === "scheduled" && m.date >= today;

  return (
    <div className="md-day">
      <div className="phead">
        <div>
          <div className="eyebrow">
            {isToday ? "Today" : parseD(m.date).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })} · Match day
          </div>
          <h1>
            {team?.name} <span className="muted">vs</span> {m.opponent}
          </h1>
        </div>
        <button type="button" className="btn" onClick={() => open({ kind: "match", id: m.id })}>
          Match details
        </button>
      </div>

      <section className="ticket md-day-when">
        <div className="ticket-big">
          <b>{clock(m.kickoff)}</b>
          <span>{HA_LABEL[m.home_away]}</span>
        </div>
        <p className="ticket-sub">{[m.venue, m.meet_time ? `Arrive by ${clock(m.meet_time)}` : ""].filter(Boolean).join(" · ")}</p>
        <Weather date={m.date} time={m.kickoff} className="on-dark" />
        {m.venue && (
          <div className="ticket-actions">
            <a className="btn ghost-light" href={mapsUrl(m.venue)} target="_blank" rel="noreferrer">
              Directions
            </a>
          </div>
        )}
      </section>

      <div className="md-day-grid">
        <section className="md-day-card">
          <div className="md-sec-h">
            <h2>Who&apos;s coming</h2>
            {canEdit && upcoming && <RemindButton matchId={m.id} waiting={wait.length} className="btn sm" />}
          </div>
          <div className="md-day-counts">
            <span className="rbadge yes">✓ {yes.length} available</span>
            <span className="rbadge no">✕ {no.length} can&apos;t play</span>
            <span className="rbadge wait">{wait.length} no reply</span>
          </div>
          {no.length > 0 && (
            <p className="md-day-list">
              <b>Can&apos;t play:</b> {no.map((p) => `${p.full_name}${replies.get(p.id)?.note ? ` (${replies.get(p.id)!.note})` : ""}`).join(", ")}
            </p>
          )}
          {wait.length > 0 && (
            <p className="md-day-list">
              <b>No reply:</b> {wait.map((p) => p.full_name).join(", ")}
            </p>
          )}
        </section>

        <section className="md-day-card">
          <div className="md-sec-h">
            <h2>Line-up</h2>
            {canEdit && (
              <button type="button" className="btn sm" onClick={() => open({ kind: "match", id: m.id })}>
                {rows.length ? "Change" : "Pick the squad"}
              </button>
            )}
          </div>
          {rows.length ? (
            <>
              {bySlot.size > 0 && <Pitch formation={formation} bySlot={bySlot} />}
              {bySlot.size === 0 && <p className="md-day-list">{rows.map((r) => byId.get(r.player_id)?.full_name).filter(Boolean).join(", ")}</p>}
              {bench.length > 0 && (
                <p className="md-day-list">
                  <b>Bench:</b> {bench.map(first).join(", ")}
                </p>
              )}
              {!m.squad_published && <p className="muted md-day-note">Only coaches can see the squad until you announce it.</p>}
            </>
          ) : (
            <p className="muted md-day-note">No squad picked yet.</p>
          )}
        </section>
      </div>

      {canEdit && <MatchGraphics m={m} hasLineup={bySlot.size > 0} lineupKey={lineupKey(rows)} />}

      {canEdit && (m.status === "scheduled" || m.live_state) && (
        <section className="md-day-card">
          <div className="md-sec-h">
            <h2>Live score</h2>
          </div>
          {isToday || m.live_state ? <LiveConsole m={m} /> : <p className="muted md-day-note">The live score opens on match day.</p>}
          <ShareLive m={m} />
        </section>
      )}
    </div>
  );
}

/** A short fingerprint of the line-up, so a changed line-up makes a fresh graphic. */
function lineupKey(rows: { player_id: string; role: string; slot: number | null }[]) {
  const str = rows.map((r) => `${r.player_id}${r.role}${r.slot ?? ""}`).sort().join("");
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
