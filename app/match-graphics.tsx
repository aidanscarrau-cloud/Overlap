import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import type { ReactNode } from "react";

/* Matchday graphics for the club's socials, in a broadcast style: heavy italic condensed type, the club's
 * colours in sharp diagonal panels, and a footer bar. 1080 x 1350, Instagram's portrait size. */

export const graphicSize = { width: 1080, height: 1350 };
export type GraphicKind = "fixture" | "lineup" | "goal" | "result" | "potm";

export type GPlayer = { first: string; last: string; shirt: number | null; position?: string | null };
export type GraphicData = {
  club: { name: string; logo?: string | null; primary?: string | null; accent?: string | null };
  team: string;
  pro: boolean;
  opponent: string;
  homeAway: "home" | "away" | "neutral";
  date: string; // e.g. "SAT 20 DEC"
  kickoff: string; // e.g. "3:00PM"
  venue: string;
  competition: string;
  ourScore: number | null;
  theirScore: number | null;
  // Starting XI: x/y on the pitch (0-100), and the bench.
  starters?: { x: number; y: number; p: GPlayer }[];
  bench?: GPlayer[];
  formation?: string;
  // Goal
  scorer?: GPlayer | null;
  assist?: GPlayer | null;
  minute?: number | null;
  // Result: our scorers with minutes
  scorers?: { p: GPlayer; minutes: (number | null)[] }[];
  // Player of the match
  potm?: GPlayer | null;
  potmStats?: { n: number | string; l: string }[];
  // The team's clean sheets this season, counting this match (full time only).
  cleanSheets?: number;
};

const font = (name: string) => readFile(new URL(`./og-fonts/${name}`, import.meta.url));

