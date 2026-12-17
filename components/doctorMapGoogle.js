/**
 * doctorMapGoogle — the Map view drawn on Google's map, when the Google key
 * and map id are set (googleMaps.js). Without them, or when Google fails,
 * DoctorMapView draws the Leaflet + Esri map of doctorMap.js, as before.
 *
 * Only the drawing changes. The doctors, their order, distances, the side
 * list and the card are the same (doctorMap.js, DoctorMapView.jsx), and so
 * are the pins, colours and clusters: the pins are the same HTML and CSS
 * (.mpin, .mclu, .mme) placed as Google "advanced markers", and the clusters
 * are doctorMap.js's own clusterPoints, handed to Google's MarkerClusterer
 * (@googlemaps/markerclusterer) to draw. The same doctors end up in the same
 * clusters as on the Leaflet map, because both maps measure pixels the same
 * way (Web Mercator, 256px tiles).
 *
 * The map itself is the page's ONE Google map (sharedGoogleMap): every new
 * map is a billed "map load", so it is made once per visit and lent to the
 * Map view each time it opens. Closing the view (List, a filter, a resize)
 * takes the pins off and keeps the map.
 *
 * createGoogleDoctorMap returns the same controller as doctorMap.js's
 * createDoctorMap: { update, hover, locate, fitAll, zoomIn, zoomOut,
 * invalidate, destroy }.
 */

import { clusterPoints } from "./doctorMap";
import { googleLib, googleMapDown, sharedGoogleMap } from "./googleMaps";

/* --------------------------------------------------------------- pixels */

const TILE = 256;
const MAX_LAT = 85.0511287798;

