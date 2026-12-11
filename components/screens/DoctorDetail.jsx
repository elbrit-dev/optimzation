/* /doctor-detail/[id] — was the Plasmic page "DoctorDetail" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import DoctorDetail from '../DoctorDetail';
import sty from './DoctorDetail.module.css';

export default function DoctorDetailScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <DoctorDetail
            className={sty.doctorDetail}
            doctor={router.query.id}
            // Same switch as /doctor-new: clinic saves on app-uat only.
            saveClinicsToErp={process.env.NEXT_PUBLIC_DOCTOR_CLINIC_SAVE === '1'}
            sampleData={false}
            token={getToken()}
            url={ERP_GRAPHQL_URL}
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
