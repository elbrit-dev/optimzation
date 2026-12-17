"use client";

import { useEffect, useMemo, useState } from "react";
import { DESKTOP_ONLY, PhoneBack } from "@calendar/components/calendar/meeting/sheet-chrome";
import { format, isBefore, startOfDay } from "date-fns";
import { ArrowDownUp, Check, Info, Search, SlidersHorizontal, Train, X } from "lucide-react";
import { Modal, ModalContent, ModalTitle } from "@calendar/components/ui/responsive-modal";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { resolveLoggedInRoleId } from "@calendar/lib/employeeHeirachy";
import { buildLastVisitByDoctor } from "@calendar/lib/calendar/doctorVisitHistory";
import { doctorVisitBlockReason } from "@calendar/lib/calendar/leaveDay";
import { BACKDATE_TYPES, isBackdateOpen, useBackdateWindows } from "@calendar/lib/calendar/backdate";
import { buildDoctorCards, buildTeam, dayVisits } from "@calendar/lib/calendar/doctorPlan";
import {
  VISIT_FILTERS,
  daysSince,
  inVisitFilter,
  townOf,
  townsOf,
  travelFor,
  travelNote,
} from "@calendar/lib/calendar/myVisits";
import { cn } from "@calendar/lib/utils";
import { useSeatDoctors } from "./useSeatDoctors";
import { useCardStats } from "./useCardStats";
import { addToPlan } from "./planActions";

/* Doctor visits for a BE -- the Planner's step 8 (Dec 2026 reference). One
   person plans their own day: the town, the doctors there (due now first),
   tick, save. A town far from the HQ town gets a travel note on its visits;
   no ticket is booked here. Managers get the Team plan sheet instead
   (DoctorPlanHost decides). Saving is the Team plan's addToPlan. */

const SHEET_CLASS =
  "flex flex-col overflow-hidden p-0 pb-0 after:hidden data-[edge=bottom]:h-dvh! data-[edge=bottom]:max-h-dvh! data-[edge=center]:w-[520px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(820px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";
const H2 = "m-0 min-w-0 text-[15px] font-semibold leading-5 text-[#1b2559]";
const TAG = "max-w-[62%] shrink-0 truncate rounded-full bg-[#eaf0ff] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] tabular-nums text-[#1b2559]";
const ROW = "-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
const SOFT = "transition-colors duration-150 hover:bg-[#edeff3] motion-reduce:transition-none";
const MAIN_BTN = "h-12 rounded-[10px] bg-[#1a4fd6] text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#1a4fd6]";
const chip = (on) => (on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#9aa3b5] bg-white text-[#374151] hover:bg-[#f5f6f8]");
const PAGE = 60;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Pill({ on, onClick, children, ...rest }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("h-11 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium leading-[18px] transition-colors duration-150", chip(on))}
      {...rest}
    >
      {children}
    </button>
  );
}

