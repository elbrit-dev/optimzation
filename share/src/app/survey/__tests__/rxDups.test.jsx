import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RxScreen } from '../components/RxScreen';
import { rxDupLocal, rxGoneList, rxGoneSave, rxSave, rxStop, rxTwinNext } from '../data/rx';

vi.mock('../data/localFiles', () => ({ keepFile: async () => {}, dropFile: async () => {}, keptFile: async () => new File(['x'], 'rx.jpg', { type: 'image/jpeg' }) }));

/* 15 Dec 2026 · a duplicate on the rep's phone: marked, never sent, Remove or Report (made-up people) */
const it1 = (id, over = {}) => ({
  id, at: '2026-12-15T10:00:00Z', key: `rx|S1|${id}`, name: `${id}.jpg`, size: 10, type: 'image/jpeg', step: 'done', job: `J-${id}`, temp: `/private/files/${id}.jpg`, anyway: 0, how: 'ai', match: { doctors: [] },
  doctor: { name: 'L1', label: 'Dr Made Up', meta: '' },
  read: { readable: true, fields: { doctor_name: 'Dr Made Up', date: `0${id.length}/12/2026`, check_product: true, count: 8, product_line: `P weekly ${id}` }, fp: { v: 2, image: '1111222233334444', file: id, meds: [] } },
  ...over,
});

describe('the photos waiting on the phone', () => {
  it('each photo is laid on the ones before it, once', () => {
    const a = it1('a');
    const b = it1('bb');
    expect(rxTwinNext([a])).toBeNull();
    expect(rxTwinNext([a, b])).toMatchObject({ it: { id: 'bb' }, jobs: ['J-a'] });
    expect(rxTwinNext([a, { ...b, laid: ['J-a'] }])).toBeNull();
    expect(rxTwinNext([a, { ...b, read: { ...b.read, fp: { image: 'x' } } }])).toBeNull(); /* (read by an older app) */
  });
  it('what the app server found marks the later one; two printed ones of one layout are not marked', () => {
    const a = it1('a');
    const b = it1('bb');
    expect(rxDupLocal([a, b]).size).toBe(0); /* (the same old picture code on both) */
    const m = rxDupLocal([a, { ...b, twin: { job: 'J-a', how: 'same picture' } }]);
    expect(m.get('bb')).toMatchObject({ block: 1, local: 1, of: 'a' });
    expect(m.has('a')).toBe(false);
  });
  it('a duplicate stops a photo before any other flag', () => {
    const x = it1('a', {});
    x.read = { ...x.read, flags: [{ code: 'screen_photo', label: 'Photo of a screen' }], dup: { how: 'same picture', of: 'RX-1', doctor: 'Dr Made Up', at: '2026-12-14', block: 1 } };
    expect(rxStop(x)).toMatchObject({ kind: 'dup', label: 'Already sent for Dr Made Up · 14 Dec' });
  });
});

