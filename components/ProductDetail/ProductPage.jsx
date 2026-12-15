import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useBackLayer } from "@/components/BackGuard";
import { erpGql } from "../../lib/erp/client";
import { compareVariantSortKeys, parseVariantSortKey, variantLabel } from "../ProductCard";
import { initials, toneFor } from "../ProductList";
import { PriceTable, STOCK_LABEL, StockList, cleanComp, int, money, num, stockOf, stripLabel, useStockScope, warehousesFrom } from "../ProductStock";
import ProductMark from "../ProductMark";

/**
 * ProductPage — /product_item/<item name>, remade 11 Dec 2026 in the product
 * list's Elbrit blue (ProductList / ProductPeek), laid out like the doctor detail
 * page and kept compact:
 *
 *   - the product card: header in the brand's colour, name, brand and
 *     therapeutic-class pills, composition, variant pills, MRP | PTR | PTS
 *     with the two margins, pack / UOM / GST / HSN, and the photos (only
 *     those that load; none = no gallery);
 *   - the sections: key clinical benefits, mechanism, dosage, target
 *     doctors (+ advantage), patient profile, market (size, top 5, competitor
 *     brands MAT 24 -> MAT 25), stock by warehouse, label claim & supply.
 *
 * From 1080px the card is the left column (not pinned: with photos it is
 * taller than a screen, and a pinned column would hide its own bottom). Below 720px the sections sit
 * behind Overview / Clinical / Market / Stock tabs. A section with no data in
 * ERP is left out -- nothing is ever filled in with sample values.
 *
 * Which product: the URL's item name; for the old "/product_item/[slug]" link
 * the one /product stored in localStorage "ItemData". Its brand's variants
 * come in one read (Items, item_name LIKE "<brand>%").
 */

const ITEM_QUERY = `query ProductPage($value: String!) {
  Items(first: 40, filter: [{fieldname: "item_name", operator: LIKE, value: $value}, {fieldname: "item_group", value: "Products", operator: EQ}, {fieldname: "disabled", value: "0", operator: EQ}]) {
    edges { node {
      item_name name item_code fsl_packing fsl_box brand__name
      custom_last_mrp custom_last_ptr custom_last_pts
      custom_top_5_market_shares custom_therapeutic_class
      custom_product_urls { product_url description }
      gst_hsn_code { hsn_code }
      kly_key_cinical_benf kly_dose kly_patient_profile kly_target_doc
      kly_mechanism_table { mechanism_type content }
      kly_market_share_table { mat_24 mat_25 company brands }
      whg_composition whg_advantages whg_label_claim whg_market_size
      whg_lead_time_to_manufacture whg_standard_moq whg_preferred_manufacturer__name
      stock_uom__name custom_current_tax__name
      batchs { name batch_stock_levels }
      custom_price_table { batch__name pts ptr mrp month }
    } }
  }
}`;

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "clinical", label: "Clinical" },
  { id: "market", label: "Market" },
  { id: "stock", label: "Stock" },
];

/* ---------- parsing ---------- */

