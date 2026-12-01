"use client";

import { Empty } from "../Empty";
import { useState } from "react";
import { WetWeatherButton } from "../WetWeather";
import { useApp } from "../AppProvider";
import { DateBox, Icon, Timeline, totalMins } from "@/components/ui";
import { NoTeams } from "./Overview";
import {addMins, todayIso, weekKey, weekLabel, clockRange} from "@/lib/format";
import type { Session } from "@/lib/types";
import { ReplyBadge, ReplyCounts } from "../Replies";
import { FamilySessions } from "./FamilySessions";
import { MonthCalendar } from "./Calendar";
import { CalendarSync } from "../CalendarSync";

export function Sessions() {
  const { data } = useApp();
  if (data.role === "player" || data.role === "parent") return <FamilySessions />;
  return <TeamSessions />;
}

function TeamSessions() {
  const { team, sessionsOf, matchesOf, squad, attendedSet, drillMap, can, canDo, isAdmin, open, myPlayers, kidName } = useApp();
  const [filter, setFilter] = useState<"upcoming" | "past" | "calendar">("upcoming");
  if (!team) return <NoTeams isAdmin={isAdmin} />;
  const canEdit = canDo("sessions.edit", team.id);
  const today = todayIso();
  const ss = sessionsOf();
  const up = ss.filter((s) => s.date >= today);
  const past = ss.filter((s) => s.date < today).reverse();
  const list = filter === "upcoming" ? up : past;
  const groups: { k: string; items: Session[] }[] = [];
  list.forEach((s) => {
    const k = weekKey(s.date);
    let g = groups.find((x) => x.k === k);
    if (!g) groups.push((g = { k, items: [] }));
    g.items.push(s);
  });
  const n = squad().length;
  const avail = squad().filter((p) => p.status === "available").length;

  return (
    <>
      <div className="phead">
        <div>
          <div className="eyebrow">{team.name}</div>
          <h1>Training</h1>
        </div>
        <div className="phead-actions">
          <CalendarSync />
          <WetWeatherButton />
          {canEdit && (
            <button className="btn primary" onClick={() => open({ kind: "session", id: null })}>
              <Icon id="i-plus" />
              Plan a session
            </button>
          )}
        </div>
      </div>
      <div className="toolbar">
        <div className="chips">
          <button className="chip" aria-pressed={filter === "upcoming"} onClick={() => setFilter("upcoming")}>
            Upcoming<span className="n">{up.length}</span>
          </button>
          <button className="chip" aria-pressed={filter === "past"} onClick={() => setFilter("past")}>
            Completed<span className="n">{past.length}</span>
          </button>
          <button className="chip" aria-pressed={filter === "calendar"} onClick={() => setFilter("calendar")}>
            Calendar
          </button>
        </div>
      </div>
      {filter === "calendar" ? (
        <MonthCalendar sessions={ss} matches={matchesOf()} canEdit={canEdit} />
      ) : groups.length ? (
        groups.map((g) => (
          <section key={g.k} className="wk">
            <h2>{weekLabel(g.k)}</h2>
            {g.items.map((s) => {
              const isPast = s.date < today;
              return (
                <button key={s.id} className={`card scard${isPast ? " past" : ""}`} onClick={() => open({ kind: "session", id: s.id })}>
                  <DateBox date={s.date} />
                  <div style={{ minWidth: 0 }}>
                    <h3>
                      {s.title || "Training session"}
                      {s.date === today && <span className="tag-today">Today</span>}
                    </h3>
                    {!isPast && myPlayers.some((p) => p.team_ids.includes(s.team_id)) && (
                      <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {myPlayers
                          .filter((p) => p.team_ids.includes(s.team_id))
                          .map((p) => (
                            <ReplyBadge key={p.id} sessionId={s.id} playerId={p.id} name={myPlayers.length > 1 ? kidName(p) : undefined} />
                          ))}
                      </div>
                    )}
                    <div className="smeta">
                      <span>
                        <Icon id="i-clock" />
                        {clockRange(s.start_time, addMins(s.start_time, totalMins(s)))}
                      </span>
                      {s.location && (
                        <span>
                          <Icon id="i-pin" />
                          {s.location}
                        </span>
                      )}
                      {s.focus && (
                        <span>
                          <Icon id="i-target" />
                          {s.focus}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="sright">
                    {s.plan.length > 0 && <Timeline s={s} drills={drillMap} />}
                    <div className="r">
                      {s.plan.length ? (
                        <span>
                          <b>{s.plan.length}</b> drills · <b>{totalMins(s)}</b> min
                        </span>
                      ) : (
                        <span className="noplan">No plan yet</span>
                      )}
                      <span>
                        {!isPast && can("attendance.view") ? (
                          <ReplyCounts sessionId={s.id} playerIds={squad().map((p) => p.id)} />
                        ) : isPast && !can("attendance.view") ? null : isPast ? (
                          <>
                            <b>{attendedSet(s.id).size}</b>/{n} attended
                          </>
                        ) : (
                          <>
                            <b>{avail}</b>/{n} available
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </section>
        ))
      ) : (
        filter === "upcoming" ? (
          <Empty
            icon="i-cal"
            title="No sessions planned yet"
            text={canEdit ? "Plan your first session and families will get a notification to reply." : "When your coach plans a session it'll show up here."}
            action={canEdit ? { label: "Plan a session", onClick: () => open({ kind: "session", id: null }) } : undefined}
          />
        ) : (
          <Empty icon="i-check" title="No completed sessions yet" text="Sessions move here once they've happened, with who came." compact />
        )
      )}
    </>
  );
}
