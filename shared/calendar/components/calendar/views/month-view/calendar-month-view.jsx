"use client";
import { addDays, parseISO, startOfDay } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import { useMemo, startTransition, useEffect, useState } from "react";
import {
  staggerContainer,
  SwipeFadeVariants,
  transition,
} from "@calendar/components/calendar/animations";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import {
  calculateMonthEventPositions,
  getCalendarCells,
  navigateDate,
} from "@calendar/components/calendar/helpers";
import { DayCell } from "@calendar/components/calendar/views/month-view/day-cell";
import { EventListDialog } from "../../dialogs/events-list-dialog";
import { useMediaQuery } from "@calendar/components/calendar/hooks";
import { AgendaEvents } from "@calendar/components/calendar/views/agenda-view/agenda-events";
import { CalendarVerticalSwipeLayer } from "../../mobile/CalendarVerticalSwipeLayer";

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SWIPE_THRESHOLD = 80;

const dayKey = (date) =>
  date.getFullYear() * 10000 + date.getMonth() * 100 + date.getDate();

/* Each day cell's own events, worked out once for the whole grid.

   A cell shows an event when its day lies between the event's start day and
   end day, both included (or is one of those two days, when the dates are
   reversed or one of them is unreadable) -- the test getMonthCellEvents
   makes. Each cell used to make that test against EVERY event: with everyone
   picked in the Planner (~26,000 events) that was over two million date
   reads per redraw of the grid, and the grid redraws more than once. Now each
   event is read once and goes to the days it covers, in the same order, and
   the cell runs its usual test on that short list -- so it shows exactly the
   same events as before. */
function groupEventsByCell(cells, events) {
  const buckets = cells.map(() => []);
  if (!cells.length) return buckets;

  const cellIndexByDay = new Map();
  cells.forEach((cell, index) => cellIndexByDay.set(dayKey(cell.date), index));
  const firstDay = startOfDay(cells[0].date);
  const lastDay = startOfDay(cells[cells.length - 1].date);

  const addTo = (day, event) => {
    const index = cellIndexByDay.get(dayKey(day));
    if (index !== undefined) buckets[index].push(event);
  };

  for (const event of events) {
    const start = parseISO(event.startDate);
    const end = parseISO(event.endDate);
    const startOk = !Number.isNaN(start.getTime());
    const endOk = !Number.isNaN(end.getTime());

    if (startOk && endOk && start <= end) {
      const startDay = startOfDay(start);
      const endDay = startOfDay(end);
      let day = startDay < firstDay ? firstDay : startDay;
      const stop = endDay > lastDay ? lastDay : endDay;
      while (day <= stop) {
        addTo(day, event);
        day = addDays(day, 1);
      }
      continue;
    }

    // Reversed or partly unreadable dates: only the readable start / end day.
    if (startOk) addTo(start, event);
    if (endOk && !(startOk && dayKey(start) === dayKey(end))) addTo(end, event);
  }

  return buckets;
}

export function CalendarMonthView({
  singleDayEvents,
  multiDayEvents,
}) {
  const { selectedDate, setSelectedDate, activeDate,setActiveDate,mobileLayer } = useCalendar();
  const isMobile = useMediaQuery("(max-width: 768px)");

  // const [isCollapsed, setIsCollapsed] = useState(false);
  const isCollapsed = isMobile && mobileLayer === "month-agenda";


  /* --------------------------------
     Collapse only when activeDate exists
  -------------------------------- */
  // useEffect(() => {
  //   if (isMobile && activeDate) {
  //     setIsCollapsed(true);
  //   }
  // }, [activeDate, isMobile]);

  const cells = useMemo(
    () => getCalendarCells(selectedDate),
    [selectedDate]
  );

  const eventPositions = useMemo(
    () =>
      calculateMonthEventPositions(
        multiDayEvents,
        singleDayEvents,
        selectedDate
      ),
    [multiDayEvents, singleDayEvents, selectedDate]
  );

  // After eventPositions: working out the positions puts the two lists in
  // date order (in place), and the cells have always listed them in that order.
  const cellEvents = useMemo(
    () => groupEventsByCell(cells, [...multiDayEvents, ...singleDayEvents]),
    // eventPositions: rebuilt in the new order whenever the lists were re-sorted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cells, multiDayEvents, singleDayEvents, eventPositions]
  );

  /* ================================
     Horizontal swipe (month navigation)
  ================================ */
  const handleDragEnd = (_, info) => {
    if (!isMobile) return;
  
    const offsetX = info.offset.x;
    if (Math.abs(offsetX) < SWIPE_THRESHOLD) return;
  
    const direction = offsetX < 0 ? "next" : "previous";
  
    // 📱 DAY SWIPE (when a day is selected)
    if (activeDate) {
      startTransition(() => {
        const nextDay =
          direction === "next"
            ? addDays(activeDate, 1)
            : addDays(activeDate, -1);
  
        // update BOTH
        setActiveDate(nextDay);
        setSelectedDate(nextDay);
      });
  
      return;
    }
  
    // 📅 MONTH SWIPE (no day selected)
    startTransition(() => {
      setSelectedDate((prev) =>
        navigateDate(prev, "month", direction)
      );
    });
  };
  
  return (
    <motion.div
      variants={staggerContainer}
      initial={false}
      transition={{ duration: 0.3, ease: "easeInOut" }}
      animate={{ y: 0 }}
      className="flex-1 min-h-0 h-full flex flex-col overflow-hidden"
    >
      <motion.div
        className={`overflow-hidden ${isCollapsed ? 'mobile-height':''}`}
        animate={{ height: isCollapsed ? "60%" : "100%" }}
      >
        <div className="grid grid-cols-7">
          {WEEK_DAYS.map((day, index) => (
            <motion.div
              key={day}
              className="flex items-center justify-center py-2"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05, ...transition }}
            >
              <span className="text-[11px] font-semibold uppercase tracking-wide text-t-quaternary">
                {day}
              </span>
            </motion.div>
          ))}
        </div>
    
        {/* Swipeable month grid */}
        <CalendarVerticalSwipeLayer style={{ height: isCollapsed ? "85%" : "100%" }}>
        <AnimatePresence initial={false}>
          <motion.div
            variants={SwipeFadeVariants}
            initial="initial"
            exit="exit"
            transition={{ duration: 0.12, ease: "easeOut" }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.12}
            onDragEnd={handleDragEnd}
             className="flex flex-wrap h-full"
            // className="grid grid-cols-7 grid-rows-6 h-full min-h-0"
          >
            {/* <CalendarVerticalSwipeLayer> */}
            {cells.map((cell, index) => (
              <DayCell
                key={index}
                cell={cell}
                events={cellEvents[index]}
                eventPositions={eventPositions}
              />
            ))}
            {/* </CalendarVerticalSwipeLayer> */}
          </motion.div>
        </AnimatePresence>
        </CalendarVerticalSwipeLayer>
      </motion.div>
      {!isMobile && <EventListDialog />}

      {isMobile && mobileLayer === "month-agenda" && (
        <div className="overflow-y-scroll [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] border-t">
          <AgendaEvents scope={activeDate ? "day" : "month"} />
        </div>
      )}
    </motion.div>
  );
}