/** "• a\n• b" -> ["a", "b"] */
function bullets(v) {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  return String(v ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[•\-–·*]\s*/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** "Adults:\n• a\n• b\nDuration:\n• c" -> [{ heading: "Adults", items: [a, b] }, ...] */
function sections(v) {
  const out = [];
  for (const raw of String(v ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const isBullet = /^[•\-–·*]/.test(line);
    if (!isBullet && /:\s*$/.test(line)) {
      out.push({ heading: line.replace(/:\s*$/, "").trim(), items: [] });
      continue;
    }
    if (!out.length) out.push({ heading: "", items: [] });
    out[out.length - 1].items.push(line.replace(/^[•\-–·*]\s*/, "").replace(/\s+/g, " ").trim());
  }
  return out.filter((s) => s.heading || s.items.length);
}

/** "939Cr" -> { n: 939, unit: "Cr" } */
function amount(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s.replace(/[^0-9.\-]/g, ""));
  if (!Number.isFinite(n)) return null;
  return { n, unit: s.replace(/[0-9.,\s\-]/g, "") || "Cr" };
}

const pct = (a, b, base) => {
  const x = num(a);
  const y = num(b);
  const z = num(base);
  return x == null || y == null || !z ? null : `${(((x - y) / z) * 100).toFixed(1)}%`;
};

/** Photo URLs, made small when the host can resize (TwicPics). */
function photos(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((r, i) => {
      const url = String(r?.product_url || "").trim();
      if (!/^https?:\/\//.test(url)) return null;
      const sized = (w) => (/\.twic\.pics\//.test(url) ? `${url}${url.includes("?") ? "&" : "?"}twic=v1/resize=${w}` : url);
      const label = String(r?.description || "")
        .replace(/\s*url\s*$/i, "")
        .replace(/^product\s+/i, "")
        .trim();
      return { key: `${i}-${url}`, label: titleCaseLabel(label) || `Photo ${i + 1}`, thumb: sized(160), mid: sized(800), set: `${sized(480)} 480w, ${sized(800)} 800w, ${sized(1200)} 1200w`, big: sized(1600) };
    })
    .filter(Boolean);
}

function readStored() {
  try {
    return JSON.parse(localStorage.getItem("ItemData")) || {};
  } catch {
    return {};
  }
}

/* ---------- data ---------- */

function useProduct(slugName) {
  const [state, setState] = useState({ status: "loading", items: [], brand: "" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    const stored = readStored();
    const name = slugName || stored?.row?.item_name || "";
    if (!name) {
      setState({ status: "missing", items: [], brand: "" });
      return undefined;
    }
    setState((s) => ({ ...s, status: "loading" }));
    (async () => {
      let brand = String(stored?.brand || "").trim();
      if (!brand || !name.toUpperCase().startsWith(brand.toUpperCase())) {
        const one = await erpGql(ITEM_QUERY, { value: name });
        const hit = (one?.Items?.edges ?? []).map((e) => e.node).find((n) => n.item_name === name);
        brand = String(hit?.brand__name || "").trim();
        if (!brand) return { items: hit ? [hit] : [], brand: "" };
      }
      const all = await erpGql(ITEM_QUERY, { value: `${brand}%` });
      const items = (all?.Items?.edges ?? []).map((e) => e.node).filter((n) => n.brand__name === brand);
      return { items, brand };
    })()
      .then(({ items, brand }) => {
        if (!live) return;
        setState({ status: items.length ? "ready" : "missing", items, brand, name });
      })
      .catch((e) => {
        console.error("Product page read failed:", e);
        if (live) setState({ status: "error", items: [], brand: "" });
      });
    return () => {
      live = false;
    };
  }, [slugName, round]);
  const retry = useCallback(() => setRound((r) => r + 1), []);
  return { ...state, retry };
}

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver((es) => setW(es[0]?.contentRect?.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/* ---------- small parts ---------- */

const ICONS = {
  back: "M15 18l-6-6 6-6",
  flask: "M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9V3M7 15h10",
  star: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7L12 3Z",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  steth: "M5 3v6a5 5 0 0 0 10 0V3M10 14v2a5 5 0 0 0 10 0v-1M20 15a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  user: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  chart: "M3 3v18h18M7 15l4-4 3 3 5-6",
  box: "M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8",
  doc: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6ZM14 3v6h6M8 13h8M8 17h5",
  close: "M18 6 6 18M6 6l12 12",
  left: "M15 18l-6-6 6-6",
  right: "M9 6l6 6-6 6",
  up: "M12 19V5M5 12l7-7 7 7",
  down: "M12 5v14M19 12l-7 7-7-7",
  bulb: "M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z",
  tag: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8ZM7.5 7.5h.01",
  zoom: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4M11 8v6M8 11h6",
};
function Ico({ d, size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[d]} />
    </svg>
  );
}

function Panel({ icon, title, aside, span, children }) {
  return (
    <section className={`pd-panel${span ? " pd-span" : ""}`}>
      <header className="pd-ph">
        <span className="pd-pi"><Ico d={icon} /></span>
        <h2>{title}</h2>
        {aside ? <span className="pd-aside">{aside}</span> : null}
      </header>
      {children}
    </section>
  );
}

/**
 * The product's photos: one large stage (the whole pack, never cropped) that
 * swipes on a phone and has arrows on desktop, the photo's name and a count,
 * and thumbnails under it. A tap opens the photo full size. Photos that fail
 * to load are dropped; with none left the stage says so instead.
 */
function Media({ list, tone, onZoom }) {
  const [bad, setBad] = useState(() => new Set());
  const [seen, setSeen] = useState(() => new Set());
  const [at, setAt] = useState(0);
  const track = useRef(null);
  const thumbs = useRef(null);
  const ok = list.filter((p) => !bad.has(p.key));
  const n = ok.length;
  const idx = Math.min(at, Math.max(0, n - 1));
  const drop = (key) => setBad((s) => new Set(s).add(key));
  const go = (k) => {
    const el = track.current;
    if (!el || !n) return;
    const next = (k + n) % n;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setAt(next);
  };
  const onScroll = () => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const k = Math.round(el.scrollLeft / el.clientWidth);
    if (k !== idx) setAt(k);
  };
  useEffect(() => {
    const row = thumbs.current;
    const t = row?.children?.[idx];
    if (row && t) row.scrollTo({ left: t.offsetLeft - (row.clientWidth - t.clientWidth) / 2, behavior: "smooth" });
  }, [idx]);

  if (!n) {
    return (
      <div className="pd-media pd-media--none" style={{ background: `linear-gradient(160deg, ${tone.bg}, #f6f9fe)` }}>
        <span style={{ color: tone.fg }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
            <path d="m8.5 8.5 7 7" />
          </svg>
        </span>
        <p>No product photo yet</p>
      </div>
    );
  }
  const cur = ok[idx];
  return (
    <div className="pd-media">
      <div className="pd-stage">
        <div className="pd-track" ref={track} onScroll={onScroll} aria-label="Product photos" aria-roledescription="carousel">
          {ok.map((p, k) => (
            <button
              key={p.key}
              type="button"
              className="pd-slide"
              onClick={() => onZoom(ok, k)}
              aria-label={`${p.label}, open full size`}
              tabIndex={k === idx ? 0 : -1}
            >
              {!seen.has(p.key) ? <span className="pd-sk pd-slide-sk" aria-hidden="true" /> : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.mid}
                srcSet={p.set}
                sizes="(min-width: 1080px) 330px, 100vw"
                alt={p.label}
                loading={k === 0 ? "eager" : "lazy"}
                draggable={false}
                onLoad={() => setSeen((s) => new Set(s).add(p.key))}
                onError={() => drop(p.key)}
              />
            </button>
          ))}
        </div>
        <span className="pd-cap">{cur?.label}</span>
        {n > 1 ? (
          <>
            <span className="pd-count">{idx + 1} / {n}</span>
            <button type="button" className="pd-nav pd-nav--l" onClick={() => go(idx - 1)} aria-label="Previous photo"><Ico d="left" size={18} /></button>
            <button type="button" className="pd-nav pd-nav--r" onClick={() => go(idx + 1)} aria-label="Next photo"><Ico d="right" size={18} /></button>
          </>
        ) : null}
        <span className="pd-zoom" aria-hidden="true"><Ico d="zoom" size={14} /></span>
      </div>
      {n > 1 ? (
        <div className="pd-thumbs" ref={thumbs}>
          {ok.map((p, k) => (
            <button key={p.key} type="button" className="pd-th" aria-pressed={k === idx} onClick={() => go(k)} title={p.label}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb} alt="" loading="lazy" onError={() => drop(p.key)} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Lightbox({ view, onClose }) {
  const [i, setI] = useState(view?.index ?? 0);
  const touchX = useRef(null);
  const list = view?.list ?? [];
  const n = list.length;
  /* Back / Escape close the viewer, not the page: without a layer the app's
     base guard reads Escape on a fresh tab as "go home". */
  useBackLayer(true, () => onClose(), "product-photo");
  useEffect(() => {
    const onKey = (e) => {
      /* Cancelled, or the page's own close watcher — back the moment this
         viewer lets go — takes the same Escape as "go home". */
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if (e.key === "ArrowRight") setI((x) => (x + 1) % n);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [n, onClose]);
  const p = list[i];
  if (!p) return null;
  return (
    <div
      className="pd-lb"
      role="dialog"
      aria-modal="true"
      aria-label={p.label}
      onClick={onClose}
      onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={(e) => {
        const x0 = touchX.current;
        const x1 = e.changedTouches[0]?.clientX;
        touchX.current = null;
        if (x0 == null || x1 == null || n < 2 || Math.abs(x1 - x0) < 40) return;
        setI((x) => (x + (x1 < x0 ? 1 : -1) + n) % n);
      }}
    >
      <figure onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.big} alt={p.label} />
        <figcaption>{p.label}{n > 1 ? ` · ${i + 1} of ${n}` : ""}</figcaption>
      </figure>
      <button type="button" className="pd-lbx" onClick={onClose} aria-label="Close"><Ico d="close" size={20} /></button>
      {n > 1 ? (
        <>
          <button type="button" className="pd-lbn pd-lbn--l" onClick={(e) => { e.stopPropagation(); setI((i - 1 + n) % n); }} aria-label="Previous photo"><Ico d="left" size={20} /></button>
          <button type="button" className="pd-lbn pd-lbn--r" onClick={(e) => { e.stopPropagation(); setI((i + 1) % n); }} aria-label="Next photo"><Ico d="right" size={20} /></button>
        </>
      ) : null}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="pd-layout" aria-busy="true">
      <aside className="pd-side">
        <div className="pd-card">
          <div className="pd-hd">
            <span className="pd-av pd-sk" />
            <div className="pd-id">
              <span className="pd-sk" style={{ width: "70%", height: 18 }} />
              <span className="pd-sk" style={{ width: "50%", height: 20, borderRadius: 999 }} />
            </div>
          </div>
          <div className="pd-cbody">
            <span className="pd-sk" style={{ width: "100%", height: 56 }} />
            <span className="pd-sk" style={{ width: "100%", height: 36, marginTop: 10 }} />
          </div>
        </div>
      </aside>
      <div className="pd-main">
        <div className="pd-grid">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className={`pd-panel${k === 0 ? " pd-span" : ""}`}>
              <span className="pd-sk" style={{ width: "40%", height: 14 }} />
              <span className="pd-sk" style={{ width: "100%", height: 70, marginTop: 12 }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- the page ---------- */

export default function ProductPage() {
  const router = useRouter();
  const raw = Array.isArray(router.query.slug) ? router.query.slug[0] : router.query.slug;
  const slugName = raw && raw !== "[slug]" ? String(raw) : "";
  const { status, items, brand, retry } = useProduct(router.isReady ? slugName : null);
  const [ref, width] = useWidth();
  const phone = width > 0 && width < 720;
  const [tab, setTab] = useState("overview");
  // Stock from the reader's own divisions' warehouses only (head office: all).
  const scope = useStockScope();
  const [lightbox, setLightbox] = useState(null);

  const variants = useMemo(
    () =>
      items
        .map((row) => ({ row, label: variantLabel(row.item_name, brand) || row.item_name }))
        .sort((a, b) => compareVariantSortKeys(parseVariantSortKey(a.label), parseVariantSortKey(b.label))),
    [items, brand],
  );
  const [picked, setPicked] = useState("");
  const wanted = picked || slugName || readStoredName();
  const cur = (variants.find((v) => v.row.item_name === wanted) ?? variants[0])?.row;

  const pick = (itemName) => {
    setPicked(itemName);
    try {
      localStorage.setItem("ItemData", JSON.stringify({ brand, variant: null, row: { item_name: itemName } }));
    } catch {
      /* private mode */
    }
    router.replace(`/product_item/${encodeURIComponent(itemName)}`, undefined, { shallow: true, scroll: false });
  };

  const d = useMemo(() => {
    if (!cur) return null;
    const levels = (cur.batchs ?? []).flatMap((b) => {
      let v = b?.batch_stock_levels;
      if (typeof v === "string") {
        try {
          v = JSON.parse(v);
        } catch {
          v = [];
        }
      }
      return Array.isArray(v) ? v : [];
    });
    const warehouses = warehousesFrom(levels, scope);
    const total = warehouses.reduce((s, w) => s + w.qty, 0);
    const box = num(cur.fsl_box);
    const packing = num(cur.fsl_packing);
    const market = amount(cur.whg_market_size);
    const top5 = amount(cur.custom_top_5_market_shares);
    const comps = (cur.kly_market_share_table ?? [])
      .map((r) => ({ brand: String(r.brands || "").trim(), company: String(r.company || "").trim(), a: num(r.mat_24), b: num(r.mat_25) }))
      .filter((r) => r.brand || r.company)
      .sort((x, y) => (y.b ?? 0) - (x.b ?? 0));
    const claimLines = String(cur.whg_label_claim ?? "")
      .split(/\r?\n/)
      .map((l) => l.replace(/[ \t]{2,}/g, " ").replace(/[.…]{3,}/g, " … ").trim())
      .filter(Boolean);
    return {
      comp: cleanComp(cur.whg_composition),
      classes: bullets(cur.custom_therapeutic_class),
      benefits: bullets(cur.kly_key_cinical_benf),
      dose: sections(cur.kly_dose),
      doctors: bullets(cur.kly_target_doc),
      patients: bullets(cur.kly_patient_profile),
      advantage: String(cur.whg_advantages ?? "").trim(),
      mech: (cur.kly_mechanism_table ?? [])
        .map((m) => {
          const lines = bullets(m.content);
          const first = String(m.content ?? "").trim().split(/\r?\n/)[0] ?? "";
          const titled = first && !/^[•\-–·*]/.test(first.trim());
          return { title: titled ? lines[0] : "", items: titled ? lines.slice(1) : lines, type: String(m.mechanism_type || "").trim() };
        })
        .filter((m) => m.title || m.items.length),
      market,
      top5,
      share: market && top5 && market.n ? Math.min(100, (top5.n / market.n) * 100) : null,
      comps,
      compMax: comps.reduce((m, r) => Math.max(m, r.b ?? 0, r.a ?? 0), 0),
      warehouses,
      total,
      st: stockOf(total),
      // fsl_box is units in one strip (10, 14, 15…), fsl_packing strips in a box.
      strip: stripLabel(box),
      prices: cur.custom_price_table ?? [],
      claimCaption: claimLines.length > 1 && /:\s*$/.test(claimLines[0]) ? claimLines[0].replace(/:\s*$/, "") : "",
      claim: claimLines.length > 1 && /:\s*$/.test(claimLines[0]) ? claimLines.slice(1) : claimLines,
      supply: [
        ["Strip", stripLabel(box)],
        ["Box", packing ? `${int(packing)} strips` : ""],
        ["Stock unit", titleCase(cur.stock_uom__name)],
        ["MOQ", num(cur.whg_standard_moq) ? int(cur.whg_standard_moq) : ""],
        ["Lead time", num(cur.whg_lead_time_to_manufacture) ? `${int(cur.whg_lead_time_to_manufacture)} days` : ""],
        ["Manufacturer", String(cur.whg_preferred_manufacturer__name || "").trim()],
        ["GST", String(cur.custom_current_tax__name || "").replace(/\s*-\s*[A-Z]{2,5}$/, "").replace(/^GST\s*/i, "").trim()],
        ["HSN", String(cur.gst_hsn_code?.hsn_code || cur.gst_hsn_code || "").trim()],
      ].filter(([, v]) => v),
      photos: photos(cur.custom_product_urls),
    };
  }, [cur, scope]);

  const tone = toneFor(brand || cur?.item_name || "");

  let body;
  if (status === "loading" || !router.isReady || !scope.ready) body = <Skeleton />;
  else if (status === "error")
    body = (
      <div className="pd-state">
        <p>Couldn&apos;t load this product.</p>
        <button type="button" onClick={retry}>Try again</button>
      </div>
    );
  else if (status === "missing" || !cur || !d)
    body = (
      <div className="pd-state">
        <p>Product not found.</p>
        <Link href="/product">Back to products</Link>
      </div>
    );
  else {
    const has = {
      benefits: d.benefits.length > 0,
      mech: d.mech.length > 0,
      dose: d.dose.length > 0,
      doctors: d.doctors.length > 0 || !!d.advantage,
      patients: d.patients.length > 0,
      market: !!(d.market || d.top5 || d.comps.length),
      claim: d.claim.length > 0 || d.supply.length > 0,
    };
    const tabsOn = TABS.filter(
      (t) =>
        (t.id === "overview" && (has.benefits || has.doctors || has.patients)) ||
        (t.id === "clinical" && (has.mech || has.dose || has.claim)) ||
        (t.id === "market" && has.market) ||
        t.id === "stock",
    );
    const activeTab = tabsOn.some((t) => t.id === tab) ? tab : tabsOn[0]?.id;
    const show = (group) => !phone || group === activeTab;

    body = (
      <div className="pd-layout">
        <aside className="pd-side">
          <div className="pd-card">
            <div className="pd-hd" style={{ background: `linear-gradient(180deg, ${tone.bg}, #fff)` }}>
              <ProductMark
                name={cur.item_name}
                init={initials(brand || cur.item_name)}
                className="pd-av"
                style={{ background: `linear-gradient(145deg, ${tone.bg}, #fff)`, color: tone.fg }}
              />
              <div className="pd-id">
                <h1>{cur.item_name}</h1>
                <div className="pd-pills">
                  <span className="pd-pl pd-pl--brand" style={{ color: tone.fg }}><i aria-hidden="true" />{brand}</span>
                  <span className={`pd-pl pd-st--${d.st}`}>{STOCK_LABEL[d.st]}</span>
                  {d.strip ? <span className="pd-pl pd-pl--class" title={`${d.strip.slice(2)} per strip`}>Strip {d.strip}</span> : null}
                  {d.classes.map((c) => (
                    <span key={c} className="pd-pl pd-pl--class" title={c}>{c}</span>
                  ))}
                </div>
              </div>
            </div>
            <div className="pd-cbody">
              <Media key={cur.item_name} list={d.photos} tone={tone} onZoom={(list, index) => setLightbox({ list, index })} />
              {d.comp ? (
                <p className="pd-comp"><Ico d="flask" size={13} />{d.comp}</p>
              ) : null}
              {variants.length > 1 ? (
                <div className="pd-vars" role="group" aria-label="Variant">
                  {variants.map((v) => (
                    <button
                      key={v.row.item_name}
                      type="button"
                      className="pd-var"
                      aria-pressed={v.row === cur}
                      onClick={() => pick(v.row.item_name)}
                      title={v.row.item_name}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="pd-prices">
                <div><span>MRP</span><b>{money(cur.custom_last_mrp)}</b>{d.strip ? <em>Strip {d.strip}</em> : null}</div>
                <div><span>PTR</span><b>{money(cur.custom_last_ptr)}</b>{pct(cur.custom_last_mrp, cur.custom_last_ptr, cur.custom_last_mrp) ? <em>Retailer {pct(cur.custom_last_mrp, cur.custom_last_ptr, cur.custom_last_mrp)}</em> : null}</div>
                <div><span>PTS</span><b>{money(cur.custom_last_pts)}</b>{pct(cur.custom_last_ptr, cur.custom_last_pts, cur.custom_last_ptr) ? <em>Stockist {pct(cur.custom_last_ptr, cur.custom_last_pts, cur.custom_last_ptr)}</em> : null}</div>
              </div>
              {d.prices.length ? (
                <div className="pd-pt">
                  <h3><Ico d="tag" size={13} />Price by batch</h3>
                  <PriceTable key={cur.item_name} rows={d.prices} />
                </div>
              ) : null}
              <div className="pd-facts">
                <div><span>Stock</span><b className={`pd-q--${d.st}`}>{int(d.total)}</b></div>
                {d.supply.filter(([k]) => k === "Stock unit" || k === "GST").map(([k, v]) => (
                  <div key={k}><span>{k === "Stock unit" ? "Unit" : k}</span><b>{v}</b></div>
                ))}
              </div>
            </div>
          </div>
        </aside>

        <div className="pd-main">
          {phone && tabsOn.length > 1 ? (
            <div className="pd-tabs" role="tablist" aria-label="Sections">
              {tabsOn.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} onClick={() => setTab(t.id)}>
                  {t.label}
                  {t.id === "stock" ? <b>{int(d.total)}</b> : null}
                </button>
              ))}
            </div>
          ) : null}
          <div className="pd-grid">
            {show("overview") && has.benefits ? (
              <Panel icon="star" title="Key clinical benefits" span>
                <ol className="pd-num">
                  {d.benefits.map((b, i) => (
                    <li key={i}><span>{String(i + 1).padStart(2, "0")}</span>{b}</li>
                  ))}
                </ol>
              </Panel>
            ) : null}
            {show("overview") && has.doctors ? (
              <Panel icon="steth" title="Target doctors">
                {d.doctors.length ? (
                  <div className="pd-chips">
                    {d.doctors.map((x) => <span key={x}>{x}</span>)}
                  </div>
                ) : null}
                {d.advantage ? (
                  <p className="pd-adv"><Ico d="bulb" size={14} /><span><b>Advantage</b>{d.advantage}</span></p>
                ) : null}
              </Panel>
            ) : null}
            {show("overview") && has.patients ? (
              <Panel icon="user" title="Patient profile">
                <ul className="pd-dots">
                  {d.patients.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </Panel>
            ) : null}
            {show("clinical") && has.mech ? (
              <Panel icon="cog" title="Mechanism of action">
                {d.mech.map((m, i) => (
                  <div key={i} className="pd-mech">
                    {m.title ? <h3>{m.title}</h3> : null}
                    {m.type ? <p className="pd-mtype">{m.type}</p> : null}
                    <ul className="pd-dots">
                      {m.items.map((x, j) => <li key={j}>{x}</li>)}
                    </ul>
                  </div>
                ))}
              </Panel>
            ) : null}
            {show("clinical") && has.dose ? (
              <Panel icon="clock" title="Dosage">
                {d.dose.map((s, i) => (
                  <div key={i} className="pd-dose">
                    {s.heading ? <h3>{s.heading}</h3> : null}
                    <ul className="pd-dots">
                      {s.items.map((x, j) => <li key={j}>{x}</li>)}
                    </ul>
                  </div>
                ))}
              </Panel>
            ) : null}
            {show("market") && has.market ? (
              <Panel icon="chart" title="Market" aside={d.comps.length ? "MAT 24 → MAT 25 · ₹ Cr" : null} span>
                {d.market || d.top5 ? (
                  <div className="pd-mk">
                    {d.market ? (
                      <div><span>Molecule market</span><b>₹{d.market.n.toLocaleString("en-IN")} <small>{d.market.unit}</small></b></div>
                    ) : null}
                    {d.top5 ? (
                      <div><span>Top 5 brands</span><b>₹{d.top5.n.toLocaleString("en-IN")} <small>{d.top5.unit}</small></b></div>
                    ) : null}
                    {d.share != null ? (
                      <div className="pd-mkshare">
                        <span>Top 5 share</span>
                        <b>{d.share.toFixed(1)}%</b>
                        <i aria-hidden="true"><i style={{ width: `${d.share}%` }} /></i>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {d.comps.length ? (
                  <ul className="pd-comps">
                    {d.comps.map((r, i) => {
                      const g = r.a && r.b != null ? ((r.b - r.a) / r.a) * 100 : null;
                      return (
                        <li key={i}>
                          <div className="pd-cn">
                            <b>{r.brand || "—"}</b>
                            <span>{r.company}</span>
                          </div>
                          <div className="pd-cv">
                            <span className="pd-cmat">{r.a ?? "—"} → <b>{r.b ?? "—"}</b></span>
                            {g != null ? (
                              <span className={`pd-g ${g >= 0 ? "pd-g--up" : "pd-g--down"}`}>
                                <Ico d={g >= 0 ? "up" : "down"} size={11} />{Math.abs(g).toFixed(1)}%
                              </span>
                            ) : null}
                          </div>
                          <i className="pd-cbar" aria-hidden="true"><i style={{ width: `${d.compMax ? ((r.b ?? 0) / d.compMax) * 100 : 0}%` }} /></i>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {d.comps.length ? <p className="pd-note">* as reported</p> : null}
              </Panel>
            ) : null}
            {show("stock") ? (
              <Panel icon="box" title="Stock by warehouse" aside={`${int(d.total)} ${String(cur.stock_uom__name || "").toLowerCase() || "units"}`}>
                <StockList key={cur.item_name} warehouses={d.warehouses} />
              </Panel>
            ) : null}
            {show("clinical") && has.claim ? (
              <Panel icon="doc" title="Label claim & supply">
                {d.claim.length ? (
                  <div className="pd-claim">
                    {d.claimCaption ? <span>{d.claimCaption}</span> : null}
                    {d.claim.map((l, i) => <p key={i}>{l}</p>)}
                  </div>
                ) : null}
                {d.supply.length ? (
                  <dl className="pd-sup">
                    {d.supply.map(([k, v]) => (
                      <div key={k}><dt>{k}</dt><dd title={v}>{v}</dd></div>
                    ))}
                  </dl>
                ) : null}
              </Panel>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="pd" data-phone={phone ? "1" : undefined}>
      <style href="elbrit-product-page" precedence="default">{CSS}</style>
      <nav className="pd-crumbs" aria-label="Breadcrumb">
        <Link href="/product" className="pd-back"><Ico d="back" size={16} />Products</Link>
        {cur ? (
          <>
            <span aria-hidden="true">/</span>
            <b>{cur.item_name}</b>
          </>
        ) : null}
      </nav>
      {body}
      {lightbox ? <Lightbox view={lightbox} onClose={() => setLightbox(null)} /> : null}
    </div>
  );
}

function readStoredName() {
  if (typeof window === "undefined") return "";
  return readStored()?.row?.item_name || "";
}

/** "CARTON BOX NEW" / "carton box new" -> "Carton box new" */
function titleCaseLabel(v) {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

function titleCase(v) {
  return String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

const CSS = `
.pd{--p:var(--brand-fill,#0958d9);--pd:var(--brand-fill-hover,#0a4cbd);--ink:var(--brand-wordmark,#172554);--mut:#64748b;--bd:#edf0f5;container:pdpage/inline-size;box-sizing:border-box;width:100%;padding:10px 16px 96px;font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.pd *,.pd *::before,.pd *::after{box-sizing:border-box}
:where(.pd) button{font:inherit}
.pd-crumbs{display:flex;align-items:center;gap:8px;min-width:0;margin:0 0 10px;font-size:13px;color:#99a1af}
.pd-crumbs>b{min-width:0;font-weight:600;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-back{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 10px 0 6px;border-radius:999px;background:#fff;border:1px solid #e5e7eb;color:var(--ink);font-weight:600;text-decoration:none;white-space:nowrap}
.pd-back:hover{border-color:#93c5fd;background:#eff6ff}
.pd-back:focus-visible{outline:2px solid var(--p);outline-offset:2px}
.pd-layout{display:flex;flex-direction:column;gap:12px}
.pd-card,.pd-panel{background:#fff;border:1px solid var(--bd);border-radius:18px;box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 18px -14px rgba(23,37,84,.25)}
.pd-card{overflow:hidden}
.pd-hd{display:flex;align-items:flex-start;gap:13px;padding:16px 16px 12px}
.pd-av{flex:none;display:grid;place-items:center;width:108px;height:52px;border-radius:14px;font-size:17px;font-weight:800;letter-spacing:.02em;box-shadow:0 10px 20px -12px rgba(23,37,84,.5),inset 0 0 0 1px rgba(23,37,84,.06)}
.pd-av.is-logo{padding:7px 9px;background:#fff;box-shadow:inset 0 0 0 1px rgba(23,37,84,.09)}
.pd-av>img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}
.pd-id{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.pd-id h1{margin:0;font-size:20px;font-weight:800;line-height:1.2;letter-spacing:-.01em;overflow-wrap:anywhere}
.pd-pills{display:flex;flex-wrap:wrap;gap:6px}
.pd-pl{display:inline-flex;align-items:center;gap:5px;max-width:100%;height:24px;padding:0 9px;border-radius:999px;font-size:11.5px;font-weight:700;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-pl--brand{background:#fff;box-shadow:inset 0 0 0 1px rgba(23,37,84,.08);letter-spacing:.04em}
.pd-pl--brand>i{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor}
.pd-pl--class{height:auto;min-height:24px;padding:4px 9px;line-height:1.3;white-space:normal;background:rgba(255,255,255,.7);color:#364153;box-shadow:inset 0 0 0 1px #dfe5ea;font-weight:600}
.pd-st--ok{background:#fff;color:#364153;box-shadow:inset 0 0 0 1px #dfe5ea}
.pd-st--ok::before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:#16a34a}
.pd-st--low{background:#fef3c7;color:#b45309}
.pd-st--out{background:#fee2e2;color:#b91c1c}
.pd-cbody{display:flex;flex-direction:column;gap:12px;padding:0 16px 16px}
.pd-comp{display:flex;gap:7px;margin:0;font-size:13px;font-weight:600;line-height:1.45;color:#364153}
.pd-comp>svg{flex:none;margin-top:2px;color:var(--p)}
.pd-vars{display:flex;flex-wrap:wrap;gap:6px}
.pd-var{display:inline-flex;align-items:center;height:30px;padding:0 13px;border-radius:999px;border:1px solid #dfe5ea;background:#fff;color:#364153;font-size:13px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .16s,border-color .16s,color .16s}
.pd-var[aria-pressed="true"]{background:#eff6ff;border-color:var(--p);color:var(--pd);box-shadow:inset 0 0 0 1px var(--p)}
.pd-var:focus-visible,.pd-tabs button:focus-visible,.pd-th:focus-visible{outline:2px solid var(--p);outline-offset:2px}
@media (hover:hover){.pd-var:hover{border-color:#93c5fd}}
.pd-prices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-radius:14px;border:1px solid #e6edf8;background:#f6f9fe}
.pd-prices>div{min-width:0;display:flex;flex-direction:column;gap:2px;padding:9px 11px}
.pd-prices>div+div{border-left:1px solid #e6edf8}
.pd-prices span{font-size:10.5px;font-weight:700;letter-spacing:.06em;color:#99a1af}
.pd-prices b{font-size:15.5px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.pd-prices em{font-style:normal;font-size:11px;font-weight:500;line-height:1.3;color:var(--mut)}
.pd-facts{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12.5px}
.pd-pt>h3{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.pd-pt>h3>svg{color:var(--p)}
.pd-facts>div{display:flex;align-items:baseline;gap:6px}
.pd-facts span{color:var(--mut)}
.pd-facts b{font-weight:700;font-variant-numeric:tabular-nums}
.pd-q--out{color:#b91c1c}
.pd-media{display:flex;flex-direction:column;gap:8px;min-width:0}
.pd-stage{position:relative;border-radius:14px;border:1px solid #e6edf8;background:#fff;overflow:hidden}
.pd-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.pd-track::-webkit-scrollbar{display:none}
.pd-slide{position:relative;flex:0 0 100%;display:grid;place-items:center;aspect-ratio:4/3;max-height:300px;padding:10px;border:0;background:#fff;scroll-snap-align:center;scroll-snap-stop:always;cursor:zoom-in}
.pd-slide img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;-webkit-user-drag:none;user-select:none}
.pd-slide-sk{position:absolute;inset:10px;border-radius:10px}
.pd-slide:focus-visible{outline:2px solid var(--p);outline-offset:-3px}
.pd-cap,.pd-count{position:absolute;bottom:8px;display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:999px;background:rgba(23,37,84,.72);color:#fff;font-size:11px;font-weight:600;pointer-events:none;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.pd-cap{left:8px;max-width:calc(100% - 80px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-count{right:8px;font-variant-numeric:tabular-nums}
.pd-zoom{position:absolute;top:8px;right:8px;display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:rgba(255,255,255,.9);color:var(--ink);box-shadow:0 1px 3px rgba(16,24,40,.15);pointer-events:none}
.pd-nav{position:absolute;top:50%;display:grid;place-items:center;width:34px;height:34px;margin-top:-17px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.94);color:var(--ink);box-shadow:0 2px 8px -2px rgba(16,24,40,.3);cursor:pointer;opacity:0;transition:opacity .18s,background .18s}
.pd-nav--l{left:8px}.pd-nav--r{right:8px}
.pd-stage:hover .pd-nav,.pd-nav:focus-visible{opacity:1}
.pd-nav:hover{background:#fff}
.pd-nav:focus-visible{outline:2px solid var(--p);outline-offset:2px}
@media (hover:none){.pd-nav{display:none}}
.pd-thumbs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px}
.pd-thumbs::-webkit-scrollbar{display:none}
.pd-th{flex:none;display:grid;place-items:center;width:52px;height:52px;padding:3px;border:1px solid #e5e7eb;border-radius:10px;background:#fff;cursor:pointer;transition:border-color .16s,box-shadow .16s,opacity .16s;opacity:.75}
.pd-th img{display:block;max-width:100%;max-height:100%;object-fit:contain}
.pd-th[aria-pressed="true"]{border-color:var(--p);box-shadow:0 0 0 1px var(--p);opacity:1}
@media (hover:hover){.pd-th:hover{opacity:1;border-color:#93c5fd}}
.pd-media--none{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:10px;height:76px;border-radius:14px;border:1px dashed #c9defc}
.pd-media--none>span{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:rgba(255,255,255,.8)}
.pd-media--none p{margin:0;font-size:12.5px;font-weight:600;color:var(--mut)}
.pd-main{min-width:0;display:flex;flex-direction:column;gap:10px}
.pd-tabs{position:sticky;top:0;z-index:5;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;padding:3px;border-radius:12px;background:rgba(229,233,238,.92);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.pd-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:34px;padding:0 6px;border:0;border-radius:9px;background:transparent;color:#4a5565;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent;transition:background .18s,color .18s}
.pd-tabs button>b{font-size:11px;font-weight:700;color:var(--mut);font-variant-numeric:tabular-nums}
.pd-tabs button[aria-selected="true"]{background:#fff;color:var(--p);box-shadow:0 1px 3px rgba(16,24,40,.12)}
.pd-tabs button[aria-selected="true"]>b{color:var(--p)}
.pd-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.pd-panel{min-width:0;padding:14px 16px 16px}
.pd-ph{display:flex;align-items:center;gap:8px;margin:0 0 12px}
.pd-ph h2{margin:0;font-size:14.5px;font-weight:800;letter-spacing:-.005em}
.pd-pi{display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:#e6f0fe;color:var(--p)}
.pd-aside{margin-left:auto;font-size:11.5px;font-weight:600;color:#99a1af;white-space:nowrap}
.pd-num{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:8px 22px}
.pd-num li{display:flex;gap:10px;font-size:13.5px;line-height:1.45}
.pd-num li>span{flex:none;min-width:20px;font-size:12px;font-weight:800;color:var(--p);font-variant-numeric:tabular-nums;line-height:1.6}
.pd-dots{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.pd-dots li{position:relative;padding-left:15px;font-size:13.5px;line-height:1.45}
.pd-dots li::before{content:"";position:absolute;left:3px;top:.6em;width:5px;height:5px;border-radius:50%;background:#60a5fa}
.pd-chips{display:flex;flex-wrap:wrap;gap:6px}
.pd-chips span{display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:999px;background:#eff6ff;border:1px solid #dbeafe;color:var(--pd);font-size:12.5px;font-weight:600}
.pd-adv{display:flex;gap:9px;margin:12px 0 0;padding:10px 12px;border-radius:12px;background:#fffbeb;border:1px solid #fef3c7;font-size:13px;line-height:1.45}
.pd-adv>svg{flex:none;margin-top:2px;color:#d97706}
.pd-adv b{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#b45309}
.pd-mech+.pd-mech,.pd-dose+.pd-dose{margin-top:12px}
.pd-mech h3,.pd-dose h3{margin:0 0 7px;font-size:13px;font-weight:700;color:var(--pd)}
.pd-mtype{margin:-3px 0 7px;font-size:12px;color:var(--mut)}
.pd-mk{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}
.pd-mk>div{min-width:0;display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;background:#f6f9fe;border:1px solid #e6edf8}
.pd-mk span{font-size:11px;font-weight:600;color:var(--mut)}
.pd-mk b{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}
.pd-mk small{font-size:12px;font-weight:700;color:var(--mut)}
.pd-mkshare{grid-column:1/-1;display:grid!important;grid-template-columns:1fr auto;align-items:center;gap:6px 10px!important}
.pd-mkshare b{font-size:15px}
.pd-mkshare>i{grid-column:1/-1;display:block;height:6px;border-radius:999px;background:#e5ebee;overflow:hidden}
.pd-mkshare>i>i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#0f87f9,#0958d9)}
.pd-comps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.pd-comps li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;padding:9px 0}
.pd-comps li+li{border-top:1px solid #f0f2f5}
.pd-cn{min-width:0;display:flex;flex-direction:column;gap:1px}
.pd-cn b{font-size:13.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-cn span{font-size:11.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-cv{display:flex;flex-direction:column;align-items:flex-end;gap:2px}
.pd-cmat{font-size:12px;color:var(--mut);font-variant-numeric:tabular-nums;white-space:nowrap}
.pd-cmat b{color:var(--ink);font-weight:700}
.pd-g{display:inline-flex;align-items:center;gap:2px;font-size:12px;font-weight:800;font-variant-numeric:tabular-nums}
.pd-g--up{color:#15803d}
.pd-g--down{color:#b91c1c}
.pd-cbar{grid-column:1/-1;display:block;height:5px;border-radius:999px;background:#eef1f4;overflow:hidden}
.pd-cbar>i{display:block;height:100%;border-radius:999px;background:#60a5fa}
.pd-note{margin:8px 0 0;font-size:11px;color:#99a1af}
.pd-claim{padding:11px 13px;border-radius:12px;background:#f6f9fe;border:1px solid #e6edf8}
.pd-claim span{display:block;margin-bottom:4px;font-size:11.5px;font-weight:600;color:var(--mut)}
.pd-claim p{margin:0;font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.pd-sup{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;margin:10px 0 0;border:1px solid #eef1f4;border-radius:12px;overflow:hidden}
.pd-sup>div{min-width:0;padding:8px 12px;border-top:1px solid #eef1f4}
.pd-sup>div:nth-child(-n+2){border-top:0}
.pd-sup>div:nth-child(2n){border-left:1px solid #eef1f4}
.pd-sup dt{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#99a1af}
.pd-sup dd{margin:2px 0 0;font-size:13px;font-weight:700;overflow-wrap:anywhere}
.pd-state{display:flex;flex-direction:column;align-items:center;gap:12px;padding:56px 16px;text-align:center}
.pd-state p{margin:0;font-size:15px;font-weight:600}
.pd-state button,.pd-state a{height:36px;display:inline-flex;align-items:center;padding:0 16px;border-radius:999px;border:1px solid #93c5fd;background:#eff6ff;color:var(--pd);font-size:13px;font-weight:600;text-decoration:none;cursor:pointer}
.pd-sk{display:block;border-radius:8px;background:linear-gradient(90deg,#eef1f4 25%,#f6f8fa 50%,#eef1f4 75%);background-size:200% 100%;animation:pdSk 1.3s linear infinite}
.pd-hd .pd-sk.pd-av{box-shadow:none}
.pd-id .pd-sk+.pd-sk{margin-top:2px}
@keyframes pdSk{to{background-position:-200% 0}}
.pd-lb{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:56px 16px;background:rgba(10,16,32,.86);animation:pdFade .18s ease both}
.pd-lb figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:10px;max-width:min(1000px,100%);max-height:100%}
.pd-lb img{display:block;max-width:100%;max-height:calc(100dvh - 140px);border-radius:12px;background:#fff;object-fit:contain}
.pd-lb figcaption{font-size:13px;color:#e5e7eb}
.pd-lbx,.pd-lbn{position:absolute;z-index:1;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:12px;background:rgba(10,16,32,.55);box-shadow:0 0 0 1px rgba(255,255,255,.18);color:#fff;cursor:pointer}
.pd-lbx:focus-visible,.pd-lbn:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}
.pd-lbx{top:12px;right:12px}
.pd-lbn{top:50%;transform:translateY(-50%)}
.pd-lbn--l{left:12px}.pd-lbn--r{right:12px}
@keyframes pdFade{from{opacity:0}}
@media (min-width:768px){.pd{padding:14px 24px 40px}}
@container pdpage (min-width:720px){
.pd-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.pd-span{grid-column:1/-1}
.pd-num{grid-template-columns:repeat(2,minmax(0,1fr))}
.pd-mk{grid-template-columns:repeat(3,minmax(0,1fr))}
.pd-mkshare{grid-column:auto}
}
@container pdpage (min-width:1080px){
.pd-layout{display:grid;grid-template-columns:360px minmax(0,1fr);gap:14px;align-items:start}
}
@media (prefers-reduced-motion:reduce){.pd-sk{animation:none}.pd-lb{animation:none}.pd-var,.pd-tabs button{transition:none}}
`;
