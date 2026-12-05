/* The four MyProfile props as Studio computed them on the Profile page, copied
   verbatim from the v100.0.1 export. $queries.X.data.response.data is the
   GraphQL data of query X (see Profile.jsx). Note: Studio's documents read a
   query named employeeDocuments that the page never defined, so the list is
   always empty -- kept as it was. */

export function documents($queries, $state, $ctx) {
  try {
    return (() => {
      const D = s => s ? new Date(s).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      }) : "";
      return {
        note: "Issued by HR - view and download only",
        items: ($queries.employeeDocuments?.data?.response?.data?.Files?.edges ?? []).map(({
          node: f
        }) => ({
          name: (f.file_name || "").replace(/\.[^.]+$/, ""),
          issued: "Issued " + D(f.creation),
          format: (f.file_name || "").split(".").pop().toUpperCase(),
          size: Math.round((f.file_size || 0) / 1024) + " KB",
          url: f.file_url,
          isPrivate: !!f.is_private
        }))
      };
    })();
  } catch (e) {
    if (e instanceof TypeError) return undefined;
    throw e;
  }
}

export function leaveBalance($queries, $state, $ctx) {
  try {
    return (() => {
      const d = $queries.employeeProfile?.data?.response?.data ?? {};
      const s = d.salarySlips?.edges?.[0]?.node ?? {};
      const r = (s.leave_details ?? []).filter(l => l.leave_type__name !== "Privilege Leave");
      const D = x => x ? new Date(x).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      }) : "";
      return {
        note: `As on ${D(s.end_date)} - Holiday list ${d.employee?.holiday_list__name || ""}`,
        items: [...r.map(l => ({
          label: l.leave_type__name,
          value: String(l.available_leaves ?? 0),
          caption: `Allocated ${l.total_allocated_leaves ?? 0} - Used ${l.used_leaves ?? 0}`
        })), {
          label: "Total available",
          value: r.reduce((t, l) => t + (l.available_leaves || 0), 0) + " days",
          caption: "Across all leave types",
          strong: true
        }]
      };
    })();
  } catch (e) {
    if (e instanceof TypeError) return undefined;
    throw e;
  }
}

