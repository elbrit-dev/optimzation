// lib/surveyAiJob.js
//
// 29 Nov 2026 · THE AI CHECK OF A SURVEY FILE, RUN ON THE APP SERVER AS A JOB.
// The rep's file is read here, part by part, while someone keeps a call open to this server (the rep's phone while
// the form is open; otherwise the ERP's every-minute "Survey - AI Jobs Tick"). The job is a "Survey AI Job" record
// in the ERP: its state, how many parts are read, a sign of life, the parts already read (so a check picked up again
// carries on from there) and the reply for the phone. Never the file: the temporary copy the rep uploaded (and any
// page pictures of a scanned PDF) is deleted as soon as the check ends; the rep's phone keeps the file and sends it
// for real on Submit.
//
// Server only — reads the app's service-account tokens.

import { fileReaderOn, readFile, readFileParts, samePaper, toJpeg, FILE_MODEL } from "./fileReader";
import { elbritPrompt, tagElbrit, withElbrit } from "./elbritProducts";
import { imageHash } from "./billFingerprint";
import { makeMap } from "./rxPicture";
import { closest, giveCodes, loadSent, sentAnswer, sentLook, twinAnswer } from "./rxDupCheck";

export const MAX_PARTS = 30;
export const FILE_MAX = 20 * 1024 * 1024;
const SHEET_ROWS = 20;
const STALE_MS = 90 * 1000; /* no sign of life for this long: the check is picked up again */
const MAX_TRIES = 3;
const KEEP_DAYS = 3; /* a finished job (its text result only) is tidied away after this */
const RX_KEEP_DAYS = 30; /* a prescription photo's job: its read waits there until the rep sends the photo */

export const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);
const env = (name) => (process.env[name] || "").trim();

