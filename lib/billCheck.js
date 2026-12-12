/**
 * Bill Check (27 Nov 2026) -- the new duplicate-bill check, server only.
 * The user's flowchart "DA bills: classification and duplicate check":
 *
 *   same file (SHA-256)                      -> rejected (ERP script)
 *   read the bill, then the FIRST category that fits, with THAT category's key only:
 *     A  GST e-invoice QR                    key IRN
 *     B  valid GSTIN + printed invoice no    key GSTIN | inv no | date
 *     C  printed bill no, no valid GSTIN     key phone | bill no | date
 *     D  pre-printed bill book               key vendor | serial
 *     E  handwritten                         key UTR, if paid by UPI
 *   the date is the bill's exact day (the flowchart's "FY" means this -- the
 *   user, 27 Nov 2026): the QR's, else a clearly printed date
 *   keys only from fields that are PRINTED and read clearly, + the altered
 *   marker; altered / low confidence go to the ERP as soft signals.
 *   Nothing here or in the ERP script that the flowchart does not say (the
 *   user, 27 Nov 2026: "not our own rules").
 *
 * This file sorts the bill and builds its keys; the ERP's "Bill Check API"
 * (share/src/app/field-expense/server/bill_check_api.py) matches them and
 * decides: Rejected (exact / solid key), Flagged (soft signal -> a Task for
 * the reporting officer), Clean.
 *
 * Switched on per ERP host: shared/calendar/lib/field-expenses/bill-register.js.
 */
import crypto from "crypto";

/* below this a value read by the fallback reader (Clairic) is not trusted */
const MIN_CONF = 0.9;

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const up = (s) => String(s || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
const digits = (s) => String(s || "").replace(/\D/g, "");
// letters and digits in ANY script (27 Nov 2026 real bills: a Tamil shop name
// "அன்பு மெஸ்" came out empty when only a-z were kept)
const vendorKey = (s) => String(s || "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/* A GSTIN with the right shape AND the right check character (the 15th): the
   official mod-36 checksum over the first 14. */
export function gstinValid(g) {
  const s = up(g);
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = GSTIN_CHARS.indexOf(s[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] === s[14];
}

const isoDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : "");

/* The bill's DATE for its keys (the user, 27 Nov 2026: the flowchart's "FY"
   means the bill's actual date, not the financial year). From the most
   trusted place that has it:
     1. the e-invoice QR's DocDt -- signed by the government portal
     2. the printed bill date
     3. a hotel bill's printed check-out date, then check-in
   2 and 3 only when printed and read clearly (`sure`). The QR's date and a
   printed date that disagree -> `clash` (the printed one may be changed).
   -> { date, from, clash } ("" when no date can be trusted) */
export function billDate({ values = {}, qr = null, sure = () => true }) {
  const printed = isoDay(values.date);
  const q = isoDay(qr?.docDate);
  if (q) return { date: q, from: "qr", clash: !!printed && sure("date") && printed !== q };
  if (!sure("date")) return { date: "", from: "", clash: false };
  if (printed) return { date: printed, from: "bill", clash: false };
  const co = isoDay(values.check_out);
  if (co) return { date: co, from: "check-out", clash: false };
  const ci = isoDay(values.check_in);
  return ci ? { date: ci, from: "check-in", clash: false } : { date: "", from: "", clash: false };
}

/* "2026-11-27" -> "2026-27"; "2027-03-31" -> "2026-27" (April to March) */
export function fyOf(d) {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(d || ""));
  if (!m) return "";
  const y = Number(m[1]);
  const start = Number(m[2]) >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/* the first Indian phone number in the text, as its 10 digits ("+91 98765
   43210", "0422-2345678" -> "4222345678"); "" when none */
export function phoneOf(s) {
  for (const m of String(s || "").match(/\+?\d[\d\s-]{8,}\d/g) || []) {
    let d = digits(m);
    if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length === 10) return d;
  }
  return "";
}

/* a UPI reference (UTR / RRN): exactly 12 digits */
export const utrOf = (s) => {
  const d = digits(s);
  return d.length === 12 ? d : "";
};

/* A bill number for a KEY: billKey's reading (the letters in front dropped, O
   read as 0, I / l as 1, then the digits) but any length -- billKey wants 4+
   digits because it matches on the number alone; a key always pairs it with
   the GSTIN or phone and the year, and a small shop's bill no 87 is still its
   bill no 87. "" when there are no digits. */
export function billNoKey(s) {
  const t = String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^[a-z]+/, "");
  return t.replace(/o/g, "0").replace(/[il]/g, "1").replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
}

