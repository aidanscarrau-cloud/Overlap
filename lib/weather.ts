/* Turning a forecast into something a parent or coach can use at a glance. Codes are the WMO weather codes
 * Open-Meteo uses. */

export type Forecast = { temp: number; rain: number; code: number; wind: number };

export function sky(code: number): { icon: string; words: string } {
  if (code === 0) return { icon: "☀️", words: "Clear" };
  if (code <= 2) return { icon: "🌤️", words: "Partly cloudy" };
  if (code === 3) return { icon: "☁️", words: "Cloudy" };
  if (code === 45 || code === 48) return { icon: "🌫️", words: "Foggy" };
  if (code >= 51 && code <= 57) return { icon: "🌦️", words: "Drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: "🌧️", words: "Rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: "🌨️", words: "Snow" };
  if (code >= 95) return { icon: "⛈️", words: "Storms" };
  return { icon: "🌤️", words: "Fair" };
}

/** One short, useful line: what to bring, or a heads-up. Empty when the weather's fine. */
export function advice(f: Forecast): string {
  if (f.code >= 95) return "Storms possible: watch for a cancellation";
  if (f.rain >= 60) return "Rain likely: bring a jacket";
  if (f.rain >= 30) return "Chance of showers";
  if (f.temp >= 30) return "Hot: bring extra water";
  if (f.wind >= 35) return "Windy";
  if (f.temp <= 8) return "Cold: rug up";
  return "";
}
