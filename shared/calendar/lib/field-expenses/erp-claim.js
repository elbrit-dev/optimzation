/* The rep's field TA/DA as ERP Expense Claims: ONE claim per employee per
   month (12 Nov 2026), found by its remark "Field TA/DA · 2026-10". No AI yet.

   Submitting a trip SENDS it (12 Nov 2026): its lines go into the month's
   claim and the claim goes through the ERP's "Expense Claim Approval"
   workflow to the rep's reporting officer. Still one claim for the month: a
   claim already waiting with the officer is taken back (Withdraw), the trip
   added, and sent again, so the officer approves the month as one. A trip's
   lines are the claim's rows dated inside the trip -- trips never overlap --
   so submitting it again replaces them and recalling it removes them. Once
   the month is approved it is closed: a later trip starts a new claim.

   Rows, each its own Expense Claim Type, no sub type:
     Travel           the day's TA as the ERP priced it -- unless the own car
                      is approved AND fuel / toll bills are scanned: then the
                      bills are the TA (no bills = the fare stays)
     Fuel / Toll      those own-car bills, capped at the approved amount
     Travel (ticket)  23 Nov 2026: RBM and above, no own car -- train / bus
                      tickets, day by day (departure date): when a day's tickets
                      come to MORE than the fare of its journey, the tickets
                      are that journey's TA (one Travel line per ticket, in
                      full) and the day's fare line keeps only the rest (the
                      local run); less, the day's fare line stays as it is
     Daily Allowance  the day's DA as the ERP priced it (an outstation day is
                      50 % of its rate until a bill is approved)
     Stay / Food      the trip's checked hotel and food bills, DAY BY DAY: a
                      hotel bill one line per night (split evenly), a food
                      bill on its date; each day paid as billed between its
                      50 % and 100 % (they replace that day's DA row) -- a DA
                      top-up row below 50 %, trimmed above 100 % */

import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import { DAY_TYPE_LABEL, dayLabel, fareBasis } from "@calendar/lib/field-expenses/field-days";
import { stayShares, ticketDay } from "@calendar/lib/field-expenses/claim-rules";
import { parseTripTag, tripTag } from "../../../../components/features/expense-claims/fieldTrips";

const api = () => import("../../../../components/features/expense-claims/data/claimsApi");
const connOf = (m) => m.makeConn({ url: AUTH_CONFIG.erpUrl, token: AUTH_CONFIG.authToken });

export const monthRemark = (month) => `Field TA/DA · ${month}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthWord = (month) => MON[Number(month.slice(5, 7)) - 1] || month;
/* The month's claim can still take trips: not yet sent, or sent back. */
export const isOpen = (c) => !c || (c.docstatus === 0 && ["Draft", "Rejected"].includes(c.status));

const stops = (d) => (d.route || []).map((s) => s.place).filter(Boolean).join(" → ");
const inTrip = (trip) => (date) => date >= trip.from && date <= trip.to;
/* a line with a tag that is not a trip's ("Own car · 18–24 Oct · …", the office's own lines): never a
   trip's line -- a trip sent / recalled again keeps it (28 Nov 2026) */
export const isOwnLine = (l) => !!String(l?.trip || "").trim() && !parseTripTag(l.trip);
/* The month's own lines -- the own-car fuel ("Own car · 16–24 Oct · …"), in no trip -- added up
   as the cab bills are: approved / with the officer / not sent (30 Nov 2026: the summary left out
   Janardhanan's own car, Rs 18,857, and read Rs 61,747 against the ERP's Rs 80,604).
   mc: loadMonthClaim's result. -> { count, total, approved, waiting, draft } */
export function ownLineTotals(mc) {
  const claims = mc ? mc.all || [{ status: mc.status, lines: mc.lines }] : [];
  const out = { count: 0, total: 0, approved: { total: 0 }, waiting: { total: 0 }, draft: { total: 0 } };
  // each ERP line once (30 Nov 2026): Janardhanan's Rs 18,857 of fuel read Rs 37,714 live --
  // the same line reached here twice
  const seen = new Set();
  for (const c of claims) {
    for (const l of c.lines || []) {
      if (!isOwnLine(l)) continue;
      const key = l.id || `${l.date}|${l.type}|${l.amount}|${l.trip}|${l.note}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = Math.round(Number(l.adjusted ? l.final : l.amount) || 0);
      const done = ["Approved", "Verified", "Paid"].includes(c.status);
      const sent = c.status === "Waiting for Approval" || c.status === "In Review";
      const at = done || (sent && l.decision === "Approved") ? "approved" : sent ? "waiting" : "draft";
      out.count += 1;
      out.total += a;
      out[at].total += a;
    }
  }
  return out;
}
/* A month-claim line that is this trip's: tagged with it, or dated inside it. A ticket
   dated the day before the trip (the overnight bus out) is outside its dates -- by date
   alone it stayed behind when the trip was taken out, and the officer approved a trip
   of one ticket line with no DA (Ashok Ganesan, 5-6 Oct, 30 Nov 2026). */
