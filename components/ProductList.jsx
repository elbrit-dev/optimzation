import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { TableOperationsContext } from "@/app/datatable/contexts/TableOperationsContext";
import { useDataViews } from "@/app/datatable/contexts/ViewContext";
import { compareVariantSortKeys, parseVariantSortKey, variantLabel } from "./ProductCard";
import { STOCK_LABEL, cleanComp, extraFor, money, stockOf, stripLabel, useProductExtras, useStockScope, warehousesFrom } from "./ProductStock";
import { OTHERS, THERAPIES, brandTherapy, compTags, therapyOf } from "./productTherapy";
import ProductMark from "./ProductMark";

/**
 * ProductList — the Product page's catalogue, drawn like the Doctor list
 * (top bar, count chips, A to Z letters, compact cards) in the navy
 * of the Elbrit logo.
 *
 * WHERE IT GOES: straight inside the Items "DataProvider (Views)" (header
 * hidden), BEFORE its views. It draws:
 *   - the top bar: search box (brand, product or composition) with the stock
 *     select (All / In stock / Low / Out) at its end and, in the Table view,
 *     the list engine's own Filter / Sort button;
 *   - the therapy chips (All / AntiDiabetes / Cardiac / Antihypertensive…, see
 *     productTherapy.js), counted per product, only the areas there are;
 *   - the view row: "N brands · M products" and the Cards | Table switch;
 *   - in the Cards view, one card per brand: initials tile, brand, its
 *     therapy area, the composition as one line of scrolling tags, the
 *     variant pills, stock and the MRP / PTR / PTS strip.
 *     On a phone the brands sit under sticky letters with an A to Z rail.
 *
 * Colour: the Elbrit logo's navy (--elbrit-navy) for everything that is the
 * product's own (tile, area) or picked (chip, pill, view), greys for the rest; green / amber / red only say stock.
 *
 * The rows are the provider's raw rows (all products load at once, ~400 at
 * most), searched and filtered here. In the Table view the term goes to the
 * list engine instead (never in Cards: the engine narrows the rows by name).
 *
 * A card's tap calls onOpen({ brand, variant, row, variants, list, startIdx,
 * tone, init }): the old Product Card's shape plus what ProductPeek (the
 * popup) needs to draw the brand in the card's colours.
 */

const PHONE = "(max-width: 767px)";

/* One tone for every brand (was six hashed hues): the tile, the popup and the
   product page's header all draw from it. */
const TONE = { bg: "#e7ebf6", fg: "#24366f" };

const toList = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v === "object" ? Object.values(v) : []);

export function toneFor() {
  return TONE;
}

export function initials(brand) {
  const words = String(brand).replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || "#").slice(0, 2).toUpperCase();
}

/** Raw provider rows -> products with stock per warehouse (the old page's own rule). */
/* Stock counts only the reader's own warehouses (`scope`, see useStockScope). */
function toProducts(rows, scope) {
  return toList(rows).filter(Boolean).map((r) => {
    const warehouses = warehousesFrom(toList(r.batch_stock_levels), scope).sort((a, b) => a.warehouse.localeCompare(b.warehouse));
    const total = warehouses.reduce((s, w) => s + w.qty, 0);
    return {
      brand__name: r.brand__name,
      item_name: r.item_name,
      custom_last_mrp: r.custom_last_mrp,
      custom_last_ptr: r.custom_last_ptr,
      custom_last_pts: r.custom_last_pts,
      whg_composition: r.whg_composition,
      _comp: cleanComp(r.whg_composition),
      _tags: compTags(r.whg_composition, r.brand__name),
      total_stock: total,
      warehouses,
      _stock: stockOf(total),
    };
  });
}

/** Products -> brands (A to Z), variants in pill order, each brand's therapy
 *  area (from the extras' ERP texts; the composition alone until they load). */
