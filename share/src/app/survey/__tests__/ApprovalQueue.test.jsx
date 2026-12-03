import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SurveyPage } from '../components/SurveyPage';
import { ApprovalQueue } from '../components/ApprovalQueue';
import { createSurveyApi } from '../api';
import { changedAnswers, fileBack, generalReasons, kindOf, toItem, valuesBack } from '../data/approvalItems';

/* 1 Dec 2026 · /survey/approve on the shared Approval Layout: List (first) | Cards, Reject with a reason, Edit and
   approve with the survey's own inputs, Approve — each behind the Undo. */

function setup() {
  const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0 });
  const spy = vi.spyOn(api, 'approval');
  render(<ApprovalQueue api={api} undoMs={10} />);
  return { api, spy };
}
const decided = (spy) => spy.mock.calls.map(([a]) => a).filter((a) => a.action === 'decide' || a.action === 'approve_all');

describe('To approve (the shared layout)', () => {
  it('the page keeps its heading; the list opens on what needs you, with the AI flag', async () => {
    const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0 });
    render(<SurveyPage api={api} campaign="approve" onBack={() => {}} />);
    expect(await screen.findByRole('heading', { name: 'To approve' })).toBeTruthy();
    expect(await screen.findByText('Ganga Pharma Agencies')).toBeTruthy();
    expect(screen.getByText('Shree Medicos')).toBeTruthy();
    expect(screen.getByText('Invoice: Not met: total min')).toBeTruthy();
    expect(screen.getByText('List')).toBeTruthy();
    expect(screen.getByText('Cards')).toBeTruthy();
    expect(screen.getByText(/1 was clear and approved by the AI\./)).toBeTruthy();
  });

  it('opening one shows every answer; Approve sends it after the Undo', async () => {
    const user = userEvent.setup();
    const { spy } = setup();
    await user.click(await screen.findByText('Shree Medicos'));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Units in stock')).toBeTruthy();
    expect(within(sheet).getByText('12')).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decided(spy)).toEqual([{ action: 'decide', response: 'SR-MOCK-A2', decision: 'approve', note: '' }]));
    expect(await screen.findByText('Approved.')).toBeTruthy();
  });

  it('Reject: a reason from the list (by question, or general), then it is sent', async () => {
    const user = userEvent.setup();
    const { spy } = setup();
    await user.click(await screen.findByRole('button', { name: 'Reject Ganga Pharma Agencies' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('group', { name: 'A question is wrong' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /Units in stock · number looks wrong/ })).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Wrong distributor' }));
    await user.click(within(sheet).getAllByRole('button', { name: 'Reject' }).at(-1));
    await waitFor(() => expect(decided(spy)[0]).toMatchObject({ response: 'SR-MOCK-A1', decision: 'reject', note: 'Wrong distributor' }));
    expect(await screen.findByText('Rejected — the rep sees your reason.')).toBeTruthy();
  });

  it('Reject and redo: the survey sends it back one level, in amber, with who sent it back before', async () => {
    const user = userEvent.setup();
    const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0 });
    const orig = api.approval.bind(api);
    const spy = vi.spyOn(api, 'approval').mockImplementation(async (a) => {
      const r = await orig(a);
      if (a.action === 'list' && r?.items?.length) r.items = r.items.map((x) => (x.response === 'SR-MOCK-A1' ? { ...x, reject: 'redo', back_to: 'ABM', back: { role: 'RBM', by_name: 'Meena S', note: 'Total is off' } } : x));
      return r;
    });
    render(<ApprovalQueue api={api} undoMs={10} />);
    await user.click(await screen.findByRole('button', { name: 'Reject Ganga Pharma Agencies' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText(/Sent back by Meena S \(RBM\)/)).toBeTruthy();
    expect(within(sheet).getByText(/It goes back to ABM to redo/)).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Wrong distributor' }));
    await user.click(within(sheet).getAllByRole('button', { name: 'Reject' }).at(-1));
    await waitFor(() => expect(decided(spy)[0]).toMatchObject({ response: 'SR-MOCK-A1', decision: 'return', note: 'Wrong distributor' }));
    expect(await screen.findByText('Sent back to ABM to redo.')).toBeTruthy();
  });

  it('Edit: ✓ Approve approves with the changes; ← goes back with nothing sent', async () => {
    const user = userEvent.setup();
    const { spy } = setup();
    await user.click(await screen.findByText('Ganga Pharma Agencies'));
    let sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Edit' }));
    fireEvent.change(within(sheet).getByDisplayValue('38'), { target: { value: '40' } });
    await user.click(within(sheet).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(decided(spy)).toEqual([]);
    await user.click(screen.getByText('Ganga Pharma Agencies'));
    sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Edit' }));
    expect(within(sheet).getByDisplayValue('38')).toBeTruthy();
    fireEvent.change(within(sheet).getByDisplayValue('38'), { target: { value: '40' } });
    await user.click(within(sheet).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decided(spy)[0]).toMatchObject({ response: 'SR-MOCK-A1', decision: 'edit_approve' }));
    expect(JSON.parse(decided(spy)[0].answers)).toEqual([{ id: 'q1', answer: '40' }]);
    expect(await screen.findByText('Approved with your changes.')).toBeTruthy();
  });

  it('Edit shows the photo being corrected as a small row; a tap opens it right there in the sheet', async () => {
    const user = userEvent.setup();
    const made = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:rx';
    const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0 });
    const orig = api.approval.bind(api);
    vi.spyOn(api, 'approval').mockImplementation(async (a) => {
      const r = await orig(a);
      if (a.action === 'list' && r?.items?.length) r.items = r.items.map((x) => (x.response === 'SR-MOCK-A1' ? { ...x, answers: [...x.answers, { id: 'q9', label: 'Invoice photo', type: 'file_upload', answer: [{ url: '/private/files/rx.jpg', name: 'rx.jpg', size: 30720 }] }] } : x));
      if (a.action === 'list' && r?.forms?.['SC-2026-0040']) r.forms = { ...r.forms, 'SC-2026-0040': [...r.forms['SC-2026-0040'], { id: 'q9', label: 'Invoice photo', type: 'file_upload' }] };
      return r;
    });
    api.fileBlob = vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' }));
    render(<ApprovalQueue api={api} undoMs={10} />);
    await user.click(await screen.findByText('Ganga Pharma Agencies'));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Edit' }));
    const row = await within(sheet).findByRole('button', { name: 'See the photo rx.jpg' });
    expect(row.textContent).toMatch(/30 KB · Tap to view/);
    await user.click(row);
    expect(within(sheet).getByRole('button', { name: 'Hide the photo rx.jpg' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    URL.createObjectURL = made;
  });

  it('List / Cards is remembered: rebuilt (the phone’s Back, a reload), it comes back as Cards', async () => {
    const user = userEvent.setup();
    const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0 });
    const first = render(<ApprovalQueue api={api} undoMs={10} />);
    await screen.findByText('Ganga Pharma Agencies');
    await user.click(screen.getByRole('tab', { name: 'Cards' }));
    first.unmount();
    render(<ApprovalQueue api={api} undoMs={10} />);
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Cards' }).getAttribute('aria-selected')).toBe('true'));
    window.sessionStorage.removeItem('approval-layout-view');
  });

  it('Cards: the pencil edits; ← goes back to the card (still Cards); ✓ Approve approves with the changes', async () => {
    const user = userEvent.setup();
    const { spy } = setup();
    await screen.findByText('Ganga Pharma Agencies');
    await user.click(screen.getByRole('tab', { name: 'Cards' }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    let sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(decided(spy)).toEqual([]);
    expect(screen.getByRole('tab', { name: 'Cards' }).getAttribute('aria-selected')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    sheet = await screen.findByRole('dialog');
    const box = within(sheet).queryByDisplayValue('38') || within(sheet).getByDisplayValue('12');
    const was = box.value;
    fireEvent.change(box, { target: { value: String(Number(was) + 2) } });
    await user.click(within(sheet).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decided(spy)[0]).toMatchObject({ decision: 'edit_approve' }));
    expect(JSON.parse(decided(spy)[0].answers)[0].answer).toBe(String(Number(was) + 2));
    expect(screen.getByRole('tab', { name: 'Cards' }).getAttribute('aria-selected')).toBe('true');
    window.sessionStorage.removeItem('approval-layout-view');
  });
});

describe('survey answers as layout items', () => {
  const row = {
    response: 'SR-1', campaign: 'C1', title: 'Prescription Survey', rep: 'Ravi', rep_id: 'E1', rep_hq: 'Lucknow', submitted_on: '2026-11-30 10:00', status: 'Pending', can_edit: 1,
    subject: { doctype: 'Lead', name: 'L-1', label: 'Dr A', hq: 'Lucknow' },
    ai: { state: 'clerk', why: 'Doctor name differs; Date missing' },
    answers: [{ id: 'q4', type: 'file_upload', label: 'Prescription', answer: [{ url: '/private/files/rx.jpg', name: 'rx.jpg', check: { edits: { fields: {}, rows: [] }, reason: 'x' } }] }],
  };
  it('the kind, the flag, the reasons', () => {
    expect(kindOf([{ type: 'file_upload', label: 'Prescription' }])).toBe('rx');
    expect(kindOf([{ type: 'repeat', fields: [{ type: 'map_location' }] }])).toBe('location');
    expect(kindOf([{ type: 'rating' }])).toBe('answers');
    const it = toItem(row, {});
    expect(it.title).toBe('Dr A');
    expect(it.team.name).toBe('Lucknow');
    expect(it.note).toEqual({ tone: 'danger', text: 'Doctor name differs' });
    expect(it.checks).toHaveLength(2);
    expect(it.questions[0]).toMatchObject({ id: 'q4', title: 'Prescription', type: 'photo' });
    expect(generalReasons(row)).toEqual(['Wrong doctor', 'Duplicate']);
    expect(toItem({ ...row, can_edit: 0 }, {}).canEdit).toBe(false);
  });
  it('a file the approver did not touch goes back as it was; a corrected one gets its edits again', () => {
    const f = row.answers[0].answer[0];
    expect(changedAnswers(row, valuesBack({ q4: [{ ...f, ai: { fields: { a: '1' }, orig: { a: '1' } } }] }))).toEqual([]);
    const back = fileBack({ ...f, touched: true, ai: { fields: { doctor_name: 'Dr B' }, orig: { doctor_name: 'Dr A' } } });
    expect(back.check.edits).toEqual({ fields: { doctor_name: ['Dr A', 'Dr B'] }, rows: [] });
    expect(back.check.reason).toBe('x');
    expect(back.ai).toBeUndefined();
    expect(back.touched).toBeUndefined();
  });
});
