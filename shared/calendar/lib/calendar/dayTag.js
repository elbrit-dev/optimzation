/* One word under a day in the phone's month grid, after the Elbrit calendar
   prototype (17 Dec 2026): where the day goes -- the town worked, "Travel",
   "Meeting", a holiday -- instead of a stack of event chips.

   Everything comes from ERP: the company Holiday List, the day's Events
   (Leave, Other Work meetings, Travel Requests, HQ Tour / Doctor Visit plans
   with their HQ) and, on your own calendar, the TA/DA field day's place.
   The first that applies wins, so a day never carries two. */

import { TAG_IDS } from "@calendar/components/calendar/constants";
import { isMeeting } from "@calendar/lib/calendar/meetingPlan";

/* [background, text] per kind, as the prototype's TONE */
export const DAY_TAG_TONE = {
  holiday: ["#fee2e2", "#1b2559"],
  leave: ["#f3e8ff", "#6b21a8"],
  meeting: ["#1b2559", "#ffffff"],
  travel: ["#fde68a", "#1b2559"],
  town: ["#eef0f4", "#374151"],
};

const CLOSED = new Set(["cancelled", "rejected"]);
const live = (e) => !CLOSED.has(String(e?.status ?? "").toLowerCase());

/** "HQ-Chennai" -> "Chennai" */
export const townOf = (hq) => String(hq ?? "").replace(/^HQ\s*-\s*/i, "").trim();

/**
 * -> { text, kind } or null.
 * `events` is the day's events as the grid shows them (the people filter
 * applied); `mine(e)` tells your own, which win over the team's.
 * `fieldPlace` is the TA/DA field day's town, when your own month is built.
 */
export function dayTag({ holiday, events = [], mine = () => false, fieldPlace = "" }) {
  if (holiday) return { text: holiday, kind: "holiday" };

  const list = events.filter(live).sort((a, b) => Number(mine(b)) - Number(mine(a)));

  if (list.some((e) => e.tags === TAG_IDS.LEAVE && mine(e))) return { text: "Leave", kind: "leave" };
  if (list.some(isMeeting)) return { text: "Meeting", kind: "meeting" };
  if (list.some((e) => e.tags === TAG_IDS.TRAVEL_REQUEST)) return { text: "Travel", kind: "travel" };

  const place = townOf(fieldPlace);
  if (place) return { text: place, kind: "town" };

  const planned = list.find(
    (e) => [TAG_IDS.HQ_TOUR_PLAN, TAG_IDS.DOCTOR_VISIT_PLAN, TAG_IDS.OTHER].includes(e.tags) && townOf(e.hqTerritory)
  );
  if (planned) return { text: townOf(planned.hqTerritory), kind: "town" };

  // someone else's leave, when nothing else is on
  if (list.some((e) => e.tags === TAG_IDS.LEAVE)) return { text: "Leave", kind: "leave" };
  return null;
}
