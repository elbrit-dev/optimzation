"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DESKTOP_ONLY, PhoneBack } from "@calendar/components/calendar/meeting/sheet-chrome";
import {
  addDays,
  addMonths,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Sparkles,
  MapPin,
  Mic,
  Pencil,
  Pill,
  Search,
  Stethoscope,
  Tent,
  Users,
  X,
} from "lucide-react";
import { Modal, ModalContent, ModalTitle } from "@calendar/components/ui/responsive-modal";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { DEFAULT_COLORS } from "@calendar/components/calendar/constants";
import { mapFormToErpEvent } from "@calendar/components/calendar/module/event/mappers/event-to-erp";
import { saveEvent } from "@calendar/components/calendar/module/event/services/event.service";
import { searchDoctors } from "@calendar/components/calendar/module/event/services/master-data.service";
import { resolveLoggedInRoleId, resolveOwnHqOptions, resolveSeatHqs } from "@calendar/lib/employeeHeirachy";
import { useAllHqs } from "@calendar/lib/calendar/allHqs";
import { useBackdateWindows } from "@calendar/lib/calendar/backdate";
import {
  MEETING_NAMES,
  CONFERENCE_NAMES,
  WORK_KINDS,
  dayLabel,
  dayOpen,
  hqName,
  knownNames,
  knownPlaces,
  leaveDayIn,
  missingText,
  pickDay,
  rangeLabel,
  spanDays,
  timeLabel,
  workValues,
} from "@calendar/lib/calendar/otherWorkPlan";
import { byIdResolvers, employeeOptionsOf, shareIdsFor } from "@calendar/components/calendar/doctor-plan/planActions";
import { cn } from "@calendar/lib/utils";
import TimeWheel from "./TimeWheel";
import InviteList from "./InviteList";
import { PlaceIdeas } from "./PlaceIdeas";
import { CampClinicIdeas, CampDoctorIdeas, PlaceFacts, atClinic, doctorLine, usePlaceLookup } from "./CampParts";
import { clinicPlace, drName, townClinics } from "@calendar/lib/calendar/campClinics";
import MeetingBody, { SheetHeader } from "@calendar/components/calendar/meeting/MeetingBody";
import { defaultInvited, invitePeople } from "@calendar/lib/calendar/meetingPlan";

/* Other work -- the Planner's step 9 (Dec 2026 reference). Six kinds, each
   asking only what it needs: the day (a range for training, conferences and
   meetings), the town, a name, a place, a camp's doctors, a start time. Saved
   as the Event the older form makes (custom_other_type, the HQ in Hq
   Territory), with the place in the meeting-location field. Suggestions come
   from the team's own Other Work, never made up: no web or map search here. */

const SHEET_CLASS =
  "flex flex-col overflow-hidden p-0 pb-0 after:hidden data-[edge=bottom]:h-dvh! data-[edge=bottom]:max-h-dvh! data-[edge=center]:w-[520px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(820px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";
