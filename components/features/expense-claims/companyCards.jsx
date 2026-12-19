"use client";

import { Children, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "@/design-system";
import { extractBill } from "./data/claimsApi";
import { Icon, IC, Note, Sheet, Spinner, btn, ell, tabNum } from "./ui";

const GAP = 24;

/* The swipe track: every slide side by side, snapping one at a time. Touch
   and trackpads scroll it natively (the slide follows the finger); a mouse
   drags it. The track is as tall as the slide in front, so a short card
   slide leaves no gap under it. */
export function SlideTrack({ slide, onSlide, children }) {
  const track = useRef(null);
  const items = useRef([]);
  const drag = useRef(null);
  const [h, setH] = useState(null);
  const kids = Children.toArray(children);
  const n = kids.length;
  const step = () => { const el = track.current; return el ? el.clientWidth + GAP : 1; };

  // the height of the slide in front, kept up to date as it changes
  useLayoutEffect(() => {
    const el = items.current[slide];
    if (!el) return undefined;
    const fit = () => setH(el.offsetHeight);
    fit();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slide, n]);

  // a dot tapped (or the slide set from outside): bring it into view
  useEffect(() => {
    const el = track.current;
    if (!el || drag.current) return;
    if (Math.round(el.scrollLeft / step()) !== slide) el.scrollTo({ left: slide * step(), behavior: "smooth" });
  }, [slide]);

  const onScroll = () => {
    const el = track.current;
    if (!el || drag.current) return;
    const i = Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / step())));
    if (i !== slide) onSlide(i);
  };

  // mouse: drag sideways like a finger, then snap to the nearest slide
  const down = (ev) => {
    if (ev.pointerType !== "mouse" || ev.button !== 0) return;
    drag.current = { x: ev.clientX, left: track.current.scrollLeft, moved: false };
  };
  const move = (ev) => {
    const d = drag.current;
    if (!d) return;
    const dx = ev.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved) { d.moved = true; track.current.style.scrollSnapType = "none"; track.current.setPointerCapture?.(ev.pointerId); }
    track.current.scrollLeft = d.left - dx;
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const el = track.current;
    const dx = el.scrollLeft - d.left;
    // a short flick is enough to move on one slide
    let i = Math.round(el.scrollLeft / step());
    if (Math.abs(dx) > 40 && i === Math.round(d.left / step())) i += dx > 0 ? 1 : -1;
    i = Math.max(0, Math.min(n - 1, i));
    el.scrollTo({ left: i * step(), behavior: "smooth" });
    setTimeout(() => { if (track.current) track.current.style.scrollSnapType = "x mandatory"; }, 350);
    if (i !== slide) onSlide(i);
  };
  // a drag never counts as a tap on the button under it
  const clickCapture = (ev) => { if (track.current?.dataset.dragged) { ev.preventDefault(); ev.stopPropagation(); } };

  return (
    <>
      <style>{".ec-track{scrollbar-width:none}.ec-track::-webkit-scrollbar{display:none}"}</style>
      <div ref={track} className="ec-track" tabIndex={0} aria-roledescription="carousel" aria-label="Cash and company cards, swipe sideways"
        onScroll={onScroll} onPointerDown={down} onPointerMove={move}
        onPointerUp={(ev) => { if (drag.current?.moved) { track.current.dataset.dragged = "1"; setTimeout(() => { if (track.current) delete track.current.dataset.dragged; }, 0); } up(ev); }}
        onPointerCancel={up} onClickCapture={clickCapture}
        onKeyDown={(ev) => { if (ev.key === "ArrowRight") onSlide(Math.min(n - 1, slide + 1)); if (ev.key === "ArrowLeft") onSlide(Math.max(0, slide - 1)); }}
        style={{ display: "flex", alignItems: "flex-start", gap: GAP, overflowX: "auto", overflowY: "hidden", scrollSnapType: "x mandatory", overscrollBehaviorX: "contain", touchAction: "pan-x pan-y", height: h ?? "auto", transition: "height .25s ease", outline: "none", cursor: "grab" }}>
        {kids.map((child, i) => (
          <div key={i} ref={(el) => { items.current[i] = el; }} role="group" aria-roledescription="slide" aria-hidden={i !== slide || undefined}
            style={{ flex: "0 0 100%", minWidth: 0, scrollSnapAlign: "start", scrollSnapStop: "always", boxSizing: "border-box", padding: "2px 0 14px", display: "flex", flexDirection: "column", gap: 12 }}>
            {child}
          </div>
        ))}
      </div>
    </>
  );
}

