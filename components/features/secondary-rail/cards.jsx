/* Secondary's cards and summary (16 Dec 2026), on the drill layout and in
   Primary's look: a card opens one level in place; a row in it opens a peek
   with a button to that row's page.

   The figures: Sales (secondary sales value, against the team's / HQ's
   target), Qty, Closing stock (value, qty) and the same scope's inc. primary. */

import { createContext, memo, useCallback, useContext, useMemo, useState } from 'react';
import { Card, Dot, Fold, FoldList, Muted, Peek, Progress, Retry, Skeleton, Stats, Status, SummaryPanel, useAsync, useSubPage } from '../drill';
import { PersonMeta } from '../primary-rail/cards';
import { peopleScope } from '../primary-rail/people';
import { SalesBars } from '../primary-rail/charts';
import { fetchCustomersFor, fetchTrend, scopeOf } from './data';
import { StockistTag } from '../own-stockists';
import { full, growthOf, growthText, pctText, short, shortTeam, statusOf } from '../primary-rail/format';
import sty from '../primary-rail/PrimaryRail.module.css';

export const RED = '#dc2626';
export const ratio = (f) => (f.target ? f.inc / f.target : null);
export const hqLabel = (s) => String(s || '').replace(/^HQ[-\s]+/i, '');
/* Secondary comes in once a month: no pace, the month is judged whole. */
export const NO_PACE = { live: false };
export const statusSec = (f) => statusOf(f, NO_PACE);

/* The page's path → the report scope (the people view has its own). */
export const ScopeCtx = createContext(scopeOf);

/* Six months to the period's last: sales inside the target (grey), primary
   beside it, closing stock as the line (the user, 16 Dec 2026). */
const TREND = [
  { k: 'inc', l: 'Sales', c: '#16a34a' },
  { k: 'gross', l: 'Target', c: '#cbd2dc' },
  { k: 'offers', l: 'Primary', c: '#2563eb' },
];
const STOCK = { l: 'Closing', c: '#7c3aed' };
function Trend({ path, to }) {
  const toScope = useContext(ScopeCtx);
  const key = JSON.stringify(toScope(path));
  const load = useCallback(() => fetchTrend({ to, scope: JSON.parse(key) }), [to, key]);
  const st = useAsync(load);
  if (st.status === 'loading') return <Skeleton lines={3} />;
  if (!st.data) return null;
  const pts = st.data.map((p) => ({ date: p.date, inc: p.inc, gross: p.target, offers: p.prim, ret: p.cval }));
  return <SalesBars points={pts} series={TREND} line={STOCK} />;
}

/* A BE's own stockists vs the rest of their HQ (null for everyone else). */
export const MineCtx = createContext(null);
function Mine({ name }) {
  const isMine = useContext(MineCtx);
  return isMine ? <StockistTag mine={isMine(name)} /> : null;
}

