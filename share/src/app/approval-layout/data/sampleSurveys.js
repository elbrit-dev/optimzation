/* 1 Dec 2026 · SURVEY examples for the harness (Sample data tab), next to the bills: prescription surveys, doctor
   location mapping and distributor stock statements — each with its photos / map, the AI's score and checks, WHAT
   THE AI READ (aiRead) and every question answered (questions, drawn by the question renderers).
   Examples only: no record here exists anywhere. The photos are drawings (SVG, inside the page). */

const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/* a prescription pad, handwritten lines; the Elbrit line (when there is one) ringed by the AI */
function rxPhoto({ doctor, clinic, date, lines, ring }) {
  const rows = lines.map((l, i) => `<text x="40" y="${200 + i * 34}" font-family="Segoe Print,Bradley Hand,cursive" font-size="19" fill="#1c2b6b">${esc(l)}</text>`).join('');
  const box = ring != null ? `<rect x="30" y="${178 + ring * 34}" width="262" height="30" rx="6" fill="none" stroke="#16a34a" stroke-width="3"/><text x="292" y="${172 + ring * 34}" font-family="Arial" font-size="12" font-weight="700" fill="#16a34a" text-anchor="end">Elbrit product</text>` : '';
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 420"><rect width="320" height="420" fill="#2e3440"/><g transform="rotate(1.5 160 210)"><rect x="14" y="16" width="292" height="388" rx="6" fill="#fffdf7"/><rect x="14" y="16" width="292" height="70" rx="6" fill="#e8f0fe"/><text x="30" y="46" font-family="Georgia" font-size="18" font-weight="700" fill="#14306b">${esc(doctor)}</text><text x="30" y="68" font-family="Arial" font-size="12" fill="#3c4a6b">${esc(clinic)}</text><text x="292" y="112" font-family="Arial" font-size="12" fill="#555" text-anchor="end">Date: ${esc(date)}</text><text x="30" y="150" font-family="Georgia" font-size="34" font-weight="700" fill="#14306b">℞</text>${rows}${box}<path d="M190 370 q20 -24 40 0 t40 -6" stroke="#1c2b6b" stroke-width="2" fill="none"/><text x="232" y="392" font-family="Arial" font-size="10" fill="#777" text-anchor="middle">Signature</text></g></svg>`);
}

/* a clinic front with its signboard */
function clinicPhoto({ name, geo }) {
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><rect width="320" height="240" fill="#bcd7ee"/><rect y="170" width="320" height="70" fill="#8d8d8d"/><rect x="40" y="70" width="240" height="110" fill="#f3e3c3"/><rect x="40" y="52" width="240" height="30" fill="#0e7490"/><text x="160" y="73" font-family="Arial" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">${esc(name)}</text><rect x="140" y="110" width="40" height="70" fill="#6b4f2a"/><rect x="60" y="100" width="54" height="40" fill="#9ec5e8" stroke="#555"/><rect x="206" y="100" width="54" height="40" fill="#9ec5e8" stroke="#555"/><rect x="8" y="208" width="170" height="24" rx="4" fill="rgba(0,0,0,.55)"/><text x="16" y="225" font-family="Arial" font-size="12" fill="#fff">GPS ${esc(geo)}</text></svg>`);
}

/* a signed stock statement: the product rows; a row that differs from the ERP ringed in red */
function statementPhoto({ name, month, rows, bad }) {
  const tr = rows.map((r, i) => `<g font-family="Courier New,monospace" font-size="13" fill="#222"><text x="24" y="${150 + i * 28}">${esc(r[0])}</text>${r.slice(1, 5).map((v, j) => `<text x="${172 + j * 34}" y="${150 + i * 28}" text-anchor="end">${v}</text>`).join('')}</g>`).join('');
  const ring = bad != null ? `<rect x="16" y="${132 + bad * 28}" width="290" height="26" rx="5" fill="none" stroke="#e4141b" stroke-width="3"/>` : '';
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 380"><rect width="320" height="380" fill="#3a3a3a"/><g transform="rotate(-1.5 160 190)"><rect x="10" y="14" width="300" height="352" rx="4" fill="#fdfcf7"/><text x="160" y="48" font-family="Arial" font-size="16" font-weight="700" fill="#111" text-anchor="middle">${esc(name)}</text><text x="160" y="70" font-family="Arial" font-size="12" fill="#555" text-anchor="middle">STOCK STATEMENT · ${esc(month)}</text><g font-family="Arial" font-size="11" font-weight="700" fill="#555"><text x="24" y="112">Product</text><text x="172" y="112" text-anchor="end">Open</text><text x="206" y="112" text-anchor="end">Recd</text><text x="240" y="112" text-anchor="end">Sold</text><text x="274" y="112" text-anchor="end">Close</text></g><line x1="20" y1="122" x2="300" y2="122" stroke="#999"/>${tr}${ring}<circle cx="236" cy="318" r="30" fill="none" stroke="#7c3aed" stroke-width="3" opacity=".7"/><text x="236" y="322" font-family="Arial" font-size="9" fill="#7c3aed" text-anchor="middle" opacity=".8">STAMP</text><path d="M60 330 q20 -20 40 0 t40 -4" stroke="#222" stroke-width="2" fill="none"/></g></svg>`);
}

