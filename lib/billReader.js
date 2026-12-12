/**
 * Server-only bill reader (5 Nov 2026): Cloudflare Workers AI, System One
 * models only -- no Docling, no Laya, no verify-doc.
 *
 *   Gemma 4      the bill -> its few fields as a small JSON, thinking always
 *                off (16 Nov 2026; was toMarkdown): a photo, a PDF's own text
 *                (copied out in the browser) or a scanned PDF's page pictures
 *   (code)       that answer -> typed values (20 Nov 2026: read in plain
 *                code, dates by lib/billDates.js -- see readMarkdown)
 *   Clairic      only for a value the code cannot place, at most 15 s
 *   Clef Flash   that answer -> the bill's title (one of TITLES)
 *
 * The models run ONCE, when the bill is attached (/api/claims/read-bill). The
 * read is signed here (HMAC) and travels with the bill; the check after the
 * bill is saved (/api/claims/check) is plain code -- compareBill -- on the
 * signed read against what the person submitted. No AI runs twice.
 *
 * ⚠️ Never import from a component: it reads CLOUDFLARE_AI_TOKEN.
 */
import crypto from "node:crypto";
import { billDate } from "./billDates";

const env = (name) => (process.env[name] || "").trim();
const ACCOUNT = () => env("CLOUDFLARE_ACCOUNT_ID") || "8f9bef7f528cdc6f7ddb49283821c82a";
const TOKEN = () => env("CLOUDFLARE_AI_TOKEN");
// The read's signature key: its own secret if set, else the Cloudflare token
// (server-only either way).
const SIGN_KEY = () => env("CLAIMS_READ_SECRET") || TOKEN();

export const billReaderOn = () => !!TOKEN();

/* A field is trusted only at or above this confidence (the user's rule). */
export const MIN_CONFIDENCE = 0.9;
/* Round-off on a bill (539.99 -> 540): the total may differ by this much. */
export const TOTAL_SLACK = 1;

/* Only what a bill is checked on (16 Nov 2026) -- the trip rules (type, date,
   a hotel's nights, total), the duplicate fingerprint (GSTIN or vendor, bill
   no, date, total) and the claim row. Item lines, tax and discount were read
   too and nothing used them; dropping them is what makes a read fast. Each
   kind of bill needs:
     hotel  vendor, bill_no, check_in, check_out, total (date = the bill date,
            else the check-out date)
     food   vendor, bill_no, date, total
     fuel   vendor (the pump), bill_no, date, total
     toll   vendor (the plaza), bill_no, date, total
   gstin wherever it is printed. */
const FIELDS = {
  vendor: { type: "text", instructions: "Name of the business that issued the bill (hotel, restaurant, fuel station, toll plaza, Ola, Uber, Rapido, airline). Null if not stated." },
  gstin: { type: "text", instructions: "Vendor GSTIN (15 characters). Null if not printed." },
  bill_no: { type: "text", instructions: "Bill, invoice, receipt, CRN or booking number, copied exactly including any prefix such as CRN or INV." },
  date: { type: "date", instructions: "Date of the bill or trip; for a hotel bill with no separate bill date, the check-out date. Indian format day/month/year. Keep the year exactly as printed." },
  // hotel bills (the planner's stay check, 12 Nov 2026): the nights it covers
  check_in: { type: "date", instructions: "Hotel or lodge check-in / arrival date, Indian format day/month/year. Null if this is not a room stay or no arrival date is printed." },
  check_out: { type: "date", instructions: "Hotel or lodge check-out / departure date, Indian format day/month/year. Null if this is not a room stay or no departure date is printed." },
  total: { type: "number", decimals: 2, unit: "INR", instructions: "Final amount paid -- the grand total, including any rounding, handling or delivery fee and any handwritten correction; not the cash received or the balance returned." },
};

/* the read's dates, placed in code from Gemma's copy (readMarkdown) */
const DATE_FIELDS = ["date", "check_in", "check_out"];

