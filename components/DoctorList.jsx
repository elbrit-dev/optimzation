import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { TableOperationsContext } from "@/app/datatable/contexts/TableOperationsContext";
import { useSlotId } from "@/app/datatable/components/DataSlot";
import { EndOfListDetector } from "@/app/datatable/components/views/InfiniteScroll";
import { useDataViews } from "@/app/datatable/contexts/ViewContext";
import { FILTER_INPUT_TYPE, readQueryShape, toFilterFieldname } from "@/app/datatable/utils/serverQueryOps";
import { queryRegistry } from "@/app/graphql-playground/services/queryRegistry";
import SyncPill from "@/app/datatable/components/views/SyncPill";

import DoctorCard from "./DoctorCard";
import DoctorPeekCards from "./DoctorPeekCards";
// The planner's own Doctor Visit plan form, loaded only when the + menu opens it.
const DoctorPlannerVisit = dynamic(() => import("./DoctorPlannerVisit"), { ssr: false });
import DoctorListDownload from "./DoctorListDownload";
import { DoctorHelpCard } from "./DoctorHelp";
import { ActionBar, planGroups, MapCapNote, MapStatus, TopBar, TopStyles, ViewRow } from "./DoctorListTop";
import { ALPHABET, clinicMissing, useAzList, useGeoDoctors, useMapDoctors } from "./doctorAzList";
import { useVerifiedCodes } from "./doctorVerified";
import { useToast } from "./doctorToast";
import { useSelection } from "./DoctorInactivate";
import DoctorTeamRail, { useTeamCrumb } from "./DoctorTeamRail";
import { SEAT_FIELD, roleOfSeat, useDoctorScope } from "./doctorScope";
import { RX_MONTHS, prescriberClause, usePrescriberCodes } from "./doctorPrescriber";
import { loadTeam } from "./doctorTeam";
import { useCardMetrics, useSeesService } from "./doctorCardMetrics";
import { setDoctorStatus, statusClause, useDoctorStatus } from "./doctorStatus";
import { FilterPanel, FilterStyles, FilterToolbar, ViewToggle, sameList } from "./DoctorFilterBar";
import { DEFAULT_SORT, ISSUES, SORTS, needsNumbers, passesIssues, sorter, useRankedMetrics } from "./doctorRanked";
// The sorts and issues worked out from Service (ROI, support needed): RBM and above only.
const MONEY_SORTS = new Set(["roi", "need"]);
const MONEY_ISSUES = new Set(["roi", "below"]);
import { TagInfoHost, TagReview, allTags, countTag, hasAnyTag, startTags, toConfirmCount, useTagStore } from "./DoctorTagAsk";
import { HQ_FIELD, hqClause, setDoctorHq, useDoctorHq } from "./doctorFilters";
import { DOCTOR_FONT, SKELETON_CSS, SKELETON_CSS_HREF, deriveDoctor, normalizeRow, specialityLabel } from "./doctorRow";
import { cached, gql, makeConn } from "./features/support-report/data/erpClient";
import { chipsWithPlan, planForSeat, readSpecialtyPlan } from "./doctorSpecialtyPlan";
import { DOCTOR_FEATURES } from "./doctorFeatures";

// Loaded only when first needed: the wizard when "Add doctor" is pressed, the
// map (with Leaflet) when Map is picked.
const AddDoctorWizard = dynamic(() => import("./AddDoctorWizard"), { ssr: false });
// Plan visit (DoctorPlanVisit.jsx): loaded only when somebody opens it, as it
// brings the planner's own code with it.
const DoctorPlanVisit = dynamic(() => import("./DoctorPlanVisit"), { ssr: false });
const DoctorMapView = dynamic(() => import("./DoctorMapView"), { ssr: false, loading: () => <MapStatus kind="loading" /> });

/**
 * DoctorList — the Doctor page's list: one DoctorCard per doctor, in the
 * design's grid (main.dc.html, `.dr-list` / `.dr-grid`).
 *
 * WHERE IT GOES: inside the Doctors "DataProvider (Views)", in its Cards view,
 * in place of a Doctor Card repeated by Studio. It reads the rows straight
 * from that list -- the same rows search, Filter / Sort and Load more already
 * act on -- except in A to Z order on a phone (below). Set the provider's
 * Load More Mode to "Button" with Show Load More off: Doctor List then loads
 * the next page itself as the reader scrolls, with grey cards under the list
 * while it comes.
 *
 * WHAT IT ADDS over a repeated card:
 *   - THE TOP AREA (Show Top Bar, off unless switched on): the design's
 *     "Search Doctor..." box and, beside it, the square filter button with a
 *     badge counting what is applied. See DoctorListTop.jsx. The box drives
 *     the list engine's own search; the button opens the list engine's OWN
 *     Filter / Sort panel, the same one the app's "Filter / Sort" button
 *     opens, so the engine's header can be switched off in Studio.
 *   - SPECIALITY CHIPS above the list: "All", then one chip per speciality
 *     with ERP's own total for it, read with the reader's own login (so each
 *     reader counts only the doctors they may see). Tapping a chip sets the
 *     same speciality filter the Filter / Sort panel sets, so they always
 *     agree; tapping it again, or "All", takes it off.
 *   - TRUE A TO Z on a phone (the design's phone default): with no order
 *     chosen, or name A to Z, the doctors are read straight from ERP in true
 *     A to Z order, "Dr Ajay" beside a bare "Ajay" (doctorAzList.js), with
 *     the same search, chip and Filter / Sort choices. Any other order picked
 *     in the panel shows the list engine's rows as they come. (The engine
 *     still reads its own first page, which the Filter / Sort panel takes its
 *     options from.)
 *   - THE A–Z BAR, phone only, in that order, with 20 doctors or more:
 *     sticky letter headers saying "N doctors" (ERP's count for the letter),
 *     and a bar on the right edge to tap or drag along. A letter with doctors
 *     is a letter, the rest are dots. A letter not loaded yet restarts the
 *     list at it: its doctors come in at the top and scrolling carries on
 *     into the next letters.
 *   - while the list loads for the first time: grey placeholder cards shaped
 *     like the real card, so the page is never blank;
 *   - when nothing matches: the design's "No doctor found" -- only once a
 *     read has finished with none -- with "Clear search and filters"
 *     whenever there is something to clear;
 *   - the design's spacing: 7px at the sides and 12px between cards on a
 *     phone, one card per row up to 640px wide, two up to 980px, then three,
 *     then four -- or a fixed number of columns from 768px up (Desktop
 *     Columns), to match the page's existing desktop grid.
 *
 * Every card prop is passed through unchanged, so a card here behaves exactly
 * like a Doctor Card bound the same way.
 *
 * Animations (the placeholders' shimmer, the bar sliding in, a letter's
 * flash) stop when the phone is set to reduce motion.
 */

/*
 * Grid, chip, letter and empty-state rules. In @layer components, so a class
 * set from Studio (a Tailwind utility) still wins.
 *
 * The first line repeats Tailwind's own layer order. React puts this sheet at
 * the top of <head>, BEFORE the app's stylesheet, and the first sheet to name
 * a layer fixes its place: without that line "components" would rank below
 * Tailwind's "base", whose button reset would then wipe out the chips.
 */
const LIST_CSS = `
@layer theme, base, components, utilities;
@layer components{
.dl-list{box-sizing:border-box;padding:12px 16px 28px}
.dl-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));column-gap:16px;row-gap:14px;align-items:stretch}
@media (max-width:1500px){.dl-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:980px){.dl-grid{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:14px}}
@media (min-width:768px){.dl-grid[data-cols]{grid-template-columns:repeat(var(--dl-cols),minmax(0,1fr))}}
@media (max-width:767px){.dl-list{padding:7px}.dl-grid{row-gap:12px}}
@media (max-width:640px){.dl-grid{grid-template-columns:minmax(0,1fr)}}
.dl-ghost{transition:background .15s}
.dl-ghost:hover{background:#f3f4f6}
.dl-ghost:focus-visible{outline:2px solid #432dd7;outline-offset:2px}

.dl-chips{position:relative;margin:0 0 14px}
.dl-row{display:flex;flex-wrap:nowrap;gap:6px;padding:10px 28px 10px 0;margin:-9px 0;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scrollbar-width:none;--l:#000;--r:transparent;--fl:24px;--fr:40px;-webkit-mask-image:linear-gradient(to right,var(--l),#000 var(--fl),#000 calc(100% - var(--fr)),var(--r));mask-image:linear-gradient(to right,var(--l),#000 var(--fl),#000 calc(100% - var(--fr)),var(--r))}
.dl-row::-webkit-scrollbar{display:none}
.dl-row[data-l="1"]{--l:transparent}
.dl-row[data-r="0"]{--r:#000}
.dl-chev{position:absolute;top:50%;z-index:1;display:none;place-items:center;box-sizing:border-box;width:28px;height:28px;margin-top:-14px;padding:0;border:1px solid #e5e7eb;border-radius:999px;background:#fff;color:#1e2a5a;cursor:pointer;box-shadow:0 1px 2px rgba(16,24,40,.08),0 4px 10px -6px rgba(16,24,40,.3);transition:background .15s,border-color .15s,transform .12s}
.dl-chev:hover{border-color:#c7d2fe;background:#f8f9ff}
.dl-chev:active{transform:scale(.94)}
.dl-chev-l{left:0}
.dl-chev-r{right:0}
@media (min-width:768px) and (hover:hover) and (pointer:fine){
.dl-row{--fl:56px;--fr:64px}
.dl-row[data-l="1"]~.dl-chev-l,.dl-row[data-r="1"]~.dl-chev-r{display:grid}
}
@media (max-width:767px),(pointer:coarse){
.dl-row{scroll-snap-type:x mandatory}
.dl-chip{scroll-snap-align:start}
.dl-chip::after{content:"";position:absolute;left:0;right:0;top:-11px;bottom:-11px}
}
.dl-chip{position:relative;flex:none;display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:26px;padding:0 11px;border-radius:999px;border:1px solid #e5e7eb;background:#fff;font:inherit;white-space:nowrap;cursor:pointer;transition:background .2s,border-color .2s,box-shadow .2s}
.dl-chip[aria-pressed="true"]{border-color:#1e2a5a;background:#1e2a5a;box-shadow:0 6px 14px -8px rgba(30,42,90,.6)}
.dl-chip:active{transform:scale(.97)}
.dl-chip:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dl-chip-in{display:flex;align-items:baseline;gap:6px;line-height:1}
.dl-chip-l{font-size:12.5px;font-weight:600;color:#1e2a5a;transition:color .2s}
.dl-chip-n{font-size:12.5px;font-weight:800;color:#1e2a5a;font-variant-numeric:tabular-nums;transition:color .2s}
.dl-chip[aria-pressed="true"] .dl-chip-l,.dl-chip[aria-pressed="true"] .dl-chip-n{color:#fff}
.dl-chip-sk{flex:none;height:26px;border-radius:999px}
.dl-chip-a{font-weight:600;opacity:.7}
.dl-chip[data-plan="ok"]{background:#effaf3;border-color:#bfe6cc}
.dl-chip[data-plan="ok"] .dl-chip-l,.dl-chip[data-plan="ok"] .dl-chip-n{color:#166534}
.dl-chip[data-plan="low"]{background:#f4f2ff;border-color:#dcd7fe}
.dl-chip[data-plan="low"] .dl-chip-l,.dl-chip[data-plan="low"] .dl-chip-n{color:#432dd7}
.dl-chip[data-plan="over"]{background:#fff7e8;border-color:#f5d9a6}
.dl-chip[data-plan="over"] .dl-chip-l,.dl-chip[data-plan="over"] .dl-chip-n{color:#a15c07}
.dl-chip[data-plan="zero"]{background:#fafbfd;border-style:dashed;border-color:#c5cad6}
.dl-chip[data-plan="zero"] .dl-chip-l,.dl-chip[data-plan="zero"] .dl-chip-n{color:#8a93a6}
.dl-chip[data-plan="flag"]{background:#fff1f1;border-color:#fecaca}
.dl-chip[data-plan="flag"] .dl-chip-l,.dl-chip[data-plan="flag"] .dl-chip-n{color:#b91c1c}
.dl-chip-flag{display:inline-grid;place-items:center;align-self:center;width:13px;height:13px;border-radius:50%;background:#dc2626;color:#fff;font-size:9px;font-weight:900;line-height:1}
.dl-chip[aria-pressed="true"][data-plan]{background:#1e2a5a;border-color:#1e2a5a;border-style:solid}
.dl-chip[aria-pressed="true"][data-plan] .dl-chip-l,.dl-chip[aria-pressed="true"][data-plan] .dl-chip-n{color:#fff}
@media (max-width:767px){
.dl-chips{margin:0 5px 8px}
}
/* The list engine's Filter / Sort panel (share/ FilterSortSidebar, which this
   page must not edit) opens from the LEFT on a computer; on the doctor page it
   opens from the RIGHT (the user's call, 2026-12-09). It is the app's only
   left-edge PrimeReact Sidebar, and this rule exists only while the doctor
   list is on screen. !important because Tailwind's left-0 is in a later layer.
   On a phone the panel is a bottom sheet (no left-0) and is left alone. */
[data-pc-name="sidebar"][data-pc-section="root"].left-0{left:auto!important;right:0!important}
/* ...and it slides in and out, with its scrim fading. Unstyled PrimeReact
   still runs its CSSTransition (300ms either way) but, with no class prefix,
   tags the panel plain enter / enter-active / exit-active and moves nothing.
   The slide here eases out on the way in and in on the way out, inside the
   300ms the panel stays mounted for. */
/* PrimeReact locks the page only once the slide has ended, and the scrollbar
   vanishing then nudged the panel 15px right on its last frame. Lock it from
   the first frame instead, padding the page by the scrollbar's width
   (--dl-sbw, measured as the filter button is pressed) so nothing behind
   shifts. Beats PrimeReact's own .p-overflow-hidden padding, which it
   measures after this lock and so would get 0. */
body:has([data-pc-section="mask"]>[data-pc-name="sidebar"].left-0){overflow:hidden!important;padding-right:var(--dl-sbw,0px)!important}
@keyframes dlFsScrim{from{background-color:transparent}}
[data-pc-section="mask"]:has(>[data-pc-name="sidebar"].left-0){animation:dlFsScrim .3s cubic-bezier(.22,1,.36,1);transition:background-color .24s cubic-bezier(.4,0,1,1)}
[data-pc-section="mask"]:has(>[data-pc-name="sidebar"].left-0.exit-active){background-color:transparent!important}
@media (prefers-reduced-motion:no-preference){
[data-pc-name="sidebar"][data-pc-section="root"].left-0.enter{transform:translateX(100%)}
[data-pc-name="sidebar"][data-pc-section="root"].left-0.enter-active{transform:none;transition:transform .3s cubic-bezier(.22,1,.36,1)}
[data-pc-name="sidebar"][data-pc-section="root"].left-0.exit-active{transform:translateX(100%);transition:transform .24s cubic-bezier(.4,0,1,1)}
}

.dl-groups{display:flex;flex-direction:column;gap:14px}
.dl-topwrap{display:grid;grid-template-rows:1fr;transition:grid-template-rows .32s cubic-bezier(.22,1,.36,1)}
.dl-topin{min-height:0}
.dl-tophide{grid-template-rows:0fr}
@media (max-width:767px){.dl-topin{overflow:hidden;margin:-7px -7px 0;padding:7px 7px 0}.dl-topwrap .dl-topin>.dlt{transition:opacity .25s ease}.dl-tophide .dl-topin>.dlt{opacity:0}}
@media (prefers-reduced-motion:reduce){.dl-topwrap{transition:none}}
.dl-azh{position:sticky;top:0;z-index:4;display:flex;align-items:center;gap:12px;height:34px;margin:0 0 4px;padding:0 4px 0 6px;border-radius:0 0 12px 12px;background:rgba(243,244,246,.94);-webkit-backdrop-filter:saturate(1.4) blur(12px);backdrop-filter:saturate(1.4) blur(12px);transition:box-shadow .25s cubic-bezier(.22,1,.36,1)}
.dl-azl{display:inline-block;min-width:14px;transform-origin:left center;font-size:17px;font-weight:800;line-height:1;letter-spacing:-.02em;color:#432dd7}
.dl-azline{flex:1;height:1px;background:linear-gradient(90deg,#d9deea,rgba(217,222,234,0))}
.dl-azn{flex:none;font-size:11.5px;font-weight:600;line-height:normal;color:#6a7282;font-variant-numeric:tabular-nums;white-space:nowrap}
@keyframes dlAzIn{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
@keyframes dlAzFlash{0%{background-color:rgba(224,231,255,.98)}100%{background-color:rgba(243,244,246,.94)}}
@keyframes dlAzPop{0%{transform:scale(1.5)}100%{transform:none}}
.dl-flash{animation:dlAzFlash .9s cubic-bezier(.22,1,.36,1)}
.dl-flash .dl-azl{animation:dlAzPop .5s cubic-bezier(.22,1,.36,1)}
.dl-rail{position:fixed;right:4px;top:0;height:0;z-index:15;width:24px;box-sizing:border-box;padding:8px 0;border-radius:999px;background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);visibility:hidden;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;cursor:pointer;transition:box-shadow .25s cubic-bezier(.22,1,.36,1);animation:dlAzIn .45s cubic-bezier(.22,1,.36,1) both}
.dl-rail-b{position:relative;flex-basis:0;flex-shrink:1;min-height:0;display:grid;place-items:center;padding:0;border:0;background:none;font:inherit;cursor:pointer}
@media (prefers-reduced-motion:reduce){.dl-rail,.dl-flash,.dl-flash .dl-azl{animation:none!important}.dl-chip:active,.dl-chev:active{transform:none}}
}
`;

