/* What the Plasmic "Product item" page (v100.0.1) computed for its visible
   cards and its state, copied verbatim from the export (props_<Component>_<n>
   is the n-th instance on the page, state_<path> a state variable's initial
   value). $queries.item.data.response.data is the GraphQL data of the item
   query in ProductItem.jsx. */

export function state_item({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return (() => {
    try {
      return (() => {
        const nodes = $queries.item.data.response.data.Items.edges.map(x => x.node);
        const q = ($state.name || "").trim();
        if (!q) return nodes;
        return nodes.filter(n => n.item_name === q)[0];
      })();
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return {};
      }
      throw e;
    }
  })();
}

export function state_batch({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return (() => {
    try {
      return (() => {
        const edges = $queries.batch.data.response.data.Batches.edges;
        const rows = edges.flatMap(e => (e.node.batch_stock_levels || []).filter(s => s && s.warehouse && !/ - (Expiry|Transit) - /.test(s.warehouse)).map(s => ({
          warehouse: s.warehouse,
          item_name: e.node.item_name,
          batch_no: s.batch_no || e.node.name,
          qty: s.qty || 0,
          batch_qty: e.node.batch_qty,
          manufacturing_date: String(e.node.manufacturing_date).slice(0, 7),
          expiry_date: String(s.expiry_date || e.node.expiry_date).slice(0, 7)
        })));
        const byCfa = {};
        for (const r of rows) {
          const cfa = byCfa[r.warehouse] || (byCfa[r.warehouse] = {
            warehouse: r.warehouse,
            total_qty: 0,
            batches: []
          });
          cfa.batches.push({
            item_name: r.item_name,
            batch_no: r.batch_no,
            qty: r.qty,
            manufacturing_date: r.manufacturing_date,
            expiry_date: r.expiry_date
          });
          cfa.total_qty += r.qty;
        }
        return Object.values(byCfa).map(cfa => ({
          warehouse: cfa.warehouse,
          total_qty: cfa.total_qty,
          batch_count: cfa.batches.length,
          batches: cfa.batches.sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.item_name.localeCompare(b.item_name))
        })).sort((a, b) => a.warehouse.localeCompare(b.warehouse));
      })();
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return [];
      }
      throw e;
    }
  })();
}