const ofTrip = (trip) => (l) => {
  if (isOwnLine(l)) return false;
  const t = parseTripTag(l.trip);
  return (!!t && t.from === trip.from && t.to === trip.to) || inTrip(trip)(l.date);
};

/* Bills as claim rows, each with its ERP file, the last ones trimmed so the
   rows add up to `pay` (a cap). -> [{ date, type, sub, note, amount, bill, signed }] */
function billRows(bills, pay, capNote) {
  const out = [];
  let left = pay;
  for (const { b, type, note } of bills) {
    const counted = Math.round(Number(b.amount) || 0);
    if (!(counted > 0) || left <= 0) continue;
    const amount = Math.min(counted, left);
    left -= amount;
    // a handwritten bill (12 Nov 2026): the rep's reason and the payment
    // proof's link ride in the line's own description (no extra ERP fields);
    // the approvals page reads them back from there
    const hand = b.manual
      ? ` · handwritten: ${String(b.why || "no reason given").replace(/·/g, "-").trim()}${b.proof ? ` · proof: ${b.proof}` : b.cash ? " · paid in cash" : ""}`
      : "";
    out.push({
      date: b.date, type, sub: "", note: `${note}${amount < counted ? ` · ${capNote}` : ""}${hand}`, amount, bill: b.url, file: b.fileName, signed: b.signed,
      ...(b.fromSent ? { fromSent: true } : {}),
      ...(b.manual && b.proofName ? { proofFile: b.proofName } : {}),
    });
  }
  return out;
}

