"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Router from "next/router";
import { Sheet, useRetained } from "@/design-system";
import { buildView, healthPanel, leavePanel, primaryPanel, repsPanel, secondaryPanel, supportPanel, updatedLabel, visitPanel } from "./model";
import { SAMPLE } from "./sampleData";
import { useOverviewData } from "./data/useOverviewData";
import { useReviewSection } from "./data/useReviewSection";
import { ReviewRow } from "./ReviewRow";
import ClaimsStrip from "../expense-claims/ClaimsStrip";
import { StockistTag } from "../own-stockists";

/* Home overview -- the "Elbrit Home" design below the entry rings.
 *
 * Desktop opens on a command board: Primary on the left (achievement vs pace,
 * Sales / Returns / Offers, the units furthest behind), Visit, Secondary and
 * Support on the right, and a "Needs your attention" strip. A phone gets the
 * same four as a swipe deck. Below: Field activity, Team ranking, Sell-through
 * and Support value rails. Tiles open a detail panel (a dialog on desktop, a
 * bottom sheet on a phone); "See all" and "Open" report through onOpen.
 *
 * There is no period picker: each section shows this month to date, or last
 * month when this one has nothing yet. Units are departments for a token
 * that sees several, HQs for one that sees a single department.
 *
 *   onOpen(section, hq)   section = primary | secondary | visit | support
 *
 * Report: one Review Report card, first row -- the person's last full month
 * of Target, Primary and Secondary from the Review Report page (achievement,
 * YTD, growth, primary : secondary). The card opens reviewPath (/review-report).
 *
 * Each section also has its own event -- onOpenPrimary, onOpenSecondary,
 * onOpenVisit, onOpenSupport -- for a Studio "Go to page" action. When a
 * section's event is wired, that action is the navigation; when it is not,
 * "See all" / "Open" go to the section's path (primaryPath ...
 * supportPath, /home/<section> by default) by themselves. */

const FONT_HREF = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap";

/* Inline styles win over classes, so hover rules need !important. Hover is
   gated to real pointers so a tap on a phone doesn't leave a tile lifted. */
const CSS = `
.ho-root{font-family:Inter,system-ui,sans-serif;color:#0b1220;-webkit-font-smoothing:antialiased;box-sizing:border-box}
.ho-root *,.ho-root *::before,.ho-root *::after{box-sizing:border-box}
.ho-root button{font-family:inherit;color:inherit;margin:0}
.ho-root button:focus-visible{outline:2px solid #2563eb;outline-offset:3px}
.ho-root .ho-rail{scrollbar-width:none}
.ho-root .ho-rail::-webkit-scrollbar{display:none}
@keyframes ho-pulse{0%,100%{opacity:1}50%{opacity:.5}}
@media (hover:hover) and (pointer:fine){
.ho-root .ho-tile:hover{transform:translateY(-3px)!important;box-shadow:0 0 0 1px #d0d5dd,0 14px 28px -16px rgba(16,24,40,.35)!important}
.ho-root .ho-link:hover{background:#eef3fe!important}
.ho-root .ho-ghost:hover{background:#f7f8fa!important}
.ho-root .ho-cta:hover{background:#1d4ed8!important}
.ho-root .ho-row:hover{background:#fafbfc!important}
}
.ho-root .ho-cta:active{transform:scale(.98)}
.ho-root .ho-tn{position:relative;min-width:0}
.ho-root .ho-tn__head{position:relative;display:flex;align-items:flex-start;gap:8px;width:100%;padding:10px 0;border:0;background:none;text-align:left;border-radius:8px}
.ho-root button.ho-tn__head{cursor:pointer}
.ho-root .ho-tn__mk{flex:none;width:16px;color:#0958d9;font-size:12px;line-height:20px;text-align:center}
.ho-root .ho-tn__kids{margin-left:8px;padding-left:6px;border-left:1px solid #e4e7ec}
.ho-root .ho-tn__head[aria-expanded=true]::after{content:"";position:absolute;top:20px;bottom:0;left:8px;border-left:1px solid #e4e7ec}
.ho-root .ho-tn__kids>.ho-tn::before{content:"";position:absolute;top:20px;left:-6px;width:14px;border-top:1px solid #e4e7ec}
.ho-root .ho-tn__kids>.ho-tn:last-child::after{content:"";position:absolute;top:21px;bottom:0;left:-7px;width:1px;background:#fff}
@media (hover:hover) and (pointer:fine){.ho-root button.ho-tn__head:hover{background:rgba(15,135,249,.05)}}
@media (prefers-reduced-motion:reduce){.ho-root *{transition:none!important}}`;

function useContainerWidth(ref) {
  const [w, setW] = useState(1024);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    setW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

const Chevron = ({ d = "M9 6l6 6-6 6", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);
const Arrow = () => <Chevron d="M5 12h14M13 6l6 6-6 6" size={17} />;

const eyebrow = { fontSize: 12, fontWeight: 600, letterSpacing: ".1em", textTransform: "uppercase", color: "#8a93a3" };
export const tabNum = { fontVariantNumeric: "tabular-nums" };
export const ell = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
export const track = (h) => ({ height: h, borderRadius: 99, background: "#eef1f5", overflow: "hidden" });
export const fill = (w, c = "#2563eb") => ({ display: "block", height: "100%", width: w, background: c, borderRadius: 99 });
const circleBtn = { width: 34, height: 34, borderRadius: "50%", border: "1px solid #e4e7ec", background: "#fff", cursor: "pointer", display: "grid", placeItems: "center", color: "#475467" };
const board = { background: "#fff", borderRadius: 16, boxShadow: "0 0 0 1px #e4e7ec,0 12px 28px -24px rgba(16,24,40,.35)" };

export function Tile({ width, onClick, style, children, label }) {
  return (
    <button type="button" className="ho-tile" onClick={onClick} aria-label={label} style={{
      flex: "none", width, scrollSnapAlign: "start", display: "flex", flexDirection: "column", gap: 12, padding: 18,
      borderRadius: 14, border: 0, background: "#fff", boxShadow: "0 0 0 1px #e4e7ec", textAlign: "left", cursor: "pointer",
      transition: "transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s", ...style,
    }}>
      {children}
    </button>
  );
}

export function Row({ L, kicker, dot, title, onSeeAll, arrows, railRef, children, footer, alignStart }) {
  const scroll = (d) => {
    const el = railRef?.current;
    if (el) el.scrollBy({ left: d * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, padding: `0 ${L.pad}` }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...eyebrow, display: "flex", alignItems: "center", gap: 7 }}>
            {dot && <span style={{ width: 6, height: 6, borderRadius: "50%", background: dot }} />}
            {kicker}
          </div>
          <h2 style={{ margin: "3px 0 0", fontSize: L.rowTitle, fontWeight: 700, letterSpacing: "-0.02em" }}>{title}</h2>
        </div>
        <div style={{ flex: 1 }} />
        {onSeeAll && (
          <button type="button" className="ho-link" onClick={onSeeAll} style={{ display: "flex", alignItems: "center", gap: 4, height: 34, padding: "0 6px 0 10px", borderRadius: 8, border: 0, background: "transparent", color: "#1d4ed8", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            See all<Chevron />
          </button>
        )}
        {arrows && (
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" aria-label="Scroll left" className="ho-ghost" onClick={() => scroll(-1)} style={circleBtn}><Chevron d="M15 6l-6 6 6 6" size={15} /></button>
            <button type="button" aria-label="Scroll right" className="ho-ghost" onClick={() => scroll(1)} style={circleBtn}><Chevron size={15} /></button>
          </div>
        )}
      </div>
      <div ref={railRef} className="ho-rail" style={{ display: "flex", alignItems: alignStart ? "flex-start" : "stretch", gap: L.tileGap, overflowX: "auto", scrollSnapType: "x mandatory", padding: `8px ${L.pad} 12px`, scrollPadding: `0 ${L.pad}` }}>
        {children}
      </div>
      {footer}
    </section>
  );
}

function Chip({ t, fg, bg }) {
  return <span style={{ flex: "none", fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 99, background: bg, color: fg }}>{t}</span>;
}
/* wrap: the chip drops under the kicker when both do not fit, rather than
   the kicker being cut to "DOCTOR SUPPORT · J" -- the narrow side cards. */
function Kicker({ dot, text, children, wrap }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: wrap ? "4px 10px" : 10, minWidth: 0, flexWrap: wrap ? "wrap" : "nowrap" }}>
      <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "#5b6576", ...(wrap ? { whiteSpace: "nowrap" } : ell) }}>
        <span style={{ flex: "none", width: 6, height: 6, borderRadius: "50%", background: dot }} />{text}
      </span>
      {children}
    </div>
  );
}
function OpenLink({ onClick }) {
  return (
    <button type="button" className="ho-link" onClick={onClick} style={{ flex: "none", display: "flex", alignItems: "center", gap: 3, height: 28, padding: "0 6px 0 10px", borderRadius: 8, border: 0, background: "transparent", color: "#1d4ed8", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
      Open<Chevron size={15} />
    </button>
  );
}

/* ---------------- Command board (desktop) ---------------- */

function PrimaryCard({ P, open, pop }) {
  const c = P.card;
  return (
    <div style={{ ...board, display: "flex", flexDirection: "column", gap: 18, padding: "22px 24px", minWidth: 0 }}>
      <Kicker dot="#d97706" text={c.kicker}>
        <Chip t={c.verdict} fg={c.vFg} bg={c.vBg} /><span style={{ flex: 1 }} /><OpenLink onClick={() => open("primary")} />
      </Kicker>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "12px 28px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}><span style={{ fontSize: 60, fontWeight: 700, letterSpacing: "-0.045em", lineHeight: 0.9, ...tabNum }}>{c.pct}</span><span style={{ fontSize: 15, color: "#5b6576" }}>of target</span></div>
        <div style={{ fontSize: 14, color: "#475467", paddingBottom: 4 }}><b style={{ color: "#0b1220" }}>{c.ach}</b> booked of {c.tgt}</div>
        {c.today && (
          <button type="button" onClick={() => pop({ mode: "pri", k: null })} style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "7px 12px", borderRadius: 10, border: 0, background: "#eef3fe", marginBottom: 2, cursor: "pointer" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "#1d4ed8" }}>{c.todayLbl}</span><b style={{ fontSize: 17, letterSpacing: "-0.01em", ...tabNum }}>{c.today}</b><span style={{ fontSize: 12, color: "#5b6576" }}>{c.todaySub}</span>
          </button>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ position: "relative", height: 14, borderRadius: 99, background: "#eef1f5" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: c.w, borderRadius: 99, background: c.barC }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12, color: "#5b6576" }}>
          <span>₹0</span><b style={{ color: "#0b1220", fontWeight: 600 }}>{c.toGo}</b><span>Target {c.tgt}</span>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 1, borderRadius: 12, overflow: "hidden", background: "#eef0f3", boxShadow: "0 0 0 1px #eef0f3" }}>
        {c.tot.map((k) => (
          <div key={k.l} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "12px 14px", background: k.bg, boxShadow: `inset 3px 0 0 ${k.c}`, minWidth: 0 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: k.c }}>{k.l}</span>
            <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", color: k.c, ...tabNum, ...ell }}>{k.v}</span>
            <span style={{ fontSize: 11, color: "#5b6576" }}>{k.s}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}><span style={{ fontSize: 13, fontWeight: 600 }}>{c.lagT}</span><span style={{ fontSize: 11, color: "#8a93a3" }}>% of target</span></div>
        {c.lag.map((t) => (
          <button key={t.key} type="button" className="ho-row" onClick={() => pop({ mode: "pri", k: t.key })} style={{ display: "grid", gridTemplateColumns: "minmax(0,1.1fr) minmax(0,1.4fr) 54px", gap: 12, alignItems: "center", padding: "7px 0", border: 0, borderTop: "1px solid #f2f4f7", background: "transparent", textAlign: "left", cursor: "pointer" }}>
            <span style={{ fontSize: 13, fontWeight: 500, ...ell }}>{t.short}</span>
            <span style={{ position: "relative", height: 6, borderRadius: 99, background: "#eef1f5" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: t.w, borderRadius: 99, background: t.bar }} /></span>
            <span style={{ fontSize: 13, fontWeight: 600, textAlign: "right", color: t.fg, ...tabNum }}>{t.pctTxt}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function MiniCard({ dot, card, onOpen, children }) {
  return (
    <div style={{ ...board, display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,150px)", gap: 16, alignItems: "center", padding: "16px 18px" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
        <Kicker dot={dot} text={card.kicker} wrap><Chip t={card.verdict} fg={card.vFg} bg={card.vBg} /></Kicker>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}><span style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.05, ...tabNum }}>{card.big}</span><span style={{ fontSize: 13, color: "#5b6576" }}>{card.sub}</span></div>
        <div style={{ fontSize: 12, color: "#475467", textWrap: "pretty" }}>{card.note}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 6, minWidth: 0 }}>
        {children}
        <div style={{ display: "flex", justifyContent: "flex-end" }}><OpenLink onClick={onOpen} /></div>
      </div>
    </div>
  );
}
const MiniBars = ({ bars }) => (
  <div style={{ height: 56, display: "flex", alignItems: "flex-end", gap: 4, borderBottom: "1px solid #e4e7ec" }}>
    {bars.map((b, i) => <span key={i} style={{ flex: 1, height: b.h, background: b.c, borderRadius: "3px 3px 0 0" }} />)}
  </div>
);

