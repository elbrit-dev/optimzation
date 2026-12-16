// pages/api/doctors/help.js
//
// POST { action: "get" }
// POST { action: "send", ticket?: "<Task>", doctor, code, text, file?: { name, type, data(base64) } }
//      Authorization: the signed-in person's own ERP token ("token key:secret")
// -> { tickets: [{ id, n, title, doctor, state }], messages: [{ id, ticket, first, mine, by, doctor, file, text, at }] }
//
// The doctor page's Help (the user, 16 Dec 2026): one chat per person, a status
// per ticket. In the "Doctor Help" project each person has ONE main Task (a
// group) with a sub-task per ticket, so one ticket's status never changes
// another's.
//   - send without `ticket` starts a new ticket (a new sub-task, Open); with
//     it, the message is added to that ticket, and only if that ticket was
//     resolved does it go back to Open.
//   - Each message is a Comment on the ticket's sub-task. A comment the team
//     writes there is their reply, so it carries its ticket by itself. One
//     written on the main Task shows without a ticket.
//   - Status as the app shows it: Open -> "Open", Working -> "In progress",
//     Completed -> "Resolved" (Pending Review counts as In progress, Cancelled
//     as Resolved).
//   - Before this there was a single Task per person. It is ticket #1, and is
//     put under the main Task when the next ticket is made.
// It runs with the deployment's ERP key, so nobody needs Task rights, but only
// for a caller whose own ERP sign-in checks out, and only ever on that caller's
// own Tasks.

import { erpMe } from "../../../lib/authServer";
import { callerIp, erpConfig, isSameOrigin, rateLimit } from "../../../lib/erpServer";

export const config = { api: { bodyParser: { sizeLimit: "8mb" } } };

const PROJECT_NAME = "Doctor Help";
const APP_MARK = "Doctor help app"; // comment_by of the BE's own messages
const MAX_FILE = 5 * 1024 * 1024;

const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const plain = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

export function helpState(status) {
  const s = String(status || "").toLowerCase();
  if (s === "completed" || s === "cancelled") return "Resolved";
  if (s === "working" || s === "pending review") return "In progress";
  return "Open";
}

let project = null; // { at, name }