/* Company cards on the Settlements page -- from the "Card billing history"
 * design (Dec 2026): the cash card stays first, then one slide per company
 * card. A card slide shows its spend this month, what is left of the limit
 * and the payments still waiting for a bill; the right column then lists that
 * card's payments.
 *
 * From the ERP, through our server (/api/erp/company-cards: these doctypes are
 * Accounts-only, so it reads them for the signed-in person alone):
 *   Company Cards       only the cards whose Card Users table lists this person
 *                       as an active user -- their row gives what the card is
 *                       for them and their own spend limit
 *   Company Card Bill   the card's payments in the month (logged by Elbrit
 *                       Vault), Pending until the bill is Received
 * Set SHOW_COMPANY_CARDS to false to hide the card slides. */

export const SHOW_COMPANY_CARDS = true;

const SHADE = "linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,0.6) 100%)";
// one look per card, in order (the ERP has no colour for a card)
const SCENES = [
  "radial-gradient(60% 70% at 80% 30%, rgba(249,115,22,0.5), transparent 70%), radial-gradient(40% 40% at 25% 70%, rgba(250,204,21,0.25), transparent 70%), linear-gradient(160deg, #120A06, #1C1410)",
  "radial-gradient(70% 70% at 85% 95%, rgba(234,179,8,0.55), transparent 70%), radial-gradient(60% 60% at 20% 15%, rgba(59,130,246,0.35), transparent 70%), linear-gradient(160deg, #0B1020, #1F1A2E)",
  "radial-gradient(70% 80% at 65% 5%, rgba(96,165,250,0.55), transparent 70%), repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0 2px, transparent 2px 16px), linear-gradient(170deg, #0B1530, #0F172A)",
  "radial-gradient(60% 70% at 72% 55%, rgba(239,68,68,0.6), transparent 70%), repeating-linear-gradient(135deg, rgba(255,255,255,0.04) 0 3px, transparent 3px 12px), linear-gradient(160deg, #0B0B12, #1F1115)",
  "radial-gradient(70% 60% at 50% 55%, rgba(34,197,94,0.5), transparent 70%), repeating-linear-gradient(90deg, rgba(255,255,255,0.05) 0 10px, transparent 10px 22px), linear-gradient(160deg, #06120B, #0F1A12)",
];

const MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const sum = (l) => l.reduce((s, t) => s + t.amt, 0);
const noBill = (t) => t.status === "pending";
const dayOf = (iso) => { const d = new Date(iso.slice(0, 10) + "T00:00:00"); return { dd: d.getDate(), mon: MON3[d.getMonth()], text: `${WD3[d.getDay()]} ${d.getDate()} ${MON3[d.getMonth()]}` }; };
const monthName = (month) => MONTH[Number(month.slice(5, 7)) - 1];
const daysSince = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso.replace(" ", "T")).getTime()) / 86400000));
const maskOf = (network, last4) => (/amex|american/i.test(network) ? `•••• •••••• ${last4}` : `•••• •••• •••• ${last4}`);

/* The signed-in person's cards and those cards' payments in the month. */
export function useCompanyCards(conn, month) {
  const [st, setSt] = useState({ cards: [], bills: [], loading: false, error: "" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!SHOW_COMPANY_CARDS || !conn || !month) return undefined;
    let alive = true;
    setSt((s) => ({ ...s, loading: true, error: "" }));
    const q = new URLSearchParams({ endpoint: conn.endpointUrl, month });
    fetch(`/api/erp/company-cards?${q}`, { headers: { "x-erp-token": conn.authToken } })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        return json;
      })
      .then((json) => {
        if (!alive) return;
        const cards = (json.cards || []).map((c, i) => ({
          ...c,
          short: c.name,
          network: (c.network || "Card").toUpperCase(),
          mask: maskOf(c.network, c.last4 || "••••"),
          holder: (c.holder || "").toUpperCase(),
          // the person's own limit on the card first, else the card's monthly limit
          limit: c.myLimit > 0 ? c.myLimit : c.monthlyLimit,
          scene: `${SHADE}, ${SCENES[i % SCENES.length]}`,
        }));
        const bills = (json.bills || []).map((b) => ({
          ...b,
          amt: b.amount,
          status: /^received$/i.test(b.status) ? "received" : "pending",
          days: daysSince(b.date),
        }));
        setSt({ cards, bills, loading: false, error: "" });
      })
      .catch((e) => {
        console.warn("[expense-claims] company cards unreadable:", e.message);
        if (alive) setSt({ cards: [], bills: [], loading: false, error: e.message });
      });
    return () => { alive = false; };
  }, [conn, month, tick]);
  return { ...st, reload: () => setTick((t) => t + 1) };
}

const billsOf = (bills, cardId) => bills.filter((t) => t.card === cardId);

