"use client";

import React, {useEffect} from "react";
import { toast } from "sonner";
import { CalendarBody } from "@calendar/components/calendar/calendar-body";
import { CalendarProvider, useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { DndProvider } from "@calendar/components/calendar/contexts/dnd-context";
import { CalendarHeader } from "@calendar/components/calendar/header/calendar-header";
import { CalendarsLoadingNote } from "@calendar/components/calendar/header/user-select";
import { MobileCalendarHeader } from "@calendar/components/calendar/mobile/mobile-calendar-header";
import { useMediaQuery } from "@calendar/components/calendar/hooks";
import { AgendaSidebar } from "@calendar/components/calendar/views/agenda-view/agenda-sidebar";
import NotificationToast from "@calendar/components/calendar/notification/NotificationToast";
import { FieldExpensesProvider } from "@calendar/components/calendar/field/field-context";
import { FieldStrip } from "@calendar/components/calendar/field/field-ui";
import { NonReportBlock } from "@calendar/components/calendar/field/field-nonreport";
export function Calendar({
  enableGoogleCalendarSync = false,
  eventTypes,
  eventTypesMode,
}) {
  const isMobile = useMediaQuery("(max-width: 768px)");
  return (
    <CalendarProvider
      view="month"
      enableGoogleCalendarSync={enableGoogleCalendarSync}
      eventTypes={eventTypes}
      eventTypesMode={eventTypesMode}
    >
      <NotificationToast />
      {/* "Loading calendars…" while a big employee selection is drawn. */}
      <CalendarsLoadingNote />
      <FieldExpensesProvider>
      <DndProvider showConfirmation={false}>
        <div className="h-full min-h-0 w-full overflow-hidden flex flex-col">
          {isMobile ? <MobileCalendarHeader /> : <CalendarHeader />}
          {/* Field layer: this month's trips with TA · DA, from Field expenses */}
          <FieldStrip />
          {/* past days of this month not reported: the Planner waits for them (3 Dec 2026) */}
          <NonReportBlock />
          {/* ===== Desktop Split Layout ===== */}
          <div className="flex flex-1 overflow-hidden">
            {!isMobile && (
              <aside className="w-[20%] min-w-[280px] border-r bg-background bg-white">
                <AgendaSidebar />
              </aside>
            )}

            <main className="flex-1 overflow-hidden">
            <CalendarBody />
            </main>
          </div>
        </div>
      </DndProvider>
      </FieldExpensesProvider>
    </CalendarProvider>
  );
}
