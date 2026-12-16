/* Primary — Cards view (14 Dec 2026; on the drill pieces 15 Dec 2026).

   Two ways down, picked on the first place in the path ("All teams ▾"):
     By team      Team › HQ › Customer › Bill › Items
     By employee  SM › RBM › ABM › BE › Customer › Bill  (people.js, 16 Dec 2026)
   read from the Sales report level by level as the signed-in person. Each
   person starts where their own data starts: a BE on their customers, an
   ABM / RBM on their part, everyone above at the top (startPath).

   The side bar, chips, search, cache and background reads are the drill
   pieces' (../drill); what is Primary's lives in levels.jsx (the
   rules per level) and cards.jsx (what a card shows). */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Drill, useDrill } from '../drill';
import { scopeOf, startPath } from './data';
import { peopleScope } from './people';
import { paceOf } from './format';
import { LEVELS, PEOPLE_LEVELS } from './levels';
import { ChipNote, DailyCard, ScopeCtx } from './cards';
import sty from './PrimaryRail.module.css';

const MODES = [
  { id: 'team', label: 'By team', top: 'All teams' },
  { id: 'people', label: 'By employee', top: 'All employees' },
];
const KEEP = 'pr.by';
const peopleStart = (root) => root?.start || [];

export default function PrimaryRail({ range, onError }) {
  const [mode, setMode] = useState('team');
  useEffect(() => { try { if (localStorage.getItem(KEEP) === 'people') setMode('people'); } catch { /* team */ } }, []);
  const pick = useCallback((m) => {
    setMode(m);
    try { localStorage.setItem(KEEP, m); } catch { /* not kept */ }
  }, []);
  return <RailView key={mode} mode={mode} onMode={pick} range={range} onError={onError} />;
}

function RailView({ mode, onMode, range, onError }) {
  const [from, to] = range;
  const people = mode === 'people';
  const m = MODES.find((x) => x.id === mode);
  const env = useMemo(() => ({ from, to, range: [from, to], pace: paceOf(from, to), people }), [from, to, people]);
  const drill = useDrill({
    levels: people ? PEOPLE_LEVELS : LEVELS,
    env,
    envKey: `${mode}|${from}|${to}`,
    start: people ? peopleStart : startPath,
    rootLabel: m.top,
    cacheTag: people ? 'pr4p' : 'pr4',
    onError,
  });
  const toScope = useCallback((path) => (people ? peopleScope(env, path) : scopeOf(path)), [people, env]);
  const lead = useCallback((top, here) => <ByPick mode={mode} onMode={onMode} top={top} here={here} />, [mode, onMode]);
  return (
    <ScopeCtx.Provider value={toScope}>
      <Drill value={drill} railKey="pr.rail" errorText="Could not load Primary" onError={onError}>
        <Drill.Path>
          <Drill.RailToggle />
          <Drill.Crumbs lead={lead} />
          <Drill.Refresh />
        </Drill.Path>
        <Drill.Body>
          <Drill.Rail />
          <Drill.Main>
            <Drill.Mini />
            <Drill.Summary />
            <DailyCard />
            <Drill.Chips />
            <ChipNote />
            <Drill.Search />
            <Drill.List />
          </Drill.Main>
        </Drill.Body>
      </Drill>
    </ScopeCtx.Provider>
  );
}

/* "All teams ▾": a small pill; its menu flips By team / By employee. Picking
   the view you are in takes you back to its top. */
function ByPick({ mode, onMode, top, here }) {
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
