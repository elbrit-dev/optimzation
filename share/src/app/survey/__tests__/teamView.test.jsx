import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TeamView } from '../components/TeamView';

/* 15 Dec 2026 · the tree is the people each survey was sent to (one tree per survey), and the numbers are against the
   target: 7 reps x 10 = 70 (made-up people) */
const P = (id, name, up, rep) => ({ id, name, designation: '', tier: rep ? 'BE' : 'ABM', hq: 'HQ-Town', reports_to: up, rep: rep ? 1 : 0 });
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
      ? { me: opd.me, surveys: [{ campaign: 'S2', title: 'Feedback', status: 'Closed', due_date: '2026-12-01', rx: null }, { campaign: 'S1', title: 'OPD', status: 'Active', due_date: '2099-12-19', rx }] }
      : campaign === 'S1'
        ? opd
        : other,
  ),
  tickets: vi.fn(async () => ({ items: [], counts: {} })),
};

describe('the team view', () => {
  it('opens on the live survey: its own tree, and 6 of the 70 needed', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(<TeamView api={api} />);
    const tree = (await screen.findAllByRole('tree'))[0];
    const names = within(tree).getAllByRole('treeitem').map((n) => n.getAttribute('data-node'));
    expect(names).toEqual(['RBM', 'AB1', 'B1', 'B2', 'B3', 'AB2', 'B4', 'B5', 'B6', 'B7']);
    expect(screen.getAllByText('7 reps · 3 managers').length).toBeGreaterThan(0);
    expect(screen.getAllByText('6 of 70 prescriptions').length).toBeGreaterThan(0);
    expect(screen.getAllByText('0 of 7').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('9%');
    expect(within(tree).queryByText('Gita')).toBeNull();
  });
  it('says "Your team" only when the reps are theirs, and counts their issues for head office too', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const mk = (mine) => ({
      team: async ({ action }) => (action === 'surveys' ? { me: opd.me, surveys: [{ campaign: 'S1', title: 'OPD', status: 'Active', due_date: '2099-12-19', rx, reps: 7, mine }] } : opd),
      tickets: async () => ({ items: [{ name: 'T1', campaign: 'S1', employee: 'B1', role: 'center', status: 'Open' }, { name: 'T2', campaign: 'S1', employee: 'X9', role: 'center', status: 'Open' }], counts: {} }),
    });
    const a = render(<TeamView api={mk(0)} />);
    expect(await screen.findByText('Everyone on this survey · 7 reps · 3 managers')).toBeTruthy();
    expect(screen.queryByText('Your dashboard')).toBeNull();
    expect(await screen.findByText('1 in this survey')).toBeTruthy();
    expect(screen.getByText('Issues')).toBeTruthy();
    a.unmount();
    render(<TeamView api={mk(7)} />);
    expect(await screen.findByText('Your dashboard')).toBeTruthy();
    expect(await screen.findByText("Your team's issues")).toBeTruthy();
  });
  it('Still to finish: the managers only; a tap opens their reps in place, and the page stays where it is', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(<TeamView api={api} />);
    await screen.findAllByRole('tree');
    const board = screen.getByRole('region', { name: 'Your dashboard' });
    const divya = within(board).getByRole('button', { name: /^Divya/ });
    expect(divya.getAttribute('aria-expanded')).toBe('false');
    expect(within(board).queryByText('Rep 1')).toBeNull();
    const at = () => screen.getAllByRole('treeitem', { selected: true }).map((n) => n.getAttribute('data-node')).join();
    const was = at();
    fireEvent.click(divya);
    expect(divya.getAttribute('aria-expanded')).toBe('true');
    expect(within(board).getByText('Rep 1')).toBeTruthy();
    expect(within(board).queryByText('Rep 4')).toBeNull();
    expect(within(board).getByText('Rep 1').closest('button')).toBeNull();
    expect(at()).toBe(was);
    fireEvent.click(divya);
    expect(within(board).queryByText('Rep 1')).toBeNull();
  });
  it('another survey shows its own people', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(<TeamView api={api} />);
    await screen.findAllByRole('tree');
    fireEvent.click(screen.getByRole('tab', { name: /Feedback/ }));
    const names = within(screen.getAllByRole('tree')[0]).getAllByRole('treeitem').map((n) => n.getAttribute('data-node'));
    expect(names).toEqual(['LEAD']);
  });
});