/* The claim's rows for a trip. -> [{ date, type, sub, note, amount, bill?, signed? }] */
export function tripClaimRows(trip, claim, calc, data) {
  const rows = [];
  // outstation days whose DA their own stay + food bills pay instead
  const billedNights = calc.pool?.on ? calc.nights.filter((n) => n.billSum > 0) : [];
  // pooled (27 Nov 2026): with a bill on the trip every night's DA is in the pool -- a night with
  // no bill writes no DA row of its own; the trip's top-up to half is one row below
  const anyBilled = billedNights.length > 0;
  const pooled = new Set(anyBilled ? calc.nights.map((n) => n.date) : []);
  for (const d of trip.days) {
    if (!d.payable) continue;
    // the day's tickets over its journey fare: they are the journey's TA
    const tk = !calc.carBilled ? calc.travelDays?.[d.date] : null;
    const byTicket = !!tk && tk.extra > 0;
    if (byTicket) {
      const rest = d.ta - tk.base;
      if (rest > 0)
        rows.push({ date: d.date, type: "Travel", sub: "", note: `TA · ${dayLabel(d.date)} · local run (the journey is paid by ticket below)`, amount: rest });
      const lines = (claim.travels || [])
        .filter((b) => ticketDay(trip, b.date) === d.date)
        .map((b) => ({ b, type: "Travel", note: `TA by ticket · ${b.vendor || "train / bus"} · ${dayLabel(d.date)} · tickets ₹${tk.tickets} over the fare ₹${tk.base} (+₹${tk.extra})` }));
      rows.push(...billRows(lines, tk.tickets, "capped"));
    }
    // a car day's TA is its share of the fuel (below); the trip's other days keep their fare
    if (!(calc.carDays && calc.carDays[d.date] != null) && !byTicket && d.ta > 0) {
      const basis = fareBasis(d, data);
      rows.push({
        date: d.date,
        type: "Travel",
        sub: "",
        note: `TA · ${dayLabel(d.date)} · ${stops(d) || DAY_TYPE_LABEL[d.dayType] || "field work"}${basis ? ` · ${basis}` : ""}${
          d.flight ? ` · travel by company${d.flight.legs.length ? `: ${d.flight.legs.join(", ")}` : ""} at ₹0` : ""
        }`,
        amount: d.ta,
      });
    }
    if (d.da > 0 && !pooled.has(d.date)) {
      const half = d.osDaFull > 0 && d.da < d.osDaFull;
      rows.push({
        date: d.date,
        type: "Daily Allowance",
        sub: "",
        note: `DA · ${dayLabel(d.date)} · ${DAY_TYPE_LABEL[d.dayType] || d.dayType}${half ? ` · 50 % of ₹${d.osDaFull} (no bill)` : ""}`,
        amount: d.da,
      });
    }
  }

  // stay + food bills, DAY BY DAY (12 Nov 2026): each outstation day's stay
  // share and its own food, paid as billed between the day's 50 % and 100 % --
  // the last bills of a day trimmed above it, a DA top-up below it; what one
  // day goes over is not carried to another
  // a hotel bill is split over ALL its nights; a holiday / day-off night's
  // share is not paid (24 Nov 2026)
  const work = new Set(calc.nights.map((x) => x.date));
  for (const n of billedNights) {
    const lines = [];
    for (const b of claim.stays || []) {
      const share = stayShares(b)[n.date];
      if (!share) continue;
      const all = (b.nights || []).length || 1;
      const off = (b.nights || []).filter((d) => !work.has(d)).length;
      lines.push({
        b: { ...b, amount: share, date: n.date },
        type: "Stay",
        note: `Stay · ${b.vendor || "hotel"} · ${dayLabel(n.date)}${n.eve ? " · arrival night (travelled the day before)" : ""}${
          all > 1 ? ` · 1 of ${all} nights of a ₹${b.amount} bill${off ? ` (${off} on a holiday / day off, not paid)` : ""}` : ""
        }`,
      });
    }
    for (const b of (claim.foods || []).filter((x) => x.date === n.date)) {
      lines.push({ b, type: "Food", note: `Food · ${b.vendor || "bill"} · ${dayLabel(n.date)}` });
    }
    rows.push(...billRows(lines, n.paid, `capped: the trip's stay + food over its full DA ₹${calc.pool?.full ?? n.full}`));
  }
  // the trip's bills under half its DA: one top-up for the trip (27 Nov 2026)
  if (anyBilled && calc.pool.topUp > 0) {
    const at = calc.nights[0].date;
    rows.push({
      date: at,
      type: "Daily Allowance",
      sub: "",
      note: `DA top-up · ${dayLabel(at)} · the trip's stay + food bills ₹${Math.round(calc.pool.bills)} raised to half its DA (₹${Math.round(calc.pool.half)})`,
      amount: calc.pool.topUp,
    });
  }

  // own car (28 Nov 2026): NOT on the trip -- its fuel is sent from the Car sheet (addCarToMonth)
  // every line carries its trip, so the officer can decide trip by trip
  const tag = tripTag(trip);
  return rows.map((r) => ({ ...r, trip: tag }));
}

/* The rep's claim for the month (null = none yet), shaped for the planner:
   { name, status, open, total, lines, posting } */
