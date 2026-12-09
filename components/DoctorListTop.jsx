import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Drawer } from "@/design-system";
import { queryRegistry } from "@/app/graphql-playground/services/queryRegistry";
import {
  FILTER_INPUT_TYPE,
  buildCountQuery,
  buildProbeQuery,
  idInClause,
  likeClause,
  noMatchClause,
  readProbeResult,
  readQueryShape,
} from "@/app/datatable/utils/serverQueryOps";

import { DOCTOR_FONT, readField } from "./doctorRow";
import { cached, gql } from "./features/support-report/data/erpClient";

/**
 * DoctorListTop -- the design's top area for the Doctor List on a phone
 * (main.dc.html, `.app-search` and the "Filter and sort" sheet `.fs-drawer`):
 *
 *   - the "Search Doctor..." box,
 *   - the square filter button beside it, with a badge counting what is
 *     applied,
 *   - the "Filter and sort" sheet: Sort by, Speciality, HQ, City and
 *     Category down the left, their options on the right, and a footer with
 *     Clear and "Show N doctors".
 *
 * None of it keeps its own list. The search box, the filters and the order
 * all go to the list engine that DoctorList sits in, through the same calls
 * the engine's own Filter / Sort panel makes, so the engine still does the
 * reading, the paging and the caching. DoctorList owns the state and passes
 * it in; this file draws it, and reads from ERP only what the sheet itself
 * needs: each option's number, and the live "Show N doctors".
 *
 * Every read here uses the reader's own ERP login, so ERP's permissions
 * decide what is counted. Nothing is written anywhere.
 */

/* ------------------------------------------------------------------ CSS */

/*
 * In @layer components, like the list's own sheet, so a class set from
 * Studio (a Tailwind utility) still wins. The first line repeats Tailwind's
 * layer order for the same reason DoctorList's does.
 *
 * The top area pulls itself out to the list's edges (the negative margins
 * undo .dl-list's padding), so its white reaches the sides of the screen as
 * the design's does.
 */
