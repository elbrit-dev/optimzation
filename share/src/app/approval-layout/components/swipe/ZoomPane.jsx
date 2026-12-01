'use client';

import { useEffect, useRef, useState } from 'react';
import { cx } from '@/design-system';

/* 1 Dec 2026 · ZOOM IN PLACE (no full-screen view): small + / − on the side of the photo, pinch, or a double tap.
   Zoomed in, a drag moves the photo around (and does not swipe the card); back at 100% the card swipes again.
   `resetKey` (the photo shown) puts it back to 100%. */
const MAX = 4;
const clamp = (z) => Math.min(MAX, Math.max(1, z));

export function ZoomPane({ children, resetKey, className, controls = 'right' }) {
  const [z, setZ] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const pts = useRef(new Map());
  const pinch = useRef(null);
  const pan = useRef(null);
  const box = useRef(null);
  useEffect(() => {
    setZ(1);
    setPos({ x: 0, y: 0 });
  }, [resetKey]);
  /* keep the photo inside its frame while moving it */
  const bound = (p, zz) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return p;
    const mx = ((zz - 1) * r.width) / 2;
    const my = ((zz - 1) * r.height) / 2;
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };
  const zoomTo = (next) => {
    const v = clamp(next);
    setZ(v);
    setPos((p) => (v === 1 ? { x: 0, y: 0 } : bound(p, v)));
  };
  const zoomed = z > 1;
  const down = (e) => {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z };
      e.stopPropagation();
    } else if (zoomed) {
      pan.current = { x: e.clientX, y: e.clientY, from: pos };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      e.stopPropagation(); /* zoomed in: the drag is for the photo, not the card */
    }
  };
  const move = (e) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      zoomTo((pinch.current.z * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(pinch.current.d, 1));
      e.stopPropagation();
    } else if (pan.current) {
      setPos(bound({ x: pan.current.from.x + e.clientX - pan.current.x, y: pan.current.from.y + e.clientY - pan.current.y }, z));
      e.stopPropagation();
    }
  };
  const up = (e) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (!pts.current.size) pan.current = null;
  };
  const btn = 'pointer-events-auto grid size-8 place-items-center rounded-full bg-black/55 text-16 font-bold leading-none text-white backdrop-blur transition-colors hover:bg-black/70 disabled:opacity-35';
  return (
    <div ref={box} className={cx('relative h-full w-full overflow-hidden', className)} style={{ touchAction: zoomed ? 'none' : 'pan-y' }}>
      <div
        className="absolute inset-0"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={(e) => {
          e.stopPropagation();
          zoomTo(zoomed ? 1 : 2);
        }}
        onClickCapture={(e) => {
          /* zoomed in, a tap is not a "next photo" tap */
          if (zoomed) e.stopPropagation();
        }}
        style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${z})`, transition: pan.current || pinch.current ? 'none' : 'transform .15s ease-out', cursor: zoomed ? 'grab' : undefined }}
      >
        {children}
      </div>
      <div className={cx('pointer-events-none absolute top-1/2 z-[3] flex -translate-y-1/2 flex-col gap-1.5', controls === 'left' ? 'left-2' : 'right-2')}>
        <button type="button" aria-label="Zoom in" disabled={z >= MAX} onClick={(e) => (e.stopPropagation(), zoomTo(z * 1.5))} onPointerDown={(e) => e.stopPropagation()} className={btn}>
          +
        </button>
        <button type="button" aria-label="Zoom out" disabled={!zoomed} onClick={(e) => (e.stopPropagation(), zoomTo(z / 1.5))} onPointerDown={(e) => e.stopPropagation()} className={btn}>
          −
        </button>
      </div>
      {zoomed ? (
        <span aria-live="polite" className="pointer-events-none absolute bottom-2 left-1/2 z-[3] -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-11 font-semibold tabular-nums text-white">
          {Math.round(z * 100)}%
        </span>
      ) : null}
    </div>
  );
}
