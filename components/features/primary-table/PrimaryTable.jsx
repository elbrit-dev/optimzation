/* Primary -- Table view (14 Dec 2026), replacing the old three SmartDataTables.
 *
 *   Band      one line of totals for whatever the filters leave in: Inc.
 *             Primary, target, achieved against pace, to bill, month-end,
 *             against the same days last month, gross, returns, offers.
 *   Report    a tree grid. Rows follow a chosen path (Team › HQ › Customer ›
 *             Bill › Item, Customer first, or Product first); each level is
 *             read when its row is opened. Sticky header, sticky name column,
 *             sort on any column (within each level), a column chooser,
 *             a trend line per row, totals at the foot.
 *   Pivot     any rows × days / weeks / months or a second dimension, for one
 *             value, shaded by size (green, red only for negatives), with row
 *             and column totals.
 *   Filters   team, HQ, customer, product: one panel, applied to all three.
 *   ₹         short (₹1.2 L) / lakhs / full rupees; Excel export of the view.
 *
 * The month comes from the page header (shared with the Cards view). */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRailHeight } from '../primary-rail/PrimaryRail';
import { forecastOf, growthOf, growthText, paceOf, pctText, short, shortTeam, statusOf, todayISO } from '../primary-rail/format';
import { DIMS, VALUES, fetchFilterLists, fetchGroup, fetchPivot, fetchTotals } from './data';
import sty from './PrimaryTable.module.css';

const RED = '#dc2626', GREEN = '#16a34a';
const ratio = (f) => (f.target ? f.inc / f.target : null);
const hqLabel = (s) => String(s || '').replace(/^HQ[-\s]+/i, '');
const nameFor = (dim, s) => (dim === 'team' ? shortTeam(s) : dim === 'hq' ? hqLabel(s) : s);

const PATHS = {
  org: { label: 'Team › HQ › Customer › Bill', dims: ['team', 'hq', 'customer', 'bill', 'item'] },
  orgProd: { label: 'Team › HQ › Product › Item', dims: ['team', 'hq', 'brand', 'item'] },
  cust: { label: 'Customer › Bill › Item', dims: ['customer', 'bill', 'item'] },
  prod: { label: 'Product › Item › Customer', dims: ['brand', 'item', 'customer'] },
};

