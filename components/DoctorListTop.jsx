import React from "react";

/**
 * DoctorListTop -- the design's search row for the Doctor List on a phone
 * (main.dc.html, `.app-search`):
 *
 *   - the "Search Doctor..." box,
 *   - the square filter button beside it, with a badge counting the sorts and
 *     filters applied.
 *
 * Neither keeps any state of its own. DoctorList hands the box the list
 * engine's search term, and the button the call that opens the list engine's
 * OWN Filter / Sort panel -- the same panel, groups, options and buttons the
 * app's "Filter / Sort" button opens. Only the button looks different.
 *
 * The app's own Download button (DoctorListDownload.jsx, its file unchanged)
 * sits in the top row right of the filter button, sized like the row's
 * buttons by DL_CSS below: 40px tall with its label from 768px, a 38px
 * square with the icon alone on a phone (as the filter button) -- there,
 * while it works, the spinning icon alone says so (font-size 0 hides its
 * "2,000 doctors…" text, which would squeeze the search box).
 */

/*
 * In @layer components, like the list's own styles, so a class set from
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
.dlt-add{position:relative;flex:none;display:grid;place-items:center;box-sizing:border-box;width:38px;height:38px;padding:0;border:0;border-radius:10px;background:#432dd7;color:#fff;font:inherit;cursor:pointer;box-shadow:0 1px 2px rgba(16,24,40,.14),0 4px 10px -6px rgba(16,24,40,.35);-webkit-tap-highlight-color:transparent;transition:background .18s,box-shadow .18s,transform .12s}
.dlt-add>svg{display:block;transform:translate(-2px,1px)}
.dlt-add:active{transform:scale(.97)}
.dlt-add:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dlt-add::after{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
.dlt-addp,.dlt-addl{display:none}
.dlt-addb{position:absolute;top:4px;right:4px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px #432dd7;display:grid;place-items:center}
.dlt-addb>svg{display:block}
.dlt-pg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.dlt-tile{position:relative;min-width:0;display:flex;align-items:center;gap:7px;padding:5px 9px 5px 5px;box-sizing:border-box;border-radius:10px;border:1px solid #e4e6f1;font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s cubic-bezier(.2,0,0,1),background .2s,border-color .2s,box-shadow .2s;animation:dltPgIn .42s cubic-bezier(.05,.7,.1,1) backwards}
.dlt-tile:active{transform:scale(.97)}
.dlt-tile:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dlt-tic{flex:none;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;animation:dltPop .4s .22s cubic-bezier(.34,1.56,.64,1) both}
.dlt-tic>svg{display:block}
.dlt-ttl{font-size:11.5px;font-weight:600;line-height:1.2;color:#1e2a5a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dlt-trk{flex:1;min-width:0;height:5px;border-radius:999px;overflow:hidden}
.dlt-fill{position:relative;overflow:hidden;display:block;width:100%;height:100%;border-radius:999px;transition:transform 1.1s cubic-bezier(.22,1,.36,1)}
.dlt-fill::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.75),transparent);transform:translateX(-100%);animation:dltShine 1.1s 1.25s cubic-bezier(.4,0,.2,1) both}
.dlt-fill[data-live="1"]::after{animation:dltLoop 3.4s 1.25s cubic-bezier(.4,0,.2,1) infinite}
.dlt-num{flex:none;display:inline-flex;align-items:center;gap:4px;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;animation:dltNum .4s .55s cubic-bezier(.05,.7,.1,1) both}
.dlt-ok{flex:none;width:13px;height:13px;border-radius:50%;background:#15803d;color:#fff;display:grid;place-items:center;animation:dltPop .36s 1.1s cubic-bezier(.34,1.56,.64,1) both}
.dlt-miss{display:inline-flex;align-items:center;gap:3px;color:#3525b8;animation:dltNum .24s cubic-bezier(.05,.7,.1,1) both}
.dlt-x{position:absolute;top:-7px;right:-7px;width:18px;height:18px;box-sizing:border-box;border-radius:50%;background:#432dd7;border:2px solid #fff;color:#fff;display:grid;place-items:center;box-shadow:0 2px 6px -2px rgba(67,45,215,.7);animation:dltPop .3s cubic-bezier(.34,1.56,.64,1) both}
@keyframes dltPgIn{from{opacity:0;transform:translateY(10px)}}
@keyframes dltPop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.15);opacity:1}100%{transform:none}}
@keyframes dltNum{from{opacity:0;transform:translateY(4px)}}
@keyframes dltShine{to{transform:translateX(100%)}}
@keyframes dltLoop{0%{transform:translateX(-100%)}32%,100%{transform:translateX(100%)}}
.dlt-vrow{display:flex;flex-direction:row-reverse;align-items:center;justify-content:space-between;gap:8px;margin:-2px 5px 8px}
.dlt-vrow>.dlt-sel:only-child{margin-right:auto}
.dlt-seg{display:inline-flex;align-items:center;gap:0;height:30px;box-sizing:border-box;padding:0;border-radius:999px;background:#fff;border:1px solid #e5e7eb}
.dlt-segb{position:relative;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 11px 0 9px;border:0;border-radius:999px;font:inherit;font-size:12px;font-weight:600;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .2s,color .2s,box-shadow .2s,transform .12s}
.dlt-segb::after{content:"";position:absolute;left:0;right:0;top:-5px;bottom:-13px}
.dlt-sel{position:relative;flex:none;display:inline-flex;align-items:center;gap:5px;height:30px;box-sizing:border-box;padding:0 12px 0 10px;border:1px solid #e0e7ff;border-radius:999px;background:#eef2ff;font:inherit;font-size:12px;font-weight:600;line-height:1;color:#432dd7;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .2s,color .2s,border-color .2s,transform .12s}
.dlt-sel::after{content:"";position:absolute;left:0;right:0;top:-8px;bottom:-8px}
.dlt-sel[aria-pressed="true"]{background:#432dd7;border-color:#432dd7;color:#fff}
.dlt-vrow>.dlt-seg{flex:none}
.dlt-dl{flex:none;display:inline-flex;align-items:center}
.dlt-note{position:relative;flex:1;min-width:0;display:flex;align-items:center;gap:5px;margin:0;font-size:12.5px;font-weight:500;line-height:30px;color:#6a7282}
.dlt-note>svg{flex:none;display:block}
.dlt-nt{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dlt-ni{position:relative;flex:none;display:grid;place-items:center;width:20px;height:20px;margin:0 -1px 0 -3px;padding:0;border:0;border-radius:50%;background:none;color:#6a7282;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:color .16s}
.dlt-ni>svg{display:block}
.dlt-ni::after{content:"";position:absolute;left:50%;top:50%;width:40px;height:40px;transform:translate(-50%,-50%)}
.dlt-ni[aria-expanded="true"]{color:#432dd7}
.dlt-ni:focus-visible{outline:2px solid #432dd7;outline-offset:1px}
.dlt-tip{position:absolute;left:-6px;top:calc(100% + 2px);z-index:30;width:max-content;max-width:min(280px,calc(100vw - 32px));box-sizing:border-box;padding:8px 11px;border-radius:10px;background:#1e2a5a;color:#fff;font-size:12.5px;font-weight:500;line-height:1.4;white-space:normal;box-shadow:0 12px 28px -12px rgba(16,24,40,.55);animation:dltTip .16s cubic-bezier(.2,0,0,1) both}
.dlt-tip::before{content:"";position:absolute;left:11px;top:-5px;border:5px solid transparent;border-top:0;border-bottom-color:#1e2a5a}
@keyframes dltTip{from{opacity:0;transform:translateY(-3px)}}
.dlt-segb:active,.dlt-sel:active{transform:scale(.97)}
.dlt-segb:focus-visible,.dlt-sel:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dlt-segb>svg,.dlt-sel>svg{display:block;flex:none}
@media (hover:hover){.dlt-tile:hover{border-color:#c7d2fe!important;background:#fafaff!important;transform:translateY(-1px);box-shadow:0 8px 16px -10px rgba(30,42,90,.35)!important}.dlt-tile:hover:active{transform:scale(.97)}}
@media (hover:hover) and (min-width:768px){.dlt-f:hover{border-color:#c7d2fe;background:#f8f9ff}}
@media (min-width:768px){
.dlt-add{width:auto;height:40px;padding:0 16px 0 10px;display:inline-flex;align-items:center;gap:9px;box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 1px 2px rgba(16,24,40,.12)}
.dlt-add>svg,.dlt-addb{display:none}
.dlt-addp{display:grid;place-items:center;width:20px;height:20px;border-radius:6px;background:rgba(255,255,255,.18);transition:transform .25s cubic-bezier(.22,1,.36,1)}
.dlt-addl{display:inline;font-size:14px;font-weight:600;line-height:1;letter-spacing:-.005em;white-space:nowrap}
.dlt-add:active{transform:scale(.98)}
.dlt-pg{max-width:640px;margin-top:12px}
.dlt-vrow{margin:12px 0 8px}
}
@media (hover:hover) and (min-width:768px){.dlt-add:hover{background:#3b27c4;box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 6px 14px -6px rgba(67,45,215,.55)}.dlt-add:hover .dlt-addp{transform:rotate(90deg)}}
@media (max-width:767px){
.dlt{margin:-7px -7px 7px;padding:10px 12px 8px;border-bottom:0}
.dlt-box{height:44px;margin:-3px 0;padding:0 12px;gap:8px;border-top:3px solid transparent;border-bottom:3px solid transparent;border-radius:10px / 13px;background-clip:padding-box}
.dlt-box>svg{width:16px;height:16px}
.dlt-in{font-size:16px}
.dlt-f{width:38px;height:38px}
.dlt-f::after{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
.dlt>.dl-chips{margin:16px 0 0}
}
@keyframes dltSpin{to{transform:rotate(360deg)}}
.dlt-spin{animation:dltSpin .8s linear infinite}
.dlt-press{transition:transform .12s}.dlt-press:active{transform:scale(.97)}.dlt-press:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.dlt-spin{animation-duration:2.4s}.dlt-press:active{transform:none}}
@media (prefers-reduced-motion:reduce){.dlt-tip{animation:none}}
@media (prefers-reduced-motion:reduce){.dlt-f,.dlt-add,.dlt-tile,.dlt-fill,.dlt-segb,.dlt-sel{transition:none}.dlt-f:active,.dlt-add:active,.dlt-tile:active,.dlt-segb:active,.dlt-sel:active,.dlt-tile:hover{transform:none}.dlt-tile,.dlt-tic,.dlt-num,.dlt-ok,.dlt-miss,.dlt-x{animation:none}.dlt-fill::after{display:none}}
}
`;

/*
 * The Download button's size in the top bar. Outside any layer, so it beats the
 * button's own Tailwind classes; !important only against its inline height.
 * Its look (white, grey border, grey icon, red when it failed) is its own.
 */
