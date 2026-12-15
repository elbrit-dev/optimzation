// lib/rxDupCheck.js
//
// 15 Dec 2026 · THE DUPLICATE CHECK OF A PRESCRIPTION PHOTO, on the app server: the photo against every prescription
// already sent in its survey (by anyone), then — on the phone — against the ones waiting there.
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

/* erp: { sent(after) -> rows, prints(names) -> { name: text }, keep({ name: text }), file(url) -> bytes, job(name) -> job } */
export async function loadSent(erp, key, after = "") {
  const rows = ((await erp.sent(after)) || []).filter((r) => r && r.name && r.photo);
  const id = (r) => `${key}|${r.name}|${r.photo}`;
  const need = rows.filter((r) => !kept.has(id(r)) && r.has_print);
  for (let i = 0; i < need.length; i += 40) {
    const got = (await erp.prints(need.slice(i, i + 40).map((r) => r.name))) || {};
    for (const r of need.slice(i, i + 40)) if (parse(got[r.name])?.map) keep(id(r), got[r.name]);
  }
  /* the ones sent without a fingerprint: made from the photo, and kept on the record */
  const bare = rows.filter((r) => !kept.has(id(r))).slice(0, 60);
  for (let i = 0; i < bare.length; i += 4) {
    const made = {};
    await Promise.all(
      bare.slice(i, i + 4).map(async (r) => {
        try {
          const map = await makeMap(await erp.file(r.photo));
          const j = r.ai_job ? parse((await erp.job(r.ai_job).catch(() => null))?.result) : null;
          made[r.name] = JSON.stringify({ v: 2, map, date: String(j?.fields?.date || "").slice(0, 40), meds: Array.isArray(j?.fp?.meds) ? j.fp.meds.slice(0, 20) : [] });
          keep(id(r), made[r.name]);
        } catch {
          /* its photo can't be opened: it is compared by its words only */
        }
      }),
    );
    if (Object.keys(made).length) await erp.keep(made).catch(() => {});
  }
  return rows.map((r) => ({ row: r, print: parse(kept.get(id(r))) }));
}

/* THE PICTURES: every one sent looked at quickly, the likeliest five laid on properly. bytes: the photo itself when at hand
   (a paper small in a screenshot is then looked at from close by) */
export async function sentLook(sent, map, bytes = null, ms = 12000) {
  const end = Date.now() + ms;
  const like = new Map();
  const me = openMap(map);
  if (!me) return { me: null, like, bytes };
  const small = openMap(map, true);
  const quick = [];
  for (const s of sent) {
    if (Date.now() > end) break;
    const o = s.print?.map ? openMap(s.print.map, true) : null;
    if (o) quick.push([rough(o, small), s]);
    await breathe();
  }
  quick.sort((a, b) => b[0] - a[0]);
  for (const [r, s] of quick.slice(0, 5)) {
    if (r < 0.5 || Date.now() > end) break;
    const v = await near(s, { me, bytes });
    like.set(s.row.name, v);
    await breathe();
    if (v >= SAME) break;
  }
  return { me, like, bytes };
}
async function near(s, { me, bytes }) {
  const o = s.print?.map ? openMap(s.print.map) : null;
  if (!o) return null;
  return (bytes ? await compareClose(o, me, bytes) : compare(o, me)).like;
}

/* THE ANSWER: { how, of, doctor, at, block: 1 } or null. ask(row) -> "same" | "different" | "unsure" (throws: no answer);
   null: the AI can't be asked here */
export async function sentAnswer(sent, look, read, ask = null) {
  const mine = readWords(read);
  const list = sent.map((s) => ({ ...s, w: words(mine, sentWords(s.row, s.print)) })).sort((a, b) => (look.like.get(b.row.name) || 0) - (look.like.get(a.row.name) || 0) || wordScore(b.w) - wordScore(a.w));
  /* the words point at some the quick look passed over: those are laid on properly too */
  for (const s of list.filter((x) => x.w.doctor === 1 && (x.w.day === 1 || x.w.patient === 1) && !look.like.has(x.row.name)).slice(0, 6)) {
    look.like.set(s.row.name, look.me ? await near(s, look) : null);
    await breathe();
  }
  const hit = (s, how) => ({ how, of: s.row.name, doctor: s.row.record_name || "", at: String(s.row.sent_on || "").slice(0, 10), block: 1, ...(look.like.get(s.row.name) ? { like: look.like.get(s.row.name) } : {}) });
  const closer = [];
  for (const s of list) {
    const like = look.like.has(s.row.name) ? look.like.get(s.row.name) : null;
    const d = decide({ like, w: s.w });
    if (d.dup) return hit(s, d.how);
    if (d.ask) closer.push([(like || 0) + (s.w.strong ? 0.5 : 0), s, like]);
  }
  closer.sort((a, b) => b[0] - a[0]);
  for (const [i, [, s, like]] of closer.slice(0, 4).entries()) {
    const ai = ask && i < 2 ? await Promise.resolve(ask(s.row)).catch(() => "none") : "none";
    const d = decide({ like, w: s.w, ai });
    if (d.dup) return { ...hit(s, d.how), ...(ai !== "none" ? { ai } : {}) };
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
