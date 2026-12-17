import { startOfMonth } from "date-fns";
import { calculateDistanceKm } from "@calendar/components/calendar/helpers";
import { doctorPoint, titleCase } from "@calendar/lib/calendar/doctorPlan";

/* Doctor visits for a BE (Planner, step 8 of the Dec 2026 reference): one
   person planning their own day. Pure -- towns, the due filters, travel. */

const DAY = 86400000;
// A doctor not met for this long is due.
export const DUE_DAYS = 30;
// A town further than this from the HQ town needs travel.
export const TRAVEL_KM = 40;
// Towns shown before "More towns".
export const TOWNS_SHOWN = 4;

export const VISIT_FILTERS = [
  { k: "due", label: "Due now" },
  { k: "month", label: "Not met this month" },
  { k: "all", label: "All" },
];

export const daysSince = (ts, now = Date.now()) => (ts == null ? null : Math.max(0, Math.floor((now - ts) / DAY)));

// Never met counts as due and as not met this month.
export function inVisitFilter(key, last, now = new Date()) {
  if (key === "all") return true;
  if (last == null) return true;
  if (key === "month") return last < startOfMonth(now).getTime();
  return daysSince(last, now.getTime()) >= DUE_DAYS;
}

export const hqTown = (hq) => titleCase(String(hq ?? "").replace(/^HQ-/i, ""));
export const townOf = (card) => titleCase(card.city) || hqTown(card.hq) || "Other";

/**
 * The towns the BE's doctors are in, the HQ town first, then by how many
 * doctors. Each carries the middle of its doctors' locations, for travel.
 * -> [{ name, n, at: { lat, lng } | null, home }]
 */
export function townsOf(cards, hq) {
  const home = hqTown(hq);
  const by = new Map();
  cards.forEach((card) => {
    const name = townOf(card);
    const t = by.get(name) ?? { name, n: 0, lat: 0, lng: 0, placed: 0 };
    t.n += 1;
    const p = doctorPoint(card.doctor);
    if (p) {
      t.lat += p.lat;
      t.lng += p.lng;
      t.placed += 1;
    }
    by.set(name, t);
  });
  return [...by.values()]
    .map((t) => ({ name: t.name, n: t.n, home: t.name === home, at: t.placed ? { lat: t.lat / t.placed, lng: t.lng / t.placed } : null }))
    .sort((a, b) => b.home - a.home || b.n - a.n || a.name.localeCompare(b.name));
}

/**
 * Whether a day in `town` means travelling from the HQ town, and from where.
 * Only when both towns have located doctors and are more than TRAVEL_KM
 * apart: a doctor's city is often a suburb of the HQ town, so a different
 * name alone is no sign of travel.
 * -> { from, to, km } | null
 */
export function travelFor(town, towns, hq) {
  const home = towns.find((t) => t.home) ?? null;
  const from = home?.name || hqTown(hq);
  if (!town || !from || town.name === from) return null;
  if (town.at && home?.at) {
    const km = Math.round(calculateDistanceKm(home.at.lat, home.at.lng, town.at.lat, town.at.lng));
    return km > TRAVEL_KM ? { from, to: town.name, km } : null;
  }
  return null;
}

// The note a visit carries when the day needs travel (no ticket is booked).
export const travelNote = (travel) =>
  travel ? `Travel needed: ${travel.from} to ${travel.to} (about ${travel.km} km)` : "";
