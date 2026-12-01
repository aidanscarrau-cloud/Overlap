"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { timeAgo } from "./views/Announcements";
import type { Moment } from "@/lib/types";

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
        <h2 id="moments-h">Proud moments</h2>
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
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  async function keep() {
    setBusy(true);
    try {
      const res = await fetch(`/api/moments/${m.id}/card`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const file = new File([blob], `${m.headline.replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "moment"}.png`, { type: "image/png" });
      // Phones: the share sheet (save to photos, WhatsApp, Messages). Computers: a download.
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: m.headline });
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast("Card saved");
      }
    } catch {
      toast("Couldn't make the card. Try again in a moment.");
    }
    setBusy(false);
  }
  return (
    <article id={`moment-${m.id}`} className={`moment${focused ? " focused" : ""}`}>
      <span className="moment-kicker">⭐ {m.kind === "goal" ? "Goal reached" : "Proud moment"}</span>
      <b className="moment-head">{m.headline}</b>
      <span className="moment-detail">
        {/* Match moments already carry the match date. */}
        {m.kind === "goal" ? [m.detail, timeAgo(m.created_at)].filter(Boolean).join(" · ") : m.detail}
      </span>
      <button type="button" className="btn ghost-light sm" disabled={busy} onClick={keep}>
        {busy ? "Making the card…" : "Save or share"}
      </button>
    </article>
  );
}
