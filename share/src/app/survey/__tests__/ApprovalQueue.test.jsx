import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SurveyPage } from '../components/SurveyPage';
import { createSurveyApi } from '../api';

/* 26 Nov 2026 · Survey Studio approvals — /survey/approve, the approver's "To approve" (Studio's Approver preview). */

function setup() {
  const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0 });
  const onBack = vi.fn();
  render(<SurveyPage api={api} campaign="approve" onBack={onBack} />);
  return { api, onBack };
}
const circles = () => within(screen.getByRole('tablist', { name: 'Who to approve' })).getAllByRole('tab').map((t) => t.getAttribute('aria-label'));

describe('To approve', () => {
  /* 29 Nov 2026 · circles as in the surveys: All · each team member (waiting first, done last with a tick);
     30 Nov 2026 · History is the pill beside the progress; each answer is a card that opens on tap */
  it('shows the progress, what the AI approved, the circles and every waiting answer under All', async () => {
    const user = userEvent.setup();
    setup();
    expect(await screen.findByRole('heading', { name: 'To approve' })).toBeTruthy();
    await waitFor(() => expect(circles()[0]).toBe('All, 2 waiting'));
    expect(circles()[1]).toMatch(/^Ravi.*, 2 waiting$/);
    expect(circles()[2]).toMatch(/^Meena.*, all done$/);
    expect(screen.getByRole('button', { name: /^History, \d+ decided$/ })).toBeTruthy();
    expect(screen.getByText(/1 was Clear and approved by the AI\./)).toBeTruthy();
    expect(screen.getByText('Ganga Pharma Agencies')).toBeTruthy();
    expect(screen.getByText('Clerk')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Ganga Pharma Agencies/ }));
    expect(screen.getByText('Invoice: Not met: total min')).toBeTruthy();
  });

  it('Return needs a reason; then the answer leaves the queue', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText('Ganga Pharma Agencies');
    await user.click(screen.getByRole('button', { name: /Ganga Pharma Agencies/ }));
    await user.click(screen.getAllByRole('button', { name: 'Return' })[0]);
    const send = screen.getByRole('button', { name: 'Send back' });
    expect(send.disabled).toBe(true);
    await user.type(screen.getByRole('textbox', { name: 'Why are you returning it?' }), 'Wrong month');
    await user.click(screen.getByRole('button', { name: 'Send back' }));
    expect(await screen.findByText('Sent back — the rep sees your reason.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Ganga Pharma Agencies')).toBeNull());
    expect(circles()[0]).toBe('All, 1 waiting');
  });

  /* 1 Dec 2026 · Reject is final: a reason is needed (a ready one, or typed) */
  it('Reject needs a reason; a ready reason fills it; then the answer leaves the queue', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText('Ganga Pharma Agencies');
    await user.click(screen.getByRole('button', { name: /Ganga Pharma Agencies/ }));
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const go = screen.getAllByRole('button', { name: 'Reject' }).at(-1);
    expect(go.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Duplicate answer' }));
    expect(screen.getByRole('textbox', { name: 'Why are you rejecting it?' }).value).toBe('Duplicate answer');
    await user.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1));
    expect(await screen.findByText('Rejected — the rep sees your reason.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Ganga Pharma Agencies')).toBeNull());
  });

  /* 1 Dec 2026 · Edit and approve: correct an answer, then approve; nothing changed, nothing to approve */
  it('Edit and approve saves the corrected answer with the approval', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await screen.findByText('Shree Medicos');
    await user.click(screen.getByRole('button', { name: /Shree Medicos/ }));
    await user.click(screen.getByRole('button', { name: 'Edit and approve' }));
    expect(screen.getByRole('button', { name: 'Change something first' }).disabled).toBe(true);
    const box = screen.getByLabelText('Units in stock');
    await user.clear(box);
    await user.type(box, '15');
    expect(screen.getByText('Was: 12')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Approve with 1 change' }));
    expect(await screen.findByText('Approved with your changes.')).toBeTruthy();
    const done = await api.approval({ action: 'list', which: 'done' });
    expect(done.items.find((x) => x.subject.label === 'Shree Medicos').answers[0].answer).toBe('15');
  });

  it('a team member’s circle shows only theirs; Approve all approves them', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText('Ganga Pharma Agencies');
    const ravi = within(screen.getByRole('tablist', { name: 'Who to approve' })).getAllByRole('tab')[1];
    await user.click(ravi);
    await user.click(await screen.findByRole('button', { name: 'Approve all 2' }));
    expect(await screen.findByText('Approved 2.')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Nothing waiting from Ravi/)).toBeTruthy());
  });

  it('History lists what was decided, with who and why on tap', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText('Ganga Pharma Agencies');
    await user.click(screen.getByRole('button', { name: /^History, \d+ decided$/ }));
    const decided = await screen.findAllByText(/^(Approved|Approved · AI|Sent back)$/);
    expect(decided.length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^To approve, \d+ waiting$/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('Back fires onBack', async () => {
    const user = userEvent.setup();
    const { onBack } = setup();
    await screen.findByRole('heading', { name: 'To approve' });
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

/* 29 Nov 2026 · the AI check on the approver's card */
describe('The AI check on the approval card', () => {
  it('shows the file’s AI read with the rep’s corrections in yellow and the lines removed', async () => {
    const { ApprovalQueue } = await import('../components/ApprovalQueue');
    const file = { url: '/private/files/s.pdf', name: 's.pdf', size: 9, check: { edits: { fields: {}, rows: [[0, 'BRITVIT', 'sales_qty', '', '12']] }, removed: ['PARACIP'] } };
    const read = { state: 'clear', why: '', fields: { distributor_name: 'Buddha Medical Agencies', elbrit_summary: { lines: 2, elbrit: 1 }, items: [{ elbrit_product: 'BRITVIT', product: 'Britvit tab', sales_qty: null }, { elbrit_product: '', product: 'PARACIP' }] } };
    const it0 = { response: 'SR-1', campaign: 'C1', title: 'Statement', rep: 'A K Singh', rep_id: 'E1', subject: { label: 'Buddha Medical Agencies' }, submitted_on: '2026-11-29 10:00', status: 'Pending', ai: {}, answers: [{ id: 'q1', label: 'Statement', type: 'file_upload', answer: [file] }] };
    const calls = [];
    const api = { approval: (a) => { calls.push(a.action); return Promise.resolve(a.action === 'reads' ? { reads: { q1: { [file.url]: read } } } : { items: [] }); } };
    render(<ApprovalQueue api={api} approvals={{ loaded: true, items: [it0], done: [], all: 0, err: '', reload: () => {} }} />);
    await userEvent.click(screen.getByRole('button', { name: new RegExp(it0.subject.label) }));
    const cell = await screen.findByTitle(/Edited by the rep · was:/);
    expect(cell.textContent).toBe('12');
    expect(screen.getAllByText('Edited by the rep').length).toBeGreaterThan(0);
    expect(screen.getByText('PARACIP')).toBeTruthy();
    expect(calls).toContain('reads');
  });

  it('a file inside a Repeated group’s entry gets its AI check too, named by its entry', async () => {
    const { ApprovalQueue } = await import('../components/ApprovalQueue');
    const file = { url: '/private/files/p2.jpg', name: 'p2.jpg', size: 9, check: { edits: { fields: {}, rows: [[0, 'CILNITAB 10', 'qty', '', '30']] } } };
    const read = { state: 'clear', why: '', fields: { doctor_name: 'Dr A K Rai', elbrit_summary: { lines: 1, elbrit: 1 }, medicines: [{ elbrit_product: 'CILNITAB 10', medicine: 'Cilnitab 10', qty: null }] } };
    const it0 = { response: 'SR-2', campaign: 'C1', title: 'Prescriptions', rep: 'A K Singh', rep_id: 'E1', subject: { label: 'Dr A K Rai' }, submitted_on: '2026-11-29 10:00', status: 'Pending', ai: {},
      answers: [{ id: 'g1', label: 'Prescriptions', type: 'repeat', fields: [{ id: 'rx', label: 'Prescription photo', type: 'file_upload' }], answer: [{ rx: [] }, { rx: [file] }] }] };
    const api = { approval: (a) => Promise.resolve(a.action === 'reads' ? { reads: { 'g1.rx': { [file.url]: read } } } : { items: [] }) };
    render(<ApprovalQueue api={api} approvals={{ loaded: true, items: [it0], done: [], all: 0, err: '', reload: () => {} }} />);
    await userEvent.click(screen.getByRole('button', { name: new RegExp(it0.subject.label) }));
    const cell = await screen.findByTitle(/Edited by the rep · was:/);
    expect(cell.textContent).toBe('30');
    expect(screen.getByText('Entry 2 · Prescription photo')).toBeTruthy();
  });
});

/* 30 Nov 2026 · answers shown as the survey shows a completed one */
describe('Answers on the approval card and in History', () => {
  it('a place shows its name, address and the pin to open; timings show day by day', async () => {
    const { ApprovalQueue } = await import('../components/ApprovalQueue');
    const place = { lat: 26.77, lng: 82.17, name: 'Rai Clinic', address: 'Civil Lines, Ayodhya 224001', how: 'place', place_id: 'gp-1' };
    const week = { place_name: 'Rai Clinic', days: { Monday: { state: 'open', slots: [['10:00', '13:00']] } } };
    const done = { response: 'SR-9', campaign: 'C1', title: 'Doctor location', rep: 'A K Singh', rep_id: 'E1', subject: { label: 'Dr A K Rai' }, submitted_on: '2026-11-29 10:00', status: 'Approved', by_name: 'Ravi', at: '2026-11-29 12:00', ai: {},
      answers: [{ id: 'q1', label: 'Clinic', type: 'map_location', answer: place }, { id: 'q2', label: 'Visiting timings', type: 'timings', answer: week }] };
    render(<ApprovalQueue api={{ approval: () => Promise.resolve({ items: [] }) }} approvals={{ loaded: true, items: [], done: [done], all: 0, err: '', reload: () => {} }} />);
    await userEvent.click(screen.getByRole('button', { name: /^History, \d+ decided$/ }));
    await userEvent.click(screen.getByRole('button', { name: /Dr A K Rai/ }));
    expect(screen.getByText('Rai Clinic', { selector: 'p.text-14' })).toBeTruthy();
    expect(screen.getByText('Civil Lines, Ayodhya 224001')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open in Google Maps' }).getAttribute('href')).toContain('26.77');
    expect(screen.getByText('Visiting timings')).toBeTruthy();
  });
});
