'use client';

import { Icon, cx } from '@/design-system';
import L from '@/app/approval-layout/components/look.module.css';

/* 4 Dec 2026 · THE CIRCLES AND THE STATUS TAGS of Settlement Approvals, for every survey's List.
 *
 *   NodeCircles — "All" first (a pile of glossy bubbles, blue when it is the one chosen), then a big coloured circle
 *   per doctor / record: its initials, a badge (what is left), the name, and a coloured line below ("3 left", "Sent
 *   back", "Submitted"). The chosen one gets a blue ring, a blue name and a blue underline.
 *
 *   StatusTags — the status filter: an icon and a count in the tag's colour; pressed, the tag fills.
 *
 * Layout only: the screen passes its items in and gets the choice back. */

const TONES = ['bg-[#a3520b]', 'bg-[#0e7490]', 'bg-[#92400e]', 'bg-[#c2410c]', 'bg-[#1d4ed8]', 'bg-[#0f766e]', 'bg-[#6d28d9]', 'bg-[#be123c]'];
/* a doctor's colour, always the same one */
export function docTone(k) {
  let h = 0;
  for (const ch of String(k ?? '')) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return TONES[h % TONES.length];
}

const LINE = { need: 'text-[#9a5b00]', ok: 'text-[#13713b]', bad: 'text-[#b42331]', wait: 'text-ds-muted', info: 'text-brand-text' };
const NODE = 'relative flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-[14px] border-b-[3px] px-1 pb-3 pt-1 transition-colors duration-150 hover:bg-surface disabled:opacity-50';
const NM = 'max-w-[92px] truncate text-center text-14 font-semibold leading-[1.2]';
const ST = 'max-w-[92px] truncate whitespace-nowrap text-center text-12 font-semibold leading-[1.2]';
const BADGE = 'absolute -right-1 -top-1 z-[5] grid h-[22px] min-w-[22px] place-items-center rounded-full bg-[#2563eb] px-1.5 text-12 font-bold tabular-nums text-white shadow-[0_0_0_2px_#fff]';

/* items: [{ key, label, short, initials, tone, badge, done, line, lineTone, disabled }]
   all: { label, line, lineTone, badge, faces: [initials] } · value: the chosen key, null = All */
export function NodeCircles({ items = [], value = null, onChange, all, ariaLabel = 'Doctors', stripRef }) {
  const allOn = value == null;
  const faces = (all?.faces?.length ? all.faces : ['?']).slice(0, 3);
  return (
    <div ref={stripRef} role="tablist" aria-label={ariaLabel} className="-mx-0.5 -mt-1 flex gap-1.5 overflow-x-auto px-0.5 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {all ? (
        <button type="button" role="tab" aria-selected={allOn} onClick={() => onChange?.(null)} className={cx(NODE, 'w-28', allOn ? 'border-b-[#2563eb]' : 'border-transparent')}>
          <span className="relative flex h-[60px] items-center rounded-full pl-0.5">
            {faces.map((f, i) => (
              <span key={`${f}${i}`} style={{ zIndex: i + 1 }} className={cx(L.pav, i === faces.length - 1 && L.pavOn, i === faces.length - 1 && allOn && L.pavSel)}>
                <span className="relative text-12 font-bold">{f}</span>
              </span>
            ))}
            {all.badge ? <span className={cx(BADGE, 'right-0')}>{all.badge}</span> : null}
          </span>
          <span className={cx(NM, allOn ? 'text-[#2563eb]' : 'text-heading')}>{all.label}</span>
          <span className={cx(ST, LINE[all.lineTone] || LINE.wait)}>{all.line}</span>
        </button>
      ) : null}
      {items.map((d) => {
        const on = value === d.key;
        return (
          <button
            key={d.key}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={d.disabled}
            aria-label={`${d.label}, ${d.line || ''}`}
            title={d.label}
            onClick={() => onChange?.(d.key)}
            className={cx(NODE, on ? 'border-b-[#2563eb]' : 'border-transparent')}
          >
            <span
              className={cx(
                'relative grid size-[60px] place-items-center rounded-full text-18 font-extrabold tracking-[-0.02em] text-white transition-shadow duration-200',
                d.tone || docTone(d.key),
                on && 'shadow-[0_0_0_3px_#fff,0_0_0_5px_#2563eb]',
              )}
            >
              {d.initials}
              {d.done ? (
                <span className="absolute -right-1 -top-1 z-[5] grid size-[22px] place-items-center rounded-full bg-[#16a34a] text-white shadow-[0_0_0_2px_#fff]">
                  <Icon name="check" size="var(--fs-10, 10px)" />
                </span>
              ) : d.badge ? (
                <span className={BADGE}>{d.badge > 99 ? '99+' : d.badge}</span>
              ) : null}
            </span>
            <span className={cx(NM, on ? 'text-[#2563eb]' : 'text-heading')}>{d.short || d.label}</span>
            <span className={cx(ST, LINE[d.lineTone] || LINE.wait)}>{d.line}</span>
          </button>
        );
      })}
    </div>
  );
}

/* the status tags' colours (Approvals' s-all / s-need / s-flag / s-below / s-done) */
const TAG = {
  blue: { on: 'border-[#1d4ed8] bg-[#1d4ed8]', ic: 'text-[#1d4ed8]', badge: 'bg-[#e4edff] text-[#1d4ed8]' },
  amber: { on: 'border-[#d97706] bg-[#d97706]', ic: 'text-[#d97706]', badge: 'bg-[#d97706] text-white' },
  rose: { on: 'border-[#b42331] bg-[#b42331]', ic: 'text-[#b42331]', badge: 'bg-[#fde8ea] text-[#b42331]' },
  slate: { on: 'border-[#64748b] bg-[#64748b]', ic: 'text-[#64748b]', badge: 'bg-[#eceff5] text-[#64748b]' },
  green: { on: 'border-[#16a34a] bg-[#16a34a]', ic: 'text-[#16a34a]', badge: 'bg-[#e3f6ea] text-[#16a34a]' },
};
/* tags: [{ id, label, icon, n, tone }] — only the ones with something in them show, and the first (All) always */
export function StatusTags({ tags = [], value, onChange, ariaLabel = 'Filter by status' }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tags
        .filter((x, i) => i === 0 || x.n)
        .map((x) => {
          const on = value === x.id;
          const t = TAG[x.tone] || TAG.blue;
          return (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-label={`${x.label}, ${x.n}`}
              onClick={() => onChange?.(x.id)}
              className={cx(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border pl-2 pr-2.5 transition-[background-color,border-color,color] duration-150',
                on ? cx(t.on, 'text-white') : 'border-line-strong bg-surface text-ds-secondary hover:bg-sunken',
              )}
            >
              <Icon name={x.icon} size="var(--fs-14, 14px)" className={on ? 'text-white' : t.ic} />
              <b className="whitespace-nowrap text-13 font-semibold">{x.label}</b>
              <span className={cx('grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-12 font-bold tabular-nums', on ? 'bg-white/25 text-white' : t.badge)}>{x.n}</span>
            </button>
          );
        })}
    </div>
  );
}
