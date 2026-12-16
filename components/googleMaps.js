/**
 * googleMaps — Google Maps Platform for the Doctor page, loaded only when it
 * is needed: when the Map view opens, or when the rep puts the cursor in the
 * Add search box (doctor popup, "Clinics & hospitals").
 *
 *   the browser key              (website-restricted) comes from ERP: API
 *                                Settings, through the same ERP script as
 *                                Surveys (survey_maps_key), as the signed-in
 *                                person. It is asked for once per visit, when
 *                                Google is first needed.
 *   NEXT_PUBLIC_GOOGLE_MAPS_KEY  the backup, used only when ERP gives no key
 *                                (the user, 2026-12-17). It is set in the
 *                                cloud console, never in the repo's files.
 *                                No key from either: nothing from Google is
 *                                loaded, and the page uses Leaflet + Esri for
 *                                the map, Photon for the search.
 *   NEXT_PUBLIC_GOOGLE_MAP_ID    the map's style id. The Google map needs it
 *                                (its pins are "advanced markers"); without
 *                                it the map stays Leaflet, the search can
 *                                still be Google's.
 *
 * Whenever Google does not work (it did not load, the key was refused,
 * window.gm_authFailure, a daily quota is used up) the page goes back to the
 * free map and search for the rest of the visit: one console.warn, nothing
 * shown to the rep. A single search that fails for another reason uses
 * Photon for that search only.
 *
 * What costs money, and the daily caps set on the Google Cloud project
 * (300 a day each): a new map ("map load"), a list of suggestions, and the
 * details of a picked place. So:
 *   - ONE map per page visit (sharedGoogleMap): the Map view borrows it every
 *     time it opens, and never makes another on resize, filters or tabs;
 *   - the search starts at 3 letters, 350 ms after the last key (the sheet);
 *   - the place details ask only for "Essentials" fields.
 */

import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { ERP_GRAPHQL_URL, getToken } from "../lib/erp/client";

// Written out in full so Next puts the values into the page when it builds.
const BACKUP_KEY = String(process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "").trim();
const MAP_ID = String(process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? "").trim();

/** The health types the Add search asks Google for (Places "Table A", 5 at most). */
export const HEALTH_TYPES = Object.freeze(["hospital", "doctor", "medical_clinic", "general_hospital", "medical_center"]);

/** The fields read for a picked place: all of them "Place Details Essentials" (no name: that one is Pro). */
export const PLACE_FIELDS = Object.freeze(["id", "location", "formattedAddress", "addressComponents", "types"]);

/** How far around the rep the search looks first, in metres. */
const NEAR_M = 20000;

/* ------------------------------------------------------------- on or off */

let down = false; // Google failed on this visit: the free map and search from now on
let mapDown = false; // only Google's MAP failed (it never drew): the free map, Google's search still on
let warned = false;
let started = false;
const whenDown = new Set();

/**
 * True when Google may be used now (it has not failed on this visit). Until
 * ERP has answered with the key this is true as well: googleLib waits for the
 * key, and turns Google off when there is none.
 */
export function googleOn() {
  return !down;
}

let searchDown = false; // only Google's place SEARCH was refused: the free search (Photon), the map still Google

/**
 * True when Google's place search may be used now. A refused search (quota,
 * an API not enabled) turns off only the search for the visit, not the maps,
 * which load and draw on their own (the user, 16 Dec 2026: the clinic map
 * vanished on the second open after one refused search).
 */
export function googleSearchOn() {
  return googleOn() && !searchDown;
}

/** True when the Map view may draw Google's map now (also needs the map id). */
export function googleMapOn() {
  return googleOn() && MAP_ID !== "" && !mapDown;
}

let pickerDown = false; // only the picker map's own error box turns it off

/**
 * True when the small picker map (the clinic drawer and the pharmacy step)
 * may draw. Not switched off by the Map view's slow-draw check (mapDown): a
 * list map that took over 8 seconds once must not hide the drawer's map for
 * the rest of the visit. Only a key / quota refusal (down) or the picker
 * map's own error box does.
 */
export function googlePickerOn() {
  return googleOn() && MAP_ID !== "" && !pickerDown;
}

function say(reason) {
  if (warned) return;
  warned = true;
  console.warn(`[GoogleMaps] ${reason}. Using the free map (Esri) and search (Photon).`);
}

/** Google is off for the rest of this visit. Says why once in the console and tells the Map view. */
export function googleDown(reason) {
  if (down) return;
  down = true;
  say(String(reason || "Google Maps failed"));
  whenDown.forEach((fn) => {
    try {
      fn();
    } catch {
      /* a listener's own trouble */
    }
  });
}

