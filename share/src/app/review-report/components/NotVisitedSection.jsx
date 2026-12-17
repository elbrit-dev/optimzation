'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, ChipRow, Field, Icon, SectionLabel, Sheet, StatusPill, useRetained } from '@/design-system';
import { NOT_VISITED_KINDS, doctorExtra, notVisited } from '../data/selectors';
import { count, monthShort, pct, rupees } from '../data/format';
import { Empty, Notice } from './bits';
import { DoctorExtra } from './DoctorsSection';
import { useWantVisits } from '../data/useDocVisits';

/* Not visited — the doctors on each seat's list (the Lead's Sales Team role
 * profiles) that the seat's holder did not visit in the month: no done
 * Doctor Visit plan row by them, alone or joint. Laid out as the Doctors
 * tab: the counts on top, then one card per doctor — the doctors with the
 * most support at stake first, vacant seats last.
 *
 *   Planned, not met   a visit was planned that month, never made
 *   Not planned        not even on the plan
 *   Vacant seat        nobody holds the seat, so nobody could visit */

const PILL = { planned: 'pending', unplanned: 'rejected', vacant: 'draft' };
const PAGE = 40;
const label = (id) => NOT_VISITED_KINDS.find((k) => k.id === id)?.label;
const who = (x) => `${String(x.name ?? '').split(' / ')[0]}${x.tier ? ` (${x.tier})` : ''}`;
const day = (d) => `${Number(d.slice(8, 10))} ${monthShort(d.slice(0, 7))}`;
/* v: the doctor's docvisits (undefined loading, false failed); prev = the
   last done visit before the month, anyone's, back to April 2023. */
const lastText = (v) => (v === undefined ? 'loading…' : v === false ? '—'
  : v.prev ? `${day(v.prev[0])} · ${v.prev[1] ?? ''}${v.prev[2] ? ` (${v.prev[2]})` : ''}` : 'none since Apr 2023');
const lastHead = (v) => (v === undefined ? 'Last visit…' : v === false ? 'Last visit unknown'
  : v.prev ? `Last visited ${day(v.prev[0])}${v.prev[1] ? ` · ${String(v.prev[1]).split(' ')[0]}` : ''}` : 'No visit since Apr 2023');

function NotVisitedCard({ r, v, when, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-full w-full flex-col gap-2 rounded-lg bg-[var(--surface-card)] p-3 text-left shadow-[var(--ds-shadow-card)] [@media(hover:hover)]:hover:bg-brand-tint-weak"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-14 font-semibold text-heading">{r.name}</div>
          <div className="truncate text-11 text-ds-muted">
            {[r.spec, r.category && `Cat ${r.category}`, r.hq?.replace(/^HQ-/, '')].filter(Boolean).join(' · ')}
          </div>
        </div>
        <StatusPill status={PILL[r.kind]}>{label(r.kind)}</StatusPill>
      </div>

      {/* The pill says why; the big line is what the pill does not: when
          the doctor was last seen, and for a planned doctor how the plan went. */}
      <div>
        <div className="text-16 font-semibold text-heading">{lastHead(v)}</div>
        {r.planned && !r.vacant ? (
          <div className="text-11 text-ds-secondary">{count(r.planned, 'visit')} planned{r.missed ? `, ${r.missed} missed` : ''}</div>
        ) : null}
      </div>

      <dl className="mt-auto grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 border-t border-[var(--border-subtle)] pt-2 text-11">
        <dt className="text-ds-muted">On list of</dt>
        <dd className="truncate text-ds-secondary">{r.seats.map(who).join(', ')}</dd>
        <dt className="text-ds-muted">Support</dt>
        <dd className="truncate text-ds-secondary">{r.support ? `${rupees(r.support)} in ${when}` : <span className="text-ds-muted">none in {when}</span>}</dd>
      </dl>
    </button>
  );
}

/* Over a period (from … mi) a doctor is visited when seen in ANY of its
   months: the coverage answer is asked for that span. */
