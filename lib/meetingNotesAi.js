/**
 * Server-only AI for meeting notes (Planner step 10b, 16 Dec 2026):
 * Cloudflare Workers AI, the account the bill reader uses (lib/billReader.js).
 *
 *   Whisper large v3 turbo   a recorded piece of the meeting -> its text.
 *                            Tested on Chrome's webm/opus and iPhone's m4a.
 *                            The audio is never kept: only the text goes back.
 *   Gemma 4                  every note of the meeting so far -> the summary,
 *                            action items and important points, held to a
 *                            JSON schema, thinking off (as the bill reader).
 *
 * ⚠️ Never import from a component: it reads CLOUDFLARE_AI_TOKEN.
 */
import { allowedErpHosts } from "./erpServer";

const env = (name) => (process.env[name] || "").trim();
const ACCOUNT = () => env("CLOUDFLARE_ACCOUNT_ID") || "8f9bef7f528cdc6f7ddb49283821c82a";
const TOKEN = () => env("CLOUDFLARE_AI_TOKEN");

export const meetingAiOn = () => !!TOKEN();

const WHISPER = "@cf/openai/whisper-large-v3-turbo";
const GEMMA = "@cf/google/gemma-4-26b-a4b-it";
/* One recorded piece: the phone sends the meeting in pieces of a few minutes. */
export const AUDIO_MAX = 12 * 1024 * 1024;
/* What Gemma reads at most: a long day of meetings still fits. */
const NOTES_MAX = 60000;

const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);

async function cf(path, body, ms = 90000) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT()}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const msg = (json.errors || []).map((e) => e.message).join("; ") || `HTTP ${res.status}`;
    throw new Error(`Cloudflare ${path.split("/").pop()}: ${msg}`);
  }
  return json.result;
}

/**
 * The caller must be signed in to an ERP this app talks to (as the bill
 * reader checks). -> the ERP user, or throws with a status.
 */
export async function erpUserOf(req) {
  const token = String(req.headers["x-erp-token"] || "").trim();
  if (!token) throw Object.assign(new Error("Sign in again to use meeting notes."), { status: 401 });
  let origin;
  try {
    const url = new URL(String(req.headers["x-erp-endpoint"] || ""));
    if (!allowedErpHosts().has(url.host.toLowerCase())) throw new Error("host");
    origin = url.origin;
  } catch {
    throw Object.assign(new Error("That ERP is not one this app talks to."), { status: 400 });
  }
  const me = await fetch(`${origin}/api/method/frappe.auth.get_logged_user`, {
    headers: { Authorization: tokenHeader(token) },
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (!me?.message || me.message === "Guest") throw Object.assign(new Error("Sign in again to use meeting notes."), { status: 401 });
  return me.message;
}

/** A recorded piece (webm, m4a, mp4, ogg, wav) -> its text ("" when silent). */
export async function transcribe(buffer) {
  const out = await cf(`/ai/run/${WHISPER}`, { audio: Buffer.from(buffer).toString("base64") });
  return String(out?.text || "").replace(/\s+/g, " ").trim();
}

const SUMMARY_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "meeting_notes",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        summary: { type: "string" },
        actions: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { text: { type: "string" }, who: { type: "string" }, when: { type: "string" } },
            required: ["text", "who", "when"],
          },
        },
        points: { type: "array", items: { type: "string" } },
      },
      required: ["summary", "actions", "points"],
    },
  },
};

const clip = (s, n) => String(s || "").slice(0, n);

/**
 * Everything noted in the meeting so far -> { summary, actions, points }.
 * notes: [{ time, kind: "session" | "typed", text }]
 * dropped: action items the organiser said were wrong; never given back.
 */
