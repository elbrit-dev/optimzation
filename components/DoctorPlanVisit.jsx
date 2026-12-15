import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import { DOCTOR_FONT, initialsOf, specialityLabel, toneOf } from "./doctorRow";
import { useSheetPublish } from "./doctorSheetSignal";
import {
  bindPlanner,
  dayChecks,
  dayLabel,
  doctorRows,
  deriveSeat,
  doctorsOfHq,
  hqFor,
  loadMonth,
  loadTeam,
  planDays,
  savePlan,
} from "./doctorPlanVisit";

/**
 * DoctorPlanVisit -- "Plan a visit" for one or more doctors, from the Doctor
 * page, without opening the planner. A bottom sheet on a phone, a dialog on
 * a wide screen. The rules and the save are the planner's
 * (doctorPlanVisit.js); leave and conference are not planned here.
 *
 * Props
 *   doctors   [{ code, name, speciality }] -- code is the Lead name (DR-...)
 *   erpUrl, authToken, me   the page's ERP address, token and layout data
 *   saveOn    write to ERP; off: every check runs, then "Demo – not saved"
 *   flash     the page's toast: flash(text, demo)
 *   onClose   close the sheet
 *   light     no dark overlay (the Map view: its doctor card rises above the sheet)
 *   onDone    (codes, day) after the visits are planned
 */
