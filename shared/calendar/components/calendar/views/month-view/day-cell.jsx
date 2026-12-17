"use client";;
import { cva } from "class-variance-authority";
import { format, isToday, startOfDay, isSunday, isSameMonth } from "date-fns";
import { motion } from "framer-motion";
import { useMemo, useCallback } from "react";
import { isBefore } from "date-fns";
import { useCalendar } from "../../contexts/calendar-context";
import { cn } from "@calendar/lib/utils";
import { transition } from "@calendar/components/calendar/animations";
import { DroppableArea } from "@calendar/components/calendar/dnd/droppable-area";
import { getMonthCellEvents } from "@calendar/components/calendar/helpers";
import { useMediaQuery } from "@calendar/components/calendar/hooks";
import { EventBullet } from "@calendar/components/calendar/views/month-view/event-bullet";
import { MonthEventBadge } from "@calendar/components/calendar/views/month-view/month-event-badge";
import { AddEditEventDialog } from "../../dialogs/add-edit-event-dialog";
import { Button } from "@calendar/components/ui/button";
import { Plus } from "lucide-react";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { isEmployeeOnApprovedLeave } from "@calendar/lib/calendar/leaveDay";
import { HOLIDAY_STYLES } from "@calendar/lib/calendar/holidays";
import { FieldDayChip, useFieldDayPlace } from "@calendar/components/calendar/field/field-ui";
import { DAY_TAG_TONE, dayTag } from "@calendar/lib/calendar/dayTag";
import { employeeIdsOf } from "@calendar/components/calendar/stack/use-today";

export const dayCellVariants = cva("text-white", {
  variants: {
    color: {
      blue: "bg-blue-600 dark:bg-blue-500 hover:bg-blue-700 dark:hover:bg-blue-400 ",
      green:
        "bg-green-600 dark:bg-green-500 hover:bg-green-700 dark:hover:bg-green-400",
      red: "bg-red-600 dark:bg-red-500 hover:bg-red-700 dark:hover:bg-red-400",
      indigo: "bg-indigo-600 dark:bg-indigo-500 hover:bg-indigo-700 dark:hover:bg-indigo-400",
      yellow: 
        "bg-yellow-600 dark:bg-yellow-500 hover:bg-yellow-700 dark:hover:bg-yellow-400",
      purple:
        "bg-purple-600 dark:bg-purple-500 hover:bg-purple-700 dark:hover:bg-purple-400",
      orange:
        "bg-orange-600 dark:bg-orange-500 hover:bg-orange-700 dark:hover:bg-orange-400",
      gray: "bg-gray-600 dark:bg-gray-500 hover:bg-gray-700 dark:hover:bg-gray-400",
      teal: "bg-teal-600 dark:bg-teal-500 hover:bg-teal-700 dark:hover:bg-teal-400",
    },
  },
  defaultVariants: {
    color: "blue",
  },
});

const MAX_VISIBLE_EVENTS_DESKTOP = 2;
const MAX_VISIBLE_EVENTS_MOBILE = 1;


