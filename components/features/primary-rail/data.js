/* Primary side-bar view: the ERP reads (14 Dec 2026).

   Every level is ONE customReportV2 SALES call, as the signed-in person: the
   engine already scopes Department / HQ by their User Permissions, so a BE gets
   their one HQ back and an SM their teams. Each call groups by the level below
   the scope and asks for the day-wise split by that same level
   (options.period_data_by), so the scope's chart AND every child's own chart
   come back in one round trip.

     scope {}                    group_by DEPARTMENT, HQ   → teams (+ their HQs)
     scope {team}                group_by HQ               → HQs of that team
     scope {team, hq}            group_by CUSTOMER, INVOICE → customers (+ invoices)
     scope {team, hq, customer}  group_by INVOICE          → that customer's bills

   Nothing is re-derived: inc. primary, returns and offers are the engine's
   own columns. "Not billed" is the one thing worked out here: customers of
   the HQ billed in the month before and not (yet) in this one. */

import { erpGql } from '../../../lib/erp/client';

const QUERY = `query PrimaryRail($input: CustomReportV2Input!) {
  customReportV2(input: $input) { report_meta edges { node } }
}`;

export const val = (v) => (v && typeof v === 'object' ? Number(v.value) || 0 : Number(v) || 0);
export const text = (v) => String(v && typeof v === 'object' ? v.value ?? v.repr ?? '' : v ?? '').trim();
export const depth = (n) => Number(n.indent ?? n.level ?? 0);
export const known = (s) => !!s && s !== 'Unknown';

export const METRICS = ['INC_PRIMARY', 'NET_PRIMARY', 'GROSS_PRIMARY', 'CREDIT_NOTE', 'EXPIRED', 'BREAKAGE', 'SALES_RETURN', 'PROD_OFFER', 'INV_OFFER', 'CLAIM'];

/* The figures every card reads. `ret` is the credit note (expiry + return +
   breakage, as the engine sends it); breakage is NOT taken off inc. primary. */
export function figs(n = {}) {
  return {
    target: val(n.target_value),
    inc: val(n.inc_primary),
    gross: val(n.gross_primary),
    net: val(n.net_primary),
    ret: val(n.credit_note),
    expired: val(n.expired),
    breakage: val(n.breakage),
    salesReturn: val(n.sales_return),
    offers: val(n.prod_offer) + val(n.inv_offer) + val(n.claim),
    claim: val(n.claim),
    prodOffer: val(n.prod_offer),
    invOffer: val(n.inv_offer),
    qty: val(n.qty),
  };
}

export async function run(input) {
  const data = await erpGql(QUERY, {
    input: { report: 'SALES', limit: 0, ...input, options: { include_total_row: true, include_today_totals: true, ...input.options } },
  });
  const r = data?.customReportV2 || {};
  const cols = r.report_meta?.[0]?.columns ?? [];
  const meta = cols.find((c) => c.fieldname === '_meta') || {};
  const rows = (r.edges || []).map((e) => e.node).filter((n) => n && !n._is_total_row);
  const period = meta.meta_period_data?.data || [];
  return { rows, totals: meta.meta_totals || {}, today: meta.meta_today_totals || {}, period };
}

const filters = (scope) => [
  scope.team && { dimension: 'DEPARTMENT', operator: 'IN', values: [scope.team] },
  scope.hq && { dimension: 'HQ', operator: 'IN', values: [scope.hq] },
  scope.customer && { dimension: 'CUSTOMER', operator: 'IN', values: [scope.customer] },
].filter(Boolean);

/* A manager's scope in the people view is a set of (department, HQ) pairs
   (people.js). The report can't take pairs, and crossing departments with
   HQs would add HQs nobody there works, so: departments the pairs cover
   whole in one read, each part-covered department in its own read with its
   HQs; the reads are put back together (runScoped). */
