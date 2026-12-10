/* Pure aggregation over the elbrit_sm_review answer (server/elbrit_sm_review.py).
 *
 * Every number on the Review Report comes from a function here. None of them
 * touch React, the network or the clock, so the page and the tests share one
 * code path. If a component is summing something, it belongs here.
 *
 * THE ANSWER (indexes, not names, to stay small):
 *   months            ["2025-04", …, upto] — LY April first, so month i's
 *                     same-month-last-year is i − 12
 *   tree[s]           seats under root; every block's `s` indexes this
 *   sales.pairs[p]    a (department, HQ) target/primary unit and its `owner`
 *                     seat — a pair BEs share is owned by their manager
 *   sales.rows        [p, month, target, primary]
 *   secondary.rows    [month, s, distributor, sold₹, closing₹, soldQty, closingQty]
 *   doctors.rows      [month, s, doctor, amount, qty]
 *   service.rows      [month, s, doctor, service, state, amount, count]
 *
 * A SCOPE is a set of seats plus the target/primary pairs they own — a
 * seat's whole subtree, or every seat and pair of one department (the way
 * the paper review groups RBMs). Every selector takes one.
 *
 * A MONTH WITH NO ROWS IS MISSING, NOT ZERO. Doctor support for Aug-2026 is
 * absent on production; reading it as 0 turns every doctor into "dropped".
 * Each series therefore carries `has[i]`, and the buckets baseline on the
 * months that have data. */

import { monthShort } from './format';

export const THRESHOLDS = {
  overstock: 2,        // closing ≥ 2 × sold
  bucketPct: 0.1,      // a doctor moved if |Δ| ≥ 10 % of baseline …
  bucketMin: 2000,     // … and ≥ ₹2,000
  baselineMonths: 3,   // average of up to 3 earlier months that have data
  lookback: 6,         // … found within the 6 months before
  entryGap: 0.3,       // a seat's month below 30 % of its own average = entry gap
  lowAch: 0.9,         // children under 90 % of target are called out
  chronic: 3,          // overstocked this many months running
};

/* ---- index -------------------------------------------------------------- */

/* `roots`: the top seats of the answer — the caller's own seat, or for a
   token that sees the whole Sales tree (IT) every SM. `me`: the caller's
   seat when it is in the tree. */
export function indexAnswer(a) {
  const months = a?.months ?? [];
  const tree = a?.tree ?? [];
  const roots = tree.map((t, i) => (t.reportsTo == null ? i : -1)).filter((i) => i >= 0);
  const byId = new Map(tree.map((t, i) => [t.id, i]));
  const kids = new Map();
  tree.forEach((t, i) => {
    if (t.reportsTo == null) return;
    const p = byId.get(t.reportsTo);
    if (p == null) return;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(i);
  });
  const pairs = a?.sales?.pairs ?? [];
  const depts = [...new Set([...tree.map((t) => t.dept), ...pairs.map((p) => p.dept)].filter(Boolean))].sort();
  const fyStart = Math.max(0, months.indexOf(`${a?.fy}-04`));
  return {
    raw: a,
    months,
    fyStart,
    open: a?.meta?.open ?? null,
    tree,
    roots,
    me: byId.get(a?.me) ?? null,
    byId,
    kids,
    pairs,
    depts,
    salesRows: a?.sales?.rows ?? [],
    unmapped: a?.sales?.unmapped ?? [],
    secRows: a?.secondary?.rows ?? [],
    distributors: a?.secondary?.distributors ?? [],
    supRows: a?.doctors?.rows ?? [],
    assigned: a?.doctors?.assigned ?? {},
    svcRows: a?.service?.rows ?? [],
    services: a?.service?.services ?? [],
    doctorIds: a?.doctorIds ?? [],
    docIndex: new Map((a?.doctorIds ?? []).map((d, i) => [d, i])),
    doctorInfo: a?.doctorInfo ?? [],
    draftLines: a?.meta?.draftLines ?? {},
  };
}

export function subtreeOf(ix, i) {
  const out = new Set();
  const stack = [i];
  while (stack.length) {
    const n = stack.pop();
    if (out.has(n)) continue;
    out.add(n);
    for (const k of ix.kids.get(n) ?? []) stack.push(k);
  }
  return out;
}

/* sel: { kind: 'seat', id } | { kind: 'dept', id } */
export function scopeOf(ix, sel) {
  if (sel?.kind === 'dept') {
    const seats = new Set();
    ix.tree.forEach((t, i) => { if (t.dept === sel.id) seats.add(i); });
    const pairs = [];
    ix.pairs.forEach((p, i) => { if (p.dept === sel.id) pairs.push(i); });
    return { sel, seats, pairs, node: null, label: deptShort(sel.id) };
  }
  const at = ix.byId.get(sel?.id);
  const i = at ?? ix.roots[0] ?? 0;
  const alone = Boolean(sel?.alone);
  const seats = !ix.tree.length ? new Set() : alone ? new Set([i]) : subtreeOf(ix, i);
  const pairs = [];
  ix.pairs.forEach((p, k) => { if (seats.has(p.owner)) pairs.push(k); });
  const node = ix.tree[i] ?? null;
  const name = node?.vacant ? `Vacant · ${node.id}` : node?.name ?? '';
  return { sel: { kind: 'seat', id: node?.id, alone }, seats, pairs, node, label: alone ? `${name} · own` : name };
}

/* ---- picks: the Visit report's scope model -------------------------------
 * The scope is a list of picks, `{ id, includeSubtree }` (the Visit
 * report's value): a seat with its whole branch, or the seat alone; several
 * are summed as one union.
 *
 * DEFAULT: the caller's own seat and branch. A caller with no seat of their
 * own (IT sees the whole Sales tree) starts on EVERYONE — every top seat
 * with its branch — never on whichever SM happens to come first. */
export function defaultPicks(ix) {
  if (ix.me != null) return [{ id: ix.tree[ix.me].id, includeSubtree: true }];
  return [...ix.roots]
    .sort((a, b) => String(ix.tree[a].name).localeCompare(String(ix.tree[b].name)))
    .map((i) => ({ id: ix.tree[i].id, includeSubtree: true }));
}

/* Picks that name no seat of this answer are dropped; none left (but some
   asked for) → the default. `[]` stays empty: nothing ticked is a choice. */
export function resolvePicks(ix, picks) {
  if (picks == null) return defaultPicks(ix);
  const kept = picks.filter((p) => ix.byId.has(p.id));
  return kept.length || !picks.length ? kept : defaultPicks(ix);
}

export function scopeOfPicks(ix, picks) {
  if (picks.length === 1) return scopeOf(ix, { kind: 'seat', id: picks[0].id, alone: !picks[0].includeSubtree });
  const parts = picks.map((p) => scopeOf(ix, { kind: 'seat', id: p.id, alone: !p.includeSubtree }));
  const seats = new Set(parts.flatMap((s) => [...s.seats]));
  const pairs = [];
  ix.pairs.forEach((p, k) => { if (seats.has(p.owner)) pairs.push(k); });
  const label = !parts.length ? 'No team selected'
    : ix.roots.length > 1 && picks.length === ix.roots.length && picks.every((p) => p.includeSubtree && ix.roots.includes(ix.byId.get(p.id)))
      ? 'All teams'
      : `${parts[0].label} +${parts.length - 1}`;
  return { sel: { kind: 'picks', ids: picks.map((p) => p.id) }, seats, pairs, node: null, label, parts };
}

export function deptShort(d) {
  return String(d ?? '').replace(/\s*-\s*ELPL$/, '');
}

/* Root → … → this seat, for breadcrumbs. */
export function chainOf(ix, id) {
  const out = [];
  let i = ix.byId.get(id);
  let hops = 0;
  while (i != null && hops < 20) {
    out.unshift(ix.tree[i]);
    const p = ix.tree[i].reportsTo;
    i = p == null ? null : ix.byId.get(p);
    hops += 1;
  }
  return out;
}

