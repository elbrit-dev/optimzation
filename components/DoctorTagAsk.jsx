/**
 * DoctorTagAsk -- the Select menu's two manager actions, Tag and Ask to plan,
 * and what happens to a tag afterwards.
 *
 * Tags live in ERP's "Doctor Tag" doctype, one record per doctor + tag, so
 * every manager and BE sees the same tags on any device. If this ERP has no
 * "Doctor Tag" yet, they fall back to this device (localStorage), as before.
 *
 *   Tag          tick tags for the picked doctors (Urgent, You join, Collect
 *                POB, or your own tag with its colour).
 *   Ask to plan  groups the picked doctors by their BE, a "plan by" date and
 *                a note; the doctors get the "Asked to plan" tag.
 *
 * A tag's life:  Open -> (BE: Mark done) To confirm -> (tagger: Confirm) Done
 *                (tagger: Reopen) back to Open; (tagger: Remove) Removed.
 * It also closes by itself (Done, no confirm) when ERP shows the work was
 * done after it was tagged -- checked each time the doctor page loads:
 *   Asked to plan  a Doctor Visit plan for the doctor created after the ask
 *   Collect POB    a POB (Quotation) for the doctor booked after the tag
 *   You join       a visit to the doctor with the tagger in it
 *   Urgent         any visit to the doctor
 * Open and To confirm tags show on the card; Done and Removed don't.
 */
import React, { useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { gql, makeConn } from "./features/support-report/data/erpClient";
import { SelectionStyles } from "./DoctorInactivate";

const KEY = "elbrit-doctor-tags-v1";
const DOCTYPE = "Doctor Tag";
export const BUILT_IN_TAGS = Object.freeze([
  { key: "urgent", label: "Urgent", color: "#d92d20" },
  { key: "join", label: "You join", color: "#7a5af8" },
  { key: "pob", label: "Collect POB", color: "#039855" },
]);
export const ASKED_TAG = Object.freeze({ key: "asked", label: "Asked to plan", color: "#1a4fd6" });
const COLORS = ["#d92d20", "#f79009", "#039855", "#1a4fd6", "#7a5af8", "#667085"];
const LIVE = ["Open", "To confirm"];
const RULE = {
  asked: "Closes by itself when a visit to this doctor is planned after the ask.",
  pob: "Closes by itself when a POB for this doctor is booked after it was tagged.",
  join: "Closes by itself when this doctor is visited with the person who tagged it.",
  urgent: "Closes by itself when this doctor is visited after it was tagged.",
};
const REASON = { asked: "Visit planned", pob: "POB booked", join: "Joint visit", urgent: "Visited" };

/* ------------------------------------------------------------ the store */

/**
 * state.recs: every tag record this page knows, ERP's shape:
 *   { name, doctor, doctor_name, tag, tag_label, tag_color, status,
 *     tagged_by, tagged_by_name, tagged_by_employee, tagged_on,
 *     be_seat, be_name, plan_by, note, marked_by, marked_by_name, marked_on,
 *     closed_by, closed_on, close_reason, evidence }
 * mode: "erp" (ERP has the doctype) | "device" (it doesn't, or no login yet)
 *   | "offline" (ERP couldn't be read: this device's copy is shown, read-only,
 *   so a failed load never overwrites it).
 */
const EMPTY = Object.freeze({ mode: "device", status: "idle", recs: [], custom: [], open: null, error: "" });
let state = EMPTY;
let ctx = null; // { conn, me: { email, name, seat, employee }, ready: Promise }
const listeners = new Set();
const emit = (next) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snap = () => state;
const serverSnap = () => EMPTY;

/** The tag store, kept up to date. */
export function useTagStore() {
  return useSyncExternalStore(subscribe, snap, serverSnap);
}

const nowErp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const localId = () => `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/* -- device fallback (the old store), kept as records too */
function readDevice() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (Array.isArray(raw?.recs)) return { recs: raw.recs, custom: raw.custom ?? [] };
    // The first version kept { by: { code: [keys] }, asks, custom }.
    if (raw && typeof raw === "object") {
      const recs = [];
      Object.entries(raw.by ?? {}).forEach(([code, keys]) =>
        (keys ?? []).forEach((k) => {
          const a = k === "asked" ? raw.asks?.[code] : null;
          recs.push({ name: localId(), doctor: code, tag: k, status: "Open", plan_by: a?.by ?? "", note: a?.note ?? "", be_seat: a?.seat ?? "", be_name: a?.be ?? "" });
        }),
      );
      return { recs, custom: raw.custom ?? [] };
    }
  } catch {
    /* unreadable: start empty */
  }
  return { recs: [], custom: [] };
}
function writeDevice() {
  if (state.mode !== "device") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ recs: state.recs, custom: state.custom }));
  } catch {
    /* storage full or blocked: keep it for this visit */
  }
}

/* -- ERP */
const FIELDS = [
  "name", "doctor", "doctor_name", "tag", "tag_label", "tag_color", "status",
  "tagged_by", "tagged_by_name", "tagged_by_employee", "tagged_on",
  "be_seat", "be_name", "plan_by", "note", "marked_by", "marked_by_name", "marked_on",
  "closed_by", "closed_on", "close_reason", "evidence",
];
class TagError extends Error {}
async function erp(path, init) {
  const { conn } = ctx;
  let res;
  try {
    res = await fetch(conn.origin + path, {
      ...init,
      headers: { Accept: "application/json", Authorization: conn.authToken, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch {
    throw new TagError("Couldn't reach ERP. Check the internet and try again.");
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty or HTML */
  }
  if (!res.ok) {
    const e = new TagError(
      res.status === 403 ? "ERP doesn't let your login change tags yet. Ask the ERP team to allow it." : `ERP couldn't save the tag (error ${res.status}).`,
    );
    e.status = res.status;
    e.missing = res.status === 404 || /DoesNotExist/i.test(String(json?.exc_type ?? json?.exception ?? ""));
    throw e;
  }
  return json?.data;
}
const listUrl = (filters) =>
  `/api/resource/${encodeURIComponent(DOCTYPE)}?fields=${encodeURIComponent(JSON.stringify(FIELDS))}` +
  `&filters=${encodeURIComponent(JSON.stringify(filters))}&limit_page_length=0&order_by=${encodeURIComponent("creation desc")}`;

