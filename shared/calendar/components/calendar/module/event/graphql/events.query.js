import {
  ERP_DOCTOR_FIELDS,
  ERP_EMPLOYEE_FIELDS,
  ERP_EVENT_FIELDS,
  ERP_ROLE_PROFILE_FIELDS,
} from "@calendar/components/calendar/module/event/graphql/field-config";

export const EVENTS_BY_RANGE_QUERY = `
query EventsByRange(
  $first: Int!
  $after: String
  $filters: [DBFilterInput!]
) {
  Events(first: $first, after: $after, filter: $filters) {
    edges {
      node {
        name
        subject
        description
        starts_on
        ends_on
        color
        all_day
        status
        event_type
        event_category
        pob_given:${ERP_EVENT_FIELDS.pobGivenRead}
        role_profile:${ERP_EVENT_FIELDS.roleProfileRead}
        custom_doctor__name:${ERP_EVENT_FIELDS.doctorRead}
        doctor_latitude:${ERP_EVENT_FIELDS.doctorLatitudeRead}
        doctor_longitude:${ERP_EVENT_FIELDS.doctorLongitudeRead}
        custom_employee_id:${ERP_EVENT_FIELDS.ownerEmployeeRead} {
          name
          company_email
          user_id:user_id__name
          first_name
          middle_name
          last_name
        }
        reference_doctype__name
        reference_docname__name
        google_meet_link
        custom_meeting_location:${ERP_EVENT_FIELDS.meetingLocationRead}
        custom_other_type:${ERP_EVENT_FIELDS.otherTypeRead}
        custom_hq__name:${ERP_EVENT_FIELDS.hqRead}
        event_participants {
          name
          reference_doctype__name
          custom_latitude
          custom_longitude
          custom_distance:${ERP_EVENT_FIELDS.participantDistanceRead}
          custom_visit_time:${ERP_EVENT_FIELDS.participantVisitTimeRead}
          custom_is_force_visit:${ERP_EVENT_FIELDS.participantForceVisitRead}
          custom_force_visit_reason:${ERP_EVENT_FIELDS.participantForceVisitReasonRead}
          reference_docname__name
          attending
          email
          role_profile:${ERP_EVENT_FIELDS.participantRoleProfileRead} {
            name
          }
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
`;
/**
 * Current participant rows for one event, read straight from ERP.
 *
 * A save replaces the whole child table, so it must be built from the server's
 * rows and not from whatever copy the browser has been holding — otherwise the
 * second person to mark a visit overwrites the first person's attendance.
 */
/**
 * Look up an event by the fields that identify it, so a re-sent create can
 * adopt the document it already made instead of inserting a second one.
 *
 * Queue items are at-least-once: a lost response, a backgrounded tab or a
 * reclaimed in-flight write all cause a re-send, and an Event create carries no
 * name, so every re-send used to produce a duplicate.
 */
export const EVENT_BY_NATURAL_KEY_QUERY = `
query EventByNaturalKey($first: Int!, $filters: [DBFilterInput!]) {
  Events(first: $first, filter: $filters) {
    edges {
      node {
        name
        subject
        starts_on
        event_category
      }
    }
  }
}
`;

// A meeting's description holds its notes and travel (Planner step 10b/10c);
// read fresh before one part of it is written, so the other parts are kept.
export const EVENT_DESCRIPTION_QUERY = `
query EventDescription($name: String!) {
  Event(name: $name) {
    name
    description
  }
}
`;

export const EVENT_PARTICIPANTS_QUERY = `
query EventParticipants($name: String!) {
  Event(name: $name) {
    name
    status
    starts_on
    ends_on
    event_participants {
      name
      reference_doctype__name
      reference_docname__name
      attending
      email
      custom_latitude
      custom_longitude
      custom_distance:${ERP_EVENT_FIELDS.participantDistanceRead}
      custom_visit_time:${ERP_EVENT_FIELDS.participantVisitTimeRead}
      custom_is_force_visit:${ERP_EVENT_FIELDS.participantForceVisitRead}
      custom_force_visit_reason:${ERP_EVENT_FIELDS.participantForceVisitReasonRead}
      role_profile:${ERP_EVENT_FIELDS.participantRoleProfileRead} {
        name
      }
    }
  }
}
`;

