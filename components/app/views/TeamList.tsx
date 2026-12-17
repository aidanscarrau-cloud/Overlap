"use client";

import Link from "next/link";
import { Crest } from "@/components/ui";
import { useApp } from "../AppProvider";
import type { Player } from "@/lib/types";

/* The team list for players and parents: who's in their team (number, name, position) and who coaches it.
 * Nothing else: no availability, line-ups, fitness or notes. Coaches use the Squad page instead. */
const POS: Record<string, string> = { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" };

export function TeamList() {
  const { data, myPlayers } = useApp();
  const family = data.role === "player" || data.role === "parent";
  // Coaches have the Squad page. (No redirect: an admin's preview switches role just after this first shows.)
  if (!family)
    return (
      <p className="empty">
        This is the players&apos; and parents&apos; team list. Coaches manage the team on <Link href="/squad">Squad</Link>.
      </p>
    );

  const mine = new Set(myPlayers.map((p) => p.id));
  const teams = data.teams.filter((t) => data.myTeamIds.includes(t.id) || myPlayers.some((p) => p.team_ids.includes(t.id)));
  const order = (a: Player, b: Player) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.full_name.localeCompare(b.full_name);

  return (
    <div className="team-page">
      <div className="phead">
        <div>
          <div className="eyebrow">{data.club.name}</div>
          <h1>{teams.length === 1 ? teams[0].name : "Your teams"}</h1>
        </div>
      </div>
      {!teams.length && <p className="empty">You&apos;re not in a team yet. Your coach will add you.</p>}
      {teams.map((t) => {
        const players = data.players.filter((p) => p.team_ids.includes(t.id)).sort(order);
        const staff = data.members
          .filter((m) => (m.role === "coach" || m.role === "assistant") && m.team_ids.includes(t.id))
          .sort((a, b) => (a.role === b.role ? a.full_name.localeCompare(b.full_name) : a.role === "coach" ? -1 : 1));
        const coaches = staff.length ? staff.map((m) => `${m.full_name}${m.role === "assistant" ? " (assistant)" : ""}`) : t.coach_name ? [t.coach_name] : [];
        return (
          <section key={t.id} className="card team-card" aria-label={t.name}>
            <header className="team-card-h">
              <Crest url={t.logo_url ?? data.club.logo_url} size={44} />
              <span>
                <b>{t.name}</b>
                <small>
                  {players.length} {players.length === 1 ? "player" : "players"}
                  {t.age_group ? ` · ${t.age_group}` : ""}
                </small>
              </span>
            </header>
            {coaches.length > 0 && (
              <p className="team-coaches">
                <span>{coaches.length === 1 ? "Coach" : "Coaches"}</span> {coaches.join(", ")}
              </p>
            )}
            <ul className="team-list">
              {players.map((p) => (
                <li key={p.id} className={mine.has(p.id) ? "me" : undefined}>
                  <b className="tnum" aria-label={p.shirt_number ? `Number ${p.shirt_number}` : undefined}>
                    {p.shirt_number ?? "–"}
                  </b>
                  <span className="team-name">
                    {p.full_name}
                    {mine.has(p.id) && <em>{data.role === "player" ? "You" : "Your child"}</em>}
                  </span>
                  <small>{POS[p.position] ?? ""}</small>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
