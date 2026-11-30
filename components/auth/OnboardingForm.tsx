"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { addSampleData } from "@/lib/sample";
import { prepareLogo, uploadLogo } from "@/lib/logo";
import { errMsg } from "@/lib/format";

export function OnboardingForm({ code: initialCode, name: initialName, email, hasClub, canCreate }: { code: string; name: string; email: string; hasClub: boolean; canCreate: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">(initialCode || !canCreate ? "join" : "create");
  const [name, setName] = useState(initialName);
  const [clubName, setClubName] = useState("");
  const [code, setCode] = useState(initialCode);
  const [sample, setSample] = useState(true);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  function goToClub(id: string) {
    document.cookie = `overlap-club=${id}; path=/; max-age=31536000; samesite=lax`;
    document.cookie = "overlap-team=; path=/; max-age=0";
    router.replace("/home");
    router.refresh();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const supabase = createClient();
    try {
      if (mode === "create") {
        setBusy("Creating your club…");
        const { data, error } = await supabase.rpc("create_club", { club_name: clubName.trim(), your_name: name.trim() });
        if (error) throw error;
        if (logo) {
          setBusy("Uploading your logo…");
          try {
            const url = await uploadLogo(supabase, data as string, "club", logo);
            await supabase.from("clubs").update({ logo_url: url }).eq("id", data as string);
          } catch {
            // The club exists; the logo can be added later on Club & members.
          }
        }
        if (sample) {
          setBusy("Adding sample teams, players and drills…");
          await addSampleData(supabase, data as string);
        }
        goToClub(data as string);
      } else {
        setBusy("Joining…");
        const r = await fetch("/api/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: code.trim(), name: name.trim() }) });
        const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; club?: string };
        if (!j.ok || !j.club) throw new Error(j.error || "Couldn't join. Check the code and try again.");
        goToClub(j.club);
      }
    } catch (err) {
      setError(errMsg(err));
      setBusy("");
    }
  }

  return (
    <div className="auth-card">
      <div>
        <div className="eyebrow">Signed in as {email}</div>
        <h2 style={{ marginTop: 6 }}>{hasClub ? "Enter an invite code" : !canCreate ? "Join your club" : "Get started"}</h2>
      </div>
      {!canCreate && (
        <p className="muted" style={{ margin: 0 }}>
          {hasClub
            ? "Got a code for another child or another club? Enter it here. A parent code for another child adds them to your account."
            : "Enter the invite code your club admin or coach sent you. If you don't have one, ask them for an invite."}
        </p>
      )}
      {canCreate && (
      <div className="choice">
        <button type="button" aria-pressed={mode === "create"} onClick={() => setMode("create")}>
          <b>Start a club</b>
          <span>You become the club admin and invite your coaches, players and parents.</span>
        </button>
        <button type="button" aria-pressed={mode === "join"} onClick={() => setMode("join")}>
          <b>Join a club</b>
          <span>Use the invite code your club admin or coach gave you.</span>
        </button>
      </div>
      )}
      {error && <div className="notice bad" role="alert">{error}</div>}
      <form onSubmit={submit}>
        <label className="field">
          <span>Your name</span>
          <input className="input" id="your-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sam Taylor" />
        </label>
        {mode === "create" ? (
          <>
            <label className="field">
              <span>Club name</span>
              <input className="input" id="club-name" required maxLength={80} value={clubName} onChange={(e) => setClubName(e.target.value)} placeholder="e.g. Riverside Athletic FC" />
            </label>
            <div className="field">
              <span>Club logo (optional)</span>
              <label className="logo-pick" style={{ cursor: "pointer" }}>
                {logoPreview ? (
                   
                  <img className="crest-img" src={logoPreview} alt="" style={{ width: 56, height: 56 }} />
                ) : (
                  <svg aria-hidden="true" style={{ width: 56, height: 56 }}>
                    <use href="#crest" />
                  </svg>
                )}
                <span className="muted" style={{ fontSize: 13 }}>
                  {logo ? `${logo.name} · click to change` : "Click to choose an image (PNG, JPG or WebP)"}
                </span>
                <input
                  type="file"
                  id="club-logo"
                  hidden
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  onChange={async (e) => {
                    const f = e.target.files?.[0] ?? null;
                    setError("");
                    if (!f) return;
                    try {
                      await prepareLogo(f);
                      setLogo(f);
                      setLogoPreview(URL.createObjectURL(f));
                    } catch (err) {
                      setError(errMsg(err));
                    }
                  }}
                />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" id="sample" checked={sample} onChange={(e) => setSample(e.target.checked)} />
              <span>
                Add sample teams, players, drills and sessions so you can try things out. You can delete them later.
              </span>
            </label>
          </>
        ) : (
          <label className="field">
            <span>Invite code</span>
            <input className="input code-input" id="invite-code" required maxLength={12} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD2345" autoComplete="off" />
          </label>
        )}
        <button className="btn primary" type="submit" disabled={!!busy}>
          {busy || (mode === "create" ? "Create club" : "Join club")}
        </button>
      </form>
      {hasClub && (
        <a className="linkbtn" href="/home">
          Back to my club
        </a>
      )}
    </div>
  );
}
