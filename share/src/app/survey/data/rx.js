/* 3 Dec 2026 · PRESCRIPTIONS FOR A PRODUCT — the rep's side, as pure functions (no React, no fetching).
 *
 * Survey Center's template: the survey has one product the AI looks for (survey.rx = { product, label, nf_title,
 * nf_text, min }) and one locked question, the photo (RX_Q). The rep only takes photos. Each photo stays on this phone
 * until it is sent:
 *   what it is      this list, in localStorage, per signed-in person and survey (rxLoad / rxSave)
 *   the photo       IndexedDB (data/localFiles, key `rx|<campaign>|<id>`)
 *   what it shows   the AI check job on our server (survey_ai_read, response "rx:<campaign>"): the doctor's name, the
 *                   date, and whether the product is on it — nothing else is read
 *   the doctor      survey_rx match: the rep's mapped doctors only; the closest is the AI's pick
 * Send files it with that doctor's answer (survey_rx send); two photos for one doctor go into one answer.
 *
 * One photo: { id, at, key, name, size, type, temp, doc, job, step: upload | reading | done | failed | error, err,
 *              read: { readable, reason, state, why, fields }, match: { read, pick, fit, doctors, mine },
 *              doctor: { name, label, meta } | null, how: ai | rep, anyway: 0 | 1, redo: { response, doctor } | null } */

export const RX_Q = 'rx_photo';

const store = (user, campaign) => `elbrit.survey.rx.${user || 'anon'}.${campaign}`;
export function rxLoad(user, campaign) {
  try {
    const v = JSON.parse(window.localStorage.getItem(store(user, campaign)) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && x.id) : [];
  } catch {
    return [];
  }
}
export function rxSave(user, campaign, items) {
  try {
    window.localStorage.setItem(store(user, campaign), JSON.stringify(items || []));
  } catch {
    /* storage blocked (a private window): the list lasts while the page is open */
  }
}
export const rxFileKey = (campaign, id) => `rx|${campaign}|${id}`;

/* what the AI found on the photo: true (the product is on it), false (it isn't), null (couldn't tell) */
export function rxFound(it) {
  const f = it?.read?.fields;
  if (!f || typeof f !== 'object') return null;
  if (f.check_product === true) return true;
  if (f.check_product === false) return false;
  return null;
}
export const rxReadName = (it) => String(it?.read?.fields?.doctor_name ?? '').trim();
/* the date on it: the rep's when they changed it (7 Dec 2026; "-" = they cleared it), else what the AI read */
export const rxDate = (it) => (it?.date === '-' ? '' : String(it?.date || (it?.read?.fields?.date ?? '')).trim());
/* 7 Dec 2026 · a date as the AI wrote it ("28/11/2026", "28-11-26", "2026-11-28", "28 Nov 2026", "28-Nov-26") → yyyy-mm-dd
   for the date picker ('' when it can't tell); day first, as on Indian prescriptions */
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function rxIso(v) {
  const t = String(v ?? '').trim().toLowerCase();
  const y4 = (y) => (y.length === 2 ? `20${y}` : y);
  const ok = (y, m, d) => (+m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');
  let m = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(t);
  if (m) return ok(m[1], m[2], m[3]);
  m = /^(\d{1,2})[/.\s-](\d{1,2})[/.\s-](\d{2}|\d{4})$/.exec(t);
  if (m) return ok(y4(m[3]), m[2], m[1]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s/.-]*([a-z]{3})[a-z]*[\s/.,-]*(\d{2}|\d{4})$/.exec(t);
  if (m && MON3.includes(m[2])) return ok(y4(m[3]), MON3.indexOf(m[2]) + 1, m[1]);
  return '';
}
/* yyyy-mm-dd → dd/mm/yyyy (as the ERP keeps it) */
export const rxDmy = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
/* 5 Dec 2026 · HOW MANY of the product the prescription has (the AI counts it: tablets, capsules, sachets); the rep can
   change it — `it.qty` — and the approver too. null: not counted (not on it, or the AI couldn't tell) */
const posInt = (v) => {
  const n = Number(String(v ?? '').trim());
  return Number.isFinite(n) && n >= 0 && String(v ?? '').trim() !== '' ? Math.round(n) : null;
};
export const rxCountAi = (it) => posInt(it?.read?.fields?.count);
export const rxCount = (it) => (it?.qty != null && it.qty !== '' ? posInt(it.qty) : rxCountAi(it));
/* the photo couldn't be read at all (blurred, dark) or its check never finished */
export const rxUnread = (it) => it?.step === 'failed' || it?.read?.readable === false;

/* where a photo is:
     reading   being uploaded or read by the AI
     error     the upload failed (take it again)
     dup       read, and this survey already has it (the same file or the same picture, sent by anyone) — Remove it
               (11 Dec 2026; the ERP says so: read.dup = { how, of, doctor, at, block })
     notfound  read, and the product isn't on it (or it couldn't be read) — Retake, or Send anyway
     doctor    read, no doctor yet — choose one in the dropdown
     ready     a doctor, and the product on it (or sent anyway) */
export function rxState(it) {
  if (!it || it.step === 'upload' || it.step === 'reading') return 'reading';
  if (it.step === 'error') return 'error';
  if (it.read?.dup?.block) return 'dup';
  if (rxFound(it) !== true && !it.anyway) return 'notfound';
  if (!it.doctor) return 'doctor';
  return 'ready';
}
export const rxNeedsYou = (it) => ['error', 'dup', 'notfound', 'doctor'].includes(rxState(it));
/* 11 Dec 2026 · where a duplicate was sent: "Already sent for Dr Arun Kumar · 10 Dec" */
const MON_D = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function rxDupText(dup, lead = 'Already sent') {
  if (!dup) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dup.at || ''));
  const when = m ? `${Number(m[3])} ${MON_D[Number(m[2]) - 1]}` : '';
  return [lead + (dup.doctor ? ` for ${dup.doctor}` : ''), when].filter(Boolean).join(' · ');
}

