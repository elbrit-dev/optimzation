/* Links Studio wrote as literal route patterns. "/product_item/[slug]" is a
   real dynamic route now, so it is pushed as pathname + query; the product
   page reads the product from localStorage "ItemData", not from the slug. */
export const PRODUCT_ITEM_ROUTE = { pathname: '/product_item/[slug]', query: { slug: '[slug]' } };
