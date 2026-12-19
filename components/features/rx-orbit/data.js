/* RxOrbit — the team's doctor capture, as the signed-in person (19 Dec 2026).

   One ERP API, "RxOrbit Team API" (erp/server-scripts/rx_orbit_team.py),
   read with the person's own token:
     rx_orbit_team               the team tree: every seat under the caller,
                                 its doctors counted once per manager
     rx_orbit_team?only=total    the caller's totals (the home widget)
     rx_orbit_team?seat=<seat>   one seat's own doctors
   RBM and above only; anyone else gets { allowed: false }.

   Done = clinic on the map AND visiting card saved (the ERP RxOrbit's
   "Fully captured"). Today = doctors done today (the later of the two today).
   The user (19 Dec 2026): an SM / RBM needs, person by person, how many
   doctors are done, how many are left, and today's -- nothing more. */

import { ERP_GRAPHQL_URL, getToken } from '../../../lib/erp/client';

const origin = (url) => new URL(url || ERP_GRAPHQL_URL).origin;
const auth = (t) => (/^(token|bearer|basic)\s/i.test(t) ? t : `token ${t}`);

export async function rxCall(params = {}, { token = getToken(), url } = {}) {
  if (!token) throw new Error('Not signed in');
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${origin(url)}/api/method/rx_orbit_team${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: auth(token), Accept: 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.exc_type) throw new Error(json.exc_type || `ERP request failed (${res.status})`);
  return json.message || {};
}

