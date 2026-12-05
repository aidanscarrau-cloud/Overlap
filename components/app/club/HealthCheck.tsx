"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "../AppProvider";
import { nameKey, sameName } from "@/lib/names";
import type { Member } from "@/lib/types";

/* Members health check: the mix-ups that stop families getting messages, found in one place, before the season.
 * Admins only. Each problem lists who it is, with a link to fix it. */
type Issue = { key: string; level: "bad" | "warn"; title: string; why: string; people: { name: string; memberId?: string }[]; fix?: { label: string; href: string } };

export function HealthCheck() {
  const { data, supabase } = useApp();
  const [reach, setReach] = useState<Map<string, { push: boolean; email: string }> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    supabase.rpc("club_reach", { p_club: data.club.id }).then(({ data: rows, error }) => {
      // Before update 61 this check is skipped.
      setReach(error ? new Map() : new Map(((rows ?? []) as { user_id: string; has_push: boolean; email: string }[]).map((r) => [r.user_id, { push: r.has_push, email: r.email }])));
    });
  }, [supabase, data.club.id]);

  const players = data.players;
  const fam = data.members.filter((m) => m.role === "parent" || m.role === "player");
  const pname = (id: string) => players.find((p) => p.id === id)?.full_name ?? "";
  const issues: Issue[] = [];

  // 1. Players nobody in their family has joined for.
  const linked = new Set(fam.flatMap((m) => m.player_ids));
  const noFamily = players.filter((p) => !linked.has(p.id));
  if (noFamily.length)
    issues.push({
      key: "nofamily",
      level: "warn",
      title: `${noFamily.length} ${noFamily.length === 1 ? "player has" : "players have"} no family on Overlap`,
      why: "Nobody gets their training, matches or messages yet. Share or email their invite from the Squad page.",
      people: noFamily.map((p) => ({ name: `${p.full_name}${data.teams.find((t) => t.id === p.team_id) ? ` (${data.teams.find((t) => t.id === p.team_id)!.name})` : ""}` })),
      fix: { label: "Open Squad", href: "/squad#join" },
    });

  // 2. "Parents" who are probably the player.
  const selfParents = data.members.filter((m) => m.role === "parent" && m.player_ids.length === 1 && sameName(m.full_name, pname(m.player_ids[0])));
  if (selfParents.length)
    issues.push({
      key: "selfparent",
      level: "warn",
      title: `${selfParents.length} ${selfParents.length === 1 ? "member is" : "members are"} a "parent" with their child's name`,
      why: "Usually the player opened their family's invite. Check each one and tap Make them the player (a parent can share the name).",
      people: selfParents.map((m) => ({ name: m.full_name, memberId: m.id })),
    });

  // 3. Parents and players linked to no player: they see nothing.
  const unlinked = fam.filter((m) => !m.player_ids.length);
  if (unlinked.length)
    issues.push({
      key: "unlinked",
      level: "bad",
      title: `${unlinked.length} ${unlinked.length === 1 ? "parent or player isn't" : "parents or players aren't"} linked to a player`,
      why: "Their home page is empty. Link them to their child (or themselves) below.",
      people: unlinked.map((m) => ({ name: m.full_name, memberId: m.id })),
    });

  // 4. Coaches with no team.
  const noTeam = data.members.filter((m) => (m.role === "coach" || m.role === "assistant") && !m.team_ids.length);
  if (noTeam.length)
    issues.push({
      key: "noteam",
      level: "warn",
      title: `${noTeam.length} ${noTeam.length === 1 ? "coach has" : "coaches have"} no team`,
      why: "They can't see or run any team until you tick their teams below.",
      people: noTeam.map((m) => ({ name: m.full_name, memberId: m.id })),
    });

  // 5. Possible duplicate accounts: the same name and role twice.
  const groups = new Map<string, Member[]>();
  data.members.forEach((m) => {
    const k = `${m.role}|${nameKey(m.full_name)}`;
    if (nameKey(m.full_name)) groups.set(k, [...(groups.get(k) ?? []), m]);
  });
  const dups = [...groups.values()].filter((g) => g.length > 1);
  if (dups.length)
    issues.push({
      key: "dups",
      level: "warn",
      title: `${dups.length} possible duplicate ${dups.length === 1 ? "account" : "accounts"}`,
      why: "Two accounts with the same name and role, usually someone who signed up twice with different emails. Remove the one they don't use.",
      people: dups.flat().map((m) => ({ name: m.full_name, memberId: m.id })),
    });

  // 6. Families the club can't reach, and those on email only.
  if (reach && reach.size) {
    const none = fam.filter((m) => reach.get(m.user_id) && !reach.get(m.user_id)!.push && reach.get(m.user_id)!.email === "never");
    const emailOnly = fam.filter((m) => reach.get(m.user_id) && !reach.get(m.user_id)!.push && reach.get(m.user_id)!.email !== "never");
    if (none.length)
      issues.push({
        key: "noreach",
        level: "bad",
        title: `${none.length} ${none.length === 1 ? "family gets" : "families get"} no messages at all`,
        why: "Phone notifications are off and they've turned emails off. Ask them to turn notifications on (Account page) so they hear about changes.",
        people: none.map((m) => ({ name: m.full_name, memberId: m.id })),
      });
    if (emailOnly.length)
      issues.push({
        key: "emailonly",
        level: "warn",
        title: `${emailOnly.length} of ${fam.length} family accounts only get emails`,
        why: "No phone notifications, so last-minute changes can be missed. They'll see a reminder to turn them on when they open the app.",
        people: emailOnly.map((m) => ({ name: m.full_name, memberId: m.id })),
      });
  }

  function show(memberId: string) {
    const el = document.getElementById(`mem-${memberId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1800);
  }

  return (
    <section className="card health">
      <div className="card-h">
        <h2>Members health check</h2>
        <span className={`pill${issues.some((i) => i.level === "bad") ? " bad" : issues.length ? " accent" : " good"}`}>
          {issues.length ? `${issues.length} to tidy` : "All good"}
        </span>
      </div>
      <div className="card-b">
        {!issues.length ? (
          <p className="muted" style={{ margin: 0 }}>
            Every player has a family on Overlap, everyone&apos;s linked up and coaches have their teams. ✓
          </p>
        ) : (
          <ul className="health-list">
            {issues.map((i) => (
              <li key={i.key} className={i.level}>
                <button type="button" className="health-h" aria-expanded={open === i.key} onClick={() => setOpen(open === i.key ? null : i.key)}>
                  <span className="health-dot" aria-hidden="true" />
                  <span>
                    <b>{i.title}</b>
                    <small>{i.why}</small>
                  </span>
                  <span className="chev" aria-hidden="true">
                    {open === i.key ? "▴" : "▾"}
                  </span>
                </button>
                {open === i.key && (
                  <div className="health-people">
                    {i.people.slice(0, 40).map((p, n) =>
                      p.memberId ? (
                        <button key={n} type="button" className="chip" onClick={() => show(p.memberId!)}>
                          {p.name}
                        </button>
                      ) : (
                        <span key={n} className="chip">
                          {p.name}
                        </span>
                      ),
                    )}
                    {i.people.length > 40 && <span className="muted">and {i.people.length - 40} more</span>}
                    {i.fix && (
                      <Link className="btn sm" href={i.fix.href}>
                        {i.fix.label}
                      </Link>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
