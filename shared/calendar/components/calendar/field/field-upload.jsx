"use client";

/* Upload bills (9 Dec 2026, the user; mockups field-expenses/design/
   app-upload-sheet-mock-20261209-v3, app-upload-edit-sheets-mock-20261209,
   app-upload-bill-kinds-mock-20261209). ONE card and ONE sheet for every bill
   of the month -- fuel, cab, tickets, hotel, food:
     + Upload bills   the phone's own picker (photos, camera, PDFs; many at once)
     To check         each bill as a card: the photo, what the AI read in two
                      columns, a pencil on every line; Remove / Looks right
     All bills        Car fuel (X / limit bar), Cab, then each trip with its DA
                      bar and a row per day (its own bar) and that day's bills
   The ERP does the work (Server Script "Field Bill Trips API", method
   field_bill_trips): it keeps each bill as a Bill Fingerprint ("To check" ->
   "Used" once the rep checks it) and rebuilds the trips from the checked bills
   every time the sheet asks. The upload itself: /api/claims/upload-bill.
   Who gets it: the ERP's Field Expense Settings.upload_bills_employees (codes or "all") -- f.uploadBills. */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, BedDouble, Bike, Bus, LifeBuoy, CarTaxiFront, Fuel, Loader2, MapPin, Pencil, Plane, Plus, Receipt, Route, Sparkles, Train, Trash2, UtensilsCrossed, Check, X,
} from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { Modal, ModalContent, ModalTitle } from "@calendar/components/ui/responsive-modal";
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import { useFieldExpenses } from "@calendar/components/calendar/field/field-context";
import { BILL_ACCEPT, billForm, checkBillFile, pdfThumb } from "@calendar/lib/field-expenses/bill-reader";
import { useBillConn } from "@calendar/components/calendar/field/field-bill-view";
import { syncUploadCabs } from "@calendar/lib/field-expenses/cab-claims";
import { sendBillHelp } from "@calendar/lib/field-expenses/trip-help";
import { FilePreview, billFile, useFileUrl } from "../../../../../components/features/expense-claims/ui";
import { ClaimPeek } from "../../../../../components/features/expense-claims/claimPeek";


const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const isIso = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ""));
const dt = (iso) => (isIso(iso) ? new Date(`${iso}T00:00:00`) : null);
const dayLong = (iso) => (isIso(iso) ? `${WD[dt(iso).getDay()]} ${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}` : "—");
const dayShort = (iso) => (isIso(iso) ? `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}` : "");
const span = (a, b) => (a === b ? dayShort(a) : `${Number(String(a).slice(8, 10))}–${dayShort(b)}`);

