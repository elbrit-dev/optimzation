/* A meeting's record in its ERP Event description (Planner steps 10b, 10c).

   The description is read as parts, each starting at an <h3>:

     (anything written before)   kept as it was
     <h3>Travel</h3>…           lib/calendar/meetingTravel.js
     <h3>Meeting notes</h3>…    lib/calendar/meetingNotes.js

   Different people write different parts (the organiser the notes, anyone in
   a travel group that group's tickets), so a part is always saved on the
   description as ERP has it NOW: read fresh, swap only that part, save. */

import { fetchEventDescription, saveEvent } from "@calendar/components/calendar/module/event/services/event.service";

/** description -> [{ head, html }]; the first part's head is "" (what came before any <h3>). */
export function descParts(html) {
  const raw = String(html || "");
  if (!raw || typeof DOMParser === "undefined") return raw ? [{ head: "", html: raw }] : [];
  const root = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html").body.firstElementChild;
  const parts = [{ head: "", html: "" }];
  root.childNodes.forEach((n) => {
    if (n.nodeName === "H3") parts.push({ head: n.textContent.trim(), html: "" });
    parts[parts.length - 1].html += n.outerHTML ?? n.textContent ?? "";
  });
  return parts.filter((p) => p.head || p.html.trim());
}

/** The HTML of one part ("" when there is none). */
export const descPart = (html, head) => descParts(html).find((p) => p.head === head)?.html ?? "";

/** The description with one part put in its place (added at the end when new; "" removes it). */
export function withDescPart(html, head, partHtml) {
  const parts = descParts(html);
  const at = parts.findIndex((p) => p.head === head);
  if (at >= 0) parts[at] = { head, html: partHtml };
  else parts.push({ head, html: partHtml });
  return parts.map((p) => p.html).join("");
}

/** Saves one part on the meeting as ERP has it now -> the new description. */
export async function saveDescPart(erpName, head, partHtml) {
  const fresh = await fetchEventDescription(erpName);
  const description = withDescPart(fresh, head, partHtml);
  await saveEvent({ name: erpName, description });
  return description;
}
