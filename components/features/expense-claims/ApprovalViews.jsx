"use client";

/* Approvals, one page per kind (27 Nov 2026, the owner) -- ?view=tada / ?view=nonrep / ?view=cars.
 *
 * TA/DA: the approver sees each rep's whole month live -- trips not sent yet and the bills uploaded
 * so far included ("Field Team Month API"). A trip is accepted or sent back once the rep sends it;
 * the month is approved only when every trip is sent and accepted ("Field Month Approve Gate"
 * holds the ERP to the same rule).
 * Non-reported days and car requests: the same layout -- people tabs, a date column, cards that
 * open -- each day / request decided on its own. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BedDouble, Car, Check, ChevronDown, ChevronLeft, ChevronRight, Fuel, Loader2, Lock, MessageSquare, Receipt, TrainFront, UtensilsCrossed, CalendarDays } from "lucide-react";
import {
  CAB_REMARK,
  addClaimComment,
  adjustTripTA,
  applyAction,
  approveCabClaim,
  cabBillCheck,
  decideCarRequest,
  decideLock,
  decideNonReport,
  decideTrip,
  fetchLockQueue,
  fetchCarQueue,
  fetchClaimsByRemark,
  fetchNonReportQueue,
  fetchTeamMonth,
  makeConn,
  sendBackCabClaim,
} from "./data/claimsApi";
import { parseTripTag } from "./fieldTrips";
import { CSS as EC_CSS, FONT_HREF, FilePreview, IC, Icon as SaIcon, billFile, useFileUrl } from "./ui";
import { SA_CSS, fitPx, Bar, P as SA_P, avColor, inrS, plural } from "./settleApprovals";
import { ClaimPeek } from "./claimPeek";
import { ApproveDrawer } from "./tadaApprove";
import { shortWhy } from "./settlement";
import { loggedUser } from "../support-report/data/erpClient";

const cn = (...a) => a.filter(Boolean).join(" ");
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const dOf = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00`);
const dd = (iso) => `${Number(String(iso).slice(8, 10))} ${MON[Number(String(iso).slice(5, 7)) - 1]}`;
const addDays = (iso, n) => {
  const t = dOf(iso);
  t.setDate(t.getDate() + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};
const daysBetween = (a, b) => Math.round((dOf(b) - dOf(a)) / 86400000);
const monthOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const prevMonth = () => {
  const t = new Date();
  t.setDate(1);
  t.setMonth(t.getMonth() - 1);
  return monthOf(t);
};
const shiftMonth = (m, n) => {
  const t = dOf(`${m}-01`);
  t.setMonth(t.getMonth() + n);
  return monthOf(t);
};
const monthLabel = (m) => `${MON[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const errText = (e) => String(e?.message || e || "Something went wrong").replace(/^[\w.]+Error:\s*/, "");

