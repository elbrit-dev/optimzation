/* /doctor — was the Plasmic page "Doctor" (v100.0.1).

   Studio also mounted a second, hidden Doctors provider + card list on this
   page (display:none, fetching the same preset); it is left out. */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import DataProviderViews from '../../share/src/app/datatable/components/DataProviderViews';
import DataView from '../../share/src/app/datatable/components/DataView';
import { useDataCtx } from '../../share/src/lib/dataCtx';
import DoctorCard from '../DoctorCard';
import DoctorListDownload from '../DoctorListDownload';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useLayoutData } from '../../lib/session/useSession';
import { useIsMobile } from '../../lib/useIsMobile';
import sty from './Doctor.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-table' },
];

function DoctorCards() {
  const router = useRouter();
  const ctx = useDataCtx();
  const me = useLayoutData();
  const rows = ctx?.data?.main?.rawData;
  const list = !rows ? [] : Array.isArray(rows) ? rows : [rows];
  return (
    <div className={`all ${sty.freeBox__iyM1I}`}>
      {list.map((doctor, i) => (
        <div className={`all ${sty.freeBox__yVsJb}`} key={i}>
          <DoctorCard
            className={sty.doctorCard__dLpfU}
            addPobLabel="Add POB"
            authToken={getToken()}
            cardClick="preview"
            cityField="city"
            clickable
            codeField="name"
            data={doctor}
            detailLabel="Doctor detail"
            employee={me.employee}
            erpTarget="ERP"
            erpUrl={ERP_GRAPHQL_URL}
            hqField="territory"
            linkPobToDoctor={false}
            nameField="lead_name"
            onDoctorClick={(payload) => router.push(`/doctor-detail/${encodeURIComponent(payload?.doctor?.name ?? '')}`)}
            // The popup's "Clinics & hospitals": the same switch as /doctor-new.
            saveClinicsToErp={process.env.NEXT_PUBLIC_DOCTOR_CLINIC_SAVE === '1'}
            selected={false}
            showAddPob
            showAvatar
            showCategories
            showCopyCode
            specialityField="custom_specialty__name"
            tagLabelField="department__name"
            tagsField="custom_role_profile"
          />
        </div>
      ))}
    </div>
  );
}

export default function DoctorScreen() {
  const isMobile = useIsMobile();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox___5EKfL}`}>
          <DataProviderViews
            className={sty.elbritDataProviderViews}
            contentPadding="none"
            enableServerFilter
            enableServerPaging
            enableServerSearch
            enableServerSort
            headerActions={
              <DoctorListDownload
                className={sty.doctorListDownload}
                batchSize={2000}
                erpUrl={ERP_GRAPHQL_URL}
                fileName="Doctor List"
                label="Download"
              />
            }
            hideNativeFilterSort={false}
            hideProviderHeader={false}
            infiniteScrollMargin="400px"
            keepInactiveMounted
            letterRailField={isMobile ? 'first_name' : undefined}
            letterRailViews={['cards']}
            loadMoreBottomGap="0rem"
            loadMoreMode="scroll"
            loadMorePlacement="sticky"
            loadMoreVariant="floating"
            loadTrigger="near-end"
            maxAutoBatches={20}
            overrides={{ token: getToken() }}
            pageSize={20}
            pageSizeOptions={[10, 25, 50, 100, 200]}
            pageSizeVariable="first"
            pageStep={10}
            paginatorPosition="both"
            presetDataSource="Doctors"
            presetName="doc"
            recentSearchLimit={5}
            scrollDistancePerBatch={0}
            searchPlaceholder={isMobile ? 'Search Doctor...' : 'Search product or brand…'}
            serverSearchDebounceMs={400}
            serverSearchFields={['lead_name', 'name', 'custom_specialty', 'custom_category', 'city']}
            serverSearchMatchLimit={500}
            showLetterRail={false}
            showLoadMore={false}
            showPageSizeControl
            showRecentSearches
            showSearch
            showViewSwitcher={false}
            skeletonCount={3}
            skeletonVariant="row"
            staleWhileRevalidate={false}
            viewSwitcherAlign="right"
            viewSwitcherPosition="header"
            views={VIEWS}
          >
            <DoctorCards />
            <DataView className={sty.elbritDataView} viewId="cards">
              {null}
            </DataView>
          </DataProviderViews>
        </div>
      </AppShell>
    </PageRoot>
  );
}
