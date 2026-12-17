import type { Team } from "./types";

/* A team's style (update 66): "junior" keeps celebrations, sparks and friendly wording; "pro" (NPL, seniors) is a
 * professional match-centre feel. Unset, it follows the age group: U13 and younger are junior, U14 and older and
 * senior/open/NPL teams are pro. The same rule as team_style() in the database. */
export type TeamStyle = "junior" | "pro";

export function autoStyle(ageGroup: string | null | undefined): TeamStyle {
  const a = (ageGroup ?? "").toLowerCase();
  if (/(senior|open|men|women|first|reserve|npl|premier|adult|over)/.test(a)) return "pro";
  const n = /(\d+)/.exec(a)?.[1];
  return n && Number(n) >= 14 ? "pro" : "junior";
}

export function teamStyle(t: Pick<Team, "age_group" | "style"> | null | undefined): TeamStyle {
  if (!t) return "junior";
  return t.style ?? autoStyle(t.age_group);
}

/* Adult teams (update 68): players join and reply themselves, no parents. Unset, it follows the age group: senior,
 * open, men's, women's, reserves, over-35s, masters and the like are adult; anything "Under …" is not. */
export function autoAdult(ageGroup: string | null | undefined): boolean {
  const a = (ageGroup ?? "").toLowerCase();
  if (/\bu\s?\d|under/.test(a)) return false;
  return /(senior|open|men|women|adult|over|reserve|first|master|veteran|amateur|social|\bo\s?\d{2}\b|\d{2}\s?\+)/.test(a);
}

export function adultTeam(t: Pick<Team, "age_group" | "adult"> | null | undefined): boolean {
  if (!t) return false;
  return t.adult ?? autoAdult(t.age_group);
}

/** Who sees what the team's members see: "players" for adult teams, "players and parents" otherwise. */
export const audience = (t: Pick<Team, "age_group" | "adult"> | null | undefined) => (adultTeam(t) ? "players" : "players and parents");
