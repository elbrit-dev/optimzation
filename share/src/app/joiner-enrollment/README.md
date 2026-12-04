# Joiner enrollment

The enrollment form for **upcoming new joiners**, filled in before day one.
Registered for Plasmic as **Joiner Enrollment**; dev harness at
[`/dev/harness/joiner-enrollment`](../dev/harness/entries/joinerEnrollment.jsx).

## Who sees the form

Only someone whose own Employee record has a **Date of Joining after
1 Dec 2026** (`CUTOFF = "2026-12-02"` in the server script) **and** is still
missing something the form asks for. The ERP decides, not the app: the server
script finds the caller's Employee (`user_id`, else `company_email`, else
`personal_email`, not Left), answers `eligible: false` for anyone else, and
`needed: false` + `missing: []` when every required field, table and
document is already there (after the job-application prefill; the
declaration does not count) — e.g. HR filled it in, or it was submitted. In
both cases the screen renders nothing; `onStatus({ eligible, needed,
missing })` lets the page hide a link or card too. Once shown in a session it
stays, so the thank-you card after a submit remains. Save and upload are
refused for non-joiners on the server too.

## Composing it in Studio

```
Joiner Enrollment   gqlToken = signed-in user's ERP token, gqlEnvironment = ERP
```

**As the login → home gate** (how the app uses it): login success goes to a
page `/joining` holding only Joiner Enrollment, instead of straight home.
`onStatus` fires once per load: if `needed` is false (not a joiner after
1 Dec, nothing missing, already submitted, or the load failed) → go to the home
page. Otherwise the joiner sees the welcome screen and the form; after Submit
the thank-you card's **Continue** fires `onDone` → go to the home page. A joiner
who started but did not submit is still `needed`, so they see it again at their
next login. It is NOT shown on later home visits, only on the way in.

`mockScenario` (new / partial / submitted / complete / not-eligible / no-employee)
previews sample data with nothing sent. Leave it empty in the real app.

## What it collects → where it goes

It follows Elbrit's paper "Employee Enrollment Form" (5 pages), in the same
order, except "For office use only", which stays with HR.

Storage is split in two. Fields **Employee already has** stay on Employee
(payroll and the HR dashboard read them there). Everything else is on
**Employee Enrollment** — one record per Employee, named after it
(`server/doctypes/employee_enrollment.json`). The form's keys did not change:
a key starting with `custom_` is stored on the Enrollment without the prefix
(`custom_religion` → `religion`, `custom_epf_nominees` → `epf_nominees`).

