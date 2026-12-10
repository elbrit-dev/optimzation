'use client';

import { cx } from '@/design-system';

/* 1 Dec 2026 · THE REASONS TO PICK FROM, IN GROUPS (data/reasons.js): From the AI · A question is wrong · General.
   Only these — nothing typed. The chips wrap; a picked one is red. value = { text, question }. */
export function ReasonPicker({ groups = [], value = null, onChange }) {
  const chip = (on) =>
    cx(
      'min-h-9 rounded-full border px-3 py-1 text-left text-12 font-semibold leading-snug',
      on ? 'border-danger-text bg-danger-wash text-danger-text' : 'border-line bg-surface text-heading hover:border-line-strong',
    );
  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => (
        <div key={g.key || g.label} role="group" aria-label={g.label} className="flex flex-col gap-1.5">
          <span className="text-10 font-bold uppercase tracking-wider text-ds-muted">{g.label}</span>
          <div className="flex flex-wrap gap-1.5">
            {g.reasons.map((r) => {
              const on = value?.text === r.text;
              return (
                <button key={r.text} type="button" aria-pressed={on} onClick={() => onChange?.({ text: r.text, question: r.question ?? null })} className={chip(on)}>
                  {r.n != null ? <span className="mr-1 text-ds-muted">Q{r.n}</span> : null}
                  {r.text}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
