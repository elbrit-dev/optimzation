'use client';

/* 11 Dec 2026 · SURVEYS ON HOME, and a BE's own analytics (ARTIFACT FIRST: the user checks the flow there).
 *
 *   SurveyUpdates   the home card: every live survey's progress in the survey screen's own words — the counts, the due
 *                   date, one coloured bar and its legend (RX_BAR: sent, waiting, ready, need you…). A manager's tap
 *                   opens the team view (/survey/team); a BE's opens their analytics (/survey/mine).
 *   MySurveysPage   /survey/mine — a BE's surveys, one card each: what was sent, found or not, what is still on the
 *                   phone, the units, the days they sent, their doctors; Open survey › and Report on each.
 *   ProgressBlock   the counts + bar + legend both use (and the same look as the survey's own top card).
 *
 * The BE's numbers are the survey's own: the photos on this phone (rxLoad) and the answers sent (survey_my_list),
 * counted by rxCounts as the survey screen counts them. A manager's come from survey_team, as the team view's. */

import { useEffect, useMemo, useState } from 'react';
import Router from 'next/router';
import { Avatar, Card, Icon, ProgressRing, StatusPill, cx } from '@/design-system';
import { RX_BAR, rxCounts, rxLoad, rxSent } from '../data/rx';
import { surveysFromMyList } from '../data/shape';
import { Bubble, MyIssues, issueBubble, mineOnly, teamSide, useTickets } from './Tickets';