function toBrands(products, extras) {
  const map = new Map();
  for (const p of products) {
    const brand = String(p.brand__name || "").trim() || "Other";
    if (!map.has(brand)) map.set(brand, []);
    map.get(brand).push(p);
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([brand, items]) => {
      const variants = items
        .map((row) => ({ row, label: variantLabel(row.item_name, brand) || row.item_name || "—" }))
        .sort((a, b) => compareVariantSortKeys(parseVariantSortKey(a.label), parseVariantSortKey(b.label)));
      const comps = [...new Set(items.map((i) => i._comp).filter(Boolean))];
      const letter = /[A-Z]/.test(brand[0]?.toUpperCase()) ? brand[0].toUpperCase() : "#";
      const therapy = brandTherapy(items.map((i) => extraFor(extras, i.item_name)?.therapy ?? therapyOf({ comp: i.whg_composition })));
      const tags = items.find((i) => i._tags.length)?._tags ?? [];
      return { brand, letter, variants, composition: comps[0] || "", tags, therapy, tone: toneFor(brand), init: initials(brand) };
    });
}

function useMedia(query) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setOn(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [query]);
  return on;
}

/** The list engine's slot (rows, loading, search), or null outside a provider. */
function useListSlot() {
  const ops = useContext(TableOperationsContext);
  if (!ops) return null;
  if (ops.rawData !== undefined) return ops;
  return ops.main ?? null;
}

const Icon = {
  search: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#99a1af" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  ),
  x: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ),
  filter: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  ),
  cards: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
    </svg>
  ),
  table: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M9 10v10" />
    </svg>
  ),
  pill: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
      <path d="m8.5 8.5 7 7" />
    </svg>
  ),
  down: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  chev: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  ),
};

function BrandCard({ b, onOpen, extras }) {
  const [pick, setPick] = useState(0);
  const idx = Math.min(pick, b.variants.length - 1);
  const active = b.variants[idx]?.row;
  const many = b.variants.length > 1;
  const open = () =>
    onOpen?.({
      brand: b.brand,
      variant: b.variants[idx]?.label ?? null,
      row: active,
      variants: b.all,
      // For the popup: every variant with its pill label, the one on show,
      // and the card's colours.
      list: b.allV,
      startIdx: Math.max(0, b.allV.findIndex((x) => x.row === active)),
      tone: b.tone,
      init: b.init,
      therapy: extras ? b.therapy : "",
    });
  const st = active?._stock ?? "ok";
  const tags = active?._tags?.length ? active._tags : b.tags;
  // Units in one strip of the variant on show ("1×15"), from useProductExtras.
  const strip = stripLabel(extraFor(extras, active?.item_name)?.strip);
  return (
    <div
      className="pl-card"
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      aria-label={`${b.brand}, ${STOCK_LABEL[st].toLowerCase()}`}
    >
      {/* Line 1: the variant on show's logo (ERP Item.image, else the initials)
          with the stock on the right. Line 2: the name, then the strip
          and the variant count as two tags alike, with the area on the right,
          under the stock. */}
      <div className="pl-top">
        <div className="pl-top-row">
          <ProductMark name={active?.item_name} init={b.init} tone={b.tone} className="pl-av" />
          <div className={`pl-stock pl-stock--${st}`}>
            <span>
              <i aria-hidden="true" />
              {st === "ok" ? "In stock" : st === "low" ? "Low" : "Out"}
            </span>
          </div>
        </div>
        <div className="pl-id">
          <div className="pl-nrow">
            <h3 className="pl-name" title={b.brand}>{b.brand}</h3>
            {strip ? <span className="pl-strip" title={`${strip.slice(2)} per strip`}>{strip}</span> : null}
          </div>
          {b.all.length > 1 ? <div className="pl-cnt"><span className="pl-strip">{b.all.length} variants</span></div> : null}
          <p className="pl-meta">
            {extras ? <span className="pl-type">{b.therapy}</span> : <span className="pl-sk" style={{ width: 72, height: 20, borderRadius: 6 }} aria-hidden="true" />}
          </p>
        </div>
      </div>

      {/* One line on every card, scrolling sideways when it is long, so all
          cards keep one height. */}
      <div className="pl-tags" aria-label="Composition">
        {tags.length ? (
          tags.map((t) => (
            <span key={t} className="pl-tag">{t}</span>
          ))
        ) : (
          <span className="pl-tag pl-tag--none">Composition not added</span>
        )}
      </div>

      {many ? (
        <div className="pl-vars" role="group" aria-label="Variants">
          {b.variants.map((v, i) => (
            <button
              key={`${v.label}-${i}`}
              type="button"
              className={`pl-var${v.row._stock === "out" ? " pl-var--out" : ""}`}
              aria-pressed={i === idx}
              onClick={(e) => {
                e.stopPropagation();
                setPick(i);
              }}
              title={v.row.item_name}
            >
              {v.label}
            </button>
          ))}
        </div>
      ) : null}

      <span className="pl-rule" aria-hidden="true" />
      <div className="pl-prices">
        <div><span>MRP</span><b>{money(active?.custom_last_mrp)}</b></div>
        <div><span>PTR</span><b>{money(active?.custom_last_ptr)}</b></div>
        <div><span>PTS</span><b>{money(active?.custom_last_pts)}</b></div>
        <span className="pl-go" aria-hidden="true">{Icon.chev}</span>
      </div>
    </div>
  );
}

