import "leaflet/dist/leaflet.css";
import React, { memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { DOCTOR_FONT, specialityLabel, titleCase } from "./doctorRow";
import {
  MAP_CSS,
  MAP_CSS_HREF,
  awayText,
  createDoctorMap,
  directionsUrl,
  distText,
  distanceKm,
  locateDoctors,
  mapHeight,
  searchPoints,
  sortAz,
  withDistance,
} from "./doctorMap";
import { googleMapOn, onGoogleDown } from "./googleMaps";
import { createPortal } from "react-dom";
import { useSheetHeight } from "./doctorSheetSignal";
import DoctorCardFace, { DirectionsCorner, FaceButton, ICONS } from "./DoctorCardFace";
import DoctorPlanFace from "./DoctorPlanFace";

/**
 * DoctorMapView — the Doctor page's Map view, as the design draws it
 * (D:\app\doctor-design\main.dc.html, "mapShow"): the doctors as pins with
 * their initials, nearby pins merged into numbered clusters, a my-location
 * button, and at the bottom a row of cards, one per doctor, swiped
 * sideways (MapStrip): name, speciality, how far away, "1/124" and
 * Directions; tapping the photo or name opens the doctor. The card in
 * front is the selected doctor. Built for the phone first.
 *
 * Props
 *   doctors       the list rows (ERP Lead rows, as the Doctor List has them).
 *                 A doctor's place is custom_latitude / custom_longitude; a
 *                 0 or blank there means no location, and that doctor is
 *                 left off the map.
 *   onOpenDoctor  called with the doctor's row (the same object passed in
 *                 `doctors`) when the doctor's photo or name is tapped.
 *   wide          the Doctor List is 1024px wide or more (DoctorList measures
 *                 itself, so it is the list's width, not the screen's). Then
 *                 the design's side list stands left of the map in place of
 *                 the bottom card: a count, Nearest first / A–Z, a search
 *                 box (it narrows the pins too) and one row per doctor; the
 *                 selected row opens to Plan visit and Directions. A pin
 *                 tapped selects its row, a row tapped selects its pin.
 *   onPlanVisit   called with the doctor's row when Plan visit is tapped
 *                 (DoctorPlanVisit.jsx); no button without it.
 *   planned       Map of doctor key -> "Fri 12" for visits planned this
 *                 visit, shown as a "Planned" pill.
 *
 * The map is Google's when the Google key and map id are set
 * (doctorMapGoogle.js: the page's one Google map, the same pins and
 * clusters); otherwise, or when Google fails on this visit, Leaflet 1.9.4
 * with Esri street tiles, as the design (doctorMap.js). On the phone the
 * Google map stops just above the bottom card, so Google's logo stays in
 * view; the Leaflet map runs under it, as before. Either map is loaded in
 * the browser only. The phone's location is asked for once when the map
 * opens: with it the doctors are ordered nearest first and each shows its distance;
 * without it they keep the list's order (A to Z in the side list) and no
 * distance is shown.
 */
export default function DoctorMapView({
  doctors,
  onOpenDoctor,
  onPlanVisit,
  planned,
  wide = false,
  // Select mode (DoctorList's useSelection): a long press turns it on with
  // that doctor ticked; while on, tapping a card, a row or a pin ticks it.
  selecting = false,
  picked,
  onTick,
  onLongPress,
  onShown,
  // The list's new doctor card (DoctorPlanFace.jsx): metricsOf(key) gives a
  // doctor's ROI, clinics, issues and visits; given, the map's cards use it.
  metricsOf = null,
}) {
  const located = useMemo(() => locateDoctors(doctors), [doctors]);
  const show = located.length > 0;
  const { me, ask } = useMyLocation(show);
  const reduced = useReducedMotion();
  const near = useMemo(() => withDistance(located, me), [located, me]);

  // The side list's search (the pins follow it) and order. Nearest first
  // needs the phone's location; without it the list is A to Z.
  const [query, setQuery] = useState("");
  const typed = useDeferredValue(query);
  const [order, setOrder] = useState("near");
  const nearOk = Boolean(me);
  const sortNow = order === "near" && nearOk ? "near" : "az";
  // The doctors on the map, nearest first once the location is known.
  const docs = useMemo(() => (wide ? searchPoints(near, typed) : near), [wide, near, typed]);
  // The same doctors in the order the card or the side list goes through them.
  const rows = useMemo(() => (wide && sortNow === "az" ? sortAz(docs) : docs), [wide, sortNow, docs]);

  // Which doctor the card (or the side list) shows. Empty means "the first
  // one": the nearest, once the location is known.
  const [selKey, setSelKey] = useState("");
  const i0 = Math.max(0, rows.findIndex((x) => x.key === selKey));
  const cur = rows[i0] ?? null;
  const curKey = cur ? cur.key : "";

  // A pin tapped: its card comes to the front and, in Select mode, it is ticked.
  const pinPick = useRef(null);
  pinPick.current = (key) => {
    setSelKey(key);
    if (selecting && onTick) {
      const x = rows.find((r) => r.key === key);
      if (x) onTick(x.key, x.row);
    }
  };
  const tick = useCallback((x) => onTick?.(x.key, x.row), [onTick]);
  const press = useCallback((x) => onLongPress?.(x.key, x.row), [onLongPress]);
  // The doctors on the map, for the Select bar's "Select all".
  // Only when the doctors themselves change: the list may hand the map a new
  // array on every render, and answering each one would render forever.
  const shownSig = useRef("");
  useEffect(() => {
    if (!onShown) return;
    const sig = rows.map((x) => x.key).join("|");
    if (sig === shownSig.current) return;
    shownSig.current = sig;
    onShown(rows.map((x) => ({ key: x.key, row: x.row })));
  }, [rows, onShown]);
  // The ticked doctors' keys, for the pins.
  const tickKeys = useMemo(() => (selecting && picked ? new Set(picked.keys()) : null), [selecting, picked]);
  // A bottom sheet (Plan visit, the Inactivate confirm) is open on a phone:
  // the doctor card rises above it (LiftedCard) and the row under it hides.
  const sheetH = useSheetHeight();
  const lifted = sheetH > 0 && !wide;

  const boxRef = useRef(null);
  const mapElRef = useRef(null);
  const ctlRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(null);
  const [note, setNote] = useState("");
  // Which map draws: Google's when it is set up and has not failed on this
  // visit, else Leaflet. Google failing later (its key refused, a quota used
  // up) switches this view to Leaflet at once.
  const [engine, setEngine] = useState(() => (googleMapOn() ? "google" : "leaflet"));

  // Make the map when the box is on screen. Both maps need `window`, so they
  // are loaded here and never on the server.
  useEffect(() => {
    if (!show) return undefined;
    let dead = false;
    let ctl = null;
    let off = null;
    const host = mapElRef.current;
    const onPick = (key) => pinPick.current?.(key);
    const toLeaflet = () => {
      if (!dead) setEngine("leaflet");
    };
    if (engine === "google") {
      off = onGoogleDown(toLeaflet);
      import("./doctorMapGoogle")
        .then(({ loadGoogleDoctorMap }) => loadGoogleDoctorMap(host, { onPick, alive: () => !dead }))
        .then((c) => {
          if (dead || !c) {
            if (c) c.destroy();
            return;
          }
          ctl = c;
          ctlRef.current = c;
          setReady(true);
        })
        // Google did not load (googleMaps.js has said why in the console).
        .catch(toLeaflet);
    } else {
      import("leaflet")
        .then((mod) => {
          if (dead || !host) return;
          const L = mod.default ?? mod;
          ctl = createDoctorMap(L, host, { onPick });
          ctlRef.current = ctl;
          setReady(true);
        })
        .catch(() => {
          // Leaflet failed to load (offline on a first visit): the card and its
          // buttons still work, the box stays the map's plain grey.
        });
    }
    return () => {
      dead = true;
      if (off) off();
      // A map that fails to close (Google refusing its key) must not take the
      // page down with it; the next map is made either way.
      try {
        if (ctl) ctl.destroy();
      } catch (e) {
        console.warn("[DoctorMap] closing the map failed:", e?.message ?? e);
      }
      ctlRef.current = null;
      setReady(false);
    };
  }, [show, engine]);

  // Google's map ends where the phone's card begins (its logo must show).
  const cardRef = useRef(null);
  const [cardH, setCardH] = useState(0);
  const cardShown = show && !wide && rows.length > 0;
  useEffect(() => {
    const el = cardRef.current;
    if (engine !== "google" || !cardShown || !el || typeof ResizeObserver !== "function") return undefined;
    const ro = new ResizeObserver(() => setCardH(el.offsetHeight));
    ro.observe(el);
    setCardH(el.offsetHeight);
    return () => ro.disconnect();
  }, [engine, cardShown]);
  const mapFill = engine === "google" && cardShown && cardH ? { ...S.fill, bottom: cardH + CARD_GAP } : S.fill;

  // Hand every change to the map.
  useEffect(() => {
    if (ready && ctlRef.current) ctlRef.current.update({ docs, me, sel: curKey, reduced, card: !wide, tick: tickKeys });
  }, [ready, docs, me, curKey, reduced, wide, tickKeys]);

  // The box reaches down to just above the tab bar (the design's fitMap).
  // Checked after every render too, since what sits above it can grow.
  // Side list and map together are never under WIDE_MIN_HEIGHT.
  const fitHeight = useCallback(() => {
    const h = mapHeight(boxRef.current, wide ? WIDE_MIN_HEIGHT : 300);
    if (h) setHeight((old) => (old != null && Math.abs(old - h) <= 1 ? old : h));
  }, [wide]);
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

  // The side list's rows: open a doctor, lift a pin under the mouse.
  // The doctor, and the doctors in the map's order (its card swipes through them).
  const openRow = useCallback((row) => {
    if (onOpenDoctor) onOpenDoctor(row, rows.map((x) => x.row));
  }, [onOpenDoctor, rows]);
  const hoverPin = useCallback((key, on) => ctlRef.current?.hover(key, on), []);
  const toggleOrder = () => {
    if (!nearOk) return;
    // The doctor shown stays the one shown, whichever row it moves to.
    if (cur && !selKey) setSelKey(cur.key);
    setOrder(sortNow === "near" ? "az" : "near");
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

  return (
    <div className="dmv-root" style={ROOT}>
      {style}
      {/* On a phone a plain box; when wide, side list | map. The map keeps its
          place in both, so Leaflet is not rebuilt when the width changes. */}
      <div ref={boxRef} className={wide ? "mp-split" : undefined} style={wide ? { ...S.split, ...(height ? { height } : null) } : undefined}>
      {wide ? (
        <MapSide
          rows={rows}
          all={near.length}
          searching={typed.trim() !== ""}
          query={query}
          onQuery={setQuery}
          sortNow={sortNow}
          nearOk={nearOk}
          onToggleOrder={toggleOrder}
          curKey={curKey}
          onPick={setSelKey}
          onHover={hoverPin}
          onOpen={openRow}
          onPlan={onPlanVisit}
          planned={planned}
          reduced={reduced}
          selecting={selecting}
          picked={tickKeys}
          onTick={tick}
          onPress={onLongPress ? press : null}
          metricsOf={metricsOf}
        />
      ) : null}
      <div className="ad-fade mp-map" style={{ ...S.box, ...(wide ? S.boxWide : height ? { height } : null) }}>
        <div ref={mapElRef} role="application" aria-label="Map of your doctors" style={mapFill} />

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

        {cur && lifted ? (
          <LiftedCard
            x={cur}
            pos={`${i0 + 1}/${rows.length}`}
            bottom={sheetH}
            plannedOn={planned?.get(cur.key) || ""}
            selecting={selecting}
            ticked={Boolean(tickKeys?.has(cur.key))}
            metricsOf={metricsOf}
          />
        ) : null}
        {cur && !wide ? (
          <MapStrip
            hidden={lifted}
            ref={cardRef}
            rows={rows}
            curKey={curKey}
            onPick={setSelKey}
            onOpen={openRow}
            onPlan={onPlanVisit}
            planned={planned}
            reduced={reduced}
            selecting={selecting}
            picked={tickKeys}
            onTick={tick}
            onPress={onLongPress ? press : null}
          metricsOf={metricsOf}
          />
        ) : null}
      </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- phone card row */

const STRIP_PAD = 10; // the row's inset from the map's edges
const STRIP_GAP = 8; // between two cards
const STRIP_PEEK = 28; // how much of the next card shows
const STRIP_MAX = 360; // a card is never wider than this
const STRIP_OVERSCAN = 3;

/**
 * The phone's bottom of the map: one card per doctor in a single row that
 * swipes sideways and snaps card by card. The card that settles in front is
 * the selected doctor (its pin lifts); a pin tapped brings its card to the
 * front. Only the cards near the front are drawn, so 1,000 doctors stay
 * smooth.
 */
const MapStrip = React.forwardRef(function MapStrip({ rows, curKey, onPick, onOpen, onPlan, planned, reduced, selecting, picked, onTick, onPress, hidden, metricsOf = null }, ref) {
  const rowRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [left, setLeft] = useState(0);
  // The key the row itself last settled on, so its own swipe is not
  // answered with a scroll back.
  const settled = useRef("");
  const n = rows.length;
  // The card starts collapsed (name, ROI, one line) for every doctor; ▴ or a
  // swipe up opens it, ▾ or a swipe down closes it.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [curKey]);
  const toggleOpen = useCallback((to) => setOpen((o) => (typeof to === "boolean" ? to : !o)), []);
  // The new doctor card is a full-width rectangle, as in the list (no peek).
  const cardW = width ? (metricsOf ? Math.max(200, width - 2 * STRIP_PAD) : Math.max(200, Math.min(STRIP_MAX, width - 2 * STRIP_PAD - STRIP_PEEK))) : 0;
  const pitch = cardW + STRIP_GAP;
  const sel = Math.max(0, rows.findIndex((x) => x.key === curKey));

  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    const read = () => setWidth(el.clientWidth);
    read();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    if (ro) ro.observe(el);
    return () => {
      if (ro) ro.disconnect();
    };
  }, []);

  // The selected doctor changed from outside (a pin, the list order): bring
  // its card to the front.
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !pitch) return;
    if (settled.current === curKey) return;
    settled.current = curKey;
    const to = sel * pitch;
    if (Math.abs(el.scrollLeft - to) > 2) el.scrollTo({ left: to, behavior: reduced ? "auto" : "smooth" });
  }, [curKey, sel, pitch, reduced]);

  // While it scrolls: which cards to draw. Once it rests: which is in front.
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !pitch) return undefined;
    let frame = 0;
    let rest = 0;
    const settle = () => {
      const i = Math.min(n - 1, Math.max(0, Math.round(el.scrollLeft / pitch)));
      const key = rows[i]?.key;
      if (key && key !== settled.current) {
        settled.current = key;
        onPick(key);
      }
    };
    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          setLeft(el.scrollLeft);
        });
      }
      clearTimeout(rest);
      rest = setTimeout(settle, 120);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(rest);
    };
  }, [pitch, n, rows, onPick]);

  const first = pitch ? Math.max(0, Math.floor(left / pitch) - STRIP_OVERSCAN) : 0;
  const last = pitch ? Math.min(n - 1, Math.ceil((left + width) / pitch) + STRIP_OVERSCAN) : -1;
  const shown = [];
  for (let i = first; i <= last; i += 1) shown.push(i);

  return (
    <div ref={ref} role="region" aria-label="Doctors on the map" aria-hidden={hidden || undefined} className="mp-strip" style={{ ...S.strip, ...(hidden ? S.stripHidden : null) }}>
      <div ref={rowRef} className="mp-strip-row" style={S.stripRow}>
        <div
          style={{
            ...S.stripTrack,
            gap: STRIP_GAP,
            paddingLeft: STRIP_PAD + first * pitch,
            paddingRight: Math.max(0, width - STRIP_PAD - cardW + (n - 1 - last) * pitch),
          }}
        >
          {shown.map((i) => (
            <MapStripCard
              key={rows[i].key}
              x={rows[i]}
              width={cardW}
              on={i === sel}
              pos={`${i + 1}/${n}`}
              onOpen={onOpen}
              onPlan={onPlan}
              plannedOn={planned?.get(rows[i].key) || ""}
              selecting={selecting}
              ticked={Boolean(picked?.has(rows[i].key))}
              onTick={onTick}
              onPress={onPress}
              plan={Boolean(metricsOf)}
              metrics={metricsOf ? metricsOf(rows[i].key) : undefined}
              expanded={open}
              onToggle={toggleOpen}
            />
          ))}
        </div>
      </div>
    </div>
  );
});

