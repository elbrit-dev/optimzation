/* THE CONTRACT between the Joiner Enrollment screen and the ERP's
 * elbrit_joiner_enrollment server script (server/elbrit_joiner_enrollment.py).
 * Follows Elbrit's paper "Employee Enrollment Form" (all parts the joiner
 * fills in; "For office use only" stays with HR). Every field name here is an
 * Employee field (or a row field of one of its tables) the script whitelists —
 * keep the two lists in step. Pure: no React, no network. */

/* One field. `type` picks the control (text | email | tel | date | select |
   tags — a list typed or picked as chips, saved as "Tamil, English" |
   combo — a text box with a searchable list of `choices`);
   `options` names a list in the server's answer.options, `choices` is a fixed
   list (Yes / No). Every field is required on submit unless it says
   `required: false`; `when(values)` makes it required only when it applies
   (previous PF number when earlier an EPF member, …) — the server script
   mirrors this. `onlyWhen: true` also hides the field (and saves it empty)
   while `when` is false: spouse details show only for "Married".
   `fromApplication: true` fields are never shown or required: they come from
   the job application (UAN from payslips, current address from the Aadhaar)
   and are saved as they are. */
const f = (name, label, extra = {}) => ({ name, label, type: 'text', required: true, ...extra });

export const YES = (name) => (values) => values?.[name] === 'Yes';
const married = (values) => values?.marital_status === 'Married';
/* Single, divorced or widowed: medical insurance names a nominee instead of a spouse and children. */
const notMarried = (values) => Boolean(values?.marital_status) && values.marital_status !== 'Married';
export const CHILDREN = ['No kids', '1', '2', '3'];
/* Not married: whom the medical insurance covers, and which parent is the nominee. */
export const INSURANCE_COVERED = ['Father', 'Mother', 'Both'];
export const INSURANCE_NOMINEES = ['Father', 'Mother'];
/* Picking Father / Mother as the nominee fills in that parent's name, date of birth (Family details) and gender. */
export function nomineeFromFamily(who, values) {
  const dob = (p) => (values?.[`custom_${p}_date_of_birth`] ? { custom_insurance_nominee_date_of_birth: values[`custom_${p}_date_of_birth`] } : {});
  if (who === 'Father') return { custom_insurance_nominee_name: values?.custom_father_name ?? '', custom_insurance_nominee_gender: 'Male', ...dob('father') };
  if (who === 'Mother') return { custom_insurance_nominee_name: values?.custom_mother_name ?? '', custom_insurance_nominee_gender: 'Female', ...dob('mother') };
  return {};
}
/* Child n's details are asked when married with at least n children. */
const hasChild = (n) => (values) => married(values) && Number(values?.custom_children) >= n;
const child = (n) => [
  f(`custom_child${n}_name`, `Child ${n}'s name`, { when: hasChild(n), onlyWhen: true, group: `child${n}`, short: 'Name' }),
  f(`custom_child${n}_gender`, `Child ${n}'s gender`, { type: 'select', options: 'gender', when: hasChild(n), onlyWhen: true, group: `child${n}`, short: 'Gender' }),
  f(`custom_child${n}_date_of_birth`, `Child ${n}'s date of birth`, { type: 'date', notFuture: true, when: hasChild(n), onlyWhen: true, group: `child${n}`, short: 'Date of birth' }),
];
const earlierMember = (values) => YES('custom_epf_earlier_member')(values) || YES('custom_eps_earlier_member')(values);

/* Whether a field must be filled in, given the other answers. */
export const isRequired = (field, values) => (field.when ? Boolean(field.when(values)) : field.required !== false);

/* Whether a field is on the form at all, given the other answers. */
export const isShown = (field, values) => !field.onlyWhen || Boolean(field.when(values));

export const YES_NO = ['Yes', 'No'];

/* Addresses: the current one uses the fsl_current_* / custom_current_* fields,
   the permanent one the matching permanent fields. `part` pairs them up for
   "Same as current address". */
