"use client";

/* The Leave sheet of the Actions card (17 Dec 2026, after the Elbrit calendar
   prototype): who is on leave or other work today, then the leaves waiting
   for you -- tick them, Approve, or Return with a reason (required; saved as
   a comment on the Leave Application). A decision waits a few seconds with
   Undo before it goes to the ERP; closing the sheet sends it at once. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { updateLeaveStatus } from "@calendar/components/calendar/module/leave/services/leave.service";
import { saveTodoComment } from "@calendar/components/calendar/module/todo/services/todo.service";
import { cn } from "@calendar/lib/utils";
import { spanLabel } from "@calendar/components/calendar/stack/use-today";
import { Face, INK, LINE_BTN, MAIN_BTN, Pill, ROW_CARD, SectionHead, SelectAll, StackSheet, Tick, plural } from "@calendar/components/calendar/stack/stack-ui";

const UNDO_MS = 6000;
const REASONS = ["Clashes with the monthly review", "Too many people off that day", "Not enough notice", "Please talk to me first"];
const DONE = { Approved: { label: "Approved", tone: "ok" }, Rejected: { label: "Returned", tone: "bad" } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* one person away today: the cards across the top */
function AwayCard({ a }) {
  return (
    <div role="listitem" className="flex w-[232px] shrink-0 snap-start flex-col gap-1.5 rounded-[14px] border border-[#e4e7ec] bg-white px-3 py-2.5">
      <div className="flex items-center gap-2">
        <Face name={a.name} id={a.who} size={36} className="border-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("truncate text-[14px] font-semibold leading-5", INK)}>{a.name}</span>
          <Pill tone={a.kind === "leave" ? "wait" : "info"} className="self-start">{a.pill}</Pill>
        </span>
      </div>
      <span className="flex items-center gap-1.5 rounded-lg bg-[#f5f6f8] px-2 py-1">
        <CalendarDays className="size-3.5 shrink-0 text-[#374151]" aria-hidden />
        <span className={cn("min-w-0 flex-1 truncate text-[13px] font-semibold leading-[18px]", INK)}>{spanLabel(a.from, a.to)}</span>
        <span className="shrink-0 text-[12px] leading-4 text-[#6b7280]">{a.days}</span>
      </span>
      {a.say && <p className="m-0 line-clamp-3 text-[13px] leading-[18px] text-[#374151]">{a.say}</p>}
    </div>
  );
}

/* Decisions wait UNDO_MS, then go to the ERP. -> { decided, decide, undo, flush } */
function useDecisions(updateEvent) {
  const [decided, setDecided] = useState({}); // id -> { status, reason, row }
  const timers = useRef({});
  const pending = useRef({});

  const send = useCallback(
    async (id) => {
      clearTimeout(timers.current[id]);
      delete timers.current[id];
      const d = pending.current[id];
      delete pending.current[id];
      if (!d) return;
      const { row, status, reason } = d;
      try {
        const saved = await updateLeaveStatus(row.event.erpName, status);
        updateEvent({ ...row.event, status: saved });
        if (reason) {
          await saveTodoComment({
            comment_type: "Comment",
            reference_doctype: "Leave Application",
            reference_name: row.event.erpName,
            comment_email: LOGGED_IN_USER.email,
            comment_by: LOGGED_IN_USER.name,
            content: `<p><b>Returned:</b> ${esc(reason)}</p>`,
          }).catch(() => toast.warning(`Returned, but the reason was not saved on ${row.name}'s leave.`));
        }
        setDecided((m) => (m[id] ? { ...m, [id]: { ...m[id], sent: true } } : m));
      } catch (err) {
        // ERP refused: back to waiting, with ERP's own reason
        setDecided(({ [id]: _, ...rest }) => rest);
        toast.error(`${row.name}: ${err?.message || "the leave was not updated"}`);
      }
    },
    [updateEvent]
  );
  // timers and the unmount read the latest send (updateEvent changes often)
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const decide = useCallback(
    (rows, status, reason = "") => {
      setDecided((m) => {
        const next = { ...m };
        rows.forEach((row) => (next[row.id] = { status, reason, row }));
        return next;
      });
      rows.forEach((row) => {
        pending.current[row.id] = { row, status, reason };
        timers.current[row.id] = setTimeout(() => sendRef.current(row.id), UNDO_MS);
      });
    },
    []
  );

  const undo = useCallback((id) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    delete pending.current[id];
    setDecided(({ [id]: _, ...rest }) => rest);
  }, []);

  const flush = useCallback(() => Object.keys(pending.current).forEach((id) => sendRef.current(id)), []);
  // leaving the page: nothing waits
  useEffect(() => () => flush(), [flush]);

  return { decided, decide, undo, flush };
}

