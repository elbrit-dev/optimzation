'use client';

import { Icon, cx } from '@/design-system';

/* 7 Dec 2026 · ONE PRESCRIPTION, AS ONE TABLE — the same everywhere it shows (the rep's card, the approver's card,
   the approver's Edit): the medicine first, then Doctor, Date. Each row: a ✓ / ✕ mark, a small grey label over the value,
   an optional control on the right (Change, how many), an optional line under it. Rows split by hairlines.

       ✓  CALBRIT 60K                    − 3 +
          [✓ Found]
       ✓  Doctor                          Change
          Dr Sanjay Gupta
       ✓  Date on it
          28/11/2026

   A row: { key, label, ok (true ✓ · false ✕ · null —), value, end, foot } */
export function RxMark({ ok }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
        ok === true ? 'bg-success-wash text-success' : ok === false ? 'bg-danger-wash text-danger-text' : 'bg-sunken text-ds-muted',
      )}
    >
      <Icon name={ok === true ? 'check' : ok === false ? 'times' : 'minus'} size="var(--fs-10, 10px)" />
    </span>
  );
}

export function RxFound({ found, anyway = false }) {
  return found ? (
    <span className="inline-flex h-7 items-center gap-1 rounded-full bg-success-wash px-2.5 text-12 font-bold text-success">
      <Icon name="check" size="sm" />
      Found
    </span>
  ) : (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex h-7 items-center gap-1 rounded-full bg-danger-wash px-2.5 text-12 font-bold text-danger-text">
        <Icon name="times" size="sm" />
        Not found
      </span>
      {anyway ? <span className="text-12 font-medium text-ds-secondary">sent anyway</span> : null}
    </span>
  );
}

export function RxTable({ rows, label = 'The prescription', className = '' }) {
  return (
    <dl aria-label={label} className={cx('m-0 flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface', className)}>
      {rows.filter(Boolean).map((r) => (
        <div key={r.key} className="flex items-start gap-2.5 px-3 py-2.5">
          <RxMark ok={r.ok} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <dt className="text-11 leading-4 text-ds-muted [overflow-wrap:anywhere]">{r.label}</dt>
            <dd className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-14 font-semibold leading-5 text-heading [overflow-wrap:anywhere]">{r.value}</dd>
            {r.foot ? <div className="mt-0.5 flex flex-col gap-1.5 text-11 leading-4">{r.foot}</div> : null}
          </div>
          {r.end ? <div className="shrink-0 self-center">{r.end}</div> : null}
        </div>
      ))}
    </dl>
  );
}

/* 7 Dec 2026 · the approver's Edit: is the medicine on the photo — ONE switch, Found | Not found (no second link or
   undo: tapping the other side is the change, tapping back is the undo). Found opens the count; Not found, the asks. */
export function RxFoundSwitch({ found, onChange }) {
  const seg = (on, yes) =>
    cx(
      'inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 text-12 font-bold transition-[background-color,color,box-shadow] duration-150',
      on ? (yes ? 'bg-success text-white shadow-sm' : 'bg-danger-text text-white shadow-sm') : 'text-ds-secondary hover:text-heading',
    );
  return (
    <span role="radiogroup" aria-label="On the photo" className="inline-flex items-center gap-0.5 rounded-full border border-line bg-sunken p-0.5">
      <button type="button" role="radio" aria-checked={found} onClick={() => !found && onChange(true)} className={seg(found, true)}>
        <Icon name="check" size="var(--fs-10, 10px)" />
        Found
      </button>
      <button type="button" role="radio" aria-checked={!found} onClick={() => found && onChange(false)} className={seg(!found, false)}>
        <Icon name="times" size="var(--fs-10, 10px)" />
        Not found
      </button>
    </span>
  );
}

/* 7 Dec 2026 · a value changed from what the photo / the rep said: ONE small button that says what it was and puts it
   back ("↺ AI read 8") — the same up or down, the same on every level */
export function RxReset({ was, onReset }) {
  return (
    <button
      type="button"
      onClick={onReset}
      aria-label={`Put it back: ${was}`}
      className="inline-flex h-7 items-center gap-1.5 self-start rounded-full border border-warning-border bg-warning-wash px-2.5 text-12 font-semibold text-warning-text transition-[filter,transform] hover:brightness-95 active:scale-[0.97]"
    >
      <Icon name="replay" size="var(--fs-10, 10px)" />
      {was}
    </button>
  );
}

/* the approver's two asks on a photo the product isn't on */
export function RxAsks({ onAsk }) {
  if (!onAsk) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {[
        ['retake', 'camera', 'Ask to retake'],
        ['reupload', 'upload', 'Ask to reupload'],
      ].map(([k, icon, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onAsk(k)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-12 font-semibold text-heading hover:bg-sunken"
        >
          <Icon name={icon} size="sm" />
          {label}
        </button>
      ))}
    </span>
  );
}