/* The bill's title on the claim; "Not a bill" refuses the photo. Every kind
   is a settlement bill. Under 20 options. Clef is asked to pick one, but
   since 16 Nov 2026 the TYPE is Gemma's (GEMMA_KIND, see readMarkdown). */
export const TITLES = {
  "Food bill": "restaurant, hotel food, meals, snacks, tea, canteen, food delivery",
  "Cab bill": "Ola, Uber, Rapido, taxi or cab ride",
  "Auto bill": "auto rickshaw ride",
  "Fuel bill": "petrol, diesel or CNG",
  "Hotel bill": "room stay or lodging",
  "Train ticket": "railway ticket",
  "Bus ticket": "bus ticket",
  "Flight ticket": "air ticket or boarding pass",
  "Toll": "highway toll or FASTag",
  "Parking": "parking fee",
  "Courier": "courier or postage",
  "Stationery": "stationery, printing or photocopy",
  "Medicine": "pharmacy or medicine",
  "Mobile recharge": "mobile or data recharge",
  "Other bill": "any other bill, receipt, ticket or invoice",
  "Not a bill": "not a bill or receipt: a selfie, a person, a product, a chat screenshot, a blank page",
};

/* the longest one Cloudflare AI call may take (27 Nov 2026: 60 s -> 30 s, the
   user's call; reads run 3.5-7 s, so a stuck read goes to hand entry sooner) */
const CF_WAIT = 30000;

async function cf(path, init) {
  const { signal, ...rest } = init;
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT()}${path}`, {
    ...rest,
    headers: { Authorization: `Bearer ${TOKEN()}`, ...(init.headers || {}) },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(CF_WAIT)]) : AbortSignal.timeout(CF_WAIT),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const msg = (json.errors || []).map((e) => e.message).join("; ") || `HTTP ${res.status}`;
    throw new Error(`Cloudflare ${path.split("/").pop()}: ${msg}`);
  }
  return json.result;
}

function run(model, input) {
  return cf(`/ai/run/@cf/cloudflare/${model}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
}

/* A photo read by Gemma 4 (16 Nov 2026): toMarkdown took 14-30 s a photo.
   Gemma 4 writes back only the bill's few fields as a small JSON -- the same
   structure for every bill, with what each kind needs (FIELDS) -- which
   Clairic and Clef then score. 2-4 s a bill (writing out every item line, as
   it did first, took 3-10 s); every total, date, hotel night and type right
   on the 38 planner test bills, the 7 hard bench bills (faint, blurry,
   handwritten, Tamil) and a real faded biryani receipt (grand total 2810,
   not the 2790 received).
   THINKING IS ALWAYS OFF (enable_thinking: false): with it on, Gemma spends
   its whole answer reasoning and hands back no text. Every answer is checked
   strictly -- any reasoning in it, an answer cut short, or no text at all is
   a failed read (the bill is refused, "try again"); there is no fallback. */
const GEMMA = "@cf/google/gemma-4-26b-a4b-it";
/* Gemma's answer is held to this JSON by Cloudflare (20 Nov 2026,
   response_format json_schema): every key, the right types, the kind one of
   the list -- tested: even told "describe this picture, do not use JSON" it
   answered in this shape. Before, the JSON came in a ```json fence and only
   the prompt asked for it. */
