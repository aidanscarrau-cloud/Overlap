"use client";

import { useState } from "react";
import { useApp } from "@/components/app/AppProvider";
import { fileName, shareImages } from "@/lib/share-image";
import type { Match } from "@/lib/types";

/* Matchday graphics for the club's socials: tap one to share it to Instagram, Facebook or WhatsApp, or save it.
 * Each one appears once there's something to show (a starting line-up, a goal, the result, a player of the match). */
type Kind = "fixture" | "lineup" | "goal" | "result" | "potm";
const LABEL: Record<Kind, string> = { fixture: "Match day", lineup: "Starting XI", goal: "Goal", result: "Full time", potm: "Player of the match" };

export function MatchGraphics({ m, hasLineup, lineupKey = "" }: { m: Match; hasLineup: boolean; lineupKey?: string }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState<Kind | "all" | null>(null);
  const played = m.status === "played" || m.our_score != null;
  const kinds: Kind[] = [
    ...(m.status !== "cancelled" ? (["fixture"] as Kind[]) : []),
    ...(hasLineup ? (["lineup"] as Kind[]) : []),
    ...((m.live_state || played) && (m.our_score ?? 0) > 0 ? (["goal"] as Kind[]) : []),
    ...(played ? (["result"] as Kind[]) : []),
    ...(m.potm_player_id ? (["potm"] as Kind[]) : []),
  ];
  // A new picture whenever the match changes, so a phone doesn't share an old score.
  const v = [m.our_score, m.their_score, m.potm_player_id, m.formation, m.live_state, m.kickoff, m.venue, lineupKey].join("-");
  const url = (k: Kind) => `/api/graphics/${m.id}/${k}?v=${encodeURIComponent(v)}`;
  const name = (k: Kind) => fileName(`${m.opponent} ${LABEL[k]}`);

  async function share(list: Kind[], key: Kind | "all") {
    setBusy(key);
    const res = await shareImages(list.map((k) => ({ url: url(k), name: name(k) })), `vs ${m.opponent}`);
    if (res === "saved") toast(list.length > 1 ? "Graphics saved" : "Graphic saved");
    if (!res) toast("Couldn't make the graphic. Try again in a moment.");
    setBusy(null);
  }

  if (!kinds.length) return null;
  return (
    <section className="md-day-card">
      <div className="md-sec-h">
        <h2>Graphics for socials</h2>
        {kinds.length > 1 && (
          <button type="button" className="btn sm" disabled={!!busy} onClick={() => share(kinds, "all")}>
            {busy === "all" ? "Making…" : "Save all"}
          </button>
        )}
      </div>
      <div className="gfx-row">
        {kinds.map((k) => (
          <button key={k} type="button" className="gfx" disabled={!!busy} onClick={() => share([k], k)} aria-label={`Share the ${LABEL[k]} graphic`}>
            <img src={url(k)} alt="" loading="lazy" width={1080} height={1350} />
            <span>{busy === k ? "Making…" : LABEL[k]}</span>
          </button>
        ))}
      </div>
      <p className="muted md-day-note">Tap one to share it or save it to your photos. Junior teams show first names and an initial only.</p>
    </section>
  );
}
