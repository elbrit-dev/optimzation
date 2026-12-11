"use client";

/* Non-reported days (19 Nov 2026): the working days the Field Expense build
   found nothing on record for. A card beside the HQ & EQ days / OS cards, and
   a sheet (the strip's own Modal, kind "nonreport"), one screen: the days as
   chips on top, the chosen day's form below (no pages, no back button), and
   the rep ticks what they did -- any mix of
     - doctor visits: an HQ, then many doctors at once (the DR Tour Plan's
       doctor picker, the doctors mapped to the rep's seats at that HQ)
     - a meeting: title and HQ
     - other work: Admin Day / Chemist Day / Conference, and its HQ
   (19 Nov 2026: no joint working, venue, time or attendees -- HQ always)
   -- sent as one request (lib/field-expenses/nonreport-days.js) to the rep's
   manager. On approval the ERP makes the events and the day is recalculated;
   a rejection says why -- and is LOP, final: the day can't be sent again (3 Dec
   2026). A day whose only work is a meeting with no HQ is here too: the rep
   gives it its HQ.
   PLANNER BLOCK (3 Dec 2026): any past working day of the running month not
   reported and not sent opens this same sheet over the Planner by itself, with
   no close (NonReportBlock); the ERP works those days out live. */

import { useEffect, useMemo, useState } from "react";
import Router from "next/router";
import { toast } from "sonner";
import { Briefcase, CalendarDays, CalendarX2, Check, ChevronRight, Home, Loader2, MapPin, MapPinned, Palmtree, Search, Stethoscope, X } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { Modal, ModalContent, ModalTitle } from "@calendar/components/ui/responsive-modal";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { useFieldExpenses } from "@calendar/components/calendar/field/field-context";
import { RHFDoctorCardSelector } from "@calendar/components/RHFDoctorCardSelector";
import { fetchDoctorsByRoles } from "@calendar/components/calendar/module/event/services/master-data.service";
import { resolveLoggedInRoleId, resolveSeatHqs } from "@calendar/lib/employeeHeirachy";
import { dayLabel } from "@calendar/lib/field-expenses/field-days";
import { DONE, OTHER_KINDS, blockingDays, dayOffDays, dayState, fetchHqless, fetchRoute, loadNonReport, sendDayOff, sendNonReport, useNonReportTasks, useNrStatus } from "@calendar/lib/field-expenses/nonreport-days";
import { useAllHqs } from "@calendar/lib/calendar/allHqs";
import { HELP_STATUS, askedText, htmlText } from "@calendar/lib/field-expenses/trip-help";
import { LeaveTypeCards } from "@calendar/components/calendar/leave/LeaveTypeCards";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { fetchEmployeeLeaveBalance, fetchProbationLeaveContext } from "@calendar/components/calendar/module/leave/services/leave.service";
import { LOP_LEAVE_TYPE, PROBATION_LEAVE_LABEL, PROBATION_LEAVE_TYPE } from "@calendar/lib/calendar/probationLeave";

const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (ym) => MONTH_LONG[Number(ym.slice(5, 7)) - 1];
const errText = (e) => e?.message || String(e);
const hqName = (hq) => String(hq || "").replace(/^HQ[-\s]*/i, "");
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

