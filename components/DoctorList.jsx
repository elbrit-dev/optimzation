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
import { usePlasmicCanvasContext } from "@plasmicapp/loader-nextjs";
import { TableOperationsContext } from "@/app/datatable/contexts/TableOperationsContext";
import { useSlotId } from "@/app/datatable/components/DataSlot";
import { useDataViews } from "@/app/datatable/contexts/ViewContext";
import { FILTER_INPUT_TYPE, toFilterFieldname, valueInClause } from "@/app/datatable/utils/serverQueryOps";

import DoctorCard from "./DoctorCard";
import {
  FilterSheet,
  SORTS,
  TopBar,
  TopStyles,
  applyLabelFor,
  normValue,
  readListBase,
  useFilterOptions,
  useShowCount,
} from "./DoctorListTop";
import {
  DOCTOR_FONT,
  SKELETON_CSS,
  SKELETON_CSS_HREF,
  azLetter,
  azName,
  normalizeRow,
  pick,
  readField,
  specialityLabel,
  titleCase,
} from "./doctorRow";
import { cached, gql, makeConn } from "./features/support-report/data/erpClient";

/**
 * DoctorList — the Doctor page's list: one DoctorCard per doctor, in the
 * design's grid (main.dc.html, `.dr-list` / `.dr-grid`).
 *
 * WHERE IT GOES: inside the Doctors "DataProvider (Views)", in its Cards view,
 * in place of a Doctor Card repeated by Studio. It reads the rows straight
 * from that list -- the same rows search, Filter / Sort and Load more already
 * act on. Load more and the "Loading more" placeholders under the list stay
 * the list engine's own.
 *
 * WHAT IT ADDS over a repeated card:
 *   - THE TOP AREA (Show Top Bar, off unless switched on): the design's
 *     "Search Doctor..." box, the square filter button beside it, and the
 *     "Filter and sort" sheet (Sort by, Speciality, HQ, City, Category;
 *     Clear and "Show N doctors"). See DoctorListTop.jsx. It drives the list
 *     engine's own search, filters and order -- the engine's Filter / Sort
 *     header can then be switched off in Studio.
 *   - SPECIALITY CHIPS above the list: "All", then one chip per speciality
 *     with ERP's own total for it, read with the reader's own login (so each
 *     reader counts only the doctors they may see). Tapping a chip sets the
 *     same speciality filter the sheet (or the Filter / Sort panel) sets, so
 *     they always agree; tapping it again, or "All", takes it off.
 *   - NAME ORDER on a phone: when the page opens with no sort chosen, the list
 *     is put in name order (A to Z) by the FULL name, lead_name -- the
 *     design's phone default. Any other order can still be picked.
 *   - THE A–Z BAR, phone only, while the list is in name order and at least
 *     20 doctors are loaded: sticky letter headers, and a bar on the right
 *     edge to tap or drag along. It only reaches doctors already loaded; a
 *     letter with none loaded yet shows as a dot. A letter's header shows
 *     "N doctors" once no later page can add to it.
 *   - while the list loads for the first time: grey placeholder cards shaped
 *     like the real card, so the page is never blank;
 *   - when nothing matches: the design's "No doctor found", with "Clear search
 *     and filters" whenever there is something to clear;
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

.dl-chips{margin:0 0 14px}
.dl-row{display:flex;flex-wrap:wrap;gap:6px;padding:10px 28px 10px 0;margin:-9px 0}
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
.dl-row{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scrollbar-width:none;--l:#000;--r:transparent;-webkit-mask-image:linear-gradient(to right,var(--l),#000 24px,#000 calc(100% - 40px),var(--r));mask-image:linear-gradient(to right,var(--l),#000 24px,#000 calc(100% - 40px),var(--r))}
.dl-row::-webkit-scrollbar{display:none}
.dl-row[data-l="1"]{--l:transparent}
.dl-row[data-r="0"]{--r:#000}
.dl-chip{scroll-snap-align:start}
.dl-chip::after{content:"";position:absolute;left:0;right:0;top:-11px;bottom:-11px}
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
@media (prefers-reduced-motion:reduce){.dl-rail,.dl-flash,.dl-flash .dl-azl{animation:none!important}.dl-chip:active{transform:none}}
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
 * How long to keep the placeholders up if the list never starts loading at
 * all. The list engine reports "not loading" for the moment before its first
 * read begins, so an empty list is only believed once a read has been seen;
 * this is the backstop for a page where no read ever comes (a misconfigured
 * query), which then shows the honest empty state instead of loading forever.
 */