/* ---- series (one value per month of ix.months) -------------------------- */

const zeros = (n) => Array.from({ length: n }, () => 0);

/* TARGET AND PRIMARY FOR A SHARED (department, HQ), ALLOCATED.
 *
 * The ERP keeps target and primary per department + HQ, not per seat. Where
 * two or more BEs share a pair, its owner is their nearest common manager and
 * any scope holding that manager counts the pair whole. A scope holding only
 * SOME of the pair's BEs (one BE; an ABM whose BEs share an HQ with another
 * ABM's) gets those BEs' SHARE of it:
 *   target   split EQUALLY between the BEs of the pair (the same job there)
 *   primary  by each BE's share of the secondary sold that month (their
 *            lines carry their seat); equally when none entered any —
 *            except seats in a KAM's branch (key accounts enter no
 *            secondary): each of those takes an equal 1/n of the pair, and
 *            the other BEs split the rest by their secondary
 * — so a BE's achievement follows their own sell-out. (Splitting both by
 * the same share made every BE of an HQ show the HQ's achievement.) Shares
 * of a pair add up to the pair, so every manager's and department's total
 * is unchanged.
 *
 * pair → month → seat → weight, worked out once per answer. */
const ALLOC = new WeakMap();
function allocation(ix) {
  if (ALLOC.has(ix)) return ALLOC.get(ix);
  const sold = new Map(); // "seat|month" → secondary ₹
  for (const [m, s2, , sv] of ix.secRows) sold.set(`${s2}|${m}`, (sold.get(`${s2}|${m}`) ?? 0) + sv);
  const underKam = (st) => {
    for (let i = st, hops = 0; i != null && hops < 20; hops += 1) {
      if (ix.tree[i]?.tier === 'KAM') return true;
      const up = ix.tree[i]?.reportsTo;
      i = up == null ? null : ix.byId.get(up);
    }
    return false;
  };
  const out = new Map();
  ix.pairs.forEach((p, k) => {
    if (p.seats.length < 2) return;
    const n = p.seats.length;
    const key = new Set(p.seats.filter(underKam));
    const rest = p.seats.filter((st) => !key.has(st));
    const left = rest.length / n; // what the non-key seats share between them
    const byMonth = new Map();
    for (let m = 0; m < ix.months.length; m += 1) {
      const w = rest.map((st) => Math.max(0, sold.get(`${st}|${m}`) ?? 0));
      const total = w.reduce((a, b) => a + b, 0);
      const share = new Map(rest.map((st, j) => [st, left * (total ? w[j] / total : 1 / rest.length)]));
      for (const st of key) share.set(st, 1 / n);
      byMonth.set(m, share);
    }
    out.set(k, byMonth);
  });
  ALLOC.set(ix, out);
  return out;
}

export function salesSeries(ix, scope) {
  const n = ix.months.length;
  const target = zeros(n);
  const primary = zeros(n);
  const want = new Set(scope.pairs);
  /* Shared pairs this scope holds part of, without their owner. */
  const partial = new Map();
  if (scope.sel?.kind !== 'dept') {
    ix.pairs.forEach((p, k) => {
      if (want.has(k) || p.seats.length < 2) return;
      const mine = p.seats.filter((st) => scope.seats.has(st));
      if (mine.length) partial.set(k, mine);
    });
  }
  const alloc = partial.size ? allocation(ix) : null;
  for (const [p, m, t, v] of ix.salesRows) {
    if (want.has(p)) {
      target[m] += t;
      primary[m] += v;
    } else if (partial.has(p)) {
      const mine = partial.get(p);
      const w = alloc.get(p)?.get(m);
      target[m] += t * (mine.length / ix.pairs[p].seats.length);
      primary[m] += v * mine.reduce((a, st) => a + (w?.get(st) ?? 0), 0);
    }
  }
  return { target, primary, hasPairs: scope.pairs.length > 0 || partial.size > 0, allocated: partial.size > 0 };
}

export function secondarySeries(ix, scope) {
  const n = ix.months.length;
  const sold = zeros(n);
  const closing = zeros(n);
  const has = Array(n).fill(false);
  for (const [m, s, , sv, cv] of ix.secRows) {
    if (!scope.seats.has(s)) continue;
    sold[m] += sv;
    closing[m] += cv;
    has[m] = true;
  }
  return { sold, closing, has };
}

export function supportSeries(ix, scope) {
  const n = ix.months.length;
  const amount = zeros(n);
  const has = Array(n).fill(false);
  for (const [m, s, , a] of ix.supRows) {
    if (!scope.seats.has(s)) continue;
    amount[m] += a;
    has[m] = true;
  }
  return { amount, has };
}

export function serviceSeries(ix, scope) {
  const n = ix.months.length;
  const amount = zeros(n);
  const has = Array(n).fill(false);
  for (const [m, s, , , , a] of ix.svcRows) {
    if (!scope.seats.has(s)) continue;
    amount[m] += a;
    has[m] = true;
  }
  return { amount, has };
}

const sum = (arr, a, b) => {
  let t = 0;
  for (let i = a; i <= b; i += 1) t += arr[i] ?? 0;
  return t;
};
const div = (a, b) => (b ? a / b : null);

/* ---- the scorecard ------------------------------------------------------ */

export function beCount(ix, scope) {
  let all = 0;
  let filled = 0;
  for (const s of scope.seats) {
    if (!['BE', 'KAE'].includes(ix.tree[s]?.tier)) continue; // a KAE counts as a BE
    all += 1;
    if (!ix.tree[s].vacant) filled += 1;
  }
  return { all, filled };
}

export function scorecard(ix, scope, mi) {
  const S = salesSeries(ix, scope);
  const X = secondarySeries(ix, scope);
  const be = beCount(ix, scope);
  const ly = mi - 12;
  const months = mi - ix.fyStart + 1;
  const ytdT = sum(S.target, ix.fyStart, mi);
  const ytdP = sum(S.primary, ix.fyStart, mi);
  const p = S.primary[mi] ?? 0;
  const sec = X.has[mi] ? X.sold[mi] : null;
  const secLy = ly >= 0 && X.has[ly] ? X.sold[ly] : null;
  return {
    hasSales: S.hasPairs,
    allocated: S.allocated,
    target: S.target[mi] ?? 0,
    primary: p,
    ach: div(p, S.target[mi]),
    ytdTarget: ytdT,
    ytdPrimary: ytdP,
    ytdAch: div(ytdP, ytdT),
    primaryLy: ly >= 0 ? S.primary[ly] : null,
    growth: ly >= 0 && S.primary[ly] ? p / S.primary[ly] - 1 : null,
    be: be.all,
    beFilled: be.filled,
    pcpm: div(p, be.all),
    ytdPcpm: div(ytdP, be.all * months),
    secondary: sec,
    secondaryLy: secLy,
    secGrowth: sec != null && secLy ? sec / secLy - 1 : null,
    closing: X.has[mi] ? X.closing[mi] : null,
    priSec: sec ? p / sec : null,
  };
}

/* ---- the page's period: Month, QTD or YTD --------------------------------
 *
 * Every period ends at the selected month. QTD starts at its FY quarter
 * (Apr, Jul, Oct, Jan); YTD at April, and also carries the WHOLE year's
 * target (fyTarget — the months after the answer's last come from
 * sales.ahead) with what is left to go. ('fy' — achievement against the
 * whole year — still computes; the picker no longer offers it.) Growth
 * compares the same months a year before; PCPM is a month's average over
 * the period. */
export const PERIODS = [
  { id: 'month', label: 'Month' },
  { id: 'qtd', label: 'QTD' },
  { id: 'ytd', label: 'YTD' },
];