const DL_CSS = `
.dlt-dl button{box-sizing:border-box;height:40px!important;gap:8px;padding:0 14px 0 12px;border-radius:10px;font-size:14px;box-shadow:0 1px 2px rgba(16,24,40,.06);transition:background .18s,transform .12s}
.dlt-dl button>i{font-size:14px}
.dlt-dl button:active{transform:scale(.97)}
.dlt-dl button:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
@media (max-width:767px){
.dlt-dl button{width:38px;height:38px!important;padding:0;justify-content:center;font-size:0}
.dlt-dl button>i{font-size:16px}
.dlt-dl button>span{display:none}
}
@media (prefers-reduced-motion:reduce){.dlt-dl button{transition:none}.dlt-dl button:active{transform:none}}
`;

export function TopStyles() {
  return (
    <>
      <style href="elbrit-doctor-list-top" precedence="default">{TOP_CSS}</style>
      <style href="elbrit-doctor-list-top-dl" precedence="default">{DL_CSS}</style>
    </>
  );
}

const FILTER_ICON = "M4 6h16M7 12h10M10 18h4";

/**
 * The design's search row: the search box and, beside it, the square filter
 * button with the number of sorts and filters applied. `onOpenFilter` opens
 * the list engine's Filter / Sort panel; without it (a list with no panel)
 * there is no button. `children` (the speciality chips) follow underneath,
 * as in the design.
 */
