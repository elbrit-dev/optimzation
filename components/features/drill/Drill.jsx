/* Drill -- the drill-down page's pieces (15 Dec 2026), from the Primary
   side-bar view. useDrill() works out the page; these draw it. Put them
   together in any order, leave any out, add your own in between:

     <Drill value={useDrill({...})} railKey="pr.rail" errorText="Could not load Primary">
       <Drill.Path />                     side bar toggle · path · refresh
       <Drill.Body>                       side bar + list; swipe hides / shows the side bar
         <Drill.Rail />                   the level's list; a tap moves there
         <Drill.Main>                     loading / error / ready; a page bug shows Retry
           <Drill.Mini />                 pinned bar once the summary scrolls away
           <Drill.Title />
           <Drill.Summary />
           <Drill.Chips />                filter chips + the sort chip
           <Drill.Callout />
           <Drill.Search />
           <Drill.List />                 the cards
         </Drill.Main>
       </Drill.Body>
     </Drill>

   Smaller pieces for your own arrangement: Drill.Toolbar, Drill.RailToggle,
   Drill.Crumbs, Drill.Refresh, Drill.Sort. Your own piece reads the page with
   useDrillContext() (the useDrill() object). Drill.Rail takes `item` /
   `top` to draw a side-bar row your way; Drill.List takes `empty`.

   The pieces own only how it looks: side bar open (kept per device,
   railKey), its height, the mini bar. Sizes come from the space actually
   there (container queries `drill` and `pane`). */

import { Component, createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Arrow } from './parts';
import ui from './Drill.module.css';

const Ctx = createContext(null);
const Layout = createContext(null);

/* The useDrill() object, for a piece of your own inside <Drill>. */
export function useDrillContext() {
  const d = useContext(Ctx);
  if (!d) throw new Error('Drill pieces must be inside <Drill value={useDrill(...)}>');
  return d;
}
const useLayout = () => useContext(Layout);

const icon = (d, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

/* ---- the root ------------------------------------------------------------ */

/* Side bar open, kept per device; swipe left hides, right shows. */
function useRailToggle(railKey) {
  const [open, setOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem(railKey) === '0') setOpen(false); } catch { /* default open */ } }, [railKey]);
  const set = useCallback((v) => {
    setOpen(v);
    try { localStorage.setItem(railKey, v ? '1' : '0'); } catch { /* not kept */ }
  }, [railKey]);
  return [open, set];
}

export function Drill({ value: d, railKey = 'drill.rail', errorText = 'Could not load', onError, children }) {
  const rootRef = useRef(null);
  const [railOpen, setRail] = useRailToggle(railKey);
  const [sumEl, setSumEl] = useState(null);

  // A move goes back to the top of the page.
  const firstScroll = useRef(true);
  useEffect(() => {
    if (firstScroll.current) { firstScroll.current = false; return; }
    rootRef.current?.scrollIntoView?.({ block: 'start' });
  }, [d.scrollKey]);

  // A side-bar tap on the last level: bring its (now open) card into view.
  useEffect(() => {
    // Fresh asks only: a later reload must not scroll back to an old one.
    if (!d.reveal || Date.now() - d.reveal.at > 5000) return;
    const el = [...(rootRef.current?.querySelectorAll('[data-drill-key]') || [])].find((x) => x.dataset.drillKey === String(d.reveal.key));
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [d.reveal, d.status]);

  const layout = useMemo(() => ({ rootRef, railOpen, setRail, sumEl, setSumEl, errorText, onError }), [railOpen, setRail, sumEl, errorText, onError]);
  return (
    <Ctx.Provider value={d}>
      <Layout.Provider value={layout}>
        <div className={ui.root} ref={rootRef}>{children}</div>
      </Layout.Provider>
    </Ctx.Provider>
  );
}

/* ---- the path row ---------------------------------------------------------- */

function Toolbar({ children }) {
  return <div className={ui.toolbar}>{children}</div>;
}

function RailToggle() {
  const { railOpen, setRail } = useLayout();
  return (
    <button type="button" className={ui.railToggle} aria-pressed={railOpen} aria-label={railOpen ? 'Hide side list' : 'Show side list'} title={railOpen ? 'Hide list' : 'Show list'} onClick={() => setRail(!railOpen)}>
      {icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />{railOpen ? <path d="M15 10l-2 2 2 2" /> : <path d="M13 10l2 2-2 2" />}</>, 17)}
    </button>
  );
}

/* `after`: something right after the last crumb. `lead(root)`: draw the
   first place your way (Primary's "All teams ▾" switch) -- given the top
   crumb when the path shows it, else null, and drawn before the rest. */
