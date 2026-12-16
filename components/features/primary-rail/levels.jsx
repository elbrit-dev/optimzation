/* Primary's levels for the drill layout (15 Dec 2026):
   Team › HQ › Customer › Bill. The path is [team, hq, customer]; env is
   { from, to, range, pace } (the month in the page header).

   Defined once here, at module level, so the layout's memoised cards keep
   their identity between renders. */

import { fetchLevel, scopeOf } from './data';
import { fetchPeopleCustomers, fetchPeopleLevel, personName, registerPeople } from './people';
import { BillRow, CustomerCard, GapCallout, NotBilledNote, PersonCard, RED, SalesSummary, UnitCard, hqLabel, ratio } from './cards';
import { forecastOf, gapSet, initials, pctText, short, shortTeam, statusOf } from './format';

const AV = { ahead: ['#dcfce7', '#067647'], behind: ['#fef0c7', '#b54708'], far: ['#fee4e2', '#b42318'], none: ['#eef2f6', '#344054'] };
const INK = '#344054';

const fetchFor = (path, env) => fetchLevel({ from: env.from, to: env.to, scope: scopeOf(path), live: env.pace.live, pace: env.pace });

/* ---- shared by teams and HQs: target, pace, the gap ---- */

const toBill = (k) => Math.max(0, (k.f.target || 0) - k.f.inc);
const byRatio = (k) => (k.f.target ? k.f.inc / k.f.target : Number.POSITIVE_INFINITY);
const unitSorts = [
  ['low', 'Lowest first', (a, b) => byRatio(a) - byRatio(b)],
  ['high', 'Highest first', (a, b) => byRatio(b) - byRatio(a)],
  // Rupees still short of target, biggest first (the user, 15 Dec 2026: in
  // place of the card's old "Gap" tag).
  ['bill', 'Most to bill', (a, b) => toBill(b) - toBill(a)],
  ['az', 'A–Z', (a, b) => a.name.localeCompare(b.name)],
];
function unitChips({ env: { pace }, x }) {
  const st = (k) => (kid) => statusOf(kid.f, pace)?.k === k;
  const gap = x?.gap ? [['gap', 'Big gap', (kid) => x.gap.names.has(kid.name)]] : [];
  return pace.live
    ? [...gap, ['far', 'Far behind', st('far')], ['behind', 'Behind', st('behind')], ['ahead', 'Ahead', st('ahead')]]
    : [['far', 'Short', st('far')], ['ahead', 'Met', st('ahead')]];
}
function unitRail(kid, { env: { pace } }, label) {
  const s = statusOf(kid.f, pace);
  return {
    label, initials: initials(kid.name),
    value: kid.f.target ? pctText(ratio(kid.f)) : short(kid.f.inc),
    color: s?.c || INK,
    avatar: AV[s?.k || 'none'],
  };
}
/* The "All" row: the scope's own figure. */
function topOf(label, { data, env: { pace } }) {
  const t = data?.total;
  if (!t) return { label, value: '', color: INK };
  return { label, value: t.target ? pctText(ratio(t)) : short(t.inc), color: statusOf(t, pace)?.c || INK };
}
/* Where you are, in a few words: the customer, the HQ, the team or all. */
const nameOf = (path, env) => (env?.people
  ? (path[4] || (path.length ? personName(path[path.length - 1]) : 'All employees'))
  : (path[2] || path[1] || (path[0] ? shortTeam(path[0]) : 'All teams')));
const summary = (ctx) => (
  <SalesSummary page={ctx.data} pace={ctx.env.pace} levelId={ctx.level.id} title={nameOf(ctx.path, ctx.env)} range={ctx.env.range} path={ctx.path} />
);
function mini({ data, env, level, path }) {
  const { pace } = env;
  const f = data.total, r = ratio(f), s = statusOf(f, pace);
  const hasTarget = f.target > 0 && level.id !== 'bills';
  const fc = hasTarget ? forecastOf(f.inc, data.days, pace) : null;
  return {
    name: nameOf(path, env), value: short(f.inc), valueColor: f.inc < 0 ? RED : undefined,
    pct: hasTarget ? pctText(r) : null, pctColor: s?.c,
    extra: fc ? `→ ${pctText(fc.end / f.target)}` : null,
  };
}
const unitCallout = (ctx) => (ctx.x?.gap ? <GapCallout gap={ctx.x.gap} levelId={ctx.level.id} onPick={() => ctx.setChip('gap')} /> : null);
const unitCard = (kid, ctx) => <UnitCard kid={kid} ctx={ctx} />;

const NO_SALES = 'No sales in this period';

/* ---- the levels ---- */

