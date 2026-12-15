"use client";

import { useState } from "react";
import { Menu, ListChecks, Eye, SlidersHorizontal, CircleCheckBig, RotateCw } from "lucide-react";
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
import { Drawer } from "@/design-system";
import { UserSelect } from "@calendar/components/calendar/header/user-select";
import { toast } from "sonner";

const MOBILE_LAYER_MAP = {
  month: "month-expanded",
  week: "week",
  agenda: "agenda",
  // year: "year",
};

export function MobileCalendarHeader() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // The eye button's bottom sheet: the same people list as the desktop
  // filter, opened in one tap. Done closes it.
  const [viewerOpen, setViewerOpen] = useState(false);
  const {
    view,
    setView,
    setSelectedDate,
    setMobileLayer,
    events, showOnlyApprovedLeaves, showOnlyTodoList, setShowOnlyTodoList, setSelectedStatuses,
    setShowOnlyApprovedLeaves,
    syncCalendar,
    selectedUserId,
    enabledTagIds,
  } = useCalendar();
  const [isSyncing, setIsSyncing] = useState(false);
  const today = new Date();
  const todayDate = format(today, "d");
  const selectedViewerCount = Array.isArray(selectedUserId) ? selectedUserId.length : 0;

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
        setMobileLayer("month-agenda");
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
      <header className="flex items-center gap-1 border-b px-2 py-1.5 min-[769px]:hidden">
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
          className="mr-auto h-8 shrink-0 border px-2 text-sm"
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

        <Button
          variant="ghost"
          size="icon"
          className="relative size-9 shrink-0"
          aria-label="Choose whose calendars to view"
          title="Choose whose calendars to view"
          aria-haspopup="dialog"
          aria-expanded={viewerOpen}
          onClick={() => setViewerOpen(true)}
        >
          <Eye className="h-5 w-5" />
          {selectedViewerCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {selectedViewerCount}
            </span>
          )}
        </Button>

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

      <CalendarSidebar
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
      />

      {/* Whose calendars: a bottom sheet with the desktop filter's list
          (search, designation, department, All, the names, Just me / Done).
          Fixed height, so typing in the search does not make it jump; only
          the names scroll. A drag down from the top of the names, the grab
          bar or the dim area closes it, and so does the back button. Full
          width on a phone; capped at 40rem on a tablet. */}
      <Drawer.Root
        side="bottom"
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        backName="calendar-people"
      >
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Backdrop />
            <Drawer.Viewport>
              <Drawer.Popup className="h-[85dvh]" style={{ maxInlineSize: "40rem" }}>
                <Drawer.Handle />
                <Drawer.Title className="sr-only">
                  Choose whose calendars to view
                </Drawer.Title>
                <UserSelect mode="sheet" onDone={() => setViewerOpen(false)} />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    </>
  );
}
