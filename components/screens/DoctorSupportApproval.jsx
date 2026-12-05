/* /doctor-support/approval — was the Plasmic page "DoctorSupportApproval" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { DoctorSupportApproval } from '../../share/src/app/doctor-support/components/DoctorSupportApproval';
import sty from './DoctorSupportApproval.module.css';

export default function DoctorSupportApprovalScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <DoctorSupportApproval
          className={sty.doctorSupportApproval}
          bottomGap="4rem"
          gqlEnvironment="ERP"
          gqlToken={getToken()}
          onBack={() => history.back()}
          title="Support Approval"
        />
      </AppShell>
    </PageRoot>
  );
}
