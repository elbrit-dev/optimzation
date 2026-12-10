/* The rep-side survey API, played in memory — the shapes of
 * SURVEYS_CONTEXT.md §4, the rules of the ERP's server scripts:
 *
 *   getMyList()                    survey_my_list
 *   getMySubjects(campaign, q)     survey_my_subjects
 *   startSubject(campaign, name)   survey_start_subject
 *   uploadFile(file, onProgress)   upload_file (is_private = 1)
 *   submitResponse(response, a)    survey_submit_response
 *
 * State lives for the session: adding distributors and submitting really
 * change what the next call returns. Small delays so loading states show.
 * `scenario: 'error'` makes every call fail, as an unreachable ERP would. */

import { CAMPAIGNS, DISTRIBUTORS, DOCTORS, MOCK_TODAY, ROLES, seedResponses } from './mockData';
import { answerProblem, fileProblem, toPayload } from './shape';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createMockApi({ role = 'BE', scenario = 'normal', today = MOCK_TODAY, delay = 400 } = {}) {
  /* 26 Nov 2026 · answers waiting for this approver (survey_approval) */
  const approvals = [
    {
      response: 'SR-MOCK-A1', campaign: 'SC-2026-0040', title: 'Distributor stock check', rep: 'Ravi Kumar', rep_id: 'E-R1', submitted_on: '2026-11-25 10:12', waited: 1, days: 3, overdue: 0,
      subject: { doctype: 'Customer', name: 'Ganga Pharma Agencies', label: 'Ganga Pharma Agencies', code: 'D-2041', hq: 'Lucknow' },
      status: 'Pending', ai: { state: 'clerk', why: 'Invoice: Not met: total min' }, approver: 'You', rep_hq: 'Lucknow', can_edit: 1,
      answers: [{ id: 'q1', label: 'Units in stock', type: 'number', answer: 38 }, { id: 'q2', label: 'Any expiry within 90 days?', type: 'multiple_choice', answer: 'No' }],
    },
    {
      response: 'SR-MOCK-A2', campaign: 'SC-2026-0040', title: 'Distributor stock check', rep: 'Ravi Kumar', rep_id: 'E-R1', submitted_on: '2026-11-25 09:40', waited: 1, days: 3, overdue: 0,
      subject: { doctype: 'Customer', name: 'Shree Medicos', label: 'Shree Medicos', code: 'D-2050', hq: 'Lucknow' },
      status: 'Pending', ai: { state: 'none' }, approver: 'You', rep_hq: 'Lucknow', can_edit: 1, answers: [{ id: 'q1', label: 'Units in stock', type: 'number', answer: 12 }],
    },
    /* 3 Dec 2026 · prescriptions answers: one without CALBRIT 60K (sent anyway), one whose doctor the rep picked */
    {
      response: 'SR-MOCK-RX1', campaign: 'SC-2026-RX01', title: 'CALBRIT 60K prescriptions', rep: 'Rahul Verma', rep_id: 'E-RV', submitted_on: '2026-11-29 10:42', waited: 1, days: 2, overdue: 0,
      subject: { doctype: 'Lead', name: 'RXL-5', label: 'Dr Meera Joshi', code: 'D-1005', hq: 'HQ-Varanasi' }, status: 'Pending', ai: { state: 'clerk', why: 'Photo of the prescription: Not met: CALBRIT 60K is on it' },
      approver: 'You', rep_hq: 'Varanasi', can_edit: 1, rx: { product: 'CALBRIT 60K', photos: [{ url: '/private/files/rx-meera.jpg', read: 'Dr. Meera Joshi', date: '26/11/2026', how: 'ai', found: 0, checked: 1, anyway: 1 }] },
      answers: [{ id: 'rx_photo', label: 'Photo of the prescription', type: 'file_upload', answer: [{ url: '/private/files/rx-meera.jpg', name: 'rx-meera.jpg', size: 120000 }] }],
    },
    {
      response: 'SR-MOCK-RX2', campaign: 'SC-2026-RX01', title: 'CALBRIT 60K prescriptions', rep: 'Rahul Verma', rep_id: 'E-RV', submitted_on: '2026-11-29 10:40', waited: 1, days: 2, overdue: 0,
      subject: { doctype: 'Lead', name: 'RXL-1', label: 'Dr Sanjay Gupta', code: 'D-1001', hq: 'HQ-Varanasi' }, status: 'Pending', ai: { state: 'clear', why: 'Clear: every file passed its checks' },
      approver: 'You', rep_hq: 'Varanasi', can_edit: 1, rx: { product: 'CALBRIT 60K', photos: [{ url: '/private/files/rx-gupta.jpg', read: 'Dr. S. Gupta', date: '28/11/2026', how: 'rep', found: 1, checked: 1, anyway: 0, qty: 6, qty_ai: 8 }] },
      answers: [{ id: 'rx_photo', label: 'Photo of the prescription', type: 'file_upload', answer: [{ url: '/private/files/rx-gupta.jpg', name: 'rx-gupta.jpg', size: 98000 }] }],
    },
    {
      response: 'SR-MOCK-A3', campaign: 'SC-2026-0040', title: 'Distributor stock check', rep: 'Meena S', rep_id: 'E-M1', submitted_on: '2026-11-24 16:05', waited: 2, days: 3, overdue: 0,
      subject: { doctype: 'Customer', name: 'Kashi Drug House', label: 'Kashi Drug House', code: 'D-2077', hq: 'Varanasi' },
      status: 'Approved', auto: 1, by_name: 'AI (Clear)', ai: { state: 'clear' }, approver: 'You', answers: [],
    },
  ];
  const me = ROLES[role] ?? ROLES.BE;
  let responses = seedResponses(role, scenario);
  let seq = responses.length + 1;
  const jobs = new Map(); // 29 Nov 2026 · AI check jobs (aiJobStart)
  const mine = () => (scenario === 'empty' ? [] : CAMPAIGNS.filter((c) => c.roles.includes(role)));
  const campaign = (name) => {
    const c = mine().find((x) => x.name === name);
    if (!c) throw new Error('Survey not found.');
    return c;
  };
  const isOpen = (c) => c.status === 'Active' && c.due_date >= today;
  const pool = (c) => (c.settings.target === 'Distributor' ? DISTRIBUTORS : DOCTORS);

  /* 3 Dec 2026 · A PRESCRIPTIONS SURVEY (CALBRIT 60K), played in memory: the photos are "read" in turn as a clear one, one
     with two Guptas that fit, one whose name can't be read, and one without CALBRIT 60K — so every state shows */
  const plusDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const RXC = {
    campaign: 'SC-2026-RX01',
    title: 'CALBRIT 60K prescriptions',
    description: "This is the survey to get the prescriptions for CALBRIT 60K. Take a photo of each prescription; we'll find the doctor.",
    due_date: plusDays(today, 7),
    from: 'Head Office',
    rx: { product: 'CALBRIT 60K', label: 'CALBRIT 60K', nf_title: 'CALBRIT 60K not found', nf_text: "The AI couldn't see CALBRIT 60K on this prescription. Do you want to send it anyway? Your manager will check it.", min: 0 },
  };
  const RXQ = [{ id: 'rx_photo', type: 'file_upload', label: 'Photo of the prescription', required: 1, camera: 1, rx: 1, accept: 'image', max_files: 100000, ai: { schema: { type: 'object', properties: {} }, kind: 'prescription' } }];
  const RXDOCS = [
    { name: 'RXL-1', label: 'Dr Sanjay Gupta', meta: 'Physician · Lanka, Varanasi', code: 'D-1001' },
    { name: 'RXL-2', label: 'Dr Sunil Gupta', meta: 'Diabetologist · Sigra, Varanasi', code: 'D-1002' },
    { name: 'RXL-3', label: 'Dr Shweta Gupta', meta: 'Gynaecologist · Mirzapur', code: 'D-1003' },
    { name: 'RXL-4', label: 'Dr Kavita Rao', meta: 'Gynaecologist · Bhelupur, Varanasi', code: 'D-1004' },
    { name: 'RXL-5', label: 'Dr Meera Joshi', meta: 'Physician · Sigra, Varanasi', code: 'D-1005' },
    { name: 'RXL-6', label: 'Dr Anil Saxena', meta: 'Orthopaedic · Lanka, Varanasi', code: 'D-1006' },
    { name: 'RXL-7', label: 'Dr Rakesh Pandey', meta: 'Orthopaedic · Lanka, Varanasi', code: 'D-1007' },
  ];
  const RXREADS = [
    { doctor_name: 'Dr. Kavita Rao', date: '27/11/2026', check_product: true, count: 4 },
    { doctor_name: 'Dr. S. Gupta', date: '28/11/2026', check_product: true, count: 8 },
    { doctor_name: null, date: '29/11/2026', check_product: true, count: 2 },
    { doctor_name: 'Dr. Meera Joshi', date: '26/11/2026', check_product: false },
  ];
  let rxTurn = 0;
  /* sent doctors' answers; one sent back to show "Upload again" */
  const rxRows = [
    { response: 'SR-RX-1', subject: { doctype: 'Lead', name: 'RXL-6', label: 'Dr Anil Saxena', code: 'D-1006', hq: 'HQ-Varanasi' }, approval: { status: 'Returned', role: 'ABM' },
      files: [{ url: '/private/files/rx-anil.jpg', name: 'rx-anil.jpg', size: 80000, rx: { how: 'ai', read: 'Dr. Anil Saxena', date: '25/11/2026', found: 1, checked: 1, anyway: 0, at: `${today} 08:40` } }],
      returned: { note: 'The photo is blurred.', by_name: 'Neha Kapoor', by_role: 'ABM', at: `${today} 09:10` }, submitted_on: `${today} 08:40` },
  ];
  const rxWords = (t) => String(t || '').toLowerCase().replace(/\b(dr|doctor|mbbs|md|ms)\b\.?/g, ' ').split(/[^a-z]+/).filter(Boolean);
  const rxScore = (a, b) => {
    const x = rxWords(a);
    const y = rxWords(b);
    if (!x.length || !y.length) return 0;
    let s = 0;
    x.forEach((w) => {
      if (y.includes(w)) s += 1;
      else if (w.length === 1 && y.some((v) => v[0] === w)) s += 0.6;
    });
    const sur = y[y.length - 1] === x[x.length - 1] ? 0.12 : 0;
    return Math.min(1, (2 * s) / (x.length + y.length) + sur);
  };

  async function call(ms = delay) {
    await wait(ms);
    if (scenario === 'error') throw new Error('Could not reach the ERP. Check your connection and try again.');
  }

  return {
    source: 'mock',

    /* 10 Dec 2026 · the team view's photos: none in the mock */
    async teamFile() {
      return null;
    },
    /* 9 Dec 2026 · the team view (survey_team): the mock person has no team */
    async team() {
      await call();
      return { me: { id: 'MOCK', name: 'Mock rep', team: 0 }, surveys: [] };
    },

    async getMyList() {
      await call();
      const surveys = [];
      for (const r of responses) {
        const c = campaign(r.campaign);
        const state = r.status === 'Submitted' ? 'done' : r.status === 'Pending' && isOpen(c) ? 'todo' : 'missed';
        surveys.push({
          response: r.name,
          campaign: c.name,
          state,
          title: c.title,
          description: c.description,
          due_date: c.due_date,
          from: c.from,
          questions: c.questions,
          answers: state === 'done' ? r.answers : null,
          subject: r.subject,
          target: c.settings.target,
          survey_type: c.settings.survey_type,
          tagging: c.settings.tagging,
          submitted_on: r.submitted_on,
          closed_on: state === 'missed' ? c.due_date : null,
          reminded_on: null,
        });
      }
      const selftag = mine()
        .filter((c) => c.settings.tagging === 'Self-tag' && isOpen(c))
        .map((c) => ({
          campaign: c.name,
          title: c.title,
          description: c.description,
          due_date: c.due_date,
          from: c.from,
          questions: c.questions,
          target: c.settings.target,
          survey_type: c.settings.survey_type,
          done: responses.filter((r) => r.campaign === c.name && r.status === 'Submitted').length,
        }));
      /* 3 Dec 2026 · the prescriptions survey: listed for every rep, its sent doctors as rows */
      if (scenario !== 'empty') {
        selftag.push({ ...RXC, questions: RXQ, target: 'Doctor', survey_type: 'Data Collection', done: rxRows.filter((r) => !r.returned).length, studio: { type: 'doctor', mode: 'photo' } });
        for (const r of rxRows) {
          surveys.push({
            response: r.response, campaign: RXC.campaign, state: r.returned ? 'todo' : 'done', title: RXC.title, description: RXC.description, due_date: RXC.due_date,
            from: RXC.from, questions: RXQ, answers: { rx_photo: r.files }, subject: r.subject, target: 'Doctor', tagging: 'Self-tag', submitted_on: r.submitted_on,
            approval: r.approval, ...(r.returned ? { returned: r.returned } : {}), rx: RXC.rx, studio: { type: 'doctor', mode: 'photo' },
          });
        }
      }
      return {
        today,
        me: { user: me.user, full_name: me.full_name, department: 'Sales', designation: me.designation, rep_code: me.rep_code },
        surveys,
        selftag,
      };
    },

    async getMySubjects(name, q = '') {
      await call(250);
      const c = campaign(name);
      if (!isOpen(c)) throw new Error('This survey is not open.');
      const needle = q.trim().toLowerCase();
      const all = pool(c);
      const rows = all
        .filter((s) => !needle || [s.label, s.code, s.name].some((x) => x.toLowerCase().includes(needle)))
        .map((s) => {
          const prev = responses.find((r) => r.campaign === name && r.subject?.name === s.name);
          return {
            doctype: s.doctype,
            name: s.name,
            label: s.label,
            code: s.code,
            hq: s.hq,
            extra: s.extra,
            state: prev ? (prev.status === 'Submitted' ? 'done' : 'started') : 'new',
            response: prev?.name ?? null,
          };
        });
      return {
        campaign: name,
        target: c.settings.target,
        doctype: c.settings.target === 'Distributor' ? 'Customer' : 'Lead',
        rep_code: me.rep_code,
        total: rows.length,
        covered: all.length,
        done: responses.filter((r) => r.campaign === name && r.status === 'Submitted').length,
        rows,
      };
    },

    async startSubject(name, subjectName) {
      await call(200);
      const c = campaign(name);
      if (!isOpen(c)) throw new Error('This survey is closed.');
      if (c.settings.tagging !== 'Self-tag') throw new Error('In this survey Head Office chose who you survey. Open it from My Surveys.');
      const s = pool(c).find((x) => x.name === subjectName);
      if (!s) throw new Error(`This ${c.settings.target.toLowerCase()} is not in your list.`);
      const subject = { doctype: s.doctype, name: s.name, label: s.label, code: s.code, hq: s.hq };
      const prev = responses.find((r) => r.campaign === name && r.subject?.name === s.name);
      if (prev) {
        if (prev.status === 'Submitted') throw new Error(`You already sent this survey for ${s.label}.`);
        return { response: prev.name, existing: 1, subject };
      }
      const r = { name: `SR-${role}-${String(seq++).padStart(4, '0')}`, campaign: name, user: me.user, status: 'Pending', subject, answers: null, submitted_on: null };
      responses = [...responses, r];
      return { response: r.name, existing: 0, subject };
    },

    /* The AI read of an uploaded file (erpApi.readFile): the mock reads
       everything fine, except a file named "blurry…" (to see the rep's warning). */
    /* Map location question: no key in the mock (the map says so); the
       search finds two places near Chennai. */
    async mapsKey() {
      return { key: '' };
    },
    async searchPlaces({ q }) {
      await wait(300);
      return {
        places: [
          { id: 'mock-1', title: `${q} Clinic`, address: '12 Anna Salai, Chennai 600002', lat: 13.0604, lng: 80.2496, url: '' },
          { id: 'mock-2', title: `${q} Hospital`, address: '4 Poonamallee High Rd, Chennai 600084', lat: 13.0827, lng: 80.2707, url: '' },
        ],
      };
    },

    /* 28 Nov 2026 · pharmacy mapping: distributors around the pharmacy */
    async servingDistributors({ pin }) {
      await wait(200);
      return { pin: pin || '', hq: 'HQ-Chennai', items: [
        { customer: 'Mock Pharma Distributors', label: 'Mock Pharma Distributors', pin: pin || '600002', hq: 'HQ-Chennai', why: 'Same PIN' },
        { customer: 'Chennai Medical Agencies', label: 'Chennai Medical Agencies', pin: '600017', hq: 'HQ-Chennai', why: 'Same HQ' },
      ] };
    },
    /* hospitals / clinics (survey_places): three around any point, two by name */
    async places({ mode, lat, lng, q, id }) {
      await wait(300);
      const c = { lat: +lat || 13.0604, lng: +lng || 80.2496 };
      const at = (dl, dg) => ({ lat: c.lat + dl, lng: c.lng + dg });
      const all = [
        { id: 'mock-h1', title: 'City Care Hospital', kind: 'Hospital', address: '12 Anna Salai, Chennai 600002', ...at(0.0004, 0.0003), url: '' },
        { id: 'mock-c1', title: 'Lakshmi Skin & Hair Clinic', kind: 'Clinic', address: '4 Poonamallee High Rd, Chennai 600084', ...at(-0.0006, 0.0008), url: '' },
        { id: 'mock-d1', title: 'Smile Dental Care', kind: 'Dental clinic', address: '9 Mount Rd, Chennai 600006', ...at(0.0011, -0.0009), url: '' },
      ];
      if (mode === 'details') return { places: all.filter((p) => p.id === id) };
      if (mode === 'hours') {
        const days = {};
        ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].forEach((d) => {
          days[d] = d === 'Sunday' ? { state: 'closed', slots: [] } : { state: 'open', slots: [['09:00', '13:00'], ['17:00', '21:00']] };
        });
        return { hours: { has: 1, days, h24: [], special: [], name: 'City Care Hospital' } };
      }
      if (mode === 'text') return { places: all.filter((p) => p.title.toLowerCase().includes(String(q || '').toLowerCase().split(' ')[0])) };
      return { places: all };
    },

    /* 26 Nov 2026 · Survey Studio approvals, played in memory */
    async approval({ action, which, response, decision, note, responses, answers }) {
      await wait(150);
      if (action === 'reads') return { reads: {} }; /* 29 Nov 2026 · the AI reads of an answer's files (none in the demo) */
      if (action === 'decide' || action === 'approve_all') {
        const names = action === 'decide' ? [response] : JSON.parse(responses || '[]');
        if (action === 'decide' && decision === 'return' && !String(note || '').trim()) throw new Error('Please say why it is returned (the rep sees this note).');
        if (action === 'decide' && decision === 'reject' && !String(note || '').trim()) throw new Error('Please say why it is rejected (the rep sees this reason).');
        let n = 0;
        approvals.forEach((x) => {
          if (names.includes(x.response) && x.status === 'Pending') {
            x.status = action === 'decide' && decision === 'return' ? 'Returned' : action === 'decide' && decision === 'reject' ? 'Rejected' : 'Approved';
            x.by_name = 'You';
            x.note = note || '';
            /* 1 Dec 2026 · Edit and approve: the corrections go into the answers */
            if (decision === 'edit_approve' && answers) {
              const ch = JSON.parse(answers);
              x.answers = (x.answers || []).map((a) => {
                const c = ch.find((y) => y.id === a.id);
                return c ? { ...a, answer: c.answer } : a;
              });
            }
            n += 1;
          }
        });
        return { ok: 1, approved: n };
      }
      /* 1 Dec 2026 · with each survey's questions (the approver's editor needs their options) */
      const forms = { 'SC-2026-0040': [{ id: 'q1', label: 'Units in stock', type: 'number' }, { id: 'q2', label: 'Any expiry within 90 days?', type: 'multiple_choice', options: ['Yes', 'No'] }] };
      return { items: approvals.filter((x) => (which === 'done' ? x.status !== 'Pending' : x.status === 'Pending')), all: 0, forms };
    },

    async testLogin({ password }) {
      await wait(600);
      return password === 'wrong' ? { result: 'not_verified', code: 'wrong', message: 'Not signed in — the website says: “Invalid password”' } : { result: 'verified', code: 'ok', message: 'Signed in successfully.' };
    },

    async checkUrl(url) {
      await wait(300);
      const u = /^https?:\/\//i.test(String(url)) ? String(url) : `https://${url}`;
      return /\./.test(u) ? { ok: 1, url: u, message: 'The website opens.' } : { ok: 0, url: u, message: 'The website does not open. Check the address.' };
    },

    async savedRead() {
      return { failed: 1 };
    },

    async readFile({ file }) {
      await wait(400);
      return /blurr?y/i.test(file?.name || '') ? { readable: false, reason: 'The photo is blurry.' } : { readable: true };
    },

    /* 29 Nov 2026 · the AI check as a job: three parts, one a second */
    async aiJobStart({ response, file_url, file_name, file }) {
      await wait(100);
      const job = `MOCK-JOB-${seq++}`;
      /* a prescription photo: the next read in turn */
      const rx = String(response || '').startsWith('rx:') ? RXREADS[rxTurn++ % RXREADS.length] : null;
      jobs.set(job, { at: Date.now(), name: file_name || file?.name || '', rx, temp: file_url });
      return { job };
    },
    /* 3 Dec 2026 · prescriptions: the rep's doctors ranked against a read name, or searched */
    async rxMatch({ name = '', q = '' }) {
      await wait(250);
      const needle = String(q || '').trim().toLowerCase();
      if (needle) return { read: name, pick: null, fit: 0, doctors: RXDOCS.filter((d) => `${d.label} ${d.meta} ${d.code}`.toLowerCase().includes(needle)), total: RXDOCS.length };
      const ranked = name ? RXDOCS.map((d) => ({ ...d, score: rxScore(name, d.label) })).filter((d) => d.score > 0.15).sort((a, b) => b.score - a.score) : [];
      if (!ranked.length) return { read: name, pick: null, fit: 0, doctors: RXDOCS.slice(0, 6), total: RXDOCS.length, mine: 1 };
      return { read: name, pick: ranked[0].score >= 0.55 ? ranked[0].name : null, fit: ranked.filter((d) => d.score >= 0.45).length, doctors: ranked.slice(0, 6), total: RXDOCS.length };
    },
    async rxSend({ doctor, files }) {
      await call(500);
      const d = RXDOCS.find((x) => x.name === doctor);
      if (!d) throw new Error('This doctor is not one of your mapped doctors.');
      let r = rxRows.find((x) => x.subject.name === doctor);
      const redo = Boolean(r?.returned);
      if (!r) {
        r = { response: `SR-RX-${seq++}`, subject: { doctype: 'Lead', name: d.name, label: d.label, code: d.code, hq: 'HQ-Varanasi' }, files: [] };
        rxRows.push(r);
      }
      const now = `${today} ${new Date().toTimeString().slice(0, 5)}`;
      const add = (files || []).map((f) => {
        const j = [...jobs.values()].find((x) => x && x.rx && x.temp === f.read_of) || null;
        const read = j?.rx || {};
        const qAi = read.count != null ? Number(read.count) : null;
        const qty = f.qty != null ? Number(f.qty) : qAi;
        return { url: f.url, name: f.name, size: f.size, rx: { how: f.how || 'ai', read: read.doctor_name || '', date: read.date || '', found: read.check_product ? 1 : 0, checked: 1, anyway: f.anyway ? 1 : 0, at: now, ...(qty != null ? { qty, qty_ai: qAi } : {}) } };
      });
      r.files = redo ? add : [...r.files, ...add];
      delete r.returned;
      r.approval = { status: 'Pending', role: 'ABM' };
      r.submitted_on = now;
      return { ok: 1, response: r.response, status: 'Submitted', approval: 'Pending', photos: r.files.length, added: add.length, redo: redo ? 1 : 0 };
    },
    async aiJobRun(job) {
      await wait(3200);
      return jobs.has(job) ? { done: 1 } : {};
    },
    async aiJobStatus(job) {
      const j = jobs.get(job);
      if (!j) return { status: 'Missing' };
      const s = (Date.now() - j.at) / 1000;
      const done = Math.min(3, Math.floor(s));
      if (done >= 3 && j.rx) return { job, status: 'Done', parts_total: 1, parts_done: 1, elapsed: Math.round(s), result: { readable: true, state: j.rx.check_product ? 'clear' : 'clerk', fields: j.rx } };
      if (done >= 3) return { job, status: 'Done', parts_total: 3, parts_done: 3, elapsed: Math.round(s), result: /blurr?y/i.test(j.name) ? { readable: false, reason: 'The photo is blurry.' } : { readable: true, state: 'clear' } };
      return { job, status: 'Reading', parts_total: 3, parts_done: done, elapsed: Math.round(s), beat_age: 0 };
    },

    /* Frappe's upload_file answers { file_url, file_name, file_size }.
       Progress is reported 0…1 as the XHR's upload.onprogress would. */
    async uploadFile(file, onProgress) {
      if (scenario === 'error') {
        await wait(300);
        throw new Error('Upload failed — could not reach the ERP.');
      }
      const steps = 8;
      for (let i = 1; i <= steps; i += 1) {
        await wait(Math.max(60, Math.min(220, file.size / 40000)));
        onProgress?.(i / steps);
      }
      const safe = String(file.name).replace(/[^\w.\-]+/g, '-');
      return { file_url: `/private/files/${safe}`, file_name: file.name, file_size: file.size };
    },

    async submitResponse(responseName, answers) {
      await call(500);
      const r = responses.find((x) => x.name === responseName);
      if (!r) throw new Error('This survey is not assigned to you.');
      if (r.status !== 'Pending') throw new Error(`This survey is already ${r.status}.`);
      const c = campaign(r.campaign);
      if (!isOpen(c)) throw new Error('This survey is closed.');
      const missing = [];
      for (const q of c.questions) {
        const v = answers?.[q.id];
        const p = answerProblem(q, v);
        if (p && (v == null || (Array.isArray(v) && !v.length) || v === '')) missing.push(q.label);
        else if (p) throw new Error(`Invalid answer for: ${q.label}`);
        if (q.type === 'file_upload' && Array.isArray(v)) {
          for (const f of v) {
            if (!String(f.url).startsWith('/private/files/')) throw new Error(`Please upload the file again for: ${q.label}`);
            const bad = fileProblem(q, { name: f.name, size: f.size || 0 });
            if (bad) throw new Error(bad);
          }
        }
      }
      if (missing.length) throw new Error(`Please answer: ${missing.join(', ')}`);
      responses = responses.map((x) =>
        x.name === responseName ? { ...x, status: 'Submitted', answers: toPayload(c.questions, answers), submitted_on: `${today} 12:00` } : x,
      );
      return { ok: true, response: responseName, status: 'Submitted' };
    },

    /* survey_mark_read — an announcement read. */
    async markRead(responseName, ack = 0) {
      await call(300);
      const r = responses.find((x) => x.name === responseName);
      if (!r) throw new Error('This announcement is not assigned to you.');
      const read_on = `${today} 12:00`;
      responses = responses.map((x) => (x.name === responseName ? { ...x, status: 'Submitted', submitted_on: read_on } : x));
      return { response: responseName, status: 'Submitted', read_on, acknowledged: ack ? 1 : 0, already: r.status === 'Submitted' ? 1 : 0 };
    },

    /* An announcement's attachment: nothing to fetch in memory. */
    async openFile(url, name) {
      await call(100);
      return { name: name || 'Attachment' };
    },
    /* 1 Dec 2026 · the photo of an uploaded file: nothing stored here (the phone's own copy is shown) */
    async fileBlob() {
      return null;
    },
  };
}
