'use client';

/* 11 Dec 2026 · SURVEY HELP — the surveys' help desk in the field app.
 *
 *   MyIssues       the rep's Survey page: one small button (where things stand, a bubble); it opens the sheet
 *   HelpSheet      ONE sheet: your issues (by kind), an issue's chat, or the "Ask Survey Center to check" form opened
 *                  from a flagged photo (Report is on the photo where the problem happens)
 *   TicketChat     the issue: its photo (and the one it repeats), the messages, a reply box with small tags
 *   IssueStats     a manager's team view: the team's issues in this survey; it opens the same sheet
 *   issueBubble    one number: red = needs you, green = resolved and not read yet
 *
 * A duplicate prescription the AI stops is an issue on its own — nobody reports it. Data: api.tickets / api.ticketGet /
 * api.ticketDo / api.ticketFile (survey_tickets on the ERP). */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Sheet, cx } from '@/design-system';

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
const TYPE_ORDER = ['dup', 'ai', 'screen', 'notrx', 'nf', 'read', 'doctor', 'q', 'app', 'other'];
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

/* ---------------------------------------------------------------- the team view: the issues as numbers only
   12 Dec 2026 (user: "in the survey team view remove Report — I need only the stats there, the current status of the
   tickets"). The issues of your team in this survey: with Survey Center, waiting on the rep, stopped by the AI, done.
   Numbers only: nothing to tap, no Report (Report is where a problem happens: a flagged photo, a photo that won't go). */
/* 15 Dec 2026 · the reps' issues, seen from above: their manager's, and head office's (the server calls Survey Center's
   people 'center' — they were left out, so the CEO always read "None in this survey"). people: only these reps */
export const teamSide = (items, people) => (items || []).filter((t) => (t.role === 'manager' || t.role === 'center') && (!people || people.has(t.employee)));
export function IssueStats({ api, campaign, title = '', people = null, own = true, className }) {
  const head = own ? "Your team's issues" : 'Issues';
  const { data, loading, reload } = useTickets(api, { campaign, every: 30000 });
  const [open, setOpen] = useState(false);
  /* 13 Dec 2026 (review): the team's issues only, and they open (the numbers alone led nowhere) */
  const items = teamSide(data?.items, people);
  const n = { center: 0, rep: 0, done: 0, ai: 0 };
  items.forEach((t) => {
    if (isDone(t)) n.done += 1;
    else if (t.status === 'Waiting on employee') n.rep += 1;
    else n.center += 1;
    if (t.source === 'AI fingerprint') n.ai += 1;
  });
  const stats = [
    { n: n.center, label: 'With Survey Center', dot: 'bg-brand-fill' },
    { n: n.rep, label: 'Waiting on the rep', dot: 'bg-[#d97706]' },
    { n: n.done, label: 'Resolved', dot: 'bg-approved-text' },
  ];
  const total = items.length;
  const b = issueBubble(items, { team: true, own });
  return (
    <>
      <button
        type="button"
        onClick={() => total && setOpen(true)}
        disabled={!total}
        aria-label={`${head} in this survey: ${total ? stats.map((x) => `${x.n} ${x.label}`).join(', ') : 'none'}${b ? `. ${b.label}` : ''}`}
        className={cx('relative flex w-full flex-col gap-2 rounded-2xl bg-surface px-3 py-2.5 text-left outline-none ring-1 ring-line transition-colors enabled:hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill', className)}
      >
        <Bubble b={b} className="absolute -right-1.5 -top-1.5" />
        <span className="flex w-full items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-13 font-semibold text-heading">
            <span className="grid size-6 place-items-center rounded-lg bg-brand-tint text-brand-text">
              <Icon name="comments" size="var(--fs-12, 12px)" />
            </span>
            {head}
          </span>
          <span className="flex items-center gap-1 text-11 text-ds-muted">
            {loading && !data ? 'Loading…' : total ? `${total} in this survey` : 'None in this survey'}
            {total ? <Icon name="chevron-right" size="var(--fs-10, 10px)" /> : null}
          </span>
        </span>
        {total ? (
          <>
            <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-sunken" aria-hidden="true">
              {stats.map((x) => (x.n ? <span key={x.label} className={x.dot} style={{ width: `${(x.n / total) * 100}%` }} /> : null))}
            </span>
            <span className="grid w-full grid-cols-3 gap-1" aria-hidden="true">
              {stats.map((x) => (
                <span key={x.label} className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[17px] font-bold leading-6 tabular-nums text-heading">{x.n}</span>
                  <span className="flex min-w-0 items-center gap-1 text-[10px] leading-3 text-ds-muted">
                    <span className={cx('size-1.5 shrink-0 rounded-full', x.dot)} />
                    <span className="min-w-0">{x.label}</span>
                  </span>
                </span>
              ))}
            </span>
            {n.ai ? <span className="text-[10.5px] leading-4 text-ds-muted">{n.ai} of them raised by the AI (a photo it stopped)</span> : null}
          </>
        ) : null}
      </button>
      <HelpSheet
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reload();
        }}
        api={api}
        campaign={campaign}
        campaignTitle={title}
        only="manager"
        people={people}
        own={own}
      />
    </>
  );
}