function filterSets(scope) {
  if (!scope.pairs) {
    const f = filters(scope);
    return [f];
  }
  const cust = scope.customer ? [{ dimension: 'CUSTOMER', operator: 'IN', values: [scope.customer] }] : [];
  const byDept = new Map();
  for (const [d, h] of scope.pairs) { if (!byDept.has(d)) byDept.set(d, []); byDept.get(d).push(h); }
  const whole = new Set(scope.whole || []);
  const sets = [];
  const all = [...byDept.keys()].filter((d) => whole.has(d));
  if (all.length) sets.push([{ dimension: 'DEPARTMENT', operator: 'IN', values: all }, ...cust]);
  for (const [d, hqs] of byDept) {
    if (!whole.has(d)) sets.push([{ dimension: 'DEPARTMENT', operator: 'IN', values: [d] }, { dimension: 'HQ', operator: 'IN', values: hqs }, ...cust]);
  }
  return sets.length ? sets : [[{ dimension: 'DEPARTMENT', operator: 'IN', values: ['-'] }]];
}
const addUp = (objs) => {
  const out = {};
  for (const o of objs) for (const [k, v] of Object.entries(o || {})) if (typeof v === 'number' || (v && typeof v === 'object' && 'value' in v)) out[k] = (out[k] || 0) + val(v);
  return out;
};
/* `runner`: another report's run (Secondary's people view, 16 Dec 2026). */
export async function runScopedWith(runner, input, scope) {
  const sets = filterSets(scope);
  const one = (f) => runner({ ...input, ...(f.length ? { dimension_filters: [...f, ...(input.dimension_filters || [])] } : {}) });
  if (sets.length === 1) return one(sets[0]);
  const rs = await Promise.all(sets.map(one));
  const per = new Map();
  for (const r of rs) {
    for (const p of r.period) {
      const k = String(p.period || '');
      const a = per.get(k) || { period: k, breakdown: [], parts: [] };
      a.parts.push(p);
      a.breakdown.push(...(p.breakdown || []));
      per.set(k, a);
    }
  }
  return {
    rows: rs.flatMap((r) => r.rows),
    totals: addUp(rs.map((r) => r.totals)),
    today: addUp(rs.map((r) => r.today)),
    period: [...per.values()].sort((a, b) => a.period.localeCompare(b.period)).map(({ parts, ...p }) => ({ ...addUp(parts), ...p })),
  };
}

const runScoped = (input, scope) => runScopedWith(run, input, scope);

const levelOf = (scope) => (scope.customer ? 'bills' : scope.hq ? 'customers' : scope.team ? 'hqs' : 'teams');

/* The drill path ([team, hq, customer] so far) as the report's scope. */
export const scopeOf = (path) => ({ ...(path[0] ? { team: path[0] } : {}), ...(path[1] ? { hq: path[1] } : {}), ...(path[2] ? { customer: path[2] } : {}) });

const offersOf = (n) => val(n.prod_offer) + val(n.inv_offer) + val(n.claim);

/* Day-wise points for the scope, and per child (label → points). */
function splitPeriod(period) {
  const total = [];
  const byKid = new Map();
  for (const p of period) {
    const date = String(p.period || '');
    total.push({ date, inc: val(p.inc_primary), gross: val(p.gross_primary), ret: val(p.credit_note), offers: offersOf(p) });
    for (const b of p.breakdown || []) {
      const k = text(b.label);
      if (!byKid.has(k)) byKid.set(k, []);
      byKid.get(k).push({ date, inc: val(b.inc_primary), gross: val(b.gross_primary), ret: val(b.credit_note), offers: offersOf(b) });
    }
  }
  return { total, byKid };
}

const isoD = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
/* The `n` whole months before the month `from` falls in. */
const monthsBefore = (from, n) => {
  const d = new Date(`${from}T00:00:00`);
  return { from_date: isoD(new Date(d.getFullYear(), d.getMonth() - n, 1)), to_date: isoD(new Date(d.getFullYear(), d.getMonth(), 0)) };
};

/* The stretch to compare a period with: the same number of months just
   before it -- cut to the same days gone while the period is still running
   (1–14 Nov against 1–14 Dec), so a half month is never read against a
   whole one. */
export function compareRange(from, to, pace) {
  const a = new Date(`${from}T00:00:00`), b = new Date(`${to}T00:00:00`);
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
  const pa = new Date(a.getFullYear(), a.getMonth() - months, 1);
  const pEnd = new Date(b.getFullYear(), b.getMonth() - months + 1, 0);
  let pb = pEnd;
  if (pace?.live) {
    const cut = new Date(pa.getFullYear(), pa.getMonth(), pa.getDate() + pace.gone - 1);
    pb = cut < pEnd ? cut : pEnd;
  }
  const M = (x) => x.toLocaleDateString('en-IN', { month: 'short' });
  const label = pace?.live
    ? (months === 1 ? `${pa.getDate()}–${pb.getDate()} ${M(pa)}` : `${M(pa)}–${pb.getDate()} ${M(pb)}`)
    : (months === 1 ? M(pa) : `${M(pa)}–${M(pEnd)}`);
  return { from_date: isoD(pa), to_date: isoD(pb), label };
}

