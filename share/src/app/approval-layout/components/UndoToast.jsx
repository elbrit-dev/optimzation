'use client';

import { Icon } from '@/design-system';

/* What just happened, with a way back. A decision waits behind this for a few
   seconds before it is sent; Undo puts everything back and sends nothing.
   Announced politely, never focus-stealing. */
export function UndoToast({ text, onUndo }) {
  if (!text) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-3 rounded-lg bg-heading px-3 py-2 text-12 font-medium text-on-brand shadow-pop"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon name="check-circle" size="sm" />
        <span className="truncate">{text}</span>
      </span>
      {onUndo ? (
        <button type="button" onClick={onUndo} className="min-h-9 shrink-0 px-1 font-semibold text-on-brand underline underline-offset-2 hover:opacity-80">
          Undo
        </button>
      ) : null}
    </div>
  );
}