export function periodSpan(ix, mi, period) {
  if (period === 'qtd') return { a: ix.fyStart + Math.floor((mi - ix.fyStart) / 3) * 3, b: mi };
  if (period === 'ytd' || period === 'fy') return { a: ix.fyStart, b: mi };
  return { a: mi, b: mi };
}

export function periodLabel(ix, mi, period) {
  const { a, b } = periodSpan(ix, mi, period);
  const fy = `FY${String(ix.raw?.fy ?? '').slice(2)}-${String(Number(ix.raw?.fy ?? 0) + 1).slice(2)}`;
  if (period === 'fy') return fy;
  if (a === b) return monthShort(ix.months[b]);
  const span = `${monthShort(ix.months[a]).split(' ')[0]}–${monthShort(ix.months[b])}`;
  return period === 'qtd' ? `Q${Math.floor((b - ix.fyStart) / 3) + 1} · ${span}` : span;
}

/* The target of the FY's months after the answer's last, this scope's
   part: its own pairs whole, a shared pair by its share of the BEs (as
   salesSeries splits target). */
function aheadTarget(ix, scope) {
  const rows = ix.raw?.sales?.ahead ?? [];
  if (!rows.length) return 0;
  const want = new Set(scope.pairs);
  let t = 0;
  for (const [p, v] of rows) {
    if (want.has(p)) t += v;
    else if (scope.sel?.kind !== 'dept') {
      const seats = ix.pairs[p]?.seats ?? [];
      if (seats.length > 1) t += v * (seats.filter((st) => scope.seats.has(st)).length / seats.length);
    }
  }
  return t;
}

export function periodCard(ix, scope, mi, period) {
  const S = salesSeries(ix, scope);
  const X = secondarySeries(ix, scope);
  const be = beCount(ix, scope);
  const { a, b } = periodSpan(ix, mi, period);
  const n = b - a + 1;
  const lastFy = ix.fyStart + 11;
  const fullFy = period === 'fy';
  const target = fullFy
    ? sum(S.target, ix.fyStart, Math.min(lastFy, ix.months.length - 1)) + aheadTarget(ix, scope)
    : sum(S.target, a, b);
  const primary = sum(S.primary, a, b);
  const primaryLy = a - 12 >= 0 ? sum(S.primary, a - 12, b - 12) : null;
  let sec = null;
  let secLy = null;
  for (let i = a; i <= b; i += 1) {
    if (X.has[i]) sec = (sec ?? 0) + X.sold[i];
    if (i - 12 >= 0 && X.has[i - 12]) secLy = (secLy ?? 0) + X.sold[i - 12];
  }
  const ytdT = sum(S.target, ix.fyStart, mi);
  const ytdP = sum(S.primary, ix.fyStart, mi);
  const fyTarget = sum(S.target, ix.fyStart, Math.min(lastFy, ix.months.length - 1)) + aheadTarget(ix, scope);
  const left = lastFy - mi;
  const toGo = Math.max(0, fyTarget - ytdP);
  return {
    period,
    months: n,
    hasSales: S.hasPairs,
    allocated: S.allocated,
    target,
    primary,
    ach: div(primary, target),
    ytdTarget: ytdT,
    ytdPrimary: ytdP,
    ytdAch: div(ytdP, ytdT),
    fyTarget,
    toGo,
    monthsLeft: left,
    perMonthToGo: left > 0 ? toGo / left : null,
    primaryLy,
    growth: primaryLy ? primary / primaryLy - 1 : null,
    be: be.all,
    beFilled: be.filled,
    pcpm: div(primary, be.all * n),
    ytdPcpm: div(ytdP, be.all * (mi - ix.fyStart + 1)),
    /* How it is going: the achievement to judge by. FY against the whole
       year reads low all year, so it is judged on the year to date. */
    pace: fullFy ? div(ytdP, ytdT) : div(primary, target),
    secondary: sec,
    secondaryLy: secLy,
    secGrowth: sec != null && secLy ? sec / secLy - 1 : null,
    priSec: sec ? primary / sec : null,
  };
}

/* A BE whose (department, HQ) another BE shares has no pair of its own: its
   target and primary are counted at the manager who owns the pair. */
/* The shared HQ(s) whose target and primary this scope holds only a share
   of — for the "allocated by secondary share" note. */
export function sharedAt(ix, scope) {
  if (scope.sel?.kind !== 'seat') return null;
  const want = new Set(scope.pairs);
  const p = ix.pairs.find((x, k) => !want.has(k) && x.seats.length > 1 && x.seats.some((st) => scope.seats.has(st)));
  if (!p) return null;
  return { owner: ix.tree[p.owner], hq: p.hq, with: p.seats.length };
}

/* The SALES sheet: one scorecard per FY month. */
export function salesGrid(ix, scope) {
  const out = [];
  for (let i = ix.fyStart; i < ix.months.length; i += 1) out.push({ i, month: ix.months[i], sc: scorecard(ix, scope, i) });
  return out;
}

/* ---- trend -------------------------------------------------------------- */

export function trend(ix, scope) {
  const S = salesSeries(ix, scope);
  const X = secondarySeries(ix, scope);
  const out = [];
  for (let i = ix.fyStart; i < ix.months.length; i += 1) {
    out.push({
      i,
      month: ix.months[i],
      target: S.target[i],
      primary: S.primary[i],
      primaryLy: i >= 12 ? S.primary[i - 12] : null,
      secondary: X.has[i] ? X.sold[i] : null,
      ach: div(S.primary[i], S.target[i]),
    });
  }
  return out;
}

/* ---- months ------------------------------------------------------------- */

/* The window's last month — the page asks up to last month, so in December
   it opens on November, even while November's entries are still open (the
   month shows as provisional then). */
export function defaultMonth(ix) {
  return Math.max(ix.fyStart, ix.months.length - 1);
}

export function isOpen(ix, mi) {
  return Boolean(ix.open && ix.months[mi] >= ix.open);
}

/* Up to `baselineMonths` earlier months that HAVE data, newest first, within
   the lookback — so a missing August makes September compare with Jul, Jun, May. */
export function baselineMonths(has, mi, T = THRESHOLDS) {
  const out = [];
  for (let j = mi - 1; j >= 0 && j >= mi - T.lookback && out.length < T.baselineMonths; j -= 1) {
    if (has[j]) out.push(j);
  }
  return out;
}

/* ---- doctors: increase / decrease buckets -------------------------------- */

export const BUCKETS = [
  { id: 'new', label: 'New', tone: 'brand' },
  { id: 'up', label: 'Increased', tone: 'success' },
  { id: 'stable', label: 'Stable', tone: 'neutral' },
  { id: 'down', label: 'Decreased', tone: 'warning' },
  { id: 'dropped', label: 'Dropped', tone: 'danger' },
];

export function bucketOf(cur, base, T = THRESHOLDS) {
  if (!base && !cur) return null;
  if (!base) return 'new';
  if (!cur) return 'dropped';
  const d = cur - base;
  if (Math.abs(d) < T.bucketMin || Math.abs(d) / base < T.bucketPct) return 'stable';
  return d > 0 ? 'up' : 'down';
}

/* Over a period (p0 … mi): the doctor's month average across the period's
   months that have support, against the baseline before the period. A
   month is the period of one. */
