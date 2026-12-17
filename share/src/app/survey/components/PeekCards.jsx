'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, cx } from '@/design-system';
import { isTopLayer, pushLayer } from '@/components/BackGuard';

const androidCloseWatcher = () =>
  typeof window !== 'undefined' && typeof window.CloseWatcher === 'function' && /Android/i.test(window.navigator?.userAgent ?? '');

/* 5 Dec 2026 · PEEK CARDS — a list's row opened as a card, INSIDE the app's screen (under its top bar, above its bottom
 * nav, as wide as the app). The card grows out of its row; the next one and the one before peek at the sides (none
 * before the first: just the gap). Swipe or drag sideways (or tap a side, or the arrow keys) for the next one. Scroll
 * the card down: it zooms in to fill the screen, the sides gone. Back at its top: the peeks again. Pull it down from
 * there and let go: it shrinks back into its row in the list. The chevron and Escape do the same.
 *
 * The card is the screen's size, shown smaller (scaled) while peeking, so every move is one transform. While a finger
 * or the mouse drags, the cards are moved directly (no re-render), so they follow it exactly; on letting go they glide.
 *
 * frame: a ref inside the app's screen (its scroll area is the room the cards get)
 * originOf(id): the row's element in the list (the card grows from it and goes back into it)
 * entries: [{ id }] in the list's order · index / onIndex · onClose
 * title(e) — the name in the pinned top line once zoomed in · hero(e) — the photo at the card's top (it can size itself
 * with var(--peek-h), the screen's height) · body(e) — the card's sections · bar(e) — the bottom bar · tools(e) — round
 * buttons, top right · z — its layer when opened from inside a sheet (10 Dec 2026): 'var(--z-sheet)', so it sits over the
 * sheet (opened after it) and a file viewer opened from the card sits over it
 * writing — something is written on the card (17 Dec 2026, an issue's message): true, it fills the screen; given at all (true or
 * false), it keeps to the part of the screen over the phone's keyboard · onTop() — scrolled back to its top */

const GLIDE = 'cubic-bezier(0.22, 1, 0.36, 1)'; /* open, move, snap back: quick, then a long soft landing */
const SHUT = 'cubic-bezier(0.32, 0.72, 0, 1)'; /* back into the list: quick to start, landing softly on its row */
const ROW_R = 12; /* the list row's corners */
const MS = 420;
const OUT_MS = 400;
const GAP = 8; /* between two cards */
const EDGE = 16; /* each side while peeking: the gap and the edge of the next card */
const RADIUS = 26;
/* 7 Dec 2026 · ON A WIDE SCREEN (desktop) the card is a phone-sized card in the middle — at most CARD_MAX wide and
   CARD_MAX_H tall, with room around it — and the ones before / after sit beside it smaller and darker (SIDE_SC), a clear
   gap between (SIDE_GAP). A phone is unchanged: the card fills the area. */
const CARD_MAX = 400;
const CARD_MAX_H = 720;
const SIDE_SC = 0.86;
const SIDE_GAP = 32;
const PULL_CLOSE = 96; /* px pulled down (finger / mouse) to close on letting go */
const PULL_CARD = 56; /* the photo open: pulled this far, it goes back to the card… */
const PULL_LIST = 190; /* …and this far, all the way back to the list */
const WHEEL_CLOSE = 220; /* a wheel / trackpad pull at the top past this closes it */
/* [data-peek-noswipe]: a row in the card that scrolls sideways itself (15 Dec 2026, the doctor card's visits / clinics) */
const SKIP = 'button,a,input,textarea,select,label,[role="button"],[role="radio"],[role="option"],[contenteditable="true"],[data-peek-noswipe]';

/* the buttons on the card's top, the same for every screen using it — look: 'glass' (over the photo, at rest),
   'solid' (the slim bar once scrolled), 'dark' (the slim bar over a photo opened big) */
export const peekBtn = (look) =>
  cx(
    'pointer-events-auto grid size-9 shrink-0 place-items-center rounded-full transition-[background-color,color,box-shadow,transform] duration-200 active:scale-95',
    look === 'glass'
      ? 'bg-white/90 text-heading shadow-[0_1px_6px_rgba(16,24,40,0.16)] backdrop-blur-md hover:bg-white'
      : look === 'dark'
        ? 'bg-white/10 text-white hover:bg-white/20'
        : 'bg-transparent text-heading hover:bg-sunken',
  );

