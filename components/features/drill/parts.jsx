/* Drill layout -- the pieces a page builds its cards and summary from
   (15 Dec 2026). Same look on every drill-down page; what goes in them is the
   page's. All styles in Drill.module.css.

   Card      a list card: tap opens it in place (body)
   Fold      a row inside a card that opens to the level below
   SummaryPanel  the scope's own figures; Details opens `more`
   Progress  bar with an optional "where it should be" tick
   Status / Dot / Stat / Stats / Chevron / Callout / Notice / Skeleton / Retry / Muted
   useAsync  a lazy read for a row that opens (items of a bill, top products) */

import { useCallback, useEffect, useState } from 'react';
import { Peek } from './Peek';
import ui from './Drill.module.css';

const RED = '#dc2626', GREEN = '#16a34a';

export const Chevron = ({ open }) => (
  <svg className={ui.chev} data-open={open ? '1' : '0'} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
);
export const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);

/* `value` 0..1 (a share; below 0 turns red), `mark` 0..1 or null. */
/* `hit`: the bar has passed the mark -- drawn lit (Primary, 16 Dec 2026). */
export function Progress({ value, mark = null, markTitle = 'Where it should be today', thin = false, hit = false }) {
  const w = value == null ? 0 : Math.max(0, Math.min(1, value)) * 100;
  return (
    <span className={thin ? `${ui.track} ${ui.trackThin}` : ui.track}>
      <span className={ui.fill} style={{ width: `${w}%`, background: value != null && value < 0 ? RED : GREEN }} />
      {mark != null && <span className={hit ? `${ui.paceMark} ${ui.paceHit}` : ui.paceMark} style={{ left: `${mark * 100}%` }} title={markTitle} />}
    </span>
  );
}

/* `s` = { t: word, c: colour } */
export function Status({ s }) {
  if (!s) return null;
  return <span className={ui.status} style={{ color: s.c }}><span className={ui.dot} style={{ background: s.c }} />{s.t}</span>;
}
export const Dot = ({ s }) => (s ? <span className={ui.dot} style={{ background: s.c }} title={s.t} aria-label={s.t} /> : null);

export function Stat({ k, v, c, sub }) {
  return (
    <div className={ui.stat}>
      <span className={ui.statK}>{k}</span>
      <b className={ui.statV} style={c ? { color: c } : undefined}>{v}</b>
      {sub && <span className={ui.statSub}>{sub}</span>}
    </div>
  );
}
/* A row of boxes (`wide` = the detail grid's wider boxes). */
export function Stats({ items, wide = false }) {
  return <div className={wide ? ui.detailGrid : ui.stats}>{items.filter(Boolean).map((x) => <Stat key={x.k} {...x} />)}</div>;
}

export const Muted = ({ children }) => <p className={ui.muted}>{children}</p>;
export const Retry = ({ onClick, children = 'Could not load · Retry' }) => <button type="button" className={ui.retry} onClick={onClick}>{children}</button>;
export function Skeleton({ lines = 2 }) {
  return <div className={ui.lines}>{Array.from({ length: lines }, (_, i) => <span key={i} className={ui.skelLine} />)}</div>;
}

/* A note that takes you somewhere (amber), e.g. "5 teams = 38% of the gap". */
export function Callout({ title, sub, onClick }) {
  return (
    <button type="button" className={ui.callout} onClick={onClick}>
      <em>{title}</em>
      {sub && <span>{sub}</span>}
    </button>
  );
}
/* A red note in place of a summary ("Not billed"). */
export function Notice({ title, text }) {
  return <div className={ui.notice}><b>{title}</b>{text && <span>{text}</span>}</div>;
}

/* Name, its tags and its value on one line; `below` under it; `body` when
   open. No onToggle = a plain card that does not open. */
