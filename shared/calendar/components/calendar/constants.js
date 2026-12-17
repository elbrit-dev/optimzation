
import { addMinutes } from "date-fns";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";

export const COLORS = {
  BLUE: "blue",
  GREEN: "green",
  RED: "red",
  INDIGO: "indigo",
  YELLOW: "yellow",
  PURPLE: "purple",
  ORANGE: "orange",
  TEAL: "teal",
};

export const COLOR_HEX_MAP = {
  [COLORS.BLUE]: "#2563EB",
  [COLORS.GREEN]: "#16A34A",
  [COLORS.RED]: "#DC2626",
  [COLORS.INDIGO]: "#4F46E5",
  [COLORS.YELLOW]: "#CA8A04",
  [COLORS.PURPLE]: "#7C3AED",
  [COLORS.ORANGE]: "#EA580C",
  [COLORS.TEAL]: "#0D9488",
};
export const DEFAULT_COLORS = {
  TODO: COLORS.ORANGE,
  LEAVE_OPEN: COLORS.BLUE,
  LEAVE_APPROVED: COLORS.GREEN,
  LEAVE_REJECTED: COLORS.RED,
  EVENT: COLORS.BLUE,
  EVENT_COMPLETED: COLORS.GREEN,
  HQ_TOUR_PLAN:COLORS.PURPLE,
  TRAVEL_REQUEST: COLORS.TEAL,
};

export const STATUS = {
  OPEN: "Open",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
  // ERP Event status for a visit done / an Other Work whose day has ended.
  COMPLETED: "Completed",
};
export const TAG_IDS = {
  LEAVE: "Leave",
  HQ_TOUR_PLAN: "HQ Tour Plan",
  DOCTOR_VISIT_PLAN: "Doctor Visit plan",
  TODO_LIST: "Todo List",
  MEETING: "Meeting",
  // Offered in the Add Event form only; saved as a Travel Request + Task, never an Event.
  TRAVEL_REQUEST: "Travel Request",
  OTHER: "Other",
};
export const STATUS_MAP = {
  open: STATUS.OPEN,
  closed: STATUS.CLOSED,
  cancelled: STATUS.CANCELLED,
  approved: STATUS.APPROVED,
  rejected: STATUS.REJECTED,
  completed: STATUS.COMPLETED,
};

export const STATUS_BY_TAG = {
  [TAG_IDS.TODO_LIST]: [
    STATUS.OPEN,
    STATUS.CLOSED,
    STATUS.CANCELLED,
  ],

  [TAG_IDS.LEAVE]: [
    STATUS.OPEN,
    STATUS.APPROVED,
    STATUS.REJECTED,
    STATUS.CANCELLED,
  ],

  [TAG_IDS.HQ_TOUR_PLAN]: [
    STATUS.OPEN,
    STATUS.CLOSED,
    STATUS.CANCELLED,
  ],

  [TAG_IDS.DOCTOR_VISIT_PLAN]: [
    STATUS.OPEN,
    STATUS.CLOSED,
    STATUS.CANCELLED,
  ],

  [TAG_IDS.MEETING]: [
    STATUS.OPEN,
    STATUS.CLOSED,
    STATUS.CANCELLED,
  ],

  // [TAG_IDS.OTHER]: [
  //   STATUS.OPEN,
  //   STATUS.CLOSED,
  //   STATUS.CANCELLED,
  // ],
};
export const TAGS = [
  { id: TAG_IDS.LEAVE, label: "Leave" },
  { id: TAG_IDS.HQ_TOUR_PLAN, label: "HQ Tour Plan" },
  { id: TAG_IDS.DOCTOR_VISIT_PLAN, label: "DR Tour Plan" },
  { id: TAG_IDS.TODO_LIST, label: "Todo List" },
  { id: TAG_IDS.MEETING, label: "Meeting" },
  { id: TAG_IDS.TRAVEL_REQUEST, label: "Travel Request" },
  { id: TAG_IDS.OTHER, label: "Other Work" },
];

// Saved to the Event's custom_other_type. Admin/Chemist Day are just the type on
// a date; Conference/Meeting also take a title and description. Camp and
// Training (ERP options too) are planned on the Other work sheet.
export const OTHER_WORK_TYPES = ["Admin Day", "Chemist Day", "Conference", "Meeting", "Camp", "Training"];
export const OTHER_WORK_TYPES_WITH_DETAILS = ["Conference", "Meeting"];
/**
 * Which event types the calendar offers.
 *
 * Two props decide it (CalendarPage → Calendar → CalendarProvider):
 *   eventTypes     — the types you pick
 *   eventTypesMode — whether that pick is the enabled set or the disabled set
 *
 * Pick nothing and every type is enabled, whatever the mode says: a rule with
 * no subject should not switch the calendar off.
 *
 * A type left out is hidden from the add/edit form, filtered off the calendar,
 * and the queries backing it are never sent. Note that leaving Leave out stops
 * leave applications from loading, so the "employee is on approved leave" guard
 * that greys out Add Event has nothing to match against and stops blocking.
 */
export const EVENT_TYPE_MODES = {
  ENABLED: "enabled",
  DISABLED: "disabled",
};

export const ALL_TAG_IDS = TAGS.map((tag) => tag.id);

// What the calendar ships with when nobody picks: Leave, Meeting and Todo off,
// so HQ Tour Plan, DR Tour Plan and Travel Request are the live types.
export const DEFAULT_DISABLED_TAG_IDS = [
  TAG_IDS.LEAVE,
  TAG_IDS.MEETING,
  TAG_IDS.TODO_LIST,
];

