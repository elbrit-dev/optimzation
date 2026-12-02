import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AIChecks, PhotoStrip, ReasonSheet, SwipeActions, SwipeDeck, ViewSwitch } from '../swipe/SwipeParts';
import { QuestionView, QMap } from '../questions/QuestionViews';
import { AIRead } from '../AIRead';
import { buildSurveyItems } from '../../data/sampleSurveys';
import { reasonGroupsFor } from '../../data/reasons';

/* 1 Dec 2026 · the swipe parts and the question renderers (the artifact's second tab), and what the AI read */

const item = (id, extra = {}) => ({
  id,
  type: { label: 'Type', icon: '℞', color: '#2563eb' },
  title: `Item ${id}`,
  subtitle: 'Where · by whom',
  score: { value: 41, low: true },
  checks: [
    { ok: true, text: 'Matches' },
    { ok: false, text: 'Does not match' },
  ],
  media: [
    { id: 'a', kind: 'photo', label: 'Photo' },
    { id: 'b', kind: 'map', label: 'Map', map: { distanceM: 3200, geofenceM: 100 } },
  ],
  questionCount: 4,
  ...extra,
});

describe('Swipe parts', () => {
  it('AIChecks says which passed and which failed', () => {
    render(<AIChecks checks={[{ ok: true, text: 'Matches' }, { ok: false, text: 'Does not match' }]} />);
    expect(screen.getByText('Passed:')).toBeTruthy();
    expect(screen.getByText('Failed:')).toBeTruthy();
  });

  it('PhotoStrip moves between the photo and the map; the AI score shows', () => {
    const onIndex = vi.fn();
    render(<PhotoStrip media={item(1).media} index={0} onIndex={onIndex} score={{ value: 41, low: true }} />);
    expect(screen.getAllByText('Photo').length).toBeGreaterThan(0);
    expect(screen.getByText('1/2')).toBeTruthy();
    expect(screen.getByText('AI 41%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(onIndex).toHaveBeenCalledWith(1);
  });

  it('SwipeDeck: right approves (after the card flies), left asks to reject; empty says all caught up', async () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const { rerender } = render(<SwipeDeck items={[item(1), item(2)]} onApprove={onApprove} onReject={onReject} />);
    const deck = screen.getByLabelText(/^Item 1\. Right arrow approves/);
    fireEvent.keyDown(deck, { key: 'ArrowLeft' });
    /* the card flies off first, then asks; with no one asking (no `holding`) it comes back */
    await waitFor(() => expect(onReject).toHaveBeenCalledWith(1));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.keyDown(deck, { key: 'ArrowRight' });
    await waitFor(() => expect(onApprove).toHaveBeenCalledWith(1));
    rerender(<SwipeDeck items={[]} onApprove={onApprove} onReject={onReject} empty={{ text: '3 approved · 1 rejected' }} />);
    expect(screen.getByText('All caught up')).toBeTruthy();
    expect(screen.getByText('3 approved · 1 rejected')).toBeTruthy();
  });

  it('SwipeActions: only ✕ and ✓ (Undo is in the toast)', () => {
    const onApprove = vi.fn();
    render(<SwipeActions onReject={() => {}} onApprove={onApprove} />);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onApprove).toHaveBeenCalled();
  });

  it('a photo zooms in place with + and −', () => {
    render(<PhotoStrip media={[{ id: 'a', kind: 'photo', label: 'Bill', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }]} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Zoom out' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByRole('button', { name: 'Fit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zoom out' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(screen.queryByRole('button', { name: 'Fit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Zoom out' }).disabled).toBe(true);
  });

  it('the front card shows all its details inside, to scroll', () => {
    render(<SwipeDeck items={[item(1)]} onApprove={() => {}} onReject={() => {}} renderDetail={(id) => <p>All the details of {id}</p>} />);
    expect(screen.getByText('All the details of 1')).toBeTruthy();
  });

  it('ViewSwitch says how to use each view', () => {
    const { rerender } = render(<ViewSwitch value="cards" onChange={() => {}} />);
    expect(screen.getByText('Swipe right to approve, left to reject')).toBeTruthy();
    rerender(<ViewSwitch value="list" onChange={() => {}} />);
    expect(screen.getByText('Tap one to open its card')).toBeTruthy();
  });

  it('ReasonSheet: a tap on a reason rejects with it', async () => {
    const onPick = vi.fn();
    render(<ReasonSheet open groups={[{ key: 'general', label: 'General', reasons: [{ text: 'Photo unclear' }, { text: 'Duplicate' }] }]} onPick={onPick} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));
    expect(onPick).toHaveBeenCalledWith('Duplicate', undefined);
  });
});

