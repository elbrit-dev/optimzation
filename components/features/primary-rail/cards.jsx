/* Primary's cards and summary (15 Dec 2026), built from the drill layout's
   parts. A card opens one level in place; a row in it opens a peek with a
   button to that row's page. The side bar also moves between pages. */

import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Callout, Card, Chevron, Dot, Fold, FoldList, Muted, Notice, Peek, Progress, Retry, Skeleton, Stats, Status, SummaryPanel, useAsync, useDrillContext, useSubPage } from '../drill';
import { MixBars, SalesBars, fullDay } from './charts';
import { fetchBillItems, fetchDay, fetchProducts, scopeOf } from './data';
import { forecastOf, full, growthOf, growthText, pctText, short, shortTeam, statusOf, todayISO } from './format';
import sty from './PrimaryRail.module.css';

export const RED = '#dc2626';
export const GREEN = '#16a34a';
export const ratio = (f) => (f.target ? f.inc / f.target : null);
export const hqLabel = (s) => String(s || '').replace(/^HQ[-\s]+/i, '');
/* Where the period should be today: drawn only once the bar has passed it,
   and then lit (the user, 16 Dec 2026); short of it, nothing. */
const markOf = (pace, r) => (pace?.live && r != null && r >= pace.frac ? pace.frac : null);
const Bar = ({ r, pace, thin }) => {
  const m = markOf(pace, r);
  return <Progress value={r} mark={m} hit={m != null} thin={thin} markTitle="Past where it should be today" />;
};

/* The page's path → the report scope its own reads use (summary products,
   today's bills, a bill's items). The people view has its own (PrimaryRail). */
export const ScopeCtx = createContext(null);
const useToScope = () => useContext(ScopeCtx) || scopeOf;
const neg = (v) => (v < 0 ? RED : undefined);

/* ---- small pieces ---- */

function Growth({ g, label }) {
  if (g == null) return null;
  return <span className={sty.growth} data-up={g >= 0 ? '1' : '0'} title={label ? `vs ${label}` : undefined}>{growthText(g)}{label ? <small> vs {label}</small> : null}</span>;
}
const SubGrowth = ({ g }) => (g == null ? null : <small className={sty.subG} data-up={g >= 0 ? '1' : '0'}>{growthText(g)}</small>);

/* The figure in as few characters as it reads (−₹43K, ₹3.4L): for the
   narrowest phones, where five figures share a row. */
function tiny(v) {
  const n = Number(v) || 0, a = Math.abs(n), sg = n < 0 ? '−' : '';
  if (a >= 1e7) return `${sg}₹${(a / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `${sg}₹${(a / 1e5).toFixed(a >= 1e6 ? 0 : 1)}L`;
  if (a >= 1e3) return `${sg}₹${Math.round(a / 1e3)}K`;
  return `${sg}₹${Math.round(a)}`;
}

/* Sales, returns and offers of one row (inc. primary = sales + returns -
   breakage; offers are shown, not taken off). */
function MiniFigs({ f, bills, inc, last = '' }) {
  const cells = [
    (inc ?? (bills == null && !f.target)) && ['Inc.', f.inc],
    ['Sales', f.gross],
    ['Returns', f.ret],
    ['Offers', f.offers],
    bills != null ? ['Bills', null, String(bills)] : (f.target ? ['To bill', Math.max(0, f.target - f.inc)] : null),
    last && ['Last bill', null, last],
  ].filter(Boolean);
  return (
    <span className={sty.miniFigs}>
      {cells.map(([k, v, txt]) => (
        <span key={k} className={sty.miniFig}>
          <small>{k}</small>
          <b style={v < 0 ? { color: RED } : undefined}>
            {txt ?? (k === 'To bill' && v === 0 ? 'Met' : <><span className={sty.vFull}>{short(v)}</span><span className={sty.vTiny}>{tiny(v)}</span></>)}
          </b>
        </span>
      ))}
    </span>
  );
}

const monthName = (ym) => (ym ? new Date(`${ym.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' }) : '');
const daysSince = (isoDay) => (isoDay ? Math.round((new Date(`${todayISO()}T00:00:00`) - new Date(`${isoDay}T00:00:00`)) / 864e5) : null);
export function notBilledLine(kid) {
  const d = daysSince(kid.lastDate);
  if (d != null) return `No bill for ${d} days · last ${fullDay(kid.lastDate)}`;
  return kid.lastMonth ? `Last bill ${monthName(kid.lastMonth)}` : 'No bill this month';
}

/* ---- top products / customers (read when the summary's details open) ----
   A switch flips the list between products and customers (the user, 15 Dec
   2026); a customer's own page has only products. */

const TOP_BY = [['BRAND', 'Products'], ['CUSTOMER', 'Customers']];
function Products({ range, path, limit = 5 }) {
  const [all, setAll] = useState(false);
  const toScope = useToScope();
  const scope = toScope(path);
  const canCust = !scope.customer;
  const [by, setBy] = useState('BRAND');
  const pick = canCust ? by : 'BRAND';
  const load = useCallback(() => fetchProducts({ from: range[0], to: range[1], scope: toScope(path), by: pick }), [range, path, pick, toScope]);
  const st = useAsync(load);
  const rowsAll = st.data || [];
  const max = Math.max(1, ...rowsAll.map((r) => Math.max(r.f.gross, Math.abs(Math.min(0, r.f.ret)))));
  const rows = all ? rowsAll : rowsAll.slice(0, limit);
  return (
    <div className={sty.products}>
      <div className={sty.topHead}>
        <span className={sty.boxLabel}>{canCust ? 'Gross, returns' : 'Products · gross, returns'}</span>
        {canCust && (
          <span className={sty.seg} role="group" aria-label="Show">
            {TOP_BY.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={pick === k} onClick={() => { setBy(k); setAll(false); }}>{l}</button>
            ))}
          </span>
        )}
      </div>
      {st.status === 'loading' && <Skeleton lines={3} />}
      {st.status === 'error' && <Retry onClick={st.retry} />}
      {st.status === 'ready' && !rowsAll.length && <Muted>Nothing billed</Muted>}
      {rows.map((r) => (
        <div key={r.name} className={sty.prodRow}>
          <span className={sty.prodName} title={r.name}>{r.name}</span>
          <span className={sty.prodBar}>
            <span style={{ width: `${(r.f.gross / max) * 100}%` }} />
            {r.f.ret < 0 && <span className={sty.prodRet} style={{ width: `${(Math.abs(r.f.ret) / max) * 100}%` }} />}
          </span>
          <b className={sty.prodV}>{short(r.f.gross)}{r.f.ret < 0 && <small>{short(r.f.ret)}</small>}</b>
        </div>
      ))}
      {rowsAll.length > limit && (
        <button type="button" className={sty.more} onClick={() => setAll((x) => !x)}>{all ? 'Show less' : `All ${rowsAll.length}`}</button>
      )}
    </div>
  );
}

/* ---- months (the user, 15 Dec 2026) ----------------------------------------
   With more than one month picked the engine sends its day-wise split by
   MONTH ('2026-10'): cards then carry month bars, and a peek a month-by-month
   table. One month picked: cards carry no chart. */

export const isMonthly = (days) => !!days?.length && String(days[0].date).length === 7;
const monName = (ym, withYear) => {
  const d = new Date(`${ym}-01T00:00:00`);
  return d.toLocaleDateString('en-IN', { month: 'short' }) + (withYear ? ` ’${String(d.getFullYear()).slice(2)}` : '');
};
const yearsOf = (pts) => new Set(pts.map((p) => String(p.date).slice(0, 4))).size > 1;
const CardMonths = ({ days }) => (isMonthly(days) ? <SalesBars points={days} size="card" /> : null);

/* Month by month in a peek: inc. first, sales, offers, returns and the change
   on the month before. Scrolls sideways on a narrow phone. */