const TONE = {
  blue: "bg-blue-50 text-blue-700",
  amber: "bg-amber-50 text-amber-800",
  green: "bg-green-50 text-green-700",
  gray: "bg-gray-100 text-gray-600",
  rose: "bg-rose-100 text-rose-700",
};
const Pill = ({ tone, children, className }) => (
  <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold", TONE[tone] || TONE.gray, className)}>{children}</span>
);
const when = (s) => {
  const d = new Date(String(s || "").replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

/* the day's Tasks, by date */
const byDate = (tasks) => {
  const m = new Map();
  for (const t of tasks || []) m.set(t.date, [...(m.get(t.date) || []), t]);
  return m;
};
/* the days still to show: a day whose request the manager approved is
   gone at once (19 Nov 2026), without waiting for the month's rebuild */
const openDays = (days, map) => (days || []).filter((d) => !["done", "lop"].includes(dayState(map.get(d.date))));

/* what the day shows: not added yet / sent (the latest open Task's state) / done */
function dayPill(list) {
  const st = dayState(list);
  if (st === "none") return { tone: "rose", label: "Not added" };
  if (st === "done") return { tone: "green", label: "Approved" };
  if (st === "lop") return { tone: "rose", label: "LOP" };
  return { tone: "amber", label: "Waiting" };
}
const toAdd = (st) => st === "none";

/* ---------- the card in the strip ---------- */

export function NonReportCard() {
  const f = useFieldExpenses();
  const all = f.nonReported || [];
  const { status, tasks } = useNonReportTasks(f.month, all.length > 0);
  const map = byDate(tasks);
  const days = openDays(all, map);
  if (!days.length) return null;
  const left = days.filter((d) => toAdd(dayState(map.get(d.date)))).length;
  const sent = days.length - left;
  return (
    <button
      type="button"
      onClick={() => f.openNonReport()}
      className={cn(
        "flex w-52 shrink-0 flex-col gap-0.5 overflow-hidden rounded-xl border border-l-[3px] bg-white px-2.5 py-2 text-left shadow-sm active:opacity-80",
        left ? "border-l-amber-500" : "border-l-gray-300"
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <b className="min-w-0 flex-1 truncate text-[13px] font-bold text-gray-900">Non-reported days</b>
        {status === "loading" && !tasks.length ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" aria-hidden />
        ) : left ? (
          <Pill tone="amber" className="px-1.5 text-[9.5px]">{left} to add</Pill>
        ) : (
          <Pill tone="green" className="px-1.5 text-[9.5px]">All sent</Pill>
        )}
      </span>
      <span className="block truncate text-[11px] text-gray-500">
        {plural(days.length, "day")} with nothing paid on record
      </span>
      <span className="mt-1 flex min-w-0 items-center gap-1 border-t border-dashed pt-1 text-[11.5px] font-bold text-amber-700">
        <span className="min-w-0 flex-1 truncate">{left ? "Add doctor visits / meetings" : `${sent} with your manager`}</span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </span>
    </button>
  );
}

/* ---------- the sheet ---------- */

/* block: { month, days: [date] } -- the Planner block's days (the running month, worked out live) */
export function NonReportSheet({ block = null, top = null, onClose = null }) {
  const f = useFieldExpenses();
  const month = block ? block.month : f.month;
  const nr = useNonReportTasks(month, true);
  const map = useMemo(() => byDate(nr.tasks), [nr.tasks]);
  const source = useMemo(() => (block ? block.days.map((date) => ({ date })) : f.nonReported), [block, f.nonReported]);
  const days = openDays(source, map);
  // rejected days: LOP, final -- a line each, never a chip
  const lop = useMemo(() => [...map.entries()].filter(([, list]) => dayState(list) === "lop").map(([date, list]) => ({ date, by: list[0]?.decided_by_name })).sort((a, b) => a.date.localeCompare(b.date)), [map]);
  const isLeft = (d) => toAdd(dayState(map.get(d)));
  // the day on screen: the one asked for, else the first still to add (and
  // never one that has just been marked done)
  const [picked, setDate] = useState(() => f.sheet?.date || null);
  const date = days.some((d) => d.date === picked) ? picked : (days.find((d) => isLeft(d.date)) || days[0])?.date || null;
  // what the rep has typed, per day -- moving to another day keeps it
  const [drafts, setDrafts] = useState({});
  const draft = (date && drafts[date]) || EMPTY_DRAFT;
  const setDraft = (p) => setDrafts((all) => ({ ...all, [date]: { ...(all[date] || EMPTY_DRAFT), ...p } }));
  const left = days.filter((d) => isLeft(d.date)).length;

  // sent: clear the day and go on to the next one still to add
  const sent = () => {
    setDrafts((all) => ({ ...all, [date]: undefined }));
    const next = days.find((d) => d.date > date && isLeft(d.date)) || days.find((d) => d.date !== date && isLeft(d.date));
    if (next) setDate(next.date);
  };

  return (
    <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:shrink-0">
        {top}
        <div className={block ? "" : "pr-10"}>
          <ModalTitle className="text-[22px] font-extrabold leading-tight tracking-tight text-gray-900">Non-reported days</ModalTitle>
          <p className="mt-0.5 text-[13.5px] font-semibold text-gray-500">
            {monthName(month)} · {left ? `${left} of ${days.length} to add` : "all sent"}
          </p>
        </div>
        {nr.status === "error" && (
          <button type="button" onClick={() => loadNonReport(month, true)} className="rounded-xl bg-rose-50 px-3 py-2 text-left text-[12px] font-semibold text-rose-700">
            Couldn&apos;t load what you sent: {errText(nr.error)} — tap to try again
          </button>
        )}
        {days.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-gray-500">Nothing left here — every day is sorted.</p>
        ) : (
          <>
            {/* the days, as chips: tap one to fill it in -- no pages, no back */}
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Days">
              {days.map((r) => {
                const st = dayState(map.get(r.date));
                const d = new Date(`${r.date}T00:00:00`);
                const on = r.date === date;
                const typed = !!drafts[r.date] && KINDS.some((k) => drafts[r.date][k.type]);
                return (
                  <button
                    key={r.date}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setDate(r.date)}
                    className={cn(
                      "relative flex w-12 shrink-0 flex-col items-center rounded-xl border py-1.5 leading-none",
                      on ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white text-gray-900 active:bg-gray-50"
                    )}
                  >
                    <small className={cn("text-[9.5px] font-bold uppercase", on ? "text-blue-100" : "text-gray-500")}>{d.toLocaleDateString("en-IN", { weekday: "short" })}</small>
                    <b className="mt-0.5 text-[16px] font-extrabold">{d.getDate()}</b>
                    <span
                      className={cn(
                        "mt-1 h-1.5 w-1.5 rounded-full",
                        st === "done" ? "bg-green-500" : st === "open" ? "bg-amber-400" : typed ? "bg-blue-300" : "bg-rose-400"
                      )}
                      aria-hidden
                    />
                  </button>
                );
              })}
            </div>
            <p className="-mt-1 flex flex-wrap gap-x-3 text-[11px] font-semibold text-gray-500">
              <span className="flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-rose-400" /> to add</span>
              <span className="flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-amber-400" /> with your manager</span>
            </p>
            {lop.map((x) => (
              <p key={x.date} className="-mt-1 flex items-center gap-2 text-[11.5px] text-gray-500">
                <Pill tone="rose">LOP</Pill>
                {dayLabel(x.date)} · rejected{x.by ? ` by ${x.by}` : ""}
              </p>
            ))}
            {date && <DayBody key={date} date={date} tasks={map.get(date) || []} draft={draft} setDraft={setDraft} />}
          </>
        )}
      </div>
      {date && days.length > 0 && <SendBar month={month} date={date} tasks={map.get(date) || []} draft={draft} onSent={sent} onClose={onClose} />}
    </div>
  );
}

/* "12 doctors + 1 meeting", out of the Task's subject */
function taskSummary(t) {
  const m = /·\s*\d+\s\w+\s\d{4}\s·\s(.*?)\s—/.exec(t.subject || "");
  return m ? m[1] : "Sent";
}

/* ---------- the seats' HQs and their doctors ---------- */

const doctorCache = new Map(); // "hq|roles" -> promise

function useSeatHqs() {
  const { users, elbritRoleEdges, teamDataReady, ensureTeamData } = useCalendar();
  const f = useFieldExpenses();
  useEffect(() => {
    if (!teamDataReady) ensureTeamData?.().catch?.(() => {});
  }, [teamDataReady, ensureTeamData]);
  return useMemo(() => {
    const seats = resolveSeatHqs(elbritRoleEdges || [], resolveLoggedInRoleId(users || []));
    const hqs = [...new Set(seats.values())].sort();
    const own = f.data?.employee?.hq || null;
    if (own && !hqs.includes(own)) hqs.unshift(own);
    const rolesAt = (hq) => {
      const out = [];
      seats.forEach((h, role) => h === hq && out.push(role));
      // the rep's own seat when the team data has no edge for it
      if (!out.length && hq === own && f.data?.employee?.seat) out.push(f.data.employee.seat);
      return out.sort();
    };
    return { hqs, own: own || hqs[0] || "", rolesAt, ready: !!teamDataReady };
  }, [users, elbritRoleEdges, teamDataReady, f.data]);
}

function useHqDoctors(hq, rolesAt) {
  const roles = hq ? rolesAt(hq) : [];
  const key = `${hq}|${roles.join(",")}`;
  const [state, setState] = useState({ key: null, list: [], loading: false });
  useEffect(() => {
    if (!hq || !roles.length) {
      setState({ key, list: [], loading: false });
      return undefined;
    }
    let alive = true;
    setState((s) => ({ key, list: s.key === key ? s.list : [], loading: true }));
    if (!doctorCache.has(key)) doctorCache.set(key, fetchDoctorsByRoles(roles, hq).catch((e) => (doctorCache.delete(key), Promise.reject(e))));
    doctorCache
      .get(key)
      .then((list) => alive && setState({ key, list, loading: false }))
      .catch(() => alive && setState({ key, list: [], loading: false, error: true }));
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state : { list: [], loading: true };
}

/* ---------- one day: what was done ---------- */

/* a day's draft: each kind on (its fields) or off (null) -- any mix */
const EMPTY_DRAFT = { doctor_visit: null, other: null, leave: null, meeting_hq: null };
const blank = (type, hq) =>
  type === "doctor_visit"
    ? { hq, doctors: [], note: "" }
    : type === "leave"
      ? { leave_type: "", note: "" }
      : { other_type: "", hq, title: "", note: "" };

function entryError(type, e) {
  if (type === "meeting_hq") return e.hq ? null : "Meeting: pick its HQ";
  if (type === "doctor_visit") {
    if (!e.hq) return "Doctor visits: pick the HQ";
    if (!e.doctors.length) return "Doctor visits: pick the doctors";
  } else if (type === "leave") {
    return e.leave_type ? null : "Leave: pick the type";
  } else {
    if (!e.other_type) return "Meeting / other work: pick what it was";
    if (e.other_type === "Meeting" && e.title.trim().length < 3) return "Meeting: give it a title";
    if (e.other_type === "Conference" && e.title.trim().length < 3) return "Conference: name it";
    if (!e.hq) return `${e.other_type}: pick the HQ`;
  }
  return null;
}
const picked = (draft) =>
  KINDS.filter((k) => draft[k.type])
    .map((k) => ({ type: k.type, ...draft[k.type] }))
    // the HQ given to each HQ-less meeting (21 Nov 2026)
    .concat(Object.entries(draft.meeting_hq || {}).filter(([, hq]) => hq).map(([event, hq]) => ({ type: "meeting_hq", event, hq })));

const KINDS = [
  { type: "doctor_visit", label: "Doctor visits", hint: "Many doctors at once", Icon: Stethoscope, on: "border-blue-600 bg-blue-50 text-blue-800", dot: "bg-blue-600" },
  // a meeting is one kind of other work (21 Nov 2026)
  { type: "other", label: "Meeting / other work", hint: "Meeting, admin, chemist, conference", Icon: Briefcase, on: "border-violet-600 bg-violet-50 text-violet-800", dot: "bg-violet-600" },
  // the whole day: nothing else goes with it (21 Nov 2026)
  { type: "leave", label: "Leave", hint: "On leave that day", Icon: Palmtree, on: "border-emerald-600 bg-emerald-50 text-emerald-800", dot: "bg-emerald-600" },
];

function DayBody({ date, tasks, draft, setDraft }) {
  const seat = useSeatHqs();
  const f = useFieldExpenses();
  const row = f.dayOf(date);
  const blocked = tasks.filter((t) => !DONE.has(t.status)).length >= 3;
  // the day's meetings with no HQ: each gets its HQ here (21 Nov 2026)
  const [hqless, setHqless] = useState(null);
  useEffect(() => {
    if (!row?.hqless) return undefined;
    let alive = true;
    fetchHqless(date)
      .then((ev) => alive && setHqless(ev))
      .catch(() => alive && setHqless([]));
    return () => {
      alive = false;
    };
  }, [date, row?.hqless]);
  const setMeetHq = (ev, hq) => setDraft({ meeting_hq: { ...(draft.meeting_hq || {}), [ev]: hq } });
  // leave is the whole day: ticking it clears the rest, ticking anything else clears leave (21 Nov 2026)
  const toggle = (type) => {
    if (draft[type]) return setDraft({ [type]: null });
    if (type === "leave") return setDraft({ doctor_visit: null, other: null, meeting_hq: null, leave: blank("leave") });
    return setDraft({ [type]: blank(type, seat.own), leave: null });
  };
  const patch = (type) => (p) => setDraft({ [type]: { ...draft[type], ...p } });

  return (
    <>
      {tasks.length > 0 && (
        <div className="flex flex-col gap-2">
          <b className="text-[12.5px] font-bold text-gray-600">Sent for {dayLabel(date)}</b>
          {tasks.slice(0, 3).map((t) => (
            <SentTask key={t.name} t={t} />
          ))}
        </div>
      )}
      {blocked ? (
        <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-[12.5px] text-gray-600">Three requests are already waiting for this day — wait for your manager to decide those.</p>
      ) : (
        <>
          {hqless && hqless.length > 0 && (
            <section className="flex flex-col gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
              <span className="flex items-center gap-2">
                <i className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
                <b className="text-[13.5px] font-extrabold text-gray-900">{hqless.length > 1 ? "Meetings with no HQ" : "Meeting with no HQ"}</b>
              </span>
              <small className="-mt-1.5 text-[12px] text-gray-600">Pick where it was — it is paid once your manager approves.</small>
              {hqless.map((ev) => (
                <div key={ev.name} className="flex flex-col gap-1.5">
                  <b className="text-[13px] font-bold text-gray-800">
                    {ev.type}
                    {ev.subject && ev.subject !== ev.type ? ` · ${ev.subject}` : ""}
                  </b>
                  <HqPicker value={draft.meeting_hq?.[ev.name] || ""} onChange={(hq) => setMeetHq(ev.name, hq)} seat={seat} />
                </div>
              ))}
            </section>
          )}
          <div className="flex flex-col gap-1.5">
            <b className="text-[14px] font-extrabold text-gray-900">
              {tasks.length ? "Anything else" : "What did you do"} on {dayLabel(date)}?
            </b>
            <small className="-mt-1 text-[12px] text-gray-500">Tick all that apply — visits and a meeting together is fine. Leave is the whole day, on its own.</small>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map(({ type, label, hint, Icon, on }) => {
                const active = !!draft[type];
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggle(type)}
                    className={cn(
                      "relative flex flex-col items-start gap-1 rounded-2xl border-2 px-2.5 py-2.5 text-left transition-colors active:scale-[.98]",
                      active ? on : "border-gray-200 bg-white text-gray-700"
                    )}
                  >
                    <span className="flex w-full items-center justify-between">
                      <Icon className="h-5 w-5" aria-hidden />
                      <span className={cn("flex h-5 w-5 items-center justify-center rounded-md border-2", active ? "border-current bg-current" : "border-gray-300")}>
                        {active && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} aria-hidden />}
                      </span>
                    </span>
                    <b className="text-[13px] font-extrabold leading-tight">{label}</b>
                    <small className="text-[10.5px] font-semibold leading-tight opacity-75">{hint}</small>
                  </button>
                );
              })}
            </div>
          </div>
          {draft.doctor_visit && (
            <Section kind={KINDS[0]}>
              <DoctorFields e={draft.doctor_visit} seat={seat} onChange={patch("doctor_visit")} />
            </Section>
          )}
          {draft.other && (
            <Section kind={KINDS[1]}>
              <OtherFields e={draft.other} seat={seat} onChange={patch("other")} />
            </Section>
          )}
          {draft.leave && (
            <Section kind={KINDS[2]}>
              <small className="-mt-1 text-[12px] text-gray-600">The whole day, so nothing else goes with it. Once your manager confirms the day, it is raised as a leave application for your leave approver.</small>
              <LeaveFields e={draft.leave} onChange={patch("leave")} />
            </Section>
          )}
        </>
      )}
    </>
  );
}

