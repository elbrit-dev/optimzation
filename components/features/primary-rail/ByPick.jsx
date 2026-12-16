/* "All teams ▾" (16 Dec 2026, from PrimaryRail): the pill that flips a
   side-bar page between By team and By employee. Primary and Secondary. */

import { useEffect, useRef, useState } from 'react';
import sty from './PrimaryRail.module.css';

export const BY_MODES = [
  { id: 'team', label: 'By team', top: 'All teams' },
  { id: 'people', label: 'By employee', top: 'All employees' },
];
const MODES = BY_MODES;

/* "All teams ▾": a small pill; its menu flips By team / By employee. Picking
   the view you are in takes you back to its top. */
export default function ByPick({ mode, onMode, top, here }) {
  const [open, setOpen] = useState(null); // null shut, else where the menu sits
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(null); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(null); };
    const shut = () => setOpen(null);
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', shut, true);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', shut, true); };
  }, [open]);
  const m = MODES.find((x) => x.id === mode);
  const choose = (id) => {
    setOpen(null);
    if (id !== mode) onMode(id);
    else top?.onClick();
  };
  return (
    <span className={sty.byPick} ref={ref}>
      <button type="button" className={sty.byBtn} data-here={here ? '1' : '0'} aria-haspopup="menu" aria-expanded={!!open} onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setOpen((x) => (x ? null : { top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 248)) }));
      }}>
        {top ? top.label : m.label}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <span className={sty.byMenu} role="menu" style={{ top: open.top, left: open.left }}>
          {MODES.map((x) => (
            <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === mode} onClick={() => choose(x.id)}>
              <span>{x.label}</span>
              <small>{x.id === 'team' ? 'Team › HQ › Customer' : 'SM › RBM › ABM › BE'}</small>
              {x.id === mode && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
