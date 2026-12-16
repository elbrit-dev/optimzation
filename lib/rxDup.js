// lib/rxDup.js
//
// 15 Dec 2026 (user: "save the fingerprint; uploaded again, whatever it is, it must say duplicate, and they can report
// it") · IS THIS PRESCRIPTION ALREADY HERE? The decision, from two things weighed together — never one alone:
//
//   the picture   its points met and the one laid on the other (lib/rxPoints.js, lib/rxPicture.js): how alike, and how much of
//                 the writing differs -> one number, pictureScore
//   the words     what the AI read on both: doctor, day and month, patient (a code), medicines (codes), the product's line
//
// The AI does not read the same paper the same way twice ("Naghiya" / "Nadhya", 2023 / 2018, 8 wks / 4 wks), so one
// difference never cancels a match: it only asks for a closer look. A closer look = both pictures shown to the AI.
//
//   picture >= SURE (0.95)                                   duplicate (both the day AND the patient differ, or only a part
//                                                            without the medicine: a closer look)
//   picture >= NEAR (0.75), the doctor and the day agree     duplicate (another patient read: a closer look)
//   picture >= LOOK (0.25), or a cut-out of the one sent     a closer look
//   the doctor, the day, and the line / medicines / patient agree, the picture doesn't tell (a retake)   a closer look
//   many points meet, and the doctor or the day can't be read while what can agrees (covered, cut, a scan)   a closer look
//   anything else                                            not a duplicate
// After the closer look: same -> duplicate · different -> not (but 65 strokes exactly on each other, written by hand: the same sheet
// with the date or a name changed) · can't tell -> duplicate (12 Dec: no "maybe": Report is the
// way) · the AI didn't answer -> what the picture and the words say by themselves.
//
// 16 Dec 2026 (user: "a probability check, like any fingerprint match report") · matchOf() gives the match in percent, with what
// it is made of. It is for the person who decides (Survey Center); it never decides by itself.
//
// Pure: no fetching, nothing server-only (tested in lib/__tests__/rxDup.test.js).

export const SURE = 0.95;
export const NEAR = 0.75;
export const LOOK = 0.25;
/* 16 Dec 2026 (the big test: the doctor covered with a paper and photographed again got through, 4 of 4) · this many points on one place,
   with nothing read that says otherwise: worth a closer look. Not by themselves: two of one clinic's printed form meet in up to 60.
   The day gone too: only the medicines speak, and a doctor gives many patients the same ones (a look-alike of 32 was called the same) */
export const MET = 30;
export const MET_BARE = 45;
const hidden = (pic, w) => {
  if (!pic || w.doctor === -1) return false;
  if (w.day === 1) return w.doctor === 0 && pic.n >= MET;
  return w.day === 0 && pic.n >= MET_BARE && (w.patient === 1 || w.meds === 1 || w.line === 1);
};

/* how alike the two pictures are, as one number 0…1. Fitted on 228 pairs of the same paper (the 9 prescriptions of the live
   survey and 5 printed ones, each copied 20 ways: screenshots, crops, turned, dark…) and 549 pairs of two different ones: at 0.95
   none of the different ones is over it. pic: { like, odd } (odd: how much of the writing differs; not measured: 0.1) */
export function pictureScore(pic) {
  if (!pic || pic.like == null) return null;
  const x = 0.623 + 1.793 * (pic.like - 0.8) * 10 - 0.686 * (Math.min(pic.odd ?? 0.1, 0.5) - 0.1) * 10;
  return 1 / (1 + Math.exp(-x));
}
/* 16 Dec 2026 (the big test: the date written over) · THE SAME SHEET, whatever was changed on it: so many strokes lie exactly on each
   other as no hand writes twice. None of 394 views of two different real ones, 287 of printed ones and 13 look-alikes made for it
   (the same doctor, day and medicines) is over it: they meet in 60 at most */
