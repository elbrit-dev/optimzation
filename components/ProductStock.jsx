import React, { useEffect, useMemo, useState } from "react";
import { ERP_GRAPHQL_URL, erpGql, getToken } from "../lib/erp/client";
import { areaName, therapyOf } from "./productTherapy";

/**
 * ProductStock — stock by warehouse, shared by the product popup
 * (ProductPeek) and the product page (ProductDetail/ProductPage).
 *
 * One row per warehouse, biggest first: a city code (CHE, CBE, BLR…), the
 * name, a bar against the biggest, the quantity. A row opens to its batches
 * with the months left to expiry (amber at 3 or fewer, red once expired).
 *
 * The warehouse rules are the Items query's own transformer's (Firestore
 * gql/Items): transit, expiry, return and expired stores are left out, as are
 * Kerala, Elixia and Leo Logistics; CFA names become their city.
 *
 * Also here, for the same three screens: the strip size ("1×15", the Item's
 * fsl_box — units in one strip; fsl_packing is strips in a box) and the batch
 * price table (Item.custom_price_table: batch, PTS, PTR, MRP, month). The
 * list's own query (Firestore gql/Items) carries neither, so useProductExtras
 * reads them for every product once per visit (about 70 KB) and shares it.
 */

export const LOW_STOCK = 100;
const NEAR_EXPIRY_MONTHS = 3;
const SKIP_WH = /transit|expiry|return|expired|Kerala|Elixia|LL/i;
const RENAME = {
  "cfa chennai - elpl": "Chennai",
  "cfa coimbatore - elpl": "Coimbatore",
  "cfa karnataka - elpl": "Bengaluru",
  "cfa telengana - elpl": "Hyderabad",
  "mother warehouse - elpl": "Erode",
  "stores - sw": "Delhi",
};
const CODES = { chennai: "CHE", coimbatore: "CBE", bengaluru: "BLR", bangalore: "BLR", hyderabad: "HYD", erode: "ERO", delhi: "DEL" };

