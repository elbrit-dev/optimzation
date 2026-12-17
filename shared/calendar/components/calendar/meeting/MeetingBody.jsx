"use client";

import { useEffect, useMemo, useState } from "react";
import { format, isSameDay } from "date-fns";
import { Bus, CalendarDays, Check, ChevronRight, ClipboardCheck, MapPin, NotebookPen, TrainFront } from "lucide-react";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { fetchEventParticipantRows, saveEvent } from "@calendar/components/calendar/module/event/services/event.service";
import { hqName } from "@calendar/lib/calendar/otherWorkPlan";
import {
  attendanceOpen,
  firstName,
  meetingPeople,
  namesList,
  startingMarks,
  travelGroups,
} from "@calendar/lib/calendar/meetingPlan";
import { hasNotes, notesFromHtml } from "@calendar/lib/calendar/meetingNotes";
import { cn } from "@calendar/lib/utils";
import { STATUS, bookingsFrom } from "@calendar/lib/calendar/meetingTravel";
import { shareText } from "@calendar/lib/calendar/shareText";
import MeetingNotes from "./MeetingNotes";
import TravelBooking from "./TravelBooking";
import useMeetingLookup from "./useMeetingLookup";
import { Footer, SheetHeader } from "./sheet-chrome";

export { SheetHeader };

/* The meeting chain after the invite (Planner step 10a, Dec 2026 reference):
   Meeting created -> Meeting page -> Attendance. One body for the Other work
   sheet (right after the save) and the Meeting sheet (from the calendar).
   The meeting is read live from the calendar, so a save shows at once. */

const MAIN_BTN = "h-12 rounded-[10px] bg-[#1a4fd6] text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#1a4fd6]";
const QUIET_BTN = "h-12 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151] transition-colors duration-150 hover:bg-[#edeff3]";
const CARD = "flex flex-col gap-2 rounded-xl border border-[#e4e7ec] p-4";
const H2 = "m-0 text-[15px] font-semibold leading-5 text-[#1b2559]";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** The message a group that has not booked gets: written for you, sent by you. */
const travelReminder = (g, town, event) =>
  `Hi ${g.people.map((p) => firstName(p.name)).join(", ")}, please book your ticket from ${g.from} to ${town} for "${event.title}" on ${format(new Date(event.startDate), "EEE d MMM")}, and mark it booked in the Planner. – ${firstName(LOGGED_IN_USER.name)}`;

/** "You and Althaf are already in Chennai." */
function hereLine(here, town) {
  const names = here.map((p) => (p.id === String(LOGGED_IN_USER.id) ? "You" : firstName(p.name)));
  const verb = names.length === 1 && names[0] !== "You" ? "is" : "are";
  return `${namesList(names)} ${verb} already in ${town}.`;
}
const BOOKED = "shrink-0 rounded-full bg-[#dcfce7] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] text-[#15803d]";
const TO_BOOK = "shrink-0 rounded-full bg-[#fde68a] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] text-[#1b2559]";

export function Avatar({ person, size = 40, ring }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-[#eaf0ff] text-[13px] font-semibold text-[#1b2559]",
        ring && "ring-2 ring-white"
      )}
    >
      {person.initials || "?"}
    </span>
  );
}

export function whenLine(event) {
  if (!event?.startDate) return "";
  const from = new Date(event.startDate);
  const to = new Date(event.endDate ?? event.startDate);
  const days = isSameDay(from, to) ? format(from, "EEE d MMM") : `${format(from, "EEE d")} to ${format(to, "EEE d MMM")}`;
  return event.allDay ? days : `${days} · ${format(from, "h:mm a").toLowerCase()}`;
}

/* ---------------------------------------------------------------------- */

