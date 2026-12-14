/* Charts for the Primary side-bar view (14 Dec 2026).

   PaceChart   the scope's month so far: the running total (green line) against
               the straight line to target (dashed), with each day's inc.
               primary as a faint bar underneath. Behind = the green line under
               the dashed one -- readable without a single number.
   DayBars     one tiny bar per day for a card: when the money came in.
   MixBars     where gross went: returns and offers against gross, with what
               is left as inc. primary. */

import { useMemo } from 'react';
import { Bar, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { short } from './format';
import sty from './PrimaryRail.module.css';

const GREEN = '#16a34a', RED = '#dc2626', INK = '#0b1220';

const dayLabel = (iso) => {
  const s = String(iso || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return String(Number(s.slice(8)));
  if (/^\d{4}-\d{2}$/.test(s)) return new Date(`${s}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });
  return s;
};
const fullDay = (iso) => {
  const s = String(iso || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (/^\d{4}-\d{2}$/.test(s)) return new Date(`${s}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  return s;
};

function PaceTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className={sty.tip}>
      <b>{fullDay(p.date)}</b>
      <span>Day <i style={{ color: p.inc < 0 ? RED : INK }}>{short(p.inc)}</i></span>
      {p.cum != null && <span>So far <i style={{ color: GREEN }}>{short(p.cum)}</i></span>}
      {p.fc != null && p.cum == null && <span>Forecast <i style={{ color: GREEN }}>{short(p.fc)}</i></span>}
      {p.prev != null && <span>Last time <i style={{ color: '#667085' }}>{short(p.prev)}</i></span>}
      {p.plan != null && <span>Pace <i>{short(p.plan)}</i></span>}
    </div>
  );
}

/* `days` [{date, inc}], `target` for the period, `todayISO` cuts the running
   line at today while the period is still going. `prev` is the comparison
   stretch day by day (its own running total is the grey line) and
   `forecast` {rate} carries the green line on, dotted, to the period's end. */
export function PaceChart({ days, target, todayISO, prev = null, forecast = null, prevLabel = '' }) {
  const data = useMemo(() => {
    const n = days.length;
    let cum = 0, pcum = 0, lastCum = null, lastI = -1;
    const out = days.map((d, i) => {
      const future = todayISO && d.date > todayISO;
      if (!future) { cum += d.inc; lastCum = cum; lastI = i; }
      if (prev && i < prev.length) pcum += prev[i];
      return {
        date: d.date,
        inc: future ? 0 : d.inc,
        cum: future ? null : cum,
        prev: prev && i < prev.length ? pcum : null,
        plan: target > 0 && n ? (target * (i + 1)) / n : null,
        fc: null,
      };
    });
    if (forecast && lastI >= 0 && lastI < n - 1) {
      for (let i = lastI; i < n; i++) out[i].fc = lastCum + forecast.rate * (i - lastI);
    }
    return out;
  }, [days, target, todayISO, prev, forecast]);
  if (data.length < 2) return null;
  const interval = data.length > 16 ? Math.ceil(data.length / 8) - 1 : 0;
  const hasPrev = data.some((p) => p.prev != null);
  const hasFc = data.some((p) => p.fc != null);
  return (
    <div className={sty.paceWrap}>
      <div className={sty.paceChart} role="img" aria-label="Running total against pace to target">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
            <XAxis dataKey="date" tickFormatter={dayLabel} interval={interval} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#8a93a3' }} height={16} />
            <YAxis yAxisId="c" hide domain={[(min) => Math.min(0, min), (max) => Math.max(max, target || 0)]} />
            <YAxis yAxisId="d" hide orientation="right" domain={[(min) => Math.min(0, min), (max) => max * (target > 0 ? 3 : 1.4)]} />
            <Tooltip content={<PaceTip />} cursor={{ fill: 'rgba(15,23,42,.04)' }} />
            <Bar yAxisId="d" dataKey="inc" radius={[2, 2, 0, 0]} isAnimationActive={false}>
              {data.map((p) => <Cell key={p.date} fill={p.inc < 0 ? '#fecaca' : '#bbf7d0'} />)}
            </Bar>
            {target > 0 && <Line yAxisId="c" dataKey="plan" stroke="#98a2b3" strokeDasharray="4 4" strokeWidth={1.25} dot={false} isAnimationActive={false} />}
            {hasPrev && <Line yAxisId="c" dataKey="prev" stroke="#c4cad4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
            {hasFc && <Line yAxisId="c" dataKey="fc" stroke={GREEN} strokeOpacity={0.6} strokeDasharray="2 3" strokeWidth={2} dot={false} isAnimationActive={false} />}
            <Line yAxisId="c" dataKey="cum" stroke={GREEN} strokeWidth={2.25} dot={false} connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className={sty.legend} aria-hidden="true">
        <span><i className={sty.lgNow} />Now</span>
        {hasFc && <span><i className={sty.lgFc} />Forecast</span>}
        {target > 0 && <span><i className={sty.lgPace} />Pace</span>}
        {hasPrev && <span><i className={sty.lgPrev} />{prevLabel || 'Before'}</span>}
      </div>
    </div>
  );
}

/* One bar per day, no axes: small enough for every card. */
export function DayBars({ days, todayISO }) {
  const pts = useMemo(() => days.filter((d) => !todayISO || d.date <= todayISO), [days, todayISO]);
  const max = Math.max(1, ...pts.map((d) => Math.abs(d.inc)));
  if (pts.length < 2) return null;
  return (
    <div className={sty.dayBars} aria-hidden="true">
      {pts.map((d) => (
        <span key={d.date} title={`${fullDay(d.date)} · ${short(d.inc)}`}
          style={{ height: `${Math.max(d.inc ? 8 : 0, (Math.abs(d.inc) / max) * 100)}%`, background: d.inc < 0 ? RED : d.inc ? GREEN : 'transparent' }} />
      ))}
    </div>
  );
}

/* Gross, what returns and offers took from it, and inc. primary. Widths are
   shares of gross; a negative inc. primary shows as a red sliver. */
export function MixBars({ f }) {
  const g = Math.max(Math.abs(f.gross), 1);
  const rows = [
    { l: 'Gross', v: f.gross, c: '#0b1220' },
    { l: 'Returns', v: f.ret, c: RED },
    { l: 'Offers', v: f.offers, c: '#b54708' },
    { l: 'Inc. Primary', v: f.inc, c: f.inc < 0 ? RED : GREEN, strong: true },
  ];
  return (
    <div className={sty.mix}>
      {rows.map((r) => (
        <div key={r.l} className={sty.mixRow}>
          <span className={sty.mixL}>{r.l}</span>
          <span className={sty.mixTrack}><span style={{ width: `${Math.min(100, (Math.abs(r.v) / g) * 100)}%`, background: r.c }} /></span>
          <b className={sty.mixV} style={{ color: r.v < 0 ? RED : r.strong ? GREEN : undefined }}>{short(r.v)}</b>
        </div>
      ))}
    </div>
  );
}

export { fullDay, dayLabel };
