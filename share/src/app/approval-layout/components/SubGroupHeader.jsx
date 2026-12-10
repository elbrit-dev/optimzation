'use client';

import { useState } from 'react';
import { Icon, cx } from '@/design-system';
import { formatAmount } from '../data/shape';
import s from './look.module.css';

/* One slice of a group card — "COIMBATORE · 4 · 2 need you" — with an Approve
   for just that slice. 2 Dec 2026 · as the settlement approvals artifact: it
   opens and closes (open at first when something in it needs you), its chevron
   turns and its rows slide in. */
export function SubGroupHeader({ name, count, need, amount, showAmount, onApprove }) {
  return (
    <span className="flex w-full items-center justify-between gap-2">
      <span className="min-w-0 truncate">
        <b>{name}</b> · {count}
        {showAmount && amount ? ` · ${formatAmount(amount)}` : ''}
        {need ? <em> · {need} need you</em> : null}
      </span>
      {need && onApprove ? (
        <span
          role="button"
          tabIndex={0}
          className={cx(s.quick, s.quickSoft)}
          onClick={(e) => {
            e.stopPropagation();
            onApprove();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onApprove();
            }
          }}
        >
          <Icon name="check" size="sm" />
          Approve {need}
        </span>
      ) : null}
    </span>
  );
}

export function SubGroup({ name, count, need, amount, showAmount, onApprove, children }) {
  const [open, setOpen] = useState(need > 0);
  return (
    <div className={cx(s.subd, open && s.subOpen)}>
      <div className={s.sub}>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <Icon name="chevron-down" className={s.subChev} />
          <SubGroupHeader name={name} count={count} need={need} amount={amount} showAmount={showAmount} />
        </button>
        {need && onApprove ? (
          <button type="button" className={cx(s.quick, s.quickSoft)} onClick={onApprove}>
            <Icon name="check" size="sm" />
            Approve {need}
          </button>
        ) : null}
      </div>
      {open ? <div className={s.subRows}>{children}</div> : null}
    </div>
  );
}
