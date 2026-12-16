/* Secondary's levels for the drill layout (16 Dec 2026):
   Team › HQ › Customer › Item. The path is [team, hq, customer]; env is
   { from, to, range }. Module level, so cards keep their identity. */

import { fetchLevel, scopeOf } from './data';
import { CustomerCard, ItemCard, PersonCard, SecondarySummary, UnitCard, hqLabel, ratio, statusSec } from './cards';
import { fetchPeopleCustomers, fetchPeopleLevel, personName, registerPeople } from '../primary-rail/people';
import { initials, pctText, short, shortTeam } from '../primary-rail/format';

const AV = { ahead: ['#dcfce7', '#067647'], far: ['#fee4e2', '#b42318'], none: ['#eef2f6', '#344054'] };
const INK = '#344054';

const fetchFor = (path, env) => fetchLevel({ from: env.from, to: env.to, scope: scopeOf(path) });

const toGo = (k) => Math.max(0, (k.f.target || 0) - k.f.inc);
const byRatio = (k) => (k.f.target ? k.f.inc / k.f.target : Number.POSITIVE_INFINITY);
const unitSorts = [
  ['low', 'Lowest first', (a, b) => byRatio(a) - byRatio(b)],
  ['high', 'Highest first', (a, b) => byRatio(b) - byRatio(a)],
  ['go', 'Most to go', (a, b) => toGo(b) - toGo(a)],
  ['stock', 'Most stock', (a, b) => b.f.cval - a.f.cval],
  ['az', 'A–Z', (a, b) => a.name.localeCompare(b.name)],
];
const unitChips = () => [
  ['far', 'Short', (k) => statusSec(k.f)?.k === 'far'],
  ['ahead', 'Met', (k) => statusSec(k.f)?.k === 'ahead'],
  ['none', 'No sales', (k) => !k.f.inc],
];
function unitRail(kid, label) {
  const s = statusSec(kid.f);
  return {
    label, initials: initials(kid.name),
    value: kid.f.target ? pctText(ratio(kid.f)) : short(kid.f.inc),
    color: s?.c || INK,
    avatar: AV[s?.k || 'none'],
  };
}
function topOf(label, { data }) {
  const t = data?.total;
  if (!t) return { label, value: '', color: INK };
  return { label, value: t.target ? pctText(ratio(t)) : short(t.inc), color: statusSec(t)?.c || INK };
}
const nameOf = (path, env) => (env?.people
  ? (path[4] || (path.length ? personName(path[path.length - 1]) : 'All employees'))
  : (path[2] || (path[1] ? hqLabel(path[1]) : '') || (path[0] ? shortTeam(path[0]) : 'All teams')));
const summary = (ctx) => <SecondarySummary page={ctx.data} title={nameOf(ctx.path, ctx.env)} path={ctx.path} to={ctx.env.to} />;
function mini({ data, path, env }) {
  const f = data.total, s = statusSec(f);
  return { name: nameOf(path, env), value: short(f.inc), pct: f.target ? pctText(ratio(f)) : null, pctColor: s?.c };
}
const unitCard = (kid, ctx) => <UnitCard kid={kid} ctx={ctx} />;
const NONE = 'No secondary in this period';

