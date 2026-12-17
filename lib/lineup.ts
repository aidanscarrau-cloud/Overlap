import { APP_TZ } from "./format";
import type { Match, MatchPlayer } from "./types";

/* Line-up release (update 68). Once the squad is announced, players and parents see who's in it; the starting
 * line-up goes out at 6pm the day before (club time), when the coach releases it, or never for teams that only
 * show the squad. */
export type LineupState = "off" | "held" | "scheduled" | "out";

export function lineupState(m: Match): LineupState {
  if (!m.lineup_out_at) return "off";
  if (m.lineup_out) return "out";
  if (m.lineup_release_at === "infinity") return "held";
  return "scheduled";
}

const fmt = new Intl.DateTimeFormat("en-AU", { timeZone: APP_TZ, weekday: "short", hour: "numeric", minute: "2-digit" });

/** "Fri 6:00 pm" in the club's time zone. */
export function lineupTime(at: string | null | undefined): string {
  if (!at || at === "infinity") return "";
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : fmt.format(d).replace(/\s?([ap])\.?m\.?$/i, (_, a: string) => `${a.toLowerCase()}m`);
}

/** May this person see who starts in this row? Staff always; families once the line-up is out. */
export const roleKnown = (r: MatchPlayer | undefined) => !!r && !r.lineup_hidden;
