"use client";

/* The Field layer's other sheets, after the Elbrit Claims prototype:
     KpiSheet         "October · TA & DA" — the month's TA and DA side by side,
                      each split into in payroll / submitted / to claim
     CarRequestSheet  "Request car" — a From-To range (EQ / OS days in it use the car),
                      km, the suggested cap, your ask (25 Nov 2026)
     RequestSheet     one car request: pending (recall & edit) or approved */

import { useState } from "react";
import { toast } from "sonner";
import { BedDouble, Car, ChevronRight, Fuel, Info, Loader2, MessageSquare, Plane, Route, TrainFront, Undo2, UtensilsCrossed, Zap } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { ModalTitle } from "@calendar/components/ui/responsive-modal";
import { useFieldExpenses } from "@calendar/components/calendar/field/field-context";
import { TRAVEL_TYPES, inr, rangeLabel } from "@calendar/lib/field-expenses/field-days";
import { FUEL_PRICE, MILEAGE_KM_PER_L, fuelCost } from "@calendar/lib/field-expenses/claim-rules";
import { cabTotals, useCabs } from "@calendar/lib/field-expenses/cab-claims";
import { ownLineTotals } from "@calendar/lib/field-expenses/erp-claim";

// the month summary's trip rows (8 Dec 2026): date · place + its tag · TA · DA · chevron
const ROW_GRID = "grid grid-cols-[54px_minmax(0,1fr)_52px_52px_12px] items-center gap-x-2 px-3";
/* the row's split tag (8 Dec 2026, the user): left = where the trip went (OS, or HQ for a day from home),
   right = the work there from its days' own types -- HQ (in town), EQ (ex-HQ), both as OS | HQ | EQ; none on a
   plain HQ day. A day's type: HQ | EQ (the ERP's HQ-EQ) | OS | OS-HQ | OS-EQ */
function tripTag(trip) {
  const types = new Set((trip.days || []).filter((d) => d.payable && d.dayType).map((d) => d.dayType));
  if (trip.kind === "tour") {
    const work = ["HQ", "EQ"].filter((s) => types.has(`OS-${s}`));
    return { where: "OS", work, full: `Outstation${work.length ? ` · ${work.join(" and ")}` : ""}` };
  }
  return types.has("EQ") || trip.kind === "day" ? { where: "HQ", work: ["EQ"], full: "From HQ · ex-HQ" } : { where: "HQ", work: [], full: "HQ day" };
}
const TAG_TONE = {
  OS: ["bg-indigo-600 text-white", "bg-indigo-50 text-indigo-700"],
  HQ: ["bg-slate-500 text-white", "bg-sky-50 text-sky-800"],
};
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (ym) => MONTH_LONG[Number(ym.slice(5, 7)) - 1];
const errText = (e) => e?.message || String(e);

/* ---------- shared pieces ---------- */

/* What the sheet comes to, and its one action — pinned to the bottom. */
const SheetFoot = ({ label, value, children }) => (
  <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex items-center justify-between gap-3 border-t bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
    <div className="min-w-0">
      <span className="block text-[12px] text-gray-500">{label}</span>
      <b className="block truncate text-[17px] font-extrabold text-gray-900">{value}</b>
    </div>
    {children}
  </div>
);

const FootBtn = ({ ghost, disabled, busy, onClick, children }) => (
  <button
    type="button"
    disabled={disabled || busy}
    onClick={onClick}
    className={cn(
      "flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 text-[15px] font-bold transition active:scale-[.98]",
      ghost ? "bg-gray-100 text-gray-900" : "bg-blue-600 text-white disabled:bg-gray-200 disabled:text-gray-500"
    )}
  >
    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
    {children}
  </button>
);

const Note = ({ icon: Icon = Info, tone, children }) => (
  <p className={cn("flex items-start gap-1.5 text-[12.5px] leading-snug", tone === "warn" ? "text-amber-700" : "text-gray-500")}>
    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
    <span>{children}</span>
  </p>
);

const Pill = ({ ok, children }) => (
  <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold", ok ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700")}>
    {children}
  </span>
);

const dateBlock = (iso) => {
  const d = new Date(iso + "T00:00:00");
  return { dd: d.getDate(), dow: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getDay()] };
};

/* ---------- month summary: TA & DA side by side ---------- */