function Crumbs({ after = null, lead = null }) {
  const d = useDrillContext();
  const top = d.crumbs[0]?.key === '/' ? d.crumbs[0] : null;
  const list = lead && top ? d.crumbs.slice(1) : d.crumbs;
  const here = top && list.length === 0;
  return (
    <nav className={ui.crumbs} aria-label="Path">
      {lead && lead(top, here)}
      {lead && top && list.length > 0 && <span className={ui.crumbSep} aria-hidden="true"><Arrow /></span>}
      {list.map((c, i) => (i < list.length - 1
        ? <button type="button" key={c.key} className={ui.crumb} onClick={c.onClick}>{c.label}<Arrow /></button>
        : <span key={c.key} className={ui.crumbHere} aria-current="page">{c.label}</span>))}
      {after}
    </nav>
  );
}

function Refresh() {
  const d = useDrillContext();
  const time = d.stamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return (
    <button type="button" className={ui.refresh} onClick={d.refresh} aria-label="Refresh" title={`Updated ${time}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-spin={d.busy ? '1' : '0'}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>
      <span>{time}</span>
    </button>
  );
}

/* Without children: toggle · path · refresh. It stays pinned under the page
   header while the page scrolls (the user, 15 Dec 2026); its height goes on
   the root as --dr-path-h so the side bar and the mini bar pin under it. */
function Path({ children }) {
  const ref = useRef(null);
  // The parent, not rootRef: a child's layout effect runs before the
  // parent's ref is attached, so rootRef is still empty on the first pass.
  useLayoutEffect(() => {
    const el = ref.current, root = el?.parentElement;
    if (!el || !root) return undefined;
    const put = () => root.style.setProperty('--dr-path-h', `${Math.round(el.getBoundingClientRect().height)}px`);
    put();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(put);
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--dr-path-h'); };
  }, []);
  return <div className={ui.pathRow} ref={ref}>{children ?? <><RailToggle /><Crumbs /><Refresh /></>}</div>;
}

/* ---- side bar + list ----------------------------------------------------- */

function Body({ children }) {
  const { railOpen, setRail } = useLayout();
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
  return <div className={ui.body} data-rail={railOpen ? '1' : '0'} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>{children}</div>;
}

/* The side bar's height: from under the pinned page header to the bottom of
   whatever actually scrolls (the app body on a phone, the window on a
   desktop), so it scrolls on its own and never runs under the bottom bar. */
function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}
function useRailHeight(ref, dep) {
  const [h, setH] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return undefined;
    const calc = () => {
      const sc = scrollParent(el);
      const top = sc ? sc.getBoundingClientRect().top : 0;
      const bottom = sc ? Math.min(sc.getBoundingClientRect().bottom, window.innerHeight) : window.innerHeight;
      const cs = getComputedStyle(el);
    const head = (parseFloat(cs.getPropertyValue('--sp-header-h')) || 0) + (parseFloat(cs.getPropertyValue('--dr-path-h')) || 0);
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

const initialsOf = (s) => String(s || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '·';
const defaultTop = (top) => (
  <>
    <span className={ui.railAll}>{top.short || 'All'}<span className={ui.railCount}>{top.count}</span></span>
    <span className={ui.railName}>{top.label}</span>
    <span className={ui.railVal} style={{ color: top.color }}>{top.value}</span>
  </>
);
const defaultItem = (it) => (
  <>
    <span className={ui.av} style={{ background: it.avatar?.[0], color: it.avatar?.[1] }}>{it.initials || initialsOf(it.label)}</span>
    <span className={ui.railName}>{it.label}</span>
    <span className={ui.railVal} style={{ color: it.color }}>{it.value}</span>
  </>
);

/* `item(row)` / `top(row)` draw a row's inside your way; the button, its
   tap and its selected look stay. */
function Rail({ item = defaultItem, top = defaultTop }) {
  const d = useDrillContext();
  const { rootRef } = useLayout();
  const height = useRailHeight(rootRef, `${d.level.id}|${d.status}`);
  const { top: t, items, label } = d.rail;
  return (
    <nav className={ui.rail} aria-label={label} style={height ? { height } : undefined}>
      <button type="button" className={ui.railTop} aria-pressed={t.on} onClick={t.onClick}>{top(t)}</button>
      {items.map((it) => (
        <button type="button" key={it.key} className={ui.railItem} aria-pressed={it.on} aria-label={`${it.label}, ${it.value}. Open.`} onClick={it.onClick}>{item(it)}</button>
      ))}
    </nav>
  );
}

/* A page's own code (a card, a summary) that throws shows this instead of
   taking the whole app down; Retry draws it again. */
class Guard extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) { console.error('Drill: a card or summary failed', error, info?.componentStack); this.props.onError?.(error); }
  componentDidUpdate(prev) { if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={ui.errorBox}>
        <p>{this.props.text}</p>
        <button type="button" className={ui.openBtn} onClick={() => this.setState({ failed: false })}>Retry</button>
      </div>
    );
  }
}

const Skeletons = () => (
  <>
    <div className={ui.skel} style={{ height: 230 }} />
    <div className={ui.skel} />
    <div className={ui.skel} />
  </>
);

/* The list side. Children show once the page is in; `loading` / `error`
   replace the default skeleton / error box. */
function Main({ children, loading, error }) {
  const d = useDrillContext();
  const { errorText, onError } = useLayout();
  let body;
  if (d.status === 'error') {
    body = error ?? (
      <div className={ui.errorBox}>
        <p>{errorText}</p>
        <button type="button" className={ui.openBtn} onClick={d.refresh}>Retry</button>
      </div>
    );
  } else if (d.status === 'loading') body = loading ?? <Skeletons />;
  else body = children;
  return (
    <main className={ui.main}>
      <Guard text={errorText} resetKey={`${d.path.join('|')}|${d.stamp.getTime()}`} onError={onError}>{body}</Guard>
    </main>
  );
}

/* ---- inside the list side ---------------------------------------------------- */

/* Shown once the summary has scrolled under the header. */
function useScrolledPast(el, dep) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!el || typeof IntersectionObserver === 'undefined') { setPast(false); return undefined; }
    const cs = getComputedStyle(el);
    const head = (parseFloat(cs.getPropertyValue('--sp-header-h')) || 0) + (parseFloat(cs.getPropertyValue('--dr-path-h')) || 0);
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < head + 10), { rootMargin: `-${Math.round(head)}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [el, dep]);
  return past;
}

function Mini() {
  const d = useDrillContext();
  const { sumEl } = useLayout();
  const past = useScrolledPast(sumEl, `${d.path.join('|')}|${d.status}`);
  const m = d.mini;
  return (
    <div className={ui.miniWrap}>
      {past && m && (
        <button type="button" className={ui.mini} onClick={() => sumEl?.scrollIntoView({ block: 'center', behavior: 'smooth' })} aria-label="Back to top">
          <span className={ui.miniName}>{m.name}</span>
          <b style={m.valueColor ? { color: m.valueColor } : undefined}>{m.value}</b>
          {m.pct && <span className={ui.miniPct} style={{ color: m.pctColor }}>{m.pct}</span>}
          {m.extra && <span className={ui.miniFc}>{m.extra}</span>}
        </button>
      )}
    </div>
  );
}

function Title() {
  const d = useDrillContext();
  return d.title ? <div className={ui.headRow}><h2 className={ui.h2}>{d.title}</h2></div> : null;
}

/* The level's summary; Drill.Mini watches it. */
function Summary() {
  const d = useDrillContext();
  const { setSumEl } = useLayout();
  return d.summary ? <div ref={setSumEl}>{d.summary}</div> : null;
}

function Sort() {
  const d = useDrillContext();
  if (!d.sort) return null;
  return (
    <button type="button" className={`${ui.chip} ${ui.sortChip}`} onClick={d.sort.next} aria-label={`Sorted ${d.sort.label}. Change.`}>
      {icon(<><path d="M3 6h13" /><path d="M3 12h9" /><path d="M3 18h5" /><path d="M18 9v12" /><path d="M15 18l3 3 3-3" /></>, 14)}
      {d.sort.label}
    </button>
  );
}

/* Filter chips; the sort chip at the end unless sort={false}. */
function Chips({ sort = true }) {
  const d = useDrillContext();
  if (!d.chips.length) return null;
  return (
    <div className={ui.chips} role="group" aria-label="Show">
      {d.chips.map((c) => (
        <button type="button" key={c.key} className={ui.chip} aria-pressed={d.chip === c.key} onClick={() => d.setChip(c.key)}>
          {c.label}<b>{c.count}</b>
        </button>
      ))}
      {sort && <Sort />}
    </div>
  );
}

function Callout() {
  return useDrillContext().callout;
}

function Search({ placeholder = 'Search' }) {
  const d = useDrillContext();
  if (!d.search) return null;
  return (
    <label className={ui.search}>
      {icon(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>)}
      <input type="search" value={d.search.value} onChange={(e) => d.search.onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  );
}

/* One card. Memoised: typing in search or opening another card does not
   redraw it -- only its own kid, its own open state or the page do. */
const CardSlot = memo(function CardSlot({ render, kid, k, open, toggle, ctx }) {
  const onToggle = useCallback(() => toggle(k), [toggle, k]);
  return render(kid, { ...ctx, open, toggle: onToggle });
});

/* The cards, from the level's `card`. `empty` replaces the level's text. */
function List({ empty }) {
  const d = useDrillContext();
  if (!d.list.length) {
    const text = empty ?? d.empty;
    return text ? <p className={ui.empty}>{text}</p> : null;
  }
  return (
    <div className={ui.list}>
      {d.list.map((kid) => {
        const k = d.kidKey(kid);
        return (
          <div key={k} className={ui.slot} data-drill-key={k}>
            <CardSlot k={k} kid={kid} render={d.level.card} open={!!d.open[k]} toggle={d.toggle} ctx={d.ctx} />
          </div>
        );
      })}
    </div>
  );
}

Object.assign(Drill, { Toolbar, Path, RailToggle, Crumbs, Refresh, Body, Rail, Main, Mini, Title, Summary, Chips, Sort, Callout, Search, List });
