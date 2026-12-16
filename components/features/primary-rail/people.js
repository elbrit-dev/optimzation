/* Primary "By employee" (16 Dec 2026): SM › RBM › ABM › BE › Customer › Bill.

   The Sales report has no person dimension, so the people come from the seat
   tree (Role Profile.parent_role_profile; who sits in a seat from Employee
   .custom_role_profile -- never reports_to) and the money from the report's
   (department, HQ) pairs: every seat stands for its own Role Profile
   department + territory, and a manager for every pair in their subtree.
   Each pair is counted once in a manager's total; several BEs on one HQ
   (a pool) each show that whole HQ, marked "Shared HQ".

   One read per period serves every people page: the pairs (DEPARTMENT, HQ)
   with targets, one call per department for each HQ's day-wise split, and
   the comparison period by pair. From a BE down it is the team view's own
   reads (customers, bills) on that BE's pair. */

import { ERP_GRAPHQL_URL, getToken } from '../../../lib/erp/client';
import { METRICS, compareRange, depth, fetchLevel, figs, known, run, text, val } from './data';
import { todayISO } from './format';

/* ---- the seats ---- */

const restBase = () => ERP_GRAPHQL_URL.replace(/\/api\/method\/graphql\/?$/i, '');
async function restList(doctype, fields, filters) {
  const q = new URLSearchParams({ limit_page_length: '5000', fields: JSON.stringify(fields) });
  if (filters) q.set('filters', JSON.stringify(filters));
  const res = await fetch(`${restBase()}/api/resource/${encodeURIComponent(doctype)}?${q}`, { headers: { Authorization: getToken() || '' } });
  if (!res.ok) throw new Error(`Could not read ${doctype} (HTTP ${res.status})`);
  return (await res.json())?.data || [];
}

/* Seat code → level: SM 0, RBM 1, ABM 2, BE 3. SRBM sits between SM and RBM
   on a few branches and is walked through; GM / Sales are above. */
const LEVEL_OF = { SM: 0, ZSM: 0, RBM: 1, ABM: 2, KAM: 2, BE: 3, KAE: 3 };
export const gradeOf = (seat) => String(seat || '').split('-')[0].replace(/\d+$/, '').toUpperCase();
const lvOf = (seat) => LEVEL_OF[seat.grade] ?? null;
const pk = (dept, hq) => `${dept}|${hq}`;

let seatsMemo = { tok: null, p: null };
function loadSeats() {
  const tok = getToken();
  if (seatsMemo.tok === tok && seatsMemo.p) return seatsMemo.p;
  const p = Promise.all([
    restList('Role Profile', ['name', 'parent_role_profile', 'custom_department', 'custom_territory']),
    restList('Employee', ['employee_name', 'custom_role_profile'], [['status', '=', 'Active']]),
  ]).then(([rps, emps]) => {
    const by = new Map();
    for (const r of rps) {
      by.set(r.name, {
        name: r.name, parent: r.parent_role_profile || '', grade: gradeOf(r.name),
        pair: r.custom_department && r.custom_territory ? pk(r.custom_department, r.custom_territory) : '',
        dept: r.custom_department || '', hq: r.custom_territory || '', holders: [], kids: [],
      });
    }
    for (const e of emps) {
      const s = by.get(e.custom_role_profile);
      const nm = String(e.employee_name || '').trim();
      if (s && nm && !/^vacant/i.test(nm)) s.holders.push(nm);
    }
    const tops = [];
    for (const s of by.values()) {
      const up = by.get(s.parent);
      if (up && up !== s) up.kids.push(s); else tops.push(s);
    }
    return { by, tops };
  });
  p.catch(() => { if (seatsMemo.p === p) seatsMemo = { tok: null, p: null }; });
  seatsMemo = { tok, p };
  return p;
}

/* ---- the money, by (department, HQ) ---- */

const PAIR_METRICS = ['TARGET_VALUE', ...METRICS, 'QTY'];
const offersOf = (n) => val(n.prod_offer) + val(n.inv_offer) + val(n.claim);
const point = (date, n) => ({ date, inc: val(n.inc_primary), gross: val(n.gross_primary), ret: val(n.credit_note), offers: offersOf(n) });

