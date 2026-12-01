"use client";

import { useMemo, useState } from "react";
import { useApp } from "./AppProvider";
import { Modal } from "./fitness/Fitness";
import { pingPush } from "@/lib/push-client";
import { errMsg, isoInDays, todayIso } from "@/lib/format";

/* Wet weather: the council closes the grounds, so a day's training (and home games) are called off for every
 * team at once. Everything on that day is grouped by ground; families get one message with just their own
 * child's sessions. Admins see every team; coaches see the teams they look after. */
type Item = { kind: "session" | "match"; id: string; team: string; time: string; label: string; ground: string; away: boolean };

const time12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
};

export function WetWeatherButton({ className = "btn" }: { className?: string }) {
  const { data, canDo } = useApp();
  const [open, setOpen] = useState(false);
  const today = todayIso();
  const any =
    data.sessions.some((s) => s.date >= today && canDo("sessions.edit", s.team_id)) ||
    data.matches.some((m) => m.date >= today && m.status === "scheduled" && canDo("matches.edit", m.team_id));
  if (!any) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        🌧️ Wet weather
      </button>
      {open && <WetWeather onClose={() => setOpen(false)} />}
    </>
  );
}

function WetWeather({ onClose }: { onClose: () => void }) {
  const { data, canDo, supabase, toast, refresh } = useApp();
  const today = todayIso();
  const tName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? "";
  const all = useMemo<(Item & { date: string })[]>(
    () => [
      ...data.sessions
        .filter((s) => s.date >= today && canDo("sessions.edit", s.team_id))
        .map((s) => ({ kind: "session" as const, id: s.id, date: s.date, team: tName(s.team_id), time: s.start_time, label: s.title || "Training", ground: s.location.trim(), away: false })),
      ...data.matches
        .filter((m) => m.date >= today && m.status === "scheduled" && canDo("matches.edit", m.team_id))
        .map((m) => ({ kind: "match" as const, id: m.id, date: m.date, team: tName(m.team_id), time: m.kickoff, label: `vs ${m.opponent}`, ground: m.venue.trim(), away: m.home_away === "away" })),
    ].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sessions, data.matches, today],
  );
  // The next 7 days that have something on.
  const days = [...new Set(all.map((i) => i.date))].filter((d) => d <= isoInDays(6)).slice(0, 7);
  const [day, setDay] = useState(days[0] ?? today);
  const items = all.filter((i) => i.date === day);
  // Away games are the home club's call, so they start unticked.
  const [off, setOff] = useState<Set<string>>(() => new Set(all.filter((i) => i.away).map((i) => i.id)));
  const [reason, setReason] = useState("Wet weather: the grounds are closed.");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const grounds = new Map<string, Item[]>();
  items.forEach((i) => grounds.set(i.ground || "No ground set", [...(grounds.get(i.ground || "No ground set") ?? []), i]));
  const chosen = items.filter((i) => !off.has(i.id));
  const nS = chosen.filter((i) => i.kind === "session").length;
  const nM = chosen.filter((i) => i.kind === "match").length;
  const toggle = (ids: string[], on: boolean) =>
    setOff((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.delete(id) : next.add(id)));
      return next;
    });
  const dayName = (d: string) => (d === today ? "Today" : d === isoInDays(1) ? "Tomorrow" : new Date(d + "T12:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric" }));
  const what = [nS ? `${nS} training session${nS === 1 ? "" : "s"}` : "", nM ? `${nM} game${nM === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");

  async function go() {
    if (!chosen.length) return;
    const when = dayName(day) === "Today" || dayName(day) === "Tomorrow" ? dayName(day).toLowerCase() : `on ${dayName(day)}`;
    if (!confirm(`Cancel ${what} ${when} and tell every family affected? This can't be undone.`)) return;
    setBusy(true);
    setErr("");
    const { data: r, error } = await supabase.rpc("wet_weather_cancel", {
      p_sessions: chosen.filter((i) => i.kind === "session").map((i) => i.id),
      p_matches: chosen.filter((i) => i.kind === "match").map((i) => i.id),
      p_reason: reason.trim(),
    });
    setBusy(false);
    // Shown in the sheet: a toast would sit behind it.
    if (error) return setErr(/wet_weather_cancel/.test(error.message) ? "This needs the latest database update (56)." : errMsg(error));
    pingPush();
    const res = r as { sessions: number; matches: number; told: number };
    toast(`Done. ${res.told} ${res.told === 1 ? "person has" : "people have"} been told.`);
    refresh();
    onClose();
  }

  return (
    <Modal
      title="🌧️ Wet weather"
      onClose={onClose}
      foot={
        <button className="btn primary" type="button" disabled={busy || !chosen.length} onClick={go}>
          {busy ? "Cancelling…" : chosen.length ? `Cancel ${chosen.length} and tell families` : "Nothing chosen"}
        </button>
      }
    >
      <div className="wet">
        <p className="muted" style={{ margin: 0 }}>
          Grounds closed? Call off everything at once. Each family gets one message with just their own child&apos;s sessions.
        </p>
        {days.length > 1 && (
          <div className="chips" role="group" aria-label="Day">
            {days.map((d) => (
              <button key={d} type="button" className="chip" aria-pressed={d === day} onClick={() => setDay(d)}>
                {dayName(d)}
              </button>
            ))}
          </div>
        )}
        {[...grounds].map(([g, list]) => {
          const allOn = list.every((i) => !off.has(i.id));
          return (
            <fieldset key={g} className="wet-ground">
              <legend>
                <label>
                  <input type="checkbox" checked={allOn} onChange={(e) => toggle(list.map((i) => i.id), e.target.checked)} /> <b>{g}</b>
                </label>
              </legend>
              {list.map((i) => (
                <label key={i.id} className="wet-item">
                  <input type="checkbox" checked={!off.has(i.id)} onChange={(e) => toggle([i.id], e.target.checked)} />
                  <span>
                    <b>
                      {time12(i.time)} {i.team}
                    </b>{" "}
                    {i.kind === "match" ? <span className="tag-match">Match</span> : null} {i.label}
                    {i.away && <small> · away: the home club decides</small>}
                  </span>
                </label>
              ))}
            </fieldset>
          );
        })}
        <label className="field">
          <span>Message to families</span>
          <textarea className="input" rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {err && (
          <p className="wet-err" role="alert">
            {err}
          </p>
        )}
        {chosen.length > 0 && (
          <p className="wet-sum">
            This calls off {what}. Training sessions are removed; games are marked postponed.
          </p>
        )}
      </div>
    </Modal>
  );
}
