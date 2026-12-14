/* Primary table (14 Dec 2026) -- reads for the Report tree, the Pivot and
 * the filter lists, all on the same customReportV2 SALES report the side-bar
 * view reads (token-scoped: each person sees only their own rows).
 *
 * Dimensions are named by the table's own keys (team, hq, ...) and mapped to
 * the report's group-by enums here. Target only exists for a grouping that
 * has Department or HQ in it, and only means something while no customer /
 * product filter is on (the report returns the whole HQ target even then),
 * so it is asked for only in that case. */

import { METRICS, compareRange, depth, figs, known, run, text, val } from '../primary-rail/data';

export const DIMS = {
  team: { g: 'DEPARTMENT', label: 'Team', many: 'Teams' },
  hq: { g: 'HQ', label: 'HQ', many: 'HQs' },
  customer: { g: 'CUSTOMER', label: 'Customer', many: 'Customers' },
  bill: { g: 'INVOICE', label: 'Bill', many: 'Bills' },
  brand: { g: 'BRAND', label: 'Product', many: 'Products' },
  item: { g: 'ITEM', label: 'Item', many: 'Items' },
};

/* Filters: { team: [...], hq: [...], customer: [...], brand: [...] } plus a
   path of { dim, value } from the tree, all as IN filters. */
export function dimFilters(sel = {}, path = []) {
  const by = {};
  for (const [k, vs] of Object.entries(sel)) if (vs?.length) by[k] = [...vs];
  for (const p of path) by[p.dim] = [p.value];
  return Object.entries(by).map(([k, values]) => ({ dimension: DIMS[k].g, operator: 'IN', values }));
}

/* Target is good only while the rows are split by team/HQ and nothing finer
   than an HQ narrows them. */
export const targetOk = (sel = {}, path = []) =>
  !['customer', 'brand', 'item', 'bill'].some((k) => sel[k]?.length || path.some((p) => p.dim === k));

const isoDay = (s) => String(s || '');

/* One level of the tree: the rows of `by` under `path`, each with its
   figures, its day-wise points (for the trend line and the forecast) and
   last period's Inc. Primary to compare with. */
export async function fetchGroup({ from, to, pace, sel, path = [], by, cmp = true }) {
  const dimension_filters = dimFilters(sel, path);
  // The report refuses TARGET_VALUE unless the rows themselves are teams / HQs.
  const withTarget = (by === 'team' || by === 'hq') && targetOk(sel, path);
  const days = by !== 'bill' && by !== 'item';
  const base = { ...(dimension_filters.length ? { dimension_filters } : {}) };
  const c = cmp ? compareRange(from, to, pace) : null;
  const [r, prev] = await Promise.all([
    run({
      ...base,
      date_range: { from_date: from, to_date: to },
      group_by: [DIMS[by].g],
      metrics: [...(withTarget ? ['TARGET_VALUE'] : []), ...METRICS, 'QTY'],
      options: { include_today_totals: false, ...(days ? { period_data_by: DIMS[by].g } : {}) },
    }),
    c ? run({
      ...base,
      date_range: { from_date: c.from_date, to_date: c.to_date },
      group_by: [DIMS[by].g], metrics: ['INC_PRIMARY'], options: { include_today_totals: false },
    }).catch(() => null) : null,
  ]);
  const byKid = new Map();
  for (const p of r.period || []) {
    for (const b of p.breakdown || []) {
      const k = text(b.label);
      if (!byKid.has(k)) byKid.set(k, []);
      byKid.get(k).push({ date: isoDay(p.period), inc: val(b.inc_primary), gross: val(b.gross_primary), ret: val(b.credit_note) });
    }
  }
  const before = new Map((prev?.rows || []).map((n) => [text(n.label), val(n.inc_primary)]));
  const rows = r.rows
    .filter((n) => depth(n) === 0 && known(text(n.label)))
    .map((n) => {
      const name = text(n.label);
      return { name, f: figs(n), days: byKid.get(name) || [], before: before.has(name) ? before.get(name) : null };
    });
  return { rows, cmpLabel: c?.label || '' };
}

