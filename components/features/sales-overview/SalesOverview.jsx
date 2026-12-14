/* Primary / Secondary overview (12 Dec 2026) — replaces the Plasmic-era stack
   of SummaryCards on /primary and /secondary.

   One band of headline figures, a Today strip (Primary, this month only),
   then one card per team (a grid on desktop). A card opens the report's
   customer drawer; Gross / Returns / Offers open their own drawers, as the
   old SummaryCards did; "Show HQ" lists the team's HQs.

   Fed by the page's SmartDataProvider view (ctx.data.views.main): rows are the
   Department → HQ tree, data.totals / data.todayTotals the report's own
   totals. Nothing is re-derived except sums the cards always did. */

import { useEffect, useMemo, useState } from 'react';
import TrendChart from '../summary-card/TrendChart';
import { primaryTrend, secondaryTrend } from '../../screens/reportCards';
import sty from './SalesOverview.module.css';

const num = (v) => Number(v) || 0;
const pick = (r, k) => num(r?.[k] ?? r?.['total_' + k]);
const known = (s) => s && s !== 'Unknown';

/* ₹ in Indian units: 1.05 Cr, 32.6 L, 2.3 K. */
export function inr(v, { sign = false } = {}) {
  const n = num(v), a = Math.abs(n), s = n < 0 ? '−' : sign && n > 0 ? '+' : '';
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} L`;
  if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(1)} K`;
  return `${s}₹${Math.round(a)}`;
}
/* Full amounts, as the old cards showed them (the user, 12 Dec 2026): ₹ 358,980.81.
   With "Display in Lakhs" on, the report already sends lakhs: ₹ 3.59 L. */