const MapStripCard = memo(function MapStripCard({ x, width, on, pos, onOpen, onPlan, plannedOn, selecting, ticked, onTick, onPress, plan = false, metrics, expanded = true, onToggle = null }) {
  const away = awayText(x.dist);
  // A swipe up opens the card, a swipe down closes it (sideways still moves on).
  const swipe = useRef(null);
  const vSwipe = onToggle
    ? {
        onTouchStart: (e) => {
          const t = e.touches[0];
          swipe.current = { x: t.clientX, y: t.clientY };
        },
        onTouchEnd: (e) => {
          const s = swipe.current;
          swipe.current = null;
          const t = e.changedTouches[0];
          if (!s || !t) return;
          const dx = t.clientX - s.x;
          const dy = t.clientY - s.y;
          if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx) * 1.5) onToggle(dy < 0);
        },
      }
    : null;
  const chev = onToggle ? (
    <button
      type="button"
      data-noswipe=""
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-expanded={expanded}
      aria-label={expanded ? "Show less" : "Show more"}
      style={S.cardChev}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: expanded ? "rotate(180deg)" : "none", transition: "transform .2s" }}>
        <path d="m6 15 6-6 6 6" />
      </svg>
    </button>
  ) : null;
  const lp = useLongPress(onPress && !selecting ? () => onPress(x) : null);
  // In Select mode the card ticks the doctor; otherwise the photo or name opens it.
  const open = () => {
    if (lp.used()) return;
    if (selecting) onTick(x);
    else onOpen(x.row);
  };
  return (
    <div
      role="group"
      aria-label={`${x.name}, ${pos}`}
      aria-current={on ? "true" : undefined}
      className="mp-scard"
      {...lp.handlers}
      onClick={selecting ? open : plan ? (e) => { if (e.target.closest?.("[data-open]")) open(); } : undefined}
      style={{ ...S.card, ...S.stripCard, ...S.noCallout, ...S.faceCard, ...(plan ? S.planCard : null), width, ...(on ? S.stripCardOn : null), ...(selecting && ticked ? S.cardTicked : null), cursor: selecting ? "pointer" : undefined }}
    >
      {plan ? (
        <div {...vSwipe}>
        <DoctorPlanFace
          info={x.info}
          metrics={metrics}
          compact={!expanded}
          corner={chev}
          ticked={selecting ? ticked : undefined}
          foot={
            <span style={S.planFoot}>
              {away ? <span>{away}</span> : null}
              <span style={{ color: "#99a1af" }}>{pos}</span>
              {plannedOn ? <span style={S.planned}>Planned {plannedOn}</span> : null}
            </span>
          }
        />
        </div>
      ) : (
      <DoctorCardFace
        info={x.info}
        onOpen={selecting ? undefined : open}
        stacked
        corner={<DirectionsCorner href={directionsUrl(x.lat, x.lng)} label={`Directions to ${x.name}`} />}
        ticked={selecting ? ticked : undefined}
        tickColor="#16a34a"
        foot={
          <>
            {away ? <span>{away}</span> : null}
            <span style={{ color: "#99a1af" }}>{pos}</span>
            {plannedOn ? <span style={S.planned}>Planned {plannedOn}</span> : null}
          </>
        }
        buttons={
          onPlan && !selecting ? (
              <FaceButton icon={ICONS.plan} label={`Plan a visit to ${x.name}`} onClick={() => onPlan(x.row)}>
                Plan visit
              </FaceButton>
          ) : null
        }
      />
      )}
    </div>
  );
});