/* ---------------------------------------------------------------- the rep's dashboard: your issues, all of them
   12 Dec 2026 (night · user: "the issues inside the survey I need in the team view for them — only there, not in the
   survey where they answer. The stats, every update only there: seen, sent, resolved"). Numbers on top (sent · seen ·
   needs you · resolved), then each issue with its steps: Sent → Seen (who, when) → Resolved (what was decided). Tap
   one: its chat. Nothing at all when you've never had an issue. */
const isDone = (t) => ['Closed', 'Resolved'].includes(t.status);
const issueStage = (t) => (isDone(t) ? (t.unread && outcomeNo(t) ? 'you' : 'done') : needsMe(t) ? 'you' : t.seen_at ? 'seen' : 'sent');
/* only your own issues (a manager's list also has the team's; Survey Center's has everyone's) */
const mineOnly = (items) => (items || []).filter((t) => t.role === 'rep');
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
export { mineOnly };
export function Bubble({ b, className }) {
  if (!b) return null;
  return (
    <span
      role="img"
      aria-label={b.label}
      title={b.label}
      className={cx('pointer-events-none grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-none text-white tabular-nums ring-2 ring-surface', b.tone === 'red' ? 'bg-danger-fill' : 'bg-success', className)}
    >
      {b.n > 99 ? '99+' : b.n}
    </span>
  );
}

/* ---------------------------------------------------------------- the list of issues (the sheet)
   13 Dec 2026: chips for what needs you and for each kind of issue the survey has (Duplicate found, AI generated, Tablet
   not found…; only the ones there are), two lines a row, the rest on request; a search once there are many. Needs you
   first, then open, then resolved; the newest first in each. */