const TYPES = {
  rx: { id: 'rx', name: 'Prescription survey', icon: '℞', color: '#2563eb' },
  map: { id: 'map', name: 'Doctor location', icon: '⌖', color: '#16a34a' },
  dist: { id: 'dist', name: 'Distributor statement', icon: '▤', color: '#7c3aed' },
};
const PEOPLE = {
  vn: { id: 'vn', name: 'Venkat N', team: { id: 'cbe', name: 'Coimbatore' } },
  pk: { id: 'pk', name: 'Priya K', team: { id: 'cbe', name: 'Coimbatore' } },
  ar: { id: 'ar', name: 'Arun R', team: { id: 'chn', name: 'Chennai HQ' } },
  ks: { id: 'ks', name: 'Kavya S', team: { id: 'mdu', name: 'Madurai' } },
  rt: { id: 'rt', name: 'Rahul T', team: { id: 'mdu', name: 'Madurai' } },
};

const S1 = [['Cardivas 10', 120, 200, 180, 140, 140], ['Ortho-D3', 80, 100, 90, 90, 50], ['Glucon 500', 60, 120, 110, 70, 70]];
const S2 = [['Cardivas 10', 90, 150, 160, 80, 80], ['Glucon 500', 40, 80, 70, 50, 50], ['Ortho-D3', 30, 60, 50, 40, 40]];

