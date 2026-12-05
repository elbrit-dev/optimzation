/* /product_item/[slug] — was the Plasmic page "Product item" (v100.0.1).

   The product comes from localStorage "ItemData" (set by /product), not from
   the slug. Studio's page also carried an older layout (sliders, tabs, batch
   table, KPI and warehouse list) that was display:none everywhere, and the
   "batch" query that only fed it; both are left out. Visible: the header,
   the desktop layout and the phone layout with its Overview / Clinical /
   Market switch. */

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import VariantPills from '../ProductDetail/VariantPills';
import ProductHero from '../ProductDetail/ProductHero';
import SectionListCard from '../ProductDetail/SectionListCard';
import MechanismCard from '../ProductDetail/MechanismCard';
import DosageCard from '../ProductDetail/DosageCard';
import LabelClaimCard from '../ProductDetail/LabelClaimCard';
import CompetitorBrandsCard from '../ProductDetail/CompetitorBrandsCard';
import MarketSizeCard from '../ProductDetail/MarketSizeCard';
import DetailingAngleCard from '../ProductDetail/DetailingAngleCard';
import CompositionCard from '../ProductDetail/CompositionCard';
import { erpGql } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import * as D from './productItemData';
import sty from './ProductItem.module.css';

const ITEM_QUERY = "query MyQuery($value: String!) {\n  Items(\n    first: 10\n    filter: [{fieldname: \"item_name\", operator: LIKE, value: $value}, {fieldname: \"item_group\", value: \"Products\", operator: EQ}, {fieldname: \"disabled\", value: \"0\", operator: EQ}]\n  ) {\n    edges {\n      node {\n        item_name\n        name\n        item_code\n        fsl_packing\n        fsl_box\n        disabled\n        brand__name\n        custom_last_mrp\n        custom_last_ptr\n        custom_last_pts\n        custom_top_5_market_shares\n        custom_therapeutic_class\n        custom_product_urls {\n          product_url\n          description\n        }\n        custom_manufacturer__name\n        gst_hsn_code {\n          hsn_code\n        }\n        batch_number_series\n        create_new_batch\n        kly_key_cinical_benf\n        kly_dose\n        kly_patient_profile\n        kly_target_doc\n        kly_mechanism_table {\n          mechanism_type\n          content\n        }\n        kly_market_share_table {\n          mat_24\n          mat_25\n          company\n          brands\n        }\n        sales_uom__name\n        weight_uom__name\n        whg_composition\n        whg_advantages\n        whg_days_to_manufacture\n        whg_label_claim\n        whg_lead_time_to_manufacture\n        whg_market_size\n        whg_min_days_manufacture\n        whg_preferred_manufacturer__name\n        whg_standard_moq\n        asset_category__name\n        delivered_by_supplier\n        lead_time_days\n        quality_inspection_template__name\n        stock_uom__name\n        weight_per_unit\n        custom_current_tax__name\n      }\n    }\n  }\n}";

function itemBrandPattern() {
  try {
    return `${JSON.parse(localStorage.getItem('ItemData')).brand}%`;
  } catch {
    return null;
  }
}

/* $queries.item in Plasmic's shape. */
function useItemQuery() {
  const [data, setData] = useState();
  useEffect(() => {
    const value = itemBrandPattern();
    if (value == null) return;
    let live = true;
    erpGql(ITEM_QUERY, { value })
      .then((d) => live && setData(d))
      .catch((e) => console.error('Product item query failed:', e));
    return () => {
      live = false;
    };
  }, []);
  return data === undefined ? {} : { data: { response: { data } } };
}

const tryOr = (fn, fallback) => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof TypeError) return fallback;
    throw e;
  }
};

const SECTIONS = [
  ['Overview', 'text__vvaWv'],
  ['Clinical', 'text__gWYsK'],
  ['Market', 'text___2Cytx'],
];
const ACTIVE_SECTION = { color: '#1a73e8', borderBottom: '2px solid #1a73e8', paddingBottom: '4px' };

