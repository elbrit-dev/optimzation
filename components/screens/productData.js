/* Expressions the Plasmic "Product" page (v100.0.1) computed, copied verbatim
   from the export; Studio's screen:mobile check is the isMobile flag. */

export function loop_freeBox__f9You({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return (() => {
    try {
      return (() => {
        const rows = $ctx.data.main.rawData;
        const toArray = v => {
          if (Array.isArray(v)) return v;
          if (v == null) return [];
          if (typeof v.length === "number") return Array.from(v);
          if (typeof v === "object") return Object.values(v);
          return [];
        };
        const SKIP_TERMS = ["transit", "expiry", "return", "expired", "Kerala", "Elixia", "LL"];
        const skipRe = new RegExp(SKIP_TERMS.join("|"), "i");
        const isSkippedWarehouse = wh => skipRe.test(wh || "");
        const items = rows.map(r => {
          const whMap = {};
          for (const b of toArray(r.batch_stock_levels)) {
            const wh = b.warehouse ?? "Unknown";
            if (isSkippedWarehouse(wh)) continue;
            const qty = Number(b.qty) || 0;
            whMap[wh] ||= {
              warehouse: wh,
              qty: 0,
              batches: []
            };
            whMap[wh].qty += qty;
            whMap[wh].batches.push({
              batch_no: b.batch_no ?? null,
              qty,
              expiry_date: b.expiry_date ?? null
            });
          }
          const warehouses = Object.values(whMap).sort((a, b) => a.warehouse.localeCompare(b.warehouse));
          return {
            brand__name: r.brand__name,
            item_name: r.item_name,
            custom_last_mrp: r.custom_last_mrp,
            custom_last_ptr: r.custom_last_ptr,
            custom_last_pts: r.custom_last_pts,
            whg_composition: r.whg_composition,
            total_stock: warehouses.reduce((s, w) => s + w.qty, 0),
            warehouses
          };
        });
        const byBrand = {};
        for (const it of items) {
          const brand = it.brand__name || "#";
          (byBrand[brand] ||= []).push(it);
        }
        const byLetter = {};
        for (const brand of Object.keys(byBrand).sort()) {
          const letter = brand.trim().charAt(0).toUpperCase() || "#";
          (byLetter[letter] ||= []).push({
            brand__name: brand,
            items: byBrand[brand]
          });
        }
        return Object.keys(byLetter).sort().map(letter => ({
          letter,
          brands: byLetter[letter]
        }));
      })();
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return [];
      }
      throw e;
    }
  })();
}

export function loop_freeBox__vPmpJ({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return (() => {
    try {
      return (() => {
        const rows = $ctx.data.main.rawData;
        const toArray = v => {
          if (Array.isArray(v)) return v;
          if (v == null) return [];
          if (typeof v.length === "number") return Array.from(v);
          if (typeof v === "object") return Object.values(v);
          return [];
        };
        const SKIP_TERMS = ["transit", "expiry", "return", "expired", "Kerala", "Elixia", "LL"];
        const skipRe = new RegExp(SKIP_TERMS.join("|"), "i");
        const isSkippedWarehouse = wh => skipRe.test(wh || "");
        const items = rows.map(r => {
          const whMap = {};
          for (const b of toArray(r.batch_stock_levels)) {
            const wh = b.warehouse ?? "Unknown";
            if (isSkippedWarehouse(wh)) continue;
            const qty = Number(b.qty) || 0;
            whMap[wh] ||= {
              warehouse: wh,
              qty: 0,
              batches: []
            };
            whMap[wh].qty += qty;
            whMap[wh].batches.push({
              batch_no: b.batch_no ?? null,
              qty,
              expiry_date: b.expiry_date ?? null
            });
          }
          const warehouses = Object.values(whMap).sort((a, b) => a.warehouse.localeCompare(b.warehouse));
          return {
            brand__name: r.brand__name,
            item_name: r.item_name,
            custom_last_mrp: r.custom_last_mrp,
            custom_last_ptr: r.custom_last_ptr,
            custom_last_pts: r.custom_last_pts,
            whg_composition: r.whg_composition,
            total_stock: warehouses.reduce((s, w) => s + w.qty, 0),
            warehouses
          };
        });
        const byBrand = {};
        for (const it of items) {
          const brand = it.brand__name || "#";
          (byBrand[brand] ||= []).push(it);
        }
        return Object.keys(byBrand).sort().map(brand => ({
          letter: brand.trim().charAt(0).toUpperCase() || "#",
          brand__name: brand,
          items: byBrand[brand]
        }));
      })();
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return [];
      }
      throw e;
    }
  })();
}

export function ProductStockSheet_initialItemName({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return isMobile ? (() => {
    try {
      return $state.data.row.item_name;
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return undefined;
      }
      throw e;
    }
  })() : (() => {
    try {
      return $state.varient.row.item_name;
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return undefined;
      }
      throw e;
    }
  })();
}

