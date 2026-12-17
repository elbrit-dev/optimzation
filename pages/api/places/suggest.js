// pages/api/places/suggest.js
//
// POST JSON { kind, name, town }
//      x-erp-endpoint / x-erp-token: as /api/meetings/summarize
// -> { center: { lat, lng } | null, places: [{ name, area, why, lat, lng }] }
//    or { skipped: true } when the AI is not set up here
//
// Other work's "AI suggestions" for an Exact location (17 Dec 2026).

import { erpUserOf, meetingAiOn, suggestVenues } from "../../../lib/meetingNotesAi";
import { limiter } from "../../../lib/limit";

const aiSlot = limiter(Number(process.env.MEETING_AI_PARALLEL) || 4);
const text = (v, n) => String(v ?? "").trim().slice(0, n);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const town = text(b.town, 60);
  const kind = text(b.kind, 40) || "Conference";
  try {
    await erpUserOf(req);
    if (!meetingAiOn()) return res.status(200).json({ skipped: true });
    if (!town) return res.status(400).json({ error: "Pick the town first." });
    const out = await aiSlot(() => suggestVenues({ kind, name: text(b.name, 120), town }));
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.status(200).json(out);
  } catch (err) {
    const status = err.status || 502;
    if (status >= 500) console.error("[places/suggest]", err.message);
    return res.status(status).json({ error: status >= 500 ? "No suggestions right now. Type the place instead." : err.message });
  }
}
