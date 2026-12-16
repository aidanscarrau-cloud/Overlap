"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { timeAgo } from "./views/Announcements";
import type { Moment } from "@/lib/types";
import { fileName, shareImages } from "@/lib/share-image";
import { teamStyle } from "@/lib/style";

/* Moments of pride: scored, set one up, player of the match, reached a goal. Each one is a card the family
 * can keep or send to the grandparents. Only the player's own family (and their coaches) can see them. */
export function ProudMoments({ playerIds }: { playerIds: string[] }) {
  const { data } = useApp();
  const list = data.moments.filter((m) => playerIds.includes(m.player_id)).slice(0, 6);
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    // Opened from the notification: bring that card into view.
    const id = new URLSearchParams(window.location.search).get("moment");
    if (!id) return;
    setFocus(id);
    requestAnimationFrame(() => document.getElementById(`moment-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }, []);
  if (!list.length) return null;
  return (
    <section className="md-sec" aria-labelledby="moments-h">
      <div className="md-sec-h">
        <h2 id="moments-h">{list.every((m) => teamStyle(data.teams.find((t) => t.id === data.players.find((p) => p.id === m.player_id)?.team_id)) === "pro") ? "Highlights" : "Proud moments"}</h2>
      </div>
      <div className="moments">
        {list.map((m) => (
          <MomentCard key={m.id} m={m} focused={focus === m.id} />
        ))}
      </div>
    </section>
  );
}

function MomentCard({ m, focused }: { m: Moment; focused: boolean }) {
  const { data, toast } = useApp();
  const pl = data.players.find((p) => p.id === m.player_id);
  const pro = teamStyle(data.teams.find((t) => t.id === pl?.team_id)) === "pro";
  const [busy, setBusy] = useState(false);
  async function keep() {
    setBusy(true);
    const r = await shareImages([{ url: `/api/moments/${m.id}/card`, name: fileName(m.headline) }], m.headline);
    if (r === "saved") toast("Card saved");
    if (!r) toast("Couldn't make the card. Try again in a moment.");
    setBusy(false);
  }
  return (
    <article id={`moment-${m.id}`} className={`moment${focused ? " focused" : ""}`}>
      <span className="moment-kicker">{pro ? (m.kind === "goal" ? "Goal reached" : "Highlight") : `⭐ ${m.kind === "goal" ? "Goal reached" : "Proud moment"}`}</span>
      <b className="moment-head">{m.headline}</b>
      <span className="moment-detail" suppressHydrationWarning>
        {/* Match moments already carry the match date. */}
        {m.kind === "goal" ? [m.detail, timeAgo(m.created_at)].filter(Boolean).join(" · ") : m.detail}
      </span>
      <button type="button" className="btn ghost-light sm" disabled={busy} onClick={keep}>
        {busy ? "Making the card…" : "Save or share"}
      </button>
    </article>
  );
}