const Section = ({ kind, children }) => (
  <section className="flex flex-col gap-2.5 rounded-2xl border border-gray-200 bg-white p-3">
    <span className="flex items-center gap-2">
      <i className={cn("h-2 w-2 rounded-full", kind.dot)} aria-hidden />
      <b className="text-[13.5px] font-extrabold text-gray-900">{kind.label}</b>
    </span>
    {children}
  </section>
);

/* the sticky bottom: what goes, and Send */
function SendBar({ month, date, tasks, draft, onSent, onClose = null }) {
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => setTried(false), [date]);
  // who it goes to, said before Send (21 Nov 2026)
  const [route, setRoute] = useState(null);
  useEffect(() => {
    fetchRoute().then(setRoute).catch(() => {});
  }, []);
  if (tasks.filter((t) => !DONE.has(t.status)).length >= 3) return null;
  const list = picked(draft);
  const err = list.map((e) => entryError(e.type, e)).find(Boolean);
  const nDoc = draft.doctor_visit?.doctors.length || 0;
  const nHq = Object.values(draft.meeting_hq || {}).filter(Boolean).length;
  const summary = [
    nDoc ? plural(nDoc, "doctor") : draft.doctor_visit ? "Doctor visits" : null,
    draft.other ? draft.other.other_type || "Meeting / other work" : null,
    draft.leave ? draft.leave.leave_type || "Leave" : null,
    nHq ? `HQ for ${plural(nHq, "meeting")}` : null,
  ]
    .filter(Boolean)
    .join(" + ");
  const send = async () => {
    setTried(true);
    if (!list.length || err) return;
    setBusy(true);
    try {
      const entries = list.map((e) => ({ ...e, ...(e.title != null ? { title: e.title.trim() } : {}), ...(e.note != null ? { note: e.note.trim() } : {}) }));
      const t = await sendNonReport({ month, date, entries });
      toast.success(`${dayLabel(date)} sent to ${t?.approver_names || "your manager"}`);
      setTried(false);
      onSent();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="border-t border-gray-100 bg-white/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
      {tried && (err || !list.length) && <p className="mb-2 text-[12px] font-semibold text-rose-700">{err || "Tick what you did that day"}</p>}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] text-gray-500">
            {dayLabel(date)}
            {route?.approver_names ? ` · to ${route.approver_names}` : ""}
          </span>
          <b className="block truncate text-[15px] font-extrabold text-gray-900">{summary || "Nothing ticked yet"}</b>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] shrink-0 items-center justify-center rounded-2xl border border-gray-300 bg-white px-4 text-[15px] font-bold text-gray-800 active:scale-[.98]"
          >
            Close
          </button>
        )}
        <button
          type="button"
          disabled={busy || !list.length}
          onClick={send}
          className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 text-[15px] font-bold text-white active:scale-[.98] disabled:bg-gray-200 disabled:text-gray-500"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Send
        </button>
      </div>
    </div>
  );
}