function ProductItemBody() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const itemQuery = useItemQuery();
  const [name, setName] = useState(() => D.state_name());
  const [selected, setSelected] = useState({ pdVariantPills: undefined, pdVariantPills3: undefined });
  const [title, setTitle] = useState('Overview');

  const $queries = { item: itemQuery };
  // Studio re-derived `item` whenever the query or the picked name changed.
  const item = useMemo(() => D.state_item({ $queries, $state: { name } }), [itemQuery, name]); // eslint-disable-line react-hooks/exhaustive-deps
  const $state = { name, item, title, ...selected };
  const args = { $state, $queries, isMobile };
  const pick = (which) => (value) => {
    setSelected((s) => ({ ...s, [which]: value }));
    setName(value);
  };
  const showSection = (section) => (isMobile ? title === section : true);

  return (
    <div className={`all ${sty.freeBox__mHSyk}`}>
      <div className={`all ${sty.freeBox__fJ5PL}`}>
        <div className={`all ${sty.freeBox__g5Hpx}`} onClick={() => router.push('/product')}>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" height="1em" className={`plasmic-default__svg all ${sty.svg}`} role="img">
            <path d="M5 12h14M5 12l6 6m-6-6l6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className={`all ${sty.freeBox__mbbf5}`}>
          <div className={`all __wab_text ${sty.text__i5TLo}`}>{tryOr(() => $state.name, 'Products')}</div>
          <div className={`all __wab_text ${sty.text__zP0Yp}`}>{tryOr(() => `Brand: ${$state.item.brand__name}`, 'Products')}</div>
        </div>
      </div>
      <Suspense fallback={<div className={`all ${sty.freeBox__bEdDq}`} />}>
        <div className={`all ${sty.freeBox__bEdDq}`}>
          {/* Desktop */}
          <div className={`all ${sty.freeBox__oyOuP}`}>
            <div className={`all ${sty.freeBox__dGQuJ}`}>
              <VariantPills className={sty.pdVariantPills} {...D.props_VariantPills_0(args)} onSelect={pick('pdVariantPills')} />
            </div>
            <ProductHero className={sty.pdProductHero__jOQu} {...D.props_ProductHero_0(args)} />
            <div className={`all ${sty.freeBox___4Qe4C}`}>
              <div className={`all ${sty.freeBox__m0ZRk}`}>
                <SectionListCard className={sty.pdSectionListCard__oqQcY} {...D.props_SectionListCard_0(args)} />
                <MechanismCard className={sty.pdMechanismCard__y29SC} {...D.props_MechanismCard_0(args)} />
                <div className={`all ${sty.freeBox__l1SmF}`}>
                  <DosageCard className={sty.pdDosageCard__boD4I} {...D.props_DosageCard_0(args)} />
                  <SectionListCard className={sty.pdSectionListCard___26N8N} {...D.props_SectionListCard_1(args)} />
                </div>
                <SectionListCard className={sty.pdSectionListCard__duPu7} {...D.props_SectionListCard_2(args)} />
                <LabelClaimCard className={sty.pdLabelClaimCard__mGtvJ} {...D.props_LabelClaimCard_0(args)} />
              </div>
              <div className={`all ${sty.freeBox__wsnWl}`}>
                <CompetitorBrandsCard className={sty.pdCompetitorBrandsCard___8Brjv} {...D.props_CompetitorBrandsCard_0(args)} />
                <MarketSizeCard className={sty.pdMarketSizeCard__oOm1S} {...D.props_MarketSizeCard_0(args)} />
                <DetailingAngleCard className={sty.pdDetailingAngleCard} {...D.props_DetailingAngleCard_0(args)} />
              </div>
            </div>
          </div>
          {/* Phone */}
          <div className={`all ${sty.freeBox__rCbM}`}>
            <div className={`all ${sty.freeBox__pJzdL}`}>
              <VariantPills className={sty.pdVariantPills3} {...D.props_VariantPills_1(args)} onSelect={pick('pdVariantPills3')} />
            </div>
            <ProductHero className={sty.pdProductHero__ph5BT} {...D.props_ProductHero_1(args)} />
            <div className={`all ${sty.freeBox___7JOev}`}>
              <div className={`all ${sty.freeBox__e4JVg}`}>
                {SECTIONS.map(([section, cls]) => (
                  <div
                    key={section}
                    className={`all __wab_text ${sty[cls]}`}
                    onClick={() => setTitle(section)}
                    style={title === section ? ACTIVE_SECTION : {}}
                  >
                    {section}
                  </div>
                ))}
              </div>
              {showSection('Overview') && (
                <div className={`all ${sty.freeBox__jsxbY}`}>
                  <CompositionCard className={sty.pdCompositionCard} {...D.props_CompositionCard_0(args)} />
                  <SectionListCard className={sty.pdSectionListCard___33Ap9} {...D.props_SectionListCard_3(args)} />
                  <LabelClaimCard className={sty.pdLabelClaimCard__jtlpo} {...D.props_LabelClaimCard_1(args)} />
                </div>
              )}
              {showSection('Clinical') && (
                <div className={`all ${sty.freeBox__ubvKl}`}>
                  <MechanismCard className={sty.pdMechanismCard__qt6Mk} {...D.props_MechanismCard_1(args)} />
                  <DosageCard className={sty.pdDosageCard__dV4N} {...D.props_DosageCard_1(args)} />
                  <SectionListCard className={sty.pdSectionListCard__ax3Hw} {...D.props_SectionListCard_4(args)} />
                  <SectionListCard className={sty.pdSectionListCard__fipCt} {...D.props_SectionListCard_5(args)} />
                </div>
              )}
              {showSection('Market') && (
                <div className={`all ${sty.freeBox__nYq7B}`}>
                  <MarketSizeCard className={sty.pdMarketSizeCard__ozump} {...D.props_MarketSizeCard_1(args)} />
                  <CompetitorBrandsCard className={sty.pdCompetitorBrandsCard__xqAtu} {...D.props_CompetitorBrandsCard_1(args)} />
                </div>
              )}
            </div>
          </div>
        </div>
      </Suspense>
    </div>
  );
}

export default function ProductItemScreen() {
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew}>
        <ProductItemBody />
      </AppShell>
    </PageRoot>
  );
}