const parse = (v) => {
  if (v && typeof v === 'object') return v;
  try {
    return JSON.parse(v || 'null');
  } catch {
    return null;
  }
};
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const isoDay = (s) => String(s || '').slice(0, 10);
const daysTo = (iso) => (iso ? Math.round((new Date(`${String(iso).slice(0, 10)}T00:00:00`) - new Date(new Date().toDateString())) / 864e5) : null);
const dueLabel = (iso) => (iso ? `Due ${new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : '');
const live = (s) => daysTo(s.due_date) == null || daysTo(s.due_date) >= 0;
const plural = (n, one, many) => `${n === 1 ? one : many || `${one}s`}`;

/* the legend's extra parts (other surveys, and a manager's team) beside the survey screen's own RX_BAR */
const MORE_BAR = [
  ['formsDone', 'bg-approved-text', 'done'],
  ['found', 'bg-approved-text', 'sent'],
  ['notfound', 'bg-[#d48806]', 'not found'],
  ['unsent', 'bg-[#bfbfbf]', 'not sent'],
];

/* ---------------------------------------------------------------- the numbers */

/* a BE: each live survey, counted as its own screen counts it */
export function repSurveys(list) {
  const user = list?.me?.user;
  return surveysFromMyList(list)
    .filter((s) => s.kind !== 'announcement' && live(s))
    .map((s) => {
      const rx = parse(s.rx);
      if (rx) {
        const c = rxCounts(rxLoad(user, s.campaign), s.rows);
        let found = 0;
        let nf = 0;
        let units = 0;
        const byDay = {};
        const docs = {};
        for (const x of rxSent(s.rows)) {
          if (!x.file) continue;
          if (x.file?.rx?.found === 0 || x.file?.rx?.found === false) nf += 1;
          else found += 1;
          units += Number(x.file?.rx?.qty) || 0;
          const d = isoDay(x.file?.rx?.at || x.row?.submitted_on);
          if (d) byDay[d] = (byDay[d] || 0) + 1;
          const dn = x.row?.subject?.label;
          if (dn) docs[dn] = (docs[dn] || 0) + 1;
        }
        return { s, kind: 'rx', rx, label: rx.label || rx.product, min: Number(rx.min) || 0, c, found, nf, unsent: c.ready + c.need + c.reading, units, byDay, docs };
      }
      const rows = (s.rows || []).filter((r) => r.response);
      const done = rows.filter((r) => r.state === 'done' || r.submitted_on);
      const todo = rows.filter((r) => !(r.state === 'done' || r.submitted_on));
      return { s, kind: 'form', done: done.length, all: rows.length, next: todo.slice(0, 3).map((r) => r.subject?.label || r.title || 'Form') };
    });
}

/* the progress of all of them, in the survey screen's words */
export function progressOf(items) {
  const parts = {};
  let photos = 0;
  let doctors = 0;
  let formsDone = 0;
  let formsAll = 0;
  /* 15 Dec 2026 (user: "we need 70") · with a target, how far it is = sent against what is needed (7 reps x 10) */
  let goal = 0;
  let counted = 0;
  let open = 0;
  for (const it of items) {
    const need = it.kind === 'rx-team' ? it.goal : it.kind === 'rx' ? it.min : 0;
    if (need) {
      goal += need;
      counted += it.kind === 'rx-team' ? it.counted : Math.min(need, it.found + it.nf);
    } else if (it.kind !== 'form') open += 1; /* (a form survey has no target of its own: it doesn't hide theirs) */
    if (it.kind === 'rx' && it.c) {
      photos += it.c.photos;
      doctors += it.c.doctors;
      for (const [k] of RX_BAR) parts[k] = (parts[k] || 0) + (it.c[k] || 0);
    } else if (it.kind === 'rx-team') {
      photos += it.found + it.nf + it.unsent;
      doctors += it.doctors;
      parts.found = (parts.found || 0) + it.found;
      parts.notfound = (parts.notfound || 0) + it.nf;
      parts.unsent = (parts.unsent || 0) + it.unsent;
    } else {
      formsDone += it.done;
      formsAll += it.all;
    }
  }
  parts.formsDone = formsDone;
  const bar = [...RX_BAR, ...MORE_BAR].filter(([k]) => parts[k]).map(([k, bg, word]) => ({ k, bg, word, n: parts[k] }));
  const total = Math.max(1, bar.reduce((a, b) => a + b.n, 0) + Math.max(0, formsAll - formsDone));
  return { photos, doctors, formsDone, formsAll, hasRx: items.some((x) => x.kind !== 'form'), hasForms: items.some((x) => x.kind === 'form'), bar, total, goal: open ? 0 : goal, counted };
}

/* ---------------------------------------------------------------- the look (the survey screen's top card) */

export function ProgressBlock({ p, due, empty = 'Nothing sent yet' }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-13 font-medium leading-5 text-ds-secondary">
          {p.hasRx ? (
            <>
              <b className="text-16 font-semibold text-heading tabular-nums">{fmt(p.photos)}</b> {plural(p.photos, 'prescription')}
              <span className="px-1.5 text-ds-muted">·</span>
              <b className="text-16 font-semibold text-heading tabular-nums">{fmt(p.doctors)}</b> {plural(p.doctors, 'doctor')}
            </>
          ) : null}
          {p.hasRx && p.hasForms ? <span className="px-1.5 text-ds-muted">·</span> : null}
          {p.hasForms ? (
            <>
              <b className="text-16 font-semibold text-heading tabular-nums">{fmt(p.formsDone)}</b> of {fmt(p.formsAll)} {plural(p.formsAll, 'form')}
            </>
          ) : null}
        </span>
        {due ? <span className="shrink-0 rounded-full border border-warning-border bg-warning-wash px-2.5 py-0.5 text-12 font-semibold text-warning-text">{dueLabel(due)}</span> : null}
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-sunken" role="img" aria-label={p.bar.map((b) => `${b.n} ${b.word}`).join(', ') || empty}>
        {p.bar.map((b) => (
          <span key={b.k} className={cx('h-full', b.bg)} style={{ width: `${(b.n / p.total) * 100}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-12 leading-4 text-ds-secondary">
        {p.bar.length ? (
          p.bar.map((b) => (
            <span key={b.k} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <i aria-hidden="true" className={cx('block size-2 rounded-full', b.bg)} />
              <b className="font-semibold tabular-nums text-heading">{fmt(b.n)}</b> {b.word}
            </span>
          ))
        ) : (
          <span className="text-ds-muted">{empty}</span>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- the home card */

export function SurveyUpdates({ api, className, variant = 'card', pad = '16px', desk = false }) {
  const [state, setState] = useState(null); /* { team, items, due } */
  /* 13 Dec 2026: your issues' bubble (red: needs you · green: resolved, not read) on the card */
  const tk = useTickets(api, { every: 30000 }).data;
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const t = await api.team({ action: 'surveys' }).catch(() => null);
        if (t?.me?.team && (t.surveys || []).length) {
          const list = (t.surveys || []).filter((s) => s.status !== 'Closed' && live(s));
          const details = await Promise.all(list.map((s) => api.team({ action: 'team', campaign: s.campaign }).catch(() => null)));
          const items = list.map((s, i) => teamItem(s, details[i]));
          if (on) setState({ team: true, own: list.every(ownTeam), reps: repIds(details), items, due: soonest(list) });
          return;
        }
        const r = await api.getMyList();
        const items = repSurveys(r);
        /* 15 Dec 2026 · no team, nothing to fill, but they run a survey (it is theirs in Survey Center): that survey's card */
        const runs = items.length ? [] : (t?.surveys || []).filter((s) => s.status !== 'Closed' && live(s));
        if (runs.length) {
          const details = await Promise.all(runs.map((s) => api.team({ action: 'team', campaign: s.campaign }).catch(() => null)));
          if (on) setState({ team: true, own: false, reps: repIds(details), items: runs.map((s, i) => teamItem(s, details[i])), due: soonest(runs) });
          return;
        }
        if (on) setState({ team: false, items, due: soonest(items.map((x) => x.s)) });
      } catch {
        if (on) setState({ team: false, items: [], due: null });
      }
    })();
    return () => {
      on = false;
    };
  }, [api]);
  if (!state || !state.items.length) return null;
  const p = progressOf(state.items);
  const bubble = (() => {
    /* only the surveys on this card: a closed survey's issue would be a number with nowhere to go */
    const liveIds = new Set(state.items.map((x) => x.s?.campaign).filter(Boolean));
    const its = (tk?.items || []).filter((t) => liveIds.has(t.campaign));
    return state.team ? issueBubble(teamSide(its, state.reps), { team: true, own: state.own }) : issueBubble(mineOnly(its));
  })();
  const go = () => Router.push(state.team ? '/survey/team' : '/survey/mine');
  /* 14 Dec 2026 (user: "a widget, beside Settle"): the home page's widget row -- the same eyebrow and card as Settle
     (12px caps over a white card, 520px wide on a big screen), the numbers in one line and a thin bar */
  if (variant === 'widget') {
    /* 14 Dec 2026 (user: "a widget like Settle, aligned"): Settle's own shape -- 12px caps over a 60px white card, a small
       label then one bold value, and how far it is as a light fill (sent / approved / waiting for a manager, of all) */
    const sentN = p.bar.filter((b) => ['approved', 'done', 'waiting', 'formsDone', 'found', 'notfound'].includes(b.k)).reduce((a, b) => a + b.n, 0);
    const pct = Math.min(100, Math.round((p.goal ? p.counted / p.goal : sentN / p.total) * 100));
    const needN = (p.bar.find((b) => b.k === 'need') || {}).n || 0;
    /* 16 Dec 2026 (user: "the widget is still different for the BEs"): sent of the target for a BE too, as their managers see it */
    const main = p.goal ? `${fmt(p.counted)} of ${fmt(p.goal)} prescriptions` : p.hasRx ? `${fmt(p.photos)} ${plural(p.photos, 'prescription')}` : `${fmt(p.formsDone)} of ${fmt(p.formsAll)} ${plural(p.formsAll, 'form')}`;
    const sub = [p.hasRx ? `${fmt(p.doctors)} ${plural(p.doctors, 'doctor')}` : '', p.hasRx && p.hasForms ? `${fmt(p.formsDone)} of ${fmt(p.formsAll)} ${plural(p.formsAll, 'form')}` : '', needN ? `${fmt(needN)} need${needN === 1 ? 's' : ''} you` : ''].filter(Boolean).join(' · ');
    return (
      <section aria-label="Surveys" className={cx('flex min-w-0 flex-col gap-2', className)} style={{ padding: `14px ${pad} 0` }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: '#5b6576' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563eb' }} />
          Surveys · {state.items.length} live
        </span>
        <button
          type="button"
          onClick={go}
          aria-label={`Surveys${state.team && state.own ? ', your team' : ''}: ${main}${sub ? `, ${sub}` : ''}, ${pct}% sent${state.due ? `. ${dueLabel(state.due)}` : ''}${bubble ? `. ${bubble.label}` : ''}. Open`}
          className="relative flex min-h-[60px] w-full items-center gap-2.5 text-left outline-none transition-[box-shadow] duration-200 hover:shadow-[0_0_0_1px_#cfd4dc] focus-visible:ring-2 focus-visible:ring-brand-fill"
          style={{ borderRadius: 14, boxShadow: '0 0 0 1px #e4e7ec', padding: '0 10px 0 14px', background: `linear-gradient(90deg, rgba(37,99,235,.08) ${pct}%, #fff ${pct}%)` }}
        >
          <Bubble b={bubble} className="absolute -right-1.5 -top-1.5" />
          <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5" style={{ fontSize: 12.5, fontWeight: 600, color: '#5b6576' }}>
              <Icon name="chart-bar" size="15px" className="shrink-0 text-brand-text" />
              <span className="min-w-0 truncate">{!state.team ? 'Your progress' : state.own ? 'Your team' : 'Progress'}</span>
            </span>
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="shrink-0 whitespace-nowrap tabular-nums" style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: '#0b1220' }}>{main}</span>
              {sub ? <span className="min-w-0 truncate" style={{ fontSize: 12, color: needN ? '#b54708' : '#8a93a3' }}>{sub}</span> : null}
            </span>
          </span>
          {state.due ? <span className="shrink-0 rounded-full border border-warning-border bg-warning-wash px-2 py-px text-11 font-semibold text-warning-text">{dueLabel(state.due)}</span> : null}
          <Icon name="chevron-right" size="var(--fs-12, 12px)" className="shrink-0 text-ds-muted" />
        </button>
      </section>
    );
  }
  return (
    <section aria-label="Surveys" className={cx('flex w-full min-w-0 self-stretch px-4 pb-3', className)}>
      <button
        type="button"
        onClick={go}
        className="relative flex w-full flex-col gap-2.5 rounded-2xl border border-line bg-surface px-3.5 py-3 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-transform active:scale-[0.99]"
      >
        <Bubble b={bubble} className="absolute -right-1.5 -top-1.5" />
        <span className="flex items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text">
            <Icon name="chart-bar" size="var(--fs-12, 12px)" />
          </span>
          <span className="min-w-0 flex-1 truncate text-14 font-semibold text-heading">
            Surveys{state.team && state.own ? ' · your team' : ''}
            <span className="font-normal text-ds-muted"> · {state.items.length} live</span>
          </span>
          {state.due ? <span className="shrink-0 rounded-full border border-warning-border bg-warning-wash px-2 py-px text-11 font-semibold text-warning-text">{dueLabel(state.due)}</span> : null}
          <Icon name="chevron-right" size="var(--fs-12, 12px)" className="shrink-0 text-ds-muted" />
        </span>
        <ProgressBlock p={p} />
      </button>
    </section>
  );
}

