'use client';

import { Icon, cx } from '@/design-system';
import { CHIP_LABELS } from '../data/shape';
import s from './look.module.css';

/* Narrow the list to one status. 2 Dec 2026 · as the settlement approvals
   artifact: a tag per status, each with its icon and its colour (Need you
   amber, In chain grey, AI flagged red, Approved green, Rejected red, All
   brand); the picked one fills with its colour. Which tags a screen shows is
   the caller's (`chips`). */
const LOOK = {
  all: [s.tAll, 'th-large'],
  need: [s.tNeed, 'flag'],
  chain: [s.tChain, 'clock'],
  above: [s.tAbove, 'arrow-up'],
  flag: [s.tFlag, 'exclamation-triangle'],
  done: [s.tDone, 'check'],
  bad: [s.tBad, 'times'],
};

export function StatusChips({ chips, counts, value, onChange }) {
  return (
    <div role="tablist" aria-label="Status" className={s.chips}>
      {chips.map((k) => {
        const [cls, icon] = LOOK[k] ?? [s.tAll, 'circle'];
        const label = CHIP_LABELS[k] ?? k;
        const n = counts[k] ?? 0;
        return (
          <button key={k} type="button" role="tab" aria-selected={value === k} aria-label={`${label} · ${n}`} className={cx(s.tag, cls)} onClick={() => onChange(k)}>
            <Icon name={icon} size="sm" />
            <b>{label}</b>
            <span className={s.tagN}>{n}</span>
          </button>
        );
      })}
    </div>
  );
}
