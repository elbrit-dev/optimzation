'use client';

import { Icon } from '@/design-system';
import s from './look.module.css';

/* What just happened, with a way back. A decision waits behind this for a few
   seconds before it is sent; Undo puts everything back and sends nothing.
   Announced politely, never focus-stealing. 2 Dec 2026 · as the settlement
   approvals artifact: a dark pill with a green tick that slides up. */
export function UndoToast({ text, onUndo }) {
  if (!text) return null;
  return (
    <div key={text} role="status" aria-live="polite" className={s.toast}>
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon name="check" size="sm" />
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
