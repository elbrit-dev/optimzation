/* /service/entry — was the Plasmic page "ServiceEntry" (v100).

   15 Dec 2026 (the user): the same frame and drill layout as Service approval
   -- the report page header, then team › HQ › person in a side list; "to fix"
   (sent back) is what needs the MIS team. No month: every service. */

import { ReportScreen } from '../features/report-screen';
import { getToken } from '../../lib/erp/client';
import { DoctorServiceEntry } from '../../share/src/app/doctor-service/components/ServiceWorkspace';

const VIEWS = [
  {
    id: 'list',
    label: 'List',
    render: () => (
      <DoctorServiceEntry
        bare
        gqlEnvironment="ERP"
        gqlToken={getToken()}
        sampleData={false}
        title="Services"
      />
    ),
  },
];

export default function ServiceEntryScreen() {
  return <ReportScreen title="Services" views={VIEWS} month={false} compactOnScroll />;
}
