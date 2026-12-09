// pages/api/claims/upload-view.js
//
// GET ?month=YYYY-MM   x-erp-endpoint / x-erp-token: the rep's own
//
// THE UPLOAD BILLS SCREEN'S DATA (9 Dec 2026, the user: "amounts from the trip engine"). Every amount here is
// the live trip engine's own (ERP field_trip_engine, the same numbers the claim pays -- role rules, car pools,
// tickets against the fare, the arrival night and return day); the bill engine (ERP field_bill_trips) gives
// only the bills to check and the bills it does not pay, with why. Nothing is priced here.
// -> { month, hq, towns, counts, to_check, checked, sections: { car, cab, trips, other } }

import { allowedErpHosts } from "../../../lib/erpServer";
import { canClaimCabs } from "../../../shared/calendar/lib/field-expenses/claim-rules";

const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);
const KINDS = ["stays", "foods", "travels", "fuels", "tolls"];
const r0 = (n) => Math.round(Number(n) || 0);

async function erp(origin, auth, method, params) {
  const r = await fetch(`${origin}/api/method/${method}?${new URLSearchParams(params)}`, { headers: { ...auth, Accept: "application/json" }, redirect: "manual" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    let msg = "";
    try {
      msg = JSON.parse(JSON.parse(j._server_messages)[0]).message;
    } catch {
      msg = String(j.exception || "").split(":").slice(1).join(":").trim();
    }
    throw Object.assign(new Error(msg || `ERP HTTP ${r.status}`), { status: r.status === 403 ? 403 : 502 });
  }
  return j.message;
}

export function buildSections(bv, st, { canCab }) {
  const checked = Object.fromEntries((bv.checked || []).map((c) => [c.name, c]));
  // a sent / approved card's bills come back from its claim lines (no Upload id): matched by their file
  const byUrl = Object.fromEntries((bv.checked || []).map((c) => [c.file_url, c.name]));
  const item = (b, extra = {}) => {
    const c = checked[b.fp] || {};
    const v = c.values || {};
    return {
      name: b.fp,
      file_url: b.url || c.file_url,
      kind: v.kind || String(b.kind || "").toLowerCase(),
      title: v.vendor || b.vendor || "Bill",
      sub: extra.sub ?? (b.nights?.length > 1 ? `${b.nights.length} nights` : ""),
      amount: r0(b.billed ?? b.amount),
      date: b.date || null,
      nights: b.nights || [],
      ...(extra.why ? { why: extra.why, sub: extra.why } : {}),
    };
  };
  const placed = new Set();
  const other = [...(bv.sections?.other || [])];
  // each card's state (ERP trip engine): Open | Sent (with the manager) | Approved -- a sent / approved trip is view only
  const stateOf = new Map((st.cards || []).map((c) => [c.id, c.state]));
  const lockOf = (id) => (stateOf.get(id) === "Approved" ? "approved" : stateOf.get(id) === "Sent" ? "sent" : null);
  const trips = [];
  const pools = new Map();
  for (const v of st.view || []) {
    const t = v.trip || {};
    const c = v.calc || {};
    const cl = v.claim || {};
    const bills = KINDS.flatMap((k) =>
      (cl[k] || [])
        .map((b) => (b.fp ? b : byUrl[b.url] ? { ...b, fp: byUrl[b.url] } : b))
        .filter((b) => b.fp && checked[b.fp])
        .map((b) => ({ k, b })),
    );
    bills.forEach(({ b }) => placed.add(b.fp));
    // own car: the request's pool (fuel billed, its cap, what is paid) -- once per request
    if (c.carPool?.req) {
      const key = c.carPool.req.id || `${c.carPool.from}..${c.carPool.to}`;
      if (!pools.has(key)) pools.set(key, { used: r0(c.carPool.paid), cap: r0(c.carPool.cap), bills: [] });
    }
    for (const { k, b } of bills.filter((x) => x.k === "fuels")) {
      const p = c.carPool?.req ? pools.get(c.carPool.req.id || `${c.carPool.from}..${c.carPool.to}`) : null;
      if (p && c.carAllowed) p.bills.push(item(b));
      else other.push(item(b, { why: c.carAllowed ? "no approved car request for this trip" : "own car is not part of your role" }));
      void k;
    }
    const daBills = bills.filter((x) => x.k === "stays" || x.k === "foods");
    const tickets = bills.filter((x) => x.k === "travels");
    if (!c.billsAllowed) daBills.forEach(({ b }) => other.push(item(b, { why: c.fullNoBill ? "your outstation DA is already paid in full" : "stay / food bills are not part of your role" })));
    if (!c.travelAllowed) tickets.forEach(({ b }) => other.push(item(b, { why: "tickets are not paid on this trip" })));
    const showDa = c.billsAllowed ? daBills : [];
    const showTk = c.travelAllowed ? tickets : [];
    if (t.kind !== "tour" && !showDa.length && !showTk.length) continue;
    const pool = c.pool || {};
    const nights = (c.nights || []).map((n) => ({ ...n }));
    const nightOf = new Map(nights.map((n) => [n.date, n]));
    const days = new Map();
    const day = (date) => {
      if (!days.has(date)) {
        const n = nightOf.get(date);
        const own = n ? Math.min(r0(n.billSum), r0(n.paid)) : 0;
        days.set(date, n
          ? { date, limit: r0(n.full), da: r0(n.paid), own, base: Math.max(0, r0(n.paid) - own), moved: 0, bills: [], ...(n.eve ? { note: "arrival night" } : n.returnDay ? { note: "return day" } : {}) }
          : { date, limit: 0, bills: [] });
      }
      return days.get(date);
    };
    nights.forEach((n) => day(n.date));
    for (const { b } of showDa) {
      const at = (b.nights && b.nights[0]) || b.date;
      // a stay / food bill on a day that pays no DA (a return day with no visit there, a day off mid-trip): shown, not paid
      day(at).bills.push(nightOf.has(at) ? item(b) : item(b, { sub: "not paid — no DA that day" }));
    }
    const td = new Map((c.travelDays ? Object.values(c.travelDays) : []).map((x) => [x.date, x]));
    for (const { b } of showTk) {
      const x = [...td.values()].find((y) => y.date === b.date) || td.get(b.date);
      const sub = x ? (x.extra > 0 ? `₹${r0(x.extra).toLocaleString("en-IN")} over the fare` : "the fare is paid instead") : "";
      day(b.date).bills.push(item(b, { sub }));
    }
    // pool.paid already holds the top-up to half (claim-rules / trip engine nightsPaid + tripTopUp)
    const da = pool.on ? r0(pool.paid) : r0(pool.half);
    const locked = lockOf(t.id);
    if (locked) {
      // bills that went with the trip but are not on a claim line (a ticket below the fare, a bill over the limit or
      // on a day with no DA): still the trip's -- listed with it, marked not paid
      const shown = new Set([...days.values()].flatMap((d) => d.bills.map((x) => x.name)));
      for (const c of bv.checked || []) {
        if (c.card !== t.id || shown.has(c.name)) continue;
        const v = c.values || {};
        const at = (v.kind === "hotel" && v.check_in) || v.journey_date || v.bill_date || v.check_in;
        if (!at) continue;
        placed.add(c.name);
        day(at).bills.push({ name: c.name, file_url: c.file_url, kind: v.kind || "other", title: v.vendor || (v.kind ? v.kind[0].toUpperCase() + v.kind.slice(1) : "Bill"), sub: "sent with the trip · not paid (fare / limit)", amount: r0(v.total), date: at, nights: [] });
      }
      for (const d of days.values()) d.bills = d.bills.map((x) => ({ ...x, locked }));
    }
    trips.push({
      locked,
      from: t.eve && nights.some((n) => n.eve) ? t.eve : t.from,
      to: t.to,
      name: t.name || "Trip",
      da,
      limit: r0(pool.full),
      ta: r0(c.ta),
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    });
  }
  // cab: the bill engine's list, paid only to SM / ZSM
  const cabBills = bv.sections?.cab?.bills || [];
  const cab = canCab && cabBills.length ? { total: r0(cabBills.reduce((a, b) => a + (Number(b.amount) || 0), 0)), bills: cabBills } : null;
  if (!canCab) cabBills.forEach((b) => other.push({ ...b, why: "cab bills are paid only to SM / ZSM", sub: "cab bills are paid only to SM / ZSM" }));
  // a checked bill the bill engine pays but no card took (e.g. no trip card on its date)
  const seenOther = new Set(other.map((o) => o.name));
  const engPaid = [...(bv.sections?.car?.bills || []), ...(bv.sections?.trips || []).flatMap((t) => (t.days || []).flatMap((d) => d.bills || []))];
  const noCards = !(st.cards || []).length;
  const waitWhy = noCards ? "this month's trips aren't built yet — the bill goes on its trip once they are" : "not on a trip card yet — reload in a moment";
  // a bill dated inside a trip already sent / approved does not go on it (the claim is with the manager / done)
  const cardAt = (date) => (st.cards || []).find((c) => date && date >= (c.eve && c.eve < c.from ? c.eve : c.from) && date <= c.to) || null;
  for (const b of engPaid) {
    if (placed.has(b.name) || seenOther.has(b.name)) continue;
    const c = cardAt((b.nights && b.nights[0]) || b.date);
    const why = c && lockOf(c.id) === "approved" ? "its trip is already approved — ask the office to add it"
      : c && lockOf(c.id) === "sent" ? "its trip is sent to your manager — take the trip back to add it" : waitWhy;
    other.push({ ...b, why, sub: why });
  }
  const carList = [...pools.values()].filter((p) => p.bills.length);
  const car = carList.length ? { used: carList.reduce((a, p) => a + p.used, 0), cap: carList.reduce((a, p) => a + p.cap, 0), bills: carList.flatMap((p) => p.bills).sort((a, b) => String(a.date).localeCompare(String(b.date))) } : null;
  return { car, cab, trips, other };
}

/* A CLOSED (finalised) month, read only (9 Dec 2026, the user): every bill on each trip card -- also those added the
   old way, they are what the paid claim holds -- with the paid amounts; the car's fuel; the rides from the month's
   Cab claim. Nothing to check, nothing to add. */
const SLOT_KIND = { stays: "hotel", foods: "food", travels: "train", fuels: "fuel", tolls: "toll" };
export function buildClosedSections(st, cabLines) {
  const item = (k, b) => ({
    name: b.fp || b.url,
    file_url: b.url,
    kind: SLOT_KIND[k] || "other",
    title: b.vendor || "Bill",
    sub: b.nights?.length > 1 ? `${b.nights.length} nights` : "",
    amount: r0(b.billed ?? b.amount),
    date: b.date || null,
    nights: b.nights || [],
  });
  const trips = [];
  const pools = new Map();
  for (const v of st.view || []) {
    const t = v.trip || {};
    const c = v.calc || {};
    const cl = v.claim || {};
    if (c.carPool?.req) {
      const key = c.carPool.req.id || `${c.carPool.from}..${c.carPool.to}`;
      if (!pools.has(key)) pools.set(key, { used: r0(c.carPool.paid), cap: r0(c.carPool.cap), bills: [] });
      for (const b of cl.fuels || []) pools.get(key).bills.push(item("fuels", b));
    }
    const bills = ["stays", "foods", "travels"].flatMap((k) => (cl[k] || []).map((b) => ({ k, b })));
    if (t.kind !== "tour" && !bills.length) continue;
    const nights = c.nights || [];
    const nightOf = new Map(nights.map((n) => [n.date, n]));
    const days = new Map();
    const day = (date) => {
      if (!days.has(date)) {
        const n = nightOf.get(date);
        const own = n ? Math.min(r0(n.billSum), r0(n.paid)) : 0;
        days.set(date, n ? { date, limit: r0(n.full), da: r0(n.paid), own, base: Math.max(0, r0(n.paid) - own), moved: 0, bills: [] } : { date, limit: 0, bills: [] });
      }
      return days.get(date);
    };
    nights.forEach((n) => day(n.date));
    for (const { k, b } of bills) day((b.nights && b.nights[0]) || b.date).bills.push(item(k, b));
    trips.push({ from: t.eve && nights.some((n) => n.eve) ? t.eve : t.from, to: t.to, name: t.name || "Trip", da: r0(c.da), limit: r0(c.pool?.full), ta: r0(c.ta), paid: true,
      days: [...days.values()].filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date)) });
  }
  const carList = [...pools.values()].filter((p) => p.bills.length);
  const car = carList.length ? { used: carList.reduce((a, p) => a + p.used, 0), cap: carList.reduce((a, p) => a + p.cap, 0), bills: carList.flatMap((p) => p.bills) } : null;
  const cabBills = (cabLines || []).filter((l) => l.custom_bill).map((l) => ({ name: l.name, file_url: l.custom_bill, kind: "cab", title: String(l.description || "Cab").split(" · ")[1] || "Cab", sub: "", amount: r0(l.sanctioned_amount || l.amount), date: l.expense_date }));
  const cab = cabBills.length ? { total: cabBills.reduce((a, b) => a + b.amount, 0), bills: cabBills.sort((a, b) => String(a.date).localeCompare(String(b.date))) } : null;
  return { car, cab, trips, other: [] };
}