function ListStyles() {
  return (
    <>
      <style href="elbrit-doctor-list" precedence="default">{LIST_CSS}</style>
      <style href={SKELETON_CSS_HREF} precedence="default">{SKELETON_CSS}</style>
    </>
  );
}

/*
 * How long to keep the placeholders up if the list's first read never
 * finishes. The list engine reports "not loading" for the moment before its
 * first read begins, so an empty list is only believed once a read has been
 * seen to end; this is only the backstop for a page where none ever comes (a
 * misconfigured query), which then shows the honest empty state instead of
 * loading forever. Long, because a cold first read takes about 15 seconds.
 */
const FIRST_LOAD_GRACE_MS = 60000;

// The design's own breakpoint for the phone layout, and the A–Z bar's rule.
const PHONE = "(max-width: 767px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
// The design asks for at least this many doctors before letters are worth it.
const AZ_MIN_ROWS = 20;
// Doctor cards drawn at first, and added each time the list's end comes near.
const REVEAL_STEP = 20;
// The note above a sorted list ("Sorted the first 1,000 of …"): off.
const SHOW_RANK_NOTE = false;

/** Whether a media query matches, kept up to date. False while server-rendering. */
function useMedia(query) {
  const subscribe = useCallback(
    (onChange) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const m = window.matchMedia(query);
      m.addEventListener?.("change", onChange);
      return () => m.removeEventListener?.("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  );
}

// The Map view lays out by the list's OWN width, not the screen's: from this
// width the design's side list stands beside the map, and below the other
// the map's count is written short.
const MAP_SIDE_LIST_MIN = 1024;
// DoctorTeamRail.jsx's rail widths (phone, wider screens), plus its gap.
const RAIL_W_PHONE = 58 + 8;
const RAIL_W_WIDE = 168 + 12;

/** The team side panel around the list or map, when it is on. */
// The A–Z bar down the right edge: off (the user, 14 Dec 2026). The letter
// headers in the list stay.
const LETTER_BAR = false;
// The letter headings in the list ("A ——— 57 doctors"): off too (the user,
// 14 Dec 2026). The list is still in A to Z order.
const LETTER_HEADERS = false;
// The new doctor cards in the Map view read their numbers for this many doctors.
const MAP_METRICS_MAX = 120;

function MaybeRail({ on, children, ...rest }) {
  return on ? <DoctorTeamRail {...rest}>{children}</DoctorTeamRail> : children;
}
/** The row above the cards: the team breadcrumb inside the team panel, else "N doctors". */
function CrumbOrCount({ count }) {
  const team = useTeamCrumb();
  if (team) return team.crumb ? <div style={{ flex: 1, minWidth: 0, display: "flex" }}>{team.crumb}</div> : <span />;
  return count ? <p aria-live="polite" style={{ margin: 0, fontSize: 12, lineHeight: "16px", fontWeight: 600, color: "#475467" }}>{count}</p> : null;
}
const MAP_NOTE_FULL_MIN = 640;

/** An element's width in px, kept up to date (0 until it is on screen). */
function useWidthOf(ref) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      setWidth((old) => (old === w ? old : w));
    };
    read();
    if (typeof ResizeObserver !== "function") {
      window.addEventListener("resize", read);
      return () => window.removeEventListener("resize", read);
    }
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/**
 * The list engine's state for the slot this sits in, or null outside one.
 *
 * The same lookup the engine's own useTableOperations does, minus its throw:
 * dropped outside a list (in Studio, say), this degrades instead of crashing.
 */
function useListSlot() {
  const ops = useContext(TableOperationsContext);
  const slotId = useSlotId();
  if (!ops) return null;
  if (ops.rawData !== undefined) return ops;
  return ops[slotId ?? "main"] ?? ops.main ?? null;
}

function hasValue(value) {
  if (value == null) return false;
  if (Array.isArray(value)) return value.some(hasValue);
  if (typeof value === "string") return value.trim() !== "";
  return true;
}

/** A stable key per row: the Lead id, made unique if a list repeats one. */
function rowKeys(rows) {
  const seen = new Set();
  return rows.map((row, i) => {
    const r = normalizeRow(row);
    const id = r ? (r.name ?? r.id) : null;
    let key = id != null && id !== "" && typeof id !== "object" ? String(id) : `row-${i}`;
    if (seen.has(key)) key = `${key}#${i}`;
    seen.add(key);
    return key;
  });
}

const leafOf = (path) => String(path ?? "").split(".").pop();

/**
 * Find a field in the query's Search Fields / Sort Fields, which are written
 * { Leads: ["lead_name", ...] }. Tries each wanted name in turn and returns
 * both spellings the engine uses: `full` ("Leads.lead_name", what a sort
 * names) and `key` ("lead_name", what a filter is stored under).
 */
function findField(fields, wanted) {
  if (!fields || typeof fields !== "object") return null;
  for (const leaf of wanted) {
    if (!leaf) continue;
    for (const top of Object.keys(fields)) {
      const paths = fields[top];
      if (!Array.isArray(paths)) continue;
      for (const path of paths) {
        const full = path ? `${top}.${path}` : top;
        if (leafOf(full) === leaf) return { full, key: path || top };
      }
    }
  }
  return null;
}

/**
 * A field the query lists in its Sort Fields under exactly this path, in the
 * spelling a sort names it ("Leads.lead_name"). Exact, so "name" does not
 * pick up some "territory.name".
 */
function findExact(fields, path) {
  if (!fields || typeof fields !== "object") return null;
  for (const top of Object.keys(fields)) {
    if (Array.isArray(fields[top]) && fields[top].includes(path)) return { full: `${top}.${path}`, key: path };
  }
  return null;
}

/** The same order? Nothing chosen counts as one order. */
function sameSort(a, b) {
  if (!a?.field || !b?.field) return !a?.field && !b?.field;
  const dir = (x) => String(x.direction ?? "asc").toLowerCase();
  return a.field === b.field && dir(a) === dir(b);
}

const EMPTY = [];

/* --------------------------------------------------- speciality counts */

// The Doctors query's own base filter, used if its definition can't be read.
const DEFAULT_BASE_FILTER = [{ fieldname: "status", value: "ACTIVE", operator: "EQ" }];
const BASES = new Map();

/**
 * Which doctors the list means: the root field and the base filter written
 * into the Doctors query itself (status = ACTIVE today). Read once per query.
 */
function readListBase(queryId) {
  const id = String(queryId ?? "");
  if (!BASES.has(id)) {
    BASES.set(
      id,
      (async () => {
        try {
          const doc = id ? await queryRegistry.loadQuery(id) : null;
          const shape = doc?.body ? readQueryShape(doc.body) : null;
          if (shape?.ok && shape.rootField) {
            return { root: shape.rootField, base: Array.isArray(shape.baseFilter) ? shape.baseFilter : [] };
          }
        } catch {
          // Fall back to today's base filter below.
        }
        return { root: "Leads", base: DEFAULT_BASE_FILTER };
      })(),
    );
  }
  return BASES.get(id);
}

const SPECIALITIES_QUERY = `query DoctorSpecialities { Specialtys(first: 500) { edges { node { name } } } }`;

/**
 * Every speciality ERP knows, then ONE request counting the doctors of each
 * (plus all of them), each count being ERP's own totalCount. Read with the
 * reader's own login, so ERP's permissions decide what is counted. "All"
 * counts the same doctors the list would show with nothing searched or
 * filtered: the base filter written into the Doctors query itself.
 */
// totalOnly: just "all" -- one count, not one per speciality (17 Dec 2026: the
// page needs only the total until the Filters panel's Speciality tab is open).
async function readSpecialityCounts(conn, queryId, fieldname, scopeClauses = null, totalOnly = false) {
  const { root, base: listBase } = await readListBase(queryId);
  // The team side panel's pick (doctorScope.js) narrows every count.
  const base = [...listBase, ...(Array.isArray(scopeClauses) ? scopeClauses : [])];
  if (totalOnly) {
    return cached(conn, `doctor-speciality-total|${root}|${JSON.stringify(base)}`, async () => {
      const got = await gql(conn, `query DoctorListTotal($f0: [${FILTER_INPUT_TYPE}]) {\n  all: ${root}(first: 1, filter: $f0) { totalCount }\n}`, { f0: base });
      return { total: Number(got?.all?.totalCount) || 0, items: [] };
    });
  }
  return cached(conn, `doctor-speciality-counts|${root}|${fieldname}|${JSON.stringify(base)}`, async () => {
    const data = await gql(conn, SPECIALITIES_QUERY);
    const names = [
      ...new Set(
        (data?.Specialtys?.edges ?? [])
          .map((e) => e?.node?.name)
          .filter((n) => typeof n === "string" && n.trim() !== ""),
      ),
    ];
    const asks = [
      { alias: "all", filter: base },
      ...names.map((name, i) => ({
        alias: `s${i}`,
        filter: [...base, { fieldname, value: name, operator: "EQ" }],
      })),
    ];
    const head = asks.map((_, i) => `$f${i}: [${FILTER_INPUT_TYPE}]`).join(", ");
    const body = asks.map((a, i) => `  ${a.alias}: ${root}(first: 1, filter: $f${i}) { totalCount }`).join("\n");
    const variables = Object.fromEntries(asks.map((a, i) => [`f${i}`, a.filter]));
    const counts = await gql(conn, `query DoctorSpecialityCounts(${head}) {\n${body}\n}`, variables);
    const items = names
      .map((value, i) => ({ value, count: Number(counts?.[`s${i}`]?.totalCount) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    return { total: Number(counts?.all?.totalCount) || 0, items };
  });
}

/**
 * ERP's count of doctors for each of these values of one field (the Filters
 * panel's HQ tab: the HQs of the team in view), 60 to a request.
 */
async function readValueCounts(conn, queryId, fieldname, names, scopeClauses = null) {
  const { root, base: listBase } = await readListBase(queryId);
  const base = [...listBase, ...(Array.isArray(scopeClauses) ? scopeClauses : [])];
  return cached(conn, `doctor-value-counts|${root}|${fieldname}|${names.join(",")}|${JSON.stringify(base)}`, async () => {
    const out = new Map();
    for (let at = 0; at < names.length; at += 60) {
      const part = names.slice(at, at + 60);
      const head = part.map((_, i) => `$f${i}: [${FILTER_INPUT_TYPE}]`).join(", ");
      const body = part.map((_, i) => `  v${i}: ${root}(first: 1, filter: $f${i}) { totalCount }`).join("\n");
      const variables = Object.fromEntries(part.map((name, i) => [`f${i}`, [...base, { fieldname, value: name, operator: "EQ" }]]));
      const got = await gql(conn, `query DoctorValueCounts(${head}) {\n${body}\n}`, variables);
      part.forEach((name, i) => out.set(name, Number(got?.[`v${i}`]?.totalCount) || 0));
    }
    return out;
  });
}

function useValueCounts({ enabled, erpUrl, authToken, queryId, fieldname, names, scopeClauses = null }) {
  const scopeKey = scopeClauses ? JSON.stringify(scopeClauses) : "";
  const namesKey = (names ?? []).join("\u0001");
  const reqKey = enabled && namesKey && hasValue(erpUrl) && hasValue(authToken) ? [erpUrl, authToken, queryId ?? "", fieldname, namesKey, scopeKey].join("|") : "";
  const [result, setResult] = useState({ key: "", map: null });
  useEffect(() => {
    if (!reqKey) return undefined;
    let cancelled = false;
    let conn;
    try {
      conn = makeConn({ url: erpUrl, token: authToken });
    } catch {
      return undefined;
    }
    readValueCounts(conn, queryId, fieldname, namesKey.split("\u0001"), scopeKey ? JSON.parse(scopeKey) : null)
      .then((map) => {
        if (!cancelled) setResult({ key: reqKey, map });
      })
      .catch(() => {
        if (!cancelled) setResult({ key: reqKey, map: new Map() });
      });
    return () => {
      cancelled = true;
    };
  }, [reqKey, erpUrl, authToken, queryId, fieldname, namesKey, scopeKey]);
  return result.key === reqKey && reqKey ? result.map : null;
}

/** The chips' numbers: "off" (nothing to read with), "loading", "ready" or "error". */
function useSpecialityCounts({ enabled, erpUrl, authToken, queryId, fieldname, scopeClauses = null, totalOnly = false }) {
  const scopeKey = scopeClauses ? JSON.stringify(scopeClauses) : "";
  const reqKey =
    enabled && fieldname && hasValue(erpUrl) && hasValue(authToken)
      ? [erpUrl, authToken, queryId ?? "", fieldname, scopeKey, totalOnly ? "T" : "A"].join("|")
      : "";
  const [result, setResult] = useState({ key: "", total: 0, items: [], failed: false });

  useEffect(() => {
    if (!reqKey) return undefined;
    let conn;
    try {
      conn = makeConn({ url: erpUrl, token: authToken });
    } catch {
      setResult({ key: reqKey, total: 0, items: [], failed: true });
      return undefined;
    }
    let cancelled = false;
    readSpecialityCounts(conn, queryId, fieldname, scopeKey ? JSON.parse(scopeKey) : null, totalOnly)
      .then((r) => {
        if (!cancelled) setResult({ key: reqKey, total: r.total, items: r.items, failed: false });
      })
      .catch(() => {
        if (!cancelled) setResult({ key: reqKey, total: 0, items: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [reqKey, erpUrl, authToken, queryId, fieldname, scopeKey, totalOnly]);

  if (!reqKey) return { status: "off", total: 0, items: [] };
  if (result.key !== reqKey) return { status: "loading", total: 0, items: [] };
  if (result.failed) return { status: "error", total: 0, items: [] };
  return { status: "ready", total: result.total, items: result.items };
}

/**
 * The reader's seat allotment per speciality (doctorSpecialtyPlan.js), or
 * null while loading, for a login with no seat, or when ERP won't say. The
 * chips then show plain counts.
 */
function useSpecialityPlan({ enabled, erpUrl, authToken, seat = null }) {
  // `seat`: the person picked in the team side panel; none, the reader's own.
  const reqKey = enabled && hasValue(erpUrl) && hasValue(authToken) ? `${erpUrl}|${authToken}|${seat ?? ""}` : "";
  const [result, setResult] = useState({ key: "", allotment: null });

  useEffect(() => {
    if (!reqKey) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const conn = makeConn({ url: erpUrl, token: authToken });
        const [{ resolveRequester }, plan] = await Promise.all([
          import("./doctorSave"),
          readSpecialtyPlan(conn),
        ]);
        if (seat) return planForSeat(plan, seat);
        const me = await resolveRequester({ erpUrl, authToken });
        return planForSeat(plan, me?.seat);
      } catch {
        return null;
      }
    })().then((allotment) => {
      if (!cancelled) setResult({ key: reqKey, allotment });
    });
    return () => {
      cancelled = true;
    };
  }, [reqKey, erpUrl, authToken, seat]);

  return result.key === reqKey ? result.allotment : null;
}

/* ---------------------------------------------------------------- chips */

const CHIP_SKELETON_WIDTHS = [52, 76, 62, 50, 70, 58];
const formatCount = (n) => Number(n).toLocaleString("en-IN");

/**
 * The design's speciality chips (`.sp-row` / `.sp-chip`): a row that scrolls
 * sideways, with its edges fading while there is more to see. The design
 * wraps the row on wider screens; with ERP's ~19 specialities that made two
 * lines, so (the user's call, 2026-12-09) it stays one line everywhere. With
 * a mouse, a round arrow at each end scrolls it, shown only while there is
 * more that way (a plain wheel can't scroll sideways); touch just swipes.
 * Every chip is the design's plain white one with
 * navy text, and the selected chip is dark, "All" included -- the speciality
 * colours belong to the card and the popup only. Selecting a chip scrolls it
 * into view. With a seat plan (doctorSpecialtyPlan.js) each chip reads
 * "have/allotted", coloured by how it stands against the plan, and
 * specialities outside the plan are flagged red.
 */
function SpecialityChips({ status, total, items: counted, allotment, selected, onPick }) {
  const items = useMemo(() => chipsWithPlan(counted ?? EMPTY, allotment), [counted, allotment]);
  const rowRef = useRef(null);
  const revealed = useRef(undefined);
  const reduced = useMedia(REDUCED_MOTION);

  // The design's spEdges: fade the left edge once scrolled, and drop the
  // right fade at the end of the row.
  const edges = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const l = el.scrollLeft > 4 ? "1" : "0";
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4 ? "1" : "0";
    if (el.dataset.l !== l) el.dataset.l = l;
    if (el.dataset.r !== r) el.dataset.r = r;
  }, []);

  useEffect(() => {
    if (status !== "ready") return undefined;
    edges();
    window.addEventListener("resize", edges);
    // The row can change width without the window doing so (a side panel).
    const ro = typeof ResizeObserver === "function" && rowRef.current ? new ResizeObserver(edges) : null;
    if (ro) ro.observe(rowRef.current);
    return () => {
      window.removeEventListener("resize", edges);
      if (ro) ro.disconnect();
    };
  }, [status, items, edges]);

  // The mouse arrows: most of a row's width per press.
  const page = useCallback(
    (dir) => {
      const el = rowRef.current;
      if (!el) return;
      el.scrollBy({ left: dir * Math.max(120, Math.round(el.clientWidth * 0.7)), behavior: reduced ? "auto" : "smooth" });
    },
    [reduced],
  );

  // The design's spReveal: bring the selected chip into view when it changes.
  useEffect(() => {
    const el = rowRef.current;
    if (status !== "ready" || !el) return;
    const first = revealed.current === undefined;
    if (revealed.current === selected) return;
    revealed.current = selected;
    const b = el.querySelector('[aria-pressed="true"]');
    if (!b) return;
    const er = el.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const x = br.left - er.left + el.scrollLeft;
    // The fades are wider where the mouse arrows sit (--fl / --fr); on a
    // phone these are the design's 24 / 40.
    const cs = getComputedStyle(el);
    const fl = parseFloat(cs.getPropertyValue("--fl")) || 24;
    const fr = parseFloat(cs.getPropertyValue("--fr")) || 40;
    if (br.left < er.left + (fl - 24) || br.right > er.right - fr) {
      el.scrollTo({ left: Math.max(0, x - 6 - (fl - 24)), behavior: first || reduced ? "auto" : "smooth" });
    }
  }, [status, selected, reduced]);

  if (status === "loading") {
    return (
      <div className="dl-chips" aria-hidden="true">
        <div className="dl-row" data-r="0">
          {CHIP_SKELETON_WIDTHS.map((w, i) => (
            <span key={i} className="dr-sk dl-chip-sk" style={{ width: w }} />
          ))}
        </div>
      </div>
    );
  }
  if (status !== "ready" || items.length === 0) return null;

  const current = selected ? items.find((x) => x.value === selected) : null;
  const doctors = (n) => `${formatCount(n)} ${n === 1 ? "doctor" : "doctors"}`;
  const allot = allotment?.total ?? null;
  const ofPlan = (n, a) => (a == null ? "" : `, ${formatCount(a)} allotted`);
  const STATE_WORDS = { over: ", over plan", low: ", below plan", zero: ", none yet", flag: ", not in the plan", ok: ", on plan" };
  const chips = [
    {
      value: "",
      label: "All",
      count: total,
      allot,
      state: "all",
      on: !selected,
      aria: `All doctors: ${formatCount(total)}${ofPlan(total, allot)}`,
    },
    ...items.map((x) => {
      const label = specialityLabel(x.value);
      return {
        value: x.value,
        label,
        count: x.count,
        allot: x.allot,
        state: x.state,
        on: selected === x.value,
        aria: `${label}: ${doctors(x.count)}${ofPlan(x.count, x.allot)}${STATE_WORDS[x.state] ?? ""}`,
      };
    }),
  ];

  return (
    <div className="dl-chips">
      <div role="group" aria-label="Speciality" className="dl-row" ref={rowRef} onScroll={edges}>
        {chips.map((c) => (
          <button
            key={c.value || "__all"}
            type="button"
            aria-pressed={c.on}
            aria-label={c.aria}
            onClick={() => onPick(c.on || !c.value ? null : c.value)}
            className="dl-chip"
            data-plan={c.state === "plain" || c.state === "all" ? undefined : c.state}
          >
            <span className="dl-chip-in">
              {c.state === "flag" && <span className="dl-chip-flag" aria-hidden="true">!</span>}
              <span className="dl-chip-l">{c.label}</span>
              <span className="dl-chip-n">
                {formatCount(c.count)}
                {c.allot != null && <span className="dl-chip-a">/{formatCount(c.allot)}</span>}
              </span>
            </span>
          </button>
        ))}
      </div>
      {/* Mouse only (CSS shows them); keyboard users Tab along the chips. */}
      <button type="button" className="dl-chev dl-chev-l" onClick={() => page(-1)} tabIndex={-1} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button type="button" className="dl-chev dl-chev-r" onClick={() => page(1)} tabIndex={-1} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M9 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div aria-live="polite" className="sr-only">
        {current ? `${specialityLabel(current.value)}: ${doctors(current.count)}` : ""}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- A–Z bar */

/** The element the list scrolls in: the nearest scrolling ancestor, or null for the page. */
function scrollParentOf(el) {
  for (let n = el?.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const { overflowY } = getComputedStyle(n);
    if (/(auto|scroll|overlay)/.test(overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

/**
 * Where a bar pinned to the bottom of the screen (the app's tab bar) starts,
 * so the A–Z bar stops above it as the design's does above its own. Looks at
 * what sits at the bottom right corner of the screen; the page's tab bar is
 * built in Studio, so it is found by being fixed there, not by a class name.
 */
function bottomBarTop(rail) {
  const h = window.innerHeight;
  const stack = document.elementsFromPoint?.(window.innerWidth - 16, h - 2) ?? [];
  const hit = stack.find((el) => !(rail && rail.contains(el)));
  for (let n = hit; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const { position } = getComputedStyle(n);
    if (position === "fixed" || position === "sticky") {
      const b = n.getBoundingClientRect();
      return b.height && b.top > h / 2 ? b.top : h;
    }
  }
  return h;
}

/** Scroll so `el`'s top sits at the top of whatever the list scrolls in. */
function scrollToTop(el) {
  if (!el) return;
  const sp = scrollParentOf(el);
  if (sp) sp.scrollTop += el.getBoundingClientRect().top - sp.getBoundingClientRect().top - 2;
  else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 2, behavior: "auto" });
}

/*
 * Loading the A to Z list as it is read. The next page is asked for whenever
 * the end of the list is on screen or within END_NEAR_PX of it -- checked on
 * every scroll (the page or any box the list scrolls in), on resize, right
 * after each page lands, and every END_CHECK_MS as a backstop. So a short
 * list (a letter with a few doctors, a jump near the end of the alphabet)
 * fills the screen by itself, and a page that lands while the reader sits at
 * the bottom is followed by the next one without another scroll. Asking
 * while a page is on its way, after a failure or once everything is loaded
 * does nothing (the list keeps that rule itself).
 */
const END_NEAR_PX = 600;
const END_CHECK_MS = 1200;

/** Is `el` on screen, or within END_NEAR_PX below it (or below the box the list scrolls in)? */
function endIsNear(el) {
  if (!el || !el.isConnected) return false;
  let bottom = window.innerHeight;
  const sp = scrollParentOf(el);
  if (sp) bottom = Math.min(bottom, sp.getBoundingClientRect().bottom);
  return el.getBoundingClientRect().top - bottom < END_NEAR_PX;
}

/**
 * Phone: the Doctors bar and the search row slide away while the cards are
 * scrolled down and come back on any scroll up or near the top (the user,
 * 15 Dec 2026). Only the cards' own scroll counts (the rail's .dtr-scroll),
 * not chip rows, the people list or the page. Not while typing a search.
 */
function useHideTopOnScroll(on) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!on) {
      setHidden(false);
      return undefined;
    }
    let last = null;
    let still = 0;
    let acc = 0; // how far the cards moved in one direction since it last turned
    let cur = false;
    const set = (v) => {
      if (v === cur) return;
      cur = v;
      acc = 0;
      still = Date.now() + 500; // the bar's own slide moves things: let it settle
      setHidden(v);
    };
    const onScroll = (e) => {
      // Only the cards' box beside the team panel: when the whole page
      // scrolls, the bar already scrolls away with it.
      const box = e.target;
      if (!box?.classList?.contains("dtr-scroll")) return;
      const y = box.scrollTop;
      const max = box.scrollHeight - box.clientHeight;
      // The first read, the settle time, and the bounce past either end
      // (iPhone) only update where we are; they never flip the bar.
      if (last == null || Date.now() < still || y < 0 || y > max - 2) {
        last = y;
        acc = 0;
        return;
      }
      const dy = y - last;
      last = y;
      if (!dy) return;
      acc = Math.sign(dy) === Math.sign(acc) ? acc + dy : dy;
      if (y < 24) return set(false); // back at the top
      if (document.activeElement?.classList?.contains("dlt-in")) return; // typing a search
      if (!cur && acc > 56 && y > 96) set(true); // a clear scroll down
      else if (cur && acc < -40) set(false); // a clear scroll up
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [on]);
  return on && hidden;
}

function useLoadWhileEndShows(on, endRef, load, progress) {
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    if (!on || typeof window === "undefined") return undefined;
    let frame = 0;
    const check = () => {
      frame = 0;
      if (endIsNear(endRef.current)) loadRef.current?.();
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    soon();
    document.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    const timer = setInterval(soon, END_CHECK_MS);
    return () => {
      document.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
      clearInterval(timer);
      if (frame) cancelAnimationFrame(frame);
    };
    // `progress` changes when a page lands or the list starts again: check at once.
  }, [on, endRef, progress]);
}

// The bar's padding (top and bottom), the least height of one item on a
// shortened bar, how long a resting finger waits before jumping, and how long
// the bubble stays after the finger lifts.
const RAIL_PAD = 8;
const ITEM_MIN = 18;
const REST_MS = 250;
const BUBBLE_HOLD_MS = 300;

/**
 * The bar's items for `step` (see useLetterBar): every letter, or the first,
 * the last and every step-th one with a "•" for each run left out. Each item
 * knows the letters it covers (from..to, indexes into `letters`).
 */
function railItems(letters, step) {
  const n = letters.length;
  if (step <= 1) return letters.map((l, i) => ({ ...l, kind: "letter", from: i, to: i }));
  const keep = [];
  for (let i = 0; i < n; i += step) keep.push(i);
  if (keep[keep.length - 1] !== n - 1) keep.push(n - 1);
  const out = [];
  keep.forEach((i, k) => {
    const prev = k > 0 ? keep[k - 1] : -1;
    if (prev >= 0 && i - prev > 1) out.push({ kind: "dot", ch: `${letters[prev + 1]?.ch}-${letters[i - 1]?.ch}`, from: prev + 1, to: i - 1 });
    out.push({ ...letters[i], kind: "letter", from: i, to: i });
  });
  return out;
}

/** How the bar's n letters fit in `room` px: its step, height, and whether it fits at all. */
function railFit(n, full, room) {
  if (!n) return { step: 0, height: 0, ok: false };
  if (room >= full) return { step: 0, height: full, ok: true };
  const inner = room - 2 * RAIL_PAD;
  if (inner >= n * ITEM_MIN) return { step: 1, height: room, ok: true };
  const blank = Array.from({ length: n }, () => ({ ch: "" }));
  for (let k = 2; k < n; k += 1) {
    const count = railItems(blank, k).length;
    if (count * ITEM_MIN <= inner) return { step: k, height: Math.min(room, count * 24 + 2 * RAIL_PAD), ok: true };
  }
  return { step: 0, height: 0, ok: false };
}

/**
 * The design's A–Z bar behaviour (azPos / azAt / azJump / azFlash): which
 * letter is current as the list scrolls, where the bar sits, tapping and
 * dragging along it, the letter bubble, and the flash on the letter reached.
 *
 * A letter whose doctors are not loaded yet is handed to `onMissing` (the
 * list then restarts at that letter, a new set of ERP reads). So a drag only
 * moves the bubble and the highlight; the jump -- a scroll, or that restart --
 * happens ONCE, when the finger lifts (or, for a loaded letter, rests on it
 * for REST_MS). A tap is a drag that never moved.
 *
 * SHORT BARS, like a phone's contacts: when the page opens, the search, tiles
 * and chips leave the bar little room. `step` says how it fits:
 *   0  every letter at its natural size (as before);
 *   1  every letter, the same height each (at least ITEM_MIN px);
 *   k  the first and last letter and every k-th one between, with a "•"
 *      standing for the letters left out.
 * It is worked out again as the room changes (scroll, resize, the list
 * growing), so the full bar comes back once the top has scrolled away. On a
 * shortened bar the finger is read against ALL the letters, spread evenly
 * along it, so sliding over a "•" gives the letters it stands for.
 */
function useLetterBar(on, onMissing) {
  const wrapRef = useRef(null);
  const railRef = useRef(null);
  const reduced = useMedia(REDUCED_MOTION);
  const [cur, setCur] = useState("");
  const [stuck, setStuck] = useState(false);
  const [flash, setFlash] = useState({ ch: "", n: 0 });
  const [bubble, setBubble] = useState({ ch: "", y: 0, hold: false });
  const [step, setStep] = useState(0);
  // Values the scroll and pointer handlers need right now, not as of the
  // last render.
  const live = useRef({
    letters: [],
    idx: -1,
    drag: false,
    freeze: false,
    last: "",
    jumped: "",
    rest: null,
    step: 0,
    raf: 0,
    timers: new Set(),
  });
  const onMissingRef = useRef(onMissing);
  useLayoutEffect(() => {
    onMissingRef.current = onMissing;
  });

  const later = useCallback((fn, ms) => {
    const t = setTimeout(() => {
      live.current.timers.delete(t);
      fn();
    }, ms);
    live.current.timers.add(t);
    return t;
  }, []);
  const cancel = useCallback((t) => {
    if (t == null) return;
    clearTimeout(t);
    live.current.timers.delete(t);
  }, []);

  // The round marker behind the current letter.
  const placeMarker = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const marker = rail.querySelector("[data-az-ind]");
    const bs = [...rail.querySelectorAll("button")];
    const { idx } = live.current;
    // The item holding the current letter: its own, or the "•" standing for it.
    const b = bs.find((x) => Number(x.dataset.from) <= idx && idx <= Number(x.dataset.to));
    if (!marker || !b || idx < 0) return;
    const lh = (bs.find((x) => x.dataset.has === "1") ?? b).offsetHeight;
    const size = Math.max(16, Math.min(20, lh + 2));
    marker.style.width = `${size}px`;
    marker.style.height = `${size}px`;
    marker.style.marginLeft = `${-size / 2}px`;
    marker.style.transform = `translateY(${Math.round(b.offsetTop + b.offsetHeight / 2 - size / 2)}px)`;
  }, []);

  const position = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const sp = scrollParentOf(wrap);
    const edge = sp ? sp.getBoundingClientRect().top : 0;
    let c = "";
    let cEl = null;
    for (const g of wrap.querySelectorAll("[data-az]")) {
      const letter = g.getAttribute("data-az");
      if (!letter) continue;
      if (!c || g.getBoundingClientRect().top - edge <= 44) {
        c = letter;
        cEl = g;
      } else break;
    }
    if (!live.current.drag && c) setCur(c);
    setStuck(!!cEl && cEl.getBoundingClientRect().top - edge < -2);

    const rail = railRef.current;
    if (!rail) return;
    if (live.current.freeze) {
      placeMarker();
      return;
    }
    const r = wrap.getBoundingClientRect();
    const lim = Math.min(window.innerHeight, bottomBarTop(rail)) - 12;
    const ls = live.current.letters;
    const nHas = ls.filter((x) => x.has).length;
    const full = Math.round(16 + nHas * 22 + (ls.length - nHas) * 8.8);
    const center = 12 + Math.max(0, (lim - 12 - full) / 2);
    const top = Math.max(r.top + 6, center, edge + 6);
    // The room the bar has right now, and the way its letters fit in it.
    const room = Math.min(r.bottom, lim) - top;
    const fit = railFit(ls.length, full, room);
    const h = fit.step === 0 ? Math.min(full, room) : fit.height;
    if (fit.step !== live.current.step) {
      live.current.step = fit.step;
      setStep(fit.step);
    }
    rail.style.top = `${top}px`;
    rail.style.height = `${Math.max(0, h)}px`;
    rail.style.visibility = fit.ok && room >= Math.min(full, 150) ? "visible" : "hidden";
    placeMarker();
  }, [placeMarker]);

  const sync = useCallback(() => {
    if (live.current.raf) return;
    live.current.raf = requestAnimationFrame(() => {
      live.current.raf = 0;
      position();
    });
  }, [position]);

  const flashCount = useRef(0);
  const flashLetter = useCallback(
    (ch) => {
      flashCount.current += 1;
      const n = flashCount.current;
      setFlash({ ch, n });
      later(() => setFlash((f) => (f.n === n ? { ch: "", n } : f)), 900);
    },
    [later],
  );

  // Scroll so the group for `ch` sits at the top, its header just stuck.
  // False when that letter's doctors are not loaded.
  const jump = useCallback((ch) => {
    const g = wrapRef.current?.querySelector(`[data-az="${ch}"]`);
    if (!g) return false;
    scrollToTop(g);
    return true;
  }, []);

  // The jump, once per drag: scroll to a loaded letter, or restart the list
  // at one that is not loaded.
  const commit = useCallback(
    (ch) => {
      cancel(live.current.rest);
      live.current.rest = null;
      if (!ch || ch === live.current.jumped) return;
      live.current.jumped = ch;
      if (jump(ch)) flashLetter(ch);
      else onMissingRef.current?.(ch);
    },
    [cancel, jump, flashLetter],
  );

  // The letter under the finger, or the nearest one that has doctors. Only
  // the bubble and the highlight follow the finger.
  const at = useCallback(
    (y) => {
      const rail = railRef.current;
      const ls = live.current.letters;
      const n = ls.length;
      if (!rail || !n) return;
      const r = rail.getBoundingClientRect();
      const bs = rail.querySelectorAll("button");
      let i = n - 1;
      if (live.current.step > 1) {
        // A shortened bar: every letter is reachable. Over a letter, that
        // letter; over a "•", the letters it stands for, spread along it.
        let item = bs[bs.length - 1];
        for (const x of bs) {
          if (x.getBoundingClientRect().bottom >= y) {
            item = x;
            break;
          }
        }
        const from = Number(item?.dataset.from ?? n - 1);
        const to = Number(item?.dataset.to ?? n - 1);
        const q = item ? item.getBoundingClientRect() : r;
        const frac = Math.max(0, Math.min(0.999, (y - q.top) / Math.max(1, q.height)));
        i = Math.max(0, Math.min(n - 1, from + Math.floor(frac * (to - from + 1))));
      } else {
        for (let k = 0; k < bs.length; k += 1) {
          if (bs[k].getBoundingClientRect().bottom >= y) {
            i = k;
            break;
          }
        }
      }
      // The bubble rides with the finger, kept beside the bar.
      const by = Math.max(0, Math.min(r.height, y - r.top));
      let j = -1;
      for (let d = 0; d < n && j < 0; d += 1) {
        if (ls[i + d]?.has) j = i + d;
        else if (ls[i - d]?.has) j = i - d;
      }
      if (j < 0) return;
      const ch = ls[j].ch;
      if (ch === live.current.last) {
        setBubble((b) => (b.y === by && b.hold ? b : { ...b, y: by, hold: true }));
        return;
      }
      const first = !live.current.last;
      live.current.last = ch;
      // Resting on a loaded letter scrolls there without lifting the finger.
      // One that is not loaded waits for the finger to lift: restarting the
      // list rebuilds the bar under it.
      cancel(live.current.rest);
      live.current.rest = later(() => {
        const loaded = wrapRef.current?.querySelector(`[data-az="${ch}"]`);
        if (live.current.drag && live.current.last === ch && loaded) commit(ch);
      }, REST_MS);
      if (!first && navigator.vibrate) {
        try {
          navigator.vibrate(4);
        } catch {
          // Some browsers refuse vibration without a user setting; fine.
        }
      }
      setBubble({ ch, y: by, hold: true });
      setCur(ch);
    },
    [cancel, later, commit],
  );

  // After the list restarted at a letter: bring its first group to the top
  // and flash it, as a jump to a loaded letter does.
  const land = useCallback(
    (ch) => {
      if (!jump(ch)) return;
      setCur(ch);
      flashLetter(ch);
    },
    [jump, flashLetter],
  );

  const releaseTimer = useRef(null);
  const onPointerDown = useCallback(
    (e) => {
      const rail = railRef.current;
      if (!rail || (e.button && e.button !== 0)) return;
      e.preventDefault();
      try {
        rail.setPointerCapture(e.pointerId);
      } catch {
        // Capture is a nicety: dragging still works over the bar itself.
      }
      cancel(releaseTimer.current);
      live.current.freeze = true;
      live.current.drag = true;
      live.current.last = "";
      live.current.jumped = "";
      at(e.clientY);
    },
    [at, cancel],
  );
  const onPointerMove = useCallback((e) => {
    if (live.current.drag) at(e.clientY);
  }, [at]);
  const onPointerUp = useCallback(() => {
    if (!live.current.drag) return;
    live.current.drag = false;
    // The one jump of this drag (unless resting already made it).
    commit(live.current.last);
    cancel(releaseTimer.current);
    releaseTimer.current = later(() => {
      setBubble((b) => ({ ...b, hold: false }));
      releaseTimer.current = later(() => {
        live.current.freeze = false;
        const rl = railRef.current;
        if (rl && !reduced) {
          rl.style.transition =
            "top .32s cubic-bezier(.22,1,.36,1),height .32s cubic-bezier(.22,1,.36,1),box-shadow .25s";
          later(() => {
            if (railRef.current) railRef.current.style.transition = "box-shadow .25s cubic-bezier(.22,1,.36,1)";
          }, 360);
        }
        position();
      }, 170);
    }, BUBBLE_HOLD_MS);
  }, [cancel, commit, later, position, reduced]);

  // A letter "clicked" without a pointer (a screen reader): jump straight there.
  const onLetter = useCallback(
    (e, ch, has) => {
      if (!has || (e && e.detail)) return;
      setCur(ch);
      if (jump(ch)) flashLetter(ch);
      else onMissingRef.current?.(ch);
    },
    [jump, flashLetter],
  );

  // Follow the list as it scrolls, wherever it scrolls (the page or a box
  // inside it): scroll events do not bubble, but they can be caught on the
  // way down.
  useEffect(() => {
    if (!on) return undefined;
    const store = live.current;
    document.addEventListener("scroll", sync, { passive: true, capture: true });
    window.addEventListener("resize", sync);
    return () => {
      document.removeEventListener("scroll", sync, { capture: true });
      window.removeEventListener("resize", sync);
      if (store.raf) cancelAnimationFrame(store.raf);
      store.raf = 0;
    };
  }, [on, sync]);

  // The room also changes without a scroll: the list growing as pages land,
  // the top section changing height (tiles, chips), the box resizing.
  useEffect(() => {
    if (!on || typeof ResizeObserver !== "function") return undefined;
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const ro = new ResizeObserver(sync);
    ro.observe(wrap);
    const sp = scrollParentOf(wrap);
    if (sp) {
      ro.observe(sp);
      if (sp.firstElementChild) ro.observe(sp.firstElementChild);
    }
    return () => ro.disconnect();
  }, [on, sync]);

  useEffect(() => {
    const store = live.current;
    return () => {
      store.timers.forEach((t) => clearTimeout(t));
      store.timers.clear();
    };
  }, []);

  return {
    wrapRef,
    railRef,
    cur,
    stuck,
    flash,
    bubble,
    step,
    live,
    sync,
    placeMarker,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onLostPointerCapture: onPointerUp },
    onLetter,
    land,
  };
}

