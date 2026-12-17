import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signAvatars } from "@/lib/avatar";
import { permsFor, type RolePerm } from "@/lib/permissions";
import type { Evaluation, Goal, GoalUpdate } from "@/lib/idp";
import type { AppNotification, ChatSummary, SelfReview, Match, MatchPlayer, MatchReply, NotificationPrefs, Announcement, Attendance, Club, ClubData, Drill, Member, Player, PlayerLoad, Reply, Role, Session, Team, TeamLineup, FitnessDay, FitnessResult, FitnessBand, Injury, Trial, TrialDate, TrialApplicant, TrialAttendance, TrialRating, MatchReview, MatchReport, VideoJob, Moment, Away } from "@/lib/types";

type MemRow = { id: string; club_id: string; user_id: string; role: Role; clubs: Club | Club[] | null };
type MemberRow = { id: string; user_id: string; role: Role; profiles: { full_name: string } | { full_name: string }[] | null };
type DB = Awaited<ReturnType<typeof createClient>>;
/** Sessions, with their series id once update 0015 is in (works without it too). */
async function loadSessions(supabase: DB, clubId: string) {
  const cols = "id,club_id,team_id,date,start_time,location,title,focus,plan";
  const res = await supabase.from("sessions").select(cols + ",series_id").eq("club_id", clubId).order("date").order("start_time");
  if (!res.error || !/series_id/.test(res.error.message)) return res;
  return supabase.from("sessions").select(cols).eq("club_id", clubId).order("date").order("start_time");
}

/** Players, with birth year once update 0019 is in. */
async function loadPlayers(supabase: DB, clubId: string) {
  const cols = "id,club_id,team_id,full_name,shirt_number,position,status";
  const res = await supabase.from("players").select(cols + ",birth_year").eq("club_id", clubId).order("shirt_number");
  if (!res.error || !/birth_year/.test(res.error.message)) return res;
  return supabase.from("players").select(cols).eq("club_id", clubId).order("shirt_number");
}

/** What this person can do in chat: from update 0020, or the older yes/no check before it. */
async function loadChatAccess(supabase: DB, clubId: string): Promise<{ access: "none" | "read" | "write"; minAge: number }> {
  const res = await supabase.rpc("chat_access", { p_club: clubId });
  const row = (res.data as { access: "none" | "read" | "write"; min_age: number }[] | null)?.[0];
  if (!res.error && row) return { access: row.access, minAge: row.min_age };
  const old = await supabase.rpc("chat_allowed", { p_club: clubId });
  return { access: !old.error && old.data === true ? "write" : "none", minAge: 14 };
}

const DEFAULT_PREFS: NotificationPrefs = { sessions: true, announcements: true, reminders: true, development: true, messages: true, email: "always" };
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

