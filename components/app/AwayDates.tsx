"use client";

import { useState } from "react";
import { useApp } from "./AppProvider";
import { errMsg, todayIso } from "@/lib/format";
import type { Away } from "@/lib/types";

/* "Going away?": a family marks their child away for a stretch, and every session and game in those dates is
 * answered "No (away)", including ones the coach adds later. */
export const fmtAway = (a: Away) => {
  const f = (d: string) => new Date(d + "T12:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  return a.from_date === a.to_date ? f(a.from_date) : `${f(a.from_date)} – ${f(a.to_date)}`;
};

/** The away stretch covering today or coming up soonest, for a player. */
export function awayNow(away: Away[], playerId: string, on = todayIso()) {
  return away.find((a) => a.player_id === playerId && a.from_date <= on && a.to_date >= on) ?? null;
}

export function AwayDates() {
  const { data, myPlayers, kidName, supabase, toast, refresh } = useApp();
  const today = todayIso();
  const [adding, setAdding] = useState(false);
  const [pid, setPid] = useState(myPlayers[0]?.id ?? "");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!myPlayers.length) return null;
  const mine = data.away.filter((a) => myPlayers.some((p) => p.id === a.player_id) && a.to_date >= today);
  const name = (id: string) => {
    const p = myPlayers.find((x) => x.id === id);
    return p ? (data.role === "player" ? "You" : kidName(p)) : "";
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!to) return toast("Choose the last day they're away.");
    setBusy(true);
    const { data: n, error } = await supabase.rpc("add_away", { p_player: pid, p_from: from, p_to: to, p_note: note.trim() });
    setBusy(false);
    if (error) return toast(/add_away/.test(error.message) ? "This needs the latest database update (58)." : errMsg(error));
    const k = (n as number) ?? 0;
    toast(k ? `Done. ${k} ${k === 1 ? "session is" : "sessions are"} now marked "away".` : "Done. Anything added in those dates will be marked away.");
    setAdding(false);
    setTo("");
    setNote("");
    refresh();
  }
  async function remove(a: Away) {
    if (!confirm(`Remove ${name(a.player_id)}'s away dates (${fmtAway(a)})? Those sessions will need a reply again.`)) return;
    const { error } = await supabase.rpc("remove_away", { p_id: a.id });
    if (error) return toast(errMsg(error));
    toast("Away dates removed");
    refresh();
  }

  return (
    <section className="md-sec away" aria-labelledby="away-h">
      <div className="md-sec-h">
        <h2 id="away-h">Going away?</h2>
        {!adding && (
          <button type="button" className="btn sm" onClick={() => setAdding(true)}>
            Add dates
          </button>
        )}
      </div>
      {!mine.length && !adding && <p className="md-empty">Holidays coming up? Add the dates once and we&apos;ll tell the coach for every session and game.</p>}
      {mine.map((a) => (
        <div key={a.id} className="away-row">
          <span>
            <b>
              {name(a.player_id)} {data.role === "player" ? "are" : "is"} away {fmtAway(a)}
            </b>
            {a.note && <small>{a.note}</small>}
          </span>
          <button type="button" className="btn sm" onClick={() => remove(a)}>
            Remove
          </button>
        </div>
      ))}
      {adding && (
        <form className="away-form" onSubmit={save}>
          {myPlayers.length > 1 && (
            <label className="field">
              <span>Who</span>
              <select className="input" value={pid} onChange={(e) => setPid(e.target.value)}>
                {myPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {kidName(p)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="away-dates">
            <label className="field">
              <span>From</span>
              <input className="input" type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} required />
            </label>
            <label className="field">
              <span>Back after</span>
              <input className="input" type="date" min={from || today} value={to} onChange={(e) => setTo(e.target.value)} required />
            </label>
          </div>
          <label className="field">
            <span>Note for the coach (optional)</span>
            <input className="input" maxLength={80} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Family holiday" />
          </label>
          <div className="away-acts">
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Mark as away"}
            </button>
            <button className="btn" type="button" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
