'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, ChipRow, Field, Icon, SectionLabel, Sheet, StatusPill, useRetained } from '@/design-system';
import { NOT_VISITED_KINDS, doctorExtra, notVisited } from '../data/selectors';
import { count, monthShort, pct, rupees } from '../data/format';
import { Empty, Notice } from './bits';
import { DoctorExtra } from './DoctorsSection';

/* Not visited — the doctors on each seat's list (the Lead's Sales Team role
 * profiles) that the seat's holder did not visit in the month: no done
 * Doctor Visit plan row by them, alone or joint. Laid out as the Doctors
 * tab: the counts on top, then one card per doctor — the doctors with the
 * most support at stake first, vacant seats last.
 *
 *   Planned, not met   a visit was planned that month, never made
 *   Not planned        not even on the plan
 *   Not visited 3+ months  no visit by the holder in the 3 months before either
 *   Vacant seat        nobody holds the seat, so nobody could visit */

const PILL = { planned: 'pending', unplanned: 'rejected', vacant: 'draft' };
const PAGE = 40;
const day = (d) => (d ? `${Number(d.slice(8, 10))} ${monthShort(d.slice(0, 7))}` : null);
const label = (id) => NOT_VISITED_KINDS.find((k) => k.id === id)?.label;
const who = (x) => `${String(x.name ?? '').split(' / ')[0]}${x.tier ? ` (${x.tier})` : ''}`;

function NotVisitedCard({ r, onOpen }) {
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

      <div>
        <div className="text-18 font-semibold text-heading">{r.last ? `Last visited ${day(r.last)}` : 'No visit in 12 months'}</div>
        <div className="text-11 text-ds-secondary">
          {r.vacant
            ? 'the seat has no one in it'
            : r.planned
              ? `${count(r.planned, 'visit')} planned${r.missed ? `, ${r.missed} missed` : ''}`
              : 'not on the plan this month'}
          {r.long ? <span className="font-medium text-danger-text"> · 3+ months</span> : null}
        </div>
      </div>

      <dl className="mt-auto grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 border-t border-[var(--border-subtle)] pt-2 text-11">
        <dt className="text-ds-muted">On list of</dt>
        <dd className="truncate text-ds-secondary">{r.seats.map(who).join(', ')}</dd>
        <dt className="text-ds-muted">Support</dt>
        <dd className="truncate text-ds-secondary">{r.support ? `${rupees(r.support)} this month` : <span className="text-ds-muted">none this month</span>}</dd>
      </dl>
    </button>
  );
}

export function NotVisitedSection({ ix, cov, scope, months, mi, open, error, onRetry }) {
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [doc, setDoc] = useState(null);
  const shownDoc = useRetained(doc);
  const [shown, setShown] = useState(PAGE);
  const data = useMemo(() => notVisited(ix, cov, scope, mi), [ix, cov, scope, mi]);
  useEffect(() => setShown(PAGE), [kind, q, data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.rows.filter((r) => (kind === 'all' || (kind === 'long' ? r.long : r.kind === kind))
      && (!s || `${r.name} ${r.spec ?? ''} ${r.hq ?? ''} ${r.seats.map((x) => x.name).join(' ')}`.toLowerCase().includes(s)));
  }, [data, kind, q]);

  if (!data) {
    if (error) {
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="danger">Could not load the doctor lists: {error.message ?? String(error)}</Notice>
          <div><Button onClick={onRetry}>Try again</Button></div>
        </div>
      );
    }
    return <Empty>Loading the doctor lists for {monthShort(months[mi])}…</Empty>;
  }

  const S = data.summary;
  const isOpen = open && months[mi] >= open;
  const items = [
    { key: 'all', label: 'All', count: S.doctors },
    ...NOT_VISITED_KINDS.map((k) => ({ key: k.id, label: k.label, count: S[k.id] })),
  ];

  return (
    <div className="flex flex-col gap-4">
      {isOpen ? (
        <Notice>{monthShort(months[mi])} is not over — doctors still to be visited this month show as not visited.</Notice>
      ) : null}
      <div className="grid grid-cols-2 gap-3 @2xl/report:grid-cols-4">
        <Card padding="app" onClick={() => setKind('all')} selected={kind === 'all'}>
          <div className="text-11 text-ds-secondary">Not visited</div>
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
        <Card padding="app" onClick={() => setKind('long')} selected={kind === 'long'}>
          <div className="text-11 text-ds-secondary">Not visited 3+ months</div>
          <div className="text-20 font-semibold text-heading tabular-nums">{S.long}</div>
          <div className="text-12 text-ds-secondary">{S.vacant ? `+ ${S.vacant} on vacant seats` : 'doctors'}</div>
        </Card>
      </div>
      <p className="-mt-2 text-11 text-ds-muted">
        A doctor is on a seat&rsquo;s list when the Lead names the seat in its Sales Team; visited when the seat&rsquo;s holder made a done visit in {monthShort(months[mi])}, alone or joint.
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
                <NotVisitedCard key={r.doctor} r={r} onOpen={() => setDoc(r)} />
              ))}
            </div>
            {rows.length > shown ? (
              <div className="mt-3 text-center">
                <Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}</Button>
              </div>
            ) : null}
          </>
        ) : (
          <Empty>{data.rows.length ? 'No doctors here.' : S.listed ? `Every listed doctor was visited in ${monthShort(months[mi])}.` : 'No doctor lists in this scope.'}</Empty>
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
                      Not visited in {monthShort(months[mi])} · {shownDoc.last ? `last visited ${day(shownDoc.last)}` : 'no visit in 12 months'}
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
                        {count(shownDoc.planned, 'visit')} planned this month{shownDoc.missed ? `, ${shownDoc.missed} on days already gone` : ''}.
                      </p>
                    ) : null}
                  </div>
                  <DoctorExtra extra={doctorExtra(ix, shownDoc.doctor, scope, mi)} visitsLoading={false} />
                </div>
              </Sheet.Body>
            </>
          ) : null}
        </Sheet.Popup>
      </Sheet.Root>
    </div>
  );
}
