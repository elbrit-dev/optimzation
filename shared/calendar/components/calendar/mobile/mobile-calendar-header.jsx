"use client";

import { useRef, useState } from "react";
import {
  Menu,
  ListChecks,
  Eye,
  SlidersHorizontal,
  CircleCheckBig,
  RotateCw,
} from "lucide-react";
import { motion } from "framer-motion";
import { slideFromLeft, transition } from "@calendar/components/calendar/animations";
import { Button } from "@calendar/components/ui/button";
import { format } from "date-fns";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@calendar/components/ui/dropdown-menu";
import { CalendarSidebar } from "@calendar/components/calendar/mobile/calendar-sidebar";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { cn } from "@calendar/lib/utils";
import { tabs } from "@calendar/components/calendar/header/view-tabs";
import { DateNavigator } from "@calendar/components/calendar/header/date-navigator";
import { isTagEnabled, STATUS, TAG_IDS } from "@calendar/components/calendar/constants";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@calendar/components/ui/popover";
import {
  PhoneViewerCard,
  isCalendarUndoEvent,
  useViewingSummary,
  viewingTitle,
} from "@calendar/components/calendar/header/user-select";
import { toast } from "sonner";

const MOBILE_LAYER_MAP = {
  month: "month-expanded",
  week: "week",
  agenda: "agenda",
  // year: "year",
};

