'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Icon, SegmentedControl, Tabs, cx } from '@/design-system';
import FyMonthPicker from '@/components/FyMonthPicker';
import { useReview } from '../data/useReview';
import { DocVisitsContext, useDocVisits } from '../data/useDocVisits';
import {
  attention,
  chainOf,
  coverageSummary,
  defaultMonth,
  deptShort,
  doctorBuckets,
  hqRows,
  indexAnswer,
  PERIODS,
  periodCard,
  periodLabel,
  periodSpan,
  resolvePicks,
  scopeOf,
  scopeOfPicks,
  sharedAt,
  stockists,
  trend,
} from '../data/selectors';
import { monthLong } from '../data/format';
import { OverviewSection } from './OverviewSection';
import { EffortSection } from './EffortSection';
import { InvestmentSection } from './InvestmentSection';
import { ProductsSection } from './ProductsSection';
import { MoreSection } from './MoreSection';
import { SalesSection } from './SalesSection';
import { DoctorsSection } from './DoctorsSection';
import { NotVisitedSection } from './NotVisitedSection';
import { StockistsSection } from './StockistsSection';
import { ScopeTree } from './ScopeTree';
import { Notice } from './bits';

/* The monthly review — the SM REVIEW FORMAT workbook as one page.
 *
 * ONE CALL, EVERY SCOPE. useReview fetches the root's whole tree for the FY
 * once (server/elbrit_sm_review.py sums it); moving to a child seat, to a
 * department or to another month only re-derives from that answer.
 *
 * WHOSE NUMBERS, as the Visit report: the token decides (the server answers
 * with the caller's seat and everything under it; IT gets every SM). The
 * scope is a list of picks and starts on the caller's own branch, or for a
 * caller with no seat of their own (IT) on every SM's: never on whichever SM
 * comes first. A row of the tree narrows it to that seat's branch; the
 * breadcrumb's "All teams" goes back to every branch.
 *
 * THE PAGE OWNS FIVE THINGS: the lens (team tree or department), the picks,
 * the department, the month and the tab. Everything else is computed from
 * them by data/selectors.js, so no two cards can disagree.
 *
 * CONTAINER QUERIES (`@2xl/report`, `@5xl/report`), as the Visit report —
 * the page answers to the room it is given, so the harness width control
 * and a phone behave the same. Narrow: one column, the team list after the
 * section. From @5xl: the team list sits beside it. */

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'sales', label: 'Sales' },
  { id: 'effort', label: 'Effort' },
  { id: 'doctors', label: 'Doctor Support' },
  { id: 'missed', label: 'Missed Call' },
  { id: 'stockists', label: 'Stockists' },
  { id: 'investment', label: 'Investment' },
  { id: 'products', label: 'Products' },
];
/* How many of the tabs (in TABS order) each level sees: a BE the first five
   (Overview … Missed Call), an ABM six (+ Stockists), RBM and above — and
   IT, who holds no seat — all. KAE reads as a BE, KAM as an ABM. Decided
   by the caller's OWN seat, not the seat being looked at. */
const TAB_COUNT = { BE: 5, KAE: 5, ABM: 6, KAM: 6 };
function tabsFor(tier) {
  return TABS.slice(0, TAB_COUNT[tier] ?? TABS.length);
}

/* Institutions, Trip doctors, Default stockists: no ERP source yet. The tab
   exists on MOCK data (data/mocks.js) and shows only with showMockSheets. */
const MOCK_TAB = { id: 'more', label: 'Other sheets · mock' };

/* One call per block group, all started together, none repeating another
   (whole company on production: sales ≈4 s, doctors ≈13 s, products ≈10 s,
   effort ≈30 s). Sales + secondary draw the page; each tab waits only for
   its own block. A doctor's visit history is not in any of them: the cards
   on screen ask for theirs (useDocVisits). */
