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
    cols: [
      { l: 'Gross', v: (r) => inr(pick(r, 'gross_primary')), pos: true, drawer: 'sales' },
      { l: 'Returns', v: (r) => inr(pick(r, 'credit_note')), neg: true, drawer: 'returns' },
      { l: 'Offers', v: (r) => inr(offers(r)), drawer: 'offers' },
    ],
  },
  secondary: {
    main: (r) => pick(r, 'sales_value'),
    mainLabel: 'Sales',
    cols: [
      { l: 'Closing', v: (r) => inr(pick(r, 'closing_balance')) },
      { l: 'Sold Nos', v: (r) => nos(pick(r, 'sales_qty')) },
      { l: 'vs last month', v: (r) => growth(pick(r, 'sales_value'), r?.last_month_sales_value ?? r?.total_last_month_sales_value), raw: true },
    ],
  },
};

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
   against what the month still needs per day (target left ÷ days left). */
function TodayStrip({ today, needPerDay }) {
  const inc = pick(today, 'inc_primary');
  const gross = pick(today, 'gross_primary');
  const ret = pick(today, 'credit_note');
  const empty = !inc && !gross && !ret && !offers(today);
  const r = needPerDay > 0 && inc > 0 ? inc / needPerDay : null;
  const d = new Date();
  return (
    <section className={sty.today} aria-label="Today">
      <div className={sty.todayHead}>
        <span className={sty.todayDot} />
        <span className={sty.todayTitle}>Today</span>
        <span className={sty.todayDate}>{d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
      </div>
      {empty ? (
        <span className={sty.todayEmpty}>No invoices yet</span>
      ) : (
        <div className={sty.todayFigs}>
          <Fig lead label="Inc. Primary" value={inr(inc)} color={inc < 0 ? RED : undefined}
            sub={needPerDay > 0 ? (r != null ? <><Bar r={r} thin /><span>{pct(r)} of {inr(needPerDay)} / day</span></> : <span>Need {inr(needPerDay)} / day</span>) : null} />
          <Fig label="Gross" value={inr(gross)} color={GREEN} />
          <Fig label="Returns" value={inr(ret)} color={ret < 0 ? RED : undefined} />
          <Fig label="Offers" value={inr(offers(today))} />
        </div>
      )}
    </section>
  );
}

/* One unit: a team, or an HQ inside it (`hq` set). Value against target,
   the bar, then the page's figures; each part opens its drawer. */
function UnitCard({ kind, dept, hq = undefined, title, row, nested = false, children = null, wide = false, onOpen }) {
  const K = KINDS[kind];
  const m = K.main(row), t = pick(row, 'target_value'), a = ratio(m, t);
  return (
    <article className={`${sty.card} ${nested ? sty.cardNested : ''} ${wide ? sty.cardWide : ''}`}>
      <button type="button" className={sty.cardBody} onClick={() => onOpen?.(dept, hq)}>
        <span className={sty.cardHead}>{title}</span>
        <span className={sty.cardMain}>
          <span className={sty.cardValue}>{inr(m)}</span>
          <span className={sty.cardOf}>{t ? `of ${inr(t)}` : K.mainLabel}</span>
        </span>
        <span className={sty.cardBar}><Bar r={a} /><b style={{ color: a < 0 ? RED : TEXT }}>{pct(a)}</b></span>
      </button>
      <div className={sty.cardFigs}>
        {K.cols.map((c) => {
          const v = c.v(row);
          const color = c.raw ? v.c : c.neg && String(v).startsWith('−') ? RED : c.pos ? GREEN : undefined;
          return (
            <button type="button" key={c.l} className={sty.cardFig} onClick={() => onOpen?.(dept, hq, c.drawer)}>
              <span className={sty.figLabel}>{c.l}</span>
              <b style={color ? { color } : undefined}>{c.raw ? v.t : v}</b>
            </button>
          );
        })}
      </div>
      {children}
    </article>
  );
}

/* One card per team (the user, 12 Dec 2026: Cards view = cards, Table view =
   the report table). "Show HQ" opens a card per HQ inside it, as the old
   SummaryCards did; an opened team spans the whole row on desktop. */
function TeamCards({ kind, groups, onOpen }) {
  const [open, setOpen] = useState(() => (groups.length === 1 ? { [groups[0].label]: true } : {}));
  return (
    <section className={sty.cards} aria-label="Teams">
      {groups.map((g) => {
        const isOpen = !!open[g.label];
        return (
          <UnitCard key={g.label} kind={kind} dept={g.label} row={g.row} wide={isOpen} onOpen={onOpen}
            title={<><span className={sty.cardName}>{g.short}</span>{g.hqs.length > 0 && <span className={sty.count}>{g.hqs.length} HQ</span>}</>}>
            {g.hqs.length > 0 && (
              <>
                <button type="button" className={sty.cardToggle} aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [g.label]: !o[g.label] }))}>
                  {isOpen ? 'Hide HQ' : 'Show HQ'} <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                </button>
                {isOpen && (
                  <div className={sty.hqCards}>
                    {g.hqs.map((h) => (
                      <UnitCard key={h.label} nested kind={kind} dept={g.label} hq={h.label} row={h.row} onOpen={onOpen}
                        title={<span className={sty.cardHqTitle}>{h.label}</span>} />
                    ))}
                  </div>
                )}
              </>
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

  const model = useMemo(() => {
    const scale = (o) => {
      if (!lakhs || !o) return o;
      const out = {};
      for (const [k, v] of Object.entries(o)) out[k] = typeof v === 'number' && !/qty|_pct$/.test(k) ? v * 1e5 : v;
      return out;
    };
    const rows = (data?.rows || []).map(scale);
    const groups = rows
      .filter((r) => num(r.level ?? r.indent) === 0 && known(r.label))
      .map((r) => ({
        label: r.label, short: shortDept(r.label), row: r,
        hqs: (r._children || []).filter((h) => known(h.label)).map((h) => ({ label: h.label, row: scale(h) }))
          .sort((a, b) => K.main(b.row) - K.main(a.row)),
      }))
      .sort((a, b) => K.main(b.row) - K.main(a.row));
    const sum = (k) => groups.reduce((s, g) => s + pick(g.row, k), 0);
    const tot = data?.totals && Object.keys(data.totals).length ? scale(data.totals) : null;
    const T = (k) => (tot && tot[k] != null ? num(tot[k]) : sum(k));
    return { groups, T, today: scale(data?.todayTotals || {}) };
  }, [data, lakhs, K]);

  /* The page header's chips (the user, 12 Dec 2026: the overview amounts in
     the header) and the period the figures cover. */
  const summary = useMemo(() => {
    if (!model.groups.length) return null;
    const { T } = model;
    const range = view?.state?.controls?.dateRange;
    const period = range?.start ? new Date(range.start + 'T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '';
    if (kind === 'primary') {
      const inc = T('inc_primary'), tgt = T('target_value'), tInc = pick(model.today, 'inc_primary');
      return { period, stats: [
        { value: inr(inc), label: tgt ? `${pct(ratio(inc, tgt))} achieved` : 'Inc. Primary', tone: inc < 0 ? 'red' : 'default' },
        { value: inr(tgt), label: 'Target' },
        ...(showToday ? [{ value: inr(tInc), label: 'Today', tone: tInc < 0 ? 'red' : 'default' }] : [{ value: inr(T('credit_note')), label: 'Returns', tone: 'red' }]),
      ] };
    }
    const sv = T('sales_value'), tgt = T('target_value');
    return { period, stats: [
      { value: inr(sv), label: tgt ? `${pct(ratio(sv, tgt))} achieved` : 'Sales' },
      { value: inr(tgt), label: 'Target' },
      { value: inr(T('closing_balance')), label: 'Closing' },
    ] };
  }, [model, kind, showToday, view?.state?.controls?.dateRange]);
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
        <Fig lead label="Inc. Primary" value={inr(inc)} sub={<><Bar r={a} /><span><b style={{ color: a < 0 ? RED : TEXT }}>{pct(a)}</b> of {inr(tgt)}</span></>} />
        <Fig label="Gross" value={inr(T('gross_primary'))} color={GREEN} />
        <Fig label="Returns" value={inr(T('credit_note'))} color={RED} />
        <Fig label="Offers" value={inr(T('claim') + T('prod_offer') + T('inv_offer'))} />
        {showToday && <Fig label="Need / day" value={needPerDay > 0 ? inr(needPerDay) : 'Met'} sub={`${daysLeft} days left`} color={needPerDay > 0 ? undefined : GREEN} />}
      </>
    );
  } else {
    const s = T('sales_value'), tgt = T('target_value'), a = ratio(s, tgt), g = growth(s, T('last_month_sales_value') || null);
    band = (
      <>
        <Fig lead label="Sales" value={inr(s)} sub={tgt ? <><Bar r={a} /><span><b style={{ color: a < 0 ? RED : TEXT }}>{pct(a)}</b> of {inr(tgt)}</span></> : `${nos(T('sales_qty'))} Nos`} />
        <Fig label="Closing" value={inr(T('closing_balance'))} sub={`${nos(T('closing_qty'))} Nos`} />
        <Fig label="Sold" value={`${nos(T('sales_qty'))} Nos`} />
        <Fig label="vs last month" value={g.t} color={g.c} />
      </>
    );
  }

  return (
    <div className={sty.wrap}>
      <section className={sty.band} aria-label="Summary">{band}</section>
      {kind === 'primary' && showToday && <TodayStrip today={model.today} needPerDay={needPerDay} />}
      {extra}
      <TeamCards kind={kind} groups={groups} onOpen={onOpen} />
    </div>
  );
}