/* Which report the people view reads (16 Dec 2026): Sales here; Secondary
   passes its own as env.src (same shape: id, run, metrics, figs, cmp metric,
   and the customers / items read on one pair). */
const SALES = {
  id: 's', run, metrics: PAIR_METRICS, figs, point, cmp: ['INC_PRIMARY', 'inc_primary'],
  customers: (env, scope) => fetchLevel({ from: env.from, to: env.to, scope, live: env.pace.live, pace: env.pace }),
};
const srcOf = (env) => env?.src || SALES;

const pairsMemo = new Map();
function loadPairs(env) {
  const { from, to, pace } = env;
  const src = srcOf(env);
  const { run, figs } = src;
  const key = `${src.id}|${getToken()}|${from}|${to}`;
  const hit = pairsMemo.get(key);
  if (hit && Date.now() - hit.at < 30e3) return hit.p;
  const date_range = { from_date: from, to_date: to };
  const p = (async () => {
    const cmpR = compareRange(from, to, pace);
    const [root, cmp] = await Promise.all([
      run({ date_range, group_by: ['DEPARTMENT', 'HQ'], metrics: src.metrics, options: { period_data_by: 'DEPARTMENT' } }),
      run({ date_range: { from_date: cmpR.from_date, to_date: cmpR.to_date }, group_by: ['DEPARTMENT', 'HQ'], metrics: [src.cmp[0]], options: { include_today_totals: false } }).catch(() => null),
    ]);
    const pairs = new Map();
    const hqsOf = new Map();
    let dept = '';
    for (const n of root.rows) {
      const name = text(n.label);
      if (depth(n) === 0) { dept = name; continue; }
      pairs.set(pk(dept, name), { dept, hq: name, f: figs(n), days: [] });
      if (!hqsOf.has(dept)) hqsOf.set(dept, new Set());
      hqsOf.get(dept).add(name);
    }
    // Each department's HQs day by day (the report splits by one dimension only).
    await Promise.all([...hqsOf.keys()].filter(known).map(async (d) => {
      const r = await run({ date_range, dimension_filters: [{ dimension: 'DEPARTMENT', operator: 'IN', values: [d] }], group_by: ['HQ'], metrics: src.metrics, options: { period_data_by: 'HQ', include_today_totals: false } });
      for (const per of r.period) {
        for (const b of per.breakdown || []) pairs.get(pk(d, text(b.label)))?.days.push(src.point(String(per.period || ''), b));
      }
    }));
    const cmpBy = {};
    let cd = '';
    for (const n of cmp?.rows || []) {
      if (depth(n) === 0) cd = text(n.label); else cmpBy[pk(cd, text(n.label))] = val(n[src.cmp[1]]);
    }
    return {
      pairs, hqsOf,
      figs, total: figs(root.totals), today: figs(root.today || {}),
      days: root.period.map((x) => src.point(String(x.period || ''), x)),
      cmp: cmp ? { label: cmpR.label, total: val(cmp.totals[src.cmp[1]]), by: cmpBy } : null,
    };
  })();
  p.catch(() => pairsMemo.delete(key));
  pairsMemo.set(key, { at: Date.now(), p });
  return p;
}

/* ---- the tree with the money on it ---- */

/* The seats under `cands` that sit on level `lv`: walked through seats above
   it (SRBM, GM), stopping at the first on the level. Seats found BELOW it
   first (an RBM with a BE straight under it) are gathered into one "No ABM"
   group, so nobody drops out. */
function resolve(cands, lv) {
  const found = [], orphans = [];
  const walk = (list) => {
    for (const s of list) {
      const l = lvOf(s);
      if (l === lv) found.push(s);
      else if (l != null && l > lv) orphans.push(s);
      else walk(s.kids);
    }
  };
  walk(cands);
  return { found, orphans };
}

const NO = ['No SM', 'No RBM', 'No ABM', 'No BE'];

/* A node = a seat (or a group of orphans) and the pairs in its subtree that
   have sales or a target this period. */
