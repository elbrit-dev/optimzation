/* THE TEAM VIEW'S NUMBERS — survey_team's answer in the shapes the view reads (setModel), and every figure worked out
 * from them (statsOf: a person or their whole branch; statsFor: any set of reps, as an HQ). Moved out of TeamView.jsx
 * on 15 Dec 2026, unchanged; the screen is TeamBoard.jsx. */

import { toneFill } from "@/design-system";
import { rxIso } from "./rx";

export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const toneOf = (p) => (p >= 80 ? "success" : p >= 40 ? "brand" : "danger");
export const pctText = (p) =>
  p >= 80 ? "text-success" : p >= 40 ? "text-heading" : "text-danger-text";
/* ---------- the model: survey_team's answer, in the shapes the view reads (setModel) ---------- */
export const CST = {
  live: ["Live", "success"],
  closing: ["Closing soon", "warning"],
  closed: ["Closed", "neutral"],
};
export const dueText = (x) =>
  x.left == null
    ? "No due date"
    : x.left < 0
      ? `Closed ${x.due}`
      : x.left === 0
        ? "Due today"
        : `${x.left} ${x.left === 1 ? "day" : "days"} left · ${x.due}`;
export const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
/* a day as a number (days since 1970, the ERP's own calendar date) */
export const dayOf = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : null;
};
export const todayNum = () => {
  const d = new Date();
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5,
  );
};
export const dateOf = (n) => new Date(n * 864e5);
export const dayLabel = (n) =>
  n == null ? "" : `${dateOf(n).getUTCDate()} ${MON[dateOf(n).getUTCMonth()]}`;
/* with the year: in full, or beside another day only when it is another year ("19 Dec 2025" of one sent 14 Dec 2026) */
export const fullDate = (n, beside = null) => (n == null ? "" : beside != null && dateOf(n).getUTCFullYear() === dateOf(beside).getUTCFullYear() ? dayLabel(n) : `${dayLabel(n)} ${dateOf(n).getUTCFullYear()}`);
export const dom = (n) => dateOf(n).getUTCDate();
/* the last 8 days, today last (a closed survey: the 8 up to the day it closed) */
export const lastDays = (left) => {
  const end = todayNum() + (left < 0 ? left : 0);
  return Array.from({ length: 8 }, (_, i) => end - 7 + i);
};

export let SURVEYS = [];
export let TEAM = [];
export let ROOT = "";
export let BY_ID = new Map();
export let REPS = [];
export let ROWS = {};
/* prescriptions: photos a rep took (the AI checked them) but has not sent — WAITING[survey][rep] = { photos, last } */
export let WAITING = {};
/* the survey api (survey_team action=file: a photo of an answer, for its rep's managers) — set by TeamView */
export let API = null;
export const setApi = (api) => {
  API = api;
};
/* 15 Dec 2026 (user: "the tree is for who we are running, not my team") · ONE TREE PER SURVEY: the people it was sent to
   and their managers. The surveys used to share one tree, so a survey counted reps it never went to. TREES[survey] =
   { team, byId, reps }; TEAM / BY_ID / REPS are the open survey's (showTree) */
export let TREES = {};
export const showTree = (sid) => {
  const t = TREES[sid];
  if (!t) return;
  TEAM = t.team;
  BY_ID = t.byId;
  REPS = t.reps;
};
export const KIDS = (id, team = TEAM) => team.filter((m) => m.reportsTo === id);
export const LEAVES = (id, t = { team: TEAM, byId: BY_ID }) =>
  t.byId.get(id)?.rep
    ? [id]
    : KIDS(id, t.team).flatMap((k) => LEAVES(k.id, t));
export const CHAIN = (id) => (id ? [...CHAIN(BY_ID.get(id)?.reportsTo), id] : []);
export const shortTitle = (t) =>
  String(t || "")
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");
export const PARTY = { Lead: "doctor", Customer: "distributor", Employee: "person" };

/* "Elbrit Coimbatore - ELPL" → "Elbrit Coimbatore", as Primary names a team */
export const shortTeam = (s) => String(s || "").replace(/\s*-\s*ELPL$/i, "");
/* survey_team → the view's shapes. list: action=surveys; teams: action=team, one per survey (same order); deps: each
   person's department (their team), where it could be read */
