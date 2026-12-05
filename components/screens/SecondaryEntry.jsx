/* /secondary/entry — was the Plasmic page "SecondaryEntry" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { SecondaryEntry } from '../../share/src/app/secondary-entry/components/SecondaryEntry';
import sty from './SecondaryEntry.module.css';

export default function SecondaryEntryScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.mainLayout}>
        <SecondaryEntry
          className={sty.secondaryEntry}
          bottomGap="4rem"
          gqlEnvironment="ERP"
          gqlToken={getToken()}
          onBack={() => history.back()}
          productsQueryId="Items"
          title="Secondary entry"
        />
      </AppShell>
    </PageRoot>
  );
}
