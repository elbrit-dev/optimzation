/* /secondary/approval — was the Plasmic page "SecondaryApproval" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { SecondaryApproval } from '../../share/src/app/secondary-approval/components/SecondaryApproval';
import sty from './SecondaryApproval.module.css';

export default function SecondaryApprovalScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <SecondaryApproval
          className={sty.secondaryApproval}
          bottomGap="4rem"
          gqlEnvironment="ERP"
          gqlToken={getToken()}
          onBack={() => history.back()}
          title="Secondary approvals"
        />
      </AppShell>
    </PageRoot>
  );
}