function CommandBoard({ L, view, open, pop }) {
  const { P, V, S, U, HA } = view;
  return (
    <>
      <div style={{ margin: `16px ${L.pad} 0`, display: "grid", gridTemplateColumns: L.cmdCols, gap: 12 }}>
        {P ? <PrimaryCard P={P} open={open} pop={pop} /> : <div />}
        <div style={{ display: "grid", gridTemplateRows: "repeat(3,auto)", gap: 12, minWidth: 0 }}>
          {V && <MiniCard dot="#16a34a" card={V.card} onOpen={() => open("visit")}><MiniBars bars={V.card.bars} /></MiniCard>}
          {S && (
            <MiniCard dot="#2563eb" card={S.card} onOpen={() => open("secondary")}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", height: 12, borderRadius: 99, overflow: "hidden", gap: 2 }}><span style={{ width: S.card.soldW, background: "#2563eb" }} /><span style={{ flex: 1, background: "#dbe5f7" }} /></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#5b6576" }}><span>{S.card.barL || "Sold"}</span><span>{S.card.barR || "Closing"}</span></div>
              </div>
            </MiniCard>
          )}
          {U && <MiniCard dot="#2563eb" card={U.card} onOpen={() => open("support")}><MiniBars bars={U.card.bars} /></MiniCard>}
        </div>
      </div>
      {HA.length > 0 && (
        <div style={{ margin: `12px ${L.pad} 0`, ...board, display: "flex", alignItems: "stretch", flexWrap: "wrap" }}>
          <div style={{ flex: "none", display: "flex", flexDirection: "column", justifyContent: "center", gap: 2, padding: "14px 20px", borderRight: "1px solid #eef0f3" }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>Needs your attention</span><span style={{ fontSize: 11, color: "#8a93a3" }}>{HA.length} {HA.length === 1 ? "item" : "items"}</span>
          </div>
          {HA.map((a) => (
            <button key={a.t} type="button" className="ho-row" onClick={() => pop(a.act)} style={{ flex: "1 1 200px", minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", border: 0, borderRight: "1px solid #eef0f3", background: "transparent", textAlign: "left", cursor: "pointer" }}>
              <span style={{ flex: "none", width: 8, height: 8, borderRadius: "50%", background: a.c }} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}><span style={{ fontSize: 13, fontWeight: 600, ...ell }}>{a.t}</span><span style={{ fontSize: 12, color: "#5b6576", ...ell }}>{a.s}</span></span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/* ---------------- Phone swipe deck ---------------- */

function MobileCard({ s, pace, open }) {
  return (
    <div style={{ flex: "none", width: "88%", scrollSnapAlign: "start", borderRadius: 18, background: "#fff", boxShadow: "0 0 0 1px #e4e7ec,0 8px 20px -14px rgba(16,24,40,.3)", display: "flex", flexDirection: "column", gap: 12, padding: 16 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, letterSpacing: ".1em", textTransform: "uppercase", color: "#5b6576" }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot }} />{s.kicker}
      </span>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: s.title.length > 10 ? 30 : 40, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1, ...tabNum }}>{s.title}</span>
        <span style={{ fontSize: 14, color: "#5b6576" }}>{s.sub}</span>
      </div>
      <div style={{ height: 52, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        {s.isRing ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 4 }}>
            <div style={{ position: "relative", height: 10, borderRadius: 99, background: "#eef1f5" }}>
              <div style={{ position: "absolute", inset: "0 auto 0 0", width: s.w, borderRadius: 99, background: s.barC || "#2563eb" }} />
              {pace && <div style={{ position: "absolute", left: pace.pct, top: -5, bottom: -5, width: 2, background: "#0b1220" }} />}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#5b6576" }}><span>{s.ringA}</span><span>{pace ? "Pace " + pace.txt : s.ringB}</span></div>
          </div>
        ) : (
          <div style={{ height: 52, display: "flex", alignItems: "flex-end", gap: 6, borderBottom: "1px solid #e4e7ec" }}>
            {s.bars.map((b, i) => (
              <div key={i} style={{ flex: 1, height: "100%", position: "relative" }}>
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: b.gh, borderRadius: "5px 5px 0 0", background: "#eef1f5", border: b.gb || 0, borderBottom: 0 }} />
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: b.h, borderRadius: "5px 5px 0 0", background: b.c }} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {s.mstats.map((m) => (
          <div key={m.l} style={{ display: "flex", flexDirection: "column", gap: 1, padding: "10px 12px", borderRadius: 10, background: "#f7f8fa", minWidth: 0 }}>
            <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.01em", color: m.c || "#0b1220", ...tabNum, ...ell }}>{m.v}</span>
            <span style={{ fontSize: 11, color: "#5b6576" }}>{m.l}</span>
          </div>
        ))}
      </div>
      <button type="button" className="ho-cta" onClick={() => open(s.key)} style={{ marginTop: "auto", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 46, borderRadius: 12, border: 0, background: "#2563eb", color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
        Open {s.name}<Arrow />
      </button>
    </div>
  );
}

/* The swipe deck: Visit first, Support last. It moves only when swiped or
   when a dot is tapped -- no timer, no wrap back to the start. */
function MobileHero({ slides, pace, open }) {
  const railRef = useRef(null);
  const [cur, setCur] = useState(0);
  const n = slides.length;
  const at = Math.min(cur, Math.max(0, n - 1)); // slides can arrive after a dot was picked

  const step = () => {
    const el = railRef.current, c = el?.firstElementChild;
    return c ? c.offsetWidth + 12 : el?.clientWidth || 1;
  };
  const goTo = (i) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollTo({ left: i * step(), behavior: "smooth" });
    setCur(i);
  };
  const onScroll = (e) => {
    const i = Math.max(0, Math.min(n - 1, Math.round(e.currentTarget.scrollLeft / step())));
    if (i !== cur) setCur(i);
  };

  return (
    <section aria-label="Highlights" aria-roledescription="carousel" style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 14 }}>
      <div ref={railRef} className="ho-rail" onScroll={onScroll}
        style={{ display: "flex", alignItems: "stretch", gap: 12, overflowX: "auto", scrollSnapType: "x mandatory", padding: "0 16px 4px", scrollPadding: "0 16px" }}>
        {slides.map((s) => <MobileCard key={s.key} s={s} pace={pace} open={open} />)}
      </div>
      {n > 1 && (
        <div style={{ display: "flex", justifyContent: "center" }}>
          {slides.map((s, i) => (
            <button key={s.key} type="button" aria-label={"Show " + s.name} aria-current={i === at} onClick={() => goTo(i)}
              style={{ border: 0, background: "none", padding: "8px 3px", cursor: "pointer", display: "grid", placeItems: "center" }}>
              <span style={{ display: "block", width: i === at ? 20 : 6, height: 6, borderRadius: 3, background: i === at ? "#2563eb" : "#d0d5dd", transition: "width .3s,background .3s" }} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------------- Rails ---------------- */

function VisitRow({ L, view, open, pop }) {
  const { V, kind } = view;
  const between = { justifyContent: "space-between" };
  return (
    <Row L={L} kicker={V.kicker} dot={V.live ? "#16a34a" : null} title="Field activity" onSeeAll={() => open("visit")}>
      {/* The row total goes where "See all" goes, not to a panel. */}
      <Tile width={L.wideW} onClick={() => open("visit")}>
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>Visits by hour</span>
          <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{V.done}<span style={{ fontSize: 13, fontWeight: 500, color: "#8a93a3" }}> / {V.plan}</span></span>
        </span>
        <span style={{ height: 100, display: "flex", alignItems: "flex-end", gap: 6, borderBottom: "1px solid #e4e7ec" }}>
          {V.allHours.map((h, i) => (
            <span key={i} style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 2 }}>
              <span style={{ height: h.fH, background: "#dc2626", borderRadius: "3px 3px 0 0" }} />
              <span style={{ height: h.gH, background: "#16a34a", borderRadius: h.gR }} />
            </span>
          ))}
        </span>
        <span style={{ display: "flex", gap: 12, fontSize: 12, color: "#5b6576" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: "#16a34a" }} />Geo {V.geoT}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: "#dc2626" }} />Force {V.forceT}</span>
          <span style={{ marginLeft: "auto", color: "#8a93a3" }}>{V.range}</span>
        </span>
      </Tile>
      {V.reps && (
        <Tile width={L.posterW} onClick={() => pop({ mode: "reps", f: "not" })} style={between}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>Reps reported</span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1 }}>{V.reps.reported}</span>
            <span style={{ fontSize: 13, color: "#8a93a3" }}>of {V.reps.total}</span>
          </span>
          <span style={{ display: "flex", height: 6, borderRadius: 99, overflow: "hidden", gap: 2, background: "#eef1f5" }}>
            <span style={{ width: V.repsW.rep, background: "#16a34a" }} /><span style={{ width: V.repsW.not, background: "#dc2626" }} /><span style={{ width: V.repsW.hol, background: "#9e2692" }} /><span style={{ width: V.repsW.away, background: "#1d4ed8" }} />
          </span>
          <span style={{ fontSize: 12, color: "#5b6576" }}>{V.repsW.notN} not yet{V.repsW.holN ? ` · ${V.repsW.holN} on holiday` : ""}{V.repsW.awayN ? ` · ${V.repsW.awayN} on leave / other work` : ""} · {V.reps.vacant} vacant</span>
        </Tile>
      )}
      {V.leave && (
        <Tile width={L.posterW} onClick={() => pop({ mode: "leave" })} style={between} label={(V.live ? "Today's leaves" : "On leave") + ": " + V.leave.n}>
          <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#b54708" }} />
            <span style={{ fontSize: 14, fontWeight: 600 }}>{V.live ? "Today's leaves" : "On leave"}</span>
          </span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1, color: V.leave.n ? "#b54708" : "#0b1220" }}>{V.leave.n}</span>
            <span style={{ fontSize: 13, color: "#8a93a3" }}>of {V.reps.total}</span>
          </span>
          <span style={track(6)}><span style={fill(pct100(V.leave.n, V.reps.total), "#b54708")} /></span>
          <span style={{ fontSize: 12, color: "#5b6576" }}>{V.leave.n ? `Across ${V.leave.teams} ${V.leave.teams === 1 ? kind : view.kinds} · tap to see who` : "No one on leave" + (V.live ? " today" : "")}</span>
        </Tile>
      )}
      {V.units.map((h) => (
        <Tile key={h.key} width={L.posterW} onClick={() => pop({ mode: "visit", u: h.key, f: "all" })} style={between}>
          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{h.short}</span>
            <span style={{ fontSize: 11, color: "#8a93a3", flex: "none" }}>{kind}</span>
          </span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
            <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1 }}>{h.done}</span>
            <span style={{ fontSize: 13, color: "#8a93a3" }}>/ {h.plan} visits</span>
          </span>
          <span style={track(6)}><span style={fill(h.w)} /></span>
          <span style={{ fontSize: 12, color: "#5b6576" }}>{h.pending} pending · {h.forceN} force</span>
        </Tile>
      ))}
    </Row>
  );
}

function PrimaryRow({ L, view, open, pop, railRef }) {
  const { P, TD } = view;
  return (
    <Row L={L} kicker={"Primary · " + (P.period.label || "")} title="Team ranking" onSeeAll={() => open("primary")} arrows={L.isDesk} railRef={railRef}>
      {TD && (
        <Tile width={L.wideW} onClick={() => pop({ mode: "pri", k: null })}>
          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{TD.title}</span>
              <span style={{ fontSize: 12, color: "#5b6576" }}>{TD.count} · {TD.by}</span>
            </span>
            <span style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", ...tabNum }}>{TD.total}</span>
          </span>
          <span style={{ display: "flex", flexDirection: "column" }}>
            {TD.top.map((i) => (
              <span key={i.key} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 10px", alignItems: "center", padding: "7px 0", borderTop: "1px solid #f2f4f7" }}>
                <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 13, fontWeight: 500, ...ell }}>{i.name}</span><span style={{ fontSize: 11, color: "#8a93a3" }}>{i.nS}</span></span>
                <span style={{ fontSize: 13, fontWeight: 600, ...tabNum }}>{i.v}</span>
                <span style={{ gridColumn: "1/-1", ...track(3) }}><span style={{ ...fill(i.w, "#93b4f5") }} /></span>
              </span>
            ))}
          </span>
        </Tile>
      )}
      {/* The Sell-through card's shape, on target vs Inc. Primary: the bar and
          the percentage take the unit's band colour. */}
      {P.tiles.map((t) => (
        <Tile key={t.key ?? "all"} width={L.landW} onClick={() => (t.all ? open("primary") : pop({ mode: "pri", k: t.key }))} style={{ boxShadow: t.all ? "0 0 0 1.5px #2563eb" : "0 0 0 1px #e4e7ec" }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{t.all ? t.name : t.short}</span>
            <span style={{ fontSize: 12, color: "#8a93a3", whiteSpace: "nowrap" }}>Target {t.tgtC}</span>
          </span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.035em", lineHeight: 1, color: t.dot, ...tabNum }}>{t.pctTxt}</span>
            <span style={{ fontSize: 13, color: "#5b6576" }}>achieved</span>
          </span>
          <span style={track(6)}><span style={fill(t.w, t.dot)} /></span>
          {/* This unit's own invoicing for the day -- the department's on a
              department card, the HQ's on an HQ card -- in the command card's
              Today chip. "Yesterday" / the latest day when today has none. */}
          {t.todayC != null && (
            <span style={{ alignSelf: "flex-start", display: "flex", alignItems: "baseline", gap: 7, padding: "6px 10px", borderRadius: 10, background: "#eef3fe", maxWidth: "100%" }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#1d4ed8" }}>{P.todayLbl}</span>
              <b style={{ fontSize: 15, letterSpacing: "-0.01em", ...tabNum }}>{t.todayC}</b>
              <span style={{ fontSize: 12, color: "#5b6576", whiteSpace: "nowrap" }}>{t.todayN} {t.todayN === 1 ? "invoice" : "invoices"}</span>
            </span>
          )}
          {/* Its top two HQs (teams, on All teams) -- none when the card is an HQ. */}
          {t.hqTop?.length > 0 && (
            <span style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {t.hqTop.map((h) => (
                <span key={h.name} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 70px 48px", gap: 8, alignItems: "center", fontSize: 12 }}>
                  <span style={{ color: "#344054", ...ell }}>{h.name}</span>
                  <span style={track(4)}><span style={fill(h.w, h.c)} /></span>
                  <span style={{ fontWeight: 600, color: h.fg, textAlign: "right", ...tabNum }}>{h.pctTxt}</span>
                </span>
              ))}
            </span>
          )}
          {/* One per line, label left and the full amount right: three full
              rupee amounts side by side do not fit a card, on a phone least.
              Pinned to the bottom: the cards stretch to the row's tallest tile
              (Invoiced today), and the spare height sits above the figures. */}
          <span style={{ display: "flex", flexDirection: "column", marginTop: "auto", ...tabNum }}>
            {t.cells.map((c) => (
              <span key={c.l} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "7px 0", borderTop: "1px solid #f2f4f7" }}>
                <span style={{ fontSize: 12, color: "#5b6576" }}>{c.l}</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: c.c || "#0b1220", whiteSpace: "nowrap" }}>{c.n}</span>
              </span>
            ))}
          </span>
        </Tile>
      ))}
    </Row>
  );
}

