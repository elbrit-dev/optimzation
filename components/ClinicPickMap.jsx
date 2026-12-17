import { useEffect, useRef, useState } from "react";
import { googlePickerOn, pickerGoogleMap } from "./googleMaps";

/**
 * ClinicPickMap — the Google map on the clinic drawer's first step.
 *
 *   blue dot   where the phone is (when location is on)
 *   red pins   the suggested clinics and hospitals (spots); a tap on the map
 *              near one snaps to it (the user, 2026-12-16)
 *   blue pin   the place picked, named; the newest one is centred
 *
 * Borrows the page's one picker map (googleMaps.js pickerGoogleMap), the same
 * map the pharmacy step uses, so only one Google map is made per visit.
 * Draws nothing when Google maps are off.
 *
 * Props
 *   me      [lat, lng] | null    the phone's location
 *   home    { ll, label } | null  the doctor's known spot (ERP or visits), a navy pin
 *   picks   [{ name, ll: [lat, lng] }]   picked places with a map point
 *   height  px (default 170)
 *   onLocate  () => void: the "Use my location" icon at the map's bottom right
 *   locating  that is busy (the icon spins)
 *   fill      grow into the space its flex-column parent has left (at least
 *             260 px) instead of a fixed height
 */
export default function ClinicPickMap({ me, home = null, visits = null, focus = null, spots = null, onSpot = null, picks, height = 240, onPin = null, onLocate = null, locating = false, fill = false, hint = "", onPoi = null }) {
  // spots: suggested clinics, red pins with their names; tapping one calls onSpot(i).
  const spotRef = useRef(onSpot);
  spotRef.current = onSpot;
  const spotsRef = useRef(spots);
  spotsRef.current = spots;
  const boxRef = useRef(null);
  // A tap on the map drops the clinic there (onPin([lat, lng])).
  const pinRef = useRef(onPin);
  pinRef.current = onPin;
  // A tap on one of Google's own place icons (KMCH Hospital, …):
  // onPoi(placeId, [lat, lng]) instead of a plain pin (the user, 2026-12-16).
  const poiRef = useRef(onPoi);
  poiRef.current = onPoi;
  const poiOn = !!onPoi;
  const drawnRef = useRef([]);
  const tapRef = useRef(null);
  const centredRef = useRef(false); // centred once on a pick: later picks don't jump the map
  const [state, setState] = useState(googlePickerOn() ? "loading" : "off");
  const [tries, setTries] = useState(0);

  const meKey = me ? `${me[0]},${me[1]}` : "";
  const homeKey = home?.ll ? `${home.ll[0]},${home.ll[1]}|${home.label || ""}` : "";
  const pickKey = (picks ?? []).map((p) => `${p.name}@${p.ll?.[0]},${p.ll?.[1]}`).join("|");
  const visitKey = (visits ?? []).map((v) => `${v.ll?.[0]},${v.ll?.[1]}`).join("|") + (focus ? `@${focus[0]},${focus[1]}` : "") + "#" + (spots ?? []).map((p) => `${p.name}@${p.ll?.[0]}`).join("|");

  useEffect(() => {
    if (!boxRef.current || !googlePickerOn()) return undefined;
    let dead = false;
    pickerGoogleMap(boxRef.current).then(
      (g) => {
        if (dead || !boxRef.current) return;
        if (g.div.parentNode !== boxRef.current) boxRef.current.appendChild(g.div);
        setState("ready");
        clear(drawnRef.current);
        const drawn = [];
        const { AdvancedMarkerElement } = g.lib;
        if (me) {
          const dot = document.createElement("div");
          dot.className = "cpm-me";
          dot.title = "You are here";
          drawn.push(new AdvancedMarkerElement({ map: g.map, position: { lat: me[0], lng: me[1] }, content: dot, zIndex: 900 }));
        }
        if (home?.ll) {
          const el = document.createElement("div");
          el.className = "cpm-pin cpm-home";
          el.innerHTML = `<span>${esc(home.label || "Doctor's location")}</span>${HOME_SVG}`;
          drawn.push(new AdvancedMarkerElement({ map: g.map, position: { lat: home.ll[0], lng: home.ll[1] }, content: el, title: home.label || "Doctor's location", zIndex: 950 }));
        }
        // The doctor's last visits: numbered, 1 = the newest.
        // Visits at (almost) the same spot share one pin (the user, 16 Dec
        // 2026: five visits stacked showed as just "1"): it reads "1–5" or
        // "1, 3", and its title lists each visit's date.
        visitGroups(visits).forEach((grp, k) => {
          const el = document.createElement("div");
          el.className = grp.n.length > 1 ? "cpm-visit many" : "cpm-visit";
          el.textContent = numbersText(grp.n);
          const title = grp.v.map((v, j) => (v.date ? `Visit ${grp.n[j]} · ${v.date}` : `Visit ${grp.n[j]}`)).join("\n");
          drawn.push(new AdvancedMarkerElement({ map: g.map, position: { lat: grp.ll[0], lng: grp.ll[1] }, content: el, title, zIndex: 1100 - k }));
        });
        (spots ?? []).forEach((p, i) => {
          if (!Array.isArray(p.ll)) return;
          const el = document.createElement("div");
          // A small red pin, no label (the user, 16 Dec 2026: was a dot): the
          // doctor's visits stay on top and in view; the names are in the card row.
          el.className = "cpm-spot";
          el.innerHTML = SPOT_SVG;
          el.title = p.name;
          // The marker's own click (Google's), not the element's: on a phone
          // the map swallows the touch and the element gets no click (seen on
          // the phone, 16 Dec 2026: pointerdown, then nothing).
          const mk = new AdvancedMarkerElement({ map: g.map, position: { lat: p.ll[0], lng: p.ll[1] }, content: el, title: p.name, zIndex: 700 + i, gmpClickable: true });
          mk.addListener("click", () => spotRef.current?.(i));
          drawn.push(mk);
        });
        const pts = (picks ?? []).filter((p) => Array.isArray(p.ll));
        pts.forEach((p, i) => {
          const el = document.createElement("div");
          el.className = "cpm-pin" + (i === pts.length - 1 ? " last" : "");
          el.innerHTML = `<span>${esc(p.name)}</span>${PIN_SVG}`;
          drawn.push(new AdvancedMarkerElement({ map: g.map, position: { lat: p.ll[0], lng: p.ll[1] }, content: el, title: p.name, zIndex: 1200 + i }));
        });
        drawnRef.current = drawn;
        tapRef.current?.remove?.();
        g.map.setClickableIcons?.(poiOn);
        tapRef.current = g.map.addListener("click", (e) => {
          const ll = e?.latLng;
          const at = ll ? [+ll.lat().toFixed(6), +ll.lng().toFixed(6)] : null;
          if (e?.placeId && poiRef.current) {
            e.stop?.(); // no Google info window
            poiRef.current(e.placeId, at);
            return;
          }
          // A tap close to a suggested clinic's pin picks that clinic (snap),
          // not a plain pin beside it (the user, 2026-12-16).
          const near = at ? nearestSpot(spotsRef.current, at, g.map) : -1;
          if (near >= 0 && spotRef.current) {
            spotRef.current(near);
            return;
          }
          if (at && pinRef.current) pinRef.current(at);
        });
        // The newest pick in the middle; else `focus` (the clinic being
        // edited, else the doctor's spot: a geo-tagged clinic, the doctor's
        // ERP point or 2+ visits together, doctorHome.js); else the phone's
        // spot (the user, 2026-12-16); else the doctor's visits in view; else India.
        const last = pts[pts.length - 1];
        const vll = (visits ?? []).map((v) => v?.ll).filter((ll) => Array.isArray(ll) && Number.isFinite(ll[0]) && Number.isFinite(ll[1]));
        // A pick moved or changed nearby stays as the map is (no jump on each
        // tap); the map only pans when the pick is out of view (the user,
        // 2026-12-16), and centres when it first opens.
        const inView = (ll) => {
          const b = g.map.getBounds?.();
          return !!b && b.contains({ lat: ll[0], lng: ll[1] });
        };
        if (last && centredRef.current && inView(last.ll)) {
          // stays put
        } else if (last && centredRef.current) {
          g.map.panTo({ lat: last.ll[0], lng: last.ll[1] });
        } else if (last) {
          g.map.setCenter({ lat: last.ll[0], lng: last.ll[1] });
          g.map.setZoom(16);
          centredRef.current = true;
        } else if (focus) {
          g.map.setCenter({ lat: focus[0], lng: focus[1] });
          g.map.setZoom(16);
        } else if (me) {
          g.map.setCenter({ lat: me[0], lng: me[1] });
          g.map.setZoom(16);
        } else if (vll.length) {
          const lats = vll.map((l) => l[0]);
          const lngs = vll.map((l) => l[1]);
          const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lngs) - Math.min(...lngs));
          if (vll.length === 1 || span < 0.0015) {
            g.map.setCenter({ lat: (Math.max(...lats) + Math.min(...lats)) / 2, lng: (Math.max(...lngs) + Math.min(...lngs)) / 2 });
            g.map.setZoom(16);
          } else {
            const b = new window.google.maps.LatLngBounds();
            vll.forEach((l) => b.extend({ lat: l[0], lng: l[1] }));
            g.map.fitBounds(b, 40);
            window.google.maps.event.addListenerOnce(g.map, "idle", () => {
              if (g.map.getZoom() > 17) g.map.setZoom(17);
            });
          }
        } else if (focus) {
          g.map.setCenter({ lat: focus[0], lng: focus[1] });
          g.map.setZoom(16);
        } else if (home?.ll) {
          g.map.setCenter({ lat: home.ll[0], lng: home.ll[1] });
          g.map.setZoom(16);
        } else if (visits?.[0]?.ll) {
          g.map.setCenter({ lat: visits[0].ll[0], lng: visits[0].ll[1] });
          g.map.setZoom(16);
        } else if (me) {
          g.map.setCenter({ lat: me[0], lng: me[1] });
          g.map.setZoom(15);
        } else {
          g.map.setCenter({ lat: 20.6, lng: 78.9 });
          g.map.setZoom(5);
        }
      },
      // A key / quota refusal: no Google map this visit. Anything else (a slow
      // or dropped connection): say so, with Try again.
      () => !dead && setState(googlePickerOn() ? "failed" : "off"),
    );
    return () => {
      dead = true;
      tapRef.current?.remove?.();
      tapRef.current = null;
      // The map is lent to the pharmacy picker next: its icons go back to not clickable.
      pickerGoogleMap().then((g) => g.map.setClickableIcons?.(false), () => {});
    };
    // Redrawn only when the spot or the picks change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meKey, homeKey, pickKey, visitKey, tries, poiOn]);

  useEffect(() => () => clear(drawnRef.current), []);

  if (state === "off") return null;
  return (
    <div data-base-ui-swipe-ignore="" style={{ position: "relative", ...(fill ? { flex: "1 1 0", minHeight: 260 } : { height }), borderRadius: 12, overflow: "hidden", background: "#e8ecf2", margin: "8px 0 4px" }}>
      <style href="elbrit-clinic-pick-map" precedence="default">{CSS}</style>
      <div ref={boxRef} style={{ position: "absolute", inset: 0 }} />
      {state === "failed" ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 12, color: "#667085", textAlign: "center" }}>
          <div>
            The map didn&rsquo;t load.{" "}
            <button
              type="button"
              onClick={() => {
                setState("loading");
                setTries((n) => n + 1);
              }}
              style={{ border: 0, background: "none", padding: 0, color: "#1e2a5a", fontWeight: 600, textDecoration: "underline", cursor: "pointer", font: "inherit" }}
            >
              Try again
            </button>
          </div>
        </div>
      ) : null}
      {state === "loading" ? (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 12, color: "#667085" }}>Loading Google map…</div>
      ) : null}
      {onPin && state === "ready" ? (
        <div style={{ position: "absolute", left: "50%", top: 6, transform: "translateX(-50%)", padding: "2px 8px", borderRadius: 6, background: "rgba(255,255,255,.94)", border: "1px solid #e4e7ec", fontSize: 11, fontWeight: 600, color: "#475467", whiteSpace: "nowrap", pointerEvents: "none" }}>
          {hint || ((spots ?? []).length ? "Tap a pin, or tap the map to pin the clinic" : "Tap the map to pin the clinic")}
        </div>
      ) : null}
      {onLocate && state === "ready" ? (
        <button
          type="button"
          onClick={onLocate}
          disabled={locating}
          aria-label="Use my location"
          title="Use my location"
          className="cpm-loc"
        >
          {locating ? (
            <span aria-hidden="true" className="cpm-spin" />
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12h3M19 12h3M12 2v3M12 19v3" />
              <circle cx="12" cy="12" r="7" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      ) : null}
      {!me && !focus && !home?.ll && !(visits ?? []).length && !(picks ?? []).length && state === "ready" ? (
        <div style={{ position: "absolute", left: 8, bottom: 8, padding: "3px 8px", borderRadius: 6, background: "rgba(255,255,255,.92)", fontSize: 11, color: "#475467" }}>
          Turn on location to see where you are
        </div>
      ) : null}
    </div>
  );
}