/* The band over the table: totals for everything the filters leave in. */
export async function fetchTotals({ from, to, pace, sel }) {
  const dimension_filters = dimFilters(sel);
  const withTarget = targetOk(sel);
  const base = { ...(dimension_filters.length ? { dimension_filters } : {}) };
  const c = compareRange(from, to, pace);
  const [r, prev] = await Promise.all([
    run({
      ...base,
      date_range: { from_date: from, to_date: to },
      // Team + HQ, as the cards read it, so both views show the same target.
      group_by: ['DEPARTMENT', 'HQ'],
      metrics: [...(withTarget ? ['TARGET_VALUE'] : []), ...METRICS, 'QTY'],
      options: { period_data_by: 'DEPARTMENT' },
    }),
    run({ ...base, date_range: { from_date: c.from_date, to_date: c.to_date }, group_by: ['DEPARTMENT'], metrics: ['INC_PRIMARY'], options: { include_today_totals: false } }).catch(() => null),
  ]);
  return {
    f: figs(r.totals),
    today: figs(r.today),
    days: (r.period || []).map((p) => ({ date: isoDay(p.period), inc: val(p.inc_primary), gross: val(p.gross_primary), ret: val(p.credit_note) })),
    before: prev ? val(prev.totals.inc_primary) : null,
    cmpLabel: c.label,
    hasTarget: withTarget,
  };
}

/* What a pivot cell can show. Offers = product + price offer + claim. */
export const VALUES = {
  inc: { label: 'Inc. Primary', metrics: ['INC_PRIMARY'], get: (n) => val(n.inc_primary) },
  gross: { label: 'Gross', metrics: ['GROSS_PRIMARY'], get: (n) => val(n.gross_primary) },
  ret: { label: 'Returns', metrics: ['CREDIT_NOTE'], get: (n) => val(n.credit_note) },
  offers: { label: 'Offers', metrics: ['PROD_OFFER', 'INV_OFFER', 'CLAIM'], get: (n) => val(n.prod_offer) + val(n.inv_offer) + val(n.claim) },
  expired: { label: 'Expiry', metrics: ['EXPIRED'], get: (n) => val(n.expired) },
  breakage: { label: 'Breakage', metrics: ['BREAKAGE'], get: (n) => val(n.breakage) },
  qty: { label: 'Qty', metrics: ['QTY'], get: (n) => val(n.qty), count: true },
};