export const ELBRIT_ROLEID = `
query RoleProfiles($first: Int) {
  RoleProfiles(first: $first) {
    edges {
      node {
      role_id:${ERP_ROLE_PROFILE_FIELDS.roleId}
      is_group
      custom_department {
        department_name
        lft
        rgt
        parent_department__name
      }
      parent_role_id:${ERP_ROLE_PROFILE_FIELDS.parentRole} {
        name
        is_group
      }
      # The seat's HQ -- the DR Tour Plan HQ, vacant seats included.
      custom_territory {
        name
      }
    }
    }
  }
}`
export function normalizeRoleProfiles(data) {
	return {
		ElbritRoleIDS: {
			edges:
				data?.RoleProfiles?.edges?.map(({ node }) => ({
					node: {
						lft: node?.custom_department?.lft ?? null,
						rgt: node?.custom_department?.rgt ?? null,
						// Trimmed: the role_profile FIELD is typed by hand and can carry a
						// stray space ("ABM4-VASC-CO-SAL " on 2026-10-08) while employees
						// and child roles link to the clean doc name. Untrimmed, that ABM
						// matched no node, resolved no roles, and the DR Tour Plan showed
						// no doctors.
						role_id: node?.role_id?.trim() || null,
						sales_team__name:
							node?.custom_department?.department_name ?? null,
						parent_elbrit_role_id__name:
							node?.parent_role_id?.name?.trim() || null,
						is_group: node?.is_group ?? false,
						hq: node?.custom_territory?.name?.trim() || null,
					},
				})) ?? [],
		},
	};
}
export const EMPLOYEES_QUERY = `
query GetEmployees($first: Int!, $filters: [DBFilterInput!]) {
  Employees(
    first: $first
    filter: $filters
  ) {
    edges {
      node {
        name
        employee_name
        company_email
        user_id:user_id__name
        idx
        leave_approver {
          name
        }
        designation{
        name
        }
        role_id:${ERP_EMPLOYEE_FIELDS.roleId}
        # The employee's HQ ("HQ-Erode"): fsl_hq, else custom_territory -- the
        # same rule the doctor popup uses (doctor-peek/lib/scope.js). Flat
        # __name, not the nested link, so a Territory the viewer cannot read
        # never fails the whole roster. Without these every employee's HQ was
        # empty: a BE got theirs only when their login saw exactly one
        # Territory, and a manager's team HQs never resolved at all.
        fsl_hq__name
        custom_territory__name
      }
    }
  }
}
`;
export const ITEMS_QUERY = `
query Items(
  $first: Int!
  $after: String
  $filters: [DBFilterInput!]
) {
  Items(first: $first, after: $after, filter: $filters) {
    edges {
      node {
        item_code
        item_name
        custom_last_mrp
        custom_department_details {
          valid_from
          valid_to
          elbrit_department__name
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
`;
export const DOCTOR_QUERY = `
query Doctors($first: Int,$filter: [DBFilterInput]) {
  Leads(first: $first,filter: $filter) {
    edges {
      node {
        name
        lead_name
        city
        custom_latitude
        custom_longitude
        custom_doctor_code
        # Speciality lives in two fields: the legacy free-text custom_speciality
        # and the current Link field custom_specialty (US spelling). Most rows
        # only carry one of them, so both are read and coalesced in mapDoctors.
        custom_speciality
        custom_specialty__name
        email_id
        notes {
          name
          note
          creation
          idx
          doctype
          creation
          modified
        }
        # custom_category is the category actually maintained on most doctors;
        # category1/2/3 are only set on a small legacy slice.
        custom_category__name
        custom_category3__name
        custom_category2__name
        custom_category1__name
        territory__name:${ERP_DOCTOR_FIELDS.territory}
      }
    }
  }
}
`

export const DOC_SHARES_BY_EVENT_QUERY = `
query DocSharesByEvent($first: Int!, $filters: [DBFilterInput!]) {
  DocShares(first: $first, filter: $filters) {
    edges {
      node {
        name
        user {
          name
        }
      }
    }
  }
}
`;
export const DOC_SHARES_BY_USER_QUERY = `
query DocSharesByUser($first: Int!, $filters: [DBFilterInput!]) {
  DocShares(first: $first, filter: $filters) {
    edges {
      node {
        name
        share_name:share_name__name
      }
    }
  }
}
`;
export const QUOTATIONS_BY_NAMES_QUERY = `
query Quotations(
  $first: Int!
  $filters: [DBFilterInput!]
) {
  Quotations(first: $first, filter: $filters) {
    edges {
      node {
        name
        creation
        items {
          item_code { name }
          qty
          rate
          amount
        }
      }
    }
  }
}
`;
export const CUSTOMER_QUERY = `
query Customers($first: Int, $filters: [DBFilterInput!]) {
  Customers(first: $first, filter: $filters) {
    edges {
      node {
       name
       territory__name
      }
    }
  }
}
`
export const HQ_TERRITORIES_QUERY = `
query GetHQTerritories($first: Int!){
  Territorys(first: $first)  {
    edges {
      node {
        name
      }
    }
  }
  }
`;
export const SAVE_EVENT_MUTATION = `
mutation SaveEvent($doc: String!) {
  saveDoc(doctype: "Event", doc: $doc) {
    doc {
      name
    }
  }
}
`;

export const SAVE_EVENT_QUOTATION = `
mutation SaveEvent($doc: String!) {
  saveDoc(doctype: "Quotation", doc: $doc) {
    doc {
      name
    }
  }
}
`
export const SAVE_DOC_SHARE_MUTATION = `
mutation SaveDocShare($doc: String!) {
  saveDoc(doctype: "DocShare", doc: $doc) {
    doc {
      name
    }
  }
}
`;
