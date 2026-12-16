import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Drawer } from "@/design-system";

import useDoctorDetail from "./DoctorDetail/lib/useDoctorDetail";
import {
  DOCTOR_FONT,
  SKELETON_CSS,
  SKELETON_CSS_HREF,
  specialityLabel,
  stripHqPrefix,
  titleCase,
  toneOf,
} from "./doctorRow";
import { useToast } from "./doctorToast";
import { DoctorHelpBar, DoctorHelpSheet } from "./DoctorHelp";
import { markVerified } from "./doctorVerified";
import DoctorPlanFace from "./DoctorPlanFace";
import { useClinics } from "./DoctorLocationsSheet";
import { AlertCircle, CalendarPlus, Camera, Check, IdCard, Loader2, Upload } from "lucide-react";
import { VisitingCardConfirm, VisitingCardView, checkCard, detailsOf, sendCheckedCard, useVisitingCard } from "./DoctorVisitingCard";

/**
 * DoctorPeekDialog — the doctor card's preview popup.
 *
 * WHY THIS EXISTS: the card used to navigate on its own click, which put a
 * page change one stray tap away. A mis-tap cost the reader their place in a
 * long list, their scroll position and their filters. Navigation is now
 * something you ASK for: the card opens this preview, and leaving the list
 * takes a deliberate second press.
 *
 * It is a PRESENTER for the doctor it is handed. Every value arrives already
 * derived (components/doctorRow.js, the same rules the card uses), so the two
 * can never disagree about a doctor's speciality or HQ. What it adds is the
 * history, read once it is open.
 *
 * THE LOOK IS THE DESIGN'S (main.dc.html, the `.ds-sheet` doctor sheet), value
 * for value: a bottom sheet on a phone and a centred 460px dialog from 768px;
 * a header fading down from the speciality's colour; a City | HQ | Code strip;
 * the five history sections in one card, all closed; and one full-width
 * "Doctor detail" button. The design's sheet has no Add POB button, no
 * department tabs and no coverage rows, so neither does this. It shows ONE
 * doctor: stepping to the previous / next doctor belongs to the design's map
 * view, not to this sheet. A history title is an icon, the title and an arrow,
 * with no count beside it. While the history is being read, the five sections
 * show as grey placeholders in the same frame (HistorySkeleton).
 *
 * Loaded lazily by DoctorCard, so a list of 200 cards pays for it once,
 * the first time somebody opens one.
 */

/*
 * What Tailwind classes cannot say: the keyframes, and the open / closed
 * transitions of a history section, which the design staggers row by row
 * (`--dl` on each row). React hoists this into <head> once.
 *
 * A section is `.dpk-hx[data-open]`. Everything inside it rests in its CLOSED
 * pose and moves to its open one when the attribute flips, so opening and
 * closing are the same rules run in both directions.
 */
const EASE = "cubic-bezier(.2,0,0,1)";
const PEEK_CSS = `
@keyframes dpkRise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes dpkFade{from{opacity:0}to{opacity:1}}
@keyframes dpkPop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
@keyframes dpkToast{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes dpkSpin{to{transform:rotate(360deg)}}
.dpk-rise{animation:dpkRise .5s cubic-bezier(.22,1,.36,1) backwards}
.dpk-fade{animation:dpkFade .25s ease both}
.dpk-pop{animation:dpkPop .35s cubic-bezier(.22,1,.36,1) both}
.dpk-toast{transform:translateX(-50%);animation:dpkToast .3s cubic-bezier(.22,1,.36,1) both}
.dpk-spin{animation:dpkSpin .7s linear infinite}
.dpk-press:active{transform:scale(.97)}
.dpk-divtabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-top:2px;padding-bottom:2px}
.dpk-divtabs::-webkit-scrollbar{display:none}
.dpk-divtab{flex:none;height:30px;padding:0 12px;border:1px solid #e4e7ec;border-radius:999px;background:#fff;color:#1e2a5a;font:inherit;font-size:12.5px;font-weight:600;white-space:nowrap;cursor:pointer}
.dpk-divtab.on{background:#1e2a5a;border-color:#1e2a5a;color:#fff}
.dpk-ghost:hover{background:#f3f4f6}
.dpk-primary:hover{background:#2b3a75}
.dpk-press:focus-visible,.dpk-ghost:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dpk-x::before{content:"";position:absolute;inset:-6px}
.dpk-x,.dpk-x:hover,.dpk-x:focus,.dpk-x:focus-visible,.dpk-x:active{background:transparent!important;outline:none!important;box-shadow:none!important;border:0!important}
.dpk-x:hover,.dpk-x:focus-visible{color:#1e2a5a}
.dpk-body{scrollbar-width:none}
.dpk-body::-webkit-scrollbar{display:none}
.dpk-hx{border:1px solid #eef0f4;border-radius:12px;overflow:hidden;background:#fff}
.dpk-hx-btn{background:#f8f9fb!important}
.dpk-hx-btn{transition:background .16s ${EASE};-webkit-tap-highlight-color:transparent}
.dpk-step+.dpk-step{border-top:1px solid #f1f2f6}
.dpk-hx-btn:hover{background:#f1f3f7!important}
.dpk-hx-btn:active{background:#eceef3!important}
.dpk-hx-btn:focus-visible{outline:2px solid #432dd7;outline-offset:-2px}
.dpk-tile{background:#eef2ff;color:#432dd7;box-shadow:0 0 0 0 rgba(67,45,215,0);transition:background .24s ${EASE},color .24s ${EASE},box-shadow .24s ${EASE},transform .24s cubic-bezier(.34,1.56,.64,1)}
.dpk-hx[data-open="true"] .dpk-tile{background:linear-gradient(145deg,#6d5df6,#432dd7);color:#fff;box-shadow:0 6px 12px -6px rgba(67,45,215,.7);transform:scale(1.06)}
.dpk-chev{background:#f4f5f9;color:#6a7282;transition:transform .28s ${EASE},background .24s ${EASE},color .24s ${EASE}}
.dpk-hx[data-open="true"] .dpk-chev{transform:rotate(180deg)}
.dpk-chev{background:transparent!important}
.dpk-panel{display:grid;grid-template-rows:0fr;transition:grid-template-rows .28s ${EASE}}
.dpk-hx[data-open="true"] .dpk-panel{grid-template-rows:1fr}
.dpk-box{opacity:0;transform:translateY(-6px);transition:opacity .24s ${EASE},transform .28s ${EASE}}
.dpk-hx[data-open="true"] .dpk-box{opacity:1;transform:none;transition-delay:.06s}
.dpk-rail{transform:scaleY(0);transform-origin:top;transition:transform .32s ${EASE}}
.dpk-dot{transform:scale(0);transition:transform .3s cubic-bezier(.34,1.56,.64,1)}
.dpk-txt{opacity:0;transform:translateX(-8px);transition:opacity .24s ${EASE},transform .28s ${EASE}}
.dpk-val{opacity:0;transition:opacity .24s ${EASE}}
.dpk-hx[data-open="true"] .dpk-rail{transform:scaleY(1);transition-delay:var(--dl,90ms)}
.dpk-hx[data-open="true"] .dpk-dot{transform:scale(1);transition-delay:var(--dl,90ms)}
.dpk-hx[data-open="true"] .dpk-txt{opacity:1;transform:none;transition-delay:var(--dl,90ms)}
.dpk-hx[data-open="true"] .dpk-val{opacity:1;transition-delay:var(--dl,90ms)}
@media (prefers-reduced-motion:reduce){
.dpk-rise,.dpk-fade,.dpk-pop,.dpk-toast{animation:none!important}
.dpk-hx,.dpk-hx *{transition:none!important}
.dpk-press:active{transform:none}
}
`;

const PLAIN_LABEL = "text-[10.5px] font-bold uppercase tracking-[.06em] text-[#99a1af]";

export function PeekStyles() {
  return <style href="elbrit-doctor-peek" precedence="default">{PEEK_CSS}</style>;
}

