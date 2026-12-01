/* Sample data for the harness and the tests: a four-level chain, four viewers
   (one per level), three teams of two people, and sixteen items in every
   state. Examples only — no record here exists anywhere. */

export const MOCK_LEVELS = [
  { key: 'TM', name: 'Territory manager' },
  { key: 'RM', name: 'Regional manager' },
  { key: 'ZM', name: 'Zonal manager' },
  { key: 'CEO', name: 'CEO' },
];

export const MOCK_VIEWERS = [
  { name: 'Sanjay R', role: 'CEO', level: 3 },
  { name: 'Meena S', role: 'Zonal manager', level: 2 },
  { name: 'Gopal V', role: 'Regional manager', level: 1 },
  { name: 'Ravi K', role: 'Territory manager', level: 0 },
];

const TEAMS = {
  chn: { id: 'chn', name: 'Chennai HQ' },
  cbe: { id: 'cbe', name: 'Coimbatore' },
  mdu: { id: 'mdu', name: 'Madurai' },
};

const PEOPLE = {
  vn: { id: 'vn', name: 'Venkat N', team: 'cbe' },
  pk: { id: 'pk', name: 'Priya K', team: 'cbe' },
  ar: { id: 'ar', name: 'Arun R', team: 'chn' },
  dm: { id: 'dm', name: 'Deepa M', team: 'chn' },
  ks: { id: 'ks', name: 'Kavya S', team: 'mdu' },
  rt: { id: 'rt', name: 'Rahul T', team: 'mdu' },
};

const TYPES = {
  office: { id: 'office', name: 'Office supplies' },
  fuel: { id: 'fuel', name: 'Fuel' },
  travel: { id: 'travel', name: 'Travel' },
  meetings: { id: 'meetings', name: 'Client meetings' },
  other: { id: 'other', name: 'Other' },
};

/* id, person, day, title, type, tag, amount, flag (or ''), level, state */
const SEED = [
  [1, 'vn', 26, 'Amazon Business', 'office', 'CASH', 1730, 'No visit on the planner that day', 3],
  [2, 'vn', 19, 'Indian Oil', 'fuel', 'CARD', 1790, 'No visit on the planner that day', 3],
  [3, 'pk', 22, 'IndiGo · MAA–CJB', 'travel', 'CARD', 6420, '', 3],
  [4, 'pk', 14, 'Saravana Bhavan', 'meetings', 'CASH', 2180, '', 2],
  [5, 'ar', 28, 'Uber', 'travel', 'CARD', 640, '', 3],
  [6, 'ar', 11, 'HP Petrol', 'fuel', 'CARD', 2350, 'Total differs from the bank swipe by ₹500', 3],
  [7, 'dm', 27, 'Taj Coromandel', 'meetings', 'CARD', 5400, '', 1],
  [8, 'dm', 9, 'Staples', 'office', 'CARD', 980, '', 3, 'approved'],
  [9, 'ks', 24, 'RedBus', 'travel', 'CASH', 1150, '', 3],
  [10, 'ks', 16, 'Barbeque Nation', 'meetings', 'CARD', 3260, 'Weekend spend with no visit on the planner', 0],
  [11, 'rt', 30, 'Bharat Petroleum', 'fuel', 'CARD', 2010, '', 3],
  [12, 'rt', 21, 'Nykaa', 'other', 'CARD', 1890, 'Looks personal', 3, 'rejected'],
  [13, 'vn', 5, 'OYO Rooms', 'travel', 'CARD', 3800, '', 3, 'approved'],
  [14, 'ar', 3, 'Zoho', 'other', 'CARD', 1200, '', 3, 'approved'],
  [15, 'ks', 8, 'Café Coffee Day', 'meetings', 'CASH', 460, '', 3, 'approved'],
  [16, 'dm', 18, 'Uber', 'travel', 'CARD', 520, '', 2],
];

export const MOCK_REASONS = ['Personal expense', 'Duplicate', 'Amount does not match', 'No proof attached'];

export const MOCK_EDIT_FIELDS = [{ key: 'amount', label: 'Amount', type: 'number' }];

/* 1 Dec 2026 · a drawn photo of the bill (an SVG, inside the page — no outside link): the merchant, the date, a few
   lines and the total; a total that doesn't match is ringed in red */
