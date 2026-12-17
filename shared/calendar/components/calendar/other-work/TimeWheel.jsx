"use client";

import { useEffect, useRef } from "react";
import { HALVES, HOURS, MINUTES } from "@calendar/lib/calendar/otherWorkPlan";
import { cn } from "@calendar/lib/utils";

/* The reference's start-time wheel: hour, minute, am/pm, each a column that
   scrolls and snaps to the middle row. A tap on a row scrolls it there. */

const ROW = 44;
const calm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function Column({ items, index, onPick, label, aria }) {
  const box = useRef(null);
  const timer = useRef(null);

  // Seat the column on the value; again whenever the value changes elsewhere.
  useEffect(() => {
    const el = box.current;
    if (el && Math.abs(el.scrollTop - index * ROW) > 2) el.scrollTop = index * ROW;
  }, [index]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onScroll = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = box.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
      if (i !== index) onPick(i);
    }, 120);
  };

  return (
    <div
      ref={box}
      onScroll={onScroll}
      role="listbox"
      aria-label={label}
      className="relative z-10 h-[132px] snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <span className="block h-11" aria-hidden="true" />
      {items.map((item, i) => (
        <button
          key={item}
          type="button"
          role="option"
          aria-selected={i === index}
          aria-label={aria(i)}
          onClick={(e) => {
            e.currentTarget.parentNode.scrollTo({ top: i * ROW, behavior: calm() ? "auto" : "smooth" });
            onPick(i);
          }}
          className={cn(
            "block h-11 w-full snap-center text-center text-[20px] tabular-nums",
            i === index ? "font-semibold text-[#1b2559]" : "font-medium text-[#6b7280]"
          )}
        >
          {item}
        </button>
      ))}
      <span className="block h-11" aria-hidden="true" />
    </div>
  );
}

export default function TimeWheel({ value, onChange }) {
  return (
    <div className="relative h-[132px] overflow-hidden rounded-xl border border-[#e4e7ec] bg-white">
      <span className="pointer-events-none absolute inset-x-2 top-11 h-11 rounded-[10px] bg-[#eaf0ff]" aria-hidden="true" />
      <div className="relative grid h-[132px] grid-cols-[1fr_12px_1fr_1fr] items-center px-6">
        <Column
          items={HOURS.map(String)}
          index={HOURS.indexOf(value.h)}
          onPick={(i) => onChange({ ...value, h: HOURS[i] })}
          label="Hour"
          aria={(i) => `${HOURS[i]} o'clock`}
        />
        <span className="relative z-10 text-center text-[20px] font-semibold text-[#1b2559]" aria-hidden="true">
          :
        </span>
        <Column
          items={MINUTES.map((m) => String(m).padStart(2, "0"))}
          index={value.m}
          onPick={(i) => onChange({ ...value, m: MINUTES[i] })}
          label="Minutes"
          aria={(i) => `${MINUTES[i]} minutes`}
        />
        <Column
          items={HALVES}
          index={value.pm ? 1 : 0}
          onPick={(i) => onChange({ ...value, pm: i === 1 })}
          label="Morning or afternoon"
          aria={(i) => (i ? "Afternoon or evening" : "Morning")}
        />
      </div>
    </div>
  );
}
