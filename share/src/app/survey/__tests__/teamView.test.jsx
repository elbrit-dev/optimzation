import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TeamView } from '../components/TeamView';
import { HelpSheet } from '../components/Tickets';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/router', () => ({ default: { push, replace: vi.fn() } }));
if (!globalThis.CSS?.escape) globalThis.CSS = { ...globalThis.CSS, escape: (v) => String(v).replace(/[^\w-]/g, (c) => `\\${c}`) };

/* 15 Dec 2026 · the tree is the people each survey was sent to (one tree per survey), and the numbers are against the
   target: 7 reps x 10 = 70 (made-up people) */
const P = (id, name, up, rep) => ({ id, name, designation: '', tier: rep ? 'BE' : id === 'RBM' ? 'RBM' : 'ABM', hq: rep ? (/^B[1-3]$/.test(id) ? 'HQ-Erode' : 'HQ-Salem') : 'HQ-Town', reports_to: up, rep: rep ? 1 : 0 });
const row = (n, dr) => [`D${dr}`, `Dr ${dr}`, '', `R${dr}`, '2026-12-14 10:00:00', Array.from({ length: n }, (_, i) => [1, 2, '', `/private/files/${dr}${i}.jpg`, '', ''])];
const rx = { product: 'P 60K', label: 'P 60K', min: 10 };
const opd = {
  me: { id: 'CTO', name: 'Farid', team: 2 },
  survey: { campaign: 'S1', title: 'OPD', status: 'Active', due_date: '2099-12-19', rx },
  people: [P('CTO', 'Farid', null), P('RBM', 'Chitra', 'CTO'), P('AB1', 'Divya', 'RBM'), P('AB2', 'Esha', 'RBM'), ...[1, 2, 3, 4, 5, 6, 7].map((i) => P(`B${i}`, `Rep ${i}`, i <= 3 ? 'AB1' : 'AB2', true))],
  rows: { B1: [row(1, 'A')], B4: [row(1, 'B')], B5: [row(4, 'C')], B2: [], B3: [], B6: [], B7: [] },
  waiting: {},
};
const other = {
  me: opd.me,
  survey: { campaign: 'S2', title: 'Feedback', status: 'Closed', due_date: '2026-12-01', rx: null },
  people: [P('CTO', 'Farid', null), P('LEAD', 'Gita', 'CTO', true)],
  rows: { LEAD: [['R9', 'Gita', '', 'Submitted', '2026-11-30 10:00:00', 3, 0, '']] },
};
const api = {
  team: vi.fn(async ({ action, campaign }) =>
    action === 'surveys'
      ? { me: opd.me, surveys: [{ campaign: 'S2', title: 'Feedback', status: 'Closed', due_date: '2026-12-01', rx: null, reps: 1, mine: 0 }, { campaign: 'S1', title: 'OPD', status: 'Active', due_date: '2099-12-19', rx, reps: 7, mine: 0 }] }
      : campaign === 'S1'
        ? opd
        : other,
  ),
  tickets: vi.fn(async () => ({ items: [], counts: {} })),
};

/* the side list with names, the KPIs, and under them what there is at that depth */
const wide = (w) => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => w });
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
};
const all = (attr, root = document) => [...root.querySelectorAll(`[${attr}]`)].map((n) => n.getAttribute(attr));
const side = () => screen.getByRole('navigation', { name: 'Who the survey was sent to' });
const circles = () => all('data-circle', side());
const people = () => all('data-person');
const uploads = () => all('data-peek');
const tap = (id) => fireEvent.click(side().querySelector(`[data-circle="${id}"]`));
const open = (attr, id) => fireEvent.click(document.querySelector(`[${attr}="${id}"]`));
const stat = () => screen.getByRole('region', { name: 'KPIs' });
const path = () => [...screen.getByRole('navigation', { name: 'Path' }).querySelectorAll('li')].map((n) => n.textContent.replace(/^All(?=All )/, ''));
const tabs = () => within(screen.getByRole('tablist', { name: 'Surveys' }));
const group = async (name) => {
  fireEvent.click(screen.getByRole('button', { name: /Change the grouping/ }));
  fireEvent.click(await screen.findByRole('menuitemradio', { name }));
};
/* what the card says: one sentence, then the figures of the tablet, each with its word */
const says = () => stat().querySelector('p').textContent;
const figures = () => [...stat().querySelectorAll('dl > div')].map((n) => `${n.querySelector('dd').textContent} ${n.querySelector('dt').textContent}`);
const ready = () => screen.findByRole('region', { name: 'KPIs' });
const named = { ...api, teamDepartments: vi.fn(async (ids) => Object.fromEntries(ids.map((id) => [id, 'Elbrit Coimbatore - ELPL']))) };

