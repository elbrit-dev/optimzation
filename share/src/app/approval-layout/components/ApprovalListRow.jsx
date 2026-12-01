'use client';

import { Avatar, Icon, StatusPill, cx } from '@/design-system';
import { STATUS, formatAmount } from '../data/shape';

/* One item: who raised it, what it is, its AI note, and on the right its
   amount over either a quick Reject (when it is waiting on you) or where it
   is. Enough to decide from the list; tap it to open the sheet.

   The row and the quick Reject are SIBLINGS, never one inside the other — a
   button in a button is not a thing a browser keeps. */

const STATE_PILL = {
  [STATUS.DONE]: ['approved', 'Approved'],
  [STATUS.BAD]: ['rejected', 'Rejected'],
  [STATUS.CHAIN]: ['draft', null],
  [STATUS.ABOVE]: ['draft', 'Above you'],
};

export function ApprovalListRow({ item, status, levels, showAmount, onOpen, onReject }) {
  const need = status === STATUS.NEED;
  const [pillTone, pillText] = STATE_PILL[status] ?? [];
  const where = status === STATUS.CHAIN ? `With ${levels[item.level]?.key ?? 'a lower level'}` : pillText;

  return (
    <div className="flex items-center gap-2 border-t border-line-subtle px-3">
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left transition-colors hover:bg-brand-tint-weak"
      >
        <Avatar name={item.person.name} size="sm" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-13 font-semibold text-heading">
            {item.tag ? (
              <span className="mr-1.5 rounded-sm bg-sunken px-1 py-px align-middle text-10 font-bold tracking-wide text-ds-secondary">
                {item.tag}
              </span>
            ) : null}
            {item.title}
          </span>
          {item.subtitle ? <span className="truncate text-11 text-ds-secondary">{item.subtitle}</span> : null}
          {item.note ? (
            <span
              className={cx(
                'mt-0.5 flex items-start gap-1 text-11 font-medium',
                item.note.tone === 'danger' ? 'text-danger-text' : 'text-approved-text',
              )}
            >
              <Icon name={item.note.tone === 'danger' ? 'flag' : 'check-circle'} size="sm" className="mt-px shrink-0" />
              <span className="min-w-0">{item.note.text}</span>
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {showAmount && item.amount != null ? (
            <span className="text-13 font-semibold tabular-nums text-heading">{formatAmount(item.amount)}</span>
          ) : null}
          {!need && where ? (
            <StatusPill status={pillTone} showDot={false}>
              {where}
            </StatusPill>
          ) : null}
        </span>
      </button>
      {need && onReject ? (
        <button
          type="button"
          onClick={() => onReject(item.id)}
          aria-label={`Reject ${item.title}`}
          className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-danger-wash px-3 text-12 font-semibold text-danger-text transition-colors hover:bg-danger-border"
        >
          <Icon name="times" size="sm" />
          Reject
        </button>
      ) : null}
    </div>
  );
}
