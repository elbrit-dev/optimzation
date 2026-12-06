/* 1 Dec 2026 · THE SURVEY APPROVALS AS THE SHARED APPROVAL LAYOUT'S ITEMS (share/src/app/approval-layout).

   The ERP's list (survey_approval, action list) gives one row per answer waiting for the signed-in approver (or
   decided by them). Each row becomes a layout item:

     title      the doctor / distributor it is about (the rep, for a survey about the employee)
     subtitle   the survey · its HQ
     person     the rep · team: the rep's HQ · day: the day it was sent
     type       the survey (its kind — prescription, statement, location, login, answers — gives the icon)
     note       the AI check: red (AI flagged, with its reason) or green (AI clear)
     questions  for the reject reasons: one per question, worded by its type
     row        the ERP row itself, for the detail and the editor

   Only what waits for the approver is shown (a manager's or one level of a chain): every item sits at level 0, and
   so does the viewer. Pure functions — no React, no fetching. */

import { aiCheck } from './shape';

export const KINDS = {
  rx: { icon: '℞', color: '#2563eb', label: 'Prescription' },
  statement: { icon: '▤', color: '#7c3aed', label: 'Statement' },
  file: { icon: '▤', color: '#7c3aed', label: 'File' },
  location: { icon: '⌖', color: '#16a34a', label: 'Location' },
  login: { icon: '⚿', color: '#d97706', label: 'Login' },
  answers: { icon: '★', color: '#0e7490', label: 'Answers' },
};

const inner = (q) => (Array.isArray(q?.fields) ? q.fields : []);
const typesOf = (qs) => (qs || []).flatMap((q) => [q?.type, ...inner(q).map((k) => k?.type)]).filter(Boolean);

/* what kind of survey it is, from its questions */
export function kindOf(questions) {
  const qs = questions || [];
  const t = typesOf(qs);
  const files = qs.flatMap((q) => [q, ...inner(q)]).filter((q) => q?.type === 'file_upload');
  if (files.some((q) => q?.ai?.kind === 'prescription' || /prescription|\brx\b/i.test(q?.label || ''))) return 'rx';
  if (files.some((q) => /statement/i.test(q?.label || ''))) return 'statement';
  if (files.length) return 'file';
  if (t.includes('map_location')) return 'location';
  if (t.includes('login')) return 'login';
  return 'answers';
}

/* the questions of the row: the survey's own (with their options), else what the answers say of themselves */
export function questionsOf(row, forms) {
  const qs = forms?.[row?.campaign];
  if (Array.isArray(qs) && qs.length) return qs.filter((q) => q && q.type !== 'erp_info' && q.type !== 'section');
  /* 5 Dec 2026 · a table answer says so (table, and its rows' kind in fields[].pick) — it shows as the table */
  return (row?.answers || []).filter(Boolean).map((a) => ({ id: a.id, type: a.type, label: a.label, fields: a.fields || [], ...(a.of ? { of: a.of } : {}), ...(a.table ? { table: a.table } : {}) }));
}

export const answerOf = (row, id) => (row?.answers || []).find((a) => a && a.id === id)?.answer;