/** Everything the signed-in person may see in their current club. The database's rules decide what that is. */
export async function getClubData(): Promise<ClubData> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const claims = auth?.claims;
  if (!claims?.sub) redirect("/login");
  const user = { id: claims.sub as string, email: (claims.email as string | undefined) ?? "" };

  const jar = await cookies();
  const wanted = jar.get("overlap-club")?.value;

  const memsQuery = supabase
    .from("memberships")
    .select("id,club_id,user_id,role,clubs(id,name,logo_url)")
    .eq("user_id", user.id)
    .order("created_at");

  // Everything for one club, fetched in parallel. Row level security limits what comes back.
  // "lean": for parents and players, skip what families never see whatever the club's settings (line-ups,
  // fitness, trials, video analysis). The database would send those back empty anyway; skipping them saves
  // about 15 requests on every page.
  const loadClub = (clubId: string, lean = false) => {
    const staffOnly = <T,>(q: T): T => (lean ? (Promise.resolve({ data: [], error: null }) as unknown as T) : q);
    return Promise.all([
      supabase.from("teams").select("id,club_id,name,age_group,coach_name,logo_url").eq("club_id", clubId).order("created_at"),
      loadPlayers(supabase, clubId),
      supabase.from("drills").select("id,club_id,name,category,minutes,player_count,area,description,points,diagram").eq("club_id", clubId).order("created_at"),
      loadSessions(supabase, clubId),
      supabase.from("attendance").select("session_id,player_id").eq("club_id", clubId),
      supabase.from("memberships").select("id,user_id,role,profiles(full_name)").eq("club_id", clubId).order("created_at"),
      supabase.from("member_teams").select("membership_id,team_id").eq("club_id", clubId),
      supabase.from("member_players").select("membership_id,player_id").eq("club_id", clubId),
      supabase.from("player_teams").select("player_id,team_id").eq("club_id", clubId),
      supabase.from("role_permissions").select("role,perm,allowed").eq("club_id", clubId),
      supabase.rpc("get_player_notes", { c: clubId }),
      supabase.rpc("get_session_notes", { c: clubId }),
      supabase.from("announcements").select("id,team_id,title,body,pinned,author_id,author_name,created_at").eq("club_id", clubId).order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(100),
      supabase.from("session_replies").select("session_id,player_id,going,note,updated_at").eq("club_id", clubId),
      supabase.rpc("get_player_loads", { c: clubId }),
      supabase.from("player_evaluations").select("id,player_id,evaluated_on,ratings,comments,strengths,improvements,summary,shared,author_name,created_at").eq("club_id", clubId).order("evaluated_on", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("player_goals").select("id,player_id,area,title,detail,target_date,status,progress,achieved_on,author_name,created_at,updated_at").eq("club_id", clubId).order("created_at"),
      supabase.from("goal_updates").select("id,goal_id,note,progress,by_staff,author_id,author_name,created_at").eq("club_id", clubId).order("created_at"),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      supabase.from("notifications").select("id,club_id,kind,title,body,url,created_at,read_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(40),
      supabase.from("notification_prefs").select("sessions,announcements,reminders,development,messages,email").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("matches")
        .select("id,club_id,team_id,date,kickoff,meet_time,opponent,home_away,venue,competition,round,format,length_mins,status,our_score,their_score,formation,squad_published,report,external_ref,updated_at")
        .eq("club_id", clubId)
        .order("date")
        .order("kickoff"),
      supabase.from("match_players").select("match_id,player_id,role,slot,minutes,goals,assists,yellow,red").eq("club_id", clubId),
      supabase.from("match_replies").select("match_id,player_id,going,note,updated_at").eq("club_id", clubId),
      supabase
        .from("self_reviews")
        .select("id,player_id,author_id,author_name,message,due_date,created_at,ratings,going_well,improve,goal_idea,submitted_at,submitted_by_name,coach_reply,replied_at")
        .eq("club_id", clubId)
        .order("created_at", { ascending: false }),
      loadChatAccess(supabase, clubId),
      supabase.rpc("chat_overview", { p_club: clubId }),
      supabase.from("clubs").select("brand_primary,brand_accent").eq("id", clubId).maybeSingle(),
      staffOnly(supabase.from("team_lineups").select("team_id,format,formation,slots").eq("club_id", clubId)),
      staffOnly(supabase.from("fitness_test_days").select("id,team_id,date,title,tests,notes").eq("club_id", clubId).order("date")),
      staffOnly(supabase.from("fitness_results").select("id,team_id,test_day_id,player_id,test_key,attempt,value,tested_on").eq("club_id", clubId).order("tested_on")),
      staffOnly(supabase.from("fitness_bands").select("test_key,age_group,typical_low,typical_high").eq("club_id", clubId)),
      supabase.from("player_injuries").select("*").eq("club_id", clubId).order("occurred_on", { ascending: false }),
      staffOnly(supabase.from("trials").select("*").eq("club_id", clubId).order("created_at", { ascending: false })),
      staffOnly(supabase.from("trial_dates").select("id,trial_id,date,start_time,end_time,location").eq("club_id", clubId).order("date")),
      staffOnly(supabase.from("trial_applicants").select("*").eq("club_id", clubId).order("full_name")),
      staffOnly(supabase.from("trial_attendance").select("applicant_id,date_id").eq("club_id", clubId)),
      staffOnly(supabase.from("trial_ratings").select("id,applicant_id,date_id,rated_by,rated_by_name,rating,notes,updated_at").eq("club_id", clubId)),
      supabase.from("clubs").select("plan").eq("id", clubId).maybeSingle(),
      // Profile pictures of everyone this person can see (only after update 32).
      supabase.from("profiles").select("id,avatar_url").not("avatar_url", "is", null),
      // Match reviews and player reports (only after update 33).
      supabase.from("match_reviews").select("*").eq("club_id", clubId),
      supabase.from("match_reports").select("*").eq("club_id", clubId),
      staffOnly(supabase.from("teams").select("id,match_ai").eq("club_id", clubId)),
      staffOnly(supabase.from("match_videos").select("match_id,url").eq("club_id", clubId)),
      // Automatic stats from match video (only after update 34).
      staffOnly(supabase.from("match_video_jobs").select("id,match_id,status,progress,message,file_name,file_size,our_team,results,created_at,updated_at").eq("club_id", clubId).order("created_at", { ascending: false })),
      // Goal scorers for families, who can't see the whole squad (only after update 35).
      supabase.rpc("match_scorers"),
      staffOnly(supabase.from("match_video_jobs").select("id,numbers").eq("club_id", clubId)),
      staffOnly(supabase.from("teams").select("id,video_ai").eq("club_id", clubId)),
      staffOnly(supabase.from("teams").select("id,training_opt_in").eq("club_id", clubId)),
      supabase.from("clubs").select("owner_id").eq("id", clubId).maybeSingle(),
      supabase.from("clubs").select("ground_name,ground_lat,ground_lon").eq("id", clubId).maybeSingle(),
      supabase.from("moments").select("id,player_id,kind,match_id,goal_id,headline,detail,created_at").eq("club_id", clubId).order("created_at", { ascending: false }).limit(60),
      supabase.from("matches").select("id,potm_player_id").eq("club_id", clubId).not("potm_player_id", "is", null),
      supabase.from("matches").select("id,live_state").eq("club_id", clubId).not("live_state", "is", null),
      supabase.from("teams").select("id,style").eq("club_id", clubId),
      supabase.from("player_away").select("id,player_id,from_date,to_date,note").eq("club_id", clubId).gte("to_date", new Date(Date.now() - 864e5).toISOString().slice(0, 10)).order("from_date"),
      // Line-up release (update 68): when each line-up goes out, each team's switch, and the announced squads
      // for players and parents (names for the whole squad; who starts only once it's out).
      supabase.from("matches").select("id,lineup_release_at,lineup_sent_at,lineup_out_at,lineup_is_out").eq("club_id", clubId),
      supabase.from("teams").select("id,lineup_reveal,adult").eq("club_id", clubId),
      lean ? supabase.rpc("match_squads", { p_club: clubId }) : Promise.resolve({ data: [], error: { message: "staff" } }),
    ]);
  };

  // If we already know which club to show, load it at the same time as the memberships.
  const hint = jar.get("overlap-role")?.value ?? "";
  const leanHint = !!wanted && (hint === `${wanted}:parent` || hint === `${wanted}:player`);
  const [memsRes, guessed] = await Promise.all([memsQuery, wanted ? loadClub(wanted, leanHint) : Promise.resolve(null)]);
  if (memsRes.error) throw memsRes.error;
  const mems = (memsRes.data ?? []) as unknown as MemRow[];
  if (!mems.length) redirect("/onboarding");
  const mine = mems.find((m) => m.club_id === wanted) ?? mems[0];
  const clubId = mine.club_id;

  const [teams, players, drills, sessions, attendance, members, memberTeams, memberPlayers, playerTeams, rolePerms, playerNotes, sessionNotes, announcements, replies, loads, evaluations, goals, goalUpdates, profile, inbox, prefs, matches, matchPlayers, matchReplies, selfReviews, chatAllowed, chats, brand, lineups, fitnessDays, fitnessResults, fitnessBands, injuries, trials, trialDates, trialApplicants, trialAttendance, trialRatings, planRow, avatarRows, reviewRows, reportRows, aiRow, videoRows, videoJobs, scorerRows, numberRows, videoAiRows, trainingRows, ownerRow, groundRow, momentRows, potmRows, liveRows, styleRows, awayRows, lineupRows, revealRows, squadRows] =
    // Use the early load unless it was for another club, or skipped staff data for someone who is now staff.
    guessed && mine.club_id === wanted && !(leanHint && mine.role !== "parent" && mine.role !== "player")
      ? guessed
      : await loadClub(clubId, mine.role === "parent" || mine.role === "player");
  for (const r of [teams, players, drills, sessions, attendance, members, memberTeams, memberPlayers, playerTeams, rolePerms, playerNotes, sessionNotes, announcements, replies, loads, evaluations, goals, goalUpdates]) if (r.error) throw r.error;

  const teamsByMember = new Map<string, string[]>();
  ((memberTeams.data ?? []) as { membership_id: string; team_id: string }[]).forEach((r) => {
    teamsByMember.set(r.membership_id, [...(teamsByMember.get(r.membership_id) ?? []), r.team_id]);
  });
  const playersByMember = new Map<string, string[]>();
  ((memberPlayers.data ?? []) as { membership_id: string; player_id: string }[]).forEach((r) => {
    playersByMember.set(r.membership_id, [...(playersByMember.get(r.membership_id) ?? []), r.player_id]);
  });
  const memberList: Member[] = ((members.data ?? []) as unknown as MemberRow[]).map((m) => ({
    id: m.id,
    user_id: m.user_id,
    role: m.role,
    team_ids: teamsByMember.get(m.id) ?? [],
    player_ids: playersByMember.get(m.id) ?? [],
    full_name: one(m.profiles)?.full_name || "Unnamed member",
  }));

  const notes = new Map(((playerNotes.data ?? []) as { player_id: string; status_note: string }[]).map((n) => [n.player_id, n.status_note]));
  const sNotes = new Map(((sessionNotes.data ?? []) as { session_id: string; notes: string }[]).map((n) => [n.session_id, n.notes]));
  const extraTeams = new Map<string, string[]>();
  ((playerTeams.data ?? []) as { player_id: string; team_id: string }[]).forEach((r) => {
    extraTeams.set(r.player_id, [...(extraTeams.get(r.player_id) ?? []), r.team_id]);
  });
  const playerList: Player[] = ((players.data ?? []) as Omit<Player, "status_note" | "team_ids">[]).map((p) => ({
    ...p,
    team_ids: [p.team_id, ...(extraTeams.get(p.id) ?? []).filter((t) => t !== p.team_id)],
    status_note: notes.get(p.id) ?? "",
  }));
  const teamList = (teams.data ?? []) as Team[];
  const rp = (rolePerms.data ?? []) as RolePerm[];

  const me = memberList.find((m) => m.user_id === user.id) ?? {
    id: mine.id,
    user_id: user.id,
    role: mine.role,
    team_ids: teamsByMember.get(mine.id) ?? [],
    player_ids: playersByMember.get(mine.id) ?? [],
    full_name: profile.data?.full_name || "You",
  };
  const linkedTeams = playerList.filter((p) => me.player_ids.includes(p.id)).flatMap((p) => p.team_ids);
  const myTeamIds = mine.role === "admin" ? teamList.map((t) => t.id) : [...new Set([...me.team_ids, ...linkedTeams])];

  // Profile pictures are private (update 46): swap each stored address for a signed link.
  const avatarList = avatarRows.error ? [] : ((avatarRows.data ?? []) as { id: string; avatar_url: string }[]);
  const signedAvatars = await signAvatars(supabase, avatarList.map((r) => r.avatar_url));
  const avatarMap = Object.fromEntries(avatarList.filter((r) => signedAvatars[r.avatar_url]).map((r) => [r.id, signedAvatars[r.avatar_url]]));

  return {
    userId: user.id,
    myName: profile.data?.full_name || user.email || "You",
    myEmail: user.email,
    club: {
      ...(one(mine.clubs) ?? { id: clubId, name: "Your club", logo_url: null }),
      // Before update 0023 there are no club colours yet; the defaults are used.
      ...(brand.error || !brand.data ? {} : (brand.data as { brand_primary: string; brand_accent: string })),
      // Before update 31 there's no plan column: everything stays on, as before.
      plan: planRow.error || !planRow.data ? "pro" : ((planRow.data as { plan: "lite" | "pro" }).plan ?? "pro"),
      // Before update 48 there's no owner.
      owner_id: ownerRow.error || !ownerRow.data ? null : ((ownerRow.data as { owner_id: string | null }).owner_id ?? null),
      // Before update 53 there's no home ground (no weather).
      ...(groundRow.error || !groundRow.data ? {} : (groundRow.data as { ground_name: string | null; ground_lat: number | null; ground_lon: number | null })),
    },
    clubs: mems.map((m) => one(m.clubs)).filter(Boolean) as Club[],
    role: mine.role,
    me,
    perms: permsFor(mine.role, rp),
    rolePerms: rp,
    myTeamIds,
    teams: (() => {
      const on = new Set(aiRow.error ? [] : ((aiRow.data ?? []) as { id: string; match_ai: boolean }[]).filter((t) => t.match_ai).map((t) => t.id));
      const vid = new Set(videoAiRows.error ? [] : ((videoAiRows.data ?? []) as { id: string; video_ai: boolean }[]).filter((t) => t.video_ai).map((t) => t.id));
      const train = new Set(trainingRows.error ? [] : ((trainingRows.data ?? []) as { id: string; training_opt_in: boolean }[]).filter((t) => t.training_opt_in).map((t) => t.id));
      // Each team's style (update 66); unset follows the age group.
      const styles = new Map(styleRows.error ? [] : ((styleRows.data ?? []) as { id: string; style: "junior" | "pro" | null }[]).map((r) => [r.id, r.style]));
      // Line-up switch and adult teams (update 68).
      const more = new Map(revealRows.error ? [] : ((revealRows.data ?? []) as { id: string; lineup_reveal: boolean | null; adult: boolean | null }[]).map((r) => [r.id, r]));
      return teamList.map((t) => ({ ...t, match_ai: on.has(t.id), video_ai: vid.has(t.id), training_opt_in: train.has(t.id), style: styles.get(t.id) ?? null, lineup_reveal: more.get(t.id)?.lineup_reveal ?? null, adult: more.get(t.id)?.adult ?? null }));
    })(),
    players: playerList,
    drills: (drills.data ?? []) as Drill[],
    sessions: ((sessions.data ?? []) as Omit<Session, "notes">[]).map((s) => ({ ...s, series_id: s.series_id ?? null, notes: sNotes.get(s.id) ?? "", plan: Array.isArray(s.plan) ? s.plan : [] })),
    attendance: (attendance.data ?? []) as Attendance[],
    announcements: (announcements.data ?? []) as Announcement[],
    replies: (replies.data ?? []) as Reply[],
    loads: (loads.data ?? []) as PlayerLoad[],
    evaluations: (evaluations.data ?? []) as Evaluation[],
    goals: (goals.data ?? []) as Goal[],
    goalUpdates: (goalUpdates.data ?? []) as GoalUpdate[],
    members: memberList,
    // If the notifications tables aren't there yet, the rest of the app still works.
    notifications: inbox.error ? [] : ((inbox.data ?? []) as AppNotification[]),
    notificationPrefs: (prefs.data as NotificationPrefs | null) ?? DEFAULT_PREFS,
    // Before update 0017 these tables don't exist; the rest of the app keeps working.
    matches: (() => {
      const videos = new Map(videoRows.error ? [] : ((videoRows.data ?? []) as { match_id: string; url: string }[]).map((r) => [r.match_id, r.url]));
      // Player of the match arrives with update 54.
      const potm = new Map(potmRows.error ? [] : ((potmRows.data ?? []) as { id: string; potm_player_id: string }[]).map((r) => [r.id, r.potm_player_id]));
      // Matches being played right now (update 59).
      const live = new Map(liveRows.error ? [] : ((liveRows.data ?? []) as { id: string; live_state: "live" | "ht" }[]).map((r) => [r.id, r.live_state]));
      type LineupRow = { id: string; lineup_release_at: string | null; lineup_sent_at: string | null; lineup_out_at: string | null; lineup_is_out: boolean };
      const lu = new Map(lineupRows.error ? [] : ((lineupRows.data ?? []) as LineupRow[]).map((r) => [r.id, r]));
      return (matches.error ? [] : ((matches.data ?? []) as Match[])).map((m) => {
        const l = lu.get(m.id);
        return {
          ...m,
          video_url: videos.get(m.id) ?? null,
          potm_player_id: potm.get(m.id) ?? null,
          live_state: live.get(m.id) ?? null,
          // Left out before update 68, so the app can tell "not released" from "not there yet".
          ...(l ? { lineup_release_at: l.lineup_release_at, lineup_sent_at: l.lineup_sent_at, lineup_out_at: l.lineup_out_at, lineup_out: l.lineup_is_out } : {}),
        };
      });
    })(),
    // Players and parents get the whole announced squad (update 68); before it, only their own child's rows.
    matchPlayers: !squadRows.error
      ? ((squadRows.data ?? []) as (Omit<MatchPlayer, "role"> & { role: "start" | "bench" | null; full_name: string; shirt_number: number | null })[]).map((r) => ({ ...r, role: r.role ?? "bench", lineup_hidden: r.role === null }))
      : matchPlayers.error
        ? []
        : ((matchPlayers.data ?? []) as MatchPlayer[]),
    matchReplies: matchReplies.error ? [] : ((matchReplies.data ?? []) as MatchReply[]),
    selfReviews: selfReviews.error ? [] : ((selfReviews.data ?? []) as SelfReview[]),
    chatAllowed: chatAllowed.access !== "none",
    chatCanSend: chatAllowed.access === "write",
    chatMinAge: chatAllowed.minAge,
    chats: chats.error ? [] : ((chats.data ?? []) as ChatSummary[]),
    lineups: lineups.error ? [] : ((lineups.data ?? []) as TeamLineup[]),
    fitnessDays: fitnessDays.error ? [] : ((fitnessDays.data ?? []) as FitnessDay[]),
    fitnessResults: fitnessResults.error ? [] : ((fitnessResults.data ?? []) as FitnessResult[]).map((r) => ({ ...r, value: Number(r.value) })),
    fitnessBands: fitnessBands.error ? [] : ((fitnessBands.data ?? []) as FitnessBand[]),
    injuries: injuries.error ? [] : ((injuries.data ?? []) as Injury[]),
    avatars: avatarMap,
    trials: trials.error ? [] : ((trials.data ?? []) as Trial[]),
    trialDates: trialDates.error ? [] : ((trialDates.data ?? []) as TrialDate[]),
    trialApplicants: trialApplicants.error ? [] : ((trialApplicants.data ?? []) as TrialApplicant[]),
    trialAttendance: trialAttendance.error ? [] : ((trialAttendance.data ?? []) as TrialAttendance[]),
    scorers: scorerRows.error ? [] : ((scorerRows.data ?? []) as { match_id: string; full_name: string; goals: number }[]),
    videoJobs: (() => {
      const nums = new Map(numberRows.error ? [] : ((numberRows.data ?? []) as { id: string; numbers: Record<string, string> }[]).map((r) => [r.id, r.numbers]));
      return (videoJobs.error ? [] : ((videoJobs.data ?? []) as VideoJob[])).map((j) => ({ ...j, numbers: nums.get(j.id) ?? {} }));
    })(),
    matchReviews: reviewRows.error ? [] : ((reviewRows.data ?? []) as MatchReview[]),
    matchReports: reportRows.error ? [] : ((reportRows.data ?? []) as MatchReport[]),
    trialRatings: trialRatings.error ? [] : ((trialRatings.data ?? []) as TrialRating[]),
    // Moments of pride (update 54): only the player's family and their coaches get any back.
    moments: momentRows.error ? [] : ((momentRows.data ?? []) as Moment[]),
    // Away dates (update 58).
    away: awayRows.error ? [] : ((awayRows.data ?? []) as Away[]),
  };
}