export const LEVELS = [
  {
    id: 'teams', railLabel: 'Teams', name: shortTeam,
    fetch: fetchFor,
    title: () => 'All teams',
    railTop: (ctx) => topOf('All teams', ctx),
    rail: (kid, ctx) => unitRail(kid, ctx, shortTeam(kid.name).replace(/^Aura & Proxima\s+/i, 'A&P ')),
    prep: (data) => ({ gap: gapSet(data.kids) }),
    summary, mini, callout: unitCallout,
    chips: unitChips, sorts: unitSorts,
    card: unitCard, empty: NO_SALES,
  },
  {
    id: 'hqs', railLabel: 'HQs',
    fetch: fetchFor,
    title: ({ path }) => `${shortTeam(path[0])} · HQs`,
    railTop: (ctx) => topOf(shortTeam(ctx.path[0]), ctx),
    rail: (kid, ctx) => unitRail(kid, ctx, hqLabel(kid.name)),
    prep: (data) => ({ gap: gapSet(data.kids) }),
    summary, mini, callout: unitCallout,
    chips: unitChips, sorts: unitSorts,
    card: unitCard, empty: NO_SALES,
  },
  {
    id: 'customers', railLabel: 'Customers',
    fetch: fetchFor,
    opens: (kid) => !kid.notBilled,
    title: ({ path }) => `${hqLabel(path[1])} · customers`,
    railTop: (ctx) => topOf(hqLabel(ctx.path[1]), ctx),
    rail: (kid) => ({
      label: kid.name, initials: initials(kid.name),
      value: kid.notBilled ? 'Not billed' : short(kid.f.inc),
      color: kid.notBilled || kid.f.inc < 0 ? RED : '#067647',
      avatar: AV[kid.notBilled ? 'far' : 'none'],
    }),
    /* The customers page has no target of its own (the engine gives targets
       only with Department / HQ in the grouping): the HQ's comes from the
       top read, which has every HQ's. */
    patch: (data, { root, path }) => {
      if (data.total.target) return data;
      const h = root?.kids?.find((k) => k.name === path[0])?.subs?.find((x) => x.name === path[1]);
      return h?.f?.target ? { ...data, total: { ...data.total, target: h.f.target } } : data;
    },
    summary, mini,
    chips: () => [
      ['not', 'Not billed', (k) => k.notBilled],
      ['billed', 'Billed', (k) => !k.notBilled],
      ['ret', 'Returns', (k) => k.f.ret < 0],
    ],
    // Not billed first: they are the ones to chase.
    sorts: [
      ['high', 'Highest first', (a, b) => (b.notBilled ? 1 : 0) - (a.notBilled ? 1 : 0) || (a.notBilled ? (b.avg || 0) - (a.avg || 0) : b.f.inc - a.f.inc)],
      ['low', 'Lowest first', (a, b) => (b.notBilled ? 1 : 0) - (a.notBilled ? 1 : 0) || (a.notBilled ? (b.avg || 0) - (a.avg || 0) : a.f.inc - b.f.inc)],
      ['az', 'A–Z', (a, b) => a.name.localeCompare(b.name)],
    ],
    card: (kid, ctx) => <CustomerCard kid={kid} ctx={ctx} />,
    empty: NO_SALES,
  },
  {
    id: 'bills', railFrom: 'parent',
    fetch: fetchFor,
    title: ({ path }) => path[2],
    // A not-billed customer picked in the side bar: say so, no summary.
    summary: (ctx) => {
      const nb = pickedNotBilled(ctx);
      return nb ? <NotBilledNote kid={nb} /> : summary(ctx);
    },
    mini: (ctx) => (pickedNotBilled(ctx) ? null : mini(ctx)),
    chips: () => [
      ['inv', 'Invoices', (k) => !isCN(k)],
      ['cn', 'Credit notes', isCN],
    ],
    sorts: [
      ['new', 'Newest first', (a, b) => String(b.date).localeCompare(String(a.date))],
      ['high', 'Highest first', (a, b) => b.f.inc - a.f.inc],
    ],
    card: (kid, ctx) => <BillRow bill={{ id: kid.name, f: kid.f }} date={kid.date} range={ctx.env.range} path={ctx.path} inline open={ctx.open} onToggle={ctx.toggle} />,
    empty: (ctx) => (pickedNotBilled(ctx) ? null : NO_SALES),
  },
];

/* ---- By employee (16 Dec 2026): SM › RBM › ABM › BE › Customer › Bill ----
   people.js works the people pages out; from a BE down they are the team
   view's own customers and bills pages on that BE's HQ. */

const P_NOUN = [['SMs', 'SM'], ['RBMs', 'RBM'], ['ABMs', 'ABM'], ['BEs', 'BE']];
const personLevel = (i) => ({
  id: ['sms', 'rbms', 'abms', 'bes'][i], railLabel: P_NOUN[i][0], name: personName,
  fetch: fetchPeopleLevel,
  title: () => P_NOUN[i][0],
  railTop: (ctx) => topOf(i ? personName(ctx.path[i - 1]) : 'All employees', ctx),
  rail: (kid, ctx) => ({ ...unitRail(kid, ctx, kid.label), initials: initials(kid.label) }),
  searchText: (kid) => `${kid.label} ${kid.seat} ${kid.hq}`,
  prep: (data, ctx) => { registerPeople(data, ctx.env); return { gap: gapSet(data.kids) }; },
  summary, mini,
  chips: unitChips, sorts: unitSorts,
  card: (kid, ctx) => <PersonCard kid={kid} ctx={ctx} />,
  empty: NO_SALES,
});
const custLevel = LEVELS.find((l) => l.id === 'customers');
const billLevel = LEVELS.find((l) => l.id === 'bills');
export const PEOPLE_LEVELS = [
  personLevel(0), personLevel(1), personLevel(2), personLevel(3),
  {
    ...custLevel,
    fetch: fetchPeopleCustomers,
    title: ({ path }) => `${personName(path[3])} · customers`,
    railTop: (ctx) => topOf(personName(ctx.path[3]), ctx),
    patch: undefined,
    prep: (data, ctx) => { registerPeople(data, ctx.env); return null; },
  },
  {
    ...billLevel,
    fetch: fetchPeopleCustomers,
    prep: (data, ctx) => { registerPeople(data, ctx.env); return null; },
    title: ({ path }) => path[4],
  },
];

const isCN = (k) => k.f.inc < 0 || /^CN-/i.test(k.name);
const pickedNotBilled = ({ parent, path }) => (parent?.kids || []).find((k) => k.name === path[path.length - 1] && k.notBilled) || null;

