"use client";

import { useEffect, useState } from "react";
import { useApp } from "../AppProvider";
import { errMsg } from "@/lib/format";

/* Quiet hours (update 63): phone notifications are held overnight and go out in the morning. Urgent ones
 * (wet weather, live scores, cancellations) always go straight away. Admins only. */
const hour = (h: number) => (h === 0 ? "midnight" : h === 12 ? "midday" : `${h % 12}${h < 12 ? "am" : "pm"}`);

export function QuietHours() {
  const { data, supabase, toast } = useApp();
  const [q, setQ] = useState<{ quiet_hours: boolean; quiet_from: number; quiet_to: number } | null | "missing">(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase
      .from("clubs")
      .select("quiet_hours,quiet_from,quiet_to")
      .eq("id", data.club.id)
      .maybeSingle()
      .then(({ data: row, error }) => setQ(error || !row ? "missing" : (row as { quiet_hours: boolean; quiet_from: number; quiet_to: number })));
  }, [supabase, data.club.id]);
  if (q === null) return null;

  async function save(next: { quiet_hours: boolean; quiet_from: number; quiet_to: number }) {
    setBusy(true);
    const { error } = await supabase.from("clubs").update(next).eq("id", data.club.id);
    setBusy(false);
    if (error) return toast(errMsg(error));
    setQ(next);
    toast(next.quiet_hours ? `Quiet from ${hour(next.quiet_from)} to ${hour(next.quiet_to)}` : "Quiet hours off");
  }

  return (
    <section className="card">
      <div className="card-h">
        <h2>Quiet hours</h2>
      </div>
      <div className="card-b" style={{ display: "grid", gap: 12 }}>
        {q === "missing" ? (
          <p className="muted" style={{ margin: 0 }}>
            Run update 63 in Supabase to hold notifications overnight.
          </p>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Phone notifications and emails sent overnight wait until the morning, so nobody&apos;s woken up. Wet weather, live scores and cancellations always go straight away. Everything still shows in the app at once.
            </p>
            <label className="check">
              <input type="checkbox" checked={q.quiet_hours} disabled={busy} onChange={(e) => save({ ...q, quiet_hours: e.target.checked })} />
              <span>Hold notifications overnight</span>
            </label>
            {q.quiet_hours && (
              <div className="quiet-row">
                <label className="field">
                  <span>Quiet from</span>
                  <select className="input" value={q.quiet_from} disabled={busy} onChange={(e) => save({ ...q, quiet_from: +e.target.value })}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {hour(h)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Until</span>
                  <select className="input" value={q.quiet_to} disabled={busy} onChange={(e) => save({ ...q, quiet_to: +e.target.value })}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {hour(h)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