export function setModel(list, teams, deps = {}) {
  const today = todayNum();
  ROOT = teams.find((t) => t?.me?.id)?.me?.id || "";
  TREES = {};
  list.forEach((sv, i) => {
    const team = (teams[i]?.people || []).map((p) => ({
      id: p.id,
      name: p.name,
      tier: p.tier || "",
      designation: p.designation || "",
      hq: p.hq || "—",
      reportsTo: p.reports_to || null,
      rep: Boolean(p.rep),
      team: shortTeam(p.team || deps[p.id]),
    }));
    const byId = new Map(team.map((m) => [m.id, m]));
    /* no department known: the team is named after the manager at the top of that branch */
    team.forEach((m) => {
      if (!m.rep || m.team) return;
      let top = m;
      while (top.reportsTo && top.reportsTo !== ROOT && byId.has(top.reportsTo)) top = byId.get(top.reportsTo);
      m.team = top === m ? "Other reps" : `${top.name}'s team`;
    });
    TREES[sv.campaign] = { team, byId, reps: team.filter((m) => m.rep) };
  });
  ROWS = {};
  WAITING = {};
  SURVEYS = list.map((sv, i) => {
    const t = teams[i] || {};
    const rx = sv.rx || t.survey?.rx || null;
    const due = dayOf(sv.due_date);
    const left =
      due == null
        ? null
        : sv.status === "Closed"
          ? Math.min(-1, due - today)
          : due - today;
    const rowsBy = {};
    let party = rx ? "doctor" : null;
    TREES[sv.campaign].reps.forEach((rep) => {
      rowsBy[rep.id] = (t.rows?.[rep.id] || []).map((r) => {
        if (rx) {
          const [lead, name, code, response, on, photos] = r;
          const day = dayOf(on);
          return {
            id: response || `${sv.campaign}|${rep.id}|${lead}`,
            lead,
            name,
            code,
            rep,
            status: response ? "sent" : "todo",
            day,
            sent: dayLabel(day),
            rx: (photos || []).map(([found, qty, date, url, line, how]) => ({
              found: Boolean(found),
              qty: qty ?? undefined,
              /* as the AI wrote it, day first ("19/12/2025"): one way from here on. Not a date it can tell: as it is */
              date: rxIso(date) || (date === "-" ? "" : date || ""),
              url: url || "",
              line: line || "",
              how: how || "",
            })),
          };
        }
        const [response, name, code, status, on, answered, photos, stype] = r;
        if (!party) party = PARTY[stype] || (stype ? "record" : "self");
        const day = dayOf(on);
        return {
          id: response,
          name: name || rep.name,
          code,
          rep,
          status: status === "Submitted" ? "sent" : "todo",
          day,
          sent: dayLabel(day),
          answers: answered || 0,
          photos: photos || 0,
        };
      });
    });
    ROWS[sv.campaign] = rowsBy;
    WAITING[sv.campaign] = t.waiting || {};
    party = party || "record";
    const hasPhotos =
      !rx && Object.values(rowsBy).some((rs) => rs.some((r) => r.photos));
    return {
      id: sv.campaign,
      /* 16 Dec 2026 · self: sent to the person looking, so they can open it here (data/ownSurveys.js) */
      campaign: sv.of || sv.campaign,
      self: Boolean(sv.self),
      back: sv.back || 0,
      /* 15 Dec 2026 · "your team" only when every rep on it is under you; else it is the survey's own progress */
      own: sv.mine == null || sv.mine >= (sv.reps || 0),
      people: new Set(TREES[sv.campaign].reps.map((m) => m.id)),
      kind: rx ? "rx" : "form",
      title: sv.title,
      short: rx ? rx.label || rx.product : shortTitle(sv.title),
      product: rx ? rx.label || rx.product : "",
      /* 10 Dec 2026 (user) · the survey's target, when Survey Center gives one: at least N prescriptions per rep */
      target: rx ? Number(rx.min) || 0 : 0,
      party,
      Parties:
        party === "self"
          ? "Check-ins"
          : `${party[0].toUpperCase()}${party.slice(1)}s`,
      icon: rx ? "camera" : "list",
      due: dayLabel(due),
      left,
      state:
        sv.status === "Closed" || (left != null && left < 0)
          ? "closed"
          : left != null && left <= 2
            ? "closing"
            : "live",
      photos: hasPhotos,
    };
  });
  STATS.clear();
  showTree(SURVEYS[0]?.id);
}
export const rxQty = (r) =>
  (r.rx || []).reduce((t, p) => t + (p.found ? p.qty || 0 : 0), 0);
export const hasIt = (r) => (r.rx || []).some((p) => p.found);

/* everything a row of the table shows, for one person (a manager: their whole branch) */
/* every number on the page comes from here; the data does not change, so each (survey, person) is worked out once */
export const STATS = new Map();
/* any reps together (an HQ, a branch, one person) */
export function statsFor(sid, reps) {
  const key = `${sid}|${reps.join(",")}`;
  if (!STATS.has(key))
    STATS.set(
      key,
      SURVEYS.find((v) => v.id === sid)?.kind === "rx"
        ? rxStats(sid, reps)
        : formStats(sid, reps),
    );
  return STATS.get(key);
}
export const statsOf = (sid, id) => statsFor(sid, LEAVES(id, TREES[sid]));
/* 9 Dec 2026 (user) · A PRESCRIPTIONS SURVEY: the doctors come from the photos — a rep's rows are only the doctors they
   sent for. A rep is Done (sent, nothing waiting), Part-way (photos taken but not sent) or Not started (nothing taken);
   a team's % is its reps who are done. */
