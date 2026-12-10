import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AddSubjectsSheet } from '../components/AddSubjectsSheet';

/* 1 Dec 2026 · before anything is typed the list suggests doctors: the rep's own, or their HQ's when none are mapped */
describe('Add doctors: suggestions before typing', () => {
  const survey = { campaign: 'SURV-1', studio: { on: 1 }, target: 'Doctor' };
  it('shows the HQ doctors and says why when none are mapped', async () => {
    const api = { getMySubjects: () => Promise.resolve({ suggest: 'hq', hq: 'HQ-Chennai', rows: [{ name: 'CRM-1', label: 'Dr A Kumar', code: '101', state: 'new', city: 'Chennai' }] }) };
    render(<AddSubjectsSheet open survey={survey} api={api} onClose={() => {}} onDone={() => {}} />);
    expect(await screen.findByText('Dr A Kumar')).toBeTruthy();
    expect(screen.getByText('Doctors in Chennai · none are mapped to you yet')).toBeTruthy();
  });
  it('says what to do when nothing can be suggested', async () => {
    const api = { getMySubjects: () => Promise.resolve({ suggest: 'mine', hq: '', rows: [] }) };
    render(<AddSubjectsSheet open survey={survey} api={api} onClose={() => {}} onDone={() => {}} />);
    expect(await screen.findByText('None are mapped to you yet. Search by name, code or city above.')).toBeTruthy();
  });
});