/* ---- number formats --------------------------------------------------- */
const MINUS = '−';
function money(v, fmt) {
  const n = Number(v) || 0;
  if (fmt === 'lakh') return `${n < 0 ? MINUS : ''}${(Math.abs(n) / 1e5).toFixed(2)}`;
  if (fmt === 'full') return `${n < 0 ? MINUS : ''}${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  return short(n);
}
const count = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });

/* ---- columns of the report ----------------------------------------------- */
const COLS = [
  { k: 'inc', label: 'Inc. Primary', def: true, get: (r) => r.f.inc, strong: true },
  { k: 'ach', label: 'Achieved', w: 116, def: true, kind: 'ach', get: (r) => ratio(r.f) },
  { k: 'target', label: 'Target', def: true, get: (r) => (r.f.target || null) },
  { k: 'toBill', label: 'To bill', def: true, get: (r) => (r.f.target ? Math.max(0, r.f.target - r.f.inc) : null) },
  { k: 'vs', label: 'vs last', def: true, kind: 'growth', get: (r) => growthOf(r.f.inc, r.before) },
  { k: 'fc', label: 'Month-end', def: true, get: (r, pace) => forecastOf(r.f.inc, r.days, pace)?.end ?? null },
  { k: 'trend', label: 'Trend', w: 76, def: true, kind: 'trend' },
  { k: 'gross', label: 'Gross', def: true, get: (r) => r.f.gross },
  { k: 'ret', label: 'Returns', def: true, get: (r) => r.f.ret },
  { k: 'offers', label: 'Offers', def: true, get: (r) => r.f.offers },
  { k: 'expired', label: 'Expiry', get: (r) => r.f.expired },
  { k: 'salesReturn', label: 'Sales return', get: (r) => r.f.salesReturn },
  { k: 'breakage', label: 'Breakage', get: (r) => r.f.breakage },
  { k: 'claim', label: 'Claim', get: (r) => r.f.claim },
  { k: 'prodOffer', label: 'Prod offer', get: (r) => r.f.prodOffer },
  { k: 'invOffer', label: 'Price offer', get: (r) => r.f.invOffer },
  { k: 'net', label: 'Net', get: (r) => r.f.net },
  { k: 'qty', label: 'Qty', kind: 'count', get: (r) => r.f.qty },
];
const COL_KEY = 'pt.cols.v2';
const defCols = () => COLS.filter((c) => c.def).map((c) => c.k);

function usePersist(key, init) {
  const [v, setV] = useState(init);
  useEffect(() => {
    try { const s = localStorage.getItem(key); if (s != null) setV(JSON.parse(s)); } catch { /* keep default */ }
  }, [key]);
  const set = useCallback((x) => {
    setV((old) => {
      const nv = typeof x === 'function' ? x(old) : x;
      try { localStorage.setItem(key, JSON.stringify(nv)); } catch { /* not kept */ }
      return nv;
    });
  }, [key]);
  return [v, set];
}

/* ---- little pieces --------------------------------------------------------- */

function Spark({ days, today }) {
  const pts = (days || []).filter((d) => !today || d.date <= today);
  if (pts.length < 2 || !pts.some((d) => d.inc)) return <span className={sty.dash}>—</span>;
  const max = Math.max(1, ...pts.map((d) => Math.abs(d.inc)));
  const W = 64, H = 18, bw = W / pts.length;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={sty.spark} aria-hidden="true">
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#eef0f3" />
      {pts.map((d, i) => {
        const h = Math.max(d.inc ? 1 : 0, (Math.abs(d.inc) / max) * (H / 2 - 1));
        return <rect key={d.date} x={i * bw + 0.3} width={Math.max(0.8, bw - 0.6)} y={d.inc >= 0 ? H / 2 - h : H / 2} height={h} fill={d.inc >= 0 ? '#4ade80' : '#f87171'} rx="0.5" />;
      })}
    </svg>
  );
}

function Ach({ f, pace }) {
  const r = ratio(f);
  if (r == null) return <span className={sty.dash}>—</span>;
  const s = statusOf(f, pace);
  return (
    <span className={sty.ach}>
      <span className={sty.achTrack}>
        <span className={sty.achFill} style={{ width: `${Math.max(0, Math.min(1, r)) * 100}%` }} />
        {pace.live && <span className={sty.achPace} style={{ left: `${pace.frac * 100}%` }} />}
      </span>
      <b style={{ color: r < 0 ? RED : s?.k === 'ahead' ? GREEN : undefined }}>{pctText(r)}</b>
    </span>
  );
}

function Growth({ g }) {
  if (g == null) return <span className={sty.dash}>—</span>;
  return <span className={sty.growth} data-up={g >= 0 ? '1' : '0'}>{growthText(g)}</span>;
}

function Caret({ open }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .12s' }}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
const Icon = ({ d, size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8z" />,
  cols: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" /></>,
  down: <><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  expand: <><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>,
};

/* ---- band ------------------------------------------------------------------ */

function Band({ tot, pace, fmt }) {
  if (!tot) return <div className={sty.band}><span className={sty.skel} style={{ height: 42, flex: 1 }} /></div>;
  const f = tot.f;
  const r = tot.hasTarget ? ratio(f) : null;
  const s = tot.hasTarget ? statusOf(f, pace) : null;
  const fc = forecastOf(f.inc, tot.days, pace);
  const g = growthOf(f.inc, tot.before);
  const items = [
    { k: 'Inc. Primary', v: money(f.inc, fmt), big: true, c: f.inc < 0 ? RED : undefined },
    tot.hasTarget && f.target ? { k: 'Target', v: money(f.target, fmt) } : null,
    r != null ? { k: 'Achieved', v: pctText(r), sub: pace.live ? `pace ${pctText(pace.frac)}` : s?.t, c: s?.c } : null,
    tot.hasTarget && f.target ? { k: 'To bill', v: f.target > f.inc ? money(f.target - f.inc, fmt) : 'Met', c: f.target > f.inc ? undefined : GREEN } : null,
    fc ? { k: 'Month-end', v: money(fc.end, fmt), sub: f.target && tot.hasTarget ? `${pctText(fc.end / f.target)} of target` : undefined } : null,
    g != null ? { k: `vs ${tot.cmpLabel}`, v: growthText(g), c: g >= 0 ? GREEN : RED } : null,
    { k: 'Gross', v: money(f.gross, fmt) },
    { k: 'Returns', v: money(f.ret, fmt), c: f.ret < 0 ? RED : undefined },
    { k: 'Offers', v: money(f.offers, fmt) },
  ].filter(Boolean);
  return (
    <div className={sty.band} role="group" aria-label="Totals">
      {items.map((x) => (
        <div key={x.k} className={sty.bandItem} data-big={x.big ? '1' : '0'}>
          <span className={sty.bandK}>{x.k}</span>
          <b className={sty.bandV} style={x.c ? { color: x.c } : undefined}>{x.v}</b>
          {x.sub && <span className={sty.bandSub}>{x.sub}</span>}
        </div>
      ))}
    </div>
  );
}

/* ---- filter panel ------------------------------------------------------------ */

const FILTER_DIMS = ['team', 'hq', 'customer', 'brand'];

function FilterPanel({ range, sel, onApply, onClose }) {
  const [draft, setDraft] = useState(sel);
  const [tab, setTab] = useState('team');
  const [q, setQ] = useState('');
  const [lists, setLists] = useState(null);
  const [err, setErr] = useState(false);
  const placeKey = JSON.stringify([draft.team || [], draft.hq || []]);
  useEffect(() => {
    let alive = true;
    setErr(false);
    fetchFilterLists({ from: range[0], to: range[1], sel: draft })
      .then((l) => alive && setLists(l), () => alive && setErr(true));
    return () => { alive = false; };
  }, [range, placeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const picked = draft[tab] || [];
  const all = lists?.[tab] || [];
  const needle = q.trim().toLowerCase();
  const shown = needle ? all.filter((x) => nameFor(tab, x).toLowerCase().includes(needle)) : all;
  const toggle = (v) => setDraft((d) => {
    const cur = d[tab] || [];
    return { ...d, [tab]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] };
  });
  const total = FILTER_DIMS.reduce((s, k) => s + (draft[k]?.length || 0), 0);

  return (
    <>
      <button type="button" className={sty.scrim} aria-label="Close filters" onClick={onClose} />
      <div className={sty.panel} role="dialog" aria-label="Filters">
        <div className={sty.panelHead}>
          <b>Filters</b>
          <button type="button" className={sty.iconBtn} onClick={onClose} aria-label="Close"><Icon d={I.x} /></button>
        </div>
        <div className={sty.uTabs} role="tablist">
          {FILTER_DIMS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={sty.uTab} onClick={() => { setTab(k); setQ(''); }}>
              {DIMS[k].label}{draft[k]?.length ? <span className={sty.badge}>{draft[k].length}</span> : null}
            </button>
          ))}
        </div>
        <label className={sty.search}>
          <Icon d={I.search} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${DIMS[tab].many.toLowerCase()}`} />
        </label>
        <div className={sty.optList}>
          {err ? <p className={sty.muted}>Could not load the list</p>
            : !lists ? [0, 1, 2, 3, 4].map((i) => <span key={i} className={sty.skel} style={{ height: 30 }} />)
              : !shown.length ? <p className={sty.muted}>Nothing found</p>
                : shown.map((v) => (
                  <label key={v} className={sty.opt}>
                    <input type="checkbox" checked={picked.includes(v)} onChange={() => toggle(v)} />
                    <span>{nameFor(tab, v)}</span>
                  </label>
                ))}
        </div>
        <div className={sty.panelFoot}>
          <button type="button" className={sty.linkBtn} disabled={!total} onClick={() => setDraft({})}>Clear all</button>
          <span className={sty.grow} />
          <button type="button" className={sty.primaryBtn} onClick={() => { onApply(draft); onClose(); }}>Apply{total ? ` (${total})` : ''}</button>
        </div>
      </div>
    </>
  );
}

