"use client";


import { roleKnown } from "@/lib/lineup";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "../AppProvider";
import { ReplyButtons } from "../Replies";
import { NoTeams } from "./Overview";

import { totalMins } from "@/components/ui";


import {addMins, fmtDay, fmtLongMon, fmtMon, fmtNum, isoInDays, todayIso, whenLabel, clock, hourNow} from "@/lib/format";
import { Ago } from "./Announcements";
import { STATUS } from "@/lib/constants";
import { InstallHint } from "./Notifications";

import { isStaffRole } from "@/lib/permissions";
import { initials } from "@/lib/format";
import type { Match, Session } from "@/lib/types";
import { RemindButton } from "../RemindButton";
import { Weather } from "../Weather";
import { ProudMoments } from "../Moments";
import { SendWeekButton } from "../SendWeek";
import { WetWeatherButton } from "../WetWeather";
import { FamilyDuties } from "../roster/FamilyDuties";
import { AwayDates } from "../AwayDates";
import { Welcome } from "../Welcome";
import { LiveScore } from "../matches/Live";


/** Coaches and admins get the pro home; players and parents the calm one. */
export function Home() {
  const { data } = useApp();
  return (
    <>{isStaffRole(data.role) ? <CoachHome /> : <FamilyHome />}</>
  );
}

/* ---------------------------------------------------------------- Shared bits */

type Ev = { kind: "session" | "match"; id: string; date: string; time: string; team_id: string; title: string; place: string; s?: Session; m?: Match };
const sessEv = (s: Session): Ev => ({ kind: "session", id: s.id, date: s.date, time: s.start_time, team_id: s.team_id, title: s.title || "Training", place: s.location, s });
const matchEv = (m: Match): Ev => ({ kind: "match", id: m.id, date: m.date, time: m.kickoff, team_id: m.team_id, title: `vs ${m.opponent}`, place: m.venue, m });
const byWhen = (a: Ev, b: Ev) => (a.date + a.time).localeCompare(b.date + b.time);