/* ------------------------------------------------------------- icons */

/* The design's own icon paths, at its stroke widths. */
const ICON = {
  pin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  hq: <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" />,
  code: <path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" />,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  down: <path d="m6 9 6 6 6-6" />,
  arrow: <path d="M7 17 17 7M9 7h8v8" />,
  visits: <><path d="M8 2v4M16 2v4" /><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M3 10h18" /><path d="m9 16 2 2 4-4" /></>,
  support: <><path d="M6 3h12" /><path d="M6 8h12" /><path d="m6 13 8.5 8" /><path d="M6 13h3" /><path d="M9 13c6.667 0 6.667-10 0-10" /></>,
  products: <><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></>,
  gifts: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  pob: <><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" /></>,
};

function Icon({ name, size = 16, stroke = 2, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`block flex-none ${className}`}
    >
      {ICON[name]}
    </svg>
  );
}

/* ------------------------------------------------------------- dates */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-03" -> a LOCAL date; `new Date("2026-09-03")` would be UTC midnight. */
function parseDay(value) {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  const t = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
  return Number.isNaN(t.getTime()) ? null : t;
}

/** "2026-09-03" -> "3 Sep 2026", the design's date form. */
function fday(value) {
  const t = parseDay(value);
  if (!t) return value ? String(value) : "";
  return t.getDate() + " " + MON[t.getMonth()] + " " + t.getFullYear();
}

/** "12 days ago" -- or "Today", "Yesterday", "In 3 days" for a planned call. */
function agoText(value) {
  const t = parseDay(value);
  if (!t) return "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((today - t) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days === -1) return "Tomorrow";
  if (days < 0) return `In ${-days} days`;
  return `${days} days ago`;
}

/**
 * True from 768px up -- the design's own line between "phone" and "desktop".
 *
 * Read on the FIRST render (this file only ever loads in the browser), so the
 * popup opens in the right shape straight away instead of starting as a
 * bottom sheet and jumping to the middle of a wide screen.
 */
const WIDE_QUERY = "(min-width: 768px)";
/**
 * A steady height for the centred popup on a computer -- the design system's
 * own rule for its sheets ("a steady height, so switching lists inside it or
 * a row expanding does not resize the box under the pointer"). The popup sits
 * in the middle of the window, so every change in its height moved the
 * header: "+ Add" swapping the history for the short Add locations form
 * dropped it ~170px, and the search results pushed it back up. Here the popup
 * never gets shorter while it is open: its tallest height so far becomes its
 * min-height (never more than the window allows). Content that is shorter
 * leaves room at the bottom; the footer stays pinned there. Reset on close and
 * for another doctor.
 *
 * A phone's bottom sheet follows the same rule, under its own 94dvh ceiling:
 * its top edge is what moves when it changes height, so "+ Add" used to drop
 * the header halfway down the screen and the first search results threw it
 * back up. So on a phone (`fill`) the sheet always takes its full height, and
 * the popup on a computer does too while the Add locations form is open: the
 * results list grows inside it and nothing moves.
 */
function useSteadyHeight(el, on, key, cap, fill) {
  // The tallest height so far, kept across Add / Cancel so closing the form
  // does not drop the sheet back down either. Reset per open and per doctor.
  const tall = useRef(0);
  useLayoutEffect(() => {
    tall.current = 0;
  }, [el, on, key, cap]);
  useLayoutEffect(() => {
    if (!el) return undefined;
    if (!on || typeof ResizeObserver !== "function") {
      el.style.minHeight = "";
      return undefined;
    }
    const grow = () => {
      if (fill) return;
      const h = el.offsetHeight;
      if (h > tall.current + 0.5) {
        tall.current = h;
        el.style.minHeight = `min(${h}px, ${cap})`;
      }
    };
    if (fill) {
      el.style.minHeight = cap;
    } else {
      grow();
    }
    const ro = new ResizeObserver(grow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, on, key, cap, fill]);
  // Cleared when the popup closes or unmounts.
  useLayoutEffect(() => {
    if (!el || !on) return undefined;
    return () => {
      el.style.minHeight = "";
    };
  }, [el, on, key]);
}

function useIsWide() {
  const [wide, setWide] = useState(
    () => typeof window !== "undefined" && window.matchMedia(WIDE_QUERY).matches
  );
  useEffect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    const sync = () => setWide(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return wide;
}

/**
 * True when the City | HQ | Code strip is wider than the popup.
 *
 * The design's columns never break a word: a long city simply takes room from
 * the HQ beside it. That is right for almost every doctor, but ERP has names
 * the design's sample does not ("Thiruvananthapuram" next to "Tiruchirappalli
 * East"), and on a 360px phone the two together pushed the Code box off the
 * side of the sheet. CSS alone cannot say "keep words whole unless they do not
 * fit", so the strip is measured: it is laid out the design's way first, and
 * only if that overflows is it told to squeeze (see STRIP_SQUEEZED).
 *
 * `contentKey` changes with the doctor, and the width with the phone being
 * turned; either one starts again from the design's columns.
 */
function useOverflows(ref, contentKey) {
  const [over, setOver] = useState(false);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  useLayoutEffect(() => { setOver(false); }, [contentKey, width]);
  // Measures only the design's layout, and squeezing does not change the
  // strip's own width, so the two effects cannot chase each other.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !over && el.scrollWidth > el.clientWidth + 1) setOver(true);
  }, [ref, over, contentKey, width]);
  return over;
}

// The design's columns: City and HQ share the room, neither narrower than its
// longest word; Code takes what it needs.
const STRIP_DESIGN = "grid-cols-[minmax(min-content,1fr)_minmax(min-content,1fr)_auto]";
// When that does not fit: City and HQ may go narrower than a word (the word
// then breaks), and whichever has more to say gets more of the room.
const STRIP_SQUEEZED = "grid-cols-[minmax(0,auto)_minmax(0,auto)_auto]";

/* ------------------------------------------------------ history parts */

/*
 * The history the legacy "Dr. Information" screen showed, inside this popup.
 *
 * It reads through useDoctorDetail -- the SAME reads and derivations the
 * doctor detail page uses -- so a figure here can never disagree with the
 * figure on that page. The read only happens once a card is actually opened.
 *
 * ROLE SCOPING lives in that read (loadDoctor.js -> scopeRawRows): the rows
 * arriving here are already only the ones this reader may see. That is why
 * the department tabs could go without widening anything -- they only ever
 * chose AMONG rows the reader was already allowed.
 *
 * WHAT THE LEGACY SCREEN HAD THAT ERP DOES NOT: "Last 5 Visit Remarks" has no
 * source (Event carries no remarks field of its own), so the section is left
 * out. "Sample" is the same story, so that section shows what ERP does hold --
 * the service rows that record gifts, gadgets and cards.
 */

/**
 * One collapsible history section, as the design draws it: icon tile, title,
 * arrow. Nothing else sits on the title -- what a section holds, or that it is
 * not shown at the reader's level, is said inside it once it is opened.
 *
 * Open / closed is kept by the dialog, in one place, not by each section.
 *
 * The body stays mounted and collapses to zero height (grid 0fr -> 1fr), which
 * is what lets it open and close smoothly; `inert` keeps a closed body out of
 * the tab order and away from screen readers.
 */