export default function DoctorPlanVisit({ doctors, erpUrl, authToken, me, saveOn = false, light = false, flash, onClose, onDone }) {
  const [state, setState] = useState({ status: "loading", team: null, events: [], error: "" });
  const [dayKey, setDayKey] = useState("");
  const [hqPick, setHqPick] = useState("");
  const [hqLists, setHqLists] = useState({}); // hq -> list | null (failed)
  const [fixes, setFixes] = useState({}); // code -> another HQ of yours to plan it in
  const [left, setLeft] = useState(() => doctors); // doctors still to save
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const failedOnce = useRef(false);
  const daysRef = useRef(null);
  const sheetRef = useRef(null);
  useSheetPublish(sheetRef);

  // Load the team (who you are, your HQs, who it is shared with) and this
  // month's planner events.
  useEffect(() => {
    let alive = true;
    if (!bindPlanner({ erpUrl, authToken, me })) {
      setState({ status: "error", team: null, events: [], error: "Your sign-in details are missing, so a visit can't be planned here." });
      return undefined;
    }
    Promise.all([loadTeam(), loadMonth()])
      .then(([team, events]) => {
        if (alive) setState({ status: "ready", team, events, error: "" });
      })
      .catch(() => {
        if (alive) setState({ status: "error", team: null, events: [], error: "Couldn't load your planner. Check the internet and try again." });
      });
    return () => {
      alive = false;
    };
  }, [erpUrl, authToken, me]);

  const ready = state.status === "ready";
  const seat = useMemo(() => (ready ? deriveSeat(state.team) : null), [ready, state.team]);
  const days = useMemo(() => (ready ? planDays() : []), [ready]);
  const codes = useMemo(() => left.map((d) => d.code), [left]);
  const names = useMemo(() => Object.fromEntries(doctors.map((d) => [d.code, d.name])), [doctors]);

  // Each day's HQ: the reader's pick on the chosen day, else the planner's.
  const hqOfDay = useCallback(
    (day, chosen) => {
      const h = hqFor(seat, state.events, day);
      return chosen && hqPick && h.options.includes(hqPick) ? { ...h, hq: hqPick } : h;
    },
    [seat, state.events, hqPick],
  );

  // The doctors of every HQ the days use, loaded once each.
  useEffect(() => {
    if (!seat) return;
    const wanted = new Set(days.map((d) => hqFor(seat, state.events, d).hq).filter(Boolean));
    if (hqPick) wanted.add(hqPick);
    seat.ownHqOptions.forEach((o) => o?.value && wanted.add(o.value));
    wanted.forEach((hq) => {
      if (hq in hqLists) return;
      setHqLists((m) => (hq in m ? m : { ...m, [hq]: undefined }));
      doctorsOfHq(seat, hq).then((list) => setHqLists((m) => ({ ...m, [hq]: list })));
    });
  }, [seat, days, state.events, hqPick, hqLists]);

  // The day's own checks (leave, HQ) and each doctor's row, so one doctor
  // can't block the others (the user, 2026-12-14).
  const statusOf = useCallback(
    (day, chosen) => {
      const h = hqOfDay(day, chosen);
      const hqList = h.hq ? hqLists[h.hq] : null;
      const dc = dayChecks({ seat, events: state.events, day, hq: h.hq, hqList, codes, names, perDoctor: true });
      const rows = doctorRows({ events: state.events, day, hq: h.hq, hqList, codes, lists: hqLists, options: h.options });
      const okN = rows.filter((r) => r.state === "ok").length;
      const wait = rows.some((r) => r.state === "wait") || dc.checks.some((c) => c.state === "wait");
      return { ...h, ...dc, rows, okN, wait };
    },
    [hqOfDay, seat, state.events, hqLists, codes, names],
  );

  // Start on the first day that can be planned, else the first day.
  useEffect(() => {
    if (!ready || dayKey || !days.length) return;
    const allLoaded = days.every((d) => {
      const hq = hqFor(seat, state.events, d).hq;
      return !hq || hqLists[hq] !== undefined;
    });
    if (!allLoaded) return;
    const fits = (d, all) => {
      const st = statusOf(d, false);
      return !st.refusal && (all ? st.okN === codes.length : st.okN > 0);
    };
    const first = days.find((d) => fits(d, true)) ?? days.find((d) => fits(d, false)) ?? days[0];
    setDayKey(first.toISOString());
  }, [ready, dayKey, days, seat, state.events, hqLists, statusOf, codes.length]);

  const day = days.find((d) => d.toISOString() === dayKey) ?? null;
  const cur = day ? statusOf(day, true) : null;
  const waiting = Boolean(cur?.wait);
  // Who gets planned: doctors that pass, plus doctors moved to another of your HQs.
  const plan = cur
    ? cur.rows.flatMap((r) =>
        r.state === "ok"
          ? [{ code: r.code, hq: cur.hq }]
          : r.fixHq && fixes[r.code] === r.fixHq
            ? [{ code: r.code, hq: r.fixHq }]
            : [],
      )
    : [];
  const skipped = left.filter((d) => !plan.some((p) => p.code === d.code));
  const canSave = Boolean(day && cur && !cur.refusal && !waiting && plan.length && !saving);

  // Keep the chosen day chip in view.
  useEffect(() => {
    const row = daysRef.current;
    const chip = row?.querySelector('[aria-pressed="true"]');
    if (row && chip) {
      const x = chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2;
      row.scrollTo({ left: Math.max(0, x), behavior: "auto" });
    }
  }, [dayKey]);

  // Close on Escape.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const shareNames = useMemo(() => {
    if (!seat || !state.team) return [];
    const byEmail = new Map(state.team.employeeOptions.map((e) => [String(e.email ?? "").toLowerCase(), e.label]));
    return seat.shareWith.map((m) => byEmail.get(String(m).toLowerCase()) || m);
  }, [seat, state.team]);

  const save = async () => {
    if (!canSave) return;
    setErr("");
    let team = state.team;
    // The planner never saves a visit that reaches no manager: with the team
    // list incomplete, load it once more (dialog onSubmit).
    if (!team.ready) {
      team = await loadTeam();
      if (team.ready) {
        setState((s) => ({ ...s, team }));
        setErr("Your team list has just loaded. Please press Plan visit again.");
        return;
      }
      if (!seat.shareWith.length) {
        setErr("Couldn't load your team list, so this can't reach your managers yet. Check the internet and try again.");
        return;
      }
    }
    // One save per HQ: most doctors in the day's HQ, any moved ones in theirs.
    const groups = new Map();
    plan.forEach((p) => {
      if (!groups.has(p.hq)) groups.set(p.hq, []);
      groups.get(p.hq).push(p.code);
    });
    const label = dayLabel(day);
    const hqText = [...groups.keys()].join(", ");
    const skipText = skipped.length ? ` · ${skipped.length} skipped` : "";
    const visits = (n) => (n === 1 ? "Visit" : `${n} visits`);
    if (!saveOn) {
      flash?.(`${visits(plan.length)} planned · ${label} · ${hqText}${skipText}`, true);
      onDone?.(plan.map((p) => p.code), day);
      onClose?.();
      return;
    }
    setSaving(true);
    const saved = [];
    const failed = [];
    for (const [hq, cs] of groups) {
      const list = hqLists[hq] || [];
      const picked = cs.map((c) => list.find((x) => x.value === c)).filter(Boolean);
      const res = await savePlan({ team, seat, day, hq, doctors: picked, retry: failedOnce.current });
      saved.push(...res.saved);
      failed.push(...res.failed);
    }
    setSaving(false);
    if (saved.length) onDone?.(saved, day);
    if (!failed.length) {
      flash?.(`${visits(saved.length)} planned · ${label} · ${hqText}${skipText}`);
      onClose?.();
      return;
    }
    // Keep only the doctors that did not save, so a retry can't duplicate.
    failedOnce.current = true;
    setLeft((l) => l.filter((d) => !saved.includes(d.code)));
    setFixes({});
    const reason = failed[0].message;
    setErr(
      saved.length
        ? `Planned ${saved.length} of ${saved.length + failed.length}. Press Plan visit again for the rest. ${reason}`
        : `Couldn't plan the visit. ${reason}`,
    );
  };

  const one = left.length === 1 ? left[0] : null;
  const tone = toneOf(one?.speciality).hex;
  const title = one ? one.name : `${left.length} doctors`;
  const saveText = saving
    ? "Planning…"
    : day && cur && !cur.refusal && plan.length
      ? `${plan.length > 1 ? `Plan ${plan.length} visits` : "Plan visit"} · ${dayLabel(day)}`
      : left.length > 1 ? `Plan ${left.length} visits` : "Plan visit";

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="dpv-root" style={{ ...DOCTOR_FONT, ...S.back, ...(light ? S.backLight : null) }} onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose?.()}>
      <style href="elbrit-doctor-plan-visit" precedence="default">{CSS}</style>
      <div role="dialog" aria-modal="true" aria-label="Plan a visit" ref={sheetRef} className="dpv-sheet" style={{ ...S.sheet, ...(light ? S.sheetLight : null) }}>
        <div className="dpv-grab" style={S.grab} aria-hidden="true" />
        <div style={S.head}>
          {one ? (
            <span aria-hidden="true" style={{ ...S.av, background: tone.avatar, color: tone.text }}>{initialsOf(one.name)}</span>
          ) : (
            <span aria-hidden="true" style={{ ...S.av, background: "#f3f4f6", color: "#4a5565" }}>{left.length}</span>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={S.title}>Plan a visit</div>
            <div style={S.sub}>
              <span style={S.ellipsis}>{title}</span>
              {one && one.speciality ? (
                <span style={{ ...S.spec, background: tone.chip, color: tone.text }}>{specialityLabel(one.speciality)}</span>
              ) : null}
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" style={S.x}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {!one && left.length > 1 ? <div style={S.names}>{left.map((d) => d.name).join(" · ")}</div> : null}

        {state.status === "loading" ? (
          <div style={S.loading}>
            <span className="dpv-spin" aria-hidden="true" />
            Loading your planner…
          </div>
        ) : state.status === "error" ? (
          <div role="alert" style={S.warn}>{state.error}</div>
        ) : (
          <>
            <div style={S.lbl}>Day</div>
            <div ref={daysRef} role="group" aria-label="Day" className="dpv-days" style={S.days}>
              {days.map((d) => {
                const st = statusOf(d, d.toISOString() === dayKey);
                const on = d.toISOString() === dayKey;
                const wait = st.wait;
                const none = Boolean(st.refusal) || st.okN === 0;
                const dot = wait ? "#cbd2de" : none ? "#dc2626" : st.okN < codes.length ? "#d97706" : "#16a34a";
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${dayLabel(d)}${st.refusal ? `: ${st.refusal}` : wait ? "" : `: ${st.okN} of ${codes.length} can be planned`}`}
                    onClick={() => {
                      setDayKey(d.toISOString());
                      setHqPick("");
                      setFixes({});
                      setErr("");
                    }}
                    className="dpv-day"
                    style={{ ...S.day, ...(on ? S.dayOn : null) }}
                  >
                    <span style={{ ...S.dow, ...(on ? { color: "#c9cff0" } : null) }}>{dayLabel(d).slice(0, 3).toUpperCase()}</span>
                    <b style={S.dnum}>{d.getDate()}</b>
                    <i aria-hidden="true" style={{ ...S.dot, background: dot }} />
                  </button>
                );
              })}
            </div>

            {cur ? (
              <>
                <div style={S.lbl}>HQ</div>
                {cur.options.length > 1 ? (
                  <select
                    value={cur.hq || ""}
                    onChange={(e) => {
                      setHqPick(e.target.value);
                      setFixes({});
                      setErr("");
                    }}
                    aria-label="HQ"
                    style={S.select}
                  >
                    {!cur.hq ? <option value="">Pick the HQ</option> : null}
                    {cur.options.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                ) : (
                  <div style={S.field}>
                    <span>{cur.hq || "No HQ"}</span>
                    <small style={S.small}>{cur.fromPlan ? "From your HQ Tour Plan" : cur.hq ? "Your HQ" : ""}</small>
                  </div>
                )}

                <div style={S.lbl}>Checks</div>
                <ul style={S.checks}>
                  {cur.checks.map((c, i) => (
                    <li key={i} style={S.ck}>
                      <span aria-hidden="true" style={{ ...S.ckDot, color: c.state === "ok" ? "#15803d" : c.state === "no" ? "#b42318" : "#98a2b3" }}>
                        {c.state === "ok" ? <Check size={13} strokeWidth={3} /> : c.state === "no" ? <X size={13} strokeWidth={3} /> : "…"}
                      </span>
                      <span>{c.text}</span>
                    </li>
                  ))}
                  <li style={S.ck}>
                    <span aria-hidden="true" style={{ ...S.ckDot, color: "#98a2b3" }}>i</span>
                    <span>
                      {shareNames.length
                        ? `Shared with ${shareNames.join(", ")}, as in the planner`
                        : "Shared with your managers, as in the planner"}
                    </span>
                  </li>
                </ul>

                <div style={S.lbl}>{`Doctors · ${plan.length} of ${left.length} can be planned`}</div>
                <ul style={S.checks}>
                  {cur.rows.map((r) => {
                    const d = left.find((x) => x.code === r.code);
                    const moved = Boolean(r.fixHq && fixes[r.code] === r.fixHq);
                    const st = moved ? "ok" : r.state;
                    return (
                      <li key={r.code} style={S.drow}>
                        <span aria-hidden="true" style={{ ...S.ckDot, color: st === "ok" ? "#15803d" : st === "no" ? "#b42318" : "#98a2b3" }}>
                          {st === "ok" ? <Check size={13} strokeWidth={3} /> : st === "no" ? <X size={13} strokeWidth={3} /> : "…"}
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={S.dname}>{d?.name || r.code}</span>
                          <span style={S.why}>{moved ? `Planned in ${r.fixHq}` : r.state === "no" && r.fixHq ? `${r.why} · one of ${r.fixHq}'s` : r.why}</span>
                        </span>
                        {r.fixHq ? (
                          <button
                            type="button"
                            aria-pressed={moved}
                            onClick={() => setFixes((m) => ({ ...m, [r.code]: moved ? "" : r.fixHq }))}
                            style={{ ...S.fix, ...(moved ? S.fixOn : null) }}
                          >
                            {moved ? "Undo" : `Plan in ${String(r.fixHq).replace(/^HQ-/, "")}`}
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {skipped.length && plan.length && !cur.refusal && !waiting ? (
                  <div style={S.note}>{`${skipped.map((x) => x.name || x.code).join(", ")} ${skipped.length === 1 ? "is" : "are"} skipped.`}</div>
                ) : null}
              </>
            ) : (
              <div style={S.loading}>
                <span className="dpv-spin" aria-hidden="true" />
                Checking the days…
              </div>
            )}

            {err ? <div role="alert" style={S.warn}>{err}</div> : null}

            <button type="button" onClick={save} disabled={!canSave} className="dpv-save" style={{ ...S.save, ...(canSave ? null : S.saveOff) }}>
              {saveText}
            </button>
            {!saveOn ? <div style={S.note}>Demo – not saved</div> : null}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

const CSS = `
.dpv-days::-webkit-scrollbar{display:none}
@keyframes dpvUp{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
@keyframes dpvSpin{to{transform:rotate(360deg)}}
.dpv-sheet{animation:dpvUp .22s cubic-bezier(.22,1,.36,1)}
.dpv-spin{width:16px;height:16px;border-radius:50%;border:2px solid #dcd7fe;border-top-color:#432dd7;animation:dpvSpin .8s linear infinite;display:inline-block}
.dpv-day:focus-visible,.dpv-save:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
@media (min-width:768px){
.dpv-root{align-items:center!important;justify-content:center!important}
.dpv-sheet{border-radius:20px!important;width:440px!important;max-width:calc(100% - 32px)!important}
.dpv-grab{display:none}
}
@media (prefers-reduced-motion:reduce){.dpv-sheet,.dpv-spin{animation:none!important}}
`;

const S = {
  back: { position: "fixed", inset: 0, zIndex: 3000, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "flex-end", justifyContent: "center" },
  backLight: { background: "transparent" },
  sheetLight: { boxShadow: "0 -12px 36px -10px rgba(30,42,90,.42), 0 0 0 1px rgba(30,42,90,.06)" },
  sheet: {
    width: "100%",
    maxHeight: "88vh",
    overflowY: "auto",
    boxSizing: "border-box",
    background: "#fff",
    borderRadius: "22px 22px 0 0",
    padding: "10px 16px 18px",
    boxShadow: "0 -10px 30px rgba(0,0,0,.15)",
    color: "#1e2a5a",
  },
  grab: { width: 40, height: 4, borderRadius: 9, background: "#d5d9e3", margin: "0 auto 10px" },
  head: { display: "flex", alignItems: "center", gap: 10, marginBottom: 4 },
  av: { flex: "none", width: 42, height: 42, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 15 },
  title: { fontWeight: 800, fontSize: 16.5 },
  sub: { display: "flex", alignItems: "center", gap: 7, fontSize: 13, color: "#4a5565", marginTop: 2, minWidth: 0 },
  ellipsis: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
  spec: { flex: "none", fontWeight: 800, fontSize: 11, padding: "2px 7px", borderRadius: 7 },
  x: { flex: "none", width: 34, height: 34, borderRadius: "50%", border: 0, background: "#f1f3f8", color: "#5b6577", display: "grid", placeItems: "center", cursor: "pointer" },
  names: { fontSize: 12.5, color: "#4a5565", lineHeight: 1.45, margin: "6px 0 0" },
  lbl: { fontSize: 11.5, fontWeight: 800, color: "#6a7282", letterSpacing: ".04em", textTransform: "uppercase", margin: "14px 0 7px" },
  days: { display: "flex", gap: 7, overflowX: "auto", scrollbarWidth: "none", paddingBottom: 2 },
  day: {
    flex: "none",
    width: 54,
    border: "1px solid #e3e6f0",
    borderRadius: 12,
    padding: "6px 0 7px",
    textAlign: "center",
    background: "#fff",
    color: "#1e2a5a",
    cursor: "pointer",
    fontFamily: "inherit",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  dayOn: { background: "#1e2a5a", borderColor: "#1e2a5a", color: "#fff" },
  dow: { fontSize: 10.5, color: "#6a7282", fontWeight: 700 },
  dnum: { fontSize: 16 },
  dot: { width: 6, height: 6, borderRadius: "50%", marginTop: 4 },
  field: { display: "flex", flexDirection: "column", gap: 1, border: "1px solid #e3e6f0", borderRadius: 12, padding: "10px 12px", fontSize: 13.5, fontWeight: 700 },
  small: { fontWeight: 600, color: "#6a7282", fontSize: 11.5 },
  select: { width: "100%", height: 44, border: "1px solid #e3e6f0", borderRadius: 12, padding: "0 10px", fontSize: 13.5, fontWeight: 700, color: "#1e2a5a", background: "#fff", fontFamily: "inherit" },
  checks: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 },
  ck: { display: "flex", gap: 9, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.35, color: "#364153" },
  ckDot: { flex: "none", width: 18, height: 18, display: "grid", placeItems: "center", fontSize: 13, fontWeight: 800, marginTop: 0 },
  drow: { display: "flex", alignItems: "center", gap: 9, padding: "7px 0", borderBottom: "1px solid #f1f2f6" },
  dname: { display: "block", fontSize: 13, fontWeight: 700, color: "#1e2a5a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  why: { display: "block", fontSize: 11.5, color: "#6a7282", lineHeight: 1.35 },
  fix: { flex: "none", height: 30, padding: "0 10px", borderRadius: 9, border: "1px solid #d7dbe3", background: "#fff", color: "#1e2a5a", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" },
  fixOn: { background: "#f3f4f6" },
  warn: { background: "#fff1f1", border: "1px solid #fecaca", color: "#b91c1c", borderRadius: 12, padding: "9px 11px", fontSize: 12.5, fontWeight: 600, marginTop: 12, lineHeight: 1.4 },
  loading: { display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "#4a5565", padding: "22px 2px" },
  save: { width: "100%", marginTop: 14, height: 48, borderRadius: 14, border: 0, background: "#1e2a5a", color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit" },
  saveOff: { background: "#d5d9e3", cursor: "default" },
  note: { fontSize: 11.5, color: "#6a7282", textAlign: "center", marginTop: 8 },
};
