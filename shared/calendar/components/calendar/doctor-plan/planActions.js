"use client";

import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { DEFAULT_COLORS, TAG_IDS } from "@calendar/components/calendar/constants";
import { mapFormToErpEvent } from "@calendar/components/calendar/module/event/mappers/event-to-erp";
import { deleteEventFromErp, saveEvent } from "@calendar/components/calendar/module/event/services/event.service";
import { buildParticipantsWithDetails, joinDoctorVisit, leaveDoctorVisit } from "@calendar/lib/helper";
import { composeDoctorVisitTitle, createTeamNameResolver } from "@calendar/lib/calendar/doctor-visit-title";
import {
  resolveLoggedInRoleId,
  resolveSuperiorShareUserIds,
  resolveSuperiorShareUserIdsAboveSm,
} from "@calendar/lib/employeeHeirachy";

/* The ERP writes behind the Doctor visits sheet's action bar (Planner, step 4).

   ADD TO PLAN makes each visit exactly the way the visit form does
   (add-edit-event-dialog handleDoctorVisitPlan): the same mapper, so the person
   saving is the owner and a participant and the doctor's BE is added beside
   them; the same superiors-above-SM share; one save at a time, because
   concurrent writes to the Event table are what produce the lock timeouts
   saveEvent retries around.

   JOIN VISIT is the visit dialog's own Join (joinDoctorVisit), and its undo
   that dialog's Leave.

   ASK TO PLAN writes nothing (agreed Dec 2026): the sheet only marks it.

   Every function reports per card what landed and what did not, so one
   doctor failing never hides the others, and undo touches only what landed. */

// A handled refusal reads as what it means. "No permission" is ERP not letting
// this login open the visit (it is someone else's Private event), so there is
// nothing to join from here -- the visit's owner has to add you.
const reasonOf = (error) =>
  /no permission|not permitted|403/i.test(error?.message ?? "")
    ? "ERP doesn't let you open this visit, so ask its owner to add you"
    : error?.message || "ERP refused the save";

const me = () => String(LOGGED_IN_USER.id ?? "");

export const employeeOptionsOf = (users = []) =>
  users.map((u) => ({ value: String(u.id), label: u.name, email: u.email ?? "", roleId: u.roleId ?? null }));

export const byIdResolvers = (options) => {
  const byId = new Map(options.map((o) => [o.value, o]));
  return {
    getEmployeeFieldById: (id, field) => byId.get(String(id))?.[field] ?? null,
    getEmployeeEmailById: (id) => byId.get(String(id))?.email ?? null,
    getEmployeeNameById: (id) => byId.get(String(id))?.label ?? null,
  };
};

/* Who a new visit is shared with: the saver's managers above the SM (ERP's own
   upline script shares up to the SM), or the whole chain where that script
   does nothing -- the form's newEventSuperiorUserIds. */
export function shareIdsFor(users, edges) {
  const roleId = resolveLoggedInRoleId(users);
  const myEmail = LOGGED_IN_USER.email;
  const aboveSm = resolveSuperiorShareUserIdsAboveSm(edges, users, roleId);
  const ids = aboveSm === null ? (roleId ? resolveSuperiorShareUserIds(edges, users, roleId) : []) : aboveSm;
  return ids.filter((id) => id !== myEmail);
}

// The visit starts on the planned day at the current clock time, as the form's
// date picker leaves it; it ends when it starts until someone marks it done.
function visitStart(day) {
  const now = new Date();
  const start = new Date(day);
  start.setHours(now.getHours(), now.getMinutes(), 0, 0);
  return start;
}

/**
 * Add each card's doctor to the plan of the card's BE, for `day`.
 * cards: [{ key, seat, hq, doctor, ... }]; beOf(seat) -> { id, name, email, roleId } | null
 * -> { added: [{ card, name, calendarEvent }], failed: [{ card, reason }] }
 */
