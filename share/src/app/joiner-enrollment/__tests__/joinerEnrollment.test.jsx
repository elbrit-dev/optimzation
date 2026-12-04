import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { erpMessage, createErpClient, createMockClient } from '../data/client';
import { familyMembers, fieldError, fromServer, FIELD, nomineeFromFamily, progress, splitTags, toPayload, validate } from '../data/fields';
import { mockAnswer } from '../data/mockData';

vi.mock('@/app/graphql-playground/constants', () => ({
  getEndpointConfigFromUrlKeyAsync: async () => ({ endpointUrl: 'https://erp.test/api/method/graphql' }),
}));

const { JoinerEnrollment, CONTINUE_AFTER_MS } = await import('../components/JoinerEnrollment');

/* The welcome screen comes first; its button opens the form. */
const openForm = async () => fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));

describe('fields', () => {
  it('checks Indian formats and normalises them', () => {
    expect(fieldError(FIELD.ifsc_code, 'sbin0001234')).toBeNull();
    expect(fieldError(FIELD.ifsc_code, 'SBIN1001234')).toMatch(/IFSC/);
    expect(fieldError(FIELD.cell_number, '+91 98765-43210')).toBeNull();
    expect(fieldError(FIELD.cell_number, '12345')).toMatch(/mobile/);
    expect(fieldError(FIELD.fsl_current_pincode, '060001')).toMatch(/pincode/);
  });

  it('only demands required fields on submit', () => {
    expect(fieldError(FIELD.bank_name, '', { submit: false })).toBeNull();
    expect(fieldError(FIELD.bank_name, '', { submit: true })).toMatch(/required/);
  });

  it('copies the current address to permanent when they are the same', () => {
    const form = fromServer(mockAnswer('partial'));
    expect(form.sameAddress).toBe(true);
    form.values.fsl_current_city = 'Madurai';
    const payload = toPayload(form);
    expect(payload.values.fsl_permanent_city).toBe('Madurai');
  });

  it('sends upper-case codes, digits-only numbers, and no empty rows', () => {
    const form = fromServer(mockAnswer('new'));
    form.values.ifsc_code = ' sbin0001234 ';
    form.values.cell_number = '98765 43210';
    form.experience = [{ company_name: 'X', designation: 'Y', total_experience: '' }];
    const payload = toPayload(form);
    expect(payload.values.ifsc_code).toBe('SBIN0001234');
    expect(payload.values.cell_number).toBe('9876543210');
    expect(payload.education).toEqual([]);
    expect(payload.experience).toEqual([]); // hasExperience is off
  });

  it('asks for the Aadhaar and PAN copies, not payslips or an experience letter', () => {
    const form = fromServer(mockAnswer('partial'));
    const errors = validate(form, {}, { submit: true });
    for (const kind of ['aadhaar', 'pan']) expect(errors[`doc.${kind}`]).toBeTruthy();
    for (const kind of ['payslip', 'experience_letter']) expect(errors[`doc.${kind}`]).toBeUndefined();
    expect(FIELD.pan_number).toBeUndefined();
    expect(FIELD.custom_aadhaar_number).toBeUndefined();
  });

  it('needs the declaration ticked to submit', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    form.declaration = false;
    expect(Object.keys(validate(form, a.documents, { submit: true }))).toEqual(['declaration']);
    expect(validate(form, a.documents, { submit: false })).toEqual({});
  });

  it('sends the extra tables and family answers from the PDF form', () => {
    const payload = toPayload(fromServer(mockAnswer('submitted')));
    expect(payload.siblings).toBeUndefined(); // brothers / sisters are no longer asked
    expect(payload.values.custom_father_dependent).toBe('Yes');
    expect(payload.declaration).toBe(true);
  });

  it('collects Form 11 and Form 2: EPF history and nominees', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    const payload = toPayload(form);
    expect(payload.values.custom_epf_earlier_member).toBe('Yes');
    expect(payload.epf_nominees[0]).toMatchObject({ nominee_name: 'S Lakshmi', share_percent: '100' });
    expect(payload.eps_family[0].member_name).toBe('S Lakshmi');
  });

  it('EPS nominee: same as the EPF nominee, or different ones', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    expect(form.epsSameAsEpf).toBe(true); // the saved EPS rows match the EPF nominees
    form.epf_nominees = [{ ...form.epf_nominees[0], nominee_name: 'R Kumar', relationship: 'Father' }];
    form.eps_family = [{ member_name: '', address: '', date_of_birth: '', relationship: '' }];
    expect(toPayload(form).eps_family).toEqual([{ member_name: 'R Kumar', address: 'Chennai', date_of_birth: '1974-02-11', relationship: 'Father' }]);
    expect(validate(form, a.documents, { submit: true }).eps_family).toBeUndefined();
    form.epsSameAsEpf = false; // Different: the EPS table is asked
    expect(validate(form, a.documents, { submit: true }).eps_family).toMatch(/family members/);
    expect(fromServer({ ...a, eps_family: [{ member_name: 'P Devi' }] }).epsSameAsEpf).toBe(false);

  });

  it('requires every field, and the conditional ones only when they apply', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    const check = () => validate(form, a.documents, { submit: true });
    expect(check()).toEqual({});
    for (const name of ['custom_birth_place', 'custom_number_of_children']) expect(FIELD[name]).toBeUndefined();

    form.values.custom_religion = '';
    expect(check().custom_religion).toMatch(/required/);
    form.values.custom_religion = 'Hindu';

    form.values.marital_status = 'Married'; // single → married: spouse details now needed
    expect(Object.keys(check())).toEqual(expect.arrayContaining(['custom_spouse_name', 'custom_marriage_date']));
    form.values.marital_status = 'Single';

    form.values.custom_epf_earlier_member = 'No';
    form.values.custom_eps_earlier_member = 'No';
    form.values.provident_fund_account = '';
    form.values.custom_previous_pf_number = '';
    expect(check()).toEqual({}); // a first job needs no UAN or previous PF number
  });

  it('no longer asks for nationality or references', () => {
    expect(FIELD.custom_nationality).toBeUndefined();
    const payload = toPayload(fromServer(mockAnswer('submitted')));
    expect(payload.references).toBeUndefined();
    expect('custom_nationality' in payload.values).toBe(false);
  });

  it('shows and saves spouse details only when married', () => {
    const form = fromServer(mockAnswer('submitted'));
    form.values.marital_status = 'Married';
    form.values.custom_spouse_name = 'R Devi';
    expect(toPayload(form).values.custom_spouse_name).toBe('R Devi');
    form.values.marital_status = 'Divorced';
    expect(toPayload(form).values.custom_spouse_name).toBe(''); // hidden, so cleared
    expect(validate(form, {}, { submit: true }).custom_spouse_name).toBeUndefined();
  });

  it('hides the spouse fields on screen unless married', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'new', delay: 0 })} />);
    await openForm();
    expect(await screen.findByText(/parts complete/)).toBeTruthy();
    expect(screen.queryByLabelText(/Spouse's name/i)).toBeNull();
    expect(screen.queryByText(/^References$/)).toBeNull();
    expect(screen.queryByLabelText(/Nationality/i)).toBeNull();
  });

  it('asks for a guardian only when the nominee is a minor', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    form.epf_nominees[0].date_of_birth = '2015-06-01';
    expect(validate(form, a.documents, { submit: true })['epf_nominees.0.guardian']).toMatch(/required/);
    form.epf_nominees[0].guardian = 'R Kumar, father, Chennai';
    expect(validate(form, a.documents, { submit: true })).toEqual({});
  });

  it('needs PF nominee shares to add up to 100%', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    form.epf_nominees = [
      { ...form.epf_nominees[0], share_percent: '60' },
      { nominee_name: 'R Kumar', address: 'Chennai', relationship: 'Father', date_of_birth: '1968-05-01', share_percent: '30', guardian: '' },
    ];
    expect(validate(form, a.documents, { submit: true }).epf_nominees).toMatch(/100%/);
    form.epf_nominees[1].share_percent = '40';
    expect(validate(form, a.documents, { submit: true })).toEqual({});
  });

  it('a complete submission has no errors and every section done', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    expect(validate(form, a.documents, { submit: true })).toEqual({});
    const p = progress(form, a.documents);
    expect(p.done).toBe(p.total);
  });
});