const irnOf = (s) => (/^[0-9a-f]{64}$/i.test(String(s || "").trim()) ? String(s).trim().toLowerCase() : "");

/* "27/11/2026" (the e-invoice's DocDt) -> "2026-11-27" */
const dmy = (s) => {
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(String(s || "").trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
};

/* The IRPs' signing certificates (27 Nov 2026). An e-invoice QR is a JWT the
   IRP signs RS256; its header names the certificate (kid = SHA-1 thumbprint in
   hex, x5t = the same in base64url -- a real Jio e-invoice: iss "NIC", kid
   4DE1544A…). NIC gives the certificate to e-invoice API users only (no public
   download) and each IRP has its own, so they come from the env:
   EINVOICE_IRP_KEYS = one or more PEM blocks (CERTIFICATE or PUBLIC KEY;
   "\n" may be written as \n). -> [{ key, kid?, x5t? }] */
let irpCache = null;
function irpKeys() {
  const src = String(process.env.EINVOICE_IRP_KEYS || "").replace(/\\n/g, "\n");
  if (irpCache?.src === src) return irpCache.keys;
  const keys = [];
  for (const pem of src.match(/-----BEGIN [A-Z ]+-----[\s\S]+?-----END [A-Z ]+-----/g) || []) {
    try {
      if (/BEGIN CERTIFICATE/.test(pem)) {
        const cert = new crypto.X509Certificate(pem);
        const sha1 = crypto.createHash("sha1").update(cert.raw).digest();
        keys.push({ key: cert.publicKey, kid: sha1.toString("hex").toUpperCase(), x5t: sha1.toString("base64url") });
      } else {
        keys.push({ key: crypto.createPublicKey(pem) });
      }
    } catch (e) {
      console.warn("EINVOICE_IRP_KEYS: a key could not be read:", e.message);
    }
  }
  irpCache = { src, keys };
  return keys;
}

/* The QR's signature against the IRP keys we hold:
     "valid"    signed by that IRP
     "invalid"  the QR names a key we hold (or we hold plain keys) and the
                signature does not match it -- changed or made up
     "unknown"  no key for it (another IRP, a new certificate): not judged */
export function verifyEInvoice(jwt) {
  const parts = String(jwt || "").trim().split(".");
  if (parts.length !== 3) return "unknown";
  // no IRP key held: nothing can be judged, whatever the QR looks like
  const keys = irpKeys();
  if (!keys.length) return "unknown";
  let header = {};
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return "invalid";
  }
  if (header.alg && header.alg !== "RS256") return "unknown";
  const kid = String(header.kid || "").toUpperCase();
  const named = keys.filter((k) => k.kid && (k.kid === kid || k.x5t === header.x5t));
  const tryKeys = named.length ? named : keys.filter((k) => !k.kid);
  if (!tryKeys.length) return "unknown";
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  const sig = Buffer.from(parts[2], "base64url");
  return tryKeys.some((k) => {
    try {
      return crypto.verify("RSA-SHA256", signed, k.key, sig);
    } catch {
      return false;
    }
  })
    ? "valid"
    : "invalid";
}

/* A GST e-invoice QR: a JWT signed by the IRP whose payload's "data" holds
   Irn, SellerGstin, DocNo, DocDt, TotInvVal. -> { irn, sellerGstin, docNo,
   docDate, total, sig } | null (any other QR -- a UPI QR, a URL -- is not
   one). sig: verifyEInvoice's answer. */
export function parseEInvoice(text) {
  const parts = String(text || "").trim().split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const data = typeof payload.data === "string" ? JSON.parse(payload.data) : payload.data || payload;
    const irn = irnOf(data?.Irn);
    if (!irn) return null;
    return {
      irn,
      sellerGstin: up(data.SellerGstin),
      docNo: String(data.DocNo || ""),
      docDate: dmy(data.DocDt),
      total: Number(data.TotInvVal) || null,
      sig: verifyEInvoice(text),
    };
  } catch {
    return null;
  }
}