export default function MyVisitsSheet({ open, onOpenChange, date }) {
  const { users = [], elbritRoleEdges = [], allEvents, addEvent, refreshEvents } = useCalendar();
  const day = useMemo(() => startOfDay(date ?? new Date()), [date]);
  const dayText = format(day, "EEE d MMM");
  const backdateVersion = useBackdateWindows(open);

  const roleId = useMemo(() => resolveLoggedInRoleId(users), [users]);
  const team = useMemo(() => buildTeam(elbritRoleEdges, users, roleId), [elbritRoleEdges, users, roleId]);
  const seat = team.rootId;
  const hq = team.nodes.get(seat)?.hq ?? "";
  const seats = useMemo(() => (seat ? [{ id: seat, hq }] : []), [seat, hq]);
  const { doctorsBySeat, loaded, total, failed: readFailed } = useSeatDoctors(seats);
  const loading = loaded < total;

  const visits = useMemo(() => dayVisits(allEvents ?? [], day, users), [allEvents, day, users]);
  const cards = useMemo(() => buildDoctorCards(seat ? [seat] : [], doctorsBySeat, visits), [seat, doctorsBySeat, visits]);
  const { statsOf } = useCardStats(loading ? [] : cards, { team, users });
  const calendarLast = useMemo(() => buildLastVisitByDoctor(allEvents ?? []), [allEvents]);
  // ERP's visit record first; the calendar's own year of events when that is not in yet.
  const lastOf = (card) => statsOf(card)?.lastVisit ?? calendarLast.get(card.doctorId) ?? null;

  const towns = useMemo(() => townsOf(cards, hq), [cards, hq]);
  const [townName, setTownName] = useState(null);
  const town = towns.find((t) => t.name === townName) ?? towns[0] ?? null;
  const travel = town ? travelFor(town, towns, hq) : null;

  const [filter, setFilter] = useState("due");
  const [q, setQ] = useState("");
  const [spec, setSpec] = useState("all");
  const [specOpen, setSpecOpen] = useState(false);
  const [sort, setSort] = useState("due");
  const [picked, setPicked] = useState(() => new Set());
  const [shown, setShown] = useState(PAGE);
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(null);

  // A fresh open or a new day starts clean.
  useEffect(() => {
    if (!open) return;
    setTownName(null);
    setFilter("due");
    setQ("");
    setSpec("all");
    setSpecOpen(false);
    setSort("due");
    setPicked(new Set());
    setSaved(null);
    setError("");
  }, [open, day]);
  useEffect(() => setShown(PAGE), [town?.name, filter, q, spec, sort]);

  const now = useMemo(() => new Date(), []);
  const inTown = useMemo(() => (town ? cards.filter((c) => townOf(c) === town.name) : []), [cards, town]);
  const specs = useMemo(() => [...new Set(inTown.map((c) => c.spec).filter(Boolean))].sort(), [inTown]);
  const needle = q.trim().toLowerCase();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- lastOf reads statsOf, which changes as figures land
  const counts = useMemo(() => Object.fromEntries(VISIT_FILTERS.map((f) => [f.k, inTown.filter((c) => inVisitFilter(f.k, lastOf(c), now)).length])), [inTown, statsOf, calendarLast, now]);
  const list = useMemo(() => {
    const rows = inTown
      .filter((c) => inVisitFilter(filter, lastOf(c), now))
      .filter((c) => spec === "all" || c.spec === spec)
      .filter((c) => !needle || `${c.name} ${c.doctorId}`.toLowerCase().includes(needle));
    // Most overdue first; never met is the most overdue of all.
    const age = (c) => {
      const last = lastOf(c);
      return last == null ? Infinity : now - last;
    };
    return rows.sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : age(b) - age(a) || a.name.localeCompare(b.name)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inTown, filter, spec, needle, sort, statsOf, calendarLast, now]);

  const chosen = cards.filter((c) => picked.has(c.key) && c.status === "need");
  const n = chosen.length;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- backdateVersion re-reads the windows
  const pastClosed = useMemo(() => isBefore(day, startOfDay(new Date())) && !isBackdateOpen(day, new Date(), BACKDATE_TYPES.DR_VISIT), [day, backdateVersion]);
  const leaveBlock = useMemo(() => doctorVisitBlockReason(allEvents ?? [], LOGGED_IN_USER.id, day), [allEvents, day]);
  const blockText = pastClosed ? `${dayText} is past and not open for visits.` : leaveBlock;
  const plannedHere = inTown.filter((c) => c.status !== "need").length;

  // A day's plan is one town: a new town starts with nothing ticked.
  const pickTown = (name) => {
    if (name === town?.name) return;
    setTownName(name);
    setPicked(new Set());
    setSpec("all");
  };

  const toggle = (card) => {
    if (card.status !== "need") return;
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(card.key)) next.delete(card.key);
      else next.add(card.key);
      return next;
    });
  };

  const save = async () => {
    if (!n || saving || blockText) return;
    setError("");
    setSaving({ done: 0, of: n });
    const me = users.find((u) => String(u.id) === String(LOGGED_IN_USER.id)) ?? { id: LOGGED_IN_USER.id, email: LOGGED_IN_USER.email, roleId: seat };
    const note = travelNote(travel);
    try {
      const { added, failed } = await addToPlan({
        cards: chosen,
        day,
        beOf: () => me,
        users,
        edges: elbritRoleEdges,
        note,
        onProgress: (done, of) => setSaving({ done, of }),
      });
      added.forEach((a) => addEvent({ ...a.calendarEvent, description: note || undefined }));
      if (added.length) {
        setSaved({ n: added.length, town: town.name, travel, failed: failed.length });
        setPicked(new Set());
        refreshEvents?.();
      }
      if (failed.length) {
        setError(`${plural(failed.length, "doctor")} could not be saved: ${failed[0].reason}`);
        setPicked(new Set(failed.map((f) => f.card.key)));
      }
    } catch (err) {
      setError(err?.message || "The plan could not be saved.");
    } finally {
      setSaving(null);
    }
  };

  const editing = !saved;
  const hint = blockText
    ? blockText
    : saving
      ? `Saving ${saving.done} of ${saving.of}…`
      : n === 0
        ? "Tap the doctors you will meet."
        : `${plural(n, "doctor")} in ${town?.name} on ${dayText}`;

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className={SHEET_CLASS} hideClose>
        <header className="flex shrink-0 items-center gap-1 bg-[#f5f6f8] py-2 pl-5 pr-2 max-md:pl-2">
          <PhoneBack onClick={() => onOpenChange(false)} />
          <ModalTitle className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">Doctor visits</ModalTitle>
          <span className="shrink-0 text-[13px] font-medium leading-[18px] text-[#374151]">{dayText}</span>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", DESKTOP_ONLY, SOFT)}
          >
            <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {editing ? (
            <div className="flex flex-col gap-3 p-4">
              <div className="flex min-h-6 items-center justify-between gap-2">
                <h2 className={H2}>Town</h2>
                {town && <span className={TAG}>{town.name}</span>}
              </div>
              {loading ? (
                <div className={ROW} aria-busy="true" aria-label="Reading your doctors">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-11 w-24 shrink-0 animate-pulse rounded-full bg-[#f5f6f8] motion-reduce:animate-none" />
                  ))}
                </div>
              ) : !towns.length ? (
                <p className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
                  {readFailed ? "Your doctors could not be read. Close and open again." : "No doctors are mapped to you yet."}
                </p>
              ) : (
                <div role="group" aria-label="Town" className={ROW}>
                  {towns.map((t) => (
                    <Pill key={t.name} on={t.name === town?.name} aria-pressed={t.name === town?.name} onClick={() => pickTown(t.name)}>
                      {t.home ? `${t.name} · your HQ` : t.name}
                    </Pill>
                  ))}
                </div>
              )}
              {travel && (
                <p className="m-0 flex items-center gap-2 rounded-[10px] bg-[#eaf0ff] px-3 py-2.5 text-[13px] font-medium leading-[18px] text-[#1b2559]">
                  <Info className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {travel.to} is outside your HQ, about {travel.km} km away. The visits get a travel note when you save.
                  </span>
                </p>
              )}

              {town && (
                <>
                  <div className="mt-3 flex min-h-6 items-center justify-between gap-2">
                    <h2 className={cn(H2, "truncate")}>Doctors in {town.name}</h2>
                    <span className={TAG}>{VISIT_FILTERS.find((f) => f.k === filter).label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-[#9aa3b5] bg-white px-3 text-[#6b7280] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1a4fd6]">
                      <Search className="size-4 shrink-0" aria-hidden="true" />
                      <input
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Search doctor or code"
                        aria-label="Search doctor or code"
                        className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] leading-6 text-[#1b2559] outline-none placeholder:text-[#6b7280]"
                      />
                    </label>
                    <button
                      type="button"
                      aria-expanded={specOpen}
                      aria-label={spec === "all" ? "Filter by speciality" : `Filter by speciality, ${spec} chosen`}
                      onClick={() => setSpecOpen(!specOpen)}
                      className={cn(
                        "flex size-12 shrink-0 items-center justify-center rounded-[10px] border text-[#1b2559]",
                        spec !== "all" || specOpen ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#9aa3b5] bg-white hover:bg-[#f5f6f8]"
                      )}
                    >
                      <SlidersHorizontal className="size-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={sort === "due" ? "Sorted by most overdue. Change to name A to Z." : "Sorted by name A to Z. Change to most overdue."}
                      onClick={() => setSort(sort === "due" ? "name" : "due")}
                      className={cn("flex size-12 shrink-0 items-center justify-center rounded-[10px] border border-[#9aa3b5] bg-white text-[#1b2559]", SOFT)}
                    >
                      <ArrowDownUp className="size-5" aria-hidden="true" />
                    </button>
                  </div>
                  {specOpen && (
                    <div role="radiogroup" aria-label="Speciality" className={ROW}>
                      {["all", ...specs].map((s) => (
                        <Pill key={s} on={s === spec} role="radio" aria-checked={s === spec} onClick={() => setSpec(s)}>
                          {s === "all" ? "All specialities" : s}
                        </Pill>
                      ))}
                    </div>
                  )}
                  <div role="group" aria-label="Show" className={ROW}>
                    {VISIT_FILTERS.map((f) => (
                      <Pill key={f.k} on={f.k === filter} aria-pressed={f.k === filter} onClick={() => setFilter(f.k)}>
                        {f.label} · {counts[f.k]}
                      </Pill>
                    ))}
                  </div>
                  <p aria-live="polite" className="m-0 text-[12px] leading-4 tabular-nums text-[#6b7280]">
                    {plural(list.length, "doctor")} · {sort === "due" ? "most overdue first" : "name A to Z"}
                    {spec !== "all" ? ` · ${spec}` : ""}
                    {plannedHere ? ` · ${plannedHere} already planned` : ""}
                  </p>

                  {!list.length && (
                    <div className="flex flex-col gap-2 rounded-xl border border-[#e4e7ec] p-4">
                      <p className="m-0 text-[15px] leading-[22px] text-[#374151]">No doctor matches. Clear the search and filters to see the full list.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setQ("");
                          setSpec("all");
                          setFilter("all");
                        }}
                        className={cn("h-11 self-start rounded-[10px] bg-[#f5f6f8] px-4 text-[15px] font-medium leading-5 text-[#374151]", SOFT)}
                      >
                        Clear search and filters
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    {list.slice(0, shown).map((card) => {
                      const planned = card.status !== "need";
                      const on = planned || picked.has(card.key);
                      const days = daysSince(lastOf(card), now.getTime());
                      const last = days == null ? "no visit on record" : days === 0 ? "visited today" : `last visit ${plural(days, "day")} ago`;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          aria-pressed={on}
                          aria-disabled={planned || undefined}
                          onClick={() => toggle(card)}
                          className={cn(
                            "flex min-h-[60px] w-full items-center gap-3 rounded-[10px] border px-4 py-2.5 text-left transition-colors duration-150",
                            on ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#e4e7ec] bg-white hover:bg-[#f5f6f8]",
                            planned && "cursor-default opacity-70 hover:bg-[#eaf0ff]"
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded-md border-[1.5px] text-white",
                              on ? "border-[#1a4fd6] bg-[#1a4fd6]" : "border-[#9aa3b5] bg-white"
                            )}
                          >
                            {on && <Check className="size-4" strokeWidth={2.5} />}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="min-w-0 truncate text-[16px] font-semibold leading-[22px] text-[#1b2559]">{card.name}</span>
                              <span className="shrink-0 text-[12px] leading-4 tabular-nums text-[#6b7280]">
                                {planned ? (card.status === "done" ? "Visited" : "Planned") : card.doctorId}
                              </span>
                            </span>
                            <span className="text-[13px] leading-[18px] text-[#374151]">{[card.spec, last].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      );
                    })}
                    {list.length > shown && (
                      <button
                        type="button"
                        onClick={() => setShown(shown + PAGE)}
                        className={cn("h-11 rounded-[10px] bg-[#f5f6f8] text-[15px] font-medium text-[#374151]", SOFT)}
                      >
                        Show {Math.min(PAGE, list.length - shown)} more
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4 px-4 pb-4 pt-8">
              <span className="flex size-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
                <Check className="size-7" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <div role="status" className="flex flex-col gap-1">
                <h2 className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">Plan saved</h2>
                <p className="m-0 text-[15px] leading-[22px] text-[#374151]">
                  {plural(saved.n, "doctor")} in {saved.town} on {dayText}.
                </p>
              </div>
              {saved.travel && (
                <section aria-label="Travel needed" className="flex flex-col gap-2 rounded-xl border border-[#e4e7ec] p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f6f8] text-[#1b2559]">
                      <Train className="size-5" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h3 className="m-0 text-[16px] font-semibold leading-[22px] text-[#1b2559]">
                        {saved.travel.from} to {saved.travel.to}
                      </h3>
                      <span className="text-[13px] font-medium leading-[18px] text-[#374151]">
                        {dayText} · 1 person · about {saved.travel.km} km
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#fde68a] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] text-[#1b2559]">To arrange</span>
                  </div>
                  <p className="m-0 text-[12px] leading-4 text-[#6b7280]">No ticket is booked from here. Each visit carries this travel note.</p>
                </section>
              )}
            </div>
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
              <button type="button" disabled={!n || !!saving || !!blockText} onClick={save} className={MAIN_BTN}>
                {saving ? "Saving…" : n ? `Save ${plural(n, "doctor")}` : "Save doctors"}
              </button>
              <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
                {hint}
              </p>
            </div>
          ) : (
            <div className="flex gap-3">
              <button type="button" onClick={() => setSaved(null)} className={cn("h-12 flex-1 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151]", SOFT)}>
                Change plan
              </button>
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
