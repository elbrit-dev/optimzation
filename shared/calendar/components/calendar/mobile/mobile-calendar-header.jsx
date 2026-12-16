"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Menu,
  ListChecks,
  SlidersHorizontal,
  CircleCheckBig,
  RotateCw,
  ChevronDown,
  UserRound,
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
  FaceStack,
  usePickerVisibleUsers,
} from "@calendar/components/calendar/header/user-select";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { toast } from "sonner";

const MOBILE_LAYER_MAP = {
  month: "month-expanded",
  week: "week",
  agenda: "agenda",
  // year: "year",
};

/* WHOSE CALENDARS, AT A GLANCE: the people chip in the header.
   Up to 3 faces (the newest picked first, overlapping) and who: "You", the
   person's name, "3 people" or "Everyone". Below 380 px wide only the
   faces and the arrow show; the name is at most 120 px, then "…". */
function usePeopleChip() {
  const { users = [], selectedUserId } = useCalendar();
  const visibleUsers = usePickerVisibleUsers();
  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);

  return useMemo(() => {
    const ids = Array.isArray(selectedUserId) ? selectedUserId : [];
    const visibleIds = new Set(visibleUsers.map((user) => user.id));
    // No filter (an empty list), or every person in the list by name.
    const everyone =
      ids.length === 0 ||
      (visibleIds.size > 1 &&
        ids.length >= visibleIds.size &&
        ids.filter((id) => visibleIds.has(id)).length === visibleIds.size);

    const faces = (ids.length ? ids.slice(-3).reverse() : visibleUsers.slice(0, 3).map((u) => u.id))
      .map((id) => usersById.get(id))
      .filter(Boolean);

    let label;
    if (everyone) label = "Everyone";
    else if (ids.length === 1) {
      label = ids[0] === LOGGED_IN_USER.id ? "You" : usersById.get(ids[0])?.name || "1 person";
    } else label = `${ids.length} people`;
    // How many people: for the small number on the faces when the name
    // does not fit.
    const count = ids.length || visibleIds.size;

    return { faces, label, count };
  }, [selectedUserId, visibleUsers, usersById]);
}

// The chip's sizes (px): 24 px faces overlapping by 9, its padding (4 left,
// 6 right), the 16 px arrow and the 4 px gaps between its parts.
const CHIP_FACE = 24;
const CHIP_OVERLAP = 9;
const CHIP_BASE = 4 + 6 + 16 + 4;
const CHIP_LABEL_GAP = 4;
const CHIP_LABEL_MAX = 120;
// A name cut shorter than this is no help: then only the faces show.
const CHIP_LABEL_MIN = 56;
// Always left over in the row, so rounding or a slightly wider font never
// cuts the month.
const CHIP_SPARE = 4;
const chipFacesWidth = (count) => CHIP_FACE + Math.max(0, count - 1) * (CHIP_FACE - CHIP_OVERLAP);

/* NOTHING IN THE HEADER ROW WRAPS OR IS CUT. The other parts (menu, date
   arrows and month, Today, Sync, view menu) take ~272 px, so at 360 px the
   chip has ~60 px: one face and the arrow. This works out, from what the
   row has left, how many faces (3 → 1) fit, and whether the name fits
   (whole, or cut with "…" to no less than CHIP_LABEL_MIN; never below 380
   px wide). Looked at again whenever the row or one of its parts changes
   size (the month label, a rotated phone, the chip itself) and when the
   chip's words change. The month label's own cut, if any, counts as room
   it needs, and CHIP_SPARE px are always left over: at 390 px with three
   faces the month was 1 px short ("Dec …"). */