/**
 * The bar itself: the design's `.az-rail`, letters, round marker and bubble.
 * On a shortened bar (`step` > 1) some letters give way to a "•"; the bubble
 * (a 56px brand-purple circle) rides beside the finger while it drags.
 */
function LetterRail({ railRef, letters, current, bubble, step, handlers, onLetter }) {
  const reduced = useMedia(REDUCED_MOTION);
  const curIdx = letters.findIndex((x) => x.ch === current);
  const items = railItems(letters, step);
  return (
    <div
      ref={railRef}
      className="dl-rail"
      role="group"
      aria-label="Jump to letter"
      {...handlers}
      style={{
        ...DOCTOR_FONT,
        boxShadow: bubble.hold
          ? "0 0 0 1px rgba(67,45,215,.18),0 10px 24px -8px rgba(30,42,90,.45)"
          : "0 0 0 1px rgba(30,42,90,.06),0 6px 16px -8px rgba(30,42,90,.28)",
      }}
    >
      <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column" }}>
        <div
          data-az-ind="1"
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            width: 20,
            height: 20,
            marginLeft: -10,
            borderRadius: "50%",
            background: "linear-gradient(150deg,#5a46e6,#432dd7)",
            boxShadow: "0 4px 10px -3px rgba(67,45,215,.6)",
            pointerEvents: "none",
            opacity: curIdx >= 0 ? 1 : 0,
            willChange: "transform",
            transition: "transform .3s cubic-bezier(.22,1,.36,1),opacity .2s",
          }}
        />
        {items.map((l) => {
          const mine = curIdx >= l.from && curIdx <= l.to;
          if (l.kind === "dot") {
            // Stands for the letters left out; the finger reads them all.
            return (
              <button
                key={l.ch}
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                data-from={l.from}
                data-to={l.to}
                className="dl-rail-b"
                style={{ flexGrow: 1 }}
              >
                <span style={{ fontSize: 11, fontWeight: 700, lineHeight: 1, color: mine ? "#fff" : "#a3abbb", transition: "color .2s" }}>•</span>
              </button>
            );
          }
          return (
            <button
              key={l.ch}
              type="button"
              tabIndex={-1}
              aria-disabled={!l.has}
              aria-label={l.has ? `Jump to ${l.ch}` : `${l.ch}, no doctors`}
              data-from={l.from}
              data-to={l.to}
              data-has={l.has ? "1" : "0"}
              onClick={(e) => onLetter(e, l.ch, l.has)}
              className="dl-rail-b"
              style={{ flexGrow: step === 0 ? (l.has ? 5 : 2) : 1 }}
            >
              {l.has ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: 1,
                    color: l.ch === current ? "#fff" : "#364153",
                    transition: "color .2s",
                  }}
                >
                  {l.ch}
                </span>
              ) : step === 0 ? (
                <span style={{ width: 3, height: 3, borderRadius: "50%", background: "#d3d8e3" }} />
              ) : (
                // Shortened bar: a letter with no doctors stays a letter (pale),
                // so it does not read as one of the "•".
                <span style={{ fontSize: 11, fontWeight: 700, lineHeight: 1, color: "#cdd2dc" }}>{l.ch}</span>
              )}
            </button>
          );
        })}
      </div>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          right: 36,
          top: bubble.y,
          width: 56,
          height: 56,
          marginTop: -28,
          borderRadius: "50%",
          background: "#432dd7",
          boxShadow: "0 12px 26px -10px rgba(67,45,215,.7)",
          display: "grid",
          placeItems: "center",
          pointerEvents: "none",
          opacity: bubble.hold ? 1 : 0,
          transform: reduced ? "none" : `scale(${bubble.hold ? 1 : 0.7})`,
          transformOrigin: "right center",
          transition: reduced ? "none" : "opacity .2s ease,transform .24s cubic-bezier(.22,1,.36,1)",
        }}
      >
        <span style={{ color: "#fff", fontSize: 26, fontWeight: 800, lineHeight: 1, letterSpacing: "-.02em" }}>{bubble.ch}</span>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- placeholder */

