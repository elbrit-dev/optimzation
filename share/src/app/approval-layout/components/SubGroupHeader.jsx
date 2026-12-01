'use client';

import { Button, Icon } from '@/design-system';
import { formatAmount } from '../data/shape';

/* The line over one slice of a group card — "COIMBATORE · 4 · 2 need you" —
   with an Approve for just that slice. */
export function SubGroupHeader({ name, count, need, amount, showAmount, onApprove }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line-subtle bg-row-alt px-3 py-1.5">
      <span className="min-w-0 truncate text-11 text-ds-secondary">
        <b className="font-semibold uppercase tracking-wide text-heading">{name}</b> · {count}
        {showAmount && amount ? ` · ${formatAmount(amount)}` : ''}
        {need ? <span className="font-semibold text-pending-text"> · {need} need you</span> : null}
      </span>
      {need && onApprove ? (
        <Button type="default" size="sm" shape="round" icon={<Icon name="check" size="sm" />} onClick={onApprove}>
          Approve {need}
        </Button>
      ) : null}
    </div>
  );
}
