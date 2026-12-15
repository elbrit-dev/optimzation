import React, { useEffect, useId, useRef, useState } from "react";
import { Drawer } from "@/design-system";
import { PriceTable, STOCK_LABEL, StockList, extraFor, int, money, num, stockOf, stripLabel, useProductExtras } from "./ProductStock";
import ProductMark from "./ProductMark";

/**
 * ProductPeek — the product card's popup: a bottom sheet on a phone, a centred
 * 480px dialog from 768px. Built like the doctor popup (DoctorPeekDialog):
 * a header fading down from the brand's colour, its initials tile, the name
 * over its pills, a one-row figure strip, the details, and one full-width
 * action. In the product list's Elbrit blue (ProductList.jsx).
 *
 * It is handed the brand as ProductList sends it: { brand, variant, row,
 * variants } plus the card's tone and initials. The variant can be changed
 * here; "View full product page" sends the one on screen.
 *
 * Stock: ProductStock's warehouse list, each opening to its batches.
 */

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return wide;
}

const I = {
  close: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ),
  arrow: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
  tag: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8ZM7.5 7.5h.01" />
    </svg>
  ),
  flask: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9V3" />
      <path d="M7 15h10" />
    </svg>
  ),
  box: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </svg>
  ),
};

export default function ProductPeek({ open, onOpenChange, product, onOpenDetail, detailLabel = "View full product page" }) {
  const wide = useWide();
  const titleId = useId();
  const panelRef = useRef(null);
  const { brand = "", tone = { bg: "#e6f0fe", fg: "#0a4cbd" }, init = "", list = [], therapy = "" } = product ?? {};
  const [idx, setIdx] = useState(0);
  const [opening, setOpening] = useState(false);

  // A new product resets to the variant the card had on show.
  const startIdx = product?.startIdx ?? 0;
  const key = `${brand}|${startIdx}`;
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setIdx(startIdx);
  }
  useEffect(() => {
    if (!open) setOpening(false);
  }, [open]);

  const v = list[Math.min(idx, Math.max(0, list.length - 1))];
  const row = v?.row;
  const warehouses = row?.warehouses ?? [];
  const total = num(row?.total_stock) ?? 0;
  const st = stockOf(total);
  const comp = row?._comp || "";
  const tags = row?._tags ?? [];
  const extras = useProductExtras();
  const extra = extraFor(extras, row?.item_name);
  const strip = stripLabel(extra?.strip);
  const prices = extra?.prices ?? [];

  const close = () => onOpenChange?.(false);

  return (
    <Drawer.Root open={Boolean(open)} onOpenChange={(next) => { if (!next) close(); }} side={wide ? "center" : "bottom"} backName="product-peek">
      <style href="elbrit-product-peek" precedence="default">{CSS}</style>
      <Drawer.Portal>
        <Drawer.Backdrop className="bg-[rgba(17,24,39,.45)]" />
        <Drawer.Viewport>
          <Drawer.Popup
            ref={panelRef}
            aria-labelledby={titleId}
            initialFocus={panelRef}
            className="pp box-border flex max-h-[94dvh] w-full max-w-none flex-col rounded-t-[20px] bg-white shadow-[0_-20px_50px_-20px_rgba(23,37,84,.45)] outline-none md:max-h-[min(720px,calc(100dvh-48px))] md:w-[min(480px,calc(100vw-32px))] md:overflow-hidden md:rounded-2xl"
          >
            <div aria-hidden="true" className="pp-grab" style={{ background: tone.bg }}>
              <Drawer.Handle className="m-0 h-1 w-10 rounded bg-[rgba(23,37,84,.22)]" />
            </div>

            <div className="pp-hd" style={{ background: `linear-gradient(180deg, ${tone.bg}, #fff)` }}>
              <ProductMark
                name={row?.item_name}
                init={init}
                className="pp-av"
                style={{ background: `linear-gradient(145deg, ${tone.bg}, #fff)`, color: tone.fg }}
              />
              <div className="pp-id">
                <Drawer.Title render={<h2 id={titleId} className="pp-title" />}>{row?.item_name || brand || "Product"}</Drawer.Title>
                <div className="pp-pills">
                  <span className="pp-pill" style={{ color: tone.fg }}>
                    <i aria-hidden="true" />
                    {brand}
                  </span>
                  {therapy ? <span className="pp-pill pp-type">{therapy}</span> : null}
                  <span className={`pp-pill pp-st pp-st--${st}`}>{STOCK_LABEL[st]}</span>
                  {strip ? <span className="pp-pill pp-grey" title={`${strip.slice(2)} per strip`}>Strip {strip}</span> : null}
                  {list.length > 1 ? <span className="pp-pill pp-grey">{list.length} variants</span> : null}
                </div>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="pp-x">
                {I.close}
              </button>
            </div>

            <Drawer.Content className="pp-body min-h-0 flex-auto overflow-y-auto overscroll-contain [touch-action:auto]">
              {list.length > 1 ? (
                <div className="pp-vars" role="group" aria-label="Variant">
                  {list.map((x, i) => (
                    <button
                      key={`${x.label}-${i}`}
                      type="button"
                      className={`pp-var${x.row._stock === "out" ? " pp-var--out" : ""}`}
                      aria-pressed={x === v}
                      onClick={() => setIdx(i)}
                      title={x.row.item_name}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="pp-strip">
                <div><span>MRP</span><b>{money(row?.custom_last_mrp)}</b></div>
                <div><span>PTR</span><b>{money(row?.custom_last_ptr)}</b></div>
                <div><span>PTS</span><b>{money(row?.custom_last_pts)}</b></div>
              </div>

              {tags.length || comp ? (
                <section className="pp-sec">
                  <h3 className="pp-h">{I.flask}Composition</h3>
                  {tags.length ? (
                    <div className="pp-tags">
                      {tags.map((t) => (
                        <span key={t} className="pp-tag">{t}</span>
                      ))}
                    </div>
                  ) : (
                    <p className="pp-comp">{comp}</p>
                  )}
                </section>
              ) : null}

              {prices.length ? (
                <section className="pp-sec">
                  <h3 className="pp-h">
                    {I.tag}Highest sold batch list
                    <span className="pp-hn">{prices.length}</span>
                  </h3>
                  <PriceTable key={row?.item_name ?? ""} rows={prices} />
                </section>
              ) : null}

              <section className="pp-sec">
                <h3 className="pp-h">
                  {I.box}Stock by warehouse
                  <span className="pp-hn">{warehouses.length}</span>
                </h3>
                <StockList key={row?.item_name ?? ""} warehouses={warehouses} />
              </section>
              <div aria-hidden="true" className="pp-fade" />
            </Drawer.Content>

            <div className="pp-foot">
              <div className="pp-total">
                <span>Total stock</span>
                <b className={`pp-qty--${st}`}>{int(total)}</b>
              </div>
              {onOpenDetail ? (
                <button
                  type="button"
                  className="pp-cta"
                  disabled={opening}
                  aria-busy={opening || undefined}
                  onClick={() => {
                    setOpening(true);
                    onOpenDetail({ brand, variant: v?.label ?? null, row, variants: list.map((x) => x.row) });
                  }}
                >
                  {opening ? (
                    <>
                      <span aria-hidden="true" className="pp-spin" />
                      Opening…
                    </>
                  ) : (
                    <>
                      {detailLabel}
                      {I.arrow}
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const CSS = `
.pp{--pp-p:var(--brand-fill,#0958d9);--pp-pd:var(--brand-fill-hover,#0a4cbd);--pp-ink:var(--brand-wordmark,#172554);--pp-mut:#64748b;font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:var(--pp-ink);-webkit-font-smoothing:antialiased}
.pp *,.pp *::before,.pp *::after{box-sizing:border-box}
:where(.pp) button{font:inherit}
.pp-grab{flex:none;display:flex;justify-content:center;padding-top:8px;border-radius:20px 20px 0 0}
@media (min-width:768px){.pp-grab{display:none}}
.pp-hd{position:relative;flex:none;display:flex;align-items:flex-start;gap:14px;padding:12px 56px 14px 20px}
@media (min-width:768px){.pp-hd{padding-top:18px}}
.pp-av{flex:none;display:grid;place-items:center;width:116px;height:56px;border-radius:16px;font-size:18px;font-weight:800;letter-spacing:.02em;box-shadow:0 10px 20px -12px rgba(23,37,84,.5),inset 0 0 0 1px rgba(23,37,84,.06);animation:ppPop .4s cubic-bezier(.34,1.56,.64,1) both}
.pp-av.is-logo{padding:8px 10px;background:#fff;box-shadow:inset 0 0 0 1px rgba(23,37,84,.09)}
.pp-av>img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}
.pp-id{flex:1;min-width:0;display:flex;flex-direction:column;gap:9px;padding-top:2px}
.pp-title{margin:0;font-size:18px;font-weight:800;line-height:1.25;letter-spacing:-.01em;color:var(--pp-ink);overflow-wrap:anywhere}
.pp-pills{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.pp-pill{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 10px 0 9px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1px rgba(23,37,84,.08);font-size:11.5px;font-weight:700;letter-spacing:.03em;white-space:nowrap}
.pp-pill>i{width:6px;height:6px;border-radius:50%;background:currentColor}
.pp-grey{background:#f1f4f6;color:#364153;box-shadow:none}
.pp-type{background:#eff6ff;color:#0a4cbd;box-shadow:inset 0 0 0 1px #c9defc;letter-spacing:.02em}
.pp-tags{display:flex;flex-wrap:wrap;gap:6px}
.pp-tag{display:inline-flex;align-items:center;min-height:26px;padding:3px 10px;border-radius:7px;background:#f6f8fa;border:1px solid #e6eaee;color:#364153;font-size:12.5px;font-weight:600;line-height:1.3}
.pp-st--ok{color:#364153;background:#f1f4f6;box-shadow:none}
.pp-st--ok::before{content:"";width:6px;height:6px;border-radius:50%;background:#16a34a}
.pp-st--low{color:#b45309;background:#fef3c7;box-shadow:none}
.pp-st--out{color:#b91c1c;background:#fee2e2;box-shadow:none}
.pp-x{position:absolute;right:8px;top:8px;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:12px;background:transparent;color:#4a5565;cursor:pointer;transition:background .16s}
@media (min-width:768px){.pp-x{top:12px}}
.pp-x:hover{background:rgba(23,37,84,.06)}
.pp-x:focus-visible,.pp-var:focus-visible,.pp-cta:focus-visible{outline:2px solid var(--pp-p);outline-offset:2px}
.pp-body{padding:2px 20px 0}
.pp-vars{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.pp-var{display:inline-flex;align-items:center;height:30px;padding:0 13px;border-radius:999px;border:1px solid #dfe5ea;background:#fff;color:#364153;font-size:13px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .16s,border-color .16s,color .16s}
.pp-var--out{color:#9aa3af;text-decoration:line-through;text-decoration-color:rgba(185,28,28,.5)}
.pp-var[aria-pressed="true"]{background:#eff6ff;border-color:var(--pp-p);color:var(--pp-pd);box-shadow:inset 0 0 0 1px var(--pp-p)}
.pp-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-radius:14px;border:1px solid #e6edf8;background:#f6f9fe}
.pp-strip>div{min-width:0;display:flex;flex-direction:column;gap:3px;padding:9px 12px}
.pp-strip>div+div{border-left:1px solid #e6edf8}
.pp-strip span{font-size:10.5px;font-weight:700;letter-spacing:.06em;color:#99a1af}
.pp-strip b{font-size:15px;font-weight:800;color:var(--pp-ink);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pp-sec{margin-top:16px}
.pp-h{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--pp-mut)}
.pp-h>svg{color:var(--pp-p)}
.pp-hn{margin-left:auto;font-size:11.5px;font-weight:700;color:#99a1af;letter-spacing:0}
.pp-comp{margin:0;font-size:13.5px;font-weight:600;line-height:1.5;color:var(--pp-ink)}
@media (hover:hover){.pp-whb:not(:disabled):hover{background:#f7faff}}
.pp-qty--out{color:#b91c1c}
.pp-fade{position:sticky;bottom:0;z-index:2;height:16px;margin-top:4px;background:linear-gradient(180deg,rgba(255,255,255,0),#fff);pointer-events:none}
.pp-foot{flex:none;display:flex;align-items:center;gap:12px;padding:12px 20px max(16px,env(safe-area-inset-bottom));border-top:1px solid #f1f2f6;background:#fff}
.pp-total{flex:none;display:flex;flex-direction:column;gap:1px}
.pp-total>span{font-size:11px;font-weight:600;color:var(--pp-mut)}
.pp-total>b{font-size:19px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
.pp-cta{flex:1;min-width:0;display:inline-flex;align-items:center;justify-content:center;gap:8px;height:48px;padding:0 14px;border:0;border-radius:12px;background:var(--pp-p);color:#fff;font-size:15px;font-weight:600;cursor:pointer;box-shadow:0 10px 20px -12px rgba(9,88,217,.8);transition:background .18s,transform .12s}
.pp-cta:hover{background:var(--pp-pd)}
.pp-cta:active{transform:scale(.98)}
.pp-cta:disabled{cursor:wait;opacity:.75}
.pp-spin{display:block;width:14px;height:14px;border-radius:50%;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;animation:ppSpin .8s linear infinite}
@keyframes ppPop{from{opacity:0;transform:scale(.85)}}
@keyframes ppSpin{to{transform:rotate(360deg)}}
@media (max-width:380px){.pp-strip b{font-size:14px}}
@media (prefers-reduced-motion:reduce){.pp-av,.pp-spin{animation:none}.pp-cta{transition:none}}
`;