const FIRST_LOAD_GRACE_MS = 10000;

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

/** Filter values in one spelling, so two sets of choices compare as equal. */
function filterSignature(values) {
  const out = {};
  Object.keys(values ?? {})
    .sort()
    .forEach((k) => {
      const raw = values[k];
      const list = (Array.isArray(raw) ? raw : [raw]).filter(hasValue).map(String).sort();
      if (list.length) out[k] = list;
    });
  return JSON.stringify(out);
}

/**
 * What the list engine holds for each of the sheet's groups, as the sheet
 * keeps it: per group, each chosen value (in ERP's way of comparing, see
 * normValue) with the exact spellings sent for it.
 */
function picksFrom(values, groups) {
  const out = {};
  groups.forEach((g) => {
    const raw = values?.[g.key];
    const list = (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).filter(hasValue);
    const picks = {};
    list.forEach((v) => {
      const k = normValue(v);
      if (!picks[k]) picks[k] = [];
      picks[k].push(String(v));
    });
    out[g.id] = picks;
  });
  return out;
}

// Where the loaded doctors are counted instead of asking ERP: the fields a
// search looks in.
const LOADED_SEARCH_FIELDS = ["lead_name", "name", "custom_specialty__name", "city", "territory__name", "custom_category__name"];

/** How many of the loaded doctors match these filters and this search. */
function countLoaded(rows, values, term) {
  const keys = Object.keys(values);
  const sets = keys.map((k) => new Set(values[k].map(String)));
  const q = String(term ?? "").trim().toLowerCase();
  let n = 0;
  rows.forEach((r0) => {
    const r = normalizeRow(r0);
    if (!r) return;
    for (let i = 0; i < keys.length; i += 1) {
      const v = readField(r, keys[i]);
      if (v == null || typeof v === "object" || !sets[i].has(String(v))) return;
    }
    if (q && !LOADED_SEARCH_FIELDS.some((k) => String(readField(r, k) ?? "").toLowerCase().includes(q))) return;
    n += 1;
  });
  return n;
}

/*
 * The HQ filter goes to ERP as `territory` (the Lead's HQ field), stored by
 * the list under "territory__name". The list engine also re-checks every
 * loaded row against a filter, by that same name; so HQ is only offered once
 * the Doctors query brings `territory__name` back on its rows -- otherwise
 * that re-check would empty the list.
 */
const HQ_KEY = "territory__name";
const CITY_KEY = "city";
const CATEGORY_KEY = "custom_category__name";
const EMPTY = [];

