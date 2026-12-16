/* Charts for the Primary side-bar view (14 Dec 2026; plain bars 15 Dec 2026).

   SalesBars   one group per day (or per month when several are picked): Inc.
               primary, sales (gross) and offers as bars, returns as a red
               line (the user, 15 Dec 2026 -- no pace / forecast lines). Every
               day or month gets room of its own; more than fits scrolls
               sideways, opening on the latest.
   MixBars     where gross went: inc. primary first, then gross, returns and
               offers. */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { short } from './format';
import sty from './PrimaryRail.module.css';

const RED = '#dc2626';
export const SERIES = [
  { k: 'inc', l: 'Inc.', c: '#16a34a' },
  { k: 'gross', l: 'Sales', c: '#cbd2dc' },
  { k: 'offers', l: 'Offers', c: '#f59e0b' },
];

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

/* A flowing line through the points (monotone cubic: smooth, and never
   swings past a point -- so it never dips below zero or above a peak). */
function smoothPath(xy) {
  const n = xy.length;
  if (n < 2) return n ? `M${xy[0][0]},${xy[0][1]}` : '';
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((xy[i + 1][1] - xy[i][1]) / (xy[i + 1][0] - xy[i][0]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let out = `M${xy[0][0]},${xy[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = xy[i], [x1, y1] = xy[i + 1], dx = (x1 - x0) / 3;
    out += ` C${x0 + dx},${y0 + m[i] * dx} ${x1 - dx},${y1 - m[i + 1] * dx} ${x1},${y1}`;
  }
  return out;
}

const tick = (v) => short(v).replace(/\.0+(?=\D|$)/, '');

/* A round number at or above v (1, 2, 2.5, 5 × 10^n), for the scale lines. */
function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/* `points` [{date, inc, gross, ret, offers}]. `todayISO` drops the days still
   to come. `size` 'big' (summary, peek: taller, scale lines, a readout of the
   picked day that is also the legend) or 'card' (short, each month's inc.
   under it).

   Each day is ONE bar: sales (grey) with inc. primary (green) drawn inside it
   -- they are often the same, and two equal bars side by side only doubled the
   noise; the grey left above the green is what returns took. Offers are the
   thin orange bar beside it; returns the flowing red line with a soft fill. */
/* `series` / `line` rename and recolour the bars and the line (Secondary:
   sales in target, primary beside, closing stock as the line). */
const RET_LINE = { l: 'Returns', c: RED, bad: true };
export function SalesBars({ points, todayISO = null, size = 'big', series = SERIES, line: lineDef = RET_LINE }) {
  const pts = useMemo(() => (points || []).filter((p) => !todayISO || String(p.date).length !== 10 || p.date <= todayISO), [points, todayISO]);
  const monthly = pts.length > 0 && String(pts[0].date).length === 7;
  const card = size === 'card';
  const [pick, setPick] = useState(null);
  const scroller = useRef(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [pts.length]);
  if (pts.length < (card ? 2 : 1) || !pts.some((p) => p.inc || p.gross || p.ret || p.offers)) return null;
  // Above zero: sales, inc., offers and the returns line; below zero: a
  // negative inc. (the user, 15 Dec 2026). The space below is only as deep
  // as the biggest negative needs.
  const top = Math.max(1, ...pts.flatMap((p) => [Math.max(0, p.inc), p.gross, p.offers || 0, Math.abs(p.ret)]));
  const max = card ? top : niceMax(top);
  const low = Math.max(0, ...pts.map((p) => -Math.min(0, p.inc)));
  const all = max + low;
  const zero = (low / all) * 100; // % of the plot under zero
  // Anything not zero gets at least 3px, so a ₹781 day next to a ₹2 L one
  // still shows (the user, 15 Dec 2026).
  const tall = (v, of) => (v ? `max(3px, ${Math.min(100, (Math.abs(v) / of) * 100)}%)` : '0');
  const h = (v) => tall(v || 0, max);
  const hLow = (v) => tall(v || 0, low || 1);
  const up = (v) => zero + (Math.min(Math.abs(v || 0), max) / all) * 100; // % from the bottom
  const colW = card ? 50 : monthly ? 72 : 32;
  const n = pts.length;
  const i = pick != null && pick < n ? pick : n - 1;
  const at = pts[i];
  const xy = pts.map((p, j) => [((j + 0.5) / n) * 100, 100 - up(p.ret)]);
  const line = smoothPath(xy);
  const hasRet = pts.some((p) => p.ret);
  return (
    <div className={sty.sb} data-size={size}>
      {!card && (
        <div className={sty.sbRead}>
          <b>{fullDay(at.date)}</b>
          {series.map((s) => (
            <span key={s.k}><i style={{ background: s.c }} />{s.l}<em style={at[s.k] < 0 ? { color: RED } : undefined}>{short(at[s.k] || 0)}</em></span>
          ))}
          <span><i className={sty.sbRetKey} style={lineDef.bad ? undefined : { borderTopColor: lineDef.c }} />{lineDef.l}<em style={at.ret && lineDef.bad ? { color: RED } : undefined}>{short(at.ret)}</em></span>
        </div>
      )}
      <div className={sty.sbFrame}>
        {!card && (
          <div className={sty.sbGrid} aria-hidden="true">
            <span style={{ bottom: '100%' }}><small>{tick(max)}</small></span>
            <span style={{ bottom: `${zero + (100 - zero) / 2}%` }}><small>{tick(max / 2)}</small></span>
            {low > 0 && <span className={sty.sbZero} style={{ bottom: `${zero}%` }}><small>0</small></span>}
          </div>
        )}
        <div ref={scroller} className={sty.sbScroll}>
          <div className={sty.sbInner} style={{ width: `max(100%, ${n * colW}px)`, '--n': n }}>
            <div className={sty.sbPlot}>
              {hasRet && (
                <svg className={sty.sbLine} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <path d={`${line} L${xy[n - 1][0]},${100 - zero} L${xy[0][0]},${100 - zero} Z`} fill={lineDef.c} fillOpacity="0.07" stroke="none" />
                </svg>
              )}
              {pts.map((p, j) => {
                const Col = card ? 'span' : 'button';
                return (
                  <Col key={p.date} {...(card ? {} : { type: 'button', onClick: () => setPick(j), onMouseEnter: () => setPick(j), 'aria-pressed': j === i })}
                    className={sty.sbCol} data-on={!card && j === i ? '1' : '0'} title={`${fullDay(p.date)} · ${series[0].l} ${short(p.inc)} · ${series[1].l} ${short(p.gross)}`}>
                    <span className={sty.sbUp} style={{ bottom: `${zero}%` }}>
                      <span className={sty.sbPair}>
                        <span className={sty.sbSales} style={{ height: h(p.gross) }} />
                        {p.inc > 0 && <span className={sty.sbInc} style={{ height: h(p.inc), background: series[0].c }} />}
                      </span>
                      <span className={sty.sbOff} style={{ height: h(p.offers), ...(series[2]?.c !== SERIES[2].c ? { background: series[2].c } : {}) }} />
                    </span>
                    {low > 0 && (
                      <span className={sty.sbDown} style={{ top: `${100 - zero}%` }}>
                        <span className={sty.sbPair}>{p.inc < 0 && <span className={sty.sbNeg} style={{ height: hLow(p.inc) }} />}</span>
                        <span className={sty.sbOff} />
                      </span>
                    )}
                  </Col>
                );
              })}
              {low > 0 && <span className={sty.sbZeroLine} style={{ bottom: `${zero}%` }} aria-hidden="true" />}
              {hasRet && (
                <svg className={sty.sbLine} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <path d={line} fill="none" stroke={lineDef.c} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                </svg>
              )}
              {hasRet && pts.map((p, j) => (p.ret ? <span key={p.date} className={sty.sbDot} style={{ left: `${xy[j][0]}%`, bottom: `${up(p.ret)}%`, ...(lineDef.bad ? {} : { borderColor: lineDef.c }) }} /> : null))}
            </div>
            <div className={sty.sbAxis}>
              {pts.map((p, j) => (
                <span key={p.date} data-on={!card && j === i ? '1' : '0'}>
                  {card && <b style={p.inc < 0 ? { color: RED } : undefined}>{short(p.inc)}</b>}
                  <small>{dayLabel(p.date)}</small>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Inc. primary first, then gross and what returns and offers took from it.
   Widths are shares of gross; a negative inc. primary shows red. */
export function MixBars({ f }) {
  const g = Math.max(Math.abs(f.gross), 1);
  const rows = [
    { l: 'Inc. Primary', v: f.inc, c: f.inc < 0 ? RED : '#16a34a', strong: true },
    { l: 'Gross', v: f.gross, c: '#0b1220' },
    { l: 'Returns', v: f.ret, c: RED },
    { l: 'Offers', v: f.offers, c: '#b54708' },
  ];
  return (
    <div className={sty.mix}>
      {rows.map((r) => (
        <div key={r.l} className={sty.mixRow}>
          <span className={sty.mixL}>{r.l}</span>
          <span className={sty.mixTrack}><span style={{ width: `${Math.min(100, (Math.abs(r.v) / g) * 100)}%`, background: r.c }} /></span>
          <b className={sty.mixV} style={{ color: r.v < 0 ? RED : r.strong ? '#16a34a' : undefined }}>{short(r.v)}</b>
        </div>
      ))}
    </div>
  );
}

export { fullDay, dayLabel };
