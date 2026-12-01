'use client';

import { cx } from '@/design-system';
import { QTable } from './questions/QuestionViews';

/* WHAT THE AI READ — from a file (a prescription, a bill, a stock statement) or a map answer: the AI's verdict, each
   detail it read (a wrong one in red, with why), the lines it read as a table (bad rows in red) and the lines it
   took out. Layout only: the read comes in already shaped.

     read = {
       title,                                   e.g. 'Prescription photo' (what was read)
       verdict: { tone: 'success' | 'danger' | 'warning', text },
       fields:  [{ label, value, tone, why }],  tone 'danger' marks it wrong
       table:   { columns, rows, badRows, caption },
       removed: [text],                         lines taken out (not Elbrit products …), struck through
     } */
const TONE = {
  success: 'bg-success-wash text-success',
  danger: 'bg-danger-wash text-danger-text',
  warning: 'bg-warning-wash text-warning-text',
};

/* dense: inside a swipe card — no outer box, hairline rows, tighter spacing */
export function AIRead({ read, dense = false, className }) {
  if (!read) return null;
  const v = read.verdict;
  return (
    <section
      aria-label={`What the AI read${read.title ? ` · ${read.title}` : ''}`}
      className={cx('flex flex-col', dense ? 'gap-1.5' : 'gap-2.5 rounded-lg border border-line-subtle p-3', className)}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">AI read{read.title ? ` · ${read.title}` : ''}</span>
        {v ? <span className={cx('rounded-full px-2 py-0.5 text-11 font-bold', TONE[v.tone] || TONE.success)}>{v.text}</span> : null}
      </header>
      {read.fields?.length ? (
        <dl className={cx('flex flex-col overflow-hidden text-12', !dense && 'rounded-md border border-line-subtle')}>
          {read.fields.map((f, i) => (
            <div key={f.label} className={cx('flex flex-col gap-0.5 py-1.5', dense ? 'px-1.5' : 'px-2.5', i && 'border-t border-line-subtle', f.tone === 'danger' && 'rounded-md bg-danger-wash')}>
              <div className="flex justify-between gap-3">
                <dt className="text-ds-secondary">{f.label}</dt>
                <dd className={cx('m-0 text-right font-semibold', f.tone === 'danger' ? 'text-danger-text' : 'text-heading')}>
                  {f.value}
                  {f.tone === 'danger' ? ' ✕' : f.tone === 'success' ? ' ✓' : ''}
                </dd>
              </div>
              {f.why ? <span className={cx('text-11', f.tone === 'danger' ? 'text-danger-text' : 'text-ds-muted')}>{f.why}</span> : null}
            </div>
          ))}
        </dl>
      ) : null}
      {read.table?.rows?.length ? (
        <div className="flex flex-col gap-1">
          {read.table.caption ? <span className="text-11 font-semibold text-ds-secondary">{read.table.caption}</span> : null}
          <div className={dense ? '' : 'rounded-md border border-line-subtle'}>
            <QTable columns={read.table.columns} rows={read.table.rows} badRows={read.table.badRows} />
          </div>
        </div>
      ) : null}
      {read.removed?.length ? (
        <div className="flex flex-col gap-1">
          <span className="text-11 font-semibold text-ds-secondary">Taken out · not Elbrit products</span>
          <div className="flex flex-wrap gap-1">
            {read.removed.map((r) => (
              <span key={r} className="rounded-full bg-sunken px-2 py-0.5 text-11 text-ds-secondary line-through">
                {r}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
