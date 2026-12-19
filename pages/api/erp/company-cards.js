// pages/api/erp/company-cards.js
//
// GET ?endpoint=<ERP GraphQL URL>&month=YYYY-MM
//     header x-erp-token: the signed-in user's own ERP token
//
// GET ?endpoint=<ERP GraphQL URL>&bill=CCB-…
//     header x-erp-token: the signed-in user's own ERP token
//     The bill file of one card payment (View bill): its bytes, for a user of
//     that payment's card only. The file is private, and a rep cannot read
//     Company Card Bill, so it is fetched with the service credential.
//
// POST ?endpoint=<ERP GraphQL URL>   { bill: "CCB-…" | "new", file: { name, type, data(base64) },
//                                     card: "CPC-…", entry: { merchant, amount, date } (bill "new" only) }
//     header x-erp-token: the signed-in user's own ERP token
//     The bill for one card payment: the file is attached (private) to that
//     Company Card Bill as its Invoice File, and the bill is marked Received
//     today. Only by an active user of that payment's card, and only while
//     the bill is still Pending. bill "new": no payment matched the bill, so
//     a Company Card Bill is created for it on that card first (refused, with
//     the match, when a pending payment of that amount is within 7 days).
//
// The company cards this person may use, and those cards' payments in a month,
// for the Settlements page's card slides.
//
//   Company Cards        card name, holder, network, last 4, status, monthly
//                        limit. A card is returned only when the caller is an
//                        ACTIVE row in its Card Users table (Company Card User:
//                        matched on user = login, or employee = their Employee).
//                        Their row gives what the card is for and their own
//                        spend limit.
//   Company Card Bill    one row per payment (logged by Elbrit Vault): date,
//                        merchant, amount, who paid, Pending / Received bill.
//
// Only System Manager / Accounts Manager can read these doctypes, so, like
// my-employee.js, the token only proves WHO is asking
// (frappe.auth.get_logged_user) and the reads use the service credential for
// that same ERP. Nothing taken from the caller widens what they see: the cards
// are always the ones whose Card Users list their login. The vault fields
// (vault_data, vault ids, owners) are never read or returned.

import { allowedErpHosts, erpConfig, isSameOrigin } from "../../../lib/erpServer";

// a bill photo or PDF, as base64 in JSON
export const config = { api: { bodyParser: { sizeLimit: "12mb" } } };
const MAX_FILE = 8 * 1024 * 1024;
const FILE_TYPES = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/i;

const env = (name) => (process.env[name] || "").trim();
const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// uat.elbrit.org redirects to erp-uat.elbrit.org: the same ERP.
const sameErp = (host) => (host === "uat.elbrit.org" ? "erp-uat.elbrit.org" : host);

function defaultTarget() {
  return (env("NEXT_PUBLIC_GRAPHQL_DEFAULT_ENDPOINT") || env("ERP_TARGET") || "ERP").toUpperCase().replace(/[^A-Z0-9_]/g, "");
}

/* The service credential whose endpoint is the ERP the caller named. */
function serviceFor(host) {
  for (const target of [...new Set([defaultTarget(), "ERP", "UAT"])]) {
    try {
      const conf = erpConfig(target);
      if (sameErp(new URL(conf.endpointUrl).host.toLowerCase()) === sameErp(host)) return conf;
    } catch {
      /* not configured on this deployment */
    }
  }
  return null;
}

