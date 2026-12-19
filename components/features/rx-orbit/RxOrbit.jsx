/* RxOrbit in the app (19 Dec 2026): the ERP's /rxorbit doctor capture,
   for RBM and above, on their own team only -- how many of their team's
   doctors are done (clinic on the map + visiting card), how many are left,
   person by person. No map, no RxPulse / RxRescue: the progress only.
   Drill: me › the people under me › … › a person's doctors. */

import { Drill, useDrill } from '../drill';
import { LEVELS } from './levels';
import { RxHelp } from './peeks';

const start = () => [];

export default function RxOrbit({ onError }) {
  const drill = useDrill({
    levels: LEVELS,
    env: null,
    start,
    rootLabel: 'My team',
    cacheTag: 'rx1',
    prefetch: 2,
    onError,
  });
  return (
    <Drill value={drill} railKey="rx.rail" errorText="Could not load" onError={onError}>
      <Drill.Path>
        <Drill.RailToggle />
        <Drill.Crumbs />
        <Drill.Refresh />
        <RxHelp />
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
  );
}