async function cabLinesOf(origin, auth, employee, month) {
  try {
    const q = new URLSearchParams({ filters: JSON.stringify([["employee", "=", employee], ["remark", "=", `Field Cab · ${month}`], ["docstatus", "<", 2]]), fields: JSON.stringify(["name"]), limit_page_length: "10" });
    const list = await fetch(`${origin}/api/resource/Expense%20Claim?${q}`, { headers: { ...auth, Accept: "application/json" } }).then((r) => (r.ok ? r.json() : { data: [] }));
    const docs = await Promise.all((list.data || []).map((c) => fetch(`${origin}/api/resource/Expense%20Claim/${encodeURIComponent(c.name)}`, { headers: { ...auth, Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null))));
    return docs.flatMap((d) => d?.data?.expenses || []);
  } catch {
    return [];
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const userErp = String(req.headers["x-erp-token"] || "").trim();
  if (!userErp) return res.status(401).json({ error: "Sign in again." });
  const month = String(req.query.month || "");
  // HR / viewers may look at a rep's month; the ERP decides who may see whom
  const employee = /^[\w-]{2,20}$/.test(String(req.query.employee || "")) ? String(req.query.employee) : null;
  const who = employee ? { employee } : {};
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: "Which month?" });
  let origin;
  try {
    const url = new URL(String(req.headers["x-erp-endpoint"] || ""));
    if (!allowedErpHosts().has(url.host.toLowerCase())) throw new Error("host");
    origin = url.origin;
  } catch {
    return res.status(400).json({ error: "That ERP is not one this app talks to." });
  }
  const auth = { Authorization: tokenHeader(userErp) };
  try {
    const [bv, st, fm] = await Promise.all([
      erp(origin, auth, "field_bill_trips", { action: "view", month, ...who }),
      erp(origin, auth, "field_trip_engine", { action: "state", month, ...who }),
      erp(origin, auth, "field_expense_month", { month, ...who }).catch(() => null),
    ]);
    const emp = fm?.employee || {};
    if (bv.closed) {
      // a finalised month: read only, the paid claim's bills and amounts
      const sections = buildClosedSections(st, await cabLinesOf(origin, auth, bv.employee, month));
      const n = (sections.car?.bills.length || 0) + (sections.cab?.bills.length || 0) + sections.trips.reduce((a, t) => a + t.days.reduce((x, d) => x + d.bills.length, 0), 0);
      return res.status(200).json({ month, closed: true, employee: bv.employee, employee_name: bv.employee_name, hq: bv.hq, towns: bv.towns,
        counts: { to_check: 0, checked: n, total: n, duplicate: 0, outside: 0 }, to_check: [], checked: [], sections });
    }
    const sections = buildSections(bv, st, { canCab: canClaimCabs(emp.role, emp.seat) });
    // the whole month approved: view only, like a closed month
    const monthLocked = (st.cards || []).length > 0 && st.cards.every((c) => c.state === "Approved") ? "approved" : null;
    return res.status(200).json({ month, closed: false, monthLocked, employee: bv.employee, hq: bv.hq, towns: bv.towns, counts: bv.counts, to_check: bv.to_check, checked: bv.checked, sections });
  } catch (e) {
    console.error("upload-view:", e.message);
    return res.status(e.status || 502).json({ error: e.message });
  }
}