/* The QR on the bill's pictures (a photo, or a scanned PDF's pages), read
   with jsQR at two sizes and in halves (a bill often has a UPI QR too, and
   jsQR finds one code a picture). -> parseEInvoice(...) | null.
   Runs beside the AI read, so it adds no wait. */
export async function readEInvoiceQr(images) {
  if (!images?.length) return null;
  const sharp = (await import("sharp")).default;
  const jsQR = (await import("jsqr")).default;
  for (const buf of images) {
    let meta;
    try {
      meta = await sharp(buf).rotate().metadata();
    } catch {
      continue;
    }
    const w = meta.autoOrient?.width || meta.width || 0;
    const h = meta.autoOrient?.height || meta.height || 0;
    if (!w || !h) continue;
    const views = [
      null,
      { left: 0, top: 0, width: w, height: Math.ceil(h / 2) },
      { left: 0, top: Math.floor(h / 2), width: w, height: h - Math.floor(h / 2) },
      { left: 0, top: 0, width: Math.ceil(w / 2), height: h },
      { left: Math.floor(w / 2), top: 0, width: w - Math.floor(w / 2), height: h },
    ];
    // an e-invoice QR is dense (~860 characters): the largest size first
    for (const size of [2600, 1600, 1000]) {
      for (const crop of views) {
        try {
          let img = sharp(buf).rotate();
          if (crop) img = img.extract(crop);
          const { data, info } = await img
            .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          const code = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height, { inversionAttempts: "attemptBoth" });
          const e = code?.data ? parseEInvoice(code.data) : null;
          if (e) return e;
        } catch {
          /* the next view */
        }
      }
    }
  }
  return null;
}

/* The upload's pictures for the QR read, and a text PDF's own text (where an
   IRN is printed as text). Multipart as /api/claims/read-bill gets it. */
export async function qrFromUpload(body, contentType) {
  try {
    const form = await new Request("http://local/", { method: "POST", headers: { "content-type": contentType }, body }).formData();
    const isPic = (f) => f && typeof f.arrayBuffer === "function" && /^image\//.test(f.type || "");
    // the photo, a scanned PDF's pages, and a text PDF's first page sent for its QR ("qr")
    const pics = [form.get("files"), ...form.getAll("qr"), ...form.getAll("page")].filter(isPic).slice(0, 6);
    const qr = await readEInvoiceQr(await Promise.all(pics.map(async (f) => Buffer.from(await f.arrayBuffer()))));
    if (qr) return qr;
    const text = typeof form.get("text") === "string" ? form.get("text") : "";
    // "IRN: …", "IRN No. …", and "Invoice Reference Number : …" (an Airtel
    // e-invoice PDF, 27 Nov 2026 real-bill test)
    const m = /(?:\bIRN|Invoice\s+Reference\s+Number)\s*(?:No\.?|Number)?\s*[:\-]?\s*([0-9a-f]{64})\b/i.exec(text);
    // printed as text: no QR, so no signature to check
    return m ? { irn: m[1].toLowerCase(), sellerGstin: "", docNo: "", docDate: "", total: null, fromText: true, sig: "none" } : null;
  } catch {
    return null;
  }
}

const FIELDS = ["vendor", "gstin", "bill_no", "date", "total", "phone", "serial", "utr"];
const list = (a) => (Array.isArray(a) ? a.map((x) => String(x).toLowerCase()).filter((x) => FIELDS.includes(x)) : []);

/* What the new read adds (lib/billReader.js, the Bill Check prompt), from
   Gemma's own JSON. -> { phone, serial, paid_by, utr, altered, written, unclear } */
export function extrasOf(g) {
  const o = g && typeof g === "object" ? g : {};
  const paid = String(o.paid_by || "").toLowerCase();
  return {
    phone: o.phone ? String(o.phone).slice(0, 60) : null,
    serial: o.serial ? String(o.serial).slice(0, 40) : null,
    paid_by: ["upi", "card", "cash"].includes(paid) ? paid : "unknown",
    utr: o.utr ? String(o.utr).slice(0, 40) : null,
    altered: o.altered === true,
    written: list(o.written_fields),
    unclear: list(o.unclear_fields),
  };
}

