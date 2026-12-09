// pages/api/claims/place-bills.js
//
// POST { month: "YYYY-MM" }
//      x-erp-endpoint: <the page's ERP GraphQL URL>
//      x-erp-token:    <the user's ERP token>
//
// UPLOAD BILLS -> THE TRIP CARDS (9 Dec 2026). The bill engine (ERP field_bill_trips) decides where
// each checked bill is paid; the visit-based trip engine (ERP field_trip_engine) prices the cards and
// writes the claim. This puts every paid bill on the card covering its date, in its slot:
//   hotel -> stays (only the nights the bill engine accepted) · food -> foods ·
//   train / bus / flight -> travels · fuel (inside a car request) -> fuels.
// Bills the bill engine does not pay (toll, fuel outside a request, HQ-day food, a leave night,
// another month) come off any card. Cab bills keep their own Cab flow (not touched here).
// Each placed bill carries a trip read SIGNED here (the same shape as a planner trip bill,
// read-bill.js tripBillStep), so the send-time check (/api/claims/check) trusts it.
// Priority (the user, 9 Dec 2026): HR change > bill-based trip > visit-based trip -- at launch the bill engine
// may only JOIN or SPLIT visit cards (field_trip_engine action=bill_controls), never shorten one.
// -> { placed, cards: [{ id, from, to, eve, name, total }], skipped: [{ name, why }] }

import { allowedErpHosts } from "../../../lib/erpServer";
import { signRead } from "../../../lib/billReader";
import { canClaimCabs } from "../../../shared/calendar/lib/field-expenses/claim-rules";

const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);
const SLOT = { hotel: ["stays", "Stay"], food: ["foods", "Food"], train: ["travels", "Travel"], bus: ["travels", "Travel"], flight: ["travels", "Travel"], fuel: ["fuels", "Fuel"] };
const TITLE = { Stay: "Hotel bill", Food: "Food bill", Travel: "Travel bill", Fuel: "Fuel bill" };

