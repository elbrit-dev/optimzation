/* /service/approval — was the Plasmic page "ServiceApproval" (v100).

   15 Dec 2026 (the user): framed like Primary -- the report page header
   (back, title) and the drill layout full width under it, no box of its own,
   no second title. No month: the approval list is every open service. */

import { ReportScreen } from '../features/report-screen';
import { getToken } from '../../lib/erp/client';
import { DoctorServiceApproval } from '../../share/src/app/doctor-service/components/ServiceWorkspace';

const VIEWS = [
  {
    id: 'list',
    label: 'List',
    render: () => (
      <DoctorServiceApproval
        bare
        gqlEnvironment="ERP"
        gqlToken={getToken()}
        highValue={100000}
        midValue={25000}
        sampleData={false}
        title="Service approval"
      />
    ),
  },
];

export default function ServiceApprovalScreen() {
  return <ReportScreen title="Service approval" views={VIEWS} month={false} compactOnScroll />;
}