/* The bill -> its category, keys and signals.
     read    the signed read (values, confidence, handwritten, extras)
     qr      readEInvoiceQr / qrFromUpload's answer
     manual  typed in by the rep (the reader could not read it): nothing on it
             was read from the bill, so it has no key of its own and counts as
             an unclear read
     typed   read = the AI's read of the PHOTO of a bill the rep then entered by
             hand (a handwritten bill, 27 Nov 2026 E2E): the keys still come
             from what is printed on the photo (a bill book's serial, a GST
             bill's GSTIN + no), and the bill is reviewed (unclear), since the
             amounts claimed were typed
   -> { category, why, fy, gstin, phone, serial, keys: { irn, gst_key,
        phone_key, book_key, utr }, handwritten, altered, unclear } */
export function classifyBill({ read, qr = null, manual = false, typed = false }) {
  const v = read?.values || {};
  const conf = read?.confidence || {};
  const x = read?.extras || extrasOf(null);
  const handwritten = !!read?.handwritten;
  const written = new Set(x.written);
  const unclearSet = new Set(x.unclear);
  // printed, read clearly, and (when the fallback reader gave it) sure enough
  const solid = (f) => !manual && !written.has(f) && !unclearSet.has(f) && (conf[f] == null || conf[f] >= MIN_CONF);

  // the key's date: the exact day, from the QR or a clearly printed date only
  const bd = billDate({ values: v, qr, sure: solid });
  const date = bd.date;
  // kept on the row for the record (the ERP no longer matches on it)
  const fy = fyOf(date || isoDay(v.date) || isoDay(v.check_out) || isoDay(v.check_in));
  const gstin = up(v.gstin);
  const gstOk = gstinValid(gstin) && solid("gstin");
  const no = billNoKey(v.bill_no);
  const noOk = !!no && solid("bill_no");
  const phone = phoneOf(x.phone);
  const phoneOk = !!phone && solid("phone");
  const vkey = vendorKey(v.vendor);
  const vendorOk = vkey.length >= 5 && solid("vendor");
  // "handwritten" in the flowchart's sense: a bill filled in by pen -- its DATE
  // is written by pen. A printed bill with a pen note on it is still a printed
  // bill (27 Nov 2026 real Goa POS bill with "+20" by pen).
  const penBill = handwritten && written.has("date");
  // D's pre-printed serial: the reader's own serial field, else the printed
  // number on a bill filled in by pen
  const serial = digits(x.serial) || (penBill && noOk ? no : "");
  const serialOk = serial.length >= 2 && !manual && !unclearSet.has("serial");

  // THE FLOWCHART, exactly: the FIRST category that fits, and that category's key only
  //   A e-invoice QR -> IRN . B GSTIN + inv no . C phone + bill no . D vendor + serial . E UTR if UPI
  // (with the bill's exact date in B and C -- the user, 27 Nov 2026)
  const keys = { irn: "", gst_key: "", phone_key: "", book_key: "", utr: "" };
  let category = "E";
  let why = "";
  // the QR is decoded from the photo itself, so it counts even on a bill typed in by hand
  if (qr?.irn) {
    category = "A";
    keys.irn = qr.irn;
    why = "GST e-invoice QR (IRN)";
  } else if (gstOk && noOk) {
    category = "B";
    if (date) keys.gst_key = `${gstin}|${no}|${date}`;
    why = date ? "valid GSTIN + printed invoice no + date" : "valid GSTIN + printed invoice no; date not printed clearly, so no key";
  } else if (noOk && !penBill && !digits(x.serial)) {
    category = "C";
    if (phoneOk && date) keys.phone_key = `${phone}|${no}|${date}`;
    why = keys.phone_key ? "printed bill no + phone + date, no valid GSTIN"
      : !phoneOk ? "printed bill no, no valid GSTIN; no phone printed, so no key"
      : "printed bill no + phone; date not printed clearly, so no key";
  } else if (serialOk) {
    category = "D";
    if (vendorOk) keys.book_key = `${vkey}|${serial.replace(/^0+/, "") || "0"}`;
    why = keys.book_key ? "bill book: printed serial + vendor" : "bill book: printed serial; vendor not printed clearly, so no key";
  } else {
    category = "E";
    // E: the UTR if paid by UPI -- only a UTR that is printed (a payment slip), never one written by pen
    keys.utr = solid("utr") ? utrOf(x.utr) : "";
    // E is also a printed receipt with no bill no, GSTIN or serial (27 Nov 2026 E2E: it said "handwritten")
    why = manual ? "entered by hand (not readable)" : handwritten ? "handwritten" : "no bill no, GSTIN or serial printed";
    if (keys.utr) why += " · UPI ref";
  }
  if (bd.clash) why += " · printed date differs from the QR";
  // the QR's signature is not the IRP's (a changed or made-up QR): the altered marker
  const qrForged = qr?.sig === "invalid";
  if (qrForged) why += " · QR signature is not the e-invoice portal's";
  if (typed) why += " · entered by hand";

  // LOW CONFIDENCE: any field the reader could not read clearly or was not sure of, or a bill typed in by hand
  const unclear = manual || typed || unclearSet.size > 0 || Object.values(conf).some((c) => typeof c === "number" && c < MIN_CONF);
  return {
    category,
    why: `${category}: ${why}`.slice(0, 140),
    fy,
    date,
    date_from: bd.from,
    gstin,
    phone,
    serial,
    keys,
    handwritten,
    // a printed date that disagrees with the QR, or a QR the portal did not sign, counts as altered
    altered: (!manual && !!x.altered) || bd.clash || qrForged,
    qr_sig: qr?.sig || "",
    unclear,
  };
}