const MON = (ym) => new Date(`${ym.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const DAY = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/* Rows × columns of one value. Columns are either time (`period`: days,
   weeks or months, by what the report gives back for the range) or a second
   dimension. Wide dimensions keep their 40 largest columns and add the rest
   up as "Others". */
export async function fetchPivot({ from, to, sel, rows: rowDim, cols, value }) {
  const v = VALUES[value];
  const dimension_filters = dimFilters(sel);
  const base = { date_range: { from_date: from, to_date: to }, ...(dimension_filters.length ? { dimension_filters } : {}) };
  const cells = new Map(); // row -> Map(col -> v)
  const put = (r, c, x) => {
    if (!cells.has(r)) cells.set(r, new Map());
    const m = cells.get(r);
    m.set(c, (m.get(c) || 0) + x);
  };
  let colList = [];

  if (cols === 'day' || cols === 'week' || cols === 'month') {
    const r = await run({ ...base, group_by: [DIMS[rowDim].g], metrics: v.metrics, options: { include_today_totals: false, period_data_by: DIMS[rowDim].g } });
    const monthly = (r.period?.[0] && String(r.period[0].period).length <= 7) || cols === 'month';
    const keyOf = (p) => {
      const s = String(p);
      if (monthly) return s.slice(0, 7);
      if (cols === 'week') {
        const d = Number(s.slice(8, 10));
        const w = Math.min(4, Math.floor((d - 1) / 7));
        return `${s.slice(0, 7)}|w${w}`;
      }
      return s;
    };
    const labelOf = (k) => {
      if (k.includes('|w')) {
        const [ym, w] = k.split('|w');
        const a = Number(w) * 7 + 1;
        const end = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
        const b = Number(w) === 4 ? end : a + 6;
        return `${a}–${b} ${MON(ym).split(' ')[0]}`;
      }
      return k.length === 7 ? MON(k) : DAY(k);
    };
    const seen = new Map();
    for (const p of r.period || []) {
      const k = keyOf(p.period);
      if (!seen.has(k)) seen.set(k, labelOf(k));
      for (const b of p.breakdown || []) {
        const name = text(b.label);
        if (known(name)) put(name, k, v.get(b));
      }
    }
    colList = [...seen.entries()].map(([key, label]) => ({ key, label }));
    for (const n of r.rows) { const name = text(n.label); if (depth(n) === 0 && known(name) && !cells.has(name)) cells.set(name, new Map()); }
    return finish(cells, colList, val(v.get(r.totals)));
  }

  const r = await run({ ...base, group_by: [DIMS[rowDim].g, DIMS[cols].g], metrics: v.metrics, options: { include_today_totals: false } });
  let cur = null;
  const colTot = new Map();
  for (const n of r.rows) {
    const name = text(n.label);
    if (depth(n) === 0) { cur = known(name) ? name : null; if (cur && !cells.has(cur)) cells.set(cur, new Map()); continue; }
    if (!cur || !known(name)) continue;
    const x = v.get(n);
    put(cur, name, x);
    colTot.set(name, (colTot.get(name) || 0) + x);
  }
  const ranked = [...colTot.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k]) => k);
  const keep = new Set(ranked.slice(0, 40));
  if (ranked.length > 40) {
    for (const m of cells.values()) {
      let other = 0;
      for (const [k, x] of [...m.entries()]) if (!keep.has(k)) { other += x; m.delete(k); }
      if (other) m.set('__others', other);
    }
  }
  colList = ranked.slice(0, 40).map((k) => ({ key: k, label: k }));
  if (ranked.length > 40) colList.push({ key: '__others', label: `Others (${ranked.length - 40})` });
  return finish(cells, colList, v.get(r.totals));
}

function finish(cells, cols, grand) {
  const rows = [...cells.entries()].map(([name, m]) => {
    let total = 0;
    for (const x of m.values()) total += x;
    return { name, cells: m, total };
  });
  const colTotals = new Map(cols.map((c) => [c.key, rows.reduce((s, r) => s + (r.cells.get(c.key) || 0), 0)]));
  return { rows, cols, colTotals, grand: Number(grand) || rows.reduce((s, r) => s + r.total, 0) };
}

/* Choices for the filter panel: teams and their HQs in one read, then the
   customers and products left once the team / HQ picks are applied. */
export async function fetchFilterLists({ from, to, sel }) {
  const date_range = { from_date: from, to_date: to };
  const place = dimFilters({ team: sel.team, hq: sel.hq });
  const opt = { include_total_row: false, include_today_totals: false };
  const [org, cust, brand] = await Promise.all([
    run({ date_range, group_by: ['DEPARTMENT', 'HQ'], metrics: ['GROSS_PRIMARY'], options: opt }),
    run({ date_range, ...(place.length ? { dimension_filters: place } : {}), group_by: ['CUSTOMER'], metrics: ['GROSS_PRIMARY'], options: opt }),
    run({ date_range, ...(place.length ? { dimension_filters: place } : {}), group_by: ['BRAND'], metrics: ['GROSS_PRIMARY'], options: opt }),
  ]);
  const teams = [];
  const hqs = new Map(); // hq -> team
  let t = '';
  for (const n of org.rows) {
    const name = text(n.label);
    if (depth(n) === 0) { t = name; if (known(name)) teams.push(name); } else if (known(name) && known(t)) {
      if (!sel.team?.length || sel.team.includes(t)) hqs.set(name, hqs.has(name) ? `${hqs.get(name)}, ${t}` : t);
    }
  }
  const names = (r) => r.rows.map((n) => text(n.label)).filter(known).sort((a, b) => a.localeCompare(b));
  return {
    team: teams.sort((a, b) => a.localeCompare(b)),
    hq: [...hqs.keys()].sort((a, b) => a.localeCompare(b)),
    customer: names(cust),
    brand: names(brand),
  };
}
