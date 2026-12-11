/* /doctor-new — was the Plasmic page "Doctor new" (v100.2.0, UAT).

   The Doctors provider (sorted by name) feeds the new DoctorList, which reads
   the provider's rows through TableOperationsContext and draws its own top
   bar, letter bar, tiles and map. Studio's card loop, DataView and second
   provider on this page were display:none and are left out. */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import DataProviderViews from '../../share/src/app/datatable/components/DataProviderViews';
import DoctorList from '../DoctorList';
import DoctorListDownload from '../DoctorListDownload';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useLayoutData } from '../../lib/session/useSession';
import { useIsMobile } from '../../lib/useIsMobile';
import sty from './DoctorNew.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-table' },
];

function Doctors() {
  const router = useRouter();
  const me = useLayoutData();
  return (
    <DoctorList
      className={sty.doctorList}
      authToken={getToken()}
      cardClick="preview"
      cityField="city"
      clickable
      codeField="name"
      desktopColumns={0}
      detailLabel="Doctor detail"
      employee={me.employee}
      erpUrl={ERP_GRAPHQL_URL}
      hqField="territory"
      nameField="lead_name"
      onDoctorClick={(payload) => router.push(`/doctor-detail/${encodeURIComponent(payload?.doctor?.name ?? '')}`)}
      // The Add doctor wizard and Inactivate: off everywhere.
      saveToErp={false}
      // Saving a clinic or hospital (the popup's "Clinics & hospitals"): "1" on
      // app-uat (apphosting.yaml), "0" on live (apphosting.prod.yaml), unset
      // locally (demo). Written out in full so Next puts it in the page.
      saveClinicsToErp={process.env.NEXT_PUBLIC_DOCTOR_CLINIC_SAVE === "1"}
      showAddDoctor
      showAvatar
      showCategories
      showChips
      showCopyCode
      showLetterBar
      showMapView
      showSelect
      showTiles
      showTopBar
      skeletonCount={8}
      sortByName
      specialityField="custom_specialty__name"
      tagLabelField="department__name"
      tagsField="custom_role_profile"
    />
  );
}

export default function DoctorNewScreen() {
  const isMobile = useIsMobile();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox___3HS4J}`}>
          <DataProviderViews
            className={sty.elbritDataProviderViews}
            contentPadding="none"
            enableServerFilter
            enableServerPaging
            enableServerSearch
            enableServerSort
            headerActions={
              <DoctorListDownload className={sty.doctorListDownload} batchSize={2000} erpUrl={ERP_GRAPHQL_URL} fileName="Doctor List" label="Download" />
            }
            hideNativeFilterSort={false}
            hideProviderHeader
            infiniteScrollMargin="400px"
            keepInactiveMounted
            letterRailField={isMobile ? 'first_name' : undefined}
            letterRailViews={['cards']}
            loadMoreBottomGap="0rem"
            loadMoreMode="button"
            loadMorePlacement="sticky"
            loadMoreVariant="floating"
            loadTrigger="near-end"
            maxAutoBatches={20}
            overrides={{ token: getToken(), variables: { sortField: 'LEAD_NAME', sortDirection: 'ASC' } }}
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
            showSearch={isMobile}
            showViewSwitcher={false}
            skeletonCount={3}
            skeletonVariant="row"
            staleWhileRevalidate={false}
            viewSwitcherAlign="right"
            viewSwitcherPosition="header"
            views={VIEWS}
          >
            <Doctors />
          </DataProviderViews>
        </div>
      </AppShell>
    </PageRoot>
  );
}
