import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Search, Store, X } from "lucide-react";
import { locateMe } from "./doctorLocations";
import { googlePickerOn, pickerGoogleMap } from "./googleMaps";
import { ATTACHED_ID, PHARMACY_RADIUS_M, isAttachedPharmacy, metresBetween, metresText, nearbyPharmacies, pharmacyById, readPharmacy, searchPharmacies } from "./doctorPharmacies";

/**
 * PharmacyPicker — "Pharmacies nearby": a small street map centred on a
 * clinic or hospital with a dashed 500 m ring, the pharmacies Google finds
 * inside it as numbered pins, and the same pharmacies as a list to tick.
 * A pin and its row share the number; tapping either ticks it.
 * "Search a pharmacy" finds one by name when it is not listed.
 *
 * Used by the clinic drawer (doctor popup, Add / Edit) and by the Add doctor
 * wizard's Locations step: the same screen in both places.
 *
 * Props
 *   center    [lat, lng] of the clinic, or null (not pinned: no search)
 *   name      the clinic's name (the centre pin's label)
 *   picked    the ticked pharmacies (objects from doctorPharmacies)
 *   onChange  (nextPicked) => void
 *   linked    place ids already linked to the doctor (shown "Linked")
 *   mapH      the map's height: px, or any CSS length (default 260)
 *
 * The map is Google's (googleMaps.js pickerGoogleMap: one map per page
 * visit, lent to every picker), so the BE checks each pharmacy on the real
 * Google map before saving. Without Google's map (no key or map id, or
 * Google failed) the list still works and the map box says so.
 */

