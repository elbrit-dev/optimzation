import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { RxScreen } from '../components/RxScreen';
import { rxDrops, rxDropsSave } from '../data/rx';

/* 15 Dec 2026 · a photo the rep removed on this phone leaves the survey's "not sent" too; kept until the ERP has it */
const survey = { campaign: 'S1', title: 'OPD', rows: [], rx: { product: 'P', label: 'P', min: 10 } };
const mk = (answer) => ({ rxRemove: vi.fn(answer), aiJobStatus: async () => null, rxMatch: async () => null });

describe('photos removed on the phone', () => {
  beforeEach(() => {
    const kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('are told to the ERP when the survey is opened; one still being read waits', async () => {
    rxDropsSave('rep@x', 'S1', ['J1', 'J2', 'J1']);
    const api = mk(async () => ({ removed: ['J1'], restored: [], sent: [], later: ['J2'] }));
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    await waitFor(() => expect(rxDrops('rep@x', 'S1')).toEqual(['J2']));
    expect(api.rxRemove).toHaveBeenCalledWith(['J1', 'J2']);
  });
  it('no signal: kept for the next time', async () => {
    rxDropsSave('rep@x', 'S1', ['J1']);
    const api = mk(async () => { throw new Error('offline'); });
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    await waitFor(() => expect(api.rxRemove).toHaveBeenCalled());
    expect(rxDrops('rep@x', 'S1')).toEqual(['J1']);
  });
  it('nothing removed: nothing asked', async () => {
    const api = mk(async () => ({}));
    render(<RxScreen survey={survey} api={api} today="2026-12-15" user="rep@x" />);
    expect(api.rxRemove).not.toHaveBeenCalled();
  });
});
