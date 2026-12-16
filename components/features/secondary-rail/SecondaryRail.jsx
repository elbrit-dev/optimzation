/* Secondary — Cards view (16 Dec 2026): Primary's side-bar layout on the
   SECONDARY report, read level by level as the signed-in person; each
   person starts where their own data starts. Two ways down, picked on the
   first place in the path ("All teams ▾"):
     By team      Team › HQ › Customer › Item
     By employee  SM › RBM › ABM › BE › Customer › Item  (primary-rail/people.js) */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Drill, useDrill } from '../drill';
import { useOwnStockists } from '../own-stockists';
import { BY_MODES, ByPick, SecGlossary } from '../primary-rail';
import { peopleScope } from '../primary-rail/people';
import { SEC_SRC, scopeOf, startPath } from './data';
import { LEVELS, PEOPLE_LEVELS } from './levels';
import { MineCtx, ScopeCtx } from './cards';

const KEEP = 'sr.by';
const peopleStart = (root) => root?.start || [];

export default function SecondaryRail({ range, onError }) {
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
  const m = BY_MODES.find((x) => x.id === mode);
  // pace: the people reads compare with the month before (not live: secondary is monthly)
  const env = useMemo(() => ({ from, to, range: [from, to], people, src: SEC_SRC, pace: { live: false } }), [from, to, people]);
  const isMine = useOwnStockists();
  const drill = useDrill({
    levels: people ? PEOPLE_LEVELS : LEVELS,
    env,
    envKey: `${mode}|${from}|${to}`,
    start: people ? peopleStart : startPath,
    rootLabel: m.top,
    cacheTag: people ? 'sr1p' : 'sr1',
    onError,
  });
  const toScope = useCallback((path) => (people ? peopleScope(env, path) : scopeOf(path)), [people, env]);
  const lead = useCallback((top, here) => <ByPick mode={mode} onMode={onMode} top={top} here={here} />, [mode, onMode]);
  return (
    <MineCtx.Provider value={isMine}>
      <ScopeCtx.Provider value={toScope}>
      <Drill value={drill} railKey="sr.rail" errorText="Could not load Secondary" onError={onError}>
        <Drill.Path>
          <Drill.RailToggle />
          <Drill.Crumbs lead={lead} />
          <Drill.Refresh />
          <SecGlossary />
        </Drill.Path>
        <Drill.Body>
          <Drill.Rail />
          <Drill.Main>
            <Drill.Mini />
            <Drill.Summary />
            <Drill.Chips />
            <Drill.Search />
            <Drill.List />
          </Drill.Main>
        </Drill.Body>
      </Drill>
      </ScopeCtx.Provider>
    </MineCtx.Provider>
  );
}