export function TopBar({ term, onTerm, applied, onOpenFilter, onAddDoctor, download, tiles, children }) {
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
        {onOpenFilter ? (
          <button
            type="button"
            onClick={onOpenFilter}
            aria-haspopup="dialog"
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
        ) : null}
        {download ? <span className="dlt-dl">{download}</span> : null}
        {onAddDoctor ? <AddDoctorButton onClick={onAddDoctor} /> : null}
      </div>
      {tiles}
      {children}
    </section>
  );
}

/**
 * The design's violet "Add doctor" button (`.dr-addsq`): on a phone a square
 * with a stethoscope and a small "+" badge; from 768px a labelled button.
 */
function AddDoctorButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label="Add doctor" title="Add doctor" className="dlt-add">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 3v5a4 4 0 0 0 8 0V3M9 12v2.5a4.5 4.5 0 0 0 9 0V13" />
        <circle cx="18" cy="11" r="2" />
      </svg>
      <span className="dlt-addp" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" style={{ display: "block" }}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </span>
      <span className="dlt-addl">Add doctor</span>
      <span aria-hidden="true" className="dlt-addb">
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#432dd7" strokeWidth="4" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </span>
    </button>
  );
}

const TILE_ICON = {
  pl: "M4 21V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14M2 21h20M12 9v6M9 12h6",
  vc: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM7 10h5M7 14h10",
};

