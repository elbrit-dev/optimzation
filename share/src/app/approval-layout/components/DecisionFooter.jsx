'use client';

import { useEffect, useState } from 'react';
import { Field, Icon, cx } from '@/design-system';
import { ReasonPicker } from './ReasonPicker';
import L from './look.module.css';

/* The same three actions at every level: Reject, Edit and approve, Approve.
   A rejection always asks why first. It is final, unless the item has `redo: { to }` (the screen's
   Reject and redo): then it goes back to `to` to redo, and the buttons say so, in amber.

     decide   the three buttons
     reject   pick a reason (or Other, and say it), then Reject
     edit     change the fields the screen allows, then Save and approve

   Starts in `reject` when the row's quick Reject opened the sheet. */
/* reasonGroups: the item's reasons in groups (data/reasons.js); `reasons` (a flat list) still works */
/* onEditStart: the screen edits the item itself (the layout's `editor`) — Edit and approve just opens it */
export function DecisionFooter({ item, reasons = [], reasonGroups = null, editFields = [], startIn = 'decide', approveLabel: approveLabelIn, editLabel = 'Edit and approve', onApprove, onEditApprove, onEditStart = null, onReject }) {
  const approveLabel = approveLabelIn || 'Approve';
  const [mode, setMode] = useState(startIn);
  const redo = item?.redo || null;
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
        <p className="text-12 text-ds-secondary">
          {redo ? `Pick the reason. It goes back to ${redo.to} to redo, and they see it.` : 'Pick the reason. They see it. Rejecting is final: it is not sent back.'}
        </p>
        <ReasonPicker groups={groups} value={pick} onChange={setPick} />
        <div className="flex gap-2">
          <button type="button" className={cx(L.sbtn, L.sGhost)} onClick={() => setMode('decide')}>
            Back
          </button>
          <button type="button" className={cx(L.sbtn, redo ? L.sWarn : L.sDanger, 'flex-1')} disabled={!finalReason} onClick={() => (pick?.question ? onReject(finalReason, { question: pick.question }) : onReject(finalReason))}>
            {redo ? <Icon name="replay" /> : null}
            {redo ? `Send back to ${redo.to}` : 'Reject'}
          </button>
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
          <button type="button" className={cx(L.sbtn, L.sGhost)} onClick={() => setMode('decide')}>
            Back
          </button>
          <button
            type="button"
            className={cx(L.sbtn, L.sPrimary, 'flex-1')}
            disabled={!changed}
            onClick={() =>
              onEditApprove(
                Object.fromEntries(editFields.map((f) => [f.key, f.type === 'number' ? Number(values[f.key]) : values[f.key]])),
              )
            }
          >
            <Icon name="check" />
            Save and approve
          </button>
        </div>
      </div>
    );
  }

  /* never wider than its box: Reject | Edit and approve on one line, Approve full width under them
     (no edit: Reject and Approve side by side) */
  const canEdit = Boolean((editFields.length && onEditApprove) || onEditStart);
  return (
    <div className={canEdit ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-[auto_minmax(0,1fr)] gap-2'}>
      <button type="button" className={cx(L.sbtn, redo ? L.sWarn : L.sDanger, 'min-w-0')} onClick={() => setMode('reject')} aria-label={redo ? `Reject and redo: send back to ${redo.to}` : 'Reject'}>
        {redo ? <Icon name="replay" /> : null}
        <span className="truncate">{redo ? `Redo → ${redo.to}` : 'Reject'}</span>
      </button>
      {canEdit ? (
        <button type="button" className={cx(L.sbtn, L.sDefault)} onClick={() => (onEditStart ? onEditStart() : setMode('edit'))}>
          {editLabel}
        </button>
      ) : null}
      <button type="button" className={cx(L.sbtn, L.sPrimary, canEdit ? 'col-span-2' : '')} onClick={onApprove}>
        <Icon name="check" />
        {approveLabel}
      </button>
    </div>
  );
}
