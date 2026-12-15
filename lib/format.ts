const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseD = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
/* "Today" is the club's day (Australian time), the same on the server and in the browser. Servers run on UTC,
 * so without this, between midnight and mid-morning in Australia the page was drawn for "yesterday" and then
 * redrawn in the browser (a flash, and a tap could be lost). */
export const APP_TZ = "Australia/Sydney";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
export const todayIso = () => dayFmt.format(new Date());
/** The hour now (0–23) in the club's time zone: the same on the server and in the browser. */
const hourFmt = new Intl.DateTimeFormat("en-AU", { timeZone: APP_TZ, hour: "numeric", hourCycle: "h23" });
export const hourNow = () => Number(hourFmt.format(new Date()));
/** The date n days from today (negative for the past), as YYYY-MM-DD. */
export const isoInDays = (n: number) => {
  const d = parseD(todayIso());
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const hhmm = (t: string) => (t || "18:00").slice(0, 5);
export const fmtDay = (s: string) => parseD(s).toLocaleDateString("en-AU", { weekday: "short" });
export const fmtNum = (s: string) => parseD(s).getDate();
export const fmtMon = (s: string) => parseD(s).toLocaleDateString("en-AU", { month: "short" });
export const fmtLongDay = (s: string) => parseD(s).toLocaleDateString("en-AU", { weekday: "long" });
export const fmtLongMon = (s: string) => parseD(s).toLocaleDateString("en-AU", { month: "long" });
export const addMins = (t: string, m: number) => {
  const [h, mm] = hhmm(t).split(":").map(Number);
  const x = h * 60 + mm + m;
  return `${pad(Math.floor(x / 60) % 24)}:${pad(x % 60)}`;
};
export const daysUntil = (s: string) => Math.round((parseD(s).getTime() - parseD(todayIso()).getTime()) / 864e5);
export const whenLabel = (s: string) => {
  const n = daysUntil(s);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`;
};
export const weekKey = (s: string) => {
  const d = parseD(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};
export const weekLabel = (k: string) => {
  const diff = Math.round((parseD(k).getTime() - parseD(weekKey(todayIso())).getTime()) / (7 * 864e5));
  if (diff === 0) return "This week";
  if (diff === 1) return "Next week";
  if (diff === -1) return "Last week";
  return "Week of " + parseD(k).toLocaleDateString("en-AU", { day: "numeric", month: "long" });
};
export const initials = (n: string) =>
  String(n || "?")
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
export const errMsg = (e: unknown) =>
  (e && typeof e === "object" && "message" in e ? String((e as { message: string }).message) : "") || "Something went wrong. Try again.";

/** Times as people say them: "5:30 pm", "6:00 pm". Use for display only; forms keep 24-hour "17:30". */
export const clock = (t: string | null | undefined) => {
  if (!t) return "";
  const [h, m] = hhmm(t).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
/** "5:30 – 6:45 pm" (or "11:30 am – 1 pm" across noon). */
export const clockRange = (start: string, end: string) => {
  const a = clock(start), b = clock(end);
  if (a === b) return a; // no plan yet: just the start
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
};