function useChipFit(headerRef, chipRef, measureRef, label, faceCount) {
  const [fit, setFit] = useState(() => ({
    faces: Math.min(3, faceCount),
    label: true,
    labelMax: CHIP_LABEL_MAX,
  }));

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return undefined;

    const compute = () => {
      const chip = chipRef.current;
      const style = getComputedStyle(header);
      const kids = [...header.children];
      let others = 0;
      for (const kid of kids) {
        if (kid === chip) continue;
        others += kid.getBoundingClientRect().width;
        // The month label (DateNavigator's truncating button), if it is cut.
        const cut = kid.querySelector("button.truncate");
        if (cut) others += Math.max(0, cut.scrollWidth - cut.clientWidth);
      }
      const gap = parseFloat(style.columnGap) || 0;
      const room =
        header.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight) -
        gap * (kids.length - 1) -
        others -
        CHIP_SPARE;

      let faces = Math.min(3, faceCount);
      while (faces > 1 && CHIP_BASE + chipFacesWidth(faces) > room) faces -= 1;
      const labelRoom = Math.floor(room - CHIP_BASE - chipFacesWidth(faces) - CHIP_LABEL_GAP);
      const natural = Math.ceil(measureRef.current?.getBoundingClientRect().width ?? 0);
      const wide = window.matchMedia?.("(min-width: 380px)").matches ?? true;
      const showLabel =
        wide && labelRoom > 0 && (labelRoom >= natural || labelRoom >= CHIP_LABEL_MIN);
      const labelMax = Math.max(0, Math.min(CHIP_LABEL_MAX, labelRoom));

      setFit((current) =>
        current.faces === faces && current.label === showLabel && current.labelMax === labelMax
          ? current
          : { faces, label: showLabel, labelMax }
      );
    };

    compute();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(compute);
    observer.observe(header);
    // Every part, the chip included: when it changes size the row is
    // measured again (the result settles, as the chip's own width is not
    // counted in the room).
    for (const kid of header.children) observer.observe(kid);
    return () => observer.disconnect();
  }, [headerRef, chipRef, measureRef, label, faceCount]);

  return fit;
}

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
  const peopleChip = usePeopleChip();
  const headerRef = useRef(null);
  const chipRef = useRef(null);
  const chipMeasureRef = useRef(null);
  const chipFit = useChipFit(
    headerRef,
    chipRef,
    chipMeasureRef,
    peopleChip.label,
    peopleChip.faces.length
  );
  const chipFaces = peopleChip.faces.slice(0, Math.max(1, chipFit.faces));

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
      {/* gap-0.5: with the people chip the row is full at 360 px. */}
      <header
        ref={headerRef}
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

        {/* WHOSE CALENDARS: opens the Scheduler side menu (as ☰ does),
            the one place to pick people. 36 px to see, 44 px to tap (the
            ::before reaches 4 px above and below). Its faces and name fit
            what the row has left (see useChipFit). */}
        <button
          ref={chipRef}
          type="button"
          aria-label={`Choose whose calendars to view. Now showing: ${peopleChip.label}`}
          title="Choose whose calendars to view"
          aria-haspopup="dialog"
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen(true)}
          className="relative flex h-9 items-center gap-1 rounded-full bg-[#f1f5f9] pl-1 pr-1.5 text-[#0f172a] transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] hover:bg-[#e8eef5] active:bg-[#e2e8f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2] focus-visible:ring-offset-1 motion-reduce:transition-none"
        >
          {chipFaces.length ? (
            <span className="relative flex shrink-0">
              <FaceStack
                users={chipFaces}
                size={CHIP_FACE}
                overlap={CHIP_OVERLAP}
                ringClassName="ring-[#f1f5f9]"
              />
              {/* No room for "3 people": the number sits on the faces
                  (it takes no width in the row). */}
              {!chipFit.label && peopleChip.count > 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1465c2] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white"
                >
                  {peopleChip.count}
                </span>
              ) : null}
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-[#64748b]"
            >
              <UserRound className="size-3.5" />
            </span>
          )}
          {chipFit.label ? (
            <span
              style={{ maxWidth: chipFit.labelMax }}
              className="min-w-0 truncate text-[13.5px] font-semibold max-[379px]:hidden"
            >
              {peopleChip.label}
            </span>
          ) : null}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-[#64748b]" />
          {/* The name's full width, measured unseen (see useChipFit). */}
          <span
            ref={chipMeasureRef}
            aria-hidden="true"
            className="pointer-events-none invisible absolute right-0 top-0 whitespace-nowrap text-[13.5px] font-semibold"
          >
            {peopleChip.label}
          </span>
        </button>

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
          Opened by ☰ and by the people chip. */}
      <CalendarSidebar
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
      />
    </>
  );
}
