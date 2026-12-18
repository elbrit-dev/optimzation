"use client";

/* Primary's filter chips, the same wherever a list is cut (the people of a survey, the issues): one picked, the rest a tap away; what
   nobody is in is not offered. `dot`: the colour of a status. `news`: something new is in there (the bubble of the surveys: red, it
   needs you) */

import { useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/design-system";
import { Bubble } from "./Bubble";

export const FOCUS = "outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]";
export const Dot = ({ c, className }) => <i aria-hidden="true" className={cx("size-[7px] shrink-0 rounded-full", className)} style={{ background: c }} />;

/* more to the right than the screen shows: the last chip fades out there, so it reads as a row that slides, not as one cut off (18 Dec 2026) */
function useMore(ref) {
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const look = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    look();
    el.addEventListener("scroll", look, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", look);
      ro?.disconnect();
    };
  });
  return more;
}
export function Chips({ label, items, at, onPick, small = false, children }) {
  const ref = useRef(null);
  const more = useMore(ref);
  return (
    <div ref={ref} role="group" aria-label={label} className={cx("flex gap-1.5", small ? "shrink-0" : "shrink-0 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", more && "[mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)]")}>
      {items.map((v) => {
        const on = v.id === at;
        return (
          <button key={v.id} type="button" data-chip={v.id} aria-pressed={on} onClick={() => onPick(v.id)} className={cx("relative inline-flex shrink-0 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-12 font-medium outline-none transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-1.5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand", small ? "h-7 !px-2.5" : "h-8", on ? "border-heading bg-heading text-surface" : "border-[#d0d5dd] bg-surface text-heading hover:bg-sunken")}>
            {v.dot ? <Dot c={v.dot} /> : null}
            {v.label}
            <b className={cx("font-bold tabular-nums", on ? "text-surface" : "text-ds-secondary")}>{v.n}</b>
            {v.news ? <Bubble b={v.news} className="-mr-1 !ring-0" /> : null}
          </button>
        );
      })}
      {children}
    </div>
  );
}