const GEMMA_TEXT = { type: ["string", "null"] };
const GEMMA_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "bill",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        kind: { type: "string", enum: ["hotel", "food", "fuel", "toll", "cab", "auto", "train", "bus", "flight", "other", "not a bill"] },
        vendor: GEMMA_TEXT, gstin: GEMMA_TEXT, bill_no: GEMMA_TEXT,
        date: GEMMA_TEXT, check_in: GEMMA_TEXT, check_out: GEMMA_TEXT,
        total: { type: ["number", "null"] },
        handwritten: { type: "boolean" },
      },
      required: ["kind", "vendor", "gstin", "bill_no", "date", "check_in", "check_out", "total", "handwritten"],
    },
  },
};
const GEMMA_PROMPT = [
  "Read this bill and answer with only this JSON, values copied exactly as printed (null when not printed):",
  '{"kind": "hotel | food | fuel | toll | cab | auto | train | bus | flight | other | not a bill",',
  ' "vendor": "who issued it", "gstin": "vendor GSTIN", "bill_no": "bill / invoice / receipt number",',
  ' "date": "bill date", "check_in": "hotel check-in date", "check_out": "hotel check-out date", "total": 0,',
  ' "handwritten": false}',
  "What each kind needs:",
  "- hotel: vendor, bill_no, check_in, check_out, total; date = the bill date, else the check-out date",
  "- food: vendor, bill_no, date, total",
  "- fuel: vendor (the fuel station), bill_no, date, total",
  "- toll: vendor (the toll plaza), bill_no, date, total",
  "- train, bus: vendor (railway / bus operator), bill_no (PNR or ticket number), date = the departure date of the journey (not the booking date), total",
  "- any other bill: vendor, bill_no, date, total",
  "total is the grand total paid: with any handling or delivery fee and any handwritten correction; never the sub-total, the cash received or the balance returned.",
  "handwritten is true when the bill's amounts or items are written by hand with a pen -- even on a printed bill book or letterhead; false for a machine-printed, thermal-printed or computer-made bill.",
  "Dates as printed (Indian day/month/year). Do not calculate or guess anything.",
].join("\n");
/* BILL CHECK (27 Nov 2026, the UAT ERP only -- lib/billCheck.js): the same
   read plus what the new duplicate check sorts a bill by. Used only when the
   ERP is on Bill Check (billText's `check` option), so the live read on prod
   is exactly as above. */
const CHECK_FIELDS = ["vendor", "gstin", "bill_no", "date", "total", "phone", "serial", "utr"];
const GEMMA_FORMAT_CHECK = {
  type: "json_schema",
  json_schema: {
    name: "bill",
    strict: true,
    schema: {
      ...GEMMA_FORMAT.json_schema.schema,
      properties: {
        ...GEMMA_FORMAT.json_schema.schema.properties,
        phone: GEMMA_TEXT, serial: GEMMA_TEXT, utr: GEMMA_TEXT,
        paid_by: { type: "string", enum: ["upi", "card", "cash", "unknown"] },
        altered: { type: "boolean" },
        written_fields: { type: "array", items: { type: "string", enum: CHECK_FIELDS } },
        unclear_fields: { type: "array", items: { type: "string", enum: CHECK_FIELDS } },
      },
      required: [...GEMMA_FORMAT.json_schema.schema.required, "phone", "serial", "utr", "paid_by", "altered", "written_fields", "unclear_fields"],
    },
  },
};
const GEMMA_PROMPT_CHECK = [
  GEMMA_PROMPT,
  "Also give, copied exactly (null when not printed):",
  '- "phone": the vendor\'s phone number printed on the bill',
  '- "serial": the pre-printed serial number of a bill book (printed in the book, often in red) -- not a number written by hand',
  '- "paid_by": upi, card, cash, or unknown when the bill does not say',
  '- "utr": the UPI reference / UTR / RRN number (12 digits) when the bill or its payment slip shows one',
  '- "altered": true when an amount, date or number is overwritten, struck through, corrected, or in a different ink from the rest',
  '- "written_fields": which of vendor, gstin, bill_no, date, total, phone, serial, utr are written by hand with a pen (not printed)',
  '- "unclear_fields": which of those you could not read clearly (faded, blurred, cut off, smudged, folded)',
].join("\n");

/* What Gemma is given -- one of:
     jpegs  one photo, or a scanned PDF's pages in order (all in one request)
     text   a PDF's own text, copied out in the browser (pdf.js) -- exact, so
            nothing is guessed from a picture (16 Nov 2026: 18/18 test reads
            right, 2-4 s; Gemma on a picture of a text PDF misread bill numbers)
   check: the Bill Check read (above) */