function nodesAt(tree, cands, lv, parentKey) {
  const pairsOf = (s, acc = new Set()) => {
    if (s.pair && tree.pairs.has(s.pair)) acc.add(s.pair);
    s.kids.forEach((k) => pairsOf(k, acc));
    return acc;
  };
  const { found, orphans } = resolve(cands, lv);
  const out = found.map((s) => ({ key: s.name, seat: s, cands: s.kids, pairs: pairsOf(s) }));
  if (orphans.length) {
    const acc = new Set();
    orphans.forEach((o) => pairsOf(o, acc));
    out.push({ key: `${parentKey || ''}~${lv}`, seat: null, cands: orphans, pairs: acc, label: NO[lv] });
  }
  return out.filter((n) => n.pairs.size);
}

/* Who a node is, for its card and the path. Every page carries the names
   and scopes of its path and its people (`reg`), registered whenever the
   page is used -- a page shown from the session cache never ran its read. */
const NAMES = new Map();
export const personName = (key) => NAMES.get(key) || key;
export function registerPeople(data, env) {
  if (!data?.reg) return;
  for (const [k, v] of Object.entries(data.reg.names || {})) NAMES.set(k, v);
  for (const [k, v] of Object.entries(data.reg.scopes || {})) SCOPES.set(`${srcOf(env).id}|${env.from}|${env.to}|${k}`, v);
}
function labelOf(n) {
  if (!n.seat) return n.label;
  return n.seat.holders.length ? n.seat.holders.join(', ') : `Vacant · ${n.seat.name}`;
}

/* Any day / month point: every number but the date added up. */
const blank = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, k === 'date' ? v : 0]));
function sumPairs(keys, data) {
  const f = data.figs({});
  const by = new Map();
  let cmp = 0;
  for (const k of keys) {
    const p = data.pairs.get(k);
    if (!p) continue;
    for (const m of Object.keys(f)) f[m] += p.f[m] || 0;
    for (const d of p.days) {
      const a = by.get(d.date) || blank(d);
      for (const m of Object.keys(d)) if (m !== 'date') a[m] = (a[m] || 0) + (Number(d[m]) || 0);
      by.set(d.date, a);
    }
    cmp += data.cmp?.by?.[k] || 0;
  }
  const days = data.days.map((d) => by.get(d.date) || blank(d));
  return { f, days, cmp };
}

/* The scope a path stands for, for the reads cards make themselves (the
   summary's products, today's bills, a bill's items): a manager = their
   pairs; a BE (and below) = their one pair. `whole` = departments the pairs
   cover entirely, so those read by department alone. */
const SCOPES = new Map();
export function peopleScope(env, path) {
  if (!path.length) return {};
  const s = SCOPES.get(`${srcOf(env).id}|${env.from}|${env.to}|${path.slice(0, 4).join('|')}`);
  if (!s) return { pairs: [] };
  return path.length > 4 ? { ...s, customer: path[4] } : s;
}
function scopeFor(keys, data) {
  const pairs = [...keys].map((k) => data.pairs.get(k)).filter(Boolean).map((p) => [p.dept, p.hq]);
  if (pairs.length === 1) return { team: pairs[0][0], hq: pairs[0][1] };
  const byDept = new Map();
  for (const [d, h] of pairs) { if (!byDept.has(d)) byDept.set(d, new Set()); byDept.get(d).add(h); }
  const whole = [...byDept].filter(([d, hs]) => hs.size === (data.hqsOf.get(d)?.size || 0)).map(([d]) => d);
  return { pairs, whole };
}

/* Walk the path down the tree: the node for each step, its name and scope
   put in `reg`. */
function walkPath(tree, data, path, reg) {
  let cands = tree.tops;
  let node = null;
  for (let lv = 0; lv < path.length; lv += 1) {
    node = nodesAt({ ...tree, pairs: data.pairs }, cands, lv, node?.key).find((n) => n.key === path[lv]);
    if (!node) throw new Error('Not found in this period');
    if (reg) put(reg, node, path.slice(0, lv + 1), data);
    cands = node.cands;
  }
  return node;
}
const newReg = () => ({ names: {}, scopes: {} });
function put(reg, n, pathTo, data) {
  reg.names[n.key] = labelOf(n);
  reg.scopes[pathTo.join('|')] = scopeFor(n.pairs, data);
}

