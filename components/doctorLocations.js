/**
 * doctorLocations — the doctor popup's clinics and hospitals.
 *
 *   readClinics      READ   The doctor's ERP Addresses typed Doctor, Clinic
 *                           or Hospital (DoctorDetail/lib/source.js
 *                           fetchAddresses: linked through the Address
 *                           "links" table), plus any added on this visit.
 *                           Live ERP keeps doctors' older addresses as
 *                           "Doctor" (48,502 on 2026-12-09; 675 Clinic, 0
 *                           Hospital); new ones are saved as Clinic or Hospital.
 *   searchPlaces     READ   The design's own free search (main.dc.html
 *                           poiSearch): Photon (OpenStreetMap), health places
 *                           first, then any place; 7s at most.
 *   locateMe         READ   The phone's location, asked the first time the rep
 *                           searches. Without it the search keeps to India and
 *                           shows no distance (the design measured from its
 *                           map; this popup has none).
 *
 *   plusCode         The Google Plus Code (Open Location Code) of a point,
 *                           saved with a new clinic (doctorSave.js).
 *
 * "Directions" searches Google Maps for the address, as the design does for a
 * clinic without a map position.
 */

import { fetchAddresses } from "./DoctorDetail/lib/source";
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

/** The Address types the popup shows and counts: live ERP's older "Doctor", and Clinic / Hospital. */
export const PLACE_TYPES = /^(doctor|clinic|hospital)$/i;

/**
 * An ERP Address (as fetchAddresses gives it) as the design's clinic card.
 * The type pill, for display only (the user's rule, 2026-12-09): a Hospital
 * address "Hospital", a Clinic address "Clinic" (the saved choice wins, even
 * with "hospital" in its name); an older "Doctor" address "Hospital" when its
 * title or first line says "hospital" (any case, "Hospitals" too), else "Clinic".
 * A "Doctor" address carries the DOCTOR's name as its title (the place is on
 * the first line, "Apollo Hospital"), so its card is named by that line; a
 * Clinic / Hospital address is titled with the place's own name.
 */
export function clinicFromAddress(a) {
  const type = String(a?.address_type ?? "").trim().toLowerCase();
  const doctorType = type === "doctor";
  const kind =
    type === "hospital" || (doctorType && /hospital/i.test(`${a?.address_title ?? ""} ${a?.address_line1 ?? ""}`)) ? "Hospital" : "Clinic";
  const raw = doctorType ? a?.address_line1 || a?.address_title : a?.address_title || a?.address_line1;
  const name = titled(String(raw || kind).trim());
  const pinCity = [a?.city, a?.pincode].filter(Boolean).join(" ");
  const addr = titled(joinOnce([a?.address_line1, a?.address_line2, pinCity || a?.city, a?.state], name));
  return { id: a?.name || name, name, kind, addr, map: mapsLink(name, addr) };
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
  // Checked and asked again when ERP answers wrongly (erpChecked). ERP is
  // asked for every address linked to the doctor; the types are kept here.
  const rows = await fetchAddresses(conn, code);
  const fromErp = rows.filter((a) => PLACE_TYPES.test(String(a.address_type ?? "").trim())).map((a) => clinicFromAddress(a));
  const ids = new Set(fromErp.map((c) => c.id));
  return [...fromErp, ...mine.filter((c) => !ids.has(c.id))];
}

/* ------------------------------------------------------------ plus code */

// Google's Open Location Code (github.com/google/open-location-code), the
// standard 10-digit code ("7M52XXXX+XX", about 14 m across).
const OLC_ALPHABET = "23456789CFGHJMPQRVWX";
const OLC_PAIR_PRECISION = 8000; // 20^3: the 10-digit code's cells per degree

/** The full Plus Code of (lat, lng), e.g. "6JXWW4HX+CM"; "" when either is not a number. */
export function plusCode(lat, lng) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return "";
  // Whole cells from the south-west corner (-90, -180), worked in integers as
  // Google's own code does so a point on a cell edge lands the same way.
  const cells = (v) => Math.floor(Math.round(v * OLC_PAIR_PRECISION * 1e6) / 1e6);
  let y = cells(Math.min(Math.max(la, -90), 90) + 90);
  let x = cells((((lo + 180) % 360) + 360) % 360);
  y = Math.min(y, 180 * OLC_PAIR_PRECISION - 1); // the north pole sits in the last row
  let code = "";
  for (let i = 0; i < 5; i += 1) {
    code = OLC_ALPHABET[y % 20] + OLC_ALPHABET[x % 20] + code;
    y = Math.floor(y / 20);
    x = Math.floor(x / 20);
  }
  return code.slice(0, 8) + "+" + code.slice(8);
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
      // The result's badge, and the type a picked place starts on: OSM's tag
      // says hospital -> Hospital; any other health place -> Clinic.
      const kind = /hospital/.test(v) ? "Hospital" : "Clinic";
      const street = [pr.housenumber, pr.street].filter(Boolean).join(" ");
      const area = String(pr.district || pr.locality || "");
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
        line1: joinOnce([street], pr.name),
        line2: joinOnce([area], pr.name),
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
