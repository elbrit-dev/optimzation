/* /profile — was the Plasmic page "Profile" (v100.0.1).

   Studio ran six queries here on the key saved in its data source; only two
   feed the page (employeeProfile, manager), and they now run as the signed-in
   person. */

import { useEffect, useState } from 'react';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { MyProfile } from '../features/my-profile';
import { ERP_GRAPHQL_URL, erpGql, getToken } from '../../lib/erp/client';
import { useLayoutData } from '../../lib/session/useSession';
import { documents, leaveBalance, payslips, profile } from './profileData';
import sty from './Profile.module.css';

const EMPLOYEE_PROFILE = "query getEmployeeProfile($employee: String!) {\n  employee: Employee(name: $employee) {\n    name\n    employee\n    employee_name\n    first_name\n    salutation__name\n    image\n    status\n    gender__name\n    date_of_birth\n    date_of_joining\n    final_confirmation_date\n    marital_status\n    blood_group\n    designation__name\n    department__name\n    branch__name\n    employment_type__name\n    grade__name\n    fsl_hq__name\n    custom_territory__name\n    custom_role_profile__name\n    role_id\n    company__name\n    user_id__name\n    reports_to__name\n    leave_approver__name\n    expense_approver__name\n    custom_escalation_approver__name\n    holiday_list__name\n    notice_number_of_days\n    company_email\n    personal_email\n    prefered_email\n    cell_number\n    fsl_whatsapp_number\n    fsl_current_address_line1\n    fsl_current_address_line2\n    fsl_current_city\n    fsl_current_state\n    fsl_current_country__name\n    fsl_current_pincode\n    fsl_permanent_address_line1\n    fsl_permanent_address_line2\n    fsl_permanent_city\n    fsl_permanent_state\n    fsl_permanent_country__name\n    fsl_permanent_pincode\n    person_to_be_contacted\n    relation\n    emergency_phone_number\n    salary_mode\n    bank_name\n    bank_ac_no\n    custom_ifsc_code\n    ifsc_code\n    micr_code\n    pan_number\n    provident_fund_account\n    custom_epf_account_number\n    fsl_epf_acc\n    ctc\n    health_insurance_provider__name\n    health_insurance_no\n    custom_employee_insurance_table {\n      insurance_type\n      insurance_provider\n      policy_number\n      sum_assured\n    }\n  }\n\n  leaveAllocations: LeaveAllocations(\n    first: 50\n    sortBy: { field: CREATION, direction: DESC }\n    filter: [\n      { fieldname: \"employee\", operator: EQ, value: $employee }\n      { fieldname: \"docstatus\", operator: EQ, value: \"1\" }\n    ]\n  ) {\n    edges {\n      node {\n        leave_type__name\n        total_leaves_allocated\n        new_leaves_allocated\n        from_date\n        to_date\n      }\n    }\n  }\n\n  salarySlips: SalarySlips(\n    first: 100\n    sortBy: { field: CREATION, direction: DESC }\n    filter: [\n      { fieldname: \"employee\", operator: EQ, value: $employee }\n      { fieldname: \"docstatus\", operator: EQ, value: \"1\" }\n    ]\n  ) {\n    edges {\n      node {\n        name\n        status\n        posting_date\n        start_date\n        end_date\n        payroll_frequency\n        department__name\n        designation__name\n        total_working_days\n        payment_days\n        absent_days\n        leave_without_pay\n        gross_pay\n        total_deduction\n        net_pay\n        rounded_total\n        total_in_words\n        gross_year_to_date\n        year_to_date\n        month_to_date\n        custom_taxable_earnings\n        non_taxable_earnings\n        standard_tax_exemption_amount\n        tax_exemption_declaration\n        annual_taxable_amount\n        income_tax_deducted_till_date\n        current_month_income_tax\n        future_income_tax_deductions\n        total_income_tax\n        mode_of_payment\n        bank_name\n        bank_account_no\n        earnings {\n          salary_component__name\n          amount\n          year_to_date\n        }\n        deductions {\n          salary_component__name\n          amount\n          year_to_date\n        }\n        leave_details {\n          leave_type__name\n          total_allocated_leaves\n          used_leaves\n          pending_leaves\n          expired_leaves\n          available_leaves\n        }\n      }\n    }\n  }\n\n  salaryStructure: SalaryStructureAssignments(\n    first: 1\n    sortBy: { field: CREATION, direction: DESC }\n    filter: [{ fieldname: \"employee\", operator: EQ, value: $employee }]\n  ) {\n    edges {\n      node {\n        income_tax_slab__name\n        salary_structure__name\n        from_date\n        base\n        variable\n      }\n    }\n  }\n}\n";

const MANAGER = "query getManager($reportsTo: String!) {\n  manager: Employee(name: $reportsTo) {\n    name\n    employee_name\n    designation__name\n    company_email\n    image\n  }\n}\n";

/* Plasmic's $queries shape: { name: { data: { response: { data } } } }. */
function useQuery(query, variables, enabled) {
  const [data, setData] = useState();
  const key = JSON.stringify(variables);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    erpGql(query, variables)
      .then((d) => live && setData(d))
      .catch((e) => console.error('Profile query failed:', e));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, key, enabled]);
  return data === undefined ? {} : { data: { response: { data } } };
}

function ProfileBody() {
  const me = useLayoutData();
  const employeeProfile = useQuery(EMPLOYEE_PROFILE, { employee: me.employee }, !!me.employee);
  const manager = useQuery(MANAGER, { reportsTo: me.reports_to?.employee }, !!me.reports_to?.employee);
  const $queries = { employeeProfile, manager };
  const $state = {};
  return (
    <MyProfile
      className={sty.myProfile}
      claimsPath="/claims"
      defaultTab="personal"
      documents={documents($queries, $state)}
      erpBaseUrl="https://erp.elbrit.org"
      helpDeskLink="/help-desk"
      leaveBalance={leaveBalance($queries, $state)}
      payslips={payslips($queries, $state)}
      profile={profile($queries, $state)}
      token={getToken()}
      url={ERP_GRAPHQL_URL}
    />
  );
}

export default function ProfileScreen() {
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} profile>
        <ProfileBody />
      </AppShell>
    </PageRoot>
  );
}
