// lib/rxDupCheck.js
//
// 15 Dec 2026 · THE DUPLICATE CHECK OF A PRESCRIPTION PHOTO, on the app server: the photo against every prescription
// already sent (by anyone), then — on the phone — against the ones waiting there.
// 16 Dec 2026 (user: "I need it for the other surveys also") · IN EVERY PRESCRIPTIONS SURVEY: its own survey first, then the
// others (one paper can carry the medicines of two surveys: the rep reports it, Survey Center sees both and can let it in).
// The others can be many: after the read, the ones the words point at (the doctor, the day, the patient) are looked at.
//
//   · each prescription sent keeps its fingerprint on its own record (Survey.photo_print: the map of its writing and what
//     the AI read for comparing). One sent without it gets it here, once, from its photo.
//   · sentLook()   the pictures: all of them looked at quickly, the likeliest laid on properly. Runs while the AI reads
//   · sentAnswer() the pictures and the words together (lib/rxDup.js), and the AI's closer look where they ask for it
//   · twinAnswer() two photos on one phone, neither sent yet
//
// Server only.

import { compare, compareClose, makeMap, openMap, rough } from "./rxPicture";
import { SAME, decide, wordScore, words } from "./rxDup";

const breathe = () => new Promise((r) => setImmediate(r));
const parse = (t) => {
  try {
    return typeof t === "string" ? JSON.parse(t || "null") : t || null;
  } catch {
    return null;
  }
};

/* the fingerprints already fetched, by record and photo (the text only: 30 KB each) */
const kept = new Map();
const keep = (k, v) => {
  kept.delete(k);
  kept.set(k, v);
  while (kept.size > 600) kept.delete(kept.keys().next().value);
};

/* what is compared of a photo's read, from its AI check's result (fields + fp) */
export const readWords = (r) => {
  const f = r?.fields || {};
  return { doctors: [f.doctor_name, f.doctor_name_printed], dates: [f.date], line: f.product_line, dose: f.dose, duration: f.duration, patient: r?.fp?.patient || "", meds: r?.fp?.meds || [] };
};
/* the same of one sent: its record, and what its own AI check read (a date someone corrected, or not: either may meet) */
const sentWords = (row, p) => ({
  doctors: [row.doctor_read, row.record_name],
  dates: [row.rx_date, row.date_as_read, p?.date],
  line: row.product_line,
  dose: row.dose,
  duration: row.duration,
  patient: row.patient_hash || "",
  meds: p?.meds || [],
});

/* erp: { sent(after) -> rows, prints(names) -> { name: text }, keep({ name: text }), file(url) -> bytes, job(name) -> job }
   -> [{ row, print }]: print is undefined until it is asked for (withPrints) */
export async function loadSent(erp, after = "") {
  return ((await erp.sent(after)) || []).filter((r) => r && r.name && r.photo).map((row) => ({ row, print: undefined }));
}
const here = (s) => !s.row.other;
const idOf = (key, r) => `${key}|${r.name}|${r.photo}`;

/* their fingerprints: kept here, else from the records; one sent without it gets it now, from its photo, and keeps it */
export async function withPrints(erp, key, list) {
  const todo = list.filter((s) => s.print === undefined);
  const need = todo.filter((s) => !kept.has(idOf(key, s.row)) && s.row.has_print);
  for (let i = 0; i < need.length; i += 40) {
    const got = (await erp.prints(need.slice(i, i + 40).map((s) => s.row.name))) || {};
    for (const s of need.slice(i, i + 40)) if (parse(got[s.row.name])?.map) keep(idOf(key, s.row), got[s.row.name]);
  }
  const bare = todo.filter((s) => !kept.has(idOf(key, s.row))).slice(0, 60);
  for (let i = 0; i < bare.length; i += 4) {
    const made = {};
    await Promise.all(
      bare.slice(i, i + 4).map(async ({ row }) => {
        try {
          const map = await makeMap(await erp.file(row.photo));
          const j = row.ai_job ? parse((await erp.job(row.ai_job).catch(() => null))?.result) : null;
          made[row.name] = JSON.stringify({ v: 2, map, date: String(j?.fields?.date || "").slice(0, 40), meds: Array.isArray(j?.fp?.meds) ? j.fp.meds.slice(0, 20) : [] });
          keep(idOf(key, row), made[row.name]);
        } catch {
          /* its photo can't be opened: it is compared by its words only */
        }
      }),
    );
    if (Object.keys(made).length) await erp.keep(made).catch(() => {});
  }
  for (const s of todo) s.print = parse(kept.get(idOf(key, s.row))) || null;
  return list;
}

