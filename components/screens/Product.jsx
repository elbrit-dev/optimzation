/* /product — was the Plasmic page "Product" (v100.0.1).

   Items catalogue (DataProviderViews, preset "Items"): on a phone, letter
   groups of brand cards; on a desktop, a letter section of product cards per
   brand. A card opens the ProductStockSheet; its button goes on to the
   product page. Studio's bottom drawer (never opened: drawer.open was always
   false) and its unused "batch" query are left out. */

import { useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import DataProviderViews from '../../share/src/app/datatable/components/DataProviderViews';
import DataView from '../../share/src/app/datatable/components/DataView';
import DataTableNew from '../../share/src/app/datatable/components/DataTableNew';
import { useDataCtx } from '../../share/src/lib/dataCtx';
import CatalogLetterGroup from '../CatalogLetterGroup';
import CatalogLetterSection from '../CatalogLetterSection';
import ProductCard from '../ProductCard';
import ProductStockSheet from '../ProductStockSheet';
import { getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { PRODUCT_ITEM_ROUTE } from './routes';
import {
  ProductStockSheet_initialItemName,
  ProductStockSheet_items,
  ProductStockSheet_variant,
  loop_freeBox__f9You,
  loop_freeBox__vPmpJ,
} from './productData';
import sty from './Product.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-table' },
];

const asList = (v) => (!v ? [] : Array.isArray(v) ? v : [v]);

function remember(payload) {
  localStorage.setItem('ItemData', JSON.stringify(payload));
}

function Catalogue({ state, setState }) {
  const router = useRouter();
  const $ctx = useDataCtx();
  const isMobile = useIsMobile();
  const $state = state;
  const toggleSheet = () => setState((s) => ({ ...s, sheetVisible: !s.sheetVisible }));

  return (
    <div className={`all ${sty.freeBox__w5EsQ}`}>
      {asList(loop_freeBox__f9You({ $ctx })).map((group, i) => (
        <div className={`all ${sty.freeBox__f9You}`} key={i}>
          <CatalogLetterGroup
            className={sty.catalogLetterGroup}
            brandField="brand__name"
            cardWidth="340px"
            clickable
            data={group}
            lowStockThreshold={100}
            onCardClick={(payload) => {
              setState((s) => ({ ...s, data: payload }));
              remember(payload);
              toggleSheet();
            }}
            pinnedLetterClassName="bg-gray-50"
            showLetter
            showWarehouseChips={false}
            stickyLetter
            stickyOffset="7.3vh"
            totalStockField="total_stock"
            variantNameField="item_name"
            warehousesField="warehouses"
          />
        </div>
      ))}
      {asList(loop_freeBox__vPmpJ({ $ctx })).map((brand, i) => (
        <div className={`all ${sty.freeBox__vPmpJ}`} key={i}>
          <CatalogLetterSection className={sty.catalogLetterSection} letter={brand.letter} showLetter>
            <ProductCard
              className={sty.productCard}
              brandField="brand__name"
              clickable
              data={brand.items}
              onCardClick={(payload) => {
                setState((s) => ({ ...s, items: payload }));
                remember(payload);
                toggleSheet();
              }}
              onVariantChange={(payload) => setState((s) => ({ ...s, varient: payload }))}
              showBrandLine
              singleProduct={false}
              totalStockField="total_stock"
              variantNameField="item_name"
            />
          </CatalogLetterSection>
        </div>
      ))}
      <ProductStockSheet
        className={sty.productStockSheet}
        compositionField="whg_composition"
        compositionLabel="Composition"
        ctaBusyLabel="Opening…"
        ctaBusyMs={6000}
        ctaLabel="View full product page"
        ctaTarget="_self"
        desktopBreakpoint={1024}
        desktopHeight="min(80vh, 640px)"
        desktopWidth="58rem"
        expandableBatches
        hideZeroStockWarehouses={false}
        initialItemName={ProductStockSheet_initialItemName({ $state, isMobile })}
        items={ProductStockSheet_items({ $state, isMobile })}
        layout="auto"
        lowStockThreshold={50}
        onCtaClick={() => router.push(PRODUCT_ITEM_ROUTE)}
        onVisibleChange={(visible) => setState((s) => ({ ...s, sheetVisible: visible }))}
        sheetHeight={isMobile ? '90vh' : '85vh'}
        showComposition
        showCta
        showDivisions
        showPackage
        showPrices
        showStockBars
        stockLabel="Stock by warehouse"
        totalLabel="Total across warehouses"
        variant={ProductStockSheet_variant({ $state, isMobile })}
        variantNameField="item_name"
        visible={state.sheetVisible}
      />
    </div>
  );
}

export default function ProductScreen() {
  const isMobile = useIsMobile();
  // Studio's page state: data (phone card), items (desktop card), varient.
  const [state, setState] = useState({ items: [], varient: {}, data: {}, sheetVisible: undefined });
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox__f9RP}`}>
          <DataProviderViews
            className={sty.elbritDataProviderViews}
            contentPadding="default"
            enableServerFilter={false}
            enableServerPaging={false}
            enableServerSearch={false}
            enableServerSort={false}
            hideNativeFilterSort={false}
            hideProviderHeader={false}
            infiniteScrollMargin="400px"
            keepInactiveMounted
            letterRailField=""
            letterRailViews={['cards']}
            loadMoreBottomGap="4.5rem"
            loadMoreMode="button"
            loadMorePlacement="sticky"
            loadMoreVariant="floating"
            loadTrigger="near-end"
            maxAutoBatches={20}
            overrides={{ token: getToken() }}
            pageSize={25}
            pageSizeOptions={[10, 25, 50, 100, 200]}
            pageSizeVariable="first"
            paginatorPosition="both"
            presetDataSource="Items"
            presetName="Item"
            recentSearchLimit={5}
            scrollDistancePerBatch={0}
            searchPlaceholder="Search product or brand…"
            serverSearchDebounceMs={400}
            serverSearchMatchLimit={500}
            showLetterRail={isMobile}
            showLoadMore
            showPageSizeControl
            showRecentSearches
            showSearch
            showViewSwitcher
            skeletonCount={3}
            skeletonVariant="card"
            staleWhileRevalidate={false}
            viewSwitcherAlign="right"
            viewSwitcherPosition="header"
            views={VIEWS}
          >
            <DataView className={sty.elbritDataView__l9UZg} keepMounted viewId="cards">
              <Catalogue state={state} setState={setState} />
            </DataView>
            <DataView className={sty.elbritDataView__zgLy0} viewId="table">
              <DataTableNew className={sty.elbritDataTable} tableName="table" />
            </DataView>
          </DataProviderViews>
        </div>
      </AppShell>
    </PageRoot>
  );
}
