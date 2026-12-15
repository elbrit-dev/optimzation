import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSheetPublish } from "./doctorSheetSignal";
import { deriveDoctor } from "./doctorRow";
import { isBound, readSupportCounts, sendInactivation } from "./doctorSave";
import { AskSheet, TagSheet } from "./DoctorTagAsk";
import { DOCTOR_FEATURES } from "./doctorFeatures";

/**
 * DoctorInactivate -- the design's "Select" mode on the Doctor list
 * (main.dc.html `.sp-selbar` and the cards' select circles):
 *
 *   - "Select" (or a long press on a card) turns it on; tapping a card then
 *     ticks it instead of opening it;
 *   - one slim bar at the bottom: "N selected", Select all / Clear all, Plan
 *     visit and Inactivate. Inactivate opens a confirm with the doctors, the
 *     optional remarks and "Force inactivate" (orange) when every doctor
 *     ticked is a supporting one;
 *   - Inactivate puts them on the Inactivation list: the design's toast
 *     "N added to the Inactivation list.", and those cards can't be ticked
 *     again ("In inactivation list").
 *
 * "Supporting" here: the doctor has Doctor Support rows in the last 6 months
 * (doctorSave.js readSupportCounts), read once per doctor when ticked.
 *
 * With Save to ERP OFF nothing is written: the toast adds "Demo – not saved".
 * ON, one "Doctor Delete Request" per doctor is sent (doctorSave.js).
 */