// `note` goes on each visit's description (the BE page's travel note).
export async function addToPlan({ cards, day, beOf, users, edges, onProgress, note = "" }) {
  const options = employeeOptionsOf(users);
  const resolvers = byIdResolvers(options);
  const teamName = createTeamNameResolver(users, edges)(me());
  const shareWithUserIds = shareIdsFor(users, edges);
  const startDate = visitStart(day);
  const added = [];
  const failed = [];

  for (const card of cards) {
    onProgress?.(added.length + failed.length, cards.length);
    const be = beOf(card.seat);
    if (!be) {
      failed.push({ card, reason: "no one holds this seat" });
      continue;
    }
    const values = {
      tags: TAG_IDS.DOCTOR_VISIT_PLAN,
      title: composeDoctorVisitTitle(card.doctor?.label ?? card.name, teamName),
      doctor: card.doctor ?? card.doctorId,
      startDate,
      endDate: startDate,
      hqTerritory: card.hq,
      employees: [{ value: String(be.id), email: be.email ?? "", roleId: be.roleId ?? card.seat }],
      color: DEFAULT_COLORS.EVENT,
      allDay: false,
      ...(note ? { description: note } : {}),
    };
    try {
      const erpDoc = mapFormToErpEvent(values, { employeeResolvers: resolvers, enableGoogleCalendarSync: false });
      const saved = await saveEvent(erpDoc, { shareWithUserIds, deferShareSync: true, skipExistingShareCheck: true });
      added.push({
        card,
        name: saved.name,
        calendarEvent: {
          erpName: saved.name,
          id: saved.name,
          title: values.title,
          startDate: startDate.toISOString(),
          endDate: startDate.toISOString(),
          color: DEFAULT_COLORS.EVENT,
          tags: TAG_IDS.DOCTOR_VISIT_PLAN,
          allDay: false,
          ownerEmployeeId: me(),
          ownerEmail: LOGGED_IN_USER.email,
          ownerFullName: LOGGED_IN_USER.name,
          owner: { id: me(), email: LOGGED_IN_USER.email, fullName: LOGGED_IN_USER.name ?? me() },
          hqTerritory: card.hq,
          doctor: card.doctorId,
          event_participants: erpDoc.event_participants,
          participants: buildParticipantsWithDetails(erpDoc.event_participants, { employeeOptions: options }),
          status: erpDoc.status,
        },
      });
    } catch (error) {
      console.warn(`Doctor plan: could not add ${card.doctorId} to the plan`, error);
      failed.push({ card, reason: reasonOf(error) });
    }
  }
  onProgress?.(cards.length, cards.length);
  return { added, failed };
}

/** Undo of addToPlan: delete the visits it made. -> names that could not be deleted */
export async function removeFromPlan(names) {
  const left = [];
  for (const name of names) {
    try {
      await deleteEventFromErp(name, "Event");
    } catch (error) {
      console.warn(`Doctor plan: could not remove visit ${name}`, error);
      left.push(name);
    }
  }
  return left;
}

const withMe = (event, options) => {
  const rows = [...(event.event_participants ?? []), { reference_doctype: "Employee", reference_docname: me() }];
  return { ...event, event_participants: rows, participants: buildParticipantsWithDetails(rows, { employeeOptions: options }) };
};
const withoutMe = (event, options) => {
  const rows = (event.event_participants ?? []).filter(
    (p) => !(p.reference_doctype === "Employee" && String(p.reference_docname) === me())
  );
  return { ...event, event_participants: rows, participants: buildParticipantsWithDetails(rows, { employeeOptions: options }) };
};

export const isOnVisit = (event) =>
  (event?.participants ?? []).some((p) => p?.type === "Employee" && String(p.id) === me()) ||
  (event?.event_participants ?? []).some(
    (p) => p?.reference_doctype === "Employee" && String(p.reference_docname) === me()
  );

/**
 * Join the planned visits of `cards` (each card.event is the calendar event).
 * Visits already joined are skipped. -> { joined: [{ card, event }], failed: [{ card, reason }] }
 */
export async function joinVisits({ cards, users, onProgress }) {
  const options = employeeOptionsOf(users);
  const joined = [];
  const failed = [];
  const events = new Map();
  cards.forEach((card) => {
    if (card.event?.erpName && !isOnVisit(card.event)) events.set(card.event.erpName, card);
  });
  let n = 0;
  for (const [erpName, card] of events) {
    onProgress?.(n++, events.size);
    try {
      await joinDoctorVisit({ erpName, employeeId: me() });
      joined.push({ card, event: withMe(card.event, options) });
    } catch (error) {
      console.warn(`Doctor plan: could not join visit ${erpName}`, error);
      failed.push({ card, reason: reasonOf(error) });
    }
  }
  onProgress?.(events.size, events.size);
  return { joined, failed };
}

/** Undo of joinVisits. -> { left: [event], failed: [event] } */
export async function leaveVisits({ events, users }) {
  const options = employeeOptionsOf(users);
  const left = [];
  const failed = [];
  for (const event of events) {
    try {
      await leaveDoctorVisit({ erpName: event.erpName, employeeId: me() });
      left.push(withoutMe(event, options));
    } catch (error) {
      console.warn(`Doctor plan: could not leave visit ${event.erpName}`, error);
      failed.push(event);
    }
  }
  return { left, failed };
}