/* the ERP's own clock (Asia/Kolkata): "YYYY-MM-DD HH:MM:SS" */
export function erpNow(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour === "24" ? "00" : p.hour}:${p.minute}:${p.second}`;
}
export const erpTime = (s) => (s ? Date.parse(String(s).replace(" ", "T") + "+05:30") : NaN);

/* The app's service account for THIS ERP (same host), as the read-file route finds it. -> { auth, as } | { tried } */
const serviceCache = new Map();
export async function serviceFor(origin) {
  if (serviceCache.has(origin)) return serviceCache.get(origin);
  const host = new URL(origin).host.toLowerCase();
  const tried = [];
  for (const t of ["ERP", "UAT", "NEW", ""]) {
    const url = env(t ? `NEXT_PUBLIC_GRAPHQL_ENDPOINT_${t}` : "NEXT_PUBLIC_GRAPHQL_ENDPOINT");
    const token = env(t ? `NEXT_PUBLIC_GRAPHQL_AUTH_TOKEN_${t}` : "NEXT_PUBLIC_GRAPHQL_AUTH_TOKEN");
    if (!url || !token) continue;
    let same = false;
    try {
      same = new URL(url).host.toLowerCase() === host;
    } catch {
      /* a malformed env value */
    }
    if (!same) continue;
    const auth = tokenHeader(token);
    const r = await fetch(`${origin}/api/method/frappe.auth.get_logged_user`, { headers: { Authorization: auth, Accept: "application/json" }, redirect: "manual" }).catch(() => null);
    const who = r?.ok ? (await r.json().catch(() => ({}))).message : null;
    if (who && who !== "Guest") {
      const found = { auth, as: who };
      serviceCache.set(origin, found);
      return found;
    }
    tried.push(`${t || "(default)"}: ${r ? `HTTP ${r.status}` : "unreachable"}`);
  }
  return { tried };
}

const errOf = (j, status) => {
  let msg = null;
  try {
    msg = JSON.parse(JSON.parse(j._server_messages)[0]).message;
  } catch {
    /* none */
  }
  return Object.assign(new Error(String(msg || j.exception || `HTTP ${status}`).replace(/<[^>]*>/g, "").slice(0, 300)), { status });
};

export async function erpCall(origin, auth, method, args) {
  const r = await fetch(`${origin}/api/method/${method}`, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(args),
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.exc_type || j.exception) throw errOf(j, r.status);
  return j.message;
}

/* the ERP's REST resources, as the service account */
async function rest(origin, auth, method, path, body) {
  const r = await fetch(`${origin}/api/resource/${path}`, {
    method,
    headers: { Authorization: auth, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.exc_type || j.exception) throw errOf(j, r.status);
  return j.data;
}
const JOB = "Survey%20AI%20Job";
export const getJob = (origin, auth, name) => rest(origin, auth, "GET", `${JOB}/${encodeURIComponent(name)}`);
const putJob = (origin, auth, name, body) => rest(origin, auth, "PUT", `${JOB}/${encodeURIComponent(name)}`, body);
const listJobs = (origin, auth, filters, limit = 5, fields = ["name"]) =>
  rest(origin, auth, "GET", `${JOB}?filters=${encodeURIComponent(JSON.stringify(filters))}&fields=${encodeURIComponent(JSON.stringify(fields))}&limit_page_length=${limit}&order_by=creation%20asc`);

/* a private file in the ERP, fetched as the service account */
async function fetchFile(origin, auth, url) {
  const f = await fetch(`${origin}${encodeURI(url).replace(/%25/g, "%")}`, { headers: { Authorization: auth }, redirect: "manual", signal: AbortSignal.timeout(30000) });
  if (!f.ok) throw new Error(`the file could not be fetched from the ERP (HTTP ${f.status})`);
  const b = Buffer.from(await f.arrayBuffer());
  if (b.length > FILE_MAX) throw new Error("the file is over 20 MB");
  return b;
}

/* the temporary copies (the file, a scanned PDF's page pictures) are deleted when the check ends — only the copies
   not attached to anything (a file already sent with Submit is never touched) */
async function dropDocs(origin, auth, docs) {
  for (const d of docs.filter(Boolean)) {
    try {
      const f = await rest(origin, auth, "GET", `File/${encodeURIComponent(d)}`).catch(() => null);
      if (f && !f.attached_to_name) await rest(origin, auth, "DELETE", `File/${encodeURIComponent(d)}`).catch(() => {});
    } catch {
      /* gone already */
    }
  }
}
/* an older job (before 29 Nov evening) knows only the addresses */
async function dropTemp(origin, auth, urls) {
  for (const u of urls.filter(Boolean)) {
    try {
      const rows = await rest(
        origin,
        auth,
        "GET",
        `File?filters=${encodeURIComponent(JSON.stringify([["file_url", "=", u], ["attached_to_name", "is", "not set"]]))}&fields=${encodeURIComponent('["name"]')}&limit_page_length=20`,
      );
      for (const r of rows || []) await rest(origin, auth, "DELETE", `File/${encodeURIComponent(r.name)}`).catch(() => {});
    } catch {
      /* the tidy-up of the tick tries again */
    }
  }
}

/* a page picture of a scanned PDF, kept as a temporary private file until the check ends */
export async function uploadTemp(origin, auth, name, bytes) {
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type: "image/jpeg" }), name);
  fd.append("is_private", "1");
  const r = await fetch(`${origin}/api/method/upload_file`, { method: "POST", headers: { Authorization: auth, Accept: "application/json" }, body: fd, redirect: "manual", signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.message?.file_url) throw errOf(j, r.status);
  return { url: j.message.file_url, doc: j.message.name || "" };
}

/* 17 Dec 2026 · a file kept in the ERP as the rep (private, not attached to anything yet), as their own upload_file does */
export async function uploadAs(origin, userAuth, file) {
  const fd = new FormData();
  fd.append("file", file, file.name || "photo.jpg");
  fd.append("is_private", "1");
  const r = await fetch(`${origin}/api/method/upload_file`, { method: "POST", headers: { Authorization: userAuth, Accept: "application/json" }, body: fd, redirect: "manual", signal: AbortSignal.timeout(40000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.message?.file_url) throw errOf(j, r.status);
  return { file_url: j.message.file_url, file_name: j.message.file_name || file.name || "", file_size: j.message.file_size ?? file.size, file_doc: j.message.name || "" };
}

/* a spreadsheet -> its sheets as text, in blocks of rows, the heading rows repeated on each */
async function sheetParts(bytes, name) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(bytes, { type: "buffer", cellDates: true, raw: /\.csv$/i.test(name) ? false : undefined });
  const parts = [];
  for (const sn of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_csv(wb.Sheets[sn], { blankrows: false }).split(/\r?\n/).filter((l) => l.replace(/[,\s]/g, ""));
    if (!rows.length) continue;
    let h = rows.findIndex((l) => l.split(",").filter((c) => /^-?[\d.,]+$/.test(c.trim()) && c.trim() !== "").length >= 2);
    h = h < 0 ? Math.min(1, rows.length) : Math.min(h, 5);
    const head = rows.slice(0, h);
    const body = rows.slice(h);
    if (!body.length) {
      parts.push({ sheet: true, text: `Sheet "${sn}" (CSV):\n${head.join("\n")}` });
      continue;
    }
    for (let i = 0; i < body.length; i += SHEET_ROWS) {
      const block = body.slice(i, i + SHEET_ROWS);
      parts.push({ sheet: true, text: `Sheet "${sn}", rows ${h + i + 1}-${h + i + block.length} of ${rows.length} (CSV; the first lines are the sheet's headings):\n${head.concat(block).join("\n")}` });
    }
  }
  return parts.slice(0, MAX_PARTS);
}
/* a PDF's text ("--- page N ---" between pages) -> one part per page */
/* 30 Nov 2026 · A LONG PAGE IS READ IN SMALLER PIECES, side by side. A statement page has a heading line, 30-40
   product lines and a footer (the period, the company). Read whole, one page takes the AI 2-3 minutes (it writes every
   line out); cut into pieces of ~15 lines — each with the page's heading and footer, so the columns, the distributor and
   the month are known in every piece — the 4 reads at a time finish in about a minute. Lines keep their order. */
