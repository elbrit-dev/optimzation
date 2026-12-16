/* The page title as a switch (16 Dec 2026): "Primary ▾" opens a small menu to
   flip to Secondary (and back). Each is its own page; the menu goes there. */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import sty from './ReportScreen.module.css';

export const SALES_PAGES = [
  { href: '/primary', label: 'Primary', sub: 'Billing to stockists' },
  { href: '/secondary', label: 'Secondary', sub: 'Stockist sales & stock' },
];

export default function PageSwitch({ here, pages = SALES_PAGES }) {
  const router = useRouter();
  const [open, setOpen] = useState(null);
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
  const cur = pages.find((p) => p.href === here) || pages[0];
  return (
    <span className={sty.pageSwitch} ref={ref}>
      <button type="button" className={sty.pageBtn} aria-haspopup="menu" aria-expanded={!!open} onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setOpen((x) => (x ? null : { top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 232)) }));
      }}>
        {cur.label}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <span className={sty.pageMenu} role="menu" style={{ top: open.top, left: open.left }}>
          {pages.map((p) => (
            <button key={p.href} type="button" role="menuitemradio" aria-checked={p.href === cur.href} onClick={() => { setOpen(null); if (p.href !== cur.href) router.push(p.href); }}>
              <span>{p.label}</span>
              <small>{p.sub}</small>
              {p.href === cur.href && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
