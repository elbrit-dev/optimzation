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
    /* 7 Dec 2026 · a word, not a pill: the row stays as short as Doctor and Date */
    <span className="inline-flex items-center gap-1 text-14 font-bold text-success">
      <Icon name="check" size="var(--fs-12, 12px)" />
      Found
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-14 font-bold text-danger-text">
        <Icon name="times" size="var(--fs-12, 12px)" />
        Not found
      </span>
      {anyway ? <span className="text-12 font-medium text-ds-secondary">· sent anyway</span> : null}
    </span>
  );
}

/* 7 Dec 2026 · A DOCTOR'S SEVERAL PRESCRIPTIONS: one more row, last, with the total of the medicine over all of them
   ("All 3 prescriptions · 19 × CALBRIT 60K", and "2 of 3 have it" when not all do). null for one prescription. */
export function rxTotalRow({ n, have, total, uncounted = 0, product }) {
  /* 7 Dec 2026 (user) · only when the Elbrit product is on at least one of them: no total of nothing */
  if (!n || n < 2 || !have) return null;
  /* 7 Dec 2026 (user) · A ROW LIKE THE OTHERS: a small "Total" over "CALBRIT 60K : 30", the same size as Doctor and Date */
  return {
    key: 'all',
    label: 'Total',
    ok: true /* a ✓ like the other rows (it only shows when the product is on one) */,
    value: (
      <span title={`${have} of ${n} prescriptions have it${uncounted ? ` · ${uncounted} not counted` : ''}`}>
        {product} : <span className="tabular-nums">{total}</span>
      </span>
    ),
  };
}

export function RxTable({ rows, label = 'The prescription', className = '' }) {
  return (
    <dl aria-label={label} className={cx('m-0 flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface', className)}>
      {rows.filter(Boolean).map((r) =>
        r.total ? (
          <div key={r.key} title={r.label} className="flex items-baseline gap-1.5 bg-sunken/70 px-3 py-2.5 text-14 leading-5">
            <dt className="shrink-0 font-bold text-heading">Total</dt>
            <span aria-hidden="true" className="text-ds-muted">:</span>
            <span className="min-w-0 truncate font-semibold text-heading">{r.product}</span>
            <span aria-hidden="true" className="text-ds-muted">:</span>
            <dd className="m-0 shrink-0 text-[18px] font-bold tabular-nums text-heading">{r.value}</dd>
          </div>
        ) : (
        <div key={r.key} className="flex items-start gap-2.5 px-3 py-2.5">
          <RxMark ok={r.ok} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <dt className="text-11 leading-4 text-ds-muted [overflow-wrap:anywhere]">{r.label}</dt>
            <dd className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-14 font-semibold leading-5 text-heading [overflow-wrap:anywhere]">{r.value}</dd>
            {r.foot ? <div className="mt-0.5 flex flex-col gap-1.5 text-11 leading-4">{r.foot}</div> : null}
          </div>
          {r.end ? <div className="shrink-0 self-center">{r.end}</div> : null}
        </div>
        ),
      )}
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

/* 7 Dec 2026 (user) · a prescription's count, in words: "Qty 6" (not "× 6") */
export function RxQty({ n }) {
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">Qty</span>
      <span className="text-[18px] font-bold tabular-nums text-heading">{n}</span>
    </span>
  );
}
