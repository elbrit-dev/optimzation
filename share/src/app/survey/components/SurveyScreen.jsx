'use client';

import { cloneElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Icon, StatusPill, cx } from '@/design-system';
import { daysLeft, dueText, isAnswered, rowState, shortDate, targetOf } from '../data/shape';
import { AddSubjectsSheet } from './AddSubjectsSheet';
import { AnnouncementScreen } from './AnnouncementScreen';
import { CircleBadge, RecordTabs, StateBar, initialsOf, rowsOfTab } from './RecordTabs';
import { useBottomNavGap } from './SubjectForm';
import { NodeCircles, StatusTags, docTone } from './NodeCircles';
import { SwipeDeck, ViewSwitch } from '@/app/approval-layout/components/swipe/SwipeParts';
import L from '@/app/approval-layout/components/look.module.css';
import { rxFirst } from '../data/rx';
import { PeekCards } from './PeekCards';
import { useFilePhoto } from './QuestionCard';
import { fileKey } from '../data/localFiles';

/* 26 Nov 2026 (later) · SURVEY STUDIO layout (the artifact the user designed): the progress says "N of M doctors
 * done" with a "History · N" button and "X to do · next: Dr …"; the strip shows the ones still TO DO (unfilled
 * first), then a "Done · N" chip; History shows the submitted ones (green) with a "To do" chip to go back; a
 * Self-tag survey's "+ Add doctor" is the last chip. The page's top bar says "Survey › Dr name".
 *
 * Before (same day): One survey — ONE PAGE for every survey in the app (26 Nov 2026):
 *
 *   ← <the survey's title>            (the page's top bar — SurveyPage / SurveyHome)
 *   from … · due …  /  Progress  2 of 146 submitted  ▓▓░░░░
 *   [To do · 144]  [Submitted · 2]  [All · 146]          (red / green / grey)
 *   [1 · A K Jaiswal] [2 · A K Rai] …                    (that tab's doctors / records as tags)
 *   the picked one: its card and its questions            (`form`)
 *
 * A tag shows that doctor's questions right here (no page of its own); a tab shows its doctors as tags and opens
 * the first. Back (the page's) leaves the survey. The page owns `tab`, the picked row (`openResponse`) and `form`.
 *
 * SELF-TAG, still open: "Add distributor" opens the sheet of the ones this rep covers; Done starts each
 * (survey_start_subject) and they join the list as Not started. PRE-TAG: head office filled the list — no Add.
 * EMPLOYEES: one row, the person's own answers (no tabs). MISSED: read-only. */

/* the tabs' colours: [not picked, picked] */
const TAB_TONE = {
  todo: ['border-danger-border bg-surface text-danger-text', 'border-danger-text bg-danger-wash text-danger-text'],
  done: ['border-success bg-surface text-success', 'border-success bg-success-wash text-success'],
  all: ['border-line bg-surface text-ds-secondary hover:border-line-strong', 'border-heading bg-heading text-on-brand'],
};

/* 4 Dec 2026 · the cards fill what is seen of the page: the box the page scrolls in, and how far down it can be seen
   (above the app's fixed bottom navigation) */
function scrollerOf(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const oy = window.getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}
function seenBox(sp) {
  const r = sp ? sp.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  let bottom = r.bottom;
  document.querySelectorAll('nav').forEach((n) => {
    const b = n.getBoundingClientRect();
    if (window.getComputedStyle(n).position === 'fixed' && b.height > 0 && b.height < 160 && Math.abs(b.bottom - window.innerHeight) < 3) bottom = Math.min(bottom, b.top);
  });
  return { top: Math.max(0, r.top), bottom };
}

/* 6 Dec 2026 · a photo survey's card top: the photo answered (from this phone first), else who it is, in their colour */
function RowPhoto({ ph, api, tone, label }) {
  const src = useFilePhoto(ph ? { url: ph.url, name: ph.name } : null, api, ph ? fileKey(ph.response, ph.q, ph.url) : '');
  return src ? (
    <div className="relative h-[calc(var(--peek-h,700px)*0.42)] min-h-[200px] w-full overflow-hidden bg-[#e7ebf1]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="The photo added" draggable={false} className="size-full select-none object-contain" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-b from-transparent to-[#f3f5f9]" />
    </div>
  ) : (
    <div className="relative flex h-[calc(var(--peek-h,700px)*0.3)] min-h-[170px] w-full flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-b from-[#e9edf5] to-[#f3f5f9]">
      <span className={cx('grid size-16 place-items-center rounded-full text-[20px] font-bold text-white shadow-[0_6px_16px_-6px_rgba(16,24,40,0.45)]', tone)}>{initialsOf(label)}</span>
      <span className="inline-flex items-center gap-1.5 text-12 font-semibold text-ds-secondary">
        <Icon name={ph ? 'image' : 'camera'} size="var(--fs-12, 12px)" />
        {ph ? 'Photo added · see it below' : 'No photo yet · add it below'}
      </span>
    </div>
  );
}