export function doctorBuckets(ix, scope, mi, T = THRESHOLDS, p0 = mi) {
  const { has } = supportSeries(ix, scope);
  const base = baselineMonths(has, p0, T);
  const empty = Object.fromEntries(BUCKETS.map((b) => [b.id, { count: 0, delta: 0 }]));
  const inSpan = [];
  for (let j = p0; j <= mi; j += 1) if (has[j]) inSpan.push(j);
  if (!inSpan.length) return { missing: true, baseline: base, summary: empty, rows: [], lastWithData: lastWith(has, mi), span: inSpan };
  const window = new Set([...inSpan, ...base]);
  const from = Math.max(0, Math.min(p0, mi - 5));
  /* Read from the baseline's first month too: for a long period (YTD) the
     baseline lies before the sparkline's start. */
  const readFrom = Math.min(from, ...base);
  const per = new Map();
  for (const [m, s, d, a] of ix.supRows) {
    if (!scope.seats.has(s) || m < readFrom || m > mi) continue;
    let r = per.get(d);
    if (!r) {
      r = { amounts: new Map(), seats: new Set() };
      per.set(d, r);
    }
    r.amounts.set(m, (r.amounts.get(m) ?? 0) + a);
    if (window.has(m)) r.seats.add(s);
  }
  const rows = [];
  const summary = structuredClone(empty);
  for (const [d, r] of per) {
    const cur = inSpan.reduce((t, j) => t + (r.amounts.get(j) ?? 0), 0) / inSpan.length;
    const avg = base.length ? base.reduce((t, j) => t + (r.amounts.get(j) ?? 0), 0) / base.length : 0;
    const b = bucketOf(cur, avg, T);
    if (!b) continue;
    const info = ix.doctorInfo[d] ?? [];
    const row = {
      doctor: ix.doctorIds[d],
      name: info[0] ?? ix.doctorIds[d],
      code: info[1] ?? null,
      spec: info[2] ?? null,
      category: info[3] ?? null,
      hq: info[4] ?? null,
      current: cur,
      baseline: avg,
      delta: cur - avg,
      bucket: b,
      series: Array.from({ length: mi - from + 1 }, (_, k) => (has[from + k] ? r.amounts.get(from + k) ?? 0 : null)),
      seats: [...r.seats].map((s) => ix.tree[s]?.name).filter(Boolean),
    };
    rows.push(row);
    summary[b].count += 1;
    summary[b].delta += row.delta;
  }
  rows.sort((x, y) => x.delta - y.delta);
  return { missing: false, baseline: base, summary, rows, seriesFrom: from, span: inSpan };
}

function lastWith(has, mi) {
  for (let j = mi; j >= 0; j -= 1) if (has[j]) return j;
  return null;
}

/* ---- stockists: overstock ------------------------------------------------ */

/* Over a period (a … mi): sold is the month average across the period's
   months the stockist entered; closing is the stock at the period's last
   entered month — what is left against what moves in a month. */
export function stockists(ix, scope, mi, T = THRESHOLDS, a = mi) {
  const from = Math.max(0, Math.min(a, mi - 5));
  const per = new Map();
  for (const [m, s, c, sv, cv] of ix.secRows) {
    if (!scope.seats.has(s) || m < from || m > mi) continue;
    let r = per.get(c);
    if (!r) {
      r = { sold: new Map(), closing: new Map(), seats: new Set() };
      per.set(c, r);
    }
    r.sold.set(m, (r.sold.get(m) ?? 0) + sv);
    r.closing.set(m, (r.closing.get(m) ?? 0) + cv);
    if (m >= a) r.seats.add(s);
  }
  const over = (s, c) => s > 0 && c >= T.overstock * s;
  const rows = [];
  for (const [c, r] of per) {
    const got = [];
    for (let j = a; j <= mi; j += 1) if (r.sold.has(j)) got.push(j);
    if (!got.length) continue;
    const sold = got.reduce((t, j) => t + r.sold.get(j), 0) / got.length;
    const closing = r.closing.get(got[got.length - 1]);
    let streak = 0;
    for (let j = mi; j >= from && r.sold.has(j) && over(r.sold.get(j), r.closing.get(j)); j -= 1) streak += 1;
    rows.push({
      name: ix.distributors[c] ?? String(c),
      sold,
      closing,
      ratio: sold > 0 ? closing / sold : null,
      excess: over(sold, closing) ? closing - T.overstock * sold : 0,
      over: over(sold, closing),
      dead: sold <= 0 && closing > 0,
      streak,
      chronic: streak >= T.chronic,
      seats: [...r.seats].map((s) => ix.tree[s]?.name).filter(Boolean),
      series: Array.from({ length: mi - from + 1 }, (_, k) => ({
        sold: r.sold.get(from + k) ?? null,
        closing: r.closing.get(from + k) ?? null,
      })),
    });
  }
  rows.sort((a, b) => b.excess - a.excess || (b.ratio ?? 0) - (a.ratio ?? 0));
  const tot = rows.reduce((t, r) => ({ s: t.s + r.sold, c: t.c + r.closing }), { s: 0, c: 0 });
  return {
    missing: rows.length === 0,
    rows,
    summary: {
      stockists: rows.length,
      over: rows.filter((r) => r.over).length,
      excess: rows.reduce((t, r) => t + r.excess, 0),
      dead: rows.filter((r) => r.dead).length,
      chronic: rows.filter((r) => r.chronic).length,
      cover: tot.s ? tot.c / tot.s : null,
    },
  };
}

/* ---- children: the team (or HQ) list under the scope -------------------- */

export function childScopes(ix, scope) {
  if (scope.sel?.kind === 'dept' || scope.sel?.alone) return [];
  if (scope.sel?.kind === 'picks') return scope.parts;
  const i = ix.byId.get(scope.sel?.id);
  return (ix.kids.get(i) ?? []).map((k) => scopeOf(ix, { kind: 'seat', id: ix.tree[k].id }));
}

/* One row per child seat: the headline of each tab, so the list can sort by
   whatever the page is looking at. */
export function childRows(ix, scope, mi, period = 'month') {
  return childScopes(ix, scope).map((c) => scopeRow(ix, c, mi, null, period));
}

/* The headline numbers of one scope — a tree node, a child, a department. */
/* `only` (a tab id): work out just what that tab's headline needs — the
   team list asks for one row per visible seat, every time the period or
   month moves. Without it, everything (the attention list). */
export function scopeRow(ix, c, mi, cov = null, period = 'month', only = null) {
  const { a } = periodSpan(ix, mi, period);
  const db = !only || only === 'doctors' ? doctorBuckets(ix, c, mi, THRESHOLDS, a) : { missing: true };
  const st = !only || only === 'stockists' ? stockists(ix, c, mi, THRESHOLDS, a) : { missing: true };
  return {
    sel: c.sel,
    node: c.node,
    label: c.label,
    scorecard: periodCard(ix, c, mi, period),
    shared: sharedAt(ix, c),
    doctors: db.missing ? null : db.summary,
    stock: st.missing ? null : st.summary,
    gap: entryGap(ix, c, mi),
    coverage: !only || only === 'missed' ? coverageSummary(ix, cov, c) : null,
    leaf: c.sel?.kind === 'dept' || !(ix.kids.get(ix.byId.get(c.sel.id)) ?? []).length,
  };
}

/* A department's HQs — the department lens has no seats to drill into, but
   the paper review lists its HQs. */
export function hqRows(ix, scope, mi, period = 'month') {
  if (scope.sel?.kind !== 'dept') return [];
  return scope.pairs.map((p) => {
    const pair = ix.pairs[p];
    const sc = { sel: null, seats: new Set(), pairs: [p] };
    ix.tree.forEach((t, i) => { if (t.dept === pair.dept && t.hq === pair.hq) sc.seats.add(i); });
    return { hq: pair.hq, owner: ix.tree[pair.owner], scorecard: periodCard(ix, sc, mi, period) };
  });
}

/* A month far below the seat's own recent average — most often an entry
   that has not been made, not a market that vanished. */
export function entryGap(ix, scope, mi, T = THRESHOLDS) {
  const X = secondarySeries(ix, scope);
  const base = baselineMonths(X.has, mi, T);
  if (!base.length) return null;
  const avg = base.reduce((t, j) => t + X.sold[j], 0) / base.length;
  if (avg <= 0) return null;
  const cur = X.has[mi] ? X.sold[mi] : 0;
  return cur < T.entryGap * avg ? { current: cur, usual: avg } : null;
}