function SentTask({ t }) {
  const st =
    t.status === "Completed"
      ? { label: "Approved", tone: "green" }
      : t.status === "Cancelled"
        ? { label: "LOP", tone: "rose" }
        : HELP_STATUS[t.status]
          ? { ...HELP_STATUS[t.status], label: "Waiting" }
          : { label: t.status, tone: "gray" };
  const lines = askedText(t.description);
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2.5">
      <span className="flex items-center gap-2">
        <Pill tone={st.tone}>{st.label === "Raised" ? "Sent" : st.label}</Pill>
        <small className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-gray-500">
          {t.name} · {when(t.creation)}
        </small>
      </span>
      {lines && <p className="whitespace-pre-line text-[12.5px] leading-snug text-gray-800">{lines}</p>}
      {/* who decides / decided (21 Nov 2026) */}
      {t.status === "Completed" ? (
        <p className="rounded-lg bg-green-50 px-2.5 py-1.5 text-[12.5px] text-green-800">
          Approved by <b>{t.decided_by_name || "your manager"}</b> · {(t.entries || []).some((x) => x.type === "leave") ? "your leave application is raised — your leave approver decides it" : "added to your calendar, TA/DA updates in a few minutes"}
        </p>
      ) : t.status === "Cancelled" ? (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12.5px] text-rose-800">
          Rejected by <b>{t.decided_by_name || "your manager"}</b>
          {t.note ? ` — “${t.note}”` : ""} · LOP
        </p>
      ) : t.approver_names ? (
        <p className="text-[12px] text-gray-500">
          Waiting for <b className="text-gray-700">{t.approver_names}</b>
          {t.escalation_names ? ` · ${t.escalation_names} can decide after 2 days` : ""}
        </p>
      ) : null}
      {(t.replies || []).filter((r) => !/^(Approved|Rejected|Rejected \(LOP\)): /.test(htmlText(r.content))).map((r, i) => (
        <div key={i} className={cn("rounded-lg px-2.5 py-1.5 text-[12.5px]", r.mine ? "bg-gray-50 text-gray-700" : "bg-blue-50 text-blue-900")}>
          <b className="font-bold">{r.mine ? "You" : r.by}</b> <small className="text-[11px] text-gray-500">{when(r.at)}</small>
          <p className="whitespace-pre-line">{htmlText(r.content)}</p>
        </div>
      ))}
    </div>
  );
}

