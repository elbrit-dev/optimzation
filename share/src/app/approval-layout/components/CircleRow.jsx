'use client';

import { useState } from 'react';
import { Avatar, CountBadge, Icon, Popover, cx } from '@/design-system';
import { ALL_LABELS, GROUP_ICONS, GROUP_LABELS, dayNumber } from '../data/shape';
import { MenuList } from './MenuList';

/* Who needs you, at a glance: one circle per team, person or day, each with
   how many wait on you; tap one to narrow everything under it.

   The first circle is ALL. It is drawn as the three groupings stacked, the one
   in use in front with the total — and it is also where the grouping is
   changed: tapping it opens By team / By person / By day. A one-grouping
   screen gets a plain "All" circle and no menu.

   Scrolls sideways like ChipRow (`.ds-scroll-x`); the half circle at the edge
   is what says "swipe". */

function GroupFace({ group, by }) {
  if (by === 'day') {
    return (
      <span
        className="ds-avatar text-14 font-bold"
        style={{ width: 'var(--ds-avatar-lg)', height: 'var(--ds-avatar-lg)', backgroundColor: 'var(--elbrit-blue)' }}
        aria-hidden="true"
      >
        {dayNumber(group.id)}
      </span>
    );
  }
  return <Avatar name={group.name} size="lg" aria-hidden="true" />;
}

function Pile({ groupBy, options, total }) {
  const behind = options.filter((k) => k !== groupBy);
  return (
    <span className="relative block h-12 w-16" aria-hidden="true">
      {behind.map((k, i) => (
        <span
          key={k}
          className="absolute top-2 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-sunken text-ds-muted"
          style={{ left: i * 12 }}
        >
          <Icon name={GROUP_ICONS[k]} size="sm" />
        </span>
      ))}
      <span className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center rounded-full bg-brand-fill text-on-brand shadow-hairline">
        <Icon name={GROUP_ICONS[groupBy]} />
      </span>
      <CountBadge value={total} tone="brand" className="absolute -right-1 -top-1" />
    </span>
  );
}

function needText(n) {
  return n ? `${n} need you` : 'all clear';
}

export function CircleRow({ groups, totalNeed, groupBy, groupByOptions, selected, onSelect, onGroupBy }) {
  const [menu, setMenu] = useState(false);
  const canRegroup = groupByOptions.length > 1;
  const allLabel = ALL_LABELS[groupBy] ?? 'All';

  const allInner = (
    <>
      {canRegroup ? (
        <Pile groupBy={groupBy} options={groupByOptions} total={totalNeed} />
      ) : (
        <span className="relative">
          <span
            className="ds-avatar text-13 font-bold"
            style={{ width: 'var(--ds-avatar-lg)', height: 'var(--ds-avatar-lg)', backgroundColor: 'var(--ds-text-heading)' }}
            aria-hidden="true"
          >
            All
          </span>
          <CountBadge value={totalNeed} tone="brand" className="absolute -right-1 -top-1" />
        </span>
      )}
      <span className="flex max-w-full items-center gap-0.5 truncate text-12 font-semibold text-brand-text">
        {allLabel}
        {canRegroup ? <Icon name="chevron-down" size="sm" /> : null}
      </span>
      <span className={cx('text-11 font-semibold', totalNeed ? 'text-pending-text' : 'text-approved-text')}>{needText(totalNeed)}</span>
    </>
  );

  const nodeClass = (on) =>
    cx('flex w-20 shrink-0 flex-col items-center gap-1 border-b-2 px-0.5 pb-2 pt-1', on ? 'border-brand' : 'border-transparent');

  return (
    <div role="tablist" aria-label={`${GROUP_LABELS[groupBy]}s`} className="ds-scroll-x -mx-1 flex gap-1 px-1">
      {canRegroup ? (
        <MenuList
          open={menu}
          onOpenChange={setMenu}
          label="Group by"
          value={groupBy}
          onPick={onGroupBy}
          items={groupByOptions.map((k) => ({ key: k, label: `By ${GROUP_LABELS[k].toLowerCase()}`, icon: GROUP_ICONS[k] }))}
          trigger={
            <Popover.Trigger
              role="tab"
              aria-selected={selected === 'all'}
              aria-label={`${allLabel}, ${needText(totalNeed)}. Change grouping`}
              className={nodeClass(selected === 'all')}
              onClick={() => onSelect('all')}
            >
              {allInner}
            </Popover.Trigger>
          }
        />
      ) : (
        <button type="button" role="tab" aria-selected={selected === 'all'} className={nodeClass(selected === 'all')} onClick={() => onSelect('all')}>
          {allInner}
        </button>
      )}

      {groups.map((g) => {
        const on = selected === g.id;
        const label = groupBy === 'person' ? g.name.split(/\s+/)[0] : g.name;
        return (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${g.name}, ${needText(g.counts.need)}`}
            className={nodeClass(on)}
            onClick={() => onSelect(on ? 'all' : g.id)}
          >
            <span className="relative">
              <GroupFace group={g} by={groupBy} />
              <CountBadge value={g.counts.need} tone="brand" className="absolute -right-1 -top-1" />
            </span>
            <span className="max-w-full truncate text-12 font-semibold text-heading">{label}</span>
            <span className={cx('text-11 font-semibold', g.counts.need ? 'text-pending-text' : 'text-approved-text')}>{needText(g.counts.need)}</span>
          </button>
        );
      })}
    </div>
  );
}
