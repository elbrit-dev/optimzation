// pages/api/meetings/summarize.js
//
// POST JSON { title, day, town, people: [names], notes: [{ time, kind, text }], dropped: [action texts] }
//      x-erp-endpoint / x-erp-token: as transcribe.js
// -> { summary, actions: [{ text, who, when }], points: [] }
//
// The meeting's AI summary (Planner step 10b), written again from every note
// each time one is added, so it always covers the whole day.

import { erpUserOf, meetingAiOn, summarize } from "../../../lib/meetingNotesAi";
import { limiter } from "../../../lib/limit";

export const config = { api: { bodyParser: { sizeLimit: "1mb" } } };

const aiSlot = limiter(Number(process.env.MEETING_AI_PARALLEL) || 4);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const notes = (Array.isArray(b.notes) ? b.notes : []).filter((n) => n && String(n.text || "").trim());
  try {
    await erpUserOf(req);
    if (!meetingAiOn()) return res.status(200).json({ skipped: true });
    if (!notes.length) return res.status(200).json({ summary: "", actions: [], points: [] });
    const out = await aiSlot(() =>
      summarize({
        title: b.title,
        day: b.day,
        town: b.town,
        people: Array.isArray(b.people) ? b.people.map(String) : [],
        notes: notes.map((n) => ({ time: String(n.time || ""), kind: n.kind === "session" ? "session" : "typed", text: String(n.text) })),
        dropped: Array.isArray(b.dropped) ? b.dropped.map(String) : [],
      })
    );
    return res.status(200).json(out);
  } catch (err) {
    const status = err.status || 502;
    if (status >= 500) console.error("[meetings/summarize]", err.message);
    return res.status(status).json({ error: status >= 500 ? "The AI summary could not be written. Your notes are saved; try again." : err.message });
  }
}