/**
 * The doctor card shown just above an open bottom sheet (phone only), so the
 * doctor stays in view while the visit is planned or the doctors inactivated.
 * Only to read: taps go to the sheet behind (they close it, as outside taps do).
 */
function LiftedCard({ x, pos, bottom, plannedOn, selecting, ticked, metricsOf = null }) {
  if (typeof document === "undefined") return null;
  const noop = () => {};
  return createPortal(
    <div className="dmv-root mp-lift" aria-hidden="true" style={{ ...ROOT, ...S.lift, bottom: `min(${bottom + 10}px, calc(100dvh - 150px))` }}>
      <MapStripCard
        x={x}
        width="100%"
        on
        pos={pos}
        onOpen={noop}
        onPlan={null}
        plannedOn={plannedOn}
        selecting={selecting}
        ticked={ticked}
        onTick={noop}
        onPress={null}
        plan={Boolean(metricsOf)}
        metrics={metricsOf ? metricsOf(x.key) : undefined}
      />
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------- side list */

// Every row is the same height, and only the selected one is taller (its
// buttons), so where any row sits is simple sums. Only the rows on screen,
// and a few either side, are drawn: smooth with 1,000 doctors.
const ROW_H = 156; // a row: one full doctor card (DoctorCardFace) and its border
const ACTS_H = 0; // the buttons sit on every card, so the selected row is no taller
const ROW_GAP = 10;
const PLAN_ROW_H = 164; // a row with the new doctor card (DoctorPlanFace)
const LIST_PAD_TOP = 8;
const OVERSCAN = 6;
const INTRO_ROWS = 8; // the first rows slide in when the list opens (the design's mp-in)

/** 1000 -> "1,000", as the list's own counts are written. */
function formatCount(n) {
  return Number(n).toLocaleString("en-IN");
}

/**
 * The design's side list (main.dc.html, aside.mp-side), for a wide Doctor
 * List: the count and the order chip, the search box, then the doctors.
 */
function MapSide({ rows, all, searching, query, onQuery, sortNow, nearOk, onToggleOrder, curKey, onPick, onHover, onOpen, onPlan, planned, reduced, selecting, picked, onTick, onPress, metricsOf = null }) {
  // The new doctor card is taller than the old one.
  const rowH = metricsOf ? PLAN_ROW_H : ROW_H;
  const pitch = rowH + ROW_GAP;
  const listRef = useRef(null);
  const tipId = useId();
  const [win, setWin] = useState({ top: 0, h: 720 });
  const [intro, setIntro] = useState(true);
  const [tip, setTip] = useState(false);

  const n = rows.length;
  const sel = rows.findIndex((x) => x.key === curKey);
  const offset = (i) => i * pitch + (sel >= 0 && i > sel ? ACTS_H : 0);
  const heightOf = (i) => rowH + (i === sel ? ACTS_H : 0);
  const total = n ? offset(n - 1) + heightOf(n - 1) : 0;
  const indexAt = (y) => {
    let i = Math.floor(y / pitch);
    if (sel >= 0 && i > sel) i = Math.max(sel, Math.floor((y - ACTS_H) / pitch));
    return Math.min(Math.max(i, 0), Math.max(n - 1, 0));
  };
  const first = Math.max(0, indexAt(win.top - LIST_PAD_TOP) - OVERSCAN);
  const last = Math.min(n - 1, indexAt(win.top - LIST_PAD_TOP + win.h) + OVERSCAN);

  // Which part of the list is on screen, read once a frame while it scrolls.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;
    let frame = 0;
    const read = () => {
      frame = 0;
      setWin((w) => (w.top === el.scrollTop && w.h === el.clientHeight ? w : { top: el.scrollTop, h: el.clientHeight }));
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    el.addEventListener("scroll", soon, { passive: true });
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(soon) : null;
    if (ro) ro.observe(el);
    return () => {
      el.removeEventListener("scroll", soon);
      if (ro) ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setIntro(false), 800);
    return () => clearTimeout(t);
  }, []);

  // The selected row is brought to the middle of the list when it is not in
  // full view (the design's sideScroll): smoothly when a pin picked another
  // doctor, at once when the order or the search moved it.
  const seenKey = useRef(null);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || sel < 0) return;
    const moved = seenKey.current !== null && seenKey.current !== curKey;
    seenKey.current = curKey;
    const top = LIST_PAD_TOP + offset(sel);
    const h = heightOf(sel);
    if (top < el.scrollTop + 8 || top + h > el.scrollTop + el.clientHeight - 8) {
      el.scrollTo({ top: Math.max(0, top - (el.clientHeight - h) / 2), behavior: moved && !reduced ? "smooth" : "auto" });
    }
    // Only a new selection or a new list moves it, not a scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curKey, rows]);

  // Without the location the chip cannot switch: a tap explains why.
  useEffect(() => {
    if (!tip) return undefined;
    const t = setTimeout(() => setTip(false), 2600);
    return () => clearTimeout(t);
  }, [tip]);
  useEffect(() => {
    if (nearOk) setTip(false);
  }, [nearOk]);
  const tapOrder = () => {
    if (nearOk) onToggleOrder();
    else setTip(true);
  };

  const count = searching ? `${formatCount(n)} of ${formatCount(all)} doctors` : `${formatCount(n)} ${n === 1 ? "doctor" : "doctors"}`;
  const orderLabel = sortNow === "near" ? "Nearest first" : "A–Z";

  const drawn = [];
  for (let i = first; i <= last && i < n; i++) {
    const x = rows[i];
    drawn.push(
      <SideRow
        key={x.key}
        x={x}
        i={i}
        n={n}
        top={offset(i)}
        on={i === sel}
        intro={intro && i < INTRO_ROWS}
        onPick={onPick}
        onHover={onHover}
        onOpen={onOpen}
        onPlan={onPlan}
        plannedOn={planned?.get(x.key) || ""}
        selecting={selecting}
        ticked={Boolean(picked?.has(x.key))}
        onTick={onTick}
        onPress={onPress}
        plan={Boolean(metricsOf)}
        metrics={metricsOf ? metricsOf(x.key) : undefined}
        rowH={rowH}
      />,
    );
  }

  return (
    <aside className="mp-side" aria-label="Doctors on the map" style={S.side}>
      <div style={S.sideIn}>
        <div style={S.sideHead}>
          <span aria-live="polite" style={S.count}>{count}</span>
          <span style={S.sortWrap}>
            <button
              type="button"
              onClick={tapOrder}
              className="mp-sort"
              aria-disabled={nearOk ? undefined : "true"}
              aria-describedby={nearOk ? undefined : tipId}
              aria-label={nearOk ? `${orderLabel}. Switch to ${sortNow === "near" ? "A to Z" : "nearest first"}` : "A to Z. Nearest first is off"}
            >
              {sortNow === "near" ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.5" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 6h10M4 12h7M4 18h4M18 5v14M15 16l3 3 3-3" />
                </svg>
              )}
              {orderLabel}
            </button>
            {nearOk ? null : (
              <span id={tipId} role="tooltip" className="mp-tip" data-open={tip ? "1" : undefined}>
                Turn on location to sort by distance
              </span>
            )}
          </span>
        </div>
        <div style={S.qWrap}>
          <label className="mp-q" style={S.q}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={S.svg}>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  e.preventDefault();
                  onQuery("");
                }
              }}
              placeholder="Search name, speciality, code"
              aria-label="Search doctors on the map"
              autoComplete="off"
              spellCheck={false}
              style={S.qIn}
            />
            {query ? (
              <button type="button" onClick={() => onQuery("")} aria-label="Clear search" className="mp-qx ad-press" style={S.qx}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={S.svg}>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            ) : null}
          </label>
        </div>
        <div ref={listRef} className="mp-list" onMouseLeave={() => onHover(null, false)} style={S.list}>
          {n === 0 ? (
            searching ? (
              <div className="ad-fade" style={S.none}>
                <p style={S.noneTitle}>No doctor matches</p>
                <p style={S.noneText}>Try another name, speciality or code.</p>
              </div>
            ) : null
          ) : (
            <div role="list" aria-label="Doctors" style={{ position: "relative", height: total }}>
              {drawn}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/** One doctor in the side list; the selected one opens to its two buttons. */
const SideRow = memo(function SideRow({ x, i, n, top, on, intro, onPick, onHover, onOpen, onPlan, plannedOn, selecting, ticked, onTick, onPress, plan = false, metrics, rowH = ROW_H }) {
  const lp = useLongPress(onPress && !selecting ? () => onPress(x) : null);
  const dist = distText(x.dist);
  // The row picks the doctor on the map (and ticks it in Select mode); the
  // photo or the name opens it, as on the phone card.
  const pick = () => {
    onPick(x.key);
    if (selecting) onTick(x);
  };
  return (
    <div
      role="listitem"
      aria-posinset={i + 1}
      aria-setsize={n}
      data-mk={x.key}
      className={`mp-item${intro ? " mp-in" : ""}${on ? " mp-sel" : ""}`}
      style={{
        ...S.item,
        top,
        height: rowH,
        borderColor: on ? "#1e2a5a" : selecting && ticked ? "#16a34a" : "#edf0f5",
        background: "#fff",
        boxShadow: on ? "0 0 0 1px #1e2a5a" : "0 1px 3px rgba(16,24,40,.08)",
        animationDelay: intro ? `${i * 40}ms` : undefined,
      }}
    >
      <div
        role="button"
        tabIndex={0}
        {...lp.handlers}
        onClick={(e) => {
          if (lp.used()) return;
          pick();
          // The new card: its name opens the doctor, as the list's does.
          if (plan && !selecting && e.target.closest?.("[data-open]")) onOpen(x.row);
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            pick();
          }
        }}
        onMouseEnter={() => onHover(x.key, true)}
        onMouseLeave={() => onHover(x.key, false)}
        aria-pressed={selecting ? ticked : on}
        aria-label={`${x.name}${dist ? `, ${dist}` : ""}`}
        className="mp-row"
        style={{ ...S.noCallout, ...S.sideFace, ...(plan ? { padding: "12px 14px", overflow: "hidden" } : null) }}
      >
        {plan ? (
          <DoctorPlanFace
            info={x.info}
            metrics={metrics}
            ticked={selecting ? ticked : undefined}
            foot={
              dist || plannedOn ? (
                <span style={S.planFoot}>
                  {dist ? <span>{dist}</span> : null}
                  {plannedOn ? <span style={S.planned}>Planned {plannedOn}</span> : null}
                </span>
              ) : null
            }
          />
        ) : (
        <DoctorCardFace
          info={x.info}
          onOpen={
            selecting
              ? undefined
              : () => {
                  if (lp.used()) return;
                  onPick(x.key);
                  onOpen(x.row);
                }
          }
          ticked={selecting ? ticked : undefined}
          tickColor="#16a34a"
          corner={<DirectionsCorner href={directionsUrl(x.lat, x.lng)} label={`Directions to ${x.name}`} />}
          foot={
            <>
              {dist ? <span>{dist}</span> : null}
              {plannedOn ? <span style={S.planned}>Planned {plannedOn}</span> : null}
            </>
          }
          buttons={
            onPlan && !selecting ? (
                <FaceButton icon={ICONS.plan} label={`Plan a visit to ${x.name}`} onClick={() => onPlan(x.row)}>
                  Plan visit
                </FaceButton>
            ) : null
          }
        />
        )}
      </div>
    </div>
  );
});

/* ------------------------------------------------------------ Select mode */

/**
 * A 500ms press (as on the list's cards) calls fire(). Moving the finger
 * (a swipe, a scroll) cancels it. used() is true once, for the click that
 * ends a press that already fired, so that click does nothing more.
 */
function useLongPress(fire) {
  const timer = useRef(0);
  const fired = useRef(false);
  const start = useRef(null);
  const fireRef = useRef(fire);
  fireRef.current = fire;
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = () => clearTimeout(timer.current);
  const handlers = {
    onPointerDown: (e) => {
      fired.current = false;
      if (!fireRef.current || (e.pointerType === "mouse" && e.button !== 0)) return;
      start.current = { x: e.clientX, y: e.clientY };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        fired.current = true;
        fireRef.current?.();
      }, 500);
    },
    onPointerMove: (e) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (e) => {
      if (fired.current) e.preventDefault();
    },
  };
  const used = () => {
    if (!fired.current) return false;
    fired.current = false;
    return true;
  };
  return { handlers, used };
}