const COLORS = ["#2563eb", "#ea580c", "#db2777", "#7c3aed", "#0891b2", "#0f766e", "#b45309", "#16a34a", "#9333ea", "#dc2626"];
const colorOf = (s) => COLORS[[...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
const initials = (n) =>
  String(n || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
const firstName = (n) => String(n || "").split(/\s+/)[0];

export function viewOfUrl() {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("view");
  return v === "tada" || v === "nonrep" || v === "cars" || v === "unlock" ? v : null;
}

/* ------------------------------ shared pieces ------------------------------ */

/* a PC screen (27 Nov 2026): people down the left, the list in the middle, the opened one on the right */
function useWide() {
  const q = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/* people + the page body: the strip of avatars on top (the app shell already has its own left menu) */
// eslint-disable-next-line no-unused-vars
function Body({ wide, people, sel, onSel, children }) {
  return (
    <>
      <People list={people} sel={sel} onSel={onSel} />
      {children}
    </>
  );
}

/* the list: cards that open in place on a phone; on a PC a list on the left and the
   opened one in a panel on the right (the first one when none is picked) */
/* the columns fill the window down to the bottom bar (bottom = room kept for it) */
function useFit(wide, bottom = 76) {
  const ref = useRef(null);
  const [h, setH] = useState(null);
  useLayoutEffect(() => {
    if (!wide || !ref.current) return undefined;
    const fit = () => ref.current && setH(Math.max(320, Math.round(window.innerHeight - ref.current.getBoundingClientRect().top - bottom)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });
  return [ref, h];
}

function Split({ wide, items, open, setOpen, bottom }) {
  const [fitRef, fitH] = useFit(wide, bottom);
  if (!items.length) return <Empty>Nothing here.</Empty>;
  if (!wide)
    return (
      <div className="flex flex-col gap-2.5 px-3 pt-2">
        {items.map((it) => (
          <div key={it.id} className="flex gap-2">
            <Rail from={it.from} to={it.to} />
            <Card {...it.card} open={open === it.id} onToggle={() => setOpen(open === it.id ? null : it.id)}>
              {it.body}
            </Card>
          </div>
        ))}
      </div>
    );
  const cur = items.find((i) => i.id === open) || items[0];
  return (
    <div ref={fitRef} className="grid grid-cols-[minmax(320px,420px)_minmax(0,1fr)] gap-4 px-4 pt-3" style={fitH ? { height: fitH } : undefined}>
      <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto pb-3 pr-1">
        {items.map((it) => (
          <div key={it.id} className="flex gap-2">
            <Rail from={it.from} to={it.to} />
            <Card {...it.card} selected={cur.id === it.id} onToggle={() => setOpen(it.id)} />
          </div>
        ))}
      </div>
      <div className="min-h-0 self-start overflow-y-auto rounded-xl border border-gray-200 bg-white p-4" style={fitH ? { maxHeight: fitH - 12 } : undefined}>
        <div className="mb-3 flex items-start gap-3 border-b border-gray-100 pb-3">
          <span className="min-w-0 flex-1">
            <b className="block text-[17px] font-extrabold">
              {cur.card.tag && <span className={cn("mr-1.5 rounded px-1.5 py-px align-[2px] text-[10px] font-extrabold", cur.card.tag === "HQ" ? "bg-slate-100 text-slate-600" : "bg-indigo-50 text-indigo-700")}>{cur.card.tag}</span>}
              {cur.card.title}
            </b>
            <span className="text-[12.5px] text-gray-500">
              {cur.to && cur.to !== cur.from ? `${dd(cur.from)} – ${dd(cur.to)}` : dd(cur.from)}
              {cur.card.sub ? ` · ${cur.card.sub}` : ""}
            </span>
          </span>
          <span className="flex flex-col items-end gap-1">
            {cur.card.amount != null && <b className="text-[17px] font-extrabold">{inr(cur.card.amount)}</b>}
            {cur.card.label && <i className={cn("rounded-full px-2 py-px text-[11px] font-bold not-italic", CHIP[cur.card.state])}>{cur.card.label}</i>}
          </span>
        </div>
        {cur.body}
      </div>
    </div>
  );
}

function Page({ title, month, onMonth, children }) {
  return (
    <div className="mx-auto flex min-h-full w-full flex-col lg:max-w-none bg-[#f6f7f9] pb-6 font-[Inter,system-ui,sans-serif] text-gray-900">
      <div className="flex items-center gap-2 bg-white px-4 pb-2 pt-4">
        <h1 className="text-[22px] font-extrabold tracking-tight">{title}</h1>
        {month && (
          <span className="ml-1 inline-flex items-center rounded-lg border border-gray-200 text-[13px] font-semibold text-gray-600">
            <button type="button" aria-label="Previous month" className="px-1.5 py-1" onClick={() => onMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            {monthLabel(month)}
            <button type="button" aria-label="Next month" className="px-1.5 py-1" onClick={() => onMonth(shiftMonth(month, 1))}>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function People({ list, sel, onSel }) {
  if (!list.length) return null;
  return (
    <div className="flex gap-4 overflow-x-auto border-b border-gray-200 bg-white px-4 pb-2 pt-1">
      {list.map((p) => (
        <button key={p.id} type="button" onClick={() => onSel(p.id)} className="flex w-[64px] flex-none flex-col items-center gap-0.5 pb-1">
          <span
            className={cn("relative grid h-11 w-11 place-items-center rounded-full text-[13px] font-extrabold text-white", sel === p.id && "ring-2 ring-blue-600 ring-offset-2")}
            style={{ background: colorOf(p.name) }}
          >
            {initials(p.name)}
            {p.badge > 0 && (
              <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-white bg-blue-600 px-1 text-[9.5px] font-extrabold">
                {p.badge}
              </span>
            )}
          </span>
          <b className={cn("w-full truncate text-center text-[12px] font-bold", sel === p.id ? "text-blue-700" : "text-gray-700")}>{firstName(p.name)}</b>
          {p.sub && <small className={cn("text-[10px] font-semibold", p.subOk ? "text-green-600" : "text-gray-400")}>{p.sub}</small>}
          {sel === p.id && <i className="mt-0.5 h-[2px] w-10 rounded bg-blue-600" />}
        </button>
      ))}
    </div>
  );
}

function Filters({ items, sel, onSel }) {
  return (
    <div className="flex gap-2 overflow-x-auto px-4 pb-1 pt-3">
      {items.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onSel(f.id)}
          className={cn("flex-none rounded-full border px-3 py-1 text-[12.5px] font-bold", sel === f.id ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-700")}
        >
          {f.label} {f.n}
        </button>
      ))}
    </div>
  );
}

function Rail({ from, to }) {
  const a = dOf(from);
  const multi = to && to !== from;
  const b = multi ? dOf(to) : null;
  return (
    <div className="flex w-10 flex-none flex-col items-center pt-1 text-center">
      <small className="text-[9.5px] font-bold text-gray-500">{WD[a.getDay()]}</small>
      <b className="text-[19px] font-extrabold leading-tight">{a.getDate()}</b>
      {multi && (
        <>
          <i className="my-1 w-[2px] flex-1 rounded bg-gray-300" style={{ minHeight: 10 }} />
          <small className="text-[9.5px] font-bold text-gray-500">{WD[b.getDay()]}</small>
          <b className="text-[14px] font-extrabold leading-tight">{b.getDate()}</b>
        </>
      )}
    </div>
  );
}

const CHIP = {
  accepted: "bg-green-600 text-white",
  sent: "bg-green-100 text-green-700",
  back: "bg-red-100 text-red-700",
  notsent: "bg-gray-100 text-gray-600",
  waiting: "bg-gray-100 text-gray-600",
  partial: "bg-amber-50 text-amber-700",
  approved: "bg-green-600 text-white",
  rejected: "bg-red-100 text-red-700",
};
const EDGE = { partial: "border-l-amber-400", accepted: "border-l-green-500", sent: "border-l-green-500", back: "border-l-red-500", notsent: "border-l-gray-300", waiting: "border-l-amber-400", approved: "border-l-green-500", rejected: "border-l-red-500" };

function Card({ state, label, title, tag, sub, amount, open, selected, onToggle, children }) {
  return (
    <div className={cn("min-w-0 flex-1 rounded-xl border border-l-4 bg-white", EDGE[state], state === "notsent" && "border-dashed", (open || selected) && "border-blue-300", selected && "ring-2 ring-blue-500")}>
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
        <span className="min-w-0 flex-1">
          <b className="block text-[14px] font-bold leading-tight">
            {tag && <span className={cn("mr-1.5 rounded px-1.5 py-px align-[1px] text-[9.5px] font-extrabold", tag === "HQ" ? "bg-slate-100 text-slate-600" : "bg-indigo-50 text-indigo-700")}>{tag}</span>}
            {title}
          </b>
          {sub && <span className="mt-0.5 block text-[12px] text-gray-500">{sub}</span>}
        </span>
        <span className="flex flex-none flex-col items-end gap-1">
          {amount != null && <b className="text-[14px] font-extrabold">{inr(amount)}</b>}
          {label && <i className={cn("rounded-full px-2 py-px text-[10.5px] font-bold not-italic", CHIP[state])}>{label}</i>}
        </span>
        {selected === undefined && <ChevronDown className={cn("h-4 w-4 flex-none text-gray-400 transition-transform", open && "rotate-180")} />}
      </button>
      {open && children && <div className="border-t border-gray-100 px-3 pb-3 pt-2">{children}</div>}
    </div>
  );
}

function Actions({ busy, backLabel = "Send back", okLabel, onBack, onOk, reasonNeeded = true }) {
  const [back, setBack] = useState(false);
  const [why, setWhy] = useState("");
  if (back)
    return (
      <div className="mt-2 flex flex-col gap-2">
        <textarea autoFocus rows={2} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why? They see this." className="w-full rounded-lg border border-gray-300 p-2 text-[13px]" />
        <div className="flex gap-2">
          <button type="button" onClick={() => setBack(false)} className="flex-1 rounded-lg border border-gray-300 py-2 text-[13px] font-bold text-gray-700">
            Cancel
          </button>
          <button
            type="button"
            disabled={!!busy || (reasonNeeded && why.trim().length < 3)}
            onClick={() => onBack(why.trim())}
            className="flex-1 rounded-lg bg-red-600 py-2 text-[13px] font-bold text-white disabled:opacity-50"
          >
            {busy === "back" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : backLabel}
          </button>
        </div>
      </div>
    );
  return (
    <div className="mt-2 flex gap-2">
      <button type="button" disabled={!!busy} onClick={() => setBack(true)} className="flex-1 rounded-lg border border-red-200 bg-white py-2 text-[13px] font-bold text-red-700">
        {backLabel}
      </button>
      <button type="button" disabled={!!busy} onClick={onOk} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-green-600 py-2 text-[13px] font-bold text-white disabled:opacity-60">
        {busy === "ok" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        {okLabel}
      </button>
    </div>
  );
}

const Empty = ({ children }) => <p className="px-6 py-10 text-center text-[13px] text-gray-500">{children}</p>;
const Loading = () => (
  <div className="grid place-items-center py-16">
    <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
  </div>
);
const Err = ({ msg, onRetry }) => (
  <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">
    {msg}{" "}
    {onRetry && (
      <button type="button" className="font-bold underline" onClick={onRetry}>
        Try again
      </button>
    )}
  </div>
);

/* --------------------------------- TA / DA --------------------------------- */

const OS_TYPES = new Set(["OS", "OS-HQ", "OS-EQ", "EQ-HQ", "EQ-EQ"]);
const kindOfDay = (t) => (OS_TYPES.has(t) ? "OS" : "HQ");
const typeWord = (t) => (OS_TYPES.has(t) ? "Outstation" : t === "HQ" ? "HQ day" : "Ex-HQ");
/* "HQ Chennai → Perambur → Kundrathur (56 km)" -> { place: "Kundrathur", km: 56 } */
const placeOf = (route) => {
  const stops = String(route || "")
    .split("→")
    .map((s) => s.trim())
    .filter(Boolean);
  const last = stops[stops.length - 1] || "";
  const m = /\((\d+(?:\.\d+)?)\s*km\)/.exec(last);
  return { place: last.replace(/\(.*?\)/, "").replace(/^HQ[-\s]*/i, "").trim(), km: m ? Math.round(Number(m[1])) : null };
};
const BILL_KIND = { Stay: "stay", Food: "food", Travel: "ticket", Fuel: "fuel", Toll: "toll" };

/* a rep's month -> trips with their days, lines, bills and state */
function tripsOfRep(rep) {
  const days = (rep.days || []).filter((d) => Number(d.total) > 0);
  const lines = (rep.claims || []).flatMap((c) => (c.lines || []).map((l) => ({ ...l, claim: c.name, claimState: c.workflow_state })));
  const byTag = new Map();
  for (const l of lines) {
    // a line the office added with a tag of its own ("Own car · 16–24 Oct · local km", 28 Nov 2026):
    // not a trip -- shown on its own card (extrasOfRep), never decided with a trip
    if (isOfficeTag(l.custom_trip)) continue;
    const t = parseTripTag(l.custom_trip) || { from: String(l.expense_date).slice(0, 10), to: String(l.expense_date).slice(0, 10), name: "" };
    const k = `${t.from}..${t.to}`;
    if (!byTag.has(k)) byTag.set(k, { ...t, lines: [] });
    byTag.get(k).lines.push(l);
  }
  const trips = [...byTag.values()].map((t) => ({ ...t, sent: true }));
  const covered = (date) => trips.some((t) => date >= t.from && date <= t.to);
  // unsent paid days: runs of consecutive days, outstation apart from local
  let run = null;
  for (const d of days) {
    const date = String(d.date).slice(0, 10);
    if (covered(date)) {
      run = null;
      continue;
    }
    const k = kindOfDay(d.day_type);
    if (run && run.kind === k && addDays(run.to, 1) === date) run.to = date;
    else {
      run = { from: date, to: date, kind: k, lines: [], sent: false, name: "" };
      trips.push(run);
    }
  }
  const dayMap = new Map((rep.days || []).map((d) => [String(d.date).slice(0, 10), d]));
  return trips
    .sort((a, b) => a.from.localeCompare(b.from))
    .map((t) => {
      const tdays = [];
      for (let d = t.from; d <= t.to; d = addDays(d, 1)) if (dayMap.get(d)) tdays.push(dayMap.get(d));
      const os = tdays.some((d) => OS_TYPES.has(d.day_type));
      const decisions = t.lines.map((l) => l.custom_trip_decision || "");
      const approvedClaim = t.lines.length && t.lines.every((l) => ["Approved", "Verified", "Paid"].includes(l.claimState));
      const state = !t.sent
        ? "notsent"
        : decisions.includes("Rejected")
          ? "back"
          : approvedClaim || decisions.every((x) => x === "Approved")
            ? "accepted"
            : "sent";
      // bills: on the sent lines, and every upload of the rep falling in the trip (sent or not)
      const bills = [];
      const seen = new Set();
      // one bill counts once (27 Nov 2026): the same bill can sit on the claim and in the register
      // under another file (uploaded twice) -- matched by its type, date and amount too
      const key = (kind, date, amt) => `${kind}|${String(date || "").slice(0, 10)}|${Math.round(Number(amt) || 0)}`;
      for (const l of t.lines)
        if (l.custom_bill && !seen.has(l.custom_bill)) {
          const k = key(l.expense_type, l.custom_bill_date || l.expense_date, l.custom_bill_amount || l.amount);
          if (seen.has(k)) continue;
          seen.add(l.custom_bill);
          seen.add(k);
          bills.push({ url: l.custom_bill, kind: l.expense_type, amount: Number(l.custom_bill_amount) || Number(l.amount) || 0, vendor: l.custom_bill_vendor || "" });
        }
      for (const b of rep.bills || []) {
        const ds = (b.nights || []).length ? b.nights : [b.date];
        if (!b.url || seen.has(b.url) || !ds.some((x) => x >= addDays(t.from, -1) && x <= t.to)) continue;
        const k = key(b.kind, b.date, b.amount);
        if (seen.has(k)) continue;
        seen.add(k);
        seen.add(b.url);
        bills.push({ url: b.url, kind: b.kind, amount: Number(b.amount) || 0, vendor: b.vendor || "", manual: b.manual, flag: b.flag });
      }
      const amount = t.sent ? t.lines.reduce((a, l) => a + (Number(l.amount) || 0), 0) : tdays.reduce((a, d) => a + (Number(d.total) || 0), 0);
      const places = tdays.filter((d) => OS_TYPES.has(d.day_type)).map((d) => placeOf(d.route).place).filter(Boolean);
      const title = os ? String(t.name || "").split(" · ").filter((x) => x && x !== "HQ").pop() || places[0] || "Outstation" : "Local days";
      const nHq = tdays.filter((d) => d.day_type === "HQ").length;
      const nEq = tdays.length - nHq;
      const sub = os
        ? [`${Math.max(1, daysBetween(t.from, t.to))} day${daysBetween(t.from, t.to) > 1 ? "s" : ""} away`, bills.length ? `${bills.length} bill${bills.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")
        : [nHq ? `${nHq} HQ` : null, nEq ? `${nEq} EQ` : null].filter(Boolean).join(" · ");
      const note = t.lines.find((l) => l.custom_trip_decision === "Rejected")?.custom_trip_note || "";
      const claim = t.lines[0]?.claim || null;
      const claimState = t.lines[0]?.claimState || null;
      return { ...t, id: `${t.from}..${t.to}`, days: tdays, os, state, bills, amount, title, sub, note, claim, claimState };
    });
}

/* a tag that is set but is not "from..to · name": the office's own lines (28 Nov 2026) */
const isOfficeTag = (tag) => !!String(tag || "").trim() && !parseTripTag(tag);
/* "Own car · 16–24 Oct · local km" (or "28 Sep–2 Oct") -> { from, to } in the line's year */
const rangeOfTag = (tag, year) => {
  const m = /(\d{1,2})(?:\s+([A-Z][a-z]{2}))?\s*[–-]\s*(\d{1,2})\s+([A-Z][a-z]{2})/.exec(String(tag || ""));
  if (!m) return null;
  const mi = (w) => MON.indexOf(w) + 1;
  const m2 = mi(m[4]);
  const m1 = m[2] ? mi(m[2]) : m2;
  if (!m1 || !m2) return null;
  const iso = (mo, d) => `${year}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return { from: iso(m1, m[1]), to: iso(m2, m[3]) };
};
/* the office's lines of a rep's month, one group per tag: "Own car · 16–24 Oct · local km" */
function extrasOfRep(rep) {
  const groups = new Map();
  for (const c of rep.claims || [])
    for (const l of c.lines || []) {
      if (!isOfficeTag(l.custom_trip)) continue;
      const tag = String(l.custom_trip).trim();
      if (!groups.has(tag)) groups.set(tag, { tag, lines: [], claimState: c.workflow_state });
      groups.get(tag).lines.push({ ...l, claim: c.name, claimState: c.workflow_state });
    }
  return [...groups.values()].map((g) => {
    const ds = g.lines.map((l) => String(l.expense_date).slice(0, 10)).sort();
    const r = rangeOfTag(g.tag, (ds[0] || "").slice(0, 4)) || { from: ds[0], to: ds[ds.length - 1] };
    const parts = g.tag.split(" · ").map((x) => x.trim()).filter(Boolean);
    const decisions = g.lines.map((l) => l.custom_trip_decision || "");
    const done = g.lines.every((l) => ["Approved", "Verified", "Paid"].includes(l.claimState));
    const state = decisions.includes("Rejected") ? "back" : done || decisions.every((x) => x === "Approved") ? "accepted" : "sent";
    return {
      id: `office:${g.tag}`,
      ...r,
      car: /own car/i.test(g.tag) || g.lines.every((l) => l.expense_type === "Fuel"),
      title: parts[0] || "Added by the office",
      sub: [parts.slice(1).join(" · "), "added by the office"].filter(Boolean).join(" · "),
      lines: g.lines,
      state,
      amount: g.lines.reduce((a, l) => a + (Number(l.amount) || 0), 0),
    };
  });
}

/* the local days between outstation trips as ONE HQ & EQ block (27 Nov 2026, as the rep's own
   HQ & EQ card): a row per day with its own state; accept / send back covers its sent days */
function blocksOf(trips) {
  const out = [];
  for (const t of trips) {
    const last = out[out.length - 1];
    if (!t.os && last && last.local) last.parts.push(t);
    else out.push(t.os ? t : { local: true, parts: [t] });
  }
  return out.map((b) => {
    if (!b.local) return b;
    const ps = b.parts;
    const days = ps.flatMap((p) => p.days);
    const nHq = days.filter((d) => d.day_type === "HQ").length;
    const has = (st) => ps.some((p) => p.state === st);
    const nNot = ps.filter((p) => p.state === "notsent").reduce((a, p) => a + p.days.length, 0);
    const state = has("back") ? "back" : has("sent") ? "sent" : has("notsent") ? (has("accepted") ? "partial" : "notsent") : "accepted";
    const dayState = {};
    for (const p of ps) for (const d of p.days) dayState[String(d.date).slice(0, 10)] = { state: p.state, sent: p.sent };
    return {
      id: `local:${ps[0].from}`,
      from: ps[0].from,
      to: ps[ps.length - 1].to,
      os: false,
      local: true,
      parts: ps,
      days,
      lines: ps.flatMap((p) => p.lines),
      sent: ps.every((p) => p.sent),
      state,
      dayState,
      bills: ps.flatMap((p) => p.bills),
      amount: ps.reduce((a, p) => a + p.amount, 0),
      title: "HQ & EQ days",
      sub: [nHq ? `${nHq} HQ` : null, days.length - nHq ? `${days.length - nHq} EQ` : null].filter(Boolean).join(" · "),
      partialLabel: nNot ? `${nNot} day${nNot > 1 ? "s" : ""} not sent` : null,
      note: ps.map((p) => p.note).filter(Boolean).join(" · "),
    };
  });
}
const STATE_LABEL = { accepted: "Accepted", sent: "Sent", back: "Sent back", notsent: "Not sent yet", partial: "Partly sent" };

function BillTile({ conn, bill, onOpen }) {
  const file = useMemo(() => billFile(bill.url), [bill.url]);
  const img = file?.kind === "image";
  const { status, url } = useFileUrl(img ? conn : null, img ? file : null);
  const Icon = { Stay: BedDouble, Food: UtensilsCrossed, Travel: TrainFront, Fuel, Toll: Receipt }[bill.kind] || Receipt;
  const warn = bill.manual || bill.flag;
  return (
    <button type="button" onClick={onOpen} className={cn("flex w-[96px] flex-none flex-col overflow-hidden rounded-xl border bg-white text-left", warn ? "border-amber-300" : "border-gray-200")}>
      <span className="relative grid h-[56px] w-full place-items-center overflow-hidden bg-gray-100 text-gray-400">
        {img && status === "ready" ? <img src={url} alt="" className="h-full w-full object-cover object-top" /> : file?.kind === "pdf" ? <b className="text-[11px] text-red-700">PDF</b> : <Icon className="h-5 w-5" />}
        <span className="absolute left-1 top-1 grid h-5 w-5 place-items-center rounded-md bg-white/95 text-gray-700 shadow-sm">
          <Icon className="h-3 w-3" />
        </span>
      </span>
      <span className="flex items-center justify-between gap-1 px-2 py-1">
        <b className="text-[12.5px] font-extrabold">{inr(bill.amount)}</b>
        {warn && <span className="whitespace-nowrap text-[9px] font-bold text-amber-700">by hand</span>}
      </span>
    </button>
  );
}

function TripBody({ conn, trip: trip0, office = [], onPhoto }) {
  const [full, setFull] = useState(null);
  // the office's own-car lines over this trip (28 Nov 2026): their bills sit with the trip's bills
  const trip = useMemo(() => {
    const have = new Set(trip0.bills.map((b) => b.url));
    const extra = office.flatMap((o) => o.lines.filter((l) => l.custom_bill && !have.has(l.custom_bill))
      .map((l) => ({ url: l.custom_bill, kind: l.expense_type === "Fuel" ? "Fuel" : l.expense_type, amount: Number(l.custom_bill_amount) || Number(l.amount) || 0, vendor: l.custom_bill_vendor || "" })));
    return extra.length ? { ...trip0, bills: trip0.bills.concat(extra) } : trip0;
  }, [trip0, office]);
  const files = useMemo(() => trip.bills.map((b) => billFile(b.url)).filter(Boolean), [trip.bills]);
  const lineOf = (date, type) => trip.lines.filter((l) => String(l.expense_date).slice(0, 10) === date && l.expense_type === type).reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const billTotal = trip.bills.reduce((a, b) => a + b.amount, 0);
  // an own-car trip (28 Nov 2026): its fuel bills, one summary row -- the fuel lines if sent, else the bills
  const fuelLines = trip.lines.filter((l) => l.expense_type === "Fuel");
  const fuelBills = trip.bills.filter((b) => b.kind === "Fuel");
  const fuelTotal = fuelLines.length
    ? fuelLines.reduce((a, l) => a + (Number(l.amount) || 0), 0)
    : fuelBills.length
      ? fuelBills.reduce((a, b) => a + b.amount, 0)
      : null;
  /* a sent outstation trip's DA is pooled (27 Nov 2026): each OS day shows its share -- the trip's
     stay + food + DA lines split in proportion to each day's own allowance -- as "OS day i/n" */
  const osDays = trip.days.filter((d) => OS_TYPES.has(d.day_type) && Number(d.da) > 0);
  const osDates = new Set(osDays.map((d) => String(d.date).slice(0, 10)));
  const pooled = trip.sent ? trip.lines.filter((l) => osDates.has(String(l.expense_date).slice(0, 10)) && ["Stay", "Food", "Daily Allowance"].includes(l.expense_type)).reduce((a, l) => a + (Number(l.amount) || 0), 0) : null;
  const base = osDays.reduce((a, d) => a + Number(d.da), 0);
  const shareOf = {};
  let given = 0;
  osDays.forEach((d, i) => {
    const sh = pooled == null ? Number(d.da) : i === osDays.length - 1 ? Math.round(pooled - given) : base ? Math.round((pooled * Number(d.da)) / base) : 0;
    given += sh;
    shareOf[String(d.date).slice(0, 10)] = { sh, i: i + 1, n: osDays.length };
  });
  return (
    <>
      <div className="grid grid-cols-[30px_minmax(0,1fr)_52px_52px] gap-x-2 pb-1 text-[9.5px] font-bold uppercase tracking-wide text-gray-400">
        <span>Day</span>
        <span>Place</span>
        <span className="text-right">TA</span>
        <span className="text-right">DA</span>
      </div>
      {trip.days.map((d) => {
        const date = String(d.date).slice(0, 10);
        const { place, km } = placeOf(d.route);
        const ta = (trip.dayState ? trip.dayState[date]?.sent : trip.sent) ? lineOf(date, "Travel") : Number(d.ta) || 0;
        const os = shareOf[date];
        const ds = trip.dayState ? trip.dayState[date] : null;
        const daySent = ds ? ds.sent : trip.sent;
        const da = os ? os.sh : daySent ? lineOf(date, "Daily Allowance") : Number(d.da) || 0;
        // a day off inside the trip (weekly off, holiday, leave...): its name only, no place or amounts (28 Nov 2026)
        if (!ta && !da && !OS_TYPES.has(d.day_type) && !/^(HQ|HQ-EQ|EQ)$/.test(String(d.day_type || "")))
          return (
            <div key={date} className="grid grid-cols-[30px_minmax(0,1fr)] items-start gap-x-2 py-1 text-[12px] text-gray-400">
              <b>{Number(date.slice(8))}</b>
              <span className="font-semibold">{d.day_type || "No work"}</span>
            </div>
          );
        return (
          <div key={date} className="grid grid-cols-[30px_minmax(0,1fr)_52px_52px] items-start gap-x-2 py-1 text-[12px]">
            <b className="text-gray-700">{Number(date.slice(8))}</b>
            <span className="min-w-0">
              <span className="block break-words text-gray-800">{place || "—"}</span>
              <span className={cn("text-[10.5px] font-semibold", OS_TYPES.has(d.day_type) ? "text-indigo-700" : "text-slate-500")}>
                {typeWord(d.day_type)}
                {km ? <span className="ml-1 font-semibold text-gray-500">{km} km</span> : null}
                {os && os.n > 1 ? <span className="ml-1 font-semibold text-gray-400">· OS day {os.i}/{os.n}</span> : null}
                {ds && ds.state !== "accepted" ? <span className={cn("ml-1.5 rounded-full px-1.5 text-[10px] font-bold", CHIP[ds.state])}>{STATE_LABEL[ds.state]}</span> : null}
              </span>
            </span>
            <b className="text-right">{inr(ta)}</b>
            <b className="text-right">{inr(da)}</b>
          </div>
        );
      })}
      {(fuelTotal != null || office.length > 0) && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[12px]">
          <Car className="mt-0.5 h-4 w-4 flex-none text-gray-500" aria-hidden />
          <span className="min-w-0 flex-1 text-gray-700">
            {/* ONE line (28 Nov 2026): Own car · dates · fuel ₹X · local km ₹Y -- the office's lines when there are any, else the trip's own fuel */}
            {(() => {
              const oFuel = office.filter((o) => !/local km/i.test(o.id)).reduce((a, o) => a + o.amount, 0);
              const oLocal = office.filter((o) => /local km/i.test(o.id)).reduce((a, o) => a + o.amount, 0);
              const fuel = oFuel || fuelTotal || 0;
              const span = office.length ? rangeWords(office[0].from, office[0].to) : "";
              return (
                <>
                  <b className="text-gray-900">Own car</b>
                  {span ? ` · ${span}` : ""}
                  {fuel ? <> · fuel <b className="text-gray-900">{inr(fuel)}</b></> : null}
                  {oLocal ? <> · local km <b className="text-gray-900">{inr(oLocal)}</b></> : null}
                </>
              );
            })()}
          </span>
        </div>
      )}
      {trip.bills.length > 0 && (
        <>
          <p className="mb-1 mt-2 text-[10px] font-bold uppercase tracking-wide text-gray-400">
            Bills · {trip.bills.length} · {inr(billTotal)}
          </p>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {trip.bills.map((b) => (
              <BillTile key={b.url} conn={conn} bill={b} onOpen={() => (onPhoto ? onPhoto(b.url) : setFull(files.find((f) => f.url === b.url) || billFile(b.url)))} />
            ))}
          </div>
        </>
      )}
      {trip.note && <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[12px] text-red-800">Sent back: {trip.note}</p>}
      <div className="mt-2 flex justify-between border-t border-dashed border-gray-200 pt-2 text-[12.5px]">
        <span className="text-gray-600">{trip.sent ? "Claimed" : "So far"}</span>
        <b>{inr(trip.amount)}</b>
      </div>
      {trip.state === "sent" && trip.local && (
        <p className="mt-2 text-[11.5px] text-gray-500">
          Accepts the {trip.parts.filter((p) => p.state === "sent").reduce((a, p) => a + p.days.length, 0)} sent day(s); days not sent yet wait.
        </p>
      )}
      {trip.state === "notsent" && <p className="mt-2 text-[11.5px] text-gray-500">Not sent yet — accept it once it is sent.</p>}
      {trip.state === "partial" && <p className="mt-2 text-[11.5px] text-gray-500">{trip.partialLabel} yet — the rest are accepted.</p>}
      {full && conn ? <FilePreview conn={conn} file={full} files={files} onClose={() => setFull(null)} /> : null}
    </>
  );
}

const rangeWords = (from, to) => (!from ? "" : from === to ? dd(from) : from.slice(5, 7) === to.slice(5, 7) ? `${Number(from.slice(8))}–${dd(to)}` : `${dd(from)}–${dd(to)}`);

/* Lines the office added to the rep's claim under a tag of their own (28 Nov 2026), e.g. the
   own car's fuel "Own car · 16–24 Oct · local km": listed here, no trip actions -- they go
   with the month's approval. */
function OfficeBody({ conn, group: g, onPhoto }) {
  const [full, setFull] = useState(null);
  const lines = useMemo(() => [...g.lines].sort((a, b) => String(a.expense_date).localeCompare(String(b.expense_date))), [g.lines]);
  const files = useMemo(() => lines.map((l) => (l.custom_bill ? billFile(l.custom_bill) : null)).filter(Boolean), [lines]);
  const bills = lines.filter((l) => l.custom_bill).map((l) => ({ url: l.custom_bill, kind: l.expense_type, amount: Number(l.custom_bill_amount) || Number(l.amount) || 0, vendor: l.custom_bill_vendor || "" }));
  return (
    <>
      {g.car && (
        <p className="mb-2 flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[12px] text-gray-700">
          <Car className="mt-0.5 h-4 w-4 flex-none text-gray-500" aria-hidden />
          <span>
            <b className="text-gray-900">Own car</b> · {rangeWords(g.from, g.to)}
            <span className="block text-[11px] text-gray-500">TA on car days ₹0 — paid from fuel</span>
          </span>
        </p>
      )}
      {lines.map((l) => {
        const Icon = l.expense_type === "Fuel" ? Fuel : Receipt;
        return (
          <div key={l.name || `${l.expense_date}-${l.amount}`} className="flex items-center gap-2 border-b border-gray-100 py-1.5 text-[12px] last:border-b-0">
            <Icon className="h-4 w-4 flex-none text-gray-500" aria-hidden />
            <b className="w-12 flex-none text-gray-800">{dd(l.expense_date)}</b>
            <span className="min-w-0 flex-1 truncate text-gray-600">{[l.expense_type, l.custom_bill_vendor].filter(Boolean).join(" · ")}</span>
            <b className="tabular-nums">{inr(l.amount)}</b>
          </div>
        );
      })}
      {bills.length > 0 && (
        <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
          {bills.map((b) => (
            <BillTile key={b.url} conn={conn} bill={b} onOpen={() => (onPhoto ? onPhoto(b.url) : setFull(files.find((f) => f.url === b.url) || billFile(b.url)))} />
          ))}
        </div>
      )}
      <div className="mt-2 flex justify-between border-t border-dashed border-gray-200 pt-2 text-[12.5px]">
        <span className="text-gray-600">Added by the office</span>
        <b>{inr(g.amount)}</b>
      </div>
      <p className="mt-2 text-[11.5px] text-gray-500">On the TA/DA claim — approved with the month, not trip by trip.</p>
      {full && conn ? <FilePreview conn={conn} file={full} files={files} onClose={() => setFull(null)} /> : null}
    </>
  );
}

/* A manager's (SM / ZSM) monthly CAB claim (28 Nov 2026): remark "Field Cab · YYYY-MM",
   bills paid by Accounts outside payroll -- decided on its own, never with the TA/DA month.
   Same two steps as the combined page's CabClaimPanel: Approve, or a comment + Reject. */
const CAB_TONE = { "not checked": "text-amber-700", handwritten: "text-amber-700", "possible repeat": "text-red-700", checked: "text-green-700" };
const cabCheck = (ai) => {
  const w = cabBillCheck(ai);
  return [w, CAB_TONE[w]];
};
const cabState = (st) => (st === "Waiting for Approval" ? "sent" : ["Approved", "Verified", "Paid"].includes(st) ? "approved" : st === "Rejected" ? "rejected" : "notsent");
const CAB_LABEL = { sent: "To approve", approved: "Approved", rejected: "Sent back", notsent: "Not sent yet" };

function CabRow({ conn, line, onOpen }) {
  const file = useMemo(() => (line.bill ? billFile(line.bill) : null), [line.bill]);
  const img = file?.kind === "image";
  const { status, url } = useFileUrl(img ? conn : null, img ? file : null);
  const [word, tone] = cabCheck(line.ai);
  const vendor = line.ai?.vendor || String(line.note || "").split(" · ")[1] || "Cab";
  return (
    <div className="grid grid-cols-[34px_minmax(0,1fr)_auto_44px] items-center gap-x-2 border-b border-gray-100 py-1.5 text-[12px] last:border-b-0">
      <span className="text-center leading-none">
        <b className="block text-[14px] text-gray-800">{Number(line.date.slice(8, 10))}</b>
        <small className="text-[9.5px] font-bold uppercase text-gray-500">{MON[Number(line.date.slice(5, 7)) - 1]}</small>
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold text-gray-800">{vendor}</span>
        <span className={cn("block truncate text-[10.5px] font-semibold", tone)}>{word === "checked" ? "bill checked" : line.ai?.reason ? `${word} · ${shortWhy(line.ai.reason).text}` : word}</span>
      </span>
      <b className="text-right tabular-nums">{inr(line.amount)}</b>
      {file ? (
        <button type="button" onClick={onOpen} aria-label={`Bill ${dd(line.date)} ${inr(line.amount)}`} className="relative grid h-10 w-11 place-items-center overflow-hidden rounded-lg border border-gray-200 bg-gray-100 text-gray-400">
          {img && status === "ready" ? <img src={url} alt="" className="h-full w-full object-cover object-top" /> : file.kind === "pdf" ? <b className="text-[10px] text-red-700">PDF</b> : <Receipt className="h-4 w-4" />}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

function CabBody({ conn, claim: c, canAct, onPhoto }) {
  const [full, setFull] = useState(null);
  const lines = useMemo(() => [...c.lines].sort((a, b) => a.date.localeCompare(b.date)), [c.lines]);
  const files = useMemo(() => lines.filter((l) => l.bill).map((l) => billFile(l.bill)).filter(Boolean), [lines]);
  const total = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const flagged = lines.filter((l) => cabCheck(l.ai)[0] !== "checked").length;
  const st = cabState(c.status);
  return (
    <>
      <div className="grid grid-cols-[34px_minmax(0,1fr)_auto_44px] gap-x-2 pb-1 text-[9.5px] font-bold uppercase tracking-wide text-gray-400">
        <span>Day</span>
        <span>Cab</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Bill</span>
      </div>
      {lines.map((l) => (
        <CabRow key={l.id} conn={conn} line={l} onOpen={() => (onPhoto ? onPhoto(l.bill) : setFull(files.find((f) => f.url === l.bill) || billFile(l.bill)))} />
      ))}
      <div className="mt-2 flex justify-between border-t border-dashed border-gray-200 pt-2 text-[12.5px]">
        <span className="text-gray-600">
          {lines.length} bill{lines.length === 1 ? "" : "s"}
          {flagged ? <span className="ml-1 font-semibold text-amber-700">· {flagged} to look at</span> : null}
        </span>
        <b>{inr(total)}</b>
      </div>
      <p className="mt-2 text-[11.5px] text-gray-500">Not TA/DA. Approving is final — Accounts pay cabs outside payroll. The TA/DA Approve below does not cover these.</p>
      {st === "sent" && !canAct && <p className="mt-2 text-[11.5px] text-gray-500">Waiting for its own approver.</p>}
      {full && conn ? <FilePreview conn={conn} file={full} files={files} onClose={() => setFull(null)} /> : null}
    </>
  );
}

function TaDaView({ conn }) {
  const wide = useWide();
  const [month, setMonth] = useState(prevMonth);
  const [data, setData] = useState({ status: "loading" });
  const [sel, setSel] = useState(null);
  const [flt, setFlt] = useState("all");
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null); // { trip, what }
  const [msg, setMsg] = useState(null);
  const [sheetId, setSheetId] = useState(null); // the trip / cab / office open as a peek card
  // 16 Dec 2026 (the user): tick the trips / HQ & EQ blocks to accept, then Approve opens a drawer with them
  const [picked, setPicked] = useState(() => new Set());
  const [drawer, setDrawer] = useState(false);
  const frameRef = useRef(null);
  const [preview, setPreview] = useState(null); // a PDF bill opened full screen
  // after a decision the next card slides in (10 Dec 2026, the peek cards); the last one closes
  const moveOn = (id) => setSheetId((cur) => {
    if (cur !== id) return cur;
    const at = list.findIndex((it) => it.id === id);
    return list[at + 1]?.id || list[at - 1]?.id || null;
  });
  const load = useCallback(() => {
    setData((s) => ({ ...s, status: s.reps ? "ready" : "loading" }));
    fetchTeamMonth(conn, month)
      .then((m) => setData({ status: "ready", reps: m.reps || [] }))
      .catch((e) => setData({ status: "error", error: errText(e) }));
  }, [conn, month]);
  useEffect(() => {
    setData({ status: "loading" });
    load();
  }, [load]);
  useEffect(() => {
    setPicked(new Set());
    setDrawer(false);
  }, [month]);

  const reps = useMemo(
    () =>
      (data.reps || [])
        .map((r) => {
          const trips = tripsOfRep(r);
          const sent = trips.filter((t) => t.sent).length;
          const acc = trips.filter((t) => t.state === "accepted").length;
          const toAccept = trips.filter((t) => t.state === "sent").length;
          const waiting = (r.claims || []).filter((c) => c.workflow_state === "Waiting for Approval");
          const done = trips.length > 0 && (r.claims || []).every((c) => ["Approved", "Verified", "Paid"].includes(c.workflow_state)) && sent === trips.length;
          // what the page counts: the cards (a run of HQ / EQ days is one card)
          const blocks = blocksOf(trips);
          const dayN = (st) => trips.filter(st).reduce((a, t) => a + t.days.filter((d) => Number(d.total) > 0).length, 0);
          const card = { n: dayN(() => true), sent: dayN((t) => t.sent), acc: dayN((t) => t.state === "accepted"), back: dayN((t) => t.state === "back"), toAccept: blocks.filter((b) => b.state === "sent").length };
          return { ...r, trips, blocks, extras: extrasOfRep(r), card, sent, acc, toAccept: card.toAccept, waiting, done };
        })
        .filter((r) => r.trips.length)
        .sort((a, b) => b.toAccept - a.toAccept || a.done - b.done || String(a.name).localeCompare(String(b.name))),
    [data.reps]
  );
  const rep = reps.find((r) => r.employee === sel) || reps[0] || null;
  useEffect(() => {
    if (rep && rep.employee !== sel) setSel(rep.employee);
  }, [rep, sel]);

  // the person's cab claim(s) of the month (28 Nov 2026) -- read on their own, decided on their own
  const [me, setMe] = useState(null);
  useEffect(() => {
    let alive = true;
    loggedUser(conn).then((u) => alive && setMe(u));
    return () => {
      alive = false;
    };
  }, [conn]);
  const [cabs, setCabs] = useState({ key: null, list: [] });
  const [cabTick, setCabTick] = useState(0);
  const repId = rep?.employee || null;
  useEffect(() => {
    if (!repId) return undefined;
    let alive = true;
    const key = `${repId}|${month}`;
    fetchClaimsByRemark(conn, repId, `${CAB_REMARK}${month}`, 20)
      .then((list) => alive && setCabs({ key, list: (list || []).filter((c) => c.lines.length) }))
      .catch(() => alive && setCabs({ key, list: [] }));
    return () => {
      alive = false;
    };
  }, [conn, repId, month, cabTick]);
  const cabList = cabs.key === `${repId}|${month}` ? cabs.list : [];

  const run = async (trip, what, fn, ok) => {
    setBusy({ trip: trip?.id || "month", what });
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ ok: true, text: ok });
      if (trip) moveOn(trip.id);
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(null);
    }
  };
  // a block decides each of its sent parts (each in its own claim / trip tag)
  const partsOf = (t) => (t.local ? t.parts.filter((p) => p.state === "sent") : [t]);
  const acceptBody = async (t) => {
    for (const p of partsOf(t)) await decideTrip(conn, { claim: p.claim, rows: p.lines.map((l) => l.name), decision: "Approved", note: "", trip: `${dd(p.from)}–${dd(p.to)} · ${p.title}` });
    // the own car's fuel shown under this trip (28 Nov 2026): accepted with it -- else the month could never be approved
    for (const o of officeOver(t)) {
      const byClaim = new Map();
      for (const l of o.lines) if (l.custom_trip_decision !== "Approved" && l.claimState === "Waiting for Approval") byClaim.set(l.claim, [...(byClaim.get(l.claim) || []), l.name]);
      for (const [claim, rows] of byClaim) await decideTrip(conn, { claim, rows, decision: "Approved", note: "", trip: o.lines[0]?.custom_trip || "Own car" });
    }
  };
  // the trips' decisions first, then each claim sent back once (one claim may hold several picked trips)
  const sendBackBody = async (ts, why) => {
    const claims = new Map();
    for (const t of ts) {
      for (const p of partsOf(t)) {
        await decideTrip(conn, { claim: p.claim, rows: p.lines.map((l) => l.name), decision: "Rejected", note: why, trip: `${dd(p.from)}–${dd(p.to)} · ${p.title}` });
        claims.set(p.claim, { st: p.claimState, what: [...(claims.get(p.claim)?.what || []), `${dd(t.from)}–${dd(t.to)} ${t.title}`] });
      }
    }
    for (const [c, { st, what }] of claims) {
      await addClaimComment(conn, c, `Sent back -- ${what.join(", ")}: ${why}`);
      if (st === "Waiting for Approval") await applyAction(conn, c, "Reject");
    }
  };
  const accept = (t) => run(t, "ok", () => acceptBody(t), `${t.title} accepted`);
  const sendBack = (t, why) => run(t, "back", () => sendBackBody([t], why), `${t.title} sent back to ${firstName(rep?.name)}`);
  // the drawer (16 Dec 2026): the approver's km / DA changes first (each with its reason), then the picked trips accepted
  const pickRun = async (what, fn, ok) => {
    setBusy({ trip: "pick", what });
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      setDrawer(false);
      setPicked(new Set());
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
      setDrawer(false);
      load();
    } finally {
      setBusy(null);
    }
  };
  const approvePicked = (ts, adjustments) =>
    pickRun("ok", async () => {
      for (const a of adjustments) await adjustTripTA(conn, a);
      for (const t of ts) await acceptBody(t);
    }, `${plural(ts.reduce((a, t) => a + (t.local ? t.parts.filter((p) => p.state === "sent").reduce((b, p) => b + p.days.filter((d) => Number(d.total) > 0).length, 0) : t.days.filter((d) => Number(d.total) > 0).length), 0), "day")} accepted${adjustments.length ? " · changes saved" : ""}`);
  const sendBackPicked = (ts, why) => pickRun("back", () => sendBackBody(ts, why), `Sent back to ${firstName(rep?.name)}`);
  const cabRun = async (c, what, fn, ok) => {
    setBusy({ trip: `cab:${c.id}`, what });
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      moveOn(`cab:${c.id}`);
      setCabTick((n) => n + 1);
    } catch (e) {
      const t = errText(e);
      setMsg({ ok: false, text: /modified after/i.test(t) ? "The cab claim changed meanwhile. Refresh and try again." : t });
    } finally {
      setBusy(null);
    }
  };
  const cabTotal = (c) => c.lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const approveCabs = (c) => cabRun(c, "ok", () => approveCabClaim(conn, c.id), `${firstName(c.employeeName || rep?.name)}'s cabs approved — ${inr(cabTotal(c))}, a record for Accounts (not TA/DA, not payroll)`);
  const sendBackCabs = (c, why) =>
    cabRun(
      c,
      "back",
      () => sendBackCabClaim(conn, c.id, why),
      `${firstName(c.employeeName || rep?.name)}'s cabs sent back`
    );
  const cabOk = (st) => flt === "all" || (flt === "accept" ? st === "sent" : flt === "accepted" ? st === "approved" : flt === "notsent" ? st === "notsent" || st === "rejected" : false);
  const cabItems = cabList
    .map((c) => {
      const ds = c.lines.map((l) => l.date).filter(Boolean).sort();
      const st = cabState(c.status);
      const canAct = st === "sent" && !!me && c.approver === me;
      return {
        id: `cab:${c.id}`,
        name: "Cabs",
        ok: cabOk(st),
        from: ds[0] || `${month}-01`,
        to: ds[ds.length - 1] || ds[0] || `${month}-01`,
        card: {
          state: st,
          label: CAB_LABEL[st],
          title: (
            <>
              <Car className="mr-1 inline h-4 w-4 align-[-3px] text-gray-500" aria-hidden />
              Cabs
            </>
          ),
          sub: `${c.lines.length} bill${c.lines.length === 1 ? "" : "s"} · paid by Accounts`,
          amount: cabTotal(c),
        },
        files: c.lines.map((l) => (l.bill ? billFile(l.bill) : null)).filter(Boolean),
        act: st === "sent" && canAct ? { backLabel: "Send back", okLabel: "Approve cabs", busy: busy?.trip === `cab:${c.id}` ? busy.what : null, onOk: () => approveCabs(c), onBack: (why) => sendBackCabs(c, why) } : null,
        body: (x) => <CabBody conn={conn} claim={c} canAct={canAct} onPhoto={x?.photo} />,
      };
    });
  const approveMonth = () =>
    run(
      null,
      "month",
      async () => {
        for (const c of rep.waiting) await applyAction(conn, c.name, "Approve");
      },
      `${firstName(rep.name)}'s ${monthLabel(month)} approved`
    );

  const trips = rep ? rep.blocks : [];
  const extras = rep ? rep.extras || [] : [];
  // what can be ticked: the trips / HQ & EQ blocks waiting for the approver
  const pickable = trips.filter((t) => t.state === "sent");
  const pickedTrips = pickable.filter((t) => picked.has(t.id));
  const allPicked = pickable.length > 0 && pickedTrips.length === pickable.length;
  const togglePick = (id) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(pickable.map((t) => t.id)));
  const sentAmt = (t) => (t.local ? t.parts.filter((p) => p.state === "sent").reduce((a, p) => a + p.amount, 0) : t.amount);
  const pickAmt = pickedTrips.reduce((a, t) => a + sentAmt(t), 0);
  // an own-car group goes under the FIRST trip it overlaps (28 Nov 2026), as one line; the rest keep a card
  const carHome = {};
  for (const o of extras) {
    if (!o.car || !o.from) continue;
    const t = trips.find((x) => o.from <= x.to && o.to >= x.from);
    if (t) (carHome[t.id] = carHome[t.id] || []).push(o);
  }
  const homed = new Set(Object.values(carHome).flat().map((o) => o.id));
  const officeOver = (t) => carHome[t.id] || [];
  // no trip actions on them: under All, and Accepted once decided -- never "To accept"
  const fltOk = (st) => flt === "all" || (flt === "accepted" && st === "accepted") || (flt === "notsent" && st === "back");
  const officeItems = extras
    .filter((o) => !homed.has(o.id))
    .map((o) => ({
      id: o.id,
      name: o.title,
      ok: fltOk(o.state),
      from: o.from,
      to: o.to,
      card: {
        state: o.state === "sent" ? "waiting" : o.state,
        label: o.state === "accepted" ? "Accepted" : o.state === "back" ? "Sent back" : "With the month",
        title: (
          <>
            {o.car ? <Car className="mr-1 inline h-4 w-4 align-[-3px] text-gray-500" aria-hidden /> : null}
            {o.title}
          </>
        ),
        sub: o.sub,
        amount: o.amount,
      },
      files: o.lines.map((l) => (l.custom_bill ? billFile(l.custom_bill) : null)).filter(Boolean),
      act: null,
      body: (x) => <OfficeBody conn={conn} group={o} onPhoto={x?.photo} />,
    }));
  const exSt = extras.filter((o) => !homed.has(o.id)).map((o) => o.state);
  const cabSt = cabList.map((c) => cabState(c.status));
  const counts = {
    all: trips.length + cabSt.length + exSt.length,
    accept: trips.filter((t) => t.state === "sent").length + cabSt.filter((x) => x === "sent").length,
    notsent: trips.filter((t) => t.state === "notsent" || t.state === "back" || t.state === "partial").length + cabSt.filter((x) => x === "notsent" || x === "rejected").length + exSt.filter((x) => x === "back").length,
    accepted: trips.filter((t) => t.state === "accepted").length + cabSt.filter((x) => x === "approved").length + exSt.filter((x) => x === "accepted").length,
  };
  const tripOk = (t) => flt === "all" || (flt === "accept" ? t.state === "sent" : flt === "notsent" ? t.state === "notsent" || t.state === "back" || t.state === "partial" : t.state === "accepted");
  const canApprove = rep && rep.sent === rep.trips.length && rep.acc === rep.trips.length && rep.waiting.length > 0;

  /* 9 Dec 2026 (the user): the settlement approvals design -- people as circles (a list on a PC),
     the month banner and bar, status chips, the trips on a date line, each opened in a sheet,
     the month's Approve in a sticky bar. Same data and decisions as before. */
  const all = trips
    .map((t) => ({
      id: t.id,
      name: t.title,
      ok: tripOk(t),
      from: t.from,
      to: t.to,
      card: { state: t.state, label: t.state === "partial" ? t.partialLabel : STATE_LABEL[t.state], tag: t.os ? "OS" : "HQ", title: t.title, sub: t.sub, amount: t.amount },
      files: [...new Set(t.bills.map((b) => b.url).concat(officeOver(t).flatMap((o) => o.lines.map((l) => l.custom_bill))).filter(Boolean))].map(billFile),
      pick: t.state === "sent" ? t.id : null,
      act: t.state === "sent" ? { backLabel: "Send back trip", okLabel: "Accept trip", busy: busy?.trip === t.id ? busy.what : null, onOk: () => accept(t), onBack: (why) => sendBack(t, why) } : null,
      body: (x) => <TripBody conn={conn} trip={t} office={officeOver(t)} onPhoto={x?.photo} />,
    }))
    .concat(officeItems)
    .sort((a, b) => String(a.from).localeCompare(String(b.from)))
    .concat(cabItems);
  const list = all.filter((it) => it.ok);
  const toAcceptAmt = trips.filter((t) => t.state === "sent").reduce((a, t) => a + t.amount, 0);
  const teamToAccept = reps.reduce((a, r) => a + r.toAccept, 0);
  const pick = (id) => {
    setSel(id);
    setOpen(null);
    setSheetId(null);
    setMsg(null);
    setPicked(new Set());
    setDrawer(false);
  };
  const personStatus = (r) => (r.done ? ["ok", "approved"] : r.toAccept ? ["need", `${r.toAccept} to accept`] : r.card.sent === r.card.n ? ["ok", "all sent"] : ["wait", `${r.card.sent}/${r.card.n} days`]);
  const bar = rep ? { n: rep.card.n, done: rep.card.acc, need: Math.max(0, rep.card.sent - rep.card.acc - rep.card.back), bad: rep.card.back, below: rep.card.n - rep.card.sent } : null;
  const notSentDays = rep ? rep.card.n - rep.card.sent : 0;

  const mainCol = rep && (
    <>
      <div className="banner">
        <div className="t">
          <strong>{rep.card.acc} of {rep.card.n} days accepted</strong>
          <span>{rep.done ? "Month approved" : rep.card.toAccept ? `${rep.card.toAccept} to accept · ${inrS(toAcceptAmt)}` : notSentDays ? `${plural(notSentDays, "day")} not sent yet` : "Ready to approve"}</span>
        </div>
        <Bar a={bar} gap />
      </div>

      <div className="chips" role="group" aria-label="Filter by status">
        {[
          ["all", "All", counts.all, "f-all", SA_P.grid],
          ["accept", "To accept", counts.accept, "f-need", SA_P.flag],
          ["notsent", "Not sent", counts.notsent, "f-below", SA_P.clock],
          ["accepted", "Accepted", counts.accepted, "f-done", IC.check],
        ].map(([k, l, n, cls, ic]) => (
          <button key={k} type="button" className={`tagf ${cls}`} aria-pressed={flt === k} onClick={() => setFlt(k)} aria-label={`${l}, ${n}`}>
            <span className="ic"><SaIcon d={ic} size={16} sw={2} /></span><b>{l}</b><span className="n">{n}</span>
          </button>
        ))}
      </div>

      {msg && <p className={cn("rounded-xl px-3 py-2 text-[13px] font-medium", msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}

      {list.length ? (
        <div className="items tl">
          {list.map((it) => {
            const a = dOf(it.from);
            const multi = it.to && it.to !== it.from;
            const b = multi ? dOf(it.to) : null;
            const [cls, word] = TL_STATE[it.card.state] || ["wait", ""];
            const open = () => setSheetId(it.id);
            return (
              <div key={it.id} data-peek={it.id} className={`trow e-${it.card.state}${pickable.length ? " pk" : ""}${it.pick && picked.has(it.pick) ? " on" : ""}`} role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }}>
                {pickable.length > 0 && (it.pick ? (
                  <button type="button" className="tick" aria-pressed={picked.has(it.pick)} aria-label={`Pick ${it.name}`} onClick={(e) => { e.stopPropagation(); togglePick(it.pick); }} onKeyDown={(e) => e.stopPropagation()}>
                    <Check className="h-3.5 w-3.5" strokeWidth={3.2} aria-hidden />
                  </button>
                ) : <span />)}
                <span className="dt">
                  <small>{WD[a.getDay()]}</small>
                  <b>{a.getDate()}</b>
                  {multi && <><small className="to">to {b.getDate()}</small></>}
                </span>
                <span className="m">
                  <strong>{it.card.tag && <span className={`src ${it.card.tag === "OS" ? "os" : "hq"}`}>{it.card.tag}</span>}{it.card.title}</strong>
                  {it.card.sub && <span>{it.card.sub}</span>}
                </span>
                <span className="r">
                  {it.card.amount != null && <b>{inr(it.card.amount)}</b>}
                  {(it.card.label || word) && <small className={cls}>{it.card.label || word}</small>}
                </span>
                <span className="chev"><SaIcon d={IC.next} size={18} /></span>
              </div>
            );
          })}
        </div>
      ) : <div className="empty">Nothing here.</div>}

      {!rep.done && pickable.length > 0 && (
        <div className="abar">
          <button type="button" className="info" onClick={pickAll} aria-label={allPicked ? "Clear the ticks" : "Tick all to accept"}>
            <strong>{pickedTrips.length ? `${pickedTrips.length} picked · ${inr(pickAmt)}` : "Tick days to approve"}</strong>
            <span>{allPicked ? "Clear all" : `Select all ${pickable.length}`}</span>
          </button>
          <button type="button" className="bigbtn" disabled={!pickedTrips.length || !!busy} onClick={() => setDrawer(true)}>
            {busy?.trip === "pick" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-[18px] w-[18px]" />}
            Approve
          </button>
        </div>
      )}
      {!rep.done && !pickable.length && (
        <div className="abar">
          <button type="button" className="info" onClick={() => setFlt("accept")} aria-label="Show what waits for you">
            <strong>{rep.card.acc} of {rep.card.n} days accepted</strong>
            <span>{canApprove ? "Everything is in" : notSentDays ? `${plural(notSentDays, "day")} not sent yet` : `${rep.card.toAccept} waiting for you`}</span>
          </button>
          <button type="button" className="bigbtn" disabled={!canApprove || !!busy} onClick={approveMonth}>
            {busy?.trip === "month" ? <Loader2 className="h-4 w-4 animate-spin" /> : canApprove ? <Check className="h-[18px] w-[18px]" /> : <Lock className="h-4 w-4" />}
            Approve month
          </button>
        </div>
      )}
    </>
  );

  const mi = month;
  return (
    <div ref={frameRef} className={`ec-root sa tda${wide ? " desk" : ""}`}>
      <link rel="stylesheet" href={FONT_HREF} />
      <style>{EC_CSS + SA_CSS + TL_CSS}</style>
      <div className="ttl">
        <div className="l">
          <button type="button" className="round" aria-label="Refresh" onClick={load}><SaIcon d={IC.hist} size={18} /></button>
          <h1>TA/DA approvals</h1>
        </div>
        <div className="month" role="group" aria-label="Month">
          <button type="button" aria-label="Earlier month" onClick={() => setMonth(shiftMonth(mi, -1))}><SaIcon d={IC.back} size={18} /></button>
          <span>{monthLabel(mi)}</span>
          <button type="button" aria-label="Later month" disabled={mi >= monthOf(new Date())} onClick={() => setMonth(shiftMonth(mi, 1))}><SaIcon d={IC.next} size={18} /></button>
        </div>
      </div>
      {data.status === "ready" && reps.length > 0 && (
        <div className="role">{plural(reps.length, "person", "people")} · <b>{teamToAccept ? `${teamToAccept} to accept` : "nothing to accept"}</b></div>
      )}

      {data.status === "loading" && <Loading />}
      {data.status === "error" && <Err msg={data.error} onRetry={load} />}
      {data.status === "ready" && !reps.length && <div className="empty">No field TA/DA from your team for {monthLabel(month)}.</div>}

      {data.status === "ready" && rep && (wide ? (
        <div className="cols">
          <aside className="rail" aria-label="People">
            <div className="rhead"><span>People</span><div style={{ height: 10 }} /></div>
            <div className="glist">
              {reps.map((r) => {
                const [st, txt] = personStatus(r);
                return (
                  <button key={r.employee} type="button" className="gi" aria-current={rep.employee === r.employee} onClick={() => pick(r.employee)} title={r.name}>
                    <span className="av" style={{ background: avColor(r.name) }}>{initials(r.name)}</span>
                    <span className="t"><b>{r.name}</b><small className={`st ${st}`}>{txt}</small></span>
                    {r.toAccept > 0 ? <span className="c">{r.toAccept}</span> : <span />}
                  </button>
                );
              })}
            </div>
          </aside>
          <div className="main">{mainCol}</div>
        </div>
      ) : <>
        <div className="nodewrap">
          <div className="noderow" role="tablist" aria-label="People">
            {reps.map((r) => {
              const [st, txt] = personStatus(r);
              return (
                <button key={r.employee} type="button" className="node" role="tab" aria-current={rep.employee === r.employee} onClick={() => pick(r.employee)}>
                  <span className="av" style={{ background: avColor(r.name) }}>
                    {initials(r.name)}
                    {r.toAccept > 0 && <span className="bdg">{r.toAccept}</span>}
                  </span>
                  <span className="nm" title={r.name}>{firstName(r.name)}</span>
                  <span className={`st ${st}`}>{txt}</span>
                </button>
              );
            })}
          </div>
        </div>
        {mainCol}
      </>)}

      {/* 10 Dec 2026 (the user): each trip / cab opens as a Blinkit peek card -- its bills on top, the
          days under them, Accept / Send back in the bar; swipe for the next one */}
      <ClaimPeek
        conn={conn}
        frameRef={frameRef}
        id={sheetId}
        onId={setSheetId}
        onBill={(file, files) => setPreview({ file, files })}
        entries={list.map((it) => {
          const [cls, word] = TL_STATE[it.card.state] || ["wait", ""];
          return {
            id: it.id,
            title: [it.card.tag, it.name].filter(Boolean).join(" · "),
            sub: [it.to && it.to !== it.from ? `${dd(it.from)} – ${dd(it.to)}` : dd(it.from), it.card.sub].filter(Boolean).join(" · "),
            amount: it.card.amount,
            chip: [cls, it.card.label || word],
            files: it.files,
            body: (x) => <div className="tda-body peek">{it.body(x)}</div>,
            bar: () => (it.act ? <Actions key={it.id} {...it.act} /> : <p className="m-0 py-2 text-center text-13 font-semibold text-ds-secondary">{it.card.label || word || "Nothing to decide"}</p>),
          };
        })}
      />
      {preview && conn ? <FilePreview conn={conn} file={preview.file} files={preview.files} onClose={() => setPreview(null)} /> : null}
      {drawer && rep && pickedTrips.length > 0 && (
        <ApproveDrawer
          conn={conn}
          rep={rep}
          month={month}
          blocks={pickedTrips}
          monthDays={rep.days || []}
          busy={busy?.trip === "pick" ? busy.what : null}
          onClose={() => !busy && setDrawer(false)}
          onApprove={(adj) => approvePicked(pickedTrips, adj)}
          onSendBack={(why) => sendBackPicked(pickedTrips, why)}
        />
      )}
    </div>
  );
}

/* the trip list on its date line (9 Dec 2026, settlement design) */
const TL_STATE = { accepted: ["ok", "Accepted"], sent: ["need", "To accept"], back: ["bad", "Sent back"], notsent: ["wait", "Not sent yet"], partial: ["need", ""], waiting: ["wait", ""], approved: ["ok", "Approved"], rejected: ["bad", "Sent back"] };
const TL_CSS = fitPx(`
.sa.tda{padding:14px 14px 24px;background:#f4f5f7;min-height:100%}
.sa.tda.desk{padding:24px 28px 32px}
.sa .tl{padding:0}
.sa .trow{display:grid;grid-template-columns:44px minmax(0,1fr) auto 18px;gap:12px;align-items:center;padding:12px 14px 12px 10px;border-top:1px solid #eef1f5;cursor:pointer;border-left:4px solid #d0d5dd}
.sa .trow:first-child{border-top:0}
.sa .trow:hover{background:#f9fafb}
.sa .trow.e-accepted,.sa .trow.e-approved{border-left-color:#12b76a}
.sa .trow.e-sent,.sa .trow.e-partial,.sa .trow.e-waiting{border-left-color:#f79009}
.sa .trow.e-back,.sa .trow.e-rejected{border-left-color:#d92d20}
.sa .trow.e-notsent{border-left-color:#d0d5dd;border-left-style:dashed}
.sa .trow .dt{display:flex;flex-direction:column;align-items:center;line-height:1.1}
.sa .trow .dt small{font-size:10.5px;font-weight:700;color:#667085;letter-spacing:.04em}
.sa .trow .dt b{font-size:18px;font-weight:800}
.sa .trow .dt .to{font-size:10.5px;font-weight:600;color:#98a2b3;letter-spacing:0;margin-top:1px}
.sa .trow .m{min-width:0}
.sa .trow .m strong{display:block;font-size:14.5px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .trow .m>span{display:block;font-size:12.5px;color:#5b6576;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .trow .r{text-align:right;display:grid;justify-items:end;gap:3px}
.sa .trow .r b{font-size:15px;font-weight:700;white-space:nowrap}
.sa .trow .r small{font-size:12px;font-weight:600;white-space:nowrap}
.sa .trow .chev{color:#98a2b3}
.sa .trow.pk{grid-template-columns:24px 40px minmax(0,1fr) auto 18px;gap:10px;padding-left:12px}
.sa .trow.on{background:#f5f8ff}
.sa .trow .tick{width:22px;height:22px;border-radius:7px;border:2px solid #d0d5dd;background:#fff;color:transparent;display:grid;place-items:center;padding:0;cursor:pointer}
.sa .trow .tick[aria-pressed=true]{border:0;background:#2563eb;color:#fff}
.sa .src.os{background:#eef3fe;color:#1d4ed8}.sa .src.hq{background:#f2f4f7;color:#475467}
.sa .gi .av{display:grid;place-items:center;color:#fff;font-weight:800}
.sa .rhead{padding-bottom:0}
.tda-body{padding:6px 16px 16px;font-family:Inter,system-ui,sans-serif;color:#101828}
.tda-body.peek{padding:0}
@media (max-width:420px){.sa .trow{grid-template-columns:40px minmax(0,1fr) auto 14px;gap:10px;padding-right:10px}.sa .trow.pk{grid-template-columns:24px 36px minmax(0,1fr) auto 14px;gap:8px}}
`);

/* ---------------------------- non-reported days ---------------------------- */

const nrHq = (hq) => String(hq || "").replace(/^HQ[-\s]*/i, "");
function nrSummary(r) {
  let docs = 0;
  let meet = 0;
  const other = [];
  for (const e of r.entries || []) {
    if (e.type === "doctor_visit") docs += (e.doctors || []).length;
    else if (e.type === "meeting" || e.type === "meeting_hq" || (e.type === "other" && e.other_type === "Meeting")) meet += 1;
    else if (e.type === "leave") other.push(e.leave_type || "Leave");
    else if (e.type === "other") other.push(e.other_type);
  }
  return [docs ? `${docs} visit${docs > 1 ? "s" : ""}` : null, meet ? `${meet > 1 ? meet + " meetings" : "meeting"}` : null, ...other].filter(Boolean).join(" + ") || "Day";
}
const titleCase = (x) => String(x || "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
function nrTowns(r) {
  // title case, each town once ("TRISSUR" and "Trissur" are one)
  const t = new Map();
  const add = (x) => x && !t.has(String(x).toLowerCase()) && t.set(String(x).toLowerCase(), titleCase(x));
  for (const e of r.entries || []) for (const d of e.doctors || []) add(d.city || nrHq(e.hq));
  for (const e of r.entries || []) if (e.type !== "doctor_visit" && e.hq) add(nrHq(e.hq));
  return [...t.values()];
}
function NrBody({ r, busy, onApprove, onReject }) {
  return (
    <>
      {(r.entries || []).map((e, i) => {
        if (e.type === "doctor_visit") {
          const byTown = new Map();
          for (const d of e.doctors || []) {
            const k = titleCase(d.city || nrHq(e.hq)) || "—";
            if (!byTown.has(k)) byTown.set(k, []);
            byTown.get(k).push(d.name);
          }
          return [...byTown.entries()].map(([town, names]) => (
            <p key={`${i}-${town}`} className="border-b border-gray-100 py-1 text-[12px] leading-snug text-gray-600">
              <b className="mr-1 text-gray-900">{town}</b>
              {names.join(", ")}
            </p>
          ));
        }
        return (
          <p key={i} className="flex items-start gap-1.5 border-b border-gray-100 py-1 text-[12px]">
            <CalendarDays className="mt-0.5 h-3.5 w-3.5 flex-none text-gray-500" />
            <span>
              <b>{e.type === "leave" ? e.leave_type || "Leave" : e.type === "meeting_hq" ? e.title || "Meeting" : e.type === "other" ? e.other_type : "Meeting"}</b>{" "}
              <span className="text-gray-500">{[e.title && e.type !== "meeting_hq" ? e.title : null, nrHq(e.hq)].filter(Boolean).join(" · ")}</span>
            </span>
          </p>
        );
      })}
      {(r.entries || [])
        .filter((e) => e.note)
        .map((e, i) => (
          <p key={`n${i}`} className="flex items-start gap-1.5 py-1 text-[12px] italic text-gray-600">
            <MessageSquare className="mt-0.5 h-3.5 w-3.5 flex-none not-italic text-gray-500" />“{e.note}”
          </p>
        ))}
      {r.status === "waiting" ? (
        // a rejected day is LOP -- final (3 Dec 2026)
        <Actions busy={busy} backLabel="Reject · LOP" okLabel="Approve day" onOk={onApprove} onBack={onReject} />
      ) : (
        r.note && <p className="mt-1 text-[11.5px] text-gray-500">{r.note}</p>
      )}
    </>
  );
}
function NonRepView({ conn }) {
  const wide = useWide();
  const [data, setData] = useState({ status: "loading" });
  const [sel, setSel] = useState(null);
  const [flt, setFlt] = useState("waiting");
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => {
    fetchNonReportQueue(conn)
      .then((m) => setData({ status: "ready", list: [...(m.pending || []), ...(m.recent || [])] }))
      .catch((e) => setData({ status: "error", error: errText(e) }));
  }, [conn]);
  useEffect(() => load(), [load]);
  const list = data.list || [];
  const people = useMemo(() => {
    const m = new Map();
    for (const r of list) {
      if (!m.has(r.employee)) m.set(r.employee, { id: r.employee, name: r.employeeName, w: 0 });
      if (r.status === "waiting") m.get(r.employee).w += 1;
    }
    return [...m.values()].sort((a, b) => b.w - a.w || a.name.localeCompare(b.name)).map((p) => ({ ...p, badge: p.w, sub: p.w ? `${p.w} day${p.w > 1 ? "s" : ""}` : "done", subOk: !p.w }));
  }, [list]);
  const who = people.find((p) => p.id === sel) || people[0] || null;
  const mine = list.filter((r) => r.employee === who?.id);
  const counts = { waiting: mine.filter((r) => r.status === "waiting").length, approved: mine.filter((r) => r.status === "approved").length, rejected: mine.filter((r) => r.status === "rejected").length };
  const shown = mine.filter((r) => r.status === flt).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const go = async (r, decision, note = "") => {
    setBusy({ id: r.id, what: decision === "Approve" ? "ok" : "back" });
    setMsg(null);
    try {
      await decideNonReport(conn, r.id, decision, note);
      setMsg({ ok: true, text: `${firstName(r.employeeName)} · ${dd(r.date)} ${decision === "Approve" ? "approved — TA/DA updates in a few minutes" : "rejected — LOP"}` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Page title="Non-reported days">
      {data.status === "loading" && <Loading />}
      {data.status === "error" && <Err msg={data.error} onRetry={load} />}
      {data.status === "ready" && !people.length && <Empty>No non-reported days for you to decide.</Empty>}
      {data.status === "ready" && who && (
        <>
          <Body wide={wide} people={people} sel={who.id} onSel={(id) => (setSel(id), setOpen(null))}>
          <Filters
            items={[
              { id: "waiting", label: "Waiting", n: counts.waiting },
              { id: "approved", label: "Approved", n: counts.approved },
              { id: "rejected", label: "Rejected", n: counts.rejected },
            ]}
            sel={flt}
            onSel={setFlt}
          />
          {msg && <p className={cn("mx-4 mt-2 rounded-lg px-3 py-2 text-[12.5px]", msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}
          <Split
            wide={wide}
            bottom={16}
            open={open}
            setOpen={setOpen}
            items={shown.map((r) => ({
              id: r.id,
              from: r.date,
              card: { state: r.status, label: r.status === "waiting" ? null : r.status === "approved" ? "Approved" : "Rejected", title: nrSummary(r), sub: nrTowns(r).join(" · ") },
              body: <NrBody r={r} busy={busy?.id === r.id ? busy.what : null} onApprove={() => go(r, "Approve")} onReject={(why) => go(r, "Reject", why)} />,
            }))}
          />
          </Body>
        </>
      )}
    </Page>
  );
}

/* ---------------------------- app unlock (HR) ---------------------------- */

/* 3 Dec 2026: a rep locked out (3 working days in a row not reported) asks HR. HR marks each day
   themselves -- LOP or a leave type -- which settles it (no Planner block, no lock), or leaves it for
   the rep to send and unlocks the app for a few days. */
/* the opened request: the reason, then each day marked LOP / a leave type / for them to send */
function UnlockBody({ r, leaveTypes, busy, onSave }) {
  const days = r.days_now || [];
  const [marks, setMarks] = useState({});
  const [note, setNote] = useState("");
  // 8 Dec 2026 (the owner): HR marks every day -- LOP or a leave type; no "They send it" / unlock-to-send
  const opts = ["LOP", ...leaveTypes.filter((t) => t !== "Leave Without Pay")];
  if (r.status !== "waiting")
    return (
      <>
        <p className="flex items-start gap-1.5 border-b border-gray-100 py-1 text-[12px] italic text-gray-600">
          <MessageSquare className="mt-0.5 h-3.5 w-3.5 flex-none not-italic text-gray-500" />“{r.reason}”
        </p>
        {(r.marks || []).map((x) => (
          <p key={x.date} className="flex items-center gap-1.5 border-b border-gray-100 py-1 text-[12px]">
            <CalendarDays className="h-3.5 w-3.5 flex-none text-gray-500" />
            <b>{dd(x.date)}</b> <span className="text-gray-500">{x.mark}</span>
          </p>
        ))}
        <p className="mt-1 text-[11.5px] text-gray-500">
          {r.by_name ? `By ${r.by_name}` : "Unlocked"}
          {r.until ? ` · send by ${dd(r.until)}` : ""}
          {r.note ? ` · ${r.note}` : ""}
        </p>
      </>
    );
  return (
    <>
      <p className="flex items-start gap-1.5 border-b border-gray-100 py-1 text-[12px] italic text-gray-600">
        <MessageSquare className="mt-0.5 h-3.5 w-3.5 flex-none not-italic text-gray-500" />“{r.reason}”
      </p>
      {days.length ? (
        days.map((d) => (
          <label key={d} className="flex items-center gap-2 border-b border-gray-100 py-1.5 text-[12px]">
            <CalendarDays className="h-3.5 w-3.5 flex-none text-gray-500" />
            <b className="w-14 flex-none">{dd(d)}</b>
            <select value={marks[d] || ""} onChange={(e) => setMarks((m) => ({ ...m, [d]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[12.5px]">
              <option value="" disabled>
                Mark as…
              </option>
              {opts.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
        ))
      ) : (
        <p className="py-1 text-[12px] text-gray-500">No day left to settle — they sent them.</p>
      )}
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="mt-1.5 w-full rounded-lg border border-gray-300 p-2 text-[13px]" />
      <button
        type="button"
        disabled={!!busy || days.some((d) => !marks[d])}
        onClick={() => onSave(marks, 0, note)}
        className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg bg-green-600 py-2 text-[13px] font-bold text-white disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        Unlock
      </button>
    </>
  );
}
function UnlockView({ conn }) {
  const wide = useWide();
  const [data, setData] = useState({ status: "loading" });
  const [sel, setSel] = useState(null);
  const [flt, setFlt] = useState("waiting");
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => {
    fetchLockQueue(conn)
      .then((m) => setData({ status: "ready", leaveTypes: m.leaveTypes, list: [...m.pending, ...m.recent] }))
      .catch((e) => setData({ status: "error", error: e?.status === 403 ? "Only HR unlocks the app." : errText(e) }));
  }, [conn]);
  useEffect(() => load(), [load]);
  const list = useMemo(() => data.list || [], [data.list]);
  const people = useMemo(() => {
    const m = new Map();
    for (const r of list) {
      if (!m.has(r.employee)) m.set(r.employee, { id: r.employee, name: r.employee_name, w: 0 });
      if (r.status === "waiting") m.get(r.employee).w += 1;
    }
    return [...m.values()].sort((a, b) => b.w - a.w || a.name.localeCompare(b.name)).map((p) => ({ ...p, badge: p.w, sub: p.w ? "locked" : "done", subOk: !p.w }));
  }, [list]);
  const who = people.find((p) => p.id === sel) || people[0] || null;
  const mine = list.filter((r) => r.employee === who?.id);
  const counts = { waiting: mine.filter((r) => r.status === "waiting").length, done: mine.filter((r) => r.status !== "waiting").length };
  const shown = mine.filter((r) => (flt === "waiting" ? r.status === "waiting" : r.status !== "waiting"));
  const save = async (r, marks, days, note) => {
    setBusy(r.name);
    setMsg(null);
    try {
      await decideLock(conn, r.name, marks, days, note);
      setMsg({ ok: true, text: `${firstName(r.employee_name)} unlocked` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Page title="Unlock">
      {data.status === "loading" && <Loading />}
      {data.status === "error" && <Err msg={data.error} onRetry={load} />}
      {data.status === "ready" && !people.length && <Empty>No one is locked.</Empty>}
      {data.status === "ready" && who && (
        <Body wide={wide} people={people} sel={who.id} onSel={(id) => (setSel(id), setOpen(null))}>
          <Filters
            items={[
              { id: "waiting", label: "Locked", n: counts.waiting },
              { id: "done", label: "Unlocked", n: counts.done },
            ]}
            sel={flt}
            onSel={setFlt}
          />
          {msg && <p className={cn("mx-4 mt-2 rounded-lg px-3 py-2 text-[12.5px]", msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}
          <Split
            wide={wide}
            bottom={16}
            open={open}
            setOpen={setOpen}
            items={shown.map((r) => {
              const days = r.status === "waiting" ? r.days_now || [] : (r.marks || []).map((x) => x.date);
              return {
                id: r.name,
                from: String(r.sent_at).slice(0, 10),
                card: {
                  state: r.status === "waiting" ? "waiting" : "approved",
                  label: r.status === "waiting" ? null : "Unlocked",
                  title: r.status === "waiting" ? `${days.length} day${days.length === 1 ? "" : "s"} not reported` : "Unlocked",
                  sub: [days.map(dd).join(", "), r.manager_name ? `reports to ${r.manager_name}` : null].filter(Boolean).join(" · "),
                },
                body: <UnlockBody r={r} leaveTypes={data.leaveTypes || []} busy={busy === r.name} onSave={(m, d, n) => save(r, m, d, n)} />,
              };
            })}
          />
        </Body>
      )}
    </Page>
  );
}

/* ------------------------------- car requests ------------------------------ */

function CarBody({ r, busy, onApprove, onDecline }) {
  const [amt, setAmt] = useState(String(Math.round(r.asked || 0)));
  const extra = r.normalFare != null ? (Number(amt) || 0) - r.normalFare : null;
  return (
    <>
      <p className="flex items-center gap-1.5 border-b border-gray-100 pb-1.5 text-[12px]">
        <Car className="h-3.5 w-3.5 text-gray-500" />
        {r.km} km · {r.fuel}
        {r.places ? <span className="text-gray-500">· {r.places}</span> : null}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {[
          ["Fuel est.", inr(r.fuelCost), ""],
          ["No car", r.normalFare != null ? inr(r.normalFare) : "—", ""],
          ["Extra", extra != null ? `${extra >= 0 ? "+" : "−"}${inr(Math.abs(extra))}` : "—", extra > 0 ? "text-amber-700" : ""],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-lg border border-gray-100 bg-slate-50 px-2 py-1.5">
            <small className="block text-[9.5px] font-semibold text-gray-500">{k}</small>
            <b className={cn("text-[13px]", c)}>{v}</b>
          </div>
        ))}
      </div>
      {r.status === "pending" ? (
        <>
          <label className="mt-2 flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-2.5 py-1.5">
            <span className="text-[12px] font-bold text-green-800">Approve up to</span>
            <span className="flex items-center rounded-md border border-green-300 bg-white px-2">
              ₹
              <input inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d]/g, ""))} aria-label="Amount approved" className="w-20 border-0 bg-transparent py-1 text-right text-[14px] font-bold outline-none" />
            </span>
          </label>
          <Actions busy={busy} backLabel="Decline" okLabel="Approve" onOk={() => onApprove(Number(amt) || 0)} onBack={onDecline} />
        </>
      ) : (
        <p className="mt-2 text-[11.5px] text-gray-500">{r.status === "approved" ? `Approved up to ${inr(r.approvedAmount)}` : "Declined"}{r.note ? ` · ${r.note}` : ""}</p>
      )}
    </>
  );
}
function CarsView({ conn }) {
  const wide = useWide();
  const [data, setData] = useState({ status: "loading" });
  const [sel, setSel] = useState(null);
  const [flt, setFlt] = useState("pending");
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => {
    fetchCarQueue(conn)
      .then((m) => setData({ status: "ready", list: [...(m.pending || []), ...(m.recent || [])] }))
      .catch((e) => setData({ status: "error", error: e?.status === 403 ? "Car requests are decided by the GM." : errText(e) }));
  }, [conn]);
  useEffect(() => load(), [load]);
  const list = data.list || [];
  const people = useMemo(() => {
    const m = new Map();
    for (const r of list) {
      if (!m.has(r.employee)) m.set(r.employee, { id: r.employee, name: r.employeeName, w: 0 });
      if (r.status === "pending") m.get(r.employee).w += 1;
    }
    return [...m.values()].sort((a, b) => b.w - a.w || a.name.localeCompare(b.name)).map((p) => ({ ...p, badge: p.w, sub: p.w ? `${p.w} waiting` : "decided", subOk: !p.w }));
  }, [list]);
  const who = people.find((p) => p.id === sel) || people[0] || null;
  const mine = list.filter((r) => r.employee === who?.id);
  const counts = { pending: mine.filter((r) => r.status === "pending").length, approved: mine.filter((r) => r.status === "approved").length, rejected: mine.filter((r) => r.status === "rejected").length };
  const shown = mine.filter((r) => r.status === flt).sort((a, b) => String(a.from).localeCompare(String(b.from)));
  const go = async (r, decision, amount, note = "") => {
    setBusy({ id: r.id, what: decision === "Approve" ? "ok" : "back" });
    setMsg(null);
    try {
      await decideCarRequest(conn, r.id, decision, amount, note);
      setMsg({ ok: true, text: `${firstName(r.employeeName)}'s car ${decision === "Approve" ? `approved up to ${inr(amount)}` : "declined"}` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Page title="Car requests">
      {data.status === "loading" && <Loading />}
      {data.status === "error" && <Err msg={data.error} onRetry={load} />}
      {data.status === "ready" && !people.length && <Empty>No car requests.</Empty>}
      {data.status === "ready" && who && (
        <>
          <Body wide={wide} people={people} sel={who.id} onSel={(id) => (setSel(id), setOpen(null))}>
          <Filters
            items={[
              { id: "pending", label: "Waiting", n: counts.pending },
              { id: "approved", label: "Approved", n: counts.approved },
              { id: "rejected", label: "Declined", n: counts.rejected },
            ]}
            sel={flt}
            onSel={setFlt}
          />
          {msg && <p className={cn("mx-4 mt-2 rounded-lg px-3 py-2 text-[12.5px]", msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}
          <Split
            wide={wide}
            bottom={16}
            open={open}
            setOpen={setOpen}
            items={shown.map((r) => ({
              id: r.id,
              from: r.from,
              to: r.to,
              card: { state: r.status === "pending" ? "waiting" : r.status, label: r.status === "pending" ? null : r.status === "approved" ? "Approved" : "Declined", title: r.places || "Own car", sub: `${daysBetween(r.from, r.to) + 1} days`, amount: r.status === "approved" ? r.approvedAmount : r.asked },
              body: <CarBody r={r} busy={busy?.id === r.id ? busy.what : null} onApprove={(a) => go(r, "Approve", a)} onDecline={(why) => go(r, "Reject", "", why)} />,
            }))}
          />
          </Body>
        </>
      )}
    </Page>
  );
}

/* --------------------------------- the page -------------------------------- */

/* FULL WIDTH (27 Nov 2026): the page that holds this may be a narrow centred column; on a PC
   the approvals take the app shell's whole content area -- the nearest ancestor wider than
   the column -- measured, and kept in step on resize */
function useFullWidth(wide) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    if (!wide || !ref.current) {
      setBox(null);
      return undefined;
    }
    const el = ref.current;
    const measure = () => {
      const parent = el.parentElement;
      if (!parent) return;
      const pr = parent.getBoundingClientRect();
      let a = parent.parentElement;
      let best = null;
      while (a && a !== document.body) {
        const r = a.getBoundingClientRect();
        if (r.width > pr.width + 80) {
          best = r;
          break;
        }
        a = a.parentElement;
      }
      if (!best) return setBox(null);
      // the page column sits centred in the content area: grow by the room on its RIGHT, on both
      // sides -- the left of the wider box may hold the app's own menu (27 Nov 2026)
      const pad = 24;
      const gap = Math.max(0, Math.min(best.right - pr.right, pr.left - best.left) - pad);
      setBox({ width: Math.round(pr.width + gap * 2), marginLeft: Math.round(-gap) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [wide]);
  return [ref, box];
}

export default function ApprovalView({ view, url, token, className }) {
  const wide = useWide();
  const [ref, box] = useFullWidth(wide);
  const conn = useMemo(() => {
    try {
      return url && token ? makeConn({ url, token }) : null;
    } catch {
      return null;
    }
  }, [url, token]);
  if (!conn) return <Err msg="Sign in to see approvals." />;
  return (
    // a phone (27 Nov 2026): edge to edge -- the page's own side padding left gaps both sides
    <div
      ref={ref}
      className={className}
      style={box ? { width: box.width, marginLeft: box.marginLeft, maxWidth: "none" } : !wide ? { width: "100vw", marginLeft: "calc(50% - 50vw)", maxWidth: "none" } : undefined}
    >
      {view === "tada" ? <TaDaView conn={conn} /> : view === "nonrep" ? <NonRepView conn={conn} /> : view === "unlock" ? <UnlockView conn={conn} /> : <CarsView conn={conn} />}
    </div>
  );
}