async function erp(origin, auth, method, params, post = false) {
  const qs = new URLSearchParams(params);
  const r = await fetch(post ? `${origin}/api/method/${method}` : `${origin}/api/method/${method}?${qs}`, {
    method: post ? "POST" : "GET",
    headers: { ...auth, Accept: "application/json", ...(post ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(post ? { body: qs } : {}),
    redirect: "manual",
  });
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

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const userErp = String(req.headers["x-erp-token"] || "").trim();
  if (!userErp) return res.status(401).json({ error: "Sign in again." });
  const month = String(req.body?.month || "");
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
    // the bill engine's result and the visit-based cards, as the rep
    const view = await erp(origin, auth, "field_bill_trips", { action: "view", month });
    // 1. the bill engine's trips may JOIN visit cards or SPLIT one (never shorten; HR's own changes win) -- the
    //    trip engine works that out and saves it as "from bills" adjustments; its answer is the cards to place on
    const wantTrips = (view.sections?.trips || []).map((t) => ({ from: t.from, to: t.to, nights: t.nights || [] }));
    const state = await erp(origin, auth, "field_trip_engine", { action: "bill_controls", month, trips: JSON.stringify(wantTrips) }, true);
    const cards = (state.cards || []).map((c) => ({ ...c, start: c.eve && c.eve < c.from ? c.eve : c.from }));
    const cardOn = (date) => (date ? cards.find((c) => date >= c.start && date <= c.to) || null : null);
    const byName = Object.fromEntries((view.checked || []).map((c) => [c.name, c]));
    const sec = view.sections || {};
    const paid = [...(sec.car?.bills || []), ...(sec.trips || []).flatMap((t) => (t.days || []).flatMap((d) => d.bills || []))];
    const items = [];
    const skipped = [];
    const at = new Date().toISOString();
    for (const b of paid) {
      const c = byName[b.name];
      const slot = SLOT[b.kind];
      if (!c || !slot) continue;
      const v = c.values || {};
      const nights = b.kind === "hotel" ? b.nights || [] : [];
      const date = nights[0] || b.date;
      const card = cardOn(date);
      if (!card) {
        skipped.push({ name: b.name, why: `no trip card on ${date}` });
        continue;
      }
      const [kind, vk] = slot;
      const billed = Math.round(Number(v.total) || 0);
      const checkIn = vk === "Stay" ? v.check_in || nights[0] || null : null;
      const checkOut = vk === "Stay" ? v.check_out || null : null;
      const a = c.read || {};
      const read = {
        values: { total: typeof a.total === "number" ? a.total : null, date: a.journey_date || a.bill_date || a.check_in || null, check_in: a.check_in || null, check_out: a.check_out || null, vendor: a.vendor || null, bill_no: a.bill_no || null, gstin: null },
        title: TITLE[vk],
        titleConfidence: null,
        confidence: {},
        md: "",
        via: "upload-bills",
        at,
        trip: {
          slot: kind,
          trip: { id: card.id, from: card.start, to: card.to },
          verdict: { ok: true, kind: vk, date, billed, amount: billed, nights, checkIn, checkOut, manual: false },
          fingerprint: b.name,
          flag: null,
          file_url: c.file_url,
          hashes: {},
        },
      };
      items.push({
        fp: b.name,
        card: card.id,
        kind,
        bill: { manual: false, kind: vk, amount: billed, billed, date, nights, checkIn, checkOut, vendor: v.vendor || "", url: c.file_url, fileName: b.name, fp: b.name, flag: null, proof: null, proofName: null, cash: false, why: null, signed: { read, sig: signRead(read) } },
      });
    }
    // not paid by the bill engine: off any card
    for (const o of sec.other || []) if (byName[o.name]) items.push({ fp: o.name, card: "", kind: "", bill: null });
    const out = await erp(origin, auth, "field_trip_engine", { action: "place_bills", month, items: JSON.stringify(items) }, true);
    // RIDES (SM / ZSM): every checked cab / auto bill as a signed ride bill for the month's Cab claim (the app adds the
    // missing ones and takes off the removed ones -- cab-claims.js syncUploadCabs); others get none
    const fm = await erp(origin, auth, "field_expense_month", { month }).catch(() => null);
    const em = fm?.employee || {};
    const cabs = [];
    if (canClaimCabs(em.role, em.seat)) {
      const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
      const cabTrip = { id: `cab-${month}`, from: `${month}-01`, to: lastDay };
      for (const b of view.sections?.cab?.bills || []) {
        const c = byName[b.name];
        if (!c || !b.date) continue;
        const v = c.values || {};
        const a = c.read || {};
        const billed = Math.round(Number(v.total) || 0);
        const fileRow = await fetch(`${origin}/api/resource/File?${new URLSearchParams({ filters: JSON.stringify([["file_url", "=", c.file_url]]), fields: JSON.stringify(["name"]), limit_page_length: "1" })}`, { headers: { ...auth, Accept: "application/json" } })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        const read = {
          values: { total: typeof a.total === "number" ? a.total : null, date: a.journey_date || a.bill_date || null, check_in: null, check_out: null, vendor: a.vendor || null, bill_no: a.bill_no || null, gstin: null },
          title: "Cab bill", titleConfidence: null, confidence: {}, md: "", via: "upload-bills", at,
          trip: { slot: "cabs", trip: cabTrip, verdict: { ok: true, kind: "Cab", date: b.date, billed, amount: billed, nights: [], checkIn: null, checkOut: null, manual: false }, fingerprint: b.name, flag: null, file_url: c.file_url, hashes: {} },
        };
        cabs.push({ manual: false, kind: "Cab", amount: billed, billed, date: b.date, vendor: v.vendor || "Cab", url: c.file_url, fileName: fileRow?.data?.[0]?.name || null, fp: b.name, flag: null, signed: { read, sig: signRead(read) } });
      }
    }
    return res.status(200).json({
      placed: out.placed,
      skipped,
      cabs,
      cabGone: view.removed || [],
      cards: (out.cards || []).map((c) => ({ id: c.id, from: c.from, to: c.to, eve: c.eve || null, name: c.name, total: c.total })),
    });
  } catch (e) {
    console.error("place-bills:", e.message);
    return res.status(e.status || 502).json({ error: e.message });
  }
}
