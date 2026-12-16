/* Secondary side-bar view: the ERP reads (16 Dec 2026, from Primary's).

   One customReportV2 SECONDARY call per level, as the signed-in person (the
   engine scopes Department / HQ by their User Permissions, as for Sales):

     scope {}                    group_by DEPARTMENT, HQ    → teams (+ their HQs)
     scope {team}                group_by HQ                → HQs of that team
     scope {team, hq}            group_by CUSTOMER, ITEM    → customers (+ items)
     scope {team, hq, customer}  group_by ITEM              → that customer's items

   Secondary is entered once a month per stockist, so the split is by month
   (only with more than one month picked). Targets come with Department / HQ
   only; a customers page takes its HQ's. */

import { erpGql } from '../../../lib/erp/client';
import { compareRange, runScopedWith } from '../primary-rail/data';

const QUERY = `query SecondaryRail($input: CustomReportV2Input!) {
  customReportV2(input: $input) { report_meta edges { node } }
}`;

const val = (v) => (v && typeof v === 'object' ? Number(v.value) || 0 : Number(v) || 0);
const text = (v) => String(v && typeof v === 'object' ? v.value ?? v.repr ?? '' : v ?? '').trim();
const depth = (n) => Number(n.indent ?? n.level ?? 0);
const known = (s) => !!s && s !== 'Unknown';

const BASE = ['SALES_QTY', 'SALES_VALUE', 'CLOSING_QTY', 'CLOSING_BALANCE'];
const UNIT = [...BASE, 'TARGET_VALUE', 'INC_PRIMARY'];

/* `inc` is the secondary sales value (so the target, status and bar work as
   on Primary); `prim` the inc. primary of the same scope. */
export function figs(n = {}) {
  return {
    inc: val(n.sales_value),
    qty: val(n.sales_qty),
    cval: val(n.closing_balance),
    cqty: val(n.closing_qty),
    target: val(n.target_value),
    prim: val(n.inc_primary),
  };
}
const zero = () => figs({});

export async function run(input) {
  const data = await erpGql(QUERY, {
    input: { report: 'SECONDARY', limit: 0, ...input, options: { include_total_row: true, ...input.options } },
  });
  const r = data?.customReportV2 || {};
  const cols = r.report_meta?.[0]?.columns ?? [];
  const meta = cols.find((c) => c.fieldname === '_meta') || {};
  const rows = (r.edges || []).map((e) => e.node).filter((n) => n && !n._is_total_row);
  return { rows, totals: meta.meta_totals || {}, today: {}, period: meta.meta_period_data?.data || [] };
}

const filters = (scope) => [
  scope.team && { dimension: 'DEPARTMENT', operator: 'IN', values: [scope.team] },
  scope.hq && { dimension: 'HQ', operator: 'IN', values: [scope.hq] },
  scope.customer && { dimension: 'CUSTOMER', operator: 'IN', values: [scope.customer] },
].filter(Boolean);

export const scopeOf = (path) => ({ ...(path[0] ? { team: path[0] } : {}), ...(path[1] ? { hq: path[1] } : {}), ...(path[2] ? { customer: path[2] } : {}) });
const levelOf = (scope) => (scope.customer ? 'items' : scope.hq ? 'customers' : scope.team ? 'hqs' : 'teams');

/* Month points for the scope and per child (label → points). */
function splitPeriod(period) {
  const total = [];
  const byKid = new Map();
  for (const p of period) {
    const date = String(p.period || '');
    total.push({ date, ...figs(p) });
    for (const b of p.breakdown || []) {
      const k = text(b.label);
      if (!byKid.has(k)) byKid.set(k, []);
      byKid.get(k).push({ date, ...figs(b) });
    }
  }
  return { total, byKid };
}

/* The month(s) before, same grouping, sales value only: the growth tag. */
async function fetchCompare(cmp, scope, level) {
  const group_by = level === 'teams' ? ['DEPARTMENT', 'HQ'] : level === 'hqs' ? ['HQ'] : level === 'customers' ? ['CUSTOMER'] : ['ITEM'];
  const f = filters(scope);
  const r = await run({
    date_range: { from_date: cmp.from_date, to_date: cmp.to_date },
    ...(f.length ? { dimension_filters: f } : {}),
    group_by, metrics: ['SALES_VALUE'],
  });
  const by = {};
  let dept = '';
  for (const n of r.rows) {
    const name = text(n.label);
    if (depth(n) === 0) { dept = name; by[name] = val(n.sales_value); } else by[`${dept}|${name}`] = val(n.sales_value);
  }
  return { label: cmp.label, total: val(r.totals.sales_value), by };
}

const hasAny = (f) => !!(f.inc || f.qty || f.cval || f.cqty);

