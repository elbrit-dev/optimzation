'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, cx } from '@/design-system';

/* 2 Dec 2026 · A REAL MAP ON A CARD: Google's map at the pin (the screen hands `load`, which returns google.maps).
   Drag it and pinch it right there (the map keeps its own touches — the card swipes from its details below);
   + / − zoom in and out, down to the whole state and the country; the pin button zooms back in to the pin.
   If the map can't load, a plain Google embed at the same zoom stands in (it moves on its own; + / − and the pin
   still work). */
const MIN = 4;
const MAX = 20;
const PIN_ZOOM = 17;

/* gestures: 'greedy' (a card: one finger moves the map) · 'cooperative' (a list: one finger scrolls the page, two move the map) */
export function LiveMap({ load, point, label = '', startZoom = 16, gestures = 'greedy', className }) {
  const box = useRef(null);
  const map = useRef(null);
  const [state, setState] = useState(load ? 'loading' : 'embed');
  const [zoom, setZoom] = useState(startZoom);
  const lat = Number(point?.lat);
  const lng = Number(point?.lng);

  useEffect(() => {
    if (!load || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
    let gone = false;
    Promise.resolve()
      .then(load)
      .then((gm) => {
        if (gone || !gm?.Map || !box.current) return;
        const c = { lat, lng };
        const m = new gm.Map(box.current, {
          center: c,
          zoom: startZoom,
          minZoom: MIN,
          maxZoom: MAX,
          disableDefaultUI: true,
          gestureHandling: gestures,
          clickableIcons: false,
          keyboardShortcuts: false,
          backgroundColor: '#e8efe6',
        });
        new gm.Marker({ position: c, map: m, title: label });
        m.addListener('zoom_changed', () => setZoom(m.getZoom() ?? startZoom));
        map.current = { m, c };
        setState('ready');
      })
      .catch(() => !gone && setState('embed'));
    return () => {
      gone = true;
    };
  }, [load, lat, lng, startZoom, label]);

  const zoomBy = (d) => {
    const m = map.current?.m;
    const z = Math.max(MIN, Math.min(MAX, (m ? m.getZoom() : zoom) + d));
    if (m) m.setZoom(z);
    else setZoom(z);
  };
  /* the pin button: straight back in to the pin */
  const toPin = () => {
    const x = map.current;
    if (x) {
      x.m.panTo(x.c);
      x.m.setZoom(PIN_ZOOM);
    } else setZoom(PIN_ZOOM);
  };
  /* the map's touches are its own: a drag here moves the map, never swipes the card */
  const keep = (e) => e.stopPropagation();
  const btn = 'pointer-events-auto grid size-9 place-items-center text-white transition-colors hover:bg-white/15 active:bg-white/25 disabled:opacity-35';

  return (
    <div
      className={cx('relative h-full w-full overflow-hidden bg-[#e8efe6]', className)}
      style={{ touchAction: 'none' }}
      onPointerDown={keep}
      onPointerMove={keep}
      onPointerUp={keep}
    >
      {state === 'embed' ? (
        <iframe
          key={zoom}
          title={label || 'Map'}
          src={`https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full border-0"
        />
      ) : (
        <div ref={box} className="absolute inset-0" />
      )}
      {state === 'loading' ? <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-[#dfe7dc]" /> : null}

      <div className="pointer-events-none absolute right-2 top-1/2 z-[3] flex -translate-y-1/2 flex-col items-center gap-1.5">
        <div className="flex flex-col items-center overflow-hidden rounded-full bg-black/55 shadow-pop backdrop-blur-md">
          <button type="button" aria-label="Zoom in" disabled={zoom >= MAX} onClick={() => zoomBy(1)} className={btn}>
            <Icon name="plus" size="sm" />
          </button>
          <span aria-hidden="true" className="h-px w-5 bg-white/25" />
          <button type="button" aria-label="Zoom out" disabled={zoom <= MIN} onClick={() => zoomBy(-1)} className={btn}>
            <Icon name="minus" size="sm" />
          </button>
        </div>
        <button type="button" aria-label="Zoom in to the pin" onClick={toPin} className={cx(btn, 'rounded-full bg-black/55 shadow-pop backdrop-blur-md')}>
          <Icon name="map-marker" size="sm" />
        </button>
      </div>
    </div>
  );
}