/* ---- columns menu --------------------------------------------------------------- */

function ColumnsMenu({ shown, setShown, onClose }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <>
      <button type="button" className={sty.scrim} data-light="1" aria-label="Close" onClick={onClose} />
      <div className={sty.menu} role="dialog" aria-label="Columns">
        {COLS.map((c) => (
          <label key={c.k} className={sty.opt}>
            <input type="checkbox" checked={shown.includes(c.k)} onChange={() => setShown((s) => (s.includes(c.k) ? s.filter((x) => x !== c.k) : COLS.map((x) => x.k).filter((x) => x === c.k || s.includes(x))))} />
            <span>{c.label}</span>
          </label>
        ))}
        <div className={sty.panelFoot}>
          <button type="button" className={sty.linkBtn} onClick={() => setShown(defCols())}>Reset</button>
        </div>
      </div>
    </>
  );
}

/* ---- report tree ------------------------------------------------------------------ */

const idOf = (path) => path.map((p) => `${p.dim}=${p.value}`).join('/');

function sortRows(rows, sort, pace) {
  const col = COLS.find((c) => c.k === sort.k);
  if (!col?.get) return rows;
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = col.get(a, pace), y = col.get(b, pace);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * dir || a.name.localeCompare(b.name);
  });
}

function Report({ range, pace, sel, path: pathKey, fmt, shown, sort, setSort, height, tot, onRows }) {
  const dims = PATHS[pathKey].dims;
  const [levels, setLevels] = useState({}); // id -> { status, rows, cmpLabel }
  const [open, setOpen] = useState(() => new Set());
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  const today = pace.live ? todayISO() : null;
  const sig = JSON.stringify([range, sel, pathKey]);

  const load = useCallback((path) => {
    const id = idOf(path);
    const cur = levelsRef.current[id];
    if (cur && cur.status !== 'error') return;
    setLevels((l) => ({ ...l, [id]: { status: 'loading', rows: [] } }));
    fetchGroup({ from: range[0], to: range[1], pace, sel, path, by: dims[path.length] })
      .then((r) => {
        setLevels((l) => ({ ...l, [id]: { status: 'ready', rows: r.rows, cmpLabel: r.cmpLabel } }));
        // One row only (a BE's one team, one HQ): open it straight away.
        if (r.rows.length === 1 && path.length < 2 && path.length + 1 < dims.length) {
          const next = [...path, { dim: dims[path.length], value: r.rows[0].name }];
          setOpen((o) => new Set(o).add(idOf(next)));
          load(next);
        }
      })
      .catch(() => setLevels((l) => ({ ...l, [id]: { status: 'error', rows: [] } })));
  }, [range, pace, sel, dims]);

  useEffect(() => {
    setLevels({});
    levelsRef.current = {};
    setOpen(new Set());
    load([]);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (path) => {
    const id = idOf(path);
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id); else { n.add(id); load(path); }
      return n;
    });
  };

  // Flatten what is open into table rows.
  const flat = useMemo(() => {
    const out = [];
    const walk = (path) => {
      const lv = levels[idOf(path)];
      const d = path.length;
      if (!lv || lv.status === 'loading') { out.push({ t: 'skel', d, id: `${idOf(path)}#s` }); return; }
      if (lv.status === 'error') { out.push({ t: 'err', d, path, id: `${idOf(path)}#e` }); return; }
      if (!lv.rows.length && d > 0) { out.push({ t: 'none', d, id: `${idOf(path)}#n` }); return; }
      for (const r of sortRows(lv.rows, sort, pace)) {
        const p = [...path, { dim: dims[d], value: r.name }];
        const id = idOf(p);
        const can = d + 1 < dims.length;
        out.push({ t: 'row', d, r, dim: dims[d], path: p, id, can, open: can && open.has(id) });
        if (can && open.has(id)) walk(p);
      }
    };
    walk([]);
    return out;
  }, [levels, open, sort, pace, dims]);

  useEffect(() => { onRows?.(flat.filter((x) => x.t === 'row')); }, [flat, onRows]);

  const cols = COLS.filter((c) => shown.includes(c.k));
  const root = levels[''];
  const cmpLabel = root?.cmpLabel;
  const head = (c) => (c.k === 'vs' && cmpLabel ? `vs ${cmpLabel}` : c.label) + (fmt === 'lakh' && !c.kind && c.k !== 'qty' ? ' (L)' : '');
  const onSort = (k) => setSort((s) => (s.k === k ? { k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { k, dir: k === 'ach' ? 'asc' : 'desc' }));
  const cell = (c, r) => {
    if (c.kind === 'trend') return <Spark days={r.days} today={today} />;
    if (c.kind === 'ach') return <Ach f={r.f} pace={pace} />;
    if (c.kind === 'growth') return <Growth g={c.get(r)} />;
    const v = c.get(r, pace);
    if (v == null) return <span className={sty.dash}>—</span>;
    if (c.kind === 'count') return count(v);
    return <span style={v < 0 ? { color: RED } : undefined}>{money(v, fmt)}</span>;
  };
  const expandAll = () => {
    const lv = levels[''];
    if (!lv?.rows || dims.length < 2) return;
    const ids = lv.rows.map((r) => [{ dim: dims[0], value: r.name }]);
    setOpen((o) => {
      const n = new Set(o);
      const allOpen = ids.every((p) => n.has(idOf(p)));
      ids.forEach((p) => { if (allOpen) n.delete(idOf(p)); else { n.add(idOf(p)); load(p); } });
      return n;
    });
  };

  return (
    <div className={sty.scroller} style={height ? { maxHeight: height } : undefined}>
      <table className={sty.table}>
        <thead>
          <tr>
            <th className={sty.nameTh} scope="col">
              <span className={sty.nameHead}>
                <span>{dims.map((d) => DIMS[d].label).join(' › ')}</span>
                {dims.length > 1 && <button type="button" className={sty.iconBtn} onClick={expandAll} title="Open / close all" aria-label="Open or close all"><Icon d={I.expand} size={13} /></button>}
              </span>
            </th>
            {cols.map((c) => (
              <th key={c.k} scope="col" style={c.w ? { minWidth: c.w } : undefined} aria-sort={sort.k === c.k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                {c.kind === 'trend' ? head(c) : (
                  <button type="button" className={sty.sortBtn} onClick={() => onSort(c.k)}>
                    {head(c)}{sort.k === c.k && <span className={sty.sortMark}>{sort.dir === 'asc' ? '↑' : '↓'}</span>}
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {flat.map((x) => {
            if (x.t === 'skel') {
              return (
                <tr key={x.id} className={sty.skelRow}>
                  <td className={sty.nameTd} style={{ '--d': x.d }}><span className={sty.skel} style={{ height: 12, width: '70%' }} /></td>
                  {cols.map((c) => <td key={c.k}><span className={sty.skel} style={{ height: 10, width: 48, marginLeft: 'auto' }} /></td>)}
                </tr>
              );
            }
            if (x.t === 'err' || x.t === 'none') {
              return (
                <tr key={x.id}>
                  <td className={sty.nameTd} style={{ '--d': x.d }} colSpan={1}>
                    {x.t === 'err' ? <button type="button" className={sty.linkBtn} onClick={() => load(x.path)}>Could not load · Retry</button> : <span className={sty.muted}>Nothing here</span>}
                  </td>
                  <td colSpan={cols.length} />
                </tr>
              );
            }
            const { r } = x;
            return (
              <tr key={x.id} data-d={x.d} data-open={x.open ? '1' : '0'} className={sty.row}>
                <th scope="row" className={sty.nameTd} style={{ '--d': x.d }}>
                  {x.can ? (
                    <button type="button" className={sty.nameBtn} aria-expanded={x.open} onClick={() => toggle(x.path)}>
                      <span className={sty.caret}><Caret open={x.open} /></span>
                      <span className={sty.nameTxt} title={r.name}>{nameFor(x.dim, r.name)}</span>
                    </button>
                  ) : (
                    <span className={sty.nameLeaf}><span className={sty.leafDot} /><span className={sty.nameTxt} title={r.name}>{nameFor(x.dim, r.name)}</span></span>
                  )}
                </th>
                {cols.map((c) => <td key={c.k} className={c.strong ? sty.strong : undefined}>{cell(c, r)}</td>)}
              </tr>
            );
          })}
        </tbody>
        {tot && root?.status === 'ready' && (
          <tfoot>
            <tr>
              <th scope="row" className={sty.nameTd}>Total</th>
              {cols.map((c) => (
                <td key={c.k} className={c.strong ? sty.strong : undefined}>
                  {c.k === 'target' || c.k === 'ach' || c.k === 'toBill'
                    ? (tot.hasTarget ? cell(c, { f: tot.f, days: tot.days, before: tot.before }) : <span className={sty.dash}>—</span>)
                    : cell(c, { f: tot.f, days: tot.days, before: tot.before })}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/* ---- pivot -------------------------------------------------------------------------- */

const PIVOT_ROWS = ['team', 'hq', 'customer', 'brand', 'item'];
const TIME_COLS = { day: 'Days', week: 'Weeks', month: 'Months' };
const PIVOT_COLS = ['team', 'hq', 'brand', 'customer'];

function Pivot({ range, sel, fmt, cfg, height, onData }) {
  const [st, setSt] = useState({ status: 'loading' });
  const [sort, setSort] = useState({ k: '__total', dir: 'desc' });
  const sig = JSON.stringify([range, sel, cfg]);
  useEffect(() => {
    let alive = true;
    setSt((s) => ({ status: 'loading', data: s.data }));
    fetchPivot({ from: range[0], to: range[1], sel, rows: cfg.rows, cols: cfg.cols, value: cfg.value })
      .then((data) => alive && setSt({ status: 'ready', data }), () => alive && setSt({ status: 'error' }));
    return () => { alive = false; };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onData?.(st.data || null); }, [st.data, onData]);

  const data = st.data;
  const isCount = VALUES[cfg.value].count;
  const fmtV = (v) => (isCount ? count(v) : money(v, fmt));
  const rows = useMemo(() => {
    if (!data) return [];
    const get = (r) => (sort.k === '__total' ? r.total : sort.k === '__name' ? 0 : r.cells.get(sort.k) || 0);
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...data.rows].sort((a, b) => (sort.k === '__name' ? a.name.localeCompare(b.name) * dir : (get(a) - get(b)) * dir || a.name.localeCompare(b.name)));
  }, [data, sort]);
  const max = useMemo(() => {
    let m = 0;
    for (const r of data?.rows || []) for (const v of r.cells.values()) m = Math.max(m, Math.abs(v));
    return m || 1;
  }, [data]);
  const onSort = (k) => setSort((s) => (s.k === k ? { k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { k, dir: k === '__name' ? 'asc' : 'desc' }));
  const mark = (k) => (sort.k === k ? <span className={sty.sortMark}>{sort.dir === 'asc' ? '↑' : '↓'}</span> : null);
  const heat = (v) => {
    if (!v) return undefined;
    const a = 0.06 + 0.42 * Math.min(1, Math.abs(v) / max);
    return { background: v < 0 ? `rgba(220,38,38,${a})` : `rgba(22,163,74,${a})` };
  };

  if (st.status === 'error') return <div className={sty.empty}>Could not load · change a choice to try again</div>;
  if (!data) return <div className={sty.scroller} style={{ padding: 12 }}>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={sty.skel} style={{ height: 26, marginBottom: 6 }} />)}</div>;
  if (!rows.length) return <div className={sty.empty}>Nothing for this choice</div>;
  const colLabel = (c) => (cfg.cols === 'team' || cfg.cols === 'hq' ? nameFor(cfg.cols, c.label) : c.label);

  return (
    <div className={sty.scroller} style={height ? { maxHeight: height } : undefined} data-busy={st.status === 'loading' ? '1' : '0'}>
      <table className={`${sty.table} ${sty.pivot}`}>
        <thead>
          <tr>
            <th className={sty.nameTh} scope="col"><button type="button" className={sty.sortBtn} onClick={() => onSort('__name')}>{DIMS[cfg.rows].label}{mark('__name')}</button></th>
            <th scope="col" className={sty.totTh}><button type="button" className={sty.sortBtn} onClick={() => onSort('__total')}>Total{mark('__total')}</button></th>
            {data.cols.map((c) => (
              <th key={c.key} scope="col"><button type="button" className={sty.sortBtn} onClick={() => onSort(c.key)} title={c.label}><span className={sty.colTxt}>{colLabel(c)}</span>{mark(c.key)}</button></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={sty.row}>
              <th scope="row" className={sty.nameTd}><span className={sty.nameLeaf}><span className={sty.nameTxt} title={r.name}>{nameFor(cfg.rows, r.name)}</span></span></th>
              <td className={`${sty.strong} ${sty.totTd}`} style={r.total < 0 ? { color: RED } : undefined}>{fmtV(r.total)}</td>
              {data.cols.map((c) => {
                const v = r.cells.get(c.key) || 0;
                return <td key={c.key} style={heat(v)} className={v ? undefined : sty.zero}>{v ? fmtV(v) : '·'}</td>;
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={sty.nameTd}>Total</th>
            <td className={`${sty.strong} ${sty.totTd}`}>{fmtV(data.grand)}</td>
            {data.cols.map((c) => <td key={c.key}>{fmtV(data.colTotals.get(c.key) || 0)}</td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/* ---- export -------------------------------------------------------------------------- */

async function toExcel(name, aoa) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = aoa[0].map((_, i) => ({ wch: i === 0 ? 34 : 14 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Primary');
  XLSX.writeFile(wb, `${name}.xlsx`);
}

/* ---- the view --------------------------------------------------------------------------- */

export default function PrimaryTable({ range, onError }) {
  const [from, to] = range;
  const pace = useMemo(() => paceOf(from, to), [from, to]);
  const [mode, setMode] = usePersist('pt.mode', 'report');
  const [pathKey, setPathKey] = usePersist('pt.path', 'org');
  const [fmt, setFmt] = usePersist('pt.fmt', 'auto');
  const [shown, setShown] = usePersist(COL_KEY, defCols());
  const [pcfg, setPcfg] = usePersist('pt.pivot', { rows: 'hq', cols: 'day', value: 'inc' });
  const [sort, setSort] = useState({ k: 'inc', dir: 'desc' });
  const [sel, setSel] = useState({});
  const [panel, setPanel] = useState(null); // 'filter' | 'cols'
  const [tot, setTot] = useState(null);
  const rootRef = useRef(null);
  const height = useRailHeight(rootRef, mode);
  const rowsRef = useRef([]);
  const pivotRef = useRef(null);
  const onRows = useCallback((r) => { rowsRef.current = r; }, []);
  const onPivot = useCallback((d) => { pivotRef.current = d; }, []);
  const path = PATHS[pathKey] ? pathKey : 'org';

  useEffect(() => {
    let alive = true;
    setTot(null);
    fetchTotals({ from, to, pace, sel })
      .then((t) => alive && setTot(t), (e) => { if (alive) onError?.(e); });
    return () => { alive = false; };
  }, [from, to, pace, sel, onError]);

  const chips = FILTER_DIMS.flatMap((k) => (sel[k]?.length ? [{ k, text: sel[k].length === 1 ? nameFor(k, sel[k][0]) : `${sel[k].length} ${DIMS[k].many.toLowerCase()}` }] : []));
  const nFilters = FILTER_DIMS.reduce((s, k) => s + (sel[k]?.length || 0), 0);
  const pivotCols = [...Object.keys(TIME_COLS), ...PIVOT_COLS.filter((k) => k !== pcfg.rows)];

  const doExport = () => {
    const unit = fmt === 'lakh' ? ' (₹ L)' : ' (₹)';
    const n = (v) => (v == null ? '' : fmt === 'lakh' ? Math.round((v / 1e5) * 100) / 100 : Math.round(v * 100) / 100);
    if (mode === 'pivot') {
      const d = pivotRef.current;
      if (!d) return;
      const isCount = VALUES[pcfg.value].count;
      const nv = (v) => (isCount ? v : n(v));
      const aoa = [[DIMS[pcfg.rows].label, `Total${isCount ? '' : unit}`, ...d.cols.map((c) => c.label)]];
      [...d.rows].sort((a, b) => b.total - a.total).forEach((r) => aoa.push([r.name, nv(r.total), ...d.cols.map((c) => nv(r.cells.get(c.key) || 0))]));
      aoa.push(['Total', nv(d.grand), ...d.cols.map((c) => nv(d.colTotals.get(c.key) || 0))]);
      toExcel(`Primary pivot ${from} to ${to}`, aoa);
      return;
    }
    const cols = COLS.filter((c) => shown.includes(c.k) && c.kind !== 'trend');
    const aoa = [['Level', 'Name', ...cols.map((c) => (c.kind === 'ach' || c.kind === 'growth' ? `${c.label} %` : c.kind === 'count' ? c.label : `${c.label}${unit}`))]];
    for (const x of rowsRef.current) {
      aoa.push([DIMS[x.dim].label, `${'   '.repeat(x.d)}${x.r.name}`, ...cols.map((c) => {
        const v = c.get(x.r, pace);
        if (v == null) return '';
        if (c.kind === 'ach' || c.kind === 'growth') return Math.round(v * 1000) / 10;
        return c.kind === 'count' ? v : n(v);
      })]);
    }
    toExcel(`Primary ${from} to ${to}`, aoa);
  };

  return (
    <div className={sty.root} ref={rootRef}>
      <Band tot={tot} pace={pace} fmt={fmt} />

      <div className={sty.toolbar}>
        <div className={sty.uTabs} role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={mode === 'report'} className={sty.uTab} onClick={() => setMode('report')}>Report</button>
          <button type="button" role="tab" aria-selected={mode === 'pivot'} className={sty.uTab} onClick={() => setMode('pivot')}>Pivot</button>
        </div>
        <div className={sty.tools}>
          {mode === 'report' ? (
            <label className={sty.selWrap}>
              <span>Rows</span>
              <select value={path} onChange={(e) => setPathKey(e.target.value)}>
                {Object.entries(PATHS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
              </select>
            </label>
          ) : (
            <>
              <label className={sty.selWrap}>
                <span>Rows</span>
                <select value={pcfg.rows} onChange={(e) => setPcfg((c) => ({ ...c, rows: e.target.value, cols: c.cols === e.target.value ? 'day' : c.cols }))}>
                  {PIVOT_ROWS.map((k) => <option key={k} value={k}>{DIMS[k].many}</option>)}
                </select>
              </label>
              <label className={sty.selWrap}>
                <span>Columns</span>
                <select value={pcfg.cols} onChange={(e) => setPcfg((c) => ({ ...c, cols: e.target.value }))}>
                  {pivotCols.map((k) => <option key={k} value={k}>{TIME_COLS[k] || DIMS[k].many}</option>)}
                </select>
              </label>
              <label className={sty.selWrap}>
                <span>Show</span>
                <select value={pcfg.value} onChange={(e) => setPcfg((c) => ({ ...c, value: e.target.value }))}>
                  {Object.entries(VALUES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
            </>
          )}
          <label className={sty.selWrap}>
            <span>₹</span>
            <select value={fmt} onChange={(e) => setFmt(e.target.value)} aria-label="Amounts in">
              <option value="auto">Short</option>
              <option value="lakh">Lakhs</option>
              <option value="full">Full</option>
            </select>
          </label>
          <div className={sty.anchor}>
            <button type="button" className={sty.toolBtn} data-on={nFilters ? '1' : '0'} onClick={() => setPanel('filter')}>
              <Icon d={I.filter} /><span>Filter</span>{nFilters ? <span className={sty.badge}>{nFilters}</span> : null}
            </button>
            {panel === 'filter' && <FilterPanel range={range} sel={sel} onApply={setSel} onClose={() => setPanel(null)} />}
          </div>
          {mode === 'report' && (
            <div className={sty.anchor}>
              <button type="button" className={sty.toolBtn} onClick={() => setPanel('cols')}><Icon d={I.cols} /><span>Columns</span></button>
              {panel === 'cols' && <ColumnsMenu shown={shown} setShown={setShown} onClose={() => setPanel(null)} />}
            </div>
          )}
          <button type="button" className={sty.toolBtn} onClick={doExport}><Icon d={I.down} /><span>Excel</span></button>
        </div>
      </div>

      {chips.length > 0 && (
        <div className={sty.chips}>
          {chips.map((c) => (
            <span key={c.k} className={sty.chip}>
              <small>{DIMS[c.k].label}</small>{c.text}
              <button type="button" aria-label={`Remove ${DIMS[c.k].label} filter`} onClick={() => setSel((s) => ({ ...s, [c.k]: [] }))}><Icon d={I.x} size={12} /></button>
            </span>
          ))}
          <button type="button" className={sty.linkBtn} onClick={() => setSel({})}>Clear</button>
        </div>
      )}

      {mode === 'report'
        ? <Report range={range} pace={pace} sel={sel} path={path} fmt={fmt} shown={shown} sort={sort} setSort={setSort} height={height} tot={tot} onRows={onRows} />
        : <Pivot range={range} sel={sel} fmt={fmt} cfg={pcfg} height={height} onData={onPivot} />}
    </div>
  );
}

