"use client";

import { useState } from "react";
import { autoAdult, autoStyle } from "@/lib/style";
import { useApp } from "../AppProvider";
import { ConfirmButton, SheetFrame } from "./SheetFrame";
import { errMsg } from "@/lib/format";
import { LogoPicker } from "../LogoPicker";
import { removeLogoFile, uploadLogo } from "@/lib/logo";

export function TeamSheet({ id }: { id: string | null }) {
  const { data, isAdmin, supabase, refresh, close, toast, setTeam } = useApp();
  const t = id ? data.teams.find((x) => x.id === id) : null;
  const [d, setD] = useState({ name: t?.name ?? "", age_group: t?.age_group ?? "", coach_name: t?.coach_name ?? "" });
  const [style, setStyle] = useState<"" | "junior" | "pro">(t?.style ?? "");
  const [reveal, setReveal] = useState<"" | "yes" | "no">(t?.lineup_reveal == null ? "" : t.lineup_reveal ? "yes" : "no");
  const [adult, setAdult] = useState<"" | "yes" | "no">(t?.adult == null ? "" : t.adult ? "yes" : "no");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!isAdmin) return <SheetFrame title="Teams">Only club admins can manage teams.</SheetFrame>;
  const isAdult = adult === "" ? autoAdult(d.age_group) : adult === "yes";
  const nPlayers = t ? data.players.filter((p) => p.team_id === t.id).length : 0;
  const nSessions = t ? data.sessions.filter((s) => s.team_id === t.id).length : 0;

  async function save() {
    if (!d.name.trim()) return setErr("Enter a team name.");
    setBusy(true);
    const row = { name: d.name.trim(), age_group: d.age_group.trim(), coach_name: d.coach_name.trim() };
    const res = t ? await supabase.from("teams").update(row).eq("id", t.id).select("id").single() : await supabase.from("teams").insert({ ...row, club_id: data.club.id }).select("id").single();
    if (res.error) {
      setBusy(false);
      return setErr(errMsg(res.error));
    }
    // The team's style (update 66), saved on its own so an older database still saves the rest.
    if ((t?.style ?? "") !== style) {
      const st = await supabase.from("teams").update({ style: style || null }).eq("id", res.data.id as string);
      if (st.error && !/style/.test(st.error.message)) {
        setBusy(false);
        return setErr(errMsg(st.error));
      }
    }
    // Starting line-up for players and parents (update 68), also saved on its own.
    // and who joins: adult teams have no parents (also update 68).
    const yn = (v: boolean | null | undefined) => (v == null ? "" : v ? "yes" : "no");
    const asBool = (v: "" | "yes" | "no") => (v === "" ? null : v === "yes");
    const change = {
      ...(yn(t?.lineup_reveal) !== reveal ? { lineup_reveal: asBool(reveal) } : {}),
      ...(yn(t?.adult) !== adult ? { adult: asBool(adult) } : {}),
    };
    if (Object.keys(change).length) {
      const lr = await supabase.from("teams").update(change).eq("id", res.data.id as string);
      if (lr.error && !/lineup_reveal|adult/.test(lr.error.message)) {
        setBusy(false);
        return setErr(errMsg(lr.error));
      }
    }
    if (!t) setTeam(res.data.id as string);
    toast(t ? "Team saved" : "Team added");
    close();
    refresh();
  }
  async function remove() {
    setBusy(true);
    const { error } = await supabase.from("teams").delete().eq("id", t!.id);
    if (error) {
      setBusy(false);
      return toast(errMsg(error));
    }
    toast("Team deleted");
    close();
    refresh();
  }

  return (
    <SheetFrame
      title={t ? "Edit team" : "Add team"}
      foot={
        <>
          {t ? <ConfirmButton label="Delete team" onConfirm={remove} disabled={busy} /> : <span className="spacer" />}
          <button className="btn cancel" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : t ? "Save team" : "Add team"}
          </button>
        </>
      }
    >
      <label className="field">
        <span>Team name</span>
        <input className="input" id="t-name" autoFocus maxLength={60} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. U14 Girls" />
      </label>
      <div className="row2">
        <label className="field">
          <span>Age group</span>
          <input className="input" id="t-age" maxLength={40} value={d.age_group} onChange={(e) => setD({ ...d, age_group: e.target.value })} placeholder="e.g. Under 14" />
        </label>
        <label className="field">
          <span>Head coach</span>
          <input className="input" id="t-coach" maxLength={80} value={d.coach_name} onChange={(e) => setD({ ...d, coach_name: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>Style</span>
        <select className="input" id="t-style" value={style} onChange={(e) => setStyle(e.target.value as "" | "junior" | "pro")}>
          <option value="">Automatic: {autoStyle(d.age_group) === "pro" ? "Pro / NPL" : "Junior"} for this age group</option>
          <option value="junior">Junior: celebrations and confetti</option>
          <option value="pro">Pro / NPL: match-centre style</option>
        </select>
        <small className="muted">
          {(style || autoStyle(d.age_group)) === "pro"
            ? "Goals show as a broadcast-style banner, player cards show ratings from coach reviews, and highlights replace proud moments."
            : "Goals and clean sheets get full-screen celebrations, taps get sparks, and player cards show what kids are proud of (no ratings)."}
        </small>
      </label>
      <label className="field">
        <span>Who joins</span>
        <select className="input" id="t-adult" value={adult} onChange={(e) => setAdult(e.target.value as "" | "yes" | "no")}>
          <option value="">Automatic: {autoAdult(d.age_group) ? "players themselves (adults)" : "parents and players"} for this age group</option>
          <option value="yes">Adult team: players join themselves, no parents</option>
          <option value="no">Junior team: parents join for their child (players can too)</option>
        </select>
      </label>
      <label className="field">
        <span>Starting line-up for {isAdult ? "players" : "players and parents"}</span>
        <select className="input" id="t-lineup" value={reveal} onChange={(e) => setReveal(e.target.value as "" | "yes" | "no")}>
          <option value="">Automatic: {(style || autoStyle(d.age_group)) === "pro" ? "released the day before" : "squad only"} for this style</option>
          <option value="yes">Release it: 6pm the day before, or when the coach chooses</option>
          <option value="no">Squad only: they see who&apos;s in, not who starts</option>
        </select>
        <small className="muted">
          {(reveal === "" ? (style || autoStyle(d.age_group)) === "pro" : reveal === "yes")
            ? `${isAdult ? "Players see" : "Players and parents see"} the squad when it's announced, and who starts (with positions) at 6pm the day before. Everyone is told when it's out.`
            : `${isAdult ? "Players see" : "Players and parents see"} who's in the squad when it's announced. Who starts and the positions stay with the coaches.`}
        </small>
      </label>
      {t ? (
        <LogoPicker
          url={t.logo_url}
          label="Team badge (optional)"
          help="Leave empty to use the club logo. PNG, JPG or WebP. You can also drag an image here."
          onPick={async (file) => {
            const url = await uploadLogo(supabase, data.club.id, `team-${t.id}`, file);
            const { error } = await supabase.from("teams").update({ logo_url: url }).eq("id", t.id);
            if (error) throw error;
            await removeLogoFile(supabase, t.logo_url);
            toast("Team badge updated");
            refresh();
          }}
          onRemove={async () => {
            const { error } = await supabase.from("teams").update({ logo_url: null }).eq("id", t.id);
            if (error) throw error;
            await removeLogoFile(supabase, t.logo_url);
            toast("Team badge removed");
            refresh();
          }}
        />
      ) : (
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
          New teams use the club logo. You can add a team badge after saving.
        </p>
      )}
      {t && (nPlayers > 0 || nSessions > 0) && (
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
          Deleting this team also deletes its {nPlayers} players and {nSessions} sessions.
        </p>
      )}
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
    </SheetFrame>
  );
}