/* ---------- an entry ---------- */

const inputCls =
  "w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-[13.5px] text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const Label = ({ children, optional }) => (
  <span className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">
    {children}
    {optional && <span className="ml-1 font-semibold normal-case tracking-normal text-gray-400">optional</span>}
  </span>
);

function HqPicker({ value, onChange, seat }) {
  const { hqs } = seat;
  if (!hqs.length) return <small className="text-[12px] text-gray-500">{seat.ready ? "No HQ found for your seat" : "Loading your HQs…"}</small>;
  if (hqs.length <= 6) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {hqs.map((hq) => (
          <Chip key={hq} on={value === hq} onClick={() => onChange(hq)}>
            {hqName(hq)}
          </Chip>
        ))}
      </div>
    );
  }
  return (
    <select value={value || ""} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">Pick the HQ</option>
      {hqs.map((hq) => (
        <option key={hq} value={hq}>
          {hqName(hq)}
        </option>
      ))}
    </select>
  );
}

const Chip = ({ on, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={cn(
      "rounded-full border px-3 py-1.5 text-[12.5px] font-bold",
      on ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700 active:bg-gray-50"
    )}
  >
    {children}
  </button>
);

function OtherFields({ e, seat, onChange }) {
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {OTHER_KINDS.map((k) => (
          <Chip key={k} on={e.other_type === k} onClick={() => onChange({ other_type: k })}>
            {k}
          </Chip>
        ))}
      </div>
      {(e.other_type === "Conference" || e.other_type === "Meeting") && (
        <label className="flex flex-col gap-1">
          <Label>{e.other_type === "Meeting" ? "Title" : "Conference"}</Label>
          <input value={e.title} maxLength={140} onChange={(x) => onChange({ title: x.target.value })} placeholder={e.other_type === "Meeting" ? "e.g. Cycle meeting with ABM" : "Name of the conference"} className={inputCls} />
        </label>
      )}
      <div className="flex flex-col gap-1">
        <Label>HQ</Label>
        <HqPicker value={e.hq} onChange={(hq) => onChange({ hq })} seat={seat} />
      </div>
      <NoteField e={e} onChange={onChange} />
    </>
  );
}

/* Leave: the type, from his own balance -- the same cards and types as the leave form (on probation:
   Probationary Leave and Leave Without Pay only). 21 Nov 2026 */
function LeaveFields({ e, onChange }) {
  const [st, setSt] = useState({ loading: true, balance: null, probation: false });
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchEmployeeLeaveBalance(LOGGED_IN_USER.id).catch(() => ({})),
      fetchProbationLeaveContext(LOGGED_IN_USER.id).catch(() => ({ onProbation: false })),
    ]).then(([balance, pc]) => alive && setSt({ loading: false, balance, probation: pc?.onProbation === true }));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <>
      <div className="flex flex-col gap-1">
        <Label>Type of leave</Label>
        <LeaveTypeCards
          balance={st.balance}
          loading={st.loading}
          value={e.leave_type}
          onChange={(v) => onChange({ leave_type: v })}
          types={st.probation ? [PROBATION_LEAVE_TYPE, LOP_LEAVE_TYPE] : undefined}
          display={{ [PROBATION_LEAVE_TYPE]: { label: PROBATION_LEAVE_LABEL } }}
        />
      </div>
      <NoteField e={e} onChange={onChange} />
    </>
  );
}

const NoteField = ({ e, onChange }) => (
  <label className="flex flex-col gap-1">
    <Label optional>Note</Label>
    <textarea rows={2} value={e.note} maxLength={600} onChange={(x) => onChange({ note: x.target.value })} placeholder="Anything your manager should know" className={cn(inputCls, "resize-none")} />
  </label>
);

