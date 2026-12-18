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
/* a doctor's drop-down: what it says, and a tap on it */
const doctors = () => [...document.querySelectorAll('[data-doctor]')].map((n) => n.textContent);
const drop = (id) => fireEvent.click(document.querySelector(`[data-doctor="${id}"]`));
/* only who is directly inside stands in the side list: an ABM is under their RBM */
const tap = (id) => {
  const at = (k) => side().querySelector(`[data-circle="${k}"]`);
  if (!at(id) && at('RBM')) fireEvent.click(at('RBM'));
  fireEvent.click(at(id));
};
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
     other ABMs; the one tapped goes away. The page: the KPIs, then the people as a tree of drop-downs with filters, as Primary (17 Dec 2026),
     then their issues as the same tree. A BE: what
     they sent, a tap opens the Blinkit card */
  const two = { ...api, teamDepartments: async (ids) => Object.fromEntries(ids.map((id) => [id, ['B4', 'B5', 'B6', 'B7'].includes(id) ? 'Elbrit Coimbatore - ELPL' : 'CND Chennai - ELPL'])) };
  const allTile = () => side().querySelector('[data-all]');
  const picked = () => [...side().querySelectorAll('[data-circle][aria-pressed="true"]')].map((n) => n.dataset.circle);
  /* the tree: what stands in it, its filters, a drop-down opened */
  const chips = () => [...page().querySelectorAll('[data-tree] [data-chip]')].map((n) => n.textContent);
  const chip = (id) => fireEvent.click(page().querySelector(`[data-tree] [data-chip="${id}"]`));
  const branches = (root = page()) => all('data-branch', root);
  const turn = (id) => fireEvent.click(page().querySelector(`[data-branch="${id}"] > button`));
  const isOpen = (id) => page().querySelector(`[data-branch="${id}"] > button`).getAttribute('aria-expanded');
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
  it('the side list: only the RBM, then their ABMs, then the BEs; the page the same, each a drop-down: the RBM, inside their ABMs, inside each their BEs by how far they are, to read', async () => {
    wide(900);
    named.teamDepartments.mockClear();
    render(<TeamView api={named} />);
    await ready();
    expect(named.teamDepartments).toHaveBeenCalledTimes(1);
    expect(path()).toEqual(['Elbrit Coimbatore']); /* one team starts inside it */
    expect([circles(), allTile().textContent]).toEqual([['RBM'], 'All1Elbrit Coimbatore']); /* user: "why do I get the ABMs also here, I need only the RBM" */
    expect(side().querySelector('[data-circle="RBM"]').textContent).toContain('RBM'); /* the post under the name */
    expect(side().querySelector('[data-status]')).toBeNull(); /* the filters say it, once */
    expect(chips()).toEqual(['All7', 'Not submitted4', 'In progress3']); /* nobody completed: not offered */
    expect(branches()).toEqual(['RBM']); /* as the side list (user, 18 Dec 2026: "I should see only the RBM; when I click the drop-down, the ABMs") */
    expect(page().querySelector('[data-branch="RBM"]').textContent).toBe('ChitraRBM6 of 70Not submitted4In progress3Completed0');
    expect(isOpen('RBM')).toBe('false'); /* shut, even alone */
    turn('RBM');
    expect(branches()).toEqual(['RBM', 'AB1', 'AB2']); /* who is furthest behind first */
    expect(page().querySelector('[data-branch="AB2"]').textContent).toBe('EshaABM5 of 40Not submitted2In progress2Completed0');
    expect(people()).toEqual([]); /* shut */
    turn('AB2');
    expect([isOpen('AB1'), isOpen('AB2')]).toEqual(['false', 'true']);
    /* one list, from nothing sent to all of it (user: "I am tired of having them separated"): no headings */
    expect([list('BEs'), page().querySelector('[data-branch="AB2"] h4')]).toEqual([['B6', 'B7', 'B4', 'B5'], null]);
    expect(people().map((id) => page().querySelector(`[data-person="${id}"]`).textContent)).toEqual(['R6Rep 60 of 10Salem', 'R7Rep 70 of 10Salem', 'R4Rep 41 of 10Salem', 'R5Rep 54 of 10Salem']);
    /* user: "inside the drop-down I don't want actionable things": names to read, a tap does nothing */
    expect(page().querySelectorAll('[data-branch="AB2"] > div button, [data-branch="AB2"] > div a, [data-branch="AB2"] > div [tabindex]').length).toBe(0);
    open('data-person', 'B5');
    expect(path()).toEqual(['Elbrit Coimbatore']);
    expect(uploads()).toEqual([]); /* prescriptions only on the person's own page */
    turn('AB2');
    expect(people()).toEqual([]);
    expect(stat().textContent).toContain('6of 70Prescriptions sent');
    expect(says()).toMatch(/^64 more needed in [\d,]+ days$/);
    expect(figures()).toEqual(['6 Have it', "0 Don't have it", '12 Quantity']);
    expect(within(stat()).getAllByRole('heading').map((n) => n.textContent)).toEqual(['Prescriptions sent', 'P 60K in these 6 prescriptions']); /* the survey's own tablet, and where the number comes from */
    expect(stat().textContent).toContain('Target: 7 reps, 10 each');
    expect(stat().textContent).not.toMatch(/elbrit/i);
    expect(stat().querySelector('button, a, [tabindex]')).toBeNull(); /* to read, not to tap */
    expect(document.body.textContent).not.toMatch(/\d%/);
    /* view only */
    expect(screen.queryByRole('button', { name: /approve|reject|send back/i })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    tap('RBM');
    expect([circles(), branches()]).toEqual([['AB2', 'AB1'], ['AB1', 'AB2']]);
    tap('AB2'); /* the side list: their page, the BEs at once */
    expect(path()).toEqual(['Elbrit Coimbatore', 'Chitra', 'Esha']);
    expect(circles()).toEqual(['B6', 'B7', 'B5', 'B4']);
    expect([branches(), list('BEs')]).toEqual([[], ['B6', 'B7', 'B4', 'B5']]);
  });
  it('several teams: a team drops to its ABMs, an ABM to the BEs; the side list is the way to a BE’s own page, the path the way back', async () => {
    wide(900);
    render(<TeamView api={two} />);
    await ready();
    expect(branches()).toEqual(['CND Chennai', 'Elbrit Coimbatore']);
    turn('Elbrit Coimbatore');
    expect(branches()).toEqual(['CND Chennai', 'Elbrit Coimbatore', 'AB2']);
    expect(isOpen('AB2')).toBe('false');
    turn('AB2');
    expect(list('BEs')).toEqual(['B6', 'B7', 'B4', 'B5']);
    tap('Elbrit Coimbatore');
    tap('AB2');
    tap('B5');
    expect(path()).toEqual(['All teams', 'Elbrit Coimbatore', 'Esha', 'Rep 5']);
    drop('RC');
    expect(uploads().length).toBe(4);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Path' })).getByRole('button', { name: 'Elbrit Coimbatore' }));
    expect(path()).toEqual(['All teams', 'Elbrit Coimbatore']);
  });
  const someDone = { ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows: { ...opd.rows, B1: [row(10, 'A')], B4: [row(12, 'B')] } }), tickets: api.tickets };
  it('a filter leaves only who is meant and opens the way to them; the card on top never changes; it is kept from place to place', async () => {
    wide(400);
    render(<TeamView api={someDone} />);
    await ready();
    const top = stat().textContent;
    expect(top).toContain('24of 70'); /* 10 + 10 + 4 */
    expect(chips()).toEqual(['All7', 'Not submitted4', 'In progress1', 'Completed2']);
    chip('progress');
    expect([branches(), isOpen('RBM'), isOpen('AB2'), people()]).toEqual([['RBM', 'AB2'], 'true', 'true', ['B5']]);
    expect([stat().textContent, path()]).toEqual([top, ['Elbrit Coimbatore']]);
    chip('done');
    expect([branches(), people()]).toEqual([['RBM', 'AB1', 'AB2'], ['B1', 'B4']]);
    expect(page().querySelector('[data-person="B4"]').textContent).toBe('R4Rep 410 of 10Salem2 extra');
    turn('AB1'); /* shut by hand */
    expect(people()).toEqual(['B4']);
    tap('AB2');
    expect([path().at(-1), chips()[2], people()]).toEqual(['Esha', 'In progress1', ['B4']]);
    expect(stat().textContent).toContain('14of 40Prescriptions sent'); /* everyone under them */
    chip('progress');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Path' })).getByRole('button', { name: 'Elbrit Coimbatore' }));
    tap('AB1'); /* nobody in progress under them: all of them */
    expect(people()).toEqual(['B2', 'B3', 'B1']);
    chip('all');
    expect(page().querySelector('[data-tree] [data-chip="all"]').getAttribute('aria-pressed')).toBe('true');
  });
  it('the order: furthest behind first, furthest on first, by name', async () => {
    wide(900);
    render(<TeamView api={someDone} />);
    await ready();
    const sort = () => screen.getByRole('button', { name: /^Sorted: / });
    turn('RBM');
    expect([sort().textContent, branches()]).toEqual(['Lowest first', ['RBM', 'AB1', 'AB2']]); /* 10 of 30, 14 of 40 */
    fireEvent.click(sort());
    expect([sort().textContent, branches()]).toEqual(['Highest first', ['RBM', 'AB2', 'AB1']]);
    fireEvent.click(sort());
    expect([sort().textContent, branches()]).toEqual(['A–Z', ['RBM', 'AB1', 'AB2']]);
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
    drop('RC');
    expect([...document.querySelectorAll('[data-peek]')].map((n) => n.textContent)).toEqual(['Prescription 1Dated 14 Dec2Quantity', 'Prescription 2Dated 10 Dec2Quantity', 'Prescription 3Dated 19 Dec 20252Quantity', 'Prescription 4No date on it2Quantity', 'Prescription 5Dated 14 Dec2Quantity', 'Prescription 6Dated 12/122Quantity']);
    open('data-peek', 'rx:RC:0');
    const card = await screen.findByRole('dialog', { name: 'Dr C' });
    expect(card.querySelector('section[aria-hidden="false"] dl').textContent).toContain('Date on it14 Dec 2026');
  });
  it('a BE: what they sent, a drop-down for each doctor with the quantity of all; in it a row for each prescription; a tap opens the swipe card', async () => {
    wide(900);
    render(<TeamView api={named} />);
    await ready();
    tap('AB2');
    tap('B5');
    expect(picked()).toEqual(['B5']);
    expect(stat().textContent).toContain('4of 10Prescriptions sent');
    const doctor = screen.getByRole('region', { name: 'Dr C' });
    expect(uploads()).toEqual([]); /* shut to begin with */
    expect(doctors()).toEqual(['Dr C4 prescriptionsSent 14 Dec8Quantity']);
    expect(doctor.querySelector('button').getAttribute('aria-expanded')).toBe('false');
    drop('RC');
    expect(doctor.querySelector('button').getAttribute('aria-expanded')).toBe('true');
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
    expect(list('BEs')).toEqual(['B6', 'B7', 'B4', 'B5']);
    await group('By person'); /* also where the people stand in the side list */
    expect(uploads()).toEqual([]);
    tap('B5');
    drop('RC');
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
    expect(screen.getByRole('region', { name: 'Prescriptions' }).textContent).toMatch(/^PrescriptionsRep has not sent any yet10 needed in [\d,]+ days$/); /* in plain words, what is still needed */
    expect(says()).toMatch(/^10 more needed in /);
    expect(figures()).toEqual([]); /* nothing in: nothing to say of the tablet */
    tap('B6'); /* again: let go */
    expect(path()).toEqual(['Elbrit Coimbatore', 'Chitra', 'Esha']);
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
  it('several doctors on a computer: the one shown beside is the one that is open; opening another shows their first', async () => {
    wide(1300);
    const of = (n, name) => { const r = row(1, 'C'); r[0] = n; r[1] = name; r[3] = n; return r; };
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows: { ...opd.rows, B5: [of('D1', 'Dr A'), of('D2', 'Dr B'), of('D3', 'Dr C')] } }), tickets: api.tickets }} />);
    await ready();
    tap('AB2');
    tap('B5');
    const pane = () => screen.getByRole('complementary', { name: 'Prescription' });
    const opened = () => [...document.querySelectorAll('[data-doctor][aria-expanded="true"]')].map((n) => n.dataset.doctor);
    const next = () => fireEvent.click(within(pane()).getByRole('button', { name: 'The next one' }));
    expect(pane().textContent).toContain('Dr A');
    expect(opened()).toEqual(['D1']);
    next();
    expect(pane().textContent).toContain('Dr B');
    expect(opened()).toEqual(['D2']); /* past the first: it shuts behind you */
    drop('D3');
    expect(pane().textContent).toContain('Dr C');
    expect(opened()).toEqual(['D2', 'D3']); /* a tap shuts nothing by itself: the list does not jump under the finger */
    drop('D3');
    expect(opened()).toEqual(['D2']);
    expect(pane().textContent).toContain('Dr C'); /* shut again: what is beside stays */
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
  it('a tap on the path never changes the grouping: By person stays By person, all the way up', async () => {
    wide(900);
    render(<TeamView api={two} />);
    await ready();
    const grouping = () => screen.getByRole('button', { name: /Change the grouping/ }).textContent.trim();
    const crumb = (name) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Path' })).getByRole('button', { name }));
    tap('Elbrit Coimbatore');
    tap('AB2');
    await group('By person');
    expect([grouping(), path()]).toEqual(['By person', ['All people', 'Elbrit Coimbatore', 'Esha']]); /* the place is kept */
    crumb('Elbrit Coimbatore');
    expect([grouping(), path()]).toEqual(['By person', ['All people', 'Elbrit Coimbatore']]);
    crumb('All people');
    expect([grouping(), path(), circles()[0]]).toEqual(['By person', ['All people'], 'RBM']); /* people, not teams */
    await group('By team');
    expect([grouping(), path(), circles()]).toEqual(['By team', ['All teams'], ['Elbrit Coimbatore', 'CND Chennai']]);
  });
  it('everyone is done: the ring is full and the other two are quiet', async () => {
    wide(900);
    const rows = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [`B${i}`, [row(10, `Z${i}`)]]));
    render(<TeamView api={{ ...named, team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ ...opd.survey, reps: 7, mine: 0 }] } : { ...opd, rows }), tickets: api.tickets }} />);
    await ready();
    expect(stat().textContent).toContain('70of 70Prescriptions sent');
    expect(chips()).toEqual(['All7', 'Completed7']);
    chip('done');
    expect(people().length).toBe(7);
  });
  it('the teams cannot be read: each is named after its top manager, and all else works', async () => {
    wide(900);
    render(<TeamView api={{ ...api, teamDepartments: async () => Promise.reject(new Error('not allowed')) }} />);
    await ready();
    expect(path()).toEqual(["Chitra's team"]);
    expect(circles()).toEqual(['RBM']);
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
    expect(chips()).toEqual(['All24', 'Not submitted12', 'Completed12']);
    expect(branches()).toEqual(['AB1', 'AB2']); /* the RBM passes on to them: not a step of its own */
    expect(screen.queryByRole('searchbox')).toBeNull(); /* however many (user: "I don't need this") */
    expect([branches(), people()]).toEqual([['AB1', 'AB2'], []]);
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
    drop('RC');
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
  /* under the people, as the same tree; one person's: the same title, chips and rows, over what they sent */
  const panel = () => document.querySelector('section[data-issues]');
  const issues = () => vi.waitFor(() => { expect(panel()).toBeTruthy(); return panel(); });
  const which = () => [...panel().querySelectorAll('[data-chip]')].map((n) => `${n.textContent}${n.getAttribute('aria-pressed') === 'true' ? '*' : ''}`);
  const closed = () => fireEvent.click(panel().querySelector('[data-chip="closed"]'));
  const none = () => vi.waitFor(() => screen.getByLabelText('No issues'));
  const rows = () => [...(panel()?.querySelectorAll('[data-issue]') || [])].map((n) => n.dataset.issue);
  const iss = (id) => panel().querySelector(`[data-issue="${id}"]`);
  /* who has any: the same card for a team, an ABM or a BE; shut it says how many are where */
  const holders = () => [...panel().querySelectorAll('[data-holder]')].map((n) => n.querySelector(':scope > button').textContent);
  const hold = (id) => fireEvent.click(panel().querySelector(`[data-holder="${id}"] > button`));
  /* every card opened, down to the issues (they start shut, as the people) */
  const holdAll = () => {
    for (let b; (b = panel().querySelector('[data-holder] > button[aria-expanded="false"]')); ) fireEvent.click(b);
  };
  it('the issues under the people, the same tree: the ABMs who have any, then each BE’s own; open ones, then closed; another survey’s people are not in it', async () => {
    wide(1300);
    render(<TeamView api={mk([issue('T1', { seen_at: '2026-12-15 10:05', seen_by: 'Sri' }), issue('T2', { employee: 'X9' }), issue('T3', { employee: 'B5', employee_name: 'Rep 5', unread: 2, ...said(true) }), issue('T4', { campaign: 'S2' }), issue('T6', { status: 'Waiting on employee', last_by: 'Sri Devi', last_text: 'Which doctor?' }), issue('T7', { employee: 'B4' })])} />);
    await issues();
    expect(page().querySelector('[data-tree]').compareDocumentPosition(panel()) & 4).toBeTruthy(); /* under the people */
    expect(within(tabs().getByRole('tab', { name: /OPD/ })).getByRole('img').getAttribute('aria-label')).toBe('3 open issues'); /* the tab says there are some */
    expect([...panel().querySelectorAll('[data-chip]')].map((n) => n.textContent)).toEqual(['Open3', 'Closed1']);
    expect([holders(), rows()]).toEqual([['ChitraRBM3 openSent1Being checked1Waiting for reply1'], []]); /* the same card as the people over it: the RBM, shut */
    hold('RBM');
    expect([holders(), rows()]).toEqual([['ChitraRBM3 open', 'DivyaABM2 openSent0Being checked1Waiting for reply1', 'EshaABM1 openSent1Being checked0Waiting for reply0'], []]); /* inside: the ABMs, shut too */
    hold('AB1');
    expect(holders()).toEqual(['ChitraRBM3 open', 'DivyaABM2 open', 'Rep 1BE2 open', 'EshaABM1 openSent1Being checked0Waiting for reply0']); /* open: their BEs, open already; nothing is said twice */
    expect(rows().map((n) => iss(n).textContent)).toEqual(['Dr T615 DecWaiting for reply“Which doctor?”', 'Dr T115 DecBeing checkedDuplicate found']); /* one that waits for the rep first */
    fireEvent.click(panel().querySelector('[data-chip="closed"]'));
    expect([holders(), rows()]).toEqual([['ChitraRBM1 closedUploaded0Not uploaded1'], []]);
    hold('RBM');
    hold('AB2');
    expect([holders(), rows()]).toEqual([['ChitraRBM1 closed', 'EshaABM1 closed', 'Rep 5BE1 closed'], ['T3']]);
    expect(iss('T3').getAttribute('aria-label')).not.toMatch(/New/); /* never to a manager */
    tap('AB1'); /* the people in the place only, all of theirs at once */
    await issues();
    expect([holders(), rows()]).toEqual([['Rep 1BE2 open'], ['T6', 'T1']]);
    tap('B1');
    await issues();
    expect([which(), rows(), holders()]).toEqual([['Open2*'], ['T6', 'T1'], ['Rep 1BE2 open']]); /* on their own page the same card */
    hold('B1');
    expect([rows(), holders()]).toEqual([[], ['Rep 1BE2 openSent0Being checked1Waiting for reply1']]);
    tap('B2');
    await vi.waitFor(() => expect(panel()).toBeNull()); /* nothing: not said on somebody else's page */
  });
  it('a BE with many issues: the first five, the rest in place', async () => {
    wide(900);
    render(<TeamView api={mk([1, 2, 3, 4, 5, 6, 7, 8].map((i) => issue(`T${i}`)))} />);
    await issues();
    holdAll();
    expect(rows().length).toBe(5);
    fireEvent.click(within(panel()).getByRole('button', { name: 'See all 8' }));
    expect(rows().length).toBe(8);
    fireEvent.click(within(panel()).getByRole('button', { name: 'Show less' }));
    expect(rows()).toEqual(['T8', 'T7', 'T6', 'T5', 'T4']);
  });
  it.each([['a phone', 400], ['a computer', 1300]])('an issue opens in the chat screen the surveys have: the photos in the first message; to a manager the rep and they on one side, Survey Center on the other (%s)', async (where, px) => {
    const was = window.matchMedia;
    window.matchMedia = (q) => ({ matches: /min-width: 768px/.test(q) && px >= 768, media: q, addEventListener() {}, removeEventListener() {} });
    try {
      wide(px);
      const t = issue('T1', { role: 'manager', seen_at: '2026-12-15 10:05', seen_by: 'Sri', subject: 'Dr T1', ...said(true) });
      const more = { me_user: 'boss', can: {}, claim: { type: 'duplicate', photos: [{ photo: '/private/files/x.jpg' }, { photo: '/private/files/y.jpg', sent: 1, of: { sent_on: '2026-12-13' } }] } };
      const messages = [
        { id: 'a', kind: 'msg', role: 'rep', by: 'rep', name: 'Rep 1', text: 'Not the same.', at: '2026-12-15 10:00' },
        { id: 'm', kind: 'msg', role: 'manager', by: 'boss', name: 'Divya', text: 'Please check, Sri.', at: '2026-12-15 10:01' },
        { id: 's', kind: 'msg', role: 'center', by: 'c', name: 'Sri Devi', text: 'Checking.', at: '2026-12-15 10:02' },
        { id: 'b', kind: 'event', role: 'center', by: 'c', name: 'Sri Devi', text: 'Resolved · Duplicate · not sent', at: '2026-12-15 10:09', outcome: { no: 1, label: 'Duplicate' } },
        { id: 'c', kind: 'event', role: 'center', by: 'c', name: 'Sri Devi', text: 'Closed', at: '2026-12-15 10:09' },
      ];
      const apiT = { ...mk([t, issue('T2', { role: 'manager', ...said(false) }), issue('T5', { employee: 'B5' })]), ticketGet: vi.fn(async (n) => (n === 'T1' ? { ...t, ...more, messages } : { ...issue('T2', { role: 'manager', ...said(false) }), can: {}, messages: [] })) };
      render(<TeamView api={apiT} />);
      await issues();
      fireEvent.click(panel().querySelector('[data-chip="closed"]'));
      holdAll();
      expect(rows()).toEqual(['T2', 'T1']);
      fireEvent.click(iss('T1'));
      const chat = () => screen.getByRole('log', { name: 'Messages' });
      await vi.waitFor(() => expect(chat().textContent).toContain('Not the same.'));
      expect(apiT.ticketGet.mock.calls.every(([n]) => n === 'T1')).toBe(true); /* opening reads it */
      expect(screen.getByRole('dialog').textContent).toContain('Dr T1Not uploaded'); /* who, and where it is: on top */
      expect(within(chat()).getByRole('button', { name: 'This photo: open the photo' })).toBeTruthy(); /* the photos, in the message that reported it */
      /* a chat with two sides: the rep and their manager on the right, Survey Center on the left; resolved and closed at once: one line */
      expect([...chat().querySelectorAll('[data-said]')].map((n) => n.dataset.said)).toEqual(['me', 'me', 'them']);
      expect([...chat().children].map((n) => n.textContent)).toEqual(['15 DecRep 1This photoSent 13 DecNot the same.10:00', 'You: Please check, Sri.10:01', 'Sri Devi · Survey CenterChecking.10:02', 'Not uploadedDuplicateSri, 10:09']);
      expect([...chat().querySelectorAll('svg[aria-label]')].map((n) => n.getAttribute('aria-label'))).toEqual(['Seen', 'Seen']); /* by Survey Center (before 10:05) */
      expect(screen.queryByRole('textbox')).toBeNull(); /* closed: nothing to write */
      fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape' });
      await vi.waitFor(() => expect(screen.queryByRole('log', { name: 'Messages' })).toBeNull(), { timeout: 2000 });
      expect(rows()).toEqual(['T2', 'T1']);
    } finally {
      window.matchMedia = was;
    }
  });
  it('the photo screen’s own pop up: an issue from its list, before and after it is read', async () => {
    const t = issue('T1', { role: 'rep', campaign: 'S7', employee: 'E9', subject: 'Dr T1' });
    let give;
    const api1 = { tickets: async () => ({ me: { employee: 'E9' }, items: [t] }), ticketFile: async () => null, ticketGet: () => new Promise((r) => { give = r; }) };
    render(<HelpSheet open onOpenChange={() => {}} api={api1} start="T1" />);
    await vi.waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('Dr T1SentDuplicate found')); /* who, where it is, what about: known from the list */
    expect(screen.queryByRole('textbox')).toBeNull();
    give({ ...t, me_user: 'rep', can: { reply: 1 }, messages: [{ id: 1, kind: 'msg', role: 'rep', by: 'rep', name: 'Rep Nine', text: 'Please check.', at: '2026-12-15 10:00:12.123456' }] });
    await vi.waitFor(() => expect(screen.getByRole('log', { name: 'Messages' }).textContent).toBe('15 DecYou: Please check.10:00Sent, not seen yet'));
    expect(screen.getByRole('button', { name: 'This photo: open the photo' })).toBeTruthy(); /* the photo, in the message that reported it */
  });
  it('a chat as everyone knows it: yours on the right, theirs on the left under their name, in the order they were written', async () => {
    const t = issue('T1', { role: 'rep', campaign: 'S7', employee: 'E9', employee_name: 'Rep Nine', raised_by_name: 'Rep Nine', me_user: 'rep@x', status: 'Waiting on employee', seen_at: '2026-12-15 10:06', seen_by: 'Sri', can: { reply: 1 } });
    const m = (id, role, by, name, text, at, over) => ({ id, kind: 'msg', role, by, name, text, at: `2026-12-${at}`, ...over });
    let messages = [
      m(1, 'rep', 'rep@x', 'Rep Nine', 'Both medicines are on it', '14 09:30'),
      m(2, 'rep', 'rep@x', 'Rep Nine', 'Please look', '14 09:31'),
      { ...m(3, 'center', 'sri@x', 'Sri Devi', 'In progress', '15 10:05'), kind: 'event' }, /* (a status that changes nothing to read) */
      m(4, 'center', 'sri@x', 'Sri Devi', 'Which doctor?', '15 10:06'),
    ];
    let sent;
    const ticketDo = vi.fn((b) => new Promise((ok, no) => { sent = { ok: () => { messages = [...messages, m(5, 'rep', 'rep@x', 'Rep Nine', b.text, '15 10:09')]; ok({ ...t, status: 'In progress', messages }); }, no: () => no(new Error('No signal')) }; }));
    render(<HelpSheet open onOpenChange={() => {}} api={{ tickets: async () => ({ me: { employee: 'E9' }, items: [t] }), ticketFile: async () => null, ticketGet: async () => ({ ...t, messages }), ticketDo }} start="T1" />);
    const log = () => screen.getByRole('log', { name: 'Messages' });
    const rows = () => [...log().children].map((n) => [n.querySelector('[data-said]')?.dataset.said, n.textContent]);
    await vi.waitFor(() => expect(log().textContent).toContain('Which doctor?'));
    expect(rows()).toEqual([
      ['me', '14 DecYou: Both medicines are on it09:30'],
      ['me', 'You: Please look09:31'],
      ['them', '15 DecSri Devi · Survey CenterWhich doctor?10:06'], /* the question stands where it was asked */
    ]);
    /* Send: out of the box and into the chat at once; not through: back in the box, and it says so */
    const box = screen.getByRole('textbox', { name: 'Write a message' });
    expect(box.getAttribute('placeholder')).toBe('Reply to Sri…');
    const send = () => screen.getByRole('button', { name: 'Send' });
    expect(send().disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'Dr Rao' } });
    fireEvent.click(send());
    expect([box.value, rows().at(-1)]).toEqual(['', ['me', 'You: Dr RaoSending…']]);
    sent.no();
    await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe('No signal'));
    expect([box.value, rows().length]).toEqual(['Dr Rao', 3]);
    fireEvent.click(send());
    sent.ok();
    await vi.waitFor(() => expect(rows().at(-1)).toEqual(['me', 'You: Dr Rao10:09Sent, not seen yet'])); /* (seen at 10:06: before it) */
    expect(box.value).toBe('');
  });
  it('someone who is both: their own report is the rep’s, what they wrote in Survey Center is Survey Center’s', async () => {
    const t = issue('T1', { role: 'rep', employee: 'E9', employee_name: 'Rep Nine', raised_by_name: 'Rep Nine', me_user: 'both@x', can: { reply: 1 } });
    const m = (id, role, text) => ({ id, kind: 'msg', role, by: 'both@x', name: 'Rep Nine', text, at: `2026-12-15 10:0${id}` });
    const at = async (over, messages) => {
      const { unmount } = render(<HelpSheet open onOpenChange={() => {}} api={{ tickets: async () => ({ items: [] }), ticketFile: async () => null, ticketGet: async () => ({ ...t, ...over, messages }) }} start="T1" />);
      await vi.waitFor(() => expect(screen.getByRole('log', { name: 'Messages' })).toBeTruthy());
      const said = [...document.querySelectorAll('[data-said]')].map((n) => n.dataset.said);
      unmount();
      return said;
    };
    const now = [m(1, 'rep', 'a'), m(2, 'center', 'b'), m(3, 'rep', 'c')];
    expect(await at({}, now)).toEqual(['me', 'them', 'me']);
    expect(await at({ role: 'center' }, now)).toEqual(['them', 'me', 'them']);
    expect(await at({}, [m(1, 'center', 'a'), m(2, 'center', 'b')])).toEqual(['me', 'them']); /* (kept before the ERP told the two apart) */
  });
  it('seen: exactly what they have read, not what was written in the minute they looked', async () => {
    const t = issue('T1', { role: 'rep', employee: 'E9', me_user: 'rep@x', can: { reply: 1 }, seen_at: '2026-12-15 10:05', seen_by: 'Sri' });
    const messages = [1, 2].map((id) => ({ id, kind: 'msg', role: 'rep', by: 'rep@x', name: 'Rep Nine', text: `m${id}`, at: '2026-12-15 10:05:30' }));
    const foot = async (over) => {
      const { unmount } = render(<HelpSheet open onOpenChange={() => {}} api={{ tickets: async () => ({ items: [] }), ticketFile: async () => null, ticketGet: async () => ({ ...t, messages, ...over }) }} start="T1" />);
      await vi.waitFor(() => expect(screen.getByRole('log', { name: 'Messages' })).toBeTruthy());
      const says = [...document.querySelectorAll('[data-said]')].at(-1).textContent;
      unmount();
      return says;
    };
    expect(await foot({ read_to: 1 })).toBe('You: m210:05Sent, not seen yet');
    expect(await foot({ read_to: 2 })).toBe('You: m210:05Seen by Sri, 10:05');
    expect(await foot({})).toBe('You: m210:05Seen by Sri, 10:05'); /* (an older ERP does not say how far) */
  });
  it('the whole chat, however long', async () => {
    wide(400);
    const m = (id) => ({ id, kind: 'msg', role: id % 2 ? 'rep' : 'center', by: id % 2 ? 'rep' : 'sri@x', name: id % 2 ? 'Rep Nine' : 'Sri Devi', text: `Number ${id}, which goes on over more than one line of the card`, at: `2026-12-15 10:${10 + id}` });
    const t = issue('T1', { role: 'rep', campaign: 'S7', employee: 'E9', me_user: 'rep', can: { reply: 1 } });
    render(<TeamView api={be({ tickets: async () => ({ me: { employee: 'E9' }, items: [t] }), ticketGet: async () => ({ ...t, messages: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(m) }) })} />);
    await issues();
    fireEvent.click(iss('T1'));
    await vi.waitFor(() => expect(screen.getByRole('log', { name: 'Messages' }).querySelectorAll('[data-said]').length).toBe(9));
    expect(screen.getByRole('dialog').textContent).not.toMatch(/earlier/);
  });
  it('several on the other side are told apart by name', async () => {
    const t = issue('T1', { role: 'rep', employee: 'E9', me_user: 'rep@x', can: { reply: 1 }, read_to: 3 });
    const m = (id, role, by, name) => ({ id, kind: 'msg', role, by, name, text: `m${id}`, at: `2026-12-15 10:0${id}` });
    render(<HelpSheet open onOpenChange={() => {}} api={{ tickets: async () => ({ items: [] }), ticketFile: async () => null, ticketGet: async () => ({ ...t, messages: [m(1, 'rep', 'rep@x', 'Rep Nine'), m(2, 'manager', 'boss@x', 'Boss One'), m(3, 'center', 'sri@x', 'Sri Devi'), m(4, 'center', 'sri@x', 'Sri Devi')] }) }} start="T1" />);
    await vi.waitFor(() => expect([...screen.getByRole('log', { name: 'Messages' }).children].map((n) => n.textContent)).toEqual(['15 DecYou: m110:01', 'Boss One · Managerm210:02', 'Sri Devi · Survey Centerm310:03', 'Sri Devi: m410:04']));
  });
  it('a question that waits for the rep: in the chat where it was asked, and the box answers it', async () => {
    wide(400);
    const t = issue('T1', { role: 'rep', campaign: 'S7', employee: 'E9', status: 'Waiting on employee', seen_at: '2026-12-15 10:05', seen_by: 'Sri', last_text: 'Which doctor?', subject: 'Dr T1', me_user: 'rep', can: { reply: 1 } });
    const messages = [
      { id: 'a', kind: 'msg', role: 'rep', by: 'rep', name: 'Rep Nine', text: 'Please check.', at: '2026-12-15 10:00' },
      { id: 'b', kind: 'msg', role: 'center', by: 'c', name: 'Sri', text: 'Which doctor?', at: '2026-12-15 10:05' },
    ];
    render(<TeamView api={be({ tickets: async () => ({ me: { employee: 'E9' }, items: [t] }), ticketGet: async () => ({ ...t, messages }) })} />);
    await issues();
    expect([which(), iss('T1').textContent]).toEqual([['Open1*'], 'Dr T115 DecReply needed“Which doctor?”']);
    fireEvent.click(iss('T1'));
    const chat = () => screen.getByRole('log', { name: 'Messages' });
    await vi.waitFor(() => expect([...chat().children].map((n) => n.textContent)).toEqual(['15 DecYou: Please check.10:00', 'Sri · Survey CenterWhich doctor?10:05']));
    expect(screen.getByRole('dialog').textContent.split('Which doctor?')).toHaveLength(2); /* once, where it was asked */
    expect(screen.getByRole('dialog').textContent).toContain('Reply needed');
    expect(screen.getByRole('textbox', { name: 'Write a message' }).getAttribute('placeholder')).toBe('Reply to Sri…');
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
    expect(doctors()).toEqual(['Dr One2 prescriptionsSent 14 Dec1 without P8Quantity']); /* shut, it says what would be missed */
    drop('A1');
    expect(doctors()).toEqual(['Dr One2 prescriptionsSent 14 Dec8Quantity']); /* open, the row says it */
    expect(uploads()).toEqual(['rx:A1:0', 'rx:A1:1']);
    expect([...document.querySelectorAll('[data-peek]')].map((n) => n.textContent)).toEqual(['Prescription 1Dated 14 Dec8Quantity', 'Prescription 2No P on itDated 14 Dec']); /* its name, the day on it, and the quantity */
    await issues();
    expect(which()).toEqual(['Closed1*']);
    expect(iss('T1').textContent).toBe('Dr T115 DecNot uploadedDuplicate');
    expect(iss('T1').getAttribute('aria-label')).toBe('Dr T1. Not uploaded, Duplicate. 15 Dec. New. Open');
    expect(rows()).toEqual(['T1']); /* their own only */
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
    await issues();
    expect(rows()).toEqual(['T1']);
  });
  it('a BE’s issues start where something waits for them, and the other chip says when there is more', async () => {
    wide(400);
    const own = (name, over) => issue(name, { campaign: 'S7', employee: 'E9', role: 'rep', ...over });
    const ask = own('T2', { status: 'Waiting on employee', last_text: 'Which doctor?' });
    const items = [own('T1'), own('T3', { unread: 1, ...said(true) }), own('T4', said(false))];
    const at = (l) => be({ tickets: async () => ({ me: { employee: 'E9' }, items: l }) });
    const { unmount } = render(<TeamView api={at(items)} />);
    await issues();
    expect([which(), rows()]).toEqual([['Open1', 'Closed2*'], ['T3', 'T4']]); /* an answer not read yet */
    unmount();
    render(<TeamView api={at([...items, ask])} />);
    await issues();
    expect([which(), rows()]).toEqual([['Open2*', 'Closed21'], ['T2', 'T1']]); /* a question first; the new answer is a bubble on the other chip */
    expect(within(panel()).getByRole('img', { name: '1 new answer' }).className).toContain('bg-danger-fill'); /* not uploaded: red */
    closed();
    expect([which(), rows()]).toEqual([['Open21', 'Closed2*'], ['T3', 'T4']]);
    expect(within(panel()).getByRole('img', { name: '1 needs your reply' })).toBeTruthy();
  });
  it('a prescriptions survey of their own with nothing sent: the survey page’s own card, what happens to a photo, and the one way in', async () => {
    wide(400);
    const none = { ...mine, surveys: [{ ...mine.surveys[0], state: 'todo', submitted_on: null, answers: {} }] };
    render(<TeamView api={be({ getMyList: async () => none, tickets: async () => ({ me: { employee: 'E9' }, items: [] }) })} />);
    await ready();
    const card = await screen.findByRole('region', { name: 'Take a photo' });
    expect([...card.querySelectorAll('li')].map((n) => n.textContent)).toEqual(['Step 1: PhotoOne prescription per photo', 'Step 2: It’s readThe doctor and P are found', 'Step 3: You sendIt shows here, under its doctor']);
    expect(screen.getAllByRole('button', { name: 'Take photos' }).length).toBe(1); /* in the card only, not on top too */
    fireEvent.click(within(card).getByRole('button', { name: 'Take photos' }));
    expect(push).toHaveBeenLastCalledWith('/survey/S7');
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
      await issues();
      expect(which()).toEqual(['Open1*']);
      expect(iss('T1').textContent).toBe('Dr T115 DecSentDuplicate found');
      expect(stat().textContent).toContain('2of 10');
      after = true;
      await vi.advanceTimersByTimeAsync(21000);
      await vi.waitFor(() => expect(stat().textContent).toContain('3of 10'));
      expect([iss('T1').textContent, which()]).toEqual(['Dr T115 DecUploadedNot a duplicate', ['Closed1*']]); /* in the list too */
      expect(iss('T1').getAttribute('aria-label')).toMatch(/New/);
      seen = true;
      await vi.advanceTimersByTimeAsync(21000);
      await vi.waitFor(() => expect(iss('T1').getAttribute('aria-label')).not.toMatch(/New/));
    } finally {
      vi.useRealTimers();
    }
  });
});
