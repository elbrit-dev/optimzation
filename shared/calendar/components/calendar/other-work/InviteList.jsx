"use client";

import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Avatar } from "@calendar/components/calendar/meeting/MeetingBody";
import { cn } from "@calendar/lib/utils";

/* "Who is coming" (Planner step 10a, Dec 2026 reference): the organiser's
   whole team ticked to start with; tap anyone who is not coming. Search
   reaches the rest of the company. The organiser is always in. */

const SEARCH_FROM = 12;

function Row({ person, on, onClick, organiser }) {
  return (
    <button
      type="button"
      aria-pressed={organiser ? undefined : on}
      aria-disabled={organiser || undefined}
      onClick={organiser ? undefined : onClick}
      className={cn(
        "flex min-h-[60px] w-full items-center gap-3 rounded-[10px] border px-4 py-2 text-left transition-colors duration-150",
        on ? "border-[#1a4fd6] bg-[#eaf0ff]" : "border-[#e4e7ec] bg-white hover:bg-[#f5f6f8]",
        organiser && "cursor-default hover:bg-[#eaf0ff]"
      )}
    >
      <Avatar person={person} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold leading-5 text-[#1b2559]">{organiser ? `${person.name}, you` : person.name}</span>
        <span className="truncate text-[12px] leading-4 text-[#6b7280]">{person.meta}</span>
      </span>
      {organiser ? (
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#1b2559]">Organiser</span>
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-md border-[1.5px] text-white",
            on ? "border-[#1a4fd6] bg-[#1a4fd6]" : "border-[#9aa3b5] bg-white"
          )}
        >
          {on && <Check className="size-4" strokeWidth={2.5} />}
        </span>
      )}
    </button>
  );
}

export default function InviteList({ people, invited, onToggle }) {
  const { me, team, others, wholeCompany } = people;
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const match = (p) => !needle || `${p.name} ${p.meta}`.toLowerCase().includes(needle);
  const teamShown = useMemo(() => team.filter(match), [team, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  // Outside the team only by search, and the ones already ticked.
  const othersShown = useMemo(
    () => others.filter((p) => invited.has(p.id) || (needle && match(p))).slice(0, 30),
    [others, invited, needle] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Head office sees the whole company: only the ticked and the searched.
  const companyShown = useMemo(
    () => (wholeCompany ? [...team, ...others].filter((p) => invited.has(p.id) || (needle && match(p))).slice(0, 40) : []),
    [wholeCompany, team, others, invited, needle] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lead = wholeCompany
    ? "Tap the people who are coming. Search finds anyone."
    : team.length
      ? "Your whole team is selected. Tap anyone who is not coming."
      : "Search for the people who are coming.";

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">Who is coming</h2>
        <p className="m-0 text-[15px] leading-[22px] text-[#374151]">{lead}</p>
      </div>
      {(wholeCompany || team.length + others.length >= SEARCH_FROM) && (
        <label className="flex h-12 items-center gap-2 rounded-[10px] border border-[#9aa3b5] bg-white px-3 text-[#6b7280] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1a4fd6]">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a name, role or town"
            aria-label="Search a name, role or town"
            className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-[#1b2559] outline-none placeholder:text-[#6b7280]"
          />
        </label>
      )}
      <div className="flex flex-col gap-2">
        {me && !needle && <Row person={me} on organiser />}
        {(wholeCompany ? [] : teamShown).map((p) => (
          <Row key={p.id} person={p} on={invited.has(p.id)} onClick={() => onToggle(p.id)} />
        ))}
        {othersShown.length > 0 && !wholeCompany && (
          <p className="m-0 mt-1 text-[12px] font-semibold uppercase tracking-wide text-[#6b7280]">Outside your team</p>
        )}
        {(wholeCompany ? companyShown : othersShown).map((p) => (
          <Row key={p.id} person={p} on={invited.has(p.id)} onClick={() => onToggle(p.id)} />
        ))}
        {needle && !(wholeCompany ? companyShown.length : teamShown.length + othersShown.length) && (
          <p className="m-0 rounded-xl border border-[#e4e7ec] p-4 text-[14px] text-[#374151]">No one matches “{q.trim()}”.</p>
        )}
      </div>
    </div>
  );
}