/** "6:00 pm" */
export function time12(t: string) {
  return clock(t || "00:00");
}
/** "Tonight", "Tomorrow", "Sat 28 Nov" */
function dayWord(date: string, time: string) {
  const w = whenLabel(date);
  if (w === "Today") return Number(time.slice(0, 2)) >= 17 ? "Tonight" : "Today";
  if (w === "Tomorrow") return w;
  return `${fmtDay(date)} ${fmtNum(date)} ${fmtMon(date)}`;
}
const greet = () => {
  const h = hourNow(); // club time, so the server and the phone say the same thing
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

function Faces({ names, extra }: { names: string[]; extra: number }) {
  if (!names.length) return null;
  return (
    <span className="faces" aria-hidden="true">
      {names.map((n, i) => (
        <i key={i}>{initials(n)}</i>
      ))}
      {extra > 0 && <i className="more">+{extra}</i>}
    </span>
  );
}

function DateTile({ date }: { date: string }) {
  return (
    <span className="dtile">
      <small>{fmtDay(date)}</small>
      <b>{fmtNum(date)}</b>
    </span>
  );
}

/* ---------------------------------------------------------------- Coaches */

function CoachHome() {
  const { data, team, squad, sessionsOf, matchesOf, canDo, can, open, repliesFor, matchRepliesFor, squadOf, isAdmin } = useApp();
  const router = useRouter();
  if (!team) return <NoTeams isAdmin={isAdmin} />;
  const today = todayIso();
  const weekEnd = isoInDays(6);
  const evs = [
    ...sessionsOf().filter((s) => s.date >= today).map(sessEv),
    ...matchesOf().filter((m) => m.date >= today && m.status === "scheduled").map(matchEv),
  ].sort(byWhen);
  const next = evs[0];
  const week = evs.slice(1).filter((e) => e.date <= weekEnd);
  const sq = squad();
  const canEdit = canDo("sessions.edit", team.id);
  const canMatch = canDo("matches.edit", team.id);
  const first = (data.myName || "").split(" ")[0];

  const repliesOf = (e: Ev) => (e.kind === "session" ? repliesFor(e.id) : matchRepliesFor(e.id)) as Map<string, { going: boolean }>;
  const tally = (e: Ev) => {
    const r = repliesOf(e);
    const yes = sq.filter((p) => r.get(p.id)?.going === true);
    const no = sq.filter((p) => r.get(p.id)?.going === false).length;
    return { yes, no, wait: sq.length - yes.length - no };
  };

  const out = sq.filter((p) => p.status !== "available");
  // Families who haven't joined yet (the Squad page has their invite links).
  const linkedIds = new Set(data.members.filter((m) => m.role === "parent" || m.role === "player").flatMap((m) => m.player_ids));
  const notJoined = sq.filter((p) => !linkedIds.has(p.id)).length;
  const needs: { key: string; text: string; sub?: string; act: () => void }[] = [];
  if (notJoined > 0 && (isAdmin || can("invites.create")))
    needs.push({ key: "join", text: `${notJoined} ${notJoined === 1 ? "family hasn't" : "families haven't"} joined`, sub: "Share their invite links", act: () => router.push("/squad#join") });
  if (next) {
    const t = tally(next);
    if (t.wait > 0) needs.push({ key: "reply", text: `${t.wait} haven't replied`, sub: `${next.kind === "match" ? next.title : next.title} · ${dayWord(next.date, next.time)}`, act: () => open({ kind: next.kind, id: next.id }) });
  }
  // Sessions with no plan yet: one line, however many there are.
  const unplanned = evs.filter((x) => x.date <= weekEnd && x.kind === "session" && canEdit && x.s && x.s.plan.length === 0);
  if (unplanned.length === 1) {
    const e = unplanned[0];
    needs.push({ key: "plan", text: `Plan ${fmtDay(e.date)}'s session`, sub: "No drills yet", act: () => open({ kind: "session", id: e.id }) });
  } else if (unplanned.length > 1) {
    const days = [...new Set(unplanned.map((e) => `${fmtDay(e.date)} ${fmtNum(e.date)}`))];
    needs.push({
      key: "plan",
      text: `${unplanned.length} sessions have no plan yet`,
      sub: `${days.slice(0, 3).join(", ")}${days.length > 3 ? "…" : ""} · start with the first`,
      act: () => open({ kind: "session", id: unplanned[0].id }),
    });
  }
  for (const e of evs.filter((x) => x.date <= weekEnd)) {
    if (e.kind === "match" && canMatch && squadOf(e.id).length === 0)
      needs.push({ key: "squad" + e.id, text: `Pick the squad ${e.title}`, sub: `${fmtDay(e.date)} ${fmtNum(e.date)} · ${time12(e.time)}`, act: () => open({ kind: "match", id: e.id }) });
  }
  if (out.length) needs.push({ key: "out", text: `${out.length} player${out.length === 1 ? "" : "s"} out`, sub: out.slice(0, 3).map((p) => `${p.full_name.split(" ")[0]} (${STATUS[p.status].toLowerCase()})`).join(", "), act: () => (location.href = "/squad") });

  const t = next ? tally(next) : null;

  return (
    <div className="md-home">
      <header className="md-hello md-hello-row">
        <div>
          <span className="eyebrow">{fmtDay(today)} {fmtNum(today)} {fmtLongMon(today)}</span>
          <h1>
            {greet()}
            {first ? `, ${first}` : ""}
          </h1>
        </div>
        <WetWeatherButton className="btn sm" />
      </header>

      {next && t ? (
        <section className="ticket">
          <div className="ticket-top">
            <span className="ticket-kicker">
              {dayWord(next.date, next.time)} · {next.kind === "match" ? "Matchday" : "Training"}
            </span>
            <span className="ticket-team">{team.name}</span>
          </div>
          <div className="ticket-big">
            <b>{time12(next.time)}</b>
            <span>{next.kind === "match" ? next.title : next.place || next.title}</span>
          </div>
          <p className="ticket-sub">
            {next.kind === "match"
              ? [next.m?.home_away === "home" ? "Home" : next.m?.home_away === "away" ? "Away" : "", next.place, next.m?.meet_time ? `Arrive ${time12(next.m.meet_time)}` : ""].filter(Boolean).join(" · ")
              : [next.s?.title && next.place ? next.s.title : "", next.s && totalMins(next.s) ? `${next.s.plan.length} drills · ${totalMins(next.s)} min` : "No drills planned yet", next.s?.focus ? `Focus: ${next.s.focus}` : ""].filter(Boolean).join(" · ")}
          </p>
          {next.m && next.date === today && <LiveScore m={next.m} />}
          <Weather date={next.date} time={next.time} className="on-dark" />
          <div className="ticket-replies">
            <Faces names={t.yes.slice(0, 5).map((p) => p.full_name)} extra={t.yes.length - 5} />
            <span>
              <b>{t.yes.length} coming</b> · {t.no} can&apos;t · {t.wait} no reply
            </span>
            {canEdit && next.date >= today && <RemindButton sessionId={next.kind === "session" ? next.id : undefined} matchId={next.kind === "match" ? next.id : undefined} waiting={t.wait} />}
          </div>
          <div className="ticket-actions">
            {next.kind === "session" ? (
              <>
                <button className="btn primary" onClick={() => open({ kind: "session", id: next.id })}>
                  {next.date === today ? "Take attendance" : "Open session"}
                </button>
                {canEdit && (
                  <button className="btn ghost-light" onClick={() => open({ kind: "session", id: null })}>
                    Plan another
                  </button>
                )}
              </>
            ) : (
              <>
                <Link className="btn primary" href={`/matchday/${next.id}`}>
                  Open match day
                </Link>
                <button className="btn ghost-light" onClick={() => open({ kind: "match", id: next.id })}>
                  {squadOf(next.id).length ? "Line-up" : "Pick squad"}
                </button>
                {next.place && (
                  <a className="btn ghost-light" href={mapsUrl(next.place)} target="_blank" rel="noreferrer">
                    Directions
                  </a>
                )}
              </>
            )}
          </div>
        </section>
      ) : (
        <section className="ticket empty">
          <span className="ticket-kicker">{team.name}</span>
          <div className="ticket-big">
            <b>Nothing planned</b>
          </div>
          <p className="ticket-sub">Add a session or import your draw to fill the week.</p>
          <div className="ticket-actions">
            {canEdit && (
              <button className="btn primary" onClick={() => open({ kind: "session", id: null })}>
                Plan a session
              </button>
            )}
            {canMatch && (
              <button className="btn ghost-light" onClick={() => open({ kind: "import-draw" })}>
                Import draw
              </button>
            )}
          </div>
        </section>
      )}

      {/* After the next session, so its Yes/No and buttons stay on the first screen of small phones. */}
      <InstallHint />

      <div className="md-cols">
        <section className="md-sec">
          <div className="md-sec-h">
            <h2>This week</h2>
            <Link href="/sessions">Schedule</Link>
          </div>
          {week.length ? (
            <div className="md-list">
              {week.map((e) => {
                const x = tally(e);
                const noSquad = e.kind === "match" && squadOf(e.id).length === 0;
                return (
                  <button key={e.kind + e.id} className="md-row" onClick={() => open({ kind: e.kind, id: e.id })}>
                    <DateTile date={e.date} />
                    <span className="md-row-main">
                      <b>
                        {e.kind === "match" && <span className="tag-match">Match</span>}
                        {e.title}
                      </b>
                      <small>{[time12(e.time), e.place].filter(Boolean).join(" · ")}</small>
                    </span>
                    {noSquad && canMatch ? (
                      <span className="pill accent">Pick squad</span>
                    ) : (
                      <span className="pill">
                        {x.yes.length}/{sq.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="md-empty">Nothing else this week.</p>
          )}
          {canEdit && next && next.date <= weekEnd && (
            <div className="send-week">
              <SendWeekButton teamId={team.id} />
              <small className="muted">Every family gets their next 7 days with a Yes to all button.</small>
            </div>
          )}
        </section>

        <section className="md-sec">
          <div className="md-sec-h">
            <h2>Needs you</h2>
          </div>
          {needs.length ? (
            <div className="md-list">
              {needs.slice(0, 5).map((n) => (
                <button key={n.key} className="md-row need" onClick={n.act}>
                  <span className="need-dot" aria-hidden="true" />
                  <span className="md-row-main">
                    <b>{n.text}</b>
                    {n.sub && <small>{n.sub}</small>}
                  </span>
                  <span className="chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="md-empty">You&apos;re all set. Nice work.</p>
          )}
        </section>
      </div>

      <SquadStrip players={sq} />

      <ClubNews />
    </div>
  );
}

/** One line about the squad instead of three big number tiles: who's out, and a bar for the rest. */
function SquadStrip({ players }: { players: { id: string; full_name: string; status: string }[] }) {
  const out = players.filter((p) => p.status !== "available");
  const avail = players.length - out.length;
  return (
    <Link href="/squad" className="md-strip">
      <span className="md-strip-top">
        <b>Squad</b>
        <span>
          {avail} of {players.length} available
        </span>
      </span>
      <span className="md-strip-bar" aria-hidden="true">
        <i style={{ width: `${players.length ? (avail / players.length) * 100 : 0}%` }} />
      </span>
      <span className="md-strip-out">{out.length ? `Out: ${out.map((p) => `${p.full_name.split(" ")[0]} (${p.status === "injured" ? "injured" : "away"})`).join(", ")}` : "Everyone's available"}</span>
    </Link>
  );
}

function ClubNews() {
  const { data } = useApp();
  const posts = data.announcements.slice(0, 2);
  if (!posts.length) return null;
  return (
    <section className="md-sec">
      <div className="md-sec-h">
        <h2>From the club</h2>
        <Link href="/announcements">All</Link>
      </div>
      <div className="md-news">
        {posts.map((a) => (
          <Link key={a.id} href="/announcements" className="md-post">
            <small>
              <Ago iso={a.created_at} />
              {a.team_id ? ` · ${data.teams.find((x) => x.id === a.team_id)?.name ?? ""}` : ""}
            </small>
            <b>{a.title}</b>
            {a.body && <p>{a.body}</p>}
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------- Players & parents */

function FamilyHome() {
  const { data, myPlayers, kidName, squadOf } = useApp();
  const parent = data.role === "parent";
  const greeting = greet();
  const first = (data.myName || "").split(" ")[0];
  const today = todayIso();
  const weekEnd = isoInDays(6);
  const teamIds = [...new Set(myPlayers.flatMap((p) => p.team_ids))];
  const upcoming = data.sessions.filter((s) => teamIds.includes(s.team_id) && s.date >= today).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  const week = upcoming.filter((s) => s.date <= weekEnd);
  const tName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? "";
  const nextMatch = data.matches
    .filter((m) => teamIds.includes(m.team_id) && m.date >= today && m.status !== "played")
    .sort((a, b) => (a.date + a.kickoff).localeCompare(b.date + b.kickoff))[0];

  if (!myPlayers.length)
    return (
      <div className="calm-home">
        <h1>
          {greeting}
          {first ? `, ${first}` : ""}
        </h1>
        <p>
          Your account isn&apos;t linked to {parent ? "your child" : "your player profile"} yet, so there&apos;s nothing to show here. Ask your club admin to link you on the Club &amp; members page.
        </p>
      </div>
    );

  const evsFor = (teamIdsOf: string[]) =>
    [
      ...upcoming.filter((s) => teamIdsOf.includes(s.team_id)).map(sessEv),
      ...data.matches.filter((m) => teamIdsOf.includes(m.team_id) && m.date >= today && m.status === "scheduled").map(matchEv),
    ].sort(byWhen);
  const shownMatch = new Set<string>();
  // Sessions already shown on a child's ticket at the top.
  const onTicket = new Set(myPlayers.map((p) => evsFor(p.team_ids)[0]).filter((e) => e && !e.m).map((e) => e!.id));
  const later = week.filter((s) => !onTicket.has(s.id));

  return (
    <div className="md-home">
      <header className="md-hello">
        <span className="eyebrow">{fmtDay(today)} {fmtNum(today)} {fmtLongMon(today)}</span>
        <h1>
          {greeting}
          {first ? `, ${first}` : ""}
        </h1>
      </header>

      <Welcome />

      {myPlayers.map((p) => {
        const e = evsFor(p.team_ids)[0];
        if (!e) return null;
        if (e.m) shownMatch.add(e.id);
        const mp = e.m && e.m.squad_published ? squadOf(e.id).find((x) => x.player_id === p.id) : undefined;
        return (
          <section key={p.id} className="ticket">
            <div className="ticket-top">
              <span className="ticket-kicker">
                {dayWord(e.date, e.time)} · {e.kind === "match" ? "Matchday" : "Training"}
              </span>
              <span className="ticket-team">{parent || myPlayers.length > 1 ? kidName(p) : tName(e.team_id)}</span>
            </div>
            <div className="ticket-big">
              <b>{time12(e.time)}</b>
              <span>{e.kind === "match" ? e.title : e.place || e.title}</span>
            </div>
            <p className="ticket-sub">
              {e.kind === "match"
                ? [e.place, e.m?.meet_time ? `Arrive by ${time12(e.m.meet_time)}` : "", mp ? `${parent ? kidName(p) + " is" : "You're"} ${e.m?.lineup_out && roleKnown(mp) ? (mp.role === "start" ? "starting" : "on the bench") : "in the squad"}` : ""].filter(Boolean).join(" · ")
                : [e.place ? e.title : "", e.s && totalMins(e.s) ? `Finishes ${clock(addMins(e.time, totalMins(e.s)))}` : ""].filter(Boolean).join(" · ")}
            </p>
            {e.m && e.date === today && <LiveScore m={e.m} />}
            <Weather date={e.date} time={e.time} className="on-dark" />
            {e.kind === "session" ? (
              <ReplyButtons sessionId={e.id} playerId={p.id} label={parent ? `Is ${kidName(p)} coming?` : "Are you coming?"} who={parent ? kidName(p) : undefined} />
            ) : (
              <ReplyButtons matchId={e.id} playerId={p.id} label={parent ? `Can ${kidName(p)} play?` : "Can you play?"} who={parent ? kidName(p) : undefined} />
            )}
            {e.kind === "match" && (
              <div className="ticket-actions">
                {e.place && (
                  <a className="btn ghost-light" href={mapsUrl(e.place)} target="_blank" rel="noreferrer">
                    Directions
                  </a>
                )}
              </div>
            )}
          </section>
        );
      })}

      <InstallHint />

      <ProudMoments playerIds={myPlayers.map((p) => p.id)} />

      <FamilyDuties />

      <AwayDates />

      {nextMatch && !shownMatch.has(nextMatch.id) && (
        <section className="md-match">
          <div className="md-match-h">
            <span className="eyebrow">
              {dayWord(nextMatch.date, nextMatch.kickoff)} · Matchday
            </span>
            <span className="pill">{time12(nextMatch.kickoff)}</span>
          </div>
          <h2>
            {tName(nextMatch.team_id)} <span>vs</span> {nextMatch.opponent}
          </h2>
          <p className="md-muted">
            {[nextMatch.venue, nextMatch.meet_time ? `Arrive by ${time12(nextMatch.meet_time)}` : ""].filter(Boolean).join(" · ")}
          </p>
          {nextMatch.date === today && <LiveScore m={nextMatch} />}
          <Weather date={nextMatch.date} time={nextMatch.kickoff} />
          {myPlayers
            .filter((p) => p.team_ids.includes(nextMatch.team_id))
            .map((p) => (
              <ReplyButtons key={p.id} matchId={nextMatch.id} playerId={p.id} label={parent ? `Can ${kidName(p)} play?` : "Can you play?"} who={parent ? kidName(p) : undefined} />
            ))}
        </section>
      )}

      {/* Today's finished games: the final score and the goals, so the result (and any celebration) is there. */}
      {data.matches
        .filter((m) => teamIds.includes(m.team_id) && m.date === today && m.status === "played")
        .map((m) => (
          <section key={m.id} className="md-sec">
            <div className="md-sec-h">
              <h2>
                {tName(m.team_id)} vs {m.opponent}
              </h2>
            </div>
            <LiveScore m={m} />
          </section>
        ))}

      {/* The rest of this week's training, each with its own yes/no, so there's no separate schedule to visit. */}
      {later.length > 0 && (
        <section className="md-sec">
          <div className="md-sec-h">
            <h2>Also this week</h2>
          </div>
          <div className="fam-week">
            {later.map((s) => (
              <div key={s.id} className="fam-week-item">
                <div className="fam-week-when">
                  <DateTile date={s.date} />
                  <span className="md-row-main">
                    <b>{s.title || "Training"}</b>
                    <small>{[time12(s.start_time), s.location, teamIds.length > 1 ? tName(s.team_id) : ""].filter(Boolean).join(" · ")}</small>
                    <Weather date={s.date} time={s.start_time} />
                  </span>
                </div>
                {myPlayers
                  .filter((p) => p.team_ids.includes(s.team_id))
                  .map((p) => (
                    <ReplyButtons key={p.id} sessionId={s.id} playerId={p.id} label={parent ? `Is ${kidName(p)} coming?` : "Are you coming?"} who={parent ? kidName(p) : undefined} />
                  ))}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

