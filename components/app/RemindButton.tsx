"use client";

import { useState } from "react";
import { useApp } from "./AppProvider";

/* "Remind them": nudge the families who haven't replied. Each family gets at most one nudge a day. */
export function RemindButton({ sessionId, matchId, waiting, className = "btn ghost-light sm" }: { sessionId?: string; matchId?: string; waiting: number; className?: string }) {
  const { toast } = useApp();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  if (waiting <= 0) return null;
  async function remind() {
    setState("busy");
    try {
      const r = await fetch("/api/remind", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(matchId ? { match: matchId } : { session: sessionId }) });
      const j = (await r.json()) as { ok: boolean; reminded?: number; error?: string };
      if (!j.ok) {
        setState("idle");
        return toast(j.error ?? "Couldn't send reminders.");
      }
      setState("done");
      toast(j.reminded ? `Reminder sent to ${j.reminded} ${j.reminded === 1 ? "family" : "families"}` : "Everyone's already been reminded today");
    } catch {
      setState("idle");
      toast("Couldn't send. Check your connection.");
    }
  }
  return (
    <button type="button" className={className} disabled={state !== "idle"} onClick={remind}>
      {state === "busy" ? "Reminding…" : state === "done" ? "Reminded ✓" : `Remind ${waiting}`}
    </button>
  );
}