/**
 * Only Google's map is off for the rest of this visit (it loaded but never
 * drew): the Map view goes back to Leaflet + Esri. Says why once.
 */
export function googleMapDown(reason) {
  if (down || mapDown) return;
  mapDown = true;
  console.warn(`[GoogleMaps] ${String(reason || "The Google map failed")}. Using the free map (Esri).`);
  whenDown.forEach((fn) => {
    try {
      fn();
    } catch {
      /* a listener's own trouble */
    }
  });
}

/** Call `fn` when Google (or only its map) goes off. Returns the function that stops it. */
export function onGoogleDown(fn) {
  whenDown.add(fn);
  return () => whenDown.delete(fn);
}

function textOf(e) {
  return String(e?.message ?? e ?? "").slice(0, 200);
}

// Answers that mean "Google will not work on this visit": the key, the
// project, billing or a daily quota. Anything else is one bad moment.
const FOR_GOOD = /quota|OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|REQUEST_DENIED|PERMISSION_DENIED|API.?key|ApiNotActivated|ApiTargetBlocked|RefererNotAllowed|billing|\b403\b|\b429\b/i;

/**
 * A Google call failed. A key, quota or billing refusal turns Google off for
 * the visit; anything else is said once in the console and the caller uses
 * Photon for that one search.
 */
export function googleFailed(e, what) {
  const t = textOf(e);
  if (FOR_GOOD.test(t)) {
    if (!searchDown) console.warn(`[GoogleMaps] ${what} refused (${t}). Using the free search (Photon); the Google map stays.`);
    searchDown = true;
  } else say(`${what} failed once (${t})`);
}

/* ---------------------------------------------------------------- loading */

// How long ERP may take; shorter when there is a backup key to go on with.
const KEY_WAIT_MS = BACKUP_KEY ? 4000 : 8000;

let keyRead = null; // the one read of the key, shared by everything that needs Google

async function readKey() {
  const token = getToken();
  if (!token) throw new Error("not signed in");
  const res = await fetch(`${new URL(ERP_GRAPHQL_URL).origin}/api/method/survey_maps_key`, {
    headers: { Authorization: /^(token|bearer)\s/i.test(token) ? token : `token ${token}` },
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(KEY_WAIT_MS) : undefined,
  });
  if (!res.ok) throw new Error("ERP did not answer");
  const json = await res.json();
  return String(json?.message?.key ?? "").trim();
}

/**
 * The browser key from ERP, read once per visit; the backup key when ERP
 * gives none or does not answer (then kept for the visit). Without a backup,
 * ERP answering with no key turns Google off for the visit, and ERP not
 * answering (a dropped connection) only fails this time: the next map or
 * search asks again.
 */
async function googleKey() {
  if (!keyRead) {
    keyRead = readKey().then(
      (key) => key || BACKUP_KEY,
      (e) => {
        if (BACKUP_KEY) return BACKUP_KEY;
        throw e;
      },
    );
    keyRead.catch(() => {
      keyRead = null;
    });
  }
  let key;
  try {
    key = await keyRead;
  } catch (e) {
    throw new Error(`The Google key could not be read from ERP: ${textOf(e)}`);
  }
  if (!key) {
    googleDown("No Google key in ERP (API Settings) and no backup key");
    throw new Error("Google Maps is off");
  }
  return key;
}

function start(key) {
  if (started) return;
  started = true;
  if (typeof window !== "undefined") {
    // Google calls this when it refuses the key (wrong site, API off, billing).
    const before = window.gm_authFailure;
    window.gm_authFailure = () => {
      googleDown("Google refused the key (gm_authFailure)");
      if (typeof before === "function") before();
    };
  }
  setOptions({ key, v: "weekly", language: "en", region: "IN" });
}

/**
 * One of Google's libraries ("maps", "marker", "places"), loaded once with
 * Google's own loader, after the key has come from ERP. Throws when Google is
 * off or does not load (then it is off for the visit), or when ERP did not
 * answer (only this time).
 */
export async function googleLib(name) {
  if (!googleOn()) throw new Error("Google Maps is off");
  const key = await googleKey();
  if (!googleOn()) throw new Error("Google Maps is off");
  start(key);
  try {
    return await importLibrary(name);
  } catch (e) {
    googleDown(`Google Maps didn't load (${textOf(e)})`);
    throw e;
  }
}

/** Start loading the search early (the Add search box got the cursor). Never throws. */
export function preloadGoogle() {
  if (googleOn()) googleLib("places").catch(() => {});
}

/* -------------------------------------------------------------------- map */

let shared = null;