function SecondaryRow({ L, view, open, pop }) {
  const { S } = view;
  return (
    <Row L={L} kicker={"Secondary · " + (S.period.label || "")} title="Sell-through by team" onSeeAll={() => open("secondary")}>
      {S.tiles.map((t) => (
        <Tile key={t.key ?? "all"} width={L.landW} onClick={() => (t.all ? open("secondary") : pop({ mode: "sec", k: t.key }))} style={{ boxShadow: t.all ? "0 0 0 1.5px #2563eb" : "0 0 0 1px #e4e7ec" }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{t.name}</span>
            <span style={{ fontSize: 12, color: "#8a93a3", whiteSpace: "nowrap" }}>{t.dist} {t.dist === 1 ? "distributor" : "distributors"}</span>
          </span>
          {/* The growth chip has its own line under the figure: beside it, it
              ran past the tile's edge on a 340px tile. */}
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
            <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.035em", lineHeight: 1, ...tabNum }}>{t.pctTxt}</span>
              <span style={{ fontSize: 13, color: "#5b6576" }}>sold</span>
            </span>
            {t.growth && <span style={{ fontSize: 11.5, fontWeight: 600, padding: "2px 8px", borderRadius: 99, whiteSpace: "nowrap", background: t.growth.bg, color: t.growth.c, ...tabNum }}>{t.growth.t}</span>}
          </span>
          <span style={track(6)}><span style={fill(t.w)} /></span>
          {/* One line per figure: an amount broken mid-number ("₹1,85,88," /
              "010") reads as two numbers. On a desktop tile the three sit side by
              side at 13px, which fits ₹XX,XX,XX,XXX in a third of the tile; on a
              phone's 270px tile a crore figure cannot fit a third, so the
              figures become rows -- label left, amount and Nos right. */}
          {L.isDesk ? (
            <span style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, ...tabNum }}>
              {t.cells.map((c) => (
                <span key={c.l} style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span style={{ fontSize: 11, color: "#8a93a3" }}>{c.l}</span>
                  <span title={c.v} style={{ fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em", ...ell }}>{c.v}</span>
                  <span style={{ fontSize: 11, color: "#5b6576", ...ell }}>{c.n || " "}</span>
                </span>
              ))}
            </span>
          ) : (
            <span style={{ display: "flex", flexDirection: "column", gap: 6, ...tabNum }}>
              {t.cells.map((c) => (
                <span key={c.l} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 11.5, color: "#8a93a3", flex: "none" }}>{c.l}</span>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}>{c.v}</span>
                    {c.n ? <span style={{ fontSize: 11, color: "#5b6576", ...ell }}>{c.n}</span> : null}
                  </span>
                </span>
              ))}
            </span>
          )}
        </Tile>
      ))}
    </Row>
  );
}