export async function fetchLevel({ from, to, scope }) {
  const level = levelOf(scope);
  const cmpP = fetchCompare(compareRange(from, to, null), scope, level).catch(() => null);
  const withCmp = async (out) => ({ ...out, cmp: await cmpP });
  const f = filters(scope);
  const base = { date_range: { from_date: from, to_date: to }, ...(f.length ? { dimension_filters: f } : {}) };

  if (level === 'teams' || level === 'hqs') {
    const r = await run({
      ...base,
      group_by: level === 'teams' ? ['DEPARTMENT', 'HQ'] : ['HQ'],
      metrics: UNIT,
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
    return withCmp({ level, kids: kids.filter(Boolean), total: figs(r.totals), days: total });
  }

  if (level === 'customers') {
    const r = await run({ ...base, group_by: ['CUSTOMER', 'ITEM'], metrics: BASE, options: { period_data_by: 'CUSTOMER' } });
    const { total, byKid } = splitPeriod(r.period);
    const kids = [];
    let cur = null;
    for (const n of r.rows) {
      const name = text(n.label);
      if (depth(n) === 0) {
        cur = known(name) ? { name, f: figs(n), days: byKid.get(name) || [], items: [] } : null;
        if (cur) kids.push(cur);
      } else if (cur && known(name)) {
        const fi = figs(n);
        if (hasAny(fi)) cur.items.push({ name, f: fi });
      }
    }
    for (const k of kids) k.items.sort((a, b) => b.f.inc - a.f.inc || b.f.cval - a.f.cval);
    return withCmp({ level, kids, total: figs(r.totals), days: total });
  }

  // One customer: its items.
  const r = await run({ ...base, group_by: ['ITEM'], metrics: BASE, options: { period_data_by: 'ITEM' } });
  const { total, byKid } = splitPeriod(r.period);
  const kids = r.rows
    .map((n) => ({ name: text(n.label), f: figs(n) }))
    .filter((k) => known(k.name) && hasAny(k.f))
    .map((k) => ({ ...k, days: byKid.get(k.name) || [] }));
  return withCmp({ level, kids, total: figs(r.totals), days: total });
}

/* Where this person starts: as Primary (one team, one HQ → that HQ). */
export function startPath(root) {
  const teams = root?.kids || [];
  if (teams.length !== 1) return [];
  const t = teams[0];
  if (t.subs.length === 1) return [t.name, t.subs[0].name];
  return [t.name];
}

export { zero };

/* The people view's source (../primary-rail/people.js reads env.src). */
export const SEC_SRC = {
  id: 'sec', run, metrics: UNIT, figs,
  point: (date, n) => ({ date, ...figs(n) }),
  cmp: ['SALES_VALUE', 'sales_value'],
  customers: (env, scope) => fetchLevel({ from: env.from, to: env.to, scope }),
};

/* A manager's customers (their pairs) for a person's peek, by sales. */
export async function fetchCustomersFor({ from, to, scope }) {
  const r = await runScopedWith(run, { date_range: { from_date: from, to_date: to }, group_by: ['CUSTOMER'], metrics: BASE }, scope);
  const by = new Map();
  for (const n of r.rows) {
    const name = text(n.label);
    if (!known(name)) continue;
    const f = figs(n), a = by.get(name);
    if (a) for (const k of Object.keys(f)) a.f[k] += f[k]; else by.set(name, { name, f });
  }
  return [...by.values()].filter((c) => hasAny(c.f)).sort((a, b) => b.f.inc - a.f.inc);
}

/* The trend (16 Dec 2026): the 6 months to the period's last month, for the
   charts. Totals per month only; the target only where the read groups by HQ
   (a customer has none). → [{ date: 'YYYY-MM', ...figs }] */
const trendMemo = new Map();
export function fetchTrend({ to, scope }) {
  const d = new Date(`${to}T00:00:00`);
  const pad = (n) => String(n).padStart(2, '0');
  const start = new Date(d.getFullYear(), d.getMonth() - 5, 1);
  const from_date = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const to_date = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
  const key = `${from_date}|${to_date}|${JSON.stringify(scope)}`;
  const hit = trendMemo.get(key);
  if (hit && Date.now() - hit.at < 60e3) return hit.p;
  const cust = !!scope.customer;
  const input = {
    date_range: { from_date, to_date },
    group_by: [cust ? 'CUSTOMER' : 'HQ'], metrics: cust ? BASE : UNIT,
    options: { period_data_by: cust ? 'CUSTOMER' : 'HQ' },
  };
  const p = (scope.pairs ? runScopedWith(run, input, scope) : run({ ...input, ...(filters(scope).length ? { dimension_filters: filters(scope) } : {}) }))
    .then((r) => r.period.map((x) => ({ date: String(x.period || '').slice(0, 7), ...figs(x) })).sort((a, b) => a.date.localeCompare(b.date)));
  p.catch(() => trendMemo.delete(key));
  trendMemo.set(key, { at: Date.now(), p });
  return p;
}