describe('ERP client', () => {
  it('reads frappe.throw text out of _server_messages', () => {
    const json = { exc_type: 'ValidationError', _server_messages: JSON.stringify([JSON.stringify({ message: 'Please fill in: <b>PAN</b>' })]) };
    expect(erpMessage(json, 417)).toBe('Please fill in: PAN');
  });

  it('calls the server script as the user, with the save as form data', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: { ok: 1 } }) }));
    const client = createErpClient({ endpointUrl: 'https://erp.test/api/method/graphql', token: 'k:s', fetchImpl });
    await client.save({ values: { first_name: 'A' } }, { submit: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://erp.test/api/method/elbrit_joiner_enrollment');
    expect(init.headers.Authorization).toBe('token k:s');
    const body = new URLSearchParams(init.body);
    expect(body.get('action')).toBe('save');
    expect(body.get('submit')).toBe('1');
    expect(JSON.parse(body.get('data')).values.first_name).toBe('A');
  });
});

describe('<JoinerEnrollment>', () => {
  it('welcomes the joiner first, and the button opens the form', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    expect(await screen.findByRole('heading', { name: /Welcome to Elbrit, Arun/ })).toBeTruthy();
    expect(screen.queryByText(/Joining on/)).toBeNull(); // no joining-date chip or intro text on the welcome screen
    expect(screen.queryByText(/glad you’re joining us/)).toBeNull();
    expect(screen.getByText(/\d+ of \d+ parts already done/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull(); // the form isn't open yet
    await openForm();
    expect(await screen.findByRole('button', { name: 'Next' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Welcome to Elbrit/ })).toBeNull();
  });

  it('can skip the welcome screen', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} showWelcome={false} />);
    expect(await screen.findByRole('button', { name: 'Next' })).toBeTruthy();
  });

  it('shows the form to an upcoming joiner', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    await openForm();
    expect(await screen.findByText(/parts complete/)).toBeTruthy();
    expect(screen.getByText(/joining 15 Dec 2026/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Next' })).toBeTruthy();
  });

  it('does not ask again for what we already know (application and HR)', async () => {
    const { unmount } = render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    await openForm();
    expect(await screen.findByRole('button', { name: 'Next' })).toBeTruthy();
    expect(screen.queryByText(/so we haven’t asked for them again/)).toBeNull(); // no intro sentences
    expect(screen.queryByRole('button', { name: 'Save progress' })).toBeNull(); // Next and Back save the draft
    expect(screen.queryByLabelText('Personal email')).toBeNull(); // from the application → hidden
    expect(screen.queryByLabelText('Mobile number')).toBeNull();
    expect(screen.queryByText('Educational background')).toBeNull();
    expect(screen.queryByLabelText('First name')).toBeNull(); // entered by HR → hidden
    // "Date of birth" also labels the nominee / family rows; the joiner's own one is the extra one.
    const personal = () => within(screen.getByRole('region', { name: 'Personal details' }));
    expect(personal().queryByLabelText('Date of birth')).toBeNull();
    expect(screen.getByLabelText('WhatsApp number')).toBeTruthy(); // not known yet → still asked
    expect(screen.queryByText('Previous experience')).toBeNull(); // from the application → hidden
    // The current address and the UAN come from the application (Aadhaar, payslips): never asked.
    expect(screen.queryByRole('region', { name: 'Local (current) address' })).toBeNull();
    expect(screen.queryByLabelText('UAN')).toBeNull();
    unmount();
    render(<JoinerEnrollment client={createMockClient({ scenario: 'new', delay: 0 })} />);
    await openForm();
    await screen.findByText(/parts complete/);
    expect(screen.queryByLabelText('First name')).toBeNull();
    expect(screen.getByLabelText('Personal email')).toBeTruthy();
    expect(personal().getByLabelText('Date of birth')).toBeTruthy(); // known but empty → still asked
  });

  it('still shows a prefilled field whose value needs fixing', async () => {
    const client = createMockClient({ scenario: 'partial', delay: 0 });
    const load = client.load.bind(client);
    client.load = async () => { const a = await load(); a.values.cell_number = '12345'; return a; };
    render(<JoinerEnrollment client={client} />);
    await openForm();
    expect(await screen.findByLabelText('Mobile number')).toBeTruthy();
    expect(screen.queryByLabelText('Personal email')).toBeNull();
  });

  it('shows nothing to an existing employee', async () => {
    const onStatus = vi.fn();
    const { container } = render(<JoinerEnrollment client={createMockClient({ scenario: 'not-eligible', delay: 0 })} onStatus={onStatus} />);
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith({ eligible: false, needed: false, missing: [] }));
    expect(container.innerHTML).toBe('');
  });

  it('shows nothing when no field is missing', async () => {
    const onStatus = vi.fn();
    const { container } = render(<JoinerEnrollment client={createMockClient({ scenario: 'complete', delay: 0 })} onStatus={onStatus} />);
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith({ eligible: true, needed: false, missing: [] }));
    expect(container.innerHTML).toBe('');
  });

  it('shows nothing when no employee is linked to the login, and reports not needed', async () => {
    const onStatus = vi.fn();
    const { container } = render(<JoinerEnrollment client={createMockClient({ scenario: 'no-employee', delay: 0 })} onStatus={onStatus} />);
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith({ eligible: false, needed: false, missing: [] }));
    expect(container.innerHTML).toBe('');
  });

  it('shows nothing while loading (no "Joining details" flash before the gate decides)', async () => {
    const { container } = render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 50 })} />);
    expect(container.innerHTML).toBe('');
    expect(screen.queryByText(/Joining details|Loading your details/)).toBeNull();
    await screen.findByRole('button', { name: /enrollment form/i });
  });

  it('refuses to submit an incomplete form and says where', async () => {
    const client = createMockClient({ scenario: 'new', delay: 0 });
    const save = vi.spyOn(client, 'save');
    render(<JoinerEnrollment client={client} />);
    await openForm();
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByText(/Please check: /)).toBeTruthy(); // step 1 isn't complete
    expect(save).not.toHaveBeenCalled();
  });

  it('submits a complete form and shows the thank-you card', async () => {
    const answer = mockAnswer('submitted');
    const client = createMockClient({ scenario: 'filled', delay: 0 });
    const onSubmitted = vi.fn();
    render(<JoinerEnrollment client={client} onSubmitted={onSubmitted} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    // 1 Personal → 2 Bank & family → 3 EPF → 4 Medical insurance → 5 Documents → 6 Declaration, waiting for each step.
    for (const arrived of ['Bank name', /Were you earlier a member of the Employee Provident Fund \(EPF\) Scheme/]) {
      fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
      await screen.findByLabelText(arrived);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByLabelText('Medical insurance covered person');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText(/Up to 5 MB each/);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith({ employee: answer.employee, live: false }));
    expect(await screen.findByText(/your details are with HR/)).toBeTruthy();
  });

  it('as a gate: reports once per load (not after the submit) and Continue calls onDone', async () => {
    const client = createMockClient({ scenario: 'filled', delay: 0 });
    const onStatus = vi.fn();
    const onDone = vi.fn();
    render(<JoinerEnrollment client={client} onStatus={onStatus} onDone={onDone} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    for (const arrived of ['Bank name', /Were you earlier a member of the Employee Provident Fund \(EPF\) Scheme/]) {
      fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
      await screen.findByLabelText(arrived);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByLabelText('Medical insurance covered person');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText(/Up to 5 MB each/);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(/your details are with HR/)).toBeTruthy();
    expect(onStatus).toHaveBeenCalledTimes(1);
    // The big tick shows on its own first; Continue appears a few seconds later.
    expect(screen.getByText('Submitted')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }, { timeout: CONTINUE_AFTER_MS + 1500 }));
    expect(onDone).toHaveBeenCalledTimes(1);
  }, 15000);

  it('a form submitted earlier shows Continue at once; without onDone it opens the dashboard', async () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } });
    try {
      render(<JoinerEnrollment client={createMockClient({ scenario: 'submitted', delay: 0 })} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
      expect(assign).toHaveBeenCalledWith('/');
      // Submitted is final: nothing to edit.
      expect(screen.queryByRole('button', { name: 'Edit my details' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });

  it('as a gate: a failed load reports needed: false so nobody is stuck', async () => {
    const client = { live: true, load: () => Promise.reject(new Error('ERP down')), save: vi.fn(), upload: vi.fn() };
    const onStatus = vi.fn();
    render(<JoinerEnrollment client={client} onStatus={onStatus} />);
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith({ eligible: false, needed: false, missing: [], error: 'ERP down' }));
  });

  it('goes through the six steps with Next and Back', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'filled', delay: 0 })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    const steps = screen.getByRole('list', { name: 'Enrollment steps' });
    const current = () => within(steps).getAllByRole('button').find((b) => b.getAttribute('aria-current') === 'step').getAttribute('aria-label');
    expect(within(steps).getAllByRole('button')).toHaveLength(6);
    expect(current()).toMatch(/Personal details/);
    expect(screen.getByLabelText('Religion')).toBeTruthy(); // step 1: personal, contact, driving licence
    expect(screen.queryByLabelText('Bank name')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('Bank name')).toBeTruthy(); // step 2: bank, family, emergency contact
    expect(current()).toMatch(/Bank & family/);
    expect(screen.getByLabelText("Father's name")).toBeTruthy();
    expect(screen.queryByLabelText('Religion')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText(/Were you earlier a member of the Employee Provident Fund \(EPF\) Scheme/)).toBeTruthy(); // step 3: EPF
    expect(screen.getByText('Part A: EPF (Employee Provident Fund) nominees')).toBeTruthy();
    expect(current()).toMatch(/EPF/);
    expect(screen.queryByLabelText('Medical insurance covered person')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('Medical insurance covered person')).toBeTruthy(); // step 4: medical insurance
    expect(current()).toMatch(/Medical insurance/);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('Part A: EPF (Employee Provident Fund) nominees');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByLabelText('Bank name')).toBeTruthy();
  });

  it('goes back from the first step to the welcome screen, keeping what was typed', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    await openForm();
    fireEvent.change(await screen.findByLabelText('Religion'), { target: { value: 'Christian' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: /Welcome to Elbrit/ })).toBeTruthy();
    await openForm();
    expect((await screen.findByLabelText('Religion')).value).toBe('Christian'); // saved as a draft on the way out
  });

  it('the back gesture steps back inside the form and never leaves the page', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    await openForm();
    await screen.findByLabelText('Religion');
    window.history.back(); // the phone's back gesture: form -> welcome
    expect(await screen.findByRole('heading', { name: /Welcome to Elbrit/ })).toBeTruthy();
    window.history.back(); // again, on the welcome screen: stays
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole('heading', { name: /Welcome to Elbrit/ })).toBeTruthy();
  });

  it('shows the Elbrit logo', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    expect(await screen.findByAltText('Elbrit Life Sciences')).toBeTruthy();
  });

  it('asks for neither address: both come from the Aadhaar', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'partial', delay: 0 })} />);
    await openForm();
    await screen.findByRole('button', { name: 'Next' });
    expect(screen.queryByText('Permanent address')).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Same as current address' })).toBeNull();
    expect(screen.queryByLabelText('Door no. / building')).toBeNull();
    expect(screen.queryByText('I have worked before', { selector: 'label' })).toBeNull(); // experience came from the application
  });

  it('saves the Aadhaar address as the permanent one too, unless HR entered another', () => {
    const form = fromServer(mockAnswer('partial'));
    form.values.fsl_permanent_address_line1 = '';
    form.values.fsl_permanent_city = '';
    const fresh = fromServer({ ...mockAnswer('partial'), values: form.values });
    expect(toPayload(fresh).values.fsl_permanent_city).toBe('Chennai');
    const hr = mockAnswer('partial');
    hr.values = { ...hr.values, fsl_permanent_address_line1: '7', fsl_permanent_city: 'Madurai' };
    expect(toPayload(fromServer(hr)).values.fsl_permanent_city).toBe('Madurai');
    expect(validate(fromServer(hr), {}, { submit: true }).fsl_permanent_pincode).toBeUndefined();
  });

  it('labels its switches with visible text that also flips them', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'new', delay: 0 })} />);
    await openForm();
    const worked = await screen.findByRole('switch', { name: 'I have worked before' });
    expect(worked.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByText('I have worked before', { selector: 'label' }));
    expect(worked.getAttribute('aria-checked')).toBe('true');
  });

  it('names missing documents properly', () => {
    const form = fromServer(mockAnswer('new'));
    const errors = validate(form, {}, { submit: true });
    expect(errors['doc.photo']).toBe('Upload your passport-size photo.');
    expect(errors['doc.aadhaar']).toBe('Upload your Aadhaar card copy.');
    expect(errors['doc.pan']).toBe('Upload your PAN card copy.');
    expect(errors['doc.passbook']).toBeUndefined(); // no longer asked
    expect(errors['doc.driving_licence']).toBeUndefined(); // optional
    expect(errors.custom_driving_licence_number).toBeUndefined();
  });

  it('shows nothing without a token, and reports not needed after a short grace', async () => {
    vi.useFakeTimers();
    const onStatus = vi.fn();
    const { container } = render(<JoinerEnrollment onStatus={onStatus} />);
    expect(container.innerHTML).toBe('');
    expect(onStatus).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2100);
    expect(onStatus).toHaveBeenCalledWith({ eligible: false, needed: false, missing: [], error: 'not signed in' });
    vi.useRealTimers();
  });
});