/* ---- attention: the overview's "look here first" list -------------------- */

export function attention(ix, scope, mi, T = THRESHOLDS, period = 'month') {
  const out = [];
  const month = ix.months[mi];
  const sup = supportSeries(ix, scope);
  if (!sup.has[mi] && sup.has.some(Boolean)) {
    out.push({ kind: 'missing', tone: 'warning', text: `No doctor support entered for ${monthShort(month)} in this scope` });
  }
  /* Visits far below the scope's own recent months: on production all of
     Sep-2026 holds ~2,000 visits against ~60,000 a month before — data that
     never arrived, not a team that stopped working. */
  const eg = ix.raw?.effort ? effortGrid(ix, scope, false) : null;
  if (eg) {
    const at = (i) => eg.rows.find((r) => r.i === i)?.visits ?? 0;
    const prev = [mi - 1, mi - 2, mi - 3].filter((i) => i >= ix.fyStart).map(at).filter((v) => v > 0);
    const usual = prev.length ? prev.reduce((t, v) => t + v, 0) / prev.length : 0;
    if (usual > 0 && at(mi) < T.entryGap * usual) {
      out.push({ kind: 'missing', tone: 'warning',
        text: `Visits for ${monthShort(month)} look incomplete in ERP: ${at(mi).toLocaleString('en-IN')} against a usual ${Math.round(usual).toLocaleString('en-IN')}` });
    }
  }
  for (const c of childRows(ix, scope, mi, period)) {
    const name = c.node?.vacant ? `Vacant ${c.node.id}` : c.node?.name;
    const sc = c.scorecard;
    if (c.gap) {
      out.push({ kind: 'gap', tone: 'warning', sel: c.sel, value: c.gap.current - c.gap.usual,
        text: `${name}: secondary ${fmtRs(c.gap.current)} against a usual ${fmtRs(c.gap.usual)} — entry missing?` });
    }
    if (sc.hasSales && sc.pace != null && sc.pace < T.lowAch) {
      const p = period === 'fy' ? { v: sc.pace, pr: sc.ytdPrimary, t: sc.ytdTarget } : { v: sc.ach, pr: sc.primary, t: sc.target };
      out.push({ kind: 'ach', tone: 'danger', sel: c.sel, value: p.v,
        text: `${name}: ${(p.v * 100).toFixed(1)}% of target (${fmtRs(p.pr)} of ${fmtRs(p.t)})` });
    }
    if (c.stock?.chronic) {
      out.push({ kind: 'stock', tone: 'warning', sel: c.sel, value: -c.stock.excess,
        text: `${name}: ${c.stock.chronic} stockist${c.stock.chronic === 1 ? '' : 's'} overstocked ${T.chronic}+ months running` });
    }
    if (c.doctors && c.doctors.down.delta + c.doctors.dropped.delta < -1e5) {
      out.push({ kind: 'doctors', tone: 'warning', sel: c.sel, value: c.doctors.down.delta + c.doctors.dropped.delta,
        text: `${name}: doctor support down ${fmtRs(-(c.doctors.down.delta + c.doctors.dropped.delta))} (${c.doctors.down.count + c.doctors.dropped.count} doctors)` });
    }
  }
  const order = { missing: 0, gap: 1, ach: 2, stock: 3, doctors: 4 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (a.value ?? 0) - (b.value ?? 0));
}

function fmtRs(v) {
  return `₹${Math.round(v).toLocaleString('en-IN')}`;
}

/* ---- effort (the EFFORT ANALYSIS sheets) -------------------------------- */

/* Mon–Sat in a month, as the Visit report counts working days. */
export function workingDays(month) {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1;
  let n = 0;
  for (let d = new Date(y, m, 1); d.getMonth() === m; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0) n += 1;
  return n;
}

/* The effort colours. Call average is held to the level's own norm (set
   near each level's median on production, Apr–Nov 2026: BE 8.9, ABM 8.6,
   RBM 7.8, SM 6.8 visits a reporting day) — a manager's day has joint
   work and fewer calls. Green at or above the norm, amber within one call
   of it, red below. Reporting days: of the days that could be worked
   (Mon–Sat less approved leave), green from 90 %, amber from 80 %. Visits:
   of the plan, green from 90 %, amber from 75 %. */
export const EFFORT_NORMS = {
  call: { BE: 9, KAE: 9, KAM: 9, ABM: 8.5, RBM: 7.5, SRBM: 7.5, SM: 6.5, GM: 6.5 },
  callBand: 1,
  days: [0.9, 0.8],
  plan: [0.9, 0.75],
};
export function callNorm(tier) {
  return EFFORT_NORMS.call[tier] ?? EFFORT_NORMS.call.BE;
}
/* 'good' | 'fair' | 'poor' | null */
export function effortTone(kind, row) {
  if (!row) return null;
  const band = (v, [good, fair]) => (v == null ? null : v >= good ? 'good' : v >= fair ? 'fair' : 'poor');
  if (kind === 'days') return band(row.dayShare, EFFORT_NORMS.days);
  if (kind === 'plan') return band(row.planShare, EFFORT_NORMS.plan);
  if (kind === 'call') {
    if (row.callAvg == null || row.callNorm == null) return null;
    return row.callAvg >= row.callNorm ? 'good' : row.callAvg >= row.callNorm - EFFORT_NORMS.callBand ? 'fair' : 'poor';
  }
  return null;
}

/* Whose effort: `own` — the people holding the scope's own seat (the paper
   sheet is the SM's / RBM's own effort); otherwise everyone in scope. */
function effortPeople(ix, scope, own) {
  const E = ix.raw?.effort;
  if (!E) return null;
  const at = scope.sel?.kind === 'seat' ? ix.byId.get(scope.sel.id) : null;
  const want = new Set();
  E.employees.forEach(([, s], e) => {
    if (own ? s === at : scope.seats.has(s)) want.add(e);
  });
  return { E, want };
}

export function effortGrid(ix, scope, own) {
  const P = effortPeople(ix, scope, own);
  if (!P) return null;
  const { E, want } = P;
  const n = ix.months.length;
  const z = () => Array(n).fill(0);
  const acc = { planned: z(), visits: z(), coverage: z(), days: z(), joint: z(), newDocs: z(), leave: z(), people: z(), normDays: z() };
  for (const [m, e, planned, visits, coverage, days, joint, newDocs, leave] of E.rows) {
    if (!want.has(e)) continue;
    acc.normDays[m] += callNorm(ix.tree[E.employees[e][1]]?.tier) * days;
    acc.planned[m] += planned;
    acc.visits[m] += visits;
    acc.coverage[m] += coverage;
    acc.days[m] += days;
    acc.joint[m] += joint;
    acc.newDocs[m] += newDocs;
    acc.leave[m] += leave;
    if (planned) acc.people[m] += 1;
  }
  const out = [];
  for (let i = ix.fyStart; i < n; i += 1) {
    const people = own ? 1 : Math.max(acc.people[i], 0);
    out.push({
      i,
      month: ix.months[i],
      people,
      working: workingDays(ix.months[i]) * (own ? 1 : Math.max(people, 1)),
      days: acc.days[i],
      leave: acc.leave[i],
      planned: acc.planned[i],
      visits: acc.visits[i],
      callAvg: acc.days[i] ? acc.visits[i] / acc.days[i] : null,
      /* For the colours (EFFORT_NORMS): the share of the days that could be
         worked (working − leave) that were, the call norm of the people
         who reported (weighted by their days) and the plan kept. */
      dayShare: div(acc.days[i], workingDays(ix.months[i]) * (own ? 1 : Math.max(people, 1)) - acc.leave[i]),
      callNorm: acc.days[i] ? acc.normDays[i] / acc.days[i] : null,
      planShare: div(acc.visits[i], acc.planned[i]),
      coverage: acc.coverage[i],
      newDocs: acc.newDocs[i],
      joint: acc.joint[i],
    });
  }
  return { people: want.size, rows: out };
}