describe('sending', () => {
  beforeEach(() => {
    const kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) });
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
    vi.stubGlobal('CSS', { escape: (v) => String(v), supports: () => false });
    Element.prototype.animate = vi.fn(() => ({ finished: Promise.resolve(), cancel() {}, onfinish: null }));
  });
  afterEach(() => vi.unstubAllGlobals());
  const survey = { campaign: 'S1', title: 'OPD', rows: [], rx: { product: 'P', label: 'P', min: 10 } };
  const mk = (over) => ({
    rxDups: vi.fn(async () => ({})), rxPrints: vi.fn(), rxSend: vi.fn(async () => ({ ok: 1 })), uploadFile: vi.fn(async () => ({ file_url: '/private/files/up.jpg', file_name: 'up.jpg', file_size: 10 })),
    aiJobStatus: vi.fn(async () => null), rxMatch: vi.fn(async () => null), tickets: vi.fn(async () => ({ items: [], counts: {} })), ...over,
  });
  const sendAll = async () => {
    const b = (await screen.findAllByRole('button')).filter((x) => /^(Send|Send 1|Send all)/.test(x.textContent.trim()) && !x.disabled);
    fireEvent.click(b[b.length - 1]);
  };
  it('someone sent the same one since it was read: not sent, it turns Duplicate with Report', async () => {
    rxSave('rep@x', 'S1', [it1('a')]);
    const api = mk({ rxDups: vi.fn(async ({ sent }) => (sent ? { dup: { how: 'same picture', of: 'RX-9', doctor: 'Dr Made Up', at: '2026-12-15', block: 1 } } : {})) });
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    await sendAll();
    for (let i = 0; i < 3 && !api.rxDups.mock.calls.length; i += 1) await sendAll().catch(() => {});
    await waitFor(() => expect(api.rxDups).toHaveBeenCalledWith({ job: 'J-a', sent: 1, file_url: '/private/files/up.jpg' }));
    await waitFor(() => expect(screen.getAllByText(/Already sent for Dr Made Up/).length).toBeGreaterThan(0));
    expect(api.rxSend).not.toHaveBeenCalled();
  });
  it('Report on a duplicate: the photo goes up with it, beside the one it repeats, and it waits for Survey Center', async () => {
    const x = it1('a');
    x.read = { ...x.read, dup: { how: 'same picture', of: 'RX-9', doctor: 'Dr Made Up', at: '2026-12-14', block: 1 } };
    rxSave('rep@x', 'S1', [x]);
    const api = mk({ ticketDo: vi.fn(async () => ({ name: 'TKT-1', messages: [] })), ticketFile: vi.fn(async () => null), ticketPhotos: vi.fn(async () => ({ items: [], flagged: 0 })), ticketGet: vi.fn(async () => ({ name: 'TKT-1', messages: [] })) });
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    const find = async (re) => (await screen.findAllByRole('button')).filter((b) => re.test(`${b.getAttribute('aria-label') || ''} ${b.textContent}`) && !b.disabled);
    if (!(await find(/Report$/)).length) fireEvent.click((await find(/Open it|Open$/))[0]);
    fireEvent.click((await find(/Report$/))[0]);
    expect(await screen.findByText('Ask Survey Center to check')).toBeTruthy();
    expect(screen.getByText('Sent before')).toBeTruthy();
    const send = (await find(/Ask Survey Center|Send/)).pop();
    fireEvent.click(send);
    await waitFor(() => expect(api.ticketDo).toHaveBeenCalledTimes(1));
    const claim = JSON.parse(api.ticketDo.mock.calls[0][0].claim);
    expect(claim).toMatchObject({ type: 'duplicate', photos: [{ job: 'J-a', url: '/private/files/up.jpg' }, { record: 'RX-9' }] });
    expect(api.rxSend).not.toHaveBeenCalled();
  });
  it('nothing new: sent, and the fingerprints are asked for', async () => {
    rxSave('rep@x', 'S1', [it1('a')]);
    const api = mk();
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    await sendAll();
    for (let i = 0; i < 3 && !api.rxDups.mock.calls.length; i += 1) await sendAll().catch(() => {});
    await waitFor(() => expect(api.rxSend).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.rxPrints).toHaveBeenCalledWith('S1'));
  });

  /* 16 Dec 2026 (user: "the not sent one, fix it") */
  it('a photo the rep removes is told to the ERP; one sent is not', async () => {
    const x = it1('a');
    x.read = { ...x.read, dup: { how: 'same picture', of: 'RX-9', doctor: 'Dr Made Up', at: '2026-12-14', block: 1 } };
    rxSave('rep@x', 'S1', [x]);
    const api = mk({ rxGone: vi.fn(async (jobs) => ({ removed: jobs, later: [] })) });
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    const find = async (re) => (await screen.findAllByRole('button')).filter((b) => re.test(`${b.getAttribute('aria-label') || ''} ${b.textContent}`) && !b.disabled);
    expect(api.rxGone).not.toHaveBeenCalled();
    fireEvent.click((await find(/Remove/))[0]);
    for (let i = 0; i < 2 && !api.rxGone.mock.calls.length; i += 1) fireEvent.click((await find(/emove/))[0]);
    await waitFor(() => expect(api.rxGone).toHaveBeenCalledWith(['J-a']));
    await waitFor(() => expect(rxGoneList('rep@x', 'S1')).toEqual([]));
  });
  it('sending does not count as removing', async () => {
    rxSave('rep@x', 'S1', [it1('a')]);
    const api = mk({ rxGone: vi.fn(async () => ({ removed: [], later: [] })) });
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    await sendAll();
    for (let i = 0; i < 3 && !api.rxSend.mock.calls.length; i += 1) await sendAll().catch(() => {});
    await waitFor(() => expect(api.rxSend).toHaveBeenCalledTimes(1));
    expect(api.rxGone).not.toHaveBeenCalled();
  });
  it('no signal, or still being read: asked again when the survey is opened', async () => {
    rxGoneSave('rep@x', 'S1', ['J-1', 'J-2']);
    const off = mk({ rxGone: vi.fn(async () => { throw new Error('offline'); }) });
    const a = render(<RxScreen survey={survey} api={off} today="2026-12-15" user="rep@x" />);
    await waitFor(() => expect(off.rxGone).toHaveBeenCalled());
    expect(rxGoneList('rep@x', 'S1')).toEqual(['J-1', 'J-2']);
    a.unmount();
    const on = mk({ rxGone: vi.fn(async () => ({ removed: ['J-1'], later: ['J-2'] })) });
    render(<RxScreen survey={survey} api={on} today="2026-12-15" user="rep@x" />);
    await waitFor(() => expect(rxGoneList('rep@x', 'S1')).toEqual(['J-2']));
  });

  /* 16 Dec 2026 (user: "I need it for the other surveys also") */
  it('sent in another survey: it says which, and Report (the medicine is on it too) goes with that one', async () => {
    const x = it1('a');
    x.read = { ...x.read, dup: { how: 'same picture', of: 'RX-9', doctor: 'Dr Made Up', at: '2026-12-14', block: 1, survey: 'CAL', survey_title: 'OPD - CALBRIT 60K' } };
    rxSave('rep@x', 'S1', [x]);
    const api = mk({ ticketDo: vi.fn(async () => ({ name: 'TKT-1', messages: [] })), ticketFile: vi.fn(async () => null), ticketPhotos: vi.fn(async () => ({ items: [], flagged: 0 })), ticketGet: vi.fn(async () => ({ name: 'TKT-1', messages: [] })) });
    const nexton = { ...survey, title: 'NEXTON XT', rx: { product: 'NEXTON XT', label: 'NEXTON XT', min: 10 } };
    render(<RxScreen survey={nexton} api={api} today="2026-12-15" user="rep@x" />);
    const find = async (re) => (await screen.findAllByRole('button')).filter((b) => re.test(`${b.getAttribute('aria-label') || ''} ${b.textContent}`) && !b.disabled);
    if (!screen.queryByText('NEXTON XT is on it too?')) fireEvent.click((await find(/Open it|Open$/))[0]);
    expect((await screen.findAllByText('Already sent in OPD - CALBRIT 60K · Dr Made Up · 14 Dec')).length).toBeGreaterThan(0);
    expect(screen.getByText('NEXTON XT is on it too?')).toBeTruthy();
    fireEvent.click((await find(/Report$/))[0]);
    expect(await screen.findByText('Sent in OPD - CALBRIT 60K')).toBeTruthy();
    fireEvent.click((await find(/Ask Survey Center|Send/)).pop());
    await waitFor(() => expect(api.ticketDo).toHaveBeenCalledTimes(1));
    const sentTo = api.ticketDo.mock.calls[0][0];
    expect(sentTo.text).toBe('NEXTON XT is on it too');
    expect(JSON.parse(sentTo.claim).photos).toMatchObject([{ job: 'J-a', url: '/private/files/up.jpg' }, { record: 'RX-9' }]);
  });
});
