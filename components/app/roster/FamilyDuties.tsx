"use client";

import Link from "next/link";
import { useApp } from "../AppProvider";
import { DutyButtons } from "./DutyButtons";
import { dutyWhen, open, useDuties } from "./useDuties";

/* On a parent's home page: the duties they're on, and a few that still need someone. Parents, and players in adult
 * teams (update 68); the database only gives a junior player's account no duties. */
export function FamilyDuties() {
  const { data } = useApp();
  const { duties, reload } = useDuties(28);
  if ((data.role !== "parent" && data.role !== "player") || !duties?.length) return null;
  const tName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? "";
  const mine = duties.filter((d) => d.mine);
  const needed = duties.filter((d) => !d.mine && open(d)).slice(0, 4);
  if (!mine.length && !needed.length) return null;
  return (
    <section className="md-sec" aria-labelledby="duties-h">
      <div className="md-sec-h">
        <h2 id="duties-h">Volunteering</h2>
        <Link href="/roster">See all</Link>
      </div>
      <div className="duty-list">
        {[...mine, ...needed].map((d) => (
          <div key={d.id} className={`duty-row${d.mine ? " mine" : ""}`}>
            <span className="duty-main">
              <b>{d.mine ? `You're on ${d.role}` : `${d.role} needed`}</b>
              <small>{[dutyWhen(d), `${tName(d.team_id)} ${d.label}`.trim(), d.venue].filter(Boolean).join(" · ")}</small>
            </span>
            <DutyButtons d={d} onDone={reload} />
          </div>
        ))}
      </div>
    </section>
  );
}
