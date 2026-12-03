/* Seeded answers in the server script's shape, for the dev harness, Studio
   previews and tests. Fictional people only. */
import { FIELDS } from './fields';

const OPTIONS = {
  gender: ['Male', 'Female', 'Prefer not to say'],
  blood_group: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  marital_status: ['Single', 'Married', 'Divorced', 'Widowed'],
  bank_account_type: ['Savings', 'Current', 'Salary'],
};

const EMPTY_DOCS = {
  photo: [], passbook: [], driving_licence: [], passport: [], signature: [],
};

const base = {
  user: 'arun.k@example.com',
  employee: 'HR-EMP-00917',
  employee_name: 'Arun Kumar',
  date_of_joining: '2026-12-15',
  cutoff: '2026-12-02',
  eligible: true,
  submitted_on: null,
  declaration: false,
  options: OPTIONS,
};

const NO_TABLES = { education: [], experience: [], epf_nominees: [], eps_family: [] };

export function mockAnswer(scenario = 'partial') {
  if (scenario === 'no-employee') return { user: 'someone@example.com', cutoff: '2026-12-02', employee: null, eligible: false };
  if (scenario === 'not-eligible') {
    return { user: 'meena.r@example.com', cutoff: '2026-12-02', employee: 'HR-EMP-00412', employee_name: 'Meena R', date_of_joining: '2024-06-03', eligible: false };
  }
  const values = Object.fromEntries(FIELDS.map((x) => [x.name, '']));
  values.first_name = 'Arun';
  values.last_name = 'Kumar';
  // HR enters the name when creating the Employee, so the joiner isn't asked for it.
  if (scenario === 'new') return { ...base, prefilled: ['first_name', 'last_name'], values, ...NO_TABLES, documents: { ...EMPTY_DOCS } };

  const address = {
    address_line1: '12', address_line2: 'Example Street', location: 'Anna Nagar', city: 'Chennai', district: 'Chennai',
    state: 'Tamil Nadu', pincode: '600001', contact: '04420000000',
  };
  const filled = {
    ...values,
    gender: 'Male', date_of_birth: '1998-04-21', blood_group: 'O+', marital_status: 'Single',
    custom_identification_mark: 'A mole on the left cheek', custom_religion: 'Hindu',
    custom_position_applied_for: 'Business Executive', custom_total_experience: '3',
    custom_languages_known: 'Tamil, English',
    cell_number: '9876543210', fsl_whatsapp_number: '9876543210', personal_email: 'arun.k@example.com',
    custom_driving_licence_number: 'TN0120200012345',
    fsl_current_address_line1: address.address_line1, fsl_current_address_line2: address.address_line2, custom_current_location: address.location,
    fsl_current_city: address.city, custom_current_district: address.district, fsl_current_state: address.state, fsl_current_pincode: address.pincode,
    custom_local_contact_number: address.contact,
    fsl_permanent_address_line1: address.address_line1, fsl_permanent_address_line2: address.address_line2, custom_permanent_location: address.location,
    fsl_permanent_city: address.city, custom_permanent_district: address.district, fsl_permanent_state: address.state, fsl_permanent_pincode: address.pincode,
    custom_permanent_contact_number: address.contact,
    custom_father_name: 'R Kumar', custom_father_age: '58', custom_father_date_of_birth: '1968-06-15', custom_father_occupation: 'Retired', custom_father_dependent: 'Yes',
    custom_mother_name: 'S Lakshmi', custom_mother_age: '52', custom_mother_date_of_birth: '1974-02-11', custom_mother_occupation: 'Homemaker', custom_mother_dependent: 'Yes',
    custom_insurance_covered: 'Both', custom_insurance_nominee: 'Mother', custom_insurance_nominee_name: 'S Lakshmi', custom_insurance_nominee_gender: 'Female', custom_insurance_nominee_date_of_birth: '1974-02-11',
    custom_epf_earlier_member: 'Yes', custom_eps_earlier_member: 'Yes', custom_international_worker: 'No',
    provident_fund_account: '100200300400',
    custom_previous_pf_number: 'TNMAS00123450000012345', custom_previous_exit_date: '2026-10-31',
    custom_epf_no_family: 'No', custom_eps_no_family: 'No',
  };
  const education = [{ qualification: 'B.Pharm', maj_opt_subj: 'Pharmacology', class_per: '78%', school_univ: 'Example College of Pharmacy, Chennai', year_of_passing: '2020' }];
  const experience = [{ designation: 'Medical Representative', custom_department: 'Sales', company_name: 'Example Pharma Pvt Ltd (200 people)', address: 'Chennai', total_experience: '3 years' }];
  const epfNominees = [{ nominee_name: 'S Lakshmi', address: 'Chennai', relationship: 'Mother', date_of_birth: '1974-02-11', share_percent: '100', guardian: '' }];
  const epsFamily = [{ member_name: 'S Lakshmi', address: 'Chennai', date_of_birth: '1974-02-11', relationship: 'Mother' }];

  // Every answer filled in, not yet submitted (the tests walk and submit it).
  if (scenario === 'filled') return { ...mockAnswer('submitted'), submitted_on: null };
  if (scenario === 'complete') return { ...mockAnswer('submitted'), needed: false, missing: [] };
  if (scenario === 'submitted') {
    const doc = (n) => [{ name: `F-${n}`, file_name: `${n}.pdf`, file_url: '' }];
    return {
      ...base,
      submitted_on: '2026-11-20 10:42:00',
      declaration: true,
      values: {
        ...filled,
        bank_name: 'State Bank of India', bank_ac_no: '12345678901', ifsc_code: 'SBIN0001234', custom_bank_branch: 'Anna Nagar',
        custom_bank_account_type: 'Savings', person_to_be_contacted: 'R Kumar', relation: 'Father', emergency_phone_number: '9876500000',
      },
      ...NO_TABLES,
      education,
      experience,
      epf_nominees: epfNominees,
      eps_family: epsFamily,
      documents: {
        ...EMPTY_DOCS, photo: doc('photo'), driving_licence: doc('licence'), passbook: doc('passbook'),
        signature: [{ name: 'F-signature', file_name: 'signature.png', file_url: '' }],
      },
    };
  }
  return { ...base, // As a real joiner sees it: HR's entries plus everything the job application gave (the application has
    // only the current city of the address, so the rest of the address is still asked).
    prefilled: [
      'first_name', 'last_name', 'gender', 'date_of_birth',
      'personal_email', 'cell_number', 'fsl_current_city', 'custom_languages_known', 'custom_total_experience',
      'custom_position_applied_for', 'education', 'experience',
    ], values: filled, ...NO_TABLES, education, experience, documents: { ...EMPTY_DOCS, photo: [{ name: 'F-1', file_name: 'arun.jpg', file_url: '' }] } };
}
