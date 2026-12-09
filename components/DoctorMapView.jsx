import "leaflet/dist/leaflet.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { DOCTOR_FONT, specialityLabel } from "./doctorRow";
import {
  MAP_CSS,
  MAP_CSS_HREF,
  awayText,
  createDoctorMap,
  directionsUrl,
  distanceKm,
  locateDoctors,
  mapHeight,
  withDistance,
} from "./doctorMap";

/**
 * DoctorMapView — the Doctor page's Map view, as the design draws it
 * (D:\app\doctor-design\main.dc.html, "mapShow"): the doctors as pins with
 * their initials, nearby pins merged into numbered clusters, a my-location
 * button, and a card at the bottom for the selected doctor — name,
 * speciality, how far away, "1/124" with ‹ › arrows, View details and
 * Directions. Built for the phone first.
 *
 * Props
 *   doctors       the list rows (ERP Lead rows, as the Doctor List has them).
 *                 A doctor's place is custom_latitude / custom_longitude; a
 *                 0 or blank there means no location, and that doctor is
 *                 left off the map.
 *   onOpenDoctor  called with the doctor's row (the same object passed in
 *                 `doctors`) when View details, or the name, is tapped.
 *
 * The map (Leaflet 1.9.4, Esri street tiles, as the design) is loaded on the
 * phone only. The phone's location is asked for once when the map opens:
 * with it the doctors are ordered nearest first and each shows its distance;
 * without it they keep the list's order and no distance is shown.
 */
