'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Icon, StatusPill, cx } from '@/design-system';
import { reviewFile } from '../data/shape';
import { AiCheck, ReadAnswer } from './QuestionCard';
import { CircleBadge } from './RecordTabs';

/* 26 Nov 2026 · SURVEY STUDIO — the approver's "To approve" queue (survey_approval), as the Studio's Approver preview:
 *   progress (approved of all) · how many the AI approved · one tab per team member (most waiting first) · that
 *   person's card with "Approve all N" · each answer: what it is about, when, Clerk (with the AI's reason) or
 *   Waiting, the first answer (all of them on tap) · Return (with a reason the rep sees) / Approve.
 * A returned answer goes back to the rep as a to-do. Survey Managers see everyone's (head office on the approver's behalf). */

/* 27 Nov 2026 · when it was sent, as the artifact's queue says it: "Today 10:12", "Yesterday", "3 days ago" */
export function whenText(at, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(at || ''));
  if (!m) return at || '';
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const n = Math.round((today - day) / 86400000);
  if (n <= 0) return m[4] ? `Today ${m[4]}:${m[5]}` : 'Today';
  if (n === 1) return 'Yesterday';
  return `${n} days ago`;
}

export function useApprovals(api, enabled = true) {
  const [state, setState] = useState({ loaded: false, items: [], done: [], all: 0, err: '' });
  const load = useCallback(async () => {
    if (!enabled || typeof api?.approval !== 'function') return;
    try {
      const [p, d] = await Promise.all([api.approval({ action: 'list', which: 'pending' }), api.approval({ action: 'list', which: 'done' })]);
      setState({ loaded: true, items: p?.items ?? [], done: d?.items ?? [], all: p?.all ?? 0, err: '' });
    } catch (e) {
      setState((s) => ({ ...s, loaded: true, err: e?.message || 'Couldn’t load the approvals.' }));
    }
  }, [api, enabled]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load };
}

/* the circle on the home strip — only for an approver with something waiting or already decided */
export function approveTile(ap, { hrefBase = '/survey' } = {}) {
  if (!ap?.loaded || (!ap.items.length && !ap.done.length)) return null;
  const n = ap.items.length;
  return {
    id: 'survey-approve',
    label: 'To approve',
    href: `${hrefBase}/approve`,
    icon: 'verified',
    statusIcon: n ? 'clock' : 'check-square',
    statusTone: n ? undefined : 'success',
    iconTone: n ? undefined : 'success',
    caption: n ? 'Answers' : 'Done',
    captionTone: n ? 'danger' : 'success',
    ...(n ? { count: n, countTone: 'danger' } : {}),
    segments: n ? [{ key: 'left', value: n, tone: 'danger', label: 'To approve' }] : [{ key: 'done', value: 1, tone: 'success', label: 'All approved' }],
    ariaLabel: n ? `To approve: ${n} answer${n === 1 ? '' : 's'} from your team` : 'To approve: all done',
  };
}

