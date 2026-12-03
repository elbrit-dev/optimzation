import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AiCheck, QuestionCard } from '../components/QuestionCard';
import { aiCheck, aiFlags, answerProblem, reviewFile, toPayload } from '../data/shape';

/* 28 Nov 2026 · every AI-read upload: the rep corrects what was read (no reason needed); the AI check's flags need a
   reason before Submit; flags, reason and corrections go with the file as `check` */
const file = { id: 'q5', type: 'file_upload', label: 'Distributor statement', required: 1, accept: 'pdf_image', max_files: 1, ai: { schema: { type: 'object', properties: {} } } };
const read = () => ({
  distributor_name: 'FOCUS MEDISALES PVT. LTD.',
  statement_month: null,
  rows: [
    { product: 'BRITVIT TAB', sales_qty: '16', closing_qty: '15', rate: '76.19', elbrit_product: 'BRITVIT' },
    { product: 'CALBRIT XT TAB', sales_qty: '13', closing_qty: '27', rate: '171.43', elbrit_product: 'CALBRIT XT' },
    { product: 'Telma 40 Tab', sales_qty: '70', closing_qty: '60', rate: null, elbrit_product: null },
  ],
  elbrit_summary: { lines: 3, elbrit: 2, others: 1, found: true, items: ['BRITVIT', 'CALBRIT XT'] },
});
const upload = (extra = {}) => [{ url: '/private/files/s.pdf', name: 's.pdf', size: 9, ai: { state: 'clear', why: '', redo: 0, fields: read(), orig: read(), ...extra } }];

describe('AI check on an upload: each issue on its spot', () => {
  /* 29 Nov 2026 · a line that isn't an Elbrit product is removed — not an issue; the rep and the approver see what */
  it('a line that is not Elbrit is removed, not an issue; the check sent names it', async () => {
    const { aiIssues, aiRemoved } = await import('../data/shape');
    const v = upload();
    expect(aiIssues(v[0])).toEqual([]);
    expect(aiRemoved(v[0])).toEqual(['Telma 40 Tab']);
    expect(answerProblem(file, v)).toBeNull();
    v[0].ai.fields.rows[1].sales_qty = '15';
    expect(aiCheck(v[0])).toEqual({ edits: { fields: {}, rows: [[1, 'CALBRIT XT', 'sales_qty', '13', '15']] }, removed: ['Telma 40 Tab'] });
    expect(toPayload([file], { q5: v }).q5[0]).toMatchObject({ url: '/private/files/s.pdf', check: { removed: ['Telma 40 Tab'] } });
    const clean = [{ url: '/private/files/c.jpg', name: 'c.jpg', size: 1, ai: { state: 'clear', fields: { distributor_name: 'X' }, orig: { distributor_name: 'X' } } }];
    expect(aiFlags(clean[0])).toEqual([]);
    expect(toPayload([file], { q5: clean })).toEqual({ q5: [{ url: '/private/files/c.jpg', name: 'c.jpg', size: 1 }] });
  });

  it('on the phone: only Elbrit lines in the table, and one line saying what was removed', () => {
    let got = null;
    render(<QuestionCard q={file} index={0} value={upload()} onChange={(v) => { got = v; }} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('Elbrit lines · 2 of 3')).toBeTruthy();
    expect(screen.queryByText('Not Elbrit')).toBeNull();
    expect(screen.queryByText('Other company')).toBeNull();
    expect(screen.getByText('Not Elbrit · removed')).toBeTruthy();
    expect(screen.getByText('Telma 40 Tab').className).toMatch(/line-through/);
    fireEvent.change(screen.getByLabelText('Sales qty, line 2'), { target: { value: '15' } });
    expect(got[0].ai.fields.rows[1].sales_qty).toBe('15');
  });
});

/* 28 Nov 2026 · pharmacy mapping: the rep chooses the distributor that serves the pharmacy */
describe('Pharmacy: which distributor serves it', () => {
  const map = { id: 'q2', type: 'map_location', label: 'Pharmacy', required: 1, places: 'pharmacy', serving: 1 };
  const pharmacy = { lat: 26.779, lng: 82.1805, place_id: 'p1', name: 'Shree Ram Medical Store', address: 'Rikabganj, Ayodhya 224001', how: 'place' };

  it('is required once a pharmacy is chosen', () => {
    expect(answerProblem(map, pharmacy)).toBe('Choose which distributor serves the pharmacy.');
    expect(answerProblem(map, { ...pharmacy, serving: { customer: 'Buddha Medical Agencies', label: 'Buddha Medical Agencies', why: 'Same PIN' } })).toBeNull();
    expect(answerProblem(map, { ...pharmacy, serving: { none: 1 } })).toBeNull();
  });

  it('lists the distributors for the pharmacy PIN and keeps the choice in the answer', async () => {
    const asked = [];
    const api = {
      servingDistributors: async (q) => { asked.push(q); return { items: [{ customer: 'Buddha Medical Agencies', label: 'Buddha Medical Agencies', pin: '224001', hq: 'HQ-Ayodhya', why: 'Same PIN' }] }; },
      mapsKey: async () => ({}),
      places: async () => ({ places: [] }),
    };
    let got = null;
    render(<QuestionCard q={map} index={0} value={pharmacy} onChange={(v) => { got = v; }} api={api} response="SR-1" />);
    await waitFor(() => expect(screen.getByText('Buddha Medical Agencies')).toBeTruthy());
    expect(asked[0]).toEqual({ response: 'SR-1', pin: '224001' });
    fireEvent.click(screen.getByText('Buddha Medical Agencies'));
    expect(got.serving).toEqual({ customer: 'Buddha Medical Agencies', label: 'Buddha Medical Agencies', why: 'Same PIN' });
  });
});