export function LeaveSheet({ open, onOpenChange, team }) {
  const { updateEvent } = useCalendar();
  const { decided, decide, undo, flush } = useDecisions(updateEvent);
  const [picked, setPicked] = useState({});
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");

  // the waiting rows, and the ones decided here (they stay, with their result)
  const rows = useMemo(() => {
    const byId = new Map(team.waiting.map((w) => [w.id, w]));
    Object.entries(decided).forEach(([id, d]) => byId.set(id, d.row));
    return [...byId.values()].sort((a, b) => a.from - b.from);
  }, [team.waiting, decided]);
  const openRows = rows.filter((r) => !decided[r.id]);
  const chosen = openRows.filter((r) => picked[r.id]);
  const allOn = openRows.length > 0 && chosen.length === openRows.length;

  const close = (o) => {
    if (o) return;
    flush();
    setPicked({});
    setReturning(false);
    setReason("");
    onOpenChange(false);
  };
  const act = (status) => {
    decide(chosen, status, status === "Rejected" ? reason.trim() : "");
    setPicked({});
    setReturning(false);
    setReason("");
  };

  const sub = [team.away.length ? `${team.away.length} not in field` : null, `${openRows.length} to approve`].filter(Boolean).join(" · ");

  const footer = !chosen.length ? null : returning ? (
    <div className="flex flex-col gap-2">
      <label htmlFor="leave-return-reason" className={cn("flex items-center gap-1 text-[13px] font-semibold", INK)}>
        Reason for returning {plural(chosen.length, "request")} <span className="text-[#dc2626]">*</span>
        <span className="ml-auto text-[11px] font-medium uppercase tracking-wide text-[#6b7280]">Required</span>
      </label>
      <input
        id="leave-return-reason"
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Type a reason or tap one below"
        className="h-12 rounded-[10px] border border-[#9aa3b5] px-3 text-[15px] text-[#1b2559] outline-none focus-visible:border-[#1a4fd6] focus-visible:ring-2 focus-visible:ring-[#1a4fd6]/30"
      />
      <div role="group" aria-label="Suggested reasons" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              "h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors",
              reason === r ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#e4e7ec] bg-white text-[#374151] hover:bg-[#edeff3]"
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={LINE_BTN} onClick={() => setReturning(false)}>
          Cancel
        </button>
        <button type="button" className={MAIN_BTN} disabled={!reason.trim()} onClick={() => act("Rejected")}>
          Return {chosen.length}
        </button>
      </div>
      <p className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">Add a reason so they know what to change.</p>
    </div>
  ) : (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={LINE_BTN} onClick={() => setReturning(true)}>
          Return {chosen.length}
        </button>
        <button type="button" className={MAIN_BTN} onClick={() => act("Approved")}>
          Approve {chosen.length}
        </button>
      </div>
      <p className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
        Applies to the {chosen.length === 1 ? "1 ticked request" : `${chosen.length} ticked requests`}. You can undo for a few seconds after.
      </p>
    </div>
  );

  return (
    <StackSheet open={open} onOpenChange={close} title="Leave" sub={sub} footer={footer}>
      <div className="flex flex-col gap-4 pb-4 pt-1">
        {team.away.length > 0 && (
          <section aria-label="Leave and other work" className="flex flex-col gap-2">
            <div className="px-4">
              <SectionHead icon={CalendarDays} title="Leave and other work" pill={plural(team.away.length, "person", "people")} />
            </div>
            <div role="list" className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-pl-4 px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {team.away.map((a) => (
                <AwayCard key={a.id} a={a} />
              ))}
            </div>
          </section>
        )}

        <section aria-label="To approve" className="flex flex-col gap-2 px-4">
          <SectionHead
            icon={ClipboardCheck}
            title="To approve"
            pill={openRows.length ? `${openRows.length} waiting` : "All done"}
            tone={openRows.length ? "wait" : "ok"}
          />
          {!rows.length && <p className="m-0 px-1 text-[14px] leading-5 text-[#6b7280]">No leave is waiting for you.</p>}
          {openRows.length > 1 && (
            <SelectAll
              all={allOn}
              picked={chosen.length}
              total={openRows.length}
              onToggle={() => setPicked(allOn ? {} : Object.fromEntries(openRows.map((r) => [r.id, true])))}
            />
          )}
          {rows.map((r) => {
            const d = decided[r.id];
            const on = !!picked[r.id];
            return (
              <article key={r.id} aria-label={r.name} className={cn(ROW_CARD, on && "border-[#1a4fd6]")}>
                <div className="flex items-center gap-3">
                  {!d && <Tick on={on} label={`Select ${r.name}, ${spanLabel(r.from, r.to)}`} onToggle={() => setPicked((m) => ({ ...m, [r.id]: !on }))} />}
                  <Face name={r.name} id={r.who} size={36} className={cn("border-0", !d && "ml-2")} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("truncate text-[15px] font-semibold leading-5", INK)}>{r.name}</span>
                    <span className="text-[12px] leading-4 text-[#6b7280]">
                      {spanLabel(r.from, r.to)} · {r.event.leaveType || "leave"}
                      {Number(r.event.half_day) === 1 ? " · half day" : ""}
                    </span>
                  </span>
                  <Pill tone={d ? DONE[d.status].tone : "wait"}>{d ? DONE[d.status].label : "Waiting"}</Pill>
                </div>
                {r.event.description && (
                  <p className="m-0 line-clamp-3 text-[13px] leading-[18px] text-[#374151]">Reason: {r.event.description.replace(/<[^>]*>/g, " ").trim()}</p>
                )}
                {d?.reason && <p className="m-0 text-[13px] leading-[18px] text-[#374151]">Returned: {d.reason}</p>}
                {d && !d.sent && (
                  <button type="button" className={cn(LINE_BTN, "h-11 border-[#e4e7ec]")} onClick={() => undo(r.id)}>
                    Undo
                  </button>
                )}
              </article>
            );
          })}
        </section>
      </div>
    </StackSheet>
  );
}
