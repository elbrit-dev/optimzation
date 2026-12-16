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
/* 16 Dec 2026 (user: "the not sent one, fix it") · the photos taken off this phone, until the ERP knows (their managers
   still saw them as "not sent"): no signal, or the AI still reading one → asked again when the survey is opened */
const goneKey = (user, campaign) => `${store(user, campaign)}.gone`;
export function rxGoneList(user, campaign) {
  try {
    const v = JSON.parse(window.localStorage.getItem(goneKey(user, campaign)) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [];
  } catch {
    return [];
  }
}
export function rxGoneSave(user, campaign, jobs) {
  try {
    if (jobs.length) window.localStorage.setItem(goneKey(user, campaign), JSON.stringify([...new Set(jobs)].slice(-100)));
    else window.localStorage.removeItem(goneKey(user, campaign));
  } catch {
    /* storage blocked: the photo is off this phone; only its number stays until it is tidied away */
  }
}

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
/* 12 Dec 2026 (user: "flag it — Blurred, AI generated, duplicate and more; they remove, retake or report"). What
   STOPS a photo, one of: Survey Center said it is not allowed (its report) · a duplicate · a flag the AI raised on the
   photo itself (AI generated, a photo of a screen, cut off, not a prescription, blurred / can't be read). A stopped
   photo can't be sent: Remove, Retake or Report. Allowed by Survey Center: nothing stops it. */
const FLAG_SAY = {
  ai_generated: 'It looks made by AI, not a photo of a real prescription.',
  screen_photo: 'It’s a photo of a screen. Take the paper prescription.',
  not_prescription: 'This doesn’t look like a prescription.',
  cut_off: 'Part of it is cut off. Retake it with the whole page in the frame.',
  blurred: 'Too blurred to read. Retake it in good light, flat and close.',
  unreadable: 'It can’t be read. Retake it in good light, flat and close.',
};
export function rxFlags(it) {
  const r = it?.read;
  if (!r || it?.claim?.status === 'allowed' || r.flags_cleared) return [];
  /* 14 Dec 2026 (user: "AI generated: flag it and send, don't block them"): not a stop (rxAiMade) */
  const out = (Array.isArray(r.flags) ? r.flags : []).filter((f) => f && f.code && f.code !== 'ai_generated').map((f) => ({ code: f.code, label: f.label || f.code }));
  if (r.readable === false && !out.some((f) => f.code === 'blurred' || f.code === 'unreadable'))
    out.push(/blur/i.test(r.reason || '') ? { code: 'blurred', label: 'Blurred' } : { code: 'unreadable', label: 'Can’t read' });
  return out;
}
/* 14 Dec 2026 · the AI thinks it may be made by AI: a warning only — it can be sent, and goes marked for the approver */
export const rxAiMade = (it) =>
  Boolean(it?.read && !it.read.flags_cleared && it?.claim?.status !== 'allowed' && (Array.isArray(it.read.flags) ? it.read.flags : []).some((f) => f && f.code === 'ai_generated'));
/* 16 Dec 2026 (user: "rejected, but it isn't taken out") · Survey Center said no: the photo leaves the phone, as an allowed one
   does. "Not on it" stays: the rep can still send that one, marked not found */
export const rxRefused = (it) => Boolean(it?.claim?.status === 'rejected' && it.claim.type !== 'notfound' && !it.sending && !it.ok);
export function rxStop(it) {
  if (!it || it.step !== 'done') return null;
  /* 13 Dec 2026 · Survey Center saying "not on it" doesn't stop it: the rep can still send it anyway (marked not found) */
  if (it.claim?.status === 'rejected' && it.claim.type !== 'notfound') return { kind: 'rejected', label: `Survey Center: ${it.claim.words || 'not allowed'}`, flag: 'Not allowed', say: it.claim.note ? `“${it.claim.note}” Remove it, or retake it.` : 'Remove it, or retake it.' };
  if (it.read?.dup?.block) return { kind: 'dup', label: rxDupText(it.read.dup), flag: 'Duplicate', say: '' };
  const f = rxFlags(it);
  if (f.length) return { kind: 'flag', label: f.map((x) => x.label).join(' · '), flag: f[0].label, codes: f.map((x) => x.code), say: FLAG_SAY[f[0].code] || 'Remove it, or retake it.' };
  return null;
}
export function rxState(it) {
  if (!it || it.step === 'upload' || it.step === 'reading') return 'reading';
  if (it.step === 'error') return 'error';
  if (rxStop(it)) return 'dup'; /* every stop shows as one ("dup" = stopped: Remove, Retake, Report) */
  if (rxFound(it) !== true && !it.anyway) return 'notfound';
  if (!it.doctor) return 'doctor';
  return 'ready';
}
export const rxNeedsYou = (it) => ['error', 'dup', 'notfound', 'doctor'].includes(rxState(it));
/* 11 Dec 2026 · where a duplicate was sent: "Already sent for Dr Arun Kumar · 10 Dec" */
const MON_D = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function rxDupText(dup, lead = 'Already sent') {
  if (!dup) return '';
  /* 12 Dec 2026 · two photos here, neither sent yet */
  if (dup.local) return /same (file|picture)/.test(dup.how || '') ? 'The same photo is here twice' : dup.block ? 'The same prescription is here twice' : 'Maybe the same as another photo here';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dup.at || ''));
  const when = m ? `${Number(m[3])} ${MON_D[Number(m[2]) - 1]}` : '';
  /* 16 Dec 2026 · sent in another survey: that is what the rep needs to know first */
  if (dup.survey_title) return [`${lead} in ${dup.survey_title}`, dup.doctor || '', when].filter(Boolean).join(' · ');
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