export function MobileCalendarHeader() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const {
    view,
    setView,
    setSelectedDate,
    setMobileLayer,
    events, showOnlyApprovedLeaves, showOnlyTodoList, setShowOnlyTodoList, setSelectedStatuses,
    setShowOnlyApprovedLeaves,
    syncCalendar,
    enabledTagIds,
  } = useCalendar();
  const [isSyncing, setIsSyncing] = useState(false);
  const today = new Date();
  const todayDate = format(today, "d");

  /* WHOSE CALENDARS: the eye and its card (PhoneViewerCard), as in the
     live app. The badge is how many people are on the calendar ("99+"
     above 99), left off when it shows only you. */
  const [viewerOpen, setViewerOpen] = useState(false);
  const viewing = useViewingSummary();
  const viewingLabel = viewingTitle(viewing);
  const eyeBadge =
    viewing.onlyYou || viewing.count === 0
      ? null
      : viewing.count > 99
      ? "99+"
      : String(viewing.count);
  // "+ Add calendar" was tapped: the Scheduler opens once the card has
  // closed.
  const schedulerNextRef = useRef(false);

  const handleViewerOpenChange = (next, details) => {
    // A tap on the calendar's Undo toast (after a bin or Clear filter)
    // keeps the card open, so the person is seen coming back.
    if (!next && isCalendarUndoEvent(details)) {
      details?.cancel?.();
      return;
    }
    if (next) schedulerNextRef.current = false;
    setViewerOpen(next);
  };

  // Close the card first, then open the Scheduler (the two-mode list):
  // the focus is back on the eye by then, and goes back there when the
  // Scheduler closes.
  const openSchedulerFromCard = () => {
    schedulerNextRef.current = true;
    setViewerOpen(false);
  };
  const handleViewerClosed = (open) => {
    if (open || !schedulerNextRef.current) return;
    schedulerNextRef.current = false;
    setSidebarOpen(true);
  };

  const handleTodayClick = () => {
    setSelectedDate(today);
    // 👇 keep current semantic view
    setMobileLayer(MOBILE_LAYER_MAP[view] ?? "month-expanded");
  };

  const handleSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      await syncCalendar();
      toast.success("Calendar up to date");
    } catch (err) {
      console.error("Failed to sync calendar", err);
      // Without this a failed sync is indistinguishable from a successful one
      // that found nothing new.
      toast.error(err?.message || "Couldn't sync the calendar");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleViewChange = (nextView) => {
    setView(nextView);
    setMobileLayer(MOBILE_LAYER_MAP[nextView]);
  };
  const handleAgendaToggle = (
    setCurrentToggle,
    setOtherToggle,
    status
  ) => {
    setCurrentToggle((prev) => {
      const next = !prev;

      if (next) {
        setOtherToggle(false);

        if (status) {
          setSelectedStatuses([status.toLowerCase()]);
        } else {
          // Todo mode clears status filter
          setSelectedStatuses([]);
        }

        setView("agenda");
        setMobileLayer("agenda");
      } else {
        setSelectedStatuses([]);
        setView("month");
        setMobileLayer("month-expanded");
      }

      return next;
    });
  };
  const isAgendaFilterActive = showOnlyApprovedLeaves || showOnlyTodoList;
  const canFilterLeaves = isTagEnabled(TAG_IDS.LEAVE, enabledTagIds);
  const canFilterTodos = isTagEnabled(TAG_IDS.TODO_LIST, enabledTagIds);

  return (
    <>
      {/* One row: date on the left, then the two controls reached constantly
          (sync, whose calendars) as buttons. View switching and the agenda
          filters sit behind a single menu, so the row is a fixed width and
          nothing gets clipped by the calendar's overflow-hidden shell. */}
      {/* Hidden from 769px, not from 768px (md): the calendar shows this
          header up to and including 768px, so at exactly 768px (an iPad
          held upright) there used to be no header at all. */}
      {/* gap-0.5 (and Today's ml-0.5): the row has room to spare at
          360 px, so the month ("Dec 26") is never cut. */}
      <header
        className="flex items-center gap-0.5 border-b px-2 py-1.5 min-[769px]:hidden"
      >
        <Button
          variant="ghost"
          size="icon"
          className="size-9 shrink-0"
          aria-label="Open scheduler"
          onClick={() => setSidebarOpen(true)}
        >
          <Menu />
        </Button>

        <motion.div
          className="flex min-w-0 items-center"
          variants={slideFromLeft}
          initial="initial"
          animate="animate"
          transition={transition}
        >
          <DateNavigator view={view} events={events} />
        </motion.div>

        {/* TODAY */}
        <Button
          onClick={handleTodayClick}
          className="ml-0.5 mr-auto h-8 shrink-0 border px-2 text-sm"
          variant="ghost"
        >
          {todayDate}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0"
          onClick={handleSync}
          disabled={isSyncing}
          aria-label="Sync calendar data"
          title="Refresh calendar data"
        >
          <RotateCw className={cn("h-5 w-5", isSyncing && "animate-spin")} />
        </Button>

        {/* WHOSE CALENDARS: the eye (36 px, like the icons beside it) and
            its card: who is on the calendar, a bin for each, Clear filter
            and + Add calendar (which opens the Scheduler). The blue badge
            sits over the eye's corner and takes no room in the row. */}
        <Popover
          open={viewerOpen}
          onOpenChange={handleViewerOpenChange}
          onOpenChangeComplete={handleViewerClosed}
        >
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              // [&_svg]:size-5: the Button makes every icon 16 px; the eye
              // is 20 px.
              className="relative size-9 shrink-0 [&_svg]:size-5"
              aria-label={viewingLabel}
              title="Whose calendars you are viewing"
            >
              <Eye />
              {eyeBadge ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1465c2] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white"
                >
                  {eyeBadge}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
          {/* Up to 360 px wide, 12 px clear of the screen's edges; 8 px
              under the eye, its right edge in line with it. */}
          <PopoverContent
            align="end"
            side="bottom"
            sideOffset={8}
            aria-label="Calendars you are viewing"
            className="w-[min(360px,calc(100vw-24px))] rounded-[16px] border-[#e5e7eb] bg-white p-3 text-[#0f172a] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)]"
          >
            <PhoneViewerCard onAddCalendar={openSchedulerFromCard} />
          </PopoverContent>
        </Popover>

        {/* VIEW + AGENDA FILTERS */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative size-9 shrink-0"
              aria-label="View and filters"
              title="View and filters"
            >
              <SlidersHorizontal className="h-5 w-5" />
              {/* The filters used to advertise themselves by turning their icon
                  blue; behind a menu they need a marker of their own. */}
              {isAgendaFilterActive && (
                <span className="absolute right-1 top-1 size-2 rounded-full bg-primary" />
              )}
            </Button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" sideOffset={8} className="w-56">
            <DropdownMenuLabel>View</DropdownMenuLabel>
            {tabs
              .filter((tab) => tab.value !== "day")
              .map(({ name, value, icon: Icon }) => (
                <DropdownMenuItem
                  key={value}
                  onClick={() => handleViewChange(value)}
                  className={cn(
                    "flex items-center gap-2",
                    view === value && "bg-muted font-medium"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {name}
                </DropdownMenuItem>
              ))}

            {(canFilterLeaves || canFilterTodos) && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Show only</DropdownMenuLabel>

                {canFilterLeaves && (
                  <DropdownMenuCheckboxItem
                    checked={showOnlyApprovedLeaves}
                    onCheckedChange={() =>
                      handleAgendaToggle(
                        setShowOnlyApprovedLeaves,
                        setShowOnlyTodoList,
                        STATUS.APPROVED
                      )
                    }
                  >
                    <CircleCheckBig className="mr-2 h-4 w-4" />
                    Approved leaves
                  </DropdownMenuCheckboxItem>
                )}

                {canFilterTodos && (
                  <DropdownMenuCheckboxItem
                    checked={showOnlyTodoList}
                    onCheckedChange={() =>
                      handleAgendaToggle(
                        setShowOnlyTodoList,
                        setShowOnlyApprovedLeaves
                      )
                    }
                  >
                    <ListChecks className="mr-2 h-4 w-4" />
                    Todo list
                  </DropdownMenuCheckboxItem>
                )}
              </>
            )}

          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {/* The Scheduler: Agenda / Week / Month and whose calendars to view.
          Opened by ☰ and by the eye card's + Add calendar. */}
      <CalendarSidebar
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
      />
    </>
  );
}
