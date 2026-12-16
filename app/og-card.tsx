import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { seasonTiles, type SeasonRecap } from "./og-card-tiles";
export type { SeasonRecap };

/* The picture shown when an Overlap link is shared in WhatsApp, Messages or email: in the club's colours,
 * with its badge, so parents can see straight away who it's from and what it's for. 1200 x 630. */

export const ogSize = { width: 1200, height: 630 };

const font = (name: string) => readFile(new URL(`./og-fonts/${name}.ttf`, import.meta.url));

function lum(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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

export async function ogCard(o: { kicker: string; title: string; sub?: string; club?: string | null; logo?: string | null; primary?: string | null; accent?: string | null; action?: string }) {
  const bg = o.primary && /^#[0-9a-f]{6}$/i.test(o.primary) ? o.primary : "#17181c";
  const accent = o.accent && /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : "#f29130";
  const light = lum(bg) > 0.45;
  const ink = light ? "#111318" : "#ffffff";
  const soft = light ? "rgba(17,19,24,.72)" : "rgba(255,255,255,.78)";
  const [condensed, medium, semi, logo] = await Promise.all([font("barlow-condensed-latin-700-normal"), font("barlow-latin-500-normal"), font("barlow-latin-600-normal"), logoData(o.logo)]);
  const title = o.title.length > 70 ? o.title.slice(0, 68) + "…" : o.title;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: bg, color: ink, fontFamily: "Barlow", padding: "64px 72px", position: "relative" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 18, background: accent }} />
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          {logo ? (
            <img src={logo} width={96} height={96} style={{ objectFit: "contain", borderRadius: 18, background: light ? "transparent" : "rgba(255,255,255,.08)" }} alt="" />
          ) : (
            <div style={{ width: 96, height: 96, borderRadius: 22, background: accent, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Barlow Condensed", fontSize: 52, color: lum(accent) > 0.45 ? "#111318" : "#fff" }}>
              {(o.club || "O").trim().charAt(0).toUpperCase()}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 26, fontWeight: 600, color: accent, letterSpacing: 2, textTransform: "uppercase" }}>{o.kicker}</div>
            {o.club && <div style={{ fontSize: 34, fontWeight: 600, color: ink, marginTop: 2 }}>{o.club}</div>}
          </div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center" }}>
          <div style={{ fontFamily: "Barlow Condensed", fontSize: title.length > 40 ? 76 : 96, lineHeight: 1.02, letterSpacing: -1, maxWidth: 1040 }}>{title}</div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 820 }}>
            {o.sub && <div style={{ fontSize: 32, fontWeight: 500, color: soft, lineHeight: 1.3 }}>{o.sub}</div>}
            {o.action && (
              <div style={{ display: "flex" }}>
                <div style={{ background: accent, color: lum(accent) > 0.45 ? "#111318" : "#fff", fontSize: 30, fontWeight: 600, padding: "14px 30px", borderRadius: 999 }}>{o.action}</div>
              </div>
            )}
          </div>
          <div style={{ fontSize: 26, fontWeight: 600, color: soft }}>on Overlap</div>
        </div>
      </div>
    ),
    {
      ...ogSize,
      fonts: [
        { name: "Barlow Condensed", data: condensed, weight: 700, style: "normal" },
        { name: "Barlow", data: medium, weight: 500, style: "normal" },
        { name: "Barlow", data: semi, weight: 600, style: "normal" },
      ],
      headers: { "cache-control": "public, max-age=3600" },
    },
  );
}

