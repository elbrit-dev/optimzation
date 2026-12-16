/**
 * doctorPharmacies — the pharmacies near a doctor's clinic or hospital, from
 * Google Maps (Places API New), and the rows they are sent to ERP as.
 *
 *   nearbyPharmacies   READ   Google's pharmacies within 500 m of a point,
 *                             nearest first (Place.searchNearby, types
 *                             "pharmacy" and "drugstore", 20 at most).
 *   searchPharmacies   READ   Google's pharmacy suggestions for a name typed by
 *                             the rep ("Not listed? Search by name"), near the
 *                             clinic.
 *   readPharmacy       READ   A picked suggestion's address and map point.
 *   pharmacyRow        —      One "Visiting Card Pharmacy" row (the request's
 *                             `pharmacies` table). Its columns are the ERP
 *                             Address fields, so after approval the row can be
 *                             saved as an Address of type "Pharma" as it is.
 *
 * Nothing here works without the Google key (googleMaps.js): the callers say
 * "Pharmacy search needs Google Maps" and the doctor can still be saved.
 */

import { googleFailed, googleLib, googleSearchOn, googlePlace } from "./googleMaps";
import { km, placeFromGoogle, plusCode, suggestionResult } from "./doctorLocations";

/** How far around the clinic the pharmacies are looked for, in metres. */
export const PHARMACY_RADIUS_M = 500;

/** Google's place types for a chemist (Places "Table A"). */
export const PHARMACY_TYPES = Object.freeze(["pharmacy", "drugstore"]);

// displayName is a "Pro" field (dearer than Essentials), but a nearby search
// has no other way to know the shop's name.
const NEARBY_FIELDS = Object.freeze(["id", "displayName", "location", "formattedAddress", "addressComponents", "types"]);

/** Metres from `a` to `b` ([lat, lng]), whole metres; null when one is unknown. */
export function metresBetween(a, b) {
  if (!a || !b) return null;
  return Math.round(km(a, b) * 1000);
}

