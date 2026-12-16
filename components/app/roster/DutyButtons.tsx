"use client";

import { useState } from "react";
import { useApp } from "../AppProvider";
import { errMsg } from "@/lib/format";
import { pingPush } from "@/lib/push-client";
import { burst, buzz } from "@/lib/celebrate";
import { teamStyle } from "@/lib/style";
import type { Duty } from "./useDuties";

/* "I'll do it" / "Can't make it" for a parent. */
export function DutyButtons({ d, onDone }: { d: Duty; onDone: () => void }) {
  const { data, supabase, toast } = useApp();
  const pro = teamStyle(data.teams.find((t) => t.id === d.team_id)) === "pro";
  const [busy, setBusy] = useState(false);
  async function act(fn: "claim_duty" | "leave_duty") {
    if (fn === "leave_duty" && !confirm(`Take your name off ${d.role}? The coaches will be told if it's in the next two days.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc(fn, { p_slot: d.id });
    setBusy(false);
    if (error) {
      toast(errMsg(error));
      return onDone();
    }
    if (fn === "leave_duty") pingPush(); // the coaches may need to know now
    toast(fn === "claim_duty" ? `Thank you! You're on ${d.role}.` : "Done. You're off that one.");
    onDone();
  }
  if (d.mine)
    return (
      <button type="button" className="btn sm" disabled={busy} onClick={() => act("leave_duty")}>
        Can&apos;t make it
      </button>
    );
  if (d.volunteers.length >= d.needed) return <span className="pill">Filled ✓</span>;
  return (
    <button
      type="button"
      className="btn primary sm"
      disabled={busy}
      onClick={(e) => {
        if (!pro) {
          burst(e.currentTarget);
          buzz();
        }
        act("claim_duty");
      }}
    >
      {busy ? "…" : "I'll do it"}
    </button>
  );
}
