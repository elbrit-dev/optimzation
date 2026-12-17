"use client";

/* Tickets to book, from a meeting (17 Dec 2026, after the Elbrit calendar
   prototype): the Field card's first tile, and the sheet it opens -- where
   and when, who travels with you, and the meeting's own booking (Book
   tickets opens the meeting's travel page on your group; Open meeting its
   page). */

import { format } from "date-fns";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { cn } from "@calendar/lib/utils";
import { Face, INK, LINE_BTN, MAIN_BTN, Pill, StackSheet, StackTile, plural } from "@calendar/components/calendar/stack/stack-ui";

const withWho = (t) => (t.people.length === 1 ? "you" : `you and ${plural(t.people.length - 1, "other")}`);

export function TripTile({ trip, onOpen }) {
  const n = trip.people.length;
  return (
    <StackTile
      title={`${trip.from} to ${trip.to}`}
      pill={trip.status}
      tone="wait"
      onOpen={onOpen}
      label={`Travel to book: ${trip.from} to ${trip.to}, ${plural(n, "ticket")}. Open`}
    >
      <span className="line-clamp-3 text-[12px] leading-4 text-[#374151]">
        {format(trip.date, "EEE d MMM")} · {trip.mode.toLowerCase()} · {withWho(trip)}. For {trip.event.title || "the meeting"} on {format(trip.date, "EEE d MMM")}.
      </span>
      <span className="mt-auto text-[13px] font-semibold leading-[18px] text-[#1a4fd6]">{plural(n, "ticket")} to book</span>
    </StackTile>
  );
}

export function TripSheet({ trip, onOpenChange, onBook, onMeeting }) {
  if (!trip) return null;
  const me = String(LOGGED_IN_USER.id);
  const n = trip.people.length;
  return (
    <StackSheet
      open
      onOpenChange={onOpenChange}
      title={`${trip.from} to ${trip.to}`}
      sub={`${plural(n, "ticket")} to book`}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={LINE_BTN} onClick={onMeeting}>
            Open meeting
          </button>
          <button type="button" className={MAIN_BTN} onClick={onBook}>
            Book {plural(n, "ticket")}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 px-4 pb-4 pt-1">
        <p className="m-0 px-1 text-[14px] leading-5 text-[#374151]">
          {format(trip.date, "EEE d MMM")}, by {trip.mode.toLowerCase()}. For {trip.event.title || "the meeting"} in {trip.to} on {format(trip.date, "EEE d MMM")}.
        </p>
        <h3 className="m-0 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b7280]">Travelling</h3>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {trip.people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-xl border border-[#e4e7ec] bg-white px-3 py-2.5">
              <Face name={p.name} id={p.id} size={36} className="border-0" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn("truncate text-[14px] font-semibold leading-5", INK)}>{p.name}</span>
                <span className="truncate text-[12px] leading-4 text-[#6b7280]">
                  {trip.from} · {p.id === me ? "you" : "travels with you"}
                </span>
              </span>
              <Pill tone="wait">{trip.status}</Pill>
            </li>
          ))}
        </ul>
      </div>
    </StackSheet>
  );
}