/* Doctor visits: the HQ, then the doctors as ONE compact row -- the long list
   (200+ doctors at an HQ) opens in its own panel over the sheet, so a meeting
   ticked with the visits sits right below and nobody scrolls past the list. */
function DoctorFields({ e, seat, onChange }) {
  const docs = useHqDoctors(e.hq, seat.rolesAt);
  const [picking, setPicking] = useState(false);
  const byId = useMemo(() => new Map(docs.list.map((d) => [d.value, d])), [docs.list]);
  const names = e.doctors.map((id) => byId.get(id)?.label || id);
  const SHOW = 4;
  return (
    <>
      <div className="flex flex-col gap-1">
        <Label>HQ</Label>
        {/* a new HQ has other doctors: the picks start again */}
        <HqPicker value={e.hq} onChange={(hq) => onChange(hq === e.hq ? {} : { hq, doctors: [] })} seat={seat} />
      </div>
      {e.hq && (
        <div className="flex flex-col gap-1">
          <Label>Doctors visited</Label>
          {docs.error ? (
            <small className="text-[12px] font-semibold text-rose-700">Couldn&apos;t load the doctors of {hqName(e.hq)} — close and open again.</small>
          ) : !docs.loading && !docs.list.length ? (
            <small className="text-[12px] text-gray-500">No doctors are mapped to your seat at {hqName(e.hq)}.</small>
          ) : (
            <button
              type="button"
              onClick={() => setPicking(true)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left active:bg-gray-50",
                e.doctors.length ? "border-blue-200 bg-blue-50/60" : "border-dashed border-blue-400 bg-white"
              )}
            >
              <Stethoscope className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
              <span className="min-w-0 flex-1">
                <b className="block text-[13.5px] font-bold text-gray-900">
                  {e.doctors.length ? `${plural(e.doctors.length, "doctor")} picked` : docs.loading ? "Loading doctors…" : `Pick doctors · ${docs.list.length} at ${hqName(e.hq)}`}
                </b>
                {names.length > 0 && (
                  <small className="block truncate text-[11.5px] text-gray-600">
                    {names.slice(0, SHOW).join(", ")}
                    {names.length > SHOW ? ` +${names.length - SHOW} more` : ""}
                  </small>
                )}
              </span>
              <span className="shrink-0 text-[12.5px] font-extrabold text-blue-700">{e.doctors.length ? "Change" : "Pick"}</span>
            </button>
          )}
        </div>
      )}
      {picking && (
        // fixed inside the sheet (its panel is transformed): covers the sheet only
        <div className="fixed inset-0 z-30 flex flex-col bg-white" role="dialog" aria-label="Pick doctors">
          <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
            <span className="min-w-0 flex-1">
              <b className="block text-[16px] font-extrabold text-gray-900">Doctors visited</b>
              <small className="block text-[12px] font-semibold text-gray-500">
                {hqName(e.hq)} · tick everyone you met
              </small>
            </span>
            {e.doctors.length > 0 && <Pill tone="blue">{e.doctors.length} picked</Pill>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            <RHFDoctorCardSelector
              value={e.doctors}
              onChange={(v) => onChange({ doctors: Array.isArray(v) ? v : v ? [v] : [] })}
              options={docs.list}
              loading={docs.loading}
              hqTerritory={e.hq}
              multiple
            />
          </div>
          <div className="border-t border-gray-100 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
            <button
              type="button"
              onClick={() => setPicking(false)}
              className={cn(
                "flex min-h-[48px] w-full items-center justify-center rounded-2xl text-[15px] font-bold active:scale-[.98]",
                e.doctors.length ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-900"
              )}
            >
              {e.doctors.length ? `Done · ${plural(e.doctors.length, "doctor")}` : "Close"}
            </button>
          </div>
        </div>
      )}
      <NoteField e={e} onChange={onChange} />
    </>
  );
}

/* the agenda's line on a non-reported day */
export function NonReportDayRow({ date }) {
  const f = useFieldExpenses();
  const { tasks } = useNonReportTasks(f.month, true);
  const list = tasks.filter((t) => t.date === date);
  const row = f.dayOf(date);
  if (["done", "lop"].includes(dayState(list))) return null;
  const pill = dayPill(list);
  return (
    <button
      type="button"
      onClick={() => f.openNonReport(date)}
      className="mx-4 mb-3 flex w-[calc(100%-2rem)] items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-left"
    >
      <CalendarX2 className="h-4 w-4 shrink-0 text-amber-700" aria-hidden />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[13.5px] font-bold text-gray-900">{row?.hqless ? "Meeting has no HQ · not paid" : "Nothing on record this day"}</b>
        <small className="block truncate text-xs text-gray-600">{list.length ? taskSummary(list[0]) : row?.hqless ? "Pick its HQ for your manager to approve" : "Add doctor visits, a meeting or other work"}</small>
      </span>
      <Pill tone={pill.tone}>{pill.label}</Pill>
    </button>
  );
}

/* ---------- the Planner block (3 Dec 2026) ----------
   Any past working day of the running month not reported and not sent: the
   sheet above opens over the Planner by itself and can't be closed until those
   days are sent. Days with the manager don't block; LOP days don't either. */
