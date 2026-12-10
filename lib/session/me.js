/* The signed-in person ("Me"), as Layout New built it in Plasmic.

   Same query (Plasmic op 55602d22) and the same shape, so every component that
   reads localStorage "Me" or $ctx.layoutData keeps working. */

import { erpGql } from '../erp/client';

export const ME_QUERY = `query MyQuery {
  Me {
    company_email cell_number employee_name employee first_name status fsl_whatsapp_number name
    custom_escalation_approver__name leave_approver__name role_id custom_role_profile__name
    designation__name fsl_hq__name
    custom_customer { name customer_name }
    custom_item { item_name }
    custom_role_profile { roles { name role__name } role_profile }
    department__name
    department { name department_name }
    reports_to { company_email cell_number employee_name employee }
  }
  Departments(first: 100) { edges { node { department_name name } } }
  Employees(first: 200) {
    edges { node {
      custom_role_profile__name custom_territory__name employee employee_name
      status user_id__name reports_to__name
    } }
  }
}`;

/* Active people for the Impersonate picker (Plasmic op 9896b829). In Plasmic
   this ran on the key saved in the data source; here it runs as the person,
   and only for people allowed to impersonate. */
export const PEOPLE_QUERY = `query ImpersonateEmployees {
  Employees(first: 2000, filter: [{ fieldname: "status", operator: EQ, value: "Active" }]) {
    edges { node { name employee_name cell_number company_email user_id__name } }
  }
}`;

function avatarFor(initial) {
  const svg = `<svg width="40" height="40" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
  <circle cx="20" cy="20" r="20" fill="#98D8C8"/>
  <text x="20" y="26" font-family="Arial, sans-serif" font-size="16" font-weight="bold" text-anchor="middle" fill="white">${initial}</text>
</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/** The query result → the "Me" object Layout New stored. */
export function buildMe(res) {
  const me = res?.Me || {};
  let team = (res?.Departments?.edges || [])
    .map((e) => ({ team: e?.node?.department_name, name: e?.node?.name, cfa: null }))
    .filter((t) => t.team);
  if (team.length === 0) {
    const label = me.department?.department_name || me.department__name;
    const value = me.department?.name || me.department__name;
    if (label) team = [{ team: label, name: value, cfa: null }];
  }
  const items = [...new Set(me.custom_item?.map((i) => i.item_name).filter(Boolean) || [])];
  const customers = [...new Set(me.custom_customer?.map((c) => c.customer_name).filter(Boolean) || [])];
  const initial = me.employee_name?.trim()?.charAt(0)?.toUpperCase() || 'B';

  const employees = (res?.Employees?.edges || []).map((e) => e.node).filter(Boolean);
  const myTeam = employees.filter((n) => n.reports_to__name === me.employee);
  const roles = (me.custom_role_profile?.roles || []).map((r) => r.role__name);
  const isBE = roles.includes('BE');
  const isVacant = (n) => (n.employee_name || '').startsWith('Vacant_');
  const filled = new Set(
    myTeam
      .filter((n) => (n.status || '').toUpperCase() === 'ACTIVE' && !isVacant(n) && (n.custom_role_profile__name || '').startsWith('BE'))
      .map((n) => n.custom_territory__name)
      .filter(Boolean),
  );
  const hasUncoveredVacancy = myTeam.some((n) => {
    if (!isVacant(n) || !((n.custom_role_profile__name || '').startsWith('BE') || !n.custom_role_profile__name)) return false;
    const terr = n.custom_territory__name;
    return !terr || !filled.has(terr);
  });

  return {
    ...me,
    salesTeam: team.map((t) => t.team),
    Initial: initial,
    userAvatar: avatarFor(initial),
    teamData: { team },
    Items: items,
    customers,
    CFA: [],
    employees,
    myTeam,
    canEnterSecondary: isBE || hasUncoveredVacancy,
  };
}

export async function fetchMe() {
  return buildMe(await erpGql(ME_QUERY));
}

/* With the real person's token while impersonating: the person being viewed
   as may not be allowed to list everyone. */
export async function fetchPeople(token) {
  const data = await erpGql(PEOPLE_QUERY, {}, token ? { token } : undefined);
  return data?.Employees?.edges?.map((e) => e.node) ?? [];
}

export function storedMe() {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('Me')) ?? {};
  } catch {
    return {};
  }
}