export const sameSheet = (pic) => Boolean(pic && pic.n >= 65 && pic.part >= 0.6 && (pictureScore(pic) || 0) >= LOOK);
/* the new photo is a part cut out of the one sent: nearly all its writing lies on it */
export const cutOut = (pic) => Boolean(pic && pic.like >= 0.7 && pic.own >= 0.9 && pic.part < 0.55 && pic.n >= 7);

const SKIP = new Set(["mbbs", "frcs", "frcp", "mrcp", "dgo", "dnb", "dch", "mch", "prof", "consultant", "physician", "surgeon", "general", "diabetologist", "cardiologist", "clinic", "hospital", "care", "centre", "center", "reg", "regd", "med", "diab", "card", "cardio", "dip", "gen"]);
const names = (...v) => [...new Set(v.flatMap((x) => String(x || "").toLowerCase().match(/[a-z]+/g) || []).filter((w) => w.length >= 3 && !SKIP.has(w)))];
const plain = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* letters apart (added, left out, changed), counted up to max + 1 */
export function apart(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.min(row[b.length], max + 1);
}
const nameLike = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && apart(a, b, a.length >= 8 ? 2 : 1) <= (a.length >= 8 ? 2 : 1));

/* "19/12/2023", "4-12-20", "2026-12-04", "14 Dec 26" -> { d, m, y } (day first, as here); null when it can't tell */
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function dayOf(v) {
  const t = String(v || "").toLowerCase();
  let m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(t);
  let o = m ? { d: +m[3], m: +m[2], y: +m[1] } : null;
  if (!o) {
    m = /(\d{1,2})\D+(\d{1,2})(?:\D+(\d{4}|\d{2}))?/.exec(t);
    if (m) o = { d: +m[1], m: +m[2], y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0 };
    const w = /(\d{1,2})\D*?([a-z]{3})[a-z]*\D*(\d{4}|\d{2})?/.exec(t);
    if (w && MON.includes(w[2])) o = { d: +w[1], m: MON.indexOf(w[2]) + 1, y: w[3] ? (w[3].length === 2 ? 2000 + +w[3] : +w[3]) : 0 };
  }
  return o && o.d >= 1 && o.d <= 31 && o.m >= 1 && o.m <= 12 ? o : null;
}

/* what the words say: each 1 agree · 0 can't tell · -1 differ. a, b: { doctors: [], dates: [], line, dose, duration,
   patient, meds: [] } */
export function words(a, b) {
  const A = names(...(a.doctors || []));
  const B = names(...(b.doctors || []));
  const doctor = A.length && B.length ? (A.some((x) => B.some((y) => nameLike(x, y))) ? 1 : -1) : 0;
  const da = (a.dates || []).map(dayOf).filter(Boolean);
  const db = (b.dates || []).map(dayOf).filter(Boolean);
  const day = da.length && db.length ? (da.some((x) => db.some((y) => x.d === y.d && x.m === y.m)) ? 1 : -1) : 0;
  const patient = a.patient && b.patient ? (a.patient === b.patient ? 1 : -1) : 0;
  const la = plain(a.line);
  const lb = plain(b.line);
  const noNum = (s) => s.replace(/[0-9]/g, "");
  const line = la && lb ? (la === lb || (noNum(la).length >= 8 && apart(noNum(la), noNum(lb), 3) <= 3) || (plain(a.dose) && plain(a.dose) === plain(b.dose) && plain(a.duration) && plain(a.duration) === plain(b.duration)) ? 1 : -1) : 0;
  const ma = a.meds || [];
  const mb = b.meds || [];
  const both = ma.filter((x) => mb.includes(x)).length;
  /* (the product itself is on all of them: at least one more) */
  const meds = ma.length > 1 && mb.length > 1 ? (both >= 2 && both * 2 >= Math.min(ma.length, mb.length) ? 1 : -1) : 0;
  return { doctor, day, patient, line, meds, strong: doctor === 1 && day === 1 && (patient === 1 || line === 1 || meds === 1) };
}
/* to compare the likeliest first */
export const wordScore = (w) => 3 * w.doctor + 3 * w.day + 2 * w.patient + w.meds + w.line;