/** "80 m", "1.2 km". */
export function metresText(m) {
  if (!Number.isFinite(m)) return "";
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

function textOf(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  return String(v.text ?? v.toString?.() ?? "");
}

/** A Google place as a pharmacy: the clinic's place fields, its name and its distance from `center`. */
function pharmacyOf(place, center, name) {
  const p = placeFromGoogle(place, name || textOf(place?.displayName));
  return { ...p, kind: "Pharma", m: metresBetween(center, p.ll) };
}

/**
 * Google's pharmacies within `radius` metres of `ll` ([lat, lng]), nearest
 * first. -> { results } or { failed: "off" | "error" }.
 */
export async function nearbyPharmacies(ll, radius = PHARMACY_RADIUS_M) {
  if (!ll) return { failed: "nopin" };
  if (!googleSearchOn()) return { failed: "off" };
  try {
    const { Place, SearchNearbyRankPreference } = await googleLib("places");
    const { places } = await Place.searchNearby({
      fields: [...NEARBY_FIELDS],
      locationRestriction: { center: { lat: ll[0], lng: ll[1] }, radius },
      includedTypes: [...PHARMACY_TYPES],
      maxResultCount: 20,
      rankPreference: SearchNearbyRankPreference?.DISTANCE ?? "DISTANCE",
      language: "en",
      region: "in",
    });
    const results = (places ?? [])
      .map((pl) => pharmacyOf(pl, ll))
      .filter((r) => r.ll && r.name && r.placeId)
      .sort((a, b) => (a.m ?? 1e9) - (b.m ?? 1e9));
    return { results };
  } catch (e) {
    googleFailed(e, "Google pharmacy search");
    return { failed: googleSearchOn() ? "error" : "off" };
  }
}

/**
 * Google's pharmacy suggestions for `q` (3 letters or more), near `ll`.
 * `session` is the search's own { token } (one billed session to the pick).
 * -> { results } (up to 6) or { failed }.
 */
export async function searchPharmacies(q, ll, session = {}) {
  const s = String(q ?? "").trim();
  if (s.length < 3) return { results: [] };
  if (!googleSearchOn()) return { failed: "off" };
  try {
    const { AutocompleteSuggestion, AutocompleteSessionToken } = await googleLib("places");
    if (!session.token) session.token = new AutocompleteSessionToken();
    const req = { input: s, sessionToken: session.token, includedRegionCodes: ["in"], includedPrimaryTypes: [...PHARMACY_TYPES], language: "en" };
    if (ll) {
      const center = { lat: ll[0], lng: ll[1] };
      req.locationBias = { center, radius: 5000 };
      req.origin = center;
    }
    const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
    const results = (suggestions ?? [])
      .map((x) => x?.placePrediction)
      .filter(Boolean)
      .slice(0, 6)
      .map(suggestionResult)
      .filter((r) => r.name && r.placeId);
    return { results };
  } catch (e) {
    googleFailed(e, "Google pharmacy name search");
    return { failed: googleSearchOn() ? "error" : "off" };
  }
}

/** A picked suggestion as a pharmacy (its address and point), or null. Ends the search session. */
export async function readPharmacy(r, center, session) {
  try {
    const place = await googlePlace(r.pred, session);
    return pharmacyOf(place, center, r.name);
  } catch (e) {
    googleFailed(e, "Google place details");
    return null;
  }
}

/**
 * A pharmacy Google shows on the map, tapped (its place id) -> the same object
 * as a searched one, or null when it isn't a pharmacy (or can't be read).
 */
export async function pharmacyById(id, center) {
  if (!id || !googleSearchOn()) return null;
  try {
    const { Place } = await googleLib("places");
    const pl = new Place({ id });
    await pl.fetchFields({ fields: ["id", "displayName", "location", "formattedAddress", "addressComponents", "types"] });
    const types = Array.isArray(pl?.types) ? pl.types : [];
    if (!types.some((t) => /pharmacy|drugstore|chemist/.test(t))) return null;
    const ph = pharmacyOf(pl, center);
    return ph?.ll && ph.name ? { ...ph, placeId: ph.placeId || String(pl.id ?? "") } : null;
  } catch (e) {
    googleFailed(e, "Google place details (map tap)");
    return null;
  }
}

const cut = (v, n) => String(v ?? "").trim().slice(0, n);

/**
 * One "Visiting Card Pharmacy" row. The columns are ERP Address's own
 * (address_title, address_type "Pharma", the lines, city, state, pincode,
 * country, phone) and its map fields (latitude, longitude, plus code, Google
 * place id), plus which of the request's locations it belongs to
 * (`location_key`, the same key as that "Visiting Card Address" row) and how
 * far from it the shop is.
 */
export function pharmacyRow(ph, locationKey, action = "Add", erpAddress = "") {
  const lat = ph?.ll ? Number(ph.ll[0]) : NaN;
  const lng = ph?.ll ? Number(ph.ll[1]) : NaN;
  const hasLl = Number.isFinite(lat) && Number.isFinite(lng);
  const line1 = cut(ph?.line1 || ph?.street || ph?.addr || ph?.name, 240);
  const row = {
    location_key: cut(locationKey, 140),
    action,
    erp_address: erpAddress || "",
    address_title: cut(ph?.name, 140),
    address_type: "Pharma",
    address_line1: line1,
    address_line2: cut(ph?.line2, 240),
    city: cut(ph?.city, 140),
    state: cut(ph?.state, 140),
    pincode: cut(ph?.pin, 10),
    country: "India",
    phone: cut(ph?.phone, 40),
    latitude: hasLl ? +lat.toFixed(6) : null,
    longitude: hasLl ? +lng.toFixed(6) : null,
    plus_code: hasLl ? plusCode(lat, lng) : "",
    google_place_id: cut(ph?.placeId, 255),
    distance_m: Number.isFinite(ph?.m) ? ph.m : null,
  };
  for (const k of Object.keys(row)) if (row[k] === "" || row[k] == null) delete row[k];
  return row;
}

/** The picker's id for a new pharmacy inside the clinic (no Google place). */
export const ATTACHED_ID = "attached";

/**
 * A pharmacy inside the clinic / hospital: one just added from the first card,
 * or a saved one with no Google place on the clinic's own spot (within 15 m).
 */
export function isAttachedPharmacy(ph, center) {
  if (!ph) return false;
  if (ph.attached || ph.placeId === ATTACHED_ID) return true;
  if (!String(ph.placeId ?? "").startsWith("erp:") || !Array.isArray(center) || !Array.isArray(ph.ll)) return false;
  return metresBetween(center, ph.ll) <= 15;
}

/**
 * A new attached pharmacy with the clinic's place: its point, address, city,
 * state and PIN; no Google place id. Throws when it has no name yet.
 */
export function attachedPharmacy(ph, d) {
  const name = String(ph?.name ?? "").trim();
  if (!name) throw new Error("Type the attached pharmacy's name first.");
  const pl = d?.pl || {};
  const ll = Array.isArray(d?.ll) ? d.ll : Array.isArray(pl.ll) ? pl.ll : ph.ll;
  const line1 = String(pl.line1 || pl.street || "").trim() || String(d?.addr ?? "").split(",")[0].trim();
  return { name, ll, m: 0, line1, line2: pl.line2 || "", city: pl.city || "", state: pl.state || "", pin: pl.pin || "", placeId: "" };
}

/** A short key for a location of a request ("L1", "L2", …), shared by its address row and its pharmacy rows. */
export function locationKey(i) {
  return `L${i + 1}`;
}