export async function loadMonthClaim(employee, month) {
  if (!employee) return null;
  const m = await api();
  const conn = connOf(m);
  // every claim of the month, newest first: once one is approved, trips added
  // later go into a new one (13 Nov 2026) -- each trip's status is the status
  // of the claim its lines are in
  const found = await m.fetchClaimsByRemark(conn, employee, monthRemark(month));
  if (!found.length) return null;
  // each line's trip and the officer's decision on that trip
  const marked = await Promise.all(found.map((x) => m.withTripMarks(conn, x)));
  const c = marked[0];
  // after the officer: the final check on the field-expenses dashboard --
  // adjustments (who, why) and the finalised amount
  const fin = ["Approved", "Verified", "Paid"].includes(c.status) ? await m.fetchMyFieldClaim(conn, month).catch(() => null) : null;
  return {
    name: c.id,
    status: c.status,
    open: isOpen(c),
    total: c.claimed,
    lines: c.lines,
    // all the month's claims, newest first (the first is this one)
    all: marked.map((x) => ({ name: x.id, status: x.status, open: isOpen(x), lines: x.lines })),
    posting: c.posting,
    raw: c,
    final: fin ? fin.final : null,
    adjustments: fin ? fin.adjustments : [],
    finalisedBy: fin ? fin.finalisedBy : null,
    // when it was finalised: the payroll is the month after (payrollOf)
    finalisedOn: fin ? fin.finalisedOn : null,
    additionalSalary: fin ? fin.additionalSalary : null,
  };
}

/* The trip's own lines in the month's claim: tagged with this trip's dates,
   or (saved before the tag) untagged inside them. */
/* trips: the month's trips as they are now. A line tagged with a trip that no
   longer exists (the office reworked the month: 15-20 Oct is now 15-17 Oct +
   20 Oct -- 24 Nov 2026) belongs to the trip that holds its date, so the
   reworked card still shows what was claimed and its bills. */
export function tripLinesOf(lines, trip, trips = null) {
  const live = trips ? new Set(trips.map((x) => `${x.from}..${x.to}`)) : null;
  return (lines || []).filter((l) => {
    if (isOwnLine(l)) return false;
    const t = parseTripTag(l.trip);
    if (t && (!live || live.has(`${t.from}..${t.to}`))) return t.from === trip.from && t.to === trip.to;
    return l.date >= trip.from && l.date <= trip.to;
  });
}

/* A submitted trip as the ERP has it (13 Nov 2026), for a browser that has no
   record of it -- another phone, another site (app-uat), cleared storage:
   the planner kept the trip's state only on the device it was claimed from,
   so everything there read "To claim". The bills come back from their lines
   (a hotel bill's nights from its per-night lines), the totals from the
   lines' amounts. Not signed: to change the trip it is recalled and its
   bills scanned again, as on any device. */
const HAND = / · handwritten: ([^·]*?)(?: · proof: (\S+)| · (paid in cash))?$/;
export function claimFromErp(lines) {
  const byUrl = new Map();
  const bills = { stays: [], foods: [], fuels: [], tolls: [], travels: [] };
  // a Travel line with a bill is a travel bill (23 Nov 2026); the fare's own lines have none
  const KIND = { Stay: "stays", Food: "foods", Fuel: "fuels", Toll: "tolls", Travel: "travels" };
  let ta = 0;
  let da = 0;
  for (const l of lines) {
    const amount = Math.round(Number(l.amount) || 0);
    if (["Travel", "Fuel", "Toll"].includes(l.type)) ta += amount;
    else da += amount;
    const kind = KIND[l.type];
    if (!kind || !l.bill) continue;
    const hand = HAND.exec(l.note || "");
    const seen = byUrl.get(l.bill);
    if (seen) {
      seen.amount += amount;
      seen.billed = seen.amount;
      if (kind === "stays" && !seen.nights.includes(l.date)) seen.nights.push(l.date);
      continue;
    }
    const b = {
      id: `erp-${l.id}`,
      url: l.bill,
      date: l.date,
      amount,
      billed: amount,
      nights: kind === "stays" ? [l.date] : [],
      vendor: l.ai?.vendor || "",
      fromErp: true,
      // a hotel bill's whole stay and total (23 Nov 2026): spreadStays puts its
      // other nights on the cards not yet sent
      ...(kind === "stays" && l.stay ? { checkIn: l.stay.checkIn, checkOut: l.stay.checkOut, stayTotal: l.stay.total } : {}),
      ...(hand ? { manual: true, why: hand[1].trim(), proof: hand[2] || null, cash: !!hand[3] } : {}),
    };
    byUrl.set(l.bill, b);
    bills[kind].push(b);
  }
  for (const b of bills.stays) b.nights.sort();
  return {
    status: "submitted",
    recalled: false,
    car: bills.fuels.length + bills.tolls.length > 0,
    ...bills,
    claimed: { total: ta + da, ta, da },
    fromErp: true,
  };
}

