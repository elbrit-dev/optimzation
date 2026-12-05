/* /expense/approval — was the Plasmic page "Expense" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { ClaimApprovals } from '../features/expense-claims';
import sty from './Expense.module.css';

export default function ExpenseScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <ClaimApprovals
            className={sty.claimApprovals}
            mode="auto"
            overviewRoleProfile="IT"
            token={getToken()}
            url={ERP_GRAPHQL_URL}
            variant="auto"
            verifiers={['sathish.admin@elbrit.org']}
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
