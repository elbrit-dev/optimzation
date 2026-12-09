/**
 * doctorLocations — the doctor popup's clinics and hospitals.
 *
 *   readClinics      READ   The doctor's ERP Addresses typed Doctor, Clinic
 *                           or Hospital (DoctorDetail/lib/source.js
 *                           fetchAddresses: linked through the Address
 *                           "links" table), plus any added on this visit.
 *                           Live ERP keeps doctors' addresses as "Doctor"
 *                           (48,502 on 2026-12-09; 675 Clinic, 0 Hospital).
 *   searchPlaces     READ   The design's own free search (main.dc.html
 *                           poiSearch): Photon (OpenStreetMap), health places
 *                           first, then any place; 7s at most.
 *   locateMe         READ   The phone's location, asked the first time the rep
 *                           searches. Without it the search keeps to India and
 *                           shows no distance (the design measured from its
 *                           map; this popup has none).
 *
 * ERP's Address has no map position, so "Directions" searches Google Maps for
 * the address, as the design does for a clinic without one.
 */

import { fetchAddresses } from "./DoctorDetail/lib/source";
import { askChecked, isPermanent } from "./erpChecked";
import { makeConn } from "./features/support-report/data/erpClient";

const PHOTON = "https://photon.komoot.io/api/";
// India, as Photon's box (west, south, east, north).
const INDIA_BOX = "68.1,6.5,97.5,35.7";
const TIMEOUT_MS = 7000;

/* -------------------------------------------------------- clinics (ERP) */

const titled = (s) =>
  String(s ?? "").replace(/\b[A-Za-z][A-Za-z.']*/g, (w) =>
    w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
  );

/** Parts joined once each (case ignored), leaving out any that repeat the name. */
function joinOnce(parts, name) {
  const seen = new Set([String(name ?? "").trim().toLowerCase()]);
  const out = [];
  parts.forEach((x) => {
    const v = String(x ?? "").trim();
    const k = v.toLowerCase();
    if (v && !seen.has(k)) {
      seen.add(k);
      out.push(v);
    }
  });
  return out.join(", ");
}

export function mapsLink(name, addr) {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(joinOnce([name, addr]));
}

/** "Hospital" / "Clinic" from ERP's value (any capitals), else "". */
function kindWord(v) {
  const s = String(v ?? "").trim().toLowerCase();
  return s === "hospital" ? "Hospital" : s === "clinic" ? "Clinic" : "";
}

/** The Address types the popup shows: live ERP's "Doctor", and Clinic / Hospital. */
export const PLACE_TYPES = /^(doctor|clinic|hospital)$/i;

/**
 * An ERP Address (as fetchAddresses gives it) as the design's clinic card.
 * The type pill: the Address's own type when it is Clinic or Hospital. For a
 * "Doctor" address, the doctor's Clinic Type (`clinicType`, ERP's
 * custom_clinic_type) when it is set; otherwise Hospital when the place's
 * name or first line says "hospital", else Clinic.
 * A "Doctor" address carries the DOCTOR's name as its title (the place is on
 * the first line, "Apollo Hospital"), so its card is named by that line.
 */
export function clinicFromAddress(a, clinicType) {
  const type = String(a?.address_type ?? "").trim().toLowerCase();
  const doctorType = type === "doctor";
  const kind =
    kindWord(type) ||
    kindWord(clinicType) ||
    (/hospital/i.test(`${a?.address_title ?? ""} ${a?.address_line1 ?? ""}`) ? "Hospital" : "Clinic");
  const raw = doctorType ? a?.address_line1 || a?.address_title : a?.address_title || a?.address_line1;
  const name = titled(String(raw || kind).trim());
  const pinCity = [a?.city, a?.pincode].filter(Boolean).join(" ");
  const addr = titled(joinOnce([a?.address_line1, a?.address_line2, pinCity || a?.city, a?.state], name));
  return { id: a?.name || name, name, kind, addr, map: mapsLink(name, addr) };
}

/**
 * The doctor's Clinic Type (Lead custom_clinic_type: Hospital / Clinic /
 * Customer), or "". Read on its own: the field is on the test ERP but not on
 * live ERP yet, and asking a Lead for a field ERP does not have fails the whole
 * read. Such an ERP is not asked again until the page reloads; any other
 * failure just means "not set".
 */
const NO_CLINIC_TYPE = new Set();
const CLINIC_TYPE_QUERY = `query DoctorClinicType($name: String!) { Lead(name: $name) { custom_clinic_type } }`;
async function readClinicType(conn, code) {
  if (NO_CLINIC_TYPE.has(conn.endpointUrl)) return "";
  try {
    const d = await askChecked(conn, CLINIC_TYPE_QUERY, { name: code });
    return kindWord(d?.Lead?.custom_clinic_type);
  } catch (e) {
    if (isPermanent(e)) NO_CLINIC_TYPE.add(conn.endpointUrl);
    return "";
  }
}

/** Added on this visit, per login and doctor: shown until the page reloads. */
const added = new Map();
const keyOf = (creds, code) => `${creds?.erpUrl ?? ""}|${creds?.authToken ?? ""}|${code}`;

export function rememberClinics(creds, code, clinics) {
  const k = keyOf(creds, code);
  added.set(k, [...(added.get(k) ?? []), ...clinics]);
}

/**
 * The doctor's clinics and hospitals, newest first, then any added on this
 * visit that ERP does not list yet. Without an ERP login: only those.
 */
export async function readClinics(creds, code) {
  const mine = added.get(keyOf(creds, code)) ?? [];
  if (!code || !creds?.erpUrl || !creds?.authToken) return mine;
  const conn = makeConn({ url: creds.erpUrl, token: creds.authToken });
  // Both reads are checked and asked again when ERP answers wrongly (erpChecked).
  const [rows, clinicType] = await Promise.all([fetchAddresses(conn, code), readClinicType(conn, code)]);
  const fromErp = rows
    .filter((a) => PLACE_TYPES.test(String(a.address_type ?? "").trim()))
    .map((a) => clinicFromAddress(a, clinicType));
  const ids = new Set(fromErp.map((c) => c.id));
  return [...fromErp, ...mine.filter((c) => !ids.has(c.id))];
}

/* --------------------------------------------------------- the search */

/** Kilometres between two [lat, lng] points (the design's haversine). */
export function km(a, b) {
  const R = 6371;
  const d = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * d) / 2) ** 2 + Math.cos(a[0] * d) * Math.cos(b[0] * d) * Math.sin(((b[1] - a[1]) * d) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** "350 m", "4.2 km", "18 km" (the design's). */
export function distText(d) {
  if (!Number.isFinite(d)) return "";
  return d < 1 ? Math.round(d * 1000) + " m" : (d < 10 ? d.toFixed(1) : Math.round(d)) + " km";
}

const TIMED_OUT = Symbol("timed out");
function getOnce(url) {
  return Promise.race([
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(TIMED_OUT), TIMEOUT_MS)),
  ]);
}