const TOP_CSS = `
@layer theme, base, components, utilities;
@layer components{
.dlt{box-sizing:border-box;margin:-12px -16px 12px;padding:16px 16px 14px;background:#fff;border-bottom:1px solid #eef0f3}
.dlt-row{display:flex;align-items:center;gap:8px}
.dlt-box{flex:1;min-width:0;display:flex;align-items:center;gap:10px;box-sizing:border-box;height:40px;padding:0 14px;border-radius:10px;background:#f3f4f6;cursor:text}
.dlt-box>svg{flex:none;display:block;width:18px;height:18px}
.dlt-in{flex:1;min-width:0;height:100%;margin:0;padding:1px 2px;border:0;border-radius:0;background:transparent;box-shadow:none;outline:none;font:inherit;font-size:14px;color:#1d293d}
.dlt-in::placeholder{color:#99a1af;opacity:1}
.dlt-f{position:relative;flex:none;display:grid;place-items:center;box-sizing:border-box;width:40px;height:40px;padding:0;border:1px solid #e5e7eb;border-radius:10px;background:#fff;color:#1e2a5a;font:inherit;cursor:pointer;box-shadow:0 1px 2px rgba(16,24,40,.06);transition:background .18s,border-color .18s,transform .12s}
.dlt-f>svg{display:block}
.dlt-f:active{transform:scale(.97)}
.dlt-f:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dlt-n{position:absolute;top:-5px;right:-5px;display:inline-grid;place-items:center;box-sizing:border-box;min-width:17px;height:17px;padding:0 4px;border-radius:999px;border:2px solid #fff;background:#432dd7;color:#fff;font-size:10px;font-weight:700;line-height:1}
.dlt>.dl-chips{margin:12px 0 0}
@media (hover:hover) and (min-width:768px){.dlt-f:hover{border-color:#c7d2fe;background:#f8f9ff}}
@media (max-width:767px){
.dlt{margin:-7px -7px 7px;padding:10px 12px 8px;border-bottom:0}
.dlt-box{height:44px;margin:-3px 0;padding:0 12px;gap:8px;border-top:3px solid transparent;border-bottom:3px solid transparent;border-radius:10px / 13px;background-clip:padding-box}
.dlt-box>svg{width:16px;height:16px}
.dlt-in{font-size:16px}
.dlt-f{width:38px;height:38px}
.dlt-f::after{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
.dlt>.dl-chips{margin:16px 0 0}
}

.dfs-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 12px 10px 20px;border-bottom:1px solid #f1f2f6}
.dfs-title{margin:0;font-size:18px;font-weight:700;line-height:normal;color:#1e2a5a}
.dfs-x{flex:none;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:10px;background:transparent;color:#6a7282;cursor:pointer;transition:background .15s}
.dfs-x>svg{display:block}
.dfs-body{flex:1;min-height:0;display:grid;grid-template-columns:136px minmax(0,1fr)}
.dfs-tabs{display:flex;flex-direction:column;gap:2px;min-height:0;padding:8px;overflow:auto;overscroll-behavior:contain;touch-action:auto;background:#f9fafb;border-right:1px solid #f1f2f6}
.dfs-tab{flex:none;display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:44px;padding:0 10px;border:0;border-radius:8px;background:transparent;box-shadow:none;color:#364153;font:inherit;font-size:14px;font-weight:500;text-align:left;cursor:pointer;transition:background .15s,color .15s}
.dfs-tab[aria-selected="true"]{background:#fff;box-shadow:0 1px 2px rgba(16,24,40,.08);color:#432dd7;font-weight:600}
.dfs-badge{flex:none;display:inline-grid;place-items:center;box-sizing:border-box;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#432dd7;color:#fff;font-size:11px;font-weight:700;line-height:1}
.dfs-panel{min-height:0;padding:8px 10px;overflow:auto;overscroll-behavior:contain;touch-action:auto}
.dfs-row{width:100%;display:flex;align-items:center;gap:12px;box-sizing:border-box;min-height:48px;padding:0 10px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:15px;color:#1e2a5a;text-align:left;cursor:pointer}
.dfs-mark{flex:none;display:grid;place-items:center;box-sizing:border-box;width:20px;height:20px;border-radius:6px;border:2px solid #c5cadb;background:#fff;transition:background .15s,border-color .15s}
.dfs-mark[data-radio="true"]{border-radius:50%}
.dfs-mark[data-on="true"]{border-color:#432dd7;background:#432dd7}
.dfs-mark>svg{display:block;opacity:0}
.dfs-mark[data-on="true"]>svg{opacity:1}
.dfs-label{flex:1;min-width:0;line-height:normal;overflow-wrap:anywhere}
.dfs-count{flex:none;font-size:13px;color:#99a1af;font-variant-numeric:tabular-nums}
.dfs-sk{display:flex;align-items:center;gap:12px;min-height:48px;padding:0 10px}
.dfs-foot{flex:none;display:grid;grid-template-columns:1fr 1.4fr;gap:10px;padding:12px 16px max(14px,env(safe-area-inset-bottom));border-top:1px solid #f1f2f6}
.dfs-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;min-width:0;height:48px;padding:0 14px;border-radius:10px;font:inherit;font-size:15px;font-weight:600;white-space:nowrap;cursor:pointer;transition:background .15s,transform .1s}
.dfs-btn:active{transform:scale(.97)}
.dfs-clear{border:1px solid #e5e7eb;background:#fff;color:#1e2a5a}
.dfs-apply{border:0;background:#432dd7;color:#fff;box-shadow:0 8px 18px -10px rgba(67,45,215,.8)}
.dfs-x:hover,.dfs-clear:hover{background:#f3f4f6}
.dfs-apply:hover{background:#3727b5}
@media (hover:hover){.dfs-row:hover{background:#fafafd}}
.dfs-x:focus-visible,.dfs-tab:focus-visible,.dfs-row:focus-visible,.dfs-btn:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.dlt-f,.dfs-btn,.dfs-tab,.dfs-mark{transition:none}.dlt-f:active,.dfs-btn:active{transform:none}}
}
`;

export function TopStyles() {
  return <style href="elbrit-doctor-list-top" precedence="default">{TOP_CSS}</style>;
}

/* ------------------------------------------------------- sort and filter */

/**
 * The design's four orders, each an ERP field the Doctors query can sort by.
 * Names sort on the FULL name (lead_name), never the first name. DR code is
 * the Lead id (`name`); ERP sorts it as text, which is number order while
 * every code has the same number of digits ("DR-55307").
 */
export const SORTS = [
  { id: "az", label: "Name A to Z", path: "lead_name", direction: "asc" },
  { id: "za", label: "Name Z to A", path: "lead_name", direction: "desc" },
  { id: "code", label: "DR code, low to high", path: "name", direction: "asc" },
  { id: "codeDesc", label: "DR code, high to low", path: "name", direction: "desc" },
];

/**
 * How ERP compares two values of a field: a filter on "Chennai" also finds
 * "CHENNAI" and "Chennai " (MySQL ignores case and trailing spaces). The list
 * engine then re-checks every loaded row EXACTLY, so one option has to carry
 * every spelling it stands for, or rows ERP sent would be dropped on screen.
 */
