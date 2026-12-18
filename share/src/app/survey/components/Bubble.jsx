"use client";

/* one number in a bubble: red needs you, green is good news, amber ("open") only says how many there are */

import { cx } from "@/design-system";

export function Bubble({ b, className }) {
  if (!b) return null;
  return (
    <span
      role="img"
      aria-label={b.label}
      title={b.label}
      className={cx('pointer-events-none grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-none text-white tabular-nums ring-2 ring-surface', b.tone === 'red' ? 'bg-danger-fill' : b.tone === 'open' ? 'bg-[var(--team-going)] !text-[var(--status-pending)]' : 'bg-success', className)}
    >
      {b.n > 99 ? '99+' : b.n}
    </span>
  );
}
