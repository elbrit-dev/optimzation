/* Doctor map & card: the cards and summary (19 Dec 2026), on the drill layout.

   The user: an SM / RBM needs to see, person by person, how many of the
   team's doctors are DONE (clinic on the map + visiting card), how many are
   LEFT, and how many were done TODAY -- simple, nothing more.

   A person's card opens in place: a manager to a table of the people under
   them (a row opens that person's popup, peeks.jsx); someone with nobody
   under them to their doctors still to do, by what is missing (a name goes
   to their list with that doctor's card open). Only the LAST level -- a
   doctor -- opens in place without a popup: map and card, each with its day,
   what is next, the doctor page. */

import { memo, useState } from 'react';
import { useRouter } from 'next/router';
import { Card, Muted, Progress, Retry, Skeleton, SummaryPanel, useSubPage } from '../drill';
import { PART, dayLabel, hqLabel, nos, pctText, share, shortTeam, toDo, toneOf } from './data';
import sty from '../primary-rail/PrimaryRail.module.css';
import rx from './RxOrbit.module.css';
import { PersonPeek } from './peeks';

const GREEN = '#067647', RED = '#b42318';
const COL = Object.fromEntries(PART.map(([k, , c]) => [k, c]));

/* "+3" / "0" / "—" (Today not sent yet by an older ERP copy) */
export const todayText = (td) => (td == null ? '—' : td ? `+${nos(td)}` : '0');

/* "120 done · 300 left · +3 today" */
export function Nums({ f, td }) {
  return (
    <span className={rx.nums}>
      <span><b style={{ color: GREEN }}>{nos(f.both)}</b> done</span>
      <span><b style={{ color: toDo(f) ? RED : GREEN }}>{nos(toDo(f))}</b> left</span>
      {td != null && <span><b style={{ color: td ? GREEN : undefined }}>{todayText(td)}</b> today</span>}
    </span>
  );
}

function Meta({ k }) {
  const place = [k.hq && hqLabel(k.hq), k.dept && shortTeam(k.dept)].filter(Boolean).join(' · ');
  return (
    <span className={sty.personMeta}>
      {k.grade && k.kind !== 'own' && <i>{k.grade}</i>}
      <span>{k.kind === 'own' ? 'Tagged to this seat' : place}</span>
    </span>
  );
}

/* ---- the scope's own summary: % done, then Done / Left / Today ---- */

export const RxSummary = memo(function RxSummary({ page, title }) {
  const f = page.total, r = share(f), td = page.td;
  return (
    <SummaryPanel
      label={`${title} summary`}
      title={title}
      kicker="Map & card"
      amount={pctText(r)}
      amountColor={toneOf(r)}
      of={`${nos(f.both)} of ${nos(f.doctors)} doctors done`}
      progress={<Progress value={r} />}
      stats={[
        { k: 'Done', v: nos(f.both), c: GREEN },
        { k: 'Left', v: nos(toDo(f)), c: toDo(f) ? RED : GREEN },
        td != null && { k: 'Today', v: todayText(td), c: td ? GREEN : undefined },
      ]}
    />
  );
});

/* ---- what an opened card shows ---- */

function PeopleTable({ rows, at, ctx }) {
  const [pick, setPick] = useState(null);
  const hasToday = rows.some((k) => k.td != null);
  return (
    <>
      <PersonPeek kid={pick} at={at} ctx={ctx} onClose={() => setPick(null)} Missing={Missing} />
      <div className={rx.table} role="table">
        <div className={rx.thead} role="row"><span>Person</span><span>Done</span><span>Left</span><span>{hasToday ? 'Today' : ''}</span><span /></div>
        {rows.map((k) => (
          <button type="button" key={k.name} className={rx.trow} role="row" onClick={() => setPick(k)} aria-haspopup="dialog" aria-label={`${k.label}: ${k.f.both} done, ${toDo(k.f)} left${k.td != null ? `, ${k.td} today` : ''}`}>
            <span className={rx.who}>
              <span>{k.kind !== 'own' && <i>{k.grade}</i>}<b>{k.label}</b></span>
              <Progress value={share(k.f)} thin />
            </span>
            <span className={rx.num} style={{ color: GREEN }}>{nos(k.f.both)}</span>
            <span className={rx.num} style={{ color: toDo(k.f) ? RED : GREEN }}>{nos(toDo(k.f))}</span>
            <span className={k.td ? rx.num : rx.muted} style={k.td ? { color: GREEN } : undefined}>{k.td == null ? '' : todayText(k.td)}</span>
            <span className={rx.go} aria-hidden="true">›</span>
          </button>
        ))}
      </div>
    </>
  );
}