/* The comparison read for a scope: the same grouping (first level only),
   inc. primary only, and the day-wise total for the chart's faint line. */
async function fetchCompare(cmp, scope, level) {
  const dimension_filters = filters(scope);
  const group_by = level === 'teams' ? ['DEPARTMENT', 'HQ'] : level === 'hqs' ? ['HQ'] : level === 'customers' ? ['CUSTOMER'] : ['CUSTOMER'];
  const r = await run({
    date_range: { from_date: cmp.from_date, to_date: cmp.to_date },
    ...(dimension_filters.length ? { dimension_filters } : {}),
    group_by, metrics: ['INC_PRIMARY'], options: { include_today_totals: false },
  });
  const by = {};
  let dept = '';
  for (const n of r.rows) {
    const name = text(n.label);
    if (depth(n) === 0) { dept = name; by[name] = val(n.inc_primary); } else by[`${dept}|${name}`] = val(n.inc_primary);
  }
  return { label: cmp.label, total: val(r.totals.inc_primary), by, days: r.period.map((p) => val(p.inc_primary)) };
}

/* One scope's page. `live` = the period is still running (this month): only
   then is "not billed yet" worth showing. */
export async function fetchLevel({ from, to, scope, live = false, pace = null }) {
  const level = levelOf(scope);
  const cmpP = fetchCompare(compareRange(from, to, pace), scope, level).catch(() => null);
  const withCmp = async (out) => ({ ...out, cmp: await cmpP });
  const date_range = { from_date: from, to_date: to };
  const dimension_filters = filters(scope);
  const base = { date_range, ...(dimension_filters.length ? { dimension_filters } : {}) };

  if (level === 'teams' || level === 'hqs') {
    const r = await run({
      ...base,
      group_by: level === 'teams' ? ['DEPARTMENT', 'HQ'] : ['HQ'],
      metrics: ['TARGET_VALUE', ...METRICS, 'QTY'],
      options: { period_data_by: level === 'teams' ? 'DEPARTMENT' : 'HQ' },
    });
    const { total, byKid } = splitPeriod(r.period);
    const kids = [];
    for (const n of r.rows) {
      const name = text(n.label);
      if (depth(n) === 0) {
        if (!known(name)) { kids.push(null); continue; }
        kids.push({ name, f: figs(n), days: byKid.get(name) || [], subs: [] });
      } else if (kids.length && kids[kids.length - 1] && known(name)) {
        kids[kids.length - 1].subs.push({ name, f: figs(n) });
      }
    }
    return withCmp({ level, kids: kids.filter(Boolean), total: figs(r.totals), today: figs(r.today), days: total });
  }

  if (level === 'customers') {
    // Not billed (yet): billed in the 3 months before, not in this one. The
    // 3-month read comes back by month; last month's by day, for a date.
    const [r, prev3, prev1] = await Promise.all([
      // Day-wise by INVOICE (15 Dec 2026): each bill gets its date, and a
      // customer's days are its bills' days added up.
      run({ ...base, group_by: ['CUSTOMER', 'INVOICE'], metrics: [...METRICS, 'QTY'], options: { period_data_by: 'INVOICE' } }),
      live ? run({ date_range: monthsBefore(from, 3), dimension_filters, group_by: ['CUSTOMER'], metrics: ['INC_PRIMARY', 'GROSS_PRIMARY'], options: { include_today_totals: false, period_data_by: 'CUSTOMER' } }).catch(() => null) : null,
      live ? run({ date_range: monthsBefore(from, 1), dimension_filters, group_by: ['CUSTOMER'], metrics: ['INC_PRIMARY'], options: { include_today_totals: false, period_data_by: 'CUSTOMER' } }).catch(() => null) : null,
    ]);
    const { total, byKid } = splitPeriod(r.period);
    const kids = [];
    let cur = null;
    for (const n of r.rows) {
      const name = text(n.label);
      if (depth(n) === 0) {
        cur = known(name) ? { name, f: figs(n), days: [], bills: [] } : null;
        if (cur) kids.push(cur);
      } else if (cur && known(name)) {
        const bd = byKid.get(name) || [];
        const hitDays = bd.filter((p) => p.inc || p.gross || p.ret);
        cur.bills.push({ id: name, f: figs(n), date: hitDays.length ? hitDays[hitDays.length - 1].date : '', days: bd });
      }
    }
    for (const k of kids) {
      const by = new Map();
      for (const b of k.bills) {
        for (const p of b.days) {
          const a = by.get(p.date) || { inc: 0, gross: 0, ret: 0, offers: 0 };
          by.set(p.date, { inc: a.inc + p.inc, gross: a.gross + p.gross, ret: a.ret + p.ret, offers: a.offers + p.offers });
        }
      }
      k.days = total.map((t) => ({ date: t.date, ...(by.get(t.date) || { inc: 0, gross: 0, ret: 0, offers: 0 }) }));
    }
    const billed = new Set(kids.map((k) => k.name));
    const lastDay = {};
    for (const p of prev1?.period || []) for (const b of p.breakdown || []) if (val(b.inc_primary)) lastDay[text(b.label)] = String(p.period);
    const lastMonth = {};
    for (const p of prev3?.period || []) for (const b of p.breakdown || []) if (val(b.inc_primary) || val(b.gross_primary)) lastMonth[text(b.label)] = String(p.period);
    const notBilled = (prev3?.rows || [])
      .map((n) => ({ name: text(n.label), sum: val(n.gross_primary) }))
      .filter((k) => known(k.name) && !billed.has(k.name) && k.sum)
      .map((k) => ({
        name: k.name, f: figs({}), days: [], bills: [], notBilled: true,
        avg: k.sum / 3, lastDate: lastDay[k.name] || '', lastMonth: lastMonth[k.name] || '',
      }));
    return withCmp({ level, kids: [...kids, ...notBilled], total: figs(r.totals), today: figs(r.today), days: total });
  }

  // One customer: its bills, each dated by the day it fell on.
  const r = await run({ ...base, group_by: ['INVOICE'], metrics: [...METRICS, 'QTY'], options: { period_data_by: 'INVOICE' } });
  const { total, byKid } = splitPeriod(r.period);
  const dateOf = (id) => {
    const ds = (byKid.get(id) || []).filter((p) => p.inc || p.gross || p.ret);
    return ds.length ? ds[ds.length - 1].date : '';
  };
  const kids = r.rows
    .filter((n) => known(text(n.label)))
    .map((n) => { const id = text(n.label); return { name: id, f: figs(n), date: dateOf(id), days: byKid.get(id) || [] }; });
  return withCmp({ level, kids, total: figs(r.totals), today: figs(r.today), days: total });
}

