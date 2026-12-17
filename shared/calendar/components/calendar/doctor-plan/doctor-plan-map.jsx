"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, List, Map as MapIcon, Maximize2, Minus, Plus, X } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { ROI_TARGET, mapPoints, titleCase } from "@calendar/lib/calendar/doctorPlan";

/* Doctor visits, step 6: the Map view, drawn to the reference (tpMapMode)
   and moved like a phone map: pinch or scroll to zoom, drag to pan,
   double-tap to zoom in, + / - / fit buttons. Pins sit at each doctor's own
   latitude/longitude from the Lead; a doctor with none sits around their
   town. Zoomed out, doctors close together become one bubble with their
   count; a tap on it zooms in until they come apart. The ground is a plain
   grid that moves with the map, not map tiles: no map service to load or
   pay for. */

// Pins closer than this on screen share a bubble.
const CELL = 56;
// The first view leaves this much room round the doctors (px); the top one
// clears the note.
const PAD = { x: 28, top: 48, bottom: 28 };

/* ---------- List / Map ---------- */

const VIEWS = [
  { key: "list", label: "List", Icon: List },
  { key: "map", label: "Map", Icon: MapIcon },
];

export function ViewSwitch({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="View doctors as" className="flex shrink-0 rounded-[10px] bg-[#edeff3] p-0.5">
      {VIEWS.map(({ key, label, Icon }) => {
        const on = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${label} view`}
            onClick={() => onChange(key)}
            className={cn(
              "flex h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold leading-4 transition-colors",
              on ? "bg-white text-[#1b2559] shadow-[0_1px_3px_#1b255926]" : "text-[#374151]"
            )}
          >
            <Icon aria-hidden className="size-[15px]" strokeWidth={2} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- the map ---------- */

// A bubble for doctors too close to tell apart at this zoom.
const Cluster = memo(function Cluster({ group, onPick }) {
  const n = group.points.length;
  const size = n < 10 ? 34 : n < 100 ? 40 : n < 1000 ? 46 : 52;
  return (
    <button
      type="button"
      data-map-hit=""
      onClick={() => onPick(group)}
      aria-label={`${n} doctors here${group.on ? `, ${group.on} selected` : ""}. Zoom in`}
      className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center"
      style={{ left: group.left, top: group.top, width: size + 10, height: size + 10, zIndex: group.on ? 2 : 1 }}
    >
      <span
        className="flex items-center justify-center rounded-full border-2 text-[12px] font-bold leading-4 tabular-nums shadow-[0_2px_6px_#1b255940]"
        style={{
          width: size,
          height: size,
          borderColor: group.on ? "#1a4fd6" : "#ffffff",
          background: group.on ? "#1a4fd6" : "#1b2559",
          color: "#ffffff",
          boxShadow: group.urgent ? "0 0 0 3px #fee2e2, 0 2px 6px #1b255940" : undefined,
        }}
      >
        {n > 999 ? `${Math.floor(n / 1000)}k+` : n}
      </span>
    </button>
  );
});

const ZoomButton = ({ label, onClick, disabled, children }) => (
  <button
    type="button"
    data-map-hit=""
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    className="flex size-10 items-center justify-center text-[#1b2559] disabled:opacity-35"
  >
    {children}
  </button>
);

const initialsOf = (name) =>
  String(name ?? "")
    .replace(/^dr\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const Pin = memo(function Pin({ point, left, top, on, focus, urgent, onPick }) {
  const size = focus ? 34 : 28;
  return (
    <button
      type="button"
      data-map-hit=""
      onClick={() => onPick(point.card.key)}
      aria-pressed={focus}
      aria-label={`${point.card.name}, ${point.town}${on ? ", selected" : ""}. Show details`}
      className="absolute -ml-[22px] -mt-10 flex size-11 items-end justify-center"
      style={{ left, top, zIndex: focus ? 3 : on ? 2 : 1 }}
    >
      <span
        className="flex -rotate-45 items-center justify-center rounded-[999px_999px_999px_4px] border-2 shadow-[0_2px_6px_#1b255940]"
        style={{
          width: size,
          height: size,
          borderColor: focus ? "#1b2559" : on ? "#1a4fd6" : "#9aa3b5",
          background: on ? "#1a4fd6" : urgent ? "#fee2e2" : "#ffffff",
        }}
      >
        <span className="rotate-45 text-[10px] font-bold leading-3" style={{ color: on ? "#ffffff" : "#1b2559" }}>
          {initialsOf(point.card.name)}
        </span>
      </span>
    </button>
  );
});

function PinCard({ card, chip, stats, beFirst, selected, bottom, onToggle, onClose }) {
  return (
    <div
      role="dialog"
      data-map-still=""
      aria-label={`${card.name}, doctor card`}
      className="absolute inset-x-2 z-[4] flex flex-col gap-1.5 rounded-[14px] border bg-white p-2.5 shadow-[0_4px_16px_#1b255933]"
      style={{ bottom, borderColor: selected ? "#1a4fd6" : "#e4e7ec" }}
    >
      <div className="flex items-start gap-1.5">
        <button type="button" onClick={() => onToggle(card.key)} aria-pressed={selected} className="flex min-w-0 flex-1 flex-col text-left">
          <span className="truncate text-[14px] font-semibold leading-5 text-[#1b2559]">{card.name}</span>
          <span className="truncate text-[11px] leading-[15px] text-[#6b7280]">
            {[card.spec, titleCase(card.city), `BE ${beFirst}`].filter(Boolean).join(" · ")}
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close doctor card"
          className="-mb-2 -mr-2 -mt-2.5 flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]"
        >
          <X aria-hidden className="size-4" strokeWidth={2} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <span
          className="min-w-0 shrink truncate rounded-full px-2 py-0.5 text-[11px] font-semibold leading-[15px] text-[#1b2559]"
          style={{ background: chip.bg }}
        >
          {chip.text}
        </span>
        <span className="min-w-0 flex-1 whitespace-nowrap text-[12px] leading-4 text-[#374151]">
          ROI{" "}
          <span className="font-bold" style={{ color: stats?.roiTone ?? "#1b2559" }}>
            {stats ? stats.roiText : "…"}
          </span>
          <span className="text-[#6b7280]"> · {ROI_TARGET}x</span>
        </span>
        <button
          type="button"
          onClick={() => onToggle(card.key)}
          aria-pressed={selected}
          className={cn(
            "flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#1a4fd6] px-3.5 text-[14px] font-semibold leading-5",
            selected ? "bg-[#1a4fd6] text-white" : "bg-white text-[#1a4fd6]"
          )}
        >
          {selected && <Check aria-hidden className="size-3.5" strokeWidth={3} />}
          {selected ? "Selected" : "Select"}
        </button>
      </div>
    </div>
  );
}

// Doctors on one spot spread in rings round it, a pin's width apart, so
// each can be tapped. -> the nth of `count`'s offset in px.
const SPREAD = 46; // more than a pin's 44px tap area
function fanOut(n, count) {
  let ring = 0;
  let first = 0;
  for (;;) {
    const r = 40 + ring * SPREAD;
    const fits = Math.max(1, Math.floor((2 * Math.PI * r) / SPREAD));
    if (n < first + fits) {
      const inRing = Math.min(fits, count - first);
      const turn = ((n - first) / inRing) * Math.PI * 2 + ring * 0.4;
      return [Math.cos(turn) * r, Math.sin(turn) * r];
    }
    first += fits;
    ring += 1;
  }
}

/* The view: zoom k (1 = the first, fitted view) and the map point at the
   panel's middle. Screen = (point - middle) * fit * k + half the panel. */
function useMapView(el, box) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return undefined;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);

  const [x0, x1, y0, y1] = box;
  // Map units to px at k = 1; a lone doctor (no spread) starts at street level.
  const fit = useMemo(() => {
    const w = Math.max(1, size.w - PAD.x * 2);
    const h = Math.max(1, size.h - PAD.top - PAD.bottom);
    return Math.min(w / Math.max(x1 - x0, 0.002), h / Math.max(y1 - y0, 0.002));
  }, [size, x0, x1, y0, y1]);
  // Closest zoom: about a metre to two pixels.
  const maxK = Math.max(4, 200000 / fit);
  const home = useMemo(
    () => ({ k: 1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 + (PAD.top - PAD.bottom) / 2 / fit }),
    [x0, x1, y0, y1, fit]
  );
  const [view, setView] = useState(null);
  // A new set of doctors (person, filter) starts on the fitted view; a
  // doctor planned or added meanwhile (the area hardly moves) keeps yours.
  const lastBox = useRef(box);
  useEffect(() => {
    const [a0, a1, b0, b1] = lastBox.current;
    const span = Math.max(a1 - a0, b1 - b0, 0.01);
    const moved = Math.max(Math.abs(a0 - x0), Math.abs(a1 - x1), Math.abs(b0 - y0), Math.abs(b1 - y1));
    lastBox.current = [x0, x1, y0, y1];
    if (moved > span * 0.1) setView(null);
  }, [x0, x1, y0, y1]);
  const v = view ?? home;

  const toScreen = useCallback(
    (x, y) => [(x - v.cx) * fit * v.k + size.w / 2, (y - v.cy) * fit * v.k + size.h / 2],
    [v, fit, size]
  );
  // Zoom to k about the screen point (px, py), which stays put.
  const zoomAt = useCallback(
    (k, px = size.w / 2, py = size.h / 2) =>
      setView((now) => {
        const at = now ?? home;
        const next = Math.min(maxK, Math.max(1, k));
        const wx = (px - size.w / 2) / (fit * at.k) + at.cx;
        const wy = (py - size.h / 2) / (fit * at.k) + at.cy;
        return { k: next, cx: wx - (px - size.w / 2) / (fit * next), cy: wy - (py - size.h / 2) / (fit * next) };
      }),
    [size, fit, home, maxK]
  );
  const panBy = useCallback(
    (dx, dy) => setView((now) => {
      const at = now ?? home;
      return { ...at, cx: at.cx - dx / (fit * at.k), cy: at.cy - dy / (fit * at.k) };
    }),
    [fit, home]
  );
  // Show these map points, a little zoomed in on the one before.
  const showBox = useCallback(
    (points) => {
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      setView((now) => {
        const at = now ?? home;
        const k = Math.min(
          maxK,
          Math.max(at.k * 2, Math.min((size.w * 0.6) / (fit * Math.max(w, 1e-6)), (size.h * 0.6) / (fit * Math.max(h, 1e-6))))
        );
        return { k, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 };
      });
    },
    [home, maxK, size, fit]
  );
  return { size, fit, view: v, maxK, toScreen, zoomAt, panBy, showBox, reset: () => setView(null), moved: !!view };
}

/* Drag to pan, two fingers to pinch, the wheel to zoom, double-tap to zoom
   in. A press that moves takes the pointer, so the pin under it is not
   tapped as well. */
function useMapGestures(el, { zoomAt, panBy, k }) {
  const live = useRef({ k, zoomAt, panBy });
  live.current = { k, zoomAt, panBy };
  useEffect(() => {
    if (!el) return undefined;
    const down = new Map();
    let pinch = null;
    let dragged = false;
    const rel = (e) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const onDown = (e) => {
      // The pin card and the zoom buttons are not the map.
      if (e.target.closest?.("[data-map-still]")) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
      dragged = false;
      if (down.size === 2) {
        const [a, b] = [...down.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: live.current.k };
      }
    };
    const onMove = (e) => {
      const p = down.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!dragged && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 5) {
        dragged = true;
        el.setPointerCapture?.(e.pointerId);
      }
      if (!dragged) return;
      if (down.size >= 2 && pinch) {
        const [a, b] = [...down.values()];
        const r = el.getBoundingClientRect();
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        live.current.zoomAt(pinch.k * (d / Math.max(pinch.d, 1)), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        live.current.panBy(dx / 2, dy / 2);
      } else if (down.size === 1) {
        live.current.panBy(dx, dy);
      }
    };
    const onUp = (e) => {
      down.delete(e.pointerId);
      if (down.size < 2) pinch = null;
    };
    // A drag ends in a click on the map: it must not open or close a pin.
    const onClick = (e) => {
      if (dragged) {
        e.stopPropagation();
        e.preventDefault();
        dragged = false;
      }
    };
    const onWheel = (e) => {
      e.preventDefault();
      const [x, y] = rel(e);
      live.current.zoomAt(live.current.k * Math.exp(-e.deltaY * 0.0025), x, y);
    };
    const onDouble = (e) => {
      if (e.target.closest?.("[data-map-hit]")) return;
      const [x, y] = rel(e);
      live.current.zoomAt(live.current.k * 2, x, y);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("dblclick", onDouble);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("dblclick", onDouble);
    };
  }, [el]);
}

/* cards: the list as shown (filters, sort, rail tag). pinKey / onPin: the
   doctor whose card is open. chipOf(card) is the list card's status chip. */
export function PlanMap({ cards, picked, pinKey, onPin, urgentOf, chipOf, statsOf, beFirst, bottom, onToggle }) {
  const { points, towns, box, unplaced } = useMemo(() => mapPoints(cards), [cards]);
  const [el, setEl] = useState(null);
  const map = useMapView(el, box);
  const { size, view, maxK, toScreen } = map;
  useMapGestures(el, { zoomAt: map.zoomAt, panBy: map.panBy, k: view.k });

  // Bubbles on a grid fixed to the map, so they hold still while panning;
  // only what is on screen is drawn. At the closest zoom doctors on the same
  // spot fan out round it instead.
  const { singles, groups } = useMemo(() => {
    if (!size.w) return { singles: [], groups: [] };
    const scale = map.fit * view.k;
    const close = view.k >= maxK * 0.98;
    const cells = new Map();
    points.forEach((p) => {
      const [sx, sy] = toScreen(p.x, p.y);
      if (sx < -CELL || sy < -CELL || sx > size.w + CELL || sy > size.h + CELL) return;
      const key = close ? `${Math.round(sx)}:${Math.round(sy)}` : `${Math.floor((p.x * scale) / CELL)}:${Math.floor((p.y * scale) / CELL)}`;
      const cell = cells.get(key);
      if (cell) cell.push({ p, sx, sy });
      else cells.set(key, [{ p, sx, sy }]);
    });
    // Neighbouring cells whose middles sit closer than a bubble join up,
    // biggest first, so bubbles never sit on one another.
    if (!close) {
      const middle = (cell) => [
        cell.reduce((t, c) => t + c.sx, 0) / cell.length,
        cell.reduce((t, c) => t + c.sy, 0) / cell.length,
      ];
      const order = [...cells.entries()].sort((a, b) => b[1].length - a[1].length);
      const kept = [];
      order.forEach(([key, cell]) => {
        const [x, y] = middle(cell);
        const near = kept.find((k) => Math.hypot(k.x - x, k.y - y) < CELL * 0.85);
        if (near) {
          near.cell.push(...cell);
          cells.delete(key);
        } else kept.push({ key, cell, x, y });
      });
    }
    // Only what fits wholly inside is drawn: a pin half off the edge would be
    // scrolled into view when focused, and the sheet would slide with it.
    const inside = (x, y, r, up = r) => x >= r && x <= size.w - r && y >= up && y <= size.h - r;
    const singles = [];
    const groups = [];
    cells.forEach((cell, key) => {
      if (cell.length === 1 || close) {
        cell.forEach(({ p, sx, sy }, n) => {
          const [dx, dy] = cell.length > 1 ? fanOut(n, cell.length) : [0, 0];
          const left = sx + dx;
          const top = sy + dy;
          if (inside(left, top, 22, 40)) singles.push({ p, left, top });
        });
        return;
      }
      const left = cell.reduce((t, c) => t + c.sx, 0) / cell.length;
      const top = cell.reduce((t, c) => t + c.sy, 0) / cell.length;
      if (!inside(left, top, 31)) return;
      groups.push({
        key,
        left,
        top,
        points: cell.map((c) => c.p),
        on: cell.filter((c) => picked[c.p.card.key]).length,
        urgent: cell.some((c) => urgentOf(c.p.card)),
      });
    });
    return { singles, groups };
  }, [points, size, view, maxK, map.fit, toScreen, picked, urgentOf]);

  // Town names for the busiest towns on screen, none on top of another.
  const labels = useMemo(() => {
    const placed = [];
    for (const town of towns) {
      if (placed.length >= 12) break;
      const [left, top] = toScreen(town.x, town.y);
      if (left < 30 || top < 40 || left > size.w - 30 || top > size.h - 10) continue;
      if (placed.some((t) => Math.abs(t.left - left) < 90 && Math.abs(t.top - top) < 22)) continue;
      placed.push({ label: town.label, left, top: top + 16 });
    }
    return placed;
  }, [towns, toScreen, size]);

  const pinned = points.find((p) => p.card.key === pinKey)?.card ?? null;
  const note = [
    `${cards.length} ${cards.length === 1 ? "doctor" : "doctors"}`,
    unplaced ? `${unplaced} without a location` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // The ground's grid moves and scales with the map.
  const grid = 48 * 2 ** (Math.log2(view.k) % 1);
  const [ox, oy] = toScreen(0, 0);

  return (
    <div
      ref={setEl}
      role="region"
      aria-label={`Map of ${points.length} doctors by clinic area. Drag to move, pinch or scroll to zoom`}
      data-base-ui-swipe-ignore=""
      className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-clip bg-[#eef3ea] active:cursor-grabbing"
      style={{
        backgroundImage: "linear-gradient(#ffffff99 1px, transparent 1px), linear-gradient(90deg, #ffffff99 1px, transparent 1px)",
        backgroundSize: `${grid}px ${grid}px`,
        backgroundPosition: `${ox % grid}px ${oy % grid}px`,
      }}
    >
      {labels.map((town) => (
        <span
          key={town.label}
          aria-hidden
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md bg-white/80 px-1.5 py-px text-[10px] font-semibold uppercase leading-[14px] tracking-[0.04em] text-[#6b7280]"
          style={{ left: town.left, top: town.top }}
        >
          {town.label}
        </span>
      ))}

      {groups.map((group) => (
        <Cluster key={group.key} group={group} onPick={(g) => map.showBox(g.points)} />
      ))}
      {singles.map(({ p, left, top }) => (
        <Pin
          key={p.card.key}
          point={p}
          left={left}
          top={top}
          on={!!picked[p.card.key]}
          focus={p.card.key === pinKey}
          urgent={urgentOf(p.card)}
          onPick={(key) => onPin(key === pinKey ? null : key)}
        />
      ))}

      <span className="pointer-events-none absolute left-2 top-2 z-[3] rounded-lg bg-white px-2 py-1 text-[11px] font-semibold leading-[14px] text-[#374151] shadow-[0_1px_4px_#1b255926]">
        {note}
      </span>

      <div data-map-still="" className="absolute right-2 top-2 z-[3] flex flex-col overflow-hidden rounded-[10px] bg-white shadow-[0_1px_4px_#1b255926]">
        <ZoomButton label="Zoom in" onClick={() => map.zoomAt(view.k * 2)} disabled={view.k >= maxK}>
          <Plus aria-hidden className="size-[18px]" strokeWidth={2} />
        </ZoomButton>
        <span aria-hidden className="mx-2 h-px bg-[#e4e7ec]" />
        <ZoomButton label="Zoom out" onClick={() => map.zoomAt(view.k / 2)} disabled={view.k <= 1}>
          <Minus aria-hidden className="size-[18px]" strokeWidth={2} />
        </ZoomButton>
        <span aria-hidden className="mx-2 h-px bg-[#e4e7ec]" />
        <ZoomButton label="Show all doctors" onClick={map.reset} disabled={!map.moved}>
          <Maximize2 aria-hidden className="size-4" strokeWidth={2} />
        </ZoomButton>
      </div>

      {!points.length && cards.length > 0 && (
        <p className="absolute inset-x-6 top-1/2 m-0 -translate-y-1/2 rounded-xl bg-white px-3 py-4 text-center text-[14px] leading-5 text-[#374151]">
          None of these doctors has a location in ERP yet.
        </p>
      )}

      {pinned && (
        <PinCard
          card={pinned}
          chip={chipOf(pinned)}
          stats={statsOf(pinned)}
          beFirst={beFirst(pinned.seat)}
          selected={!!picked[pinned.key]}
          bottom={bottom}
          onToggle={onToggle}
          onClose={() => onPin(null)}
        />
      )}
    </div>
  );
}