function TickMark() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

/** The phone card's tick, where its "3/74" sits outside Select mode. */
function TickBox({ on }) {
  return (
    <span aria-hidden="true" style={{ ...S.tickBox, ...(on ? S.tickBoxOn : null) }}>
      {on ? <TickMark /> : null}
    </span>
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

// Side list and map, when wide: never shorter than this.
const WIDE_MIN_HEIGHT = 560;

// The card's distance from the box's foot (10px; 16px from 768px wide): the
// Google map stops this far plus the card's height above the foot.
const CARD_GAP = 16;

const S = {
  // Side list 440px | map the rest, 16px apart, the same height.
  split: {
    display: "grid",
    gridTemplateColumns: "440px minmax(0, 1fr)",
    gap: 16,
    height: `max(${WIDE_MIN_HEIGHT}px, calc(100dvh - 280px))`,
  },
  boxWide: { height: "auto", minHeight: 0 },
  side: {
    position: "relative",
    minWidth: 0,
    borderRadius: 16,
    background: "#fff",
    border: "1px solid #e3e6ee",
    boxShadow: "0 1px 3px rgba(16,24,40,.08)",
    overflow: "hidden",
  },
  sideIn: { position: "absolute", inset: 0, display: "flex", flexDirection: "column" },
  sideHead: {
    flex: "none",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "14px 14px 2px 16px",
  },
  count: {
    minWidth: 0,
    fontSize: 16,
    fontWeight: 700,
    letterSpacing: "-.01em",
    color: "#1e2a5a",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  sortWrap: { position: "relative", flex: "none", display: "inline-flex" },
  qWrap: { flex: "none", padding: "10px 12px 12px", borderBottom: "1px solid #eef0f5" },
  q: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    height: 38,
    boxSizing: "border-box",
    margin: 0,
    padding: "0 6px 0 12px",
    border: "1px solid #e3e6ee",
    borderRadius: 10,
    background: "#f7f8fb",
    color: "#6a7282",
    cursor: "text",
    transition: "border-color .18s,background .18s,box-shadow .18s",
  },
  qIn: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    margin: 0,
    padding: 0,
    border: 0,
    borderRadius: 0,
    outline: "none",
    boxShadow: "none",
    background: "transparent",
    font: "inherit",
    fontSize: 13.5,
    color: "#1e2a5a",
    WebkitAppearance: "none",
    appearance: "none",
  },
  qx: {
    flex: "none",
    width: 26,
    height: 26,
    display: "grid",
    placeItems: "center",
    margin: 0,
    padding: 0,
    border: 0,
    borderRadius: 8,
    background: "#e8eaf2",
    color: "#4a5565",
    cursor: "pointer",
  },
  list: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    boxSizing: "border-box",
    padding: `${LIST_PAD_TOP}px 4px 10px 10px`,
  },
  none: { padding: "32px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, textAlign: "center" },
  noneTitle: { margin: 0, fontSize: 14, fontWeight: 600, color: "#1e2a5a" },
  noneText: { margin: 0, fontSize: 12.5, color: "#6a7282" },
  item: {
    position: "absolute",
    left: 0,
    right: 0,
    boxSizing: "border-box",
    borderWidth: 1,
    borderStyle: "solid",
    borderRadius: 14,
    transition: "background .18s,border-color .18s,box-shadow .18s",
  },
  row: {
    width: "100%",
    height: ROW_H - 2,
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    gap: 12,
    margin: 0,
    padding: "0 12px 0 10px",
    border: 0,
    borderRadius: 13,
    background: "transparent",
    font: "inherit",
    textAlign: "left",
    color: "inherit",
    cursor: "pointer",
  },
  rowAv: {
    flex: "none",
    width: 40,
    height: 40,
    borderRadius: "50%",
    display: "grid",
    placeItems: "center",
    fontSize: 13.5,
    fontWeight: 700,
    letterSpacing: ".01em",
    transition: "background .2s,color .2s,box-shadow .2s",
  },
  rowText: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 5 },
  rowName: {
    fontSize: 14,
    fontWeight: 600,
    lineHeight: 1.25,
    color: "#1e2a5a",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  rowMeta: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 },
  rowSpec: {
    flex: "none",
    padding: "2px 8px",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    lineHeight: 1.35,
    letterSpacing: ".03em",
  },
  rowCity: {
    minWidth: 0,
    fontSize: 12.5,
    fontWeight: 500,
    color: "#6a7282",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  rowDist: {
    flex: "none",
    display: "inline-flex",
    alignItems: "center",
    height: 24,
    padding: "0 9px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    transition: "background .2s,color .2s",
  },
  acts: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
    height: ACTS_H,
    boxSizing: "border-box",
    padding: "2px 10px 10px",
  },
  open: {
    height: 38,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    margin: 0,
    padding: 0,
    border: "1px solid #dcd9fb",
    borderRadius: 10,
    background: "#fff",
    font: "inherit",
    fontSize: 13,
    fontWeight: 600,
    color: "#1e2a5a",
    cursor: "pointer",
    transition: "border-color .16s,background .16s",
  },
  dir: {
    height: 38,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    background: "#432dd7",
    color: "#fff",
    fontSize: 13,
    fontWeight: 600,
    textDecoration: "none",
    boxShadow: "0 4px 10px -6px rgba(67,45,215,.8)",
  },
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
  // The phone card row (MapStrip): pinned to the bottom of the map, scrolling
  // sideways under its own cards, one snap per card.
  strip: { position: "absolute", left: 0, right: 0, bottom: 10, zIndex: 500 },
  stripHidden: { visibility: "hidden" },
  lift: { position: "fixed", left: 10, right: 10, zIndex: 3500, maxWidth: 380, margin: "0 auto", pointerEvents: "none", animation: "mpLift .26s cubic-bezier(.22,1,.36,1) both" },
  stripRow: {
    overflowX: "auto",
    overflowY: "hidden",
    scrollSnapType: "x mandatory",
    scrollPaddingLeft: STRIP_PAD,
    WebkitOverflowScrolling: "touch",
    overscrollBehaviorX: "contain",
    scrollbarWidth: "none",
    paddingBottom: 14,
    marginBottom: -14,
  },
  stripTrack: { display: "flex", alignItems: "stretch", boxSizing: "border-box", width: "max-content" },
  stripCard: { position: "relative", left: "auto", right: "auto", bottom: "auto", flex: "none", scrollSnapAlign: "start", opacity: 0.92, transition: "opacity .2s" },
  stripCardOn: { opacity: 1 },
  // The shared card body brings its own layout; the strip card is just the white box.
  // Same box as the list's card: 16px corners, a thin border, 14px / 16px inside.
  planCard: { padding: "10px 12px", borderRadius: 12, border: "1px solid #edf0f5", boxShadow: "0 1px 3px rgba(16,24,40,.08), 0 10px 22px -14px rgba(30,42,90,.35)" },
  cardChev: { flex: "none", width: 28, height: 28, marginLeft: 6, display: "grid", placeItems: "center", border: 0, borderRadius: 8, background: "#f2f4f7", color: "#475467", cursor: "pointer", padding: 0 },
  planFoot: { display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "#6a7282", whiteSpace: "nowrap", overflow: "hidden" },
  faceCard: { padding: "14px 16px", gap: 0, boxShadow: "0 1px 3px rgba(16,24,40,.08), 0 12px 24px -14px rgba(30,42,90,.35)" },
  sideFace: { boxSizing: "border-box", height: "100%", padding: "14px 16px", borderRadius: 13, cursor: "pointer", outline: "none" },
  // "Planned Fri 12" after Plan visit (DoctorPlanVisit.jsx).
  noCallout: { WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" },
  cardTicked: { borderColor: "#16a34a", boxShadow: "0 0 0 3px rgba(22,163,74,.18), 0 10px 24px -12px rgba(30,42,90,.45)" },
  tickBox: { flex: "none", alignSelf: "flex-start", display: "grid", placeItems: "center", width: 24, height: 24, boxSizing: "border-box", borderRadius: 7, border: "2px solid #c7cbd6", background: "#fff", color: "#fff" },
  tickBoxOn: { borderColor: "#16a34a", background: "#16a34a" },
  planned: { display: "inline-flex", alignItems: "center", height: 20, padding: "0 7px", borderRadius: 7, border: "1px solid #bfe6cc", background: "#effaf3", color: "#166534", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" },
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