const nos = (q) => Math.round(Number(q) || 0).toLocaleString('en-IN');
const monName = (ym) => new Date(`${String(ym).slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const isMonthly = (days) => (days || []).length > 1;

function Growth({ g, label }) {
  if (g == null) return null;
  return <span className={sty.growth} data-up={g >= 0 ? '1' : '0'} title={label ? `vs ${label}` : undefined}>{growthText(g)}{label ? <small> vs {label}</small> : null}</span>;
}
const SubGrowth = ({ g }) => (g == null ? null : <small className={sty.subG} data-up={g >= 0 ? '1' : '0'}>{growthText(g)}</small>);

/* One row's figures: sales, qty, closing; with a target, what is still to go. */
function SecFigs({ f, sales = true, prim = false }) {
  const cells = [
    sales && ['Sales', short(f.inc)],
    ['Qty', nos(f.qty)],
    ['Closing', short(f.cval)],
    prim && f.prim ? ['Primary', short(f.prim)] : null,
    f.target ? ['To go', f.inc >= f.target ? 'Met' : short(f.target - f.inc)] : null,
  ].filter(Boolean);
  return (
    <span className={sty.miniFigs}>
      {cells.map(([k, v]) => <span key={k} className={sty.miniFig}><small>{k}</small><b>{v}</b></span>)}
    </span>
  );
}

const valueOf = (f) => (f.target ? pctText(ratio(f)) : short(f.inc));

/* Month by month (more than one month picked). */
function MonthTable({ days }) {
  if (!isMonthly(days)) return null;
  return (
    <div className={sty.monWrap}>
      <table className={sty.monTable}>
        <thead><tr><th>Month</th><th>Sales</th><th>Target</th><th>Closing</th><th>Primary</th></tr></thead>
        <tbody>
          {days.map((p) => (
            <tr key={p.date}>
              <td>{monName(p.date)}</td>
              <td><b>{short(p.inc)}</b></td>
              <td>{p.target ? pctText(p.inc / p.target) : '—'}</td>
              <td>{short(p.cval)}</td>
              <td>{short(p.prim)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* The figures every peek opens with. */
function PeekFigures({ f, days, path, to }) {
  const r = ratio(f);
  return (
    <>
      {f.target > 0 && <Progress value={r} thin={false} />}
      {f.target > 0 && <span className={sty.peekLine}><span><b>{pctText(r)}</b> of {short(f.target)}</span></span>}
      <Stats items={[
        { k: 'Sales', v: short(f.inc) },
        { k: 'Sales qty', v: nos(f.qty) },
        { k: 'Closing', v: short(f.cval) },
        { k: 'Closing qty', v: nos(f.cqty) },
        f.prim ? { k: 'Primary', v: short(f.prim), c: f.prim < 0 ? RED : undefined } : null,
        f.target ? { k: 'To go', v: f.inc >= f.target ? 'Met' : short(f.target - f.inc) } : null,
      ]} />
      {path && <Trend path={path} to={to} />}
      <MonthTable days={days} />
    </>
  );
}
const PeekSection = ({ title, count, children }) => (
  <section className={sty.peekSec}>
    <h3 className={sty.peekH}>{title}{count != null && <span>{count}</span>}</h3>
    {children}
  </section>
);

/* ---- the scope's own summary ---- */

export const SecondarySummary = memo(function SecondarySummary({ page, title, path, to }) {
  const f = page.total;
  const r = ratio(f);
  const has = f.target > 0;
  const g = growthOf(f.inc, page.cmp?.total);
  return (
    <SummaryPanel
      label={`${title} summary`}
      title={title}
      kicker="Secondary"
      amount={short(f.inc)}
      of={has ? `of ${short(f.target)}` : null}
      status={has ? statusSec(f) : null}
      progress={has ? <Progress value={r} /> : null}
      line={has ? <span><b>{pctText(r)}</b> of target</span> : <span>Secondary sales</span>}
      aside={<Growth g={g} label={page.cmp?.label} />}
      stats={[
        has && { k: 'To go', v: f.inc >= f.target ? 'Met' : short(f.target - f.inc) },
        { k: 'Closing', v: short(f.cval) },
        f.prim ? { k: 'Primary', v: short(f.prim), c: f.prim < 0 ? RED : undefined } : { k: 'Sales qty', v: nos(f.qty) },
      ]}
      chart={<Trend path={path} to={to} />}
      more={(
        <>
          <Muted>{full(f.inc)}{page.cmp ? ` · ${page.cmp.label}: ${full(page.cmp.total)}` : ''}</Muted>
          <Stats wide items={[
            { k: 'Sales qty', v: nos(f.qty) },
            { k: 'Closing qty', v: nos(f.cqty) },
            { k: 'Closing value', v: full(f.cval) },
          ]} />
          <MonthTable days={page.days} />
        </>
      )}
    />
  );
});

/* ---- cards ---- */

/* A team (opens to its HQs) or an HQ (opens to its customers). */
export function UnitCard({ kid, ctx }) {
  const levelId = ctx.level.id;
  const f = kid.f, r = ratio(f), s = statusSec(f);
  const g = growthOf(f.inc, ctx.data?.cmp?.by?.[kid.name]);
  const hqPath = useMemo(() => (levelId === 'hqs' ? [ctx.path[0], kid.name] : null), [levelId, ctx.path, kid.name]);
  const hqPage = useSubPage(ctx, ctx.open ? hqPath : null);
  return (
    <Card
      open={ctx.open}
      onToggle={ctx.toggle}
      title={levelId === 'teams' ? shortTeam(kid.name) : hqLabel(kid.name)}
      extra={levelId === 'teams' && kid.subs.length > 0 ? <small className={sty.count}>{kid.subs.length} HQ</small> : null}
      tags={<><Growth g={g} /><Dot s={s} /></>}
      value={valueOf(f)}
      below={<>{f.target > 0 && <Progress value={r} thin />}<SecFigs f={f} prim /></>}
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

function HqRow({ h, g, team, ctx }) {
  const [open, setOpen] = useState(false);
  const hr = ratio(h.f), s = statusSec(h.f);
  return (
    <>
      <Fold
        title={hqLabel(h.name)}
        badge={<SubGrowth g={g} />}
        value={valueOf(h.f)}
        below={<>{h.f.target > 0 && <Progress value={hr} thin />}<SecFigs f={h.f} /></>}
        chevron="more"
        onToggle={() => setOpen(true)}
      />
      <Peek
        open={open}
        onClose={() => setOpen(false)}
        kicker="HQ"
        title={hqLabel(h.name)}
        tint={s?.c}
        pills={<><b className={sty.peekAmt}>{valueOf(h.f)}</b>{h.f.target > 0 && <span className={sty.peekOf}>{short(h.f.inc)} of {short(h.f.target)}</span>}<Status s={s} /><Growth g={g} label={ctx.data?.cmp?.label} /></>}
        action={{ label: 'Open HQ page', onClick: () => ctx.go([team, h.name]) }}
      >
        <HqPeekBody f={h.f} team={team} hq={h.name} ctx={ctx} />
      </Peek>
    </>
  );
}

function HqPeekBody({ f, team, hq, ctx }) {
  const hqPath = useMemo(() => [team, hq], [team, hq]);
  const entry = useSubPage(ctx, hqPath);
  return (
    <>
      <PeekFigures f={f} days={entry?.data?.days} path={hqPath} to={ctx.env.to} />
      <PeekSection title="Customers" count={entry?.data?.kids?.length}>
        <CustomerRows entry={entry} onRetry={() => ctx.need(hqPath, true)} />
      </PeekSection>
    </>
  );
}

/* An HQ's customers by sales. With `at` (the HQ's path) a row opens the
   customer's peek; inside a peek, figures only. */
function CustomerRows({ entry, onRetry, ctx, at }) {
  if (!entry || (entry.status === 'loading' && !entry.data)) return <Skeleton lines={3} />;
  if (entry.status === 'error' && !entry.data) return <Retry onClick={onRetry} />;
  const kids = (entry.data?.kids || []).slice().sort((a, b) => b.f.inc - a.f.inc);
  if (!kids.length) return <Muted>No customers</Muted>;
  return (
    <FoldList>
      {kids.map((c) => (
        <CustRow key={c.name} c={c} g={growthOf(c.f.inc, entry.data?.cmp?.by?.[c.name])} ctx={at ? ctx : null} path={at ? [...at, c.name] : null} cmpLabel={entry.data?.cmp?.label} />
      ))}
    </FoldList>
  );
}

function CustRow({ c, g, ctx, path, cmpLabel }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Fold title={<>{c.name} <Mine name={c.name} /></>} badge={<SubGrowth g={g} />} value={short(c.f.inc)}
        below={<SecFigs f={c.f} sales={false} />}
        chevron={ctx ? 'more' : undefined} onToggle={ctx ? () => setOpen(true) : undefined} />
      {ctx && (
        <Peek
          open={open}
          onClose={() => setOpen(false)}
          kicker="Customer"
          title={c.name}
          tint="#2563eb"
          pills={<><b className={sty.peekAmt}>{short(c.f.inc)}</b><span className={sty.peekOf}>Closing {short(c.f.cval)}</span><Growth g={g} label={cmpLabel} /></>}
          action={{ label: 'Open customer page', onClick: () => ctx.go(path) }}
        >
          <PeekFigures f={c.f} days={c.days} path={path} to={ctx.env.to} />
          <PeekSection title="Items" count={c.items.length}>
            <ItemList items={c.items} />
          </PeekSection>
        </Peek>
      )}
    </>
  );
}

function ItemList({ items }) {
  if (!items.length) return <Muted>No items</Muted>;
  return (
    <ol className={sty.lines}>
      {items.map((it) => (
        <li key={it.name} className={sty.line}>
          <span className={sty.lineTop}>
            <span className={sty.lineName} title={it.name}>{it.name}</span>
            <b>{short(it.f.inc)}</b>
          </span>
          <span className={sty.lineSub}>
            <span>Sold {nos(it.f.qty)}</span>
            <span>Closing {nos(it.f.cqty)} · {short(it.f.cval)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/* A customer on its HQ's page: opens to its items. */
export function CustomerCard({ kid, ctx }) {
  const f = kid.f;
  const g = growthOf(f.inc, ctx.data?.cmp?.by?.[kid.name]);
  return (
    <Card
      open={ctx.open}
      onToggle={ctx.toggle}
      title={<>{kid.name} <Mine name={kid.name} /></>}
      tags={<Growth g={g} />}
      value={short(f.inc)}
      below={<SecFigs f={f} sales={false} />}
      body={<ItemList items={kid.items} />}
    />
  );
}

/* An item on a customer's page. */
export function ItemCard({ kid, ctx }) {
  const g = growthOf(kid.f.inc, ctx.data?.cmp?.by?.[kid.name]);
  return (
    <Card
      title={kid.name}
      chevron={false}
      tags={<Growth g={g} />}
      value={short(kid.f.inc)}
      below={<span className={sty.miniFigs}>
        <span className={sty.miniFig}><small>Sold</small><b>{nos(kid.f.qty)}</b></span>
        <span className={sty.miniFig}><small>Closing qty</small><b>{nos(kid.f.cqty)}</b></span>
        <span className={sty.miniFig}><small>Closing</small><b>{short(kid.f.cval)}</b></span>
      </span>}
    />
  );
}

/* ---- By employee (16 Dec 2026, as Primary's) ----
   A person's card opens to the people right under them, a BE's to their
   customers; a row opens that person's peek with their customers. */

export function PersonCard({ kid, ctx }) {
  const f = kid.f, r = ratio(f), s = statusSec(f);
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
      value={valueOf(f)}
      below={<><PersonMeta k={kid} />{f.target > 0 && <Progress value={r} thin />}<SecFigs f={f} prim /></>}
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
  const [open, setOpen] = useState(false);
  const pr = ratio(p.f), s = statusSec(p.f);
  return (
    <>
      <Fold
        title={p.label}
        badge={<SubGrowth g={g} />}
        value={valueOf(p.f)}
        below={<><PersonMeta k={p} />{p.f.target > 0 && <Progress value={pr} thin />}<SecFigs f={p.f} /></>}
        chevron="more"
        onToggle={() => setOpen(true)}
      />
      <Peek
        open={open}
        onClose={() => setOpen(false)}
        kicker={p.grade || 'Team'}
        title={p.label}
        tint={s?.c}
        pills={<><b className={sty.peekAmt}>{valueOf(p.f)}</b>{p.f.target > 0 && <span className={sty.peekOf}>{short(p.f.inc)} of {short(p.f.target)}</span>}<Status s={s} /><Growth g={g} label={ctx.data?.cmp?.label} /></>}
        action={{ label: 'Open page', onClick: () => ctx.go(to) }}
      >
        <PersonMeta k={p} />
        <PeekFigures f={p.f} days={p.days} path={to} to={ctx.env.to} />
        {p.level === 3 ? <BeCustomers to={to} ctx={ctx} /> : <TeamCustomers to={to} ctx={ctx} />}
      </Peek>
    </>
  );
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
  const { env } = ctx;
  const load = useCallback(() => fetchCustomersFor({ from: env.from, to: env.to, scope: peopleScope(env, to) }), [env, to]);
  const st = useAsync(load);
  const rows = st.data || [];
  const shown = all ? rows : rows.slice(0, 10);
  return (
    <PeekSection title="Customers" count={st.data ? rows.length : undefined}>
      {st.status === 'loading' && <Skeleton lines={3} />}
      {st.status === 'error' && <Retry onClick={st.retry} />}
      {st.status === 'ready' && !rows.length && <Muted>No secondary</Muted>}
      {shown.length > 0 && (
        <FoldList>
          {shown.map((c) => <Fold key={c.name} title={<>{c.name} <Mine name={c.name} /></>} value={short(c.f.inc)} below={<SecFigs f={c.f} sales={false} />} />)}
        </FoldList>
      )}
      {rows.length > 10 && (
        <button type="button" className={sty.more} onClick={() => setAll((x) => !x)}>{all ? 'Show less' : `All ${rows.length}`}</button>
      )}
    </PeekSection>
  );
}