async function gemmaText({ jpegs = [], text = "", check = false }) {
  const prompt = check ? GEMMA_PROMPT_CHECK : GEMMA_PROMPT;
  const intro = text
    ? prompt.replace("Read this bill", "Read this bill (the text copied out of a PDF bill, below)") + `\n\n--- the bill's text ---\n${text}`
    : jpegs.length > 1 ? `${prompt}\nThe ${jpegs.length} pictures are the pages of one bill, in order.` : prompt;
  const out = await cf(`/ai/run/${GEMMA}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: [
        { type: "text", text: intro },
        ...jpegs.map((j) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${j.toString("base64")}` } })),
      ] }],
      max_tokens: check ? 650 : 400,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      response_format: check ? GEMMA_FORMAT_CHECK : GEMMA_FORMAT,
    }),
  });
  const choice = out?.choices?.[0] || {};
  const reasoning = choice.message?.reasoning_content;
  const raw = choice.message?.content ?? out?.response ?? "";
  const answer = (typeof raw === "string" ? raw : JSON.stringify(raw)).trim();
  if (reasoning) throw new Error("Cloudflare gemma: answered with thinking on");
  if (choice.finish_reason && choice.finish_reason !== "stop") throw new Error(`Cloudflare gemma: answer cut short (${choice.finish_reason})`);
  if (!answer) throw new Error("Cloudflare gemma: no text");
  return answer;
}

/* An image upload -> the small upright JPEG Gemma 4 is sent. */
async function gemmaJpeg(file) {
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(await file.arrayBuffer())).rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
}

/* At most this many page pictures of a PDF are read (the browser sends no
   more), and this much of its text. */
const PDF_PAGES = 5;
const PDF_TEXT_MAX = 20000;

/* The upload -> the bill read by Gemma 4. Multipart:
     files  the bill (a photo or a PDF; stored by the route, not read here
            when it is a PDF)
     text   a PDF's own text, copied out in the browser
     page   a scanned PDF's pages as JPEGs (only when the PDF has no text)
   One AI for step 1 (16 Nov 2026; toMarkdown is gone):
     a photo        upright (EXIF), inside 1280 x 1280 -> Gemma 4
     a text PDF     its text -> Gemma 4
     a scanned PDF  its page pictures, all in one request -> Gemma 4
   A PDF that came with neither (the browser could not open it) is refused:
   take a photo of the bill instead.
   opts.check: the Bill Check read (the UAT ERP only). -> { md, via, ms } */