/* The effort grid's rows a … b added up: one row, for the period column. */
export function effortSpan(grid, a, b) {
  const rows = grid.rows.filter((r) => r.i >= a && r.i <= b);
  if (!rows.length) return null;
  const add = (k) => rows.reduce((t, r) => t + (r[k] ?? 0), 0);
  const days = add('days');
  const visits = add('visits');
  const planned = add('planned');
  const normDays = rows.reduce((t, r) => t + (r.callNorm ?? 0) * (r.days ?? 0), 0);
  const working = add('working');
  const leave = add('leave');
  return {
    people: Math.max(...rows.map((r) => r.people ?? 0)),
    working, days, leave, visits, planned,
    coverage: add('coverage'), newDocs: add('newDocs'), joint: add('joint'),
    callAvg: div(visits, days),
    dayShare: div(days, working - leave),
    callNorm: days ? normDays / days : null,
    planShare: div(visits, planned),
  };
}

/* HQ × month day counts — `hqDays` (days visiting in each HQ: the SM sheet's
   REGIONS COVERED DAYS) or `jwDays` (joint-visit days: the RBM sheet's JW
   DETAILS). */
export function hqDayTable(ix, scope, own, kind) {
  const P = effortPeople(ix, scope, own);
  if (!P) return null;
  const { E, want } = P;
  const cells = new Map();
  for (const [m, e, h, d] of E[kind] ?? []) {
    if (!want.has(e) || m < ix.fyStart) continue;
    const name = E.hqs[h] || 'No HQ';
    if (!cells.has(name)) cells.set(name, new Map());
    cells.get(name).set(m, (cells.get(name).get(m) ?? 0) + d);
  }
  const rows = [...cells.entries()]
    .map(([hq, by]) => ({ hq, by, total: [...by.values()].reduce((t, v) => t + v, 0) }))
    .sort((a, b) => b.total - a.total);
  return rows;
}

/* ---- not visited: listed doctors the seat's holder did not see ----------
 *
 * The `coverage` answer (asked for alone, one month — useReview with
 * parts 'tree,coverage' and month): every seat's list is the doctors whose
 * Lead names the seat in its Sales Team role profiles; a doctor is visited
 * when the seat's holder made a done visit that month (alone or joint).
 *   seats    {s: [listed, visited]}
 *   doctors  [[id, name, code, specialty, category, hq]]
 *   rows     [s, doctor, planned, missed, lastVisit] — the unvisited only
 * Seat indexes are the coverage answer's own tree; `seatsOf` maps them onto
 * the page's (the same root gives the same tree, but never assume it). */

export const NOT_VISITED_KINDS = [
  { id: 'planned', label: 'Planned, not met' },
  { id: 'unplanned', label: 'Not planned' },
  { id: 'vacant', label: 'Vacant seat' },
];

const COV_SEATS = new WeakMap();
function seatsOf(ix, cov) {
  if (!COV_SEATS.has(cov)) COV_SEATS.set(cov, (cov.tree ?? []).map((t) => ix.byId.get(t.id) ?? -1));
  return COV_SEATS.get(cov);
}

/* cov: the whole coverage answer, or null while it loads. */
export function coverageSummary(ix, cov, scope) {
  const C = cov?.coverage;
  if (!C) return null;
  const map = seatsOf(ix, cov);
  let listed = 0;
  let visited = 0;
  for (const [s, [l, v]] of Object.entries(C.seats)) {
    if (!scope.seats.has(map[Number(s)])) continue;
    listed += l;
    visited += v;
  }
  return { listed, visited, notVisited: listed - visited, share: listed ? visited / listed : null };
}

export function notVisited(ix, cov, scope, mi, a0 = mi) {
  const C = cov?.coverage;
  if (!C) return null;
  const map = seatsOf(ix, cov);
  const per = new Map();
  for (const [cs, d, planned, missed] of C.rows) {
    const s = map[cs];
    if (!scope.seats.has(s)) continue;
    let r = per.get(d);
    if (!r) {
      r = { seats: [], planned: 0, missed: 0 };
      per.set(d, r);
    }
    const node = ix.tree[s];
    r.seats.push({ seat: s, name: node?.vacant ? `Vacant · ${node.id}` : node?.name, tier: node?.tier ?? null, vacant: Boolean(node?.vacant) });
    r.planned += planned;
    r.missed += missed;
  }

  /* The period's doctor support in scope, to put the valuable doctors first. */
  const support = new Map();
  for (const [m, s, d, a] of ix.supRows) {
    if (m >= a0 && m <= mi && scope.seats.has(s)) support.set(d, (support.get(d) ?? 0) + a);
  }

  const rows = [];
  for (const [d, r] of per) {
    const [id, name, code, spec, category, hq] = C.doctors[d] ?? [];
    const vacant = r.seats.every((x) => x.vacant);
    const k = ix.docIndex?.get(id);
    rows.push({
      doctor: id,
      name: name ?? id,
      code: code ?? null,
      spec: spec ?? null,
      category: category ?? null,
      hq: hq ?? null,
      seats: r.seats,
      planned: r.planned,
      missed: r.missed,
      vacant,
      kind: vacant ? 'vacant' : r.planned ? 'planned' : 'unplanned',
      support: k == null ? 0 : support.get(k) ?? 0,
    });
  }
  rows.sort((a, b) => Number(a.vacant) - Number(b.vacant)
    || b.support - a.support
    || String(a.name).localeCompare(String(b.name)));

  const count = (f) => rows.filter(f).length;
  return {
    month: C.month,
    rows,
    summary: {
      ...coverageSummary(ix, cov, scope),
      doctors: rows.length,
      planned: count((r) => r.kind === 'planned'),
      unplanned: count((r) => r.kind === 'unplanned'),
      vacant: count((r) => r.vacant),
      supportAtRisk: rows.reduce((t, r) => t + r.support, 0),
    },
  };
}


/* ---- investment (Doctor Service) ---------------------------------------- */

/* RECURRING vs REGULAR — by how often a doctor is serviced, as the business
 * defines it: serviced EVERY MONTH is recurring; every 3 months, 6 months,
 * once a year (or just once) is regular. Read from the doctor's service
 * months in scope over the WHOLE window (LY April to the last month loaded),
 * not just up to the selected month: it is a property of the doctor, so
 * picking April must not make every later month unclassifiable. The usual
 * (median) gap between consecutive service months decides.
 *   gap 1 → Monthly (recurring) · 2 → Every 2 months · 3–4 → Quarterly
 *   5–8 → Half-yearly · 9+ → Yearly · one service → Once  (all regular) */
export function cadenceOf(monthIdx) {
  const ms = [...new Set(monthIdx)].sort((a, b) => a - b);
  if (!ms.length) return null;
  if (ms.length === 1) return { label: 'Once', recurring: false, gap: null, count: 1 };
  const gaps = ms.slice(1).map((m, k) => m - ms[k]).sort((a, b) => a - b);
  const gap = gaps[Math.floor((gaps.length - 1) / 2)];
  const label = gap <= 1 ? 'Monthly' : gap === 2 ? 'Every 2 months' : gap <= 4 ? 'Quarterly' : gap <= 8 ? 'Half-yearly' : 'Yearly';
  return { label, recurring: gap <= 1, gap, count: ms.length };
}

/* Each doctor's service months in scope, over the whole window. */
function serviceMonthsByDoctor(ix, scope) {
  const by = new Map();
  for (const [m, s, d] of ix.svcRows) {
    if (!scope.seats.has(s)) continue;
    if (!by.has(d)) by.set(d, []);
    by.get(d).push(m);
  }
  return by;
}

