'use client';

/* 11 Dec 2026 · SURVEY HELP — the surveys' help desk in the field app.
 *
 *   MyIssues       the rep's Survey page: one small button (where things stand, a bubble); it opens the sheet
 *   HelpSheet      ONE sheet: your issues (by kind), an issue's chat, or the "Ask Survey Center to check" form opened
 *                  from a flagged photo (Report is on the photo where the problem happens)
 *   IssueRow       one issue in a list, the same wherever issues are listed (here, and in the team view: TeamIssues.jsx)
 *   TicketChat     the issue as a chat (Chat, Actions)
 *   IssueSheet     one issue on its own, the same chat screen: the team view opens its issues in it
 *   issueBubble    one number: red = needs you, green = resolved and not read yet
 *
 * A duplicate prescription the AI stops is an issue on its own — nobody reports it. Data: api.tickets / api.ticketGet /
 * api.ticketDo / api.ticketFile (survey_tickets on the ERP). */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Sheet, cx } from '@/design-system';
import { Bubble } from './Bubble';
import { Chips, FOCUS } from './Chips';

/* what a problem can be about (none chosen: Other); `ph` helps write it */
export const KINDS = [
  { k: 'Duplicate photo', short: 'Duplicate warning', icon: 'clone', ph: 'Why is it not a duplicate? e.g. a new visit on another date' },
  { k: 'Photo not read', short: 'AI read it wrong', icon: 'eye-slash', ph: 'What did the AI get wrong? e.g. CALBRIT 60K is on line 2' },
  { k: 'Wrong doctor', short: 'Wrong doctor', icon: 'user-edit', ph: 'Who wrote it? e.g. Dr R Tiwari, not Dr Meera Joshi' },
  { k: 'Survey question', short: 'Question', icon: 'question-circle', ph: 'Your question…' },
  { k: 'App problem', short: 'App problem', icon: 'mobile', ph: 'What happened? What did you tap?' },
];
/* 13 Dec 2026 (user: "survey based — right now I mostly do Prescriptions: duplicate found, AI generated… a proper UI;
   and tablet not found"): what an issue is about, as the survey has it. The type is an icon and a word (no colour:
   colour says where it stands). A Prescriptions survey has the photo ones; a form survey has Question / App problem. */
export const TYPES = {
  dup: { label: 'Duplicate found', icon: 'clone' },
  ai: { label: 'AI generated', icon: 'microchip-ai' },
  screen: { label: 'Photo of a screen', icon: 'desktop' },
  notrx: { label: 'Not a prescription', icon: 'ban' },
  nf: { label: 'Tablet not found', icon: 'search-minus' },
  read: { label: 'Can’t read', icon: 'eye-slash' },
  doctor: { label: 'Wrong doctor', icon: 'user-edit' },
  q: { label: 'Question', icon: 'question-circle' },
  app: { label: 'App problem', icon: 'mobile' },
  other: { label: 'Other', icon: 'comment' },
};
const FLAG_TYPE = { ai_generated: 'ai', screen_photo: 'screen', not_prescription: 'notrx', cut_off: 'read', blurred: 'read', unreadable: 'read' };
/* a claim (the report form) → its type */
const claimTypeOf = (cl) => (!cl ? '' : /dup/.test(cl.type || '') ? 'dup' : /nf|notfound/.test(cl.type || '') ? 'nf' : cl.type === 'unread' ? 'read' : FLAG_TYPE[(cl.codes || [])[0]] || '');
export function issueType(t) {
  const ct = t?.claim_type || t?.claim?.type || '';
  const code = FLAG_TYPE[(t?.claim?.codes || [])[0]];
  const f = String(t?.flag || (t?.claim?.flags || [])[0] || '');
  if (/dup/.test(ct) || t?.kind === 'Duplicate photo' || t?.source === 'AI fingerprint' || /duplicate/i.test(f)) return 'dup';
  if (/nf|notfound/.test(ct) || /not found/i.test(f)) return 'nf';
  if (code) return code;
  if (/\bAI\b/.test(f)) return 'ai';
  if (/screen/i.test(f)) return 'screen';
  if (/not a prescription/i.test(f)) return 'notrx';
  if (ct === 'unread' || /read|blur|cut/i.test(f) || t?.kind === 'Photo not read') return 'read';
  return { 'Wrong doctor': 'doctor', 'Survey question': 'q', 'App problem': 'app' }[t?.kind] || 'other';
}
/* the AI's flag on a photo says what the problem is about */
const kindOfFlag = (f) => (/duplicate/i.test(f || '') ? 'Duplicate photo' : /read|not found|not met|check|anyway/i.test(f || '') ? 'Photo not read' : '');

/* the ERP's clock is Asia/Kolkata: "YYYY-MM-DD HH:MM(:SS)" */
const erpDate = (s) => (s ? new Date(String(s).slice(0, 19).replace(' ', 'T') + '+05:30') : null);
export function when(s) {
  /* a day alone ("2026-12-16", when a prescription was sent): the day, no clock */
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return new Date(`${s}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const d = erpDate(s);
  if (!d || Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const mins = Math.round((now - d) / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/* it needs this person: unread, or a question waiting on the employee */
export const needsMe = (t) => Boolean(t && t.status !== 'Closed' && (t.unread || (t.status === 'Waiting on employee' && t.role === 'rep')));

export function useTickets(api, { campaign = '', enabled = true, every = 12000 } = {}) {
  const [state, setState] = useState({ data: null, loading: Boolean(enabled), error: '' });
  /* 13 Dec 2026 (review): each request has a number — only the newest answer is kept (switching surveys never shows
     the last one's numbers); nothing is asked while the screen is hidden */
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!api?.tickets) {
      setState((s) => (s.loading ? { ...s, loading: false } : s));
      return;
    }
    const n = ++seq.current;
    try {
      const data = await api.tickets(campaign ? { campaign } : {});
      if (n === seq.current) setState({ data, loading: false, error: '' });
    } catch (e) {
      if (n === seq.current) setState((s) => ({ ...s, loading: false, error: e?.message || 'Could not load your issues.' }));
    }
  }, [api, campaign]);
  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const id = setInterval(() => {
      if (document.visibilityState !== 'hidden') load();
    }, every);
    const wake = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', wake);
    return () => {
      seq.current += 1;
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [load, enabled, every]);
  return { ...state, reload: load };
}

/* a one-line text box that grows with what is typed, up to five lines, then scrolls */
function useGrow(value) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const h = Math.min(el.scrollHeight + 2, 132);
    el.style.height = `${Math.max(h, 44)}px`;
    el.style.overflowY = el.scrollHeight > 132 ? 'auto' : 'hidden';
  }, [value]);
  return ref;
}

/* 15 Dec 2026 · the reps' issues, seen from above: their manager's, and head office's (the server calls Survey Center's
   people 'center' — they were left out, so the CEO always read "None in this survey"). people: only these reps */
export const teamSide = (items, people) => (items || []).filter((t) => (t.role === 'manager' || t.role === 'center') && (!people || people.has(t.employee)));
/* 16 Dec 2026 (user: "they don't know where to see the progress; once it's uploaded or rejected they don't know") · the issues
   with how far each one is stand on the survey's page (TeamIssues.jsx): the rep's own, or those of a manager's people */
const isDone = (t) => ['Closed', 'Resolved'].includes(t.status);
/* only your own issues (a manager's list also has the team's; Survey Center's has everyone's). me: the list's own `me`: someone of
   Survey Center who answers a survey is 'center' on their own issue too */
const isMine = (t, me) => t.role === 'rep' || (t.employee ? Boolean(me?.employee) && t.employee === me.employee : Boolean(t.mine));
const mineOnly = (items, me = null) => (items || []).filter((t) => isMine(t, me));
/* where it stands: you (a question for the rep) · check (being looked at) · up (uploaded, or allowed) · no (not uploaded) · ans
   (a question that was answered) */
export const standing = (t) => {
  if (!isDone(t)) return t.status === 'Waiting on employee' ? 'you' : 'check';
  if (outcomeNo(t)) return 'no';
  return ['Uploaded for you', 'Allowed'].includes(doneReason(t).head) ? 'up' : 'ans';
};
export const endWord = (t) => {
  const h = doneReason(t).head;
  return h === 'Uploaded for you' ? 'Uploaded' : h === 'Resolved' ? 'Answered' : h;
};
/* ONE LOOK for an issue, in the list and on the issue itself (16 Dec 2026, user: "make it in a better UI"): one word for where it is, in
   its colour, with a round mark to find it by. Red: not uploaded · green: done · amber: being looked at, or a reply is needed · grey: sent.
   The same mark and colour for whoever looks (17 Dec 2026, user: "the issues look different in some places") */
export const TONES = {
  red: { bg: '#fee4e2', ink: '#b42318', fill: '#d92d20' },
  green: { bg: '#dcfce7', ink: '#067647', fill: '#16a34a' },
  amber: { bg: '#fef0c7', ink: '#b54708', fill: '#dc6803' },
  grey: { bg: '#e4e9f0', ink: '#344054', fill: '#5b6576' },
}; /* (Primary's own, as in TeamColours.module.css: the issue also opens where that box is not, on the photo screen) */
/* a question for the rep: to them it is a reply they owe, to everyone over them one they wait for */
export const waitWord = (rep) => (rep ? 'Reply needed' : 'Waiting for reply');
export function lookOf(t) {
  const st = standing(t);
  if (isDone(t)) return { word: st === 'up' && t.outcome?.no ? 'Partly uploaded' : endWord(t), at: t.done_at, ...(st === 'no' ? { tone: TONES.red, icon: 'times' } : { tone: TONES.green, icon: 'check' }) };
  if (st === 'you') return { word: waitWord(t.role === 'rep'), tone: TONES.amber, icon: 'comment', at: t.last_at };
  return t.seen_at ? { word: 'Being checked', tone: TONES.amber, icon: 'clock', at: t.seen_at } : { word: 'Sent', tone: TONES.grey, icon: 'send', at: t.created };
}
export function Mark({ look, solid = false, small = false }) {
  return (
    <span aria-hidden="true" className={cx("grid shrink-0 place-items-center rounded-full", small ? "size-8" : "size-10")} style={solid ? { background: look.tone.fill, color: '#fff' } : { background: look.tone.bg, color: look.tone.ink }}>
      <Icon name={look.icon} size={small ? "13px" : "15px"} />
    </span>
  );
}
/* why it was answered so, in a few words. Nothing more to say than the answer: '' */
export const reasonOf = (t) => {
  const o = t.outcome || {};
  if (!o.label && [o.sent, o.ok, o.no].filter(Boolean).length > 1) return [o.sent && `${o.sent} uploaded`, o.ok && `${o.ok} allowed`, o.no && `${o.no} not uploaded`].filter(Boolean).join(', '); /* several photos, not all the same */
  const r = doneReason(t);
  const why = r.why && r.why !== endWord(t) ? String(r.why).replace(/^1 /, '').replace(/(\d+) counted$/, 'quantity $1') : '';
  return why ? why[0].toUpperCase() + why.slice(1) : '';
};

/* ---------------------------------------------------------------- the bubble
   13 Dec 2026 (user: "a single number in a bubble — green for resolved, red for something"): what is new on your
   issues, as one number. Red: the ones that need you (a question or a reply, or "not uploaded" not read yet). Green:
   resolved ones not read yet (uploaded, allowed…). Red wins. Opening the chat reads it, and the number goes. */
export function issueBubble(items, { team = false, own = true } = {}) {
  let red = 0;
  let green = 0;
  (items || []).forEach((t) => {
    if (isDone(t)) {
      if (t.unread) {
        if (outcomeNo(t)) red += 1;
        else green += 1;
      }
    } else if (needsMe(t)) red += 1;
  });
  if (team) {
    const n = red + green;
    return n ? { n, tone: red ? 'red' : 'green', label: own ? `${n} new on your team's issues` : `${n} new on its issues` } : null;
  }
  if (red) return { n: red, tone: 'red', label: `${red} issue${red === 1 ? ' needs' : 's need'} you` };
  if (green) return { n: green, tone: 'green', label: `${green} issue${green === 1 ? '' : 's'} resolved, not read yet` };
  return null;
}
export { Bubble, isDone, isMine, mineOnly };