/* THE PICTURES: these looked at quickly, the likeliest laid on properly. look.like: name -> 0…1; look.seen: looked at */
async function lookAt(list, look, ms, most = 5) {
  const end = Date.now() + ms;
  const quick = [];
  for (const s of list) {
    if (Date.now() > end) break;
    look.seen.add(s.row.name);
    const o = s.print?.map ? openMap(s.print.map, true) : null;
    if (o) quick.push([rough(o, look.small), s]);
    await breathe();
  }
  quick.sort((a, b) => b[0] - a[0]);
  for (const [r, s] of quick.slice(0, most)) {
    if (r < 0.5 || Date.now() > end) break;
    const v = await near(s, look);
    look.like.set(s.row.name, v);
    await breathe();
    if (v >= SAME) break;
  }
}
async function near(s, { me, bytes }) {
  const o = s.print?.map ? openMap(s.print.map) : null;
  if (!o) return null;
  return (bytes ? await compareClose(o, me, bytes) : compare(o, me)).like;
}

/* while the AI reads: its own survey's, then the latest of the others. bytes: the photo itself when at hand (a paper small
   in a screenshot is then looked at from close by) */
const LATEST = 40;
export async function sentLook(erp, key, sent, map, bytes = null, ms = 12000) {
  const me = openMap(map);
  const look = { me, small: me ? openMap(map, true) : null, bytes, like: new Map(), seen: new Set() };
  if (!me) return look;
  const end = Date.now() + ms;
  for (const part of [sent.filter(here), sent.filter((s) => !here(s)).slice(0, LATEST)]) {
    if (!part.length || Date.now() > end) continue;
    await withPrints(erp, key, part);
    await lookAt(part, look, end - Date.now());
  }
  return look;
}

/* THE ANSWER: { how, of, doctor, at, block: 1, survey?, survey_title? } or null — its own survey first. ask(row) -> "same" |
   "different" | "unsure" (throws: no answer); null: the AI can't be asked here */
export async function sentAnswer(erp, key, sent, look, read, ask = null) {
  const mine = readWords(read);
  let asked = 0;
  for (const own of [true, false]) {
    let list = sent.filter((s) => here(s) === own);
    if (!list.length) continue;
    if (!own) {
      /* the others: the words say which are worth a look (the first LATEST had theirs already) */
      const w0 = (s) => words(mine, sentWords(s.row, s.print));
      const more = list.filter((s) => !look.seen.has(s.row.name)).map((s) => [w0(s), s]).filter(([w]) => w.doctor === 1 || (w.patient === 1 && w.day !== -1)).sort((a, b) => wordScore(b[0]) - wordScore(a[0])).slice(0, LATEST).map(([, s]) => s);
      if (more.length) {
        await withPrints(erp, key, more);
        if (look.me) await lookAt(more, look, 8000);
      }
      list = list.filter((s) => look.seen.has(s.row.name) || more.includes(s));
      await withPrints(erp, key, list);
    } else await withPrints(erp, key, list);
    const all = list.map((s) => ({ ...s, w: words(mine, sentWords(s.row, s.print)) })).sort((a, b) => (look.like.get(b.row.name) || 0) - (look.like.get(a.row.name) || 0) || wordScore(b.w) - wordScore(a.w));
    /* the words point at some the quick look passed over: those are laid on properly too */
    for (const s of all.filter((x) => x.w.doctor === 1 && (x.w.day === 1 || x.w.patient === 1) && !look.like.has(x.row.name)).slice(0, 6)) {
      look.like.set(s.row.name, look.me ? await near(s, look) : null);
      await breathe();
    }
    const hit = (s, how) => ({
      how,
      of: s.row.name,
      doctor: s.row.record_name || "",
      at: String(s.row.sent_on || "").slice(0, 10),
      block: 1,
      ...(look.like.get(s.row.name) ? { like: look.like.get(s.row.name) } : {}),
      ...(own ? {} : { survey: s.row.survey || "", survey_title: s.row.survey_title || "another survey" }),
    });
    const closer = [];
    for (const s of all) {
      const like = look.like.has(s.row.name) ? look.like.get(s.row.name) : null;
      const d = decide({ like, w: s.w });
      if (d.dup) return hit(s, d.how);
      if (d.ask) closer.push([(like || 0) + (s.w.strong ? 0.5 : 0), s, like]);
    }
    closer.sort((a, b) => b[0] - a[0]);
    for (const [i, [, s, like]] of closer.slice(0, 4).entries()) {
      const can = ask && i < 2 && asked < 3;
      if (can) asked += 1;
      const ai = can ? await Promise.resolve(ask(s.row)).catch(() => "none") : "none";
      const d = decide({ like, w: s.w, ai });
      if (d.dup) return { ...hit(s, d.how), ...(ai !== "none" ? { ai } : {}) };
    }
  }
  return null;
}

/* two photos on one phone (neither sent): each { map, read } -> how, or "" */
export function twinAnswer(a, b) {
  const x = openMap(a.map);
  const y = openMap(b.map);
  const d = decide({ like: x && y ? compare(x, y).like : null, w: words(readWords(a.read), readWords(b.read)), ai: "none" });
  return d.dup ? d.how : "";
}