const PILL = {
  pending: (t) => [t.days ? `No bill · ${t.days} ${t.days === 1 ? "day" : "days"}` : "No bill yet", "#FEE2E2", "#B91C1C", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9.5 12.5l5 5M14.5 12.5l-5 5"],
  received: (t) => [t.gst ? `Bill received · ${t.gst}` : "Bill received", "#DCFCE7", "#15803D", "M20 6L9 17l-5-5"],
};
// payments still waiting for a bill first, the oldest of them first
const urgency = (t) => (t.status === "pending" ? 100000 : 0) + (t.status === "pending" ? t.days : 0);

const P = {
  doc: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  up: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  down: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  lock: "M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3",
  copy: "M9 9h12v12H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  wave: "M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17",
  scan: "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M8 12h8",
};

const pillBtn = { flex: "none", height: 36, padding: "0 14px", borderRadius: 10, border: "1.5px solid #2563EB", background: "#fff", color: "#1D4ED8", display: "flex", alignItems: "center", gap: 6, font: "inherit", fontSize: 13.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", boxShadow: "0 1px 2px rgba(16,24,40,.08)" };
const tile = { minWidth: 0, padding: "8px 10px", borderRadius: 10, background: "#F1F5F9", display: "flex", flexDirection: "column", gap: 2 };
const tileK = { fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", color: "#64748B" };
const tileV = { fontSize: 15, fontWeight: 800, whiteSpace: "nowrap", ...tabNum };

/* The card face, as on the design. */
function CardFace({ c, say }) {
  const small = { fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", color: "rgba(255,255,255,0.75)" };
  return (
    <div aria-label={`${c.name} card`}
      style={{ position: "relative", width: "100%", aspectRatio: "300 / 188", boxSizing: "border-box", borderRadius: 16, padding: "16px 16px 14px", background: c.scene, color: "#fff", display: "flex", flexDirection: "column", justifyContent: "space-between", overflow: "hidden", boxShadow: "0 4px 12px rgba(15,23,42,0.18)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 600 }}><Icon d={P.lock} size={16} /><span style={ell}>{c.name}</span></span>
        <span style={{ flex: "none", height: 20, padding: "0 6px", boxSizing: "border-box", border: "1.5px solid rgba(255,255,255,0.85)", borderRadius: 3, fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", display: "flex", alignItems: "center" }}>{c.network}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span aria-hidden style={{ width: 30, height: 22, borderRadius: 5, background: "linear-gradient(135deg, #F5D27A, #C9A646)" }} />
        <span aria-hidden style={{ display: "flex", color: "rgba(255,255,255,0.85)" }}><Icon d={P.wave} size={16} /></span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: "0.12em", whiteSpace: "nowrap", ...tabNum }}>{c.mask}</span>
        <button type="button" aria-label="Copy the last 4 digits" onClick={() => { navigator.clipboard?.writeText(c.last4).catch(() => {}); say(`${c.short} ending ${c.last4} copied`); }} style={{ width: 28, height: 28, border: 0, padding: 0, background: "none", color: "rgba(255,255,255,0.8)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Icon d={P.copy} size={14} /></button>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}><span style={small}>CARD HOLDER</span><span style={{ fontSize: 13, fontWeight: 700, ...ell }}>{c.holder}</span></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={small}>VALID THRU</span><span style={{ fontSize: 13, fontWeight: 700 }}>••/••</span></div>
        <button type="button" onClick={() => say("CVV is shown to the card holder only")} style={{ height: 30, padding: "0 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.45)", background: "rgba(255,255,255,0.08)", color: "#fff", display: "flex", alignItems: "center", gap: 6, font: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}><Icon d={P.scan} size={12} sw={2.2} />CVV</button>
      </div>
    </div>
  );
}

/* The heading over the slides: a red dot and the label, actions on the right. */
export function SlideHead({ label, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 34, minWidth: 0 }}>
      {/* the label gives way (…) before the buttons ever spill out of the card */}
      <span style={{ flex: "1 1 auto", minWidth: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "#334155" }}>
        <span style={{ flex: "none", width: 8, height: 8, borderRadius: "50%", background: "#DC2626" }} /><span style={{ minWidth: 0, ...ell }}>{label}</span>
      </span>
      {children && <span style={{ flex: "none", display: "flex", alignItems: "center", gap: 6 }}>{children}</span>}
    </div>
  );
}

/* A soft blue pill button in the heading (Request advance, Upload). */
export function HeadButton({ icon, children, ...rest }) {
  return <button type="button" {...rest} style={pillBtn}><Icon d={icon} size={14} sw={2.2} />{children}</button>;
}
export const HEAD_ICON = { wallet: "M3 7h18v13H3zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", doc: P.doc, up: P.up };

/* Three small figures in a row: [label, value, colour]. */
export function Tiles({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
      {items.map(([k, v, color]) => <span key={k} style={tile}><span style={tileK}>{k}</span><span style={{ ...tileV, color: color || "#0F172A" }}>{v}</span></span>)}
    </div>
  );
}

/* The cash card's face: a light card with the month and what is in hand. */
export function CashFace({ label, amount, word, color, note }) {
  return (
    <div aria-label={`${label}: ${amount} ${word}`}
      style={{ position: "relative", width: "100%", aspectRatio: "300 / 188", boxSizing: "border-box", borderRadius: 16, padding: "16px 18px 14px", background: "radial-gradient(70% 90% at 100% 0%, rgba(167,139,250,0.22), transparent 70%), linear-gradient(135deg, #FFFFFF, #F5F3FF)", border: "1px solid #E2E8F0", color: "#0F172A", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 8px 20px rgba(15,23,42,0.08)" }}>
      <span style={{ paddingBottom: 10, borderBottom: "1px solid #E2E8F0", fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#475569" }}>{label}</span>
      <span style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6 }}>
        <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <span style={{ fontSize: 44, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.02em", color: color || "#0F172A", ...tabNum }}>{amount}</span>
          <span style={{ fontSize: 15, color: "#475569" }}>{word}</span>
        </span>
        {note}
      </span>
    </div>
  );
}

/* A company card's heading, and the figures + button under its face. */
export function CardHead({ onUpload }) {
  return (
    <SlideHead label="Company cards">
      <HeadButton icon={P.up} aria-haspopup="dialog" onClick={() => onUpload()}>Upload</HeadButton>
    </SlideHead>
  );
}
export function CardPanel({ c, bills, onUpload }) {
  const list = billsOf(bills, c.id);
  const spent = sum(list), no = sum(list.filter(noBill));
  const left = c.limit > 0 ? money(Math.max(0, c.limit - spent)) : "No limit";
  return (
    <>
      <Tiles items={[["SPENT", money(spent)], ["LEFT", left, c.limit > 0 && spent > c.limit ? "#B91C1C" : undefined], ["NO BILL", money(no), no ? "#B91C1C" : "#15803D"]]} />
      <button type="button" className="ec-cta" aria-haspopup="dialog" onClick={() => onUpload()} style={bigBtn}><Icon d={IC.camera} size={20} />Submit a card bill</button>
    </>
  );
}
export const bigBtn = { ...btn.primary, height: 54, borderRadius: 14, fontSize: 17, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, boxShadow: "0 10px 22px rgba(37,99,235,0.28)" };
export { CardFace };

/* The dots under the slides: cash first, then each card. */
export function SlideDots({ slide, onPick, cards = [] }) {
  const names = ["Cash in hand", ...cards.map((c) => `${c.name} card`)];
  return (
    <div role="tablist" aria-label="Cash and company cards" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
      {names.map((n, i) => (
        <button key={n} type="button" role="tab" aria-selected={slide === i} aria-label={n} onClick={() => onPick(i)}
          style={{ height: 24, padding: "0 3px", border: 0, background: "none", display: "flex", alignItems: "center", cursor: "pointer" }}>
          <span style={{ display: "block", width: slide === i ? 24 : 8, height: 8, borderRadius: 99, background: slide === i ? "#0F172A" : "#CBD5E1", transition: "width .2s, background .2s" }} />
        </button>
      ))}
    </div>
  );
}

function Pill({ t, small }) {
  const [text, bg, fg, d] = PILL[t.status](t);
  return (
    <span style={{ alignSelf: "flex-start", height: small ? 20 : 22, padding: "0 8px", borderRadius: 6, background: bg, color: fg, display: "flex", alignItems: "center", gap: 5, fontSize: small ? 11 : 12, fontWeight: 600, whiteSpace: "nowrap" }}>
      <Icon d={d} size={11} sw={2.4} />{text}
    </span>
  );
}

/* The right column while a card is shown: the card's swipes, most urgent first. */
export function CardHistory({ c, bills, month, loading, onUpload, onView }) {
  const list = billsOf(bills, c.id).slice().sort((a, b) => urgency(b) - urgency(a));
  return (
    <section aria-label={`${c.short} payments`} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: "#5b6576" }}>Bills &amp; cash</span>
        <span style={{ fontSize: 13, color: "#64748B", whiteSpace: "nowrap" }}>{c.short} · {list.length} {list.length === 1 ? "payment" : "payments"}</span>
      </div>
      <div style={{ background: "#fff", borderRadius: 16, boxShadow: "0 0 0 1px #e4e7ec", overflow: "hidden" }}>
        {list.map((t, i) => {
          const [name, tag] = (t.merchant || "Card payment").split(" · ");
          return (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 16px", borderTop: i ? "1px solid #F1F3F7" : 0 }}>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700, ...ell }}>{name}</span>
                  {tag && <span style={{ flex: "none", height: 20, padding: "0 8px", borderRadius: 99, background: "#EDE9FE", color: "#5B21B6", fontSize: 11.5, fontWeight: 500, display: "flex", alignItems: "center" }}>{tag}</span>}
                </span>
                <span style={{ fontSize: 12.5, color: "#64748B", ...ell }}>{dayOf(t.date).text}{t.paidBy ? ` · ${t.paidBy}` : ""}{t.purpose ? ` · ${t.purpose}` : ""}</span>
                <Pill t={t} />
              </span>
              <span style={{ flex: "none", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 800, ...tabNum }}>{money(t.amt)}</span>
                {t.hasFile && <button type="button" aria-haspopup="dialog" onClick={() => onView(t)} style={{ height: 32, padding: "0 12px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff", color: "#334155", display: "flex", alignItems: "center", gap: 6, font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}><Icon d={IC.eye} size={14} />View bill</button>}
                {noBill(t) && <button type="button" aria-haspopup="dialog" onClick={() => onUpload(t.id)} style={{ height: 32, padding: "0 12px", borderRadius: 8, border: 0, background: "#2563EB", color: "#fff", font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>Add bill</button>}
              </span>
            </div>
          );
        })}
        {!list.length && <div style={{ padding: 24, textAlign: "center", fontSize: 14, color: "#475569" }}>{loading ? "Loading…" : `No payments on this card in ${monthName(month)}`}</div>}
      </div>
    </section>
  );
}


/* "Submit a card bill": the upload area first (a PDF or a photo of the bill),
   then which of the card's payments still waiting for a bill it is for.
   Opened from the card (forBill: none) or from a payment's Add bill (that
   payment chosen). Submit attaches the file to that payment's Company Card
   Bill and marks it Received (our server, /api/erp/company-cards POST). */
const readBase64 = (file) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result || "").replace(/^data:[^,]*,/, ""));
  fr.onerror = () => reject(new Error("The file could not be read."));
  fr.readAsDataURL(file);
});

/* The best payment for a bill that was read: the same amount (±₹1), the
   nearest date within 7 days (no date read: the amount alone, if only one). */
function matchPayment(open, read) {
  if (!read?.amount) return null;
  const same = open.filter((t) => Math.abs(Number(t.amt) - read.amount) <= 1);
  if (!read.date) return same.length === 1 ? same[0] : null;
  const gap = (t) => Math.abs(new Date(t.date.slice(0, 10)) - new Date(read.date)) / 864e5;
  return same.filter((t) => gap(t) <= 7).sort((x, y) => gap(x) - gap(y))[0] || null;
}
const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const field = { height: 44, borderRadius: 12, border: "1.5px solid #E1E5EC", padding: "0 12px", font: "inherit", fontSize: 15, boxSizing: "border-box", width: "100%", background: "#fff", color: "#0b1220" };

export function CardBillSheet({ conn, c, bills, forBill, onClose, onSaved, say }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const open = billsOf(bills, c.id).filter(noBill).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  // "": not picked yet; "new": no payment matches -- a new entry is made
  const [pick, setPick] = useState(forBill || "");
  const target = open.find((t) => t.id === pick);
  // the bill, read (AI): idle | reading | done | failed; auto = the pick came from it
  const [read, setRead] = useState({ status: "idle" });
  const [entry, setEntry] = useState({ merchant: "", amount: "", date: todayIso() });
  const choose = () => input.current?.click();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const takeFile = async (f) => {
    setFile(f);
    setErr("");
    if (forBill) return;
    setRead({ status: "reading" });
    try {
      const r = await extractBill(conn, f);
      if (r.skipped) { setRead({ status: "failed", off: true }); setPick((p) => p || (open.length ? "" : "new")); return; }
      if (!r.readable) throw new Error("unreadable");
      const m = matchPayment(open, r);
      setEntry({ merchant: r.vendor || "", amount: r.amount ? String(r.amount) : "", date: r.date && r.date <= todayIso() ? r.date : todayIso() });
      setPick(m ? m.id : "new");
      setRead({ status: "done", amount: r.amount, date: r.date, vendor: r.vendor, matched: m?.id || "" });
    } catch {
      setRead({ status: "failed" });
      setPick((p) => p || (open.length ? "" : "new"));
    }
  };

  const entryOk = entry.merchant.trim() && Number(entry.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.date <= todayIso();
  const ready = !!file && !busy && read.status !== "reading" && (pick === "new" ? entryOk : !!target);
  const submit = async () => {
    if (!ready) return;
    if (file.size > 8 * 1024 * 1024) { setErr("The file is over 8 MB."); return; }
    setBusy(true);
    setErr("");
    try {
      const data = await readBase64(file);
      const isNew = pick === "new";
      const res = await fetch(`/api/erp/company-cards?${new URLSearchParams({ endpoint: conn.endpointUrl })}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-erp-token": conn.authToken },
        body: JSON.stringify({
          bill: isNew ? "new" : target.id,
          ...(isNew ? { card: c.id, entry: { merchant: entry.merchant.trim(), amount: Number(entry.amount), date: entry.date } } : {}),
          file: { name: file.name, type: file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : ""), data },
        }),
      });
      const json = await res.json().catch(() => ({}));
      // the server found a payment waiting for this bill: pick it, say so
      if (res.status === 409 && json.match) {
        if (open.some((t) => t.id === json.match.id)) setPick(json.match.id);
        throw new Error(`${json.error} (${json.match.merchant || "Card payment"} · ${money(json.match.amount)} · ${dayOf(json.match.date).text})`);
      }
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      say(isNew ? `New entry ${json.bill} · ${entry.merchant.trim()} · ${money(Number(entry.amount))}` : `Bill saved · ${target.merchant || "Card payment"} · ${money(target.amt)}`);
      onSaved?.();
      onClose();
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  const footer = file ? (
    <>
      <button type="button" className="ec-ghost" disabled={busy} onClick={() => { setFile(null); setErr(""); setRead({ status: "idle" }); if (!forBill) setPick(""); }} style={{ ...btn.ghost, flex: 1, height: 48, borderRadius: 14 }}>Back</button>
      <button type="button" className="ec-cta" disabled={!ready} onClick={submit}
        style={{ ...btn.primary, flex: 1, height: 48, borderRadius: 14, opacity: ready ? 1 : 0.45, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>{busy ? <Spinner size={16} /> : null}{busy ? "Saving…" : pick === "new" ? "Create entry" : "Submit bill"}</button>
    </>
  ) : null;
  const radio = (on) => <span style={{ width: 20, height: 20, flex: "none", boxSizing: "border-box", borderRadius: "50%", border: on ? "6px solid #2563EB" : "2px solid #CBD5E1", background: "#fff" }} />;
  return (
    <Sheet title={target && forBill ? `Add bill · ${target.merchant || "Card payment"}` : "Upload a card bill"}
      sub={target && forBill ? `${money(target.amt)} · ${dayOf(target.date).text} · ${c.name}` : `${c.name} · •• ${c.last4}`}
      onClose={busy ? () => {} : onClose} desktop="dialog" maxWidth={500} footer={footer}>
      <div style={{ padding: "16px 20px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
        {err && <span role="alert" style={{ fontSize: 13.5, lineHeight: 1.4, padding: "10px 12px", borderRadius: 12, background: "#FEF2F2", color: "#B91C1C" }}>{err}</span>}
        <input ref={input} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) takeFile(f); e.target.value = ""; }} />
        {!file ? (
          <button type="button" onClick={choose}
            style={{ height: 168, borderRadius: 18, border: "1.5px dashed #93B4F5", background: "#F5F8FF", color: "#1E40AF", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, font: "inherit", cursor: "pointer" }}>
            <span style={{ width: 56, height: 56, borderRadius: "50%", background: "#2563EB", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={P.up} size={26} /></span>
            <span style={{ fontSize: 17, fontWeight: 700 }}>Upload the card bill</span>
            <span style={{ fontSize: 13, color: "#475569" }}>{forBill ? "PDF or image file" : "PDF or image · we find its payment, or make a new entry"}</span>
          </button>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, background: "#EEF1F5" }}>
              <span style={{ width: 40, height: 40, flex: "none", borderRadius: 10, background: "#fff", color: "#2563EB", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon d={P.doc} size={20} /></span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 700, ...ell }}>{file.name}</span>
                <span style={{ fontSize: 12.5, color: "#475569" }}>{Math.max(1, Math.round(file.size / 1024))} KB</span>
              </span>
              <button type="button" disabled={busy || read.status === "reading"} onClick={choose} style={{ flex: "none", height: 32, padding: 0, border: 0, background: "none", color: "#1D4ED8", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Change</button>
            </div>
            {/* opened from a payment's Add bill: the bill is for that payment alone */}
            {forBill ? (target ? (
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: "1px solid #E2E8F0", borderRadius: 14 }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#64748B" }}>Bill for</span>
                  <span style={{ fontSize: 14.5, fontWeight: 700, ...ell }}>{target.merchant || "Card payment"}</span>
                  <span style={{ fontSize: 12, color: "#475569", ...ell }}>{dayOf(target.date).text}{target.paidBy ? ` · ${target.paidBy}` : ""}</span>
                </span>
                <span style={{ flex: "none", fontSize: 15, fontWeight: 800, ...tabNum }}>{money(target.amt)}</span>
              </div>
            ) : <span style={{ fontSize: 14, color: "#475569" }}>This payment already has a bill.</span>)
            : read.status === "reading" ? (
              <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px", borderRadius: 14, background: "#F5F8FF", color: "#1E40AF", fontSize: 14, fontWeight: 600 }}>
                <Spinner size={16} />Reading the bill to find its payment…
              </div>
            ) : <>
              {read.status === "done" && (
                <div role="status" style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 12px", borderRadius: 12, background: read.matched ? "#ECFDF3" : "#FFFBEB", color: read.matched ? "#067647" : "#92400E", fontSize: 13.5, lineHeight: 1.4 }}>
                  <Icon d={read.matched ? IC.check : IC.help} size={16} />
                  <span style={{ minWidth: 0 }}>
                    {read.matched ? "Matched to its card payment." : "No card payment matches this bill. A new entry will be made."}
                    <span style={{ display: "block", color: "#475569" }}>Read: {[read.vendor, read.amount ? money(read.amount) : null, read.date ? dayOf(read.date).text : null].filter(Boolean).join(" · ") || "—"}</span>
                  </span>
                </div>
              )}
              {read.status === "failed" && <span style={{ fontSize: 13.5, color: "#92400E", padding: "10px 12px", borderRadius: 12, background: "#FFFBEB" }}>{read.off ? "Bill reading is off here." : "The bill could not be read."} Pick its payment, or make a new entry.</span>}
              <span id="cc-match" style={{ fontSize: 14, fontWeight: 600, color: "#334155" }}>Which payment is this bill for?</span>
              <div role="radiogroup" aria-labelledby="cc-match" style={{ maxHeight: 260, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 14 }}>
                {open.map((t, i) => {
                  const on = t.id === pick;
                  return (
                    <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => setPick(t.id)}
                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: 0, borderTop: i ? "1px solid #F1F3F7" : 0, background: on ? "#EEF4FF" : "#fff", font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                      {radio(on)}
                      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                        <span style={{ fontSize: 14.5, fontWeight: 600, ...ell }}>{t.merchant || "Card payment"}{read.matched === t.id && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, padding: "2px 7px", borderRadius: 99, background: "#ECFDF3", color: "#067647" }}>Match</span>}</span>
                        <span style={{ fontSize: 12, color: "#475569", ...ell }}>{dayOf(t.date).text}{t.paidBy ? ` · ${t.paidBy}` : ""}</span>
                      </span>
                      <span style={{ flex: "none", fontSize: 14.5, fontWeight: 700, ...tabNum }}>{money(t.amt)}</span>
                    </button>
                  );
                })}
                <button type="button" role="radio" aria-checked={pick === "new"} onClick={() => setPick("new")}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: 0, borderTop: open.length ? "1px solid #F1F3F7" : 0, background: pick === "new" ? "#EEF4FF" : "#fff", font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                  {radio(pick === "new")}
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                    <span style={{ fontSize: 14.5, fontWeight: 600 }}>New entry</span>
                    <span style={{ fontSize: 12, color: "#475569" }}>The payment is not in the list</span>
                  </span>
                </button>
              </div>
              {pick === "new" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, borderRadius: 14, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: "#344054" }}>Merchant / Site</span>
                    <input value={entry.merchant} maxLength={140} onChange={(e) => setEntry((x) => ({ ...x, merchant: e.target.value }))} placeholder="e.g. Amazon" style={field} />
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600, color: "#344054" }}>Amount (₹)</span>
                      <input inputMode="decimal" value={entry.amount} onChange={(e) => setEntry((x) => ({ ...x, amount: e.target.value.replace(/[^\d.]/g, "") }))} placeholder="0" style={field} />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600, color: "#344054" }}>Payment date</span>
                      <input type="date" max={todayIso()} value={entry.date} onChange={(e) => e.target.value && setEntry((x) => ({ ...x, date: e.target.value }))} style={field} />
                    </label>
                  </div>
                  <span style={{ fontSize: 12, color: "#64748B" }}>Saved on {c.name} · •• {c.last4} with this bill attached.</span>
                </div>
              )}
            </>}
          </>
        )}
      </div>
    </Sheet>
  );
}

/* A card payment's bill (View bill), in a popup over the page -- the photo,
   or the PDF in a frame. Fetched through our server (the file is private). */
export function CardBillViewer({ conn, bill, onClose }) {
  const [st, setSt] = useState({ url: "", pdf: false, data: null, error: "" });
  useEffect(() => {
    let alive = true, url = "";
    fetch(`/api/erp/company-cards?${new URLSearchParams({ endpoint: conn.endpointUrl, bill: bill.id })}`, { headers: { "x-erp-token": conn.authToken } })
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
        const blob = await res.blob();
        const pdf = /pdf/i.test(blob.type);
        url = URL.createObjectURL(blob);
        if (alive) setSt({ url, pdf, data: pdf ? new Uint8Array(await blob.arrayBuffer()) : null, error: "" });
      })
      .catch((e) => alive && setSt({ url: "", pdf: false, data: null, error: e.message }));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [conn, bill.id]);
  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) onClose(); }} backName="company-card-bill">
      <Dialog.Portal>
        <Dialog.Backdrop forceRender style={{ background: "rgba(8,11,18,.94)", backdropFilter: "blur(4px)", opacity: 1 }} />
        <Dialog.Viewport>
          <Dialog.Popup aria-label={`Bill · ${bill.merchant || "Card payment"}`} style={{ position: "fixed", inset: 0, inlineSize: "auto", blockSize: "auto", maxInlineSize: "none", maxBlockSize: "none", margin: 0, padding: "56px 8px 8px", borderRadius: 0, background: "#0B0F17", boxShadow: "none", display: "flex", alignItems: st.pdf ? "stretch" : "center", justifyContent: "center", boxSizing: "border-box" }}>
            <span style={{ position: "absolute", top: 18, left: 16, right: 64, color: "#fff", fontSize: 14, fontWeight: 600, ...ell }}>{bill.merchant || "Card payment"} · {money(bill.amt)} · {dayOf(bill.date).text}</span>
            <Dialog.Close aria-label="Close" style={{ ...btn.icon, position: "absolute", top: 12, right: 12, background: "rgba(255,255,255,.16)", color: "#fff", borderRadius: 99 }}><Icon d={IC.x} size={20} /></Dialog.Close>
            {st.error ? <Note>{st.error}</Note>
              : !st.url ? <Spinner size={28} />
              : st.pdf
                ? <PdfPages data={st.data} url={st.url} />
                // eslint-disable-next-line @next/next/no-img-element
                : <img src={st.url} alt="The bill" style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 8, background: "#fff" }} />}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* A PDF bill drawn page by page at the width of the screen (pdf.js), so it
   reads on a phone too -- a browser's own PDF frame opens it tiny there (or
   not at all). Pages stack and scroll; "Open the PDF" hands it to the browser. */
function PdfPages({ data, url }) {
  const boxRef = useRef(null);
  const [st, setSt] = useState({ pages: 0, error: "" });
  useEffect(() => {
    let alive = true, doc = null;
    const box = boxRef.current;
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      doc = await pdfjs.getDocument({ data: data.slice() }).promise;
      if (!alive) return;
      setSt({ pages: doc.numPages, error: "" });
      const width = Math.min(box.clientWidth, 900);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      for (let n = 1; n <= doc.numPages && alive; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (width / base.width) * dpr });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        canvas.setAttribute("aria-label", `Page ${n} of ${doc.numPages}`);
        Object.assign(canvas.style, { display: "block", width: width + "px", maxWidth: "100%", height: "auto", background: "#fff", borderRadius: "6px", margin: "0 auto 10px" });
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
        if (alive) box.querySelector("[data-pages]")?.appendChild(canvas);
      }
    })().catch((e) => alive && setSt({ pages: 0, error: e.message || "The PDF could not be shown." }));
    return () => { alive = false; doc?.destroy(); const p = box?.querySelector("[data-pages]"); if (p) p.innerHTML = ""; };
  }, [data]);
  return (
    <div ref={boxRef} style={{ width: "100%", maxWidth: 900, height: "100%", overflowY: "auto", WebkitOverflowScrolling: "touch", display: "flex", flexDirection: "column" }}>
      {st.error ? <Note>{st.error}</Note> : !st.pages && <div style={{ flex: 1, display: "grid", placeItems: "center" }}><Spinner size={28} /></div>}
      <div data-pages="" />
      <a href={url} target="_blank" rel="noopener noreferrer" style={{ alignSelf: "center", margin: "4px 0 8px", padding: "8px 14px", borderRadius: 99, background: "rgba(255,255,255,.14)", color: "#fff", fontSize: 13, fontWeight: 600, textDecoration: "none" }}>Open the PDF</a>
    </div>
  );
}
