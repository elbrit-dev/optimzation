'use client';

import { useEffect, useState } from 'react';
import { Button, Field, Icon } from '@/design-system';
import { ReasonPicker } from './ReasonPicker';

/* The same three actions at every level: Reject, Edit and approve, Approve.
   No send back — a rejection is final, so it always asks why first.

     decide   the three buttons
     reject   pick a reason (or Other, and say it), then Reject
     edit     change the fields the screen allows, then Save and approve

   Starts in `reject` when the row's quick Reject opened the sheet. */
/* reasonGroups: the item's reasons in groups (data/reasons.js); `reasons` (a flat list) still works */
/* onEditStart: the screen edits the item itself (the layout's `editor`) — Edit and approve just opens it */
export function DecisionFooter({ item, reasons = [], reasonGroups = null, editFields = [], startIn = 'decide', approveLabel = 'Approve', onApprove, onEditApprove, onEditStart = null, onReject }) {
  const [mode, setMode] = useState(startIn);
  const [pick, setPick] = useState(null);
  const [values, setValues] = useState({});
  useEffect(() => {
    setMode(startIn);
    setPick(null);
    setValues(Object.fromEntries(editFields.map((f) => [f.key, item?.[f.key] ?? ''])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, startIn]);

  if (mode === 'reject') {
    const groups = reasonGroups ?? (reasons.length ? [{ key: 'general', label: 'Reasons', reasons: reasons.map((t) => ({ text: t })) }] : []);
    const finalReason = (pick?.text || '').trim();
    return (
      <div className="flex flex-col gap-3">
        <p className="text-12 text-ds-secondary">Pick the reason. They see it. Rejecting is final: it is not sent back.</p>
        <ReasonPicker groups={groups} value={pick} onChange={setPick} />
        <div className="flex gap-2">
          <Button type="default" size="lg" onClick={() => setMode('decide')}>
            Back
          </Button>
          <Button type="primary" danger size="lg" block disabled={!finalReason} onClick={() => (pick?.question ? onReject(finalReason, { question: pick.question }) : onReject(finalReason))}>
            Reject
          </Button>
        </div>
      </div>
    );
  }

  if (mode === 'edit') {
    const changed = editFields.some((f) => String(values[f.key] ?? '') !== String(item?.[f.key] ?? ''));
    return (
      <div className="flex flex-col gap-3">
        {editFields.map((f) => (
          <Field
            key={f.key}
            size="app"
            label={f.label}
            type={f.type === 'number' ? 'number' : 'text'}
            inputMode={f.type === 'number' ? 'decimal' : undefined}
            value={values[f.key] ?? ''}
            onChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
          />
        ))}
        <div className="flex gap-2">
          <Button type="default" size="lg" onClick={() => setMode('decide')}>
            Back
          </Button>
          <Button
            type="primary"
            size="lg"
            block
            disabled={!changed}
            icon={<Icon name="check" />}
            onClick={() =>
              onEditApprove(
                Object.fromEntries(editFields.map((f) => [f.key, f.type === 'number' ? Number(values[f.key]) : values[f.key]])),
              )
            }
          >
            Save and approve
          </Button>
        </div>
      </div>
    );
  }

  /* never wider than its box: Reject | Edit and approve on one line, Approve full width under them
     (no edit: Reject and Approve side by side) */
  const canEdit = Boolean((editFields.length && onEditApprove) || onEditStart);
  return (
    <div className={canEdit ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-[auto_minmax(0,1fr)] gap-2'}>
      <Button type="default" danger size="lg" block={canEdit} onClick={() => setMode('reject')}>
        Reject
      </Button>
      {canEdit ? (
        <Button type="default" size="lg" block onClick={() => (onEditStart ? onEditStart() : setMode('edit'))}>
          Edit and approve
        </Button>
      ) : null}
      <Button type="primary" size="lg" block className={canEdit ? 'col-span-2' : ''} icon={<Icon name="check" />} onClick={onApprove}>
        {approveLabel}
      </Button>
    </div>
  );
}