// another trip's line, as it is (its trip tag and the officer's decision on
// it are kept by the ERP's "Field Trip Decision Guard" when unchanged)
const keep = (l) => ({ id: l.id, type: l.type, sub: "", date: l.date, note: l.note, amount: l.amount, bill: l.bill || "", ...(l.trip ? { trip: l.trip } : {}) });

/* Write the month's claim with `lines` (create it if there is none). An empty
   claim is deleted. -> name | null */
async function writeMonth(m, conn, employee, month, current, lines) {
  if (!lines.length) {
    if (current) await m.deleteClaim(conn, current.id);
    return null;
  }
  lines.sort((a, b) => a.date.localeCompare(b.date));
  return m.saveClaim(conn, {
    claim: current || undefined,
    employee,
    postingDate: current?.posting || `${month}-${String(new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate()).padStart(2, "0")}`,
    remark: monthRemark(month),
    lines,
  });
}

const WAITING = "Waiting for Approval";

/* The month claim's risk score over every line, written by the checker login
   (/api/claims/check with no bill to check: it only re-scores the claim).
   Never stops a submit -- the score is for the verifiers. -> result | null */
async function rescore(m, conn, name) {
  try {
    return await m.checkClaim(conn, name, [], {});
  } catch (e) {
    console.warn("[field] risk score not written:", e?.message || e);
    return null;
  }
}

/* The month's claim to change, as it stands: one waiting with the officer is
   taken back first (Withdraw -> Draft); one already approved (or with
   Accounts) is closed, so a later trip starts a new claim for the month.
   -> { current, wasSent } */
async function openForChange(m, conn, employee, month) {
  let current = await m.fetchClaimByRemark(conn, employee, monthRemark(month));
  let wasSent = false;
  if (current && current.status === WAITING) {
    await m.applyAction(conn, current.id, "Withdraw");
    current = await m.fetchClaimByRemark(conn, employee, monthRemark(month));
    wasSent = true;
  }
  // each line's trip tag (the GraphQL read has none): ofTrip matches a trip's lines by it
  if (current && isOpen(current)) current = await m.withTripMarks(conn, current);
  return { current: isOpen(current) ? current : null, closed: current && !isOpen(current) ? current : null, wasSent };
}

/* Submit a trip (12 Nov 2026: submit IS send). Its lines go into the month's
   claim (its own dates replaced) and the claim goes to the reporting officer
   -- one claim for the month, so a claim already waiting with the officer is
   taken back, the trip added, and sent again. Before sending, the trip's
   bills: their files moved onto the claim (so the officer can open them) and
   the bill rows scored by the AI checker login from each bill's signed check
   (/api/claims/check) -- a scored row is what lets the officer's approval be
   final. -> { name, sent, checked, warning } */
