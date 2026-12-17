/* /doctor — was the Plasmic page "Doctor" (v100.0.1).

   Studio also mounted a second, hidden Doctors provider + card list on this
   page (display:none, fetching the same preset); it is left out. */

import { useMemo } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import DataProviderViews from '../../share/src/app/datatable/components/DataProviderViews';
import DataView from '../../share/src/app/datatable/components/DataView';
import DoctorList from '../DoctorList';
import { useDoctorScope } from '../doctorScope';
import { hqClause, useDoctorHq } from '../doctorFilters';
import { statusClause, useDoctorStatus } from '../doctorStatus';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useLayoutData } from '../../lib/session/useSession';
import { useIsMobile } from '../../lib/useIsMobile';
import sty from './Doctor.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-table' },
];

/* The same cards as before, now through DoctorList with /doctor-new's header:
   search, Filter / Sort, sync, Download and Add doctor, then the speciality
   chips, List | Map and Select (inactivate); on a phone, the A–Z bar.
   Doctor.module.css (.doctorList .dl-grid) keeps the old card layout. */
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
      detailLabel="Doctor detail"
      employee={me.employee}
      erpUrl={ERP_GRAPHQL_URL}
      hqField="territory"
      nameField="lead_name"
      onDoctorClick={(payload) => router.push(`/doctor-detail/${encodeURIComponent(payload?.doctor?.name ?? '')}`)}
      // Inactivate (Select) writes a "Doctor Delete Request" per doctor, for approval,
      // only with NEXT_PUBLIC_DOCTOR_INACTIVATE_SAVE=1; otherwise "Demo – not saved".
      saveToErp={process.env.NEXT_PUBLIC_DOCTOR_INACTIVATE_SAVE === '1'}
      // The popup's "Clinics & hospitals": the same switch as /doctor-new.
      saveClinicsToErp={process.env.NEXT_PUBLIC_DOCTOR_CLINIC_SAVE === '1'}
      // Plan visit on the cards, the map and Select: the planner's own Doctor Visit plan.
      // Saves to ERP only with NEXT_PUBLIC_DOCTOR_PLAN_SAVE=1; otherwise "Demo – not saved".
      showPlanVisit
      me={me}
      savePlanToErp={process.env.NEXT_PUBLIC_DOCTOR_PLAN_SAVE === '1'}
      showAvatar
      showCategories
      showCopyCode
      showTopBar
      showSync
      showAddDoctor
      showChips
      showLetterBar
      showMapView
      showSelect
      // The Clinics & hospitals / Visiting card tiles on desktop as well.
      showTiles
      tilesOnDesktop
      skeletonCount={8}
      sortByName
      specialityField="custom_specialty__name"
      tagLabelField="department__name"
      tagsField="custom_role_profile"
    />
  );
}

export default function DoctorScreen() {
  const isMobile = useIsMobile();
  // The team side panel's pick (person, and To plan / Planned / Visited)
  // narrows the engine's reads too.
  const scope = useDoctorScope();
  const monthStatus = useDoctorStatus();
  // The Filters and sort panel's HQ tab (doctorFilters.js) too.
  const hqs = useDoctorHq();
  const engineClauses = useMemo(() => {
    const st = statusClause(monthStatus.status, monthStatus.sets);
    const hq = hqClause(hqs);
    const c = [...(scope?.clauses ?? []), ...(st ? [st] : []), ...(hq ? [hq] : [])];
    return c.length ? c : null;
  }, [scope, monthStatus.status, monthStatus.sets, hqs]);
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
            extraFilterClauses={engineClauses}
            hideNativeFilterSort={false}
            // DoctorList draws the header (its top bar) instead.
            hideProviderHeader
            infiniteScrollMargin="400px"
            keepInactiveMounted
            letterRailField={isMobile ? 'first_name' : undefined}
            letterRailViews={['cards']}
            loadMoreBottomGap="0rem"
            // DoctorList loads the next page itself as the reader scrolls.
            loadMoreMode="button"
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
            <Doctors />
            <DataView className={sty.elbritDataView} viewId="cards">
              {null}
            </DataView>
          </DataProviderViews>
        </div>
      </AppShell>
    </PageRoot>
  );
}