/* Over a period (a … mi, the FY to the month by default): what was spent,
   on what and on whom, and the support those doctors gave in it. */
export function investment(ix, scope, mi, p0 = ix.fyStart) {
  const n = ix.months.length;
  const amount = Array(n).fill(0);
  const count = Array(n).fill(0);
  const recurring = Array(n).fill(0);
  const byService = new Map();
  const byDoctor = new Map();
  const cadence = new Map();
  for (const [d, ms] of serviceMonthsByDoctor(ix, scope)) cadence.set(d, cadenceOf(ms));
  for (const [m, s, d, sv, , a, c] of ix.svcRows) {
    if (!scope.seats.has(s)) continue;
    amount[m] += a;
    count[m] += c;
    if (cadence.get(d)?.recurring) recurring[m] += a;
    if (m >= p0 && m <= mi) {
      /* One service however it was typed: "Cash" / "cash", "cheque" /
         "Cheque" are the same line. Shown as its most-used spelling. */
      const raw = (ix.services[sv] || 'Unnamed').trim();
      const key = raw.toLowerCase().replace(/\s+/g, ' ');
      const t = byService.get(key) ?? { value: 0, count: 0, doctors: new Set(), recurring: 0, spellings: new Map() };
      t.value += a;
      t.count += c;
      t.doctors.add(d);
      if (cadence.get(d)?.recurring) t.recurring += a;
      t.spellings.set(raw, (t.spellings.get(raw) ?? 0) + c);
      byService.set(key, t);
      const r = byDoctor.get(d) ?? { service: 0, months: new Set(), support: 0, rows: [], by: new Map(), svcBy: new Map(), seats: new Set(), count: 0 };
      r.service += a;
      r.count += c;
      r.months.add(m);
      r.rows.push({ month: ix.months[m], amount: a });
      r.svcBy.set(m, (r.svcBy.get(m) ?? 0) + a);
      r.seats.add(s);
      byDoctor.set(d, r);
    }
  }
  for (const [m, s, d, a] of ix.supRows) {
    if (!scope.seats.has(s) || m < p0 || m > mi) continue;
    const r = byDoctor.get(d);
    if (r) {
      r.support += a;
      r.by.set(m, (r.by.get(m) ?? 0) + a);
    }
  }
  const doctors = [...byDoctor.entries()].map(([d, r]) => ({
    doctor: ix.doctorIds[d],
    name: ix.doctorInfo[d]?.[0] ?? ix.doctorIds[d],
    spec: ix.doctorInfo[d]?.[2] ?? null,
    hq: ix.doctorInfo[d]?.[4] ?? null,
    service: r.service,
    support: r.support,
    roi: r.service ? r.support / r.service : null,
    latest: doctorRoi(ix, [...r.rows].sort((a, b) => a.month.localeCompare(b.month)), r.by, mi),
    months: [...r.months].sort((a, b) => a - b).map((m) => ix.months[m]),
    cadence: cadence.get(d) ?? null,
    category: ix.doctorInfo[d]?.[3] ?? null,
    count: r.count,
    seats: [...r.seats].map((x) => ix.tree[x]?.name).filter(Boolean),
    /* FY month by month to the selected month: what was spent, what came back */
    series: Array.from({ length: mi - ix.fyStart + 1 }, (_, k) => ({
      month: ix.months[ix.fyStart + k],
      service: r.svcBy.get(ix.fyStart + k) ?? 0,
      support: r.by.get(ix.fyStart + k) ?? 0,
    })),
  })).sort((a, b) => b.service - a.service);
  const ytd = (arr, from, to) => arr.slice(from, to + 1).reduce((t, v) => t + v, 0);
  return {
    months: ix.months.slice(ix.fyStart).map((m, k) => {
      const i = ix.fyStart + k;
      return {
        i, month: m, amount: amount[i], count: count[i], ly: i >= 12 ? amount[i - 12] : null,
        recurring: recurring[i], regular: amount[i] - recurring[i],
      };
    }),
    ytd: ytd(amount, p0, mi),
    ytdLy: p0 >= 12 ? ytd(amount, p0 - 12, mi - 12) : null,
    count: ytd(count, p0, mi),
    fyToDate: ytd(amount, ix.fyStart, mi),
    byService: [...byService.values()].map((t) => ({
      name: [...t.spellings.entries()].sort((x, y) => y[1] - x[1])[0][0],
      value: t.value,
      count: t.count,
      doctors: t.doctors.size,
      recurring: t.recurring,
      regular: t.value - t.recurring,
      perDoctor: t.doctors.size ? t.value / t.doctors.size : null,
    })).sort((a, b) => b.value - a.value),
    doctors,
    supportYtd: doctors.reduce((t, r) => t + r.support, 0),
    /* The scope's primary (INC_PRIMARY, as the Sales tab) over the same
       months: the Investment headline is primary ÷ service. */
    primaryYtd: ytd(salesSeries(ix, scope).primary, p0, mi),
    split: {
      recurring: ytd(recurring, p0, mi),
      regular: ytd(amount, p0, mi) - ytd(recurring, p0, mi),
      recurringDoctors: doctors.filter((x) => x.cadence?.recurring).length,
      regularDoctors: doctors.filter((x) => x.cadence && !x.cadence.recurring).length,
    },
  };
}

/* ---- doctor extras: OLD/NEW, last visit by level, service ---------------- */

export const LEVELS = ['BE', 'ABM', 'RBM', 'SM'];

/* OLD when first supported before this FY began, NEW otherwise. */
export function doctorStatus(ix, doctorId) {
  const d = ix.docIndex?.get(doctorId);
  const first = d == null ? null : ix.raw?.doctorFirst?.[d];
  if (!first) return null;
  return first < ix.months[ix.fyStart] ? 'OLD' : 'NEW';
}

/* v: the doctor's visit history from useDocVisits (undefined while it
   loads, false if it failed); without it the answer's own doctorLastVisit /
   doctorVisits are used, when an older-style answer carries them. */
export function doctorExtra(ix, doctorId, scope, mi, v) {
  const d = ix.docIndex?.get(doctorId) ?? -1;
  if (d < 0) return null;
  const first = ix.raw?.doctorFirst?.[d] ?? null;
  const fyFirst = ix.months[ix.fyStart];
  const service = [];
  for (const [m, s, dd, sv, , a] of ix.svcRows) {
    if (dd !== d || !scope.seats.has(s) || m < ix.fyStart || m > mi) continue;
    service.push({ month: ix.months[m], name: ix.services[sv], amount: a });
  }
  service.sort((a, b) => a.month.localeCompare(b.month));
  const serviceTotal = service.reduce((t, x) => t + x.amount, 0);

  /* Support this doctor gave in scope, per month, FY to the selected month. */
  const support = new Map();
  for (const [m, s, dd, a] of ix.supRows) {
    if (dd !== d || !scope.seats.has(s) || m < ix.fyStart || m > mi) continue;
    support.set(m, (support.get(m) ?? 0) + a);
  }
  const supportTotal = [...support.values()].reduce((t, v) => t + v, 0);
  const allMonths = [];
  for (const [m, s, dd] of ix.svcRows) if (dd === d && scope.seats.has(s)) allMonths.push(m);

  /* This FY, month by month to the selected month: support (null = a month
     nobody entered), done visits by level [BE, ABM, RBM, SM] (null = visits
     not loaded yet), service. */
  const has = supportMonths(ix);
  const fromRaw = v === undefined && (Array.isArray(ix.raw?.doctorLastVisit) || Array.isArray(ix.raw?.doctorVisits));
  const visits = v ? visitsOf(v) : fromRaw ? visitsByDoctor(ix).get(d) : null;
  const known = Boolean(v) || fromRaw;
  const svcBy = new Map();
  for (const x of service) {
    const m = ix.months.indexOf(x.month);
    svcBy.set(m, (svcBy.get(m) ?? 0) + x.amount);
  }
  const fy = [];
  for (let i = ix.fyStart; i <= mi; i += 1) {
    fy.push({
      month: ix.months[i],
      support: has[i] ? support.get(i) ?? 0 : null,
      visits: known ? visits?.get(i) ?? [0, 0, 0, 0] : null,
      service: svcBy.get(i) ?? 0,
    });
  }
  return {
    first,
    cadence: cadenceOf(allMonths),
    status: first == null ? null : first < fyFirst ? 'OLD' : 'NEW',
    lastVisit: v ? v.last : fromRaw ? ix.raw.doctorLastVisit?.[d] ?? null : null,
    visitsKnown: known,
    visitsFailed: v === false,
    service,
    serviceTotal,
    supportTotal,
    roi: doctorRoi(ix, service, support, mi),
    fy,
  };
}