function Rail({ letters, have, active, onPick, anchorRef }) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useEffect(() => {
    let raf = 0;
    const place = () => {
      raf = 0;
      const a = anchorRef.current;
      if (!a) return;
      const r = a.getBoundingClientRect();
      const top = Math.max(r.top + 4, 72);
      const bottom = Math.min(r.bottom, window.innerHeight - 76);
      setBox(bottom - top > 220 ? { top, height: bottom - top } : null);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(place);
    };
    place();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [anchorRef]);
  const pickAt = (clientY) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const i = Math.max(0, Math.min(letters.length - 1, Math.floor(((clientY - r.top) / r.height) * letters.length)));
    if (have.has(letters[i])) onPick(letters[i]);
  };
  if (!box) return null;
  return (
    <div
      ref={ref}
      className="pl-rail"
      style={{ top: box.top, height: Math.min(box.height, letters.length * 22 + 16) }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        pickAt(e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons || e.pointerType === "touch") pickAt(e.clientY);
      }}
      role="navigation"
      aria-label="Jump to letter"
    >
      {letters.map((l) => (
        <span key={l} className={`pl-rl${have.has(l) ? "" : " pl-rl--off"}${active === l ? " pl-rl--on" : ""}`}>
          {l}
        </span>
      ))}
    </div>
  );
}

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];

