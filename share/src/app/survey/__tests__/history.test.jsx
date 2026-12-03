import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QuestionCard } from '../components/QuestionCard';

/* 2 Dec 2026 · the rep's History: a sent photo to see and zoom, the AI check as it ended (with what it read), an
   approver's change under its question, a map pin on a map */
const file = { id: 'q5', type: 'file_upload', label: 'Prescription', required: 1, accept: 'image', max_files: 1, ai: { schema: { type: 'object', properties: {} } } };
const fields = () => ({ doctor_name: 'Dr A Kumar', date: '01/12/2026', rows: [{ medicine: 'BRITORVA 20', tablets: '30', elbrit_product: 'BRITORVA 20' }] });

const made = URL.createObjectURL;
beforeAll(() => {
  URL.createObjectURL = () => 'blob:photo';
});
afterAll(() => {
  URL.createObjectURL = made;
});

const api = (extra = {}) => ({
  fileBlob: vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' })),
  savedRead: vi.fn(async () => ({ ok: 1, readable: true, state: 'clear', why: '', fields: fields() })),
  ...extra,
});

describe('History: a sent answer, as a card', () => {
  it('a flagged photo: the picture to zoom, AI flagged with why, and what the AI read', async () => {
    const a = api();
    const v = [{ url: '/private/files/rx.jpg', name: 'rx.jpg', size: 2048, check: { flags: ['Doctor name differs: Dr R Suresh'], issues: [] } }];
    render(<QuestionCard q={file} index={0} value={v} readOnly flat api={a} response="SR-1" />);
    expect(await screen.findByRole('button', { name: 'See the photo rx.jpg' })).toBeTruthy();
    expect(screen.getByText('AI flagged 1')).toBeTruthy();
    expect(screen.getByText(/Doctor name differs: Dr R Suresh/)).toBeTruthy();
    await waitFor(() => expect(a.savedRead).toHaveBeenCalledWith({ response: 'SR-1', question: 'q5', file_url: '/private/files/rx.jpg' }));
    expect(await screen.findByText('Dr A Kumar')).toBeTruthy();
  });

  it("the app can't read the ERP's private file directly: the rep's own photo comes through survey_my_file", async () => {
    const a = api({ fileBlob: vi.fn(async () => null), myFile: vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' })), approvalFile: vi.fn(async () => null) });
    const v = [{ url: '/private/files/mine.jpg', name: 'mine.jpg', size: 10 }];
    render(<QuestionCard q={file} index={0} value={v} readOnly flat api={a} response="SR-9" />);
    expect(await screen.findByRole('button', { name: 'See the photo mine.jpg' })).toBeTruthy();
    expect(a.myFile).toHaveBeenCalledWith('SR-9', '/private/files/mine.jpg');
    expect(a.approvalFile).not.toHaveBeenCalled();
  });

  it('the photo is a small thumbnail; a tap opens it right there in the card (no new page), a tap again folds it', async () => {
    const v = [{ url: '/private/files/thumb.jpg', name: 'thumb.jpg', size: 45056 }];
    render(<QuestionCard q={file} index={0} value={v} readOnly flat api={api()} response="SR-7" />);
    const thumb = await screen.findByRole('button', { name: 'See the photo thumb.jpg' });
    expect(thumb.textContent).toMatch(/44 KB · Tap to view/);
    expect(thumb.getAttribute('aria-expanded')).toBe('false');
    thumb.click();
    const open = await screen.findByRole('button', { name: 'Hide the photo thumb.jpg' });
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByAltText('thumb.jpg')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a changed cell: what the AI read struck out, then the new value — or just the new value when the AI read nothing (never "blank")', async () => {
    const two = () => ({ doctor_name: 'Dr A Kumar', rows: [{ medicine: 'BRITORVA 20', tablets: '30', elbrit_product: 'BRITORVA 20' }, { medicine: 'BISOBRIT 5', tablets: null, elbrit_product: 'BISOBRIT 5' }] });
    const a = api({ savedRead: vi.fn(async () => ({ ok: 1, readable: true, state: 'clear', why: '', fields: two() })) });
    const v = [{ url: '/private/files/e.jpg', name: 'e.jpg', size: 10, check: { edits: { fields: {}, rows: [[0, 'BRITORVA 20', 'tablets', '30', '60'], [1, 'BISOBRIT 5', 'tablets', null, '67']] } } }];
    const { container } = render(<QuestionCard q={file} index={0} value={v} readOnly flat api={a} response="SR-8" />);
    expect(await screen.findByText(/Changed by the rep · struck out is what the AI read/)).toBeTruthy();
    expect(container.textContent).toMatch(/was 3060/);
    expect(container.textContent).toMatch(/added 67/);
    expect(container.querySelector('s')).toBeTruthy();
    expect(container.textContent).not.toMatch(/blank/);
  });

  it('a clean photo (sent without a check): AI clear once the kept read is back', async () => {
    const v = [{ url: '/private/files/ok.jpg', name: 'ok.jpg', size: 10 }];
    render(<QuestionCard q={file} index={0} value={v} readOnly flat api={api()} response="SR-2" />);
    expect(await screen.findByText('AI clear')).toBeTruthy();
  });

  it("an approver's change shows under the answer: who, and what the rep sent", () => {
    const q = { id: 'q1', type: 'number', label: 'Units' };
    render(<QuestionCard q={q} index={0} value={40} readOnly flat api={api()} response="SR-3" edit={{ id: 'q1', by_name: 'Giridharan', before: '38', after: '40' }} />);
    expect(screen.getByText('40')).toBeTruthy();
    expect(screen.getByText('Changed by Giridharan')).toBeTruthy();
    expect(screen.getByText(/you sent “38”/)).toBeTruthy();
  });

  it('a map pin: on a map, with the place under it', () => {
    const q = { id: 'q2', type: 'map_location', label: 'Clinic location' };
    const { container } = render(<QuestionCard q={q} index={0} value={{ lat: 13.08, lng: 80.27, name: 'Kumar Clinic', address: 'Anna Nagar, Chennai' }} readOnly flat api={api()} response="SR-4" />);
    expect(screen.getByText('Kumar Clinic')).toBeTruthy();
    expect(container.querySelector('.h-44')).toBeTruthy();
  });
});
