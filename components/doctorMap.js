/**
 * doctorMap — the logic behind DoctorMapView (the Doctor page's Map view).
 *
 * Ported from the design (D:\app\doctor-design\main.dc.html: mapVals,
 * syncMap, focusSel, clusterAt, renderPins, fitMap) so the map behaves the
 * way the design's does: pins with initials, clusters with a number,
 * nearest doctor first, the selected pin lifted above the bottom card.
 *
 * No React here. The pure helpers turn list rows into map points; the
 * controller (createDoctorMap) drives ONE Leaflet map. DoctorMapView owns
 * the React side: the card, the buttons and which doctor is selected.
 *
 * Location: a doctor's place is the Lead's custom_latitude /
 * custom_longitude. 0 (or blank) means ERP has no location for that doctor,
 * so the doctor is left off the map rather than drawn in the sea off Africa.
 */

import { azName, deriveDoctor, readField, specialityLabel, stripHqPrefix } from "./doctorRow";

/* ---------------------------------------------------------------- points */

/** A latitude or longitude as a number, or null when it is missing, 0 or out of range. */
function toCoord(value, max) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : parseFloat(String(value).trim());
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > max) return null;
  return n;
}

/**
 * The list rows that can go on the map, each as
 *   { key, row, info, lat, lng, name, initials, dist }
 * `row` is the row exactly as the list gave it (handed back to onOpenDoctor),
 * `info` is deriveDoctor's reading of it (name, speciality, colours), and
 * `dist` stays null until the phone's location is known.
 * Rows without a location are skipped.
 */
export function locateDoctors(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const out = [];
  const seen = new Set();
  list.forEach((row, i) => {
    if (row == null) return;
    const info = deriveDoctor(row);
    const lat = toCoord(readField(info.doctor, "custom_latitude"), 90);
    const lng = toCoord(readField(info.doctor, "custom_longitude"), 180);
    if (lat == null || lng == null) return;
    // The Lead id is the key; a row without one (or a repeated one) still
    // gets a key of its own, so two doctors never share a pin.
    let key = String(info.code || `row-${i}`);
    if (seen.has(key)) key = `${key}#${i}`;
    seen.add(key);
    out.push({ key, row, info, lat, lng, name: info.shownName, initials: info.initials, dist: null });
  });
  return out;
}

