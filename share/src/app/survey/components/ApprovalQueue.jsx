'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Icon, cx, toneFill } from '@/design-system';
import { answerText, reviewFile } from '../data/shape';
import { AiCheck } from './QuestionCard';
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
  const shown = files.map(([key, x, where]) => [key, where, reviewFile(x, reads[key]?.[x.url])]).filter(([, , f]) => f);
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
          <AiCheck f={f} disabled review />
        </div>
      ))}
    </div>
  );
}

function Item({ it, busy, onDecide, showRep = false, api = null }) {
  const [open, setOpen] = useState(false);
  const [ret, setRet] = useState(null); // the reason being typed, or null
  const ans = (it.answers || []).map((a) => [fillLabel(a.label, it.subject), answerText({ type: a.type, label: a.label, fields: a.fields }, a.answer)]);
  const shown = open ? ans : ans.slice(0, 1);
  const clerk = it.ai?.state === 'clerk';
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3">
      <div className="flex items-center gap-2.5">
        <div className="flex min-w-0 flex-1 flex-col">
          <b className="truncate text-15 font-semibold text-heading">{it.subject?.label || it.title}</b>
          <span className="truncate text-12 text-ds-muted">
            {showRep && it.rep ? `${it.rep} · ` : ''}
            {it.subject?.label ? `${it.title} · ` : ''}
            {whenText(it.submitted_on)}
            {it.overdue ? ' · overdue' : ''}
          </span>
        </div>
        <span
          className={cx(
            'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-11 font-semibold',
            clerk ? 'bg-warning-wash text-warning-text' : 'bg-sunken text-ds-secondary',
          )}
        >
          <span aria-hidden="true" className="size-1.5 rounded-full" style={{ backgroundColor: toneFill(clerk ? 'warning' : 'neutral') }} />
          {clerk ? 'Clerk' : it.ai?.state === 'waiting' ? 'Reading' : 'Waiting'}
        </span>
      </div>
      {clerk && it.ai?.why ? (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-13">
          <span className="text-ds-muted">AI check</span>
          <b className="font-medium text-heading [overflow-wrap:anywhere]">{it.ai.why}</b>
        </div>
      ) : null}
      {shown.length ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-x-3 gap-y-1 text-13">
          {shown.map(([q, a], i) => (
            <div key={i} className="contents">
              <span className="text-ds-muted [overflow-wrap:anywhere]">{q}</span>
              <b className="whitespace-pre-line font-medium text-heading [overflow-wrap:anywhere]">{a || '—'}</b>
            </div>
          ))}
        </div>
      ) : null}
      <AiReview api={api} it={it} />
      {ans.length > 1 ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="-ml-2 inline-flex h-8 items-center gap-1 self-start rounded-md px-2 text-13 font-medium text-brand-text hover:bg-brand-tint-weak">
          <Icon name={open ? 'angle-down' : 'angle-right'} size="sm" />
          {open ? 'Show less' : `All ${ans.length} answers`}
        </button>
      ) : null}
      {ret != null ? (
        <div className="flex flex-col gap-2">
          <textarea
            aria-label="Why are you returning it?"
            rows={2}
            value={ret}
            autoFocus
            placeholder="Why? The rep sees this and redoes it."
            onChange={(e) => setRet(e.target.value)}
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-14 text-heading"
          />
          <div className="flex gap-2">
            <Button type="default" size="lg" block onClick={() => setRet(null)} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button type="primary" size="lg" block danger loading={busy === 'return'} disabled={!ret.trim() || Boolean(busy)} onClick={() => onDecide(it, 'return', ret.trim())}>
              Send back
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button type="default" size="lg" block disabled={Boolean(busy)} onClick={() => setRet('')}>
            Return
          </Button>
          <Button type="primary" size="lg" block loading={busy === 'approve'} disabled={Boolean(busy)} onClick={() => onDecide(it, 'approve')}>
            Approve
          </Button>
        </div>
      )}
    </div>
  );
}

