'use client';

import { Button, Card, Icon } from '@/design-system';
import { PinnedBar } from '@/app/secondary-entry/components/PinnedBar';
import { formatAmount } from '../data/shape';
import { UndoToast } from './UndoToast';

/* Pinned to the bottom of the screen, so clearing what needs you is always
   one tap away: done of total, how many wait for you, and the one action —
   Approve all of them, or (when a screen has no bulk approve) Review them.
   The undo toast rides on top of it.

   On Secondary Entry's PinnedBar — fixed and portalled, laid over the list's
   own box — for the reason given there: a sticky bar would sit at the end of
   a long list where nobody sees it. */
export function ApproveBar({ anchorRef, bottomGap, onHeight, counts, showAmount, action, toast, onUndo, pinned = true }) {
  const bar = (
      <div className="flex flex-col gap-2">
        <UndoToast text={toast?.text} onUndo={onUndo} />
        <Card padding="app" className="flex items-center justify-between gap-3 shadow-pop" role="region" aria-label="Approve">
          <span className="flex min-w-0 flex-col">
            <strong className="truncate text-14 font-semibold tabular-nums text-heading">
              {counts.done} of {counts.all} approved
            </strong>
            <span className="truncate text-12 font-medium tabular-nums text-brand-text">
              {counts.need
                ? `${counts.need} waiting for you${showAmount && counts.needAmount ? ` · ${formatAmount(counts.needAmount)}` : ''}`
                : 'Nothing waiting for you'}
            </span>
          </span>
          <Button
            type="primary"
            size="lg"
            icon={<Icon name="check" />}
            disabled={!action.count}
            onClick={action.onClick}
            className="shrink-0"
          >
            {action.label} {action.count || ''}
          </Button>
        </Card>
      </div>
  );
  /* `pinned={false}` draws the bar in place — for a preview of the parts. */
  if (!pinned) return bar;
  return (
    <PinnedBar anchorRef={anchorRef} bottomGap={bottomGap} onHeight={onHeight}>
      {bar}
    </PinnedBar>
  );
}
