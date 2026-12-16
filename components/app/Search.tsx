"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useApp } from "./AppProvider";
import { ROLES } from "@/lib/constants";
import { todayIso } from "@/lib/format";

/* Search the club: players, people, sessions and matches, from anywhere (coaches and admins). Tap a result to
 * open it. "/" opens it on a computer. */
type Hit = { key: string; group: string; title: string; sub: string; go: () => void };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const fmtDay = (d: string) => new Date(d + "T12:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

export function SearchButton({ className = "bell", label }: { className?: string; label?: string }) {
  const { data } = useApp();
  const [open, setOpen] = useState(false);
  const staff = ["admin", "coach", "assistant"].includes(data.role);
  useEffect(() => {
    if (!staff) return;
    const k = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.key === "/" && !(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable))) {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [staff]);
  if (!staff) return null;
  return (
    <>
      <button type="button" className={className} aria-label="Search the club" onClick={() => setOpen(true)}>
        <svg className="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.6-3.6" />
        </svg>
        {label}
      </button>
      {open && <SearchSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function SearchSheet({ onClose }: { onClose: () => void }) {
  const { data, open } = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const tName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? "";
  const today = todayIso();

  const hits = useMemo<Hit[]>(() => {
    const words = norm(q.trim()).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const has = (...parts: (string | null | undefined)[]) => {
      const hay = norm(parts.filter(Boolean).join(" "));
      return words.every((w) => hay.includes(w));
    };
    const go = (fn: () => void) => () => {
      onClose();
      fn();
    };
    const players: Hit[] = data.players
      .filter((p) => has(p.full_name, p.shirt_number != null ? `#${p.shirt_number} ${p.shirt_number}` : "", p.position, ...p.team_ids.map(tName)))
      .slice(0, 6)
      .map((p) => ({ key: "p" + p.id, group: "Players", title: p.full_name, sub: [p.shirt_number != null ? `#${p.shirt_number}` : "", p.position, tName(p.team_id)].filter(Boolean).join(" · "), go: go(() => open({ kind: "player", id: p.id })) }));
    const people: Hit[] = data.members
      .filter((m) => has(m.full_name, ROLES[m.role], ...data.players.filter((p) => m.player_ids.includes(p.id)).map((p) => p.full_name)))
      .slice(0, 6)
      .map((m) => {
        const kids = data.players.filter((p) => m.player_ids.includes(p.id)).map((p) => p.full_name);
        return { key: "m" + m.id, group: "People", title: m.full_name, sub: [ROLES[m.role], kids.length ? `${m.role === "parent" ? "parent of " : ""}${kids.join(", ")}` : ""].filter(Boolean).join(" · "), go: go(() => router.push(`/club?q=${encodeURIComponent(m.full_name)}#members`)) };
      });
    // Upcoming first, then the most recent.
    const byNear = <T extends { date: string }>(a: T, b: T) => (a.date >= today) === (b.date >= today) ? (a.date >= today ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)) : a.date >= today ? -1 : 1;
    const sessions: Hit[] = data.sessions
      .filter((s) => has(s.title, s.location, s.focus, tName(s.team_id), "training session", fmtDay(s.date)))
      .sort(byNear)
      .slice(0, 5)
      .map((s) => ({ key: "s" + s.id, group: "Training", title: s.title || "Training", sub: [fmtDay(s.date), tName(s.team_id), s.location].filter(Boolean).join(" · "), go: go(() => open({ kind: "session", id: s.id })) }));
    const matches: Hit[] = data.matches
      .filter((m) => has(m.opponent, m.venue, m.competition, tName(m.team_id), "match game vs", fmtDay(m.date)))
      .sort(byNear)
      .slice(0, 5)
      .map((m) => ({ key: "g" + m.id, group: "Matches", title: `${tName(m.team_id)} vs ${m.opponent}`, sub: [fmtDay(m.date), m.status === "played" && m.our_score != null ? `${m.our_score}–${m.their_score}` : m.status !== "scheduled" ? m.status : "", m.venue].filter(Boolean).join(" · "), go: go(() => open({ kind: "match", id: m.id })) }));
    return [...players, ...people, ...sessions, ...matches];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data]);

  const groups = [...new Set(hits.map((h) => h.group))];
  // Drawn at the top of the page (like the app's other sheets), not inside the top bar or sidebar.
  const ui = (
    <div className="overlay modal-c search-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet search-sheet" role="dialog" aria-modal="true" aria-label="Search the club">
        <div className="search-top">
          <input
            ref={input}
            className="input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && hits[0]?.go()}
            placeholder="Search players, parents, sessions, matches…"
            aria-label="Search"
          />
          <button type="button" className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="search-results">
          {!q.trim() ? (
            <p className="muted">Try a name, a shirt number like #9, a team, an opponent or a day like &ldquo;Sat&rdquo;.</p>
          ) : !hits.length ? (
            <p className="muted">Nothing matches &ldquo;{q}&rdquo;.</p>
          ) : (
            groups.map((g) => (
              <section key={g}>
                <h3>{g}</h3>
                {hits
                  .filter((h) => h.group === g)
                  .map((h) => (
                    <button key={h.key} type="button" className="search-hit" onClick={h.go}>
                      <b>{h.title}</b>
                      {h.sub && <small>{h.sub}</small>}
                    </button>
                  ))}
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return createPortal(ui, document.querySelector(".look-root") ?? document.body);
}