/* One day's bills for a scope (the today card's peek, 15 Dec 2026) as a tree:
   all teams Team > HQ > bills; a team HQ > bills; an HQ Customer > bills; a
   customer its bills. A bill carries its customer's name. The same HQ can sit
   under two teams, so on all teams it is read team first.
   → { f, bills, kids: [{ name, dim, f, bills, kids }] } */
export async function fetchDay({ date, scope, people = null }) {
  // A manager's pairs (people view) read team first, like all teams; with
  // `people` (the page's SMs / RBMs... and their pairs) always team first, to
  // be put back as Person > Customer > bills (the user, 16 Dec 2026).
  const dims = people?.length || (!scope.customer && !scope.hq && !scope.team) ? ['DEPARTMENT', 'HQ', 'CUSTOMER', 'INVOICE']
    : scope.customer ? ['INVOICE'] : scope.hq ? ['CUSTOMER', 'INVOICE'] : ['HQ', 'CUSTOMER', 'INVOICE'];
  const r = await runScoped({
    date_range: { from_date: date, to_date: date },
    group_by: dims, metrics: METRICS, options: { include_today_totals: false },
  }, scope);
  // A level the peek folds by: everything but the invoice, and the customer
  // only when it is the first level (on an HQ).
  const folds = (d) => dims[d] !== 'INVOICE' && !(dims[d] === 'CUSTOMER' && d > 0);
  const levelOf = (d) => dims.slice(0, d).filter((_, i) => folds(i)).length;
  const root = { name: '', dim: '', f: figs(r.totals), kids: [], bills: [] };
  const stack = [root];
  let cust = '';
  for (const n of r.rows) {
    const d = depth(n), name = text(n.label) || 'Unknown';
    if (dims[d] === 'INVOICE') stack[stack.length - 1].bills.push({ id: name, f: figs(n), customer: cust });
    else if (!folds(d)) cust = name;
    else {
      const node = { name, dim: dims[d], f: figs(n), kids: [], bills: [] };
      stack.length = levelOf(d) + 1;
      stack[stack.length - 1].kids.push(node);
      stack.push(node);
      if (dims[d] === 'CUSTOMER') cust = name;
    }
  }
  if (people?.length) root.kids = byPerson(root, people);
  const tidy = (x) => {
    x.kids.forEach(tidy);
    x.kids.sort((a, b) => b.f.inc - a.f.inc);
    x.bills.sort((a, b) => b.f.inc - a.f.inc);
    x.count = x.bills.length + x.kids.reduce((s2, k) => s2 + k.count, 0);
  };
  tidy(root);
  return root;
}