function clear(list) {
  (list ?? []).forEach((o) => {
    try {
      o.map = null;
    } catch {
      /* gone */
    }
  });
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The picked place: blue (the user, 2026-12-16; was red).
const PIN_SVG =
  '<svg width="26" height="34" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#1a73e8"/><circle cx="12" cy="11.5" r="4.5" fill="#fff"/></svg>';

// A suggested clinic: a small red pin.
const SPOT_SVG =
  '<svg width="18" height="24" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#d92d20" stroke="#fff" stroke-width="2"/><circle cx="12" cy="11.5" r="4" fill="#fff"/></svg>';

/* A tap within SNAP_PX of a suggested clinic's pin snaps to it. */
const SNAP_PX = 32;
function nearestSpot(spots, at, map) {
  const zoom = map?.getZoom?.();
  if (!Array.isArray(spots) || !spots.length || !Number.isFinite(zoom)) return -1;
  // Metres per screen pixel at this zoom and latitude (Web Mercator).
  const mpp = (156543.03392 * Math.cos((at[0] * Math.PI) / 180)) / 2 ** zoom;
  let best = -1;
  let bestM = SNAP_PX * mpp;
  // People tap the pin's head, about 15 px above its point: measure from
  // the nearer of the two.
  const up = (15 * mpp) / 111320;
  spots.forEach((p, i) => {
    if (!Array.isArray(p?.ll)) return;
    const m = Math.min(metresApart(at, p.ll), metresApart(at, [p.ll[0] + up, p.ll[1]]));
    if (m <= bestM) {
      best = i;
      bestM = m;
    }
  });
  return best;
}

const HOME_SVG =
  '<svg width="26" height="34" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#1e2a5a"/><circle cx="12" cy="11.5" r="4.5" fill="#fff"/></svg>';

const CSS = `
.cpm-loc{position:absolute;right:10px;bottom:28px;width:44px;height:44px;display:grid;place-items:center;padding:0;border:0;border-radius:50%;background:#fff;color:#1a73e8;box-shadow:0 2px 6px rgba(16,24,40,.28);cursor:pointer;-webkit-tap-highlight-color:transparent}
.cpm-loc:active{background:#f2f4f7}
.cpm-loc:disabled{cursor:default}
.cpm-spin{width:18px;height:18px;border-radius:50%;border:2px solid #c7d7fb;border-top-color:#1a73e8;animation:cpmspin .8s linear infinite}
@keyframes cpmspin{to{transform:rotate(360deg)}}
.cpm-me{width:14px;height:14px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(26,115,232,.22),0 1px 3px rgba(0,0,0,.3)}
.cpm-pin{display:flex;flex-direction:column;align-items:center;transform:translateY(4px)}
.cpm-pin span{max-width:150px;margin-bottom:2px;padding:2px 7px;border-radius:6px;background:#fff;box-shadow:0 1px 4px rgba(15,23,42,.25);font:600 11px/1.3 Inter,system-ui,sans-serif;color:#1e2a5a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cpm-pin:not(.last):not(.cpm-home):not(.cpm-spot){opacity:.75}
.cpm-spot{cursor:pointer;width:18px;height:24px;transform:translateY(2px);filter:drop-shadow(0 1px 2px rgba(16,24,40,.35))}
.cpm-spot svg{display:block}
.cpm-visit.many{width:auto;min-width:20px;padding:0 6px;border-radius:10px;white-space:nowrap}
.cpm-visit{width:20px;height:20px;border-radius:50%;background:#1e2a5a;color:#fff;font:700 10.5px/20px Inter,system-ui,sans-serif;text-align:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(15,23,42,.35)}
`;

/* Visits within SAME_SPOT_M of the first visit of a group share one pin. */
const SAME_SPOT_M = 25;
function metresApart(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function visitGroups(visits) {
  const groups = [];
  (visits ?? []).forEach((v, i) => {
    if (!Array.isArray(v?.ll) || !Number.isFinite(+v.ll[0]) || !Number.isFinite(+v.ll[1])) return;
    const ll = [+v.ll[0], +v.ll[1]];
    const g = groups.find((x) => metresApart(x.ll, ll) <= SAME_SPOT_M);
    if (g) {
      g.n.push(i + 1);
      g.v.push(v);
    } else groups.push({ ll, n: [i + 1], v: [v] });
  });
  return groups;
}
/** [1,2,3,4,5] -> "1–5"; [1,3,4] -> "1, 3, 4". */
function numbersText(n) {
  if (n.length > 2 && n.every((x, i) => i === 0 || x === n[i - 1] + 1)) return `${n[0]}–${n[n.length - 1]}`;
  return n.join(", ");
}