const LINES = {
  office: [['Printer paper A4', 0.45], ['Ball pens (box)', 0.2], ['Stapler', 0.35]],
  fuel: [['Petrol · litres', 0.92], ['Service charge', 0.08]],
  travel: [['Fare', 0.86], ['Taxes and fees', 0.14]],
  meetings: [['Meals × 4', 0.78], ['Beverages', 0.12], ['Service', 0.1]],
  other: [['Items', 1]],
};
function billPhoto(title, type, amount, day, bad) {
  const rs = (n) => `Rs ${Math.round(n).toLocaleString('en-IN')}`;
  const rows = (LINES[type] || LINES.other).map(([l, f], i) => `<text x="26" y="${168 + i * 26}" font-size="15" fill="#333">${l}</text><text x="294" y="${168 + i * 26}" font-size="15" fill="#333" text-anchor="end">${rs(amount * f)}</text>`).join('');
  const y = 168 + (LINES[type] || LINES.other).length * 26 + 18;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 420"><rect width="320" height="420" fill="#3b3b3b"/><g transform="rotate(-2 160 210)"><rect x="12" y="18" width="296" height="384" rx="4" fill="#fbfaf6"/><text x="160" y="64" font-family="Courier New,monospace" font-size="20" font-weight="700" fill="#111" text-anchor="middle">${title.replace(/&/g, '&amp;')}</text><text x="160" y="90" font-family="Courier New,monospace" font-size="13" fill="#555" text-anchor="middle">TAX INVOICE · ${day}</text><line x1="26" y1="112" x2="294" y2="112" stroke="#999" stroke-dasharray="4 3"/><g font-family="Courier New,monospace">${rows}</g><line x1="26" y1="${y - 14}" x2="294" y2="${y - 14}" stroke="#999" stroke-dasharray="4 3"/><text x="26" y="${y + 10}" font-family="Courier New,monospace" font-size="18" font-weight="700" fill="#111">TOTAL</text><text x="294" y="${y + 10}" font-family="Courier New,monospace" font-size="18" font-weight="700" fill="#111" text-anchor="end">${rs(amount)}</text>${bad ? `<rect x="176" y="${y - 12}" width="126" height="32" rx="6" fill="none" stroke="#e4141b" stroke-width="3"/>` : ''}<text x="160" y="370" font-family="Courier New,monospace" font-size="12" fill="#777" text-anchor="middle">THANK YOU · VISIT AGAIN</text></g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildMockItems() {
  return SEED.map(([id, p, d, title, type, tag, amount, flag, level, state]) => {
    const person = PEOPLE[p];
    const day = `2026-10-${String(d).padStart(2, '0')}`;
    const totalBad = /differs/.test(flag);
    /* the AI's checks and score, as the ERP would send them */
    const checks = [
      { ok: !totalBad, text: totalBad ? flag : 'Bill total matches the amount claimed' },
      { ok: true, text: 'Date on the bill matches' },
      flag && !totalBad ? { ok: false, text: flag } : { ok: true, text: 'A visit on the planner that day' },
    ];
    const media = [{ id: 'bill', kind: 'photo', label: 'Bill', src: billPhoto(title, type, amount, day, totalBad), alt: `Bill from ${title}` }];
    if (type === 'meetings') media.push({ id: 'where', kind: 'map', label: 'Where it was paid', map: { distanceM: flag ? 4200 : 60, geofenceM: 200, place: title } });
    return {
      id,
      title,
      subtitle: `${person.name} · ${TYPES[type].name}`,
      tag,
      tagLabel: 'Paid by',
      amount,
      note: flag ? { tone: 'danger', text: flag } : { tone: 'success', text: 'AI clear' },
      person: { id: person.id, name: person.name },
      team: TEAMS[person.team],
      type: TYPES[type],
      day,
      score: { value: flag ? 30 + ((id * 7) % 30) : 88 + ((id * 3) % 11), low: Boolean(flag) },
      /* what the AI read from the bill */
      aiRead: {
        title: 'Bill photo',
        verdict: totalBad ? { tone: 'danger', text: 'Total does not match' } : flag ? { tone: 'warning', text: 'Read · 1 check failed' } : { tone: 'success', text: 'Clear' },
        fields: [
          { label: 'Merchant', value: title, tone: 'success' },
          { label: 'Date on the bill', value: day, tone: 'success' },
          totalBad
            ? { label: 'Total on the bill', value: `₹${(amount - 500).toLocaleString('en-IN')}`, tone: 'danger', why: `Claimed ₹${amount.toLocaleString('en-IN')}: ₹500 more than the bill` }
            : { label: 'Total on the bill', value: `₹${amount.toLocaleString('en-IN')}`, tone: 'success' },
          { label: 'Paid by', value: tag === 'CASH' ? 'Cash' : 'Card', tone: null },
        ],
        table: { caption: 'Lines read', columns: ['Line', 'Amount'], rows: (LINES[type] || LINES.other).map(([l, f]) => [l, `₹${Math.round(amount * f).toLocaleString('en-IN')}`]) },
      },
      checks,
      media,
      level,
      state: state ?? 'pending',
    };
  });
}
