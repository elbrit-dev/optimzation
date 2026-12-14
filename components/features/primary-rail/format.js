/* Money, dates and pace for the Primary side-bar view. */

const num = (v) => Number(v) || 0;

/* ₹ in Indian units for tight places: ₹1.25 Cr, ₹37.2 L, ₹18.9 K. */
export function short(v) {
  const n = num(v), a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(a >= 1e6 ? 1 : 2)} L`;
  if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(1)} K`;
  return `${s}₹${Math.round(a)}`;
}

/* The full figure, one level down (opened cards), as the old cards wrote it. */
export function full(v) {
  const n = num(v);
  return `${n < 0 ? '−' : ''}₹ ${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export const pctText = (r) => (r == null || !isFinite(r) ? '—' : `${r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(Math.abs(r) >= 1 ? 0 : 1)}%`);

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => iso(new Date());

export function thisMonth() {
  const d = new Date();
  return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
}

/* Where the period stands today. `live` while today is inside it: `frac` is
   the share of its days gone (today counted), `left` the days still to bill
   (today counted, as the Need / day figure always has). */
export function paceOf(from, to) {
  const a = new Date(`${from}T00:00:00`), b = new Date(`${to}T00:00:00`);
  const t = new Date(`${todayISO()}T00:00:00`);
  const day = 864e5;
  const total = Math.round((b - a) / day) + 1;
  if (t < a) return { live: false, future: true, total };
  if (t > b) return { live: false, total };
  const gone = Math.round((t - a) / day) + 1;
  return { live: true, total, gone, left: total - gone + 1, frac: gone / total };
}

/* The one status word a unit gets. Bars stay green whatever this says (the
   user, 12 Dec 2026); the word and its dot carry the judgement. */
export function statusOf(f, pace) {
  if (!f.target) return null;
  const a = f.inc / f.target;
  if (f.inc < 0) return { k: 'far', t: 'Returns over sales', c: '#b42318' };
  if (!pace?.live) return a >= 1 ? { k: 'ahead', t: 'Target met', c: '#067647' } : { k: 'far', t: 'Short', c: '#b42318' };
  if (a >= pace.frac) return { k: 'ahead', t: 'Ahead', c: '#067647' };
  if (a >= pace.frac / 2) return { k: 'behind', t: 'Behind', c: '#b54708' };
  return { k: 'far', t: 'Far behind', c: '#b42318' };
}

export const initials = (s) => String(s || '')
  .replace(/\s*-\s*ELPL$/i, '')
  .replace(/^HQ[-\s]*/i, '')
  .replace(/[^A-Za-z0-9 ]/g, ' ')
  .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '·';

/* "Aura & Proxima Chennai - ELPL" → "Aura & Proxima Chennai". */
export const shortTeam = (s) => String(s || '').replace(/\s*-\s*ELPL$/i, '');

/* Month-end at the rate of the days already closed (today is still filling,
   so it is not part of the rate). Null before 3 closed days: a forecast off
   one or two days is a guess. `days` [{date, inc}] for the unit. */
export function forecastOf(inc, days, pace) {
  if (!pace?.live || pace.gone - 1 < 3) return null;
  const t = todayISO();
  const closed = (days || []).filter((d) => d.date < t);
  const doneSum = closed.length ? closed.reduce((s, d) => s + d.inc, 0) : inc;
  const rate = doneSum / (pace.gone - 1);
  // Returns-heavy stretches would project a loss: no forecast then.
  if (!(inc > 0) || !(rate > 0)) return null;
  return { rate, end: inc + rate * Math.max(0, pace.left - 1) };
}

/* Growth against the comparison stretch; null when there is nothing to
   compare with. */
export function growthOf(now, before) {
  // Only between two positive figures: a swing through zero reads as nonsense.
  if (before == null || !(Number(before) > 0) || !(Number(now) >= 0)) return null;
  return (Number(now) - Number(before)) / Math.abs(Number(before));
}
export const growthText = (g) => (g == null ? '' : `${g >= 0 ? '▲' : '▼'} ${g > 9.99 ? '999%+' : `${Math.abs(g * 100).toFixed(Math.abs(g) >= 1 ? 0 : 1)}%`}`);

/* The few units that hold most of what is left to bill: largest first until
   half of it is covered (at most 5), and only when that is a few of many. */
export function gapSet(kids) {
  const gaps = kids.map((k) => ({ name: k.name, gap: Math.max(0, (k.f.target || 0) - k.f.inc) })).filter((g) => g.gap > 0).sort((a, b) => b.gap - a.gap);
  const total = gaps.reduce((s, g) => s + g.gap, 0);
  if (!total || gaps.length < 4) return null;
  const pick = [];
  let sum = 0;
  for (const g of gaps) { if (sum >= total * 0.5 || pick.length >= 5) break; pick.push(g.name); sum += g.gap; }
  return { names: new Set(pick), sum, total, share: sum / total };
}

/* "Dec 2026 · Day 14 of 31" while the month runs, else "Nov 2026" or
   "Apr – Dec 2026": the line under the page title. */
export function periodLabel(from, to) {
  const a = new Date(`${from}T00:00:00`), b = new Date(`${to}T00:00:00`);
  const m = (d) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const base = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? m(a) : `${a.toLocaleDateString('en-IN', { month: 'short' })} – ${m(b)}`;
  const pace = paceOf(from, to);
  return pace.live ? `${base} · Day ${pace.gone} of ${pace.total}` : base;
}
