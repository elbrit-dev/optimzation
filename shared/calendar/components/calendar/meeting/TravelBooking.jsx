"use client";

import { useMemo, useState } from "react";
import { DESKTOP_ONLY } from "@calendar/components/calendar/meeting/sheet-chrome";
import { format } from "date-fns";
import { ArrowLeft, Bus, Check, Clock, ExternalLink, TrainFront, X } from "lucide-react";
import { ModalTitle } from "@calendar/components/ui/responsive-modal";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { firstName, namesList } from "@calendar/lib/calendar/meetingPlan";
import {
  MODES,
  STATUS,
  backChoices,
  bookingLink,
  bookingsFrom,
  emptyBooking,
  goingChoices,
  saveBooking,
  siteName,
  ticketLine,
} from "@calendar/lib/calendar/meetingTravel";
import { Avatar } from "./MeetingBody";
import { cn } from "@calendar/lib/utils";

/* Book travel (Planner step 10c, Dec 2026 reference): one tab per town the
   invited travel from. Pick train or bus and the days, open IRCTC or redBus
   to book, then mark the group Booked with the PNR -- it shows on the
   meeting page for everyone. Anyone in the group, or the organiser, books. */

const SOFT = "transition-colors duration-150 hover:bg-[#edeff3] motion-reduce:transition-none";
const MAIN_BTN = "h-12 rounded-[10px] bg-[#1a4fd6] text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#1a4fd6]";
const QUIET_BTN = "h-12 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151] transition-colors duration-150 hover:bg-[#edeff3] disabled:cursor-not-allowed disabled:opacity-50";
const H2 = "m-0 text-[15px] font-semibold leading-5 text-[#1b2559]";
const INPUT =
  "h-12 w-full rounded-[10px] border border-[#9aa3b5] bg-white px-3 text-[16px] text-[#1b2559] outline-none placeholder:text-[#6b7280] focus:outline-2 focus:outline-offset-2 focus:outline-[#1a4fd6]";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function Chip({ on, onClick, children, disabled }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-11 shrink-0 rounded-full border px-4 text-[14px] font-medium leading-5 transition-colors duration-150",
        on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#9aa3b5] bg-white text-[#374151] hover:bg-[#f5f6f8]"
      )}
    >
      {children}
    </button>
  );
}