describe('removed parts', () => {
  it('no longer has the widow pension nominee or the Form 11 / Form 2 uploads (the passport is optional)', () => {
    const payload = toPayload(fromServer(mockAnswer('submitted')));
    expect(payload.eps_widow_nominees).toBeUndefined();
    const errors = validate(fromServer(mockAnswer('new')), {}, { submit: true });
    for (const kind of ['form_11', 'form_2', 'passport']) expect(errors[`doc.${kind}`]).toBeUndefined();
  });

  it('still saves the current address and UAN from the application, without asking for them', () => {
    const form = fromServer(mockAnswer('partial'));
    form.values.fsl_current_pincode = '';
    form.values.provident_fund_account = '';
    const errors = validate(form, {}, { submit: true });
    expect(errors.fsl_current_pincode).toBeUndefined();
    expect(errors.provident_fund_account).toBeUndefined();
    expect(toPayload(fromServer(mockAnswer('partial'))).values.fsl_current_city).toBe('Chennai');
  });
});

describe('easier controls', () => {
  it('offers fixed lists for religion and account type (Savings or Salary only)', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'filled', delay: 0 })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    const religion = screen.getByLabelText('Religion');
    expect(religion.tagName).toBe('SELECT');
    expect([...religion.options].map((o) => o.value)).toContain('Christian');
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    const type = await screen.findByLabelText('Account type');
    expect([...type.options].map((o) => o.value).filter(Boolean)).toEqual(['Savings', 'Salary']);
  });

  it('keeps languages as chips and saves them as one list', async () => {
    expect(splitTags('Tamil, English;tamil , ')).toEqual(['Tamil', 'English', 'tamil']);
    render(<JoinerEnrollment client={createMockClient({ scenario: 'filled', delay: 0 })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    expect(screen.getByRole('button', { name: 'Remove Tamil' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Hindi/ }));
    expect(screen.getByRole('button', { name: 'Remove Hindi' })).toBeTruthy();
    const input = screen.getByLabelText('Languages known');
    fireEvent.change(input, { target: { value: 'kannada' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Remove Kannada' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove English' }));
    expect(screen.queryByRole('button', { name: 'Remove English' })).toBeNull();
  });

  it('searches the bank list, and a valid IFSC fills the bank and branch', async () => {
    const lookupIfsc = vi.fn(async () => ({ bank: 'HDFC Bank', branch: 'Anna Nagar, Chennai' }));
    const client = { ...createMockClient({ scenario: 'filled', delay: 0 }), lookupIfsc };
    render(<JoinerEnrollment client={client} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    const bank = await screen.findByRole('combobox', { name: 'Bank name' });
    fireEvent.change(bank, { target: { value: 'karur' } });
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Karur Vysya Bank' }));
    expect(bank.value).toBe('Karur Vysya Bank');
    fireEvent.change(screen.getByLabelText('IFSC code'), { target: { value: 'hdfc0001234' } });
    await waitFor(() => expect(lookupIfsc).toHaveBeenCalledWith('HDFC0001234'));
    await waitFor(() => expect(screen.getByLabelText('Branch').value).toBe('Anna Nagar, Chennai'));
    expect(screen.getByRole('combobox', { name: 'Bank name' }).value).toBe('HDFC Bank');
  });

  it('shows father, mother and spouse each in their own block', async () => {
    const client = createMockClient({ scenario: 'filled', delay: 0 });
    render(<JoinerEnrollment client={client} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    fireEvent.change(screen.getByLabelText('Marital status'), { target: { value: 'Married' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    for (const who of ['Father', 'Mother', 'Spouse']) expect(await screen.findByRole('group', { name: who })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Father' })).getByLabelText("Father's name").value).toBe('R Kumar');
  });

  it('picks EPF nominees from the family, filling relationship and address', () => {
    const values = { ...fromServer(mockAnswer('submitted')).values, marital_status: 'Married', custom_spouse_name: 'P Devi' };
    const family = familyMembers(values);
    expect(family.map((m) => `${m.name}/${m.relationship}`)).toEqual(['R Kumar/Father', 'S Lakshmi/Mother', 'P Devi/Spouse']);
    expect(familyMembers({ ...values, marital_status: 'Single' }).map((m) => m.key)).toEqual(['father', 'mother']);
  });

  it('fills a nominee row when a family member is chosen', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'filled', delay: 0 })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByLabelText('Bank name');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const pick = await screen.findByLabelText('Name of nominee');
    expect(pick.tagName).toBe('SELECT');
    expect(pick.value).toBe('mother'); // the saved nominee, S Lakshmi
    fireEvent.change(pick, { target: { value: 'father' } });
    const part = screen.getByRole('region', { name: 'Part A: EPF (Employee Provident Fund) nominees' });
    expect(within(part).getByLabelText(/Relationship with you/).value).toBe('Father');
    fireEvent.change(pick, { target: { value: '__other' } });
    expect(within(part).getByLabelText('Name').value).toBe('');
  });
});

/* Edit a submitted (complete) sample form and walk to step `n` (0-based). */
async function openStep(client, n) {
  render(<JoinerEnrollment client={client} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
  const arrive = ['Bank name', /Were you earlier a member of the Employee Provident Fund \(EPF\) Scheme/, 'Medical insurance covered person', /Up to 5 MB each/, /^I declare/];
  for (let i = 0; i < n; i += 1) {
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    if (i < 3) await screen.findByLabelText(arrive[i]);
    else await screen.findByText(arrive[i]);
  }
}

describe('abbreviations, document view and e-signature', () => {
  it('spells out EPF and EPS', async () => {
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 2);
    expect(screen.getByText('EPF (Employee Provident Fund) declaration — Form 11')).toBeTruthy();
    expect(screen.getByText('EPF (Employee Provident Fund) nomination — Form 2')).toBeTruthy();
    expect(screen.getByText('EPS (Employee Pension Scheme) nominee')).toBeTruthy();
    /* Same as EPF nominee is on: the EPS table shows only after choosing Different. */
    expect(screen.queryByText('Part B: EPS (Employee Pension Scheme) family members')).toBeNull();
    fireEvent.click(screen.getByText('Same as EPF nominee', { selector: 'label' }));
    expect(screen.getByText('Part B: EPS (Employee Pension Scheme) family members')).toBeTruthy();
    expect(screen.getByLabelText(/Employee Pension Scheme \(EPS\), 1995/)).toBeTruthy();
  });

  it('needs a signature to submit, on the Declaration step', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    const docs = { ...a.documents, signature: [] };
    expect(Object.keys(validate(form, docs, { submit: true }))).toEqual(['signature']);
    expect(validate(form, docs, { submit: false })).toEqual({});
    expect(progress(form, docs).done).toBe(progress(form, docs).total - 1);
  });

  it('lets the joiner view a document they just uploaded', async () => {
    const createObjectURL = vi.fn(() => 'blob:licence');
    globalThis.URL.createObjectURL = createObjectURL;
    globalThis.URL.revokeObjectURL = vi.fn();
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 4);
    const input = document.querySelectorAll('input[type="file"]')[3]; // driving licence (after photo, Aadhaar, PAN)
    const file = new File(['png'], 'licence-back.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(await screen.findByRole('button', { name: 'View licence-back.png' }));
    expect(await screen.findByAltText('licence-back.png')).toBeTruthy();
    expect(createObjectURL).toHaveBeenCalledWith(file); // shown from the device, nothing fetched
    expect(screen.getByText(/Check this is the right document/)).toBeTruthy();
  });

  it('says so when an earlier upload cannot be opened', async () => {
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 4);
    fireEvent.click(screen.getByRole('button', { name: 'View licence.pdf' }));
    expect(await screen.findByText('The sample has no file to show.')).toBeTruthy();
  });

  it('draws and saves a signature as a PNG document', async () => {
    const client = createMockClient({ scenario: 'filled', delay: 0 });
    client.load = (load => async () => ({ ...(await load()), documents: { ...(await load()).documents, signature: [] } }))(client.load);
    const upload = vi.spyOn(client, 'upload');
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb) { cb(new Blob(['png'], { type: 'image/png' })); });
    await openStep(client, 5);
    const save = screen.getByRole('button', { name: 'Save signature' });
    expect(save.disabled).toBe(true); // nothing drawn yet
    const pad = screen.getByRole('img', { name: 'Signature pad' });
    fireEvent.pointerDown(pad, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(pad, { clientX: 40, clientY: 30 });
    fireEvent.pointerUp(pad);
    fireEvent.click(screen.getByRole('button', { name: 'Save signature' }));
    await screen.findByText('Signed');
    expect(upload).toHaveBeenCalledWith('signature', expect.any(File));
    expect(upload.mock.calls[0][1].name).toBe('signature.png');
    expect(screen.getByRole('button', { name: 'View signature' })).toBeTruthy();
    toBlob.mockRestore();
  });

  it('reads an uploaded file back with the joiner’s own token', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['%PDF'], { type: 'application/pdf' }) }));
    const client = createErpClient({ endpointUrl: 'https://erp.test/api/method/graphql', token: 'key:secret', fetchImpl });
    const blob = await client.fetchFile({ file_url: '/private/files/enroll-passbook-a.pdf' });
    expect(blob.type).toBe('application/pdf');
    expect(fetchImpl.mock.calls[0][0]).toBe('https://erp.test/private/files/enroll-passbook-a.pdf');
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toMatch(/key:secret/);
  });
});

