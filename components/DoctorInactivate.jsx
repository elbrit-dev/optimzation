import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deriveDoctor } from "./doctorRow";
import { isBound, readSupportCounts, sendInactivation } from "./doctorSave";

/**
 * DoctorInactivate -- the design's "Select" mode on the Doctor list
 * (main.dc.html `.sp-selbar` and the cards' select circles):
 *
 *   - "Select" (or a long press on a card) turns it on; tapping a card then
 *     ticks it instead of opening it;
 *   - the bar at the bottom: "N doctors selected", Select all / Clear all, a
 *     Remarks box and Inactivate -- "Force inactivate" (orange) when every
 *     doctor ticked is a supporting one;
 *   - Inactivate puts them on the Inactivation list: the design's toast
 *     "N added to the Inactivation list.", and those cards can't be ticked
 *     again ("In inactivation list").
 *
 * "Supporting" here: the doctor has Doctor Support rows in the last 6 months
 * (doctorSave.js readSupportCounts), read once per doctor when ticked.
 *
 * With Save to ERP OFF nothing is written: the toast adds "Demo – not saved".
 * ON, one "MSL Delete Request" per doctor is sent (doctorSave.js).
 */

const BAR_CSS = `
@keyframes dlsUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes dlsPop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
.dls-bar{position:fixed;left:0;right:0;bottom:var(--dl-selbar-bottom,calc(64px + env(safe-area-inset-bottom)));z-index:21;box-sizing:border-box;padding:10px 14px 12px;background:#fff;border-radius:18px 18px 0 0;box-shadow:0 -1px 0 rgba(30,42,90,.06),0 -14px 32px -16px rgba(30,42,90,.4);display:flex;flex-direction:column;gap:10px;font-family:Inter,ui-sans-serif,system-ui,sans-serif;animation:dlsUp .34s cubic-bezier(.22,1,.36,1) both}
.dls-press{position:relative;-webkit-tap-highlight-color:transparent;transition:transform .12s}
.dls-press:active:not(:disabled){transform:scale(.97)}
.dls-press:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dls-press::after{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
.dls-in::placeholder{color:#98a2b3;opacity:1}
@media (min-width:768px){.dls-bar{bottom:0;animation-name:dlsPop}}
@media (prefers-reduced-motion:reduce){.dls-bar{animation:none}.dls-press{transition:none}.dls-press:active:not(:disabled){transform:none}}
`;

export const IN_LIST_TAG = "In inactivation list";

/** The card fields DoctorList was given, without the unset ones (deriveDoctor fills those). */
function fieldsOf(f) {
  const out = {};
  Object.keys(f ?? {}).forEach((k) => {
    if (f[k] !== undefined && f[k] !== null && f[k] !== "") out[k] = f[k];
  });
  return out;
}

/**
 * Select mode's state and actions for DoctorList.
 *   shown   [{ key, row }] the doctors on screen (Select all ticks these)
 *   fields  the card field props (to read name / speciality / category)
 *   flash   the list's toast
 */
