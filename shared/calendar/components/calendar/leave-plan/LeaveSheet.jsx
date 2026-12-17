"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DESKTOP_ONLY, PhoneBack } from "@calendar/components/calendar/meeting/sheet-chrome";
import { format, startOfDay } from "date-fns";
import { Camera, Check, ChevronDown, Minus, Plus, X } from "lucide-react";
import { Modal, ModalContent, ModalTitle } from "@calendar/components/ui/responsive-modal";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { TAG_FORM_CONFIG } from "@calendar/lib/calendar/form-config";
import { BACKDATE_TYPES, isBackdateOpen } from "@calendar/lib/calendar/backdate";
import {
  dayLabel,
  daysLabel,
  firstWorkingDay,
  halfAllowed,
  kindName,
  leaveRequest,
  leaveTypeOptions,
  longestFor,
  needsCertificate,
  ownLeaveOverlap,
  probationTaken,
  reasonsFor,
  skippedLabel,
} from "@calendar/lib/calendar/leavePlan";
import { cn } from "@calendar/lib/utils";
import { useLeaveContext } from "./useLeaveContext";
import { submitLeave } from "./submitLeave";

/* Leave -- the Planner's leave request (step 7 of the Dec 2026 reference).
   Opened from the "+" bar's Leave entry and the event form's Leave chip for a
   new leave. Type cards with what is left, a day stepper that counts working
   days only, a half day for head office, the certificate sick leave needs,
   and a reason picked or typed. ERP still decides: balance, approvers and
   probation are the event form's rules. Editing a leave stays in that form. */

const SHEET_CLASS =
  "flex flex-col overflow-hidden p-0 pb-0 after:hidden data-[edge=bottom]:h-dvh! data-[edge=bottom]:max-h-dvh! data-[edge=center]:w-[480px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(780px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";