/* the room the app gives its screens: the scroll area around `frame`, minus the bottom nav over it */
function useRoom(frame, on, whole = false, seen = false) {
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    if (!on) return undefined;
    let area = frame?.current?.parentElement || null;
    while (area && area !== document.body && area !== document.documentElement) {
      const o = window.getComputedStyle(area).overflowY;
      if (o === 'auto' || o === 'scroll') break;
      area = area.parentElement;
    }
    if (whole || area === document.body || area === document.documentElement) area = null; /* over a sheet: the whole screen */
    const vv = seen ? window.visualViewport : null;
    const fit = () => {
      const r = area ? area.getBoundingClientRect() : { top: 0, left: 0, width: window.innerWidth, bottom: window.innerHeight };
      let navTop = window.innerHeight;
      /* over a sheet (whole): the card takes the screen; the nav is under the sheet anyway */
      if (!whole) document.querySelectorAll('nav').forEach((n) => {
        const nr = n.getBoundingClientRect();
        if (window.getComputedStyle(n).position === 'fixed' && nr.height > 0 && nr.height < 160 && Math.abs(nr.bottom - window.innerHeight) < 3) navTop = Math.min(navTop, nr.top);
      });
      let top = Math.max(0, r.top);
      let bottom = Math.min(r.bottom, navTop, window.innerHeight);
      /* seen: only the part over a phone's keyboard (not while the page is pinched larger) */
      if (vv && Math.abs(vv.scale - 1) < 0.02) {
        top = Math.max(top, vv.offsetTop);
        bottom = Math.min(bottom, vv.offsetTop + vv.height);
      }
      setBox((b) => {
        const nb = { top, left: Math.max(0, r.left), w: Math.round(Math.min(r.width, window.innerWidth)), h: Math.round(bottom - top) };
        return b && b.top === nb.top && b.left === nb.left && b.w === nb.w && b.h === nb.h ? b : nb;
      });
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' && area ? new ResizeObserver(fit) : null;
    ro?.observe(area);
    window.addEventListener('resize', fit);
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', fit);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
    };
  }, [frame, on, whole, seen]);
  return box;
}