export async function summarize({ title, day, town, people = [], notes = [], dropped = [] }) {
  let budget = NOTES_MAX;
  const body = [];
  for (const n of notes) {
    const line = `[${clip(n.time, 20)} · ${n.kind === "session" ? "recorded" : "typed note"}] ${clip(n.text, budget)}`;
    budget -= line.length;
    body.push(line);
    if (budget <= 0) break;
  }
  const prompt = [
    `These are the notes of a company meeting: "${clip(title, 120)}"${town ? ` in ${clip(town, 60)}` : ""}${day ? `, ${clip(day, 40)}` : ""}.`,
    "Recorded parts were transcribed by machine (Indian English, may mix Tamil or Hindi words) and can have mistakes in names.",
    people.length ? `The people in the meeting: ${people.slice(0, 80).map((p) => clip(p, 60)).join(", ")}. Use these spellings for names.` : "",
    "Answer in plain English with only this JSON:",
    '- "summary": 2 to 4 short sentences on what the meeting covered and decided.',
    '- "actions": each task someone has to do. "text" starts with a verb ("Send the doctor list"), "who" is the person or group ("Every BE", "Vinoth"; empty if not said), "when" is the deadline as said ("by Mon 21 Dec", "today"; empty if not said).',
    '- "points": the important facts, numbers and decisions worth remembering, one short sentence each, at most 8.',
    "Use only what is in the notes. Do not invent names, numbers or dates. Leave a list empty when there is nothing for it.",
    dropped.length ? `The organiser removed these as wrong; never list them again: ${dropped.slice(0, 40).map((d) => `"${clip(d, 160)}"`).join("; ")}.` : "",
    "",
    "--- the notes, oldest first ---",
    body.join("\n"),
  ]
    .filter((l) => l !== "")
    .join("\n");

  const out = await cf(`/ai/run/${GEMMA}`, {
    messages: [{ role: "user", content: prompt }],
    max_tokens: 1500,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
    response_format: SUMMARY_FORMAT,
  });
  const choice = out?.choices?.[0] || {};
  if (choice.message?.reasoning_content) throw new Error("the AI answered with thinking on");
  if (choice.finish_reason && choice.finish_reason !== "stop") throw new Error(`the AI's answer was cut short (${choice.finish_reason})`);
  let j = choice.message?.content ?? out?.response ?? "";
  if (typeof j === "string") {
    try {
      j = JSON.parse(j.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
    } catch {
      throw new Error("the AI's answer was not JSON");
    }
  }
  const gone = new Set(dropped.map((d) => String(d).trim().toLowerCase()));
  return {
    summary: clip(j?.summary, 1200).trim(),
    actions: (Array.isArray(j?.actions) ? j.actions : [])
      .map((a) => ({ text: clip(a?.text, 240).trim(), who: clip(a?.who, 80).trim(), when: clip(a?.when, 60).trim() }))
      .filter((a) => a.text && !gone.has(a.text.toLowerCase()))
      .slice(0, 20),
    points: (Array.isArray(j?.points) ? j.points : []).map((p) => clip(p, 300).trim()).filter(Boolean).slice(0, 8),
  };
}

/* ---------- venue ideas for Other work (17 Dec 2026, the user) ----------
   "AI suggestions" under a Conference's or Meeting's Exact location: Gemma
   names well-known halls in the town for that kind of event, and Photon
   (OpenStreetMap, the Doctor page's free search) puts each on the map. A
   venue Photon cannot find near the town keeps its card and gets no pin. */

const VENUE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "venues",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        places: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { name: { type: "string" }, area: { type: "string" }, why: { type: "string" } },
            required: ["name", "area", "why"],
          },
        },
      },
      required: ["places"],
    },
  },
};

const PHOTON = "https://photon.komoot.io/api/";
const INDIA_BOX = "68.1,6.5,97.5,35.7";

