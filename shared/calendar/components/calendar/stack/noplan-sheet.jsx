"use client";

/* The No plan sheet of the Actions card (17 Dec 2026, after the Elbrit
   calendar prototype): the people in your loaded team who are working today
   and have no doctor visit plan. Send a reminder (the phone's share sheet --
   WhatsApp, SMS -- with the message written for you), or mark them reminded
   when you called. The marks are kept on this device for the day. */

import { useCallback, useState } from "react";
import { format } from "date-fns";
import { Bell, Check } from "lucide-react";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { firstName } from "@calendar/lib/calendar/meetingPlan";
import { cn } from "@calendar/lib/utils";
import { Face, INK, LINE_BTN, MAIN_BTN, Pill, ROW_CARD, SelectAll, StackSheet, Tick, plural } from "@calendar/components/calendar/stack/stack-ui";
import { shareText } from "@calendar/lib/calendar/shareText";

const key = () => `elbrit.stack.reminded.${LOGGED_IN_USER.id}.${format(new Date(), "yyyy-MM-dd")}`;
const readMarks = () => {
  try {
    return JSON.parse(localStorage.getItem(key()) || "{}");
  } catch {
    return {};
  }
};

/* the reminded marks of today: { id: "sent" | "mark" } */
export function useReminded() {
  const [marks, setMarks] = useState(() => (typeof window === "undefined" ? {} : readMarks()));
  const mark = useCallback((ids, how) => {
    setMarks((m) => {
      const next = { ...m };
      ids.forEach((id) => (next[id] = how));
      try {
        localStorage.setItem(key(), JSON.stringify(next));
      } catch {
        /* private mode: for this visit only */
      }
      return next;
    });
  }, []);
  return [marks, mark];
}

const message = (people) =>
  `Hi ${people.map((p) => firstName(p.name)).join(", ")}, your doctor visit plan for today (${format(new Date(), "EEE d MMM")}) is not in the Planner yet. Please add it. – ${firstName(LOGGED_IN_USER.name)}`;

const sendReminder = (people) => shareText(message(people));

export function NoPlanSheet({ open, onOpenChange, team, reminded, markReminded }) {
  const [picked, setPicked] = useState({});
  const people = team.noPlan;
  const left = people.filter((p) => !reminded[p.id]);
  const chosen = left.filter((p) => picked[p.id]);
  const allOn = left.length > 0 && chosen.length === left.length;

  const remind = async (list) => {
    const ok = await sendReminder(list);
    if (ok) {
      markReminded(list.map((p) => p.id), "sent");
      setPicked({});
    }
  };

  const lead = team.teamNotLoaded
    ? "Pick your team in the people filter to see who has no plan today."
    : !team.working
      ? "Today is not a working day."
      : people.length
        ? `${plural(people.length, "person", "people")} ${people.length === 1 ? "has" : "have"} not sent today’s plan. Send a reminder, or tick and remind them together.`
        : "Everyone in your team has a plan today.";

  const footer = chosen.length ? (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={cn(LINE_BTN, "px-2 text-[15px]")} onClick={() => (markReminded(chosen.map((p) => p.id), "mark"), setPicked({}))}>
        <Check className="size-4" aria-hidden /> Mark as reminded
      </button>
      <button type="button" className={cn(MAIN_BTN, "px-2 text-[15px]")} onClick={() => remind(chosen)}>
        <Bell className="size-4" aria-hidden /> Remind {chosen.length}
      </button>
    </div>
  ) : null;

  return (
    <StackSheet open={open} onOpenChange={(o) => (o ? null : (setPicked({}), onOpenChange(false)))} title="No plan today" sub={people.length ? plural(people.length, "person", "people") : null} footer={footer}>
      <div className="flex flex-col gap-2.5 px-4 pb-4 pt-1">
        <p className="m-0 px-1 text-[14px] leading-5 text-[#374151]">{lead}</p>
        {left.length > 1 && (
          <SelectAll
            all={allOn}
            picked={chosen.length}
            total={left.length}
            onToggle={() => setPicked(allOn ? {} : Object.fromEntries(left.map((p) => [p.id, true])))}
          />
        )}
        {people.map((p) => {
          const done = reminded[p.id];
          const on = !!picked[p.id];
          return (
            <article key={p.id} aria-label={p.name} className={cn(ROW_CARD, on && "border-[#1a4fd6]", !done && !on && "border-[#fecaca]")}>
              <div className="flex items-center gap-3">
                {!done && <Tick on={on} label={`Select ${p.name}`} onToggle={() => setPicked((m) => ({ ...m, [p.id]: !on }))} />}
                <Face name={p.name} id={p.id} size={36} className={cn("border-0", !done && "ml-2")} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("truncate text-[15px] font-semibold leading-5", INK)}>{p.name}</span>
                  <span className="truncate text-[12px] leading-4 text-[#6b7280]">
                    {[p.role, p.hq].filter(Boolean).join(" · ") || "Team"} · {done ? (done === "mark" ? "marked reminded" : "reminder sent") : "no plan yet"}
                  </span>
                </span>
                <Pill tone={done ? "ok" : "bad"}>{done ? "Reminded" : "No plan"}</Pill>
              </div>
              {!done && (
                <button type="button" className={cn(MAIN_BTN, "h-11 text-[15px]")} onClick={() => remind([p])}>
                  <Bell className="size-4" aria-hidden /> Send reminder
                </button>
              )}
            </article>
          );
        })}
      </div>
    </StackSheet>
  );
}