// Name bars of different lengths, so the placeholders read as a list of
// different doctors rather than one card stamped out eight times.
const NAME_WIDTHS = ["72%", "56%", "80%", "62%", "48%", "76%", "58%", "68%"];

/**
 * One placeholder card, built on the real card's box: same padding, corners,
 * border, shadow, and the same rows at the same heights -- avatar, a name
 * line, the pills, the dashed rule, the City | HQ | code line. Swapping it for
 * the real card therefore moves nothing.
 */
function CardSkeleton({ index }) {
  return (
    <div
      aria-hidden="true"
      className="box-border flex h-full flex-col gap-3 rounded-2xl border border-[#edf0f5] bg-white px-3.5 pb-3 pt-3.5 shadow-[0_1px_2px_rgba(16,24,40,.04),0_8px_18px_-12px_rgba(30,42,90,.24)]"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="dr-sk h-11 w-11 flex-none rounded-[14px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-[7px] pt-px">
          {/* The real name line is 20px tall; the bar sits in the middle of it. */}
          <span className="flex h-5 items-center">
            <span className="dr-sk h-[13px] rounded-md" style={{ width: NAME_WIDTHS[index % NAME_WIDTHS.length] }} />
          </span>
          <span className="flex gap-1.5">
            <span className="dr-sk h-[22px] w-16 rounded-full" />
            <span className="dr-sk h-[22px] w-9 rounded-full" />
          </span>
        </div>
      </div>
      <span className="mt-auto block h-0 border-t border-dashed border-[#e0e4ec]" />
      <span className="-mt-0.5 flex h-6 items-center gap-2">
        <span className="dr-sk h-3 w-[72px] rounded" />
        <span className="dr-sk h-3 w-[84px] rounded" />
        <span className="dr-sk ml-auto h-3 w-14 rounded" />
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- list */

export default function DoctorList({
  // Rows to show INSTEAD of the list's own. Leave empty on the Doctor page.
  data,
  // How many columns from 768px up. 0 = the design's own (2, 3, then 4 as the
  // screen widens). Phones always follow the design.
  desktopColumns = 0,
  skeletonCount = 8,
  // The design's top area: the search box, and the filter button that opens
  // the list engine's own Filter / Sort panel.
  showTopBar = false,
  // The design's speciality chips above the list.
  showChips = true,
  // On a phone with no sort chosen yet, put the list in name order.
  sortByName = true,
  // The design's A–Z bar and letter headers (phone, name order, 20+ doctors).
  showLetterBar = true,
  // The doctor code (Lead id) to ring, e.g. the doctor open beside the list.
  selectedCode,
  // --- passed to every card, exactly as Doctor Card takes them ---
  nameField,
  codeField,
  specialityField,
  hqField,
  cityField,
  tagsField,
  tagLabelField,
  showAvatar = true,
  showCopyCode = true,
  showCategories = true,
  clickable = true,
  cardClick = "preview",
  detailLabel = "Doctor detail",
  employee,
  // Plan visit on the cards, the map and the Select bar (DoctorPlanVisit.jsx).
  // Needs `me`, the page's layout data, for who is planning.
  showPlanVisit = false,
  me,
  // Off: Plan visit runs every planner check, then "Demo – not saved".
  savePlanToErp = false,
  erpUrl,
  authToken,
  onDoctorClick,
  onCopyCode,
  // The design's violet "Add doctor" button beside the filter button. It opens
  // the Add new doctor wizard (AddDoctorWizard.jsx); onAddDoctor() is also
  // called when it is pressed.
  showAddDoctor = true,
  onAddDoctor,
  // The design's "Clinics & hospitals" / "Visiting card" tiles (phone A to Z list).
  showTiles = true,
  // The design's Select button: tick doctors to inactivate them.
  showSelect = true,
  // The design's List | Map switch.
  showMapView = true,
  // The list engine's refresh pill ("⟳ 5 Aug, 11:25 ⌄") in the top bar, beside
  // Download. Off by default.
  showSync = false,
  // On: the "Clinics & hospitals" / "Visiting card" tiles on a wider screen
  // too. They count and filter through the A to Z list read from ERP, so that
  // list (true A to Z) is used there as well -- without the phone's A–Z bar
  // and letter headers. Off (the default): tiles and A to Z on a phone only.
  tilesOnDesktop = false,
  // Off (the default): Inactivate shows its success state with "Demo – not
  // saved" and writes nothing. On: Inactivate writes a Doctor Delete Request
  // (and the Add doctor wizard sends its request, as with saveClinicsToErp).
  saveToErp = false,
  // Requests for approval (ERP "Visiting Cards"), apart from saveToErp so they
  // can be on while Inactivate stays off: the doctor popup's clinic Add / Edit
  // and the Add doctor wizard. Nothing is written to the doctor or its Address
  // directly. Off: "Demo – not saved".
  saveClinicsToErp = false,
  className,
}) {
  const list = useListSlot();
  const views = useDataViews();
  // Set below, once the panel's own choices exist: clears Issue, Tags and the sort.
  const clearPageFilters = useRef(null);
  const inCanvas = false; // was Plasmic Studio's canvas check
  const isPhone = useMedia(PHONE);

  const ownRows = Array.isArray(data);
  const fromList = !ownRows && list != null;
  const rows = useMemo(() => {
    if (ownRows) return data;
    return Array.isArray(list?.sortedData) ? list.sortedData : [];
  }, [ownRows, data, list?.sortedData]);
  const keys = useMemo(() => rowKeys(rows), [rows]);

  // Loading: the list's own read (the engine reports it three ways: a query
  // running, a load, a refresh), or (with server search on) a search round
  // still out. The same test the engine's own "Loading more" uses.
  const engineBusy =
    fromList &&
    (list.executingQuery === true ||
      Boolean(list.isLoading) ||
      list.isRevalidating === true ||
      Boolean(views?.serverOps?.searching));

  // Has the list's first read finished? Before it starts the engine says
  // "not loading" with no rows, which is not the same as "nothing matched":
  // an empty list is only believed once a read has been seen to start AND
  // end. Remembered in state, updated during render -- React's pattern for a
  // value that follows the props it was given. `round` counts reads that
  // ended, so a load that was dropped can be asked for again.
  const [reads, setReads] = useState({ busy: false, round: 0 });
  if (fromList && reads.busy !== engineBusy) {
    setReads({ busy: engineBusy, round: reads.round + (engineBusy ? 0 : 1) });
  }
  const firstReadDone = reads.round > 0 || rows.length > 0;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!fromList || firstReadDone) return undefined;
    const t = setTimeout(() => setGaveUp(true), FIRST_LOAD_GRACE_MS);
    return () => clearTimeout(t);
  }, [fromList, firstReadDone]);
  const waiting = fromList && !firstReadDone && !gaveUp;

  // --- the query's fields: the name and the code to sort by, and which the
  // speciality filter is stored under ---
  // Names are ordered by the FULL name, lead_name -- never the first name.
  // The phone's A to Z list still files "Dr Ajay" under A: it reads the
  // "Dr " names by what follows the "Dr " (doctorAzList.js).
  const nameSort = useMemo(() => findExact(list?.sortFields, "lead_name"), [list?.sortFields]);
  const specLeaf = leafOf(specialityField || "custom_specialty__name");
  const specKey = useMemo(
    () => findField(list?.searchFields, [specLeaf, "custom_specialty__name", "custom_specialty"])?.key ?? specLeaf,
    [list?.searchFields, specLeaf],
  );

  // --- name order on a phone, once, when nothing else was chosen ---
  const sortTried = useRef(false);
  const setSortConfig = list?.setSortConfig;
  const sortConfig = list?.sortConfig;
  useEffect(() => {
    if (!sortByName || !fromList || sortTried.current) return;
    // Wait until the query's Sort Fields have arrived; then decide once.
    if (!nameSort || typeof setSortConfig !== "function") return;
    sortTried.current = true;
    if (sortConfig) return; // a sort is already chosen: leave it
    if (!window.matchMedia?.(PHONE)?.matches) return; // the design's phone default only
    setSortConfig({ field: nameSort.full, direction: "asc" });
  }, [sortByName, fromList, nameSort, setSortConfig, sortConfig]);

  // --- speciality chips ---
  const filterValues = list?.preFilterValues;
  // The team side panel's pick (DoctorTeamRail.jsx): its seats narrow the
  // list, the map and the counts as one more filter on the doctor's seat.
  const scope = useDoctorScope();
  // On a BE's seat the side panel picks Prescriber / Non Prescriber (support
  // in the last 3 months, doctorPrescriber.js; the user, 2026-12-16).
  // The side panel says which BE seat it is on (a BE's own seat has no scope).
  const [railBe, setRailBe] = useState(null);
  const beSeat = railBe || (scope?.seat && roleOfSeat(scope.seat) === "BE" ? scope.seat : null);
  const beSeats = useMemo(() => (beSeat ? [beSeat] : null), [beSeat]);
  const [rxPick, setRxPick] = useState("");
  const rxCodes = usePrescriberCodes({ erpUrl, authToken, seats: beSeats, enabled: Boolean(beSeat) });
  const rxC = useMemo(() => (beSeat ? prescriberClause(rxPick, rxCodes) : null), [beSeat, rxPick, rxCodes]);
  const scopedValues = useMemo(() => {
    if (!scope?.seats?.length) return filterValues;
    return { ...(filterValues ?? {}), [SEAT_FIELD]: scope.seats };
  }, [filterValues, scope]);
  // The side panel's To plan / Planned / Visited (doctorStatus.js): one more
  // clause on the list, the map and the counts, once the month has loaded.
  const monthStatus = useDoctorStatus();
  const stClause = useMemo(() => statusClause(monthStatus.status, monthStatus.sets), [monthStatus.status, monthStatus.sets]);
  // The Filters and sort panel's HQ tab (doctorFilters.js): one more clause,
  // like the status, on the list, the map and the speciality counts.
  const hqs = useDoctorHq();
  const hqC = useMemo(() => hqClause(hqs), [hqs]);
  useEffect(() => () => setDoctorHq([]), []);
  const statusMore = useMemo(() => {
    const c = [...(stClause ? [stClause] : []), ...(hqC ? [hqC] : [])];
    return c.length ? c : undefined;
  }, [stClause, hqC]);
  const countClauses = useMemo(() => {
    const c = [...(scope?.clauses ?? []), ...(stClause ? [stClause] : []), ...(hqC ? [hqC] : [])];
    return c.length ? c : null;
  }, [scope, stClause, hqC]);
  // The HQ tab's own counts: the team and status, not the HQ picked.
  const hqCountClauses = useMemo(() => {
    const c = [...(scope?.clauses ?? []), ...(stClause ? [stClause] : [])];
    return c.length ? c : null;
  }, [scope, stClause]);
  const applyFilterValues = list?.applyFilterValues;
  const queryId = typeof list?.dataSource === "string" ? list.dataSource : "";
  const chipsOn = showChips && fromList && typeof applyFilterValues === "function";
  // The total is read with the page (the BE side panel's Non Prescriber); the
  // count per speciality only once something shows it -- the Filters panel,
  // a picked speciality, or the plan cards (17 Dec 2026: was on every open).
  const [specWanted, setSpecWanted] = useState(Boolean(DOCTOR_FEATURES.planCards));
  const specTotal = useSpecialityCounts({
    enabled: chipsOn,
    erpUrl,
    authToken,
    queryId,
    fieldname: toFilterFieldname(specKey),
    scopeClauses: countClauses,
    totalOnly: true,
  });
  const specFull = useSpecialityCounts({
    enabled: chipsOn && specWanted,
    erpUrl,
    authToken,
    queryId,
    fieldname: toFilterFieldname(specKey),
    scopeClauses: countClauses,
  });
  const counts = specWanted ? specFull : { status: specTotal.status === "ready" ? "loading" : specTotal.status, total: specTotal.total, items: EMPTY };
  const rxIn = useMemo(() => (beSeat && rxCodes ? [...(countClauses ?? []), prescriberClause("rx", rxCodes)] : null), [beSeat, rxCodes, countClauses]);
  const rxCounts = useSpecialityCounts({
    enabled: chipsOn && Boolean(rxIn),
    erpUrl,
    authToken,
    queryId,
    fieldname: toFilterFieldname(specKey),
    scopeClauses: rxIn,
    totalOnly: true, // only its total is shown (Prescriber)
  });
  const allotment = useSpecialityPlan({ enabled: chipsOn, erpUrl, authToken, seat: scope?.seat ?? null });
  const specPicked = Array.isArray(filterValues?.[specKey]) ? filterValues[specKey].filter(hasValue) : [];
  // One speciality picked: its chip is on. Several (picked in the panel): none is.
  const chipSelected = specPicked.length === 1 ? String(specPicked[0]) : specPicked.length === 0 ? null : "\u0000";
  const pickChip = (value) => {
    if (!value && specPicked.length === 0) return; // "All" while nothing is picked
    const next = { ...(filterValues ?? {}) };
    if (value) next[specKey] = [value];
    else delete next[specKey];
    applyFilterValues(next);
  };

  // What "Clear search and filters" has to clear, if anything.
  const term = String(views?.serverOps?.inputTerm || list?.searchTerm || "");
  const tableFiltersOn = Object.values(list?.filters ?? {}).some((f) => hasValue(f?.value));
  const panelFiltersOn = Object.values(filterValues ?? {}).some(hasValue);
  const canClear = term.trim() !== "" || tableFiltersOn || panelFiltersOn || hqs.length > 0;

  const clear = () => {
    // The search box: in server-search mode the term lives in the provider,
    // otherwise in the engine. Clearing one that is already empty is a no-op.
    views?.serverOps?.setTerm?.("");
    list?.setSearchTerm?.("");
    setDoctorHq([]);
    clearPageFilters.current?.();
    if (tableFiltersOn) list?.clearAllFilters?.();
    // The Filter / Sort panel's choices (and the chips): cleared the way the
    // panel's own Clear does, leaving the order as it is. A list engine
    // without that function can only be cleared from the panel, so the
    // reader is taken there instead.
    if (panelFiltersOn) {
      if (typeof applyFilterValues === "function") applyFilterValues({});
      else list?.openFilterSortSidebar?.({ sortOnly: false });
    }
  };

  // --- the top area: the search box and the filter button ---
  const ops = views?.serverOps ?? null;
  const topOn = Boolean(showTopBar) && fromList;
  const rawRows = fromList && Array.isArray(list?.rawData) ? list.rawData : EMPTY;

  // The search box. Inside a DataProvider (Views) the term is kept there, and
  // with its Server search on, ERP searches every doctor. With Server search
  // off the engine does not take the term up (it reports it back only when
  // it searches), so it is handed to the engine's own search of the doctors
  // loaded instead -- never to both, or ERP's matches would be searched again.
  const viewsOwnsTerm = typeof ops?.setTerm === "function";
  const boxTerm = String((viewsOwnsTerm ? ops.inputTerm : list?.searchTerm) ?? "");
  const setBoxTerm = (value) => (viewsOwnsTerm ? ops.setTerm(value) : list?.setSearchTerm?.(value));
  const serverSearchOn = Boolean(ops?.available) && String(ops?.term ?? "") === boxTerm.trim();
  const setClientTerm = list?.setSearchTerm;
  const clientTerm = String(list?.searchTerm ?? "");
  useEffect(() => {
    if (!topOn || !viewsOwnsTerm || typeof setClientTerm !== "function") return;
    const want = serverSearchOn ? "" : boxTerm;
    if (clientTerm !== want) setClientTerm(want);
  }, [topOn, viewsOwnsTerm, serverSearchOn, boxTerm, clientTerm, setClientTerm]);

  // The filter button opens the list engine's OWN Filter / Sort panel: the
  // one the app's "Filter / Sort" button opens today, with its own groups,
  // options and buttons. The engine keeps that panel even with its header
  // hidden, and hands out the call that opens it. Like the engine's own
  // button, it exists only for a query saved for the client with Search or
  // Sort Fields; without it there is no filter button.
  const panelOn =
    fromList &&
    (typeof list?.openFilterSortSidebar === "function" || typeof list?.setFilterSortSidebarVisible === "function") &&
    list?.clientSave === true &&
    (Object.keys(list?.searchFields ?? {}).length > 0 || Boolean(list?.sortFields));
  const openPanel = () => {
    // The page's scrollbar width, for the CSS that locks the page from the
    // first frame of the panel's slide (LIST_CSS, --dl-sbw). Measured now,
    // while the page can still scroll.
    if (typeof document !== "undefined") {
      const sbw = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      document.documentElement.style.setProperty("--dl-sbw", `${sbw}px`);
    }
    if (typeof list?.openFilterSortSidebar === "function") list.openFilterSortSidebar({ sortOnly: false });
    else list?.setFilterSortSidebarVisible?.(true);
  };

  // The badge counts as the engine's own button does: one for a sort, one for
  // every value picked (a speciality chip included). The phone's A to Z order,
  // which the list takes by itself when nothing is chosen, is not counted.
  const defaultSort = sortByName && isPhone && nameSort ? { field: nameSort.full, direction: "asc" } : null;
  const sortCounts = Boolean(sortConfig?.field) && !(defaultSort && sameSort(sortConfig, defaultSort));
  const appliedCount =
    (sortCounts ? 1 : 0) +
    Object.values(filterValues ?? {}).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);

  // --- true A to Z order on a phone (doctorAzList.js) ---
  // In the phone's name order (A to Z, or no order chosen yet) the doctors are
  // read straight from ERP in TRUE A to Z order -- "Dr Ajay" and a bare
  // "Ajay" side by side -- with the same search, chip and Filter / Sort
  // choices, and ERP's own count per letter. Any other order, a wider screen
  // or Studio's canvas shows the list engine's rows as they come.
  const sortLeaf = leafOf(sortConfig?.field);
  const descending = String(sortConfig?.direction ?? "asc").toLowerCase() === "desc";
  const nameAscending = !sortConfig?.field || (sortLeaf === "lead_name" && !descending);
  const azMode =
    fromList &&
    !inCanvas &&
    (isPhone || Boolean(tilesOnDesktop)) &&
    Boolean(sortByName) &&
    nameAscending &&
    hasValue(erpUrl) &&
    hasValue(authToken) &&
    queryId !== "";

  // --- the design's tiles under the search (A to Z list only: they count
  // and filter straight from ERP) ---
  // A tile tapped on shows only the doctors missing it. Clinics: no
  // geo-tagged clinic / hospital linked (doctorAzList.js readGeoDoctors; the
  // user, 2026-12-16 -- was ERP's "address created" flag). Visiting card: ERP
  // has no field for it yet, so every doctor is missing one.
  const [gap, setGap] = useState("");
  const dropPlanCard = useRef(null); // clears a plan card's filter (set below, once it is known)
  const tilesOn = topOn && azMode && Boolean(showTiles);
  const gapNow = tilesOn ? gap : "";
  const geoDoctors = useGeoDoctors({ erpUrl, authToken, enabled: tilesOn });
  const noClinic = useMemo(() => clinicMissing(geoDoctors), [geoDoctors]);
  // "No visiting card": doctors without a saved card (doctorVerified.js).
  const verifiedCodes = useVerifiedCodes({ erpUrl, authToken });
  const noCard = useMemo(() => clinicMissing(verifiedCodes), [verifiedCodes]);
  const gapOnly = gapNow === "pl" ? noClinic : gapNow === "vc" ? noCard : undefined;
  const gapExtra = useMemo(() => (rxC ? [...(gapOnly ?? []), rxC] : gapOnly), [gapOnly, rxC]);
  const [toastNode, flash] = useToast();

  const az = useAzList({
    enabled: azMode,
    erpUrl,
    authToken,
    queryId,
    filterValues: scopedValues,
    term: boxTerm,
    searchFields: ops?.searchableFields,
    extra: gapExtra,
    more: statusMore,
    untiled: stClause ? [stClause] : undefined,
    // Per-letter counts only feed the A–Z bar and letter headers; off now, so
    // ERP is asked for the total alone ("N doctors").
    letters: LETTER_BAR || LETTER_HEADERS,
  });
  const azSession = az.session ?? 0;

  const tileRows = useMemo(() => {
    const t = az.tiles;
    return [
      { k: "pl", title: "Clinics & hospitals", have: t ? t.clinics : null, n: t ? t.total : null, what: "a clinic or hospital" },
      { k: "vc", title: "Verified profile", have: t ? t.verified ?? 0 : null, n: t ? t.total : null, what: "a verified profile" },
    ];
  }, [az.tiles]);
  const tapTile = (r) => {
    const on = gap === r.k;
    if (!on && r.n > 0 && r.have === r.n) {
      flash(`Every doctor has ${r.what}`);
      return;
    }
    setGap(on ? "" : r.k);
    // The action bar filters one card at a time: picking this one drops a
    // To remove / To add / Fine card's filter.
    if (!on) dropPlanCard.current?.();
    // The tiles count All doctors, so their list is All too: the side
    // panel's To plan / Planned / Visited goes to All (the user, 2026-12-16).
    if (!on) setDoctorStatus("all");
  };

  // --- List | Map (DoctorMapView.jsx) ---
  const [view, setView] = useState("list");
  const mapAllowed = topOn && Boolean(showMapView);
  const mapOn = mapAllowed && view === "map";
  const topHidden = useHideTopOnScroll(isPhone && !mapOn);
  const listRef = useRef(null);
  const listWidth = useWidthOf(listRef);
  // The team side panel and the new card need ERP; Studio's canvas and rows
  // handed in keep the plain list.
  const teamOn = !inCanvas && !ownRows && hasValue(erpUrl) && hasValue(authToken) && queryId !== "";
  const railWide = !isPhone;
  const railW = teamOn ? (railWide ? RAIL_W_WIDE : RAIL_W_PHONE) : 0;
  const mapWide = listWidth - railW >= MAP_SIDE_LIST_MIN;

  // --- the Filters and sort panel (DoctorFilterBar.jsx) ---
  // Issue and Tags and the sort are the page's own; HQ is doctorFilters.js;
  // Speciality is the list's own filter (the chips' old one).
  const [issues, setIssues] = useState([]);
  const [tagsPicked, setTagsPicked] = useState([]);
  const [sortKey, setSortKey] = useState(DEFAULT_SORT);
  const [panelTab, setPanelTab] = useState(null); // the tab it opened on, or null
  const [warm, setWarm] = useState(false); // the Issue tab is open: read its counts
  // The count per speciality is first needed when the panel opens or one is picked.
  useEffect(() => {
    if (!specWanted && (panelTab != null || specPicked.length > 0)) setSpecWanted(true);
  }, [specWanted, panelTab, specPicked.length]);
  const filtersOn = teamOn;
  // Tags (DoctorTagAsk.jsx, on this device for now): the doctors are read
  // whole, then kept if they carry a picked tag.
  const tagsOn = filtersOn && !mapOn && tagsPicked.length > 0;
  // An Issue or an ROI sort needs every doctor's numbers (doctorRanked.js):
  // the doctors (up to 1,000) are read in name order, then their numbers.
  const rankOn = filtersOn && !mapOn && needsNumbers(sortKey, issues);
  const rankFields = useMemo(
    () => ({ nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField }),
    [nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField],
  );
  const rankRead = useMapDoctors({
    enabled: rankOn || tagsOn || (warm && filtersOn),
    erpUrl,
    authToken,
    queryId,
    filterValues: scopedValues,
    term: boxTerm,
    searchFields: ops?.searchableFields,
    extra: gapExtra,
    fields: rankFields,
    more: statusMore,
    located: false,
  });
  const rankCodes = useMemo(() => rankRead.rows.map((r) => String(r?.name ?? "")).filter(Boolean), [rankRead.rows]);
  const ranked = useRankedMetrics({ enabled: (rankOn || warm) && rankRead.status === "ready", erpUrl, authToken, codes: rankCodes });
  const tagStoreNow = useTagStore();
  const rankList = useMemo(() => {
    const tagged = (row) => !tagsOn || hasAnyTag(tagStoreNow, String(row?.name ?? ""), tagsPicked);
    if (tagsOn && !rankOn) {
      if (rankRead.status !== "ready") return null;
      return rankRead.rows.filter(tagged).map((row) => ({ row, key: String(row?.name ?? ""), letter: "" }));
    }
    if (!rankOn || rankRead.status !== "ready" || ranked.status !== "ready") return null;
    const items = rankRead.rows
      .map((row, i) => ({ row, key: String(row?.name ?? ""), i, m: ranked.map.get(String(row?.name ?? "")) }))
      .filter((x) => x.key && passesIssues(x.m, issues) && tagged(x.row));
    items.sort(sorter(sortKey));
    return items.map((x) => ({ row: x.row, key: x.key, letter: "" }));
  }, [tagsOn, tagsPicked, tagStoreNow, rankOn, rankRead.status, rankRead.rows, ranked.status, ranked.map, issues, sortKey]);
  const rankFailed = (rankOn && (rankRead.status === "error" || ranked.status === "error")) || (tagsOn && rankRead.status === "error");
  const rankWaiting = (rankOn || tagsOn) && !rankList && !rankFailed;
  // The doctor whose popup the map's "View details" opened.
  const [mapPeek, setMapPeek] = useState(null);
  // The doctor open as a PeekCards card (DoctorPeekCards): { id, from: "list" | "map", rows? }.
  const [peek, setPeek] = useState(null);
  const openListPeek = useCallback((own) => own?.code && setPeek({ id: String(own.code), from: "list" }), []);
  const peekTo = useCallback((code) => setPeek((p) => (code && p ? { ...p, id: code } : null)), []);

  // The design's letter headers and A–Z bar: once there are 20 doctors or
  // more (ERP's count for the search and filters, when it has come).
  const lettersOn = LETTER_HEADERS && showLetterBar && azMode && isPhone && !mapOn && !rankOn && !tagsOn && (az.counts?.total ?? az.entries.length) >= AZ_MIN_ROWS;

  const allGroups = useMemo(() => {
    if (rankList) return [{ letter: "", entries: rankList }];
    if (rankOn) return [{ letter: "", entries: [] }];
    if (!azMode) return [{ letter: "", entries: rows.map((row, i) => ({ row, key: keys[i] })) }];
    const entries = az.entries.map((e) => ({ row: e.row, key: e.code, letter: e.letter }));
    if (!lettersOn) return [{ letter: "", entries }];
    const out = [];
    entries.forEach((e) => {
      const last = out[out.length - 1];
      if (last && last.letter === e.letter) last.entries.push(e);
      else out.push({ letter: e.letter, entries: [e] });
    });
    return out;
  }, [rankList, rankOn, azMode, lettersOn, az.entries, rows, keys]);
  const shownCount = allGroups.reduce((n, g) => n + g.entries.length, 0);

  // Only the first REVEAL_STEP cards are drawn (and read their numbers); 20
  // more each time the end of the list comes near (the user, 16 Dec 2026).
  // A new list (search, filter, sort, team, button) starts again at 20.
  const revealKey = `${azSession}|${rankOn ? 1 : 0}|${mapOn ? 1 : 0}|${allGroups[0]?.entries?.[0]?.key ?? ""}`;
  const [reveal, setReveal] = useState({ key: revealKey, n: REVEAL_STEP });
  const revealN = reveal.key === revealKey ? reveal.n : REVEAL_STEP;
  const groups = useMemo(() => {
    let left = revealN;
    const out = [];
    for (const g of allGroups) {
      if (left <= 0) break;
      out.push(g.entries.length <= left ? g : { ...g, entries: g.entries.slice(0, left) });
      left -= g.entries.length;
    }
    return out.length ? out : [{ letter: "", entries: [] }];
  }, [allGroups, revealN]);
  const drawnCount = Math.min(shownCount, revealN);
  const revealMore = useCallback(() => setReveal((r) => ({ key: revealKey, n: (r.key === revealKey ? r.n : REVEAL_STEP) + REVEAL_STEP })), [revealKey]);

  // --- Select & Inactivate (the design's Select mode; DoctorInactivate.jsx) ---
  const shownEntries = useMemo(() => groups.flatMap((g) => g.entries), [groups]);
  // The doctor card's swipe goes through the list's loaded doctors, in order.
  const listRows = useMemo(() => shownEntries.map((e) => e.row), [shownEntries]);
  // The card's field names, as DoctorCard reads them (its defaults when unset).
  const peekFields = useMemo(() => {
    const f = { nameField: "lead_name", codeField: "name", specialityField: "custom_specialty__name", hqField: "territory", cityField: "city", tagsField: "custom_role_profile", tagLabelField: "department__name" };
    const given = { nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField };
    Object.keys(given).forEach((k) => given[k] !== undefined && given[k] !== null && (f[k] = given[k]));
    return f;
  }, [nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField]);
  const openMapPeek = useCallback(
    (row, rows) => {
      const code = String(deriveDoctor(row, peekFields).code || "");
      if (code) setPeek({ id: code, from: "map", rows: rows && rows.length ? rows : [row] });
    },
    [peekFields],
  );
  const selFields = useMemo(
    () => ({ nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField }),
    [nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField],
  );
  // --- Plan visit (DoctorPlanVisit.jsx) ---
  const planOn = Boolean(showPlanVisit && me?.employee);
  const [planFor, setPlanFor] = useState(null); // [{ code, name, speciality }] while open
  // Warm the planner quietly a few seconds after the page opens (the user,
  // 16 Dec 2026): the Plan visit sheet loads the team, this month's events
  // and leaves the first time, and those are cached, so the sheet is usually
  // ready by the time it is opened. Same planner code, only earlier.
  useEffect(() => {
    if (!erpUrl || !authToken || !me?.employee) return undefined;
    let done = false;
    const warm = () => {
      if (done) return;
      done = true;
      import("./DoctorPlanVisit").catch(() => null);
      import("./doctorPlanVisit")
        .then((m) => {
          if (!m.bindPlanner({ erpUrl, authToken, me })) return;
          Promise.resolve(m.loadTeam()).catch(() => null);
          m.loadMonth().catch(() => null);
        })
        .catch(() => null);
    };
    const t = setTimeout(() => {
      if (typeof window !== "undefined" && window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 3000 });
      else warm();
    }, 3000);
    return () => {
      done = true;
      clearTimeout(t);
    };
  }, [erpUrl, authToken, me]);
  const [planned, setPlanned] = useState(() => new Map()); // code -> "Fri 12"
  const planRow = useCallback(
    (row) => {
      const d = deriveDoctor(row, selFields);
      if (d.code) setPlanFor([{ code: d.code, name: d.rawName || d.name || d.code, speciality: d.speciality || "" }]);
    },
    [selFields],
  );
  // The doctor popup's "Add to plan": the doctor is already derived there.
  const planOwn = useCallback((d) => {
    if (d?.code) setPlanFor([{ code: d.code, name: d.rawName || d.name || d.code, speciality: d.speciality || "" }]);
  }, []);
  const planPicked = useCallback((list) => {
    const docs = list.filter((d) => d?.code).map((d) => ({ code: d.code, name: d.name || d.code, speciality: d.speciality || "" }));
    if (docs.length) setPlanFor(docs);
  }, []);
  const planDone = useCallback((codes, day) => {
    const label = day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
    setPlanned((m) => {
      const next = new Map(m);
      codes.forEach((c) => next.set(String(c), label));
      return next;
    });
  }, []);

  // The doctors the map shows (DoctorMapView reports them), so "Select all"
  // in map view ticks the map's doctors.
  const [mapShown, setMapShown] = useState([]);
  // Who each doctor's BE is: the team's names (doctorTeam.js, read once).
  const [team, setTeam] = useState(null);
  useEffect(() => {
    if (!teamOn) return undefined;
    let alive = true;
    loadTeam({ erpUrl, authToken })
      .then((t) => { if (alive) setTeam(t); })
      .catch(() => {});
    return () => { alive = false; };
  }, [teamOn, erpUrl, authToken]);
  // A manager (someone with a team under them, or the top of the tree) gets
  // Tag and Ask to plan in the Select bar.
  const manager = Boolean(team && (!team.root || (team.children.get(team.root) ?? []).length > 0));
  const tagStore = useTagStore();
  // Read the doctors' tags from ERP ("Doctor Tag"), as the reader: who tags,
  // who marks done, and the tags that closed by themselves (DoctorTagAsk.jsx).
  useEffect(() => {
    if (!erpUrl || !authToken) return undefined;
    let alive = true;
    import("./doctorSave")
      .then(({ resolveRequester }) => resolveRequester({ erpUrl, authToken }))
      .catch(() => null)
      .then((r) => {
        if (!alive) return;
        startTags({
          erpUrl,
          authToken,
          me: { email: r?.email || "", name: r?.name || "", seat: r?.seat || "", employee: me?.employee || team?.employeeOf?.(r?.seat) || "" },
        });
      });
    return () => {
      alive = false;
    };
  }, [erpUrl, authToken, me?.employee, team]);
  const sel = useSelection({ shown: mapOn ? mapShown : shownEntries, fields: selFields, erpUrl, authToken, saveToErp, flash, onPlan: planOn ? planPicked : undefined, light: mapOn, team, manager: teamOn && manager });
  const selectAllowed = topOn && Boolean(showSelect);
  // Select works in both views; the ticks stay when the view changes.
  const selectOn = selectAllowed;
  const pickView = (v) => {
    if (v !== "map") setMapPeek(null);
    setPeek(null);
    setView(v);
  };

  // The map's doctors. The list loads 20 at a time, so the map reads its own
  // from ERP: the same search, chip, filters and tile, only doctors with a
  // location, only the fields it needs, up to 1,000. Without ERP (Studio's
  // canvas, rows handed in) it places the list's own rows.
  const mapFromErp = !inCanvas && !ownRows && hasValue(erpUrl) && hasValue(authToken) && queryId !== "";
  const mapData = useMapDoctors({
    enabled: mapOn && mapFromErp,
    erpUrl,
    authToken,
    queryId,
    filterValues: scopedValues,
    term: boxTerm,
    searchFields: ops?.searchableFields,
    extra: gapExtra,
    fields: selFields,
    more: statusMore,
  });
  const mapRows = mapFromErp ? mapData.rows : rows;
  // "1,000 of 30,293 shown" beside List | Map, once the map's doctors are in.
  const mapNote =
    mapOn && mapFromErp && mapData.status === "ready" && mapRows.length > 0 ? (
      <MapCapNote shown={mapRows.length} total={mapData.total} narrow={listWidth < MAP_NOTE_FULL_MIN} />
    ) : null;

  // --- Add doctor (AddDoctorWizard.jsx) ---
  // The design's "… added to your list" message shows on the list once the
  // wizard closes after a save. With Save to ERP on, the doctor joins the list
  // only after the ABM approves, so it says the request was sent instead.
  const addOn = topOn && Boolean(showAddDoctor) && DOCTOR_FEATURES.addDoctor; // held back for now (doctorFeatures.js)
  const [wizardOpen, setWizardOpen] = useState(false);
  // The + menu's Plan visit: the planner's own form (DoctorPlannerVisit).
  const [plannerOpen, setPlannerOpen] = useState(false);
  const closePlanner = useCallback(() => setPlannerOpen(false), []);
  const addedRef = useRef([]);
  const openWizard = () => {
    addedRef.current = [];
    setWizardOpen(true);
    if (typeof onAddDoctor === "function") onAddDoctor();
  };
  const doctorSaved = useCallback((r) => {
    addedRef.current.push({ name: String(r?.doctorName ?? "").trim(), demo: Boolean(r?.demo) });
  }, []);
  const closeWizard = useCallback(() => {
    setWizardOpen(false);
    const got = addedRef.current;
    addedRef.current = [];
    if (got.length === 0) return;
    const demo = got.every((x) => x.demo);
    const who = got.length === 1 ? got[0].name || "The doctor" : `${got.length} doctors`;
    flash(demo ? `${who} added to your list` : `${who} saved`, demo);
  }, [flash]);

  // A letter is a letter on the bar when ERP counts doctors under it (the
  // ones loaded, until the counts come); the rest are dots. Names starting
  // with a digit or a sign ("#") come last, after Z, in the list and on the
  // bar, like a phone's contacts.
  const letters = useMemo(() => {
    if (!lettersOn) return [];
    const by = az.counts?.by;
    const loaded = new Set(groups.map((g) => g.letter));
    const has = (ch) => (by ? by[ch] > 0 : loaded.has(ch));
    return (has("#") ? [...ALPHABET, "#"] : ALPHABET).map((ch) => ({ ch, has: has(ch) }));
  }, [lettersOn, az.counts, groups]);

  // "N doctors" under each header: ERP's count, or the doctors loaded once
  // every one of them is.
  const countOf = (g) => {
    const n = az.counts?.by?.[g.letter];
    if (Number.isFinite(n) && n > 0) return n;
    return az.done ? g.entries.length : null;
  };

  // A letter not loaded yet: the list restarts at it (the first letter there
  // is: from the very top), back at the top of the list where its doctors
  // will come in.
  const bodyRef = useRef(null);
  const landPending = useRef(false);
  const firstLetter = letters.find((l) => l.has)?.ch ?? "";
  const restartAt = (ch) => {
    landPending.current = true;
    az.restartAt(ch === firstLetter ? null : ch);
    const body = bodyRef.current;
    if (!body) return;
    const sp = scrollParentOf(body);
    if (body.getBoundingClientRect().top < (sp ? sp.getBoundingClientRect().top : 0)) scrollToTop(body);
  };

  const bar = useLetterBar(lettersOn, restartAt);
  const current = letters.some((l) => l.has && l.ch === bar.cur) ? bar.cur : (groups[0]?.letter ?? "");

  // Hand the bar's handlers the letters and the current one, then place it.
  // After a restart, the letter reached comes to the top and flashes once
  // its doctors are in.
  useLayoutEffect(() => {
    bar.live.current.letters = letters;
    bar.live.current.idx = letters.findIndex((x) => x.ch === current);
    if (lettersOn) {
      bar.placeMarker();
      bar.sync();
    }
    if (landPending.current && az.status === "ready" && groups[0]?.letter) {
      landPending.current = false;
      bar.land(groups[0].letter);
    }
  });

  // --- loading more as the reader scrolls ---
  // A–Z order loads its own next page. Otherwise the list engine's Load more
  // is asked, when the engine is set to leave that to the page (Load More
  // Mode "Button") -- with "Scroll" the engine's own loader does it.
  const paging = views?.paging;
  const engineLoads =
    fromList && !azMode && !rankOn && !tagsOn && paging?.enabled === true && paging?.mode === "button" && typeof paging?.loadMore === "function";
  const inHand = rawRows.length;
  const serverTotal = ops?.available ? (ops.term ? ops.matchCount : ops.totalCount) : null;
  const narrowed = clientTerm.trim() !== "" || Object.keys(list?.filters ?? {}).length > 0;
  // The engine's own rule for "there may be more" (its paginator's).
  const engineMore = Number.isFinite(serverTotal)
    ? inHand < serverTotal
    : narrowed || inHand >= (Number(paging?.fetchSize) || 0);
  const endRef = useRef(null);
  const endInView = () => {
    const el = endRef.current;
    return Boolean(el) && el.getBoundingClientRect().top < window.innerHeight;
  };
  // With nothing to scroll (a short list on a tall screen), the next page is
  // asked for while the end of the list is on screen -- once per page that
  // added doctors, so a list that cannot grow does not ask again and again.
  const askedAt = useRef(-1);
  const onNoScroller = () => {
    if (!endInView()) return;
    if (engineLoads && askedAt.current !== inHand) {
      askedAt.current = inHand;
      paging.loadMore();
    }
  };

  // A to Z: the next page whenever the end of the list is on screen (or near).
  const azShown = azMode ? az.entries.length : 0;
  // Cards already loaded but not drawn yet come first.
  useLoadWhileEndShows(!mapOn && drawnCount < shownCount, endRef, revealMore, `${revealKey}|${drawnCount}|${shownCount}`);
  useLoadWhileEndShows(
    azMode && !mapOn && !rankOn && !tagsOn && az.status === "ready" && azShown > 0 && drawnCount >= azShown && !az.done && !az.failed,
    endRef,
    az.loadMore,
    `${azSession}|${azShown}|${az.busy ? 1 : 0}|${drawnCount}`,
  );

  const cols = Math.floor(Number(desktopColumns));
  const fixedCols = Number.isFinite(cols) && cols > 0 ? Math.min(cols, 8) : 0;
  const skeletons = Math.min(Math.max(Math.floor(Number(skeletonCount)) || 0, 1), 24);

  // Dropped in Studio outside a list, with no rows bound: say where it goes.
  // On a live page it draws nothing rather than a misleading empty list.
  const beOf = useCallback(
    (seatList) => {
      if (!team || !Array.isArray(seatList)) return null;
      const seats = seatList.filter(Boolean);
      const inScope = scope?.seats?.length ? seats.filter((x) => scope.seats.includes(x)) : seats;
      const pool = inScope.length ? inScope : seats;
      const be = pool.find((x) => team.isBe(x)) ?? pool[0];
      const name = be ? team.nameOf(be) : null;
      return name ? { name } : null;
    },
    [team, scope],
  );
  const readBase = useCallback(() => readListBase(queryId), [queryId]);
  // ROI, support, first support and the last 3 visits, for the cards shown.
  // In the Map view: the map's doctors, nearest first, the first 120 of them.
  const cardCodes = useMemo(
    () => (mapOn ? mapShown.slice(0, MAP_METRICS_MAX).map((e) => String(e.key)) : shownEntries.map((e) => String(e.key))),
    [mapOn, mapShown, shownEntries],
  );
  const seesService = useSeesService({ erpUrl, authToken });
  const cardMetrics = useCardMetrics({ enabled: teamOn && (mapOn || !rankOn), erpUrl, authToken, codes: cardCodes });
  const metricsOfKey = (k) => (rankOn && !mapOn ? ranked.map.get(k) : cardMetrics.get(k));
  const mapMetricsOf = useCallback((k) => cardMetrics.get(String(k)), [cardMetrics]);
  clearPageFilters.current = () => {
    setIssues([]);
    setTagsPicked([]);
    setSortKey(DEFAULT_SORT);
  };
  // The Issue tab's counts: the doctors in view with each issue, once every
  // doctor's numbers are in.
  const issueCounts = useMemo(() => {
    if (ranked.status !== "ready") return null;
    const by = Object.fromEntries(ISSUES.map((x) => [x.key, 0]));
    rankRead.rows.forEach((row) => {
      const m = ranked.map.get(String(row?.name ?? ""));
      new Set((m?.issues ?? []).map((x) => x.kind)).forEach((k) => {
        if (k in by) by[k] += 1;
      });
    });
    return by;
  }, [ranked.status, ranked.map, rankRead.rows]);

  // The HQ tab: the HQs of the seats in view, with ERP's count of each.
  const hqNames = useMemo(() => {
    if (!team) return EMPTY;
    const seats = scope?.seats?.length ? scope.seats : team.allSeats?.() ?? [];
    return [...new Set([...seats.map((x) => team.hqOf?.(x)).filter(Boolean), ...hqs])].sort();
  }, [team, scope, hqs]);
  const hqCounts = useValueCounts({
    enabled: filtersOn && panelTab != null,
    erpUrl,
    authToken,
    queryId,
    fieldname: HQ_FIELD,
    names: hqNames,
    scopeClauses: hqCountClauses,
  });

  if (!ownRows && !list) {
    if (!inCanvas) return null;
    return (
      <div
        style={DOCTOR_FONT}
        className={`rounded-xl border border-dashed border-[#c7cbe0] bg-white p-4 text-[13px] leading-5 text-[#5b6577] ${className ?? ""}`}
      >
        Doctor List shows the doctors of the list it sits in. Place it inside the Doctors
        DataProvider (Views), in its Cards view.
      </div>
    );
  }

  // The grey cards until the first doctors are in; "No doctor found" only
  // once a read has finished with none.
  const azLoading = az.status === "loading" || az.busy;
  const busy = rankWaiting ? true : rankOn || tagsOn ? false : azMode ? azLoading : engineBusy || waiting;
  const showSkeleton = shownCount === 0 && busy;
  const showError = rankOn ? rankFailed : !tagsOn && azMode && !showSkeleton && (az.status === "error" || (az.failed && shownCount === 0));
  const showEmpty = shownCount === 0 && !showSkeleton && !showError;
  // Grey cards under the list while its next page is on its way.
  const loadingMore =
    shownCount > 0 &&
    !rankOn && !tagsOn && (azMode ? az.busy : engineLoads && engineBusy && Number(paging?.fetchSize) > inHand);

  const chips = chipsOn ? (
    <SpecialityChips
      status={counts.status}
      total={counts.total}
      items={counts.items}
      allotment={allotment}
      selected={chipSelected}
      onPick={pickChip}
    />
  ) : null;

  // --- the action bar (DoctorListTop ActionBar): the ring, the doctors
  // outside the template, and what is filtering the list now ---
  // (no hook here: an early return sits above; the sum is cheap)
  const planChips = chipsOn ? chipsWithPlan(counts.items ?? EMPTY, allotment) : EMPTY;
  const flagCount = planChips.reduce((a, x) => a + (x.state === "flag" ? Number(x.count) || 0 : 0), 0);
  // The % is the doctors' clinic + verified-profile progress, combined: each
  // doctor has two things to finish (the user, 2026-12-16).
  const tl = az.tiles;
  const ring =
    tilesOn && tl && tl.total > 0
      ? {
          have: (tl.clinics ?? 0) + (tl.verified ?? 0),
          n: tl.total * 2,
          label: `Clinics ${formatCount(tl.clinics ?? 0)} + verified ${formatCount(tl.verified ?? 0)} of ${formatCount(tl.total)} doctors`,
        }
      : null;
  const chipNow = chipSelected && chipSelected !== "\u0000" ? planChips.find((x) => x.value === chipSelected) : null;
  const activeNow = chipNow
    ? {
        label: `${specialityLabel(chipNow.value)} ${formatCount(chipNow.count)}${chipNow.allot != null ? `/${formatCount(chipNow.allot)}` : ""}`,
        onClear: () => pickChip(null),
      }
    : gapNow
      ? { label: gapNow === "pl" ? "No clinic" : "No visiting card", onClear: () => setGap("") }
      : null;
  const actionOn = tilesOn || chipsOn;
  // The To remove / To add / Fine cards (DoctorListTop planGroups): tapping
  // one filters the list to its specialities that have doctors.
  const planNow = chipsOn && allotment && counts.status === "ready" ? planGroups(planChips) : null;
  const planValues = (k) => (planNow?.[k]?.specs ?? []).filter((x) => (Number(x.count) || 0) > 0).map((x) => x.value);
  const planOnKey = planNow
    ? ["remove", "add", "fine"].find((k) => {
        const v = planValues(k);
        return v.length > 0 && v.length === specPicked.length && v.every((x) => specPicked.includes(x));
      }) ?? ""
    : "";

  // --- the filter row and the Filters and sort panel ---
  const specOf = (v) => specialityLabel(v);
  const issueLabel = (k) => ISSUES.find((x) => x.key === k)?.label ?? k;
  const tagLabel = (k) => allTags(tagStore).find((x) => x.key === k)?.label ?? k;
  const sortLabel = (k) => SORTS.find((x) => x.key === k)?.label ?? k;
  // The side panel on a BE's seat lists these specialities (one picked at a time).
  // Now Prescriber / Non Prescriber instead of the specialities (the user, 2026-12-16).
  const rxN = rxCounts.status === "ready" ? rxCounts.total : null;
  const allN = specTotal.status === "ready" ? specTotal.total : null;
  const railSpecs = beSeat
    ? [
        { value: "rx", label: "Prescriber", short: "Rx", n: rxN },
        { value: "nrx", label: "Non Prescriber", short: "Non", n: rxN != null && allN != null ? Math.max(0, allN - rxN) : null },
      ]
    : null;
  const rxLabel = rxPick === "rx" ? "Prescriber" : rxPick === "nrx" ? "Non Prescriber" : "";
  const setSpecs = (list) => {
    if (typeof applyFilterValues !== "function") return;
    const next = { ...(filterValues ?? {}) };
    if (list.length) next[specKey] = list;
    else delete next[specKey];
    applyFilterValues(next);
  };
  const tapPlan = (k) => {
    setSpecs(planOnKey === k ? [] : planValues(k));
    if (planOnKey !== k) setGap(""); // one action bar card at a time
  };
  dropPlanCard.current = planOnKey ? () => setSpecs([]) : null;
  const active = filtersOn
    ? [
        ...hqs.map((v) => ({ key: `hq:${v}`, label: v, onDrop: () => setDoctorHq(hqs.filter((x) => x !== v)) })),
        ...issues.map((v) => ({ key: `is:${v}`, label: issueLabel(v), onDrop: () => setIssues((l) => l.filter((x) => x !== v)) })),
        ...tagsPicked.map((v) => ({ key: `tg:${v}`, label: tagLabel(v), onDrop: () => setTagsPicked((l) => l.filter((x) => x !== v)) })),
        ...specPicked.map((v) => ({ key: `sp:${v}`, label: specOf(v), onDrop: () => setSpecs(specPicked.filter((x) => x !== v)) })),
        ...(sortKey !== DEFAULT_SORT ? [{ key: "sort", label: sortLabel(sortKey), onDrop: () => setSortKey(DEFAULT_SORT) }] : []),
        // A Clinics / Visiting card tile tapped in the action bar.
        ...(rxC ? [{ key: "rx", label: rxLabel, onDrop: () => setRxPick("") }] : []),
        ...(gapNow ? [{ key: `gap:${gapNow}`, label: gapNow === "pl" ? "No clinic" : "No visiting card", onDrop: () => setGap("") }] : []),
      ]
    : EMPTY;
  const clearFilters = () => {
    setDoctorHq([]);
    setIssues([]);
    setTagsPicked([]);
    setSortKey(DEFAULT_SORT);
    setGap("");
    setRxPick("");
    if (specPicked.length) setSpecs([]);
  };
  const readingNote =
    ranked.status === "loading"
      ? `Reading ${seesService ? "ROI and visits" : "visits"}: ${ranked.done.toLocaleString("en-IN")} of ${ranked.total.toLocaleString("en-IN")} doctors…`
      : rankRead.status === "loading"
        ? "Reading the doctors…"
        : null;
  // BE and ABM see no Service or ROI (17 Dec 2026): no ROI filters or sorts.
  const sortChoices = seesService ? SORTS : SORTS.filter((x) => !MONEY_SORTS.has(x.key));
  const issueChoices = seesService ? ISSUES : ISSUES.filter((x) => !MONEY_ISSUES.has(x.key));
  const panelGroups = [
    { key: "sort", label: "Sort by", kind: "radio", options: sortChoices.map((x) => ({ value: x.key, label: x.label })) },
    {
      key: "hq",
      label: "HQ",
      kind: "check",
      empty: team ? "No HQ in this team." : "Loading the team's HQs…",
      options: hqNames.map((v) => ({ value: v, label: v, n: hqCounts ? (hqCounts.get(v) ?? 0).toLocaleString("en-IN") : "…" })),
    },
    {
      key: "issue",
      label: "Issue",
      kind: "check",
      note: issueCounts ? null : readingNote ?? (seesService ? "Counts load with every doctor's ROI and visits." : "Counts load with every doctor's visits."),
      options: issueChoices.map((x) => ({ value: x.key, label: x.label, n: issueCounts ? issueCounts[x.key].toLocaleString("en-IN") : "…" })),
    },
    DOCTOR_FEATURES.tagFilter && {
      key: "tags",
      label: "Tags",
      kind: "check",
      note: tagStore.mode === "erp" ? null : tagStore.mode === "offline" ? tagStore.error : "Tags are saved on this device: this ERP has no “Doctor Tag” yet.",
      top: <TagReview flash={flash} />,
      options: allTags(tagStore).map((x) => ({ value: x.key, label: x.label, n: String(countTag(tagStore, x.key)) })),
    },
    {
      key: "spec",
      label: "Speciality",
      kind: "check",
      empty: counts.status === "loading" ? "Loading specialities…" : "No speciality in this list.",
      options: planChips.map((x) => ({
        value: x.value,
        label: specOf(x.value),
        // Counts and the plan notes (Below / Over / Not in plan) are held back with
        // the plan cards (doctorFeatures.js planCards; the user, 16 Dec 2026).
        n: DOCTOR_FEATURES.planCards ? (x.allot != null ? `${formatCount(x.count)} / ${formatCount(x.allot)}` : formatCount(x.count)) : null,
        sub: !DOCTOR_FEATURES.planCards ? null : x.state === "flag" ? "Not in plan" : x.state === "over" ? "Over plan" : x.state === "low" || x.state === "zero" ? "Below plan" : null,
        subTone: x.state === "flag" ? "#b42318" : x.state === "over" ? "#b45309" : "#6b7280",
      })),
    },
  ].filter(Boolean); // a held-back group (doctorFeatures.js) is false
  const panelApplied = { sort: sortKey, hq: hqs, issue: issues, tags: tagsPicked, spec: specPicked };
  const countFor = (d) => {
    if (d.tags.length) {
      if (rankRead.status !== "ready" || !sameList(d.hq, hqs) || !sameList(d.spec, specPicked) || d.issue.length) return null;
      return rankRead.rows.filter((row) => hasAnyTag(tagStore, String(row?.name ?? ""), d.tags)).length;
    }
    const sameHq = sameList(d.hq, hqs);
    const sameSpec = sameList(d.spec, specPicked);
    if (d.issue.length) {
      if (!sameHq || !sameSpec || !issueCounts) return null;
      return rankRead.rows.filter((row) => passesIssues(ranked.map.get(String(row?.name ?? "")), d.issue)).length;
    }
    if (sameHq) {
      if (counts.status !== "ready") return null;
      if (!d.spec.length) return counts.total;
      return (counts.items ?? []).filter((x) => d.spec.includes(x.value)).reduce((n, x) => n + x.count, 0);
    }
    if (!d.spec.length && specPicked.length === 0 && hqCounts) {
      if (!d.hq.length) return counts.status === "ready" && !hqs.length ? counts.total : null;
      return d.hq.reduce((n, v) => n + (hqCounts.get(v) ?? 0), 0);
    }
    return null;
  };
  const applyPanel = (d) => {
    setSortKey(d.sort || DEFAULT_SORT);
    setIssues(d.issue ?? []);
    setTagsPicked(d.tags ?? []);
    setDoctorHq(d.hq ?? []);
    if (!sameList(d.spec, specPicked)) setSpecs(d.spec ?? []);
    setPanelTab(null);
    setWarm(false);
    if (typeof document !== "undefined") document.getElementById("dfb-chip-filters")?.focus();
  };
  const closePanel = () => {
    setPanelTab(null);
    setWarm(false);
  };
  const filterRow = filtersOn ? (
    <FilterToolbar
      term={topOn ? boxTerm : null}
      onTerm={setBoxTerm}
      confirm={DOCTOR_FEATURES.tagFilter ? toConfirmCount(tagStore) : 0}
      count={hqs.length + issues.length + tagsPicked.length + specPicked.length + (sortKey !== DEFAULT_SORT ? 1 : 0) + (gapNow ? 1 : 0)}
      active={active}
      onOpen={setPanelTab}
      onClearAll={clearFilters}
      tabs={[
        { key: "hq", label: "HQ" },
        { key: "issue", label: "Issue" },
        DOCTOR_FEATURES.tagFilter && { key: "tags", label: "Tags" },
        { key: "spec", label: "Speciality" },
        { key: "sort", label: "Sort" },
      ].filter(Boolean)}
    />
  ) : null;
  // Sorted or narrowed by the numbers: say so, and how far the read got.
  // "N doctors" above the cards: ERP's count when it has one, else what is
  // loaded (with a "+" while more pages may follow).
  const listTotal = rankList
    ? rankList.length
    : azMode
      ? Number.isFinite(az.counts?.total) ? az.counts.total : az.done ? az.entries.length : null
      : Number.isFinite(serverTotal) ? serverTotal : engineMore ? null : inHand;
  const countLine =
    listTotal != null
      ? `${listTotal.toLocaleString("en-IN")} ${listTotal === 1 ? "doctor" : "doctors"}`
      : shownCount > 0
        ? `${shownCount.toLocaleString("en-IN")}+ doctors`
        : "";
  const rankNote =
    rankOn && rankList && rankRead.total > rankRead.rows.length
      ? `Sorted the first ${rankRead.rows.length.toLocaleString("en-IN")} of ${rankRead.total.toLocaleString("en-IN")} doctors. Pick a person on the left to narrow the list.`
      : null;

  const cardProps = {
    nameField,
    codeField,
    specialityField,
    hqField,
    cityField,
    tagsField,
    tagLabelField,
    showAvatar,
    showCopyCode,
    showCategories,
    clickable,
    cardClick,
    detailLabel,
    employee,
    erpUrl,
    authToken,
    onDoctorClick,
    onCopyCode,
    saveClinicsToErp: saveClinicsToErp ? true : undefined,
    onOpenPeek: openListPeek,
  };
  // An unset field prop must stay unset, so the card's own default applies.
  Object.keys(cardProps).forEach((k) => { if (cardProps[k] === undefined) delete cardProps[k]; });

  const gridProps = {
    className: "dl-grid",
    "data-cols": fixedCols || undefined,
    style: fixedCols ? { "--dl-cols": fixedCols } : undefined,
  };
  const card = (e) => (
    <DoctorCard
      key={e.key}
      data={e.row}
      {...cardProps}
      selected={selectedCode != null && selectedCode !== "" && e.key === String(selectedCode)}
      {...(teamOn ? { planCard: true, metrics: metricsOfKey(String(e.key)), beOf } : null)}
      {...(planOn ? { onPlanVisit: planRow, plannedLabel: planned.get(String(e.key)) || "" } : null)}
      {...(selectOn
        ? {
            selecting: sel.selecting,
            picked: sel.isPicked(e.key),
            pickable: sel.canPick(e.key),
            statusTag: sel.tagOf(e.key),
            onPick: () => sel.toggle(e.key, e.row),
            onLongPress: () => sel.longPress(e.key, e.row),
          }
        : null)}
    />
  );

  // The app's own Download button (DoctorListDownload.jsx, unchanged). With the
  // top bar on, the page's provider header -- where it used to sit -- is
  // hidden, so the top bar carries it, right of the filter button. Same ERP
  // endpoint and token as the list; empty ones fall back to the button's own
  // defaults.
  const sync = topOn && showSync ? <SyncPill /> : null;
  const download = topOn ? <DoctorListDownload erpUrl={erpUrl || undefined} authToken={authToken || undefined} /> : null;

  return (
    <section
      ref={listRef}
      aria-label="Doctors"
      aria-busy={busy || loadingMore || undefined}
      style={DOCTOR_FONT}
      className={`dl-list ${className ?? ""}`}
    >
      <ListStyles />
      {topOn ? <TopStyles /> : null}

      {topOn ? (
        // The white top area: the search row, then the action bar (the
        // progress card and the speciality chips, opened from one row).
        // On a phone it slides away while the cards scroll down.
        <div className={"dl-topwrap" + (topHidden ? " dl-tophide" : "")} aria-hidden={topHidden || undefined} inert={topHidden || undefined}>
        <div className="dl-topin">
        <TopBar
          term={boxTerm}
          onTerm={setBoxTerm}
          // With the filter row on, search is its icon left of Filters (the user, 2026-12-16).
          noSearch={Boolean(filtersOn)}
          applied={appliedCount}
          onOpenFilter={panelOn && !filtersOn ? openPanel : null}
          // Add doctor sits where Download was (the user, 2026-12-14); Download removed.
          onAddDoctor={addOn ? openWizard : null}
          sync={sync}
          download={null}
          above={
            actionOn ? (
            <ActionBar
              rows={tilesOn ? tileRows : null}
              gap={gapNow}
              onTapTile={tapTile}
              ring={ring}
              flag={DOCTOR_FEATURES.planCards ? flagCount : 0}
              plan={DOCTOR_FEATURES.planCards ? planNow : null}
              planOn={planOnKey}
              onTapPlan={tapPlan}
              active={filtersOn ? null : activeNow}
              help={authToken ? <DoctorHelpCard authToken={authToken} /> : null}
            >
              {filtersOn || !DOCTOR_FEATURES.planCards ? null : chips}
            </ActionBar>
            ) : null
          }
        />
        </div>
        </div>
      ) : filtersOn ? null : (
        chips
      )}
      {!filtersOn && (mapAllowed || selectAllowed) ? (
        <ViewRow
          view={mapOn ? "map" : "list"}
          onView={mapAllowed ? pickView : null}
          selecting={sel.selecting}
          onToggleSelect={selectAllowed ? sel.toggleSelecting : null}
          allOn={sel.allOn}
          onSelectAll={sel.selectAll}
          note={mapNote}
        />
      ) : null}
      {toastNode}
      {filtersOn ? (
        <FilterPanel
          open={panelTab != null}
          tab={panelTab ?? "sort"}
          groups={panelGroups}
          applied={panelApplied}
          defaults={{ sort: DEFAULT_SORT }}
          countFor={countFor}
          onTab={(k) => {
            if (k === "issue") setWarm(true);
          }}
          onApply={applyPanel}
          onClose={closePanel}
          wide={!isPhone}
        />
      ) : null}
      {/* The + button (DoctorFab) is gone (the user, 14 Dec 2026): Add doctor
          is beside the search box. */}
      {plannerOpen ? (
        <DoctorPlannerVisit erpUrl={erpUrl} authToken={authToken} me={me} onClose={closePlanner} />
      ) : null}
      {wizardOpen ? (
        <AddDoctorWizard open onClose={closeWizard} saveToErp={Boolean(saveToErp || saveClinicsToErp)} erpUrl={erpUrl} authToken={authToken} me={me} onSaved={doctorSaved} />
      ) : null}
      {planOn && planFor ? (
        <DoctorPlanVisit
          doctors={planFor}
          erpUrl={erpUrl}
          authToken={authToken}
          me={me}
          saveOn={savePlanToErp}
          light={mapOn}
          flash={flash}
          onClose={() => setPlanFor(null)}
          onDone={(codes, day) => {
            planDone(codes, day);
            if (sel.selecting) sel.stop();
          }}
        />
      ) : null}
      {peek ? (
        <DoctorPeekCards
          frameRef={listRef}
          rows={peek.from === "map" ? peek.rows : listRows}
          id={peek.id}
          onId={peekTo}
          fields={peekFields}
          fromRows={peek.from === "list"}
          planFace={Boolean(teamOn)}
          metricsOf={teamOn ? (peek.from === "map" ? mapMetricsOf : metricsOfKey) : null}
          erpUrl={erpUrl}
          authToken={authToken}
          employee={employee}
          saveClinicsToErp={Boolean(saveClinicsToErp)}
          detailLabel={detailLabel}
          onDoctorClick={onDoctorClick}
          onPlanVisit={planOn ? planOwn : undefined}
          onCopyCode={onCopyCode}
          showCopyCode={showCopyCode}
        />
      ) : null}

      {filtersOn ? <FilterStyles /> : null}
      <TagInfoHost flash={flash} />
      <MaybeRail
        on={teamOn}
        erpUrl={erpUrl}
        authToken={authToken}
        readBase={readBase}
        wide={railWide}
        head={mapAllowed ? <ViewToggle view={mapOn ? "map" : "list"} onView={pickView} /> : null}
        toolbar={filterRow}
        specs={railSpecs}
        specsSub={`Support in last ${RX_MONTHS} months`}
        specOn={rxPick}
        onSpec={(v) => setRxPick(v || "")}
        onBeSeat={setRailBe}
      >
      {mapOn ? (
        <div style={{ margin: "0 5px" }}>
          {filtersOn && mapNote ? <div style={{ padding: "6px 4px 2px" }}>{mapNote}</div> : null}
          {mapFromErp && mapData.status !== "ready" ? (
            <MapStatus kind={mapData.status === "error" ? "error" : "loading"} onRetry={mapData.retry} wide={mapWide} />
          ) : mapRows.length === 0 ? (
            <MapStatus kind="empty" wide={mapWide} />
          ) : (
            <DoctorMapView
              doctors={mapRows}
              onOpenDoctor={openMapPeek}
              onPlanVisit={planOn ? planRow : undefined}
              planned={planOn ? planned : undefined}
              wide={mapWide}
              selecting={selectOn && sel.selecting}
              picked={sel.picked}
              onTick={selectOn ? sel.toggle : undefined}
              onLongPress={selectOn ? sel.longPress : undefined}
              onShown={setMapShown}
              metricsOf={teamOn ? mapMetricsOf : null}
            />
          )}
        </div>
      ) : (
      <div ref={bodyRef}>
      {rankWaiting && readingNote ? (
        <p role="status" style={{ margin: "10px 10px 2px", fontSize: 12.5, lineHeight: "17px", color: "#475467" }}>{readingNote}</p>
      ) : null}
      {/* "Sorted the first 1,000 of N doctors…": not shown (the user, 16 Dec 2026). */}
      {SHOW_RANK_NOTE && rankNote ? <p style={{ margin: "10px 10px 2px", fontSize: 12, lineHeight: "16px", color: "#6b7280" }}>{rankNote}</p> : null}
      {!showSkeleton && !showError && countLine ? (
        // Scrolls with the cards, not pinned (the user, 16 Dec 2026).
        <div style={{ margin: "0 0 2px", padding: "4px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 32, background: "#f3f4f6" }}>
          {/* The team breadcrumb, not "N doctors" (the user, 2026-12-16); the
              count stays only where there is no team panel. */}
          <CrumbOrCount count={countLine} />
          {/* Select all ticks every doctor shown; Clear all shows as soon as any doctor is ticked. */}
          {selectOn ? (
            <span style={{ display: "flex", gap: 12, flex: "none" }}>
              {!sel.allOn ? (
                <button
                  type="button"
                  onClick={sel.selectAll}
                  style={{ flex: "none", height: 32, padding: "0 4px", border: 0, background: "none", color: "#1a4fd6", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
                >
                  Select all
                </button>
              ) : null}
              {sel.selecting && sel.count > 0 ? (
                <button
                  type="button"
                  onClick={sel.clearAll}
                  style={{ flex: "none", height: 32, padding: "0 4px", border: 0, background: "none", color: "#1a4fd6", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
                >
                  Clear all
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}
      {showSkeleton ? (
        <div role="status">
          <span className="sr-only">Loading doctors…</span>
          <div {...gridProps}>
            {Array.from({ length: skeletons }, (_, i) => <CardSkeleton key={i} index={i} />)}
          </div>
        </div>
      ) : showError ? (
        <div role="alert" className="mx-auto my-10 flex max-w-[360px] flex-col items-center gap-3.5 text-center">
          <p className="m-0 text-[15px] font-semibold text-[#1e2a5a]">Couldn&apos;t load doctors</p>
          <p className="m-0 -mt-2 text-[13.5px] leading-[1.5] text-[#6a7282] [text-wrap:pretty]">
            Check the connection and try again.
          </p>
          <div className="flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={rankOn ? rankRead.retry : az.retry}
              className="dl-ghost min-h-11 cursor-pointer rounded-[10px] border border-solid border-[#e5e7eb] bg-white px-3.5 text-[14px] font-semibold text-[#1d293d]"
            >
              Try again
            </button>
          </div>
        </div>
      ) : showEmpty ? (
        // The design's empty state, word for word. With nothing to clear (a
        // list that is simply empty) only the heading is shown: a button that
        // could do nothing would be worse than none.
        <div role="status" className="mx-auto my-10 flex max-w-[360px] flex-col items-center gap-3.5 text-center">
          <p className="m-0 text-[15px] font-semibold text-[#1e2a5a]">{rankOn || tagsOn ? "No doctors match these filters." : "No doctor found"}</p>
          {rankOn || tagsOn ? (
            <div className="flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={clearFilters}
                className="dl-ghost min-h-11 cursor-pointer rounded-[10px] border border-solid border-[#e5e7eb] bg-white px-3.5 text-[14px] font-semibold text-[#1d293d]"
              >
                Clear filters
              </button>
            </div>
          ) : canClear ? (
            <>
              <p className="m-0 -mt-2 text-[13.5px] leading-[1.5] text-[#6a7282] [text-wrap:pretty]">
                Try a different name, DR code or city, or clear the filters.
              </p>
              <div className="flex w-full flex-col gap-2">
                <button
                  type="button"
                  onClick={clear}
                  className="dl-ghost min-h-11 cursor-pointer rounded-[10px] border border-solid border-[#e5e7eb] bg-white px-3.5 text-[14px] font-semibold text-[#1d293d]"
                >
                  Clear search and filters
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : lettersOn ? (
          // Started again at a letter, the list holds nothing above it: kept a
          // screen tall so the bar always fits and a letter higher up can be
          // tapped, even when the letter reached has only a doctor or two.
          <div
            ref={bar.wrapRef}
            className="dl-groups"
            style={{ paddingRight: LETTER_BAR ? 26 : 0, minHeight: az.start ? "100dvh" : undefined }}
          >
            {groups.map((g, gi) => {
              const flashing = bar.flash.ch === g.letter;
              const n = countOf(g);
              return (
                // Letter and place: the "#" group comes last, after Z.
                <div key={`${g.letter}${gi}`} data-az={g.letter} style={{ minWidth: 0 }}>
                  <div
                    // A new key restarts the flash when the same letter is reached again.
                    key={flashing ? `f${bar.flash.n}` : "h"}
                    role="heading"
                    aria-level={3}
                    aria-label={g.letter === "#" ? "Other names" : `Letter ${g.letter}`}
                    className={`dl-azh${flashing ? " dl-flash" : ""}`}
                    style={{
                      boxShadow:
                        bar.stuck && g.letter === current
                          ? "0 10px 14px -12px rgba(30,42,90,.45)"
                          : "0 0 0 rgba(30,42,90,0)",
                    }}
                  >
                    <span aria-hidden="true" className="dl-azl">{g.letter}</span>
                    <span aria-hidden="true" className="dl-azline" />
                    {/* The design's count: every doctor under the letter, loaded or not. */}
                    {n != null ? (
                      <span aria-hidden="true" className="dl-azn">
                        {formatCount(n)} {n === 1 ? "doctor" : "doctors"}
                      </span>
                    ) : null}
                  </div>
                  <div {...gridProps}>{g.entries.map(card)}</div>
                </div>
              );
            })}
          </div>
      ) : (
        <div {...gridProps}>{groups[0].entries.map(card)}</div>
      )}

      {loadingMore ? (
        <div role="status" style={{ marginTop: 12, paddingRight: LETTER_BAR && lettersOn ? 26 : 0 }}>
          <span className="sr-only">Loading more doctors…</span>
          <div {...gridProps}>
            {[0, 1].map((i) => <CardSkeleton key={i} index={shownCount + i} />)}
          </div>
        </div>
      ) : null}
      {azMode && az.failed && shownCount > 0 && !az.busy ? (
        <div className="flex justify-center py-3" style={{ paddingRight: LETTER_BAR && lettersOn ? 26 : 0 }}>
          <button
            type="button"
            onClick={az.retry}
            className="dl-ghost min-h-11 cursor-pointer rounded-[10px] border border-solid border-[#e5e7eb] bg-white px-3.5 text-[14px] font-semibold text-[#1d293d]"
          >
            Couldn&apos;t load more doctors. Try again
          </button>
        </div>
      ) : null}

      {/* The list engine's next page when the end of the list comes near:
          one page per stretch of scrolling, never while one is on its way.
          (A to Z loads its own: useLoadWhileEndShows above.) */}
      {engineLoads ? (
        <EndOfListDetector
          enabled={shownCount > 0}
          hasMore={engineMore}
          busy={engineBusy}
          // A read that ended without new rows (one the engine dropped) can
          // be asked for again.
          progressKey={`${inHand}|${reads.round}`}
          rootMargin="400px"
          onReachEnd={paging.loadMore}
          onScrollerMissing={onNoScroller}
        />
      ) : null}
      <span ref={endRef} aria-hidden="true" />
      </div>
      )}
      {/* With the side panel the cards scroll in their own area: the room
          for the Select bar goes inside it. */}
      {teamOn && selectOn && sel.selecting && !mapOn ? <div aria-hidden="true" style={{ height: 84 }} /> : null}
      </MaybeRail>
      {selectOn && sel.selecting ? (
        <>
          {/* Room under the last cards, so the bar never covers them (the
              map stops above the bar by itself). */}
          {mapOn || teamOn ? null : <div aria-hidden="true" style={{ height: 128 }} />}
          {sel.bar}
        </>
      ) : null}

      {LETTER_BAR && lettersOn && typeof document !== "undefined"
        ? createPortal(
            <LetterRail
              railRef={bar.railRef}
              letters={letters}
              current={current}
              bubble={bar.bubble}
              step={bar.step}
              handlers={bar.handlers}
              onLetter={bar.onLetter}
            />,
            document.body,
          )
        : null}
    </section>
  );
}
