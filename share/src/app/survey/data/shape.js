/* THE CONTRACT — surveys as the ERP sends them, and the rules an answer
 * must meet. See SURVEYS_CONTEXT.md (repo root): §3 the questions, §4 the
 * rep-side API whose answers these screens read unchanged.
 *
 * What the screens add on top of the ERP's shapes (and nothing else):
 *   - a SURVEY per campaign (`surveysFromMyList`): `survey_my_list` sends one
 *     row per response plus `selftag` campaigns; the circles, the survey
 *     screen and its list are all per campaign;
 *   - a row's DISPLAY state: the ERP knows todo / done / missed; "Saved" is
 *     a todo with answers kept on this device (the ERP's own my-surveys page
 *     keeps drafts the same way — never on the server). */

/* §3 — the answer each type takes. */
export const QUESTION_TYPES = [
  'short_text',
  'paragraph',
  'number',
  'date',
  'multiple_choice',
  'dropdown',
  'checkboxes',
  'linear_scale',
  'rating',
  'file_upload',
  'map_location',
  'time',
  'days',
  'login',
  'timings',
  'repeat',
];

/* 27 Nov 2026 · Repeated group (type 'repeat'): a few questions (q.fields) answered again for every entry. The answer
   is a list of entries, each { <field id>: value }; an entry with nothing filled is left out. */
export const repeatNoun = (q) => String(q?.button || '').replace(/^\s*(add|\+)\s+(another|one more|a|an|more)?\s*/i, '').trim() || 'entry';
/* 27 Nov 2026 · an older answer or draft of a map question that is now a group with a map inside (a list of places,
   or one place) is read as entries of that map, so nothing typed before is lost */
/* "hospital or clinic" -> "hospitals or clinics" */
export const repeatPlural = (noun) => noun.split(' or ').map((w) => (/s$/.test(w) ? w : `${w}s`)).join(' or ');
export function repeatList(q, v) {
  const mk = (q?.fields ?? []).find((k) => k?.type === 'map_location');
  if (!mk) return v;
  const isPt = (r) => Boolean(r && typeof r === 'object' && !Array.isArray(r) && r.lat != null && r.lng != null && !(mk.id in r));
  if (isPt(v)) return [{ [mk.id]: v }];
  return Array.isArray(v) ? v.map((r) => (isPt(r) ? { [mk.id]: r } : r)) : v;
}
export const repeatRows = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object' && Object.values(r).some((x) => !isEmpty(x))) : []);
/* 25 Nov 2026 · Visiting timings — { place_id, place_name, days: { Monday: { state: open | closed | na,
   slots: [[HH:MM, HH:MM]] } }, source }, linked to the Map location question q.of */
export const TIMING_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hm = (x) => (/^\d{2}:\d{2}$/.test(x || '') ? Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)) : null);
export function timingDayError(v, d) {
  const x = v?.days?.[d] || {};
  if (x.state !== 'open') return '';
  const sl = x.slots || [];
  if (!sl.length) return 'Add a timing, or mark it Closed / Not available.';
  for (const s of sl) {
    const a = hm(s[0]);
    const b = hm(s[1]);
    if (a == null || b == null) return 'Enter both the start and the end time.';
    if (a === 0 && b >= 1439) return 'Google shows 24 hours — enter the actual timings.';
    if (b <= a) return 'End time is before the start time.';
  }
  const o = sl.map((s) => [hm(s[0]), hm(s[1])]).sort((p, q) => p[0] - q[0]);
  for (let k = 1; k < o.length; k += 1) if (o[k][0] < o[k - 1][1]) return 'These timings overlap.';
  return '';
}
/* 26 Nov 2026 · a Separated map question: one timetable per chosen place (the answer is a list) */
function timingsProblem(q, v, answers) {
  const m = answers?.[q.of];
  if (Array.isArray(m)) {
    const P = m.filter((p) => p?.place_id);
    if (!P.length) return q.required ? 'Choose the places in the map question first.' : null;
    const list = Array.isArray(v) ? v : [];
    for (const p of P) {
      const one = list.find((x) => x?.place_id === p.place_id);
      const nm = P.length > 1 ? ` — ${p.name || 'a place'}` : '';
      if (!one?.days) return q.required ? `Wait for the timings to load${nm}.` : null;
      if (TIMING_DAYS.some((d) => timingDayError(one, d))) return `Fix the timings in red${nm}.`;
      if (q.required && !TIMING_DAYS.some((d) => one.days[d]?.state === 'open')) return `Add the timings for at least one day${nm}.`;
    }
    return null;
  }
  const pid = m?.place_id;
  if (!pid) return q.required ? 'Choose the place in the map question first.' : null;
  if (!v || !v.days || v.place_id !== pid) return q.required ? 'Wait for the timings to load.' : null;
  if (TIMING_DAYS.some((d) => timingDayError(v, d))) return 'Fix the timings in red.';
  if (q.required && !TIMING_DAYS.some((d) => v.days[d]?.state === 'open')) return 'Add the timings for at least one day.';
  return null;
}
export function timingsText(v) {
  if (Array.isArray(v)) return v.filter((x) => x?.days).map((x) => `${x.place_name || 'Place'}: ${timingsText(x)}`).join('\n');
  if (!v?.days) return '';
  return TIMING_DAYS.map((d) => {
    const x = v.days[d] || {};
    return `${d.slice(0, 3)} ${x.state === 'open' ? (x.slots || []).map((s) => `${s[0]}–${s[1]}`).join(', ') : x.state === 'na' ? 'Not available' : 'Closed'}`;
  }).join(' · ');
}


/* §3 map_location (24 Nov 2026) — the answer is a point:
   { lat, lng, place_id?, name?, address?, url?, how: same | place | pin | gps,
     was?: the record's point before, acc?: phone accuracy in metres }.
   q.lat / q.lng: where the map starts — the record's values (filled {#fields}). */
