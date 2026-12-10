'use client';

import { cx } from '@/design-system';
import { ZoomPane } from '../swipe/ZoomPane';

/* ONE RENDERER PER QUESTION TYPE (the approval-layout artifact's second tab): how an answer is drawn when an approver
   reads it — photo, map, table, yes / no, choice, number, text. Layout only: each takes the answer already shaped.

     QPhoto   { src, alt, box: { x, y, w, h, label, tone }, caption }     box in % of the image; tone 'danger' | 'success'
     QMap     { distanceM, geofenceM, place }                              the pin, the place, its geofence, the distance
     QTable   { columns: [label], rows: [[cell]], badRows: [index] }      rows the AI read; bad rows in red
     QYesNo   { answer: 'Yes' | 'No', note: { tone, text } }               with the AI reading when it disagrees
     QChoice  { options: [label], answer: label | [label] }                single or multiple choice
     QNumber  { value, unit }
     QText    { value }
   QuestionBlock wraps any of them with "Q1 · the question"; QuestionView picks the renderer by q.type. */

/* dense: a row in a list (inside a swipe card) — the question small and grey, the answer under it, a hairline between */
export function QuestionBlock({ n, title, children, dense = false, className }) {
  return (
    <section className={cx('flex flex-col', dense ? 'gap-1 border-t border-line-subtle py-2 first:border-t-0 first:pt-0' : 'gap-1.5 rounded-xl border border-line bg-surface p-2.5', className)}>
      <h4 className={cx('[overflow-wrap:anywhere]', dense ? 'text-11 font-medium text-ds-muted' : 'text-13 font-bold text-heading')}>
        {n != null ? `Q${n} · ` : ''}
        {title}
      </h4>
      {children}
    </section>
  );
}

/* the photo answer, zoomable in place (+ / − on its side, pinch, double tap) */
export function QPhoto({ src, alt, box = null, caption, className, dense = false, height = dense ? 'h-36' : 'h-[170px]' }) {
  return (
    <figure className={cx('m-0 flex flex-col gap-1', className)}>
      <div className={cx('relative overflow-hidden rounded-lg bg-[#111]', height)}>
        <ZoomPane resetKey={src}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={alt || 'Photo'} draggable={false} className="absolute inset-0 size-full object-contain" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-12 text-white/70">Photo</span>
          )}
          {box ? (
            <span
              className={cx('absolute rounded border-2', box.tone === 'danger' ? 'border-danger-text' : 'border-success')}
              style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }}
            >
              {box.label ? (
                <span className={cx('absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 text-10 font-bold text-white', box.tone === 'danger' ? 'bg-danger' : 'bg-success')}>{box.label}</span>
              ) : null}
            </span>
          ) : null}
        </ZoomPane>
      </div>
      {caption ? <figcaption className="text-11 text-ds-muted">{caption}</figcaption> : null}
    </figure>
  );
}

const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
export function QMap({ distanceM = null, geofenceM = 100, place, className, dense = false }) {
  const inside = distanceM != null && distanceM <= geofenceM;
  /* the pin's place in the drawing: inside the circle, or off to the side by how far it is */
  const off = distanceM == null ? 0 : Math.min(40, (distanceM / Math.max(geofenceM, 1)) * 18);
  return (
    <div className={cx('relative overflow-hidden rounded-lg bg-[#e8efe6]', dense ? 'h-32' : 'h-[170px]', className)} role="img" aria-label={`${place || 'The place'}${distanceM != null ? `: the pin is ${km(distanceM)} away` : ''}`}>
      <svg viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden="true">
        <path d="M0 20 H100 M0 44 H100 M30 0 V60 M72 0 V60" stroke="#fff" strokeWidth="3" />
        <circle cx="50" cy="30" r="12" fill="rgba(37,99,235,.15)" stroke="#2563eb" strokeWidth=".6" strokeDasharray="2 1.4" />
        <rect x="47" y="27" width="6" height="6" rx="1" fill="#2563eb" />
        <g transform={`translate(${50 + off} ${30 - off / 3})`}>
          <path d="M0 -7 C-3 -7 -4 -4.5 -4 -3 C-4 0 0 4 0 4 C0 4 4 0 4 -3 C4 -4.5 3 -7 0 -7 Z" fill={inside ? '#16a34a' : '#e4141b'} />
          <circle cx="0" cy="-3.2" r="1.4" fill="#fff" />
        </g>
      </svg>
      <span className={cx('absolute bottom-2 left-2 rounded-full px-2 py-0.5 text-11 font-bold', inside ? 'bg-success-wash text-success' : 'bg-danger-wash text-danger-text')}>
        {distanceM == null ? 'No pin' : inside ? `Pin at the place · ${km(distanceM)}` : `Pin ${km(distanceM)} away`}
      </span>
      {place ? <span className="absolute right-2 top-2 rounded-full bg-white/85 px-2 py-0.5 text-11 font-semibold text-heading">{place}</span> : null}
    </div>
  );
}