const countStages = (items) => {
  const n = { all: items.length, you: 0, open: 0, done: 0 };
  items.forEach((t) => {
    const st = issueStage(t);
    n[st === 'sent' || st === 'seen' ? 'open' : st] += 1;
  });
  return n;
};
const RANK = { you: 0, sent: 1, seen: 1, done: 2 };
function IssueList({ api, items, onOpen, first = 5, more = 5, searchFrom = 9, pad = 'px-3', team = false }) {
  const neg = pad === 'px-4' ? '-mx-4' : '-mx-3';
  const [f, setF] = useState('all');
  const [q, setQ] = useState('');
  const [shownN, setShownN] = useState(first);
  const n = countStages(items);
  const byType = {};
  items.forEach((t) => {
    const k = issueType(t);
    byType[k] = (byType[k] || 0) + 1;
  });
  const chips = [
    { k: 'all', label: 'All', v: items.length },
    ...(n.you ? [{ k: 'you', label: team ? 'New' : 'Needs you', v: n.you, hot: !team }] : []),
    ...TYPE_ORDER.filter((k) => byType[k]).map((k) => ({ k, label: TYPES[k].label, icon: TYPES[k].icon, v: byType[k] })),
  ];
  const kinds = Object.keys(byType).length > 1 || n.you ? 2 : 1; /* one kind and nothing that needs you: no chips */
  const filt = chips.some((x) => x.k === f) ? f : 'all'; /* the last one of a filter was read or resolved: back to All */
  const inF = (t) => filt === 'all' || (filt === 'you' ? issueStage(t) === 'you' : issueType(t) === filt);
  const words = q.trim().toLowerCase();
  const list = [...items]
    .sort((a, b) => RANK[issueStage(a)] - RANK[issueStage(b)] || String(b.last_at || '').localeCompare(String(a.last_at || '')))
    .filter(inF)
    .filter((t) => !words || [t.subject, t.doctor_name, t.kind, t.flag, TYPES[issueType(t)].label, ...(t.tags || []), t.last_text].join(' ').toLowerCase().includes(words));
  const shown = list.slice(0, shownN);
  const left = list.length - shown.length;
  const pick = (k) => {
    setF(k);
    setShownN(first);
  };
  return (
    <div className="flex flex-col">
      {items.length >= searchFrom || kinds > 1 ? (
        <div className={cx('flex flex-col gap-1.5 pb-2', pad)}>
          {items.length >= searchFrom ? (
            <label className="flex h-8 items-center gap-2 rounded-full bg-sunken px-3 text-ds-muted focus-within:ring-2 focus-within:ring-brand-fill">
              <Icon name="search" size="var(--fs-11, 11px)" className="shrink-0" />
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setShownN(first);
                }}
                placeholder="Doctor, date or issue"
                aria-label="Search your issues"
                className="min-w-0 flex-1 bg-transparent text-13 text-heading outline-none placeholder:text-ds-muted"
              />
            </label>
          ) : null}
          {kinds > 1 ? (
            <div role="group" aria-label="Show" className={cx('flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', neg, pad)}>
              {chips.map((x) => {
                const on = filt === x.k;
                const hot = x.hot;
                return (
                  <button
                    key={x.k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(x.k)}
                    className={cx(
                      'inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-12 font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-fill',
                      on ? (hot ? 'bg-danger-fill text-white' : 'bg-heading text-surface') : 'bg-sunken text-ds-secondary hover:text-heading',
                    )}
                  >
                    {x.icon ? <Icon name={x.icon} size="var(--fs-11, 11px)" className={on ? '' : 'text-ds-muted'} /> : null}
                    {x.label}
                    <span className={cx('tabular-nums', on ? 'opacity-80' : hot ? 'text-danger-text' : 'text-ds-muted')}>{x.v}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      {shown.length ? (
        <ul aria-label="Your issues" className="m-0 flex list-none flex-col divide-y divide-line border-t border-line p-0">
          {shown.map((t) => (
            <li key={t.name}>
              <IssueLine api={api} t={t} pad={pad} onOpen={() => onOpen(t)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={cx('m-0 border-t border-line py-4 text-center text-12 text-ds-muted', pad)}>{words ? `Nothing for “${q.trim()}”` : 'Nothing here'}</p>
      )}
      {left > 0 ? (
        <button type="button" onClick={() => setShownN((v) => v + more)} className="flex h-9 items-center justify-center gap-1 border-t border-line text-12 font-semibold text-brand-text hover:bg-sunken">
          Show {Math.min(more, left)} more
          <span className="font-normal text-ds-muted">· {left} left</span>
        </button>
      ) : shownN > first && list.length > first ? (
        <button type="button" onClick={() => setShownN(first)} className="flex h-9 items-center justify-center gap-1 border-t border-line text-12 font-semibold text-ds-secondary hover:bg-sunken">
          Show fewer
          <Icon name="chevron-up" size="var(--fs-10, 10px)" />
        </button>
      ) : null}
    </div>
  );
}

/* where an issue stands: Sent → Seen (who) → Resolved, each with its time */
/* a decision that let nothing through (only "not allowed" / a duplicate): shown in red */
const outcomeNo = (t) => {
  const oc = t?.outcome || {};
  return Boolean((oc.no || oc.reject) && !(oc.sent || oc.ok || oc.accept));
};
/* 13 Dec 2026 (user: "resolved should be green, with the reason — uploaded…; if not: not uploaded, upload again —
   everything should be there"): what the decision means for you, in a few words */
const upWords = (s) => String(s || '').replace(/\s*·\s*not sent$/, ' · not uploaded').replace(/\s*·\s*sent$/, ' · uploaded');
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
function stepsOf(t) {
  const done = ['Closed', 'Resolved'].includes(t.status);
  const no = done && outcomeNo(t);
  return [
    { k: 'sent', label: 'Sent', at: t.created, on: true },
    { k: 'seen', label: 'Seen', by: t.seen_by, at: t.seen_at, on: Boolean(t.seen_at) || done },
    { k: 'done', label: done ? doneReason(t).head : 'Resolved', at: t.done_at, on: done, no },
  ];
}
/* where it stands, as one quiet line under the last message (12 Dec 2026, night · user: "just in the chat's lower part") */
function StepLine({ t }) {
  const s = stepsOf(t);
  return (
    <p aria-label="Where it is" className="m-0 mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 self-center rounded-full bg-sunken px-3 py-1 text-[10.5px] leading-4 text-ds-muted">
      {s.map((x, i) => (
        <span key={x.k} className="inline-flex items-center gap-1.5">
          {i ? <span aria-hidden="true" className="opacity-60">·</span> : null}
          <span className={cx('inline-flex items-center gap-1 whitespace-nowrap', x.on ? (x.no ? 'font-semibold text-danger-text' : x.k === 'done' ? 'font-semibold text-approved-text' : 'font-semibold text-heading') : '')}>
            <Icon name={x.on ? (x.no ? 'times' : x.k === 'seen' ? 'eye' : 'check') : 'clock'} size="9px" className={x.on && !x.no && x.k !== 'done' ? 'text-brand-text' : ''} />
            {x.label}
            {x.on && x.by ? ` by ${x.by}` : ''}
            {x.on && x.at ? <span className="font-normal tabular-nums"> {when(x.at)}</span> : null}
          </span>
        </span>
      ))}
    </p>
  );
}

/* one issue in a list: the photo · what it is about · when; then one coloured word for where it is and a few words */
function IssueLine({ api, t, onOpen, pad = 'px-3' }) {
  const st = issueStage(t);
  const ty = issueType(t);
  const src = usePhoto(api, t.name, t.photo);
  const r = isDone(t) ? doneReason(t) : null;
  const ai = t.source === 'AI fingerprint';
  /* a manager reads the team's issues: whose turn it is, never "Reply needed" (that's the rep's) */
  const team = t.role && t.role !== 'rep';
  const rep1 = String(t.employee_name || 'the rep').split(' ')[0];
  const look = r
      ? { label: r.head === 'Uploaded for you' ? 'Uploaded' : r.head, icon: r.icon, cls: r.no ? (st === 'you' ? 'bg-danger-fill text-white' : 'bg-danger-wash text-danger-text') : 'bg-success-wash text-approved-text' }
      : team && t.status === 'Waiting on employee'
        ? { label: `Waiting for ${rep1}`, icon: 'clock', cls: 'bg-warning-wash text-warning' }
        : team && st === 'you'
          ? { label: 'New', icon: 'comment', cls: 'bg-brand-tint text-brand-text' }
          : st === 'you'
        ? { label: t.status === 'Waiting on employee' ? 'Reply needed' : 'New reply', icon: 'exclamation-circle', cls: 'bg-danger-fill text-white' }
        : st === 'seen'
          ? { label: 'Seen', icon: 'eye', cls: 'bg-brand-tint text-brand-text' }
          : ai
            ? { label: 'From the AI', icon: 'microchip-ai', cls: 'bg-sunken text-ds-secondary' }
            : { label: 'Sent', icon: 'check', cls: 'bg-sunken text-ds-secondary' };
  const dated = (t.tags || []).find((x) => /^Dated /.test(x)) || '';
  const say = r
    ? [r.why, st === 'you' ? r.next : ''].filter(Boolean).join(' · ')
    : st === 'you'
      ? `${t.last_by ? `${t.last_by.split(' ')[0]}: ` : ''}${t.last_text || (t.status === 'Waiting on employee' ? 'a question for you' : 'a reply')}`
      : st === 'seen'
        ? `${t.seen_by ? `by ${t.seen_by.split(' ')[0]} · ` : ''}being checked`
        : ai
          ? 'Survey Center sees it'
          : 'not seen yet';
  const rest = [team && !look.label.includes(rep1) ? rep1 : '', say, st === 'you' ? '' : dated].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${TYPES[ty].label}: ${t.subject}. ${look.label}${rest ? `, ${rest}` : ''}. Open the chat`}
      className={cx('flex w-full items-center gap-2.5 py-2 text-left outline-none transition-colors hover:bg-sunken focus-visible:bg-sunken active:bg-sunken', pad)}
    >
      <span className="relative block size-9 shrink-0">
        <span className="block size-full overflow-hidden rounded-lg bg-sunken ring-1 ring-line">
          {src ? <img src={src} alt="" className="size-full object-cover" /> : <Icon name={TYPES[ty].icon} size="var(--fs-14, 14px)" className="absolute inset-0 m-auto text-ds-secondary" />}
        </span>
        {src ? (
          <span title={TYPES[ty].label} className="absolute -bottom-1 -right-1 grid size-[18px] place-items-center rounded-full bg-surface text-heading shadow-sm ring-1 ring-line">
            <Icon name={TYPES[ty].icon} size="9px" />
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cx('min-w-0 flex-1 truncate text-13 leading-[18px] text-heading', t.unread || st === 'you' ? 'font-bold' : 'font-semibold')}>{t.subject}</span>
          {t.unread ? <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-brand-fill px-1 text-[10px] font-bold text-on-brand tabular-nums">{t.unread}</span> : null}
          <span className="shrink-0 text-[10.5px] tabular-nums text-ds-muted">{when(t.last_at)}</span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4">
          <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px font-semibold', look.cls)}>
            <Icon name={look.icon} size="9px" />
            {look.label}
          </span>
          <span className={cx('min-w-0 truncate', st === 'you' ? 'font-medium text-danger-text' : r?.no ? 'text-danger-text' : 'text-ds-secondary')}>{rest}</span>
        </span>
      </span>
      <Icon name="chevron-right" size="var(--fs-10, 10px)" className="shrink-0 text-ds-muted" />
    </button>
  );
}

/* ---------------------------------------------------------------- the sheet */

export function HelpSheet({ open, onOpenChange, api, campaign = '', campaignTitle = '', start = null, preset = null, onReported = null, only = '', people = null, own = true }) {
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
  const items = only === 'manager' ? teamSide(data?.items, people) : only ? (data?.items || []).filter((t) => t.role === only) : data?.items || [];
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
          <TicketChat api={api} name={view} onBack={toList} />
        ) : (
          <>
            <Sheet.Header>
              <div className="flex min-w-0 flex-col">
                <Sheet.Title>{only === 'manager' ? (own ? "Your team's issues" : 'Issues') : 'Your issues'}</Sheet.Title>
                <p className="m-0 truncate text-12 text-ds-muted">
                  {campaignTitle || 'Your surveys'}
                  {items.length
                    ? (() => {
                        const c = countStages(items);
                        return ` · ${[c.you ? (only === 'manager' ? `${c.you} new` : `${c.you} need${c.you === 1 ? 's' : ''} you`) : '', c.open ? `${c.open} open` : '', c.done ? `${c.done} resolved` : ''].filter(Boolean).join(' · ')}`;
                      })()
                    : ''}
                </p>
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
                <div className="-mx-4 -mt-1">
                  <IssueList api={api} items={items} onOpen={(t) => setView(t.name)} first={8} more={8} pad="px-4" team={only === 'manager'} />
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
  const src = usePhoto(api, '', it.photo);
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
  const far = usePhoto(api, '', local ? '' : src);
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
function usePhoto(api, ticket, url) {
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
  const src = usePhoto(api, ticket, url);
  return (
    <button type="button" onClick={() => src && onZoom(src)} aria-label={`${label || 'Photo'}: open the photo`} className="flex shrink-0 flex-col items-center gap-1">
      <span className={cx('relative block overflow-hidden bg-sunken ring-1 ring-line', big ? 'size-24 rounded-xl' : 'h-16 w-[52px] rounded-lg')}>
        <PhotoFill src={src} />
      </span>
      {label ? <span className="text-[10px] text-ds-muted">{label}</span> : null}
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
/* a photo issue, on top of its chat: the photo (and the one it repeats), what the AI found, and — once decided — one
   green or red line saying what happened to it */
const isCase = (t) => Boolean(t?.photo && (t.claim?.type || t.kind === 'Duplicate photo' || t.source === 'AI fingerprint'));
function CaseCard({ api, t, onZoom }) {
  const rep = t.role === 'rep';
  const first = String(t.employee_name || 'them').split(' ')[0];
  const cl = t.claim?.type ? t.claim : null;
  const ph = cl?.photos?.length ? cl.photos : [{ photo: t.photo }, ...(t.dup_photo ? [{ photo: t.dup_photo, sent: 1 }] : [])];
  const me = ph.find((x) => !x.sent && !x.ref) || ph[0];
  const ref = ph.find((x) => x !== me && (x.ref || x.sent)) || null;
  const ai = (t.messages || []).find((m) => m.kind === 'ai' || m.role === 'ai');
  /* 16 Dec 2026 · what it repeats, also when it is in another survey */
  const of = ref?.of;
  const why = ai ? shortAi(ai.text) : of && cl?.type === 'duplicate' ? [`Already sent${of.other && of.survey_title ? ` in ${of.survey_title}` : ''}`, of.doctor, when(of.sent_on) || ''].filter(Boolean).join(' · ') : '';
  const done = ['Closed', 'Resolved'].includes(t.status);
  const r = done ? doneReason(t) : null;
  const flag = t.flag || (cl?.flags || [])[0] || t.kind;
  const head = r ? r.head.replace(/for you$/, rep ? 'for you' : `for ${first}`) : '';
  return (
    <div className={cx('flex flex-col gap-2.5 rounded-2xl bg-surface p-3 ring-1', !done ? 'ring-line' : r.no ? 'ring-danger-fill/40' : 'ring-approved-text/40')}>
      <div className="flex items-start gap-3">
        <Thumb api={api} ticket={t.name} url={me.photo} label="This photo" onZoom={onZoom} />
        {ref && ref.photo ? <Thumb api={api} ticket={t.name} url={ref.photo} label={ref.sent ? 'Sent before' : 'The other copy'} onZoom={onZoom} /> : null}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
          <span className="flex items-center gap-1 text-11 font-bold text-warning" title={flag}>
            <Icon name={TYPES[issueType(t)].icon} size="var(--fs-11, 11px)" />
            {issueType(t) === 'other' ? flag : TYPES[issueType(t)].label}
          </span>
          {why ? (
            <span className="text-13 leading-[18px] text-body">
              {why.split(/(RX-[\w-]+)/).map((p, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{p}</span> : p))}
            </span>
          ) : null}
        </span>
      </div>
      {r ? (
        <div className={cx('flex items-start gap-2 rounded-xl px-3 py-2', r.no ? 'bg-danger-wash text-danger-text' : 'bg-success-wash text-approved-text')}>
          <Icon name={r.icon} size="var(--fs-14, 14px)" className="mt-[3px] shrink-0" />
          <span className="flex min-w-0 flex-col">
            <b className="text-13 font-semibold leading-5">{[r.why, head.charAt(0).toLowerCase() + head.slice(1)].filter(Boolean).join(' · ')}</b>
            {rep ? <span className="text-12 leading-4">{r.no ? (cl?.type === 'notfound' ? 'Send it anyway (marked not found), retake it, or remove it.' : 'It’s off your phone. Take a new photo.') : /^Uploaded/.test(r.head) ? 'It’s in your sent prescriptions.' : ''}</span> : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}
/* the status, in plain words, for whoever reads it */
function turnOf(t) {
  const rep = t.role === 'rep';
  const first = String(t.employee_name || 'the employee').split(' ')[0];
  switch (t.status) {
    case 'Waiting on employee':
      return rep ? ['Waiting for your reply', 'text-danger-text'] : [`Waiting for ${first}`, 'text-ds-muted'];
    case 'In progress':
      return rep ? ['Survey Center is on it', 'text-brand-text'] : [`${first} replied`, 'text-brand-text'];
    case 'Resolved':
    case 'Closed': {
      const r = doneReason(t);
      return [r.head === 'Resolved' ? (t.resolution && t.resolution !== 'Resolved' ? `Resolved · ${t.resolution}` : 'Resolved') : r.head.replace(/for you$/, rep ? 'for you' : `for ${first}`), r.no ? 'text-danger-text' : 'text-success'];
    }
    default:
      return rep ? ['Sent to Survey Center', 'text-ds-muted'] : ['New', 'text-warning'];
  }
}

/* one line of the chat: a message, the AI fingerprint's note, or a quiet line for a change */
/* 12 Dec 2026 (night · user: "the chat UI better — Sent, rejected, everything, clean"): a change is a small pill, a
   decision a card with its numbers, the AI fingerprint's note a quiet system card; your last message says Sent / Seen */
const PILL = { ok: 'bg-success-wash text-approved-text ring-success-border', no: 'bg-danger-wash text-danger-text ring-danger-border', info: 'bg-brand-tint text-brand-text ring-brand-tint', mute: 'bg-sunken text-ds-secondary ring-line' };
function Pill({ tone, icon, children }) {
  return (
    <span className={cx('inline-flex min-h-6 items-center gap-1 rounded-full px-2.5 py-0.5 text-11 font-semibold leading-4 ring-1', PILL[tone])}>
      <Icon name={icon} size="var(--fs-10, 10px)" className="shrink-0" />
      {children}
    </span>
  );
}
function Line({ api, ticket, m, mine, onZoom, receipt = null, forWho = '' }) {
  if (m.kind === 'event') {
    const who = String(m.name || '').split(' ')[0];
    const tx = String(m.text || '');
    if (/^(In progress|Waiting on employee)$/.test(tx)) return null;
    const oc = m.outcome;
    /* 13 Dec 2026 · Survey Center's answer in words: "Not a duplicate · uploaded for you" (green) or "Duplicate · not
       uploaded" (red), and what that means for you */
    if (oc && oc.label) {
      const no = Boolean(oc.no && !oc.sent && !oc.ok);
      const txt = `${oc.label} · ${no ? 'not uploaded' : oc.sent ? `uploaded${forWho ? ` for ${forWho}` : ''}` : 'allowed'}`;
      return (
        <div className={cx('flex max-w-[92%] flex-col items-center gap-1.5 self-center rounded-xl px-3 py-2 ring-1', no ? 'bg-danger-wash ring-danger-fill/30' : 'bg-success-wash ring-approved-text/30')}>
          <span className="flex items-center gap-1 text-11 text-ds-muted">
            <Icon name={no ? 'times-circle' : 'check-circle'} size="var(--fs-10, 10px)" className={no ? 'text-danger-text' : 'text-approved-text'} />
            {who} decided · {when(m.at)}
          </span>
          <Pill tone={no ? 'no' : 'ok'} icon={no ? 'times' : oc.sent ? 'send' : 'check'}>
            {txt}
          </Pill>
          {forWho === 'you' ? (
            <span className={cx('text-center text-11 leading-4', no ? 'text-danger-text' : 'text-approved-text')}>
              {no ? 'It was not uploaded, and it’s off your phone. Take a new photo.' : oc.sent ? 'Nothing to upload again: it is in your sent prescriptions.' : 'You can send it now.'}
            </span>
          ) : null}
        </div>
      );
    }
    if (oc) {
      const p = [];
      if (oc.sent) p.push(['ok', 'send', `${oc.sent} sent${forWho ? ` for ${forWho}` : ''}`]);
      if (oc.ok) p.push(['ok', 'check', `${oc.ok} allowed`]);
      if (oc.accept) p.push(['ok', 'check', oc.words || 'Accepted']);
      if (oc.no) p.push(['no', 'times', `${oc.no} ${oc.no_word || 'not allowed'}`]);
      if (oc.reject) p.push(['no', 'times', oc.words || 'Not accepted']);
      const no = Boolean((oc.no || oc.reject) && !(oc.sent || oc.ok || oc.accept));
      return (
        <div className="flex max-w-[92%] flex-col items-center gap-1.5 self-center rounded-xl bg-surface px-3 py-2 ring-1 ring-line">
          <span className="flex items-center gap-1 text-11 text-ds-muted">
            <Icon name={no ? 'times-circle' : 'check-circle'} size="var(--fs-10, 10px)" className={no ? 'text-danger-text' : 'text-approved-text'} />
            {who} decided · closed · {when(m.at)}
          </span>
          <span className="flex flex-wrap justify-center gap-1.5">
            {(p.length ? p : [['mute', 'check', 'Checked']]).map((x) => (
              <Pill key={x[2]} tone={x[0]} icon={x[1]}>
                {x[2]}
              </Pill>
            ))}
          </span>
        </div>
      );
    }
    const rest = tx.replace(/^Resolved\s*·?\s*/, '');
    const k = /^Resolved/.test(tx) ? ['ok', 'check', `${who} resolved it${rest ? ` · ${rest}` : ''}`] : tx === 'Closed' ? ['mute', 'lock', `${who} closed it`] : tx === 'Reopened' ? ['info', 'refresh', `${who} reopened it`] : /^Sent for /.test(tx) ? ['ok', 'send', tx] : ['mute', 'clock', `${who}: ${tx}`];
    return (
      <p className="m-0 flex flex-wrap items-center justify-center gap-1.5 self-center px-2">
        <Pill tone={k[0]} icon={k[1]}>
          {k[2]}
        </Pill>
        <span className="text-[10px] tabular-nums text-ds-muted">{when(m.at)}</span>
      </p>
    );
  }
  const ai = m.kind === 'ai' || m.role === 'ai';
  if (ai)
    return (
      <div className="flex flex-col gap-1 self-stretch rounded-xl border-l-[3px] border-l-warning bg-sunken px-3 py-2">
        <span className="flex items-center gap-1 text-11 font-bold text-warning">
          <Icon name="shield" size="var(--fs-10, 10px)" />
          AI fingerprint
          <span className="font-normal text-ds-muted"> · {when(m.at)}</span>
        </span>
        {m.text ? <p className="m-0 text-13 leading-5 text-body">{m.text}</p> : null}
      </div>
    );
  const pics = [...(Array.isArray(m.files) ? m.files : []), ...(m.photo ? [m.photo] : [])];
  return (
    <div className={cx('flex max-w-[84%] flex-col gap-0.5', mine ? 'items-end self-end' : 'self-start')}>
      {!mine ? <span className={cx('px-1 text-11', ai ? 'font-semibold text-warning' : 'text-ds-muted')}>{ai ? 'AI fingerprint' : m.name}</span> : null}
      {pics.length ? (
        <span className={cx('flex flex-wrap gap-1.5 py-0.5', mine ? 'justify-end' : '')}>
          {pics.map((u) => (
            <Thumb key={u} api={api} ticket={ticket} url={u} onZoom={onZoom} big />
          ))}
        </span>
      ) : null}
      {m.text ? (
        <span className={cx('whitespace-pre-wrap px-3 py-2 text-14 leading-5', mine ? 'rounded-2xl rounded-br-md bg-brand-fill text-on-brand' : ai ? 'rounded-2xl rounded-tl-md bg-warning-wash text-heading' : 'rounded-2xl rounded-tl-md bg-sunken text-heading')}>{m.text}</span>
      ) : null}
      <span className="flex items-center gap-1 px-1 text-[10px] tabular-nums text-ds-muted">
        {when(m.at)}
        {receipt ? (
          <span title={receipt.text} aria-label={receipt.text} className={cx('inline-flex items-center', receipt.seen ? 'text-brand-text' : '')}>
            <Icon name={receipt.seen ? 'eye' : 'check'} size="10px" />
          </span>
        ) : null}
      </span>
    </div>
  );
}

export function TicketChat({ api, name, onBack }) {
  const [t, setT] = useState(null);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState(false); /* a duplicate: is it one or not */
  const [zoom, setZoom] = useState(null);
  const endRef = useRef(null);
  const box = useGrow(text);
  const att = useAttach(api);
  const load = useCallback(async () => {
    try {
      setT(await (api.ticketGet ? api.ticketGet(name) : api.tickets({ action: 'get', ticket: name })));
      setErr('');
    } catch (e) {
      setErr(e?.message || 'Could not open this issue.');
    }
  }, [api, name]);
  useEffect(() => {
    load();
    const id = setInterval(load, 6000);
    return () => clearInterval(id);
  }, [load]);
  const count = t?.messages?.length || 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  const act = async (body) => {
    setBusy(true);
    setErr('');
    try {
      setT(await api.ticketDo({ ticket: name, ...body }));
      setChoose(false);
      return true;
    } catch (e) {
      setErr(e?.message || 'That did not go through. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const v = text.trim();
    if ((!v && !att.urls.length) || att.busy || busy) return;
    if (await act({ action: 'reply', text: v, files: JSON.stringify(att.urls) })) {
      setText('');
      att.clear();
    }
  };
  const resolve = () => (t?.kind === 'Duplicate photo' ? setChoose(true) : act({ action: 'status', status: 'Resolved', resolution: 'Resolved' }));
  const can = t?.can || {};
  const rep = t?.role === 'rep';
  const [turn, tone0] = t ? turnOf(t) : ['', ''];
  const tone = t && ['Closed', 'Resolved'].includes(t.status) && outcomeNo(t) ? 'text-danger-text' : tone0;
  const dup = t?.kind === 'Duplicate photo' && t?.dup_photo && t.dup_photo !== t.photo;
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
            <Sheet.Title>{t ? t.subject : 'Issue'}</Sheet.Title>
            <span className={cx('truncate text-12 font-medium', tone)}>
              {turn}
              {t && !rep && t.employee_name ? <span className="font-normal text-ds-muted"> · {t.employee_name}</span> : null}
            </span>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1">
          {can.resolve && !choose ? (
            <button type="button" disabled={busy} onClick={resolve} className="h-9 rounded-full bg-success-wash px-3.5 text-12 font-semibold text-success outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
              Resolve
            </button>
          ) : null}
          <Sheet.Close />
        </span>
      </Sheet.Header>
      <Sheet.Body>
        {!t ? (
          err ? (
            <p className="m-0 rounded-xl bg-danger-wash p-3 text-13 text-danger-text">{err}</p>
          ) : (
            <div className="flex flex-col gap-3" aria-busy="true">
              <span className="h-12 w-3/4 animate-pulse rounded-2xl bg-sunken" />
              <span className="ml-auto h-10 w-1/2 animate-pulse rounded-2xl bg-sunken" />
            </div>
          )
        ) : (
          <div role="log" aria-label="Messages" className="flex flex-col gap-2.5 pb-1">
            {isCase(t) ? (
              <CaseCard api={api} t={t} onZoom={setZoom} />
            ) : t.claim?.photos?.length > 1 ? (
              <div className="flex flex-col gap-1.5 pb-1">
                <div className="flex flex-wrap gap-2.5">
                  {t.claim.photos.map((x, i) => (
                    <span key={x.job || x.record || i} className="flex flex-col items-center gap-1">
                      <Thumb api={api} ticket={t.name} url={x.photo} label={x.sent ? 'Sent before' : x.ref ? 'The original' : i === 0 ? 'This photo' : `Copy ${i + 1}`} onZoom={setZoom} />
                      {x.pick ? (
                        <span className={cx('rounded-full px-1.5 text-[10px] font-semibold leading-4', x.pick === 'reject' ? 'bg-danger-wash text-danger-text' : 'bg-success-wash text-success')}>
                          {x.pick === 'reject' ? 'Not uploaded' : x.pick === 'send' ? 'Uploaded for you' : 'Allowed'}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
                <span className="text-12 leading-4 text-ds-secondary">{[t.doctor_name, t.campaign_title].filter(Boolean).join(' · ')}</span>
              </div>
            ) : t.photo ? (
              <div className="flex items-start gap-3 pb-1">
                <Thumb api={api} ticket={t.name} url={t.photo} label={dup ? 'This one' : 'Photo'} onZoom={setZoom} />
                {dup || (t.claim && t.dup_photo && t.dup_photo !== t.photo) ? <Thumb api={api} ticket={t.name} url={t.dup_photo} label={t.claim?.of_job ? 'The other photo' : 'Sent before'} onZoom={setZoom} /> : null}
              </div>
            ) : null}
            {(() => {
              /* 12 Dec 2026 (night · user: "seen, sent"): under your last message, Sent — or Seen by whom, when */
              const ms = t.messages || [];
              const mine = (m) => Boolean(t.me_user) && m.by === t.me_user;
              let lastMine = -1;
              ms.forEach((m, i) => {
                if (mine(m) && m.kind !== 'event') lastMine = i;
              });
              const seen = t.role === 'rep' ? (t.seen_at ? { seen: 1, text: `Seen${t.seen_by ? ` by ${t.seen_by}` : ''} ${when(t.seen_at)}` } : { text: 'Sent' }) : null;
              const forWho = t.role === 'rep' ? 'you' : String(t.employee_name || '').split(' ')[0];
              /* 13 Dec 2026 · "Sent for …" is said by the decision card under it: not twice */
              const card = isCase(t);
              const skip = (m) => (card && (m.kind === 'ai' || m.role === 'ai')) || (m.kind === 'event' && /^Sent for /.test(String(m.text || ''))) || (card && m.kind === 'event' && (m.outcome || /^Resolved/.test(String(m.text || ''))));
              return ms.map((m, i) => (skip(m) ? null : <Line key={m.id} api={api} ticket={t.name} m={m} mine={mine(m)} onZoom={setZoom} receipt={i === lastMine ? seen : null} forWho={forWho} />));
            })()}
            <StepLine t={t} />
            <span ref={endRef} />
          </div>
        )}
      </Sheet.Body>
      {t ? (
        <Sheet.Footer>
          <div className="flex flex-col gap-2">
            {choose ? (
              <div className="flex items-center gap-2">
                <button type="button" disabled={busy} onClick={() => act({ action: 'status', status: 'Resolved', resolution: 'Confirmed duplicate' })} className="h-10 flex-1 rounded-xl bg-success-wash text-13 font-semibold text-success">
                  It’s a duplicate
                </button>
                <button type="button" disabled={busy} onClick={() => act({ action: 'status', status: 'Resolved', resolution: 'Not a duplicate' })} className="h-10 flex-1 rounded-xl bg-sunken text-13 font-semibold text-heading">
                  Not a duplicate
                </button>
                <button type="button" onClick={() => setChoose(false)} aria-label="Cancel" className="grid size-10 place-items-center rounded-xl text-ds-muted">
                  <Icon name="times" />
                </button>
              </div>
            ) : can.reply ? (
              <>
                {att.list.length ? <AttachTiles att={att} small /> : null}
                {rep ? <TagRow tags={chatTags(t)} text={text} onText={setText} label="Tap to add" /> : null}
                <div className="flex items-end gap-1.5">
                  <label
                    title="Add a photo"
                    className={cx('grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ds-secondary transition-colors hover:bg-sunken hover:text-heading focus-within:ring-2 focus-within:ring-brand-fill', att.full && 'pointer-events-none opacity-40')}
                  >
                    <Icon name="camera" size="var(--fs-18, 18px)" />
                    <PhotoInput att={att} label="Add a photo" />
                  </label>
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
                    rows={1}
                    aria-label="Write a message"
                    placeholder="Message…"
                    className="min-h-[44px] flex-1 resize-none overflow-hidden rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-16 leading-6 text-heading outline-none placeholder:text-ds-muted focus:border-brand-fill"
                  />
                  <button type="button" onClick={send} disabled={(!text.trim() && !att.urls.length) || busy || att.busy} aria-label="Send" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-fill text-on-brand transition-transform active:scale-95 disabled:bg-sunken disabled:text-ds-muted">
                    <Icon name="send" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 text-13 text-ds-muted">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon name="lock" size="var(--fs-12, 12px)" className="shrink-0" />
                  <span className="min-w-0">{t.resolution ? 'Resolved · this chat is closed' : 'This chat is closed'}</span>
                </span>
                {can.reopen ? (
                  <button type="button" disabled={busy} onClick={() => act({ action: 'status', status: 'Open' })} className="h-9 rounded-full bg-sunken px-3.5 text-12 font-semibold text-heading outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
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
        </Sheet.Footer>
      ) : null}
      {zoom ? (
        <button type="button" onClick={() => setZoom(null)} aria-label="Close the photo" className="fixed inset-0 z-[2000] grid place-items-center bg-black/80 p-4">
          <img src={zoom} alt="" className="max-h-full max-w-full rounded-xl" />
        </button>
      ) : null}
    </>
  );
}