export default function TravelBooking({ event, groups, town, organiser, startTown, onBack, onClose, updateEvent }) {
  const me = String(LOGGED_IN_USER.id);
  const saved = useMemo(() => bookingsFrom(event.description), [event.description]);
  const [tab, setTab] = useState(startTown && groups.some((g) => g.from === startTown) ? startTown : groups[0]?.from);
  const [drafts, setDrafts] = useState({}); // town -> booking being filled in
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const going = useMemo(() => goingChoices(event), [event]);
  const back = useMemo(() => backChoices(event), [event]);

  const group = groups.find((g) => g.from === tab) ?? groups[0];
  if (!group) return null;
  const n = group.people.length;
  const canBook = organiser || group.people.some((p) => p.id === me);
  const stored = saved.get(group.from) ?? emptyBooking();
  const draft = drafts[group.from];
  const editing = !!draft || (canBook && stored.status === STATUS.open);
  const b = draft ?? { ...stored, going: stored.going || going[0].value, back: stored.back || back[0].value };
  const set = (patch) => setDrafts((d) => ({ ...d, [group.from]: { ...b, ...patch } }));
  const goingPick = going.find((c) => c.value === b.going) ?? going[0];
  const backPick = back.find((c) => c.value === b.back) ?? back[0];
  const withReturn = backPick.key !== "none";
  const ref = b.goingRef ?? "";
  const meName = group.people.find((p) => p.id === me)?.name ?? LOGGED_IN_USER.name ?? "";
  const names = namesList(group.people.map((p) => (p.id === me ? "you" : p.name)));

  const statusOf = (g) => (saved.get(g.from) ?? emptyBooking()).status;
  const booked = groups.filter((g) => statusOf(g) === STATUS.booked).length;
  const later = groups.filter((g) => statusOf(g) === STATUS.later).length;
  // the next group this person can book that nobody has booked yet
  const next = groups.find((g) => g.from !== group.from && statusOf(g) === STATUS.open && (organiser || g.people.some((p) => p.id === me)));

  const persist = async (booking) => {
    setSaving(true);
    setError("");
    try {
      const by = `${meName} · ${format(new Date(), "d MMM, h:mm aaa")}`;
      const { goingRef: _g, goingDetail: _d, returnRef: _r, ...clean } = booking;
      const description = await saveBooking(event.erpName, group.from, { ...clean, by });
      updateEvent?.({ ...event, description });
      setDrafts((d) => {
        const { [group.from]: _done, ...rest } = d;
        return rest;
      });
    } catch (err) {
      setError(err?.message || "The booking could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const markBooked = () =>
    persist({
      ...b,
      status: STATUS.booked,
      goingTicket: ticketLine(b.mode, ref, b.goingDetail),
      returnTicket: withReturn ? ticketLine(b.mode, b.returnRef, "") || stored.returnTicket : "",
      back: backPick.value,
      going: goingPick.value,
    });
  const bookLater = () => persist({ ...stored, mode: b.mode, going: goingPick.value, back: backPick.value, status: STATUS.later });
  const openSite = () => window.open(bookingLink(b.mode, group.from, town, goingPick.date), "_blank", "noopener,noreferrer");
  const change = () =>
    setDrafts((d) => ({
      ...d,
      [group.from]: {
        ...stored,
        going: stored.going || going[0].value,
        back: stored.back || back[0].value,
        goingRef: stored.goingTicket.split(" · ")[0].replace(/^PNR\s+/, ""),
        goingDetail: stored.goingTicket.split(" · ").slice(1).join(" · "),
        returnRef: stored.returnTicket.replace(/^PNR\s+/, ""),
      },
    }));
  const pickTab = (from) => {
    setTab(from);
    setError("");
  };

  const ModeIcon = b.mode === "Bus" ? Bus : TrainFront;
  const site = siteName(b.mode);

  return (
    <>
      <header className="flex shrink-0 items-center gap-1 bg-[#f5f6f8] py-2 pl-2 pr-2">
        <button type="button" onClick={onBack} aria-label="Back to meeting" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", SOFT)}>
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <ModalTitle className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">Book travel</ModalTitle>
        <span className="min-w-0 truncate text-[13px] font-medium leading-[18px] text-[#374151]">{event.title}</span>
        <button type="button" onClick={onClose} aria-label="Close" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", DESKTOP_ONLY, SOFT)}>
          <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex flex-col gap-4 p-4">
          {groups.length > 1 && (
            <div role="tablist" aria-label="Travel groups" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5">
              {groups.map((g) => {
                const on = g.from === group.from;
                const st = statusOf(g);
                return (
                  <button
                    key={g.from}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    aria-label={`${g.from}, ${plural(g.people.length, "person", "people")}, ${st === STATUS.booked ? "booked" : st === STATUS.later ? "left for later" : "not booked yet"}`}
                    onClick={() => pickTab(g.from)}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium",
                      on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#9aa3b5] bg-white text-[#374151] hover:bg-[#f5f6f8]"
                    )}
                  >
                    {st === STATUS.booked && <Check className={cn("size-4", on ? "text-white" : "text-[#15803d]")} strokeWidth={2.5} aria-hidden="true" />}
                    {g.from} · {g.people.length}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">
              {group.from} to {town}
            </h2>
            <span className="text-[14px] leading-5 text-[#374151]">
              {(editing ? goingPick.value : stored.going) || "Going"} · {plural(n, "person", "people")}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {group.people.map((p) => (
              <span key={p.id} className="flex w-12 flex-col items-center gap-1">
                <Avatar person={p} />
                <span className="w-full truncate text-center text-[11px] text-[#374151]">{p.id === me ? "You" : firstName(p.name)}</span>
              </span>
            ))}
          </div>

          {!editing && stored.status === STATUS.booked && (
            <section aria-label="Booked" className="flex flex-col gap-2 rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-4">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
                  <Check className="size-5" strokeWidth={2.25} aria-hidden="true" />
                </span>
                <h3 className="m-0 flex-1 text-[16px] font-semibold text-[#1b2559]">{plural(n, "ticket", "tickets")} booked</h3>
                <span className="rounded-full bg-[#dcfce7] px-2.5 py-[3px] text-[13px] font-medium text-[#15803d]">{stored.mode}</span>
              </div>
              <p className="m-0 text-[14px] leading-5 text-[#1b2559]">Going: {stored.going}</p>
              {stored.goingTicket && <p className="m-0 text-[14px] font-medium leading-5 tabular-nums text-[#1b2559]">{stored.goingTicket}</p>}
              <p className="m-0 text-[14px] leading-5 text-[#1b2559]">{stored.back === "No return ticket" ? stored.back : `Coming back: ${stored.back}`}</p>
              {stored.returnTicket ? (
                <p className="m-0 text-[14px] font-medium leading-5 tabular-nums text-[#1b2559]">{stored.returnTicket}</p>
              ) : (
                stored.back !== "No return ticket" && <p className="m-0 text-[13px] leading-[18px] text-[#92400e]">Return ticket not added yet.</p>
              )}
              {stored.by && <p className="m-0 text-[12px] leading-4 text-[#6b7280]">By {stored.by}</p>}
            </section>
          )}

          {!editing && stored.status === STATUS.later && (
            <section aria-label="Left for later" className="flex flex-col gap-2 rounded-xl border border-[#e4e7ec] p-4">
              <div className="flex items-center gap-2">
                <Clock className="size-5 text-[#92400e]" aria-hidden="true" />
                <h3 className="m-0 flex-1 text-[16px] font-semibold text-[#1b2559]">Left for later</h3>
                <span className="rounded-full bg-[#fde68a] px-2.5 py-[3px] text-[13px] font-medium text-[#1b2559]">To book</span>
              </div>
              <p className="m-0 text-[14px] leading-5 text-[#374151]">
                This group’s travel card stays on the meeting page, which everyone invited sees. Anyone in the group can book from there.
              </p>
            </section>
          )}

          {!editing && stored.status === STATUS.open && (
            <p className="m-0 rounded-xl border border-[#e4e7ec] p-4 text-[14px] leading-5 text-[#374151]">
              Not booked yet. Someone in this group or the organiser books it.
            </p>
          )}

          {editing && (
            <>
              <section aria-label="Going by" className="flex flex-col gap-2">
                <h3 className={H2}>Going by</h3>
                <div role="radiogroup" aria-label="Going by" className="grid grid-cols-2 gap-2">
                  {MODES.map((m) => {
                    const on = b.mode === m;
                    const Icon = m === "Bus" ? Bus : TrainFront;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => set({ mode: m })}
                        className={cn(
                          "flex h-12 items-center justify-center gap-2 rounded-[10px] border text-[15px]",
                          on ? "border-[#1a4fd6] bg-[#eaf0ff] font-semibold text-[#1b2559]" : "border-[#9aa3b5] bg-white font-medium text-[#374151] hover:bg-[#f5f6f8]"
                        )}
                      >
                        <Icon className="size-5" aria-hidden="true" />
                        {m}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section aria-label="Going" className="flex flex-col gap-2">
                <h3 className={H2}>Going</h3>
                <div className="flex flex-wrap gap-2">
                  {going.map((c) => (
                    <Chip key={c.key} on={c.key === goingPick.key} onClick={() => set({ going: c.value })}>
                      {c.label}
                    </Chip>
                  ))}
                </div>
              </section>

              <section aria-label="Coming back" className="flex flex-col gap-2">
                <h3 className={H2}>Coming back</h3>
                <div className="flex flex-wrap gap-2">
                  {back.map((c) => (
                    <Chip key={c.key} on={c.key === backPick.key} onClick={() => set({ back: c.value })}>
                      {c.label}
                    </Chip>
                  ))}
                </div>
              </section>

              <section aria-label={`Book on ${site}`} className="flex flex-col gap-3 rounded-xl border border-[#e4e7ec] p-4">
                <div className="flex items-center gap-2">
                  <ModeIcon className="size-5 shrink-0 text-[#1b2559]" aria-hidden="true" />
                  <h3 className="m-0 flex-1 text-[16px] font-semibold text-[#1b2559]">Book on {site}</h3>
                </div>
                <p className="m-0 text-[14px] leading-5 text-[#374151]">
                  {b.mode === "Bus"
                    ? `redBus opens on ${group.from} to ${town} for ${format(goingPick.date, "EEE d MMM")}. Book ${plural(n, "seat", "seats")} for ${names}.`
                    : `IRCTC asks for the booking person's own IRCTC ID and password. Book ${plural(n, "ticket", "tickets")} for ${names}.`}{" "}
                  Then add the {b.mode === "Bus" ? "booking number" : "PNR"} here so the group sees it.
                </p>
                <button type="button" onClick={openSite} className={cn(QUIET_BTN, "flex items-center justify-center gap-2 border border-[#9aa3b5] bg-white")}>
                  Open {site}
                  <ExternalLink className="size-4" aria-hidden="true" />
                </button>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[14px] font-semibold text-[#1b2559]">{b.mode === "Bus" ? "Booking number" : "PNR"}</span>
                  <input
                    value={ref}
                    onChange={(e) => set({ goingRef: e.target.value })}
                    inputMode={b.mode === "Train" ? "numeric" : "text"}
                    placeholder={b.mode === "Bus" ? "From the redBus ticket" : "10 digits from the ticket"}
                    className={INPUT}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[14px] font-semibold text-[#1b2559]">
                    {b.mode === "Bus" ? "Bus and time" : "Train and time"} <span className="font-normal text-[#6b7280]">(optional)</span>
                  </span>
                  <input
                    value={b.goingDetail ?? ""}
                    onChange={(e) => set({ goingDetail: e.target.value })}
                    placeholder={b.mode === "Bus" ? "AC sleeper · 9:30 pm" : "Pandian Express · 9:40 pm"}
                    className={INPUT}
                  />
                </label>
                {withReturn && (
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[14px] font-semibold text-[#1b2559]">
                      Return {b.mode === "Bus" ? "booking number" : "PNR"} <span className="font-normal text-[#6b7280]">(add later if not booked yet)</span>
                    </span>
                    <input value={b.returnRef ?? ""} onChange={(e) => set({ returnRef: e.target.value })} inputMode={b.mode === "Train" ? "numeric" : "text"} className={INPUT} />
                  </label>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      <footer className="shrink-0 border-t border-[#e4e7ec] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_#1b25590f]">
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
              {error}
            </p>
          )}
          {editing ? (
            <>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={draft && stored.status !== STATUS.open ? () => setDrafts(({ [group.from]: _x, ...rest }) => rest) : bookLater}
                  className={cn(QUIET_BTN, "flex-1")}
                >
                  {draft && stored.status !== STATUS.open ? "Cancel" : "Book later"}
                </button>
                <button type="button" disabled={saving || !ref.trim()} onClick={markBooked} className={cn(MAIN_BTN, "flex-[1.3]")}>
                  {saving ? "Saving…" : `Mark ${plural(n, "ticket", "tickets")} booked`}
                </button>
              </div>
              <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
                {ref.trim() ? `${b.mode} · ${goingPick.value} · ${withReturn ? `back ${backPick.value}` : "no return"}` : `Book on ${site}, then add the ${b.mode === "Bus" ? "booking number" : "PNR"}.`}
              </p>
            </>
          ) : (
            <>
              <div className="flex gap-3">
                {canBook && stored.status !== STATUS.open && (
                  <button type="button" onClick={change} className={cn(QUIET_BTN, "flex-1")}>
                    {stored.status === STATUS.later ? "Book now instead" : "Change"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={next ? () => pickTab(next.from) : onBack}
                  className={cn(MAIN_BTN, "flex-1")}
                >
                  {next ? `Go to ${next.from}` : "Open meeting"}
                </button>
              </div>
              <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 tabular-nums text-[#6b7280]">
                {booked} of {plural(groups.length, "group", "groups")} booked{later ? `, ${later} left for later` : ""}.
              </p>
            </>
          )}
        </div>
      </footer>
    </>
  );
}
