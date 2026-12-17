// pages/api/meetings/transcribe.js
//
// POST <the recorded piece, raw audio body>
//      Content-Type:   audio/webm | audio/mp4 | ...
//      x-erp-endpoint: <the page's ERP GraphQL URL>
//      x-erp-token:    <the user's ERP token>
// -> { text }
//
// A piece of a meeting being recorded (Planner step 10b), or a spoken note.
// Whisper on Cloudflare writes it out; the audio itself is not kept anywhere.
// Not switched on (no Cloudflare token) -> { skipped: true }.

import { AUDIO_MAX, erpUserOf, meetingAiOn, transcribe } from "../../../lib/meetingNotesAi";
import { limiter } from "../../../lib/limit";

export const config = { api: { bodyParser: false } };

/* Many meetings can record at once; at most this many pieces are written out
   together on one server, the rest wait their turn. */
const aiSlot = limiter(Number(process.env.MEETING_AI_PARALLEL) || 4);

async function rawBody(req) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > AUDIO_MAX) throw Object.assign(new Error("That recording piece is too long."), { status: 413 });
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (!/^(audio|video)\//i.test(String(req.headers["content-type"] || ""))) {
    return res.status(400).json({ error: "Send the recording as audio." });
  }
  try {
    await erpUserOf(req);
    if (!meetingAiOn()) return res.status(200).json({ skipped: true, text: "" });
    const audio = await rawBody(req);
    if (audio.length < 1024) return res.status(200).json({ text: "" });
    const text = await aiSlot(() => transcribe(audio));
    return res.status(200).json({ text });
  } catch (err) {
    const status = err.status || 502;
    if (status >= 500) console.error("[meetings/transcribe]", err.message);
    return res.status(status).json({ error: status >= 500 ? "The recording could not be written out. It is kept on the phone; try again." : err.message });
  }
}