/**
 * The design's "Profile progress" tiles (`.pg-tiles`), its own values.
 * `rows`: [{ k, title, have, n, what }] -- `have` / `n` null while ERP's
 * numbers are on their way (the tile is drawn, its bar empty, no number).
 * `gap`: the tile tapped on ("" for none). `onTap(row)`.
 */
export function ProgressTiles({ rows, gap, onTap }) {
  // The bars grow from empty once the tiles are on screen (the design's boot).
  const [boot, setBoot] = React.useState(false);
  React.useEffect(() => {
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setBoot(true));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, []);
  const on = rows.find((r) => r.k === gap);
  const shownMiss = on && on.n != null && on.have != null ? on.n - on.have : null;
  return (
    <div role="group" aria-label="Profile progress" className="dlt-pg">
      {rows.map((r) => {
        const isOn = r.k === gap;
        const known = r.n != null && r.have != null;
        const miss = known ? Math.max(0, r.n - r.have) : null;
        const p = known && r.n ? (r.have / r.n) * 100 : 0;
        const done = known && r.n > 0 && miss === 0;
        const aria = known
          ? `${r.title}: ${r.have} of ${r.n} doctors. ${isOn ? "Tap to show all doctors" : miss ? `Tap to show the ${miss} missing` : "All done"}`
          : `${r.title}. ${isOn ? "Tap to show all doctors" : "Tap to show the doctors missing it"}`;
        return (
          <button
            key={r.k}
            type="button"
            onClick={() => onTap(r)}
            aria-pressed={isOn}
            aria-label={aria}
            className="dlt-tile"
            style={{
              animationDelay: r.k === "pl" ? "60ms" : "130ms",
              background: isOn ? "#f1f1ff" : "linear-gradient(180deg,#ffffff,#f7f7ff)",
              borderColor: isOn ? "#432dd7" : "#e4e6f1",
              boxShadow: isOn ? "0 0 0 3px rgba(67,45,215,.12)" : "0 1px 2px rgba(30,42,90,.06)",
            }}
          >
            <span
              aria-hidden="true"
              className="dlt-tic"
              style={{
                background: isOn ? "linear-gradient(145deg,#6d5df6,#432dd7)" : "linear-gradient(145deg,#f3f2ff,#e4e2fd)",
                color: isOn ? "#fff" : "#432dd7",
                boxShadow: isOn
                  ? "inset 0 1px 0 rgba(255,255,255,.25),0 4px 8px -4px rgba(67,45,215,.7)"
                  : "inset 0 0 0 1px rgba(67,45,215,.08)",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d={TILE_ICON[r.k]} />
              </svg>
            </span>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
              <span className="dlt-ttl">{r.title}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 16 }}>
                <span aria-hidden="true" className="dlt-trk" style={{ background: isOn ? "#dcd9fb" : "#e9ebf5" }}>
                  {known ? (
                    <span
                      className="dlt-fill"
                      data-live={miss && r.n ? "1" : "0"}
                      style={{
                        background: miss ? "linear-gradient(90deg,#8b7cf8,#432dd7)" : "linear-gradient(90deg,#34d399,#15803d)",
                        transform: `translateX(-${(100 - (boot ? p : 0)).toFixed(1)}%)`,
                      }}
                    />
                  ) : null}
                </span>
                {known || isOn ? (
                  <span className="dlt-num">
                    {done ? (
                      <span aria-hidden="true" className="dlt-ok">
                        <svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m5 12.5 4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                    ) : null}
                    {!isOn ? (
                      <span>
                        <span style={{ fontSize: 12, fontWeight: 800, color: miss ? "#1e2a5a" : "#15803d" }}>{formatNum(r.have)}</span>
                        <span style={{ fontSize: 11, fontWeight: 600, color: "#6a7282" }}>/{formatNum(r.n)}</span>
                      </span>
                    ) : (
                      <span className="dlt-miss">
                        {miss != null ? (
                          <span style={{ display: "inline-grid", placeItems: "center", minWidth: 16, height: 14, padding: "0 4px", boxSizing: "border-box", borderRadius: 999, background: "#432dd7", color: "#fff", fontSize: 10.5, fontWeight: 700, lineHeight: 1 }}>
                            {formatNum(miss)}
                          </span>
                        ) : null}
                        <span style={{ fontSize: 11, fontWeight: 600, lineHeight: 1 }}>missing</span>
                      </span>
                    )}
                  </span>
                ) : null}
              </span>
            </span>
            {isOn ? (
              <span aria-hidden="true" className="dlt-x">
                <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </span>
            ) : null}
          </button>
        );
      })}
      <span aria-live="polite" className="sr-only">
        {on ? `Showing ${shownMiss != null ? `${shownMiss} ` : ""}doctors without ${on.what}` : "Showing all doctors"}
      </span>
    </div>
  );
}