const ADDRESS = [
  ['door', 'address_line1', 'Door no. / building', { required: true, autoComplete: 'address-line1' }],
  ['street', 'address_line2', 'Street', { autoComplete: 'address-line2' }],
  ['location', 'location', 'Location / area'],
  ['city', 'city', 'City / Town', { required: true, autoComplete: 'address-level2' }],
  ['district', 'district', 'District'],
  ['state', 'state', 'State', { required: true, autoComplete: 'address-level1' }],
  ['pincode', 'pincode', 'Pincode', { required: true, inputMode: 'numeric', pattern: 'pincode', autoComplete: 'postal-code' }],
  ['contact', 'contact_number', 'Contact number at this address', { type: 'tel', pattern: 'phone' }],
];
const addressName = (which, key) => {
  if (key === 'location' || key === 'district') return `custom_${which}_${key}`;
  if (key === 'contact_number') return which === 'current' ? 'custom_local_contact_number' : 'custom_permanent_contact_number';
  return `fsl_${which}_${key}`;
};
const address = (which) => ADDRESS.map(([part, key, label, extra]) => f(addressName(which, key), label, { ...extra, part }));
/* The current address comes from the candidate's Aadhaar (careers portal): not shown or asked. */
const fromApplication = (field) => ({ ...field, required: false, fromApplication: true });
export const ADDRESS_PAIRS = ADDRESS.map(([part, key]) => ({ part, current: addressName('current', key), permanent: addressName('permanent', key) }));

/* Family details are shown in one block per person (`group`), where each field
   goes by its `short` label; errors still use the full one. */
const parent = (who, label) => [
  f(`custom_${who}_name`, `${label}'s name`, { group: who, short: 'Name' }),
  f(`custom_${who}_date_of_birth`, `${label}'s date of birth`, { type: 'date', notFuture: true, group: who, short: 'Date of birth' }),
  f(`custom_${who}_occupation`, `${label}'s occupation`, { group: who, short: 'Occupation' }),
  f(`custom_${who}_dependent`, `${label} dependent on you?`, { type: 'select', choices: YES_NO, group: who, short: 'Dependent on you?' }),
];
export const GROUPS = { father: 'Father', mother: 'Mother', spouse: 'Spouse', child1: 'Child 1', child2: 'Child 2', child3: 'Child 3', nominee: 'Nominee' };

