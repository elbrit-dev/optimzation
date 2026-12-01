'use client';

import { Icon } from '@/design-system';

/* The screen's first line: back, the title, and — when the approvals come a
   month at a time — the month with a step either way. The same header as
   Secondary Approval's, so the two screens read as one app. */
export function ApprovalHeader({ title, onBack, month }) {
  return (
    <header className="flex items-center gap-2">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex min-h-10 shrink-0 items-center text-heading transition-colors hover:text-brand-hover active:text-brand"
        >
          <Icon name="chevron-left" />
        </button>
      ) : null}
      <h1 className="min-w-0 flex-1 truncate text-16 font-semibold text-heading">{title}</h1>
      {month ? (
        <div className="flex shrink-0 items-center rounded-full bg-sunken" role="group" aria-label="Month">
          <button
            type="button"
            onClick={month.onPrev}
            disabled={!month.onPrev}
            aria-label="Previous month"
            className="flex h-8 w-8 items-center justify-center text-ds-secondary hover:text-brand-hover disabled:text-disabled"
          >
            <Icon name="chevron-left" size="sm" />
          </button>
          <span className="text-12 font-medium tabular-nums text-heading">{month.label}</span>
          <button
            type="button"
            onClick={month.onNext}
            disabled={!month.onNext}
            aria-label="Next month"
            className="flex h-8 w-8 items-center justify-center text-ds-secondary hover:text-brand-hover disabled:text-disabled"
          >
            <Icon name="chevron-right" size="sm" />
          </button>
        </div>
      ) : null}
    </header>
  );
}
