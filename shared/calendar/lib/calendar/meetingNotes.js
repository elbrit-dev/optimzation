/* Meeting notes (Planner step 10b, Dec 2026 reference).

   Everything noted in a meeting is kept in the meeting's own ERP Event, in
   its description, as plain readable HTML -- what someone opening the Event
   in the ERP reads is what the app reads back:

     <h3>Meeting notes</h3>
     <h4>AI summary</h4>       <p>…</p>
     <h4>Action items</h4>     <ul><li>Send the list<br>Who: Every BE · When: by Mon 21 Dec</li></ul>
     <h4>Important points</h4> <ul><li>…</li></ul>
     <h4>Recorded</h4>         <ul><li><b>10:05 am · recorded · 12 min</b><br>what was said…</li></ul>
     <h4>Not action items</h4> <ul><li>…</li></ul>   (the ones the organiser dropped)
     <p>Updated 1:05 pm · Meeting finished</p>

   The notes are one part of the description (lib/calendar/meetingRecord.js):
   the travel and anything else in it are kept as they are.
   Photos of the board are files attached to the Event. Audio is never kept:
   each recorded piece is written out (/api/meetings/transcribe) and only
   the text is saved. */

import { format } from "date-fns";
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import { descPart, saveDescPart } from "@calendar/lib/calendar/meetingRecord";

export const NOTES_HEAD = "Meeting notes";
const H = {
  summary: "AI summary",
  actions: "Action items",
  points: "Important points",
  recorded: "Recorded",
  dropped: "Not action items",
};
const KIND_WORD = { session: "recorded", typed: "typed note" };

export const emptyNotes = () => ({ entries: [], summary: "", actions: [], points: [], dropped: [], updated: "", finished: false });
export const nowLabel = (d = new Date()) => format(d, "h:mm a").toLowerCase();
export const hasNotes = (n) => !!(n && (n.entries.length || n.summary));

const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** The notes -> their part of the Event's description. */
export function notesToHtml(notes) {
  const list = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
  const parts = [`<h3>${NOTES_HEAD}</h3>`];
  if (notes.summary) parts.push(`<h4>${H.summary}</h4><p>${esc(notes.summary)}</p>`);
  if (notes.actions.length) {
    parts.push(
      `<h4>${H.actions}</h4>` +
        list(
          notes.actions.map((a) => {
            const meta = [a.who && `Who: ${esc(a.who)}`, a.when && `When: ${esc(a.when)}`].filter(Boolean).join(" · ");
            return esc(a.text) + (meta ? `<br>${meta}` : "");
          })
        )
    );
  }
  if (notes.points.length) parts.push(`<h4>${H.points}</h4>` + list(notes.points.map(esc)));
  if (notes.entries.length) {
    parts.push(
      `<h4>${H.recorded}</h4>` +
        list(
          notes.entries.map((e) => {
            const head = [e.time, KIND_WORD[e.kind] ?? KIND_WORD.typed, e.length].filter(Boolean).join(" · ");
            return `<b>${esc(head)}</b><br>${esc(e.text)}`;
          })
        )
    );
  }
  if (notes.dropped.length) parts.push(`<h4>${H.dropped}</h4>` + list(notes.dropped.map(esc)));
  const foot = [notes.updated && `Updated ${notes.updated}`, notes.finished && "Meeting finished"].filter(Boolean).join(" · ");
  if (foot) parts.push(`<p>${esc(foot)}</p>`);
  return parts.join("");
}

/** Saves the notes on the meeting, keeping every other part -> the new description. */
export const saveNotes = (erpName, notes) => saveDescPart(erpName, NOTES_HEAD, notesToHtml(notes));

/** The Event's description -> { notes } (read from the notes part only). */
export function notesFromHtml(html) {
  const notes = emptyNotes();
  const raw = descPart(html, NOTES_HEAD);
  if (!raw) return { notes };
  const root = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html").body.firstElementChild;
  const head = root.firstElementChild;

  const lines = (el) => {
    // a <li>'s lines, split at <br>
    const out = [""];
    el.childNodes.forEach((c) => {
      if (c.nodeName === "BR") out.push("");
      else out[out.length - 1] += c.textContent;
    });
    return out.map((s) => s.trim());
  };
  let section = "";
  for (let n = head.nextElementSibling; n; n = n.nextElementSibling) {
    const tag = n.tagName;
    const text = n.textContent.trim();
    if (/^H[1-6]$/.test(tag)) {
      section = Object.keys(H).find((k) => H[k] === text) ?? "";
      continue;
    }
    if (tag === "P" && !section) continue;
    // the closing line: "Updated 1:05 pm · Meeting finished"
    if (tag === "P" && /^(Updated \d{1,2}:\d{2} [ap]m)?( · )?(Meeting finished)?$/.test(text) && text) {
      notes.updated = text.match(/^Updated ([^·]+)/)?.[1]?.trim() ?? "";
      notes.finished = /Meeting finished/.test(text);
      continue;
    }
    if (section === "summary" && tag === "P") {
      notes.summary = notes.summary ? `${notes.summary} ${text}` : text;
      continue;
    }
    const items = tag === "UL" || tag === "OL" ? [...n.querySelectorAll(":scope > li")] : [];
    for (const li of items) {
      const [first = "", second = ""] = lines(li);
      if (section === "actions") {
        notes.actions.push({
          text: first,
          who: second.match(/Who:\s*([^·]+)/)?.[1]?.trim() ?? "",
          when: second.match(/When:\s*(.+)$/)?.[1]?.trim() ?? "",
        });
      } else if (section === "points" && first) notes.points.push(li.textContent.trim());
      else if (section === "dropped" && first) notes.dropped.push(li.textContent.trim());
      else if (section === "recorded") {
        const bits = first.split(" · ").map((s) => s.trim());
        notes.entries.push({
          id: `${bits[0]}-${notes.entries.length}`,
          time: bits[0] ?? "",
          kind: bits[1] === KIND_WORD.session ? "session" : "typed",
          length: bits[2] ?? "",
          text: lines(li).slice(1).join(" ").trim(),
        });
      }
    }
  }
  return { notes };
}