const first = (n) => String(n || '').split(' ')[0];
const initials = (n) =>
  String(n || '?')
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
const AV = ['#9333ea', '#5fbdbd', '#d97706'];
/* "{#lead_name}'s clinic" → "Dr A K Jaiswal's clinic" */
const fillLabel = (t, sub) => String(t || '').replace(/\{#\s*(\w+)\s*\}/g, (m, k) => (/name/i.test(k) && sub?.label ? sub.label : '…'));

/* 29 Nov 2026 · THE AI CHECK ON THE APPROVER'S CARD: each checked file of the answer, as the rep saw it — the heading
   checks, the Elbrit lines (pinned heading row and product column), the rep's corrections in yellow, the lines removed.
   The reads are fetched when the card shows (one call per answer, kept for the session). */
const readsOf = new Map();
function AiReview({ api, it }) {
  const [reads, setReads] = useState(() => readsOf.get(it.response) || null);
  /* [the read's key, the file, where it is]: a file question (its id), or a file inside a Repeated group's entry
     (`group.field`, as the ERP keeps its reads) — named "Entry 2 · Statement" */
  const isFile = (x) => x && typeof x === 'object' && x.url;
  const files = (it.answers || []).flatMap((a) => {
    if (a.type === 'repeat' && Array.isArray(a.answer)) {
      const kids = Array.isArray(a.fields) ? a.fields : [];
      return a.answer.flatMap((rw, n) =>
        rw && typeof rw === 'object'
          ? Object.entries(rw).flatMap(([kid, v]) => {
              const k = kids.find((x) => x && x.id === kid);
              return Array.isArray(v) ? v.filter(isFile).map((x) => [`${a.id}.${kid}`, x, `${a.answer.length > 1 ? `Entry ${n + 1} · ` : ''}${k?.label || ''}`.replace(/ · $/, '')]) : [];
            })
          : [],
      );
    }
    return Array.isArray(a.answer) ? a.answer.filter(isFile).map((x) => [a.id, x, '']) : [];
  });
  const want = files.length > 0;
  useEffect(() => {
    if (!want || reads || typeof api?.approval !== 'function') return undefined;
    let gone = false;
    Promise.resolve(api.approval({ action: 'reads', response: it.response }))
      .then((m) => {
        const r = (m && m.reads) || {};
        readsOf.set(it.response, r);
        if (!gone) setReads(r);
      })
      .catch(() => !gone && setReads({}));
    return () => {
      gone = true;
    };
  }, [api, it.response, want, reads]);
  if (!want) return null;
  if (!reads)
    return (
      <p role="status" className="flex items-center gap-1.5 text-12 text-ds-muted">
        <Icon name="spinner pi-spin" size="sm" />
        Loading the AI check…
      </p>
    );
  const shown = files.map(([key, x, where]) => [key, where, reviewFile(x, reads[key]?.[x.url]) || { url: x.url, name: x.name, plain: 1 }]);
  if (!shown.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {shown.map(([key, where, f]) => (
        <div key={`${key}|${f.url}`} className="flex min-w-0 flex-col gap-1.5">
          {where ? <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">{where}</span> : null}
          <span className="flex min-w-0 items-center gap-1.5 text-12 font-semibold text-heading">
            <Icon name={/\.pdf$/i.test(f.name || f.url) ? 'file-pdf' : 'image'} size="sm" className="shrink-0 text-brand-text" />
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate hover:underline">
              {f.name || 'File'}
            </a>
          </span>
          {f.plain ? null : <AiCheck f={f} disabled review />}
        </div>
      ))}
    </div>
  );
}

/* 30 Nov 2026 · THE ANSWERS, AS THE SURVEY SHOWS A COMPLETED ONE: each question with its full answer — a place with its
   name, address and the pin to open, the visiting timings day by day, every entry of a group. Files come with their AI
   check (AiReview) below. */
function AnswerList({ it }) {
  const list = (it.answers || []).filter((a) => a && a.type !== 'file_upload');
  if (!list.length) return null;
  return (
    <div className="flex flex-col divide-y divide-line">
      {list.map((a, i) => (
        <div key={a.id || i} className="flex min-w-0 flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
          <p className="text-12 font-semibold text-ds-muted [overflow-wrap:anywhere]">{fillLabel(a.label, it.subject)}</p>
          <ReadAnswer q={{ id: a.id, type: a.type, label: a.label, fields: a.fields || [], ...(a.of ? { of: a.of } : {}) }} value={a.answer} />
        </div>
      ))}
    </div>
  );
}

/* 30 Nov 2026 · ONE CARD, AS THE SURVEY'S LIST: the record's circle, its name, one line under it, a state pill and a
   chevron; tap to open it right there (one open at a time) — the answers in full, the AI check, and (waiting) Return /
   Approve. Waiting and History use the same card. */
function Card({ it, on, onToggle, circle, line, pill, children }) {
  return (
    <li data-row={it.response} className={cx('flex scroll-mt-2 flex-col overflow-clip rounded-xl border bg-surface shadow-sm', on ? 'border-line-strong' : 'border-line')}>
      <button
        type="button"
        aria-expanded={on}
        onClick={onToggle}
        className={cx('flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-sunken', on && 'bg-sunken')}
      >
        {circle}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-14 font-semibold text-heading">{it.subject?.label || it.title}</span>
          <span className="truncate text-12 tabular-nums text-ds-muted">{line}</span>
        </span>
        <StatusPill status={pill[0]} className="shrink-0">
          {pill[1]}
        </StatusPill>
        <Icon name="chevron-down" size="var(--fs-12)" className={cx('shrink-0 text-ds-muted transition-transform', on && 'rotate-180')} />
      </button>
      {on ? <div className="flex flex-col gap-3 border-t border-line px-3 pb-3.5 pt-3">{children}</div> : null}
    </li>
  );
}
const recCircle = (it, tone) => (
  <span
    className={cx(
      'relative flex size-10 shrink-0 items-center justify-center rounded-full border text-13 font-semibold',
      tone === 'done' ? 'border-success bg-success-wash text-success' : tone === 'back' ? 'border-danger-border bg-danger-wash text-danger-text' : tone === 'clerk' ? 'border-warning bg-warning-wash text-warning-text' : 'border-line-strong bg-surface text-heading',
    )}
  >
    {initials(it.subject?.label || it.title)}
    {tone === 'done' ? <CircleBadge done /> : null}
  </span>
);

/* 1 Dec 2026 · EDIT AND APPROVE: the simple answers (text, a number, a choice, a date, a time, a rating) can be corrected
   by the approver before approving; files, places, timings and groups stay as sent. Each change is kept (before /
   after) and shows to the rep and the next approver. */
const EDITABLE = ['short_answer', 'paragraph', 'number', 'multiple_choice', 'dropdown', 'date', 'time', 'linear_scale', 'rating', 'checkboxes'];
const REJECT_REASONS = ['Wrong record', 'Photo or file unreadable', 'Answer does not match the photo', 'Duplicate answer'];
const asText = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
function EditAnswers({ it, vals, setVals }) {
  const list = (it.answers || []).filter((a) => a && EDITABLE.includes(a.type));
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-brand bg-brand-tint-weak p-3">
      <p className="text-12 font-semibold text-brand-text">Correct what’s wrong, then approve. The rep sees each change.</p>
      {list.map((a) => {
        const v = vals[a.id] ?? asText(a.answer);
        const num = ['number', 'linear_scale', 'rating'].includes(a.type);
        return (
          <label key={a.id} className="flex flex-col gap-1">
            <span className="text-12 font-semibold text-ds-secondary [overflow-wrap:anywhere]">{fillLabel(a.label, it.subject)}</span>
            {a.type === 'paragraph' ? (
              <textarea rows={2} value={v} onChange={(e) => setVals((m) => ({ ...m, [a.id]: e.target.value }))} className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-14 text-heading" />
            ) : (
              <input
                type={a.type === 'date' ? 'date' : a.type === 'time' ? 'time' : num ? 'number' : 'text'}
                inputMode={num ? 'decimal' : undefined}
                value={v}
                onChange={(e) => setVals((m) => ({ ...m, [a.id]: e.target.value }))}
                className={cx('h-11 w-full rounded-lg border bg-surface px-3 text-14 text-heading', v !== asText(a.answer) ? 'border-warning bg-warning-wash' : 'border-line-strong')}
              />
            )}
            {v !== asText(a.answer) ? <span className="text-11 text-ds-muted">Was: {asText(a.answer) || '—'}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

function Item({ it, on, onToggle, busy, onDecide, showRep = false, api = null }) {
  /* 1 Dec 2026 · mode: null · 'return' (the rep redoes it) · 'reject' (final) · 'edit' (correct, then approve) */
  const [mode, setMode] = useState(null);
  const [ret, setRet] = useState('');
  const [vals, setVals] = useState({});
  const canEdit = (it.answers || []).some((a) => a && EDITABLE.includes(a.type));
  const changed = (it.answers || []).filter((a) => a && EDITABLE.includes(a.type) && vals[a.id] != null && vals[a.id] !== asText(a.answer));
  const open = (m) => {
    setMode(m);
    setRet('');
    setVals({});
  };
  const clerk = it.ai?.state === 'clerk';
  const lvl = Array.isArray(it.levels) && it.levels.length > 1 ? (it.level === 'verify' ? 'Verification' : `Level ${Number(it.level || 0) + 1} of ${it.levels.length}`) : '';
  const line = [showRep ? it.rep : '', it.subject?.label ? it.title : '', lvl, whenText(it.submitted_on), it.overdue ? 'overdue' : ''].filter(Boolean).join(' · ');
  const pill = clerk ? ['warning', 'Clerk'] : it.ai?.state === 'waiting' ? ['neutral', 'Reading'] : ['neutral', 'Waiting'];
  return (
    <Card it={it} on={on} onToggle={onToggle} circle={recCircle(it, clerk ? 'clerk' : '')} line={line} pill={pill}>
      {clerk && it.ai?.why ? (
        <p className="flex items-start gap-2 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
          <Icon name="exclamation-triangle" size="var(--fs-12)" className="mt-0.5 shrink-0" />
          <span className="[overflow-wrap:anywhere]">
            <b className="font-semibold">AI check · </b>
            {it.ai.why}
          </span>
        </p>
      ) : null}
      {(it.edits || []).length ? (
        <div className="flex flex-col gap-1 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
          <b className="font-semibold">Changed by an approver</b>
          {it.edits.map((e, i) => (
            <span key={i} className="[overflow-wrap:anywhere]">
              {e.label || 'An answer'}: {asText(e.before) || '—'} → <b className="font-semibold">{asText(e.after) || '—'}</b>
              {e.by_name ? ` · ${e.by_name}` : ''}
            </span>
          ))}
        </div>
      ) : null}
      {mode === 'edit' ? <EditAnswers it={it} vals={vals} setVals={setVals} /> : <AnswerList it={it} />}
      <AiReview api={api} it={it} />
      {mode === 'return' || mode === 'reject' ? (
        <div className="flex flex-col gap-2">
          {mode === 'reject' ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Reasons">
              {REJECT_REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={ret === r} onClick={() => setRet(r)} className={cx('h-8 rounded-full border px-3 text-12 font-medium', ret === r ? 'border-danger-border bg-danger-wash text-danger-text' : 'border-line-strong bg-surface text-heading')}>
                  {r}
                </button>
              ))}
            </div>
          ) : null}
          <textarea
            aria-label={mode === 'reject' ? 'Why are you rejecting it?' : 'Why are you returning it?'}
            rows={2}
            value={ret}
            autoFocus={mode === 'return'}
            placeholder={mode === 'reject' ? 'Or type the reason. The rep sees it. Rejecting is final.' : 'Why? The rep sees this and redoes it.'}
            onChange={(e) => setRet(e.target.value)}
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-14 text-heading"
          />
          <div className="flex gap-2">
            <Button type="default" size="lg" block onClick={() => open(null)} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button type="primary" size="lg" block danger loading={busy === mode} disabled={!ret.trim() || Boolean(busy)} onClick={() => onDecide(it, mode, ret.trim())}>
              {mode === 'reject' ? 'Reject' : 'Send back'}
            </Button>
          </div>
        </div>
      ) : mode === 'edit' ? (
        <div className="flex gap-2">
          <Button type="default" size="lg" block onClick={() => open(null)} disabled={Boolean(busy)}>
            Cancel
          </Button>
          <Button type="primary" size="lg" block loading={busy === 'edit_approve'} disabled={!changed.length || Boolean(busy)} onClick={() => onDecide(it, 'edit_approve', '', changed.map((a) => ({ id: a.id, answer: vals[a.id] })))}>
            {changed.length ? `Approve with ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'Change something first'}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button type="default" size="lg" block disabled={Boolean(busy)} onClick={() => open('return')}>
            Return
          </Button>
          <Button type="default" size="lg" block danger disabled={Boolean(busy)} onClick={() => open('reject')}>
            Reject
          </Button>
          {canEdit ? (
            <Button type="default" size="lg" block disabled={Boolean(busy)} onClick={() => open('edit')}>
              Edit and approve
            </Button>
          ) : null}
          <Button type="primary" size="lg" block className={canEdit ? '' : 'col-span-2'} loading={busy === 'approve'} disabled={Boolean(busy)} onClick={() => onDecide(it, 'approve')}>
            Approve
          </Button>
        </div>
      )}
    </Card>
  );
}

/* 29 Nov 2026 · History: an answer already decided — approved (by you, someone else, or the AI) or sent back */
function DoneItem({ it, on, onToggle, api = null }) {
  const back = it.status === 'Returned' || it.status === 'Rejected';
  const rejected = it.status === 'Rejected';
  const who = it.auto ? 'the AI' : it.by_name || '';
  const line = [it.rep, it.subject?.label ? it.title : '', who ? `by ${who}` : '', whenText(it.at || it.submitted_on)].filter(Boolean).join(' · ');
  const pill = rejected ? ['danger', 'Rejected'] : back ? ['danger', 'Sent back'] : it.auto ? ['success', 'Approved · AI'] : ['success', 'Approved'];
  const erp = it.erp && typeof it.erp === 'object' ? it.erp : null;
  return (
    <Card it={it} on={on} onToggle={onToggle} circle={recCircle(it, back ? 'back' : 'done')} line={line} pill={pill}>
      {it.note ? (
        <p className={cx('rounded-lg px-3 py-2 text-12', back ? 'bg-danger-wash text-danger-text' : 'bg-sunken text-ds-secondary')}>
          <b className="font-semibold">{rejected ? 'Why it was rejected: ' : back ? 'Why it was sent back: ' : 'Note: '}</b>
          {it.note}
        </p>
      ) : null}
      {erp ? (
        <p className={cx('flex items-start gap-2 rounded-lg px-3 py-2 text-12', erp.status === 'done' ? 'bg-success-wash text-success' : 'bg-warning-wash text-warning-text')}>
          <Icon name={erp.status === 'done' ? 'check-circle' : 'exclamation-triangle'} size="var(--fs-12)" className="mt-0.5 shrink-0" />
          <span className="[overflow-wrap:anywhere]">{erp.status === 'done' ? `Updated in the ERP · ${erp.entry}` : `Not updated in the ERP · ${erp.error || ''}`}</span>
        </p>
      ) : null}
      {(it.answers || []).length ? <AnswerList it={it} /> : <span className="text-12 text-ds-muted">No answers to show.</span>}
      <AiReview api={api} it={it} />
    </Card>
  );
}

/* one circle in the row: All · a team member · History (as the survey's own circles) */
function Circle({ label, on, badge, done = false, aria, onClick, children }) {
  return (
    <button type="button" role="tab" aria-selected={on} aria-label={aria || label} onClick={onClick} className="group flex w-[4.25rem] shrink-0 flex-col items-center gap-1 pt-1.5">
      <span className="relative">
        <span
          className={cx(
            'flex size-12 items-center justify-center rounded-full border text-13 font-semibold transition-colors',
            on ? 'border-heading bg-heading text-on-brand outline outline-2 outline-offset-2 outline-heading' : done ? 'border-success bg-success-wash text-success' : 'border-line-strong bg-surface text-heading group-hover:bg-sunken',
          )}
        >
          {children}
        </span>
        <CircleBadge n={badge} done={done && !on} />
      </span>
      <span className={cx('w-full truncate text-center text-11 leading-4', on ? 'font-semibold text-heading' : 'text-ds-secondary')}>{label}</span>
    </button>
  );
}

export function ApprovalQueue({ api, approvals }) {
  const own = useApprovals(api, !approvals);
  const ap = approvals ?? own;
  const [busy, setBusy] = useState({});
  const [who, setWho] = useState(null);
  const [note, setNote] = useState('');
  const [openId, setOpenId] = useState(null);
  const toggle = (id) => setOpenId((o) => (o === id ? null : id));

  /* one tab per team member: the most waiting first; those with nothing waiting (only approved) last, with a tick */
  const team = useMemo(() => {
    const by = new Map();
    const add = (x, waiting) => {
      const k = x.rep_id || x.rep;
      if (!by.has(k)) by.set(k, { key: k, name: String(x.rep || x.rep_id || 'Someone'), items: [], approved: 0 });
      const t = by.get(k);
      if (waiting) t.items.push(x);
      else if (x.status === 'Approved') t.approved += 1;
    };
    ap.items.forEach((x) => add(x, true));
    ap.done.forEach((x) => add(x, false));
    return [...by.values()].sort((a, b) => (b.items.length ? 1 : 0) - (a.items.length ? 1 : 0) || b.items.length - a.items.length || a.name.localeCompare(b.name));
  }, [ap.items, ap.done]);
  /* 29 Nov 2026 · circles: All first, then each team member (those still waiting first; done ones last, with a tick).
     30 Nov 2026 · History is the pill beside the progress, as in the survey. who = 'all' | 'history' | a team member */
  const view = who === 'history' ? 'history' : who && team.some((t) => t.key === who) ? 'rep' : 'all';
  const cur = view === 'rep' ? team.find((t) => t.key === who) : null;
  const allItems = ap.items;
  const approved = ap.done.filter((x) => x.status === 'Approved').length;
  const byAi = ap.done.filter((x) => x.auto).length;
  const total = approved + ap.items.length;
  const pct = total ? Math.round((approved / total) * 100) : 0;
  const days = ap.items[0]?.days ?? 3;

  const say = (t) => {
    setNote(t);
    window.setTimeout(() => setNote(''), 4000);
  };
  const decide = async (it, decision, reason, answers) => {
    setBusy((b) => ({ ...b, [it.response]: decision }));
    try {
      const r = await api.approval({ action: 'decide', response: it.response, decision, note: reason, ...(answers ? { answers: JSON.stringify(answers) } : {}) });
      /* 30 Nov 2026 · a secondary statement: what went into the ERP (or why not) */
      const e = r && r.erp;
      const up = r && r.status === 'Pending'; /* 1 Dec 2026 · approved at a level that isn't the last: it goes up */
      say(
        decision === 'return'
          ? 'Sent back — the rep sees your reason.'
          : decision === 'reject'
            ? 'Rejected — the rep sees your reason.'
            : up
              ? `Approved${decision === 'edit_approve' ? ' with your changes' : ''} · sent to the next approver.`
              : e && e.status === 'done'
                ? `Approved · updated in the ERP (${e.entry}).`
                : e
                  ? `Approved · not updated in the ERP: ${e.error || 'see the answer'}`
                  : decision === 'edit_approve'
                    ? 'Approved with your changes.'
                    : 'Approved.',
      );
      await ap.reload();
    } catch (e) {
      say(e?.message || 'Couldn’t save that. Try again.');
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[it.response];
        return n;
      });
    }
  };
  const approveAll = async () => {
    if (!cur?.items.length) return;
    setWho(cur.key);
    setBusy((b) => ({ ...b, all: 'approve' }));
    try {
      const m = await api.approval({ action: 'approve_all', responses: JSON.stringify(cur.items.map((x) => x.response)) });
      say(`Approved ${m?.approved ?? cur.items.length}.`);
      await ap.reload();
    } catch (e) {
      say(e?.message || 'Couldn’t approve them. Try again.');
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n.all;
        return n;
      });
    }
  };

  if (!ap.loaded) {
    return (
      <div role="status" aria-label="Loading" className="flex flex-col gap-3">
        <div className="h-16 animate-pulse rounded-xl bg-sunken" />
        <div className="h-48 animate-pulse rounded-xl bg-sunken" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3.5">
      {ap.err ? (
        <p role="alert" className="flex items-center gap-2 rounded-lg bg-danger-wash px-3 py-2.5 text-13 font-semibold text-danger-text">
          <Icon name="exclamation-circle" size="sm" />
          {ap.err}
        </p>
      ) : null}
      {/* progress, as the survey's: "N of M done", the due-style pills, History */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-13 font-medium text-ds-secondary">
          <span className="whitespace-nowrap tabular-nums">
            <span className="text-16 font-semibold text-heading">{approved}</span> of {total} approved
          </span>
          <button
            type="button"
            aria-pressed={view === 'history'}
            aria-label={`History, ${ap.done.length} decided`}
            onClick={() => {
              setOpenId(null);
              setWho(view === 'history' ? 'all' : 'history');
            }}
            className={cx('inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-13 font-medium transition-colors', view === 'history' ? 'bg-success text-on-brand' : 'bg-success-wash text-success')}
          >
            <Icon name="check" size="var(--fs-14)" />
            History · {ap.done.length}
          </button>
        </div>
        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${approved} of ${total} approved`}>
          <span className="h-full rounded-full bg-success" style={{ width: `${pct}%`, minWidth: approved ? 6 : 0 }} />
        </div>
      </div>
      {byAi && view !== 'history' ? (
        <p className="flex items-start gap-2 text-12 text-ds-muted">
          <Icon name="verified" size="sm" className="mt-px shrink-0 text-brand-text" />
          <span>
            {byAi} {byAi === 1 ? 'was' : 'were'} Clear and approved by the AI.
          </span>
        </p>
      ) : null}
      {note ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-success-wash px-3 py-2 text-12 font-medium text-success">
          <Icon name="check-circle" size="sm" />
          {note}
        </p>
      ) : null}
      {view === 'history' ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setWho('all')} aria-label={`To approve, ${allItems.length} waiting`} className="group flex w-[4.25rem] shrink-0 flex-col items-center gap-1 pt-1.5">
              <span className="relative">
                <span className="flex size-12 items-center justify-center rounded-full border border-line-strong bg-surface text-heading group-hover:bg-sunken">
                  <Icon name="arrow-left" size="var(--fs-16)" />
                </span>
                <CircleBadge n={allItems.length} />
              </span>
              <span className="w-full truncate text-center text-11 leading-4 text-ds-secondary">To approve</span>
            </button>
            <span className="text-13 font-medium text-ds-muted">{ap.done.length} decided</span>
          </div>
          {ap.done.length ? (
            <ul aria-label="Decided" className="flex flex-col gap-3">
              {ap.done.map((it) => (
                <DoneItem key={it.response} it={it} api={api} on={openId === it.response} onToggle={() => toggle(it.response)} />
              ))}
            </ul>
          ) : (
            <p className="py-8 text-center text-12 text-ds-muted">Nothing decided yet.</p>
          )}
        </div>
      ) : team.length ? (
        <>
          <div role="tablist" aria-label="Who to approve" className="ds-scroll-x -mx-1 flex gap-1 px-1 pb-1">
            <Circle label="All" aria={`All, ${allItems.length} waiting`} on={view === 'all'} badge={allItems.length} onClick={() => setWho('all')}>
              <Icon name="list" size="var(--fs-16)" />
            </Circle>
            {team.map((t) => (
              <Circle key={t.key} label={first(t.name)} aria={`${t.name}${t.items.length ? `, ${t.items.length} waiting` : ', all done'}`} on={view === 'rep' && cur?.key === t.key} badge={t.items.length} done={!t.items.length} onClick={() => setWho(t.key)}>
                {initials(t.name)}
              </Circle>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-13 font-medium text-ds-muted">
              {view === 'rep' && cur ? `${cur.name} · ` : ''}
              {(view === 'rep' ? cur?.items : allItems)?.length || 0} to approve · tap one to check it
            </p>
            {view === 'rep' && cur && cur.items.length > 1 ? (
              <Button type="default" size="sm" loading={busy.all === 'approve'} onClick={approveAll}>
                Approve all {cur.items.length}
              </Button>
            ) : null}
          </div>
          {(view === 'rep' ? cur?.items : allItems)?.length ? (
            <ul aria-label="To approve" className="flex flex-col gap-3">
              {(view === 'rep' ? cur.items : allItems).map((it) => (
                <Item key={it.response} it={it} api={api} showRep={view === 'all'} busy={busy[it.response] || busy.all} onDecide={decide} on={openId === it.response} onToggle={() => toggle(it.response)} />
              ))}
            </ul>
          ) : (
            <p className="py-8 text-center text-12 text-ds-muted">{view === 'rep' ? `Nothing waiting from ${first(cur?.name)}.` : 'Nothing waiting.'} Returned ones come back here when redone.</p>
          )}
        </>
      ) : (
        <p className="py-8 text-center text-12 text-ds-muted">Nothing to approve. Answers from your team that need approval show up here.</p>
      )}
      <p className="text-center text-12 text-ds-muted">Approve within {days} days. Returned answers go back to the employee with your reason; rejecting is final.</p>
    </div>
  );
}