export function resolveEnabledTagIds(
  eventTypes,
  eventTypesMode = EVENT_TYPE_MODES.DISABLED
) {
  const selected = (Array.isArray(eventTypes) ? eventTypes : []).filter((tag) =>
    ALL_TAG_IDS.includes(tag)
  );

  if (!selected.length) return ALL_TAG_IDS;

  if (eventTypesMode === EVENT_TYPE_MODES.ENABLED) return selected;

  return ALL_TAG_IDS.filter((tag) => !selected.includes(tag));
}

export function isTagEnabled(tag, enabledTagIds = ALL_TAG_IDS) {
  return (Array.isArray(enabledTagIds) ? enabledTagIds : ALL_TAG_IDS).includes(
    tag
  );
}

export function getAvailableTags(enabledTagIds) {
  const enabled = Array.isArray(enabledTagIds) ? enabledTagIds : ALL_TAG_IDS;
  return TAGS.filter((tag) => enabled.includes(tag.id));
}

export const PARTICIPANT_SOURCE_BY_TAG = {
  [TAG_IDS.LEAVE]: ["EMPLOYEE"],
  [TAG_IDS.HQ_TOUR_PLAN]: ["HQ_TERRITORY"],
  [TAG_IDS.MEETING]: ["EMPLOYEE"],
  [TAG_IDS.DOCTOR_VISIT_PLAN]: ["EMPLOYEE", "DOCTOR"],
  [TAG_IDS.TODO_LIST]: ["EMPLOYEE"],
  [TAG_IDS.OTHER]: ["EMPLOYEE"],
};

function normalizeAttendingChoice(value) {
  if (typeof value !== "string") return "";

  const normalized = value.trim().toLowerCase();

  if (normalized === "yes") return "Yes";
  if (normalized === "no") return "No";
  if (normalized === "maybe") return "Maybe";

  return "";
}

export function buildEventDefaultValues({ event, defaultTag }) {
  const now = new Date();

  const startDate = event
    ? new Date(event.startDate)
    : now;

  const endDate = event
    ? new Date(event.endDate)
    : addMinutes(now, 60);

  const employeeParticipant =
    event?.participants?.find(
      (p) =>
        p.type === "Employee" &&
        String(p.id) === String(LOGGED_IN_USER.id)
    ) ??
    event?.participants?.find((p) => p.type === "Employee");

  return {
    title: event?.title ?? "",
    description: event?.description ?? "",
    startDate,
    endDate,
    tags: event?.tags ?? defaultTag ?? TAG_IDS.HQ_TOUR_PLAN,
    hqTerritory: event?.hqTerritory ?? "",
    meetingLocation: event?.meetingLocation ?? "",
    otherType: event?.otherType ?? "",
    employees: event?.employees,
    doctor: event?.doctor,
    assignedTo: event?.assignedTo,
    forceVisit:event?.forceVisit ?? false,
    distanceKm: event?.distanceKm ?? undefined,
    customer: event?.customer ?? "",
    custom_force_visit_reason:event?.custom_force_visit_reason ?? "",
    allocated_to: event?.allocated_to ?? "",
    shareEmployees: [],
    leaveType: event?.leaveType ?? "Casual Leave",
    reportTo: event?.reportTo ?? "",
    medicalAttachment: event?.medicalAttachment ?? "",
    allDay: event?.allDay ?? false,
    enableGoogleMeet:
      event?.enableGoogleMeet ??
      Boolean(event?.googleMeetLink),
    meetingAttendance:
      event?.participants
        ?.filter((participant) => participant.type === "Employee")
        .map((participant) => ({
          employeeId: String(participant.id),
          attending: normalizeAttendingChoice(participant.attending),
        })) ?? [],
    status: event?.status,
    priority: event?.priority,
    leavePeriod:
      event?.half_day || event?.leavePeriod === "Half"
        ? "Half"
        : "Full",
    halfDayDate: event?.halfDayDate
      ? new Date(event.halfDayDate)
      : undefined,
    halfDayPosition:
      (event?.half_day || event?.leavePeriod === "Half") &&
      event?.halfDayDate &&
      event?.endDate &&
      event?.startDate &&
      new Date(event.halfDayDate).toDateString() ===
        new Date(event.endDate).toDateString() &&
      new Date(event.startDate).toDateString() !==
        new Date(event.endDate).toDateString()
        ? "LAST_DAY"
        : "FIRST_DAY",
    approvedBy: event?.approvedBy ?? "",
    attending: normalizeAttendingChoice(employeeParticipant?.attending),
    custom_latitude: employeeParticipant?.custom_latitude ?? undefined,
    custom_longitude: employeeParticipant?.custom_longitude ?? undefined,
    pob_given: event?.pob_given ?? undefined,
    roleId: event?.roleId ?? LOGGED_IN_USER.roleId ?? "",
    leave_approver:
      event?.leave_approver ??
      LOGGED_IN_USER.leave_approver ??
      "",
    escalation_approver:
      event?.escalation_approver ??
      LOGGED_IN_USER.escalation_approver ??
      "",
    fsl_doctor_item: event?.fsl_doctor_item ?? [],
    // Preselected so the attachment field is there from the start.
    travelMode: event?.travelMode ?? "Flight", // TRAVEL_MODES.FLIGHT (ERP option)
    travelFrom: event?.travelFrom ?? "",
    travelTo: event?.travelTo ?? "",
    // An existing booking proof is its URL; a newly chosen one is a File.
    travelAttachment: event?.attachment || undefined,
  };
}
