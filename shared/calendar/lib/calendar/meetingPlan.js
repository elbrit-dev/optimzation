import { startOfDay } from "date-fns";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { ALL_ID, buildTeam } from "@calendar/lib/calendar/doctorPlan";
import { isEmployeeOnApprovedLeave } from "@calendar/lib/calendar/leaveDay";
import { hqName } from "@calendar/lib/calendar/otherWorkPlan";

/* The meeting chain (Planner step 10a, Dec 2026 reference): who is invited,
   who has to travel, attendance. A meeting is an Other Work Event of type
   "Meeting"; the invited are its Employee participants and their `attending`
   is the attendance. Pure. */

// More than this and nobody is ticked to start with: a head-office seat sees
// the whole company, not a team.
export const PRESELECT_MAX = 40;

export const isMeeting = (event) => event?.tags === TAG_IDS.OTHER && event?.otherType === "Meeting";

const initialsOf = (name) =>
  String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
export const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * Everyone the organiser can invite: their team (seats under them) first,
 * then the rest of the company for search.
 * -> { team: person[], others: person[], meId }
 * person: { id, name, email, roleId, hq, meta, initials, me }
 */
export function invitePeople({ users, edges, roleId, meId, employeeOptions = [] }) {
  const tree = buildTeam(edges, users, roleId);
  const hqOfEmployee = new Map(employeeOptions.map((e) => [String(e.value), e.hqTerritory]));
  const seatOf = new Map();
  tree.nodes.forEach((node) => {
    if (node.id !== ALL_ID && node.person) seatOf.set(String(node.person.id), node);
  });
  const person = (u) => {
    const node = seatOf.get(String(u.id));
    const hq = node?.hq || hqOfEmployee.get(String(u.id)) || "";
    return {
      id: String(u.id),
      name: u.name,
      email: u.email ?? "",
      roleId: u.roleId ?? node?.id ?? null,
      hq,
      meta: [node?.code, hqName(hq)].filter(Boolean).join(" · "),
      initials: initialsOf(u.name),
      me: String(u.id) === String(meId),
    };
  };
  const all = (users ?? []).filter((u) => u?.id && u.name).map(person);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const me = all.find((p) => p.me) ?? null;
  const team = all.filter((p) => !p.me && seatOf.has(p.id)).sort(byName);
  const inTeam = new Set(team.map((p) => p.id));
  const others = all.filter((p) => !p.me && !inTeam.has(p.id)).sort(byName);
  return { me, team, others, wholeCompany: tree.rootId === ALL_ID };
}

/** Who starts ticked: the whole team, unless the "team" is the company. */
export const defaultInvited = ({ team, wholeCompany }) =>
  new Set(!wholeCompany && team.length <= PRESELECT_MAX ? team.map((p) => p.id) : []);

/**
 * Who has to travel to the meeting town: the invited grouped by their own
 * HQ, the biggest group first; and who is already there.
 * -> { groups: [{ from, hq, people }], here: people, travelling }
 */
export function travelGroups(people, meetingHq) {
  const by = new Map();
  const here = [];
  people.forEach((p) => {
    if (!p.hq || p.hq === meetingHq) {
      here.push(p);
      return;
    }
    const g = by.get(p.hq) ?? { hq: p.hq, from: hqName(p.hq), people: [] };
    g.people.push(p);
    by.set(p.hq, g);
  });
  const groups = [...by.values()].sort((a, b) => b.people.length - a.people.length || a.from.localeCompare(b.from));
  return { groups, here, travelling: groups.reduce((n, g) => n + g.people.length, 0) };
}

/** A meeting's invited, from its Employee participants. */
export function meetingPeople(event, lookup) {
  return (event?.event_participants ?? [])
    .filter((row) => (row.reference_doctype?.name ?? row.reference_doctype) === "Employee")
    .map((row) => {
      const id = String(row.reference_docname?.name ?? row.reference_docname ?? "");
      const p = lookup(id);
      return { ...(p ?? { id, name: id, initials: initialsOf(id), meta: "", hq: "" }), attending: String(row.attending ?? "") };
    })
    .filter((p) => p.id);
}

/** Attendance opens on the meeting's first day. */
export const attendanceOpen = (event, now = new Date()) => !!event?.startDate && startOfDay(new Date(event.startDate)) <= now;

/** Who is present to start with: what was saved, else everyone not on approved leave that day. */
export function startingMarks(people, events, day) {
  const marks = {};
  people.forEach((p) => {
    const saved = p.attending.toLowerCase();
    if (saved === "yes" || saved === "no") marks[p.id] = { present: saved === "yes", leave: false };
    else {
      const leave = isEmployeeOnApprovedLeave(events, p.id, day);
      marks[p.id] = { present: !leave, leave };
    }
  });
  return marks;
}

export const namesList = (names) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