async function rest(config, path, { method = "GET", body, query } = {}) {
  const origin = new URL(config.endpointUrl).origin;
  const qs = query ? `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]))}` : "";
  const r = await fetch(`${origin}${path}${qs}`, {
    method,
    headers: { Accept: "application/json", Authorization: config.authToken, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${r.status}`);
  return j;
}

async function projectName(config) {
  if (project && Date.now() - project.at < 60 * 60_000) return project.name;
  const j = await rest(config, "/api/resource/Project", {
    query: { filters: [["project_name", "=", PROJECT_NAME]], fields: ["name"], limit_page_length: 1 },
  });
  const name = j?.data?.[0]?.name;
  if (!name) throw new Error(`No "${PROJECT_NAME}" project in the ERP`);
  project = { at: Date.now(), name };
  return name;
}

/** The person's main Task and their tickets, oldest first. */
async function findTasks(config, proj, employee) {
  const j = await rest(config, "/api/resource/Task", {
    query: {
      filters: [["project", "=", proj], ["subject", "like", `%[${employee}]`]],
      fields: ["name", "subject", "status", "description", "is_group", "parent_task"],
      order_by: "creation asc",
      limit_page_length: 500,
    },
  });
  const all = (j?.data ?? []).filter((t) => String(t.subject || "").endsWith(`[${employee}]`));
  const main = all.find((t) => Number(t.is_group)) ?? null;
  let last = 0;
  const tickets = all
    .filter((t) => !Number(t.is_group))
    .map((t) => {
      // "#3 · question [E01281]"; the single Task from before has no number.
      const n = Number(String(t.subject).match(/^#(\d+) · /)?.[1]) || last + 1;
      last = Math.max(last, n);
      return { ...t, n };
    });
  return { main, tickets };
}

async function readComments(config, tasks) {
  if (!tasks.length) return [];
  const j = await rest(config, "/api/resource/Comment", {
    query: {
      filters: [["reference_doctype", "=", "Task"], ["reference_name", "in", tasks], ["comment_type", "=", "Comment"]],
      fields: ["name", "content", "comment_by", "creation", "reference_name"],
      // The newest 1000, then oldest first.
      order_by: "creation desc",
      limit_page_length: 1000,
    },
  });
  return (j?.data ?? []).reverse().map((c) => {
    const mine = String(c.comment_by || "").startsWith(APP_MARK);
    const raw = String(c.content || "");
    // The app's own messages: <p><b>About: Dr X · DR-1</b></p><p>text</p>[<p>Attached: file</p>]
    let doctor = "";
    let file = "";
    let text = raw;
    if (mine) {
      const d = raw.match(/<p>\s*<b>About:\s*([^<]*)<\/b>\s*<\/p>/i);
      if (d) {
        doctor = plain(d[1]);
        text = text.replace(d[0], "");
      }
      const f = text.match(/<p>\s*Attached:\s*([^<]*)<\/p>/i);
      if (f) {
        file = plain(f[1]);
        text = text.replace(f[0], "");
      }
    }
    return { id: c.name, task: c.reference_name, mine, by: mine ? "You" : String(c.comment_by || "Support team"), doctor, file, text: plain(text), at: c.creation };
  });
}

/** The whole chat: every ticket with its own status, every message with its ticket. */
async function chat(config, { main, tickets }) {
  const ids = new Set(tickets.map((t) => t.name));
  const rows = await readComments(config, [...(main ? [main.name] : []), ...ids]);
  const heads = new Map(); // ticket -> the message that opened it
  rows.forEach((m) => {
    if (m.mine && ids.has(m.task) && !heads.has(m.task)) heads.set(m.task, m);
  });
  return {
    tickets: tickets.map((t) => {
      const head = heads.get(t.name);
      const named = String(t.subject || "").replace(/^#\d+ · /, "").replace(/\s*\[[^\]]*\]$/, "");
      return { id: t.name, n: t.n, title: (head?.text || named).split("\n")[0].slice(0, 140), doctor: head?.doctor || "", state: helpState(t.status) };
    }),
    messages: rows.map(({ task, ...m }) => ({ ...m, ticket: ids.has(task) ? task : null, first: heads.get(task)?.id === m.id })),
  };
}

/** The person's main Task; made (and the old single Task put under it) the first time. */
async function ensureMain(config, proj, employee, { main, tickets }) {
  let name = main?.name;
  if (!name) {
    const emp = await rest(config, `/api/resource/Employee/${encodeURIComponent(employee)}`).catch(() => null);
    const who = String(emp?.data?.employee_name || "").trim();
    const made = await rest(config, "/api/resource/Task", {
      method: "POST",
      body: { subject: subjectOf(`Doctor help · ${who || employee}`, employee), project: proj, status: "Open", is_group: 1 },
    });
    name = made?.data?.name;
    if (!name) throw new Error("The ERP did not return the main Task");
  }
  for (const t of tickets.filter((x) => !x.parent_task)) {
    await rest(config, `/api/resource/Task/${encodeURIComponent(t.name)}`, { method: "PUT", body: { parent_task: name } });
  }
  return name;
}

// The [employee] at the end is how a person's Tasks are found, so typed text
// may not carry brackets and is cut before it, never the id.
function subjectOf(text, employee) {
  const end = ` [${employee}]`;
  return String(text).replace(/[[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 140 - end.length) + end;
}

async function storeFile(config, task, file) {
  const bytes = Buffer.from(String(file?.data || ""), "base64");
  if (!bytes.length) return "";
  if (bytes.length > MAX_FILE) throw Object.assign(new Error("The file is over 5 MB."), { status: 413 });
  const origin = new URL(config.endpointUrl).origin;
  const up = new FormData();
  const fname = String(file.name || "attachment").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  up.append("file", new Blob([bytes], { type: String(file.type || "application/octet-stream") }), fname);
  up.append("is_private", "1");
  up.append("doctype", "Task");
  up.append("docname", task);
  const r = await fetch(`${origin}/api/method/upload_file`, { method: "POST", headers: { Authorization: config.authToken, Accept: "application/json" }, body: up, redirect: "manual" });
  if (!r.ok) throw new Error("The file could not be stored in the ERP. Try again.");
  return fname;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!isSameOrigin(req)) return res.status(403).json({ error: "Forbidden" });
  if (!rateLimit(`doctor-help:${callerIp(req)}`, { max: 60, windowMs: 60_000 }).allowed) {
    return res.status(429).json({ error: "Too many requests, try again in a minute" });
  }
  const me = await erpMe(tokenHeader(String(req.headers.authorization || "").trim()));
  if (!me?.employee) return res.status(401).json({ error: "Sign in again" });
  const employee = String(me.employee);

  try {
    const config = erpConfig();
    const proj = await projectName(config);
    const action = String(req.body?.action || "get");
    const mineNow = await findTasks(config, proj, employee);

    if (action === "get") return res.status(200).json(await chat(config, mineNow));
    if (action !== "send") return res.status(400).json({ error: "Unknown action" });

    const doctor = String(req.body?.doctor || "").trim().slice(0, 140);
    const code = String(req.body?.code || "").trim().slice(0, 40);
    const text = String(req.body?.text || "").trim().slice(0, 4000);
    const file = req.body?.file?.data ? req.body.file : null;
    // A photo or PDF can go on its own, without words.
    if (!text && !file) return res.status(400).json({ error: "Type a message or attach a file." });
    const body = text ? `<p>${esc(text).replace(/\n/g, "<br>")}</p>` : "";
    if (file && String(file.data).length * 0.75 > MAX_FILE + 3) return res.status(413).json({ error: "The file is over 5 MB." });
    const about = [doctor, code].filter(Boolean).join(" · ");
    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const entry =
      `<p><b>${esc(when)}${about ? ` · ${esc(about)}` : ""}</b></p>` +
      body +
      (file ? `<p>Attached: ${esc(file.name || "attachment")}</p>` : "");

    // Only ever one of the caller's own tickets.
    const wanted = String(req.body?.ticket || "");
    const ticket = wanted ? mineNow.tickets.find((t) => t.name === wanted) : null;
    if (wanted && !ticket) return res.status(404).json({ error: "That ticket was not found. Open Help again." });

    let task = ticket?.name;
    if (ticket) {
      await rest(config, `/api/resource/Task/${encodeURIComponent(task)}`, {
        method: "PUT",
        body: {
          description: `${ticket.description || ""}<hr>${entry}`,
          ...(helpState(ticket.status) === "Resolved" ? { status: "Open" } : {}),
        },
      });
    } else {
      const parent = await ensureMain(config, proj, employee, mineNow);
      const n = mineNow.tickets.reduce((m, t) => Math.max(m, t.n), 0) + 1;
      const made = await rest(config, "/api/resource/Task", {
        method: "POST",
        body: { subject: subjectOf(`#${n} · ${text || file.name || "Attachment"}`, employee), project: proj, parent_task: parent, status: "Open", description: entry },
      });
      task = made?.data?.name;
      if (!task) throw new Error("The ERP did not return the Task");
    }

    // A file that can't be stored must not lose the message (a retry would
    // make the ticket twice): the message goes, and the app says so.
    let stored = "";
    let warn = "";
    if (file) {
      stored = await storeFile(config, task, file).catch(() => "");
      if (!stored) warn = `${text ? "Your message was sent, but the" : "The"} file could not be attached. Send the file again.`;
    }
    await rest(config, "/api/resource/Comment", {
      method: "POST",
      body: {
        comment_type: "Comment",
        reference_doctype: "Task",
        reference_name: task,
        comment_by: `${APP_MARK} · ${employee}`,
        content: `${about ? `<p><b>About: ${esc(about)}</b></p>` : ""}${body}${stored ? `<p>Attached: ${esc(stored)}</p>` : body ? "" : "<p>The file could not be attached.</p>"}`,
      },
    });
    return res.status(200).json({ ...(await chat(config, await findTasks(config, proj, employee))), ...(warn ? { warn } : {}) });
  } catch (e) {
    console.warn(`[doctor-help] ${String(e?.message ?? e).slice(0, 200)}`);
    return res.status(e?.status || 502).json({ error: e?.status ? e.message : "Couldn't reach the ERP. Try again." });
  }
}