function Section({ id, index, icon, title, count, open, onToggle, children }) {
  const panelId = useId();
  return (
    <div
      role="listitem"
      data-open={open ? "true" : "false"}
      className="dpk-hx dpk-rise"
      style={{ animationDelay: `${40 + index * 45}ms` }}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        aria-controls={panelId}
        className="dpk-hx-btn box-border flex min-h-[44px] w-full cursor-pointer items-center gap-3 border-0 bg-transparent py-2 pl-3.5 pr-2.5 text-left"
      >
        <span className="min-w-0 flex-1 text-[14px] font-semibold leading-5 text-[#1e2a5a] [text-wrap:pretty]">
          {title}
        </span>
        {count ? <span className="flex-none text-[12.5px] font-medium tabular-nums text-[#6a7282]">{count}</span> : null}
        <span aria-hidden="true" className="dpk-chev grid h-7 w-7 flex-none place-items-center rounded-full">
          <Icon name="down" size={15} stroke={2.3} />
        </span>
      </button>
      <div id={panelId} inert={!open} className="dpk-panel">
        <div className="min-h-0 overflow-hidden">
          {/* Indented to line up with the title, not the icon tile. */}
          <div className="dpk-box flex flex-col border-t border-[#eef0f4] bg-white px-3.5 py-1">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * One row of a timeline: a dot on a vertical rail, a main line, an optional
 * second line, and a value on the right. The first dot is filled -- it is the
 * latest entry. `j` is the row's place, which staggers its entrance.
 */
function Step({ as: Tag = "div", j, first, last, main, sub, right }) {
  return (
    <Tag
      className="dpk-step relative box-border flex min-h-[44px] items-center gap-3 py-[7px]"
      style={{ "--dl": `${90 + j * 60}ms` }}
    >
      <span className="dpk-txt flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-[13.5px] font-medium leading-5 text-[#1e2a5a]">{main}</span>
        {sub ? <span className="text-[11.5px] leading-4 text-[#6a7282]">{sub}</span> : null}
      </span>
      {right ? (
        <span className="dpk-val flex-none whitespace-nowrap text-[13px] font-bold leading-5 tabular-nums text-[#364153]">
          {right}
        </span>
      ) : null}
    </Tag>
  );
}

const Empty = ({ what }) => <span className="block py-2 text-[12.5px] leading-5 text-[#6a7282]">{what}</span>;

/** "2026-11-25" -> "25-Nov-2026", the date as the live app writes it. */
function dashDay(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? ""));
  if (!m) return String(d ?? "");
  return `${m[3]}-${MON[Number(m[2]) - 1] ?? m[2]}-${m[1]}`;
}

/** 2194 -> "₹2,194", whole rupees as the live app writes them. */
function inr(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

/** A support period ("2026-11", "Nov 2026", "November 2026") -> "2026 November". */
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function monthName(p) {
  const t = String(p ?? "").trim();
  let m = /^(\d{4})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]} ${MONTH_FULL[Number(m[2]) - 1] ?? m[2]}`;
  m = /^([A-Za-z]{3,})\.?\s+(\d{4})$/.exec(t);
  if (m) {
    const i = MONTH_FULL.findIndex((x) => x.toLowerCase().startsWith(m[1].slice(0, 3).toLowerCase()));
    if (i >= 0) return `${m[2]} ${MONTH_FULL[i]}`;
  }
  return t;
}

const RESTRICTED_TEXT = "Not shown at your level.";

// The history card's frame, shared by the real sections and their placeholder
// so the one replaces the other without the box moving.
const HISTORY_BOX = "flex flex-col gap-2.5";

// One bar per section, as long as that section's title roughly is:
// Last 3 Visit · Last 6 Month Support · Last 6 Month Product Wise Support ·
// Last Product, Gift & Sample · Last 3 POB.
const SKELETON_TITLES = ["34%", "56%", "86%", "70%", "30%"];

/**
 * The history while it is being read: the five sections as they will appear,
 * closed, with grey shimmering bars where the icon, title and arrow go. Same
 * frame, same row height, same dividers, so when the real sections arrive
 * nothing on the sheet jumps. The shimmer stops under "reduce motion".
 */
function HistorySkeleton() {
  return (
    <div role="status" className={HISTORY_BOX}>
      <style href={SKELETON_CSS_HREF} precedence="default">{SKELETON_CSS}</style>
      <span className="sr-only">Loading history…</span>
      {SKELETON_TITLES.map((width, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="dpk-hx box-border flex min-h-[58px] items-center gap-3 py-2.5 pl-3.5 pr-3"
        >
          <span className="dr-sk h-9 w-9 flex-none rounded-[11px]" />
          <span className="flex min-w-0 flex-1">
            <span className="dr-sk h-[13px] rounded-md" style={{ width }} />
          </span>
          <span className="dr-sk h-7 w-7 flex-none rounded-full" />
        </div>
      ))}
    </div>
  );
}

function PeekHistory({ doctor, erpUrl, authToken, employee, openSections, onToggleSection, department = "", onDivisions }) {
  const c = useDoctorDetail({ doctor, erpUrl, authToken, employee, period: "all", department });
  // Declared BEFORE the early returns below: React counts hooks by call order.
  const [openItem, setOpenItem] = useState(null);
  // The doctor's departments, for the tabs under Coverage (the parent draws
  // them; the choice comes back as `department`).
  const divKey = (c?.divisions ?? []).filter((d) => d.key !== "all").map((d) => d.key + "=" + d.label).join("|");
  useEffect(() => {
    onDivisions?.((c?.divisions ?? []).filter((d) => d.key !== "all").map((d) => ({ key: d.key, label: d.label })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [divKey]);

  if (!c) return null;
  if (c.loading && !c.ready) return <HistorySkeleton />;

  const money = c.money;
  const mine = c.viewer?.employee ?? null;
  // ERP itself refused one of the reads (a permission error on that doctype).
  const denied = c.denied ?? {};

  // Already narrowed to what this reader may see (see ROLE SCOPING above).
  const visitsIn = c.visits ?? [];
  const supportIn = c.support ?? [];
  const pobsIn = c.pobs ?? [];
  const serviceIn = c.service ?? [];

  /*
   * Grouped by WHO, three dates each, the way the screen this replaces did it:
   *   Self   22 Apr 2026, 6 Jun 2026, 8 Aug 2026
   *   BE     20 May 2026, 6 Jun 2026, 8 Aug 2026
   * "Self" is the reader's own calls; everyone else groups under their seat, so
   * a manager sees their own line and their team's separately rather than three
   * rows that happen to be whoever went most recently.
   *
   * A joint visit arrives as one row per person, so an RBM who joined a BE's
   * call is listed under RBM as well as the BE under BE. Two people of the
   * same role on one call still count as ONE date for that role.
   */
  const visitGroups = (() => {
    const g = new Map();
    const seen = new Set();
    visitsIn.forEach((v) => {
      const k = v.employee && v.employee === mine ? "Self" : (v.role || "Unassigned");
      if (seen.has(k + "|" + v.id)) return;
      seen.add(k + "|" + v.id);
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(v);
    });
    return [...g.entries()]
      .sort((a, b) => (a[0] === "Self" ? -1 : b[0] === "Self" ? 1 : 0))
      .map(([who, rows]) => ({ who, rows: rows.slice(0, 3) }));
  })();

  // Support is one row per PRODUCT; the month view sums them by period.
  const byMonth = new Map();
  supportIn.forEach((r) => {
    const k = r.p ?? r.d;
    if (!k) return;
    byMonth.set(k, (byMonth.get(k) ?? 0) + (r.amt ?? 0));
  });
  const months = [...byMonth.entries()].slice(0, 6);

  const byProduct = new Map();
  supportIn.forEach((r) => {
    const k = r.item || r.brand;
    if (!k) return;
    byProduct.set(k, (byProduct.get(k) ?? 0) + (r.amt ?? 0));
  });
  const products = [...byProduct.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  // POB rows are one per LINE, so they are folded back to their quotation.
  const byQuote = new Map();
  pobsIn.forEach((r) => {
    const k = r.quotation ?? r.id;
    const e = byQuote.get(k) ?? { d: r.d, chemist: r.chemist, amt: 0, lines: 0 };
    e.amt += r.amt ?? 0; e.lines += 1;
    byQuote.set(k, e);
  });
  const pobs = [...byQuote.values()].slice(0, 3);

  const gifts = serviceIn.slice(0, 5);

  /*
   * A product's own months. Support arrives as one row per product per month,
   * so the product list sums them and this splits one product back out again --
   * no second read, and the two can never disagree because they are the same
   * rows added up differently.
   */
  const monthsFor = (item) => {
    const m = new Map();
    supportIn.forEach((r) => {
      if ((r.item || r.brand) !== item) return;
      const k = r.p ?? r.d;
      if (!k) return;
      m.set(k, (m.get(k) ?? 0) + (r.amt ?? 0));
    });
    return [...m.entries()];
  };

  const giftsRestricted = !c.canSeeService || !!denied.service;
  const sectionProps = (id, index) => ({ id, index, open: openSections.has(id), onToggle: onToggleSection });

  // One running count per section, so a row's entrance follows the row above
  // it even when the rows sit in separate groups.

  return (
    <div role="list" aria-label="Doctor history" className={HISTORY_BOX}>
      <Section icon="visits" title="Last 3 Visit" count={denied.visits ? 0 : visitsIn.length} {...sectionProps("visits", 0)}>
        {/* As the live app shows it: one row per WHO (Self, ABM, RBM ...), its
            last three dates stacked on the right. */}
        {denied.visits ? <Empty what={RESTRICTED_TEXT} /> : visitGroups.length ? visitGroups.map((g) => (
          <div key={g.who} className="dpk-step flex items-start justify-between gap-3 py-2.5">
            <span className="dpk-txt text-[14px] font-semibold leading-5 text-[#1e2a5a]">{g.who}</span>
            <span className="dpk-val flex flex-col items-end gap-1 text-[12.5px] font-medium leading-[18px] tabular-nums text-[#6a7282]">
              {g.rows.map((v) => (
                <span key={v.id}>
                  {dashDay(v.d)}
                  {v.made === false ? " · planned" : ""}
                </span>
              ))}
            </span>
          </div>
        )) : <Empty what="No visits recorded." />}
      </Section>

      <Section
        icon="support"
        title="Last 6 Month Support"
        count={!denied.support && months.length ? inr(months.reduce((a, [, amt]) => a + (amt || 0), 0)) : ""}
        {...sectionProps("support", 1)}
      >
        {denied.support ? <Empty what={RESTRICTED_TEXT} /> : months.length ? months.map(([label, amt], i) => (
          <Step key={label} j={i} first={i === 0} last={i === months.length - 1} main={monthName(label)} right={inr(amt)} />
        )) : <Empty what="No support booked." />}
      </Section>

      <Section
        icon="products"
        title="Last 6 Month Product Wise Support"
        count={!denied.support && products.length ? `${products.length} ${products.length === 1 ? "product" : "products"}` : ""}
        {...sectionProps("products", 2)}
      >
        {denied.support ? <Empty what={RESTRICTED_TEXT} /> : products.length ? products.map(([item, amt], i) => {
          const open = openItem === item;
          const rows = open ? monthsFor(item) : [];
          return (
            <div key={item} className="dpk-step flex flex-col">
              {/* A product row opens onto its own months. The design's rows are
                  not pressable; this keeps a breakdown the popup already had. */}
              <button
                type="button"
                onClick={() => setOpenItem(open ? null : item)}
                aria-expanded={open}
                className="dpk-press dpk-ghost -mx-1 block cursor-pointer rounded-lg border-0 bg-transparent px-1 text-left"
              >
                <Step
                  as="span"
                  j={i}
                  first={i === 0}
                  last={i === products.length - 1}
                  main={
                    <span className="inline-flex max-w-full items-center gap-2">
                      <Icon name="down" size={13} stroke={2.3} className={`flex-none text-[#8a93a3] transition-transform ${open ? "" : "-rotate-90"}`} />
                      <span className="min-w-0">{item}</span>
                    </span>
                  }
                  right={inr(amt)}
                />
              </button>
              {open ? (
                <div className="mb-2 ml-[21px] flex flex-col gap-1 rounded-[10px] bg-[#f7f8fb] px-2.5 py-2">
                  {rows.length ? rows.map(([label, v]) => (
                    <span key={label} className="flex items-baseline justify-between gap-3 text-[12px] leading-4 text-[#6a7282]">
                      <span className="min-w-0">{monthName(label)}</span>
                      <span className="flex-none font-semibold tabular-nums text-[#364153]">{inr(v)}</span>
                    </span>
                  )) : <span className="text-[12px] leading-4 text-[#6a7282]">No months recorded.</span>}
                </div>
              ) : null}
            </div>
          );
        }) : <Empty what="No product lines recorded." />}
      </Section>

      <Section icon="gifts" title="Last Product, Gift & Sample" count={giftsRestricted ? "" : gifts.length} {...sectionProps("gifts", 3)}>
        {giftsRestricted ? <Empty what={RESTRICTED_TEXT} /> : gifts.length ? gifts.map((g, i) => (
          <Step
            key={g.id ?? i}
            j={i}
            first={i === 0}
            last={i === gifts.length - 1}
            /* `kind` is Doctor Service's own service_name -- Cash, GIFT CARD,
               EMI TAKEOVER, Dinner, Travel, gold. It reads as the thing that
               was actually given, which is the point of the section. */
            main={g.kind || "Service"}
            /* Date and division only. The row's remarks stay out: ERP's are
               whole sentences, three wrapped lines in a popup meant to be skimmed. */
            sub={[dashDay(g.d), g.div].filter(Boolean).join(" · ")}
            right={g.amt != null ? inr(g.amt) : ""}
          />
        )) : <Empty what="Nothing recorded." />}
      </Section>

      <Section icon="pob" title="Last 3 POB" count={denied.pobs ? "" : pobs.length} {...sectionProps("pob", 4)}>
        {denied.pobs ? <Empty what={RESTRICTED_TEXT} /> : pobs.length ? pobs.map((q, i) => (
          <Step
            key={i}
            j={i}
            first={i === 0}
            last={i === pobs.length - 1}
            /* The design's row, exactly: date, how long ago, amount. The
               chemist's name and the line count used to ride on the second
               line, but on a 360px phone that line wrapped to three and the
               row stopped looking like the design's. Both are on the doctor
               detail page, one press away. */
            main={dashDay(q.d)}
            sub={agoText(q.d)}
            right={inr(q.amt)}
          />
        )) : <Empty what="No POB tagged." />}
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------ header */

