import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * The Doctor page's filter row and its "Filters and sort" panel, as in the
 * user's Team plan prototype (Main.dc.html, 14 Dec 2026):
 *
 *   [Filters n] [CP ×] [Low ROI ×] Clear all  [HQ ⌄] [Issue ⌄] [Tags ⌄] [Speciality ⌄] [Sort ⌄]
 *
 * Every chip opens the same panel on its own tab: the groups down the left,
 * the choices on the right (radios for Sort by, ticks for the rest, with a
 * count each), and Clear all / Show N doctors at the foot. Choices are a
 * draft until Show is pressed; ✕ or Escape drops them. A phone gets the panel
 * over the whole screen, a wider screen a panel on the right.
 *
 * Also the List | Map switch of the same design (ViewToggle).
 */

const BLUE = "#1a4fd6";
const INK = "#1b2559";
const TEXT = "#374151";
const EDGE = "#9aa3b5";
const LINE = "#e4e7ec";

const CSS = `@keyframes dfbUp{from{transform:translateY(100%)}}

.dfb-x{scrollbar-width:none}.dfb-x::-webkit-scrollbar{display:none}
.dfb-t{transition:background-color .16s ease-out,border-color .16s ease-out,color .16s ease-out}
.dfb-b{font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.dfb-b:focus-visible{outline:2px solid ${BLUE};outline-offset:2px}
.dfb-s:hover,.dfb-s:active{background-color:#edeff3!important}
.dfb-p:hover,.dfb-p:active{background-color:#1540b3!important}
.dfb-r:hover{background-color:#f5f6f8!important}
.dfb-b:disabled{cursor:not-allowed;opacity:.55}
@keyframes dfb-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
@keyframes dfb-side{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}
.dfb-panel{animation:dfb-in .2s ease-out}
@media (max-width:520px){.dfb-vtl{display:none}}
.dfb-srch{animation:dfb-grow .18s ease-out}
@keyframes dfb-grow{from{width:36px}}
.dfb-srch input::-webkit-search-cancel-button{display:none}
.dfb-wide .dfb-panel{animation:dfb-side .22s ease-out}
@media (prefers-reduced-motion:reduce){.dfb-t{transition:none}.dfb-panel,.dfb-srch{animation:none!important}}
`;

export function FilterStyles() {
  return <style href="elbrit-doctor-filter-bar" precedence="default">{CSS}</style>;
}

/* ------------------------------------------------------------ List | Map */

export function ViewToggle({ view, onView }) {
  const opt = (key, label, icon) => {
    const on = view === key;
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => onView(key)}
        aria-label={label}
        title={label}
        className="dfb-b dfb-t"
        style={{
          flexShrink: 0,
          height: 26,
          margin: 0,
          padding: "0 8px",
          border: 0,
          borderRadius: 6,
          background: on ? "#ffffff" : "transparent",
          color: on ? INK : TEXT,
          boxShadow: on ? "0 1px 3px #1b255926" : "none",
          display: "flex",
          alignItems: "center",
          gap: 3,
          fontSize: 11,
          lineHeight: "14px",
          fontWeight: 600,
        }}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
        <span className="dfb-vtl">{label}</span>
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label="View doctors as" style={{ flexShrink: 0, display: "flex", padding: 2, borderRadius: 8, background: "#edeff3" }}>
      {opt("list", "List", "M8 6h13M8 12h13M8 18h13M3 6h0M3 12h0M3 18h0")}
      {opt(
        "map",
        "Map",
        "M14.1 3.4 9.9 1.6a2 2 0 0 0-1.8 0L3.6 3.8A1 1 0 0 0 3 4.7v15.6a1 1 0 0 0 1.4.9l4.5-2.2a2 2 0 0 1 1.8 0l4.2 2.1a2 2 0 0 0 1.8 0l4.5-2.2a1 1 0 0 0 .6-.9V2.4a1 1 0 0 0-1.4-.9l-4.5 2.2a2 2 0 0 1-1.8 0zM9 1.7v17M15 3.7v17",
      )}
    </div>
  );
}

/* ------------------------------------------------------------ the row */

const SLIDERS = "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4";

function Chip({ id, label, n, icon, caret, onClick, aria }) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      aria-label={aria}
      className="dfb-b dfb-t"
      style={{ flexShrink: 0, height: 52, margin: 0, padding: 0, border: 0, background: "transparent", display: "flex", alignItems: "center" }}
    >
      <span
        style={{
          height: 36,
          boxSizing: "border-box",
          padding: "0 10px",
          border: `1px solid ${EDGE}`,
          borderRadius: 10,
          background: "#ffffff",
          color: TEXT,
          display: "flex",
          alignItems: "center",
          gap: 5,
          fontSize: 13,
          lineHeight: "18px",
          fontWeight: 600,
          whiteSpace: "nowrap",
        }}
      >
        {icon ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
            <path d={icon} />
          </svg>
        ) : null}
        {label}
        {n ? (
          <span style={{ minWidth: 18, boxSizing: "border-box", padding: "0 5px", borderRadius: 999, background: "#dc2626", color: "#fff", fontSize: 11, lineHeight: "18px", fontWeight: 700, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>
            {n}
          </span>
        ) : null}
        {caret ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        ) : null}
      </span>
    </button>
  );
}

