/* Primary's cards and summary (15 Dec 2026), built from the drill layout's
   parts. Every card and row opens in place, one level at a time, right down
   to the items: Team > HQ > Customer > Bill > Items. The side bar is how you
   move to a level's own page. */

import { memo, useCallback, useMemo, useState } from 'react';
import { Callout, Card, Chevron, Dot, Fold, FoldList, Muted, Notice, Progress, Retry, Skeleton, Stats, SummaryPanel, useAsync, useSubPage } from '../drill';
import { MixBars, PaceChart, fullDay } from './charts';
import { fetchBillItems, fetchProducts, scopeOf } from './data';
import { forecastOf, full, growthOf, growthText, pctText, short, shortTeam, statusOf, todayISO } from './format';
import sty from './PrimaryRail.module.css';

export const RED = '#dc2626';
export const GREEN = '#16a34a';
export const ratio = (f) => (f.target ? f.inc / f.target : null);
export const hqLabel = (s) => String(s || '').replace(/^HQ[-\s]+/i, '');
const mark = (pace) => (pace?.live ? pace.frac : null);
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
function MiniFigs({ f, bills, inc = false, last = '' }) {
  const cells = [
    inc && ['Inc.', f.inc],
    ['Sales', f.gross],
    ['Returns', f.ret],
    ['Offers', f.offers],
    bills != null ? ['Bills', null, String(bills)] : (f.target ? ['To bill', Math.max(0, f.target - f.inc)] : (!inc && ['Inc.', f.inc])),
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

/* ---- top products (read when the summary's details open) ---- */

function Products({ range, path, limit = 5 }) {
  const [all, setAll] = useState(false);
  const load = useCallback(() => fetchProducts({ from: range[0], to: range[1], scope: scopeOf(path) }), [range, path]);
  const st = useAsync(load);
  if (st.status === 'loading') return <Skeleton />;
  if (st.status === 'error' || !st.data?.length) return null;
  const rowsAll = st.data;
  const max = Math.max(1, ...rowsAll.map((r) => Math.max(r.f.gross, Math.abs(Math.min(0, r.f.ret)))));
  const rows = all ? rowsAll : rowsAll.slice(0, limit);
  return (
    <div className={sty.products}>
      <span className={sty.boxLabel}>Products · gross, returns</span>
      {rows.map((r) => (
        <div key={r.name} className={sty.prodRow}>
          <span className={sty.prodName}>{r.name}</span>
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
      fc && { k: 'Month-end', v: short(fc.end), sub: pctText(fc.end / f.target), c: fc.end >= f.target ? GREEN : undefined },
      today,
    ]
    : [
      { k: 'Gross', v: short(f.gross) },
      { k: 'Returns', v: short(f.ret), c: neg(f.ret) },
      fc && { k: 'Month-end', v: short(fc.end) },
      today,
    ];
  return (
    <SummaryPanel
      label={`${title} summary`}
      amount={short(f.inc)}
      amountColor={neg(f.inc)}
      of={hasTarget ? `of ${short(f.target)}` : null}
      status={hasTarget ? statusOf(f, pace) : null}
      progress={hasTarget ? <Progress value={r} mark={mark(pace)} markTitle="Where the period should be today" /> : null}
      line={hasTarget ? <span><b>{pctText(r)}</b>{pace.live ? ` · pace ${pctText(pace.frac)} · ${pace.left}d left` : ' achieved'}</span> : <span>Inc. Primary</span>}
      aside={<Growth g={g} label={page.cmp?.label} />}
      stats={stats}
      chart={page.days.some((d) => d.inc || d.gross || d.ret) ? (
        <PaceChart days={page.days} target={hasTarget ? f.target : 0} todayISO={pace.live ? todayISO() : null}
          prev={page.cmp?.days?.length ? page.cmp.days : null} prevLabel={page.cmp?.label} forecast={fc} />
      ) : null}
      more={(
        <>
          <Muted>{full(f.inc)}{page.cmp ? ` · ${page.cmp.label}: ${full(page.cmp.total)}` : ''}</Muted>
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

/* A card opens ONE level, and the rows inside it don't open (the user, 15 Dec
   2026): home Team > its HQs; a team's page HQ > its customers; an HQ's page
   Customer > its bills; a customer's page Bill > its items. The side bar is
   how you go one level down. */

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
      tags={<>{ctx.x?.gap?.names.has(kid.name) && <span className={sty.gapTag}>Gap</span>}<Growth g={g} /><Dot s={s} /></>}
      value={f.target ? pctText(r) : short(f.inc)}
      valueColor={r != null && r < 0 ? RED : undefined}
      below={<>{f.target > 0 && <Progress value={r} mark={mark(pace)} thin />}<MiniFigs f={f} inc /></>}
      body={levelId === 'teams' ? (
        kid.subs.length ? (
          <FoldList>
            {kid.subs.slice().sort((a, b) => (ratio(a.f) ?? -9) - (ratio(b.f) ?? -9)).map((h) => (
              <HqRow key={h.name} h={h} pace={pace} g={growthOf(h.f.inc, ctx.data?.cmp?.by?.[`${kid.name}|${h.name}`])} />
            ))}
          </FoldList>
        ) : <Muted>No HQs</Muted>
      ) : (
        <CustomerRows entry={hqPage} onRetry={() => ctx.need(hqPath, true)} />
      )}
    />
  );
}

/* An HQ inside a team card: figures only. */
function HqRow({ h, g, pace }) {
  const hr = ratio(h.f);
  return (
    <Fold
      title={h.name}
      badge={<SubGrowth g={g} />}
      value={h.f.target ? pctText(hr) : short(h.f.inc)}
      valueColor={hr != null && hr < 0 ? RED : undefined}
      below={<>{h.f.target > 0 && <Progress value={hr} mark={mark(pace)} thin />}<MiniFigs f={h.f} /></>}
    />
  );
}

/* An HQ's customers: billed ones by amount, then the not-billed. Figures only. */
function CustomerRows({ entry, onRetry }) {
  if (!entry || (entry.status === 'loading' && !entry.data)) return <Skeleton lines={3} />;
  if (entry.status === 'error' && !entry.data) return <Retry onClick={onRetry} />;
  const kids = (entry.data?.kids || []).slice().sort((a, b) => (a.notBilled - b.notBilled) || (a.notBilled ? (b.avg || 0) - (a.avg || 0) : b.f.inc - a.f.inc));
  if (!kids.length) return <Muted>No customers</Muted>;
  return (
    <FoldList>
      {kids.map((c) => <CustRow key={c.name} c={c} g={c.notBilled ? null : growthOf(c.f.inc, entry.data?.cmp?.by?.[c.name])} />)}
    </FoldList>
  );
}

function CustRow({ c, g }) {
  return c.notBilled ? (
    <Fold title={c.name} value="Not billed" valueColor={RED} tone="warn"
      below={<small className={sty.custMeta}>{notBilledLine(c)}{c.avg > 0 ? ` · ~${short(c.avg)}/mo` : ''}</small>} />
  ) : (
    <Fold title={c.name} badge={<SubGrowth g={g} />} value={short(c.f.inc)} valueColor={neg(c.f.inc)}
      below={<MiniFigs f={c.f} bills={c.bills.length} />} />
  );
}

/* A customer on its HQ's page: opens to its bills (plain rows); a not-billed
   one doesn't open. */
export function CustomerCard({ kid, ctx }) {
  const f = kid.f;
  const g = kid.notBilled ? null : growthOf(f.inc, ctx.data?.cmp?.by?.[kid.name]);
  const billedDays = kid.days.filter((d) => d.inc || d.gross || d.ret);
  const last = billedDays.length ? billedDays[billedDays.length - 1].date : '';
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
      ) : <MiniFigs f={f} bills={kid.bills.length} last={last ? fullDay(last) : ''} />}
      body={kid.notBilled ? null : <div className={sty.bills}>{kid.bills.map((b) => <BillRow key={b.id} bill={b} flat />)}</div>}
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

/* One bill (or credit note): opens to its items. `path` = [team, hq, customer].
   `flat` = a plain row inside a customer card (no arrow, doesn't open). */
export function BillRow({ bill, date, range, path, flat = false }) {
  const [open, setOpen] = useState(false);
  const cn = bill.f.inc < 0 || /^CN-/i.test(bill.id);
  const load = useCallback(() => fetchBillItems({ from: range[0], to: range[1], scope: scopeOf(path), bill: bill.id }), [range, path, bill.id]);
  const d = date ? new Date(`${date}T00:00:00`) : null;
  const Tag = flat ? 'div' : 'button';
  return (
    <div className={sty.bill} data-open={open && !flat ? '1' : '0'}>
      <Tag type={flat ? undefined : 'button'} className={sty.billHead} aria-expanded={flat ? undefined : open} onClick={flat ? undefined : () => setOpen((x) => !x)}>
        {d ? (
          <span className={sty.dateTile} data-cn={cn ? '1' : '0'}>
            <b>{d.getDate()}</b><small>{d.toLocaleDateString('en-IN', { month: 'short' })}</small>
          </span>
        ) : <span className={sty.billDot} data-cn={cn ? '1' : '0'} aria-hidden="true" />}
        <span className={sty.billId}>{bill.id}<small>{cn ? 'Credit note' : 'Invoice'}</small></span>
        <b className={sty.billAmt} style={bill.f.inc < 0 ? { color: RED } : undefined}>{short(bill.f.inc)}</b>
        {!flat && <Chevron open={open} />}
      </Tag>
      {open && !flat && <div className={sty.billBody}><BillItems load={load} cn={cn} /></div>}
    </div>
  );
}
