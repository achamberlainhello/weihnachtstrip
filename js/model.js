// Derived views of the trip: which leg a date belongs to, where everyone sleeps,
// and a full day-by-day list with placeholders for dates that aren't planned yet.
import { addDays, zonedParts, now } from "./util.js";

export const isTravel = (leg) => leg.kind === "travel";
export const stayLegs = (trip) => trip.legs.filter((l) => !isTravel(l) && l.place);
export const legById = (trip, id) => trip.legs.find((l) => l.id === id);

export function tripRange(trip) {
  const starts = trip.legs.map((l) => l.start).filter(Boolean).sort();
  const ends = trip.legs.map((l) => l.end || l.start).filter(Boolean).sort();
  return starts.length ? { start: starts[0], end: ends[ends.length - 1] } : null;
}

/** The leg whose nights include `date` (start ≤ date < end). */
export function nightLeg(trip, date) {
  return trip.legs.find((l) => l.start && l.end && l.start <= date && date < l.end)
    || trip.legs.find((l) => isTravel(l) && l.start === date);
}

/** The leg a calendar date "belongs" to: arrival days go to the leg being arrived at. */
export function legForDate(trip, date) {
  return trip.legs.find((l) => l.start === date)
    || nightLeg(trip, date)
    || trip.legs.find((l) => l.end === date);
}

export const placeKeyOf = (trip, day) => day.place || legById(trip, day.leg)?.place || null;

/** The local time zone of a day: its own tz, else the city it's in, else the leg's. */
export function tzOf(trip, day) {
  if (day.tz) return day.tz;
  const leg = legById(trip, day.leg);
  const key = day.place || (leg && leg.place);
  return (key && trip.places[key]?.tz) || leg?.tz || "Europe/Berlin";
}

/** Every date of the trip, using real day entries where they exist. */
export function allDays(trip) {
  const SPECIAL = {
    "12-24": { name: "Christmas Eve", short: "Heiligabend", icon: "🕯️" },
    "12-25": { name: "Christmas Day", short: "Christmas", icon: "🎄" },
  };
  const byDate = new Map(trip.days.map((d) => [d.date, d]));
  const range = tripRange(trip);
  if (!range) return [...trip.days].sort((a, b) => a.date.localeCompare(b.date));
  const out = [];
  for (let d = range.start; d <= range.end; d = addDays(d, 1)) {
    if (byDate.has(d)) { out.push(byDate.get(d)); continue; }
    const leg = legForDate(trip, d);
    if (!leg) continue;
    const special = SPECIAL[d.slice(5)];
    out.push({
      date: d,
      leg: leg.id,
      place: leg.place,
      short: special ? special.short : leg.name,
      title: special ? `${special.name} in ${leg.name}` : `${leg.name}`,
      icon: special ? special.icon : leg.flag || "🎁",
      summary: leg.blurb || "",
      placeholder: true,
      items: [],
    });
  }
  // days outside the leg ranges still show up
  for (const d of trip.days) if (!out.includes(d)) out.push(d);
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function tonight(trip, date) {
  const leg = nightLeg(trip, date);
  if (!leg) return null;
  if (leg.night) return { leg, text: leg.night };
  return { leg, text: leg.stay?.name ? `${leg.stay.name}, ${leg.name}` : leg.name };
}

/** Today's date as seen in Central Europe, where the whole trip happens. */
export const europeToday = () => zonedParts(now(), "Europe/Berlin").date;

/** During the trip: the city we're in today (arrival days count as the new city). Otherwise null. */
export function hereLeg(trip) {
  const range = tripRange(trip);
  const today = europeToday();
  if (!range || today < range.start || today > range.end) return null;
  return legForDate(trip, today) || null;
}
