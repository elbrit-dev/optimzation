'use client';

import { Icon } from '@/design-system';
import { PinnedBar } from '@/app/secondary-entry/components/PinnedBar';
import { formatAmount } from '../data/shape';
import { UndoToast } from './UndoToast';
import s from './look.module.css';

/* Pinned to the bottom of the screen, so clearing what needs you is always
   one tap away: done of total, how many wait for you, and the one action —
   Approve all of them, or (when a screen has no bulk approve) Review them.
   The undo toast slides up on top of it.

   2 Dec 2026 · as the settlement approvals artifact: the left side is a button
   too ("show only what waits for me", `onInfo`), the action a big brand button
   with its soft glow.

   On Secondary Entry's PinnedBar — fixed and portalled, laid over the list's
   own box — for the reason given there: a sticky bar would sit at the end of
   a long list where nobody sees it. */
export function ApproveBar({ anchorRef, bottomGap, onHeight, counts, showAmount, action, toast, onUndo, onInfo, pinned = true, hidden = false }) {
  const wait = counts.need
    ? `${counts.need} waiting for you${showAmount && counts.needAmount ? ` · ${formatAmount(counts.needAmount)}` : ''}`
    : counts.chain
      ? `${counts.chain} still with managers below`
      : 'Nothing waiting for you';
  const info = (
    <>
      <strong className="truncate tabular-nums">
        {counts.done} of {counts.all} approved
      </strong>
      <span className="truncate tabular-nums">{wait}</span>
    </>
  );
  const bar = (
    <div className="flex flex-col gap-2">
      <UndoToast text={toast?.text} onUndo={onUndo} />
      <div className={s.abar} role="region" aria-label="Approve">
        {onInfo ? (
          <button type="button" className={s.binfo} onClick={onInfo} aria-label={`${counts.done} of ${counts.all} approved, ${wait}. Show only what waits for you`}>
            {info}
          </button>
        ) : (
          <span className={s.binfo}>{info}</span>
        )}
        <button type="button" className={s.bbtn} disabled={!action.count} onClick={action.onClick}>
          <Icon name="check" />
          {action.label} {action.count || ''}
        </button>
      </div>
    </div>
  );
  /* `pinned={false}` draws the bar in place — for a preview of the parts. */
  if (!pinned) return bar;
  /* 7 Dec 2026 · a screen's own card is open over the list: the bar steps aside */
  if (hidden) return null;
  return (
    <PinnedBar anchorRef={anchorRef} bottomGap={bottomGap} onHeight={onHeight}>
      {bar}
    </PinnedBar>
  );
}