/* 10 Dec 2026 (user) · with a target (at least N prescriptions each): Done only at N sent and nothing waiting; some sent
   but fewer than N = Part-way */
/* 15 Dec 2026 (user: "we need 70") · with a target, how far it is = the prescriptions sent against what is needed
   (7 reps x 10 = 70), each rep's counted up to their own target; without one, the reps who are done */
function rxStats(sid, reps) {
  const target = SURVEYS.find((v) => v.id === sid)?.target || 0;
  const rows = reps.flatMap((r) => ROWS[sid][r] || []);
  const pres = rows.flatMap((r) => r.rx || []);
  const found = pres.filter((p) => p.found);
  const wait = (r) => WAITING[sid]?.[r]?.photos || 0;
  const sentOf = (r) =>
    (ROWS[sid][r] || []).reduce((t, row) => t + (row.rx || []).length, 0);
  const states = reps.map((r) =>
    wait(r)
      ? "progress"
      : target
        ? sentOf(r) >= target
          ? "done"
          : sentOf(r)
            ? "progress"
            : "todo"
        : (ROWS[sid][r] || []).length
          ? "done"
          : "todo",
  );
  const done = states.filter((v) => v === "done").length;
  const sent = target
    ? reps.reduce((t, r) => t + Math.min(target, sentOf(r)), 0)
    : done;
  const total = target ? target * reps.length : reps.length;
  return {
    rx: true,
    rows,
    sent,
    total,
    p: pct(sent, total),
    docs: rows.length,
    waiting: reps.reduce((t, r) => t + wait(r), 0),
    target,
    toGo: target ? total - sent : 0,
    pres: pres.length,
    found: found.length,
    qty: found.reduce((t, q) => t + (q.qty || 0), 0),
    noDate: pres.filter((q) => !q.date).length,
    photos: 0,
    last: rows.length ? Math.max(...rows.map((r) => r.day)) : null,
    done,
    progress: states.filter((v) => v === "progress").length,
    todo: states.filter((v) => v === "todo").length,
    reps: reps.length,
    state: reps.length === 1 ? states[0] : undefined,
  };
}
function formStats(sid, reps) {
  const rows = reps.flatMap((r) => ROWS[sid][r]);
  const sent = rows.filter((r) => r.status === "sent");
  const pres = sent.flatMap((r) => r.rx || []);
  const found = pres.filter((p) => p.found);
  const repStates = reps.map((r) => {
    const rr = ROWS[sid][r];
    const s = rr.filter((q) => q.status === "sent").length;
    return s >= rr.length ? "done" : s ? "progress" : "todo";
  });
  return {
    rows,
    sent: sent.length,
    total: rows.length,
    p: pct(sent.length, rows.length),
    pres: pres.length,
    found: found.length,
    qty: found.reduce((t, p) => t + (p.qty || 0), 0),
    noDate: pres.filter((p) => !p.date).length,
    photos: sent.reduce((t, r) => t + (r.photos || 0), 0),
    last: sent.length ? Math.max(...sent.map((r) => r.day)) : null,
    done: repStates.filter((s) => s === "done").length,
    progress: repStates.filter((s) => s === "progress").length,
    todo: repStates.filter((s) => s === "todo").length,
    reps: reps.length,
  };
}
export const STATE = {
  done: ["Done", "success"],
  progress: ["Part-way", "warning"],
  todo: ["Not started", "danger"],
};
/* finished: every rep in it is done (a prescriptions rep can be at the target with a photo still to send) */
export const allIn = (s) => (s.rx ? s.done >= s.reps : s.sent >= s.total);
/* a manager's: Not started only when nobody under them has started */
export const teamStateOf = (s) =>
  allIn(s) ? "done" : s.todo >= s.reps ? "todo" : "progress";
export const repStateOf = (s) =>
  s.state || (s.sent >= s.total ? "done" : s.sent ? "progress" : "todo");

/* a doctor's square / mark: submitted with the product (green), without it (amber), not submitted (empty) */
export const squareTone = (x, r) =>
  r.status !== "sent"
    ? null
    : x.kind === "rx" && !hasIt(r)
      ? "warning"
      : "success";
export const hqName = (m) => m.hq.replace(/^HQ-/, "");
export const WARN = "text-[#b54708]"; /* Primary's "behind" */