export function PeekCards({ open, frame, originOf, entries, index, onIndex, onClose, title, hero, body, bar, tools, overlay = null, onOverlayClose, full = false, onUnfull, onPhotoStep, z = null, closeRight = false, writing = null, onTop }) {
  const box = useRoom(frame, open, z != null, writing != null);
  const roomW = box?.w || 390;
  const roomH = box?.h || 700;
  const wide = roomW > CARD_MAX + 120;
  const w = wide ? CARD_MAX : roomW; /* the card's size; the room (and its veil) stays the whole area */
  const h = wide ? Math.min(roomH - 48, CARD_MAX_H) : roomH;
  const ox = Math.round((roomW - w) / 2);
  const oy = Math.round((roomH - h) / 2);
  const [zoom, setZoom] = useState(false);
  /* full: the card is shown full (no peeks) whatever its scroll — e.g. while its photo is open big */
  const zoomed = zoom || Boolean(full) || Boolean(writing);
  const [closing, setClosing] = useState(false);
  const rootRef = useRef(null);
  const veilRef = useRef(null);
  const hintRef = useRef(null);
  const hint = (text) => {
    const el = hintRef.current;
    if (!el) return;
    el.textContent = text || '';
    el.style.opacity = text ? '1' : '0';
  };
  const cards = useRef({}); /* id → the card's element */
  const scrolls = useRef({}); /* id → its scroll area */
  const g = useRef(null); /* the drag in progress */
  const wheel = useRef({ pull: 0, side: 0, t: null, calm: 0 });
  const suppressClick = useRef(false);
  const entered = useRef(false);
  const n = entries.length;
  const at = Math.max(0, Math.min(index, n - 1));
  const cur = entries[at];
  const shown = [];
  for (let i = at - 2; i <= at + 2; i += 1) if (i >= 0 && i < n) shown.push(i);

  const s = (w - EDGE * 2) / w; /* the card's size while peeking */
  const step = w * s + GAP;

  /* where the row of `id` is, inside the room (null when it isn't in view) */
  const rowBox = useCallback(
    (id, bring = false) => {
      const el = originOf ? originOf(id) : null;
      if (!el || !box) return null;
      if (bring) {
        const r0 = el.getBoundingClientRect();
        /* off screen (or under the bars): to the middle of the list, at once — the veil hides the jump */
        if (r0.top < box.top + 56 || r0.bottom > box.top + box.h - 96) el.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
      const r = el.getBoundingClientRect();
      const top = r.top - box.top;
      if (r.width < 40 || top + r.height < 0 || top > box.h) return null;
      return { x: r.left - box.left - ox, y: top - oy, w: r.width, h: r.height };
    },
    [originOf, box, ox, oy],
  );

  /* every card's place: k (its place from the one shown), the drag (dx, dy), and where it is going */
  const spot = (k, opts = {}) => {
    const { dx = 0, dy = 0, mode = 'on', rb = null } = opts;
    if (k === 0 && (mode === 'from' || mode === 'out')) {
      if (rb) {
        const sc = rb.w / w;
        return { x: rb.x, y: rb.y, sc, r: ROW_R / sc, op: mode === 'from' ? 0.55 : 0, clip: Math.max(0, h - rb.h / sc) };
      }
      return { x: (w - w * s) / 2, y: (h - h * s) / 2 + (mode === 'from' ? 48 : h * 0.6), sc: s * 0.96, r: RADIUS / s, op: 0 };
    }
    if (mode === 'from' || mode === 'out') {
      const sc = s;
      return { x: (w - w * sc) / 2 + k * (step + 40), y: (h - h * sc) / 2, sc, r: RADIUS / sc, op: 0 };
    }
    if (zoomed && k === 0) {
      const f = Math.max(0, opts.fy || 0);
      const sc = Math.max(0.72, 1 - f / (f > PULL_LIST ? 900 : 1500));
      /* wide: it floats in the middle, so its corners stay round */
      return { x: (w - w * sc) / 2, y: f * 0.6, sc, r: (wide ? 20 : Math.min(RADIUS, f / 3)) / sc, op: 1 };
    }
    if (zoomed) return { x: k * w + dx, y: 0, sc: s, r: RADIUS / s, op: 0 };
    /* peeking — the one shown follows a pull down (smaller as it goes); the others fade as it is pulled */
    const pullK = k === 0 ? dy : 0;
    const sc = k === 0 ? s * (1 - Math.min(dy, 400) / 1500) : wide ? s * SIDE_SC : s;
    /* wide: the ones beside are smaller, a clear gap from the one in the middle */
    const along = wide ? k * ((w * s + w * s * SIDE_SC) / 2 + SIDE_GAP) : k * step;
    return {
      x: (w - w * sc) / 2 + along + dx,
      y: (h - h * sc) / 2 + pullK,
      sc,
      r: RADIUS / sc,
      op: k === 0 ? 1 : Math.max(0, 1 - dy / 120),
    };
  };
  /* move the cards (and the dark veil) to their places — `ms` 0: at once (a drag), else gliding */
  const place = (opts = {}, ms = MS, ease = GLIDE) => {
    shown.forEach((i) => {
      const el = cards.current[entries[i].id];
      if (!el) return;
      const p = spot(i - at, opts);
      /* a card just come into range is put in its place at once (it doesn't fly in from the corner) */
      const fresh = el.dataset.placed !== '1';
      el.dataset.placed = '1';
      const out = (opts.mode || 'on') === 'out' && i === at;
      /* going into its row: the shape first, then it fades into the row (so the row is what is left) */
      const fade = out ? `opacity ${Math.round(ms * 0.45)}ms ease ${Math.round(ms * 0.55)}ms` : `opacity ${Math.round(ms * 0.7)}ms ease`;
      el.style.transition = ms && !fresh ? `transform ${ms}ms ${ease}, border-radius ${ms}ms ${ease}, clip-path ${ms}ms ${ease}, ${fade}` : 'none';
      el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) scale(${p.sc})`;
      el.style.borderRadius = `${p.r}px`;
      if (p.clip != null) el.style.clipPath = `inset(0px 0px ${p.clip}px 0px round ${p.r}px)`;
      else if (el.style.clipPath && el.style.clipPath !== 'none') {
        /* out of the row's shape: open to the whole card, then no clip (its shadow shows again) */
        el.style.clipPath = `inset(0px 0px 0px 0px round ${p.r}px)`;
        clearTimeout(Number(el.dataset.clipT || 0));
        el.dataset.clipT = String(window.setTimeout(() => (el.style.clipPath = 'none'), (ms || 0) + 40));
      }
      el.style.opacity = String(p.op);
      el.style.pointerEvents = p.op ? '' : 'none';
    });
    const v = veilRef.current;
    if (v) {
      const mode = opts.mode || 'on';
      const a = mode === 'from' || mode === 'out' ? 0 : Math.max(0.25, 1 - Math.max(opts.dy || 0, (opts.fy || 0) * 0.8) / 260);
      v.style.transition = ms ? `opacity ${ms}ms ${ease}` : 'none';
      v.style.opacity = String(a);
    }
  };

  /* after every render: the cards to their places (opening: from the row first, then gliding out of it) */
  useLayoutEffect(() => {
    if (!open || !box || !cur) return;
    if (closing) return;
    if (g.current?.mode === 'x' || g.current?.mode === 'y') return; /* a drag in progress keeps its place */
    if (!entered.current) {
      entered.current = true;
      place({ mode: 'from', rb: rowBox(cur.id) }, 0);
      const el0 = cards.current[cur.id];
      if (el0) el0.dataset.placed = '1';
      rootRef.current?.getBoundingClientRect(); /* let the start be drawn before gliding */
    }
    const ms = nextMs.current || MS;
    nextMs.current = 0;
    place({}, ms);
  });
  useEffect(() => {
    if (!open) {
      entered.current = false;
      setClosing(false);
      setZoom(false);
    }
  }, [open]);

  const shut = useCallback((msIn) => {
    if (closing || !cur) return;
    const ms = typeof msIn === 'number' ? Math.round(msIn) : OUT_MS;
    setClosing(true);
    const rb = rowBox(cur.id, true);
    const sc = scrolls.current[cur.id];
    if (sc) sc.scrollTop = 0;
    const card = cards.current[cur.id];
    if (card && rb) {
      const now = card.style.borderRadius || '0px';
      card.style.transition = 'none';
      card.style.clipPath = `inset(0px 0px 0px 0px round ${now})`;
      card.getBoundingClientRect();
    }
    place({ mode: 'out', rb }, ms, SHUT);
    const row = originOf ? originOf(cur.id) : null;
    window.setTimeout(() => {
      onClose();
      row?.animate?.(
        [
          { boxShadow: '0 0 0 3px rgba(9, 88, 217, 0.35)', transform: 'scale(1.01)' },
          { boxShadow: '0 0 0 0 rgba(9, 88, 217, 0)', transform: 'scale(1)' },
        ],
        { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }, ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing, cur, rowBox, onClose, originOf, w, h, at]);

  /* a new card starts at its top, peeking */
  useEffect(() => {
    setZoom(false);
    const el = cur ? scrolls.current[cur.id] : null;
    if (el) el.scrollTop = 0;
    wheel.current.calm = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.id]);
  useEffect(() => {
    if (!full || !cur) return;
    const el = scrolls.current[cur.id];
    if (el && el.scrollTop > 0) el.scrollTo({ top: 0, behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  /* nothing left (all sent): close */
  useEffect(() => {
    if (open && !n) onClose();
  }, [open, n, onClose]);
  /* the page under it doesn't scroll; Escape closes, the arrows move */
  useEffect(() => {
    if (!open) return undefined;
    /* over a sheet (z) the sheet already locks the page; a second lock would be put back after the sheet's own release
       when both close together, leaving the page stuck (review, 10 Dec 2026) */
    const lock = z == null;
    const was = document.body.style.overflow;
    if (lock) document.body.style.overflow = 'hidden';
    const key = (e) => {
      if (e.isComposing) return;
      /* a viewer or sheet opened over the card (a PDF, a picker) holds the keys: its Escape is its own */
      if (layerRef.current && !isTopLayer(layerRef.current.id)) return;
      /* an open dropdown inside the card closes first */
      if (e.key === 'Escape' && e.target.closest?.('[aria-expanded="true"]')) return;
      const typing = e.target.closest?.('input,textarea,select');
      if (overlay) {
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          onOverlayClose?.();
        }
        return;
      }
      if (e.key === 'Escape') {
        /* the card only, not a sheet under it too: stopped here, and cancelled -- a cancelled Escape fires no close
           watcher (Chrome's, under the sheet) */
        e.stopPropagation();
        e.preventDefault();
        shut();
      } else if (e.key === 'ArrowRight' && at < n - 1 && !typing) onIndex(at + 1);
      else if (e.key === 'ArrowLeft' && at > 0 && !typing) onIndex(at - 1);
    };
    /* capture, at the window: ahead of a sheet under the card (Base UI hears Escape at the document) */
    window.addEventListener('keydown', key, true);
    return () => {
      if (lock) document.body.style.overflow = was;
      window.removeEventListener('keydown', key, true);
    };
  }, [open, at, n, onIndex, shut, overlay, onOverlayClose, z]);

  /* 10 Dec 2026 · BACK (the phone's, and Escape on a desktop Chrome, which the app's back guard hears as back) closes
     the panel over the card, else the card -- never the page under it. A back-stack layer while open, pushed a tick
     late like the design system's overlays (useOverlayRoot: an eager push and release in React's double effect walks
     history one entry too far). */
  const backRef = useRef(null);
  const layerRef = useRef(null);
  backRef.current = ({ rearm }) => {
    if (overlay) {
      onOverlayClose?.();
      rearm();
    } else shut();
  };
  useEffect(() => {
    if (!open) return undefined;
    let layer = null;
    const timer = window.setTimeout(() => {
      layer = pushLayer({ name: 'peek-cards', onBack: (ctx) => backRef.current?.(ctx) });
      layerRef.current = layer;
    }, 0);
    return () => {
      window.clearTimeout(timer);
      layerRef.current = null;
      layer?.release();
    };
  }, [open]);

  /* OVER A SHEET ON ANDROID: Base UI's Drawer takes the back press through a CloseWatcher, which Android serves before
     any history entry -- so one back closed the sheet with the card. The card holds a watcher of its own while open;
     made later, it is served first (as useOverlayRoot's closeWatcher). A fresh one is armed after a panel closes. */
  const [watcherGen, setWatcherGen] = useState(0);
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!open || z == null || !androidCloseWatcher()) return undefined;
    let watcher = new window.CloseWatcher();
    watcher.onclose = () => {
      watcher = null;
      backRef.current?.({ rearm: () => {}, release: () => {} });
      window.setTimeout(() => {
        if (openRef.current) setWatcherGen((g) => g + 1);
      }, 0);
    };
    return () => watcher?.destroy();
  }, [open, z, watcherGen]);

  /* keyboard: focus moves into the card on open (over a modal sheet Tab could not reach it), and back to where it was
     on close */
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const t = window.setTimeout(() => {
      if (!rootRef.current?.contains(document.activeElement)) rootRef.current?.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(t);
      if (prev && prev !== document.body && document.contains(prev)) prev.focus?.({ preventScroll: true });
    };
  }, [open]);

  /* ---- dragging (a finger, or the mouse): sideways moves between cards (peeking only); down at the card's top pulls
     it closed; anything else is the card's own scroll ---- */
  const begin = (x, y, target) => {
    if (closing || !cur || overlay) return;
    /* inside [data-peek-swipe] a button can start a sideways swipe too (a plain tap still presses it) */
    const skipEl = target?.closest?.(SKIP);
    const swipeOk = skipEl && !target?.closest?.('[data-peek-noswipe]') && skipEl.matches('button,[role="button"]') && skipEl.closest('[data-peek-swipe]');
    if ((skipEl && !swipeOk) || target?.closest?.('[data-peek-overlay]')) return;
    /* a zoomed-in photo is dragged around, not the card */
    if (target?.closest?.('[data-peek-photo]')?.querySelector?.('[style*="touch-action: none"]')) return;
    const el = scrolls.current[cur.id];
    const strip = target?.closest?.('[data-peek-photo]')?.querySelector?.('[data-peek-strip]') || null;
    const many = strip && Number(strip.dataset.n) > 1 ? strip : null;
    g.current = { x0: x, y0: y, mode: null, top: !el || el.scrollTop <= 0, dx: 0, dy: 0, strip: many, k: many ? Number(many.dataset.k) || 0 : 0, pts: [{ x, y, t: performance.now() }] };
  };
  /* a photo strip moved with the finger (photo k of n, dx px) — or put back to its photo, gliding */
  const stripTo = (st, k, dx = 0, glide = false) => {
    if (!st) return;
    st.style.transition = glide ? `transform ${MS}ms ${GLIDE}` : 'none';
    st.style.transform = `translate3d(calc(${-k * 100}% + ${dx}px), 0, 0)`;
  };
  /* the finger's last moves (to know how fast it went when let go) and one paint per frame */
  const raf = useRef(0);
  const nextMs = useRef(0); /* the glide after a flick: shorter when it was fast (used by the next placing) */
  const speed = (d) => {
    const pts = d.pts || [];
    const last = pts[pts.length - 1];
    const first = pts.find((q) => last && last.t - q.t <= 100) || pts[0];
    if (!last || !first || last.t === first.t) return { vx: 0, vy: 0 };
    return { vx: (last.x - first.x) / (last.t - first.t), vy: (last.y - first.y) / (last.t - first.t) };
  };
  const paint = (fn) => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(fn);
  };
  const glideFor = (v) => Math.round(Math.max(240, Math.min(MS, MS - Math.abs(v) * 90)));
  const follow = (x, y) => {
    const d = g.current;
    if (!d) return false;
    const dx = x - d.x0;
    const dy = y - d.y0;
    const now = performance.now();
    d.pts = [...(d.pts || []).filter((q) => now - q.t < 140), { x, y, t: now }];
    const el = scrolls.current[cur.id];
    if (!d.mode) {
      const side = Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15;
      const down = d.top && (!el || el.scrollTop <= 0) && dy > 6 && dy > Math.abs(dx);
      if (side && d.strip) d.mode = 'photo'; /* on a photo of several: the next photo */
      else if (side && !zoomed) d.mode = 'x';
      else if (down && full) d.mode = 'unfull'; /* the photo open: pulled down — the card, or on to the list */
      else if (down && !zoomed) d.mode = 'y';
      else if (Math.abs(dx) > 8 || Math.abs(dy) > 8) d.mode = 'scroll';
    }
    if (d.mode === 'photo') {
      const n2 = Number(d.strip.dataset.n) || 1;
      const edge = (dx > 0 && d.k === 0) || (dx < 0 && d.k === n2 - 1);
      d.dx = edge ? dx / 3.5 : dx;
      paint(() => stripTo(d.strip, d.k, d.dx));
      return true;
    }
    if (d.mode === 'unfull') {
      d.dy = Math.max(0, dy);
      paint(() => {
        place({ fy: d.dy }, 0);
        hint(d.dy > PULL_LIST ? 'Let go: back to the list' : d.dy > PULL_CARD ? 'Let go: back to the card · pull more for the list' : '');
      });
      return true;
    }
    if (d.mode === 'x') {
      const edge = (dx > 0 && at === 0) || (dx < 0 && at === n - 1);
      d.dx = edge ? dx / 3.5 : dx;
      paint(() => place({ dx: d.dx }, 0));
      return true;
    }
    if (d.mode === 'y') {
      /* the further it goes, the harder it pulls (a soft rubber band) */
      d.dy = Math.max(0, dy) < 220 ? Math.max(0, dy) : 220 + (dy - 220) * 0.35;
      paint(() => {
        place({ dy: d.dy }, 0);
        hint(d.dy > PULL_CLOSE ? 'Let go: back to the list' : '');
      });
      return true;
    }
    return false;
  };
  const finish = () => {
    const d = g.current;
    g.current = null;
    cancelAnimationFrame(raf.current);
    hint('');
    if (!d || !d.mode || d.mode === 'scroll') return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    /* a flick counts as much as a long drag: how far it went, or how fast */
    const { vx, vy } = speed(d);
    if (d.mode === 'y') {
      if (d.dy > PULL_CLOSE || (vy > 0.6 && d.dy > 24)) shut(Math.max(220, OUT_MS - vy * 60));
      else place({}, glideFor(vy));
      return;
    }
    if (d.mode === 'photo') {
      const n2 = Number(d.strip.dataset.n) || 1;
      const flick = Math.abs(vx) > 0.45 && Math.abs(d.dx) > 18 && Math.sign(vx) === Math.sign(d.dx);
      const far = Math.abs(d.dx) > Math.min(90, w * 0.2) || flick;
      const to = far ? Math.max(0, Math.min(n2 - 1, d.k + (d.dx < 0 ? 1 : -1))) : d.k;
      d.strip.style.transition = `transform ${glideFor(vx)}ms ${GLIDE}`;
      d.strip.style.transform = `translate3d(${-to * 100}%, 0, 0)`;
      if (to !== d.k) onPhotoStep?.(cur.id, to);
      return;
    }
    if (d.mode === 'unfull') {
      if (d.dy > PULL_LIST || (vy > 1.2 && d.dy > 90)) shut(Math.max(220, OUT_MS - vy * 50)); /* a long pull (or a hard flick): the list */
      else if (d.dy > PULL_CARD || (vy > 0.45 && d.dy > 14)) {
        nextMs.current = glideFor(vy);
        onUnfull?.();
      } else place({}, glideFor(vy));
      return;
    }
    const flick = Math.abs(vx) > 0.45 && Math.abs(d.dx) > 24 && Math.sign(vx) === Math.sign(d.dx);
    const far = Math.abs(d.dx) > w * 0.16 || flick;
    const ms = glideFor(vx);
    if (far && d.dx < 0 && at < n - 1) {
      nextMs.current = ms;
      onIndex(at + 1);
    } else if (far && d.dx > 0 && at > 0) {
      nextMs.current = ms;
      onIndex(at - 1);
    } else place({}, ms);
  };

  /* touch: listeners of our own (a pull must be able to stop the page's scroll) */
  useEffect(() => {
    const root = rootRef.current;
    if (!open || !root) return undefined;
    const start = (e) => {
      if (e.touches.length > 1) {
        /* two fingers: a pinch on the photo, never a card drag */
        g.current = null;
        return;
      }
      const t = e.touches[0];
      begin(t.clientX, t.clientY, e.target);
    };
    const move = (e) => {
      if (e.touches.length > 1) {
        if (g.current?.mode === 'x' || g.current?.mode === 'y') place({}, MS);
        g.current = null;
        return;
      }
      const t = e.touches[0];
      if (follow(t.clientX, t.clientY)) e.preventDefault();
    };
    const end = () => finish();
    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', end);
    return () => {
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', end);
    };
  });

  if (!open || !cur || !box || typeof document === 'undefined') return null;

  /* the mouse: drag like a finger */
  const onPointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    begin(e.clientX, e.clientY, e.target);
    if (g.current) g.current.pid = e.pointerId;
  };
  const onPointerMove = (e) => {
    if (e.pointerType !== 'mouse' || !g.current) return;
    if (follow(e.clientX, e.clientY)) {
      e.preventDefault();
      if (!g.current.cap) {
        g.current.cap = true;
        try {
          rootRef.current?.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
      }
    }
  };
  const onPointerUp = (e) => {
    if (e.pointerType !== 'mouse') return;
    finish();
  };

  /* a mouse wheel or trackpad: scrolling up at the card's top pulls it a little (a rubber band) and, past the mark, it
     goes back into the list; sideways scrolling moves between cards */
  const onWheel = (e) => {
    if (closing || overlay || e.defaultPrevented) return; /* the photo zoomed with it */
    const wh = wheel.current;
    const el = scrolls.current[cur.id];
    const calm = Date.now() - wh.calm > 450;
    if (!zoomed && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2) {
      wh.side += e.deltaX;
      if (calm && wh.side > 70 && at < n - 1) {
        wh.side = 0;
        onIndex(at + 1);
      } else if (calm && wh.side < -70 && at > 0) {
        wh.side = 0;
        onIndex(at - 1);
      }
    } else if (full && el && el.scrollTop <= 0 && e.deltaY < 0 && calm) {
      wh.pull += -e.deltaY;
      if (wh.pull > 420) {
        wh.pull = 0;
        shut();
        return;
      }
      place({ fy: Math.min(wh.pull * 0.5, PULL_LIST + 40) }, 0);
      hint(wh.pull > 300 ? 'Back to the list' : wh.pull > 120 ? 'Back to the card · keep going for the list' : '');
    } else if (el && el.scrollTop <= 0 && e.deltaY < 0 && !zoomed && calm) {
      wh.pull += -e.deltaY;
      if (wh.pull > WHEEL_CLOSE) {
        wh.pull = 0;
        shut();
        return;
      }
      place({ dy: Math.min(wh.pull * 0.4, 70) }, 0);
    }
    clearTimeout(wh.t);
    wh.t = setTimeout(() => {
      const pulled = wh.pull;
      wh.pull = 0;
      wh.side = 0;
      hint('');
      if (!pulled || closing) return;
      if (full && pulled > 120) onUnfull?.(); /* stopped in between: back to the card */
      else place({}, MS);
    }, 160);
  };
  const onScroll = (id) => (e) => {
    if (id !== cur.id || closing) return;
    const t = e.currentTarget.scrollTop;
    if (!zoom && t > 14) setZoom(true);
    else if (zoom && t <= 2) {
      setZoom(false);
      wheel.current.calm = Date.now();
      onTop?.();
    }
  };

  return createPortal(
    <div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={title(cur)}
      className="fixed z-[900] touch-pan-y select-none overflow-hidden outline-none"
      /* 7 Dec 2026 · focus moving to a button on a side card makes the browser scroll this clipped room sideways (the
         cards then sit off-centre): the room never scrolls — the cards' own transforms are their places */
      onScroll={(ev) => {
        const r = ev.currentTarget;
        if (r.scrollLeft || r.scrollTop) {
          r.scrollLeft = 0;
          r.scrollTop = 0;
        }
      }}
      style={{ top: box.top, left: box.left, width: roomW, height: roomH, '--peek-h': `${h}px`, ...(z != null ? { zIndex: z } : null) }}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      {/* the dark veil over the list (lighter as the card is pulled down, so the list shows through) */}
      <div ref={veilRef} aria-hidden="true" className="absolute inset-0 bg-[#1c1e23]/90 backdrop-blur-[2px]" style={{ opacity: 0 }} onClick={shut} />
      <div className="pointer-events-none absolute [&>section]:pointer-events-auto" style={{ left: ox, top: oy, width: w, height: h }}>
      {shown.map((i) => {
        const e = entries[i];
        const me = i === at;
        const b = bar ? bar(e, me) : null;
        return (
          <section
            key={e.id}
            ref={(el) => {
              if (el) cards.current[e.id] = el;
              else delete cards.current[e.id];
            }}
            aria-hidden={!me}
            data-scrolled={me && zoomed && !full ? 'true' : undefined}
            /* 7 Dec 2026 fix · a card beside the one shown is one tap target: the tap brings it to the middle, and nothing
               on it (Approve, Send, ×) acts — the click is stopped before it reaches its buttons */
            onClickCapture={
              me
                ? undefined
                : (ev) => {
                    ev.stopPropagation();
                    ev.preventDefault();
                    onIndex(i);
                  }
            }
            /* on a wide screen the ones beside are darker (still solid): the one in the middle is the one you're on */
            className={cx('group/peek absolute left-0 top-0 origin-top-left overflow-hidden bg-[#f3f5f9] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)] will-change-transform', !me && 'cursor-pointer', !me && wide ? 'brightness-[0.5] transition-[filter] duration-200' : '')}
            style={{ width: w, height: h, opacity: 0 }}
          >
            <div
              ref={(el) => {
                if (el) scrolls.current[e.id] = el;
                else delete scrolls.current[e.id];
              }}
              onScroll={onScroll(e.id)}
              className={cx(
                'h-full overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
                me ? 'overflow-y-auto' : 'pointer-events-none overflow-hidden',
              )}
            >
              {/* always a little taller than the card, so a short one can still be scrolled (and zoomed in) */}
              <div className="min-h-[calc(100%+72px)]">
                {/* 11 Dec 2026 (the user): no blank card under a short body -- the photo (PeekPhoto) takes the room left */}
                <div className="flex min-h-[var(--peek-h,700px)] flex-col [&>[data-peek-photo]]:grow">
                  {hero(e, me)}
                  <div className={cx('flex flex-col gap-2.5 px-3 pt-2.5', b ? 'pb-24' : 'pb-5')}>{body(e, me)}</div>
                </div>
              </div>
            </div>

            {/* pinned on top — at rest: round glass buttons over the photo; scrolled (or the photo open big): one slim
                solid bar (48px) with the name and where it is, nothing showing through it */}
            {(() => {
              const look = me && full ? 'dark' : me && zoomed ? 'solid' : 'glass';
              return (
                <div
                  className={cx(
                    'pointer-events-none absolute inset-x-0 top-0 flex h-12 items-center gap-2 px-2 transition-[background-color,border-color,box-shadow,height,padding] duration-200',
                    look === 'dark'
                      ? 'border-b border-white/10 bg-[#111317]'
                      : look === 'solid'
                        ? 'border-b border-line bg-surface shadow-[0_2px_10px_-6px_rgba(16,24,40,0.18)]'
                        : 'h-14 border-b border-transparent px-2.5 pt-1',
                  )}
                >
                  {closeRight ? null : (
                    <button type="button" tabIndex={me ? 0 : -1} aria-label="Close: back to the list" onClick={shut} className={peekBtn(look)}>
                      <Icon name="chevron-down" size="var(--fs-14, 14px)" />
                    </button>
                  )}
                  <span className={cx('flex min-w-0 flex-1 flex-col transition-opacity duration-200', look === 'glass' ? 'opacity-0' : 'opacity-100')}>
                    <span className={cx('truncate text-14 font-bold leading-5', look === 'dark' ? 'text-white' : 'text-heading')}>{title(e)}</span>
                    <span className={cx('text-11 leading-4 tabular-nums', look === 'dark' ? 'text-white/60' : 'text-ds-muted')}>
                      {i + 1} of {n}
                    </span>
                  </span>
                  <span className={cx('flex shrink-0 items-center gap-1.5', me ? 'pointer-events-auto' : '')}>{tools ? tools(e, me, look) : null}</span>
                  {/* closeRight: the ⌄ sits at the right corner instead (Doctor page, 16 Dec 2026). */}
                  {closeRight ? (
                    <button type="button" tabIndex={me ? 0 : -1} aria-label="Close: back to the list" onClick={shut} className={peekBtn(look)}>
                      <Icon name="chevron-down" size="var(--fs-14, 14px)" />
                    </button>
                  ) : null}
                </div>
              );
            })()}

            {/* the bottom bar: what it is, and the one thing to do */}
            {/* a card with nothing to do (bar(e) null): no empty bar */}
            {b ? <div className="absolute inset-x-0 bottom-0 border-t border-line bg-surface/95 px-3 py-2.5 backdrop-blur-xl">{b}</div> : null}
          </section>
        );
      })}
      </div>
      <span
        ref={hintRef}
        aria-live="polite"
        className="pointer-events-none absolute inset-x-0 top-3 z-10 mx-auto w-fit max-w-[90%] truncate rounded-full bg-black/70 px-3 py-1.5 text-12 font-semibold text-white opacity-0 shadow-lg backdrop-blur-md transition-opacity duration-150"
      />
      {overlay ? (
        <div data-peek-overlay className="absolute inset-0 z-20">
          {overlay}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