function MonthTable({ days }) {
  if (!isMonthly(days)) return null;
  const yr = yearsOf(days);
  const t = days.reduce((a, p) => ({ gross: a.gross + p.gross, ret: a.ret + p.ret, inc: a.inc + p.inc, offers: a.offers + (p.offers || 0) }), { gross: 0, ret: 0, inc: 0, offers: 0 });
  return (
    <div className={sty.monWrap}>
      <table className={sty.monTable}>
        <thead><tr><th>Month</th><th>Inc.</th><th>Sales</th><th>Offers</th><th>Returns</th><th>vs prev</th></tr></thead>
        <tbody>
          {days.map((p, i) => {
            const g = i ? growthOf(p.inc, days[i - 1].inc) : null;
            return (
              <tr key={p.date}>
                <td>{monName(p.date, yr)}</td>
                <td style={{ color: neg(p.inc) }}><b>{short(p.inc)}</b></td>
                <td>{short(p.gross)}</td>
                <td>{short(p.offers || 0)}</td>
                <td style={{ color: neg(p.ret) }}>{short(p.ret)}</td>
                <td>{g == null ? '—' : <span className={sty.subG} data-up={g >= 0 ? '1' : '0'}>{growthText(g)}</span>}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot><tr><td>Total</td><td style={{ color: neg(t.inc) }}><b>{short(t.inc)}</b></td><td>{short(t.gross)}</td><td>{short(t.offers)}</td><td style={{ color: neg(t.ret) }}>{short(t.ret)}</td><td /></tr></tfoot>
      </table>
    </div>
  );
}

/* ---- the scope's own summary ---- */

export const SalesSummary = memo(function SalesSummary({ page, pace, levelId, title, range, path }) {
  const f = page.total;
  const r = ratio(f);
  const toBill = Math.max(0, f.target - f.inc);
  const perDay = pace.live && pace.left > 0 ? toBill / pace.left : 0;
  const hasTarget = f.target > 0 && levelId !== 'bills';
  const fc = forecastOf(f.inc, page.days, pace);
  const g = growthOf(f.inc, page.cmp?.total);
  const today = pace.live ? { k: 'Today', v: short(page.today.inc), c: neg(page.today.inc) } : null;
  const stats = hasTarget
    ? [
      { k: 'To bill', v: toBill > 0 ? short(toBill) : 'Met', c: toBill > 0 ? undefined : GREEN },
      pace.live && { k: 'Need / day', v: perDay > 0 ? short(perDay) : '—' },
      fc && { k: isMonthly(page.days) ? 'Period end' : 'Month-end', v: short(fc.end), sub: pctText(fc.end / f.target), c: fc.end >= f.target ? GREEN : undefined },
      today,
    ]
    : [
      { k: 'Gross', v: short(f.gross) },
      { k: 'Returns', v: short(f.ret), c: neg(f.ret) },
      fc && { k: isMonthly(page.days) ? 'Period end' : 'Month-end', v: short(fc.end) },
      today,
    ];
  return (
    <SummaryPanel
      label={`${title} summary`}
      title={title}
      kicker="Summary"
      amount={short(f.inc)}
      amountColor={neg(f.inc)}
      of={hasTarget ? `of ${short(f.target)}` : null}
      status={hasTarget ? statusOf(f, pace) : null}
      progress={hasTarget ? <Bar r={r} pace={pace} /> : null}
      line={hasTarget ? <span><b>{pctText(r)}</b>{pace.live ? ` · pace ${pctText(pace.frac)} · ${pace.left}d left` : ' achieved'}</span> : <span>Inc. Primary</span>}
      aside={<Growth g={g} label={page.cmp?.label} />}
      stats={stats}
      chart={<SalesBars points={page.days} todayISO={pace.live ? todayISO() : null} />}
      more={(
        <>
          <Muted>{full(f.inc)}{page.cmp ? ` · ${page.cmp.label}: ${full(page.cmp.total)}` : ''}</Muted>
          <MonthTable days={page.days} />
          <MixBars f={f} />
          <Stats wide items={[
            { k: 'Expiry', v: full(f.expired), c: neg(f.expired) },
            { k: 'Return', v: full(f.salesReturn), c: neg(f.salesReturn) },
            { k: 'Breakage', v: full(f.breakage), c: neg(f.breakage) },
            { k: 'Claim', v: full(f.claim) },
            { k: 'Prod offer', v: full(f.prodOffer) },
            { k: 'Price offer', v: full(f.invOffer) },
          ]} />
          <Products range={range} path={path} />
        </>
      )}
    />
  );
});

export const NotBilledNote = ({ kid }) => (
  <Notice title="Not billed" text={`${notBilledLine(kid)}${kid.avg > 0 ? ` · ~${short(kid.avg)}/mo` : ''}`} />
);

/* "5 teams = 38.4% of ₹6.25 Cr to bill" -- taps to the Big gap chip. */
export function GapCallout({ gap, levelId, onPick }) {
  const nm = (n) => (levelId === 'teams' ? shortTeam(n) : hqLabel(n));
  return (
    <Callout
      onClick={onPick}
      title={<><b>{gap.names.size} {levelId === 'teams' ? 'teams' : 'HQs'} = {pctText(gap.share)}</b> of {short(gap.total)} to bill</>}
      sub={[...gap.names].map(nm).join(', ')}
    />
  );
}

/* ---- cards ---- */

/* A card opens ONE level in place; a row inside it opens that row's details
   in a Peek -- a sheet on a phone, a popup on a desktop -- with a button to
   open the row's own page (the user, 15 Dec 2026): home Team > HQ rows; a
   team's page HQ > customer rows; an HQ's page Customer > bill rows; a
   customer's page Bill > its items. */

/* The figures every peek opens with: the bar, the stats, the month's chart
   and the credit-note / offer split. */
function PeekFigures({ f, days, pace, target = true, extra = [] }) {
  const r = ratio(f);
  const has = target && f.target > 0;
  const fc = forecastOf(f.inc, days || [], pace);
  const toBill = Math.max(0, f.target - f.inc);
  const t = pace.live ? (days || []).find((d) => d.date === todayISO()) : null;
  return (
    <>
      {has && <Bar r={r} pace={pace} />}
      {has && <span className={sty.peekLine}><span><b>{pctText(r)}</b>{pace.live ? ` · pace ${pctText(pace.frac)} · ${pace.left}d left` : ' achieved'}</span></span>}
      <Stats items={[
        { k: 'Inc.', v: short(f.inc), c: neg(f.inc) },
        { k: 'Sales', v: short(f.gross) },
        { k: 'Returns', v: short(f.ret), c: neg(f.ret) },
        { k: 'Offers', v: short(f.offers) },
        has && { k: 'To bill', v: toBill > 0 ? short(toBill) : 'Met', c: toBill > 0 ? undefined : GREEN },
        has && pace.live && { k: 'Need / day', v: pace.left > 0 && toBill > 0 ? short(toBill / pace.left) : '—' },
        fc && { k: isMonthly(days) ? 'Period end' : 'Month-end', v: short(fc.end), sub: has ? pctText(fc.end / f.target) : undefined },
        t && { k: 'Today', v: short(t.inc), c: neg(t.inc) },
        ...extra,
      ]} />
      <SalesBars points={days} todayISO={pace.live ? todayISO() : null} />
      <MonthTable days={days} />
      <MixBars f={f} />
      <Stats wide items={[
        { k: 'Expiry', v: full(f.expired), c: neg(f.expired) },
        { k: 'Return', v: full(f.salesReturn), c: neg(f.salesReturn) },
        { k: 'Breakage', v: full(f.breakage), c: neg(f.breakage) },
        { k: 'Claim', v: full(f.claim) },
        { k: 'Prod offer', v: full(f.prodOffer) },
        { k: 'Price offer', v: full(f.invOffer) },
      ]} />
    </>
  );
}
const PeekSection = ({ title, count, right, children }) => (
  <section className={sty.peekSec}>
    <h3 className={sty.peekH}>{title}{count != null && <span>{count}</span>}{right}</h3>
    {children}
  </section>
);
const lastBillOf = (days) => {
  const hits = (days || []).filter((d) => d.inc || d.gross || d.ret);
  const d = hits.length ? hits[hits.length - 1].date : '';
  return d.length === 10 ? d : '';
};
const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));

/* A team or an HQ: a team opens to its HQs, an HQ to its customers. */
export function UnitCard({ kid, ctx }) {
  const { pace } = ctx.env;
  const levelId = ctx.level.id;
  const f = kid.f, r = ratio(f), s = statusOf(f, pace);
  const g = growthOf(f.inc, ctx.data?.cmp?.by?.[kid.name]);
  const hqPath = useMemo(() => (levelId === 'hqs' ? [ctx.path[0], kid.name] : null), [levelId, ctx.path, kid.name]);
  const hqPage = useSubPage(ctx, ctx.open ? hqPath : null);
  return (
    <Card
      open={ctx.open}
      onToggle={ctx.toggle}
      title={levelId === 'teams' ? shortTeam(kid.name) : kid.name}
      extra={levelId === 'teams' && kid.subs.length > 0 ? <small className={sty.count}>{kid.subs.length} HQ</small> : null}
      tags={<><Growth g={g} /><Dot s={s} /></>}
      value={f.target ? pctText(r) : short(f.inc)}
      valueColor={r != null && r < 0 ? RED : undefined}
      below={<>{f.target > 0 && <Bar r={r} pace={pace} thin />}<MiniFigs f={f} inc /><CardMonths days={kid.days} /></>}
      body={levelId === 'teams' ? (
        kid.subs.length ? (
          <FoldList>
            {kid.subs.slice().sort((a, b) => (ratio(a.f) ?? -9) - (ratio(b.f) ?? -9)).map((h) => (
              <HqRow key={h.name} h={h} team={kid.name} ctx={ctx} g={growthOf(h.f.inc, ctx.data?.cmp?.by?.[`${kid.name}|${h.name}`])} />
            ))}
          </FoldList>
        ) : <Muted>No HQs</Muted>
      ) : (
        <CustomerRows entry={hqPage} onRetry={() => ctx.need(hqPath, true)} ctx={ctx} at={hqPath} />
      )}
    />
  );
}

/* An HQ inside a team card: its tap opens the HQ's peek. */
function HqRow({ h, g, team, ctx }) {
  const { pace } = ctx.env;
  const [open, setOpen] = useState(false);
  const hr = ratio(h.f), s = statusOf(h.f, pace);
  return (
    <>
      <Fold
        title={h.name}
        badge={<SubGrowth g={g} />}
        value={h.f.target ? pctText(hr) : short(h.f.inc)}
        valueColor={hr != null && hr < 0 ? RED : undefined}
        below={<>{h.f.target > 0 && <Bar r={hr} pace={pace} thin />}<MiniFigs f={h.f} /></>}
        chevron="more"
        onToggle={() => setOpen(true)}
      />
      <Peek
        open={open}
        onClose={() => setOpen(false)}
        kicker="HQ"
        title={h.name}
        tint={s?.c}
        pills={<><b className={sty.peekAmt} style={{ color: neg(h.f.inc) }}>{h.f.target ? pctText(hr) : short(h.f.inc)}</b>{h.f.target > 0 && <span className={sty.peekOf}>{short(h.f.inc)} of {short(h.f.target)}</span>}<Status s={s} /><Growth g={g} label={ctx.data?.cmp?.label} /></>}
        action={{ label: 'Open HQ page', onClick: () => ctx.go([team, h.name]) }}
      >
        <HqPeekBody f={h.f} team={team} hq={h.name} ctx={ctx} />
      </Peek>
    </>
  );
}

/* Read only when the peek is open (Peek draws its body only then). */
function HqPeekBody({ f, team, hq, ctx }) {
  const hqPath = useMemo(() => [team, hq], [team, hq]);
  const entry = useSubPage(ctx, hqPath);
  return (
    <>
      <PeekFigures f={f} days={entry?.data?.days} pace={ctx.env.pace} />
      <PeekSection title="Customers" count={entry?.data?.kids?.length}>
        <CustomerRows entry={entry} onRetry={() => ctx.need(hqPath, true)} />
      </PeekSection>
    </>
  );
}

/* ---- By employee (16 Dec 2026) ----
   A person's card opens to the people right under them (an SM's RBMs...), a
   BE's to their customers; a row opens that person's peek. */

export function PersonMeta({ k }) {
  const place = k.level === 3 && k.hq
    ? `${hqLabel(k.hq)} · ${shortTeam(k.dept)}`
    : `${k.teams.length === 1 ? shortTeam(k.teams[0]) : `${k.teams.length} teams`} · ${k.hqs} HQ${k.hqs === 1 ? '' : 's'}`;
  return (
    <span className={sty.personMeta}>
      {k.grade && <i>{k.grade}</i>}
      <span>{place}</span>
      {k.shared && <em title="Other BEs work this HQ too: the HQ's whole figure">Shared HQ</em>}
    </span>
  );
}

export function PersonCard({ kid, ctx }) {
  const { pace } = ctx.env;
  const f = kid.f, r = ratio(f), s = statusOf(f, pace);
  const g = growthOf(f.inc, ctx.data?.cmp?.by?.[kid.name]);
  const isBe = ctx.level.id === 'bes';
  const bePath = useMemo(() => (isBe ? [...ctx.path, kid.name] : null), [isBe, ctx.path, kid.name]);
  const bePage = useSubPage(ctx, ctx.open ? bePath : null);
  const subs = kid.subs || [];
  return (
    <Card
      open={ctx.open}
      onToggle={ctx.toggle}
      title={kid.label}
      extra={!isBe && subs.length > 0 ? <small className={sty.count}>{subs.length} {['RBM', 'ABM', 'BE'][kid.level] || ''}{subs.length === 1 ? '' : 's'}</small> : null}
      tags={<><Growth g={g} /><Dot s={s} /></>}
      value={f.target ? pctText(r) : short(f.inc)}
      valueColor={r != null && r < 0 ? RED : undefined}
      below={<><PersonMeta k={kid} />{f.target > 0 && <Bar r={r} pace={pace} thin />}<MiniFigs f={f} inc /><CardMonths days={kid.days} /></>}
      body={isBe ? (
        <CustomerRows entry={bePage} onRetry={() => ctx.need(bePath, true)} ctx={ctx} at={bePath} />
      ) : subs.length ? (
        <FoldList>
          {subs.slice().sort((a, b) => (ratio(a.f) ?? -9) - (ratio(b.f) ?? -9)).map((p) => (
            <PersonRow key={p.name} p={p} g={growthOf(p.f.inc, p.cmp)} ctx={ctx} to={[...ctx.path, kid.name, p.name]} />
          ))}
        </FoldList>
      ) : <Muted>Nobody under</Muted>}
    />
  );
}

function PersonRow({ p, g, ctx, to }) {
  const { pace } = ctx.env;
  const [open, setOpen] = useState(false);
  const pr = ratio(p.f), s = statusOf(p.f, pace);
  return (
    <>
      <Fold
        title={p.label}
        badge={<SubGrowth g={g} />}
        value={p.f.target ? pctText(pr) : short(p.f.inc)}
        valueColor={pr != null && pr < 0 ? RED : undefined}
        below={<><PersonMeta k={p} />{p.f.target > 0 && <Bar r={pr} pace={pace} thin />}<MiniFigs f={p.f} /></>}
        chevron="more"
        onToggle={() => setOpen(true)}
      />
      <Peek
        open={open}
        onClose={() => setOpen(false)}
        kicker={p.grade || 'Team'}
        title={p.label}
        tint={s?.c}
        pills={<><b className={sty.peekAmt} style={{ color: neg(p.f.inc) }}>{p.f.target ? pctText(pr) : short(p.f.inc)}</b>{p.f.target > 0 && <span className={sty.peekOf}>{short(p.f.inc)} of {short(p.f.target)}</span>}<Status s={s} /><Growth g={g} label={ctx.data?.cmp?.label} /></>}
        action={{ label: 'Open page', onClick: () => ctx.go(to) }}
      >
        <PersonMeta k={p} />
        <PeekFigures f={p.f} days={p.days} pace={pace} />
        <PersonCustomers p={p} to={to} ctx={ctx} />
      </Peek>
    </>
  );
}

/* A person's customers in their peek (the user, 16 Dec 2026): a BE's are
   their HQ's page (with the not-billed); a manager's, every customer across
   their HQs, by inc. Drawn (and read) only while the peek is open. */
function PersonCustomers({ p, to, ctx }) {
  return p.level === 3 ? <BeCustomers to={to} ctx={ctx} /> : <TeamCustomers to={to} ctx={ctx} />;
}
function BeCustomers({ to, ctx }) {
  const entry = useSubPage(ctx, to);
  return (
    <PeekSection title="Customers" count={entry?.data?.kids?.length}>
      <CustomerRows entry={entry} onRetry={() => ctx.need(to, true)} />
    </PeekSection>
  );
}
function TeamCustomers({ to, ctx }) {
  const [all, setAll] = useState(false);
  const toScope = useToScope();
  const { from, to: upto } = ctx.env;
  const load = useCallback(() => fetchProducts({ from, to: upto, scope: toScope(to), by: 'CUSTOMER', full: true }), [from, upto, to, toScope]);
  const st = useAsync(load);
  const rows = useMemo(() => (st.data || []).slice().sort((a, b) => b.f.inc - a.f.inc), [st.data]);
  const shown = all ? rows : rows.slice(0, 10);
  return (
    <PeekSection title="Customers" count={st.data ? rows.length : undefined}>
      {st.status === 'loading' && <Skeleton lines={3} />}
      {st.status === 'error' && <Retry onClick={st.retry} />}
      {st.status === 'ready' && !rows.length && <Muted>Nothing billed</Muted>}
      {shown.length > 0 && (
        <FoldList>
          {shown.map((c) => (
            <Fold key={c.name} title={c.name} value={short(c.f.inc)} valueColor={neg(c.f.inc)} below={<MiniFigs f={c.f} inc={false} />} />
          ))}
        </FoldList>
      )}
      {rows.length > 10 && (
        <button type="button" className={sty.more} onClick={() => setAll((x) => !x)}>{all ? 'Show less' : `All ${rows.length}`}</button>
      )}
    </PeekSection>
  );
}

/* An HQ's customers: billed ones by amount, then the not-billed. With `at`
   (the HQ's path) a billed row opens the customer's peek; inside a peek
   (no `at`) rows are figures only. */
function CustomerRows({ entry, onRetry, ctx, at }) {
  if (!entry || (entry.status === 'loading' && !entry.data)) return <Skeleton lines={3} />;
  if (entry.status === 'error' && !entry.data) return <Retry onClick={onRetry} />;
  const kids = (entry.data?.kids || []).slice().sort((a, b) => (a.notBilled - b.notBilled) || (a.notBilled ? (b.avg || 0) - (a.avg || 0) : b.f.inc - a.f.inc));
  if (!kids.length) return <Muted>No customers</Muted>;
  return (
    <FoldList>
      {kids.map((c) => (
        <CustRow key={c.name} c={c} g={c.notBilled ? null : growthOf(c.f.inc, entry.data?.cmp?.by?.[c.name])}
          ctx={at ? ctx : null} path={at ? [...at, c.name] : null} cmpLabel={entry.data?.cmp?.label} />
      ))}
    </FoldList>
  );
}

function CustRow({ c, g, ctx, path, cmpLabel }) {
  const [open, setOpen] = useState(false);
  if (c.notBilled) {
    return (
      <Fold title={c.name} value="Not billed" valueColor={RED} tone="warn"
        below={<small className={sty.custMeta}>{notBilledLine(c)}{c.avg > 0 ? ` · ~${short(c.avg)}/mo` : ''}</small>} />
    );
  }
  const last = lastBillOf(c.days);
  return (
    <>
      <Fold title={c.name} badge={<SubGrowth g={g} />} value={short(c.f.inc)} valueColor={neg(c.f.inc)}
        below={<MiniFigs f={c.f} bills={c.bills.length} />}
        chevron={ctx ? 'more' : undefined} onToggle={ctx ? () => setOpen(true) : undefined} />
      {ctx && (
        <Peek
          open={open}
          onClose={() => setOpen(false)}
          kicker="Customer"
          title={c.name}
          tint={c.f.inc < 0 ? RED : '#2563eb'}
          pills={<><b className={sty.peekAmt} style={{ color: neg(c.f.inc) }}>{short(c.f.inc)}</b>{last && <span className={sty.peekOf}>Last bill {fullDay(last)}</span>}<Growth g={g} label={cmpLabel} /></>}
          action={{ label: 'Open customer page', onClick: () => ctx.go(path) }}
        >
          <PeekFigures f={c.f} days={c.days} pace={ctx.env.pace} target={false} extra={[{ k: 'Bills', v: String(c.bills.length) }]} />
          <PeekSection title="Bills" count={c.bills.length}>
            <div className={sty.bills}>{c.bills.slice().sort(byDateDesc).map((b) => <BillRow key={b.id} bill={b} date={b.date} flat />)}</div>
          </PeekSection>
        </Peek>
      )}
    </>
  );
}

/* A customer on its HQ's page: opens to its bills, each of which opens its
   items in a peek; a not-billed one doesn't open. */
export function CustomerCard({ kid, ctx }) {
  const f = kid.f;
  const g = kid.notBilled ? null : growthOf(f.inc, ctx.data?.cmp?.by?.[kid.name]);
  const last = lastBillOf(kid.days);
  const custPath = useMemo(() => [...ctx.path, kid.name], [ctx.path, kid.name]);
  return (
    <Card
      open={ctx.open && !kid.notBilled}
      onToggle={kid.notBilled ? undefined : ctx.toggle}
      tone={kid.notBilled ? 'warn' : undefined}
      title={kid.name}
      tags={<Growth g={g} />}
      value={kid.notBilled ? 'Not billed' : short(f.inc)}
      valueColor={kid.notBilled || f.inc < 0 ? RED : undefined}
      below={kid.notBilled ? (
        <span className={sty.nbRow}>
          <span className={sty.cardSub}>{notBilledLine(kid)}</span>
          {kid.avg > 0 && <span className={sty.cardSub}>~{short(kid.avg)}/mo</span>}
        </span>
      ) : <><MiniFigs f={f} bills={kid.bills.length} last={last ? fullDay(last) : ''} /><CardMonths days={kid.days} /></>}
      body={kid.notBilled ? null : (
        <div className={sty.bills}>
          {kid.bills.slice().sort(byDateDesc).map((b) => <BillRow key={b.id} bill={b} date={b.date} range={ctx.env.range} path={custPath} customer={kid.name} />)}
        </div>
      )}
    />
  );
}

const inr = (v, dp = 0) => `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
const nos = (q) => Math.abs(Math.round(q)).toLocaleString('en-IN');
/* What a credit-note line was for, from the engine's own split. */
function retKind(f) {
  const k = [['Expiry', f.expired], ['Breakage', f.breakage], ['Return', f.salesReturn]].filter(([, v]) => v);
  return k.map(([t]) => t).join(' + ');
}

/* One bill, opened: a strip of its totals, then every item with qty × rate,
   its batches, and what a credit note was for or an offer given. */
function BillItems({ load, cn }) {
  const st = useAsync(load);
  if (st.status === 'loading') return <Skeleton />;
  if (st.status === 'error') return <Retry onClick={st.retry} />;
  const items = st.data;
  if (!items.length) return <Muted>No items</Muted>;
  const t = items.reduce((a, it) => ({ qty: a.qty + it.f.qty, gross: a.gross + it.f.gross, ret: a.ret + it.f.ret, offers: a.offers + it.f.offers, inc: a.inc + it.f.inc }), { qty: 0, gross: 0, ret: 0, offers: 0, inc: 0 });
  const strip = [
    ['Items', String(items.length)],
    ['Qty', nos(t.qty)],
    cn ? ['Credit', inr(t.ret || t.inc), true] : ['Value', inr(t.gross)],
    t.offers ? ['Offers', inr(t.offers)] : null,
  ].filter(Boolean);
  const total = cn ? t.inc : t.gross || t.inc;
  return (
    <div className={sty.billDetail}>
      <div className={sty.billStrip}>
        {strip.map(([k, v, red]) => <span key={k}><small>{k}</small><b style={red ? { color: RED } : undefined}>{v}</b></span>)}
      </div>
      <ol className={sty.lines}>
        {items.map((it) => {
          const q = Math.abs(it.f.qty);
          const amt = cn ? it.f.inc : it.f.gross || it.f.inc;
          const rate = q ? Math.abs(amt) / q : 0;
          const kind = cn ? retKind(it.f) : '';
          return (
            <li key={it.name} className={sty.line}>
              <span className={sty.lineTop}>
                <span className={sty.lineName} title={it.name}>{it.name}</span>
                <b style={amt < 0 ? { color: RED } : undefined}>{inr(amt, 2)}</b>
              </span>
              <span className={sty.lineSub}>
                <span>{nos(it.f.qty)} × {inr(rate, 2)}</span>
                {it.batches.length > 0 && (
                  <span className={sty.batch} title={it.batches.map((x) => x.name).join(', ')}>
                    {it.batches.length === 1 ? `Batch ${it.batches[0].name}` : `${it.batches.length} batches`}
                  </span>
                )}
                {kind && <span className={sty.tagRed}>{kind}</span>}
                {it.f.offers > 0 && <span className={sty.tagBlue}>Offer {inr(it.f.offers)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <div className={sty.billTotal}>
        <span>Total</span>
        <b style={total < 0 ? { color: RED } : undefined}>{inr(total, 2)}</b>
      </div>
    </div>
  );
}

/* One bill (or credit note). Inside a customer card its tap opens a peek
   with its items; on a customer's page (`inline`, with `open` / `onToggle`
   from the page so a side-bar tap opens it too) it opens its items in place;
   `flat` = a plain row in a peek's list (doesn't open). */
export function BillRow({ bill, date, range, path, customer, sub, flat = false, inline = false, open: openIn, onToggle }) {
  const [openOwn, setOpenOwn] = useState(false);
  const open = onToggle ? !!openIn : openOwn;
  const toggle = onToggle || (() => setOpenOwn((x) => !x));
  const cn = bill.f.inc < 0 || /^CN-/i.test(bill.id);
  const toScope = useToScope();
  const load = useCallback(() => fetchBillItems({ from: range[0], to: range[1], scope: toScope(path), bill: bill.id }), [range, path, bill.id, toScope]);
  const d = date && String(date).length === 10 ? new Date(`${date}T00:00:00`) : null;
  const Tag = flat ? 'div' : 'button';
  return (
    <div className={sty.bill} data-open={inline && open ? '1' : '0'}>
      <Tag
        type={flat ? undefined : 'button'}
        className={sty.billHead}
        aria-expanded={inline ? open : undefined}
        aria-haspopup={!flat && !inline ? 'dialog' : undefined}
        onClick={flat ? undefined : toggle}
      >
        {d ? (
          <span className={sty.dateTile} data-cn={cn ? '1' : '0'}>
            <b>{d.getDate()}</b><small>{d.toLocaleDateString('en-IN', { month: 'short' })}</small>
          </span>
        ) : <span className={sty.billDot} data-cn={cn ? '1' : '0'} aria-hidden="true" />}
        <span className={sty.billId}>{bill.id}<small>{sub ? `${cn ? 'Credit note' : 'Invoice'} · ${sub}` : cn ? 'Credit note' : 'Invoice'}</small></span>
        <b className={sty.billAmt} style={bill.f.inc < 0 ? { color: RED } : undefined}>{short(bill.f.inc)}</b>
        {inline && <Chevron open={open} />}
        {!flat && !inline && <span className={sty.billArrow} aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg></span>}
      </Tag>
      {inline && open && <div className={sty.billBody}><BillItems load={load} cn={cn} /></div>}
      {!flat && !inline && (
        <Peek
          open={open}
          onClose={toggle}
          kicker={cn ? 'Credit note' : 'Invoice'}
          title={bill.id}
          tint={cn ? RED : '#2563eb'}
          pills={<><b className={sty.peekAmt} style={{ color: neg(bill.f.inc) }}>{short(bill.f.inc)}</b>{d && <span className={sty.peekOf}>{fullDay(date)}</span>}{customer && <span className={sty.peekOf}>{customer}</span>}</>}
        >
          <BillItems load={load} cn={cn} />
        </Peek>
      )}
    </div>
  );
}

/* ---- "?" by the page title: what each word means (the user, 15–16 Dec
   2026) ----
   One plain line each, for the sales team, beside a small picture of where
   it shows on the screen, an arrow on the part it means. */

const G = '#16a34a', GREY = '#cbd2dc', ORANGE = '#f59e0b', BLUE = '#2563eb', INKC = '#344054';
/* A pointing arrow: from (x1, y1) to (x2, y2), head at the end. */
function Pointer({ x1, y1, x2, y2 }) {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 5;
  const p = (t) => `${x2 - h * Math.cos(a + t)},${y2 - h * Math.sin(a + t)}`;
  return (
    <g stroke={BLUE} strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={`M${x1} ${y1} L${x2} ${y2}`} />
      <path d={`M${p(0.5)} L${x2} ${y2} L${p(-0.5)}`} />
    </g>
  );
}
const Note = ({ x, y, children, anchor = 'start', c = BLUE }) => <text x={x} y={y} fontSize="8.5" fontWeight="700" fill={c} textAnchor={anchor}>{children}</text>;
/* The month's bars, as on the summary: grey sales, green inc. inside,
   orange offers, the red returns line. */
function Columns({ ret = true, faint = false }) {
  const cols = [[30, 22], [40, 30], [24, 16], [36, 27]];
  return (
    <g opacity={faint ? 0.45 : 1}>
      <line x1="4" x2="116" y1="46" y2="46" stroke="#eaedf1" />
      {cols.map(([sv, iv], i) => {
        const x = 12 + i * 26;
        return (
          <g key={x}>
            <rect x={x} y={46 - sv} width="11" height={sv} rx="2" fill={GREY} />
            <rect x={x + 2} y={46 - iv} width="7" height={iv} rx="1.5" fill={G} />
            <rect x={x + 13} y={46 - [8, 12, 5, 9][i]} width="4" height={[8, 12, 5, 9][i]} rx="1" fill={ORANGE} />
          </g>
        );
      })}
      {ret && (
        <g>
          <path d="M17 40 C 30 36, 36 30, 43 33 S 62 41, 69 38 S 88 31, 95 35" stroke="#dc2626" strokeWidth="1.6" fill="none" />
          {[[17, 40], [43, 33], [69, 38], [95, 35]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="#fff" stroke="#dc2626" strokeWidth="1.3" />)}
        </g>
      )}
    </g>
  );
}
/* A card's head: name, %, bar. */
function MiniCard({ pct = '62%', fill = 0.62, mark = null, children }) {
  return (
    <g>
      <rect x="2" y="4" width="116" height="44" rx="7" fill="#fff" stroke="#e4e7ec" />
      <rect x="9" y="11" width="38" height="6" rx="3" fill="#d0d5dd" />
      <text x="111" y="18" fontSize="10" fontWeight="800" fill={INKC} textAnchor="end">{pct}</text>
      <rect x="9" y="25" width="102" height="5" rx="2.5" fill="#eceff3" />
      <rect x="9" y="25" width={102 * fill} height="5" rx="2.5" fill={G} />
      {mark != null && <rect x={9 + 102 * mark - 1.5} y="22" width="3" height="11" rx="1" fill="#fff" stroke={G} strokeWidth="1.2" />}
      {children}
    </g>
  );
}
const Box = ({ k, v, sub }) => (
  <g>
    <rect x="22" y="8" width="76" height="38" rx="7" fill="#f5f7fa" />
    <text x="30" y="21" fontSize="8.5" fill="#667085">{k}</text>
    <text x="30" y="35" fontSize="12" fontWeight="800" fill={INKC}>{v}</text>
    {sub && <text x="92" y="35" fontSize="8.5" fontWeight="700" fill={G} textAnchor="end">{sub}</text>}
  </g>
);

const PICS = {
  inc: <><Columns ret={false} /><Pointer x1="96" y1="8" x2="58" y2="24" /><Note x="98" y="10">Inc.</Note></>,
  sales: <><Columns ret={false} /><Pointer x1="90" y1="7" x2="60" y2="12" /><Note x="117" y="10" anchor="end">Sales</Note></>,
  ret: <><Columns /><Pointer x1="104" y1="10" x2="96" y2="31" /><Note x="70" y="9" c="#dc2626">Returns</Note></>,
  offers: <><Columns ret={false} /><Pointer x1="104" y1="8" x2="80" y2="30" /><Note x="70" y="8" c="#b54708">Offers</Note></>,
  pct: <MiniCard><Pointer x1="62" y1="41" x2="96" y2="20" /><Note x="9" y="43">% of target</Note></MiniCard>,
  tobill: (
    <MiniCard>
      <path d="M73 32 v3 h38 v-3" stroke={BLUE} strokeWidth="1.3" fill="none" />
      <Note x="92" y="44" anchor="middle">To bill</Note>
    </MiniCard>
  ),
  need: <Box k="Need / day" v="₹1.2 L" />,
  monthEnd: (
    <g>
      <path d="M8 44 L40 34 L64 27" stroke={G} strokeWidth="2" fill="none" />
      <path d="M64 27 L104 14" stroke={G} strokeWidth="2" strokeDasharray="3 3" fill="none" />
      <circle cx="104" cy="14" r="3" fill="#fff" stroke={G} strokeWidth="1.6" />
      <line x1="64" x2="64" y1="8" y2="46" stroke="#d0d5dd" strokeDasharray="2 2" />
      <Note x="60" y="44" anchor="end" c="#667085">today</Note>
      <Note x="96" y="10" anchor="end">month-end</Note>
    </g>
  ),
  today: (
    <g>
      <rect x="2" y="6" width="116" height="40" rx="7" fill="#fff" stroke="#e4e7ec" />
      <text x="9" y="19" fontSize="9" fontWeight="800" fill={INKC}>Today</text>
      <text x="9" y="36" fontSize="11" fontWeight="800" fill={G}>₹3.19 L</text>
      {[60, 88].map((x) => <rect key={x} x={x} y="24" width="24" height="16" rx="4" fill="#f5f7fa" stroke="#eaedf1" />)}
    </g>
  ),
  growth: (
    <g>
      <text x="14" y="22" fontSize="11" fontWeight="800" fill={G}>▲ 12%</text>
      <text x="14" y="40" fontSize="11" fontWeight="800" fill="#dc2626">▼ 8%</text>
      <Note x="66" y="22" c="#667085">up</Note>
      <Note x="66" y="40" c="#667085">down</Note>
    </g>
  ),
  dots: (
    <g>
      {[['#067647', 'Ahead'], ['#b54708', 'Behind'], ['#b42318', 'Far behind']].map(([c, t], i) => (
        <g key={t}><circle cx="12" cy={12 + i * 14} r="4" fill={c} /><text x="22" y={15 + i * 14} fontSize="9" fontWeight="700" fill={c}>{t}</text></g>
      ))}
    </g>
  ),
  mark: (
    <g>
      <rect x="6" y="12" width="104" height="6" rx="3" fill="#eceff3" />
      <rect x="6" y="12" width="76" height="6" rx="3" fill={G} />
      <rect x={6 + 104 * 0.55 - 1.5} y="8" width="3" height="14" rx="1" fill="#fff" stroke={G} strokeWidth="1.2" />
      <Pointer x1="40" y1="36" x2="62" y2="24" />
      <Note x="6" y="44">crossed: lit</Note>
      <rect x="66" y="36" width="44" height="5" rx="2.5" fill="#eceff3" />
      <rect x="66" y="36" width="16" height="5" rx="2.5" fill={G} />
      <Note x="110" y="50" anchor="end" c="#98a2b3">not yet: none</Note>
    </g>
  ),
  notBilled: (
    <g>
      <rect x="2" y="12" width="116" height="28" rx="7" fill="#fffaf5" stroke="#fedf89" />
      <rect x="9" y="22" width="40" height="6" rx="3" fill="#d0d5dd" />
      <text x="111" y="29" fontSize="9.5" fontWeight="800" fill="#dc2626" textAnchor="end">Not billed</text>
    </g>
  ),
  gap: (
    <g>
      {[['All', 6, 22, false], ['Big gap', 32, 40, true], ['Behind', 76, 34, false]].map(([t, x, w, on]) => (
        <g key={t}>
          <rect x={x} y="16" width={w} height="18" rx="9" fill={on ? '#101828' : '#fff'} stroke={on ? '#101828' : '#d0d5dd'} />
          <text x={x + w / 2} y="28" fontSize="8.5" fontWeight="700" fill={on ? '#fff' : INKC} textAnchor="middle">{t}</text>
        </g>
      ))}
    </g>
  ),
};

/* In tabs (the user, 16 Dec 2026): each word its heading, the picture the
   full width, what it means, then (16 Dec, the user) where the number comes
   from, its formula and a worked example. Checked against the ERP's Nov 2026
   totals: Sales − Returns = Net, and Inc. = Net + Breakage (breakage is not
   taken off). `what`, `pic`, then optional `from`, `calc`, `eg`, `note`. */
const HELP_TABS = [
  {
    id: 'figs', label: 'Figures', words: [
      { k: 'Inc. Primary', what: 'Our billing after returns. This is what counts towards target.', pic: 'inc', from: 'This month\'s bills and credit notes', calc: 'Sales − Expiry − Sales return', eg: '₹10 L − ₹40K − ₹60K = ₹9 L', note: 'Expiry = expired stock taken back. Sales return = stock sent back. Breakage is not taken off.' },
      { k: 'Sales', what: 'Value of every bill raised this month, before tax.', pic: 'sales', from: 'Sales invoices', calc: 'All bills added up', eg: '₹6 L + ₹4 L = ₹10 L', note: 'Samples, internal and cancelled bills are not counted.' },
      { k: 'Returns', what: 'Value of stock taken back.', pic: 'ret', from: 'Credit notes (bills for stock taken back)', calc: 'Expiry + Sales return + Breakage', eg: '₹40K + ₹60K + ₹10K = ₹1.1 L', note: 'Breakage = stock that reached damaged.' },
      { k: 'Offers', what: 'Free goods, price offers and claims we gave.', pic: 'offers', from: 'Bills and claims', calc: 'Free goods + Price offers + Claims', eg: '₹30K + ₹5K + ₹50K = ₹85K', note: 'Shown for information. Not taken off Inc. Primary.' },
    ],
  },
  {
    id: 'target', label: 'Target', words: [
      { k: '%', what: 'How much of this month\'s target is done.', pic: 'pct', from: 'Target: the month\'s target set for the HQ', calc: 'Inc. Primary ÷ Target × 100', eg: '₹9 L ÷ ₹12 L × 100 = 75%' },
      { k: 'To bill', what: 'How much more to bill to reach target.', pic: 'tobill', calc: 'Target − Inc. Primary', eg: '₹12 L − ₹9 L = ₹3 L', note: 'Shows Met once the target is reached.' },
      { k: 'Need / day', what: 'How much to bill each day to reach target.', pic: 'need', calc: 'To bill ÷ days left in the month', eg: '₹3 L ÷ 10 days = ₹30K', note: 'Days left includes today.' },
      { k: 'Month-end', what: 'Where the month ends if billing goes on at the same speed.', pic: 'monthEnd', calc: 'Inc. Primary + (average per day × days after today)', eg: '₹9 L + (₹40K × 9) = ₹12.6 L', note: 'Average per day = billing so far ÷ days gone, today not counted. The % under it = Month-end ÷ Target. Shows from day 4.' },
    ],
  },
  {
    id: 'signs', label: 'Signs', words: [
      { k: 'Dots', what: 'Ahead or behind for today.', pic: 'dots', calc: 'Ahead: % at or above pace · Behind: at least half of pace · Far behind: less than half', eg: 'Pace 50%: 55% is Ahead · 30% is Behind · 20% is Far behind', note: 'Pace = where you should be today (see Bar mark). A past month shows Met or Short.' },
      { k: 'Bar mark', what: 'Where you should be today. It lights once you pass it.', pic: 'mark', calc: 'Pace = today\'s date ÷ days in the month × 100', eg: 'Day 15 of 30 = 50%', note: 'The page shows it as “pace 50%”.' },
      { k: '▲ ▼ %', what: 'Up or down against last month, same dates.', pic: 'growth', calc: '(This month − Last month) ÷ Last month × 100', eg: '(₹9 L − ₹8 L) ÷ ₹8 L × 100 = ▲ 12.5%', note: 'Inc. Primary of the same dates, e.g. 1–15 Dec against 1–15 Nov.' },
      { k: 'Today', what: 'Billed today. Tap it for the bills.', pic: 'today', from: 'Today\'s bills and credit notes', calc: 'Inc. Primary of today only' },
    ],
  },
  {
    id: 'lists', label: 'Lists', words: [
      { k: 'Not billed', what: 'A customer who buys from us, with no bill yet this month.', pic: 'notBilled', calc: 'Billed in any of the last 3 months, ₹0 this month' },
      { k: 'Big gap', what: 'The few with the most still to bill.', pic: 'gap', calc: 'Largest To bill first, until they make half of all To bill', eg: 'All To bill ₹10 L, half is ₹5 L · A ₹3 L + B ₹2.5 L = ₹5.5 L · So A and B are Big gap', note: '5 at most.' },
    ],
  },
];

/* ---- Secondary's words (16 Dec 2026) ---- */
const PURPLE = '#7c3aed';
/* Secondary's months: green sales inside the grey target, blue primary
   beside, the purple closing-stock line. */
function SecColumns() {
  const cols = [[34, 26, 22], [40, 34, 30], [36, 22, 26]];
  return (
    <g>
      <line x1="4" x2="78" y1="46" y2="46" stroke="#eaedf1" />
      {cols.map(([t, sv, pv], i) => {
        const x = 8 + i * 24;
        return (
          <g key={x}>
            <rect x={x} y={46 - t} width="11" height={t} rx="2" fill={GREY} />
            <rect x={x + 2} y={46 - sv} width="7" height={sv} rx="1.5" fill={G} />
            <rect x={x + 13} y={46 - pv} width="4" height={pv} rx="1" fill={BLUE} />
          </g>
        );
      })}
      <path d="M13.5 9 C 22 7, 30 5, 37.5 6 S 54 10, 61.5 8" stroke={PURPLE} strokeWidth="1.6" fill="none" />
      {[[13.5, 9], [37.5, 6], [61.5, 8]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="#fff" stroke={PURPLE} strokeWidth="1.3" />)}
    </g>
  );
}
const SEC_PICS = {
  sales: <><SecColumns /><Pointer x1="84" y1="31" x2="66" y2="31" /><Note x="87" y="34" c={G}>Sales</Note></>,
  qty: <Box k="Qty" v="9,286" />,
  closing: <><SecColumns /><Pointer x1="84" y1="10" x2="66" y2="8" /><Note x="87" y="13" c={PURPLE}>Closing</Note></>,
  primary: <><SecColumns /><Pointer x1="84" y1="40" x2="75" y2="36" /><Note x="87" y="43">Primary</Note></>,
  target: <><SecColumns /><Pointer x1="84" y1="20" x2="68" y2="16" /><Note x="87" y="23" c="#667085">Target</Note></>,
  pct: PICS.pct,
  togo: (
    <MiniCard>
      <path d="M73 32 v3 h38 v-3" stroke={BLUE} strokeWidth="1.3" fill="none" />
      <Note x="92" y="44" anchor="middle">To go</Note>
    </MiniCard>
  ),
  dots: (
    <g>
      {[['#067647', 'Met'], ['#b42318', 'Short']].map(([c, t], i) => (
        <g key={t}><circle cx="12" cy={16 + i * 18} r="4" fill={c} /><text x="22" y={19 + i * 18} fontSize="9" fontWeight="700" fill={c}>{t}</text></g>
      ))}
    </g>
  ),
  chart: (
    <>
      <SecColumns />
      <Note x="84" y="11" c={PURPLE}>Closing</Note>
      <Note x="84" y="24" c="#667085">Target</Note>
      <Note x="84" y="34" c={G}>Sales</Note>
      <Note x="84" y="44">Primary</Note>
    </>
  ),
  growth: PICS.growth,
  mine: (
    <g>
      {[['Mine', '#067647', '#ecfdf3', '#abefc6', 10], ['HQ', '#175cd3', '#eff8ff', '#b2ddff', 62]].map(([t, c, bg, b, x]) => (
        <g key={t}>
          <rect x={x} y="18" width="40" height="16" rx="8" fill={bg} stroke={b} />
          <text x={x + 20} y="29" fontSize="8.5" fontWeight="700" fill={c} textAnchor="middle">{t}</text>
        </g>
      ))}
    </g>
  ),
};
/* Secondary sales and closing are priced in the ERP: each entry line is
   qty × the item's PTS for that month (Secondary Data Entry totals script). */
const SEC_TABS = [
  {
    id: 'figs', label: 'Figures', words: [
      { k: 'Sales', what: 'What the stockist sold on to chemists this month.', pic: 'sales', from: 'The month\'s secondary entries', calc: 'Sold qty × PTS, all items', eg: '200 × ₹50 + 100 × ₹80 = ₹18K', note: 'PTS = price to stockist for that month.' },
      { k: 'Qty', what: 'Units the stockist sold on.', pic: 'qty', from: 'The month\'s secondary entries', calc: 'Sold qty, all items', eg: '200 + 100 = 300' },
      { k: 'Closing', what: 'Stock still with the stockist at month-end.', pic: 'closing', from: 'The month\'s secondary entries', calc: 'Closing qty × PTS, all items', eg: '150 × ₹50 = ₹7,500', note: 'PTS = price to stockist for that month.' },
      { k: 'Primary', what: 'What we billed these stockists this month.', pic: 'primary', from: 'Sales invoices and credit notes', calc: 'Sales − Expiry − Sales return', eg: '₹10 L − ₹40K − ₹60K = ₹9 L', note: 'Same as Inc. Primary on the Primary page. Expiry = expired stock taken back. Sales return = stock sent back.' },
    ],
  },
  {
    id: 'target', label: 'Target', words: [
      { k: '%', what: 'How much of the month\'s target the stockists sold.', pic: 'pct', from: 'Target: the month\'s target set for the HQ', calc: 'Sales ÷ Target × 100', eg: '₹9 L ÷ ₹12 L × 100 = 75%' },
      { k: 'To go', what: 'How much more to sell to reach target.', pic: 'togo', calc: 'Target − Sales', eg: '₹12 L − ₹9 L = ₹3 L' },
      { k: 'Dots', what: 'Target met or not for the month.', pic: 'dots', calc: 'Met: Sales at or above Target · Short: below Target' },
    ],
  },
  {
    id: 'signs', label: 'Signs', words: [
      { k: 'Chart', what: 'The last six months, up to the month picked.', pic: 'chart', note: 'Green = Sales · grey = Target · blue = Primary · purple line = Closing' },
      { k: 'Target', what: 'The month\'s target: the grey bar behind Sales.', pic: 'target', from: 'The month\'s target set for the HQ', note: 'The same target as the Primary page.' },
      { k: '▲ ▼ %', what: 'Up or down against last month.', pic: 'growth', calc: '(This month − Last month) ÷ Last month × 100', eg: '(₹9 L − ₹8 L) ÷ ₹8 L × 100 = ▲ 12.5%', note: 'Secondary Sales, whole months.' },
      { k: 'Mine / HQ', what: 'For a BE, which stockist it is.', pic: 'mine', note: 'Mine = your own stockist · HQ = another stockist in your HQ.' },
    ],
  },
];

/* A rule of several parts ("Ahead: … · Behind: …") reads one part a line. */
const lines = (t) => t.split(' · ').map((x, i) => <span key={i} className={sty.wordLine}>{x}</span>);

/* `tabs` / `pics`: another page's words (Secondary). */
export function Glossary({ tabs = HELP_TABS, pics = PICS }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(tabs[0].id);
  const cur = tabs.find((t) => t.id === tab) || tabs[0];
  return (
    <>
      <button type="button" className={sty.helpBtn} aria-label="What the words mean" aria-haspopup="dialog" onClick={() => setOpen(true)}>?</button>
      <Peek open={open} onClose={() => setOpen(false)} kicker="Help" title="What the words mean" tint="#2563eb">
        <div className={sty.helpTabs} role="tablist" aria-label="Help">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className={sty.words} role="tabpanel" aria-label={cur.label}>
          {cur.words.map(({ k, what, pic, from, calc, eg, note }) => (
            <section key={k} className={sty.word}>
              <h3>{k}</h3>
              <svg className={sty.wordPic} viewBox="0 0 120 52" role="img" aria-label={`Where ${k} shows`}>{pics[pic]}</svg>
              <p>{what}</p>
              {(from || calc || eg) && (
                <dl className={sty.wordCalc}>
                  {from && <><dt>From</dt><dd>{from}</dd></>}
                  {calc && <><dt>Formula</dt><dd className={sty.wordF}>{lines(/[:=]/.test(calc) ? calc : `${k} = ${calc}`)}</dd></>}
                  {eg && <><dt>e.g.</dt><dd>{lines(eg)}</dd></>}
                </dl>
              )}
              {note && <p className={sty.wordNote}>{note}</p>}
            </section>
          ))}
        </div>
      </Peek>
    </>
  );
}

export const SecGlossary = () => <Glossary tabs={SEC_TABS} pics={SEC_PICS} />;

/* ---- the picked chip's note (the user, 15 Dec 2026) -----------------------
   Between the chips and the search: what the picked chip adds up to, e.g.
   "5 teams = 37.6% of ₹6.08 Cr to bill". Nothing for All. */

const NOUN = { teams: ['team', 'teams'], hqs: ['HQ', 'HQs'], customers: ['customer', 'customers'], bills: ['bill', 'bills'], sms: ['SM', 'SMs'], rbms: ['RBM', 'RBMs'], abms: ['ABM', 'ABMs'], bes: ['BE', 'BEs'] };
const UNIT = new Set(['teams', 'hqs', 'sms', 'rbms', 'abms', 'bes']);
export function ChipNote() {
  const dr = useDrillContext();
  const data = dr.ctx?.data;
  if (dr.status !== 'ready' || !data || !dr.chip || dr.chip === 'all') return null;
  const levelId = dr.level?.id;
  const list = dr.list || [];
  const n = list.length;
  const [one, many] = NOUN[levelId] || ['row', 'rows'];
  const what = `${n} ${n === 1 ? one : many}`;
  const sum = (fn) => list.reduce((a, k) => a + (fn(k) || 0), 0);
  const inc = sum((k) => k.f.inc);
  let title, sub = null;
  if (UNIT.has(levelId)) {
    const left = sum((k) => Math.max(0, (k.f.target || 0) - k.f.inc));
    const all = (data.kids || []).reduce((a, k) => a + Math.max(0, (k.f.target || 0) - k.f.inc), 0);
    title = left > 0 && all > 0
      ? <><b>{what} = {pctText(left / all)}</b> of {short(all)} to bill</>
      : <><b>{what}</b> · Inc. {short(inc)}</>;
    if (left > 0) sub = `${short(left)} left · Inc. ${short(inc)}`;
  } else if (levelId === 'customers' && dr.chip === 'not') {
    title = <><b>{what} not billed</b></>;
    const avg = sum((k) => k.avg);
    if (avg > 0) sub = `Usually ~${short(avg)} a month between them`;
  } else if (levelId === 'customers' && dr.chip === 'ret') {
    title = <><b>{what} with returns</b> · {short(sum((k) => k.f.ret))}</>;
  } else {
    title = <><b>{what}</b> · {short(inc)}</>;
  }
  return (
    <div className={sty.chipNote} role="status">
      <em>{title}</em>
      {sub && <span>{sub}</span>}
    </div>
  );
}

/* ---- today's card (the user, 15 Dec 2026) ----------------------------------
   Under the summary on every page: today's billing for this page's scope,
   only while the month picked is the running one (no card for a past month).
   The same card everywhere: the day's total, then a small card per team /
   HQ / customer / bill that billed today, scrolling sideways. The head opens
   a peek with the day's bills; a small card opens it on that one. The card
   reads the page's own day-wise split; the peek reads the day. */

const DAY_NOUN = NOUN;
const hit = (x) => !!(x && (x.inc || x.gross || x.ret));
const cap = (w) => w[0].toUpperCase() + w.slice(1);

export function DailyCard() {
  const dr = useDrillContext();
  const data = dr.ctx?.data;
  const live = !!dr.ctx?.env?.pace?.live;
  const levelId = dr.level?.id;
  const date = todayISO();
  const [open, setOpen] = useState(null); // null shut, '' all, a name: that one opened
  const pageKey = dr.path.join('|');
  const [seen, setSeen] = useState(pageKey);
  if (seen !== pageKey) { setSeen(pageKey); setOpen(null); }
  const day = useMemo(() => {
    if (!live || !data || isMonthly(data.days)) return null;
    const t = (data.days || []).find((x) => x.date === date) || { inc: 0, gross: 0, ret: 0, offers: 0 };
    const kids = (data.kids || []).map((k) => ({ name: k.name, label: k.label, v: (k.days || []).find((y) => y.date === date) }))
      .filter((k) => hit(k.v)).sort((x, y) => y.v.inc - x.v.inc);
    return { ...t, kids, n: kids.length };
  }, [live, date, data]);
  // By employee: the peek groups by the page's people, then customers.
  const people = useMemo(() => (PERSON_LV.has(levelId) && (data?.kids || []).every((k) => k.pairs)
    ? data.kids.map((k) => ({ name: k.name, label: k.label, pairs: k.pairs })) : null), [levelId, data]);
  if (dr.status !== 'ready' || !day) return null;
  const [one, many] = DAY_NOUN[levelId] || ['row', 'rows'];
  const label = (k) => k.label || (levelId === 'teams' ? shortTeam(k.name) : levelId === 'hqs' ? hqLabel(k.name) : k.name);
  const d = new Date(`${date}T00:00:00`);
  const when = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const any = hit(day);
  return (
    <article className={sty.dayCard}>
      <button type="button" className={sty.dayHead} aria-haspopup={any ? 'dialog' : undefined} disabled={!any} onClick={() => setOpen('')}>
        <span className={sty.dayTop}>
          <span className={sty.dayWhen}><b>Today</b><small>{when}{any ? ` · ${day.n} ${day.n === 1 ? one : many}` : ''}</small></span>
          {any && <span className={sty.dayArrow} aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg></span>}
        </span>
        {/* Inc., sales, returns, offers -- the cards' own line (the user, 16 Dec 2026) */}
        {any && <MiniFigs f={{ inc: day.inc, gross: day.gross, ret: day.ret, offers: day.offers || 0, target: 0 }} inc />}
      </button>
      {day.n > 0 ? (
        <div className={sty.dayStrip} role="list">
          {day.kids.map((k) => (
            <button key={k.name} type="button" role="listitem" className={sty.dayChip} onClick={() => setOpen(k.name)} title={k.name}>
              <span className={sty.dayChipName}>{label(k)}</span>
              <b style={{ color: neg(k.v.inc) }}>{short(k.v.inc)}</b>
              <small>{k.v.ret ? <>Ret. <span style={{ color: RED }}>{short(k.v.ret)}</span></> : `Sales ${short(k.v.gross)}`}</small>
            </button>
          ))}
        </div>
      ) : <p className={sty.dayNone}>Nothing billed yet today</p>}
      {any && (
        <Peek
          open={open != null}
          onClose={() => setOpen(null)}
          kicker={`Today · ${when}`}
          title={dr.crumbs[dr.crumbs.length - 1]?.label || ''}
          tint={day.inc < 0 ? RED : GREEN}
          pills={<><b className={sty.peekAmt} style={{ color: neg(day.inc) }}>{short(day.inc)}</b><span className={sty.peekOf}>{day.n} {day.n === 1 ? one : many} billed</span></>}
        >
          <DayBills date={date} path={dr.path} day={day} focus={open || ''} people={people} many={cap(many)} />
        </Peek>
      )}
    </article>
  );
}

/* One team, HQ or customer in today's peek: closed it shows its totals; open,
   the level below it (a team's HQs) or its bills with date and value. */
const DAY_LABEL = { DEPARTMENT: shortTeam, HQ: hqLabel, CUSTOMER: (x) => x };
const PERSON_LV = new Set(['sms', 'rbms', 'abms', 'bes']);
function DayNode({ node, date, focus }) {
  const [open, setOpen] = useState(!!focus && node.name === focus);
  const ref = useRef(null);
  useEffect(() => {
    if (focus && node.name === focus) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focus, node.name]);
  const n = node.count;
  return (
    <div ref={ref} className={sty.dayNode}>
      <Fold
        title={node.label || (DAY_LABEL[node.dim] || ((x) => x))(node.name)}
        badge={<small className={sty.count}>{n} {n === 1 ? 'bill' : 'bills'}</small>}
        value={short(node.f.inc)}
        valueColor={neg(node.f.inc)}
        below={<MiniFigs f={{ ...node.f, target: 0 }} inc />}
        open={open}
        onToggle={() => setOpen((x) => !x)}
        body={node.kids.length ? (
          <FoldList>{node.kids.map((k) => <DayNode key={k.name} node={k} date={date} />)}</FoldList>
        ) : (
          <div className={sty.bills}>{node.bills.map((b) => <BillRow key={b.id} bill={b} date={date} sub={node.dim === 'CUSTOMER' ? '' : b.customer} flat />)}</div>
        )}
      />
    </div>
  );
}

/* Today's bills, read when the peek opens: closed rows with their totals --
   all teams Team > HQ > bills (an HQ can sit under two teams), a team HQ >
   bills, an HQ Customer > bills -- a customer's own bills as they are.
   `focus`: the strip's card that was tapped, opened and scrolled to. */
function DayBills({ date, path, day, focus, people, many }) {
  const toScope = useToScope();
  const load = useCallback(() => fetchDay({ date, scope: toScope(path), people }), [date, path, toScope, people]);
  const st = useAsync(load);
  const root = st.data;
  const top = root?.kids?.[0]?.dim;
  return (
    <>
      <Stats items={[
        { k: 'Inc.', v: short(day.inc), c: neg(day.inc) },
        { k: 'Sales', v: short(day.gross) },
        { k: 'Returns', v: short(day.ret), c: neg(day.ret) },
        { k: 'Offers', v: short(day.offers || 0) },
        root && { k: 'Bills', v: String(root.count) },
      ]} />
      {st.status === 'loading' && <Skeleton lines={4} />}
      {st.status === 'error' && <Retry onClick={st.retry} />}
      {root && !root.count && <Muted>No bills</Muted>}
      {root && root.kids.length > 0 && (
        <PeekSection title={top === 'PERSON' ? many : top === 'DEPARTMENT' ? 'Teams' : top === 'HQ' ? 'HQs' : 'Customers'} count={root.kids.length}>
          <FoldList>{root.kids.map((k) => <DayNode key={k.name} node={k} date={date} focus={focus} />)}</FoldList>
        </PeekSection>
      )}
      {root && !root.kids.length && root.bills.length > 0 && (
        <PeekSection title="Bills" count={root.bills.length}>
          <div className={sty.bills}>{root.bills.map((b) => <BillRow key={b.id} bill={b} date={date} flat />)}</div>
        </PeekSection>
      )}
    </>
  );
}