function SupportRow({ L, view, open, pop }) {
  const { U } = view;
  return (
    <Row L={L} kicker={U.kicker} title="Support value" onSeeAll={() => open("support")}>
      <Tile width={L.wideW} onClick={() => open("support")}>
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.035em", lineHeight: 1 }}>{U.latest}</span>
            <span style={{ fontSize: 12, color: "#5b6576" }}>{U.latestSub}</span>
          </span>
          {U.dd && <span style={{ fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 99, background: U.dd.bg, color: U.dd.c }}>{U.dd.t}</span>}
        </span>
        <span style={{ height: 84, display: "flex", alignItems: "flex-end", gap: 10, borderBottom: "1px solid #e4e7ec" }}>
          {U.mini.map((m) => <span key={m.l} style={{ flex: 1, height: m.h, background: m.c, borderRadius: "5px 5px 0 0" }} />)}
        </span>
        <span style={{ display: "flex", gap: 10 }}>
          {U.mini.map((m) => <span key={m.l} style={{ flex: 1, textAlign: "center", fontSize: 11, color: m.lc, fontWeight: m.lw }}>{m.l}</span>)}
        </span>
      </Tile>
      {U.cast.map((m) => (
        <Tile key={m.key} width={L.posterW} onClick={() => pop({ mode: "sup", k: m.key })}>
          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ width: 40, height: 40, borderRadius: "50%", background: "#f2f4f7", color: "#344054", display: "grid", placeItems: "center", fontSize: 13, fontWeight: 700 }}>{m.ini}</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#5b6576", background: "#f2f4f7", padding: "2px 8px", borderRadius: 99 }}>{m.role ? m.role + " · " : ""}#{m.rank}</span>
          </span>
          <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3, minHeight: 36 }}>{m.name}</span>
          <span style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{m.vS}</span>
            <span style={track(5)}><span style={fill(m.w)} /></span>
            <span style={{ fontSize: 12, color: "#5b6576" }}>{m.share} of total</span>
          </span>
        </Tile>
      ))}
      {U.docCast.map((d) => (
        <Tile key={"doc" + d.key} width={L.posterW} onClick={() => pop({ mode: "sup", k: "d" + d.key })}>
          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ width: 40, height: 40, borderRadius: "50%", background: "#eef3fe", color: "#1d4ed8", display: "grid", placeItems: "center", fontSize: 13, fontWeight: 700 }}>{d.ini}</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#5b6576", background: "#f2f4f7", padding: "2px 8px", borderRadius: 99 }}>Doctor · #{d.rank}</span>
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minHeight: 36 }}>
            <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3, ...ell }}>{d.name}</span>
            {d.sub && <span style={{ fontSize: 12, color: "#8a93a3", ...ell }}>{d.sub}</span>}
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{d.vS}</span>
            <span style={track(5)}><span style={fill(d.w)} /></span>
            <span style={{ fontSize: 12, color: "#5b6576" }}>{d.share} of total · {d.units} units</span>
          </span>
        </Tile>
      ))}
      {U.health && (
        <Tile width={L.landW} onClick={() => pop({ mode: "health", f: "vac" })} label="Data health: vacant seats and ₹0-rate lines">
          <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600 }}>
            {U.health.issues > 0 && <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 99, background: "#fffaeb", color: "#b54708" }}>{U.health.issues} {U.health.issues === 1 ? "issue" : "issues"}</span>}
            Data health
          </span>
          <span style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em" }}>{U.health.zero}</span><span style={{ fontSize: 12, color: "#5b6576" }}>lines with ₹0 rate</span></span>
            <span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em" }}>{U.health.vacant}</span><span style={{ fontSize: 12, color: "#5b6576" }}>on vacant profiles</span></span>
          </span>
          {U.health.lastImport && <span style={{ fontSize: 12, color: "#8a93a3", marginTop: "auto" }}>Last import {U.health.lastImport}</span>}
        </Tile>
      )}
    </Row>
  );
}

/* ---------------- Detail panel ---------------- */