export function Card({ title, extra, tags, value, valueColor, open = false, onToggle, chevron = true, below, body, tone }) {
  const head = (
    <>
      <span className={ui.cardRow}>
        <span className={ui.cardName} title={typeof title === 'string' ? title : undefined}>{title}{extra}</span>
        <span className={ui.tags}>
          {tags}
          {value != null && <span className={ui.cardValue} style={valueColor ? { color: valueColor } : undefined}>{value}</span>}
          {onToggle && chevron && (chevron === 'more' ? <span className={ui.moreIcon}><Arrow /></span> : <Chevron open={open} />)}
        </span>
      </span>
      {below}
    </>
  );
  return (
    <article className={ui.card} data-open={open ? '1' : '0'} data-tone={tone || undefined}>
      {onToggle
        ? <button type="button" className={ui.cardHead} aria-expanded={open} onClick={onToggle}>{head}</button>
        : <div className={ui.cardHead}>{head}</div>}
      {open && body && <div className={ui.cardBody}>{body}</div>}
    </article>
  );
}

/* A row inside a card; opens to `body` (its own level) in place, or with
   chevron 'more' shows an arrow and `onToggle` opens a peek instead. */
export function Fold({ title, badge, value, valueColor, open = false, onToggle, chevron = true, below, body, tone }) {
  const top = (
    <span className={ui.childTop}>
      <span className={ui.childName} title={typeof title === 'string' ? title : undefined}>{title}</span>
      {badge}
      {value != null && <b className={ui.childValue} style={valueColor ? { color: valueColor } : undefined}>{value}</b>}
      {onToggle && chevron && (chevron === 'more' ? <span className={ui.moreIcon}><Arrow /></span> : <Chevron open={open} />)}
    </span>
  );
  if (!onToggle) {
    return <div className={ui.fold}><div className={ui.childRow} data-tone={tone || undefined}>{top}{below}</div></div>;
  }
  return (
    <div className={ui.fold} data-open={open ? '1' : '0'}>
      <button type="button" className={ui.childRow} data-tone={tone || undefined} aria-expanded={chevron === 'more' ? undefined : open} aria-haspopup={chevron === 'more' ? 'dialog' : undefined} onClick={onToggle}>{top}{below}</button>
      {open && chevron !== 'more' && <div className={ui.foldBody} data-drill="fold-body">{body}</div>}
    </div>
  );
}
export const FoldList = ({ children }) => <div className={ui.subList}>{children}</div>;

/* The scope's own panel. Stats and chart always show; the head (or the
   details icon at its top right) opens `more` in a Peek -- a sheet on a phone,
   a popup on a desktop (the user, 15 Dec 2026). */
export function SummaryPanel({ label, title, kicker, amount, amountColor, of, status, progress, line, aside, stats, chart, more }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={ui.summary} aria-label={label}>
      <button type="button" className={ui.sumHead} aria-haspopup="dialog" onClick={() => more && setOpen(true)}>
        <span className={ui.sumTop}>
          <span className={ui.sumFig}>
            <span className={ui.sumAmt} style={amountColor ? { color: amountColor } : undefined}>{amount}</span>
            {of && <span className={ui.sumOf}>{of}</span>}
          </span>
          <span className={ui.sumRight}>
            <Status s={status} />
            {more && <span className={ui.sumIcon} title="Details">{EXPAND}</span>}
          </span>
        </span>
        {progress}
        <span className={ui.sumLine}>{line}{aside}</span>
      </button>
      {stats && <Stats items={stats} />}
      {chart}
      {more && (
        <Peek open={open} onClose={() => setOpen(false)} kicker={kicker} title={title || label} tint={status?.c}
          pills={<><span className={ui.peekAmt} style={amountColor ? { color: amountColor } : undefined}>{amount}</span>{of && <span className={ui.sumOf}>{of}</span>}<Status s={status} /></>}>
          {progress}
          <span className={ui.sumLine}>{line}{aside}</span>
          {more}
        </Peek>
      )}
    </section>
  );
}
const EXPAND = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></svg>
);

/* A read that starts when the row mounts (i.e. opens). */
export function useAsync(fn) {
  const [st, setSt] = useState({ status: 'loading', data: null });
  const run = useCallback(() => {
    let alive = true;
    setSt({ status: 'loading', data: null });
    fn().then((data) => alive && setSt({ status: 'ready', data }), () => alive && setSt({ status: 'error', data: null }));
    return () => { alive = false; };
  }, [fn]);
  useEffect(run, [run]);
  return { ...st, retry: run };
}