/** A moment of pride, as a square picture families can keep or post: big headline, the match or goal, club colours. */
export async function momentCard(o: { headline: string; detail: string; kind: "match" | "goal"; club: string; logo?: string | null; primary?: string | null; accent?: string | null }) {
  const bg = o.primary && /^#[0-9a-f]{6}$/i.test(o.primary) ? o.primary : "#17181c";
  const accent = o.accent && /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : "#f29130";
  const light = lum(bg) > 0.45;
  const ink = light ? "#111318" : "#ffffff";
  const soft = light ? "rgba(17,19,24,.72)" : "rgba(255,255,255,.78)";
  const [condensed, medium, semi, logo] = await Promise.all([font("barlow-condensed-latin-700-normal"), font("barlow-latin-500-normal"), font("barlow-latin-600-normal"), logoData(o.logo)]);
  const head = o.headline.length > 90 ? o.headline.slice(0, 88) + "…" : o.headline;
  const size = head.length > 48 ? 100 : head.length > 30 ? 120 : 140;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: bg, color: ink, fontFamily: "Barlow", padding: "80px 84px", position: "relative" }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 22, background: accent }} />
        <div style={{ position: "absolute", right: -120, bottom: -120, width: 520, height: 520, borderRadius: 999, border: `40px solid ${accent}`, opacity: 0.16 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {logo ? (
            <img src={logo} width={104} height={104} style={{ objectFit: "contain", borderRadius: 20 }} alt="" />
          ) : (
            <div style={{ width: 104, height: 104, borderRadius: 24, background: accent, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Barlow Condensed", fontSize: 58, color: lum(accent) > 0.45 ? "#111318" : "#fff" }}>
              {(o.club || "O").trim().charAt(0).toUpperCase()}
            </div>
          )}
          <div style={{ fontSize: 38, fontWeight: 600 }}>{o.club}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 28 }}>
          <div style={{ fontSize: 34, fontWeight: 600, color: accent, letterSpacing: 3, textTransform: "uppercase" }}>{o.kind === "goal" ? "⭐ Goal reached" : "⭐ Proud moment"}</div>
          <div style={{ fontFamily: "Barlow Condensed", fontSize: size, lineHeight: 1, letterSpacing: -1 }}>{head}</div>
          {o.detail && <div style={{ fontSize: 42, fontWeight: 500, color: soft, lineHeight: 1.25 }}>{o.detail}</div>}
        </div>
        <div style={{ fontSize: 28, fontWeight: 600, color: soft }}>on Overlap</div>
      </div>
    ),
    {
      width: 1080,
      height: 1080,
      fonts: [
        { name: "Barlow Condensed", data: condensed, weight: 700, style: "normal" },
        { name: "Barlow", data: medium, weight: 500, style: "normal" },
        { name: "Barlow", data: semi, weight: 600, style: "normal" },
      ],
      // Private to the family: never kept by shared caches.
      headers: { "cache-control": "private, max-age=600" },
    },
  );
}

/** A player's season as a tall picture (1080 x 1350, the shape phones and Instagram show best). */
export async function seasonCard(r: SeasonRecap, club: { name: string; logo?: string | null; primary?: string | null; accent?: string | null }, pro = false) {
  const bg = club.primary && /^#[0-9a-f]{6}$/i.test(club.primary) ? club.primary : "#17181c";
  const accent = club.accent && /^#[0-9a-f]{6}$/i.test(club.accent) ? club.accent : "#f29130";
  const light = lum(bg) > 0.45;
  const ink = light ? "#111318" : "#ffffff";
  const soft = light ? "rgba(17,19,24,.7)" : "rgba(255,255,255,.75)";
  const tileBg = light ? "rgba(17,19,24,.06)" : "rgba(255,255,255,.08)";
  const [condensed, medium, semi, logo] = await Promise.all([font("barlow-condensed-latin-700-normal"), font("barlow-latin-500-normal"), font("barlow-latin-600-normal"), logoData(club.logo)]);
  const tiles = seasonTiles(r);
  const name = r.full_name.length > 22 ? r.first_name : r.full_name;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: bg, color: ink, fontFamily: "Barlow", padding: "72px 80px", position: "relative" }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 22, background: accent }} />
        <div style={{ position: "absolute", right: -160, top: 260, width: 560, height: 560, borderRadius: 999, border: `44px solid ${accent}`, opacity: 0.14 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {logo ? (
            <img src={logo} width={100} height={100} style={{ objectFit: "contain", borderRadius: 20 }} alt="" />
          ) : (
            <div style={{ width: 100, height: 100, borderRadius: 24, background: accent, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Barlow Condensed", fontSize: 56, color: lum(accent) > 0.45 ? "#111318" : "#fff" }}>
              {(club.name || "O").trim().charAt(0).toUpperCase()}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 36, fontWeight: 600 }}>{club.name}</div>
            {r.team && <div style={{ fontSize: 28, fontWeight: 500, color: soft }}>{r.team}</div>}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 90, gap: 10 }}>
          <div style={{ fontSize: 36, fontWeight: 600, color: accent, letterSpacing: 4, textTransform: "uppercase" }}>{pro ? `${r.year} season` : `🏆 ${r.year} season`}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 26 }}>
            <div style={{ fontFamily: "Barlow Condensed", fontSize: name.length > 14 ? 118 : 150, lineHeight: 1, letterSpacing: -1 }}>{name}</div>
            {r.shirt != null && <div style={{ fontFamily: "Barlow Condensed", fontSize: 80, color: accent }}>{`#${r.shirt}`}</div>}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 70 }}>
          {tiles.map((t) => (
            <div key={t.label} style={{ display: "flex", flexDirection: "column", width: 448, padding: "26px 32px", borderRadius: 28, background: tileBg }}>
              <div style={{ fontFamily: "Barlow Condensed", fontSize: 120, lineHeight: 1 }}>{String(t.n)}</div>
              <div style={{ fontSize: 34, fontWeight: 600, color: soft, marginTop: 4 }}>{t.label}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        {r.best && (
          <div style={{ display: "flex", fontSize: 36, fontWeight: 500, lineHeight: 1.3, color: ink, borderLeft: `8px solid ${accent}`, paddingLeft: 26, marginBottom: 36 }}>
            {`Best moment: ${r.best}`}
          </div>
        )}
        <div style={{ fontSize: 28, fontWeight: 600, color: soft }}>on Overlap</div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      fonts: [
        { name: "Barlow Condensed", data: condensed, weight: 700, style: "normal" },
        { name: "Barlow", data: medium, weight: 500, style: "normal" },
        { name: "Barlow", data: semi, weight: 600, style: "normal" },
      ],
      headers: { "cache-control": "private, max-age=600" },
    },
  );
}