/* ---------------------------------------------------------------- the list of issues
   17 Dec 2026 (user: "the issues look different in some places, make them the same"): the same here and in the team view — Open and
   Closed, a round mark in the colour of where it is, the doctor and when, where it is and why */
/* a clock time or a day; within the hour how long ago */
const atOf = (v) => when(v).replace(/^(\d+)m$/, '$1 min');
export function IssueRow({ t, rep, onPick }) {
  const look = lookOf(t);
  const fresh = rep && isDone(t) && Boolean(t.unread); /* (a manager has not "read" most of them: nothing is new to them) */
  const who = t.doctor_name || t.subject;
  /* one fact more: why, or what Survey Center asks */
  const fact = isDone(t) ? reasonOf(t).replace(/^.+ found · (quantity \d+)$/, 'Found · $1') || typeOf(t) : standing(t) === 'you' && t.last_text ? `“${t.last_text}”` : typeOf(t);
  return (
    <li className="group/row">
      <button type="button" data-issue={t.name} onClick={() => onPick(t)} aria-label={`${who}. ${look.word}${fact ? `, ${fact}` : ''}. ${atOf(look.at)}${fresh ? '. New' : ''}. Open`} className={cx('flex w-full min-w-0 touch-manipulation items-center gap-2.5 pl-3.5 text-left transition-colors duration-150 hover:bg-sunken active:bg-sunken', FOCUS)}>
        <Mark look={look} small />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 border-t border-line-subtle py-2.5 pr-3.5 group-first/row:border-t-transparent">
          <span className="flex min-w-0 items-start gap-2">
            <b className={cx('line-clamp-2 min-w-0 flex-1 text-14 leading-[18px] text-heading [overflow-wrap:anywhere]', fresh ? 'font-bold' : 'font-semibold')}>{who}</b>
            <span className="flex shrink-0 items-center gap-1.5 text-12 leading-[18px] tabular-nums text-ds-secondary">
              {atOf(look.at)}
              <Icon name="chevron-right" size="10px" />
            </span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-13 leading-[18px]">
            <span className="shrink-0 font-semibold" style={{ color: look.tone.ink }}>{look.word}</span>
            {fact ? <span className="min-w-0 flex-1 truncate text-ds-secondary">{fact}</span> : null}
            {fresh ? <i aria-hidden="true" className="ml-auto size-2 shrink-0 rounded-full bg-brand" /> : null}
          </span>
        </span>
      </button>
    </li>
  );
}
/* what a list shows first: all of it, from seven on the first five */
const FEW = 5;
export function IssueRows({ l, rep, onPick }) {
  const [all, setAll] = useState(false);
  const long = l.length > FEW + 1;
  return (
    <>
      <ul className="m-0 list-none p-0">
        {(long && !all ? l.slice(0, FEW) : l).map((t) => (
          <IssueRow key={t.name} t={t} rep={rep} onPick={onPick} />
        ))}
      </ul>
      {long ? (
        <button type="button" data-more="" onClick={() => setAll(!all)} className={cx('flex h-10 w-full items-center justify-center gap-1.5 border-t border-line-subtle text-13 font-semibold text-brand-text transition-colors hover:bg-sunken', FOCUS)}>
          {all ? 'Show less' : `See all ${l.length}`}
        </button>
      ) : null}
    </>
  );
}
const newest = (a, b) => String(b.last_at || '').localeCompare(String(a.last_at || ''));
/* open or closed: which of them show, in order. For a rep it starts where something waits for them (a question: open; an answer not read
   yet: closed); what comes later is a bubble on the other chip, the list does not change under the reader */
export function useIssueTabs(items, rep) {
  const [pick, setPick] = useState(null);
  const [held] = useState(() => new Set()); /* new since the list was opened: it keeps its place once it is read */
  const all = items || [];
  const open = all.filter((t) => !isDone(t));
  const done = all.filter(isDone);
  const asks = rep ? open.filter((t) => standing(t) === 'you') : [];
  const fresh = rep ? done.filter((t) => t.unread) : [];
  fresh.forEach((t) => held.add(t.name));
  if (rep && all.length && pick == null) setPick(!asks.length && (fresh.length || !open.length) ? 'closed' : 'open');
  const which = pick === 'closed' && done.length ? 'closed' : open.length ? 'open' : 'closed';
  const rank = (t) => (!isDone(t) && standing(t) === 'you' ? 0 : held.has(t.name) ? 1 : isDone(t) ? 3 : 2);
  const shown = [...(which === 'open' ? open : done)].sort((a, b) => rank(a) - rank(b) || newest(a, b));
  /* what is new behind the chip that is not the one shown: red, it needs you; green, good news */
  const newIn = (id) => {
    const n = id === which ? 0 : id === 'open' ? asks.length : fresh.length;
    const red = id === 'open' || fresh.some((t) => standing(t) === 'no');
    return n ? { n, tone: red ? 'red' : 'green', label: id === 'open' ? `${n} need${n === 1 ? 's' : ''} your reply` : `${n} new answer${n === 1 ? '' : 's'}` } : null;
  };
  const chips = [{ id: 'open', label: 'Open', n: open.length }, { id: 'closed', label: 'Closed', n: done.length }].filter((v) => v.n).map((v) => ({ ...v, news: newIn(v.id) }));
  return { which, shown, chips: <Chips small label="Issues to show" at={which} onPick={setPick} items={chips} /> };
}

/* where an issue stands: Sent → Seen (who) → Resolved, each with its time */
/* a decision that let nothing through (only "not allowed" / a duplicate): shown in red */
const outcomeNo = (t) => {
  const oc = t?.outcome || {};
  return Boolean((oc.no || oc.reject) && !(oc.sent || oc.ok || oc.accept));
};
/* 13 Dec 2026 (user: "resolved should be green, with the reason — uploaded…; if not: not uploaded, upload again —
   everything should be there"): what the decision means for you, in a few words */
function doneReason(t) {
  const oc = t?.outcome || {};
  const res = String(t?.resolution || '');
  const photo = Boolean(t?.photo || t?.claim_type || t?.kind === 'Duplicate photo');
  const label = oc.label || res.replace(/\s*·\s*(not sent|sent|allowed)$/, '');
  const nf = t?.claim_type === 'notfound' || t?.claim?.type === 'notfound';
  if (outcomeNo(t)) return { no: true, icon: 'times-circle', head: photo ? 'Not uploaded' : 'Not allowed', why: label || 'Not allowed', next: nf ? 'send it anyway or retake it' : photo ? 'take a new photo' : '' };
  if (oc.sent || / · sent$/.test(res)) return { icon: 'check-circle', head: 'Uploaded for you', why: [label, oc.count ? `${oc.count} counted` : ''].filter(Boolean).join(' · '), next: 'in your sent prescriptions' };
  if (oc.ok) return { icon: 'check-circle', head: 'Allowed', why: label, next: 'you can send it now' };
  return { icon: 'check-circle', head: 'Resolved', why: res && res !== 'Resolved' ? res : '', next: '' };
}
/* the rep's Survey page (the Home card on app.elbrit.org): one small button with where things stand; it opens the sheet.
   (18 Dec 2026: kept as it was there, for the screens that still use it) */
const issueStage = (t) => (isDone(t) ? (t.unread && outcomeNo(t) ? 'you' : 'done') : needsMe(t) ? 'you' : t.seen_at ? 'seen' : 'sent');
const countStages = (items) => {
  const n = { all: items.length, you: 0, open: 0, done: 0 };
  items.forEach((t) => {
    const st = issueStage(t);
    n[st === 'sent' || st === 'seen' ? 'open' : st] += 1;
  });
  return n;
};
export function MyIssues({ api, campaign, title, className }) {
  const [open, setOpen] = useState(false);
  const [startAt, setStartAt] = useState(null);
  const { data, reload } = useTickets(api, { campaign });
  const items = mineOnly(data?.items);
  const sheet = (
    <HelpSheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reload();
      }}
      api={api}
      campaign={campaign}
      campaignTitle={title}
      start={startAt}
      only="rep"
    />
  );
  if (!items.length) return open ? sheet : null;
  const n = countStages(items);
  /* 13 Dec 2026 (user: "a simple button — keep only the current status / progress; when I press it, it shows the issues;
     I should mostly be seeing the dashboard"): the issues themselves are in the sheet. One issue opens its chat. */
  const openIt = () => {
    setStartAt(items.length === 1 ? items[0].name : null);
    setOpen(true);
  };
  const b = issueBubble(items);
  const words = [n.you ? `${n.you} need${n.you === 1 ? 's' : ''} you` : '', n.open ? `${n.open} open` : '', n.done ? `${n.done} resolved` : ''].filter(Boolean).join(' · ');
  return (
    <>
      <button
        type="button"
        onClick={openIt}
        aria-label={`Your issues: ${words}${b ? `. ${b.label}` : ''}. Open`}
        className={cx(
          'flex min-h-[56px] w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-left outline-none ring-1 ring-line transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-brand-fill',
          className,
        )}
      >
        <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
          <Icon name="comments" size="var(--fs-16, 16px)" />
          <Bubble b={b} className="absolute -right-2 -top-2" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="text-14 font-semibold leading-5 text-heading">Your issues</span>
            <span className="text-12 font-semibold tabular-nums text-ds-muted">{items.length}</span>
          </span>
          <span className="truncate text-12 leading-4 text-ds-secondary">{words}</span>
        </span>
        <Icon name="chevron-right" size="var(--fs-12, 12px)" className="shrink-0 text-ds-muted" />
      </button>
      {sheet}
    </>
  );
}

