"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { fileName, shareImages } from "@/lib/share-image";
import { burst } from "@/lib/celebrate";
import { cardStats, type SeasonRecap } from "@/app/og-card-tiles";
import { teamStyle } from "@/lib/style";
import { overall } from "@/lib/idp";

/** Pro / NPL cards: a coach rating out of 10 shown FIFA-style (7.4 → 74). */
const r99 = (v: number | null | undefined) => (typeof v === "number" ? Math.min(99, Math.round(v * 10)) : null);
const ATTRS = [
  ["technical", "TEC"],
  ["tactical", "TAC"],
  ["physical", "PHY"],
  ["psychological", "MEN"],
  ["social", "SOC"],
] as const;

/* A player card, like the ones kids collect: shirt number, name, position and club on the front with this
 * season's numbers, and their strengths in the coach's words on the back. It tilts with a glare as you move
 * over it and flips when tapped. No ratings out of 99: kids aren't ranked against each other. */
export function PlayerCard({ playerId }: { playerId: string }) {
  const { data, supabase, evaluationsOf, goalsOf, toast } = useApp();
  const player = data.players.find((p) => p.id === playerId);
  const [r, setR] = useState<SeasonRecap | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const year = new Date().getFullYear();
  useEffect(() => {
    supabase.rpc("season_recap", { p_player: playerId, p_year: year }).then(({ data: d }) => setR((d as SeasonRecap | null) ?? null));
  }, [supabase, playerId, year]);
  if (!player) return null;

  const teamRow = data.teams.find((t) => t.id === player.team_id);
  const team = teamRow?.name ?? "";
  // Pro / NPL teams: an overall rating and attributes from the latest coach review, and a stats sheet.
  const pro = teamStyle(teamRow) === "pro";
  const ratings = evaluationsOf(playerId)[0]?.ratings;
  const ovr = pro ? r99(overall(ratings)) : null;
  const first = player.full_name.split(" ")[0];
  const last = player.full_name.split(" ").slice(1).join(" ");
  const latest = evaluationsOf(playerId).find((e) => e.strengths?.trim());
  const reached = goalsOf(playerId).filter((g) => g.status === "achieved").length;
  const moments = data.moments.filter((m) => m.player_id === playerId).length;
  const stats = cardStats(r, player.position);
  const strengths = (latest?.strengths ?? "")
    .split(/\n|•|;|\. /)
    .map((s) => s.replace(/^[-–\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 3);

  // Tilt and glare follow a finger or the mouse.
  function tilt(e: React.PointerEvent<HTMLDivElement>) {
    const el = card.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    if (e.pointerType === "touch") moved.current = true;
    el.style.setProperty("--rx", `${(0.5 - y) * 16}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 18}deg`);
    el.style.setProperty("--gx", `${x * 100}%`);
    el.style.setProperty("--gy", `${y * 100}%`);
  }
  function rest() {
    card.current?.style.setProperty("--rx", "0deg");
    card.current?.style.setProperty("--ry", "0deg");
  }
  async function save() {
    setBusy(true);
    const res = await shareImages([{ url: `/api/players/${playerId}/card`, name: fileName(`${player!.full_name} player card`) }], `${first}'s player card`);
    if (res === "saved") toast("Card saved");
    if (!res) toast("Couldn't make the card. Try again in a moment.");
    setBusy(false);
  }

  return (
    <section className={`pcard-wrap${pro ? " pro" : ""}`} aria-label={`${player.full_name}'s player card`}>
      <div
        ref={card}
        className={`pcard${flipped ? " flipped" : ""}`}
        onPointerMove={tilt}
        onPointerLeave={rest}
        onPointerDown={() => (moved.current = false)}
        onClick={(e) => {
          if (moved.current) return;
          setFlipped((f) => !f);
          if (!flipped && !pro) burst(e.currentTarget);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setFlipped((f) => !f)}
        aria-pressed={flipped}
        aria-label={flipped ? "Show the front of the card" : "Turn the card over"}
      >
        <div className="pcard-face pcard-front">
          <div className="pcard-glare" />
          <svg className="pcard-shirt" viewBox="0 0 100 100" aria-hidden="true">
            <path d="M30 10 L40 5 Q50 15 60 5 L70 10 L92 24 L81 42 L72 36 L72 94 L28 94 L28 36 L19 42 L8 24 Z" />
          </svg>
          <div className="pcard-top">
            {ovr !== null ? (
              <span className="pcard-ovr">
                <b>{ovr}</b>
                <small>{player.position}</small>
                <small>#{player.shirt_number ?? "–"}</small>
              </span>
            ) : (
              <>
                <span className="pcard-num">{player.shirt_number ?? "–"}</span>
                <span className="pcard-pos">{player.position}</span>
              </>
            )}
            {data.club.logo_url ? (
              <img className="pcard-badge" src={data.club.logo_url} alt="" />
            ) : (
              <span className="pcard-badge letter">{data.club.name.charAt(0)}</span>
            )}
          </div>
          <div className="pcard-name">
            <small>{first}</small>
            <b>{last || first}</b>
          </div>
          <div className="pcard-team">
            {team} · {year}
          </div>
          <div className={`pcard-stats${ovr !== null ? " attrs" : ""}`}>
            {(ovr !== null ? ATTRS.map(([k, l]) => ({ n: r99(ratings?.[k]) ?? "–", l })) : stats).map((s) => (
              <span key={s.l}>
                <b>{s.n}</b>
                <small>{s.l}</small>
              </span>
            ))}
          </div>
          {(r?.potm ?? 0) > 0 && <div className="pcard-potm">{pro ? `Player of the match ×${r!.potm}` : `⭐ Player of the match ×${r!.potm}`}</div>}
          <div className="pcard-hint">{pro ? "Tap for season stats" : "Tap to turn over"}</div>
        </div>
        <div className="pcard-face pcard-back">
          <div className="pcard-glare" />
          {pro ? (
            <>
              <h3>{year} season</h3>
              <dl className="pcard-sheet">
                {[
                  ["Apps", r?.matches ?? 0],
                  ["Starts", r?.starts ?? 0],
                  ["Minutes", r?.minutes ?? 0],
                  ["Goals", r?.goals ?? 0],
                  ["Assists", r?.assists ?? 0],
                  ...(player.position === "GK" || player.position === "DEF" ? [["Clean sheets", r?.clean_sheets ?? 0] as const] : []),
                  ["Player of the match", r?.potm ?? 0],
                  ["Training", r?.sessions ? `${Math.round((100 * (r.attended ?? 0)) / r.sessions)}%` : "–"],
                ].map(([k, v]) => (
                  <div key={String(k)}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {strengths.length > 0 && <p className="pcard-notes">Coach: {strengths.join(" · ")}</p>}
              <div className="pcard-hint">Tap to turn back</div>
            </>
          ) : (
            <>
          <h3>{first}&apos;s strengths</h3>
          {strengths.length ? (
            <ul>
              {strengths.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : (
            <p>Their coach will add their strengths after the next review.</p>
          )}
          <div className="pcard-backstats">
            <span>
              <b>{reached}</b>
              <small>goals reached</small>
            </span>
            <span>
              <b>{moments}</b>
              <small>proud moments</small>
            </span>
            <span>
              <b>{r?.wins ?? 0}</b>
              <small>wins</small>
            </span>
          </div>
          {r?.best && <p className="pcard-best">Best moment: {r.best}</p>}
          <div className="pcard-hint">Tap to turn back</div>
            </>
          )}
        </div>
      </div>
      <button type="button" className="btn sm" disabled={busy} onClick={save}>
        {busy ? "Making the card…" : "Save or share the card"}
      </button>
    </section>
  );
}