const BASE = 'tree,sales,secondary';
const DOCTORS = 'tree,doctors,service';
const PRODUCTS = 'tree,products';
const EFFORT = 'tree,effort';

/* The blocks of the side calls laid over the base answer. */
function mergeAnswer(base, docs, prod, eff) {
  if (!base) return null;
  const out = { ...base };
  if (docs) {
    for (const k of ['doctors', 'service', 'doctorIds', 'doctorInfo', 'doctorFirst']) if (docs[k] !== undefined) out[k] = docs[k];
    out.meta = { ...base.meta, draftLines: { ...base.meta?.draftLines, ...docs.meta?.draftLines } };
  }
  if (prod?.products) out.products = prod.products;
  if (eff?.effort) out.effort = eff.effort;
  return out;
}

const LENSES = [
  { id: 'team', label: 'Team' },
  { id: 'dept', label: 'Department' },
];

/* The last FULL month: a review is of a month that has ended. This month,
   a few days old, would read as 10 % of target and −90 % growth. On
   1-5 April that is March, so the review stays on the FY just closed. */
function lastFullMonth(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ReviewReport({ gqlEnvironment = 'ERP', gqlToken, root, fy, upto, includeDrafts = false, title = 'Monthly review', showMockSheets = false }) {
  const [until] = useState(() => upto || lastFullMonth());
  const ask = { gqlEnvironment, gqlToken, root, fy, upto: upto || until, drafts: includeDrafts };
  const core = useReview({ ...ask, parts: BASE });
  const docs = useReview({ ...ask, parts: DOCTORS });
  const prod = useReview({ ...ask, parts: PRODUCTS });
  const eff = useReview({ ...ask, parts: EFFORT });
  const data = useMemo(() => mergeAnswer(core.data, docs.data, prod.data, eff.data), [core.data, docs.data, prod.data, eff.data]);
  const { error, loading, reload } = core;
  const doctorsLoading = !docs.data && !docs.error;
  const effortLoading = !eff.data && !eff.error;
  const productsLoading = !prod.data && !prod.error;
  const ix = useMemo(() => (data ? indexAnswer(data) : null), [data]);

  const [lens, setLens] = useState('team');
  const [picks, setPicks] = useState(null); // null: the default (resolvePicks)
  const [dept, setDept] = useState(null);
  const [mi, setMi] = useState(null);
  const [tab, setTab] = useState('overview');
  const [period, setPeriod] = useState('month');
  /* The tree panel on a phone: closed shows only the current pick, so the
     numbers are not pushed below the fold. From @5xl it is always open. */
  const [treeOpen, setTreeOpen] = useState(false);

  /* Not visited: each seat's doctor list against its holder's visits, one
     month per call (whole company ≈7 s). Started with the page — the
     Overview shows its headline — and kept up with the month. */
  /* THE PERIOD: Month · QTD · YTD · FY, picked in the month picker, ends at
     the picked month (mi) and starts at pa. Every tab reads it; all but
     Missed Call work it out from the answers already here, so switching
     period costs no call. Missed Call asks for the period (from … month). */
  const pa = ix && mi != null ? periodSpan(ix, mi, period).a : null;
  const covMonth = ix && mi != null ? ix.months[mi] : null;
  const covFrom = ix && pa != null ? ix.months[pa] : null;
  const covCall = useReview({ ...ask, parts: 'tree,coverage', month: covMonth, from: covFrom, enabled: Boolean(covMonth) });
  const cov = covCall.data?.coverage?.month === covMonth && (covCall.data?.coverage?.from ?? covMonth) === covFrom ? covCall.data : null;
  const docVisits = useDocVisits(ask, covFrom);

  /* Another root, FY or month range starts over at its top. The background
     answer (same root, more blocks) must NOT: it would throw away a pick
     the user made while it loaded. */
  const answerKey = ix ? `${ix.raw.root}|${ix.raw.fy}|${ix.raw.upto}` : null;
  useEffect(() => {
    if (!ix) return;
    setPicks(null);
    setDept(ix.depts[0] ?? null);
    setMi(defaultMonth(ix));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerKey]);

  const selection = useMemo(() => (ix ? resolvePicks(ix, picks) : []), [ix, picks]);
  const pickKey = selection.map((p) => `${p.id}${p.includeSubtree ? '' : '·'}`).join('|');
  const deptLens = lens === 'dept' && dept;
  const ready = ix && ix.tree.length && mi != null;

  const view = useMemo(() => {
    if (!ready) return null;
    const scope = deptLens ? scopeOf(ix, { kind: 'dept', id: dept }) : scopeOfPicks(ix, selection);
    return {
      scope,
      sc: periodCard(ix, scope, mi, period),
      shared: sharedAt(ix, scope),
      trend: trend(ix, scope),
      doctors: doctorBuckets(ix, scope, mi, undefined, pa),
      coverage: cov ? coverageSummary(ix, cov, scope) : null,
      stock: stockists(ix, scope, mi, undefined, pa),
      hqs: hqRows(ix, scope, mi, period),
      attention: attention(ix, scope, mi, undefined, period),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ix, ready, deptLens, dept, pickKey, mi, cov, period]);

  const seatOnly = (id) => setPicks([{ id, includeSubtree: true }]);
  const pick = (s) => {
    setLens('team');
    setPicks([{ id: s.id, includeSubtree: !s.alone }]);
  };

  const shell = (children) => (
    <DocVisitsContext.Provider value={docVisits}>
      <div data-surface="app" className="@container/report min-h-full bg-sunken">
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 p-3 @2xl/report:max-w-3xl @2xl/report:gap-5 @2xl/report:p-5 @5xl/report:max-w-6xl @5xl/report:p-6">
          {children}
        </div>
      </div>
    </DocVisitsContext.Provider>
  );

  if (error && !data) {
    return shell(
      <>
        <h1 className="text-20 font-semibold text-heading">{title}</h1>
        <Notice tone="danger">Could not load the review: {error.message ?? String(error)}</Notice>
        <div><Button onClick={reload}>Try again</Button></div>
      </>,
    );
  }
  if (!ready) {
    return shell(
      <>
        <h1 className="text-20 font-semibold text-heading">{title}</h1>
        {ix && !ix.tree.length ? (
          <Notice>This login holds no seat in the Sales tree, so there is no team to review.</Notice>
        ) : (
          <p className="text-13 text-ds-muted">{loading ? 'Loading the review…' : 'Waiting for the ERP…'}</p>
        )}
      </>,
    );
  }

  const month = ix.months[mi];
  const periodName = periodLabel(ix, mi, period);
  const tabs = tabsFor(ix.me != null ? ix.tree[ix.me]?.tier : null);
  const tabItems = showMockSheets && tabs.length === TABS.length ? [...tabs, MOCK_TAB] : tabs;
  const tabNow = tabItems.some((t) => t.id === tab) ? tab : 'overview';
  const one = selection.length === 1 ? selection[0] : null;
  /* "All teams" heads the breadcrumb when the default is every branch (IT). */
  const everyone = ix.me == null && ix.roots.length > 1;
  const chain = lens === 'team' && one
    ? [...(everyone ? [{ id: null, name: 'All teams' }] : []), ...chainOf(ix, one.id)]
    : [];
  /* The month: the Visit report's picker (FyMonthPicker), one month at a
     time, locked to this answer's FY up to its last month. */
  const monthDate = (m, end) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - (end ? 0 : 1), end ? 0 : 1);
  const lastMonth = ix.months[ix.months.length - 1];
  const onMonthRange = (r) => {
    const d = r?.[1];
    if (!d) return;
    const k = ix.months.indexOf(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    if (k >= ix.fyStart) setMi(k);
  };
  const node = view.scope.node;
  const subtitle = lens === 'dept'
    ? `${deptShort(dept)} · every seat and HQ of the department`
    : node
      ? [node.tier, node.hq?.replace(/^HQ-/, ''), node.vacant ? 'vacant' : null, view.scope.sel.alone ? 'own lines only' : null].filter(Boolean).join(' · ')
      : `${selection.length} teams · ${view.scope.seats.size} seats`;

  const picked = lens === 'dept' ? deptShort(dept) : view.scope.label;
  const choose = (fn) => (v) => {
    fn(v);
    setTreeOpen(false);
  };

  return shell(
    <>
      {/* Header + controls: stacked on a phone, one bar from @2xl. */}
      <div className="flex flex-col gap-3 @2xl/report:flex-row @2xl/report:items-start @2xl/report:justify-between">
        <div className="min-w-0">
          <div className="text-11 font-medium uppercase tracking-wide text-ds-muted">{title} · {period === 'month' ? monthLong(month) : periodName}</div>
          <h1 className="truncate text-20 font-semibold text-heading">{picked}</h1>
          <div className="text-12 text-ds-secondary">{subtitle}</div>
        </div>
        <div className="flex flex-col gap-2 @2xl/report:w-72 @2xl/report:shrink-0">
          <SegmentedControl items={LENSES} value={lens} onChange={setLens} block ariaLabel="Group by" />
          <FyMonthPicker
            single
            periods={PERIODS}
            period={period}
            onPeriod={setPeriod}
            min={monthDate(ix.months[ix.fyStart])}
            max={monthDate(lastMonth, true)}
            value={[monthDate(month), monthDate(month, true)]}
            onChange={onMonthRange}
            className="h-9 w-full"
          />
        </div>
      </div>

      {/* The tree decides every number below it, so it comes first: on the
          left from @5xl, on top (collapsible) on a phone. */}
      <div className="grid gap-4 @5xl/report:grid-cols-[20rem_minmax(0,1fr)] @5xl/report:gap-6">
        <aside className="min-w-0 @5xl/report:sticky @5xl/report:top-4 @5xl/report:self-start">
          <Card padding="none" className="overflow-hidden">
            <button
              type="button"
              onClick={() => setTreeOpen((o) => !o)}
              aria-expanded={treeOpen}
              className="flex w-full items-center gap-2 px-4 py-3 text-left @5xl/report:hidden"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-13 font-semibold text-heading">{picked}</span>
              </span>
              <Icon name={treeOpen ? 'chevron-up' : 'chevron-down'} size="sm" className="text-ds-muted" />
            </button>
            <div className="hidden border-b border-[var(--border-subtle)] px-4 py-2.5 text-11 font-medium uppercase tracking-wide text-ds-muted @5xl/report:block">
              {lens === 'dept' ? 'Departments' : 'Team'}
            </div>
            <div
              className={cx(
                'max-h-[60vh] overflow-y-auto border-t border-[var(--border-subtle)] @5xl/report:block @5xl/report:max-h-[calc(100vh-7rem)] @5xl/report:border-t-0',
                treeOpen ? 'block' : 'hidden',
              )}
            >
              <ScopeTree
                ix={ix}
                mi={mi}
                period={period}
                tab={tabNow}
                lens={lens}
                picked={selection.map((p) => p.id)}
                dept={dept}
                onSeat={choose(seatOnly)}
                onDept={choose(setDept)}
                cov={cov}
                pending={(tabNow === 'doctors' && doctorsLoading) || (tabNow === 'missed' && !cov)}
              />
            </div>
          </Card>
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          {lens === 'team' && chain.length > 1 ? (
            <nav aria-label="Where in the team" className="-mt-1 flex flex-wrap items-center gap-1 text-12">
              {chain.map((c, k) => (
                <span key={c.id ?? 'all'} className="inline-flex items-center gap-1">
                  {k ? <span className="text-ds-muted">›</span> : null}
                  <button
                    type="button"
                    disabled={k === chain.length - 1}
                    onClick={() => (c.id == null ? setPicks(null) : seatOnly(c.id))}
                    className={cx(
                      'rounded px-1 py-0.5',
                      k === chain.length - 1 ? 'font-medium text-heading' : 'text-brand-text [@media(hover:hover)]:hover:bg-brand-tint-weak',
                    )}
                  >
                    {c.vacant ? c.id : c.name.split(' / ')[0]}
                  </button>
                </span>
              ))}
            </nav>
          ) : null}

          {/* Eight tabs do not fit a phone: the row scrolls sideways. */}
          <div className="-mx-1 overflow-x-auto px-1">
            <Tabs items={tabItems} value={tabNow} onChange={setTab} ariaLabel="Section" className="w-max min-w-full" />
          </div>
          {docs.error && ['overview', 'doctors', 'investment'].includes(tabNow) ? (
            <Notice>Doctor support and service could not be loaded: {docs.error.message ?? String(docs.error)}</Notice>
          ) : null}
          {eff.error && tabNow === 'effort' ? (
            <Notice>Visits and leave could not be loaded: {eff.error.message ?? String(eff.error)}</Notice>
          ) : null}
          {prod.error && tabNow === 'products' ? (
            <Notice>Products could not be loaded: {prod.error.message ?? String(prod.error)}</Notice>
          ) : null}
          <div>
            {tabNow === 'overview' ? (
              <OverviewSection
                sc={view.sc}
                period={period}
                periodName={periodName}
                shared={view.shared}
                doctors={view.doctors}
                doctorsLoading={doctorsLoading}
                coverage={view.coverage}
                coverageLoading={!cov && !covCall.error}
                onCoverage={() => setTab('missed')}
                stock={view.stock}
                trendData={view.trend}
                month={month}
                mi={mi}
                open={ix.open}
                onMonth={setMi}
                attention={view.attention}
                onPick={pick}
              />
            ) : null}
            {tabNow === 'sales' ? (
              <SalesSection sc={view.sc} period={period} periodName={periodName} shared={view.shared} hqs={view.hqs} />
            ) : null}
            {tabNow === 'doctors' ? (
              <DoctorsSection
                ix={ix}
                scope={view.scope}
                buckets={view.doctors}
                months={ix.months}
                mi={mi}
                from={pa}
                periodName={periodName}
                open={ix.open}
                onMonth={setMi}
                loading={doctorsLoading}
              />
            ) : null}
            {tabNow === 'missed' ? (
              <NotVisitedSection
                ix={ix}
                cov={cov}
                scope={view.scope}
                months={ix.months}
                mi={mi}
                from={pa}
                periodName={periodName}
                error={covCall.error}
                onRetry={covCall.reload}
              />
            ) : null}
            {tabNow === 'stockists' ? <StockistsSection stock={view.stock} months={ix.months} mi={mi} from={pa} periodName={periodName} open={ix.open} /> : null}
            {tabNow === 'effort' ? (
              <EffortSection ix={ix} scope={view.scope} mi={mi} from={pa} periodName={periodName} open={ix.open} onMonth={setMi} loading={effortLoading} />
            ) : null}
            {tabNow === 'investment' ? (
              <InvestmentSection ix={ix} scope={view.scope} mi={mi} from={pa} period={period} periodName={periodName} open={ix.open} onMonth={setMi} loading={doctorsLoading} />
            ) : null}
            {tabNow === 'products' ? (
              <ProductsSection ix={ix} scope={view.scope} mi={mi} from={pa} periodName={periodName} open={ix.open} onMonth={setMi} loading={productsLoading} />
            ) : null}
            {tabNow === 'more' && showMockSheets ? <MoreSection ix={ix} scope={view.scope} mi={mi} /> : null}
          </div>
        </div>
      </div>
    </>,
  );
}
