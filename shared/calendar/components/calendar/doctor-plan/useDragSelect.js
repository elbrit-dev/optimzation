import { useEffect, useRef, useState } from "react";

/* Hold a card, then drag up or down to pick every card the finger passes --
   the reference's tpWire. Holding (400 ms without moving) starts it; the first
   card's new state (picked or not) is painted over the whole run from it to
   wherever the finger is, on top of what was picked before. Near the top or
   bottom edge the list scrolls by itself, faster the closer the finger is.
   Lifting ends it, and the click that lift would make is swallowed so the
   card under the finger does not open.

   Cards carry data-dpkey; `order` is the keys in list order; `picked` is the
   key -> bool map and `setPicked` its setter. `bottomInset` is the height the
   selection bar covers at the bottom. `el` is the scrolling list element
   (from a callback ref: the sheet mounts its content after the first
   render, so a ref object would still be empty when this first runs).
   -> { dragging } */

const HOLD = 400;
const EDGE = 64;
const MAXV = 14;

export function useDragSelect(el, { order, picked, setPicked, bottomInset = 0, enabled = true }) {
  const [dragging, setDragging] = useState(false);
  // Latest values for the listeners, which are attached once.
  const live = useRef({});
  live.current = { order, picked, setPicked, bottomInset };

  useEffect(() => {
    if (!el || !enabled) return undefined;
    let drag = null;
    let pend = null;
    let hold = 0;
    let raf = 0;
    let ate = false;

    const keyAt = (x, y) => {
      const card = document.elementFromPoint(x, y)?.closest?.("[data-dpkey]");
      return card && el.contains(card) ? card.getAttribute("data-dpkey") : null;
    };
    const paint = () => {
      if (!drag) return;
      const k = keyAt(drag.x, drag.y);
      if (k) drag.last = k;
      const { order: keys, picked: now, setPicked: set } = live.current;
      const a = keys.indexOf(drag.anchor);
      const b = keys.indexOf(drag.last);
      if (a < 0 || b < 0) return;
      const next = { ...drag.base };
      for (let n = Math.min(a, b); n <= Math.max(a, b); n += 1) next[keys[n]] = drag.mode;
      if (keys.some((key) => !!now[key] !== !!next[key])) set(next);
    };
    const tick = () => {
      if (!drag) {
        raf = 0;
        return;
      }
      const r = el.getBoundingClientRect();
      const bottom = r.bottom - EDGE - live.current.bottomInset;
      let v = 0;
      if (drag.y < r.top + EDGE) v = -Math.ceil(MAXV * Math.min(1, (r.top + EDGE - drag.y) / EDGE));
      else if (drag.y > bottom) v = Math.ceil(MAXV * Math.min(1, (drag.y - bottom) / EDGE));
      if (v) {
        el.scrollTop += v;
        paint();
      }
      raf = requestAnimationFrame(tick);
    };
    const begin = (key, x, y) => {
      const now = live.current.picked;
      drag = { anchor: key, last: key, mode: !now[key], base: { ...now }, x, y };
      try {
        navigator.vibrate?.(12);
      } catch {
        /* no haptics */
      }
      setDragging(true);
      paint();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const end = () => {
      clearTimeout(hold);
      hold = 0;
      pend = null;
      if (drag) {
        drag = null;
        setDragging(false);
      }
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const down = (x, y, target) => {
      const card = target?.closest?.("[data-dpkey]");
      // The tick box and buttons inside a card keep their own tap.
      if (!card || target.closest("button")) return;
      const key = card.getAttribute("data-dpkey");
      pend = { x, y };
      clearTimeout(hold);
      hold = setTimeout(() => pend && begin(key, pend.x, pend.y), HOLD);
    };
    const move = (x, y) => {
      if (drag) {
        drag.x = x;
        drag.y = y;
        paint();
        return true;
      }
      if (pend && Math.hypot(x - pend.x, y - pend.y) > 10) {
        clearTimeout(hold);
        pend = null;
      }
      return false;
    };
    const up = () => {
      if (drag) ate = true;
      end();
      setTimeout(() => {
        ate = false;
      }, 0);
    };

    const ts = (e) => (e.touches.length === 1 ? down(e.touches[0].clientX, e.touches[0].clientY, e.target) : end());
    const tm = (e) => {
      const p = e.touches[0];
      if (p && move(p.clientX, p.clientY) && e.cancelable) e.preventDefault();
    };
    const md = (e) => e.button === 0 && down(e.clientX, e.clientY, e.target);
    const mm = (e) => move(e.clientX, e.clientY) && e.preventDefault();
    // No text selection, callout or context menu while holding or dragging.
    const block = (e) => (drag || pend) && e.preventDefault();
    const eat = (e) => {
      if (!ate) return;
      ate = false;
      e.stopPropagation();
      e.preventDefault();
    };

    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchmove", tm, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", end);
    el.addEventListener("mousedown", md);
    window.addEventListener("mousemove", mm);
    window.addEventListener("mouseup", up);
    el.addEventListener("contextmenu", block);
    el.addEventListener("selectstart", block);
    el.addEventListener("click", eat, true);
    return () => {
      end();
      el.removeEventListener("touchstart", ts);
      el.removeEventListener("touchmove", tm);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("mousedown", md);
      window.removeEventListener("mousemove", mm);
      window.removeEventListener("mouseup", up);
      el.removeEventListener("contextmenu", block);
      el.removeEventListener("selectstart", block);
      el.removeEventListener("click", eat, true);
    };
  }, [el, enabled]);

  return { dragging };
}