export async function billText(body, contentType, opts = {}) {
  const check = !!opts.check;
  let form = null;
  try {
    form = await new Request("http://local/", { method: "POST", headers: { "content-type": contentType }, body }).formData();
  } catch {
    form = null;
  }
  const isFile = (f) => f && typeof f.arrayBuffer === "function";
  const file = form?.get("files");
  const t0 = Date.now();
  if (isFile(file) && /^image\//.test(file.type || "")) {
    return { md: await gemmaText({ jpegs: [await gemmaJpeg(file)], check }), via: "gemma-4", ms: Date.now() - t0 };
  }
  const text = typeof form?.get("text") === "string" ? form.get("text").trim().slice(0, PDF_TEXT_MAX) : "";
  if (text) return { md: await gemmaText({ text, check }), via: "gemma-4-pdf-text", ms: Date.now() - t0 };
  const pages = (form?.getAll("page") || []).filter((p) => isFile(p) && /^image\//.test(p.type || "")).slice(0, PDF_PAGES);
  if (pages.length) return { md: await gemmaText({ jpegs: await Promise.all(pages.map(gemmaJpeg)), check }), via: "gemma-4-pdf-pages", ms: Date.now() - t0 };
  throw Object.assign(new Error("This PDF could not be opened to read — take a photo of the bill instead."), { status: 422 });
}

/* Gemma's "kind" -> the title (TITLES) */
const GEMMA_KIND = {
  hotel: "Hotel bill", food: "Food bill", fuel: "Fuel bill", toll: "Toll", cab: "Cab bill", auto: "Auto bill",
  train: "Train ticket", bus: "Bus ticket", flight: "Flight ticket", other: "Other bill", "not a bill": "Not a bill",
};

/* Gemma's own answer, as JSON (it may come in a ```json fence) -> {} when it
   is not JSON. Exported for the Bill Check extras (lib/billCheck.js extrasOf). */
export function gemmaJson(md) {
  const s = String(md || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return {};
  try {
    return JSON.parse(s.slice(a, b + 1)) || {};
  } catch {
    return {};
  }
}

/* Gemma's answer, field by field, in plain code (20 Nov 2026) -- what
   Clairic used to do. Text as Gemma copied it; the total as a number ("Rs.
   2,525.00" too); the dates by lib/billDates.js. A field Gemma left out is
   null; one Gemma gave but the code cannot place is `undefined` -- only
   those go to Clairic. */
const blank = (x) => x == null || (typeof x === "string" && /^\s*(null|none|n\/a|-)?\s*$/i.test(x));
function gemmaField(k, x) {
  if (blank(x)) return null;
  if (DATE_FIELDS.includes(k)) return billDate(x) || undefined;
  if (FIELDS[k].type === "number") {
    if (typeof x === "number") return Number.isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : undefined;
    const m = String(x).replace(/rs\.?|inr|₹|\/-|,|\s/gi, "").match(/^\d+(\.\d+)?$/);
    return m ? Math.round(Number(m[0]) * 100) / 100 : undefined;
  }
  return typeof x === "string" || typeof x === "number" ? String(x).trim() : undefined;
}

/* Clairic, for the few fields the code could not place: bounded, so a slow
   Clairic leaves them unread (the rep enters the bill) instead of holding
   the read -- tested 20 Nov 2026: 2-108 s a call, 6 at once. */
const CLAIRIC_WAIT = 15000;

/* Gemma's answer -> { values, confidence, title, titleConfidence,
   billProbability, handwritten }.
   THE VALUES ARE READ IN CODE (20 Nov 2026) from Gemma's JSON, each at
   confidence 1 -- Gemma is what reads the photo; Clairic only re-read
   Gemma's own text, and
     - gave no date at all when the day is 12 or less (01/10/2026, 3/10/26,
       12/10/2026 -- the day and month could be swapped; 25/10/2026 read),
       so every printed bill dated 1-12 of a month went to hand entry, and
       once read 3/10/26 as 3 August;
     - took 2-108 s a call (6 at once), past the 60 s limit at times, while
       Gemma took 1-5 s and Clef 0.2 s.
   Clairic is asked only for a field the code cannot place, or for all of
   them when Gemma's answer is not JSON (as before). Clef still runs beside
   it (the "is it a bill" check, below). `handwritten` straight from Gemma's
   JSON (16 Nov 2026: every handwritten bill is entered by hand, with the
   payment proof and the reason -- bill-rules.js). */
export async function readMarkdown(md) {
  const g = gemmaJson(md);
  const isJson = Object.keys(g).length > 0;
  const values = {}, confidence = {}, ask = {};
  for (const k of Object.keys(FIELDS)) {
    const v = isJson ? gemmaField(k, g[k]) : undefined;
    if (v === undefined) {
      ask[k] = FIELDS[k];
      values[k] = null;
      confidence[k] = null;
    } else {
      values[k] = v;
      confidence[k] = 1;
    }
  }
  // 28 Nov 2026 (the owner): a date printed so it reads two ways -- day and month both 12 or less and
  // different (10/8/26: 10 Aug or 8 Oct? Uber prints month first) -- is NOT sure: low confidence, so every
  // upload asks the rep for the date (bill-rules askDate) instead of trusting one reading or refusing it
  for (const k of DATE_FIELDS) {
    const m = isJson && typeof g[k] === "string" ? /^\s*(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{2,4})\s*$/.exec(g[k]) : null;
    if (m && confidence[k] === 1 && Number(m[1]) <= 12 && Number(m[2]) <= 12 && Number(m[1]) !== Number(m[2])) confidence[k] = 0.4;
  }
  const [x, c] = await Promise.all([
    Object.keys(ask).length
      ? cf("/ai/run/@cf/cloudflare/clairic", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: "clairic", state: md, fields: ask }),
          signal: isJson ? AbortSignal.timeout(CLAIRIC_WAIT) : undefined,
        }).catch((e) => {
          if (!isJson) throw e;
          console.warn("bill reader: Clairic did not answer for", Object.keys(ask).join(", "), "-", e?.message || e);
          return null;
        })
      : null,
    run("clef-flash", {
      model: "clef-flash",
      state: md,
      questions: { title: { type: "choice", instructions: "What kind of expense bill is this?", criteria: TITLES } },
    }),
  ]);
  for (const k of Object.keys(ask)) {
    const a = x?.answers?.[k] || {};
    values[k] = a.value ?? null;
    confidence[k] = typeof a.confidence === "number" ? a.confidence : null;
  }
  const t = c?.answers?.title || {};
  const notBill = typeof t.probabilities?.["Not a bill"] === "number" ? t.probabilities["Not a bill"] : null;
  /* THE TYPE IS GEMMA'S (16 Nov 2026): Gemma sees the bill; Clef sees only
     Gemma's answer and goes by words -- "HOTEL SRI KANNAPPA" (a dinner thali,
     Gemma: food 10/10) was a "Hotel bill" to Clef 4 times in 10, and 10/10
     once its options were spelled out. Clef still says how sure it is that
     this IS a bill: the type's confidence is 1 - P("Not a bill") (P itself
     when Gemma says it is not a bill), so a disagreement between the two
     comes out unsure and goes to hand entry, never through. No kind from
     Gemma -> Clef's own pick, as before. */
  const kind = GEMMA_KIND[String(g.kind || "").trim().toLowerCase()] || null;
  const title = kind || t.choice || null;
  const titleConfidence = kind && notBill != null ? (kind === "Not a bill" ? notBill : 1 - notBill)
    : typeof t.confidence === "number" ? t.confidence : null;
  return {
    values, confidence, title, titleConfidence,
    billProbability: notBill != null ? 1 - notBill : null,
    clefTitle: t.choice || null,
    handwritten: g.handwritten === true,
  };
}