/* ---------- the ERP + app server calls ---------- */
const erpOrigin = () => {
  try {
    return new URL(AUTH_CONFIG.erpUrl).origin;
  } catch {
    return "";
  }
};
const auth = () => {
  const t = String(AUTH_CONFIG.authToken || "");
  return /^(token|bearer)\s/i.test(t) ? t : `token ${t}`;
};
async function erp(params, post = false) {
  const qs = new URLSearchParams(params);
  const r = await fetch(post ? `${erpOrigin()}/api/method/field_bill_trips` : `${erpOrigin()}/api/method/field_bill_trips?${qs}`, {
    method: post ? "POST" : "GET",
    headers: { Authorization: auth(), Accept: "application/json", ...(post ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(post ? { body: qs } : {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    let msg = "";
    try {
      msg = JSON.parse(JSON.parse(j._server_messages)[0]).message;
    } catch {
      msg = String(j.exception || "").split(":").slice(1).join(":").trim();
    }
    throw new Error(msg || `The ERP answered HTTP ${r.status}`);
  }
  return j.message;
}
async function uploadOne(file, month) {
  const bad = checkBillFile(file);
  if (bad) throw new Error(bad);
  const form = await billForm(file);
  const r = await fetch("/api/claims/upload-bill", {
    method: "POST",
    headers: { "x-erp-token": AUTH_CONFIG.authToken, "x-erp-endpoint": AUTH_CONFIG.erpUrl, "x-month": month },
    body: form,
    signal: AbortSignal.timeout(180000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `The bill could not be uploaded (HTTP ${r.status}).`);
  return j;
}

/* the checked bills onto the trip cards (app server: signs each bill's trip read; the ERP's trip engine
   prices the cards and writes the claim) -- after every change, in the background */
// one at a time, and only the latest waiting one runs (quick taps don't pile up)
const placing = { run: null, again: null, emp: null };
function placeBills(month, emp = placing.emp) {
  placing.emp = emp || placing.emp;
  if (placing.run) {
    placing.again = month;
    return placing.run;
  }
  placing.run = fetch("/api/claims/place-bills", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-erp-token": AUTH_CONFIG.authToken, "x-erp-endpoint": AUTH_CONFIG.erpUrl },
    body: JSON.stringify({ month }),
  })
    .then((r) => (r.ok ? r.json() : null))
    // the rides into the month's Cab claim (SM / ZSM: the server sends none to anyone else)
    .then((out) => (out && placing.emp && ((out.cabs || []).length || (out.cabGone || []).length) ? syncUploadCabs({ employee: placing.emp, month, bills: out.cabs, gone: out.cabGone }) : null))
    .catch(() => null) // tried again on the next change
    .finally(() => {
      placing.run = null;
      const m = placing.again;
      placing.again = null;
      if (m) placeBills(m);
    });
  return placing.run;
}

/* the month's bills: { data, error, loading, reading, reload, upload(files), check(name, values), remove(name) } */
function useUploadBills(month, on, emp = null) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reading, setReading] = useState(0);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!month) return;
    const n = ++seq.current;
    setLoading(true);
    try {
      // 9 Dec 2026: the screen's amounts are the trip engine's (the claim's own numbers) -- /api/claims/upload-view
      const r = await fetch(`/api/claims/upload-view?month=${encodeURIComponent(month)}`, {
        headers: { "x-erp-token": AUTH_CONFIG.authToken, "x-erp-endpoint": AUTH_CONFIG.erpUrl },
      });
      const m = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(m.error || `Your bills could not be loaded (HTTP ${r.status}).`);
      if (n === seq.current) {
        setData(m);
        setError(null);
      }
    } catch (e) {
      if (n === seq.current) setError(e.message);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [month]);
  useEffect(() => {
    if (on) reload();
  }, [on, reload]);
  const upload = useCallback(
    async (files) => {
      const list = [...files];
      // the list refreshes at most every 3 s while bills come in, and once at the end
      let timer = null;
      const soon = () => {
        if (!timer) timer = setTimeout(() => { timer = null; reload(); }, 3000);
      };
      setReading((r) => r + list.length);
      // six at a time (9 Dec 2026); the list refreshes as each one is saved
      let i = 0;
      const worker = async () => {
        while (i < list.length) {
          const f = list[i++];
          try {
            const out = await uploadOne(f, month);
            if (out.dup) toast.warning(`${f.name}: ${out.dup}`);
          } catch (e) {
            toast.error(`${f.name}: ${e.message}`);
          }
          setReading((r) => r - 1);
          soon();
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
      clearTimeout(timer);
      reload();
    },
    [month, reload],
  );
  // a change: saved (the next bill shows at once), then -- in the background -- the bills put on their trip
  // cards and the screen reloaded with the cards' amounts (placing + re-pricing takes a few seconds)
  const [placingNow, setPlacingNow] = useState(false);
  const afterChange = useCallback(() => {
    setPlacingNow(true);
    placeBills(month, emp)
      .then(() => reload())
      .finally(() => setPlacingNow(!!placing.run));
  }, [reload, month, emp]);
  const check = useCallback(async (name, values) => {
    await erp({ action: "check", name, values: JSON.stringify(values) }, true);
    await reload();
    afterChange();
  }, [reload, afterChange]);
  const remove = useCallback(async (name) => {
    await erp({ action: "remove", name }, true);
    await reload();
    afterChange();
  }, [reload, afterChange]);
  const ticket = useCallback(async (name, task) => {
    await erp({ action: "ticket", name, task: task || "" }, true);
    await reload();
  }, [reload]);
  return { data, error, loading, reading, placing: placingNow, reload, upload, check, remove, ticket };
}

/* ---------- what each kind of bill asks ---------- */
const KIND_LABEL = { hotel: "Hotel stay", food: "Food", fuel: "Fuel", toll: "Toll", cab: "Cab", auto: "Auto", train: "Train ticket", bus: "Bus ticket", flight: "Flight ticket", other: "Other bill", "not a bill": "Not a bill" };
const KIND_ICON = { hotel: BedDouble, food: UtensilsCrossed, fuel: Fuel, toll: Route, cab: CarTaxiFront, auto: Bike, train: Train, bus: Bus, flight: Plane, other: Receipt, "not a bill": Receipt };
const KIND_PICK = ["hotel", "food", "train", "bus", "flight", "cab", "auto", "fuel", "other"];
const TICKET = { fields: [["from_town", "From", "town"], ["to_town", "To", "town"], ["journey_date", "Journey", "date"], ["journey_time", "Departs", "time"]] };
const FIELDS = {
  hotel: [["vendor", "Hotel", "text"], ["town", "Town", "town"], ["check_in", "Check-in", "date"], ["check_out", "Check-out", "date"]],
  train: TICKET.fields, bus: TICKET.fields, flight: TICKET.fields,
  food: [["vendor", "Restaurant", "text"], ["bill_date", "Date", "date"]],
  fuel: [["vendor", "Pump", "text"], ["bill_date", "Date", "date"]],
  cab: [["vendor", "Ride", "text"], ["journey_date", "Date", "date"]],
  auto: [["vendor", "Ride", "text"], ["journey_date", "Date", "date"]],
};
const fieldsOf = (kind) => [["kind", "Type", "kind"], ["total", "Amount", "amount"], ...(FIELDS[kind] || [["vendor", "From", "text"], ["bill_date", "Date", "date"]])];
const townOf = (v, k) => (v[k] === "other" ? v[k === "town" ? "town_other" : `${k}_other`] || v.town_other || "Other" : v[k] === "not printed" ? "" : v[k]);
function show(v, [k, , type]) {
  if (type === "kind") return KIND_LABEL[v.kind] || v.kind || "—";
  if (type === "amount") return v.total ? inr(v.total) : "—";
  if (type === "date") return dayLong(v[k]);
  if (type === "town") return townOf(v, k) || "—";
  return v[k] || "—";
}
// a cab's / ticket's date falls back to the bill's own date when no journey date was read
const withDates = (r) => ({ ...r, journey_date: r.journey_date || (["cab", "auto", "train", "bus", "flight"].includes(r.kind) ? r.bill_date : null) });

/* ---------- small pieces ---------- */
function Ring({ done, total }) {
  const p = total ? done / total : 0;
  const full = total > 0 && done === total;
  const C = 2 * Math.PI * 15;
  return (
    <span className="relative grid h-9 w-9 place-items-center" title={`${done} of ${total} checked`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-9 w-9 -rotate-90">
        <circle cx="18" cy="18" r="15" fill="none" stroke="#e5e7eb" strokeWidth="3" />
        <circle cx="18" cy="18" r="15" fill="none" stroke={full ? "#16a34a" : "#f59e0b"} strokeWidth="3" strokeDasharray={`${p * C} ${C}`} strokeLinecap="round" />
      </svg>
      {full ? <Check className="h-4 w-4 text-green-600" aria-hidden /> : <b className="text-[8.5px] font-extrabold text-gray-700">{done}/{total}</b>}
    </span>
  );
}
function Bar({ parts, max, className }) {
  const tot = Math.max(max || 0, 1);
  return (
    <span className={cn("flex h-[5px] overflow-hidden rounded-full bg-gray-100", className)}>
      {parts.map(([v, c], i) => (v > 0 ? <i key={i} className={c} style={{ width: `${Math.min(100, (v / tot) * 100)}%` }} /> : null))}
    </span>
  );
}
// one picture per file for the whole sheet: a photo as it is, a PDF's first page
const thumbCache = new Map();
function Thumb({ conn, url, className }) {
  const file = useMemo(() => (url ? billFile(url) : null), [url]);
  const ok = file && (file.kind === "image" || file.kind === "pdf");
  const { status, url: blobUrl } = useFileUrl(ok ? conn : null, ok ? file : null);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (status !== "ready" || !blobUrl) return undefined;
    if (file.kind === "image") {
      setSrc(blobUrl);
      return undefined;
    }
    let alive = true;
    let p = thumbCache.get(url);
    if (!p) {
      p = fetch(blobUrl).then((r) => r.blob()).then((b) => pdfThumb(b));
      thumbCache.set(url, p);
    }
    p.then((u) => alive && setSrc(u));
    return () => {
      alive = false;
    };
  }, [status, blobUrl, file, url]);
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden bg-amber-50 text-[9px] font-bold text-amber-700", className)}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover object-top" /> : status === "loading" && ok ? <Loader2 className="h-3.5 w-3.5 animate-spin opacity-50" /> : file?.kind === "pdf" ? "PDF" : ""}
    </span>
  );
}
function AmountPill({ kind, amount }) {
  const Icon = KIND_ICON[kind] || Receipt;
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 text-[12.5px] font-bold text-gray-900">
      <Icon className="h-3.5 w-3.5 text-gray-600" aria-hidden />
      {inr(amount)}
    </span>
  );
}

/* ---------- the check card (a bill to check, or a checked bill opened again) ---------- */
function DupBanner({ dup }) {
  const who = dup.mine ? "you" : dup.employee_name || "someone else";
  const bits = [dup.bill_date && dayShort(dup.bill_date), dup.amount ? inr(dup.amount) : "", dup.vendor].filter(Boolean).join(" · ");
  return (
    <div className="border-b border-red-100 bg-red-50 px-3.5 py-2.5">
      <b className="flex items-center gap-1.5 text-[13px] font-bold text-red-700">
        <AlertTriangle className="h-4 w-4" aria-hidden /> Duplicate bill
      </b>
      <p className="mt-0.5 text-[12px] leading-snug text-red-800">
        Already claimed by {who}
        {dup.claimed_on ? ` on ${dayShort(dup.claimed_on)}` : ""}
        {bits ? ` (${bits})` : ""}
        {dup.where && !/\bof\s*$/i.test(dup.where) ? ` · ${dup.where}` : ""}.
      </p>
      {dup.ticket ? (
        <p className="mt-1 text-[11.5px] font-semibold text-gray-700">Ticket {dup.ticket} raised · reply in Help</p>
      ) : (
        <p className="mt-1 text-[11.5px] text-red-700/80">Not added · different bill? Raise a ticket</p>
      )}
    </div>
  );
}
// the bill's day: a hotel by its first night, a ticket / ride by its journey, else the bill date
const billDay = (v, dup) => (v.kind === "hotel" && v.check_in) || v.journey_date || v.bill_date || v.check_in || dup?.bill_date || "";
/* 10 Dec 2026 (the user): the bill is a peek card -- its photo is the card's top; under it what the AI
   read, two columns, a pencil on every line (none on a duplicate or a bill that can't change) */
function CheckFields({ values, locked, onEdit }) {
  const fs = fieldsOf(values.kind);
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between px-3.5 pt-2.5 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-violet-600">
          <Sparkles className="h-3.5 w-3.5" aria-hidden /> Read by AI
        </span>
      </div>
      <div className="grid grid-cols-2 px-3.5 pb-2">
        {fs.map((f, i) => (
          <button
            key={f[0]}
            type="button"
            onClick={() => !locked && onEdit(f)}
            disabled={locked}
            className={cn("flex min-w-0 items-center gap-1 border-b border-gray-100 py-2 text-left last:border-b-0", i % 2 ? "pl-3" : "border-r pr-2", i >= fs.length - 2 && "border-b-0")}
          >
            <span className="min-w-0 flex-1">
              <small className="block text-[9.5px] font-bold uppercase tracking-wide text-gray-400">{f[1]}</small>
              <b className="block truncate text-[14px] font-semibold text-gray-900">{show(values, f)}</b>
            </span>
            {!locked && <Pencil className="h-3.5 w-3.5 shrink-0 text-gray-300" aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}
/* a bill still to check, as a row: tap it, its card opens */
function CheckRow({ conn, b, values, onOpen }) {
  return (
    <button type="button" data-peek={b.name} onClick={onOpen} className="flex w-full items-center gap-2.5 border-t border-gray-100 px-3 py-2 text-left">
      <Thumb conn={conn} url={b.file_url} className="h-8 w-8 rounded-md" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[13px] font-semibold text-gray-900">{values.vendor || KIND_LABEL[values.kind] || "Bill"}</b>
        <small className={cn("block truncate text-[11px]", b.duplicate ? "font-semibold text-red-600" : "text-gray-400")}>
          {b.duplicate ? "Duplicate" : [KIND_LABEL[values.kind], dayShort(billDay(values))].filter(Boolean).join(" · ")}
        </small>
      </span>
      <AmountPill kind={values.kind} amount={values.total} />
    </button>
  );
}

/* ---------- the edit sheet over the card: one line ---------- */
function EditLine({ field, values, towns, onCancel, onSave }) {
  const [k, label, type] = field;
  const [v, setV] = useState(type === "town" ? (values[k] === "other" ? "other" : values[k] || "") : type === "amount" ? String(values.total ?? "") : values[k] || "");
  const [other, setOther] = useState(type === "town" && values[k] === "other" ? townOf(values, k) : "");
  const save = () => {
    if (type === "amount") {
      const n = Number(String(v).replace(/[^\d.]/g, ""));
      if (!(n > 0)) return toast.error("Enter the amount paid.");
      return onSave({ total: n });
    }
    if (type === "town") return onSave(v === "other" ? { [k]: "other", [k === "town" ? "town_other" : `${k}_other`]: other.trim() || null, ...(k === "town" ? {} : { town_other: other.trim() || null }) } : { [k]: v });
    if (type === "date" && v && !isIso(v)) return toast.error("Pick a date.");
    return onSave({ [k]: v || null });
  };
  const input = "h-11 w-full rounded-xl border border-gray-300 px-3 text-[15px] outline-none focus:border-slate-800";
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/30" onClick={onCancel}>
      <div className="mx-auto w-full max-w-[480px] rounded-t-2xl bg-white px-4 pb-4 pt-2 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <i className="mx-auto mb-3 block h-1 w-10 rounded-full bg-gray-200" />
        <div className="mb-3 flex items-baseline justify-between">
          <b className="text-[16px] font-bold text-gray-900">{label}</b>
          <small className="text-[11.5px] text-gray-400">we read {show(values, field)}</small>
        </div>
        {type === "kind" ? (
          <div className="grid grid-cols-3 gap-2">
            {KIND_PICK.map((x) => {
              const Icon = KIND_ICON[x];
              return (
                <button key={x} type="button" onClick={() => onSave({ kind: x })} className={cn("flex h-11 items-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-semibold", values.kind === x ? "border-slate-800 bg-slate-800 text-white" : "border-gray-200 text-gray-700")}>
                  <Icon className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{KIND_LABEL[x].replace(" ticket", "").replace(" stay", "")}</span>
                </button>
              );
            })}
          </div>
        ) : type === "town" ? (
          <>
            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
              {[...towns, "other"].map((t) => (
                <button key={t} type="button" onClick={() => setV(t)} className={cn("h-9 rounded-full border px-3 text-[13px] font-semibold", v === t ? "border-slate-800 bg-slate-800 text-white" : "border-gray-200 text-gray-700")}>
                  {t === "other" ? "Another town" : t}
                </button>
              ))}
            </div>
            {v === "other" && <input autoFocus className={cn(input, "mt-2")} placeholder="Town name" value={other} onChange={(e) => setOther(e.target.value)} />}
          </>
        ) : (
          <input
            autoFocus
            className={input}
            type={type === "date" ? "date" : type === "time" ? "time" : "text"}
            inputMode={type === "amount" ? "decimal" : undefined}
            value={v}
            onChange={(e) => setV(e.target.value)}
          />
        )}
        {type === "kind" && (
          <button type="button" onClick={onCancel} className="mt-3 h-11 w-full rounded-xl border border-gray-300 text-[14px] font-semibold text-gray-700">Cancel</button>
        )}
        {type !== "kind" && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={onCancel} className="h-11 rounded-xl border border-gray-300 text-[14px] font-semibold text-gray-700">Cancel</button>
            <button type="button" onClick={save} className="h-11 rounded-xl bg-slate-800 text-[14px] font-semibold text-white">Save</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- All bills ---------- */
function BillRow({ conn, b, onOpen }) {
  return (
    <button type="button" data-peek={b.name} onClick={() => onOpen(b.name, b.file_url, b.locked)} className="flex w-full items-center gap-2.5 border-t border-gray-100 px-3 py-2 text-left">
      <Thumb conn={conn} url={b.file_url} className="h-8 w-8 rounded-md" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[13px] font-semibold text-gray-900">{b.title}</b>
        {(b.sub || b.date) && <small className="block truncate text-[11px] text-gray-400">{b.sub || dayShort(b.date)}</small>}
      </span>
      <AmountPill kind={b.kind} amount={b.amount} />
    </button>
  );
}
function Section({ Icon, title, sub, right, children }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <header className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-700">
          <Icon className="h-4.5 w-4.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[14.5px] font-bold text-gray-900">{title}</b>
          {sub && <small className="block text-[11px] text-gray-400">{sub}</small>}
        </span>
        {right}
      </header>
      {children}
    </section>
  );
}
const Figure = ({ v, max, parts }) => (
  <span className="flex w-28 shrink-0 flex-col items-end">
    <b className="text-[14px] font-extrabold text-gray-900">
      {inr(v)}
      {max != null && <i className="ml-0.5 text-[11px] font-semibold not-italic text-gray-400">/ {inr(max)}</i>}
    </b>
    {max != null && <Bar parts={parts || [[v, "bg-green-600"]]} max={max} className="mt-1 w-full" />}
  </span>
);
function MoreRows({ rows, more, render }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, more);
  return (
    <>
      {shown.map(render)}
      {rows.length > more && !all && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-gray-100 px-3 py-2 text-left text-[12px] font-semibold text-blue-700">
          + {rows.length - more} more
        </button>
      )}
    </>
  );
}
function AllBills({ conn, s, onOpen, onCarCab }) {
  if (!s) return null;
  const car = s.car || {};
  const cab = s.cab || {};
  const row = (b) => <BillRow key={b.name} conn={conn} b={b} onOpen={onOpen} />;
  return (
    <div className="space-y-3">
      {onCarCab && (
        <button type="button" onClick={onCarCab} className="flex w-full items-center gap-2.5 rounded-2xl border border-gray-200 bg-white px-3 py-2.5 text-left active:bg-gray-50">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-700">
            <CarTaxiFront className="h-4.5 w-4.5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[14px] font-bold text-gray-900">Own car &amp; rides</b>
            <small className="block text-[11.5px] text-gray-500">request a car, send fuel and rides</small>
          </span>
          <span className="text-gray-400">›</span>
        </button>
      )}
      <p className="flex items-center gap-3 text-[10.5px] text-gray-500">
        <b className="font-semibold text-gray-700">DA a night</b>
        <span className="inline-flex items-center gap-1"><i className="h-1.5 w-3 rounded-full bg-green-600" /> your bills</span>
        <span className="inline-flex items-center gap-1"><i className="h-1.5 w-3 rounded-full bg-green-300" /> 50 %</span>
        <span className="inline-flex items-center gap-1"><i className="h-1.5 w-3 rounded-full bg-teal-500" /> shared</span>
      </p>
      {(car.bills || []).length > 0 && (
        <Section Icon={Fuel} title="Car fuel" sub={`${car.bills.length} bill${car.bills.length > 1 ? "s" : ""}`} right={<Figure v={car.used} max={car.cap || null} />}>
          <MoreRows rows={car.bills} more={3} render={row} />
        </Section>
      )}
      {(cab.bills || []).length > 0 && (
        <Section Icon={CarTaxiFront} title="Cab" sub={`${cab.bills.length} bill${cab.bills.length > 1 ? "s" : ""}`} right={<Figure v={cab.total} />}>
          <MoreRows rows={cab.bills} more={3} render={row} />
        </Section>
      )}
      {(s.trips || []).map((t) => (
        <Section
          key={`${t.from}|${t.name}`}
          Icon={MapPin}
          title={t.name}
          sub={t.paid ? `${span(t.from, t.to)} · DA paid` : t.locked === "approved" ? `${span(t.from, t.to)} · Approved · view only` : t.locked === "sent" ? `${span(t.from, t.to)} · Sent · take it back to change` : span(t.from, t.to)}
          right={<Figure v={t.da} max={t.paid ? null : t.limit} />}
        >
          {(t.days || []).map((d) => (
            <div key={d.date}>
              <div className="flex items-center gap-2 border-t border-gray-100 bg-gray-50/70 px-3 py-1.5">
                <b className="flex-1 text-[11.5px] font-semibold text-gray-600">
                  {dayLong(d.date)}
                  {d.note && <small className="ml-1.5 font-normal text-gray-400">{d.note}</small>}
                  {d.unpaid && <small className="ml-1.5 font-semibold text-amber-700">not paid</small>}
                </b>
                {d.limit > 0 && (
                  <span className="flex w-28 flex-col items-end">
                    <b className="text-[11.5px] font-bold text-gray-800">
                      {inr(d.da)} <i className="font-semibold not-italic text-gray-400">/ {inr(d.limit)}</i>
                    </b>
                    <Bar parts={[[d.own, "bg-green-600"], [d.base, "bg-green-300"], [d.moved, "bg-teal-500"]]} max={d.limit} className="mt-0.5 w-full" />
                  </span>
                )}
              </div>
              {(d.bills || []).map(row)}
            </div>
          ))}
        </Section>
      ))}
      {(s.other || []).length > 0 && (
        <Section Icon={Receipt} title="Not on a trip" sub="not paid as TA / DA">
          {s.other.map(row)}
        </Section>
      )}
      {(s.notes || []).length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-[11.5px] text-gray-500">
          {s.notes.map((n, i) => <li key={i}>{typeof n === "string" ? n : n.text || JSON.stringify(n)}</li>)}
        </ul>
      )}
    </div>
  );
}

/* ---------- a ticket for the day of a duplicate bill ---------- */
function TicketLine({ bill, values, onCancel, onSent }) {
  const dup = bill.duplicate || {};
  const date = billDay(values, dup);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!isIso(date)) return toast.error("This bill has no date — remove it and upload it again.");
    setBusy(true);
    try {
      const details = [
        `Duplicate bill on the Upload bills screen (${bill.name})`,
        `This bill: ${KIND_LABEL[values.kind] || values.kind} · ${values.vendor || "-"} · ${inr(values.total)} · ${dayLong(date)}`,
        `Matched: claimed by ${dup.mine ? "the same employee" : dup.employee_name || "another employee"}${dup.claimed_on ? ` on ${dup.claimed_on}` : ""}` +
          `${dup.bill_date ? ` · bill ${dup.bill_date}` : ""}${dup.amount ? ` · ${inr(dup.amount)}` : ""}${dup.vendor ? ` · ${dup.vendor}` : ""}${dup.where && !/\bof\s*$/i.test(dup.where) ? ` · ${dup.where}` : ""}`,
        `Why: ${dup.why || "-"}`,
      ].join("\n");
      const r = await sendBillHelp({ date, message: msg, details, fileUrl: bill.file_url });
      toast.success(r.replied ? `Added to your ticket for ${dayLong(date)}` : `Ticket raised for ${dayLong(date)}`);
      onSent(r.task);
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  };
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/30" onClick={onCancel}>
      <div className="mx-auto w-full max-w-[480px] rounded-t-2xl bg-white px-4 pb-4 pt-2 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <i className="mx-auto mb-3 block h-1 w-10 rounded-full bg-gray-200" />
        <div className="mb-1 flex items-baseline justify-between">
          <b className="text-[16px] font-bold text-gray-900">Raise a ticket</b>
          <small className="text-[11.5px] text-gray-400">for {dayLong(date)}</small>
        </div>
        <p className="mb-2 text-[12px] text-gray-500">The office sees this bill, the one it matched and your words. One ticket a day — a day that has one gets this in it.</p>
        <textarea
          autoFocus
          rows={3}
          className="w-full rounded-xl border border-gray-300 px-3 py-2 text-[14px] outline-none focus:border-slate-800"
          placeholder="Why is this a different bill? e.g. two rooms the same night"
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
        />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className="h-11 rounded-xl border border-gray-300 text-[14px] font-semibold text-gray-700">Cancel</button>
          <button type="button" disabled={busy} onClick={send} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-800 text-[14px] font-semibold text-white disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- the sheet ---------- */
/* the bills of the "All bills" list, in its order (car fuel, cab, each trip's days, not on a trip), each once */
function allBillsOf(s) {
  if (!s) return [];
  const out = [];
  const seen = new Set();
  const add = (b) => {
    if (b?.name && !seen.has(b.name)) {
      seen.add(b.name);
      out.push(b);
    }
  };
  (s.car?.bills || []).forEach(add);
  (s.cab?.bills || []).forEach(add);
  (s.trips || []).forEach((tr) => (tr.days || []).forEach((dd) => (dd.bills || []).forEach(add)));
  (s.other || []).forEach(add);
  return out;
}

function UploadSheet({ month, u, onCarCab = null }) {
  const conn = useBillConn();
  const pick = useRef(null);
  const frameRef = useRef(null);
  const [tab, setTab] = useState("check");
  const [edits, setEdits] = useState({}); // name -> changed values
  // 10 Dec 2026 (the user): every bill opens as a peek card -- To check swipes through the bills still to
  // check (Remove / Looks right in the card's bar), All bills through the month's bills (Save after a fix)
  const [peek, setPeek] = useState(null); // the bill open as a card
  const [editing, setEditing] = useState(null); // { name, field }: a line being fixed, over the card
  const [ticketing, setTicketing] = useState(null); // a duplicate's name: its ticket line, over the card
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const d = u.data;
  // 9 Dec 2026 (the user): a closed (finalised) month opens read only -- the paid claim's bills and amounts
  // ... and a month whose trips are all approved by the manager reads the same (view only)
  const closed = !!d?.closed || !!d?.monthLocked;
  const lockLabel = d?.closed ? "Closed · view only" : "Approved · view only";
  const toCheck = useMemo(() => (closed ? [] : d?.to_check || []), [closed, d]);
  const counts = d?.counts || { to_check: 0, checked: 0, total: 0 };
  const towns = d?.towns || [];
  const checkedByName = useMemo(() => Object.fromEntries((d?.checked || []).map((c) => [c.name, c])), [d]);
  const allBills = useMemo(() => allBillsOf(d?.sections), [d]);
  const fresh = toCheck.filter((b) => !b.duplicate);
  const dups = toCheck.filter((b) => b.duplicate);
  const valuesOf = (name, read) => ({ ...withDates(read || {}), ...(edits[name] || {}) });
  const mm = Number(month.slice(5, 7)) - 1;
  useEffect(() => {
    if (d && (closed || (!toCheck.length && counts.total)) && tab === "check" && !peek) setTab("all");
  }, [d, toCheck.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // the cards: the open tab's bills
  const list = tab === "check" ? [...fresh, ...dups] : allBills; // the order the sections show
  const nextAfter = (name) => {
    const i = list.findIndex((b) => b.name === name);
    return list[i + 1]?.name || list[i - 1]?.name || null;
  };
  const looksRight = async (b, values, stay) => {
    if (!(values.total > 0)) return toast.error("Add the amount first (tap its pencil).");
    const next = stay ? b.name : nextAfter(b.name);
    setBusy(true);
    try {
      await u.check(b.name, values);
      setEdits((e) => ({ ...e, [b.name]: undefined }));
      setPeek((cur) => (cur === b.name ? next : cur)); // closed or swiped meanwhile: left alone
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (b) => {
    const next = nextAfter(b.name);
    setBusy(true);
    try {
      await u.remove(b.name);
      setPeek((cur) => (cur === b.name ? next : cur));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const BTN_GHOST = "inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 text-[14px] font-semibold text-gray-700 disabled:opacity-50";
  const BTN_MAIN = "inline-flex h-12 items-center justify-center gap-1.5 rounded-xl bg-slate-800 text-[15px] font-semibold text-white disabled:opacity-50";
  const entries = list.map((b) => {
    const rec = tab === "check" ? b : checkedByName[b.name];
    const values = rec ? valuesOf(b.name, tab === "check" ? rec.read || rec.values : rec.values || rec.read) : null; // All bills: the saved (fixed) values
    const dup = tab === "check" ? b.duplicate : null;
    // All bills: a closed month, a bill on a sent / approved trip, or one with no check record -- look only
    const locked = tab === "all" && (closed || !!b.locked || !rec);
    return {
      id: b.name,
      title: values?.vendor || b.title || KIND_LABEL[values?.kind] || "Bill",
      sub: [KIND_LABEL[values?.kind] || b.sub, dayShort(values ? billDay(values, dup) : b.date)].filter(Boolean).join(" · "),
      amount: values ? values.total : b.amount,
      chip: dup ? ["bad", "Duplicate"] : tab === "check" ? ["need", "To check"] : locked ? ["wait", b.locked === "approved" ? "Approved" : b.locked ? "Sent" : closed ? "Closed" : ""] : ["ok", "Checked"],
      files: b.file_url ? [billFile(b.file_url)].filter(Boolean) : [],
      body: () => (
        <div className="flex flex-col gap-3">
          {dup && <div className="overflow-hidden rounded-2xl border border-red-100"><DupBanner dup={dup} /></div>}
          {values && <CheckFields values={values} locked={!!dup || locked} onEdit={(field) => setEditing({ name: b.name, field })} />}
          {tab === "all" && b.locked === "sent" && <p className="text-center text-[11.5px] text-gray-400">Sent · take the trip back to change</p>}
        </div>
      ),
      bar: () => {
        if (locked || !values) return null;
        if (dup) {
          return (
            <div className="grid grid-cols-[auto_1fr] gap-2">
              <button type="button" disabled={busy} onClick={() => remove(b)} className={BTN_GHOST}><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>
              {dup.ticket
                ? <span className="inline-flex h-12 items-center justify-center rounded-xl bg-gray-100 text-[14px] font-semibold text-gray-500">Ticket raised</span>
                : <button type="button" disabled={busy} onClick={() => setTicketing(b.name)} className={BTN_MAIN}><LifeBuoy className="h-4 w-4" aria-hidden /> Raise ticket</button>}
            </div>
          );
        }
        const stay = tab === "all";
        // All bills: Save shows only once a line is fixed
        if (stay && !edits[b.name]) return <button type="button" disabled={busy} onClick={() => remove(b)} className={cn(BTN_GHOST, "w-full")}><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>;
        return (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" disabled={busy} onClick={() => remove(b)} className={BTN_GHOST}><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>
            <button type="button" disabled={busy} onClick={() => looksRight(b, values, stay)} className={BTN_MAIN}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : !stay && <Check className="h-4 w-4" aria-hidden />}
              {stay ? "Save" : "Looks right"}
            </button>
          </div>
        );
      },
    };
  });
  const editBill = editing && list.find((b) => b.name === editing.name);
  const editRec = editBill && (tab === "check" ? editBill : checkedByName[editBill.name]);
  const ticketBill = ticketing && toCheck.find((b) => b.name === ticketing);
  const overlay = editRec ? (
    <EditLine
      field={editing.field}
      values={valuesOf(editBill.name, editRec.read || editRec.values)}
      towns={towns}
      onCancel={() => setEditing(null)}
      onSave={(chg) => {
        setEdits((e) => ({ ...e, [editBill.name]: { ...(e[editBill.name] || {}), ...chg } }));
        setEditing(null);
      }}
    />
  ) : ticketBill ? (
    <div className="absolute inset-0">
      <TicketLine
        bill={ticketBill}
        values={valuesOf(ticketBill.name, ticketBill.read)}
        onCancel={() => setTicketing(null)}
        onSent={async (task) => {
          setTicketing(null);
          try {
            await u.ticket(ticketBill.name, task);
          } catch (e) {
            toast.error(e.message);
          }
        }}
      />
    </div>
  ) : null;

  return (
    <div ref={frameRef} className="relative flex min-h-0 flex-1 flex-col">
      <input
        ref={pick}
        type="file"
        multiple
        accept={BILL_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = "";
          if (files.length) {
            setTab("check");
            u.upload(files);
          }
        }}
      />
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <ModalTitle className="flex-1 text-[19px] font-bold text-gray-900">
          Upload bills <small className="ml-1 text-[12.5px] font-normal text-gray-400">{MONTH_LONG[mm]}</small>
        </ModalTitle>
        {closed ? (
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11.5px] font-bold text-gray-600">{lockLabel}</span>
        ) : (
          <>
            <Ring done={counts.checked} total={counts.total} />
            <button type="button" onClick={() => pick.current?.click()} className="grid h-9 w-9 place-items-center rounded-full bg-slate-800 text-white" aria-label="Upload bills">
              <Plus className="h-5 w-5" aria-hidden />
            </button>
          </>
        )}
      </div>
      <div className="flex items-center gap-5 border-b border-gray-100 px-4">
        {(closed ? [["all", "All bills", counts.total]] : [["check", "To check", counts.to_check], ["all", "All bills", counts.total]]).map(([k, l, n]) => (
          <button key={k} type="button" onClick={() => { setTab(k); setPeek(null); }} className={cn("flex items-center gap-1.5 border-b-2 py-2 text-[13.5px] font-semibold", tab === k ? "border-slate-800 text-gray-900" : "border-transparent text-gray-400")}>
            {l}
            <span className={cn("rounded-full px-1.5 text-[10.5px] font-bold", tab === k ? "bg-slate-800 text-white" : "bg-gray-100 text-gray-500")}>{n}</span>
          </button>
        ))}
        {u.reading > 0 ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-semibold text-blue-700">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {u.reading} reading
          </span>
        ) : u.placing ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-semibold text-gray-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> updating trips
          </span>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!d && u.loading && <p className="flex items-center justify-center gap-2 py-16 text-[13px] text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading your bills…</p>}
        {u.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{u.error}</p>}
        {d && (tab === "check" ? (
          toCheck.length ? (
            <div className="space-y-3">
              {/* the same sections as All bills (10 Dec 2026, the user: blend in) -- a row opens its card */}
              {fresh.length > 0 && (
                <Section
                  Icon={Receipt}
                  title="To check"
                  sub={`${fresh.length} ${fresh.length === 1 ? "bill" : "bills"} · check what was read`}
                  right={<button type="button" onClick={() => setPeek(fresh[0].name)} className="h-8 shrink-0 rounded-full bg-slate-800 px-3.5 text-[12.5px] font-semibold text-white">Start</button>}
                >
                  {fresh.map((b) => <CheckRow key={b.name} conn={conn} b={b} values={valuesOf(b.name, b.read)} onOpen={() => setPeek(b.name)} />)}
                </Section>
              )}
              {dups.length > 0 && (
                <Section Icon={AlertTriangle} title="Duplicates" sub="not added · remove or raise a ticket">
                  {dups.map((b) => <CheckRow key={b.name} conn={conn} b={b} values={valuesOf(b.name, b.read)} onOpen={() => setPeek(b.name)} />)}
                </Section>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-14 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-green-50 text-green-600"><Check className="h-6 w-6" /></span>
              <b className="text-[15px] font-bold text-gray-900">{counts.total ? "Every bill is checked" : "No bills yet"}</b>
              <p className="max-w-64 text-[12.5px] text-gray-500">Tap + to add hotel, food, ticket, cab and fuel bills — photos or PDFs, many at once.</p>
            </div>
          )
        ) : (
          <AllBills conn={conn} s={d.sections} onOpen={(name) => setPeek(name)} onCarCab={closed ? null : onCarCab} />
        ))}
      </div>

      {/* inside the sheet (its React tree), on the sheet's layer: a tap on the card is not a tap outside the sheet */}
      <ClaimPeek
        conn={conn}
        frameRef={frameRef}
        entries={entries}
        id={peek}
        onId={(id) => { setEditing(null); setTicketing(null); setPeek(id); }}
        onBill={(file) => setPreview(file)}
        z="var(--z-sheet)"
        overlay={overlay}
        onOverlayClose={() => { setEditing(null); setTicketing(null); }}
      />
      {preview && <FilePreview conn={conn} file={preview} files={[preview]} onClose={() => setPreview(null)} />}
    </div>
  );
}

/* ---------- the card in the Field strip ---------- */
const POPUP_QUERY = "(min-width: 768px) and (hover: hover), (hover: hover) and (pointer: fine)";
const subscribePopup = (cb) => {
  const q = window.matchMedia(POPUP_QUERY);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};
const useSheetEdge = () => useSyncExternalStore(subscribePopup, () => (window.matchMedia(POPUP_QUERY).matches ? "center" : "bottom"), () => "bottom");
const CARD = "relative flex h-[118px] w-56 shrink-0 flex-col overflow-hidden rounded-[14px] border border-l-4 bg-white px-[11px] pb-[7px] pt-[9px] text-left shadow-sm active:opacity-80";
export function UploadBillsCard({ month: monthProp = null, emp: empProp = null } = {}) {
  const f00 = useFieldExpenses();
  const f0 = empProp ? { ...f00, emp: empProp } : f00;
  const f = { ...f0, month: monthProp || f0.month };
  const [on, setOn] = useState(false);
  const side = useSheetEdge();
  const u = useUploadBills(f.month, true, f0.emp);
  const c = u.data?.counts || { to_check: 0, checked: 0, total: 0 };
  const s = u.data?.sections;
  const da = (s?.trips || []).reduce((a, t) => a + (Number(t.da) || 0), 0);
  const other = (Number(s?.car?.used) || 0) + (Number(s?.cab?.total) || 0);
  const closedM = !!u.data?.closed || !!u.data?.monthLocked;
  const edge = closedM ? "border-l-gray-300" : c.to_check || u.reading ? "border-l-orange-400" : c.total ? "border-l-green-500" : "border-l-pink-300";
  const close = (open) => {
    if (!open) setOn(false);
  };
  return (
    <>
      <button type="button" onClick={() => setOn(true)} className={cn(CARD, edge)}>
        <span className="flex items-center gap-1.5">
          <span className="shrink-0 rounded-[5px] bg-cyan-50 px-1.5 text-[10px] font-extrabold leading-[17px] text-cyan-700">BILLS</span>
          <span className={cn("ml-auto shrink-0 rounded-full px-2 py-px text-[9.5px] font-bold", closedM ? "bg-gray-100 text-gray-600" : c.to_check && c.to_check === c.duplicate ? "bg-red-50 text-red-700" : c.to_check ? "bg-orange-50 text-orange-700" : c.total ? "bg-green-50 text-green-700" : "bg-pink-50 text-pink-700")}>
            {closedM ? (u.data?.closed ? "Closed · view only" : "Approved · view only") : u.reading ? `${u.reading} reading` : c.to_check && c.to_check === c.duplicate ? `${c.duplicate} duplicate` : c.to_check ? `${c.to_check - (c.duplicate || 0)} to check${c.duplicate ? ` · ${c.duplicate} dup` : ""}` : c.total ? "All checked" : "Nothing yet"}
          </span>
        </span>
        <b className="mt-1.5 truncate text-[15px] font-extrabold tracking-tight text-gray-900">Upload bills</b>
        <span className="mt-0.5 truncate text-[12px] font-semibold text-gray-500">{c.total ? `${c.total} bills · ${(s?.trips || []).length} trips` : "Hotel, food, tickets, cab, fuel"}</span>
        <span className="mt-auto grid grid-cols-[auto_auto_minmax(0,1fr)] items-end gap-3 border-t border-dashed border-gray-200 pt-1.5">
          <span className="flex flex-col"><small className="text-[8.5px] font-bold uppercase leading-[11px] tracking-wide text-gray-400">DA</small><b className="text-[12px] font-extrabold text-gray-900">{c.total ? inr(da) : "—"}</b></span>
          <span className="flex flex-col"><small className="text-[8.5px] font-bold uppercase leading-[11px] tracking-wide text-gray-400">Car · cab</small><b className="text-[12px] font-extrabold text-gray-900">{c.total ? inr(other) : "—"}</b></span>
          <span className="flex flex-col items-end"><small className="text-[8.5px] font-bold uppercase leading-[11px] tracking-wide text-gray-400">Total</small><b className="text-[14px] font-extrabold text-gray-900">{c.total ? inr(da + other) : "Start"}<span className="ml-px text-gray-400">›</span></b></span>
        </span>
      </button>
      <Modal side={side} open={on} onOpenChange={close}>
        <ModalContent className="flex flex-col overflow-hidden pb-0 data-[edge=bottom]:h-[90dvh]! data-[edge=bottom]:max-h-[90dvh]! data-[edge=center]:w-[480px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(760px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!">
          {on && (
            <UploadSheet
              month={f.month}
              u={u}
              // the car request and the sending of fuel / rides stay on the car sheet (it reads the same bills)
              onCarCab={f0.canCar || f0.canCab ? () => { setOn(false); setTimeout(() => f0.openCab?.(), 250); } : null}
            />
          )}
        </ModalContent>
      </Modal>
    </>
  );
}
