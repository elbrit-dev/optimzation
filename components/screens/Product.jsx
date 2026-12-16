/* /product — was the Plasmic page "Product" (v100.0.1); remade 11 Dec 2026.

   Items catalogue (DataProviderViews, preset "Items", its header hidden):
   ProductList draws the top bar, stock chips, Cards | Table switch and the
   brand cards (the Doctor list's layout in the Elbrit logo's navy). A card opens
   ProductPeek (the popup); its button goes on to the product page. */

import { useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import DataProviderViews from '../../share/src/app/datatable/components/DataProviderViews';
import DataView from '../../share/src/app/datatable/components/DataView';
import DataTableNew from '../../share/src/app/datatable/components/DataTableNew';
import ProductList from '../ProductList';
import ProductPeek from '../ProductPeek';
import { getToken } from '../../lib/erp/client';
import sty from './Product.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-table' },
];

function remember(payload) {
  localStorage.setItem('ItemData', JSON.stringify(payload));
}

export default function ProductScreen() {
  const router = useRouter();
  // The product in the popup, and whether the popup is open.
  const [peek, setPeek] = useState({ open: false, product: null });
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox__f9RP}`}>
          <DataProviderViews
            className={sty.elbritDataProviderViews}
            contentPadding="none"
            enableServerFilter={false}
            enableServerPaging={false}
            enableServerSearch={false}
            enableServerSort={false}
            hideNativeFilterSort={false}
            hideProviderHeader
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
            showLetterRail={false}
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
            <ProductList
              onOpen={(product) => setPeek({ open: true, product })}
            />
            <DataView className={sty.elbritDataView__zgLy0} viewId="table">
              <div className={sty.tableWrap}>
                <DataTableNew className={sty.elbritDataTable} tableName="table" />
              </div>
            </DataView>
          </DataProviderViews>
          <ProductPeek
            open={peek.open}
            product={peek.product}
            onOpenChange={(open) => setPeek((p) => ({ ...p, open }))}
            onOpenDetail={(item) => {
              // The product page reads the product from here (brand, row).
              remember(item);
              router.push(`/product_item/${encodeURIComponent(item?.row?.item_name ?? '')}`);
            }}
          />
        </div>
      </AppShell>
    </PageRoot>
  );
}
