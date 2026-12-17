"use client";

/* "AI suggestions" under Other work's Exact location (17 Dec 2026, the user):
   a small map of the town with numbered pins, and a numbered card per venue;
   tapping a card fills the location. Hidden when the AI has nothing (not set
   up, offline): the field still takes a typed place. */

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { placeIdeas } from "@calendar/lib/calendar/placeIdeas";
import { hqName } from "@calendar/lib/calendar/otherWorkPlan";
import { cn } from "@calendar/lib/utils";

const TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

const Num = ({ n, className }) => (
  <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full bg-[#1b2559] text-[13px] font-semibold text-white", className)}>{n}</span>
);

export function TownMap({ town, center, places }) {
  const box = useRef(null);
  useEffect(() => {
    let map;
    let dead = false;
    import("leaflet").then(({ default: L }) => {
      if (dead || !box.current) return;
      map = L.map(box.current, { zoomControl: true, attributionControl: false, scrollWheelZoom: false, dragging: true });
      L.tileLayer(TILE_URL, { maxNativeZoom: 17, maxZoom: 18 }).addTo(map);
      const pts = [];
      places.forEach((p, i) => {
        if (p.lat == null) return;
        pts.push([p.lat, p.lng]);
        L.marker([p.lat, p.lng], {
          icon: L.divIcon({
            className: "",
            html: `<span style="display:flex;width:28px;height:28px;align-items:center;justify-content:center;border-radius:999px;background:#1b2559;color:#fff;font:600 13px/1 inherit;border:2px solid #fff;box-shadow:0 1px 3px #1b255940">${i + 1}</span>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
          keyboard: false,
        }).addTo(map);
      });
      if (pts.length > 1) map.fitBounds(pts, { padding: [28, 28], maxZoom: 15 });
      else if (pts.length || center) map.setView(pts[0] || [center.lat, center.lng], pts.length ? 14 : 12);
    });
    return () => {
      dead = true;
      map?.remove();
    };
  }, [center, places]);
  return (
    <div className="relative isolate h-[180px] overflow-hidden rounded-[10px] bg-[#eef0f4]">
      <div ref={box} className="absolute inset-0" aria-hidden="true" />
      <span className="pointer-events-none absolute left-2 top-2 z-[500] rounded-full bg-white/95 px-2.5 py-1 text-[12px] font-medium text-[#1b2559] shadow-[0_1px_3px_#1b255926]">{hqName(town)}</span>
    </div>
  );
}

/** numbered cards, one per place, in a row that scrolls: [{ key, title, sub, pick }] */
export function IdeaCards({ items }) {
  return (
    <div className="-mx-2 flex snap-x gap-2 overflow-x-auto px-2 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map((p, i) => (
        <button
          key={p.key}
          type="button"
          onClick={p.pick}
          className="flex w-[240px] shrink-0 snap-start flex-col gap-1.5 rounded-[10px] border border-[#e4e7ec] bg-white p-3 text-left hover:bg-[#f5f6f8]"
        >
          <span className="flex items-start gap-2">
            <Num n={i + 1} />
            <span className="line-clamp-2 text-[15px] font-semibold leading-5 text-[#1b2559]">{p.title}</span>
          </span>
          {p.sub && <span className="line-clamp-2 text-[12px] leading-4 text-[#6b7280]">{p.sub}</span>}
        </button>
      ))}
    </div>
  );
}

/** the block's heading: a sparkle label and what it is based on */
export function IdeaHead({ label, lead }) {
  return (
    <div className="flex flex-col gap-0.5 px-1">
      <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase leading-4 tracking-[0.06em] text-[#1a4fd6]">
        <Sparkles className="size-3.5" aria-hidden="true" /> {label}
      </span>
      {lead && <span className="text-[12px] leading-4 text-[#6b7280]">{lead}</span>}
    </div>
  );
}

export function PlaceIdeas({ kind, name, town, onPick }) {
  // the name settles before the AI is asked (it is typed one letter at a time)
  const [ask, setAsk] = useState({ kind, name, town });
  useEffect(() => {
    const t = setTimeout(() => setAsk({ kind, name, town }), name ? 800 : 0);
    return () => clearTimeout(t);
  }, [kind, name, town]);

  const [state, setState] = useState({ key: "", data: null, loading: false });
  const key = `${ask.kind}|${ask.name}|${ask.town}`;
  useEffect(() => {
    if (!ask.town) return undefined;
    let live = true;
    setState((s) => ({ key, data: s.key === key ? s.data : null, loading: true }));
    placeIdeas(ask).then((data) => live && setState({ key, data, loading: false }));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!town || (!state.loading && !state.data)) return null;
  const places = state.data?.places ?? [];
  const pinned = places.some((p) => p.lat != null) || state.data?.center;

  return (
    <div className="flex flex-col gap-2 border-t border-[#e4e7ec] px-2 pb-2 pt-2.5" aria-busy={state.loading}>
      <IdeaHead label="AI suggestions" lead={`Based on ${ask.name?.trim() || kind} · in ${hqName(town)}`} />
      {state.loading ? (
        <div className="flex flex-col gap-2" aria-label="Finding places">
          <div className="h-[180px] animate-pulse rounded-[10px] bg-[#eef0f4] motion-reduce:animate-none" />
          <div className="flex gap-2 overflow-hidden">
            {[0, 1].map((i) => (
              <div key={i} className="h-[92px] w-[240px] shrink-0 animate-pulse rounded-[10px] bg-[#f5f6f8] motion-reduce:animate-none" />
            ))}
          </div>
        </div>
      ) : (
        <>
          {pinned && <TownMap town={town} center={state.data.center || places.find((p) => p.lat != null)} places={places} />}
          <IdeaCards items={places.map((p) => ({ key: p.name, title: p.name, sub: [p.area, p.why].filter(Boolean).join(" · "), pick: () => onPick(p) }))} />
        </>
      )}
    </div>
  );
}