/** 33109 -> "33,109", as the list's own counts are written. */
function formatNum(n) {
  return Number.isFinite(n) ? n.toLocaleString("en-IN") : "";
}

/**
 * The design's row under the chips: "Select" on the left (list only), the
 * "List | Map" switch on the right. In the Map view, where Select is not
 * shown, `note` (MapCapNote) takes the room on the left.
 */
// onView null: no List | Map switch. onToggleSelect null: no Select button.
export function ViewRow({ view, onView, selecting, onToggleSelect, note }) {
  const seg = (on) => ({
    background: on ? "#1e2a5a" : "transparent",
    color: on ? "#fff" : "#4a5565",
    boxShadow: on ? "0 2px 6px -2px rgba(30,42,90,.55)" : "none",
  });
  return (
    <div className="dlt-vrow">
      {onView ? (
      <div role="group" aria-label="View doctors as" className="dlt-seg">
        <button type="button" aria-pressed={view === "list"} onClick={() => onView("list")} className="dlt-segb" style={seg(view === "list")}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
          </svg>
          List
        </button>
        <button type="button" aria-pressed={view === "map"} onClick={() => onView("map")} className="dlt-segb" style={seg(view === "map")}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          Map
        </button>
      </div>
      ) : null}
      {view === "list" && onToggleSelect ? (
        <button type="button" onClick={onToggleSelect} aria-pressed={Boolean(selecting)} className="dlt-sel">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
            <path d="m8 12.5 3 3 5-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {selecting ? "Done" : "Select"}
        </button>
      ) : null}
      {view === "map" && note ? note : null}
    </div>
  );
}

/* ------------------------------------------------------------ map states */

// The map box's own look (DoctorMapView), so the box does not jump when the
// map arrives in it.
const MAP_BOX = {
  position: "relative",
  display: "grid",
  placeItems: "center",
  alignContent: "center",
  gap: 10,
  height: "max(300px, calc(100dvh - 362px - env(safe-area-inset-bottom)))",
  padding: 24,
  boxSizing: "border-box",
  borderRadius: 16,
  border: "1px solid #e3e6ee",
  background: "#e8ecf2",
  textAlign: "center",
};

// A wide list's map (side list and map together) is never under this, and
// reaches down to the foot of the screen, as DoctorMapView's does.
const WIDE_MIN_HEIGHT = 560;

