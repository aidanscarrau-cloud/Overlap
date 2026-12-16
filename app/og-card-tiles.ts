/* Which season numbers go on a card. Shared by the card picture and the page. */

export type SeasonRecap = {
  year: number; first_name: string; full_name: string; shirt: number | null; team: string | null;
  matches: number; starts: number; minutes: number; goals: number; assists: number; potm: number; wins: number;
  sessions: number; attended: number; goals_reached: number; best: string | null;
  /** Keepers and defenders: games with nothing conceded (update 65). */
  clean_sheets?: number; position?: string;
};

/** The stats worth putting on a card: only what they actually did (no "0 goals" on a 9-year-old's card). */
export function seasonTiles(r: SeasonRecap): { n: number; label: string }[] {
  const all = [
    { n: r.matches, label: r.matches === 1 ? "match" : "matches" },
    { n: r.clean_sheets ?? 0, label: (r.clean_sheets ?? 0) === 1 ? "clean sheet" : "clean sheets" },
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


/** The four numbers on a player card. Keepers and defenders count clean sheets. */
export function cardStats(r: SeasonRecap | null, position: string | null | undefined): { n: number; l: string }[] {
  const g = (k: keyof SeasonRecap) => Number((r?.[k] as number | undefined) ?? 0);
  if (position === "GK") return [{ n: g("matches"), l: "Games" }, { n: g("clean_sheets"), l: "Clean sheets" }, { n: g("wins"), l: "Wins" }, { n: g("attended"), l: "Trainings" }];
  if (position === "DEF") return [{ n: g("matches"), l: "Games" }, { n: g("clean_sheets"), l: "Clean sheets" }, { n: g("goals"), l: "Goals" }, { n: g("attended"), l: "Trainings" }];
  return [{ n: g("matches"), l: "Games" }, { n: g("goals"), l: "Goals" }, { n: g("assists"), l: "Assists" }, { n: g("attended"), l: "Trainings" }];
}