export default function DoctorMapView({ doctors, onOpenDoctor }) {
  const located = useMemo(() => locateDoctors(doctors), [doctors]);
  const show = located.length > 0;
  const { me, ask } = useMyLocation(show);
  const reduced = useReducedMotion();
  const docs = useMemo(() => withDistance(located, me), [located, me]);

  // Which doctor the card shows. Empty means "the first one": the nearest,
  // once the location is known.
  const [selKey, setSelKey] = useState("");
  const i0 = Math.max(0, docs.findIndex((x) => x.key === selKey));
  const cur = docs[i0] ?? null;
  const curKey = cur ? cur.key : "";

  const boxRef = useRef(null);
  const mapElRef = useRef(null);
  const ctlRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(null);
  const [note, setNote] = useState("");

  // Make the map when the box is on screen; Leaflet needs `window`, so it is
  // loaded here and never on the server.
  useEffect(() => {
    if (!show) return undefined;
    let dead = false;
    let ctl = null;
    import("leaflet")
      .then((mod) => {
        if (dead || !mapElRef.current) return;
        const L = mod.default ?? mod;
        ctl = createDoctorMap(L, mapElRef.current, { onPick: (key) => setSelKey(key) });
        ctlRef.current = ctl;
        setReady(true);
      })
      .catch(() => {
        // Leaflet failed to load (offline on a first visit): the card and its
        // buttons still work, the box stays the map's plain grey.
      });
    return () => {
      dead = true;
      if (ctl) ctl.destroy();
      ctlRef.current = null;
      setReady(false);
    };
  }, [show]);

  // Hand every change to the map.
  useEffect(() => {
    if (ready && ctlRef.current) ctlRef.current.update({ docs, me, sel: curKey, reduced });
  }, [ready, docs, me, curKey, reduced]);

  // The box reaches down to just above the tab bar (the design's fitMap).
  // Checked after every render too, since what sits above it can grow.
  const fitHeight = useCallback(() => {
    const h = mapHeight(boxRef.current);
    if (h) setHeight((old) => (old != null && Math.abs(old - h) <= 1 ? old : h));
  }, []);
  useEffect(() => {
    if (!show) return undefined;
    const t = setTimeout(fitHeight, 300);
    window.addEventListener("resize", fitHeight);
    window.addEventListener("orientationchange", fitHeight);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", fitHeight);
      window.removeEventListener("orientationchange", fitHeight);
    };
  }, [show, fitHeight]);
  useEffect(() => {
    if (show) fitHeight();
  });

  const go = (n) => {
    if (!docs.length) return;
    const x = docs[(i0 + n + docs.length) % docs.length];
    if (x) setSelKey(x.key);
  };

  const open = () => {
    if (cur && onOpenDoctor) onOpenDoctor(cur.row);
  };

  const locate = async () => {
    // Keep the card on the doctor it shows now, even if "nearest" changes.
    if (cur && !selKey) setSelKey(cur.key);
    const before = me;
    if (before) ctlRef.current?.locate(before, reduced);
    const fresh = await ask();
    if (fresh && fresh !== before) {
      setNote("");
      ctlRef.current?.locate(fresh, reduced);
    } else if (!fresh && !before) {
      ctlRef.current?.fitAll();
      setNote("Your location is off, so the map shows all your doctors.");
    }
  };

  if (!Array.isArray(doctors) || doctors.length === 0) return null;

  const style = <style href={MAP_CSS_HREF} precedence="default">{MAP_CSS}</style>;

  if (!show) {
    return (
      <div className="dmv-root" style={ROOT}>
        {style}
        <div style={S.empty}>
          <p style={S.emptyTitle}>No doctor on the map</p>
          <p style={S.emptyText}>None of these doctors has a location saved yet.</p>
        </div>
      </div>
    );
  }

  const tone = cur ? cur.info.tone.hex : null;
  const spec = cur ? specialityLabel(cur.info.speciality) : "";
  const away = cur ? awayText(cur.dist) : "";

  return (
    <div className="dmv-root" style={ROOT}>
      {style}
      <div ref={boxRef} className="ad-fade mp-map" style={{ ...S.box, ...(height ? { height } : null) }}>
        <div ref={mapElRef} role="application" aria-label="Map of your doctors" style={S.fill} />

        <div className="mp-zoom" role="group" aria-label="Zoom" style={S.zoom}>
          <button type="button" onClick={() => ctlRef.current?.zoomIn()} aria-label="Zoom in" className="mp-zb" style={S.zoomBtn}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={S.svg}>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <span aria-hidden="true" style={S.zoomRule} />
          <button type="button" onClick={() => ctlRef.current?.zoomOut()} aria-label="Zoom out" className="mp-zb" style={S.zoomBtn}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={S.svg}>
              <path d="M5 12h14" />
            </svg>
          </button>
        </div>

        <button type="button" onClick={locate} aria-label="Show my location" className="ad-press hit" style={S.locate}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3.5" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            <circle cx="12" cy="12" r="7.5" />
          </svg>
        </button>
        <span aria-live="polite" style={S.srOnly}>{note}</span>

        {cur ? (
          <div role="region" aria-label="Selected doctor" className="mp-card" style={S.card}>
            <div style={S.cardTop}>
              <button type="button" onClick={open} aria-label="Open doctor details" style={S.who}>
                <span aria-hidden="true" style={{ ...S.avatar, background: tone.avatar, color: tone.text }}>
                  {cur.initials}
                </span>
                <span style={S.whoText}>
                  <span style={S.name}>{cur.name}</span>
                  <span style={S.meta}>
                    {spec ? <span style={{ ...S.spec, background: tone.chip, color: tone.text }}>{spec}</span> : null}
                    {away ? (
                      <span style={S.away}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11Z" />
                          <circle cx="12" cy="10" r="2.5" />
                        </svg>
                        {away}
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
              <div style={S.nav}>
                <button type="button" onClick={() => go(-1)} aria-label="Previous doctor" className="ad-ghost sp-chip mp-nv" style={S.navBtn}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
                <span aria-live="polite" style={S.pos}>{`${i0 + 1}/${docs.length}`}</span>
                <button type="button" onClick={() => go(1)} aria-label="Next doctor" className="ad-ghost sp-chip mp-nv" style={S.navBtn}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>
            <div style={S.actions}>
              <button type="button" onClick={open} className="ad-press" style={S.details}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" />
                </svg>
                View details
              </button>
              <a href={directionsUrl(cur.lat, cur.lng)} target="_blank" rel="noopener noreferrer" className="ad-press ad-primary" style={S.directions}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 11l18-8-8 18-2-8-8-2Z" />
                </svg>
                Directions
              </a>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- hooks */

/**
 * The phone's location as [lat, lng], asked for once when `on` turns true.
 * ask() asks again and resolves with the location (null when the phone says
 * no). A new fix within 200 m of the old one keeps the old one, so the order
 * of the doctors does not shuffle over GPS jitter.
 */
function useMyLocation(on) {
  const [me, setMe] = useState(null);
  const meRef = useRef(null);
  const ask = useCallback(
    () =>
      new Promise((resolve) => {
        const geo = typeof navigator !== "undefined" ? navigator.geolocation : null;
        if (!geo) {
          resolve(null);
          return;
        }
        geo.getCurrentPosition(
          (p) => {
            const ll = [p.coords.latitude, p.coords.longitude];
            const old = meRef.current;
            if (!old || distanceKm(old, ll) > 0.2) {
              meRef.current = ll;
              setMe(ll);
            }
            resolve(meRef.current);
          },
          () => resolve(null),
          { enableHighAccuracy: false, timeout: 15000, maximumAge: 120000 },
        );
      }),
    [],
  );
  useEffect(() => {
    if (on) ask();
  }, [on, ask]);
  return { me, ask };
}

/** True when the phone asks for less motion. */
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    if (!m) return undefined;
    const read = () => setReduced(m.matches);
    read();
    m.addEventListener?.("change", read);
    return () => m.removeEventListener?.("change", read);
  }, []);
  return reduced;
}

/* ---------------------------------------------------------------- styles */

// The design's inline styles, value for value (main.dc.html, mapShow block).
// The page text colour the design's card inherits.
const ROOT = { ...DOCTOR_FONT, color: "#1d293d" };

const S = {
  box: {
    position: "relative",
    zIndex: 0,
    isolation: "isolate",
    height: "max(300px, calc(100dvh - 362px - env(safe-area-inset-bottom)))",
    borderRadius: 16,
    overflow: "hidden",
    background: "#e8ecf2",
    border: "1px solid #e3e6ee",
    boxShadow: "0 1px 3px rgba(16,24,40,.08)",
  },
  fill: { position: "absolute", inset: 0 },
  svg: { flex: "none", display: "block" },
  zoom: {
    display: "none",
    position: "absolute",
    top: 58,
    right: 10,
    zIndex: 500,
    flexDirection: "column",
    borderRadius: 12,
    background: "#fff",
    boxShadow: "0 4px 12px -4px rgba(30,42,90,.4)",
    overflow: "hidden",
  },
  zoomBtn: {
    width: 40,
    height: 38,
    display: "grid",
    placeItems: "center",
    padding: 0,
    border: 0,
    background: "transparent",
    color: "#1e2a5a",
    cursor: "pointer",
  },
  zoomRule: { height: 1, margin: "0 9px", background: "#eceef5" },
  locate: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 500,
    width: 40,
    height: 40,
    display: "grid",
    placeItems: "center",
    padding: 0,
    border: 0,
    borderRadius: 12,
    background: "#fff",
    color: "#155dfc",
    cursor: "pointer",
    boxShadow: "0 4px 12px -4px rgba(30,42,90,.4)",
  },
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    border: 0,
  },
  card: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 10,
    zIndex: 500,
    boxSizing: "border-box",
    padding: "10px 12px 12px",
    borderRadius: 16,
    background: "#fff",
    boxShadow: "0 16px 32px -12px rgba(30,42,90,.5)",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  cardTop: { display: "flex", alignItems: "center", gap: 10 },
  who: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: 0,
    border: 0,
    background: "none",
    font: "inherit",
    textAlign: "left",
    color: "inherit",
    cursor: "pointer",
  },
  avatar: {
    flex: "none",
    width: 40,
    height: 40,
    borderRadius: "50%",
    display: "grid",
    placeItems: "center",
    fontSize: 15,
    fontWeight: 700,
  },
  whoText: { minWidth: 0, display: "flex", flexDirection: "column", gap: 4 },
  name: {
    fontSize: 14.5,
    fontWeight: 700,
    lineHeight: 1.25,
    color: "#1e2a5a",
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
    overflowWrap: "anywhere",
  },
  meta: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
    fontSize: 12.5,
    color: "#4a5565",
    whiteSpace: "nowrap",
  },
  spec: { flex: "none", padding: "2px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 600 },
  away: {
    display: "inline-flex",
    alignItems: "center",
    gap: 3,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  nav: { flex: "none", alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 0, marginRight: -4 },
  navBtn: {
    width: 32,
    height: 32,
    display: "grid",
    placeItems: "center",
    padding: 0,
    border: 0,
    borderRadius: 8,
    background: "transparent",
    color: "#1e2a5a",
    cursor: "pointer",
  },
  pos: {
    minWidth: 34,
    textAlign: "center",
    fontSize: 12,
    fontWeight: 600,
    color: "#6a7282",
    fontVariantNumeric: "tabular-nums",
  },
  actions: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 },
  details: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 44,
    borderRadius: 10,
    border: "1px solid #e5e7eb",
    background: "#fff",
    color: "#1e2a5a",
    font: "inherit",
    fontSize: 13.5,
    fontWeight: 600,
    cursor: "pointer",
  },
  directions: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 44,
    borderRadius: 10,
    border: 0,
    background: "#432dd7",
    color: "#fff",
    fontSize: 13.5,
    fontWeight: 600,
    textDecoration: "none",
    boxShadow: "0 8px 18px -10px rgba(67,45,215,.8)",
  },
  empty: {
    margin: "40px auto",
    maxWidth: 360,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 14,
    textAlign: "center",
  },
  emptyTitle: { margin: 0, fontSize: 15, fontWeight: 600, color: "#1e2a5a" },
  emptyText: { margin: "-8px 0 0", fontSize: 13.5, lineHeight: 1.5, color: "#6a7282", textWrap: "pretty" },
};
