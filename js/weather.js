// Live weather + 16-day forecast from Open-Meteo (free, no API key).
// Only city coordinates are sent; nothing about the trip itself.

const CACHE = "wt.wx.v1";
const MAX_AGE = 30 * 60 * 1000;

export async function loadWeather(trip) {
  const keys = new Set();
  for (const leg of trip.legs) if (leg.place) keys.add(leg.place);
  for (const day of trip.days) keys.add(day.place || legOf(trip, day)?.place);
  keys.delete(undefined);
  const list = [...keys].filter((k) => trip.places[k]);
  if (!list.length) return null;

  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE) || "null");
    if (cached && Date.now() - cached.at < MAX_AGE && cached.keys === list.join(",")) return cached.data;
  } catch { /* ignore */ }

  const lat = list.map((k) => trip.places[k].lat).join(",");
  const lon = list.map((k) => trip.places[k].lon).join(",");
  const url = "https://api.open-meteo.com/v1/forecast"
    + `?latitude=${lat}&longitude=${lon}`
    + "&current=temperature_2m,weather_code,is_day"
    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
    + "&timezone=auto&forecast_days=16";
  const res = await fetch(url);
  if (!res.ok) throw new Error("weather " + res.status);
  const json = await res.json();
  const arr = Array.isArray(json) ? json : [json];
  const data = {};
  list.forEach((k, i) => {
    const r = arr[i];
    if (!r) return;
    const daily = {};
    (r.daily?.time || []).forEach((d, j) => {
      daily[d] = {
        max: r.daily.temperature_2m_max[j],
        min: r.daily.temperature_2m_min[j],
        code: r.daily.weather_code[j],
        pop: r.daily.precipitation_probability_max?.[j],
      };
    });
    data[k] = {
      now: r.current ? { t: r.current.temperature_2m, code: r.current.weather_code, day: r.current.is_day } : null,
      daily,
    };
  });
  try { sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), keys: list.join(","), data })); } catch { /* ignore */ }
  return data;
}

const legOf = (trip, day) => trip.legs.find((l) => l.id === day.leg);

export function wxIcon(code, isDay = 1) {
  if (code == null) return "";
  if (code === 0) return isDay ? "☀️" : "🌙";
  if (code <= 2) return isDay ? "🌤️" : "☁️";
  if (code === 3) return "☁️";
  if (code === 45 || code === 48) return "🌫️";
  if (code >= 51 && code <= 57) return "🌦️";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "🌧️";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "🌨️";
  if (code >= 95) return "⛈️";
  return "🌡️";
}

export function wxWords(code) {
  if (code == null) return "";
  if (code === 0) return "Clear";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Foggy";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorms";
  return "";
}

export function temp(c, unit, withUnit = true) {
  if (c == null || Number.isNaN(c)) return "–";
  const v = unit === "C" ? Math.round(c) : Math.round((c * 9) / 5 + 32);
  return withUnit ? `${v}°${unit}` : `${v}°`;
}