/** [lat, lng] -> world pixels at zoom z (what Leaflet's map.project gives). */
export function project(lat, lng, z) {
  const size = TILE * 2 ** z;
  const la = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const sin = Math.sin((la * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

/** World pixels at zoom z -> { lat, lng }. */
export function unproject(x, y, z) {
  const size = TILE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng: (x / size) * 360 - 180 };
}

/**
 * The view that shows every point ([lat, lng]) inside a box of w x h pixels,
 * `pad` ({ top, right, bottom, left }) kept clear, no closer than maxZoom:
 * { center: { lat, lng }, zoom }. The same framing Leaflet's fitBounds gave.
 */
export function fitView(points, w, h, pad, maxZoom) {
  for (let z = maxZoom; z >= 2; z--) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    points.forEach(([la, lo]) => {
      const p = project(la, lo, z);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });
    if (maxX - minX <= w - pad.left - pad.right && maxY - minY <= h - pad.top - pad.bottom) {
      const cx = (minX + maxX) / 2 + (pad.right - pad.left) / 2;
      const cy = (minY + maxY) / 2 + (pad.bottom - pad.top) / 2;
      return { center: unproject(cx, cy, z), zoom: z };
    }
  }
  const [la, lo] = points[0];
  return { center: { lat: la, lng: lo }, zoom: 2 };
}

/* ------------------------------------------------------------ controller */

// Above this many pins/clusters only those on screen (plus a margin) are
// drawn, and the set is redrawn after every pan (as the Leaflet map does).
const DRAW_ALL_UP_TO = 400;
const DRAW_MARGIN_PX = 160;

// Which Map view holds the page's one Google map now. Only that view may
// take the map out of its box when it closes: in development React opens a
// view, closes it and opens it again at once, and the first view's closing
// used to pull the map out of the second view's box (a blank box).
let holder = 0;

// The map has drawn at least once on this visit ("tilesloaded" or "idle").
let drewOnce = false;
// How long the map gets to draw before the page uses the free map instead.
export const DRAW_WAIT_MS = 8000;

/**
 * Lend the page's Google map to the Map view's box `host` and draw the
 * doctors on it. Throws when Google can't be loaded (the caller then draws
 * the Leaflet map). `alive()` says whether the view is still open: when it
 * closed while Google was loading, nothing is attached and the answer is
 * null. destroy() takes the pins off and gives the map back.
 */
export async function loadGoogleDoctorMap(host, opts) {
  const { alive = () => true, ...rest } = opts || {};
  const [{ map, div }, { AdvancedMarkerElement }, mc] = await Promise.all([
    sharedGoogleMap(host),
    googleLib("marker"),
    import("@googlemaps/markerclusterer"),
  ]);
  if (!alive() || !host) return null;
  const mine = ++holder;
  if (div.parentNode !== host) host.appendChild(div);
  const ctl = createGoogleDoctorMap({ map, el: div, AdvancedMarkerElement, MarkerClusterer: mc.MarkerClusterer, Cluster: mc.Cluster }, rest);
  const stopWatch = watchDraw(map, div);
  return {
    ...ctl,
    destroy() {
      stopWatch();
      try {
        ctl.destroy();
      } catch {
        // See createGoogleDoctorMap.destroy: never let Google stop the cleanup.
      }
      if (holder === mine && div.parentNode === host) host.removeChild(div);
    },
  };
}

/**
 * The safety net: if the map has not drawn within DRAW_WAIT_MS of being put
 * in the box (no "tilesloaded" or "idle"), the page uses Leaflet + Esri for
 * the rest of the visit, with one console warning. A blank box is never the
 * result. A map that already drew once and still has its picture is fine.
 */
function watchDraw(map, div) {
  let drew = false;
  const ok = () => {
    drew = true;
    drewOnce = true;
  };
  const a = map.addListener("tilesloaded", ok);
  const b = map.addListener("idle", ok);
  const t = setTimeout(() => {
    if (drew || !div.isConnected || div.clientWidth === 0) return; // drew, or not on screen to judge
    if (drewOnce && div.querySelector(".gm-style")) return;
    googleMapDown(`The Google map didn't draw within ${DRAW_WAIT_MS / 1000} seconds`);
  }, DRAW_WAIT_MS);
  return () => {
    clearTimeout(t);
    a.remove();
    b.remove();
  };
}

function box(cls, text, center) {
  const outer = document.createElement("div");
  // An advanced marker stands on its bottom middle: a pin's tip is there
  // (30px round + its 7px point), a cluster or "me" dot is centred on it.
  outer.style.cssText = center ? "transform:translateY(50%)" : "padding-bottom:7px";
  const inner = document.createElement("div");
  inner.className = cls;
  if (text != null) inner.textContent = text;
  outer.appendChild(inner);
  return outer;
}

/**
 * The Map view's drawing on a Google map. `g`: { map, el (the map's div),
 * AdvancedMarkerElement, MarkerClusterer, Cluster }. `onPick(key)` is called
 * when a pin is tapped. See doctorMap.js createDoctorMap for update().
 */
export function createGoogleDoctorMap(g, { onPick }) {
  const { map, el, AdvancedMarkerElement, MarkerClusterer, Cluster } = g;

  let data = { docs: [], me: null, sel: "", reduced: false, card: true };
  let hovKey = "";
  const pins = new Map(); // key -> the doctor's marker (made once, reused)
  let setSig = null;
  let setKeys = new Set();
  let selKey = null;
  let hadMe = false;
  let ready = false;
  let touched = false;
  let clusters = new Map(); // zoom -> clusters
  let version = 0;
  let drawnSig = "";
  let pendingFrame = false;
  let dead = false;

  const touch = () => { touched = true; };
  el.addEventListener("pointerdown", touch, { passive: true });
  el.addEventListener("touchstart", touch, { passive: true });
  el.addEventListener("wheel", touch, { passive: true });
  el.addEventListener("keydown", touch);

  // The phone's card sits BELOW the Google map (DoctorMapView makes the map
  // stop above it, so Google's logo stays in view): no room to keep clear.
  const foot = () => ({ pad: 40, lift: 0, clear: 40 });
  const size = () => ({ x: el.clientWidth, y: el.clientHeight });
  const zoom = () => Math.round(map.getZoom() ?? 5);

  function clusterAt(z) {
    let c = clusters.get(z);
    if (!c) {
      c = clusterPoints(
        data.docs.map((d) => {
          const p = project(d.lat, d.lng, z);
          return { x: p.x, y: p.y, d };
        }),
      );
      clusters.set(z, c);
    }
    return c;
  }

  function centerPx(z) {
    const c = map.getCenter();
    return c ? project(c.lat(), c.lng(), z) : { x: 0, y: 0 };
  }

  /** Where a point is in the map's box, in pixels from its top-left. */
  function boxPoint(lat, lng) {
    const z = map.getZoom() ?? 5;
    const c = centerPx(z);
    const p = project(lat, lng, z);
    const s = size();
    return { x: p.x - c.x + s.x / 2, y: p.y - c.y + s.y / 2 };
  }

  function setView(center, z, animate) {
    if (animate && z === map.getZoom()) {
      map.panTo(center);
      return;
    }
    map.setZoom(z);
    if (animate) map.panTo(center);
    else map.setCenter(center);
  }

  const PAD = () => ({ top: 70, left: 40, right: 40, bottom: foot().pad });

  /** The first framing: the doctors within 25 km and the phone (or all doctors without a location). */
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
    const s = size();
    if (s.x < 120 || s.y < 220) {
      // Not laid out yet (or hidden): frame properly once the box has a size.
      const v = fitView(pts, 1000, 1000, { top: 0, left: 0, right: 0, bottom: 0 }, 12);
      setView(v.center, 12, false);
      pendingFrame = true;
      ready = true;
      return;
    }
    pendingFrame = false;
    const v = fitView(pts, s.x, s.y, PAD(), 14);
    setView(v.center, v.zoom, false);
    ready = true;
  }

  /** Bring the selected doctor into view, out of any cluster (up to zoom 16). */
  function focusSel(animate) {
    const sel = data.docs.find((d) => d.key === data.sel);
    if (!sel || !ready) return;
    const { lift, clear } = foot();
    let z = zoom();
    const z0 = z;
    while (z < 16 && clusterAt(z).some((c) => c.ds.length > 1 && c.ds.some((d) => d.key === data.sel))) z++;
    const p = project(sel.lat, sel.lng, z);
    const center = unproject(p.x, p.y + lift, z);
    const pt = boxPoint(sel.lat, sel.lng);
    const s = size();
    const visible = pt.x > 30 && pt.x < s.x - 30 && pt.y > 60 && pt.y < s.y - clear;
    if (z !== z0 || !visible || animate) setView(center, z, animate);
  }

  /* -- pins */

  function paint(key) {
    const m = pins.get(key);
    const dot = m?.content?.firstElementChild;
    if (!m || !dot) return;
    const on = key === data.sel;
    const lifted = key === hovKey;
    dot.classList.toggle("on", on);
    dot.classList.toggle("hov", lifted);
    dot.classList.toggle("pk", Boolean(data.tick?.has(key)));
    m.zIndex = on ? 1000 : lifted ? 950 : 0;
  }

  function pinOf(d) {
    let m = pins.get(d.key);
    if (!m) {
      m = new AdvancedMarkerElement({ position: { lat: d.lat, lng: d.lng }, content: box("mpin", d.initials), title: d.name, gmpClickable: true });
      const key = d.key;
      m.addEventListener("gmp-click", () => onPick(key));
      pins.set(d.key, m);
    } else if (m.__d && (m.__d.lat !== d.lat || m.__d.lng !== d.lng)) {
      m.position = { lat: d.lat, lng: d.lng };
    }
    m.__d = d;
    m.content?.firstElementChild?.classList.toggle("pk", Boolean(data.tick?.has(d.key)));
    return m;
  }

  // The clusters for the clusterer: doctorMap.js's clusterPoints at the
  // map's zoom, the selected doctor kept out of its cluster on a computer.
  const algorithm = {
    calculate() {
      if (dead || !ready) {
        const changed = drawnSig !== "";
        drawnSig = "";
        return { clusters: [], changed };
      }
      const z = zoom();
      const all = clusterAt(z);
      const some = all.length > DRAW_ALL_UP_TO;
      let shown = all;
      let viewSig = "";
      if (some) {
        const c = centerPx(z);
        const s = size();
        const minX = c.x - s.x / 2 - DRAW_MARGIN_PX;
        const maxX = c.x + s.x / 2 + DRAW_MARGIN_PX;
        const minY = c.y - s.y / 2 - DRAW_MARGIN_PX;
        const maxY = c.y + s.y / 2 + DRAW_MARGIN_PX;
        shown = all.filter((k) => k.x >= minX && k.x <= maxX && k.y >= minY && k.y <= maxY);
        viewSig = `|${Math.round(c.x)},${Math.round(c.y)}`;
      }
      const sig = `${z}|${data.sel}|${data.card}|${version}${viewSig}`;
      const changed = sig !== drawnSig;
      drawnSig = sig;
      const out = [];
      const one = (d) => out.push(new Cluster({ markers: [pinOf(d)], position: { lat: d.lat, lng: d.lng } }));
      const group = (ds, x, y) => out.push(new Cluster({ markers: ds.map(pinOf), position: unproject(x, y, z) }));
      shown.forEach((c) => {
        if (c.ds.length === 1) {
          one(c.ds[0]);
          return;
        }
        const sel = data.card ? null : c.ds.find((d) => d.key === data.sel);
        if (!sel) {
          group(c.ds, c.x, c.y);
          return;
        }
        const rest = c.ds.filter((d) => d !== sel);
        if (rest.length === 1) one(rest[0]);
        else {
          const p = project(sel.lat, sel.lng, z);
          const n = c.ds.length;
          group(rest, (c.x * n - p.x) / (n - 1), (c.y * n - p.y) / (n - 1));
        }
        one(sel);
      });
      return { clusters: out, changed };
    },
  };

  const renderer = {
    render(cluster) {
      const ds = cluster.markers.map((m) => m.__d).filter(Boolean);
      const hasSel = ds.some((d) => d.key === data.sel);
      return new AdvancedMarkerElement({
        position: cluster.position,
        content: box(`mclu${hasSel ? " sel" : ""}`, String(ds.length), true),
        title: `${ds.length} doctors here, tap to zoom in`,
        zIndex: hasSel ? 900 : 100,
        gmpClickable: true,
      });
    },
  };

  // A cluster tapped: zoom in on its doctors (the Leaflet map's rule).
  const onClusterClick = (_e, cluster) => {
    touched = true;
    const ds = cluster.markers.map((m) => m.__d).filter(Boolean);
    if (!ds.length) return;
    const z = zoom();
    const same = ds.every((d) => d.lat === ds[0].lat && d.lng === ds[0].lng);
    if (same) {
      setView({ lat: ds[0].lat, lng: ds[0].lng }, Math.min(18, z + 2), !data.reduced);
      return;
    }
    const s = size();
    const v = fitView(ds.map((d) => [d.lat, d.lng]), s.x, s.y, { top: 70, left: 70, right: 70, bottom: 70 }, Math.min(18, z + 3));
    setView(v.center, v.zoom, false);
  };

  const clusterer = new MarkerClusterer({ map, markers: [], algorithm, renderer, onClusterClick });

  function draw() {
    if (!dead && ready) clusterer.render();
  }

  let meMarker = null;
  function syncMe() {
    if (data.me) {
      const position = { lat: data.me[0], lng: data.me[1] };
      if (!meMarker) {
        meMarker = new AdvancedMarkerElement({ map, position, content: box("mme", null, true), zIndex: 2000, gmpClickable: false });
      } else {
        meMarker.position = position;
      }
    } else if (meMarker) {
      meMarker.map = null;
      meMarker = null;
    }
  }

  function update(next) {
    if (dead) return;
    if (next.docs !== data.docs) {
      clusters = new Map();
      version++;
    }
    const before = data.sel;
    const tickWas = data.tick;
    data = { ...next, card: next.card !== false };
    // Select mode's ticks changed: repaint the pins already made.
    if (tickWas !== next.tick) for (const k of pins.keys()) paint(k);
    const keys = new Set(next.docs.map((d) => d.key));
    const sig = [...keys].sort().join("|");
    const setChanged = sig !== setSig;
    // Doctors gone from the list leave the map for good.
    if (setChanged) {
      for (const [k, m] of pins) {
        if (!keys.has(k)) {
          m.map = null;
          pins.delete(k);
        }
      }
    }
    syncMe();

    const meArrived = !!next.me && !hadMe;
    if (next.me) hadMe = true;

    let reframe = false;
    if (!ready) reframe = true;
    else if (setChanged) {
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
    if (before !== next.sel) {
      paint(before);
      paint(next.sel);
    }
    draw();
    // A pin drawn earlier keeps its look: set it for the selected one now.
    paint(next.sel);
  }

  function hover(key, on) {
    const k = key == null ? "" : String(key);
    const next = on && k ? k : !k || hovKey === k ? "" : hovKey;
    if (next === hovKey) return;
    const before = hovKey;
    hovKey = next;
    paint(before);
    paint(next);
  }

  function invalidate() {
    if (pendingFrame && !touched) {
      frame();
      if (!pendingFrame) {
        focusSel(false);
        draw();
      }
    }
  }

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => invalidate()) : null;
  if (ro) ro.observe(el);

  // New pins get their look (selected, lifted) as the clusterer puts them on.
  const idle = map.addListener("idle", () => {
    if (data.sel) paint(data.sel);
    if (hovKey) paint(hovKey);
  });

  return {
    update,
    hover,
    locate(me, reduced) {
      if (!me) return;
      touched = true;
      setView({ lat: me[0], lng: me[1] }, 14, !reduced);
    },
    fitAll() {
      if (!data.docs.length) return;
      touched = true;
      const s = size();
      const v = fitView(data.docs.map((d) => [d.lat, d.lng]), s.x, s.y, PAD(), 14);
      setView(v.center, v.zoom, !data.reduced);
    },
    zoomIn() { touched = true; map.setZoom((map.getZoom() ?? 5) + 1); },
    zoomOut() { touched = true; map.setZoom((map.getZoom() ?? 5) - 1); },
    invalidate,
    destroy() {
      dead = true;
      if (ro) ro.disconnect();
      idle.remove();
      el.removeEventListener("pointerdown", touch);
      el.removeEventListener("touchstart", touch);
      el.removeEventListener("wheel", touch);
      el.removeEventListener("keydown", touch);
      // Google can throw while taking markers off a map whose key it has
      // just refused (gm_authFailure): each step on its own, so one failure
      // never stops the rest or the switch to the free map.
      const safe = (fn) => {
        try { fn(); } catch { /* the map is going away anyway */ }
      };
      safe(() => clusterer.setMap(null));
      pins.forEach((m) => safe(() => { m.map = null; }));
      pins.clear();
      if (meMarker) safe(() => { meMarker.map = null; });
      // The map stays: the page's one Google map, lent again next time.
    },
  };
}
