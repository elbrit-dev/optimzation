/* Primary — side-bar layout (14 Dec 2026), from the "Primary module — mobile
   drill-down" canvas, boards A–D, built in the app's own look.

   The side bar always holds the level below the path: all teams → a team's
   HQs → an HQ's customers; a customer picked there opens its bills, with its
   sibling customers still in the side bar. A tap in the side bar (or on the
   path) moves the page; a tap on a card only opens the card in place
   (the user, 14 Dec 2026).

   Each person starts where their own data starts: the report is scoped to
   them, so a BE (one HQ) opens on their customers, an ABM / RBM (one team) on
   its HQs, everyone above on all teams (see startScope).

   Sizes come from the space actually there, not the device: the side bar is a
   share of the width with a floor and a ceiling, and the cards switch to their
   tight layout by container query, so a 320 px phone and a 430 px phone both
   fit without a sideways scroll. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import FyMonthPicker from '../../../share/src/components/FyMonthPicker';
import { cacheGet, cachePut, fetchBillItems, fetchLevel, fetchProducts, known, levelOf, startScope } from './data';
import { DayBars, MixBars, PaceChart, fullDay } from './charts';
import { forecastOf, full, gapSet, growthOf, growthText, initials, iso, paceOf, pctText, short, shortTeam, statusOf, thisMonth, todayISO } from './format';
import sty from './PrimaryRail.module.css';

const RED = '#dc2626', GREEN = '#16a34a';
const keyOf = (from, to, scope) => `${from}|${to}|${scope.team || ''}|${scope.hq || ''}|${scope.customer || ''}`;
const hqLabel = (s) => String(s || '').replace(/^HQ[-\s]+/i, '');
const nameOf = (scope) => (scope.customer || scope.hq || (scope.team ? shortTeam(scope.team) : 'All teams'));
const ratio = (f) => (f.target ? f.inc / f.target : null);

/* ---- the side bar's height: from under the pinned page header to the bottom
   of whatever actually scrolls (the app body on a phone, the window on a
   desktop), so it scrolls on its own and never runs under the bottom bar. */
function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}
export function useRailHeight(ref, dep) {
  const [h, setH] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return undefined;
    const calc = () => {
      const sc = scrollParent(el);
      const top = sc ? sc.getBoundingClientRect().top : 0;
      const bottom = sc ? Math.min(sc.getBoundingClientRect().bottom, window.innerHeight) : window.innerHeight;
      const head = parseFloat(getComputedStyle(el).getPropertyValue('--sp-header-h')) || 0;
      setH(Math.max(220, Math.round(bottom - top - head)));
    };
    calc();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(calc) : null;
    ro?.observe(document.body);
    window.addEventListener('resize', calc);
    window.visualViewport?.addEventListener('resize', calc);
    return () => { ro?.disconnect(); window.removeEventListener('resize', calc); window.visualViewport?.removeEventListener('resize', calc); };
  }, [ref, dep]);
  return h;
}

/* ---- small pieces ------------------------------------------------------- */

function Progress({ r, pace, thin }) {
  const w = r == null ? 0 : Math.max(0, Math.min(1, r)) * 100;
  return (
    <span className={thin ? `${sty.track} ${sty.trackThin}` : sty.track}>
      <span className={sty.fill} style={{ width: `${w}%`, background: r != null && r < 0 ? RED : GREEN }} />
      {pace?.live && <span className={sty.paceMark} style={{ left: `${pace.frac * 100}%` }} title="Where the period should be today" />}
    </span>
  );
}

function Status({ s }) {
  if (!s) return null;
  return <span className={sty.status} style={{ color: s.c }}><span className={sty.dot} style={{ background: s.c }} />{s.t}</span>;
}

function Stat({ k, v, c, sub }) {
  return (
    <div className={sty.stat}>
      <span className={sty.statK}>{k}</span>
      <b className={sty.statV} style={c ? { color: c } : undefined}>{v}</b>
      {sub && <span className={sty.statSub}>{sub}</span>}
    </div>
  );
}

const Chevron = ({ open }) => (
  <svg className={sty.chev} data-open={open ? '1' : '0'} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
);
const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);

/* ---- the side bar -------------------------------------------------------- */

function Rail({ top, items, height, label }) {
  return (
    <nav className={sty.rail} aria-label={label} style={height ? { height } : undefined}>
      <button type="button" className={sty.railTop} aria-pressed={top.on} onClick={top.pick}>
        <span className={sty.railAll}>{top.short}<span className={sty.railCount}>{top.count}</span></span>
        <span className={sty.railName}>{top.label}</span>
        <span className={sty.railVal} style={{ color: top.color }}>{top.value}</span>
      </button>
      {items.map((it) => (
        <button type="button" key={it.key} className={sty.railItem} aria-pressed={it.on} aria-label={it.aria} onClick={it.pick}>
          <span className={sty.av} style={{ background: it.avBg, color: it.avFg }}>{it.ini}</span>
          <span className={sty.railName}>{it.label}</span>
          <span className={sty.railVal} style={{ color: it.color }}>{it.value}</span>
        </button>
      ))}
    </nav>
  );
}

const AV = { ahead: ['#dcfce7', '#067647'], behind: ['#fef0c7', '#b54708'], far: ['#fee4e2', '#b42318'], none: ['#eef2f6', '#344054'] };