/* a product line: it starts with a word and has 3+ numbers — not an address (a PIN code), not the period line (a date
   like 01-Oct-2026, "From … To …"), not "Page No." */
const isRow = (l) => {
  const t = String(l).trim();
  if (!/^[A-Za-z]/.test(t) || /^(from|to|page|no\.|date|ph|tel|phone|gst|dl|address)\b/i.test(t)) return false;
  if (/\b\d{1,2}[-/ ][A-Za-z]{3}[-/ ]\d{2,4}\b/.test(t) || /(^|[^\d.])\d{6}(?![\d.])/.test(t)) return false;
  return (t.match(/\d+(?:[.,]\d+)?/g) || []).length >= 3;
};
export function pageChunks(page, size = 15) {
  const lines = String(page).split(/\r?\n/);
  const rows = lines.filter(isRow);
  if (rows.length <= size + 4) return [page];
  /* every line that isn't a product line (the heading, the distributor, the address, the period, the company) goes
     with every piece, in place: before the lines if it is above them, after them if it is below */
  const first = lines.findIndex(isRow);
  const head = lines.slice(0, first).filter((l) => !isRow(l));
  const rest = lines.slice(first);
  const body = rest.filter(isRow);
  const foot = rest.filter((l) => !isRow(l));
  /* the page's lines shared out evenly (no small leftover piece that needs a round of its own) */
  const n = Math.max(1, Math.round(rows.length / size));
  const step = Math.ceil(body.length / n);
  const out = [];
  for (let i = 0; i < body.length; i += step) out.push([...head, ...body.slice(i, i + step), ...foot].join("\n"));
  return out;
}
/* the piece size from the whole statement: about four pieces (the reads at a time), 10-30 lines each */
export function statementPieces(pages) {
  const total = pages.reduce((n, pg) => n + String(pg).split(/\r?\n/).filter(isRow).length, 0);
  const size = Math.min(30, Math.max(10, Math.ceil(total / 4)));
  return pages.flatMap((pg) => pageChunks(pg, size));
}
export const textParts = (text) =>
  statementPieces(/^--- page \d+ ---/m.test(text) ? text.split(/^--- page \d+ ---\s*$/m).map((t) => t.trim()).filter(Boolean) : [text])
    .slice(0, MAX_PARTS)
    .map((t) => ({ text: t }));