export function useSelection({ shown, fields, erpUrl, authToken, saveToErp, flash }) {
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(() => new Map()); // key -> doctor
  const [done, setDone] = useState(() => new Map()); // key -> "Normal" | "Forced" (this visit)
  const [support, setSupport] = useState(() => new Map()); // key -> count
  const [remark, setRemark] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const f = useMemo(() => fieldsOf(fields), [fields]);
  const creds = useMemo(() => ({ erpUrl, authToken }), [erpUrl, authToken]);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const infoOf = useCallback(
    (key, row) => {
      const d = deriveDoctor(row, f);
      return { key, code: d.code || key, name: d.rawName || d.name || "", speciality: d.speciality || "", category: d.category || "" };
    },
    [f],
  );

  // Who is supporting: asked once per doctor, as they are ticked.
  const askSupport = useCallback(
    (codes) => {
      if (!isBound(creds) || codes.length === 0) return Promise.resolve(null);
      return readSupportCounts(creds, codes).then((m) => {
        setSupport((prev) => {
          const next = new Map(prev);
          m.forEach((n, c) => next.set(c, n));
          return next;
        });
        return m;
      });
    },
    [creds],
  );

  const reset = useCallback(() => {
    setSelecting(false);
    setPicked(new Map());
    setError("");
  }, []);

  const toggleSelecting = useCallback(() => {
    setSelecting((on) => !on);
    setPicked(new Map());
    setError("");
  }, []);

  const toggle = useCallback(
    (key, row) => {
      if (done.has(key)) return;
      setError("");
      setPicked((prev) => {
        const next = new Map(prev);
        if (next.has(key)) next.delete(key);
        else next.set(key, infoOf(key, row));
        return next;
      });
      if (!picked.has(key)) askSupport([infoOf(key, row).code]);
    },
    [done, picked, infoOf, askSupport],
  );

  // A long press on a card: Select mode, with that doctor ticked (design: 500ms).
  const longPress = useCallback(
    (key, row) => {
      if (selecting || done.has(key)) return;
      const d = infoOf(key, row);
      setSelecting(true);
      setError("");
      setPicked(new Map([[key, d]]));
      askSupport([d.code]);
    },
    [selecting, done, infoOf, askSupport],
  );

  const pickable = shown.filter((e) => !done.has(e.key));
  const n = picked.size;
  const allOn = pickable.length > 0 && pickable.every((e) => picked.has(e.key));
  const codes = [...picked.values()].map((d) => d.code);
  const allSup = n > 0 && codes.every((c) => (support.get(c) ?? 0) > 0);

  const selectAll = () => {
    setError("");
    if (allOn) {
      setPicked(new Map());
      return;
    }
    const next = new Map();
    pickable.forEach((e) => next.set(e.key, infoOf(e.key, e.row)));
    setPicked(next);
    askSupport([...next.values()].map((d) => d.code));
  };

  const inactivate = async () => {
    if (!n || sending) return;
    const list = [...picked.values()];
    setSending(true);
    setError("");
    // Any doctor whose support is not known yet is asked now (cached after).
    const counts = (await askSupport(list.map((d) => d.code))) ?? new Map();
    const forcedOf = (d) => (counts.get(d.code) ?? support.get(d.code) ?? 0) > 0;
    const rows = list.map((d) => ({ ...d, forced: forcedOf(d) }));
    let sentKeys = rows.map((d) => d.key);
    let failMsg = "";
    if (saveToErp) {
      try {
        const r = await sendInactivation(creds, rows, remark);
        const ok = new Set(r.sent);
        sentKeys = rows.filter((d) => ok.has(d.code)).map((d) => d.key);
        if (r.failed.length) failMsg = r.failed[0].message;
      } catch (e) {
        sentKeys = [];
        failMsg = e?.message || "Couldn't send. Try again.";
      }
    }
    if (!live.current) return;
    setSending(false);
    if (sentKeys.length) {
      setDone((prev) => {
        const next = new Map(prev);
        rows.forEach((d) => {
          if (sentKeys.includes(d.key)) next.set(d.key, d.forced ? "Forced" : "Normal");
        });
        return next;
      });
      flash(`${sentKeys.length} added to the Inactivation list.`, !saveToErp);
    }
    if (failMsg) {
      // The ones ERP did not take stay ticked, with ERP's reason.
      setPicked((prev) => {
        const next = new Map(prev);
        sentKeys.forEach((k) => next.delete(k));
        return next;
      });
      setError(failMsg);
      return;
    }
    setPicked(new Map());
    setSelecting(false);
    setRemark("");
  };

  const bar = selecting ? (
    <SelectionBar
      n={n}
      allSup={allSup}
      allOn={allOn}
      remark={remark}
      onRemark={setRemark}
      onCancel={reset}
      onSelectAll={selectAll}
      onInactivate={inactivate}
      sending={sending}
      error={error}
    />
  ) : null;

  return {
    selecting,
    toggleSelecting,
    stop: reset,
    isPicked: (key) => picked.has(key),
    canPick: (key) => !done.has(key),
    tagOf: (key) => (done.has(key) ? IN_LIST_TAG : ""),
    toggle,
    longPress,
    bar,
  };
}