const FEW = 4;
const GROUPS = [
  ['none', 'Needs map + card', (d) => !d.clinic && !d.card],
  ['card', 'Needs map', (d) => !d.clinic && d.card],
  ['map', 'Needs card', (d) => d.clinic && !d.card],
];
export function Missing({ docs, at, ctx, cards, onGo }) {
  const left = docs.filter((d) => !d.done).length;
  return (
    <div className={rx.groups}>
      {GROUPS.filter(([k]) => cards || k !== 'map').map(([k, label, test]) => {
        const list = docs.filter(test).sort((a, b) => String(a.doctor).localeCompare(String(b.doctor)));
        if (!list.length) return null;
        return (
          <section key={k} className={rx.group}>
            <h4><em style={{ background: COL[k] }} />{label}<span>{nos(list.length)}</span></h4>
            {list.slice(0, FEW).map((d) => (
              <button type="button" key={d.name} className={rx.doc} onClick={() => { onGo?.(); ctx.go(at, { open: d.name }); }}>
                <b>{d.doctor}</b>
                <small>{[d.spec, d.town].filter(Boolean).join(' · ')}</small>
              </button>
            ))}
          </section>
        );
      })}
      <button type="button" className={rx.all} onClick={() => { onGo?.(); ctx.go(at); }}>{`All ${nos(docs.length)} doctors · ${nos(left)} left`}</button>
    </div>
  );
}

function Inside({ entry, at, ctx }) {
  if (!entry || entry.status === 'loading' || (entry.status === 'refreshing' && !entry.data)) return <Skeleton lines={3} />;
  if (!entry.data) return <Retry onClick={() => ctx.need(at, true)} />;
  const d = entry.data;
  if (d.kind === 'team') return <PeopleTable rows={d.kids.slice().sort((a, b) => toDo(b.f) - toDo(a.f))} at={at} ctx={ctx} />;
  if (!d.kids.length) return <Muted>No doctors</Muted>;
  if (d.kids.every((x) => x.done)) return <Muted>All {nos(d.kids.length)} done</Muted>;
  return <Missing docs={d.kids} at={at} ctx={ctx} cards={d.cards} />;
}

/* ---- cards ---- */

/* A person (or "Own doctors"): % done, then Done / Left / Today. */
export function SeatCard({ kid, ctx }) {
  const f = kid.f, r = share(f);
  const at = ctx.open ? [...ctx.path, kid.name] : null;
  const entry = useSubPage(ctx, at);
  return (
    <Card
      open={ctx.open}
      onToggle={ctx.toggle}
      title={kid.label}
      extra={kid.team > 0 ? <small className={sty.count}>{kid.team} under</small> : null}
      value={pctText(r)}
      valueColor={toneOf(r)}
      below={<><Meta k={kid} /><Progress value={r} thin /><Nums f={f} td={kid.td} /></>}
      body={<Inside entry={entry} at={at} ctx={ctx} />}
    />
  );
}

/* A doctor: opens in place to the two -- each in its own box with its day --
   what is next, and the doctor page (where the clinic is pinned and the card
   added). */
function Step({ ok, label, at, none }) {
  return (
    <div className={rx.step} data-ok={ok ? '1' : '0'}>
      <span className={rx.stepK}>{label}</span>
      <b>{ok ? '✓ Done' : none}</b>
      {ok && at ? <small>{dayLabel(at)}</small> : null}
    </div>
  );
}
function DoctorInside({ kid, cards }) {
  const router = useRouter();
  const next = !kid.clinic && cards && !kid.card ? 'Pin the clinic and add the visiting card'
    : !kid.clinic ? 'Pin the clinic on the map'
      : cards && !kid.card ? 'Add the visiting card' : '';
  return (
    <div className={rx.docIn}>
      <div className={rx.steps2}>
        <Step ok={kid.clinic} label="Clinic on map" at={kid.mapAt} none="Not pinned" />
        {cards && <Step ok={kid.card} label="Visiting card" at={kid.cardAt} none="Not added" />}
      </div>
      {next ? <p className={rx.next}><b>Next</b>{next}</p> : null}
      <div className={rx.docFoot}>
        <span>{[kid.name, kid.town].filter(Boolean).join(' · ')}</span>
        <button type="button" onClick={() => router.push(`/doctor-detail/${encodeURIComponent(kid.name)}`)}>Doctor page ›</button>
      </div>
    </div>
  );
}

export function DoctorCard({ kid, ctx }) {
  const cards = ctx.data?.cards !== false;
  return (
    <Card
      open={ctx.open}
      onToggle={ctx.toggle}
      title={kid.doctor}
      value={kid.done ? (kid.doneToday ? 'Done today' : 'Done') : null}
      valueColor={GREEN}
      below={(
        <>
          <span className={sty.personMeta}><span>{[kid.spec, kid.town].filter(Boolean).join(' · ') || kid.name}</span></span>
          <span className={rx.pills}>
            <span className={rx.pill} data-ok={kid.clinic ? '1' : '0'}>{kid.clinic ? `✓ Map ${dayLabel(kid.mapAt)}` : 'No map'}</span>
            {cards && <span className={rx.pill} data-ok={kid.card ? '1' : '0'}>{kid.card ? `✓ Card ${dayLabel(kid.cardAt)}` : 'No card'}</span>}
          </span>
        </>
      )}
      body={<DoctorInside kid={kid} cards={cards} />}
    />
  );
}
