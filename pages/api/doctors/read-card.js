// pages/api/doctors/read-card.js
//
// POST { image: "data:image/...;base64,..." }
//      Authorization: the signed-in rep's own ERP token ("token key:secret")
// -> 200 { readable, reason, fields, printed, doctors } | 503 { off: true } (no AI set up here)
//
// The Add doctor wizard's "Take photo" / "Upload": the visiting card is read by
// Gemma 4 on Cloudflare (lib/cardReader.js) and the details come back to fill
// the form. Only a signed-in ERP user may ask; the photo is not stored.

import { erpMe } from "../../../lib/authServer";
import { callerIp, rateLimit } from "../../../lib/erpServer";
import { cardReaderOn, readVisitingCard } from "../../../lib/cardReader";

export const config = { api: { bodyParser: { sizeLimit: "12mb" } } };

const MAX_BYTES = 8 * 1024 * 1024;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!cardReaderOn()) return res.status(503).json({ off: true, error: "Reading photos isn't switched on here" });
  if (!rateLimit(`read-card:${callerIp(req)}`, { max: 20, windowMs: 60_000 }).allowed) {
    return res.status(429).json({ error: "Too many cards at once, try again in a minute" });
  }

  const me = await erpMe(String(req.headers.authorization || ""));
  if (!me) return res.status(401).json({ error: "Sign in again to read a card" });

  const m = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(req.body?.image || ""));
  if (!m) return res.status(400).json({ error: "Send the card as a photo" });
  const bytes = Buffer.from(m[1], "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) return res.status(413).json({ error: "The photo is too large" });

  try {
    const r = await readVisitingCard(bytes);
    return res.status(200).json({ readable: r.readable, reason: r.reason, fields: r.fields, printed: r.printed, doctors: r.doctors, kind: r.kind });
  } catch (e) {
    console.error("Visiting card read failed:", e?.message || e);
    return res.status(502).json({ error: "The card couldn't be read just now" });
  }
}