export async function addTripToMonth({ employee, month, trip, claim, calc, data }) {
  const m = await api();
  const conn = connOf(m);
  const rows = tripClaimRows(trip, claim, calc, data);
  if (!rows.length) throw new Error("Nothing to claim on this trip.");
  const name = await m.retryOnConflict(async () => {
    const { current } = await openForChange(m, conn, employee, month);
    const others = (current?.lines || []).filter((l) => !ofTrip(trip)(l)).map(keep);
    // eslint-disable-next-line no-unused-vars
    const mine = rows.map(({ signed, file, proofFile, fromSent, ...r }) => ({ ...r, bill: r.bill || "" }));
    return writeMonth(m, conn, employee, month, current, [...others, ...mine]);
  });
  if (!name) throw new Error("The claim could not be saved.");

  // the bills: onto the claim, then scored -- and the claim's risk score
  // (every line) written each time, bills or not (13 Nov 2026)
  let checked = null;
  let warning = null;
  const billed = rows.filter((r) => r.bill);
  if (!billed.length) checked = await rescore(m, conn, name);
  if (billed.length) {
    try {
      // the bills and any payment proofs (each file once), onto the claim
      const files = [...new Set(billed.flatMap((r) => [r.file, r.proofFile]).filter(Boolean))];
      await Promise.all(files.map((f) => m.attachFileTo(conn, f, name)));
      const saved = await m.fetchClaimByRemark(conn, employee, monthRemark(month));
      const reads = {};
      for (const r of billed) {
        const line = (saved?.lines || []).find((l) => l.bill === r.bill && l.type === r.type && l.date === r.date);
        if (line && r.signed?.sig) reads[line.id] = r.signed;
        // a hotel night spread from a bill sent on another card: no read of its own,
        // the checker scores it from that card's line (23 Nov 2026)
        else if (line && r.fromSent) reads[line.id] = { spread: true };
      }
      const ids = Object.keys(reads);
      if (!ids.length) {
        warning = "The bills were added but could not be matched for their check.";
        checked = await rescore(m, conn, name);
      } else {
        checked = await m.checkClaim(conn, name, ids, reads);
        if (checked?.skipped) warning = `Bill check not run: ${checked.reason}`;
      }
    } catch (e) {
      warning = `The bills were added, but their check did not finish (${e?.message || e}). They will get a person's look after your officer approves.`;
    }
  }

  // and to the officer
  try {
    await m.applyAction(conn, name, "Send for Approval");
    return { name, sent: true, checked, warning };
  } catch (e) {
    return { name, sent: false, checked, warning: `Added to your ${monthWord(month)} claim, but it could not be sent (${e?.message || e}). Send it from the ${monthWord(month)} card.` };
  }
}

/* An approved own-car request's fuel (28 Nov 2026), sent from the Car sheet -- decoupled from the trips:
   one Fuel line per fuel bill dated inside the request, paid as billed up to its approved amount,
   tagged "Own car · 18–24 Oct · places" (not a trip's tag, so trips sent later keep it). Re-sending
   replaces that request's lines. Bills onto the claim and scored, then the claim to the officer, as a trip.
   req: { id, from, to, places, ask, approvedAmount }  bills: the request's fuel bills (with url / signed / fileName)
   -> { name, sent, warning, amount } */
export const carTag = (req) => {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = (x) => `${Number(x.slice(8, 10))} ${MON[Number(x.slice(5, 7)) - 1]}`;
  const span = req.from === req.to ? d(req.from) : req.from.slice(5, 7) === req.to.slice(5, 7) ? `${Number(req.from.slice(8, 10))}–${d(req.to)}` : `${d(req.from)}–${d(req.to)}`;
  return `Own car · ${span}${req.places ? ` · ${req.places}` : ""}`.slice(0, 140);
};
export async function addCarToMonth({ employee, month, req, bills }) {
  const m = await api();
  const conn = connOf(m);
  const cap = Math.round(Number(req.approvedAmount ?? req.ask) || 0);
  const tag = carTag(req);
  const rows = billRows(bills.map((b) => ({ b, type: "Fuel", note: `Own car · fuel · ${tag.replace(/^Own car · /, "")}` })), cap, `car approved up to ₹${cap}`)
    .map((r) => ({ ...r, trip: tag }));
  if (!rows.length) throw new Error("No fuel bill inside this car request.");
  const name = await m.retryOnConflict(async () => {
    const { current } = await openForChange(m, conn, employee, month);
    // the request's lines already on the claim are replaced, never doubled (29 Nov 2026): the claim read here carries
    // no trip tags, so a line goes when it is a fuel line for one of these bills (same photo) or carries the tag
    const urls = new Set(rows.map((r) => r.bill).filter(Boolean));
    const others = (current?.lines || []).filter((l) => String(l.trip || "") !== tag && !(l.type === "Fuel" && l.bill && urls.has(l.bill))).map(keep);
    // eslint-disable-next-line no-unused-vars
    const mine = rows.map(({ signed, file, proofFile, fromSent, ...r }) => ({ ...r, bill: r.bill || "" }));
    return writeMonth(m, conn, employee, month, current, [...others, ...mine]);
  });
  if (!name) throw new Error("The claim could not be saved.");
  let warning = null;
  try {
    const files = [...new Set(rows.map((r) => r.file).filter(Boolean))];
    await Promise.all(files.map((f) => m.attachFileTo(conn, f, name)));
    const saved = await m.fetchClaimByRemark(conn, employee, monthRemark(month));
    const reads = {};
    for (const r of rows) {
      const line = (saved?.lines || []).find((l) => l.bill === r.bill && l.type === "Fuel" && l.date === r.date);
      if (line && r.signed?.sig) reads[line.id] = r.signed;
    }
    const ids = Object.keys(reads);
    if (ids.length) await m.checkClaim(conn, name, ids, reads);
    else await rescore(m, conn, name);
  } catch (e) {
    warning = `The fuel bills were added, but their check did not finish (${e?.message || e}).`;
  }
  const amount = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
  try {
    await m.applyAction(conn, name, "Send for Approval");
    return { name, sent: true, warning, amount };
  } catch (e) {
    return { name, sent: false, amount, warning: `Added to your ${monthWord(month)} claim, but it could not be sent (${e?.message || e}).` };
  }
}

