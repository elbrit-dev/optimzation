// lib/rxDupCheck.js
//
// 15 Dec 2026 · THE DUPLICATE CHECK OF A PRESCRIPTION PHOTO, on the app server: the photo against every prescription
// already sent (by anyone), then — on the phone — against the ones waiting there.
// 16 Dec 2026 (user: "I need it for the other surveys also") · IN EVERY PRESCRIPTIONS SURVEY: its own survey first, then the
// others (one paper can carry the medicines of two surveys: the rep reports it, Survey Center sees both and can let it in).
// 16 Dec 2026, later (user: "they might crop out the doctor and choose another one") · EVERY ONE SENT IS COMPARED, whatever the
// words say: each keeps about 150 points of its writing (Survey.photo_points), and meeting two sets takes a millisecond. The
// likeliest are then laid on properly.
// 17 Dec 2026 (user: "it must handle 100,000 on its own") · a millisecond each is two minutes for 100,000, so ALL of them are first
// looked up by a short code (lib/rxKeys.js, Survey.photo_keys) held here in memory; the closest few hundred, the newest, and the
// ones whose words may agree are what is fetched and compared as before.
//
//   · allKeys()    the codes of every prescription sent, kept up to date: only what changed is fetched
//   · closest()    the ones worth comparing with this photo
//   · each prescription sent keeps its fingerprint on its own record (Survey.photo_print: the map of its writing and what
//     the AI read for comparing). One sent without it gets it here, once, from its photo.
//   · sentLook()   the pictures: all of them looked at quickly, the likeliest laid on properly. Runs while the AI reads
//   · sentAnswer() the pictures and the words together (lib/rxDup.js), and the AI's closer look where they ask for it
//   · twinAnswer() two photos on one phone, neither sent yet
//
// Server only.

import { compare, compareClose, dotsOf, layAt, mainAt, makeMap, openMap, rough } from "./rxPicture";
import { VER, meet, openPoints, pointsNow, pointsOf } from "./rxPoints";
import { NEAR, SURE, dayOf, decide, matchOf, pictureScore, wordScore, words } from "./rxDup";
import { KeyList, keysOf } from "./rxKeys";

const breathe = () => new Promise((r) => setImmediate(r));
const parse = (t) => {
  try {
    return typeof t === "string" ? JSON.parse(t || "null") : t || null;
  } catch {
    return null;
  }
};

/* the fingerprints already fetched, by record and photo: the maps (30 KB each), and the points (4 KB each) */
const store = (most) => {
  const m = new Map();
  return {
    has: (k) => m.has(k),
    get: (k) => m.get(k),
    set: (k, v) => {
      m.delete(k);
      m.set(k, v);
      while (m.size > most) m.delete(m.keys().next().value);
    },
  };
};
const kept = store(500);
const dots = store(2000);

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

/* erp: { sent(after | { names, latest, like } | { bare }) -> rows, prints(names) -> { name: text }, points(names) -> { name: text },
   keys({ start | after | names }) -> { rows, total, limit, mark, last, had }, keep({ name: { print, points, keys } }),
   file(url) -> bytes, job(name) -> job } -> [{ row, print, pts }] (both undefined until they are asked for) */
export async function loadSent(erp, which = "") {
  return ((await erp.sent(which)) || []).filter((r) => r && r.name && r.photo).map((row) => ({ row, print: undefined, pts: undefined }));
}
const here = (s) => !s.row.other;
const idOf = (key, r) => `${key}|${r.name}|${r.photo}`;

