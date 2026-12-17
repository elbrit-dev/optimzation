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
 *   searchPlaces     READ   Google's place search (Places API New) when the
 *                           Google key is set (googleMaps.js): health places
 *                           in India, near the rep. Without the key, or when
 *                           Google fails, the design's own free search
 *                           (main.dc.html poiSearch): Photon (OpenStreetMap),
 *                           health places first, then any place; 7s at most.
 *   pickPlace        READ   A Google result's details (address, map point),
 *                           read only when the rep picks it.
 *   locateMe         READ   The phone's location, asked the first time the rep
 *                           searches. Without it the search keeps to India and
 *                           shows no distance (the design measured from its
 *                           map; this popup has none). { precise: true } is the
 *                           "Use my current location" button: GPS, 10s.
 *   reverseTown      READ   The town and street at a point (Photon reverse;
 *                           never Google's Geocoding, which is off for us).
 *
 *   plusCode         The Google Plus Code (Open Location Code) of a point,
 *                           saved with a new clinic (doctorSave.js).
 *
 * "Directions" searches Google Maps for the address, as the design does for a
 * clinic without a map position.
 */

import { fetchAddresses } from "./DoctorDetail/lib/source";
import { makeConn } from "./features/support-report/data/erpClient";
import { HEALTH_TYPES, googleFailed, googleLib, googleSearchOn, googlePlace, googleSuggest } from "./googleMaps";

const PHOTON = "https://photon.komoot.io/api/";
const PHOTON_REVERSE = "https://photon.komoot.io/reverse";
// India, as Photon's box (west, south, east, north).
const INDIA_BOX = "68.1,6.5,97.5,35.7";
const TIMEOUT_MS = 7000;

/* -------------------------------------------------------- clinics (ERP) */

// ALL-CAPS text from ERP ("SRI KUMARAN CLINIC") in Title Case; text already
// in mixed case ("KMCH Speciality Hospital") is kept as it is, acronyms and all.
const titled = (s) => {
  const t = String(s ?? "");
  if (/[a-z]/.test(t) && /[A-Z]/.test(t)) return t;
  return t.replace(/\b[A-Za-z][A-Za-z.']*/g, (w) =>
    w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
  );
};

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
// Only Clinic and Hospital addresses are the doctor's clinics (the user,
// 2026-12-16: not Doctor-type, not Pharma).
export const PLACE_TYPES = /^(clinic|hospital)$/i;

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
  // The parts too, so an Edit sends the full address back (city, state, PIN).
  const parts = { line1: a?.address_line1 || "", line2: a?.address_line2 || "", city: a?.city || "", state: a?.state || "", pin: a?.pincode || "" };
  return { id: a?.name || name, name, kind, addr, map: mapsLink(name, addr), parts };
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

/* ------------------------------------------------------ Google's search */

const textOf = (t) => (typeof t === "string" ? t : t?.text != null ? String(t.text) : t ? String(t) : "");
const noIndia = (s) => String(s ?? "").replace(/,?\s*India\s*$/i, "").trim();

/**
 * Hospital or Clinic, the read-only tag: "Hospital" when Google types the
 * place as a hospital (hospital, general_hospital, ...) or its name says
 * hospital; anything else is a Clinic.
 */
export function kindOf(types, name) {
  const t = Array.isArray(types) ? types : [];
  return t.some((x) => /hospital/i.test(String(x))) || /hospital/i.test(String(name ?? "")) ? "Hospital" : "Clinic";
}

/**
 * A Google place name without what follows its first " | ": Google often
 * gives "Apollo Hospitals Greams Lane | Hospital in Chennai", and only the
 * part before the bar is the place's name. " - " is left alone (it is often
 * part of the name, as in "Sri Ramachandra - Porur").
 */
export function placeName(s) {
  const t = String(s ?? "").trim();
  const i = t.indexOf(" | ");
  return i > 0 ? t.slice(0, i).trim() : t;
}

/**
 * One Google suggestion as a search result. Only the name, the address line
 * and the type are known until it is picked (pickPlace reads the rest).
 */
export function suggestionResult(p) {
  const name = placeName(textOf(p?.mainText) || textOf(p?.text));
  const m = Number(p?.distanceMeters);
  return {
    name,
    addr: noIndia(textOf(p?.secondaryText)),
    kind: kindOf(p?.types, name),
    ll: null,
    dist: Number.isFinite(m) && m > 0 ? distText(m / 1000) : "",
    placeId: String(p?.placeId ?? ""),
    google: true,
    pred: p,
  };
}

const latOf = (loc) => (typeof loc?.lat === "function" ? loc.lat() : Number(loc?.lat));
const lngOf = (loc) => (typeof loc?.lng === "function" ? loc.lng() : Number(loc?.lng));

/**
 * A picked Google place (its Essentials fields) in the same shape Photon's
 * results have, plus Google's place id:
 *   { name, kind, addr, street, line1, line2, city, state, pin, ll: [lat, lng], placeId }
 * The name is the suggestion's own (`name`): Google's displayName is a paid
 * "Pro" field and is not read.
 *   city   locality, else administrative_area_level_3, else sublocality
 *   state  administrative_area_level_1     pin  postal_code
 */
export function placeFromGoogle(place, name) {
  const parts = Array.isArray(place?.addressComponents) ? place.addressComponents : [];
  const part = (...types) => {
    for (const ty of types) {
      const c = parts.find((x) => Array.isArray(x?.types) && x.types.includes(ty));
      const v = c ? String(c.longText ?? c.long_name ?? "").trim() : "";
      if (v) return v;
    }
    return "";
  };
  const nm = placeName(name);
  const street =[part("street_number"), part("route")].filter(Boolean).join(" ");
  const area = part("sublocality_level_1", "sublocality", "neighborhood");
  const city = part("locality", "administrative_area_level_3", "sublocality_level_1", "sublocality");
  const lat = latOf(place?.location);
  const lng = lngOf(place?.location);
  const ll = Number.isFinite(lat) && Number.isFinite(lng) ? [+lat.toFixed(6), +lng.toFixed(6)] : null;
  const shown = noIndia(place?.formattedAddress)
    .split(",")
    .map((x) => x.trim());
  return {
    name: nm,
    kind: kindOf(place?.types, nm),
    addr: joinOnce(shown, nm),
    street: joinOnce([street, area === city ? "" : area], nm),
    line1: joinOnce([street], nm),
    line2: joinOnce([area === city ? "" : area], nm),
    city,
    state: part("administrative_area_level_1"),
    pin: part("postal_code"),
    ll,
    placeId: String(place?.id ?? ""),
  };
}

/**
 * Google's hospitals and clinics within `radius` metres of `ll`, nearest
 * first, as picked places (with lat/long). -> { results } or { failed }.
 * displayName is a "Pro" field, but a nearby search has no other way to
 * know the place's name.
 */
export async function nearbyClinics(ll, radius = 500) {
  if (!ll) return { results: [] };
  if (!googleSearchOn()) return { failed: "off" };
  try {
    const { Place, SearchNearbyRankPreference } = await googleLib("places");
    const { places } = await Place.searchNearby({
      fields: ["id", "displayName", "location", "formattedAddress", "addressComponents", "types"],
      locationRestriction: { center: { lat: ll[0], lng: ll[1] }, radius },
      includedTypes: [...HEALTH_TYPES],
      maxResultCount: 10,
      rankPreference: SearchNearbyRankPreference?.DISTANCE ?? "DISTANCE",
      language: "en",
      region: "in",
    });
    const results = (places ?? [])
      .map((pl) => {
        const nm = pl?.displayName;
        const p = placeFromGoogle(pl, typeof nm === "string" ? nm : String(nm?.text ?? nm ?? ""));
        const d = p.ll ? km(ll, p.ll) : null;
        return { ...p, m: d == null ? null : Math.round(d * 1000), dist: d == null ? "" : distText(d) };
      })
      .filter((r) => r.ll && r.name)
      .sort((a, b) => (a.m ?? 1e9) - (b.m ?? 1e9));
    return { results };
  } catch (e) {
    googleFailed(e, "Google nearby clinics");
    return { failed: googleSearchOn() ? "error" : "off" };
  }
}

/* ------------------------------------------------------------ the search */

/** Photon's hospitals and clinics for `s`: { results } or { failed: true }. */
async function photonSearch(s, here) {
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

/**
 * Hospitals and clinics matching `q` (3 letters or more), near `here` when it
 * is known. -> { failed: true } when the search could not be reached, else
 * { results, google } (up to 6). With the Google key it is Google's search
 * (`session` is the search's { token }, kept by the caller); when Google fails
 * for this search, Photon answers it.
 */
export async function searchPlaces(q, here, session = {}) {
  const s = String(q ?? "").trim();
  if (s.length < 3) return { results: [] };
  if (googleSearchOn()) {
    try {
      const preds = await googleSuggest(s, here, session);
      return { results: preds.map(suggestionResult).filter((r) => r.name && r.placeId), google: true };
    } catch (e) {
      googleFailed(e, "Google place search");
    }
  }
  return photonSearch(s, here);
}

/**
 * The place a picked result is saved as. A Google result reads its details
 * now (ending the search's session); a Photon one already has them.
 * -> the place, or null when Google could not give the details.
 */
export async function pickPlace(r, session) {
  if (!r?.google) return r;
  try {
    const place = await googlePlace(r.pred, session);
    return { ...placeFromGoogle(place, r.name), dist: r.dist };
  } catch (e) {
    googleFailed(e, "Google place details");
    return null;
  }
}

/**
 * A place tapped on Google's map (its icon), by Google's place id: the same
 * shape as a picked search result, `health` true when Google files it as a
 * hospital or a clinic. null when it can't be read.
 */
export async function placeById(id) {
  if (!id || !googleSearchOn()) return null;
  try {
    const { Place } = await googleLib("places");
    const pl = new Place({ id });
    await pl.fetchFields({ fields: ["id", "displayName", "location", "formattedAddress", "addressComponents", "types"] });
    const nm = pl?.displayName;
    const p = placeFromGoogle(pl, typeof nm === "string" ? nm : String(nm?.text ?? nm ?? ""));
    const types = Array.isArray(pl?.types) ? pl.types : [];
    // Only a hospital or a clinic is picked from a tap (the user, 2026-12-16):
    // not a doctor's listing, a lab, a pharmacy or a vet.
    const health = types.some((t) => /hospital|clinic|medical_center/.test(t) && !/veterinar|animal|pet/.test(t));
    return p?.ll && p.name ? { ...p, health } : null;
  } catch (e) {
    googleFailed(e, "Google place details (map tap)");
    return null;
  }
}

/* ------------------------------------------------- "my current location" */

/** "Dr Ramesh Kumar Clinic": the doctor's name in Title Case, one "Dr" only. */
export function gpsClinicName(doctorName) {
  const bare = String(doctorName ?? "")
    .trim()
    .replace(/^(?:dr\b\.?\s*)+/i, "")
    .trim()
    .toLowerCase()
    .replace(/(^|[\s.\-(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  return bare ? `Dr ${bare} Clinic` : "Clinic";
}

/** The town and street at `ll` ([lat, lng]) from Photon: its properties, or null. */
export async function reverseTown(ll) {
  if (!ll) return null;
  const json = await get(`${PHOTON_REVERSE}?lat=${ll[0].toFixed(6)}&lon=${ll[1].toFixed(6)}&lang=en`);
  return json?.features?.[0]?.properties ?? null;
}

// A Photon name without a trailing "District" ("Chennai District" -> "Chennai").
const noDistrict = (s) => String(s ?? "").replace(/\s+district$/i, "").trim();

/**
 * The clinic at the rep's own spot: named after the doctor, a Clinic, the
 * GPS point (6 decimals) and Photon's town and street. No place id.
 *   city   Photon's city; else the spot's own name when Photon says it IS a
 *          city, town or village; else county or district (without
 *          "District"); else locality. An area such as "Guindy" is never
 *          the city when Photon knows the city ("Chennai").
 *   line2  the area: district, locality, or the spot's own name when it is
 *          a suburb or neighbourhood (never the same as the city).
 * -> null when Photon names no town there.
 */
export function gpsPlace(doctorName, ll, pr) {
  if (!ll || !pr) return null;
  const v = String(pr.osm_value ?? pr.type ?? "");
  const ownTown = /^(city|town|village)$/.test(v) ? noDistrict(pr.name) : "";
  const ownArea = /^(suburb|neighbourhood|quarter|locality|hamlet|borough|city_district|district)$/.test(v) ? noDistrict(pr.name) : "";
  const city = noDistrict(pr.city) || ownTown || noDistrict(pr.county) || noDistrict(pr.district) || noDistrict(pr.locality);
  if (!city) return null;
  const name = gpsClinicName(doctorName);
  const street = [pr.housenumber, pr.street].filter(Boolean).join(" ");
  const line2 = [pr.district, pr.locality, ownArea].map(noDistrict).find((x) => x && x.toLowerCase() !== city.toLowerCase()) || "";
  return {
    name,
    kind: "Clinic",
    addr: joinOnce([street, line2, city, pr.postcode], name),
    ll: [+Number(ll[0]).toFixed(6), +Number(ll[1]).toFixed(6)],
    dist: "",
    street: joinOnce([street, line2], name),
    line1: joinOnce([street], name),
    line2: joinOnce([line2], name),
    city,
    state: String(pr.state ?? ""),
    pin: String(pr.postcode ?? ""),
  };
}

let located = null;

function askGps(opts) {
  return new Promise((resolve) => {
    const g = typeof navigator !== "undefined" ? navigator.geolocation : null;
    if (!g) {
      resolve(null);
      return;
    }
    try {
      g.getCurrentPosition(
        (p) => resolve([p.coords.latitude, p.coords.longitude]),
        () => resolve(null),
        opts,
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * The phone's location as [lat, lng], or null (refused, off, or too slow).
 * Asked once, roughly (for the search's "near me"). { precise: true } asks
 * the GPS afresh every time, for up to 10 s: the "Use my current location"
 * button, where the point itself is saved.
 */
export function locateMe({ precise = false } = {}) {
  if (precise) return askGps({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  if (located) return located;
  located = askGps({ enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 });
  // Refused or failed: not asked again until the page reloads.
  return located;
}
