"use client";

/* TA/DA approvals -- the "Approve" drawer (16 Dec 2026, the user's design, artifact "TA/DA approve
   drawer"). The approver ticks days on the list, taps Approve, and this opens with only those
   days, in the rep's own month-summary look (field-sheets.jsx KpiSheet): a grey card, a white
   panel with the TA + DA total and its bar, then Date · Place · TA · DA.
     - every paid day is a row, outstation days too: km (HQ / EQ: edit -> TA at the day's own
       rate) and DA (edit) behind a pencil; stay / ticket / food as chips on their day
     - each day's doctors by area, from the rep's Field Expense Day ("Field Trip Officer API" visits)
     - "To check": km above the shortest claim to the same place this month, or a paid travel day
       with no doctor visit
     - any change needs one reason, typed once for all; amounts only go DOWN (the ERP refuses more) */

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchClaimVisits } from "./data/claimsApi";
import { Sheet } from "./ui";
import { fitPx } from "./settleApprovals";

const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const OS_TYPES = new Set(["OS", "OS-HQ", "OS-EQ", "EQ-HQ", "EQ-EQ"]);
const iso = (d) => String(d || "").slice(0, 10);
const dayNo = (d) => String(Number(iso(d).slice(8, 10)));
const amt = (l) => Number(l.amount) || 0;
const sumOf = (ls) => ls.reduce((a, l) => a + amt(l), 0);

/* "HQ Chennai → Perambur → Kundrathur (56 km)" -> { place: "Kundrathur", km: 56 } (as ApprovalViews) */
export const placeOf = (route) => {
  const stops = String(route || "").split("→").map((s) => s.trim()).filter(Boolean);
  const last = stops[stops.length - 1] || "";
  const m = /\((\d+(?:\.\d+)?)\s*km\)/.exec(last);
  return { place: last.replace(/\(.*?\)/, "").replace(/^HQ[-\s]*/i, "").trim(), km: m ? Math.round(Number(m[1])) : null };
};

/* the claim lines to write for a new total: the cut comes off the last line first */
function cutLines(lines, total) {
  let cut = Math.max(0, Math.round(sumOf(lines) - total));
  const out = [];
  for (const l of [...lines].reverse()) {
    if (!cut) break;
    const take = Math.min(cut, amt(l));
    cut -= take;
    out.push({ row: l.name, amount: Math.round(amt(l) - take) });
  }
  return out;
}

/* the picked blocks -> one row per paid day (16 Dec 2026, the user: an outstation trip too is
   day by day, its stay / ticket on the day they are for). A line dated on no paid day goes to
   the paid day before it (else the first), so every rupee shows on some row. */
function rowsOf(blocks) {
  const rows = [];
  for (const t of blocks) {
    const parts = t.local ? t.parts.filter((p) => p.state === "sent") : [t];
    for (const p of parts) {
      const days = p.days.filter((d) => Number(d.total) > 0).sort((a, b) => iso(a.date).localeCompare(iso(b.date)));
      if (!days.length) continue;
      const dates = days.map((d) => iso(d.date));
      const home = (l) => {
        const at = iso(l.expense_date);
        return dates.includes(at) ? at : [...dates].reverse().find((x) => x <= at) || dates[0];
      };
      for (const d of days) {
        const date = iso(d.date);
        const ls = p.lines.filter((l) => home(l) === date);
        const of = (type) => ls.filter((l) => l.expense_type === type);
        const { place: last, km } = placeOf(d.route);
        // an outstation day is where the rep worked: the last stop not at HQ (a return day ends at home)
        const away = String(d.route || "").split("→").map((x) => x.trim()).filter((x) => x && !/^HQ\b/i.test(x)).pop();
        const place = t.os ? (away ? placeOf(away).place : "") : last;
        const tag = t.os ? String(d.day_type || "OS").split("-") : [d.day_type === "HQ" ? "HQ" : "EQ"];
        rows.push({
          id: `${p.claim}|${date}`, block: t.id, claim: p.claim, os: !!t.os, from: date, to: date,
          place: place || (t.os ? t.title : "HQ"), km: t.os ? null : km, tag, days: [date],
          taLines: of("Travel"),
          daLines: of("Daily Allowance"),
          stay: sumOf(of("Stay")),
          food: sumOf(of("Food")),
          other: sumOf(ls.filter((l) => !["Travel", "Daily Allowance", "Stay", "Food"].includes(l.expense_type))),
        });
      }
    }
  }
  return rows.sort((a, b) => a.from.localeCompare(b.from));
}

