"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "../AppProvider";

/* The volunteer roster this person can see: parents get their children's teams, coaches the teams they run. */
export type Duty = {
  id: string; team_id: string; match_id: string | null; date: string; start_time: string | null; role: string; needed: number; note: string;
  label: string; venue: string; home_away: string; volunteers: { user_id: string; name: string }[]; mine: boolean; can_manage: boolean;
};

export function useDuties(days = 56) {
  const { data, supabase } = useApp();
  const [duties, setDuties] = useState<Duty[] | null>(null);
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    const { data: rows, error } = await supabase.rpc("duty_board", { p_club: data.club.id, p_days: days });
    if (error) {
      setMissing(/duty_board/.test(error.message)); // before update 57
      setDuties([]);
      return;
    }
    setDuties((rows ?? []) as Duty[]);
  }, [supabase, data.club.id, days]);
  useEffect(() => {
    load();
  }, [load]);
  return { duties, reload: load, missing };
}

export const open = (d: Duty) => d.volunteers.length < d.needed;

export function dutyWhen(d: Duty) {
  const day = new Date(d.date + "T12:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  if (!d.start_time) return day;
  const [h, m] = d.start_time.split(":").map(Number);
  return `${day}, ${h % 12 || 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}