function soonest(list) {
  const d = list.map((s) => s.due_date).filter(Boolean).sort()[0];
  return d || null;
}

/* 15 Dec 2026 (user: "why is it Your team for me?") · "Your team" only when every rep on it is under the person; someone who
   runs the survey without them reads "Progress" */
const ownTeam = (s) => s.mine == null || Number(s.mine) >= Number(s.reps || 0);
const repIds = (details) => new Set(details.flatMap((d) => (d?.people || []).filter((p) => p.rep).map((p) => p.id)));

/* a manager: one survey of the team, from survey_team (the team view's own numbers) */
function teamItem(s, detail) {
  const rows = detail?.rows || {};
  const reps = (detail?.people || []).filter((p) => p.rep);
  if (s.rx) {
    let found = 0;
    let nf = 0;
    const docs = new Set();
    for (const p of reps)
      for (const r of rows[p.id] || []) {
        if (r[0]) docs.add(r[0]);
        for (const ph of Array.isArray(r[5]) ? r[5] : []) {
          if (Number(ph[0]) === 0) nf += 1;
          else found += 1;
        }
      }
    let unsent = 0;
    for (const w of Object.values(detail?.waiting || {})) unsent += Number(w?.photos) || 0;
    return { s, kind: 'rx-team', found, nf, unsent, doctors: docs.size, goal: Number(s.goal) || 0, counted: Number(s.counted) || 0 };
  }
  let done = 0;
  let all = 0;
  for (const p of reps) {
    const list = rows[p.id] || [];
    done += list.filter((r) => r[3] === 'Submitted').length;
    all += list.length;
  }
  return { s, kind: 'form', done, all, next: [] };
}

