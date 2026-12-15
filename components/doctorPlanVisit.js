/**
 * Plan a doctor visit from the Doctor page, the planner's way, without
 * opening the planner.
 *
 * WHAT IS SAVED is exactly what the planner's own form saves for a new
 * "Doctor Visit plan" (shared/calendar/.../add-edit-event-dialog.jsx,
 * handleDoctorVisitPlan): one ERP Event per doctor, built by the planner's
 * mapFormToErpEvent and written by its saveEvent, shared upward with the same
 * managers (newEventSuperiorUserIds), titled "<doctor>-Visit-<team>"
 * (composeDoctorVisitTitle). Everything here is IMPORTED from shared/calendar;
 * nothing there is changed (it is copied in from another repo by
 * `npm run copy-shared`). The planner's own rules that are local to its form
 * are repeated below, each naming the line it copies (12 Dec 2026).
 *
 * THE RULES, as the planner applies them to a new visit:
 *   - A past day only while ERP's backdate window for DR visits is open
 *     (pastDayRefusal).
 *   - Not on a day the planner shows you on leave (doctorVisitBlockReason:
 *     pending or approved leave).
 *   - The HQ: that day's HQ Tour Plan's HQ if you have one, else your own
 *     seat's HQ when it is one of yours, else your only HQ; with several the
 *     reader picks. It must be one of your HQs (resolveOwnHqOptions: your
 *     seat's and every seat's below you) or that day's HQ Tour Plan's.
 *   - Every doctor must be one of that HQ's doctors (fetchDoctorsByRoles over
 *     the seats at that HQ, yours and below).
 *   - Not a doctor you already have a visit for on that day.
 *   - Not saved while the team list (who the visit is shared with) is missing.
 * Left out, as the user asked (12 Dec 2026): planning leave and conference.
 */