export function NonReportBlock() {
  const f = useFieldExpenses();
  const st = useNrStatus(!!f.enabled);
  const data = st.data;
  const days = blockingDays(data);
  const offs = dayOffDays(data);
  const block = useMemo(() => (data?.month ? { month: data.month, days } : null), [data?.month, days.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f.enabled || !block || data?.locked) return null;
  // the days off come after the non-reported days are sent (11 Dec 2026)
  if (!days.length) return offs.length ? <DayOffBlock offs={offs} /> : null;
  const lockAt = data.lock_at || 3;
  const run = Math.min(data.run || 0, lockAt);
  const top = data.unlocked_until ? (
    <div className="rounded-xl bg-green-50 px-3 py-2 text-[12.5px] font-semibold text-green-800">
      Unlocked by HR · send these by {dayLabel(data.unlocked_until)} or it locks again
    </div>
  ) : (
    <div className="flex flex-col gap-1.5 rounded-xl bg-amber-50 px-3 py-2">
      <b className="text-[12.5px] font-bold text-amber-800">Send to open the Planner · {lockAt} in a row locks the app</b>
      <span className="flex gap-1" aria-label={`${run} of ${lockAt} in a row`}>
        {Array.from({ length: lockAt }, (_, i) => (
          <i key={i} className={cn("h-1.5 flex-1 rounded-full", i < run ? (run >= lockAt - 1 ? "bg-amber-500" : "bg-blue-500") : "bg-gray-200")} />
        ))}
      </span>
    </div>
  );
  const cls =
    "flex flex-col overflow-hidden pb-0 data-[edge=bottom]:max-h-[90dvh]! data-[edge=center]:w-[480px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(720px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";
  // 8 Dec 2026 (the owner): the rep may leave -- Close (or a swipe / back) goes to the home
  // page; the Planner stays blocked and the sheet opens again next time
  const home = () => Router.push("/");
  return (
    <Modal open onOpenChange={(o) => !o && home()}>
      <ModalContent className={cls} hideClose>
        <NonReportSheet block={block} top={top} onClose={home} />
      </ModalContent>
    </Modal>
  );
}

/* ---------- days off after an outstation day (11 Dec 2026, the user) ----------
   "Where were you on your day off?" -- over the Planner, after the non-reported
   days: one answer per day off, counted at once (no approval). Close goes home;
   the Planner stays blocked and this opens again next time. */
const dShort = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return `${d.toLocaleDateString("en-IN", { weekday: "short" })} ${d.getDate()}`;
};
const dLong = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return `${dShort(iso)} ${d.toLocaleDateString("en-IN", { month: "short" })}`;
};
const offTag = (kind) => (/holiday/i.test(kind) ? "Holiday" : /leave/i.test(kind) ? "Leave" : "Off");

function DayOffBlock({ offs }) {
  const home = () => Router.push("/");
  const cls =
    "flex flex-col overflow-hidden pb-0 data-[edge=bottom]:max-h-[90dvh]! data-[edge=center]:w-[480px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(720px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";
  return (
    <Modal open onOpenChange={(o) => !o && home()}>
      <ModalContent className={cls} hideClose>
        <DayOffSheet offs={offs} onClose={home} />
      </ModalContent>
    </Modal>
  );
}

/* "Another HQ": search-as-you-type, in the sheet. The phone's own <select> was a
   full-screen list of every town in India with no search. */