export function ProductStockSheet_items({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return isMobile ? (() => {
    try {
      return (() => {
        const data = $state.data;
        const SKIP_TERMS = ["transit", "expiry", "return", "expired", "Kerala", "Elixia", "LL"];
        const skipRe = new RegExp(SKIP_TERMS.join("|"), "i");
        const skip = wh => skipRe.test(wh || "");
        const DROP_ZERO_QTY_BATCHES = true;
        const monthsToExpire = iso => {
          if (!iso) return null;
          const d = new Date(iso);
          if (isNaN(d)) return null;
          const now = new Date();
          return (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
        };
        const expireText = m => {
          if (m == null) return "No expiry";
          if (m < 0) return `Expired ${-m} month${-m === 1 ? "" : "s"} ago`;
          if (m === 0) return "Expires this month";
          return `${m} month${m === 1 ? "" : "s"} to expire`;
        };
        const shortName = full => {
          let s = (full || "Unknown").trim();
          s = s.replace(/^CFA\s+/i, "");
          s = s.replace(/\s*-\s*[A-Za-z]{1,5}$/, "");
          s = s.replace(/\bWarehouse\b/i, "WH");
          return s.trim() || "Unknown";
        };
        const buildCoder = names => {
          const used = new Set(),
            map = {};
          for (const name of [...new Set(names)]) {
            const words = name.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
            const src = words.join("");
            let cand = words.length >= 2 ? words.map(w => w[0]).join("").toUpperCase() : (src.slice(0, 2) || "X").toUpperCase();
            let code = cand,
              i = cand.length;
            while (used.has(code)) {
              i++;
              code = i <= src.length ? src.slice(0, i).toUpperCase() : cand + (used.size + 1);
            }
            used.add(code);
            map[name] = code;
          }
          return map;
        };
        const refineWarehouses = (warehouses, coder) => (warehouses || []).filter(w => !skip(w.warehouse)).map(w => {
          const name = shortName(w.warehouse);
          const batches = (w.batches || []).filter(b => !DROP_ZERO_QTY_BATCHES || Number(b.qty) > 0).map(b => {
            const m = monthsToExpire(b.expiry_date);
            return {
              batch_no: b.batch_no ?? null,
              qty: b.qty,
              expire_text: expireText(m),
              months_to_expire: m
            };
          });
          return {
            code: coder[name],
            warehouse: name,
            qty: w.qty,
            batches
          };
        });
        const src = data.variants || data.items || [];
        const allNames = src.flatMap(it => (it.warehouses || []).filter(w => !skip(w.warehouse)).map(w => shortName(w.warehouse)));
        const coder = buildCoder(allNames);
        const refineItem = it => ({
          item_name: it.item_name,
          custom_last_mrp: it.custom_last_mrp,
          custom_last_ptr: it.custom_last_ptr,
          custom_last_pts: it.custom_last_pts,
          whg_composition: it.whg_composition,
          total_stock: it.total_stock,
          warehouses: refineWarehouses(it.warehouses, coder)
        });
        return {
          brand__name: data.brand__name || data.brand || src[0] && src[0].brand__name || "",
          items: src.map(refineItem)
        };
      })();
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return {
          brand__name: "CLAVBRIT",
          items: [{
            item_name: "CLAVBRIT 375",
            custom_last_mrp: 272.55,
            custom_last_ptr: 207.66,
            custom_last_pts: 186.89,
            total_stock: 9917,
            warehouses: [{
              code: "KE",
              warehouse: "Kerala",
              qty: 0,
              batches: []
            }, {
              code: "KA",
              warehouse: "Karnataka",
              qty: 5,
              batches: [{
                batch_no: "LGQ04/052/10",
                qty: 5,
                expire_text: "19 months to expire",
                months_to_expire: 19
              }]
            }, {
              code: "TG",
              warehouse: "Telangana",
              qty: 911,
              batches: [{
                batch_no: "EET-2504062",
                qty: 911,
                expire_text: "7 months to expire",
                months_to_expire: 7
              }]
            }, {
              code: "SW",
              warehouse: "Stores – SW",
              qty: 731,
              batches: [{
                batch_no: "LGP11/201/05",
                qty: 731,
                expire_text: "14 months to expire",
                months_to_expire: 14
              }]
            }, {
              code: "M",
              warehouse: "Mother WH",
              qty: 8270,
              batches: [{
                batch_no: "LGQ04/052/10",
                qty: 8270,
                expire_text: "19 months to expire",
                months_to_expire: 19
              }]
            }]
          }, {
            item_name: "CLAVBRIT 625",
            custom_last_mrp: 310,
            custom_last_ptr: 236.19,
            custom_last_pts: 212.57,
            total_stock: 4210,
            warehouses: []
          }, {
            item_name: "CLAVBRIT DUO SYP",
            custom_last_mrp: 118,
            custom_last_ptr: 89.9,
            custom_last_pts: 80.91,
            total_stock: 1830,
            warehouses: []
          }]
        };
      }
      throw e;
    }
  })() : (() => {
    try {
      return (() => {
        const data = $state.items;
        const SKIP_TERMS = ["transit", "expiry", "return", "expired", "Kerala", "Elixia", "LL"];
        const skipRe = new RegExp(SKIP_TERMS.join("|"), "i");
        const skip = wh => skipRe.test(wh || "");
        const DROP_ZERO_QTY_BATCHES = true;
        const monthsToExpire = iso => {
          if (!iso) return null;
          const d = new Date(iso);
          if (isNaN(d)) return null;
          const now = new Date();
          return (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
        };
        const expireText = m => {
          if (m == null) return "No expiry";
          if (m < 0) return `Expired ${-m} month${-m === 1 ? "" : "s"} ago`;
          if (m === 0) return "Expires this month";
          return `${m} month${m === 1 ? "" : "s"} to expire`;
        };
        const shortName = full => {
          let s = (full || "Unknown").trim();
          s = s.replace(/^CFA\s+/i, "");
          s = s.replace(/\s*-\s*[A-Za-z]{1,5}$/, "");
          s = s.replace(/\bWarehouse\b/i, "WH");
          return s.trim() || "Unknown";
        };
        const buildCoder = names => {
          const used = new Set(),
            map = {};
          for (const name of [...new Set(names)]) {
            const words = name.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
            const src = words.join("");
            let cand = words.length >= 2 ? words.map(w => w[0]).join("").toUpperCase() : (src.slice(0, 2) || "X").toUpperCase();
            let code = cand,
              i = cand.length;
            while (used.has(code)) {
              i++;
              code = i <= src.length ? src.slice(0, i).toUpperCase() : cand + (used.size + 1);
            }
            used.add(code);
            map[name] = code;
          }
          return map;
        };
        const refineWarehouses = (warehouses, coder) => (warehouses || []).filter(w => !skip(w.warehouse)).map(w => {
          const name = shortName(w.warehouse);
          const batches = (w.batches || []).filter(b => !DROP_ZERO_QTY_BATCHES || Number(b.qty) > 0).map(b => {
            const m = monthsToExpire(b.expiry_date);
            return {
              batch_no: b.batch_no ?? null,
              qty: b.qty,
              expire_text: expireText(m),
              months_to_expire: m
            };
          });
          return {
            code: coder[name],
            warehouse: name,
            qty: w.qty,
            batches
          };
        });
        const src = data.variants || data.items || [];
        const allNames = src.flatMap(it => (it.warehouses || []).filter(w => !skip(w.warehouse)).map(w => shortName(w.warehouse)));
        const coder = buildCoder(allNames);
        const refineItem = it => ({
          item_name: it.item_name,
          custom_last_mrp: it.custom_last_mrp,
          custom_last_ptr: it.custom_last_ptr,
          custom_last_pts: it.custom_last_pts,
          whg_composition: it.whg_composition,
          total_stock: it.total_stock,
          warehouses: refineWarehouses(it.warehouses, coder)
        });
        return {
          brand__name: data.brand__name || data.brand || src[0] && src[0].brand__name || "",
          items: src.map(refineItem)
        };
      })();
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return {
          brand__name: "CLAVBRIT",
          items: [{
            item_name: "CLAVBRIT 375",
            custom_last_mrp: 272.55,
            custom_last_ptr: 207.66,
            custom_last_pts: 186.89,
            total_stock: 9917,
            warehouses: [{
              code: "KE",
              warehouse: "Kerala",
              qty: 0,
              batches: []
            }, {
              code: "KA",
              warehouse: "Karnataka",
              qty: 5,
              batches: [{
                batch_no: "LGQ04/052/10",
                qty: 5,
                expire_text: "19 months to expire",
                months_to_expire: 19
              }]
            }, {
              code: "TG",
              warehouse: "Telangana",
              qty: 911,
              batches: [{
                batch_no: "EET-2504062",
                qty: 911,
                expire_text: "7 months to expire",
                months_to_expire: 7
              }]
            }, {
              code: "SW",
              warehouse: "Stores – SW",
              qty: 731,
              batches: [{
                batch_no: "LGP11/201/05",
                qty: 731,
                expire_text: "14 months to expire",
                months_to_expire: 14
              }]
            }, {
              code: "M",
              warehouse: "Mother WH",
              qty: 8270,
              batches: [{
                batch_no: "LGQ04/052/10",
                qty: 8270,
                expire_text: "19 months to expire",
                months_to_expire: 19
              }]
            }]
          }, {
            item_name: "CLAVBRIT 625",
            custom_last_mrp: 310,
            custom_last_ptr: 236.19,
            custom_last_pts: 212.57,
            total_stock: 4210,
            warehouses: []
          }, {
            item_name: "CLAVBRIT DUO SYP",
            custom_last_mrp: 118,
            custom_last_ptr: 89.9,
            custom_last_pts: 80.91,
            total_stock: 1830,
            warehouses: []
          }]
        };
      }
      throw e;
    }
  })();
}

export function ProductStockSheet_variant({ $state = {}, $ctx = {}, $queries = {}, currentItem, currentIndex, isMobile } = {}) {
  return isMobile ? (() => {
    try {
      return $state.data.variant;
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return undefined;
      }
      throw e;
    }
  })() : (() => {
    try {
      return $state.varient.variant;
    } catch (e) {
      if (e instanceof TypeError || e?.plasmicType === "PlasmicUndefinedDataError") {
        return undefined;
      }
      throw e;
    }
  })();
}

