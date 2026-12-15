"use client";

import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import GoogleCalendarConnect from "@calendar/components/calendar/google-auth";
import { UserSelect } from "@calendar/components/calendar/header/user-select";
import { cn } from "@calendar/lib/utils";

const MOBILE_LAYER_MAP = {
  month: "month-expanded",
  week: "week",
  agenda: "agenda",
};

const VIEW_OPTIONS = [
  { label: "Agenda", value: "agenda" },
  { label: "Week", value: "week" },
  { label: "Month", value: "month" },
];

/* The hamburger "Scheduler" menu: Agenda / Week / Month, then whose
   calendars to view.

   The people part is the desktop filter's own list (UserSelect, "sheet"
   mode), the same one the eye button opens: the same people (the desktop
   visibility rule, so a CRM Manager sees all 452, not 24), you first, then
   the selected, then A-Z, search and designation / department filters fixed
   at the top, only the names scrolling, and Just me / Done at the bottom. It
   used to be a second copy with its own rules: a shorter list, "+" buttons,
   an "Everyone" button that sent an empty selection, and a "Now viewing"
   bar over the last row. Done closes the menu. */
export function MobileSchedulerSidebarContent({ onClose }) {
  const { view, setView, setMobileLayer, enableGoogleCalendarSync } = useCalendar();

  const handleViewChange = (nextView) => {
    setView(nextView);
    setMobileLayer(MOBILE_LAYER_MAP[nextView]);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <div className="shrink-0 border-b border-slate-100 px-3 pb-2 pt-1">
        <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1">
          {VIEW_OPTIONS.map((option) => {
            const isActive = view === option.value;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => handleViewChange(option.value)}
                className={cn(
                  "rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition",
                  isActive && "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <UserSelect mode="sheet" onDone={onClose} />

      {enableGoogleCalendarSync && (
        <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <GoogleCalendarConnect className="w-full justify-center rounded-xl text-sm" />
        </div>
      )}
    </div>
  );
}