export const RELIGIONS = ['Hindu', 'Muslim', 'Christian', 'Sikh', 'Buddhist', 'Jain', 'Parsi', 'Other'];
export const LANGUAGES = ['Tamil', 'English', 'Hindi', 'Telugu', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Odia', 'Punjabi', 'Urdu'];
export const ACCOUNT_TYPES = ['Savings', 'Salary'];
/* Banks in India, for the searchable Bank name list (any other name can be typed). */
export const BANKS = [
  'State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Punjab National Bank',
  'Bank of Baroda', 'Canara Bank', 'Union Bank of India', 'Indian Bank', 'Indian Overseas Bank', 'Bank of India',
  'Central Bank of India', 'UCO Bank', 'Bank of Maharashtra', 'Punjab & Sind Bank', 'IDBI Bank', 'IndusInd Bank',
  'Yes Bank', 'IDFC First Bank', 'Federal Bank', 'South Indian Bank', 'Karur Vysya Bank', 'City Union Bank',
  'Tamilnad Mercantile Bank', 'Karnataka Bank', 'CSB Bank', 'Dhanlaxmi Bank', 'RBL Bank', 'Bandhan Bank', 'DCB Bank',
  'Jammu & Kashmir Bank', 'Standard Chartered Bank', 'HSBC', 'Citibank', 'DBS Bank', 'AU Small Finance Bank',
  'Equitas Small Finance Bank', 'Ujjivan Small Finance Bank', 'Airtel Payments Bank', 'India Post Payments Bank',
  'Paytm Payments Bank', 'Fino Payments Bank',
];

/* "Tamil, English" <-> ['Tamil', 'English']. */
export const splitTags = (v) => [...new Set(String(v ?? '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))];
export const joinTags = (list) => list.join(', ');

export const SECTIONS = [
  {
    id: 'personal',
    title: 'Personal details',
    fields: [
      f('first_name', 'First name', { required: true, autoComplete: 'given-name' }),
      f('last_name', 'Last name', { autoComplete: 'family-name' }),
      f('date_of_birth', 'Date of birth', { required: true, type: 'date', autoComplete: 'bday', adult: true }),
      f('gender', 'Gender', { required: true, type: 'select', options: 'gender' }),
      f('blood_group', 'Blood group', { type: 'select', options: 'blood_group' }),
      f('marital_status', 'Marital status', { type: 'select', options: 'marital_status' }),
      f('custom_identification_mark', 'Identification mark', { placeholder: 'A mole on the left cheek…' }),
      f('custom_religion', 'Religion', { type: 'select', choices: RELIGIONS }),
      f('custom_total_experience', 'Total experience (years)', { inputMode: 'decimal', pattern: 'years', hint: 'Enter 0 if this is your first job.' }),
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    fields: [
      f('cell_number', 'Mobile number', { required: true, type: 'tel', pattern: 'mobile', autoComplete: 'tel-national' }),
      f('fsl_whatsapp_number', 'WhatsApp number', { type: 'tel', pattern: 'mobile', hint: 'Same as your mobile? Enter it again.' }),
      f('personal_email', 'Personal email', { required: true, type: 'email', pattern: 'email', autoComplete: 'email' }),
    ],
  },
  {
    id: 'ids',
    title: 'Driving licence and passport',
    fields: [
      f('custom_driving_licence_number', 'Driving licence number', { required: false, upper: true, hint: 'Only if you have a driving licence.' }),
      /* Passport: optional; Employee's own passport fields. */
      f('passport_number', 'Passport number', { required: false, upper: true, pattern: 'passport', hint: 'Only if you have a passport.' }),
      f('date_of_issue', 'Passport date of issue', { required: false, type: 'date', notFuture: true }),
      f('valid_upto', 'Passport date of expiry', { required: false, type: 'date', after: 'date_of_issue' }),
    ],
  },
  {
    id: 'bank',
    title: 'Bank account and EPF (Employee Provident Fund)',
    hint: 'Your salary is paid into this account.',
    fields: [
      f('bank_ac_no', 'Account number', { required: true, inputMode: 'numeric', pattern: 'account' }),
      /* A valid IFSC looks up the bank and branch (components/JoinerEnrollment.jsx lookupIfsc). */
      f('ifsc_code', 'IFSC code', { required: true, pattern: 'ifsc', upper: true, placeholder: 'SBIN0001234', lookup: 'ifsc', hint: 'Bank and branch fill in from the IFSC.' }),
      f('bank_name', 'Bank name', { required: true, type: 'combo', choices: BANKS, placeholder: 'Search your bank…' }),
      f('custom_bank_branch', 'Branch'),
      f('custom_bank_account_type', 'Account type', { type: 'select', choices: ACCOUNT_TYPES }),
      /* Read off the candidate's payslips by the careers portal. */
      fromApplication(f('provident_fund_account', 'UAN', { inputMode: 'numeric', pattern: 'uan' })),
    ],
  },
  { id: 'current', title: 'Local (current) address', fields: address('current').map(fromApplication) },
  /* The permanent address is the Aadhaar address too: not shown or asked (see fromServer). */
  { id: 'permanent', title: 'Permanent address', fields: address('permanent').map(fromApplication) },
  {
    id: 'family',
    title: 'Family details',
    fields: [
      ...parent('father', 'Father'),
      ...parent('mother', 'Mother'),
      f('custom_spouse_name', "Spouse's name", { when: married, onlyWhen: true, group: 'spouse', short: 'Name' }),
      f('custom_spouse_occupation', "Spouse's occupation", { when: married, onlyWhen: true, group: 'spouse', short: 'Occupation' }),
      f('custom_marriage_date', 'Marriage date', { type: 'date', when: married, onlyWhen: true, group: 'spouse' }),
    ],
  },
  {
    id: 'other',
    title: 'Other information',
    fields: [
      f('custom_languages_known', 'Languages known', { type: 'tags', choices: LANGUAGES, placeholder: 'Type a language, press Enter' }),
    ],
  },
  {
    id: 'emergency',
    title: 'Emergency contact',
    fields: [
      f('person_to_be_contacted', 'Name', { required: true }),
      f('relation', 'Relationship', { required: true, placeholder: 'Father, spouse…' }),
      f('emergency_phone_number', 'Mobile number', { required: true, type: 'tel', pattern: 'mobile', autoComplete: 'off' }),
    ],
  },
  /* EPF Form 11 — the parts not asked elsewhere (bank is above; the UAN comes from the payslips). */
  {
    id: 'epf',
    title: 'EPF (Employee Provident Fund) declaration — Form 11',
    hint: 'Your bank details above are part of this form too.',
    fields: [
      f('custom_epf_earlier_member', 'Were you earlier a member of the Employee Provident Fund (EPF) Scheme, 1952?', { type: 'select', choices: YES_NO }),
      f('custom_eps_earlier_member', 'Were you earlier a member of the Employee Pension Scheme (EPS), 1995?', { type: 'select', choices: YES_NO }),
      f('custom_previous_pf_number', 'UAN', { upper: true, hint: 'If yes to either question above.', when: earlierMember }),
      f('custom_previous_exit_date', 'Date of exit from previous job', { type: 'date', hint: 'If yes to either question above.', when: earlierMember }),
      f('custom_international_worker', 'Are you an international worker?', { type: 'select', choices: YES_NO }),
      f('custom_country_of_origin', 'Country of origin', { hint: 'If you are an international worker.', when: YES('custom_international_worker') }),
    ],
  },
  /* EPF Form 2 — the two "no family" certificates; the nominee lists are TABLES. */
  {
    id: 'nomination',
    title: 'EPF (Employee Provident Fund) nomination — Form 2',
    hint: 'Who receives your PF and pension in the event of your death.',
    fields: [
      f('custom_epf_no_family', 'I have no family as defined in para 2(g) of the Employee Provident Fund (EPF) Scheme', { type: 'select', choices: YES_NO }),
      f('custom_eps_no_family', 'I have no family as defined in para 2(vii) of the Employee Pension Scheme (EPS)', { type: 'select', choices: YES_NO }),
    ],
  },
  /* Medical insurance: married — spouse's date of birth and the children;
     otherwise one nominee. Pick a marital status (Personal details) first. */
  {
    id: 'insurance',
    title: 'Medical insurance',
    hint: 'Who your medical insurance covers. Depends on your marital status in Personal details.',
    fields: [
      f('custom_spouse_date_of_birth', "Spouse's date of birth", { type: 'date', notFuture: true, when: married, onlyWhen: true }),
      f('custom_children', 'Children', { type: 'select', choices: CHILDREN, when: married, onlyWhen: true }),
      ...child(1),
      ...child(2),
      ...child(3),
      f('custom_insurance_covered', 'Medical insurance covered person', { type: 'select', choices: INSURANCE_COVERED, when: notMarried, onlyWhen: true }),
      f('custom_insurance_nominee', 'Nominee', { type: 'select', choices: INSURANCE_NOMINEES, when: notMarried, onlyWhen: true, hint: 'Fills in the name and gender below from Family details.' }),
      f('custom_insurance_nominee_name', "Nominee's name", { when: notMarried, onlyWhen: true, group: 'nominee', short: 'Name' }),
      f('custom_insurance_nominee_gender', "Nominee's gender", { type: 'select', options: 'gender', when: notMarried, onlyWhen: true, group: 'nominee', short: 'Gender' }),
      f('custom_insurance_nominee_date_of_birth', "Nominee's date of birth", { type: 'date', notFuture: true, when: notMarried, onlyWhen: true, group: 'nominee', short: 'Date of birth' }),
    ],
  },
];

export const FIELDS = SECTIONS.flatMap((s) => s.fields);
const FIELD = Object.fromEntries(FIELDS.map((x) => [x.name, x]));
export const SECTION = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));

/* Repeating rows. `key` is the payload / answer key, `min` how many filled
   rows a submit needs (a number, or a function of the form), `minError` what
   to say when there are fewer, `gate` a switch that must be on for the table
   to count. Every column of a filled row is required unless it says otherwise. */
const minRows = (t, form) => (typeof t.min === 'function' ? t.min(form) : t.min ?? 0);
export { minRows };
export const TABLES = [
  {
    key: 'education',
    title: 'Educational background',
    hint: 'Graduation, PG and diplomas — highest first.',
    addLabel: 'Add another qualification',
    min: 1,
    minError: 'Add at least one qualification.',
    fields: [
      f('qualification', 'Graduation / PG / diploma', { required: true, placeholder: 'B.Pharm, M.Sc…' }),
      f('maj_opt_subj', 'Specialization'),
      f('class_per', 'Grade attained', { placeholder: 'First class, 78%…' }),
      f('school_univ', 'University and city', { required: true }),
      f('year_of_passing', 'Year of completion', { inputMode: 'numeric', pattern: 'year' }),
    ],
  },
  {
    key: 'experience',
    title: 'Previous experience',
    hint: 'Most recent job first.',
    addLabel: 'Add another job',
    min: 1,
    minError: 'Add your previous job, or choose "No" above.',
    gate: 'hasExperience',
    fields: [
      f('designation', 'Post held', { required: true }),
      f('custom_department', 'Department / function'),
      f('company_name', 'Company (name and size)', { required: true }),
      f('address', 'City'),
      f('total_experience', 'Tenure (years / months)', { placeholder: '2 years 3 months' }),
    ],
  },
  {
    key: 'epf_nominees',
    title: 'Part A: EPF (Employee Provident Fund) nominees',
    hint: 'Who receives your PF. Shares must add up to 100%.',
    addLabel: 'Add another nominee',
    min: 1,
    minError: 'Add at least one nominee.',
    fields: [
      f('nominee_name', 'Name of nominee', { required: true, family: true }),
      f('address', 'Address'),
      f('relationship', 'Relationship with you', { placeholder: 'Spouse, mother…' }),
      f('date_of_birth', 'Date of birth', { type: 'date' }),
      f('share_percent', 'Share of PF (%)', { inputMode: 'decimal', pattern: 'percent', placeholder: '100' }),
      f('guardian', 'Guardian if the nominee is a minor', { hint: 'Name, relationship and address — if the nominee is under 18.', when: (row) => ageOn(row?.date_of_birth) < 18 }),
    ],
  },
  {
    key: 'eps_family',
    title: 'Part B: EPS (Employee Pension Scheme) family members',
    hint: 'Family members eligible for widow / children pension.',
    addLabel: 'Add another family member',
    min: (form) => (YES('custom_eps_no_family')(form.values) ? 0 : 1),
    minError: 'Add your family members, or choose "Yes" for no family above.',
    fields: [
      f('member_name', 'Name of family member', { required: true, family: true }),
      f('address', 'Address'),
      f('date_of_birth', 'Date of birth', { type: 'date' }),
      f('relationship', 'Relationship with you'),
    ],
  },
];
export const TABLE = Object.fromEntries(TABLES.map((t) => [t.key, t]));

/* The family members named in Family details, to pick as an EPF nominee / EPS
   family member (a `family: true` column). Picking one fills the row's
   relationship and address too (the joiner's current address, from the Aadhaar). */
export function familyMembers(values = {}) {
  const v = (n) => clean(values[n]);
  const pin = v('fsl_current_pincode');
  const home = [v('fsl_current_address_line1'), v('fsl_current_address_line2'), v('custom_current_location'), v('fsl_current_city'), v('custom_current_district'), v('fsl_current_state')]
    .filter((x, i, all) => x && all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i) // city and district are often the same
    .join(', ') + (pin ? ` - ${pin}` : '');
  const people = [['father', 'Father'], ['mother', 'Mother']];
  if (married(values)) people.push(['spouse', 'Spouse']);
  return people
    .filter(([who]) => v(`custom_${who}_name`))
    .map(([who, relationship]) => ({ key: who, name: v(`custom_${who}_name`), relationship, address: home, dob: v(`custom_${who}_date_of_birth`) }));
}
/* Older names, kept for callers that use them. */
export const EDU_FIELDS = TABLE.education.fields;
export const EXP_FIELDS = TABLE.experience.fields;

/* Documents. `required`: true, false, or 'experience' (only with previous experience). */
export const DOCUMENTS = [
  { kind: 'photo', label: 'Passport-size photo', noun: 'passport-size photo', accept: '.jpg,.jpeg,.png', multiple: false, required: true, hint: 'JPG or PNG, plain background.' },
  { kind: 'aadhaar', label: 'Aadhaar card', noun: 'Aadhaar card copy', accept: '.pdf,.jpg,.jpeg,.png', multiple: true, required: true, hint: 'Front and back. PDF, JPG or PNG.' },
  { kind: 'pan', label: 'PAN card', noun: 'PAN card copy', accept: '.pdf,.jpg,.jpeg,.png', multiple: false, required: true, hint: 'PDF, JPG or PNG.' },
  { kind: 'driving_licence', label: 'Driving licence', noun: 'driving licence', accept: '.pdf,.jpg,.jpeg,.png', multiple: true, required: false, hint: 'Only if you have one. Front and back. PDF, JPG or PNG.' },
  { kind: 'passport', label: 'Passport', noun: 'passport', accept: '.pdf,.jpg,.jpeg,.png', multiple: true, required: false, hint: 'The photo page and the address page. PDF, JPG or PNG.' },
];
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/* The joiner signs the declaration by drawing on screen; the drawing is saved
   as a PNG document of kind 'signature' (not in DOCUMENTS: it is shown and
   required on the Declaration step). */
export const SIGNATURE_KIND = 'signature';
export const DECLARATION = 'I declare that the information given in this form is, to the best of my knowledge, correct. I understand that giving false information will make my application unacceptable and may lead to my dismissal.';

const PATTERNS = {
  mobile: [/^(\+?91[\s-]?)?[6-9]\d{9}$/, 'Enter a 10-digit mobile number.'],
  phone: [/^\+?[\d\s()-]{6,20}$/, 'Enter a phone number.'],
  email: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.'],
  pincode: [/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'],
  pan: [/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN is 5 letters, 4 digits, 1 letter — e.g. ABCDE1234F.'],
  ifsc: [/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC is 11 characters — e.g. SBIN0001234.'],
  account: [/^\d{9,18}$/, 'Account number is 9 to 18 digits.'],
  uan: [/^\d{12}$/, 'UAN is 12 digits.'],
  year: [/^(19|20)\d{2}$/, 'Enter a year, e.g. 2021.'],
  years: [/^\d{1,2}(\.\d{1,2})?$/, 'Enter years, e.g. 2 or 1.5.'],
  age: [/^\d{1,3}$/, 'Enter an age in years.'],
  count: [/^\d{1,2}$/, 'Enter a number.'],
  aadhaar: [/^[2-9]\d{11}$/, 'Aadhaar number is 12 digits.'],
  passport: [/^[A-Z][0-9]{7}$/, 'Passport number is 1 letter and 7 digits — e.g. A1234567.'],
  percent: [/^(100(\.0+)?|\d{1,2}(\.\d{1,2})?)$/, 'Enter a share from 0 to 100.'],
};

const clean = (v) => (v == null ? '' : String(v).trim());
const strip = (v) => clean(v).replace(/[\s-]/g, '');

/* A value as it is checked and sent: trimmed; codes upper-cased; phone and
   account numbers without spaces or dashes. */
export function normalizeValue(field, value) {
  const v = clean(value);
  if (!v) return '';
  if (field?.upper) return v.toUpperCase().replace(/\s/g, '');
  if (['mobile', 'account', 'uan', 'pincode', 'aadhaar'].includes(field?.pattern)) return strip(v);
  return v;
}

/* Whole years between an ISO date and today (or `now`). NaN if it isn't a date. */
export function ageOn(iso, now = new Date()) {
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return NaN;
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age -= 1;
  return age;
}

/* One field's error, or null. `required` is only enforced for a submit. */
export function fieldError(field, value, { submit = false, values = {} } = {}) {
  const v = normalizeValue(field, value);
  if (!v) return submit && isRequired(field, values) ? `${field.label} is required.` : null;
  const p = PATTERNS[field.pattern];
  if (p && !p[0].test(v)) return p[1];
  if (field.adult) { // the joiner's own date of birth — not a nominee's or family member's
    const age = ageOn(v);
    if (!(age >= 18 && age <= 70)) return 'Check your date of birth.';
  }
  if (field.notFuture && v > new Date().toISOString().slice(0, 10)) return `${field.label} can’t be in the future.`;
  if (field.after && clean(values[field.after]) && v <= clean(values[field.after])) return 'Date of expiry must be after the date of issue.';
  return null;
}

/* ---- the form state ---- */

export const emptyRow = (key) => Object.fromEntries(TABLE[key].fields.map((x) => [x.name, '']));
export const emptyEducation = () => emptyRow('education');
export const emptyExperience = () => emptyRow('experience');

const rowFilled = (row, fields) => fields.some((x) => clean(row[x.name]));
function pickStrings(row, fields) {
  return Object.fromEntries(fields.map((x) => [x.name, clean(row?.[x.name])]));
}

/* The server's answer → the form's state. */
export function fromServer(answer) {
  const values = {};
  for (const x of FIELDS) values[x.name] = clean(answer?.values?.[x.name]);
  /* The permanent address follows the current (Aadhaar) one, unless HR has entered a different one. */
  const sameAddress = Boolean(values.fsl_current_address_line1)
    && (!values.fsl_permanent_address_line1 || ADDRESS_PAIRS.every((p) => values[p.permanent] === values[p.current]));
  const tables = {};
  for (const t of TABLES) {
    const rows = (answer?.[t.key] ?? []).map((r) => ({ ...emptyRow(t.key), ...pickStrings(r, t.fields) }));
    tables[t.key] = rows.length ? rows : [emptyRow(t.key)];
  }
  /* EPS nominees follow the EPF nominees unless different ones were saved. */
  const epf = answer?.epf_nominees ?? [];
  const eps = answer?.eps_family ?? [];
  const epsSameAsEpf = !eps.length || (eps.length === epf.length
    && eps.every((r, i) => clean(r.member_name).toLowerCase() === clean(epf[i]?.nominee_name).toLowerCase()));
  return {
    values,
    sameAddress,
    epsSameAsEpf,
    hasExperience: (answer?.experience ?? []).length > 0,
    declaration: Boolean(answer?.declaration),
    ...tables,
  };
}

/* The form's state → the save payload:
   { values, declaration, education, experience, epf_nominees, eps_family }.
   With epsSameAsEpf, eps_family is the EPF nominees again (epfAsEps). */
export function toPayload(form) {
  const values = {};
  for (const x of FIELDS) values[x.name] = isShown(x, form.values) ? normalizeValue(x, form.values[x.name]) : '';
  if (form.sameAddress) {
    for (const p of ADDRESS_PAIRS) values[p.permanent] = values[p.current];
  }
  const payload = { values, declaration: Boolean(form.declaration) };
  for (const t of TABLES) {
    const on = !t.gate || form[t.gate];
    payload[t.key] = on
      ? (form[t.key] ?? [])
        .filter((r) => rowFilled(r, t.fields))
        .map((r) => Object.fromEntries(t.fields.map((x) => [x.name, normalizeValue(x, r[x.name])])))
      : [];
  }
  if (form.epsSameAsEpf) payload.eps_family = epfAsEps(payload.epf_nominees);
  return payload;
}

/* "Same as EPF nominee": the EPS rows are copies of the EPF nominee rows. */
export const epfAsEps = (rows) => rows.map((r) => ({
  member_name: r.nominee_name ?? '', address: r.address ?? '', date_of_birth: r.date_of_birth ?? '', relationship: r.relationship ?? '',
}));
/* Whether a table is asked on the form (the EPS one is not while it follows the EPF nominees). */
export const tableAsked = (t, form) => (!t.gate || Boolean(form[t.gate])) && !(t.key === 'eps_family' && form.epsSameAsEpf);

export const documentRequired = (doc, form) => doc.required === true || (doc.required === 'experience' && Boolean(form.hasExperience));

/* Every error in the form, keyed by "<field>", "<table>.<i>.<field>",
   "doc.<kind>", "declaration" or a table key ("education").
   A draft save only reports malformed values; a submit adds missing ones. */
export function validate(form, documents = {}, { submit = false } = {}) {
  const errors = {};
  const payload = toPayload(form);
  for (const x of FIELDS) {
    if (form.sameAddress && SECTION.permanent.fields.includes(x)) continue;
    if (!isShown(x, form.values) || x.fromApplication) continue; // fromApplication: not on the form, so nothing to fix
    const e = fieldError(x, form.values[x.name], { submit, values: form.values });
    if (e) errors[x.name] = e;
  }
  for (const t of TABLES) {
    if (!tableAsked(t, form)) continue;
    (form[t.key] ?? []).forEach((r, i) => {
      const filled = rowFilled(r, t.fields);
      for (const x of t.fields) {
        const e = fieldError(x, r[x.name], { submit: submit && filled, values: r });
        if (e) errors[`${t.key}.${i}.${x.name}`] = e;
      }
    });
    if (submit && payload[t.key].length < minRows(t, form)) errors[t.key] = t.minError;
  }
  /* Form 2 Part A: nominee shares add up to 100% (once any share is given). */
  const shares = payload.epf_nominees.map((r) => Number(r.share_percent)).filter((s) => s > 0); // ERP keeps an empty share as 0
  if (submit && shares.length && Math.abs(shares.reduce((sum, s) => sum + Number(s), 0) - 100) > 0.01) {
    errors.epf_nominees = 'Nominee shares must add up to 100%.';
  }
  if (submit) {
    for (const d of DOCUMENTS) {
      if (documentRequired(d, form) && !(documents[d.kind]?.length)) errors[`doc.${d.kind}`] = `Upload your ${d.noun ?? d.label}.`;
    }
    if (!form.declaration) errors.declaration = 'Please tick the declaration to submit.';
    if (!(documents[SIGNATURE_KIND]?.length)) errors.signature = 'Please sign the declaration to submit.';
  }
  return errors;
}

/* Which part of the form an error key belongs to — to say where the problems are. */
export function sectionOf(key) {
  if (key.startsWith('doc.')) return 'documents';
  if (key === 'declaration' || key === 'signature') return 'declaration';
  const table = TABLES.find((t) => key === t.key || key.startsWith(`${t.key}.`));
  if (table) return table.key;
  return SECTIONS.find((s) => s.fields.some((x) => x.name === key))?.id ?? null;
}

export function partTitle(id) {
  if (id === 'documents') return 'Documents';
  if (id === 'declaration') return 'Declaration';
  return TABLE[id]?.title ?? SECTION[id]?.title ?? null;
}

/* Parts done of all, for the progress line. Only parts that ask for something
   count; a part is done when none of its required entries is missing or wrong. */
export function progress(form, documents = {}) {
  const errors = validate(form, documents, { submit: true });
  const ids = [
    ...SECTIONS.filter((s) => s.fields.some((x) => isRequired(x, form.values)) && !(s.sameAs && form.sameAddress)).map((s) => s.id),
    ...TABLES.filter((t) => minRows(t, form) && tableAsked(t, form)).map((t) => t.key),
    'documents',
    'declaration',
  ];
  const bad = new Set(Object.keys(errors).map(sectionOf));
  return { done: ids.filter((id) => !bad.has(id)).length, total: ids.length };
}

export { FIELD };

/* "2026-12-15" → "15 Dec 2026". */
export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