const PEN = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);
const UNDO = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);
const CAR = (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 17h14M6 17l1.5-6.5A2 2 0 0 1 9.4 9h5.2a2 2 0 0 1 1.9 1.5L18 17" />
    <circle cx="7.5" cy="17.5" r="1.5" />
    <circle cx="16.5" cy="17.5" r="1.5" />
  </svg>
);
const TAG_TONE = { HQ: "hq1", EQ: "eql" };

/* a number that turns into an input only from its pencil */
function EditNum({ value, max, editing, onEdit, onDone, onChange, label, changed, suffix, chip }) {
  if (editing)
    return (
      <input
        className={chip ? "apd-in chip" : "apd-in"}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        autoFocus
        aria-label={label}
        defaultValue={value}
        onBlur={(e) => { onChange(e.target.value); onDone(); }}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }}
      />
    );
  return (
    <>
      {!chip && <button type="button" className="apd-pen" aria-label={`Edit ${label}`} onClick={onEdit}>{PEN}</button>}
      <b className={changed ? "chg" : undefined}>{value}{suffix}</b>
      {chip && <button type="button" className="apd-pen" aria-label={`Edit ${label}`} onClick={onEdit}>{PEN}</button>}
    </>
  );
}

export function ApproveDrawer({ conn, rep, month, blocks, monthDays = [], busy, onClose, onApprove, onSendBack }) {
  const rows = useMemo(() => rowsOf(blocks), [blocks]);
  const [visits, setVisits] = useState({}); // claim -> { date: { visits, places, other } }
  const [edit, setEdit] = useState({}); // row id -> { km, da }
  const [why, setWhy] = useState(""); // one reason for every change
  const [open, setOpen] = useState(""); // "<row id>|km" / "|da" being typed
  const [flt, setFlt] = useState("all");
  const [back, setBack] = useState(null); // the send-back reason, when asked

  // keyed by the claims' names: the picked blocks are a new array on every render of the page
  const claimKey = [...new Set(rows.map((r) => r.claim).filter(Boolean))].sort().join("|");
  const claims = useMemo(() => (claimKey ? claimKey.split("|") : []), [claimKey]);
  useEffect(() => {
    let alive = true;
    Promise.all(claims.map((c) => fetchClaimVisits(conn, c).then((v) => [c, v]))).then((all) => alive && setVisits(Object.fromEntries(all)));
    return () => {
      alive = false;
    };
  }, [conn, claims]);

  // the shortest km claimed to each place this month: "usually"
  const usual = useMemo(() => {
    const m = {};
    for (const d of monthDays) {
      const { place, km } = placeOf(d.route);
      if (place && km && !OS_TYPES.has(d.day_type)) m[place] = Math.min(m[place] ?? km, km);
    }
    return m;
  }, [monthDays]);

  const loaded = claims.every((c) => visits[c]);
  const view = rows.map((r) => {
    const e = edit[r.id] || {};
    const ta0 = sumOf(r.taLines);
    const da0 = sumOf(r.daLines);
    const kmNow = r.km != null && e.km != null ? e.km : r.km;
    const rate = r.km ? ta0 / r.km : 0;
    const ta = r.km && e.km != null ? Math.round(kmNow * rate) : ta0;
    const da = e.da != null ? e.da : da0;
    const changed = ta !== ta0 || da !== da0;
    const vd = r.days.map((d) => (visits[r.claim] || {})[d] || null);
    const areaMap = {};
    let docs = 0;
    for (const v of vd) {
      if (!v) continue;
      docs += Number(v.visits) || 0;
      for (const [town, n] of Object.entries(v.places || {})) areaMap[town] = (areaMap[town] || 0) + n;
    }
    const areas = Object.entries(areaMap).sort((a, b) => b[1] - a[1]);
    const otherWork = vd.map((v) => v?.other).filter(Boolean)[0] || "";
    const u = r.place && usual[r.place];
    const flag = !r.os && r.km && u && kmNow > u + Math.max(5, u * 0.1)
      ? `Usually ${u} km`
      : loaded && !r.os && ta0 > 0 && !docs && !otherWork
        ? "No doctor visit"
        : "";
    return { ...r, e, ta0, da0, kmNow, ta, da, changed, docs, areas, otherWork, flag };
  });

  const tot = view.reduce((a, r) => ({ ta: a.ta + r.ta, da: a.da + r.da, was: a.was + r.ta0 + r.da0 + r.stay + r.food + r.other, extra: a.extra + r.stay + r.food + r.other }), { ta: 0, da: 0, was: 0, extra: 0 });
  const total = tot.ta + tot.da + tot.extra;
  const diff = total - tot.was;
  const nDays = view.reduce((a, r) => a + r.days.length, 0);
  const km = view.reduce((a, r) => a + (r.kmNow || 0), 0);
  const docs = view.reduce((a, r) => a + r.docs, 0);
  const flags = view.filter((r) => r.flag).length;
  const nChanged = view.filter((r) => r.changed).length;
  const needWhy = nChanged > 0 && why.trim().length < 3;
  const shown = flt === "check" ? view.filter((r) => r.flag) : view;

  const set = (id, patch) => setEdit((m) => ({ ...m, [id]: { ...(m[id] || {}), ...patch } }));
  const reset = (id) => setEdit((m) => { const n = { ...m }; delete n[id]; return n; });
  const num = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));

  // what to write: per claim, the TA / DA lines at their new amounts, with the one reason
  const adjustments = () => {
    const by = new Map();
    for (const r of view) {
      if (!r.changed) continue;
      const lines = [...(r.ta !== r.ta0 ? cutLines(r.taLines, r.ta) : []), ...(r.da !== r.da0 ? cutLines(r.daLines, r.da) : [])];
      if (!lines.length) continue;
      if (!by.has(r.claim)) by.set(r.claim, { claim: r.claim, reason: why.trim(), lines: [] });
      by.get(r.claim).lines.push(...lines);
    }
    return [...by.values()];
  };

  const name = String(rep?.name || "").split(/\s+/)[0];
  const title = `${name} · ${MON[Number(month.slice(5, 7)) - 1]} · TA & DA`;
  const footer = back != null ? (
    <div className="apd-back">
      <textarea autoFocus rows={2} value={back} onChange={(e) => setBack(e.target.value)} placeholder="Why? They see this." aria-label="Why send back" />
      <div>
        <button type="button" className="apd-btn ghost" onClick={() => setBack(null)} disabled={!!busy}>Cancel</button>
        <button type="button" className="apd-btn red" disabled={back.trim().length < 3 || !!busy} onClick={() => onSendBack(back.trim())}>
          {busy === "back" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Send back
        </button>
      </div>
    </div>
  ) : (
    <div className="apd-foot">
      {nChanged > 0 && (
        <input className="apd-reason" value={why} onChange={(e) => setWhy(e.target.value)} placeholder={`Why changed? · ${nChanged} day${nChanged > 1 ? "s" : ""}`} aria-label="Why changed" />
      )}
      <div className="t">
        <span>{needWhy ? <em>Say why</em> : "To approve"}</span>
        <b>{inr(total)}</b>
      </div>
      <button type="button" className="apd-btn ghost" onClick={() => setBack("")} disabled={!!busy}>Send back</button>
      <button type="button" className="apd-btn" disabled={!!needWhy || !!busy} onClick={() => onApprove(adjustments())}>
        {busy === "ok" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Approve
      </button>
    </div>
  );

  return (
    <Sheet title={title} onClose={onClose} desktop="dialog" maxWidth={560} footer={footer}>
      <style>{APD_CSS}</style>
      <div className="apd">
        <div className="apd-card">
          <div className="apd-head">
            <span className="ic">{CAR}</span>
            <div>
              <h3>{nDays} days picked</h3>
              <p>
                {[km ? `${km} km` : null, loaded && docs ? `${docs} doctors` : null].filter(Boolean).join(" · ")}
                {loaded && docs ? <> · <b>{inr(total / docs)}</b>/doctor</> : null}
              </p>
            </div>
            <span className="pill">waiting for you</span>
          </div>

          <div className="apd-panel">
            <div className="apd-total">
              <div>
                <span>TA + DA</span>
                <b>{inr(total)}</b>
              </div>
              {diff !== 0 && (
                <span className="was">
                  <s>{inr(tot.was)}</s>
                  <i>{diff < 0 ? "−" : "+"}{inr(Math.abs(diff))}</i>
                </span>
              )}
            </div>
            <span className="apd-bar" role="img" aria-label={`TA ${inr(tot.ta)}, DA ${inr(tot.da)}${tot.extra ? `, bills ${inr(tot.extra)}` : ""}`}>
              {tot.ta > 0 && <i style={{ flex: tot.ta }} className="ta" />}
              {tot.da > 0 && <i style={{ flex: tot.da }} className="da" />}
              {tot.extra > 0 && <i style={{ flex: tot.extra }} className="bl" />}
            </span>
            <div className="apd-parts">
              <div><i className="ta" /><span><b>TA · travel</b><small>{km ? `${km} km` : "fare"}{view.some((r) => r.os && r.ta) ? " · tickets" : ""}</small></span><b>{inr(tot.ta)}</b></div>
              <div><i className="da" /><span><b>DA</b><small>{nDays} days</small></span><b>{inr(tot.da)}</b></div>
              {tot.extra > 0 && <div><i className="bl" /><span><b>Bills</b><small>stay · food</small></span><b>{inr(tot.extra)}</b></div>}
            </div>

            {flags > 0 && (
              <div className="apd-seg" role="group" aria-label="Show">
                <button type="button" aria-pressed={flt !== "check"} onClick={() => setFlt("all")}>All {rows.length}</button>
                <button type="button" aria-pressed={flt === "check"} onClick={() => setFlt("check")}><i />To check {flags}</button>
              </div>
            )}

            <div className="apd-table">
              <div className="apd-grid hd"><span>Date</span><span>Place</span><span className="r">TA</span><span className="r">DA</span><span /></div>
              {shown.map((r) => {
                return (
                  <div key={r.id} className="apd-row">
                    <div className="apd-grid">
                      <b className="dt">{dayNo(r.from)}</b>
                      <span className="pl">
                        <span className="nm">{r.place}</span>
                        <span className="tag">
                          {r.tag.map((w, i) => <span key={w + i} className={r.os ? (i ? "osl" : "os") : TAG_TONE[w]}>{w}</span>)}
                        </span>
                      </span>
                      <b className="r">{inr(r.ta)}</b>
                      <span className="r num">
                        <EditNum
                          label="DA"
                          value={open === `${r.id}|da` ? r.da : r.da.toLocaleString("en-IN")}
                          max={r.da0}
                          editing={open === `${r.id}|da`}
                          onEdit={() => setOpen(`${r.id}|da`)}
                          onDone={() => setOpen("")}
                          onChange={(v) => set(r.id, { da: num(v, r.da0) })}
                          changed={r.da !== r.da0}
                        />
                      </span>
                      {r.changed ? <button type="button" className="apd-undo" aria-label="Undo" title="Undo" onClick={() => reset(r.id)}>{UNDO}</button> : <span />}
                    </div>

                    <div className="apd-chips">
                      {r.km != null && r.ta0 > 0 && (
                        <span className="km" title={`Claimed ${r.km} km`}>
                          <EditNum
                            chip
                            label="km"
                            value={r.kmNow}
                            suffix=" km"
                            max={r.km}
                            editing={open === `${r.id}|km`}
                            onEdit={() => setOpen(`${r.id}|km`)}
                            onDone={() => setOpen("")}
                            onChange={(v) => set(r.id, { km: num(v, r.km) })}
                            changed={r.kmNow !== r.km}
                          />
                        </span>
                      )}
                      {r.stay > 0 && <span className="c stay">Stay <b>{inr(r.stay)}</b></span>}
                      {r.os && r.ta0 > 0 && <span className="c tkt">Ticket <b>{inr(r.ta0)}</b></span>}
                      {r.food > 0 && <span className="c food">Food <b>{inr(r.food)}</b></span>}
                      {r.other > 0 && <span className="c">Other <b>{inr(r.other)}</b></span>}
                      {r.areas.map(([town, n]) => <span key={town} className="c">{town} <b>{n}</b></span>)}
                      {!r.areas.length && r.docs > 0 && <span className="c">Doctors <b>{r.docs}</b></span>}
                      {r.otherWork && <span className="c">{r.otherWork}</span>}
                    </div>

                    {r.flag && <span className="apd-flag"><i />{r.flag}</span>}

                  </div>
                );
              })}
              <div className="apd-grid ft">
                <b className="span2">Total</b>
                <b className="r">{inr(tot.ta)}</b>
                <b className="r">{inr(tot.da)}</b>
                <span />
              </div>
            </div>

            <div className="apd-stand">
              <span><small>Claimed</small><b>{inr(tot.was)}</b></span>
              <span><small>Your change</small><b className="chg">{diff ? `${diff < 0 ? "−" : "+"}${inr(Math.abs(diff))}` : "—"}</b></span>
              <span><small>To approve</small><b className="hi">{inr(total)}</b></span>
            </div>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

const APD_CSS = fitPx(`
.apd{padding:2px 12px 16px;font-family:Inter,system-ui,sans-serif;color:#111827}
.apd-card{background:#f3f4f6;border-radius:22px;padding:8px 6px 10px}
.apd-head{display:flex;align-items:flex-start;gap:10px;padding:2px 4px 10px}
.apd-head .ic{width:42px;height:42px;flex:none;border-radius:16px;background:#fff;color:#2563eb;display:grid;place-items:center}
.apd-head>div{flex:1;min-width:0}
.apd-head h3{margin:0;font-size:16px;font-weight:800}
.apd-head p{margin:1px 0 0;font-size:13px;color:#4b5563;line-height:1.35}
.apd-head p b{color:#111827}
.apd-head .pill{flex:none;font-size:10.5px;font-weight:700;color:#b45309;background:#fffbeb;border-radius:999px;padding:2px 8px;margin-top:2px}
.apd-panel{background:#fff;border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:11px}
.apd-total{display:flex;align-items:flex-end;justify-content:space-between;gap:8px}
.apd-total>div>span{display:block;font-size:11px;font-weight:800;letter-spacing:.08em;color:#1e40af}
.apd-total>div>b{font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1.15}
.apd-total .was{display:flex;flex-direction:column;align-items:flex-end;gap:2px;padding-bottom:4px}
.apd-total .was s{font-size:12px;color:#6b7280}
.apd-total .was i{font-style:normal;font-size:11.5px;font-weight:700;color:#b45309;background:#fffbeb;border-radius:999px;padding:1px 8px}
.apd-bar{display:flex;height:8px;gap:2px;border-radius:999px;overflow:hidden;background:#f3f4f6}
.apd-bar i{display:block;border-radius:999px}
.apd i.ta{background:#2563eb}.apd i.da{background:#7dd3fc}.apd i.bl{background:#a5b4fc}
.apd-parts{display:flex;flex-direction:column;gap:8px}
.apd-parts>div{display:flex;align-items:center;gap:10px}
.apd-parts i{width:10px;height:10px;border-radius:999px;flex:none}
.apd-parts span{flex:1;min-width:0;display:flex;flex-direction:column}
.apd-parts span b{font-size:13px;font-weight:800}
.apd-parts small{font-size:11.5px;color:#6b7280}
.apd-parts>div>b{font-size:15px;font-weight:800}
.apd-seg{display:flex;gap:6px}
.apd-seg button{height:32px;padding:0 12px;border-radius:999px;font-size:12.5px;font-weight:700;border:1px solid #e5e7eb;background:#fff;color:#374151;display:flex;align-items:center;gap:5px;cursor:pointer}
.apd-seg button[aria-pressed=true]{border-color:#111827;background:#111827;color:#fff}
.apd-seg i,.apd-flag i{width:7px;height:7px;border-radius:999px;background:#f59e0b;flex:none}
.apd-table{border:1px solid #f3f4f6;border-radius:12px;overflow:hidden}
.apd-grid{display:grid;grid-template-columns:30px minmax(0,1fr) 54px 64px 18px;gap:6px;align-items:center}
.apd-grid.hd{padding:6px 8px;background:#f9fafb;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6b7280}
.apd-grid.ft{padding:8px 8px;border-top:1px solid #e5e7eb;background:#f9fafb;font-size:13px}
.apd-grid.ft .span2{grid-column:span 2;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#374151}
.apd-grid .r{text-align:right;font-size:12.5px;font-weight:700;font-variant-numeric:tabular-nums}
.apd-grid.ft .r{font-size:13px;font-weight:800}
.apd-row{border-top:1px solid #f3f4f6;padding:8px 8px;display:flex;flex-direction:column;gap:5px}
.apd-row .dt{font-size:13.5px;font-weight:700;white-space:nowrap}
.apd-row .pl{display:flex;align-items:center;gap:5px;min-width:0}
.apd-row .nm{font-size:13px;color:#374151;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.apd-row .tag{display:flex;flex:none;height:17px;border-radius:4px;overflow:hidden;font-size:9px;font-weight:800;line-height:17px}
.apd-row .tag>span{padding:0 4px}
.apd-row .tag>span+span{border-left:1px solid #fff}
.apd-row .tag .os{background:#4f46e5;color:#fff}.apd-row .tag .osl{background:#eef2ff;color:#4338ca}
.apd-row .tag .hq{background:#64748b;color:#fff}.apd-row .tag .eql{background:#f0f9ff;color:#075985}
.apd-row .tag .hq1{background:#f1f5f9;color:#475569}
.apd-row .num{display:flex;align-items:center;justify-content:flex-end;gap:2px;min-width:0}
.apd b.chg{color:#b45309}
.apd-pen{width:22px;height:24px;flex:none;border:0;padding:0;background:none;color:#2563eb;display:grid;place-items:center;cursor:pointer}
.apd-in{width:100%;min-width:0;height:24px;box-sizing:border-box;border:0;border-bottom:1.5px solid #2563eb;border-radius:0;background:#eff6ff;font:inherit;font-size:12.5px;font-weight:700;text-align:right;padding:0 2px;color:#111827;outline:none!important;box-shadow:none!important}
.apd-in.chip{width:34px;height:18px;font-size:11px;background:#fff}
.apd-in::-webkit-inner-spin-button,.apd-in::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.apd-in{-moz-appearance:textfield}
.apd-undo{width:18px;height:24px;border:0;padding:0;background:none;color:#b45309;display:grid;place-items:center;cursor:pointer}
.apd-chips{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.apd-chips .c{display:inline-flex;align-items:center;gap:3px;height:20px;border-radius:4px;padding:0 6px;font-size:10.5px;font-weight:600;white-space:nowrap;background:#f3f4f6;color:#374151}
.apd-chips .c b{font-weight:800}
.apd-chips .stay{background:#eef2ff;color:#4338ca}.apd-chips .tkt{background:#f0f9ff;color:#075985}
.apd-chips .food{background:#fffbeb;color:#92400e}.apd-chips .doc{background:#ecfdf5;color:#047857}
.apd-chips .km{display:inline-flex;align-items:center;gap:2px;height:22px;border-radius:4px;padding:0 2px 0 6px;background:#eff6ff;font-size:10.5px;font-weight:600;color:#1e40af}
.apd-chips .km b{font-size:11px;font-weight:800}
.apd-chips .km .apd-pen{width:20px;height:22px}
.apd-flag{display:flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;color:#b45309}
.apd-stand{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:0 4px}
.apd-stand small{display:block;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#6b7280}
.apd-stand b{font-size:14px;font-weight:800}
.apd-stand b.chg{color:#b45309}.apd-stand b.hi{color:#1d4ed8}
.apd-foot{display:flex;flex-wrap:wrap;align-items:center;gap:10px;width:100%;font-family:Inter,system-ui,sans-serif}
.apd-reason{flex:1 0 100%;height:40px;box-sizing:border-box;border:1px solid #d0d5dd;border-radius:10px;padding:0 12px;font:inherit;font-size:14px;color:#111827;background:#fff}
.apd-reason:focus{border-color:#2563eb;outline:none!important;box-shadow:none!important}
.apd-foot .t{flex:1;min-width:0;display:flex;flex-direction:column}
.apd-foot .t span{font-size:12px;color:#6b7280}
.apd-foot .t em{font-style:normal;font-weight:700;color:#b45309}
.apd-foot .t b{font-size:17px;font-weight:800;color:#111827}
.apd-btn{min-height:44px;padding:0 18px;border-radius:12px;border:0;background:#2563eb;color:#fff;font-size:15px;font-weight:700;display:flex;align-items:center;gap:6px;cursor:pointer;font-family:inherit}
.apd-btn:disabled{background:#e5e7eb;color:#6b7280;cursor:default}
.apd-btn.ghost{background:#f3f4f6;color:#111827}
.apd-btn.red{background:#d92d20}
.apd-btn.red:disabled{background:#fca5a5;color:#fff}
.apd-back{display:flex;flex-direction:column;gap:8px;width:100%;font-family:Inter,system-ui,sans-serif}
.apd-back textarea{width:100%;box-sizing:border-box;border:1px solid #d0d5dd;border-radius:10px;padding:8px 10px;font:inherit;font-size:14px;resize:none}
.apd-back>div{display:flex;gap:8px;justify-content:flex-end}
`);