export const num = (v) => {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? null : n;
};
export const money = (v) => {
  const n = num(v);
  return n == null ? "—" : `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
export const int = (v) => Math.round(num(v) ?? 0).toLocaleString("en-IN");
export const stockOf = (qty) => (qty <= 0 ? "out" : qty <= LOW_STOCK ? "low" : "ok");
export const STOCK_LABEL = { ok: "In stock", low: "Low stock", out: "Out of stock" };

/** ERP writes lists as "• a\n• b"; one line, joined with "+". */
export function cleanComp(v) {
  return String(v ?? "")
    .split(/[\r\n•·]+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" + ");
}

export function placeCode(name) {
  const s = String(name || "").trim();
  const hit = CODES[s.toLowerCase()];
  if (hit) return hit;
  const words = s.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2 && words[0].toLowerCase() === "north") return `N-${words[1].slice(0, 2).toUpperCase()}`;
  return (words[0] || "?").slice(0, 3).toUpperCase();
}

function warehouseName(raw) {
  const s = String(raw || "").trim();
  return RENAME[s.toLowerCase()] || s.replace(/\bStores\b/i, "North") || "Unknown";
}

/* ---------- whose stock: the reader's divisions only ---------- */

/* STOCK IS SHOWN FOR THE READER'S OWN DIVISIONS. ERP links every sales
   division to the one CFA it is supplied from (Department.custom_warehouse:
   Elbrit Chennai -> CFA Chennai, Elbrit Delhi -> Stores - SW …), and ERP's own
   permissions decide which departments a person can read: a BE or RBM reads
   their division, an SM/ZSM the 2–4 they carry — plus their division's
   template (Elbrit - ELPL, filed under Templates - ELPL). So "the departments
   I can read" -> their warehouses is the reader's stock, with no grade rules
   kept here.
   Anyone who can read a department that is neither (IT, HR, MIS…) is head
   office and sees every warehouse, Erode's Mother Warehouse included — no
   division is supplied from it directly.
   custom_is_template is not in ERP's GraphQL schema yet, so templates are
   told by their parent. Read per login token: impersonation swaps the token
   without a reload. */
const SCOPE_QUERY = `query StockScope {
  Departments(first: 500) { edges { node { name custom_warehouse__name parent_department__name } } }
}`;
const TEMPLATES = "Templates - ELPL";
const scopeLoads = new Map();
function loadScope(token) {
  if (!scopeLoads.has(token)) {
    const run = (attempt) =>
      erpGql(SCOPE_QUERY).catch((err) => {
        if (attempt >= 3) throw err;
        return new Promise((r) => setTimeout(r, 800 * attempt)).then(() => run(attempt + 1));
      });
    const p = run(1)
      .then((d) => {
        const rows = (d?.Departments?.edges ?? []).map((e) => e?.node).filter(Boolean);
        const all = rows.some((n) => !n.custom_warehouse__name && n.name !== TEMPLATES && n.parent_department__name !== TEMPLATES);
        const allowed = new Set(rows.filter((n) => n.custom_warehouse__name).map((n) => warehouseName(n.custom_warehouse__name)));
        return { ready: true, all, allowed, error: false };
      })
      .catch(() => {
        scopeLoads.delete(token); // asked again on the next screen
        return { ready: true, all: false, allowed: new Set(), error: true };
      });
    scopeLoads.set(token, p);
  }
  return scopeLoads.get(token);
}
const SCOPE_WAIT = { ready: false, all: false, allowed: new Set(), error: false };

/** Which warehouses this reader's stock comes from: { ready, all, allowed, error }. */
export function useStockScope() {
  const token = getToken() || "";
  const [scope, setScope] = useState(SCOPE_WAIT);
  useEffect(() => {
    let live = true;
    setScope(SCOPE_WAIT);
    loadScope(token).then((v) => { if (live) setScope(v); });
    return () => { live = false; };
  }, [token]);
  return scope;
}

/** Batch stock rows ({ warehouse, qty, batch_no, expiry_date }) -> warehouses with batches,
 *  only the reader's own when a scope (useStockScope) is given. */
export function warehousesFrom(levels, scope) {
  const by = {};
  const limit = scope && !scope.all ? scope.allowed : null;
  for (const b of Array.isArray(levels) ? levels : []) {
    if (!b || SKIP_WH.test(b.warehouse || "")) continue;
    const wh = warehouseName(b.warehouse);
    if (limit && !limit.has(wh)) continue;
    const qty = Number(b.qty) || 0;
    by[wh] ||= { warehouse: wh, qty: 0, batches: [] };
    by[wh].qty += qty;
    by[wh].batches.push({ batch_no: b.batch_no ?? null, qty, expiry_date: b.expiry_date ?? null });
  }
  return Object.values(by);
}

/* ---------- strip size + batch prices ---------- */

const EXTRAS_QUERY = `query ProductExtras {
  Items(first: 500, filter: [{fieldname: "item_group", operator: EQ, value: "Products"}, {fieldname: "disabled", operator: EQ, value: "0"}]) {
    edges { node { item_name image fsl_box fsl_packing custom_therapeutic_class kly_target_doc whg_composition custom_price_table { batch__name pts ptr mrp month } } }
  }
}`;
/* Item.image: the logo set on the item in ERP, a public "/files/…" path on
   the ERP host (the same host as GraphQL). */
const ERP_ORIGIN = new URL(ERP_GRAPHQL_URL).origin;
function fileUrl(path) {
  const p = String(path ?? "").trim();
  if (!p) return null;
  try { return new URL(p, ERP_ORIGIN).href; } catch { return null; }
}
const keyOf = (name) => String(name ?? "").trim().toUpperCase();
/* Therapy area: Item.custom_therapy_area, the product team's own list (a
   Select, filled for every product on 15 Dec 2026), read over REST: ERP's
   GraphQL does not have the field and refuses a query that names it. Until
   16 Dec the app then worked the area out from the composition instead, and 31
   of 213 products (Folbrit, Pregabrit, Bisobrit…) showed another area than
   ERP. productTherapy.js still answers for a product whose field is empty. */
async function loadAreas(attempt = 1) {
  const params = new URLSearchParams({
    fields: JSON.stringify(["item_name", "custom_therapy_area"]),
    filters: JSON.stringify([["item_group", "=", "Products"], ["disabled", "=", 0]]),
    limit_page_length: "0",
  });
  try {
    const res = await fetch(`${ERP_ORIGIN}/api/resource/Item?${params}`, { headers: { Accept: "application/json", Authorization: getToken() ?? "" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { data } = await res.json();
    return new Map((data ?? []).map((r) => [keyOf(r.item_name), areaName(r.custom_therapy_area)]));
  } catch (err) {
    if (attempt < 3) return new Promise((r) => setTimeout(r, 800 * attempt)).then(() => loadAreas(attempt + 1));
    console.error("Therapy areas not read from ERP, worked out instead:", err);
    return new Map();
  }
}
let extrasLoad = null;
function loadExtras() {
  if (!extrasLoad) {
    extrasLoad = Promise.all([erpGql(EXTRAS_QUERY), loadAreas()])
      .then(([d, areas]) => {
        const m = new Map();
        for (const e of d?.Items?.edges ?? []) {
          const n = e?.node;
          if (n?.item_name)
            m.set(keyOf(n.item_name), {
              strip: num(n.fsl_box),
              strips: num(n.fsl_packing),
              prices: n.custom_price_table ?? [],
              image: fileUrl(n.image),
              therapy:
                areas.get(keyOf(n.item_name)) ??
                therapyOf({ cls: n.custom_therapeutic_class, comp: n.whg_composition, targets: n.kly_target_doc }),
            });
        }
        return m;
      })
      .catch((err) => {
        extrasLoad = null; // the next screen asks again
        throw err;
      });
  }
  return extrasLoad;
}

/** Strip size and batch prices for every product, keyed by item name; null until read. */
export function useProductExtras() {
  const [map, setMap] = useState(null);
  useEffect(() => {
    let live = true;
    // An empty map on failure: "read, nothing found", so nothing waits on it forever.
    loadExtras().then((m) => { if (live) setMap(m); }).catch(() => { if (live) setMap(new Map()); });
    return () => { live = false; };
  }, []);
  return map;
}
export const extraFor = (map, itemName) => map?.get(keyOf(itemName)) ?? null;

/** "1×15" — units in one strip. Nothing for a single unit (a bottle, a tube). */
export const stripLabel = (n) => (num(n) > 1 ? `1×${int(n)}` : "");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthText(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym ?? ""));
  return m ? `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : String(ym ?? "");
}