const CELL = "flex min-w-0 flex-col gap-1 px-3 py-2.5";
const CELL_LABEL = "inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold leading-[1.2] text-[#6a7282]";
const CELL_VALUE = "text-[14px] font-semibold leading-[1.3] text-[#1e2a5a]";

function InfoCell({ icon, label, value, divided = false }) {
  return (
    <div className={`${CELL} ${divided ? "border-l border-[#eef0f5]" : ""}`}>
      <span className={CELL_LABEL}>
        <Icon name={icon} size={12} className="text-[#432dd7]" />
        {label}
      </span>
      <span className={`${CELL_VALUE} [overflow-wrap:break-word]`}>{value || "Not set"}</span>
    </div>
  );
}

/* ------------------------------------------------------------ dialog */

/** Drawer.Title's stand-in when the popup is a PeekCards card (no Drawer around it). */
function CardTitle({ render, children }) {
  return React.cloneElement(render, undefined, children);
}

export default function DoctorPeekDialog({
  open,
  onOpenChange,
  // The doctor on screen, as components/doctorRow.js derives it.
  doctor,
  // True for a moment after the code was copied; undefined handler = no copying.
  copied = false,
  onCopyCode,
  // Passed straight through from DoctorCard, which already has all three.
  erpUrl,
  authToken,
  employee,
  detailLabel = "Doctor detail",
  onOpenDetail,
  // Opens the Plan visit sheet for this doctor ("Add to plan" in the footer).
  onPlanVisit,
  // The "Clinics & hospitals" section and the Visiting card. Off: their Save /
  // Upload show "Demo – not saved" and send nothing. On: each is sent for
  // approval as an ERP "Visiting Cards" request; nothing is written to the
  // doctor or its Address directly. (Inactivate has its own switch in DoctorList.)
  saveClinicsToErp = false,
  // The doctor list's new card: the header then shows what that card shows
  // (code, ROI, speciality · HQ · Need · Since, issues and tags, visits with
  // POB) from the card's own figures (`metrics`). Clinics stay listed below.
  planFace = false,
  metrics,
  // Drawn as one card of PeekCards (DoctorPeekCards.jsx) instead of its own
  // drawer: no drawer, no close button (the card has its own), the footer's
  // buttons go into the card's bottom bar (barSlot), and onBusy(true) while a
  // sheet opened from it (the clinic drawer, the card check) is up.
  asCard = false,
  barSlot = null,
  onBusy,
}) {
  const panelRef = useRef(null);
  // The popup element as state too: the Drawer can mount it a render after
  // `open`, and useSteadyHeight has to see it arrive.
  const [panelEl, setPanelEl] = useState(null);
  const setPanel = useCallback((node) => {
    panelRef.current = node;
    setPanelEl(node);
  }, []);
  const titleId = useId();

  const {
    code = "",
    name = "",
    shownName,
    speciality = "",
    hq = "",
    city = "",
    category = "",
    qualification = "",
    initials = "?",
    tone,
    row,
  } = doctor ?? {};
  // The card hands its colours over; otherwise they come from the speciality,
  // by the same table, so the popup always matches the card.
  const hex = (tone ?? toneOf(speciality)).hex;

  /*
   * Opening the detail page is a ROUTE CHANGE, and a route change on this app
   * is not instant: the page has to mount and make its own ERP reads. Without
   * this the reader pressed "Doctor detail", nothing on screen acknowledged it,
   * and the natural response is to press it again.
   *
   * The state is cleared when the dialog closes -- which is what happens on a
   * successful navigation -- and by a timer, so a page that wires the handler
   * but never actually navigates is left with a working button rather than a
   * permanently disabled one.
   */
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!open) { setOpening(false); return undefined; }
    if (!opening) return undefined;
    const t = setTimeout(() => setOpening(false), 10000);
    return () => clearTimeout(t);
  }, [open, opening]);

  // Every section starts closed, as the design has it.
  const [openSections, setOpenSections] = useState(() => new Set());
  // Department tabs under Coverage: "" = All (the user, 16 Dec 2026).
  // Kept per doctor, never reset by an effect: the history reports its
  // departments before a parent effect would run, and a reset wiped them.
  const [divsFor, setDivsFor] = useState({ code: "", list: [] });
  const [divFor, setDivFor] = useState({ code: "", key: "" });
  const divs = divsFor.code === code ? divsFor.list : [];
  const div = divFor.code === code ? divFor.key : "";
  const setDiv = (key) => setDivFor({ code, key });
  const setDivs = (list) => setDivsFor({ code, list });
  const toggleSection = useCallback((id) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const close = useCallback(() => onOpenChange?.(false), [onOpenChange]);

  // The design's toast for Save / Upload, drawn inside the popup.
  const [toastNode, flash] = useToast(asCard ? null : panelRef.current);

  // The "Clinic" section and its Add locations form (DoctorLocationsSheet).
  // A new address is titled with the doctor's own name, as ERP's are.
  // What the AI read off a visiting card, shown in the Clinic section:
  // null | { status: "reading" } | { status: "read" | "sent", place, address, type, ... }
  const [vcRead, setVcRead] = useState(null);
  useEffect(() => setVcRead(null), [code]);
  // One card per doctor: a card already sent (pending or approved, in ERP or
  // just now) greys out the Visiting card button. A rejected one allows again.
  const [vcSent, setVcSent] = useState(null); // null | { status }
  useEffect(() => {
    setVcSent(null);
    if (!code) return undefined;
    let on = true;
    import("./doctorSave").then(({ findDoctorCard }) =>
      findDoctorCard({ erpUrl, authToken }, code).then((hit) => on && hit && setVcSent({ status: String(hit.status || "Pending"), image: hit.card_image || "" })),
    );
    return () => {
      on = false;
    };
  }, [code, erpUrl, authToken]);

  // The visiting card (DoctorVisitingCard): shown here at once; with the
  // switch on it is also sent for approval (ERP "Visiting Cards"), never
  // written to the doctor itself. Off: "Demo – not saved".
  // A card is read first and must carry this doctor's name; then the rep
  // checks the details read from it and sends those (DoctorVisitingCard).
  const [vcard, keepVcard] = useVisitingCard({ erpUrl, authToken }, code);
  const [vcCheck, setVcCheck] = useState(null); // { file, checked } while confirming
  const [vcSending, setVcSending] = useState(false);
  const vcName = doctor?.rawName || name;
  // A card that can't be read / matched / saved: a strip under the row with
  // "Raise help", which opens the same Help drawer with the problem written
  // and the photo attached (the user, 16 Dec 2026).
  const [vcFail, setVcFail] = useState(null); // { why, file }
  const [vcHelp, setVcHelp] = useState(null); // the Help draft while open
  useEffect(() => {
    setVcFail(null);
    setVcHelp(null);
  }, [code]);
  const failVcard = (why, file) => setVcFail({ why: String(why || "The card couldn't be saved."), file });
  const raiseVcHelp = async () => {
    const f = vcFail;
    if (!f) return;
    let file = null;
    try {
      const { shrinkPhoto } = await import("./doctorSave");
      const small = f.file ? await shrinkPhoto(f.file) : null;
      if (small?.blob) file = new File([small.blob], "visiting-card.jpg", { type: small.blob.type || "image/jpeg" });
    } catch {
      file = f.file || null;
    }
    setVcHelp({ text: "", file, placeholder: "What's wrong?", context: `Visiting card not saved: ${f.why}` });
  };
  const pickVcard = (file) => {
    if (!file || !String(file.type || "").startsWith("image/")) return;
    setVcFail(null);
    setVcRead({ status: "reading" });
    checkCard({ creds: { erpUrl, authToken }, doctorName: vcName, file }).then(
      (r) => {
        if (r.same) {
          setVcRead(null);
          failVcard(`This card photo was already saved (${r.same}).`, file);
        } else if (!r.ok) {
          setVcRead(null);
          failVcard(r.why, file);
        } else {
          setVcRead({ status: "read", ...detailsOf(r.card) });
          setVcCheck({ file, checked: r });
        }
      },
      (e) => {
        setVcRead(null);
        failVcard(e?.message || "Couldn't read the card.", file);
      },
    );
  };
  // Save: the doctor's speciality is set from the card, and the card kept in
  // ERP with its photo, degree and the old speciality (the user, 16 Dec 2026:
  // name, speciality and degree only; no clinic or address from the card).
  const [specNow, setSpecNow] = useState("");
  useEffect(() => setSpecNow(""), [code]);
  const sendVcard = (details) => {
    const job = vcCheck;
    if (!job) return;
    if (!saveClinicsToErp) {
      keepVcard(job.file);
      setVcRead(null);
      setVcCheck(null);
      flash("Card checked", true);
      return;
    }
    setVcSending(true);
    sendCheckedCard({ creds: { erpUrl, authToken }, code, checked: job.checked, details }).then(
      (r) => {
        keepVcard(job.file);
        setVcSent({ status: String(r?.status || "Pending") });
        setVcRead(null);
        setVcSending(false);
        setVcCheck(null);
        markVerified(code);
        if (r?.changed) setSpecNow(String(r.speciality || ""));
        flash(r?.changed ? `Card saved · speciality ${specialityLabel(r.old_speciality) || "none"} → ${specialityLabel(r.speciality)}` : "Visiting card saved");
      },
      (e) => {
        setVcSending(false);
        setVcRead(null);
        setVcCheck(null);
        failVcard(e?.message || "Couldn't save the card.", job.file);
      },
    );
  };

  // The visiting card is its own row under "Need help?" in the popup, not in
  // the clinic / hospital drawer (the user, 16 Dec 2026); one card per doctor.
  const vcDoneLabel = vcSent ? (/approv/i.test(vcSent.status) ? "Card approved" : /appl/i.test(vcSent.status) ? "Card saved" : "Card sent") : vcard ? "Card added" : "";
  const vcBusy = vcRead?.status === "reading" || Boolean(vcCheck);
  // One "Verify profile" button -> Take photo / Upload from device (TA/DA's
  // bill picker, field-bills.jsx useBillPicker); a computer goes to the files.
  const vcCamRef = useRef(null);
  const vcFileRef = useRef(null);
  const [vcAsk, setVcAsk] = useState(false);
  const askVcard = () => {
    if (typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches) vcFileRef.current?.click();
    else setVcAsk(true);
  };
  const openVcInput = (ref) => {
    setVcAsk(false);
    ref.current?.click();
  };
  const onVcInput = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) pickVcard(f);
  };
  // View (the user, 16 Dec 2026): the saved card read-only, as on the save
  // screen, with Raise help. The record is read fresh from ERP; the photo is
  // the one taken here, else ERP's (private file, via the app's file route).
  const [vcView, setVcView] = useState(null); // { url, rec }
  const [vcViewBusy, setVcViewBusy] = useState(false);
  const viewVcard = () => {
    setVcViewBusy(true);
    import("./doctorSave")
      .then(async ({ findDoctorCard, fetchCardPhoto }) => {
        const rec = await findDoctorCard({ erpUrl, authToken }, code);
        const url = vcard?.url || (rec?.card_image ? await fetchCardPhoto({ erpUrl, authToken }, rec.card_image) : "");
        return { rec, url };
      })
      .then(
        ({ rec, url }) => {
          setVcViewBusy(false);
          if (!rec && !url) return flash("Couldn't open the card. Try again.", "error");
          setVcView({ rec, url });
        },
        () => {
          setVcViewBusy(false);
          flash("Couldn't open the card. Try again.", "error");
        },
      );
  };
  // Raise help from the saved card: the same Help drawer, empty for the rep's
  // words, with the card's number and photo going along.
  const helpFromView = async () => {
    const v = vcView;
    if (!v) return;
    let file = null;
    try {
      if (v.url) {
        const blob = await (await fetch(v.url)).blob();
        file = new File([blob], "visiting-card.jpg", { type: blob.type || "image/jpeg" });
      }
    } catch {
      file = null;
    }
    const r = v.rec || {};
    setVcView(null);
    // Nothing written for them: the rep says what's wrong; the card goes along.
    setVcHelp({ text: "", file, placeholder: "What's wrong with this card?", context: `Visiting card${r.name ? ` ${r.name}` : ""}` });
  };
  const clinics = useClinics({
    code, doctorName: doctor?.rawName || name, erpUrl, authToken, saveClinicsToErp, flash, inline: true,
  });

  const wide = useIsWide();
  // The same ceilings as the popup's own max-height classes below.
  useSteadyHeight(
    panelEl,
    Boolean(open) && !asCard,
    code,
    wide ? "min(720px, calc(100dvh - 48px))" : "94dvh",
    // A phone's sheet is always its full height: one steady size whether it
    // shows the history, the Add form or a long list of search results.
    !wide || Boolean(clinics.editing)
  );
  // A sheet opened from the card: PeekCards holds still (no swipe, no close) under it.
  const busyNow = Boolean(clinics.drawerOpen || vcCheck);
  useEffect(() => {
    onBusy?.(busyNow);
  }, [busyNow, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);
  const TitleEl = asCard ? CardTitle : Drawer.Title;
  // The DR code, tap to copy: beside the name in a peek card, on the line below otherwise.
  const codeEl = code ? (
    onCopyCode ? (
      <button
        type="button"
        onClick={onCopyCode}
        aria-label={`Copy code ${code}`}
        title="Copy code"
        className="dpk-press inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent p-0 text-[12.5px] font-medium tabular-nums text-[#98a2b3]"
      >
        {code}
        <Icon name="copy" size={12} />
      </button>
    ) : (
      <span className="tabular-nums text-[12.5px] text-[#98a2b3]">{code}</span>
    )
  ) : null;
  const ContentEl = asCard ? "div" : Drawer.Content;
  const cityL = titleCase(city);
  // The coverage rows (department at HQ) deriveDoctor read from the row.
  const coverage = doctor?.roleRows ?? [];
  // "HQ-CHENNAI" -> "Chennai", the same words the card shows.
  const hqL = titleCase(stripHqPrefix(hq));
  const title = shownName || name || "Unnamed doctor";

  // A visiting card sent (or added) for this doctor: the card says Verified
  // and its button goes, leaving Doctor detail alone (the user, 15 Dec 2026).
  const vcDone = Boolean(vcSent || vcard);
  const footerEl = (
    clinics.editing ? (
          <div className="flex-none border-t border-[#f1f2f6] bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
            {clinics.footer}
          </div>
        ) : onOpenDetail || code ? (
          <div
            className={asCard ? "" : "flex-none border-t border-[#f1f2f6] bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3"}
            // Add to plan beside Doctor detail; the visiting card now lives in
            // the Add / Edit clinic drawer (the user, 16 Dec 2026).
            style={{ display: "grid", gridTemplateColumns: code && onPlanVisit && onOpenDetail ? "repeat(2,minmax(0,1fr))" : "minmax(0,1fr)", gap: 8 }}
          >
            {code && onPlanVisit ? (
              <button
                type="button"
                onClick={() => onPlanVisit()}
                className="dpk-press dpk-ghost box-border inline-flex h-12 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-[#d9dcea] bg-white px-3 text-[15px] font-semibold text-[#1e2a5a]"
              >
                <CalendarPlus size={17} aria-hidden="true" />
                Add to plan
              </button>
            ) : null}
            {onOpenDetail ? (
            <button
              type="button"
              onClick={() => { setOpening(true); onOpenDetail(); }}
              disabled={opening}
              aria-busy={opening || undefined}
              className="dpk-press dpk-primary box-border inline-flex h-12 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-[12px] border-0 bg-[#1e2a5a] px-3.5 text-[15px] font-semibold text-white shadow-[0_10px_20px_-12px_rgba(30,42,90,.8)] disabled:cursor-wait disabled:opacity-70"
            >
              {opening ? (
                <>
                  <span aria-hidden="true" className="dpk-spin block h-3.5 w-3.5 rounded-full border-2 border-white/40 border-t-white" />
                  Opening…
                </>
              ) : (
                <>
                  {detailLabel}
                  <Icon name="arrow" size={16} />
                </>
              )}
            </button>
            ) : null}
          </div>
        ) : null
  );
  const copiedEl = (
          <div
            role="status"
            className={`dpk-toast ${asCard ? "fixed z-[2147483000]" : "absolute z-50"} bottom-6 left-1/2 box-border flex max-w-[calc(100%-32px)] items-center gap-2.5 whitespace-nowrap rounded-[10px] bg-[#1e2a5a] px-4 py-[11px] text-[14px] font-medium text-white shadow-[0_16px_36px_-12px_rgba(30,42,90,.6)]`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="flex-none">
              <circle cx="12" cy="12" r="10" fill="#34d399" />
              <path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#1e2a5a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {code} copied
          </div>
  );
  const inner = (
    <>
        {/* The grab bar sits on the speciality's colour, so the header reads as
            one block from the very top edge. Phone only. */}
        {asCard ? null : (
          <div aria-hidden="true" className="flex flex-none justify-center rounded-t-[20px] bg-white pt-2 md:hidden">
            <Drawer.Handle className="m-0 h-1 w-10 rounded bg-[rgba(30,42,90,.22)]" />
          </div>
        )}

        {/* HEADER — fades down from the speciality's colour. The design's own
            row: avatar, then the name over its pills, with the close button
            pinned to the top-right corner. */}
        <div className={`relative flex-none border-b border-[#eef0f4] bg-white pb-3.5 pl-5 ${asCard ? "pr-14 pt-4" : "pr-14 pt-3 md:pt-4"}`}>
          <div className="flex items-start gap-3.5">
            {/* As a peek card: no initials circle; the code sits beside the name (the user, 16 Dec 2026). */}
            {asCard ? null : (
              <div
                aria-hidden="true"
                className="dpk-pop grid h-12 w-12 flex-none place-items-center rounded-full text-[16px] font-bold tracking-[.02em]"
                style={{ background: hex.avatar, color: hex.text }}
              >
                {initials}
              </div>
            )}

            {planFace ? (
              <div className="flex min-w-0 flex-1 flex-col gap-[5px] pt-0.5">
                {/* Design B: the name, then speciality · HQ · code on one line. */}
                {asCard ? (
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <TitleEl
                      render={<h2 id={titleId} className="m-0 text-[17px] font-bold leading-[1.25] tracking-[-.01em] text-[#1e2a5a] [overflow-wrap:anywhere]" />}
                    >
                      {title}
                    </TitleEl>
                    {codeEl}
                  </div>
                ) : (
                  <TitleEl
                    render={<h2 id={titleId} className="m-0 text-[17px] font-bold leading-[1.25] tracking-[-.01em] text-[#1e2a5a] [overflow-wrap:anywhere]" />}
                  >
                    {title}
                  </TitleEl>
                )}
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#5d6779]">
                  {specNow || speciality ? (
                    <span
                      className="inline-block whitespace-nowrap rounded-[6px] px-[7px] py-[2px] text-[10.5px] font-bold leading-[1.35] tracking-[.04em]"
                      style={{ background: hex.chip, color: hex.text }}
                    >
                      {specialityLabel(specNow || speciality)}
                    </span>
                  ) : null}
                  {vcDone ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#abefc6] bg-[#ecfdf3] px-[7px] py-[1px] text-[10.5px] font-bold leading-[1.35] tracking-[.02em] text-[#067647]">
                      <Icon name="check" size={11} />
                      Verified
                    </span>
                  ) : null}
                  {hq ? <span className="whitespace-nowrap">{hq}</span> : null}
                  {asCard ? null : codeEl}
                </div>
              </div>
            ) : (
            <div className="flex min-w-0 flex-1 flex-col items-start gap-[7px] pt-0.5">
              {/* Not truncated: room to read the whole name is half the point
                  of opening this. */}
              <TitleEl
                render={<h2 id={titleId} className="m-0 text-[17px] font-bold leading-[1.25] tracking-[-.01em] text-[#1e2a5a] [overflow-wrap:anywhere]" />}
              >
                {title}
              </TitleEl>
              {specNow || speciality ? (
                <span
                  className="inline-block whitespace-nowrap rounded-[6px] px-2 py-[3px] text-[10.5px] font-bold leading-[1.35] tracking-[.04em]"
                  style={{ background: hex.chip, color: hex.text }}
                >
                  {specialityLabel(specNow || speciality)}
                </span>
              ) : null}
              {vcDone ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#abefc6] bg-[#ecfdf3] px-[7px] py-[1px] text-[10.5px] font-bold leading-[1.35] tracking-[.02em] text-[#067647]">
                      <Icon name="check" size={11} />
                      Verified
                    </span>
                  ) : null}
              {code ? (
                onCopyCode ? (
                  <button
                    type="button"
                    onClick={onCopyCode}
                    aria-label={`Copy code ${code}`}
                    title="Copy code"
                    className="dpk-press inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent p-0 text-[12px] font-semibold tabular-nums text-[#6a7282]"
                  >
                    {code}
                    <Icon name="copy" size={13} />
                  </button>
                ) : (
                  <span className="text-[12px] font-semibold tabular-nums text-[#6a7282]">{code}</span>
                )
              ) : null}
            </div>
            )}
          </div>

          {/* Design B's figures, full width under the name: ROI | Need | Since,
              the issues and tags, then the visits with POB. */}
          {planFace ? (
            <div className="mt-3" style={{ marginRight: -36 }}>
              <DoctorPlanFace info={{ name: title, code, speciality, hq }} metrics={metrics} peek />
            </div>
          ) : null}

          {/* The design's close button: a 44px rounded square with a violet
              ring 2px outside it (.dpk-x::before in PEEK_CSS). The design
              draws that ring as the button's focus ring, which it focuses on
              opening; here it is always drawn, so it shows after a finger tap
              too, and keyboard focus tints the square instead. Corners are
              written in px: this app's design system makes rounded-xl 16px,
              the design's square is 12px. */}
          {asCard ? null : (
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="dpk-x absolute right-3 top-3 grid h-8 w-8 cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent text-[#6a7282]"
          >
            <Icon name="close" size={17} />
          </button>
          )}
        </div>

        {/* THE SCROLL REGION. The panel is touch-action:none on a phone so the
            drawer owns the drag (swipe down to close); scrolling the panel
            itself therefore never worked on a phone. This is Sheet.Body's
            pattern: Content scrolls and hands the finger back to the browser;
            a drag starting with it at the top still moves the drawer. */}
        {/* As a peek card the whole card scrolls in PeekCards' own box, so a
            finger anywhere (header included) scrolls it: no inner scroller. */}
        <ContentEl
          className={asCard ? "dpk-body" : "dpk-body min-h-0 flex-auto overflow-y-auto overscroll-contain [touch-action:auto]"}
        >
          {/* HQ and City, then the doctor's coverage (division at HQ), as the
              live app's popup lists them. */}
          <div className="dpk-fade flex flex-col gap-2.5 px-5 pb-2 pt-3.5">
            {!planFace && (hq || city) ? (
              <div className="grid grid-cols-[44px_1fr] items-center gap-y-2 text-[13.5px] font-semibold text-[#1e2a5a]">
                {hq && !planFace ? (
                  <>
                    <span className={PLAIN_LABEL}>HQ</span>
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Icon name="pin" size={13} className="flex-none text-[#8a93a3]" />
                      <span className="truncate">{hq}</span>
                    </span>
                  </>
                ) : null}
                {city ? (
                  <>
                    <span className={PLAIN_LABEL}>City</span>
                    <span className="truncate">{cityL}</span>
                  </>
                ) : null}
              </div>
            ) : null}
            {authToken ? <DoctorHelpBar authToken={authToken} doctor={name} code={code} /> : null}
            {code && vcDoneLabel ? (
              // Verified: the whole row is green and opens the saved card.
              <button
                type="button"
                onClick={viewVcard}
                disabled={vcViewBusy}
                aria-label="Profile verified. View the visiting card"
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-[#abefc6] bg-[#ecfdf3] px-2.5 py-2 text-left text-[13px] whitespace-nowrap text-[#067647]"
              >
                <span className="grid h-[20px] w-[20px] flex-none place-items-center rounded-full bg-[#12b76a] text-white">
                  <Check size={12} strokeWidth={3} aria-hidden="true" />
                </span>
                <b className="font-bold">Profile verified</b>
                <span className="ml-auto text-[12.5px] font-semibold">{vcViewBusy ? "Opening…" : "View"}</span>
                <span aria-hidden="true">›</span>
              </button>
            ) : null}
            {code && !vcDoneLabel ? (
              // Verify profile (the user, 16 Dec 2026): one primary button, the
              // whole row, as TA/DA's bill picker - Take photo / Upload from
              // device on a phone, straight to the files on a computer.
              <>
                <button
                  type="button"
                  onClick={askVcard}
                  disabled={vcBusy}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-[#1e2a5a] px-2.5 py-2 text-left text-[13px] whitespace-nowrap text-white disabled:cursor-default disabled:opacity-80"
                >
                  <span className="grid h-[20px] w-[20px] flex-none place-items-center rounded-full bg-white/15">
                    {vcBusy ? <Loader2 size={12} strokeWidth={2.6} aria-hidden="true" className="animate-spin" /> : <IdCard size={12} strokeWidth={2.4} aria-hidden="true" />}
                  </span>
                  <b className="font-bold">{vcBusy ? "Reading the visiting card…" : "Verify profile"}</b>
                  {vcBusy ? null : (
                    <>
                      <span className="ml-auto truncate text-[11.5px] font-medium text-white/75">Visiting card, board or Rx</span>
                      <span aria-hidden="true" className="text-white/75">›</span>
                    </>
                  )}
                </button>
                <input ref={vcCamRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onVcInput} />
                <input ref={vcFileRef} type="file" accept="image/*" className="hidden" onChange={onVcInput} />
              </>
            ) : null}
            {vcAsk && typeof document !== "undefined"
              ? createPortal(
                  <div
                    className="fixed inset-0 flex items-end justify-center bg-black/30"
                    style={{ zIndex: 2147483001 }}
                    onClick={() => setVcAsk(false)}
                  >
                    <div
                      role="dialog"
                      aria-label="Verify profile"
                      className="w-full max-w-[480px] rounded-t-3xl bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <b className="block px-1 pb-2 text-[15px] font-extrabold text-gray-900">Verify profile</b>
                      <button type="button" onClick={() => openVcInput(vcCamRef)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-[15px] font-bold text-gray-900 hover:bg-gray-50">
                        <Camera size={20} className="text-[#1e2a5a]" aria-hidden="true" /> Take photo
                      </button>
                      <button type="button" onClick={() => openVcInput(vcFileRef)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-[15px] font-bold text-gray-900 hover:bg-gray-50">
                        <Upload size={20} className="text-[#1e2a5a]" aria-hidden="true" /> Upload from device
                      </button>
                      <button type="button" onClick={() => setVcAsk(false)} className="mt-1 w-full rounded-2xl bg-gray-100 py-3 text-[15px] font-bold text-gray-700">
                        Cancel
                      </button>
                    </div>
                  </div>,
                  asCard || !panelRef.current ? document.body : panelRef.current,
                )
              : null}
            {code && vcFail && !vcBusy && !vcDoneLabel ? (
              <div role="alert" className="flex w-full items-start gap-2 rounded-lg border border-[#fecdca] bg-[#fef3f2] px-2.5 py-2 text-[12.5px] text-[#b42318]">
                <AlertCircle size={14} strokeWidth={2.4} aria-hidden="true" className="mt-px flex-none" />
                <span className="min-w-0 flex-1">{vcFail.why}</span>
                {authToken ? (
                  <button
                    type="button"
                    onClick={raiseVcHelp}
                    className="flex-none rounded-md border border-[#1e2a5a] bg-white px-2 py-0.5 text-[12px] font-semibold text-[#1e2a5a]"
                  >
                    Raise help
                  </button>
                ) : null}
              </div>
            ) : null}
            {vcView ? (
              <VisitingCardView
                doctorName={vcName}
                photoUrl={vcView.url}
                rec={vcView.rec}
                onHelp={helpFromView}
                onClose={() => setVcView(null)}
                container={asCard ? null : panelRef.current}
              />
            ) : null}
            {vcHelp ? (
              <DoctorHelpSheet
                authToken={authToken}
                doctor={name}
                code={code}
                draft={vcHelp}
                onClose={() => setVcHelp(null)}
              />
            ) : null}
            {coverage.length ? (
              <>
                <span className={`${PLAIN_LABEL} mt-1.5`}>Coverage</span>
                <div className="overflow-hidden rounded-xl border border-[#eef0f4]">
                  {coverage.map((r, i) => (
                    <div key={`${r.department}|${r.hq}`} className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13.5px] font-semibold text-[#1e2a5a] ${i ? "border-t border-[#eef0f4]" : ""}`}>
                      <span className="min-w-0 truncate">{r.department || "—"}</span>
                      {r.hq ? <span className="flex-none text-[12px] font-medium text-[#6a7282]">{r.hq}</span> : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>

          {code ? clinics.section : null}

          {/* The history the legacy Dr. Information screen carried. Only
              mounted when the popup is open, and only when the card was given
              an ERP credential to read with. */}
          {row && erpUrl && authToken && !clinics.editing ? (
            <div className="px-5 pb-4 pt-2">
              {/* Department tabs: below Clinics & hospitals, above Last 3 Visit
                  (the user, 16 Dec 2026). */}
              {divs.length > 1 ? (
                <div role="tablist" aria-label="Department" className="dpk-divtabs" style={{ marginBottom: 10 }}>
                  {[{ key: "", label: "All" }, ...divs].map((d) => (
                    <button
                      key={d.key || "all"}
                      type="button"
                      role="tab"
                      aria-selected={div === d.key}
                      onClick={() => setDiv(d.key)}
                      className={`dpk-divtab${div === d.key ? " on" : ""}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <PeekHistory
                doctor={row}
                erpUrl={erpUrl}
                authToken={authToken}
                employee={employee}
                openSections={openSections}
                onToggleSection={toggleSection}
                department={div}
                onDivisions={setDivs}
              />
            </div>
          ) : null}

          {/* A short white fade, so rows scrolling under the footer do not stop
              on a hard edge. */}
          {/* Not in a peek card: there it sat over the card's own bottom bar
              and washed a white line across the buttons (the user, 16 Dec 2026). */}
          {asCard ? null : (
            <div
              aria-hidden="true"
              className="pointer-events-none sticky bottom-0 z-[2] -mt-4 h-4 bg-[linear-gradient(180deg,rgba(255,255,255,0),#fff)]"
            />
          )}
        </ContentEl>

        {/* One action, full width. Opening the full record costs the reader
            their place in the list, so it is named and deliberate. With no
            handler wired the bar is dropped rather than left as an empty strip. */}
        {asCard && barSlot ? createPortal(footerEl, barSlot) : footerEl}
        {toastNode}
        {vcCheck ? (
          <VisitingCardConfirm
            doctorName={vcName}
            checked={vcCheck.checked}
            sending={vcSending}
            onSend={sendVcard}
            current={specNow || speciality}
            onCancel={() => {
              setVcCheck(null);
              setVcRead(null);
            }}
            container={asCard || clinics.drawerOpen ? null : panelRef.current}
          />
        ) : null}

        {/* The design's toast, for the code copied from the strip above. */}
        {copied ? (asCard ? createPortal(copiedEl, document.body) : copiedEl) : null}
    </>
  );

  if (asCard) {
    return (
      // White down to the bar: PeekCards keeps 106px of its own (empty) body under it.
      <div ref={setPanel} role="group" data-peek-swipe aria-labelledby={titleId} style={{ ...DOCTOR_FONT, color: "#1d293d", marginBottom: -106, paddingBottom: 106 }} className="relative flex grow flex-col bg-white">
        <PeekStyles />
        {inner}
      </div>
    );
  }

  /* The design system's Drawer, on the design's own rule: a bottom sheet that
     swipes down to close on a phone, a centred dialog from 768px. Escape, the
     scrim and back all close it, focus stays inside and returns where it came
     from, and the list behind does not scroll. Its slide / fade is the design
     system's; the sizes, corners, shadow and scrim below are the design's. */
  return (
    <Drawer.Root
      open={Boolean(open)}
      onOpenChange={(next) => { if (!next) close(); }}
      side={wide ? "center" : "bottom"}
      backName="doctor-peek"
    >
      <PeekStyles />
      <Drawer.Portal>
        <Drawer.Backdrop className="bg-[rgba(17,24,39,.45)]" />
        <Drawer.Viewport>
      <Drawer.Popup
        ref={setPanel}
        aria-labelledby={titleId}
        initialFocus={panelRef}
        style={{ ...DOCTOR_FONT, color: "#1d293d" }}
        /* Clipped to its corners on desktop only. On a phone the Drawer paints a
           strip of the same white just BELOW the sheet (so pulling it up never
           shows the page through a gap); clipping would cut that off, so there
           the top strip rounds its own corners instead. */
        className="box-border flex max-h-[94dvh] w-full max-w-none flex-col rounded-t-[20px] bg-white shadow-[0_-20px_50px_-20px_rgba(30,42,90,.45)] outline-none md:max-h-[min(720px,calc(100dvh-48px))] md:w-[min(460px,calc(100vw-32px))] md:overflow-hidden md:rounded-2xl"
      >
        {inner}
      </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
