import { format } from "date-fns";
import { COLOR_HEX_MAP, DEFAULT_COLORS } from "@calendar/components/calendar/constants";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { ERP_EVENT_FIELDS } from "@calendar/components/calendar/module/event/graphql/field-config";
import { otherWorkStatus } from "@calendar/lib/calendar/otherWork";
import { isBackdatedVisit } from "@calendar/lib/calendar/visit";

/**
 * Maps form values to an ERP Event document
 * - Handles create & update
 * - Adds name only when editing
 */

export function mapFormToErpEvent(values, options = {}) {
  const {
    erpName,
    employeeResolvers,
    doctorResolvers,
    googleCalendar,
    enableGoogleCalendarSync = false,
    existingEventParticipants = [],
    existingEndDate = null,
  } = options;
  const isDoctorVisitPlan =
    values.tags === TAG_IDS.DOCTOR_VISIT_PLAN;
  const isOtherWork = values.tags === TAG_IDS.OTHER;

  const isUpdate = Boolean(erpName);
  // The visit time already on record for the person saving, if any.
  const recordedOwnVisitTime =
    existingEventParticipants.find(
      (participant) =>
        participant.reference_doctype === "Employee" &&
        String(participant.reference_docname) === String(LOGGED_IN_USER.id)
    )?.[ERP_EVENT_FIELDS.participantVisitTimeWrite] ?? null;
  // Stamped once, on the save that marks the visit. A visit that is already
  // recorded gets reopened later to add or correct its POB, and that save must
  // not move when the visit happened (nor the event's ends_on, which follows
  // this) to whenever the form was reopened.
  const currentVisitTimestamp =
    isDoctorVisitPlan &&
    values.attending === "Yes" &&
    !recordedOwnVisitTime
      ? format(new Date(), "yyyy-MM-dd HH:mm:ss")
      : null;
  const meetingAttendanceMap = new Map(
    (Array.isArray(values.meetingAttendance) ? values.meetingAttendance : [])
      .filter((entry) => entry?.employeeId)
      .map((entry) => [String(entry.employeeId), entry.attending ?? ""])
  );
  function buildParticipants(values) {
    const existingEmployeeParticipants = existingEventParticipants.filter(
      (participant) =>
        participant.reference_doctype === "Employee"
    );
    const requestedEmployees = values.employees
      ? Array.isArray(values.employees)
        ? values.employees
        : [values.employees]
      : [];

    const resolveRequestedEmployeeId = (employee) => {
      if (!employee) return null;
      if (typeof employee === "object") {
        return employee.value ?? employee.id ?? null;
      }
      return employee;
    };

    const resolveExistingParticipantRoleId = (participant) => {
      return (
        participant?.[ERP_EVENT_FIELDS.participantRoleProfileWrite] ??
        participant?.role_profile?.name ??
        participant?.role_profile ??
        null
      );
    };

    const requestedEmployeeIds = requestedEmployees
      .map(resolveRequestedEmployeeId)
      .filter(Boolean);
    const creatorEmployeeId = LOGGED_IN_USER.id
      ? String(LOGGED_IN_USER.id)
      : null;
    const existingEmployeeIds = existingEmployeeParticipants
      .map((participant) => participant.reference_docname)
      .filter(Boolean);

    const employeeIdsToPersist = isUpdate
      ? [
          ...new Set(
            [
              ...existingEmployeeIds,
              ...requestedEmployeeIds,
              ...(creatorEmployeeId ? [creatorEmployeeId] : []),
            ].filter(Boolean)
          ),
        ]
      : [
          ...new Set(
            [
              ...requestedEmployeeIds,
              ...(creatorEmployeeId ? [creatorEmployeeId] : []),
            ].filter(Boolean)
          ),
        ];

    const employeeSource = employeeIdsToPersist.map((empId) => {
      const requestedEmployee =
        requestedEmployees.find(
          (employee) =>
            String(resolveRequestedEmployeeId(employee)) === String(empId)
        ) ?? null;
      const existingParticipant =
        existingEmployeeParticipants.find(
          (participant) =>
            String(participant.reference_docname) === String(empId)
        ) ?? null;

      const requestedEmail =
        typeof requestedEmployee === "object"
          ? requestedEmployee?.email ?? null
          : null;
      const requestedRoleId =
        typeof requestedEmployee === "object"
          ? requestedEmployee?.roleId ?? null
          : null;

      return {
        value: empId,
        email:
          requestedEmail ??
          existingParticipant?.email ??
          employeeResolvers?.getEmployeeFieldById(empId, "email") ??
          "",
        roleId:
          requestedRoleId ??
          resolveExistingParticipantRoleId(existingParticipant) ??
          employeeResolvers?.getEmployeeFieldById(empId, "roleId") ??
          null,
        existingParticipant,
      };
    });
    const participants = [];

    /* ---------- Employees only ---------- */
    if (employeeSource.length) {
      employeeSource.forEach((emp) => {
        const empId = emp?.value ?? null;
        const existingParticipant = emp?.existingParticipant ?? null;
        const empEmail =
          emp?.email ??
          employeeResolvers?.getEmployeeFieldById(
            empId,
            "email"
          );
        const empRoleId =
          emp?.roleId ??
          employeeResolvers?.getEmployeeFieldById(
            empId,
            "roleId"
          );

        if (!empId) {
          return;
        }

        const participant = {
          ...(existingParticipant ?? {}),
          reference_doctype: "Employee",
          reference_docname: empId,
          email: empEmail || "",
          ...(empRoleId && {
            [ERP_EVENT_FIELDS.participantRoleProfileWrite]: empRoleId,
          }),
        };

        // Doctor Visit Edit logic
        if (isDoctorVisitPlan) {
          if (
            String(empId) === String(LOGGED_IN_USER.id) &&
            (values.attending === "Yes" || values.attending === "No")
          ) {
            participant.attending = values.attending;
          }

          if (
            String(empId) === String(LOGGED_IN_USER.id) &&
            values.custom_latitude &&
            values.custom_longitude
          ) {
            participant.custom_latitude = parseFloat(values.custom_latitude);
            participant.custom_longitude = parseFloat(values.custom_longitude);
          }

          if (
            String(empId) === String(LOGGED_IN_USER.id) &&
            typeof values.distanceKm === "number"
          ) {
            participant[ERP_EVENT_FIELDS.participantDistanceWrite] =
              values.distanceKm;
          }

          if (String(empId) === String(LOGGED_IN_USER.id)) {
            participant[ERP_EVENT_FIELDS.participantForceVisitWrite] =
              values.forceVisit ? 1 : 0;
          }

          if (
            String(empId) === String(LOGGED_IN_USER.id) &&
            currentVisitTimestamp
          ) {
            participant[
              ERP_EVENT_FIELDS.participantVisitTimeWrite
            ] = currentVisitTimestamp;
          }

          if (
            String(empId) === String(LOGGED_IN_USER.id) &&
            values.custom_force_visit_reason
          ) {
            participant[
              ERP_EVENT_FIELDS.participantForceVisitReasonWrite
            ] = values.custom_force_visit_reason;
          }
        }

        if (values.tags === TAG_IDS.MEETING) {
          const meetingAttending = meetingAttendanceMap.get(String(empId));
          if (meetingAttending === "Yes" || meetingAttending === "No" || meetingAttending === "Maybe") {
            participant.attending = meetingAttending;
          } else if (existingParticipant?.attending) {
            participant.attending = existingParticipant.attending;
          }
        }

        participants.push(participant);
      });
    }

    return participants;
  }

  function resolveDoctorLinkId(doctorValue) {
    if (!doctorValue) return "";

    if (Array.isArray(doctorValue)) {
      return resolveDoctorLinkId(doctorValue[0]);
    }

    if (typeof doctorValue === "object") {
      return (
        doctorValue.value ??
        doctorValue.name ??
        doctorValue.code ??
        ""
      );
    }

    return String(doctorValue);
  }

  function resolveDoctorCoordinate(doctorValue, field) {
    if (!doctorValue) return null;

    if (Array.isArray(doctorValue)) {
      return resolveDoctorCoordinate(doctorValue[0], field);
    }

    if (typeof doctorValue === "object") {
      const value = doctorValue[field];
      if (value === undefined || value === null || value === "") {
        return null;
      }
      const numericValue = Number(value);
      return Number.isNaN(numericValue) ? null : numericValue;
    }

    const doctorId = resolveDoctorLinkId(doctorValue);
    const resolvedValue = doctorResolvers?.getDoctorFieldById(
      doctorId,
      field
    );
    if (resolvedValue === undefined || resolvedValue === null || resolvedValue === "") {
      return null;
    }

    const numericValue = Number(resolvedValue);
    return Number.isNaN(numericValue) ? null : numericValue;
  }

  const eventParticipants = buildParticipants(values);
  const employeeParticipants = eventParticipants.filter(
    (participant) =>
      participant.reference_doctype === "Employee"
  );
  const allEmployeeParticipantsVisited =
    isDoctorVisitPlan &&
    employeeParticipants.length > 0 &&
    employeeParticipants.every(
      (participant) =>
        String(participant.attending ?? "").toLowerCase() ===
          "yes" &&
        Boolean(
          participant[
            ERP_EVENT_FIELDS.participantVisitTimeWrite
          ]
        )
    );
  const hasEmployeeAttendingYes =
    isDoctorVisitPlan && allEmployeeParticipantsVisited;
  const resolvedColor = hasEmployeeAttendingYes
    ? DEFAULT_COLORS.EVENT_COMPLETED
    : values.color;
  const fallbackEndDate =
    existingEndDate != null
      ? new Date(existingEndDate)
      : values.endDate;
  const computedEndDate =
    isDoctorVisitPlan && allEmployeeParticipantsVisited && currentVisitTimestamp
      ? new Date(currentVisitTimestamp.replace(" ", "T"))
      : fallbackEndDate;
  // ERP rejects an Event whose ends_on is before starts_on ("Ends on must be
  // after Starts on"). When a doctor visit is force-completed before its planned
  // date, the visit timestamp used as ends_on can fall before starts_on — clamp
  // it so the event never ends before it begins. Mirrors the calendar-state
  // clamp in buildCalendarEvent (add-edit-event-dialog).
  const startDate = values.startDate ? new Date(values.startDate) : null;
  // A backdated visit ends on its planned day (same clock time), not on the
  // day it was entered; ERP moves its visit time there too (Event Backdate
  // Stamp server script).
  const visitEndDate =
    startDate &&
    computedEndDate &&
    computedEndDate !== fallbackEndDate &&
    isBackdatedVisit(values.startDate)
      ? new Date(
          startDate.getFullYear(),
          startDate.getMonth(),
          startDate.getDate(),
          computedEndDate.getHours(),
          computedEndDate.getMinutes(),
          computedEndDate.getSeconds()
        )
      : computedEndDate;
  const resolvedEndDate =
    startDate && visitEndDate && visitEndDate < startDate
      ? startDate
      : visitEndDate;

  const isBirthday = values.tags === "Birthday";
  const doctorId = resolveDoctorLinkId(values.doctor);
  const doctorLatitude = resolveDoctorCoordinate(
    values.doctor,
    "custom_latitude"
  );
  const doctorLongitude = resolveDoctorCoordinate(
    values.doctor,
    "custom_longitude"
  );
  // `google_calendar` is the only switch that still matters for Google: with it
  // empty, saveEvent() skips its sync nudge and the backend Scheduler job has
  // nothing to pick up. So the enableGoogleCalendarSync setting gates it —
  // hardcoding this to true made every event sync regardless of the setting.
  // sync_with_google_calendar stays 0 either way (see below).
  const shouldSyncWithGoogleCalendar = Boolean(enableGoogleCalendarSync);
  const doc = {
    // doctype: "Event",
    subject: values.title,
    description: values.description,
    attending: values.attending,
    starts_on: format(values.startDate, "yyyy-MM-dd HH:mm:ss"),
    ends_on: format(resolvedEndDate, "yyyy-MM-dd HH:mm:ss"),
    [ERP_EVENT_FIELDS.roleProfileWrite]:
      values.roleId ?? LOGGED_IN_USER.roleId,
    event_category: values.tags,
    color:
      COLOR_HEX_MAP[resolvedColor] ??
      COLOR_HEX_MAP.blue,
    all_day: isBirthday || values.allDay ? 1 : 0,
    // Other Work is Public so ERP returns it to admin / IT / GM / CEO, who sit
    // outside every reporting chain and so get no upward share. The calendar's
    // own filter still keeps it from colleagues (see filterCalendarEvents).
    event_type: isOtherWork ? "Public" : "Private",
    status: isOtherWork
      ? otherWorkStatus(values.startDate)
      : isDoctorVisitPlan && allEmployeeParticipantsVisited
        ? "Completed"
        : "Open",
    docstatus: 0,
    event_participants: eventParticipants,
    // Other Work's HQ (picked from every HQ) goes in "Hq Territory" and leaves
    // the permission HQ (custom_hq) untouched; everything else keeps custom_hq.
    [ERP_EVENT_FIELDS.hqWrite]: isOtherWork ? undefined : values.hqTerritory || "",
    [ERP_EVENT_FIELDS.hqTerritoryWrite]: isOtherWork ? values.hqTerritory || "" : undefined,
    // Other Work keeps its place here too (the Other work sheet); a save that
    // carries no place (the older form) leaves the saved one alone.
    [ERP_EVENT_FIELDS.meetingLocationWrite]:
      values.tags === TAG_IDS.MEETING
        ? values.meetingLocation || ""
        : values.tags === TAG_IDS.OTHER
          ? values.meetingLocation
          : "",
    // Left out (undefined) for other event types so their saves don't touch it.
    [ERP_EVENT_FIELDS.otherTypeWrite]:
      values.tags === TAG_IDS.OTHER ? values.otherType || "" : undefined,
    [ERP_EVENT_FIELDS.doctorWrite]: doctorId,
    [ERP_EVENT_FIELDS.doctorLatitudeWrite]: doctorLatitude,
    [ERP_EVENT_FIELDS.doctorLongitudeWrite]: doctorLongitude,
    [ERP_EVENT_FIELDS.pobGivenWrite]:
      isDoctorVisitPlan &&
      (Number(values.pob_given) === 1 || Number(values.pob_given) === 0)
        ? Number(values.pob_given)
        : undefined,
    // Frappe's native Event hook syncs to Google Calendar synchronously
    // in-request when this flag is 1 — confirmed via backend profiling to add
    // ~1.7-1.9s to every save. A backend Scheduler Event now syncs
    // asynchronously instead, so this must always stay 0; saveEvent() nudges
    // that sync via a non-blocking sync_event_google_Calendar call keyed off
    // google_calendar below instead of this flag.
    sync_with_google_calendar: 0,
    google_calendar: shouldSyncWithGoogleCalendar
      ? googleCalendar || "IT Elbrit"
      : "",
    add_video_conferencing:
      shouldSyncWithGoogleCalendar &&
      values.tags === TAG_IDS.MEETING &&
      values.enableGoogleMeet &&
      !values.allDay
        ? 1
        : 0,
  };

  /* ------------------------------------
     🎂 Birthday repeat logic (ERP)
  ------------------------------------ */
  if (isBirthday) {
    doc.repeat_this_event = 1;
    doc.repeat_on = "Yearly";
  }
  if (!erpName) {
    doc[ERP_EVENT_FIELDS.ownerEmployeeWrite] = LOGGED_IN_USER.id;
  }
  // Only include name for UPDATE
  if (erpName) {
    doc.name = erpName;
  }

  return doc;
}


export function serializeEventDoc(doc) {
  return JSON.stringify(doc);
}
