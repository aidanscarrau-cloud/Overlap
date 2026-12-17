"use client";

import { pingPush } from "@/lib/push-client";
import { ViewAsBanner } from "./ViewAs";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { todayIso } from "@/lib/format";
import { registerWorker } from "@/lib/push-client";
import { OfflineBanner } from "./OfflineBanner";
import { DEFAULT_BRAND, brandVars } from "@/lib/brand";
import { lastClubCookie } from "@/lib/last-club";
import type { ClubData, Drill, Match, MatchPlayer, MatchReply, Player, PlayerLoad, Reply, Session, Team } from "@/lib/types";
import { isStaffRole, permsFor, type Perm } from "@/lib/permissions";
import type { Evaluation, Goal, GoalUpdate } from "@/lib/idp";

export type Sheet =
  | { kind: "session"; id: string | null; date?: string; copyFrom?: string; tab?: "plan" | "attendance" | "notes" }
  | { kind: "player"; id: string | null }
  | { kind: "drill"; id: string }
  | { kind: "drill-edit"; id: string | null }
  | { kind: "team"; id: string | null }
  | { kind: "evaluation"; playerId: string; id: string | null }
  | { kind: "goal"; playerId: string; id: string | null }
  | { kind: "match"; id: string | null; date?: string }
  | { kind: "import-draw" }
  | { kind: "library-drill"; key: string }
  | { kind: "self-review"; id: string }
  | { kind: "self-review-request"; playerIds: string[] }
  | null;

type Ctx = {
  data: ClubData;
  team: Team | null;
  setTeam: (id: string) => void;
  isAdmin: boolean;
  /** Does this person's role have the switch on? */
  can: (perm: Perm) => boolean;
  /** Is this one of the teams they work with? */
  manages: (teamId?: string | null) => boolean;
  /** Switch on AND their own team: what the database requires to change team data. */
  canDo: (perm: Perm, teamId?: string | null) => boolean;
  drillMap: Map<string, Drill>;
  squad: (teamId?: string) => Player[];
  sessionsOf: (teamId?: string) => Session[];
  attendedSet: (sessionId: string) => Set<string>;
  /** Replies for a session, by player id. */
  repliesFor: (sessionId: string) => Map<string, Reply>;
  /** Players this person answers for (their own record, or their children). */
  myPlayers: Player[];
  /** Training load across all the player's teams, if this person may see it. */
  loadOf: (playerId: string) => PlayerLoad | undefined;
  /** Evaluations for a player, newest first. */
  evaluationsOf: (playerId: string) => Evaluation[];
  goalsOf: (playerId: string) => Goal[];
  updatesOf: (goalId: string) => GoalUpdate[];
  /** First name, or full name if two of this person's players share a first name. */
  kidName: (p: Player) => string;
  playerRate: (p: Player) => number | null;
  sheet: Sheet;
  open: (s: Sheet) => void;
  close: () => void;
  toast: (msg: string) => void;
  /** Delete with Undo: hides at once, deletes after 7 seconds unless undone. */
  later: (o: { message: string; hide: (d: ClubData) => ClubData; run: () => PromiseLike<{ error: unknown }> }) => void;
  supabase: ReturnType<typeof createClient>;
  /** Change what's on screen straight away; the next refresh replaces it with the saved data. */
  patch: (fn: (d: ClubData) => ClubData) => void;
  refresh: () => void;
  /** A team's matches, oldest first (current team if none given). */
  matchesOf: (teamId?: string) => Match[];
  /** Squad, line-up and stats rows for a match. */
  squadOf: (matchId: string) => MatchPlayer[];
  /** Availability replies for a match, by player id. */
  matchRepliesFor: (matchId: string) => Map<string, MatchReply>;
  /** Unread notifications in the inbox. */
  unread: number;
  /** Admins previewing the app as another role (null when not previewing). */
  viewAs: ViewAs | null;
  setViewAs: (v: ViewAs | null) => void;
  /** The signed-in person's real role, even while previewing. */
  realRole: ClubData["role"];
};

export type ViewAs = { role: "parent" | "player" | "coach" | "assistant"; playerId?: string; teamId?: string };

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
};

