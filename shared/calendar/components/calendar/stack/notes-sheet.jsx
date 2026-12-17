"use client";

/* The Notifications sheet of the Actions card (17 Dec 2026, after the Elbrit
   calendar prototype): filter chips with their new counts, the notes grouped
   by day, a blue dot on the new ones. A tap marks it read and opens what it
   is about; Mark all as read clears the dots. */

import { useMemo, useState } from "react";
import { format, isSameDay } from "date-fns";
import { CalendarDays, MapPin, ReceiptText, Ticket } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { NOTE_KINDS, whenGroup } from "@calendar/components/calendar/stack/use-today";
import { INK, LINE_BTN, StackSheet } from "@calendar/components/calendar/stack/stack-ui";

const ICON = { travel: Ticket, leave: CalendarDays, claims: ReceiptText, plans: MapPin };
const ORDER = ["Coming up", "Today", "Yesterday", "Earlier"];

export function NotesSheet({ open, onOpenChange, feed, unread, markRead, onOpenNote }) {
  const [kind, setKind] = useState("all");
  const shown = kind === "all" ? feed : feed.filter((n) => n.kind === kind);

  const groups = useMemo(() => {
    const by = new Map();
    shown.forEach((n) => {
      const g = whenGroup(n.at);
      if (!by.has(g)) by.set(g, []);
      by.get(g).push(n);
    });
    return ORDER.filter((g) => by.has(g)).map((g) => [g, by.get(g)]);
  }, [shown]);

  const chips = NOTE_KINDS.map((k) => ({
    ...k,
    n: (k.key === "all" ? feed : feed.filter((x) => x.kind === k.key)).filter((x) => x.fresh).length,
  }));

  const tap = (n) => {
    markRead(n.id);
    onOpenNote(n);
  };

  return (
    <StackSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Notifications"
      sub={unread ? `${unread} new` : null}
      footer={unread ? (
        <button type="button" className={cn(LINE_BTN, "w-full")} onClick={() => markRead(feed.filter((n) => n.fresh).map((n) => n.id))}>
          Mark all as read
        </button>
      ) : null}
    >
      <div role="group" aria-label="Show" className="sticky top-0 z-[1] flex gap-2.5 overflow-x-auto bg-[#f5f6f8] px-4 pb-3 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {chips.map((c) => {
          const on = kind === c.key;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              aria-label={c.n ? `${c.label}, ${c.n} new` : c.label}
              onClick={() => setKind(c.key)}
              className={cn(
                "relative h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors",
                on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#e4e7ec] bg-white text-[#374151] hover:bg-[#edeff3]"
              )}
            >
              {c.label}
              {c.n > 0 && (
                <span aria-hidden className="absolute -right-1 -top-1.5 h-[22px] min-w-[22px] rounded-full border-2 border-white bg-[#1a4fd6] px-1 text-center text-[11px] font-bold leading-[18px] text-white tabular-nums">
                  {c.n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 px-4 pb-4">
        {!shown.length && <p className="m-0 px-1 pt-2 text-[14px] leading-5 text-[#6b7280]">Nothing here yet.</p>}
        {groups.map(([g, list]) => (
          <section key={g} aria-label={g} className="flex flex-col gap-2">
            <h3 className="m-0 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b7280]">{g}</h3>
            <div className="overflow-hidden rounded-xl border border-[#e4e7ec] bg-white">
              {list.map((n, i) => {
                const Icon = ICON[n.kind] ?? CalendarDays;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => tap(n)}
                    aria-label={`${n.fresh ? "New. " : ""}${n.title}. ${n.sub}`}
                    className={cn("flex min-h-16 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[#f5f6f8]", i > 0 && "border-t border-[#e4e7ec]")}
                  >
                    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#f5f6f8] text-[#374151]">
                      <Icon className="size-[18px]" strokeWidth={1.5} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn("truncate text-[14px] leading-5", INK, n.fresh ? "font-semibold" : "font-medium")}>{n.title}</span>
                      <span className="truncate text-[12px] leading-4 text-[#6b7280]">{n.sub}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5 self-start pt-0.5">
                      <span className="text-[12px] leading-4 text-[#6b7280]">{isSameDay(n.at, new Date()) ? "Today" : format(n.at, "d MMM")}</span>
                      {n.fresh && <i className="size-2 rounded-full bg-[#1a4fd6]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </StackSheet>
  );
}