const BAR_CSS = `
@keyframes dlsUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes dlsPop{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}
@keyframes dlsFade{from{opacity:0}to{opacity:1}}
.dls-strip{position:fixed;left:0;right:0;top:0;z-index:45;box-sizing:border-box;height:calc(52px + env(safe-area-inset-top));padding:env(safe-area-inset-top) 12px 0 6px;display:flex;align-items:center;gap:6px;background:#1e2a5a;color:#fff;font-family:Inter,ui-sans-serif,system-ui,sans-serif;box-shadow:0 6px 18px -10px rgba(30,42,90,.6);animation:dlsDown .28s cubic-bezier(.22,1,.36,1) both}
@keyframes dlsDown{from{transform:translateY(-100%)}to{transform:none}}
.dls-sx{flex:none;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:transparent;color:#fff;cursor:pointer}
.dls-sn{flex:1;min-width:0;font-size:15px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.dls-sall{flex:none;height:34px;padding:0 10px;border:0;border-radius:9px;background:rgba(255,255,255,.12);color:#fff;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.dls-bar.dls-fab{position:fixed;right:16px;left:auto;bottom:calc(var(--dl-selbar-bottom,calc(64px + env(safe-area-inset-bottom))) + 12px);z-index:44;width:54px;height:54px;padding:0;border:0;border-radius:50%;background:#1e2a5a;color:#fff;display:grid;place-items:center;cursor:pointer;box-shadow:0 12px 26px -10px rgba(30,42,90,.7);animation:dlsPop .3s cubic-bezier(.22,1,.36,1) both;font-family:Inter,ui-sans-serif,system-ui,sans-serif}
.dls-fab .dls-plus{display:block;transition:transform .25s cubic-bezier(.22,1,.36,1)}
.dls-fab-open .dls-plus{transform:rotate(90deg)}
.dls-fab-off{background:#98a2b3;box-shadow:none;cursor:default}
.dls-badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;box-sizing:border-box;padding:0 5px;border-radius:10px;background:#f04438;border:2px solid #fff;color:#fff;font-size:10.5px;font-weight:800;line-height:16px;text-align:center;font-variant-numeric:tabular-nums}
.dls-fab-open .dls-badge{display:none}
.dls-scrim{position:fixed;inset:0;z-index:43;background:rgba(15,23,42,.18);animation:dlsFade .2s both}
.dls-dial{position:fixed;right:16px;bottom:calc(var(--dl-selbar-bottom,calc(64px + env(safe-area-inset-bottom))) + 78px);z-index:44;display:flex;flex-direction:column;align-items:flex-end;gap:8px;font-family:Inter,ui-sans-serif,system-ui,sans-serif}
.dls-di{min-width:150px;height:42px;padding:0 18px;border:0;border-radius:12px;background:#fff;color:#1e2a5a;font:inherit;font-size:14px;font-weight:700;text-align:right;cursor:pointer;box-shadow:0 10px 24px -12px rgba(16,24,40,.45),0 0 0 1px #e8ebf1;animation:dlsPop .26s cubic-bezier(.22,1,.36,1) both}
.dls-di-red{color:#b42318}
@media (hover:hover){.dls-di:hover{background:#f6f7fb}.dls-sall:hover{background:rgba(255,255,255,.2)}}
.dls-top{display:flex;align-items:center;gap:10px;margin:0 0 8px;padding:0 2px}
.dls-top .dls-n{font-size:13.5px}
.dls-top .dls-x{margin-left:auto;width:30px;height:30px}
.dls-acts{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px}
.dls-act{height:46px;border-radius:12px;font:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;line-height:1.15;cursor:pointer;font-size:13.5px;font-weight:700;transition:background .2s,color .2s,border-color .2s}
.dls-act small{font-size:10.5px;font-weight:500;opacity:.75}
.dls-act:disabled{cursor:default}
.dls-add{border:0;background:#1e2a5a;color:#fff}
.dls-add:disabled{background:#f1f2f6;color:#98a2b3}
.dls-ina{border:1px solid #e4e7ec;background:#fff;color:#b42318}
.dls-ina:disabled{color:#98a2b3}
.dls-ask{border:1px solid #d0d5dd;background:#fff;color:#1e2a5a}
.dls-ask:disabled{color:#98a2b3}
.dls-acts4{grid-auto-flow:row;grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:560px){.dls-acts4{grid-template-columns:repeat(2,minmax(0,1fr))}.dls-acts4 .dls-act{height:42px}}
.dls-x{flex:none;display:grid;place-items:center;width:34px;height:34px;padding:0;border:0;border-radius:50%;background:#f3f4f6;color:#1e2a5a;cursor:pointer}
.dls-count{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px}
.dls-n{font-size:14.5px;font-weight:700;line-height:1.15;color:#1e2a5a;white-space:nowrap;font-variant-numeric:tabular-nums}
.dls-all{padding:0;border:0;background:none;font:inherit;font-size:12px;font-weight:600;line-height:1.3;color:#432dd7;cursor:pointer;white-space:nowrap}
.dls-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 13px;border-radius:12px;font:inherit;font-size:13.5px;font-weight:700;white-space:nowrap;cursor:pointer;transition:background .2s,color .2s,box-shadow .2s,border-color .2s}
.dls-btn:disabled{cursor:default}
.dls-plan{border:1px solid #dcd7fe;background:#f6f4ff;color:#432dd7}
.dls-plan:disabled{border-color:#e5e7eb;background:#f1f2f6;color:#98a2b3}
.dls-inact{border:0;background:#d92d20;color:#fff;box-shadow:0 1px 2px rgba(16,24,40,.12),0 6px 14px -6px rgba(217,45,32,.6)}
.dls-inact:disabled{background:#f1f2f6;color:#98a2b3;box-shadow:none}
.dls-long{display:none}
.dls-press{position:relative;-webkit-tap-highlight-color:transparent;transition:transform .12s}
.dls-press:active:not(:disabled){transform:scale(.97)}
.dls-press:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dls-press::after{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
.dls-in{flex:1;min-width:0;height:100%;padding:0;border:0;background:transparent;font:inherit;font-size:16px;color:#1e2a5a;outline:none}
.dls-in::placeholder{color:#98a2b3;opacity:1}
.dls-dim{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-end;justify-content:center;background:rgba(15,23,42,.42);font-family:Inter,ui-sans-serif,system-ui,sans-serif;animation:dlsFade .2s ease both}
.dls-sheet{box-sizing:border-box;width:100%;max-height:88vh;overflow:auto;background:#fff;border-radius:20px 20px 0 0;padding:10px 16px calc(18px + env(safe-area-inset-bottom));animation:dlsUp .3s cubic-bezier(.22,1,.36,1) both}
.dls-light{background:transparent}
.dls-light .dls-sheet{box-shadow:0 -12px 36px -10px rgba(30,42,90,.42),0 0 0 1px rgba(30,42,90,.06)}
.dls-grab{display:block;width:38px;height:4px;border-radius:9px;background:#d5d9e2;margin:0 auto 12px}
.dls-h{margin:0;font-size:17px;font-weight:700;line-height:1.25;color:#1e2a5a}
.dls-sub{margin:3px 0 12px;font-size:13px;line-height:1.4;color:#6a7282}
.dls-names{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.dls-name{font-size:12px;font-weight:600;color:#1e2a5a;background:#f3f4f6;border-radius:999px;padding:5px 10px}
.dls-more{color:#6a7282}
.dls-note{margin:0 0 12px;font-size:12.5px;font-weight:600;line-height:1.4;color:#9a3412;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:8px 10px}
.dls-rem{display:flex;align-items:center;gap:8px;height:44px;box-sizing:border-box;padding:0 12px;border:1px solid #e5e7eb;border-radius:12px;background:#fff;cursor:text;margin-bottom:12px}
.dls-err{margin:-4px 2px 12px;font-size:12.5px;font-weight:500;line-height:1.4;color:#b42318}
.dls-two{display:grid;grid-template-columns:1fr 1.4fr;gap:8px}
.dls-cancel,.dls-go{height:44px;border:0;border-radius:12px;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.dls-cancel{background:#f3f4f6;color:#1e2a5a}
.dls-go{background:#fff;border:1px solid #e4e7ec;color:#b42318}
.dls-go.dls-force{background:#fff;color:#9a3412}
.dls-go:disabled,.dls-cancel:disabled{opacity:.7;cursor:default}
@media (min-width:768px){
.dls-bar{left:0;right:0;bottom:16px;margin:0 auto;width:min(560px,calc(100% - 32px));padding:9px 10px;border-radius:16px;box-shadow:0 18px 40px -18px rgba(30,42,90,.55),0 0 0 1px rgba(30,42,90,.06);animation-name:dlsPop}
.dls-short{display:none}.dls-long{display:inline}
.dls-dim{align-items:center;padding:24px}
.dls-sheet{width:440px;border-radius:18px;padding:20px 20px 18px;animation-name:dlsPop}
.dls-grab{display:none}
}
@media (prefers-reduced-motion:reduce){.dls-bar,.dls-sheet,.dls-dim{animation:none}.dls-press{transition:none}.dls-press:active:not(:disabled){transform:none}}
`;

