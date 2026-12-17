import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * doctorToast -- the design's toast (main.dc.html, `.ad-toast`): a dark pill
 * at the bottom of the screen with a green tick, gone after a moment.
 *
 * `flash(text, demo)`: with `demo` on (nothing was written to ERP, because
 * "Save to ERP" is off) the toast says so under its text, "Demo – not saved",
 * and stays a little longer.
 *
 * It is drawn into document.body by default. Inside a dialog pass the
 * dialog's own box as `container`: a dialog marks everything outside it as
 * hidden from screen readers.
 *
 * `flash(text, "error")`: something failed: a red X instead of the tick,
 * read out at once (role="alert") and left up longer.
 */

export const DEMO_NOTE = "Demo – not saved";

const TOAST_CSS = `
@keyframes drToast{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
.dr-toast{transform:translateX(-50%);animation:drToast .3s cubic-bezier(.22,1,.36,1) both}
@media (prefers-reduced-motion:reduce){.dr-toast{animation-duration:.01ms!important;animation-iteration-count:1!important}}
`;

function Toast({ text, demo, error }) {
  return (
    <div
      role={error ? "alert" : "status"}
      className="dr-toast"
      style={{
        position: "fixed",
        left: "50%",
        bottom: 24,
        zIndex: 2147483000,
        display: "flex",
        alignItems: "center",
        gap: 10,
        maxWidth: "calc(100vw - 32px)",
        boxSizing: "border-box",
        padding: "11px 16px",
        borderRadius: 10,
        background: error ? "#7a271a" : "#1e2a5a",
        color: "#fff",
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: 14,
        fontWeight: 500,
        lineHeight: 1.35,
        boxShadow: "0 16px 36px -12px rgba(30,42,90,.6)",
        pointerEvents: "none",
      }}
    >
      <style href="elbrit-doctor-toast" precedence="default">{TOAST_CSS}</style>
      {error ? (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
          <circle cx="12" cy="12" r="10" fill="#f97066" />
          <path d="m8.5 8.5 7 7m0-7-7 7" fill="none" stroke="#7a271a" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
          <circle cx="12" cy="12" r="10" fill="#34d399" />
          <path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#1e2a5a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span>{text}</span>
        {demo ? <span style={{ fontSize: 12, fontWeight: 600, color: "#c7d2fe" }}>{DEMO_NOTE}</span> : null}
      </span>
    </div>
  );
}

/** [the toast to render, flash(text, demo)] */
export function useToast(container) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = useCallback((text, demo = false) => {
    const error = demo === "error";
    setToast((t) => ({ text, demo: !error && Boolean(demo), error, n: (t?.n ?? 0) + 1 }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), error ? 5000 : demo ? 3600 : 2800);
  }, []);
  let node = null;
  if (toast && typeof document !== "undefined") {
    // A new key starts the rise again when a second toast replaces the first.
    node = createPortal(<Toast key={toast.n} text={toast.text} demo={toast.demo} error={toast.error} />, container || document.body);
  }
  return [node, flash];
}
