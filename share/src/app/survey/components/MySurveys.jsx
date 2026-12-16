'use client';

/* 11 Dec 2026 · SURVEYS ON HOME.
 *
 *   SurveyUpdates   the home card: every live survey's progress in the survey screen's own words — the counts, the due
 *                   date, one coloured bar and its legend (RX_BAR: sent, waiting, ready, need you…). A tap opens /survey/team,
 *                   for everyone (16 Dec 2026, user: "I don't need mine, that should lead to team only"): a manager sees
 *                   their people there, a BE their own surveys.
 *   ProgressBlock   the counts + bar + legend (the same look as the survey's own top card).
 *
 * The BE's numbers are the survey's own: the photos on this phone (rxLoad) and the answers sent (survey_my_list),
 * counted by rxCounts as the survey screen counts them. A manager's come from survey_team, as the team view's. */

import { useEffect, useState } from 'react';
import Router from 'next/router';
import { Icon, cx } from '@/design-system';
import { RX_BAR, rxCounts, rxLoad, rxSent } from '../data/rx';
import { surveysFromMyList } from '../data/shape';
import { Bubble, issueBubble, mineOnly, teamSide, useTickets } from './Tickets';

const parse = (v) => {
  if (v && typeof v === 'object') return v;
  try {
    return JSON.parse(v || 'null');
  } catch {
    return null;
  }
};
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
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
        for (const x of rxSent(s.rows)) {
          if (!x.file) continue;
          if (x.file?.rx?.found === 0 || x.file?.rx?.found === false) nf += 1;
          else found += 1;
        }
        return { s, kind: 'rx', rx, label: rx.label || rx.product, min: Number(rx.min) || 0, c, found, nf, unsent: c.ready + c.need + c.reading };
      }
      const rows = (s.rows || []).filter((r) => r.response);
      const done = rows.filter((r) => r.state === 'done' || r.submitted_on);
      return { s, kind: 'form', done: done.length, all: rows.length };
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
    return state.team ? issueBubble(teamSide(its, state.reps), { team: true, own: state.own }) : issueBubble(mineOnly(its, tk?.me));
  })();
  const go = () => Router.push('/survey/team');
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
  return { s, kind: 'form', done, all };
}
