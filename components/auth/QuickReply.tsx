"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/* Sends a one-tap reply from an email link, then says thanks. */
export function QuickReply({ token, going }: { token: string; going: boolean }) {
  const [state, setState] = useState<{ ok?: boolean; msg?: string; week?: boolean }>({});
  const sent = useRef(false);
  async function send(g: boolean) {
    setState({});
    try {
      const r = await fetch("/api/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token, going: g }) });
      const j = (await r.json()) as { ok: boolean; message?: string; error?: string; week?: boolean };
      setState({ ok: j.ok, msg: j.ok ? j.message : j.error, week: j.week });
    } catch {
      setState({ ok: false, msg: "Couldn't send. Check your connection and try again." });
    }
  }
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    send(going);
  }, [going]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="auth-card" style={{ textAlign: "center" }}>
      {state.ok === undefined ? (
        <p className="muted">Sending your reply…</p>
      ) : state.ok ? (
        <>
          <div className="tp-tick" aria-hidden="true" style={{ margin: "0 auto" }}>
            ✓
          </div>
          <h1 style={{ margin: 0 }}>{state.msg}</h1>
          {!state.week && (
            <button className="linkbtn" type="button" onClick={() => send(!going)}>
              Change to {going ? "No" : "Yes"}
            </button>
          )}
          <Link className="btn" href="/home">
            Open Overlap
          </Link>
        </>
      ) : (
        <>
          <h1 style={{ margin: 0 }}>Couldn&apos;t reply from this link</h1>
          <p className="muted">{state.msg}</p>
          <Link className="btn primary" href="/home">
            Open Overlap to reply
          </Link>
        </>
      )}
    </div>
  );
}