/* pic: { like, odd, part, own, n } or null (the pictures were not compared). ai: undefined (not asked) | "same" | "different" |
   "typed" (different, printed by a computer) | "unsure" | "none" (it didn't answer). found: the survey's medicine is on the new photo. -> { dup, how } | { ask: 1 } */
export function decide({ pic = null, w, ai, found = false }) {
  const p = pictureScore(pic);
  const s = p ?? 0;
  const cut = cutOut(pic);
  const head = Boolean(pic && pic.part < 0.55 && !found); /* a part without the medicine can be the letterhead alone: the same on all of a clinic's */
  const yes = (how) => ({ dup: true, how });
  const no = { dup: false, how: "" };
  let close = false;
  if (s >= SURE) {
    if (!head && !(w.day === -1 && w.patient === -1)) return yes("same picture");
    close = true;
  } else if (s >= NEAR && w.doctor === 1 && w.day === 1) {
    if (w.patient !== -1) return yes("same picture");
    close = true;
  } else if (s >= LOOK || cut || hidden(pic, w)) close = true;
  /* a retake the picture can't follow; two patients whose pictures are nothing alike are two prescriptions */
  else if (w.strong && !(w.patient === -1 && p != null && s < 0.02 && pic.n < 12)) close = true;
  if (!close) return no;
  if (ai === undefined) return { ask: 1 };
  if (ai === "same") return yes(s >= NEAR || cut ? "same picture" : "same prescription");
  if (ai === "typed") return no;
  const twoDiffer = w.day === -1 && w.patient === -1; /* another day AND another patient: then the AI's word stands */
  if (ai === "different") return sameSheet(pic) && !head && !twoDiffer ? yes("same picture") : no;
  if (ai === "unsure") return yes("same prescription");
  /* no answer: by themselves */
  if (s >= SURE && !head) return yes("same picture");
  if (sameSheet(pic) && !head && !twoDiffer) return yes("same picture");
  if (s >= NEAR && !head && w.doctor !== -1 && w.day !== -1) return yes("same picture");
  if (cut && found && pic.like >= 0.78 && pic.own >= 0.95 && w.doctor !== -1 && w.day !== -1) return yes("same picture");
  if (w.strong && w.patient !== -1) return yes("same prescription");
  return no;
}

/* THE MATCH, IN PERCENT, and what it is made of: { score, by: { points: [met, of], part, doctor, day, patient, meds, ai } }. The
   picture counts most; each word that agrees or differs moves it a little; the AI's own look, a lot */
export function matchOf({ pic = null, w, ai, found = true }) {
  const p = pictureScore(pic);
  const c = Math.min(0.985, Math.max(0.02, p ?? 0.4));
  let x = Math.log(c / (1 - c));
  if (pic?.part < 0.55 && !found) x = Math.min(x, 0); /* (a letterhead alone says nothing) */
  else if (cutOut(pic)) x = Math.max(x, 0.4);
  const add = (v, up, down) => {
    x += v === 1 ? up : v === -1 ? -down : 0;
  };
  add(w.doctor, 0.5, 0.8);
  add(w.day, 0.8, 0.7);
  add(w.patient, 1.5, 0.4);
  add(w.meds, 0.6, 0.5);
  if (ai === "same") x += 3;
  if (ai === "different" && !sameSheet(pic)) x -= 3.5;
  const by = { doctor: w.doctor, day: w.day, patient: w.patient, meds: w.meds };
  if (pic?.n) by.points = [pic.n, pic.of || pic.n];
  if (pic?.part) by.part = pic.part;
  if (ai && ai !== "none" && !(ai === "different" && sameSheet(pic))) by.ai = ai;
  return { score: Math.min(99, Math.max(1, Math.round(100 / (1 + Math.exp(-x))))), by };
}
