import { describe, expect, it } from 'vitest';
import { normalizeItem, dayLabel } from '../shape';
import { approveItem, chainOf, countsOf, groupItems, matchesFilter, rejectItem, statusOf, subOptions } from '../selectors';
import { MOCK_LEVELS, buildMockItems } from '../mockData';

const items = buildMockItems().map(normalizeItem);
const byId = (id) => items.find((it) => it.id === id);

describe('who sees what', () => {
  it('is "need" at the viewer\'s level, "chain" below, "above" past it', () => {
    const at2 = byId(4); // waiting at ZM (2)
    expect(statusOf(at2, 2)).toBe('need');
    expect(statusOf(at2, 3)).toBe('chain');
    expect(statusOf(at2, 1)).toBe('above');
    expect(statusOf(byId(8), 0)).toBe('done');
    expect(statusOf(byId(12), 3)).toBe('bad');
  });

  it('counts for the CEO: 7 need, 4 below, 4 approved, 1 rejected, 3 flagged', () => {
    const c = countsOf(items, 3);
    expect(c).toMatchObject({ all: 16, need: 7, chain: 4, done: 4, bad: 1, flag: 3 });
  });

  it('flagged means flagged AND waiting on you', () => {
    expect(matchesFilter(byId(1), 'flag', 3)).toBe(true);
    expect(matchesFilter(byId(10), 'flag', 3)).toBe(false); // flagged, but still with TM
    expect(matchesFilter(byId(10), 'flag', 0)).toBe(true);
    expect(matchesFilter(byId(5), 'all', 3)).toBe(true);
  });
});

describe('grouping', () => {
  it('puts the groups that need you most first', () => {
    const g = groupItems(items, 'team', 3);
    expect(g.map((x) => x.name)).toEqual(['Coimbatore', 'Chennai HQ', 'Madurai']);
    expect(g[0].counts.need).toBe(3);
  });

  it('lists days newest first, named as a calendar date', () => {
    const g = groupItems(items, 'day', 3);
    expect(g[0].id).toBe('2026-10-30');
    expect(g[0].name).toBe(dayLabel('2026-10-30'));
    expect(dayLabel('2026-10-30')).toBe('Fri 30 Oct');
  });

  it('never splits a card by what the circles group by', () => {
    expect(subOptions('team')).toEqual(['type', 'person', 'day']);
    expect(subOptions('person', ['type', 'team', 'person'])).toEqual(['type', 'team']);
  });
});

describe('deciding', () => {
  it('Approve moves an item up a level, and is final on the last one', () => {
    const up = approveItem(byId(4), MOCK_LEVELS);
    expect(up).toMatchObject({ level: 3, state: 'pending' });
    expect(approveItem(up, MOCK_LEVELS).state).toBe('approved');
  });

  it('is final where finalLevel says, below the top of the chain', () => {
    const it2 = { ...byId(7), finalLevel: 1 };
    expect(approveItem(it2, MOCK_LEVELS).state).toBe('approved');
  });

  it('Reject keeps the reason and is final', () => {
    const r = rejectItem(byId(5), 'Duplicate');
    expect(r).toMatchObject({ state: 'rejected', reason: 'Duplicate' });
    expect(approveItem(r, MOCK_LEVELS)).toBe(r);
  });

  it('draws the chain: done below, now at the level, and stops at the final one', () => {
    const steps = chainOf(byId(7), MOCK_LEVELS, 1);
    expect(steps.map((s) => s.state)).toEqual(['done', 'now', 'wait', 'wait']);
    expect(steps[1].you).toBe(true);
    expect(chainOf({ ...byId(7), finalLevel: 2 }, MOCK_LEVELS, 1)).toHaveLength(3);
    expect(chainOf(byId(12), MOCK_LEVELS, 3).map((s) => s.state)).toEqual(['done', 'done', 'done', 'bad']);
  });
});
