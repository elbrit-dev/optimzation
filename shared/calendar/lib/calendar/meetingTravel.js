/* Tickets for a meeting (Planner step 10c, Dec 2026 reference).

   Each town the invited travel from is one group (meetingPlan.travelGroups).
   A group's tickets are booked on IRCTC or redBus themselves -- the app opens
   the right page -- and whoever booked comes back and marks the group Booked
   with the PNR. Anyone in the group (or the organiser) can do it.

   Kept in the meeting's ERP Event description as its "Travel" part
   (lib/calendar/meetingRecord.js), readable in the ERP:

     <h3>Travel</h3>
     <h4>From Chennai</h4>
     <ul><li>Status: Booked</li><li>By: Train</li>
         <li>Going: Tue 15 Dec, night</li><li>Going ticket: PNR 4512678903 · Pandian Express 9:40 pm</li>
         <li>Coming back: Thu 17 Dec, night</li><li>Return ticket: PNR …</li>
         <li>Updated by: Senthil Kumar · 16 Dec, 7:53 pm</li></ul> */

import { addDays, format, startOfDay } from "date-fns";
import { fetchEventDescription } from "@calendar/components/calendar/module/event/services/event.service";
import { descPart, saveDescPart } from "@calendar/lib/calendar/meetingRecord";

export const TRAVEL_HEAD = "Travel";
export const STATUS = { open: "To book", booked: "Booked", later: "Left for later" };
export const MODES = ["Train", "Bus"];

const LABELS = {
  status: "Status",
  mode: "By",
  going: "Going",
  goingTicket: "Going ticket",
  back: "Coming back",
  returnTicket: "Return ticket",
  by: "Updated by",
};

export const emptyBooking = () => ({ status: STATUS.open, mode: "Train", going: "", goingTicket: "", back: "", returnTicket: "", by: "" });

const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** The description -> Map(from town -> booking). A group not in it is still "To book". */
export function bookingsFrom(html) {
  const out = new Map();
  const raw = descPart(html, TRAVEL_HEAD);
  if (!raw) return out;
  const root = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html").body.firstElementChild;
  let cur = null;
  root.querySelectorAll(":scope > h4, :scope > ul").forEach((el) => {
    if (el.tagName === "H4") {
      const town = el.textContent.trim().replace(/^From\s+/i, "");
      cur = emptyBooking();
      out.set(town, cur);
      return;
    }
    if (!cur) return;
    el.querySelectorAll(":scope > li").forEach((li) => {
      const text = li.textContent.trim();
      const key = Object.keys(LABELS).find((k) => text.startsWith(`${LABELS[k]}:`));
      if (key) cur[key] = text.slice(LABELS[key].length + 1).trim();
    });
  });
  return out;
}

/** Map(from town -> booking) -> the Travel part. */
export function bookingsToHtml(bookings) {
  const groups = [...bookings.entries()].filter(([, b]) => b.status !== STATUS.open || b.goingTicket);
  if (!groups.length) return "";
  return (
    `<h3>${TRAVEL_HEAD}</h3>` +
    groups
      .map(([town, b]) => {
        const rows = Object.keys(LABELS)
          .filter((k) => b[k])
          .map((k) => `<li>${LABELS[k]}: ${esc(b[k])}</li>`)
          .join("");
        return `<h4>From ${esc(town)}</h4><ul>${rows}</ul>`;
      })
      .join("")
  );
}

/** Saves one group's booking on the meeting as ERP has it now (others' bookings and the notes are kept). */
export async function saveBooking(erpName, town, booking) {
  const fresh = bookingsFrom(await fetchEventDescription(erpName));
  fresh.set(town, booking);
  return saveDescPart(erpName, TRAVEL_HEAD, bookingsToHtml(fresh));
}

/* ------------------------------------------------------------ when */

const dayWord = (d) => format(d, "EEE d MMM");

/** When the group can leave: the night before, or the meeting morning. */
export function goingChoices(event) {
  const start = startOfDay(new Date(event.startDate));
  const before = addDays(start, -1);
  return [
    { key: "night", label: `Night before, ${dayWord(before)}`, value: `${dayWord(before)}, night`, date: before },
    { key: "morning", label: `Early morning, ${dayWord(start)}`, value: `${dayWord(start)}, early morning`, date: start },
  ];
}

/** When the group can come back: the last day's night, the next morning, or not at all. */
export function backChoices(event) {
  const end = startOfDay(new Date(event.endDate ?? event.startDate));
  const next = addDays(end, 1);
  return [
    { key: "night", label: `Same night, ${dayWord(end)}`, value: `${dayWord(end)}, night`, date: end },
    { key: "morning", label: `Next morning, ${dayWord(next)}`, value: `${dayWord(next)}, morning`, date: next },
    { key: "none", label: "No return ticket", value: "No return ticket", date: null },
  ];
}

/* ------------------------------------------------------------ links */

const slug = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Where the tickets are booked. IRCTC takes no route in its link, so it opens on its search. */
export function bookingLink(mode, from, to, date) {
  if (mode === "Bus") {
    const onward = date ? format(date, "dd-MMM-yyyy") : "";
    return `https://www.redbus.in/bus-tickets/${slug(from)}-to-${slug(to)}${onward ? `?onward=${onward}` : ""}`;
  }
  return "https://www.irctc.co.in/nget/train-search";
}

export const siteName = (mode) => (mode === "Bus" ? "redBus" : "IRCTC");

/** "PNR 451 267 8903" -> kept as typed, with "PNR" added to bare train numbers. */
export function ticketLine(mode, ref, detail) {
  const r = String(ref || "").trim();
  const d = String(detail || "").trim();
  if (!r) return "";
  const head = mode === "Train" && /^\d[\d\s]{8,}$/.test(r) ? `PNR ${r}` : r;
  return d ? `${head} · ${d}` : head;
}
