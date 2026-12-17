import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { RxTable } from '../components/RxTable';
import { rxDayAhead, rxDayRow, rxDayWords } from '../components/RxDay';

/* 17 Dec 2026 · the date on a prescription: the app's own calendar, and never a day that hasn't come */
function Row({ start, spy, today = '2026-12-17' }) {
  const [iso, setIso] = useState(start);
  return (
    <RxTable
      rows={[
        rxDayRow({
          iso,
          today,
          onChange: (d) => {
            spy(d);
            setIso(d);
          },
        }),
      ]}
    />
  );
}
const open = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^Date on the prescription/ }));
  await screen.findByRole('button', { name: /Choose another month/ });
};
const day = (name) => screen.getByRole('button', { name });

describe('the date on a prescription', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the date in words and takes a day already past', async () => {
    const spy = vi.fn();
    render(<Row start="2026-12-10" spy={spy} />);
    expect(screen.getByText('10 Dec 2026')).toBeTruthy();
    await open();
    expect(day('10 December 2026').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(day('3 December 2026'));
    expect(spy).toHaveBeenCalledWith('2026-12-03');
    await waitFor(() => expect(screen.getByText('3 Dec 2026')).toBeTruthy());
  });

  it('a day to come, the month after and the year after cannot be picked', async () => {
    const spy = vi.fn();
    render(<Row start="" spy={spy} today="2026-11-17" />);
    await open();
    expect(day('17 November 2026').disabled).toBe(false);
    expect(day('18 November 2026').disabled).toBe(true);
    expect(day('The month after').disabled).toBe(true);
    fireEvent.click(day('18 November 2026'));
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(day(/Choose another month/));
    expect(day('December 2026').disabled).toBe(true);
    expect(day('The year after').disabled).toBe(true);
    fireEvent.click(day('The year before'));
    fireEvent.click(day('December 2025'));
    expect(day('31 December 2025').disabled).toBe(false);
    expect(day('The month after').disabled).toBe(false);
  });

  it('a date that has not come (picked before, or misread) is marked, and the calendar opens on today', async () => {
    const spy = vi.fn();
    render(<Row start="2028-10-31" spy={spy} />);
    expect(screen.getByText(/hasn’t come yet/)).toBeTruthy();
    await open();
    fireEvent.click(day('Today'));
    expect(spy).toHaveBeenCalledWith('2026-12-17');
    await waitFor(() => expect(screen.queryByText(/hasn’t come yet/)).toBeNull());
  });

  it('Clear leaves no date', async () => {
    const spy = vi.fn();
    render(<Row start="2026-12-10" spy={spy} />);
    await open();
    fireEvent.click(day('Clear'));
    expect(spy).toHaveBeenCalledWith('');
    await waitFor(() => expect(screen.getByText('No date')).toBeTruthy());
  });

  it('words', () => {
    expect(rxDayWords('2026-02-05')).toBe('5 Feb 2026');
    expect(rxDayWords('')).toBe('');
    expect(rxDayAhead('2026-12-18', '2026-12-17')).toBe(true);
    expect(rxDayAhead('2026-12-17', '2026-12-17')).toBe(false);
  });
});