/** A player card as a picture (1080 x 1512, the card's shape), to keep or share. Same design as on screen. */
export async function playerCardImage(
  o: { first: string; last: string; shirt: number | null; position: string; team: string; year: number; stats: { n: number | string; l: string }[]; potm: number; ovr?: number | null },
  club: { name: string; logo?: string | null; primary?: string | null; accent?: string | null },
) {
  const bg = club.primary && /^#[0-9a-f]{6}$/i.test(club.primary) ? club.primary : "#17181c";
  const accent = club.accent && /^#[0-9a-f]{6}$/i.test(club.accent) ? club.accent : "#f29130";
  const gold = "#ffd23f";
  const [condensed, medium, semi, logo] = await Promise.all([font("barlow-condensed-latin-700-normal"), font("barlow-latin-500-normal"), font("barlow-latin-600-normal"), logoData(club.logo)]);
  const last = (o.last || o.first).toUpperCase();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", padding: 40, background: "#0d0e12" }}>
        <div
          style={{
            flex: 1, display: "flex", flexDirection: "column", borderRadius: 64, padding: "64px 70px", color: "#fff", fontFamily: "Barlow",
            border: `10px solid ${gold}`, background: `radial-gradient(circle at 90% 0%, ${accent} 0%, ${bg} 55%, #000 120%)`,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 28 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: o.ovr != null ? "center" : "flex-start" }}>
              <div style={{ fontFamily: "Barlow Condensed", fontSize: 200, lineHeight: 0.85, color: gold }}>{o.ovr != null ? String(o.ovr) : o.shirt != null ? String(o.shirt) : "–"}</div>
              <div style={{ fontSize: 48, fontWeight: 600, letterSpacing: 4, marginTop: 14 }}>{o.position}</div>
              {o.ovr != null && <div style={{ fontSize: 36, fontWeight: 500, opacity: 0.75, marginTop: 4 }}>{`#${o.shirt ?? "–"}`}</div>}
            </div>
            <div style={{ display: "flex", flex: 1 }} />
            {logo ? (
              <img src={logo} width={150} height={150} style={{ objectFit: "contain", borderRadius: 28, background: "rgba(255,255,255,.12)", padding: 12 }} alt="" />
            ) : (
              <div style={{ width: 150, height: 150, borderRadius: 32, background: "rgba(255,255,255,.12)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Barlow Condensed", fontSize: 90 }}>
                {(club.name || "O").charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>
            <svg width="520" height="520" viewBox="0 0 100 100" style={{ opacity: 0.16 }}>
              <path d="M30 10 L40 5 Q50 15 60 5 L70 10 L92 24 L81 42 L72 36 L72 94 L28 94 L28 36 L19 42 L8 24 Z" fill="#ffffff" />
            </svg>
          </div>
          <div style={{ fontSize: 60, fontWeight: 600, opacity: 0.9 }}>{o.first}</div>
          <div style={{ fontFamily: "Barlow Condensed", fontSize: last.length > 11 ? 120 : 160, lineHeight: 0.95 }}>{last}</div>
          <div style={{ fontSize: 40, fontWeight: 600, opacity: 0.8, marginTop: 10 }}>{`${o.team} · ${o.year}`}</div>
          <div style={{ display: "flex", marginTop: 44, paddingTop: 36, borderTop: `4px solid ${gold}` }}>
            {o.stats.map((s) => (
              <div key={s.l} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{ fontFamily: "Barlow Condensed", fontSize: 96, lineHeight: 1 }}>{String(s.n)}</div>
                <div style={{ fontSize: s.l.length > 9 ? 23 : 30, fontWeight: 600, letterSpacing: s.l.length > 9 ? 1 : 3, opacity: 0.8 }}>{s.l.toUpperCase()}</div>
              </div>
            ))}
          </div>
          {o.potm > 0 && <div style={{ display: "flex", justifyContent: "center", marginTop: 30, fontSize: 40, fontWeight: 600, color: gold }}>{`${o.ovr != null ? "" : "⭐ "}Player of the match ×${o.potm}`}</div>}
          <div style={{ display: "flex", justifyContent: "center", marginTop: 26, fontSize: 30, opacity: 0.6 }}>{`${club.name} · on Overlap`}</div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1512,
      fonts: [
        { name: "Barlow Condensed", data: condensed, weight: 700, style: "normal" },
        { name: "Barlow", data: medium, weight: 500, style: "normal" },
        { name: "Barlow", data: semi, weight: 600, style: "normal" },
      ],
      headers: { "cache-control": "private, max-age=600" },
    },
  );
}