export function QTable({ columns = [], rows = [], badRows = [], className }) {
  const bad = new Set(badRows);
  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-12 tabular-nums">
        {columns.length ? (
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={i} className={cx('whitespace-nowrap px-1.5 py-1 font-semibold text-ds-muted', i ? 'text-right' : 'text-left')}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className={bad.has(ri) ? 'bg-danger-wash font-bold text-danger-text' : ''}>
              {r.map((v, ci) => (
                <td key={ci} className={cx('whitespace-nowrap border-t border-line px-1.5 py-1', ci ? 'text-right' : 'text-left')}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Opt = ({ on, dense, children }) => (
  <span className={cx('rounded-full border', dense ? 'px-2 py-0.5 text-12' : 'px-3 py-1 text-13', on ? 'border-brand bg-brand font-semibold text-on-brand' : 'border-line text-ds-secondary')}>{children}</span>
);
export function QYesNo({ answer, note = null, dense = false }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1.5">
        {['Yes', 'No'].map((o) => (
          <Opt key={o} on={o === answer} dense={dense}>
            {o}
          </Opt>
        ))}
      </div>
      {note?.text ? <small className={cx('text-12', note.tone === 'danger' ? 'font-bold text-danger-text' : 'font-semibold text-success')}>{note.text}</small> : null}
    </div>
  );
}

export function QChoice({ options = [], answer, dense = false }) {
  const on = (o) => (Array.isArray(answer) ? answer.includes(o) : answer === o);
  return (
    <div className={cx('flex flex-wrap', dense ? 'gap-1' : 'gap-1.5')}>
      {options.map((o) => (
        <Opt key={o} on={on(o)} dense={dense}>
          {o}
        </Opt>
      ))}
    </div>
  );
}

export function QNumber({ value, unit, dense = false }) {
  return (
    <p className={cx('font-extrabold tracking-tight text-heading tabular-nums', dense ? 'text-18' : 'text-28')}>
      {value ?? '—'}
      {unit ? <span className="ml-1 text-14 font-semibold text-ds-muted">{unit}</span> : null}
    </p>
  );
}

export function QText({ value, dense = false }) {
  return <p className={cx('text-heading [overflow-wrap:anywhere]', dense ? 'text-13 font-medium' : 'text-14')}>{value || '—'}</p>;
}

export const QUESTION_TYPES = { photo: QPhoto, map: QMap, table: QTable, yesno: QYesNo, choice: QChoice, multi: QChoice, number: QNumber, text: QText };

/* one question, in its block, drawn by its type's renderer: q = { type, title, ...that renderer's props } */
export function QuestionView({ q, n, dense = false }) {
  const R = QUESTION_TYPES[q?.type] || QText;
  const { type, title, ...rest } = q || {};
  return (
    <QuestionBlock n={n} title={title} dense={dense}>
      <R {...rest} dense={dense} />
    </QuestionBlock>
  );
}
