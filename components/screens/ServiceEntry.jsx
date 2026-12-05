/* /service/entry — was the Plasmic page "ServiceEntry" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { DoctorServiceEntry } from '../../share/src/app/doctor-service/components/ServiceWorkspace';
import sty from './ServiceEntry.module.css';

export default function ServiceEntryScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <DoctorServiceEntry
            className={sty.doctorServiceEntry}
            gqlEnvironment="ERP"
            gqlToken={getToken()}
            sampleData={false}
            title="Services"
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