const CSS = `
.pkp-pin{width:22px;height:22px;transform:translateY(50%);border-radius:50%;background:#fff;border:2px solid #667085;display:grid;place-items:center;font:700 10px/1 system-ui,sans-serif;color:#475467;box-shadow:0 1px 4px rgba(0,0,0,.25);cursor:pointer}
.pkp-pin.on{background:#12805c;border-color:#12805c;color:#fff}
.pkp-ctr{display:flex;flex-direction:column;align-items:center}
.pkp-ctr span{background:#1e2a5a;color:#fff;border-radius:7px;padding:2px 7px;font:700 10px/1.3 system-ui,sans-serif;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis}
.pkp-ctr i{width:12px;height:12px;border-radius:50%;background:#1e2a5a;border:2px solid #fff;margin-top:2px;box-shadow:0 1px 4px rgba(0,0,0,.3)}
.pkp-fill>*{flex:none}
.pkp-ctr.move{cursor:grab}
.pkp-loc{position:absolute;right:10px;bottom:22px;z-index:500;width:44px;height:44px;display:grid;place-items:center;padding:0;border:0;border-radius:50%;background:#fff;color:#1a73e8;box-shadow:0 2px 6px rgba(16,24,40,.28);cursor:pointer;-webkit-tap-highlight-color:transparent}
.pkp-loc:active{background:#f2f4f7}
.pkp-spin{width:18px;height:18px;border-radius:50%;border:2px solid #c7d7fb;border-top-color:#1a73e8;animation:pkpspin .8s linear infinite}
@keyframes pkpspin{to{transform:rotate(360deg)}}
.pkp-ctr.move i{width:20px;height:20px;background:#d92d20;border-width:3px;box-shadow:0 0 0 6px rgba(217,45,32,.18),0 1px 4px rgba(0,0,0,.35)}
.pkp-row{display:flex;align-items:center;gap:10px;width:100%;padding:9px 2px;border:0;border-top:1px solid #f2f4f7;background:none;text-align:left;cursor:pointer;font:inherit;color:#1e2a5a}
.pkp-row:focus-visible{outline:2px solid #1e2a5a;outline-offset:-2px;border-radius:8px}
.pkp-n{width:22px;height:22px;border-radius:50%;border:1.5px solid #98a2b3;display:grid;place-items:center;font-size:10px;font-weight:700;color:#475467;flex:none}
.pkp-row.on .pkp-n{background:#12805c;border-color:#12805c;color:#fff}
.pkp-ck{margin-left:auto;width:22px;height:22px;border-radius:6px;border:1.5px solid #98a2b3;display:grid;place-items:center;color:#fff;flex:none}
.pkp-row.on .pkp-ck{background:#12805c;border-color:#12805c}
.pkp-tag{font-size:9.5px;font-weight:600;background:#f2f4f7;color:#475467;border-radius:5px;padding:1px 5px;margin-left:6px;vertical-align:1px}
.pkp-in{width:100%;height:40px;border:1px solid #d0d5dd;border-radius:10px;padding:0 12px;font:400 13.5px system-ui,sans-serif;color:#1e2a5a;box-sizing:border-box;outline:none}
.pkp-in:focus{border-color:#1e2a5a}
.pkp-tags{display:flex;gap:6px;overflow-x:auto;padding:0 2px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.pkp-tags::-webkit-scrollbar{display:none}
.pkp-chip{flex:none;display:inline-flex;align-items:center;gap:5px;max-width:200px;height:30px;padding:0 4px 0 6px;border:1px solid #12805c;background:#f3faf6;border-radius:15px;font-size:12px;font-weight:600;color:#1e2a5a}
.pkp-chip b{width:18px;height:18px;border-radius:50%;background:#12805c;color:#fff;display:grid;place-items:center;font-size:9.5px;flex:none}
.pkp-chipnm{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pkp-chip button{width:24px;height:24px;border:0;background:none;color:#475467;display:grid;place-items:center;cursor:pointer;flex:none;border-radius:50%}
.pkp-cards{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x proximity;padding:2px 2px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.pkp-cards::-webkit-scrollbar{display:none}
.pkp-card{position:relative;flex:none;width:150px;box-sizing:border-box;scroll-snap-align:start;display:flex;flex-direction:column;gap:2px;padding:7px 9px 8px;border:1px solid #e4e7ec;border-radius:10px;background:#fff;text-align:left;cursor:pointer;font:inherit;color:#1e2a5a}
.pkp-top{display:flex;align-items:center;gap:5px;margin-bottom:1px;padding-right:26px}
.pkp-added{display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:2px 2px 8px}
.pkp-added::-webkit-scrollbar{display:none}
.pkp-added .k{flex:none;font-size:10.5px;font-weight:700;letter-spacing:.04em;color:#667085;margin-right:2px}
.pkp-chip{flex:none;display:inline-flex;align-items:center;gap:5px;max-width:190px;font:600 11.5px/1.2 inherit;color:#12805c;background:#dcf3e6;border:0;border-radius:999px;padding:3px 5px 3px 9px;white-space:nowrap;cursor:pointer}
.pkp-chip span{overflow:hidden;text-overflow:ellipsis}
.pkp-chip i{font-style:normal;flex:none;width:15px;height:15px;border-radius:50%;background:#12805c;color:#fff;display:grid;place-items:center}
.pkp-card .pkp-n{width:20px;height:20px}
.pkp-card.on{border-color:#12805c;background:#f3faf6}
.pkp-card.on .pkp-n{background:#12805c;border-color:#12805c;color:#fff}
.pkp-card.on .pkp-ck{background:#12805c;border-color:#12805c}
.pkp-card:focus-visible{outline:2px solid #1e2a5a;outline-offset:1px}

.pkp-btn{position:absolute;top:6px;right:6px;width:22px;height:22px;box-sizing:border-box;display:grid;place-items:center;border:1px solid #d0d5dd;border-radius:7px;color:#1e2a5a;background:#fff}
.pkp-card.on .pkp-btn{background:#fff;border-color:#12805c;color:#12805c}
.pkp-att .pkp-n{border-style:dashed}
.pkp-attname{display:flex;align-items:center;gap:8px;margin:0 2px 8px;padding:8px 10px;border:1px solid #12805c;border-radius:10px;background:#f3faf6}
.pkp-attname input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:14px;color:#1e2a5a}
.pkp-nm{font-size:13px;font-weight:600;line-height:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pkp-ad{font-size:11px;color:#667085;line-height:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

function Tick() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* readOnly: only shows the clinic and the pharmacies around it (the doctor
   card's clinic map, 15 Dec 2026): no search, ticks can't change. */
/* onMove([lat, lng]): the clinic pin can be dragged to move the clinic (the
   user, 2026-12-16); a tap on the map does not move it. Off when not given.
   onLocate(): the "Use my location" icon at the map's bottom right (moves the
   clinic to where the phone is); `locating` spins it.
   heading: draws "PHARMACIES NEARBY · 20 WITHIN 500 M (optional)" on top,
   with the count in it (the user, 2026-12-16).
   fill: the map grows into the space a flex-column parent has left (at least
   260 px) instead of mapH, so the drawer doesn't scroll (the user, 2026-12-16). */
export default function PharmacyPicker({ center, name, picked = [], onChange, linked = null, mapH = 260, readOnly = false, onMove = null, onLocate = null, locating = false, fill = false, heading = false }) {
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const [found, setFound] = useState({ status: center ? "loading" : "nopin", list: [] });
  const [extra, setExtra] = useState([]); // added by name search, outside the nearby list
  const [q, setQ] = useState("");
  const [sr, setSr] = useState({ busy: false, results: null, failed: false });

  const boxRef = useRef(null);
  const mapRef = useRef(null); // { L, map, layer }
  const session = useRef({ token: null });
  const meRef = useRef(undefined);
  const seq = useRef(0);
  const timer = useRef(null);
  const live = useRef(true);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const lat = center ? center[0] : null;
  const lng = center ? center[1] : null;

  // Google's pharmacies around the clinic, again whenever the clinic moves.
  useEffect(() => {
    if (lat == null || lng == null) {
      setFound({ status: "nopin", list: [] });
      return;
    }
    let on = true;
    setFound((f) => ({ ...f, status: "loading" }));
    nearbyPharmacies([lat, lng]).then((r) => {
      if (!on || !live.current) return;
      if (r.failed) setFound({ status: r.failed, list: [] });
      else setFound({ status: "ready", list: r.results });
    });
    return () => {
      on = false;
    };
  }, [lat, lng]);

  const isOn = (ph) => picked.some((p) => p.placeId === ph.placeId);
  // The first card: a pharmacy inside the clinic / hospital itself. Ticked, it
  // asks for its name and takes the clinic's own location (the user, 2026-12-16).
  const attached = readOnly ? null : picked.find((p) => isAttachedPharmacy(p, center)) ?? null;
  const toggleAttached = () => {
    const cur = pickedRef.current;
    if (attached) changeRef.current?.(cur.filter((p) => p !== attached));
    else changeRef.current?.([{ placeId: ATTACHED_ID, attached: true, name: "", ll: center }, ...cur]);
  };
  const nameAttached = (v) => {
    changeRef.current?.(pickedRef.current.map((p) => (p.placeId === ATTACHED_ID ? { ...p, name: v } : p)));
  };
  const toggle = (ph) => {
    if (readOnly) return;
    const cur = pickedRef.current;
    const adding = !cur.some((p) => p.placeId === ph.placeId);
    const next = adding ? [...cur, ph] : cur.filter((p) => p.placeId !== ph.placeId);
    changeRef.current?.(next);
  };
  const cardsRef = useRef(null);

  // Every pharmacy shown: the nearby ones, then ticked ones from an earlier
  // visit or the name search that are not among them.
  // Read only (the clinic's view): only the clinic's own pharmacies, no
  // others around it (the user, 2026-12-16).
  const shown = readOnly ? [] : [...found.list];
  for (const p of [...picked, ...extra]) if (!isAttachedPharmacy(p, center) && !shown.some((s) => s.placeId === p.placeId)) shown.push(p);
  const numberOf = new Map(shown.map((p, i) => [p.placeId, i + 1]));
  // The cards keep one order (by distance, as numbered on the map), so a
  // tick never moves them; the ticked ones show as tags above instead.
  // One order, by distance (as numbered on the map): a tick never moves a
  // card (the user, 2026-12-16: "don't make the pharmacy jump").
  const cardsOrder = shown;

  // The map: Google's, borrowed once the clinic is known, redrawn with every change.
  const [mapState, setMapState] = useState(googlePickerOn() ? "loading" : "off");
  useEffect(() => {
    if (lat == null || lng == null || !boxRef.current || !googlePickerOn()) return;
    let dead = false;
    // Redraw only when the clinic or the list of pharmacies changes; a tick
    // just recolours its pin, so the map doesn't flicker.
    const drawKey = [lat, lng, name, ...shown.map((p) => p.placeId)].join("|");
    // Same clinic and list, and the map still in this box: only recolour.
    if (mapRef.current?.key === drawKey && mapRef.current.div?.parentNode === boxRef.current) {
      for (const [id, el] of mapRef.current.pins) el.className = "pkp-pin" + (picked.some((p) => p.placeId === id) ? " on" : "");
      return;
    }
    pickerGoogleMap(boxRef.current).then(
      (g) => {
        if (dead || !boxRef.current) return;
        if (g.div.parentNode !== boxRef.current) boxRef.current.appendChild(g.div);
        setMapState("ready");
        const pins = new Map();
        const old = mapRef.current?.drawn ?? [];
        old.forEach((o) => {
          try {
            if (o.setMap) o.setMap(null);
            else o.map = null;
          } catch {
            /* gone */
          }
        });
        const drawn = [];
        const { Circle, AdvancedMarkerElement } = g.lib;
        const ring = new Circle({ map: g.map, center: { lat, lng }, radius: PHARMACY_RADIUS_M, strokeColor: "#1e2a5a", strokeOpacity: 0.6, strokeWeight: 2, fillColor: "#1e2a5a", fillOpacity: 0.06, clickable: false });
        drawn.push(ring);
        if (mapRef.current?.at !== lat + "," + lng) {
          // The whole 500 m circle in view (the user, 2026-12-16), clear of
          // the "500 m" tag on top and the hint / locate icon at the bottom.
          const at = lat + "," + lng;
          const fit = () => g.map.fitBounds(ring.getBounds(), { top: 26, bottom: 30, left: 6, right: 6 });
          fit();
          // The map gets its final size a moment later (it fills the drawer,
          // which opens with a slide): fit again whenever its box changes
          // size, for the first 2 s, unless the rep has moved the map.
          let touched = false;
          const stop = window.google.maps.event.addListenerOnce(g.map, "dragstart", () => {
            touched = true;
          });
          const box = boxRef.current;
          if (box && typeof ResizeObserver !== "undefined") {
            const ro = new ResizeObserver(() => {
              if (!touched && mapRef.current?.at === at) fit();
            });
            ro.observe(box);
            setTimeout(() => {
              ro.disconnect();
              stop.remove();
            }, 2000);
          }
          [250, 700].forEach((ms) =>
            setTimeout(() => {
              if (!touched && mapRef.current?.at === at) fit();
            }, ms),
          );
        }
        const ctr = document.createElement("div");
        ctr.className = "pkp-ctr";
        ctr.innerHTML = `<span>${esc(name || "Clinic")}</span><i></i>`;
        const canMove = !readOnly && !!moveRef.current;
        if (canMove) ctr.classList.add("move");
        const clinicPin = new AdvancedMarkerElement({ map: g.map, position: { lat, lng }, content: ctr, zIndex: 1000, gmpDraggable: canMove, title: canMove ? "Drag to move the clinic" : undefined });
        drawn.push(clinicPin);
        if (canMove) {
          clinicPin.addListener("dragend", () => {
            const p = clinicPin.position;
            const la = typeof p?.lat === "function" ? p.lat() : p?.lat;
            const ln = typeof p?.lng === "function" ? p.lng() : p?.lng;
            if (Number.isFinite(la) && Number.isFinite(ln)) moveRef.current?.([+la.toFixed(6), +ln.toFixed(6)]);
          });
          // A tap on the map does NOT move the clinic here: taps are for the
          // pharmacies (the user, 2026-12-16). Only dragging the pin moves it.
        }
        shown.forEach((ph) => {
          if (!ph.ll) return;
          const el = document.createElement("div");
          el.className = "pkp-pin" + (pickedRef.current.some((p) => p.placeId === ph.placeId) ? " on" : "");
          pins.set(ph.placeId, el);
          el.textContent = String(numberOf.get(ph.placeId));
          el.title = ph.name;
          if (Number.isFinite(ph.m) && ph.m > PHARMACY_RADIUS_M) el.style.opacity = "0.5";
          // The marker's own click: on a phone the element never gets one (the
          // map swallows the touch; the user, 2026-12-16).
          const mk = new AdvancedMarkerElement({ map: g.map, position: { lat: ph.ll[0], lng: ph.ll[1] }, content: el, title: ph.name, gmpClickable: !readOnly });
          if (!readOnly) mk.addListener("click", () => toggle(ph));
          drawn.push(mk);
        });
        // A pharmacy added from far away (name search): zoom out to show it too.
        const far = shown.filter((p) => p.ll && metresBetween([lat, lng], p.ll) > PHARMACY_RADIUS_M);
        if (far.length && window.google?.maps?.LatLngBounds) {
          const b = new window.google.maps.LatLngBounds();
          b.extend({ lat, lng });
          far.forEach((p) => b.extend({ lat: p.ll[0], lng: p.ll[1] }));
          g.map.fitBounds(b, 40);
        }
        // A pharmacy Google shows on the map (any distance, outside the ring
        // too) is added by tapping its icon (the user, 2026-12-16).
        mapRef.current?.tap?.remove?.();
        let tap = null;
        if (!readOnly) {
          g.map.setClickableIcons?.(true);
          tap = g.map.addListener("click", (e) => {
            if (!e?.placeId) return;
            e.stop?.(); // no Google info window
            pickPoi(e.placeId);
          });
        }
        mapRef.current = { drawn, at: lat + "," + lng, key: drawKey, pins, div: g.div, tap };
      },
      () => !dead && setMapState("off"),
    );
    return () => {
      dead = true;
    };
  });

  useEffect(
    () => () => {
      (mapRef.current?.drawn ?? []).forEach((o) => {
        try {
          if (o.setMap) o.setMap(null);
          else o.map = null;
        } catch {
          /* gone */
        }
      });
      mapRef.current?.tap?.remove?.();
      if (mapRef.current?.tap) pickerGoogleMap().then((g) => g.map.setClickableIcons?.(false), () => {});
      mapRef.current = null;
    },
    [],
  );

  const runSearch = (value) => {
    setQ(value);
    clearTimeout(timer.current);
    const s = value.trim();
    const mine = ++seq.current;
    if (s.length < 3) {
      setSr({ busy: false, results: null, failed: false });
      return;
    }
    setSr((x) => ({ ...x, busy: true }));
    timer.current = setTimeout(async () => {
      // Nearest to the person first (their phone's location), else to the clinic.
      if (meRef.current === undefined) meRef.current = (await locateMe().catch(() => null)) || null;
      const r = await searchPharmacies(s, meRef.current || center, session.current);
      if (!live.current || mine !== seq.current) return;
      setSr({ busy: false, results: r.failed ? null : r.results, failed: !!r.failed });
    }, 350);
  };

  const pickPoi = async (id) => {
    const ph = await pharmacyById(id, center);
    if (!live.current || !ph) return;
    if (pickedRef.current.some((p) => p.placeId === ph.placeId)) return;
    setExtra((x) => (x.some((p) => p.placeId === ph.placeId) ? x : [...x, ph]));
    changeRef.current?.([...pickedRef.current, ph]);
  };
  const pickSearched = async (r) => {
    setSr({ busy: true, results: null, failed: false });
    const ph = await readPharmacy(r, center, session.current);
    if (!live.current) return;
    setQ("");
    setSr({ busy: false, results: null, failed: !ph });
    if (!ph) return;

    if (!shown.some((s) => s.placeId === ph.placeId)) setExtra((x) => [...x, ph]);
    if (!pickedRef.current.some((p) => p.placeId === ph.placeId)) changeRef.current?.([...pickedRef.current, ph]);
  };

  const within = found.list.filter((p) => !Number.isFinite(p.m) || p.m <= PHARMACY_RADIUS_M).length;
  const note =
    found.status === "nopin"
      ? "Pin the clinic address to see pharmacies nearby."
      : found.status === "off"
        ? "Pharmacy search needs Google Maps, which isn't available right now. You can save without pharmacies."
        : found.status === "error"
          ? "Couldn't load pharmacies. Try again in a moment, or save without them."
          : "";

  // No pin yet: one plain line, no empty map box.
  if (!center) return <div style={{ fontSize: 12.5, color: "#667085", padding: "2px 2px 4px" }}>Tap the map above on the clinic to see pharmacies nearby.</div>;

  return (
    <div className={fill ? "pkp-fill" : undefined} style={fill ? { flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column" } : undefined}>
      <style>{CSS}</style>
      {heading ? (
        <div style={{ margin: "14px 0 6px", fontSize: 10.5, fontWeight: 700, color: "#667085", letterSpacing: ".04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          PHARMACIES NEARBY · {found.status === "loading" ? "FINDING…" : found.status === "ready" ? `${within} WITHIN ${PHARMACY_RADIUS_M} M` : `${PHARMACY_RADIUS_M} M`}{" "}
          <span style={{ fontWeight: 600, letterSpacing: 0, color: "#98a2b3" }}>(optional)</span>
        </div>
      ) : null}
      {/* One search box, above the map: typing searches Google for a pharmacy by
          name anywhere (nearest to you first); the matches take the cards' place. */}
      {!readOnly && (
        <div style={{ position: "relative", marginBottom: 8 }}>
          <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 11, top: 12, color: "#667085" }} />
          <input
            className="pkp-in"
            style={{ paddingLeft: 34, paddingRight: q ? 36 : 12, ...(found.status === "off" ? { background: "#f2f4f7", color: "#98a2b3" } : null) }}
            value={q}
            disabled={found.status === "off"}
            onChange={(e) => runSearch(e.target.value)}
            placeholder={found.status === "off" ? "Pharmacy search is off (Google Maps unavailable)" : "Search a pharmacy by name"}
            aria-label="Search a pharmacy by name"
          />
          {q ? (
            <button type="button" aria-label="Clear the search" onClick={() => runSearch("")} style={{ position: "absolute", right: 3, top: 3, width: 34, height: 34, border: 0, background: "none", color: "#98a2b3", cursor: "pointer", display: "grid", placeItems: "center" }}>
              <X size={16} />
            </button>
          ) : null}
        </div>
      )}
      {center ? (
        <div data-base-ui-swipe-ignore="" style={{ position: "relative", ...(fill ? { flex: "1 1 0", minHeight: 260 } : { height: mapH }), borderRadius: 12, overflow: "hidden", background: "#eef0ec" }}>
          <div ref={boxRef} style={{ position: "absolute", inset: 0 }} aria-label={`Google map of pharmacies within ${PHARMACY_RADIUS_M} m of ${name || "the clinic"}`} role="img" />
          {mapState !== "ready" ? (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 16, fontSize: 12, fontWeight: 600, color: "#98a2b3" }}>
              {mapState === "off" ? "Google map isn't available right now. Check the pharmacies in the list." : "Loading Google map…"}
            </div>
          ) : null}
          <span style={{ position: "absolute", left: "50%", top: 6, transform: "translateX(-50%)", zIndex: 500, background: "#fff", border: "1px solid #e4e7ec", borderRadius: 8, padding: "1px 7px", fontSize: 10, fontWeight: 600, color: "#475467" }}>
            {PHARMACY_RADIUS_M} m
          </span>
          {onMove && !readOnly && mapState === "ready" ? (
            <span style={{ position: "absolute", left: 8, right: onLocate ? 62 : 8, bottom: 22, zIndex: 500, background: "rgba(255,255,255,.95)", border: "1px solid #e4e7ec", borderRadius: 8, padding: "2px 8px", fontSize: 11, fontWeight: 600, color: "#475467", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", pointerEvents: "none", width: "fit-content", maxWidth: "calc(100% - 70px)" }}>
              Drag the red pin to move the clinic
            </span>
          ) : null}
          {onLocate && !readOnly && mapState === "ready" ? (
            <button type="button" onClick={onLocate} disabled={locating} aria-label="Use my location" title="Use my location" className="pkp-loc">
              {locating ? (
                <span aria-hidden="true" className="pkp-spin" />
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 12h3M19 12h3M12 2v3M12 19v3" />
                  <circle cx="12" cy="12" r="7" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          ) : null}
        </div>
      ) : (
        <div style={{ height: 110, borderRadius: 12, background: "#f2f4f7", display: "grid", placeItems: "center", textAlign: "center", padding: 16, fontSize: 12.5, fontWeight: 600, color: "#98a2b3" }}>
          Pin the clinic address to see pharmacies nearby
        </div>
      )}

      {/* "20 WITHIN 500 M" and "5 ADDED" + the added chips on one line (the
          user, 2026-12-16); the chips slide sideways. The row is there from
          the start, so the first tick doesn't push the cards and map about. */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 28, padding: "8px 2px 6px" }}>
{!heading || readOnly || q.trim().length >= 3 ? (
                  <span style={{ flex: "none", fontSize: 10.5, fontWeight: 700, color: "#667085", letterSpacing: ".04em", whiteSpace: "nowrap" }}>
            {q.trim().length >= 3 ? (sr.busy ? "SEARCHING…" : `${(sr.results ?? []).length} MATCH${(sr.results ?? []).length === 1 ? "" : "ES"}`) : found.status === "loading" ? "FINDING PHARMACIES…" : readOnly ? `${picked.length} ${picked.length === 1 ? "PHARMACY" : "PHARMACIES"}` : found.status === "ready" ? `${within} WITHIN ${PHARMACY_RADIUS_M} M` : "PHARMACIES"}
          </span>
        ) : null}
        {!readOnly ? (
          <div className="pkp-added" role="group" aria-label="Pharmacies added" style={{ flex: 1, minWidth: 0, padding: "1px 2px" }}>
            <span className="k" style={{ color: picked.length ? "#12805c" : "#98a2b3" }}>{heading && q.trim().length < 3 ? "" : "· "}{picked.length} ADDED</span>
            {!picked.length ? <span style={{ fontSize: 11, color: "#98a2b3", whiteSpace: "nowrap" }}>Tap + on a pharmacy to add it</span> : null}
            {picked.map((p) => (
              <button key={p.placeId} type="button" className="pkp-chip" title={`Remove ${p.name || "Attached pharmacy"}`} onClick={() => (p === attached ? toggleAttached() : toggle(p))}>
                <span>{p.name || "Attached pharmacy"}</span>
                <i aria-hidden="true">
                  <X size={10} strokeWidth={3} />
                </i>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {note ? <div style={{ background: "#f5f7fb", borderRadius: 10, padding: "9px 11px", fontSize: 12, color: "#475467", marginBottom: 6 }}>{note}</div> : null}
      {!readOnly && found.status === "ready" && !found.list.length ? (
        <div style={{ fontSize: 12.5, color: "#667085", padding: "2px 2px 8px" }}>Google lists no pharmacy within {PHARMACY_RADIUS_M} m. Search one by name above.</div>
      ) : null}

      {q.trim().length >= 3 ? (
        <>
          {sr.failed ? <div style={{ fontSize: 12, color: "#b42318", padding: "4px 2px" }}>Couldn&apos;t search. Try again.</div> : null}
          {sr.results && !sr.results.length ? <div style={{ fontSize: 12, color: "#667085", padding: "4px 2px" }}>No pharmacy found by that name.</div> : null}
          <div role="group" aria-label="Pharmacies found" className="pkp-cards">
            {(sr.results ?? []).map((r) => (
              <button key={r.placeId} type="button" className="pkp-card" onClick={() => pickSearched(r)}>
                <span className="pkp-btn" aria-hidden="true">
                  <Plus size={13} strokeWidth={2.6} />
                </span>
                <span className="pkp-top">
                  <span className="pkp-n" style={{ borderStyle: "dashed" }}><Plus size={11} aria-hidden="true" /></span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: "#667085" }}>{r.dist || ""}</span>
                </span>
                <span className="pkp-nm">{r.name}</span>
                <span className="pkp-ad">{r.addr}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
      <>
      {attached?.placeId === ATTACHED_ID ? (
        <label className="pkp-attname">
          <Store size={16} color="#12805c" aria-hidden="true" style={{ flex: "none" }} />
          <input
            autoFocus
            value={attached.name}
            onChange={(e) => nameAttached(e.target.value)}
            placeholder="Attached pharmacy's name"
            aria-label="Attached pharmacy's name"
            maxLength={140}
          />
        </label>
      ) : null}
      <div ref={cardsRef} role="group" aria-label="Pharmacies" className="pkp-cards">
        {!readOnly && center ? (
          <button type="button" className={"pkp-card pkp-att" + (attached ? " on" : "")} aria-pressed={Boolean(attached)} onClick={toggleAttached}>
            <span className="pkp-btn" aria-hidden="true">
              {attached ? <Minus size={13} strokeWidth={2.6} /> : <Plus size={13} strokeWidth={2.6} />}
            </span>
            <span className="pkp-top">
              <span className="pkp-n"><Store size={11} aria-hidden="true" /></span>
              <span style={{ fontSize: 11, fontWeight: 600, color: "#667085" }}>0 m</span>
            </span>
            <span className="pkp-nm">Attached pharmacy</span>
            <span className="pkp-ad">{attached?.name ? attached.name : `Inside ${name || "this clinic"}`}</span>
          </button>
        ) : null}
        {cardsOrder.map((ph) => {
          const on = isOn(ph);
          const n = numberOf.get(ph.placeId);
          const m = Number.isFinite(ph.m) ? ph.m : metresBetween(center, ph.ll);
          return (
            <button key={ph.placeId} type="button" className={"pkp-card" + (on && !readOnly ? " on" : "")} aria-pressed={readOnly ? undefined : on} disabled={readOnly} onClick={() => toggle(ph)} style={readOnly ? { cursor: "default", opacity: 1 } : undefined}>
              {readOnly ? null : (
                <span className="pkp-btn" aria-hidden="true">
                  {on ? <Minus size={13} strokeWidth={2.6} /> : <Plus size={13} strokeWidth={2.6} />}
                </span>
              )}
              <span className="pkp-top">
                <span className="pkp-n">{n}</span>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#667085" }}>{metresText(m)}</span>
              </span>
              <span className="pkp-nm" title={ph.name}>{ph.name}</span>
              <span className="pkp-ad">{ph.line1 || ph.street || ph.addr}</span>
              {linked?.has?.(ph.placeId) ? (
                <span className="pkp-tag" style={{ marginLeft: 0, marginTop: 3, alignSelf: "flex-start", background: "#dcf3e6", color: "#12805c" }}>Linked</span>
              ) : Number.isFinite(m) && m > PHARMACY_RADIUS_M ? (
                <span className="pkp-tag" style={{ marginLeft: 0, marginTop: 3, alignSelf: "flex-start" }}>Outside {PHARMACY_RADIUS_M} m</span>
              ) : null}
            </button>
          );
        })}
      </div>
      </>
      )}
    </div>
  );
}