const SEARCH_ICON = "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-3.5-3.5";

/**
 * Search, left of Filters: a square icon that opens into a box on tap
 * (the user, 2026-12-16). Stays open while there is a term; ✕ clears it and
 * closes; leaving it empty closes it.
 */
function SearchChip({ term, onTerm }) {
  const [open, setOpen] = useState(Boolean(term));
  const inRef = useRef(null);
  useEffect(() => {
    if (term) setOpen(true);
  }, [term]);
  useEffect(() => {
    if (open && !term) inRef.current?.focus();
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const box = {
    height: 36,
    boxSizing: "border-box",
    border: `1px solid ${open ? BLUE : EDGE}`,
    borderRadius: 10,
    background: "#ffffff",
    color: TEXT,
    display: "flex",
    alignItems: "center",
  };
  const glass = (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={SEARCH_ICON} />
    </svg>
  );
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search doctors"
        className="dfb-b dfb-t"
        style={{ flexShrink: 0, height: 52, margin: 0, padding: 0, border: 0, background: "transparent", display: "flex", alignItems: "center" }}
      >
        <span style={{ ...box, width: 36, justifyContent: "center" }}>{glass}</span>
      </button>
    );
  }
  return (
    <div style={{ flexShrink: 0, height: 52, display: "flex", alignItems: "center" }}>
      <label className="dfb-srch" style={{ ...box, width: "min(240px, 62vw)", padding: "0 4px 0 10px", gap: 6, cursor: "text" }}>
        {glass}
        <input
          ref={inRef}
          type="search"
          aria-label="Search doctors"
          placeholder="Search Doctor..."
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          value={term}
          onChange={(e) => onTerm(e.target.value)}
          onBlur={() => {
            if (!term) setOpen(false);
          }}
          onKeyDown={(e) => {
            // Escape (also Android's back key closing the keyboard) only
            // leaves the box; ✕ is what clears it.
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          style={{ flex: 1, minWidth: 0, height: "100%", margin: 0, padding: 0, border: 0, outline: "none", background: "transparent", boxShadow: "none", font: "inherit", fontSize: 16, color: INK }}
        />
        <button
          type="button"
          aria-label="Close search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTerm("");
            setOpen(false);
          }}
          className="dfb-b"
          style={{ flexShrink: 0, width: 28, height: 28, margin: 0, padding: 0, border: 0, borderRadius: 8, background: "transparent", color: TEXT, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </label>
    </div>
  );
}

/**
 * The filter row.
 *   count      how many choices are on (the Filters chip's red badge)
 *   active     [{ key, label, onDrop }] the blue pills, one per choice
 *   onOpen(tab), onClearAll()
 *   tabs       which chips to show after the pills, in order
 */
export function FilterToolbar({ count, active, onOpen, onClearAll, tabs, confirm = 0, term = null, onTerm }) {
  return (
    <div style={{ flexShrink: 0, background: "#ffffff", borderBottom: `1px solid ${LINE}` }}>
      <div role="toolbar" aria-label="Filters" className="dfb-x" style={{ display: "flex", gap: 6, overflowX: "auto", padding: "0 10px" }}>
        {term != null && onTerm ? <SearchChip term={term} onTerm={onTerm} /> : null}
        <Chip id="dfb-chip-filters" label="Filters" icon={SLIDERS} n={count} onClick={() => onOpen("sort")} aria={`All filters and sort${count ? `, ${count} on` : ""}`} />
        {/* Tags a BE marked done that wait for this manager: straight to the review. */}
        {confirm > 0 ? (
          <Chip id="dfb-chip-confirm" label="To confirm" n={confirm} onClick={() => onOpen("tags")} aria={`${confirm} ${confirm === 1 ? "tag" : "tags"} marked done, waiting for you to confirm`} />
        ) : null}
        {tabs.map((t) => (
          <Chip key={t.key} id={`dfb-chip-${t.key}`} label={t.label} caret onClick={() => onOpen(t.key)} aria={`${t.label} filter`} />
        ))}
      </div>
      {/* The filters that are on: their own row under the chips, scrolling sideways. */}
      {active.length ? (
        <div role="group" aria-label="Filters on" className="dfb-x" style={{ display: "flex", alignItems: "center", gap: 6, overflowX: "auto", padding: "0 10px 8px" }}>
          {active.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={a.onDrop}
              aria-label={`Remove ${a.label}`}
              className="dfb-b dfb-t"
              style={{ flexShrink: 0, margin: 0, padding: 0, border: 0, background: "transparent", display: "flex", alignItems: "center" }}
            >
              <span style={{ height: 30, boxSizing: "border-box", padding: "0 8px 0 11px", border: `1px solid ${BLUE}`, borderRadius: 999, background: BLUE, color: "#fff", display: "flex", alignItems: "center", gap: 6, fontSize: 12, lineHeight: "16px", fontWeight: 600, whiteSpace: "nowrap" }}>
                {a.label}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={onClearAll}
            className="dfb-b dfb-t"
            style={{ flexShrink: 0, height: 30, margin: 0, padding: "0 6px", border: 0, background: "transparent", color: BLUE, fontSize: 12, lineHeight: "16px", fontWeight: 600, whiteSpace: "nowrap" }}
          >
            Clear all
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------ the panel */

const sameList = (a, b) => [...(a ?? [])].sort().join("|") === [...(b ?? [])].sort().join("|");

/**
 * The "Filters and sort" panel.
 *   open, tab            shown, and on which tab it opened
 *   groups               [{ key, label, kind: "radio" | "check", options: [{ value, label, n }] }]
 *   applied              { [groupKey]: value (radio) | [values] (check) }
 *   defaults             the values Clear all goes back to (radio groups)
 *   countFor(draft)      -> number | null, the doctors the draft would show
 *   onTab(key)           a tab was opened (e.g. to start reading its counts)
 *   onApply(draft), onClose()
 *   wide                 a panel on the right instead of the whole screen
 */
export function FilterPanel({ open, tab, groups, applied, defaults, countFor, onTab, onApply, onClose, wide }) {
  const [draft, setDraft] = useState(applied);
  const [group, setGroup] = useState(tab);
  const closeRef = useRef(null);
  // A fresh draft every time the panel opens (React's pattern for state that
  // follows a prop: set during render, compared with what was seen last).
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setDraft(applied);
      setGroup(tab);
    }
  }

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (open && group) onTab?.(group);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, group]);

  if (!open || typeof document === "undefined") return null;
  const cur = groups.find((g) => g.key === group) ?? groups[0];
  const n = countFor ? countFor(draft) : null;
  const label = n == null ? "Show doctors" : `Show ${n.toLocaleString("en-IN")} ${n === 1 ? "doctor" : "doctors"}`;

  const pick = (g, value) => {
    setDraft((d) => {
      if (g.kind === "radio") return { ...d, [g.key]: value };
      const have = Array.isArray(d[g.key]) ? d[g.key] : [];
      return { ...d, [g.key]: have.includes(value) ? have.filter((v) => v !== value) : [...have, value] };
    });
  };
  const clear = () => {
    const next = {};
    groups.forEach((g) => {
      next[g.key] = g.kind === "radio" ? defaults?.[g.key] : [];
    });
    setDraft(next);
  };

  const panel = (
    <div
      className={wide ? "dfb-wide" : ""}
      style={{ position: "fixed", inset: 0, zIndex: 1300, display: "flex", justifyContent: "flex-end", alignItems: wide ? "stretch" : "flex-end", background: "rgba(15,23,42,.28)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <FilterStyles />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filters and sort"
        className="dfb-panel"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
        style={{
          // Phone: a sheet over the lower part of the screen; wide: a drawer on the right.
          width: wide ? 440 : "100%",
          maxWidth: "100%",
          height: wide ? "100%" : "62dvh",
          maxHeight: wide ? "none" : "calc(100dvh - 48px)",
          borderRadius: wide ? 0 : "18px 18px 0 0",
          overflow: "hidden",
          animation: wide ? undefined : "dfbUp .28s cubic-bezier(.22,1,.36,1)",
          background: "#ffffff",
          display: "flex",
          flexDirection: "column",
          fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          boxShadow: wide ? "-12px 0 32px rgba(15,23,42,.18)" : "0 -12px 32px rgba(15,23,42,.18)",
          paddingBottom: "env(safe-area-inset-bottom)",
          boxSizing: "border-box",
        }}
      >
        {wide ? null : <span aria-hidden="true" style={{ flexShrink: 0, alignSelf: "center", width: 36, height: 4, margin: "8px 0 0", borderRadius: 4, background: "#d0d5dd" }} />}
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", padding: "4px 4px 4px 16px", borderBottom: `1px solid ${LINE}`, paddingTop: wide ? "max(4px, env(safe-area-inset-top))" : 2 }}>
          <h3 style={{ margin: 0, flexGrow: 1, fontSize: 16, lineHeight: "22px", fontWeight: 700, color: INK }}>Filters and sort</h3>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="dfb-b dfb-t dfb-s"
            style={{ width: 44, height: 44, border: 0, borderRadius: 10, background: "#ffffff", color: TEXT, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
        <div style={{ flexGrow: 1, minHeight: 0, display: "flex" }}>
          <div role="tablist" aria-orientation="vertical" aria-label="Filter groups" style={{ flex: "0 0 116px", overflowY: "auto", background: "#f5f6f8", borderRight: `1px solid ${LINE}` }}>
            {groups.map((g) => {
              const on = g.key === cur.key;
              const ticked = g.kind === "check" ? (draft[g.key] ?? []).length : 0;
              return (
                <button
                  key={g.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setGroup(g.key)}
                  className="dfb-b dfb-t"
                  style={{
                    position: "relative",
                    width: "100%",
                    minHeight: 56,
                    margin: 0,
                    padding: "8px 10px 8px 14px",
                    border: 0,
                    background: on ? "#ffffff" : "transparent",
                    color: on ? BLUE : TEXT,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    textAlign: "left",
                    fontSize: 13,
                    lineHeight: "18px",
                    fontWeight: on ? 600 : 500,
                  }}
                >
                  <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 10, bottom: 10, width: 3, borderRadius: "0 3px 3px 0", background: on ? BLUE : "transparent" }} />
                  <span style={{ flexGrow: 1, minWidth: 0 }}>{g.label}</span>
                  {ticked ? (
                    <span style={{ minWidth: 18, boxSizing: "border-box", padding: "0 5px", borderRadius: 999, background: BLUE, color: "#fff", fontSize: 11, lineHeight: "18px", fontWeight: 700, textAlign: "center" }}>{ticked}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div role="group" aria-label={cur.label} style={{ flex: "1 1 0", minWidth: 0, overflowY: "auto", padding: "6px 12px" }}>
            {cur.top ?? null}
            {cur.note ? <p style={{ margin: "8px 4px", fontSize: 12, lineHeight: "16px", color: "#6b7280" }}>{cur.note}</p> : null}
            {cur.options.length === 0 ? (
              <p style={{ margin: "14px 4px", fontSize: 13, lineHeight: "18px", color: "#6b7280" }}>{cur.empty ?? "Nothing to pick here."}</p>
            ) : (
              cur.options.map((op) => {
                const radio = cur.kind === "radio";
                const on = radio ? draft[cur.key] === op.value : (draft[cur.key] ?? []).includes(op.value);
                const edge = on ? BLUE : EDGE;
                return (
                  <button
                    key={op.value}
                    type="button"
                    role={radio ? "radio" : "checkbox"}
                    aria-checked={on}
                    onClick={() => pick(cur, op.value)}
                    className="dfb-b dfb-t dfb-r"
                    style={{ width: "100%", minHeight: 52, margin: 0, padding: "6px 4px", border: 0, borderBottom: "1px solid #edeff3", background: "#ffffff", display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}
                  >
                    <span style={{ flexGrow: 1, minWidth: 0, fontSize: 14, lineHeight: "20px", color: INK }}>
                      {op.label}
                      {op.sub ? <small style={{ display: "block", fontSize: 11.5, lineHeight: "15px", color: op.subTone ?? "#6b7280" }}>{op.sub}</small> : null}
                    </span>
                    {op.n != null ? (
                      <span style={{ flexShrink: 0, fontSize: 12, lineHeight: "16px", color: "#6b7280", fontVariantNumeric: "tabular-nums" }}>{op.n}</span>
                    ) : null}
                    {radio ? (
                      <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, boxSizing: "border-box", border: `2px solid ${edge}`, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {on ? <span style={{ width: 10, height: 10, borderRadius: 999, background: BLUE }} /> : null}
                      </span>
                    ) : (
                      <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, boxSizing: "border-box", border: `2px solid ${edge}`, borderRadius: 6, background: on ? BLUE : "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {on ? (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        ) : null}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
        <div style={{ flexShrink: 0, display: "flex", gap: 10, padding: "10px 12px 12px", borderTop: `1px solid ${LINE}` }}>
          <button
            type="button"
            onClick={clear}
            className="dfb-b dfb-t dfb-s"
            style={{ flex: "1 1 0", height: 48, border: `1px solid ${EDGE}`, borderRadius: 12, background: "#ffffff", color: INK, fontSize: 15, lineHeight: "20px", fontWeight: 600 }}
          >
            Clear all
          </button>
          <button
            type="button"
            onClick={() => onApply(draft)}
            className="dfb-b dfb-t dfb-p"
            style={{ flex: "1.4 1 0", height: 48, border: 0, borderRadius: 12, background: BLUE, color: "#fff", fontSize: 15, lineHeight: "20px", fontWeight: 600 }}
          >
            {label}
          </button>
        </div>
      </div>
    </div>
  );
  return createPortal(panel, document.body);
}

export { sameList };