export default function ProductList({ onOpen, className }) {
  const list = useListSlot();
  const extras = useProductExtras();
  const scope = useStockScope();
  const views = useDataViews();
  const phone = useMedia(PHONE);
  const view = views?.activeView ?? "cards";
  const [term, setTerm] = useState("");
  const [stock, setStock] = useState("all");
  const [area, setArea] = useState("all");
  const [activeLetter, setActiveLetter] = useState(null);
  const listRef = useRef(null);

  const raw = list?.rawData;
  const products = useMemo(() => toProducts(raw, scope), [raw, scope]);
  const allBrands = useMemo(() => toBrands(products, extras), [products, extras]);

  // Each filter counts under the other: the stock select's numbers are for
  // the chosen area, the area chips' for the chosen stock.
  const counts = useMemo(() => {
    const c = { all: 0, ok: 0, low: 0, out: 0 };
    for (const b of allBrands) {
      if (area !== "all" && b.therapy !== area) continue;
      for (const v of b.variants) {
        c.all += 1;
        c[v.row._stock] += 1;
      }
    }
    return c;
  }, [allBrands, area]);
  const areas = useMemo(() => {
    const n = new Map();
    let all = 0;
    for (const b of allBrands) {
      const k = b.variants.filter((v) => stock === "all" || v.row._stock === stock).length;
      all += k;
      n.set(b.therapy, (n.get(b.therapy) ?? 0) + k);
    }
    const list = [...n.entries()]
      .filter(([id, k]) => k > 0 || id === area)
      .sort((a, b) => (a[0] === OTHERS) - (b[0] === OTHERS) || b[1] - a[1] || THERAPIES.indexOf(a[0]) - THERAPIES.indexOf(b[0]))
      .map(([id, k]) => ({ id, label: id, n: k }));
    return [{ id: "all", label: "All", n: all }, ...list];
  }, [allBrands, stock, area]);

  const brands = useMemo(() => {
    const q = term.trim().toLowerCase();
    return allBrands
      .filter((b) => area === "all" || b.therapy === area)
      .map((b) => {
        const brandHit = q && b.brand.toLowerCase().includes(q);
        const variants = b.variants.filter(
          (v) =>
            (stock === "all" || v.row._stock === stock) &&
            (!q ||
              brandHit ||
              String(v.row.item_name || "").toLowerCase().includes(q) ||
              v.row._comp.toLowerCase().includes(q)),
        );
        return { ...b, all: b.variants.map((v) => v.row), allV: b.variants, variants };
      })
      .filter((b) => b.variants.length > 0);
  }, [allBrands, term, stock, area]);

  const shown = useMemo(() => brands.reduce((s, b) => s + b.variants.length, 0), [brands]);
  const groups = useMemo(() => {
    const out = [];
    for (const b of brands) {
      const last = out[out.length - 1];
      if (last && last.letter === b.letter) last.brands.push(b);
      else out.push({ letter: b.letter, brands: [b] });
    }
    return out;
  }, [brands]);
  const have = useMemo(() => new Set(groups.map((g) => g.letter)), [groups]);

  // The Table view searches with the same box. Only there: the engine's
  // search narrows the rows themselves (by product name), and the cards
  // search their own way (brand, product and composition) over all of them.
  const setEngineTerm = list?.setSearchTerm;
  const engineTerm = String(list?.searchTerm ?? "");
  useEffect(() => {
    if (typeof setEngineTerm !== "function") return;
    const want = view === "table" ? term : "";
    if (engineTerm !== want) setEngineTerm(want);
  }, [term, view, engineTerm, setEngineTerm]);

  // A reader limited to their divisions never stays on the table view.
  useEffect(() => {
    if (scope.ready && !scope.all && view === "table") views?.setActiveView?.("cards");
  }, [scope, view, views]);

  // Which letter is at the top, for the rail.
  useEffect(() => {
    if (!phone || view !== "cards") return undefined;
    const root = listRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return undefined;
    const seen = new Map();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.dataset.letter, e.isIntersecting);
        const first = groups.find((g) => seen.get(g.letter));
        if (first) setActiveLetter(first.letter);
      },
      { rootMargin: "-80px 0px -55% 0px" },
    );
    root.querySelectorAll("[data-letter]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [groups, phone, view]);

  const jump = useCallback((l) => {
    const el = listRef.current?.querySelector(`[data-letter="${l === "#" ? "\\#" : l}"]`);
    if (!el) return;
    setActiveLetter(l);
    el.scrollIntoView({ block: "start", behavior: "auto" });
  }, []);

  const busy =
    !!list && (list.executingQuery === true || Boolean(list.isLoading) || list.isRevalidating === true);
  // Not before the reader's divisions are known: every card would flash "Out".
  const loading = !scope.ready || (products.length === 0 && (busy || !list || raw === undefined));
  const filtering = term.trim() !== "" || stock !== "all" || area !== "all";
  // The areas need the extras' ERP texts: no chips until they are read.
  const areasLoading = loading || extras === null;

  const stockOpts = [
    { id: "all", label: "All stock", n: counts.all },
    { id: "ok", label: "In stock", n: counts.ok },
    { id: "low", label: "Low stock", n: counts.low },
    { id: "out", label: "Out of stock", n: counts.out },
  ];
  const stockNow = stockOpts.find((o) => o.id === stock) ?? stockOpts[0];

  return (
    <div className={`pl${className ? ` ${className}` : ""}`}>
      <style href="elbrit-product-list" precedence="default">{CSS}</style>

      <div className="pl-head">
        <div className="pl-row">
          <label className="pl-box">
            {Icon.search}
            <input
              className="pl-in"
              type="search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={phone ? "Search product…" : "Search brand, product or composition…"}
              aria-label="Search products"
              enterKeyHint="search"
            />
            {term ? (
              <button type="button" className="pl-clr" onClick={() => setTerm("")} aria-label="Clear search">
                {Icon.x}
              </button>
            ) : null}
            {view === "cards" ? (
              // The phone's own picker opens over the box; the face shows the choice.
              <span className={`pl-sel pl-sel--${stock}`}>
                {stock !== "all" ? <i aria-hidden="true" /> : null}
                <span>{phone && stock === "all" ? "Stock" : stockNow.label}</span>
                {Icon.down}
                <select
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  disabled={loading}
                  aria-label="Stock"
                >
                  {stockOpts.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}{loading ? "" : ` (${o.n.toLocaleString("en-IN")})`}
                    </option>
                  ))}
                </select>
              </span>
            ) : null}
          </label>
          {view === "table" && typeof list?.openFilterSortSidebar === "function" ? (
            <button
              type="button"
              className="pl-fbtn"
              onClick={() => list.openFilterSortSidebar({ sortOnly: false })}
              aria-label="Filter and sort"
              title="Filter / Sort"
            >
              {Icon.filter}
            </button>
          ) : null}
        </div>
        {view === "cards" ? (
          <div className="pl-chips" role="group" aria-label="Therapy area">
            {areasLoading
              ? [56, 84, 72, 64, 60].map((w, i) => <span key={i} className="pl-chip pl-chip--sk pl-sk" style={{ width: w }} aria-hidden="true" />)
              : areas.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="pl-chip"
                    aria-pressed={area === c.id}
                    onClick={() => setArea(area === c.id && c.id !== "all" ? "all" : c.id)}
                  >
                    {c.label}
                    <b>{c.n.toLocaleString("en-IN")}</b>
                  </button>
                ))}
          </div>
        ) : null}
      </div>

      <div className="pl-vrow">
        <p className="pl-note">
          {view === "cards" && !loading ? (
            <>
              {Icon.pill}
              <span>
                {brands.length.toLocaleString("en-IN")} {brands.length === 1 ? "brand" : "brands"} · {shown.toLocaleString("en-IN")}{" "}
                {shown === 1 ? "product" : "products"}
              </span>
            </>
          ) : null}
        </p>
        {scope.error ? <span className="pl-warn" role="status">Stock not loaded</span> : null}
        {/* The table lists every warehouse's batches as they come from ERP, so
            only head office (scope.all) gets it; everyone else reads their own
            divisions' stock on the cards. */}
        {views?.setActiveView && scope.all ? (
          <div className="pl-seg" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "cards"} onClick={() => views.setActiveView("cards")}>
              {Icon.cards}Cards
            </button>
            <button type="button" aria-pressed={view === "table"} onClick={() => views.setActiveView("table")}>
              {Icon.table}Table
            </button>
          </div>
        ) : null}
      </div>

      {view !== "cards" ? null : loading ? (
        <div className="pl-grid" aria-busy="true">
          {Array.from({ length: phone ? 4 : 9 }, (_, i) => (
            <div key={i} className="pl-card pl-skel" aria-hidden="true">
              <div className="pl-top">
                <span className="pl-av pl-sk" />
                <div className="pl-id">
                  <span className="pl-sk" style={{ width: "42%", height: 14 }} />
                  <span className="pl-sk" style={{ width: "24%", height: 14 }} />
                </div>
              </div>
              <span className="pl-sk" style={{ width: "70%", height: 24 }} />
              <span className="pl-sk" style={{ width: "40%", height: 24, borderRadius: 999 }} />
              <span className="pl-sk" style={{ width: "100%", height: 34 }} />
            </div>
          ))}
        </div>
      ) : brands.length === 0 ? (
        <div className="pl-empty">
          <p className="pl-empty-t">{filtering ? "No product matches" : "No products to show"}</p>
          {filtering ? (
            <button
              type="button"
              className="pl-empty-b"
              onClick={() => {
                setTerm("");
                setStock("all");
                setArea("all");
              }}
            >
              Clear search and filter
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="pl-grid" ref={listRef}>
            {groups.map((g) => (
              <section key={g.letter} className="pl-sec" data-letter={g.letter} aria-label={g.letter}>
                <div className="pl-lh">
                  <span className="pl-ll">{g.letter}</span>
                  <span className="pl-line" />
                  <span className="pl-ln">
                    {g.brands.length} {g.brands.length === 1 ? "brand" : "brands"}
                  </span>
                </div>
                {g.brands.map((b) => (
                  <BrandCard key={`${b.brand}|${term}|${stock}|${area}`} b={b} onOpen={onOpen} extras={extras} />
                ))}
              </section>
            ))}
          </div>
          {phone && groups.length > 2 ? (
            <Rail letters={LETTERS} have={have} active={activeLetter} onPick={jump} anchorRef={listRef} />
          ) : null}
        </>
      )}
    </div>
  );
}

