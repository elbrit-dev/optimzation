'use client';

import { Avatar, Button, Card, Icon, SegmentedControl, StackedBar, cx } from '@/design-system';
import { GROUP_LABELS, dayNumber, formatAmount } from '../data/shape';

/* One team, person or day, so a whole group can be approved at once. The head
   (who, how many, a small bar, how many need you) opens and closes the card.
   Open, it shows how to split it (Type / Team / Person / Day, never what the
   circles already group by), Approve all, and its slices — each a
   SubGroupHeader over its rows, passed in as children. */
export function GroupCard({
  group,
  groupBy,
  shownCount,
  open,
  onToggle,
  subBy,
  subs,
  onSubBy,
  approveAll,
  showAmount,
  children,
}) {
  const c = group.counts;
  const rest = Math.max(0, c.all - c.done - c.need - c.bad);
  const label = `${group.name}, ${c.need} need you`;

  return (
    <Card padding="none" className="overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={label}
        className="flex w-full items-center gap-3 px-3 py-3 text-left"
      >
        {groupBy === 'day' ? (
          <span
            className="ds-avatar text-13 font-bold"
            style={{ width: 'var(--ds-avatar-md)', height: 'var(--ds-avatar-md)', backgroundColor: 'var(--elbrit-blue)' }}
            aria-hidden="true"
          >
            {dayNumber(group.id)}
          </span>
        ) : (
          <Avatar name={group.name} size="md" aria-hidden="true" />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-14 font-semibold text-heading">{group.name}</span>
          <span className="truncate text-11 tabular-nums text-ds-secondary">
            {shownCount} of {c.all} · {c.need} need you{showAmount && c.amount ? ` · ${formatAmount(c.amount)}` : ''}
          </span>
          <StackedBar
            size="sm"
            segments={[
              { key: 'done', tone: 'success', value: c.done },
              { key: 'need', tone: 'warning', value: c.need },
              { key: 'bad', tone: 'danger', value: c.bad },
              { key: 'rest', tone: 'neutral', value: rest },
            ]}
          />
        </span>
        <span className={cx('text-20 font-bold tabular-nums', c.need ? 'text-danger-text' : 'text-approved-text')}>
          {c.need || <Icon name="check" />}
        </span>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size="sm" className="text-ds-muted" />
      </button>

      {open ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle px-3 py-2">
            <SegmentedControl
              shape="pill"
              ariaLabel={`Split ${group.name} by`}
              value={subBy}
              onChange={onSubBy}
              items={subs.map((k) => ({ id: k, label: GROUP_LABELS[k] }))}
            />
            {approveAll && approveAll.count ? (
              <Button type="primary" size="sm" shape="round" icon={<Icon name="check" size="sm" />} onClick={approveAll.onClick}>
                {approveAll.label} {approveAll.count}
              </Button>
            ) : null}
          </div>
          {children}
        </>
      ) : null}
    </Card>
  );
}