/* the parts to read: kept with the job (a PDF's text, or its page pictures as temporary files), else from the file */
async function partsOf(origin, auth, job) {
  let stored = null;
  try {
    stored = job.parts ? JSON.parse(job.parts) : null;
  } catch {
    stored = null;
  }
  if (Array.isArray(stored) && stored.length) {
    const out = [];
    for (const p of stored.slice(0, MAX_PARTS)) {
      if (p && p.text) out.push({ text: String(p.text), ...(p.sheet ? { sheet: true } : {}) });
      else if (p && p.img) out.push({ jpeg: await toJpeg(await fetchFile(origin, auth, p.img)) });
    }
    return out;
  }
  const url = job.file_url;
  if (/\.(xlsx|xls|csv)$/i.test(url)) return sheetParts(await fetchFile(origin, auth, url), url);
  if (/\.(jpe?g|png|webp|gif|heic|heif|tiff?|bmp)$/i.test(url)) return [{ jpeg: await toJpeg(await fetchFile(origin, auth, url)) }];
  return [];
}

const pageUrls = (job) => {
  try {
    return (JSON.parse(job.parts || "[]") || []).map((p) => p && p.img).filter(Boolean);
  } catch {
    return [];
  }
};
const pageDocs = (job) => {
  try {
    return (JSON.parse(job.parts || "[]") || []).map((p) => p && p.doc).filter(Boolean);
  } catch {
    return [];
  }
};

/* ---- 15 Dec 2026 · THE DUPLICATE CHECK OF A PRESCRIPTION PHOTO (lib/rxDupCheck.js). A check started by this app is marked
   in its photo_print ({ v: 2 }); one started by an older app is checked as before (the ERP's own rule). */