export function NotVisitedSection({ ix, cov, scope, months, mi, from: pa = mi, periodName, error, onRetry }) {
  const when = periodName ?? monthShort(months[mi]);
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [doc, setDoc] = useState(null);
  const shownDoc = useRetained(doc);
  const [shown, setShown] = useState(PAGE);
  const data = useMemo(() => notVisited(ix, cov, scope, mi, pa), [ix, cov, scope, mi, pa]);
  useEffect(() => setShown(PAGE), [kind, q, data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.rows.filter((r) => (kind === 'all' || r.kind === kind)
      && (!s || `${r.name} ${r.spec ?? ''} ${r.hq ?? ''} ${r.seats.map((x) => x.name).join(' ')}`.toLowerCase().includes(s)));
  }, [data, kind, q]);
  const dv = useWantVisits([...rows.slice(0, shown).map((r) => r.doctor), ...(shownDoc ? [shownDoc.doctor] : [])]);

  if (!data) {
    if (error) {
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="danger">Could not load the doctor lists: {error.message ?? String(error)}</Notice>
          <div><Button onClick={onRetry}>Try again</Button></div>
        </div>
      );
    }
    return <Empty>Loading the doctor lists for {when}…</Empty>;
  }

  const S = data.summary;
  const items = [
    { key: 'all', label: 'All', count: S.doctors },
    ...NOT_VISITED_KINDS.map((k) => ({ key: k.id, label: k.label, count: S[k.id] })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 @2xl/report:grid-cols-4">
        <Card padding="app" onClick={() => setKind('all')} selected={kind === 'all'}>
          <div className="text-11 text-ds-secondary">Missed calls</div>
          <div className="text-20 font-semibold text-heading tabular-nums">{S.notVisited.toLocaleString('en-IN')}</div>
          <div className="text-12 text-ds-secondary">
            of {S.listed.toLocaleString('en-IN')} listed · {pct(S.share)} covered
          </div>
        </Card>
        <Card padding="app" onClick={() => setKind('planned')} selected={kind === 'planned'}>
          <div className="text-11 text-ds-secondary">Planned, not met</div>
          <div className="text-20 font-semibold text-heading tabular-nums">{S.planned}</div>
          <div className="text-12 text-ds-secondary">missed calls</div>
        </Card>
        <Card padding="app" onClick={() => setKind('unplanned')} selected={kind === 'unplanned'}>
          <div className="text-11 text-ds-secondary">Not planned</div>
          <div className="text-20 font-semibold text-heading tabular-nums">{S.unplanned}</div>
          <div className="text-12 text-ds-secondary">{S.supportAtRisk ? `${rupees(S.supportAtRisk)} support at stake` : 'doctors'}</div>
        </Card>
        <Card padding="app" onClick={() => setKind('vacant')} selected={kind === 'vacant'}>
          <div className="text-11 text-ds-secondary">Vacant seat</div>
          <div className="text-20 font-semibold text-heading tabular-nums">{S.vacant}</div>
          <div className="text-12 text-ds-secondary">no one to visit</div>
        </Card>
      </div>
      <p className="-mt-2 text-11 text-ds-muted">
        A doctor is on a seat&rsquo;s list when the Lead names the seat in its Sales Team; visited when the seat&rsquo;s holder made a done visit in {when}, alone or joint.
      </p>

      <div>
        <SectionLabel>{count(rows.length, 'doctor')}</SectionLabel>
        <div className="mb-2 flex flex-col gap-2 @2xl/report:flex-row @2xl/report:items-center">
          <ChipRow items={items} value={kind} onChange={setKind} ariaLabel="Why not visited" className="min-w-0 flex-1" />
          <Field
            placeholder="Doctor, speciality, HQ or person"
            value={q}
            onChange={setQ}
            prefix={<Icon name="search" size="sm" />}
            className="@2xl/report:w-64"
          />
        </div>
        {rows.length ? (
          <>
            <div className="grid gap-3 @2xl/report:grid-cols-2">
              {rows.slice(0, shown).map((r) => (
                <NotVisitedCard key={r.doctor} r={r} v={dv?.get(r.doctor)} when={when} onOpen={() => setDoc(r)} />
              ))}
            </div>
            {rows.length > shown ? (
              <div className="mt-3 text-center">
                <Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}</Button>
              </div>
            ) : null}
          </>
        ) : (
          <Empty>{data.rows.length ? 'No doctors here.' : S.listed ? `Every listed doctor was visited in ${when}.` : 'No doctor lists in this scope.'}</Empty>
        )}
      </div>

      <Sheet.Root open={doc != null} onOpenChange={(o) => !o && setDoc(null)}>
        <Sheet.Popup>
          {shownDoc ? (
            <>
              <Sheet.Header>
                <Sheet.Title>{shownDoc.name}</Sheet.Title>
                <Sheet.Description>
                  {[shownDoc.code && `#${shownDoc.code}`, shownDoc.spec, shownDoc.category && `Cat ${shownDoc.category}`, shownDoc.hq].filter(Boolean).join(' · ')}
                </Sheet.Description>
                <Sheet.Close />
              </Sheet.Header>
              <Sheet.Body>
                <div className="flex flex-col gap-4 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={PILL[shownDoc.kind]}>{label(shownDoc.kind)}</StatusPill>
                    <span className="text-12 text-ds-secondary">
                      Not visited in {when} · last visited {lastText(dv?.get(shownDoc.doctor))}
                    </span>
                  </div>
                  <div>
                    <div className="mb-1 text-11 font-medium uppercase tracking-wide text-ds-muted">On the list of</div>
                    <ul className="text-12">
                      {shownDoc.seats.map((x) => (
                        <li key={x.seat} className="flex justify-between py-0.5">
                          <span className="text-ds-secondary">{x.name}{x.tier ? ` · ${x.tier}` : ''}</span>
                          <span className="text-ds-muted">{x.vacant ? 'vacant' : 'not visited'}</span>
                        </li>
                      ))}
                    </ul>
                    {shownDoc.planned ? (
                      <p className="mt-1 text-12 text-ds-secondary">
                        {count(shownDoc.planned, 'visit')} planned in {when}{shownDoc.missed ? `, ${shownDoc.missed} on days already gone` : ''}.
                      </p>
                    ) : null}
                  </div>
                  <DoctorExtra extra={doctorExtra(ix, shownDoc.doctor, scope, mi, dv?.get(shownDoc.doctor))} />
                </div>
              </Sheet.Body>
            </>
          ) : null}
        </Sheet.Popup>
      </Sheet.Root>
    </div>
  );
}
