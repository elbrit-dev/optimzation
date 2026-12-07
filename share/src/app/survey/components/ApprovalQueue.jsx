'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, cx } from '@/design-system';
import { PhotoPop, PhotoThumb, usePhotos } from './ReadMedia';
import { ApprovalLayout } from '@/app/approval-layout/components/ApprovalLayout';
import { AIChecks } from '@/app/approval-layout/components/swipe/SwipeParts';
import { LiveMap } from '@/app/approval-layout/components/swipe/LiveMap';
import { loadMaps } from './MapLocation';
import { reviewFile } from '../data/shape';
import { IMG_RX, answerOf, changedAnswers, filesOf, fillLabel, generalReasons, placesOf, questionsOf, toItems, valuesBack } from '../data/approvalItems';
import { AiCheck, QuestionCard, ReadAnswer } from './QuestionCard';
import { docTone } from './NodeCircles';
import { RxQtyMini } from './RxScreen';
import { PeekCards } from './PeekCards';
import L from '@/app/approval-layout/components/look.module.css';

/* 1 Dec 2026 · SURVEY "TO APPROVE" ON THE SHARED APPROVAL LAYOUT (share/src/app/approval-layout).
 *   Circles by person (or HQ, or day) · All / Need you / AI flagged / Approved / Rejected · List (first) or Cards.
 *   Each answer (data/approvalItems.js): the doctor or distributor, the survey, the AI check; tap it for every answer
 *   with what the AI read, and Reject (a reason, by question) · Edit and approve · Approve — behind a 5 s Undo.
 *   Edit and approve: every answer can be changed with the survey's own inputs, the AI's tables included (not a
 *   login, not a survey about the employee themself); the files stay the rep's.
 *   Only what waits for you is shown, for a manager's approval and for one level of a chain alike. */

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
  const [state, setState] = useState({ loaded: false, items: [], done: [], forms: {}, all: 0, err: '' });
  const load = useCallback(async () => {
    if (!enabled || typeof api?.approval !== 'function') return;
    try {
      const [p, d] = await Promise.all([api.approval({ action: 'list', which: 'pending' }), api.approval({ action: 'list', which: 'done' })]);
      setState({ loaded: true, items: p?.items ?? [], done: d?.items ?? [], forms: { ...(d?.forms || {}), ...(p?.forms || {}) }, all: p?.all ?? 0, err: '' });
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

/* ---- the files: their pictures (fetched signed in) and what the AI read of them ---- */

const readsOf = new Map(); /* response → { question: { file url: read } }, kept for the session */
function useReads(api, row) {
  const want = filesOf(row).length > 0;
  const [reads, setReads] = useState(() => readsOf.get(row.response) || null);
  useEffect(() => {
    if (!want || reads || typeof api?.approval !== 'function') return undefined;
    let gone = false;
    Promise.resolve(api.approval({ action: 'reads', response: row.response }))
      .then((m) => {
        const r = (m && m.reads) || {};
        readsOf.set(row.response, r);
        if (!gone) setReads(r);
      })
      .catch(() => !gone && setReads({}));
    return () => {
      gone = true;
    };
  }, [api, row.response, want, reads]);
  return { want, reads };
}


/* ---- the detail: everything the rep sent, as the survey shows it ---- */

/* 2 Dec 2026 · `inCard`: on a card the photo is already on top — here only what the AI read (one photo per card) */
function FileBlock({ api, f, where, read, response, inCard = false }) {
  const photos = usePhotos(api, !inCard && IMG_RX.test(f.name || f.url) ? [{ url: f.url, response }] : []);
  const src = photos.get(f.url);
  const shown = reviewFile(f, read) || null;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {where ? <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">{where}</span> : null}
      {inCard ? null : src ? (
        <PhotoPop src={src} name={f.name || 'Photo'} />
      ) : (
        <span className="flex min-w-0 items-center gap-1.5 text-12 font-semibold text-heading">
          <Icon name={/\.pdf$/i.test(f.name || f.url) ? 'file-pdf' : 'image'} size="sm" className="shrink-0 text-brand-text" />
          <span className="min-w-0 truncate">{f.name || 'File'}</span>
        </span>
      )}
      {shown ? <AiCheck f={shown} disabled review /> : null}
    </div>
  );
}

/* 3 Dec 2026 · WHERE IT IS, in one line: a step for each thing that really happened, then who has it now, then who
   is next — left to right, like a delivery tracker.
       ✓ ABM ──── ↶ Head office ──── ● ABM ──── ○ Head office
       Approved    Sent back          Now        Next
   Under it, one line says who did the picked step, when, and why (a send-back's reason). Tap a step to read it; the
   latest thing that happened is picked first. Built from the answer's history: approvals (an approver's edits marked),
   send-backs, the rep sending it again. */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const whenOf = (at) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(at || ''));
  return m ? `${+m[3]} ${MON[+m[2] - 1]}, ${m[4]}:${m[5]}` : '';
};
/* edits no ✎ step in the timeline speaks for (older ones kept without their level): still shown in their own box */
export function loneEdits(row) {
  const edits = Array.isArray(row.edits) ? row.edits.filter((e) => e && typeof e === 'object') : [];
  const steps = [...(Array.isArray(row.history) ? row.history : []).filter((h) => h && h.status === 'Approved'), ...(row.status === 'Approved' ? [{ level: row.level ?? 0, at: row.at }] : [])];
  return edits.filter((e) => !steps.some((h) => e.at && h.at === e.at && String(h.level ?? 0) === String(e.level ?? 0)));
}
export function trailOf(row) {
  const levels = (row.levels || []).map((r) => r || 'Approver');
  const roleAt = (lv) => (lv === 'verify' ? row.verify || 'Verifier' : levels[Number(lv) || 0] || 'Approver');
  const edits = Array.isArray(row.edits) ? row.edits.filter((e) => e && typeof e === 'object') : [];
  const editsAt = (lv, at) => (at ? edits.filter((e) => String(e.level ?? 0) === String(lv ?? 0) && e.at === at) : []);
  const editedAt = (lv, at) => editsAt(lv, at).length > 0;
  /* 3 Dec 2026 · what an approver changed, said on their ✎ step (no separate box): "Tablets 30 → 32", or for a file
     "Prescription (AI read corrected)" */
  const changesAt = (lv, at) =>
    editsAt(lv, at)
      .map((e) => {
        const label = e.label || 'an answer';
        if (e.after === 'Corrected by the approver') return `${label} (AI read corrected)`;
        const simple = (e.before != null || e.after != null) && typeof e.before !== 'object' && typeof e.after !== 'object' && String(e.before ?? '').length < 30 && String(e.after ?? '').length < 30;
        return simple ? `${label} ${e.before ?? '—'} → ${e.after ?? '—'}` : label;
      })
      .join(', ');
  const events = (Array.isArray(row.history) ? row.history : []).filter((h) => h && typeof h === 'object').map((h) => ({ ...h }));
  const back = row.back && typeof row.back === 'object' ? row.back : null;
  if (back && !events.some((h) => h.status === 'Sent back' && h.at === back.at)) events.push({ status: 'Sent back', role: back.role, by_name: back.by_name, note: back.note, at: back.at, to: back.to });
  events.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const by = (h, role) => `${h.by_name || role || 'Someone'}${h.by_name && role ? ` (${role})` : ''}`;
  const when = (h) => (whenOf(h.at) ? ` · ${whenOf(h.at)}` : '');
  let lastApproved = -1;
  const steps = events
    .map((h) => {
      if (h.status === 'Approved') lastApproved = Number(h.level) || 0;
      if (h.status === 'Sent back') {
        const role = h.role || roleAt(h.level);
        return { kind: 'back', who: role, what: 'Sent back', note: h.note || '', detail: `${by(h, role)} sent it back to ${h.to || 'redo'}${when(h)}` };
      }
      if (h.status === 'Returned') {
        /* returned before the role was kept: the level after the last approval (nobody approved yet: the first) */
        const role = h.role || (h.level != null ? roleAt(h.level) : roleAt(lastApproved + 1));
        lastApproved = -1;
        return { kind: 'back', who: role || 'Approver', what: 'To the rep', note: h.note || '', detail: `${by(h, role)} sent it back to the rep${when(h)}` };
      }
      if (h.status === 'Resent') return { kind: 'resent', who: 'Rep', what: 'Sent again', detail: `${h.by_name || 'The rep'} fixed it and sent it again${when(h)}` };
      if (h.status === 'Approved') {
        const role = roleAt(h.level);
        const ed = editedAt(h.level, h.at);
        return { kind: ed ? 'edit' : 'done', who: role, what: ed ? 'Edited ✓' : 'Approved', detail: `${by(h, role)} ${ed ? 'edited and approved it' : 'approved it'}${when(h)}`, ...(ed ? { changed: changesAt(h.level, h.at) } : {}) };
      }
      return null;
    })
    .filter(Boolean);
  const cur = row.level ?? 0;
  /* decided for good: how it ended, nothing "now" or "next" */
  if (row.status === 'Approved' || row.status === 'Rejected') {
    const role = roleAt(cur);
    const end = { by_name: row.by_name, at: row.at };
    if (row.status === 'Approved') {
      const ed = editedAt(cur, row.at);
      steps.push({ kind: ed ? 'edit' : 'done', who: role, what: 'Final ✓', detail: `${by(end, role)} ${ed ? 'edited and gave the final approval' : 'gave the final approval'}${when(end)}`, ...(ed ? { changed: changesAt(cur, row.at) } : {}) });
    } else steps.push({ kind: 'rej', who: role, what: 'Rejected', note: row.note || '', detail: `${by(end, role)} rejected it${when(end)}` });
    return steps;
  }
  steps.push({ kind: 'now', who: roleAt(cur), what: 'Now', detail: `Waiting for ${roleAt(cur)} to decide` });
  const after = cur === 'verify' ? [] : levels.slice((Number(cur) || 0) + 1).concat(row.verify ? [row.verify] : []);
  after.forEach((r, i) => steps.push({ kind: 'next', who: r, what: i === 0 ? 'Next' : 'Then', detail: `${r} decides after ${i === 0 ? roleAt(cur) : after[i - 1]}` }));
  return steps;
}

/* the dot of each kind: a small coloured circle with its mark */
const TRAIL_DOT = {
  done: 'bg-success text-white',
  edit: 'bg-success text-white',
  resent: 'bg-brand-tint text-brand-text',
  back: 'bg-warning-wash text-warning-text ring-1 ring-inset ring-warning-border',
  rej: 'bg-danger-text text-white',
  now: 'bg-on-brand text-brand',
  next: 'bg-surface ring-1 ring-inset ring-line-strong',
};
const TRAIL_WORD = { done: 'text-success', edit: 'text-success', resent: 'text-brand-text', back: 'text-warning-text', rej: 'text-danger-text', now: 'text-brand-text', next: 'text-ds-secondary' };
const TRAIL_LINE = { back: 'bg-warning-border', next: 'bg-line', now: 'bg-success/60' };

/* 3 Dec 2026 · ONE SLIM ROW: a small chip per step (its dot says what happened — ✓ approved, ✎ edited and approved,
   ↶ sent back, ➤ sent again, ✕ rejected; the step it is at now is the filled one), joined by short lines; one line
   under it says who did the picked step, when and why. Scrolls sideways when there are many. */
export function ApprovalTrail({ row }) {
  const steps = trailOf(row);
  const nowAt = steps.findIndex((st) => st.kind === 'now');
  /* where it is now is said first; a decided one, how it ended */
  const [pick, setPick] = useState(() => (nowAt >= 0 ? nowAt : steps.length - 1));
  const on = steps[Math.min(Math.max(pick, 0), steps.length - 1)];
  /* a row longer than the card: the step it is at now is scrolled into view, and the cut edges fade */
  const rowRef = useRef(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  const look = () => {
    const el = rowRef.current;
    if (!el) return;
    setEdge({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
  };
  useEffect(() => {
    const el = rowRef.current;
    const chip = el && nowAt >= 0 ? el.querySelectorAll('li')[nowAt] : null;
    if (el && chip) el.scrollLeft = Math.max(0, chip.offsetLeft + chip.offsetWidth - el.clientWidth + 8);
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps.length]);
  const fade = edge.l && edge.r ? '[mask-image:linear-gradient(to_right,transparent,#000_16px,#000_calc(100%-16px),transparent)]' : edge.l ? '[mask-image:linear-gradient(to_right,transparent,#000_16px)]' : edge.r ? '[mask-image:linear-gradient(to_left,transparent,#000_16px)]' : '';
  const mark = (k) =>
    k === 'done' ? '✓' : k === 'edit' ? <Icon name="pencil" size="var(--fs-8, 8px)" /> : k === 'rej' ? '✕' : k === 'back' ? <Icon name="replay" size="var(--fs-8, 8px)" /> : k === 'resent' ? <Icon name="send" size="var(--fs-8, 8px)" /> : k === 'now' ? <span className="size-1.5 rounded-full bg-current" /> : null;
  return (
    <div className="flex flex-col gap-1">
      <ol ref={rowRef} onScroll={look} aria-label="Approval" className={cx('-mx-0.5 flex items-center overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none]', fade)}>
        {steps.map((st, i) => (
          <li key={i} className="flex shrink-0 items-center">
            {i ? <span aria-hidden="true" className={cx('h-0.5 w-2.5 shrink-0 rounded-full', TRAIL_LINE[st.kind] || 'bg-success/60')} /> : null}
            <button
              type="button"
              aria-pressed={on === st}
              title={`${st.what} · ${st.detail}`}
              onClick={() => setPick(i)}
              className={cx(
                'flex h-6 shrink-0 items-center gap-1 rounded-full pl-0.5 pr-2 text-11 leading-none transition-colors',
                st.kind === 'now' ? 'bg-brand font-semibold text-on-brand' : on === st ? 'bg-surface font-semibold text-heading ring-1 ring-line-strong' : st.kind === 'next' ? 'text-ds-muted hover:bg-surface' : 'font-medium text-heading hover:bg-surface',
                st.kind === 'now' && on === st ? 'ring-2 ring-brand/25' : '',
              )}
            >
              <span aria-hidden="true" className={cx('grid size-[18px] shrink-0 place-items-center rounded-full text-[9px] font-extrabold', TRAIL_DOT[st.kind])}>
                {mark(st.kind)}
              </span>
              {st.who}
              <span className="sr-only"> · {st.what}</span>
            </button>
          </li>
        ))}
      </ol>
      {on ? (
        /* the picked step in words: its word in its colour (Now in blue), then who, when and why */
        <p className={cx('flex items-start gap-1.5 rounded-md px-2 py-1 text-11 leading-4', on.kind === 'now' ? 'bg-brand-tint-weak text-heading' : 'bg-sunken text-ds-secondary')}>
          <b className={cx('shrink-0 font-semibold', TRAIL_WORD[on.kind])}>{on.what}</b>
          <span className="min-w-0">
            {on.detail}
            {on.note ? <span className="text-heading"> · “{on.note}”</span> : null}
            {on.changed ? <span className="text-heading"> · Changed: {on.changed}</span> : null}
          </span>
        </p>
      ) : null}
    </div>
  );
}

/* 4 Dec 2026 · `only`: on a card, the address of the photo on screen — its own AI read only (‹ › moves to the next) */
function SurveyDetail({ api, item, compact = false, only = null }) {
  const row = item.row;
  const { want, reads } = useReads(api, row);
  const qs = questionsOf(row, null).filter((q) => q.type !== 'file_upload');
  const files = filesOf(row);
  const edits = Array.isArray(row.edits) ? row.edits : [];
  const chain = (row.levels || []).filter(Boolean);
  return (
    <div className="flex flex-col gap-3">
      {item.sentBack && chain.length < 2 ? (
        <div className="flex items-start gap-2 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
          <Icon name="replay" size="sm" className="mt-0.5" />
          <span>
            <b className="font-semibold">Sent back by {item.sentBack.by_name || item.sentBack.role || 'the next level'}{item.sentBack.role && item.sentBack.by_name ? ` (${item.sentBack.role})` : ''}</b>
            {item.sentBack.note ? `: ${item.sentBack.note}` : ''}
          </span>
        </div>
      ) : null}
      {compact ? null : <AIChecks checks={item.checks || []} />}
      {/* 3 Dec 2026 · a prescriptions answer: what the AI does and doesn't look at */}
      {row.rx?.product ? (
        <p className="text-12 leading-[17px] text-ds-muted">
          The AI looks only for {String(row.rep || 'the rep').split(' ')[0]}’s product on this survey ({row.rx.product}). It doesn’t read other medicines.
        </p>
      ) : null}
      {chain.length > 1 ? <ApprovalTrail row={row} /> : null}
      {/* the approvers' changes: on their ✎ step in the timeline when there is one; a box only without it */}
      {(chain.length < 2 ? edits : loneEdits(row)).length ? (
        <div className="flex flex-col gap-1 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
          {(chain.length < 2 ? edits : loneEdits(row)).slice(-6).map((e, i) => (
            <span key={i}>
              <b className="font-semibold">{e.by_name || 'An approver'}</b> changed {e.label || 'an answer'}
              {typeof e.before !== 'object' && typeof e.after !== 'object' && String(e.before ?? '').length < 40 ? `: ${e.before ?? '—'} → ${e.after ?? '—'}` : ''}
            </span>
          ))}
        </div>
      ) : null}
      {files.length ? (
        want && !reads ? (
          <p role="status" className="flex items-center gap-1.5 text-12 text-ds-muted">
            <Icon name="spinner pi-spin" size="sm" />
            Loading what the AI read…
          </p>
        ) : (
          (only && files.some(([, f]) => f.url === only) ? files.filter(([, f]) => f.url === only) : files).map(([key, f, where]) => <FileBlock key={`${key}|${f.url}`} api={api} f={f} where={where} read={reads?.[key]?.[f.url]} response={row.response} inCard={compact} />)
        )
      ) : null}
      {qs.length ? (
        /* 4 Dec 2026 · the answers as one list: the question small and grey, the answer under it, a hairline between */
        <dl aria-label="Answers" className="flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface">
          {qs.map((a, i) => (
            <div key={a.id || i} className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
              <dt className="text-12 leading-4 text-ds-muted [overflow-wrap:anywhere]">{fillLabel(a.label, row.subject)}</dt>
              <dd className="min-w-0 [&_p]:text-[15px] [&_p]:font-semibold">
                <ReadAnswer q={a} value={answerOf(row, a.id)} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/* ---- Edit and approve: the survey's own inputs, filled with the rep's answers ---- */

/* 3 Dec 2026 · in Edit: the photo you are correcting, as a small "Tap to view" row that opens right there in the
   sheet (zoom inside it) — never a new screen. A PDF stays a file row. */
function EditorFile({ api, f, response }) {
  const isImg = IMG_RX.test(f.name || f.url || '');
  const photos = usePhotos(api, isImg && f.url ? [{ url: f.url, response }] : []);
  const src = f.url ? photos.get(f.url) : null;
  if (!isImg) {
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-12 font-semibold text-heading">
        <Icon name="file-pdf" size="sm" className="shrink-0 text-brand-text" />
        <span className="min-w-0 truncate">{f.name || 'File'}</span>
      </span>
    );
  }
  return <PhotoThumb src={src} name={f.name || 'Photo'} size={f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : ''} loading={Boolean(f.url) && !src && photos.has(f.url)} />;
}

/* 4 Dec 2026 · THE DOCTOR OF ONE PRESCRIPTION, for the approver (Edit), as one row of "Checked by the AI": tap the
   name and it is a search box in place; under it a short list (about four rows, it scrolls) — the rep's doctors
   closest to the name the AI read first, or what the typing finds among all the rep's doctors. One line a doctor. A
   different doctor is kept with the edit; ✓ moves the photo to that doctor's answer. */
function DoctorPick({ api, row, read, value, onChange }) {
  const was = { name: row.subject?.name || '', label: row.subject?.label || row.subject?.name || 'No doctor' };
  const cur = value || was;
  const moved = Boolean(value && value.name !== was.name);
  const [open, setOpen] = useState(false);
  const [near, setNear] = useState(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open || near || typeof api?.rxMatch !== 'function') return undefined;
    let gone = false;
    Promise.resolve(api.rxMatch({ campaign: row.campaign, name: read || '', response: row.response }))
      .then((m) => !gone && setNear(m || { doctors: [] }))
      .catch(() => !gone && setNear({ doctors: [] }));
    return () => {
      gone = true;
    };
  }, [api, open, near, read, row.campaign, row.response]);
  useEffect(() => {
    if (!open || !q.trim() || typeof api?.rxMatch !== 'function') {
      setFound(null);
      return undefined;
    }
    let gone = false;
    setBusy(true);
    const t = setTimeout(() => {
      Promise.resolve(api.rxMatch({ campaign: row.campaign, q, response: row.response }))
        .then((m) => !gone && setFound(m?.doctors ?? []))
        .catch(() => !gone && setFound([]))
        .finally(() => !gone && setBusy(false));
    }, 220);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [api, open, q, row.campaign, row.response]);
  const close = () => {
    setOpen(false);
    setQ('');
  };
  const pick = (d) => {
    onChange(d.name === was.name ? null : { name: d.name, label: d.label });
    close();
  };
  const typing = Boolean(q.trim());
  const list = typing ? found || [] : near?.doctors || [];
  const best = !typing && near && (near.pick || (near.fit || 0) > 0) ? list[0]?.name : null;
  const differs = read && read.replace(/[^a-z]/gi, '').toLowerCase() !== String(cur.label).replace(/[^a-z]/gi, '').toLowerCase();
  return (
    <dd className="flex flex-col gap-1">
      {open ? (
        <div className="-mx-1 flex h-7 w-[calc(100%+8px)] items-center gap-1.5 rounded-md border border-brand-fill bg-surface px-1.5">
          <Icon name="search" size="var(--fs-10, 10px)" className="shrink-0 text-ds-muted" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={`docs-${row.response}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') close();
              if (e.key === 'Enter' && list[0]) {
                e.preventDefault();
                pick(list[0]);
              }
            }}
            onBlur={close}
            placeholder={cur.label}
            aria-label={`Doctor: search ${String(row.rep || 'the rep').split(' ')[0]}’s doctors`}
            className="h-full min-w-0 flex-1 bg-transparent text-13 font-semibold text-heading placeholder:font-semibold placeholder:text-ds-muted focus:outline-none"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Doctor: ${cur.label}. Change it`}
          className="-mx-1 flex h-7 w-[calc(100%+8px)] items-center gap-1.5 rounded-md border border-transparent px-1 text-left hover:border-line focus-visible:border-brand-fill"
        >
          <span className={cx('min-w-0 flex-1 truncate text-13 font-semibold text-heading', moved && 'rounded bg-warning-wash px-1')}>{cur.label}</span>
          <Icon name="pencil" size="var(--fs-10, 10px)" className="shrink-0 text-ds-muted" />
        </button>
      )}
      {open ? (
        <ul id={`docs-${row.response}`} role="listbox" aria-label="Doctors" className="-mx-1 max-h-[148px] overflow-y-auto overscroll-contain rounded-md border border-line bg-surface">
          {(typing ? busy && !found : !near) ? (
            <li className="flex h-9 items-center gap-1.5 px-2 text-12 text-ds-muted">
              <Icon name="spinner pi-spin" size="var(--fs-10, 10px)" />
              {typing ? 'Searching…' : 'Finding the closest…'}
            </li>
          ) : null}
          {typing && found && !found.length ? <li className="flex h-9 items-center px-2 text-12 text-ds-muted">No doctor matches “{q.trim()}”.</li> : null}
          {list.map((d) => {
            const on = d.name === cur.name;
            const meta = String(d.meta || '').trim();
            return (
              <li key={d.name}>
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={() => pick(d)}
                  className={cx('flex h-9 w-full items-center gap-1.5 border-b border-line-subtle px-2 text-left last:border-b-0', on ? 'bg-brand-tint-weak' : 'hover:bg-sunken')}
                >
                  <span className="min-w-0 flex-1 truncate text-12">
                    <b className="font-semibold text-heading">{d.label}</b>
                    {meta ? <span className="text-ds-muted"> · {meta}</span> : null}
                  </span>
                  {on ? (
                    <Icon name="check" size="var(--fs-10, 10px)" className="shrink-0 text-brand-text" />
                  ) : d.name === best ? (
                    <span className="shrink-0 rounded-full bg-brand-tint px-1.5 text-10 font-semibold leading-4 text-brand-text">Closest</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {!open && differs ? <span className="text-11 text-ds-muted">The photo says “{read}”</span> : null}
      {!open && moved ? (
        <span className="text-11 text-warning-text">
          Moves from {was.label} when you ✓ ·{' '}
          <button type="button" onClick={() => onChange(null)} className="font-semibold underline underline-offset-2">
            Keep
          </button>
        </span>
      ) : null}
    </dd>
  );
}

/* 4 Dec 2026 · ONE ANSWER, CHANGED IN ITS OWN ROW (✏): a number box (digits only), a line or a few lines of text,
   choices / Yes-No as chips (several for a multi-choice), the date picker, 1–5 for a rating, the scale's numbers. A
   changed one is marked (yellow) with what it was. Anything else (a map, a file, a login, a group) keeps its full
   editor below the list. */
const ROW_TYPES = ['number', 'short_text', 'text', 'paragraph', 'long_text', 'multiple_choice', 'dropdown', 'checkboxes', 'date', 'rating', 'linear_scale'];
const showWas = (q, v) => (v == null || v === '' || (Array.isArray(v) && !v.length) ? '—' : Array.isArray(v) ? v.join(', ') : q.type === 'date' ? String(v).split('-').reverse().join('/') : String(v));
function EditRow({ q, label, value, was, onChange }) {
  const changed = JSON.stringify(value ?? null) !== JSON.stringify(was ?? null);
  const box = cx(
    'h-10 w-full rounded-lg border bg-surface px-3 text-[15px] font-semibold text-heading placeholder:font-normal placeholder:text-placeholder focus:border-brand-fill focus:outline-none',
    changed ? 'border-warning bg-warning-wash' : 'border-line-strong',
  );
  const chip = (on) =>
    cx('min-h-9 rounded-full border px-3 text-13 font-semibold transition-colors', on ? 'border-brand-fill bg-brand-tint text-brand-text' : 'border-line-strong bg-surface text-ds-secondary hover:bg-sunken');
  const opts = Array.isArray(q.options) && q.options.length ? q.options : q.studio_type === 'yesno' ? ['Yes', 'No'] : [];
  let field;
  if (q.type === 'number') {
    field = (
      <input
        type="text"
        inputMode="decimal"
        value={value ?? ''}
        placeholder="0"
        aria-label={label}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
          onChange(/^\d+(\.\d+)?$/.test(t) ? Number(t) : t);
        }}
        className={cx(box, 'tabular-nums')}
      />
    );
  } else if (q.type === 'paragraph' || q.type === 'long_text') {
    field = (
      <textarea
        rows={2}
        value={value ?? ''}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className={cx(box, 'h-auto min-h-16 resize-y py-2 text-14 font-medium leading-5')}
      />
    );
  } else if ((q.type === 'multiple_choice' || q.type === 'dropdown') && opts.length && opts.length <= 8) {
    field = (
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {opts.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={chip(value === o)}>
            {o}
          </button>
        ))}
      </div>
    );
  } else if ((q.type === 'multiple_choice' || q.type === 'dropdown') && opts.length) {
    field = (
      <select value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)} className={box}>
        <option value="">Choose…</option>
        {opts.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else if (q.type === 'checkboxes' && opts.length) {
    const list = Array.isArray(value) ? value : [];
    field = (
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {opts.map((o) => {
          const on = list.includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? list.filter((x) => x !== o) : [...list, o])} className={chip(on)}>
              {on ? '✓ ' : ''}
              {o}
            </button>
          );
        })}
      </div>
    );
  } else if (q.type === 'date') {
    field = <input type="date" value={/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : ''} aria-label={label} onChange={(e) => onChange(e.target.value)} className={box} />;
  } else if (q.type === 'rating' || q.type === 'linear_scale') {
    const lo = q.type === 'rating' ? 1 : Number(q.min ?? 1);
    const hi = q.type === 'rating' ? Number(q.max || 5) : Number(q.max ?? 5);
    field = (
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => lo + i).map((n) => (
          <button key={n} type="button" role="radio" aria-checked={Number(value) === n} onClick={() => onChange(n)} className={cx(chip(Number(value) === n), 'w-10 px-0 tabular-nums')}>
            {q.type === 'rating' ? `${n}★` : n}
          </button>
        ))}
      </div>
    );
  } else {
    field = <input type="text" value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)} className={box} />;
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-3 py-2.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-12 leading-4 text-ds-muted [overflow-wrap:anywhere]">{label}</span>
        {changed ? (
          <span className="flex shrink-0 items-center gap-1 text-11 text-warning-text">
            was {showWas(q, was)}
            <button type="button" onClick={() => onChange(was)} className="font-semibold underline underline-offset-2">
              Undo
            </button>
          </span>
        ) : null}
      </span>
      {field}
    </div>
  );
}

/* 4 Dec 2026 · `only`: the address of the photo on the card's screen — on a card, Edit corrects that photo only (the
   card's ‹ › moves to the next one; every change is kept and ✓ sends them all) */
function SurveyEditor({ api, item, forms, value, onChange, only = null, onAsk = null }) {
  const row = item.row;
  const { want, reads } = useReads(api, row);
  const qs = questionsOf(row, forms);
  const work = value?.work || {};
  /* the files, once their reads are here: each with what the AI read and the rep's corrections, to correct further */
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || (want && !reads)) return;
    filled.current = true;
    onChange((v) => {
      const w = { ...(v?.work || {}) };
      qs.filter((q) => q.type === 'file_upload').forEach((q) => {
        const list = Array.isArray(w[q.id]) ? w[q.id] : [];
        w[q.id] = list.map((f) => (f && f.url && !f.ai ? { ...f, ...(reviewFile(f, reads?.[q.id]?.[f.url])?.ai ? { ai: reviewFile(f, reads?.[q.id]?.[f.url]).ai } : {}) } : f));
      });
      return { ...v, work: w };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, reads]);
  const set = (id, v) => onChange((cur) => ({ ...cur, work: { ...(cur?.work || {}), [id]: v } }));
  /* 4 Dec 2026 · ON A CARD, A PRESCRIPTION'S OWN LINES ARE THE EDITORS: the product (on it / not on it), the doctor
     (tap: the rep's closest doctors and a search), the date (the date picker) — the same three lines the card shows,
     each changed in place; nothing else to open */
  const rxRows = (q, list, f) => {
    const ph = (row.rx?.photos || []).find((x) => x.url === f.url) || {};
    const product = row.rx?.product || 'The product';
    const found = value?.rx_found && f.url in value.rx_found ? value.rx_found[f.url] : Boolean(ph.found);
    const foundChanged = Boolean(value?.rx_found && f.url in value.rx_found && value.rx_found[f.url] !== Boolean(ph.found));
    const dateKey = f.ai?.fields && Object.keys(f.ai.fields).find((k) => /date/i.test(k));
    const dateVal = dateKey ? f.ai.fields[dateKey] : value?.rx_date?.[f.url] ?? ph.date ?? '';
    const dateWas = dateKey ? (f.ai.orig || f.ai.fields)[dateKey] : ph.date ?? '';
    const setDate = (val) =>
      dateKey
        ? set(q.id, list.map((x) => (x.url === f.url ? { ...x, touched: true, ai: { ...x.ai, orig: x.ai.orig || { ...x.ai.fields }, fields: { ...x.ai.fields, [dateKey]: val } } } : x)))
        : onChange((cur) => ({ ...cur, rx_date: { ...(cur?.rx_date || {}), [f.url]: val } }));
    /* the count as sent (the rep's, else the AI's) is what "was" means here */
    const qtyWas = ph.qty != null ? Number(ph.qty) : null;
    const qtyVal = value?.rx_qty && f.url in value.rx_qty ? value.rx_qty[f.url] : qtyWas;
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(String(dateVal || '').trim());
    const iso = m ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
    const mark = (ok) => (
      <span aria-hidden="true" className={cx('mt-1 grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-extrabold', ok ? 'bg-success-wash text-success' : 'bg-danger-wash text-danger-text')}>
        {ok ? '✓' : '✕'}
      </span>
    );
    return (
      <dl className="flex flex-col divide-y divide-line-subtle rounded-lg border border-line bg-surface">
        <div className="flex items-start gap-2 px-2.5 py-1.5">
          {mark(found)}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <dt className="flex items-baseline justify-between gap-2 text-11 leading-4 text-ds-muted">
              <span className="min-w-0 truncate">{product}</span>
              {found ? <span className="shrink-0">How many</span> : null}
            </dt>
            {/* 7 Dec 2026 · Found (and how many, counted up or down) — or Not found, and the rep can be asked to retake or
               reupload it */}
            <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {found ? (
                <span className="inline-flex h-7 items-center gap-1 rounded-full bg-success-wash px-2.5 text-12 font-bold text-success">
                  <Icon name="check" size="sm" />
                  Found
                </span>
              ) : (
                <span className="inline-flex h-7 items-center gap-1 rounded-full bg-danger-wash px-2.5 text-12 font-bold text-danger-text">
                  <Icon name="times" size="sm" />
                  Not found
                </span>
              )}
              {found ? (
                <span className="ml-auto">
                  <RxQtyMini
                    label={`How many ${product}`}
                    value={qtyVal}
                    changed={qtyVal !== qtyWas}
                    onChange={(n) => onChange((cur) => ({ ...cur, rx_qty: { ...(cur?.rx_qty || {}), [f.url]: n } }))}
                  />
                </span>
              ) : null}
            </dd>
            <button
              type="button"
              onClick={() => onChange((cur) => ({ ...cur, rx_found: { ...(cur?.rx_found || {}), [f.url]: !found } }))}
              className="self-start text-12 font-semibold text-brand-text underline-offset-2 hover:underline"
            >
              {found ? 'Not found on this photo?' : 'It is on it — mark found'}
            </button>
            {!found && onAsk ? (
              <span className="flex flex-wrap gap-1.5">
                {[
                  ['retake', 'camera', 'Ask to retake'],
                  ['reupload', 'upload', 'Ask to reupload'],
                ].map(([k, icon, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onAsk(k)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-12 font-semibold text-heading hover:bg-sunken"
                  >
                    <Icon name={icon} size="sm" />
                    {label}
                  </button>
                ))}
              </span>
            ) : null}
            {/* one short line for what changed (the product, the count) */}
            {foundChanged || (found && qtyVal !== qtyWas) || (found && qtyVal == null) ? (
              <span className="flex flex-wrap items-center gap-x-2 text-11 leading-4">
                {foundChanged ? <span className="text-warning-text">Changed from {ph.found ? 'Found' : 'Not found'}</span> : null}
                {found && qtyVal == null ? <span className="text-ds-muted">Type how many</span> : null}
                {found && !foundChanged && qtyVal != null && qtyVal !== qtyWas ? (
                  <span className="text-warning-text">
                    {qtyWas != null ? `Count sent as ${qtyWas}` : 'Not counted when sent'}
                    {qtyWas != null ? (
                      <>
                        {' · '}
                        <button
                          type="button"
                          onClick={() => onChange((cur) => ({ ...cur, rx_qty: { ...(cur?.rx_qty || {}), [f.url]: qtyWas } }))}
                          className="font-semibold underline underline-offset-2"
                        >
                          Undo
                        </button>
                      </>
                    ) : null}
                  </span>
                ) : null}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-start gap-2 px-2.5 py-1.5">
          {mark(true)}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <dt className="text-11 leading-4 text-ds-muted">Doctor</dt>
            {doctorRow(f)}
          </div>
        </div>
        <div className="flex items-start gap-2 px-2.5 py-1.5">
          {mark(Boolean(dateVal))}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <dt className="text-11 leading-4 text-ds-muted">Date on it</dt>
            <dd>
              <input
                type="date"
                value={iso}
                onChange={(e) => {
                  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value);
                  setDate(d ? `${d[3]}/${d[2]}/${d[1]}` : '');
                }}
                aria-label="Date on the prescription"
                className={cx(
                  '-mx-1 h-7 w-[calc(100%+8px)] rounded-md border border-transparent bg-transparent px-1 text-13 font-semibold text-heading hover:border-line focus:border-brand-fill focus:bg-surface focus:outline-none',
                  String(dateVal || '') !== String(dateWas || '') && 'bg-warning-wash',
                )}
              />
            </dd>
          </div>
        </div>
      </dl>
    );
  };
  /* a prescription's doctor, as one row of what the AI read (tap: the rep's closest doctors and a search) */
  const doctorRow = (f) => (
    <DoctorPick
      api={api}
      row={row}
      read={(row.rx?.photos || []).find((x) => x.url === f.url)?.read || ''}
      value={value?.rx_doctor?.[f.url] || null}
      onChange={(d) => onChange((cur) => ({ ...cur, rx_doctor: { ...(cur?.rx_doctor || {}), [f.url]: d } }))}
    />
  );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-12 text-ds-secondary">Change what’s wrong, then approve. The rep and Tracking see each change.</p>
      {qs.map((q, i) => {
        const v = work[q.id];
        /* a run of simple answers: one list, each answer changed in its row (drawn once, at the run's first) */
        if (ROW_TYPES.includes(q.type)) {
          if (i > 0 && ROW_TYPES.includes(qs[i - 1].type)) return null;
          const run = [];
          for (let k = i; k < qs.length && ROW_TYPES.includes(qs[k].type); k += 1) run.push(qs[k]);
          return (
            <div key={q.id} className="flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface">
              {run.map((x) => (
                <EditRow key={x.id} q={x} label={fillLabel(x.label, row.subject)} value={work[x.id]} was={answerOf(row, x.id)} onChange={(nv) => set(x.id, nv)} />
              ))}
            </div>
          );
        }
        if (q.type === 'login') {
          return (
            <div key={q.id} className="flex flex-col gap-1.5 rounded-xl border border-line p-3">
              <p className="text-13 font-semibold text-heading">{fillLabel(q.label, row.subject)}</p>
              <ReadAnswer q={q} value={answerOf(row, q.id)} />
              <span className="text-11 text-ds-muted">A login can’t be changed here.</span>
            </div>
          );
        }
        if (q.type === 'file_upload') {
          const list = Array.isArray(v) ? v : [];
          const shown = only && list.some((f) => f.url === only) ? list.filter((f) => f.url === only) : list;
          const at = only ? list.findIndex((f) => f.url === only) : -1;
          return (
            <div key={q.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <p className="text-13 font-semibold text-heading">
                <span className="font-medium text-ds-muted">{i + 1}. </span>
                {fillLabel(q.label, row.subject)}
                {at >= 0 && list.length > 1 ? <span className="font-medium text-ds-muted"> · photo {at + 1} of {list.length}</span> : null}
              </p>
              {want && !reads ? (
                <p role="status" className="flex items-center gap-1.5 text-12 text-ds-muted">
                  <Icon name="spinner pi-spin" size="sm" />
                  Loading what the AI read…
                </p>
              ) : null}
              {shown.map((f) => (
                <div key={f.url} className="flex min-w-0 flex-col gap-1.5">
                  {/* on a card the photo is already on top: no second copy of it here */}
                  {only ? null : <EditorFile api={api} f={f} response={row.response} />}

                  {row.rx && only ? (
                    rxRows(q, list, f)
                  ) : f.ai ? (
                    <AiCheck
                      f={f}
                      edit
                      slot={row.rx ? (k) => (/doctor/i.test(k) ? doctorRow(f) : null) : null}
                      onPatch={(fn) => set(q.id, list.map((x) => (x.url === f.url ? { ...x, ai: fn(x.ai), touched: true } : x)))}
                    />
                  ) : row.rx ? (
                    <div className="flex flex-col gap-0.5 rounded-md border border-line bg-surface px-2.5 py-1.5">
                      <span className="text-11 leading-4 text-ds-muted">Doctor</span>
                      {doctorRow(f)}
                    </div>
                  ) : reads ? (
                    <span className="text-11 text-ds-muted">Nothing read from this file to correct.</span>
                  ) : null}
                </div>
              ))}
            </div>
          );
        }
        return (
          <QuestionCard
            key={q.id}
            q={{ ...q, label: fillLabel(q.label, row.subject), ...(q.table ? { rowsLocked: true } : {}) }}
            index={i}
            value={v}
            onChange={(x) => set(q.id, x)}
            api={api}
            response={row.response}
            answers={work}
          />
        );
      })}
    </div>
  );
}

/* the answers the editor starts from: the rep's, by question */
const startValues = (row) => ({ work: Object.fromEntries((row.answers || []).filter((a) => a && a.id).map((a) => [a.id, a.answer])) });
const editedOf = (row, value) => changedAnswers(row, valuesBack(value?.work || {}));
/* 4 Dec 2026 · the prescriptions whose doctor the approver changed: { photo address: doctor (Lead) } */
const rxFlagsOf = (row, value) => {
  const ph = Object.fromEntries((row?.rx?.photos || []).map((p) => [p.url, p]));
  const found = Object.fromEntries(Object.entries(value?.rx_found || {}).filter(([u, v]) => ph[u] && Boolean(ph[u].found) !== v).map(([u, v]) => [u, v ? 1 : 0]));
  const date = Object.fromEntries(Object.entries(value?.rx_date || {}).filter(([u, v]) => ph[u] && String(ph[u].date || '') !== String(v || '')));
  const qty = Object.fromEntries(Object.entries(value?.rx_qty || {}).filter(([u, v]) => ph[u] && v != null && Number(ph[u].qty ?? -1) !== Number(v)));
  return { found, date, qty };
};
const doctorsOf = (row, value) =>
  Object.fromEntries(Object.entries(value?.rx_doctor || {}).filter(([, d]) => d && d.name && d.name !== row?.subject?.name).map(([u, d]) => [u, d.name]));

/* ---- the screen ---- */

const NO_FORMS = {};
const LEVELS = [{ key: 'You', name: 'Your approval' }];
const CHIPS = ['all', 'need', 'flag', 'done', 'bad'];

export function ApprovalQueue({ api, approvals, undoMs = 5000 }) {
  const own = useApprovals(api, !approvals);
  const ap = approvals ?? own;
  const forms = ap.forms || NO_FORMS;
  const [note, setNote] = useState(null); // { tone, text }
  const items = useMemo(() => toItems([...ap.items, ...ap.done.filter((d) => !ap.items.some((p) => p.response === d.response))], forms), [ap.items, ap.done, forms]);

  /* the cards' pictures: the photos of what waits for you, and a map at each pin */
  const pendingUrls = useMemo(
    () =>
      ap.items
        .flatMap((r) => filesOf(r).map(([, f]) => ({ f, response: r.response })))
        .filter(({ f }) => IMG_RX.test(f.name || f.url))
        .map(({ f, response }) => ({ url: f.url, response }))
        .slice(0, 60),
    [ap.items],
  );
  const photos = usePhotos(api, pendingUrls);
  /* 7 Dec 2026 · THE APPROVAL CARDS (as Pulse's): an answer opens as a card inside the app — its photos on top (a swipe
     moves between them), the AI's check, the product Found (how many) or Not found (Ask to retake / reupload), the
     answers; Return · Reject · Edit · Approve at the bottom; the ones before and after peek at the sides */
  const rootRef = useRef(null);
  const [peekId, setPeekId] = useState(null);
  const [peekMi, setPeekMi] = useState({});
  const [peekMode, setPeekMode] = useState(null); // null | 'edit' | 'reject' | 'return'
  const [peekVal, setPeekVal] = useState(null);
  const [peekNote, setPeekNote] = useState('');
  /* 2 Dec 2026 · the cards' maps are real Google maps (zoom out to the state, Move map) — the same key the rep's map uses */
  const loadMap = useCallback(() => loadMaps(api), [api]);
  const toCard = (it) => {
    const row = it.row;
    const media = [
      ...filesOf(row)
        .filter(([, f]) => IMG_RX.test(f.name || f.url))
        .map(([key, f, where]) => ({ id: `${key}|${f.url}`, url: f.url, kind: 'photo', label: where || questionsOf(row, forms).find((q) => q.id === key)?.label || 'Photo', src: photos.get(f.url) || null })),
      ...placesOf(row).map((p, i) => ({ id: `pin${i}`, kind: 'map', label: p.name || 'Pin', ownZoom: true, node: <LiveMap load={loadMap} point={p} label={p.name || ''} /> })),
    ];
    return {
      id: it.id,
      type: { label: it.type.name, icon: it.type.icon, color: it.type.color },
      title: it.title,
      /* 4 Dec 2026 · one colour per doctor / distributor everywhere: the rep's circles, the rep's cards, this card */
      toneKey: row.subject?.name || it.person.id || it.title,
      /* 4 Dec 2026 · a card about the rep (no doctor / distributor) has their name as its title: the line under it is
         only when, not the name again */
      subtitle: (() => {
        const w = whenText(row.submitted_on);
        const self = String(it.title || '').trim().toLowerCase() === String(it.person.name || '').trim().toLowerCase();
        if (!self) return [it.person.name, w].filter(Boolean).join(' · ');
        return w ? `Sent ${w.charAt(0).toLowerCase()}${w.slice(1)}` : '';
      })(),
      amount: null,
      score: null,
      checks: it.checks || [],
      /* 4 Dec 2026 · a prescription's card: the checks of the photo on screen only */
      mediaChecks: it.photoChecks ? media.map((m) => it.photoChecks[m.url] || null) : null,
      media,
      questionCount: (it.questions || []).length,
    };
  };

  const say = (tone, text) => {
    setNote({ tone, text });
    window.setTimeout(() => setNote(null), 5000);
  };
  const resultText = (r, edited) => {
    const e = r && r.erp;
    if (r && r.status === 'Pending') return `Approved${edited ? ' with your changes' : ''} · sent to the next approver.`;
    if (e && e.status === 'done') return `Approved · updated in the ERP (${e.entry}).`;
    if (e) return `Approved · not updated in the ERP: ${e.error || 'see the answer'}`;
    return edited ? 'Approved with your changes.' : 'Approved.';
  };
  const send = async (fn, ok) => {
    try {
      const r = await fn();
      say('success', ok(r));
    } catch (e) {
      say('danger', e?.message || 'Couldn’t save that. Try again.');
    } finally {
      await ap.reload();
    }
  };

  /* what Edit sends: only what changed (answers, doctors, per photo: found, date, how many) */
  const editPayload = (id, value) => {
    const row = items.find((x) => x.id === id)?.row;
    const answers = row ? editedOf(row, value) : [];
    const docs = row ? doctorsOf(row, value) : {};
    const flags = row ? rxFlagsOf(row, value) : { found: {}, date: {}, qty: {} };
    const hasRx = Object.keys(flags.found).length > 0 || Object.keys(flags.date).length > 0 || Object.keys(flags.qty).length > 0;
    const edited = answers.length > 0 || Object.keys(docs).length > 0 || hasRx;
    return {
      edited,
      body: {
        decision: edited ? 'edit_approve' : 'approve',
        note: '',
        ...(edited ? { answers: JSON.stringify(answers) } : {}),
        ...(Object.keys(docs).length ? { doctors: JSON.stringify(docs) } : {}),
        ...(hasRx ? { rx: JSON.stringify(flags) } : {}),
      },
    };
  };
  const pendingSet = new Set(ap.items.map((r) => r.response));
  const peekEntries = items.filter((it) => pendingSet.has(it.id)).map((it) => ({ id: it.id, it }));
  const peekIdx = peekEntries.findIndex((e) => e.id === peekId);
  const photosOf = (it) => toCard(it).media.filter((m) => m.kind === 'photo');
  const peekReset = () => {
    setPeekMode(null);
    setPeekVal(null);
    setPeekNote('');
  };
  const peekOpen = (id) => {
    if (!pendingSet.has(id)) return false;
    peekReset();
    setPeekId(id);
    return true;
  };
  const peekDecide = async (id, body, ok) => {
    const at = peekEntries.findIndex((e) => e.id === id);
    const next = peekEntries[at + 1]?.id || peekEntries[at - 1]?.id || null;
    peekReset();
    /* the next one slides in first, so the card on screen never disappears under the finger when the list reloads */
    setPeekId(next);
    await send(() => api.approval({ action: 'decide', response: id, to: 'rep', ...body }), ok);
  };
  const askBack = (it, kind) => {
    const product = it.row?.rx?.product || 'the product';
    const note = kind === 'retake' ? `Retake the photo: ${product} isn’t on it or can’t be read.` : `Upload the right prescription: ${product} isn’t on this one.`;
    setPeekMode('return');
    setPeekNote(note);
  };
  const peekHero = (e) => {
    const ps = photosOf(e.it);
    const n = ps.length;
    const k = (peekMi[e.id] || 0) % Math.max(1, n);
    const byUrl = e.it.row?.rx?.photos || [];
    return (
      <div data-peek-photo="" className="relative h-[calc(var(--peek-h,700px)*0.46)] min-h-[220px] w-full overflow-hidden bg-[#111317]">
        {n ? (
          <div
            data-peek-strip=""
            data-n={n}
            data-k={k}
            className="flex h-full will-change-transform"
            style={{ transform: `translate3d(${-k * 100}%, 0, 0)`, transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          >
            {ps.map((p, i) => (
              <div key={p.id} className="grid h-full w-full shrink-0 place-items-center">
                {p.src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.src} alt={`Photo ${i + 1} of ${n}`} draggable={false} className="max-h-full max-w-full select-none object-contain" />
                ) : (
                  <span className="text-12 text-white/70">Loading the photo…</span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="grid h-full place-items-center">
            <span className="grid size-20 place-items-center rounded-full text-[26px] font-bold text-white" style={{ background: docTone(e.it.row?.subject?.name || e.it.title) }}>
              {String(e.it.title || '?').replace(/^Dr\.?\s+/i, '').slice(0, 2).toUpperCase()}
            </span>
          </div>
        )}
        {n > 1 ? (
          <span className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" aria-hidden="true">
            {ps.map((p, i) => {
              const f = byUrl.find((x) => x.url === p.url);
              return (
                <i
                  key={p.id}
                  className={cx('h-1.5 rounded-full transition-all', i === k ? 'w-5' : 'w-1.5', f ? (f.found ? 'bg-success' : 'bg-danger') : 'bg-white', i === k ? 'opacity-100' : 'opacity-60')}
                />
              );
            })}
          </span>
        ) : null}
      </div>
    );
  };
  const peekBody = (e) => {
    const it = e.it;
    const row = it.row || {};
    const ps = photosOf(it);
    const k = (peekMi[e.id] || 0) % Math.max(1, ps.length);
    const url = ps[k]?.url || null;
    const rxp = (row.rx?.photos || []).find((x) => x.url === url) || null;
    const product = row.rx?.product || 'The product';
    const me = e.id === peekId;
    const mode = me ? peekMode : null;
    const ai = row.ai || {};
    const nf = (row.rx?.photos || []).filter((x) => !x.found).length;
    const why = row.rx?.photos?.length && nf ? `${product} not found${row.rx.photos.length > 1 ? ` on ${nf} of ${row.rx.photos.length}` : ''}` : String(ai.why || '').replace(/^(.*?):\s*not met\s*:\s*/i, '$1: ');
    const tone = row.auto || ai.state === 'clear' ? 'ok' : ai.state === 'clerk' ? 'warn' : '';
    const SEC = 'text-11 font-bold uppercase tracking-[0.06em] text-ds-muted';
    /* 7 Dec 2026 (user): one table, as the editor — rows split by lines, a small label over the value */
    const mk = (ok) => (
      <span aria-hidden="true" className={cx('mt-0.5 grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-extrabold', ok ? 'bg-success-wash text-success' : 'bg-danger-wash text-danger-text')}>
        {ok ? '✓' : '✕'}
      </span>
    );
    const kv = (label, value, mark) => (
      <div key={label} className="flex items-start gap-2 px-3 py-2">
        {mark === undefined ? null : mk(mark)}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <dt className="text-11 leading-4 text-ds-muted">{label}</dt>
          <dd className="break-words text-13 font-semibold text-heading">{value}</dd>
        </span>
      </div>
    );
    const TBL = 'flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface';
    const allPh = row.rx?.photos || [];
    const nPh = allPh.length;
    const havePh = allPh.filter((x) => x.found).length;
    const totPh = allPh.reduce((n, x) => n + (Number(x.qty) || 0), 0);
    const sentAt = (() => {
      const t = String(row.submitted_on || '');
      const d = new Date(t.replace(' ', 'T'));
      return Number.isNaN(d.getTime()) ? t : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${t.length > 10 ? ` · ${t.slice(11, 16)}` : ''}`;
    })();
    const details = [
      ['Code', row.subject?.code],
      ['HQ', row.subject?.hq || row.rep_hq],
      ['Sent', sentAt],
      ['Approver', [row.approver, row.level_role].filter(Boolean).join(' · ')],
      ['Time to decide', row.days ? `${row.days} days` : ''],
    ].filter((d) => d[1]);
    return (
      <div className="flex flex-col gap-3 px-4 pb-5 pt-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[20px] font-bold leading-7 text-heading">{it.title}</h3>
          <span className={cx('mt-1 inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-11 font-semibold', row.overdue ? 'bg-danger-wash text-danger-text' : 'bg-sunken text-ds-secondary')}>
            <Icon name="clock" size="var(--fs-10, 10px)" />
            {row.waited ?? 0} d{row.overdue ? ' · late' : ''}
          </span>
        </div>
        <p className="-mt-2 text-13 text-ds-secondary">
          <b className="font-semibold text-heading">{it.person.name}</b>
          {row.rep_hq ? ` · ${row.rep_hq}` : ''}
          {row.submitted_on ? ` · ${whenText(row.submitted_on)}` : ''}
        </p>
        <div className={cx('flex items-start gap-2 rounded-xl px-3 py-2.5 text-13', tone === 'ok' ? 'bg-success-wash text-success' : tone === 'warn' ? 'bg-warning-wash text-warning-text' : 'bg-sunken text-ds-secondary')}>
          <Icon name={tone === 'ok' ? 'check-circle' : tone === 'warn' ? 'exclamation-triangle' : 'eye'} size="sm" className="mt-0.5 shrink-0" />
          <span>
            <b className="font-bold">{row.auto ? 'Approved by the AI' : tone === 'ok' ? 'AI clear' : tone === 'warn' ? 'Needs a look' : 'No AI check'}</b>
            {why ? ` · ${why}` : ''}
          </span>
        </div>
        {mode === 'edit' ? (
          <SurveyEditor api={api} item={it} forms={forms} value={peekVal} onChange={setPeekVal} only={url} onAsk={(kind) => askBack(it, kind)} />
        ) : mode === 'reject' || mode === 'return' ? (
          <div className="flex flex-col gap-2">
            <span className="text-12 font-semibold text-ds-secondary">{mode === 'reject' ? 'Why it is rejected (the rep sees it)' : 'What the rep should fix'}</span>
            {mode === 'reject' ? (
              <span className="flex flex-wrap gap-1.5">
                {[...(row.rx ? [`${product} not on the prescription`, 'Not a prescription'] : []), ...generalReasons(row)].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setPeekNote(r)}
                    className={cx('h-8 rounded-full border px-3 text-12 font-semibold', peekNote === r ? 'border-danger-border bg-danger-wash text-danger-text' : 'border-line-strong bg-surface text-heading')}
                  >
                    {r}
                  </button>
                ))}
              </span>
            ) : null}
            <textarea
              value={peekNote}
              onChange={(ev) => setPeekNote(ev.target.value)}
              rows={3}
              aria-label="Reason"
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-14 text-heading focus:border-brand-fill focus:outline-none"
            />
          </div>
        ) : (
          <>
            {/* 7 Dec 2026 · the same card as Pulse's: PRESCRIPTION · ANSWERS · DETAILS */}
            {row.rx && url ? (
              <section className="flex flex-col gap-2">
                <h4 className={SEC}>
                  Prescription{nPh > 1 ? ` · photo ${k + 1} of ${nPh}` : ''}
                </h4>
                <dl className={TBL}>
                  <div className="flex items-start gap-2 px-3 py-2">
                    {mk(Boolean(rxp?.found))}
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <dt className="text-11 leading-4 text-ds-muted">{product} on the prescription</dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        {rxp?.found ? (
                          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-success-wash px-2.5 text-12 font-bold text-success">
                            <Icon name="check" size="sm" />
                            Found
                          </span>
                        ) : (
                          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-danger-wash px-2.5 text-12 font-bold text-danger-text">
                            <Icon name="times" size="sm" />
                            Not found
                          </span>
                        )}
                        {!rxp?.found && rxp?.anyway ? <span className="text-12 text-ds-secondary">sent anyway</span> : null}
                        {rxp?.found && rxp.qty != null ? <span className="ml-auto text-16 font-bold tabular-nums text-heading">× {rxp.qty}</span> : null}
                      </dd>
                      {!rxp?.found ? (
                        <span className="flex flex-wrap gap-1.5 pt-0.5">
                          {[
                            ['retake', 'camera', 'Ask to retake'],
                            ['reupload', 'upload', 'Ask to reupload'],
                          ].map(([kk, icon, label]) => (
                            <button
                              key={kk}
                              type="button"
                              onClick={() => askBack(it, kk)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-12 font-semibold text-heading hover:bg-sunken"
                            >
                              <Icon name={icon} size="sm" />
                              {label}
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  {kv('Doctor as read', rxp?.read || '—', Boolean(rxp?.read))}
                  {kv('Date on it', rxp?.date || '—', Boolean(rxp?.date))}
                </dl>
                {nPh > 1 ? (
                  <p className="text-12 text-ds-secondary">
                    {havePh} of {nPh} photos have {product}
                    {totPh ? ` · ${totPh} in all` : ''}
                  </p>
                ) : null}
              </section>
            ) : null}
            <section className="flex flex-col gap-2">
              <h4 className={SEC}>Answers</h4>
              <SurveyDetail api={api} item={it} compact only={url} />
            </section>
            {details.length ? (
              <section className="flex flex-col gap-2">
                <h4 className={SEC}>Details</h4>
                <dl className={TBL}>{details.map(([l, v]) => kv(l, v))}</dl>
              </section>
            ) : null}
          </>
        )}
      </div>
    );
  };
  const peekBar = (e) => {
    const it = e.it;
    const mode = e.id === peekId ? peekMode : null;
    const ghost = 'inline-flex h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-surface px-2 text-[10.5px] font-semibold text-ds-secondary hover:bg-sunken';
    if (mode === 'edit')
      return (
        <div className="flex items-center gap-2">
          <button type="button" onClick={peekReset} className="h-11 rounded-xl border border-line bg-surface px-4 text-14 font-semibold text-heading">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const p = editPayload(e.id, peekVal);
              peekDecide(e.id, p.body, (r) => resultText(r, p.edited));
            }}
            className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-xl bg-success px-5 text-14 font-bold text-white"
          >
            <Icon name="check" size="sm" />
            Save &amp; approve
          </button>
        </div>
      );
    if (mode === 'reject' || mode === 'return')
      return (
        <div className="flex items-center gap-2">
          <button type="button" onClick={peekReset} className="h-11 rounded-xl border border-line bg-surface px-4 text-14 font-semibold text-heading">
            Cancel
          </button>
          <button
            type="button"
            disabled={!peekNote.trim()}
            onClick={() =>
              mode === 'reject' && !it.redo
                ? peekDecide(e.id, { decision: 'reject', note: peekNote.trim() }, () => 'Rejected — the rep sees your reason.')
                : peekDecide(e.id, { decision: 'return', note: peekNote.trim() }, () => `Sent back to ${it.redo?.to || it.person.name} to redo.`)
            }
            className={cx('ml-auto inline-flex h-11 items-center gap-1.5 rounded-xl px-5 text-14 font-bold text-white disabled:opacity-50', mode === 'reject' ? 'bg-danger-text' : 'bg-brand-fill')}
          >
            <Icon name={mode === 'reject' ? 'times' : 'send'} size="sm" />
            {mode === 'reject' ? 'Reject' : 'Send back'}
          </button>
        </div>
      );
    return (
      <div className="flex items-center gap-2">
        {/* 7 Dec 2026 · ONE "no", as the survey is set: Send back (the rep redoes it) or Reject (final) */}
        <button type="button" className={cx(ghost, 'min-w-[64px] hover:text-danger-text')} onClick={() => { setPeekMode(it.redo ? 'return' : 'reject'); setPeekNote(''); }}>
          <Icon name={it.redo ? 'replay' : 'times'} size="sm" />
          {it.redo ? 'Send back' : 'Reject'}
        </button>
        {it.canEdit ? (
          <button type="button" className={ghost} onClick={() => { setPeekVal(startValues(it.row)); setPeekMode('edit'); }}>
            <Icon name="pencil" size="sm" />
            Edit
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => peekDecide(e.id, { decision: 'approve', note: '' }, (r) => resultText(r, false))}
          className="ml-auto inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success px-4 text-[15px] font-bold text-white"
        >
          <Icon name="check" size="sm" />
          Approve
        </button>
      </div>
    );
  };

  if (!ap.loaded) {
    return (
      <div role="status" aria-label="Loading" className="flex flex-col gap-3">
        <div className="h-16 animate-pulse rounded-xl bg-sunken" />
        <div className="h-10 animate-pulse rounded-xl bg-sunken" />
        <div className="h-48 animate-pulse rounded-xl bg-sunken" />
      </div>
    );
  }
  const byAi = ap.done.filter((x) => x.auto).length;
  const days = ap.items[0]?.days ?? 3;
  return (
    <div ref={rootRef} className="flex flex-col gap-3">
      {ap.err ? (
        <p role="alert" className="flex items-center gap-2 rounded-lg bg-danger-wash px-3 py-2.5 text-13 font-semibold text-danger-text">
          <Icon name="exclamation-circle" size="sm" />
          {ap.err}
        </p>
      ) : null}
      {note ? (
        <p role="status" className={cx('flex items-center gap-2 rounded-lg px-3 py-2 text-12 font-medium', note.tone === 'danger' ? 'bg-danger-wash text-danger-text' : 'bg-success-wash text-success')}>
          <Icon name={note.tone === 'danger' ? 'exclamation-circle' : 'check-circle'} size="sm" />
          {note.text}
        </p>
      ) : null}
      {items.length ? (
        <ApprovalLayout
          title={null}
          items={items}
          levels={LEVELS}
          groupBy={['person', 'team', 'day']}
          subBy={['type', 'person', 'team', 'day']}
          chips={CHIPS}
          showAmount={false}
          bulk={{ label: 'Approve all' }}
          /* 7 Dec 2026 · one card for everything: a waiting answer opens as the peek card (no separate swipe deck) */
          views={['list']}
          undoMs={undoMs}
          defaultView="list"
          onOpenItem={peekOpen}
          barHidden={peekIdx >= 0}
          reasons={(it) => generalReasons(it?.row)}
          toCard={toCard}
          cardCover
          renderDetail={(it, o) => {
            /* on a card: the photo on screen (its address), so the details are that photo's own */
            const media = o?.card && o.mediaIndex != null ? toCard(it).media.filter((m) => m.url) : [];
            const only = media.length ? media[((o.mediaIndex % media.length) + media.length) % media.length].url : null;
            return <SurveyDetail api={api} item={it} compact={Boolean(o?.card)} only={only} />;
          }}
          editor={{
            can: (it) => Boolean(it?.canEdit),
            init: (it) => startValues(it.row),
            changed: (it, v) => editedOf(it.row, v).length > 0 || Object.keys(doctorsOf(it.row, v)).length > 0 || Object.keys(rxFlagsOf(it.row, v).found).length > 0 || Object.keys(rxFlagsOf(it.row, v).date).length > 0 || Object.keys(rxFlagsOf(it.row, v).qty).length > 0,
            render: ({ item, value, onChange, mediaIndex }) => {
              /* on a card: the photo on screen (its address), so Edit corrects that one */
              const media = mediaIndex == null ? [] : toCard(item).media.filter((m) => m.url);
              const only = media.length ? media[((mediaIndex % media.length) + media.length) % media.length].url : null;
              return <SurveyEditor key={item.id} api={api} item={item} forms={forms} value={value} onChange={onChange} only={only} />;
            },
          }}
          onApprove={(ids) =>
            send(
              () => (ids.length === 1 ? api.approval({ action: 'decide', response: ids[0], decision: 'approve', note: '' }) : api.approval({ action: 'approve_all', responses: JSON.stringify(ids) })),
              (r) => (ids.length === 1 ? resultText(r, false) : `Approved ${r?.approved ?? ids.length}.`),
            )
          }
          onEditApprove={(id, value) => {
            const p = editPayload(id, value);
            return send(() => api.approval({ action: 'decide', response: id, ...p.body }), (r) => resultText(r, p.edited));
          }}
          onReject={(id, reason) => {
            const it = items.find((x) => x.id === id);
            return it?.redo
              ? send(() => api.approval({ action: 'decide', response: id, decision: 'return', note: reason }), () => `Sent back to ${it.redo.to} to redo.`)
              : send(() => api.approval({ action: 'decide', response: id, decision: 'reject', note: reason }), () => 'Rejected — the rep sees your reason.');
          }}
        />
      ) : (
        <p className="py-8 text-center text-12 text-ds-muted">Nothing to approve. Answers from your team that need approval show up here.</p>
      )}
      {byAi ? (
        <p className="flex items-start gap-2 text-12 text-ds-muted">
          <Icon name="verified" size="sm" className="mt-px shrink-0 text-brand-text" />
          <span>
            {byAi} {byAi === 1 ? 'was' : 'were'} clear and approved by the AI.
          </span>
        </p>
      ) : null}
      <p className="text-center text-12 text-ds-muted">Approve within {days} days. Rejecting is final: the rep sees your reason.</p>
      <PeekCards
        open={peekIdx >= 0}
        frame={rootRef}
        originOf={(id) => rootRef.current?.querySelector(`[data-peek="${CSS.escape(id)}"]`) || null}
        entries={peekEntries}
        index={Math.max(0, peekIdx)}
        onIndex={(i) => {
          if (!peekEntries[i]) return;
          peekReset();
          setPeekId(peekEntries[i].id);
        }}
        onClose={() => {
          peekReset();
          setPeekId(null);
        }}
        title={(e) => e.it.title}
        hero={peekHero}
        body={peekBody}
        bar={peekBar}
        tools={() => null}
        onPhotoStep={(id, to) => setPeekMi((m) => ({ ...m, [id]: to }))}
      />
    </div>
  );
}
