import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";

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