const jsonOf = (t) => {
  try {
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
};
const dupErp = (origin, auth, base) => ({
  /* which: a time (the ones sent since) · { names, latest, like } (only those) · { bare: 1 } (this survey's without a search code) */
  sent: (which) => {
    const w = which && typeof which === "object" ? which : { after: which || "" };
    const only = w.bare ? { bare: 1 } : "after" in w ? { after: w.after } : { pick: 1, names: JSON.stringify(w.names || []), latest: w.latest || 0, like: JSON.stringify(w.like || {}) };
    return erpCall(origin, auth, "survey_ai_read", { ...base, step: "sent", all: 1, ...only }).then((r) => r?.rows || []);
  },
  keys: ({ names, ...w }) => erpCall(origin, auth, "survey_ai_read", { ...base, step: "keys", ...w, ...(names ? { names: JSON.stringify(names) } : {}) }),
  prints: (names) => erpCall(origin, auth, "survey_ai_read", { ...base, step: "prints", names: JSON.stringify(names) }).then((r) => r?.prints || {}),
  points: (names) => erpCall(origin, auth, "survey_ai_read", { ...base, step: "points", names: JSON.stringify(names) }).then((r) => r?.points || {}),
  keep: (prints) => erpCall(origin, auth, "survey_ai_read", { ...base, step: "keep", prints: JSON.stringify(prints) }),
  file: (url) => fetchFile(origin, auth, url),
  job: (name) => getJob(origin, auth, name),
});
/* the last one sent it was compared with: a later look starts there */
const uptoOf = (sent, was = {}) => {
  const last = sent.reduce((m, s) => (String(s.row.sent_on || "") > m ? String(s.row.sent_on || "") : m), was.upto || "");
  return { upto: last, had: [...new Set([...(last === was.upto ? was.had || [] : []), ...sent.filter((s) => String(s.row.sent_on || "") === last).map((s) => s.row.name)])].slice(0, 50) };
};
/* both pictures shown to the AI */
const askPaper = (origin, auth, jpeg) => async (row) => samePaper(await toJpeg(await fetchFile(origin, auth, row.photo)), jpeg);

/* the fingerprints of the prescriptions sent in a survey that have none yet (asked after a send) */
export async function fillPrints(origin, auth, { campaign, user }) {
  const erp = dupErp(origin, auth, { response: `rx:${campaign}`, question: "rx_photo", file_url: "-", user });
  return giveCodes(erp, origin);
}

/* ASKED AGAIN, from the phone: just before a photo is sent (sent: the ones sent since it was read; fileUrl: the photo, just
   uploaded), and against the other photos waiting on the phone (jobs). -> { dup?, twin? } */
export async function dupsOf(origin, auth, job, { sent = false, jobs = [], fileUrl = "", userAuth = "" }) {
  const p = jsonOf(job.photo_print);
  const res = jsonOf(job.result);
  if (job.status !== "Done" || p?.v !== 2 || !p.map || !res) return {};
  const out = {};
  if (sent && !res.dup?.block && !res.dup?.cleared && !res.claim) {
    const base = { response: job.response, question: job.question, file_url: job.file_url, user: job.user };
    const erp = dupErp(origin, auth, base);
    const rows = (await loadSent(erp, p.upto)).filter((s) => !(p.had || []).includes(s.row.name));
    if (rows.length) {
      const jpeg = fileUrl ? await fetchFile(origin, userAuth || auth, fileUrl).then(toJpeg).catch(() => null) : null;
      const look = await sentLook(erp, origin, rows, p.map, jpeg);
      const dup = await sentAnswer(erp, origin, rows, look, res, jpeg ? askPaper(origin, auth, jpeg) : null);
      if (dup) res.dup = dup;
      await putJob(origin, auth, job.name, { photo_print: JSON.stringify({ ...p, ...uptoOf(rows, p) }), ...(dup ? { result: JSON.stringify(res) } : {}) }).catch(() => {});
    }
  }
  if (res.dup) out.dup = res.dup;
  for (const name of jobs.slice(0, 30)) {
    const o = await getJob(origin, auth, name).catch(() => null);
    const q = o && o.name !== job.name && o.user === job.user && o.response === job.response ? jsonOf(o.photo_print) : null;
    if (q?.v !== 2 || !q.map) continue;
    const how = await twinAnswer({ map: p.map, read: res }, { map: q.map, read: jsonOf(o.result) });
    if (how) {
      out.twin = { job: o.name, how };
      break;
    }
    await new Promise((r) => setImmediate(r));
  }
  return out;
}

/* RUN ONE JOB, start to end (or until this call is cut: the tick picks it up again from the parts already read).
   -> { done | busy | failed | retry } */
export async function runJob(origin, auth, name) {
  let job = await getJob(origin, auth, name);
  if (job.status === "Done" || job.status === "Failed") return { done: job.status };
  const beat = erpTime(job.heartbeat);
  if (job.status === "Reading" && beat && Date.now() - beat < STALE_MS) return { busy: 1 };
  const tries = (Number(job.tries) || 0) + 1;
  const base = { response: job.response, question: job.question, file_url: job.file_url, user: job.user };
  /* the temporary copies go first: the phone sees "Done" only once they are gone, so the file it sends on Submit
     (same content, perhaps the same address) is never taken for one of them */
  const finish = async (status, reply, more = {}) => {
    const now = await getJob(origin, auth, name).catch(() => null);
    if (now && (now.status === "Done" || now.status === "Failed")) return; /* another run finished it */
    if (job.file_doc || pageDocs(job).length) await dropDocs(origin, auth, [job.file_doc, ...pageDocs(job)]);
    else await dropTemp(origin, auth, [job.file_url, ...pageUrls(job)]);
    await putJob(origin, auth, name, { status, stage: "done", result: JSON.stringify(reply), finished: erpNow(), heartbeat: erpNow(), ...more }).catch(() => {});
  };
  if (tries > MAX_TRIES) {
    await finish("Failed", { failed: 1 });
    return { failed: 1 };
  }
  /* 29 Nov 2026 · the step the check is on, for the phone's progress: prepare · read · match · erp · done */
  job = await putJob(origin, auth, name, { status: "Reading", stage: "prepare", tries, heartbeat: erpNow(), ...(job.started ? {} : { started: erpNow() }) });

  const save = (read) => erpCall(origin, auth, "survey_ai_read", { ...base, step: "save", read: JSON.stringify(read) });
  try {
    if (!fileReaderOn()) throw new Error("the AI reader is off");
    const info0 = await erpCall(origin, auth, "survey_ai_read", { ...base, step: "schema" });
    if (!info0 || info0.skip || !info0.schema) {
      await finish("Done", { skipped: "no AI on this question" });
      return { done: "skipped" };
    }
    const products = Array.isArray(info0.products) ? info0.products.map(String).filter(Boolean).slice(0, 2000) : [];
    const note = String(info0.note || "").trim().slice(0, 1500);
    const extra = [note ? `Notes from the survey about this file: ${note}` : "", products.length ? elbritPrompt(products) : ""].filter(Boolean).join("\n");
    const schema = products.length ? withElbrit(info0.schema) : info0.schema;

    const parts = await partsOf(origin, auth, job);
    if (!parts.length) {
      const read = { readable: false, reason: "This file could not be opened.", fields: {}, model: FILE_MODEL, ms: 0 };
      const kept = await save(read).catch(() => null);
      await finish("Done", replyOf(read, kept));
      return { done: 1 };
    }
    /* 15 Dec 2026 · a prescription photo: its picture against the ones sent, while the AI reads it */
    const shot = jsonOf(job.photo_print)?.v === 2 && /^rx:/.test(job.response) && parts.length === 1 && parts[0].jpeg ? parts[0].jpeg : null;
    const looking = shot
      ? (async () => {
          const map = await makeMap(shot);
          const erp = dupErp(origin, auth, base);
          /* 17 Dec 2026 · looked up among ALL the prescriptions sent; the closest are compared */
          const { now, sent, upto } = await closest(erp, origin, job.response.slice(3), map, shot);
          return { map, erp, sent, upto, look: await sentLook(erp, origin, sent, map, shot, { ready: now }) };
        })().catch((e) => {
          console.warn("prescription duplicate check:", e?.message);
          return null;
        })
      : null;
    let prior = [];
    try {
      prior = JSON.parse(job.results || "[]") || [];
    } catch {
      prior = [];
    }
    let done = prior.filter((r) => r && !r.failed).length;
    await putJob(origin, auth, name, { stage: "read", parts_total: parts.length, parts_done: done, heartbeat: erpNow() }).catch(() => {});
    /* a sign of life every 20 s while a long part is read, so the tick doesn't take it for stalled */
    const pulse = setInterval(() => putJob(origin, auth, name, { heartbeat: erpNow() }).catch(() => {}), 20000);
    let read;
    try {
      read = await readFileParts({
        schema,
        label: info0.label,
        extra,
        parts,
        prior,
        onPart: async (i, r) => {
          prior[i] = r;
          if (r && !r.failed) done += 1;
          await putJob(origin, auth, name, { parts_done: done, heartbeat: erpNow(), results: JSON.stringify(prior) }).catch(() => {});
        },
      });
    } finally {
      clearInterval(pulse);
    }
    if (products.length && read.readable) {
      await putJob(origin, auth, name, { stage: "match", parts_done: parts.length, heartbeat: erpNow() }).catch(() => {});
      tagElbrit(read.fields, products);
    }
    /* 11 Dec 2026 · the duplicate check: a photo's picture fingerprint (64-bit difference hash, as a bill's) goes with the
       read; the ERP adds the file's and the patient's and says whether this survey already has it */
    if (parts.length === 1 && parts[0].jpeg) {
      const ih = await imageHash(parts[0].jpeg, "image/jpeg").catch(() => null);
      if (ih) read.fp = { image: ih };
    }
    /* (it could not look: the ERP checks by its own rule, as before) */
    const alive = looking ? setInterval(() => putJob(origin, auth, name, { heartbeat: erpNow() }).catch(() => {}), 20000) : 0;
    const seen = looking ? await looking.finally(() => clearInterval(alive)) : null;
    if (seen) read.fp = { ...(read.fp || {}), v: 2, all: 1 };
    await putJob(origin, auth, name, { stage: "erp", parts_done: parts.length, heartbeat: erpNow() }).catch(() => {});
    const kept = await save(read);
    const reply = replyOf(read, kept);
    if (seen) {
      reply.fp = { ...(reply.fp || {}), v: 2, all: 1 };
      if (!reply.dup) {
        const dup = await sentAnswer(seen.erp, origin, seen.sent, seen.look, reply, askPaper(origin, auth, shot), { some: true }).catch((e) => {
          console.warn("prescription duplicate check:", e?.message);
          return null;
        });
        if (dup) reply.dup = dup;
        else if (seen.look?.near) reply.fp.near = seen.look.near;
      }
      /* the patient's name was for comparing only: it stays as a code (fp.patient), not in the check */
      const clean = prior.map((r) => {
        if (!r?.fields || !("patient_name" in r.fields)) return r;
        const { patient_name: _name, ...fields } = r.fields;
        return { ...r, fields };
      });
      await finish("Done", reply, { photo_print: JSON.stringify({ v: 2, map: seen.map, ...seen.upto }), results: JSON.stringify(clean) });
      return { done: 1 };
    }
    await finish("Done", reply);
    return { done: 1 };
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 300);
    const now = await getJob(origin, auth, name).catch(() => null);
    if (now && (now.status === "Done" || now.status === "Failed")) return { done: now.status }; /* another run finished it */
    if (tries < MAX_TRIES) {
      await putJob(origin, auth, name, { status: "Queued", error: msg, heartbeat: erpNow() }).catch(() => {});
      return { retry: 1 };
    }
    await save({ error: msg, model: FILE_MODEL }).catch(() => {});
    await putJob(origin, auth, name, { error: msg }).catch(() => {});
    await finish("Failed", { failed: 1 });
    return { failed: 1 };
  }
}