export function state_url({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return "";
}

export function state_name({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return (() => {
    try {
      return JSON.parse(localStorage.getItem("ItemData")).row.item_name;
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return undefined;
      }
      throw e;
    }
  })();
}

export function state_variable({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return "";
}

export function state_qty({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return "";
}

export function state_pdVariantPills_selected({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return undefined;
}

export function state_title({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return "Overview";
}

export function state_pdVariantPills3_selected({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return undefined;
}

/* VariantPills#0 -- handlers ported by hand: onSelect */
export function props_VariantPills_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "initialSelected": (() => {
      try {
        return $state.name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "kicker": "Variants",
    "selected": $state.pdVariantPills?.selected,
    "showCount": true,
    "variants": (() => {
      try {
        return $queries.item.data.response.data.Items.edges.map(x => ({
          label: (x.node.item_name || "").replace(x.node.brand__name, "").trim() || x.node.item_name,
          value: x.node.item_code
        }));
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return [{
            label: "20",
            value: "CILNITAB 20"
          }, {
            label: "5",
            value: "CILNITAB 5"
          }, {
            label: "10",
            value: "CILNITAB 10"
          }, {
            label: "T 40",
            value: "CILNITAB T 40"
          }, {
            label: "NB 10/5",
            value: "CILNITAB NB 10/5"
          }, {
            label: "NB 10/2.5",
            value: "CILNITAB NB 10/2.5"
          }];
        }
        throw e;
      }
    })()
  };
}

/* ProductHero#0 -- handlers ported by hand: none */
export function props_ProductHero_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "box": (() => {
      try {
        return $state.item.fsl_box;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "brand": (() => {
      try {
        return $state.item.brand__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "breakpoint": 640,
    "currency": "₹",
    "images": $state.item.custom_product_urls,
    "itemCode": (() => {
      try {
        return $state.item.item_code;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mediaNote": "",
    "mode": "auto",
    "mrp": (() => {
      try {
        return $state.item.custom_last_mrp;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 87.19;
        }
        throw e;
      }
    })(),
    "name": (() => {
      try {
        return $state.item.name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "packing": (() => {
      try {
        return $state.item.fsl_packing;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "ptr": (() => {
      try {
        return $state.item.custom_last_ptr;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 66.43;
        }
        throw e;
      }
    })(),
    "pts": (() => {
      try {
        return $state.item.custom_last_pts;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 59.79;
        }
        throw e;
      }
    })(),
    "ribbon": (() => {
      try {
        return $state.item._user_tags?.includes("NEW DESIGN") ? "New Design" : "";
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "rx": false,
    "rxLabel": "Rx ONLY",
    "stockUom": (() => {
      try {
        return $state.item.stock_uom__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "subtitle": (() => {
      try {
        return $state.item.whg_composition;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "tags": (() => {
      try {
        return $state.item.custom_therapeutic_class;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

/* SectionListCard#0 -- handlers ported by hand: none */
export function props_SectionListCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "columns": 2,
    "items": (() => {
      try {
        return $state.item.kly_key_cinical_benf;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Key clinical benefits",
    "variant": "numbered"
  };
}

/* MechanismCard#0 -- handlers ported by hand: none */
export function props_MechanismCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "caption": (() => {
      try {
        return "Brand \xB7 " + $state.item.brand__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "content": (() => {
      try {
        return $state.item.kly_mechanism_table?.[0]?.content;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "takeaways": (() => {
      try {
        return $state.item.kly_mechanism_table?.[0]?.mechanism_type;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "title": "Mechanism of action"
  };
}

/* DosageCard#0 -- handlers ported by hand: none */
export function props_DosageCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "doseText": (() => {
      try {
        return $state.item.kly_dose;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "note": isMobile ? "" : "tr",
    "title": "Dosage"
  };
}

/* SectionListCard#1 -- handlers ported by hand: none */
export function props_SectionListCard_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "columns": 1,
    "footerLabel": "Advantage",
    "footerText": (() => {
      try {
        return $state.item.whg_advantages;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "items": (() => {
      try {
        return $state.item.kly_target_doc;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Target customers",
    "variant": "chips"
  };
}

/* SectionListCard#2 -- handlers ported by hand: none */
export function props_SectionListCard_2({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "columns": 2,
    "items": (() => {
      try {
        return $state.item.kly_patient_profile;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Patient profile",
    "variant": "bullet"
  };
}

/* LabelClaimCard#0 -- handlers ported by hand: none */
export function props_LabelClaimCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "box": (() => {
      try {
        return $state.item.fsl_box;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "breakpoint": 640,
    "labelClaim": (() => {
      try {
        return $state.item.whg_label_claim;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "packing": (() => {
      try {
        return $state.item.fsl_packing;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "stockUom": (() => {
      try {
        return $state.item.stock_uom__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "title": "Label claim & supply"
  };
}

/* CompetitorBrandsCard#0 -- handlers ported by hand: none */
export function props_CompetitorBrandsCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "brands": (() => {
      try {
        return $state.item.kly_market_share_table;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return [{
            brands: "ZERODOL-P",
            company: "IPCA LABS",
            mat_24: "46.2",
            mat_25: "305.9"
          }, {
            brands: "HIFENAC-P",
            company: "INTAS PHARMA*",
            mat_24: "76.2",
            mat_25: "82.8"
          }, {
            brands: "DOLOKIND PLUS",
            company: "MANKIND",
            mat_24: "29.1",
            mat_25: "30.2"
          }, {
            brands: "ACECLO PLUS",
            company: "ARISTO PHARMA*",
            mat_24: "28.7",
            mat_25: "27.4"
          }, {
            brands: "ACENAC-P",
            company: "MEDLEY PHARMA",
            mat_24: "23",
            mat_25: "23.1"
          }];
        }
        throw e;
      }
    })(),
    "expectedCount": 5,
    "footLeft": "Values in ₹ Cr. * as reported",
    "periodLabel": "MAT 24 → MAT 25",
    "sortByValue": true,
    "title": "Competitor brands",
    "top5Value": (() => {
      try {
        return $state.item.custom_top_5_market_shares;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

/* MarketSizeCard#0 -- handlers ported by hand: none */
export function props_MarketSizeCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "marketSize": (() => {
      try {
        return $state.item.whg_market_size;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Molecule market size",
    "top5Label": "Top 5 brands",
    "top5Value": (() => {
      try {
        return $state.item.custom_top_5_market_shares;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

/* DetailingAngleCard#0 -- handlers ported by hand: none */
export function props_DetailingAngleCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "label": "Detailing angle",
    "quote": "",
    "quoteMarks": true
  };
}

/* VariantPills#1 -- handlers ported by hand: onSelect */
export function props_VariantPills_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "initialSelected": (() => {
      try {
        return $state.name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "kicker": "Variants",
    "selected": $state.pdVariantPills3?.selected,
    "showCount": true,
    "variants": (() => {
      try {
        return $queries.item.data.response.data.Items.edges.map(x => ({
          label: (x.node.item_name || "").replace(x.node.brand__name, "").trim() || x.node.item_name,
          value: x.node.item_code
        }));
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return [{
            label: "20",
            value: "CILNITAB 20"
          }, {
            label: "5",
            value: "CILNITAB 5"
          }, {
            label: "10",
            value: "CILNITAB 10"
          }, {
            label: "T 40",
            value: "CILNITAB T 40"
          }, {
            label: "NB 10/5",
            value: "CILNITAB NB 10/5"
          }, {
            label: "NB 10/2.5",
            value: "CILNITAB NB 10/2.5"
          }];
        }
        throw e;
      }
    })()
  };
}

/* ProductHero#1 -- handlers ported by hand: none */
export function props_ProductHero_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "box": (() => {
      try {
        return $state.item.fsl_box;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "brand": (() => {
      try {
        return $state.item.brand__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "breakpoint": 640,
    "currency": "₹",
    "images": $state.item.custom_product_urls,
    "itemCode": (() => {
      try {
        return $state.item.item_code;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mediaNote": "",
    "mode": "auto",
    "mrp": (() => {
      try {
        return $state.item.custom_last_mrp;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 87.19;
        }
        throw e;
      }
    })(),
    "name": (() => {
      try {
        return $state.item.name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "packing": (() => {
      try {
        return $state.item.fsl_packing;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "ptr": (() => {
      try {
        return $state.item.custom_last_ptr;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 66.43;
        }
        throw e;
      }
    })(),
    "pts": (() => {
      try {
        return $state.item.custom_last_pts;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 59.79;
        }
        throw e;
      }
    })(),
    "ribbon": (() => {
      try {
        return $state.item._user_tags?.includes("NEW DESIGN") ? "New Design" : "";
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "rx": false,
    "rxLabel": "Rx ONLY",
    "stockUom": (() => {
      try {
        return $state.item.stock_uom__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "subtitle": (() => {
      try {
        return $state.item.whg_composition;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "tags": (() => {
      try {
        return $state.item.custom_therapeutic_class;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

/* CompositionCard#0 -- handlers ported by hand: none */
export function props_CompositionCard_0({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "composition": (() => {
      try {
        return $state.item.whg_composition;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "kicker": "Composition",
    "separator": " + ",
    "tags": (() => {
      try {
        return $state.item.custom_therapeutic_class;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

/* SectionListCard#3 -- handlers ported by hand: none */
export function props_SectionListCard_3({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "columns": 2,
    "items": (() => {
      try {
        return $state.item.kly_key_cinical_benf;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Key clinical benefits",
    "variant": "numbered"
  };
}

/* LabelClaimCard#1 -- handlers ported by hand: none */
export function props_LabelClaimCard_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "box": (() => {
      try {
        return $state.item.fsl_box;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "breakpoint": 640,
    "labelClaim": (() => {
      try {
        return $state.item.whg_label_claim;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "packing": (() => {
      try {
        return $state.item.fsl_packing;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return 10;
        }
        throw e;
      }
    })(),
    "stockUom": (() => {
      try {
        return $state.item.stock_uom__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "title": "Label claim & supply"
  };
}

/* MechanismCard#1 -- handlers ported by hand: none */
export function props_MechanismCard_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "caption": (() => {
      try {
        return "Brand \xB7 " + $state.item.brand__name;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "content": (() => {
      try {
        return $state.item.kly_mechanism_table?.[0]?.content;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "takeaways": (() => {
      try {
        return $state.item.kly_mechanism_table?.[0]?.mechanism_type;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "title": "Mechanism of action"
  };
}

/* DosageCard#1 -- handlers ported by hand: none */
export function props_DosageCard_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "doseText": (() => {
      try {
        return $state.item.kly_dose;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "note": "",
    "title": "Dosage"
  };
}

/* SectionListCard#4 -- handlers ported by hand: none */
export function props_SectionListCard_4({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "columns": 2,
    "items": (() => {
      try {
        return $state.item.kly_patient_profile;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Patient profile",
    "variant": "bullet"
  };
}

/* SectionListCard#5 -- handlers ported by hand: none */
export function props_SectionListCard_5({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "columns": 1,
    "footerLabel": "Advantage",
    "footerText": (() => {
      try {
        return $state.item.whg_advantages;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "items": (() => {
      try {
        return $state.item.kly_target_doc;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Target customers",
    "variant": "chips"
  };
}

/* MarketSizeCard#1 -- handlers ported by hand: none */
export function props_MarketSizeCard_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "breakpoint": 640,
    "marketSize": (() => {
      try {
        return $state.item.whg_market_size;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })(),
    "mode": "auto",
    "title": "Molecule market size",
    "top5Label": "Top 5 brands",
    "top5Value": (() => {
      try {
        return $state.item.custom_top_5_market_shares;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

/* CompetitorBrandsCard#1 -- handlers ported by hand: none */
export function props_CompetitorBrandsCard_1({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return {
    "brands": (() => {
      try {
        return $state.item.kly_market_share_table;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return [{
            brands: "ZERODOL-P",
            company: "IPCA LABS",
            mat_24: "46.2",
            mat_25: "305.9"
          }, {
            brands: "HIFENAC-P",
            company: "INTAS PHARMA*",
            mat_24: "76.2",
            mat_25: "82.8"
          }, {
            brands: "DOLOKIND PLUS",
            company: "MANKIND",
            mat_24: "29.1",
            mat_25: "30.2"
          }, {
            brands: "ACECLO PLUS",
            company: "ARISTO PHARMA*",
            mat_24: "28.7",
            mat_25: "27.4"
          }, {
            brands: "ACENAC-P",
            company: "MEDLEY PHARMA",
            mat_24: "23",
            mat_25: "23.1"
          }];
        }
        throw e;
      }
    })(),
    "expectedCount": 5,
    "footLeft": "Values in ₹ Cr. * as reported",
    "periodLabel": "MAT 24 → MAT 25",
    "sortByValue": true,
    "title": "Competitor brands",
    "top5Value": (() => {
      try {
        return $state.item.custom_top_5_market_shares;
      } catch (e) {
        if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
          return undefined;
        }
        throw e;
      }
    })()
  };
}

