/* The public live score (update 67): what anyone with the link sees. */
export type PublicLive = {
  club: string; logo: string | null; primary: string | null; accent: string | null;
  team: string; pro: boolean; opponent: string; home_away: "home" | "away" | "neutral"; venue: string;
  competition: string; round: string; date: string; kickoff: string;
  state: "live" | "ht" | null; status: string; our: number; their: number; minute: number | null;
  events: { id: string; kind: string; minute: number | null; our: number; their: number; ago: number; scorer: string | null; assist: string | null }[];
};
export const tokenOk = (t: string) => /^[A-Za-z0-9_-]{20,40}$/.test(t);