export default function MeetingBody({ event: given, view: firstView = "page", town: firstTown = null, onClose }) {
  const { allEvents, updateEvent } = useCalendar();
  const event = useMemo(
    () => (allEvents ?? []).find((ev) => ev.erpName && ev.erpName === given?.erpName) ?? given,
    [allEvents, given]
  );
  const [view, setView] = useState(firstView);
  const [travelTown, setTravelTown] = useState(firstTown); // the group the travel view opens on
  const openTravel = (from = null) => {
    setTravelTown(from);
    setView("travel");
  };

  const lookup = useMeetingLookup();

  const people = useMemo(() => meetingPeople(event, lookup), [event, lookup]);
  const travel = useMemo(() => travelGroups(people, event?.hqTerritory), [people, event?.hqTerritory]);
  const organiser = String(event?.ownerEmployeeId ?? "") === String(LOGGED_IN_USER.id);
  const town = hqName(event?.hqTerritory);
  // a camp saved with people (Other work, 17 Dec 2026) uses these screens too: its own word
  const word = event?.otherType && event.otherType !== "Meeting" ? event.otherType : "Meeting";
  const lower = word.toLowerCase();

  if (!event) return null;
  const where = `${town || "Location to be confirmed"} · ${plural(people.length, "person")} invited`.replace("persons", "people");

  if (view === "travel") {
    return (
      <TravelBooking
        key={event.erpName}
        event={event}
        groups={travel.groups}
        town={town}
        organiser={organiser}
        startTown={travelTown}
        updateEvent={updateEvent}
        onBack={() => setView("page")}
        onClose={onClose}
      />
    );
  }

  if (view === "notes") {
    return (
      <MeetingNotes
        key={event.erpName}
        event={event}
        people={people}
        organiser={organiser}
        open={attendanceOpen(event)}
        updateEvent={updateEvent}
        onBack={() => setView("page")}
        onClose={onClose}
      />
    );
  }

  if (view === "attendance") {
    return <Attendance event={event} people={people} events={allEvents} updateEvent={updateEvent} onBack={() => setView("page")} onClose={onClose} />;
  }

  if (view === "created") {
    const shown = people.slice(0, 8);
    const more = people.length - shown.length;
    return (
      <>
        <SheetHeader title={event.title} onClose={onClose} />
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="flex flex-col gap-4 px-4 pb-4 pt-6">
            <span className="flex size-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
              <Check className="size-7" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <div role="status" className="flex flex-col gap-1">
              <h2 className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">{word} created</h2>
              <p className="m-0 text-[15px] leading-[22px] text-[#374151]">
                {plural(people.length, "person").replace("persons", "people")} get the invite now. It is on everyone’s calendar.
              </p>
            </div>
            <section aria-label={word} className={CARD}>
              <span className="flex items-center gap-2 text-[14px] font-medium text-[#1b2559]">
                <CalendarDays className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
                {whenLine(event)}
              </span>
              <span className="flex items-center gap-2 text-[14px] font-medium text-[#1b2559]">
                <MapPin className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
                {where}
              </span>
              <div className="mt-1 flex flex-wrap gap-2">
                {shown.map((p) => (
                  <span key={p.id} className="flex w-12 flex-col items-center gap-1">
                    <Avatar person={p} />
                    <span className="w-full truncate text-center text-[11px] text-[#374151]">{p.id === String(LOGGED_IN_USER.id) ? "You" : firstName(p.name)}</span>
                  </span>
                ))}
                {more > 0 && (
                  <span className="flex w-12 flex-col items-center gap-1">
                    <span className="flex size-10 items-center justify-center rounded-full bg-[#f5f6f8] text-[13px] font-semibold text-[#374151]">+{more}</span>
                  </span>
                )}
              </div>
            </section>
            <TravelSummary travel={travel} town={town} />
          </div>
        </main>
        <Footer>
          <div className="flex flex-col gap-2">
            {/* travel to book: "Book travel" is the main button, the meeting page beside it */}
            {travel.travelling > 0 ? (
              <div className="flex gap-3">
                <button type="button" onClick={() => setView("page")} className="h-12 flex-1 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium text-[#374151] hover:bg-[#edeff3]">
                  Open {lower}
                </button>
                <button type="button" onClick={() => openTravel()} className={cn(MAIN_BTN, "flex-1")}>
                  Book travel
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setView("page")} className={MAIN_BTN}>
                Open {lower}
              </button>
            )}
            {travel.travelling > 0 && (
              <p className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">Travel can wait. It stays on the {lower} page until booked.</p>
            )}
          </div>
        </Footer>
      </>
    );
  }

  // The meeting page.
  const open = attendanceOpen(event);
  const marked = people.filter((p) => ["yes", "no"].includes(p.attending.toLowerCase()));
  const present = marked.filter((p) => p.attending.toLowerCase() === "yes").length;
  const notes = notesFromHtml(event.description).notes;
  const bookings = bookingsFrom(event.description);
  const toBook = travel.groups.filter((g) => bookings.get(g.from)?.status !== STATUS.booked).length;
  const booked = travel.groups.length - toBook;
  const notesOpen = (organiser && open) || hasNotes(notes);
  return (
    <>
      <SheetHeader title={event.title} onClose={onClose} />
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-2 text-[14px] font-medium text-[#1b2559]">
              <CalendarDays className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
              {whenLine(event)}
            </span>
            <span className="flex items-center gap-2 text-[14px] font-medium text-[#1b2559]">
              <MapPin className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
              {event.meetingLocation ? `${event.meetingLocation} · ` : ""}
              {where}
            </span>
          </div>

          {travel.travelling > 0 && (
            <section aria-labelledby="travel-head" className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 id="travel-head" className={H2}>Travel</h2>
                <span className="text-[13px] font-medium">
                  {booked > 0 && <span className="text-[#15803d]">{booked} booked</span>}
                  {booked > 0 && toBook > 0 && <span className="text-[#6b7280]"> · </span>}
                  {toBook > 0 && <span className="text-[#b42318]">{toBook} to book</span>}
                </span>
              </div>
              {/* one bar part per town: green once booked */}
              <div className="flex gap-1" aria-hidden="true">
                {travel.groups.map((g) => (
                  <i key={g.hq} className={cn("h-1.5 flex-1 rounded-full", bookings.get(g.from)?.status === STATUS.booked ? "bg-[#15803d]" : "bg-[#fbdcdc]")} />
                ))}
              </div>
              {travel.groups.map((g) => {
                const bk = bookings.get(g.from);
                const st = bk?.status ?? STATUS.open;
                const isBooked = st === STATUS.booked;
                const ModeIcon = bk?.mode === "Bus" ? Bus : TrainFront;
                const mine = g.people.some((p) => p.id === String(LOGGED_IN_USER.id));
                const bookedBy = bk?.by ? firstName(bk.by.split(" · ")[0]) : "";
                const n = g.people.length;
                return (
                  <div key={g.hq} className={CARD}>
                    <button
                      type="button"
                      onClick={() => openTravel(g.from)}
                      aria-label={`${g.from} to ${town}, ${st}. Open`}
                      className="-m-1 flex items-center gap-3 rounded-lg p-1 text-left hover:bg-[#f5f6f8]"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f6f8] text-[#1b2559]">
                        <ModeIcon className="size-5" aria-hidden="true" />
                      </span>
                      <h3 className="m-0 min-w-0 flex-1 text-[16px] font-semibold leading-[22px] text-[#1b2559]">
                        {g.from} to {town}
                      </h3>
                      <span className={cn(isBooked ? BOOKED : TO_BOOK, "inline-flex items-center gap-1")}>
                        {isBooked && <Check className="size-3.5" aria-hidden="true" />}
                        {isBooked ? "Booked" : "To book"}
                      </span>
                    </button>
                    <p className="m-0 text-[14px] font-medium leading-5 tabular-nums text-[#374151]">
                      {[isBooked && bk.going, isBooked && bk.mode?.toLowerCase(), plural(n, "person").replace("persons", "people")].filter(Boolean).join(" · ")}
                    </p>
                    <p className="m-0 text-[13px] leading-[18px] text-[#6b7280]">
                      {namesList(g.people.map((p) => (p.id === String(LOGGED_IN_USER.id) ? "You" : p.name)))}
                      {isBooked && bookedBy ? `. Booked by ${bookedBy}.` : ""}
                    </p>
                    {st === STATUS.later && <p className="m-0 text-[12px] leading-4 text-[#92400e]">Left for later</p>}
                    {!isBooked &&
                      (mine ? (
                        <button type="button" onClick={() => openTravel(g.from)} className={cn(MAIN_BTN, "mt-1")}>
                          Book {plural(n, "ticket")}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => shareText(travelReminder(g, town, event))}
                          className="mt-1 h-12 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium text-[#374151] hover:bg-[#edeff3]"
                        >
                          Send reminder to {namesList(g.people.map((p) => firstName(p.name)))}
                        </button>
                      ))}
                  </div>
                );
              })}
              {travel.here.length > 0 && (
                <p className="m-0 text-[12px] leading-4 text-[#6b7280]">
                  {hereLine(travel.here, town)}
                </p>
              )}
            </section>
          )}

          <section aria-label={`On the ${lower} day`} className="flex flex-col gap-2">
            <h2 className={H2}>On the {lower} day</h2>
            <button
              type="button"
              disabled={!organiser || !open}
              onClick={() => setView("attendance")}
              className={cn(
                "flex min-h-[60px] items-center gap-3 rounded-[10px] border border-[#e4e7ec] bg-white py-2 pl-4 pr-3 text-left",
                organiser && open ? "hover:bg-[#f5f6f8]" : "cursor-default"
              )}
            >
              <ClipboardCheck className="size-5 shrink-0 text-[#1b2559]" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold text-[#1b2559]">Mark attendance</span>
                <span className="text-[13px] text-[#6b7280]">
                  {!organiser
                    ? "The organiser marks attendance"
                    : !open
                      ? `Opens ${format(new Date(event.startDate), "EEE d MMM")}`
                      : marked.length
                        ? `${present} present · ${marked.length - present} absent`
                        : "Not marked yet"}
                </span>
              </span>
              {organiser && open && <ChevronRight className="size-5 shrink-0 text-[#6b7280]" aria-hidden="true" />}
            </button>
            <button
              type="button"
              disabled={!notesOpen}
              onClick={() => setView("notes")}
              className={cn(
                "flex min-h-[60px] items-center gap-3 rounded-[10px] border border-[#e4e7ec] bg-white py-2 pl-4 pr-3 text-left",
                notesOpen ? "hover:bg-[#f5f6f8]" : "cursor-default"
              )}
            >
              <NotebookPen className="size-5 shrink-0 text-[#1b2559]" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold text-[#1b2559]">{word} notes</span>
                <span className="truncate text-[13px] text-[#6b7280]">
                  {notes.finished
                    ? `Finished · ${notes.actions.length} action ${notes.actions.length === 1 ? "item" : "items"}`
                    : hasNotes(notes)
                      ? `${notes.entries.length} ${notes.entries.length === 1 ? "note" : "notes"} · ${notes.actions.length} action ${notes.actions.length === 1 ? "item" : "items"}`
                      : !organiser
                        ? "The organiser takes the notes"
                        : !open
                          ? `Opens ${format(new Date(event.startDate), "EEE d MMM")}`
                          : `Record, type or photograph the ${lower}`}
                </span>
              </span>
              {notesOpen && <ChevronRight className="size-5 shrink-0 text-[#6b7280]" aria-hidden="true" />}
            </button>
          </section>

          <section aria-label="Who is coming" className="flex flex-col gap-2">
            <h2 className={H2}>Who is coming</h2>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {people.map((p) => (
                <li key={p.id} className="flex min-h-12 items-center gap-3">
                  <Avatar person={p} size={36} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[14px] font-medium text-[#1b2559]">
                      {p.name}
                      {p.id === String(event.ownerEmployeeId) ? " · organiser" : ""}
                    </span>
                    <span className="truncate text-[12px] text-[#6b7280]">{p.meta}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <Footer>
        <button type="button" onClick={onClose} className={cn(QUIET_BTN, "w-full")}>
          Open calendar
        </button>
      </Footer>
    </>
  );
}

function TravelSummary({ travel, town }) {
  if (!travel.travelling) {
    return (
      <section aria-label="Travel" className={CARD}>
        <h3 className="m-0 text-[16px] font-semibold text-[#1b2559]">No travel needed</h3>
        <p className="m-0 text-[13px] text-[#374151]">Everyone invited is already in {town}.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="next-travel" className="flex flex-col gap-2">
      <h3 id="next-travel" className="m-0 text-[15px] font-semibold leading-5 text-[#1b2559]">Next: travel</h3>
      <div className={CARD}>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f6f8] text-[#1b2559]">
          <TrainFront className="size-5" aria-hidden="true" />
        </span>
        <h3 className="m-0 min-w-0 flex-1 text-[16px] font-semibold leading-[22px] text-[#1b2559]">
          {plural(travel.travelling, "person").replace("persons", "people")} need tickets
        </h3>
        <span className={TO_BOOK}>To book</span>
      </div>
      <p className="m-0 text-[14px] font-medium leading-5 text-[#374151]">From {travel.groups.map((g) => `${g.from} ${g.people.length}`).join(" · ")}</p>
      {travel.here.length > 0 && (
        <p className="m-0 text-[12px] leading-4 text-[#6b7280]">
          {hereLine(travel.here, town)}
        </p>
      )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------- */

function Attendance({ event, people, events, updateEvent, onBack, onClose }) {
  const day = useMemo(() => new Date(event.startDate), [event.startDate]);
  const [marks, setMarks] = useState(() => startingMarks(people, events, day));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  // People added while open get a starting mark too.
  useEffect(() => {
    setMarks((prev) => ({ ...startingMarks(people, events, day), ...prev }));
  }, [people, events, day]);

  const present = people.filter((p) => marks[p.id]?.present).length;
  const onLeave = people.filter((p) => marks[p.id]?.leave && !marks[p.id]?.present);
  const flip = (id) => {
    setSaved(false);
    setMarks((prev) => ({ ...prev, [id]: { ...prev[id], present: !prev[id]?.present } }));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      // The table as ERP has it now, so nobody's row is lost; only attending changes.
      const rows = await fetchEventParticipantRows(event.erpName);
      const next = rows.map((row) =>
        row.reference_doctype === "Employee" && marks[row.reference_docname]
          ? { ...row, attending: marks[row.reference_docname].present ? "Yes" : "No" }
          : row
      );
      await saveEvent({ name: event.erpName, event_participants: next });
      updateEvent?.({ ...event, event_participants: next });
      setSaved(true);
    } catch (err) {
      setError(err?.message || "Attendance could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SheetHeader title="Attendance" sub={format(day, "EEE d MMM")} onBack={onBack} onClose={onClose} />
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-baseline gap-2 text-[15px] font-semibold text-[#1b2559]">
            <span className="text-[#15803d]">{present} present</span>
            <span className="text-[#9aa3b5]">·</span>
            <span className="text-[#b91c1c]">{people.length - present} absent</span>
          </div>
          <p className="m-0 text-[13px] leading-[18px] text-[#374151]">
            {event.title}
            {event.hqTerritory ? `, ${hqName(event.hqTerritory)}` : ""}. Tap a person to switch between present and absent.
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {people.map((p) => {
              const on = !!marks[p.id]?.present;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => flip(p.id)}
                    className={cn(
                      "flex min-h-[60px] w-full items-center gap-3 rounded-[10px] border px-4 py-2 text-left transition-colors duration-150",
                      on ? "border-[#bbf7d0] bg-[#f0fdf4]" : "border-[#fecaca] bg-[#fef2f2]"
                    )}
                  >
                    <Avatar person={p} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[15px] font-semibold text-[#1b2559]">{p.name}</span>
                      <span className="truncate text-[12px] text-[#6b7280]">{p.meta}</span>
                    </span>
                    <span className={cn("shrink-0 text-[13px] font-semibold", on ? "text-[#15803d]" : "text-[#b91c1c]")}>{on ? "Present" : "Absent"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </main>
      <Footer>
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
              {error}
            </p>
          )}
          <button type="button" disabled={saving || saved} onClick={save} className={MAIN_BTN}>
            {saving ? "Saving…" : saved ? "Attendance saved" : "Save attendance"}
          </button>
          <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
            {saved
              ? "Attendance saved. Tap a person to change it."
              : onLeave.length
                ? `${namesList(onLeave.map((p) => p.name))} ${onLeave.length === 1 ? "is" : "are"} marked absent from approved leave.`
                : `${plural(people.length, "person").replace("persons", "people")} invited.`}
          </p>
        </div>
      </Footer>
    </>
  );
}