export function DayCell({
  cell,
  events,
  eventPositions, mobweek = false
}) {
  const { day, currentMonth, date } = cell;
  const isMobile = useMediaQuery("(max-width: 768px)");
  const { setEventListDate, isEventListOpen, setSelectedDate, activeDate, setActiveDate, mobileLayer, allEvents, holidaysByDate } = useCalendar();
  // The holiday on this day from the user's ERP Holiday List, e.g. "Diwali".
  const holiday = currentMonth ? holidaysByDate?.[format(date, "yyyy-MM-dd")] : undefined;
  const isSelected =
    activeDate &&
    startOfDay(activeDate).getTime() === startOfDay(date).getTime();
  const toggleDateSelection = () => {
    const isSame =
      activeDate &&
      startOfDay(activeDate).getTime() === startOfDay(date).getTime();

    const nextDate = isSame ? null : date;

    // Picks the day only: the month keeps its full height. On a phone a
    // second tap on the picked day opens its events (the bottom sheet).
    if (isSame && isMobile) {
      if (events?.length) setEventListDate(date);
      return;
    }
    setActiveDate(nextDate);
    setSelectedDate(date);
  };

  // The phone's one word for the day: town, Travel, Meeting, holiday.
  const fieldPlace = useFieldDayPlace(date);
  const tag = useMemo(
    () =>
      currentMonth
        ? dayTag({
            holiday,
            events,
            fieldPlace,
            mine: (e) => employeeIdsOf(e).has(String(LOGGED_IN_USER.id)),
          })
        : null,
    [currentMonth, holiday, events, fieldPlace]
  );


  // Memoize cellEvents and currentCellMonth for performance
  const { cellEvents, currentCellMonth } = useMemo(() => {
    const cellEvents = getMonthCellEvents(date, events, eventPositions);
    const currentCellMonth = startOfDay(new Date(date.getFullYear(), date.getMonth(), 1));
    return { cellEvents, currentCellMonth };
  }, [date, events, eventPositions]);
  const visibleEvents = isMobile
    ? cellEvents.slice(0, MAX_VISIBLE_EVENTS_MOBILE)
    : cellEvents.slice(0, MAX_VISIBLE_EVENTS_DESKTOP);

  const hiddenEventsCount = cellEvents.length - visibleEvents.length;
  // Memoize event rendering for each position with animation
  const renderEventAtPosition = useCallback((position) => {
    const event = cellEvents.find((e) => e.position === position);
    if (!event) {
      return (
        <motion.div
          key={`empty-${position}`}
          className="lg:flex-1"
          initial={false}
          animate={false} />
      );
    }
    const showBullet = isSameMonth(new Date(event.startDate), currentCellMonth);

    return (
      <motion.div
        key={`event-${event.id}-${position}`}
        className="lg:flex-1"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: position * 0.1, ...transition }}>
        <>
          {!isEventListOpen && showBullet && (
            <EventBullet className="lg:hidden" color={event.color} />
          )}
          <MonthEventBadge className="hidden lg:flex" event={event} cellDate={startOfDay(date)} />
        </>
      </motion.div>
    );
  }, [cellEvents, currentCellMonth, date]);

  const showMoreCount = cellEvents.length - MAX_VISIBLE_EVENTS_DESKTOP;

  const showMobileMore = isMobile && currentMonth && showMoreCount > 0;
  const showDesktopMore = !isMobile && currentMonth && showMoreCount > 0;
  const isPastDate = isBefore(startOfDay(date), startOfDay(new Date()));
  // Own approved leave on this day - adding an event here is pointless, so the
  // quick-add affordance is swapped for a plain "On leave" note instead.
  const isLeaveDay = useMemo(
    () => isEmployeeOnApprovedLeave(allEvents, LOGGED_IN_USER.id, date),
    [allEvents, date]
  );
  const cellContent = useMemo(() => (
    <motion.div
      className={cn(
        "flex h-full flex-col gap-1 border-l border-t transition-colors",
        // Phone: the "+N more" tap area below stays inside its own day.
        isMobile && "overflow-hidden",
        isSunday(date) && "border-l-0",
        currentMonth && !isSelected && "lg:hover:bg-muted/40",
        holiday && !isSelected && HOLIDAY_STYLES.wash,
        isSelected &&
        "ring-1 ring-inset ring-gray-400 dark:ring-gray-600 bg-gray-50/60 dark:bg-gray-900/40"
      )}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={transition}>
      <DroppableArea
        date={date}
        className="w-full h-full py-0.5 lg:py-2  pointer-events-none"
      >
        <motion.span
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            "h-6 px-1 text-[8px] lg:text-xs font-semibold lg:px-2",
            !currentMonth && "opacity-20",
            holiday && HOLIDAY_STYLES.text,
            isToday(date) &&
            "flex w-6 translate-x-1 items-center justify-center rounded-full bg-primary px-0 font-bold text-primary-foreground"
          )}
        >
          {day}
        </motion.span>
        {holiday ? (
          <span
            title={holiday}
            className={cn(
              "block truncate px-1 text-[7px] font-medium leading-tight lg:px-2 lg:text-[11px]",
              HOLIDAY_STYLES.text
            )}
          >
            {holiday}
          </span>
        ) : null}
        {/* the day's travel from Field expenses (ex-HQ / outstation), own calendar only */}
        {currentMonth && <FieldDayChip date={date} />}
        <motion.div
          className={cn(
            "flex gap-0 px-0  lg:h-max-content overflow-hidden lg:flex-col lg:gap-1 w-full",
            !currentMonth && "opacity-50"
          )}>
          {!isPastDate && cellEvents.length === 0 ? (
            <div className="w-full h-full hidden md:flex  flex justify-center items-center group">
              {isLeaveDay ? (
                <span className="text-[10px] lg:text-xs font-medium text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  On leave
                </span>
              ) : (
                <AddEditEventDialog startDate={date}>
                  <Button
                    variant="ghost"
                    onPointerDownCapture={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className="border opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-auto"
                  >
                    <Plus className="h-4 w-4" />
                    <span className="max-sm:hidden">Add Event</span>
                  </Button>
                </AddEditEventDialog>
              )}
            </div>
          ) : (
            visibleEvents.map((event, index) => (
              <motion.div
                key={`event-${event.id}`}
                className="lg:flex-1 w-full"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05, ...transition }}
              >
                <MonthEventBadge
                  className="flex"
                  event={event}
                  cellDate={startOfDay(date)}
                  isMobile={isMobile}
                />
                {/* {!isMobile && (
                  <MonthEventBadge
                    className="hidden lg:flex"
                    event={event}
                    cellDate={startOfDay(date)}
                  />
                )}

                {isMobile && (
                  <EventBullet color={event.color} />
                )} */}
              </motion.div>
            ))
          )}

        </motion.div>

        {mobileLayer === "month-expanded" && hiddenEventsCount > 0 && currentMonth && (
          // <div className="px-1 ">
            <button
              type="button"
              onPointerDownCapture={(e) => e.stopPropagation()}  // 🔥 REQUIRED
              onClick={(e) => {
                e.stopPropagation();
                setSelectedDate(date);
                setEventListDate(date);
              }}
              className={cn(
                "px-1 text-[8px] leading-[8px] lg:text-xs font-semibold text-muted-foreground hover:text-foreground pointer-events-auto",
                // Phone: the label stays small, but the tap area is 44 x 44 px,
                // from the label down (not up over the event above it).
                isMobile && "relative after:absolute after:left-0 after:top-0 after:h-11 after:w-11 after:content-['']"
              )}
            >
              +{hiddenEventsCount} more
            </button>
          // </div>
        )}
      </DroppableArea>
    </motion.div>
  ), [
    date,
    day,
    isMobile,
    currentMonth,
    cellEvents,
    isLeaveDay,
    holiday,
    showMobileMore,
    showDesktopMore,
    showMoreCount,
    renderEventAtPosition,
  ]);
  if (!isMobile || (!currentMonth && mobweek)) {
    return (
      <motion.div className={mobweek ? "w-full" : "min-h-0 min-w-0"}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          if (!currentMonth) return;

          const isSame =
            activeDate &&
            startOfDay(activeDate).getTime() === startOfDay(date).getTime();

          setActiveDate(isSame ? null : date);
          setSelectedDate(date);
        }}
      >
        {cellContent}
      </motion.div>
    );

  }
  if (isMobile && !mobweek) {
    const today = isToday(date);
    const [tb, tf] = tag ? DAY_TAG_TONE[tag.kind] : [];
    return (
      <div className="min-h-0 min-w-0" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={toggleDateSelection}
          aria-pressed={Boolean(isSelected)}
          aria-label={`${format(date, "EEEE d MMMM")}${tag ? `, ${tag.text}` : ""}${today ? ", today" : ""}${events?.length ? `, ${events.length} ${events.length === 1 ? "event" : "events"}` : ""}`}
          className={cn(
            "flex h-full w-full flex-col items-center gap-1 overflow-hidden border-l border-t border-[#e4e7ec] px-0.5 pb-1 pt-1.5",
            isSunday(date) && "border-l-0",
            isSelected ? "bg-[#eaf0ff]" : "bg-white"
          )}
        >
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] leading-[18px] tabular-nums",
              isSelected ? "bg-[#1a4fd6] font-semibold text-white" : currentMonth ? "text-[#1b2559]" : "text-[#6b7280]",
              today ? "font-semibold" : !isSelected && "font-medium",
              today && !isSelected && "shadow-[inset_0_0_0_1.5px_#1a4fd6]"
            )}
          >
            {day}
          </span>
          {tag && (
            <span
              title={tag.text}
              style={{ background: tb, color: tf }}
              className="max-w-full truncate rounded-md px-[3px] py-px text-[11px] font-medium leading-4"
            >
              {tag.text}
            </span>
          )}
        </button>
      </div>
    );
  }

  if (isMobile) {
    return (
      <motion.div className={mobweek ? "w-full" : "min-h-0 min-w-0"}
        onPointerDown={(e) => e.stopPropagation()
        }
        onClick={toggleDateSelection}
      >
        {cellContent}
      </motion.div >

    );
  }

  return cellContent;
}
