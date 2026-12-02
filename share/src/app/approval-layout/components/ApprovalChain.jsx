'use client';

import { Icon, cx } from '@/design-system';
import s from './look.module.css';

/* Where the item sits in the chain and whose turn it is: one pill per level
   up to the one that ends it — approved there green with a tick, waiting there
   amber with a dot ("· you" when it is the viewer), rejected there red with a
   cross, not yet reached grey — joined by short lines. 2 Dec 2026 · as the
   settlement approvals artifact's chain line. */
const MARK = { done: 'Approved', now: 'Waiting', bad: 'Rejected', wait: 'Not yet' };
const CLS = { done: s.csDone, now: s.csNow, bad: s.csBad, wait: null };
const ICON = { done: 'check', now: 'circle-fill', bad: 'times', wait: null };

export function ApprovalChain({ steps }) {
  return (
    <ol aria-label="Approval chain" className={s.chainline}>
      {steps.map((st, i) => (
        <li key={st.key}>
          {i ? <span className={s.link} aria-hidden="true" /> : null}
          <span className={cx(s.cs, CLS[st.state])} title={`${st.name}: ${MARK[st.state]}`}>
            {ICON[st.state] ? <Icon name={ICON[st.state]} size="sm" /> : null}
            {st.key}
            {st.state === 'now' && st.you ? ' · you' : ''}
            {st.final && st.state === 'wait' ? ' · final' : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}
