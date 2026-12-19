/* RxOrbit's drill levels (19 Dec 2026). The seat tree has no fixed depth
   (SM › RBM › ABM › BE, RBM › KAM › KAE, an RBM under an RBM...), so every
   level is the same one: a page is a person's team, or -- for someone with
   nobody under them, or "Own doctors" -- their doctors. The path is the
   seats picked so far; [] is the signed-in person. */

import { DoctorCard, RxSummary, SeatCard } from './cards';
import { fetchPage, initials, nameOf, pctText, registerNames, share, toDo, toneOf } from './data';

const AV = { good: ['#dcfce7', '#067647'], mid: ['#fef0c7', '#b54708'], low: ['#fee4e2', '#b42318'] };
const avOf = (r) => (r >= 0.8 ? AV.good : r >= 0.4 ? AV.mid : AV.low);
const isDocs = (ctx) => ctx.data?.kind === 'doctors';
const pageTitle = ({ data, path }) => (path.length ? nameOf(path[path.length - 1]) : data?.node?.label || 'My team');

/* One set of sorts for both kinds of page (sorts belong to the level, not
   the page): the same label reads right for people and for doctors. */
const name = (k) => String(k.kind === 'doctor' ? k.doctor : k.label);
const marks = (k) => +k.clinic + +k.card;
const sorts = [
  ['left', 'Most left', (a, b) => (a.kind === 'doctor' ? a.done - b.done || marks(a) - marks(b) : toDo(b.f) - toDo(a.f)) || name(a).localeCompare(name(b))],
  ['low', 'Least done', (a, b) => (a.kind === 'doctor' ? a.done - b.done || marks(a) - marks(b) : share(a.f) - share(b.f)) || name(a).localeCompare(name(b))],
  ['high', 'Most done', (a, b) => (a.kind === 'doctor' ? b.done - a.done || marks(b) - marks(a) : share(b.f) - share(a.f)) || name(a).localeCompare(name(b))],
  ['today', 'Most today', (a, b) => (a.kind === 'doctor' ? +b.doneToday - +a.doneToday : (b.td || 0) - (a.td || 0)) || name(a).localeCompare(name(b))],
  ['az', 'A–Z', (a, b) => name(a).localeCompare(name(b))],
]

const level = (i) => ({
  id: `rx${i}`,
  railLabel: 'Team',
  name: nameOf,
  fetch: (path) => fetchPage(path),
  railFrom: (data) => (data?.kind === 'doctors' ? 'parent' : null),
  prep: (data) => { registerNames(data); return null; },
  title: (ctx) => (isDocs(ctx) ? 'Doctors' : 'Team'),
  railTop: (ctx) => {
    const f = ctx.data?.total;
    if (!f) return { label: pageTitle(ctx), value: '' };
    return { label: pageTitle(ctx), value: pctText(share(f)), color: toneOf(share(f)) };
  },
  rail: (kid) => {
    if (kid.kind === 'doctor') return { label: kid.doctor, initials: initials(kid.doctor), value: kid.done ? 'Done' : 'To do', color: kid.done ? '#067647' : '#b42318', avatar: kid.done ? AV.good : AV.low };
    const r = share(kid.f);
    return { label: kid.label, initials: kid.kind === 'own' ? 'OD' : initials(kid.label), value: pctText(r), color: toneOf(r), avatar: avOf(r) };
  },
  opens: (kid) => kid.kind !== 'doctor',
  summary: (ctx) => <RxSummary page={ctx.data} title={pageTitle(ctx)} />,
  mini: (ctx) => {
    const f = ctx.data.total, r = share(f);
    return { name: pageTitle(ctx), value: `${toDo(f).toLocaleString('en-IN')} left`, pct: pctText(r), pctColor: toneOf(r) };
  },
  chips: (ctx) => (isDocs(ctx)
    ? [
      ['todo', 'To do', (k) => !k.done],
      ['nomap', 'No map', (k) => !k.clinic],
      ...(ctx.data.cards ? [['nocard', 'No card', (k) => !k.card]] : []),
      ['today', 'Done today', (k) => k.doneToday],
      ['done', 'Done', (k) => k.done],
    ]
    : [
      ...(ctx.data.td != null ? [
        ['today', 'Done today', (k) => k.td > 0],
        ['none', 'None today', (k) => k.td === 0 && toDo(k.f) > 0],
      ] : []),
      ['low', 'Below 40%', (k) => share(k.f) < 0.4],
      ['done', 'All done', (k) => k.f.doctors > 0 && !toDo(k.f)],
    ]),
  sorts,
  searchText: (kid) => (kid.kind === 'doctor' ? `${kid.doctor} ${kid.spec} ${kid.town}` : `${kid.label} ${kid.seat} ${kid.hq} ${kid.dept}`),
  card: (kid, ctx) => (kid.kind === 'doctor' ? <DoctorCard kid={kid} ctx={ctx} /> : <SeatCard kid={kid} ctx={ctx} />),
  empty: (ctx) => (isDocs(ctx) ? 'No doctors' : 'Nobody with doctors'),
});

export const LEVELS = Array.from({ length: 9 }, (_, i) => level(i));