/* the phone's reply, the same shape as right after a read (read-file) */
function replyOf(read, kept) {
  const v = kept && typeof kept === "object" ? kept : {};
  const x = { state: v.state || "", why: v.why || "", redo: v.unclear === "redo" && v.state === "clerk" ? 1 : 0, ...(v.fields ? { fields: v.fields } : {}), ...(v.erp ? { erp: v.erp } : {}), ...(v.lock ? { lock: v.lock } : {}), ...(v.fp ? { fp: v.fp } : {}), ...(v.dup ? { dup: v.dup } : {}) };
  return read.readable ? { readable: true, ...x } : { readable: false, reason: read.reason, ...x };
}

/* THE TICK: one job waiting (or stalled) is run; finished jobs older than KEEP_DAYS are tidied away */
export async function runPending(origin, auth) {
  const stale = erpNow(new Date(Date.now() - STALE_MS));
  const tidy = erpNow(new Date(Date.now() - KEEP_DAYS * 86400000));
  /* 3 Dec 2026 · a prescription photo not sent yet (response "rx:<campaign>") keeps its read only in its job, until the rep
     sends it (survey_rx files it with the doctor's answer): kept as long as the phone keeps the photo (30 days) */
  const tidyRx = erpNow(new Date(Date.now() - RX_KEEP_DAYS * 86400000));
  for (const j of await listJobs(origin, auth, [["status", "in", ["Done", "Failed"]], ["modified", "<", tidy], ["response", "not like", "rx:%"]], 20).catch(() => [])) {
    await rest(origin, auth, "DELETE", `${JOB}/${encodeURIComponent(j.name)}`).catch(() => {});
  }
  for (const j of await listJobs(origin, auth, [["status", "in", ["Done", "Failed"]], ["modified", "<", tidyRx], ["response", "like", "rx:%"]], 20).catch(() => [])) {
    await rest(origin, auth, "DELETE", `${JOB}/${encodeURIComponent(j.name)}`).catch(() => {});
  }
  const waiting = await listJobs(origin, auth, [["status", "=", "Queued"], ["tries", "<", MAX_TRIES + 1]], 1).catch(() => []);
  const stalled = waiting.length ? [] : await listJobs(origin, auth, [["status", "=", "Reading"], ["heartbeat", "<", stale]], 1).catch(() => []);
  const next = waiting[0] || stalled[0];
  if (!next) return { ran: 0 };
  const out = await runJob(origin, auth, next.name);
  return { ran: 1, job: next.name, ...out };
}

