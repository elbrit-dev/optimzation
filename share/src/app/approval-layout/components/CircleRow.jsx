'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Icon, Popover, cx } from '@/design-system';
import { ALL_LABELS, GROUP_ICONS, GROUP_LABELS, dayNumber } from '../data/shape';
import { MenuList } from './MenuList';
import s from './look.module.css';
import { avStyle, initialsOf, reducedMotion } from './look';

/* Who needs you, at a glance: one circle per team, person or day, each with
   how many wait on you; tap one to narrow everything under it.

   2 Dec 2026 · as the settlement approvals artifact draws it: the first circle
   is ALL — the three groupings as a pile of 3D bubbles, the one in use in front
   (blue when ALL is picked) with the total. Tap it to pick ALL, tap again for
   By team / By person / By day; on a change the chosen bubble arcs up and over
   to the front and the old one dips behind (a spring). The picked circle gets a
   brand ring and a line under it. */

function needText(n) {
  return n ? `${n} need you` : 'all clear';
}
function statusOf(c) {
  if (c.need) return [s.stNeed, `${c.need} need you`];
  if (c.chain) return [s.stWait, `${c.chain} with team`];
  return [s.stOk, 'all approved'];
}

/* the pile, and its spring when the grouping changes (FLIP: where each bubble was → where it is now) */
function Pile({ groupBy, options, total }) {
  const refs = useRef({});
  const prev = useRef(null);
  const last = useRef(groupBy);
  /* drawn behind first, the one in use last (in front) */
  const order = [...options.filter((k) => k !== groupBy).reverse(), groupBy];
  useLayoutEffect(() => {
    const now = {};
    Object.entries(refs.current).forEach(([k, el]) => {
      if (el) now[k] = el.getBoundingClientRect();
    });
    const was = prev.current;
    const before = last.current;
    if (was && before !== groupBy && !reducedMotion()) {
      const spring = 'cubic-bezier(.34,1.56,.64,1)';
      Object.entries(refs.current).forEach(([k, el]) => {
        if (!el || !was[k] || !now[k] || typeof el.animate !== 'function') return;
        const dx = was[k].left - now[k].left;
        const dy = was[k].top - now[k].top;
        if (k === groupBy)
          el.animate([{ transform: `translate(${dx}px,${dy}px) scale(1)` }, { transform: `translate(${dx * 0.5}px,${dy - 26}px) scale(1.4)`, offset: 0.5 }, { transform: 'translate(0,0) scale(1.12)' }], { duration: 560, easing: spring });
        else if (k === before)
          el.animate([{ transform: `translate(${dx}px,${dy}px) scale(1.12)` }, { transform: `translate(${dx * 0.5}px,${dy + 18}px) scale(.8)`, offset: 0.5 }, { transform: 'translate(0,0) scale(1)' }], { duration: 560, easing: spring });
        else el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { duration: 420, easing: spring });
      });
    }
    prev.current = now;
    last.current = groupBy;
  });
  return (
    <span className={s.pile} aria-hidden="true">
      {order.map((k, i) => (
        <span
          key={k}
          ref={(el) => {
            refs.current[k] = el;
          }}
          className={cx(s.pav, k === groupBy && s.pavOn)}
          style={{ zIndex: i + 1 }}
        >
          <Icon name={GROUP_ICONS[k]} size="sm" />
        </span>
      ))}
      {total ? <span className={s.num}>{total}</span> : null}
    </span>
  );
}

export function CircleRow({ groups, totalNeed, totalChain = 0, groupBy, groupByOptions, selected, onSelect, onGroupBy }) {
  const [menu, setMenu] = useState(false);
  const canRegroup = groupByOptions.length > 1;
  const allLabel = ALL_LABELS[groupBy] ?? 'All';
  const [allCls, allTxt] = statusOf({ need: totalNeed, chain: totalChain });

  const allInner = (
    <>
      {canRegroup ? (
        <Pile groupBy={groupBy} options={groupByOptions} total={totalNeed} />
      ) : (
        <span className={s.av} style={{ backgroundColor: 'var(--ds-text-heading)' }} aria-hidden="true">
          All
          {totalNeed ? <span className={s.num}>{totalNeed}</span> : null}
        </span>
      )}
      <span className={s.nm}>
        {allLabel}
        {canRegroup ? <i className={s.caret} aria-hidden="true" /> : null}
      </span>
      <span className={cx(s.st, allCls)}>{allTxt}</span>
    </>
  );

  return (
    <div role="tablist" aria-label={`${GROUP_LABELS[groupBy]}s`} className={s.nodes}>
      {canRegroup ? (
        <MenuList
          open={menu}
          onOpenChange={(o) => {
            /* the first tap picks ALL; a tap while ALL is picked opens the grouping menu */
            if (o && selected !== 'all') {
              onSelect('all');
              return;
            }
            setMenu(o);
          }}
          label="Group by"
          value={groupBy}
          onPick={onGroupBy}
          popupClassName={s.menuPop}
          items={groupByOptions.map((k) => ({ key: k, label: `By ${GROUP_LABELS[k].toLowerCase()}`, icon: GROUP_ICONS[k] }))}
          trigger={
            <Popover.Trigger role="tab" aria-selected={selected === 'all'} aria-label={`${allLabel}, ${needText(totalNeed)}. Change grouping`} className={cx(s.node, s.allNode)}>
              {allInner}
            </Popover.Trigger>
          }
        />
      ) : (
        <button type="button" role="tab" aria-selected={selected === 'all'} className={cx(s.node, s.allNode)} onClick={() => onSelect('all')}>
          {allInner}
        </button>
      )}

      {groups.map((g) => {
        const on = selected === g.id;
        const label = groupBy === 'person' ? g.name.split(/\s+/)[0] : g.name;
        const [cls, txt] = statusOf(g.counts);
        return (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${g.name}, ${needText(g.counts.need)}`}
            className={s.node}
            onClick={() => onSelect(on ? 'all' : g.id)}
          >
            <span className={cx(s.av, groupBy === 'day' && s.day)} style={groupBy === 'day' ? undefined : avStyle(g.name)} aria-hidden="true">
              {groupBy === 'day' ? dayNumber(g.id) : initialsOf(g.name)}
              {g.counts.need ? <span className={s.num}>{g.counts.need}</span> : null}
            </span>
            <span className={s.nm}>{label}</span>
            <span className={cx(s.st, cls)}>{txt}</span>
          </button>
        );
      })}
    </div>
  );
}
