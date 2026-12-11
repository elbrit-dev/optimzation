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

import DoctorCard, { DoctorPopup } from "./DoctorCard";
import DoctorListDownload from "./DoctorListDownload";
import { MapCapNote, MapStatus, ProgressTiles, TopBar, TopStyles, ViewRow } from "./DoctorListTop";
import { ALPHABET, CLINIC_MISSING, useAzList, useMapDoctors } from "./doctorAzList";
import { useToast } from "./doctorToast";
import { useSelection } from "./DoctorInactivate";
import { DOCTOR_FONT, SKELETON_CSS, SKELETON_CSS_HREF, normalizeRow, specialityLabel } from "./doctorRow";
import { cached, gql, makeConn } from "./features/support-report/data/erpClient";

// Loaded only when first needed: the wizard when "Add doctor" is pressed, the
// map (with Leaflet) when Map is picked.
const AddDoctorWizard = dynamic(() => import("./AddDoctorWizard"), { ssr: false });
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
async function readSpecialityCounts(conn, queryId, fieldname) {
  const { root, base } = await readListBase(queryId);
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

/** The chips' numbers: "off" (nothing to read with), "loading", "ready" or "error". */
function useSpecialityCounts({ enabled, erpUrl, authToken, queryId, fieldname }) {
  const reqKey =
    enabled && fieldname && hasValue(erpUrl) && hasValue(authToken)
      ? [erpUrl, authToken, queryId ?? "", fieldname].join("|")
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
    readSpecialityCounts(conn, queryId, fieldname)
      .then((r) => {
        if (!cancelled) setResult({ key: reqKey, total: r.total, items: r.items, failed: false });
      })
      .catch(() => {
        if (!cancelled) setResult({ key: reqKey, total: 0, items: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [reqKey, erpUrl, authToken, queryId, fieldname]);

  if (!reqKey) return { status: "off", total: 0, items: [] };
  if (result.key !== reqKey) return { status: "loading", total: 0, items: [] };
  if (result.failed) return { status: "error", total: 0, items: [] };
  return { status: "ready", total: result.total, items: result.items };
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
 * into view. The design's "/plan" numbers are left out: there is no plan.
 */
function SpecialityChips({ status, total, items, selected, onPick }) {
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
  const chips = [
    { value: "", label: "All", count: total, on: !selected, aria: `All doctors: ${formatCount(total)}` },
    ...items.map((x) => {
      const label = specialityLabel(x.value);
      return { value: x.value, label, count: x.count, on: selected === x.value, aria: `${label}: ${doctors(x.count)}` };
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
          >
            <span className="dl-chip-in">
              <span className="dl-chip-l">{c.label}</span>
              <span className="dl-chip-n">{formatCount(c.count)}</span>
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
  // Off (the default): the Add doctor wizard and Inactivate show their success
  // state with "Demo – not saved" and write nothing. On: the wizard sends its
  // request and Inactivate writes an MSL Delete Request.
  saveToErp = false,
  // The doctor popup's "Clinics & hospitals" only, apart from saveToErp so
  // clinic saves can be on (app-uat) while the wizard and Inactivate stay
  // off. On: a new clinic or hospital is saved through ERP's
  // save_doctor_location helper. Off: "Demo – not saved".
  saveClinicsToErp = false,
  className,
}) {
  const list = useListSlot();
  const views = useDataViews();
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
  const applyFilterValues = list?.applyFilterValues;
  const queryId = typeof list?.dataSource === "string" ? list.dataSource : "";
  const chipsOn = showChips && fromList && typeof applyFilterValues === "function";
  const counts = useSpecialityCounts({
    enabled: chipsOn,
    erpUrl,
    authToken,
    queryId,
    fieldname: toFilterFieldname(specKey),
  });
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
  const canClear = term.trim() !== "" || tableFiltersOn || panelFiltersOn;

  const clear = () => {
    // The search box: in server-search mode the term lives in the provider,
    // otherwise in the engine. Clearing one that is already empty is a no-op.
    views?.serverOps?.setTerm?.("");
    list?.setSearchTerm?.("");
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
    isPhone &&
    Boolean(sortByName) &&
    nameAscending &&
    hasValue(erpUrl) &&
    hasValue(authToken) &&
    queryId !== "";

  // --- the design's tiles under the search (A to Z list only: they count
  // and filter straight from ERP) ---
  // A tile tapped on shows only the doctors missing it. Clinics: ERP's
  // "address created" flag is 0. Visiting card: ERP has no field for it yet,
  // so every doctor is missing one and the list stays as it is.
  const [gap, setGap] = useState("");
  const tilesOn = topOn && azMode && Boolean(showTiles);
  const gapNow = tilesOn ? gap : "";
  const [toastNode, flash] = useToast();

  const az = useAzList({
    enabled: azMode,
    erpUrl,
    authToken,
    queryId,
    filterValues,
    term: boxTerm,
    searchFields: ops?.searchableFields,
    extra: gapNow === "pl" ? CLINIC_MISSING : undefined,
  });
  const azSession = az.session ?? 0;

  const tileRows = useMemo(() => {
    const t = az.tiles;
    return [
      { k: "pl", title: "Clinics & hospitals", have: t ? t.clinics : null, n: t ? t.total : null, what: "a clinic or hospital" },
      { k: "vc", title: "Visiting card", have: t ? 0 : null, n: t ? t.total : null, what: "a visiting card" },
    ];
  }, [az.tiles]);
  const tapTile = (r) => {
    const on = gap === r.k;
    if (!on && r.n > 0 && r.have === r.n) {
      flash(`Every doctor has ${r.what}`);
      return;
    }
    setGap(on ? "" : r.k);
  };

  // --- List | Map (DoctorMapView.jsx) ---
  const [view, setView] = useState("list");
  const mapAllowed = topOn && Boolean(showMapView);
  const mapOn = mapAllowed && view === "map";
  const listRef = useRef(null);
  const listWidth = useWidthOf(listRef);
  const mapWide = listWidth >= MAP_SIDE_LIST_MIN;
  // The doctor whose popup the map's "View details" opened.
  const [mapPeek, setMapPeek] = useState(null);

  // The design's letter headers and A–Z bar: once there are 20 doctors or
  // more (ERP's count for the search and filters, when it has come).
  const lettersOn = showLetterBar && azMode && !mapOn && (az.counts?.total ?? az.entries.length) >= AZ_MIN_ROWS;

  const groups = useMemo(() => {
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
  }, [azMode, lettersOn, az.entries, rows, keys]);
  const shownCount = groups.reduce((n, g) => n + g.entries.length, 0);

  // --- Select & Inactivate (the design's Select mode; DoctorInactivate.jsx) ---
  const shownEntries = useMemo(() => groups.flatMap((g) => g.entries), [groups]);
  const selFields = useMemo(
    () => ({ nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField }),
    [nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField],
  );
  const sel = useSelection({ shown: shownEntries, fields: selFields, erpUrl, authToken, saveToErp, flash });
  const selectAllowed = topOn && Boolean(showSelect);
  const selectOn = selectAllowed && !mapOn;
  const pickView = (v) => {
    if (v === "map") sel.stop();
    else setMapPeek(null);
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
    filterValues,
    term: boxTerm,
    searchFields: ops?.searchableFields,
    extra: gapNow === "pl" ? CLINIC_MISSING : undefined,
    fields: selFields,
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
  const addOn = topOn && Boolean(showAddDoctor);
  const [wizardOpen, setWizardOpen] = useState(false);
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
    flash(demo ? `${who} added to your list` : `${who} sent for approval`, demo);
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
    fromList && !azMode && paging?.enabled === true && paging?.mode === "button" && typeof paging?.loadMore === "function";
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
  useLoadWhileEndShows(
    azMode && !mapOn && az.status === "ready" && azShown > 0 && !az.done && !az.failed,
    endRef,
    az.loadMore,
    `${azSession}|${azShown}|${az.busy ? 1 : 0}`,
  );

  const cols = Math.floor(Number(desktopColumns));
  const fixedCols = Number.isFinite(cols) && cols > 0 ? Math.min(cols, 8) : 0;
  const skeletons = Math.min(Math.max(Math.floor(Number(skeletonCount)) || 0, 1), 24);

  // Dropped in Studio outside a list, with no rows bound: say where it goes.
  // On a live page it draws nothing rather than a misleading empty list.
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
  const busy = azMode ? azLoading : engineBusy || waiting;
  const showSkeleton = shownCount === 0 && busy;
  const showError = azMode && !showSkeleton && (az.status === "error" || (az.failed && shownCount === 0));
  const showEmpty = shownCount === 0 && !showSkeleton && !showError;
  // Grey cards under the list while its next page is on its way.
  const loadingMore =
    shownCount > 0 &&
    (azMode ? az.busy : engineLoads && engineBusy && Number(paging?.fetchSize) > inHand);

  const chips = chipsOn ? (
    <SpecialityChips
      status={counts.status}
      total={counts.total}
      items={counts.items}
      selected={chipSelected}
      onPick={pickChip}
    />
  ) : null;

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
        // The design puts the chips in the white top area, under the search.
        <TopBar
          term={boxTerm}
          onTerm={setBoxTerm}
          applied={appliedCount}
          onOpenFilter={panelOn ? openPanel : null}
          onAddDoctor={addOn ? openWizard : null}
          download={download}
          tiles={tilesOn ? <ProgressTiles rows={tileRows} gap={gapNow} onTap={tapTile} /> : null}
        >
          {chips}
        </TopBar>
      ) : (
        chips
      )}
      {mapAllowed || selectAllowed ? (
        <ViewRow
          view={mapOn ? "map" : "list"}
          onView={mapAllowed ? pickView : null}
          selecting={sel.selecting}
          onToggleSelect={selectAllowed ? sel.toggleSelecting : null}
          note={mapNote}
        />
      ) : null}
      {toastNode}
      {wizardOpen ? (
        <AddDoctorWizard open onClose={closeWizard} saveToErp={Boolean(saveToErp)} erpUrl={erpUrl} authToken={authToken} onSaved={doctorSaved} />
      ) : null}
      {mapOn && mapPeek ? <DoctorPopup data={mapPeek} {...cardProps} onClose={() => setMapPeek(null)} /> : null}

      {mapOn ? (
        <div style={{ margin: "0 5px" }}>
          {mapFromErp && mapData.status !== "ready" ? (
            <MapStatus kind={mapData.status === "error" ? "error" : "loading"} onRetry={mapData.retry} wide={mapWide} />
          ) : mapRows.length === 0 ? (
            <MapStatus kind="empty" wide={mapWide} />
          ) : (
            <DoctorMapView doctors={mapRows} onOpenDoctor={setMapPeek} wide={mapWide} />
          )}
        </div>
      ) : (
      <div ref={bodyRef}>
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
              onClick={az.retry}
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
          <p className="m-0 text-[15px] font-semibold text-[#1e2a5a]">No doctor found</p>
          {canClear ? (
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
            style={{ paddingRight: 26, minHeight: az.start ? "100dvh" : undefined }}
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
        <div role="status" style={{ marginTop: 12, paddingRight: lettersOn ? 26 : 0 }}>
          <span className="sr-only">Loading more doctors…</span>
          <div {...gridProps}>
            {[0, 1].map((i) => <CardSkeleton key={i} index={shownCount + i} />)}
          </div>
        </div>
      ) : null}
      {azMode && az.failed && shownCount > 0 && !az.busy ? (
        <div className="flex justify-center py-3" style={{ paddingRight: lettersOn ? 26 : 0 }}>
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
      {selectOn && sel.selecting ? (
        <>
          {/* Room under the last cards, so the bar never covers them. */}
          <div aria-hidden="true" style={{ height: 150 }} />
          {sel.bar}
        </>
      ) : null}

      {lettersOn && typeof document !== "undefined"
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
