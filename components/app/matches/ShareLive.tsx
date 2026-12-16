"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppProvider";
import type { Match } from "@/lib/types";

/* A public link to the live score that anyone can open without signing in (update 67). The coach can turn it off. */
export function ShareLive({ m }: { m: Match }) {
  const { supabase, toast } = useApp();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    supabase.rpc("live_share_token", { p_match: m.id }).then(({ data, error }) => live && setToken(error ? undefined : ((data as string | null) ?? null)));
    return () => {
      live = false;
    };
  }, [supabase, m.id]);

  if (token === undefined) return null; // still loading, or the database update isn't in yet
  const url = token ? `${location.origin}/live/${token}` : "";

  async function share() {
    setBusy(true);
    let t = token;
    if (!t) {
      const { data, error } = await supabase.rpc("share_live", { p_match: m.id });
      if (error || !data) {
        setBusy(false);
        return toast("Couldn't make the link. Try again in a moment.");
      }
      t = data as string;
      setToken(t);
    }
    const link = `${location.origin}/live/${t}`;
    setBusy(false);
    try {
      if (navigator.share) return await navigator.share({ title: `Live: vs ${m.opponent}`, text: `Follow the match live`, url: link });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(link);
      toast("Link copied. Paste it anywhere: no sign-in needed.");
    } catch {
      toast(link);
    }
  }

  async function off() {
    setBusy(true);
    const { error } = await supabase.rpc("unshare_live", { p_match: m.id });
    setBusy(false);
    if (error) return toast("Couldn't turn the link off. Try again.");
    setToken(null);
    toast("Link turned off. Anyone with it now sees “not found”.");
  }

  return (
    <div className="share-live">
      <div className="share-live-row">
        <button type="button" className="btn sm" disabled={busy} onClick={share}>
          {token ? "Share live link" : "Make a live link"}
        </button>
        {token && (
          <>
            <a className="btn sm" href={url} target="_blank" rel="noreferrer">
              Open
            </a>
            <button type="button" className="btn sm" disabled={busy} onClick={off}>
              Turn off
            </button>
          </>
        )}
      </div>
      <p className="muted md-day-note">
        {token
          ? "Anyone with the link can follow the score and goals, no sign-in. No line-ups or photos."
          : "A link anyone can open to follow the score live: grandparents, friends, the club's socials. No sign-in needed."}
      </p>
    </div>
  );
}