/* classifyBill's answer -> the Bill Check API's form fields */
export function billCheckFields(c) {
  if (!c) return {};
  return {
    category: c.category,
    category_why: c.why,
    fy: c.fy,
    gstin: c.gstin,
    phone: c.phone,
    serial: c.serial,
    ...c.keys,
    handwritten: c.handwritten ? "1" : "0",
    altered: c.altered ? "1" : "0",
    unclear: c.unclear ? "1" : "0",
  };
}

/* The ERP's "Bill Check API" (bill_check), with the person's OWN token.
   -> the script's message, { error } with its own words, or null. */
export async function billCheckCall(origin, token, params) {
  const auth = /^(token|bearer)\s/i.test(token) ? token : `token ${token}`;
  return fetch(`${origin}/api/method/bill_check`, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v == null ? "" : String(v)]))),
    redirect: "manual",
  })
    .then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j.message || null;
      let msg = null;
      try {
        msg = JSON.parse(JSON.parse(j._server_messages)[0]).message;
      } catch {
        /* none */
      }
      return { error: msg ? String(msg).replace(/<[^>]*>/g, "") : null };
    })
    .catch(() => null);
}

/* The Bill Check answer in the shape the callers already handle (the Bill
   Fingerprint API's): { ok, name, flag, reason, matched, dup } -- so the
   planner and settlement screens work unchanged. A flagged bill's flag says
   it went to the reporting officer. */
export function asFingerprintAnswer(a) {
  if (!a || a.error !== undefined) return a;
  const m = a.matched || null;
  const dup = m
    ? { sure: a.outcome === "Rejected", mine: !!m.mine, employee_name: m.mine ? "you" : m.employee_name || "another employee", where: m.where || "",
        why: m.why || "", bill_date: m.bill_date || "", amount: m.amount || 0, vendor: m.vendor || "", claimed_on: m.claimed_on || "" }
    : null;
  if (a.outcome === "Rejected" || a.ok === 0) return { ok: 0, reason: a.reason || "This bill was already claimed.", matched: m?.name || null, dup };
  const flag = a.outcome === "Flagged"
    ? `${(a.reasons || []).join(" ")}${a.task?.officer ? ` Sent to ${a.task.officer} for review.` : " It goes to your reporting officer for review."}`.trim()
    : null;
  return { ok: 1, name: a.name || null, flag, dup: flag ? dup : null, outcome: a.outcome, task: a.task || null };
}
