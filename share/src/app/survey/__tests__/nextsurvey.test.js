import { describe, expect, it } from 'vitest';
import { nextSurveyToDo } from '../components/RecordTabs';

/* 1 Dec 2026 · Save for later with nothing left in this survey: the next survey that still has something to do */
describe('The next survey to do', () => {
  const s = (campaign, states, kind = 'survey') => ({ campaign, title: campaign, kind, rows: states.map((st, i) => ({ response: `${campaign}-${i}`, st })) });
  const viewOf = (r) => r.st;
  it('takes the next survey in the list with something to do, skipping done ones and announcements', () => {
    const list = [s('A', ['done']), s('B', ['new']), s('C', ['done']), s('N', ['new'], 'announcement'), s('D', ['done', 'draft'])];
    expect(nextSurveyToDo(list, 'B', viewOf).row.response).toBe('D-1');
    expect(nextSurveyToDo(list, 'D', viewOf).survey.campaign).toBe('B');
  });
  it('nothing else to do: none', () => {
    expect(nextSurveyToDo([s('A', ['new']), s('B', ['done'])], 'A', viewOf)).toBeNull();
  });
});