/* Team > HQ > bills put back as Person > Customer > bills: each person takes
   the HQs of their pairs (a shared HQ shows under each of its BEs). */
const addF = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k] || 0; };
function byPerson(root, people) {
  const hq = new Map();
  for (const t of root.kids) for (const h of t.kids) hq.set(`${t.name}|${h.name}`, h);
  return people.map((p) => {
    const custs = new Map();
    for (const k of p.pairs || []) {
      for (const b of hq.get(k)?.bills || []) {
        const c = custs.get(b.customer) || { name: b.customer, dim: 'CUSTOMER', f: figs({}), kids: [], bills: [] };
        addF(c.f, b.f);
        c.bills.push(b);
        custs.set(b.customer, c);
      }
    }
    const node = { name: p.name, label: p.label, dim: 'PERSON', f: figs({}), kids: [...custs.values()], bills: [] };
    node.kids.forEach((c) => addF(node.f, c.f));
    return node;
  }).filter((n) => n.kids.length);
}

/* What sold: brands (or, with by 'CUSTOMER', customers) for a scope, read
   when the summary's details open. `full`: every figure (a person's peek). */
export async function fetchProducts({ from, to, scope, by = 'BRAND', full = false }) {
  const r = await runScoped({
    date_range: { from_date: from, to_date: to },
    group_by: [by], metrics: full ? [...METRICS, 'QTY'] : ['INC_PRIMARY', 'GROSS_PRIMARY', 'CREDIT_NOTE', 'QTY'],
    options: { include_today_totals: false },
  }, scope);
  // Several reads (a manager's pairs) can name one brand twice: add them up.
  const by2 = new Map();
  for (const n of r.rows) {
    const name = text(n.label);
    if (!known(name)) continue;
    const f = figs(n), a = by2.get(name);
    if (a) for (const k of Object.keys(f)) a.f[k] += f[k]; else by2.set(name, { name, f });
  }
  return [...by2.values()].sort((a, b) => b.f.gross - a.f.gross);
}

/* The products on one bill, read when its card opens: each item with its
   batches (group_by ITEM, BATCH_NO) and every figure the engine has for it --
   qty, gross, the credit-note split (expiry / breakage / return) and offers. */
export async function fetchBillItems({ from, to, scope, bill }) {
  const r = await run({
    date_range: { from_date: from, to_date: to },
    dimension_filters: [...(scope.pairs ? [] : filters(scope)), { dimension: 'INVOICE', operator: 'IN', values: [bill] }],
    group_by: ['ITEM', 'BATCH_NO'], metrics: [...METRICS, 'QTY'],
    options: { include_today_totals: false },
  });
  const items = [];
  for (const n of r.rows) {
    const name = text(n.label);
    if (depth(n) === 0) { if (known(name)) items.push({ name, f: figs(n), batches: [] }); }
    else if (items.length && known(name)) items[items.length - 1].batches.push({ name, qty: val(n.qty) });
  }
  return items.sort((a, b) => Math.abs(b.f.inc) - Math.abs(a.f.inc));
}

/* Where this person starts (the user, 14 Dec 2026): the report is already
   scoped to them, so its shape says it -- one team with one HQ (a BE) opens
   on that HQ's customers, one team with several HQs (an ABM, an RBM) on its
   HQs, and anyone who sees several teams on all teams. */
export function startPath(root) {
  const teams = root?.kids || [];
  if (teams.length !== 1) return [];
  const t = teams[0];
  const hqs = t.subs.filter((h) => known(h.name));
  if (hqs.length === 1) return [t.name, hqs[0].name];
  return [t.name];
}