/* ---- figures ---- */
export const figs = (a = []) => ({ doctors: +a[0] || 0, clinic: +a[1] || 0, card: +a[2] || 0, both: +a[3] || 0 });
export const share = (f) => (f.doctors ? f.both / f.doctors : 0);
export const toDo = (f) => Math.max(0, f.doctors - f.both);
/* under 10% one decimal, so a start (0.3%) does not read as nothing (0%) */
export const pctText = (r) => (r > 0 && r < 0.1 ? `${(r * 100).toFixed(1)}%` : `${Math.round(r * 100)}%`);
/* green / amber / red, as the survey team view */
export const toneOf = (r) => (r >= 0.8 ? '#067647' : r >= 0.4 ? '#b54708' : '#b42318');
export const nos = (n) => (Number(n) || 0).toLocaleString('en-IN');
/* every doctor in exactly one of four: done / map only / card only / not yet */
export const split = (f) => ({
  done: f.both,
  map: Math.max(0, f.clinic - f.both),
  card: Math.max(0, f.card - f.both),
  none: Math.max(0, f.doctors - f.clinic - f.card + f.both),
});
export const PART = [
  ['done', 'Done', '#16a34a'],
  ['map', 'Map only', '#2e90fa'],
  ['card', 'Card only', '#f79009'],
  ['none', 'Not yet', '#e4e7ec'],
];
/* the last 7 days: map pins + cards */
export const weekOf = (a) => (a?.wkMap?.[7] || 0) + (a?.wkCard?.[7] || 0);
const DAY = 864e5;
const dayNum = (iso) => (iso ? Math.floor(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / DAY) : null);
export function agoText(iso, today) {
  const a = dayNum(iso), t = dayNum(today) ?? Math.floor(Date.now() / DAY);
  if (a == null) return 'Never';
  const d = t - a;
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 30) return `${d} days ago`;
  return dayLabel(iso);
}
export const idleDays = (iso, today) => {
  const a = dayNum(iso), t = dayNum(today) ?? Math.floor(Date.now() / DAY);
  return a == null ? Infinity : t - a;
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayLabel = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${+m[3]} ${MON[+m[2] - 1]}` : '';
};

/* ---- names ---- */
export const hqLabel = (s) => String(s || '').replace(/^HQ[-\s]+/i, '');
export const shortTeam = (s) => String(s || '').replace(/\s*-\s*ELPL$/i, '');
export function gradeOf(seat) {
  const g = String(seat || '').split('-')[0].replace(/[0-9]/g, '').toUpperCase();
  return g === 'GM' ? 'GM' : g;
}
export const initials = (s) => String(s || '').replace(/[^A-Za-z ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '·';

/* ---- the team tree ---- */
function model(m) {
  const cols = m.cols || [];
  const at = (row, c) => row[cols.indexOf(c)];
  const bySeat = new Map();
  (m.seats || []).forEach((row) => {
    const seat = at(row, 'seat');
    const people = (at(row, 'people') || []).map(([emp, name]) => ({ emp, name }));
    bySeat.set(seat, {
      seat,
      parent: at(row, 'parent') || '',
      hq: at(row, 'hq') || '',
      dept: at(row, 'dept') || '',
      people,
      label: people.length ? people.map((p) => p.name).join(', ') : 'Vacant',
      vacant: !people.length,
      grade: gradeOf(seat),
      f: figs(['doctors', 'clinic', 'card', 'both'].map((c) => at(row, c))),
      own: figs(['own_doctors', 'own_clinic', 'own_card', 'own_both'].map((c) => at(row, c))),
      act: { wkMap: at(row, 'wk_map') || [], wkCard: at(row, 'wk_card') || [], last: at(row, 'last') || '' },
      // null until the API sends it (an older ERP copy): Today is then hidden
      td: cols.includes('done_today') ? Number(at(row, 'done_today')) || 0 : null,
      tdOwn: cols.includes('own_done_today') ? Number(at(row, 'own_done_today')) || 0 : null,
      kids: [],
    });
  });
  bySeat.forEach((n) => { if (n.parent && bySeat.has(n.parent)) bySeat.get(n.parent).kids.push(n.seat); });
  return { root: m.root, me: m.me || {}, cards: !!m.cards, at: m.at, today: m.today || '', bySeat };
}

/* One tree read shared by every page; the top page (and Refresh) reads it
   again, the pages below reuse it for 5 minutes. */
let tree = null;
export function getTeam({ force = false } = {}) {
  const token = getToken() || '';
  if (!force && tree && tree.token === token && Date.now() - tree.at < 5 * 60e3) return tree.promise;
  const promise = rxCall().then((m) => {
    if (m.allowed === false) throw new Error('For RBM and above');
    return model(m);
  });
  tree = { token, at: Date.now(), promise };
  promise.catch(() => { if (tree?.promise === promise) tree = null; });
  return promise;
}
/* Names for the path: every page carries its chain (cached pages too). */
const NAMES = new Map();
export function registerNames(data) {
  (data?.chain || []).forEach(([k, v]) => NAMES.set(k, v));
  (data?.kids || []).forEach((k) => { if (k.kind !== 'doctor') NAMES.set(k.name, k.kind === 'own' ? 'Own doctors' : k.vacant ? `Vacant · ${k.seat}` : k.label); });
}

export async function fetchDoctors(seat, today) {
  const m = await rxCall({ seat });
  const day = m.today || today || '';
  const cols = m.cols || [];
  const at = (row, c) => row[cols.indexOf(c)];
  return (m.doctors || []).map((row) => {
    const mapAt = at(row, 'clinic_at') || '';
    const cardAt = at(row, 'card_at') || '';
    const clinic = !!mapAt, card = !!cardAt;
    const done = clinic && card;
    const doneAt = done ? (mapAt > cardAt ? mapAt : cardAt) : '';
    return { kind: 'doctor', name: at(row, 'name'), doctor: at(row, 'doctor') || at(row, 'name'), spec: at(row, 'spec') || '', town: at(row, 'town') || '', clinic, card, mapAt, cardAt, done, doneAt, doneToday: !!day && doneAt === day };
  });
}

const OWN = 'own:';
export const ownKey = (seat) => `${OWN}${seat}`;
export const isOwn = (k) => String(k || '').startsWith(OWN);
const seatOf = (k) => (isOwn(k) ? k.slice(OWN.length) : k);

const withDoctors = (m, n) => n.kids.map((s) => m.bySeat.get(s)).filter((k) => k && k.f.doctors > 0);
function seatKid(m, n) {
  return { kind: 'seat', name: n.seat, seat: n.seat, label: n.label, vacant: n.vacant, grade: n.grade, hq: n.hq, dept: n.dept, people: n.people, f: n.f, own: n.own, act: n.act, td: n.td, team: withDoctors(m, n).length };
}
function chainOf(m, node) {
  const out = [];
  for (let n = node, i = 0; n && i < 30; n = m.bySeat.get(n.parent), i += 1) {
    out.unshift([n.seat, n.vacant ? `Vacant · ${n.seat}` : n.label]);
    if (n.seat === m.root) break;
  }
  return out;
}

/* A page of the drill: a seat's team (its seats + its own doctors), or a
   seat's doctors when it has nobody under it (or "Own doctors"). */
export async function fetchPage(path) {
  const m = await getTeam({ force: path.length === 0 });
  const last = path[path.length - 1];
  const node = m.bySeat.get(last ? seatOf(last) : m.root);
  if (!node) throw new Error('Not in your team');
  const chain = chainOf(m, node);
  const kidSeats = withDoctors(m, node);
  if (isOwn(last) || !kidSeats.length) {
    const kids = await fetchDoctors(node.seat, m.today);
    const f = isOwn(last) ? node.own : node.f;
    const td = kids.filter((k) => k.doneToday).length;
    return { kind: 'doctors', node: seatKid(m, node), own: isOwn(last), total: f, td, act: isOwn(last) ? null : node.act, today: m.today, cards: m.cards, chain, kids };
  }
  const kids = kidSeats.map((n) => seatKid(m, n));
  if (node.own.doctors > 0) kids.push({ kind: 'own', name: ownKey(node.seat), seat: node.seat, label: 'Own doctors', grade: node.grade, hq: node.hq, dept: node.dept, f: node.own, act: null, td: node.tdOwn, team: 0 });
  return { kind: 'team', node: seatKid(m, node), total: node.f, td: node.td, act: node.act, today: m.today, cards: m.cards, chain, kids };
}

/* The path's name for a seat. */
export const nameOf = (key) => (isOwn(key) ? 'Own doctors' : NAMES.get(key) || key);
