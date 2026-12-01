'use client';

import { StatusPill } from '@/design-system';

/* Where the item sits in the chain and whose turn it is: one pill per level
   up to the one that ends it. Approved there in green, waiting there in
   amber (with "you" when that is the viewer), rejected there in red, not yet
   reached in grey. */

const TONE = { done: 'approved', now: 'pending', bad: 'rejected', wait: 'draft' };
const MARK = { done: 'Approved', now: 'Waiting', bad: 'Rejected', wait: 'Not yet' };

export function ApprovalChain({ steps }) {
  return (
    <ol aria-label="Approval chain" className="flex flex-wrap items-center gap-1.5 rounded-lg bg-sunken px-2.5 py-2">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          {i ? <span className="h-px w-2 bg-line-strong" aria-hidden="true" /> : null}
          <StatusPill status={TONE[s.state]} showDot={s.state !== 'wait'} title={`${s.name}: ${MARK[s.state]}`}>
            {s.key}
            {s.state === 'now' && s.you ? ' · you' : ''}
            {s.final && s.state === 'wait' ? ' · final' : ''}
          </StatusPill>
        </li>
      ))}
    </ol>
  );
}