/* Several HQ / EQ trips (no bills) into the month's claim in ONE save, then
   one risk score and one send -- the "claim all" of the HQ & EQ days card
   (13 Nov 2026). -> { name, sent, warning } */
export async function addTripsToMonth({ employee, month, items, data }) {
  const m = await api();
  const conn = connOf(m);
  const rows = items.flatMap(({ trip, claim, calc }) => tripClaimRows(trip, claim, calc, data));
  if (!rows.length) throw new Error("Nothing to claim on these days.");
  if (rows.some((r) => r.bill)) throw new Error("A day with bills is claimed from its own card.");
  const inAny = (l) => items.some(({ trip }) => ofTrip(trip)(l));
  const name = await m.retryOnConflict(async () => {
    const { current } = await openForChange(m, conn, employee, month);
    const others = (current?.lines || []).filter((l) => !inAny(l)).map(keep);
    // eslint-disable-next-line no-unused-vars
    const mine = rows.map(({ signed, file, proofFile, ...r }) => ({ ...r, bill: "" }));
    return writeMonth(m, conn, employee, month, current, [...others, ...mine]);
  });
  if (!name) throw new Error("The claim could not be saved.");
  await rescore(m, conn, name);
  try {
    await m.applyAction(conn, name, "Send for Approval");
    return { name, sent: true, warning: null };
  } catch (e) {
    return { name, sent: false, warning: `Added to your ${monthWord(month)} claim, but it could not be sent (${e?.message || e}). Send it from the ${monthWord(month)} card.` };
  }
}

/* Take a trip's lines back out of the month's claim. A claim waiting with the
   officer is taken back, the trip removed, and what is left sent again; one
   already approved can't change. -> name | null */
/* ERP MODE (29 Nov 2026, erp-trips.js): the ERP has written the trip's lines into the month's one claim
   (field_trip_engine action=submit). Here, as addTripToMonth does after its own write: the bills checked
   from the signed reads this device holds (the claim's bills, as the ERP gave them) and the claim sent.
   claims: the trips' claims ({ stays, foods, ... }) as shown before the submit. -> { name, sent, checked, warning } */
