"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { teamStyle } from "@/lib/style";
import { seasonTiles, type SeasonRecap as Recap } from "@/app/og-card-tiles";
import { fileName, shareImages } from "@/lib/share-image";

/* "Leo's 2026 season": the numbers, and a card to keep or post. Shown on the player's progress page,
 * to their family and their coaches only (the database checks). */
export function SeasonRecap({ playerId }: { playerId: string }) {
  const { data, supabase, toast } = useApp();
  const pro = teamStyle(data.teams.find((t) => t.id === data.players.find((p) => p.id === playerId)?.team_id)) === "pro";
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [r, setR] = useState<Recap | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Opened from the "season card is ready" notification.
    const y = Number(new URLSearchParams(window.location.search).get("season"));
    if (y >= 2000 && y <= thisYear) setYear(y);
  }, [thisYear]);
  useEffect(() => {
    let live = true;
    setR(undefined);
    supabase.rpc("season_recap", { p_player: playerId, p_year: year }).then(({ data, error }) => {
      if (live) setR(error ? null : ((data as Recap | null) ?? null));
    });
    return () => {
      live = false;
    };
  }, [supabase, playerId, year]);
  useEffect(() => {
    if (r && new URLSearchParams(window.location.search).get("season")) document.getElementById("season")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [r]);

  if (r === null) return null; // before update 55, or not allowed
  const tiles = r ? seasonTiles(r) : [];
  const empty = r && !r.matches && !r.attended;

  async function keep() {
    if (!r) return;
    setBusy(true);
    const res = await shareImages([{ url: `/api/season/${playerId}/card?year=${year}`, name: fileName(`${r.first_name} ${year} season`) }], `${r.first_name}'s ${year} season`);
    if (res === "saved") toast("Card saved");
    if (!res) toast("Couldn't make the card. Try again in a moment.");
    setBusy(false);
  }

  return (
    <section className="season" id="season" aria-labelledby="season-h">
      <div className="season-top">
        <div>
          <span className="season-kicker">{pro ? "Season stats" : "🏆 Season recap"}</span>
          <h2 id="season-h">{r ? `${r.first_name}'s ${year} season` : `${year} season`}</h2>
        </div>
        <select className="input season-year" value={year} onChange={(e) => setYear(+e.target.value)} aria-label="Season">
          {[thisYear, thisYear - 1].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      {r === undefined ? (
        <p className="season-note">Adding it up…</p>
      ) : empty ? (
        <p className="season-note">Nothing recorded for {year} yet.</p>
      ) : (
        <>
          <div className="season-tiles">
            {tiles.map((t) => (
              <div key={t.label} className="season-tile">
                <b>{t.n}</b>
                <span>{t.label}</span>
              </div>
            ))}
          </div>
          {r!.best && <p className="season-best">Best moment: {r!.best}</p>}
          <button type="button" className="btn ghost-light" disabled={busy} onClick={keep}>
            {busy ? "Making the card…" : "Save or share the card"}
          </button>
        </>
      )}
    </section>
  );
}
