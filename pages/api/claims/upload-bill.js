// pages/api/claims/upload-bill.js
//
// POST multipart { files: <bill photo or PDF>, text?: <a PDF's own text>, page*: <a scanned PDF's pages> }
//      x-erp-endpoint: <the page's ERP GraphQL URL>
//      x-erp-token:    <the user's ERP token>
//      x-month:        YYYY-MM (the month on screen: the reader is told the rep's towns and days)
//
// The Upload bills screen (9 Dec 2026): ONE upload path for every bill -- fuel,
// cab, ticket, hotel, food. In order:
//   1. the bill is stored in the ERP as the rep (private File) and hashed,
//      WHILE the rep's towns + day lines come from field_bill_trips (context);
//   2. Gemma 4 reads it in one call (lib/billReader.js readUploadBill);
//   3. a repeat is kept but marked DUPLICATE by the ERP (field_bill_trips add,
//      9 Dec 2026, the user): the rep cannot pass it as "Looks right" -- only
//      raise a ticket for that day -- and goes on checking the rest;
//   4. field_bill_trips (add) saves it as a Bill Fingerprint "To check".
// The rep then checks every field on the screen (action=check), and the ERP
// rebuilds the trips from the checked bills. No AI runs anywhere else.
// -> { name, file_url, read }

import { allowedErpHosts } from "../../../lib/erpServer";
import { billReaderOn, readUploadBill } from "../../../lib/billReader";
import { contentHash, fileHash, imageHash } from "../../../lib/billFingerprint";
import { limiter } from "../../../lib/limit";

// 9 Dec 2026: up to 10 Upload-bills reads at once per server (the phone sends 6 at a time);
// Cloudflare's own limit (~300 a minute per account) is far above that
const aiSlot = limiter(Number(process.env.UPLOAD_READ_PARALLEL) || 10);
// the rep's towns + days, fetched once per batch: kept 2 minutes per token + month
const ctxCache = new Map();
const CTX_TTL = 2 * 60 * 1000;
export const config = { api: { bodyParser: false } };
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

async function storeBill(origin, auth, body, type) {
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

async function erpMethod(origin, auth, params, post = false) {
  const qs = new URLSearchParams(params);
  const r = await fetch(post ? `${origin}/api/method/field_bill_trips` : `${origin}/api/method/field_bill_trips?${qs}`, {
    method: post ? "POST" : "GET",
    headers: { ...auth, Accept: "application/json", ...(post ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(post ? { body: qs } : {}),
    redirect: "manual",
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error("Sign in again to upload bills."), { status: 401 });
  if (!r.ok) {
    let msg = "";
    try {
      msg = JSON.parse(JSON.parse(j._server_messages)[0]).message;
    } catch {
      msg = String(j.exception || "").split(":").slice(1).join(":").trim();
    }
    throw Object.assign(new Error(msg || `The ERP did not answer (HTTP ${r.status}) — try again.`), { status: 400, plain: true });
  }
  return j.message;
}

async function cachedContext(origin, auth, token, month) {
  const key = `${origin}|${token}|${month}`;
  const hit = ctxCache.get(key);
  if (hit && Date.now() - hit.at < CTX_TTL) return hit.p;
  const p = erpMethod(origin, auth, { action: "context", month });
  ctxCache.set(key, { at: Date.now(), p });
  p.catch(() => ctxCache.delete(key));
  if (ctxCache.size > 500) for (const [k, v] of ctxCache) if (Date.now() - v.at >= CTX_TTL) ctxCache.delete(k);
  return p;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const userErp = String(req.headers["x-erp-token"] || "").trim();
  const type = String(req.headers["content-type"] || "");
  const month = String(req.headers["x-month"] || "");
  if (!userErp) return res.status(401).json({ error: "Sign in again to upload bills." });
  if (!/^multipart\/form-data/i.test(type)) return res.status(400).json({ error: "Send the bill as a file." });
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: "Which month is this bill for?" });
  let origin;
  try {
    const url = new URL(String(req.headers["x-erp-endpoint"] || ""));
    if (!allowedErpHosts().has(url.host.toLowerCase())) throw new Error("host");
    origin = url.origin;
  } catch {
    return res.status(400).json({ error: "That ERP is not one this app talks to." });
  }
  if (!billReaderOn()) return res.status(503).json({ error: "The bill reader is not switched on." });
  const auth = { Authorization: tokenHeader(userErp) };
  const t = Date.now();
  let stored = null;
  try {
    const body = await rawBody(req);
    // 1. stored + hashed, and the rep's context, side by side (the context call also proves the token)
    const [s, ctx] = await Promise.all([storeBill(origin, auth, body, type), cachedContext(origin, auth, userErp, month)]);
    if (s.error) return res.status(502).json({ error: s.error });
    stored = s.stored;
    // 2. the read
    const read = await aiSlot(() => readUploadBill(body, type, ctx || {}));
    // 3. duplicates: decided by the ERP when the bill is saved (field_bill_trips add, 9 Dec 2026 --
    //    the planner's register misread look-alike photos and return tickets as repeats)
    const content = contentHash({ total: read.total, date: read.journey_date || read.bill_date || read.check_in, vendor: read.vendor, bill_no: read.bill_no });
    // 4. saved "To check"
    const added = await erpMethod(origin, auth, {
      action: "add", month, file_url: stored.file_url, ai_read: JSON.stringify(read),
      file_hash: s.file, image_hash: s.image || "", content_hash: content?.hash || "", strong: content?.strong ? "1" : "0", bill_no: String(read.bill_no || "").slice(0, 140),
    }, true);
    console.info("upload-bill", JSON.stringify({ ms: Date.now() - t, kind: read.kind }));
    return res.status(200).json({ name: added.name, file_url: stored.file_url, read, dup: added.duplicate || null, ms: Date.now() - t });
  } catch (e) {
    if (stored) fetch(`${origin}/api/resource/File/${encodeURIComponent(stored.name)}`, { method: "DELETE", headers: auth, redirect: "manual" }).catch(() => {});
    console.error("upload-bill:", e.message);
    return res.status(e.status || 502).json({ error: e.status || e.plain ? e.message : `The bill could not be uploaded: ${e.message}` });
  }
}