/**
 * The page's one Google map: { map, div }. Made the first time the Map view
 * opens (one billed "map load") and then lent to the Map view every time it
 * opens again; `div` is moved into the view's box. If Google shows its error
 * box in the map (a used-up quota, a refused key) Google goes off.
 * `host` is the Map view's box: the map is made inside it, because a map
 * made in a box that is not on the page (no size yet) can stay blank grey.
 */
export function sharedGoogleMap(host) {
  if (!googleMapOn()) return Promise.reject(new Error("Google map is off"));
  if (!shared) {
    shared = googleLib("maps").then(({ Map }) => {
      const div = document.createElement("div");
      div.style.cssText = "position:absolute;inset:0";
      if (host) host.appendChild(div);
      const map = new Map(div, {
        mapId: MAP_ID,
        center: { lat: 20.6, lng: 78.9 }, // India, until the doctors are framed
        zoom: 5,
        minZoom: 3,
        maxZoom: 20,
        disableDefaultUI: true,
        clickableIcons: false,
        gestureHandling: "greedy", // one finger moves the map, as it did before
        isFractionalZoomEnabled: false,
        backgroundColor: "#e8ecf2",
      });
      if (typeof MutationObserver === "function") {
        const watch = new MutationObserver(() => {
          if (div.querySelector(".gm-err-container")) {
            watch.disconnect();
            googleDown("Google map showed its error box (key or quota)");
          }
        });
        watch.observe(div, { childList: true, subtree: true });
      }
      return { map, div };
    });
    shared.catch(() => {
      shared = null;
    });
  }
  return shared;
}

let picker = null;

/**
 * The pharmacy picker's own Google map (clinic drawer, Add doctor wizard):
 * { map, div, lib }. Like sharedGoogleMap it is made once per page visit (one
 * billed "map load") and lent to every picker after that, its `div` moved
 * into the picker's box. It is a second map because the Map view may be open
 * under the drawer with the shared one. `lib` holds the marker library
 * (AdvancedMarkerElement) and Circle.
 */
export function pickerGoogleMap(host) {
  if (!googlePickerOn()) return Promise.reject(new Error("Google map is off"));
  if (!picker) {
    picker = Promise.all([googleLib("maps"), googleLib("marker")]).then(([maps, marker]) => {
      const div = document.createElement("div");
      div.style.cssText = "position:absolute;inset:0";
      if (host) host.appendChild(div);
      const map = new maps.Map(div, {
        mapId: MAP_ID,
        center: { lat: 20.6, lng: 78.9 },
        zoom: 16,
        minZoom: 12,
        maxZoom: 20,
        disableDefaultUI: true,
        zoomControl: false, // pinch or double-tap to zoom; no + / − buttons
        clickableIcons: false,
        gestureHandling: "greedy",
        backgroundColor: "#e8ecf2",
      });
      if (typeof MutationObserver === "function") {
        const watch = new MutationObserver(() => {
          if (div.querySelector(".gm-err-container")) {
            watch.disconnect();
            pickerDown = true;
            googleMapDown("Google map showed its error box (key or quota)");
          }
        });
        watch.observe(div, { childList: true, subtree: true });
      }
      return { map, div, lib: { Circle: maps.Circle, AdvancedMarkerElement: marker.AdvancedMarkerElement } };
    });
    picker.catch(() => {
      picker = null;
    });
  }
  return picker;
}

/* ----------------------------------------------------------------- search */

/**
 * Google's suggestions for `q` (Places API New, Autocomplete): health places
 * in India, near `here` ([lat, lng]) when it is known. `session` is the
 * search's own { token }: one token for all the letters typed until a place
 * is picked (one billed "session"), made here on the first call.
 * -> the suggestions' placePrediction objects (up to 6).
 */
export async function googleSuggest(q, here, session) {
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await googleLib("places");
  if (!session.token) session.token = new AutocompleteSessionToken();
  const req = {
    input: q,
    sessionToken: session.token,
    includedRegionCodes: ["in"],
    includedPrimaryTypes: [...HEALTH_TYPES],
    language: "en",
  };
  if (here) {
    const center = { lat: here[0], lng: here[1] };
    req.locationBias = { center, radius: NEAR_M };
    req.origin = center; // so each suggestion says how far it is
  }
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
  return (suggestions ?? [])
    .map((s) => s?.placePrediction)
    .filter(Boolean)
    .slice(0, 6);
}

/**
 * The picked suggestion's place, with the Essentials fields only. This ends
 * the search's session: the next letters typed start a new one.
 */
export async function googlePlace(prediction, session) {
  try {
    const place = prediction.toPlace();
    await place.fetchFields({ fields: [...PLACE_FIELDS] });
    return place;
  } finally {
    if (session) session.token = null;
  }
}
