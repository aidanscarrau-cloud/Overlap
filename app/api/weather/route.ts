import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Forecast } from "@/lib/weather";

// The forecast at the club's ground for given local times (up to 7 days ahead), from Open-Meteo (free, no
// key). Only the ground's location is sent. Forecasts are cached for 30 minutes.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const clubId = sp.get("club") ?? "";
  const ats = (sp.get("at") ?? "").split(",").filter((a) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(a)).slice(0, 12);
  if (!clubId || !ats.length) return NextResponse.json({ ok: false }, { status: 400 });
  const supabase = await createClient();
  // Members only (the database checks).
  const { data: club } = await supabase.from("clubs").select("ground_lat,ground_lon,timezone").eq("id", clubId).maybeSingle();
  const c = club as { ground_lat: number | null; ground_lon: number | null; timezone: string } | null;
  if (!c || c.ground_lat == null || c.ground_lon == null) return NextResponse.json({ ok: true, forecasts: {} });
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: c.ground_lat.toFixed(3),
    longitude: c.ground_lon.toFixed(3),
    hourly: "temperature_2m,precipitation_probability,weather_code,wind_speed_10m",
    timezone: c.timezone || "Australia/Sydney",
    forecast_days: "8",
  }).toString();
  try {
    const res = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return NextResponse.json({ ok: false, forecasts: {} });
    const j = (await res.json()) as { hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: (number | null)[]; weather_code: number[]; wind_speed_10m: number[] } };
    const h = j.hourly;
    const forecasts: Record<string, Forecast> = {};
    for (const at of ats) {
      const i = h.time.indexOf(at.slice(0, 13) + ":00");
      if (i < 0) continue;
      forecasts[at] = { temp: Math.round(h.temperature_2m[i]), rain: Math.round(h.precipitation_probability[i] ?? 0), code: h.weather_code[i], wind: Math.round(h.wind_speed_10m[i]) };
    }
    return NextResponse.json({ ok: true, forecasts }, { headers: { "cache-control": "private, max-age=900" } });
  } catch {
    return NextResponse.json({ ok: false, forecasts: {} });
  }
}