export function payslips($queries, $state, $ctx) {
  try {
    return (() => {
      const d = $queries.employeeProfile?.data?.response?.data ?? {};
      const slab = d.salaryStructure?.edges?.[0]?.node?.income_tax_slab__name;
      const all = (d.salarySlips?.edges ?? []).map(x => x.node);
      const R = n => n == null ? "\u2014" : "\u20B9" + Number(n).toLocaleString("en-IN", {
        maximumFractionDigits: 0
      });
      const D = s => s ? new Date(s).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      }) : "";
      const MO = s => s ? new Date(s).toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric"
      }) : "";
      const T = s => (s || "").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
      const FY = s => {
        const x = new Date(s);
        return x.getMonth() >= 3 ? x.getFullYear() : x.getFullYear() - 1;
      };
      const LB = y => `FY ${y}-${String(y + 1).slice(-2)}`;
      const AC = s => `${s.bank_name || ""} ••••${String(s.bank_account_no || "").slice(-4)}`;
      const CMP = a => (a ?? []).map(r => ({
        label: r.salary_component__name,
        value: R(r.amount),
        ytd: R(r.year_to_date)
      }));
      const fys = [...new Set(all.map(s => FY(s.start_date)))].sort((a, b) => b - a);
      const cur = fys.find(y => LB(y) === $state.selectedFy) ?? fys[0];
      const slips = all.filter(s => FY(s.start_date) === cur);
      const h = slips[0] ?? {},
        s = slips.find(x => x.name === $state.selectedSlipName) ?? h;
      return {
        fiscalYears: fys.map(LB),
        summary: [{
          label: `Net pay - ${MO(h.start_date)}`,
          value: R(h.net_pay),
          caption: `Credited ${D(h.posting_date)} - ${AC(h)}`,
          strong: true
        }, {
          label: `Gross pay - ${LB(cur)}`,
          value: R(h.gross_year_to_date),
          caption: slips.length ? `${MO(slips.at(-1).start_date)} - ${MO(h.start_date)}, ${slips.length} slips` : ""
        }, {
          label: `Deductions - ${LB(cur)}`,
          value: R((h.gross_year_to_date || 0) - (h.year_to_date || 0)),
          caption: "PF, professional tax and TDS"
        }, {
          label: `Net paid - ${LB(cur)}`,
          value: R(h.year_to_date),
          caption: "Take-home to date",
          strong: true
        }],
        slips: slips.map(x => ({
          month: MO(x.start_date),
          period: `${D(x.start_date)} - ${D(x.end_date)}`,
          gross: R(x.gross_pay),
          deductions: R(x.total_deduction),
          netPay: R(x.net_pay),
          status: T(x.status),
          name: x.name
        })),
        selectedSlip: {
          title: MO(s.start_date),
          subtitle: s.name,
          netPay: R(s.net_pay),
          creditText: `Credited to ${AC(s)}`,
          incomeTaxSlab: slab,
          earnings: CMP(s.earnings),
          grossPay: R(s.gross_pay),
          deductions: CMP(s.deductions),
          totalDeductions: R(s.total_deduction),
          taxSummary: [{
            label: "Taxable Earnings:",
            value: R(s.annual_taxable_amount)
          }, {
            label: "Standard Tax Exemption Amount:",
            value: R(s.standard_tax_exemption_amount)
          }, {
            label: "Tax Exemption Declaration:",
            value: R(s.tax_exemption_declaration)
          }],
          incomeTaxSummary: [{
            label: "Income Tax Deducted Till Date:",
            value: R(s.income_tax_deducted_till_date)
          }, {
            label: "Future Income Tax:",
            value: R(s.future_income_tax_deductions)
          }, {
            label: "Total Income Tax:",
            value: R(s.total_income_tax)
          }],
          meta: [{
            label: "Payment mode",
            value: `${T(s.mode_of_payment)} - ${AC(s)}`
          }, {
            label: "Payable days",
            value: `${s.payment_days} of ${s.total_working_days}`
          }]
        }
      };
    })();
  } catch (e) {
    if (e instanceof TypeError) return undefined;
    throw e;
  }
}