/* ---------------------------------------------------------------- the sheet */

/* onPhoto(t): the way to a new photo, for one that was not uploaded (null: there is none here) */
export function HelpSheet({ open, onOpenChange, api, campaign = '', campaignTitle = '', start = null, preset = null, onReported = null, only = '', people = null, own = true, onPhoto = null }) {
  /* null: your issues · 'new': the report form · else the issue's chat */
  const [view, setView] = useState(null);
  const [listed, setListed] = useState(false);
  useEffect(() => {
    if (open) {
      setView(start || null);
      setListed(!start);
    } else setView(null); /* (a chat left open must not mark new messages read when the sheet opens again) */
  }, [open, start]);
  const { data, loading, error, reload } = useTickets(api, { campaign, enabled: open });
  const items = only === 'manager' ? teamSide(data?.items, people) : only ? mineOnly(data?.items, data?.me) : data?.items || [];
  const rep = only !== 'manager';
  const tabs = useIssueTabs(items, rep);
  const toList = () => {
    setListed(true);
    setView(null);
    reload();
  };
  return (
    <Sheet.Root open={open} onOpenChange={onOpenChange} desktop="dialog">
      <Sheet.Popup surface="app">
        {view === 'new' && preset?.claim ? (
          <ClaimForm
            key={preset.key || 'claim'}
            api={api}
            campaign={campaign}
            campaignTitle={campaignTitle}
            preset={preset}
            onBack={listed || items.length ? toList : null}
            onMade={(t) => {
              onReported?.(t, preset);
              reload();
              setView(t.name);
            }}
          />
        ) : view === 'new' ? (
          <ReportForm
            key={preset?.key || 'new'}
            api={api}
            campaign={campaign}
            campaignTitle={campaignTitle}
            preset={preset}
            onBack={listed || items.length ? toList : null}
            onMade={(t) => {
              onReported?.(t, preset);
              reload();
              setView(t.name);
            }}
            onOpen={(n) => setView(n)}
          />
        ) : view ? (
          <TicketChat api={api} name={view} seed={items.find((t) => t.name === view)} onBack={toList} onPhoto={onPhoto} />
        ) : (
          <>
            <Sheet.Header>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                <Sheet.Title>{rep ? 'Your issues' : own ? "Your team's issues" : 'Issues'}</Sheet.Title>
                {items.length ? tabs.chips : null}
              </div>
              <Sheet.Close />
            </Sheet.Header>
            <Sheet.Body>
              {loading && !data ? (
                <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
                  {[0, 1].map((i) => (
                    <span key={i} className="h-14 animate-pulse rounded-xl bg-sunken" />
                  ))}
                </div>
              ) : error && !data ? (
                <p className="m-0 rounded-xl bg-danger-wash p-3 text-13 text-danger-text">{error}</p>
              ) : items.length ? (
                <div className="overflow-hidden rounded-2xl border border-line">
                  <IssueRows key={tabs.which} l={tabs.shown} rep={rep} onPick={(t) => setView(t.name)} />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
                  <span className="grid size-12 place-items-center rounded-2xl bg-brand-tint text-brand-text">
                    <Icon name="comments" size="var(--fs-18, 18px)" />
                  </span>
                  <p className="m-0 text-14 font-semibold text-heading">No issues</p>
                  <p className="m-0 max-w-[280px] text-13 leading-5 text-ds-secondary">When something goes wrong with a photo, Report is right there on it. Survey Center replies here.</p>
                </div>
              )}
            </Sheet.Body>
            {/* (no general "Report a problem" here: Report is on the photo where the problem happens) */}
          </>
        )}
      </Sheet.Popup>
    </Sheet.Root>
  );
}

/* ---------------------------------------------------------------- photos you add (report form and chat)
   12 Dec 2026 (user: "they could upload images"): each photo uploads as soon as it is picked (a thin bar shows how far),
   up to 3; × takes one off. */
function useAttach(api, max = 3) {
  const [list, setList] = useState([]);
  const ref = useRef(list);
  ref.current = list;
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
      ref.current.forEach((x) => URL.revokeObjectURL(x.preview));
    },
    [],
  );
  const patch = (id, p) => {
    if (live.current) setList((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  };
  const add = (files) => {
    const room = Math.max(0, max - ref.current.length);
    [...files]
      .filter((f) => /^image\//.test(f.type))
      .slice(0, room)
      .forEach((file) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        setList((l) => [...l, { id, preview: URL.createObjectURL(file), progress: 0, url: '', err: '' }]);
        api
          .uploadFile(file, (pr) => patch(id, { progress: pr }))
          .then((up) => patch(id, { url: up.file_url, progress: 1 }))
          .catch((e) => patch(id, { err: e?.message || 'It could not be uploaded.' }));
      });
  };
  const remove = (id) => {
    const x = ref.current.find((y) => y.id === id);
    if (x) URL.revokeObjectURL(x.preview);
    setList((l) => l.filter((y) => y.id !== id));
  };
  const clear = () => {
    ref.current.forEach((x) => URL.revokeObjectURL(x.preview));
    setList([]);
  };
  return { list, add, remove, clear, max, urls: list.filter((x) => x.url).map((x) => x.url), busy: list.some((x) => !x.url && !x.err), full: list.length >= max };
}

function PhotoInput({ att, label }) {
  return <input type="file" accept="image/*" multiple className="sr-only" aria-label={label} onChange={(e) => {
    att.add(e.target.files || []);
    e.target.value = '';
  }} />;
}

function AttachTiles({ att, small = false }) {
  const box = small ? 'size-12 rounded-lg' : 'size-16 rounded-xl';
  return (
    <div className="flex flex-wrap gap-2">
      {att.list.map((x) => (
        <span key={x.id} className={cx('relative shrink-0 overflow-hidden bg-sunken ring-1 ring-line', box)}>
          <img src={x.preview} alt="" className="size-full object-cover" />
          {!x.url && !x.err ? (
            <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-black/30">
              <span className="block h-full origin-left rounded-full bg-white transition-transform duration-200" style={{ transform: `scaleX(${Math.max(0.06, x.progress)})` }} />
            </span>
          ) : null}
          {x.err ? (
            <span title={x.err} className="absolute inset-0 grid place-items-center bg-danger-fill/80 text-on-brand">
              <Icon name="exclamation-triangle" size="var(--fs-14)" />
            </span>
          ) : null}
          <button type="button" onClick={() => att.remove(x.id)} aria-label="Remove this photo" className="absolute right-0.5 top-0.5 grid size-6 place-items-center rounded-full bg-black/60 text-white">
            <Icon name="times" size="var(--fs-10, 10px)" />
          </button>
        </span>
      ))}
      {!att.full && !small ? (
        <label className={cx('flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-line-strong text-ds-secondary transition-colors hover:border-brand-fill hover:text-brand-text focus-within:ring-2 focus-within:ring-brand-fill', box)}>
          <Icon name="camera" size="var(--fs-16, 16px)" />
          <span className="text-[10px] font-medium leading-none">Add photo</span>
          <PhotoInput att={att} label="Add a photo" />
        </label>
      ) : null}
    </div>
  );
}

/* one of your recent photos to pick: the photo, what the AI flagged on it, the doctor */
const FLAG_TONE = { danger: 'bg-danger-fill text-on-brand', warning: 'bg-warning text-on-brand' };
function PickTile({ api, it, on, onPick }) {
  const src = useTicketPhoto(api, '', it.photo);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      aria-label={[it.doctor || 'Photo', it.flag, it.sent ? 'sent' : 'not sent'].filter(Boolean).join(', ')}
      className="group flex w-[84px] shrink-0 flex-col gap-1 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-fill"
    >
      <span className={cx('relative block h-[100px] w-full overflow-hidden rounded-xl bg-sunken transition-shadow duration-150', on ? 'ring-2 ring-brand-fill ring-offset-2 ring-offset-surface' : 'ring-1 ring-line')}>
        <PhotoFill src={src} />
        {it.flag ? <span className={cx('absolute inset-x-1 bottom-1 truncate rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-4', FLAG_TONE[it.tone] || 'bg-surface text-heading')}>{it.flag}</span> : null}
        {on ? (
          <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-brand-fill text-on-brand shadow-sm">
            <Icon name="check" size="var(--fs-10, 10px)" />
          </span>
        ) : it.ticket ? (
          <span title="It has an issue" className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-surface text-brand-text shadow-sm">
            <Icon name="comments" size="var(--fs-10, 10px)" />
          </span>
        ) : null}
      </span>
      <span className="truncate px-0.5 text-11 font-medium leading-4 text-heading">{it.doctor || 'Doctor not read'}</span>
      <span className="-mt-1 truncate px-0.5 text-[10px] leading-4 text-ds-muted">
        {it.sent ? 'Sent' : 'Not sent'}
        {it.at ? ` · ${when(it.at)}` : ''}
      </span>
    </button>
  );
}

/* ---------------------------------------------------------------- the report form
   12 Dec 2026 (user: "upload images, tag the error or AI flag they got directly, and more"): pick the photo it is about
   (your recent ones, what the AI flagged first — picking one fills in what's wrong), what's wrong, a few words, your own
   photos (a screenshot, the prescription). A photo that already has an issue opens that issue instead. */
