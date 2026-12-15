/* The doctor page's floating + button (the user, 2026-12-12): replaces the
   Add doctor button in the search row. It sits in the bottom-right corner
   (above the phone's tab bar, and above the Select bar while selecting),
   slides out of view while the list is scrolled down and comes back on a
   scroll up or when the scrolling stops. Tapping it opens a small menu:
   Plan visit (the planner's own form) and Add doctor (the wizard). */

import { useEffect, useRef, useState } from "react";

const FAB_CSS = `
.dfab{position:fixed;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:22;display:flex;flex-direction:column;align-items:flex-end;gap:10px;font-family:Inter,ui-sans-serif,system-ui,sans-serif;transition:transform .7s cubic-bezier(.33,1,.68,1),opacity .55s ease,bottom .6s cubic-bezier(.33,1,.68,1)}
.dfab[data-lift="1"]{bottom:calc(182px + env(safe-area-inset-bottom))}
.dfab[data-hide="1"]{transform:translateY(calc(100% + 110px));opacity:0;pointer-events:none}
.dfab-main{display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:14px;background:#1e2a5a;color:#fff;cursor:pointer;box-shadow:0 12px 28px -10px rgba(30,42,90,.6),0 2px 6px rgba(30,42,90,.18);transition:transform .3s cubic-bezier(.33,1,.68,1),background .3s}
.dfab-main>svg{display:block;transition:transform .45s cubic-bezier(.33,1,.68,1)}
.dfab-main[aria-expanded="true"]>svg{transform:rotate(45deg)}
.dfab-main:active{transform:scale(.95)}
.dfab-main:focus-visible{outline:2px solid #432dd7;outline-offset:3px}
.dfab-menu{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.dfab-item{display:inline-flex;align-items:center;gap:9px;height:42px;padding:0 16px 0 12px;border:1px solid #e5e7eb;border-radius:999px;background:#fff;color:#1e2a5a;font:600 13.5px/1 Inter,ui-sans-serif,system-ui,sans-serif;cursor:pointer;box-shadow:0 10px 24px -12px rgba(30,42,90,.45);animation:dfabIn .45s cubic-bezier(.33,1,.68,1) both}
.dfab-item:nth-child(2){animation-delay:.09s}
.dfab-item:active{transform:scale(.97)}
.dfab-item:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dfab-ic{display:grid;place-items:center;width:28px;height:28px;border-radius:9px;background:#eef2ff;color:#4338ca}
.dfab-dim{position:fixed;inset:0;z-index:21;background:rgba(15,23,42,.12)}
@keyframes dfabIn{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}
@media (min-width:768px){
.dfab{right:28px;bottom:28px}
.dfab[data-lift="1"]{bottom:132px}
.dfab-main{width:46px;height:46px}
@media (hover:hover){.dfab-main:hover{background:#2a3875}.dfab-item:hover{background:#f8f9fb}}
}
@media (prefers-reduced-motion:reduce){.dfab,.dfab-main,.dfab-main>svg{transition:none}.dfab-item{animation:none}}
`;

/** Hides while the page (or any list inside it) scrolls down; shows on a scroll up or when it stops. */
function useHideOnScroll(paused) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (paused) {
      setHidden(false);
      return undefined;
    }
    const last = new WeakMap();
    let idle = 0;
    const onScroll = (e) => {
      const el = e.target === document ? document.scrollingElement : e.target;
      if (!el || typeof el.scrollTop !== "number") return;
      const top = el.scrollTop;
      const prev = last.get(el);
      last.set(el, top);
      if (prev == null) return;
      const d = top - prev;
      if (d > 4 && top > 40) setHidden(true);
      else if (d < -4) setHidden(false);
      clearTimeout(idle);
      idle = setTimeout(() => setHidden(false), 1200);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      clearTimeout(idle);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [paused]);
  return hidden;
}

const PLUS = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const CAL = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
    <path d="M3 9.5h18M8 3v3M16 3v3M12 13v4M10 15h4" />
  </svg>
);
const DOC = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 3v5a4 4 0 0 0 8 0V3M9 12v2.5a4.5 4.5 0 0 0 9 0V13" />
    <circle cx="18" cy="11" r="2" />
  </svg>
);

/**
 * `onAddDoctor` / `onPlanVisit`: what each menu item does (an item without
 * one is left out; with neither there is no button). `lift`: the Select bar
 * is showing, so the button sits above it.
 */
export default function DoctorFab({ onAddDoctor, onPlanVisit, lift = false }) {
  const [open, setOpen] = useState(false);
  const hidden = useHideOnScroll(open);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!onAddDoctor && !onPlanVisit) return null;
  const pick = (fn) => () => {
    setOpen(false);
    fn?.();
  };

  return (
    <>
      <style>{FAB_CSS}</style>
      {open ? <div className="dfab-dim" aria-hidden="true" onClick={() => setOpen(false)} /> : null}
      <div ref={root} className="dfab" data-hide={hidden ? "1" : "0"} data-lift={lift ? "1" : "0"}>
        {open ? (
          <div className="dfab-menu" role="menu" aria-label="Add">
            {onPlanVisit ? (
              <button type="button" role="menuitem" className="dfab-item" onClick={pick(onPlanVisit)}>
                <span className="dfab-ic">{CAL}</span>
                Plan visit
              </button>
            ) : null}
            {onAddDoctor ? (
              <button type="button" role="menuitem" className="dfab-item" onClick={pick(onAddDoctor)}>
                <span className="dfab-ic">{DOC}</span>
                Add doctor
              </button>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          className="dfab-main"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={open ? "Close" : "Add doctor or plan visit"}
          onClick={() => setOpen((v) => !v)}
        >
          {PLUS}
        </button>
      </div>
    </>
  );
}
