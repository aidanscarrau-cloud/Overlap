"use client";

import { useState } from "react";
import { useApp } from "./AppProvider";
import { pingPush } from "@/lib/push-client";
import { errMsg } from "@/lib/format";

/* "Send families their week": one message per family with everything on in the next 7 days and a
 * "Yes to all" button. Sent by the coach (not automatically), so nothing goes out in the off-season. */
export function SendWeekButton({ teamId }: { teamId: string }) {
  const { supabase, toast } = useApp();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  async function send() {
    if (!confirm("Send every family in this team their next 7 days, with a Yes to all button?")) return;
    setState("busy");
    const { data, error } = await supabase.rpc("send_team_week", { p_team: teamId });
    if (error) {
      setState("idle");
      return toast(/send_team_week/.test(error.message) ? "This needs the latest database update (54)." : errMsg(error));
    }
    setState("done");
    pingPush();
    const n = (data as number) ?? 0;
    toast(n ? `Sent to ${n} ${n === 1 ? "family" : "families"}` : "Everyone's already had their week today");
  }
  return (
    <button type="button" className="btn sm" disabled={state !== "idle"} onClick={send}>
      {state === "busy" ? "Sending…" : state === "done" ? "Sent ✓" : "Send families their week"}
    </button>
  );
}