/* ---- growth chip + products ---------------------------------------------- */

function Growth({ g, label }) {
  if (g == null) return null;
  return <span className={sty.growth} data-up={g >= 0 ? '1' : '0'} title={label ? `vs ${label}` : undefined}>{growthText(g)}{label ? <small> vs {label}</small> : null}</span>;
}

/* Top brands for a scope, read the first time it is shown. */
function Products({ range, scope, limit = 5 }) {
  const [st, setSt] = useState({ status: 'loading', rows: [] });
  const [all, setAll] = useState(false);
  const key = JSON.stringify([range, scope]);
  useEffect(() => {
    let alive = true;
    setSt({ status: 'loading', rows: [] });
    fetchProducts({ from: range[0], to: range[1], scope })
      .then((rows) => alive && setSt({ status: 'ready', rows }), () => alive && setSt({ status: 'error', rows: [] }));
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (st.status === 'loading') return <div className={sty.items}><span className={sty.skelLine} /><span className={sty.skelLine} /></div>;
  if (st.status === 'error' || !st.rows.length) return null;
  const max = Math.max(1, ...st.rows.map((r) => Math.max(r.f.gross, Math.abs(Math.min(0, r.f.ret)))));
  const rows = all ? st.rows : st.rows.slice(0, limit);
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
      {st.rows.length > limit && (
        <button type="button" className={sty.retry} onClick={() => setAll((x) => !x)}>{all ? 'Show less' : `All ${st.rows.length}`}</button>
      )}
    </div>
  );
}

/* ---- the scope's own summary --------------------------------------------- */

function Summary({ page, pace, level, title, range, scope, sumRef }) {
  const [open, setOpen] = useState(false);
  const f = page.total;
  const r = ratio(f);
  const s = statusOf(f, pace);
  const toBill = Math.max(0, f.target - f.inc);
  const perDay = pace.live && pace.left > 0 ? toBill / pace.left : 0;
  const hasTarget = f.target > 0 && (level === 'teams' || level === 'hqs' || level === 'customers');
  const fc = forecastOf(f.inc, page.days, pace);
  const g = growthOf(f.inc, page.cmp?.total);
  const stats = hasTarget
    ? [
      { k: 'To bill', v: toBill > 0 ? short(toBill) : 'Met', c: toBill > 0 ? undefined : GREEN },
      pace.live && { k: 'Need / day', v: perDay > 0 ? short(perDay) : '—' },
      fc && { k: 'Month-end', v: short(fc.end), sub: pctText(fc.end / f.target), c: fc.end >= f.target ? GREEN : undefined },
      pace.live && { k: 'Today', v: short(page.today.inc), c: page.today.inc < 0 ? RED : undefined },
    ]
    : [
      { k: 'Gross', v: short(f.gross) },
      { k: 'Returns', v: short(f.ret), c: f.ret < 0 ? RED : undefined },
      fc && { k: 'Month-end', v: short(fc.end) },
      pace.live && { k: 'Today', v: short(page.today.inc), c: page.today.inc < 0 ? RED : undefined },
    ];
  const today = pace.live ? todayISO() : null;
  return (
    <section className={sty.summary} aria-label={`${title} summary`} ref={sumRef}>
      <button type="button" className={sty.sumHead} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span className={sty.sumTop}>
          <span className={sty.sumFig}>
            <span className={sty.sumAmt} style={f.inc < 0 ? { color: RED } : undefined}>{short(f.inc)}</span>
            {hasTarget && <span className={sty.sumOf}>of {short(f.target)}</span>}
          </span>
          <span className={sty.sumRight}>
            <Status s={hasTarget ? s : null} />
            <Chevron open={open} />
          </span>
        </span>
        {hasTarget && <Progress r={r} pace={pace} />}
        <span className={sty.sumLine}>
          {hasTarget ? <span><b>{pctText(r)}</b>{pace.live ? ` · pace ${pctText(pace.frac)} · ${pace.left}d left` : ' achieved'}</span> : <span>Inc. Primary</span>}
          <Growth g={g} label={page.cmp?.label} />
        </span>
      </button>
      <div className={sty.stats}>{stats.filter(Boolean).map((x) => <Stat key={x.k} {...x} />)}</div>
      {page.days.some((d) => d.inc || d.gross || d.ret) && (
        <PaceChart days={page.days} target={hasTarget ? f.target : 0} todayISO={today}
          prev={page.cmp?.days?.length ? page.cmp.days : null} prevLabel={page.cmp?.label} forecast={fc} />
      )}
      {open && (
        <div className={sty.sumMore}>
          <span className={sty.muted}>{full(f.inc)}{page.cmp ? ` · ${page.cmp.label}: ${full(page.cmp.total)}` : ''}</span>
          <MixBars f={f} />
          <div className={sty.detailGrid}>
            <Stat k="Expiry" v={full(f.expired)} c={f.expired < 0 ? RED : undefined} />
            <Stat k="Return" v={full(f.salesReturn)} c={f.salesReturn < 0 ? RED : undefined} />
            <Stat k="Breakage" v={full(f.breakage)} c={f.breakage < 0 ? RED : undefined} />
            <Stat k="Claim" v={full(f.claim)} />
            <Stat k="Prod offer" v={full(f.prodOffer)} />
            <Stat k="Price offer" v={full(f.invOffer)} />
          </div>
          <Products range={range} scope={scope} />
        </div>
      )}
    </section>
  );
}

/* A thin bar that stays at the top once the summary has scrolled away. */
function MiniBar({ page, pace, level, name, onTop }) {
  const f = page.total;
  const r = ratio(f);
  const s = statusOf(f, pace);
  const fc = forecastOf(f.inc, page.days, pace);
  const hasTarget = f.target > 0 && level !== 'bills';
  return (
    <button type="button" className={sty.mini} onClick={onTop} aria-label="Back to top">
      <span className={sty.miniName}>{name}</span>
      <b style={f.inc < 0 ? { color: RED } : undefined}>{short(f.inc)}</b>
      {hasTarget && <span className={sty.miniPct} style={{ color: s?.c }}>{pctText(r)}</span>}
      {fc && hasTarget && <span className={sty.miniFc}>→ {pctText(fc.end / f.target)}</span>}
    </button>
  );
}

/* ---- cards (tap = open in place) ------------------------------------------- */

function Figures({ f }) {
  return (
    <div className={sty.detailGrid}>
      <Stat k="Gross" v={full(f.gross)} c={GREEN} />
      <Stat k="Returns" v={full(f.ret)} c={f.ret < 0 ? RED : undefined} />
      <Stat k="Offers" v={full(f.offers)} />
    </div>
  );
}

/* A card opens ONE level, and the rows inside it don't open (the user, 15 Dec
   2026): home Team > its HQs; a team's page HQ > its customers; an HQ's page
   Customer > its bills; a customer's page Bill > its items. The side bar is
   how you go one level down. */
function UnitCard({ kid, level, team, pace, open, onToggle, cmp, gap, range, pageOf, need }) {
  const f = kid.f, r = ratio(f), s = statusOf(f, pace);
  const name = level === 'teams' ? shortTeam(kid.name) : kid.name;
  const g = growthOf(f.inc, cmp?.by?.[kid.name]);
  const hqScope = useMemo(() => (level === 'hqs' ? { team, hq: kid.name } : null), [level, team, kid.name]);
  useEffect(() => { if (open && hqScope) need(hqScope); }, [open, hqScope]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <article className={sty.card} data-open={open ? '1' : '0'}>
      <button type="button" className={sty.cardHead} aria-expanded={open} onClick={onToggle}>
        <span className={sty.cardRow}>
          <span className={sty.cardName} title={kid.name}>{name}{level === 'teams' && kid.subs.length > 0 && <small className={sty.count}>{kid.subs.length} HQ</small>}</span>
          <span className={sty.tags}>
            {gap && <span className={sty.gapTag}>Gap</span>}
            <Growth g={g} />
            {s && <span className={sty.dot} style={{ background: s.c }} title={s.t} aria-label={s.t} />}
            <span className={sty.cardPct} style={{ color: r != null && r < 0 ? RED : undefined }}>{f.target ? pctText(r) : short(f.inc)}</span>
            <Chevron open={open} />
          </span>
        </span>
        {f.target > 0 && <Progress r={r} pace={pace} thin />}
        <MiniFigs f={f} inc />
      </button>
      {open && (
        <div className={sty.cardBody}>
          {level === 'teams' ? (
            kid.subs.length ? (
              <div className={sty.subList}>
                {kid.subs.slice().sort((a, b) => (ratio(a.f) ?? -9) - (ratio(b.f) ?? -9)).map((h) => (
                  <HqRow key={h.name} h={h} pace={pace} g={growthOf(h.f.inc, cmp?.by?.[`${kid.name}|${h.name}`])} />
                ))}
              </div>
            ) : <p className={sty.muted}>No HQs</p>
          ) : (
            <CustomerRows page={pageOf(hqScope)} onRetry={() => need(hqScope, true)} />
          )}
        </div>
      )}
    </article>
  );
}

/* An HQ inside a team card: figures only. */
function HqRow({ h, pace, g }) {
  const hr = ratio(h.f);
  return (
    <div className={sty.fold}>
      <div className={sty.childRow}>
        <span className={sty.childTop}>
          <span className={sty.childName} title={h.name}>{h.name}</span>
          {g != null && <small className={sty.subG} data-up={g >= 0 ? '1' : '0'}>{growthText(g)}</small>}
          <b className={sty.subPct} style={hr != null && hr < 0 ? { color: RED } : undefined}>{h.f.target ? pctText(hr) : short(h.f.inc)}</b>
        </span>
        {h.f.target > 0 && <Progress r={hr} pace={pace} thin />}
        <MiniFigs f={h.f} />
      </div>
    </div>
  );
}

/* An HQ's customers: billed ones by amount, then the not-billed. Figures only. */
function CustomerRows({ page, onRetry }) {
  if (!page || (page.status === 'loading' && !page.data)) return <div className={sty.items}><span className={sty.skelLine} /><span className={sty.skelLine} /><span className={sty.skelLine} /></div>;
  if (page.status === 'error' && !page.data) return <button type="button" className={sty.retry} onClick={onRetry}>Could not load · Retry</button>;
  const kids = (page.data?.kids || []).slice().sort((a, b) => (a.notBilled - b.notBilled) || (a.notBilled ? (b.avg || 0) - (a.avg || 0) : b.f.inc - a.f.inc));
  if (!kids.length) return <p className={sty.muted}>No customers</p>;
  return (
    <div className={sty.subList}>
      {kids.map((c) => <CustRow key={c.name} c={c} g={c.notBilled ? null : growthOf(c.f.inc, page.data?.cmp?.by?.[c.name])} />)}
    </div>
  );
}

function CustRow({ c, g }) {
  return (
    <div className={sty.fold}>
      <div className={sty.childRow} data-nb={c.notBilled ? '1' : undefined}>
        <span className={sty.childTop}>
          <span className={sty.childName} title={c.name}>{c.name}</span>
          {g != null && <small className={sty.subG} data-up={g >= 0 ? '1' : '0'}>{growthText(g)}</small>}
          <b className={sty.subPct} style={{ color: c.notBilled || c.f.inc < 0 ? RED : undefined }}>{c.notBilled ? 'Not billed' : short(c.f.inc)}</b>
        </span>
        {c.notBilled
          ? <small className={sty.custMeta}>{notBilledLine(c)}{c.avg > 0 ? ` · ~${short(c.avg)}/mo` : ''}</small>
          : <MiniFigs f={c.f} bills={c.bills.length} />}
      </div>
    </div>
  );
}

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
  const [st, setSt] = useState({ status: 'loading', items: [] });
  const go = useCallback(() => {
    let alive = true;
    setSt({ status: 'loading', items: [] });
    load().then((items) => alive && setSt({ status: 'ready', items }), () => alive && setSt({ status: 'error', items: [] }));
    return () => { alive = false; };
  }, [load]);
  useEffect(go, [go]);
  if (st.status === 'loading') return <div className={sty.items}><span className={sty.skelLine} /><span className={sty.skelLine} /></div>;
  if (st.status === 'error') return <button type="button" className={sty.retry} onClick={go}>Could not load · Retry</button>;
  if (!st.items.length) return <p className={sty.muted}>No items</p>;
  const t = st.items.reduce((a, it) => ({ qty: a.qty + it.f.qty, gross: a.gross + it.f.gross, ret: a.ret + it.f.ret, offers: a.offers + it.f.offers, inc: a.inc + it.f.inc }), { qty: 0, gross: 0, ret: 0, offers: 0, inc: 0 });
  const strip = [
    ['Items', String(st.items.length)],
    ['Qty', nos(t.qty)],
    cn ? ['Credit', inr(t.ret || t.inc), true] : ['Value', inr(t.gross)],
    t.offers ? ['Offers', inr(t.offers)] : null,
  ].filter(Boolean);
  return (
    <div className={sty.billDetail}>
      <div className={sty.billStrip}>
        {strip.map(([k, v, neg]) => <span key={k}><small>{k}</small><b style={neg ? { color: RED } : undefined}>{v}</b></span>)}
      </div>
      <ol className={sty.lines}>
        {st.items.map((it) => {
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
        <b style={(cn ? t.inc : t.gross) < 0 ? { color: RED } : undefined}>{inr(cn ? t.inc : t.gross || t.inc, 2)}</b>
      </div>
    </div>
  );
}

function BillRow({ bill, date, range, scope, flat = false }) {
  const [open, setOpen] = useState(false);
  const cn = bill.f.inc < 0 || /^CN-/i.test(bill.id);
  const load = useCallback(() => fetchBillItems({ from: range[0], to: range[1], scope, bill: bill.id }), [range, scope, bill.id]);
  const d = date ? new Date(`${date}T00:00:00`) : null;
  const Tag = flat ? 'div' : 'button';
  return (
    <div className={sty.bill} data-open={open ? '1' : '0'}>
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
      {open && !flat && (
        <div className={sty.billBody}>
          <BillItems load={load} cn={cn} />
        </div>
      )}
    </div>
  );
}

const monthName = (ym) => (ym ? new Date(`${ym.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' }) : '');
const daysSince = (isoDay) => (isoDay ? Math.round((new Date(`${todayISO()}T00:00:00`) - new Date(`${isoDay}T00:00:00`)) / 864e5) : null);
function notBilledLine(kid) {
  const d = daysSince(kid.lastDate);
  if (d != null) return `No bill for ${d} days · last ${fullDay(kid.lastDate)}`;
  return kid.lastMonth ? `Last bill ${monthName(kid.lastMonth)}` : 'No bill this month';
}

function CustomerCard({ kid, open, onToggle, range, scope, cmp }) {
  const f = kid.f;
  const g = kid.notBilled ? null : growthOf(f.inc, cmp?.by?.[kid.name]);
  const billedDays = kid.days.filter((d) => d.inc || d.gross || d.ret);
  const last = billedDays.length ? billedDays[billedDays.length - 1].date : '';
  const n = kid.bills.length;
  const custScope = useMemo(() => ({ ...scope, customer: kid.name }), [scope, kid.name]);
  return (
    <article className={sty.card} data-open={open ? '1' : '0'} data-nb={kid.notBilled ? '1' : '0'}>
      <button type="button" className={sty.cardHead} aria-expanded={kid.notBilled ? undefined : open} onClick={kid.notBilled ? undefined : onToggle}>
        <span className={sty.cardRow}>
          <span className={sty.cardName} title={kid.name}>{kid.name}</span>
          <span className={sty.tags}>
            <Growth g={g} />
            <span className={sty.cardPct} style={{ color: kid.notBilled || f.inc < 0 ? RED : undefined }}>{kid.notBilled ? 'Not billed' : short(f.inc)}</span>
            {!kid.notBilled && <Chevron open={open} />}
          </span>
        </span>
        {kid.notBilled ? (
          <span className={sty.cardRow}>
            <span className={sty.cardSub}>{notBilledLine(kid)}</span>
            {kid.avg > 0 && <span className={sty.cardSub}>~{short(kid.avg)}/mo</span>}
          </span>
        ) : <MiniFigs f={f} bills={n} last={last ? fullDay(last) : ''} />}
      </button>
      {open && !kid.notBilled && (
        <div className={sty.cardBody}>
          <div className={sty.bills}>
            {kid.bills.map((b) => <BillRow key={b.id} bill={b} range={range} scope={custScope} flat />)}
          </div>
        </div>
      )}
    </article>
  );
}

/* ---- level rules ----------------------------------------------------------- */

const SORTS = {
  teams: [['low', 'Lowest first'], ['high', 'Highest first'], ['az', 'A–Z']],
  hqs: [['low', 'Lowest first'], ['high', 'Highest first'], ['az', 'A–Z']],
  customers: [['high', 'Highest first'], ['low', 'Lowest first'], ['az', 'A–Z']],
  bills: [['new', 'Newest first'], ['high', 'Highest first']],
};

function sortKids(level, kids, sort) {
  const list = kids.slice();
  if (sort === 'az') return list.sort((a, b) => a.name.localeCompare(b.name));
  if (level === 'teams' || level === 'hqs') {
    const r = (k) => (k.f.target ? k.f.inc / k.f.target : Number.POSITIVE_INFINITY);
    return list.sort((a, b) => (sort === 'high' ? r(b) - r(a) : r(a) - r(b)));
  }
  if (level === 'customers') {
    // Not billed first: they are the ones to chase.
    return list.sort((a, b) => (b.notBilled ? 1 : 0) - (a.notBilled ? 1 : 0)
      || (a.notBilled ? (b.avg || 0) - (a.avg || 0) : sort === 'low' ? a.f.inc - b.f.inc : b.f.inc - a.f.inc));
  }
  return list.sort((a, b) => (sort === 'high' ? b.f.inc - a.f.inc : String(b.date).localeCompare(String(a.date))));
}

function tilesOf(level, kids, pace, gap) {
  if (level === 'customers') {
    const nb = kids.filter((k) => k.notBilled).length;
    return [['all', 'All', kids.length], ['not', 'Not billed', nb], ['billed', 'Billed', kids.length - nb], ['ret', 'Returns', kids.filter((k) => k.f.ret < 0).length]];
  }
  if (level === 'bills') {
    const cn = kids.filter((k) => k.f.inc < 0 || /^CN-/i.test(k.name)).length;
    return [['all', 'All', kids.length], ['inv', 'Invoices', kids.length - cn], ['cn', 'Credit notes', cn]];
  }
  const c = { far: 0, behind: 0, ahead: 0 };
  kids.forEach((k) => { const s = statusOf(k.f, pace); if (s) c[s.k] += 1; });
  const g = gap ? [['gap', 'Big gap', gap.names.size]] : [];
  return pace.live
    ? [['all', 'All', kids.length], ...g, ['far', 'Far behind', c.far], ['behind', 'Behind', c.behind], ['ahead', 'Ahead', c.ahead]]
    : [['all', 'All', kids.length], ['far', 'Short', c.far], ['ahead', 'Met', c.ahead]];
}

function tileFilter(level, tile, pace, gap) {
  if (tile === 'all') return () => true;
  if (tile === 'gap') return (k) => !!gap?.names.has(k.name);
  if (level === 'customers') return (k) => (tile === 'not' ? k.notBilled : tile === 'billed' ? !k.notBilled : k.f.ret < 0);
  if (level === 'bills') return (k) => ((k.f.inc < 0 || /^CN-/i.test(k.name)) === (tile === 'cn'));
  return (k) => statusOf(k.f, pace)?.k === tile;
}

/* ---- the page -------------------------------------------------------------- */

/* The month picker (and any switch beside it) for the page header. */
export function PeriodBar({ range, onRange, extra = null }) {
  return (
    <div className={sty.headBar}>
      <div className={sty.headPicker}>
        <FyMonthPicker value={range} onChange={([a, b]) => onRange([iso(a), iso(b)])} />
      </div>
      {extra}
    </div>
  );
}

/* `range` + `onRange` when the page holds the month (picker in its header);
   left out, the view keeps its own and shows the picker in its toolbar. */
export default function PrimaryRail({ range: rangeIn, onRange, toolbarExtra = null, onPeriod, onError }) {
  const [ownRange, setOwnRange] = useState(thisMonth);
  const range = rangeIn || ownRange;
  const setRange = onRange || setOwnRange;
  const [from, to] = range;
  const pace = useMemo(() => paceOf(from, to), [from, to]);
  const [pages, setPages] = useState({});
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const [rootScope, setRootScope] = useState(null);
  const [scope, setScope] = useState(null);
  const [openCards, setOpenCards] = useState({});
  const [tile, setTile] = useState('all');
  const [sort, setSort] = useState(null);
  const [q, setQ] = useState('');
  const [stamp, setStamp] = useState(() => new Date());
  const rootRef = useRef(null);
  const mainRef = useRef(null);
  const sumRef = useRef(null);
  const [showMini, setShowMini] = useState(false);

  /* Side bar: swipe left to hide it, right to bring it back (the user,
     14 Dec 2026); the button at the start of the path row does the same.
     Kept between visits. */
  const [railOpen, setRailOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem('pr.rail') === '0') setRailOpen(false); } catch { /* default open */ } }, []);
  const setRail = useCallback((v) => {
    setRailOpen(v);
    try { localStorage.setItem('pr.rail', v ? '1' : '0'); } catch { /* not kept */ }
  }, []);
  const swipe = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    // A swipe that starts in something that scrolls sideways belongs to it.
    for (let el = e.target; el && el !== e.currentTarget; el = el.parentElement) {
      const ox = getComputedStyle(el).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1) { swipe.current = null; return; }
    }
    swipe.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  };
  const onTouchEnd = (e) => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
    if (Date.now() - s0.at > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
    if (dx < 0 && railOpen) setRail(false);
    if (dx > 0 && !railOpen) setRail(true);
  };

  /* A page read before shows at once from the cache and refreshes behind it;
     `quiet` (a prefetch) only fills the cache and the page map. */
  const load = useCallback((sc, { force = false, quiet = false } = {}) => {
    const key = keyOf(from, to, sc);
    const cur = pagesRef.current[key];
    if (!force && cur && cur.status !== 'error') return Promise.resolve();
    const hit = !force ? cacheGet(key) : null;
    if (hit && Date.now() - hit.at < 5 * 60e3) {
      setPages((p) => ({ ...p, [key]: { status: 'ready', data: hit.data } }));
      return Promise.resolve();
    }
    setPages((p) => ({ ...p, [key]: { status: hit ? 'refreshing' : 'loading', data: hit?.data ?? p[key]?.data } }));
    return fetchLevel({ from, to, scope: sc, live: pace.live, pace })
      .then((data) => { cachePut(key, data); setPages((p) => ({ ...p, [key]: { status: 'ready', data } })); if (!quiet) setStamp(new Date()); })
      .catch((e) => { setPages((p) => ({ ...p, [key]: { status: 'error', error: e?.message || String(e), data: p[key]?.data } })); if (!quiet) onError?.(e); });
  }, [from, to, pace, onError]);

  // The top first: its shape says where this person starts.
  useEffect(() => { load({}); }, [load]);
  const root = pages[keyOf(from, to, {})];
  useEffect(() => {
    if (rootScope || !root?.data) return;
    const s = startScope(root.data);
    setRootScope(s);
    setScope(s);
  }, [root, rootScope]);

  const sc = scope || {};
  const level = levelOf(sc);
  const parentScope = useMemo(() => (level === 'bills' ? { team: sc.team, hq: sc.hq } : null), [level, sc.team, sc.hq]);
  useEffect(() => { if (scope) load(scope); }, [scope, load]);
  useEffect(() => { if (parentScope) load(parentScope); }, [parentScope, load]);

  const page = scope ? pages[keyOf(from, to, sc)] : null;
  const parent = parentScope ? pages[keyOf(from, to, parentScope)] : null;
  const data = page?.data;

  /* Prefetch: once a page is in, the first few side-bar picks are read in
     the background (one at a time), so a tap opens at once. */
  useEffect(() => {
    if (!data || !scope || level === 'bills') return undefined;
    let stop = false;
    const lv = level;
    const kids = sortKids(lv, (data.kids || []).filter((k) => !k.notBilled), (SORTS[lv] || [])[0]?.[0]).slice(0, 3);
    const next = kids.map((k) => (lv === 'teams' ? { team: k.name } : lv === 'hqs' ? { team: scope.team, hq: k.name } : { team: scope.team, hq: scope.hq, customer: k.name }));
    const t = setTimeout(async () => {
      for (const n of next) { if (stop) return; await load(n, { quiet: true }); } // eslint-disable-line no-await-in-loop
    }, 900);
    return () => { stop = true; clearTimeout(t); };
  }, [data, scope, level, load]);

  const go = useCallback((next) => {
    setScope(next);
    setOpenCards({});
    setTile('all');
    setSort(null);
    setQ('');
    mainRef.current?.closest('[data-pr-root]')?.scrollIntoView?.({ block: 'start' });
  }, []);

  // Header period line.
  useEffect(() => {
    const a = new Date(`${from}T00:00:00`), b = new Date(`${to}T00:00:00`);
    const m = (d) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    const base = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? m(a) : `${a.toLocaleDateString('en-IN', { month: 'short' })} – ${m(b)}`;
    onPeriod?.(pace.live ? `${base} · Day ${pace.gone} of ${pace.total}` : base);
  }, [from, to, pace, onPeriod]);

  const railH = useRailHeight(rootRef, `${level}|${!!data}`);

  useEffect(() => {
    const el = sumRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const head = parseFloat(getComputedStyle(el).getPropertyValue('--sp-header-h')) || 0;
    const io = new IntersectionObserver(([e]) => setShowMini(!e.isIntersecting && e.boundingClientRect.top < head + 10), { rootMargin: `-${Math.round(head)}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [data, scope]);

  /* ---- side bar ---- */
  const railSrc = level === 'bills' ? parent?.data : data;
  const railLevel = level === 'bills' ? 'customers' : level;
  const railKids = useMemo(() => {
    const kids = railSrc?.kids || [];
    return sortKids(railLevel, kids, (SORTS[railLevel] || [])[0]?.[0]);
  }, [railSrc, railLevel]);
  const railItems = railKids.map((k) => {
    const s = statusOf(k.f, pace);
    const [avBg, avFg] = AV[k.notBilled ? 'far' : s?.k || 'none'];
    const cust = railLevel === 'customers';
    const label = railLevel === 'teams' ? shortTeam(k.name).replace(/^Aura & Proxima\s+/i, 'A&P ') : railLevel === 'hqs' ? hqLabel(k.name) : k.name;
    const value = cust ? (k.notBilled ? 'Not billed' : short(k.f.inc)) : k.f.target ? pctText(ratio(k.f)) : short(k.f.inc);
    const color = cust ? (k.notBilled || k.f.inc < 0 ? RED : '#067647') : s?.c || '#344054';
    const next = railLevel === 'teams' ? { team: k.name } : railLevel === 'hqs' ? { team: sc.team, hq: k.name } : { team: sc.team, hq: sc.hq, customer: k.name };
    return {
      key: k.name, ini: initials(k.name), label, value, color, avBg, avFg,
      on: level === 'bills' && sc.customer === k.name,
      aria: `${label}, ${value}. Open.`,
      pick: () => go(next),
    };
  });
  const topSrc = level === 'bills' ? parent?.data?.total : data?.total;
  const topScope = level === 'bills' ? parentScope : sc;
  const railTop = {
    short: 'All',
    count: railKids.length,
    label: level === 'teams' ? 'All teams' : level === 'hqs' ? shortTeam(sc.team) : hqLabel(sc.hq),
    value: topSrc ? (topSrc.target ? pctText(ratio(topSrc)) : short(topSrc.inc)) : '',
    color: topSrc ? statusOf(topSrc, pace)?.c || '#344054' : '#344054',
    on: level !== 'bills',
    pick: () => go(topScope),
  };

  /* ---- path ---- */
  const crumbs = useMemo(() => {
    if (!rootScope) return [];
    const out = [];
    if (!rootScope.team) out.push({ label: 'All teams', to: {} });
    if (sc.team && !rootScope.hq) out.push({ label: shortTeam(sc.team), to: { team: sc.team } });
    if (sc.hq) out.push({ label: sc.hq, to: { team: sc.team, hq: sc.hq } });
    if (sc.customer) out.push({ label: sc.customer, to: sc });
    return out;
  }, [rootScope, sc]);

  /* The customers page has no target of its own (the engine gives targets
     only with Department / HQ in the grouping): the HQ's comes from the top
     read, which has every HQ's. */
  const summaryPage = useMemo(() => {
    if (!data || level !== 'customers' || data.total.target) return data;
    const t = root?.data?.kids?.find((k) => k.name === sc.team);
    const h = t?.subs?.find((x) => x.name === sc.hq);
    return h?.f?.target ? { ...data, total: { ...data.total, target: h.f.target } } : data;
  }, [data, level, root, sc.team, sc.hq]);
  const pickedNotBilled = level === 'bills' ? (parent?.data?.kids || []).find((k) => k.name === sc.customer && k.notBilled) : null;

  /* ---- the list ---- */
  const kids = data?.kids || [];
  const sortKey = sort || SORTS[level][0][0];
  const gap = useMemo(() => (level === 'teams' || level === 'hqs' ? gapSet(kids) : null), [level, kids]);
  const tiles = tilesOf(level, kids, pace, gap);
  const needle = q.trim().toLowerCase();
  const shown = sortKids(level, kids.filter(tileFilter(level, tile, pace, gap)).filter((k) => !needle || k.name.toLowerCase().includes(needle)), sortKey);
  const nextSort = () => { const list = SORTS[level]; const i = list.findIndex(([k]) => k === sortKey); setSort(list[(i + 1) % list.length][0]); };
  const toggle = (name) => setOpenCards((o) => ({ ...o, [name]: !o[name] }));
  const pageOf = (s0) => (s0 ? pages[keyOf(from, to, s0)] : null);
  const need = useCallback((s0, force = false) => load(s0, { quiet: true, force }), [load]);
  const range2 = useMemo(() => [from, to], [from, to]);

  const refresh = () => {
    load({}, { force: true });
    if (scope) load(scope, { force: true });
    if (parentScope) load(parentScope, { force: true });
  };

  const loading = !rootScope || !page || (page.status === 'loading' && !data);
  const failed = (root?.status === 'error' && !root.data) || (page?.status === 'error' && !data);

  return (
    <div className={sty.root} ref={rootRef} data-pr-root>
      {(!rangeIn || toolbarExtra) && (
        <div className={sty.toolbar}>
          {!rangeIn && (
            <div className={sty.picker}>
              <FyMonthPicker value={range} onChange={([a, b]) => setRange([iso(a), iso(b)])} />
            </div>
          )}
          {toolbarExtra}
        </div>
      )}
      <div className={sty.pathRow}>
        <button type="button" className={sty.railToggle} aria-pressed={railOpen} aria-label={railOpen ? 'Hide side list' : 'Show side list'} title={railOpen ? 'Hide list' : 'Show list'} onClick={() => setRail(!railOpen)}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />
            {railOpen ? <path d="M15 10l-2 2 2 2" /> : <path d="M13 10l2 2-2 2" />}
          </svg>
        </button>
        <nav className={sty.crumbs} aria-label="Path">
          {crumbs.map((c, i) => (i < crumbs.length - 1
            ? <button type="button" key={c.label} className={sty.crumb} onClick={() => go(c.to)}>{c.label}<Arrow /></button>
            : <span key={c.label} className={sty.crumbHere} aria-current="page">{c.label}</span>))}
        </nav>
        <button type="button" className={sty.refresh} onClick={refresh} aria-label="Refresh" title={`Updated ${stamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-spin={page?.status === 'loading' || page?.status === 'refreshing' ? '1' : '0'}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>
          <span>{stamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
        </button>
      </div>

      <div className={sty.body} data-rail={railOpen ? '1' : '0'} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <Rail top={railTop} items={railItems} height={railH} label={level === 'teams' ? 'Teams' : level === 'hqs' ? 'HQs' : 'Customers'} />

        <main className={sty.main} ref={mainRef}>
          {failed ? (
            <div className={sty.errorBox}>
              <p>Could not load Primary</p>
              <button type="button" className={sty.openBtn} onClick={refresh}>Retry</button>
            </div>
          ) : loading ? (
            <>
              <div className={sty.skel} style={{ height: 230 }} />
              <div className={sty.skel} />
              <div className={sty.skel} />
            </>
          ) : (
            <>
              <div className={sty.miniWrap}>
                {showMini && summaryPage && !pickedNotBilled && (
                  <MiniBar page={summaryPage} pace={pace} level={level} name={nameOf(sc).replace(/\s*-\s*ELPL$/i, '')}
                    onTop={() => sumRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })} />
                )}
              </div>
              <div className={sty.headRow}>
                <h2 className={sty.h2}>{level === 'bills' ? sc.customer : level === 'customers' ? `${hqLabel(sc.hq)} · customers` : level === 'hqs' ? `${shortTeam(sc.team)} · HQs` : 'All teams'}</h2>
              </div>
              {pickedNotBilled ? (
                <div className={sty.nbNote}>
                  <b>Not billed</b>
                  <span>{notBilledLine(pickedNotBilled)}{pickedNotBilled.avg > 0 ? ` · ~${short(pickedNotBilled.avg)}/mo` : ''}</span>
                </div>
              ) : (
                <Summary page={summaryPage} pace={pace} level={level} title={nameOf(sc)} range={range2} scope={sc} sumRef={sumRef} />
              )}

              {!(pickedNotBilled && !kids.length) && <div className={sty.chips} role="group" aria-label="Show">
                {tiles.filter(([k, , n]) => k === 'all' || n > 0).map(([k, label, n]) => (
                  <button type="button" key={k} className={sty.chip} aria-pressed={tile === k} onClick={() => setTile(tile === k ? 'all' : k)}>
                    {label}<b>{n}</b>
                  </button>
                ))}
                <button type="button" className={`${sty.chip} ${sty.sortChip}`} onClick={nextSort} aria-label={`Sorted ${SORTS[level].find(([k]) => k === sortKey)[1]}. Change.`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h13" /><path d="M3 12h9" /><path d="M3 18h5" /><path d="M18 9v12" /><path d="M15 18l3 3 3-3" /></svg>
                  {SORTS[level].find(([k]) => k === sortKey)[1]}
                </button>
              </div>}
              {gap && tile === 'all' && (
                <button type="button" className={sty.insight} onClick={() => setTile('gap')}>
                  <em><b>{gap.names.size} {level === 'teams' ? 'teams' : 'HQs'} = {pctText(gap.share)}</b> of {short(gap.total)} to bill</em>
                  <span>{[...gap.names].map((n) => (level === 'teams' ? shortTeam(n) : hqLabel(n))).join(', ')}</span>
                </button>
              )}
              {kids.length > 8 && (
                <label className={sty.search}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                  <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" />
                </label>
              )}

              {pickedNotBilled && !kids.length ? null : shown.length === 0 ? (
                <p className={sty.empty}>{kids.length ? 'Nothing matches' : 'No sales in this period'}</p>
              ) : (
                <div className={sty.list}>
                  {shown.map((k) => {
                    if (level === 'teams' || level === 'hqs') {
                      return (
                        <UnitCard key={k.name} kid={k} level={level} team={sc.team} pace={pace} open={!!openCards[k.name]} onToggle={() => toggle(k.name)}
                          cmp={data.cmp} gap={!!gap?.names.has(k.name)} range={range2} pageOf={pageOf} need={need} />
                      );
                    }
                    if (level === 'customers') {
                      return (
                        <CustomerCard key={k.name} kid={k} open={!!openCards[k.name]} onToggle={() => toggle(k.name)} range={range2} scope={sc} cmp={data.cmp} />
                      );
                    }
                    return <BillRow key={k.name} bill={{ id: k.name, f: k.f }} date={k.date} range={range2} scope={sc} />;
                  })}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export { known };
