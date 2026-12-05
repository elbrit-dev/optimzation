/* /report — was the Plasmic page "Report" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { SmartDataProvider } from '../../share/src/components/SmartDataTable/SmartDataProvider';
import { SmartDataTable } from '../../share/src/components/SmartDataTable/SmartDataTable';
import sty from './Report.module.css';

export default function ReportScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <SmartDataProvider config="Test - Report" overrides={{ api: { token: getToken() } }}>
            <SmartDataTable className={sty.elbritSmartDataTable} view="Stock Coverage" viewId="main" />
          </SmartDataProvider>
        </div>
      </AppShell>
    </PageRoot>
  );
}
