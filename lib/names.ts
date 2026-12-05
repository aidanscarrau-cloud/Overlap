/* Name matching for spotting mix-ups (a player who joined as their own parent, duplicate accounts). */
const tokens = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[^a-z\s'-]/g, "").split(/\s+/).filter(Boolean);

/** Same person's name: identical, or the same first and last name ("Robert Antony Pratten" / "Robert Pratten"). */
export function sameName(a: string, b: string) {
  const [x, y] = [tokens(a), tokens(b)];
  if (!x.length || !y.length) return false;
  if (x.join(" ") === y.join(" ")) return true;
  return x.length > 1 && y.length > 1 && x[0] === y[0] && x[x.length - 1] === y[y.length - 1];
}

export const nameKey = (a: string) => tokens(a).join(" ");