describe('passport, other languages, emergency mobile', () => {
  it('asks for the passport, optional, and checks its dates', () => {
    const v = { date_of_issue: '2020-05-01' };
    expect(fieldError(FIELD.passport_number, '', { submit: true })).toBeNull();
    expect(fieldError(FIELD.valid_upto, '', { submit: true })).toBeNull();
    expect(fieldError(FIELD.passport_number, 'a1234567')).toBeNull();
    expect(fieldError(FIELD.passport_number, '1234567')).toMatch(/1 letter and 7 digits/);
    expect(fieldError(FIELD.valid_upto, '2019-01-01', { values: v })).toMatch(/after the date of issue/);
    expect(fieldError(FIELD.valid_upto, '2030-04-30', { values: v })).toBeNull();
    expect(fieldError(FIELD.date_of_issue, '2999-01-01')).toMatch(/future/);
    const a = mockAnswer('submitted');
    expect(validate(fromServer(a), a.documents, { submit: true })).toEqual({}); // no passport needed
  });

  it('shows the passport on Personal details and as an optional document', async () => {
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 0);
    expect(screen.getByLabelText(/^Passport number/)).toBeTruthy();
    expect(screen.getByLabelText(/^Passport date of issue/)).toBeTruthy();
    expect(screen.getByLabelText(/^Passport date of expiry/)).toBeTruthy();
    cleanup();
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 4);
    expect(screen.getByText('Passport (optional)')).toBeTruthy();
  });

  it('calls the emergency contact number a mobile number', async () => {
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 1);
    const emergency = within(screen.getByRole('region', { name: 'Emergency contact' }));
    expect(emergency.getByLabelText('Mobile number')).toBeTruthy();
    expect(screen.queryByLabelText('Telephone')).toBeNull();
  });

  it('adds a language that is not in the list through Others', async () => {
    await openStep(createMockClient({ scenario: 'filled', delay: 0 }), 0);
    fireEvent.click(screen.getByRole('button', { name: 'Others' }));
    fireEvent.change(screen.getByLabelText('Other language'), { target: { value: 'sourashtra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('button', { name: 'Remove Sourashtra' })).toBeTruthy();
    expect(screen.queryByLabelText('Other language')).toBeNull();
  });

  it('no longer says HR will contact the joiner', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'submitted', delay: 0 })} />);
    expect(await screen.findByText(/^Sent /)).toBeTruthy();
    expect(screen.queryByText(/HR will contact you/)).toBeNull();
  });
});

