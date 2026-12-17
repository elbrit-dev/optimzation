'use client';

import { Tabs } from '@/design-system';
import FyMonthPicker from '@/components/FyMonthPicker';

/* Date / Month, and which day or month.
 *
 * `Tabs`, not `SegmentedControl`. Switching the period changes every number on
 * the page — the plan, the completions, the chart, the whole tree — so this is
 * page structure, not a view setting. SegmentedControl is for the Cards/Table
 * kind of switch, where the data is the same and only the render changes.
 *
 * THE DAY IS PICKED TOO. The tab was "Today" and could only show today; it is
 * "Date" now, with the same picker in date mode -- the same trigger and ‹ ›
 * steps, a day at a time. Today is still where it opens.
 *
 * THE CURRENT MONTH IS NOT A SEPARATE MODE. The tab used to say "Month till
 * date", which named a behaviour rather than a period and left nowhere to put
 * a second month. It says "Month" now, and month-till-date is what the month
 * still running IS — periodWindow clamps the window to today, so nothing
 * about it is special-cased.
 *
 * THE PICKER IS THE SHARED `FyMonthPicker` -- the one SmartDataProvider's
 * date control uses, so the reader meets the same Month / Quarter / Financial
 * year tabs, presets and ‹ › steps on every report. It picks a contiguous run
 * of months; the source splits a long window by date (liveSource.js), and
 * periodWindow / periodSuffix already take a first and last month.
 *
 * FROM 1 APRIL 2023 (the doctor pages' data floor), the day as the months:
 * earlier days and months are greyed out. Was the current FY only.
 *
 * `maxDate` is the DATASET's today, not the browser's. Later days and months
 * are greyed out: there is nothing to report on a period that has not
 * happened, and a screen of zeroes is not an answer to "how did October go".
 *
 * Each tab shows its own picker and only that one: a control sitting inert
 * beside the other tab would be a control that does nothing. */

/* 'today' stays the DAY view's id: it is read across the screen as "not the
   month", and the day it shows is whichever was picked. */
const ITEMS = [
  { id: 'today', label: 'Date' },
  { id: 'month', label: 'Month' },
];

// Visits go back to 1 April 2023 (the doctor pages' data floor). Was the
// current FY's 1 April only.
const VISITS_FROM = new Date(2023, 3, 1);
const VISITS_FROM_FY = 2023;

/* Stacked by default; `inline` puts the tabs and the picker on one row from
   @2xl, for the report's top bar where the height is what is scarce. A
   phone keeps the stack: beside 176px of tabs the picker had ~120px and
   cut the day to "Fri, 2…". */
export function PeriodTabs({ value, range, dayRange, maxDate, onChange, onRangeChange, onDayChange, inline = false }) {
  return (
    <div className={inline ? 'flex flex-col gap-3 @2xl/report:flex-row @2xl/report:items-center @2xl/report:gap-2' : 'flex flex-col gap-3'}>
      <div className={inline ? '@2xl/report:w-44 @2xl/report:shrink-0' : undefined}>
        <Tabs items={ITEMS} value={value} onChange={onChange} ariaLabel="Period" />
      </div>
      {value === 'month' ? (
        <FyMonthPicker
          minFy={VISITS_FROM_FY}
          min={VISITS_FROM}
          max={maxDate ?? undefined}
          value={range}
          onChange={onRangeChange}
          className="w-full h-9 sm:h-8 sm:w-auto sm:flex-none"
        />
      ) : (
        <FyMonthPicker
          mode="date"
          minFy={VISITS_FROM_FY}
          min={VISITS_FROM}
          max={maxDate ?? undefined}
          value={dayRange}
          onChange={onDayChange}
          className="w-full h-9 sm:h-8 sm:w-auto sm:flex-none"
        />
      )}
    </div>
  );
}