/* ---------------------------------------------------------------- AI */

const aiHeaders = (extra = {}) => ({ "x-erp-token": AUTH_CONFIG.authToken, "x-erp-endpoint": AUTH_CONFIG.erpUrl, ...extra });

async function answer(res, fallback) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || fallback);
  return json;
}

/** A recorded piece -> its text ("" when nothing was said). */
export async function transcribePiece(blob) {
  const type = (blob.type || "audio/webm").split(";")[0];
  let res;
  try {
    res = await fetch("/api/meetings/transcribe", { method: "POST", headers: aiHeaders({ "Content-Type": type }), body: blob });
  } catch {
    throw new Error("No connection. The recording is kept on the phone; try again.");
  }
  const json = await answer(res, "The recording could not be written out.");
  return { text: String(json.text || ""), skipped: !!json.skipped };
}

/** Every note so far -> { summary, actions, points } or { skipped } (AI not switched on). */
export async function summarizeNotes({ event, people, notes }) {
  let res;
  try {
    res = await fetch("/api/meetings/summarize", {
      method: "POST",
      headers: aiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        title: event.title,
        day: event.startDate ? format(new Date(event.startDate), "EEE d MMM") : "",
        town: event.hqTerritory ?? "",
        people,
        notes: notes.entries.map((e) => ({ time: e.time, kind: e.kind, text: e.text })),
        dropped: notes.dropped,
      }),
    });
  } catch {
    throw new Error("No connection. Your note is saved; the summary is written when you are back online.");
  }
  return answer(res, "The AI summary could not be written.");
}

/* ------------------------------------------------------------- photos */

const erpOrigin = () => {
  try {
    return new URL(AUTH_CONFIG.erpUrl).origin;
  } catch {
    return "";
  }
};
const auth = () => {
  const t = String(AUTH_CONFIG.authToken || "");
  return /^(token|bearer)\s/i.test(t) ? t : `token ${t}`;
};
export const PHOTO_MAX = 10 * 1024 * 1024;

/** The board photos attached to the meeting, oldest first. */
export async function listMeetingPhotos(erpName) {
  const q = new URLSearchParams({
    filters: JSON.stringify([
      ["attached_to_doctype", "=", "Event"],
      ["attached_to_name", "=", erpName],
    ]),
    fields: JSON.stringify(["name", "file_url", "file_name", "creation"]),
    order_by: "creation asc",
    limit_page_length: "50",
  });
  const res = await fetch(`${erpOrigin()}/api/resource/File?${q}`, { headers: { Authorization: auth(), Accept: "application/json" } });
  const json = await answer(res, "The photos could not be read.");
  return (json.data ?? [])
    .filter((f) => /\.(jpe?g|png|webp|heic)$/i.test(f.file_url || f.file_name || ""))
    .map((f) => ({ name: f.name, url: f.file_url, time: f.creation ? nowLabel(new Date(String(f.creation).replace(" ", "T"))) : "" }));
}

/** A photo of the board -> attached to the meeting (private). */
export async function addMeetingPhoto(erpName, file) {
  if (!/^image\//i.test(file?.type || "")) throw new Error("Take a photo to add.");
  if (file.size > PHOTO_MAX) throw new Error("The photo is over 10 MB.");
  const form = new FormData();
  form.append("file", file, file.name || `board-${Date.now()}.jpg`);
  form.append("is_private", "1");
  form.append("doctype", "Event");
  form.append("docname", erpName);
  let res;
  try {
    res = await fetch(`${erpOrigin()}/api/method/upload_file`, { method: "POST", headers: { Authorization: auth(), Accept: "application/json" }, body: form });
  } catch {
    throw new Error("No connection. The photo was not added; try again.");
  }
  const json = await answer(res, "The photo could not be added.");
  const f = json.message ?? {};
  return { name: f.name, url: f.file_url, time: nowLabel() };
}

export async function removeMeetingPhoto(name) {
  const res = await fetch(`${erpOrigin()}/api/resource/File/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: { Authorization: auth(), Accept: "application/json" },
  });
  await answer(res, "The photo could not be removed.");
}

/** A private ERP file -> a URL the page can show (it needs the token). */
export async function photoObjectUrl(fileUrl) {
  const res = await fetch(`${erpOrigin()}${fileUrl}`, { headers: { Authorization: auth() } });
  if (!res.ok) throw new Error("The photo could not be opened.");
  return URL.createObjectURL(await res.blob());
}