/* 28 Nov 2026 · Submit waits for the AI check (Save for later doesn't); a check that never answers needs a reason */
describe('Submit waits for the AI check', () => {
  it('a file still being read blocks Submit; a finished, failed or skipped check does not wait', async () => {
    const { aiWaiting } = await import('../data/shape');
    const reading = [{ url: '/private/files/r.pdf', name: 'r.pdf', size: 1, reading: Date.now() }];
    expect(aiWaiting([file], { q5: reading })).toBe(1);
    expect(answerProblem(file, reading)).toBe('Wait for the AI check on the file.');
    const stale = [{ url: '/private/files/r.pdf', name: 'r.pdf', size: 1, reading: Date.now() - 10 * 60 * 1000 }];
    expect(aiWaiting([file], { q5: stale })).toBe(0);
    expect(answerProblem(file, stale)).toBe('The file couldn’t be checked. Upload it again.');
    const failed = [{ url: '/private/files/r.pdf', name: 'r.pdf', size: 1, ai: { failed: 1 } }];
    expect(answerProblem(file, failed)).toBe('The file couldn’t be checked. Upload it again.');
    /* 29 Nov 2026 · a check that didn't finish (or a file that couldn't be read) is fixed only by a new file */
    expect(answerProblem(file, [{ ...failed[0], ai: { failed: 1, res: { 'file:failed': 'Statement for October' } } }])).toBe('The file couldn’t be checked. Upload it again.');
    expect(answerProblem(file, [{ ...failed[0], ai: { failed: 1, reason: 'Statement for October' } }])).toBe('The file couldn’t be checked. Upload it again.');
    expect(answerProblem(file, [{ ...failed[0], ai: { unreadable: 1, why: 'Blurry' } }])).toBe('The file isn’t clear. Upload a clearer photo.');
    render(<QuestionCard q={file} index={0} value={failed} onChange={() => {}} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('Couldn’t check this file')).toBeTruthy();
    expect(screen.getByText('Replace file')).toBeTruthy();
    expect(screen.queryByText('Other…')).toBeNull();
    expect(answerProblem(file, [{ url: '/x.jpg', name: 'x.jpg', size: 1, ai: { skipped: 1 } }])).toBeNull();
  });

  it('inside a Repeated group too', async () => {
    const { aiWaiting } = await import('../data/shape');
    const grp = { id: 'g', type: 'repeat', label: 'Shelves', required: 1, min: 1, max: 3, fields: [{ id: 'ph', type: 'file_upload', label: 'Shelf photo', required: 1, accept: 'image', max_files: 1, ai: { schema: { type: 'object', properties: {} } } }] };
    expect(aiWaiting([grp], { g: [{ ph: [{ url: '/a.jpg', name: 'a.jpg', size: 1, reading: Date.now() }] }] })).toBe(1);
  });
});

/* 28 Nov 2026 · saved for later while the file was being read, then opened again: the kept read is fetched — the
   file no longer stays "checking…" with Submit shut */
describe('A file saved while it was being read', () => {
  it('gets the read kept on the response when the form is opened again', async () => {
    let got = null;
    const asked = [];
    const api = { savedRead: (a) => { asked.push(a); return Promise.resolve({ readable: true, state: 'none', why: '', redo: 0, fields: { distributor_name: 'FOCUS' } }); } };
    const v = [{ url: '/private/files/s.pdf', name: 's.pdf', size: 9, reading: Date.now() - 20000 }];
    render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} api={api} response="SR-1" />);
    await waitFor(() => expect(got).not.toBeNull());
    expect(asked).toEqual([{ response: 'SR-1', question: 'q5', file_url: '/private/files/s.pdf' }]);
    expect(got[0].reading).toBeUndefined();
    expect(got[0].ai.fields).toEqual({ distributor_name: 'FOCUS' });
  });

  it('a returned answer: its sent file gets the kept read back, with the corrections already made on it', async () => {
    let got = null;
    const asked = [];
    const api = { savedRead: (a) => { asked.push(a); return Promise.resolve({ readable: true, state: 'none', why: '', redo: 0, fields: { distributor_name: 'FOCUS', invoice_no: '12' } }); } };
    const v = [{ url: '/private/files/s.pdf', name: 's.pdf', size: 9, check: { edits: { fields: { invoice_no: ['12', '21'] }, rows: [] } } }];
    render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} api={api} response="SR-2" />);
    await waitFor(() => expect(got).not.toBeNull());
    expect(asked).toEqual([{ response: 'SR-2', question: 'q5', file_url: '/private/files/s.pdf' }]);
    expect(got[0].ai.fields).toEqual({ distributor_name: 'FOCUS', invoice_no: '21' });
    expect(got[0].ai.orig).toEqual({ distributor_name: 'FOCUS', invoice_no: '12' });
  });

  it('a read still not there after 5 minutes counts as not finished (the rep says why)', async () => {
    let got = null;
    const api = { savedRead: () => Promise.resolve({ pending: 1 }) };
    const v = [{ url: '/private/files/s.pdf', name: 's.pdf', size: 9, reading: Date.now() - 400000 }];
    render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} api={api} response="SR-1" />);
    await waitFor(() => expect(got).not.toBeNull());
    expect(got[0].ai).toEqual({ failed: 1 });
    expect(answerProblem(file, got)).toBe('The file couldn’t be checked. Upload it again.');
  });
});

/* 29 Nov 2026 · the AI check as a job on our server: progress while it runs, the result on the file when done, the
   file sent for real (with read_of) only on Submit */