const num = (x) => {
  const n = parseFloat(x);
  return Number.isFinite(n) ? n : null;
};
export const mapIsPoint = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v) && num(v.lat) != null && num(v.lng) != null);
const okPoint = (a, b) => (a != null && b != null && (a || b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lng: b } : null);
/* one field holding both: {"x": lat, "y": lng} (Lead "Latitude and Longitude"), {lat, lng}, or "lat, lng" text */
export function mapParseLatLng(s) {
  const t = String(s ?? '').trim();
  if (!t || t === '—') return null;
  let a = null;
  let b = null;
  if (t.startsWith('{')) {
    try {
      const o = JSON.parse(t);
      a = num(o.x ?? o.lat ?? o.latitude);
      b = num(o.y ?? o.lng ?? o.longitude);
    } catch {
      /* not JSON */
    }
  }
  if (a == null || b == null) {
    const m = t.match(/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/);
    if (m) {
      a = num(m[1]);
      b = num(m[2]);
    }
  }
  if (a != null && b != null && Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];
  return okPoint(a, b);
}
/* the record's point: its latitude / longitude fields, else the field holding both (q.latlng) */
export function mapStart(q) {
  return okPoint(num(q?.lat), num(q?.lng)) ?? mapParseLatLng(q?.latlng);
}
export function mapMeters(a, b) {
  const r = Math.PI / 180;
  const dLa = (b.lat - a.lat) * r;
  const dLo = (b.lng - a.lng) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export const mapDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
export function mapMoved(v) {
  if (!mapIsPoint(v) || v.how === 'same' || !mapIsPoint(v.was)) return '';
  const m = mapMeters({ lat: +v.was.lat, lng: +v.was.lng }, { lat: +v.lat, lng: +v.lng });
  return m < 5 ? 'Same point as before' : `Moved ${mapDist(m)} from the location on record`;
}
export function mapText(v) {
  if (!mapIsPoint(v)) return '';
  if (v.how === 'same') return 'Location on record is correct';
  const nm = v.name || 'Pinned on the map';
  const kind = v.kind && !nm.toLowerCase().includes(String(v.kind).toLowerCase().split(' ')[0]) ? ` (${v.kind})` : '';
  /* 28 Nov 2026 · pharmacy mapping: the distributor the rep chose */
  const sv = v.serving ? ` · Distributor: ${v.serving.none ? 'not sure' : v.serving.label || v.serving.customer}` : '';
  return `${nm}${kind}${v.address ? ` — ${v.address}` : ''}${sv}`;
}
export const mapUrl = (v) =>
  v.url && v.how === 'place'
    ? v.url
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${(+v.lat).toFixed(7)},${(+v.lng).toFixed(7)}`)}`;

/* §3 file_upload `accept` — the label shown and the extensions allowed
   ([] = any safe file). Same table as the ERP page and Submit Response. */
export const FILE_KINDS = {
  pdf_image: { label: 'PDF or image', exts: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic'] },
  pdf: { label: 'PDF', exts: ['pdf'] },
  image: { label: 'Image', exts: ['jpg', 'jpeg', 'png', 'webp', 'heic'] },
  office: { label: 'PDF, Word or Excel', exts: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv'] },
  any: { label: 'Any file', exts: [] },
};
/* Never accepted, even for "Any file" (the server refuses them too). */
export const BLOCKED_EXT = ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'sh', 'ps1', 'js', 'vbs', 'jar', 'html', 'htm', 'svg', 'php', 'py'];

export function fileRules(q) {
  const kind = FILE_KINDS[q.accept] ?? FILE_KINDS.pdf_image;
  /* 1 Dec 2026 · a photo question takes as many photos as the rep needs (one prescription each), added one at a time —
     no limit (the ERP allows the same) */
  const maxFiles = Number(q.max_files) || 1;
  return { label: kind.label, exts: kind.exts, maxMb: Number(q.max_mb) || 5, maxFiles: q.camera ? Infinity : maxFiles };
}

const ext = (name) => (String(name ?? '').includes('.') ? String(name).split('.').pop().toLowerCase() : '');

/* Why this file cannot go on this question, or null. Checked before the
   upload starts, as §4 asks. */
export function fileProblem(q, file) {
  const r = fileRules(q);
  const e = ext(file.name);
  if (BLOCKED_EXT.includes(e) || (r.exts.length && !r.exts.includes(e))) return `“${file.name}” is not a ${r.label}.`;
  if (file.size > r.maxMb * 1024 * 1024) return `“${file.name}” is larger than ${r.maxMb} MB.`;
  return null;
}

export function scaleRange(q) {
  if (q.type === 'rating') return { min: 1, max: Number(q.max) || 5 };
  return { min: Number(q.min) === 0 ? 0 : 1, max: Number(q.max) || 5 };
}

export function isEmpty(v) {
  return v == null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

/* 27 Nov 2026 · answered = something usable is there. Visiting timings with a day still to fill (an Open day with no
   times, end before start …) is not answered yet — it no longer says "Answered" or counts as done while red. */
export function isAnswered(q, v) {
  if (isEmpty(v)) return false;
  if (q?.type === 'timings') {
    const one = (x) => Boolean(x && x.days) && TIMING_DAYS.every((d) => !timingDayError(x, d));
    return Array.isArray(v) ? v.length > 0 && v.every(one) : one(v);
  }
  if (q?.type === 'repeat') return repeatRows(repeatList(q, v)).length > 0 && !answerProblem(q, v);
  return true;
}

/* The message under a question, or null — the ERP page's words, so the app
   and the ERP say the same thing. The server re-checks all of it. */
/* 26 Nov 2026 · Login: "Any exceptions?" (required). OTP / Mail / Other count as the reason when not verified. */
export const LOGIN_EXCEPTIONS = ['No exceptions', 'OTP required', 'Mail required', 'Other'];
export function loginExceptions(v) {
  return Array.isArray(v?.exceptions) ? v.exceptions.filter((x) => LOGIN_EXCEPTIONS.includes(x)) : [];
}

export function answerProblem(q, v, answers) {
  if (q.type === 'erp_info') return null; /* 26 Nov 2026 · "Show from ERP": read-only, nothing to answer */
  if (q.type === 'timings') return timingsProblem(q, v, answers);
  if (q.type === 'repeat') return repeatProblem(q, v);
  if (isEmpty(v)) {
    if (!q.required) return null;
    if (q.type === 'file_upload') return 'Please upload a file to continue.';
    if (q.type === 'checkboxes' || q.type === 'days') return 'Please choose at least one option to continue.';
    if (q.type === 'map_location') return q.multi ? (q.places === 'pharmacy' ? 'Please choose at least one pharmacy on the map to continue.' : 'Please choose at least one hospital or clinic on the map to continue.') : q.places === 'pharmacy' ? 'Please choose the pharmacy on the map to continue.' : 'Please choose the hospital or clinic on the map to continue.';
    return 'Please answer this question to continue.';
  }
  if (q.type === 'number' && !/^-?\d+(\.\d+)?$/.test(String(v).trim())) return 'Please enter a number, for example 12 or 4.5.';
  if (q.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return 'Please enter a valid date.';
  if (q.type === 'login' && (!String(v.url ?? '').trim() || !String(v.login ?? '').trim() || !String(v.password ?? '').trim())) return 'Please fill the website URL, login ID and password.';
  if (q.type === 'login' && !v.test) return 'Test the login before sending.';
  if (q.type === 'login' && !loginExceptions(v).length) return 'Say if there are any exceptions (OTP required, Mail required …).';
  if (q.type === 'login' && loginExceptions(v).includes('Other') && !String(v.reason ?? '').trim()) return 'Write the other exception in the note.';
  if (q.type === 'login' && v.test.result !== 'verified' && !String(v.reason ?? '').trim() && !loginExceptions(v).some((x) => x !== 'No exceptions')) return 'Say why the login isn’t verified — pick OTP required / Mail required, or write a note.';
  if (q.type === 'time' && !(q.range ? /^\d{2}:\d{2}-\d{2}:\d{2}$/ : /^\d{2}:\d{2}$/).test(String(v))) return q.range ? 'Please enter both the start and the end time.' : 'Please enter a valid time.';
  if ((q.type === 'multiple_choice' || q.type === 'dropdown') && !(q.options ?? []).includes(v)) return 'Please choose one of the options.';
  if (q.type === 'linear_scale' || q.type === 'rating') {
    const { min, max } = scaleRange(q);
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) return `Please choose a value from ${min} to ${max}.`;
  }
  if (q.type === 'file_upload' && v.length > fileRules(q).maxFiles) return `You can add up to ${fileRules(q).maxFiles} file(s) here.`;
  /* 26 Nov 2026 · Survey Studio "Redo": a file the AI found not Clear must be uploaded again */
  if (q.type === 'file_upload' && v.some((f) => f?.ai?.redo)) return 'A file is not clear — remove it and upload it again.';
  /* 28 Nov 2026 · Submit waits for the AI check; a check that didn't finish needs a reason (or a new file) */
  if (q.type === 'file_upload' && q.ai?.schema && v.some(aiReading)) return 'Wait for the AI check on the file.';
  /* 29 Nov 2026 · the AI check's issues, each solved on its spot */
  /* 1 Dec 2026 · said in plain words: what is left on the file, and what to do */
  if (q.type === 'file_upload') {
    const left = v.flatMap((f) => aiIssues(f?.ai ? f : aiUnchecked(q, f) ? { ...f, ai: { failed: 1 } } : f)).filter((i) => !i.solved);
    if (left.length) return aiFixText(left);
  }
  /* 28 Nov 2026 · the AI check flagged something on a file: say why */

  /* 28 Nov 2026 · pharmacy mapping: which distributor serves the pharmacy */
  if (q.type === 'map_location' && q.serving && q.places === 'pharmacy' && (Array.isArray(v) ? v : [v]).some((x) => mapIsPoint(x) && !x.serving)) return 'Choose which distributor serves the pharmacy.';
  return null;
}

/* 28 Nov 2026 · every upload the AI reads: the rep sees what was read and can correct it (no reason needed); the AI
   check's FLAGS — lines that aren't Elbrit (or no Elbrit medicine), a check that didn't pass, something not found —
   need a reason ("Why?") before Submit. The flags, the reason and the corrections go with the file as `check`. */
const AI_HIDDEN = (k) => k.startsWith('_') || k === 'elbrit_summary' || k === 'parts_failed' || k === 'unclear_why' || /^check_/.test(k);
/* 29 Nov 2026 · why the AI left a value empty ("sales_qty: smudged; closing_value: cut off") -> the reason for one column */
export function unclearWhy(text, col) {
  const parts = String(text ?? '').split(/[;\n]+/).map((x) => x.trim()).filter(Boolean);
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = norm(col);
  for (const p of parts) {
    const m = p.match(/^([^:]+):\s*(.+)$/);
    if (m && norm(m[1]) === want) return m[2].trim();
  }
  return '';
}
const aiWord = (k) => String(k).replace(/_/g, ' ');
/* 28 Nov 2026 · Submit waits for the AI check: a file being read (f.reading = when it went) blocks Submit for up to
   AI_WAIT_MS; a check that never came back (failed, timed out, page reopened) is a flag that needs a reason */
export const AI_WAIT_MS = 150000;
/* 29 Nov 2026 · a file checked as a job on our server (f.job) is being checked until its result comes, at most JOB_WAIT_MS */
export const JOB_WAIT_MS = 20 * 60000;
export const aiReading = (f) => Boolean(f?.reading && !f?.ai && Date.now() - Number(f.reading) < (f.job ? JOB_WAIT_MS : AI_WAIT_MS));
export const aiUnchecked = (q, f) => Boolean(q?.ai?.schema && f && !aiReading(f) && (f.ai ? f.ai.failed : !f.check));
/* files still being read anywhere in the form (Repeated groups included) */
export function aiWaiting(questions, answers) {
  let n = 0;
  const files = (q, v) => {
    if (q?.type === 'file_upload' && q.ai?.schema && Array.isArray(v)) n += v.filter(aiReading).length;
  };
  for (const q of questions ?? []) {
    const v = answers?.[q.id];
    if (q.type === 'repeat') {
      for (const r of Array.isArray(v) ? v : []) for (const k of q.fields ?? []) if (r && typeof r === 'object') files(k, r[k.id]);
    } else files(q, v);
  }
  return n;
}
/* 29 Nov 2026 · THE AI CHECK'S ISSUES, each on its spot (no single "Why?" at the end): a value the AI didn't find (on
   that field), a line that isn't Elbrit (on that row), a rule not met (on the field it is about: the name, the date …, or
   the whole file), no Elbrit line at all or a check that didn't finish (the whole file). `ai.res[id]` = the rep's answer
   for it; a value typed in, a product picked, or a corrected field solves its issue too. */
const ROW_NAME = (r) => (r && typeof r === 'object' ? r.elbrit_product || Object.entries(r).find(([c, x]) => c !== 'elbrit_product' && c !== 'unclear_why' && typeof x === 'string' && /[A-Za-z]/.test(x))?.[1] || '' : '');
export function aiIssues(f) {
  const ai = f?.ai;
  const out = [];
  if (!ai) return out;
  const res = ai.res && typeof ai.res === 'object' ? ai.res : {};
  const legacy = !ai.res && String(ai.reason ?? '').trim(); /* a "Why?" written before 29 Nov answers them all */
  const add = (id, at, text, fixed = false, name = '', more = {}) => {
    const r = String(res[id] ?? '').trim() || (legacy ? String(ai.reason).trim() : '');
    /* 29 Nov 2026 · an issue on the file's heading (its name, its date …) is solved only by a new file */
    out.push({ id, at, text, name, res: more.replace ? '' : r, fixed, solved: more.replace ? false : fixed || Boolean(r), ...more });
  };
  /* 29 Nov 2026 · anything wrong with the file as a whole is fixed only by a new file (no answers, no "Other…") */
  if (ai.failed) {
    add('file:failed', { file: 1 }, 'Couldn’t check this file', false, '', { replace: true });
    return out;
  }
  if (ai.redo) {
    add('file:redo', { file: 1 }, 'File not clear', false, '', { replace: true, detail: String(ai.why || '').trim() || 'File not clear' });
    return out;
  }
  if (ai.unreadable) {
    add('file:unreadable', { file: 1 }, 'Couldn’t read this file', false, '', { replace: true, detail: String(ai.why || '').trim() || 'Couldn’t read this file' });
    return out;
  }
  const fields = ai.fields && typeof ai.fields === 'object' ? ai.fields : {};
  const orig = ai.orig && typeof ai.orig === 'object' ? ai.orig : fields;
  const blank = (x) => x == null || String(x).trim() === '';
  const el = fields.elbrit_summary && typeof fields.elbrit_summary === 'object' ? fields.elbrit_summary : null;
  /* 1 Dec 2026 · THE LINES THE AI TOOK OUT (no Elbrit product matched them): each asks the rep "Not an Elbrit
     product", or which Elbrit product it is (from the list) — only on reads that carry Elbrit's product list. A line
     picked as Elbrit joins the Elbrit lines. */
  if (el && Array.isArray(el.choices) && el.choices.length) {
    for (const [k, rows] of Object.entries(fields)) {
      if (AI_HIDDEN(k) || !Array.isArray(rows)) continue;
      const wasRows = Array.isArray(orig[k]) ? orig[k] : rows;
      rows.forEach((r, i) => {
        if (!r || typeof r !== 'object') return;
        const w = wasRows[i] && typeof wasRows[i] === 'object' ? wasRows[i] : r;
        if (w.elbrit_product) return;
        add(`p:${k}:${i}`, { list: k, row: i, pick: 1 }, 'Elbrit or not?', Boolean(r.elbrit_product), ROW_NAME(w));
      });
    }
  }
  /* 29 Nov 2026 · fields the survey checks against the ERP (the record's name or code, the statement month): one that
     doesn't match is an issue on that field — the file's value beside the ERP's; it can't be edited, only explained */
  const erp = ai.erp && typeof ai.erp === 'object' ? ai.erp : {};
  const erpLabels = new Set();
  /* 1 Dec 2026 · the details at the top of the file are shown as read: no "Not matching", no "Not on the file" — the rep
     can't change them and they never stop Submit (the ERP's comparison stays with the read, for the approver) */
  Object.entries(erp).forEach(([k, e]) => {
    if (!e || typeof e !== 'object') return;
    if (e.label) erpLabels.add(String(e.label).trim());
  });
  /* the rules not met, each on the field it is about */
  const keys = Object.keys(fields).filter((k) => !AI_HIDDEN(k) && !Array.isArray(fields[k]));
  if (ai.state === 'clerk' && String(ai.why || '').trim()) {
    const why = String(ai.why).trim();
    const m = why.match(/Not met:\s*(.+)$/i);
    const rules = (m ? m[1].split(/,\s*/).filter(Boolean) : []).filter((rule) => !erpLabels.has(rule.trim()));
    rules.forEach((rule, i) => {
      const k = /name/i.test(rule) ? keys.find((x) => /name/i.test(x) && !/file/i.test(x)) : /date|dated|month|period/i.test(rule) ? keys.find((x) => /date/i.test(x)) || keys.find((x) => /month|period/i.test(x)) : null;
      const text = /date|dated|month|period/i.test(rule) ? 'Date not matching' : /read|clear|focus/i.test(rule) && !k ? 'Couldn’t read this file' : 'Not matching';
      /* 29 Nov 2026 · never said twice: a rule already shown on a field (e.g. the statement month) isn't repeated */
      if (out.some((x) => x.text === text)) return;
      const fixed = Boolean(k) && String(fields[k] ?? '') !== String(orig[k] ?? '');
      /* on a heading field: the file is wrong (only a new file solves it); otherwise the rep answers it */
      /* one red line per heading field: a field already not matching the ERP isn't counted again */
      if (k && out.some((x) => x.at.field === k)) return;
      /* 30 Nov 2026 · a field the ERP checks (its own check decides it — e.g. a distributor found in Customers) isn't
         judged again by an old "Name matches this record" rule */
      if (k && erp[k] && erp[k].ok != null) return;
      /* 1 Dec 2026 · a rule about a detail at the top (its name, its date) is not the rep's to fix */
      if (k) return;
      add(`rule:${i}`, { file: 1 }, text, false, '', { replace: true, detail: m ? `Not met: ${rule}` : rule });
    });
  }
  /* a value the survey checks against the ERP that the AI didn't find: the file is wrong (others just show "Not on
     the file") */
  /* 1 Dec 2026 · a detail the AI didn't find is just shown as "Not on the file" (no issue) */
  /* 29 Nov 2026 · lines that aren't Elbrit are removed (aiRemoved lists them for the rep and the approver) — not an issue */
  /* 29 Nov 2026 · a value the AI left blank on a line (an Elbrit line, when the lines are matched to Elbrit's products):
     red on its cell until the rep types it in — the rate is left out, it is worked out from value ÷ qty */
  for (const [k, rows] of Object.entries(fields)) {
    if (AI_HIDDEN(k) || !Array.isArray(rows)) continue;
    const was = Array.isArray(orig[k]) ? orig[k] : rows;
    const cols = [...new Set(rows.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))].filter((c) => c !== 'elbrit_product' && c !== 'unclear_why' && !/rate/i.test(c));
    rows.forEach((r, i) => {
      if (!r || typeof r !== 'object' || (el && !r.elbrit_product)) return;
      cols.forEach((c) => {
        const w = was[i] && typeof was[i] === 'object' ? was[i][c] : r[c];
        const why = unclearWhy(was[i] && was[i].unclear_why, c);
        if (blank(w)) add(`c:${k}:${i}:${c}`, { list: k, row: i, col: c }, `${aiWord(c).replace(/^./, (x) => x.toUpperCase())} ${why ? `unclear (${why})` : 'is blank'}`, !blank(r[c]), ROW_NAME(r), { why });
      });
    });
  }
  return out;
}
/* what is still to fix — one stop per table line: a line with several blank cells counts once (Take action goes to
   its first blank cell; every blank cell stays red) */
/* the lines taken out because they aren't Elbrit products (only when the lines are matched to Elbrit's products) */
export function aiRemoved(f) {
  const fields = f?.ai?.fields;
  if (!fields || typeof fields !== 'object') return [];
  const el = fields.elbrit_summary && typeof fields.elbrit_summary === 'object' ? fields.elbrit_summary : null;
  if (!el) return [];
  const out = [];
  for (const [k, rows] of Object.entries(fields)) {
    if (AI_HIDDEN(k) || !Array.isArray(rows)) continue;
    rows.forEach((r) => {
      if (r && typeof r === 'object' && !r.elbrit_product) out.push(String(ROW_NAME(r) || 'A line').trim());
    });
  }
  return out;
}
/* 1 Dec 2026 · WHAT IS LEFT ON A FILE, in plain words (for people who aren't used to apps): what to do, and how many */
export function aiFixText(left) {
  if (!left.length) return '';
  const file = left.find((i) => i.at?.file);
  if (file) {
    if (file.id === 'file:failed') return 'The file couldn’t be checked. Upload it again.';
    if (/not matching/i.test(file.text)) return 'This looks like the wrong file. Upload the right one.';
    return 'The file isn’t clear. Upload a clearer photo.';
  }
  const pick = left.filter((i) => i.at?.pick).length;
  const boxes = left.filter((i) => i.at?.col != null).length;
  const parts = [];
  if (pick) parts.push(`Choose Elbrit or not for ${pick} ${pick === 1 ? 'item' : 'items'}`);
  if (boxes) parts.push(`Fill ${boxes} empty ${boxes === 1 ? 'box' : 'boxes'} in the table`);
  return parts.length ? `${parts.join(', and ')}.` : 'Something on the file still needs you.';
}
export function aiOpen(f) {
  const seen = new Set();
  return aiIssues(f).filter((i) => {
    if (i.solved) return false;
    if (i.at.col == null) return true;
    const line = `${i.at.list}:${i.at.row}`;
    if (seen.has(line)) return false;
    seen.add(line);
    return true;
  });
}

/* 29 Nov 2026 · THE SURVEY'S MAPPING, LIVE. Each AI field is locked (the survey's ai.lock) and the ones mapped to the
   ERP (ai.match: the record's name or code, the month before / of the due date) are compared on the phone with the
   record as the ERP has it now (the list's subject) — so a file read before the mapping, or before the ERP changed,
   shows the same as a new one. The ERP makes the same comparison when it keeps the read. */
/* 29 Nov 2026 · ONE NAME RULE (the ERP's AI check uses the same): brackets (a branch: "(Ayodhya)"), "M/s", Pvt / Ltd and
   titles don't count; generic trade words (medical, pharma, agencies …) are weak and never prove a match; every real
   word on each side must pair with one on the other — the same word, or its initial — except initials missing on one
   side (a middle name not written); and at least one full real word must be the same. "A K Rai" = "Ashok Kumar Rai";
   "Sai Medicals" ≠ "Sri Sai Ram Medicals"; "S Medicals" ≠ "Sai Medicals"; "S Rai" ≠ "A K Rai". */
const NAME_SKIP = new Set(['ms', 'pvt', 'private', 'ltd', 'limited', 'llp', 'and', 'the', 'co', 'company', 'inc', 'corp', 'corporation', 'dr', 'doctor', 'mbbs', 'md', 'mch', 'dm', 'dnb', 'bams', 'bhms', 'bds', 'mds', 'frcs', 'mrcp', 'dch', 'dgo', 'mr', 'mrs', 'smt', 'shri', 'sri', 'prof']);
const NAME_WEAK = new Set(['medical', 'medicals', 'medico', 'medicos', 'pharma', 'pharmaceutical', 'pharmaceuticals', 'pharmacy', 'agency', 'agencies', 'distributor', 'distributors', 'enterprise', 'enterprises', 'trader', 'traders', 'trading', 'store', 'stores', 'chemist', 'chemists', 'drug', 'drugs', 'healthcare', 'health', 'care', 'surgical', 'surgicals', 'sales', 'marketing', 'india', 'associates', 'group', 'house', 'centre', 'center']);
const nameWords = (t) =>
  String(t ?? '')
    .split(',')[0]
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^\s*m\s*\/\s*s\.?/i, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w && !NAME_SKIP.has(w));
function namePair(x, y) {
  const ux = [...x];
  const uy = [...y];
  for (let i = ux.length - 1; i >= 0; i -= 1) {
    const j = uy.indexOf(ux[i]);
    if (j >= 0) {
      ux.splice(i, 1);
      uy.splice(j, 1);
    }
  }
  for (let i = ux.length - 1; i >= 0; i -= 1) {
    const w = ux[i];
    const j = uy.findIndex((v) => (w.length === 1 && v.startsWith(w)) || (v.length === 1 && w.startsWith(v)));
    if (j >= 0) {
      ux.splice(i, 1);
      uy.splice(j, 1);
    }
  }
  return [ux, uy];
}
export function erpNameMatch(a, b) {
  const wa = nameWords(a);
  const wb = nameWords(b);
  if (!wa.length || !wb.length) return null;
  if (wa.join('') === wb.join('')) return true;
  const sa = wa.filter((w) => !NAME_WEAK.has(w));
  const sb = wb.filter((w) => !NAME_WEAK.has(w));
  if (!sa.length || !sb.length) return false;
  const ka = wa.filter((w) => NAME_WEAK.has(w)).map((w) => w.slice(0, 4));
  const kb = wb.filter((w) => NAME_WEAK.has(w)).map((w) => w.slice(0, 4));
  if (ka.length && kb.length && !ka.some((k) => kb.includes(k))) return false;
  if (!sa.some((w) => w.length > 1 && sb.includes(w))) return false;
  const [lx, ly] = namePair(sa, sb);
  return (!lx.length || !ly.length) && [...lx, ...ly].every((w) => w.length === 1);
}
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function monthOf(parts) {
  const nums = parts.filter((x) => /^\d+$/.test(x));
  const mon = parts.find((x) => /^[a-z]+$/i.test(x) && MON3.includes(x.slice(0, 3).toLowerCase()));
  let y = null;
  let m = null;
  if (mon) {
    m = MON3.indexOf(mon.slice(0, 3).toLowerCase()) + 1;
    y = Number(nums.find((x) => x.length === 4) || (nums.length >= 2 ? nums[1] : nums[0]));
  } else if (nums.length >= 3) {
    if (nums[0].length === 4) {
      y = Number(nums[0]);
      m = Number(nums[1]);
    } else {
      const d = Number(nums[0]);
      m = Number(nums[1]);
      y = Number(nums[2]);
      if (m > 12 && d <= 12) m = d;
    }
  }
  if (!y || !m || m < 1 || m > 12) return null;
  if (y < 100) y += 2000;
  return `${y}-${String(m).padStart(2, '0')}`;
}
export function erpMonthMatch(got, due, src) {
  const d = String(due ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { erp: '', ok: null };
  let y = Number(d.slice(0, 4));
  let m = Number(d.slice(5, 7));
  if (src === 'month_prev') {
    if (m === 1) {
      y -= 1;
      m = 12;
    } else m -= 1;
  }
  const want = `${y}-${String(m).padStart(2, '0')}`;
  const erp = `${MON3[m - 1].replace(/^./, (c) => c.toUpperCase())} ${y}`;
  const parts = String(got ?? '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!parts.length) return { erp, ok: null };
  const nums = parts.filter((x) => /^\d+$/.test(x));
  const seen = [monthOf(parts), nums.length >= 6 ? monthOf(nums.slice(-3)) : null].filter(Boolean);
  return { erp, ok: seen.length ? seen.includes(want) : null };
}
export function erpCheck(m, got, ctx = {}) {
  if (!m || typeof m !== 'object') return null;
  const has = got != null && String(got).trim() !== '';
  if (m.src === 'name') {
    const erp = String(ctx.name ?? '');
    return { src: 'name', erp, ok: has && erp ? erpNameMatch(got, erp) : null, label: m.label || '' };
  }
  if (m.src === 'code') {
    const erp = String(ctx.code ?? '');
    const a = String(got ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const b = erp.toLowerCase().replace(/[^a-z0-9]/g, '');
    return { src: 'code', erp, ok: has && b ? a === b || (b.length > 2 && a.includes(b)) : null, label: m.label || '' };
  }
  if (m.src === 'month_prev' || m.src === 'month_due') return { src: m.src, ...erpMonthMatch(got, ctx.due, m.src), label: m.label || '' };
  return null;
}
/* every AI file in the answers, with the survey's locked fields and the live ERP comparison on it */
export function withErp(questions, answers, ctx = {}) {
  if (!answers || typeof answers !== 'object') return answers;
  const fix = (q, v) => {
    const lock = Array.isArray(q?.ai?.lock) ? q.ai.lock : [];
    const match = q?.ai?.match && typeof q.ai.match === 'object' ? q.ai.match : {};
    if (!Array.isArray(v) || (!lock.length && !Object.keys(match).length)) return v;
    return v.map((f) => {
      if (!f || !f.ai || !f.ai.fields || typeof f.ai.fields !== 'object') return f;
      const erp = { ...(f.ai.erp && typeof f.ai.erp === 'object' ? f.ai.erp : {}) };
      for (const [k, m] of Object.entries(match)) {
        const e = erpCheck(m, f.ai.fields[k], ctx);
        if (e && (e.erp || !erp[k])) erp[k] = e;
      }
      return { ...f, ai: { ...f.ai, lock: [...new Set([...(Array.isArray(f.ai.lock) ? f.ai.lock : []), ...lock])], ...(Object.keys(erp).length ? { erp } : {}) } };
    });
  };
  const out = { ...answers };
  for (const q of questions ?? []) {
    const v = answers[q.id];
    if (q.type === 'file_upload') out[q.id] = fix(q, v);
    else if (q.type === 'repeat' && Array.isArray(v) && (q.fields ?? []).some((k) => k.type === 'file_upload' && k.ai)) {
      out[q.id] = v.map((r) => {
        if (!r || typeof r !== 'object') return r;
        const nr = { ...r };
        for (const k of q.fields ?? []) if (k.type === 'file_upload') nr[k.id] = fix(k, r[k.id]);
        return nr;
      });
    }
  }
  return out;
}
export function aiFlags(f) {
  const ai = f?.ai;
  if (ai?.failed) return ["The AI check didn't finish for this file"];
  if (!ai || !ai.fields || typeof ai.fields !== 'object') return [];
  const fields = ai.fields;
  const out = [];
  const el = fields.elbrit_summary && typeof fields.elbrit_summary === 'object' ? fields.elbrit_summary : null;
  if (el && el.lines) {
    if (!el.elbrit) out.push(`No Elbrit medicine found (${el.lines} ${el.lines === 1 ? 'line' : 'lines'} read)`);
    else if (el.others) {
      const names = [];
      for (const [k, rows] of Object.entries(fields)) {
        if (AI_HIDDEN(k) || !Array.isArray(rows)) continue;
        for (const r of rows) {
          if (!r || typeof r !== 'object' || r.elbrit_product) continue;
          const t = Object.entries(r).find(([c, x]) => c !== 'elbrit_product' && typeof x === 'string' && /[A-Za-z]/.test(x));
          if (t && names.length < 6) names.push(t[1]);
        }
      }
      out.push(`${el.others} ${el.others === 1 ? "line isn't" : "lines aren't"} Elbrit${names.length ? `: ${names.join(', ')}` : ''}`);
    }
  }
  if (ai.state === 'clerk' && String(ai.why || '').trim()) out.push(`AI check: ${String(ai.why).trim()}`);
  const missing = Object.entries(fields).filter(([k, x]) => !AI_HIDDEN(k) && !Array.isArray(x) && (x == null || String(x).trim() === '')).map(([k]) => aiWord(k));
  if (missing.length) out.push(`Not found: ${missing.join(', ')}`);
  return out;
}
/* what the rep corrected: {fields: {key: [old, new]}, rows: [[index, product, column, old, new]]} */
export function aiEdits(f) {
  const ai = f?.ai;
  const now = ai?.fields, was = ai?.orig;
  if (!now || !was) return null;
  const fields = {};
  const rows = [];
  for (const [k, v] of Object.entries(now)) {
    if (AI_HIDDEN(k)) continue;
    if (Array.isArray(v)) {
      const old = Array.isArray(was[k]) ? was[k] : [];
      v.forEach((r, i) => {
        if (!r || typeof r !== 'object') return;
        const o = old[i] && typeof old[i] === 'object' ? old[i] : {};
        const name = r.elbrit_product || Object.values(r).find((x) => typeof x === 'string' && /[A-Za-z]/.test(x)) || '';
        for (const c of Object.keys(r)) {
          /* 1 Dec 2026 · a product the rep picked for a line (no Elbrit product was found) is kept as an edit */
          if (c === 'elbrit_product' && !(o.elbrit_product == null && r.elbrit_product)) continue;
          const a = o[c] == null ? '' : String(o[c]), b = r[c] == null ? '' : String(r[c]);
          if (a !== b) rows.push([i, String(name), c, a, b]);
        }
      });
    } else {
      const a = was[k] == null ? '' : String(was[k]), b = v == null ? '' : String(v);
      if (a !== b) fields[k] = [a, b];
    }
  }
  return Object.keys(fields).length || rows.length ? { fields, rows } : null;
}
export function aiCheck(f) {
  if (!f?.ai) return null;
  const iss = aiIssues(f);
  const edits = aiEdits(f);
  const out = {};
  if (iss.length) {
    out.flags = iss.map((i) => (i.name ? `${i.text}: ${i.name}` : i.text));
    out.issues = iss.map((i) => ({ t: i.detail || i.text, at: i.at.file ? 'file' : i.at.field ? `field:${i.at.field}` : `row:${i.at.list}:${i.at.row}${i.at.col ? `:${i.at.col}` : ''}`, ...(i.name ? { name: i.name } : {}), res: i.res || (i.fixed ? 'Edited' : '') }));
    out.reason = iss.map((i) => `${i.name || i.text}: ${i.res || (i.fixed ? 'edited' : '—')}`).join('; ').slice(0, 1500);
  }
  if (edits) out.edits = edits;
  const removed = aiRemoved(f);
  if (removed.length) out.removed = removed.slice(0, 100);
  return Object.keys(out).length ? out : null;
}
/* 29 Nov 2026 · the approver's view of a file: the AI's read as kept by the ERP, with the rep's corrections (the file's
   `check.edits`) put back on — `orig` stays the AI's, so the corrected cells show as edited (yellow) */
export function reviewFile(file, read) {
  if (!file || !read || !read.fields || typeof read.fields !== 'object') return null;
  const orig = read.fields;
  const fields = JSON.parse(JSON.stringify(orig));
  const ed = file.check && typeof file.check === 'object' ? file.check.edits : null;
  if (ed && typeof ed === 'object') {
    Object.entries(ed.fields || {}).forEach(([k, p]) => {
      if (Array.isArray(p)) fields[k] = p[1];
    });
    (Array.isArray(ed.rows) ? ed.rows : []).forEach((e) => {
      if (!Array.isArray(e)) return;
      const list = Object.values(fields).find((v) => Array.isArray(v) && v[e[0]] && typeof v[e[0]] === 'object');
      if (list) list[e[0]][e[2]] = e[4];
    });
  }
  /* 2 Dec 2026 · and the rep's answers to the AI's questions (a line "Not Elbrit", an Elbrit product picked, why a blank
     cell is blank), back from the file's check.issues — so the approver sees "Not Elbrit" where the rep said so, and
     can change it in Edit and approve. A line's answer is kept for its pick (p:) and its row (r:) issue alike. */
  const res = {};
  const iss = file.check && typeof file.check === 'object' && Array.isArray(file.check.issues) ? file.check.issues : [];
  iss.forEach((x) => {
    if (!x || !x.res || typeof x.at !== 'string') return;
    const p = x.at.split(':');
    if (p[0] === 'row' && p.length === 3) {
      res[`p:${p[1]}:${p[2]}`] = x.res;
      res[`r:${p[1]}:${p[2]}`] = x.res;
    } else if (p[0] === 'row' && p.length >= 4) res[`c:${p[1]}:${p[2]}:${p.slice(3).join(':')}`] = x.res;
  });
  return { url: file.url, name: file.name, size: file.size || 0, ai: { state: read.state || '', why: read.why || '', redo: 0, fields, orig, ...(Object.keys(res).length ? { res } : {}), ...(read.erp && typeof read.erp === 'object' ? { erp: read.erp } : {}) } };
}

const fileOut = (f) => {
  const c = aiCheck(f) || (f.check && typeof f.check === 'object' ? f.check : null);
  return { url: f.url, name: f.name, size: f.size || 0, ...(f.read_of ? { read_of: f.read_of } : {}), ...(c ? { check: c } : {}) };
};

/* 27 Nov 2026 · a Repeated group: enough entries, and every required question in every entry answered */
function repeatProblem(q, v) {
  const lv = repeatList(q, v);
  const rows = Array.isArray(lv) ? lv : [];
  const filled = repeatRows(rows);
  const noun = repeatNoun(q);
  const min = Math.max(q.required ? 1 : 0, Number(q.min) || 0);
  if (!filled.length) return min ? (min > 1 ? `Add at least ${min} ${repeatPlural(noun)} to continue.` : `Add at least one ${noun} to continue.`) : null;
  if (filled.length < min) return `Add at least ${min} ${repeatPlural(noun)} to continue.`;
  if (q.max && filled.length > q.max) return `You can add up to ${q.max} ${repeatPlural(noun)} here.`;
  let n = 0;
  if (q.table) {
    /* 5 Dec 2026 · a row is a medicine, a distributor or a doctor (its name beside its ID) */
    const pk = (q.fields ?? []).find((k) => k.pick === 'product' || k.pick === 'distributor' || k.pick === 'doctor') || q.fields?.[0];
    const rowNoun = pk?.pick === 'doctor' ? 'doctor' : pk?.pick === 'distributor' ? 'distributor' : 'medicine';
    const seen = new Set();
    for (const r of filled) {
      n += 1;
      const id = pk && r[pk.id];
      const name = (pk && r[`${pk.id}_label`]) || id;
      if (!id) return `Row ${n}: pick the ${rowNoun}.`;
      if (seen.has(id)) return `${name} is in the table twice.`;
      seen.add(id);
      for (const k of q.fields ?? []) {
        if (k === pk) continue;
        if (isEmpty(r[k.id])) {
          if (k.required) return `${name}: type the ${String(k.label || 'number').toLowerCase()}.`;
        } else if (!/^\d+(\.\d+)?$/.test(String(r[k.id]).trim())) return `${name} · ${k.label}: a number, for example 12.`;
      }
    }
    return null;
  }
  for (const r of rows) {
    if (!filled.includes(r)) continue;
    n += 1;
    for (const k of q.fields ?? []) {
      const p = answerProblem(k, r[k.id], r); /* 28 Nov 2026: the entry itself, for timings linked to its map */
      if (p) return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${n} · ${k.label}: ${p}`;
    }
  }
  return null;
}

/* Every question's problem, keyed by id — empty when the form may be sent. */
export function formProblems(questions, answers) {
  const out = {};
  for (const q of questions) {
    const p = answerProblem(q, answers?.[q.id], answers);
    if (p) out[q.id] = p;
  }
  return out;
}

/* The answers as survey_submit_response takes them (§4): files as
   {url, name, size}, numbers as numbers, nothing for an unanswered one. */
export function toPayload(questions, answers) {
  const out = {};
  for (const q of questions) {
    const v = answers?.[q.id];
    if (isEmpty(v)) continue;
    if (q.type === 'file_upload') out[q.id] = v.map(fileOut);
    else if (q.type === 'number') out[q.id] = Number(v);
    else if (q.type === 'repeat') {
      const rows = repeatRows(repeatList(q, v)).map((r) => {
        const one = {};
        for (const k of q.fields ?? []) {
          const x = r[k.id];
          if (isEmpty(x)) continue;
          one[k.id] = k.type === 'file_upload' ? x.map(fileOut) : k.type === 'number' ? Number(x) : x;
        }
        return one;
      });
      if (rows.length) out[q.id] = rows;
    }
    else out[q.id] = v;
  }
  return out;
}

/* One answer as a line of text — done and missed responses, read-only. */
export function answerText(q, v) {
  if (isEmpty(v)) return '—';
  if (q.type === 'checkboxes' || q.type === 'days') return v.join(', ');
  if (q.type === 'login') {
    const ex = loginExceptions(v), note = String(v.reason ?? '').trim();
    return [v.url, v.login, v.password].filter(Boolean).join(' · ') + (v.verified || v.test?.result === 'verified' ? ' · Verified' : v.test ? ' · Not verified' : '') + (ex.length ? ` · ${ex.join(', ')}` : '') + (note ? ` — ${note}` : '');
  }
  if (q.type === 'timings') return timingsText(v);
  if (q.type === 'repeat') {
    const rows = repeatRows(repeatList(q, v));
    if (!rows.length) return '—';
    if (q.table) {
      /* 4 Dec 2026 · a table: "BRITVIT: Sales 20 · Closing 6", one line per row (a distributor / doctor by its name) */
      const [pk, ...cols] = q.fields ?? [];
      return rows.map((r) => `${r[`${pk?.id}_label`] || r[pk?.id] || '—'}: ${cols.map((k) => `${k.label} ${isEmpty(r[k.id]) ? '—' : r[k.id]}`).join(' · ')}`).join('\n');
    }
    return rows
      .map((r, i) => `${i + 1}. ${(q.fields ?? []).map((k) => (isEmpty(r[k.id]) ? '' : answerText(k, r[k.id]))).filter(Boolean).join(' · ')}`)
      .join('\n');
  }
  if (q.type === 'file_upload') return v.map((f) => f.name + (f.check?.reason ? ` (why: ${f.check.reason})` : '')).join(', ');
  if (q.type === 'map_location') return Array.isArray(v) ? v.map(mapText).filter(Boolean).join('\n') : mapText(v); /* 26 Nov 2026: Separated — a list */
  if (q.type === 'rating') return `${v} of ${scaleRange(q).max} stars`;
  if (q.type === 'linear_scale') return `${v} (scale ${scaleRange(q).min}–${scaleRange(q).max})`;
  /* 4 Dec 2026 · a date reads as the rest of the app writes it: 20/11/2026 */
  if (q.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v).split('-').reverse().join('/');
  return String(v);
}

/* ---- surveys, per campaign ---- */

/* §3 settings.target, as the screens name the people in a survey. */
export const TARGET = {
  Doctor: { one: 'doctor', many: 'doctors', Many: 'Doctors' },
  Distributor: { one: 'distributor', many: 'distributors', Many: 'Distributors' },
  Employees: { one: 'person', many: 'people', Many: 'Employees' },
};
/* A survey about another DocType or a list ("DocType" target): its own noun,
   as Survey Center named it (about.noun, e.g. "chemist" / "supplier"). */
export const targetOf = (t, about) => {
  if (t === 'DocType') {
    const one = String(about?.noun || about?.label || about?.doctype || 'record').trim().toLowerCase() || 'record';
    const many = /s$/.test(one) ? one : `${one}s`;
    return { one, many, Many: many.charAt(0).toUpperCase() + many.slice(1) };
  }
  return TARGET[t] ?? TARGET.Employees;
};

/* A row's state on screen: the ERP's state, with a todo that has a draft on
   this device shown as "Saved". */
export const ROW_LABEL = { new: 'Not started', draft: 'Saved', done: 'Submitted', missed: 'Missed', returned: 'Returned' };
export const ROW_TONE = { new: 'neutral', draft: 'warning', done: 'success', missed: 'neutral', returned: 'danger' };

export function rowState(r, drafts) {
  if (r.state === 'done') return 'done';
  if (r.state === 'missed') return 'missed';
  return drafts?.[r.response] ? 'draft' : 'new';
}

/* survey_my_list → one survey per campaign:
 *   { campaign, title, description, due_date, from, questions, target,
 *     survey_type, tagging, rows: [response rows], selfTag, open, state }
 * `state`: todo (something left, still open), done (every row submitted),
 * missed (closed with something unsent). A Self-tag campaign that is still
 * open comes in `selftag` even before any response exists. */
export function surveysFromMyList(list) {
  const by = new Map();
  const get = (src) => {
    if (!by.has(src.campaign)) {
      by.set(src.campaign, {
        campaign: src.campaign,
        title: src.title,
        description: src.description ?? '',
        due_date: src.due_date ?? null,
        from: src.from ?? '',
        questions: src.questions ?? [],
        target: src.target || 'Employees',
        survey_type: src.survey_type ?? '',
        tagging: src.tagging ?? '',
        /* Survey Center's additions: an announcement (kind + its message),
           what a DocType / list survey is about, and the View above the
           questions. Each row keeps its own `values` for the {#fields}. */
        kind: src.kind === 'announcement' ? 'announcement' : 'survey',
        announcement: src.announcement ?? null,
        about: src.about ?? null,
        summary: src.summary ?? '',
        /* 27 Nov 2026 · Survey Studio: how this employee gets records, the limits, the card's fields */
        studio: src.studio ?? null,
        /* 3 Dec 2026 · Prescriptions for a product: the product the AI looks for, the not-found message */
        rx: src.rx ?? null,
        rows: [],
        selfTagOpen: false,
      });
    }
    return by.get(src.campaign);
  };
  for (const r of list?.surveys ?? []) {
    const g = get(r);
    g.rows.push(r);
    if (!g.summary && r.summary) g.summary = r.summary;
    if (!g.about && r.about) g.about = r.about;
    if (!g.studio && r.studio) g.studio = r.studio;
    if (!g.rx && r.rx) g.rx = r.rx;
  }
  for (const s of list?.selftag ?? []) {
    const g = get({ ...s, tagging: 'Self-tag' });
    g.tagging = 'Self-tag';
    g.selfTagOpen = true;
    if (!g.rx && s.rx) g.rx = s.rx;
    if (!g.studio && s.studio) g.studio = s.studio;
  }
  return [...by.values()].map((g) => {
    const left = g.rows.filter((r) => r.state === 'todo').length;
    const done = g.rows.filter((r) => r.state === 'done').length;
    const missed = g.rows.filter((r) => r.state === 'missed').length;
    /* Something to answer; or an open Self-tag survey nobody was added to
       yet. An open Self-tag survey whose added rows are all sent counts as
       done — more can still be added (`open`). */
    let state = 'done';
    if (left > 0 || (g.selfTagOpen && g.rows.length === 0)) state = 'todo';
    else if (missed > 0) state = 'missed';
    const open = g.selfTagOpen || left > 0;
    return { ...g, left, done, missed, total: g.rows.length, open, state, selfTag: g.tagging === 'Self-tag' };
  });
}

/* Days from today to the due date (negative once past). */
export function daysLeft(today, due) {
  if (!today || !due) return null;
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(d) {
  if (!d) return '';
  return `${Number(String(d).slice(8, 10))} ${MONTHS[Number(String(d).slice(5, 7)) - 1] ?? ''}`;
}

export function dueText(today, due) {
  const n = daysLeft(today, due);
  if (n == null) return 'No due date';
  if (n < 0) return `Overdue · was due ${shortDate(due)}`;
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  return `Due ${shortDate(due)} · ${n} days`;
}

/* The circle's label: the title's first one or two words, trimmed to fit
   under a 56px ring. The full title goes in the tile's aria-label. */
/* 26 Nov 2026 · short names that tell surveys apart. When titles give the same short name, the words they share
   at the start / end are dropped ("ZZ Test – Prescription" / "ZZ Test – Distributor login" → "Prescripti…" /
   "Distributor"), again inside any group still the same; what is still the same is numbered. */
export function distinctNames(titles, max = 11) {
  const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const words = titles.map((t) => String(t ?? '').replace(/[—–:|()-]+/g, ' ').split(/\s+/).filter(Boolean));
  const names = titles.map((t) => shortName(t, max));
  for (let pass = 0; pass < 3; pass += 1) {
    const groups = {};
    names.forEach((n, i) => { (groups[n] = groups[n] || []).push(i); });
    let moved = false;
    Object.values(groups).forEach((idx) => {
      if (idx.length < 2) return;
      const W = idx.map((i) => words[i]);
      let p = 0;
      while (W.every((w) => p < w.length && eq(w[p], W[0][p]))) p += 1;
      let q = 0;
      while (W.every((w) => q < w.length - p && eq(w[w.length - 1 - q], W[0][W[0].length - 1 - q]))) q += 1;
      if (!p && !q) return;
      idx.forEach((i) => {
        const mid = words[i].slice(p, words[i].length - q);
        if (mid.length) { words[i] = mid; names[i] = shortName(mid.join(' '), max); moved = true; }
      });
    });
    if (!moved) break;
  }
  const count = {};
  names.forEach((n) => { count[n] = (count[n] || 0) + 1; });
  const at = {};
  return names.map((n) => {
    if (count[n] < 2) return n;
    at[n] = (at[n] || 0) + 1;
    return `${n.length > max - 2 ? `${n.slice(0, max - 3)}…` : n} ${at[n]}`;
  });
}

export function shortName(title, max = 11) {
  /* 14 Dec 2026 · a lone "-" ("OPD - CALBRIT 60K") is not a word: the circle said "OPD -" */
  const words = String(title ?? '').replace(/[—–:|(].*$/, '').trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (!words.length) return 'Survey';
  const two = words.slice(0, 2).join(' ');
  const pick = two.length <= max ? two : words[0];
  return pick.length <= max ? pick : `${pick.slice(0, max - 1)}…`;
}