| Section | On Employee | On Employee Enrollment |
|---|---|---|
| Personal | first_name, last_name, date_of_birth, gender, blood_group, marital_status | identification_mark, religion, total_experience (position_applied_for is no longer asked) |
| Contact | cell_number, fsl_whatsapp_number, personal_email | |
| Licence | | driving_licence_number (optional) |
| Bank and EPF | bank_ac_no, bank_name, ifsc_code (+ custom_ifsc_code); provident_fund_account (UAN, not shown — from the applicant's payslips) | bank_branch, bank_account_type |
| Education | `education` table | |
| Previous experience | `external_work_history` table (custom_department is a Custom Field on Employee External Work History) | |
| Current / permanent address | fsl_current_* / fsl_permanent_* (not shown — from the applicant's Aadhaar) | current_/permanent_ location, district, contact number |
| Family | | father_* / mother_* (name, date of birth, occupation, dependent), spouse_* (name, occupation), marriage_date — the *_age columns are no longer asked |
| Other information | | languages_known |
| Emergency contact | person_to_be_contacted, relation, emergency_phone_number | |
| EPF Form 11 | | epf_earlier_member, eps_earlier_member, previous_pf_number (labelled **UAN**), previous_exit_date, international_worker, country_of_origin |
| EPF Form 2 | | epf_no_family, eps_no_family; `epf_nominees` (Employee EPF Nominee — shares must add up to 100%) and `eps_family` (Employee EPS Family Member) tables. Once an EPF nominee is named, **Same as EPF nominee** (on by default) saves the EPF nominees as the EPS rows; turning it off shows the EPS table to fill in |
| Declaration | | declaration_accepted, declaration_date, status = Submitted, submitted_on (set by the script on submit) |
| Documents | private Files attached to the Employee, named `enroll-<kind>-<file>`; the photo also becomes Employee.image |

Documents: photo, Aadhaar card (front and back) and PAN card (required); driving
licence and passport (optional). The bank passbook is no longer asked. 5 MB each.
The first Aadhaar / PAN file is also linked in the Enrollment's Attach fields
`aadhaar_attachment` / `pan_attachment` (Custom Fields, `custom_fields.json`; not on
Employee). The bank name and account number stay on Employee and are copied to the
Enrollment's read-only `bank_name` / `bank_ac_no` on every save. Submit also needs the
declaration ticked. Payslips and the experience / relieving letter are NOT
asked here — the careers portal collects them with the application (Job
Applicant custom_payslip_1..3, custom_previous_offer_letter). The portal also
collects Aadhaar and PAN (custom_aadhaar_card, custom_pan_card); the form now
asks for them again so the copies are on the Employee.

**Every field is required on submit**, in the screen (data/fields.js) and the
server script alike, except both addresses and the UAN, which come from the
job application and are not on the form, and the driving licence number and passport, which are optional. A few are
required only when they apply: spouse details and marriage date (shown only when
Married); previous PF number and exit date when earlier an EPF / EPS member;
country of origin for an international worker; a nominee's guardian when the
nominee is under 18. Tables: at least one qualification, one EPF nominee, and
EPS family members unless "no family" is chosen. A filled table row needs every
column.

**EPF / EPS spelled out**: section titles and questions say "EPF (Employee Provident Fund)" and
"EPS (Employee Pension Scheme)"; the step bar keeps the short "EPF" so five steps fit on a phone.

**View a document**: every uploaded file has View, which opens it over the form (a bottom sheet on a
phone) so the joiner can check it is the right one. A file picked in this visit opens from the device;
an earlier upload is read back with the joiner's own token (`client.fetchFile` — the joiner owns the
private File they uploaded). A PDF also gets "Open the PDF in a new tab" for phones that do not show
PDFs inline.

**E-signature**: the Declaration step has a signature pad (finger or mouse). Save signature uploads it
as `signature.png`, document kind `signature` (`SIGNATURE_KIND`); it then shows as Signed, with View and
Sign again. Submit needs it, on both sides (validate's `signature`; the server script's submit adds
"Signature" to what is missing). Like the declaration, it is not counted in `missing`, so it does not
change who the login gate sends to the form.

**Passport** (optional): Personal details asks for the passport number, date of issue and date of expiry
(Employee's own `passport_number`, `date_of_issue`, `valid_upto`; expiry must be after issue), and Documents
has an optional Passport upload (kind `passport`). The first passport file is also linked in an Attach field,
`custom_passport_attachment` (Custom Field on Employee and on Employee Enrollment; also a column in the
Enrollment list); the server script fills it on upload and on save, where the field exists. Languages known has **Others**, a box for a language not in
the list. The emergency contact number is labelled Mobile number.

**Easier controls** (data/fields.js marks them; components/JoinerEnrollment.jsx draws them):
Religion and account type are fixed lists (account type: Savings or Salary only).
Languages known are chips (`type: 'tags'`), typed or picked from common ones, saved
as "Tamil, English". Bank name is a searchable list of Indian banks (`type: 'combo'`;
another name can be typed). A valid IFSC is looked up in Razorpay's public IFSC
directory (`lookupIfsc`, only the code is sent) and fills the bank name and branch.
Father, mother and spouse each get their own block (`group`). EPF nominees and EPS
family members are picked from the father / mother / spouse named in Family details
(`familyMembers`), which fills the relationship and address (the Aadhaar address);
"Someone else" lets the joiner type another name.

The screen is red and white: it re-points the design system's brand tokens to
Elbrit red for itself only (components/JoinerEnrollment.jsx THEME).

**Prefill from the job application.** Until the form is submitted, the
script fills EMPTY fields and tables from the joiner's Job Applicant
(Employee.job_applicant, else the newest applicant with the Employee's
email or login): email, mobile, current address, languages, total
experience, position, education and work history — read from the cover
letter the careers portal writes (Candidate-Portal `lib/server/applicant.ts`
`coverLetter`; keep the two in step). The address comes from the Job
Applicant's Address field: when the candidate uploads their Aadhaar, the
portal reads the address off it and writes it there as "Label: value" lines
(Candidate-Portal `lib/server/aadhaarAddress.ts`); HR can correct it there.
From free text only the pincode, state and a bare city are taken. Nothing on the
Employee is overwritten; the screen says what was filled in.

**Employee is at MySQL's row-size limit** (65,535 bytes). Each Data / Select
column takes ~560 bytes of it; Small Text / Text columns are stored off-row.
A new short field that would not fit fails with an OperationalError — and
leaves a Custom Field with no column, which breaks every Employee save until
it is removed. That is why the enrollment-only fields live on Employee
Enrollment: add new ones THERE, never on Employee.

## Layout

```
components/JoinerEnrollment.jsx   the screen: states, sections, bottom Save / Submit bar
data/fields.js                    THE CONTRACT — field list, validation, payload (pure)
data/client.js                    ERP client (server script, as the user) + mock client
data/mockData.js                  seeded answers per scenario
server/elbrit_joiner_enrollment.py   the ERP server script — paste into the ERP
plasmic.meta.js                   Studio registration
```

## Deploying

In this order, on each ERP (`server/doctypes/`):

1. Child doctypes **Employee EPF Nominee** and **Employee EPS Family Member**
   (`employee_epf_nominee.json`, `employee_eps_family_member.json`; UAT
   already has both).
2. **Employee Enrollment** (`employee_enrollment.json`).
3. Custom Field `custom_department` on Employee External Work History
   (`custom_fields.json`; UAT already has it).
4. Customize Form → Employee → **Details** tab → Document Links: add a row
   Link DocType `Employee Enrollment`, Link Fieldname `employee`, Group
   `Enrollment`, then Update (NOT a Link field on the Form tab — that would add
   a column to Employee). HRMS's Employee dashboard override drops custom
   links, so ALSO add the Client Script `server/employee_enrollment_connection.client.js`
   (Name "Employee - Enrollment connection", DocType Employee, Apply To Form) —
   that is what makes it show under Connections. Hard-refresh after.
5. A **Server Script**: Script Type `API`, API Method
   `elbrit_joiner_enrollment`, Allow Guest off, body
   `server/elbrit_joiner_enrollment.py`. It writes with `ignore_permissions`
   (a new joiner cannot write their own Employee or Enrollment), so the field
   whitelist `FIELDS` and the eligibility check are the whole guard — never
   add HR- or payroll-owned fields to it.

Nothing enrollment-only is added to Employee. The old `custom_*` enrollment
fields on UAT's Employee (and the Enrollment Reference / Skill / Sibling and
EPS Pension Nominee child doctypes) are unused and empty and can be deleted.

## Writes

**Next / Back** store what is typed as a draft (malformed values are refused,
missing ones are not). **Submit** checks everything in the browser and again
in the script, then marks the Employee Enrollment Submitted (with
submitted_on, which the screen reads) and adds a "Joiner enrollment
submitted" comment on the Employee's timeline for HR.