describe('The AI check on our server', () => {
  it('shows how far the check is, keeps it going, and puts the result on the file when it is done', async () => {
    let got = null;
    const ran = [];
    let n = 0;
    const api = {
      aiJobRun: (job) => { ran.push(job); return new Promise(() => {}); },
      aiJobStatus: () => {
        n += 1;
        return Promise.resolve(n === 1 ? { status: 'Queued', parts_total: 4, parts_done: 0 } : n === 2 ? { status: 'Reading', stage: 'read', parts_total: 4, parts_done: 2, elapsed: 20, beat_age: 3, found: { head: { distributor_name: 'FOCUS MEDISALES' }, lines: 12 } } : { status: 'Done', result: { readable: true, state: 'clear', why: '', redo: 0, fields: { distributor_name: 'FOCUS' } } });
      },
    };
    const v = [{ url: '/private/files/t.pdf', name: 't.pdf', size: 9, job: 'JOB-1', reading: Date.now() - 10000 }];
    const { rerender } = render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} api={api} response="SR-1" />);
    expect(answerProblem(file, v)).toBe('Wait for the AI check on the file.');
    await waitFor(() => expect(screen.getByText('Starting the AI check')).toBeTruthy());
    expect(ran).toEqual(['JOB-1']);
    rerender(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} api={api} response="SR-1" />);
    /* the server's own step and what it found so far */
    await waitFor(() => expect(screen.getByText('Reading with AI')).toBeTruthy(), { timeout: 4000 });
    expect(screen.getByText('2 of 4 parts read')).toBeTruthy();
    expect(screen.getByText(/FOCUS MEDISALES · 12 lines/)).toBeTruthy();
    /* 30 Nov 2026 · eased: it climbs toward the parts read (no leap) */
    const p1 = Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));
    await waitFor(() => expect(Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'))).toBeGreaterThan(p1), { timeout: 3000 });
    await waitFor(() => expect(got).not.toBeNull(), { timeout: 9000 });
    expect(got[0].reading).toBeUndefined();
    expect(got[0].ai.fields).toEqual({ distributor_name: 'FOCUS' });
  }, 15000);

  it('a check the server no longer has counts as not finished', async () => {
    let got = null;
    const api = { aiJobRun: () => Promise.resolve({}), aiJobStatus: () => Promise.resolve({ status: 'Missing' }) };
    const v = [{ url: '/private/files/t.pdf', name: 't.pdf', size: 9, job: 'JOB-2', reading: Date.now() }];
    render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} api={api} response="SR-1" />);
    await waitFor(() => expect(got).not.toBeNull());
    expect(got[0].ai).toEqual({ failed: 1 });
  });

  it('the bar stands on the step the server is on, paced to what is read (never ahead of it)', async () => {
    const { aiStage, aiWithin } = await import('../components/QuestionCard');
    expect(aiStage(null)).toMatchObject({ key: 'queued', label: 'Starting the AI check' });
    expect(aiStage({ status: 'Reading', stage: 'prepare' })).toMatchObject({ key: 'prepare', from: 9, to: 15 });
    /* 30 Nov 2026 · part by part: the parts read are full; the one being read is its own stretch */
    const r = aiStage({ status: 'Reading', stage: 'read', kind: 'text', parts_total: 8, parts_done: 4 });
    expect(r).toMatchObject({ label: 'Reading with AI', from: 48, to: 56, secs: 60, total: 8, done: 4 });
    expect(aiStage({ status: 'Reading', stage: 'read', kind: 'text', parts_total: 2, parts_done: 1 })).toMatchObject({ label: 'Reading with AI', from: 48, to: 80 });
    expect(aiStage({ status: 'Reading', stage: 'read', kind: 'image', parts_total: 1, parts_done: 0 })).toMatchObject({ label: 'Reading with AI', from: 16, to: 80, secs: 20 });
    expect(aiStage({ status: 'Reading', stage: 'erp' })).toMatchObject({ label: 'Checking with the ERP', from: 90 });
    /* a PDF's reading (80 s a round): steady to 85% by 80 s, then still moving (never full) */
    expect(aiWithin(40, 80)).toBeCloseTo(0.425, 2);
    expect(aiWithin(80, 80)).toBeCloseTo(0.85, 2);
    expect(aiWithin(240, 80)).toBeGreaterThan(aiWithin(160, 80));
    expect(aiWithin(1000, 80)).toBeLessThan(0.99);
  });

  it('the file sent on Submit names the temporary copy it was checked as', () => {
    const v = [{ url: '/private/files/real.pdf', name: 'real.pdf', size: 9, read_of: '/private/files/t.pdf', ai: { state: 'clear', fields: { distributor_name: 'X' }, orig: { distributor_name: 'X' } } }];
    expect(toPayload([file], { q5: v })).toEqual({ q5: [{ url: '/private/files/real.pdf', name: 'real.pdf', size: 9, read_of: '/private/files/t.pdf' }] });
  });
});

