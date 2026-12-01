'use client';

import { Card, StackedBar } from '@/design-system';
import { formatAmount } from '../data/shape';

/* Progress for what the circles have picked: done of total, what still needs
   you, and either one bar (approved · needs you · rejected · the rest) or the
   same as three plain counts. */
export function ProgressBanner({ counts, mode = 'bar', showAmount = false }) {
  const rest = Math.max(0, counts.all - counts.done - counts.need - counts.bad);
  return (
    <Card padding="app" className="flex flex-col gap-2" role="region" aria-label="Progress">
      <div className="flex items-baseline justify-between gap-2">
        <strong className="text-14 font-semibold tabular-nums text-brand-text">
          {counts.done} of {counts.all} approved
        </strong>
        <span className="text-right text-12 tabular-nums text-ds-secondary">
          {counts.need
            ? `${counts.need} need you${showAmount && counts.needAmount ? ` · ${formatAmount(counts.needAmount)}` : ''}`
            : 'Nothing waiting on you'}
        </span>
      </div>
      {mode === 'bar' ? (
        <StackedBar
          size="md"
          segments={[
            { key: 'done', label: 'Approved', tone: 'success', value: counts.done },
            { key: 'need', label: 'Needs you', tone: 'warning', value: counts.need },
            { key: 'bad', label: 'Rejected', tone: 'danger', value: counts.bad },
            { key: 'rest', label: 'Elsewhere in the chain', tone: 'neutral', value: rest },
          ]}
        />
      ) : (
        <div className="flex gap-4 text-12 text-ds-secondary">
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
    </Card>
  );
}