export function profile($queries, $state, $ctx) {
  try {
    return (() => {
      const d = $queries.employeeProfile?.data?.response?.data ?? {};
      const e = d.employee ?? {};
      const mgr = $queries.manager?.data?.response?.data?.manager;
      const ins = e.custom_employee_insurance_table?.[0] ?? {};
      const slab = d.salaryStructure?.edges?.[0]?.node?.income_tax_slab__name;
      const D = s => s ? new Date(s).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      }) : "";
      const T = s => (s || "").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
      const L = a => a.map(([label, value, o]) => ({
        label,
        value: value || "\u2014",
        ...o
      }));
      const M = v => v ? "\u2022\u2022\u2022\u2022" + String(v).slice(-4) : null;
      const dept = (e.department__name || "").replace(/ - \w+$/, "");
      const j = new Date(e.date_of_joining || 0),
        n = new Date();
      const mo = (n.getFullYear() - j.getFullYear()) * 12 + n.getMonth() - j.getMonth();
      const y0 = new Date(d.salarySlips?.edges?.[0]?.node?.start_date || n);
      const fy = `FY ${y0.getMonth() >= 3 ? y0.getFullYear() : y0.getFullYear() - 1}-${String((y0.getMonth() >= 3 ? y0.getFullYear() : y0.getFullYear() - 1) + 1).slice(-2)}`;
      return {
        company: {
          name: e.company__name,
          addressLines: ["Level 4, A Wing, Dynasty Business Park,", "Andheri Kurla Road, Andheri (E),", "Mumbai - 400059, Maharashtra."],
          cin: "U74999TZ2014PTC029965",
          supportEmail: "support@elbrit.org",
          supportPhone: "1800 257 3579",
          logoUrl: ""
        },
        employee: {
          name: e.employee_name,
          initials: (e.employee_name || "?")[0].toUpperCase(),
          status: T(e.status),
          designation: e.designation__name,
          headquarters: e.fsl_hq__name,
          department: dept,
          employeeCode: e.employee,
          joinedOn: "Joined " + D(e.date_of_joining),
          tenure: e.date_of_joining ? `${mo / 12 | 0} yrs ${mo % 12} mo` : ""
        },
        syncText: "Synced from ERP - " + n.toLocaleString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        }),
        personalInfo: {
          overviewNote: `ERP - Employee ${e.employee || ""}`,
          overview: L([["Full name", e.employee_name], ["Gender", e.gender__name], ["Date of birth", D(e.date_of_birth)], ["Date of joining", D(e.date_of_joining)], ["Employee code", e.employee, {
            copy: true
          }], ["Blood group", e.blood_group], ["Marital status", e.marital_status]]),
          contactNote: "Corrections go through the Help desk",
          contact: L([["Company email", e.company_email, {
            copy: true
          }], ["Personal email", e.personal_email, {
            copy: true
          }], ["Cell number", e.cell_number, {
            copy: true
          }], ["WhatsApp number", e.fsl_whatsapp_number, {
            copy: true
          }], ["Current address", [e.fsl_current_address_line1, e.fsl_current_city, e.fsl_current_state, e.fsl_current_pincode].filter(Boolean).join(", "), {
            copy: true
          }], ["Emergency contact", e.person_to_be_contacted && `${e.person_to_be_contacted}${e.relation ? ` (${e.relation})` : ""}`], ["Emergency number", e.emergency_phone_number, {
            copy: true
          }]])
        },
        roleDetails: {
          reportingNote: "Maintained by HR - ERP Employee record",
          reporting: L([["Designation", e.designation__name], ["Department", dept], ["Headquarters", e.fsl_hq__name], ["Branch", e.branch__name], ["Employment type", e.employment_type__name], ["Reports to", mgr ? `${mgr.employee_name} (${e.reports_to__name})` : e.reports_to__name], ["Role profile", e.custom_role_profile__name, {
            copy: true
          }], ["Leave approver", e.leave_approver__name], ["Escalation approver", e.custom_escalation_approver__name], ["Expense approver", e.expense_approver__name], ["Holiday list", e.holiday_list__name]])
        },
        accountDetails: {
          salaryNote: "Verified by Finance - account masked by default",
          salary: L([["Bank name", e.bank_name], ["Account number", e.bank_ac_no, {
            maskedValue: M(e.bank_ac_no),
            reveal: true,
            copy: true
          }], ["IFSC code", e.custom_ifsc_code || e.ifsc_code, {
            copy: true
          }], ["Salary mode", T(e.salary_mode)]]),
          statutoryNote: "Sourced from payroll master",
          statutory: L([["PAN", e.pan_number, {
            maskedValue: e.pan_number && e.pan_number.slice(0, 5) + "\u2022\u2022\u2022\u2022" + e.pan_number.slice(-1),
            reveal: true,
            copy: true
          }], ["EPF account", e.custom_epf_account_number || e.fsl_epf_acc, {
            maskedValue: M(e.custom_epf_account_number || e.fsl_epf_acc),
            reveal: true,
            copy: true
          }], ["PF account", e.provident_fund_account, {
            copy: true
          }], [`Tax regime (${fy})`, slab]]),
          insuranceNote: "Employee insurance",
          insuranceCoverage: ins.sum_assured ? {
            label: "Sum assured",
            value: "\u20B9" + ins.sum_assured.toLocaleString("en-IN"),
            caption: ins.insurance_type
          } : null,
          insurance: ins.policy_number ? L([["Insurance type", ins.insurance_type], ["Insurer", ins.insurance_provider], ["Policy number", ins.policy_number, {
            copy: true
          }]]) : []
        }
      };
    })();
  } catch (e) {
    if (e instanceof TypeError) return undefined;
    throw e;
  }
}

