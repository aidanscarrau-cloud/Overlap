"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "./AppProvider";
import { pushState, subscribeDevice, type PushState } from "@/lib/push-client";
import { errMsg } from "@/lib/format";

/* First visit for a family: how to reply, turn notifications on (the step most people miss), and where things
 * are. Once dismissed it only comes back as a small reminder while notifications are off on this phone. */
const KEY = "overlap-welcome";

export function Welcome() {
  const { data, myPlayers, kidName, supabase, toast } = useApp();
  const [push, setPush] = useState<PushState | null>(null);
  const [seen, setSeen] = useState<string | null>("loading");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    pushState().then(setPush);
    try {
      setSeen(localStorage.getItem(KEY));
    } catch {
      setSeen(null);
    }
  }, []);
  if (seen === "loading" || push === null || !myPlayers.length) return null;

  const parent = data.role === "parent";
  const kid = myPlayers.length === 1 ? kidName(myPlayers[0]) : "your children";
  const ids = new Set(myPlayers.map((p) => p.id));
  const replied = data.replies.some((r) => ids.has(r.player_id)) || data.matchReplies.some((r) => ids.has(r.player_id));
  const pushDone = push === "on" || push === "unsupported";
  const remember = (v: string) => {
    try {
      localStorage.setItem(KEY, v);
    } catch {}
    setSeen(v);
  };

  async function turnOn() {
    setBusy(true);
    try {
      const sub = await subscribeDevice();
      const { error } = await supabase.rpc("save_push_subscription", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_user_agent: navigator.userAgent });
      if (error) throw error;
      setPush("on");
      toast("Notifications are on. You'll hear about changes straight away.");
    } catch (e) {
      toast(e instanceof Error ? e.message : errMsg(e));
      setPush(await pushState());
    }
    setBusy(false);
  }

  const pushStep =
    push === "on" ? (
      <span>Notifications are on for this phone.</span>
    ) : push === "off" ? (
      <>
        <span>Get training changes, cancellations and match news straight away.</span>
        <button type="button" className="btn primary sm" disabled={busy} onClick={turnOn}>
          {busy ? "Turning on…" : "Turn on notifications"}
        </button>
      </>
    ) : push === "needs-install" ? (
      <>
        <span>On iPhone, add Overlap to your home screen first, then open it from there to turn notifications on.</span>
        <Link className="btn sm" href="/get-app">
          Show me how
        </Link>
      </>
    ) : push === "denied" ? (
      <span>Notifications are blocked for Overlap. Allow them in your phone&apos;s settings (Settings, then your browser or Overlap, then Notifications).</span>
    ) : (
      <span>This browser can&apos;t show notifications, so we&apos;ll email you instead.</span>
    );

  // Already welcomed: only a small reminder while this phone can't get notifications.
  if (seen) {
    if (pushDone || seen === "no-nudge" || push === "denied") return null;
    return (
      <aside className="welcome nudge" aria-label="Notifications are off">
        <span className="welcome-ic" aria-hidden="true">🔔</span>
        <div className="welcome-step">{pushStep}</div>
        <button type="button" className="btn sm ghost" onClick={() => remember("no-nudge")}>
          Not now
        </button>
      </aside>
    );
  }

  const steps = [
    { done: replied, title: parent ? `Tell the coach if ${kid} is coming` : "Tell the coach if you're coming", body: <span>Tap Yes or No on the card below. That&apos;s it, no messages needed.</span> },
    { done: pushDone, title: "Turn on notifications", body: pushStep },
    {
      done: false,
      title: parent ? `See ${kid}'s progress` : "See your progress",
      body: (
        <span>
          Development goals, attendance and proud moments are on <Link href="/development">{parent ? `${kid}'s progress` : "My progress"}</Link>.
        </span>
      ),
      optional: true,
    },
    ...(data.chatAllowed ? [{ done: false, title: "Chat with the team", body: <span>Team news and questions go in <Link href="/chat">Chat</Link>.</span>, optional: true }] : []),
  ];
  const all = steps.filter((s) => !s.optional).every((s) => s.done);
  // Everything that matters is done: the card gets out of the way by itself.
  if (all) return null;
  return (
    <section className="welcome" aria-labelledby="welcome-h">
      <div className="welcome-top">
        <h2 id="welcome-h">Welcome to {data.club.name}</h2>
        <button type="button" className="btn sm ghost" onClick={() => remember("done")}>
          Got it
        </button>
      </div>
      <ol className="welcome-steps">
        {steps.map((s) => (
          <li key={s.title} className={s.done ? "done" : ""}>
            <span className="welcome-tick" aria-hidden="true">{s.done ? "✓" : ""}</span>
            <div className="welcome-step">
              <b>{s.title}</b>
              {!s.done || s.title === "Turn on notifications" ? s.body : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
