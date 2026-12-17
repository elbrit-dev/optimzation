import { graphqlRequest } from "@calendar/lib/graphql-client";
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import {
  EMPLOYEES_QUERY, DOCTOR_QUERY, HQ_TERRITORIES_QUERY,
  ITEMS_QUERY
} from "@calendar/components/calendar/module/event/graphql/events.query";
import { ERP_DOCTOR_FIELDS } from "@calendar/components/calendar/module/event/graphql/field-config";
import { getCached } from "@calendar/lib/data-cache";
import { mapDoctors } from "@calendar/lib/helper";

const MAX_ROWS = 1000; // safe upper bound

// Only surface active employees — Left/Inactive employees may still carry stale
// role profiles (with no ERP User) and would otherwise pollute the dropdowns and
// break hierarchy-based DocShare (sharing with a user that no longer exists).
const ACTIVE_EMPLOYEE_FILTER = {
  fieldname: "status",
  operator: "EQ",
  value: "Active",
};

export async function fetchEmployeeNodes() {
  return getCached("EMPLOYEE_RAW", async () => {
    const data = await graphqlRequest(EMPLOYEES_QUERY, {
      first: MAX_ROWS,
      filters: [ACTIVE_EMPLOYEE_FILTER],
    });

    const nodes = data?.Employees?.edges?.map(({ node }) => node) || [];
    // An empty list is ERP's intermittent empty reply, not a company with no
    // staff. Throwing keeps it out of the cache (getCached drops rejections),
    // so the next call really asks again instead of reusing "nobody".
    if (!nodes.length) {
      throw new Error("ERP returned no employees");
    }
    return nodes;
  });
}

export async function fetchEmployees() {
  const employees = await fetchEmployeeNodes();

  return (
    employees.map((node) => ({
      doctype: "Employee",
      value: node.name,
      label: node.employee_name,
      email: node.user_id || node.company_email, // the ERP User first: DocShare targets a User
      role: node.designation?.name ?? null,
      roleId: node.role_id,
      hqTerritory: node.fsl_hq__name || node.custom_territory__name || null,
      leave_approver: node.leave_approver?.name ?? null,
    })) || []
  );
}

export async function searchEmployees(search) {
  const query = search?.trim().toLowerCase() ?? "";
  // The picker's search handler has no catch; a failed load finds nobody.
  const employees = await fetchEmployeeNodes().catch(() => []);

  const filteredEmployees = !query
    ? employees
    : employees.filter((node) =>
        [
          node.employee_name,
          node.company_email,
          node.user_id,
          node.designation?.name,
          node.name,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value).toLowerCase().includes(query)
          )
      );

  return (
    filteredEmployees.map((node) => ({
      doctype: "Employee",
      value: node.name,
      label: node.employee_name,
      email: node.user_id || node.company_email, // the ERP User first: DocShare targets a User
      role: node.designation?.name ?? null,
      roleId: node.role_id,
      hqTerritory: node.fsl_hq__name || node.custom_territory__name || null,
      leave_approver: node.leave_approver?.name ?? null,
    })) || []
  );
}

export async function fetchItems() {
  return getCached("POB_ITEMS", async () => {
    const data = await graphqlRequest(ITEMS_QUERY, {
      first: MAX_ROWS,
      filters: [
        {
          fieldname: "custom_last_mrp",
          operator: "GT",
          value: "0",
        },
      ],
    });

    const unique = new Map();

    data?.Items?.edges.forEach(({ node }) => {
      if (!unique.has(node.item_name)) {
        unique.set(node.item_name, {
          value: node.item_name,
          label: node.item_name,
          rate: Number(node.custom_last_mrp),
        });
      }
    });

    return Array.from(unique.values());
  });
}