/* their maps: kept here, else from the records; one sent without it gets it now, from its photo, and keeps it */
export async function withPrints(erp, key, list) {
  const todo = list.filter((s) => s.print === undefined);
  const need = todo.filter((s) => !kept.has(idOf(key, s.row)) && s.row.has_print);
  for (let i = 0; i < need.length; i += 40) {
    const got = (await erp.prints(need.slice(i, i + 40).map((s) => s.row.name))) || {};
    for (const s of need.slice(i, i + 40)) if (parse(got[s.row.name])?.map) kept.set(idOf(key, s.row), got[s.row.name]);
  }
  const bare = todo.filter((s) => !kept.has(idOf(key, s.row))).slice(0, 60);
  for (let i = 0; i < bare.length; i += 4) {
    const made = {};
    await Promise.all(
      bare.slice(i, i + 4).map(async ({ row }) => {
        try {
          const map = await makeMap(await erp.file(row.photo));
          const j = row.ai_job ? parse((await erp.job(row.ai_job).catch(() => null))?.result) : null;
          const print = JSON.stringify({ v: 2, map, date: String(j?.fields?.date || "").slice(0, 40), meds: Array.isArray(j?.fp?.meds) ? j.fp.meds.slice(0, 20) : [] });
          const points = pointsOf(dotsOf(map));
          kept.set(idOf(key, row), print);
          dots.set(idOf(key, row), points);
          made[row.name] = { print, points };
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
/* their points: kept here, else from the records; one that has only its map gets them from it, and keeps them */
async function withPoints(erp, key, list) {
  const todo = list.filter((s) => s.pts === undefined);
  const need = todo.filter((s) => !dots.has(idOf(key, s.row)) && s.row.has_points);
  for (let i = 0; i < need.length; i += 400) {
    const got = (await erp.points(need.slice(i, i + 400).map((s) => s.row.name))) || {};
    for (const s of need.slice(i, i + 400)) if (String(got[s.row.name] || "").startsWith(VER)) dots.set(idOf(key, s.row), got[s.row.name]);
  }
  const bare = todo.filter((s) => !dots.has(idOf(key, s.row))).slice(0, 120);
  if (bare.length) {
    await withPrints(erp, key, bare);
    const made = {};
    for (const s of bare.filter((x) => x.print?.map && !dots.has(idOf(key, x.row)))) {
      const points = pointsOf(dotsOf(s.print.map));
      dots.set(idOf(key, s.row), points);
      made[s.row.name] = { points };
      await breathe();
    }
    if (Object.keys(made).length) await erp.keep(made).catch(() => {});
  }
  for (const s of todo) s.pts = openPoints(dots.get(idOf(key, s.row)));
  return list;
}

/* ---- 17 Dec 2026 · ALL THE PRESCRIPTIONS SENT, by their search code. One list for each ERP, filled once (about 1 KB each) and then
   only added to; every check asks for what changed since the last one */
const lists = new Map();
const empty = () => ({ list: new KeyList(), seen: new Set(), bare: new Set(), tried: new Set(), mark: "", busy: null });
function take(l, rows) {
  for (const [name, survey, text] of rows || []) {
    l.seen.add(name);
    if (l.list.put(name, survey, text)) l.bare.delete(name);
    else l.bare.add(name); /* (sent by an older app, or just now: no code yet) */
  }
}
async function fill(erp, l) {
  const first = await erp.keys({ start: 0 });
  if (!first) throw new Error("no list of the prescriptions sent");
  take(l, first.rows);
  const step = first.limit || 2000;
  const from = [];
  for (let i = step; i < (first.total || 0); i += step) from.push(i);
  /* four pages at a time */
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (from.length) take(l, (await erp.keys({ start: from.shift() }))?.rows);
    }),
  );
  l.mark = first.mark;
}
async function catchUp(erp, l) {
  let got = null;
  for (let start = 0; ; ) {
    const r = await erp.keys({ after: l.mark, start });
    if (!r) throw new Error("no list of the prescriptions sent");
    take(l, r.rows);
    got ||= r;
    start += (r.rows || []).length;
    if ((r.rows || []).length < (r.limit || 2000)) break;
  }
  l.mark = got.mark;
  return got;
}
/* -> { list, bare, last, had }: last, had = up to where it goes (the newest one sent, for the look just before sending) */
export async function allKeys(erp, key) {
  if (!lists.has(key)) lists.set(key, empty());
  const l = lists.get(key);
  /* (one at a time: two photos checked at once share the filling) */
  const was = l.busy;
  l.busy = (async () => {
    if (was) await was.catch(() => {});
    try {
      if (!l.mark) await fill(erp, l);
      let r = await catchUp(erp, l);
      if (l.seen.size < r.total) {
        /* one is missing here: all of them again */
        Object.assign(l, { ...empty(), busy: l.busy });
        await fill(erp, l);
        r = await catchUp(erp, l);
      }
      return { list: l.list, bare: l.bare, last: r.last || "", had: r.had || [] };
    } catch (e) {
      Object.assign(l, { ...empty(), busy: l.busy });
      throw e;
    }
  })();
  return l.busy;
}
/* the ones without a code get it now, from their points (or their photo), and keep it: the newest first, some at each check */
async function giveKeys(erp, key, l, most = 60) {
  const L = lists.get(key);
  const todo = [...l.bare].filter((n) => !L?.tried.has(n)).slice(-most);
  if (!todo.length) return;
  const now = (await erp.keys({ names: todo }))?.rows || [];
  if (L) take(L, now);
  const still = todo.filter((n) => l.bare.has(n));
  if (!still.length) return;
  if (L) for (const n of still) L.tried.add(n); /* (one that can't get a code is asked for once: it is compared by its words) */
  const rows = await loadSent(erp, { names: still });
  await withPoints(erp, key, rows);
  const made = {};
  for (const s of rows) {
    const keys = dots.has(idOf(key, s.row)) ? keysOf(s.pts) : "";
    if (!keys) continue; /* its photo can't be opened: by its words only */
    made[s.row.name] = { keys };
    if (L) {
      L.tried.delete(s.row.name);
      take(L, [[s.row.name, s.row.survey || "", keys]]);
    }
  }
  if (Object.keys(made).length) await erp.keep(made).catch(() => {});
}
/* after a send: this survey's that have no fingerprint or search code yet get both */
export async function giveCodes(erp, key) {
  const rows = (await loadSent(erp, { bare: 1 })).slice(0, 60);
  await withPrints(erp, key, rows);
  await withPoints(erp, key, rows);
  const made = {};
  for (const s of rows) if (dots.has(idOf(key, s.row))) made[s.row.name] = { keys: keysOf(s.pts) };
  if (Object.keys(made).length) await erp.keep(made).catch(() => {});
  return { sent: rows.length, with_code: Object.keys(made).length };
}
/* THE ONES WORTH COMPARING with this photo, out of all: -> { now, sent, upto } */
export async function closest(erp, key, campaign, map, bytes = null) {
  const [now, l] = await Promise.all([newPhoto(map, bytes), allKeys(erp, key)]);
  await giveKeys(erp, key, l).catch(() => {});
  const near = now ? await l.list.find(now.pts, { most: 500, survey: campaign, own: 100, breathe }) : [];
  const names = [...new Set([...near.map((x) => x.name), ...[...l.bare].slice(-200)])];
  return { now, sent: await loadSent(erp, { names, latest: 40 }), upto: { upto: l.last, had: l.had } };
}
/* and the ones its words may point at, now that it is read: dated on that day (whatever year it was read as), or of that patient */
async function byWords(erp, key, sent, look, read) {
  const w = readWords(read);
  const d = dayOf(w.dates[0]);
  const year = new Date().getFullYear();
  const two = (n) => String(n).padStart(2, "0");
  const dates = d ? Array.from({ length: 12 }, (_, i) => `${year + 1 - i}-${two(d.m)}-${two(d.d)}`).filter((x) => !Number.isNaN(Date.parse(x)) && new Date(`${x}T00:00:00Z`).getUTCDate() === d.d) : [];
  if (!dates.length && !w.patient) return sent;
  const have = new Set(sent.map((s) => s.row.name));
  const more = (await loadSent(erp, { names: [], like: { dates, read: w.dates[0] || "", patient: w.patient } })).filter((s) => {
    if (have.has(s.row.name)) return false;
    const x = words(w, sentWords(s.row, null));
    return x.doctor === 1 && (x.day === 1 || x.patient === 1);
  });
  if (more.length && look.now) {
    await withPoints(erp, key, more);
    for (const s of more) if (s.pts) look.met.set(s.row.name, meet(s.pts, look.now.pts));
  }
  return sent.concat(more);
}

/* THE NEW PHOTO, ready to compare. bytes: the photo itself when at hand (a paper small in a screenshot is then looked at from close
   by too) */
async function newPhoto(map, bytes) {
  const d = dotsOf(map);
  const me = openMap(map);
  if (!d || !me) return null;
  const maps = [{ m: d, s: 1, dx: 0, dy: 0 }];
  const part = bytes ? mainAt(me) : null;
  if (part) {
    const z = dotsOf(await makeMap(bytes, part).catch(() => ""));
    if (z) maps.push({ m: z, s: (part.w * d.w) / z.w, dx: part.x * d.w, dy: part.y * d.h });
  }
  return { me, bytes, maps, small: openMap(map, true), pts: pointsNow(maps) };
}
/* one sent one laid on it where their points say it is */
function layOn(sent, now, met) {
  const d = dotsOf(sent.print?.map);
  if (!d || !met?.H) return null;
  let best = null;
  for (const { m, s, dx, dy } of now.maps) {
    const H = met.H;
    const r = layAt(d, m, [H[0] / s, H[1] / s, (H[2] - dx) / s, H[3] / s, H[4] / s, (H[5] - dy) / s]);
    if (!best || r.like > best.like) best = r;
  }
  return { ...best, n: met.n, of: met.of };
}
/* the same without points (a print of hardly any writing, a paper tiny in a chat): looked for at every size and place */
async function lookFor(sent, now) {
  const o = sent.print?.map ? openMap(sent.print.map) : null;
  if (!o) return null;
  const r = now.bytes ? await compareClose(o, now.me, now.bytes) : compare(o, now.me);
  return { like: r.like, odd: 0.1, part: r.part, own: 0, n: 0, of: 0 };
}
const better = (a, b) => {
  if (!a || !b) return a || b;
  const [r, o] = pictureScore(a) >= pictureScore(b) ? [a, b] : [b, a];
  return r.n || !o.n ? r : { ...r, n: o.n, of: o.of }; /* (the points they meet in stay, whichever way found the better place) */
};

/* THE PICTURES, while the AI reads: every one sent by its points, the likeliest laid on; when none is clear, its own survey's and the
   latest are looked for the slower way too. look.pic: name -> { like, odd, part, own, n, of } */
export async function sentLook(erp, key, sent, map, bytes = null, { ms = 15000, ready = null } = {}) {
  const now = ready || (await newPhoto(map, bytes));
  const look = { now, pic: new Map(), met: new Map() };
  if (!now || !sent.length) return look;
  const end = Date.now() + ms;
  await withPoints(erp, key, sent);
  let i = 0;
  for (const s of sent) {
    if (s.pts) look.met.set(s.row.name, meet(s.pts, now.pts));
    i += 1;
    if (i % 40 === 0) await breathe();
    if (Date.now() > end) break;
  }
  const top = sent.filter((s) => (look.met.get(s.row.name)?.n || 0) >= 6).sort((a, b) => look.met.get(b.row.name).n - look.met.get(a.row.name).n).slice(0, 8);
  await withPrints(erp, key, top);
  let best = 0;
  for (const s of top) {
    if (Date.now() > end) break;
    const r = layOn(s, now, look.met.get(s.row.name));
    if (r) look.pic.set(s.row.name, r);
    best = Math.max(best, pictureScore(r) || 0);
    await breathe();
  }
  if (best < NEAR) {
    const rest = [...sent.filter(here), ...sent.filter((s) => !here(s))].slice(0, 40);
    await withPrints(erp, key, rest);
    const quick = [];
    for (const s of rest) {
      if (Date.now() > end) break;
      const o = s.print?.map ? openMap(s.print.map, true) : null;
      if (o) quick.push([rough(o, now.small), s]);
      await breathe();
    }
    quick.sort((a, b) => b[0] - a[0]);
    for (const [v, s] of quick.slice(0, 4)) {
      if (v < 0.5 || Date.now() > end) break;
      const r = better(look.pic.get(s.row.name), await lookFor(s, now));
      if (r) look.pic.set(s.row.name, r);
      await breathe();
      if ((pictureScore(r) || 0) >= SURE) break;
    }
  }
  return look;
}

/* THE ANSWER: { how, of, doctor, at, block: 1, score, by, survey?, survey_title? } or null — its own survey first. ask(row) ->
   "same" | "different" | "unsure" (throws: no answer); null: the AI can't be asked here */
/* (look.near: the closest one that was looked at and is NOT one, kept with the check: so a miss can be explained later)
   some: sent is not all of them (closest): the ones its words point at are fetched too */
export async function sentAnswer(erp, key, sent0, look, read, ask = null, { some = false } = {}) {
  const sent = some ? await byWords(erp, key, sent0, look, read).catch(() => sent0) : sent0;
  const mine = readWords(read);
  const found = read?.fields?.check_product === true;
  let asked = 0;
  for (const own of [true, false]) {
    let list = sent.filter((s) => here(s) === own);
    if (!list.length) continue;
    /* the ones the picture found, and the ones the words point at */
    const w0 = new Map(list.map((s) => [s.row.name, words(mine, sentWords(s.row, s.print))]));
    const told = list.filter((s) => !look.pic.has(s.row.name) && w0.get(s.row.name).doctor === 1 && (w0.get(s.row.name).day === 1 || w0.get(s.row.name).patient === 1)).sort((a, b) => wordScore(w0.get(b.row.name)) - wordScore(w0.get(a.row.name))).slice(0, 6);
    list = list.filter((s) => look.pic.has(s.row.name)).concat(told);
    await withPrints(erp, key, list);
    for (const s of told) {
      const r = look.now ? better(layOn(s, look.now, look.met.get(s.row.name)), await lookFor(s, look.now)) : null;
      look.pic.set(s.row.name, r);
      await breathe();
    }
    const all = list.map((s) => ({ ...s, w: words(mine, sentWords(s.row, s.print)), pic: look.pic.get(s.row.name) || null })).sort((a, b) => (pictureScore(b.pic) || 0) - (pictureScore(a.pic) || 0) || wordScore(b.w) - wordScore(a.w));
    const hit = (s, how, ai) => ({
      how,
      of: s.row.name,
      doctor: s.row.record_name || "",
      at: String(s.row.sent_on || "").slice(0, 10),
      block: 1,
      ...matchOf({ pic: s.pic, w: s.w, ai, found }),
      ...(own ? {} : { survey: s.row.survey || "", survey_title: s.row.survey_title || "another survey" }),
    });
    const closer = [];
    for (const s of all) {
      const d = decide({ pic: s.pic, w: s.w, found });
      if (d.dup) return hit(s, d.how);
      if (d.ask) closer.push([(pictureScore(s.pic) || 0) + (s.w.strong ? 0.5 : 0) + (s.pic?.n || 0) / 200, s]);
    }
    closer.sort((a, b) => b[0] - a[0]);
    for (const [i, [, s]] of closer.slice(0, 4).entries()) {
      const can = ask && i < 2 && asked < 3;
      if (can) asked += 1;
      const ai = can ? await Promise.resolve(ask(s.row)).catch(() => "none") : "none";
      const d = decide({ pic: s.pic, w: s.w, ai, found });
      if (d.dup) return hit(s, d.how, ai);
      if (!look.near) look.near = { of: s.row.name, points: s.pic?.n || 0, alike: Math.round((pictureScore(s.pic) || 0) * 100), ai: can ? ai : "not asked" };
    }
  }
  return null;
}

/* two photos on one phone (neither sent): each { map, read } -> how, or "" */
export async function twinAnswer(a, b) {
  const now = await newPhoto(a.map, null);
  const s = { print: { map: b.map } };
  const pts = b.map ? openPoints(pointsOf(dotsOf(b.map))) : null;
  const pic = now ? better(pts ? layOn(s, now, meet(pts, now.pts)) : null, await lookFor(s, now)) : null;
  const d = decide({ pic, w: words(readWords(a.read), readWords(b.read)), ai: "none", found: a.read?.fields?.check_product === true });
  return d.dup ? d.how : "";
}
