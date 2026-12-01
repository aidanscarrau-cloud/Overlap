/* Which season numbers go on a card. Shared by the card picture and the page. */

export type SeasonRecap = {
  year: number; first_name: string; full_name: string; shirt: number | null; team: string | null;
  matches: number; starts: number; minutes: number; goals: number; assists: number; potm: number; wins: number;
  sessions: number; attended: number; goals_reached: number; best: string | null;
};

/** The stats worth putting on a card: only what they actually did (no "0 goals" on a 9-year-old's card). */
export function seasonTiles(r: SeasonRecap): { n: number; label: string }[] {
  const all = [
    { n: r.matches, label: r.matches === 1 ? "match" : "matches" },
    { n: r.goals, label: r.goals === 1 ? "goal" : "goals" },
    { n: r.assists, label: r.assists === 1 ? "assist" : "assists" },
    { n: r.attended, label: r.attended === 1 ? "training" : "trainings" },
    { n: r.potm, label: "player of the match" },
    { n: r.wins, label: r.wins === 1 ? "win" : "wins" },
    { n: r.goals_reached, label: r.goals_reached === 1 ? "goal reached" : "goals reached" },
  ];
  const shown = all.filter((t) => t.n > 0).slice(0, 4);
  return shown.length ? shown : [{ n: r.attended, label: "trainings" }];
}

