/**
 * doctorHome — where a doctor is usually met, for the clinic drawer's map.
 *
 * Only where the map starts (the user, 2026-12-16); the rep still searches,
 * taps the map or uses their location to pick the clinic.
 *
 *   1. a geo-tagged clinic / hospital of the doctor's (Address with
 *      custom_latitude / _longitude, newest), else the doctor's own lat/long
 *      in ERP (Lead.custom_latitude / _longitude)
 *   2. else the doctor's FORCE visits of the last year that carry a
 *      lat/long: the biggest group of 2 or more within 500 m of each other,
 *      at their middle (normal visits are not used or shown)
 *   3. else nothing: the drawer falls back to the phone's own location
 *
 * doctorHome(creds, code) -> Promise<{ ll: [lat, lng], from: "clinic" | "erp" | "visits", visits, recent } | null>
 *   recent  the last 5 force visits with a lat/long, newest first: [{ ll, date }]
 * Read once per doctor and login.
 */
import { fetchLead, fetchVisits, makeConn } from "./DoctorDetail/lib/source";
import { metresBetween } from "./doctorPharmacies";

/** Visits this close together are one place. */
export const NEAR_M = 500;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
};
const pointOf = (lat, lng) => {
  const a = num(lat);
  const b = num(lng);
  return a != null && b != null && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? [a, b] : null;
};

/** The biggest group of points within NEAR_M of one of them: its middle and size. */
export function bestCluster(points) {
  let best = null;
  for (const p of points) {
    const near = points.filter((q) => metresBetween(p, q) <= NEAR_M);
    if (!best || near.length > best.length) best = near;
  }
  if (!best?.length) return null;
  const lat = best.reduce((s, p) => s + p[0], 0) / best.length;
  const lng = best.reduce((s, p) => s + p[1], 0) / best.length;
  return { ll: [+lat.toFixed(6), +lng.toFixed(6)], n: best.length };
}

/** The newest geo-tagged clinic / hospital linked to the doctor: [lat, lng] | null. REST: GraphQL's Address has no lat/long. */
async function clinicPoint(conn, code) {
  const filters = JSON.stringify([
    ["Dynamic Link", "link_doctype", "=", "Lead"],
    ["Dynamic Link", "link_name", "=", code],
    ["address_type", "in", ["Clinic", "Hospital"]], // the doctor's clinic, not a pharmacy (2026-12-16)
    ["custom_latitude", "is", "set"],
    ["disabled", "=", 0],
  ]);
  const fields = JSON.stringify(["name", "custom_latitude", "custom_longitude"]);
  const res = await fetch(`${conn.origin}/api/resource/Address?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&order_by=modified%20desc&limit_page_length=20`, {
    headers: { Accept: "application/json", Authorization: conn.authToken },
  });
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  for (const a of json?.data ?? []) {
    const ll = pointOf(a.custom_latitude, a.custom_longitude);
    if (ll) return ll;
  }
  return null;
}

const cache = new Map();

export function doctorHome(creds, code) {
  if (!code || !creds?.erpUrl || !creds?.authToken) return Promise.resolve(null);
  const key = `${creds.erpUrl}|${creds.authToken}|${code}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const conn = makeConn({ url: creds.erpUrl, token: creds.authToken });
    const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const [clinic, lead, visits] = await Promise.all([
      clinicPoint(conn, code).catch(() => null),
      fetchLead(conn, code).catch(() => null),
      fetchVisits(conn, code, since).catch(() => []),
    ]);
    // Only force visits are shown and counted (the user, 2026-12-16): a
    // participant with custom_is_force_visit ticked. A normal visit carries
    // the doctor's own ERP point (checked on DR-574), so it adds nothing.
    const force = (visits || []).filter((v) => (v.event_participants ?? []).some((p) => Number(p?.custom_is_force_visit) === 1 || p?.custom_is_force_visit === true));
    const pts = force.map((v) => pointOf(v.custom_latitude, v.custom_longitude)).filter(Boolean);
    const recent = force
      .map((v) => ({ ll: pointOf(v.custom_latitude, v.custom_longitude), date: String(v.starts_on || "").slice(0, 10) }))
      .filter((v) => v.ll)
      .slice(0, 5);
    const near = (ll) => pts.filter((q) => metresBetween(ll, q) <= NEAR_M).length;
    if (clinic) return { ll: clinic, from: "clinic", visits: near(clinic), recent };
    const own = pointOf(lead?.custom_latitude, lead?.custom_longitude);
    if (own) return { ll: own, from: "erp", visits: near(own), recent };
    // Visits only when 2 or more agree on a spot (one visit is not enough).
    const c = bestCluster(pts);
    return c && c.n >= 2 ? { ll: c.ll, from: "visits", visits: c.n, recent } : { ll: null, from: null, visits: 0, recent };
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}