async function photon(q) {
  const url = `${PHOTON}?q=${encodeURIComponent(q)}&limit=1&lang=en&bbox=${INDIA_BOX}`;
  const j = await fetch(url, { signal: AbortSignal.timeout(7000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const c = j?.features?.[0]?.geometry?.coordinates;
  return Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) ? { lat: c[1], lng: c[0] } : null;
}

// km between two points, near enough for "is it in this town"
const km = (a, b) => {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};

/* What suits each kind of Other work: a sales team's meeting is not a
   doctors' conference (17 Dec 2026, the user: the three looked the same). */
const VENUE_KINDS = {
  Meeting: {
    who: "the company's own sales team (10 to 40 reps and managers)",
    places: "business hotels with meeting or board rooms, banquet halls of mid-range hotels, business centres. Not medical colleges, not convention centres",
    why: '"Meeting rooms for 30"',
  },
  Training: {
    who: "the company's own reps, for product or skills training, often a full day",
    places: "hotel conference rooms with a projector, training centres, business centres or co-working spaces with training rooms. Not medical colleges, not exhibition grounds",
    why: '"Training room with projector"',
  },
  Conference: {
    who: "doctors, for a CME or medical conference (100 or more doctors)",
    places: "medical college auditoriums, IMA halls, hospital auditoriums, convention centres, large hotel ballrooms",
    why: '"Often used for CMEs"',
  },
  Camp: {
    who: "the public, for a health or screening camp with a doctor",
    places: "community halls, marriage halls, school or college grounds, hospital outpatient blocks",
    why: '"Open hall for 50 or more"',
  },
};

/** { kind: "Conference" | "Meeting" | …, name, town } -> { center, places: [{ name, area, why, lat, lng }] } */
export async function suggestVenues({ kind, name, town }) {
  const fit = VENUE_KINDS[kind] ?? VENUE_KINDS.Meeting;
  const prompt = [
    `A pharmaceutical company in India is planning a ${clip(kind, 40).toLowerCase()}${name ? ` called "${clip(name, 120)}"` : ""} in ${clip(town, 60)}, for ${fit.who}.`,
    `Name 3 real, well-known venues in ${clip(town, 60)} that suit it: ${fit.places}.`,
    "Answer only with this JSON:",
    `- "places": 3 items, each { "name": the venue's usual name, "area": its locality and the town ("Anna Nagar, Chennai"), "why": 3 to 6 words on why it suits this ${clip(kind, 40).toLowerCase()} (${fit.why}) }.`,
    "Only venues that really exist in that town. No made-up names, no phone numbers, no addresses beyond the locality.",
  ].join("\n");

  const [out, center] = await Promise.all([
    cf(`/ai/run/${GEMMA}`, {
      messages: [{ role: "user", content: prompt }],
      max_tokens: 500,
      temperature: 0.2,
      chat_template_kwargs: { enable_thinking: false },
      response_format: VENUE_FORMAT,
    }, 25000), // the rep is waiting on the sheet: past this the block hides and they type the place
    photon(`${town}, India`),
  ]);
  let j = out?.choices?.[0]?.message?.content ?? out?.response ?? "";
  if (typeof j === "string") {
    try {
      j = JSON.parse(j.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
    } catch {
      throw new Error("the AI's answer was not JSON");
    }
  }
  const rows = (Array.isArray(j?.places) ? j.places : [])
    .map((p) => ({ name: clip(p?.name, 100).trim(), area: clip(p?.area, 100).trim(), why: clip(p?.why, 80).trim() }))
    .filter((p) => p.name)
    .slice(0, 3);
  const places = await Promise.all(
    rows.map(async (p) => {
      // the name as given, then the name alone in the town ("ITC Grand Chola Ballroom" -> "ITC Grand Chola")
      const plain = p.name.replace(/\b(ballroom|auditorium|banquet hall|hall \d+|conference hall|meeting room)s?\b/gi, "").trim();
      const at = (await photon(`${p.name}, ${p.area || town}`)) ?? (await photon(`${plain || p.name}, ${town}`));
      // a namesake in another town is no pin at all
      return at && (!center || km(center, at) < 40) ? { ...p, ...at } : { ...p, lat: null, lng: null };
    })
  );
  return { center, places };
}
