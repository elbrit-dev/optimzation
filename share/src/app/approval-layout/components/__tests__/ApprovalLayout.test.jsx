import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ApprovalLayout } from '../ApprovalLayout';
import { MOCK_EDIT_FIELDS, MOCK_LEVELS, MOCK_REASONS, MOCK_VIEWERS, buildMockItems } from '../../data/mockData';

function setup(extra = {}) {
  const calls = { approve: vi.fn(), edit: vi.fn(), reject: vi.fn() };
  const utils = render(
    <ApprovalLayout
      title="Approvals"
      items={buildMockItems()}
      levels={MOCK_LEVELS}
      viewers={MOCK_VIEWERS}
      reasons={MOCK_REASONS}
      editFields={MOCK_EDIT_FIELDS}
      undoMs={5000}
      onApprove={calls.approve}
      onEditApprove={calls.edit}
      onReject={calls.reject}
      {...extra}
    />,
  );
  return { ...utils, calls };
}

/* The row itself (not its quick Reject) for an item title. */
const row = (title) => screen.getAllByRole('button', { name: new RegExp(title) }).find((b) => !b.getAttribute('aria-label'));
const text = (el) => el.textContent.replace(/\s+/g, ' ');

const circles = () => screen.getByRole('tablist', { name: 'Teams' });
const chips = () => screen.getByRole('tablist', { name: 'Status' });

describe('ApprovalLayout', () => {
  afterEach(() => vi.useRealTimers());

  it('opens on what needs the viewer: progress, chips, circles and the first card', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Approvals' })).toBeTruthy();
    expect(text(screen.getByText(/Approving as/))).toContain('Sanjay R · CEO');
    expect(text(screen.getByRole('region', { name: 'Progress' }))).toContain('4 of 16 approved');
    expect(within(chips()).getByRole('tab', { name: /Need you · 7/ }).getAttribute('aria-selected')).toBe('true');
    expect(within(circles()).getByRole('tab', { name: 'Coimbatore, 3 need you' })).toBeTruthy();
    /* The busiest group opens by itself; its rows are listed. */
    expect(screen.getByRole('button', { name: 'Coimbatore, 3 need you' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Reject Amazon Business' })).toBeTruthy();
  });

  it('narrows everything to one circle, and back with All', () => {
    setup();
    fireEvent.click(within(circles()).getByRole('tab', { name: 'Madurai, 2 need you' }));
    expect(text(screen.getByRole('region', { name: 'Progress' }))).toContain('1 of 5 approved');
    expect(screen.queryByRole('button', { name: /Coimbatore/ })).toBeNull();
  });

  it('regroups By person from the All circle', async () => {
    setup();
    fireEvent.click(within(circles()).getByRole('tab', { name: /All teams/ }));
    const menu = await screen.findByRole('menuitemradio', { name: 'By person' });
    fireEvent.click(menu);
    expect(screen.getByRole('tablist', { name: 'Persons' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Venkat N, 2 need you' })).toBeTruthy();
  });

  it('filters by status chip', () => {
    setup();
    fireEvent.click(within(chips()).getByRole('tab', { name: /Approved · 4/ }));
    expect(screen.queryByRole('button', { name: /^Reject / })).toBeNull();
    expect(screen.getAllByText('Approved').length).toBeGreaterThan(0);
  });

  it('Approve from the sheet shows Undo, and sends only when the toast times out', async () => {
    const { calls } = setup();
    await screen.findByRole('region', { name: 'Approve' });
    fireEvent.click(row('Amazon Business'));
    const sheet = await screen.findByRole('dialog');
    vi.useFakeTimers();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve' }));
    expect(text(screen.getByRole('status'))).toContain('Approved');
    expect(calls.approve).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5000));
    expect(calls.approve).toHaveBeenCalledWith([1]);
    expect(text(screen.getByRole('region', { name: 'Progress' }))).toContain('5 of 16 approved');
  });

  it('Undo puts the item back and sends nothing', async () => {
    const { calls } = setup();
    await screen.findByRole('region', { name: 'Approve' });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: /^Approve all 3$/ }));
    expect(text(screen.getByRole('region', { name: 'Progress' }))).toContain('7 of 16 approved');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(text(screen.getByRole('region', { name: 'Progress' }))).toContain('4 of 16 approved');
    act(() => vi.advanceTimersByTime(6000));
    expect(calls.approve).not.toHaveBeenCalled();
  });

  it('quick Reject asks for a reason first, and the reason goes out with it', async () => {
    const { calls } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Reject Amazon Business' }));
    const sheet = await screen.findByRole('dialog');
    vi.useFakeTimers();
    const send = within(sheet).getByRole('button', { name: 'Reject' });
    expect(send.disabled).toBe(true);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Duplicate' }));
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    act(() => vi.advanceTimersByTime(5000));
    expect(calls.reject).toHaveBeenCalledWith(1, 'Duplicate');
  });

  it('Edit and approve sends the changed values', async () => {
    const { calls } = setup();
    fireEvent.click(row('Indian Oil'));
    const sheet = await screen.findByRole('dialog');
    vi.useFakeTimers();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit and approve' }));
    fireEvent.change(within(sheet).getByLabelText('Amount'), { target: { value: '1500' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save and approve' }));
    act(() => vi.advanceTimersByTime(5000));
    expect(calls.edit).toHaveBeenCalledWith(2, { amount: 1500 });
  });

  it('shows another level its own queue', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'View as another level' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Ravi K · Territory manager' }));
    expect(text(screen.getByText(/Approving as/))).toContain('Ravi K · Territory manager');
    expect(within(chips()).getByRole('tab', { name: /Need you · 1/ })).toBeTruthy();
  });

  it('with no bulk approve, the bar offers Review and no card has Approve all', async () => {
    setup({ bulk: false });
    expect(await screen.findByRole('button', { name: /Review 7/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Approve all/ })).toBeNull();
  });

  /* 1 Dec 2026 · List | Cards under the status chips: Cards is the swipe deck of what needs you */
  it('Cards: ✓ approves the front card with Undo; ✕ asks the reason, then rejects', async () => {
    const { calls } = setup();
    await screen.findByRole('region', { name: 'Approve' });
    fireEvent.click(screen.getByRole('tab', { name: 'Cards' }));
    expect(screen.getByText('Swipe right to approve, left to reject')).toBeTruthy();
    const first = screen.getByLabelText(/Right arrow approves/).getAttribute('aria-label');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    /* ✓ flies the card off like a swipe, then it is approved (with Undo) */
    act(() => vi.advanceTimersByTime(400));
    expect(text(screen.getByRole('status'))).toContain('Approved');
    act(() => vi.advanceTimersByTime(5000));
    expect(calls.approve).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/Right arrow approves/).getAttribute('aria-label')).not.toBe(first);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const reason = await screen.findByRole('button', { name: 'Duplicate' }, { timeout: 2000 });
    vi.useFakeTimers();
    fireEvent.click(reason);
    act(() => vi.advanceTimersByTime(5000));
    expect(calls.reject).toHaveBeenCalledWith(expect.anything(), 'Duplicate');
  });
});
