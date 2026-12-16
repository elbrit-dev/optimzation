/**
 * Where a doctor visit is measured to (the user, 16 Dec 2026): the nearest of
 * the Clinic / Hospital addresses mapped to the doctor in ERP. The point on the
 * doctor record is only the fallback, for a doctor with no mapped address.
 *
 * Read only. The ERP script "Event Nearest Doctor Location" follows the same
 * rule and writes the chosen point on the Event.
 */
import { calculateDistanceKm } from "@calendar/components/calendar/helpers";

/** { lat, lng } as numbers, or null when it is not a real point ("0" is not). */
export function toPoint(lat, lng) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!la || !lo || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  return { lat: la, lng: lo };
}

/** The point in `places` ([{ lat, lng }]) nearest to `here`, or null if empty. */
export function nearestPlace(places, here) {
  let best = null;
  let bestKm = Infinity;
  (places ?? []).forEach((place) => {
    const km = calculateDistanceKm(place.lat, place.lng, here.lat, here.lng);
    if (km < bestKm) {
      best = place;
      bestKm = km;
    }
  });
  return best;
}