/* START: the job for a file just uploaded (the response and the file are checked to be the rep's by the ERP) */
export async function startJob(origin, auth, { response, question, fileUrl, fileName, fileDoc, again = false, user, text, pages, userAuth }) {
  if (!/\.(pdf|jpe?g|png|webp|gif|heic|heif|tiff?|bmp|xlsx|xls|csv)$/i.test(fileUrl)) return { skipped: "not a file the AI reads" };
  /* asked again because the first answer never came: the check already made for this upload, not a second one */
  if (again && fileDoc) {
    const had = await listJobs(origin, auth, [["file_doc", "=", String(fileDoc).slice(0, 140)], ["user", "=", user], ["response", "=", response]], 1).catch(() => []);
    if (had?.length) return { job: had[0].name };
  }
  const base = { response, question, file_url: fileUrl, user };
  const info = await erpCall(origin, auth, "survey_ai_read", { ...base, step: "schema" });
  if (!info || info.skip || !info.schema) return { skipped: "no AI on this question" };
  let parts = null;
  if (/\.pdf$/i.test(fileUrl)) {
    if (text && text.trim()) parts = textParts(text.trim());
    else if (pages && pages.length) {
      parts = [];
      for (let i = 0; i < Math.min(pages.length, MAX_PARTS); i += 1) {
        const jpeg = await toJpeg(Buffer.from(await pages[i].arrayBuffer()));
        const up = await uploadTemp(origin, auth, `ai-page-${Date.now()}-${i + 1}.jpg`, jpeg);
        parts.push({ img: up.url, doc: up.doc });
      }
    } else return { skipped: "no text or pages in this PDF" };
  } else if (userAuth && /\.(jpe?g|png|webp|gif|heic|heif|tiff?|bmp|xlsx|xls|csv)$/i.test(fileUrl)) {
    /* 29 Nov 2026 · a photo or a sheet is read now, as the rep (a private file not yet attached to anything opens only
       for whoever uploaded it — the app's own account got HTTP 403 later): a photo is kept as a temporary picture of
       the app's own, a sheet as its text; both go when the check ends */
    const bytes = await fetchFile(origin, userAuth, fileUrl);
    if (/\.(xlsx|xls|csv)$/i.test(fileUrl)) parts = (await sheetParts(bytes, fileUrl)).map((p) => ({ text: p.text, sheet: true }));
    else {
      const up = await uploadTemp(origin, auth, `ai-photo-${Date.now()}.jpg`, await toJpeg(bytes));
      parts = [{ img: up.url, doc: up.doc }];
    }
  }
  const job = await rest(origin, auth, "POST", JOB, {
    response,
    question,
    user,
    file_url: fileUrl,
    file_name: fileName || fileUrl.split("/").pop(),
    ...(fileDoc ? { file_doc: String(fileDoc).slice(0, 140) } : {}),
    status: "Queued",
    tries: 0,
    parts_total: parts ? parts.length : 1,
    parts_done: 0,
    ...(parts ? { parts: JSON.stringify(parts) } : {}),
    ...(/^rx:/.test(response) ? { photo_print: JSON.stringify({ v: 2 }) } : {}),
  });
  return { job: job.name };
}