/* a doctor's name for a circle: "Dr Sanjay Gupta" -> "SG" · "Sanjay" */
export const rxInitials = (label) => {
  const w = String(label ?? '')
    .replace(/^Dr\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!w.length) return '?';
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[w.length - 1][0]).toUpperCase();
};
/* a circle's short name: the first name, or the surname when the first word is only an initial ("Dr A K Gupta" → "Gupta") */
export const rxFirst = (label) => {
  const w = String(label ?? '')
    .replace(/^Dr\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!w.length) return '';
  return w[0].replace(/\./g, '').length <= 2 && w.length > 1 ? w[w.length - 1] : w[0];
};

/* the rep's sent prescriptions, one per photo, from survey_my_list's rows (each row = one doctor's answer).
   10 Dec 2026 · an answer the ERP sent to nobody (no approval on it: the survey's approval is off) is 'sent' — done,
   not waiting for anyone */
export function rxSent(rows) {
  const out = [];
  for (const r of rows ?? []) {
    const files = Array.isArray(r?.answers?.[RX_Q]) ? r.answers[RX_Q] : [];
    const ap = r.approval?.status || '';
    const status = r.returned
      ? 'returned'
      : ap === 'Approved'
        ? 'approved'
        : ap === 'Rejected'
          ? 'rejected'
          : r.state === 'done'
            ? ap
              ? 'waiting'
              : 'sent'
            : r.state === 'missed'
              ? 'missed'
              : 'waiting';
    if (!files.length && r.returned) {
      out.push({ key: `${r.response}|`, row: r, file: null, status });
      continue;
    }
    files.forEach((f, i) => {
      if (f && f.url) out.push({ key: `${r.response}|${f.url}|${i}`, row: r, file: f, status });
    });
  }
  return out;
}

/* the counts on top: every photo taken (sent or not), the doctors, and how many are in each state */
export function rxCounts(items, rows) {
  const c = { photos: 0, doctors: 0, ready: 0, need: 0, reading: 0, waiting: 0, approved: 0, done: 0, back: 0, rejected: 0, sent: 0 };
  const docs = new Set();
  for (const it of items ?? []) {
    c.photos += 1;
    const s = rxState(it);
    if (s === 'ready') c.ready += 1;
    else if (s === 'reading') c.reading += 1;
    else c.need += 1;
    if (it.doctor?.name) docs.add(it.doctor.name);
  }
  for (const p of rxSent(rows)) {
    if (p.file) c.photos += 1;
    if (p.row?.subject?.name) docs.add(p.row.subject.name);
    if (p.status === 'returned') {
      c.back += 1;
      continue;
    }
    if (!p.file) continue;
    c.sent += 1;
    if (p.status === 'approved') c.approved += 1;
    else if (p.status === 'rejected') c.rejected += 1;
    else if (p.status === 'sent') c.done += 1;
    else c.waiting += 1;
  }
  c.doctors = docs.size;
  return c;
}

/* the bar's parts, in order, with their colour and words */
export const RX_BAR = [
  ['approved', 'bg-approved-text', 'approved'],
  ['done', 'bg-approved-text', 'sent'],
  ['waiting', 'bg-brand-fill', 'waiting for manager'],
  ['ready', 'bg-[#95de64]', 'ready to send'],
  ['need', 'bg-[#d48806]', 'need you'],
  ['back', 'bg-danger-text', 'sent back'],
  ['rejected', 'bg-line-strong', 'rejected'],
  ['reading', 'bg-[#bfbfbf]', 'reading'],
];

/* the ready photos, one send per doctor */
export function rxGroups(items) {
  const by = new Map();
  for (const it of items ?? []) {
    if (rxState(it) !== 'ready') continue;
    const k = it.doctor.name;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(it);
  }
  return [...by.entries()].map(([doctor, list]) => ({ doctor, label: list[0].doctor.label, items: list }));
}

/* "28/11/2026 · sent today, 10:42" */
export function rxWhen(at, today) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(at || ''));
  if (!m) return '';
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  const t = m[4] ? `, ${m[4]}:${m[5]}` : '';
  if (today && d === today) return `sent today${t}`;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `sent ${Number(m[3])} ${MON[Number(m[2]) - 1]}${t}`;
}
