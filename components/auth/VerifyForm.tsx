"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/* Second step of signing in, for accounts with an authenticator app: type the 6-digit code it shows. */
export function VerifyForm({ next }: { next: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = code.replace(/\D/g, "");
    if (c.length !== 6) return setError("Type the 6-digit code from your authenticator app.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = data?.totp?.find((f) => f.status === "verified");
    if (!factor) {
      router.replace(next);
      router.refresh();
      return;
    }
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: c });
    setBusy(false);
    if (err) return setError(/invalid|expired/i.test(err.message) ? "That code didn't work. Codes change every 30 seconds, so try the one showing now." : err.message);
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="auth-card">
      <h1>Enter your code</h1>
      <p className="auth-sub">Your account uses two-step sign-in. Open your authenticator app and type the 6-digit code for Overlap.</p>
      <form onSubmit={submit} className="auth-form" style={{ display: "grid", gap: 12 }}>
        <label className="field">
          <span>6-digit code</span>
          <input
            className="input"
            id="mfa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
          />
        </label>
        {error && (
          <p className="notice bad" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "Checking…" : "Continue"}
        </button>
      </form>
      <form action="/auth/signout" method="post" style={{ marginTop: 14 }}>
        <p className="muted" style={{ fontSize: 14 }}>
          Lost your phone? Ask Overlap support to reset two-step sign-in on your account.{" "}
          <button className="linkbtn" type="submit">
            Sign out
          </button>
        </p>
      </form>
    </div>
  );
}
