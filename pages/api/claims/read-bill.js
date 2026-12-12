// pages/api/claims/read-bill.js
//
// POST multipart { files: <the bill photo or PDF> }
//      x-erp-endpoint: <the page's ERP GraphQL URL>
//      x-erp-token:    <the user's ERP token>
//
// Reads a bill the moment it is attached -- the only time any AI runs on it
// (lib/billReader.js): Gemma 4 with thinking off (16 Nov 2026) reads a photo, a
// PDF's own text ("text", copied out in the browser) or a scanned PDF's page
// pictures ("page" parts, made in the browser); then Clairic (values) and Clef
// Flash (title).
// -> { read: { values, confidence, title, titleConfidence, md }, sig, ms }
//    sig: the server's signature over `read`; the bill carries both to
//    /api/claims/check, which compares them with what was submitted.
// Not switched on (no Cloudflare token yet) -> { skipped }: the person types
// the bill in and it goes to Accounts.

import { allowedErpHosts } from "../../../lib/erpServer";
import { billReaderOn, billText, gemmaJson, readMarkdown, signRead } from "../../../lib/billReader";
import { contentHash, fileHash, fingerprintCall, fingerprintFields, imageHash } from "../../../lib/billFingerprint";
import { asFingerprintAnswer, billCheckCall, billCheckFields, classifyBill, extrasOf, qrFromUpload } from "../../../lib/billCheck";
import { billCheckOn } from "../../../shared/calendar/lib/field-expenses/bill-register";
import { SLOTS, manualBillVerdict, tripBillVerdict } from "../../../shared/calendar/lib/field-expenses/bill-rules";
import { limiter } from "../../../lib/limit";

/* 17 Nov 2026: many reps' bills are read side by side, but at most
   BILL_READ_PARALLEL (default 6) AI reads at once on one server -- the rest
   wait their turn for a moment instead of all hitting the AI together (and
   its rate limit). Storing and hashing a bill are not held back. */
const aiSlot = limiter(Number(process.env.BILL_READ_PARALLEL) || 6);

/* Bill Check: the AI's read of the photo of a bill the rep is entering by hand
   (27 Nov 2026 E2E: a handwritten bill went to hand entry and lost the keys
   printed on it -- a bill book's serial, a GST bill's GSTIN + no). Only the
   keys come from it; the amounts claimed stay the typed ones. null if unread. */
async function photoRead(body, type) {
  try {
    const { md } = await aiSlot(() => billText(body, type, { check: true }));
    if (!md) return null;
    const read = await aiSlot(() => readMarkdown(md));
    return { ...read, extras: extrasOf(gemmaJson(md)) };
  } catch {
    return null;
  }
}

export const config = { api: { bodyParser: false } };

// the form's 10 MB, plus a scanned PDF's page pictures (up to 5, ~0.3-1 MB each; 16 Nov 2026) and the multipart wrapping
const MAX = 15 * 1024 * 1024 + 64 * 1024;
const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);

async function rawBody(req) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX) throw Object.assign(new Error("The bill is over 10 MB."), { status: 413 });
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

/* A planner trip bill, after the read (12 Nov 2026). In order, and each step
   only when the one before passed:
     1. the trip checks on the read -- type, date (a hotel bill by its nights),
        60 % confidence (shared/calendar/lib/field-expenses/bill-rules.js);
     2. the bill is stored in the ERP as the rep (a private File);
     3. its fingerprint goes to the ERP's "Bill Fingerprint API", which refuses
        a bill already used (and records the attempt) or registers it.
   Refused at 3 -> the stored file is deleted again. Passed -> the read, with
   the verdict and the fingerprint inside it, signed: /api/claims/check later
   trusts that signature to score the claim row.
   -> { verdict, read?, sig?, file?: { name, url }, fingerprint?: { name, flag } } */
