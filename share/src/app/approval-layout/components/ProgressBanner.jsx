'use client';

import { formatAmount } from '../data/shape';
import s from './look.module.css';

/* Progress for what the circles have picked. 2 Dec 2026 · as the settlement
   approvals artifact: a blue banner — "N of M approved" and what needs you —
   over one bar (approved green · needs you amber · rejected red · the rest);
   the bar's parts grow into place. `mode="counts"` shows three plain counts. */
export function ProgressBanner({ counts, mode = 'bar', showAmount = false }) {
  const all = counts.all || 0;
  const rest = Math.max(0, all - counts.done - counts.need - counts.bad);
  const pct = (x) => (all ? `${(x / all) * 100}%` : '0%');
  const note = counts.need
    ? `${counts.need} need you${showAmount && counts.needAmount ? ` · ${formatAmount(counts.needAmount)}` : ''}`
    : counts.chain
      ? `${counts.chain} still with managers below`
      : 'Nothing waiting on you';
  return (
    <div className={s.banner} role="region" aria-label="Progress">
      <div className={s.bannerT}>
        <strong className="tabular-nums">
          {counts.done} of {all} approved
        </strong>
        <span className="tabular-nums">{note}</span>
      </div>
      {mode === 'bar' ? (
        <div className={s.bar} aria-hidden="true">
          <i className={s.segOk} style={{ width: pct(counts.done) }} />
          <i className={s.segYou} style={{ width: pct(counts.need) }} />
          <i className={s.segBad} style={{ width: pct(counts.bad) }} />
          <i className={s.segRest} style={{ width: pct(rest), opacity: 0.35 }} />
        </div>
      ) : (
        <div className="mt-2 flex gap-4 text-12 text-ds-secondary">
          <span>
            <b className="tabular-nums text-heading">{counts.done}</b> approved
          </span>
          <span>
            <b className="tabular-nums text-heading">{counts.need}</b> need you
          </span>
          <span>
            <b className="tabular-nums text-heading">{counts.bad}</b> rejected
          </span>
        </div>
      )}
    </div>
  );
}