/**
 * Photon's answer, or null. A quick failure (no connection for a moment, a
 * busy server) is asked once more; a search that took the full 7s is not,
 * so the rep never waits twice as long.
 */
async function get(url) {
  let r = await getOnce(url);
  if (r === null) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    r = await getOnce(url);
  }
  return r === TIMED_OUT ? null : r;
}

/** Photon's answer as the design's results; only health places with a name. */
function readResults(json, here) {
  return (json?.features ?? [])
    .map((ft) => {
      const pr = ft?.properties ?? {};
      const g = ft?.geometry?.coordinates;
      const v = String(pr.osm_value ?? "");
      const health = pr.osm_key === "healthcare" || (pr.osm_key === "amenity" && /hospital|clinic|doctors|dentist/.test(v));
      if (!g || !pr.name || !health) return null;
      const kind = /hospital/.test(v) ? "Hospital" : "Clinic";
      const street = [pr.housenumber, pr.street].filter(Boolean).join(" ");
      const area = pr.district || pr.locality || "";
      // Photon gives some cities only as their district ("Chennai District").
      const city = String(pr.city || pr.county || pr.district || "").replace(/\s+district$/i, "");
      const ll = [+(+g[1]).toFixed(6), +(+g[0]).toFixed(6)];
      return {
        name: String(pr.name),
        addr: joinOnce([street, area, pr.city || pr.county, pr.postcode], pr.name),
        kind,
        ll,
        dist: here ? distText(km(here, ll)) : "",
        // What ERP's Address is given if this place is saved.
        street: joinOnce([street, area], pr.name),
        city: String(city),
        state: String(pr.state ?? ""),
        pin: String(pr.postcode ?? ""),
      };
    })
    .filter(Boolean);
}

/**
 * Hospitals and clinics matching `q` (3 letters or more), near `here` when it
 * is known. -> { failed: true } when the search could not be reached, else
 * { results } (up to 6).
 */
export async function searchPlaces(q, here) {
  const s = String(q ?? "").trim();
  if (s.length < 3) return { results: [] };
  const near = here ? `&lat=${here[0].toFixed(4)}&lon=${here[1].toFixed(4)}` : `&bbox=${INDIA_BOX}`;
  const base = `${PHOTON}?q=${encodeURIComponent(s)}${near}&limit=10&lang=en`;
  const tags = ["amenity:hospital", "amenity:clinic", "amenity:doctors", "healthcare"]
    .map((x) => "&osm_tag=" + encodeURIComponent(x))
    .join("");
  let json = await get(base + tags);
  if (!json || readResults(json, here).length === 0) json = await get(base);
  if (!json) return { failed: true };
  return { results: readResults(json, here).slice(0, 6) };
}

let located = null;

/** The phone's location as [lat, lng], or null (refused, off, or too slow). Asked once. */
export function locateMe() {
  if (located) return located;
  located = new Promise((resolve) => {
    const g = typeof navigator !== "undefined" ? navigator.geolocation : null;
    if (!g) {
      resolve(null);
      return;
    }
    try {
      g.getCurrentPosition(
        (p) => resolve([p.coords.latitude, p.coords.longitude]),
        () => resolve(null),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 },
      );
    } catch {
      resolve(null);
    }
  });
  // Refused or failed: not asked again until the page reloads.
  return located;
}
