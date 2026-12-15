/* Primary — Cards view (14 Dec 2026; on the drill pieces 15 Dec 2026).

   Team › HQ › Customer › Bill › Items, read from the Sales report level by
   level as the signed-in person. Each person starts where their own data
   starts: a BE (one HQ) on their customers, an ABM / RBM (one team) on its
   HQs, everyone above on all teams (startPath).

   The side bar, chips, search, cache and background reads are the drill
   pieces' (../drill); what is Primary's lives in levels.jsx (the
   rules per level) and cards.jsx (what a card shows). */

import { useMemo } from 'react';
import { Drill, useDrill } from '../drill';
import { startPath } from './data';
import { paceOf } from './format';
import { LEVELS } from './levels';
import { ChipNote, DailyCard, Glossary } from './cards';

export default function PrimaryRail({ range, onError }) {
  const [from, to] = range;
  const env = useMemo(() => ({ from, to, range: [from, to], pace: paceOf(from, to) }), [from, to]);
  const drill = useDrill({
    levels: LEVELS,
    env,
    envKey: `${from}|${to}`,
    start: startPath,
    rootLabel: 'All teams',
    cacheTag: 'pr4',
    onError,
  });
  return (
    <Drill value={drill} railKey="pr.rail" errorText="Could not load Primary" onError={onError}>
      <Drill.Path>
        <Drill.RailToggle />
        <Drill.Crumbs after={<Glossary />} />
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
  );
}