const filterBtn = (on) => ({ flex: "none", height: 32, padding: "0 12px", borderRadius: 99, border: 0, background: on ? "#0b1220" : "#fff", color: on ? "#fff" : "#344054", boxShadow: on ? "none" : "inset 0 0 0 1px #d0d5dd", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" });
const kpiBox = { display: "flex", flexDirection: "column", gap: 2, padding: "10px 12px", borderRadius: 10, background: "#f7f8fa", minWidth: 0 };
const boxed = { display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, boxShadow: "0 0 0 1px #e4e7ec" };

function Kpis({ kpis }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
      {kpis.map((k) => (
        <div key={k.l} style={kpiBox}>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#5b6576" }}>{k.dot && <span style={{ width: 7, height: 7, borderRadius: 2, background: k.dot }} />}{k.l}</span>
          <span title={String(k.v)} style={{ fontSize: String(k.v).length > 10 ? 15 : 19, fontWeight: 700, letterSpacing: "-0.02em", color: k.c || "#0b1220", ...tabNum, ...ell }}>{k.v}</span>
          {k.s && <span style={{ fontSize: 11, color: "#8a93a3", ...ell }}>{k.s}</span>}
        </div>
      ))}
    </div>
  );
}

/* One table row. A row with `kids` (the invoices under a department or HQ
   in the Invoiced drawer) is a button that opens them underneath:
   customer, invoice number, value. */
function TableRow({ r, gtc }) {
  const [open, setOpen] = useState(false);
  const can = r.kids?.length > 0;
  const Row = can ? "button" : "div";
  return (
    <div style={{ borderTop: "1px solid #f2f4f7" }}>
      <Row {...(can ? { type: "button", "aria-expanded": open, onClick: () => setOpen(!open) } : {})}
        style={{ display: "grid", gridTemplateColumns: gtc, gap: "4px 10px", alignItems: "center", width: "100%", padding: "9px 0", border: 0, background: "transparent", font: "inherit", color: "inherit", textAlign: "left", cursor: can ? "pointer" : "default" }}>
        <span style={{ minWidth: 0, display: "flex", gap: 6 }}>
          {can && <span aria-hidden="true" style={{ flex: "none", width: 10, fontSize: 11, lineHeight: "18px", color: "#5b6576" }}>{open ? "▾" : "▸"}</span>}
          <span style={{ minWidth: 0 }}>
            {r.tag
              ? <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}><span style={{ fontSize: 13, fontWeight: 500, minWidth: 0, ...ell }}>{r.name}</span><StockistTag mine={r.tag === "mine"} /></span>
              : <span style={{ display: "block", fontSize: 13, fontWeight: 500, ...ell }}>{r.name}</span>}
            {r.sub && <span style={{ display: "block", fontSize: 11, color: "#8a93a3", ...ell }}>{r.sub}</span>}
          </span>
        </span>
        {r.cells.map((c, j) => <span key={j} style={{ textAlign: "right", fontSize: 13, fontWeight: c.fw, color: c.c, ...tabNum, whiteSpace: "nowrap" }}>{c.v}</span>)}
        {r.w && <span style={{ gridColumn: "1/-1", ...track(4) }}><span style={{ ...fill(r.w, r.wc), borderRadius: 0 }} /></span>}
      </Row>
      {can && open && (
        <div style={{ margin: "0 0 10px 16px", padding: "2px 0 2px 10px", borderLeft: "2px solid #dbe5f7" }}>
          {r.kids.map((k, i) => (
            <div key={k.sub + i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "7px 0", borderTop: i ? "1px solid #f2f4f7" : 0 }}>
              <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 13, ...ell }}>{k.name}</span><span style={{ display: "block", fontSize: 11, color: "#8a93a3", ...ell }}>{k.sub}</span></span>
              <span style={{ flex: "none", fontSize: 13, fontWeight: 600, ...tabNum }}>{k.v}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DetailBody({ spec }) {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        <Kpis kpis={spec.kpis} />
        {spec.bar && (
          <div style={boxed}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{spec.bar.t}</span>
            <div style={{ position: "relative", height: 10, borderRadius: 99, background: spec.bar.bg || "#eef1f5" }}>
              <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: spec.bar.w, borderRadius: 99, background: spec.bar.c || "#2563eb" }} />
              {spec.bar.mk && <div style={{ position: "absolute", left: spec.bar.mk, top: -4, bottom: -4, width: 2, background: "#0b1220" }} />}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, color: "#5b6576" }}><span>{spec.bar.l}</span><span>{spec.bar.r}</span></div>
          </div>
        )}
        {spec.chart && (
          <div style={boxed}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{spec.chart.t}</span>
            <div style={{ height: 96, display: "flex", alignItems: "flex-end", gap: 8, borderBottom: "1px solid #e4e7ec" }}>
              {spec.chart.bars.map((b) => (
                <span key={b.l} style={{ flex: 1, height: "100%", position: "relative" }}>
                  <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: b.h, background: b.c, borderRadius: "4px 4px 0 0" }} />
                  <span style={{ position: "absolute", left: -6, right: -6, bottom: `calc(${b.h} + 3px)`, textAlign: "center", fontSize: 10, fontWeight: 600, color: "#344054" }}>{b.v}</span>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>{spec.chart.bars.map((b) => <span key={b.l} style={{ flex: 1, textAlign: "center", fontSize: 10, color: "#8a93a3" }}>{b.l}</span>)}</div>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
        {spec.groups && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 10 }}>
            {spec.groups.map((g) => (
              <div key={g.t} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", borderRadius: 12, background: g.bg, boxShadow: `inset 0 0 0 1px ${g.bd}`, minWidth: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: g.hc }}>{g.t}</span>
                {g.rows.map((r) => (
                  <div key={r.l} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                    <span style={{ color: "#5b6576" }}>{r.l}</span>
                    <span style={{ display: "flex", alignItems: "baseline", gap: 5, whiteSpace: "nowrap", minWidth: 0, overflow: "hidden" }}><b style={{ fontSize: 14, color: g.vc, ...tabNum }}>{r.v}</b><span style={{ fontSize: 11, color: "#8a93a3" }}>{r.p}</span></span>
                  </div>
                ))}
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, paddingTop: 6, marginTop: "auto", borderTop: `1px solid ${g.bd}`, fontSize: 12 }}>
                  <span style={{ fontWeight: 600, color: "#344054" }}>{g.totL}</span>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 5, whiteSpace: "nowrap", minWidth: 0, overflow: "hidden" }}><b style={{ fontSize: 14, color: g.vc, ...tabNum }}>{g.totV}</b><span style={{ fontSize: 11, color: "#8a93a3" }}>{g.totP}</span></span>
                </div>
              </div>
            ))}
          </div>
        )}
        {spec.tables.map((tb) => (
          <div key={tb.t} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 8 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{tb.t}</span><span style={{ fontSize: 11, color: "#8a93a3" }}>{tb.s}</span></div>
            <div style={{ display: "grid", gridTemplateColumns: tb.gtc, gap: 10, padding: "0 0 6px", fontSize: 11, fontWeight: 600, color: "#8a93a3" }}>{tb.head.map((c) => <span key={c.t} style={{ textAlign: c.a }}>{c.t}</span>)}</div>
            {tb.loading && <div style={{ padding: "14px 0", borderTop: "1px solid #f2f4f7", fontSize: 12, color: "#8a93a3" }}>Loading…</div>}
            {!tb.loading && !tb.rows.length && <div style={{ padding: "14px 0", borderTop: "1px solid #f2f4f7", fontSize: 12, color: "#8a93a3" }}>Nothing on file.</div>}
            {tb.rows.map((r, i) => <TableRow key={spec.title + r.name + i} r={r} gtc={tb.gtc} />)}
          </div>
        ))}
      </div>
    </>
  );
}

/* The Visit Report's team tree (share/src/app/visit/components/TeamTree),
   drawn in this component's own styles: a caret in the margin, the rail
   that drops out of an open row with an elbow into each child, and a row of
   three lines -- who (avatar, name, role chip, headcount), then the plan
   taken apart in one stacked bar, then its legend. */
function nestRows(rows) {
  const out = [], stack = [];
  for (const r of rows) {
    const n = { r, kids: [] };
    while (stack.length && stack[stack.length - 1].r.lvl >= r.lvl) stack.pop();
    (stack.length ? stack[stack.length - 1].kids : out).push(n);
    stack.push(n);
  }
  return out;
}

const LEG = [["geo", "Geo verified", "#16a34a"], ["force", "Force visit", "#dc2626"], ["pending", "Pending", "#d0d5dd"]];

function TreeRow({ n, pan, setPan }) {
  const m = n.r;
  const Head = m.kids ? "button" : "div";
  const plan = m.geo + m.force + m.pending;
  const body = (
    <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
        <span aria-hidden="true" style={{ flex: "none", width: 28, height: 28, borderRadius: "50%", background: m.av, color: "#fff", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600 }}>{m.ini}</span>
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 13, fontWeight: 600, lineHeight: "20px", ...ell }}>{m.name}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <span style={{ flex: "none", padding: "2px 8px", borderRadius: 6, background: "rgba(15,135,249,.08)", color: "#0958d9", fontSize: 10, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase" }}>{m.role}</span>
            <span style={{ fontSize: 11, color: "#5b6576", ...ell }}>{m.rep}</span>
          </span>
        </span>
        {m.noPlan && <span style={{ flex: "none", fontSize: 11, color: "#8a93a3", lineHeight: "20px" }}>No plan</span>}
      </span>
      {m.has && (
        <>
          <span role="img" aria-label={`${m.geo} geo verified, ${m.force} force visit, ${m.pending} pending`} style={{ display: "flex", height: 6, borderRadius: 99, overflow: "hidden", background: "#eef1f5" }}>
            {LEG.map(([k, , c]) => (m[k] ? <span key={k} style={{ width: (m[k] / plan) * 100 + "%", background: c }} /> : null))}
          </span>
          <span className="ho-rail" aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 14, overflowX: "auto", fontSize: 12, color: "#5b6576", whiteSpace: "nowrap" }}>
            {LEG.map(([k, l, c]) => (
              <span key={k} style={{ flex: "none", display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: c === "#d0d5dd" ? "#98a2b3" : c }} />{l} <b style={{ color: "#0b1220", ...tabNum }}>{m[k]}</b>
              </span>
            ))}
            {m.joint > 0 && <span style={{ flex: "none" }}>· Joint <b style={{ color: "#0b1220", ...tabNum }}>{m.joint}</b></span>}
          </span>
        </>
      )}
    </span>
  );
  return (
    <div className="ho-tn">
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <Head className="ho-tn__head" {...(m.kids ? { type: "button", "aria-expanded": m.isOpen, onClick: () => setPan({ ...pan, exp: { ...(pan.exp || {}), [m.id]: !m.isOpen } }) } : {})}>
          <span className="ho-tn__mk" aria-hidden="true">{m.kids ? (m.isOpen ? "▾" : "▸") : "·"}</span>
          {body}
        </Head>
        {m.isUnit && (
          <button type="button" onClick={() => setPan({ mode: "visit", u: m.unit, f: "all" })} style={{ flex: "none", marginTop: 10, height: 26, padding: "0 10px", borderRadius: 6, border: "1px solid #0f87f9", background: "#fff", color: "#0958d9", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            Open <span aria-hidden="true">›</span>
          </button>
        )}
      </div>
      {m.kids && m.isOpen && n.kids.length > 0 && (
        <div className="ho-tn__kids">{n.kids.map((k) => <TreeRow key={k.r.id} n={k} pan={pan} setPan={setPan} />)}</div>
      )}
    </div>
  );
}

function VisitBody({ spec, setPan, pan }) {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        <Kpis kpis={spec.kpis} />
        <div style={boxed}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Visits by hour</span>
          <div style={{ height: 110, display: "flex", alignItems: "flex-end", gap: 5, borderBottom: "1px solid #e4e7ec" }}>
            {spec.hours.map((b, i) => (
              <span key={i} style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 2 }}>
                <span style={{ height: b.fH, background: "#dc2626", borderRadius: "3px 3px 0 0" }} /><span style={{ height: b.gH, background: "#16a34a", borderRadius: b.gR }} />
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 5 }}>{spec.hours.map((b, i) => <span key={i} style={{ flex: 1, textAlign: "center", fontSize: 10, color: "#8a93a3" }}>{b.label}</span>)}</div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div className="ho-rail" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 10 }}>
          {spec.filters.map((f) => <button key={f.k} type="button" onClick={() => setPan({ ...pan, f: f.k })} style={filterBtn(f.on)}>{f.label} · {f.n}</button>)}
        </div>
        {!spec.empty && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "#8a93a3" }}>Team tree · tap to expand</span>
            <div style={{ borderRadius: 12, boxShadow: "0 0 0 1px #e4e7ec", padding: "2px 14px", background: "#fff" }}>
              {nestRows(spec.rows).map((n) => <TreeRow key={n.r.id} n={n} pan={pan} setPan={setPan} />)}
            </div>
          </div>
        )}
        {spec.empty && <div style={{ padding: "32px 0", textAlign: "center", fontSize: 13, color: "#8a93a3" }}>No one matches this filter.</div>}
      </div>
    </>
  );
}

