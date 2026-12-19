// pages/api/survey/ai-job.js
//
// 29 Nov 2026 · the AI check of a survey file as a job (lib/surveyAiJob.js):
//
//   POST multipart  action=start, response, question, file_url, file_name, text?, page*
//                   x-erp-endpoint / x-erp-token (the rep)   -> { job } | { skipped }
//        the file was just uploaded by the rep as a temporary copy; a PDF comes with its text (or its page pictures)
//   POST multipart  action=upload, file  (the rep)             -> { file_url, file_name, file_size, file_doc }
//        a second way for a photo whose upload to the ERP hangs on the phone: kept in the ERP as the rep, as upload_file does
//   POST json       { action: "run", job }  (the rep)          -> { done | busy | retry | failed }
//        the phone keeps this call open while the form is open — that is what keeps the check going
//   POST form/json  { action: "pending", erp }                 -> { ran, … }
//        the ERP's every-minute tick: one job waiting or stalled is run (no data comes back; nothing else is done)
//   POST json       { action: "dups", job, jobs?, sent?, file_url? }  (the rep)  -> { dup?, twin? }
//        a prescription photo looked at again: just before it is sent, and against the others waiting on the phone
//   POST json       { action: "prints", campaign }  (the rep)  -> { sent, with_print }
//        after a send: the prescriptions sent get their fingerprint
//   GET  ?job=…     (the rep)                                  -> { status, parts_done, parts_total, elapsed, result? }

import { allowedErpHosts } from "../../../lib/erpServer";
import { fileReaderOn } from "../../../lib/fileReader";
import { dupsOf, fillPrints, getJob, runJob, runPending, serviceFor, startJob, statusOf, tokenHeader, uploadAs } from "../../../lib/surveyAiJob";

export const config = { api: { bodyParser: false }, maxDuration: 300 };
const MAX = 40 * 1024 * 1024;

async function rawBody(req) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX) throw Object.assign(new Error("Too big."), { status: 413 });
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

function originOf(v) {
  try {
    const url = new URL(String(v || ""));
    if (!allowedErpHosts().has(url.host.toLowerCase())) return null;
    return url.origin;
  } catch {
    return null;
  }
}

async function whoIs(origin, userErp) {
  const r = await fetch(`${origin}/api/method/frappe.auth.get_logged_user`, { headers: { Authorization: tokenHeader(userErp), Accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(20000) });
  const user = (await r.json().catch(() => ({}))).message;
  if (!r.ok || !user || user === "Guest") throw Object.assign(new Error("Sign in again."), { status: 401 });
  return user;
}

export default async function handler(req, res) {
  const type = String(req.headers["content-type"] || "");
  try {
    /* the rep asks where the check is */
    if (req.method === "GET") {
      const origin = originOf(req.headers["x-erp-endpoint"]);
      const userErp = String(req.headers["x-erp-token"] || "").trim();
      if (!origin || !userErp) return res.status(400).json({ error: "Sign in again." });
      const user = await whoIs(origin, userErp);
      const svc = await serviceFor(origin);
      if (!svc.auth) return res.status(503).json({ error: "The AI check isn't set up for this ERP." });
      let job = null;
      try {
        job = await getJob(origin, svc.auth, String(req.query.job || ""));
      } catch (e) {
        if (e && e.status === 404) return res.status(404).json({ error: "No such check." });
        return res.status(503).json({ error: "The ERP didn't answer. Try again." });
      }
      if (!job || job.user !== user) return res.status(404).json({ error: "No such check." });
      return res.status(200).json(statusOf(job));
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed." });
    }

    const raw = await rawBody(req);
    let form = null;
    let body = {};
    if (/^multipart\/form-data/i.test(type)) form = await new Request("http://local/", { method: "POST", headers: { "content-type": type }, body: raw }).formData();
    else if (/application\/x-www-form-urlencoded/i.test(type)) body = Object.fromEntries(new URLSearchParams(raw.toString("utf8")));
    else body = JSON.parse(raw.toString("utf8") || "{}");
    const action = String(form ? form.get("action") : body.action || "");

    /* the ERP's tick: run one job waiting or stalled */
    if (action === "pending") {
      const origin = originOf(body.erp || (form && form.get("erp")));
      if (!origin) return res.status(400).json({ error: "That ERP is not one this app talks to." });
      const svc = await serviceFor(origin);
      if (!svc.auth) return res.status(503).json({ error: "No service account for this ERP." });
      return res.status(200).json(await runPending(origin, svc.auth));
    }

    const origin = originOf(req.headers["x-erp-endpoint"]);
    const userErp = String(req.headers["x-erp-token"] || "").trim();
    if (!origin || !userErp) return res.status(400).json({ error: "Sign in again." });
    if (action === "upload" && form) {
      const file = form.get("file");
      if (!file || typeof file.arrayBuffer !== "function" || !file.size) return res.status(400).json({ error: "No file." });
      await whoIs(origin, userErp);
      return res.status(200).json(await uploadAs(origin, tokenHeader(userErp), file));
    }
    if (!fileReaderOn()) return res.status(200).json({ skipped: "reader off" });
    const user = await whoIs(origin, userErp);
    const svc = await serviceFor(origin);
    if (!svc.auth) return res.status(200).json({ skipped: "no working service account for this ERP" });

    if (action === "start" && form) {
      const fileUrl = String(form.get("file_url") || "").slice(0, 500);
      const response = String(form.get("response") || "").slice(0, 140);
      const question = String(form.get("question") || "").slice(0, 140);
      if (!response || !question || !/^\/private\/files\//.test(fileUrl)) return res.status(400).json({ error: "Missing response, question or file." });
      const text = typeof form.get("text") === "string" ? form.get("text") : "";
      const pages = form.getAll("page").filter((p) => p && typeof p.arrayBuffer === "function");
      return res.status(200).json(await startJob(origin, svc.auth, { response, question, fileUrl, fileName: String(form.get("file_name") || ""), fileDoc: String(form.get("file_doc") || ""), again: form.get("again") === "1", user, text, pages, userAuth: tokenHeader(userErp) }));
    }
    if (action === "run") {
      const job = await getJob(origin, svc.auth, String(body.job || "")).catch(() => null);
      if (!job || job.user !== user) return res.status(404).json({ error: "No such check." });
      return res.status(200).json(await runJob(origin, svc.auth, job.name));
    }
    if (action === "dups") {
      const job = await getJob(origin, svc.auth, String(body.job || "")).catch(() => null);
      if (!job || job.user !== user) return res.status(404).json({ error: "No such check." });
      const fileUrl = /^\/private\/files\//.test(String(body.file_url || "")) ? String(body.file_url).slice(0, 500) : "";
      const jobs = Array.isArray(body.jobs) ? body.jobs.map((j) => String(j).slice(0, 140)).filter(Boolean) : [];
      return res.status(200).json(await dupsOf(origin, svc.auth, job, { sent: Boolean(body.sent), jobs, fileUrl, userAuth: tokenHeader(userErp) }));
    }
    if (action === "prints") {
      const campaign = String(body.campaign || "").slice(0, 140);
      if (!campaign) return res.status(400).json({ error: "Missing campaign." });
      return res.status(200).json(await fillPrints(origin, svc.auth, { campaign, user }));
    }
    return res.status(400).json({ error: "Unknown action." });
  } catch (e) {
    return res.status(e.status || 500).json({ error: String(e?.message || e).slice(0, 300) });
  }
}