/**
 * Point the store at this page's ERP and reader, and read the tags: every Open
 * and To confirm one, plus those closed in the last 7 days (the Done tab).
 * `me`: { email, name, seat, employee }. Safe to call on every render.
 */
export function startTags({ erpUrl, authToken, me }) {
  if (typeof window === "undefined" || !erpUrl || !authToken || !me) return;
  const key = `${erpUrl}|${authToken}|${me.email}|${me.seat}`;
  if (ctx?.key === key) {
    // Same reader: only the employee id may have come in late (team loaded).
    if (me.employee && !ctx.me.employee) ctx.me = { ...ctx.me, employee: me.employee };
    return;
  }
  let conn;
  try {
    conn = makeConn({ url: erpUrl, token: authToken });
  } catch {
    return;
  }
  ctx = { key, conn, me };
  emit({ ...EMPTY, status: "loading" });
  const weekAgo = nowErp(new Date(Date.now() - 7 * 86400000));
  ctx.ready = Promise.all([erp(listUrl([["status", "in", LIVE]])), erp(listUrl([["status", "=", "Done"], ["closed_on", ">=", weekAgo]]))])
    .then(([live, done]) => {
      if (ctx?.key !== key) return;
      const recs = [...(live ?? []), ...(done ?? [])];
      emit({ ...EMPTY, mode: "erp", status: "ready", recs, custom: customOf(recs) });
      autoClose(recs.filter((r) => LIVE.includes(r.status) && REASON[r.tag]));
    })
    .catch((e) => {
      if (ctx?.key !== key) return;
      // No "Doctor Tag" in this ERP: this device keeps the tags. Any other
      // failure (no internet, ERP down): show this device's copy, read-only.
      const dev = readDevice();
      emit({ ...EMPTY, mode: e?.missing ? "device" : "offline", status: "ready", recs: dev.recs, custom: dev.custom, error: e?.missing ? "" : "Couldn't reach ERP, showing the tags saved on this device. Reload to try again." });
    });
}

/** Writes wait for the first load, so nothing typed meanwhile is wiped by it. */
async function ready() {
  if (state.status === "loading" && ctx?.ready) await ctx.ready.catch(() => {});
  if (state.mode === "offline") throw new TagError(state.error || "Couldn't reach ERP. Reload to try again.");
}

/** Who saves the tag: the login's email, else its employee id, else its seat. */
const ownerId = (me) => me?.email || me?.employee || me?.seat || "";

function customOf(recs) {
  const m = new Map();
  recs.forEach((r) => {
    if (r.tag && !BUILT_IN_TAGS.some((t) => t.key === r.tag) && r.tag !== ASKED_TAG.key && !m.has(r.tag)) {
      m.set(r.tag, { key: r.tag, label: r.tag_label || r.tag, color: r.tag_color || COLORS[5] });
    }
  });
  return [...m.values()];
}

/** Swap saved records in: a local stand-in becomes its ERP record. */
function takeSaved(saved) {
  const fresh = new Map(saved.filter((x) => x.doc).map((x) => [x.local, x.doc]));
  if (!fresh.size) return;
  emit({ ...state, recs: state.recs.map((r) => fresh.get(r.name) ?? r) });
}

/**
 * Show the change at once, then write it. `write` returns [{ local, doc }]
 * for what it saved, or throws with `e.saved` set to what it saved before
 * failing. On failure only the records that were not saved go back, and only
 * if nothing else has changed them since (another Confirm a second later stays).
 */
async function change(list, write) {
  await ready();
  const prev = new Map(list.map((r) => [r.name, state.recs.find((x) => x.name === r.name) ?? null]));
  const byName = new Map(list.map((r) => [r.name, r]));
  const recs = state.recs.map((r) => byName.get(r.name) ?? r);
  list.forEach((r) => {
    if (!prev.get(r.name)) recs.unshift(r);
  });
  const found = customOf(recs);
  emit({ ...state, recs, custom: found.concat(state.custom.filter((c) => !found.some((x) => x.key === c.key))) });
  if (state.mode === "device") {
    writeDevice();
    return;
  }
  try {
    takeSaved((await write()) ?? []);
  } catch (e) {
    const saved = e?.saved ?? [];
    takeSaved(saved);
    const kept = new Set(saved.map((x) => x.local));
    const undo = list.filter((r) => !kept.has(r.name));
    emit({
      ...state,
      recs: state.recs
        .map((r) => {
          const mine = undo.find((u) => u.name === r.name);
          if (!mine || r !== mine) return r; // not ours, or changed since: leave it
          return prev.get(r.name) ?? null;
        })
        .filter(Boolean),
    });
    if (saved.length && undo.length) e.message = `${undo.length} of ${list.length} not saved: ${e.message} Try again to save just those.`;
    throw e;
  }
}

/** Run each write; on a failure report what was saved before it. */
async function each(items, fn) {
  const out = [];
  for (const it of items) {
    try {
      out.push(await fn(it));
    } catch (e) {
      e.saved = out;
      throw e;
    }
  }
  return out;
}
const put = (rec, fields) => erp(`/api/resource/${encodeURIComponent(DOCTYPE)}/${encodeURIComponent(rec.name)}`, { method: "PUT", body: JSON.stringify(fields) });

/* -- reading */