/** The batch price table, newest month first, every batch number in full. */
export function PriceTable({ rows }) {
  const list = useMemo(
    () =>
      (rows ?? [])
        .map((r) => ({ batch: String(r.batch__name ?? r.batch?.name ?? r.batch ?? "").trim(), month: String(r.month ?? ""), pts: r.pts, ptr: r.ptr, mrp: r.mrp }))
        .filter((r) => r.batch || r.month)
        .sort((a, b) => b.month.localeCompare(a.month) || a.batch.localeCompare(b.batch)),
    [rows],
  );
  if (!list.length) return null;
  return (
    <>
      <style href="elbrit-product-stock" precedence="default">{CSS}</style>
      <div className="ps-pt" role="table" aria-label="Price by batch">
        <div className="ps-ptr ps-pth" role="row">
          <span role="columnheader">Batch</span>
          <span role="columnheader">PTS</span>
          <span role="columnheader">PTR</span>
          <span role="columnheader">MRP</span>
        </div>
        {list.map((r, i) => (
          <div key={`${r.batch}|${r.month}|${i}`} className="ps-ptr" role="row">
            <span role="cell" className="ps-ptb"><b>{r.batch || "—"}</b><em>{monthText(r.month)}</em></span>
            <span role="cell">{money(r.pts)}</span>
            <span role="cell">{money(r.ptr)}</span>
            <span role="cell">{money(r.mrp)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function monthsLeft(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  return (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
}
function expiryText(m) {
  if (m == null) return "No expiry";
  if (m < 0) return `Expired ${-m} mo ago`;
  if (m === 0) return "Expires this month";
  return `${m} mo to expiry`;
}
function fmtDate(iso) {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "";
}

const Chev = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

function Row({ w, max, open, onToggle }) {
  const st = stockOf(w.qty);
  const batches = w.batches
    .filter((b) => (Number(b.qty) || 0) > 0)
    .sort((a, b) => String(a.expiry_date || "9").localeCompare(String(b.expiry_date || "9")));
  const can = batches.length > 0;
  const pct = max > 0 ? Math.max(3, Math.round((w.qty / max) * 100)) : 0;
  return (
    <li className={`ps-wh${open ? " ps-wh--open" : ""}`}>
      <button type="button" className="ps-whb" onClick={can ? onToggle : undefined} aria-expanded={can ? open : undefined} disabled={!can}>
        <span className={`ps-code ps-code--${st}`}>{w.code}</span>
        <span className="ps-whn">
          <b>{w.warehouse}</b>
          <span>{can ? `${batches.length} ${batches.length === 1 ? "batch" : "batches"}` : "No batch in stock"}</span>
        </span>
        <span className="ps-bar" aria-hidden="true">
          <i className={`ps-bar--${st}`} style={{ width: `${pct}%` }} />
        </span>
        <span className={`ps-qty ps-qty--${st}`}>{int(w.qty)}</span>
        <span className="ps-chev" aria-hidden="true">{can ? Chev : null}</span>
      </button>
      {open && can ? (
        <ul className="ps-batches">
          {batches.map((b, i) => {
            const m = monthsLeft(b.expiry_date);
            const tone = m != null && m < 0 ? "bad" : m != null && m <= NEAR_EXPIRY_MONTHS ? "warn" : "ok";
            return (
              <li key={`${b.batch_no}-${i}`} className="ps-batch">
                <span className="ps-bno" title={b.batch_no || ""}>{b.batch_no || "—"}</span>
                <span className={`ps-exp ps-exp--${tone}`} title={fmtDate(b.expiry_date)}>
                  {expiryText(m)}
                </span>
                <b>{int(b.qty)}</b>
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

/** The warehouse list. `warehouses`: [{ warehouse, qty, batches }]. */
export function StockList({ warehouses }) {
  const [open, setOpen] = useState(() => new Set());
  const list = useMemo(
    () => (warehouses ?? []).map((w) => ({ ...w, code: placeCode(w.warehouse) })).sort((a, b) => b.qty - a.qty),
    [warehouses],
  );
  const max = list.reduce((m, w) => Math.max(m, w.qty), 0);
  return (
    <>
      <style href="elbrit-product-stock" precedence="default">{CSS}</style>
      {list.length ? (
        <ul className="ps-whs">
          {list.map((w) => (
            <Row
              key={w.warehouse}
              w={w}
              max={max}
              open={open.has(w.warehouse)}
              onToggle={() =>
                setOpen((prev) => {
                  const next = new Set(prev);
                  if (next.has(w.warehouse)) next.delete(w.warehouse);
                  else next.add(w.warehouse);
                  return next;
                })
              }
            />
          ))}
        </ul>
      ) : (
        <p className="ps-none">No stock in any warehouse.</p>
      )}
    </>
  );
}

const CSS = `
.ps-whs{list-style:none;margin:0;padding:0;border:1px solid #eef1f4;border-radius:14px;overflow:hidden;font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#172554}
.ps-whs *,.ps-whs *::before,.ps-whs *::after{box-sizing:border-box}
.ps-wh+.ps-wh{border-top:1px solid #f0f2f5}
.ps-whb{display:grid;grid-template-columns:38px minmax(0,1fr) 72px auto 16px;align-items:center;gap:10px;width:100%;margin:0;padding:9px 12px;border:0;background:#fff;font:inherit;text-align:left;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .16s}
.ps-whb:disabled{cursor:default}
.ps-whb:focus-visible{outline:2px solid #172554;outline-offset:-2px}
@media (hover:hover){.ps-whb:not(:disabled):hover{background:#f8f9fd}}
.ps-wh--open .ps-whb{background:#f8f9fd}
.ps-code{display:grid;place-items:center;height:28px;border-radius:8px;font-size:10.5px;font-weight:800;letter-spacing:.04em}
.ps-code--ok{background:#dde3f2;color:#172554}
.ps-code--low{background:#fef3c7;color:#b45309}
.ps-code--out{background:#fee2e2;color:#b91c1c}
.ps-whn{min-width:0;display:flex;flex-direction:column;gap:1px}
.ps-whn>b{font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ps-whn>span{font-size:11.5px;font-weight:500;color:#64748b}
.ps-bar{height:6px;border-radius:999px;background:#eef1f4;overflow:hidden}
.ps-bar>i{display:block;height:100%;border-radius:999px;transition:width .5s cubic-bezier(.22,1,.36,1)}
.ps-bar--ok{background:linear-gradient(90deg,#4a5f9e,#172554)}
.ps-bar--low{background:#f59e0b}
.ps-bar--out{background:#fca5a5}
.ps-qty{min-width:44px;text-align:right;font-size:14px;font-weight:800;font-variant-numeric:tabular-nums}
.ps-qty--out{color:#b91c1c}
.ps-chev{display:grid;place-items:center;color:#99a1af;transition:transform .2s}
.ps-wh--open .ps-chev{transform:rotate(180deg);color:#172554}
.ps-batches{list-style:none;margin:0;padding:2px 12px 10px 60px;background:#f8f9fd;animation:psIn .2s cubic-bezier(.2,0,0,1) both}
.ps-batch{display:grid;grid-template-columns:minmax(0,1fr) auto 56px;align-items:center;gap:10px;padding:6px 0;font-size:12.5px}
.ps-batch+.ps-batch{border-top:1px dashed #dde2ee}
.ps-bno{font-weight:600;color:#364153;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.ps-batch>b{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.ps-exp{height:20px;display:inline-flex;align-items:center;padding:0 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}
.ps-exp--ok{background:#e7ebf6;color:#172554}
.ps-exp--warn{background:#fef3c7;color:#b45309}
.ps-exp--bad{background:#fee2e2;color:#b91c1c}
.ps-none{margin:0;padding:14px;border-radius:14px;background:#f6f8fc;font-size:13px;color:#64748b}
.ps-pt{border:1px solid #eef1f4;border-radius:14px;overflow:hidden;font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#172554}
.ps-ptr{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,minmax(62px,auto));align-items:center;column-gap:12px;padding:8px 12px;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.ps-ptr>span{text-align:right;white-space:nowrap}
.ps-ptr>span:first-child{text-align:left;white-space:normal}
.ps-ptr+.ps-ptr{border-top:1px solid #f0f2f5}
.ps-pth{padding-top:7px;padding-bottom:7px;background:#f6f8fc;font-size:10.5px;font-weight:700;letter-spacing:.06em;color:#99a1af}
.ps-ptb{min-width:0;display:flex;flex-direction:column;gap:1px}
.ps-ptb>b{font-size:13px;font-weight:700;color:#364153;overflow-wrap:anywhere}
.ps-ptb>em{font-style:normal;font-size:11.5px;font-weight:500;color:#64748b}
@media (max-width:380px){.ps-ptr{column-gap:8px;padding:8px 10px;font-size:12.5px;grid-template-columns:minmax(0,1fr) repeat(3,minmax(54px,auto))}}
@keyframes psIn{from{opacity:0;transform:translateY(-4px)}}
@media (max-width:380px){.ps-whb{grid-template-columns:36px minmax(0,1fr) 48px auto 14px;gap:8px}}
@media (prefers-reduced-motion:reduce){.ps-batches{animation:none}.ps-bar>i,.ps-chev{transition:none}}
`;