export function SurveyScreen({ survey, today, drafts, api, onOpenRow, onChanged, tab = 'todo', onTab, form = null, openResponse = null, notice: outerNotice = null, allSignal = 0 }) {
  const t = targetOf(survey.target, survey.about);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [near, setNear] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  /* 28 Nov 2026 · History as a list: the open doctor's answers show under its row; a tap on it again closes them */
  const [shut, setShut] = useState(false);
  /* 28 Nov 2026 · "All": every one still to do as a list; a card opens its questions to answer right there */
  const [allMode, setAllMode] = useState(false);
  useEffect(() => {
    if (tab !== 'todo') setAllMode(false);
  }, [tab]);
  /* 1 Dec 2026 · Save for later on the last one: the All list, every card closed */
  useEffect(() => {
    if (!allSignal) return;
    setAllMode(true);
    setShut(true);
  }, [allSignal]);
  /* a card tapped in the list comes to the top; opening "All" itself keeps the circles in view */
  const seenRef = useRef(null);
  useEffect(() => {
    const was = seenRef.current;
    seenRef.current = allMode ? openResponse : null;
    if (!allMode || !openResponse || shut || !was || was === openResponse) return;
    const el = typeof document !== 'undefined' ? document.querySelector(`[data-row="${openResponse}"]`) : null;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [allMode, openResponse, shut]);
  /* 4 Dec 2026 · as the prescriptions: List | Cards. Cards: one doctor / record at a time, its questions in the card,
     ✓ sends it, Later puts it at the back. List: the Approvals' circles and status tags, then the cards that open here */
  const [look, setLook] = useState('cards');
  const [sf, setSf] = useState('all');
  const [deckBack, setDeckBack] = useState({});
  const [formReady, setFormReady] = useState({ ready: false, left: null, busy: false });
  const formHandle = useRef(null);
  /* 28 Nov 2026 · room under the last thing on every view (To do, History) for the app's fixed bottom navigation */
  const navGap = useBottomNavGap('var(--space-8)');

  const rows = useMemo(() => survey.rows.map((r) => ({ ...r, view: rowState(r, drafts) })), [survey.rows, drafts]);
  const done = rows.filter((r) => r.view === 'done').length;
  const tabRows = useMemo(() => rowsOfTab(rows, tab), [rows, tab]);
  /* 29 Nov 2026 · To do's circles and All list: the ones still to do first, then the sent ones at the end (a tick); a
     sent one opens in History */
  const stripRows = useMemo(() => (tab === 'todo' ? rowsOfTab(rows, 'all') : tabRows), [rows, tab, tabRows]);
  const openAny = (r) => {
    const hit = rows.find((x) => x.response === r);
    if (hit && hit.view === 'done' && tab !== 'done') {
      setAllMode(false);
      onTab?.('done');
      onOpenRow?.(r);
      return true;
    }
    return false;
  };
  /* 28 Nov 2026 · each one's questions still to answer (its draft on this phone, or what was sent back), for the circles */
  const counts = useMemo(() => {
    const qs = (survey.questions ?? []).filter((q) => q.type !== 'erp_info');
    const out = {};
    rows.forEach((r) => {
      if (r.view === 'done' || r.view === 'missed') return;
      const a = drafts?.[r.response] ?? (r.returned ? r.answers : null) ?? {};
      out[r.response] = qs.filter((q) => !isAnswered(q, a?.[q.id])).length;
    });
    return out;
  }, [rows, drafts, survey.questions]);
  const multi = rows.length >= 2;
  /* 6 Dec 2026 · A SURVEY WITH PHOTOS OR FILES (a file question) opens each one as a card over the list — the
     prescriptions' way (PeekCards): the photo on top, the record and its questions under it, Submit in the bar. The
     rest keep the circles, the chips and List | Cards. */
  const blink = multi && (survey.questions ?? []).some((q) => q.type === 'file_upload');
  const [peek, setPeek] = useState(null);
  const peekAt = useRef(0);
  const rootRef = useRef(null);
  const totalQs = (survey.questions ?? []).filter((q) => q.type !== 'erp_info').length;
  /* 4 Dec 2026 · each one's place: submitted, sent back, saved on this phone, not started, missed */
  const catOf = (r) => (r.view === 'done' ? 'done' : r.view === 'missed' ? 'missed' : r.returned ? 'back' : r.view === 'draft' ? 'draft' : 'new');
  const tagsAll = [
    { id: 'all', label: 'All', icon: 'th-large', tone: 'blue' },
    { id: 'new', label: 'Not started', icon: 'circle', tone: 'slate' },
    { id: 'draft', label: 'Saved', icon: 'pencil', tone: 'amber' },
    { id: 'back', label: 'Sent back', icon: 'replay', tone: 'rose' },
    { id: 'done', label: 'Submitted', icon: 'check', tone: 'green' },
  ].map((x) => ({ ...x, n: x.id === 'all' ? stripRows.length : stripRows.filter((r) => catOf(r) === x.id).length }));
  const sfOn = sf === 'all' || tagsAll.find((x) => x.id === sf)?.n ? sf : 'all';
  const listRowsF = sfOn === 'all' ? stripRows : stripRows.filter((r) => catOf(r) === sfOn);
  const nodeItems = listRowsF.map((r) => {
    const c = catOf(r);
    const n = counts[r.response];
    const label = r.subject?.label || 'Your answers';
    return {
      key: r.response,
      label,
      short: rxFirst(label) || label,
      initials: initialsOf(label),
      tone: docTone(r.subject?.name || r.response),
      badge: c === 'done' || c === 'missed' ? 0 : n,
      done: c === 'done',
      disabled: c === 'missed',
      line: c === 'done' ? 'Submitted' : c === 'missed' ? 'Missed' : c === 'back' ? 'Sent back' : c === 'draft' ? (n ? `${n} left` : 'Ready to send') : 'Not started',
      lineTone: c === 'done' ? 'ok' : c === 'back' ? 'bad' : c === 'draft' ? (n ? 'need' : 'ok') : 'wait',
    };
  });
  /* the deck: the ones still to do, the open one in front, Later ones at the back */
  const deckRows = (() => {
    const list = rowsOfTab(rows, 'todo')
      .filter((r) => r.view !== 'missed' && (!['new', 'draft', 'back'].includes(sfOn) || catOf(r) === sfOn))
      .map((r, i) => ({ r, i, at: deckBack[r.response] || 0 }))
      .sort((x, y) => x.at - y.at || x.i - y.i)
      .map((x) => x.r);
    const at = list.findIndex((r) => r.response === openResponse);
    if (at > 0) list.unshift(list.splice(at, 1)[0]);
    return list;
  })();
  const cardsOn = multi && tab !== 'done' && look === 'cards' && !blink;
  /* 4 Dec 2026 · the deck is as tall as what is seen of the page; scrolling inside a card brings the whole card into
     view first (the survey's heading slides away), so it is one scroll, not the page's and then the card's */
  const deckRef = useRef(null);
  const [deckH, setDeckH] = useState(null);
  useLayoutEffect(() => {
    if (!cardsOn || typeof window === 'undefined') return undefined;
    const fit = () => {
      const el = deckRef.current;
      if (!el) return;
      const v = seenBox(scrollerOf(el) || el.closest('[class*="overflow-y-auto"]'));
      setDeckH(Math.max(440, Math.round(v.bottom - v.top - 12)));
    };
    fit();
    const t = window.setTimeout(fit, 400);
    window.addEventListener('resize', fit);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', fit);
    };
  }, [cardsOn]);
  const bringDeck = () => {
    const el = deckRef.current;
    const sp = el ? scrollerOf(el) : null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const v = seenBox(sp);
    const by = r.top - v.top - 6;
    if (by <= 4) return;
    if (sp) sp.scrollBy({ top: by, behavior: 'smooth' });
    else window.scrollBy({ top: by, behavior: 'smooth' });
  };
  useEffect(() => {
    if (!cardsOn || !deckRows.length) return;
    if (!deckRows.some((r) => r.response === openResponse)) onOpenRow?.(deckRows[0].response);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsOn, deckRows.length, openResponse]);
  const fileQs = (survey.questions ?? []).filter((q) => q.type === 'file_upload');
  const answersOf = (r) => drafts?.[r.response] ?? (r.returned ? r.answers : null) ?? r.answers ?? {};
  const photoOfRow = (r) => {
    const a = answersOf(r);
    for (const q of fileQs) {
      const f = (Array.isArray(a?.[q.id]) ? a[q.id] : []).find((x) => x && x.url && !/\.pdf$/i.test(x.name || x.url));
      if (f) return { url: f.url, name: f.name || '', q: q.id, response: r.response };
    }
    return null;
  };
  const peekEntries = blink && tab !== 'done' ? listRowsF.filter((r) => catOf(r) !== 'done' && catOf(r) !== 'missed').map((r) => ({ id: r.response, r })) : [];
  const peekIdx = (() => {
    if (!peek) return -1;
    const i = peekEntries.findIndex((e) => e.id === peek);
    return i >= 0 ? i : peekEntries.length ? Math.min(peekAt.current, peekEntries.length - 1) : -1;
  })();
  if (peekIdx >= 0) peekAt.current = peekIdx;
  /* the one shown is the open one (its form): sent, it leaves — the next one takes its place */
  useEffect(() => {
    if (!peek || peekIdx < 0) return;
    const id = peekEntries[peekIdx]?.id;
    if (id && id !== peek) setPeek(id);
    if (id && id !== openResponse) onOpenRow?.(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peek, peekIdx, peekEntries.length]);
  const openPeek = (id) => {
    setPeek(id);
    if (id !== openResponse) onOpenRow?.(id);
  };
  const days = daysLeft(today, survey.due_date);
  const late = survey.state === 'todo' && days != null && days <= 0;
  /* Survey Studio: Self-tag (they add their own) and Both (the mapping, and they can add more) */
  const studio = survey.studio || null;
  const canAdd = (survey.selfTag && survey.open) || (studio?.mode === 'both' && survey.state !== 'missed');
  const minN = studio?.selfMin || 0;
  const maxN = studio?.selfMax || 0;
  const selfEmpty = canAdd && !rows.length;

  const add = async (names) => {
    setBusy(true);
    setError(null);
    const failed = [];
    for (const n of names) {
      try {
        await api.startSubject(survey.campaign, n);
      } catch (e) {
        failed.push(e?.message || n);
      }
    }
    setBusy(false);
    await onChanged();
    if (failed.length) {
      setError(failed.join(' '));
      return;
    }
    setAdding(false);
    setNotice(`${names.length} ${names.length === 1 ? t.one : t.many} added.`);
    setTimeout(() => setNotice(null), 3000);
  };

  const shownNotice = outerNotice || notice;
  const history = tab === 'done';
  const left = rows.length - done;
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0;
  const chip = 'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-13 font-medium transition-colors';
  const leading = multi && history ? (
    <button type="button" onClick={() => onTab?.('todo')} aria-label={`To do, ${left} left`} className="group flex w-[4.25rem] shrink-0 flex-col items-center gap-1 pt-1.5">
      <span className="relative">
        <span className="flex size-12 items-center justify-center rounded-full border border-line-strong bg-surface text-heading group-hover:bg-sunken">
          <Icon name="arrow-left" size="var(--fs-16)" />
        </span>
        <CircleBadge n={left} />
      </span>
      <span className="w-full truncate text-center text-11 leading-4 text-ds-secondary">To do</span>
    </button>
  ) : null;
  const allCircle =
    multi && !history ? (
      <button
        type="button"
        aria-pressed={allMode}
        aria-label={`All ${t.many} as a list, ${left} to do`}
        onClick={() => {
          setShut(false);
          setAllMode((x) => !x);
        }}
        className="group flex w-[4.25rem] shrink-0 flex-col items-center gap-1 pt-1.5"
      >
        <span className="relative">
          <span
            className={cx(
              'flex size-12 items-center justify-center rounded-full transition-colors',
              allMode ? 'bg-heading text-on-brand outline outline-2 outline-offset-2 outline-heading' : 'border border-line-strong bg-surface text-heading group-hover:bg-sunken',
            )}
          >
            <Icon name="list" size="var(--fs-18)" />
          </span>
          <CircleBadge n={left} />
        </span>
        <span className={cx('w-full truncate text-center text-11 leading-4', allMode ? 'font-semibold text-heading' : 'text-ds-secondary')}>All</span>
      </button>
    ) : null;
  const trailing = canAdd ? (
    <button type="button" onClick={() => setAdding(true)} aria-label={`Add a ${t.one}`} className="group flex w-[4.25rem] shrink-0 flex-col items-center gap-1 pt-1.5">
      <span className="flex size-12 items-center justify-center rounded-full border border-dashed border-brand text-brand-text group-hover:bg-brand-tint-weak">
        <Icon name="plus" size="var(--fs-16)" />
      </span>
      <span className="w-full truncate text-center text-11 leading-4 text-brand-text">Add</span>
    </button>
  ) : null;

  const duePill = (
    <StatusPill status={survey.state === 'missed' ? 'neutral' : late ? 'danger' : 'warning'} className="shrink-0">
      {survey.state === 'missed' ? `Closed ${shortDate(survey.due_date)}` : survey.due_date ? `Due ${shortDate(survey.due_date)}` : 'Open'}
    </StatusPill>
  );

  /* An announcement: the message to read, not rows to answer. */
  if (survey.kind === 'announcement') {
    return (
      <div style={{ paddingBottom: navGap }}>
        <AnnouncementScreen survey={survey} api={api} onChanged={onChanged} />
      </div>
    );
  }

  /* List | Cards (see where it is placed below) */
  const lookSwitch = (
    <ViewSwitch
      value={look}
      onChange={(v) => {
        setLook(v);
        if (v === 'list') {
          setAllMode(true);
          setShut(true);
        }
      }}
      hint={look === 'cards' ? 'One at a time · ✓ sends it · Later for later' : 'Pick what to see, or one of them'}
    />
  );
  return (
    <div ref={rootRef} className="flex flex-col gap-3" style={{ paddingBottom: navGap }}>
      {/* 28 Nov 2026 · no second big title: the top bar already names the survey. The due date sits in the progress line. */}
      {survey.description ? <p className="text-13 leading-5 text-ds-secondary">{survey.description}</p> : null}
      {/* 11 Dec 2026 · issues: report one, or follow the ones open — inside the survey (artifact first) */}
      {selfEmpty || rows.length ? null : <div className="flex justify-end">{duePill}</div>}
      {selfEmpty ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-13 font-medium text-ds-secondary">
            <span className="tabular-nums">
              <span className="text-16 font-semibold text-heading">0</span> of {minN || 1} {t.many} added
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {minN ? <StatusPill status="warning" className="shrink-0">At least {minN}</StatusPill> : null}
              {duePill}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} />
          <p className="text-12 text-ds-muted">Add who you will report on{studio?.approval ? ' · your manager approves each one' : ''}</p>
        </div>
      ) : rows.length ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-13 font-medium text-ds-secondary">
            <span className="whitespace-nowrap tabular-nums">
              <span className="text-16 font-semibold text-heading">{done}</span> of {rows.length} done
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
            {duePill}
            {multi ? (
              <button
                type="button"
                aria-pressed={history}
                aria-label={`History, ${done} done`}
                onClick={() => onTab?.(history ? 'todo' : 'done')}
                className={cx('inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-13 font-medium transition-colors', history ? 'bg-success text-on-brand' : 'bg-success-wash text-success')}
              >
                <Icon name="check" size="var(--fs-14)" />
                History · {done}
              </button>
            ) : null}
            </span>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done} aria-label={`${done} of ${rows.length} done`}>
            <span className="h-full rounded-full bg-success" style={{ width: `${pct}%`, minWidth: done ? 6 : 0 }} />
          </div>
          {/* 28 Nov 2026 · no "N to do · next: … · N%" line: the count above and the tags below say it */}
        </div>
      ) : null}

      {shownNotice ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-success-wash px-3 py-2 text-12 font-medium text-success">
          <Icon name="check-circle" size="sm" />
          {shownNotice}
        </p>
      ) : null}
      {survey.state === 'missed' ? (
        <p role="note" className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-2 text-12 text-ds-secondary">
          <Icon name="lock" size="sm" className="shrink-0" />
          This survey has closed. What was sent is shown; the rest can’t be answered now.
        </p>
      ) : null}

      {/* the doctors / records still to do as tabs (History: the submitted ones) — a tab shows that one's questions below */}
      {/* 28 Nov 2026 · History is a list (below), not tags */}
      {/* 4 Dec 2026 · List | Cards (the prescriptions' switch) for a survey of several */}
      {/* 5 Dec 2026 · List | Cards sits under the circles and the status tags, in both views */}
      {multi && !history && blink ? (
        <div className="flex flex-col gap-2.5">
          <StatusTags tags={tagsAll} value={sfOn} onChange={(id) => setSf(id)} />
          {canAdd ? (
            <button type="button" onClick={() => setAdding(true)} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand text-13 font-semibold text-brand-text hover:bg-brand-tint-weak">
              <Icon name="plus" size="var(--fs-12, 12px)" />
              {`Add a ${t.one}`}
            </button>
          ) : null}
        </div>
      ) : multi && !history ? (
        <div className="flex flex-col gap-2.5">
          <NodeCircles
            items={nodeItems}
            ariaLabel={`${t.Many}`}
            value={look === 'cards' ? openResponse : allMode ? null : openResponse}
            all={{
              label: `All ${t.many}`,
              line: left ? `${left} to do` : 'All done',
              lineTone: left ? 'need' : 'ok',
              badge: left,
              faces: listRowsF.slice(0, 3).map((r) => initialsOf(r.subject?.label)),
            }}
            onChange={(k) => {
              if (k == null) {
                setShut(true);
                setAllMode(true);
                return;
              }
              if (openAny(k)) return;
              setAllMode(false);
              setShut(false);
              if (k !== openResponse) onOpenRow?.(k);
            }}
          />
          <StatusTags
            tags={tagsAll}
            value={sfOn}
            onChange={(id) => {
              setSf(id);
              setAllMode(true);
              setShut(true);
            }}
          />
          {canAdd ? (
            <button type="button" onClick={() => setAdding(true)} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand text-13 font-semibold text-brand-text hover:bg-brand-tint-weak">
              <Icon name="plus" size="var(--fs-12, 12px)" />
              {`Add a ${t.one}`}
            </button>
          ) : null}
          {lookSwitch}
        </div>
      ) : (multi || canAdd) && !(history && multi) && !multi ? (
        <RecordTabs
          rows={stripRows}
          ariaLabel={history ? `${t.Many}: submitted` : `${t.Many}: to do`}
          showBar={false}
          minRows={1}
          leading={history ? leading : allCircle}
          trailing={trailing}
          circles
          counts={counts}
          value={allMode ? null : openResponse}
          onChange={(r) => {
            if (openAny(r)) return;
            setAllMode(false);
            setShut(false);
            if (r !== openResponse) onOpenRow?.(r);
          }}
        />
      ) : null}

      {cardsOn ? (
        /* 4 Dec 2026 · CARDS, as the prescriptions: one at a time, its questions in the card (they scroll inside it);
           ✓ sends it (the same checks as Submit), Later puts it at the back and opens the next one */
        <div className="mx-auto flex w-full max-w-[440px] flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 text-13 font-semibold">
            <span className="tabular-nums text-heading">{deckRows.length ? `${deckRows.length} to do` : 'All done'}</span>
          </div>
          <div
            ref={deckRef}
            onScrollCapture={(e) => {
              if (e.target !== deckRef.current && e.target.scrollTop > 6) bringDeck();
            }}
            style={{ height: deckH ?? 'min(660px, calc(100dvh - 140px))' }}
            className="flex scroll-mt-2 flex-col pr-2"
          >
            <SwipeDeck
              /* 4 Dec 2026 · each one as a card with a top, as the approver's: who (their initials in their colour, ringed by
                 how much is answered), the name big, its place (not started / saved / sent back), a few facts; the
                 questions under it slide up over the top as they are scrolled, the name staying in a slim line */
              items={deckRows.map((r) => {
                const c = catOf(r);
                const n = counts[r.response];
                const back = r.returned;
                return {
                  id: r.response,
                  type:
                    c === 'back'
                      ? { label: `Sent back${back?.by_name ? ` by ${back.by_name}` : ''}`, color: 'var(--color-danger-text, #b42318)' }
                      : c === 'draft'
                        ? { label: 'Saved on this phone', color: 'var(--color-warning-text, #8a5a00)' }
                        : { label: 'Not started', color: 'var(--color-ds-secondary, #475467)' },
                  title: r.subject?.label || 'Your answers',
                  toneKey: r.subject?.name || r.response,
                  facts: [r.subject?.code, ...(survey.studio?.card ?? []).map((f) => r.values?.[f.k]).filter((v) => v != null && v !== '').map(String)].filter(Boolean).slice(0, 4),
                  progress:
                    r.response === openResponse && formReady.total
                      ? { done: formReady.answered || 0, total: formReady.total }
                      : totalQs
                        ? { done: totalQs - (n ?? totalQs), total: totalQs }
                        : null,
                  detailLabel: 'Show the questions',
                  checks: [],
                };
              })}
              docked
              cover
              lift={false}
              locked
              count={false}
              stamps={{ right: 'SENT', left: 'LATER', leftTone: 'neutral' }}
              onApprove={() => {}}
              onReject={(id) => {
                setDeckBack((x) => ({ ...x, [id]: Date.now() }));
                const next = deckRows.find((r) => r.response !== id);
                if (next) onOpenRow?.(next.response);
              }}
              renderDetail={(id) =>
                id === openResponse && form ? (
                  cloneElement(form, { inList: true, noActions: true, handle: formHandle, onReadyChange: setFormReady })
                ) : (
                  <p className="py-6 text-center text-12 text-ds-muted">Opening…</p>
                )
              }
              actions={({ reject, canDecide }) => {
                const ok = formReady.ready;
                const round =
                  'pointer-events-auto grid size-12 place-items-center rounded-full border border-line bg-surface shadow-pop transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none';
                const word = ok ? 'Submit' : formReady.busy ? 'Wait…' : formReady.left ? `${formReady.left} left` : 'Submit';
                return (
                  <div className="pointer-events-none flex items-start justify-center gap-14">
                    <span className="flex w-20 flex-col items-center gap-1">
                      <button type="button" aria-label="Later: to the back" disabled={!canDecide || deckRows.length < 2} onClick={reject} className={cx(round, 'text-heading')}>
                        <Icon name="forward" size="var(--fs-16, 16px)" />
                      </button>
                      <span className="text-11 font-semibold text-ds-secondary">Later</span>
                    </span>
                    <span className="flex w-20 flex-col items-center gap-1">
                      <button
                        type="button"
                        aria-label={ok ? 'Submit' : word}
                        disabled={!canDecide || !ok}
                        onClick={() => formHandle.current?.submit?.()}
                        className={cx(round, 'text-[24px] font-extrabold leading-none', ok ? 'text-success' : 'text-ds-muted')}
                      >
                        ✓
                      </button>
                      <span className={cx('whitespace-nowrap text-11 font-semibold', ok ? 'text-success' : 'text-ds-muted')}>{word}</span>
                    </span>
                  </div>
                );
              }}
              empty={{ title: 'All done', text: 'Every one is submitted. History shows each one.', action: { label: 'See History', onClick: () => onTab?.('done') } }}
            />
          </div>
        </div>
      ) : (allMode || blink) && !history && multi ? (
        <div className="flex flex-col gap-3">
          <p className="text-13 font-medium text-ds-muted">
            {listRowsF.length} {sfOn === 'all' ? 'here' : tagsAll.find((x) => x.id === sfOn)?.label.toLowerCase()} · tap one to answer it here
          </p>
          {listRowsF.length ? (
            <ul aria-label={`${t.Many}: to do`} className="flex flex-col gap-3">
              {listRowsF.map((r) => {
                const on = !blink && r.response === openResponse && !shut;
                const n = counts[r.response];
                const state = r.view === 'done' ? ['success', 'Submitted'] : r.view === 'missed' ? ['neutral', 'Missed'] : r.returned ? ['danger', 'Sent back'] : r.view === 'draft' ? ['warning', 'Saved'] : ['neutral', 'Not started'];
                return (
                  <li key={r.response} data-row={r.response} data-peek={r.response} className={cx('flex scroll-mt-2 flex-col overflow-clip rounded-xl border bg-surface shadow-sm', on ? 'border-line-strong' : 'border-line')}>
                    <button
                      type="button"
                      aria-expanded={on}
                      disabled={r.view === 'missed'}
                      onClick={() => {
                        if (openAny(r.response)) return;
                        if (blink) {
                          openPeek(r.response);
                          return;
                        }
                        if (r.response === openResponse) setShut((x) => !x);
                        else {
                          setShut(false);
                          onOpenRow?.(r.response);
                        }
                      }}
                      className={cx('flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-sunken disabled:opacity-50', on && 'bg-sunken')}
                    >
                      {/* 28 Nov 2026 · the count is on the circles at the top only; here it is the line under the name */}
                      <span className={cx('relative flex size-10 shrink-0 items-center justify-center rounded-full text-13 font-bold text-white', docTone(r.subject?.name || r.response))}>
                        {initialsOf(r.subject?.label)}
                        {r.view === 'done' ? <CircleBadge done /> : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-14 font-semibold text-heading">{r.subject?.label || 'Your answers'}</span>
                        <span className="truncate text-12 tabular-nums text-ds-muted">
                          {[r.subject?.code, r.view === 'done' ? (r.submitted_on ? `Sent ${shortDate(r.submitted_on)}` : 'Sent') : n == null ? '' : n ? `${n} question${n === 1 ? '' : 's'} left` : 'All answered · Submit to send'].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <StatusPill status={state[0]} className="shrink-0">
                        {state[1]}
                      </StatusPill>
                      <Icon name={blink ? 'chevron-right' : 'chevron-down'} size="var(--fs-12)" className={cx('shrink-0 text-ds-muted transition-transform', on && 'rotate-180')} />
                    </button>
                    {on && form ? <div className={cx('border-t border-line px-3 pb-3.5 pt-3', L.rowIn)}>{cloneElement(form, { inList: true })}</div> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-8 text-center text-12 text-ds-muted">Nothing left to do — every one is submitted.</p>
          )}
        </div>
      ) : history && multi ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            {leading}
            <span className="text-13 font-medium text-ds-muted">{tabRows.length} submitted</span>
          </div>
          {tabRows.length ? (
            <ul aria-label={`${t.Many}: submitted`} className="flex flex-col gap-3">
              {tabRows.map((r) => {
                const on = r.response === openResponse && !shut;
                const ap = r.approval?.status;
                const pill = ap === 'Approved' ? ['success', r.approval?.auto ? 'Approved · AI' : 'Approved'] : ap === 'Rejected' ? ['danger', 'Rejected'] : r.approval ? ['warning', 'Waiting approval'] : ['neutral', 'Submitted'];
                return (
                  /* 28 Nov 2026 · each doctor its own card, with room between them */
                  <li key={r.response} className={cx('flex flex-col overflow-clip rounded-xl border bg-surface shadow-sm', on ? 'border-line-strong' : 'border-line')}>
                    <button
                      type="button"
                      aria-expanded={on}
                      onClick={() => {
                        if (r.response === openResponse) setShut((x) => !x);
                        else {
                          setShut(false);
                          onOpenRow?.(r.response);
                        }
                      }}
                      className={cx('flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-sunken', on && 'bg-sunken')}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-14 font-semibold text-heading">{r.subject?.label || 'Your answers'}</span>
                        <span className="truncate text-12 tabular-nums text-ds-muted">
                          {[r.subject?.code, r.submitted_on ? `Sent ${shortDate(r.submitted_on)}` : ''].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <StatusPill status={pill[0]} className="shrink-0">
                        {pill[1]}
                      </StatusPill>
                      <Icon name="chevron-down" size="var(--fs-12)" className={cx('shrink-0 text-ds-muted transition-transform', on && 'rotate-180')} />
                    </button>
                    {on && form ? <div className="border-t border-line px-3 pb-3.5 pt-3">{cloneElement(form, { inList: true })}</div> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-8 text-center text-12 text-ds-muted">Nothing submitted yet.</p>
          )}
        </div>
      ) : form ||
        (rows.length ? (
          <p className="py-8 text-center text-12 text-ds-muted">
            {tab === 'done' ? 'Nothing submitted yet.' : tab === 'todo' ? `Nothing left to do — every one is submitted${canAdd ? `. Add more ${t.many} if you met others.` : '. Thank you.'}` : 'Nothing here.'}
          </p>
        ) : canAdd ? (
          /* Survey Studio, self-tag: the row starts empty — add from the ERP */
          <div className="flex flex-col gap-3">
            <Card variant="hairline" className="flex flex-col gap-2.5 rounded-xl p-4">
              <p className="text-16 font-semibold leading-[22px] text-heading">{`Add your first ${t.one}`}</p>
              <p className="text-14 text-ds-secondary">{`Each one you add becomes a tab up here.${minN ? ` You need at least ${minN}${maxN ? `, at most ${maxN}` : ''}.` : ''}`}</p>
              <button type="button" onClick={() => { setNear(false); setAdding(true); }} className="flex w-full items-start gap-3 rounded-[10px] border border-line px-3.5 py-3 text-left hover:bg-sunken">
                <Icon name="database" size="md" className="mt-0.5 text-heading" />
                <span className="flex flex-col">
                  <span className="text-15 font-semibold text-heading">Search the ERP</span>
                  <span className="text-14 text-ds-muted">{`By name, code or city. Only ${t.many} already in the ERP can be added.`}</span>
                </span>
              </button>
              {survey.target === 'Doctor' ? (
                <button type="button" onClick={() => { setNear(true); setAdding(true); }} className="flex w-full items-start gap-3 rounded-[10px] border border-line px-3.5 py-3 text-left hover:bg-sunken">
                  <Icon name="map-marker" size="md" className="mt-0.5 text-heading" />
                  <span className="flex flex-col">
                    <span className="text-15 font-semibold text-heading">{`${t.Many} near me`}</span>
                    <span className="text-14 text-ds-muted">From your saved location, 5 km around.</span>
                  </span>
                </button>
              ) : null}
            </Card>
            <button type="button" onClick={() => { setNear(false); setAdding(true); }} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface text-15 font-medium text-brand-text">
              <Icon name="plus" size="sm" />
              {`Add a ${t.one}`}
            </button>
          </div>
        ) : (
          <p className="py-8 text-center text-12 text-ds-muted">Nothing to answer here.</p>
        ))}


      {/* 6 Dec 2026 · a photo survey's card: the photo, who, the questions, Submit */}
      {blink ? (
        <PeekCards
          open={peekIdx >= 0 && !history}
          frame={rootRef}
          originOf={(id) => rootRef.current?.querySelector(`[data-peek="${CSS.escape(id)}"]`) || null}
          entries={peekEntries}
          index={peekIdx}
          onIndex={(i) => peekEntries[i] && openPeek(peekEntries[i].id)}
          onClose={() => setPeek(null)}
          title={(e) => e.r.subject?.label || 'Your answers'}
          hero={(e) => <RowPhoto ph={photoOfRow(e.r)} api={api} tone={docTone(e.r.subject?.name || e.r.response)} label={e.r.subject?.label} />}
          body={(e) => {
            const r = e.r;
            const c = catOf(r);
            const st = c === 'back' ? ['Sent back', 'text-danger-text', 'bg-danger-text'] : c === 'draft' ? ['Saved on this phone', 'text-pending-text', 'bg-[#d97706]'] : ['Not started', 'text-ds-secondary', 'bg-[#64748b]'];
            const facts = [r.subject?.code, ...(survey.studio?.card ?? []).map((f) => r.values?.[f.k]).filter((v) => v != null && v !== '').map(String)].filter(Boolean).slice(0, 3);
            const mine = e.id === openResponse && form;
            return (
              <>
                <div className="px-1 pt-0.5">
                  <p className={cx('m-0 flex items-center gap-1.5 text-12 font-semibold', st[1])}>
                    <span aria-hidden="true" className={cx('size-1.5 rounded-full', st[2])} />
                    {st[0]}
                    {r.returned?.by_name ? <span className="font-medium text-ds-muted">· by {r.returned.by_name}</span> : null}
                  </p>
                  <h2 className="m-0 mt-1 text-[22px] font-bold leading-7 tracking-[-0.01em] text-heading [overflow-wrap:anywhere]">{r.subject?.label || 'Your answers'}</h2>
                  {facts.length ? <p className="m-0 mt-0.5 text-13 text-ds-secondary">{facts.join(' · ')}</p> : null}
                </div>
                {r.returned?.note ? (
                  <div className="flex items-start gap-3 rounded-2xl border border-danger-border bg-danger-wash px-3.5 py-3">
                    <Icon name="comment" size="var(--fs-14, 14px)" className="mt-0.5 shrink-0 text-danger-text" />
                    <span className="text-14 font-medium leading-5 text-[#7f1d1d]">“{r.returned.note}”</span>
                  </div>
                ) : null}
                {mine ? (
                  cloneElement(form, { inList: true, noActions: true, handle: formHandle, onReadyChange: setFormReady })
                ) : (
                  <p className="py-6 text-center text-12 text-ds-muted">Opening…</p>
                )}
              </>
            );
          }}
          bar={(e) => {
            const mine = e.id === openResponse;
            const ok = mine && formReady.ready;
            const tot = mine && formReady.total ? formReady.total : totalQs;
            const ans = mine && formReady.total ? formReady.answered || 0 : totalQs - (counts[e.id] ?? totalQs);
            return (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="m-0 truncate text-14 font-bold leading-5 text-heading">
                    {ans} of {tot} answered
                  </p>
                  <p className="m-0 truncate text-12 leading-4 text-ds-secondary">{ok ? 'Ready to send' : mine && formReady.left ? `${formReady.left} left to answer` : 'Answer the questions below'}</p>
                </div>
                <button
                  type="button"
                  disabled={!ok || formReady.busy}
                  onClick={() => formHandle.current?.submit?.()}
                  className="inline-flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-fill px-4 text-14 font-bold text-on-brand shadow-[0_8px_18px_-10px_rgba(16,24,40,0.5)] transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97] disabled:bg-sunken disabled:text-ds-muted disabled:shadow-none"
                >
                  <Icon name="send" size="var(--fs-14, 14px)" />
                  {formReady.busy && mine ? 'Sending…' : 'Submit'}
                </button>
              </div>
            );
          }}
        />
      ) : null}
      <AddSubjectsSheet
        open={adding}
        onClose={() => {
          setAdding(false);
          setError(null);
        }}
        survey={survey}
        near={near}
        api={api}
        busy={busy}
        error={error}
        onDone={add}
      />
    </div>
  );
}