/* for the phone: where the check is */
export function statusOf(job) {
  let result = null;
  try {
    result = job.result ? JSON.parse(job.result) : null;
  } catch {
    result = null;
  }
  const t0 = erpTime(job.started);
  const beat = erpTime(job.heartbeat);
  /* what the parts read so far found: the first values of the heading, and how many lines */
  let found = null;
  if (!result) {
    try {
      const parts = JSON.parse(job.results || "[]");
      const head = {};
      let lines = 0;
      for (const r of Array.isArray(parts) ? parts : []) {
        const f = r && r.fields && typeof r.fields === "object" ? r.fields : null;
        if (!f) continue;
        for (const [k, v] of Object.entries(f)) {
          if (Array.isArray(v)) lines += v.length;
          else if (!/^check_|^_|summary|parts_failed/.test(k) && v != null && String(v).trim() && !(k in head) && Object.keys(head).length < 3) head[k] = String(v).slice(0, 80);
        }
      }
      if (Object.keys(head).length || lines) found = { head, lines };
    } catch {
      found = null;
    }
  }
  /* what is being read, so the phone paces its bar (a PDF's text or a sheet takes far longer than a photo) */
  let kind = /\.(xlsx|xls|csv|pdf)$/i.test(String(job.file_url || "")) ? "text" : "image";
  try {
    const ps = JSON.parse(job.parts || "[]");
    if (Array.isArray(ps) && ps.length) kind = ps.some((x) => x && x.text) ? "text" : "image";
  } catch {
    /* as guessed from the file's name */
  }
  return {
    kind,
    ...(job.stage ? { stage: job.stage } : {}),
    ...(found ? { found } : {}),
    ...(beat ? { beat_age: Math.max(0, Math.round((Date.now() - beat) / 1000)) } : {}),
    job: job.name,
    status: job.status,
    parts_total: Number(job.parts_total) || 0,
    parts_done: Number(job.parts_done) || 0,
    ...(t0 ? { elapsed: Math.max(0, Math.round((Date.now() - t0) / 1000)) } : {}),
    ...(result ? { result } : {}),
  };
}

export { readFile };