describe('Question renderers', () => {
  it('draws each type', () => {
    render(
      <>
        <QuestionView n={1} q={{ type: 'yesno', title: 'Brand on it?', answer: 'Yes', note: { tone: 'danger', text: 'AI read “No”' } }} />
        <QuestionView n={2} q={{ type: 'number', title: 'This week', value: 12 }} />
        <QuestionView n={3} q={{ type: 'choice', title: 'Age group', options: ['Under 30', 'Over 50'], answer: 'Over 50' }} />
        <QuestionView n={4} q={{ type: 'table', title: 'Stock', columns: ['Product', 'Close', 'ERP'], rows: [['A', 90, 50]], badRows: [0] }} />
        <QuestionView n={5} q={{ type: 'text', title: 'Timings', value: '10:00–13:00' }} />
      </>,
    );
    expect(screen.getByText('Q1 · Brand on it?')).toBeTruthy();
    expect(screen.getByText('AI read “No”')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('Over 50').className).toMatch(/bg-brand/);
    expect(screen.getByText('A').closest('tr').className).toMatch(/bg-danger-wash/);
    expect(screen.getByText('10:00–13:00')).toBeTruthy();
  });

  it('QMap says how far the pin is', () => {
    const { rerender } = render(<QMap distanceM={40} geofenceM={100} place="Clinic" />);
    expect(screen.getByText('Pin at the place · 40 m')).toBeTruthy();
    rerender(<QMap distanceM={3200} geofenceM={100} place="Clinic" />);
    expect(screen.getByText('Pin 3.2 km away')).toBeTruthy();
  });
});

describe('What the AI read', () => {
  it('shows the verdict, each field (a wrong one in red, with why), the lines and what was taken out', () => {
    const rx = buildSurveyItems().find((x) => x.id === 202);
    render(<AIRead read={rx.aiRead} />);
    expect(screen.getByText('No Elbrit product found')).toBeTruthy();
    expect(screen.getByText(/Not on the prescription/)).toBeTruthy();
    expect(screen.getByText('Tab Glyco-M 2').closest('tr').className).toMatch(/bg-danger-wash/);
  });
  it('the survey samples: prescriptions, doctor location and stock statements, each with photos or a map, a read and answers', () => {
    const all = buildSurveyItems();
    expect(new Set(all.map((x) => x.type.id))).toEqual(new Set(['rx', 'map', 'dist']));
    all.forEach((x) => {
      expect(x.media.length).toBeGreaterThan(0);
      expect(x.aiRead.verdict.text).toBeTruthy();
      expect(x.questions.length).toBe(x.questionCount);
    });
    expect(all.find((x) => x.id === 201).aiRead.removed).toEqual(['Tab Aspirin 75']);
  });
});

/* 1 Dec 2026 · why reject: the reasons come from the item — its failed AI checks, one per question, the general ones */
describe('Reject reasons per item', () => {
  it("a prescription gets the AI's failed checks, a reason per question and the general ones", () => {
    const rx = buildSurveyItems().find((x) => x.id === 202);
    const g = reasonGroupsFor(rx, ['Duplicate']);
    expect(g.map((x) => x.label)).toEqual(['From the AI', 'A question is wrong', 'General']);
    expect(g[0].reasons.map((r) => r.text)).toContain('Our brand not found; Glyco-M written instead');
    expect(g[1].reasons.map((r) => r.text)).toContain("Is our brand on the prescription? · answer doesn't match the photo");
    expect(g[1].reasons[2].text).toBe('Prescriptions with our brand this week · number looks wrong');
  });

  it('a distributor statement gets stock reasons, not prescription ones', () => {
    const st = buildSurveyItems().find((x) => x.id === 205);
    const texts = reasonGroupsFor(st, []).flatMap((x) => x.reasons.map((r) => r.text));
    expect(texts).toContain('Ortho-D3 closing 90, ERP shows 50');
    expect(texts).toContain("Stock read from the photo · figures don't match");
    expect(texts.some((t) => /prescription/i.test(t))).toBe(false);
  });

  it('a question reason says which question; there is no Other and nothing to type', async () => {
    const onPick = vi.fn();
    const rx = buildSurveyItems().find((x) => x.id === 201);
    render(<ReasonSheet open groups={reasonGroupsFor(rx, [])} onPick={onPick} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Patient age group · wrong option/ }));
    expect(onPick).toHaveBeenCalledWith('Patient age group · wrong option', { question: 'q4' });
    expect(screen.queryByRole('button', { name: 'Other…' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
