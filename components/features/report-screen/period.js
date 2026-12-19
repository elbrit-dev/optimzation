/* Month ranges for report pages (15 Dec 2026, from the Primary side-bar view).
   A range is [from, to] as 'YYYY-MM-DD'. */

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => iso(new Date());

export function thisMonth() {
  const d = new Date();
  return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
}

/* Where the period stands today. `live` while today is inside it: `frac` is
   the share of its days gone (today counted), `left` the days still to go
   (today counted). */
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

/* "Dec 2026 · Day 14 of 31" while the month runs, else "Nov 2026" or
   "Apr – Dec 2026": the line under the page title. */
export function periodLabel(from, to) {
  const a = new Date(`${from}T00:00:00`), b = new Date(`${to}T00:00:00`);
  const m = (d) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const base = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? m(a) : `${a.toLocaleDateString('en-IN', { month: 'short' })} – ${m(b)}`;
  const pace = paceOf(from, to);
  return pace.live ? `${base} · Day ${pace.gone} of ${pace.total}` : base;
}

/* Last whole month: where Secondary opens (it is entered after the month). */
export function lastMonth() {
  const d = new Date();
  return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))];
}
