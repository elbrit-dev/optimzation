// lib/rxDup.js
//
// 15 Dec 2026 (user: "save the fingerprint; uploaded again, whatever it is, it must say duplicate, and they can report
// it") · IS THIS PRESCRIPTION ALREADY HERE? The decision, from two things weighed together — never one alone:
//
//   the picture   like: 0…1 (lib/rxPicture.js): the same writing found in the other picture
//   the words     what the AI read on both: doctor, day and month, patient (a code), medicines (codes), the product's line
//
// The AI does not read the same paper the same way twice ("Naghiya" / "Nadhya", 2023 / 2018, 8 wks / 4 wks), so one
// difference never cancels a match: it only asks for a closer look. A closer look = both pictures shown to the AI.
//
//   like >= SAME (0.9)                                     duplicate (both the day AND the patient differ: a closer look)
//   like >= NEAR (0.75), the doctor and the day agree      duplicate (another patient read: a closer look)
//   like >= LOOK (0.68)                                    a closer look
//   the doctor, the day, and the line / medicines / patient agree, the picture doesn't tell (a retake)   a closer look
//   anything else                                          not a duplicate
// After the closer look: same -> duplicate · different -> not · can't tell -> duplicate (12 Dec: no "maybe": Report is the
// way) · the AI didn't answer -> what the picture and the words say by themselves.
//
// Pure: no fetching, nothing server-only (tested in lib/__tests__/rxDup.test.js).

export const SAME = 0.9;
export const NEAR = 0.75;
export const LOOK = 0.68;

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

/* like: 0…1, or null when the pictures were not compared. ai: undefined (not asked) | "same" | "different" | "unsure" |
   "none" (it didn't answer). -> { dup, how } | { ask: 1 } */
export function decide({ like = null, w, ai }) {
  const p = like ?? 0;
  const yes = (how) => ({ dup: true, how });
  const no = { dup: false, how: "" };
  const look = () => {
    if (ai === "same") return yes(p >= NEAR ? "same picture" : "same prescription");
    if (ai === "different") return no;
    if (ai === "unsure") return yes("same prescription");
    /* no answer: by themselves */
    if (p >= SAME) return yes("same picture");
    if (p >= NEAR && w.doctor !== -1 && w.day !== -1) return yes("same picture");
    if (w.strong && w.patient !== -1) return yes("same prescription");
    return no;
  };
  let close = false;
  if (p >= SAME) {
    if (!(w.day === -1 && w.patient === -1)) return yes("same picture");
    close = true;
  } else if (p >= NEAR && w.doctor === 1 && w.day === 1) {
    if (w.patient !== -1) return yes("same picture");
    close = true;
  } else if (p >= LOOK) close = true;
  /* a retake the picture can't follow; two patients whose pictures are nothing alike are two prescriptions */
  else if (w.strong && !(w.patient === -1 && like != null && p < 0.4)) close = true;
  if (!close) return no;
  return ai === undefined ? { ask: 1 } : look();
}