export function normValue(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * One group's options from a set of doctors: each distinct value (spellings
 * that ERP treats as one merged into one), how many doctors have it, and every
 * spelling it stands for. Labelled with its most common spelling, put through
 * the group's own label rule. Alphabetical, as the design lists them.
 */
const OPTION_COLLATOR = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function optionsFor(nodes, group) {
  const byKey = new Map();
  nodes.forEach((node) => {
    const raw = readField(node, group.key);
    if (raw == null || typeof raw === "object") return;
    const text = String(raw);
    const key = normValue(text);
    if (!key) return;
    let o = byKey.get(key);
    if (!o) {
      o = { key, count: 0, spellings: new Map() };
      byKey.set(key, o);
    }
    o.count += 1;
    o.spellings.set(text, (o.spellings.get(text) ?? 0) + 1);
  });
  return [...byKey.values()]
    .map((o) => {
      const common = [...o.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return { key: o.key, count: o.count, values: [...o.spellings.keys()], label: group.show(common.trim()) };
    })
    .sort((a, b) => OPTION_COLLATOR.compare(a.label, b.label));
}

/* ------------------------------------------------------------- ERP reads */

// The Doctors query's own base filter, used if its definition can't be read.
export const DEFAULT_BASE_FILTER = [{ fieldname: "status", value: "ACTIVE", operator: "EQ" }];
const BASES = new Map();

/**
 * Which doctors the list means: the root field and the base filter written
 * into the Doctors query itself (status = ACTIVE today). Read once per query.
 */
export function readListBase(queryId) {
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

// Every doctor the reader may see, a few short fields each, in batches.
const SCAN_BATCH = 2000;
const SCAN_MAX_BATCHES = 40;

function scanQuery(root) {
  return `query DoctorFilterOptions($first: Int, $filter: [${FILTER_INPUT_TYPE}]) {
  ${root}(first: $first, filter: $filter, sortBy: {field: NAME, direction: ASC}) {
    edges { node { name city custom_specialty__name custom_category__name territory { name } } }
  }
}`;
}

/**
 * Every doctor the reader may see -- id, city, speciality, category and HQ
 * only -- so each option can show how many doctors it has, over the whole
 * list as the design counts them, not just the page loaded. Read when the
 * sheet is first opened, then kept for five minutes. Paged by id (`name >
 * last`), because this ERP refuses a cursor together with a filter.
 */
export function readAllDoctors(conn, queryId) {
  return readListBase(queryId).then(({ root, base }) =>
    cached(conn, `doctor-filter-scan|${root}|${JSON.stringify(base)}`, async () => {
      const out = [];
      let last = null;
      for (let i = 0; i < SCAN_MAX_BATCHES; i += 1) {
        const filter = last == null ? base : [...base, { fieldname: "name", operator: "GT", value: last }];
        const data = await gql(conn, scanQuery(root), { first: SCAN_BATCH, filter });
        const nodes = (data?.[root]?.edges ?? []).map((e) => e?.node).filter(Boolean);
        out.push(...nodes);
        const next = nodes.length ? nodes[nodes.length - 1].name : null;
        // A short batch is the last one; an id that does not move on means
        // the server ignored the key, and asking again would loop.
        if (nodes.length < SCAN_BATCH || !next || next === last) break;
        last = next;
      }
      return out;
    }),
  );
}

// The engine's own cap on a search that matched in several fields.
const MATCH_LIMIT = 500;

/**
 * The clause the list engine itself sends for a search, rebuilt from what it
 * reports: one field matched -> that field's LIKE; several -> the ids they
 * matched (ERP cannot OR fields), capped as the engine caps them; none -> a
 * clause that matches nothing.
 */
function searchClause(conn, root, base, term, fields) {
  if (!fields.length) return Promise.resolve(noMatchClause());
  if (fields.length === 1) return Promise.resolve(likeClause(fields[0], term));
  return cached(conn, `doctor-search-ids|${root}|${term}|${fields.join(",")}|${JSON.stringify(base)}`, async () => {
    const found = await Promise.all(
      fields.map((field) =>
        gql(conn, buildProbeQuery(root), { filter: [...base, likeClause(field, term)], first: MATCH_LIMIT })
          .then((data) => readProbeResult({ data }, root))
          .catch(() => ({ ids: [] })),
      ),
    );
    const seen = new Set();
    const ids = [];
    found.forEach((r) => {
      r.ids.forEach((id) => {
        if (ids.length >= MATCH_LIMIT || seen.has(id)) return;
        seen.add(id);
        ids.push(id);
      });
    });
    return ids.length ? idInClause(ids) : likeClause(fields[0], term);
  });
}

/**
 * How many doctors the list would hold with these filters (and the search in
 * the box): ERP's own totalCount for exactly what the engine will send.
 */
async function countDoctors(conn, queryId, clauses, search) {
  const { root, base } = await readListBase(queryId);
  const extra = search.mode === "server" ? [await searchClause(conn, root, base, search.term, search.fields)] : [];
  const filter = [...base, ...extra, ...clauses];
  return cached(conn, `doctor-count|${root}|${JSON.stringify(filter)}`, async () => {
    const data = await gql(conn, buildCountQuery(root), { filter });
    return Number(data?.[root]?.totalCount) || 0;
  });
}

/**
 * The options of every group, with their numbers. Over every doctor the
 * reader may see once the sheet has asked for them (`wanted`); without an
 * ERP login to read with, or if that read fails, over the doctors loaded.
 */
export function useFilterOptions({ wanted, conn, queryId, groups, loaded }) {
  const key = wanted && conn ? `${conn.endpointUrl}|${conn.authToken}|${queryId ?? ""}` : "";
  const [scan, setScan] = useState({ key: "", nodes: null, failed: false });

  useEffect(() => {
    if (!key) return undefined;
    let dead = false;
    readAllDoctors(conn, queryId)
      .then((nodes) => {
        if (!dead) setScan({ key, nodes, failed: false });
      })
      .catch(() => {
        if (!dead) setScan({ key, nodes: null, failed: true });
      });
    return () => {
      dead = true;
    };
  }, [key, conn, queryId]);

  let source = loaded;
  if (key) source = scan.key !== key ? null : scan.failed ? loaded : scan.nodes;

  const options = useMemo(() => {
    if (!source) return null;
    const out = {};
    groups.forEach((g) => {
      out[g.id] = optionsFor(source, g);
    });
    return out;
  }, [source, groups]);

  return { ready: options != null, options };
}

/**
 * The number on "Show N doctors", kept live while the sheet is open: ERP's
 * count for the sheet's choices together with the search in the box. The
 * last number stays up while the next one is read, so the button does not
 * flicker; until the first arrives it reads "Show doctors". `fallback` is
 * used where ERP cannot be asked (no login to read with, or a search that
 * runs on the loaded doctors only).
 */
export function useShowCount({ enabled, conn, queryId, clauses, search, fallback }) {
  const viaErp = Boolean(enabled && conn && search.mode !== "client");
  const sig = viaErp ? JSON.stringify([queryId ?? "", clauses, search]) : "";
  const [state, setState] = useState({ sig: "", n: null });

  useEffect(() => {
    if (!sig || search.pending) return undefined;
    let dead = false;
    const t = setTimeout(() => {
      countDoctors(conn, queryId, clauses, search)
        .then((n) => {
          if (!dead) setState({ sig, n });
        })
        .catch(() => {
          if (!dead) setState({ sig, n: null });
        });
    }, 160);
    return () => {
      dead = true;
      clearTimeout(t);
    };
    // `sig` stands for clauses + search + query, which are fresh arrays each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, search.pending]);

  if (!enabled) return null;
  if (!viaErp) return fallback;
  return state.n;
}

/* ------------------------------------------------------------- top area */

const FILTER_ICON = "M4 6h16M7 12h10M10 18h4";

/**
 * The design's search row: the search box and, beside it, the square filter
 * button with the number of sorts and filters applied. `children` (the
 * speciality chips) follow underneath, as in the design.
 */
export function TopBar({ term, onTerm, applied, sheetOpen, onOpenSheet, children }) {
  return (
    <section aria-label="Search and filters" className="dlt">
      <div className="dlt-row">
        <label className="dlt-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="#6a7282" strokeWidth="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            className="dlt-in"
            type="search"
            aria-label="Search doctors"
            placeholder="Search Doctor..."
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            value={term}
            onChange={(e) => onTerm(e.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={onOpenSheet}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          aria-label={applied > 0 ? `Filter and sort, ${applied} applied` : "Filter and sort"}
          title="Filter / Sort"
          className="dlt-f"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d={FILTER_ICON} />
          </svg>
          {applied > 0 ? (
            <span aria-hidden="true" className="dlt-n">
              {applied}
            </span>
          ) : null}
        </button>
      </div>
      {children}
    </section>
  );
}

/* ---------------------------------------------------------------- sheet */

const CHECK = "m5 12.5 4.5 4.5L19 7.5";
const OPTION_SKELETON_WIDTHS = ["58%", "44%", "66%", "50%", "38%", "60%"];
const formatCount = (n) => Number(n).toLocaleString("en-IN");

export function applyLabelFor(n) {
  if (n == null) return "Show doctors";
  return `Show ${formatCount(n)} ${n === 1 ? "doctor" : "doctors"}`;
}

function OptionRow({ radio, on, label, count, onPick }) {
  return (
    <button type="button" role={radio ? "radio" : "checkbox"} aria-checked={on} onClick={onPick} className="dfs-row">
      <span aria-hidden="true" className="dfs-mark" data-radio={radio} data-on={on}>
        <svg width="11" height="11" viewBox="0 0 24 24">
          <path d={CHECK} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="dfs-label">{label}</span>
      <span className="dfs-count">{count}</span>
    </button>
  );
}

/**
 * The design's "Filter and sort" sheet. A bottom sheet on a phone (swipe it
 * down, tap outside, Escape or Back to close without applying), the design's
 * right-hand drawer from 768px up. Choices are a DRAFT until "Show N
 * doctors": Clear empties the draft, as the design's does, and only the
 * Show button applies it.
 */
export function FilterSheet({
  open,
  wide,
  onClose,
  tabs,
  tab,
  onTab,
  sorts,
  draft,
  onPickSort,
  onPickOption,
  options,
  onClear,
  onApply,
  applyLabel,
}) {
  const closeRef = useRef(null);
  const titleId = useId();
  const panelId = useId();
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  const list = current && current.id !== "sort" ? options?.[current.id] : null;

  return (
    <Drawer.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }} side={wide ? "right" : "bottom"} backName="doctor-filter">
      <Drawer.Portal>
        <Drawer.Backdrop className="bg-[rgba(17,24,39,.45)]" />
        <Drawer.Viewport>
          <Drawer.Popup
            aria-labelledby={titleId}
            initialFocus={closeRef}
            style={{ ...DOCTOR_FONT, color: "#1d293d" }}
            className="box-border flex h-[min(620px,86vh)] max-h-[86vh] w-full max-w-none flex-col rounded-t-[20px] bg-white shadow-[0_-20px_50px_-20px_rgba(30,42,90,.45)] outline-none md:h-full md:max-h-none md:w-[min(440px,100vw)] md:overflow-hidden md:rounded-[20px_0_0_20px] md:shadow-[-24px_0_60px_-24px_rgba(30,42,90,.45)]"
          >
            <div aria-hidden="true" className="flex flex-none justify-center pt-2 md:hidden">
              <Drawer.Handle className="m-0 h-1 w-10 rounded bg-[#d1d5db]" />
            </div>

            <div className="dfs-head">
              <Drawer.Title render={<h2 id={titleId} className="dfs-title" />}>Filter and sort</Drawer.Title>
              <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="dfs-x">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="dfs-body">
              <Drawer.Content role="tablist" aria-orientation="vertical" aria-label="Filter by" className="dfs-tabs">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={t.id === current?.id}
                    aria-controls={panelId}
                    onClick={() => onTab(t.id)}
                    className="dfs-tab"
                  >
                    {t.name}
                    {t.n > 0 ? <span className="dfs-badge">{t.n}</span> : null}
                  </button>
                ))}
              </Drawer.Content>

              <Drawer.Content role="tabpanel" id={panelId} aria-label={current?.name} className="dfs-panel">
                {current?.id === "sort"
                  ? sorts.map((s) => (
                      <OptionRow
                        key={s.id}
                        radio
                        on={draft.sort === s.id}
                        label={s.label}
                        count=""
                        onPick={() => onPickSort(draft.sort === s.id ? "" : s.id)}
                      />
                    ))
                  : list
                    ? list.map((o) => (
                        <OptionRow
                          key={o.key}
                          radio={false}
                          on={Boolean(draft.picks[current.id]?.[o.key])}
                          label={o.label}
                          count={formatCount(o.count)}
                          onPick={() => onPickOption(current.id, o)}
                        />
                      ))
                    : (
                      <div role="status">
                        <span className="sr-only">Loading options…</span>
                        {OPTION_SKELETON_WIDTHS.map((w, i) => (
                          <div key={i} aria-hidden="true" className="dfs-sk">
                            <span className="dr-sk h-5 w-5 flex-none rounded-md" />
                            <span className="dr-sk h-3 rounded" style={{ width: w }} />
                          </div>
                        ))}
                      </div>
                    )}
              </Drawer.Content>
            </div>

            <div className="dfs-foot">
              <button type="button" onClick={onClear} className="dfs-btn dfs-clear">
                Clear
              </button>
              <button type="button" onClick={onApply} className="dfs-btn dfs-apply">
                {applyLabel}
              </button>
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
