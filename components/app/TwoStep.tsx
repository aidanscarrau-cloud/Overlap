"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "./AppProvider";

/* Two-step sign-in with an authenticator app (TOTP). Strongly suggested for club admins: once it's on, the
 * database won't show this account any club information until the code has been entered (update 47). */

type Factor = { id: string; status: string };

export function TwoStep() {
  const { supabase, toast, isAdmin } = useApp();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors(((data?.all ?? []) as Factor[]).filter((f) => f.status === "verified" || f.status === "unverified"));
  }, [supabase]);
  useEffect(() => {
    load();
  }, [load]);
  const on = (factors ?? []).some((f) => f.status === "verified");

  async function start() {
    setBusy(true);
    setErr("");
    // Clear any half-finished setup first.
    for (const f of (factors ?? []).filter((x) => x.status === "unverified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Overlap ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error || !data) return setErr(error?.message ?? "Couldn't start. Try again.");
    setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!setup) return;
    const c = code.replace(/\D/g, "");
    if (c.length !== 6) return setErr("Type the 6-digit code your app shows for Overlap.");
    setBusy(true);
    setErr("");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.id, code: c });
    setBusy(false);
    if (error) return setErr("That code didn't work. Make sure you scanned the picture above, then type the code showing now.");
    setSetup(null);
    setCode("");
    toast("Two-step sign-in is on");
    load();
  }
  async function turnOff() {
    if (!window.confirm("Turn off two-step sign-in? Your account will be protected by your password only.")) return;
    setBusy(true);
    for (const f of factors ?? []) {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
      if (error) {
        setBusy(false);
        return toast(/aal2|assurance/i.test(error.message) ? "Sign out and back in with your code first, then turn it off." : error.message);
      }
    }
    setBusy(false);
    toast("Two-step sign-in is off");
    load();
  }

  if (factors === null) return null;
  return (
    <div className="twostep">
      <div className="twostep-h">
        <b>Two-step sign-in</b>
        <span className={`twostep-pill${on ? " on" : ""}`}>{on ? "On" : "Off"}</span>
      </div>
      {on ? (
        <p className="muted">
          When you sign in, you&apos;ll type a code from your authenticator app as well as your password.{" "}
          <button className="linkbtn" type="button" disabled={busy} onClick={turnOff}>
            Turn off
          </button>
        </p>
      ) : setup ? (
        <form onSubmit={confirm} className="twostep-setup">
          <ol>
            <li>Install a free authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password.</li>
            <li>In the app, add an account and scan this picture. (Or type the key below.)</li>
            <li>Type the 6-digit code the app shows for Overlap.</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="twostep-qr" src={setup.qr} alt="QR code to scan with your authenticator app" />
          <p className="muted twostep-key">
            Key: <code>{setup.secret}</code>
          </p>
          <label className="field">
            <span>6-digit code</span>
            <input className="input" id="mfa-setup-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
          </label>
          {err && <p className="notice bad">{err}</p>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "Checking…" : "Turn on"}
            </button>
            <button className="btn" type="button" onClick={() => setSetup(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="muted">
            {isAdmin
              ? "Strongly recommended for club admins: you can see everything in the club, so a stolen password alone shouldn't be enough to get in."
              : "Extra protection: as well as your password, you'll type a code from an app on your phone when you sign in."}
          </p>
          {err && <p className="notice bad">{err}</p>}
          <button className="btn" type="button" disabled={busy} onClick={start}>
            Set up two-step sign-in
          </button>
        </>
      )}
    </div>
  );
}