export function KpiSheet() {
  const f = useFieldExpenses();
  const m = monthName(f.month);
  // the month's ERP claim: the submitted trips' lines, sent to the reporting
  // officer as ONE claim (erp-claim.js)
  const mc = f.monthClaim?.claim || null;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(null);
  const act = async (key, fn, ok) => {
    setBusy(key);
    try {
      await fn();
      setConfirm(false);
      toast.success(ok);
    } catch (e) {
      // a refused send must be read: it stays until closed
      toast.error(errText(e), { duration: Infinity, closeButton: true });
    } finally {
      setBusy(null);
    }
  };
  const claimState = !mc
    ? "none"
    : mc.open
      ? mc.status === "Rejected"
        ? "rejected"
        : "open"
      : ["Verified", "Paid"].includes(mc.status)
        ? "final"
        : mc.status === "Approved"
          ? "approved"
          : "sent";
  const notAdded = f.claimed.filter((x) => x.claim.status === "unclaimed" && x.calc.total > 0).length;
  /* the month in full (30 Nov 2026): a trip in a claim counts at its lines in
     the ERP as they stand now (an office correction, an added ticket), not the
     phone's own figures; a trip still to claim (or sent back) at the planner's */
  const inErp = (x) => !!x.claim.lineTotals && x.claim.status !== "unclaimed" && x.claim.status !== "rejected";
  const taOf = (x) => (inErp(x) ? Math.round(x.claim.lineTotals.taFinal) : x.calc.ta);
  const daOf = (x) => (inErp(x) ? Math.round(x.claim.lineTotals.daFinal) : x.calc.da);
  // the cab bills (SM / ZSM): their own claim, part of the month's TA
  const cab = cabTotals(useCabs(f.emp, f.month, !!f.canCab).claims);
  // the own-car fuel lines (in no trip) and the cab claim: part of the month's TA, so
  // TA + DA is the dashboard's final for the month (30 Nov 2026: it counts cab claims too)
  const own = ownLineTotals(mc);
  const extra = (k) => own[k].total + cab[k].total;
  const by = (pick, withOwn) => {
    const sumOf = (pred) => f.claimed.filter((x) => pred(x.claim.status)).reduce((s, x) => s + pick(x), 0);
    return {
      total: f.claimed.reduce((s, x) => s + pick(x), 0) + (withOwn ? own.total + cab.total : 0),
      // approved: trip by trip by the officer too (it read "Approved ₹0" while trips were approved)
      payroll: sumOf((s) => s === "okd" || s === "approved" || s === "paid") + (withOwn ? extra("approved") : 0),
      // in the claim, with the officer
      submitted: sumOf((s) => s === "submitted" || s === "review" || s === "sent") + (withOwn ? extra("waiting") : 0),
      // still to claim, or sent back to fix
      toClaim: sumOf((s) => s === "unclaimed" || s === "rejected") + (withOwn ? extra("draft") : 0),
    };
  };
  const ta = by(taOf, true);
  const da = by(daOf, false);
  const carTrips = f.claimed.filter((x) => x.calc.car).length;
  const nights = f.claimed.reduce((s, x) => s + x.calc.nights.length, 0);
  const withBill = f.claimed.reduce((s, x) => s + x.calc.nights.filter((n) => n.bill).length, 0);
  // nights still at 50 % for want of a bill (BE / ABM days are at 100 % with none)
  const noBill = f.claimed.reduce((s, x) => s + x.calc.nights.filter((n) => !n.bill && !n.fullNoBill).length, 0);
  // the whole month by kind of day: HQ, EQ (out and back) and outstation
  const kindRow = (k) => {
    const xs = f.claimed.filter((x) => (k === "hq" ? x.trip.kind === "hq" : k === "tour" ? x.trip.kind === "tour" : x.trip.kind !== "hq" && x.trip.kind !== "tour"));
    return {
      days: xs.reduce((s, x) => s + x.trip.days.filter((d) => d.payable).length, 0),
      ta: xs.reduce((s, x) => s + taOf(x), 0),
      da: xs.reduce((s, x) => s + daOf(x), 0),
    };
  };
  const kinds = [
    ["HQ days", kindRow("hq")],
    ["EQ days", kindRow("day")],
    ["Outstation", kindRow("tour")],
  ].filter(([, r]) => r.days > 0);
  const daysWorked = kinds.reduce((s, [, r]) => s + r.days, 0);
  // own car and cab bills as rows of their own (no days)
  if (own.count) kinds.push(["Own car", { days: null, ta: own.total, da: 0 }]);
  if (cab.count) kinds.push(["Cab bills", { days: null, ta: cab.total, da: 0 }]);
  // the claim's trips, day by day, at what they are paid (7 Dec 2026, the
  // user: never a change or its reason -- tapping one opens its trip card)
  const inClaim = f.claimed.filter((x) => x.claim.status !== "unclaimed" && x.claim.status !== "rejected").sort((a, b) => a.trip.from.localeCompare(b.trip.from));
  // 7 Dec 2026 (the user): a row reads "1 → 2" (day numbers only), the tag, the city
  // below; TA and DA apart, as the dashboard; then icons with the trip's own bills
  const dd = (iso) => String(Number(String(iso).slice(8, 10)));
  const dayRange = (t) => (t.from === t.to ? dd(t.from) : `${dd(t.from)} → ${dd(t.to)}`);
  const billSum = (arr) => (arr || []).reduce((s, b) => s + (Number(b.amount) || 0), 0);
  const HELP_TONE = { raised: "bg-red-50 text-red-700", prog: "bg-orange-50 text-orange-700", done: "bg-green-50 text-green-700" };
  // the icon chips: [key, Icon, tone, count (shown when > 1 or no amount), amount, label]
  const chipsOf = ({ trip, claim, calc }) => {
    const stays = calc.billsAllowed ? claim.stays || [] : [];
    const foods = calc.billsAllowed ? claim.foods || [] : [];
    const fuels = claim.fuels || [];
    const tickets = calc.travelAllowed ? claim.travels || [] : [];
    const flown = trip.days.filter((d) => d.flight || d.company === "Travel").length;
    const coStay = trip.days.filter((d) => d.company === "Stay").length;
    const help = f.helpFor ? f.helpFor(trip) : null;
    return [
      stays.length > 0 && ["stay", BedDouble, "bg-indigo-50 text-indigo-700", stays.length, billSum(stays), "Stay bills"],
      foods.length > 0 && ["food", UtensilsCrossed, "bg-amber-50 text-amber-800", foods.length, billSum(foods), "Food bills"],
      tickets.length > 0 && ["ticket", TrainFront, "bg-sky-50 text-sky-800", tickets.length, billSum(tickets), "Train / bus tickets"],
      fuels.length > 0 && ["fuel", Fuel, "bg-green-50 text-green-700", fuels.length, billSum(fuels), "Fuel bills"],
      !fuels.length && calc.car && ["car", Car, "bg-green-50 text-green-700", 0, 0, "Own car"],
      flown > 0 && ["flight", Plane, "bg-sky-50 text-sky-700", flown, 0, "Travel by company"],
      coStay > 0 && ["costay", BedDouble, "bg-sky-50 text-sky-700", coStay, 0, "Stay by company"],
      help?.total > 0 && ["help", MessageSquare, HELP_TONE[help.state] || HELP_TONE.done, help.total, 0, "Help requests"],
    ].filter(Boolean);
  };

  return (
    <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 [&>*]:shrink-0 gap-3">
      <ModalTitle className="pr-10 text-lg font-extrabold text-gray-900">{m} · TA &amp; DA</ModalTitle>
      <div className="rounded-3xl bg-gray-100 p-3">
        <div className="flex items-start gap-3 px-1 pb-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-blue-600">
            <Car className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-extrabold text-gray-900">{m} summary</h3>
            <p className="text-[13px] leading-snug text-gray-600">
              {daysWorked} days worked · {f.stats.km} km
            </p>
          </div>
          {/* the claim's status (8 Dec 2026: one card, no separate claim card) */}
          {mc || f.monthClaim?.status === "loading" ? (
            <Pill ok={claimState === "approved" || claimState === "final"}>
              {f.monthClaim?.status === "loading"
                ? "loading…"
                : claimState === "none"
                  ? "nothing added yet"
                  : claimState === "open"
                    ? "not sent yet"
                    : claimState === "rejected"
                      ? "sent back · fix and send again"
                      : claimState === "sent"
                        ? `waiting for ${f.manager}`
                        : claimState === "final"
                          ? "finalised"
                          : "approved · final check pending"}
            </Pill>
          ) : null}
        </div>
        {/* one card: the month's TA + DA, one bar split between them, and
            where the money stands */}
        <div className="flex flex-col gap-3 rounded-2xl bg-white p-3.5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-blue-800">TA + DA</span>
              <b className="text-[26px] font-extrabold leading-tight tracking-tight text-gray-900">{inr(ta.total + da.total)}</b>
            </div>
          </div>
          <span
            className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-gray-100"
            role="img"
            aria-label={`TA ${inr(ta.total)}, DA ${inr(da.total)}`}
          >
            {ta.total > 0 && <i style={{ flex: ta.total }} className="block h-full rounded-full bg-blue-600" />}
            {da.total > 0 && <i style={{ flex: da.total }} className="block h-full rounded-full bg-sky-300" />}
          </span>
          <div className="flex flex-col gap-2">
            <Part icon={Route} dot="bg-blue-600" title="TA · travel" value={ta.total} sub={`${f.stats.km} km · ${carTrips ? `car on ${carTrips} trip${carTrips > 1 ? "s" : ""}` : "fare"}`} />
            <Part
              icon={BedDouble}
              dot="bg-sky-300"
              title="DA"
              value={da.total}
              sub={`${daysWorked} day${daysWorked === 1 ? "" : "s"}${nights ? ` · ${nights} outstation, ${withBill} with bill` : ""}`}
            />
          </div>
          {/* the month by kind of day */}
          {kinds.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-gray-100">
              <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,.6fr)_repeat(3,minmax(0,1fr))] gap-1 bg-gray-50 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                <span>Day</span>
                <span className="text-right">Days</span>
                <span className="text-right">TA</span>
                <span className="text-right">DA</span>
                <span className="text-right">Total</span>
              </div>
              {kinds.map(([label, r]) => (
                <div key={label} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,.6fr)_repeat(3,minmax(0,1fr))] gap-1 border-t border-gray-100 px-2.5 py-1.5 text-[12.5px] tabular-nums text-gray-700">
                  <span className="truncate font-bold text-gray-900">{label}</span>
                  <span className="text-right">{r.days ?? "—"}</span>
                  <span className="truncate text-right">{inr(r.ta)}</span>
                  <span className="truncate text-right">{inr(r.da)}</span>
                  <b className="truncate text-right text-gray-900">{inr(r.ta + r.da)}</b>
                </div>
              ))}
            </div>
          )}
          {noBill > 0 && (
            <span className="flex items-start gap-1 text-[11.5px] font-semibold leading-snug text-amber-700">
              <Zap className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              {noBill} night{noBill > 1 ? "s" : ""} at 50 % of DA — upload the bill to be paid in full once approved
            </span>
          )}
          {/* 8 Dec 2026 (the user): the claim card merged in -- a gap, then the trips day by day,
              a Total row, and where the money stands under it (was its own card + 3 figures) */}
        {/* 7 Dec 2026 (the user): the claim's trips day by day at what they are
            paid -- no "changed on the final check", no old amounts, no reasons
            (was: each change with who and why, 13/20 Nov); a row opens its trip card */}
        {/* 8 Dec 2026 (the user): one line a trip -- day numbers, the tag, one place (as the strip
            cards name a trip), TA and DA in columns under one header; the icon row below */}
        {mc && inClaim.length > 0 && (
          <div className="mt-2 overflow-hidden rounded-xl border border-gray-100">
            <div className={cn(ROW_GRID, "bg-gray-50 py-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-500")}>
              <span>Date</span>
              <span>Place</span>
              <span className="text-right">TA</span>
              <span className="text-right">DA</span>
              <span />
            </div>
            {inClaim.map((x) => {
              const chips = chipsOf(x);
              const tag = tripTag(x.trip);
              const place = x.trip.places?.[0] || String(x.trip.name || "").split(" · ").filter((s) => s !== "HQ")[0] || tag.where;
              return (
                <button
                  key={x.trip.id}
                  type="button"
                  onClick={() => f.openTrip(x.trip.id, "kpi")}
                  aria-label={`${rangeLabel(x.trip.from, x.trip.to)}, ${tag.full}, ${place}, TA ${inr(taOf(x))}, DA ${inr(daOf(x))}`}
                  className="flex w-full flex-col border-t border-gray-100 py-2 text-left hover:bg-gray-50 active:bg-gray-50"
                >
                  <span className={cn(ROW_GRID, "w-full")}>
                    <b className="whitespace-nowrap text-[13.5px] font-bold tabular-nums text-gray-900">{dayRange(x.trip)}</b>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] text-gray-700">{place}</span>
                      {/* the tag after the city: where (solid) | the work there (light), e.g. OS | HQ | EQ */}
                      <span title={tag.full} className="flex h-[17px] shrink-0 overflow-hidden rounded text-[9px] font-extrabold leading-[17px]">
                        <span className={cn("px-1", tag.work.length ? TAG_TONE[tag.where][0] : tag.where === "HQ" ? "bg-slate-100 text-slate-600" : TAG_TONE.OS[0])}>{tag.where}</span>
                        {tag.work.map((w) => (
                          <span key={w} className={cn("border-l border-white px-1", TAG_TONE[tag.where][1])}>{w}</span>
                        ))}
                      </span>
                    </span>
                    <b className="text-right text-[12.5px] font-bold tabular-nums text-gray-900">{inr(taOf(x))}</b>
                    <b className="text-right text-[12.5px] font-bold tabular-nums text-gray-900">{inr(daOf(x))}</b>
                    <ChevronRight className="h-3.5 w-3.5 justify-self-end text-gray-300" aria-hidden />
                  </span>
                  {chips.length > 0 && (
                    <span className="mt-1 flex flex-wrap items-center gap-1 px-3">
                      {chips.map(([key, Icon, tone, n, amt, label]) => (
                        <span key={key} title={label} className={cn("inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10.5px] font-semibold tabular-nums", tone)}>
                          <Icon className="h-3 w-3" aria-hidden />
                          {(n > 1 || !amt) && n > 0 ? <span>{n}</span> : null}
                          {amt > 0 && <span>{inr(amt)}</span>}
                          <span className="sr-only">{label}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
            {/* the claim's own car / cab lines (in no trip), so the rows add up to the Total */}
            {[["Own car", own.total], ["Cab bills", cab.total]].filter(([, v]) => v > 0).map(([label, v]) => (
              <div key={label} className={cn(ROW_GRID, "border-t border-gray-100 py-2")}>
                <span />
                <span className="truncate text-[13px] text-gray-700">{label}</span>
                <b className="text-right text-[12.5px] font-bold tabular-nums text-gray-900">{inr(v)}</b>
                <b className="text-right text-[12.5px] font-bold tabular-nums text-gray-900">{inr(0)}</b>
                <span />
              </div>
            ))}
            <div className={cn(ROW_GRID, "border-t border-gray-200 bg-gray-50 py-2")}>
              <b className="col-span-2 text-[12px] font-extrabold uppercase tracking-wide text-gray-700">Total</b>
              <b className="text-right text-[13px] font-extrabold tabular-nums text-gray-900">{inr(inClaim.reduce((s, x) => s + taOf(x), 0) + own.total + cab.total)}</b>
              <b className="text-right text-[13px] font-extrabold tabular-nums text-gray-900">{inr(inClaim.reduce((s, x) => s + daOf(x), 0))}</b>
              <span />
            </div>
          </div>
        )}
          <div className="grid grid-cols-3 gap-2 px-1">
            <Stand label="Approved" value={ta.payroll + da.payroll} />
            <Stand label="In approval" value={ta.submitted + da.submitted} />
            <Stand label="To claim" value={ta.toClaim + da.toClaim} hi />
          </div>
        </div>
        <div className="mt-2.5 flex flex-col gap-2 px-1">
        <Note>
          {claimState === "sent"
            ? `With ${f.manager} for approval — every ${m} trip you submit joins this one claim. Recall a trip to change it.`
            : claimState === "approved"
              ? `Approved by ${f.manager}. Final check by Accounts.`
              : claimState === "final"
                ? `Finalised${mc?.finalisedBy ? ` by ${mc.finalisedBy}` : ""}.`
              : claimState === "open" && mc?.lines.length
                ? `Saved but not sent — send it to ${f.manager}.${notAdded ? ` ${notAdded} trip${notAdded > 1 ? "s are" : " is"} not submitted yet.` : ""}`
                : claimState === "rejected"
                  ? `${f.manager} sent ${m} back — recall the trip to fix, submit it again, or send ${m} as it is.`
                  : `Each trip you submit goes to ${f.manager} in one claim for ${m}.${notAdded ? ` ${notAdded} trip${notAdded > 1 ? "s are" : " is"} not submitted yet.` : ""}`}
        </Note>
        {confirm && (
          <div role="alertdialog" aria-label={`Send ${m} for approval`} className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5">
            <b className="text-[13.5px] font-extrabold text-gray-900">
              Send {m} ({inr(mc?.total)}) to {f.manager} for approval?
            </b>
            <span className="text-[12px] leading-snug text-gray-600">
              {notAdded ? `${notAdded} trip${notAdded > 1 ? "s are" : " is"} not in it — add ${notAdded > 1 ? "them" : "it"} first if ${notAdded > 1 ? "they" : "it"} should be paid this month. ` : ""}
              You can recall it until it is approved.
            </span>
            <span className="flex gap-2">
              <button type="button" disabled={!!busy} onClick={() => setConfirm(false)} className="min-h-10 flex-1 rounded-xl border border-gray-300 bg-white text-[13.5px] font-bold text-gray-800">
                Cancel
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => act("send", () => f.actions.sendMonth(), `${m} sent to ${f.manager} for approval`)}
                className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-[13.5px] font-bold text-white disabled:opacity-60"
              >
                {busy === "send" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Yes, send
              </button>
            </span>
          </div>
        )}
        </div>
      </div>
      {/* 7 Dec 2026 (the user): no "Going by car? Request it" here -- the car is
          asked for on its own Car card */}
      <SheetFoot label="To claim" value={inr(ta.toClaim + da.toClaim)}>
        {(claimState === "open" || claimState === "rejected") && mc?.lines.length ? (
          <FootBtn disabled={confirm} busy={busy === "send"} onClick={() => setConfirm(true)}>
            Send {m}
          </FootBtn>
        ) : (
          <FootBtn ghost onClick={f.closeSheet}>
            Close
          </FootBtn>
        )}
      </SheetFoot>
    </div>
  );
}

function Part({ icon: Icon, dot, title, value, sub }) {
  return (
    <div className="flex items-center gap-2.5">
      <i className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dot)} aria-hidden />
      <div className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[13px] font-extrabold text-gray-900">
          <Icon className="h-3.5 w-3.5 text-blue-800" aria-hidden /> {title}
        </span>
        <span className="block truncate text-[11.5px] text-gray-500">{sub}</span>
      </div>
      <b className="text-[15px] font-extrabold text-gray-900">{inr(value)}</b>
    </div>
  );
}

const Stand = ({ label, value, hi }) => (
  <span className="flex min-w-0 flex-col">
    <small className="truncate text-[10.5px] font-bold uppercase tracking-wide text-gray-400">{label}</small>
    <b className={cn("truncate text-[14px] font-extrabold", hi ? "text-blue-700" : "text-gray-900")}>{inr(value)}</b>
  </span>
);

/* ---------- own car for a planned trip ---------- */

export function CarRequestSheet({ opts }) {
  const f = useFieldExpenses();
  const draft = opts?.draft || null;

  /* 25 Nov 2026 (the owner): the car is asked for a literal From-To range of one month. Inside
     it the car is used on the EQ and OS days only; HQ days keep their pay. The GM approves one
     amount for the whole range; the fuel bills of those days are shared out over them. */
  const [from, setFrom] = useState(draft?.from || "");
  const [to, setTo] = useState(draft?.to || "");
  const oneMonth = !from || !to || from.slice(0, 7) === to.slice(0, 7);
  const range = !!from && !!to && from <= to && oneMonth;

  // what the month already shows in the range: its EQ / OS days, and any already claimed
  const inR = (d) => d.payable && TRAVEL_TYPES.has(d.dayType) && d.date >= from && d.date <= to;
  const known = range ? f.claimed.flatMap((x) => x.trip.days.filter(inR).map((d) => ({ d, x }))) : [];
  const claimedDays = known.filter(({ x }) => x.claim && x.claim.status !== "unclaimed");
  const kmOf = (d) => (d.legs || []).reduce((a, l) => a + (l.flown ? 0 : (Number(l.rounded_km ?? l.km) || 0) * (l.both_ways ? 2 : 1)), 0);
  const knownKm = Math.round(known.reduce((a, { d }) => a + kmOf(d), 0));

  // one fuel price for every car: petrol (12 Nov 2026)
  const fuel = "Petrol";
  const [kmIn, setKmIn] = useState(draft?.km != null ? String(draft.km) : "");
  // null: not touched, the ask follows the suggestion; otherwise what was typed
  const [askIn, setAskIn] = useState(draft?.ask != null ? String(draft.ask) : null);
  const [busy, setBusy] = useState(false);

  const km = kmIn !== "" ? Math.max(0, Math.round(Number(kmIn) || 0)) : knownKm;
  const tolls = 0; // not paid (13 Nov 2026)
  const fuelAmt = fuelCost(km, fuel);
  const sugg = fuelAmt;
  const ask = askIn != null ? Math.max(0, Math.round(Number(askIn) || 0)) : sugg;
  const ok = range && !claimedDays.length && km > 0 && ask > 0;
  const places = [...new Set(known.map(({ x }) => x.trip.name).filter(Boolean))].join(" · ");

  const send = async () => {
    setBusy(true);
    try {
      await f.actions.requestOwnCar({ planId: null, tripId: null, from, to, places: places || "EQ / OS days", km, fuel, fuelCost: fuelAmt, tolls, suggested: sugg, ask });
      toast.success(`Car request sent to ${f.carApprover}`);
      f.closeSheet();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const input = "h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm outline-none focus:border-blue-500";
  return (
    <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 [&>*]:shrink-0 gap-3">
      <ModalTitle className="pr-10 text-lg font-extrabold text-gray-900">Request car</ModalTitle>
      <Note>
        {`For the EQ and OS days between these dates (HQ days keep their pay). Until ${f.carApprover} approves, they are paid the normal fare. Once approved, the amount is the limit for the whole range: scan the fuel bills (any bill of the month) and they are shared over those days. Tolls are not paid.`}
      </Note>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[13px] font-bold text-gray-700">
          From
          <input type="date" className={input} value={from} onChange={(e) => { setFrom(e.target.value); if (!to || e.target.value > to) setTo(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-bold text-gray-700">
          To
          <input type="date" className={input} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {!oneMonth && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] font-semibold text-amber-800">Pick dates within one month — ask again for the next month.</p>}
      {range && (
        <p className="rounded-xl bg-gray-50 px-3 py-2 text-[12.5px] text-gray-600">
          {known.length ? `${known.length} EQ / OS day${known.length > 1 ? "s" : ""} so far in these dates` : "No EQ / OS day yet in these dates"}
          {knownKm ? ` · ~${knownKm} km` : ""}
        </p>
      )}
      {claimedDays.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] font-semibold text-amber-800">
          {claimedDays.length === 1 ? "One EQ / OS day here is" : `${claimedDays.length} EQ / OS days here are`} already claimed — change the dates to leave {claimedDays.length === 1 ? "it" : "them"} out.
        </p>
      )}

      {range && (
        <label className="flex flex-col gap-1 text-[13px] font-bold text-gray-700">
          Km by car in these dates (all of it)
          <input type="number" inputMode="numeric" min="0" className={input} placeholder={knownKm ? String(knownKm) : "e.g. 460"} value={kmIn} onChange={(e) => setKmIn(e.target.value)} />
        </label>
      )}

      {range && km > 0 && (
        <div className="rounded-2xl bg-gray-100 px-3 py-2.5 text-[12.5px] text-gray-600">
          <div className="flex justify-between gap-2 py-0.5">
            <span>
              Fuel · {km} km ÷ {MILEAGE_KM_PER_L} km/l × ₹{FUEL_PRICE[fuel]}
            </span>
            <b className="text-gray-900">{inr(fuelAmt)}</b>
          </div>
          <div className="mt-1 flex justify-between gap-2 border-t border-dashed border-gray-300 pt-1.5 font-bold text-gray-900">
            <span>Suggested</span>
            <b className="text-[15px] font-extrabold">{inr(sugg)}</b>
          </div>
          <label className="mt-2 flex flex-col gap-1 text-[12.5px] font-bold text-gray-700">
            <span>
              Your ask <small className="font-medium text-gray-500">· edit if needed</small>
            </span>
            <span className="flex h-11 items-center gap-1 rounded-xl border border-gray-300 bg-white px-3">
              <span className="text-gray-400">₹</span>
              <input type="number" inputMode="numeric" min="0" step="10" value={askIn ?? String(sugg)} onChange={(e) => setAskIn(e.target.value)} className="w-full bg-transparent text-sm font-semibold outline-none" aria-label="Amount asked" />
            </span>
          </label>
        </div>
      )}

      <SheetFoot label={range ? (ask === 0 ? "type the amount you ask for" : ask !== sugg ? `asking · suggested ${inr(sugg)}` : "asking · as suggested") : "Pick the dates"} value={range && km ? inr(ask) : "—"}>
        <FootBtn disabled={!ok} busy={busy} onClick={send}>
          Request
        </FootBtn>
      </SheetFoot>
    </div>
  );
}

/* ---------- one car request ---------- */

export function RequestSheet({ req }) {
  const f = useFieldExpenses();
  const ok = req.status === "approved";
  const no = req.status === "rejected";
  const n = Math.round((new Date(req.to) - new Date(req.from)) / 86400000) + 1;
  const [busy, setBusy] = useState(false);
  const row = (k, v) => (
    <div className="flex justify-between gap-3 border-b border-gray-100 py-2 text-[13px]">
      <span className="shrink-0 text-gray-500">{k}</span>
      <span className="text-right font-semibold text-gray-900">{v}</span>
    </div>
  );
  // recall = withdraw it, then reopen the form with its values to edit and resend
  const recall = async () => {
    setBusy(true);
    try {
      await f.actions.withdrawRequest(req.id);
      f.openCarRequest({ tripId: req.tripId || null, draft: req });
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 [&>*]:shrink-0 gap-2">
      <ModalTitle className="pr-10 text-lg font-extrabold text-gray-900">{ok ? "Car approved for these dates" : no ? "Car not approved" : "Car requested"}</ModalTitle>
      <div className="flex flex-wrap items-center gap-2">
        <Pill ok={ok}>{ok ? "approved" : no ? "rejected" : "awaiting approval"}</Pill>
        <span className="text-[12.5px] text-gray-500">{ok || no ? `by ${f.carApprover}` : `waiting for ${f.carApprover}`} · {req.id}</span>
      </div>
      <div className="mt-1">
        {row("Dates", `${rangeLabel(req.from, req.to)} · ${n} day${n > 1 ? "s" : ""}`)}
        {row("Route", req.places)}
        {row("Estimated", `~${req.km} km`)}
        {row("Fuel price", `₹${FUEL_PRICE.Petrol}/l`)}
        {row("Fuel", `${inr(req.fuelCost ?? fuelCost(req.km))} · ${req.km} km ÷ ${MILEAGE_KM_PER_L} km/l × ₹${FUEL_PRICE.Petrol}`)}
        {req.tolls > 0 && row("Tolls (asked before)", inr(req.tolls))}
        {row("Suggested", inr((req.fuelCost ?? fuelCost(req.km)) + (req.tolls || 0)))}
        <div className="flex justify-between gap-3 py-2 text-[14px] font-bold text-gray-900">
          <span>{ok ? "Approved up to" : req.status === "rejected" ? "Not approved · asked" : "Asked"}</span>
          <b className="text-[16px] font-extrabold">{inr(ok ? req.ask : req.asked || req.ask)}</b>
        </div>
        {ok && req.asked && req.approvedAmount !== req.asked && row("You asked", inr(req.asked))}
        {req.note && row(ok ? "GM's note" : "Reason", req.note)}
      </div>
      <Note>
        {ok
          ? "For the EQ and OS days in these dates. Scan the fuel bills (any bill of the month) on any of those trips: together they are paid up to the approved amount, an equal share on each of those days. No bill: the fare is paid. HQ days keep their pay. Tolls are not paid."
          : no
            ? "These trips are paid the normal fare. You can ask again."
            : `Until ${f.carApprover} approves, the trip is paid the normal allowance.`}
      </Note>
      <SheetFoot label={ok ? "Car allowance on" : no ? "Not approved" : `Awaiting ${f.carApprover}`} value={rangeLabel(req.from, req.to)}>
        {ok || no ? (
          <FootBtn ghost onClick={f.closeSheet}>
            Close
          </FootBtn>
        ) : (
          <FootBtn ghost busy={busy} onClick={recall}>
            <Undo2 className="h-4 w-4" aria-hidden /> Recall &amp; edit
          </FootBtn>
        )}
      </SheetFoot>
    </div>
  );
}
