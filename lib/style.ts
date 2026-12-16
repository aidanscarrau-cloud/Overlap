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
