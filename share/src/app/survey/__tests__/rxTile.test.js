import { describe, expect, it } from 'vitest';
import { surveyTiles } from '../data/tiles';

/* 14 Dec 2026 (user) · a prescriptions survey with a target: one prescription sent of 10 is 1 green and 9 red — the
   circle said "Sent" with a tick */
const row = (n, photos) => ({
  campaign: 'RX1',
  title: 'OPD - CALBRIT 60K',
  due_date: '2026-12-19',
  response: `R${n}`,
  state: 'done',
  submitted_on: '2026-12-14 13:55:00',
  rx: { product: 'CALBRIT 60K', label: 'CALBRIT 60K', min: 10 },
  answers: { rx_photo: Array.from({ length: photos }, (_, i) => ({ url: `/f/${n}-${i}.jpg`, name: `${n}-${i}.jpg` })) },
});

describe('the prescriptions circle', () => {
  it('counts the prescriptions sent against the target', () => {
    const [t] = surveyTiles({ surveys: [row(1, 1)] }, '2026-12-14');
    expect(t.caption).not.toBe('Sent');
    expect(t.count).toBe(9);
    expect(t.segments.map((s) => [s.key, s.value])).toEqual([
      ['sent', 1],
      ['left', 9],
    ]);
    expect(t.ariaLabel).toContain('1 of 10 prescriptions sent');
  });
  it('is "Sent" once the target is reached', () => {
    const [t] = surveyTiles({ surveys: [row(1, 6), row(2, 4)] }, '2026-12-14');
    expect(t.caption).toBe('Sent');
    expect(t.statusIcon).toBe('check-square');
  });
  it('nothing sent yet: the whole target to go', () => {
    const [t] = surveyTiles({ selftag: [{ campaign: 'RX1', title: 'OPD - CALBRIT 60K', due_date: '2026-12-19', rx: { product: 'CALBRIT 60K', min: 10 } }] }, '2026-12-14');
    expect(t.count).toBe(10);
  });
  it('no target: as before, one sent answer is sent', () => {
    const r = row(1, 1);
    const [t] = surveyTiles({ surveys: [{ ...r, rx: { product: 'CALBRIT 60K' } }] }, '2026-12-14');
    expect(t.caption).toBe('Sent');
  });
});
