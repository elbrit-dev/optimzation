"use client";

/* THE TEAM VIEW — /survey/team, the Survey circle for anyone with a team (9 Dec 2026). The surveys sent to the
 * people under you, as one page: YOUR dashboard on top (your numbers, who is still to finish, every party, by HQ,
 * by day), then your team — wide: the tree (manager › rep) on the left and the picked person's page on the right;
 * a phone: the tree folds into a breadcrumb bar over their page. A rep's page lists their doctors (prescriptions:
 * every doctor mapped to them, sent or not) with what came in; tap a doctor for each photo's result. View only, but for
 * a photo never sent: its row has Remove (NotSent).
 *
 * 15 Dec 2026 (user: "the tree is for who we are running, not my team"): the tree is the people THIS survey was sent to
 * and their managers, one tree per survey. Whoever runs it (made it in Survey Center, and everyone above them) sees all
 * of them; a manager, the ones under them. With a target, every % is prescriptions sent against what is needed.
 *
 * DATA: survey_team (ERP server script "Survey - Team"), as the signed-in person: action=surveys, then action=team
 * per survey — the people between you and the reps it was sent to, and each rep's rows. setModel() turns that into
 * the shapes below (module-level, one team view on screen at a time); every number is worked out from it. */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Avatar,
  Card,
  Eyebrow,
  Icon,
  ProgressBar,
  ProgressRing,
  Sheet,
  StatusPill,
  cx,
  toneFill,
} from "@/design-system";
import { RxFound } from "./RxTable";
import {
  Bubble,
  IssueStats,
  issueBubble,
  teamSide,
  useTickets,
} from "./Tickets";

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const toneOf = (p) => (p >= 80 ? "success" : p >= 40 ? "brand" : "danger");
const pctText = (p) =>
  p >= 80 ? "text-success" : p >= 40 ? "text-heading" : "text-danger-text";
function Dot({ tone, className }) {
  return (
    <span
      aria-hidden="true"
      className={cx("inline-block size-2 shrink-0 rounded-full", className)}
      style={{ backgroundColor: toneFill(tone) }}
    />
  );
}

/* ---------- the model: survey_team's answer, in the shapes the view reads (setModel) ---------- */
const CST = {
  live: ["Live", "success"],
  closing: ["Closing soon", "warning"],
  closed: ["Closed", "neutral"],
};
const dueText = (x) =>
  x.left == null
    ? "No due date"
    : x.left < 0
      ? `Closed ${x.due}`
      : x.left === 0
        ? "Due today"
        : `${x.left} ${x.left === 1 ? "day" : "days"} left · ${x.due}`;
const MON = [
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
const dayOf = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : null;
};
const todayNum = () => {
  const d = new Date();
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5,
  );
};
const dateOf = (n) => new Date(n * 864e5);
const dayLabel = (n) =>
  n == null ? "" : `${dateOf(n).getUTCDate()} ${MON[dateOf(n).getUTCMonth()]}`;
const dom = (n) => dateOf(n).getUTCDate();
/* the last 8 days, today last */
const lastDays = () => Array.from({ length: 8 }, (_, i) => todayNum() - 7 + i);

let SURVEYS = [];
let TEAM = [];
let ROOT = "";
let BY_ID = new Map();
let REPS = [];
let ROWS = {};
/* prescriptions: photos a rep took (the AI checked them) but has not sent — WAITING[survey][rep] = { photos, last,
   items: [{ job, at, doctor, date, line, qty, found, flag, can, gone }] } */
let WAITING = {};
/* the numbers changed (a photo was removed): the page is drawn again — set by TeamScreen */
let redraw = () => {};
/* the survey api (survey_team action=file: a photo of an answer, for its rep's managers) — set by TeamView */
let API = null;
/* 15 Dec 2026 (user: "the tree is for who we are running, not my team") · ONE TREE PER SURVEY: the people it was sent to
   and their managers. The surveys used to share one tree, so a survey counted reps it never went to. TREES[survey] =
   { team, byId, reps }; TEAM / BY_ID / REPS are the open survey's (showTree) */
let TREES = {};
const showTree = (sid) => {
  const t = TREES[sid];
  if (!t) return;
  TEAM = t.team;
  BY_ID = t.byId;
  REPS = t.reps;
};
const KIDS = (id, team = TEAM) => team.filter((m) => m.reportsTo === id);
const LEAVES = (id, t = { team: TEAM, byId: BY_ID }) =>
  t.byId.get(id)?.rep
    ? [id]
    : KIDS(id, t.team).flatMap((k) => LEAVES(k.id, t));
/* the branches open at first: everyone on a small survey, else the first level (the rest one tap away) */
const firstOpen = () =>
  (TEAM.length <= 30 ? TEAM.filter((m) => !m.rep) : KIDS(ROOT)).map(
    (m) => m.id,
  );
const CHAIN = (id) => (id ? [...CHAIN(BY_ID.get(id)?.reportsTo), id] : []);
const shortTitle = (t) =>
  String(t || "")
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");
const PARTY = { Lead: "doctor", Customer: "distributor", Employee: "person" };

/* survey_team → the view's shapes. list: action=surveys; teams: action=team, one per survey (same order) */
function setModel(list, teams) {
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
    }));
    TREES[sv.campaign] = {
      team,
      byId: new Map(team.map((m) => [m.id, m])),
      reps: team.filter((m) => m.rep),
    };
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
              date: date || "",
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
const rxQty = (r) =>
  (r.rx || []).reduce((t, p) => t + (p.found ? p.qty || 0 : 0), 0);
const hasIt = (r) => (r.rx || []).some((p) => p.found);

/* everything a row of the table shows, for one person (a manager: their whole branch) */
/* every number on the page comes from here; the data does not change, so each (survey, person) is worked out once */
const STATS = new Map();
function statsOf(sid, id) {
  const key = `${sid}|${id}`;
  if (!STATS.has(key)) STATS.set(key, statsOfRaw(sid, id));
  return STATS.get(key);
}
/* 9 Dec 2026 (user) · A PRESCRIPTIONS SURVEY: the doctors come from the photos — a rep's rows are only the doctors they
   sent for. A rep is Done (sent, nothing waiting), Part-way (photos taken but not sent) or Not started (nothing taken);
   a team's % is its reps who are done. */
/* 10 Dec 2026 (user) · with a target (at least N prescriptions each): Done only at N sent and nothing waiting; some sent
   but fewer than N = Part-way */
/* 15 Dec 2026 (user: "we need 70") · with a target, how far it is = the prescriptions sent against what is needed
   (7 reps x 10 = 70), each rep's counted up to their own target; without one, the reps who are done */