/* 29 Nov 2026 · fields the survey checks against the ERP: locked for the rep; a mismatch is an issue on that field */
describe('Fields mapped to the ERP', () => {
  const mapped = (ok) => [{
    url: '/private/files/m.pdf', name: 'm.pdf', size: 9,
    ai: {
      state: ok ? 'clear' : 'clerk', why: ok ? '' : "Not met: Distributor name matches the record's name in the ERP", redo: 0,
      fields: { distributor_name: ok ? 'BUDDHA MEDICAL AGENCIES' : 'Sri Sai Pharma', period: '01/11/2026 to 26/11/2026', invoice_no: '77' },
      orig: { distributor_name: ok ? 'BUDDHA MEDICAL AGENCIES' : 'Sri Sai Pharma', period: '01/11/2026 to 26/11/2026', invoice_no: '77' },
      erp: { distributor_name: { src: 'name', erp: 'Buddha Medical Agencies', ok, label: "Distributor name matches the record's name in the ERP" }, period: { src: 'month_prev', erp: 'Nov 2026', ok: true, label: 'Period is the month before the due date' } },
      lock: ['distributor_name', 'period'],
    },
  }];

  it('the heading is shown, never typed into, with no extra words when it matches', () => {
    render(<QuestionCard q={file} index={0} value={mapped(true)} onChange={() => {}} onUpload={() => Promise.resolve({})} />);
    expect(screen.queryByRole('textbox', { name: 'Distributor name' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Invoice no' })).toBeNull();
    expect(screen.getByText('BUDDHA MEDICAL AGENCIES')).toBeTruthy();
    expect(screen.queryByText(/ERP/)).toBeNull();
    expect(screen.queryByText('Replace file')).toBeNull();
    expect(answerProblem(file, mapped(true))).toBeNull();
  });

  /* 1 Dec 2026 · the details at the top are shown as read: no "Not matching", and they never stop Submit */
  it('a name that does not match is just shown as read — no mismatch, Submit goes ahead', async () => {
    const { aiIssues } = await import('../data/shape');
    const v = mapped(false);
    expect(aiIssues(v[0])).toEqual([]);
    expect(answerProblem(file, v)).toBeNull();
    render(<QuestionCard q={file} index={0} value={v} onChange={() => {}} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('Sri Sai Pharma')).toBeTruthy();
    expect(screen.queryByText('Not matching')).toBeNull();
    expect(screen.queryByText('Replace file')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Distributor name' })).toBeNull();
  });
});

/* 29 Nov 2026 · the mapping is the survey's and the ERP values are live: a file read before the mapping (no lock, no
   ERP values on it) is locked and compared all the same; a name changed in the ERP is what it is compared with */
describe('The mapping is live', () => {
  it('locks and checks a file read before the mapping, against the record as the ERP has it now', async () => {
    const { withErp, aiIssues, erpNameMatch, erpMonthMatch } = await import('../data/shape');
    const q = { ...file, ai: { ...file.ai, lock: ['distributor_name', 'period'], match: { distributor_name: { src: 'name', rule: 'check_erp_distributor_name', label: "Distributor name matches the record's name in the ERP" }, period: { src: 'month_prev', rule: 'check_erp_period', label: 'Period is the month before the due date' } } } };
    const old = [{ url: '/private/files/o.pdf', name: 'o.pdf', size: 1, ai: { state: 'clear', why: '', redo: 0, fields: { distributor_name: 'M/s. Buddha Medical Agencies', period: '01/10/2026 to 31/10/2026' }, orig: { distributor_name: 'M/s. Buddha Medical Agencies', period: '01/10/2026 to 31/10/2026' } } }];
    const live = withErp([q], { q5: old }, { name: 'Buddha Medical Agencies', code: 'EBS748', due: '2026-12-11' });
    const f = live.q5[0];
    expect(f.ai.lock).toEqual(['distributor_name', 'period']);
    expect(f.ai.erp.distributor_name.ok).toBe(true);
    /* 1 Dec 2026 · compared (for the approver), never an issue for the rep */
    expect(f.ai.erp.period.ok).toBe(false);
    expect(aiIssues(f)).toEqual([]);
    const renamed = withErp([q], { q5: old }, { name: 'Sri Buddha Pharma', due: '2026-12-11' });
    expect(renamed.q5[0].ai.erp.distributor_name).toMatchObject({ ok: false, erp: 'Sri Buddha Pharma' });
    expect((await import('../data/shape')).erpNameMatch('Buddha Medicals', 'Buddha Medical Agencies')).toBe(true);
    /* a "dated" rule not met on the date at the top: not the rep's to fix either */
    const both = { ...f, ai: { ...f.ai, state: 'clerk', why: 'Not met: Statement is dated last month' } };
    expect(aiIssues(both)).toEqual([]);
    expect(erpNameMatch('Dr. A.K. Gupta MBBS', 'Ajay Kumar Gupta')).toBe(true);
    expect(erpMonthMatch('November-2026', '2026-12-11', 'month_prev')).toEqual({ erp: 'Nov 2026', ok: true });
    expect(erpMonthMatch('Jan 2027', '2027-01-05', 'month_prev')).toEqual({ erp: 'Dec 2026', ok: false });
  });
});

describe('Heading fields never stop Submit', () => {
  it('a name rule not met on the name at the top is no issue; a rule about the whole file still is', async () => {
    const { aiIssues } = await import('../data/shape');
    const f = { url: '/private/files/d.pdf', name: 'd.pdf', size: 1, ai: { state: 'clerk', why: "Not met: Name matches this record, Distributor name matches the record's name in the ERP", fields: { distributor_name: 'FOCUS MEDISALES', statement_month: 'Oct 2026' }, orig: { distributor_name: 'FOCUS MEDISALES', statement_month: 'Oct 2026' },
      erp: { distributor_name: { src: 'name', erp: 'Buddha Medical Agencies', ok: false, label: "Distributor name matches the record's name in the ERP" } } } };
    expect(aiIssues(f)).toEqual([]);
    const unreadable = { ...f, ai: { ...f.ai, erp: {}, why: 'Not met: Readable' } };
    expect(aiIssues(unreadable).map((i) => [i.text, i.at.file ? 'file' : 'field'])).toEqual([['Couldn’t read this file', 'file']]);
  });
});

/* 1 Dec 2026 · no Elbrit product found: each line asks Elbrit (pick the product) or not */
describe('No Elbrit product on the file', () => {
  const none = () => ({
    doctor_name: 'Dr A K Rai',
    rows: [
      { medicines: 'Telma 40', tablet: '10', elbrit_product: null },
      { medicines: 'Glimi M2', tablet: '15', elbrit_product: null },
    ],
    elbrit_summary: { lines: 2, elbrit: 0, others: 2, found: false, items: [], choices: ['TELMIBRIT 40', 'GLIMIBRIT M2'] },
  });
  const rx = { ...file, id: 'q6', label: 'Prescription', accept: 'image', camera: 1 };
  const val = () => [{ url: '/private/files/p.jpg', name: 'p.jpg', size: 1, ai: { state: 'clerk', why: '', redo: 0, fields: none(), orig: none() } }];

  it('every line the AI took out asks; Submit waits until each is answered; the picks go with the file', async () => {
    const { aiIssues } = await import('../data/shape');
    const v = val();
    expect(aiIssues(v[0]).map((i) => [i.id, i.text])).toEqual([['p:rows:0', 'Elbrit or not?'], ['p:rows:1', 'Elbrit or not?']]);
    expect(answerProblem(rx, v)).toBe('Choose Elbrit or not for 2 items.');
    let got = null;
    render(<QuestionCard q={rx} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('Not matched to Elbrit · 2')).toBeTruthy();
    expect(screen.queryByText('Replace file')).toBeNull();
    fireEvent.click(screen.getByLabelText('Elbrit product for Telma 40'));
    fireEvent.click(await screen.findByRole('button', { name: 'TELMIBRIT 40' }));
    expect(got[0].ai.fields.rows[0].elbrit_product).toBe('TELMIBRIT 40');
    expect(got[0].ai.res['p:rows:0']).toBe('Elbrit · TELMIBRIT 40');
    const picked = [{ ...v[0], ai: { ...v[0].ai, fields: got[0].ai.fields, res: { 'p:rows:0': 'Elbrit · TELMIBRIT 40', 'p:rows:1': 'Not Elbrit' } } }];
    expect(answerProblem(rx, picked)).toBeNull();
    const c = aiCheck(picked[0]);
    expect(c.edits.rows).toEqual([[0, 'TELMIBRIT 40', 'elbrit_product', '', 'TELMIBRIT 40']]);
    expect(c.removed).toEqual(['Glimi M2']);
  });

  /* 3 Dec 2026 · Select: only the lines to do, tick boxes, one Not Elbrit for all at the bottom, then Undo */
  it('Select ticks the lines to do, marks them Not Elbrit together, and Undo takes it back', async () => {
    let got = null;
    render(<QuestionCard q={rx} index={0} value={val()} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByText('Not matched to Elbrit · 2 to do')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Ticked lines' })).getByRole('button', { name: 'Not Elbrit' }));
    expect(got[0].ai.res['p:rows:0']).toBe('Not Elbrit');
    expect(got[0].ai.res['p:rows:1']).toBe('Not Elbrit');
    expect(screen.getByText('2 marked Not Elbrit')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(got[0].ai.res['p:rows:0']).toBe('');
    expect(got[0].ai.res['p:rows:1']).toBe('');
  });
});

/* 1 Dec 2026 · a file with Elbrit lines and lines the AI took out: only the taken-out ones ask */
describe('Lines the AI took out', () => {
  it('only the removed lines ask; the Elbrit lines stay as they are; All not Elbrit answers the rest', async () => {
    const { aiIssues } = await import('../data/shape');
    const withList = () => ({ ...read(), elbrit_summary: { ...read().elbrit_summary, choices: ['TELMIBRIT 40', 'BRITVIT'] } });
    const v = [{ url: '/private/files/s.pdf', name: 's.pdf', size: 9, ai: { state: 'clear', why: '', redo: 0, fields: withList(), orig: withList() } }];
    expect(aiIssues(v[0]).map((i) => [i.id, i.name])).toEqual([['p:rows:2', 'Telma 40 Tab']]);
    let got = null;
    render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('Elbrit lines · 2 of 3')).toBeTruthy();
    expect(screen.getByText('Not matched to Elbrit · 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Not Elbrit' }));
    expect(got[0].ai.res['p:rows:2']).toBe('Not Elbrit');
    expect(answerProblem(file, got)).toBeNull();
  });
});

/* 1 Dec 2026 · a photo question takes several photos, one per tap */
describe('Several photos on a photo question', () => {
  it('a photo question takes as many photos as needed (no limit)', async () => {
    const { fileRules } = await import('../data/shape');
    expect(fileRules({ accept: 'image', camera: 1, max_files: 1 }).maxFiles).toBe(Infinity);
    expect(fileRules({ accept: 'pdf_image', max_files: 1 }).maxFiles).toBe(1);
  });
});

/* 29 Nov 2026 · a blank value on an Elbrit line: red on its cell, Take action goes there; typed in = solved, and yellow */
describe('Blank cells in the table', () => {
  const sheet = () => ({
    rows: [
      { product: 'VEINEX TAB', sales_qty: '', sales_value: null, rate: '', elbrit_product: 'VEINEX' },
      { product: 'Telma 40', sales_qty: '', sales_value: '', rate: '', elbrit_product: null },
    ],
    elbrit_summary: { lines: 2, elbrit: 1, others: 1 },
  });
  const v = () => [{ url: '/private/files/v.pdf', name: 'v.pdf', size: 1, ai: { state: 'clear', why: '', redo: 0, fields: sheet(), orig: sheet(), res: { 'r:rows:1': 'Other company' } } }];

  it('each blank value on an Elbrit line is an issue on its cell (not the rate, not other companies)', async () => {
    const { aiIssues } = await import('../data/shape');
    expect(aiIssues(v()[0]).filter((i) => !i.solved).map((i) => i.id)).toEqual(['c:rows:0:sales_qty', 'c:rows:0:sales_value']);
    /* one stop per line: both blank cells are red, the line counts once */
    const { aiOpen } = await import('../data/shape');
    expect(aiOpen(v()[0]).map((i) => i.id)).toEqual(['c:rows:0:sales_qty']);
    expect(answerProblem(file, v())).toBe('Fill 2 empty boxes in the table.');
  });

  it('the blank cells are red; typed in they are solved and yellow; the approver sees them as edited', () => {
    let got = null;
    const { rerender } = render(<QuestionCard q={file} index={0} value={v()} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    const box = screen.getByLabelText('Sales qty, line 1');
    expect(box.className).toMatch(/border-dashed/);
    expect(box.closest('tr').className).toMatch(/bg-danger-wash/);
    expect(box.closest('td').getAttribute('data-issue')).toBe('/private/files/v.pdf|c:rows:0:sales_qty');
    fireEvent.change(box, { target: { value: '12' } });
    rerender(<QuestionCard q={file} index={0} value={got} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByLabelText('Sales qty, line 1').className).toMatch(/bg-warning-wash/);
    expect(answerProblem(file, got)).toBe('Fill 1 empty box in the table.');
    expect(screen.getByLabelText('Sales value, line 1').className).toMatch(/border-dashed/);
    expect(aiCheck(got[0]).edits.rows).toEqual([[0, 'VEINEX', 'sales_qty', '', '12']]);
  });
});

/* 29 Nov 2026 · a blank the AI left says why (unclear_why); it never shows as a column */
describe('Why a value is blank', () => {
  it('the reason is on the red line, and the reason field is not a column', async () => {
    const { aiIssues, unclearWhy } = await import('../data/shape');
    expect(unclearWhy('sales_qty: smudged; closing_value: cut off', 'closing_value')).toBe('cut off');
    expect(unclearWhy('Sales qty: smudged', 'sales_qty')).toBe('smudged');
    const rows = () => [{ product: 'VEINEX TAB', sales_qty: null, sales_value: '0', elbrit_product: 'VEINEX', unclear_why: 'sales_qty: smudged' }];
    const f = { url: '/private/files/w.pdf', name: 'w.pdf', size: 1, ai: { state: 'clear', fields: { rows: rows(), elbrit_summary: { lines: 1, elbrit: 1 } }, orig: { rows: rows() } } };
    expect(aiIssues(f).map((i) => [i.id, i.text])).toEqual([['c:rows:0:sales_qty', 'Sales qty unclear (smudged)']]);
    render(<QuestionCard q={file} index={0} value={[f]} onChange={() => {}} onUpload={() => Promise.resolve({})} />);
    /* the rep sees only the highlighted blank — no reason text */
    expect(screen.queryByText(/Unclear on the file/)).toBeNull();
    expect(screen.getByLabelText('Sales qty, line 1').className).toMatch(/border-dashed/);
    expect(screen.queryByText('Unclear why')).toBeNull();
  });
});

/* 29 Nov 2026 · moving on to another record while a file uploads: the check is started at once, and the file lands in
   THAT record's draft even though its form was closed */
describe('Moving on while a file is checked', () => {
  it('starts the check from the page and keeps the file in the right draft after the form closes', async () => {
    const { SubjectForm } = await import('../components/SubjectForm');
    let release;
    const ran = [];
    const drafts = [];
    const api = {
      uploadFile: () => new Promise((r) => { release = () => r({ file_url: '/private/files/late.pdf', file_name: 'late.pdf', file_size: 5 }); }),
      aiJobStart: () => Promise.resolve({ job: 'JOB-LATE' }),
      aiJobRun: (j) => { ran.push(j); return new Promise(() => {}); },
      aiJobStatus: () => new Promise(() => {}),
    };
    const survey = { name: 'S-1', title: 'Statement', questions: [{ ...file, ai: { schema: { type: 'object', properties: {} } } }] };
    const row = { response: 'SR-9', state: 'todo', subject: { label: 'Dr A K Rai', code: '79147' } };
    let saved = null;
    const { unmount, container } = render(<SubjectForm survey={survey} row={row} rows={[row]} me={{}} draft={null} api={api} onBack={() => {}} onDraft={(a) => { saved = typeof a === 'function' ? a(saved) : a; drafts.push(saved); }} />);
    const input = container.querySelector('input[type=file]');
    fireEvent.change(input, { target: { files: [new File(['x'], 'late.pdf', { type: 'image/jpeg' })] } });
    unmount(); /* the rep taps another doctor before the upload is done */
    release();
    await waitFor(() => expect(ran).toEqual(['JOB-LATE']));
    await waitFor(() => expect(drafts.length).toBeGreaterThan(0));
    const last = drafts[drafts.length - 1];
    expect(last.q5[0]).toMatchObject({ url: '/private/files/late.pdf', job: 'JOB-LATE' });
  });

  it('the same record opened again before the upload finished shows the file when it lands', async () => {
    const { SubjectForm } = await import('../components/SubjectForm');
    let release;
    const api = {
      uploadFile: () => new Promise((r) => { release = () => r({ file_url: '/private/files/back.pdf', file_name: 'back.pdf', file_size: 5 }); }),
      aiJobStart: () => Promise.resolve({ job: 'JOB-BACK' }),
      aiJobRun: () => new Promise(() => {}),
      aiJobStatus: () => new Promise(() => {}),
    };
    const survey = { name: 'S-1', title: 'Statement', questions: [{ ...file, ai: { schema: { type: 'object', properties: {} } } }] };
    const row = { response: 'SR-10', state: 'todo', subject: { label: 'Dr A K Rai', code: '79147' } };
    const first = render(<SubjectForm survey={survey} row={row} rows={[row]} me={{}} draft={null} api={api} onBack={() => {}} onDraft={() => {}} />);
    fireEvent.change(first.container.querySelector('input[type=file]'), { target: { files: [new File(['x'], 'back.pdf', { type: 'image/jpeg' })] } });
    first.unmount(); /* to another doctor … */
    render(<SubjectForm survey={survey} row={row} rows={[row]} me={{}} draft={null} api={api} onBack={() => {}} onDraft={() => {}} />); /* … and back */
    release();
    await waitFor(() => expect(screen.getByText('back.pdf')).toBeTruthy());
  });

  it('a result that lands on opening is kept in the draft without a tap (the next opening shows it at once)', async () => {
    const { SubjectForm } = await import('../components/SubjectForm');
    const read = { state: 'clear', why: '', fields: { distributor_name: 'Buddha Medical Agencies' } };
    const api = { aiJobStatus: () => Promise.resolve({ status: 'Done', result: read }), aiJobRun: () => new Promise(() => {}) };
    const survey = { name: 'S-1', title: 'Statement', questions: [{ ...file, ai: { schema: { type: 'object', properties: {} } } }] };
    const row = { response: 'SR-11', state: 'todo', subject: { label: 'Dr A K Rai', code: '79147' } };
    const draft = { q5: [{ url: '/private/files/o.pdf', name: 'o.pdf', size: 5, job: 'JOB-OPEN', reading: Date.now() - 5000 }] };
    const drafts = [];
    render(<SubjectForm survey={survey} row={row} rows={[row]} me={{}} draft={draft} api={api} onBack={() => {}} onDraft={(a) => drafts.push(a)} />);
    await waitFor(() => expect(drafts.length).toBe(1));
    expect(drafts[0].q5[0].ai).toMatchObject({ state: 'clear', fields: { distributor_name: 'Buddha Medical Agencies' } });
    expect(drafts[0].q5[0].reading).toBeUndefined();
  });

  it('a form closed while its file is checked: the result is still put on the file in the draft', async () => {
    const { SubjectForm } = await import('../components/SubjectForm');
    let ready = false;
    const read = { state: 'clear', why: '', fields: { distributor_name: 'Buddha Medical Agencies' } };
    const api = { aiJobStatus: () => Promise.resolve(ready ? { status: 'Done', result: read } : { status: 'Reading', stage: 'read' }), aiJobRun: () => new Promise(() => {}) };
    const survey = { name: 'S-1', title: 'Statement', questions: [{ ...file, ai: { schema: { type: 'object', properties: {} } } }] };
    const row = { response: 'SR-12', state: 'todo', subject: { label: 'Dr A K Rai', code: '79147' } };
    let saved = { q5: [{ url: '/private/files/c.pdf', name: 'c.pdf', size: 5, job: 'JOB-CLOSE', reading: Date.now() - 5000 }] };
    const { unmount } = render(<SubjectForm survey={survey} row={row} rows={[row]} me={{}} draft={saved} api={api} onBack={() => {}} onDraft={(a) => { saved = typeof a === 'function' ? a(saved) : a; }} />);
    await waitFor(() => expect(screen.getByText('c.pdf')).toBeTruthy());
    unmount(); /* to another doctor while it is read */
    ready = true;
    await waitFor(() => expect(saved.q5[0].ai).toMatchObject({ state: 'clear' }), { timeout: 5000 });
  });
});

/* 29 Nov 2026 · the logic fixes from the review */
describe('Review fixes', () => {
  it('a rule the AI could not decide is not the rep’s to fix; only a rule not met is', async () => {
    const { aiIssues } = await import('../data/shape');
    const f = (why) => ({ url: '/f.pdf', name: 'f.pdf', size: 1, ai: { state: 'clerk', why, fields: { distributor_code: '' }, orig: { distributor_code: '' } } });
    expect(aiIssues(f("Distributor code matches the record's code in the ERP: Couldn't decide from the file"))).toEqual([]);
    expect(aiIssues(f('Not met: Readable')).map((i) => i.text)).toEqual(['Couldn’t read this file']);
  });

  it('a returned answer’s file (sent with its check, no AI read) is not "couldn’t check"; its check is sent again', async () => {
    const { aiUnchecked } = await import('../data/shape');
    const sent = { url: '/private/files/s.pdf', name: 's.pdf', size: 1, check: { edits: { fields: {}, rows: [[0, 'VEINEX', 'sales_qty', '', '0']] } } };
    expect(aiUnchecked(file, sent)).toBe(false);
    expect(answerProblem(file, [sent])).toBeNull();
    expect(toPayload([file], { q5: [sent] }).q5[0].check).toEqual(sent.check);
  });

  it('a file the AI does not read (skipped) needs nothing more', () => {
    expect(answerProblem(file, [{ url: '/x.docx', name: 'x.docx', size: 1, ai: { skipped: 1 } }])).toBeNull();
  });

  it('an empty line doesn’t hide the table, and columns past the seventh are shown', () => {
    const row = { product: 'VEINEX TAB', a1: '1', a2: '2', a3: '3', a4: '4', a5: '5', a6: '6', closing_value: null, elbrit_product: 'VEINEX' };
    const v = [{ url: '/w.pdf', name: 'w.pdf', size: 1, ai: { state: 'clear', fields: { rows: [null, row], elbrit_summary: { lines: 1, elbrit: 1 } }, orig: { rows: [null, row] } } }];
    render(<QuestionCard q={file} index={0} value={v} onChange={() => {}} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('VEINEX')).toBeTruthy();
    expect(screen.getByLabelText('Closing value, line 2')).toBeTruthy();
  });

  it('one name rule: initials and full names, firms and branches', async () => {
    const { erpNameMatch: m } = await import('../data/shape');
    expect(m('Dr. Ashok Kumar Rai, MBBS MD', 'Dr A K Rai')).toBe(true);
    expect(m('Dr Ashok Rai', 'Dr A K Rai')).toBe(true);
    expect(m('Dr S Rai', 'Dr A K Rai')).toBe(false);
    expect(m('Sai Medicals', 'Sri Sai Ram Medicals')).toBe(false);
    expect(m('S Medicals', 'Sai Medicals')).toBe(false);
    expect(m('M/s. BUDDHA MEDICAL AGENCIES PVT LTD', 'Buddha Medical Agencies (Ayodhya)')).toBe(true);
  });
});

/* 1 Dec 2026 · no Take action: why Submit is grey is listed above it, in plain words; a tap goes to the question */
describe('Why Submit is grey', () => {
  it('lists each question still left with what to do; no Take action', async () => {
    const { SubjectForm } = await import('../components/SubjectForm');
    const rows = () => ({ rows: [{ medicines: 'Telma 40', tablet: '10', elbrit_product: null }], elbrit_summary: { lines: 1, elbrit: 0, others: 1, items: [], choices: ['TELMIBRIT 40'] } });
    const survey = { name: 'S-2', title: 'Rx', questions: [{ id: 'q1', type: 'short_answer', label: 'Clinic name', required: 1 }, { ...file, id: 'q2', label: 'Prescription photo' }] };
    const row = { response: 'SR-10', state: 'todo', subject: { label: 'Dr A K Rai', code: '79147' } };
    const draft = { q2: [{ url: '/private/files/p.jpg', name: 'p.jpg', size: 1, ai: { state: 'clear', why: '', redo: 0, fields: rows(), orig: rows() } }] };
    render(<SubjectForm survey={survey} row={row} rows={[row]} me={{}} draft={draft} api={{}} onBack={() => {}} onDraft={() => {}} />);
    expect(screen.getByText('To submit, finish these 2:')).toBeTruthy();
    expect(screen.getByText('Answer this question.')).toBeTruthy();
    expect(screen.getByText('Choose Elbrit or not for 1 item.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Take action/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Submit' }).disabled).toBe(true);
  });
});

/* 1 Dec 2026 · several lines answered at once: tick them (or all), then Not Elbrit or an Elbrit product */
describe('Answering many lines at once', () => {
  /* 1 Dec 2026 · ticked lines can only be marked Not Elbrit together; an Elbrit product is picked line by line */
  it('ticks lines and marks them Not Elbrit together; products are picked one line at a time', async () => {
    const many = () => ({
      rows: [
        { medicines: 'Telma 40', tablet: '10', elbrit_product: null },
        { medicines: 'Glimi M2', tablet: '15', elbrit_product: null },
        { medicines: 'Pan 40', tablet: '5', elbrit_product: null },
      ],
      elbrit_summary: { lines: 3, elbrit: 0, others: 3, items: [], choices: ['TELMIBRIT 40', 'GLIMIBRIT M2'] },
    });
    const v = [{ url: '/private/files/m.jpg', name: 'm.jpg', size: 1, ai: { state: 'clear', why: '', redo: 0, fields: many(), orig: many() } }];
    let got = null;
    const { rerender } = render(<QuestionCard q={file} index={0} value={v} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    /* 3 Dec 2026 · Select shows only the lines to do, each with a tick box; the bar at the bottom marks them */
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByLabelText(/Telma 40/));
    fireEvent.click(screen.getByLabelText(/Glimi M2/));
    expect(screen.getByText('2 selected')).toBeTruthy();
    expect(screen.queryByLabelText('Elbrit product for Pan 40')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop selecting' }));
    fireEvent.click(screen.getByLabelText('Elbrit product for Telma 40'));
    fireEvent.change(await screen.findByLabelText('Search Elbrit products'), { target: { value: 'telmi' } });
    expect(screen.queryByRole('button', { name: 'GLIMIBRIT M2' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'TELMIBRIT 40' }));
    rerender(<QuestionCard q={file} index={0} value={got} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    fireEvent.click(screen.getByLabelText('Elbrit product for Glimi M2'));
    fireEvent.click(await screen.findByRole('button', { name: 'TELMIBRIT 40' }));
    expect(got[0].ai.fields.rows.map((r) => r.elbrit_product)).toEqual(['TELMIBRIT 40', 'TELMIBRIT 40', null]);
    rerender(<QuestionCard q={file} index={0} value={got} onChange={(x) => { got = x; }} onUpload={() => Promise.resolve({})} />);
    expect(screen.getByText('1 to do')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull(); /* one line left: no Select */
    fireEvent.click(screen.getAllByRole('button', { name: 'Not Elbrit', pressed: false })[2]);
    expect(got[0].ai.fields.rows.map((r) => r.elbrit_product)).toEqual(['TELMIBRIT 40', 'TELMIBRIT 40', null]);
    expect(got[0].ai.res['p:rows:2']).toBe('Not Elbrit');
    expect(answerProblem(file, got)).toBeNull();
  });
});

/* 1 Dec 2026 · an uploaded photo is shown small on the question; a tap shows it bigger */
describe('Photo of an uploaded file', () => {
  it('shows the photo small and bigger on a tap', async () => {
    const was = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:photo-1';
    try {
      const photo = { id: 'q7', type: 'file_upload', label: 'Prescription photo', accept: 'image', camera: 1 };
      const api = { fileBlob: () => Promise.resolve(new Blob(['x'], { type: 'image/jpeg' })) };
      render(<QuestionCard q={photo} index={0} value={[{ url: '/private/files/rx-1.jpg', name: 'rx-1.jpg', size: 1 }]} onChange={() => {}} onUpload={() => Promise.resolve({})} api={api} response="SR-1" />);
      const thumb = await screen.findByRole('button', { name: 'See the photo rx-1.jpg' });
      expect(thumb.querySelector('img').getAttribute('src')).toBe('blob:photo-1');
      fireEvent.click(thumb);
      expect((await screen.findByRole('img', { name: 'rx-1.jpg' })).getAttribute('src')).toBe('blob:photo-1');
    } finally {
      URL.createObjectURL = was;
    }
  });
});

/* 2 Dec 2026 · the approver sees the rep's answers to the AI's questions: a line marked Not Elbrit shows as Not Elbrit */
describe('The approver view of an AI check', () => {
  it('shows a line the rep marked Not Elbrit, and the Elbrit one the rep picked', () => {
    const read = {
      rows: [
        { medicines: 'Telma 40', tablet: '10', elbrit_product: null },
        { medicines: 'Pan 40', tablet: '5', elbrit_product: null },
      ],
      elbrit_summary: { lines: 2, elbrit: 0, others: 2, items: [], choices: ['TELMIBRIT 40'] },
    };
    const file = {
      url: '/private/files/rx.jpg',
      name: 'rx.jpg',
      check: { edits: { fields: {}, rows: [[0, 'Telma 40', 'elbrit_product', '', 'TELMIBRIT 40']] }, issues: [{ t: 'Elbrit or not?', at: 'row:rows:1', name: 'Pan 40', res: 'Not Elbrit' }] },
    };
    const shown = reviewFile(file, { state: 'clerk', why: '', fields: read });
    expect(shown.ai.res['p:rows:1']).toBe('Not Elbrit');
    render(<AiCheck f={shown} disabled review />);
    expect(screen.getByText('Not Elbrit')).toBeTruthy();
    expect(screen.getAllByText('TELMIBRIT 40').length).toBeGreaterThan(0);
  });
});