/** Kilometres between two [lat, lng] points (haversine), as the design measures. */
export function distanceKm(a, b) {
  const R = 6371;
  const p = Math.PI / 180;
  const x =
    Math.sin(((b[0] - a[0]) * p) / 2) ** 2 +
    Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin(((b[1] - a[1]) * p) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * The points with their distance from `me`, nearest first (the design's
 * order). Without a location the list's own order is kept and no distance
 * is shown.
 */
export function withDistance(points, me) {
  if (!me) return points;
  return points
    .map((x) => ({ ...x, dist: distanceKm(me, [x.lat, x.lng]) }))
    .sort((a, b) => a.dist - b.dist);
}

/** "350 m away", "2.4 km away", "12 km away" — the design's fk(). */
export function awayText(km) {
  if (km == null || !Number.isFinite(km)) return "";
  if (km < 1) return `${Math.round(km * 1000)} m away`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
}

/**
 * "350 m", "1.4 km", "12 km": the distance pill of the computer's side list
 * (the design's fs()). One decimal under 10 km, none from 10 km up.
 */
export function distText(km) {
  if (km == null || !Number.isFinite(km)) return "";
  const m = Math.round(km * 1000);
  if (m < 1000) return `${m} m`;
  const tenths = Math.round(km * 10) / 10;
  return tenths < 10 ? `${tenths.toFixed(1)} km` : `${Math.round(km)} km`;
}

// What the side list's search looks in, per doctor: name (as shown and as ERP
// has it), speciality, code, city and HQ. Kept per doctor, built on first use.
const HAY = new WeakMap();
function hayOf(x) {
  let hay = HAY.get(x.info);
  if (hay == null) {
    const i = x.info;
    hay = [x.name, i.rawName, specialityLabel(i.speciality), i.code, i.city, stripHqPrefix(i.hq)].join(" ").toLowerCase();
    HAY.set(x.info, hay);
  }
  return hay;
}

/**
 * The points the side list's search keeps, in the order given. Every word
 * typed must appear somewhere in the doctor's name, speciality, code, city or
 * HQ, so "ram cp" finds Dr Ram with CP. Nothing is asked of ERP.
 */
export function searchPoints(points, query) {
  const words = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return points;
  return points.filter((x) => {
    const hay = hayOf(x);
    return words.every((w) => hay.includes(w));
  });
}

const AZ_COLLATOR = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** The points by name, A to Z, a "Dr" in front set aside (the A–Z bar's rule). */
export function sortAz(points) {
  return points
    .map((x) => [azName(x.name) || x.name, x])
    .sort((a, b) => AZ_COLLATOR.compare(a[0], b[0]) || AZ_COLLATOR.compare(a[1].key, b[1].key))
    .map((pair) => pair[1]);
}

/** Google Maps directions to a point, as the design links it. */
export function directionsUrl(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lng.toFixed(5)}`;
}

/* -------------------------------------------------------------- clusters */

/** Pins closer than this many screen pixels merge into one numbered cluster (the design's 42). */
const CLUSTER_PX = 42;

/** Up to this many points the design's exact merge order is followed; above it, a quicker pass. */
const EXACT_UP_TO = 1500;

/**
 * The design's clusterAt merge: while any two groups are closer than
 * CLUSTER_PX, merge the first such pair (lowest index, then the lowest
 * partner), the merged group sitting at their weighted middle in the place
 * of the first; stop when no two are that close.
 *
 * The design finds each pair by comparing every pair again after every
 * merge, which is fine for its 124 sample doctors and far too slow for a
 * manager's whole list. Here a grid finds the neighbours, and the merges
 * still happen in the design's order, so the same doctors end up in the
 * same clusters. For very long lists (over EXACT_UP_TO) a quicker grid pass
 * is used, which can group a few edge pins differently.
 *
 * `points` are { x, y, d } in projected pixels at one zoom.
 * Returns [{ x, y, ds: [doctor, ...] }] in the design's order.
 */
export function clusterPoints(points, r = CLUSTER_PX) {
  return points.length > EXACT_UP_TO ? clusterQuick(points, r) : clusterExact(points, r);
}

function clusterExact(points, r) {
  const nodes = points.map((p, i) => ({ x: p.x, y: p.y, ds: [p.d], ord: i, alive: true, cell: "" }));
  const grid = new Map();
  const place = (n) => {
    n.cell = `${Math.floor(n.x / r)},${Math.floor(n.y / r)}`;
    const bucket = grid.get(n.cell);
    if (bucket) bucket.add(n);
    else grid.set(n.cell, new Set([n]));
  };
  const lift = (n) => {
    const bucket = grid.get(n.cell);
    if (bucket) bucket.delete(n);
  };
  nodes.forEach(place);

  // The first-placed group closer than r to n, or null.
  const firstNear = (n) => {
    const gx = Math.floor(n.x / r);
    const gy = Math.floor(n.y / r);
    let best = null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = grid.get(`${gx + dx},${gy + dy}`);
        if (!bucket) continue;
        for (const o of bucket) {
          if (o === n || (best && o.ord > best.ord)) continue;
          if (Math.hypot(o.x - n.x, o.y - n.y) < r) best = o;
        }
      }
    }
    return best;
  };

  // Every group below the one in hand has no partner left, so the design's
  // next pair always involves the group in hand: with an earlier group if
  // its move brought one into reach, else with its first later partner.
  for (let a = 0; a < nodes.length; a++) {
    let cur = nodes[a];
    if (!cur.alive) continue;
    for (let o = firstNear(cur); o; o = firstNear(cur)) {
      const keep = o.ord < cur.ord ? o : cur;
      const gone = keep === cur ? o : cur;
      const na = keep.ds.length;
      const nb = gone.ds.length;
      lift(keep);
      lift(gone);
      gone.alive = false;
      keep.x = (keep.x * na + gone.x * nb) / (na + nb);
      keep.y = (keep.y * na + gone.y * nb) / (na + nb);
      keep.ds = keep.ds.concat(gone.ds);
      place(keep);
      cur = keep;
    }
  }
  return nodes.filter((n) => n.alive).map((n) => ({ x: n.x, y: n.y, ds: n.ds }));
}

function clusterQuick(points, r) {
  let cl = points.map((p) => ({ x: p.x, y: p.y, ds: [p.d] }));
  for (let pass = 0; pass < 30; pass++) {
    const grid = new Map();
    const out = [];
    let merged = false;
    for (const c of cl) {
      const gx = Math.floor(c.x / r);
      const gy = Math.floor(c.y / r);
      let hit = null;
      for (let dx = -1; dx <= 1 && !hit; dx++) {
        for (let dy = -1; dy <= 1 && !hit; dy++) {
          const bucket = grid.get(`${gx + dx},${gy + dy}`);
          if (!bucket) continue;
          for (const o of bucket) {
            if (Math.hypot(o.x - c.x, o.y - c.y) < r) { hit = o; break; }
          }
        }
      }
      if (hit) {
        const na = hit.ds.length;
        const nb = c.ds.length;
        hit.x = (hit.x * na + c.x * nb) / (na + nb);
        hit.y = (hit.y * na + c.y * nb) / (na + nb);
        hit.ds = hit.ds.concat(c.ds);
        merged = true;
      } else {
        const k = `${gx},${gy}`;
        const bucket = grid.get(k);
        if (bucket) bucket.push(c);
        else grid.set(k, [c]);
        out.push(c);
      }
    }
    cl = out;
    // A pass with no merge placed every group at its exact spot and checked
    // it against every earlier one nearby, so no two are closer than r.
    if (!merged) break;
  }
  return cl;
}

/* ------------------------------------------------------------ map height */

/**
 * How tall the map box should be: from its top down to just above any bar
 * fixed to the bottom of the screen (the app's tab bar), 12px clear of it,
 * and never under `min` (300px, the design's fitMap(); the computer's list
 * and map together ask for 560px). The design finds its tab bar by class;
 * the app's bar comes from Plasmic, so here any fixed or sticky element at
 * the bottom edge counts.
 */
export function mapHeight(box, min = 300) {
  if (!box || typeof window === "undefined") return 0;
  const vh = window.innerHeight;
  let limit = vh;
  // Probe just above the bottom edge, and a little higher for a bar that
  // floats off it (the Select bar on a computer).
  const at = (y) => (document.elementsFromPoint ? document.elementsFromPoint(window.innerWidth / 2, y) : []);
  const hits = [...at(vh - 4), ...at(vh - 28)];
  for (const el of hits) {
    if (box.contains(el)) continue;
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const pos = getComputedStyle(n).position;
      if (pos === "fixed" || pos === "sticky") {
        const top = n.getBoundingClientRect().top;
        if (top > vh * 0.5 && top < limit) limit = top;
        break;
      }
    }
  }
  // The doctor page's Select bar (DoctorInactivate.jsx) sits above the tab
  // bar: the map stops above it, so the bar never covers the doctor card.
  // Its top is worked out from its size, not where it is drawn, since it
  // slides in with a transform.
  const bar = document.querySelector(".dls-bar");
  if (bar && box.contains(bar) === false) {
    const b = parseFloat(getComputedStyle(bar).bottom) || 0;
    const barTop = vh - b - bar.offsetHeight;
    if (barTop > vh * 0.5 && barTop < limit) limit = barTop;
  }
  const top = box.getBoundingClientRect().top + window.scrollY;
  return Math.max(min, Math.round(limit - 12 - top));
}

/* ------------------------------------------------------------ controller */

// The design's tiles: Esri's street map, credited top-left. Esri has map
// data for India only up to zoom 17; past that it sends a grey "Map data not
// yet available" tile. So zoom 17 is the last level asked for, and closer in
// Leaflet enlarges those tiles (the design asked for 18-19 and showed grey).
const TILE_MAX_NATIVE_ZOOM = 17;
const TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

// Above this many pins/clusters only those on screen (plus a margin) are
// drawn, and the set is redrawn after every pan.
const DRAW_ALL_UP_TO = 400;
const DRAW_MARGIN_PX = 160;

function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * One Leaflet map for the Map view. `L` is the Leaflet module (loaded on the
 * phone only), `el` the element the map fills, `onPick(key)` is called when a
 * pin is tapped.
 *
 * Returns { update, hover, locate, fitAll, zoomIn, zoomOut, invalidate, destroy }.
 * update({ docs, me, sel, reduced, card }) is called with every change:
 *   docs     the points (nearest first once `me` is known)
 *   me       [lat, lng] of the phone, or null
 *   sel      the selected doctor's key
 *   reduced  the phone asks for reduced motion
 *   card     the bottom card covers the map's foot (the phone); false on a
 *            computer, where the side list replaces it and pins sit centred
 * hover(key, on) lifts that doctor's pin a little (a side-list row under the
 * mouse).
 */
export function createDoctorMap(L, el, { onPick }) {
  const map = L.map(el, { zoomControl: false, attributionControl: false });
  L.control.attribution({ position: "topleft", prefix: false }).addTo(map);
  L.tileLayer(TILE_URL, { maxZoom: 19, maxNativeZoom: TILE_MAX_NATIVE_ZOOM, attribution: "\u00a9 Esri" }).addTo(map);
  const pins = L.layerGroup().addTo(map);

  let data = { docs: [], me: null, sel: "", reduced: false, card: true };
  let hovKey = ""; // the doctor whose side-list row is under the mouse
  const pinOf = new Map(); // key -> the single pin drawn for that doctor now
  let setSig = null; // the doctors on the map, order ignored
  let setKeys = new Set();
  let selKey = null;
  let hadMe = false;
  let ready = false; // a view has been set
  let touched = false; // the user has moved the map themselves
  let clusters = new Map(); // zoom -> clusters
  let version = 0; // goes up whenever the points change
  let drawnSig = "";
  let tickSig = ""; // the ticked doctors (Select mode), so a tick redraws the pins
  let pendingFrame = false; // framed while the box had no real size yet

  // A finger or mouse on the map means the user is looking around: new rows
  // arriving (the list loads in batches) or the location fix coming in then
  // no longer re-frame the map under them.
  const touch = () => { touched = true; };
  el.addEventListener("pointerdown", touch, { passive: true });
  el.addEventListener("touchstart", touch, { passive: true });
  el.addEventListener("wheel", touch, { passive: true });
  el.addEventListener("keydown", touch);

  map.on("zoomend moveend", () => draw(false));

  // Room kept clear at the map's foot: the phone's bottom card is over it.
  // pad: fitting the doctors; lift: how far above the middle the selected pin
  // sits; clear: how far from the foot a pin still counts as in view.
  const foot = () => (data.card ? { pad: 132, lift: 56, clear: 140 } : { pad: 40, lift: 0, clear: 40 });

  function clusterAt(z) {
    let c = clusters.get(z);
    if (!c) {
      c = clusterPoints(
        data.docs.map((d) => {
          const p = map.project([d.lat, d.lng], z);
          return { x: p.x, y: p.y, d };
        }),
      );
      clusters.set(z, c);
    }
    return c;
  }

  /** The design's first framing: the doctors within 25 km and the phone (or all doctors without a location). */
  function frame() {
    const docs = data.docs;
    if (!docs.length) return;
    let near = docs;
    if (data.me) {
      near = docs.filter((d) => d.dist != null && d.dist <= 25);
      if (near.length < 3) near = docs.slice(0, 6);
    }
    const pts = near.map((d) => [d.lat, d.lng]);
    if (data.me) pts.push(data.me);
    map.invalidateSize(false);
    const size = map.getSize();
    if (size.x < 120 || size.y < 220) {
      // Not laid out yet (or hidden): fitting now would pick a nonsense zoom.
      // Centre roughly and frame properly once the box has a size.
      map.setView(L.latLngBounds(pts).getCenter(), 12, { animate: false });
      pendingFrame = true;
      ready = true;
      return;
    }
    pendingFrame = false;
    map.fitBounds(L.latLngBounds(pts), {
      paddingTopLeft: [40, 70],
      paddingBottomRight: [40, foot().pad],
      maxZoom: 14,
      animate: false,
    });
    ready = true;
  }

  /**
   * Bring the selected doctor into view, just above the bottom card: zoom in
   * until its pin is no longer inside a cluster (up to zoom 16), and move the
   * map when it is off screen or under the card — the design's focusSel.
   * Without the card (a computer) the pin goes to the middle.
   */
  function focusSel(animate) {
    const sel = data.docs.find((d) => d.key === data.sel);
    if (!sel || !ready) return;
    const ll = [sel.lat, sel.lng];
    const { lift, clear } = foot();
    let z = map.getZoom();
    const z0 = z;
    while (z < 16 && clusterAt(z).some((c) => c.ds.length > 1 && c.ds.some((d) => d.key === data.sel))) z++;
    const center = map.unproject(map.project(ll, z).add([0, lift]), z);
    const pt = map.latLngToContainerPoint(ll);
    const size = map.getSize();
    const visible = pt.x > 30 && pt.x < size.x - 30 && pt.y > 60 && pt.y < size.y - clear;
    if (z !== z0 || !visible || animate) map.setView(center, z, { animate });
  }

  /** Draw the pins and clusters for the current zoom (the design's renderPins). */
  function draw(force) {
    if (!ready) return;
    const z = map.getZoom();
    const all = clusterAt(z);
    const some = all.length > DRAW_ALL_UP_TO;
    let shown = all;
    if (some) {
      const b = map.getPixelBounds();
      const minX = b.min.x - DRAW_MARGIN_PX;
      const minY = b.min.y - DRAW_MARGIN_PX;
      const maxX = b.max.x + DRAW_MARGIN_PX;
      const maxY = b.max.y + DRAW_MARGIN_PX;
      shown = all.filter((c) => c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY);
    }
    const sig = `${z}|${data.sel}|${version}|${tickSig}`;
    if (!force && !some && sig === drawnSig) return;
    drawnSig = sig;

    pins.clearLayers();
    pinOf.clear();
    const addPin = (d) => {
      const on = d.key === data.sel;
      const pin = L.marker([d.lat, d.lng], {
        title: d.name,
        zIndexOffset: on ? 1000 : 0,
        icon: L.divIcon({
          className: "",
          html: `<div class="mpin${on ? " on" : ""}${data.tick?.has(d.key) ? " pk" : ""}${d.key === hovKey ? " hov" : ""}">${esc(d.initials)}</div>`,
          iconSize: [30, 38],
          iconAnchor: [15, 37],
        }),
      })
        .on("click", () => onPick(d.key))
        .addTo(pins);
      pinOf.set(d.key, pin);
    };
    const addCluster = (ds, x, y) => {
      const bounds = L.latLngBounds(ds.map((d) => [d.lat, d.lng]));
      const hasSel = ds.some((d) => d.key === data.sel);
      L.marker(map.unproject([x, y], z), {
        title: `${ds.length} doctors here, tap to zoom in`,
        zIndexOffset: hasSel ? 900 : 100,
        icon: L.divIcon({
          className: "",
          html: `<div class="mclu${hasSel ? " sel" : ""}">${ds.length}</div>`,
          iconSize: [38, 38],
          iconAnchor: [19, 19],
        }),
      })
        .on("click", () => {
          touched = true;
          if (bounds.getNorthEast().equals(bounds.getSouthWest())) map.setView(bounds.getCenter(), Math.min(18, z + 2));
          else map.fitBounds(bounds, { padding: [70, 70], maxZoom: Math.min(18, z + 3) });
        })
        .addTo(pins);
    };
    shown.forEach((c) => {
      if (c.ds.length === 1) {
        addPin(c.ds[0]);
        return;
      }
      // Without the bottom card (a computer), the doctor picked in the side
      // list always shows as its own pin, even where it stands too close to
      // others to come apart (the same clinic); the rest stay a cluster, at
      // their own middle. The phone keeps the design's selected cluster.
      const sel = data.card ? null : c.ds.find((d) => d.key === data.sel);
      if (!sel) {
        addCluster(c.ds, c.x, c.y);
        return;
      }
      const rest = c.ds.filter((d) => d !== sel);
      if (rest.length === 1) addPin(rest[0]);
      else {
        const p = map.project([sel.lat, sel.lng], z);
        const n = c.ds.length;
        addCluster(rest, (c.x * n - p.x) / (n - 1), (c.y * n - p.y) / (n - 1));
      }
      addPin(sel);
    });
  }

  let meMarker = null;
  function syncMe() {
    if (data.me) {
      if (!meMarker) {
        meMarker = L.marker(data.me, {
          icon: L.divIcon({ className: "", html: '<div class="mme"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
          interactive: false,
          keyboard: false,
          zIndexOffset: 2000,
        }).addTo(map);
      } else {
        meMarker.setLatLng(data.me);
      }
    } else if (meMarker) {
      meMarker.remove();
      meMarker = null;
    }
  }

  function update(next) {
    if (next.docs !== data.docs) {
      clusters = new Map();
      version++;
    }
    data = { ...next, card: next.card !== false };
    // The doctors ticked in Select mode: their pins turn green.
    tickSig = next.tick ? [...next.tick].sort().join("|") : "";
    const keys = new Set(next.docs.map((d) => d.key));
    const sig = [...keys].sort().join("|");
    const setChanged = sig !== setSig;
    syncMe();

    const meArrived = !!next.me && !hadMe;
    if (next.me) hadMe = true;

    let reframe = false;
    if (!ready) reframe = true;
    else if (setChanged) {
      // Only more doctors arriving (the next batch of the list) keeps the view
      // the user has moved to; a different set (a search, a filter) re-frames.
      let grew = true;
      for (const k of setKeys) if (!keys.has(k)) { grew = false; break; }
      reframe = !(touched && grew);
    } else if (meArrived && !touched) reframe = true;

    setSig = sig;
    setKeys = keys;

    if (reframe) {
      frame();
      selKey = next.sel;
      focusSel(false);
    } else if (selKey !== next.sel) {
      selKey = next.sel;
      focusSel(!next.reduced);
    }
    draw(true);
  }

  /**
   * Lift (or settle) one doctor's pin; a doctor inside a cluster has no pin
   * of its own. hover(null) settles whichever pin is lifted.
   */
  function hover(key, on) {
    const k = key == null ? "" : String(key);
    const next = on && k ? k : !k || hovKey === k ? "" : hovKey;
    if (next === hovKey) return;
    const before = hovKey;
    hovKey = next;
    [before, next].forEach((k) => {
      const pin = k ? pinOf.get(k) : null;
      const dot = pin?.getElement?.()?.firstElementChild;
      if (!pin || !dot) return;
      const lifted = k === hovKey;
      dot.classList.toggle("hov", lifted);
      pin.setZIndexOffset(k === data.sel ? 1000 : lifted ? 950 : 0);
    });
  }

  function invalidate() {
    map.invalidateSize(false);
    if (pendingFrame && !touched) {
      frame();
      if (!pendingFrame) {
        focusSel(false);
        draw(true);
      }
    }
  }

  // The box changes size with the screen, the keyboard, the bars around it.
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => invalidate()) : null;
  if (ro) ro.observe(el);

  return {
    update,
    hover,
    /** Show the phone's spot (the my-location button). */
    locate(me, reduced) {
      if (!me) return;
      touched = true;
      if (reduced) map.setView(me, 14, { animate: false });
      else map.flyTo(me, 14, { duration: 0.8 });
    },
    /** Every doctor on screen at once (when the phone's location is off). */
    fitAll() {
      if (!data.docs.length) return;
      touched = true;
      map.fitBounds(L.latLngBounds(data.docs.map((d) => [d.lat, d.lng])), {
        paddingTopLeft: [40, 70],
        paddingBottomRight: [40, foot().pad],
        maxZoom: 14,
        animate: !data.reduced,
      });
    },
    zoomIn() { touched = true; map.zoomIn(); },
    zoomOut() { touched = true; map.zoomOut(); },
    invalidate,
    destroy() {
      if (ro) ro.disconnect();
      el.removeEventListener("pointerdown", touch);
      el.removeEventListener("touchstart", touch);
      el.removeEventListener("wheel", touch);
      el.removeEventListener("keydown", touch);
      map.remove();
    },
  };
}

/* ------------------------------------------------------------------- css */

/*
 * The design's map styles (main.dc.html: .mpin, .mclu, .mme, the Leaflet
 * tweaks, .mp-card / .mp-zoom at wider screens, and the few shared button
 * classes the card uses: .ad-press, .ad-ghost, .ad-primary, .sp-chip,
 * .mp-nv, .hit, .ad-fade). Scoped under .dmv-root so nothing leaks into the
 * rest of the app; keyframes carry a dmv prefix for the same reason.
 * Rendered as <style href={MAP_CSS_HREF} precedence="default">, one copy.
 *
 * The design also sets .leaflet-container's font and background, but its
 * leaflet.css loads after them and wins, so what it shows is Leaflet's own
 * grey and font. Those rules are left out here for the same result.
 *
 * When the Doctor List itself is 1024px wide or more, the design's side list
 * (.mp-side, .mp-item, .mp-q ...) stands beside the map in place of the
 * bottom card. DoctorMapView picks that by the list's width, not the
 * screen's, so those rules are not inside a media query.
 */
export const MAP_CSS_HREF = "elbrit-doctor-map";
export const MAP_CSS = `
.dmv-root .mpin{position:relative;width:30px;height:30px;box-sizing:border-box;border-radius:50%;background:#fff;border:2px solid #432dd7;color:#432dd7;display:grid;place-items:center;font:700 10.5px/1 Inter,sans-serif;letter-spacing:.02em;box-shadow:0 6px 14px -4px rgba(30,42,90,.45);transition:transform .2s cubic-bezier(.22,1,.36,1),background .2s,color .2s;cursor:pointer}
.dmv-root .mpin::after{content:"";position:absolute;left:50%;bottom:-8px;margin-left:-5px;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #432dd7}
.dmv-root .mpin.hov{transform:scale(1.18) translateY(-3px);border-color:#432dd7;box-shadow:0 0 0 4px rgba(67,45,215,.18),0 8px 16px -4px rgba(30,42,90,.5)}
.dmv-root .mpin.on{background:#432dd7;color:#fff;transform:scale(1.22) translateY(-3px)}
.dmv-root .mpin.pk{background:#16a34a;border-color:#16a34a;color:#fff}
.dmv-root .mpin.pk::after{border-top-color:#16a34a}
.dmv-root .mclu{position:relative;width:38px;height:38px;box-sizing:border-box;border-radius:50%;background:#432dd7;color:#fff;border:3px solid #fff;display:grid;place-items:center;font:700 13px/1 Inter,sans-serif;box-shadow:0 0 0 5px rgba(67,45,215,.2),0 6px 14px -4px rgba(30,42,90,.45);cursor:pointer}
.dmv-root .mclu.sel{background:#2a1aa8;box-shadow:0 0 0 6px rgba(67,45,215,.38),0 6px 14px -4px rgba(30,42,90,.5)}
.dmv-root .mclu::after{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
.dmv-root .mme{width:14px;height:14px;box-sizing:content-box;border-radius:50%;background:#155dfc;border:3px solid #fff;box-shadow:0 0 0 0 rgba(21,93,252,.35),0 2px 6px rgba(16,24,40,.35);animation:dmvMePulse 2s ease-out infinite}
@keyframes dmvMePulse{0%{box-shadow:0 0 0 0 rgba(21,93,252,.35),0 2px 6px rgba(16,24,40,.35)}100%{box-shadow:0 0 0 14px rgba(21,93,252,0),0 2px 6px rgba(16,24,40,.35)}}
@keyframes dmvPinRing{0%{box-shadow:0 0 0 0 rgba(67,45,215,.45),0 6px 14px -4px rgba(30,42,90,.45)}70%,100%{box-shadow:0 0 0 12px rgba(67,45,215,0),0 6px 14px -4px rgba(30,42,90,.45)}}
.dmv-root .leaflet-tile-pane{filter:saturate(.7) contrast(.96) brightness(1.03)}
.dmv-root .leaflet-control-attribution{font-size:9.5px!important;background:rgba(255,255,255,.75)!important}
.dmv-root .leaflet-control-attribution a{color:#4a5565!important}
@keyframes dmvFade{from{opacity:0}to{opacity:1}}
@keyframes mpLift{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.mp-lift{animation:none!important}}
.dmv-root .ad-fade{animation:dmvFade .25s ease both}
.dmv-root .ad-press:active{transform:scale(.97)}
.dmv-root .ad-press:focus-visible,.dmv-root .ad-ghost:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dmv-root .sp-chip{position:relative}
.dmv-root .sp-chip::after{content:"";position:absolute;left:-6px;right:-6px;top:-8px;bottom:-8px}
.dmv-root .hit::after{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
.dmv-root .mp-zb{transition:background .16s,color .16s}
.dmv-root .mp-zb:focus-visible{outline:2px solid #432dd7;outline-offset:-2px}
.dmv-root .mp-side{animation:dmvFade .3s ease both}
.dmv-root .mp-list{scrollbar-gutter:stable}
.dmv-root .mp-list::-webkit-scrollbar{width:10px}
.dmv-root .mp-list::-webkit-scrollbar-track{background:transparent}
.dmv-root .mp-list::-webkit-scrollbar-thumb{background:#d9dce8;border-radius:10px;border:3px solid #fff}
.dmv-root .mp-list::-webkit-scrollbar-thumb:hover{background:#b9bfd3}
@supports not selector(::-webkit-scrollbar){.dmv-root .mp-list{scrollbar-width:thin;scrollbar-color:#d9dce8 transparent}}
@keyframes dmvRow{from{opacity:0;transform:translateY(8px)}}
@keyframes dmvActs{from{opacity:0;transform:translateY(-4px)}}
.dmv-root .mp-in{animation:dmvRow .36s cubic-bezier(.05,.7,.1,1) backwards}
.dmv-root .mp-acts{animation:dmvActs .24s cubic-bezier(.05,.7,.1,1) backwards}
.dmv-root .mp-row:focus-visible{outline:2px solid #432dd7;outline-offset:-2px}
.dmv-root .mp-dir svg{transition:transform .16s cubic-bezier(.2,0,0,1)}
.dmv-root .mp-q:focus-within{border-color:#432dd7!important;background:#fff!important;box-shadow:0 0 0 3px rgba(67,45,215,.12)}
.dmv-root .mp-q input::placeholder{color:#99a1af;opacity:1}
.dmv-root .mp-q input::-webkit-search-cancel-button,.dmv-root .mp-q input::-webkit-search-decoration{-webkit-appearance:none;appearance:none;display:none}
.dmv-root .mp-qx:focus-visible{outline:2px solid #432dd7;outline-offset:1px}
.dmv-root .mp-sort{position:relative;display:inline-flex;align-items:center;gap:5px;height:24px;box-sizing:border-box;margin:0;padding:0 10px 0 8px;border:0;border-radius:999px;background:#f1f3f8;font:inherit;font-size:11.5px;font-weight:600;line-height:1;color:#4a5565;white-space:nowrap;cursor:pointer;transition:background .16s,color .16s,transform .12s}
.dmv-root .mp-sort::after{content:"";position:absolute;left:-4px;right:-4px;top:-8px;bottom:-8px}
.dmv-root .mp-sort>svg{flex:none;display:block}
.dmv-root .mp-sort[aria-disabled="true"]{color:#99a1af;cursor:default}
.dmv-root .mp-sort:not([aria-disabled="true"]):active{transform:scale(.97)}
.dmv-root .mp-sort:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dmv-root .mp-tip{position:absolute;right:0;top:calc(100% + 8px);z-index:5;width:max-content;max-width:220px;box-sizing:border-box;padding:7px 10px;border-radius:8px;background:#1e2a5a;color:#fff;font-size:12px;font-weight:500;line-height:1.35;white-space:normal;box-shadow:0 10px 24px -10px rgba(16,24,40,.55);opacity:0;visibility:hidden;transform:translateY(-3px);transition:opacity .16s,transform .16s,visibility .16s;pointer-events:none}
.dmv-root .mp-tip::before{content:"";position:absolute;right:16px;top:-5px;border:5px solid transparent;border-top:0;border-bottom-color:#1e2a5a}
.dmv-root .mp-sort[aria-disabled="true"]:focus-visible+.mp-tip,.dmv-root .mp-tip[data-open="1"]{opacity:1;visibility:visible;transform:none}
@media (hover:hover){
.dmv-root .ad-primary:hover{background:#3727b5!important}
.dmv-root .mp-zb:hover{background:#f4f3ff!important;color:#432dd7!important}
.dmv-root .mp-item:not(.mp-sel):hover{background:#f7f8fc!important}
.dmv-root .mp-dir:hover svg{transform:translate(2px,-2px)}
.dmv-root .mp-sort:not([aria-disabled="true"]):hover{background:#e8eaf2;color:#1e2a5a}
.dmv-root .mp-sort[aria-disabled="true"]:hover+.mp-tip{opacity:1;visibility:visible;transform:none}
.dmv-root .mp-qx:hover{background:#dfe2ec!important}
.dmv-root .mp-open:hover{border-color:#c7c2fb!important;background:#fafaff!important}
}
.dmv-root .mp-strip-row::-webkit-scrollbar{display:none}
@media (min-width:768px){
.dmv-root .mp-card{left:16px!important;right:auto!important;bottom:16px!important;width:min(400px,calc(100% - 32px))!important;border:1px solid rgba(15,23,42,.06)}
}
@media (min-width:1024px){
.dmv-root .mp-zoom{display:flex!important}
.dmv-root .mp-map .leaflet-tile-pane{filter:saturate(.45) contrast(.93) brightness(1.04)}
.dmv-root .mp-map,.dmv-root .mp-side{border-color:#e6e9f1!important;box-shadow:0 1px 2px rgba(16,24,40,.04),0 14px 30px -20px rgba(30,42,90,.4)!important}
.dmv-root .mpin.on{animation:dmvPinRing 2s ease-out infinite}
}
@media (prefers-reduced-motion:reduce){
.dmv-root .mme{animation:none}
.dmv-root .mpin{transition:none}
.dmv-root .mpin.on{animation:none!important}
.dmv-root .ad-fade{animation-duration:.01ms!important;animation-iteration-count:1!important}
.dmv-root .mp-side,.dmv-root .mp-in,.dmv-root .mp-acts{animation:none!important}
.dmv-root .mp-dir svg,.dmv-root .mp-tip,.dmv-root .mp-sort{transition:none}
}
`;