/* ---------------------------------------------------------------- the duplicate check on the phone
   12 Dec 2026 (user: two photos of one prescription taken together were both "Ready to send" — "patient name, doctor,
   medicine, everything should be checked; the fingerprint should be perfect"). The ERP checks a photo against the ones
   SENT; this checks the photos on the phone NOT SENT yet against each other, by the same rule (Survey - AI Read's
   rx_dup_rule): the same file / picture; never two different patients; the same date + patient + (doctor, CALBRIT line
   or medicines); the same date + doctor + every medicine (2 or more); the same date + doctor + CALBRIT line — stopped
   (no "maybe": Report is the way). The later photo is the one marked. */
const DUP_SKIP = new Set(['mbbs', 'frcs', 'mrcp', 'dgo', 'dnb', 'dch', 'mch', 'prof', 'consultant', 'physician', 'clinic', 'hospital', 'care', 'centre', 'center', 'reg', 'regd']);
const dupNames = (...v) => [...new Set(v.flatMap((x) => String(x || '').toLowerCase().match(/[a-z]+/g) || []).filter((w) => w.length >= 3 && !DUP_SKIP.has(w)))];
const dupPlain = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function dupHam(a, b) {
  if (!/^[0-9a-f]{16}$/i.test(a || '') || !/^[0-9a-f]{16}$/i.test(b || '')) return 99;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x > BigInt(0)) {
    x &= x - BigInt(1);
    n += 1;
  }
  return n;
}
const dupMedsOk = (a = [], b = []) => {
  if (a.length < 2 || b.length < 2) return false;
  const n = a.filter((h) => b.includes(h)).length;
  return n >= 2 && n * 3 >= Math.max(a.length, b.length) * 2;
};
export function rxDupRule(a, b) {
  if (a.file && a.file === b.file) return ['same file', 1];
  if (a.patient && b.patient && a.patient !== b.patient) return ['', 0];
  /* (15 Dec 2026 · photos read by the new check were laid on each other by the app server: rxTwin, below) */
  if (!(a.v === 2 && b.v === 2) && dupHam(a.image, b.image) <= 3) return ['same picture', 1];
  if (!a.iso || a.iso !== b.iso) return ['', 0];
  const docOk = a.doc.some((w) => b.doc.includes(w));
  const lineOk = Boolean(a.line && a.line === b.line) || Boolean(a.dose && a.dur && a.dose === b.dose && a.dur === b.dur);
  const medsOk = dupMedsOk(a.meds, b.meds);
  if (a.patient && a.patient === b.patient && (docOk || lineOk || medsOk)) return ['same prescription', 1];
  if (docOk && medsOk) return ['same prescription', 1];
  if (docOk && lineOk) return ['same prescription', 1]; /* 12 Dec 2026 (user): no "maybe" — flagged, Report is the way */
  return ['', 0];
}
const dupKey = (it) => {
  const f = it.read?.fields || {};
  const fp = it.read?.fp || {};
  return {
    file: fp.file || '',
    image: fp.image || '',
    v: fp.v || 1,
    patient: fp.patient || '',
    iso: rxIso(rxDate(it)),
    doc: dupNames(f.doctor_name, f.doctor_name_printed, it.doctor?.label),
    line: dupPlain(f.product_line),
    dose: dupPlain(f.dose),
    dur: dupPlain(f.duration),
    meds: Array.isArray(fp.meds) ? fp.meds : [],
  };
};
/* 15 Dec 2026 · the photos here the app server has not laid on each other yet: for one photo, the ones before it
   -> { it, jobs } or null */
export function rxTwinNext(items) {
  const done = (items || []).filter((x) => x.step === 'done' && x.job && x.read?.fp?.v === 2 && !x.claim && !(x.read.dup?.block && !x.read.dup.local));
  for (let i = 1; i < done.length; i += 1) {
    if (done[i].twin && done.some((y) => y.job === done[i].twin.job)) continue;
    const jobs = done.slice(0, i).map((y) => y.job).filter((j) => !(done[i].laid || []).includes(j));
    if (jobs.length) return { it: done[i], jobs: jobs.slice(-30) };
  }
  return null;
}
/* id -> the local finding ({ how, block, local: 1, of: the other photo's id, doctor }) for the photos marked */
export function rxDupLocal(items) {
  const out = new Map();
  /* (a photo the ERP stopped stays out; one marked here stays in, so its mark holds) */
  const done = (items || []).filter((x) => x.step === 'done' && x.read && x.read.readable !== false && !(x.read.dup?.block && !x.read.dup.local));
  done.forEach((x, i) => {
    const a = dupKey(x);
    for (let j = 0; j < i; j += 1) {
      const y = done[j];
      if (out.get(y.id)?.block) continue;
      /* 15 Dec 2026 · the app server found the one in the other (a screenshot, a resaved copy, another angle) */
      const [how, block] = x.twin?.job && x.twin.job === y.job ? [x.twin.how || 'same picture', 1] : rxDupRule(a, dupKey(y));
      if (!how) continue;
      if (block || !out.has(x.id)) out.set(x.id, { how, block, local: 1, of: y.id, doctor: y.doctor?.label || '', at: '' });
      if (block) break;
    }
  });
  return out;
}
