/* /claims — was the Plasmic page "Claim" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { ClaimReport } from '../features/expense-claims';
import sty from './Claim.module.css';

export default function ClaimScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <ClaimReport
            className={sty.claimReport}
            historyPath="/profile"
            homePath="/"
            newClaim={false}
            onBack={() => router.push('/')}
            onOpenHistory={() => router.push('/profile')}
            token={getToken()}
            url={ERP_GRAPHQL_URL}
            viewport="auto"
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
