// pages/api/doctors/help.js
//
// POST { action: "get" }
// POST { action: "send", doctor, code, text, file?: { name, type, data(base64) } }
//      Authorization: the signed-in person's own ERP token ("token key:secret")
//
// The doctor card's Help (the user, 16 Dec 2026): ONE ERP Task per BE in the
// "Doctor Help" project.
//   - The first message creates the Task; every later message is added to the
//     same Task's description and re-opens it (status Open).
//   - Each message is also kept as a Comment on the Task, carrying the doctor's
//     name and code, so the app can show the conversation. Comments the team
//     writes in the ERP are their replies.
//   - Status as the app shows it: Open -> "Open", Working -> "In progress",
//     Completed -> "Resolved" (Pending Review counts as In progress, Cancelled
//     as Resolved).
// It runs with the deployment's ERP key, so a BE needs no Task rights, but only
// for a caller whose own ERP sign-in checks out, and only ever on that caller's
// own Task.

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

async function findTask(config, proj, employee) {
  const j = await rest(config, "/api/resource/Task", {
    query: {
      filters: [["project", "=", proj], ["subject", "like", `%[${employee}]%`]],
      fields: ["name", "status", "description", "modified"],
      order_by: "creation asc",
      limit_page_length: 1,
    },
  });
  return j?.data?.[0] ?? null;
}

async function readComments(config, task) {
  const j = await rest(config, "/api/resource/Comment", {
    query: {
      filters: [["reference_doctype", "=", "Task"], ["reference_name", "=", task], ["comment_type", "=", "Comment"]],
      fields: ["name", "content", "comment_by", "creation"],
      order_by: "creation asc",
      limit_page_length: 500,
    },
  });
  return (j?.data ?? []).map((c) => {
    const mine = String(c.comment_by || "").startsWith(APP_MARK);
    const raw = String(c.content || "");
    // The app's own messages: <p data-doctor>Dr X · DR-1</p><p>text</p>[<p>📎 file</p>]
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
    return { id: c.name, mine, by: mine ? "You" : String(c.comment_by || "Support team"), doctor, file, text: plain(text), at: c.creation };
  });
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
    let task = await findTask(config, proj, employee);

    if (action === "get") {
      if (!task) return res.status(200).json({ task: null, state: null, messages: [] });
      return res.status(200).json({ task: task.name, state: helpState(task.status), messages: await readComments(config, task.name) });
    }
    if (action !== "send") return res.status(400).json({ error: "Unknown action" });

    const doctor = String(req.body?.doctor || "").trim().slice(0, 140);
    const code = String(req.body?.code || "").trim().slice(0, 40);
    const text = String(req.body?.text || "").trim().slice(0, 4000);
    if (!text) return res.status(400).json({ error: "Type what the problem is." });
    const about = [doctor, code].filter(Boolean).join(" · ");
    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const fileName = req.body?.file?.data ? String(req.body.file.name || "attachment") : "";
    const entry =
      `<p><b>${esc(when)}${about ? ` · ${esc(about)}` : ""}</b></p>` +
      `<p>${esc(text).replace(/\n/g, "<br>")}</p>` +
      (fileName ? `<p>Attached: ${esc(fileName)}</p>` : "");

    if (!task) {
      const emp = await rest(config, `/api/resource/Employee/${encodeURIComponent(employee)}`).catch(() => null);
      const who = String(emp?.data?.employee_name || "").trim();
      const made = await rest(config, "/api/resource/Task", {
        method: "POST",
        body: { subject: `Doctor help · ${who || employee} [${employee}]`.slice(0, 140), project: proj, status: "Open", description: entry },
      });
      task = made?.data;
    } else {
      // A new message adds to the description and re-opens the Task.
      await rest(config, `/api/resource/Task/${encodeURIComponent(task.name)}`, {
        method: "PUT",
        body: { description: `${task.description || ""}<hr>${entry}`, status: "Open" },
      });
    }
    if (!task?.name) throw new Error("The ERP did not return the Task");

    const stored = req.body?.file?.data ? await storeFile(config, task.name, req.body.file) : "";
    await rest(config, "/api/resource/Comment", {
      method: "POST",
      body: {
        comment_type: "Comment",
        reference_doctype: "Task",
        reference_name: task.name,
        comment_by: `${APP_MARK} · ${employee}`,
        content: `${about ? `<p><b>About: ${esc(about)}</b></p>` : ""}<p>${esc(text).replace(/\n/g, "<br>")}</p>${stored ? `<p>Attached: ${esc(stored)}</p>` : ""}`,
      },
    });
    return res.status(200).json({ task: task.name, state: "Open", messages: await readComments(config, task.name) });
  } catch (e) {
    console.warn(`[doctor-help] ${String(e?.message ?? e).slice(0, 200)}`);
    return res.status(e?.status || 502).json({ error: e?.status ? e.message : "Couldn't reach the ERP. Try again." });
  }
}