describe('the team view', () => {
  /* THE RULES (user, 15 Dec 2026): the side list as Primary's: "All" of where you are, then only what is inside it, never the
     other ABMs; the one tapped goes away. The page: the KPIs, then (to read, nothing to tap) and each HQ; Completed / In progress / Not submitted stand at the
     foot of the side list and say whose names the page shows; the names are to read: the side list and the path are the only way through. A BE: what
     they sent, a tap opens the Blinkit card */
  const two = { ...api, teamDepartments: async (ids) => Object.fromEntries(ids.map((id) => [id, ['B4', 'B5', 'B6', 'B7'].includes(id) ? 'Elbrit Coimbatore - ELPL' : 'CND Chennai - ELPL'])) };
  const allTile = () => side().querySelector('[data-all]');
  const picked = () => [...side().querySelectorAll('[data-circle][aria-pressed="true"]')].map((n) => n.dataset.circle);
  const foot = () => [...side().querySelectorAll('[data-status]')].map((n) => `${n.dataset.status} ${n.querySelector('b').textContent}`);
  const titles = () => [...side().querySelectorAll('section p')].map((n) => n.textContent);
  const page = () => document.querySelector('[data-page]');
  const list = (name) => {
    const n = within(page()).queryByRole('region', { name });
    return n ? all('data-person', n) : null;
  };
  it('By team: "All" and what is inside it; the one tapped goes away and nothing from beside is shown', async () => {
    wide(900);
    render(<TeamView api={two} />);
    await ready();
    expect(path()).toEqual(['All teams']);
    expect(circles()).toEqual(['Elbrit Coimbatore', 'CND Chennai']);
    expect(allTile().textContent).toBe('All2teams');
    expect(side().textContent).not.toMatch(/\d+\/\d+/); /* names only: no 37/40 */
    expect(stat().textContent).toContain('6of 70Prescriptions sent');
    tap('Elbrit Coimbatore');
    expect(circles()).toEqual(['AB2']);
    expect(allTile().textContent).toBe('All1Elbrit Coimbatore');
    expect(stat().textContent).toContain('5of 40Prescriptions sent');
    expect(stat().textContent).toContain('Target: 4 reps, 10 each'); /* where the number comes from */
    tap('AB2');
    expect(circles()).toEqual(['B6', 'B7', 'B5', 'B4']); /* no other ABM, no other team */
    expect(titles()).toEqual([]); /* who has not submitted stands first; the words are at the foot */
    expect(path()).toEqual(['All teams', 'Elbrit Coimbatore', 'Esha']);
    tap('B5');
    expect(circles()).toEqual(['B6', 'B7', 'B5', 'B4']);
    expect(picked()).toEqual(['B5']);
    expect(allTile().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(allTile()); /* back to the place */
    expect(path()).toEqual(['All teams', 'Elbrit Coimbatore', 'Esha']);
    fireEvent.click(screen.getByRole('button', { name: 'All teams' }));
    expect(path()).toEqual(['All teams']);
  });
  it('the KPIs, and who has not submitted and who is in progress by name; under an ABM the side list is those people', async () => {
    wide(900);
    named.teamDepartments.mockClear();
    render(<TeamView api={named} />);
    await ready();
    expect(named.teamDepartments).toHaveBeenCalledTimes(1);
    expect(path()).toEqual(['Elbrit Coimbatore']); /* one team starts inside it */
    expect(circles()).toEqual(['RBM', 'AB2', 'AB1']);
    expect(side().querySelector('[data-circle="AB2"]').textContent).toContain('ABM'); /* the post under the name */
    expect(foot()).toEqual(['done 0', 'progress 3', 'todo 4']);
    expect(list('Not submitted')).toEqual(['B2', 'B3', 'B6', 'B7']); /* who has not sent, at once */
    expect(list('In progress')).toEqual(['B5', 'B1', 'B4']);
    expect(list('Completed')).toBeNull();
    expect(page().querySelector('section[aria-label="Not submitted"] header').textContent).toBe('Not submitted4');
    expect(uploads()).toEqual([]); /* prescriptions only on the person's own page */
    expect(stat().textContent).toContain('6of 70Prescriptions sent');
    expect(says()).toMatch(/^64 more needed in [\d,]+ days$/);
    expect(figures()).toEqual(['6 Have it', "0 Don't have it", '12 Quantity']);
    expect(within(stat()).getAllByRole('heading').map((n) => n.textContent)).toEqual(['Prescriptions sent', 'P 60K in these 6 prescriptions']); /* the survey's own tablet, and where the number comes from */
    expect(stat().textContent).toContain('Target: 7 reps, 10 each');
    expect(stat().textContent).not.toMatch(/elbrit/i);
    expect(stat().querySelector('button, a, [tabindex]')).toBeNull(); /* to read, not to tap */
    expect(page().querySelector('[data-person="B5"]').textContent).toBe('R5Rep 5Salem4 of 10'); /* one line a person */
    expect(document.body.textContent).not.toMatch(/\d%/);
    /* view only */
    expect(screen.queryByRole('button', { name: /approve|reject|send back/i })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    /* to read (user: "clicking on them shouldn't take me there, I need no actions there"): nothing to tap, and a tap does nothing */
    expect(page().querySelectorAll('a, [tabindex], button:not([role=tab])').length).toBe(0);
    open('data-person', 'B5');
    expect(path()).toEqual(['Elbrit Coimbatore']);
    expect(list('In progress')).toEqual(['B5', 'B1', 'B4']);
    tap('AB2'); /* the side list is the way in */
    expect(circles()).toEqual(['B6', 'B7', 'B5', 'B4']);
    expect(list('Not submitted')).toEqual(['B6', 'B7']);
    expect(list('In progress')).toEqual(['B5', 'B4']);
  });
  /* user, 16 Dec 2026: "why is this part not working", then "I don't need the stats to change": the three at the foot say whose
     names the page shows; the card on top is always everyone in the place */
  const status = (id) => fireEvent.click(side().querySelector(`[data-status="${id}"]`));
  const statusOn = () => [...side().querySelectorAll('[data-status][aria-pressed="true"]')].map((n) => n.dataset.status);
  const lists = () => ['Not submitted', 'In progress', 'Completed'].filter((n) => list(n));
  const someDone = { ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows: { ...opd.rows, B1: [row(10, 'A')], B4: [row(12, 'B')] } }), tickets: api.tickets };
  const sums = () => [...page().querySelectorAll('[data-sum]')].map((n) => n.textContent);
  const switchOf = () => page().querySelector('[role=tablist][aria-label="Reps"]');
  it('on a phone: the foot and the switch open the same list; every figure in the card on top stays', async () => {
    wide(400);
    render(<TeamView api={someDone} />);
    await ready();
    const reps = () => within(switchOf()).getAllByRole('tab');
    const [top, where] = [stat().textContent, path()];
    const same = () => expect([stat().textContent, path()]).toEqual([top, where]);
    expect(top).toContain('24of 70'); /* 10 + 10 + 4 */
    expect(foot()).toEqual(['done 2', 'progress 1', 'todo 4']);
    expect([lists(), statusOn(), sums()]).toEqual([['Not submitted'], ['todo'], ['0 of 40 sent40 more needed']]);
    expect(reps().map((n) => n.textContent)).toEqual(['Not submitted4', 'In progress1']);
    fireEvent.click(reps()[1]);
    expect([lists(), statusOn(), sums()]).toEqual([['In progress'], ['progress'], ['4 of 10 sent6 more needed']]);
    same();
    status('done');
    expect([lists(), statusOn(), sums(), switchOf()]).toEqual([['Completed'], ['done'], ['20 of 20 sentTarget reached'], null]); /* only them */
    expect(list('Completed')).toEqual(['B4', 'B1']);
    expect(page().querySelector('[data-person="B4"]').textContent).toBe('R4Rep 4Salem10 of 10, 2 extra'); /* how far, for them too */
    expect(page().querySelector('[data-person="B1"]').textContent).toBe('R1Rep 1Erode10 of 10');
    same();
    status('progress');
    expect([lists(), statusOn(), reps().map((n) => n.getAttribute('aria-selected'))]).toEqual([['In progress'], ['progress'], ['false', 'true']]);
    same();
    status('done');
    status('done'); /* again: as it starts */
    expect([lists(), statusOn()]).toEqual([['Not submitted'], ['todo']]);
    status('done');
    fireEvent.click(screen.getByRole('button', { name: 'Hide the side list' })); /* the way on from Completed goes: as it starts */
    expect(lists()).toEqual(['Not submitted']);
    same();
  });
  it('on a computer: both lists, each with how far it is; one asked for at the foot alone, and back; the card on top stays', async () => {
    wide(900);
    render(<TeamView api={someDone} />);
    await ready();
    const top = stat().textContent;
    const start = [['Not submitted', 'In progress'], []];
    expect([lists(), statusOn()]).toEqual(start);
    expect(sums()).toEqual(['0 of 40 sent40 more needed', '4 of 10 sent6 more needed']);
    status('done');
    expect([lists(), statusOn(), sums(), stat().textContent]).toEqual([['Completed'], ['done'], ['20 of 20 sentTarget reached'], top]);
    fireEvent.click(within(page()).getByRole('button', { name: 'Back' }));
    expect([lists(), statusOn()]).toEqual(start);
    status('todo');
    expect([lists(), statusOn(), stat().textContent]).toEqual([['Not submitted'], ['todo'], top]);
    status('todo');
    expect([lists(), statusOn()]).toEqual(start);
  });
  it('the foot: kept from place to place; from a person back at the people it counts; nobody like that: as it starts', async () => {
    wide(900);
    render(<TeamView api={someDone} />);
    await ready();
    status('done');
    tap('AB2');
    expect([path().at(-1), lists(), list('Completed')]).toEqual(['Esha', ['Completed'], ['B4']]);
    expect(stat().textContent).toContain('14of 40Prescriptions sent'); /* everyone under them */
    tap('B5');
    expect([path().at(-1), statusOn()]).toEqual(['Rep 5', []]);
    status('progress');
    expect([path().at(-1), lists(), list('In progress')]).toEqual(['Esha', ['In progress'], ['B5']]);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Path' })).getByRole('button', { name: 'Elbrit Coimbatore' }));
    tap('AB1'); /* nobody in progress under them */
    expect([lists(), side().querySelector('[data-status="progress"]').getAttribute('aria-disabled')]).toEqual([['Not submitted'], 'true']);
    status('progress');
    expect(lists()).toEqual(['Not submitted']);
  });
  it('the screen stands still: the page under it cannot be dragged while it is open, and can again after', async () => {
    wide(400);
    const { unmount } = render(<TeamView api={named} />);
    await ready();
    expect(document.documentElement.style.overflow).toBe('hidden');
    unmount();
    expect(document.documentElement.style.overflow).toBe('');
  });
  it('the date on a prescription, as the ERP has it (day first): only another day than it was sent is said, another year with it', async () => {
    wide(900);
    const dated = row(6, 'C'); /* sent 14 Dec 2026 */
    ['14/12/2026', '10/12/2026', '19/12/2025', '', '14-Dec-26', '12/12'].forEach((date, i) => {
      dated[5][i] = [1, 2, date, `/private/files/C${i}.jpg`, `line ${i}`, ''];
    });
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows: { ...opd.rows, B5: [dated] } }), tickets: api.tickets }} />);
    await ready();
    tap('AB2');
    tap('B5');
    expect([...document.querySelectorAll('[data-peek]')].map((n) => n.textContent)).toEqual(['Prescription 1Dated 14 Dec2Quantity', 'Prescription 2Dated 10 Dec2Quantity', 'Prescription 3Dated 19 Dec 20252Quantity', 'Prescription 4No date on it2Quantity', 'Prescription 5Dated 14 Dec2Quantity', 'Prescription 6Dated 12/122Quantity']);
    open('data-peek', 'rx:RC:0');
    const card = await screen.findByRole('dialog', { name: 'Dr C' });
    expect(card.querySelector('section[aria-hidden="false"] dl').textContent).toContain('Date on it14 Dec 2026');
  });
  it('a BE: the list of what they sent, the doctor once, a row for each prescription; a tap opens the swipe card', async () => {
    wide(900);
    render(<TeamView api={named} />);
    await ready();
    tap('AB2');
    tap('B5');
    expect(picked()).toEqual(['B5']);
    expect(stat().textContent).toContain('4of 10Prescriptions sent');
    const doctor = screen.getByRole('region', { name: 'Dr C' });
    expect(within(doctor).getAllByText('Dr C').length).toBe(1);
    expect(all('data-peek', doctor)).toEqual(['rx:RC:0', 'rx:RC:1', 'rx:RC:2', 'rx:RC:3']);
    expect(doctor.querySelectorAll('h4').length).toBe(1);
    expect(screen.queryByRole('dialog')).toBeNull(); /* nothing opens by itself */
    open('data-peek', 'rx:RC:0');
    const card = await screen.findByRole('dialog', { name: 'Dr C' });
    const front = () => card.querySelector('section[aria-hidden="false"]');
    expect(front().textContent).toContain('1/4');
    expect(front().textContent).toContain('Rep 5');
    expect(front().querySelectorAll('[data-peek-strip] > *').length).toBe(1);
    expect([...front().querySelectorAll('dt')].map((n) => n.textContent).slice(0, 2)).toEqual(['Written on it', 'Date on it']);
    expect(front().querySelector('dl').textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/); /* a date as people write it */
    expect(front().querySelector('.pi-check, .pi-times')).toBeNull(); /* no ticks */
    fireEvent.click(within(front()).getByRole('button', { name: 'The next one' }));
    expect(front().textContent).toContain('2/4');
  });
  it('the tablet: how many have it and how many do not, which make up what was sent', async () => {
    wide(900);
    const some = row(10, 'Q');
    some[5] = some[5].map((ph, i) => (i < 3 ? [0, null, '', ph[3], '', ''] : ph));
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows: { ...opd.rows, B5: [some] } }), tickets: api.tickets }} />);
    await ready();
    expect(within(stat()).getAllByRole('heading')[1].textContent).toBe('P 60K in these 12 prescriptions');
    expect(figures()).toEqual(['9 Have it', "3 Don't have it", '18 Quantity']);
    expect(stat().querySelector('.ds-icon')).toBeNull(); /* no tick, no cross */
    expect(stat().textContent).not.toMatch(/\d\/\d/); /* no fractions to work out */
  });
  it('prescriptions are only on the page of the person who sent them', async () => {
    wide(900);
    render(<TeamView api={named} />);
    await ready();
    expect(uploads()).toEqual([]);
    tap('AB2');
    expect(uploads()).toEqual([]);
    expect(list('Not submitted')).toEqual(['B6', 'B7']);
    expect(list('In progress')).toEqual(['B5', 'B4']);
    await group('By person'); /* also where the people stand in the side list */
    expect(uploads()).toEqual([]);
    tap('B5');
    expect(uploads().length).toBe(4);
    expect(people()).toEqual([]);
  });
  it('when it closes, in plain words; a closed one says when', async () => {
    wide(900);
    const mk = (due, rows = opd.rows) => {
      const data = { ...opd, survey: { ...opd.survey, due_date: due }, rows };
      return { ...named, team: async ({ action }) => (action === 'surveys' ? { me: data.me, surveys: [{ ...data.survey, reps: 7, mine: 0 }] } : data), tickets: api.tickets };
    };
    const iso = (by) => new Date(Date.now() + by * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const a = render(<TeamView api={mk(iso(4))} />);
    await ready();
    expect(says()).toBe('64 more needed in 4 days');
    expect(stat().textContent).not.toMatch(/behind|on pace|a day/i); /* plain words only */
    a.unmount();
    const b = render(<TeamView api={mk(iso(-3))} />);
    await ready();
    expect(says()).toMatch(/^64 not sent, closed \d+ \w+$/);
    b.unmount();
    render(<TeamView api={mk(iso(4), { ...opd.rows, B5: [row(10, 'C')] })} />);
    await ready();
    tap('AB2');
    tap('B5');
    expect(stat().textContent).toContain('10of 10Prescriptions sent');
    expect(says()).toBe('Target reached, 4 days left');
    expect(figures()).toContain('20 Quantity');
  });
  it('a BE who sent nothing says so', async () => {
    wide(900);
    render(<TeamView api={named} />);
    await ready();
    tap('AB2');
    tap('B6');
    expect(screen.getByText('Rep 6 has sent nothing yet')).toBeTruthy();
    expect(says()).toMatch(/^10 more needed in /);
    expect(figures()).toEqual([]); /* nothing in: nothing to say of the tablet */
    tap('B6'); /* again: let go */
    expect(path()).toEqual(['Elbrit Coimbatore', 'Esha']);
  });
  it('on a computer the one picked stays open beside the list', async () => {
    wide(1300);
    render(<TeamView api={named} />);
    await ready();
    tap('AB2');
    tap('B5');
    const pane = () => screen.getByRole('complementary', { name: 'Prescription' });
    expect(pane().textContent).toContain('1/4');
    open('data-peek', 'rx:RC:2');
    expect(pane().textContent).toContain('3/4');
    expect(document.querySelector('[data-peek="rx:RC:2"]').getAttribute('aria-current')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('two groupings in one button: By team and By person; the place is kept', async () => {
    wide(900);
    render(<TeamView api={named} />);
    await ready();
    const button = screen.getByRole('button', { name: /Change the grouping/ });
    expect(button.textContent.trim()).toBe('By team');
    fireEvent.click(button);
    expect((await screen.findAllByRole('menuitemradio')).map((n) => n.textContent.trim())).toEqual(['By team', 'By person']);
    fireEvent.click(button);
    await group('By person');
    expect(titles()).toEqual(['RBM', 'ABMs', 'Reps']);
    tap('AB2');
    expect(circles()).toEqual(['B6', 'B7', 'B5', 'B4']);
    expect(path()).toEqual(['All people', 'Esha']);
    await group('By team');
    expect(path()).toEqual(['Elbrit Coimbatore', 'Esha']);
  });
  it('everyone is done: the ring is full and the other two are quiet', async () => {
    wide(900);
    const rows = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [`B${i}`, [row(10, `Z${i}`)]]));
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows }), tickets: api.tickets }} />);
    await ready();
    expect(stat().textContent).toContain('70of 70Prescriptions sent');
    expect(foot()).toEqual(['done 7', 'progress 0', 'todo 0']);
    expect(page().querySelector('[role=tablist][aria-label="Reps"]')).toBeNull(); /* one list, no tabs */
    expect(list('Completed').length).toBe(7);
  });
  it('the teams cannot be read: each is named after its top manager, and all else works', async () => {
    wide(900);
    render(<TeamView api={{ ...api, teamDepartments: async () => Promise.reject(new Error('not allowed')) }} />);
    await ready();
    expect(path()).toEqual(["Chitra's team"]);
    expect(circles()).toEqual(['RBM', 'AB2', 'AB1']);
  });
  it('an ABM starts at their people', async () => {
    wide(900);
    const abm = { ...opd, me: { id: 'AB2', name: 'Esha', team: 4 }, people: [P('AB2', 'Esha', null), ...[4, 5, 6, 7].map((i) => P(`B${i}`, `Rep ${i}`, 'AB2', true))], rows: Object.fromEntries(['B4', 'B5', 'B6', 'B7'].map((k) => [k, opd.rows[k]])) };
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: abm.me, surveys: [{ ...abm.survey, reps: 4, mine: 4 }] } : abm), tickets: api.tickets }} />);
    await ready();
    expect(circles()).toEqual(['B6', 'B7', 'B5', 'B4']);
  });
  it('many people, By person: the side list is the managers, and who is done or not is in the page', async () => {
    wide(900);
    const ids = Array.from({ length: 24 }, (_, i) => `B${i + 1}`);
    const big = { ...opd, people: [...opd.people.slice(0, 4), ...ids.map((id, i) => P(id, `Rep ${i + 1}`, i < 12 ? 'AB1' : 'AB2', true))], rows: Object.fromEntries(ids.map((id, i) => [id, i % 2 ? [row(10, id)] : []])) };
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: big.me, surveys: [{ ...big.survey, reps: 24, mine: 0 }] } : big), tickets: api.tickets }} />);
    await ready();
    await group('By person');
    expect(circles()).toEqual(['RBM', 'AB1', 'AB2']); /* as many sent under both: by name */
    expect(allTile().textContent).toBe('All3managers');
    expect(stat().textContent).toContain('120of 240Prescriptions sent');
    expect(foot()).toEqual(['done 12', 'progress 0', 'todo 12']);
    expect(list('Not submitted').length).toBe(8);
    fireEvent.click(screen.getByRole('button', { name: /See all 12/ })); /* the rest, in place, and shut again */
    expect(list('Not submitted').length).toBe(12);
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(list('Not submitted').length).toBe(8);
    expect(path()).toEqual(['All people']);
  });
  it('a BE: their own page at once, no side list and no grouping', async () => {
    wide(900);
    const be = { ...opd, me: { id: 'B5', name: 'Rep 5', team: 1 }, people: [P('B5', 'Rep 5', null, true)], rows: { B5: opd.rows.B5 } };
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: be.me, surveys: [{ ...be.survey, reps: 1, mine: 1 }] } : be), tickets: api.tickets }} />);
    await ready();
    expect(screen.queryByRole('navigation', { name: 'Who the survey was sent to' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Change the grouping/ })).toBeNull();
    expect(stat().textContent).toContain('4of 10Prescriptions sent');
    expect(uploads().length).toBe(4);
  });
  it('the tabs: the name, how many of the target, when it closes; another one shows its own people', async () => {
    wide(1300);
    render(<TeamView api={named} />);
    await ready();
    const on = tabs().getByRole('tab', { selected: true });
    expect(on.textContent).toContain('OPD');
    expect(on.textContent).toBe('OPD6/70 sent'); /* the name, a bar, how many were sent, and nothing else */
    expect(says()).toMatch(/ days$/); /* when it closes: in the KPIs */
    expect(tabs().getByRole('tab', { name: /Feedback/ }).textContent).toBe('Feedback1/1 sent');
    expect(on.querySelector('.ds-ring, .ds-icon')).toBeNull(); /* no ring, no camera */
    fireEvent.click(tabs().getByRole('tab', { name: /Feedback/ }));
    expect(tabs().getByRole('tab', { selected: true }).textContent).toContain('Feedback');
    expect(stat().textContent).toContain('1of 1Check-ins done');
  });
  it('one colour for how far, whatever the number: 6 of 70, all of it, a person', async () => {
    wide(900);
    render(<TeamView api={named} />);
    await ready();
    const green = 'var(--team-progress)'; /* as Primary's bars */
    expect([...document.querySelectorAll('[role="tab"] > span[aria-hidden] > i')].map((n) => n.style.background)).toEqual([green, green]); /* 6/70 and 1/1 */
    const ring = () => stat().querySelector('.ds-ring__arc').style.stroke;
    expect(ring()).toBe(green);
    tap('AB2');
    tap('B5');
    expect(ring()).toBe(green);
  });
  /* 16 Dec 2026 (user: "add a field for the issues inside this page"): how far each one is, of the people in the place */
  /* (a row of the list, as the ERP sends it: `messages` is how many there are, and neither the claim nor the second photo is on it) */
  const issue = (name, over) => ({ name, messages: 3, campaign: 'S1', employee: 'B1', employee_name: 'Rep 1', role: 'center', status: 'Open', created: '2026-12-15 10:00', last_at: `2026-12-15 10:0${name.slice(1)}`, doctor_name: `Dr ${name}`, claim_type: 'duplicate', photo: '/private/files/x.jpg', ...over });
  const said = (no) => ({ status: 'Closed', seen_at: '2026-12-15 10:05', done_at: '2026-12-15 10:09', outcome: no ? { no: 1, label: 'Duplicate' } : { sent: 1, label: 'Not a duplicate' } });
  const mk = (items) => ({ ...named, tickets: async () => ({ me: { employee: 'CTO' }, items, counts: {} }), ticketFile: async () => null });
  /* a button beside the surveys, and the one panel it opens */
  const issues = () => vi.waitFor(() => screen.getByRole('button', { name: /^Issues: / }));
  const none = () => vi.waitFor(() => screen.getByLabelText('No issues'));
  const panel = () => document.querySelector('[role=dialog][aria-label="Issues"]');
  const rows = () => [...(panel()?.querySelectorAll('[data-issue]') || [])].map((n) => n.dataset.issue);
  const iss = (id) => panel().querySelector(`[data-issue="${id}"]`);
  const drop = async () => {
    fireEvent.click(await issues());
    await vi.waitFor(() => expect(panel()).toBeTruthy());
  };
  it('the issues of their reps, for head office too: a button with how many are open; one list, what waits first, what is closed last; another survey’s people are not in it', async () => {
    wide(1300);
    render(<TeamView api={mk([issue('T1', { seen_at: '2026-12-15 10:05', seen_by: 'Sri' }), issue('T2', { employee: 'X9' }), issue('T3', { employee: 'B5', employee_name: 'Rep 5', unread: 2, ...said(true) }), issue('T4', { campaign: 'S2' }), issue('T6', { status: 'Waiting on employee', last_by: 'Sri Devi', last_text: 'Which doctor?' })])} />);
    const button = await issues();
    expect([panel(), button.textContent, button.getAttribute('aria-label')]).toEqual([null, '2Issues', 'Issues: 2 open, 1 closed']);
    expect(within(tabs().getByRole('tab', { name: /OPD/ })).queryByRole('img')).toBeNull(); /* the open survey says it on the button, the others on their tab */
    await drop();
    expect(panel().textContent).toContain('2 open · 1 closed');
    expect(rows()).toEqual(['T6', 'T1', 'T3']); /* one that waits for the rep first */
    expect(rows().map((n) => iss(n).textContent)).toEqual(['Dr T615 DecWaiting for a replyRep 1', 'Dr T115 DecBeing checkedRep 1', 'Dr T315 DecNot uploadedRep 5']);
    expect(iss('T3').getAttribute('aria-label')).not.toMatch(/New/); /* never to a manager */
    fireEvent.click(button);
    await vi.waitFor(() => expect(panel()).toBeNull());
    tap('AB1'); /* the people in the place only */
    expect((await issues()).getAttribute('aria-label')).toBe('Issues: 2 open');
    tap('B2');
    await none();
  });
  it.each([['a phone', 400], ['a computer', 1300]])('an issue opens as a swipe card over the list: the photos, the answer, what happened; the next one, and back to the list (%s)', async (where, px) => {
    const was = window.matchMedia;
    window.matchMedia = (q) => ({ matches: /min-width: 768px/.test(q) && px >= 768, media: q, addEventListener() {}, removeEventListener() {} });
    try {
      wide(px);
      const t = issue('T1', { role: 'manager', seen_at: '2026-12-15 10:05', seen_by: 'Sri', subject: 'Dr T1', ...said(true) });
      const more = { me_user: 'boss', can: {}, claim: { type: 'duplicate', photos: [{ photo: '/private/files/x.jpg' }, { photo: '/private/files/y.jpg', sent: 1, of: { sent_on: '2026-12-13' } }] } };
      const messages = [
        { id: 'a', kind: 'msg', role: 'rep', by: 'rep', name: 'Rep 1', text: 'Not the same.', at: '2026-12-15 10:00' },
        { id: 'b', kind: 'event', role: 'center', by: 'c', name: 'Sri Devi', text: 'Resolved · Duplicate · not sent', at: '2026-12-15 10:09', outcome: { no: 1, label: 'Duplicate' } },
        { id: 'c', kind: 'event', role: 'center', by: 'c', name: 'Sri Devi', text: 'Closed', at: '2026-12-15 10:09' },
      ];
      const apiT = { ...mk([t, issue('T2', { role: 'manager' })]), ticketGet: vi.fn(async (n) => (n === 'T1' ? { ...t, ...more, messages } : { ...issue('T2', { role: 'manager' }), can: {}, messages: [] })) };
      render(<TeamView api={apiT} />);
      await drop();
      fireEvent.click(iss('T1'));
      const card = await screen.findByRole('dialog', { name: 'Dr T1' });
      const here = (q) => card.querySelector(`section[aria-hidden="false"] ${q}`); /* (by its label: the card's photo height is more than happy-dom's own style reader can follow) */
      const happened = () => here('[aria-label="What happened"]');
      await vi.waitFor(() => expect(happened().textContent).toContain('Not the same.'));
      expect(apiT.ticketGet.mock.calls.every(([n]) => n === 'T1')).toBe(true); /* opening reads it: the one beside it is not asked for */
      expect(rows()).toEqual(['T2', 'T1']); /* the list stays under it */
      const says = card.querySelector('section[aria-hidden="false"]').textContent;
      expect(says).toContain('This photoSent 13 Dec');
      expect(says).toContain('Dr T1Rep 1DuplicateNot uploaded');
      expect([...happened().children].map((n) => n.textContent)).toEqual(['Sent15 Dec, 10:00Not the same.', 'Seen by Sri15 Dec, 10:05', 'Closed by Sri15 Dec, 10:09']); /* resolved and closed at once: one step */
      expect(here('textarea')).toBeNull(); /* closed: nothing to write */
      fireEvent.click(here('[aria-label="The one before"]'));
      await vi.waitFor(() => expect(document.querySelector('[role=dialog][aria-label="Dr T2"]')).toBeTruthy());
      fireEvent.click(here('[aria-label="Close: back to the list"]'));
      await vi.waitFor(() => expect(document.querySelector('[role=dialog][aria-label="Dr T2"]')).toBeNull(), { timeout: 2000 });
      expect(rows()).toEqual(['T2', 'T1']);
      fireEvent.click(within(panel()).getByRole('button', { name: 'Close' }));
      await vi.waitFor(() => expect(panel()).toBeNull());
    } finally {
      window.matchMedia = was;
    }
  });
  it('the photo screen’s own pop up: an issue from its list, before and after it is read', async () => {
    const t = issue('T1', { role: 'rep', campaign: 'S7', employee: 'E9', subject: 'Dr T1' });
    let give;
    const api1 = { tickets: async () => ({ me: { employee: 'E9' }, items: [t] }), ticketFile: async () => null, ticketGet: () => new Promise((r) => { give = r; }) };
    render(<HelpSheet open onOpenChange={() => {}} api={api1} start="T1" />);
    await vi.waitFor(() => expect(screen.getByRole('region', { name: 'Sent' }).textContent).toContain('Sent to Survey Center'));
    give({ ...t, can: { reply: 1 }, messages: [{ id: 1, kind: 'msg', role: 'rep', by: 'rep', name: 'Rep Nine', text: 'Please check.', at: '2026-12-15 10:00:12.123456' }] });
    await vi.waitFor(() => expect(screen.getByRole('list', { name: 'What happened' }).textContent).toBe('Sent15 Dec, 10:00Please check.Seen by Survey CenterAnswer'));
  });
  it('a question that waits for the rep stands on the card, and only there', async () => {
    wide(400);
    const t = issue('T1', { role: 'rep', campaign: 'S7', employee: 'E9', status: 'Waiting on employee', seen_at: '2026-12-15 10:05', seen_by: 'Sri', last_text: 'Which doctor?', subject: 'Dr T1', me_user: 'rep', can: { reply: 1 } });
    const messages = [
      { id: 'a', kind: 'msg', role: 'rep', by: 'rep', name: 'Rep Nine', text: 'Please check.', at: '2026-12-15 10:00' },
      { id: 'b', kind: 'msg', role: 'center', by: 'c', name: 'Sri', text: 'Which doctor?', at: '2026-12-15 10:05' },
    ];
    render(<TeamView api={be({ tickets: async () => ({ me: { employee: 'E9' }, items: [t] }), ticketGet: async () => ({ ...t, messages }) })} />);
    expect((await issues()).getAttribute('aria-label')).toBe('Issues: 1 needs your reply');
    await drop();
    fireEvent.click(iss('T1'));
    const card = await screen.findByRole('dialog', { name: 'Dr T1' });
    await vi.waitFor(() => expect([...within(card).getByRole('list', { name: 'What happened' }).children].map((n) => n.textContent)).toEqual(['Sent15 Dec, 10:00Please check.', 'Sri asked15 Dec, 10:05', 'Your reply']));
    expect(card.textContent.split('“Which doctor?”')).toHaveLength(2);
    expect(card.textContent).toContain('Reply needed');
    /* a tap on the message box: the conversation fills the screen, the name only on the line on top */
    const me = () => card.querySelector('section[aria-hidden="false"]');
    expect(me().dataset.scrolled).toBeUndefined();
    fireEvent.focus(within(card).getByRole('textbox', { name: 'Write a message' }));
    expect([me().dataset.scrolled, me().querySelector('h2').className]).toEqual(['true', expect.stringContaining('hidden')]);
    expect(within(card).getByRole('group', { name: 'Tap to add' })).toBeTruthy();
  });

  /* 16 Dec 2026 (user: "I don't need mine, that should lead to team only, but a BE can open the surveys from there too") */
  const photo = (n, over) => ({ url: `/private/files/${n}.jpg`, name: `${n}.jpg`, rx: { found: 1, qty: 8, date: '14/12/2026', ...over } });
  const mine = {
    today: '2026-12-15',
    me: { user: 'rep@x', full_name: 'Rep Nine', designation: 'Business Executive' },
    surveys: [
      { campaign: 'S7', title: 'Mine', response: 'A1', state: 'done', submitted_on: '2026-12-14 10:00', due_date: '2099-12-19', rx: { product: 'P', label: 'P', min: 10 }, subject: { name: 'L1', label: 'Dr One', code: 'D1' }, answers: { rx_photo: [photo(1), photo(2, { found: 0 })] }, rx_lines: { '/private/files/1.jpg': ['Tab P once a week x 8', 'dose x days'] }, questions: [] },
      { campaign: 'S7', title: 'Mine', response: 'A2', state: 'todo', returned: { note: 'x' }, due_date: '2099-12-19', rx: { product: 'P', label: 'P', min: 10 }, subject: { name: 'L2', label: 'Dr Two' }, answers: { rx_photo: [photo(3)] }, questions: [] },
      { campaign: 'S8', title: 'Clinic check', response: 'A3', state: 'todo', due_date: '2099-12-19', subject: { name: 'L1', label: 'Dr One', doctype: 'Lead' }, answers: {}, questions: [] },
      { campaign: 'S9', title: 'Over', response: 'A4', state: 'missed', due_date: '2020-01-01', answers: {}, questions: [] },
      { campaign: 'N1', title: 'News', response: 'A5', state: 'todo', kind: 'announcement', answers: {}, questions: [] },
    ],
  };
  const be = (over) => ({
    team: vi.fn(async () => ({ me: { id: 'E9', name: 'Rep Nine', team: 0 }, surveys: [] })),
    getMyList: async () => mine,
    myFile: vi.fn(async () => null),
    teamFile: vi.fn(async () => null),
    tickets: async () => ({ me: { employee: 'E9' }, items: [issue('T1', { campaign: 'S7', employee: 'E9', role: 'rep', unread: 1, ...said(true) }), issue('T2', { campaign: 'S7', employee: 'B1', role: 'center' })] }),
    ticketFile: async () => null,
    ticketGet: vi.fn(async () => ({})),
    ...over,
  });
  it('a BE: the same page on their own surveys, with the way into each, what is waiting for them and their own issues', async () => {
    wide(400);
    const api9 = be();
    render(<TeamView api={api9} />);
    await ready();
    expect(tabs().getAllByRole('tab').map((n) => n.textContent)).toEqual(['Mine2/10 sent', 'Clinic check0/1 sent']); /* not the closed one, not the announcement */
    expect(screen.queryByRole('navigation', { name: 'Who the survey was sent to' })).toBeNull();
    expect(stat().textContent).toContain('2of 10Prescriptions sent'); /* the one sent back is not sent */
    expect(within(stat()).getByRole('button', { name: '1 sent back to you' })).toBeTruthy();
    expect(uploads()).toEqual(['rx:A1:0', 'rx:A1:1']);
    expect([...document.querySelectorAll('[data-peek]')].map((n) => n.textContent)).toEqual(['Prescription 1Dated 14 Dec8Quantity', 'Prescription 2No P on itDated 14 Dec']); /* its name, the day on it, and the quantity */
    expect((await issues()).getAttribute('aria-label')).toBe('Issues: 1 new answer');
    await drop();
    expect(iss('T1').textContent).toBe('Dr T115 DecNot uploadedDuplicate');
    expect(iss('T1').getAttribute('aria-label')).toBe('Dr T1. Not uploaded, Duplicate. 15 Dec. New. Open');
    expect(rows()).toEqual(['T1']); /* their own only */
    fireEvent.click(await issues());
    await vi.waitFor(() => expect(panel()).toBeNull());
    open('data-peek', 'rx:A1:0'); /* their own answer is read as theirs */
    await vi.waitFor(() => expect(api9.myFile).toHaveBeenCalledWith('A1', '/private/files/1.jpg'));
    fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape' });
    expect(api9.teamFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Take photos' }));
    expect(push).toHaveBeenLastCalledWith('/survey/S7');
    fireEvent.click(tabs().getByRole('tab', { name: /Clinic check/ }));
    await none();
    fireEvent.click(screen.getByRole('button', { name: 'Fill it in' }));
    expect(push).toHaveBeenLastCalledWith('/survey/S8');
  });
  it('someone with a team and a survey of their own: the team first, theirs a tab after; Survey Center’s people see their own issue', async () => {
    wide(900);
    render(<TeamView api={be({ team: api.team, teamDepartments: named.teamDepartments, tickets: async () => ({ me: { employee: 'CTO' }, items: [issue('T1', { campaign: 'S7', employee: 'CTO', role: 'center' })] }) })} />);
    await ready();
    expect(tabs().getAllByRole('tab').map((n) => n.textContent)).toEqual(['OPD6/70 sent', 'Mine2/10 sent1'.slice(0, 13), 'Clinic check0/1 sent', 'Feedback1/1 sent']);
    expect(path()).toEqual(['Elbrit Coimbatore']);
    fireEvent.click(tabs().getByRole('tab', { name: /Mine/ }));
    expect(screen.getByRole('button', { name: 'Take photos' })).toBeTruthy();
    await drop();
    expect(rows()).toEqual(['T1']);
  });
  it('a survey without a target says how many were sent; the team cannot be read: their own still shows', async () => {
    wide(400);
    const free = { ...mine, surveys: [{ ...mine.surveys[0], rx: { product: 'P', label: 'P', min: 0 } }] };
    render(<TeamView api={be({ getMyList: async () => free, team: async () => Promise.reject(new Error('not linked')) })} />);
    await ready();
    expect(tabs().getAllByRole('tab').map((n) => n.textContent)).toEqual(['Mine2 sent']);
    expect(says()).toMatch(/ days left$/);
  });
  it('once Survey Center has answered, the numbers are read again where they are', async () => {
    wide(400);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let after = false;
      let seen = false;
      const more = { ...mine, surveys: [{ ...mine.surveys[0], answers: { rx_photo: [photo(1), photo(2), photo(4)] } }] };
      render(<TeamView api={be({ getMyList: async () => (after ? more : mine), tickets: async () => ({ me: { employee: 'E9' }, items: [issue('T1', { campaign: 'S7', employee: 'E9', role: 'rep', ...(after ? { ...said(false), unread: seen ? 0 : 1 } : {}) })] }) })} />);
      await ready();
      expect((await issues()).textContent).toBe('1Issues');
      await drop();
      expect(iss('T1').textContent).toBe('Dr T115 DecSentDuplicate found');
      expect(stat().textContent).toContain('2of 10');
      after = true;
      await vi.advanceTimersByTimeAsync(21000);
      await vi.waitFor(() => expect(stat().textContent).toContain('3of 10'));
      expect([iss('T1').textContent, (await issues()).getAttribute('aria-label')]).toEqual(['Dr T115 DecUploadedNot a duplicate', 'Issues: 1 new answer']); /* in the open list too */
      seen = true;
      await vi.advanceTimersByTimeAsync(21000);
      await vi.waitFor(async () => expect((await issues()).getAttribute('aria-label')).toBe('Issues: 1 closed'));
    } finally {
      vi.useRealTimers();
    }
  });
});
