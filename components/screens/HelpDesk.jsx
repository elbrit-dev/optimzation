/* /help-desk — was the Plasmic page "HelpDesk" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { HelpSupport } from '../features/help-support';
import sty from './HelpDesk.module.css';

export default function HelpDeskScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <HelpSupport className={sty.helpSupport} token={getToken()} url={ERP_GRAPHQL_URL} />
        </div>
      </AppShell>
    </PageRoot>
  );
}