/* --------------------------------------------------- speciality counts */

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
 * sideways on a phone, with its edges fading while there is more to see, and
 * wraps on wider screens. The selected chip is dark; selecting one scrolls it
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
    return () => window.removeEventListener("resize", edges);
  }, [status, items, edges]);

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
    if (br.left < er.left || br.right > er.right - 40) {
      el.scrollTo({ left: Math.max(0, x - 6), behavior: first || reduced ? "auto" : "smooth" });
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
      <div aria-live="polite" className="sr-only">
        {current ? `${specialityLabel(current.value)}: ${doctors(current.count)}` : ""}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- A–Z bar */

const AZ_COLLATOR = new Intl.Collator(undefined, { sensitivity: "base" });
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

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

/**
 * The design's A–Z bar behaviour (azPos / azAt / azJump / azFlash): which
 * letter is current as the list scrolls, where the bar sits, tapping and
 * dragging along it, the letter bubble, and the flash on the letter reached.
 */
function useLetterBar(on) {
  const wrapRef = useRef(null);
  const railRef = useRef(null);
  const reduced = useMedia(REDUCED_MOTION);
  const [cur, setCur] = useState("");
  const [stuck, setStuck] = useState(false);
  const [flash, setFlash] = useState({ ch: "", n: 0 });
  const [bubble, setBubble] = useState({ ch: "", y: 0, hold: false });
  // Values the scroll and pointer handlers need right now, not as of the
  // last render.
  const live = useRef({ letters: [], idx: -1, drag: false, freeze: false, last: "", raf: 0, timers: new Set() });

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
    const bs = rail.querySelectorAll("button");
    const { idx, letters: ls } = live.current;
    if (!marker || !bs.length || idx < 0 || !bs[idx]) return;
    const firstHas = ls.findIndex((x) => x.has);
    const lh = firstHas >= 0 && bs[firstHas] ? bs[firstHas].offsetHeight : 20;
    const size = Math.max(16, Math.min(20, lh + 2));
    const b = bs[idx];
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
    const h = Math.min(full, Math.min(r.bottom, lim) - top);
    rail.style.top = `${top}px`;
    rail.style.height = `${Math.max(0, h)}px`;
    rail.style.visibility = h >= Math.min(full, 150) ? "visible" : "hidden";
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

  // Scroll so the group for `ch` (or the next letter that has one) sits at
  // the top, its header just stuck.
  const jump = useCallback((ch) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ls = live.current.letters;
    let g = wrap.querySelector(`[data-az="${ch}"]`);
    for (let k = ls.findIndex((x) => x.ch === ch) + 1; !g && k > 0 && k < ls.length; k += 1) {
      g = wrap.querySelector(`[data-az="${ls[k].ch}"]`);
    }
    if (!g) return;
    const sp = scrollParentOf(wrap);
    if (sp) sp.scrollTop += g.getBoundingClientRect().top - sp.getBoundingClientRect().top - 2;
    else window.scrollTo({ top: g.getBoundingClientRect().top + window.scrollY - 2, behavior: "auto" });
  }, []);

  // The letter under the finger, or the nearest one that has doctors.
  const at = useCallback(
    (y) => {
      const rail = railRef.current;
      const ls = live.current.letters;
      const n = ls.length;
      if (!rail || !n) return;
      const r = rail.getBoundingClientRect();
      const bs = rail.querySelectorAll("button");
      let i = n - 1;
      for (let k = 0; k < bs.length; k += 1) {
        if (bs[k].getBoundingClientRect().bottom >= y) {
          i = k;
          break;
        }
      }
      let j = -1;
      for (let d = 0; d < n && j < 0; d += 1) {
        if (ls[i + d]?.has) j = i + d;
        else if (ls[i - d]?.has) j = i - d;
      }
      if (j < 0) return;
      const ch = ls[j].ch;
      if (ch === live.current.last) return;
      const first = !live.current.last;
      live.current.last = ch;
      jump(ch);
      if (!first && navigator.vibrate) {
        try {
          navigator.vibrate(4);
        } catch {
          // Some browsers refuse vibration without a user setting; fine.
        }
      }
      const br = bs[j] ? bs[j].getBoundingClientRect() : null;
      setBubble({ ch, y: br ? br.top - r.top + br.height / 2 : 0, hold: true });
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
    }, 420);
  }, [cancel, later, position, reduced]);

  // A letter "clicked" without a pointer (a screen reader): jump straight there.
  const onLetter = useCallback(
    (e, ch, has) => {
      if (!has || (e && e.detail)) return;
      jump(ch);
      setCur(ch);
      flashLetter(ch);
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
    live,
    sync,
    placeMarker,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onLostPointerCapture: onPointerUp },
    onLetter,
  };
}