/** The box's ref and its height when `on` (null until measured, and when off). */
function useWideHeight(on) {
  const ref = React.useRef(null);
  const [height, setHeight] = React.useState(null);
  React.useLayoutEffect(() => {
    if (!on) return undefined;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(WIDE_MIN_HEIGHT, Math.round(window.innerHeight - 12 - top));
      setHeight((old) => (old === h ? old : h));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [on]);
  return [ref, on ? height : null];
}

/**
 * The Map view while its doctors load, when they could not be loaded, or
 * when none of them has a location. `kind` is "loading" | "error" | "empty".
 * `wide`: the list is wide enough for the side list, so the box takes the
 * side list and map's height instead of the phone map's.
 */
export function MapStatus({ kind, onRetry, wide = false }) {
  const [boxRef, wideHeight] = useWideHeight(wide);
  const box = wide ? { ...MAP_BOX, height: wideHeight ?? `max(${WIDE_MIN_HEIGHT}px, calc(100dvh - 280px))` } : MAP_BOX;
  if (kind === "loading") {
    return (
      <div ref={boxRef} role="status" aria-busy="true" style={box}>
        <svg className="dlt-spin" width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="#c7cbe0" strokeWidth="2.5" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="#432dd7" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <p style={{ margin: 0, fontSize: 13.5, fontWeight: 500, color: "#4a5565" }}>Loading doctors for the map…</p>
      </div>
    );
  }
  if (kind === "error") {
    return (
      <div ref={boxRef} role="alert" style={{ ...box, background: "#fff" }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "#1e2a5a" }}>Couldn’t load the map</p>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: "#6a7282" }}>Check your connection and try again.</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="dlt-press"
            style={{ marginTop: 4, height: 44, padding: "0 20px", border: 0, borderRadius: 12, background: "#432dd7", color: "#fff", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >
            Try again
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div ref={boxRef} role="status" style={{ ...box, background: "#fff" }}>
      <span aria-hidden="true" style={{ display: "grid", placeItems: "center", width: 48, height: 48, borderRadius: 14, background: "#eef2ff", color: "#432dd7" }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      </span>
      <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "#1e2a5a" }}>No doctor on the map</p>
      <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: "#6a7282" }}>None of these doctors has a location saved yet.</p>
    </div>
  );
}

const INFO_ICON = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8v.01" />
  </svg>
);

/**
 * How many doctors the map holds, on the List | Map row in the room Select
 * leaves (ViewRow's `note`). Always one line: it never wraps and never moves
 * the switch, and is cut with "…" when even the short form does not fit.
 *   some shown, narrow list (`narrow`): "ⓘ 1,000 of 30,293 shown"; a tap on
 *     ⓘ shows "Showing 1,000 of 30,293 — use filters to narrow"
 *   some shown, wider: "ⓘ Showing 1,000 of 30,293 — use filters to narrow"
 *   all shown: "1,000 doctors on map"
 */
export function MapCapNote({ shown, total, narrow }) {
  const [open, setOpen] = React.useState(false);
  const boxRef = React.useRef(null);
  const tipId = React.useId();
  const some = total > shown;
  const tipOn = open && some && narrow;
  React.useEffect(() => {
    if (!some || !narrow) setOpen(false);
  }, [some, narrow]);

  // The tip closes on a tap anywhere else, on Esc, and by itself.
  React.useEffect(() => {
    if (!tipOn) return undefined;
    const away = (e) => {
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const t = setTimeout(() => setOpen(false), 6000);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [tipOn]);

  if (!some) {
    return (
      <p role="status" className="dlt-note">
        <span className="dlt-nt">{`${formatNum(shown)} ${shown === 1 ? "doctor" : "doctors"} on map`}</span>
      </p>
    );
  }
  const full = `Showing ${formatNum(shown)} of ${formatNum(total)} — use filters to narrow`;
  if (!narrow) {
    return (
      <p role="status" className="dlt-note">
        {INFO_ICON}
        <span className="dlt-nt">{full}</span>
      </p>
    );
  }
  return (
    <div ref={boxRef} className="dlt-note">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="More about this count"
        aria-expanded={tipOn}
        aria-describedby={tipOn ? tipId : undefined}
        className="dlt-ni"
      >
        {INFO_ICON}
      </button>
      <span role="status" className="dlt-nt">{`${formatNum(shown)} of ${formatNum(total)} shown`}</span>
      {tipOn ? (
        <span id={tipId} role="tooltip" className="dlt-tip">
          {full}
        </span>
      ) : null}
    </div>
  );
}
