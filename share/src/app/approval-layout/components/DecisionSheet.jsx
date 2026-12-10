'use client';

import { Sheet } from '@/design-system';
import { STATUS } from '../data/shape';
import { ApprovalChain } from './ApprovalChain';

/* One item, to look at and decide: the design system's Sheet — a bottom
   sheet on a phone, a side drawer on a desktop — with the chain at the top,
   the item's own content in the middle (a SLOT: whatever `children` the
   screen passes, the layout draws nothing of its own there), and the
   decision pinned in the footer when the item is waiting on the viewer. */

const NOT_YOURS = {
  [STATUS.CHAIN]: 'Still with a level below you. It comes to you when they approve it.',
  [STATUS.ABOVE]: 'You have approved it; it is with a level above you now.',
  [STATUS.DONE]: 'Approved. Nothing left to decide.',
  [STATUS.BAD]: 'Rejected. Rejecting is final.',
};

export function DecisionSheet({ item, status, steps, onClose, footer, children }) {
  return (
    <Sheet.Root open={item != null} onOpenChange={(o) => (o ? null : onClose())}>
      <Sheet.Popup surface="app">
        {item ? (
          <>
            <Sheet.Header>
              <Sheet.Title>{item.title}</Sheet.Title>
              {item.subtitle ? <Sheet.Description>{item.subtitle}</Sheet.Description> : null}
              <Sheet.Close />
            </Sheet.Header>
            <Sheet.Body className="flex flex-col gap-3">
              {steps.length > 1 ? <ApprovalChain steps={steps} /> : null}
              {item.reason && status === STATUS.BAD ? (
                <p className="rounded-lg bg-danger-wash px-3 py-2 text-12 text-danger-text">Reason: {item.reason}</p>
              ) : null}
              {children}
              {status !== STATUS.NEED ? <p className="text-12 text-ds-secondary">{NOT_YOURS[status]}</p> : null}
            </Sheet.Body>
            {status === STATUS.NEED && footer ? <Sheet.Footer>{footer}</Sheet.Footer> : null}
          </>
        ) : null}
      </Sheet.Popup>
    </Sheet.Root>
  );
}