/* A people page (levels 0–3): the kids on the next level, each with its own
   next level (`subs`) for the card's rows. */
export async function fetchPeopleLevel(path, env) {
  const [tree, data] = await Promise.all([loadSeats(), loadPairs(env)]);
  const t = { ...tree, pairs: data.pairs };
  const reg = newReg();
  const here = path.length ? walkPath(tree, data, path, reg) : null;
  const lv = path.length;
  // Seats per pair (BE level): a pair under two BEs is a shared HQ.
  const bePairs = new Map();
  if (lv === 3) {
    for (const s of tree.by.values()) if (lvOf(s) === 3 && s.pair) bePairs.set(s.pair, (bePairs.get(s.pair) || 0) + 1);
  }
  const make = (n, at, pathTo) => {
    const label = labelOf(n);
    put(reg, n, pathTo, data);
    const { f, days, cmp } = sumPairs(n.pairs, data);
    const one = n.pairs.size === 1 ? data.pairs.get([...n.pairs][0]) : null;
    return {
      name: n.key, label, grade: n.seat?.grade || '', seat: n.seat?.name || '', level: at,
      f, days, cmp, nPairs: n.pairs.size, pairs: [...n.pairs],
      dept: one?.dept || '', hq: one?.hq || '',
      hqs: new Set([...n.pairs].map((k) => data.pairs.get(k)?.hq)).size,
      teams: [...new Set([...n.pairs].map((k) => data.pairs.get(k)?.dept))],
      shared: at === 3 && !!one && (bePairs.get(pk(one.dept, one.hq)) || 0) > 1,
    };
  };
  const kidsN = nodesAt(t, here ? here.cands : tree.tops, lv, here?.key);
  const kids = kidsN.map((n) => {
    const k = make(n, lv, [...path, n.key]);
    if (lv < 3) k.subs = nodesAt(t, n.cands, lv + 1, n.key).map((s) => make(s, lv + 1, [...path, n.key, s.key]));
    return k;
  });
  // Money on a pair no seat in view covers (Unknown) only shows in the total.
  let total, days, cmpTotal, today;
  if (here) {
    const s = sumPairs(here.pairs, data);
    total = s.f; days = s.days; cmpTotal = s.cmp;
    today = days.find((d) => d.date === todayISO()) || data.figs({});
  } else {
    total = data.total; days = data.days; cmpTotal = data.cmp?.total; today = data.today;
  }
  const out = {
    level: ['sms', 'rbms', 'abms', 'bes'][lv], kids, total, today, days, reg,
    cmp: data.cmp ? { label: data.cmp.label, total: cmpTotal, by: Object.fromEntries(kids.map((k) => [k.name, k.cmp])) } : null,
  };
  // Where a person starts: down every level that has just one person on it.
  if (!path.length) {
    const start = [];
    let cands = tree.tops, at = null;
    for (let l = 0; l < 4; l += 1) {
      const ns = nodesAt(t, cands, l, at?.key);
      if (ns.length !== 1) break;
      at = ns[0];
      start.push(at.key);
      put(reg, at, start, data);
      cands = at.cands;
    }
    out.start = start;
  }
  registerPeople(out, env);
  return out;
}

/* A BE's customers (level 4) and a customer's bills (level 5): the team
   view's reads on the BE's pair. */
export async function fetchPeopleCustomers(path, env) {
  const [tree, data] = await Promise.all([loadSeats(), loadPairs(env)]);
  const reg = newReg();
  const be = walkPath(tree, data, path.slice(0, 4), reg);
  const p = data.pairs.get([...be.pairs][0]);
  const scope = { team: p.dept, hq: p.hq, ...(path[4] ? { customer: path[4] } : {}) };
  const page = await srcOf(env).customers(env, scope);
  // The customers page has no target of its own: the HQ's.
  registerPeople({ reg }, env);
  return { ...page, reg, total: path.length === 4 && !page.total.target ? { ...page.total, target: p.f.target } : page.total };
}