/** Every tag: built in, Asked to plan, then your own. */
export function allTags(s) {
  return [...BUILT_IN_TAGS, ASKED_TAG, ...(s?.custom ?? [])];
}
const tagInfo = (s, key) => allTags(s).find((t) => t.key === key);
const liveOf = (s, code) => (s?.recs ?? []).filter((r) => r.doctor === code && LIVE.includes(r.status));

/** A doctor's open tags (Open or To confirm), in allTags order, each with its record. */
export function tagsOf(s, code) {
  const live = liveOf(s, code);
  if (!live.length) return [];
  const out = [];
  allTags(s).forEach((t) => {
    const rec = live.find((r) => r.tag === t.key);
    if (rec) out.push({ ...t, label: rec.tag_label || t.label, color: rec.tag_color || t.color, rec, waiting: rec.status === "To confirm" });
  });
  return out;
}
/** How many doctors carry a tag (open or waiting). */
export function countTag(s, key) {
  return new Set((s?.recs ?? []).filter((r) => r.tag === key && LIVE.includes(r.status)).map((r) => r.doctor)).size;
}
/** Does a doctor carry any of these tags? */
export function hasAnyTag(s, code, keys) {
  return liveOf(s, code).some((r) => keys.includes(r.tag));
}
/** Tags marked done by a BE that wait for me (the tagger) to confirm. */
export function toConfirmCount(s) {
  return (s?.recs ?? []).filter((r) => r.status === "To confirm" && roleFor(r).tagger).length;
}
/** Who I am to this tag. */
export function roleFor(rec) {
  const me = ctx?.me;
  if (!me) return { tagger: false, be: false };
  const ids = [me.email, me.employee, me.seat].filter(Boolean);
  const tagger = Boolean(rec.tagged_by) && ids.includes(rec.tagged_by);
  // Only the doctor's own BE marks done. A tag with no BE on it is closed by
  // its tagger (Done), not by whoever opens it.
  const be = !tagger && Boolean(rec.be_seat) && rec.be_seat === me.seat;
  return { tagger, be };
}

/* -- writing */

function newRec(d, t, extra = {}) {
  const me = ctx?.me ?? {};
  return {
    name: localId(),
    doctor: d.code,
    doctor_name: d.name || d.code,
    tag: t.key,
    tag_label: t.label,
    tag_color: t.color,
    status: "Open",
    tagged_by: ownerId(me),
    tagged_by_name: me.name || "",
    tagged_by_employee: me.employee || "",
    tagged_on: nowErp(),
    be_seat: d.seat || "",
    be_name: d.be || "",
    ...extra,
  };
}
const forErp = (r) => {
  const doc = { ...r };
  delete doc.name;
  Object.keys(doc).forEach((k) => {
    if (doc[k] === "" || doc[k] == null) delete doc[k];
  });
  return doc;
};
async function insertAll(recs) {
  if (!recs.length) return [];
  // A retry after a half-saved batch: what ERP already holds is not sent again.
  let have = [];
  try {
    have =
      (await erp(listUrl([["doctor", "in", [...new Set(recs.map((r) => r.doctor))]], ["tag", "in", [...new Set(recs.map((r) => r.tag))]], ["status", "in", LIVE]]))) ?? [];
  } catch {
    have = [];
  }
  return each(recs, async (r) => {
    const there = have.find((h) => h.doctor === r.doctor && h.tag === r.tag);
    if (there) return { local: r.name, doc: there };
    const doc = await erp(`/api/resource/${encodeURIComponent(DOCTYPE)}`, { method: "POST", body: JSON.stringify(forErp(r)) });
    return { local: r.name, doc: doc ?? r };
  });
}
/** PUT each record; a saved one keeps what the screen shows. */
const putAll = (recs, fieldsOf) => each(recs, (r) => put(r, fieldsOf(r)).then(() => ({ local: r.name, doc: null })));
/** A write that saves fields on records already shown. */
const putOne = (rec, fields) => putAll([rec], () => fields);

/** Tick tags on or off for these doctors ([{ code, name, seat, be }]). */
async function applyTags(doctors, add, remove, s) {
  await ready();
  const me = ctx?.me ?? {};
  if (state.mode === "erp" && !ownerId(me)) throw new TagError("Can't tag: your login has no email or employee ID.");
  const adds = [];
  doctors.forEach((d) =>
    add.forEach((k) => {
      if (liveOf(state, d.code).some((r) => r.tag === k)) return;
      adds.push(newRec(d, tagInfo(s, k) ?? { key: k, label: k, color: COLORS[5] }));
    }),
  );
  const drops = state.recs
    .filter((r) => LIVE.includes(r.status) && remove.includes(r.tag) && doctors.some((d) => d.code === r.doctor))
    .map((r) => ({ ...r, status: "Removed", closed_by: ownerId(me), closed_on: nowErp(), close_reason: "Removed" }));
  await change([...adds, ...drops], async () => {
    const a = await putAll(drops, (r) => ({ status: "Removed", closed_by: r.closed_by || undefined, closed_on: r.closed_on, close_reason: "Removed" }));
    try {
      return a.concat(await insertAll(adds));
    } catch (e) {
      e.saved = a.concat(e.saved ?? []);
      throw e;
    }
  });
}
function addCustomTag(label, color) {
  const key = `c-${Date.now().toString(36)}`;
  emit({ ...state, custom: [...state.custom, { key, label, color }] });
  writeDevice();
  return key;
}
async function askPlan(items, by, note) {
  // An open ask for the same doctor is replaced by the new one.
  await ready();
  const me = ctx?.me ?? {};
  if (state.mode === "erp" && !ownerId(me)) throw new TagError("Can't ask: your login has no email or employee ID.");
  const old = state.recs
    .filter((r) => r.tag === ASKED_TAG.key && LIVE.includes(r.status) && items.some((x) => x.code === r.doctor))
    .map((r) => ({ ...r, status: "Removed", closed_by: ownerId(me), closed_on: nowErp(), close_reason: "Removed" }));
  const adds = items.map((x) => newRec({ code: x.code, name: x.name, seat: x.seat, be: x.be }, ASKED_TAG, { plan_by: by, note }));
  await change([...old, ...adds], async () => {
    const a = await putAll(old, (r) => ({ status: "Removed", closed_on: r.closed_on, close_reason: "Removed" }));
    try {
      return a.concat(await insertAll(adds));
    } catch (e) {
      e.saved = a.concat(e.saved ?? []);
      throw e;
    }
  });
}