/* Support data health: vacant seats still carrying support (each opens to
   the doctors linked to it), and the ₹0-rate lines by product. */
function HealthBody({ spec, pan, setPan }) {
  const muted = { fontSize: 11, color: "#8a93a3", ...ell };
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        <Kpis kpis={spec.kpis} />
        <div style={boxed}>
          <span style={{ fontSize: 12, color: "#5b6576", textWrap: "pretty" }}>{spec.note}</span>
          {spec.lastImport && <span style={{ fontSize: 11, color: "#8a93a3" }}>Last import {spec.lastImport}</span>}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        <div className="ho-rail" style={{ display: "flex", gap: 6, overflowX: "auto" }}>
          {spec.tabs.map((t) => <button key={t.k} type="button" onClick={() => setPan({ ...pan, f: t.k, ex: undefined })} style={filterBtn(t.on)}>{t.label} · {t.n}</button>)}
        </div>
        {spec.tab === "vac" && (spec.seats.length ? spec.seats.map((s) => (
          <div key={s.key} style={{ borderRadius: 12, boxShadow: "0 0 0 1px #e4e7ec", overflow: "hidden" }}>
            <button type="button" className="ho-row" aria-expanded={s.open} onClick={() => setPan({ ...pan, ex: s.open ? null : s.key })} style={{ width: "100%", display: "grid", gridTemplateColumns: "minmax(0,1fr) auto 20px", gap: 12, alignItems: "center", padding: "12px 14px", border: 0, background: "#fff", textAlign: "left", cursor: "pointer" }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, ...ell }}>{s.name}</span>
                  {s.role && s.role !== "—" && <span style={{ flex: "none", fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 99, background: "#fffaeb", color: "#b54708" }}>{s.role}</span>}
                </span>
                {s.where && <span style={muted}>{s.where}</span>}
                <span style={{ fontSize: 12, color: "#5b6576", ...ell }}>{s.mgr}</span>
                <span style={track(4)}><span style={fill(s.w, "#b54708")} /></span>
                <span style={{ fontSize: 11, color: "#5b6576" }}>{s.nDoc} {s.nDoc === 1 ? "doctor" : "doctors"} · {s.nLines} lines · {s.share} of the month</span>
              </span>
              <span style={{ fontSize: 15, fontWeight: 700, color: "#b54708", ...tabNum }}>{s.vS}</span>
              <span style={{ color: "#8a93a3", display: "grid", placeItems: "center", transform: `rotate(${s.open ? 180 : 0}deg)`, transition: "transform .2s" }}><Chevron d="M6 9l6 6 6-6" /></span>
            </button>
            {s.open && (
              <div style={{ display: "flex", flexDirection: "column", padding: "0 14px 8px", background: "#fff" }}>
                {s.doctors.map((d) => (
                  <div key={d.key} style={{ display: "grid", gridTemplateColumns: "30px minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "8px 0", borderTop: "1px solid #f2f4f7" }}>
                    <span style={{ width: 30, height: 30, borderRadius: "50%", background: "#eef3fe", color: "#1d4ed8", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>{d.ini}</span>
                    <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}><span style={{ fontSize: 13, fontWeight: 500, ...ell }}>{d.name}</span>{d.sub && <span style={muted}>{d.sub}</span>}</span>
                    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}><span style={{ fontSize: 13, fontWeight: 600, ...tabNum }}>{d.vS}</span><span style={{ fontSize: 11, color: "#8a93a3" }}>{d.units} units</span></span>
                  </div>
                ))}
                {s.more > 0 && <div style={{ padding: "8px 0 4px", borderTop: "1px solid #f2f4f7", fontSize: 12, color: "#5b6576" }}>+ {s.more} more doctors on this seat — the Support Report has them all</div>}
              </div>
            )}
          </div>
        )) : <div style={{ padding: "32px 0", textAlign: "center", fontSize: 13, color: "#8a93a3" }}>No support on vacant seats this month.</div>)}
        {spec.tab === "zero" && (spec.zero.length ? (
          <div style={{ borderRadius: 12, boxShadow: "0 0 0 1px #e4e7ec", padding: "2px 14px", background: "#fff" }}>
            {spec.zero.map((z, i) => (
              <div key={z.key} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "10px 0", borderTop: i ? "1px solid #f2f4f7" : 0 }}>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}><span style={{ fontSize: 13, fontWeight: 500, ...ell }}>{z.name}</span><span style={muted}>{[z.sub, z.doctors + " doctors", z.units + " units"].filter(Boolean).join(" · ")}</span></span>
                <span style={{ fontSize: 13, fontWeight: 600, color: "#b54708", whiteSpace: "nowrap", ...tabNum }}>{z.lines} lines</span>
              </div>
            ))}
          </div>
        ) : <div style={{ padding: "32px 0", textAlign: "center", fontSize: 13, color: "#8a93a3" }}>No ₹0-rate lines this month.</div>)}
      </div>
    </>
  );
}

const pct100 = (a, b) => Math.min(100, b ? (a / b) * 100 : 0) + "%";

/* Today's leaves: only the people on leave, every team open, each person
   with their role, HQ, leave type and who they report to. */
