import { useEffect, useLayoutEffect, useState } from "react";

/**
 * The doctor page's bottom sheets (Plan visit, the Inactivate confirm) say
 * how tall they are, so the Map view can lift its doctor card above them.
 * A sheet only counts while it sits at the bottom (a phone, under 768px);
 * the centred dialog on a computer reports 0.
 */
export const SHEET_EVENT = "elbrit-doctor-sheet";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

function send(h) {
  window.dispatchEvent(new CustomEvent(SHEET_EVENT, { detail: { h } }));
}

/** In a sheet: report its height while it is open, and 0 when it closes. */
export function useSheetPublish(ref) {
  useIso(() => {
    const el = ref.current;
    if (!el) return undefined;
    // offsetHeight, not the box on screen: the sheet slides up with a
    // transform, and the card should go straight to where it will rest.
    const read = () => send(window.innerWidth < 768 ? el.offsetHeight : 0);
    read();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    if (ro) ro.observe(el);
    window.addEventListener("resize", read);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", read);
      send(0);
    };
  }, [ref]);
}

/** In the Map view: the open sheet's height (0 when none is open). */
export function useSheetHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const on = (e) => setH(Math.max(0, Number(e.detail?.h) || 0));
    window.addEventListener(SHEET_EVENT, on);
    return () => window.removeEventListener(SHEET_EVENT, on);
  }, []);
  return h;
}