/* ---------------------------------------------------------------- /survey/mine — a BE's own dashboard
   (11 Dec 2026, user: "similar to the current UI") — the team view's own pieces for one person: the survey tabs with
   their rings, "Your dashboard", the number tiles, the doctors as rows, Open survey and the issue line as rows. */

const tierOf = (d) => String(d || '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 3) || 'BE';
const STATE = { todo: ['Not started', 'danger'], part: ['Part-way', 'warning'], done: ['Done', 'success'] };
function figures(it) {
  if (it.kind === 'rx') {
    const sent = it.found + it.nf;
    const total = Math.max(it.min || 0, sent + it.unsent, 1);
    const st = !sent ? 'todo' : it.min && sent >= it.min ? 'done' : 'part';
    return { sent, total, p: Math.round((Math.min(sent, total) / total) * 100), st };
  }
  const total = Math.max(it.all, 1);
  const st = !it.done ? 'todo' : it.done >= it.all ? 'done' : 'part';
  return { sent: it.done, total, p: Math.round((it.done / total) * 100), st };
}

function Ring({ sent, total, size = 36, children }) {
  return (
    <ProgressRing segments={[{ value: sent, tone: 'success', label: 'In' }, { value: Math.max(0, total - sent), tone: 'danger', label: 'To come' }]} style={{ width: size, height: size }} aria-hidden="true">
      {children}
    </ProgressRing>
  );
}

function Tile({ label, value, sub, tone }) {
  return (
    <span className="flex min-w-0 flex-col px-3 py-2">
      <span className="truncate text-10 font-semibold uppercase tracking-wide text-ds-muted">{label}</span>
      <span className={cx('text-[17px] font-bold leading-6 tabular-nums', tone || 'text-heading')}>{value}</span>
      <span className="truncate text-10 text-ds-muted">{sub}</span>
    </span>
  );
}

export function MySurveysPage({ api, onBack, className }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [sid, setSid] = useState('');
  /* 13 Dec 2026: each survey's issue bubble (red: needs you · green: resolved, not read) */
  const tkAll = useTickets(api, { every: 15000 }).data;
  useEffect(() => {
    let on = true;
    api
      .getMyList()
      .then((r) => on && setList(r))
      .catch((e) => on && setErr(e?.message || 'Could not load your surveys.'));
    return () => {
      on = false;
    };
  }, [api]);
  const items = useMemo(() => (list ? repSurveys(list) : []), [list]);
  const it = items.find((x) => x.s.campaign === sid) || items[0] || null;
  const me = list?.me || {};
  const f = it ? figures(it) : null;
  const left = it ? daysTo(it.s.due_date) : null;
  return (
    <section className={cx('@container/sv flex w-full flex-col', 'h-full min-h-0 overflow-y-auto overscroll-contain', className)}>
      <div className="flex flex-col gap-2.5 px-3 pt-2.5">
        <h1 className="m-0 flex items-center gap-2 text-[20px] font-semibold leading-7 text-heading">
          <button type="button" aria-label="Back" onClick={onBack} className="grid size-10 place-items-center rounded-full outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand-fill">
            <Icon name="chevron-left" size="var(--fs-14)" />
          </button>
          Survey
        </h1>
        {items.length ? (
          <div role="tablist" aria-label="Surveys" className="-mx-3 flex snap-x scroll-px-3 gap-2 overflow-x-auto px-3 pb-1 pt-2 [scrollbar-width:none]">
            {items.map((x) => {
              const g = figures(x);
              const on = x === it;
              const d = daysTo(x.s.due_date);
              return (
                <button
                  key={x.s.campaign}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setSid(x.s.campaign)}
                  className={cx(
                    'relative flex w-[220px] shrink-0 snap-start items-center gap-2.5 rounded-xl border bg-surface px-2.5 py-2 text-left outline-none transition-[border-color,box-shadow,background-color] duration-200 focus-visible:ring-2 focus-visible:ring-brand-fill',
                    on ? 'border-brand-fill bg-brand-tint-weak shadow-[0_6px_18px_-12px_rgba(37,99,235,0.7)]' : 'border-line hover:border-line-strong hover:bg-sunken',
                  )}
                >
                  <Ring sent={g.sent} total={g.total}>
                    <Icon name={x.kind === 'rx' ? 'camera' : 'list'} size="var(--fs-10)" className={on ? 'text-brand-text' : 'text-ds-secondary'} />
                  </Ring>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cx('line-clamp-2 text-13 font-semibold leading-tight', on ? 'text-brand-text' : 'text-heading')}>{x.s.title}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-10 text-ds-muted">
                      <span className={cx('size-1.5 shrink-0 rounded-full', d != null && d <= 3 ? 'bg-warning-text' : 'bg-approved-text')} />
                      <span className="truncate">{d == null ? 'No due date' : d === 0 ? 'Due today' : `${d} days left · ${dueLabel(x.s.due_date).replace('Due ', '')}`}</span>
                    </span>
                  </span>
                  <span className={cx('shrink-0 text-14 font-bold tabular-nums', on ? 'text-brand-text' : 'text-heading')}>{g.p}%</span>
                  <Bubble b={issueBubble(mineOnly(tkAll?.items).filter((t) => t.campaign === x.s.campaign))} className="absolute -right-1.5 -top-1.5" />
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 px-3 pb-24 pt-4">
        {err ? <p className="m-0 rounded-xl bg-danger-wash p-3 text-13 text-danger-text">{err}</p> : null}
        {!list && !err ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <span className="h-14 animate-pulse rounded-2xl bg-sunken" />
            <span className="h-40 animate-pulse rounded-2xl bg-sunken" />
          </div>
        ) : null}
        {list && !items.length ? <p className="m-0 rounded-2xl border border-dashed border-line-strong p-6 text-center text-13 text-ds-secondary">No live surveys right now.</p> : null}
        {/* 12 Dec 2026 (night · user): your issues live HERE only — numbers, then each one Sent → Seen → Resolved */}
        {it ? <MyIssues api={api} campaign={it.s.campaign} title={it.s.title} /> : null}
        {it ? (
          <section className="flex flex-col gap-2.5" aria-label="Your dashboard">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={me.full_name || 'Me'} size="md" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-10 font-semibold uppercase tracking-wide text-brand-text">Your dashboard</span>
                <span className="flex min-w-0 items-center gap-2">
                  <h2 className="m-0 truncate text-[17px] font-semibold leading-6 text-heading">{me.full_name || 'You'}</h2>
                  <span className="shrink-0 rounded-chip bg-surface px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-ds-secondary ring-1 ring-line">{tierOf(me.designation)}</span>
                </span>
                <span className="truncate text-11 text-ds-muted">
                  {it.kind === 'rx' ? `${fmt(it.c.photos)} ${plural(it.c.photos, 'prescription')} · ${fmt(it.c.doctors)} ${plural(it.c.doctors, 'doctor')}` : `${fmt(it.all)} ${plural(it.all, 'form')}`}
                  {left != null ? ` · ${left === 0 ? 'due today' : `${left} days left`}` : ''}
                </span>
              </span>
              <StatusPill status={STATE[f.st][1]}>{STATE[f.st][0]}</StatusPill>
            </div>

            <Card className="flex flex-col !p-0 shadow-[0_10px_28px_-18px_rgba(37,99,235,0.45)] ring-1 ring-brand-fill/25">
              <div className="flex items-center gap-3 border-b border-line-subtle px-3 py-2.5">
                <Ring sent={f.sent} total={f.total} size={44}>
                  <span className="text-11 font-bold tabular-nums text-heading">{f.p}%</span>
                </Ring>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">{it.kind === 'rx' ? 'Sent' : 'Done'}</span>
                  <span className="text-[17px] font-bold leading-6 tabular-nums text-heading">
                    {fmt(f.sent)}
                    {it.kind === 'rx' && !it.min ? '' : <span className="text-13 font-semibold text-ds-muted"> of {fmt(it.kind === 'rx' ? it.min : it.all)}</span>}
                  </span>
                  <span className="truncate text-10 text-ds-muted">{it.kind === 'rx' ? (it.min ? `target ${it.min} · ${Math.max(0, it.min - f.sent)} to go` : 'prescriptions sent') : `${fmt(it.all - it.done)} still to fill`}</span>
                </span>
              </div>
              {it.kind === 'rx' ? (
                <div className="grid grid-cols-2 divide-x divide-y divide-line-subtle">
                  <Tile label="Total" value={fmt(it.units)} sub={it.label} />
                  <Tile label="Found on" value={f.sent ? `${Math.round((it.found / f.sent) * 100)}%` : '—'} sub={`${it.found} of ${f.sent} photos`} tone={f.sent && it.found === f.sent ? 'text-approved-text' : undefined} />
                  <Tile label="Not sent" value={fmt(it.unsent)} sub="on this phone" tone={it.unsent ? 'text-warning-text' : undefined} />
                  <Tile label="Last in" value={Object.keys(it.byDay).sort().pop() ? new Date(`${Object.keys(it.byDay).sort().pop()}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—'} sub={Object.keys(it.byDay).length ? 'latest photo' : 'nothing yet'} />
                </div>
              ) : null}
              {it.kind === 'rx' && Object.keys(it.docs).length ? (
                <ul aria-label="Your doctors" className="m-0 flex list-none flex-col border-t border-line-subtle p-0">
                  {Object.entries(it.docs)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 5)
                    .map(([d, n]) => (
                      <li key={d} className="flex items-center gap-2.5 border-b border-line-subtle px-3 py-2 last:border-b-0">
                        <Avatar name={d.replace(/^Dr\.?\s*/i, '')} size="sm" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-13 font-medium text-heading">{d}</span>
                        <span className="text-13 font-bold tabular-nums text-heading">{n}</span>
                      </li>
                    ))}
                </ul>
              ) : null}
              {it.kind !== 'rx' && it.next.length ? (
                <ul aria-label="Still to fill" className="m-0 flex list-none flex-col p-0">
                  {it.next.map((d) => (
                    <li key={d} className="flex items-center gap-2.5 border-b border-line-subtle px-3 py-2 last:border-b-0">
                      <Avatar name={d.replace(/^Dr\.?\s*/i, '')} size="sm" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-13 font-medium text-heading">{d}</span>
                      <StatusPill status="danger">Not started</StatusPill>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-col border-t border-line-subtle">
                <button type="button" onClick={() => Router.push(`/survey/${encodeURIComponent(it.s.campaign)}`)} className="flex items-center justify-between gap-2 px-3 py-3 text-left text-14 font-semibold text-brand-text hover:bg-sunken">
                  <span className="flex items-center gap-2">
                    <Icon name={it.kind === 'rx' ? 'camera' : 'pencil'} size="var(--fs-14)" />
                    {it.kind === 'rx' ? 'Open the survey · take photos' : 'Open the survey · fill the forms'}
                  </span>
                  <Icon name="chevron-right" size="var(--fs-12, 12px)" />
                </button>
              </div>
            </Card>
          </section>
        ) : null}
      </div>
    </section>
  );
}