const RAW = [
  {
    id: 201, type: 'rx', p: 'vn', day: 26, level: 3, title: 'Dr. Lakshmi Narayanan', where: 'Cardiologist · Heart Care Clinic, Coimbatore', score: 94,
    checks: [[1, 'Our brand found on the prescription'], [1, 'Doctor matches the survey'], [1, 'Photo taken at the clinic (40 m)']],
    media: [
      { id: 'rx', kind: 'photo', label: 'Prescription', src: rxPhoto({ doctor: 'Dr. Lakshmi Narayanan, MD', clinic: 'Heart Care Clinic, Coimbatore', date: '26/11/2026', lines: ['Tab Cardivas 10 mg  1-0-1', 'Tab Aspirin 75  0-1-0', 'x 30 days'], ring: 0 }) },
      { id: 'clinic', kind: 'photo', label: 'Clinic', src: clinicPhoto({ name: 'Heart Care Clinic', geo: '11.0168, 76.9558' }) },
    ],
    aiRead: {
      title: 'Prescription photo',
      verdict: { tone: 'success', text: 'Clear · Elbrit product found' },
      fields: [
        { label: 'Doctor name', value: 'Dr. Lakshmi Narayanan, MD', tone: 'success' },
        { label: 'Date', value: '26/11/2026', tone: 'success' },
      ],
      table: { caption: 'Medicines read · Elbrit lines 1 of 2', columns: ['Medicine', 'Tablets', 'Elbrit product'], rows: [['Tab Cardivas 10 mg', 60, 'CARDIVAS 10'], ['Tab Aspirin 75', 30, '—']] },
      removed: ['Tab Aspirin 75'],
    },
    questions: [
      { type: 'photo', title: 'Photo of a prescription written today', caption: 'The AI ringed the Elbrit line in green' },
      { type: 'yesno', title: 'Is our brand on the prescription?', answer: 'Yes', note: { tone: 'success', text: 'AI read the same' } },
      { type: 'number', title: 'Prescriptions with our brand this week', value: 6 },
      { type: 'choice', title: 'Patient age group', options: ['Under 30', '30–50', 'Over 50'], answer: 'Over 50' },
    ],
  },
  {
    id: 202, type: 'rx', p: 'ks', day: 25, level: 3, title: 'Dr. Arvind Kumar', where: 'Diabetologist · Sugar Clinic, Madurai', score: 41,
    checks: [[0, 'Our brand not found; Glyco-M written instead'], [1, 'Doctor matches the survey'], [0, 'Rep answered “Yes” but the photo says no']],
    media: [{ id: 'rx', kind: 'photo', label: 'Prescription', src: rxPhoto({ doctor: 'Dr. Arvind Kumar, MD', clinic: 'Sugar Clinic, Madurai', date: '25/11/2026', lines: ['Tab Metformin 500  1-0-1', 'Tab Glyco-M 2  1-0-0', 'x 60 days'] }) }],
    aiRead: {
      title: 'Prescription photo',
      verdict: { tone: 'danger', text: 'No Elbrit product found' },
      fields: [
        { label: 'Doctor name', value: 'Dr. Arvind Kumar, MD', tone: 'success' },
        { label: 'Date', value: '25/11/2026', tone: 'success' },
        { label: 'Brand asked about', value: 'Glucon 500', tone: 'danger', why: 'Not on the prescription: Metformin 500 and Glyco-M 2 were written' },
      ],
      table: { caption: 'Medicines read · Elbrit lines 0 of 2', columns: ['Medicine', 'Tablets', 'Elbrit product'], rows: [['Tab Metformin 500', 120, '—'], ['Tab Glyco-M 2', 60, '—']], badRows: [0, 1] },
    },
    questions: [
      { type: 'photo', title: 'Photo of a prescription written today', caption: 'No Elbrit product on it' },
      { type: 'yesno', title: 'Is our brand on the prescription?', answer: 'Yes', note: { tone: 'danger', text: 'AI read “No”' } },
      { type: 'number', title: 'Prescriptions with our brand this week', value: 12 },
      { type: 'choice', title: 'Patient age group', options: ['Under 30', '30–50', 'Over 50'], answer: '30–50' },
    ],
  },
  {
    id: 203, type: 'map', p: 'ar', day: 25, level: 3, title: 'Dr. Meera Iyer', where: 'General physician · Iyer Family Clinic, Chennai', score: 92,
    checks: [[1, 'Pin inside the clinic geofence (40 m)'], [1, 'Clinic photo geotag matches the pin'], [1, 'Timings filled in']],
    media: [
      { id: 'map', kind: 'map', label: 'Map', point: { lat: 11.0168, lng: 76.9558 }, map: { distanceM: 40, geofenceM: 100, place: 'Iyer Family Clinic' } },
      { id: 'clinic', kind: 'photo', label: 'Clinic front', src: clinicPhoto({ name: 'Iyer Family Clinic', geo: '13.0827, 80.2707' }) },
    ],
    aiRead: {
      title: 'Map and clinic photo',
      verdict: { tone: 'success', text: 'Clear · pin at the clinic' },
      fields: [
        { label: 'Pin to the saved address', value: '40 m', tone: 'success' },
        { label: 'Photo geotag to the pin', value: '25 m', tone: 'success' },
        { label: 'Name on the signboard', value: 'Iyer Family Clinic', tone: 'success' },
      ],
    },
    questions: [
      { type: 'map', title: 'Mark the clinic on the map', distanceM: 40, geofenceM: 100, place: 'Iyer Family Clinic' },
      { type: 'text', title: 'Clinic timings', value: '10:00–13:00 and 17:00–21:00' },
      { type: 'multi', title: 'Chemists within 500 m', options: ['Apollo Pharmacy', 'MedPlus', 'Wellness Forever', 'None'], answer: ['Apollo Pharmacy', 'MedPlus'] },
    ],
  },
  {
    id: 204, type: 'map', p: 'pk', day: 24, level: 3, title: 'Dr. Suresh Babu', where: 'Orthopaedic · Bone & Joint Centre, Coimbatore', score: 35,
    checks: [[0, 'Pin 3.2 km from the clinic address'], [0, 'Clinic photo geotag is 3.1 km away'], [1, 'Timings filled in']],
    media: [
      { id: 'map', kind: 'map', label: 'Map', point: { lat: 9.9252, lng: 78.1198 }, map: { distanceM: 3200, geofenceM: 100, place: 'Bone & Joint Centre' } },
      { id: 'clinic', kind: 'photo', label: 'Clinic front', src: clinicPhoto({ name: 'Bone & Joint Centre', geo: '10.9925, 76.9614' }) },
    ],
    aiRead: {
      title: 'Map and clinic photo',
      verdict: { tone: 'danger', text: 'Pin not at the clinic' },
      fields: [
        { label: 'Pin to the saved address', value: '3.2 km', tone: 'danger', why: 'More than 100 m from the address in the ERP' },
        { label: 'Photo geotag to the pin', value: '3.1 km', tone: 'danger' },
        { label: 'Name on the signboard', value: 'Bone & Joint Centre', tone: 'success' },
      ],
    },
    questions: [
      { type: 'map', title: 'Mark the clinic on the map', distanceM: 3200, geofenceM: 100, place: 'Bone & Joint Centre' },
      { type: 'text', title: 'Clinic timings', value: '09:00–14:00' },
      { type: 'multi', title: 'Chemists within 500 m', options: ['Apollo Pharmacy', 'MedPlus', 'Wellness Forever', 'None'], answer: ['None'] },
    ],
  },
  {
    id: 205, type: 'dist', p: 'rt', day: 24, level: 3, title: 'Sri Murugan Distributors', where: 'Distributor · Madurai', score: 67,
    checks: [[1, 'Statement month is Nov 2026'], [0, 'Ortho-D3 closing 90, ERP shows 50'], [1, 'Signed and stamped']],
    media: [{ id: 'st', kind: 'photo', label: 'Stock statement', src: statementPhoto({ name: 'Sri Murugan Distributors', month: 'Nov 2026', rows: S1, bad: 1 }) }],
    aiRead: {
      title: 'Stock statement',
      verdict: { tone: 'warning', text: '1 line differs from the ERP' },
      fields: [
        { label: 'Distributor', value: 'Sri Murugan Distributors', tone: 'success' },
        { label: 'Statement month', value: 'Nov 2026', tone: 'success' },
        { label: 'Signed and stamped', value: 'Yes', tone: 'success' },
      ],
      table: { caption: 'Stock read from the photo, beside the ERP', columns: ['Product', 'Open', 'Recd', 'Sold', 'Close', 'ERP'], rows: S1, badRows: [1] },
    },
    questions: [
      { type: 'photo', title: 'Photo of the signed stock statement', caption: 'The AI ringed the line that differs' },
      { type: 'table', title: 'Stock read from the photo', columns: ['Product', 'Open', 'Recd', 'Sold', 'Close', 'ERP'], rows: S1, badRows: [1] },
      { type: 'choice', title: 'Statement month', options: ['Oct 2026', 'Nov 2026'], answer: 'Nov 2026' },
      { type: 'yesno', title: 'Signed and stamped by the distributor?', answer: 'Yes', note: { tone: 'success', text: 'AI found a stamp' } },
    ],
  },
  {
    id: 206, type: 'dist', p: 'vn', day: 23, level: 2, title: 'Lakshmi Agencies', where: 'Distributor · Coimbatore', score: 95,
    checks: [[1, 'Statement month is Nov 2026'], [1, 'All closing stock matches the ERP'], [1, 'Signed and stamped']],
    media: [{ id: 'st', kind: 'photo', label: 'Stock statement', src: statementPhoto({ name: 'Lakshmi Agencies', month: 'Nov 2026', rows: S2 }) }],
    aiRead: {
      title: 'Stock statement',
      verdict: { tone: 'success', text: 'Clear · all lines match the ERP' },
      fields: [
        { label: 'Distributor', value: 'Lakshmi Agencies', tone: 'success' },
        { label: 'Statement month', value: 'Nov 2026', tone: 'success' },
        { label: 'Signed and stamped', value: 'Yes', tone: 'success' },
      ],
      table: { caption: 'Stock read from the photo, beside the ERP', columns: ['Product', 'Open', 'Recd', 'Sold', 'Close', 'ERP'], rows: S2 },
    },
    questions: [
      { type: 'photo', title: 'Photo of the signed stock statement' },
      { type: 'table', title: 'Stock read from the photo', columns: ['Product', 'Open', 'Recd', 'Sold', 'Close', 'ERP'], rows: S2 },
      { type: 'choice', title: 'Statement month', options: ['Oct 2026', 'Nov 2026'], answer: 'Nov 2026' },
      { type: 'yesno', title: 'Signed and stamped by the distributor?', answer: 'Yes', note: { tone: 'success', text: 'AI found a stamp' } },
    ],
  },
];

/* the general reasons of a survey (the AI's and each question's come from the item itself) */
export const SURVEY_REASONS = ['Wrong doctor or distributor', 'Duplicate'];

export function buildSurveyItems() {
  return RAW.map((r) => {
    const person = PEOPLE[r.p];
    /* a photo question shows the survey's own photo */
    const firstPhoto = r.media.find((m) => m.kind === 'photo');
    return {
      id: r.id,
      title: r.title,
      subtitle: r.where,
      tag: 'SURVEY',
      amount: null,
      note: r.score < 60 ? { tone: 'danger', text: r.checks.find((c) => !c[0])[1] } : { tone: 'success', text: 'AI clear' },
      person: { id: person.id, name: person.name },
      team: person.team,
      type: TYPES[r.type],
      day: `2026-11-${String(r.day).padStart(2, '0')}`,
      level: r.level,
      state: 'pending',
      score: { value: r.score, low: r.score < 60 },
      checks: r.checks.map(([ok, text]) => ({ ok: Boolean(ok), text })),
      media: r.media,
      aiRead: r.aiRead,
      questions: r.questions.map((q) => (q.type === 'photo' ? { ...q, src: firstPhoto?.src } : q)),
      questionCount: r.questions.length,
    };
  });
}
