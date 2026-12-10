/* /doctor-support/entry — was the Plasmic page "DoctorSupportEntry" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { DoctorSupportEntry } from '../../share/src/app/doctor-support/components/DoctorSupportEntry';
import sty from './DoctorSupportEntry.module.css';

export default function DoctorSupportEntryScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.mainLayout}>
        <DoctorSupportEntry
          className={sty.doctorSupportEntry}
          bottomGap="4rem"
          gqlEnvironment="ERP"
          gqlToken={getToken()}
          onBack={() => history.back()}
          title="Support Entry"
        />
      </AppShell>
    </PageRoot>
  );
}