describe('medical insurance', () => {
  it("asks for the father's and mother's dates of birth and uses them for nominees", () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    form.values.custom_father_date_of_birth = '';
    expect(validate(form, a.documents, { submit: true }).custom_father_date_of_birth).toMatch(/required/);
    expect(fieldError(FIELD.custom_mother_date_of_birth, '2999-01-01')).toMatch(/future/);
    form.values.custom_father_date_of_birth = '1968-06-15';
    expect(familyMembers(form.values).find((m) => m.key === 'father').dob).toBe('1968-06-15');
    expect(nomineeFromFamily('Father', form.values)).toEqual({ custom_insurance_nominee_name: 'R Kumar', custom_insurance_nominee_gender: 'Male', custom_insurance_nominee_date_of_birth: '1968-06-15' });
  });

  it('asks a single joiner for a nominee, a married one for spouse DOB and children', () => {
    const a = mockAnswer('submitted');
    const form = fromServer(a);
    const check = () => validate(form, a.documents, { submit: true });
    expect(check()).toEqual({}); // single, nominee filled in

    form.values.custom_insurance_nominee_name = '';
    form.values.custom_insurance_covered = '';
    expect(check().custom_insurance_nominee_name).toMatch(/required/);
    expect(check().custom_insurance_covered).toMatch(/required/);

    form.values.marital_status = 'Married';
    Object.assign(form.values, { custom_spouse_name: 'P Devi', custom_spouse_age: '27', custom_spouse_occupation: 'Teacher', custom_marriage_date: '2024-05-01' });
    expect(Object.keys(check())).toEqual(expect.arrayContaining(['custom_spouse_date_of_birth', 'custom_children']));
    expect(check().custom_insurance_nominee_name).toBeUndefined(); // no nominee when married
    expect(check().custom_insurance_covered).toBeUndefined();

    form.values.custom_spouse_date_of_birth = '1999-01-02';
    form.values.custom_children = 'No kids';
    expect(check()).toEqual({});

    form.values.custom_children = '2';
    const errs = Object.keys(check());
    expect(errs).toEqual(expect.arrayContaining(['custom_child1_name', 'custom_child1_gender', 'custom_child1_date_of_birth', 'custom_child2_name']));
    expect(errs.some((k) => k.startsWith('custom_child3'))).toBe(false);

    const payload = toPayload(form);
    expect(payload.values.custom_insurance_nominee_name).toBe(''); // hidden while married, so cleared
    expect(payload.values.custom_spouse_date_of_birth).toBe('1999-01-02');
  });

  it('clears the children when the joiner is not married', () => {
    const form = fromServer(mockAnswer('submitted'));
    Object.assign(form.values, { marital_status: 'Divorced', custom_children: '1', custom_child1_name: 'A' });
    const payload = toPayload(form);
    expect(payload.values.custom_children).toBe('');
    expect(payload.values.custom_child1_name).toBe('');
  });

  it('shows one block per child for the number picked', async () => {
    render(<JoinerEnrollment client={createMockClient({ scenario: 'filled', delay: 0 })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByText('Part A: EPF (Employee Provident Fund) nominees');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('Medical insurance covered person')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Nominee' })).toBeTruthy(); // single
    fireEvent.change(screen.getByRole('combobox', { name: 'Nominee' }), { target: { value: 'Father' } });
    expect(screen.getByLabelText("Nominee's name").value).toBe('R Kumar'); // from Family details
    expect(screen.getByLabelText("Nominee's gender").value).toBe('Male');
    expect(screen.queryByLabelText('Children')).toBeNull();
    cleanup();

    const married = createMockClient({ scenario: 'filled', delay: 0 });
    render(<JoinerEnrollment client={married} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit your enrollment form' }));
    fireEvent.change(screen.getByLabelText('Marital status'), { target: { value: 'Married' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    fireEvent.change(await screen.findByLabelText("Spouse's name"), { target: { value: 'P Devi' } });
    fireEvent.change(screen.getByLabelText("Spouse's occupation"), { target: { value: 'Teacher' } });
    fireEvent.change(screen.getByLabelText('Marriage date'), { target: { value: '2024-05-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Part A: EPF (Employee Provident Fund) nominees');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(await screen.findByLabelText('Children'), { target: { value: '2' } });
    expect(screen.getByRole('group', { name: 'Child 1' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Child 2' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Child 3' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Nominee' })).toBeNull();
    expect(screen.getByLabelText("Spouse's date of birth")).toBeTruthy();
  });
});