/* Store the bill in the ERP as the rep (private; attached to the month's
   claim later) and hash it. Started the moment the upload arrives, so it runs
   WHILE Gemma 4 reads the bill (13 Nov 2026) -- a refused bill's file is
   deleted again. -> { stored, file, image } | { error } */
async function storeBill({ origin, userErp, body, type }) {
  const auth = { Authorization: tokenHeader(userErp) };
  const form = await new Request("http://local/", { method: "POST", headers: { "content-type": type }, body }).formData();
  const file = form.get("files");
  if (!file || typeof file.arrayBuffer !== "function") return { error: "No bill file came with the request." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const up = new FormData();
  up.append("file", new Blob([bytes], { type: file.type || "application/octet-stream" }), file.name || "bill");
  up.append("is_private", "1");
  up.append("folder", "Home/Attachments");
  const [stored, image] = await Promise.all([
    fetch(`${origin}/api/method/upload_file`, { method: "POST", headers: auth, body: up, redirect: "manual" })
      .then(async (r) => (r.ok ? (await r.json()).message : null))
      .catch(() => null),
    imageHash(bytes, file.type).catch(() => null),
  ]);
  if (!stored?.file_url) return { error: "The bill could not be stored in the ERP — try again." };
  return { stored, file: fileHash(bytes), image };
}

/* A settlement bill's hashes (17 Nov 2026), worked out while it is read.
   -> { file, image } | null */
async function hashBill(body, type) {
  try {
    const form = await new Request("http://local/", { method: "POST", headers: { "content-type": type }, body }).formData();
    const f = form.get("files");
    if (!f || typeof f.arrayBuffer !== "function") return null;
    const bytes = Buffer.from(await f.arrayBuffer());
    return { file: fileHash(bytes), image: await imageHash(bytes, f.type).catch(() => null) };
  } catch {
    return null;
  }
}

/* BILL CHECK (27 Nov 2026): on an ERP switched to the new register
   (bill-register.js -- the UAT ERP only), step 3 asks "Bill Check API"
   instead: the bill sorted A-E with its keys (lib/billCheck.js); rejected only
   on the same file or a solid key, a flagged bill becomes a Task for the
   reporting officer. Its answer comes back in the fingerprint's shape, so the
   rest is unchanged. check: on; qr: the e-invoice QR read (a promise). */
async function tripBillStep({ origin, userErp, body, type, read, tripBill, given = null, storing = null, check = false, qr = null, photo = null }) {
  const auth = { Authorization: tokenHeader(userErp) };
  const drop = (name) => fetch(`${origin}/api/resource/File/${encodeURIComponent(name)}`, { method: "DELETE", headers: auth, redirect: "manual" }).catch(() => {});
  // given: a hand-entered bill's verdict (manualBillVerdict), else the read's
  const verdict = given || tripBillVerdict(read, tripBill.slot, tripBill.trip);
  if (!verdict.ok) {
    // stored while it was being read, but refused: take the file away again
    if (storing) storing.then((s) => s?.stored && drop(s.stored.name));
    return { verdict };
  }

  // 2. the bill stored (already under way when `storing` is given) and hashed
  const s = await (storing || storeBill({ origin, userErp, body, type }));
  if (s.error) return { verdict: { ok: false, reason: s.error } };
  const stored = s.stored;
  const content = contentHash(read.values);
  const prints = { file: s.file, image: s.image, content: content?.hash || null, strong: !!content?.strong };
  const dropFile = () => drop(stored.name);

  // 3. the fingerprint check (or, on Bill Check, the new register)
  const v = read.values || {};
  const kind = verdict.kind === "Cab" || verdict.kind === "Travel" ? "Bill" : verdict.kind;
  let sorted = null;
  const checkClaim = async () => {
    const q = (await qr) || null;
    // a bill entered by hand: keyed by what the AI read on its photo (photo), else no key
    const pr = photo ? await photo : null;
    sorted = pr ? classifyBill({ read: pr, qr: q, typed: true }) : classifyBill({ read, qr: q, manual: !!read.manual });
    return asFingerprintAnswer(await billCheckCall(origin, userErp, {
      action: "claim", source: "Planner", ref: tripBill.trip.id, kind,
      bill_date: verdict.kind === "Stay" ? verdict.checkIn : verdict.date,
      amount: String(verdict.billed),
      vendor: String(v.vendor || "").slice(0, 140),
      bill_no: String(v.bill_no || "").slice(0, 140),
      file_url: stored.file_url, file_hash: prints.file, image_hash: prints.image || "",
      ...billCheckFields(sorted),
      read_json: JSON.stringify({ values: v, title: read.title, extras: read.extras || null, qr: q, manual: !!read.manual, ...(pr ? { photo: { values: pr.values, title: pr.title, extras: pr.extras } } : {}), category: sorted }).slice(0, 20000),
    }));
  };
  const fp = check ? await checkClaim() : await fetch(`${origin}/api/method/bill_fingerprint`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      action: "claim",
      // a cab bill (the managers' cab card) and a trip's travel bill (23 Nov 2026)
      // are registered as a general "Bill" -- the register knows Stay / Food /
      // Fuel / Toll / Bill (20 Nov 2026); so one ticket is never claimed twice
      kind,
      trip: tripBill.trip.id,
      bill_date: verdict.kind === "Stay" ? verdict.checkIn : verdict.date,
      amount: String(verdict.billed),
      vendor: String(v.vendor || "").slice(0, 140),
      bill_no: String(v.bill_no || "").slice(0, 140),
      file_url: stored.file_url,
      file_hash: prints.file,
      image_hash: prints.image || "",
      content_hash: prints.content || "",
      strong: prints.strong ? "1" : "0",
    }),
    redirect: "manual",
  })
    .then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j.message || null;
      // the script's own words (frappe.throw), else nothing
      let msg = null;
      try {
        msg = JSON.parse(JSON.parse(j._server_messages)[0]).message;
      } catch {
        /* none */
      }
      return { error: msg ? String(msg).replace(/<[^>]*>/g, "") : null };
    })
    .catch(() => null);
  if (!fp || fp.error !== undefined) {
    await dropFile();
    return { verdict: { ok: false, reason: fp?.error || "The duplicate-bill check isn't available right now — try again in a moment." } };
  }
  if (!fp.ok) {
    await dropFile();
    // a cab bill is registered as a general "Bill" (20 Nov 2026), so the register words its own
    // earlier ones as "settlement bills" -- say what they are on the cab card
    const why = tripBill.slot === "cabs" || verdict.kind === "Travel" ? String(fp.reason || "").replace(/on your settlement bills/i, "as one of your cab, travel or settlement bills") : fp.reason;
    // a hotel bill already on one card is added to the other cards its nights fall in by itself (spreadStays)
    const spread = verdict.kind === "Stay" && /on your trip of/i.test(String(fp.reason || ""))
      ? " A hotel bill covering nights on several cards is added to each of them by itself — no need to upload it again."
      : "";
    return { verdict: { ok: false, reason: `${why}${spread} This attempt is recorded for your reporting officer.`, duplicate: true } };
  }

  const signedRead = {
    ...read,
    trip: { ...tripBill, verdict, fingerprint: fp.name, flag: fp.flag || null, file_url: stored.file_url, hashes: prints, ...(sorted ? { billCheck: { category: sorted.category, why: sorted.why, outcome: fp.outcome || null, task: fp.task?.name || null } } : {}) },
  };
  return {
    verdict,
    read: signedRead,
    sig: signRead(signedRead),
    file: { name: stored.name, url: stored.file_url },
    fingerprint: { name: fp.name, flag: fp.flag || null },
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const userErp = String(req.headers["x-erp-token"] || "").trim();
  const type = String(req.headers["content-type"] || "");
  if (!userErp) return res.status(401).json({ error: "Sign in again to read bills." });
  if (!/^multipart\/form-data/i.test(type)) return res.status(400).json({ error: "Send the bill as a file." });
  let origin;
  try {
    const url = new URL(String(req.headers["x-erp-endpoint"] || ""));
    if (!allowedErpHosts().has(url.host.toLowerCase())) throw new Error("host");
    origin = url.origin;
  } catch {
    return res.status(400).json({ error: "That ERP is not one this app talks to." });
  }
  // the new bill register (27 Nov 2026): the UAT ERP only, every other ERP as before
  const check = billCheckOn(origin);
  // A planner trip bill (12 Nov 2026): x-trip-bill = { slot, trip: { id, from, to } }
  let tripBill = null;
  if (req.headers["x-trip-bill"]) {
    try {
      const tb = JSON.parse(String(req.headers["x-trip-bill"]));
      const iso = /^\d{4}-\d{2}-\d{2}$/;
      if (!(SLOTS[tb.slot] || tb.slot === "da" || tb.slot === "dta" || tb.slot === "car" || tb.slot === "all") || !iso.test(tb.trip?.from) || !iso.test(tb.trip?.to)) throw new Error("bad");
      // eve: the trip's arrival night (23 Nov 2026) -- only ever the night before its first day
      const eve = iso.test(tb.trip?.eve) && new Date(`${tb.trip.from}T00:00:00Z`).getTime() - new Date(`${tb.trip.eve}T00:00:00Z`).getTime() === 864e5 ? tb.trip.eve : null;
      tripBill = { slot: tb.slot, trip: { id: String(tb.trip.id || tb.trip.from).slice(0, 40), from: tb.trip.from, to: tb.trip.to, ...(eve ? { eve } : {}) } };
    } catch {
      return res.status(400).json({ error: "Which trip is this bill for?" });
    }
  }
  /* A bill the rep entered BY HAND (12 Nov 2026): it could not be read, so no
     AI runs -- the typed values ("manual" form field) get the same trip
     checks (manualBillVerdict), the photo is stored and fingerprinted (its
     file and image hashes still catch the same photo coming back), and the
     line says "entered by hand" so a person compares it with the photo. */
  if (tripBill && req.headers["x-manual-bill"] === "1") {
    const me = await fetch(`${origin}/api/method/frappe.auth.get_logged_user`, { headers: { Authorization: tokenHeader(userErp) }, redirect: "manual" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!me?.message || me.message === "Guest") return res.status(401).json({ error: "Sign in again to add bills." });
    try {
      const body = await rawBody(req);
      const form = await new Request("http://local/", { method: "POST", headers: { "content-type": type }, body }).formData();
      let entry = {};
      try {
        entry = JSON.parse(String(form.get("manual") || "{}"));
      } catch {
        /* checked below */
      }
      // whether the reason may be empty: the ERP's Field Expense Settings, read as the rep (21 Nov 2026)
      const st = await fetch(`${origin}/api/method/field_expense_month?settings_only=1`, { headers: { Authorization: tokenHeader(userErp) }, redirect: "manual" })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const given = manualBillVerdict(entry, tripBill.slot, tripBill.trip, { whyOptional: st?.message?.hw_reason_optional !== 0 });
      if (!given.ok) return res.status(200).json({ verdict: given });
      // the payment proof (GPay / UPI / bank screenshot): asked for, optional
      // while testing (12 Nov 2026) -- stored as the rep, privately, for a
      // person to look at; no AI reads it
      const proof = form.get("proof");
      const hasProof = !!proof && typeof proof.arrayBuffer === "function" && proof.size > 0;
      // 13 Nov 2026: required -- unless the rep ticked "Paid in cash"
      if (!hasProof && !given.cash) return res.status(200).json({ verdict: { ok: false, reason: "Add the payment proof (GPay / UPI / bank screenshot) — or tick “Paid in cash” if it was paid in cash." } });
      if (hasProof && proof.size > 10 * 1024 * 1024) return res.status(200).json({ verdict: { ok: false, reason: "The payment proof is over 10 MB." } });
      let proofFile = null;
      if (hasProof) {
        const pup = new FormData();
        pup.append("file", new Blob([Buffer.from(await proof.arrayBuffer())], { type: proof.type || "application/octet-stream" }), proof.name || "payment-proof");
        pup.append("is_private", "1");
        pup.append("folder", "Home/Attachments");
        proofFile = await fetch(`${origin}/api/method/upload_file`, { method: "POST", headers: { Authorization: tokenHeader(userErp) }, body: pup, redirect: "manual" })
          .then(async (r) => (r.ok ? (await r.json()).message : null))
          .catch(() => null);
        if (!proofFile?.file_url) return res.status(200).json({ verdict: { ok: false, reason: "The payment proof could not be stored in the ERP — try again." } });
      }
      const TITLE = { Stay: "Hotel bill", Food: "Food bill", Fuel: "Fuel bill", Toll: "Toll", Cab: "Cab bill", Travel: "Travel bill" };
      const read = {
        manual: true,
        title: TITLE[given.kind],
        titleConfidence: null,
        values: { total: given.billed, date: given.kind === "Stay" ? given.checkOut : given.date, check_in: given.checkIn || null, check_out: given.checkOut || null, vendor: given.vendor, bill_no: given.billNo || null, gstin: null },
        confidence: {},
        md: "",
        at: new Date().toISOString(),
      };
      const out = await tripBillStep({ origin, userErp, body, type, read, tripBill, given, check, qr: check ? qrFromUpload(body, type) : null, photo: check && billReaderOn() ? photoRead(body, type) : null });
      if (!out.verdict?.ok) {
        // the bill was refused (e.g. a repeat): its proof goes too
        if (proofFile) await fetch(`${origin}/api/resource/File/${encodeURIComponent(proofFile.name)}`, { method: "DELETE", headers: { Authorization: tokenHeader(userErp) }, redirect: "manual" }).catch(() => {});
        return res.status(200).json(out);
      }
      return res.status(200).json({ ...out, proof: proofFile ? { name: proofFile.name, url: proofFile.file_url } : null });
    } catch (e) {
      console.error("read-bill (manual):", e.message);
      return res.status(e.status || 502).json({ error: e.status ? e.message : `The bill could not be added: ${e.message}` });
    }
  }
  if (!billReaderOn()) {
    // nothing can be read: the rep may still enter the bill by hand
    if (tripBill) return res.status(200).json({ verdict: tripBillVerdict(null, tripBill.slot, tripBill.trip) });
    return res.status(200).json({ skipped: true, reason: "The bill reader is not switched on yet." });
  }

  const t = Date.now();
  // Only a signed-in ERP user may spend the reader (asked while the upload is
  // still coming in).
  const [who, body] = await Promise.all([
    fetch(`${origin}/api/method/frappe.auth.get_logged_user`, { headers: { Authorization: tokenHeader(userErp) }, redirect: "manual" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null),
    rawBody(req),
  ]);
  if (!who?.message || who.message === "Guest") return res.status(401).json({ error: "Sign in again to read bills." });

  // a planner trip bill: stored in the ERP and hashed WHILE it is read
  const storing = tripBill ? storeBill({ origin, userErp, body, type }).catch((e) => ({ error: e.message })) : null;
  // a settlement bill: only hashed while it is read (stored when it is saved)
  const hashing = tripBill ? null : hashBill(body, type);
  const dropStored = () => storing && storing.then((s) => s?.stored && fetch(`${origin}/api/resource/File/${encodeURIComponent(s.stored.name)}`, { method: "DELETE", headers: { Authorization: tokenHeader(userErp) }, redirect: "manual" }).catch(() => {}));
  // Bill Check: the e-invoice QR, read WHILE the AI reads the bill
  const qrP = check ? qrFromUpload(body, type) : null;
  try {
    const queued = aiSlot.active() >= (Number(process.env.BILL_READ_PARALLEL) || 6);
    const { md, via, tq } = await aiSlot(async () => ({ tq: Date.now() - t, ...(await billText(body, type, { check })) }));
    if (queued) console.info("read-bill waited", tq, "ms for an AI slot");
    const tText = Date.now() - t;
    if (!md) {
      dropStored();
      if (tripBill) return res.status(200).json({ verdict: tripBillVerdict(null, tripBill.slot, tripBill.trip), ms: Date.now() - t });
      return res.status(200).json({ read: null, unreadable: true, ms: Date.now() - t });
    }
    const read = { ...(await aiSlot(() => readMarkdown(md))), md: md.slice(0, 6000), via, at: new Date().toISOString() };
    // Bill Check: what the new read adds (phone, serial, UTR, altered, written / unclear fields)
    if (check) read.extras = extrasOf(gemmaJson(md));
    const tRead = Date.now() - t;
    if (tripBill) {
      const out = await tripBillStep({ origin, userErp, body, type, read, tripBill, storing, check, qr: qrP });
      // where the time went (seconds matter to a rep waiting on a bill)
      const timing = { text: tText, read: tRead - tText, store: Date.now() - t - tRead, total: Date.now() - t, via };
      console.info("read-bill timing", JSON.stringify(timing));
      return res.status(200).json({ ...out, ms: timing.total, timing });
    }
    /* A settlement bill (17 Nov 2026): the same duplicate register as the
       planner's -- asked now (nothing written), registered when the bill is
       saved (/api/claims/check). The hashes ride inside the signed read. */
    const h = await hashing;
    const content = contentHash(read.values);
    const prints = h ? { file: h.file, image: h.image, content: content?.hash || null, strong: !!content?.strong } : null;
    let duplicate = null;
    // 26 Nov 2026 (the user): a repeat is no longer refused -- the rep is told
    // who claimed it and when, and may still send it (the approvers then see
    // both bills side by side). The earlier bill's photo is not sent to the rep.
    let dup = null;
    if (prints) {
      let fp;
      if (check) {
        // Bill Check: sorted now (signed with the read, used again when the bill is saved), asked, nothing written
        read.billCheck = classifyBill({ read, qr: (await qrP) || null });
        fp = asFingerprintAnswer(await billCheckCall(origin, userErp, {
          action: "check", source: "Settlement", ref: "", kind: "Bill", ...fingerprintFields(read.values),
          file_hash: prints.file, image_hash: prints.image || "", ...billCheckFields(read.billCheck),
        }));
      } else {
        fp = await fingerprintCall(origin, userErp, {
          action: "check", kind: "Bill", trip: "", ...fingerprintFields(read.values),
          file_hash: prints.file, image_hash: prints.image || "", content_hash: prints.content || "", strong: prints.strong ? "1" : "0",
        });
      }
      // an ERP script older than 26 Nov still refuses: kept as it was
      if (fp && fp.ok === 0) duplicate = fp.reason || "This bill was already claimed.";
      else if (fp?.flag) read.flag = fp.flag;
      if (fp?.dup) {
        const d = fp.dup;
        dup = { sure: !!d.sure, mine: !!d.mine, employee_name: d.mine ? "you" : d.employee_name || "another employee", where: d.where || "", why: d.why || "",
          bill_date: d.bill_date || "", amount: d.amount || 0, vendor: d.vendor || "", claimed_on: d.claimed_on || "", text: fp.flag || "" };
      }
    }
    const signedRead = { ...read, prints };
    return res.status(200).json({ read: signedRead, sig: signRead(signedRead), ...(duplicate ? { duplicate } : {}), ...(dup ? { dup } : {}), ms: Date.now() - t });
  } catch (e) {
    dropStored();
    console.error("read-bill:", e.message);
    return res.status(e.status || 502).json({ error: e.status ? e.message : `The bill could not be read: ${e.message}` });
  }
}