function ReportForm({ api, campaign, campaignTitle, preset = null, onBack, onMade, onOpen }) {
  const [pics, setPics] = useState(null);
  /* the Report link on a flagged photo comes with that photo (12 Dec 2026) */
  const [pick, setPick] = useState(preset?.photo ? preset : null);
  const [kind, setKind] = useState(preset ? preset.kind || kindOfFlag(preset.flag) : '');
  const [text, setText] = useState(preset?.text || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const att = useAttach(api);
  const ref = useGrow(text);
  useEffect(() => {
    let on = true;
    if (!api?.ticketPhotos) {
      setPics({ items: [], flagged: 0 });
      return undefined;
    }
    api
      .ticketPhotos(campaign)
      .then((r) => on && setPics(r || { items: [], flagged: 0 }))
      .catch(() => on && setPics({ items: [], flagged: 0 }));
    return () => {
      on = false;
    };
  }, [api, campaign]);
  const same = (a, b) => Boolean(a && b && (a.key === b.key || (a.photo && a.photo === b.photo) || (a.job && a.job === b.job)));
  const items = useMemo(() => {
    const base = pics?.items || [];
    return preset?.photo && !base.some((x) => same(x, preset)) ? [preset, ...base] : base;
  }, [pics, preset]);
  useEffect(() => {
    const hit = preset?.photo && (pics?.items || []).find((x) => same(x, preset));
    if (hit) setPick(hit); /* the server's own entry: its record, and whether it has an issue */
  }, [pics, preset]);
  const k = KINDS.find((x) => x.k === kind);
  const words = text.trim();
  const ready = !busy && !att.busy && (words.length >= 3 || (kind && (pick || att.urls.length)));
  const choose = (it) => {
    if (pick?.key === it.key) {
      setPick(null);
      return;
    }
    setPick(it);
    const fk = kindOfFlag(it.flag);
    if (fk) setKind(fk);
  };
  const send = async () => {
    if (!ready) return;
    setBusy(true);
    setErr('');
    try {
      const doc = pick?.doctor || '';
      const subject = (k ? `${k.k}${doc ? ` · ${doc}` : ''}` : words.split(/[.\n!?]/)[0].trim() || 'Photo').slice(0, 120);
      const t = await api.ticketDo({
        action: 'create',
        kind: kind || 'Other',
        subject,
        text: words || [k?.short, pick?.flag ? `the AI said “${pick.flag}”` : ''].filter(Boolean).join(': '),
        campaign: campaign || '',
        record: pick?.record || '',
        job: pick?.job || '',
        photo: pick && !pick.record && !pick.job ? pick.photo || '' : '',
        files: JSON.stringify(att.urls),
      });
      att.clear();
      onMade(t);
    } catch (e) {
      setErr(e?.message || 'It could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const H = 'm-0 text-13 font-semibold text-heading';
  return (
    <>
      <Sheet.Header>
        <div className="flex min-w-0 items-center gap-1.5">
          {onBack ? (
            <button type="button" onClick={onBack} aria-label="Back" className="-ml-1.5 grid size-10 shrink-0 place-items-center rounded-full text-heading outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
              <Icon name="chevron-left" />
            </button>
          ) : null}
          <div className="flex min-w-0 flex-col">
            <Sheet.Title>Report a problem</Sheet.Title>
            <p className="m-0 truncate text-12 text-ds-muted">{campaignTitle ? `${campaignTitle} · ` : ''}Survey Center replies here</p>
          </div>
        </div>
        <Sheet.Close />
      </Sheet.Header>
      <Sheet.Body>
        <div className="flex flex-col gap-5 pb-1">
          {pics === null ? (
            <div className="flex gap-2.5" aria-busy="true" aria-label="Loading your photos">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-[100px] w-[84px] shrink-0 animate-pulse rounded-xl bg-sunken" />
              ))}
            </div>
          ) : items.length ? (
            <section aria-labelledby="rp-photo" className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id="rp-photo" className={H}>
                  Which photo is it about?
                </h3>
                <span className={cx('shrink-0 text-11', pics.flagged ? 'font-semibold text-danger-text' : 'text-ds-muted')}>{pics.flagged ? `${pics.flagged} flagged by the AI` : 'Optional'}</span>
              </div>
              <div role="group" aria-labelledby="rp-photo" className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1 pt-1 [scrollbar-width:none]">
                {items.map((it) => (
                  <PickTile key={it.key} api={api} it={it} on={pick?.key === it.key} onPick={() => choose(it)} />
                ))}
              </div>
              {pick?.ticket ? (
                <div className="flex items-center gap-2.5 rounded-xl bg-brand-tint-weak px-3 py-2 ring-1 ring-brand-fill/20">
                  <Icon name="comments" className="shrink-0 text-brand-text" />
                  <span className="min-w-0 flex-1 text-12 leading-4 text-ds-secondary">This photo already has an issue. Write there.</span>
                  <button type="button" onClick={() => onOpen(pick.ticket)} className="h-8 shrink-0 rounded-full bg-brand-fill px-3.5 text-12 font-semibold text-on-brand">
                    Open it
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          <section aria-labelledby="rp-kind" className="flex flex-col gap-2">
            <h3 id="rp-kind" className={H}>
              What’s wrong?
            </h3>
            <div role="group" aria-labelledby="rp-kind" className="flex flex-wrap gap-1.5">
              {KINDS.map((x) => (
                <button
                  key={x.k}
                  type="button"
                  aria-pressed={kind === x.k}
                  onClick={() => setKind(kind === x.k ? '' : x.k)}
                  className={cx(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-13 font-medium transition-colors duration-150',
                    kind === x.k ? 'border-brand-fill bg-brand-tint text-brand-text' : 'border-line bg-surface text-ds-secondary hover:border-line-strong',
                  )}
                >
                  <Icon name={kind === x.k ? 'check' : x.icon} size="var(--fs-12, 12px)" />
                  {x.short}
                </button>
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <label htmlFor="rp-text" className={H}>
              Tell us more
            </label>
            <textarea
              id="rp-text"
              ref={ref}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder={k?.ph || 'What happened?'}
              className="min-h-[88px] w-full resize-none overflow-hidden rounded-xl border border-line bg-surface px-3.5 py-2.5 text-16 leading-6 text-heading outline-none placeholder:text-ds-muted focus:border-brand-fill"
            />
          </section>

          <section aria-labelledby="rp-att" className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="rp-att" className={H}>
                Add photos
              </h3>
              <span className="text-11 text-ds-muted">A screenshot or the prescription · up to {att.max}</span>
            </div>
            <AttachTiles att={att} />
          </section>
        </div>
      </Sheet.Body>
      <Sheet.Footer>
        <div className="flex flex-col gap-1.5">
          {err ? (
            <p role="alert" className="m-0 text-12 text-danger-text">
              {err}
            </p>
          ) : null}
          <button
            type="button"
            onClick={send}
            disabled={!ready}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-fill text-14 font-semibold text-on-brand transition-transform active:scale-[0.99] disabled:bg-sunken disabled:text-ds-muted"
          >
            <Icon name={busy || att.busy ? 'spin pi-spinner' : 'send'} />
            {busy ? 'Sending…' : att.busy ? 'Uploading photos…' : 'Send to Survey Center'}
          </button>
          {!ready && !busy && !att.busy ? <p className="m-0 text-center text-11 text-ds-muted">Pick what’s wrong and a photo, or write a line</p> : null}
        </div>
      </Sheet.Footer>
    </>
  );
}

/* ---------------------------------------------------------------- ASK SURVEY CENTER TO CHECK (a claim)
   12 Dec 2026 (user: "I need Report here… they could raise to say it's not a duplicate, then it comes to Survey Center
   with the photo it is claimed to be duplicated from; Survey Center marks it duplicate and closes, or accepts and it's
   marked sent for them… for the survey centre in general"). From a flagged photo: the photo and the one it is said to
   repeat, what you say (one line, fixed by the flag), why, your own photos. Survey Center decides; the photo on your
   phone follows (sent for you, or remove it / take a new one). */
const CLAIM_WORDS = {
  duplicate: ['It’s a different prescription', 'Why is it different? e.g. a second visit, another patient with the same name'],
  duplicates: ['They’re different prescriptions', 'Which ones are different, and why? e.g. copy 2 is a second visit'],
  notfound: ['The tablet is on it', 'Where is it? e.g. line 3, handwritten'],
  unread: ['It can be read', 'Anything to help? e.g. the date is at the top right'],
  sent_dup: ['It’s a different prescription', 'Why is it different? e.g. a second visit'],
  sent_nf: ['The tablet is on it', 'Where is it? e.g. line 3, handwritten'],
};
/* 16 Dec 2026 · the one sent is in another survey: one prescription, two medicines */
const otherSurvey = (product) => ({ words: [`${product || 'This medicine'} is on it too`, 'Anything to add? e.g. both medicines are on one prescription'], tags: ['Both medicines are on it', 'Same patient, one prescription'] });
const FLAG_CLAIM = {
  ai_generated: ['It’s a real photo of a real prescription', 'Where was it taken? e.g. at the clinic, from the patient'],
  screen_photo: ['It’s the real prescription', 'Why a screen? e.g. the patient had it only on WhatsApp'],
  not_prescription: ['It is a prescription', 'What is it? e.g. a printed hospital prescription'],
  cut_off: ['Everything needed is in the photo', 'What’s cut off, and does it matter?'],
  blurred: ['It can be read', 'What can be read on it? e.g. the doctor, the date and CALBRIT line 2'],
  unreadable: ['It can be read', 'What can be read on it? e.g. the doctor, the date and CALBRIT line 2'],
};
/* 13 Dec 2026 (user: "for the rep's chat add some preset tags, but don't take much space"): one row of small tags.
   A tag goes into the text (tap it again to take it out), so what is sent is what is written, and it can be changed. */
const DUP_TAGS = ['Different patient', 'Different date', 'Second visit', 'Different medicines', 'Different doctor'];
const NF_TAGS = ['Handwritten', 'Short name (CAL 60K)', 'Brand name written', 'Near the bottom', 'On the back'];
const READ_TAGS = ['Doctor is readable', 'Date is readable', 'CALBRIT line is readable', 'No better photo'];
const WHY_TAGS = {
  duplicate: DUP_TAGS,
  duplicates: ['Copy 2 is a second visit', ...DUP_TAGS],
  sent_dup: DUP_TAGS,
  notfound: NF_TAGS,
  sent_nf: NF_TAGS,
  unread: READ_TAGS,
  ai_generated: ['Taken at the clinic', 'Photo from the patient', 'Original paper'],
  screen_photo: ['Patient had it on WhatsApp', 'Only a digital copy'],
  not_prescription: ['Printed prescription', 'Hospital prescription'],
  cut_off: ['Doctor and date are in', 'CALBRIT line is in'],
  blurred: READ_TAGS,
  unreadable: READ_TAGS,
};
/* what the employee can say in a chat, from where the issue is */
function chatTags(t) {
  if (!t || t.role !== 'rep') return [];
  const about = {
    dup: ['Different patient', 'Different date', 'Second visit', 'Different medicines'],
    ai: ['Taken at the clinic', 'Photo from the patient', 'Original paper'],
    screen: ['Patient had it on WhatsApp', 'Only a digital copy'],
    notrx: ['Printed prescription', 'Hospital prescription'],
    nf: ['Handwritten', 'Short name (CAL 60K)', 'Brand name written', 'Near the bottom'],
    read: ['Doctor is readable', 'Date is readable', 'CALBRIT line is readable'],
    doctor: ['Doctor’s stamp is on it', 'Name is on top'],
    q: ['Got it, thanks', 'One more question'],
    app: ['Still happening', 'Working now', 'Sending a screenshot'],
    other: [],
  }[issueType(t)] || [];
  if (['Resolved', 'Closed'].includes(t.status)) return outcomeNo(t) ? ['OK, I’ll retake it', 'Please check again', 'Why not?'] : ['Thanks!', 'OK'];
  if (t.status === 'Waiting on employee') return ['Yes', 'No', 'Sending a photo now', ...about];
  return [...about, 'Any update?'];
}
const tagRe = (g) => new RegExp(`(^|,\\s*)${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s*(,|$))`, 'i');
const hasTag = (text, g) => tagRe(g).test(String(text || '').trim());
const lc1 = (g) => (/^[A-Z][a-z’']/.test(g) ? g[0].toLowerCase() + g.slice(1) : g);
function withTag(text, g) {
  const v = String(text || '').trim();
  if (hasTag(v, g)) {
    const out = v.replace(tagRe(g), '').replace(/^\s*,\s*/, '').trim();
    return out ? out[0].toUpperCase() + out.slice(1) : '';
  }
  return v ? `${v.replace(/[\s,.]+$/, '')}, ${lc1(g)}` : g;
}
function TagRow({ tags, text, onText, label = 'Quick words' }) {
  const ref = useRef(null);
  const [end, setEnd] = useState(true);
  const look = () => {
    const el = ref.current;
    if (el) setEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  };
  useEffect(look, [tags.length]);
  if (!tags.length) return null;
  return (
    <div
      ref={ref}
      onScroll={look}
      role="group"
      aria-label={label}
      className={cx('-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', !end && '[mask-image:linear-gradient(to_right,#000_80%,transparent)]')}
    >
      {tags.map((g) => {
        const on = hasTag(text, g);
        return (
          <button
            key={g}
            type="button"
            aria-pressed={on}
            onClick={() => onText(withTag(text, g))}
            className={cx(
              'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-12 font-medium outline-none ring-1 transition-colors focus-visible:ring-2 focus-visible:ring-brand-fill',
              on ? 'bg-brand-tint text-brand-text ring-brand-fill/40' : 'bg-surface text-ds-secondary ring-line hover:bg-sunken hover:text-heading',
            )}
          >
            <Icon name={on ? 'check' : 'plus'} size="8px" className={on ? '' : 'opacity-60'} />
            {g}
          </button>
        );
      })}
    </div>
  );
}
/* local: the photo on this phone (one not sent yet is only here) */
function Shot({ api, src, local = '', label, flag, onZoom }) {
  const far = useTicketPhoto(api, '', local ? '' : src);
  const img = local || far;
  return (
    <button type="button" onClick={() => img && onZoom(img)} aria-label={`${label}: open the photo`} className="flex min-w-0 flex-col gap-1.5 text-left">
      <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-xl bg-sunken ring-1 ring-line">
        <PhotoFill src={img} />
        {flag ? <span className="absolute inset-x-1.5 bottom-1.5 truncate rounded-md bg-danger-fill px-1.5 py-0.5 text-[10px] font-semibold leading-4 text-on-brand">{flag}</span> : null}
      </span>
      <span className="truncate text-11 font-medium text-ds-secondary">{label}</span>
    </button>
  );
}
function ClaimForm({ api, campaignTitle, campaign, preset, onBack, onMade }) {
  const cl = preset.claim;
  const shots = preset.shots && preset.shots.length ? preset.shots : [{ src: preset.photo, label: 'The photo', flag: preset.flag }];
  const many = cl.type === 'duplicate' && shots.some((x) => x.ref);
  const fk = cl.type === 'flag' ? (cl.codes || [])[0] : '';
  const other = cl.type === 'duplicate' && preset.sentRef?.survey ? otherSurvey(preset.product) : null;
  const [w0, ph] = other?.words || (fk && FLAG_CLAIM[fk]) || CLAIM_WORDS[many ? 'duplicates' : cl.type] || ['Please check it', 'Tell Survey Center why'];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const att = useAttach(api);
  const ref = useGrow(text);
  const [zoom, setZoom] = useState(null);
  const send = async () => {
    if (busy || att.busy) return;
    setBusy(true);
    setErr('');
    try {
      /* nothing written: what you say is the message (the ERP wants one) */
      /* 15 Dec 2026 · a photo not sent is only on this phone (the AI's copy goes once it is read): it goes up with the report,
         so Survey Center sees it, and can send it for you */
      const up = typeof preset.upload === 'function' ? await preset.upload() : {};
      const claim = cl.photos ? { ...cl, photos: cl.photos.map((x) => (x.job && up[x.job] ? { ...x, url: up[x.job] } : x)) } : cl;
      const t = await api.ticketDo({ action: 'create', text: text.trim() || w0, campaign: campaign || '', claim: JSON.stringify(claim), files: JSON.stringify(att.urls) });
      att.clear();
      onMade(t);
    } catch (e) {
      setErr(e?.message || 'It could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const dupT = cl.type === 'duplicate' || cl.type === 'sent_dup';
  return (
    <>
      <Sheet.Header>
        <div className="flex min-w-0 items-center gap-1.5">
          {onBack ? (
            <button type="button" onClick={onBack} aria-label="Back" className="-ml-1.5 grid size-10 shrink-0 place-items-center rounded-full text-heading outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
              <Icon name="chevron-left" />
            </button>
          ) : null}
          <div className="flex min-w-0 flex-col">
            <Sheet.Title>Ask Survey Center to check</Sheet.Title>
            <p className="m-0 truncate text-12 text-ds-muted">{[preset.doctor, campaignTitle].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <Sheet.Close />
      </Sheet.Header>
      <Sheet.Body>
        <div className="flex flex-col gap-4 pb-1">
          {/* 14 Dec 2026 · all the copies go; the original is only there to compare */}
          {many ? (
            <p className="m-0 text-12 leading-4 text-ds-secondary">
              {shots.filter((x) => !x.ref).length > 1
                ? `The original is there only to compare. Survey Center decides about all ${shots.filter((x) => !x.ref).length} copies at once.`
                : 'The original is there only to compare. Survey Center decides about this photo.'}
            </p>
          ) : null}
          <div className={cx('grid gap-3', shots.length + (preset.sentRef ? 1 : 0) > 2 ? 'grid-cols-3' : 'grid-cols-2')}>
            {shots.map((x, i) => (
              <Shot key={x.id || i} api={api} src={x.src} local={x.local} label={x.label} flag={x.flag} onZoom={setZoom} />
            ))}
            {preset.sentRef ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-xl bg-sunken px-2 text-center ring-1 ring-line">
                  <Icon name="check-circle" size="var(--fs-16, 16px)" className="text-approved-text" />
                  <span className="text-11 font-semibold leading-4 text-heading">{preset.sentRef.survey ? `Sent in ${preset.sentRef.survey}` : 'Sent before'}</span>
                  <span className="text-[10px] leading-3 text-ds-muted">{[preset.sentRef.doctor, when(preset.sentRef.at) || preset.sentRef.at].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="truncate text-11 font-medium text-ds-secondary">{preset.sentRef.record}</span>
              </div>
            ) : dupT && shots.length === 1 ? <span /> : null}
          </div>
          {/* 13 Dec 2026: the two sides, plainly — what the AI found, and what you say */}
          <dl className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 rounded-xl bg-brand-tint-weak px-3 py-2.5 ring-1 ring-brand-fill/20">
            <dt className="text-11 text-ds-secondary">AI flag</dt>
            <dd className="m-0 flex min-w-0 items-center gap-1.5 text-13 font-semibold leading-5 text-heading">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface text-warning ring-1 ring-line">
                <Icon name={(TYPES[claimTypeOf(cl)] || TYPES.other).icon} size="var(--fs-12, 12px)" />
              </span>
              <span className="min-w-0 truncate">{TYPES[claimTypeOf(cl)] ? TYPES[claimTypeOf(cl)].label : preset.flag || 'A problem'}</span>
            </dd>
            <dt className="text-11 text-ds-secondary">You say</dt>
            <dd className="m-0 flex min-w-0 items-center gap-1.5 text-14 font-semibold leading-5 text-heading">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-fill text-on-brand">
                <Icon name="flag" size="var(--fs-11, 11px)" />
              </span>
              <span className="min-w-0">{w0}</span>
            </dd>
          </dl>
          <section className="flex flex-col gap-2">
            <label htmlFor="cl-text" className="m-0 text-13 font-semibold text-heading">
              Why?
            </label>
            <TagRow tags={other?.tags || (fk && WHY_TAGS[fk]) || WHY_TAGS[many ? 'duplicates' : cl.type] || []} text={text} onText={setText} label="Tap to add a reason" />
            <textarea
              id="cl-text"
              ref={ref}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              placeholder={ph}
              className="min-h-[68px] w-full resize-none overflow-hidden rounded-xl border border-line bg-surface px-3.5 py-2.5 text-16 leading-6 text-heading outline-none placeholder:text-ds-muted focus:border-brand-fill"
            />
          </section>
          <section aria-labelledby="cl-att" className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="cl-att" className="m-0 text-13 font-semibold text-heading">
                Add photos
              </h3>
              <span className="text-11 text-ds-muted">Optional · up to {att.max}</span>
            </div>
            <AttachTiles att={att} />
          </section>
          <ol className="m-0 flex list-none flex-col gap-1.5 rounded-xl bg-sunken px-3 py-2.5 text-12 leading-4 text-ds-secondary">
            <li className="flex gap-2">
              <span className="font-semibold text-heading">1</span>They look at {shots.length > 1 || preset.sentRef ? 'the photos' : 'the photo'}.
            </li>
            <li className="flex gap-2">
              <span className="font-semibold text-heading">2</span>
              {cl.type.startsWith('sent') ? 'If they agree, they correct it. If not, they tell you why.' : cl.type === 'notfound' ? 'If they agree, they upload it for you, with the count. If not, you can still send it (marked not found), or retake it.' : 'If they agree, they upload it for you: nothing to send again. If not, it is not uploaded: take a new photo.'}
            </li>
            <li className="flex gap-2">
              <span className="font-semibold text-heading">3</span>You see the answer on the photo, and in Your issues on the Survey page.
            </li>
          </ol>
        </div>
      </Sheet.Body>
      <Sheet.Footer>
        <div className="flex flex-col gap-1.5">
          {err ? (
            <p role="alert" className="m-0 text-12 text-danger-text">
              {err}
            </p>
          ) : null}
          <button
            type="button"
            onClick={send}
            disabled={busy || att.busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-fill text-14 font-semibold text-on-brand transition-transform active:scale-[0.99] disabled:bg-sunken disabled:text-ds-muted"
          >
            <Icon name={busy || att.busy ? 'spin pi-spinner' : 'send'} />
            {busy ? 'Sending…' : att.busy ? 'Uploading photos…' : 'Send to Survey Center'}
          </button>
        </div>
      </Sheet.Footer>
      {zoom ? (
        <button type="button" onClick={() => setZoom(null)} aria-label="Close the photo" className="fixed inset-0 z-[2000] grid place-items-center bg-black/80 p-4">
          <img src={zoom} alt="" className="max-h-full max-w-full rounded-xl" />
        </button>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- the chat
   12 Dec 2026 (user: "the chat is complicated, more buttons… it should be easy"): a title and one status line, the photo
   small, the messages, one box to write. Whose turn it is follows the last message (no buttons for it); a manager or
   Survey Center has one Resolve; the employee closes a resolved one; a closed one can be reopened. */

/* null: loading · false: it can't be shown (no photo, or it failed) · else the image */
export function useTicketPhoto(api, ticket, url) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true;
    let made = null;
    setSrc(null);
    if (!url || !api?.ticketFile) {
      setSrc(false);
      return undefined;
    } /* no ticket: a photo of my own */
    Promise.resolve(api.ticketFile(ticket, url))
      .then((b) => {
        if (!live) return;
        if (!b) {
          setSrc(false);
          return;
        }
        made = URL.createObjectURL(b);
        setSrc(made);
      })
      .catch(() => live && setSrc(false));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [api, ticket, url]);
  return src;
}

function PhotoFill({ src }) {
  if (src) return <img src={src} alt="" className="size-full object-cover" />;
  if (src === false)
    return (
      <span className="absolute inset-0 grid place-items-center text-ds-muted" title="The photo can't be shown">
        <Icon name="image" size="var(--fs-14, 14px)" />
      </span>
    );
  return <span className="absolute inset-0 animate-pulse bg-sunken" />;
}
function Thumb({ api, ticket, url, label, onZoom, big = false }) {
  const src = useTicketPhoto(api, ticket, url);
  return (
    <button type="button" onClick={() => src && onZoom(src)} aria-label={`${label || 'Photo'}: open the photo`} className="flex shrink-0 flex-col items-center gap-1">
      <span className={cx('relative block overflow-hidden bg-sunken ring-1 ring-line', big ? 'size-24 rounded-xl' : 'h-16 w-[52px] rounded-lg')}>
        <PhotoFill src={src} />
      </span>
      {label ? <span className="text-[10px] text-ds-muted">{label}</span> : null}
    </button>
  );
}

/* a photo of the issue; its name stands under it, nothing on it (bare: the only one, no name). A tap makes it as large as it can be */
function CasePhoto({ api, ticket, x, onZoom, bare = false }) {
  const src = useTicketPhoto(api, ticket, x.photo);
  return (
    <button type="button" onClick={() => src && onZoom(src)} title="Make it larger" aria-label={`${x.label || 'Photo'}: open the photo`} className={cx('group flex min-w-0 cursor-zoom-in touch-manipulation flex-col gap-1 text-left outline-none')}>
      <span className={cx('relative block w-full overflow-hidden rounded-xl bg-surface ring-1 ring-black/10 transition-shadow group-focus-visible:ring-2 group-focus-visible:ring-brand-fill', bare ? 'h-[clamp(96px,20dvh,168px)]' : 'h-[clamp(76px,14dvh,116px)]')}>
        {src ? <img src={src} alt="" className="absolute inset-0 size-full object-cover object-[50%_12%]" /> : <PhotoFill src={src} />}
        {bare && src ? (
          <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-white/90 text-[#0b1220] shadow-sm">
            <Icon name="search-plus" size="12px" />
          </span>
        ) : null}
      </span>
      {bare ? null : (
        <span className={cx('flex px-0.5 text-12 leading-4 text-heading', x.pick ? 'flex-col' : 'items-center justify-between gap-1.5')}>
          <span className="truncate font-medium">{x.label}</span>
          {x.pick ? <span className="font-semibold" style={{ color: x.pick === 'reject' ? TONES.red.ink : TONES.green.ink }}>{x.pick === 'reject' ? 'Not uploaded' : x.pick === 'send' ? 'Uploaded' : 'Allowed'}</span> : src ? <Icon name="search-plus" size="11px" className="shrink-0 text-ds-secondary" /> : null}
        </span>
      )}
    </button>
  );
}

/* 13 Dec 2026 (user: "the chat UI super good, no unnecessary texts — closed, resolved, everything"): the AI's long
   note as one short line */
function shortAi(s) {
  const x = String(s || '');
  let m = /it is the same (file|picture|prescription)(?: \(the same ([^)]*)\))? as the prescription(?: for (.+?))? already sent(?: by ([^(]+?))?(?: \((RX-[\w-]+)\))?\./.exec(x);
  if (m) return `Same ${m[1] === 'prescription' ? m[2] || 'prescription' : m[1]} as ${m[5] || 'one already sent'}${m[3] ? ` · ${m[3]}` : ''}${m[4] ? ` · sent by ${m[4].trim()}` : ''}`;
  m = /^Sent, and marked a possible duplicate: the same (.+?) as (RX-[\w-]+|a prescription already sent)(?: \(sent by ([^)]+)\))?\./.exec(x);
  if (m) return `Same ${m[1]} as ${m[2]}${m[3] ? ` · sent by ${m[3]}` : ''}`;
  return x;
}
/* THE ANSWER, first and once: one tinted card with where it is, why, and what it is about. One photo stands at its side; two or more
   (a duplicate) under it, beside each other, to compare */
export const photosOf = (t) => {
  const all = t.claim?.photos?.length ? t.claim.photos : t.photo ? [{ photo: t.photo }, ...(t.dup_photo && t.dup_photo !== t.photo ? [{ photo: t.dup_photo, sent: 1 }] : [])] : [];
  const own = all.filter((x) => !x.sent && !x.ref);
  return [...own, ...all.filter((x) => x.sent || x.ref)]
    .filter((x) => x.photo || x.url)
    .map((x, i) => ({ ...x, photo: x.photo || x.url, label: x.sent ? (x.of?.sent_on || x.at ? `Sent ${when(x.of?.sent_on || x.at)}` : 'Sent before') : x.ref ? (own.length > 1 ? 'The original' : 'The other copy') : i ? `Copy ${i + 1}` : 'This photo' }));
};
/* what was written. A row of the list has only how many (the ERP's `messages` is a number there); they come with the issue itself */
export const msgsOf = (t) => (Array.isArray(t?.messages) ? t.messages : []);
/* what it is about, in a few words */
const typeOf = (t) => (issueType(t) === 'other' ? t.flag || (t.claim?.flags || [])[0] || (t.kind === 'Other' ? '' : t.kind) || '' : TYPES[issueType(t)].label);
/* what is left for the rep to do once it is answered (a new photo: the button says it) */
const nextOf = (t) => {
  if (t.role !== 'rep' || !isDone(t)) return '';
  const r = doneReason(t);
  return r.head === 'Allowed' ? 'You can send it now' : r.no && (t.claim_type || t.claim?.type) === 'notfound' ? 'Send it anyway, or take a new photo' : '';
};
/* under the doctor's name: what it is about, while it is open. (How it was answered, and why, stands in the chat) */
export const sayOf = (t) => {
  if (isDone(t)) return '';
  const of = photosOf(t).find((x) => x.of?.other && x.of.survey_title)?.of;
  return [typeOf(t), of ? `Already sent in ${of.survey_title}` : ''].filter(Boolean).join('. ');
};

/* ---------------------------------------------------------------- THE CHAT
   17 Dec 2026 (user: "the chat is not looking good, it's complicated, it goes from down to up, general things are not like that; make the
   chat easy and understandable, like send, reply"). A chat as everyone knows it: yours on the right, theirs on the left under their name,
   one below the other as they were written, the newest just over the box. In the middle stands only what nobody wrote: the day, and how
   it ended. One tick: sent, two blue ones: seen; under your last message words say so. Nothing leaves its place (the question that waits
   for you too), nothing is said twice. Survey Center's own page draws it the same way (src/studio/issues.js) */
export const CHAT_BG = '#edf1f7';
const WHO = { rep: ['', '#1d4ed8'], center: ['Survey Center', '#0e7490'], manager: ['Manager', '#6d28d9'], ai: ['', '#b54708'] };
const firstOf = (v) => String(v || '').trim().split(' ')[0];
const minuteOf = (v) => String(v || '').slice(0, 16);
const clockOf = (v) => {
  const d = erpDate(v);
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
};
const dayWord = (v) => {
  const d = erpDate(v);
  if (!d || Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const ago = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};
/* who asked the rep something they have not answered yet */
const askerOf = (t) => (t.status === 'Waiting on employee' ? firstOf(msgsOf(t).filter((m) => m.kind !== 'event' && m.role !== 'rep').at(-1)?.name || t.last_by) : '');

/* the messages as they stand in the chat. A side is who speaks for whom, not who is signed in: someone of Survey Center who reports a
   photo of their own is the rep there and Survey Center here */
function chatOf(t) {
  const all = msgsOf(t);
  const first = all.findIndex((m) => m.kind !== 'event');
  const ownReport = Boolean(t.employee_name) && t.raised_by_name === t.employee_name;
  const out = [];
  let end = null;
  all.forEach((m, i) => {
    const text = String(m.text || '');
    if (m.kind === 'event') {
      if (m.outcome || /^(Resolved|Closed)/.test(text)) {
        if (!end) out.push((end = { k: `e${m.id}`, type: 'end', at: m.at, by: firstOf(m.name), o: m.outcome || {} })); /* (resolved, then closed: once) */
      } else if (text === 'Reopened') {
        end = null;
        out.push({ k: `e${m.id}`, type: 'note', at: m.at, text: `${firstOf(m.name) || 'Survey Center'} opened it again` });
      } else if (!/^(In progress$|Waiting on employee$|Sent for )/.test(text)) out.push({ k: `e${m.id}`, type: 'note', at: m.at, text: [firstOf(m.name), text].filter(Boolean).join(': ') });
      return;
    }
    end = null;
    const ai = m.kind === 'ai' || m.role === 'ai';
    const role = ai ? 'ai' : i === first && m.role === 'center' && ownReport ? 'rep' : m.role;
    const own = t.me_user ? m.by === t.me_user : m.role === t.role;
    /* a manager reads it as their rep does (18 Dec 2026, user: "the message style as in the surveys, not one sided"): the rep and the
       managers over them on the right, Survey Center on the left */
    const mine = t.role === 'rep' ? own && role !== 'center' && role !== 'ai' : t.role === 'center' ? role === 'center' : role === 'rep' || role === 'manager';
    out.push({
      k: `m${m.id ?? i}`,
      type: 'msg',
      at: m.at,
      mine,
      role,
      by: m.by,
      name: ai ? 'AI check' : m.name || (role === 'center' ? 'Survey Center' : 'Rep'),
      text: ai ? shortAi(text) : text,
      pics: [...(Array.isArray(m.files) ? m.files : []), ...(m.photo ? [m.photo] : [])],
      first: i === first,
      /* how many of them the other side has read (an older ERP: when they last looked, to the minute) */
      seen: mine && (t.role === 'center' ? (t.rep_seen?.n || 0) > i : t.role === 'rep' && t.read_to != null ? t.read_to > i : Boolean(t.seen_at) && minuteOf(m.at) <= minuteOf(t.seen_at)),
    });
  });
  if (isDone(t) && !end) out.push({ k: 'end', type: 'end', at: t.done_at, by: '', o: t.outcome || {} });
  const last = out.filter((x) => x.type === 'end').at(-1);
  if (last && isDone(t)) last.now = true;
  /* whose words: a colleague's on your side; on the other side everyone's, but not the rep's when they are alone there: the manager
     reading it has their name on top */
  const said = out.filter((x) => x.type === 'msg');
  const many = new Set(said.filter((x) => !x.mine).map((x) => `${x.role}|${x.by}`)).size > 1;
  said.forEach((x) => (x.named = x.mine ? Boolean(t.me_user) && x.by !== t.me_user : many || x.role !== 'rep' || t.role === 'rep'));
  return out;
}
/* ✓ sent · ✓✓ seen */
const Ticks = ({ seen }) => (
  <svg width={seen ? 16 : 11} height="9" viewBox={seen ? '0 0 16 9' : '0 0 11 9'} fill="none" stroke={seen ? '#2563eb' : 'currentColor'} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={seen ? 'Seen' : 'Sent'} className="shrink-0">
    <path d="M1 4.9 3.9 7.8 10 1.2" />
    {seen ? <path d="M7.3 7.1 8.3 7.8 15 1.2" /> : null}
  </svg>
);
const Pill = ({ children }) => <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium leading-[14px] text-ds-secondary shadow-[0_1px_1px_rgba(16,24,40,0.06)]">{children}</span>;

/* one message. The time stands in its corner, as in every chat: the end of the text leaves it room */
function Said({ api, t, x, photos, onZoom }) {
  const { mine, text, pics, wait } = x;
  const [who, ink] = WHO[x.role] || WHO.center;
  const stamp = (
    <span className={cx('flex items-center gap-1 whitespace-nowrap text-[11px] leading-[14px] tabular-nums text-ds-secondary', text ? 'absolute bottom-1.5 right-2.5' : 'mt-1 justify-end')}>
      {wait ? 'Sending…' : clockOf(x.at)}
      {mine && !wait ? <Ticks seen={x.seen} /> : null}
    </span>
  );
  return (
    <div data-said={mine ? 'me' : 'them'} className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}>
      <div className={cx('relative max-w-[86%] px-2.5 py-1.5 text-heading shadow-[0_1px_1px_rgba(16,24,40,0.08)]', mine ? 'bg-[#dbe7ff]' : 'bg-white', x.head ? (mine ? 'rounded-2xl rounded-tr-[5px]' : 'rounded-2xl rounded-tl-[5px]') : 'rounded-2xl')}>
        {x.head && x.named ? (
          <p className="m-0 mb-0.5 text-12 font-bold leading-4" style={{ color: ink }}>
            {x.name}
            {who && who !== x.name ? <span className="font-medium text-ds-secondary"> · {who}</span> : null}
          </p>
        ) : (
          <span className="sr-only">{mine ? 'You: ' : `${x.name}: `}</span>
        )}
        {photos?.length ? <CasePhotos api={api} t={t} photos={photos} onZoom={onZoom} /> : null}
        {pics?.length ? (
          <span className="my-0.5 flex flex-wrap gap-1.5">
            {pics.map((u) => (
              <Thumb key={u} api={api} ticket={t.name} url={u} onZoom={onZoom} big />
            ))}
          </span>
        ) : null}
        {x.n ? (
          <span className="flex items-center gap-1.5 text-14 leading-[21px]">
            <Icon name="image" size="13px" />
            {x.n === 1 ? 'Photo' : `${x.n} photos`}
          </span>
        ) : null}
        {text ? (
          <p className="m-0 whitespace-pre-wrap text-[15px] leading-[21px] [overflow-wrap:anywhere]">
            {text}
            <span aria-hidden="true" className="inline-block h-px" style={{ width: wait ? 66 : mine ? 60 : 40 }} />
          </p>
        ) : null}
        {stamp}
      </div>
      {x.foot ? <span className="mr-1 mt-1 text-[11px] leading-[14px] text-ds-secondary">{x.foot}</span> : null}
    </div>
  );
}
/* what it is about, in the message that reported it, as a photo is sent with its words: one, or two beside each other to compare */
function CasePhotos({ api, t, photos, onZoom }) {
  const other = photos.find((x) => x.of?.other && x.of.survey_title)?.of;
  return (
    <div className={cx('mb-1.5 mt-0.5', photos.length > 1 ? 'w-[min(330px,68vw)]' : 'w-[min(200px,52vw)]')}>
      <div className={cx('grid gap-1.5', photos.length > 2 ? 'grid-cols-3' : photos.length > 1 && 'grid-cols-2')}>
        {photos.map((x, i) => (
          <CasePhoto key={x.job || x.record || i} api={api} ticket={t.name} x={x} bare={photos.length < 2} onZoom={onZoom} />
        ))}
      </div>
      {other ? <p className="m-0 mt-1 px-0.5 text-12 leading-4 text-ds-secondary">Already sent in {other.survey_title}</p> : null}
    </div>
  );
}
/* how it ended: the word of the list, why, and to the rep what they can do now */
function Ended({ t, x }) {
  const look = x.now ? lookOf(t) : { word: x.o.no && !x.o.sent && !x.o.ok ? 'Not uploaded' : x.o.sent ? 'Uploaded' : 'Closed', tone: x.o.no && !x.o.sent && !x.o.ok ? TONES.red : TONES.green, icon: x.o.no && !x.o.sent && !x.o.ok ? 'times' : 'check' };
  const why = [x.now ? reasonOf(t) : x.o.label, x.now ? nextOf(t) : ''].filter(Boolean).join('. ');
  return (
    <div data-ended="" className="flex items-center gap-2.5 self-center rounded-2xl px-3 py-2 shadow-[0_1px_1px_rgba(16,24,40,0.08)]" style={{ background: look.tone.bg }}>
      <Mark look={look} solid small />
      <span className="flex min-w-0 flex-col">
        <b className="text-14 font-bold leading-[18px]" style={{ color: look.tone.ink }}>{look.word}</b>
        {why ? <span className="text-13 leading-[18px] text-heading [overflow-wrap:anywhere]">{why}</span> : null}
        <span className="text-[11px] leading-[15px] text-ds-secondary">{[x.by, clockOf(x.at)].filter(Boolean).join(', ')}</span>
      </span>
    </div>
  );
}
/* Always the whole chat (17 Dec 2026, user, of "3 earlier messages": "I don't need it to show something like this").
   photos: in the first message (null: they stand elsewhere, on the swipe card) · pending: one on its way · got: the messages are here (a
   row of the list knows only how many there are) */
const ROOM = ['w-3/5', 'w-1/2', 'w-2/3', 'w-2/5', 'w-3/5', 'w-1/2', 'w-2/3', 'w-2/5'];
export function Chat({ api, t, got = true, photos = null, pending = null, onZoom }) {
  const all = chatOf(t);
  const list = pending ? [...all, { k: 'now', type: 'msg', mine: true, wait: true, at: null, ...pending }] : all;
  /* said in words only under the last one, when it is yours */
  const last = list.at(-1);
  if (last?.mine && !last.wait) {
    const [at, by] = t.role === 'center' ? [t.rep_seen?.at, firstOf(t.employee_name)] : [t.seen_at, firstOf(t.seen_by) || 'Survey Center'];
    last.foot = last.seen ? `Seen by ${by}${at ? `, ${dayWord(at) === dayWord(last.at) ? clockOf(at) : `${dayWord(at)} ${clockOf(at)}`}` : ''}` : 'Sent, not seen yet';
  }
  if (!got && !all.some((x) => x.type === 'msg'))
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        {ROOM.slice(0, Math.max(1, Number(t.messages) || 1)).map((w, i) => (
          <span key={i} className={cx('h-9 animate-pulse rounded-2xl bg-white/80', w, (i % 2 === 0) === (t.role === 'rep') && 'self-end')} />
        ))}
      </div>
    );
  let day = '';
  let was = '';
  return (
    <div role="log" aria-label="Messages" className="flex flex-col">
      {list.map((x, i) => {
        const d = x.at ? dayWord(x.at) : '';
        const fresh = Boolean(d) && d !== day; /* a new day */
        if (d) day = d;
        /* one after the other from the same person: one name, close together */
        const who = x.type !== 'msg' ? '' : x.mine ? `me|${x.wait ? t.me_user : x.by}` : `${x.role}|${x.by}`;
        const head = fresh || !who || who !== was;
        was = who;
        return (
          <div key={x.k} className={cx('flex flex-col', i && (head ? 'mt-3' : 'mt-1'))}>
            {fresh ? (
              <span className="mb-2 self-center">
                <Pill>{d}</Pill>
              </span>
            ) : null}
            {x.type === 'msg' ? (
              <Said api={api} t={t} x={{ ...x, head }} photos={x.first ? photos : null} onZoom={onZoom} />
            ) : x.type === 'end' ? (
              <Ended t={t} x={x} />
            ) : (
              <span className="self-center text-center">
                <Pill>
                  {x.text} · {clockOf(x.at)}
                </Pill>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
/* a photo as large as it can be */
export function BigPhoto({ src, onClose, className }) {
  return (
    <button type="button" autoFocus onClick={onClose} aria-label="Close the photo" className={cx('grid cursor-zoom-out place-items-center border-0 bg-black/85 p-4', className)}>
      <img src={src} alt="" className="max-h-full max-w-full rounded-xl" />
      <span aria-hidden="true" className="absolute right-4 top-4 grid size-10 place-items-center rounded-full bg-white/95 text-[#0b1220]">
        <Icon name="times" size="14px" />
      </span>
    </button>
  );
}
/* over everything; Escape shuts only this */
function Zoom({ src, onClose }) {
  useEffect(() => {
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return createPortal(<BigPhoto src={src} onClose={onClose} className="fixed inset-0 z-[2000]" />, document.body);
}

/* WHAT THIS PERSON CAN DO: write (the box, a photo, and Send: a round blue button that is always there), take a new photo (closed, not
   uploaded), resolve it (a manager: a small button over the box; of a duplicate, is it one or not), reopen. slim: on the swipe card's bar
   (the quick words and Resolve from the first tap in the box) · onWrite: the box is tapped */
export const canDo = (t, can, onPhoto) => Boolean(can.reply || can.resolve || can.reopen || (onPhoto && t.role === 'rep' && isDone(t) && outcomeNo(t) && t.photo));
export function Actions({ api, t, can, busy, err, act, onPhoto = null, slim = false, onWrite }) {
  const [choose, setChoose] = useState(false);
  const [text, setText] = useState('');
  const [writing, setWriting] = useState(false);
  const box = useGrow(text);
  const att = useAttach(api);
  const rep = t.role === 'rep';
  const asker = rep ? askerOf(t) : '';
  const write = () => {
    setWriting(true);
    onWrite?.();
  };
  const finish = async (resolution) => (await act({ action: 'status', status: 'Resolved', resolution })) && setChoose(false);
  const retake = !can.reply && canDo(t, {}, onPhoto);
  const empty = !text.trim() && !att.urls.length;
  const send = async () => {
    const v = text.trim();
    if (empty || att.busy || busy) return;
    setText(''); /* out of the box at once, as in every chat; back in it if it did not go through */
    if (await act({ action: 'reply', text: v, files: JSON.stringify(att.urls) })) att.clear();
    else setText((now) => [v, now].filter(Boolean).join('\n'));
  };
  return (
    <div className="flex flex-col gap-2">
      {can.resolve && (!slim || writing) ? (
        choose ? (
          <div className="flex items-center gap-1.5">
            <button type="button" disabled={busy} onClick={() => finish('Confirmed duplicate')} className="h-9 flex-1 rounded-full bg-surface text-13 font-semibold text-danger-text outline-none ring-1 ring-line transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
              It’s a duplicate
            </button>
            <button type="button" disabled={busy} onClick={() => finish('Not a duplicate')} className="h-9 flex-1 rounded-full bg-surface text-13 font-semibold text-approved-text outline-none ring-1 ring-line transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
              Not a duplicate
            </button>
            <button type="button" onClick={() => setChoose(false)} aria-label="Cancel" className="relative grid size-9 shrink-0 place-items-center rounded-full text-ds-secondary outline-none before:absolute before:-inset-1 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
              <Icon name="times" size="12px" />
            </button>
          </div>
        ) : (
          <button type="button" disabled={busy} onClick={() => (t.kind === 'Duplicate photo' ? setChoose(true) : finish('Resolved'))} className="relative inline-flex h-8 items-center gap-1.5 self-start rounded-full bg-surface px-3 text-13 font-semibold text-approved-text outline-none ring-1 ring-line transition-colors before:absolute before:-inset-y-1.5 before:inset-x-0 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
            <Icon name="check" size="11px" />
            Resolve
          </button>
        )
      ) : null}
      {can.reply ? (
        <>
          {att.list.length ? <AttachTiles att={att} small /> : null}
          {rep && (slim ? writing : asker || writing) ? <TagRow tags={chatTags(t)} text={text} onText={setText} label="Tap to add" /> : null}
          <div className="flex items-end gap-2">
            <div className="flex min-w-0 flex-1 items-end rounded-[23px] bg-surface ring-1 ring-line transition-shadow focus-within:ring-2 focus-within:ring-brand-fill">
              <textarea
                ref={box}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
                onFocus={write}
                onClick={write}
                rows={1}
                aria-label="Write a message"
                placeholder={asker ? `Reply to ${asker}…` : `Message ${rep ? 'Survey Center' : firstOf(t.employee_name) || 'the rep'}…`}
                className="min-h-[44px] min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent py-2.5 pl-4 pr-1 text-16 leading-6 text-heading outline-none placeholder:text-ds-muted"
              />
              <label
                title="Add a photo"
                className={cx('grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ds-secondary transition-colors hover:text-heading focus-within:ring-2 focus-within:ring-brand-fill', att.full && 'pointer-events-none opacity-40')}
              >
                <Icon name="camera" size="var(--fs-18, 18px)" />
                <PhotoInput att={att} label="Add a photo" />
              </label>
            </div>
            <button type="button" onClick={send} disabled={empty || busy || att.busy} aria-label="Send" title="Send" className="grid size-11 shrink-0 touch-manipulation place-items-center rounded-full bg-brand-fill text-on-brand outline-none transition-[opacity,transform] duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-fill focus-visible:ring-offset-2 active:scale-95 disabled:opacity-40 motion-reduce:transition-none">
              <Icon name="send" size="17px" />
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-end gap-2">
          {retake ? (
            <button type="button" onClick={onPhoto} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-fill text-[15px] font-semibold text-on-brand outline-none transition-[opacity,transform] duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-fill focus-visible:ring-offset-2 active:scale-[0.99] motion-reduce:transition-none">
              <Icon name="camera" size="var(--fs-14, 14px)" />
              {t.claim?.type === 'notfound' ? 'Open your photos' : 'Take a new photo'}
            </button>
          ) : null}
          {can.reopen ? (
            <button type="button" disabled={busy} onClick={() => act({ action: 'status', status: 'Open' })} className="h-11 rounded-full bg-sunken px-5 text-14 font-semibold text-heading outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
              Reopen
            </button>
          ) : null}
        </div>
      )}
      {err ? (
        <p role="alert" className="m-0 text-12 text-danger-text">
          {err}
        </p>
      ) : null}
    </div>
  );
}
/* a message on its way stands in the chat at once (pending), until the ERP has it */
export function useAct(api, name, keep) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pending, setPending] = useState(null);
  const act = async (body) => {
    setBusy(true);
    setErr('');
    if (body.action === 'reply') setPending({ text: body.text, n: JSON.parse(body.files || '[]').length });
    try {
      keep(await api.ticketDo({ ticket: name, ...body }));
      return true;
    } catch (e) {
      setErr(e?.message || 'That did not go through. Try again.');
      return false;
    } finally {
      setPending(null);
      setBusy(false);
    }
  };
  return { act, busy, err, setErr, pending };
}
export const scrollerOf = (el) => {
  let a = el?.parentElement;
  while (a && !/auto|scroll/.test(window.getComputedStyle(a).overflowY)) a = a.parentElement;
  return a || null;
};

/* on a phone nothing is drawn for scrolling; a short window on a computer has a thin bar, not the thick one */
export const QUIET = '[scrollbar-color:var(--color-line-strong)_transparent] ![scrollbar-width:thin] max-md:![scrollbar-width:none] max-md:[&::-webkit-scrollbar]:!hidden';
/* THE ISSUE AS A CHAT, in the sheet: the doctor and where it stands on top, the messages under it, the box at the foot. It opens at its
   newest message. seed: what the list already knows, shown at once */
/* one issue on its own, as the chat screen the surveys open (the team view; 18 Dec 2026, user: "the message style as it is in the surveys,
   and the chat screen too"). name: the issue (null: shut) */
export function IssueSheet({ api, name, seed = null, onClose, onPhoto = null }) {
  const [last, setLast] = useState(name);
  if (name && name !== last) setLast(name); /* (what was open stays while the sheet goes) */
  return (
    <Sheet.Root open={Boolean(name)} onOpenChange={(o) => (o ? null : onClose())} desktop="dialog">
      <Sheet.Popup surface="app">{last ? <TicketChat key={last} api={api} name={last} seed={seed} onPhoto={onPhoto} /> : null}</Sheet.Popup>
    </Sheet.Root>
  );
}
export function TicketChat({ api, name, seed = null, onBack, onPhoto = null }) {
  const [got, setT] = useState(null);
  const t = got || seed;
  const [zoom, setZoom] = useState(null);
  const endRef = useRef(null);
  const { act, busy, err, setErr, pending } = useAct(api, name, setT);
  const load = useCallback(async () => {
    try {
      setT(await (api.ticketGet ? api.ticketGet(name) : api.tickets({ action: 'get', ticket: name })));
      setErr('');
    } catch (e) {
      setErr(e?.message || 'Could not open this issue.');
    }
  }, [api, name, setErr]);
  useEffect(() => {
    load();
    const id = setInterval(load, 6000);
    return () => clearInterval(id);
  }, [load]);
  const going = Boolean(pending);
  const count = msgsOf(got).length + (going ? 1 : 0);
  useEffect(() => {
    const sc = count ? scrollerOf(endRef.current) : null;
    if (sc) sc.scrollTop = sc.scrollHeight;
  }, [count, going]);

  const can = got?.can || {};
  const rep = t?.role === 'rep';
  const look = t ? lookOf(t) : null;
  const shut = useCallback(() => setZoom(null), []);
  return (
    <>
      <div className="ds-sheet__head !flex !items-center !gap-1 !px-3 !pb-2.5 !pt-2">
        {onBack ? (
          <button type="button" onClick={onBack} aria-label="Back" className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-full text-heading outline-none transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
            <Icon name="chevron-left" size="15px" />
          </button>
        ) : null}
        <div className={cx('flex min-w-0 flex-1 flex-col', !onBack && 'pl-1')}>
          <Sheet.Title className="!text-[17px] !font-bold !leading-6 [overflow-wrap:anywhere]" style={{ fontFamily: 'inherit' }}>
            {t ? t.doctor_name || t.subject : 'Issue'}
          </Sheet.Title>
          {t ? (
            <span className="flex min-w-0 items-center gap-1.5 text-13 leading-[18px]">
              <i aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: look.tone.fill }} />
              <b className="shrink-0 font-semibold" style={{ color: look.tone.ink }}>{look.word}</b>
              <span className="min-w-0 truncate text-ds-secondary">{rep ? (isDone(t) ? '' : typeOf(t)) : t.employee_name}</span>
            </span>
          ) : null}
        </div>
        <Sheet.Close className="relative !m-1 !size-8 bg-sunken !text-[12px] before:absolute before:-inset-1.5" />
      </div>
      <Sheet.Body className={cx('min-h-[220px] !px-3 !py-3', QUIET)} style={{ background: CHAT_BG }}>
        {t ? <Chat api={api} t={t} got={Boolean(got)} photos={photosOf(t)} pending={pending} onZoom={setZoom} /> : err ? <p className="m-0 rounded-xl bg-danger-wash p-3 text-13 text-danger-text">{err}</p> : <Chat api={api} t={{}} got={false} />}
        <span ref={endRef} />
      </Sheet.Body>
      {t && (canDo(t, can, onPhoto) || err) ? (
        <Sheet.Footer className="!px-3 !pt-2.5">
          <Actions api={api} t={t} can={can} busy={busy} err={err} act={act} onPhoto={onPhoto ? () => onPhoto(t) : null} />
        </Sheet.Footer>
      ) : null}
      {zoom ? <Zoom src={zoom} onClose={shut} /> : null}
    </>
  );
}