const fmtFull = (v) => num(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const makeMoney = (lakhs) => (v) => `₹ ${fmtFull(v)}${lakhs ? ' L' : ''}`;
const pct2 = (v, t) => (num(t) ? `(${((num(v) / num(t)) * 100).toFixed(2)}%)` : '');
const nos = (v) => Math.round(num(v)).toLocaleString('en-IN');
const pct = (r) => (r == null || !isFinite(r) ? '—' : `${r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(Math.abs(r) >= 10 ? 0 : 1)}%`);
const ratio = (a, b) => (num(b) ? num(a) / num(b) : null);

/* Colours as the old SummaryCards had them (the user, 12 Dec 2026: keep the
   existing colours): progress always green, red only when negative; the
   percentage in plain text; sales green, returns red. */
const GREEN = '#16a34a', RED = '#dc2626', TEXT = '#374151';
function tone(r) {
  if (r == null) return '#d1d5db';
  return r < 0 ? RED : GREEN;
}

/* ---- what each page shows ---------------------------------------------- */

const offers = (r) => pick(r, 'claim') + pick(r, 'prod_offer') + pick(r, 'inv_offer');

const KINDS = {
  primary: {
    main: (r) => pick(r, 'inc_primary'),
    mainLabel: 'Inc. Primary',
  },
  secondary: {
    main: (r) => pick(r, 'sales_value'),
    mainLabel: 'Sales',
    cols: [
      { l: 'Closing', v: (r, fm) => fm(pick(r, 'closing_balance')) },
      { l: 'Sold Nos', v: (r) => nos(pick(r, 'sales_qty')) },
      { l: 'vs last month', v: (r) => growth(pick(r, 'sales_value'), r?.last_month_sales_value ?? r?.total_last_month_sales_value), raw: true },
    ],
  },
};

/* The old card's three boxes: Sales, Returns (credit note), Offers. */
const SECTIONS = [
  { name: 'Sales', total: (r) => pick(r, 'inc_primary'), totalLabel: 'Inc. Primary', drawer: 'sales', color: GREEN, border: '#86efac',
    items: [['Gross', 'gross_primary'], ['Net', 'net_primary']] },
  { name: 'Returns', total: (r) => pick(r, 'credit_note'), totalLabel: 'Credit Note', drawer: 'returns', color: RED, border: '#fca5a5',
    items: [['Expiry', 'expired'], ['Return', 'sales_return'], ['Breakage', 'breakage']] },
  { name: 'Offers', total: offers, totalLabel: 'Total Offer', drawer: 'offers', color: TEXT, border: '#d1d5db',
    items: [['Claim', 'claim'], ['Prod', 'prod_offer'], ['Price', 'inv_offer']] },
];
const itemColor = (s, v) => (s.name === 'Sales' ? GREEN : v < 0 ? RED : TEXT);

/* The total's boxes, each figure with its share of target, as before. */
function SectionBoxes({ row, target, fm }) {
  return (
    <div className={sty.sections}>
      {SECTIONS.map((s) => (
        <fieldset key={s.name} className={sty.section} style={{ borderColor: s.border }}>
          <legend className={sty.sectionName}>{s.name}</legend>
          <div className={sty.sectionItems}>
            {s.items.map(([l, k]) => {
              const v = pick(row, k);
              return (
                <div key={k} className={sty.sectionItem}>
                  <span className={sty.sectionLabel}>{l}</span>
                  <b style={{ color: itemColor(s, v) }}>{fm(v)}</b>
                  <small>{pct2(v, target)}</small>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function growth(now, last) {
  if (last == null || last === '' || !num(last)) return { t: '—', c: '#9ca3af' };
  const g = (num(now) - num(last)) / Math.abs(num(last));
  return { t: `${g >= 0 ? '+' : '−'}${Math.abs(g * 100).toFixed(1)}%`, c: g >= 0 ? GREEN : RED };
}

/* ---- pieces ------------------------------------------------------------- */

function Bar({ r, thin }) {
  const w = r == null ? 0 : Math.max(0, Math.min(1, r)) * 100;
  return (
    <span className={thin ? sty.barThin : sty.bar}>
      <span style={{ width: `${w}%`, background: tone(r) }} />
    </span>
  );
}

function Fig({ label, value, sub, color, lead }) {
  return (
    <div className={lead ? `${sty.fig} ${sty.figLead}` : sty.fig}>
      <span className={sty.figLabel}>{label}</span>
      <span className={sty.figValue} style={color ? { color } : undefined}>{value}</span>
      {sub != null && <span className={sty.figSub}>{sub}</span>}
    </div>
  );
}

/* The day's figures. A day has no target of its own, so today is read
   against what the month still needs per day (target left ÷ days left).
   Each figure opens its drawer pinned to today's invoices (14 Dec 2026). */
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function TodayStrip({ today, needPerDay, fm, onOpen }) {
  const inc = pick(today, 'inc_primary');
  const gross = pick(today, 'gross_primary');
  const ret = pick(today, 'credit_note');
  const empty = !inc && !gross && !ret && !offers(today);
  const r = needPerDay > 0 && inc > 0 ? inc / needPerDay : null;
  const d = new Date();
  const open = (drawer) => () => onOpen?.('', undefined, drawer, todayISO());
  return (
    <section className={sty.today} aria-label="Today">
      <button type="button" className={sty.todayHead} onClick={open('sales')}>
        <span className={sty.todayDot} />
        <span className={sty.todayTitle}>Today</span>
        <span className={sty.todayDate}>{d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
      </button>
      {empty ? (
        <span className={sty.todayEmpty}>No invoices yet</span>
      ) : (
        <div className={sty.todayFigs}>
          <button type="button" className={`${sty.fig} ${sty.figLead} ${sty.figBtn}`} onClick={open('sales')}>
            <span className={sty.figLabel}>Inc. Primary</span>
            <span className={sty.figValue} style={inc < 0 ? { color: RED } : undefined}>{fm(inc)}</span>
            {needPerDay > 0 && <span className={sty.figSub}>{r != null ? <><Bar r={r} thin /><span>{pct(r)} of {fm(needPerDay)} / day</span></> : <span>Need {fm(needPerDay)} / day</span>}</span>}
          </button>
          <button type="button" className={`${sty.fig} ${sty.figBtn}`} onClick={open('sales')}>
            <span className={sty.figLabel}>Gross</span>
            <span className={sty.figValue} style={{ color: GREEN }}>{fm(gross)}</span>
          </button>
          <button type="button" className={`${sty.fig} ${sty.figBtn}`} onClick={open('returns')}>
            <span className={sty.figLabel}>Returns</span>
            <span className={sty.figValue} style={ret < 0 ? { color: RED } : undefined}>{fm(ret)}</span>
          </button>
          <button type="button" className={`${sty.fig} ${sty.figBtn}`} onClick={open('offers')}>
            <span className={sty.figLabel}>Offers</span>
            <span className={sty.figValue}>{fm(offers(today))}</span>
          </button>
        </div>
      )}
    </section>
  );
}

/* One unit: a team, or an HQ inside it (`hq` set).
   Closed (the user, 14 Dec 2026): name, value against target, a thin bar and
   one line of Gross / Returns / Offers. Tapping the card opens it: the full
   Sales / Returns / Offers rows with room to read, each opening its drawer,
   and for a team its HQ cards. Secondary has no detail rows: a team opens its
   HQ cards, an HQ opens its drawer. */
function UnitCard({ kind, dept, hq = undefined, title, row, nested = false, children = null, wide = false, onOpen, onToggle = null, isOpen = false, fm }) {
  const K = KINDS[kind];
  const m = K.main(row), t = pick(row, 'target_value'), a = ratio(m, t);
  const figs = kind === 'primary'
    ? [
      { l: 'Gross', t: fm(pick(row, 'gross_primary')), c: GREEN, drawer: 'sales' },
      { l: 'Returns', t: fm(pick(row, 'credit_note')), c: pick(row, 'credit_note') < 0 ? RED : undefined, drawer: 'returns' },
      { l: 'Offers', t: fm(offers(row)), drawer: 'offers' },
    ]
    : K.cols.map((c) => { const v = c.v(row, fm); return c.raw ? { l: c.l, t: v.t, c: v.c } : { l: c.l, t: v }; });
  const showDetail = kind === 'primary' && isOpen;
  return (
    <article className={`${sty.card} ${nested ? sty.cardNested : ''} ${wide ? sty.cardWide : ''}`}>
      <button type="button" className={sty.cardBody} aria-expanded={onToggle ? isOpen : undefined}
        onClick={() => (onToggle ? onToggle() : onOpen?.(dept, hq))}>
        <span className={sty.cardHead}>
          {title}
          {onToggle && <span className={sty.cardChevron} aria-hidden="true">{isOpen ? '▴' : '▾'}</span>}
        </span>
        <span className={sty.cardMain}>
          <span className={sty.cardValue} style={m < 0 ? { color: RED } : undefined}>{fm(m)}</span>
          <span className={sty.cardOf}>{t ? `of ${fm(t)}` : K.mainLabel}</span>
          <b className={sty.cardPct} style={{ color: a < 0 ? RED : TEXT }}>{pct(a)}</b>
        </span>
        <span className={sty.cardBar}><Bar r={a} thin /></span>
      </button>
      {showDetail ? (
        <div className={sty.detail}>
          {SECTIONS.map((s) => (
            <button type="button" key={s.name} className={sty.detailRow} onClick={() => onOpen?.(dept, hq, s.drawer)}>
              <span className={sty.detailName} style={{ color: s.color }}>{s.name}</span>
              {s.items.map(([l, k]) => {
                const v = pick(row, k);
                return (
                  <span key={k} className={sty.detailCell}>
                    <span className={sty.rowLabel}>{l}</span>
                    <b style={{ color: itemColor(s, v) }}>{fm(v)}</b>
                  </span>
                );
              })}
            </button>
          ))}
        </div>
      ) : (
        <div className={sty.cardFigs}>
          {figs.map((f) => (
            <button type="button" key={f.l} className={sty.cardFig} onClick={() => onOpen?.(dept, hq, f.drawer)}>
              <span className={sty.rowLabel}>{f.l}</span>
              <b style={f.c ? { color: f.c } : undefined}>{f.t}</b>
            </button>
          ))}
        </div>
      )}
      {children}
    </article>
  );
}

/* An HQ card: on Primary it opens its own detail rows; on Secondary it opens
   its drawer. */
function HqCard({ kind, dept, h, onOpen, fm }) {
  const [open, setOpen] = useState(false);
  return (
    <UnitCard nested kind={kind} dept={dept} hq={h.label} row={h.row} onOpen={onOpen} fm={fm}
      isOpen={open} onToggle={kind === 'primary' ? () => setOpen((x) => !x) : null}
      title={<span className={sty.cardHqTitle}>{h.label}</span>} />
  );
}

/* One card per team (the user, 12 Dec 2026: Cards view = cards, Table view =
   the report table). An opened team spans the whole row on desktop and shows
   its HQ cards, as the old SummaryCards did. */
function TeamCards({ kind, groups, onOpen, fm }) {
  const [open, setOpen] = useState(() => (groups.length === 1 ? { [groups[0].label]: true } : {}));
  return (
    <section className={sty.cards} aria-label="Teams">
      {groups.map((g) => {
        const isOpen = !!open[g.label];
        const hasHq = g.hqs.length > 0;
        const canOpen = hasHq || kind === 'primary';
        return (
          <UnitCard key={g.label} kind={kind} dept={g.label} row={g.row} wide={isOpen && hasHq} onOpen={onOpen} fm={fm}
            isOpen={isOpen} onToggle={canOpen ? () => setOpen((o) => ({ ...o, [g.label]: !o[g.label] })) : null}
            title={<><span className={sty.cardName}>{g.short}</span>{hasHq && <span className={sty.count}>{g.hqs.length} HQ</span>}</>}>
            {hasHq && isOpen && (
              <div className={sty.hqCards}>
                {g.hqs.map((h) => <HqCard key={h.label} kind={kind} dept={g.label} h={h} onOpen={onOpen} fm={fm} />)}
              </div>
            )}
          </UnitCard>
        );
      })}
    </section>
  );
}

/* ---- the overview ------------------------------------------------------- */

const shortDept = (s) => String(s || '').replace(/\s*-\s*ELPL$/, '');

export default function SalesOverview({ kind = 'primary', view, showToday = false, extra = null, onOpen, onSummary }) {
  const data = view?.data;
  const lakhs = !!view?.state?.controls?.lakhs?.value;
  const K = KINDS[kind];

  const fm = useMemo(() => makeMoney(lakhs), [lakhs]);

  const model = useMemo(() => {
    const rows = data?.rows || [];
    const groups = rows
      .filter((r) => num(r.level ?? r.indent) === 0 && known(r.label))
      .map((r) => ({
        label: r.label, short: shortDept(r.label), row: r,
        hqs: (r._children || []).filter((h) => known(h.label)).map((h) => ({ label: h.label, row: h }))
          .sort((a, b) => K.main(b.row) - K.main(a.row)),
      }))
      .sort((a, b) => K.main(b.row) - K.main(a.row));
    const sum = (k) => groups.reduce((s, g) => s + pick(g.row, k), 0);
    const tot = data?.totals && Object.keys(data.totals).length ? data.totals : null;
    const T = (k) => (tot && tot[k] != null ? num(tot[k]) : sum(k));
    const totalsRow = {};
    ['inc_primary', 'gross_primary', 'net_primary', 'credit_note', 'expired', 'sales_return', 'breakage', 'claim', 'prod_offer', 'inv_offer', 'target_value']
      .forEach((k) => { totalsRow[k] = T(k); });
    return { groups, T, totalsRow, today: data?.todayTotals || {} };
  }, [data, K]);

  const periodRows = view?.meta?.meta_period_data?.data;
  const trend = useMemo(() => (kind === 'primary' ? primaryTrend(periodRows) : secondaryTrend(periodRows)), [kind, periodRows]);

  /* The page header shows only the period now (the user, 14 Dec 2026: the
     amounts were already in the cards and crowded the header). */
  const range = view?.state?.controls?.dateRange;
  const summary = useMemo(() => {
    if (!range?.start) return null;
    return { period: new Date(range.start + 'T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) };
  }, [range?.start]);
  const [expanded, setExpanded] = useState(false);
  const key = JSON.stringify(summary);
  useEffect(() => { onSummary?.(summary); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || (data.loading && !model.groups.length)) return <div className={sty.wrap}><div className={sty.skeleton} /><div className={sty.skeleton} style={{ height: 240 }} /></div>;
  if (!model.groups.length) return <div className={sty.wrap}><p className={sty.empty}>{data.status === 'error' ? 'Could not load the report' : 'No data for this period'}</p></div>;

  const { T, groups } = model;
  const now = new Date();
  const daysIn = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysIn - now.getDate() + 1;

  let band;
  let needPerDay = 0;
  if (kind === 'primary') {
    const inc = T('inc_primary'), tgt = T('target_value'), a = ratio(inc, tgt);
    needPerDay = tgt > inc ? (tgt - inc) / daysLeft : 0;
    band = (
      <>
        <Fig lead label="Inc. Primary" value={fm(inc)} color={inc < 0 ? RED : undefined} sub={<><Bar r={a} /><span><b style={{ color: a < 0 ? RED : TEXT }}>{pct(a)}</b> achieved</span></>} />
        <Fig label="Target" value={fm(tgt)} />
        {showToday && <Fig label="Need / day" value={needPerDay > 0 ? fm(needPerDay) : 'Met'} sub={`${daysLeft} days left`} color={needPerDay > 0 ? undefined : GREEN} />}
      </>
    );
  } else {
    const s = T('sales_value'), tgt = T('target_value'), a = ratio(s, tgt), g = growth(s, T('last_month_sales_value') || null);
    band = (
      <>
        <Fig lead label="Sales" value={fm(s)} sub={tgt ? <><Bar r={a} /><span><b style={{ color: a < 0 ? RED : TEXT }}>{pct(a)}</b> of {fm(tgt)}</span></> : `${nos(T('sales_qty'))} Nos`} />
        <Fig label="Closing" value={fm(T('closing_balance'))} sub={`${nos(T('closing_qty'))} Nos`} />
        <Fig label="Sold" value={`${nos(T('sales_qty'))} Nos`} />
        <Fig label="vs last month" value={g.t} color={g.c} />
      </>
    );
  }

  return (
    <div className={sty.wrap}>
      {/* Small until tapped (the user, 14 Dec 2026): the headline strip, and
          the trend + Sales / Returns / Offers boxes open below it. */}
      <section className={sty.panel} aria-label="Summary">
        <div className={sty.band} role="button" tabIndex={0} aria-expanded={expanded}
          onClick={() => setExpanded((x) => !x)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded((x) => !x); } }}>
          {band}
          <span className={sty.bandToggle} aria-hidden="true">{expanded ? 'Hide ▴' : 'Details ▾'}</span>
        </div>
        {expanded && (
          <>
            {trend.length > 0 && (
              <div className={sty.trend}>
                <TrendChart points={trend} type="stacked" accent="#3b82f6" locale="en-US" formatValue={fm} />
              </div>
            )}
            {kind === 'primary' && <SectionBoxes row={model.totalsRow} target={T('target_value')} fm={fm} />}
          </>
        )}
      </section>
      {kind === 'primary' && showToday && <TodayStrip today={model.today} needPerDay={needPerDay} fm={fm} onOpen={onOpen} />}
      {extra}
      <TeamCards kind={kind} groups={groups} onOpen={onOpen} fm={fm} />
    </div>
  );
}