export const IN_LIST_TAG = "In inactivation list";

/** The sheet styles (.dls-dim, .dls-sheet…), for sheets opened outside the Select bar. */
export function SelectionStyles() {
  return <style href="elbrit-doctor-selbar" precedence="default">{BAR_CSS}</style>;
}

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
export function useSelection({ shown, fields, erpUrl, authToken, saveToErp, flash, onPlan, light = false, team = null, manager = false }) {
  // The manager's Tag / Ask to plan sheet ("tag" | "ask" | null).
  const [sheet, setSheet] = useState(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(() => new Map()); // key -> doctor
  const [done, setDone] = useState(() => new Map()); // key -> "Normal" | "Forced" (this visit)
  const [support, setSupport] = useState(() => new Map()); // key -> count
  const [remark, setRemark] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // The Inactivate confirm (InactivateConfirm) is open.
  const [asking, setAsking] = useState(false);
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
      return { key, code: d.code || key, name: d.rawName || d.name || "", speciality: d.speciality || "", category: d.category || "", seats: d.seats ?? [] };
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
    setAsking(false);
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
      // Unticking the last doctor ends Select mode: back to the normal list.
      if (picked.has(key) && picked.size === 1) {
        reset();
        return;
      }
      setPicked((prev) => {
        const next = new Map(prev);
        if (next.has(key)) next.delete(key);
        else next.set(key, infoOf(key, row));
        return next;
      });
      if (!picked.has(key)) askSupport([infoOf(key, row).code]);
    },
    [done, picked, infoOf, askSupport, reset],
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
      // Clear all: nothing ticked, so back to the normal list.
      reset();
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
    setAsking(false);
    setRemark("");
  };

  const supCount = codes.filter((c) => (support.get(c) ?? 0) > 0).length;
  const checking = codes.some((c) => !support.has(c));
  const bar = selecting ? (
    <>
      <SelectionBar
        n={n}
        allOn={allOn}
        onCancel={reset}
        onSelectAll={selectAll}
        onInactivate={() => {
          if (!n) return;
          setError("");
          setAsking(true);
        }}
        onPlan={onPlan ? () => onPlan([...picked.values()]) : null}
        onAsk={manager && DOCTOR_FEATURES.askToPlan ? () => setSheet("ask") : null}
        onTag={manager && DOCTOR_FEATURES.tagAction ? () => setSheet("tag") : null}
        sending={sending}
      />
      {sheet === "tag" && n ? <TagSheet doctors={[...picked.values()]} team={team} onClose={() => setSheet(null)} flash={flash} light={light} /> : null}
      {sheet === "ask" && n ? <AskSheet doctors={[...picked.values()]} team={team} onClose={() => setSheet(null)} flash={flash} light={light} /> : null}
      {asking ? (
        <InactivateConfirm
          doctors={[...picked.values()]}
          supCount={supCount}
          checking={checking}
          allSup={allSup}
          remark={remark}
          onRemark={setRemark}
          onCancel={() => {
            setAsking(false);
            setError("");
          }}
          onSend={inactivate}
          sending={sending}
          error={error}
          light={light}
        />
      ) : null}
    </>
  ) : null;

  return {
    selecting,
    toggleSelecting,
    stop: reset,
    // Ticked count and Clear all (untick everyone, back to the normal list).
    count: n,
    clearAll: reset,
    isPicked: (key) => picked.has(key),
    // key -> doctor, for the map's ticked pins and cards.
    picked,
    canPick: (key) => !done.has(key),
    tagOf: (key) => (done.has(key) ? IN_LIST_TAG : ""),
    toggle,
    longPress,
    // The list's one button: Select all turns Select mode on with every
    // doctor ticked; once they all are it reads Clear all.
    allOn: selecting && allOn,
    selectAll: () => {
      if (!selecting) setSelecting(true);
      selectAll();
    },
    bar,
  };
}