/** The bar itself: the design's `.az-rail`, letters, round marker and bubble. */
function LetterRail({ railRef, letters, current, bubble, handlers, onLetter }) {
  const curIdx = letters.findIndex((x) => x.ch === current);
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
        {letters.map((l) => (
          <button
            key={l.ch}
            type="button"
            tabIndex={-1}
            aria-disabled={!l.has}
            aria-label={l.has ? `Jump to ${l.ch}` : `${l.ch}, no doctors`}
            onClick={(e) => onLetter(e, l.ch, l.has)}
            className="dl-rail-b"
            style={{ flexGrow: l.has ? 5 : 2 }}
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
            ) : (
              <span style={{ width: 3, height: 3, borderRadius: "50%", background: "#d3d8e3" }} />
            )}
          </button>
        ))}
      </div>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          right: 38,
          top: bubble.y,
          width: 54,
          height: 54,
          marginTop: -27,
          pointerEvents: "none",
          opacity: bubble.hold ? 1 : 0,
          transform: `scale(${bubble.hold ? 1 : 0.6})`,
          transformOrigin: "right center",
          transition: "opacity .16s ease,transform .24s cubic-bezier(.22,1,.36,1)",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: "50% 50% 6px 50%",
            transform: "rotate(-45deg)",
            background: "#1e2a5a",
            boxShadow: "0 14px 28px -10px rgba(30,42,90,.6)",
            display: "grid",
            placeItems: "center",
          }}
        >
          <span
            style={{
              transform: "rotate(45deg)",
              color: "#fff",
              fontSize: 25,
              fontWeight: 800,
              lineHeight: 1,
              letterSpacing: "-.02em",
            }}
          >
            {bubble.ch}
          </span>
        </div>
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
  // The design's top area: search box, filter button, "Filter and sort" sheet.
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
  className,
}) {
  const list = useListSlot();
  const views = useDataViews();
  const inCanvas = usePlasmicCanvasContext();
  const isPhone = useMedia(PHONE);

  const ownRows = Array.isArray(data);
  const fromList = !ownRows && list != null;
  const rows = useMemo(() => {
    if (ownRows) return data;
    return Array.isArray(list?.sortedData) ? list.sortedData : [];
  }, [ownRows, data, list?.sortedData]);
  const keys = useMemo(() => rowKeys(rows), [rows]);

  // Loading: the list's own read, its filter / sort pass, or (with server
  // search on) a search round still out.
  const busy = fromList && (Boolean(list.isLoading) || Boolean(views?.serverOps?.searching));

  // Has the list ever started? Before its first read it says "not loading"
  // with no rows, which is not the same as "nothing matched". Remembered in
  // state, updated during render -- React's pattern for a value that follows
  // the props it was given.
  const [started, setStarted] = useState(false);
  if (fromList && !started && (busy || rows.length > 0)) setStarted(true);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!fromList || started) return undefined;
    const t = setTimeout(() => setGaveUp(true), FIRST_LOAD_GRACE_MS);
    return () => clearTimeout(t);
  }, [fromList, started]);
  const waiting = fromList && !started && !gaveUp;

  // --- the query's fields: the name and the code to sort by, and which the
  // speciality filter is stored under ---
  // Names are ordered by the FULL name, lead_name -- never the first name.
  // The letter headers below still file "Dr Ajay" under A: they set the
  // salutation aside when grouping the doctors loaded.
  const nameSort = useMemo(() => findExact(list?.sortFields, "lead_name"), [list?.sortFields]);
  const codeSort = useMemo(() => findExact(list?.sortFields, "name"), [list?.sortFields]);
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

  // --- the top area: search box, filter button and the Filter and sort sheet ---
  const ops = views?.serverOps ?? null;
  const topOn = Boolean(showTopBar) && fromList && typeof applyFilterValues === "function";
  const rawRows = fromList && Array.isArray(list?.rawData) ? list.rawData : EMPTY;
  const conn = useMemo(() => {
    if (!hasValue(erpUrl) || !hasValue(authToken)) return null;
    try {
      return makeConn({ url: erpUrl, token: authToken });
    } catch {
      return null;
    }
  }, [erpUrl, authToken]);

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

  // The orders on offer: the design's four, each only if the query can sort
  // by its field.
  const sorts = useMemo(
    () =>
      SORTS.map((s) => {
        const f = s.path === "lead_name" ? nameSort : codeSort;
        return f ? { ...s, cfg: { field: f.full, direction: s.direction } } : null;
      }).filter(Boolean),
    [nameSort, codeSort],
  );
  // The order the list falls back to when none is picked: A to Z on a phone
  // (see above), the query's own otherwise.
  const defaultSort = sortByName && isPhone && nameSort ? { field: nameSort.full, direction: "asc" } : null;
  const sortIdOf = (cfg) =>
    cfg?.field
      ? (sorts.find((s) => s.cfg.field === cfg.field && s.direction === String(cfg.direction ?? "asc").toLowerCase())?.id ?? "")
      : "";
  // Which order the reader PICKED. As in the design, the phone's own A to Z
  // is not a pick (no radio on, nothing counted) until the reader picks it.
  const [sortChoice, setSortChoice] = useState(null);
  const isDefaultSort = !sortConfig?.field || (defaultSort != null && sameSort(sortConfig, defaultSort));
  const choiceHolds = sortChoice != null && (sortChoice === "" ? isDefaultSort : sortIdOf(sortConfig) === sortChoice);
  const appliedSort = choiceHolds ? sortChoice : isDefaultSort ? "" : sortIdOf(sortConfig);

  // HQ is offered once the query's rows carry territory__name (see HQ_KEY).
  const [hqReady, setHqReady] = useState(false);
  if (!hqReady && rawRows.slice(0, 5).some((r) => {
    const n = normalizeRow(r);
    return n != null && Object.prototype.hasOwnProperty.call(n, HQ_KEY);
  })) {
    setHqReady(true);
  }
  const filterGroups = useMemo(
    () =>
      [
        { id: "spec", name: "Speciality", key: specKey, show: specialityLabel },
        hqReady ? { id: "hq", name: "HQ", key: HQ_KEY, show: (v) => v } : null,
        { id: "city", name: "City", key: CITY_KEY, show: titleCase },
        { id: "cat", name: "Category", key: CATEGORY_KEY, show: (v) => v },
      ].filter(Boolean),
    [specKey, hqReady],
  );
  const appliedPicks = useMemo(() => picksFrom(filterValues, filterGroups), [filterValues, filterGroups]);
  const appliedCount =
    (appliedSort ? 1 : 0) + filterGroups.reduce((n, g) => n + Object.keys(appliedPicks[g.id]).length, 0);

  // The sheet: its choices are a draft, copied from what is applied each
  // time it opens, on Sort by, as in the design.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetWanted, setSheetWanted] = useState(false);
  const [sheetTab, setSheetTab] = useState("sort");
  const [draft, setDraft] = useState({ sort: "", picks: {} });
  const openSheet = () => {
    setDraft({ sort: appliedSort, picks: appliedPicks });
    setSheetTab("sort");
    setSheetWanted(true);
    setSheetOpen(true);
  };
  const pickSort = (id) => setDraft((d) => ({ ...d, sort: id }));
  const pickOption = (groupId, option) =>
    setDraft((d) => {
      const picks = { ...(d.picks[groupId] ?? {}) };
      if (picks[option.key]) delete picks[option.key];
      else picks[option.key] = option.values;
      return { ...d, picks: { ...d.picks, [groupId]: picks } };
    });
  const clearDraft = () => setDraft({ sort: "", picks: {} });

  const { options } = useFilterOptions({
    wanted: topOn && sheetWanted,
    conn,
    queryId,
    groups: filterGroups,
    loaded: topOn && sheetWanted ? rawRows : null,
  });

  // What "Show N doctors" will hand the engine: per group, every spelling of
  // every value picked.
  const draftValues = useMemo(() => {
    const out = {};
    filterGroups.forEach((g) => {
      const picks = draft.picks[g.id] ?? {};
      const values = [];
      Object.keys(picks).forEach((k) => {
        const option = options?.[g.id]?.find((o) => o.key === k);
        (option ? option.values : picks[k]).forEach((v) => {
          if (!values.includes(v)) values.push(v);
        });
      });
      if (values.length) out[g.key] = values;
    });
    return out;
  }, [draft, filterGroups, options]);
  const draftClauses = useMemo(
    () => Object.keys(draftValues).map((k) => valueInClause(toFilterFieldname(k), draftValues[k])).filter(Boolean),
    [draftValues],
  );

  // The search the count has to include, as the engine runs it.
  const searchFor = boxTerm.trim();
  let countSearch = { mode: "none" };
  if (searchFor && serverSearchOn) {
    if (ops.searching) countSearch = { mode: "server", pending: true, term: searchFor, fields: [] };
    else if (Array.isArray(ops.matchedFields) && ops.matchCount != null) {
      countSearch = { mode: "server", pending: false, term: searchFor, fields: ops.matchedFields };
    }
    // Otherwise the search failed, and the engine shows the list unsearched.
  } else if (searchFor) {
    countSearch = { mode: "client", term: searchFor };
  }
  const countHere = topOn && sheetOpen && (!conn || countSearch.mode === "client");
  const loadedCount = useMemo(
    () => (countHere ? countLoaded(rawRows, draftValues, countSearch.term) : null),
    // countSearch.term is the only part of the search this needs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [countHere, rawRows, draftValues, countSearch.term],
  );
  const showCount = useShowCount({
    enabled: topOn && sheetOpen,
    conn,
    queryId,
    clauses: draftClauses,
    search: countSearch,
    fallback: loadedCount,
  });

  const applySheet = () => {
    if (filterSignature(draftValues) !== filterSignature(filterValues)) applyFilterValues(draftValues);
    const cfg = draft.sort ? (sorts.find((s) => s.id === draft.sort)?.cfg ?? null) : defaultSort;
    if (!sameSort(cfg, sortConfig)) setSortConfig?.(cfg);
    setSortChoice(draft.sort);
    setSheetOpen(false);
  };

  const sheetTabs = [
    { id: "sort", name: "Sort by", n: draft.sort ? 1 : 0 },
    ...filterGroups.map((g) => ({ id: g.id, name: g.name, n: Object.keys(draft.picks[g.id] ?? {}).length })),
  ];

  // --- letter groups and the A–Z bar ---
  const sortLeaf = leafOf(sortConfig?.field);
  const nameOrder = fromList && sortLeaf === "lead_name";
  const descending = String(sortConfig?.direction ?? "asc").toLowerCase() === "desc";
  const azOn = showLetterBar && isPhone && nameOrder && rows.length >= AZ_MIN_ROWS;

  // Which letters are COMPLETE, so their header can say "N doctors": every
  // doctor is loaded, or ERP's order guarantees no later page can add one.
  //
  // ERP orders by the full name, so "Dr Ajay", "Dr. Ajay" and a bare "Ajay"
  // arrive far apart -- "Dr Z..." comes before "Dr. A...". A later letter
  // having loaded is therefore not enough. What is safe: the furthest
  // first letter ERP has reached in the full names. Past "p" every salutation
  // ("Dr", "Mr", "Mrs", "Ms", "Prof") is behind it, so a letter up to P is
  // complete; a later letter is complete once ERP is past it.
  const paging = views?.paging;
  const serverTotal = ops?.available ? (ops.term ? ops.matchCount : ops.totalCount) : null;
  const allLoaded =
    !fromList ||
    (paging?.enabled === true && Number.isFinite(paging.fetchSize) && rawRows.length < paging.fetchSize) ||
    (!panelFiltersOn && !tableFiltersOn && Number.isFinite(serverTotal) && rawRows.length >= serverTotal);
  const serverByName = ops?.sortField === "LEAD_NAME" && ops?.sortDirection === "ASC";
  const reach = useMemo(() => {
    if (!azOn || !serverByName) return "";
    let top = "";
    rawRows.forEach((r) => {
      const c = pick(normalizeRow(r), "lead_name", []).charAt(0).toLowerCase();
      if (c >= "a" && c <= "z" && c > top) top = c;
    });
    return top;
  }, [azOn, serverByName, rawRows]);
  const letterDone = (letter) => {
    if (allLoaded) return true;
    if (!reach || descending) return false;
    const l = letter.toLowerCase();
    return letter === "#" || l <= "p" ? reach > "p" : reach > l;
  };

  const groups = useMemo(() => {
    const entries = rows.map((row, i) => ({ row, key: keys[i] }));
    if (!azOn) return [{ letter: "", entries }];
    // The design's own order: by name with the salutation set aside, so the
    // letters run A to Z even where ERP's order puts "Dr ..." names together.
    const named = entries.map((e) => {
      const name = azName(pick(normalizeRow(e.row), nameField || "lead_name", ["lead_name"]));
      return { ...e, name, letter: azLetter(name) };
    });
    const sign = descending ? -1 : 1;
    named.sort((a, b) => sign * AZ_COLLATOR.compare(a.name, b.name));
    const out = [];
    named.forEach((e) => {
      const last = out[out.length - 1];
      if (last && last.letter === e.letter) last.entries.push(e);
      else out.push({ letter: e.letter, entries: [e] });
    });
    return out;
  }, [rows, keys, azOn, descending, nameField]);

  const letters = useMemo(() => {
    if (!azOn) return [];
    const has = new Set(groups.map((g) => g.letter));
    const order = descending ? [...ALPHABET].reverse() : [...ALPHABET];
    if (has.has("#")) {
      if (groups[0]?.letter === "#") order.unshift("#");
      else order.push("#");
    }
    return order.map((ch) => ({ ch, has: has.has(ch) }));
  }, [azOn, groups, descending]);

  const bar = useLetterBar(azOn);
  const current = groups.some((g) => g.letter === bar.cur) ? bar.cur : (groups[0]?.letter ?? "");

  // Hand the bar's handlers the letters and the current one, then place it.
  useLayoutEffect(() => {
    bar.live.current.letters = letters;
    bar.live.current.idx = letters.findIndex((x) => x.ch === current);
    if (azOn) {
      bar.placeMarker();
      bar.sync();
    }
  });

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

  const showSkeleton = rows.length === 0 && (busy || waiting);
  const showEmpty = rows.length === 0 && !showSkeleton;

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
    />
  );

  return (
    <section
      aria-label="Doctors"
      aria-busy={busy || waiting || undefined}
      style={DOCTOR_FONT}
      className={`dl-list ${className ?? ""}`}
    >
      <ListStyles />
      {topOn ? <TopStyles /> : null}

      {topOn ? (
        // The design puts the chips in the white top area, under the search.
        <TopBar term={boxTerm} onTerm={setBoxTerm} applied={appliedCount} sheetOpen={sheetOpen} onOpenSheet={openSheet}>
          {chips}
        </TopBar>
      ) : (
        chips
      )}

      {showSkeleton ? (
        <div role="status">
          <span className="sr-only">Loading doctors…</span>
          <div {...gridProps}>
            {Array.from({ length: skeletons }, (_, i) => <CardSkeleton key={i} index={i} />)}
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
      ) : azOn ? (
        <>
          <div ref={bar.wrapRef} className="dl-groups" style={{ paddingRight: 26 }}>
            {groups.map((g) => {
              const flashing = bar.flash.ch === g.letter;
              return (
                <div key={g.letter} data-az={g.letter} style={{ minWidth: 0 }}>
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
                    {/* The design's count, only once the letter cannot grow. */}
                    {letterDone(g.letter) ? (
                      <span aria-hidden="true" className="dl-azn">
                        {formatCount(g.entries.length)} {g.entries.length === 1 ? "doctor" : "doctors"}
                      </span>
                    ) : null}
                  </div>
                  <div {...gridProps}>{g.entries.map(card)}</div>
                </div>
              );
            })}
          </div>
          {typeof document !== "undefined"
            ? createPortal(
                <LetterRail
                  railRef={bar.railRef}
                  letters={letters}
                  current={current}
                  bubble={bar.bubble}
                  handlers={bar.handlers}
                  onLetter={bar.onLetter}
                />,
                document.body,
              )
            : null}
        </>
      ) : (
        <div {...gridProps}>{groups[0].entries.map(card)}</div>
      )}

      {topOn ? (
        <FilterSheet
          open={sheetOpen}
          wide={!isPhone}
          onClose={() => setSheetOpen(false)}
          tabs={sheetTabs}
          tab={sheetTab}
          onTab={setSheetTab}
          sorts={sorts}
          draft={draft}
          onPickSort={pickSort}
          onPickOption={pickOption}
          options={options}
          onClear={clearDraft}
          onApply={applySheet}
          applyLabel={applyLabelFor(showCount)}
        />
      ) : null}
    </section>
  );
}
