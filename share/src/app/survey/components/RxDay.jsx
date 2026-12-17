'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, Popover, cx } from '@/design-system';

/* 17 Dec 2026 (user) · THE DATE ON A PRESCRIPTION — the app's own calendar, not the browser's: the date in words with a
   small "Change" beside it (as the doctor's), and a month of days to tap. A prescription can't be from a day that hasn't
   come, so those days are grey and the months after this one can't be opened.

     [28 Nov 2026]                    ✎ Change
        ┌ ‹  November 2026 ⌄  › ┐    tap the month: the months of a year, ‹ › then move by year
        │ M  T  W  T  F  S  S   │
        │ …        28  ·  ·     │    the date on it: filled · today: a ring · days to come: grey
        └ Clear           Today ┘

   value and onChange are yyyy-mm-dd ('' = none). today: the last day that can be picked (yyyy-mm-dd). */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const two = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${two(m + 1)}-${two(d)}`;
const localToday = () => {
  const d = new Date();
  return isoOf(d.getFullYear(), d.getMonth(), d.getDate());
};
const partsOf = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
};
/* "28 Nov 2026" */
export const rxDayWords = (iso) => {
  const p = partsOf(iso);
  return p && MONTHS[p.m] ? `${p.d} ${MONTHS[p.m].slice(0, 3)} ${p.y}` : '';
};
/* a day that hasn't come yet (the AI misread it, or it was picked before this) */
export const rxDayAhead = (iso, today = localToday()) => Boolean(partsOf(iso)) && iso > today;

const NAV =
  'grid size-10 shrink-0 place-items-center rounded-full text-heading transition-colors hover:bg-sunken disabled:cursor-default disabled:text-disabled disabled:hover:bg-transparent';
const FOOT = 'inline-flex h-10 items-center rounded-lg px-3 text-13 font-semibold transition-colors hover:bg-brand-tint-weak';

function Month({ value, today, onPick }) {
  const last = partsOf(today);
  const start = partsOf(value && value <= today ? value : today);
  const [at, setAt] = useState({ y: start.y, m: start.m });
  const [months, setMonths] = useState(false);
  const gridRef = useRef(null);
  const focusTo = useRef('');
  useEffect(() => {
    if (!focusTo.current) return;
    gridRef.current?.querySelector(`[data-day="${focusTo.current}"]`)?.focus();
    focusTo.current = '';
  }, [at]);
  const step = (n) => {
    const d = new Date(at.y, at.m + n, 1);
    setAt({ y: d.getFullYear(), m: d.getMonth() });
  };
  const lastMonth = at.y > last.y || (at.y === last.y && at.m >= last.m);
  const lastYear = at.y >= last.y;
  const lead = (new Date(at.y, at.m, 1).getDay() + 6) % 7; /* Monday first */
  const days = new Date(at.y, at.m + 1, 0).getDate();
  const inView = (iso) => iso.startsWith(`${at.y}-${two(at.m + 1)}-`);
  /* one day takes the Tab key: the date on it, else today, else the 1st */
  const tab = value && value <= today && inView(value) ? value : inView(today) ? today : isoOf(at.y, at.m, 1);
  const onKey = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const from = partsOf(e.target?.dataset?.day);
    if (!move || !from) return;
    e.preventDefault();
    const d = new Date(from.y, from.m, from.d + move);
    const iso = isoOf(d.getFullYear(), d.getMonth(), d.getDate());
    if (iso > today) return;
    if (inView(iso)) {
      gridRef.current?.querySelector(`[data-day="${iso}"]`)?.focus();
      return;
    }
    focusTo.current = iso;
    setAt({ y: d.getFullYear(), m: d.getMonth() });
  };
  return (
    <div className="w-[292px] max-w-full p-2">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => step(months ? -12 : -1)} aria-label={months ? 'The year before' : 'The month before'} className={NAV}>
          <Icon name="chevron-left" size="var(--fs-14, 14px)" />
        </button>
        <button
          type="button"
          onClick={() => setMonths((v) => !v)}
          aria-label={months ? `${at.y}. Back to the days` : `${MONTHS[at.m]} ${at.y}. Choose another month`}
          className="inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg text-14 font-bold text-heading transition-colors hover:bg-sunken"
        >
          <span aria-live="polite">{months ? at.y : `${MONTHS[at.m]} ${at.y}`}</span>
          <Icon name="chevron-down" size="var(--fs-10, 10px)" className={cx('text-ds-secondary transition-transform', months && 'rotate-180')} />
        </button>
        <button type="button" onClick={() => step(months ? 12 : 1)} disabled={months ? lastYear : lastMonth} aria-label={months ? 'The year after' : 'The month after'} className={NAV}>
          <Icon name="chevron-right" size="var(--fs-14, 14px)" />
        </button>
      </div>
      {months ? (
        <div className="grid grid-cols-3 gap-1.5 px-1 py-2">
          {MONTHS.map((name, i) => {
            const off = at.y > last.y || (at.y === last.y && i > last.m);
            const on = Boolean(value) && value.startsWith(`${at.y}-${two(i + 1)}-`);
            return (
              <button
                key={name}
                type="button"
                disabled={off}
                aria-pressed={on}
                aria-label={`${name} ${at.y}`}
                onClick={() => {
                  setAt({ y: at.y, m: i });
                  setMonths(false);
                }}
                className={cx(
                  'h-11 rounded-lg text-13 font-semibold transition-colors',
                  off ? 'cursor-default text-disabled' : on ? 'bg-brand-fill text-on-brand' : 'text-heading hover:bg-brand-tint-weak',
                )}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      ) : (
        <div ref={gridRef} onKeyDown={onKey} className="pb-1 pt-1">
          <div aria-hidden="true" className="grid grid-cols-7">
            {WEEK.map((d) => (
              <span key={d} className="grid h-7 place-items-center text-11 font-medium text-ds-muted">
                {d.slice(0, 2)}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {Array.from({ length: lead }, (_, i) => (
              <span key={`x${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const iso = isoOf(at.y, at.m, i + 1);
              const off = iso > today;
              const on = iso === value;
              return (
                <button
                  key={iso}
                  type="button"
                  data-day={iso}
                  disabled={off}
                  tabIndex={iso === tab ? 0 : -1}
                  aria-pressed={on}
                  aria-current={iso === today ? 'date' : undefined}
                  aria-label={`${i + 1} ${MONTHS[at.m]} ${at.y}`}
                  onClick={() => onPick(iso)}
                  className="group grid h-10 place-items-center outline-none disabled:cursor-default"
                >
                  <span
                    className={cx(
                      'grid size-9 place-items-center rounded-full text-13 tabular-nums transition-colors group-focus-visible:ring-2 group-focus-visible:ring-brand-fill group-focus-visible:ring-offset-1',
                      off
                        ? 'text-disabled'
                        : on
                          ? 'bg-brand-fill font-bold text-on-brand'
                          : iso === today
                            ? 'font-bold text-brand-text ring-1 ring-inset ring-brand-fill group-hover:bg-brand-tint-weak'
                            : 'font-medium text-heading group-hover:bg-brand-tint-weak',
                    )}
                  >
                    {i + 1}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="mt-1 flex items-center justify-between border-t border-line-subtle pt-1">
        {value ? (
          <button type="button" onClick={() => onPick('')} className={cx(FOOT, 'text-ds-secondary')}>
            Clear
          </button>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => onPick(today)} className={cx(FOOT, 'text-brand-text')}>
          Today
        </button>
      </div>
    </div>
  );
}

/* The small round button that opens it. The card under it is swiped and pulled: what happens on the calendar stays on
   the calendar (a portal's events still reach the card through React). */
export function RxDayPick({ value, onChange, today, label = 'Date on the prescription' }) {
  const [open, setOpen] = useState(false);
  const stop = (e) => e.stopPropagation();
  const words = rxDayWords(value);
  return (
    <Popover.Root open={open} onOpenChange={setOpen} backName="rx-day">
      <Popover.Trigger
        aria-label={words ? `${label}: ${words}. Change it` : `${label}: choose it`}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-12 font-semibold text-heading transition-[background-color,transform] hover:bg-sunken active:scale-[0.97]"
      >
        <Icon name="calendar" size="var(--fs-12, 12px)" />
        {words ? 'Change' : 'Choose date'}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner surface="app" side="bottom" align="end">
          <Popover.Popup aria-label={label}>
            <div onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onWheel={stop}>
              <Month
                value={value}
                today={today || localToday()}
                onPick={(iso) => {
                  setOpen(false);
                  onChange(iso);
                }}
              />
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* The table's row, the same for the rep and the approver. A date that can't be read as one is shown as written; one that
   hasn't come yet is a ✕ with what to do (it still sends: nobody is blocked). */
export function rxDayRow({ iso, text = '', today, onChange }) {
  const now = today || localToday();
  const ahead = rxDayAhead(iso, now);
  return {
    key: 't',
    label: 'Date on it',
    ok: Boolean(iso || text) && !ahead,
    value: rxDayWords(iso) || text || <span className="font-medium text-ds-muted">No date</span>,
    end: <RxDayPick value={iso} today={now} onChange={onChange} />,
    foot: ahead ? <span className="text-danger-text">This day hasn’t come yet. Choose the date on the photo.</span> : null,
  };
}
