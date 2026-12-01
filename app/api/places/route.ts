import { NextResponse, type NextRequest } from "next/server";

// Find a suburb or town for the club's home ground (Open-Meteo geocoding, free, no key). Signed-in only
// (middleware); nothing about the person is sent.
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ places: [] });
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name: q, count: "6", language: "en", countryCode: "AU" }).toString();
  try {
    const res = await fetch(url, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(6000) });
    const j = (await res.json()) as { results?: { name: string; admin1?: string; admin2?: string; latitude: number; longitude: number }[] };
    return NextResponse.json({ places: (j.results ?? []).map((r) => ({ name: [r.name, r.admin2, r.admin1].filter(Boolean).join(", "), lat: r.latitude, lon: r.longitude })) });
  } catch {
    return NextResponse.json({ places: [] });
  }
}