/**
 * Select mode's controls (design B, 15 Dec 2026): a dark strip across the top
 * (✕, "N selected", Select all) and one round + button bottom-right with the
 * count. Tapping + fans the actions out above it as plain text buttons; ✕ or
 * a tap outside folds them away. The button keeps the class "dls-bar": the map
 * (doctorMap.js) stops above it.
 */
function SelectionBar({ n, allOn, onCancel, onSelectAll, onInactivate, onPlan, onAsk, onTag, sending }) {
  const off = !n || sending;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (off) setOpen(false);
  }, [off]);
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  const run = (fn) => () => {
    setOpen(false);
    fn?.();
  };
  const acts = [
    onPlan ? { k: "plan", label: "Add to plan", fn: onPlan } : null,
    onAsk ? { k: "ask", label: "Ask to plan", fn: onAsk } : null,
    onTag ? { k: "tag", label: "Tag", fn: onTag } : null,
    DOCTOR_FEATURES.inactivate ? { k: "ina", label: "Inactivate", fn: onInactivate, red: true } : null,
  ].filter(Boolean);
  return (
    <>
      <style href="elbrit-doctor-selbar" precedence="default">{BAR_CSS}</style>
      {/* The navy "N selected" strip at the top is gone (the user, 15 Dec 2026):
          Select all / Clear all sits by the doctor count, and unticking the
          last doctor ends Select mode. */}
      <span aria-live="polite" className="sr-only">{n ? `${n} selected` : ""}</span>
      {open ? <div aria-hidden="true" className="dls-scrim" onClick={() => setOpen(false)} /> : null}
      {open ? (
        <div role="menu" aria-label="Actions for the selected doctors" className="dls-dial">
          {acts.map((x, i) => (
            <button
              key={x.k}
              type="button"
              role="menuitem"
              onClick={run(x.fn)}
              className={`dls-press dls-di${x.red ? " dls-di-red" : ""}`}
              style={{ animationDelay: `${(acts.length - 1 - i) * 35}ms` }}
            >
              {x.label}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => !off && setOpen((o) => !o)}
        aria-disabled={off || undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={open ? "Close actions" : n ? `Actions for ${n} selected` : "Select doctors first"}
        className={`dls-press dls-bar dls-fab${open ? " dls-fab-open" : ""}${off ? " dls-fab-off" : ""}`}
      >
        {/* A menu's three dots (the user, 15 Dec 2026); ✕ while the menu is open. */}
        {open ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" className="dls-plus">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="dls-plus">
            <circle cx="12" cy="5" r="2.1" />
            <circle cx="12" cy="12" r="2.1" />
            <circle cx="12" cy="19" r="2.1" />
          </svg>
        )}
        {n ? <span className="dls-badge">{n > 99 ? "99+" : n}</span> : null}
      </button>
    </>
  );
}

/**
 * Inactivate's confirm: the doctors, where they go, the optional remarks and
 * ERP's error if it refused. A bottom sheet on a phone, a centred dialog from
 * 768px. Nothing is sent until "Inactivate N".
 */
function InactivateConfirm({ doctors, supCount, checking, allSup, remark, onRemark, onCancel, onSend, sending, error, light }) {
  const n = doctors.length;
  const sheetRef = useRef(null);
  useSheetPublish(sheetRef);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape" && !sending) onCancel();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onCancel, sending]);
  if (typeof document === "undefined") return null;
  const word = n === 1 ? "doctor" : "doctors";
  const note = checking
    ? "Checking which of them are supporting…"
    : supCount === 0
      ? ""
      : allSup
        ? n === 1
          ? "This doctor is supporting, so it goes to the RBM."
          : "All of them are supporting, so they go to the RBM."
        : `${supCount} of them ${supCount === 1 ? "is" : "are"} supporting, so ${supCount === 1 ? "it goes" : "they go"} to the RBM.`;
  return createPortal(
    <div className={`dls-dim${light ? " dls-light" : ""}`} onClick={() => !sending && onCancel()}>
      <style href="elbrit-doctor-selbar" precedence="default">{BAR_CSS}</style>
      <div role="dialog" aria-modal="true" aria-labelledby="dls-c-title" ref={sheetRef} className="dls-sheet" onClick={(e) => e.stopPropagation()}>
        <span aria-hidden="true" className="dls-grab" />
        <h3 id="dls-c-title" className="dls-h">{`Inactivate ${n} ${word}?`}</h3>
        <p className="dls-sub">{n === 1 ? "It goes to the Inactivation list." : "They go to the Inactivation list."}</p>
        <div className="dls-names">
          {doctors.slice(0, 12).map((d) => (
            <span key={d.key} className="dls-name">{d.name || d.code}</span>
          ))}
          {n > 12 ? <span className="dls-name dls-more">{`+${n - 12} more`}</span> : null}
        </div>
        {note ? <p className="dls-note">{note}</p> : null}
        <label className="dls-rem">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#98a2b3" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
            <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
          </svg>
          <input
            className="dls-in"
            aria-label="Remarks for inactivation (optional)"
            placeholder="Remarks (optional)"
            value={remark}
            onChange={(e) => onRemark(e.target.value)}
          />
        </label>
        {error ? <p role="alert" className="dls-err">{error}</p> : null}
        <div className="dls-two">
          <button type="button" onClick={onCancel} disabled={sending} className="dls-press dls-cancel">Cancel</button>
          <button type="button" onClick={onSend} disabled={sending || !n} aria-busy={sending || undefined} className={`dls-press dls-go${allSup ? " dls-force" : ""}`}>
            {sending ? "Sending…" : `${allSup ? "Force inactivate" : "Inactivate"} ${n}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