/** BE: "Mark done" -> To confirm. */
export function markDone(rec) {
  const me = ctx?.me ?? {};
  const f = { status: "To confirm", marked_by: ownerId(me), marked_by_name: me.name || "", marked_on: nowErp() };
  return change([{ ...rec, ...f }], () => putOne(rec, f));
}
/** BE: take back a "Mark done". */
export function undoMark(rec) {
  const f = { status: "Open", marked_by: "", marked_by_name: "", marked_on: "" };
  return change([{ ...rec, ...f }], () => putOne(rec, { ...f, marked_by: null, marked_on: null }));
}
/** Tagger: Confirm (or Done straight away on an Open tag). */
export function confirmDone(rec) {
  const me = ctx?.me ?? {};
  const f = { status: "Done", closed_by: ownerId(me), closed_on: nowErp(), close_reason: "Confirmed" };
  return change([{ ...rec, ...f }], () => putOne(rec, f));
}
/** Tagger: Reopen a To confirm (or Done) tag. */
export function reopen(rec) {
  const f = { status: "Open", marked_by: "", marked_by_name: "", marked_on: "", closed_by: "", closed_on: "", close_reason: "", evidence: "" };
  return change([{ ...rec, ...f }], () =>
    putOne(rec, { status: "Open", marked_by: null, marked_by_name: "", marked_on: null, closed_by: null, closed_on: null, close_reason: "", evidence: "" }),
  );
}
/** Tagger: remove the tag. */
export function removeTag(rec) {
  const me = ctx?.me ?? {};
  const f = { status: "Removed", closed_by: ownerId(me), closed_on: nowErp(), close_reason: "Removed" };
  return change([{ ...rec, ...f }], () => putOne(rec, f));
}

/* -- closing by itself */

const VISITS_Q = `query TagVisits($f: [DBFilterInput], $first: Int) {
  Events(filter: $f, first: $first) { edges { node {
    name creation starts_on status custom_doctor__name
    event_participants { reference_doctype__name reference_docname__name attending custom_visit_time }
  } } }
}`;
const POBS_Q = `query TagPobs($f: [DBFilterInput], $first: Int) {
  Quotations(filter: $f, first: $first) { edges { node { name creation grand_total custom_doctorvisit__name } } }
}`;
const attended = (p) => {
  if (String(p?.reference_doctype__name ?? "") !== "Employee") return false;
  const a = String(p.attending ?? "").toLowerCase();
  return a === "yes" || a === "1" || Boolean(p.custom_visit_time);
};
const madeVisit = (ev) => String(ev?.status ?? "").trim().toLowerCase() === "completed" || (ev?.event_participants ?? []).some(attended);

async function autoClose(open) {
  if (!open.length || !ctx) return;
  const { conn } = ctx;
  const codes = [...new Set(open.map((r) => r.doctor))];
  const since = open.map((r) => String(r.tagged_on || "")).filter(Boolean).sort()[0] || nowErp(new Date(Date.now() - 90 * 86400000));
  const sinceDay = since.slice(0, 10);
  let events = [];
  let pobs = [];
  try {
    const IN = (fieldname, values) => ({ fieldname, operator: "IN", values });
    const [ev, pq] = await Promise.all([
      open.some((r) => r.tag !== "pob")
        ? gql(conn, VISITS_Q, { f: [IN("custom_doctor", codes), { fieldname: "event_category", operator: "EQ", value: "Doctor Visit plan" }, { fieldname: "creation", operator: "GTE", value: since }], first: 5000 })
        : null,
      open.some((r) => r.tag === "pob")
        ? gql(conn, POBS_Q, { f: [IN("custom_doctorvisit", codes), { fieldname: "transaction_date", operator: "GTE", value: sinceDay }], first: 5000 }).catch(() => null)
        : null,
    ]);
    events = (ev?.Events?.edges ?? []).map((e) => e.node);
    pobs = (pq?.Quotations?.edges ?? []).map((e) => e.node);
  } catch {
    return; // try again next time the page loads
  }
  const closes = [];
  open.forEach((r) => {
    const at = String(r.tagged_on || "");
    const day = at.slice(0, 10);
    const mine = events.filter((e) => e.custom_doctor__name === r.doctor);
    let hit = null;
    if (r.tag === "asked") hit = mine.find((e) => String(e.creation || "") >= at);
    else if (r.tag === "urgent") hit = mine.find((e) => madeVisit(e) && String(e.starts_on || "").slice(0, 10) >= day);
    else if (r.tag === "join")
      hit = mine.find(
        (e) =>
          madeVisit(e) &&
          String(e.starts_on || "").slice(0, 10) >= day &&
          Boolean(r.tagged_by_employee) &&
          (e.event_participants ?? []).some((p) => attended(p) && p.reference_docname__name === r.tagged_by_employee),
      );
    else if (r.tag === "pob") hit = pobs.find((q) => q.custom_doctorvisit__name === r.doctor && Number(q.grand_total) > 0 && String(q.creation || "") >= at);
    if (hit) closes.push({ rec: r, f: { status: "Done", closed_on: nowErp(), close_reason: REASON[r.tag], evidence: hit.name } });
  });
  for (const c of closes) {
    try {
      await change([{ ...c.rec, ...c.f, closed_by: ctx?.me?.email || "" }], () => put(c.rec, c.f).then(() => null));
    } catch {
      /* left open; the next load tries again */
    }
  }
}

