/* /rxorbit — the team's doctor capture (19 Dec 2026), opened from the
   "Doctor map & card" bar on the home page. RBM and above. */

import { ReportScreen } from '../features/report-screen';
import { RxOrbit } from '../features/rx-orbit';

const VIEWS = [{ id: 'team', label: 'Team', render: ({ onError }) => <RxOrbit onError={onError} /> }];

export default function RxOrbitScreen() {
  return <ReportScreen title="Doctor map & card" views={VIEWS} month={false} compactOnScroll />;
}
