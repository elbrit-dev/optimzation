/* Doctor map & card popups (19 Dec 2026). The user: only the LAST level
   (a doctor) opens in place; everything else opens in a popup.

   PersonPeek  a person in a manager's table: their figures in a Peek (sheet on
               a phone, popup on a desktop), a BE's doctors still to do (a name
               goes to their list with that doctor's card open) and a button
               to open their page.
   RxHelp      the "?" in the path row: what every word on the page means. */

import { useState } from 'react';
import { Peek, Progress, Stats, useSubPage } from '../drill';
import { nos, pctText, share, toDo, toneOf } from './data';
import sty from '../primary-rail/PrimaryRail.module.css';
import rx from './RxOrbit.module.css';

/* ---- a person: Done / Left / Today, and a BE's doctors still to do ---- */

export function PersonPeek({ kid, at, ctx, onClose, Missing }) {
  const open = !!kid;
  const path = open ? [...at, kid.name] : null;
  // Their own page, read only while the peek is open: a BE's doctors.
  const entry = useSubPage(ctx, open && !(kid.team > 0) ? path : null);
  if (!kid) return <Peek open={false} onClose={onClose} />;
  const f = kid.f, r = share(f), td = kid.td;
  const team = kid.team > 0;
  const d = entry?.data;
  return (
    <Peek
      open
      onClose={onClose}
      kicker={kid.kind === 'own' ? 'Own doctors' : kid.grade || 'Person'}
      title={kid.label}
      tint={toneOf(r)}
      pills={<><b className={sty.peekAmt} style={{ color: toneOf(r) }}>{pctText(r)}</b><span className={sty.peekOf}>{nos(f.both)} of {nos(f.doctors)} doctors done</span></>}
      action={{ label: team ? 'Open their team' : 'Open their doctors', onClick: () => { onClose(); ctx.go(path); } }}
    >
      <Progress value={r} />
      <Stats items={[
        { k: 'Done', v: nos(f.both), c: '#067647' },
        { k: 'Left', v: nos(toDo(f)), c: toDo(f) ? '#b42318' : '#067647' },
        td != null && { k: 'Today', v: td ? `+${nos(td)}` : '0', c: td ? '#067647' : undefined },
        team && { k: 'People', v: nos(kid.team) },
      ].filter(Boolean)} />
      {!team && d?.kind === 'doctors' && d.kids.some((x) => !x.done) && (
        <section className={sty.peekSec}>
          <h3 className={sty.peekH}>Still to do<span>{nos(d.kids.filter((x) => !x.done).length)}</span></h3>
          <Missing docs={d.kids} at={path} ctx={ctx} cards={d.cards} onGo={onClose} />
        </section>
      )}
    </Peek>
  );
}

/* ---- help ---- */

const WORDS = [
  ['Done', '#16a34a', 'Clinic pinned on the map and visiting card saved.'],
  ['Left', '#b42318', 'Doctors not done yet.'],
  ['Today', null, 'Doctors done today.'],
]
const STEPS = [
  'Open the doctor page (Doctor page ›)',
  'Clinics & hospitals: pin the clinic',
  'Verify profile: add the visiting card',
  'Counts once approved',
];

export function RxHelp() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={sty.helpBtn} aria-label="What the words mean" aria-haspopup="dialog" onClick={() => setOpen(true)}>?</button>
      <Peek open={open} onClose={() => setOpen(false)} kicker="Help" title="Doctor map & card" tint="#2563eb">
        <div className={sty.words}>
          {WORDS.map(([k, c, what]) => (
            <section key={k} className={sty.word}>
              <h3 className={rx.helpH}>{c && <em style={{ background: c }} />}{k}</h3>
              <p>{what}</p>
            </section>
          ))}
          <section className={sty.word}>
            <h3>How to finish a doctor</h3>
            <ol className={rx.steps}>{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
          </section>
        </div>
      </Peek>
    </>
  );
}
