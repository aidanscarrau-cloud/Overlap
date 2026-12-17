"use client";

import { adultTeam } from "@/lib/style";
import { ViewAsPicker } from "../ViewAs";
import { Avatar } from "../Avatar";
import { removeAvatarFile, uploadAvatar } from "@/lib/avatar";
import { TwoStep } from "../TwoStep";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HealthCheck } from "../club/HealthCheck";
import { QuietHours } from "../club/QuietHours";
import { sameName } from "@/lib/names";
import { useApp } from "../AppProvider";
import { Upgrade, usePro } from "../Pro";
import { ConfirmButton } from "../sheets/SheetFrame";
import { Crest, Icon } from "@/components/ui";
import { LogoPicker } from "../LogoPicker";
import { SampleDataCard } from "../SampleDataCard";
import { removeLogoFile, uploadLogo } from "@/lib/logo";
import { ROLES, ROLES_PLURAL, ROLE_HELP } from "@/lib/constants";
import { BRAND_PRESETS, DEFAULT_BRAND, brandVars } from "@/lib/brand";
import {errMsg} from "@/lib/format";
import type { Invite, Member, Role } from "@/lib/types";
import {
  CONFIGURABLE_ROLES,
  PERMS,
  defaultPerm,
  type Perm,
} from "@/lib/permissions";

/* Club & members is grouped into tabs, most-used first, instead of one long page. The tab is in the address
 * (#members, #invites, ...) so links and the back button work, and it's remembered for next time. */
type ClubTab = "members" | "invites" | "teams" | "settings" | "permissions" | "account";
const TAB_LABEL: Record<ClubTab, string> = { members: "Members", invites: "Invites", teams: "Teams", settings: "Club settings", permissions: "Permissions", account: "My account" };

export function ClubPage() {
  const { data, isAdmin, can } = useApp();
  const family = data.role === "player" || data.role === "parent";
  const tabs: ClubTab[] = family
    ? ["account"]
    : ([
        ...((isAdmin || can("members.view")) ? ["members"] : []),
        ...((isAdmin || can("invites.create")) ? ["invites"] : []),
        ...(isAdmin ? ["teams", "settings", "permissions"] : []),
        "account",
      ] as ClubTab[]);
  const [picked, setTab] = useState<ClubTab>(tabs[0]);
  // A tab this role doesn't have (e.g. right after an admin starts a preview) falls back to the first one.
  const tab = tabs.includes(picked) ? picked : tabs[0];
  useEffect(() => {
    const fromHash = window.location.hash.slice(1) as ClubTab;
    let saved: ClubTab | null = null;
    try {
      saved = localStorage.getItem("overlap-club-tab") as ClubTab | null;
    } catch {}
    const pick = tabs.includes(fromHash) ? fromHash : saved && tabs.includes(saved) ? saved : null;
    if (pick) setTab(pick);
    const onHash = () => {
      const h = window.location.hash.slice(1) as ClubTab;
      if (tabs.includes(h)) setTab(h);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.join(",")]);
  const choose = (t: ClubTab) => {
    setTab(t);
    try {
      localStorage.setItem("overlap-club-tab", t);
    } catch {}
    window.history.replaceState(null, "", `#${t}`);
  };
  return (
    <>
      <div className="phead">
        <div>
          <div className="eyebrow">
            {ROLES[data.role]} · {data.club.name}
          </div>
          <h1>{family ? "Your account" : "Club & members"}</h1>
        </div>
      </div>
      {tabs.length > 1 && (
        <div className="subtabs club-tabs" role="tablist" aria-label="Club sections">
          {tabs.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => choose(t)}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: "grid", gap: 16 }}>
        {tab === "members" && (
          <>
            {isAdmin && <HealthCheck />}
            <MembersCard />
            {isAdmin && <ViewAsCard />}
          </>
        )}
        {tab === "invites" && <InvitesCard />}
        {tab === "teams" && <TeamsCard />}
        {tab === "settings" && (
          <>
            <ClubSettings />
            <GroundCard />
            <QuietHours />
            <OwnerCard />
            <SampleDataCard />
            <DataCard />
          </>
        )}
        {tab === "permissions" && <RolesCard />}
        {tab === "account" && <AccountCard />}
      </div>
    </>
  );
}

/** Admins can check what parents, players and coaches see. */
function ViewAsCard() {
  const [open, setOpen] = useState(false);
  return (
    <section className="card">
      <div className="card-h">
        <h2>See the app as someone else</h2>
      </div>
      <div className="card-b va-entry" style={{ flexWrap: "wrap" }}>
        <p className="muted" style={{ margin: 0, flex: "1 1 260px" }}>
          Check exactly what a parent, player, coach or assistant sees before you invite them.
        </p>
        <button className="btn" onClick={() => setOpen(true)}>
          View as…
        </button>
      </div>
      {open && <ViewAsPicker onClose={() => setOpen(false)} />}
    </section>
  );
}

/** Admins can take everything out at any time; links to how it's looked after. */
function DataCard() {
  const { data } = useApp();
  return (
    <section className="card">
      <div className="card-h">
        <h2>Your club&apos;s data</h2>
      </div>
      <div className="card-b data-card">
        <p>
          Download everything {data.club.name} has in Overlap (teams, players,
          members, sessions, attendance, matches, development, fitness, injuries
          and trials) as spreadsheets in one file. Private chat messages
          aren&apos;t included.
        </p>
        <div className="data-acts">
          <a className="btn primary" href="/api/club/export" download>
            Download all club data
          </a>
          <a className="btn" href="/privacy" target="_blank" rel="noreferrer">
            Privacy &amp; child safety
          </a>
          <a className="btn" href="/help" target="_blank" rel="noreferrer">
            Help &amp; support
          </a>
        </div>
      </div>
    </section>
  );
}

function ClubSettings() {
  const { data, supabase, refresh, toast } = useApp();
  const pro = usePro();
  const [name, setName] = useState(data.club.name);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const { error } = await supabase
      .from("clubs")
      .update({ name: name.trim() })
      .eq("id", data.club.id);
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast("Club renamed");
    refresh();
  }
  return (
    <section className="card">
      <div className="card-h">
        <h2>Club</h2>
      </div>
      <form
        className="card-b"
        onSubmit={save}
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "flex-end",
        }}
      >
        <label className="field" style={{ flex: "1 1 260px" }}>
          <span>Club name</span>
          <input
            className="input"
            id="club-name"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {name.trim() !== data.club.name && (
          <button className="btn primary" type="submit" disabled={busy}>
            Save
          </button>
        )}
      </form>
      <ChatAgeSetting />
      {pro ? (
        <>
          <BrandColours />
          <div className="card-b" style={{ paddingTop: 0 }}>
            <LogoPicker
              url={data.club.logo_url}
              label="Club logo"
              help="Shown in the sidebar and on team cards. PNG, JPG or WebP; square with a transparent background looks best. You can also drag an image here."
              onPick={async (file) => {
                const url = await uploadLogo(
                  supabase,
                  data.club.id,
                  "club",
                  file,
                );
                const { error } = await supabase
                  .from("clubs")
                  .update({ logo_url: url })
                  .eq("id", data.club.id);
                if (error) throw error;
                await removeLogoFile(supabase, data.club.logo_url);
                toast("Club logo updated");
                refresh();
              }}
              onRemove={async () => {
                const { error } = await supabase
                  .from("clubs")
                  .update({ logo_url: null })
                  .eq("id", data.club.id);
                if (error) throw error;
                await removeLogoFile(supabase, data.club.logo_url);
                toast("Club logo removed");
                refresh();
              }}
            />
          </div>
        </>
      ) : (
        <div className="card-b" style={{ paddingTop: 0 }}>
          <Upgrade
            compact
            feature="Club branding"
            blurb="Put your club's colours and badge on the app and every email."
          />
        </div>
      )}
    </section>
  );
}