/* "{#lead_name}'s clinic" → "Dr A K Jaiswal's clinic" */
export const fillLabel = (t, sub) => String(t || '').replace(/\{#\s*(\w+)\s*\}/g, (m, k) => (/name/i.test(k) && sub?.label ? sub.label : '…'));

/* the reject reason a question gives (data/reasons.js words it "<title> · <reason>") */
function reasonType(q) {
  const t = q?.type;
  if (t === 'file_upload') return { type: 'photo' };
  if (t === 'map_location') return { type: 'map' };
  if (t === 'repeat') return inner(q).some((k) => k?.type === 'map_location') ? { type: 'map' } : { type: 'text' };
  if (t === 'rating' || t === 'linear_scale') return { type: 'number', rejectReason: "rating doesn't look right" };
  if (t === 'number') return { type: 'number' };
  if (t === 'multiple_choice' || t === 'dropdown') return { type: 'choice' };
  if (t === 'checkboxes' || t === 'days') return { type: 'multi' };
  if (t === 'date') return { type: 'date' };
  if (t === 'timings') return { type: 'text', rejectReason: 'timings look wrong' };
  if (t === 'login') return { type: 'text', rejectReason: "login doesn't work" };
  return { type: 'text' };
}

/* the general reasons, by what the answer is about */
export function generalReasons(row) {
  const d = String(row?.subject?.doctype || '');
  const wrong = !row?.subject?.name ? null : /doctor|lead/i.test(d) ? 'Wrong doctor' : /customer|distributor/i.test(d) ? 'Wrong distributor' : 'Wrong record';
  return [wrong, 'Duplicate'].filter(Boolean);
}

/* the AI check of the answer, as the layout's note and checks */
function aiOf(row) {
  const ai = row?.ai && typeof row.ai === 'object' ? row.ai : {};
  const why = String(ai.why || '').trim();
  if (ai.state === 'clerk') {
    const parts = why ? why.split(/;\s*/).filter(Boolean) : ['The AI could not clear it'];
    return { note: { tone: 'danger', text: parts[0] }, checks: parts.map((t) => ({ ok: false, text: t })) };
  }
  if (ai.state === 'clear') return { note: { tone: 'success', text: 'AI clear' }, checks: [{ ok: true, text: why || 'Every file passed its checks' }] };
  if (ai.state === 'waiting') return { note: null, checks: [{ ok: true, text: why || 'The AI is still reading the files' }] };
  return { note: null, checks: [] };
}

/* 3 Dec 2026 · A PRESCRIPTIONS ANSWER (row.rx = { product, photos: [{ found, anyway, how, read, date }] }): the row's
   line says the one thing to look at — the product not found (red, AI flagged), a doctor the rep picked (amber), or the
   product on it (green); the card's checks give the product line, the doctor line and the date */
export function rxLines(row) {
  const rx = row?.rx;
  const ph = Array.isArray(rx?.photos) ? rx.photos : [];
  if (!rx || !ph.length) return null;
  const product = rx.product || 'the product';
  const rep = String(row.rep || 'the rep').split(' ')[0];
  const nf = ph.filter((p) => !p.found);
  const picked = ph.filter((p) => p.how === 'rep');
  const many = ph.length > 1;
  const checks = [];
  checks.push(
    nf.length
      ? { ok: false, text: `${product} not found${many ? ` on ${nf.length} of ${ph.length}` : ''} · ${rep} sent ${nf.length === 1 ? 'it' : 'them'} anyway` }
      : { ok: true, text: `${product} on ${many ? `all ${ph.length} prescriptions` : 'it'}` },
  );
  ph.forEach((p, i) => {
    const where = many ? `Prescription ${i + 1}: ` : '';
    const read = String(p.read || '').trim();
    checks.push({ ok: true, text: `${where}${p.how === 'rep' ? `Doctor picked by ${rep}` : 'Doctor found by the AI'}${read ? ` (read “${read}”)` : p.how === 'rep' ? ' (name not readable)' : ''}` });
    if (p.date) checks.push({ ok: true, text: `${where}Date on it: ${p.date}` });
  });
  const note = nf.length
    ? { tone: 'danger', text: `${product} not found${many ? ` · ${nf.length} of ${ph.length}` : ''}` }
    : picked.length
      ? { tone: 'warning', text: `Doctor picked by ${rep}` }
      : { tone: 'success', text: `${product} on it` };
  /* 4 Dec 2026 · each photo's own lines (the card shows the ones of the photo on screen): the product on it, the
     doctor, the date — never the other photos' */
  const byUrl = {};
  ph.forEach((p) => {
    if (!p?.url) return;
    const read = String(p.read || '').trim();
    byUrl[p.url] = [
      p.found ? { ok: true, text: `${product} on it` } : { ok: false, text: `${product} not found${p.anyway ? ` · ${rep} sent it anyway` : ''}` },
      { ok: true, text: `${p.how === 'rep' ? `Doctor picked by ${rep}` : 'Doctor found by the AI'}${read ? ` (read “${read}”)` : p.how === 'rep' ? ' (name not readable)' : ''}` },
      ...(p.date ? [{ ok: true, text: `Date on it: ${p.date}` }] : []),
      /* 5 Dec 2026 · how many of the product (the rep's count when they changed the AI's) */
      ...(p.found && p.qty != null
        ? [{ ok: true, text: `${p.qty} × ${product}${p.qty_ai != null && Number(p.qty_ai) !== Number(p.qty) ? ` · ${rep} changed it (AI counted ${p.qty_ai})` : ' · counted by the AI'}` }]
        : []),
    ];
  });
  return { note, checks, product, rep, byUrl };
}

const STATE = { Approved: 'approved', Rejected: 'rejected', Returned: 'rejected' };

export function toItem(row, forms) {
  const qs = questionsOf(row, forms);
  const kind = kindOf(qs);
  const k = KINDS[kind];
  const sub = row?.subject || {};
  const about = sub.label || sub.name || '';
  const rx = rxLines(row);
  const { note, checks } = rx || aiOf(row);
  const answered = qs.filter((q) => {
    const v = answerOf(row, q.id);
    return v != null && v !== '' && !(Array.isArray(v) && !v.length);
  });
  const questions = answered.map((q) => ({ id: q.id, title: fillLabel(q.label, sub) || 'A question', ...reasonType(q) }));
  return {
    /* 3 Dec 2026 · a prescriptions answer: Reject's reasons "From the AI" are the two things the AI checks */
    ...(rx
      ? {
          rejectReasons: [
            { key: 'ai', label: 'From the AI', reasons: [{ text: `${rx.product} not on the prescription` }, { text: 'Doctor doesn’t match the photo' }] },
            { key: 'question', label: 'A question is wrong', reasons: questions.map((q, i) => ({ text: `${q.title} · unclear or wrong photo`, question: q.id, n: i + 1 })) },
            { key: 'general', label: 'General', reasons: [{ text: 'Duplicate' }, { text: 'Not a prescription' }] },
          ],
        }
      : {}),
    id: row.response,
    title: about || row.rep || 'Answer',
    subtitle: [row.title, sub.hq || ''].filter(Boolean).join(' · '),
    person: { id: row.rep_id || row.rep || 'someone', name: row.rep || row.rep_id || 'Someone' },
    team: row.rep_hq ? { id: row.rep_hq, name: row.rep_hq } : { id: 'none', name: 'No HQ' },
    type: { id: row.campaign, name: row.title || row.campaign, icon: k.icon, color: k.color, kind },
    day: String(row.submitted_on || '').slice(0, 10),
    level: 0,
    state: STATE[row.status] || 'pending',
    reason: row.status === 'Rejected' || row.status === 'Returned' ? row.note || '' : undefined,
    note: row.auto ? { tone: 'success', text: 'Approved by the AI' } : note,
    checks,
    /* 4 Dec 2026 · a prescriptions answer: each photo's own checks, by its address */
    ...(rx ? { photoChecks: rx.byUrl } : {}),
    questions,
    canEdit: Boolean(row.can_edit ?? 1) && answered.some((q) => q.type !== 'login'),
    /* 2026-12-02 · the survey's Reject: "redo" sends it back to whoever last edited it (back_to: that approver, else the rep) */
    redo: row.reject === 'redo' ? { to: row.back_to || row.rep || 'the rep' } : null,
    sentBack: row.back && typeof row.back === 'object' ? row.back : null,
    row,
  };
}

export function toItems(list, forms) {
  return (list || []).filter((r) => r && r.response).map((r) => toItem(r, forms));
}

/* ---- the answer files ---- */
export const isFile = (x) => Boolean(x && typeof x === 'object' && x.url);
export const IMG_RX = /\.(png|jpe?g|webp|gif|heic|heif)(\?|$)/i;

/* every file of the answer: [read key, file, where] — a file question (its id), or a file inside a group's entry
   (`group.field`, as the ERP keeps its reads) — "Entry 2 · Statement" */
export function filesOf(row) {
  return (row?.answers || []).flatMap((a) => {
    if (!a) return [];
    if (a.type === 'repeat' && Array.isArray(a.answer)) {
      const kids = inner(a);
      return a.answer.flatMap((rw, n) =>
        rw && typeof rw === 'object'
          ? Object.entries(rw).flatMap(([kid, v]) => {
              const k = kids.find((x) => x && x.id === kid);
              return Array.isArray(v) ? v.filter(isFile).map((x) => [`${a.id}.${kid}`, x, `${a.answer.length > 1 ? `Entry ${n + 1} · ` : ''}${k?.label || ''}`.replace(/ · $/, '')]) : [];
            })
          : [],
      );
    }
    return Array.isArray(a.answer) ? a.answer.filter(isFile).map((x) => [a.id, x, '']) : [];
  });
}

/* every pinned place of the answer (a map question, or one inside each group entry) */
export function placesOf(row) {
  const pt = (v) => (v && typeof v === 'object' && v.lat != null && v.lng != null ? v : null);
  return (row?.answers || []).flatMap((a) => {
    if (!a) return [];
    if (a.type === 'map_location') return (Array.isArray(a.answer) ? a.answer : [a.answer]).map(pt).filter(Boolean);
    if (a.type === 'repeat' && Array.isArray(a.answer)) {
      const maps = inner(a).filter((k) => k?.type === 'map_location').map((k) => k.id);
      return a.answer.flatMap((rw) => (rw && typeof rw === 'object' ? maps.flatMap((id) => (Array.isArray(rw[id]) ? rw[id] : [rw[id]]).map(pt).filter(Boolean)) : []));
    }
    return [];
  });
}

/* ---- Edit and approve ---- */

/* the answers the approver changed, as the ERP takes them: [{ id, answer }] */
export function changedAnswers(row, values) {
  const out = [];
  for (const a of row?.answers || []) {
    if (!a || !(a.id in (values || {}))) continue;
    if (JSON.stringify(values[a.id] ?? null) !== JSON.stringify(a.answer ?? null)) out.push({ id: a.id, answer: values[a.id] });
  }
  return out;
}

/* a file the approver corrected (it carries `ai`, from reviewFile, and `touched`), back as the answer keeps it: the
   rep's file with its check's `edits` worked out again — AI read vs now (the rep's and the approver's corrections).
   A file the approver didn't touch goes back exactly as it was. */
export function fileBack(f) {
  if (!f || typeof f !== 'object') return f;
  if (!f.touched) {
    if (!('ai' in f)) return f;
    const { ai, ...kept } = f; // eslint-disable-line no-unused-vars
    return kept;
  }
  const { ai, touched, ...rest } = f; // eslint-disable-line no-unused-vars
  /* the check worked out again from the corrected read: its edits (AI read vs now) and the answers to its questions
     (a line Not Elbrit / which Elbrit product) — what the approver changed in Edit and approve */
  const c = ai ? aiCheck({ ...rest, ai }) || {} : {};
  const check = { ...(rest.check && typeof rest.check === 'object' ? rest.check : {}), ...c };
  if (!c.edits) delete check.edits;
  const out = { ...rest };
  if (Object.keys(check).length) out.check = check;
  else delete out.check;
  return out;
}

/* the editor's values back as answers: corrected files put back (a file question, or files inside group entries) */
export function valuesBack(values) {
  const back = (v) => (Array.isArray(v) ? v.map((x) => (isFile(x) ? fileBack(x) : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, back(y)])) : x)) : v);
  return Object.fromEntries(Object.entries(values || {}).map(([k, v]) => [k, back(v)]));
}
