/* /service/approval — was the Plasmic page "ServiceApproval" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { DoctorServiceApproval } from '../../share/src/app/doctor-service/components/ServiceWorkspace';
import sty from './ServiceApproval.module.css';

export default function ServiceApprovalScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <DoctorServiceApproval
            className={sty.doctorServiceApproval}
            gqlEnvironment="ERP"
            gqlToken={getToken()}
            highValue={100000}
            midValue={25000}
            sampleData={false}
            title="Service approval"
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
