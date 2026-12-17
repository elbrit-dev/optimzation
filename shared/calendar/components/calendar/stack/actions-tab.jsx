"use client";

/* The Actions card of the Actions & Field stack, after the Elbrit calendar
   prototype (17 Dec 2026). The header says what today asks of you -- new
   notifications, who is off, leaves waiting on you; the tiles are Leave, No
   plan today (a manager's) and Notifications, and each opens its sheet. */

import { Bell, CalendarX, ListChecks, UserX } from "lucide-react";
import { format, isSameDay } from "date-fns";
import { cn } from "@calendar/lib/utils";
import { Faces, INK, StackTile, TileRow, plural } from "@calendar/components/calendar/stack/stack-ui";

const first = (name) => String(name ?? "").trim().split(/\s+/)[0];
const Quiet = ({ children }) => <span className="text-[13px] leading-[18px] text-[#6b7280]">{children}</span>;

/* -> { canOpen, head, body, badge, label } for ActionFieldStack */
export function actionsTab({ team, feed, unread, reminded, open }) {
  const waiting = team.waiting;
  const noPlan = team.noPlan.filter((p) => !reminded[p.id]);
  const todo = waiting.length + noPlan.length;
  const offPeople = team.away.map((a) => ({ id: a.who, name: a.name }));

  const head = (
    <>
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#eaf0ff] text-[#1a4fd6]">
        <ListChecks className="size-4" strokeWidth={1.8} />
      </span>
      <span aria-hidden className="flex shrink-0 items-baseline gap-1.5">
        <span className={cn("text-[16px] font-semibold leading-[22px]", INK)}>Actions</span>
        <span className="text-[12px] font-medium leading-4 text-[#374151] max-[400px]:hidden">Today</span>
      </span>
      {/* every count always shows, 0 when there is none (the prototype) */}
      <span aria-hidden className={cn("flex min-w-0 flex-1 items-center justify-end gap-2 overflow-hidden text-[13px] font-semibold tabular-nums", INK)}>
        <span className="flex shrink-0 items-center gap-1">
          <Bell className="size-4 text-[#1a4fd6]" strokeWidth={1.8} />
          {unread}
        </span>
        <i className="h-5 w-px shrink-0 bg-[#e4e7ec]" />
        <span className="flex shrink-0 items-center gap-1.5">
          {offPeople.length ? (
            <Faces people={offPeople} size={24} max={2} />
          ) : (
            <UserX className="size-4 text-[#6b7280]" strokeWidth={1.8} />
          )}
          <span className="whitespace-nowrap text-[12px] font-medium text-[#374151]">{offPeople.length === 1 || offPeople.length === 2 ? "off" : `${offPeople.length} off`}</span>
        </span>
        <i className="h-5 w-px shrink-0 bg-[#e4e7ec]" />
        <span className="flex shrink-0 items-center gap-1">
          <CalendarX className="size-4 text-[#dc2626]" strokeWidth={1.8} />
          {waiting.length}
        </span>
      </span>
    </>
  );

  const body = (
    <>
      <StackTile
        title="Leave"
        pill={waiting.length ? `${waiting.length} to approve` : "All done"}
        tone={waiting.length ? "wait" : "ok"}
        onOpen={() => open({ kind: "leave" })}
        label={`Leave: ${plural(waiting.length, "request")} to approve, ${team.away.length} not in field today. Open`}
      >
        <TileRow
          people={waiting.length ? waiting.map((w) => ({ id: w.who, name: w.name })) : null}
          title={waiting.length ? `${plural(waiting.length, "request")} to approve` : "Nothing waiting for you"}
          meta={waiting.length ? waiting.slice(0, 2).map((w) => `${first(w.name)} waiting`).join(" · ") : null}
        />
        <TileRow
          people={offPeople.length ? offPeople : null}
          title={offPeople.length ? `${offPeople.length} not in field today` : "Everyone is in the field"}
          meta={offPeople.length ? [team.onLeave && `${team.onLeave} on leave`, team.otherWork && `${team.otherWork} other work`].filter(Boolean).join(" · ") : null}
        />
      </StackTile>

      {team.hasTeam && (
        <StackTile
          title="No plan today"
          pill={team.teamNotLoaded ? null : noPlan.length ? plural(noPlan.length, "person", "people") : "All in"}
          tone={noPlan.length ? "bad" : "ok"}
          onOpen={() => open({ kind: "noplan" })}
          label={`No plan today: ${plural(noPlan.length, "person", "people")}. Open`}
        >
          {team.teamNotLoaded ? (
            <Quiet>Pick your team in the people filter to see who has no plan.</Quiet>
          ) : noPlan.length ? (
            noPlan.slice(0, 2).map((p) => (
              <TileRow key={p.id} people={[p]} title={p.name} meta={[p.role, p.hq].filter(Boolean).join(" · ") || "no plan yet"} />
            ))
          ) : (
            <Quiet>{team.working ? "Everyone in your team has a plan today." : "Today is not a working day."}</Quiet>
          )}
        </StackTile>
      )}

      <StackTile
        title="Notifications"
        pill={unread ? `${unread} new` : "All read"}
        tone={unread ? "info" : "quiet"}
        onOpen={() => open({ kind: "notes" })}
        label={`Notifications: ${unread} new. Open`}
      >
        {feed.length ? (
          feed.slice(0, 3).map((n) => (
            <span key={n.id} className="flex min-h-8 items-center gap-2">
              <i className={cn("size-2 shrink-0 rounded-full", n.fresh ? "bg-[#1a4fd6]" : "bg-[#e4e7ec]")} />
              <span className={cn("min-w-0 flex-1 truncate text-[13px] leading-[18px]", INK, n.fresh ? "font-semibold" : "font-medium")}>{n.title}</span>
              <span className="shrink-0 text-[12px] text-[#6b7280]">{isSameDay(n.at, new Date()) ? "Today" : format(n.at, "d MMM")}</span>
            </span>
          ))
        ) : (
          <Quiet>Nothing new.</Quiet>
        )}
      </StackTile>
    </>
  );

  return {
    canOpen: true,
    head,
    body,
    badge: todo ? { text: `${todo} to do`, tone: "warn" } : { text: "All clear", tone: "ok" },
    label: `Actions for today: ${todo} to do, ${unread} new notifications, ${offPeople.length} not in field`,
  };
}