function rxStats(sid, id) {
  const reps = LEAVES(id, TREES[sid]);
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
function statsOfRaw(sid, id) {
  if (SURVEYS.find((v) => v.id === sid)?.kind === "rx") return rxStats(sid, id);
  const reps = LEAVES(id, TREES[sid]);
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
const STATE = {
  done: ["Done", "success"],
  progress: ["Part-way", "warning"],
  todo: ["Not started", "danger"],
};
/* finished: every rep in it is done (a prescriptions rep can be at the target with a photo still to send) */
const allIn = (s) => (s.rx ? s.done >= s.reps : s.sent >= s.total);
/* a manager's: Not started only when nobody under them has started */
const teamStateOf = (s) =>
  allIn(s) ? "done" : s.todo >= s.reps ? "todo" : "progress";
const repStateOf = (s) =>
  s.state || (s.sent >= s.total ? "done" : s.sent ? "progress" : "todo");

/* a doctor's square / mark: submitted with the product (green), without it (amber), not submitted (empty) */
const squareTone = (x, r) =>
  r.status !== "sent"
    ? null
    : x.kind === "rx" && !hasIt(r)
      ? "warning"
      : "success";
/* a rep's doctors, as a list inside the table (not submitted last, the latest first) */
/* ======================================================================================================================
   1 · THE SURVEYS — one tab each, under the title, side-scrollable (ring · title · days left · %); 🔍 finds one
   ==================================================================================================================== */
const hqName = (m) => m.hq.replace(/^HQ-/, "");
const WARN = "text-[#b45309]";
function statsOfReps(sid, repIds) {
  if (SURVEYS.find((v) => v.id === sid)?.kind === "rx") {
    const each = repIds.map((r) => statsOf(sid, r));
    const sent = each.reduce((t, v) => t + v.sent, 0);
    const total = each.reduce((t, v) => t + v.total, 0);
    return { sent, total, p: pct(sent, total) };
  }
  const rows = repIds.flatMap((r) => ROWS[sid][r]);
  const sent = rows.filter((r) => r.status === "sent").length;
  return { sent, total: rows.length, p: pct(sent, rows.length) };
}
function MiniRing({ sent, total, size = 32, children }) {
  return (
    <ProgressRing
      segments={[
        /* the standard Elbrit ring, as the home circles: done in green, still to come in red */
        { value: sent, tone: "success", label: "In" },
        { value: total - sent, tone: "danger", label: "To come" },
      ]}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {children}
    </ProgressRing>
  );
}
/* the surveys, one tab each, side-scrollable (all five fit on a wide screen) */
function SurveyPicker({ value, onChange }) {
  const strip = useRef(null);
  /* 13 Dec 2026 · each survey's bubble: what is new on your team's issues there */
  const tk = useTickets(API, { every: 30000 }).data;
  useEffect(() => {
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "smooth",
    });
  }, [value]);
  const move = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = SURVEYS.findIndex((v) => v.id === value);
    const n =
      SURVEYS[
        (i + (e.key === "ArrowRight" ? 1 : -1) + SURVEYS.length) %
          SURVEYS.length
      ];
    onChange(n.id);
    strip.current?.querySelector(`[data-tab="${n.id}"]`)?.focus();
  };
  return (
    <div
      ref={strip}
      role="tablist"
      aria-label="Surveys"
      onKeyDown={move}
      className="-mx-3 flex snap-x scroll-px-3 gap-2 overflow-x-auto px-3 pb-1 pt-2 [scrollbar-width:none] @2xl/sv:-mx-5 @2xl/sv:scroll-px-5 @2xl/sv:px-5 @5xl/sv:mx-0 @5xl/sv:grid @5xl/sv:grid-cols-5 @5xl/sv:overflow-visible @5xl/sv:px-0"
    >
      {SURVEYS.map((x) => {
        const s = statsOf(x.id, ROOT);
        const on = x.id === value;
        const [cs, ct] = CST[x.state];
        return (
          <button
            key={x.id}
            type="button"
            role="tab"
            data-tab={x.id}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            title={`${x.title} · ${cs} · ${dueText(x)}`}
            onClick={() => onChange(x.id)}
            className={cx(
              "relative flex w-[220px] shrink-0 snap-start items-center gap-2.5 rounded-xl border bg-surface px-2.5 py-2 text-left outline-none transition-[border-color,box-shadow,background-color] duration-200 focus-visible:ring-2 focus-visible:ring-brand-fill @5xl/sv:w-auto",
              on
                ? "border-brand-fill bg-brand-tint-weak shadow-[0_6px_18px_-12px_rgba(37,99,235,0.7)]"
                : "border-line hover:border-line-strong hover:bg-sunken",
            )}
          >
            <Bubble b={issueBubble(teamSide(tk?.items, x.people).filter((t) => t.campaign === x.id), { team: true, own: x.own })} className="absolute -right-1.5 -top-1.5" />
            <MiniRing sent={s.sent} total={s.total} size={36}>
              <Icon
                name={x.icon}
                size="var(--fs-10)"
                className={on ? "text-brand-text" : "text-ds-secondary"}
              />
            </MiniRing>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={cx(
                  "line-clamp-2 text-13 font-semibold leading-tight",
                  on ? "text-brand-text" : "text-heading",
                )}
              >
                {x.title}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-10 text-ds-muted">
                <Dot tone={ct} />
                <span
                  className={cx(
                    "truncate",
                    ct === "warning" && `font-semibold ${WARN}`,
                  )}
                >
                  {dueText(x)}
                </span>
              </span>
            </span>
            <span
              className={cx(
                "shrink-0 text-14 font-bold tabular-nums",
                on ? "text-brand-text" : "text-heading",
              )}
            >
              {s.p}%
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* find a survey by name (Enter takes the first match; Esc closes) */
function SurveySearch({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => {
      if (!box.current?.contains(e.target)) setOpen(false);
    };
    const key = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const t = q.trim().toLowerCase();
  const list = SURVEYS.filter(
    (v) =>
      !t ||
      `${v.title} ${v.Parties} ${CST[v.state][0]}`.toLowerCase().includes(t),
  );
  const take = (id) => {
    onChange(id);
    setOpen(false);
    setQ("");
  };
  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Find a survey"
        title="Find a survey"
        onClick={() => setOpen((o) => !o)}
        className={cx(
          "grid size-9 place-items-center rounded-xl border bg-surface transition-[border-color,color] duration-150",
          open
            ? "border-brand-fill text-brand-text"
            : "border-line text-ds-secondary hover:border-line-strong hover:text-heading",
        )}
      >
        <Icon name="search" size="var(--fs-12)" />
      </button>
      {open ? (
        <div className="sv-pop absolute right-0 top-full z-30 mt-1.5 w-[min(400px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line bg-surface shadow-[0_22px_48px_-18px_rgba(15,23,42,0.38)] [transform-origin:top_right]">
          <label className="flex items-center gap-2 border-b border-line-subtle px-3">
            <Icon name="search" size="var(--fs-12)" className="text-ds-muted" />
            {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && list[0]) take(list[0].id);
              }}
              placeholder="Search a survey"
              aria-label="Search a survey"
              className="h-11 min-w-0 flex-1 bg-transparent text-14 text-heading outline-none placeholder:text-ds-muted"
            />
            <span className="shrink-0 text-10 text-ds-muted">
              {list.length} of {SURVEYS.length}
            </span>
          </label>
          <ul
            role="listbox"
            aria-label="Surveys"
            className="m-0 max-h-[330px] list-none overflow-y-auto p-1.5"
          >
            {list.map((v) => {
              const vs = statsOf(v.id, ROOT);
              const [cs, vt] = CST[v.state];
              const on = v.id === value;
              return (
                <li key={v.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    onClick={() => take(v.id)}
                    className={cx(
                      "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left",
                      on ? "bg-brand-tint-weak" : "hover:bg-sunken",
                    )}
                  >
                    <MiniRing sent={vs.sent} total={vs.total}>
                      <Icon
                        name={v.icon}
                        size="var(--fs-8)"
                        className="text-ds-secondary"
                      />
                    </MiniRing>
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span
                        className={cx(
                          "truncate text-13 font-semibold",
                          on ? "text-brand-text" : "text-heading",
                        )}
                      >
                        {v.title}
                      </span>
                      <span className="flex items-center gap-1.5 text-10 text-ds-muted">
                        <Dot tone={vt} />
                        {cs} · {v.Parties} · {dueText(v)}
                      </span>
                    </span>
                    <span className="shrink-0 text-13 font-bold tabular-nums text-heading">
                      {vs.p}%
                    </span>
                    {on ? (
                      <Icon
                        name="check"
                        size="var(--fs-10)"
                        className="shrink-0 text-brand-text"
                      />
                    ) : (
                      <span className="w-2.5 shrink-0" />
                    )}
                  </button>
                </li>
              );
            })}
            {!list.length ? (
              <li className="px-3 py-6 text-center text-12 text-ds-muted">
                No survey matches “{q}”.
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/* ======================================================================================================================
   2 · THE NUMBERS FOR WHOEVER IS SELECTED — shown right under their row in the tree (the whole team, an ABM's
       branch, one BE), so on a phone they are where you tapped
   ==================================================================================================================== */
function Kpi({
  label,
  value,
  sub,
  tone,
  children,
  onClick,
  act,
  className,
  dense,
}) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick ? { type: "button", onClick } : {})}
      className={cx(
        "flex min-w-0 items-center gap-2.5 px-3 py-2 text-left",
        !dense && "@2xl/sv:px-3.5 @2xl/sv:py-2.5",
        className,
        onClick &&
          "group outline-none transition-colors duration-150 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill",
      )}
    >
      {children}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-10 font-semibold uppercase tracking-wide text-ds-muted">
          {label}
        </span>
        <span
          className={cx(
            "font-bold tabular-nums",
            dense
              ? "text-[16px] leading-5"
              : "text-[17px] leading-6 @2xl/sv:text-[19px]",
            tone != null ? pctText(tone) : "text-heading",
          )}
        >
          {value}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-10 text-ds-muted">
          <span className="truncate">{sub}</span>
          {act ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 font-semibold text-brand-text group-hover:underline">
              {act}
              <Icon name="arrow-down" size="var(--fs-6)" />
            </span>
          ) : null}
        </span>
      </span>
    </Tag>
  );
}
/* reminders are not built yet: the bell is there, greyed out, and says why on hover */
function Remind({ label, why, children }) {
  return (
    <button
      type="button"
      aria-disabled="true"
      aria-label={label}
      title={why}
      onClick={(e) => e.stopPropagation()}
      className={cx(
        "inline-flex h-6 shrink-0 cursor-not-allowed items-center justify-center gap-1 rounded-full border border-line bg-surface text-10 font-semibold text-ds-muted opacity-70",
        children ? "px-2" : "w-6",
      )}
    >
      <Icon name="bell" size="var(--fs-6)" />
      {children}
    </button>
  );
}
function Mini({ title, aside, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5 px-3.5 py-3">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">
          {title}
        </span>
        {aside ? (
          <span className="truncate text-10 font-medium text-ds-secondary">
            {aside}
          </span>
        ) : null}
      </span>
      {children}
    </div>
  );
}

const initials = (n) =>
  n
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const rxLine = (s) =>
  [
    s.docs
      ? `${s.docs} ${s.docs === 1 ? "doctor" : "doctors"} · ${s.target ? `${s.pres} of ${s.target}` : s.pres} Rx`
      : s.target && !s.waiting
        ? `0 of ${s.target} Rx`
        : "",
    s.waiting
      ? `${s.waiting} ${s.waiting === 1 ? "photo" : "photos"} not sent`
      : "",
  ]
    .filter(Boolean)
    .join(" · ") || "nothing taken yet";
const repState = (rs) =>
  rs.state
    ? { done: "done", progress: "part", todo: "never" }[rs.state]
    : !rs.sent
      ? "never"
      : rs.sent >= rs.total
        ? "done"
        : "part";
function RepRing({ name, rs, size = 28 }) {
  const st = repState(rs);
  const ini = (
    <span className="text-[9px] font-bold leading-none text-heading">
      {initials(name)}
    </span>
  );
  if (st === "never")
    return (
      <span
        aria-hidden="true"
        className="grid shrink-0 place-items-center rounded-full border-2 border-dashed border-danger-fill/70 bg-danger-wash"
        style={{ width: size, height: size }}
      >
        {ini}
      </span>
    );
  return (
    <ProgressRing
      segments={
        st === "done"
          ? [{ value: 1, tone: "success", label: "Done" }]
          : [
              { value: rs.sent, tone: "warning", label: "In" },
              { value: rs.total - rs.sent, tone: "neutral", label: "To do" },
            ]
      }
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {ini}
    </ProgressRing>
  );
}

/* WHO IS LEFT — one plain list, in words. A manager of managers sees one box per manager (tap the name: go to
   them), with the BEs still to do inside it (tap one: go straight to them). A manager of BEs sees one box.
   Each BE: a face, what is in so far, and what is left in a tag — "Not started" / "5 left"; the ones done fold
   into one line. The manager's header carries one small block per BE (red · amber · green) — the team at a glance. */
const tierPlural = (t) => (t ? `${t}s` : "reps");
const SEG = { never: "danger", part: "warning", done: "success" };
function Face({ name, brand }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-bold leading-none",
        brand
          ? "bg-brand-tint-weak text-brand-text"
          : "bg-sunken text-ds-secondary",
      )}
    >
      {initials(name)}
    </span>
  );
}
function LeftPill({ rs }) {
  const st = repState(rs);
  if (st === "done")
    return (
      <span className="shrink-0 rounded-full bg-success-wash px-2 py-0.5 text-10 font-semibold text-success">
        Done
      </span>
    );
  return st === "never" ? (
    <span className="shrink-0 rounded-full bg-danger-wash px-2 py-0.5 text-10 font-semibold text-danger-text">
      Not started
    </span>
  ) : (
    <span
      className={cx(
        "shrink-0 rounded-full bg-warning-wash px-2 py-0.5 text-10 font-semibold tabular-nums",
        WARN,
      )}
    >
      {rs.rx
        ? rs.toGo
          ? `${rs.toGo} to go`
          : `${rs.waiting} not sent`
        : `${rs.total - rs.sent} left`}
    </span>
  );
}
/* 15 Dec 2026 (user: "only the ABM, and a dropdown when I click; pressing must not take us down") · one manager per row;
   a tap opens their reps right there. The reps are plain rows: nothing here moves the page (the tree below opens people). */
function LeftBox({ head, people, open = true, id }) {
  const behind = people
    .filter((r) => !allIn(r.s))
    .sort((a, b) => a.s.p - b.s.p);
  const done = people.filter((r) => allIn(r.s));
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line-subtle bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      {head}
      {open ? (
        <div
          id={id}
          className={cx("sv-fade", head && "border-t border-line-subtle")}
        >
          {behind.length ? (
            <ul className="m-0 list-none divide-y divide-line-subtle p-0">
              {behind.map((r) => (
                <li
                  key={r.id}
                  className={cx(
                    "flex min-h-11 min-w-0 items-center gap-2.5 py-1.5 pr-3",
                    head ? "pl-5" : "pl-3",
                  )}
                >
                  <Face name={r.name} />
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate text-12 font-semibold text-heading">
                      {r.name}
                    </span>
                    <span className="truncate text-10 text-ds-muted">
                      {r.s.rx
                        ? rxLine(r.s)
                        : r.s.sent
                          ? `${r.s.sent} of ${r.s.total} in · last ${dayLabel(r.s.last)}`
                          : `0 of ${r.s.total} in · nothing yet`}
                    </span>
                  </span>
                  <LeftPill rs={r.s} />
                </li>
              ))}
            </ul>
          ) : null}
          {done.length ? (
            <p
              className={cx(
                "m-0 flex min-w-0 items-start gap-1.5 bg-success-wash/40 py-2 pr-3 text-11 leading-4 text-ds-muted",
                head ? "pl-5" : "pl-3",
                behind.length && "border-t border-line-subtle",
              )}
            >
              <span className="mt-px shrink-0 text-success">
                <Icon name="check-circle" size="var(--fs-6)" />
              </span>
              <span className="min-w-0">
                {behind.length ? "Done: " : "All done: "}
                <b className="font-semibold text-ds-secondary">
                  {done.map((r) => r.name).join(", ")}
                </b>
              </span>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
/* ONE BE: the same box as a team's — a line on top, then the doctors still to do as rows ("Not submitted"), and the
   ones in folded into one green line at the bottom. */
/* the newest answers first, then the ones not in */
const byLatest = (a, b) =>
  a.status === b.status
    ? (b.day || 0) - (a.day || 0)
    : a.status === "sent"
      ? -1
      : 1;
/* 15 Dec 2026 (user: "I tested with their login: I need a way to delete it, or to see it") · THE PHOTOS NOT SENT, one row
   each: what the AI read (the picture itself is on the rep's phone until it is sent) and Remove. Removing takes it off
   the survey's numbers at once; Undo stays on the row until the page is left. */
const takenAt = (at) => {
  const d = dayOf(at);
  const t = String(at || "").slice(11, 16);
  return [d === todayNum() ? "today" : dayLabel(d), t].filter(Boolean).join(", ");
};
function NotSent({ x, id }) {
  const w = WAITING[x.id]?.[id];
  const items = w?.items || [];
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  if (!items.length) return null;
  const left = items.filter((it) => !it.gone).length;
  const act = async (it, undo) => {
    if (busy) return;
    setBusy(it.job);
    setErr("");
    try {
      const r = await API.rxRemove([it.job], undo);
      const ok = undo ? r?.restored : r?.removed;
      if (ok?.includes(it.job)) {
        it.gone = !undo;
        w.photos = items.filter((o) => !o.gone).length;
        STATS.clear();
        redraw();
      } else
        setErr(
          r?.sent?.includes(it.job)
            ? "This one was just sent. Open the page again to see it."
            : "It can’t be removed right now. Try again in a minute.",
        );
    } catch (e) {
      setErr(e?.message || "That didn’t work. Check your connection.");
    } finally {
      setBusy("");
    }
  };
  return (
    <section aria-label="Photos not sent" className="flex flex-col gap-1.5">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-12 font-semibold text-heading">
          {left ? `${left} ${left === 1 ? "photo" : "photos"} not sent` : "Nothing left unsent"}
        </span>
        <span className="text-10 text-ds-muted">
          What the AI read. The picture is on the phone until it’s sent.
        </span>
      </span>
      <ul className="m-0 list-none divide-y divide-line-subtle overflow-hidden rounded-xl border border-line-subtle bg-surface p-0">
        {items.map((it) => (
          <li key={it.job} className="flex min-w-0 items-center gap-3 py-2 pl-3 pr-2">
            <span className={cx("flex min-w-0 flex-1 flex-col gap-0.5 leading-tight", it.gone && "opacity-50")}>
              <span className="flex min-w-0 items-center gap-2">
                <span className={cx("truncate text-12 font-semibold text-heading", it.gone && "line-through")}>
                  {it.doctor || "No doctor’s name read"}
                </span>
                {it.flag ? (
                  <span className={cx("shrink-0 rounded-full bg-warning-wash px-2 py-0.5 text-10 font-semibold", WARN)}>
                    {it.flag}
                  </span>
                ) : null}
              </span>
              {it.line ? (
                <span className="truncate font-mono text-[11px] text-ds-secondary" title={it.line}>
                  {it.line}
                </span>
              ) : null}
              <span className="text-10 tabular-nums text-ds-muted">
                {[
                  `Taken ${takenAt(it.at)}`,
                  it.date ? `dated ${it.date}` : "",
                  it.found ? (it.qty ? `${x.product} × ${it.qty}` : "") : it.flag === "Being read" ? "" : `no ${x.product}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {it.gone ? (
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => act(it, true)}
                className="inline-flex h-11 shrink-0 items-center rounded-full px-3 text-12 font-semibold text-brand-text transition-colors hover:bg-brand-tint-weak disabled:opacity-50 @md/sv:h-8"
              >
                Undo
              </button>
            ) : (
              <button
                type="button"
                disabled={!it.can || Boolean(busy)}
                title={it.can ? undefined : `${it.flag}: it can be removed after that`}
                aria-label={`Remove the photo taken ${takenAt(it.at)}${it.doctor ? `, ${it.doctor}` : ""}`}
                onClick={() => act(it, false)}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-12 font-semibold text-danger-text transition-colors hover:bg-danger-wash disabled:cursor-default disabled:opacity-40 @md/sv:h-8"
              >
                <Icon name={busy === it.job ? "spinner" : "trash"} size="var(--fs-8)" className={busy === it.job ? "animate-spin" : undefined} />
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {err ? (
        <span role="alert" className="text-11 text-danger-text">
          {err}
        </span>
      ) : null}
    </section>
  );
}
/* a BE's doctors, on their page: how many are in, a filter (All · Submitted · To do), and one small tile a doctor —
   a submitted one opens their answer; one not in is quiet (greyed, nothing to open). 1 / 2 / 3 across. */
function RepDoctors({ x, id, why, onScope }) {
  const m = BY_ID.get(id);
  const rows = ROWS[x.id][id].slice().sort(byLatest);
  const sent = rows.filter((r) => r.status === "sent");
  const left = rows.filter((r) => r.status !== "sent");
  const closed = x.left < 0;
  const word = (n) =>
    x.party === "self"
      ? n === 1
        ? "check-in"
        : "check-ins"
      : n === 1
        ? x.party
        : `${x.party}s`;
  const [f, setF] = useState("all");
  const list = f === "sent" ? sent : f === "left" ? left : rows;
  const tabs = [
    ["all", "All", rows.length],
    ["sent", "Submitted", sent.length],
    ["left", closed ? "Not in" : "To do", left.length],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-line-subtle px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-12 text-ds-secondary">
          {left.length ? (
            <>
              <b className="text-heading">
                {left.length} of {rows.length} {word(rows.length)}
              </b>{" "}
              {closed ? "not submitted" : "still to do"}
            </>
          ) : x.kind === "rx" ? (
            <>
              <b className="text-heading">
                {rows.length
                  ? `${rows.length} ${word(rows.length)} · ${rows.reduce((t, r) => t + (r.rx || []).length, 0)}${x.target ? ` of ${x.target}` : ""} prescriptions sent`
                  : x.target
                    ? `Nothing sent yet · target ${x.target}`
                    : "Nothing sent yet"}
              </b>
              {WAITING[x.id]?.[id]?.photos && !WAITING[x.id][id].items ? (
                <span className={cx("ml-2 font-semibold", WARN)}>
                  · {WAITING[x.id][id].photos}{" "}
                  {WAITING[x.id][id].photos === 1 ? "photo" : "photos"} taken,
                  not sent
                </span>
              ) : null}
            </>
          ) : (
            <b className="text-success">
              All {rows.length} {word(rows.length)} submitted
            </b>
          )}
          {x.kind === "rx" ? (
            <span className="ml-2 text-10 text-ds-muted">
              ·{" "}
              <span className="rounded bg-sunken px-1 font-bold text-heading">
                #
              </span>{" "}
              = {x.product} found
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-2">
          <span
            role="tablist"
            aria-label="Show"
            className={
              x.kind === "rx"
                ? "hidden"
                : "inline-flex rounded-full bg-sunken p-0.5"
            }
          >
            {tabs.map(([k, label, n]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={f === k}
                disabled={!n}
                title={n ? undefined : `No ${label.toLowerCase()}`}
                onClick={() => setF(k)}
                className={cx(
                  "inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-11 font-semibold transition-colors @md/sv:h-6 disabled:cursor-default disabled:opacity-40",
                  f === k
                    ? "bg-surface text-heading shadow-[0_1px_2px_rgba(16,24,40,0.12)]"
                    : "text-ds-secondary hover:text-heading",
                )}
              >
                {label}
                <span className="tabular-nums text-ds-muted">{n}</span>
              </button>
            ))}
          </span>
          {left.length ? (
            <Remind label={`Remind ${m.name}`} why={why}>
              <span className="hidden @md/sv:inline">Remind</span>
            </Remind>
          ) : null}
        </span>
      </div>

      {x.kind === "rx" ? <NotSent x={x} id={id} /> : null}

      {/* one tag a doctor: a mark (✓ with the product · ⊘ without · a clock: not in yet), the name, the number found */}
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {list.map((r) => {
          const t = squareTone(x, r);
          if (!t)
            return (
              <li
                key={r.id}
                title={`${r.name} · ${r.code} · ${closed ? "did not submit" : "not submitted yet"}`}
                className="inline-flex h-9 max-w-full items-center gap-2 rounded-full border border-dashed border-line bg-sunken/30 pl-1 pr-3 text-12 text-ds-muted"
              >
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-ds-secondary"
                >
                  <Icon name="clock" size="var(--fs-10)" />
                </span>
                <span className="truncate">{r.name}</span>
              </li>
            );
          return (
            <li key={r.id} className="max-w-full">
              <button
                type="button"
                onClick={() => onScope(id, r.id)}
                title={`${r.name} · ${x.kind === "rx" ? `${r.rx.length} ${r.rx.length === 1 ? "photo" : "photos"}` : `${r.answers} answers`} · ${r.sent}`}
                className="group inline-flex h-9 max-w-full items-center gap-2 rounded-full border border-line-subtle bg-surface pl-1 pr-1 text-12 shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-[border-color,background-color,transform] duration-150 hover:border-brand-fill/50 hover:bg-brand-tint-weak/50 active:scale-[0.98]"
              >
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full text-white"
                  style={{ backgroundColor: toneFill(t) }}
                >
                  <Icon
                    name={t === "warning" ? "eye-slash" : "check"}
                    size="var(--fs-10)"
                  />
                </span>
                <span className="truncate font-semibold text-heading group-hover:text-brand-text">
                  {r.name}
                </span>
                {x.kind === "rx" ? (
                  <span
                    className={cx(
                      "grid h-7 min-w-7 place-items-center rounded-full px-2 text-11 font-bold tabular-nums",
                      t === "warning"
                        ? cx("bg-warning-wash", WARN)
                        : "bg-sunken text-heading",
                    )}
                  >
                    {hasIt(r) ? rxQty(r) : 0}
                  </span>
                ) : (
                  <Icon
                    name="chevron-right"
                    size="var(--fs-6)"
                    className="mr-2 text-ds-muted"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
/* at the foot of anyone's page (a BE, an ABM): when the answers came in · the photos to look at — two small boxes */
function DayChecks({ x, id }) {
  const s = statsOf(x.id, id);
  const sent = s.rows.filter((r) => r.status === "sent");
  const days = lastDays();
  const perDay = days.map((d) => sent.filter((r) => r.day === d).length);
  const best = Math.max(0, ...perDay);
  const checks = [];
  if (x.kind === "rx" && s.pres - s.found)
    checks.push({
      key: "nf",
      icon: "eye-slash",
      n: s.pres - s.found,
      long: `without ${x.product}`,
    });
  if (x.kind === "rx" && s.noDate)
    checks.push({
      key: "nd",
      icon: "calendar-times",
      n: s.noDate,
      long: "with no date",
    });
  return (
    <div
      className={cx(
        "grid grid-cols-1 divide-y divide-line-subtle border-t border-line-subtle",
        checks.length || x.kind === "rx"
          ? "@xl/sv:grid-cols-2 @xl/sv:divide-x @xl/sv:divide-y-0"
          : "",
      )}
    >
      <Mini
        title="By day"
        aside={
          best
            ? `Best: ${dayLabel(days[perDay.indexOf(best)])} · ${best}`
            : `${dayLabel(days[0])} – ${dayLabel(days[7])}`
        }
      >
        {best ? (
          <span className="flex flex-col gap-1">
            <span
              className="flex h-[52px] items-end gap-1.5 border-b border-line-subtle"
              role="img"
              aria-label={days
                .map((d, i) => `${dayLabel(d)}: ${perDay[i]}`)
                .join(", ")}
            >
              {perDay.map((n, i) => (
                <span
                  key={days[i]}
                  title={`${dayLabel(days[i])} · ${n} submitted`}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-0.5"
                >
                  <span
                    className={cx(
                      "text-[9px] font-semibold leading-none tabular-nums",
                      n ? "text-ds-secondary" : "text-ds-muted",
                    )}
                  >
                    {n || ""}
                  </span>
                  <span
                    className={cx(
                      "w-full max-w-[22px] rounded-t-[4px]",
                      n ? "bg-brand-fill" : "bg-sunken",
                    )}
                    style={{
                      height: `${n ? Math.max(6, (n / best) * 36) : 3}px`,
                      opacity: n && n !== best ? 0.45 : 1,
                    }}
                  />
                </span>
              ))}
            </span>
            <span className="flex gap-1.5">
              {days.map((d, i) => (
                <span
                  key={d}
                  className={cx(
                    "flex-1 text-center text-[9px] tabular-nums",
                    perDay[i] === best
                      ? "font-semibold text-brand-text"
                      : "text-ds-muted",
                  )}
                >
                  {dom(d)}
                </span>
              ))}
            </span>
          </span>
        ) : (
          <span className="grid h-[60px] place-items-center rounded-lg border border-dashed border-line-subtle text-11 text-ds-muted">
            Nothing in yet this week
          </span>
        )}
      </Mini>
      {x.kind === "rx" ? (
        <Mini
          title="Photos to check"
          aside={
            checks.length
              ? `${checks.reduce((t, c) => t + c.n, 0)} photos`
              : null
          }
        >
          {/* a plain summary (nothing to tap): what is off, how many */}
          {checks.length ? (
            <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle p-0">
              {checks.map((c) => (
                <li
                  key={c.key}
                  className="flex min-h-9 items-center gap-2 py-1.5 text-12"
                >
                  <span aria-hidden="true" className={WARN}>
                    <Icon name={c.icon} size="var(--fs-8)" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ds-secondary">
                    {c.key === "nf"
                      ? `Without ${x.product}`
                      : "No date on the photo"}
                  </span>
                  <b className={cx("tabular-nums", WARN)}>{c.n}</b>
                </li>
              ))}
            </ul>
          ) : (
            <span className="flex min-h-9 items-center gap-2 text-12 text-ds-secondary">
              <span
                aria-hidden="true"
                className={sent.length ? "text-success" : "text-ds-muted"}
              >
                <Icon
                  name={sent.length ? "check-circle" : "clock"}
                  size="var(--fs-8)"
                />
              </span>
              {sent.length
                ? "All clear — every photo has the product and a date"
                : "No photos yet"}
            </span>
          )}
        </Mini>
      ) : null}
    </div>
  );
}
/* an ABM's page (beside the tree): their BEs, slowest first — one small card each: face, name, HQ · last in,
   where they are (Done / n left / Not started), a thin bar, sent / total, %. Tap one to open them. */
function TeamRows({ x, id, why, onScope }) {
  const kids = KIDS(id)
    .map((k) => ({ ...k, s: statsOf(x.id, k.id) }))
    .sort((a, b) => a.s.p - b.s.p);
  const left = kids.filter((k) => !allIn(k.s));
  const never = left.filter((k) =>
    k.s.rx
      ? k.s.state === "todo" || (!k.s.state && !k.s.docs && !k.s.waiting)
      : !k.s.sent,
  ).length;
  const closed = x.left < 0;
  const tier = kids[0]?.rep ? "" : kids[0]?.tier || "";
  return (
    <div className="flex min-w-0 flex-col gap-2.5 border-t border-line-subtle px-3.5 py-3">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-12 text-ds-secondary">
          {left.length ? (
            <span>
              {closed ? "Did not finish" : "Still to finish"}{" "}
              <b className="text-heading">
                {left.length} of {kids.length} {tierPlural(tier)}
              </b>
            </span>
          ) : (
            <b className="text-success">
              All {kids.length} {tierPlural(tier)} done
            </b>
          )}
          {never ? (
            <span className="inline-flex items-center gap-1 text-11">
              <Dot tone="danger" />
              {never} not started
            </span>
          ) : null}
          {left.length - never ? (
            <span className="inline-flex items-center gap-1 text-11">
              <Dot tone="warning" />
              {left.length - never} part-way
            </span>
          ) : null}
        </span>
        {left.length ? (
          <Remind label="Remind everyone still to do" why={why}>
            <span className="hidden @md/sv:inline">Remind all</span>
          </Remind>
        ) : null}
      </div>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 @xl/sv:grid-cols-2">
        {kids.map((k) => {
          const st = k.rep ? repStateOf(k.s) : teamStateOf(k.s);
          const label =
            k.rep && st === "progress"
              ? k.s.rx
                ? k.s.toGo
                  ? `${k.s.toGo} to go`
                  : `${k.s.waiting} not sent`
                : `${k.s.total - k.s.sent} left`
              : STATE[st][0];
          return (
            <li key={k.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onScope(k.id)}
                className="group flex w-full min-w-0 flex-col gap-2 rounded-xl border border-line-subtle bg-surface px-3 py-2.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-[border-color,background-color,transform] duration-150 hover:border-brand-fill/50 hover:bg-brand-tint-weak/40 active:scale-[0.99]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="relative shrink-0">
                    <Avatar
                      name={k.name}
                      size="sm"
                      aria-hidden="true"
                      style={{ width: 32, height: 32, fontSize: 12 }}
                    />
                    <Dot
                      tone={STATE[st][1]}
                      className="absolute -bottom-0.5 -right-0.5 size-2.5 ring-2 ring-surface"
                    />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
                    <span className="truncate text-13 font-semibold text-heading group-hover:text-brand-text">
                      {k.name}
                    </span>
                    <span className="truncate text-11 text-ds-muted">
                      {hqName(k)} ·{" "}
                      {k.s.last
                        ? `last in ${dayLabel(k.s.last)}`
                        : "nothing in yet"}
                    </span>
                  </span>
                  <StatusPill status={STATE[st][1]}>{label}</StatusPill>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"
                    role="img"
                    aria-label={`${k.s.sent} of ${k.s.total} in`}
                  >
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${k.s.p}%`,
                        backgroundColor: toneFill(toneOf(k.s.p)),
                      }}
                    />
                  </span>
                  <span className="text-11 tabular-nums text-ds-muted">
                    {k.s.rx
                      ? k.s.target
                        ? `${k.s.sent}/${k.s.total} Rx`
                        : `${k.s.docs} dr · ${k.s.pres} Rx`
                      : `${k.s.sent}/${k.s.total}`}
                  </span>
                  <b
                    className={cx(
                      "w-9 text-right text-12 tabular-nums",
                      pctText(k.s.p),
                    )}
                  >
                    {k.s.p}%
                  </b>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
function TeamList({ x, id, why }) {
  /* whose reps are open (all closed at first; more than one can be) */
  const [opened, setOpened] = useState(() => new Set());
  const toggle = (k) =>
    setOpened((o) => {
      const n = new Set(o);
      if (!n.delete(k)) n.add(k);
      return n;
    });
  /* one manager over everyone: start at the people under them (a box per area manager, not one box for all) */
  let kids = KIDS(id);
  while (kids.length === 1 && !kids[0].rep) kids = KIDS(kids[0].id);
  if (!kids.length) return null;
  const withS = (rid) => ({ ...BY_ID.get(rid), s: statsOf(x.id, rid) });
  const all = LEAVES(id).map(withS);
  const left = all.filter((r) => !allIn(r.s));
  const never = left.filter((r) =>
    r.s.rx ? r.s.state === "todo" : !r.s.sent,
  ).length;
  const closed = x.left < 0;
  /* each level below, top down (ABMs, then BEs): how many there are, how many still have something to do */
  const levels = [];
  for (
    let ids = kids.map((k) => k.id);
    ids.length;
    ids = ids.flatMap((i) => KIDS(i).map((k) => k.id))
  ) {
    const st = ids.map((i) => statsOf(x.id, i));
    levels.push({
      tier: BY_ID.get(ids[0]).tier,
      n: ids.length,
      left: st.filter((v) => !allIn(v)).length,
    });
  }
  /* a manager of managers: a box per manager, slowest first · a manager of BEs: one box */
  const groups = kids.some((k) => !k.rep)
    ? kids
        .map((k) => ({
          k,
          s: statsOf(x.id, k.id),
          people: LEAVES(k.id).map(withS),
        }))
        .sort((a, b) => a.s.p - b.s.p)
    : [{ k: null, people: all }];
  return (
    <div className="flex min-w-0 flex-col gap-2 border-t border-line-subtle px-3.5 py-2.5">
      <span className="flex min-h-6 items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-12 text-ds-secondary">
            <span>
              {left.length
                ? closed
                  ? "Did not finish"
                  : "Still to finish"
                : "All done"}
            </span>
            {levels.map((L, k) => (
              <span
                key={`${k}|${L.tier}`}
                className="inline-flex items-center gap-1.5"
              >
                {k ? (
                  <Icon
                    name="chevron-right"
                    size="var(--fs-6)"
                    className="text-ds-muted"
                  />
                ) : (
                  <span className="text-ds-muted">·</span>
                )}
                <span>
                  <b className={L.left ? "text-heading" : "text-success"}>
                    {L.left} of {L.n} {tierPlural(L.tier)}
                  </b>
                </span>
              </span>
            ))}
          </span>
          {left.length ? (
            <span className="flex items-center gap-2.5 text-10 text-ds-muted">
              {never ? (
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-danger-fill" />
                  <b className="text-danger-text">{never}</b> not started
                </span>
              ) : null}
              {left.length - never ? (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: toneFill("warning") }}
                  />
                  <b className={WARN}>{left.length - never}</b> part-way
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
        {left.length ? (
          <Remind label="Remind everyone still to do" why={why}>
            <span className="hidden @md/sv:inline">Remind all</span>
          </Remind>
        ) : null}
      </span>
      <div
        className={cx(
          "grid items-start gap-2",
          groups.length > 1 && "@2xl/sv:grid-cols-2",
          groups.length > 2 && "@5xl/sv:grid-cols-3",
        )}
      >
        {groups.map(({ k, s, people }) => {
          const done = people.filter((r) => allIn(r.s)).length;
          const on = !k || opened.has(k.id);
          const word = people.length === 1 ? "rep" : "reps";
          return (
            <LeftBox
              key={k ? k.id : "all"}
              id={k ? `left-${k.id}` : undefined}
              people={people}
              open={on}
              head={
                k ? (
                  <button
                    type="button"
                    onClick={() => toggle(k.id)}
                    aria-expanded={on}
                    aria-controls={`left-${k.id}`}
                    aria-label={`${k.name}, ${k.tier}, ${hqName(k)}: ${s.target ? `${s.sent} of ${s.total} prescriptions, ` : ""}${done} of ${people.length} ${word} done. ${on ? "Hide" : "Show"} the ${word}`}
                    className={cx(
                      "flex min-h-14 w-full min-w-0 items-center gap-2.5 px-3 py-2 text-left outline-none transition-colors duration-150 hover:bg-sunken/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill active:bg-sunken",
                      on && "bg-sunken/50",
                    )}
                  >
                    <Face name={k.name} brand />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
                      <span className="truncate text-13 font-semibold text-heading">
                        {k.name}
                      </span>
                      <span className="truncate text-11 text-ds-muted">
                        {k.tier} · {hqName(k)} ·{" "}
                        <span
                          className={cx(
                            done === people.length &&
                              "font-semibold text-success",
                          )}
                        >
                          {done}/{people.length} done
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-12 font-semibold tabular-nums text-heading">
                        {s.target || !s.rx ? `${s.sent} of ${s.total}` : s.pres}
                        {s.rx ? (
                          <span className="font-medium text-ds-muted"> Rx</span>
                        ) : null}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cx(
                          "flex",
                          people.length > 8 ? "w-28 gap-px" : "gap-0.5",
                        )}
                      >
                        {[...people]
                          .sort((a, b) => b.s.p - a.s.p)
                          .map((r) => (
                            <span
                              key={r.id}
                              title={r.name}
                              className={cx(
                                "h-1.5 rounded-full",
                                people.length > 8 ? "min-w-0 flex-1" : "w-3.5",
                              )}
                              style={{
                                backgroundColor: toneFill(SEG[repState(r.s)]),
                              }}
                            />
                          ))}
                      </span>
                    </span>
                    <Icon
                      name="chevron-down"
                      size="var(--fs-8)"
                      className={cx(
                        "shrink-0 text-ds-muted transition-transform duration-200 motion-reduce:transition-none",
                        on && "rotate-180",
                      )}
                    />
                  </button>
                ) : null
              }
            />
          );
        })}
      </div>
    </div>
  );
}

/* the dashboard's frame: its own card (your dashboard) or flat inside a panel (their page, beside the tree) */
function Box({ flat, children }) {
  if (flat) return <div className="flex flex-col">{children}</div>;
  return (
    <Card className="flex flex-col !p-0 shadow-[0_10px_28px_-18px_rgba(37,99,235,0.45)] ring-1 ring-brand-fill/25">
      {children}
    </Card>
  );
}
function Insight({ x, id, onScope, flat }) {
  const [more, setMore] = useState(false);
  const m = BY_ID.get(id);
  const isRep = m.rep;
  const s = statsOf(x.id, id);
  const party = x.party === "self" ? "check-ins" : `${x.party}s`;
  const sentRows = s.rows.filter((r) => r.status === "sent");
  const withIt =
    x.kind === "rx" ? sentRows.filter(hasIt).length : sentRows.length;
  const without = sentRows.length - withIt;
  const notSent = x.kind === "rx" ? 0 : s.total - s.sent;
  const base = x.kind === "rx" ? sentRows.length : s.total;
  const reps = LEAVES(id).map((r) => BY_ID.get(r));
  const hqs = [...new Set(reps.map((r) => r.hq))]
    .map((hq) => ({
      hq,
      ...statsOfReps(
        x.id,
        reps.filter((r) => r.hq === hq).map((r) => r.id),
      ),
    }))
    .sort((a, b) => b.p - a.p);
  const days = lastDays();
  const perDay = days.map((d) => sentRows.filter((r) => r.day === d).length);
  const max = Math.max(1, ...perDay);
  const best = Math.max(0, ...perDay);
  const bestAt = perDay.indexOf(best);
  const outcome = [
    {
      key: "with",
      n: withIt,
      tone: "success",
      label: x.kind === "rx" ? `With ${x.product}` : "Submitted",
      short: x.kind === "rx" ? `With ${x.product}` : "Submitted",
    },
    ...(x.kind === "rx"
      ? [
          {
            key: "without",
            n: without,
            tone: "warning",
            label: `Without ${x.product}`,
            short: "Without",
          },
        ]
      : []),
    ...(x.kind === "rx"
      ? []
      : [
          {
            key: "not",
            n: notSent,
            tone: "neutral",
            label: "Not submitted",
            short: "Not submitted",
          },
        ]),
  ];
  /* follow up: who never started, who is part-way (slowest first) — and, for one rep, the doctors still to do */
  const closed = x.left < 0;
  const why = closed
    ? `The survey closed on ${x.due}`
    : "Reminders are coming soon";
  const everyone = reps
    .map((r) => ({ ...r, s: statsOf(x.id, r.id) }))
    .sort((a, b) => a.s.p - b.s.p);
  const behind = everyone.filter((r) => !allIn(r.s));
  const pending = s.rows.filter((r) => r.status !== "sent");
  const checks = [];
  if (x.kind === "rx" && s.pres - s.found)
    checks.push({
      key: "nf",
      icon: "eye-slash",
      text: `Without ${x.product}`,
      chip: `without ${x.product}`,
      sub: `${s.pres - s.found} photos`,
    });
  if (x.kind === "rx" && s.noDate)
    checks.push({
      key: "nd",
      icon: "calendar-times",
      text: "No date on the photo",
      chip: "no date",
      sub: `${s.noDate} photos`,
    });

  const repKpi = isRep
    ? {
        label: "Last in",
        value: s.last ? `${dayLabel(s.last)}` : "—",
        sub: s.last ? "latest answer" : "nothing yet",
      }
    : null;
  const kpis =
    x.kind === "rx"
      ? [
          s.target && !isRep
            ? {
                label: "Reps done",
                value: `${s.done} of ${s.reps}`,
                sub: `target ${s.target} each`,
              }
            : { label: "Prescriptions", value: s.pres, sub: "photos sent" },
          { label: "Total", value: s.qty, sub: x.product },
          {
            label: "Found on",
            value: s.pres ? `${pct(s.found, s.pres)}%` : "—",
            sub: `${s.found} of ${s.pres} photos`,
          },
          repKpi,
        ]
      : [
          x.photos
            ? { label: "Photos", value: s.photos, sub: "with the answers" }
            : {
                label: x.left < 0 ? "Closed" : "Due",
                value: x.due,
                sub:
                  x.left < 0
                    ? "no more answers"
                    : x.left === 0
                      ? "today"
                      : `${x.left} ${x.left === 1 ? "day" : "days"} left`,
              },
          repKpi,
        ];
  const tiles = kpis.filter(Boolean);
  const cells = tiles.length + 1;

  return (
    <Box flat={flat}>
      {/* the numbers */}
      <div
        className={cx(
          "grid @xl/sv:divide-x @xl/sv:divide-line-subtle",
          "grid-cols-2",
          {
            2: "@xl/sv:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]",
            3: "@xl/sv:grid-cols-[minmax(0,1.2fr)_repeat(2,minmax(0,1fr))]",
            4: "@xl/sv:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))]",
            5: "@xl/sv:grid-cols-[minmax(0,1.2fr)_repeat(4,minmax(0,1fr))]",
          }[cells],
        )}
      >
        <Kpi
          dense={flat}
          label={x.kind === "rx" && isRep ? "Doctors" : "Submitted"}
          value={x.kind === "rx" && isRep ? s.docs : `${s.p}%`}
          sub={
            x.kind === "rx"
              ? isRep
                ? s.target
                  ? `${s.pres} of ${s.target} prescriptions`
                  : s.waiting
                    ? `${s.waiting} ${s.waiting === 1 ? "photo" : "photos"} not sent`
                    : s.docs
                      ? "everything sent"
                      : "nothing taken yet"
                : s.target
                  ? `${s.sent} of ${s.total} prescriptions`
                  : `${s.sent} of ${s.total} reps done`
              : `${s.sent} of ${s.total} ${party}`
          }
          tone={x.kind === "rx" && isRep ? undefined : s.p}
          className={cells % 2 ? "col-span-2 @xl/sv:col-span-1" : undefined}
        >
          <span
            className={
              x.kind === "rx" && isRep
                ? "hidden"
                : cells % 2
                  ? "block"
                  : "hidden @xl/sv:block"
            }
          >
            <MiniRing sent={s.sent} total={s.total} size={flat ? 32 : 40} />
          </span>
        </Kpi>
        {tiles.map((k, i) => (
          <Kpi key={k.label} dense={flat} {...k} />
        ))}
      </div>

      {/* a team: the people right under · "go straight to" */}
      {isRep ? (
        <RepDoctors x={x} id={id} why={why} onScope={onScope} />
      ) : flat ? (
        <TeamRows x={x} id={id} why={why} onScope={onScope} />
      ) : (
        <TeamList x={x} id={id} why={why} />
      )}

      {/* every doctor's outcome · by HQ · by day · (one rep: their doctors still to do) */}
      {flat ? (
        <DayChecks x={x} id={id} />
      ) : isRep ? null : (
        <>
          {/* a phone: the three charts wait under one row (open it to see them); wider: always shown */}
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
            className="flex min-h-12 items-center gap-2.5 border-t border-line-subtle px-3.5 text-left transition-colors active:bg-sunken/60 @xl/sv:hidden"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint-weak text-brand-text">
              <Icon name="chart-bar" size="var(--fs-8)" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="text-12 font-semibold text-heading">
                {more ? "Fewer numbers" : "More numbers"}
              </span>
              <span className="truncate text-10 text-ds-muted">
                Every {x.party === "self" ? "check-in" : x.party} · by HQ · by
                day
              </span>
            </span>
            <Icon
              name="chevron-down"
              size="var(--fs-8)"
              className={cx(
                "text-ds-muted transition-transform duration-200",
                more && "rotate-180",
              )}
            />
          </button>
          <div
            className={cx(
              "grid grid-cols-1 divide-y divide-line-subtle border-t border-line-subtle @2xl/sv:divide-x @2xl/sv:divide-y-0",
              !more && "@max-xl/sv:hidden",
              more && "sv-fade",
              isRep
                ? "@2xl/sv:grid-cols-2"
                : "@3xl/sv:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]",
            )}
          >
            <Mini
              title={`Every ${x.party === "self" ? "check-in" : x.party}`}
              aside={
                x.kind === "rx"
                  ? `${sentRows.length} ${sentRows.length === 1 ? "doctor" : "doctors"} · ${s.pres} Rx`
                  : `${s.sent} of ${s.total} in`
              }
            >
              {/* one bar, then the three parts as small numbers you can read at a glance */}
              <span
                className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-sunken"
                role="img"
                aria-label={outcome.map((o) => `${o.label} ${o.n}`).join(", ")}
              >
                {outcome.map((o) =>
                  o.n ? (
                    <span
                      key={o.key}
                      className="h-full first:rounded-l-full last:rounded-r-full"
                      style={{
                        width: `${(o.n / Math.max(1, base)) * 100}%`,
                        backgroundColor: toneFill(o.tone),
                      }}
                    />
                  ) : null,
                )}
              </span>
              <span
                className={cx(
                  "grid gap-1.5",
                  outcome.length === 3 ? "grid-cols-3" : "grid-cols-2",
                )}
              >
                {outcome.map((o) => (
                  <span
                    key={o.key}
                    className="flex min-w-0 flex-col gap-1 rounded-lg bg-sunken/60 px-2 py-1.5"
                  >
                    <span className="flex items-baseline gap-1">
                      <b className="text-[15px] leading-none tabular-nums text-heading">
                        {o.n}
                      </b>
                      <span className="text-10 tabular-nums text-ds-muted">
                        {pct(o.n, base)}%
                      </span>
                    </span>
                    <span className="flex min-w-0 items-start gap-1 text-10 leading-tight text-ds-muted">
                      <Dot tone={o.tone} className="mt-[3px]" />
                      <span className="min-w-0 break-words" title={o.label}>
                        {o.short}
                      </span>
                    </span>
                  </span>
                ))}
              </span>
              {checks.length ? (
                /* one quiet line: "Photos to check" + a small chip a check — the number first, then what it is */
                <span className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-line-subtle pt-2">
                  <span className="text-10 font-medium text-ds-muted">
                    Photos to check
                  </span>
                  {checks.map((c) => (
                    <span
                      key={c.key}
                      title={`${c.text}: ${c.sub}`}
                      className={cx(
                        "inline-flex max-w-full items-center gap-1 rounded-full bg-warning-wash px-2 py-0.5 text-10",
                        WARN,
                      )}
                    >
                      <Icon name={c.icon} size="var(--fs-6)" />
                      <b className="tabular-nums">{c.sub.split(" ")[0]}</b>
                      <span className="truncate">{c.chip}</span>
                    </span>
                  ))}
                </span>
              ) : null}
            </Mini>
            {!isRep ? (
              <Mini
                title="By HQ"
                aside={`${hqs.length} ${hqs.length === 1 ? "HQ" : "HQs"}`}
              >
                <span className="flex flex-col gap-2">
                  {hqs.map((h) => (
                    <span
                      key={h.hq}
                      className="grid grid-cols-[minmax(0,76px)_minmax(0,1fr)_64px] items-center gap-2.5 text-11"
                    >
                      <span className="truncate font-semibold text-heading">
                        {h.hq.replace(/^HQ-/, "")}
                      </span>
                      <span
                        className="block h-2 overflow-hidden rounded-full bg-sunken"
                        role="img"
                        aria-label={`${h.hq.replace(/^HQ-/, "")}: ${h.sent} of ${h.total} in`}
                      >
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${h.p}%`,
                            backgroundColor: toneFill(toneOf(h.p)),
                          }}
                        />
                      </span>
                      <span className="flex items-baseline justify-end gap-1">
                        <b className={cx("tabular-nums", pctText(h.p))}>
                          {h.p}%
                        </b>
                        <span className="text-10 tabular-nums text-ds-muted">
                          {h.sent}/{h.total}
                        </span>
                      </span>
                    </span>
                  ))}
                </span>
                {hqs.length > 1 && hqs[hqs.length - 1].p < 100 ? (
                  <span className="mt-auto flex min-w-0 items-center gap-1.5 rounded-lg bg-sunken/60 px-2 py-1 text-11 text-ds-secondary">
                    <Icon
                      name="arrow-down"
                      size="var(--fs-6)"
                      className="shrink-0 text-danger-text"
                    />
                    <span className="truncate">
                      Furthest behind:{" "}
                      <b className="text-heading">
                        {hqName(hqs[hqs.length - 1])}
                      </b>{" "}
                      · {hqs[hqs.length - 1].total - hqs[hqs.length - 1].sent}{" "}
                      {x.kind === "rx"
                        ? x.target
                          ? "prescriptions to go"
                          : "reps not done"
                        : `${
                            hqs[hqs.length - 1].total -
                              hqs[hqs.length - 1].sent ===
                            1
                              ? x.party === "self"
                                ? "check-in"
                                : x.party
                              : party
                          } left`}
                    </span>
                  </span>
                ) : null}
              </Mini>
            ) : null}
            <Mini
              title="By day"
              aside={
                best
                  ? `Best: ${dayLabel(days[bestAt])} · ${best}`
                  : `${dayLabel(days[0])} – ${dayLabel(days[7])}`
              }
            >
              {best ? (
                <>
                  {/* the count sits on each bar; the best day is solid, the rest lighter */}
                  <span
                    className="flex h-[58px] items-end gap-1 border-b border-line-subtle"
                    role="img"
                    aria-label={days
                      .map((d, i) => `${dayLabel(d)}: ${perDay[i]}`)
                      .join(", ")}
                  >
                    {perDay.map((n, i) => (
                      <span
                        key={days[i]}
                        title={`${dayLabel(days[i])} · ${n} submitted`}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-0.5"
                      >
                        <span
                          className={cx(
                            "text-[9px] font-semibold leading-none tabular-nums",
                            n ? "text-ds-secondary" : "text-ds-muted",
                          )}
                        >
                          {n}
                        </span>
                        <span
                          className={cx(
                            "w-full rounded-t-[4px]",
                            n ? "bg-brand-fill" : "bg-sunken",
                          )}
                          style={{
                            height: `${n ? Math.max(4, (n / max) * 44) : 2}px`,
                            opacity: n ? (i === bestAt ? 1 : 0.45) : 1,
                          }}
                        />
                      </span>
                    ))}
                  </span>
                  <span className="-mt-1.5 flex gap-1">
                    {days.map((d, i) => (
                      <span
                        key={d}
                        className={cx(
                          "flex-1 text-center text-[9px] tabular-nums",
                          i === bestAt && best
                            ? "font-semibold text-brand-text"
                            : "text-ds-muted",
                        )}
                      >
                        {dom(d)}
                      </span>
                    ))}
                  </span>
                </>
              ) : (
                <span className="grid h-[70px] place-items-center rounded-lg border border-dashed border-line-subtle text-11 text-ds-muted">
                  Nothing in yet this week
                </span>
              )}
            </Mini>
          </div>
        </>
      )}
    </Box>
  );
}

/* ======================================================================================================================
   3 · YOUR TEAM — everyone under you, as a tree: ABM › BE › each doctor. Tap anyone: their page opens beside the tree
       (on a phone: in the tree's place; ‹ Team brings you back to where you were).
   ==================================================================================================================== */
/* the guide lines: each child draws its own rounded elbow into its row (╰) and the line on to its next sibling, so
   the last child ends in a curve, not a stub. 26px = the middle of a person's row (52px). */
const LI_P =
  "relative pl-4 before:pointer-events-none before:absolute before:left-0 before:top-0 before:h-[22px] before:w-3 before:rounded-bl-[9px] before:border-b before:border-l before:border-line after:pointer-events-none after:absolute after:bottom-0 after:left-0 after:top-[22px] after:border-l after:border-line last:after:hidden";
const LI_D =
  "relative pl-4 before:pointer-events-none before:absolute before:left-0 before:top-0 before:h-[20px] before:w-3 before:rounded-bl-[9px] before:border-b before:border-l before:border-line after:pointer-events-none after:absolute after:bottom-0 after:left-0 after:top-[20px] after:border-l after:border-line last:after:hidden";

/* how far someone is: the % (coloured) over sent / total — the same on every row */
function Pct({ s }) {
  if (s.rx && !s.target)
    return (
      <span
        className="flex w-12 shrink-0 flex-col items-end gap-0.5 leading-tight"
        title={rxLine(s)}
      >
        <b className="text-[14px] tabular-nums text-heading">{s.pres}</b>
        <span className="text-10 text-ds-muted">Rx</span>
      </span>
    );
  return (
    <span
      className="flex w-12 shrink-0 flex-col items-end gap-0.5 leading-tight"
      title={s.rx ? `${s.sent} of ${s.total} prescriptions` : undefined}
    >
      <b className={cx("text-[14px] tabular-nums", pctText(s.p))}>{s.p}%</b>
      <span className="text-10 tabular-nums text-ds-muted">
        {s.sent}/{s.total}
      </span>
    </span>
  );
}

function TeamTree({ x, focus, onPick, open, setOpen }) {
  const toggle = (id, force) =>
    setOpen((o) => {
      const nx = new Set(o);
      const want = force ?? !nx.has(id);
      if (want) nx.add(id);
      else nx.delete(id);
      return nx;
    });

  const node = (m, depth) => {
    const s = statsOf(x.id, m.id);
    const isRep = m.rep;
    const kids = KIDS(m.id);
    const isOpen = !isRep && open.has(m.id);
    const on = focus === m.id;
    const st = isRep ? repStateOf(s) : teamStateOf(s);
    return (
      <li key={m.id} className={depth ? LI_P : undefined}>
        <div
          role="treeitem"
          tabIndex={0}
          data-node={m.id}
          aria-selected={on}
          aria-expanded={isRep ? undefined : isOpen}
          onClick={() => onPick(m.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onPick(m.id);
            }
            if (e.key === "ArrowRight") toggle(m.id, true);
            if (e.key === "ArrowLeft") toggle(m.id, false);
          }}
          className={cx(
            "flex min-h-[52px] scroll-my-16 cursor-pointer items-center gap-2.5 rounded-xl py-1.5 pl-2 pr-1 outline-none @md/sv:gap-3 transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand-fill",
            on
              ? "bg-brand-tint-weak ring-1 ring-inset ring-brand-fill/30"
              : "hover:bg-sunken/70",
          )}
        >
          <span className="relative shrink-0">
            <Avatar
              name={m.name}
              size="sm"
              aria-hidden="true"
              style={{ width: 32, height: 32, fontSize: 12 }}
            />
            <Dot
              tone={STATE[st][1]}
              className="absolute -bottom-0.5 -right-0.5 size-2.5 ring-2 ring-surface"
            />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
            <span
              className={cx(
                "line-clamp-2 break-words text-[14px]",
                isRep ? "font-semibold" : "font-bold",
                on ? "text-brand-text" : "text-heading",
              )}
            >
              {m.name}
            </span>
            <span className="truncate text-11 text-ds-muted">
              <b className="font-semibold text-ds-secondary">{m.tier}</b> ·{" "}
              {hqName(m)}
              {isRep ? "" : ` · ${s.reps} ${s.reps === 1 ? "rep" : "reps"}`}
            </span>
          </span>
          <Pct s={s} />
          {isRep ? (
            <span className="w-5 shrink-0 @md/sv:w-8" aria-hidden="true" />
          ) : (
            <button
              type="button"
              tabIndex={-1}
              aria-label={isOpen ? `Fold ${m.name}` : `Unfold ${m.name}`}
              onClick={(e) => {
                e.stopPropagation();
                toggle(m.id);
              }}
              className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full text-ds-muted @md/sv:mr-0 transition-colors hover:bg-surface hover:text-heading"
            >
              <Icon
                name="chevron-down"
                size="var(--fs-8)"
                className={cx(
                  "transition-transform duration-200",
                  !isOpen && "-rotate-90",
                )}
              />
            </button>
          )}
        </div>
        {isOpen ? (
          <ul
            role="group"
            className="sv-fade m-0 ml-6 flex list-none flex-col p-0"
          >
            {kids.map((k) => node(k, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <ul
      role="tree"
      aria-label={`On this survey · ${x.title}`}
      className="m-0 flex list-none flex-col gap-1 p-2"
    >
      {KIDS(ROOT).map((k) => node(k, 0))}
    </ul>
  );
}

/* where you are, as breadcrumbs: the first crumb is your team, then each level down; tap any of them to go there */
function Crumbs({ items, className }) {
  const nav = useRef(null);
  const key = items.map((c) => c.id).join("|");
  useEffect(() => {
    if (nav.current) nav.current.scrollLeft = nav.current.scrollWidth;
  }, [key]);
  return (
    <nav
      ref={nav}
      aria-label="Breadcrumb"
      className={cx(
        "min-w-0 overflow-x-auto [scrollbar-width:none]",
        className,
      )}
    >
      <ol className="m-0 flex w-max list-none items-center gap-0.5 p-0 text-12">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={c.id} className="inline-flex items-center gap-0.5">
              {i ? (
                <span aria-hidden="true" className="text-line-strong">
                  <Icon name="chevron-right" size="var(--fs-6)" />
                </span>
              ) : null}
              {last ? (
                <span
                  aria-current="page"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-tint-weak px-3 font-semibold text-brand-text"
                >
                  {c.icon ? <Icon name={c.icon} size="var(--fs-6)" /> : null}
                  {c.label}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    c.go();
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-2 font-medium text-ds-secondary transition-colors hover:bg-sunken hover:text-heading active:bg-sunken"
                >
                  {c.icon ? <Icon name={c.icon} size="var(--fs-6)" /> : null}
                  {c.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
/* the crumbs for anyone: Team › ABM › BE › doctor (short = first names, for a phone) */
function crumbsFor(focus, doc, onPick, onTeam, short) {
  const nm = (n) => (short ? n.split(" ")[0] : n);
  const chain = CHAIN(focus).filter((c) => c !== ROOT);
  return [
    { id: "team", label: "Team", icon: "sitemap", go: onTeam },
    ...chain.map((c, i) => ({
      id: c,
      label:
        i === chain.length - 1 && !doc
          ? BY_ID.get(c).name
          : nm(BY_ID.get(c).name),
      go: () => onPick(c),
    })),
    ...(doc ? [{ id: doc.id, label: doc.name }] : []),
  ];
}

/* what the little squares mean */
function Legend({ x }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-10 text-ds-muted">
      <span className="inline-flex items-center gap-1">
        <span
          className="size-[9px] rounded-[2px]"
          style={{ backgroundColor: toneFill("success") }}
        />
        {x.kind === "rx" ? `with ${x.short}` : "submitted"}
      </span>
      {x.kind === "rx" ? (
        <span className="inline-flex items-center gap-1">
          <span
            className="size-[9px] rounded-[2px]"
            style={{ backgroundColor: toneFill("warning") }}
          />
          without
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1">
        <span className="size-[9px] rounded-[2px] border border-line-strong bg-surface" />
        not submitted
      </span>
    </span>
  );
}
/* who is in the tree: the reps the survey was sent to, and their managers */
const treeLine = () => {
  const bosses = TEAM.filter((m) => !m.rep && m.id !== ROOT).length;
  return `${REPS.length} ${REPS.length === 1 ? "rep" : "reps"}${bosses ? ` · ${bosses} ${bosses === 1 ? "manager" : "managers"}` : ""}`;
};
/* the tree's title: how many people (+ the key, when there is room on the line) */
function TreeHead({ x, hint, side }) {
  return (
    <div
      className={cx(
        "flex items-center justify-between gap-x-3 gap-y-1 border-b border-line-subtle px-3.5",
        side ? "h-12 shrink-0" : "flex-wrap py-2.5",
      )}
    >
      <span className="flex min-w-0 items-baseline gap-2">
        <Eyebrow as="h2">On this survey</Eyebrow>
        <span className="truncate text-11 text-ds-muted">
          {treeLine()}
          {hint ? " · tap anyone to open" : ""}
        </span>
      </span>
      {side ? null : <Legend x={x} />}
    </div>
  );
}

/* the top of a survey you run without having its reps in your team: the survey itself, not "your dashboard" */
function SurveyHead({ x }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-tint text-brand-text">
        <Icon name="chart-bar" size="var(--fs-14)" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-10 font-semibold uppercase tracking-wide text-brand-text">
          Progress
        </span>
        <h2 className="m-0 truncate text-[17px] font-semibold leading-6 text-heading">
          {x.title}
        </h2>
        <span className="truncate text-11 text-ds-muted">
          Everyone on this survey · {treeLine()}
        </span>
      </span>
    </div>
  );
}
/* whose page this is: face, name, level, HQ (yours says "Your dashboard"); in a panel, where they stand on the right */
function PersonHead({ x, id, you, status, compact }) {
  const m = BY_ID.get(id);
  const s = statsOf(x.id, id);
  const isRep = m.rep;
  const sub = isRep
    ? s.rx
      ? `${hqName(m)} · ${rxLine(s)}`
      : `${hqName(m)} · ${s.total} ${x.party === "self" ? "check-in" : `${x.party}s`}`
    : `${hqName(m)} · ${s.reps} ${s.reps === 1 ? "rep" : "reps"}`;
  const st = isRep ? repStateOf(s) : teamStateOf(s);
  const pill =
    !isRep && s.todo && st === "progress"
      ? [`${s.todo} not started`, "warning"]
      : STATE[st];
  if (compact)
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar name={m.name} size="sm" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 leading-tight">
          <h2 className="m-0 truncate text-[15px] font-semibold text-heading">
            {m.name}
          </h2>
          <span className="truncate text-11 text-ds-muted">
            <b className="font-semibold text-ds-secondary">{m.tier}</b> · {sub}
          </span>
        </span>
        <span className="shrink-0">
          <StatusPill status={pill[1]}>{pill[0]}</StatusPill>
        </span>
      </div>
    );
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={m.name} size="md" aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-10 font-semibold uppercase tracking-wide text-brand-text">
          {you ? "Your dashboard" : isRep ? "Their doctors" : "Their team"}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <h2 className="m-0 truncate text-[17px] font-semibold leading-6 text-heading">
            {m.name}
          </h2>
          <span className="shrink-0 rounded-chip bg-surface px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-ds-secondary ring-1 ring-line">
            {m.tier}
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-11 text-ds-muted">
          <span className="truncate">{sub}</span>
          {status ? (
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-ds-secondary @md/sv:hidden">
              <Dot tone={pill[1]} />
              {pill[0]}
            </span>
          ) : null}
        </span>
      </span>
      {status ? (
        <span className="hidden shrink-0 @md/sv:block">
          <StatusPill status={pill[1]}>{pill[0]}</StatusPill>
        </span>
      ) : null}
    </div>
  );
}

/* one doctor's answer: the photos and what was read */
/* 10 Dec 2026 · a photo of an answer, fetched as the signed-in manager (survey_team action=file), kept for the page's
   life: url -> object URL | "err" */
const PHOTOS = new Map();
function usePhoto(response, url) {
  const [src, setSrc] = useState(() => PHOTOS.get(url) || null);
  useEffect(() => {
    if (!url) return undefined;
    if (PHOTOS.has(url)) {
      setSrc(PHOTOS.get(url));
      return undefined;
    }
    if (typeof API?.teamFile !== "function") {
      setSrc("err");
      return undefined;
    }
    let gone = false;
    setSrc(null);
    Promise.resolve(API.teamFile(response, url))
      .then((b) => {
        const v = b && b.size ? URL.createObjectURL(b) : "err";
        PHOTOS.set(url, v);
        if (!gone) setSrc(v);
      })
      .catch(() => {
        if (!gone) setSrc("err");
      });
    return () => {
      gone = true;
    };
  }, [response, url]);
  return src;
}
function PhotoThumb({ response, url }) {
  const src = usePhoto(response, url);
  const ok = src && src !== "err";
  return (
    <span className="relative block h-[112px] w-[84px] shrink-0 overflow-hidden rounded-lg border border-line bg-sunken">
      {ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
        />
      ) : src === "err" ? (
        <span className="grid size-full place-items-center px-1 text-center text-10 text-ds-muted">
          <Icon name="image" size="var(--fs-12)" />
          No preview
        </span>
      ) : (
        <span
          className="block size-full animate-pulse bg-line-subtle"
          aria-label="Loading the photo"
        />
      )}
      {ok ? (
        <span
          aria-hidden="true"
          className="absolute bottom-1 right-1 grid size-6 place-items-center rounded-full bg-black/55 text-white"
        >
          <Icon name="search-plus" size="var(--fs-6)" />
        </span>
      ) : null}
    </span>
  );
}
/* 10 Dec 2026 (user) · THE PHOTOS, IN THE APP'S SHEET — not a page of its own: on a phone a bottom sheet over the page
   (swipe it down, ✕, a tap outside or the phone's back button closes it and you are where you were); wider, a popup.
   The doctor's photos side by side — swipe (or ‹ › / ← →) from one to the next, dots below; each photo at the full
   width, so it can be read; under it: found or not, the line the AI read and the count. */
function SheetPhoto({ it }) {
  const src = usePhoto(it.response, it.url);
  const ok = src && src !== "err";
  return ok ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={it.title}
      className="mx-auto block h-auto max-h-[62dvh] w-full rounded-xl border border-line-subtle bg-sunken object-contain"
    />
  ) : (
    <span className="grid h-[48dvh] w-full place-items-center rounded-xl border border-line-subtle bg-sunken text-12 text-ds-muted">
      {src === "err" ? "This photo could not be loaded." : "Loading the photo…"}
    </span>
  );
}
function PhotoViewer({ items, start, onClose }) {
  const [i, setI] = useState(start);
  const strip = useRef(null);
  const go = (k) => {
    const el = strip.current;
    if (!el) return;
    const n = Math.max(0, Math.min(items.length - 1, k));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };
  /* open on the photo that was tapped */
  useEffect(() => {
    const t = setTimeout(() => {
      const el = strip.current;
      if (el) el.scrollLeft = start * el.clientWidth;
    }, 30);
    return () => clearTimeout(t);
  }, [start]);
  const it = items[i] || items[0];
  return (
    <Sheet.Root open onOpenChange={(o) => (o ? null : onClose())}>
      <Sheet.Popup surface="app">
        <Sheet.Header>
          <Sheet.Title>{it.title}</Sheet.Title>
          <Sheet.Description>{it.sub}</Sheet.Description>
          <Sheet.Close />
        </Sheet.Header>
        <Sheet.Body className="flex flex-col gap-3">
          <div className="relative">
            <div
              ref={strip}
              data-base-ui-swipe-ignore=""
              onScroll={(e) => {
                const el = e.currentTarget;
                const n = Math.round(
                  el.scrollLeft / Math.max(1, el.clientWidth),
                );
                if (n !== i) setI(n);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") go(i + 1);
                if (e.key === "ArrowLeft") go(i - 1);
              }}
              tabIndex={0}
              aria-label="Photos"
              className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {items.map((p, k) => (
                <div key={k} className="w-full shrink-0 snap-center px-0.5">
                  <SheetPhoto it={p} />
                </div>
              ))}
            </div>
            {items.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  disabled={i === 0}
                  onClick={() => go(i - 1)}
                  className="absolute left-2 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-surface/90 text-heading shadow-md transition-opacity disabled:opacity-0 sm:grid"
                >
                  <Icon name="chevron-left" size="var(--fs-10)" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  disabled={i === items.length - 1}
                  onClick={() => go(i + 1)}
                  className="absolute right-2 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-surface/90 text-heading shadow-md transition-opacity disabled:opacity-0 sm:grid"
                >
                  <Icon name="chevron-right" size="var(--fs-10)" />
                </button>
              </>
            ) : null}
          </div>
          {items.length > 1 ? (
            <div
              className="flex items-center justify-center gap-1.5"
              aria-label={`Photo ${i + 1} of ${items.length}`}
            >
              {items.map((p, k) => (
                <button
                  key={k}
                  type="button"
                  aria-label={`Photo ${k + 1}`}
                  aria-current={k === i ? "true" : undefined}
                  onClick={() => go(k)}
                  className={cx(
                    "h-2 rounded-full transition-all duration-200",
                    k === i ? "w-5 bg-brand-fill" : "w-2 bg-line-strong",
                  )}
                />
              ))}
            </div>
          ) : null}
          <div className="flex flex-col gap-2 rounded-xl bg-sunken/60 p-3">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={cx(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-12 font-semibold",
                  it.found
                    ? "bg-success-wash text-success"
                    : "bg-danger-wash text-danger-text",
                )}
              >
                <Icon name={it.found ? "check" : "times"} size="var(--fs-8)" />
                {it.found ? `${it.product} found` : `No ${it.product}`}
              </span>
              {it.count ? (
                <b className="text-13 tabular-nums text-heading">{it.count}</b>
              ) : null}
            </span>
            {it.line ? (
              <span className="flex flex-col gap-0.5">
                <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">
                  The line the AI read
                </span>
                <span className="font-mono text-12 leading-snug text-heading">
                  {it.line}
                </span>
              </span>
            ) : null}
            <span className="text-11 text-ds-muted">{it.when}</span>
          </div>
        </Sheet.Body>
      </Sheet.Popup>
    </Sheet.Root>
  );
}

function DocCard({ x, r, onPick }) {
  const [viewer, setViewer] = useState(null);
  const t = squareTone(x, r);
  const ini = r.name
    .replace(/^Dr\.?\s+/, "")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  const rx = x.kind === "rx";
  const found = rx ? r.rx.filter((p) => p.found).length : 0;
  const undated = rx ? r.rx.filter((p) => !p.date).length : 0;
  const facts = rx
    ? [
        {
          label: "Photos",
          value: r.rx.length,
          sub: `${found} with ${x.short}`,
        },
        {
          label: x.product,
          value: rxQty(r),
          sub: found ? "found in all" : "not found",
          warn: !found,
        },
        {
          label: "Submitted",
          value: r.sent,
          sub: undated ? `${undated} with no date` : "every photo dated",
          warn: undated > 0,
        },
      ]
    : [
        { label: "Answers", value: r.answers, sub: "answered" },
        {
          label: "Photos",
          value: r.photos || 0,
          sub: r.photos ? "with the answers" : "none",
        },
        {
          label: "Submitted",
          value: r.sent,
          sub: `by ${r.rep.name.split(" ")[0]}`,
        },
      ];
  return (
    <div className="flex flex-1 flex-col">
      {/* who */}
      <div className="flex min-w-0 items-center gap-3 px-3.5 py-3">
        <span
          className={cx(
            "grid size-10 shrink-0 place-items-center rounded-full text-13 font-bold",
            t === "warning"
              ? cx("bg-warning-wash", WARN)
              : "bg-success-wash text-success",
          )}
          aria-hidden="true"
        >
          {ini}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
          <span className="truncate text-[15px] font-semibold text-heading">
            {r.name}
          </span>
          <span className="text-11 text-ds-muted">
            {r.code} · {x.party} of{" "}
            <b className="font-semibold text-ds-secondary">{r.rep.name}</b>
          </span>
        </span>
        <StatusPill status={t}>
          {t === "warning" ? `No ${x.short}` : "Submitted"}
        </StatusPill>
      </div>
      {/* the answer at a glance */}
      <div className="grid grid-cols-3 divide-x divide-line-subtle border-y border-line-subtle">
        {facts.map((f) => (
          <span key={f.label} className="flex min-w-0 flex-col px-3.5 py-2">
            <span className="truncate text-10 font-semibold uppercase tracking-wide text-ds-muted">
              {f.label}
            </span>
            <b className="text-[16px] leading-5 tabular-nums text-heading">
              {f.value}
            </b>
            <span
              className={cx(
                "text-10 leading-tight",
                f.warn ? WARN : "text-ds-muted",
              )}
            >
              {f.sub}
            </span>
          </span>
        ))}
      </div>
      {/* each photo as one line: found or not, the date, how much (or the answers) */}
      <div className="p-3.5">
        {rx ? (
          <>
            {/* 10 Dec 2026 (user) · each photo as a card: the photo itself, found or not, the line the AI read, the count
               and how it was worked out, the date — tap the photo for the full view */}
            <ul className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 @lg/sv:grid-cols-2">
              {r.rx.map((ph, i) => (
                <li key={i} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setViewer(i)}
                    aria-label={`Open photo ${i + 1} of ${r.name}`}
                    className="group flex w-full min-w-0 gap-3 rounded-xl border border-line-subtle bg-surface p-2 text-left shadow-[0_1px_2px_rgba(16,24,40,0.05)] outline-none transition-[border-color,background-color,transform] duration-150 hover:border-brand-fill/50 hover:bg-brand-tint-weak/40 focus-visible:ring-2 focus-visible:ring-brand-fill active:scale-[0.99]"
                  >
                    <PhotoThumb response={r.id} url={ph.url} />
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">
                          Photo {i + 1}
                        </span>
                        <span
                          className={cx(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-10 font-semibold",
                            ph.found
                              ? "bg-success-wash text-success"
                              : "bg-danger-wash text-danger-text",
                          )}
                        >
                          <Icon
                            name={ph.found ? "check" : "times"}
                            size="var(--fs-6)"
                          />
                          {ph.found ? `${x.short} found` : `No ${x.short}`}
                        </span>
                      </span>
                      {ph.line ? (
                        <span
                          className="line-clamp-2 rounded-md bg-sunken px-2 py-1 font-mono text-[11px] leading-snug text-heading"
                          title={`The line the AI read: ${ph.line}`}
                        >
                          {ph.line}
                        </span>
                      ) : null}
                      <span className="mt-auto flex items-end justify-between gap-2">
                        <span
                          className={cx(
                            "inline-flex items-center gap-1 text-11",
                            ph.date ? "text-ds-secondary" : WARN,
                          )}
                        >
                          <Icon
                            name={ph.date ? "calendar" : "calendar-times"}
                            size="var(--fs-6)"
                          />
                          {ph.date || "No date on it"}
                        </span>
                        <span className="flex flex-col items-end leading-tight">
                          <b
                            className={cx(
                              "text-[18px] tabular-nums",
                              ph.found ? "text-heading" : "text-ds-muted",
                            )}
                          >
                            {ph.found && ph.qty != null ? ph.qty : "—"}
                          </b>
                          <span className="text-[9px] uppercase tracking-wide text-ds-muted">
                            {ph.found && ph.qty != null
                              ? ph.how === "dose x days"
                                ? "dose × days"
                                : ph.how === "written"
                                  ? "as written"
                                  : x.short
                              : x.short}
                          </span>
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {viewer != null ? (
              <PhotoViewer
                start={viewer}
                onClose={() => setViewer(null)}
                items={r.rx.map((ph, i) => ({
                  response: r.id,
                  url: ph.url,
                  title: r.name,
                  sub: `Photo ${i + 1} of ${r.rx.length} · by ${r.rep.name}`,
                  found: ph.found,
                  product: x.short,
                  when: [
                    ph.date ? `Dated ${ph.date}` : "No date on it",
                    `sent ${r.sent}`,
                  ].join(" · "),
                  line: ph.line,
                  count:
                    ph.found && ph.qty != null
                      ? `${ph.qty} ${x.short}${ph.how === "dose x days" ? " · dose × days" : ph.how === "written" ? " · as written" : ""}`
                      : "",
                }))}
              />
            ) : null}
          </>
        ) : (
          <p className="m-0 text-12 text-ds-secondary">
            {r.answers} answered
            {r.photos
              ? ` · ${r.photos} ${r.photos === 1 ? "photo" : "photos"}`
              : ""}
            . Open it in Survey Center to read the answers.
          </p>
        )}
      </div>
      {/* the rest of this BE's doctors: hop from one to the next without going back */}
      {(() => {
        const rest = ROWS[x.id][r.rep.id]
          .filter((o) => o.id !== r.id)
          .sort(byLatest);
        const inRest = rest.filter((o) => o.status === "sent");
        const notIn = rest.length - inRest.length;
        if (!rest.length) return null;
        return (
          <div className="mt-auto flex flex-col gap-2 border-t border-line-subtle px-3.5 py-3">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">
                More from {r.rep.name.split(" ")[0]}
              </span>
              {notIn ? (
                <span className="text-10 text-ds-muted">
                  {notIn} not in yet
                </span>
              ) : null}
            </span>
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {inRest.map((o) => {
                const ot = squareTone(x, o);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => onPick(o.rep.id, o.id)}
                      className="group inline-flex h-8 items-center gap-1.5 rounded-full border border-line-subtle bg-surface pl-1 pr-2.5 text-11 transition-colors hover:border-brand-fill/50 hover:bg-brand-tint-weak/50"
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-6 place-items-center rounded-full text-white"
                        style={{ backgroundColor: toneFill(ot) }}
                      >
                        <Icon
                          name={ot === "warning" ? "eye-slash" : "check"}
                          size="var(--fs-8)"
                        />
                      </span>
                      <span className="font-semibold text-heading group-hover:text-brand-text">
                        {o.name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })()}
    </div>
  );
}

/* wide: on top of their page — the breadcrumbs (Team = back to the top of the tree on the left) */
function PageBar({ id, doc, onPick, onTeam }) {
  return (
    <div className="hidden h-12 shrink-0 items-center border-b border-line-subtle px-2 @4xl/scr:flex">
      <Crumbs items={crumbsFor(id, doc, onPick, onTeam, false)} />
    </div>
  );
}

/* narrow / a phone: the team as a tree you pick from. Open, it is the tree (ABM › BE); pick anyone and it folds into
   one slim bar — who you are looking at (and the path to them) — that stays on top while their page scrolls under it. */
function TreeSelect({
  x,
  focus,
  doc,
  open,
  setOpen,
  onPick,
  expanded,
  setExpanded,
}) {
  return (
    <div className={cx("z-30", expanded ? "relative" : "sticky top-2")}>
      <Card
        className={cx(
          "overflow-hidden !p-0 transition-shadow duration-200",
          !expanded && "shadow-[0_8px_24px_-14px_rgba(15,23,42,0.45)]",
        )}
      >
        {/* tap anywhere on the bar: the tree opens / folds (a crumb still takes you to that person) */}
        <div
          onClick={() => setExpanded((v) => !v)}
          className="flex h-12 cursor-pointer select-none items-center gap-1 pl-1.5 pr-1.5 transition-colors active:bg-sunken/60"
        >
          {expanded ? (
            <span className="flex min-w-0 flex-1 items-baseline gap-2 pl-2">
              <Eyebrow as="h2">On this survey</Eyebrow>
              <span className="truncate text-11 text-ds-muted">
                {treeLine()}
              </span>
            </span>
          ) : (
            <Crumbs
              className="flex-1"
              items={crumbsFor(
                focus,
                doc,
                onPick,
                () => setExpanded(true),
                true,
              )}
            />
          )}
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "Fold the people" : "Pick a person on this survey"}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            className={cx(
              "grid size-9 shrink-0 place-items-center rounded-full transition-colors",
              expanded
                ? "bg-sunken text-heading"
                : "bg-brand-tint-weak text-brand-text",
            )}
          >
            <Icon
              name="chevron-down"
              size="var(--fs-8)"
              className={cx(
                "transition-transform duration-200",
                expanded && "rotate-180",
              )}
            />
          </button>
        </div>
        {expanded ? (
          <div className="sv-fade @container/sv border-t border-line-subtle">
            <TeamTree
              x={x}
              focus={focus}
              onPick={onPick}
              open={open}
              setOpen={setOpen}
            />
          </div>
        ) : null}
      </Card>
    </div>
  );
}

/* ======================================================================================================================
   THE ONE SCREEN — the surveys · YOUR dashboard alone on top · your team's tree under it. Tap anyone: the tree moves
   to the left, their page opens on the right (a phone: their page in its place, ‹ Team takes you back).
   ==================================================================================================================== */
function TeamScreen({ onBack }) {
  const [, setDrawn] = useState(0);
  useEffect(() => {
    redraw = () => setDrawn((n) => n + 1);
    return () => {
      redraw = () => {};
    };
  }, []);
  const [sid, setSid] = useState(() => SURVEYS[0]?.id);
  const [focus, setFocus] = useState(() => KIDS(ROOT)[0]?.id ?? ROOT);
  const [docId, setDocId] = useState(null);
  const [open, setOpen] = useState(() => new Set(firstOpen()));
  const [picking, setPicking] = useState(true);
  const x = useMemo(() => SURVEYS.find((s) => s.id === sid), [sid]);
  const doc =
    docId && focus ? ROWS[x.id][focus]?.find((r) => r.id === docId) : null;
  const root = useRef(null);
  const split = useRef(null);
  const pane = useRef(null);
  const main = () => root.current?.closest("[data-sv-scroll]");

  /* another survey: its own people. Someone on both stays open; else its first manager, with the tree to pick from */
  const change = (id) => {
    if (id === sid) return;
    showTree(id);
    setSid(id);
    setDocId(null);
    setOpen((o) => new Set([...o, ...firstOpen()]));
    if (!BY_ID.has(focus) || focus === ROOT) {
      setFocus(KIDS(ROOT)[0]?.id ?? ROOT);
      setPicking(true);
    }
  };
  /* open anyone's page (from your dashboard, the tree, the chips or the sheet): their branch opens in the tree, their
     row comes into view in it, and — if their page is not on screen — the page brings it up */
  const pick = (id, d = null, scroll = true) => {
    if (id === ROOT && !d) return;
    setPicking(false);
    setFocus(id);
    setDocId(d);
    setOpen((o) => new Set([...o, ...CHAIN(id).filter((c) => c !== ROOT)]));
    requestAnimationFrame(() => {
      const m = main();
      if (scroll && m && split.current) {
        const mt = m.getBoundingClientRect().top;
        const at = split.current.getBoundingClientRect().top - mt;
        /* lands exactly where the tree's panel sticks (12px under the top), so both panels start level */
        if (at < 0 || at > m.clientHeight * 0.4)
          m.scrollTo({
            top: m.scrollTop + at - m.clientTop - 12,
            behavior: "smooth",
          });
      }
      const pn = pane.current;
      const row = pn?.querySelector(`[data-node="${id}"]`);
      if (pn && row && pn.offsetParent) {
        const r = row.getBoundingClientRect();
        const b = pn.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom)
          pn.scrollTop += r.top - b.top - b.height / 3;
      }
    });
  };
  const tree = (
    <TeamTree x={x} focus={focus} onPick={pick} open={open} setOpen={setOpen} />
  );
  /* a phone: are you above your team (the button offers it) or in it (the button offers your dashboard)? */
  const [inTeam, setInTeam] = useState(false);
  useEffect(() => {
    const mn = root.current?.closest("[data-sv-scroll]");
    if (!mn) return undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const at = split.current
          ? split.current.getBoundingClientRect().top -
            mn.getBoundingClientRect().top
          : Infinity;
        setInTeam(at < mn.clientHeight * 0.5);
      });
    };
    onScroll();
    mn.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      mn.removeEventListener("scroll", onScroll);
    };
  }, []);
  const jump = () => {
    const mn = main();
    if (!mn) return;
    if (inTeam) mn.scrollTo({ top: 0, behavior: "smooth" });
    else if (split.current)
      mn.scrollTo({
        top:
          mn.scrollTop +
          split.current.getBoundingClientRect().top -
          mn.getBoundingClientRect().top -
          8,
        behavior: "smooth",
      });
  };
  const m = BY_ID.get(focus);

  return (
    /* "sv" is what every part sizes itself by (each panel re-sets it to its own width); "scr" is always the whole screen */
    <div
      ref={root}
      className="@container/sv min-h-full"
      style={{ containerName: "sv scr" }}
    >
      <style>{`
        @keyframes sv-fade { from { opacity: 0; transform: translateY(3px) } to { opacity: 1; transform: none } }
        @keyframes sv-pop { from { opacity: 0; transform: translateY(-4px) scale(0.98) } to { opacity: 1; transform: none } }
        @keyframes sv-in { from { opacity: 0; transform: translateX(10px) } to { opacity: 1; transform: none } }
        .sv-fade { animation: sv-fade 200ms cubic-bezier(0.22, 1, 0.36, 1) }
        .sv-pop { animation: sv-pop 160ms cubic-bezier(0.22, 1, 0.36, 1); transform-origin: top left }
        .sv-in { animation: sv-in 220ms cubic-bezier(0.22, 1, 0.36, 1) }
        @media (prefers-reduced-motion: reduce) { .sv-fade, .sv-pop, .sv-in { animation: none } }
      `}</style>
      {/* the title, then the surveys (one tab each, side-scrollable) */}
      <div className="flex flex-col gap-2.5 px-3 pt-2.5 @2xl/scr:px-5 @2xl/scr:pt-3">
        <div className="flex items-center justify-between gap-3">
          <PageTitle onBack={onBack}>Survey</PageTitle>
          <span className="flex items-center gap-3">
            <SurveySearch value={sid} onChange={change} />
          </span>
        </div>
        <SurveyPicker value={sid} onChange={change} />
      </div>

      <div className="flex flex-col gap-5 px-3 pb-24 pt-4 @2xl/scr:px-5 @4xl/scr:pb-10">
        {/* 1 · YOUR dashboard — on top; its managers open in place (the tree below opens a person) */}
        <section
          className="flex flex-col gap-2.5"
          aria-label={x.own ? "Your dashboard" : "Survey progress"}
        >
          {x.own ? (
            <PersonHead x={x} id={ROOT} you />
          ) : (
            <SurveyHead x={x} />
          )}
          <Insight key={sid} x={x} id={ROOT} onScope={pick} />
          {/* 12 Dec 2026 · the issues of your team in this survey, as numbers only (no Report here) */}
          {API ? <IssueStats api={API} campaign={sid} title={x.title} people={x.people} own={x.own} /> : null}
        </section>

        {/* 2 · YOUR TEAM — wide: the tree on the left, their page on the right. Narrow: the chips, then their page */}
        <section
          ref={split}
          aria-label="On this survey"
          className="grid items-stretch gap-3 @4xl/scr:grid-cols-[minmax(300px,340px)_minmax(0,1fr)] @4xl/scr:gap-4 @6xl/scr:grid-cols-[372px_minmax(0,1fr)]"
        >
          <aside aria-label="On this survey" className="hidden @4xl/scr:block">
            {/* as tall as their page beside it; the tree itself stays in view while the page scrolls */}
            <Card className="@container/sv flex h-full flex-col !p-0">
              <div className="sticky top-3 flex flex-col">
                <TreeHead x={x} side />
                <div
                  ref={pane}
                  className="max-h-[calc(100dvh-68px-24px-48px-37px)] overflow-y-auto overscroll-contain [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]"
                >
                  {tree}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-subtle px-3.5 py-2 text-10 text-ds-muted">
                  {Object.values(STATE).map(([label, tone]) => (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1"
                    >
                      <Dot tone={tone} />
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          </aside>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="contents @4xl/scr:hidden">
              <TreeSelect
                x={x}
                focus={focus}
                doc={doc}
                open={open}
                setOpen={setOpen}
                onPick={pick}
                expanded={picking}
                setExpanded={setPicking}
              />
            </div>
            {/* their page */}
            <Card
              aria-label={doc ? doc.name : m.name}
              className="@container/sv flex min-w-0 flex-1 flex-col !p-0"
            >
              <PageBar
                id={focus}
                doc={doc}
                onPick={pick}
                onTeam={() =>
                  pane.current?.scrollTo({ top: 0, behavior: "smooth" })
                }
              />
              <div
                key={`${sid}|${focus}|${docId}`}
                className="sv-in flex flex-1 flex-col"
              >
                {doc ? (
                  <DocCard x={x} r={doc} onPick={pick} />
                ) : (
                  <>
                    <div className="px-3.5 py-2.5">
                      <PersonHead x={x} id={focus} status compact />
                    </div>
                    <div className="border-t border-line-subtle">
                      <Insight x={x} id={focus} onScope={pick} flat />
                    </div>
                  </>
                )}
              </div>
            </Card>
          </div>
        </section>
      </div>

      {/* a phone: the jump between your dashboard and your team */}
      <div className="pointer-events-none sticky bottom-0 z-40 h-0 @4xl/scr:hidden">
        <button
          type="button"
          onClick={jump}
          className="pointer-events-auto absolute bottom-[max(16px,env(safe-area-inset-bottom))] right-4 inline-flex h-11 items-center gap-1.5 rounded-full bg-heading pl-3.5 pr-4 text-12 font-semibold text-white shadow-[0_10px_24px_-8px_rgba(15,23,42,0.55)] transition-transform active:scale-[0.96]"
        >
          <Icon name={inTeam ? "arrow-up" : "arrow-down"} size="var(--fs-8)" />
          {inTeam ? "Dashboard" : "People"}
        </button>
      </div>
    </div>
  );
}

function PageTitle({ onBack, children }) {
  return (
    <h1 className="m-0 flex items-center gap-2 text-[20px] font-semibold leading-7 text-heading">
      <button
        type="button"
        aria-label="Back"
        onClick={onBack}
        className="grid size-7 place-items-center rounded-full hover:bg-sunken"
      >
        <Icon name="chevron-left" size="var(--fs-14)" />
      </button>
      {children}
    </h1>
  );
}

/* the page around the team view: loading, nothing to show, a failure — then the view itself */
function Notice({ icon, title, text, tone }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span
        className={cx(
          "grid size-11 place-items-center rounded-full",
          tone === "danger"
            ? "bg-danger-wash text-danger-text"
            : "bg-sunken text-ds-secondary",
        )}
      >
        <Icon name={icon} size="var(--fs-14)" />
      </span>
      <b className="text-[15px] text-heading">{title}</b>
      {text ? (
        <span className="max-w-[46ch] text-12 text-ds-secondary">{text}</span>
      ) : null}
    </Card>
  );
}

export function TeamView({ api, onBack, className }) {
  const [st, setSt] = useState({ phase: "loading" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (typeof api?.team !== "function") {
      setSt({ phase: "error", error: "The team view is not available here." });
      return undefined;
    }
    let gone = false;
    setSt((o) => (o.phase === "ready" ? o : { phase: "loading" }));
    (async () => {
      try {
        const res = await api.team({ action: "surveys" });
        /* live ones first: the page opens on the survey that is running */
        const list = [...(res?.surveys || [])].sort(
          (a, b) => (a.status === "Closed") - (b.status === "Closed"),
        );
        if (!list.length) {
          if (!gone) setSt({ phase: "empty", me: res?.me });
          return;
        }
        const teams = await Promise.all(
          list.map((sv) => api.team({ action: "team", campaign: sv.campaign })),
        );
        if (gone) return;
        API = api;
        setModel(list, teams);
        setSt({ phase: "ready", v: Date.now() });
      } catch (e) {
        if (!gone)
          setSt({
            phase: "error",
            error: e?.message || "Your team could not be loaded.",
          });
      }
    })();
    return () => {
      gone = true;
    };
  }, [api, tick]);
  const leave = () => (onBack ? onBack() : window.history.back());
  return (
    <section
      data-sv-scroll
      className={cx(
        "h-full min-h-0 w-full overflow-y-auto overscroll-contain",
        className,
      )}
    >
      {st.phase === "ready" ? (
        <TeamScreen key={st.v} onBack={leave} />
      ) : (
        <div className="flex flex-col gap-3 px-4 pb-6 pt-3">
          <PageTitle onBack={leave}>Survey</PageTitle>
          {st.phase === "loading" ? (
            <Notice
              icon="spinner"
              title="Loading the surveys…"
              text="Who each one was sent to, and how far it is."
            />
          ) : st.phase === "empty" ? (
            <Notice
              icon="users"
              title={
                st.me?.team
                  ? "No survey for your team yet"
                  : "No one reports to you"
              }
              text={
                st.me?.team
                  ? `None of the ${st.me.team} people under you has been sent a survey that is live or closed.`
                  : "This view shows the surveys of the people under you in the reporting line."
              }
            />
          ) : (
            <>
              <Notice
                icon="exclamation-triangle"
                tone="danger"
                title="Your team could not be loaded"
                text={st.error}
              />
              <button
                type="button"
                onClick={() => setTick((n) => n + 1)}
                className="mx-auto inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-13 font-semibold text-heading"
              >
                <Icon name="refresh" size="var(--fs-10)" />
                Try again
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