function TeamsCard() {
  const { data, open } = useApp();
  return (
    <section className="card">
      <div className="card-h">
        <h2>Teams</h2>
        <button
          className="btn sm"
          onClick={() => open({ kind: "team", id: null })}
        >
          <Icon id="i-plus" />
          Add team
        </button>
      </div>
      <div className="card-b rows">
        {data.teams.length ? (
          data.teams.map((t) => (
            <button
              key={t.id}
              className="rowi"
              onClick={() => open({ kind: "team", id: t.id })}
            >
              <Crest url={t.logo_url ?? data.club.logo_url} size={32} />
              <span className="rt">
                <b>{t.name}</b>
                <span>
                  {[
                    t.age_group,
                    t.coach_name && `Coach: ${t.coach_name}`,
                    `${data.players.filter((p) => p.team_id === t.id).length} players`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="btn sm">Edit</span>
            </button>
          ))
        ) : (
          <p className="muted">No teams yet.</p>
        )}
      </div>
    </section>
  );
}

function InvitesCard() {
  const { data, isAdmin, team, supabase, toast } = useApp();
  // Admins invite anyone; head coaches can also bring in assistant coaches for their teams.
  const allowed: Role[] = isAdmin
    ? ["coach", "assistant", "player", "parent", "admin"]
    : data.role === "coach"
      ? ["player", "parent", "assistant"]
      : ["player", "parent"];
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [role, setRole] = useState<Role>(allowed[0]);
  const inviteTeams = isAdmin
    ? data.teams
    : data.teams.filter((t) => data.myTeamIds.includes(t.id));
  const [teamId, setTeamId] = useState(
    (team && inviteTeams.some((t) => t.id === team.id)
      ? team.id
      : inviteTeams[0]?.id) ?? "",
  );
  // "__new" adds a new player to the squad when the person joins (the only choice for a team with no players yet).
  const [playerId, setPlayerId] = useState("__new");
  const [childName, setChildName] = useState("");
  const [multi, setMulti] = useState(false);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  const [loadError, setLoadError] = useState("");
  const linkable = role === "player" || role === "parent";
  const teamPlayers = data.players
    .filter((p) => p.team_id === teamId)
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  async function load() {
    const { data: rows, error } = await supabase
      .from("invites")
      .select(
        "code,role,team_id,player_id,create_player,new_player_name,expires_at,max_uses,uses",
      )
      .eq("club_id", data.club.id)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .abortSignal(AbortSignal.timeout(15000));
    if (error) {
      // Show the reason on the card, not just in a toast, so it can be reported.
      const msg = errMsg(error);
      setLoadError(
        /abort|timed? ?out/i.test(msg)
          ? "the server took too long to answer"
          : msg,
      );
      setInvites([]);
      return;
    }
    setLoadError("");
    setInvites(((rows ?? []) as Invite[]).filter((i) => i.uses < i.max_uses));
  }
  useEffect(() => {
    setOrigin(window.location.origin);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const isNew = linkable && !!teamId && playerId === "__new";
    if (isNew && role === "parent" && !childName.trim())
      return toast("Enter the child's name, so they're added to the squad.");
    const singleUse = linkable && !!playerId && !(isNew && role === "player");
    setBusy(true);
    const row = {
      club_id: data.club.id,
      role,
      team_id: teamId || null,
      player_id: linkable && playerId && !isNew ? playerId : null,
      create_player: isNew,
      new_player_name: isNew && role === "parent" ? childName.trim() : null,
      max_uses: multi && !singleUse ? 50 : 1,
    };
    const { error } = await supabase.from("invites").insert(row);
    setBusy(false);
    if (error) {
      setLoadError(errMsg(error));
      return toast(errMsg(error));
    }
    toast("Invite created");
    setPlayerId("__new");
    setChildName("");
    load();
  }
  async function remove(code: string) {
    const { error } = await supabase.from("invites").delete().eq("code", code);
    if (error) return toast(errMsg(error));
    toast("Invite cancelled");
    load();
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Invite link copied");
    } catch {
      toast("Copy didn't work. Select the link and copy it instead.");
    }
  }

  const teamName = (id: string | null) =>
    data.teams.find((t) => t.id === id)?.name;
  const playerName = (id: string | null) =>
    data.players.find((p) => p.id === id)?.full_name;

  return (
    <section className="card">
      <div className="card-h">
        <h2>Invite people</h2>
      </div>
      <div className="card-b" style={{ display: "grid", gap: 16 }}>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Create a code and send it, or its link, to the person. They sign up,
          enter the code and join with the role you chose. Codes last 14 days.
        </p>
        <form onSubmit={create} style={{ display: "grid", gap: 12 }}>
          <div className="row2">
            <label className="field">
              <span>Role</span>
              <select
                className="input"
                id="inv-role"
                value={role}
                onChange={(e) => (
                  setRole(e.target.value as Role),
                  setPlayerId("__new")
                )}
              >
                {allowed.map((r) => (
                  <option key={r} value={r}>
                    {ROLES[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Team</span>
              <select
                className="input"
                id="inv-team"
                value={teamId}
                onChange={(e) => {
                  setTeamId(e.target.value);
                  setPlayerId("__new");
                  // Adult teams have no parents: invite the player (update 68).
                  if (role === "parent" && adultTeam(data.teams.find((t) => t.id === e.target.value))) setRole("player");
                }}
              >
                {isAdmin && (
                  <option value="">
                    {role === "coach" || role === "assistant"
                      ? "Assign teams later"
                      : "No team"}
                  </option>
                )}
                {inviteTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {role === "parent" && adultTeam(data.teams.find((t) => t.id === teamId)) && (
              <p className="notice" style={{ margin: 0 }}>
                {teamName(teamId)} is an adult team: players join themselves. Choose Player unless this really is a parent.
              </p>
            )}
            {linkable && teamId && (
              <label className="field">
                <span>
                  {role === "parent" ? "Their child" : "Which player"}
                </span>
                <select
                  className="input"
                  id="inv-player"
                  value={playerId}
                  onChange={(e) => setPlayerId(e.target.value)}
                >
                  <option value="__new">
                    {role === "parent"
                      ? "New player: add their child to the squad"
                      : "New player: add them to the squad"}
                  </option>
                  {teamPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                  <option value="">Not linked (link them later)</option>
                </select>
              </label>
            )}
            {linkable &&
              teamId &&
              playerId === "__new" &&
              role === "parent" && (
                <label className="field">
                  <span>Child&apos;s name</span>
                  <input
                    className="input"
                    id="inv-child"
                    maxLength={80}
                    value={childName}
                    onChange={(e) => setChildName(e.target.value)}
                    placeholder="e.g. Leo Smith"
                  />
                </label>
              )}
          </div>
          <span className="muted" style={{ fontSize: 13 }}>
            {ROLE_HELP[role]}.
            {linkable &&
              " Choose the player so they can reply to sessions and update availability."}
          </span>
          {linkable && teamId && playerId === "__new" && (
            <span className="muted" style={{ fontSize: 13 }}>
              {role === "parent"
                ? "When they join, their child is added to the squad and linked to their account."
                : "When they join, they're added to the squad under their own name and can reply to sessions straight away."}
            </span>
          )}
          {linkable && (!playerId || !teamId) && (
            <div className="notice bad" style={{ fontSize: 13.5 }}>
              No player chosen. They&apos;ll be able to look around but
              can&apos;t reply to sessions until you link them to a player in
              the Members list.
            </div>
          )}
          {(!linkable ||
            !playerId ||
            !teamId ||
            (playerId === "__new" && role === "player")) && (
            <label className="check">
              <input
                type="checkbox"
                id="inv-multi"
                checked={multi}
                onChange={(e) => setMulti(e.target.checked)}
              />
              <span>
                {linkable && teamId && playerId === "__new"
                  ? "Let up to 50 players use this code: each one is added to the squad when they join (good for a team group chat)"
                  : "Let up to 50 people use this code (for example, share it in a team group chat)"}
              </span>
            </label>
          )}
          <div>
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create invite code"}
            </button>
          </div>
        </form>
        <div>
          <div className="eyebrow" style={{ marginBottom: 6 }}>
            Active invites
          </div>
          {loadError ? (
            <div
              className="notice bad"
              role="alert"
              style={{ display: "grid", gap: 8, justifyItems: "start" }}
            >
              <span>Couldn&apos;t load invites: {loadError}</span>
              <button
                type="button"
                className="btn sm"
                onClick={() => (setInvites(null), load())}
              >
                Try again
              </button>
            </div>
          ) : invites === null ? (
            <p className="muted">Loading…</p>
          ) : invites.length ? (
            <div className="rows">
              {invites.map((i) => {
                const link = `${origin}/join/${i.code}`;
                return (
                  <div key={i.code} className="invite">
                    <code>{i.code}</code>
                    <span style={{ minWidth: 0 }}>
                      <b style={{ display: "block" }}>
                        {ROLES[i.role]}
                        {teamName(i.team_id) ? ` · ${teamName(i.team_id)}` : ""}
                        {playerName(i.player_id)
                          ? ` · for ${playerName(i.player_id)}`
                          : i.create_player
                            ? i.new_player_name
                              ? ` · adds ${i.new_player_name} to the squad`
                              : " · adds them to the squad"
                            : ""}
                      </b>
                      <span
                        className="muted"
                        style={{ fontSize: 13, wordBreak: "break-all" }}
                      >
                        {link} ·{" "}
                        {i.max_uses > 1
                          ? `${i.uses}/${i.max_uses} used · `
                          : ""}
                        expires{" "}
                        {new Date(i.expires_at).toLocaleDateString("en-AU", {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    </span>
                    <span style={{ display: "flex", gap: 6 }}>
                      <button className="btn sm" onClick={() => copy(link)}>
                        Copy link
                      </button>
                      <ConfirmButton
                        className="btn sm danger"
                        label="Cancel"
                        onConfirm={() => remove(i.code)}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="muted">No active invites.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function MembersCard() {
  const { data, isAdmin } = useApp();
  const order: Role[] = ["admin", "coach", "assistant", "player", "parent"];
  const [q, setQ] = useState("");
  // Opened from search ("/club?q=Name#members"): start filtered to that person.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("q");
    if (fromUrl) setQ(fromUrl);
  }, []);
  const query = q.trim().toLowerCase();
  // Search by name, role, team or linked child.
  const matches = (m: Member) =>
    !query ||
    [m.full_name, ROLES[m.role], ...data.teams.filter((t) => m.team_ids.includes(t.id)).map((t) => t.name), ...data.players.filter((p) => m.player_ids.includes(p.id)).map((p) => p.full_name)]
      .join(" ")
      .toLowerCase()
      .includes(query);
  const members = [...data.members].filter(matches).sort(
    (a, b) =>
      order.indexOf(a.role) - order.indexOf(b.role) ||
      a.full_name.localeCompare(b.full_name),
  );
  return (
    <section className="card">
      <div className="card-h">
        <h2>Members</h2>
        <span className="muted" style={{ fontSize: 13 }}>
          {data.members.length}{" "}
          {data.members.length === 1 ? "person" : "people"}
        </span>
      </div>
      <div className="card-b mlist">
        {(data.members.length > 6 || !!q) && (
          <label className="search-box">
            <span className="sr-only">Search members</span>
            <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, team or child" />
          </label>
        )}
        {query && !members.length && <p className="muted">Nobody matches &ldquo;{q}&rdquo;.</p>}
        {members.map((m) => (
          <MemberRow
            key={m.id}
            m={m}
            editable={isAdmin && m.user_id !== data.userId && m.user_id !== data.club.owner_id}
          />
        ))}
      </div>
    </section>
  );
}

function MemberRow({ m, editable }: { m: Member; editable: boolean }) {
  const { data, supabase, refresh, toast, later } = useApp();
  const [busy, setBusy] = useState(false);
  const teamNames = data.teams
    .filter((t) => m.team_ids.includes(t.id))
    .map((t) => t.name);
  const linkedPlayers = data.players.filter((p) => m.player_ids.includes(p.id));
  const linkedNames = linkedPlayers.map((p) => p.full_name).join(", ");
  const isMe = m.user_id === data.userId;
  // A "parent" with the same name as their child is usually the player, who opened the family's invite.
  const looksLikePlayer = m.role === "parent" && linkedPlayers.length === 1 && sameName(m.full_name, linkedPlayers[0].full_name);

  async function run(fn: () => PromiseLike<{ error: unknown }>, msg: string) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast(msg);
    refresh();
  }
  const setRole = (role: Role) =>
    run(
      () => supabase.from("memberships").update({ role }).eq("id", m.id),
      "Role updated",
    );
  const linkPlayer = (player_id: string) =>
    run(
      () =>
        supabase
          .from("member_players")
          .insert({ membership_id: m.id, player_id }),
      "Player linked",
    );
  const unlinkPlayer = (player_id: string) =>
    run(
      () =>
        supabase
          .from("member_players")
          .delete()
          .eq("membership_id", m.id)
          .eq("player_id", player_id),
      "Player unlinked",
    );
  const linkable = m.role === "player" || m.role === "parent";
  // Offer players from the member's teams first; if they have none, every player in the club.
  const playerOptions = data.players
    .filter((p) => !m.player_ids.includes(p.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
  const toggleTeam = (teamId: string, on: boolean) =>
    run(
      () =>
        on
          ? supabase
              .from("member_teams")
              .insert({ membership_id: m.id, team_id: teamId })
          : supabase
              .from("member_teams")
              .delete()
              .eq("membership_id", m.id)
              .eq("team_id", teamId),
      on ? "Team added" : "Team removed",
    );
  // Can be undone for a few seconds (removing someone also clears their chats, so it waits).
  function remove() {
    later({
      message: `${m.full_name} removed from the club`,
      hide: (x) => ({ ...x, members: x.members.filter((mm) => mm.id !== m.id) }),
      run: () => supabase.from("memberships").delete().eq("id", m.id),
    });
  }

  const summary = [
    !editable && ROLES[m.role],
    m.role === "admin"
      ? "All teams"
      : teamNames.join(", ") ||
        (m.role === "coach" || m.role === "assistant"
          ? "No teams assigned yet"
          : ""),
    linkedNames &&
      (m.role === "parent"
        ? `Parent of ${linkedNames}`
        : `Player: ${linkedNames}`),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mrow" id={`mem-${m.id}`}>
      <Avatar userId={m.user_id} name={m.full_name} />
      <span style={{ minWidth: 0, display: "grid", gap: 6 }}>
        <span>
          <b style={{ display: "block" }}>
            {m.full_name}
            {isMe && <span className="muted"> (you)</span>}
            {m.user_id === data.club.owner_id && <span className="owner-badge">Owner</span>}
          </b>
          <span className="muted" style={{ fontSize: 13 }}>
            {summary || ROLES[m.role]}
          </span>
        </span>
        {editable && looksLikePlayer && (
          <span className="same-name">
            <span>
              Same name as their child. If this is {linkedPlayers[0].full_name.split(" ")[0]} themself, make them the player (a parent with the same name can stay as they are).
            </span>
            <button type="button" className="btn sm" disabled={busy} onClick={() => setRole("player")}>
              Make them the player
            </button>
          </span>
        )}
        {editable && linkable && (
          <span className="insp-f" style={{ flexWrap: "wrap" }}>
            {m.role === "parent" ? "Parent of" : "Is player"}
            {linkedPlayers.map((p) => (
              <span key={p.id} className="link-chip">
                {p.full_name}
                <button
                  type="button"
                  aria-label={`Unlink ${p.full_name}`}
                  disabled={busy}
                  onClick={() => unlinkPlayer(p.id)}
                >
                  ✕
                </button>
              </span>
            ))}
            {(m.role === "parent" || !linkedPlayers.length) && (
              <select
                className="input"
                style={{ width: "auto", maxWidth: 230 }}
                aria-label={`Link a player to ${m.full_name}`}
                value=""
                disabled={busy}
                onChange={(e) => e.target.value && linkPlayer(e.target.value)}
              >
                <option value="">
                  {linkedPlayers.length
                    ? "+ Add another child…"
                    : m.role === "parent"
                      ? "Choose their child…"
                      : "Choose their player…"}
                </option>
                {playerOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                    {data.teams.length > 1
                      ? ` (${data.teams.find((t) => t.id === p.team_id)?.name ?? ""})`
                      : ""}
                  </option>
                ))}
              </select>
            )}
            {!linkedPlayers.length && (
              <span className="rbadge wait">
                Can&apos;t reply to sessions until linked
              </span>
            )}
          </span>
        )}
        {editable && m.role !== "admin" && data.teams.length > 0 && (
          <span
            className="chips"
            role="group"
            aria-label={`Teams for ${m.full_name}`}
          >
            {data.teams.map((t) => {
              const on = m.team_ids.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className="chip"
                  aria-pressed={on}
                  disabled={busy}
                  onClick={() => toggleTeam(t.id, !on)}
                >
                  {t.name}
                </button>
              );
            })}
          </span>
        )}
      </span>
      {editable ? (
        <>
          <select
            className="input"
            aria-label={`Role for ${m.full_name}`}
            value={m.role}
            disabled={busy}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {(Object.keys(ROLES) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLES[r]}
              </option>
            ))}
          </select>
          <ConfirmButton
            className="btn sm danger"
            label="Remove"
            onConfirm={remove}
          />
        </>
      ) : (
        <span className="role-pill">{ROLES[m.role]}</span>
      )}
    </div>
  );
}

function RolesCard() {
  const { data, supabase, refresh, toast } = useApp();
  const [busy, setBusy] = useState("");
  const value = (role: Exclude<Role, "admin">, perm: Perm) =>
    data.rolePerms.find((r) => r.role === role && r.perm === perm)?.allowed ??
    defaultPerm(role, perm);

  async function toggle(role: Exclude<Role, "admin">, perm: Perm) {
    const key = role + perm;
    setBusy(key);
    const { error } = await supabase
      .from("role_permissions")
      .upsert(
        { club_id: data.club.id, role, perm, allowed: !value(role, perm) },
        { onConflict: "club_id,role,perm" },
      );
    setBusy("");
    if (error) return toast(errMsg(error));
    toast(
      `${ROLES_PLURAL[role]}: ${PERMS.find((p) => p.key === perm)!.label.toLowerCase()} ${!value(role, perm) ? "on" : "off"}`,
    );
    refresh();
  }

  return (
    <section className="card">
      <div className="card-h">
        <h2>Roles &amp; permissions</h2>
      </div>
      <div className="card-b" style={{ display: "grid", gap: 12 }}>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Choose what each role can do. Coaches, players and parents only work
          with the teams they belong to (set below in Members), unless &quot;See
          all teams&quot; is on. Club admins can always do everything.
        </p>
        <div className="perm-wrap">
          <table className="perm-table">
            <thead>
              <tr>
                <th scope="col">Permission</th>
                {CONFIGURABLE_ROLES.map((r) => (
                  <th key={r} scope="col">
                    {ROLES[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMS.map((p) => (
                <tr key={p.key}>
                  <th scope="row">
                    <b>{p.label}</b>
                    <span>{p.help}</span>
                  </th>
                  {CONFIGURABLE_ROLES.map((r) => {
                    const on = value(r, p.key);
                    return (
                      <td key={r}>
                        <button
                          type="button"
                          className="switch"
                          role="switch"
                          aria-checked={on}
                          aria-label={`${ROLES[r]}: ${p.label}`}
                          disabled={busy === r + p.key}
                          onClick={() => toggle(r, p.key)}
                        >
                          <i />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/** The club's home ground, for the weather forecast on training and match cards. */
function GroundCard() {
  const { data, supabase, toast, refresh, patch } = useApp();
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<{ name: string; lat: number; lon: number }[]>([]);
  const [busy, setBusy] = useState(false);
  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true);
    const j = (await fetch(`/api/places?q=${encodeURIComponent(q.trim())}`).then((r) => r.json()).catch(() => ({ places: [] }))) as { places: { name: string; lat: number; lon: number }[] };
    setBusy(false);
    setPlaces(j.places);
    if (!j.places.length) toast("Couldn't find that. Try the suburb or town name.");
  }
  async function pick(p: { name: string; lat: number; lon: number } | null) {
    const row = p ? { ground_name: p.name, ground_lat: p.lat, ground_lon: p.lon } : { ground_name: null, ground_lat: null, ground_lon: null };
    const { error } = await supabase.from("clubs").update(row).eq("id", data.club.id);
    if (error) return toast(/ground_/.test(error.message) ? "Run update 53 in Supabase first." : errMsg(error));
    patch((x) => ({ ...x, club: { ...x.club, ...row } }));
    setPlaces([]);
    setQ("");
    toast(p ? "Home ground saved: forecasts will show on training cards" : "Weather turned off");
    refresh();
  }
  if (data.club.ground_lat === undefined) return null;
  return (
    <section className="card" id="ground">
      <div className="card-h">
        <h2>Weather</h2>
      </div>
      <div className="card-b" style={{ display: "grid", gap: 12 }}>
        <p style={{ margin: 0 }} className="muted">
          Set your home ground and everyone sees the forecast on training and match cards for the week ahead, with a heads-up when rain or storms are likely. Only the ground&apos;s location is sent to the weather service.
        </p>
        {data.club.ground_name && (
          <p style={{ margin: 0 }}>
            Home ground: <b>{data.club.ground_name}</b>{" "}
            <button className="linkbtn" type="button" onClick={() => pick(null)}>
              Turn off
            </button>
          </p>
        )}
        <form onSubmit={search} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label className="field" style={{ flex: "1 1 240px" }}>
            <span>{data.club.ground_name ? "Change to" : "Suburb or town of your home ground"}</span>
            <input className="input" id="ground-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Morisset" />
          </label>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? "Finding…" : "Find"}
          </button>
        </form>
        {places.length > 0 && (
          <div className="md-list">
            {places.map((p) => (
              <button key={`${p.lat},${p.lon}`} type="button" className="md-row" onClick={() => pick(p)}>
                <span className="md-row-main">
                  <b>{p.name}</b>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** The club owner, and (for the owner) handing ownership to someone else. */
function OwnerCard() {
  const { data, supabase, toast, refresh } = useApp();
  const ownerId = data.club.owner_id;
  const owner = data.members.find((m) => m.user_id === ownerId);
  const iOwn = !!ownerId && ownerId === data.userId;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const candidates = data.members
    .filter((m) => m.user_id !== data.userId && m.role !== "player")
    .sort((a, b) => (a.role === "admin" ? 0 : 1) - (b.role === "admin" ? 0 : 1) || a.full_name.localeCompare(b.full_name));
  const pick = candidates.find((m) => m.user_id === to);
  const ready = !!pick && typed.trim().toLowerCase() === data.club.name.trim().toLowerCase();

  async function transfer(e: React.FormEvent) {
    e.preventDefault();
    if (!pick || !ready) return;
    setBusy(true);
    const { error } = await supabase.rpc("transfer_club_ownership", { p_club: data.club.id, p_user: pick.user_id });
    setBusy(false);
    if (error) return toast(/transfer_club_ownership/.test(error.message) ? "Run update 48 in Supabase first." : errMsg(error));
    toast(`${pick.full_name} now owns ${data.club.name}`);
    setOpen(false);
    refresh();
  }

  if (data.club.owner_id === undefined) return null;
  return (
    <section className="card" id="owner">
      <div className="card-h">
        <h2>Club owner</h2>
      </div>
      <div className="card-b" style={{ display: "grid", gap: 12 }}>
        <p style={{ margin: 0 }}>
          {owner ? (
            <>
              <b>{iOwn ? "You" : owner.full_name}</b> {iOwn ? "own" : "owns"} {data.club.name} on Overlap. The owner is always an admin and can&apos;t be removed by anyone else. Only the owner can hand ownership on.
            </>
          ) : (
            "This club doesn't have an owner yet."
          )}
        </p>
        {iOwn && !open && (
          <div>
            <button className="btn" type="button" onClick={() => setOpen(true)} disabled={!candidates.length}>
              Hand over ownership
            </button>
            {!candidates.length && <p className="muted" style={{ marginTop: 6 }}>Invite another adult to the club first.</p>}
          </div>
        )}
        {iOwn && open && (
          <form onSubmit={transfer} className="owner-form">
            <label className="field">
              <span>New owner</span>
              <select className="input" id="new-owner" value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">Choose someone…</option>
                {candidates.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name} ({ROLES[m.role]})
                  </option>
                ))}
              </select>
            </label>
            {pick && (
              <ul className="owner-what">
                <li>{pick.full_name} becomes the owner{pick.role === "admin" ? "" : " and a club admin"}.</li>
                <li>You stay an admin, but {pick.full_name.split(" ")[0]} can change your role or remove you, and only they can hand ownership on.</li>
                <li>You can&apos;t undo this yourself.</li>
              </ul>
            )}
            <label className="field">
              <span>
                Type the club name to confirm: <b>{data.club.name}</b>
              </span>
              <input className="input" id="owner-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </label>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="btn danger" type="submit" disabled={!ready || busy}>
                {busy ? "Handing over…" : "Hand over ownership"}
              </button>
              <button className="btn" type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

/** Your own profile picture: shown on your avatar, in chat and in member lists. */
function ProfilePicture() {
  const { data, supabase, toast, refresh, patch } = useApp();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const url = data.avatars?.[data.userId];
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const next = await uploadAvatar(supabase, data.userId, file);
      const { error } = await supabase.from("profiles").update({ avatar_url: next.stored }).eq("id", data.userId);
      if (error) throw error;
      await removeAvatarFile(supabase, url);
      patch((x) => ({ ...x, avatars: { ...x.avatars, [data.userId]: next.display } }));
      toast("Profile picture updated");
      refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : errMsg(e));
    }
    setBusy(false);
  }
  async function remove() {
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", data.userId);
    setBusy(false);
    if (error) return toast(errMsg(error));
    await removeAvatarFile(supabase, url);
    patch((x) => {
      const a = { ...x.avatars };
      delete a[data.userId];
      return { ...x, avatars: a };
    });
    toast("Profile picture removed");
    refresh();
  }
  return (
    <div className="acc-pic">
      <Avatar userId={data.userId} name={data.myName} />
      <input ref={input} type="file" accept="image/*" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
      <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Saving…" : url ? "Change picture" : "Add a profile picture"}
      </button>
      {url && (
        <button type="button" className="btn-quiet" disabled={busy} onClick={remove}>
          Remove
        </button>
      )}
    </div>
  );
}

function AccountCard() {
  const { data, supabase, refresh, toast } = useApp();
  const router = useRouter();
  const [name, setName] = useState(data.myName);
  const [busy, setBusy] = useState(false);
  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: name.trim() })
      .eq("id", data.userId);
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast("Name updated");
    refresh();
  }
  async function leave() {
    const { error } = await supabase
      .from("memberships")
      .delete()
      .eq("id", data.me.id);
    if (error) return toast(errMsg(error));
    document.cookie = "overlap-club=; path=/; max-age=0";
    router.replace("/home");
    router.refresh();
  }
  return (
    <section className="card" id="account">
      <div className="card-h">
        <h2>Your account</h2>
      </div>
      <div className="card-b" style={{ display: "grid", gap: 14 }}>
        <ProfilePicture />
        <TwoStep />
        <form
          onSubmit={saveName}
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "flex-end",
          }}
        >
          <label className="field" style={{ flex: "1 1 240px" }}>
            <span>Your name (shown to your club)</span>
            <input
              className="input"
              id="my-name"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {name.trim() !== data.myName && (
            <button className="btn primary" type="submit" disabled={busy}>
              Save
            </button>
          )}
        </form>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <form action="/auth/signout" method="post">
            <button className="btn" type="submit">
              Sign out
            </button>
          </form>
          <a className="btn" href="/onboarding">
            Enter an invite code
          </a>
          <Link className="btn" href="/notifications">
            Notification settings
          </Link>
          {data.role !== "admin" && (
            <ConfirmButton
              className="btn danger"
              label={`Leave ${data.club.name}`}
              onConfirm={leave}
            />
          )}
        </div>
      </div>
    </section>
  );
}

/** Admins choose the youngest age a player account can use chat at (14 unless changed). */
function ChatAgeSetting() {
  const { data, supabase, refresh, toast } = useApp();
  const [age, setAge] = useState<number | null>(null);
  const [young, setYoung] = useState<"none" | "read" | "write" | null>(null);
  useEffect(() => {
    supabase
      .from("clubs")
      .select("chat_min_age")
      .eq("id", data.club.id)
      .maybeSingle()
      .then(({ data: row }) =>
        setAge((row as { chat_min_age?: number } | null)?.chat_min_age ?? null),
      );
    // Separate request: works before update 0020 is in (the setting just doesn't show).
    supabase
      .from("clubs")
      .select("chat_young_access")
      .eq("id", data.club.id)
      .maybeSingle()
      .then(
        ({ data: row, error }) =>
          !error &&
          setYoung(
            (row as { chat_young_access?: "none" | "read" | "write" } | null)
              ?.chat_young_access ?? null,
          ),
      );
  }, [supabase, data.club.id]);
  if (age === null) return null;
  async function changeYoung(v: "none" | "read" | "write") {
    const prev = young;
    setYoung(v);
    const { error } = await supabase
      .from("clubs")
      .update({ chat_young_access: v })
      .eq("id", data.club.id);
    if (error) {
      setYoung(prev);
      return toast(errMsg(error));
    }
    toast(
      v === "none"
        ? `Players under ${age} can't see chat`
        : v === "read"
          ? `Players under ${age} can read team chats`
          : `Players under ${age} can read and send in team chats`,
    );
    refresh();
  }
  async function change(v: number) {
    const prev = age;
    setAge(v);
    const { error } = await supabase
      .from("clubs")
      .update({ chat_min_age: v })
      .eq("id", data.club.id);
    if (error) {
      setAge(prev);
      return toast(errMsg(error));
    }
    toast(
      v === 0
        ? "All players can use team chat"
        : `Players ${v} and over can use team chat`,
    );
    refresh();
  }
  return (
    <div className="card-b" style={{ paddingTop: 0, display: "grid", gap: 6 }}>
      <label className="field" style={{ maxWidth: 320 }}>
        <span>Players can use team chat from age</span>
        <select
          className="input"
          id="club-chat-age"
          value={age}
          onChange={(e) => change(+e.target.value)}
        >
          {[0, 12, 13, 14, 15, 16, 17, 18].map((a) => (
            <option key={a} value={a}>
              {a === 0 ? "Any age" : `${a} and over`}
            </option>
          ))}
        </select>
      </label>
      {age > 0 && young !== null && (
        <label className="field" style={{ maxWidth: 320 }}>
          <span>Players under {age}</span>
          <select
            className="input"
            id="club-chat-young"
            value={young}
            onChange={(e) =>
              changeYoung(e.target.value as "none" | "read" | "write")
            }
          >
            <option value="none">Can&apos;t see chat</option>
            <option value="read">Can read team chats only</option>
            <option value="write">Can read and send in team chats</option>
          </select>
        </label>
      )}
      <small className="muted" style={{ fontSize: 13 }}>
        Uses each player&apos;s birth year if set, otherwise their team&apos;s
        age group (U{age || 14} players count as under {age || 14}). Private
        messages are never open to any player, whatever these settings say.
      </small>
    </div>
  );
}

/** Club colours: presets or custom, with a live preview of a button and the "next up" ticket. */
function BrandColours() {
  const { data, supabase, refresh, toast } = useApp();
  const [primary, setPrimary] = useState(
    data.club.brand_primary ?? DEFAULT_BRAND.primary,
  );
  const [accent, setAccent] = useState(
    data.club.brand_accent ?? DEFAULT_BRAND.accent,
  );
  const [busy, setBusy] = useState(false);
  const changed =
    primary !== (data.club.brand_primary ?? DEFAULT_BRAND.primary) ||
    accent !== (data.club.brand_accent ?? DEFAULT_BRAND.accent);
  const vars = brandVars(primary, accent) as React.CSSProperties;
  async function save() {
    setBusy(true);
    const { error } = await supabase
      .from("clubs")
      .update({ brand_primary: primary, brand_accent: accent })
      .eq("id", data.club.id);
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast("Club colours saved");
    refresh();
  }
  return (
    <div className="card-b brand-pick" style={{ paddingTop: 0 }}>
      <span className="field-label">Club colours</span>
      <div className="brand-presets" role="group" aria-label="Colour presets">
        {BRAND_PRESETS.map((b) => (
          <button
            key={b.name}
            type="button"
            className="brand-swatch"
            aria-pressed={primary === b.primary && accent === b.accent}
            title={b.name}
            aria-label={b.name}
            onClick={() => (setPrimary(b.primary), setAccent(b.accent))}
          >
            <i style={{ background: b.primary }} />
            <i style={{ background: b.accent }} />
          </button>
        ))}
      </div>
      <div className="brand-custom">
        <label>
          <input
            type="color"
            value={primary}
            onChange={(e) => setPrimary(e.target.value)}
            aria-label="Main colour"
          />
          Main colour
        </label>
        <label>
          <input
            type="color"
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
            aria-label="Accent colour"
          />
          Accent (buttons)
        </label>
      </div>
      <div className="brand-preview" style={vars}>
        <div className="bp-ticket">
          <small>Tonight · Training</small>
          <b>6:00 pm</b>
          <span className="bp-btn">Yes</span>
        </div>
        <span className="bp-text">
          Small text in your accent stays readable
        </span>
      </div>
      {changed && (
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn primary"
            type="button"
            disabled={busy}
            onClick={save}
          >
            Save colours
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => (
              setPrimary(data.club.brand_primary ?? DEFAULT_BRAND.primary),
              setAccent(data.club.brand_accent ?? DEFAULT_BRAND.accent)
            )}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
