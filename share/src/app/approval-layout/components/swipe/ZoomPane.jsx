'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, cx } from '@/design-system';

/* ZOOM IN PLACE (no full-screen view).
   2 Dec 2026 · smoother and freer:
     pinch            zooms around the two fingers (and moves with them)
     drag (zoomed)    looks around, with a glide after a flick and a soft edge (rubber band) that settles back
     double tap       zooms in to that spot; again, back to fit
     ctrl + wheel     (or a trackpad pinch) zooms around the pointer; zoomed in, the wheel zooms too
     + / − / Fit      on a glass pill at the side, with the level between them
   Moved straight on the photo's transform (no re-draw on every move). Zoomed in, a drag moves the photo and never
   swipes the card; back at fit, the card swipes again. `resetKey` (the photo shown) puts it back to fit. */
const MAX = 5;
const STEP = 1.6;
const clampZ = (z) => Math.min(MAX, Math.max(1, z));
const EASE = 'transform .26s cubic-bezier(.2,.8,.2,1)';

/* 4 Dec 2026 · small: smaller + / − (the prescriptions' light photo); controls 'top': up on the right, under the
   photo's own top line (a cover card, whose words cover the bottom half) */
export function ZoomPane({ children, resetKey, className, controls = 'right', small = false }) {
  const box = useRef(null);
  const inner = useRef(null);
  const v = useRef({ z: 1, x: 0, y: 0 });
  const pts = useRef(new Map());
  const g = useRef(null);
  const glideRaf = useRef(0);
  const tap = useRef({ t: 0, x: 0, y: 0 });
  const [zoomed, setZoomed] = useState(false);
  const [atMax, setAtMax] = useState(false);
  const [hint, setHint] = useState(false);

  const rect = () => box.current?.getBoundingClientRect() || { left: 0, top: 0, width: 1, height: 1 };
  const rel = (cx, cy) => {
    const r = rect();
    return { x: cx - (r.left + r.width / 2), y: cy - (r.top + r.height / 2) };
  };
  const lim = (z) => {
    const r = rect();
    return { mx: ((z - 1) * r.width) / 2, my: ((z - 1) * r.height) / 2 };
  };
  const clampPos = (x, y, z) => {
    const { mx, my } = lim(z);
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  const rubber = (x, y, z) => {
    const { mx, my } = lim(z);
    const r = (p, m) => (p > m ? m + (p - m) * 0.35 : p < -m ? -m + (p + m) * 0.35 : p);
    return { x: r(x, mx), y: r(y, my) };
  };
  const apply = (anim) => {
    const el = inner.current;
    if (!el) return;
    const { z, x, y } = v.current;
    el.style.transition = anim ? EASE : 'none';
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${z})`;
  };
  const commit = () => {
    const z = v.current.z;
    const zm = z > 1.01;
    setAtMax(z >= MAX - 0.01);
    setZoomed((was) => {
      if (zm && !was) setHint(true);
      return zm;
    });
  };
  /* zoom to `nz`, keeping the point (px, py) — from the middle of the frame — where it is */
  const zoomAt = (nz, px = 0, py = 0, anim = true) => {
    const s = v.current;
    let z = clampZ(nz);
    const k = z / s.z;
    let x = px - (px - s.x) * k;
    let y = py - (py - s.y) * k;
    if (z <= 1.001) {
      z = 1;
      x = 0;
      y = 0;
    }
    v.current = { z, ...clampPos(x, y, z) };
    apply(anim);
    commit();
  };

  useEffect(() => {
    cancelAnimationFrame(glideRaf.current);
    v.current = { z: 1, x: 0, y: 0 };
    apply(false);
    setZoomed(false);
    setAtMax(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  useEffect(() => {
    if (!hint) return undefined;
    const t = setTimeout(() => setHint(false), 1800);
    return () => clearTimeout(t);
  }, [hint]);
  useEffect(() => () => cancelAnimationFrame(glideRaf.current), []);

  /* the wheel: ctrl + wheel (a trackpad pinch sends it too) always zooms; once zoomed, the plain wheel does too */
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!e.ctrlKey && v.current.z <= 1.01) return;
      e.preventDefault();
      const p = rel(e.clientX, e.clientY);
      zoomAt(v.current.z * Math.exp(-e.deltaY * 0.0025), p.x, p.y, false);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* a flick while zoomed glides on, slowing; it settles inside the frame */
  const glide = (vx, vy) => {
    let ax = vx * 16;
    let ay = vy * 16;
    const step = () => {
      ax *= 0.92;
      ay *= 0.92;
      const s = v.current;
      const nx = s.x + ax;
      const ny = s.y + ay;
      const c = clampPos(nx, ny, s.z);
      const out = c.x !== nx || c.y !== ny;
      v.current = { ...s, x: out ? c.x : nx, y: out ? c.y : ny };
      apply(false);
      if (!out && (Math.abs(ax) > 0.4 || Math.abs(ay) > 0.4)) glideRaf.current = requestAnimationFrame(step);
    };
    const s = v.current;
    const c = clampPos(s.x, s.y, s.z);
    if (c.x !== s.x || c.y !== s.y) {
      v.current = { ...s, ...c };
      apply(true);
      return;
    }
    if (Math.abs(ax) > 0.6 || Math.abs(ay) > 0.6) glideRaf.current = requestAnimationFrame(step);
  };

  const down = (e) => {
    cancelAnimationFrame(glideRaf.current);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      g.current = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: v.current.z, x0: v.current.x, y0: v.current.y, m0: rel((a.x + b.x) / 2, (a.y + b.y) / 2) };
      e.stopPropagation();
    } else if (v.current.z > 1.01) {
      g.current = { type: 'pan', sx: e.clientX, sy: e.clientY, x0: v.current.x, y0: v.current.y, lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0 };
      box.current?.setPointerCapture?.(e.pointerId);
      e.stopPropagation(); /* zoomed in: the drag is for the photo, not the card */
    }
  };
  const move = (e) => {
    const p = pts.current.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    const k = g.current;
    if (k?.type === 'pinch' && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      const z = clampZ((k.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / k.d0);
      const m = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
      const f = z / k.z0;
      const r = rubber(m.x - (k.m0.x - k.x0) * f, m.y - (k.m0.y - k.y0) * f, z);
      v.current = { z, ...r };
      apply(false);
      e.stopPropagation();
    } else if (k?.type === 'pan') {
      const now = performance.now();
      const dt = Math.max(1, now - k.lt);
      k.vx = (e.clientX - k.lx) / dt;
      k.vy = (e.clientY - k.ly) / dt;
      k.lx = e.clientX;
      k.ly = e.clientY;
      k.lt = now;
      const r = rubber(k.x0 + e.clientX - k.sx, k.y0 + e.clientY - k.sy, v.current.z);
      v.current = { ...v.current, ...r };
      apply(false);
      e.stopPropagation();
    }
  };
  const up = (e) => {
    const p = pts.current.get(e.pointerId);
    pts.current.delete(e.pointerId);
    const k = g.current;
    if (k?.type === 'pinch') {
      if (pts.current.size < 2) {
        g.current = null;
        if (v.current.z < 1.05) zoomAt(1, 0, 0, true);
        else {
          const s = v.current;
          v.current = { ...s, ...clampPos(s.x, s.y, s.z) };
          apply(true);
          commit();
        }
      }
      return;
    }
    if (k?.type === 'pan' && !pts.current.size) {
      g.current = null;
      glide(k.vx, k.vy);
    }
    /* a double tap (little movement, two taps close in time and place) zooms in there, or back to fit */
    if (p && e.type === 'pointerup' && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 10) {
      const now = performance.now();
      const t = tap.current;
      if (now - t.t < 300 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 30) {
        tap.current = { t: 0, x: 0, y: 0 };
        const q = rel(e.clientX, e.clientY);
        if (v.current.z > 1.01) zoomAt(1, 0, 0, true);
        else zoomAt(2.5, q.x, q.y, true);
      } else tap.current = { t: now, x: e.clientX, y: e.clientY };
    }
  };

  const stopTap = (e) => e.stopPropagation();
  const btn = cx('pointer-events-auto grid place-items-center text-white transition-colors hover:bg-white/15 active:bg-white/25 disabled:opacity-35 disabled:hover:bg-transparent', small ? 'size-7' : 'size-9');
  return (
    <div
      ref={box}
      className={cx('relative h-full w-full overflow-hidden', className)}
      style={{ touchAction: zoomed ? 'none' : 'pan-y', cursor: zoomed ? 'grab' : 'zoom-in' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={(e) => {
        /* zoomed in, a tap is not a "next photo" tap */
        if (zoomed && !e.target.closest?.('button')) e.stopPropagation();
      }}
    >
      <div ref={inner} className="absolute inset-0 origin-center will-change-transform">
        {children}
      </div>
      <div data-zoom-controls="" className={cx('pointer-events-none absolute z-[3] flex flex-col items-center gap-1.5', controls === 'top' ? 'bottom-7 right-2' : 'top-1/2 -translate-y-1/2', controls === 'left' ? 'left-2' : 'right-2')}>
        <div className="flex flex-col items-center overflow-hidden rounded-full bg-black/55 shadow-pop backdrop-blur-md">
          <button type="button" aria-label="Zoom in" disabled={atMax} onPointerDown={stopTap} onClick={(e) => (e.stopPropagation(), zoomAt(v.current.z * STEP, 0, 0, true))} className={btn}>
            <Icon name="plus" size="sm" />
          </button>
          <span aria-hidden="true" className={cx('h-px bg-white/25', small ? 'w-4' : 'w-5')} />
          <button type="button" aria-label="Zoom out" disabled={!zoomed} onPointerDown={stopTap} onClick={(e) => (e.stopPropagation(), zoomAt(v.current.z / STEP, 0, 0, true))} className={btn}>
            <Icon name="minus" size="sm" />
          </button>
        </div>
        {zoomed ? (
          <button type="button" aria-label="Fit" onPointerDown={stopTap} onClick={(e) => (e.stopPropagation(), zoomAt(1, 0, 0, true))} className={cx(btn, 'rounded-full bg-black/55 shadow-pop backdrop-blur-md')}>
            <Icon name="replay" size="sm" />
          </button>
        ) : null}
      </div>
      {hint ? (
        <span className="pointer-events-none absolute bottom-2 left-1/2 z-[3] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-2.5 py-1 text-11 font-semibold text-white backdrop-blur-md">
          Drag to look around · double-tap to fit
        </span>
      ) : null}
    </div>
  );
}
