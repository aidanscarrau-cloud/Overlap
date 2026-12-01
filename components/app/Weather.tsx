"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { advice, sky, type Forecast } from "@/lib/weather";

/* The forecast for a training or match at the club's ground: "🌧️ 17° · 70% rain · Rain likely: bring a jacket".
 * Shown up to 7 days ahead, once a club admin has set the home ground on the Club page. */

const cache = new Map<string, Promise<Record<string, Forecast>>>();
function load(club: string, at: string) {
  const key = `${club}:${at}`;
  if (!cache.has(key))
    cache.set(
      key,
      fetch(`/api/weather?club=${club}&at=${encodeURIComponent(at)}`)
        .then((r) => r.json())
        .then((j: { forecasts?: Record<string, Forecast> }) => j.forecasts ?? {})
        .catch(() => ({})),
    );
  return cache.get(key)!;
}

export function Weather({ date, time, className = "" }: { date: string; time: string; className?: string }) {
  const { data } = useApp();
  const at = `${date}T${time.slice(0, 5)}`;
  const [f, setF] = useState<Forecast | null>(null);
  const has = data.club.ground_lat != null && data.club.ground_lon != null;
  const days = (new Date(`${date}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 864e5;
  const inRange = days >= 0 && days <= 7;
  useEffect(() => {
    if (!has || !inRange) return;
    let live = true;
    load(data.club.id, at).then((m) => live && setF(m[at] ?? null));
    return () => {
      live = false;
    };
  }, [has, inRange, data.club.id, at]);
  if (!f) return null;
  const s = sky(f.code);
  const tip = advice(f);
  return (
    <p className={`weather${tip ? " heads-up" : ""} ${className}`} aria-label={`Forecast: ${s.words}, ${f.temp} degrees, ${f.rain}% chance of rain${tip ? `. ${tip}` : ""}`}>
      <span aria-hidden="true">{s.icon}</span> {f.temp}° · {f.rain}% rain{tip ? <b> · {tip}</b> : null}
    </p>
  );
}