const H2 = "m-0 text-[15px] font-semibold leading-5 text-[#1b2559]";
const MUTED = "m-0 text-[12px] leading-4 text-[#6b7280]";
const SOFT_BTN = "transition-colors duration-150 hover:bg-[#edeff3] active:bg-[#edeff3] motion-reduce:transition-none";
const MAIN_BTN = "h-12 rounded-[10px] bg-[#1a4fd6] text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#1a4fd6]";
const CERT_AFTER = TAG_FORM_CONFIG[TAG_IDS.LEAVE]?.leave?.medicalCertificateAfterDays ?? 2;
const chip = (on) => (on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#9aa3b5] bg-white text-[#374151]");

export default function LeaveSheet({ open, onOpenChange, date }) {
  const { users = [], elbritRoleEdges = [], allEvents, addEvent, updateEvent } = useCalendar();
  const ctx = useLeaveContext(open, users, elbritRoleEdges);
  const { balance, probation, holidays, headOffice } = ctx;

  const [day, setDay] = useState(() => startOfDay(date ?? new Date()));
  const [type, setType] = useState(null);
  const [whole, setWhole] = useState(1);
  const [half, setHalf] = useState(false);
  const [halfOn, setHalfOn] = useState("last");
  const [reason, setReason] = useState({ text: "Personal work", picked: true, type: "Casual Leave" });
  const [certificate, setCertificate] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(null);
  const dateInput = useRef(null);
  const fileInput = useRef(null);

  const taken = useMemo(() => probationTaken(probation, sent?.erpName), [probation, sent?.erpName]);
  const from = useMemo(() => firstWorkingDay(day, holidays), [day, holidays]);
  const options = useMemo(
    () => (ctx.loading ? [] : leaveTypeOptions({ balance, probation, taken, holidays, day: from })),
    [ctx.loading, balance, probation, taken, holidays, from]
  );
  const option = options.find((o) => o.type === type) ?? null;

  // The first type with something left, once the balance is in.
  useEffect(() => {
    if (!type && options.length) setType((options.find((o) => !o.off) ?? options[0]).type);
  }, [options, type]);

  const canHalf = halfAllowed(type, headOffice);
  const halfSet = canHalf && half;
  const most = longestFor(option);
  const wholeMin = halfSet ? 0 : 1;
  const wholeMax = Math.max(wholeMin, Math.floor(most - (halfSet ? 0.5 : 0)));
  const count = Math.max(wholeMin, Math.min(whole, wholeMax));
  const days = count + (halfSet ? 0.5 : 0);

  const request = useMemo(
    () => leaveRequest({ type, from, whole: count, half: halfSet, halfOn, holidays, probation, taken, balance }),
    [type, from, count, halfSet, halfOn, holidays, probation, taken, balance]
  );
  const { to, span } = request;
  const range = span === 1 ? dayLabel(from) : `${dayLabel(from)} to ${dayLabel(to)}`;
  const skipped = skippedLabel(from, to, holidays);
  const movedFrom = from.getTime() !== day.getTime() ? `${format(day, "EEE d MMM")} is a day off` : "";

  const reasons = reasonsFor(type, days);
  // A picked reason that does not fit the new type is dropped; a typed one stays.
  const reasonText = reason.picked && reason.type && reason.type !== type && !reasons.includes(reason.text) ? "" : reason.text;
  const needCert = needsCertificate(type, days, CERT_AFTER);

  const pastClosed = from < startOfDay(new Date()) && !isBackdateOpen(from, new Date(), BACKDATE_TYPES.LEAVE);
  const overlap = ownLeaveOverlap(allEvents, LOGGED_IN_USER.id, from, to, sent?.erpName);
  const tooMany = !!option && option.available != null && !request.split && days > most;
  const blocked =
    ctx.loading || ctx.failed || !option || option.off || pastClosed || !!overlap || tooMany || !reasonText.trim() || (needCert && !certificate);

  const lower = kindName(type).toLowerCase();
  const hint = ctx.loading
    ? "Reading your leave balance…"
    : ctx.failed
      ? "Your leave balance could not be read."
      : !option
        ? "Pick a leave type."
        : option.off
          ? `No ${lower} left. Pick another type.`
          : pastClosed
            ? `${dayLabel(from)} is past and not open for leave. Pick today or a later day.`
            : overlap
              ? `You already have ${overlap.leaveType || "leave"} on these days.`
              : tooMany
                ? `Only ${most} ${most === 1 ? "day" : "days"} of ${lower} can be taken.`
                : !reasonText.trim()
                  ? "Type or pick a reason to send."
                  : needCert && !certificate
                    ? "Add the medical certificate to send."
                    : request.split
                      ? `${daysLabel(request.split.paidDays)} of ${lower} and ${daysLabel(request.split.lopDays).toLowerCase()} without pay.`
                      : `${daysLabel(days)} of ${lower}.${option.available != null ? ` ${daysLabel(option.available - days).toLowerCase()} left after this.` : ""}`;

  const pickType = (next) => {
    if (next.off) return;
    setType(next.type);
    setError("");
  };
  const pickDay = (value) => {
    if (!value) return;
    const [y, m, d] = value.split("-").map(Number);
    setDay(new Date(y, m - 1, d));
    setError("");
  };
  const openDayPicker = () => {
    const input = dateInput.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
      input.click();
    }
  };

  const send = async () => {
    if (blocked || sending) return;
    setSending(true);
    setError("");
    try {
      const result = await submitLeave(
        {
          type,
          from,
          to,
          half: halfSet,
          halfDayPosition: request.halfDayPosition,
          reason: reasonText.trim(),
          split: request.split,
          certificate: certificate?.uploaded ? null : certificate?.file ?? null,
        },
        { erpName: sent?.erpName ?? null, holidays, shareWith: ctx.shareWith }
      );
      result.events.forEach((event) => (sent?.erpName ? updateEvent(event) : addEvent(event)));
      if (certificate && !result.certFailed) setCertificate({ ...certificate, uploaded: true });
      setSent({
        erpName: result.names.length === 1 ? result.names[0] : null,
        typeName: kindName(type),
        line: `${range} · ${daysLabel(days).toLowerCase()}`,
        parts: request.split?.parts ?? null,
        certFailed: result.certFailed,
        changing: false,
      });
    } catch (err) {
      err.events?.forEach((event) => addEvent(event));
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const editing = !sent || sent.changing;

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className={SHEET_CLASS} hideClose>
        <header className="flex shrink-0 items-center gap-1 bg-[#f5f6f8] py-2 pl-5 pr-2 max-md:pl-2">
          <PhoneBack onClick={() => onOpenChange(false)} />
          <ModalTitle className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">
            Leave
          </ModalTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", DESKTOP_ONLY, SOFT_BTN)}
          >
            <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {editing ? (
            <div className="flex flex-col gap-3 p-4">
              <div className="flex min-h-6 items-center justify-between gap-2">
                <h2 className={H2}>Leave type</h2>
                {option && (
                  <span className="max-w-[62%] shrink-0 truncate rounded-full bg-[#eaf0ff] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] text-[#1b2559]">
                    {option.name}
                  </span>
                )}
              </div>

              {ctx.loading ? (
                <div className="grid grid-cols-2 gap-2" aria-busy="true" aria-label="Reading your leave balance">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-[60px] animate-pulse rounded-[10px] bg-[#f5f6f8] motion-reduce:animate-none" />
                  ))}
                </div>
              ) : ctx.failed ? (
                <div role="alert" className="flex items-center gap-3 rounded-[10px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3">
                  <p className="m-0 flex-1 text-[13px] leading-[18px] text-[#991b1b]">Your leave balance could not be read.</p>
                  <button type="button" onClick={ctx.retry} className="h-11 rounded-[10px] px-3 text-[14px] font-medium text-[#1a4fd6] hover:bg-white">
                    Try again
                  </button>
                </div>
              ) : (
                <div role="radiogroup" aria-label="Leave type" className="grid grid-cols-2 gap-2">
                  {options.map((o) => {
                    const on = o.type === type;
                    return (
                      <button
                        key={o.type}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-disabled={o.off || undefined}
                        onClick={() => pickType(o)}
                        className={cn(
                          "flex h-[60px] min-w-0 flex-col justify-center gap-0.5 rounded-[10px] border px-3.5 text-left transition-colors duration-150 motion-reduce:transition-none",
                          on ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#9aa3b5] bg-white hover:bg-[#f5f6f8]",
                          o.off && "cursor-not-allowed opacity-50 hover:bg-white"
                        )}
                      >
                        <span className="max-w-full truncate text-[15px] font-semibold leading-5 text-[#1b2559]">{o.name}</span>
                        <span className="text-[12px] font-medium leading-4 tabular-nums text-[#374151]">{o.left}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <h2 className={cn(H2, "mt-3")}>How many days</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="One day less"
                  disabled={count <= wholeMin}
                  onClick={() => setWhole(Math.max(wholeMin, count - 1))}
                  className={cn("flex size-12 shrink-0 items-center justify-center rounded-[10px] bg-[#f5f6f8] text-[#374151] disabled:cursor-not-allowed disabled:opacity-50", SOFT_BTN)}
                >
                  <Minus className="size-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <div aria-live="polite" className="relative flex min-w-0 flex-1 flex-col items-center">
                  <span className="text-[18px] font-semibold leading-6 tabular-nums text-[#1b2559]">{daysLabel(days)}</span>
                  <button
                    type="button"
                    onClick={openDayPicker}
                    aria-label={`${range}. Change the first day`}
                    className="relative inline-flex max-w-full items-center gap-1 rounded-md px-1 text-center text-[13px] font-medium leading-[18px] tabular-nums text-[#374151] underline decoration-[#9aa3b5] decoration-dotted underline-offset-4 hover:text-[#1a4fd6]"
                  >
                    <span className="truncate">{range}</span>
                    <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                  </button>
                  <input
                    ref={dateInput}
                    type="date"
                    tabIndex={-1}
                    aria-hidden="true"
                    value={format(day, "yyyy-MM-dd")}
                    onChange={(e) => pickDay(e.target.value)}
                    className="pointer-events-none absolute size-px opacity-0"
                  />
                  {(skipped || movedFrom) && (
                    <span className="text-center text-[12px] leading-4 text-[#6b7280]">{[movedFrom, skipped].filter(Boolean).join(" · ")}</span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="One day more"
                  disabled={count >= wholeMax}
                  onClick={() => setWhole(Math.min(wholeMax, count + 1))}
                  className={cn("flex size-12 shrink-0 items-center justify-center rounded-[10px] bg-[#f5f6f8] text-[#374151] disabled:cursor-not-allowed disabled:opacity-50", SOFT_BTN)}
                >
                  <Plus className="size-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              {canHalf && (
                <button
                  type="button"
                  aria-pressed={halfSet}
                  onClick={() => {
                    setHalf(!halfSet);
                    if (halfSet) setWhole(Math.max(1, count));
                  }}
                  className={cn(
                    "flex h-12 w-full items-center gap-3 rounded-[10px] border px-4 text-left transition-colors duration-150 motion-reduce:transition-none",
                    halfSet ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#e4e7ec] bg-white hover:bg-[#f5f6f8]"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-md border-[1.5px] text-white",
                      halfSet ? "border-[#1a4fd6] bg-[#1a4fd6]" : "border-[#9aa3b5] bg-white"
                    )}
                  >
                    {halfSet && <Check className="size-4" strokeWidth={2.5} />}
                  </span>
                  <span className="flex-1 text-[16px] font-semibold leading-[22px] text-[#1b2559]">Add a half day</span>
                  {halfSet && (
                    <span className="text-[13px] font-medium leading-[18px] tabular-nums text-[#374151]">
                      on {dayLabel(span > 1 && halfOn === "first" ? from : to)}
                    </span>
                  )}
                </button>
              )}
              {halfSet && span > 1 && (
                <div role="radiogroup" aria-label="Which day is the half day" className="flex gap-2">
                  {[
                    { k: "first", which: "First day", d: from },
                    { k: "last", which: "Last day", d: to },
                  ].map((h) => (
                    <button
                      key={h.k}
                      type="button"
                      role="radio"
                      aria-checked={halfOn === h.k}
                      onClick={() => setHalfOn(h.k)}
                      className={cn("flex h-14 min-w-0 flex-1 flex-col items-center justify-center rounded-[10px] border px-2 transition-colors duration-150", chip(halfOn === h.k))}
                    >
                      <span className="text-[12px] leading-4">{h.which}</span>
                      <span className="text-[15px] font-semibold leading-5 tabular-nums">{dayLabel(h.d)}</span>
                    </button>
                  ))}
                </div>
              )}

              {type === "Sick Leave" && !needCert && (
                <p className={MUTED}>Sick leave of more than {CERT_AFTER} days needs a medical certificate.</p>
              )}
              {needCert && (
                <section aria-label="Medical certificate" className="mt-1 flex flex-col gap-2 rounded-xl border border-[#e4e7ec] px-4 py-3">
                  <div className="flex items-center gap-3">
                    <h3 className="m-0 min-w-0 flex-1 text-[16px] font-semibold leading-[22px] text-[#1b2559]">Medical certificate</h3>
                    <span
                      role="status"
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-[3px] text-[13px] font-medium leading-[18px]",
                        certificate ? "bg-[#dcfce7] text-[#15803d]" : "bg-[#fde68a] text-[#1b2559]"
                      )}
                    >
                      {certificate ? "Added" : "Required"}
                    </span>
                  </div>
                  <p className="m-0 text-[13px] leading-[18px] text-[#374151]">
                    {certificate ? certificate.file.name : `Sick leave of more than ${CERT_AFTER} days needs a medical certificate.`}
                  </p>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setCertificate({ file, uploaded: false });
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => (certificate ? setCertificate(null) : fileInput.current?.click())}
                    className={cn("flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151]", SOFT_BTN)}
                  >
                    {certificate ? <X className="size-5" aria-hidden="true" /> : <Camera className="size-5" aria-hidden="true" />}
                    {certificate ? "Remove certificate photo" : "Take photo of certificate"}
                  </button>
                </section>
              )}

              <div className="mt-3 flex items-baseline justify-between gap-2">
                <h2 className={H2}>
                  <label htmlFor="leave-reason">Reason</label> <span className="text-[#dc2626]">*</span>
                </h2>
                <span className="text-[11px] font-medium uppercase leading-4 tracking-[0.06em] text-[#6b7280]">Required</span>
              </div>
              <input
                id="leave-reason"
                type="text"
                maxLength={140}
                autoComplete="off"
                value={reasonText}
                placeholder={type === "Sick Leave" ? "Type what is wrong or pick one below" : "Type the reason or pick one below"}
                onChange={(e) => setReason({ text: e.target.value, picked: false })}
                aria-describedby="leave-reason-for"
                className="h-12 w-full rounded-[10px] border border-[#9aa3b5] bg-white px-3 text-[16px] leading-6 text-[#1b2559] placeholder:text-[#6b7280] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a4fd6]"
              />
              <p id="leave-reason-for" aria-live="polite" className={MUTED}>
                Common for {days === 0.5 ? "a half day" : daysLabel(days).toLowerCase()} of {lower}
              </p>
              <div role="group" aria-labelledby="leave-reason-for" className="flex flex-wrap gap-2">
                {reasons.map((label) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={label === reasonText}
                    onClick={() => setReason({ text: label, picked: true, type })}
                    className={cn("h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium leading-[18px] transition-colors duration-150", chip(label === reasonText))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <SentView sent={sent} />
          )}
        </main>

        <footer className="shrink-0 border-t border-[#e4e7ec] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_#1b25590f]">
          {editing ? (
            <div className="flex flex-col gap-2">
              {error && (
                <p role="alert" className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
                  {error}
                </p>
              )}
              <button type="button" disabled={blocked || sending} onClick={send} className={MAIN_BTN}>
                {sending ? "Sending…" : sent ? "Send changed request" : "Send leave request"}
              </button>
              <p aria-live="polite" className={cn(MUTED, "text-center")}>
                {hint}
              </p>
            </div>
          ) : (
            <div className="flex gap-3">
              {sent.erpName && (
                <button
                  type="button"
                  onClick={() => setSent({ ...sent, changing: true })}
                  className={cn("h-12 flex-1 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151]", SOFT_BTN)}
                >
                  Change request
                </button>
              )}
              <button type="button" onClick={() => onOpenChange(false)} className={cn(MAIN_BTN, "flex-1")}>
                Open calendar
              </button>
            </div>
          )}
        </footer>
      </ModalContent>
    </Modal>
  );
}

function SentView({ sent }) {
  const rows = sent.parts
    ? sent.parts.map((p) => ({
        name: kindName(p.leaveType),
        line: `${p.from === p.to ? dayLabel(new Date(`${p.from}T00:00:00`)) : `${dayLabel(new Date(`${p.from}T00:00:00`))} to ${dayLabel(new Date(`${p.to}T00:00:00`))}`} · ${daysLabel(p.days).toLowerCase()}`,
      }))
    : [{ name: sent.typeName, line: sent.line }];
  return (
    <div className="flex flex-col gap-4 px-4 pb-4 pt-8">
      <span className="flex size-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
        <Check className="size-7" strokeWidth={2.25} aria-hidden="true" />
      </span>
      <div role="status" className="flex flex-col gap-1">
        <h2 className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">Leave request sent</h2>
        <p className="m-0 text-[15px] leading-[22px] text-[#374151]">
          Your manager gets it now. The calendar shows Approved or Returned when they answer.
        </p>
      </div>
      {rows.map((row) => (
        <section key={row.line} aria-label="Your request" className="flex items-center gap-3 rounded-xl border border-[#e4e7ec] p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[16px] font-semibold leading-[22px] text-[#1b2559]">{row.name}</span>
            <span className="text-[13px] font-medium leading-[18px] text-[#374151]">{row.line}</span>
          </div>
          <span className="shrink-0 rounded-full bg-[#dcfce7] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] text-[#15803d]">Submitted</span>
        </section>
      ))}
      {sent.certFailed && (
        <p role="alert" className="m-0 rounded-[10px] bg-[#fef3c7] px-3 py-2 text-[13px] leading-[18px] text-[#92400e]">
          The medical certificate did not upload. Open the leave from the calendar to attach it again.
        </p>
      )}
    </div>
  );
}
