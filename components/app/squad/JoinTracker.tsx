"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "../AppProvider";
import { errMsg } from "@/lib/format";
import { timeAgo } from "../views/Announcements";
import type { Player, Team } from "@/lib/types";
import { adultTeam } from "@/lib/style";

/* "Who hasn't joined yet": players in this team with no family on Overlap, and what's been done about it.
 * One tap to share an invite link (WhatsApp, text), email it, or send a reminder to the address used before. */
type Inv = { code: string; player_id: string; sent_to?: string | null; sent_at?: string | null; sent_count?: number; uses: number; max_uses: number; created_at: string };

/** Players with nobody (parent or the player themselves) linked to them. */
export function unjoined(players: Player[], linked: Set<string>) {
  return players.filter((p) => !linked.has(p.id));
}

export function JoinTracker({ team, players }: { team: Team; players: Player[] }) {
  const { data, supabase, toast } = useApp();
  const linked = new Set(data.members.filter((m) => m.role === "parent" || m.role === "player").flatMap((m) => m.player_ids));
  const missing = unjoined(players, linked).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const [invites, setInvites] = useState<Map<string, Inv>>(new Map());
  const [open, setOpen] = useState(false);
  const [emailFor, setEmailFor] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const ids = missing.map((p) => p.id).join(",");
  // Adult teams (update 68): the player joins themselves, so the invite is a player invite and the words change.
  const adult = adultTeam(team);
  const inviteRole = adult ? "player" : "parent";

  const load = useCallback(async () => {
    if (!ids) return;
    const cols = "code,player_id,uses,max_uses,created_at";
    const q = (c: string) => supabase.from("invites").select(c).in("player_id", ids.split(",")).eq("role", inviteRole).gt("expires_at", new Date().toISOString()).order("created_at");
    let res = await q(cols + ",sent_to,sent_at,sent_count");
    if (res.error && /sent_/.test(res.error.message)) res = await q(cols); // before update 55
    const m = new Map<string, Inv>();
    ((res.data ?? []) as unknown as Inv[]).filter((i) => i.uses < i.max_uses).forEach((i) => {
      const prev = m.get(i.player_id);
      if (!prev || (i.sent_at ?? i.created_at) > (prev.sent_at ?? prev.created_at)) m.set(i.player_id, i);
    });
    setInvites(m);
  }, [supabase, ids, inviteRole]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (window.location.hash === "#join") {
      setOpen(true);
      document.getElementById("join")?.scrollIntoView({ block: "start" });
    }
  }, []);

  if (!players.length) return null;
  const joined = players.length - missing.length;
  const pct = Math.round((100 * joined) / players.length);
  const first = (p: Player) => p.full_name.split(" ")[0];
  const link = (code: string) => `${window.location.origin}/join/${code}`;

  async function inviteFor(p: Player): Promise<Inv | null> {
    const have = invites.get(p.id);
    if (have) return have;
    const { data: row, error } = await supabase
      .from("invites")
      .insert({ club_id: data.club.id, role: inviteRole, team_id: team.id, player_id: p.id, max_uses: adult ? 1 : 2, expires_at: new Date(Date.now() + 60 * 864e5).toISOString() })
      .select("code,player_id,uses,max_uses,created_at")
      .single();
    if (error) {
      toast(errMsg(error));
      return null;
    }
    const inv = row as Inv;
    setInvites((m) => new Map(m).set(p.id, inv));
    return inv;
  }
  const message = (p: Player, code: string) =>
    adult
      ? `Hi ${first(p)}! ${data.club.name} is using Overlap for ${team.name}. Join to see training and matches and reply in one tap: ${link(code)}`
      : `Hi! ${data.club.name} is trialling Overlap for ${team.name}. Join to see ${first(p)}'s training and matches and reply in one tap: ${link(code)}`;
  const fam = (n: number) => (adult ? (n === 1 ? "player" : "players") : n === 1 ? "family" : "families");

  async function share(p: Player) {
    setBusy(p.id);
    const inv = await inviteFor(p);
    if (inv) {
      const text = message(p, inv.code);
      try {
        if (navigator.share) await navigator.share({ text });
        else {
          await navigator.clipboard.writeText(text);
          toast(`Invite for ${adult ? first(p) : `${first(p)}'s family`} copied. Paste it into a text or WhatsApp.`);
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          await navigator.clipboard.writeText(text).catch(() => {});
          toast("Invite copied");
        }
      }
    }
    setBusy(null);
  }
  async function send(items: { p: Player; to: string }[]) {
    const ready: { code: string; email: string }[] = [];
    for (const { p, to } of items) {
      const inv = await inviteFor(p);
      if (inv) ready.push({ code: inv.code, email: to });
    }
    if (!ready.length) return 0;
    const r = await fetch("/api/invites/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: ready }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; sent?: number; error?: string };
    if (!j.ok) {
      toast(j.error ?? "Couldn't send the email.");
      return 0;
    }
    await load();
    return j.sent ?? 0;
  }
  async function emailOne(p: Player) {
    const to = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return toast("That email address doesn't look right.");
    setBusy(p.id);
    const n = await send([{ p, to }]);
    setBusy(null);
    if (n) {
      toast(`Invite emailed to ${to}`);
      setEmailFor(null);
      setEmail("");
    }
  }
  async function remindOne(p: Player, to: string) {
    setBusy(p.id);
    const n = await send([{ p, to }]);
    setBusy(null);
    if (n) toast(`Reminder sent to ${to}`);
  }
  const emailed = missing.filter((p) => invites.get(p.id)?.sent_to);
  async function remindAll() {
    if (!confirm(`Email a reminder to ${emailed.length} ${fam(emailed.length)}?`)) return;
    setBusy("all");
    let n = 0;
    for (let i = 0; i < emailed.length; i += 20) n += await send(emailed.slice(i, i + 20).map((p) => ({ p, to: invites.get(p.id)!.sent_to! })));
    setBusy(null);
    toast(n ? `Reminders sent to ${n} ${fam(n)}` : "No reminders were sent.");
  }

  return (
    <section className="join-track" id="join" aria-labelledby="join-h">
      <button type="button" className="join-head" aria-expanded={open} onClick={() => setOpen((o) => !o)} disabled={!missing.length}>
        <span>
          <b id="join-h">{missing.length ? `${missing.length} ${fam(missing.length)} ${missing.length === 1 ? "hasn't" : "haven't"} joined yet` : adult ? "Every player has joined ✓" : "Every family has joined ✓"}</b>
          <small>
            {adult ? `${joined} of ${players.length} players are on Overlap` : `${joined} of ${players.length} players have a family on Overlap`}
          </small>
        </span>
        <span className="join-bar" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </span>
        {missing.length > 0 && <span className="chev" aria-hidden="true">{open ? "▴" : "▾"}</span>}
      </button>
      {open && missing.length > 0 && (
        <>
          <ul className="join-list">
            {missing.map((p) => {
              const inv = invites.get(p.id);
              const status = inv?.sent_to
                ? `Emailed ${inv.sent_to} ${timeAgo(inv.sent_at!)}${(inv.sent_count ?? 0) > 1 ? ` (${inv.sent_count} times)` : ""}`
                : inv
                  ? `Invite link made ${timeAgo(inv.created_at)}, not used yet`
                  : "Not invited yet";
              return (
                <li key={p.id}>
                  <div className="join-who">
                    <b>{p.full_name}</b>
                    <small>{status}</small>
                  </div>
                  <div className="join-acts">
                    <button type="button" className="btn sm" disabled={!!busy} onClick={() => share(p)}>
                      Share link
                    </button>
                    {inv?.sent_to ? (
                      <button type="button" className="btn sm" disabled={!!busy} onClick={() => remindOne(p, inv.sent_to!)}>
                        {busy === p.id ? "Sending…" : "Send again"}
                      </button>
                    ) : (
                      <button type="button" className="btn sm" disabled={!!busy} onClick={() => { setEmailFor(emailFor === p.id ? null : p.id); setEmail(""); }}>
                        Email
                      </button>
                    )}
                  </div>
                  {emailFor === p.id && (
                    <form className="join-email" onSubmit={(e) => { e.preventDefault(); emailOne(p); }}>
                      <input className="input" type="email" autoFocus placeholder={adult ? `${first(p)}'s email` : `${first(p)}'s parent's email`} value={email} onChange={(e) => setEmail(e.target.value)} aria-label={adult ? `Email for ${p.full_name}` : `Email for ${p.full_name}'s family`} />
                      <button className="btn primary sm" type="submit" disabled={!!busy}>
                        {busy === p.id ? "Sending…" : "Send invite"}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
          {emailed.length > 1 && (
            <button type="button" className="btn" disabled={!!busy} onClick={remindAll}>
              {busy === "all" ? "Sending…" : `Email a reminder to all ${emailed.length}`}
            </button>
          )}
          <p className="muted join-note">{adult ? "Each link joins one player to their own profile. Links last 60 days." : "Each link joins one family to their own player, and a second parent can use it too. Links last 60 days."}</p>
        </>
      )}
    </section>
  );
}