const H2 = "m-0 min-w-0 text-[15px] font-semibold leading-5 text-[#1b2559]";
const TAG = "max-w-[62%] shrink-0 truncate rounded-full bg-[#eaf0ff] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] tabular-nums text-[#1b2559]";
const SOFT = "transition-colors duration-150 hover:bg-[#edeff3] motion-reduce:transition-none";
const PANEL = "flex flex-col gap-2 rounded-xl border border-[#e4e7ec] bg-white p-2";
const FIELD = "flex items-center rounded-[10px] border border-[#9aa3b5] bg-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1a4fd6]";
const MAIN_BTN = "h-12 rounded-[10px] bg-[#1a4fd6] text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#1a4fd6]";
const chip = (on) => (on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#9aa3b5] bg-white text-[#374151] hover:bg-[#f5f6f8]");
const ICONS = { "Admin Day": ClipboardList, "Chemist Day": Pill, Camp: Tent, Training: GraduationCap, Conference: Mic, Meeting: Users };
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LETTER_ALL = "all";
const LETTER_AREA = "area";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// A row's heading, with the chip that opens its panel.
function ChipRow({ title, note, open, onToggle, icon: Icon, label, aria, filled = true }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-2">
      <h2 className={H2}>
        {title} {note && <span className="text-[12px] font-normal text-[#6b7280]">{note}</span>}
      </h2>
      <button
        type="button"
        aria-expanded={open}
        aria-label={aria}
        onClick={onToggle}
        className={cn(
          "flex h-11 min-w-0 max-w-[65%] shrink-0 items-center gap-1.5 rounded-full border pl-3 pr-2.5 text-[13px] font-medium leading-[18px] text-[#1b2559]",
          open ? "border-[#1a4fd6]" : filled ? "border-[#eaf0ff]" : "border-[#9aa3b5]",
          filled ? "bg-[#eaf0ff]" : "bg-white"
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-150", open && "rotate-180")} aria-hidden="true" />
      </button>
    </div>
  );
}

function Required() {
  return <span className="text-[11px] font-medium leading-4 text-[#6b7280]">Required</span>;
}

export default function OtherWorkSheet({ open, onOpenChange, date }) {
  const { users = [], allEmployeeOptions: employeeOptions = [], elbritRoleEdges = [], allEvents, addEvent, refreshEvents } = useCalendar();
  const backdateVersion = useBackdateWindows(open);
  const now = useMemo(() => new Date(), []);
  const firstDay = useMemo(() => startOfDay(date ?? new Date()), [date]);

  const roleId = useMemo(() => resolveLoggedInRoleId(users), [users]);
  const ownHqs = useMemo(() => resolveOwnHqOptions(users, elbritRoleEdges, roleId).map((o) => o.value), [users, elbritRoleEdges, roleId]);
  // The user's own HQ: their seat's, else their Employee record's, as the
  // older form; head office has none and picks the town.
  const homeHq = useMemo(
    () =>
      resolveSeatHqs(elbritRoleEdges, roleId).get(roleId) ??
      employeeOptions.find((e) => String(e.value) === String(LOGGED_IN_USER.id))?.hqTerritory ??
      "",
    [elbritRoleEdges, roleId, employeeOptions]
  );
  const allHqs = useAllHqs(open);

  const [type, setType] = useState("Admin Day");
  const kind = WORK_KINDS.find((k) => k.type === type);
  const [range, setRange] = useState({ from: firstDay, to: firstDay });
  const [month, setMonth] = useState(startOfMonth(firstDay));
  const [panel, setPanel] = useState(""); // "day" | "town" | "doctors" | ""
  const [hq, setHq] = useState("");
  const [letter, setLetter] = useState(LETTER_AREA);
  // Name, place and "add later" are kept per kind, as the reference does.
  const [names, setNames] = useState({});
  const [places, setPlaces] = useState({});
  const [later, setLater] = useState(false);
  const [placeNote, setPlaceNote] = useState({});
  const [time, setTime] = useState({ h: 9, m: 0, pm: false });
  const [doctors, setDoctors] = useState([]);
  const [docQ, setDocQ] = useState("");
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(null);
  // Every kind goes on to "Who is coming" (step 2 of 2), then "… created"
  // with the travel to book, then its own page.
  const [step, setStep] = useState("form");
  const [invited, setInvited] = useState(null); // Set of employee ids, once the step opens
  const [meeting, setMeeting] = useState(null); // the saved meeting's calendar event

  const town = hq || homeHq;
  const name = names[type] ?? "";
  const place = places[type] ?? "";
  const placeSet = !!placeNote[type] && !!place.trim();
  const multi = !!kind.multi;
  const to = multi ? range.to : range.from;

  // A fresh open starts on the day it was opened for, at the user's own HQ.
  useEffect(() => {
    if (!open) return;
    setType("Admin Day");
    setRange({ from: firstDay, to: firstDay });
    setMonth(startOfMonth(firstDay));
    setPanel("");
    setHq("");
    setLetter(LETTER_AREA);
    setNames({});
    setPlaces({});
    setPlaceNote({});
    setLater(false);
    setTime({ h: 9, m: 0, pm: false });
    setDoctors([]);
    setDocQ("");
    setError("");
    setSaved(null);
    setStep("form");
    setInvited(null);
    setMeeting(null);
  }, [open, firstDay]);

  /* ---------- who can be invited ---------- */
  const people = useMemo(
    () => invitePeople({ users, edges: elbritRoleEdges, roleId, meId: LOGGED_IN_USER.id, employeeOptions }),
    [users, elbritRoleEdges, roleId, employeeOptions]
  );
  const openInvite = () => {
    setInvited((prev) => prev ?? defaultInvited(people));
    setStep("invite");
  };
  const toggleInvite = (id) =>
    setInvited((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const inviteCount = (invited?.size ?? 0) + 1;

  /* ---------- towns ---------- */
  const towns = useMemo(() => {
    const every = [...new Set([...allHqs.map((o) => o.value), ...ownHqs])].filter((v) => /^HQ-/i.test(v));
    return every.sort((a, b) => hqName(a).localeCompare(hqName(b)));
  }, [allHqs, ownHqs]);
  const letters = useMemo(() => [...new Set(towns.map((t) => hqName(t).charAt(0)).filter(Boolean))], [towns]);
  const townList = useMemo(() => {
    if (letter === LETTER_AREA) return [...new Set([homeHq, ...ownHqs].filter(Boolean))];
    if (letter === LETTER_ALL) return towns;
    return towns.filter((t) => hqName(t).charAt(0) === letter);
  }, [letter, towns, ownHqs, homeHq]);
  const townCount =
    letter === LETTER_AREA
      ? `${plural(townList.length, "town")} in your area`
      : letter === LETTER_ALL
        ? `${plural(townList.length, "town")}, A to Z`
        : `${plural(townList.length, "town")} starting with ${letter}`;
  const townText = (t) => (t === homeHq ? `${hqName(t)} · your HQ` : hqName(t));

  /* ---------- suggestions from the team's own Other Work ---------- */
  const nameIdeas = useMemo(
    () => (kind.named ? knownNames(allEvents, type, type === "Meeting" ? MEETING_NAMES : type === "Conference" ? CONFERENCE_NAMES : []) : []),
    [allEvents, type, kind.named]
  );
  const typedName = name.trim().toLowerCase();
  const nameMatches = useMemo(() => {
    if (!typedName) return nameIdeas.slice(0, 10);
    const starts = nameIdeas.filter((n) => ` ${n.toLowerCase()}`.includes(` ${typedName}`));
    const rest = nameIdeas.filter((n) => !starts.includes(n) && n.toLowerCase().includes(typedName));
    return [...starts, ...rest].slice(0, 10);
  }, [nameIdeas, typedName]);
  const namePicked = nameIdeas.some((n) => n.toLowerCase() === typedName);

  const placeIdeas = useMemo(() => (kind.place ? knownPlaces(allEvents, { hq: town, type, name }) : []), [allEvents, town, type, name, kind.place]);
  const typedPlace = place.trim().toLowerCase();
  const placeRows = useMemo(
    () => (typedPlace ? placeIdeas.filter((p) => p.place.toLowerCase().includes(typedPlace)) : placeIdeas).slice(0, 4),
    [placeIdeas, typedPlace]
  );

  /* ---------- a camp's doctors: the town's doctors, read once per town ---------- */
  const doctorCache = useRef(new Map()); // hq -> doctors[]
  const [townDoctors, setTownDoctors] = useState({ hq: "", list: [], loading: false, failed: false });
  useEffect(() => {
    if (!open || type !== "Camp" || !town) return undefined;
    const hit = doctorCache.current.get(town);
    if (hit) {
      setTownDoctors({ hq: town, list: hit, loading: false, failed: false });
      return undefined;
    }
    let live = true;
    setTownDoctors({ hq: town, list: [], loading: true, failed: false });
    searchDoctors({ territory: town })
      .then((list) => {
        doctorCache.current.set(town, list ?? []);
        if (live) setTownDoctors({ hq: town, list: list ?? [], loading: false, failed: false });
      })
      .catch(() => live && setTownDoctors({ hq: town, list: [], loading: false, failed: true }));
    return () => {
      live = false;
    };
  }, [open, type, town]);
  const doctorMatches = useMemo(() => {
    const q = docQ.trim().toLowerCase();
    const list = q ? townDoctors.list.filter((d) => `${d.label} ${d.value}`.toLowerCase().includes(q)) : townDoctors.list;
    return list.slice(0, 40);
  }, [townDoctors.list, docQ]);
  /* ---------- a camp's clinics: the town's doctors' Clinic / Hospital addresses in ERP ---------- */
  const [clinicData, setClinicData] = useState({ town: "", clinics: [], byDoctor: new Map(), loading: false });
  useEffect(() => {
    if (!open || type !== "Camp" || !town || townDoctors.hq !== town || townDoctors.loading) return undefined;
    let live = true;
    setClinicData((c) => (c.town === town ? c : { town, clinics: [], byDoctor: new Map(), loading: true }));
    townClinics(town, townDoctors.list)
      .then((d) => live && setClinicData({ town, ...d, loading: false }))
      .catch(() => live && setClinicData({ town, clinics: [], byDoctor: new Map(), loading: false }));
    return () => {
      live = false;
    };
  }, [open, type, town, townDoctors]);
  const clinicsHere = clinicData.town === town ? clinicData : { clinics: [], byDoctor: new Map(), loading: true };
  const doctorsById = useMemo(() => new Map(townDoctors.list.map((d) => [d.value, d])), [townDoctors.list]);
  const pickedIds = useMemo(() => doctors.map((d) => d.value), [doctors]);
  // the clinic the camp is at, when its location is one of them
  const campClinic = type === "Camp" ? clinicsHere.clinics.find((c) => clinicPlace(c) === place.trim()) ?? null : null;
  const placeFound = usePlaceLookup(place.trim(), town, placeSet && !!kind.place);
  const placePoint = campClinic?.point ?? placeFound?.point ?? null;
  // the list: the camp clinic's own doctors first
  const doctorRows = useMemo(
    () => (campClinic ? [...doctorMatches].sort((a, b) => Number(atClinic(campClinic, b)) - Number(atClinic(campClinic, a))) : doctorMatches),
    [doctorMatches, campClinic]
  );

  const toggleDoctor = (doc) => {
    const on = doctors.some((d) => d.value === doc.value);
    setDoctors((prev) => (on ? prev.filter((d) => d.value !== doc.value) : [...prev, doc]));
    // the first doctor of a camp with no place yet: the camp is at their clinic
    const own = clinicsHere.byDoctor.get(doc.value)?.[0];
    if (!on && type === "Camp" && !place.trim() && own) {
      setPlace(clinicPlace(own), `Set to ${drName(doc.label)}’s clinic · change it if the camp is elsewhere`);
    }
  };

  /* ---------- what stops the save ---------- */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- backdateVersion re-reads the windows
  const closedDay = useMemo(() => (dayOpen(range.from, new Date()) ? null : range.from), [range.from, backdateVersion]);
  const onLeave = useMemo(() => leaveDayIn(allEvents ?? [], LOGGED_IN_USER.id, range.from, to), [allEvents, range.from, to]);
  const missing = missingText(kind, { name, place, placeLater: later });
  const block = !town
    ? "Pick the town to go on."
    : closedDay
      ? `${dayLabel(closedDay)} is past and not open for Other Work.`
      : onLeave
        ? `You are on leave on ${dayLabel(onLeave)}.`
        : missing;
  const summary = [
    rangeLabel(range.from, to).replace(/ · \d+ days$/, ""),
    kind.timed ? timeLabel(time) : null,
    kind.place && place.trim() ? place.trim() : hqName(town),
    type === "Camp" && doctors.length ? plural(doctors.length, "doctor") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  /* ---------- actions ---------- */
  const pickType = (next) => {
    setType(next);
    setPanel("");
    setError("");
    // A one-day kind keeps only the first day of a range.
    if (!WORK_KINDS.find((k) => k.type === next).multi) setRange((r) => ({ from: r.from, to: r.from }));
  };
  const setName = (value) => setNames((prev) => ({ ...prev, [type]: value }));
  const setPlace = (value, note = "") => {
    setPlaces((prev) => ({ ...prev, [type]: value }));
    setPlaceNote((prev) => ({ ...prev, [type]: note }));
  };
  const pickTown = (next) => {
    setHq(next);
    setPanel("");
    // Places and doctors belong to the town they were picked in.
    if (next !== town) {
      setPlaces({});
      setPlaceNote({});
      setDoctors([]);
      setDocQ("");
    }
  };
  const tapDay = (day) => {
    const next = pickDay({ from: range.from, to }, day, multi);
    setRange(next);
    if (!multi || spanDays(next.from, next.to) > 1) setPanel("");
  };
  const useMyLocation = () => {
    if (!navigator?.geolocation) {
      setError("This device cannot share its location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setPlace(`Current location (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`, "Your current location is saved with the plan");
      },
      () => {
        setLocating(false);
        setError("Your location could not be read. Allow location, or type the place.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const save = async () => {
    if (block || saving) return;
    setSaving(true);
    setError("");
    try {
      const values = workValues({ kind, from: range.from, to, time, hq: town, name, place: later && kind.placeLater ? "" : place, doctors });
      // A meeting's or camp's invited are its participants (the organiser
      // first), and it is shared with each of them so it is on everyone's calendar.
      const guests = INVITES.has(type) ? [people.me, ...[...(invited ?? [])].map((id) => [...people.team, ...people.others].find((p) => p.id === id))].filter(Boolean) : [];
      values.employees = guests.map((p) => ({ value: p.id, email: p.email, roleId: p.roleId }));
      const shareWith = [...new Set([...shareIdsFor(users, elbritRoleEdges), ...guests.map((p) => p.email).filter((e) => e && e !== LOGGED_IN_USER.email)])];
      const doc = mapFormToErpEvent({ ...values, color: DEFAULT_COLORS.EVENT }, { employeeResolvers: byIdResolvers(employeeOptionsOf(users)), enableGoogleCalendarSync: false });
      const savedDoc = await saveEvent(doc, { shareWithUserIds: shareWith, deferShareSync: true, skipExistingShareCheck: true });
      const calendarEvent = {
        erpName: savedDoc.name,
        id: savedDoc.name,
        title: values.title,
        description: values.description,
        startDate: values.startDate.toISOString(),
        endDate: values.endDate.toISOString(),
        color: DEFAULT_COLORS.EVENT,
        tags: values.tags,
        allDay: values.allDay,
        otherType: values.otherType,
        hqTerritory: town,
        meetingLocation: values.meetingLocation,
        status: doc.status,
        ownerEmployeeId: LOGGED_IN_USER.id,
        ownerEmail: LOGGED_IN_USER.email,
        ownerFullName: LOGGED_IN_USER.name,
        owner: { id: LOGGED_IN_USER.id, email: LOGGED_IN_USER.email, fullName: LOGGED_IN_USER.name },
        event_participants: doc.event_participants ?? [],
        participants: [],
      };
      addEvent(calendarEvent);
      refreshEvents?.();
      // "… created", with who is invited and the travel to book
      if (INVITES.has(type)) setMeeting(calendarEvent);
      else setSaved({ kind, summary, title: values.title });
    } catch (err) {
      // ERP's own list of Other Work Types can lack this one (UAT, 17 Dec 2026: no Camp, no Training)
      const notInErp = /Other Work Type cannot be/i.test(err?.message ?? "");
      setError(
        notInErp
          ? `ERP does not have "${type}" as an Other Work Type yet, so it cannot be saved. Ask your ERP admin to add "${type}" to Event › Other Work Type.`
          : err?.message || `The ${kind.name.toLowerCase()} could not be saved.`
      );
    } finally {
      setSaving(false);
    }
  };

  const startOver = () => {
    setSaved(null);
    setNames({});
    setPlaces({});
    setPlaceNote({});
    setDoctors([]);
    setLater(false);
  };

  const invites = INVITES.has(type);
  // "8 of 8 team members coming, plus you." -- the team counted against the team
  const teamComing = people.team.filter((p) => invited?.has(p.id)).length;
  const othersComing = (invited?.size ?? 0) - teamComing;
  const comingLine = !invited?.size
    ? "Just you."
    : [
      people.team.length && !people.wholeCompany ? `${teamComing} of ${people.team.length} team members` : "",
      othersComing || people.wholeCompany || !people.team.length ? plural(othersComing + (people.wholeCompany ? teamComing : 0), "other") : "",
    ]
      .filter(Boolean)
        .join(" and ") + " coming, plus you.";
  // a camp can be held alone; a meeting needs someone to meet
  const fewest = type === "Meeting" ? 2 : 1;

  if (meeting || step === "invite") {
    return (
      <Modal open={open} onOpenChange={onOpenChange}>
        <ModalContent className={SHEET_CLASS} hideClose>
          {meeting ? (
            <MeetingBody event={meeting} view="created" onClose={() => onOpenChange(false)} />
          ) : (
            <>
              <SheetHeader title="Invite people" sub="Step 2 of 2" onBack={() => setStep("form")} onClose={() => onOpenChange(false)} />
              {/* step 2 of 2: both parts filled */}
              <div className="flex shrink-0 gap-2 bg-white px-4" role="progressbar" aria-label="Step 2 of 2" aria-valuemin={1} aria-valuemax={2} aria-valuenow={2}>
                <i className="h-1 flex-1 rounded-full bg-[#1a4fd6]" />
                <i className="h-1 flex-1 rounded-full bg-[#1a4fd6]" />
              </div>
              <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <InviteList people={people} invited={invited ?? new Set()} onToggle={toggleInvite} />
              </main>
              <footer className="shrink-0 border-t border-[#e4e7ec] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_#1b25590f]">
                <div className="flex flex-col gap-2">
                  {error && (
                    <p role="alert" className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
                      {error}
                    </p>
                  )}
                  <button type="button" disabled={inviteCount < fewest || saving || !!block} onClick={save} className={MAIN_BTN}>
                    {saving ? "Sending…" : `Send invite to ${inviteCount} ${inviteCount === 1 ? "person" : "people"}`}
                  </button>
                  <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
                    {inviteCount < fewest ? "Tap the people who are coming." : comingLine}
                  </p>
                </div>
              </footer>
            </>
          )}
        </ModalContent>
      </Modal>
    );
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className={SHEET_CLASS} hideClose>
        <header className="flex shrink-0 items-center gap-1 bg-[#f5f6f8] py-2 pl-5 pr-2 max-md:pl-2">
          <PhoneBack onClick={() => onOpenChange(false)} />
          <ModalTitle className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">Other work</ModalTitle>
          <span className="shrink-0 text-[13px] font-medium leading-[18px] text-[#374151]">{rangeLabel(range.from, to).replace(/ · \d+ days$/, "")}</span>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", DESKTOP_ONLY, SOFT)}
          >
            <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {saved ? (
            <Saved saved={saved} />
          ) : (
            <div className="flex flex-col gap-2 p-4">
              {/* ---------- kind ---------- */}
              <div className="flex min-h-6 items-center justify-between gap-2">
                <h2 className={H2}>What are you doing</h2>
                <span className={TAG}>{kind.name}</span>
              </div>
              <div role="radiogroup" aria-label="What are you doing" className="grid grid-cols-3 gap-2">
                {WORK_KINDS.map((k) => {
                  const on = k.type === type;
                  const Icon = ICONS[k.type];
                  return (
                    <button
                      key={k.type}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => pickType(k.type)}
                      className={cn(
                        "flex h-14 flex-col items-center justify-center gap-1 rounded-[10px] border px-0.5 text-[#1b2559] transition-colors duration-150",
                        on ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#9aa3b5] bg-white hover:bg-[#f5f6f8]"
                      )}
                    >
                      <Icon className="size-[18px]" aria-hidden="true" />
                      <span className={cn("text-[12px] leading-4", on ? "font-semibold" : "font-medium")}>{k.name}</span>
                    </button>
                  );
                })}
              </div>
              <p className="m-0 text-[12px] leading-4 text-[#6b7280]">{kind.desc}</p>

              {/* ---------- day(s) ---------- */}
              <ChipRow
                title={multi ? "Days" : "Day"}
                note={panel === "day" && multi ? (spanDays(range.from, to) === 1 ? "tap the last day for more" : "tap a day to start again") : ""}
                open={panel === "day"}
                onToggle={() => setPanel(panel === "day" ? "" : "day")}
                icon={CalendarDays}
                label={rangeLabel(range.from, to)}
                aria={`${multi ? "Days" : "Day"}: ${rangeLabel(range.from, to)}. Change`}
              />
              {panel === "day" && (
                <MonthGrid
                  month={month}
                  setMonth={setMonth}
                  from={range.from}
                  to={to}
                  now={now}
                  onPick={tapDay}
                  onDone={() => setPanel("")}
                  backdateVersion={backdateVersion}
                />
              )}

              {/* ---------- town ---------- */}
              <ChipRow
                title="Town"
                open={panel === "town"}
                onToggle={() => setPanel(panel === "town" ? "" : "town")}
                icon={MapPin}
                label={town ? townText(town) : "Choose"}
                aria={`Town: ${town ? hqName(town) : "not chosen"}. Change`}
                filled={!!town}
              />
              {panel === "town" && (
                <div className={PANEL}>
                  <div className="-mx-2 flex gap-1 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {[
                      { k: LETTER_AREA, label: "Your area", aria: "Towns in your area" },
                      { k: LETTER_ALL, label: "All", aria: "All towns" },
                      ...letters.map((l) => ({ k: l, label: l, aria: `Towns starting with ${l}` })),
                    ].map((f) => (
                      <button
                        key={f.k}
                        type="button"
                        aria-pressed={f.k === letter}
                        aria-label={f.aria}
                        onClick={() => setLetter(f.k)}
                        className={cn("h-11 min-w-11 shrink-0 rounded-full border px-3 text-[13px] font-medium leading-[18px]", chip(f.k === letter))}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <p className="m-0 px-1 text-[12px] leading-4 text-[#6b7280]">{townCount}</p>
                  <div className="grid max-h-[264px] grid-cols-2 gap-1.5 overflow-y-auto">
                    {townList.map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={t === town}
                        onClick={() => pickTown(t)}
                        className={cn("h-11 truncate rounded-[10px] border px-3 text-left text-[13px] font-medium leading-[18px]", chip(t === town))}
                      >
                        {townText(t)}
                      </button>
                    ))}
                    {!townList.length && <p className="col-span-2 m-0 px-1 py-2 text-[13px] text-[#6b7280]">Towns are still loading.</p>}
                  </div>
                </div>
              )}

              {/* ---------- name ---------- */}
              {kind.named && (
                <div className="mt-2 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className={H2}>
                      <label htmlFor="ow-name">{kind.named}</label> <span className="text-[#dc2626]">*</span>
                    </h2>
                    <Required />
                  </div>
                  <div className="flex flex-col rounded-[10px] border border-[#9aa3b5] bg-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1a4fd6]">
                    <div className="flex items-center">
                      <input
                        id="ow-name"
                        type="text"
                        value={name}
                        maxLength={140}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Type a name or tap one"
                        className="h-[46px] min-w-0 flex-1 rounded-[10px] border-0 bg-transparent px-3 text-[16px] leading-6 text-[#1b2559] outline-none placeholder:text-[#6b7280]"
                      />
                      {name && (
                        <button type="button" aria-label={`Clear ${kind.named.toLowerCase()}`} onClick={() => setName("")} className={cn("flex size-11 shrink-0 items-center justify-center rounded-[9px] text-[#6b7280]", SOFT)}>
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {!namePicked && nameMatches.length > 0 && (
                      <div
                        className={cn(
                          "grid auto-cols-max grid-flow-col items-center gap-x-2 gap-y-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                          nameMatches.length > 3 && "grid-rows-2"
                        )}
                        aria-label={type === "Meeting" ? "Suggested meeting names" : "Suggested conference names"}
                      >
                        <span className="flex h-11 items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#1a4fd6]">
                          <Sparkles className="size-3.5" aria-hidden="true" />
                          {typedName ? "Matches" : "Tap to fill"}
                        </span>
                        {nameMatches.map((n) => (
                          <button key={n} type="button" onClick={() => setName(n)} className="flex h-11 shrink-0 items-center" title={n}>
                            <span className="flex h-9 max-w-[240px] items-center truncate rounded-full bg-[#eaf0ff] px-3.5 text-[15px] font-medium text-[#1b2559] hover:bg-[#dbe5ff]">
                              <span className="truncate">{n}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ---------- place ---------- */}
              {kind.place && (
                <div className="mt-2 flex flex-col gap-2">
                  <div className="flex min-h-6 items-center justify-between gap-2">
                    <h2 className={H2}>
                      <label htmlFor="ow-place">{kind.place}</label> {!kind.placeLater && <span className="text-[#dc2626]">*</span>}
                    </h2>
                    {kind.placeLater ? (
                      !later && (
                        <button type="button" onClick={() => setLater(true)} className={cn("h-11 rounded-[10px] px-2 text-[13px] font-medium text-[#1a4fd6]", SOFT)}>
                          Not confirmed yet? Add later
                        </button>
                      )
                    ) : (
                      <Required />
                    )}
                  </div>
                  {kind.placeLater && later ? (
                    <div className="flex items-center gap-2.5 rounded-[10px] bg-[#f5f6f8] py-1.5 pl-3 pr-1">
                      <MapPin className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
                      <span className="flex min-w-0 flex-1 flex-col gap-px">
                        <span className="text-[13px] font-medium text-[#1b2559]">Location to be confirmed</span>
                        <span className="text-[12px] text-[#6b7280]">Saved without a place. Add it once it is confirmed.</span>
                      </span>
                      <button type="button" onClick={() => setLater(false)} className={cn("h-11 shrink-0 rounded-[9px] px-2.5 text-[13px] font-medium text-[#1a4fd6]", SOFT)}>
                        Add now
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col rounded-[10px] border border-[#9aa3b5] bg-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1a4fd6]">
                      <div className={cn(FIELD, "border-0 focus-within:outline-0")}>
                        <span className="flex h-[46px] w-[38px] shrink-0 items-center justify-end text-[#6b7280]">
                          <Search className="size-[18px]" aria-hidden="true" />
                        </span>
                        <input
                          id="ow-place"
                          type="text"
                          value={place}
                          maxLength={140}
                          onChange={(e) => setPlace(e.target.value)}
                          placeholder={town ? `Search in ${hqName(town)}` : "Type the place"}
                          className="h-[46px] min-w-0 flex-1 border-0 bg-transparent px-2 text-[16px] leading-6 text-[#1b2559] outline-none placeholder:text-[#6b7280]"
                        />
                        {place && (
                          <button type="button" aria-label="Clear the place" onClick={() => setPlace("")} className={cn("flex size-11 shrink-0 items-center justify-center rounded-[9px] text-[#6b7280]", SOFT)}>
                            <X className="size-4" aria-hidden="true" />
                          </button>
                        )}
                        <span className="h-6 w-px shrink-0 bg-[#e4e7ec]" aria-hidden="true" />
                        <button
                          type="button"
                          aria-label="Use my current location"
                          disabled={locating}
                          onClick={useMyLocation}
                          className={cn("flex size-11 shrink-0 items-center justify-center rounded-[9px] text-[#1a4fd6] disabled:opacity-50", SOFT)}
                        >
                          <MapPin className={cn("size-[18px]", locating && "animate-pulse motion-reduce:animate-none")} aria-hidden="true" />
                        </button>
                      </div>
                      {!placeSet && (placeRows.length > 0 || typedPlace) && (
                        <div className="flex flex-col gap-2 px-2 pb-2">
                          <span className="px-1 text-[12px] leading-4 text-[#6b7280]">
                            {typedPlace ? `Places your team used in ${hqName(town)}` : `Your team used these in ${hqName(town)}`}
                          </span>
                          {placeRows.map((p) => (
                            <button
                              key={p.place}
                              type="button"
                              onClick={() => setPlace(p.place, `${hqName(town)} · used by your team before`)}
                              className="flex min-h-12 flex-col items-start justify-center gap-0.5 rounded-[10px] border border-[#e4e7ec] bg-white px-3 py-2 text-left hover:bg-[#f5f6f8]"
                            >
                              <span className="text-[14px] font-semibold leading-5 text-[#1b2559]">{p.place}</span>
                              <span className="text-[12px] leading-4 text-[#6b7280]">{p.why}</span>
                            </button>
                          ))}
                          {typedPlace && (
                            <button
                              type="button"
                              onClick={() => setPlace(place, "Saved as typed")}
                              className="flex min-h-12 items-center gap-2 rounded-[10px] border border-[#e4e7ec] bg-white px-3 py-2 text-left hover:bg-[#f5f6f8]"
                            >
                              <Pencil className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
                              <span className="flex flex-col gap-0.5">
                                <span className="text-[14px] font-semibold leading-5 text-[#1b2559]">Use “{place.trim()}”</span>
                                <span className="text-[12px] leading-4 text-[#6b7280]">Keep it exactly as typed</span>
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                      {!placeSet && type === "Camp" && (
                        <CampClinicIdeas
                          town={town}
                          clinics={clinicsHere.clinics}
                          loading={clinicsHere.loading && townDoctors.list.length > 0}
                          doctorsById={doctorsById}
                          pickedIds={pickedIds}
                          query={place}
                          onPick={(c) => setPlace(clinicPlace(c), `${hqName(town)} · a ${(c.type || "clinic").toLowerCase()} in your doctor list`)}
                        />
                      )}
                      {!placeSet && !typedPlace && type !== "Camp" && (
                        <PlaceIdeas
                          kind={type}
                          name={kind.named ? name : ""}
                          town={town}
                          onPick={(p) => setPlace([p.name, p.area].filter(Boolean).join(", "), "AI suggestion · check it with the venue")}
                        />
                      )}
                    </div>
                  )}
                  {placeSet && !(kind.placeLater && later) && (
                    <p className="m-0 flex items-center gap-1.5 text-[12px] leading-4 text-[#15803d]">
                      <Check className="size-3.5" aria-hidden="true" />
                      {placeNote[type]}
                    </p>
                  )}
                  {placeSet && !(kind.placeLater && later) && (
                    <PlaceFacts online={placeFound} clinic={campClinic} doctorsById={doctorsById} town={town} />
                  )}
                </div>
              )}

              {/* ---------- a camp's doctors ---------- */}
              {type === "Camp" && (
                <div className="mt-1 flex flex-col gap-2">
                  <ChipRow
                    title="Doctors"
                    note="Optional"
                    open={panel === "doctors"}
                    onToggle={() => setPanel(panel === "doctors" ? "" : "doctors")}
                    icon={Stethoscope}
                    label={doctors.length ? plural(doctors.length, "doctor") : "Add"}
                    aria={`Doctors for the camp, optional: ${doctors.length} added. Open the list`}
                    filled={doctors.length > 0}
                  />
                  {doctors.length > 0 && (
                    <div className="flex flex-wrap gap-x-1.5">
                      {doctors.map((d) => (
                        <button key={d.value} type="button" aria-label={`Remove ${d.label}`} onClick={() => toggleDoctor(d)} className="flex h-11 items-center">
                          <span className="flex h-[30px] items-center gap-1.5 rounded-full bg-[#eaf0ff] pl-2.5 pr-2 text-[13px] font-semibold text-[#1b2559]">
                            {d.label}
                            <X className="size-3.5" aria-hidden="true" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {placeSet && <CampDoctorIdeas clinic={campClinic} center={placePoint} doctors={townDoctors.list} pickedIds={pickedIds} onAdd={toggleDoctor} />}
                  {panel === "doctors" && (
                    <div className={PANEL}>
                      <label className={cn(FIELD, "h-11 gap-2 px-3 text-[#6b7280]")}>
                        <Search className="size-4 shrink-0" aria-hidden="true" />
                        <input
                          type="search"
                          value={docQ}
                          onChange={(e) => setDocQ(e.target.value)}
                          placeholder={`Search doctors in ${hqName(town)}`}
                          aria-label={`Search doctors in ${hqName(town)}`}
                          className="h-10 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-[#1b2559] outline-none placeholder:text-[#6b7280]"
                        />
                      </label>
                      <div className="flex max-h-[288px] flex-col gap-1.5 overflow-y-auto">
                        {townDoctors.loading && <p className="m-0 px-1 py-2 text-[13px] text-[#6b7280]">Reading doctors in {hqName(town)}…</p>}
                        {townDoctors.failed && <p className="m-0 px-1 py-2 text-[13px] text-[#991b1b]">Doctors could not be read. Close and open again.</p>}
                        {!townDoctors.loading && !townDoctors.failed && !doctorMatches.length && (
                          <p className="m-0 px-1 py-2 text-[13px] text-[#6b7280]">No doctor in {hqName(town)} matches.</p>
                        )}
                        {doctorRows.map((d) => {
                          const on = doctors.some((x) => x.value === d.value);
                          return (
                            <button
                              key={d.value}
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggleDoctor(d)}
                              className={cn(
                                "flex min-h-12 items-center gap-2 rounded-[10px] border px-3 py-1.5 text-left",
                                on ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#e4e7ec] bg-white hover:bg-[#f5f6f8]"
                              )}
                            >
                              <span className="flex min-w-0 flex-1 flex-col">
                                <span className={cn("truncate text-[14px] text-[#1b2559]", on ? "font-semibold" : "font-medium")}>{d.label}</span>
                                <span className="truncate text-[12px] text-[#6b7280]">{doctorLine(d, clinicsHere.byDoctor) || d.value}</span>
                              </span>
                              {on ? (
                                <span className="shrink-0 rounded-full bg-[#dcfce7] px-2 py-px text-[11px] font-medium text-[#15803d]">Added</span>
                              ) : (
                                atClinic(campClinic, d) && (
                                  <span className="shrink-0 rounded-full bg-[#eaf0ff] px-2 py-px text-[11px] font-medium text-[#1a4fd6]">Sits here</span>
                                )
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ---------- start time ---------- */}
              {kind.timed && (
                <div className="mt-2 flex flex-col gap-2">
                  <div className="flex min-h-6 items-center justify-between gap-2">
                    <h2 className={H2}>Starts at</h2>
                    <span className={TAG}>{timeLabel(time)}</span>
                  </div>
                  <TimeWheel value={time} onChange={setTime} />
                </div>
              )}
            </div>
          )}
        </main>

        <footer className="shrink-0 border-t border-[#e4e7ec] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_#1b25590f]">
          {saved ? (
            <div className="flex gap-3">
              <button type="button" onClick={startOver} className={cn("h-12 flex-1 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151]", SOFT)}>
                Plan another
              </button>
              <button type="button" onClick={() => onOpenChange(false)} className={cn(MAIN_BTN, "flex-1")}>
                Open calendar
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {error && (
                <p role="alert" className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
                  {error}
                </p>
              )}
              {invites ? (
                <button type="button" disabled={!!block} onClick={openInvite} className={MAIN_BTN}>
                  Invite people
                </button>
              ) : (
                <button type="button" disabled={!!block || saving} onClick={save} className={MAIN_BTN}>
                  {saving ? "Saving…" : `Save ${kind.name.toLowerCase()}`}
                </button>
              )}
              <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
                {block ?? (invites ? `${summary} · next: who is coming` : summary)}
              </p>
            </div>
          )}
        </footer>
      </ModalContent>
    </Modal>
  );
}

/* Every kind asks who is coming before it saves, then shows "… created"
   (17 Dec 2026, the prototype: Invite people -> Who is coming -> created).
   Only a meeting needs someone besides you. */
const INVITES = new Set(WORK_KINDS.map((k) => k.type));

function MonthGrid({ month, setMonth, from, to, now, onPick, onDone, backdateVersion }) {
  const cells = useMemo(() => {
    const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
    const last = endOfMonth(month);
    const out = [];
    for (let d = first; d <= last || out.length % 7; d = addDays(d, 1)) out.push(d);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- backdateVersion re-reads which past days open
  }, [month, backdateVersion]);
  const thisMonth = startOfMonth(now);
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-[#e4e7ec] bg-white p-2">
      <div className="flex items-center justify-between pl-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous month"
            disabled={month <= addMonths(thisMonth, -1)}
            onClick={() => setMonth(addMonths(month, -1))}
            className={cn("flex size-9 items-center justify-center rounded-lg text-[#374151] disabled:opacity-30", SOFT)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <span className="min-w-[110px] text-center text-[13px] font-semibold text-[#1b2559]">{format(month, "MMMM yyyy")}</span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth(addMonths(month, 1))}
            className={cn("flex size-9 items-center justify-center rounded-lg text-[#374151]", SOFT)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
        <button type="button" onClick={onDone} className={cn("h-11 rounded-[10px] px-3 text-[13px] font-medium text-[#1a4fd6]", SOFT)}>
          Done
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium text-[#6b7280]" aria-hidden="true">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((d) => {
          const inMonth = isSameMonth(d, month);
          const off = !inMonth || !dayOpen(d, now);
          const edge = isSameDay(d, from) || isSameDay(d, to);
          const inside = d > from && d < to;
          const today = isSameDay(d, now);
          return (
            <button
              key={d.toISOString()}
              type="button"
              disabled={off}
              aria-label={`${format(d, "EEEE d MMMM")}${today ? ", today" : ""}`}
              aria-pressed={edge || inside}
              onClick={() => onPick(d)}
              className={cn(
                "h-11 rounded-[10px] border text-[15px] tabular-nums transition-colors duration-150",
                !inMonth && "invisible",
                edge
                  ? "border-[#1b2559] bg-[#1b2559] font-semibold text-white"
                  : inside
                    ? "border-[#eaf0ff] bg-[#eaf0ff] font-medium text-[#1b2559]"
                    : today
                      ? "border-[#1a4fd6] bg-white font-semibold text-[#1a4fd6]"
                      : "border-white bg-white font-medium text-[#374151] hover:bg-[#f5f6f8]",
                off && inMonth && "cursor-not-allowed text-[#9aa3b5] hover:bg-white"
              )}
            >
              {format(d, "d")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Saved({ saved }) {
  const Icon = ICONS[saved.kind.type];
  return (
    <div className="flex flex-col gap-4 px-4 pb-4 pt-8">
      <span className="flex size-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
        <Check className="size-7" strokeWidth={2.25} aria-hidden="true" />
      </span>
      <div role="status" className="flex flex-col gap-1">
        <h2 className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">{saved.kind.name} saved</h2>
        <p className="m-0 text-[15px] leading-[22px] text-[#374151]">It is on your calendar.</p>
      </div>
      <section aria-label="Saved" className="flex items-center gap-3 rounded-xl border border-[#e4e7ec] p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f6f8] text-[#1b2559]">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="m-0 truncate text-[16px] font-semibold leading-[22px] text-[#1b2559]">{saved.title}</h3>
          <span className="text-[13px] font-medium leading-[18px] text-[#374151]">{saved.summary}</span>
        </div>
      </section>
    </div>
  );
}
