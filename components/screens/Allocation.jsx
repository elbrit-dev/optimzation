/* /service/allocation — was the Plasmic page "Allocation" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { DoctorServiceAllocation } from '../../share/src/app/doctor-service/components/AllocationWorkspace';
import sty from './Allocation.module.css';

export default function AllocationScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.mainLayout}>
        <div className={`all ${sty.freeBox}`}>
          <DoctorServiceAllocation
            className={sty.doctorServiceAllocation}
            gqlEnvironment="ERP"
            gqlToken={getToken()}
            sampleData={false}
            title="Service allocation"
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
