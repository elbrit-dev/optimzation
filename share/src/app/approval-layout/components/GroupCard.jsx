'use client';

import { Icon, cx } from '@/design-system';
import { GROUP_LABELS, dayNumber, formatAmount } from '../data/shape';
import s from './look.module.css';
import { avStyle, initialsOf } from './look';

/* One team, person or day, so a whole group can be approved at once.
   2 Dec 2026 · as the settlement approvals artifact: the head — its circle,
   name, "N of M · N need you", a thin bar (approved · needs you · rejected ·
   the rest) and the big number (red while something needs you) — opens and
   closes the card; the chevron turns. Open, a pill switch picks how to split it
   (Type / Team / Person / Day, never what the circles already group by) beside
   "Approve all N", and its slices (SubGroup) slide in. */
export function GroupCard({ group, groupBy, shownCount, open, onToggle, subBy, subs, onSubBy, approveAll, showAmount, children }) {
  const c = group.counts;
  const all = c.all || 0;
  const rest = Math.max(0, all - c.done - c.need - c.bad);
  const pct = (x) => (all ? `${(x / all) * 100}%` : '0%');
  return (
    <div className={s.g}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${group.name}, ${c.need} need you`} className={s.gh}>
        <span className="flex min-w-0 items-center gap-3">
          <span className={cx(s.gav, groupBy === 'day' && s.day)} style={groupBy === 'day' ? undefined : avStyle(group.name)} aria-hidden="true">
            {groupBy === 'day' ? dayNumber(group.id) : initialsOf(group.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className={s.ghName}>{group.name}</span>
            <span className={cx(s.ghSub, 'tabular-nums')}>
              {shownCount} of {all}
              {showAmount && c.amount ? ` · ${formatAmount(c.amount)}` : ''}
              {c.need ? ` · ${c.need} need you` : ''}
            </span>
            <span className={s.gbar} aria-hidden="true">
              <i className={s.segOk} style={{ width: pct(c.done) }} />
              <i className={s.segYou} style={{ width: pct(c.need) }} />
              <i className={s.segBad} style={{ width: pct(c.bad) }} />
              <i className={s.segRest} style={{ width: pct(rest), opacity: 0.35 }} />
            </span>
          </span>
        </span>
        <span className={cx(s.big, 'tabular-nums', c.need ? s.hot : s.ok)}>{c.need || <Icon name="check" />}</span>
        <Icon name="chevron-down" size="sm" className={cx(s.chev, open && s.chevOpen)} />
      </button>

      {open ? (
        <div className={s.rows}>
          <div className={s.gtool}>
            <div className={s.subsw} role="group" aria-label={`Split ${group.name} by`}>
              {subs.map((k) => (
                <button key={k} type="button" aria-pressed={subBy === k} onClick={() => onSubBy(k)}>
                  {GROUP_LABELS[k]}
                </button>
              ))}
            </div>
            {approveAll && approveAll.count ? (
              <button type="button" className={s.quick} onClick={approveAll.onClick}>
                <Icon name="check" size="sm" />
                {approveAll.label} {approveAll.count}
              </button>
            ) : null}
          </div>
          {children}
        </div>
      ) : null}
    </div>
  );
}
