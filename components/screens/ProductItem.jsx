/* /product_item/[slug] — was the Plasmic page "Product item" (v100.0.1);
   remade 11 Dec 2026 as ProductDetail/ProductPage (the product list's Elbrit blue,
   the doctor detail page's compact layout). The slug is the item name. */

import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import ProductPage from '../ProductDetail/ProductPage';
import sty from './ProductItem.module.css';

export default function ProductItemScreen() {
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <div className={`all ${sty.freeBox}`}>
          <ProductPage />
        </div>
      </AppShell>
    </PageRoot>
  );
}