function SelectionBar({ n, allSup, allOn, remark, onRemark, onCancel, onSelectAll, onInactivate, sending, error }) {
  const title = n ? `${n} ${n === 1 ? "doctor" : "doctors"} selected` : "Select doctors";
  const sub = n ? (allSup ? "Supporting, goes to RBM" : "Goes to the Inactivation list") : "Tap cards to add them";
  const off = !n || sending;
  return (
    <div role="region" aria-label="Selection" className="dls-bar">
      <style href="elbrit-doctor-selbar" precedence="default">{BAR_CSS}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel selection"
          className="dls-press"
          style={{ flex: "none", display: "grid", placeItems: "center", width: 36, height: 36, padding: 0, marginLeft: -2, border: 0, borderRadius: "50%", background: "#f3f4f6", color: "#1e2a5a", cursor: "pointer" }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" style={{ display: "block" }}>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <span aria-live="polite" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2, color: "#1e2a5a", fontVariantNumeric: "tabular-nums" }}>{title}</span>
          <span style={{ fontSize: 12, fontWeight: 500, lineHeight: 1.3, color: "#6a7282", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
        </span>
        <button
          type="button"
          onClick={onSelectAll}
          className="dls-press"
          style={{ flex: "none", display: "inline-flex", alignItems: "center", gap: 5, height: 32, padding: "0 12px 0 10px", border: "1px solid #e0e7ff", borderRadius: 999, background: "#eef2ff", font: "inherit", fontSize: 12.5, fontWeight: 600, color: "#432dd7", cursor: "pointer" }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block" }}>
            <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
            <path d="m8 12.5 3 3 5-6" />
          </svg>
          {allOn ? "Clear all" : "Select all"}
        </button>
      </div>
      {error ? (
        <p role="alert" style={{ margin: "-2px 2px 0", fontSize: 12.5, fontWeight: 500, lineHeight: 1.4, color: "#b42318" }}>
          {error}
        </p>
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <label style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8, height: 44, boxSizing: "border-box", padding: "0 12px", border: "1px solid #e5e7eb", borderRadius: 12, background: "#fff", cursor: "text" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#98a2b3" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
            <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
          </svg>
          <input
            className="dls-in"
            aria-label="Remarks for inactivation (optional)"
            placeholder="Remarks"
            value={remark}
            onChange={(e) => onRemark(e.target.value)}
            style={{ flex: 1, minWidth: 0, height: "100%", padding: 0, border: 0, background: "transparent", font: "inherit", fontSize: 16, color: "#1e2a5a", outline: "none" }}
          />
        </label>
        <button
          type="button"
          onClick={onInactivate}
          disabled={off}
          aria-busy={sending || undefined}
          className="dls-press"
          style={{
            flex: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            height: 44,
            padding: "0 16px",
            border: 0,
            borderRadius: 12,
            background: !n ? "#f1f2f6" : allSup ? "#c2410c" : "#d92d20",
            color: n ? "#fff" : "#98a2b3",
            boxShadow: !n
              ? "none"
              : allSup
                ? "0 1px 2px rgba(16,24,40,.12),0 6px 14px -6px rgba(194,65,12,.6)"
                : "0 1px 2px rgba(16,24,40,.12),0 6px 14px -6px rgba(217,45,32,.6)",
            font: "inherit",
            fontSize: 14,
            fontWeight: 700,
            whiteSpace: "nowrap",
            cursor: off ? "default" : "pointer",
            opacity: sending ? 0.7 : 1,
            transition: "background .2s,color .2s,box-shadow .2s",
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="9" cy="8" r="3.5" />
            <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 11h6" />
          </svg>
          {sending ? "Sending…" : allSup ? "Force inactivate" : "Inactivate"}
        </button>
      </div>
    </div>
  );
}
