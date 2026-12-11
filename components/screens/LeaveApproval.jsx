/* /leave/approval — was the Plasmic page "LeaveApproval" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { LeaveApproval } from '../../share/src/app/leave-approval/components/LeaveApproval';
import sty from './LeaveApproval.module.css';

export default function LeaveApprovalScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <LeaveApproval
          className={sty.leaveApproval}
          bottomGap="4rem"
          gqlEnvironment="ERP"
          gqlToken={getToken()}
          title="Leave approvals"
        />
      </AppShell>
    </PageRoot>
  );
}