async function erpGet(origin, auth, path) {
  const res = await fetch(origin + path, { headers: { Accept: "application/json", Authorization: auth } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.exc_type) {
    const err = new Error(json?.exception || json?.exc_type || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const list = (origin, auth, doctype, { fields, filters, orFilters, orderBy, limit = 100 }) =>
  erpGet(
    origin,
    auth,
    `/api/resource/${encodeURIComponent(doctype)}?` +
      new URLSearchParams({
        fields: JSON.stringify(fields),
        filters: JSON.stringify(filters || []),
        ...(orFilters ? { or_filters: JSON.stringify(orFilters) } : {}),
        ...(orderBy ? { order_by: orderBy } : {}),
        limit_page_length: String(limit),
      }),
  ).then((j) => j.data || []);

const BILL_FIELDS = ["name", "company_card", "payment_date", "merchant", "amount", "bill_status", "purpose", "paid_by", "gst_bill", "bill_date", "reference", "bill_file"];

function monthBounds(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(text(month));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return [`${m[1]}-${m[2]}-01 00:00:00`, `${m[1]}-${m[2]}-${String(last).padStart(2, "0")} 23:59:59`];
}

/* The caller's active row in a card's Card Users, or null. */
const myRow = (doc, login, emp) => (doc.card_users || []).find((u) => num(u.active) && (text(u.user) === login || emp.includes(text(u.employee)))) || null;

/* A card payment's bill file, for a user of that card. */
async function sendBillFile(res, billId, { svc, auth, login, emp }) {
  try {
    const bill = (await erpGet(svc, auth, `/api/resource/Company%20Card%20Bill/${encodeURIComponent(billId)}`)).data || {};
    const card = (await erpGet(svc, auth, `/api/resource/Company%20Cards/${encodeURIComponent(text(bill.company_card))}`)).data || {};
    if (!myRow(card, login, emp)) return res.status(403).json({ error: "This card payment is not on one of your cards." });
    const path = text(bill.bill_file);
    if (!path) return res.status(404).json({ error: "This payment has no bill yet." });
    // only a Frappe file path on this ERP (never a URL elsewhere)
    if (!/^\/(private\/)?files\/[^?#]+$/.test(path) || path.includes("..")) return res.status(404).json({ error: "The bill file could not be found." });
    const up = await fetch(svc + path, { headers: { Authorization: auth }, redirect: "manual" });
    if (!up.ok) return res.status(up.status === 404 ? 404 : 502).json({ error: "The bill file could not be read from the ERP." });
    const bytes = Buffer.from(await up.arrayBuffer());
    res.setHeader("Content-Type", up.headers.get("content-type") || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${path.split("/").pop().replace(/"/g, "")}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(bytes);
  } catch (e) {
    console.warn("[company-cards] bill file:", e.message);
    return res.status(e.status === 404 ? 404 : 502).json({ error: e.status === 404 ? "That card payment was not found." : "The bill file could not be read from the ERP." });
  }
}

/* Attach the bill file to one Company Card Bill and mark it Received today. */
async function attachBill(svc, auth, billId, file, type, bytes) {
  const up = new FormData();
  const fname = (text(file.name) || "card-bill").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  up.append("file", new Blob([bytes], { type }), fname);
  up.append("is_private", "1");
  up.append("doctype", "Company Card Bill");
  up.append("docname", billId);
  up.append("fieldname", "bill_file");
  const r = await fetch(`${svc}/api/method/upload_file`, { method: "POST", headers: { Authorization: auth, Accept: "application/json" }, body: up, redirect: "manual" });
  const uj = await r.json().catch(() => ({}));
  const fileUrl = text(uj?.message?.file_url);
  if (!r.ok || !fileUrl) throw new Error(uj?.exc_type || `upload HTTP ${r.status}`);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const put = await fetch(`${svc}/api/resource/Company%20Card%20Bill/${encodeURIComponent(billId)}`, {
    method: "PUT",
    headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ bill_file: fileUrl, bill_status: "Received", bill_date: today }),
  });
  if (!put.ok) throw new Error(`save HTTP ${put.status}`);
  return today;
}

const isoDay = (d) => d.toISOString().slice(0, 10);
const shiftDay = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); };

/* bill "new": no payment on the card matches the bill, so a new Company Card
   Bill is created for it (card, payment date, merchant, amount, read off the
   bill and checked by the person) and the file attached. Refused when a
   payment still waiting for a bill on that card has the same amount (±₹1)
   within 7 days of that date -- that one is returned to attach to instead. */
async function newEntry(svc, auth, body, { login, emp }) {
  const cardId = text(body.card);
  if (!/^CPC-\d+$/.test(cardId)) return { status: 400, json: { error: "Pick the card." } };
  const e = body.entry || {};
  const merchant = text(e.merchant).replace(/\s+/g, " ").slice(0, 140);
  const amount = Math.round(num(e.amount) * 100) / 100;
  const date = text(e.date);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (!merchant) return { status: 400, json: { error: "Add the shop or site the bill is from." } };
  if (!(amount > 0) || amount > 10000000) return { status: 400, json: { error: "Add the bill amount." } };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < shiftDay(today, -366)) return { status: 400, json: { error: "Add the payment date (not in the future)." } };

  const card = (await erpGet(svc, auth, `/api/resource/Company%20Cards/${encodeURIComponent(cardId)}`)).data || {};
  if (text(card.status) !== "Active" || !myRow(card, login, emp)) return { status: 403, json: { error: "This is not one of your cards." } };

  const same = await list(svc, auth, "Company Card Bill", {
    fields: ["name", "payment_date", "merchant", "amount"],
    filters: [["company_card", "=", cardId], ["bill_status", "=", "Pending"], ["amount", ">=", amount - 1], ["amount", "<=", amount + 1],
      ["payment_date", ">=", `${shiftDay(date, -7)} 00:00:00`], ["payment_date", "<=", `${shiftDay(date, 7)} 23:59:59`]],
    orderBy: "payment_date desc", limit: 1,
  });
  if (same.length) {
    const m = same[0];
    return { status: 409, json: { error: "This card already has a payment for this amount waiting for its bill. Attach the bill to it instead.", match: { id: m.name, date: text(m.payment_date), merchant: text(m.merchant), amount: num(m.amount) } } };
  }

  const res = await fetch(`${svc}/api/resource/Company%20Card%20Bill`, {
    method: "POST",
    headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ company_card: cardId, payment_date: `${date} 12:00:00`, merchant, amount, bill_status: "Pending" }),
  });
  const j = await res.json().catch(() => ({}));
  const id = text(j?.data?.name);
  if (!res.ok || !id) throw new Error(j?.exc_type || `create HTTP ${res.status}`);
  return { id, created: true };
}

async function saveBill(req, res, { svc, auth, login, emp }) {
  const body = req.body || {};
  const isNew = text(body.bill) === "new";
  const billId = isNew ? "" : text(body.bill);
  if (!isNew && !/^CCB-\d+$/.test(billId)) return res.status(400).json({ error: "Pick the card payment this bill is for." });
  const file = body.file || {};
  const type = text(file.type);
  if (!FILE_TYPES.test(type)) return res.status(400).json({ error: "Upload a PDF or a photo of the bill." });
  const bytes = Buffer.from(text(file.data), "base64");
  if (!bytes.length) return res.status(400).json({ error: "The file is empty." });
  if (bytes.length > MAX_FILE) return res.status(413).json({ error: "The file is over 8 MB." });

  let made = "";
  try {
    let id = billId;
    if (isNew) {
      const r = await newEntry(svc, auth, body, { login, emp });
      if (!r.created) return res.status(r.status).json(r.json);
      id = made = r.id;
    } else {
      const bill = (await erpGet(svc, auth, `/api/resource/Company%20Card%20Bill/${encodeURIComponent(id)}`)).data || {};
      const card = (await erpGet(svc, auth, `/api/resource/Company%20Cards/${encodeURIComponent(text(bill.company_card))}`)).data || {};
      // only a user of that card, on an Active card
      if (text(card.status) !== "Active" || !myRow(card, login, emp)) return res.status(403).json({ error: "This card payment is not on one of your cards." });
      if (/^received$/i.test(text(bill.bill_status)) || text(bill.bill_file)) return res.status(409).json({ error: "This payment already has a bill." });
    }
    const today = await attachBill(svc, auth, id, file, type, bytes);
    return res.status(200).json({ ok: true, bill: id, created: isNew, billDate: today });
  } catch (e) {
    console.warn("[company-cards] bill upload:", e.message);
    // a new entry whose file did not attach is taken back out (never a half entry)
    if (made) await fetch(`${svc}/api/resource/Company%20Card%20Bill/${encodeURIComponent(made)}`, { method: "DELETE", headers: { Authorization: auth, Accept: "application/json" } }).catch(() => {});
    return res.status(e.status === 404 ? 404 : 502).json({ error: e.status === 404 ? "That card payment was not found." : "The bill could not be saved in the ERP. Try again." });
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "POST" && !isSameOrigin(req)) return res.status(403).json({ error: "Forbidden" });

  const fileOf = req.method === "GET" ? text(req.query.bill) : "";
  if (fileOf && !/^CCB-\d+$/.test(fileOf)) return res.status(400).json({ error: "That is not a card payment." });
  const bounds = req.method === "GET" && !fileOf ? monthBounds(req.query.month) : null;
  if (req.method === "GET" && !fileOf && !bounds) return res.status(400).json({ error: "Pass month as YYYY-MM." });

  let origin;
  let host;
  try {
    const url = new URL(text(req.query.endpoint));
    host = url.host.toLowerCase();
    if (!allowedErpHosts().has(host)) throw new Error("host");
    origin = url.origin;
  } catch {
    return res.status(400).json({ error: "That ERP is not one this app talks to." });
  }

  const raw = text(req.headers["x-erp-token"]);
  if (!raw) return res.status(401).json({ error: "Sign in again." });
  const userAuth = /^(token|bearer)\s/i.test(raw) ? raw : `token ${raw}`;

  // Who is asking -- proven by their own token on that same ERP.
  let login;
  try {
    login = text((await erpGet(origin, userAuth, "/api/method/frappe.auth.get_logged_user")).message);
  } catch {
    login = "";
  }
  if (!login || login === "Guest") return res.status(401).json({ error: "The ERP did not accept this sign-in." });

  const service = serviceFor(host);
  if (!service) return res.status(500).json({ error: "This deployment has no service access to that ERP." });
  const auth = service.authToken;
  const svc = new URL(service.endpointUrl).origin;

  // their Employee id, so a Card Users row filled by employee also counts
  let emp;
  try {
    emp = (await list(svc, auth, "Employee", { fields: ["name"], filters: [["user_id", "=", login]], limit: 5 })).map((e) => e.name);
  } catch (e) {
    console.warn("[company-cards]", e.message);
    return res.status(502).json({ error: "Couldn't read the company cards from the ERP." });
  }
  if (req.method === "POST") return saveBill(req, res, { svc, auth, login, emp });
  if (fileOf) return sendBillFile(res, fileOf, { svc, auth, login, emp });

  try {
    const or = [["Company Card User", "user", "=", login], ...emp.map((id) => ["Company Card User", "employee", "=", id])];
    const names = [...new Set((await list(svc, auth, "Company Cards", { fields: ["name"], filters: [["status", "=", "Active"]], orFilters: or, limit: 50 })).map((c) => c.name))];

    const cards = [];
    for (const name of names) {
      const doc = (await erpGet(svc, auth, `/api/resource/Company%20Cards/${encodeURIComponent(name)}`)).data || {};
      // the caller's own active row: what the card is for them, and their limit
      const mine = myRow(doc, login, emp);
      if (!mine || text(doc.status) !== "Active") continue;
      cards.push({
        id: doc.name,
        name: text(doc.card_name) || doc.name,
        holder: text(doc.card_holder),
        network: text(doc.network),
        type: text(doc.card_type),
        bank: text(doc.bank),
        last4: text(doc.last_4),
        monthlyLimit: num(doc.monthly_limit),
        myLimit: num(mine.spend_limit),
        purpose: text(mine.purpose),
      });
    }

    const bills = !cards.length ? [] : (await list(svc, auth, "Company Card Bill", {
      fields: BILL_FIELDS,
      filters: [["company_card", "in", cards.map((c) => c.id)], ["payment_date", "between", bounds]],
      orderBy: "payment_date desc",
      limit: 500,
    })).map((b) => ({
      id: b.name,
      card: text(b.company_card),
      date: text(b.payment_date),
      merchant: text(b.merchant),
      amount: num(b.amount),
      status: text(b.bill_status) || "Pending",
      purpose: text(b.purpose),
      paidBy: text(b.paid_by),
      gst: text(b.gst_bill),
      billDate: text(b.bill_date),
      reference: text(b.reference),
      hasFile: !!text(b.bill_file),
    }));

    return res.status(200).json({ cards, bills });
  } catch (e) {
    console.warn("[company-cards]", e.message);
    return res.status(502).json({ error: "Couldn't read the company cards from the ERP." });
  }
}
