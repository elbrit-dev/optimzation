"use client";

/* Field layer state for the planner: the signed-in rep's TA/DA for the month on
   screen (from the ERP's Field Expense Day, see lib/field-expenses), grouped
   into trips, each trip's claim (stay bills, car, fuel and toll bills, status)
   and the rep's own-car requests, plus which sheet is open. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { buildTrips, fetchFieldMonth, monthStats, tripsFromCards } from "@calendar/lib/field-expenses/field-days";
import { CAR_APPROVER, canClaimCabs, canUseCar, carPools, claimsStays, payrollOf, plannedTrips, tripChecks, tripClaim } from "@calendar/lib/field-expenses/claim-rules";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import * as store from "@calendar/lib/field-expenses/trip-claims-store";
import * as monthErp from "@calendar/lib/field-expenses/erp-claim";
import { listMyBills, releaseTripBill, restoreLegacyBill, saveBillCard } from "@calendar/lib/field-expenses/bill-reader";
import { helpSummary, listMonthHelp } from "@calendar/lib/field-expenses/trip-help";
import { fetchUploadOn } from "@calendar/lib/field-expenses/upload-bills-api";
import { addBillErp, deviceId, fetchTripState, handOver, handedOver, impersonating, markHandedOver, recallErp, removeBillErp, submitErp } from "@calendar/lib/field-expenses/erp-trips";

const FieldContext = createContext(null);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const shiftMonth = (ym, n) => {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthWord = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1] || ym;

export function FieldExpensesProvider({ children }) {
  const { selectedDate, setSelectedDate, selectedUserId, allEvents, users } = useCalendar();
  /* Which month's TA/DA the layer works on (12 Nov 2026): a month is claimed
     in the NEXT month, so the current month's view shows last month.
       viewing the current month (Nov)   -> October (being claimed now)
       viewing any past month (Oct ...)  -> that month itself
       viewing a future month (Dec ...)  -> nothing yet
     So in December: October shows October, November and December show November. */
  const viewed = format(selectedDate || new Date(), "yyyy-MM");
  const current = format(new Date(), "yyyy-MM");
  const prev = shiftMonth(current, -1);
  const month = viewed >= current ? prev : viewed;
  const [state, setState] = useState({ month: null, status: "idle", data: null, error: null });
  const [sheet, setSheet] = useState(null); // { kind: "trip", id } | { kind: "car", tripId? }
  const [stripOpen, setStripOpen] = useState(false);

  // The layer is the signed-in rep's own money. A manager looking at someone
  // else's calendar would otherwise see their own trips over a colleague's visits.
  const viewingSelf =
    !selectedUserId?.length || !LOGGED_IN_USER.id || selectedUserId.includes(LOGGED_IN_USER.id);

  useEffect(() => {
    let alive = true;
    setState((s) => (s.month === month && s.status === "ready" ? s : { month, status: "loading", data: null, error: null }));
    fetchFieldMonth(month)
      .then((data) => alive && setState({ month, status: "ready", data, error: null }))
      .catch((error) => alive && setState({ month, status: "error", data: null, error }));
    return () => {
      alive = false;
    };
  }, [month]);

  // the claims belong to whoever the ERP says this is
  const emp = state.data?.employee?.code || null;
  const [claims, setClaims] = useState(() => store.loadClaims(null));
  useEffect(() => {
    setClaims(store.loadClaims(emp));
    return store.subscribeClaims((who, next) => who === emp && setClaims(next));
  }, [emp]);

  /* THE ERP DRIVES THE TRIPS (29 Nov 2026, lib/field-expenses/erp-trips.js): for the people the ERP names,
     the cards and their bills come from the ERP (Field Trip Engine) -- after this device has handed over
     what only it had. The local store is left as it is, a backup. */
  // only someone the ERP names asks it for trips (the month's data says so): nobody else costs the ERP anything
  const erpKey = emp && viewingSelf && state.data?.erpMode ? `${emp}|${month}` : null;
  const [erp, setErp] = useState({ key: null, mode: "local", data: null, handover: null });
  // "tap to retry" when the ERP's view could not be read (9 Dec 2026)
  const [erpTry, setErpTry] = useState(0);
  useEffect(() => {
    if (!erpKey) return undefined;
    let alive = true;
    (async () => {
      const data = await fetchTripState(month);
      if (!alive) return;
      if (!data.erp) return setErp({ key: erpKey, mode: "local", data: null, handover: null });
      // 9 Dec 2026 (the user): the rules live on the server only -- an answer without the ERP's priced view
      // is shown as unavailable, never priced here
      if (!Array.isArray(data.view)) return setErp({ key: erpKey, mode: "error", data: null, handover: null, error: new Error("old engine") });
      // handed over already -- or someone else using the account here (impersonation): just the ERP's view, nothing handed over
      if (handedOver(erpKey) || impersonating()) return setErp({ key: erpKey, mode: "erp", data, handover: null });
      const r = await handOver(month, store.loadClaims(emp), deviceId(), typeof window !== "undefined" ? window.location.host : "");
      if (!alive) return;
      if (r.handover?.ok) {
        markHandedOver(erpKey, r.handover.sync);
        setErp({ key: erpKey, mode: "erp", data: r, handover: r.handover });
      } else if (Array.isArray(r.view)) {
        // 9 Dec 2026: the hand-over did not match, but the rules live on the server only -- the ERP's view is
        // shown anyway (the phone's copy was archived in Field Phone Sync for the office; tried again next open)
        setErp({ key: erpKey, mode: "erp", data: r, handover: r.handover || null });
      } else setErp({ key: erpKey, mode: "error", data: null, handover: r.handover || null, error: new Error("hand-over") });
    })().catch((error) => alive && setErp({ key: erpKey, mode: "error", data: null, handover: null, error }));
    return () => {
      alive = false;
    };
  }, [erpKey, emp, month, erpTry]);
  // UPLOAD BILLS (9 Dec 2026): switched on per rep in the ERP (Field Expense Settings.upload_bills_employees) --
  // one place for every bill; the trip sheets' and the car / ride sheets' own bill buttons step aside
  const [uploadOn, setUploadOn] = useState({ emp: null, on: false });
  useEffect(() => {
    if (!emp || !viewingSelf) return undefined;
    let alive = true;
    fetchUploadOn().then((on) => alive && setUploadOn({ emp, on })).catch(() => alive && setUploadOn({ emp, on: false }));
    return () => {
      alive = false;
    };
  }, [emp, viewingSelf]);
  const erpOn = erp.key === erpKey && erp.mode === "erp" && !!erp.data;
  // 9 Dec 2026: while the ERP's view is wanted but not here yet (loading or failed) nothing is priced on the phone
  const erpWaiting = !!erpKey && !erpOn && !(erp.key === erpKey && erp.mode === "local");
  // the ERP has this person (handed over or not): this device never forgets a trip on its own
  const erpEnabled = erp.key === erpKey && (erp.mode === "erp" || !!erp.enabled);
  const refreshErp = useCallback(
    () =>
      erpOn
        ? fetchTripState(month).then((data) => {
            setErp((e) => (e.key === erpKey ? { ...e, data } : e));
            return data;
          })
        : Promise.resolve(null),
    [erpOn, erpKey, month]
  );

  // the month's ERP Expense Claim (one per rep per month): what is in it and
  // whether it is still open, sent, or approved -- read fresh after each change
  const [monthClaim, setMonthClaim] = useState({ month: null, status: "idle", claim: null, error: null });
  const refreshMonthClaim = useCallback(() => {
    if (!emp) return Promise.resolve(null);
    setMonthClaim((s) => (s.month === month ? { ...s, status: s.status === "ready" ? "ready" : "loading" } : { month, status: "loading", claim: null, error: null }));
    return monthErp
      .loadMonthClaim(emp, month)
      .then((claim) => {
        setMonthClaim({ month, status: "ready", claim, error: null, at: Date.now() });
        return claim;
      })
      .catch((error) => setMonthClaim({ month, status: "error", claim: null, error }));
  }, [emp, month]);
  useEffect(() => {
    refreshMonthClaim();
  }, [refreshMonthClaim]);

  // a trip this device has as sent, with no lines in any of the month's ERP
  // claims any more (the claim was deleted): forget it here, so it reads "to
  // claim" again. Only after a load that finished AFTER the trip was sent --
  // right after a submit the old answer is still on screen for a moment.
  useEffect(() => {
    if (!emp || erpEnabled || monthClaim.status !== "ready" || monthClaim.month !== month || !monthClaim.at) return;
    const rows = state.data?.rows || [];
    if (!rows.length) return;
    const all = monthClaim.claim ? monthClaim.claim.all || [{ lines: monthClaim.claim.lines }] : [];
    const monthTrips = buildTrips(rows, state.data?.employee?.hq);
    for (const t of monthTrips) {
      const c = store.claimOf(claims, t.id);
      if (c.status !== "submitted" && c.status !== "review") continue;
      const sent = Date.parse(c.submittedAt || "") || 0;
      if (sent && sent > monthClaim.at - 5000) continue;
      if (all.some((x) => monthErp.tripLinesOf(x.lines, t, monthTrips).length)) continue;
      store.resetTrip(emp, t.id);
    }
  }, [emp, month, monthClaim, claims, state.data, erpEnabled]);

  // own-car requests: in the ERP (Car Request, decided by the GM) -- read
  // fresh, and again after each change
  const [carReqs, setCarReqs] = useState({ emp: null, list: [] });
  const refreshCarRequests = useCallback(() => {
    if (!emp) return Promise.resolve([]);
    return monthErp
      .loadCarRequests()
      .then((list) => {
        setCarReqs({ emp, list });
        return list;
      })
      .catch(() => []);
  }, [emp]);
  useEffect(() => {
    refreshCarRequests();
  }, [refreshCarRequests]);
  const carRequests = useMemo(() => (carReqs.emp === emp ? carReqs.list : []), [carReqs, emp]);

  // the rep's help requests on the month's trips (24 Nov 2026): each trip card
  // and its Help bar take their colour from them -- read once, again after a
  // request or reply is sent ("seen" is bumped so the dots re-read too)
  const [help, setHelp] = useState({ key: null, list: [], seen: 0 });
  const helpKey = emp && viewingSelf ? `${emp}|${month}` : null;
  const refreshHelp = useCallback(() => {
    if (!helpKey) return Promise.resolve([]);
    const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    return listMonthHelp(`${month}-01`, `${month}-${String(last).padStart(2, "0")}`).then((list) => {
      setHelp((h) => ({ key: helpKey, list, seen: h.seen + 1 }));
      return list;
    });
  }, [helpKey, month]);
  useEffect(() => {
    refreshHelp();
  }, [refreshHelp]);
  const helpList = useMemo(() => (help.key === helpKey ? help.list : []), [help.key, help.list, helpKey]);

  const value = useMemo(() => {
    const rows = state.data?.rows || [];
    const byDate = new Map(rows.map((r) => [r.date, r]));
    /* ERP mode: the ERP's finished picture, card by card (trip, claim, calc, checks -- field_trip_engine action=state):
       shown as it is, no rules run here. Without it (an older engine), the ERP's cards and bills priced here. */
    const view = erpOn && Array.isArray(erp.data.view) ? erp.data.view : null;
    const trips = view
      ? view.map((v) => ({ ...v.trip, byDate }))
      : erpOn
        ? tripsFromCards(rows, erp.data.cards)
        : buildTrips(rows, state.data?.employee?.hq);
    const cardOf = new Map(erpOn ? (erp.data.cards || []).map((c) => [c.id, c]) : []);
    const billSource = erpOn ? erp.data.store : claims;
    const tripByDate = new Map();
    trips.forEach((t) => t.days.forEach((d) => tripByDate.set(d.date, t)));
    const role = state.data?.employee?.role || null;
    // eqKm: an EQ day above it is paid the rail fare -- and may take train / bus tickets (23 Nov 2026)
    const ctx = { role, requests: carRequests, eqKm: state.data?.bands?.eqKm };

    // each trip with its claim and what it is worth
    // a submitted trip's status is the month's claim's in the ERP, once the
    // trip's days are in that claim
    // -- and, while the month is with the officer or sent back, the officer's
    // own decision on THIS trip (they decide trip by trip): approved stays
    // approved, rejected is sent back with the reason
    const mcl = monthClaim.month === month ? monthClaim.claim : null;
    const ERP_STATUS = { "Waiting for Approval": "sent", Rejected: "rejected", Approved: "approved", Verified: "paid", Paid: "paid", "In Review": "review" };
    // a month can hold several claims (a new one once one is approved): the
    // trip's lines and status come from the claim that holds them
    const monthClaims = mcl ? mcl.all || [{ name: mcl.name, status: mcl.status, open: mcl.open, lines: mcl.lines }] : [];
    const live = (local, t) => {
      let holder = null;
      let mine = [];
      for (const c of monthClaims) {
        mine = monthErp.tripLinesOf(c.lines, t, trips);
        if (mine.length) {
          holder = c;
          break;
        }
      }
      // this browser has no record of the trip but the ERP has its lines: it
      // was claimed elsewhere (another phone or site) -- the ERP's word stands
      // 28 Nov 2026 (the owner: "we drive the UI"): a trip the ERP holds shows the ERP's lines and bills,
      // on every device -- an office fix to a sent trip reaches the rep's own phone, whose copy no longer wins
      const claim = mine.length
        ? { ...local, ...monthErp.claimFromErp(mine), status: local.status === "unclaimed" ? "submitted" : local.status, recalled: false }
        : local;
      if (claim.status !== "submitted" && claim.status !== "review") return claim;
      if (!holder) return claim;
      let s = ERP_STATUS[holder.status];
      const rej = mine.find((l) => l.decision === "Rejected");
      const ok = mine.every((l) => l.decision === "Approved");
      if (s === "sent" || s === "rejected") s = rej ? "rejected" : ok ? "okd" : s;
      const officer = rej
        ? { decision: "rejected", note: rej.decisionNote, by: rej.decidedBy, on: rej.decidedOn }
        : ok
          ? { decision: "approved", by: mine[0].decidedBy, on: mine[0].decidedOn }
          : null;
      // amounts changed after it was sent (13 Nov 2026): by the reporting
      // officer while it waited, or on the final check -- who, why, and what
      // it does to the trip's TA / DA
      // each change as a step: the officer's (kept on its own), then the final check's
      const changes = mine.flatMap((l) => {
        const steps = [];
        if (l.officerBy) steps.push({ id: `${l.id}:o`, step: "officer", type: l.type, date: l.date, amount: l.amount, final: l.officerAmount, reason: l.officerReason || "", by: l.officerBy });
        const sameAsOfficer = l.officerBy && l.adjustedBy === l.officerBy && Math.abs((l.final || 0) - (l.officerAmount || 0)) < 0.5;
        if (l.adjusted && !sameAsOfficer)
          steps.push({ id: `${l.id}:f`, step: l.officerBy ? "final" : "", type: l.type, date: l.date, amount: l.officerBy ? l.officerAmount : l.amount, final: l.final, reason: l.adjustReason || "", by: l.adjustedBy || "" });
        return steps;
      });
      // what the changes do to the trip: each changed line at its amount now
      const TA_LINE = new Set(["Travel", "Fuel", "Toll"]);
      const moved = mine.filter((l) => l.adjusted);
      const taDelta = moved.filter((l) => TA_LINE.has(l.type)).reduce((a, l) => a + (l.final - l.amount), 0);
      const daDelta = moved.filter((l) => !TA_LINE.has(l.type)).reduce((a, l) => a + (l.final - l.amount), 0);
      // the trip's lines as claimed and as they stand after any change
      const now = (l) => (l.adjusted ? l.final : l.amount);
      const lineTotals = {
        taFinal: mine.filter((l) => TA_LINE.has(l.type)).reduce((a, l) => a + now(l), 0),
        daFinal: mine.filter((l) => !TA_LINE.has(l.type)).reduce((a, l) => a + now(l), 0),
      };
      // the claim it is in (the trip sheet shows where THAT claim is)
      return {
        ...claim,
        ...(s ? { status: s } : {}),
        officer,
        changes,
        taDelta,
        daDelta,
        lineTotals,
        holder: { name: holder.name, status: holder.status, open: holder.open },
      };
    };
    const withClaims = view ? [] : trips.map((t) => ({ trip: t, claim: live(store.claimOf(billSource, t.id), t) }));
    // own car for a date range: one pool of fuel bills, capped once, split by days (25 Nov 2026)
    const pools = carPools(withClaims, carRequests, role);
    const claimed = view ? view.map((v, i) => ({ trip: trips[i], claim: v.claim, calc: v.calc, checks: v.checks })) : withClaims.map(({ trip: t, claim }) => {
      const base = tripClaim(t, claim, { ...ctx, carPool: pools.get(t.id) || null });
      const dTa = Math.round(claim.taDelta || 0);
      const dDa = Math.round(claim.daDelta || 0);
      // once a claim is approved, the dashboard writes its own amounts -- after
      // any change -- into the days (fx-claims-paid, 13 Nov 2026): then the
      // trip's figures already hold the change and it is not added twice
      const lt = claim.lineTotals;
      const inTa = !!(lt && dTa && Math.abs(base.ta - lt.taFinal) < 1);
      const inDa = !!(lt && dDa && Math.abs(base.da - lt.daFinal) < 1);
      const addTa = inTa ? 0 : dTa;
      const addDa = inDa ? 0 : dDa;
      const calc0 =
        dTa || dDa
          ? { ...base, taClaimed: base.ta - dTa + addTa, daClaimed: base.da - dDa + addDa, ta: base.ta + addTa, da: base.da + addDa, total: base.total + addTa + addDa }
          : base;
      // the office's own amounts on this card (Field Trip Adjustment), shown on the trip with their reason
      const office = cardOf.get(t.id)?.office || [];
      const oTa = office.filter((r) => ["Travel", "Fuel", "Toll"].includes(r.type)).reduce((a, r) => a + (Number(r.amount) || 0), 0);
      const oDa = office.reduce((a, r) => a + (Number(r.amount) || 0), 0) - oTa;
      const calc = office.length ? { ...calc0, office, ta: calc0.ta + oTa, da: calc0.da + oDa, total: calc0.total + oTa + oDa } : calc0;
      return { trip: t, claim, calc, checks: tripChecks(t, claim, calc) };
    });
    const byTrip = new Map(claimed.map((x) => [x.trip.id, x]));

    // upcoming trips from the rep's own HQ Tour Plan, for an own-car request
    const today = format(new Date(), "yyyy-MM-dd");
    const liveRequests = carRequests.filter((r) => r.status !== "withdrawn");
    const plans = plannedTrips({
      events: allEvents,
      me: LOGGED_IN_USER.id,
      homeHq: state.data?.employee?.hq,
      rows,
      today,
      hqTourPlanTag: TAG_IDS.HQ_TOUR_PLAN,
    }).map((p) => ({ ...p, request: liveRequests.find((r) => r.planId === p.id || (r.from <= p.to && r.to >= p.from)) || null }));

    // who approves: the rep's leave approver, as the team list names them
    // a future month: nothing to claim yet -- a short note and a jump back
    const away = viewed > current ? { text: `${monthWord(viewed)} is claimed from ${monthWord(shiftMonth(viewed, 1))}`, to: current, toLabel: `Go to ${monthWord(current).slice(0, 3)}` } : null;

    const approverEmail = String(LOGGED_IN_USER.leave_approver || "").toLowerCase();
    const approver = approverEmail ? (users || []).find((u) => String(u.email || "").toLowerCase() === approverEmail) : null;
    const manager = approver ? `${approver.name || approver.id}${approver.roleId ? ` (${approver.roleId})` : ""}` : "your manager";

    return {
      month,
      status: erpWaiting && state.status === "ready" ? (erp.key === erpKey && erp.mode === "error" ? "error" : "loading") : state.status,
      error: erpWaiting && erp.key === erpKey && erp.mode === "error" ? Object.assign(new Error("trips unavailable"), { code: "erp-trips" }) : state.error,
      retryErp: () => setErpTry((n) => n + 1),
      data: state.data,
      emp,
      role,
      canCar: canUseCar(role),
      // SM / ZSM: the month's cab bills on a card of their own, apart from TA/DA (20 Nov 2026)
      canCab: canClaimCabs(role, state.data?.employee?.seat),
      // who says yes to a car request
      carApprover: `the ${CAR_APPROVER}`,
      // stay and food bills start at RBM; the designation is the ERP's
      claimsBills: claimsStays(role),
      designation: state.data?.employee?.designation || null,
      // nothing to show for someone the ERP has no field days for (office staff)
      enabled: viewingSelf && !(state.status === "ready" && !state.data?.employee),
      rows,
      // working days with nothing on record, for the Non-reported card
      // nothing on record, or only a meeting with no HQ (21 Nov 2026): both go to the manager the same way
      nonReported: rows.filter((r) => r.nonReported || r.hqless),
      trips,
      claimed,
      // the ERP drives this person's trips (erp-trips.js); erpHandover: the last hand-over that did not switch
      erpMode: erpOn,
      uploadBills: uploadOn.emp === emp && uploadOn.on,
      erpHandover: erp.key === erpKey ? erp.handover : null,
      claimFor: (id) => byTrip.get(id) || null,
      // a trip's help requests, light ({ name, status, team }), and their summary
      helpOf: (trip) => helpList.filter((t) => t.from === trip.from && t.to === trip.to),
      helpFor: (trip) => helpSummary(helpList.filter((t) => t.from === trip.from && t.to === trip.to)),
      helpSeenTick: help.seen,
      // every request of the month (the Help card, 27 Nov 2026)
      helpAll: helpList,
      requests: liveRequests,
      plans,
      manager,
      approverId: approverEmail || null,
      // which payroll: the month after it is finalised, as the ERP's Finalise sets it
      payroll: payrollOf(month, { finalisedOn: monthClaim.month === month ? monthClaim.claim?.finalisedOn : null }),
      stats: monthStats(rows, trips),
      // the month on screen is not where this TA/DA lives: the strip says
      // where it is, and the calendar's days carry none of it
      away,
      goToMonth: (ym) => setSelectedDate?.(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)),
      dayOf: (date) => (away ? null : byDate.get(typeof date === "string" ? date : format(date, "yyyy-MM-dd")) || null),
      tripOf: (date) => (away ? null : tripByDate.get(typeof date === "string" ? date : format(date, "yyyy-MM-dd")) || null),
      sheet,
      stripOpen,
      // the month's ERP claim: { status, claim: { name, status, open, total, lines } | null }
      monthClaim: monthClaim.month === month ? monthClaim : { month, status: "loading", claim: null, error: null },
    };
  }, [month, viewed, current, setSelectedDate, state, viewingSelf, sheet, stripOpen, claims, emp, allEvents, users, monthClaim, carRequests, helpList, help.seen, erp, erpKey, erpOn, erpWaiting, uploadOn]);

  // from: "local" -- opened from the HQ & EQ days list, closing goes back there
  const openTrip = useCallback((id, from) => setSheet({ kind: "trip", id, ...(from ? { from } : {}) }), []);
  // opts.ids: only these trips (an HQ & EQ card's run of days, 27 Nov 2026)
  const openLocal = useCallback((opts) => setSheet({ kind: "local", ...(opts?.ids ? { ids: opts.ids } : {}) }), []);
  const openHelp = useCallback((opts) => setSheet({ kind: "help", ...(opts || {}) }), []);
  /* opts: { tripId } a travelled trip, { planId } a planned one, { draft } a recalled request's values */
  const openCarRequest = useCallback((opts = {}) => setSheet({ kind: "car", ...(typeof opts === "string" ? { tripId: opts } : opts || {}) }), []);
  const openRequest = useCallback((id) => setSheet({ kind: "request", id }), []);
  const openKpi = useCallback(() => setSheet({ kind: "kpi" }), []);
  // date: open straight on that day's form
  const openNonReport = useCallback((date) => setSheet({ kind: "nonreport", ...(date ? { date } : {}) }), []);
  const openCab = useCallback(() => setSheet({ kind: "cab" }), []);
  // from: "kpi" (7 Dec 2026) -- opened from the month summary, which stays open under it; closing goes back to it
  const closeSheet = useCallback(
    () => setSheet((s) => (s?.from === "local" ? { kind: "local", ...(s.ids ? { ids: s.ids } : {}) } : s?.from === "kpi" ? { kind: "kpi" } : null)),
    []
  );
  const toggleStrip = useCallback(() => setStripOpen((v) => !v), []);

  /* one hotel bill over several cards (23 Nov 2026): whenever the trips or
     the bills change (a trip recalled, the month loaded), each hotel bill is
     added to the cards not yet sent that hold its nights */
  const tripsRef = useRef([]);
  tripsRef.current = value.trips || [];
  // each trip's claim as shown -- a trip sent from another phone is rebuilt from the ERP
  const sourcesOf = (claimed) => (claimed || []).map((x) => ({ tripId: x.trip.id, status: x.claim?.status || "unclaimed", stays: x.claim?.stays || [] }));
  const claimedRef = useRef([]);
  claimedRef.current = value.claimed || [];
  useEffect(() => {
    if (!emp || !viewingSelf || erpOn) return; // the ERP carries and spreads the bills itself
    // a reworked month (24 Nov 2026): bills under a trip that no longer exists move to the trip holding their dates
    store.carryBills(emp, value.trips || []);
    store.spreadStays(emp, value.trips || [], { sources: sourcesOf(value.claimed) });
  }, [emp, viewingSelf, value.trips, value.claimed, claims, erpOn]);

  /* BILLS ON EVERY DEVICE (25 Nov 2026, the owner): once per sign-in, the rep's uploaded bills
     the ERP holds (not yet on a claim) come back onto their trip cards on this device -- and a
     bill only this device had gets its copy saved in the ERP for the others. */
  const restoredFor = useRef(null);
  useEffect(() => {
    if (!emp || !viewingSelf || restoredFor.current === emp) return;
    restoredFor.current = emp;
    (async () => {
      const rows = await listMyBills();
      const r = await store.restoreBills(emp, rows, restoreLegacyBill);
      for (const x of r.restored) if (x.fresh && x.bill?.fp) saveBillCard(x.bill.fp, { tripId: x.tripId, kind: x.kind, bill: x.bill });
      for (const x of r.backfill) saveBillCard(x.fp, x.card);
    })().catch(() => {});
  }, [emp, viewingSelf]);

  // ERP mode (erp-trips.js): every change goes to the ERP with the version of what this screen shows; if
  // another device changed something meanwhile the ERP says STALE -- the screen reloads and tries once more
  const erpRef = useRef(null);
  erpRef.current = erpOn ? erp.data : null;
  const erpWrite = useCallback(
    async (fn) => {
      const put = (data) => setErp((e) => (e.key === erpKey ? { ...e, data } : e));
      try {
        const data = await fn(erpRef.current?.version);
        put(data);
        return data;
      } catch (e) {
        if (!e?.stale) throw e;
        const fresh = await fetchTripState(month);
        put(fresh);
        const data = await fn(fresh.version);
        put(data);
        return data;
      }
    },
    [erpKey, month]
  );
  const erpBill = (data, tripId, kind, pick) => (store.claimOf(data?.store, tripId)[kind] || []).find(pick) || null;

  // actions, bound to this rep; each returns a promise (the ERP later)
  const actions = useMemo(
    () => ({
      // a checked bill (bill-reader.js readTripBill) onto the trip, and off it
      // again -- its fingerprint freed so the same bill can be scanned again
      // its copy goes to the ERP too, so the bill shows on any device until the trip is sent (25 Nov 2026)
      // ERP mode: the bill's card is saved in the ERP, which then shows it -> its id there
      addBill: (tripId, kind, bill) =>
        erpRef.current
          ? erpWrite((v) => addBillErp(month, v, tripId, kind, bill)).then((data) => erpBill(data, tripId, kind, (b) => b.fp === bill?.fp)?.id || null)
          : store.addBill(emp, tripId, kind, bill).then((id) => {
              saveBillCard(bill?.fp, { tripId, kind, bill });
              return id;
            }),
      // a hotel bill on several cards (spreadStays): freed only when no sent trip still claims it
      // ERP mode: the ERP takes it off every open card and frees it (kept as Removed) unless a sent trip claims it
      removeBill: (tripId, kind, id) => {
        if (erpRef.current) {
          const gone = erpBill(erpRef.current, tripId, kind, (b) => b.id === id);
          if (!gone?.fp) return Promise.reject(new Error("This bill can't be taken off here -- ask the office."));
          return erpWrite((v) => removeBillErp(month, v, tripId, gone.fp)).then(() => gone);
        }
        return store.removeBill(emp, tripId, kind, id).then((gone) => {
          // also a trip the ERP holds (sent from another phone) that claims the same bill
          const sentElsewhere = !!gone?.url && claimedRef.current.some((x) => x.trip.id !== tripId && (x.claim?.status || "unclaimed") !== "unclaimed" && (x.claim?.stays || []).some((b) => b.url === gone.url));
          return gone && !gone.stillUsed && !sentElsewhere ? releaseTripBill(gone) : null;
        });
      },
      // a hotel bill onto every other card its nights fall in (23 Nov 2026) -- the ERP does it itself in ERP mode
      spreadStays: (force) => (erpRef.current ? { added: [], waiting: [] } : store.spreadStays(emp, tripsRef.current, { force, sources: sourcesOf(claimedRef.current) })),
      // ERP mode: a trip's status is its lines in the month's claim -- the screen just reloads
      submitTrip: (tripId, totals) => (erpRef.current ? refreshErp() : store.submitTrip(emp, tripId, totals)),
      // the whole month's claim to the reporting officer, and back
      sendMonth: () => monthErp.sendMonth({ employee: emp, month }).finally(refreshMonthClaim),
      recallMonth: () => monthErp.recallMonth({ employee: emp, month }).finally(refreshMonthClaim),
      refreshMonthClaim,
      recallTrip: (tripId) => (erpRef.current ? refreshErp() : store.recallTrip(emp, tripId)),
      // own car: to the GM through the ERP, and back
      requestOwnCar: (req) => monthErp.requestCar(req).finally(refreshCarRequests),
      // an approved car's fuel into the month's claim, sent from the Car sheet (28 Nov 2026)
      sendCar: (req, bills) => monthErp.addCarToMonth({ employee: emp, month, req, bills }).finally(() => Promise.all([refreshMonthClaim(), refreshErp()])),
      withdrawRequest: (id) => monthErp.withdrawCar(id).finally(refreshCarRequests),
      refreshCarRequests,
      refreshErp,
      // ERP mode: the ERP writes / takes out the card(s)' lines (the app then checks the bills and sends)
      submitTripErp: (tripIds) => erpWrite((v) => submitErp(month, v, tripIds)),
      recallTripErp: (tripIds) => erpWrite((v) => recallErp(month, v, tripIds)),
      // after a help request / reply is sent, or one is opened (its dot goes)
      refreshHelp,
      seenHelp: () => setHelp((h) => ({ ...h, seen: h.seen + 1 })),
    }),
    [emp, month, refreshMonthClaim, refreshCarRequests, refreshHelp, refreshErp, erpWrite]
  );

  return (
    <FieldContext.Provider value={{ ...value, actions, openTrip, openLocal, openHelp, openCarRequest, openRequest, openKpi, openNonReport, openCab, closeSheet, toggleStrip }}>
      {children}
    </FieldContext.Provider>
  );
}

/* Outside the provider (the calendar used somewhere without it) the layer is
   simply off, so the shared month cell and agenda list keep working. */
export function useFieldExpenses() {
  return (
    useContext(FieldContext) || { enabled: false, dayOf: () => null, tripOf: () => null, claimFor: () => null, trips: [], rows: [], claimed: [], requests: [], nonReported: [] }
  );
}