import { addMinutes, endOfMonth, format, startOfDay, startOfMonth } from "date-fns";
import { AUTH_CONFIG, LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { ELBRIT_ROLEID, normalizeRoleProfiles } from "@calendar/components/calendar/module/event/graphql/events.query";
import { mapFormToErpEvent } from "@calendar/components/calendar/module/event/mappers/event-to-erp";
import { mapEmployeesToCalendarUsers } from "@calendar/components/calendar/module/event/services/employee-to-calendar-user";
import {
  fetchEventsByRange,
  findExistingEventByNaturalKey,
  saveEvent,
} from "@calendar/components/calendar/module/event/services/event.service";
import { fetchDoctorsByRoles, fetchEmployeeNodes } from "@calendar/components/calendar/module/event/services/master-data.service";
import { BACKDATE_TYPES, isBackdateOpen, loadBackdateWindows } from "@calendar/lib/calendar/backdate";
import { composeDoctorVisitTitle, createTeamNameResolver } from "@calendar/lib/calendar/doctor-visit-title";
import { doctorVisitBlockReason } from "@calendar/lib/calendar/leaveDay";
import { getCached } from "@calendar/lib/data-cache";
import {
  resolveLoggedInRoleId,
  resolveOwnHqOptions,
  resolveSeatHqs,
  resolveSuperiorShareUserIds,
  resolveSuperiorShareUserIdsAboveSm,
} from "@calendar/lib/employeeHeirachy";
import { graphqlRequest } from "@calendar/lib/graphql-client";

export const DVP = TAG_IDS.DOCTOR_VISIT_PLAN;

/* ------------------------------------------------------------- identity */

/**
 * Point the planner's code at this login, as its AuthProvider does
 * (shared/calendar/components/auth/auth-context.jsx:18-30), from the page's
 * layout data ($ctx.layoutData), mapped the way pages/planner passes `me`.
 */
export function bindPlanner({ erpUrl, authToken, me }) {
  const token = String(authToken ?? "").replace(/^token\s+/i, "").trim();
  if (!erpUrl || !token || !me?.employee) return false;
  AUTH_CONFIG.erpUrl = erpUrl;
  AUTH_CONFIG.authToken = token;
  LOGGED_IN_USER.id = me.employee;
  LOGGED_IN_USER.name = me.employee_name || me.employee;
  LOGGED_IN_USER.email = me.company_email || null;
  LOGGED_IN_USER.role = me.designation__name || "System User";
  LOGGED_IN_USER.status = me.status ? "Active" : "Inactive";
  LOGGED_IN_USER.roleId = me.custom_role_profile__name || null;
  LOGGED_IN_USER.leave_approver = me.leave_approver__name || null;
  LOGGED_IN_USER.escalation_approver = me.custom_escalation_approver__name ?? null;
  return true;
}

/* ----------------------------------------------------------------- team */

// The planner's bootstrap (calendar-context/bootstrapping.js:13-45): the same
// employee options and the same cached role tree.
function mapEmployeesToOptions(employees = []) {
  return employees.map((employee) => ({
    doctype: "Employee",
    value: employee.name,
    label: employee.employee_name,
    email: employee.user_id || employee.company_email,
    role: employee.designation?.name ?? null,
    roleId: employee.role_id,
    hqTerritory: employee.fsl_hq__name || employee.custom_territory__name || null,
    leave_approver: employee.leave_approver?.name ?? null,
  }));
}

function fetchRoleEdges() {
  return getCached("ELBRIT_ROLE_PROFILES", async () => {
    const raw = await graphqlRequest(ELBRIT_ROLEID, { first: 1000 });
    const edges = normalizeRoleProfiles(raw)?.ElbritRoleIDS?.edges ?? [];
    if (!edges.length) throw new Error("ERP returned no role profiles");
    return edges;
  });
}

let teamPromise = null;
let teamKey = "";

/** Employees, calendar users and the role tree, once per login. */
export function loadTeam() {
  const key = `${AUTH_CONFIG.erpUrl}|${AUTH_CONFIG.authToken}`;
  if (teamPromise && teamKey === key) return teamPromise;
  teamKey = key;
  teamPromise = Promise.allSettled([fetchEmployeeNodes(), fetchRoleEdges()]).then(([emp, roles]) => {
    const employees = emp.status === "fulfilled" ? emp.value ?? [] : [];
    const me = employees.find((e) => e.name === LOGGED_IN_USER.id);
    if (me?.user_id) LOGGED_IN_USER.login_email = me.user_id;
    const team = {
      users: mapEmployeesToCalendarUsers(employees),
      employeeOptions: mapEmployeesToOptions(employees),
      edges: roles.status === "fulfilled" ? roles.value : [],
      ready: emp.status === "fulfilled" && roles.status === "fulfilled" && employees.length > 0,
    };
    if (!team.ready) teamPromise = null; // the next open asks again
    return team;
  });
  return teamPromise;
}

/** The planner's derived values for this login (dialog :669-705, :820-912, :1793-1810). */
export function deriveSeat(team) {
  const { users, employeeOptions, edges } = team;
  const meId = String(LOGGED_IN_USER.id ?? "");
  const email = String(LOGGED_IN_USER.email ?? "").toLowerCase();
  const meRow =
    employeeOptions.find((e) => String(e.value) === meId) ??
    employeeOptions.find((e) => email && String(e.email ?? "").toLowerCase() === email) ??
    null;
  const roleId = resolveLoggedInRoleId(users) ?? LOGGED_IN_USER.roleId ?? meRow?.roleId ?? null;
  const myHq = meRow?.hqTerritory ?? null;
  const ownHqOptions = resolveOwnHqOptions(employeeOptions, edges, roleId, myHq);
  const seatHqs = resolveSeatHqs(edges, roleId);
  const ownSeatHq = seatHqs.get(roleId) ?? myHq;

  const shareUsers = users.length
    ? users
    : employeeOptions.map((e) => ({ id: e.value, email: e.email, roleId: e.roleId }));
  let superiors = resolveSuperiorShareUserIds(edges, shareUsers, roleId).filter((id) => id !== LOGGED_IN_USER.email);
  if (
    !superiors.length &&
    LOGGED_IN_USER.leave_approver &&
    !shareUsers.some((u) => u.email === LOGGED_IN_USER.leave_approver)
  ) {
    superiors = [LOGGED_IN_USER.leave_approver];
  }
  const aboveSm = resolveSuperiorShareUserIdsAboveSm(edges, shareUsers, roleId);
  const shareWith = aboveSm === null ? superiors : aboveSm.filter((id) => id !== LOGGED_IN_USER.email);

  return {
    roleId,
    meRow,
    ownHqOptions,
    seatHqs,
    ownSeatHq,
    shareWith,
    teamName: createTeamNameResolver(users, edges)(LOGGED_IN_USER.id),
  };
}

/* --------------------------------------------------------------- the month */

/** Today to the end of this month, plus earlier days of it a backdate window opens. */
export function planDays(now = new Date()) {
  const today = startOfDay(now);
  const days = [];
  for (let d = startOfMonth(today); d <= endOfMonth(today); d = addMinutes(d, 24 * 60)) {
    const day = startOfDay(d);
    if (day >= today || isBackdateOpen(day, now, BACKDATE_TYPES.DR_VISIT)) days.push(day);
  }
  return days;
}

/** This month's events as the planner reads them (leave included). */
export async function loadMonth(now = new Date()) {
  await loadBackdateWindows().catch(() => null);
  const start = startOfMonth(now);
  const end = endOfMonth(now);
  const events = await fetchEventsByRange(start, end, "month", {
    includeLeaves: true,
    includeTodos: false,
    includeTravelRequests: false,
  });
  return Array.isArray(events) ? events : [];
}

const sameDay = (a, b) => startOfDay(new Date(a)).getTime() === startOfDay(new Date(b)).getTime();
const isMine = (ev) =>
  String(ev?.ownerEmployeeId ?? "") === String(LOGGED_IN_USER.id) ||
  (ev?.participants ?? []).some((p) => String(p?.id) === String(LOGGED_IN_USER.id));

/** The day's HQ Tour Plan you are on (dialog :1768). */
export function hqPlanOn(events, day) {
  return (
    events.find((ev) => {
      if (ev.tags !== TAG_IDS.HQ_TOUR_PLAN) return false;
      if (!(ev.participants ?? []).some((p) => String(p.id) === String(LOGGED_IN_USER.id))) return false;
      const s = startOfDay(new Date(ev.startDate));
      const e = startOfDay(new Date(ev.endDate ?? ev.startDate));
      const d = startOfDay(day);
      return d >= s && d <= e;
    }) ?? null
  );
}

/** The HQ a visit on this day starts on, and the HQs the reader may pick (dialog :1805). */
export function hqFor(seat, events, day) {
  const plan = hqPlanOn(events, day);
  const options = seat.ownHqOptions.map((o) => o.value);
  if (plan?.hqTerritory && !options.includes(plan.hqTerritory)) options.unshift(plan.hqTerritory);
  const hq =
    plan?.hqTerritory ??
    (seat.ownHqOptions.some((o) => o.value === seat.ownSeatHq) ? seat.ownSeatHq : null) ??
    (seat.ownHqOptions.length === 1 ? seat.ownHqOptions[0].value : null);
  return { hq, options, fromPlan: Boolean(plan?.hqTerritory) };
}

const hqDoctors = new Map();

/** The HQ's doctors, as the planner lists them (dialog :1933-1967). */
export function doctorsOfHq(seat, hq) {
  if (!hq) return Promise.resolve([]);
  const roles = [];
  seat.seatHqs.forEach((h, roleId) => {
    if (h === hq) roles.push(roleId);
  });
  const key = `${AUTH_CONFIG.authToken}|${hq}|${roles.sort().join("|")}`;
  if (!hqDoctors.has(key)) {
    const p = fetchDoctorsByRoles(roles, hq).catch(() => {
      hqDoctors.delete(key);
      return null;
    });
    hqDoctors.set(key, p);
  }
  return hqDoctors.get(key);
}

/**
 * The checks for these doctors on this day, in the planner's order, and the
 * first refusal (null when the visit can be planned). `hqList` is the HQ's
 * doctors: undefined while loading, null when it failed to load.
 *   check: { state: "ok" | "no" | "wait", text }
 */
export function dayChecks({ seat, events, day, hq, hqList, codes, names, perDoctor = false, now = new Date() }) {
  const who = (list) => list.map((c) => names[c] || c).join(", ");
  const checks = [];
  let refusal = null;
  const add = (state, text, why) => {
    checks.push({ state, text });
    if (state === "no" && !refusal) refusal = why || text;
  };

  if (startOfDay(day) < startOfDay(now) && !isBackdateOpen(day, now, BACKDATE_TYPES.DR_VISIT)) {
    add("no", "This day has passed");
    return { checks, refusal };
  }
  const leave = doctorVisitBlockReason(events, LOGGED_IN_USER.id, day);
  add(leave ? "no" : "ok", leave ? "You're on leave that day" : "You're not on leave that day");

  const plan = hqPlanOn(events, day);
  if (!hq) add("no", "Pick the HQ");
  else if (hq !== plan?.hqTerritory && !seat.ownHqOptions.some((o) => o.value === hq)) add("no", `${hq} is not one of your HQs`);
  else add("ok", plan?.hqTerritory === hq ? `${hq}, from your HQ Tour Plan` : `${hq} is one of your HQs`);

  // perDoctor: the HQ-doctor and already-planned checks run per doctor (doctorRows).
  if (perDoctor) return { checks, refusal };

  if (hq) {
    if (hqList === undefined) add("wait", `Checking ${hq}'s doctors…`);
    else if (hqList === null) add("no", `Couldn't load ${hq}'s doctors. Try again.`);
    else {
      const missing = codes.filter((c) => !hqList.some((d) => d.value === c));
      add(
        missing.length ? "no" : "ok",
        missing.length
          ? `${who(missing)} ${missing.length === 1 ? "is" : "are"} not one of ${hq}'s doctors`
          : codes.length === 1
            ? `${who(codes)} is one of ${hq}'s doctors`
            : `All ${codes.length} doctors are ${hq}'s doctors`,
      );
    }
  }

  const dup = codes.filter((c) =>
    events.some(
      (ev) =>
        ev.tags === DVP &&
        isMine(ev) &&
        sameDay(ev.startDate, day) &&
        (Array.isArray(ev.doctor) ? ev.doctor : [ev.doctor]).includes(c),
    ),
  );
  add(
    dup.length ? "no" : "ok",
    dup.length ? `Already planned on this day: ${who(dup)}` : "Not already planned on this day",
  );
  return { checks, refusal };
}

/**
 * Each doctor on its own, so one doctor can't block the others (the user,
 * 2026-12-14). `lists` holds the doctors of every HQ loaded so far; a doctor
 * that isn't one of `hq`'s but is one of another of your HQs gets `fixHq`.
 *   row: { code, state: "ok" | "no" | "wait", why, fixHq? }
 */
export function doctorRows({ events, day, hq, hqList, codes, lists = {}, options = [] }) {
  return codes.map((code) => {
    const dup = events.some(
      (ev) =>
        ev.tags === DVP &&
        isMine(ev) &&
        sameDay(ev.startDate, day) &&
        (Array.isArray(ev.doctor) ? ev.doctor : [ev.doctor]).includes(code),
    );
    if (dup) return { code, state: "no", why: "Already planned on this day" };
    if (!hq) return { code, state: "no", why: "Pick the HQ" };
    if (hqList === undefined) return { code, state: "wait", why: `Checking ${hq}'s doctors…` };
    if (hqList === null) return { code, state: "no", why: `Couldn't load ${hq}'s doctors` };
    if (hqList.some((d) => d.value === code)) return { code, state: "ok", why: hq };
    const fixHq =
      options.find((h) => h !== hq && Array.isArray(lists[h]) && lists[h].some((d) => d.value === code)) ?? null;
    return { code, state: "no", why: `Not one of ${hq}'s doctors`, fixHq };
  });
}

/* ----------------------------------------------------------------- save */

function employeeResolversOf(options) {
  const byId = new Map(options.filter((e) => e?.value).map((e) => [e.value, e]));
  const byEmail = new Map(options.filter((e) => e?.email).map((e) => [String(e.email).toLowerCase(), e]));
  return {
    getEmployeeIdByEmail: (m) => (m ? byEmail.get(String(m).toLowerCase())?.value ?? null : null),
    getEmployeeEmailById: (id) => (id ? String(byId.get(id)?.email ?? "").toLowerCase() || null : null),
    getEmployeeNameById: (id) => (id ? byId.get(id)?.label ?? null : null),
    getEmployeeFieldById: (id, field) => (id ? byId.get(id)?.[field] ?? null : null),
    getEmployeeNameByEmail: (m) => (m ? byEmail.get(String(m).toLowerCase())?.label ?? null : null),
  };
}

function doctorResolversOf(list) {
  const byId = new Map(list.filter((d) => d?.value).map((d) => [d.value, d]));
  return {
    getDoctorNameById: (id) => byId.get(id)?.label ?? null,
    getDoctorCityById: (id) => byId.get(id)?.city ?? null,
    getDoctorFieldById: (id, field) => byId.get(id)?.[field],
  };
}

/**
 * Save one visit per doctor, one after another (the planner's own order).
 * `retry`: an earlier try from this sheet failed, so a document ERP may
 * already hold is looked up first (dialog :1549).
 * Returns { saved: [code...], failed: [{ code, message }] }.
 */
export async function savePlan({ team, seat, day, hq, doctors, retry = false }) {
  const when = new Date(day);
  const now = new Date();
  when.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
  const employeeResolvers = employeeResolversOf(team.employeeOptions);
  const doctorResolvers = doctorResolversOf(doctors);
  const saved = [];
  const failed = [];
  for (const doctor of doctors) {
    const values = {
      title: composeDoctorVisitTitle(doctor.label, seat.teamName),
      description: "",
      startDate: when,
      endDate: when,
      allDay: true,
      tags: DVP,
      hqTerritory: hq,
      employees: seat.meRow ?? undefined,
      doctor,
      roleId: LOGGED_IN_USER.roleId ?? "",
      attending: "",
      forceVisit: false,
      custom_force_visit_reason: "",
    };
    const erpDoc = mapFormToErpEvent(values, {
      employeeResolvers,
      doctorResolvers,
      enableGoogleCalendarSync: false,
      googleCalendar: "IT Elbrit",
    });
    try {
      let name = null;
      if (retry) {
        name = await findExistingEventByNaturalKey({
          subject: erpDoc.subject,
          startsOn: erpDoc.starts_on,
          eventCategory: erpDoc.event_category,
        }).catch(() => null);
      }
      if (!name) {
        const res = await saveEvent(erpDoc, {
          shareWithUserIds: seat.shareWith,
          deferShareSync: true,
          skipExistingShareCheck: true,
        });
        name = res?.name ?? null;
      }
      saved.push(doctor.value);
    } catch (e) {
      failed.push({
        code: doctor.value,
        message: e?.response?.errors?.[0]?.message || e?.message || "ERP refused it.",
      });
    }
  }
  return { saved, failed };
}

export const dayLabel = (d) => format(d, "EEE d MMM");