function TownSearch({ hqs, value, onPick, suggest = [] }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(!value);
  const towns = useMemo(() => hqs.map((h) => ({ value: h.value, name: hqName(h.label) })), [hqs]);
  const byName = useMemo(() => new Map(towns.map((t) => [t.name.toLowerCase(), t])), [towns]);
  const picks = [...new Set(suggest.map((s) => String(s).toLowerCase()))].map((s) => byName.get(s)).filter(Boolean);
  const term = q.trim().toLowerCase();
  const hits = useMemo(() => {
    if (!term) return towns;
    const starts = towns.filter((t) => t.name.toLowerCase().startsWith(term));
    const has = towns.filter((t) => !t.name.toLowerCase().startsWith(term) && t.name.toLowerCase().includes(term));
    return [...starts, ...has];
  }, [towns, term]);
  const chosen = towns.find((t) => t.value === value);
  const pick = (t) => {
    onPick(t.value);
    setQ("");
    setOpen(false);
  };

  if (!open && chosen) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2">
        <MapPinned className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
        <b className="min-w-0 flex-1 truncate text-[14px] font-bold text-gray-900">{chosen.name}</b>
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-bold text-blue-700 active:bg-blue-100">
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600">
        <Search className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search town"
          aria-label="Search town"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[16px] font-semibold text-gray-900 outline-none placeholder:font-normal placeholder:text-gray-400 [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 active:bg-gray-100">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </label>
      {!term && picks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picks.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => pick(t)}
              className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-bold active:scale-[.98]", t.value === value ? "border-blue-600 bg-blue-600 text-white" : "border-blue-200 bg-blue-50 text-blue-700")}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              {t.name}
            </button>
          ))}
        </div>
      )}
      <div className="max-h-56 overflow-y-auto overscroll-contain rounded-xl border border-gray-200" role="listbox" aria-label="Towns">
        {!towns.length ? (
          <p className="flex items-center gap-2 px-3 py-3 text-[13px] text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading towns…
          </p>
        ) : !hits.length ? (
          <p className="px-3 py-3 text-[13px] text-gray-500">No town matches “{q.trim()}”</p>
        ) : (
          hits.map((t) => {
            const on = t.value === value;
            return (
              <button
                key={t.value}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => pick(t)}
                className={cn("flex w-full items-center gap-2 border-b border-gray-100 px-3 py-2.5 text-left text-[14px] last:border-b-0", on ? "bg-blue-50 font-bold text-blue-700" : "font-semibold text-gray-900 active:bg-gray-50")}
              >
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                {on && <Check className="h-4 w-4 shrink-0" aria-hidden />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

function DayOffSheet({ offs, onClose }) {
  // how many there were when the sheet opened: the bar fills as they are answered
  const [total] = useState(offs.length);
  const [picked, setPicked] = useState(null);
  const cur = offs.find((x) => x.date === picked) || offs[0];
  const [answers, setAnswers] = useState({}); // date -> { choice, hq }
  const ans = answers[cur.date] || {};
  const setAns = (p) => setAnswers((a) => ({ ...a, [cur.date]: { ...(a[cur.date] || {}), ...p } }));
  const hqs = useAllHqs(ans.choice === "hq");
  const [busy, setBusy] = useState(false);
  const done = Math.max(0, total - offs.length);
  const town = cur.before?.town || "the outstation HQ";
  const homeTown = cur.home || "your HQ";
  const month = monthName(cur.date.slice(0, 7));
  const ready = ans.choice && (ans.choice !== "hq" || ans.hq);
  const summary = ans.choice === "stayed" ? `Stayed in ${town}` : ans.choice === "home" ? `Base HQ · ${homeTown}` : ans.choice === "hq" ? (ans.hq ? `At ${hqName(ans.hq)}` : "Pick the town") : "Not answered";

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await sendDayOff({ date: cur.date, choice: ans.choice, hq: ans.choice === "hq" ? ans.hq : null });
      toast.success(`${dLong(cur.date)} saved`);
      setPicked(null);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const opts = [
    { id: "stayed", icon: MapPin, title: `Stayed in ${town}`, sub: "Part of the trip, no travel" },
    { id: "home", icon: Home, title: `Base HQ · ${homeTown}`, sub: `Your HQ — trip ended ${dShort(cur.before?.date || cur.date)}` },
    { id: "hq", icon: MapPinned, title: "Another HQ", sub: "Pick the town" },
  ];

  return (
    <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:shrink-0">
        <div className="flex flex-col gap-1.5 rounded-xl bg-amber-50 px-3 py-2">
          <b className="text-[12.5px] font-bold text-amber-800">Answer to open the Planner · it decides where your trip ends</b>
          <span className="flex gap-1" aria-label={`${done} of ${total} answered`}>
            {Array.from({ length: total }, (_, i) => (
              <i key={i} className={cn("h-1.5 flex-1 rounded-full", i < done ? "bg-amber-500" : "bg-gray-200")} />
            ))}
          </span>
        </div>
        <div>
          <ModalTitle className="text-[22px] font-extrabold leading-tight tracking-tight text-gray-900">Where were you on your day off?</ModalTitle>
          <p className="mt-0.5 text-[13.5px] font-semibold text-gray-500">
            {month} · {offs.length === 1 ? "1 to answer" : `${offs.indexOf(cur) + 1} of ${offs.length} to answer`}
          </p>
        </div>
        {offs.length > 1 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Days off">
            {offs.map((x) => {
              const d = new Date(`${x.date}T00:00:00`);
              const on = x.date === cur.date;
              return (
                <button
                  key={x.date}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPicked(x.date)}
                  className={cn(
                    "relative flex w-12 shrink-0 flex-col items-center rounded-xl border py-1.5 leading-none",
                    on ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white text-gray-900 active:bg-gray-50"
                  )}
                >
                  <small className={cn("text-[9.5px] font-bold uppercase", on ? "text-blue-100" : "text-gray-500")}>{d.toLocaleDateString("en-IN", { weekday: "short" })}</small>
                  <b className="mt-0.5 text-[16px] font-extrabold">{d.getDate()}</b>
                  <small className={cn("mt-0.5 text-[9px] font-bold", on ? "text-blue-100" : "text-gray-500")}>{offTag(x.kind)}</small>
                  {answers[x.date]?.choice && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-blue-300" aria-hidden />}
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-[12.5px] text-gray-700">
          {cur.before?.date && (
            <span className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
              <span className="min-w-0 truncate">
                {dShort(cur.before.date)} · you ended the day in <b className="font-bold text-gray-900">{town}</b>
              </span>
            </span>
          )}
          <span className="flex items-center gap-2">
            <CalendarDays className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
            <span className="min-w-0 truncate">
              {dShort(cur.date)} · {String(cur.kind || "day off").toLowerCase()}
            </span>
          </span>
          {cur.after?.date && cur.after?.town && (
            <span className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
              <span className="min-w-0 truncate">
                {dShort(cur.after.date)} · you started from <b className="font-bold text-gray-900">{cur.after.town}</b>
              </span>
            </span>
          )}
        </div>
        <div>
          <b className="block text-[15px] font-extrabold text-gray-900">Which HQ were you in on {dLong(cur.date)}?</b>
          <small className="block text-[12px] text-gray-500">Days off count in your trip only if you stayed away.</small>
        </div>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Where you were">
          {opts.map((o) => {
            const on = ans.choice === o.id;
            const Icon = o.icon;
            return (
              <div key={o.id} className={cn("rounded-2xl border bg-white", on ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200")}>
                <button type="button" role="radio" aria-checked={on} onClick={() => setAns({ choice: o.id })} className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-gray-50">
                  <Icon className={cn("h-5 w-5 shrink-0", on ? "text-blue-600" : "text-gray-500")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[14px] font-bold text-gray-900">{o.title}</b>
                    <small className="block truncate text-[12px] text-gray-500">{o.sub}</small>
                  </span>
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", on ? "border-blue-600" : "border-gray-300")} aria-hidden>
                    {on && <i className="h-2.5 w-2.5 rounded-full bg-blue-600" />}
                  </span>
                </button>
                {o.id === "hq" && on && (
                  <div className="px-3 pb-3">
                    <TownSearch
                      key={cur.date}
                      hqs={hqs}
                      value={ans.hq || ""}
                      onPick={(hq) => setAns({ hq })}
                      // the towns either side of the day off come first: the usual answer
                      suggest={[cur.after?.town, cur.before?.town].filter((t) => t && t !== homeTown)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="border-t border-gray-100 bg-white/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] text-gray-500">
              {dLong(cur.date)} · {String(cur.kind || "day off").toLowerCase()}
            </span>
            <b className="block truncate text-[15px] font-extrabold text-gray-900">{summary}</b>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] shrink-0 items-center justify-center rounded-2xl border border-gray-300 bg-white px-4 text-[15px] font-bold text-gray-800 active:scale-[.98]"
          >
            Close
          </button>
          <button
            type="button"
            disabled={busy || !ready}
            onClick={save}
            className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 text-[15px] font-bold text-white active:scale-[.98] disabled:bg-gray-200 disabled:text-gray-500"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