/** Open the tag's sheet (the card's chips call this). */
export function openTag(rec) {
  emit({ ...state, open: rec?.name ?? null });
}

/* ------------------------------------------------------------ sheets */

const CSS = `
.dta-row{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;padding:0 2px;border:0;border-bottom:1px solid #f0f1f5;background:none;font:inherit;text-align:left;color:#1e2a5a;cursor:pointer}
.dta-box{flex:none;display:grid;place-items:center;width:20px;height:20px;border-radius:6px;border:1.5px solid #c4c9d4;background:#fff;color:#fff}
.dta-row[aria-checked="true"] .dta-box,.dta-row[aria-checked="mixed"] .dta-box{border-color:#1e2a5a;background:#1e2a5a}
.dta-dot{flex:none;width:9px;height:9px;border-radius:50%}
.dta-lbl{flex:1;min-width:0;font-size:14px;font-weight:600}
.dta-n{font-size:12px;color:#6a7282;font-variant-numeric:tabular-nums}
.dta-new{display:flex;flex-direction:column;gap:8px;margin:12px 0 0;padding:10px;border:1px dashed #d0d5dd;border-radius:12px}
.dta-in{box-sizing:border-box;width:100%;height:40px;padding:0 12px;border:1px solid #d0d5dd;border-radius:10px;font:inherit;font-size:15px;color:#1e2a5a;outline:none}
.dta-in:focus{border-color:#1e2a5a}
.dta-ta{height:72px;padding:8px 12px;resize:none}
.dta-colors{display:flex;gap:8px;align-items:center}
.dta-c{width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #d0d5dd;cursor:pointer;padding:0}
.dta-c[aria-pressed="true"]{box-shadow:0 0 0 2px #1e2a5a}
.dta-link{align-self:flex-start;padding:4px 0;border:0;background:none;font:inherit;font-size:13px;font-weight:700;color:#1a4fd6;cursor:pointer}
.dta-link:disabled{color:#98a2b3;cursor:default}
.dta-foot{display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-top:14px}
.dta-btn{height:44px;border-radius:12px;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.dta-ghost{border:1px solid #d0d5dd;background:#fff;color:#1e2a5a}
.dta-main{border:0;background:#1e2a5a;color:#fff}
.dta-main:disabled{background:#f1f2f6;color:#98a2b3;cursor:default}
.dta-note{margin:10px 0 0;font-size:11.5px;line-height:1.4;color:#6a7282}
.dta-sec{margin:14px 0 6px;font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#6a7282}
.dta-be{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #f0f1f5}
.dta-av{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#eef0f4;color:#1e2a5a;font-size:11px;font-weight:700}
.dta-bt{flex:1;min-width:0;display:flex;flex-direction:column}
.dta-bt b{font-size:13.5px;color:#1e2a5a}
.dta-bt small{font-size:11.5px;color:#6a7282;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dta-chips{display:flex;gap:6px;flex-wrap:wrap}
.dta-chip{height:34px;padding:0 12px;border:1px solid #d0d5dd;border-radius:999px;background:#fff;font:inherit;font-size:13px;font-weight:600;color:#1e2a5a;cursor:pointer}
.dta-chip[aria-pressed="true"]{border-color:#1e2a5a;background:#1e2a5a;color:#fff}
.dta-tg{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:800;color:#1e2a5a;margin:2px 0 4px}
.dta-meta{margin:0;font-size:12.5px;line-height:1.5;color:#6a7282}
.dta-quote{margin:10px 0 0;padding:8px 10px;border:1px solid #eaecf0;border-radius:10px;background:#f9fafb;font-size:13px;color:#344054}
.dta-rule{margin:10px 0 0;padding:7px 10px;border-radius:10px;background:#f2f4f7;font-size:12px;line-height:1.45;color:#475467}
.dta-wait{margin:10px 0 0;font-size:12.5px;color:#b54708;font-weight:600}
.dta-tabs{display:flex;gap:6px;margin:4px 0 8px;flex-wrap:wrap}
.dta-rv{padding:9px 0;border-bottom:1px solid #f0f1f5}
.dta-rv b{font-size:13px;color:#1e2a5a}
.dta-rv small{display:block;margin:2px 0 6px;font-size:11.5px;color:#6a7282}
.dta-mini{display:flex;gap:6px}
.dta-mb{height:30px;padding:0 12px;border-radius:8px;border:1px solid #d0d5dd;background:#fff;font:inherit;font-size:12px;font-weight:700;color:#1e2a5a;cursor:pointer}
.dta-mb.on{border-color:#1e2a5a;background:#1e2a5a;color:#fff}
.dta-mb:disabled{opacity:.5;cursor:default}
`;

