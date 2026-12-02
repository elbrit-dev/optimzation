'use client';

import { Icon, cx } from '@/design-system';
import { STATUS, formatAmount } from '../data/shape';
import s from './look.module.css';
import { avStyle, initialsOf } from './look';

/* One item: who raised it, what it is, its AI note, and on the right its
   amount over either a quick Reject (when it is waiting on you) or where it
   is. Enough to decide from the list; tap it to open the sheet.

   2 Dec 2026 · as the settlement approvals artifact: the person's coloured
   circle, the title with its tag (CARD, CASH …), the line under it, the AI note
   with a flag (amber, red when it is a problem), and a red Reject pill.

   The row and the quick Reject are SIBLINGS, never one inside the other — a
   button in a button is not a thing a browser keeps. */

const STATE = {
  [STATUS.DONE]: ['text-approved-text', 'Approved'],
  [STATUS.BAD]: ['text-rejected-text', 'Rejected'],
  [STATUS.CHAIN]: ['text-ds-muted', null],
  [STATUS.ABOVE]: ['text-ds-muted', 'Above you'],
};

export function ApprovalListRow({ item, status, levels, showAmount, onOpen, onReject }) {
  const need = status === STATUS.NEED;
  const [stCls, stText] = STATE[status] ?? [];
  const where = status === STATUS.CHAIN ? `With ${levels[item.level]?.key ?? 'a lower level'}` : stText;
  const tone = item.note?.tone;

  return (
    <div className={s.brow}>
      <button type="button" onClick={() => onOpen(item.id)} className={s.browBtn}>
        <span className={s.bav} style={avStyle(item.person.name)} aria-hidden="true">
          {initialsOf(item.person.name)}
        </span>
        <span className="min-w-0">
          <span className={s.bt}>
            {item.tag ? <span className={s.src}>{item.tag}</span> : null}
            {item.title}
          </span>
          {item.subtitle ? <span className={s.bs}>{item.subtitle}</span> : null}
          {item.note ? (
            <span className={cx(s.ai, tone === 'danger' ? s.aiBad : tone === 'success' ? s.aiOk : null)}>
              <Icon name={tone === 'danger' ? 'flag' : tone === 'success' ? 'check-circle' : 'info-circle'} size="sm" />
              <span className="min-w-0">{item.note.text}</span>
            </span>
          ) : null}
        </span>
        <span className={s.br}>
          {showAmount && item.amount != null ? <b className="tabular-nums">{formatAmount(item.amount)}</b> : null}
          {need ? (onReject ? null : <small className="text-pending-text">Needs you</small>) : where ? <small className={stCls}>{where}</small> : null}
        </span>
      </button>
      {need && onReject ? (
        <button type="button" onClick={() => onReject(item.id)} aria-label={item.redo ? `Reject and redo ${item.title}: back to ${item.redo.to}` : `Reject ${item.title}`} className={cx(s.rej, item.redo ? s.rejWarn : null)}>
          <Icon name={item.redo ? 'replay' : 'times'} size="sm" />
          {item.redo ? 'Redo' : 'Reject'}
        </button>
      ) : null}
    </div>
  );
}
