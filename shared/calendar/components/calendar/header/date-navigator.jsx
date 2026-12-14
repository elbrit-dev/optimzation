import { formatDate } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@calendar/components/ui/badge";
import { cn } from "@calendar/lib/utils";
import { Button } from "@calendar/components/ui/button";
import {
    buttonHover,
    transition,
} from "@calendar/components/calendar/animations";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { startTransition } from "react";
import {
    getEventsCount,
    navigateDate,
    rangeText,
} from "@calendar/components/calendar/helpers";

const MotionButton = motion.create(Button);
const MotionBadge = motion.create(Badge);

export function DateNavigator({
    view,
    events
}) {
    const { selectedDate, setSelectedDate, setView, setMobileLayer } = useCalendar();

    const isYearView = view === "year";

    const month = formatDate(selectedDate, "MMMM");
    const year = selectedDate.getFullYear();
    // Mobile keeps the header to one row, so the label is short: "Sep 26".
    const compactMonthYear = formatDate(selectedDate, "MMM yy");

    const eventCount = useMemo(
        () => getEventsCount(events, selectedDate, view),
        [events, selectedDate, view]
    );

    const handlePrevious = () =>
        startTransition(() => {
            setSelectedDate(navigateDate(selectedDate, view, "previous"));
        });

    const handleNext = () =>
        startTransition(() => {
            setSelectedDate(navigateDate(selectedDate, view, "next"));
        });

    return (
        <div className="min-w-0 space-y-0.5">
            <div className="flex min-w-0 items-center gap-2">
                {/* Phone arrows: 32 px to see, 44 px to tap (the ::after
                    reaches 6 px past each edge). The 12 px gap keeps the
                    two tap areas apart; ml-0.5 keeps them off the menu
                    button. Desktop classes start at 769px, where the
                    calendar switches to its desktop header (768px is
                    still a phone/tablet layout). */}
                <div className="ml-0.5 flex shrink-0 items-center gap-3 min-[769px]:hidden">
                    <MotionButton
                        variant="outline"
                        size="icon"
                        aria-label="Previous"
                        className="relative size-8 after:absolute after:-inset-1.5 after:content-['']"
                        onClick={handlePrevious}
                        variants={buttonHover}
                        whileHover="hover"
                        whileTap="tap">
                        <ChevronLeft className="h-4 w-4" />
                    </MotionButton>
                    <MotionButton
                        variant="outline"
                        size="icon"
                        aria-label="Next"
                        className="relative size-8 after:absolute after:-inset-1.5 after:content-['']"
                        onClick={handleNext}
                        variants={buttonHover}
                        whileHover="hover"
                        whileTap="tap">
                        <ChevronRight className="h-4 w-4" />
                    </MotionButton>
                </div>
                <motion.button
                    type="button"
                    initial={{ x: -20, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={transition}
                    disabled={isYearView}
                    className={cn(
                      "block min-w-0 truncate text-left text-sm font-semibold min-[769px]:hidden min-[769px]:text-lg",
                      !isYearView && "cursor-pointer"
                    )}
                    onClick={() =>
                        startTransition(() => {
                          setView("year");
                          setMobileLayer("year");
                        })
                      }                      
                >
                    {compactMonthYear}
                </motion.button>

                <motion.span
                    className="text-sm min-[769px]:text-lg font-semibold hidden min-[769px]:block"
                    initial={{ x: -20, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={transition}>
                    {month} {year}
                </motion.span>
                <div className="min-[769px]:block hidden">
                    <AnimatePresence mode="wait" initial={false}>
                        <MotionBadge
                            key={`${selectedDate.toISOString()}-${view}`}
                            variant="secondary"
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            // exit={{ scale: 0.8, opacity: 0 }}
                            transition={transition}
                        >
                            {eventCount} events
                        </MotionBadge>
                    </AnimatePresence>
                </div>
            </div>
            <div className="min-[769px]:flex hidden items-center gap-2">
                <MotionButton
                    variant="outline"
                    size="icon"
                    className="h-6 w-6"
                    onClick={handlePrevious}
                    variants={buttonHover}
                    whileHover="hover"
                    whileTap="tap">
                    <ChevronLeft className="h-4 w-4" />
                </MotionButton>

                <motion.p
                    className="min-[769px]:block hidden text-sm text-muted-foreground"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={transition}>
                    {rangeText(view, selectedDate)}
                </motion.p>

                <MotionButton
                    variant="outline"
                    size="icon"
                    className="h-6 w-6"
                    onClick={handleNext}
                    variants={buttonHover}
                    whileHover="hover"
                    whileTap="tap">
                    <ChevronRight className="h-4 w-4" />
                </MotionButton>
            </div>
        </div>
    );
}