export function AppProvider({ data: serverData, initialTeam, children }: { data: ClubData; initialTeam: string | null; children: React.ReactNode }) {
  const router = useRouter();
  // Local copy so changes show instantly; replaced whenever fresh data arrives from the server.
  const [realData, setData] = useState(serverData);
  useEffect(() => setData(serverData), [serverData]);
  // Opening the app also sends anything waiting (held overnight, or a send that went missing). At most every
  // 10 minutes per person; the database's own 10-minute check (update 63) normally does this already.
  useEffect(() => {
    try {
      const last = Number(localStorage.getItem("overlap-flush") || 0);
      if (Date.now() - last < 10 * 60 * 1000) return;
      localStorage.setItem("overlap-flush", String(Date.now()));
    } catch {}
    pingPush();
  }, []);
  // "View as": a club admin can see the app as a parent, player or coach would. Only the screens change;
  // the admin's real account is still the one saving anything.
  const [viewAs, setViewAsState] = useState<ViewAs | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem("overlap-view-as") || "null") as ViewAs | null;
      if (v && serverData.role === "admin") setViewAsState(v);
    } catch {}
  }, [serverData.role]);
  const setViewAs = useCallback((v: ViewAs | null) => {
    setViewAsState(v);
    try {
      if (v) sessionStorage.setItem("overlap-view-as", JSON.stringify(v));
      else sessionStorage.removeItem("overlap-view-as");
    } catch {}
  }, []);
  const data = useMemo<ClubData>(() => {
    if (!viewAs || realData.role !== "admin") return realData;
    const player = viewAs.playerId ? realData.players.find((p) => p.id === viewAs.playerId) : undefined;
    const family = viewAs.role === "parent" || viewAs.role === "player";
    const teamIds = family ? (player?.team_ids ?? []) : viewAs.teamId ? [viewAs.teamId] : [];
    // A family preview shows what their own login would load: their teams and teammates only, the announced
    // squads with who starts hidden until the line-up is out (update 68), and none of the coaches' data.
    const inTeams = (ids: string[]) => ids.some((t) => teamIds.includes(t));
    const famMatches = new Map(realData.matches.filter((m) => teamIds.includes(m.team_id)).map((m) => [m.id, m]));
    const familyOnly = family
      ? {
          teams: realData.teams.filter((t) => teamIds.includes(t.id)),
          players: realData.players.filter((p) => inTeams(p.team_ids)),
          // Families can't load the club's member list: only their own family's accounts.
          members: realData.members.filter((m) => !!player && m.player_ids.includes(player.id)),
          matches: [...famMatches.values()],
          sessions: realData.sessions.filter((x) => teamIds.includes(x.team_id)),
          announcements: realData.announcements.filter((a) => !a.team_id || teamIds.includes(a.team_id)),
          matchPlayers: realData.matchPlayers
            .filter((r) => {
              const m = famMatches.get(r.match_id);
              return !!m && (m.squad_published || m.status === "played");
            })
            .map((r) => {
              const m = famMatches.get(r.match_id)!;
              const own = r.player_id === player?.id;
              const known = !!m.lineup_out || (own && m.status === "played");
              return {
                ...r,
                role: known ? r.role : ("bench" as const),
                slot: known ? r.slot : null,
                lineup_hidden: !known,
                minutes: own ? r.minutes : null,
                goals: own || m.status === "played" ? r.goals : 0,
                assists: own ? r.assists : 0,
                yellow: own ? r.yellow : 0,
                red: own ? r.red : 0,
              };
            }),
          lineups: [],
          fitnessDays: [],
          fitnessResults: [],
          fitnessBands: [],
          trials: [],
          trialDates: [],
          trialApplicants: [],
          trialAttendance: [],
          trialRatings: [],
          videoJobs: [],
        }
      : {};
    return {
      ...realData,
      ...familyOnly,
      role: viewAs.role,
      perms: permsFor(viewAs.role, realData.rolePerms),
      myTeamIds: teamIds,
      me: { ...realData.me, role: viewAs.role, player_ids: family && player ? [player.id] : [], team_ids: family ? [] : teamIds },
      // Only the chats this role would actually be in. An admin can read every chat, but a parent never sees
      // the coaches' chat or other teams' chats, and the admin's own direct and group chats aren't theirs.
      chats: realData.chats
        .filter((c) => (c.kind === "staff" ? !family : c.kind === "team" ? !!c.team_id && teamIds.includes(c.team_id) : false))
        .map((c) => ({ ...c, unread: 0, member: true })),
      // The admin's own notifications aren't what this person would see.
      notifications: [],
      // Their real name if they've joined, so greetings read right.
      myName:
        family && player
          ? viewAs.role === "player"
            ? player.full_name
            : (realData.members.find((m) => m.role === "parent" && m.player_ids.includes(player.id))?.full_name ?? "")
          : (realData.members.find((m) => m.role === viewAs.role && m.team_ids.includes(teamIds[0] ?? ""))?.full_name ?? ""),
    };
  }, [realData, viewAs]);
  // Remember this club's look on this device, for the sign-in page next time.
  useEffect(() => {
    const c = data.club;
    if (!c?.name) return;
    document.cookie = lastClubCookie({ name: c.name, logo: c.logo_url ?? null, primary: c.brand_primary ?? DEFAULT_BRAND.primary, accent: c.brand_accent ?? DEFAULT_BRAND.accent });
  }, [data.club]);
  // Remember this person's real role in this club, so the next page load can skip data a family never sees
  // (lib/data.ts). Only a speed hint: the database still decides what anyone can see.
  useEffect(() => {
    document.cookie = `overlap-role=${serverData.club.id}:${serverData.role}; path=/; max-age=31536000; samesite=lax`;
  }, [serverData.club.id, serverData.role]);
  const supabase = useMemo(() => createClient(), []);
  const [teamId, setTeamId] = useState<string | null>(initialTeam);
  const team = data.teams.find((t) => t.id === teamId) ?? data.teams.find((t) => data.myTeamIds.includes(t.id)) ?? data.teams[0] ?? null;

  const setTeam = useCallback((id: string) => {
    setTeamId(id);
    document.cookie = `overlap-team=${id}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const drillMap = useMemo(() => new Map(data.drills.map((d) => [d.id, d])), [data.drills]);
  const attendanceMap = useMemo(() => {
    const m = new Map<string, Set<string>>();
    data.attendance.forEach((a) => {
      if (!m.has(a.session_id)) m.set(a.session_id, new Set());
      m.get(a.session_id)!.add(a.player_id);
    });
    return m;
  }, [data.attendance]);

  const replyMap = useMemo(() => {
    const m = new Map<string, Map<string, Reply>>();
    data.replies.forEach((r) => {
      if (!m.has(r.session_id)) m.set(r.session_id, new Map());
      m.get(r.session_id)!.set(r.player_id, r);
    });
    return m;
  }, [data.replies]);
  const myPlayers = useMemo(() => data.players.filter((p) => data.me?.player_ids.includes(p.id)), [data.players, data.me]);

  const squadMap = useMemo(() => {
    const m = new Map<string, MatchPlayer[]>();
    data.matchPlayers.forEach((r) => m.set(r.match_id, [...(m.get(r.match_id) ?? []), r]));
    return m;
  }, [data.matchPlayers]);
  const matchReplyMap = useMemo(() => {
    const m = new Map<string, Map<string, MatchReply>>();
    data.matchReplies.forEach((r) => {
      if (!m.has(r.match_id)) m.set(r.match_id, new Map());
      m.get(r.match_id)!.set(r.player_id, r);
    });
    return m;
  }, [data.matchReplies]);

  const loadMap = useMemo(() => new Map(data.loads.map((l) => [l.player_id, l])), [data.loads]);

  const squad = useCallback(
    (tid?: string) =>
      data.players.filter((p) => p.team_ids.includes((tid ?? team?.id) as string)).sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999)),
    [data.players, team],
  );
  const sessionsOf = useCallback(
    (tid?: string) =>
      data.sessions.filter((s) => s.team_id === (tid ?? team?.id)).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time)),
    [data.sessions, team],
  );
  const attendedSet = useCallback((sid: string) => attendanceMap.get(sid) ?? new Set<string>(), [attendanceMap]);
  const playerRate = useCallback(
    (p: Player) => {
      const past = data.sessions.filter((s) => p.team_ids.includes(s.team_id) && s.date < todayIso());
      if (!past.length) return null;
      return Math.round((100 * past.filter((s) => attendanceMap.get(s.id)?.has(p.id)).length) / past.length);
    },
    [data.sessions, attendanceMap],
  );

  const [sheet, setSheet] = useState<Sheet>(null);
  const [toastMsg, setToastMsg] = useState("");
  const [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastAction(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastMsg(""), 2400);
  }, []);

  /* Deleting with a way back: the item disappears at once and a toast offers Undo; the real delete runs after
   * 7 seconds. So Undo truly brings it back, and nobody is told about a cancellation that was undone. A second
   * delete, or leaving the page, sends the waiting one straight away. */
  const pendingDelete = useRef<{ run: () => PromiseLike<{ error: unknown }>; timer: ReturnType<typeof setTimeout> } | null>(null);
  const commitPending = useCallback(async () => {
    const p = pendingDelete.current;
    if (!p) return;
    pendingDelete.current = null;
    clearTimeout(p.timer);
    const { error } = await p.run();
    if (error) {
      setToastMsg(`That didn't work: ${error instanceof Error ? error.message : (error as { message?: string })?.message ?? "please try again"}`);
      setToastAction(null);
      router.refresh();
    } else router.refresh();
    pingPush();
  }, [router]);
  useEffect(() => {
    const flush = () => void commitPending();
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [commitPending]);

  /* Always up to date: fresh data when someone comes back to the app (after 30 seconds away) and every 2 minutes
   * while it's on screen, so coaches see replies arrive without pulling to refresh. Never while they're typing,
   * have a form open, or could still press Undo. */
  const sheetOpen = useRef(false);
  sheetOpen.current = sheet !== null;
  useEffect(() => {
    let last = Date.now();
    const busy = () => {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      return typing || sheetOpen.current || !!pendingDelete.current || !!document.querySelector(".overlay");
    };
    const fresh = (minGap: number) => {
      if (document.visibilityState !== "visible" || !navigator.onLine || busy() || Date.now() - last < minGap) return;
      last = Date.now();
      router.refresh();
    };
    const onShow = () => fresh(30_000);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    const t = setInterval(() => fresh(110_000), 120_000);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
      clearInterval(t);
    };
  }, [router]);
  const later = useCallback(
    (o: { message: string; hide: (d: ClubData) => ClubData; run: () => PromiseLike<{ error: unknown }> }) => {
      void commitPending();
      let before: ClubData | null = null;
      setData((d) => {
        before = d;
        return o.hide(d);
      });
      const t = setTimeout(() => void commitPending(), 7000);
      pendingDelete.current = { run: o.run, timer: t };
      setToastMsg(o.message);
      setToastAction({
        label: "Undo",
        run: () => {
          if (pendingDelete.current?.timer === t) {
            clearTimeout(t);
            pendingDelete.current = null;
            if (before) setData(before);
          }
          setToastMsg("");
          setToastAction(null);
        },
      });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setToastMsg("");
        setToastAction(null);
      }, 7000);
    },
    [commitPending],
  );

  // The background worker is what shows notifications on this device.
  useEffect(() => {
    registerWorker();
  }, []);

  useEffect(() => {
    document.body.style.overflow = sheet ? "hidden" : "";
  }, [sheet]);

  const value: Ctx = {
    viewAs: realData.role === "admin" ? viewAs : null,
    setViewAs,
    realRole: realData.role,
    data,
    team,
    setTeam,
    isAdmin: data.role === "admin",
    can: (perm) => data.perms[perm],
    manages: (tid) => !!tid && data.myTeamIds.includes(tid),
    canDo: (perm, tid) => data.perms[perm] && !!tid && data.myTeamIds.includes(tid),
    drillMap,
    squad,
    sessionsOf,
    attendedSet,
    repliesFor: (sid) => replyMap.get(sid) ?? new Map(),
    myPlayers,
    loadOf: (id) => loadMap.get(id),
    evaluationsOf: (pid) => data.evaluations.filter((e) => e.player_id === pid),
    goalsOf: (pid) => data.goals.filter((g) => g.player_id === pid),
    updatesOf: (gid) => data.goalUpdates.filter((u) => u.goal_id === gid),
    kidName: (p) => {
      const f = p.full_name.split(" ")[0];
      return myPlayers.filter((x) => x.full_name.split(" ")[0] === f).length > 1 ? p.full_name : f;
    },
    playerRate,
    sheet,
    open: setSheet,
    close: () => setSheet(null),
    toast,
    later,
    supabase,
    patch: (fn) => setData((d) => fn(d)),
    refresh: () => router.refresh(),
    unread: data.notifications.filter((n) => !n.read_at).length,
    matchesOf: (tid) => data.matches.filter((m) => m.team_id === (tid ?? team?.id)).sort((a, b) => (a.date + a.kickoff).localeCompare(b.date + b.kickoff)),
    squadOf: (mid) => squadMap.get(mid) ?? [],
    matchRepliesFor: (mid) => matchReplyMap.get(mid) ?? new Map(),
  };

  return (
    <AppCtx.Provider value={value}>
      {/* Coaches and admins get the dense "pro" look; players and parents the "calm" one. */}
      <div className="look-root" data-look="club" data-app="" data-role={isStaffRole(data.role) ? "staff" : "family"} style={(data.club.plan === "lite" ? brandVars(null, null) : brandVars(data.club.brand_primary, data.club.brand_accent)) as React.CSSProperties}>
        <ViewAsBanner />
        <OfflineBanner />
      {children}
      {toastMsg && (
        <div className={`toast${toastAction ? " has-action" : ""}`} role="status">
          {toastMsg}
          {toastAction && (
            <button type="button" className="toast-action" onClick={toastAction.run}>
              {toastAction.label}
            </button>
          )}
        </div>
      )}
      </div>
    </AppCtx.Provider>
  );
}
