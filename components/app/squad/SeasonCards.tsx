"use client";

import { useState } from "react";
import { useApp } from "../AppProvider";
import { Modal } from "../fitness/Fitness";
import { pingPush } from "@/lib/push-client";
import { errMsg } from "@/lib/format";
import { fileName, shareImages } from "@/lib/share-image";
import type { Player, Team } from "@/lib/types";

/* End of season: send every family their child's season card, or save them all (presentation night). */
export function SeasonCards({ team, players, onClose }: { team: Team; players: Player[]; onClose: () => void }) {
  const { supabase, toast } = useApp();
  const year = new Date().getFullYear();
  const [busy, setBusy] = useState<string | null>(null);
  async function send() {
    setBusy("send");
    const { data, error } = await supabase.rpc("send_season_cards", { p_team: team.id, p_year: year });
    setBusy(null);
    if (error) return toast(/send_season_cards/.test(error.message) ? "This needs the latest database update (55)." : errMsg(error));
    pingPush();
    const n = (data as number) ?? 0;
    toast(n ? `Sent to ${n} ${n === 1 ? "family" : "families"}` : "Every family has already had theirs");
  }
  async function saveAll() {
    setBusy("save");
    const r = await shareImages(
      players.map((p) => ({ url: `/api/season/${p.id}/card?year=${year}`, name: fileName(`${p.full_name} ${year} season`) })),
      `${team.name} ${year} season cards`,
    );
    setBusy(null);
    if (r === "saved") toast(`${players.length} cards saved`);
    if (!r) toast("Couldn't make the cards. Try again in a moment.");
  }
  return (
    <Modal title={`${team.name} ${year} season cards`} onClose={onClose}>
      <div style={{ display: "grid", gap: 14 }}>
        <p className="muted" style={{ margin: 0 }}>
          A card for each player with their matches, goals, assists, player of the match awards, training and best moment. Each one only shows what they did, so nobody gets a card full of zeros.
        </p>
        <div className="season-acts">
          <button type="button" className="btn primary" disabled={!!busy} onClick={send}>
            {busy === "send" ? "Sending…" : "Send every family their card"}
          </button>
          <small className="muted">Each family is told their child&apos;s card is ready. They only see their own.</small>
        </div>
        <div className="season-acts">
          <button type="button" className="btn" disabled={!!busy || !players.length} onClick={saveAll}>
            {busy === "save" ? `Making ${players.length} cards…` : `Save all ${players.length} cards`}
          </button>
          <small className="muted">For presentation night or printing.</small>
        </div>
      </div>
    </Modal>
  );
}