export async function checkAndSendErp({ month, submitted, claims }) {
  const m = await api();
  const conn = connOf(m);
  const name = submitted?.claim;
  if (!name) throw new Error("The claim could not be saved.");
  const byUrl = new Map();
  for (const c of [].concat(claims || []))
    for (const k of ["stays", "foods", "fuels", "tolls", "travels"]) for (const b of c?.[k] || []) if (b?.url && !byUrl.has(b.url)) byUrl.set(b.url, b);
  let checked = null;
  let warning = null;
  const billed = (submitted.lines || []).filter((l) => l.bill);
  try {
    if (!billed.length) checked = await rescore(m, conn, name);
    else {
      const reads = {};
      for (const l of billed) {
        const b = byUrl.get(l.bill);
        if (b?.signed?.sig) reads[l.id] = b.signed;
        else if (b?.fromSent) reads[l.id] = { spread: true };
      }
      const ids = Object.keys(reads);
      if (!ids.length) {
        warning = "The bills were added but could not be matched for their check.";
        checked = await rescore(m, conn, name);
      } else {
        checked = await m.checkClaim(conn, name, ids, reads);
        if (checked?.skipped) warning = `Bill check not run: ${checked.reason}`;
      }
    }
  } catch (e) {
    warning = `The bills were added, but their check did not finish (${e?.message || e}). They will get a person's look after your officer approves.`;
  }
  try {
    await m.applyAction(conn, name, "Send for Approval");
    return { name, sent: true, checked, warning };
  } catch (e) {
    return { name, sent: false, checked, warning: `Added to your ${monthWord(month)} claim, but it could not be sent (${e?.message || e}). Send it from the ${monthWord(month)} card.` };
  }
}
/* ERP MODE: the ERP took the trip's lines out (action=recall) -- what is left scored again, and sent back if it was */
export async function afterRecallErp({ recalled }) {
  if (!recalled?.claim) return null;
  const m = await api();
  const conn = connOf(m);
  await rescore(m, conn, recalled.claim);
  if (recalled.was_sent) await m.applyAction(conn, recalled.claim, "Send for Approval");
  return recalled.claim;
}

export async function removeTripFromMonth({ employee, month, trip }) {
  const m = await api();
  const conn = connOf(m);
  let resend = false;
  const name = await m.retryOnConflict(async () => {
    const { current, closed, wasSent } = await openForChange(m, conn, employee, month);
    resend = resend || wasSent;
    if (!current) {
      if (closed) throw new Error(`Your ${monthWord(month)} claim is already approved — this trip can't be changed any more.`);
      return null;
    }
    const left = current.lines.filter((l) => !ofTrip(trip)(l)).map(keep);
    return writeMonth(m, conn, employee, month, current, left);
  });
  // what is left: its risk score again (any change to the lines clears it)
  if (name) await rescore(m, conn, name);
  if (name && resend) await m.applyAction(conn, name, "Send for Approval");
  return name;
}

/* Send the month's claim to the reporting officer -- only needed when a
   submit saved the trip but could not send it, or after a rejection. */
export async function sendMonth({ employee, month }) {
  const m = await api();
  const conn = connOf(m);
  const current = await m.fetchClaimByRemark(conn, employee, monthRemark(month));
  if (!current || !current.lines.length) throw new Error(`Nothing in your ${monthWord(month)} claim yet — submit a trip first.`);
  if (!isOpen(current)) throw new Error(`Your ${monthWord(month)} claim is already sent.`);
  await rescore(m, conn, current.id);
  await m.applyAction(conn, current.id, "Send for Approval");
  return current.id;
}

/* Take the sent month back (Waiting for Approval -> Draft). */
export async function recallMonth({ employee, month }) {
  const m = await api();
  const conn = connOf(m);
  const current = await m.fetchClaimByRemark(conn, employee, monthRemark(month));
  if (!current) throw new Error("No claim for this month.");
  await m.applyAction(conn, current.id, "Withdraw");
  return current.id;
}

/* ---------- own-car requests (the ERP's Car Request, decided by the GM) ---------- */

/* The signed-in rep's requests, newest first. -> [request] */
export async function loadCarRequests() {
  const m = await api();
  return (await m.fetchMyCarRequests(connOf(m))).requests;
}
export async function requestCar(req) {
  const m = await api();
  return m.createCarRequest(connOf(m), req);
}
export async function withdrawCar(id) {
  const m = await api();
  return m.withdrawCarRequest(connOf(m), id);
}