function Sheet({ title, sub, onClose, children, light }) {
  return (
    <div
      className={`dls-dim${light ? " dls-light" : ""}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <style href="elbrit-doctor-tagask" precedence="default">{CSS}</style>
      <div role="dialog" aria-modal="true" aria-label={title} className="dls-sheet" style={{ maxWidth: 520 }}>
        <span className="dls-grab" aria-hidden="true" />
        <h3 className="dls-h">{title}</h3>
        {sub ? <p className="dls-sub">{sub}</p> : null}
        {children}
      </div>
    </div>
  );
}

const Tick = ({ mixed }) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={mixed ? "M6 12h12" : "m5 12.5 4.5 4.5L19 7.5"} />
  </svg>
);

const names = (doctors) => {
  const first = doctors.slice(0, 3).map((d) => d.name || d.code);
  return doctors.length > 3 ? `${first.join(", ")} +${doctors.length - 3}` : first.join(", ");
};

/** Each doctor with its BE's seat and name (from the team), for the tag record. */
function withBe(doctors, team) {
  return doctors.map((d) => {
    const seat = (d.seats ?? []).find((x) => team?.isBe?.(x)) ?? (d.seats ?? [])[0] ?? "";
    return { code: d.code, name: d.name || d.code, seat, be: (seat && team?.nameOf?.(seat)) || "" };
  });
}

/** "Tag N doctors": tick tags on or off for every picked doctor. */
export function TagSheet({ doctors, team, onClose, flash, light }) {
  const s = useTagStore();
  const codes = useMemo(() => doctors.map((d) => d.code), [doctors]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const tags = allTags(s).filter((t) => t.key !== ASKED_TAG.key);
  // Where each tag stands now: on for all, some, or none of the picked doctors.
  const start = useMemo(() => {
    const m = {};
    tags.forEach((t) => {
      const n = codes.filter((c) => hasAnyTag(s, c, [t.key])).length;
      m[t.key] = n === 0 ? false : n === codes.length ? true : "mixed";
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pick, setPick] = useState(start);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [color, setColor] = useState(COLORS[3]);
  const n = doctors.length;
  const changed = Object.keys(pick).some((k) => pick[k] !== start[k]);

  const addNew = () => {
    const l = label.trim();
    if (!l) return;
    const key = addCustomTag(l, color);
    setPick((p) => ({ ...p, [key]: true }));
    setLabel("");
    setAdding(false);
  };
  const saveAll = () => {
    const add = Object.keys(pick).filter((k) => pick[k] === true && start[k] !== true);
    const remove = Object.keys(pick).filter((k) => pick[k] === false && start[k] !== false);
    setBusy(true);
    setErr("");
    applyTags(withBe(doctors, team), add, remove, s)
      .then(() => {
        flash?.(`Tags saved for ${n} ${n === 1 ? "doctor" : "doctors"}${state.mode === "device" ? " · on this device" : ""}`);
        onClose();
      })
      .catch((e) => {
        setBusy(false);
        setErr(e?.message || "Couldn't save the tags. Try again.");
      });
  };

  return (
    <Sheet title={`Tag ${n} ${n === 1 ? "doctor" : "doctors"}`} sub={names(doctors)} onClose={onClose} light={light}>
      <div role="group" aria-label="Tags">
        {tags.map((t) => {
          const v = pick[t.key] ?? false;
          return (
            <button
              key={t.key}
              type="button"
              role="checkbox"
              aria-checked={v === "mixed" ? "mixed" : v}
              onClick={() => setPick((p) => ({ ...p, [t.key]: p[t.key] === true ? false : true }))}
              className="dta-row"
            >
              <span className="dta-box">{v ? <Tick mixed={v === "mixed"} /> : null}</span>
              <span className="dta-dot" style={{ background: t.color }} />
              <span className="dta-lbl">{t.label}</span>
              <span className="dta-n">{countTag(s, t.key) || ""}</span>
            </button>
          );
        })}
      </div>
      {adding ? (
        <div className="dta-new">
          <input
            autoFocus
            className="dta-in"
            placeholder="Tag name, e.g. Meet this week"
            maxLength={30}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addNew();
            }}
          />
          <div className="dta-colors" role="group" aria-label="Tag colour">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className="dta-c" style={{ background: c }} />
            ))}
            <button type="button" onClick={addNew} disabled={!label.trim()} className="dta-link" style={{ marginLeft: "auto" }}>
              Add tag
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="dta-link" style={{ marginTop: 8 }}>
          + New tag
        </button>
      )}
      <div className="dta-foot">
        <button type="button" onClick={onClose} className="dta-btn dta-ghost">
          Cancel
        </button>
        <button type="button" onClick={saveAll} disabled={!changed || busy || s.status === "loading" || s.mode === "offline"} className="dta-btn dta-main">
          {s.status === "loading" ? "Loading tags…" : busy ? "Saving…" : "Save tags"}
        </button>
      </div>
      {err ? <p role="alert" className="dta-note" style={{ color: "#b42318" }}>{err}</p> : null}
      <p className="dta-note">
        {s.mode === "erp"
          ? "Saved in ERP: the doctor's BE sees the tag on the card and marks it done when the work is finished."
          : s.mode === "offline"
            ? s.error
            : "Saved on this device: this ERP has no “Doctor Tag” yet."}
      </p>
    </Sheet>
  );
}

const dayIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function endOfWeek(plus) {
  const d = new Date();
  const toSun = (7 - d.getDay()) % 7;
  d.setDate(d.getDate() + toSun + plus * 7);
  return dayIso(d);
}
const shortDay = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
};
const initials = (name) =>
  String(name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "?";

/** "Ask to plan": one ask per BE, a plan-by date and a note. */
export function AskSheet({ doctors, team, onClose, flash, light }) {
  const st = useTagStore();
  const groups = useMemo(() => {
    const m = new Map();
    doctors.forEach((d) => {
      const seat = (d.seats ?? []).find((x) => team?.isBe?.(x)) ?? (d.seats ?? [])[0] ?? "";
      const be = (seat && team?.nameOf?.(seat)) || "";
      const k = be || "\u0000";
      if (!m.has(k)) m.set(k, { be, seat, doctors: [] });
      m.get(k).doctors.push(d);
    });
    return [...m.values()].sort((a, b) => (a.be ? 0 : 1) - (b.be ? 0 : 1) || a.be.localeCompare(b.be));
  }, [doctors, team]);
  const [when, setWhen] = useState("this");
  const [date, setDate] = useState(endOfWeek(0));
  const [note, setNote] = useState("");
  const by = when === "this" ? endOfWeek(0) : when === "next" ? endOfWeek(1) : date;
  const bes = groups.filter((g) => g.be).length;
  const n = doctors.length;

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = () => {
    setBusy(true);
    setErr("");
    askPlan(
      groups.flatMap((g) => g.doctors.map((d) => ({ code: d.code, name: d.name || d.code, seat: g.seat, be: g.be }))),
      by,
      note.trim(),
    )
      .then(() => {
        flash?.(`Asked ${bes || 1} ${bes === 1 ? "BE" : "BEs"} to plan ${n} ${n === 1 ? "doctor" : "doctors"} by ${shortDay(by)}${state.mode === "device" ? " · on this device" : ""}`);
        onClose();
      })
      .catch((e) => {
        setBusy(false);
        setErr(e?.message || "Couldn't send the ask. Try again.");
      });
  };

  return (
    <Sheet title={`Ask to plan ${n} ${n === 1 ? "doctor" : "doctors"}`} sub="Each BE is asked to plan their own doctors. No visit is created." onClose={onClose} light={light}>
      <div className="dta-sec">Goes to</div>
      {groups.map((g) => (
        <div key={g.be || "none"} className="dta-be">
          <span className="dta-av" aria-hidden="true">{g.be ? initials(g.be) : "–"}</span>
          <span className="dta-bt">
            <b>
              {g.be || "No BE found"} · {g.doctors.length} {g.doctors.length === 1 ? "doctor" : "doctors"}
            </b>
            <small>{names(g.doctors)}</small>
          </span>
        </div>
      ))}
      <div className="dta-sec">Plan by</div>
      <div className="dta-chips" role="group" aria-label="Plan by">
        <button type="button" aria-pressed={when === "this"} onClick={() => setWhen("this")} className="dta-chip">
          This week
        </button>
        <button type="button" aria-pressed={when === "next"} onClick={() => setWhen("next")} className="dta-chip">
          Next week
        </button>
        <button type="button" aria-pressed={when === "date"} onClick={() => setWhen("date")} className="dta-chip">
          Pick a date
        </button>
      </div>
      {when === "date" ? (
        <input type="date" className="dta-in" style={{ marginTop: 8 }} min={dayIso(new Date())} value={date} onChange={(e) => setDate(e.target.value)} />
      ) : (
        <p className="dta-note" style={{ marginTop: 6 }}>By {shortDay(by)}</p>
      )}
      <div className="dta-sec">Note (optional)</div>
      <textarea className="dta-in dta-ta" placeholder="e.g. Collect POB, discuss the new product" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="dta-foot">
        <button type="button" onClick={onClose} className="dta-btn dta-ghost">
          Cancel
        </button>
        <button type="button" onClick={send} disabled={!by || busy || st.status === "loading" || st.mode === "offline"} className="dta-btn dta-main">
          {st.status === "loading" ? "Loading tags…" : busy ? "Sending…" : bes > 1 ? `Send to ${bes} BEs` : "Send ask"}
        </button>
      </div>
      {err ? <p role="alert" className="dta-note" style={{ color: "#b42318" }}>{err}</p> : null}
      <p className="dta-note">
        The doctors get the &ldquo;Asked to plan&rdquo; tag. It closes by itself once the BE plans a visit.
        {state.mode === "erp" ? "" : state.mode === "offline" ? ` ${state.error}` : " Saved on this device: this ERP has no “Doctor Tag” yet."}
      </p>
    </Sheet>
  );
}

/* ------------------------------------------------------- a tag's sheet */

const dayText = (erpTime) => {
  const d = new Date(String(erpTime || "").replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const firstName = (s) => String(s || "").trim().split(/\s+/)[0] || "";

/**
 * The sheet a card's tag chip opens (openTag): who tagged it, the note, what
 * closes it by itself, and the buttons for who you are to it --
 *   the doctor's BE   Mark done (Open) · Undo (To confirm)
 *   the tagger        Done / Remove (Open) · Confirm / Reopen (To confirm)
 * Render once on the page.
 */
export function TagInfoHost({ flash, light }) {
  const s = useTagStore();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const rec = s.open ? s.recs.find((r) => r.name === s.open) : null;
  if (!rec || typeof document === "undefined") return null;
  const t = allTags(s).find((x) => x.key === rec.tag);
  const label = rec.tag_label || t?.label || rec.tag;
  const color = rec.tag_color || t?.color || COLORS[5];
  const { tagger, be } = roleFor(rec);
  const waiting = rec.status === "To confirm";
  const close = () => {
    setErr("");
    setBusy("");
    openTag(null);
  };
  const run = (what, fn, said) => () => {
    setBusy(what);
    setErr("");
    fn(rec)
      .then(() => {
        flash?.(said);
        close();
      })
      .catch((e) => {
        setBusy("");
        setErr(e?.message || "Couldn't save it. Try again.");
      });
  };
  const who = rec.tagged_by_name || (tagger ? "you" : "a manager");
  let buttons;
  if (tagger && !waiting) {
    buttons = (
      <>
        <button type="button" className="dta-btn dta-ghost" disabled={!!busy} onClick={run("rm", removeTag, `${label} removed`)}>
          {busy === "rm" ? "Removing…" : "Remove tag"}
        </button>
        <button type="button" className="dta-btn dta-main" disabled={!!busy} onClick={run("ok", confirmDone, `${label} marked done`)}>
          {busy === "ok" ? "Saving…" : "Done"}
        </button>
      </>
    );
  } else if (tagger && waiting) {
    buttons = (
      <>
        <button type="button" className="dta-btn dta-ghost" disabled={!!busy} onClick={run("re", reopen, `${label} reopened`)}>
          {busy === "re" ? "Saving…" : "Reopen"}
        </button>
        <button type="button" className="dta-btn dta-main" disabled={!!busy} onClick={run("ok", confirmDone, `${label} confirmed done`)}>
          {busy === "ok" ? "Saving…" : "Confirm"}
        </button>
      </>
    );
  } else if (be && !waiting) {
    buttons = (
      <>
        <button type="button" className="dta-btn dta-ghost" onClick={close}>
          Close
        </button>
        <button type="button" className="dta-btn dta-main" disabled={!!busy} onClick={run("mk", markDone, `${label} marked done · waiting for ${firstName(rec.tagged_by_name) || "the manager"} to confirm`)}>
          {busy === "mk" ? "Saving…" : "Mark done"}
        </button>
      </>
    );
  } else if (be && waiting) {
    buttons = (
      <>
        <button type="button" className="dta-btn dta-ghost" disabled={!!busy} onClick={run("un", undoMark, `${label} is open again`)}>
          {busy === "un" ? "Saving…" : "Undo"}
        </button>
        <button type="button" className="dta-btn dta-main" onClick={close}>
          Close
        </button>
      </>
    );
  } else {
    buttons = (
      <>
        <span />
        <button type="button" className="dta-btn dta-main" onClick={close}>
          Close
        </button>
      </>
    );
  }
  return createPortal(
    <>
      <SelectionStyles />
      <Sheet title={label} onClose={close} light={light}>
        <div className="dta-tg">
          <span className="dta-dot" style={{ background: color }} aria-hidden="true" />
          {label}
          {waiting ? <span style={{ fontSize: 12, fontWeight: 700, color: "#b54708" }}>· to confirm</span> : null}
        </div>
        <p className="dta-meta">
          {rec.doctor_name || rec.doctor} · tagged by <b>{who}</b>
          {rec.tagged_on ? ` on ${dayText(rec.tagged_on)}` : ""}
          {rec.be_name ? ` · BE ${rec.be_name}` : ""}
          {rec.plan_by ? ` · plan by ${shortDay(rec.plan_by)}` : ""}
        </p>
        {rec.note ? <p className="dta-quote">&ldquo;{rec.note}&rdquo;</p> : null}
        {RULE[rec.tag] && !waiting ? <p className="dta-rule">{RULE[rec.tag]}</p> : null}
        {waiting ? (
          <p className="dta-wait">
            {rec.marked_by_name || "The BE"} marked it done{rec.marked_on ? ` on ${dayText(rec.marked_on)}` : ""}
            {tagger ? ". Confirm to close it, or reopen it." : ` · waiting for ${firstName(rec.tagged_by_name) || "the manager"} to confirm.`}
          </p>
        ) : null}
        {err ? <p role="alert" className="dta-note" style={{ color: "#b42318" }}>{err}</p> : null}
        <div className="dta-foot">{buttons}</div>
      </Sheet>
    </>,
    document.body,
  );
}

/**
 * The Tags panel's review: the tags you added that BEs have marked done (To
 * confirm, with Confirm / Reopen), your open ones, and those closed this week.
 * A BE sees the tags on their own doctors. Nothing when tags are device-only.
 */
export function TagReview({ flash }) {
  const s = useTagStore();
  const [tab, setTab] = useState("confirm");
  const [busy, setBusy] = useState("");
  if (s.mode !== "erp" || !ctx?.me) return null;
  const mine = s.recs.filter((r) => {
    const { tagger, be } = roleFor(r);
    return tagger || be;
  });
  const lists = {
    confirm: mine.filter((r) => r.status === "To confirm"),
    open: mine.filter((r) => r.status === "Open"),
    done: mine.filter((r) => r.status === "Done"),
  };
  if (!mine.length) return null;
  const go = (r, fn, said) => {
    setBusy(r.name);
    fn(r)
      .then(() => flash?.(said))
      .catch((e) => flash?.(e?.message || "Couldn't save it. Try again.", "error"))
      .finally(() => setBusy(""));
  };
  const nameOf = (r) => r.tag_label || allTags(s).find((x) => x.key === r.tag)?.label || r.tag;
  const rows = lists[tab];
  return (
    <div style={{ margin: "4px 4px 10px", paddingBottom: 6, borderBottom: "1px solid #eaecf0" }}>
      <style href="elbrit-doctor-tagask" precedence="default">{CSS}</style>
      <div className="dta-tabs" role="group" aria-label="Tag status">
        {[
          ["confirm", "To confirm"],
          ["open", "Open"],
          ["done", "Done this week"],
        ].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className="dta-chip" style={{ height: 30, fontSize: 12 }}>
            {l} {lists[k].length}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="dta-note" style={{ margin: "4px 0 6px" }}>
          {tab === "confirm" ? "Nothing waiting for you to confirm." : tab === "open" ? "No open tags." : "No tags closed this week."}
        </p>
      ) : (
        rows.slice(0, 40).map((r) => {
          const { tagger } = roleFor(r);
          return (
            <div key={r.name} className="dta-rv">
              <b>{nameOf(r)}</b> · {r.doctor_name || r.doctor}
              <small>
                {r.status === "To confirm"
                  ? `${r.marked_by_name || "The BE"} marked done ${dayText(r.marked_on)}`
                  : r.status === "Done"
                    ? `${r.close_reason || "Done"} · ${dayText(r.closed_on)}${r.close_reason && r.close_reason !== "Confirmed" ? " · auto" : ""}`
                    : `Tagged ${dayText(r.tagged_on)}${r.be_name ? ` · BE ${r.be_name}` : ""}`}
              </small>
              {r.status === "To confirm" && tagger ? (
                <div className="dta-mini">
                  <button type="button" className="dta-mb" disabled={busy === r.name} onClick={() => go(r, reopen, `${nameOf(r)} reopened`)}>
                    Reopen
                  </button>
                  <button type="button" className="dta-mb on" disabled={busy === r.name} onClick={() => go(r, confirmDone, `${nameOf(r)} confirmed done`)}>
                    Confirm
                  </button>
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}