/* One doctor's docvisits months [[month, level, n]] → month → [BE, ABM, RBM, SM]. */
const VISITS_OF = new WeakMap();
function visitsOf(v) {
  if (!VISITS_OF.has(v)) {
    const mm = new Map();
    for (const [m, t, n] of v.months ?? []) {
      if (!mm.has(m)) mm.set(m, [0, 0, 0, 0]);
      mm.get(m)[t] += n;
    }
    VISITS_OF.set(v, mm);
  }
  return VISITS_OF.get(v);
}

/* doctorVisits [doctor, month, level, n] → doctor → month → [BE, ABM, RBM, SM],
   once per answer. */
const VISITS = new WeakMap();
function visitsByDoctor(ix) {
  if (!VISITS.has(ix)) {
    const by = new Map();
    for (const [d, m, t, n] of ix.raw?.doctorVisits ?? []) {
      if (!by.has(d)) by.set(d, new Map());
      const mm = by.get(d);
      if (!mm.has(m)) mm.set(m, [0, 0, 0, 0]);
      mm.get(m)[t] += n;
    }
    VISITS.set(ix, by);
  }
  return VISITS.get(ix);
}

/* ROI = the doctor's support (₹ of product) ÷ the service (₹) spent on them.
 *   overall  FY to the month: all support ÷ all service
 *   latest   the latest service month L: support from L to the month ÷ the
 *            service given in L, over `months` months (L counted) — "what
 *            has the last spend brought back so far"
 * A month whose support was never entered (Aug-2026 on production) adds
 * nothing, so a ROI spanning it reads low; `missing` counts such months. */
/* Which months have ANY doctor support in the answer — cached per answer. */
const SUPPORT_MONTHS = new WeakMap();
function supportMonths(ix) {
  if (!SUPPORT_MONTHS.has(ix)) {
    const has = Array(ix.months.length).fill(false);
    for (const r of ix.supRows) has[r[0]] = true;
    SUPPORT_MONTHS.set(ix, has);
  }
  return SUPPORT_MONTHS.get(ix);
}

export function doctorRoi(ix, service, support, mi) {
  if (!service.length) return null;
  const serviceTotal = service.reduce((t, x) => t + x.amount, 0);
  const supportTotal = [...support.values()].reduce((t, v) => t + v, 0);
  const lastMonth = service[service.length - 1].month;
  const L = ix.months.indexOf(lastMonth);
  const lastAmount = service.filter((x) => x.month === lastMonth).reduce((t, x) => t + x.amount, 0);
  let since = 0;
  for (let i = L; i <= mi; i += 1) since += support.get(i) ?? 0;
  const has = supportMonths(ix);
  let missing = 0;
  for (let i = L; i <= mi; i += 1) if (!has[i]) missing += 1;
  return {
    overall: serviceTotal ? supportTotal / serviceTotal : null,
    latest: lastAmount ? since / lastAmount : null,
    latestMonth: lastMonth,
    latestAmount: lastAmount,
    latestSupport: since,
    months: mi - L + 1,
    missing,
  };
}

/* ---- products: every product the scope moved this FY -------------------- */

/* One entry per product with any secondary or primary in scope this FY:
   this month's secondary ₹ and strips, last month, the change, YTD, share of
   the scope's secondary this month, primary ₹ and strips, primary ÷
   secondary, and a month-by-month secondary series (FY to the month). */
const PAIR_KEYS = new WeakMap();
function pairKeyMap(ix, P) {
  if (!PAIR_KEYS.has(ix)) {
    const at = new Map(ix.pairs.map((p, i) => [`${p.dept}|${p.hq}`, i]));
    PAIR_KEYS.set(ix, P.pairKeys.map(([d, h]) => at.get(`${d}|${h}`) ?? -1));
  }
  return PAIR_KEYS.get(ix);
}

/* Over a period (a … mi): the period's figures, its change against the
   period of the same length before it (null when that reaches before
   April — products are read from April), and FY to date. */
export function productList(ix, scope, mi, a = mi) {
  const P = ix.raw?.products;
  if (!P) return null;
  const pairs = new Set(scope.pairs);
  const by = new Map();
  const get = (k) => {
    if (!by.has(k)) by.set(k, { sec: new Map(), secQ: new Map(), pri: new Map(), priQ: new Map() });
    return by.get(k);
  };
  for (const [m, s, k, q, v] of P.rows) {
    if (m < ix.fyStart || m > mi || !scope.seats.has(s)) continue;
    const r = get(k);
    r.sec.set(m, (r.sec.get(m) ?? 0) + v);
    r.secQ.set(m, (r.secQ.get(m) ?? 0) + q);
  }
  /* primary rows index pairKeys [[dept, hq]] (products asked alone); an
     older script indexed sales.pairs directly. */
  const pairAt = P.pairKeys ? pairKeyMap(ix, P) : null;
  for (const [m, pk, k, q, v] of P.primary) {
    const p = pairAt ? pairAt[pk] : pk;
    if (m < ix.fyStart || m > mi || !pairs.has(p)) continue;
    const r = get(k);
    r.pri.set(m, (r.pri.get(m) ?? 0) + v);
    r.priQ.set(m, (r.priQ.get(m) ?? 0) + q);
  }
  const sumOf = (map) => [...map.values()].reduce((t, v) => t + v, 0);
  const items = [...by.entries()].map(([k, r]) => {
    const [code, name, brand] = P.items[k] ?? [String(k), String(k), null];
    const n = mi - a + 1;
    const over = (map, x, y) => { let t = 0; for (let j = x; j <= y; j += 1) t += map.get(j) ?? 0; return t; };
    const sec = over(r.sec, a, mi);
    const prev = a - n >= ix.fyStart ? over(r.sec, a - n, a - 1) : 0;
    const pri = over(r.pri, a, mi);
    return {
      code,
      name,
      brand,
      sec,
      secQty: over(r.secQ, a, mi),
      prev,
      change: prev ? sec / prev - 1 : null,
      secYtd: sumOf(r.sec),
      pri,
      priQty: over(r.priQ, a, mi),
      priYtd: sumOf(r.pri),
      priSec: sec ? pri / sec : null,
      series: Array.from({ length: mi - ix.fyStart + 1 }, (_, j) => r.sec.get(ix.fyStart + j) ?? 0),
    };
  });
  const total = items.reduce((t, x) => t + x.sec, 0);
  for (const x of items) x.share = total ? x.sec / total : 0;
  return {
    items,
    total,
    totalPri: items.reduce((t, x) => t + x.pri, 0),
    brands: [...new Set(items.map((x) => x.brand).filter(Boolean))].sort(),
    months: mi - a + 1,
    /* the period before (same length) is inside the data, so change means something */
    hasPrev: a - (mi - a + 1) >= ix.fyStart,
  };
}