const hex = (v: string | null | undefined, d: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
function lum(h: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Mix a colour towards black (amt < 0) or white (amt > 0). */
function shade(h: string, amt: number) {
  const t = amt < 0 ? 0 : 255;
  const a = Math.abs(amt);
  const c = [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - a) + t * a));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

async function logoData(url: string | null | undefined) {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") || "image/png";
    if (!/^image\/(png|jpeg|webp|svg\+xml|gif)/.test(type)) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

/** Junior teams never show a child's full name publicly: "Ben K.". Pro teams use full names. */
export function nameParts(p: GPlayer, pro: boolean) {
  const first = p.first.trim();
  const last = p.last.trim();
  if (pro) return { small: first, big: last || first };
  return { small: "", big: last ? `${first} ${last.charAt(0)}.` : first };
}
const shortName = (p: GPlayer, pro: boolean) => (pro ? p.last || p.first : nameParts(p, false).big);

const initials = (s: string) =>
  s
    .replace(/\b(fc|sc|afc|club|football|soccer|the|united|city)\b/gi, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || s.charAt(0).toUpperCase();

export async function matchGraphic(kind: GraphicKind, d: GraphicData) {
  const primary = hex(d.club.primary, "#14213d");
  const accent = hex(d.club.accent, "#f29130");
  // A dark, rich base from the club colour, so white type always reads.
  const base = lum(primary) > 0.25 ? shade(primary, -0.82) : shade(primary, -0.45);
  const panel = lum(primary) > 0.25 ? shade(primary, -0.55) : primary;
  const accentInk = lum(accent) > 0.45 ? "#0b0c10" : "#ffffff";
  const [black, heavy, cond, bodyFont, bodySemi, logo] = await Promise.all([
    font("barlow-condensed-latin-900-italic.woff"),
    font("barlow-condensed-latin-800-italic.woff"),
    font("barlow-condensed-latin-600-normal.woff"),
    font("barlow-latin-500-normal.ttf"),
    font("barlow-latin-600-normal.ttf"),
    logoData(d.club.logo),
  ]);

  const H = "Display"; // 900 italic
  const H8 = "Display8"; // 800 italic
  const C = "Cond"; // 600 condensed upright
  const ours = d.club.name;
  const ourScore = d.ourScore ?? 0;
  const theirScore = d.theirScore ?? 0;

  const Badge = ({ size, us }: { size: number; us: boolean }) =>
    us && logo ? (
      <img src={logo} width={size} height={size} style={{ objectFit: "contain" }} alt="" />
    ) : (
      <div
        style={{
          width: size, height: size, borderRadius: size, display: "flex", alignItems: "center", justifyContent: "center",
          background: us ? accent : "rgba(255,255,255,.1)", border: us ? "none" : "4px solid rgba(255,255,255,.35)",
          color: us ? accentInk : "#fff", fontFamily: H, fontSize: size * 0.4, letterSpacing: -1,
        }}
      >
        {initials(us ? ours : d.opponent)}
      </div>
    );

  // The giant word that sits behind each graphic.
  const ghost: Record<GraphicKind, string> = { fixture: "MATCHDAY", lineup: "XI", goal: "GOAL", result: "FT", potm: "MVP" };

  const showKo = kind === "fixture" || kind === "lineup";
  const Kicker = ({ text }: { text: string }) =>
    text ? <div style={{ display: "flex", fontFamily: C, fontSize: 30, letterSpacing: 7, color: accent, textTransform: "uppercase" }}>{text}</div> : null;
  const frame = (word: string, children: ReactNode) => (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative", background: base, color: "#fff", fontFamily: "Body", overflow: "hidden" }}>
      {/* Diagonal colour slabs */}
      <div style={{ position: "absolute", left: -300, top: -200, width: 1100, height: 2000, background: `linear-gradient(180deg, ${panel} 0%, ${shade(panel, -0.25)} 100%)`, transform: "rotate(18deg)", display: "flex" }} />
      <div style={{ position: "absolute", left: 260, top: 150, width: 1400, height: 44, background: accent, transform: "rotate(50deg)", display: "flex" }} />
      <div style={{ position: "absolute", left: 318, top: 104, width: 1400, height: 12, background: accent, opacity: 0.6, transform: "rotate(50deg)", display: "flex" }} />
      <div style={{ position: "absolute", left: 360, top: 66, width: 1400, height: 4, background: "#ffffff", opacity: 0.35, transform: "rotate(50deg)", display: "flex" }} />
      {/* Fine diagonal texture */}
      <div style={{ position: "absolute", inset: 0, display: "flex", backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,.035) 0px, rgba(255,255,255,.035) 2px, transparent 2px, transparent 14px)" }} />
      {/* Light from the top */}
      <div style={{ position: "absolute", inset: 0, display: "flex", background: "radial-gradient(ellipse at 30% -10%, rgba(255,255,255,.18) 0%, rgba(255,255,255,0) 55%)" }} />
      {/* Ghost word */}
      <div
        style={{
          position: "absolute", left: -30, right: -30, top: word.length > 4 ? 560 : 300, display: "flex", justifyContent: "center",
          fontFamily: H, fontSize: word.length > 4 ? 300 : 620, lineHeight: 0.8, letterSpacing: -6, color: "rgba(255,255,255,.04)",
        }}
      >
        {word}
      </div>

      {/* Top bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "52px 64px 0", position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <Badge size={86} us />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: H8, fontSize: 38, letterSpacing: 0.5, lineHeight: 1, textTransform: "uppercase" }}>{ours}</div>
            <div style={{ fontFamily: C, fontSize: 26, letterSpacing: 3, color: "rgba(255,255,255,.7)", textTransform: "uppercase", marginTop: 4 }}>{d.team}</div>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", flex: 1, position: "relative", padding: "0 64px" }}>{children}</div>

      {/* Footer bar */}
      <div style={{ display: "flex", position: "relative", height: 96, alignItems: "stretch" }}>
        <div style={{ display: "flex", alignItems: "center", background: accent, color: accentInk, padding: "0 40px 0 64px", fontFamily: H, fontSize: 40, letterSpacing: 1, textTransform: "uppercase" }}>
          {d.date}
        </div>
        <div style={{ display: "flex", width: 60, background: `linear-gradient(105deg, ${accent} 50%, #ffffff 50%)` }} />
        <div style={{ display: "flex", flex: 1, alignItems: "center", background: "#fff", color: "#0b0c10", padding: "0 64px 0 10px", fontFamily: C, fontSize: 28, letterSpacing: 2, textTransform: "uppercase" }}>
          {[showKo && d.kickoff && `KO ${d.kickoff}`, d.venue].filter(Boolean).join("  ·  ")}
        </div>
      </div>
    </div>
  );

  const Team = ({ us, align }: { us: boolean; align: "flex-start" | "flex-end" | "center" }) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 20, width: 380 }}>
      <Badge size={190} us={us} />
      <div style={{ display: "flex", fontFamily: H8, fontSize: 50, lineHeight: 0.95, textTransform: "uppercase", textAlign: align === "center" ? "center" : align === "flex-end" ? "right" : "left", justifyContent: align }}>
        {us ? ours : d.opponent}
      </div>
    </div>
  );
  const awayFirst = d.homeAway === "away";

  let body: ReactNode;

  if (kind === "fixture") {
    body = (
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 70 }}>
          <Kicker text={d.competition || (d.homeAway === "away" ? "Away day" : d.homeAway === "home" ? "Home game" : "Next up")} />
          <div style={{ display: "flex", fontFamily: H, fontSize: 230, lineHeight: 0.82, letterSpacing: -4, marginTop: 10 }}>MATCH</div>
          <div style={{ display: "flex", fontFamily: H, fontSize: 230, lineHeight: 0.82, letterSpacing: -4, color: accent }}>DAY</div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", marginTop: 20 }}>
          <Team us={!awayFirst} align="center" />
          <div style={{ display: "flex", fontFamily: H, fontSize: 90, color: accent, marginTop: -70 }}>VS</div>
          <Team us={awayFirst} align="center" />
        </div>
      </div>
    );
  } else if (kind === "lineup") {
    const starters = d.starters ?? [];
    const bench = d.bench ?? [];
    // Two players with the same surname get their initial: "H. WALKER".
    const count = new Map<string, number>();
    [...starters.map((s) => s.p), ...bench].forEach((p) => count.set(shortName(p, d.pro), (count.get(shortName(p, d.pro)) ?? 0) + 1));
    const label = (p: GPlayer) => (d.pro && (count.get(shortName(p, true)) ?? 0) > 1 ? `${p.first.charAt(0)}. ${shortName(p, true)}` : shortName(p, d.pro));
    body = (
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 40 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <Kicker text={d.competition} />
            <div style={{ display: "flex", fontFamily: H, fontSize: 132, lineHeight: 0.85, letterSpacing: -3 }}>STARTING XI</div>
            <div style={{ display: "flex", fontFamily: C, fontSize: 32, letterSpacing: 4, color: "rgba(255,255,255,.75)", marginTop: 8, textTransform: "uppercase" }}>
              {`${d.homeAway === "away" ? "@" : "vs"} ${d.opponent}`}
            </div>
          </div>
          {d.formation && <div style={{ display: "flex", fontFamily: H, fontSize: 56, color: accent }}>{d.formation}</div>}
        </div>
        {/* Pitch */}
        <div style={{ display: "flex", position: "relative", marginTop: 26, height: 700, border: "3px solid rgba(255,255,255,.28)", background: "linear-gradient(180deg, rgba(4,8,20,.62), rgba(4,8,20,.78))" }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 0, borderTop: "3px solid rgba(255,255,255,.2)", display: "flex" }} />
          <div style={{ position: "absolute", left: "50%", top: "50%", width: 170, height: 170, marginLeft: -85, marginTop: -85, borderRadius: 170, border: "3px solid rgba(255,255,255,.2)", display: "flex" }} />
          <div style={{ position: "absolute", left: "26%", right: "26%", top: 0, height: 120, border: "3px solid rgba(255,255,255,.2)", borderTop: "none", display: "flex" }} />
          <div style={{ position: "absolute", left: "26%", right: "26%", bottom: 0, height: 120, border: "3px solid rgba(255,255,255,.2)", borderBottom: "none", display: "flex" }} />
          {starters.map((s, i) => (
            <div key={i} style={{ position: "absolute", left: `${s.x}%`, top: `${Math.min(94, Math.max(6, s.y))}%`, width: 210, marginLeft: -105, marginTop: -50, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ width: 64, height: 64, borderRadius: 64, display: "flex", alignItems: "center", justifyContent: "center", background: s.p.position === "GK" ? "#fff" : accent, color: s.p.position === "GK" ? "#0b0c10" : accentInk, fontFamily: H, fontSize: 36, boxShadow: "0 6px 18px rgba(0,0,0,.45)" }}>
                {s.p.shirt ?? ""}
              </div>
              <div style={{ display: "flex", marginTop: 8, padding: "3px 12px", background: "rgba(0,0,0,.55)", fontFamily: H8, fontSize: 28, letterSpacing: 0.5, textTransform: "uppercase", whiteSpace: "nowrap" }}>
                {label(s.p)}
              </div>
            </div>
          ))}
        </div>
        {bench.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 24, flexWrap: "wrap" }}>
            <div style={{ display: "flex", background: accent, color: accentInk, padding: "4px 14px", fontFamily: H, fontSize: 28, letterSpacing: 2 }}>BENCH</div>
            <div style={{ display: "flex", flex: 1, fontFamily: C, fontSize: 28, letterSpacing: 1, textTransform: "uppercase", color: "rgba(255,255,255,.85)" }}>
              {bench.map((p) => `${p.shirt != null ? p.shirt + " " : ""}${label(p)}`).join("  ·  ")}
            </div>
          </div>
        )}
      </div>
    );
  } else if (kind === "goal") {
    const n = d.scorer ? nameParts(d.scorer, d.pro) : { small: "", big: ours };
    body = (
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
        <Kicker text={d.competition} />
        <div style={{ display: "flex", alignItems: "flex-end", gap: 24, marginTop: 10 }}>
          <div style={{ display: "flex", fontFamily: H, fontSize: 300, lineHeight: 0.8, letterSpacing: -8, color: accent }}>GOAL</div>
          {d.minute != null && <div style={{ display: "flex", fontFamily: H, fontSize: 110, lineHeight: 0.9, color: "#fff" }}>{`${d.minute}'`}</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 60 }}>
          {n.small && <div style={{ display: "flex", fontFamily: C, fontSize: 52, letterSpacing: 6, textTransform: "uppercase", color: "rgba(255,255,255,.8)" }}>{n.small}</div>}
          <div style={{ display: "flex", fontFamily: H, fontSize: n.big.length > 10 ? 140 : 180, lineHeight: 0.85, letterSpacing: -3, textTransform: "uppercase" }}>{n.big}</div>
          {d.scorer?.shirt != null && <div style={{ display: "flex", fontFamily: C, fontSize: 32, letterSpacing: 4, marginTop: 14, color: accent }}>{`NO. ${d.scorer.shirt}`}</div>}
          {d.assist && <div style={{ display: "flex", fontFamily: C, fontSize: 32, letterSpacing: 3, marginTop: 10, color: "rgba(255,255,255,.75)", textTransform: "uppercase" }}>{`Assist: ${nameParts(d.assist, d.pro).small ? `${d.assist.first} ${d.assist.last}` : nameParts(d.assist, false).big}`}</div>}
        </div>
        <Score />
      </div>
    );
  } else if (kind === "result") {
    const result = ourScore > theirScore ? "WIN" : ourScore < theirScore ? "LOSS" : "DRAW";
    const scorers = d.scorers ?? [];
    body = (
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 50 }}>
          <Kicker text={d.competition} />
          <div style={{ display: "flex", fontFamily: H, fontSize: 150, lineHeight: 0.85, letterSpacing: -3 }}>FULL TIME</div>
        </div>
        {d.pro ? null : result === "WIN" ? <div style={{ display: "flex", fontFamily: C, fontSize: 34, letterSpacing: 8, color: accent, marginTop: 6 }}>WHAT A RESULT</div> : null}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 70 }}>
          <Team us={!awayFirst} align="center" />
          <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: -70 }}>
            <div style={{ display: "flex", fontFamily: H, fontSize: 170, lineHeight: 0.9 }}>{awayFirst ? theirScore : ourScore}</div>
            <div style={{ display: "flex", width: 34, height: 10, background: accent }} />
            <div style={{ display: "flex", fontFamily: H, fontSize: 170, lineHeight: 0.9 }}>{awayFirst ? ourScore : theirScore}</div>
          </div>
          <Team us={awayFirst} align="center" />
        </div>
        {scorers.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 50, alignItems: awayFirst ? "flex-end" : "flex-start" }}>
            {scorers.slice(0, 6).map((s, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: H8, fontSize: 36, textTransform: "uppercase", lineHeight: 1.25 }}>
                <div style={{ display: "flex", width: 14, height: 14, borderRadius: 14, background: accent }} />
                {`${d.pro ? `${s.p.first.charAt(0)}. ${s.p.last || s.p.first}` : shortName(s.p, false)}${s.minutes.some((m) => m != null) ? "  " + s.minutes.filter((m) => m != null).map((m) => `${m}'`).join(", ") : s.minutes.length > 1 ? `  x${s.minutes.length}` : ""}`}
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 40 }}>
          <div style={{ display: "flex", padding: "8px 22px", background: result === "WIN" ? accent : "rgba(255,255,255,.14)", color: result === "WIN" ? accentInk : "#fff", fontFamily: H, fontSize: 40, letterSpacing: 4 }}>
            {result}
          </div>
          {theirScore === 0 && d.theirScore != null && (
            <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "8px 22px", border: `3px solid ${accent}`, fontFamily: H, fontSize: 40, letterSpacing: 4 }}>
              CLEAN SHEET
              {d.cleanSheets ? <div style={{ display: "flex", fontFamily: C, fontSize: 26, letterSpacing: 3, color: accent }}>{`NO. ${d.cleanSheets} THIS SEASON`}</div> : null}
            </div>
          )}
        </div>
      </div>
    );
  } else {
    const p = d.potm;
    const n = p ? nameParts(p, d.pro) : { small: "", big: "" };
    const stats = d.potmStats ?? [];
    body = (
      <div style={{ display: "flex", flexDirection: "column", flex: 1, position: "relative" }}>
        {p?.shirt != null && (
          <div style={{ position: "absolute", right: -40, top: 60, display: "flex", fontFamily: H, fontSize: 620, lineHeight: 0.8, color: accent, opacity: 0.16 }}>{p.shirt}</div>
        )}
        <div style={{ display: "flex", flexDirection: "column", marginTop: 80 }}>
          <Kicker text={d.competition} />
          <div style={{ display: "flex", fontFamily: C, fontSize: 40, letterSpacing: 10, color: "#fff", marginTop: 14 }}>PLAYER OF THE</div>
          <div style={{ display: "flex", fontFamily: H, fontSize: 210, lineHeight: 0.82, letterSpacing: -4 }}>MATCH</div>
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", marginBottom: 30 }}>
          {n.small && <div style={{ display: "flex", fontFamily: C, fontSize: 56, letterSpacing: 6, textTransform: "uppercase", color: "rgba(255,255,255,.85)" }}>{n.small}</div>}
          <div style={{ display: "flex", fontFamily: H, fontSize: n.big.length > 10 ? 150 : 190, lineHeight: 0.85, letterSpacing: -3, textTransform: "uppercase" }}>{n.big}</div>
          {p?.position && <div style={{ display: "flex", fontFamily: C, fontSize: 32, letterSpacing: 4, marginTop: 12, color: "rgba(255,255,255,.7)" }}>{`${p.position}${p.shirt != null ? `  ·  NO. ${p.shirt}` : ""}`}</div>}
          {stats.length > 0 && (
            <div style={{ display: "flex", gap: 0, marginTop: 34 }}>
              {stats.map((s, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", padding: "8px 34px 8px 0", marginRight: 34, borderRight: i < stats.length - 1 ? "2px solid rgba(255,255,255,.25)" : "none" }}>
                  <div style={{ display: "flex", fontFamily: H, fontSize: 80, lineHeight: 0.9, color: accent }}>{s.n}</div>
                  <div style={{ display: "flex", fontFamily: C, fontSize: 26, letterSpacing: 3, textTransform: "uppercase", color: "rgba(255,255,255,.8)" }}>{s.l}</div>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", fontFamily: C, fontSize: 30, letterSpacing: 3, marginTop: 30, textTransform: "uppercase", color: "rgba(255,255,255,.65)" }}>
            {`${d.homeAway === "away" ? "@" : "vs"} ${d.opponent}${d.ourScore != null ? `  ·  ${ourScore}-${theirScore}` : ""}`}
          </div>
        </div>
      </div>
    );
  }

  function Score() {
    const left = awayFirst ? d.opponent : ours;
    const right = awayFirst ? ours : d.opponent;
    const l = awayFirst ? theirScore : ourScore;
    const r = awayFirst ? ourScore : theirScore;
    return (
      <div style={{ display: "flex", alignItems: "stretch", marginTop: 70, alignSelf: "flex-start", boxShadow: "0 12px 40px rgba(0,0,0,.4)" }}>
        <div style={{ display: "flex", alignItems: "center", padding: "0 26px", background: "#fff", color: "#0b0c10", fontFamily: H8, fontSize: 34, textTransform: "uppercase" }}>{left}</div>
        <div style={{ display: "flex", alignItems: "center", padding: "6px 26px", background: accent, color: accentInk, fontFamily: H, fontSize: 64 }}>{`${l}-${r}`}</div>
        <div style={{ display: "flex", alignItems: "center", padding: "0 26px", background: "#fff", color: "#0b0c10", fontFamily: H8, fontSize: 34, textTransform: "uppercase" }}>{right}</div>
      </div>
    );
  }

  return new ImageResponse(frame(kind === "potm" && d.potm?.shirt != null ? "" : ghost[kind], body), {
    ...graphicSize,
    fonts: [
      { name: H, data: black, weight: 900, style: "italic" },
      { name: H8, data: heavy, weight: 800, style: "italic" },
      { name: C, data: cond, weight: 600, style: "normal" },
      { name: "Body", data: bodyFont, weight: 500, style: "normal" },
      { name: "Body", data: bodySemi, weight: 600, style: "normal" },
    ],
    headers: { "Cache-Control": "private, max-age=120" },
  });
}