function LeaveBody({ spec }) {
  if (spec.empty) return <div style={{ padding: "32px 0", textAlign: "center", fontSize: 13, color: "#8a93a3" }}>No one is on leave.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      {spec.groups.map((u) => (
        <div key={u.key} style={{ borderRadius: 12, boxShadow: "0 0 0 1px #e4e7ec", overflow: "hidden", background: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px", background: "#fafbfc", borderBottom: "1px solid #f2f4f7" }}>
            <span style={{ fontSize: 14, fontWeight: 600, ...ell }}>{u.name}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#b54708", ...tabNum }}>{u.n} on leave</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", padding: "0 14px" }}>
            {u.people.map((p, i) => (
              <div key={p.name + i} style={{ display: "grid", gridTemplateColumns: "30px minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "9px 0", borderTop: i ? "1px solid #f2f4f7" : 0 }}>
                <span style={{ width: 30, height: 30, borderRadius: "50%", background: p.av, color: "#fff", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>{p.ini}</span>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: 13, fontWeight: 500, ...ell }}>{p.name}</span>
                  <span style={{ fontSize: 11, color: "#8a93a3", ...ell }}>{p.meta}</span>
                  {p.mgr && <span style={{ fontSize: 11, color: "#5b6576", ...ell }}>{p.mgr}</span>}
                </span>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#b54708", whiteSpace: "nowrap" }}>{p.st}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function RepsBody({ spec, setPan, pan }) {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        <Kpis kpis={spec.kpis} />
        <div style={boxed}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Territories</span>
          <div style={{ display: "flex", height: 10, borderRadius: 99, overflow: "hidden", gap: 2, background: "#eef1f5" }}><span style={{ width: spec.repW, background: "#16a34a" }} /><span style={{ width: spec.notW, background: "#dc2626" }} /><span style={{ width: spec.awayW, background: "#1d4ed8" }} /><span style={{ width: spec.vacW, background: "#98a2b3" }} /></div>
          <span style={{ fontSize: 12, color: "#5b6576", textWrap: "pretty" }}>{spec.note}</span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        <div className="ho-rail" style={{ display: "flex", gap: 6, overflowX: "auto" }}>
          {spec.filters.map((f) => <button key={f.k} type="button" onClick={() => setPan({ ...pan, f: f.k, ex: undefined })} style={filterBtn(f.on)}>{f.label} · {f.n}</button>)}
        </div>
        {spec.groups.map((u) => (
          <div key={u.key} style={{ borderRadius: 12, boxShadow: "0 0 0 1px #e4e7ec", overflow: "hidden" }}>
            <button type="button" className="ho-row" aria-expanded={u.open} onClick={() => setPan({ ...pan, ex: u.open ? null : u.key })} style={{ width: "100%", display: "grid", gridTemplateColumns: "minmax(0,1fr) auto 20px", gap: 12, alignItems: "center", padding: "12px 14px", border: 0, background: "#fff", textAlign: "left", cursor: "pointer" }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 600, ...ell }}>{u.name}</span>
                <span style={{ display: "flex", height: 5, borderRadius: 99, overflow: "hidden", gap: 1, background: "#eef1f5" }}><span style={{ width: u.repW, background: "#16a34a" }} /><span style={{ width: u.notW, background: "#dc2626" }} /><span style={{ width: u.awayW, background: "#1d4ed8" }} /><span style={{ width: u.vacW, background: "#98a2b3" }} /></span>
                <span style={{ fontSize: 12, color: "#5b6576" }}>{u.rep} of {u.tot} reported{u.away ? ` · ${u.away} away` : ""} · {u.vac} vacant</span>
              </span>
              <span style={{ fontSize: 18, fontWeight: 700, color: u.fc, ...tabNum }}>{u.n}</span>
              <span style={{ color: "#8a93a3", display: "grid", placeItems: "center", transform: `rotate(${u.open ? 180 : 0}deg)`, transition: "transform .2s" }}><Chevron d="M6 9l6 6 6-6" /></span>
            </button>
            {u.open && (
              <div style={{ display: "flex", flexDirection: "column", padding: "0 14px 8px", background: "#fff" }}>
                {u.people.map((p, i) => (
                  <div key={p.name + i} style={{ display: "grid", gridTemplateColumns: "30px minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "8px 0", borderTop: "1px solid #f2f4f7" }}>
                    <span style={{ width: 30, height: 30, borderRadius: "50%", background: p.av, color: "#fff", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>{p.ini}</span>
                    <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 13, fontWeight: 500, ...ell }}>{p.name}</span><span style={{ fontSize: 11, color: "#8a93a3" }}>{p.meta}</span></span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: p.sc, whiteSpace: "nowrap" }}>{p.st}</span>
                  </div>
                ))}
                {u.more > 0 && <div style={{ padding: "8px 0 4px", borderTop: "1px solid #f2f4f7", fontSize: 12, color: "#5b6576" }}>+ {u.more} more in {u.name}</div>}
                {!u.n && <div style={{ padding: "10px 0", borderTop: "1px solid #f2f4f7", fontSize: 12, color: "#8a93a3" }}>No one in this list.</div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

const EMPTY_TITLE = { primary: "Team ranking", secondary: "Sell-through by team", visit: "Field activity", support: "Support value" };
const MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/* The months each section actually looks through before it gives up:
   Secondary three, Primary and Visit two, Support the whole financial year. */
function triedSpan(k, d) {
  const lbl = (x) => MON3[x.getMonth()] + " " + x.getFullYear();
  if (k === "support") { const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return "FY " + fy + "-" + String((fy + 1) % 100).padStart(2, "0"); }
  const n = k === "secondary" ? 3 : 2;
  const a = new Date(d.getFullYear(), d.getMonth() - (n - 1), 1), b = new Date(d.getFullYear(), d.getMonth(), 1);
  const from = a.getFullYear() === b.getFullYear() ? MON3[a.getMonth()] : lbl(a);
  return from + (n > 2 ? "–" : " or ") + lbl(b);
}

function EmptyRow({ L, k, today, open, error }) {
  const d = today instanceof Date && !isNaN(today) ? today : new Date();
  const span = triedSpan(k, d);
  return (
    <Row L={L} kicker={LABEL[k]} title={EMPTY_TITLE[k]} onSeeAll={() => open(k)}>
      <div style={{ flex: "1 1 auto", minWidth: 0, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", padding: "18px 20px", borderRadius: 16, background: "#fff", boxShadow: "0 0 0 1px #e4e7ec" }}>
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{error ? "Could not load" : "No data available"}</div>
          <div style={{ marginTop: 3, fontSize: 13, color: "#5b6576" }}>{(error ? error.replace(/\.?$/, ".") : "Nothing on file for " + span + ".") + " The " + LABEL[k] + " page has the full report."}</div>
        </div>
        <button type="button" className="ho-cta" onClick={() => open(k)} style={{ flex: "none", display: "flex", alignItems: "center", gap: 6, height: 40, padding: "0 16px", borderRadius: 10, border: 0, background: "#2563eb", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
          {"Open " + LABEL[k]}<Chevron />
        </button>
      </div>
    </Row>
  );
}

/* The detail panel, as a design-system Sheet: a bottom sheet that swipes
   away on a phone, a side drawer on a desktop, and back closes it either way.
   One column at every size — the drawer is phone-width. `spec` is the
   retained one, so the panel keeps its content while it animates out. */
function Panel({ open, spec, onClose, children }) {
  return (
    <Sheet.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Sheet.Popup className="ho-root" style={{ color: "#0b1220" }}>
        {spec && (
          <>
            <Sheet.Header>
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11, fontWeight: 600, letterSpacing: ".1em", textTransform: "uppercase", color: "#8a93a3" }}><span style={{ width: 6, height: 6, borderRadius: "50%", background: spec.dot }} />{spec.kicker}</div>
              <Sheet.Title style={{ margin: "4px 0 0", fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", ...ell }}>{spec.title}</Sheet.Title>
              <Sheet.Description style={{ marginTop: 2, fontSize: 13, color: "#5b6576" }}>{spec.sub}</Sheet.Description>
              <Sheet.Close />
            </Sheet.Header>
            <Sheet.Body style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 16, alignContent: "start", padding: "16px 20px 24px" }}>
              {children}
            </Sheet.Body>
          </>
        )}
      </Sheet.Popup>
    </Sheet.Root>
  );
}

const skel = (w, h, r = 8) => ({ width: w, height: h, borderRadius: r, background: "#e9ecf1", animation: "ho-pulse 1.4s ease-in-out infinite" });

export function SkeletonRow({ L }) {
  return (
    <section aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: `0 ${L.pad}` }}><span style={skel(110, 10)} /><span style={skel(170, 18)} /></div>
      <div className="ho-rail" style={{ display: "flex", gap: L.tileGap, overflow: "hidden", padding: `8px ${L.pad} 12px` }}>
        {[L.wideW, L.posterW, L.posterW, L.posterW].map((w, i) => <span key={i} style={{ ...skel(w, 190, 14), flex: "none" }} />)}
      </div>
    </section>
  );
}

const LABEL = { primary: "Primary", invoiced: "Invoiced today", secondary: "Secondary", visit: "Visit", support: "Support" };

export default function HomeOverview({
  url, token,
  userName, scope, asOf, updatedAt, primary, secondary, visit, support,
  sampleData = false, viewport = "auto", onOpen, className,
  primaryPath = "/home/primary", secondaryPath = "/home/secondary", visitPath = "/home/visit", supportPath = "/home/support",
  onOpenPrimary, onOpenSecondary, onOpenVisit, onOpenSupport,
  reviewPath = "/review-report", onOpenReview, showReview = true,
  showClaims = true, claimsPath = "/claims", onOpenClaims,
  /* 14 Dec 2026 · more widgets in the Settle row (the Surveys widget): ({ pad, desk }) => node, or a list of nodes */
  widgets,
  isMineStockist = null,
}) {
  const rootRef = useRef(null);
  const topRef = useRef(null);
  const cw = useContainerWidth(rootRef);
  const today = useMemo(() => { const d = asOf ? new Date(asOf) : new Date(); return isNaN(d) ? new Date() : d; }, [asOf]);


  /* Where each section comes from, in order: its prop when bound, else the
     ERP when a URL and token are given, else the sample -- and the sample
     only while nothing at all is bound, so real and sample never mix. */
  const live = !!(url && token);
  const liveState = useOverviewData({ url, token, today, enabled: live });
  const review = useReviewSection({ url, token, today, enabled: live && showReview });
  const bound = { primary, secondary, visit, support };
  const useSample = sampleData && !live && Object.values(bound).every((v) => v == null);
  const got = (k) => (liveState[k]?.status === "ready" ? liveState[k].data : null);
  const loading = (k) => live && bound[k] == null && (!liveState[k] || liveState[k].status === "loading");
  const src = useSample ? SAMPLE : {
    primary: primary ?? (live ? got("primary") : null), invoiced: live ? got("invoiced") : null,
    secondary: secondary ?? (live ? got("secondary") : null), visit: visit ?? (live ? got("visit") : null), support: support ?? (live ? got("support") : null),
  };
  const viewer = got("viewer");
  const name = userName || (useSample ? SAMPLE.userName : viewer?.name || "");
  const scopeTxt = scope || (useSample ? SAMPLE.scope : viewer?.scope || "");

  const view = useMemo(
    () => buildView({ primary: src.primary, invoiced: src.invoiced, secondary: src.secondary, visit: src.visit, support: src.support, asOf }),
    [src.primary, src.invoiced, src.secondary, src.visit, src.support, asOf],
  );
  const { T, P, S, V, U, slides } = view;

  const isDesk = viewport === "desktop" || (viewport === "auto" && cw >= 768);
  const phone = viewport === "mobile" || cw < 600;
  const L = {
    isDesk, pad: isDesk ? "32px" : "16px", cmdCols: cw < 1100 ? "minmax(0,1fr)" : "minmax(0,1.3fr) minmax(0,1fr)",
    rowGap: isDesk ? "36px" : "28px", rowsTop: isDesk ? "32px" : "24px", bottomPad: isDesk ? "64px" : "28px",
    rowTitle: isDesk ? "20px" : "18px", tileGap: isDesk ? "14px" : "10px",
    posterW: phone ? "170px" : "200px", landW: phone ? "270px" : "340px", wideW: phone ? "290px" : "420px",
    ringW: phone ? "96px" : "120px", ringNum: phone ? "18px" : "22px",
  };
  /* "See all" / "Open": tell the page, then go to the section's own page.
     Next's router when there is one (no reload); a plain navigation where
     there is not, such as the Studio canvas. */
  const paths = { primary: primaryPath, secondary: secondaryPath, visit: visitPath, support: supportPath, review: reviewPath };
  const handlers = { primary: onOpenPrimary, secondary: onOpenSecondary, visit: onOpenVisit, support: onOpenSupport, review: onOpenReview };
  const nav = (to) => {
    if (!to) return;
    const hard = () => { if (typeof window !== "undefined") window.location.assign(to); };
    try { Router.push(to)?.catch?.(hard); } catch { hard(); }
  };
  const open = (section, hq = null) => {
    onOpen?.(section, hq);
    // A wired per-section event is the navigation: the built-in redirect stands down.
    if (handlers[section]) { handlers[section](hq); return; }
    const to = paths[section];
    if (!to) return;
    const hard = () => { if (typeof window !== "undefined") window.location.assign(to); };
    try { Router.push(to)?.catch?.(hard); } catch { hard(); }
  };

  /* The detail panel: { mode: pri|sec|sup|visit|reps, ... }. */
  const [pan, setPan] = useState(null);
  const [dist, setDist] = useState({});
  useEffect(() => {
    if (pan?.mode !== "pri" || pan.k == null || pan.k === "__all__" || !P || dist[pan.k] || !live) return;
    let alive = true;
    liveState.loadDistributors(P.period, pan.k, view.level).then((d) => alive && setDist((x) => ({ ...x, [pan.k]: d }))).catch(() => alive && setDist((x) => ({ ...x, [pan.k]: [] })));
    return () => { alive = false; };
  }, [pan, P, live]); // eslint-disable-line react-hooks/exhaustive-deps
  const spec = !pan ? null
    : pan.mode === "pri" ? primaryPanel(view, pan.k, { distributors: live ? dist[pan.k] : [] })
    : pan.mode === "sec" ? secondaryPanel(view, pan.k, isMineStockist)
    : pan.mode === "sup" ? supportPanel(view, pan.k)
    : pan.mode === "reps" ? repsPanel(view, pan.f, pan.ex)
    : pan.mode === "leave" ? leavePanel(view)
    : pan.mode === "health" ? healthPanel(view, pan.f, pan.ex)
    : visitPanel(view, pan.u, pan.f, pan.exp || {});
  /* What the panel draws while it animates out after `pan` goes null. */
  const shownPan = useRetained(pan);
  const shownSpec = useRetained(spec);

  /* Stamped when the last live section lands, unless the page supplies one. */
  const anyLoading = ["primary", "secondary", "visit", "support"].some(loading);
  const [landedAt, setLandedAt] = useState(null);
  useEffect(() => { if (live && !anyLoading) setLandedAt(new Date()); }, [live, anyLoading]);
  const updated = anyLoading ? "Loading…" : updatedLabel(updatedAt || landedAt);
  const greeting = T.greet + (name ? ", " + name : "");
  const failed = live ? Object.keys(LABEL).filter((k) => liveState[k]?.status === "error") : [];
  /* Empty is judged on what would be DRAWN, not on the raw read: a month
     with sales but no targets builds no Primary, and a failed read builds
     nothing either -- each still gets its row and its way to the page. */
  const built = { primary: P, secondary: S, visit: V, support: U };
  const SECTIONS = ["primary", "secondary", "visit", "support"];
  const failedOther = failed.filter((k) => !SECTIONS.includes(k));
  const empty = live ? SECTIONS.filter((k) => bound[k] == null && ["ready", "error"].includes(liveState[k]?.status) && !built[k]) : [];
  const any = P || S || V || U;

  return (
    <div ref={rootRef} className={"ho-root" + (className ? " " + className : "")} style={{ background: "#f4f5f7", width: "100%" }}>
      <link rel="stylesheet" href={FONT_HREF} />
      <style>{CSS}</style>

      {isDesk ? (
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, padding: `14px ${L.pad} 0`, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>{greeting}</div>
            <div style={{ fontSize: 13, color: "#5b6576" }}>{[scopeTxt, T.long].filter(Boolean).join(" · ")}</div>
          </div>
          {updated && <span style={{ fontSize: 12, color: "#8a93a3" }}>{updated}</span>}
        </div>
      ) : (
        <div style={{ padding: "14px 16px 0" }}>
          <div style={{ fontSize: 13, color: "#5b6576", ...ell }}>{[scopeTxt, T.short].filter(Boolean).join(" · ")}</div>
          <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{greeting}</div>
        </div>
      )}

      {/* Expense, under the greeting: the Settle bar (cash in hand or owed,
          this week's bills). The camera opens "Add a bill" right here;
          anywhere else is On open Claims -- the one event the page redirects
          with (Claims page when not wired). */}
      {/* 14 Dec 2026 (user: "the survey one is a widget, in a good place, aligned every time"): ONE row of widgets on
          the page's grid -- Settle, then any the page passes (Surveys). A wide screen: 520px columns from the left edge
          (Settle's own width); a tablet: two equal columns (one alone takes the row); a phone: one under the other. An empty slot takes no room. */}
      {((showClaims && (live || useSample)) || widgets) && (
        <div className="ho-widgets" style={{ display: "grid", gridTemplateColumns: isDesk && cw >= 900 ? "repeat(2, minmax(0, 520px))" : cw >= 720 ? "repeat(auto-fit, minmax(320px, 1fr))" : "minmax(0, 1fr)", columnGap: 16, padding: `0 ${L.pad}`, alignItems: "start" }}>
          <style>{".ho-widgets>div:empty{display:none}"}</style>
          {showClaims && (live || useSample) && (
            <div style={{ minWidth: 0 }}>
              <ClaimsStrip url={url} token={token} today={today} pad="0" sample={useSample} desk={isDesk && cw >= 900}
                onOpen={() => (onOpenClaims ? onOpenClaims() : nav(claimsPath))} />
            </div>
          )}
          {/* 19 Dec 2026: `widgets` may give a list (Surveys, RxOrbit): a cell each, so they line up on the grid */}
          {widgets ? [].concat(typeof widgets === "function" ? widgets({ pad: "0", desk: isDesk && cw >= 900 }) : widgets).filter(Boolean).map((w, i) => <div key={i} style={{ minWidth: 0 }}>{w}</div>) : null}
        </div>
      )}

      {liveState.error && <div style={{ margin: `16px ${L.pad} 0`, padding: "14px 16px", borderRadius: 12, background: "#fef3f2", color: "#b42318", fontSize: 13 }}>{liveState.error}</div>}

      {any
        ? (isDesk ? <CommandBoard L={L} view={view} open={open} pop={setPan} /> : <MobileHero slides={slides} pace={null} open={open} />)
        : anyLoading && <div aria-busy="true" style={{ ...skel("auto", isDesk ? 420 : 300, 18), margin: `16px ${L.pad} 0` }} />}

      <div style={{ display: "flex", flexDirection: "column", gap: L.rowGap, padding: `${L.rowsTop} 0 ${L.bottomPad}` }}>
        {showReview ? <ReviewRow L={L} state={review} open={open} /> : null}
        {V ? <VisitRow L={L} view={view} open={open} pop={setPan} /> : loading("visit") && <SkeletonRow L={L} />}
        {P ? <PrimaryRow L={L} view={view} open={open} pop={setPan} railRef={topRef} /> : loading("primary") && <SkeletonRow L={L} />}
        {S ? <SecondaryRow L={L} view={view} open={open} pop={setPan} /> : loading("secondary") && <SkeletonRow L={L} />}
        {U ? <SupportRow L={L} view={view} open={open} pop={setPan} /> : loading("support") && <SkeletonRow L={L} />}
        {!any && !anyLoading && !liveState.error && !empty.length && !failed.length && (
          <div style={{ margin: `0 ${L.pad}`, padding: "22px 20px", borderRadius: 14, background: "#fff", boxShadow: "0 0 0 1px #e4e7ec", fontSize: 14, color: "#5b6576" }}>
            {live ? "Nothing on file for you this month or last." : "Nothing to show yet. Pass the ERP URL and token, bind the section data, or switch on Sample data to preview."}
          </div>
        )}
        {/* A section with nothing on file still gets its row -- last, with the
            way into its own page -- so the reader is never left without a route. */}
        {empty.map((k) => <EmptyRow key={k} L={L} k={k} today={today} open={open} error={liveState[k]?.status === "error" ? liveState[k].error || "The ERP did not answer" : null} />)}
        {failedOther.length > 0 && <div style={{ margin: `0 ${L.pad}`, fontSize: 12, color: "#8a93a3" }}>{"Could not load " + failedOther.map((k) => LABEL[k]).join(", ") + " — " + liveState[failedOther[0]].error}</div>}
      </div>

      <Panel open={spec != null} spec={shownSpec} onClose={() => setPan(null)}>
        {shownSpec && (shownPan.mode === "visit" ? <VisitBody spec={shownSpec} pan={shownPan} setPan={setPan} /> : shownPan.mode === "reps" ? <RepsBody spec={shownSpec} pan={shownPan} setPan={setPan} /> : shownPan.mode === "leave" ? <LeaveBody spec={shownSpec} /> : shownPan.mode === "health" ? <HealthBody spec={shownSpec} pan={shownPan} setPan={setPan} /> : <DetailBody spec={shownSpec} />)}
      </Panel>
    </div>
  );
}
