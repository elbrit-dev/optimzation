import jmespathPlus from '@metrichor/jmespath-plus';

/* The expressions Studio ran on report rows for the Secondary / Primary cards. */

export function monthPeriod(now = new Date()) {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return `${now.toLocaleString('en-US', { month: 'short', year: 'numeric' })}·Day ${now.getDate()} of ${days}`;
}

export function secondaryTotals(rows) {
  const val = (r, k) => Number(r?.[k] ?? r?.['total_' + k]) || 0;
  const sum = (k) => rows.reduce((s, r) => s + val(r, k), 0);
  return {
    Team: 'Total Summary',
    data: {
      Team: 'Total Summary',
      sales: { quantity: sum('sales_qty'), value: sum('sales_value') },
      closing: { quantity: sum('closing_qty'), value: sum('closing_balance') },
      target_value: sum('target_value'),
      inc_primary: sum('inc_primary'),
      last_month_sales_value: sum('last_month_sales_value'),
    },
  };
}

export function secondaryTrend(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const measures = (o) => ({ Sales: Number(o.sales_value) || 0, Closing: Number(o.closing_balance) || 0 });
  if (rows.length === 1) {
    const depts = rows[0].breakdown ?? [];
    if (depts.length <= 1) return [];
    return depts
      .map((b) => ({ date: b.label, value: Number(b.sales_value) || 0, series: measures(b) }))
      .sort((a, b) => b.value - a.value);
  }
  return [...rows]
    .sort((a, b) => String(a.period).localeCompare(String(b.period)))
    .map((r) => ({
      date: r.period,
      value: Number(r.sales_value) || 0,
      series: measures(r),
      breakdown: (r.breakdown ?? []).map((b) => ({ name: b.label, value: Number(b.sales_value) || 0, series: measures(b) })),
    }));
}

/* A team (and optionally HQ) card opens the Customer + Item drawers. */
export function openTeamDrawers(main, department, hq) {
  if (!main?.actions) return;
  main.actions.page.setSize(15);
  const filters = { department };
  if (hq) filters.hq = hq;
  return main.actions.drawer.open([
    { id: 'drawer1', config: { title: 'Customer Details', api: { variables: { filters } } } },
    { id: 'drawer2', config: { title: 'Item Details', api: { variables: { filters } } } },
  ]);
}

/* ---- Primary ---------------------------------------------------------- */

const n = (v) => Number(v) || 0;

const PRIMARY_MODEL = (r) => [
  {
    tot_title: 'Inc.Primary:',
    Name: 'Sales',
    Total: r.inc_primary,
    data: [
      { Title: 'Gross', Values: r.gross_primary },
      { Title: 'Net', Values: r.net_primary },
    ],
  },
  {
    tot_title: 'Credit Note:',
    Name: 'Returns',
    Total: r.credit_note,
    data: [
      { Title: 'Expiry', Values: r.expired },
      { Title: 'Return', Values: r.sales_return },
      { Title: 'Breakage', Values: r.breakage },
    ],
  },
  {
    tot_title: 'Total Offer:',
    Name: 'Offers',
    Total: n(r.claim) + n(r.prod_offer) + n(r.inv_offer),
    data: [
      { Title: 'Claim', Values: r.claim },
      { Title: 'Prod', Values: r.prod_offer },
      { Title: 'Price', Values: r.inv_offer },
    ],
  },
];

const PRIMARY_SUMMARY = (name) => `{
  Name: '${name}',
  Target: target_value,
  color: '#be22d3',
  Incentive: inc_primary,
  Model: [
    { tot_title: 'Inc.Primary:', Name: 'Sales', Total: inc_primary,
      data: [ { Title: 'Gross', Values: gross_primary }, { Title: 'Net', Values: net_primary } ] },
    { tot_title: 'Credit Note:', Name: 'Returns', Total: credit_note,
      data: [ { Title: 'Expiry', Values: expired }, { Title: 'Return', Values: sales_return }, { Title: 'Breakage', Values: breakage } ] },
    { tot_title: 'Total Offer:', Name: 'Offers',
      Total: sum([to_number(claim || \`0\`), to_number(prod_offer || \`0\`), to_number(inv_offer || \`0\`)]),
      data: [ { Title: 'Claim', Values: claim }, { Title: 'Prod', Values: prod_offer }, { Title: 'Price', Values: inv_offer } ] }
  ]
}`;

/* The Total / Today cards: Studio's own jmespath_plus expression. */
export function primarySummary(totals, name) {
  try {
    return jmespathPlus.search(totals, PRIMARY_SUMMARY(name));
  } catch (e) {
    console.error('Primary summary:', e);
    return undefined;
  }
}

export function primaryTrend(rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return [];
  return [...rows]
    .sort((a, b) => String(a.period).localeCompare(String(b.period)))
    .map((r) => ({
      date: r.period,
      value: n(r.inc_primary),
      series: {
        Sales: n(r.gross_primary),
        Returns: n(r.credit_note) + n(r.expired) + n(r.breakage) + n(r.sales_return),
        Offers: n(r.prod_offer) + n(r.inv_offer) + n(r.claim),
      },
    }));
}

export function primaryTeams(rows) {
  return (rows || [])
    .filter((r) => r.level === 0)
    .map((d) => ({
      Name: d.label,
      Target: d.target_value,
      color: '#be22d3',
      Incentive: d.inc_primary,
      Model: PRIMARY_MODEL(d),
      HQ: (d._children || [])
        .filter((h) => h.level === 1)
        .map((h) => ({
          hq: h.label,
          color: '#2798F5',
          Target: { value: h.target_value, month: null },
          Incentive: h.inc_primary,
          Model: PRIMARY_MODEL(h),
        })),
    }));
}

const RETURN_COLS = ['credit_note', 'expired', 'breakage', 'sales_return'];
const OFFER_COLS = ['prod_offer', 'inv_offer', 'claim'];

/* A drawer pinned to one day (the Today strip, 14 Dec 2026). The page's date
   control normally writes from/to over the drawer's filters through the
   report's variablesMap; for this open those two entries write the day instead,
   so the drawers list only that day's invoices. */
const dayApi = (day) => (day ? {
  variablesMap: {
    'controls.dateRange.start': { path: 'filters.from_date', transform: () => day },
    'controls.dateRange.end': { path: 'filters.to_date', transform: () => day },
  },
} : {});

function openPair(main, titles, filters, day) {
  if (!main?.actions) return;
  main.actions.page.setSize(15);
  const f = day ? { ...filters, from_date: day, to_date: day } : filters;
  const t = (x) => (day ? `Today · ${x}` : x);
  return main.actions.drawer.open([
    { id: 'drawer1', config: { title: t(titles[0]), api: { variables: { filters: f }, ...dayApi(day) } } },
    { id: 'drawer2', config: { title: t(titles[1]), api: { variables: { filters: f }, ...dayApi(day) } } },
  ]);
}

/* Titles kept as Studio had them, including the Offers drawers titled
   "Returns" / "Offers" and Sales opening two "Customer Details". `day`
   (YYYY-MM-DD) pins the drawers to that day. */
export const primaryDrawers = {
  offers: (main, department, hq, day) =>
    openPair(main, ['Returns', 'Offers'], { department, hq: hq || '', selected_columns: OFFER_COLS }, day),
  returns: (main, department, hq, day) =>
    openPair(main, ['Returns', 'Offers'], { department, hq: hq || '', selected_columns: RETURN_COLS }, day),
  sales: (main, department, hq, day) =>
    openPair(main, ['Customer Details', 'Customer Details'], { department, hq: hq || '' }, day),
};
