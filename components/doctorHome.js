/**
 * doctorHome — where a doctor is usually met, for the clinic drawer's map.
 *
 *   1. the doctor's own lat/long in ERP (Lead.custom_latitude / _longitude)
 *   2. else the doctor's visits of the last year that carry a lat/long
 *      (force visits too): the biggest group of visits within 500 m of
 *      each other, at their middle
 *   3. else nothing: the drawer falls back to the phone's own location
 *
 * doctorHome(creds, code) -> Promise<{ ll: [lat, lng], from: "erp" | "visits", visits, recent } | null>
 *   recent  the last 5 visits with a lat/long, newest first: [{ ll, date }]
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

const cache = new Map();

export function doctorHome(creds, code) {
  if (!code || !creds?.erpUrl || !creds?.authToken) return Promise.resolve(null);
  const key = `${creds.erpUrl}|${creds.authToken}|${code}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const conn = makeConn({ url: creds.erpUrl, token: creds.authToken });
    const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const [lead, visits] = await Promise.all([
      fetchLead(conn, code).catch(() => null),
      fetchVisits(conn, code, since).catch(() => []),
    ]);
    const pts = (visits || []).map((v) => pointOf(v.custom_latitude, v.custom_longitude)).filter(Boolean);
    const recent = (visits || [])
      .map((v) => ({ ll: pointOf(v.custom_latitude, v.custom_longitude), date: String(v.starts_on || "").slice(0, 10) }))
      .filter((v) => v.ll)
      .slice(0, 5);
    const own = pointOf(lead?.custom_latitude, lead?.custom_longitude);
    if (own) return { ll: own, from: "erp", visits: pts.filter((q) => metresBetween(own, q) <= NEAR_M).length, recent };
    const c = bestCluster(pts);
    return c ? { ll: c.ll, from: "visits", visits: c.n, recent } : null;
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}