// Every key at every level, sorted (a replacer array would drop nested keys).
const canon = (o) => (Array.isArray(o) ? `[${o.map(canon).join(",")}]`
  : o && typeof o === "object" ? `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`
  : JSON.stringify(o ?? null));
export function signRead(read) {
  return crypto.createHmac("sha256", SIGN_KEY()).update(canon(read)).digest("hex");
}
export function readIsSigned(read, sig) {
  if (!read || typeof sig !== "string" || !SIGN_KEY()) return false;
  const want = Buffer.from(signRead(read), "hex"), got = Buffer.from(sig, "hex");
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/* The background check, plain code: each field the person submitted against
   the read. ok = same value AND the read's confidence >= MIN_CONFIDENCE.
   -> { ok, checks: [{ field, submitted, read, confidence, ok, why }] } */
export function compareBill(read, submitted) {
  const r = read || {}, v = r.values || {}, conf = r.confidence || {};
  // Every bill is a settlement bill (Food included, 11 Nov 2026): the third
  // check is only that the photo IS a bill -- sure = 1 - P("Not a bill").
  const isBill = typeof r.billProbability === "number" ? r.billProbability : r.titleConfidence;
  const checks = [
    {
      field: "total",
      submitted: submitted.amount,
      read: v.total,
      confidence: conf.total,
      match: typeof v.total === "number" && Math.abs(Number(submitted.amount) - v.total) <= TOTAL_SLACK,
    },
    { field: "date", submitted: submitted.date, read: v.date, confidence: conf.date, match: !!v.date && String(v.date) === String(submitted.date) },
    {
      field: "bill",
      submitted: "a bill",
      read: r.title ? (r.title === "Not a bill" ? "not a bill" : "a bill") : null,
      confidence: isBill,
      match: !!r.title && r.title !== "Not a bill",
    },
  ].map((c) => {
    const sure = typeof c.confidence === "number" && c.confidence >= MIN_CONFIDENCE;
    const ok = c.match && sure;
    const why = ok ? null
      : c.field === "bill" ? (c.match ? `not sure the photo is a bill (${Math.round((c.confidence || 0) * 100)}%)` : "the photo does not look like a bill")
      : !c.match ? (c.read == null ? `the bill's ${c.field.replace("_", " ")} could not be read` : `${c.field.replace("_", " ")} on the bill is ${c.read}, entered ${c.submitted}`)
      : `the ${c.field.replace("_", " ")} read is not sure enough (${Math.round((c.confidence || 0) * 100)}%)`;
    return { ...c, ok, why };
  });
  return { ok: checks.every((c) => c.ok), checks };
}

/* ---------- The Upload bills screen's reader (9 Dec 2026) ----------
   ONE Gemma 4 call per bill reads everything the trip engine needs: the
   kind, total, dates (journey date + time for a ticket / cab), and WHERE --
   the town picked from the rep's own towns this month (ERP field_bill_trips
   action=context), each journey end's kind of place, and how far the bill is
   from his nearest town. The rep then checks every field on the screen;
   nothing here is final. Tested on October 2026 (742 bills): kind right
   737/742. -> the JSON (see UPLOAD_KEYS) */
const UPLOAD_KINDS = ["hotel", "food", "fuel", "toll", "cab", "auto", "train", "bus", "flight", "other", "not a bill"];
const UPLOAD_PLACES = ["home", "airport", "railway station", "bus stand", "hotel", "office/clinic/hospital", "other", "not printed"];
function uploadFormat(towns) {
  const T = { type: "string", enum: [...towns, "other", "not printed"] };
  const N = { type: ["string", "null"] };
  const props = {
    kind: { type: "string", enum: UPLOAD_KINDS }, vendor: N, bill_no: N, total: { type: ["number", "null"] },
    bill_date: N, check_in: N, check_out: N, journey_date: N, journey_time: N,
    town: T, town_other: N, from_town: T, from_place: { type: "string", enum: UPLOAD_PLACES },
    to_town: T, to_place: { type: "string", enum: UPLOAD_PLACES }, pin: N, near_town: T,
    near_km: { type: ["number", "null"] }, vicinity: { type: "string", enum: ["at", "on the way", "elsewhere", "no place printed"] },
  };
  return { type: "json_schema", json_schema: { name: "bill", strict: true, schema: { type: "object", additionalProperties: false, properties: props, required: Object.keys(props) } } };
}
function uploadPrompt({ hq, towns, days }) {
  return `Read this bill and answer with the JSON. Dates as YYYY-MM-DD (bills print Indian day/month/year). Times as HH:MM 24h.
- kind: "fuel" = petrol / diesel / CNG pump bill; "cab" = Uber, Ola, Rapido, taxi or any car ride (also its cancellation fee); "auto" = auto-rickshaw; "toll" = toll plaza / FASTag; "train", "bus", "flight" = tickets; "food" = restaurant, mess, tea shop, sweets; "other" only when none of these fit; "not a bill" for anything that is not a bill or ticket.
- kind: "hotel" ONLY for a room stay (check-in/check-out, room, nights, tariff). A restaurant, mess or tea shop is "food" even if its name says "Hotel".
- bill_no: the bill / invoice / receipt number, PNR or ticket number, as printed (null if none).
- total: grand total paid (with fees and handwritten corrections; never sub-total, cash received or balance).
- bill_date: date printed on the bill. check_in/check_out: hotel stay dates. journey_date/journey_time: for a ticket, cab or auto, the DEPARTURE date and time of the journey (not the booking or printing date); null if not printed.
- town: the town where this bill was made / the hotel is. from_town, to_town: where a journey started and ended (same as town for a meal or hotel).
  THIS REP'S TOWNS are spelt the way his office writes them; a bill often prints the SAME place under another name -- its official or renamed name, an older or local name, a regional-language spelling, or with a suffix or station code (Jn, City, Cantt, -ru, -i). Decide by GEOGRAPHY, not spelling: when the bill's place is one of his towns, or a suburb, airport, station or village within about 25 km of it, choose THAT town from the list. Use "other" (and write the place's name in town_other) only for a genuinely different place more than 25 km from every one of his towns. "not printed" if no place is shown.
- from_place / to_place: what kind of place each end is. "airport" if the address names an airport, terminal or airport area; "railway station" for a railway station / junction / platform; "bus stand" for a bus stand / ISBT; "home" for a residential address (house, flat, block, layout); "hotel" for a hotel / lodge.
- pin: the 6-digit PIN code of the bill's place if printed.
- near_town: ALWAYS the one of THIS REP'S TOWNS (or his home HQ) nearest to where the bill was made -- by geography, whatever name the bill uses; near_km: road km from it (0 if it is that town). Use your knowledge of Indian geography.
- vicinity, against his day records below for the bill's date (and the day before / after): "at" = in or next to (within ~25 km) a place he was at that day; "on the way" = on the road/rail between the place he was the day before or that morning and where he went next; "elsewhere" = neither.
HIS DAYS THIS MONTH (date kind day-type: route):
${(days || []).join("\n")}

THIS REP'S HOME HQ: ${hq} -- use exactly "${hq}" for any place in or around his home city (its other names, suburbs, airport, stations).
THIS REP'S TOWNS: ${towns.join(", ")}`;
}
export async function readUploadBill(body, contentType, ctx) {
  const form = await new Request("http://local/", { method: "POST", headers: { "content-type": contentType }, body }).formData();
  const isFile = (f) => f && typeof f.arrayBuffer === "function";
  const file = form.get("files");
  let jpegs = [];
  let text = "";
  if (isFile(file) && /^image\//.test(file.type || "")) jpegs = [await gemmaJpeg(file)];
  else {
    text = typeof form.get("text") === "string" ? form.get("text").trim().slice(0, PDF_TEXT_MAX) : "";
    if (!text) jpegs = await Promise.all((form.getAll("page") || []).filter((p) => isFile(p) && /^image\//.test(p.type || "")).slice(0, PDF_PAGES).map(gemmaJpeg));
  }
  if (!text && !jpegs.length)
    throw Object.assign(new Error(isFile(file) && /pdf/i.test(file.type || "") ? "This PDF could not be opened to read — take a photo of the bill instead." : "Upload a photo or a PDF of the bill."), { status: 422 });
  const towns = ctx.towns?.length ? ctx.towns : [ctx.hq || "HQ"];
  const intro = uploadPrompt({ ...ctx, towns }) + (text ? `\n\n--- the bill's text (from a PDF) ---\n${text}` : jpegs.length > 1 ? `\nThe ${jpegs.length} pictures are the pages of one bill, in order.` : "");
  const out = await cf(`/ai/run/${GEMMA}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: [{ type: "text", text: intro }, ...jpegs.map((j) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${j.toString("base64")}` } }))] }],
      max_tokens: 700,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      response_format: uploadFormat(towns),
    }),
  });
  const choice = out?.choices?.[0] || {};
  if (choice.message?.reasoning_content) throw new Error("Cloudflare gemma: answered with thinking on");
  if (choice.finish_reason && choice.finish_reason !== "stop") throw new Error(`Cloudflare gemma: answer cut short (${choice.finish_reason})`);
  const raw = choice.message?.content ?? out?.response ?? "";
  const a = typeof raw === "string" ? JSON.parse(raw) : raw;
  const iso = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? x : null);
  return { ...a, total: typeof a.total === "number" && a.total > 0 ? a.total : null, bill_date: iso(a.bill_date), check_in: iso(a.check_in), check_out: iso(a.check_out), journey_date: iso(a.journey_date) };
}