export const LEVELS = [
  {
    id: 'teams', railLabel: 'Teams', name: shortTeam,
    fetch: fetchFor,
    title: () => 'All teams',
    railTop: (ctx) => topOf('All teams', ctx),
    rail: (kid) => unitRail(kid, shortTeam(kid.name).replace(/^Aura & Proxima\s+/i, 'A&P ')),
    summary, mini,
    chips: unitChips, sorts: unitSorts,
    card: unitCard, empty: NONE,
  },
  {
    id: 'hqs', railLabel: 'HQs', name: hqLabel,
    fetch: fetchFor,
    title: ({ path }) => `${shortTeam(path[0])} · HQs`,
    railTop: (ctx) => topOf(shortTeam(ctx.path[0]), ctx),
    rail: (kid) => unitRail(kid, hqLabel(kid.name)),
    summary, mini,
    chips: unitChips, sorts: unitSorts,
    card: unitCard, empty: NONE,
  },
  {
    id: 'customers', railLabel: 'Customers',
    fetch: fetchFor,
    title: ({ path }) => `${hqLabel(path[1])} · customers`,
    railTop: (ctx) => topOf(hqLabel(ctx.path[1]), ctx),
    rail: (kid) => ({
      label: kid.name, initials: initials(kid.name),
      value: short(kid.f.inc),
      color: kid.f.inc ? '#067647' : INK,
      avatar: AV.none,
    }),
    // The customers page has no target of its own: its HQ's, from the top read.
    patch: (data, { root, path }) => {
      if (data.total.target) return data;
      const h = root?.kids?.find((k) => k.name === path[0])?.subs?.find((x) => x.name === path[1]);
      return h?.f?.target ? { ...data, total: { ...data.total, target: h.f.target, prim: data.total.prim || h.f.prim } } : data;
    },
    summary, mini,
    chips: () => [
      ['sold', 'Sold', (k) => k.f.inc > 0],
      ['none', 'No sales', (k) => !k.f.inc],
    ],
    sorts: [
      ['high', 'Highest first', (a, b) => b.f.inc - a.f.inc],
      ['low', 'Lowest first', (a, b) => a.f.inc - b.f.inc],
      ['stock', 'Most stock', (a, b) => b.f.cval - a.f.cval],
      ['az', 'A–Z', (a, b) => a.name.localeCompare(b.name)],
    ],
    card: (kid, ctx) => <CustomerCard kid={kid} ctx={ctx} />,
    empty: NONE,
  },
  {
    id: 'items', railFrom: 'parent',
    fetch: fetchFor,
    title: ({ path }) => path[2],
    summary, mini,
    chips: () => [
      ['sold', 'Sold', (k) => k.f.qty > 0],
      ['stock', 'In stock', (k) => k.f.cqty > 0],
    ],
    sorts: [
      ['high', 'Highest first', (a, b) => b.f.inc - a.f.inc],
      ['stock', 'Most stock', (a, b) => b.f.cval - a.f.cval],
      ['az', 'A–Z', (a, b) => a.name.localeCompare(b.name)],
    ],
    card: (kid, ctx) => <ItemCard kid={kid} ctx={ctx} />,
    empty: NONE,
  },
];

/* ---- By employee (16 Dec 2026): SM › RBM › ABM › BE › Customer › Item ----
   Primary's people.js on the Secondary report (env.src); from a BE down
   the team view's customers and items pages on that BE's HQ. */

const P_NOUN = ['SMs', 'RBMs', 'ABMs', 'BEs'];
const personLevel = (i) => ({
  id: ['sms', 'rbms', 'abms', 'bes'][i], railLabel: P_NOUN[i], name: personName,
  fetch: fetchPeopleLevel,
  title: () => P_NOUN[i],
  railTop: (ctx) => topOf(i ? personName(ctx.path[i - 1]) : 'All employees', ctx),
  rail: (kid) => ({ ...unitRail(kid, kid.label), initials: initials(kid.label) }),
  searchText: (kid) => `${kid.label} ${kid.seat} ${kid.hq}`,
  prep: (data, ctx) => { registerPeople(data, ctx.env); return null; },
  summary, mini,
  chips: unitChips, sorts: unitSorts,
  card: (kid, ctx) => <PersonCard kid={kid} ctx={ctx} />,
  empty: NONE,
});
const custLevel = LEVELS.find((l) => l.id === 'customers');
const itemLevel = LEVELS.find((l) => l.id === 'items');
const reg = (data, ctx) => { registerPeople(data, ctx.env); return null; };
export const PEOPLE_LEVELS = [
  personLevel(0), personLevel(1), personLevel(2), personLevel(3),
  {
    ...custLevel,
    fetch: fetchPeopleCustomers,
    title: ({ path }) => `${personName(path[3])} · customers`,
    railTop: (ctx) => topOf(personName(ctx.path[3]), ctx),
    patch: undefined,
    prep: reg,
  },
  { ...itemLevel, fetch: fetchPeopleCustomers, prep: reg, title: ({ path }) => path[4] },
];