function normalizeDepartmentName(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function normalizeDepartmentKey(value) {
  return normalizeDepartmentName(value).replace(/[^a-z0-9]/g, "");
}

function departmentsMatch(left, right) {
  const normalizedLeft = normalizeDepartmentName(left);
  const normalizedRight = normalizeDepartmentName(right);
  const keyLeft = normalizeDepartmentKey(left);
  const keyRight = normalizeDepartmentKey(right);

  if (!normalizedLeft || !normalizedRight) return false;

  return (
    normalizedLeft === normalizedRight ||
    keyLeft === keyRight ||
    normalizedLeft.includes(normalizedRight) ||
    normalizedRight.includes(normalizedLeft) ||
    keyLeft.includes(keyRight) ||
    keyRight.includes(keyLeft)
  );
}

function parseBoundaryDate(value, boundary = "start") {
  if (!value) return null;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;

  if (boundary === "end") {
    parsed.setHours(23, 59, 59, 999);
  } else {
    parsed.setHours(0, 0, 0, 0);
  }

  return parsed;
}

function isActiveDepartmentMapping(detail) {
  const validFrom = parseBoundaryDate(detail?.valid_from, "start");
  const validTo = parseBoundaryDate(detail?.valid_to, "end");
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (!detail?.valid_from && !detail?.valid_to) {
    return true;
  }

  if (detail?.valid_from && !validFrom) {
    return false;
  }

  if (detail?.valid_to && !validTo) {
    return false;
  }

  if (validFrom && !validTo) {
    return today >= validFrom;
  }

  if (!validFrom && validTo) {
    return today <= validTo;
  }

  return today >= validFrom && today <= validTo;
}

/**
 * Products a user may bill POB against.
 *
 * Accepts one department or several: a manager's role profile carries no
 * department of its own (an SM covers more than one, and the link field holds
 * only a single value), so callers pass the departments of every role under
 * them. An item qualifies when ANY of them matches an active mapping.
 */
export async function fetchItemsByDepartment(departmentNames) {
  const normalizedDepartments = (
    Array.isArray(departmentNames) ? departmentNames : [departmentNames]
  )
    .map(normalizeDepartmentName)
    .filter(Boolean);

  // No department resolved means nothing can match — don't spend a full item
  // fetch to arrive at an empty list.
  if (!normalizedDepartments.length) return [];

  return getCached(
    `POB_ITEMS_${[...normalizedDepartments].sort().join("|")}`,
    async () => {
      const data = await graphqlRequest(ITEMS_QUERY, {
        first: MAX_ROWS,
        filters: [
          {
            fieldname: "custom_last_mrp",
            operator: "GT",
            value: "0",
          },
        ],
      });

      const unique = new Map();

      data?.Items?.edges.forEach(({ node }) => {
        const mappings = Array.isArray(node.custom_department_details)
          ? node.custom_department_details
          : [];

        const isAllowed = mappings.some((detail) => {
          if (!isActiveDepartmentMapping(detail)) return false;

          return normalizedDepartments.some((department) =>
            departmentsMatch(detail?.elbrit_department__name, department)
          );
        });

        if (!isAllowed) return;

        if (!unique.has(node.item_name)) {
          unique.set(node.item_name, {
            value: node.item_name,
            label: node.item_name,
            rate: Number(node.custom_last_mrp),
          });
        }
      });

      return Array.from(unique.values());
    }
  );
}

export async function fetchDoctors() {
  const data = await graphqlRequest(DOCTOR_QUERY, {
    first: MAX_ROWS,
  });
  
  return mapDoctors(data);
}
function getErpBaseUrl() {
  const { erpUrl } = AUTH_CONFIG;

  if (!erpUrl) {
    throw new Error("Missing ERP auth configuration");
  }

  return erpUrl
    .replace(/(\/api(?:\/method)?\/graphql|\/graphql)\/?$/i, "")
    .replace(/\/$/, "");
}

// `modified` must be selected. A child-table filter makes ERP query DISTINCT
// rows while still sorting by Lead.modified, and MariaDB refuses to sort a
// DISTINCT result by a column it does not return: without this field every
// mapped-doctor read came back HTTP 500 and the DR list showed no doctors.
const ROLE_DOCTOR_FIELDS = JSON.stringify([
  "name", "lead_name", "city", "custom_latitude", "custom_longitude",
  "custom_doctor_code", "custom_speciality", "custom_specialty", "email_id",
  "custom_category", "custom_category1", "custom_category2", "custom_category3",
  "territory", "modified",
]);

// Doctors mapped (Lead.custom_role_profile) to one of `roleIds`. The caller
// picks the roles by the SEAT's HQ (Role Profile custom_territory, see
// resolveSeatHqs), so the HQ written on the mapping row plays no part, nor does
// the doctor's own `territory`. `territory` is only the HQ shown on each card.
//
// REST, not GraphQL: GraphQL silently ignores a `role_profile_list` filter (it
// is a child-table field) and returns unrelated Leads, and it can't list Leads
// by name either. Notes are not read here — the visit dialog loads them per
// doctor via fetchDoctorById.
const ROLE_CHUNK = 80; // an SM's team runs to hundreds of roles; keeps each URL short

// Paged: the join returns one row per mapping, so an RBM's HQ runs past a
// single page (RBM-VASC-CH-CHE at HQ-Chennai: 1,356 rows), and a one-page read
// silently dropped every doctor after row 1,000.
async function fetchMappedLeads(filters, fields = ROLE_DOCTOR_FIELDS) {
  const { authToken } = AUTH_CONFIG;
  if (!authToken) {
    throw new Error("Missing ERP auth configuration");
  }
  const rows = [];
  for (let start = 0; ; start += MAX_ROWS) {
    const params = new URLSearchParams({
      fields,
      filters: JSON.stringify(filters),
      limit_start: String(start),
      limit_page_length: String(MAX_ROWS),
    });
    const response = await fetch(`${getErpBaseUrl()}/api/resource/Lead?${params}`, {
      headers: {
        Accept: "application/json",
        Authorization: `token ${authToken}`,
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const page = (await response.json())?.data ?? [];
    rows.push(...page);
    if (page.length < MAX_ROWS) return rows;
  }
}

// Lead rows reshaped into the GraphQL node shape mapDoctors reads. The HQ shown
// is the one being planned, not the doctor's territory field.
const leadRowsToDoctors = (rows, territory) =>
  mapDoctors({
    Leads: {
      edges: rows.map((row) => ({
        node: {
          ...row,
          custom_specialty__name: row.custom_specialty,
          custom_category__name: row.custom_category,
          custom_category1__name: row.custom_category1,
          custom_category2__name: row.custom_category2,
          custom_category3__name: row.custom_category3,
          territory__name: territory,
        },
      })),
    },
  });

const SEAT_DOCTOR_FIELDS = JSON.stringify([
  ...JSON.parse(ROLE_DOCTOR_FIELDS),
  "custom_role_profile.role_profile_list",
]);

/**
 * The doctors of MANY seats at once, kept apart per seat: what
 * fetchDoctorsByRoles([seat], hq) gives for each seat, in one paged read per
 * ROLE_CHUNK seats instead of one read per seat. Each row also carries the
 * mapping row's role, so a doctor on two seats lands on both.
 * seats: [{ id, hq }] -> Map(seat id -> doctors[])
 */
export async function fetchDoctorsBySeats(seats) {
  const hqOf = new Map(seats.filter((s) => s.id && s.hq).map((s) => [s.id, s.hq]));
  const ids = [...hqOf.keys()];
  const chunks = Array.from({ length: Math.ceil(ids.length / ROLE_CHUNK) }, (_, i) =>
    ids.slice(i * ROLE_CHUNK, (i + 1) * ROLE_CHUNK)
  );
  const results = await Promise.all(
    chunks.map((chunk) =>
      fetchMappedLeads([["Role Profile Multiselect", "role_profile_list", "in", chunk]], SEAT_DOCTOR_FIELDS)
    )
  );
  const rowsBySeat = new Map(ids.map((id) => [id, new Map()]));
  results.flat().forEach((row) => {
    const rows = rowsBySeat.get(row?.role_profile_list);
    if (rows && row.name && !rows.has(row.name)) rows.set(row.name, row);
  });
  return new Map(ids.map((id) => [id, leadRowsToDoctors([...rowsBySeat.get(id).values()], hqOf.get(id))]));
}

export async function fetchDoctorsByRoles(roleIds, territory) {
  if (!territory || !roleIds?.length) return [];

  const batches = Array.from({ length: Math.ceil(roleIds.length / ROLE_CHUNK) }, (_, i) => [
    ["Role Profile Multiselect", "role_profile_list", "in", roleIds.slice(i * ROLE_CHUNK, (i + 1) * ROLE_CHUNK)],
  ]);
  const results = await Promise.all(batches.map(fetchMappedLeads));

  // The child-table join returns a doctor once per matching mapping row, and
  // the batches can overlap, so keep one row per doctor.
  const byName = new Map();
  results.flat().forEach((row) => {
    if (row?.name && !byName.has(row.name)) byName.set(row.name, row);
  });

  return leadRowsToDoctors([...byName.values()], territory);
}
export async function searchDoctors({
  search,
  territory,
}) {
  const filter = [];

  if (territory) {
    filter.push({
      fieldname: "territory",
      operator: "EQ",
      value: territory,
    });
  }

  if (search?.trim()) {
    filter.push({
      fieldname: ERP_DOCTOR_FIELDS.searchName,
      operator: "LIKE",
      value: `%${search}%`,
    });
  }
  

  const data = await graphqlRequest(DOCTOR_QUERY, {
    first: MAX_ROWS,
    filter,
  });

  return mapDoctors(data);
}
// Fetch a single doctor (Lead) by its id/name, with its notes. Used to
// guarantee the doctor of an open visit is available for name/notes resolution
// even when it falls outside the capped `fetchDoctors()` slice (MAX_ROWS).
// NOTE: filtering the `Leads` LIST by `name` returns [] in frappe_graphql — use
// the single-document `Lead(name:)` query (same shape `fetchLeadNotes` relies on).
export async function fetchDoctorById(doctorName) {
  if (!doctorName) return [];

  const data = await graphqlRequest(
    `
    query GetDoctor($name: String!) {
      Lead(name: $name) {
        name
        lead_name
        city
        custom_latitude
        custom_longitude
        custom_doctor_code
        custom_speciality
        custom_specialty__name
        email_id
        notes {
          name
          note
          creation
          idx
          doctype
          modified
        }
        custom_category__name
        custom_category3__name
        custom_category2__name
        custom_category1__name
        territory__name:${ERP_DOCTOR_FIELDS.territory}
      }
    }
    `,
    { name: doctorName }
  );

  if (!data?.Lead) return [];

  // Reuse mapDoctors by wrapping the single node in the list-query shape.
  return mapDoctors({ Leads: { edges: [{ node: data.Lead }] } });
}

export async function fetchHQTerritories() {
  const data = await graphqlRequest(HQ_TERRITORIES_QUERY, {
    first: MAX_ROWS,
  });

  return (
    data?.Territorys?.edges.map(({ node }) => ({
      doctype: "Territory",
      value: node.name, // ERP value
      label: node.name, // UI label (same)
    })) || []
  );
}