/* The logo's navy: --elbrit-navy fill and ink, #24366f hover and text on a tint, #f0f3fa / #dde3f2 tints. */
const CSS = `
.pl{--pl-p:var(--elbrit-navy,#172554);--pl-pd:#24366f;--pl-ink:var(--elbrit-navy,#172554);--pl-mut:#64748b;--pl-t1:#f0f3fa;--pl-t2:#dde3f2;--pl-bd:#e6ebf0;box-sizing:border-box;padding:0 16px 96px;font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:var(--pl-ink);-webkit-font-smoothing:antialiased}
.pl *,.pl *::before,.pl *::after{box-sizing:border-box}
:where(.pl) button{font:inherit}
.pl-head{margin:0 -16px;padding:14px 16px 12px;background:#fff;border-bottom:1px solid #eef0f3}
.pl-row{display:flex;align-items:center;gap:8px}
.pl-box{flex:1;min-width:0;display:flex;align-items:center;gap:10px;height:42px;padding:0 6px 0 14px;border-radius:11px;background:#f3f5f7;border:1px solid transparent;cursor:text;transition:background .18s,border-color .18s,box-shadow .18s}
.pl-box:focus-within{background:#fff;border-color:#7384b5;box-shadow:0 0 0 3px rgba(23,37,84,.15)}
.pl-box>svg{flex:none}
.pl-in{flex:1;min-width:0;height:100%;margin:0;padding:0;border:0;background:transparent;outline:none;font:inherit;font-size:14px;color:var(--pl-ink)}
.pl-in::placeholder{color:#99a1af;opacity:1}
.pl-in::-webkit-search-cancel-button{display:none}
.pl-clr{flex:none;display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:#6a7282;cursor:pointer}
.pl-clr:hover{background:#e5e7eb}
.pl-fbtn{flex:none;display:grid;place-items:center;width:42px;height:42px;padding:0;border:1px solid #e5e7eb;border-radius:11px;background:#fff;color:var(--pl-ink);cursor:pointer;box-shadow:0 1px 2px rgba(16,24,40,.06)}
.pl-fbtn:hover{border-color:#aab5d6;background:var(--pl-t1)}
.pl-chips{display:flex;gap:6px;margin-top:12px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.pl-chips::-webkit-scrollbar{display:none}
.pl-chip{flex:none;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px;border-radius:999px;border:1px solid #e5e7eb;background:#fff;color:#364153;font-size:12.5px;font-weight:600;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .18s,border-color .18s,color .18s,transform .12s}
.pl-chip>b{font-weight:600;color:var(--pl-mut);font-variant-numeric:tabular-nums}
.pl-chip:active{transform:scale(.97)}
.pl-chip[aria-pressed="true"]{background:var(--pl-p);border-color:var(--pl-p);color:#fff;box-shadow:0 6px 14px -8px rgba(23,37,84,.7)}
.pl-chip[aria-pressed="true"]>b{color:rgba(255,255,255,.85)}
.pl-chip--sk{height:28px;padding:0;border:0;border-radius:999px}
.pl-chip:focus-visible,.pl-seg button:focus-visible,.pl-card:focus-visible,.pl-var:focus-visible,.pl-fbtn:focus-visible{outline:2px solid var(--pl-p);outline-offset:2px}
.pl-sel{position:relative;flex:none;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 9px 0 11px;border-radius:8px;background:#fff;border:1px solid #e3e7eb;color:var(--pl-ink);font-size:12.5px;font-weight:600;white-space:nowrap;box-shadow:0 1px 2px rgba(16,24,40,.05)}
.pl-sel>svg{flex:none;color:#6a7282}
.pl-sel>i{width:7px;height:7px;border-radius:50%}
.pl-sel--ok>i{background:#16a34a}.pl-sel--low>i{background:#f59e0b}.pl-sel--out>i{background:#dc2626}
.pl-sel>select{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;opacity:0;font-size:16px;cursor:pointer;-webkit-appearance:none;appearance:none}
.pl-sel>select:disabled{cursor:default}
.pl-sel:focus-within{border-color:var(--pl-p);box-shadow:0 0 0 2px rgba(23,37,84,.18)}
@media (hover:hover){.pl-sel:hover{border-color:#b4bfdd}}
.pl-vrow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0 10px;min-height:30px}
.pl-note{display:flex;align-items:center;gap:6px;min-width:0;margin:0;font-size:12.5px;font-weight:500;color:var(--pl-mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-note>svg{flex:none;color:var(--pl-p)}
.pl-note>span{overflow:hidden;text-overflow:ellipsis}
.pl-warn{flex:none;font-size:11.5px;font-weight:700;color:#b45309}
.pl-seg{flex:none;display:inline-flex;align-items:center;height:30px;padding:0;border-radius:999px;background:#fff;border:1px solid #e5e7eb}
.pl-seg button{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 11px 0 9px;border:0;border-radius:999px;background:transparent;color:#6a7282;font-size:12px;font-weight:600;cursor:pointer;transition:background .2s,color .2s}
.pl-seg button[aria-pressed="true"]{background:var(--pl-p);color:#fff}
.pl-grid{display:flex;flex-direction:column;gap:10px}
.pl-sec{display:flex;flex-direction:column;gap:10px;scroll-margin-top:8px}
.pl-lh{position:sticky;top:0;z-index:4;display:flex;align-items:center;gap:12px;height:32px;margin:0 -4px -2px;padding:0 6px;border-radius:0 0 12px 12px;background:rgba(243,244,246,.94);-webkit-backdrop-filter:saturate(1.4) blur(12px);backdrop-filter:saturate(1.4) blur(12px)}
.pl-ll{min-width:14px;font-size:17px;font-weight:800;line-height:1;letter-spacing:-.02em;color:var(--pl-p)}
.pl-line{flex:1;height:1px;background:linear-gradient(90deg,#cbd3e9,rgba(203,211,233,0))}
.pl-ln{flex:none;font-size:11.5px;font-weight:600;color:#6a7282;font-variant-numeric:tabular-nums}
.pl-card{position:relative;display:flex;flex-direction:column;gap:11px;min-width:0;padding:13px 14px 11px;border-radius:16px;border:1px solid #edf0f5;background:#fff;box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 18px -12px rgba(23,37,84,.26);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .16s cubic-bezier(.22,1,.36,1),box-shadow .2s,border-color .2s}
.pl-card:active{transform:scale(.985)}
@media (hover:hover) and (min-width:768px){.pl-card:hover{transform:translateY(-2px);border-color:#aab5d6;box-shadow:0 2px 4px rgba(16,24,40,.04),0 16px 28px -14px rgba(23,37,84,.35)}.pl-card:hover .pl-go{color:var(--pl-p);transform:translateX(2px)}}
.pl-top{display:flex;flex-direction:column;gap:9px;min-width:0}
.pl-top-row{display:flex;align-items:center;justify-content:space-between;gap:11px;min-width:0;height:40px}
.pl-av{flex:none;display:grid;place-items:center;width:96px;height:40px;border-radius:12px;font-size:14px;font-weight:800;letter-spacing:.02em;box-shadow:inset 0 0 0 1px rgba(23,37,84,.05)}
/* The logo on its own line: as large as the line allows, left, no box. */
.pl-av.is-logo{flex:0 1 auto;display:flex;align-items:center;justify-content:flex-start;width:auto;min-width:0;max-width:min(180px,60%);height:40px;overflow:hidden;border-radius:0;background:none;box-shadow:none}
.pl-av>img{display:block;flex:none;width:auto;max-width:100%;height:36px;object-fit:contain;object-position:left center;pointer-events:none}
.pl-id{min-width:0;display:flex;align-items:center;justify-content:space-between;gap:6px}
.pl-nrow{flex:0 1 auto;display:flex;align-items:center;gap:6px;min-width:0}
.pl-name{margin:0;min-width:0;font-size:16px;font-weight:800;line-height:1.2;letter-spacing:-.005em;color:var(--pl-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-strip{flex:none;display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;background:#f1f4f6;color:#364153;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.01em}
/* The count is the one to go where a card is too narrow for all of the line
   (the pills below show the variants): it wraps out of its one line whole. */
.pl-cnt{flex:0 1000 auto;min-width:0;display:flex;flex-wrap:wrap;height:20px;overflow:hidden;white-space:nowrap}
.pl-cnt::before{content:"";width:0;height:20px}
.pl-meta{flex:none;display:flex;align-items:center;margin:0 0 0 auto;white-space:nowrap}
.pl-type{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;background:var(--pl-t1);box-shadow:inset 0 0 0 1px #cbd3e9;color:var(--pl-pd);font-size:11px;font-weight:700;letter-spacing:.02em}
.pl-stock{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.pl-stock>span{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 8px;border-radius:999px;font-size:10.5px;font-weight:700;letter-spacing:.02em}
.pl-stock>span>i{width:6px;height:6px;border-radius:50%}
.pl-stock--ok>span{background:#f3f5f7;color:#364153}.pl-stock--ok>span>i{background:#16a34a}
.pl-stock--low>span{background:#fef3c7;color:#b45309}.pl-stock--low>span>i{background:#f59e0b}
.pl-stock--out>span{background:#fee2e2;color:#b91c1c}.pl-stock--out>span>i{background:#dc2626}
.pl-tags{display:flex;gap:6px;margin:0 -14px;padding:0 14px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch;-webkit-mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 24px),transparent);mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 24px),transparent)}
.pl-tags::-webkit-scrollbar{display:none}
.pl-tag{flex:none;display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:6px;background:#f6f8fa;border:1px solid #e6eaee;color:#364153;font-size:11.5px;font-weight:600;white-space:nowrap}
.pl-tag:last-child{margin-right:10px}
.pl-tag--none{background:transparent;border-style:dashed;color:#99a1af;font-weight:500}
.pl-vars{display:flex;flex-wrap:wrap;gap:6px}
.pl-var{display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:999px;border:1px solid #dfe5ea;background:#fff;color:#364153;font-size:12.5px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .16s,border-color .16s,color .16s}
.pl-var--out{color:#9aa3af;text-decoration:line-through;text-decoration-color:rgba(185,28,28,.5)}
.pl-var[aria-pressed="true"]{background:var(--pl-t1);border-color:var(--pl-p);color:var(--pl-pd);box-shadow:inset 0 0 0 1px var(--pl-p)}
@media (hover:hover){.pl-var:hover{border-color:#aab5d6}}
.pl-rule{display:block;height:0;margin-top:auto;border-top:1px dashed #e0e4ec}
.pl-prices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) 16px;align-items:center;gap:6px}
.pl-prices>div{min-width:0;display:flex;flex-direction:column;gap:2px}
.pl-prices>div+div{padding-left:10px;border-left:1px solid #eef0f3}
.pl-prices span{font-size:10px;font-weight:700;letter-spacing:.06em;color:#99a1af}
.pl-prices b{font-size:13.5px;font-weight:700;color:var(--pl-ink);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-go{display:grid;place-items:center;color:#c0c7d0;transition:color .2s,transform .2s}
.pl-skel{cursor:default;box-shadow:none}
.pl-sk{display:block;border-radius:8px;background:linear-gradient(90deg,#eef1f4 25%,#f6f8fa 50%,#eef1f4 75%);background-size:200% 100%;animation:plSk 1.3s linear infinite}
@keyframes plSk{to{background-position:-200% 0}}
.pl-empty{display:flex;flex-direction:column;align-items:center;gap:10px;padding:48px 16px;text-align:center}
.pl-empty-t{margin:0;font-size:15px;font-weight:600;color:var(--pl-ink)}
.pl-empty-b{height:34px;padding:0 14px;border-radius:999px;border:1px solid #aab5d6;background:var(--pl-t1);color:var(--pl-pd);font-size:13px;font-weight:600;cursor:pointer}
.pl-rail{position:fixed;right:3px;z-index:15;display:flex;flex-direction:column;width:22px;padding:8px 0;border-radius:999px;background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 2px 10px -4px rgba(23,37,84,.25);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;cursor:pointer}
.pl-rl{position:relative;z-index:0;flex:1 1 0;min-height:0;display:grid;place-items:center;font-size:10.5px;font-weight:700;line-height:1;color:#475569}
.pl-rl--off{color:#d1d5db}
.pl-rl--on{color:#fff}
.pl-rl--on::before{content:"";position:absolute;z-index:-1;left:50%;top:50%;width:18px;height:18px;transform:translate(-50%,-50%);border-radius:50%;background:var(--pl-p)}
@media (max-width:767px){
.pl{padding:0 30px 88px 10px}
.pl-head{margin:0 -30px 0 -10px;padding:10px 12px}
.pl-in{font-size:16px}
.pl-box{height:44px}
.pl-vrow{margin:10px 0 8px}
}
/* Small phones: the brand line a little tighter, so the variant count still fits. */
@media (max-width:389px){.pl-id,.pl-nrow{gap:4px}.pl-strip,.pl-type{padding:0 5px}.pl-name{font-size:15px}}
@media (min-width:768px){
.pl{padding:0 24px 40px}
.pl-head{margin:0 -24px;padding:16px 24px 14px}
.pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px;align-items:stretch}
.pl-sec{display:contents}
.pl-lh{display:none}
}
@media (prefers-reduced-motion:reduce){.pl-card,.pl-chip,.pl-var,.pl-go{transition:none}.pl-card:active,.pl-chip:active{transform:none}.pl-sk{animation:none}}
`;