/* 29 Nov 2026 · History: an answer already decided — approved (by you, someone else, or the AI) or sent back */
function DoneItem({ it, api = null }) {
  const [open, setOpen] = useState(false);
  const ans = (it.answers || []).map((a) => [fillLabel(a.label, it.subject), answerText({ type: a.type, label: a.label, fields: a.fields }, a.answer)]);
  const back = it.status === 'Returned';
  const who = it.auto ? 'the AI (Clear)' : it.by_name || '';
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-3 px-3 py-2.5 text-left">
        <span className={cx('relative flex size-10 shrink-0 items-center justify-center rounded-full border text-13 font-semibold', back ? 'border-danger-border bg-danger-wash text-danger-text' : 'border-success bg-success-wash text-success')}>
          {initials(it.subject?.label || it.title)}
          <CircleBadge done={!back} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="truncate text-14 font-semibold text-heading">{it.subject?.label || it.title}</b>
          <span className="truncate text-12 text-ds-muted">
            {[it.rep, it.subject?.label ? it.title : '', `${back ? 'Sent back' : 'Approved'}${who ? ` by ${who}` : ''}`, whenText(it.at || it.submitted_on)].filter(Boolean).join(' · ')}
          </span>
        </span>
        <Icon name={open ? 'angle-up' : 'angle-down'} size="sm" className="shrink-0 text-ds-muted" />
      </button>
      {open ? (
        <div className="flex flex-col gap-2 border-t border-line px-3 pb-3 pt-2">
          {it.note ? (
            <p className={cx('rounded-md px-2.5 py-1.5 text-12', back ? 'bg-danger-wash text-danger-text' : 'bg-sunken text-ds-secondary')}>
              <b className="font-semibold">{back ? 'Why it was sent back: ' : 'Note: '}</b>
              {it.note}
            </p>
          ) : null}
          {ans.length ? (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-x-3 gap-y-1 text-13">
              {ans.map(([q, a], i) => (
                <div key={i} className="contents">
                  <span className="text-ds-muted [overflow-wrap:anywhere]">{q}</span>
                  <b className="whitespace-pre-line font-medium text-heading [overflow-wrap:anywhere]">{a || '—'}</b>
                </div>
              ))}
            </div>
          ) : (
            <span className="text-12 text-ds-muted">No answers to show.</span>
          )}
          <AiReview api={api} it={it} />
        </div>
      ) : null}
    </div>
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
  /* 29 Nov 2026 · circles: All first, then each team member (those still waiting first; done ones last, with a tick),
     then History. who = 'all' | 'history' | a team member */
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
  const decide = async (it, decision, reason) => {
    setBusy((b) => ({ ...b, [it.response]: decision }));
    try {
      const r = await api.approval({ action: 'decide', response: it.response, decision, note: reason });
      /* 30 Nov 2026 · a secondary statement: what went into the ERP (or why not) */
      const e = r && r.erp;
      say(decision !== 'approve' ? 'Sent back — the rep sees your reason.' : e && e.status === 'done' ? `Approved · updated in the ERP (${e.entry}).` : e ? `Approved · not updated in the ERP: ${e.error || 'see the answer'}` : 'Approved.');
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
      {/* progress: approved of all, with the Approved count */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-13 font-medium text-body">
          <span>
            <b className="text-15 font-semibold text-heading">{approved}</b> of {total} answers done
          </span>
          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-success-wash px-2.5 text-13 font-medium text-success">
            <Icon name="check" size="var(--fs-12)" />
            Approved · {approved}
          </span>
        </div>
        <div className="flex h-1.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${approved} of ${total} approved`}>
          <span className="h-full rounded-full bg-success" style={{ width: `${pct}%`, minWidth: approved ? 6 : 0 }} />
        </div>
        <div className="flex justify-between text-12 text-ds-muted">
          <span>{ap.items.length} to approve</span>
          <span>{pct}%</span>
        </div>
      </div>
      {byAi ? (
        <p className="flex items-start gap-2 text-13 text-ds-muted">
          <Icon name="verified" size="sm" className="mt-px shrink-0 text-brand-text" />
          <span>
            {byAi} answer{byAi === 1 ? ' was' : 's were'} Clear and approved automatically.{' '}
            {ap.items.length ? `${ap.items.length} need${ap.items.length === 1 ? 's' : ''} you, by employee.` : 'Nothing needs you right now.'}
          </span>
        </p>
      ) : null}
      {note ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-success-wash px-3 py-2 text-12 font-medium text-success">
          <Icon name="check-circle" size="sm" />
          {note}
        </p>
      ) : null}
      {team.length || ap.done.length ? (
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
            <Circle label="History" aria={`History, ${ap.done.length} decided`} on={view === 'history'} onClick={() => setWho('history')}>
              <Icon name="history" size="var(--fs-16)" />
            </Circle>
          </div>

          {view === 'rep' && cur ? (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-13 font-semibold text-white" style={{ backgroundColor: AV[String(cur.name || '').length % 3] }}>
                {initials(cur.name)}
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <b className="truncate text-15 font-semibold text-heading">{cur.name}</b>
                <span className="text-13 text-ds-muted">{cur.items.length ? `${cur.items.length} waiting · ${cur.approved} approved` : `All ${cur.approved} approved`}</span>
              </div>
              {cur.items.length > 1 ? (
                <Button type="default" size="sm" loading={busy.all === 'approve'} onClick={approveAll}>
                  Approve all {cur.items.length}
                </Button>
              ) : null}
            </div>
          ) : null}

          {view === 'history' ? (
            ap.done.length ? (
              <div className="flex flex-col gap-3">
                {ap.done.map((it) => (
                  <DoneItem key={it.response} it={it} api={api} />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5 rounded-xl bg-surface px-4 py-6 text-center">
                <Icon name="history" size="lg" className="text-ds-muted" />
                <span className="text-15 font-semibold text-heading">Nothing decided yet</span>
              </div>
            )
          ) : (view === 'rep' ? cur?.items : allItems)?.length ? (
            <div className="flex flex-col gap-3">
              {(view === 'rep' ? cur.items : allItems).map((it) => (
                <Item key={it.response} it={it} api={api} showRep={view === 'all'} busy={busy[it.response] || busy.all} onDecide={decide} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 rounded-xl bg-surface px-4 py-6 text-center">
              <Icon name="check-circle" size="lg" className="text-success" />
              <span className="text-15 font-semibold text-heading">{view === 'rep' ? `Nothing waiting from ${first(cur?.name)}` : 'Nothing waiting'}</span>
              <span className="text-13 text-ds-muted">Returned ones come back here when redone.</span>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center gap-1.5 rounded-xl bg-surface px-4 py-8 text-center">
          <Icon name="check-circle" size="lg" className="text-success" />
          <span className="text-14 font-semibold text-heading">Nothing to approve</span>
          <span className="text-13 text-ds-muted">Answers from your team that need approval show up here.</span>
        </div>
      )}
      <p className="text-center text-12 text-ds-muted">Approve within {days} days. Returned answers go back to the employee with your reason.</p>
    </div>
  );
}
