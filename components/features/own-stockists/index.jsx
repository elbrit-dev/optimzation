/* A BE's OWN stockists, to tell them apart from the rest of their HQ.

   Since 12 Dec 2026 the ERP's "Secondary Data Entry Permission Query" lets a
   BE read every stockist of their HQ and team (the seat's Role Profile
   territory + department), so the Secondary page and the Home card show the
   whole HQ. "Mine" = a Customer whose Role Profile table names the BE's own
   seat; every other stockist they can see is the HQ's.

   REST, as the signed-in person: GraphQL ignores a filter on a child table
   (see loadMappedDoctors in share/src/app/visit/data/liveSource.js), and a
   child-table filter needs `modified` among the fields.

   Only BE seats (numbered too: BE2-, BE11-) get tags; a manager sees their
   team anyway, so for them the hook returns null and nothing is tagged. */

import { useEffect, useMemo, useState } from 'react';
import { ERP_GRAPHQL_URL, erpGql, getToken } from '../../../lib/erp/client';
import { useLayoutData } from '../../../lib/session/useSession';

const key = (s) => String(s ?? '').trim().toLowerCase();
const cache = new Map(); // seat -> Promise<Set>

export const isBeSeat = (seat) => /^BE\d*-/i.test(String(seat || ''));

export function fetchOwnStockists(seat, token = getToken()) {
  if (!seat || !token) return Promise.resolve(new Set());
  if (cache.has(seat)) return cache.get(seat);
  const origin = new URL(ERP_GRAPHQL_URL).origin;
  const params = new URLSearchParams({
    fields: JSON.stringify(['name', 'customer_name', 'modified']),
    filters: JSON.stringify([['Role Profile Multiselect', 'role_profile_list', '=', seat]]),
    limit_page_length: '0',
  });
  const p = fetch(`${origin}/api/resource/Customer?${params}`, {
    headers: { Accept: 'application/json', Authorization: token },
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((j) => {
      const out = new Set();
      for (const c of j?.data || []) {
        out.add(key(c.name));
        if (c.customer_name) out.add(key(c.customer_name));
      }
      return out;
    })
    .catch((e) => {
      console.warn('[own-stockists]', e?.message || e);
      cache.delete(seat);
      return new Set();
    });
  cache.set(seat, p);
  return p;
}

/** null for a non-BE viewer (no tags); else (customerName) => true when it is theirs. */
export function useOwnStockists() {
  const me = useLayoutData();
  const seat = me?.custom_role_profile__name || '';
  const be = isBeSeat(seat);
  const [mine, setMine] = useState(null);
  useEffect(() => {
    if (!be) { setMine(null); return undefined; }
    let alive = true;
    fetchOwnStockists(seat).then((s) => alive && setMine(s));
    return () => { alive = false; };
  }, [seat, be]);
  // Stable between renders: tables rebuild their columns when it changes.
  return useMemo(() => (be && mine ? (name) => mine.has(key(name)) : null), [be, mine]);
}

const TAG = {
  mine: { label: 'Mine', color: '#067647', background: '#ecfdf3', border: '#abefc6' },
  hq: { label: 'HQ', color: '#175cd3', background: '#eff8ff', border: '#b2ddff' },
};

export function StockistTag({ mine }) {
  const t = mine ? TAG.mine : TAG.hq;
  return (
    <span
      title={mine ? 'Your stockist' : 'HQ team stockist'}
      style={{
        display: 'inline-block', flex: 'none', padding: '0 6px', borderRadius: 999,
        fontSize: 10, fontWeight: 600, lineHeight: '16px', letterSpacing: '0.02em',
        color: t.color, background: t.background, border: `1px solid ${t.border}`,
        whiteSpace: 'nowrap', verticalAlign: 'middle',
      }}
    >
      {t.label}
    </span>
  );
}

/* ---- Mine vs HQ strip (Secondary page, cards tab) --------------------
   One SECONDARY read grouped by Customer for the period, as the viewer: the
   same rows the page shows, split into the BE's own stockists and the rest
   of the HQ. Renders nothing for a non-BE viewer or an empty month. */

const SPLIT_QUERY = `
  query OwnSplit($input: CustomReportV2Input!) {
    customReportV2(input: $input) { edges { node } }
  }
`;
const cell = (v) => (v && typeof v === 'object' ? Number(v.value) || 0 : Number(v) || 0);
const label = (v) => String(v && typeof v === 'object' ? v.value ?? v.repr ?? '' : v ?? '').trim();
const inr = (v) => {
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`;
  return `₹${Math.round(v).toLocaleString('en-IN')}`;
};

export function OwnHqSplit({ isMine, fromDate, toDate }) {
  const [rows, setRows] = useState(null);
  const on = !!isMine;
  useEffect(() => {
    if (!on || !fromDate || !toDate) return undefined;
    let alive = true;
    erpGql(SPLIT_QUERY, {
      input: {
        report: 'SECONDARY', date_range: { from_date: fromDate, to_date: toDate },
        group_by: ['CUSTOMER'], metrics: ['SALES_VALUE', 'CLOSING_BALANCE'], limit: 0,
        options: { include_total_row: false },
      },
    })
      .then((d) => alive && setRows((d?.customReportV2?.edges || []).map((e) => e.node).filter((n) => n && !n._is_total_row && label(n.label) && label(n.label) !== 'Unknown')))
      .catch((e) => { console.warn('[own-stockists] split:', e?.message || e); if (alive) setRows([]); });
    return () => { alive = false; };
  }, [on, fromDate, toDate]);
  if (!on || !rows?.length) return null;

  const sum = (list) => list.reduce((x, n) => ({ s: x.s + cell(n.sales_value), c: x.c + cell(n.closing_balance), n: x.n + 1 }), { s: 0, c: 0, n: 0 });
  const mine = sum(rows.filter((n) => isMine(label(n.label))));
  const hq = sum(rows.filter((n) => !isMine(label(n.label))));
  const box = (t, mineSide) => (
    <div style={{ flex: '1 1 0', minWidth: 0, padding: '10px 12px', borderRadius: 12, background: '#fff', border: '1px solid #e4e7ec' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#5b6576' }}>
        <StockistTag mine={mineSide} />
        <span>{t.n} {t.n === 1 ? 'stockist' : 'stockists'}</span>
      </div>
      <div style={{ marginTop: 4, fontSize: 18, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{inr(t.s)}</div>
      <div style={{ fontSize: 12, color: '#8a93a3', fontVariantNumeric: 'tabular-nums' }}>Closing {inr(t.c)}</div>
    </div>
  );
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      {box(mine, true)}
      {box(hq, false)}
    </div>
  );
}
