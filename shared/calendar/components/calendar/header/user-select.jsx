import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@calendar/components/ui/avatar";
import { Button } from "@calendar/components/ui/button";
import { Input } from "@calendar/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@calendar/components/ui/popover";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import {
  Check,
  ChevronDown,
  Info,
  Loader2,
  Minus,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {resolveVisibleEmployeeIds, seesAllOtherWork} from "@calendar/lib/employeeHeirachy";
import { getAvatarColorBySeed, getFirstLetters } from "@calendar/components/calendar/helpers";
import { cn } from "@calendar/lib/utils";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";

function PersonAvatar({ user, className }) {
  return (
    <Avatar className={cn("size-7", className)}>
      <AvatarImage src={user.picturePath ?? undefined} alt={user.name} />
      <AvatarFallback
        className={cn(
          "text-[10px] font-semibold text-white",
          getAvatarColorBySeed(user.name || user.id)
        )}
      >
        {getFirstLetters(user.name)}
      </AvatarFallback>
    </Avatar>
  );
}

/* The "All" box: ticked when everyone is in view, a dash when only some
   are, empty when none of the people listed are. The calendar's Checkbox
   always draws a tick, so this one is built on the same Radix part. */
function AllCheckbox({ state, onToggle }) {
  return (
    <CheckboxPrimitive.Root
      checked={state === "all" ? true : state === "some" ? "indeterminate" : false}
      onCheckedChange={onToggle}
      className="peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground"
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        {state === "some" ? <Minus className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/* A slim scrollbar, for the names list and the designation / department
   lists only: 6 px wide, a rounded light-slate thumb (a little darker under
   the pointer), no track, no arrow buttons. Chrome, Edge and Safari draw it
   from the ::-webkit-scrollbar rules. Firefox has no such rules, so it gets
   the standard thin one instead, and ONLY Firefox: once scrollbar-width or
   scrollbar-color is set, Chrome ignores every ::-webkit-scrollbar rule and
   draws its own wider bar. */
const SLIM_SCROLLBAR = [
  "[&::-webkit-scrollbar]:w-1.5",
  "[&::-webkit-scrollbar-track]:bg-transparent",
  "[&::-webkit-scrollbar-button]:hidden",
  "[&::-webkit-scrollbar-thumb]:rounded-full",
  "[&::-webkit-scrollbar-thumb]:bg-[#cbd5e1]",
  "[&::-webkit-scrollbar-thumb:hover]:bg-[#94a3b8]",
  "supports-[not(selector(::-webkit-scrollbar))]:[scrollbar-width:thin]",
  "supports-[not(selector(::-webkit-scrollbar))]:[scrollbar-color:#cbd5e1_transparent]",
].join(" ");

const MENU_MAX_HEIGHT = 288;
const MENU_ROW_HEIGHT = 32;
// On a phone every option is a 44 px finger target.
const MENU_TOUCH_ROW_HEIGHT = 44;
const MENU_EDGE_GAP = 12;

/* A filter box with its own short list (designation, department).

   It used to be a Radix Select inside the Popover. Its list is portalled to
   the page and placed by Radix, and inside the design system's Popover it
   landed below the panel, wider than its box, over the employee list and off
   the screen. This list lives INSIDE the panel instead: right under the row
   of filter boxes, as wide as that whole row (the parent row is the
   `relative` one, not this box), so long names like "Aura & Proxima …" have
   room; an option wraps to two lines rather than being cut. It sits above
   the rows, with its own scroll, and opens upward when there is no room
   below. Only one is open at a time (the parent holds which). An outside
   press, Esc, or Tab away closes it; Esc closes only it, not the panel.

   PHONE ONLY (`touch`, the Scheduler's people picker): the box and every
   option are 44 px tall, a chosen filter turns the box light blue,
   `counts(option)` puts how many people each option has on the right (0
   greyed out), and `searchable` adds a small search box above the options
   (the department list). The laptop panel passes none of these. */
function FilterMenu({
  name,
  label,
  allLabel,
  value,
  options,
  onChange,
  openMenu,
  setOpenMenu,
  touch = false,
  counts = null,
  searchable = false,
  searchLabel = "Search",
}) {
  const open = openMenu === name;
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const [placement, setPlacement] = useState({ up: false, maxHeight: MENU_MAX_HEIGHT });
  // The search box's text (phone department list). Empty on each opening.
  const [menuQuery, setMenuQuery] = useState("");

  useEffect(() => {
    if (!open) return undefined;

    // Start on the chosen option, scrolled into view inside the list only.
    const list = listRef.current;
    const chosen = list?.querySelector('[aria-selected="true"]');
    if (list && chosen) {
      chosen.focus({ preventScroll: true });
      list.scrollTop = Math.max(0, chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2);
    }

    const close = () => setOpenMenu((current) => (current === name ? null : current));
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) close();
    };
    // Window, capture phase: runs before the Popover's own Escape handling,
    // so the first Esc closes this list and the panel stays open.
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
      buttonRef.current?.focus();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, name, setOpenMenu]);

  const openList = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const viewport = window.visualViewport;
      const viewTop = viewport ? viewport.offsetTop : 0;
      const viewBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const below = viewBottom - rect.bottom - MENU_EDGE_GAP;
      const above = rect.top - viewTop - MENU_EDGE_GAP;
      const rowHeight = touch ? MENU_TOUCH_ROW_HEIGHT : MENU_ROW_HEIGHT;
      // The search box, when there is one, is about one more row.
      const searchRows = searchable ? 1 : 0;
      const wanted = Math.min(
        MENU_MAX_HEIGHT,
        (options.length + 1 + searchRows) * rowHeight + 10
      );
      const up = below < wanted && above > below;
      setPlacement({
        up,
        maxHeight: Math.max(96, Math.min(MENU_MAX_HEIGHT, up ? above : below)),
      });
    }
    if (searchable) setMenuQuery("");
    setOpenMenu(name);
  };

  const choose = (next) => {
    setOpenMenu(null);
    buttonRef.current?.focus();
    if (next !== value) onChange(next);
  };

  const onListKeyDown = (event) => {
    const items = [...(listRef.current?.querySelectorAll('[role="option"]') ?? [])];
    if (!items.length) return;
    const index = items.indexOf(document.activeElement);
    let next = null;
    if (event.key === "ArrowDown") next = items[Math.min(items.length - 1, index + 1)];
    else if (event.key === "ArrowUp") next = items[Math.max(0, index - 1)];
    else if (event.key === "Home") next = items[0];
    else if (event.key === "End") next = items[items.length - 1];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  // The options. "All …" stays on top while searching, so a filter can
  // always be cleared from here.
  const renderOptions = () => {
    const query = searchable ? menuQuery.trim().toLowerCase() : "";
    const shownOptions = query
      ? options.filter((option) => option.toLowerCase().includes(query))
      : options;

    return (
      <>
        {["all", ...shownOptions].map((option) => {
          const selected = option === value;
          const text = option === "all" ? allLabel : option;
          const count = counts ? counts(option) : null;
          return (
            <button
              key={option}
              type="button"
              role="option"
              aria-selected={selected}
              tabIndex={-1}
              title={text}
              onClick={() => choose(option)}
              className={cn(
                "flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm leading-5 outline-none hover:bg-accent focus:bg-accent",
                touch && "min-h-11 items-center py-2",
                touch &&
                  "rounded-[8px] px-2.5 text-[14px] hover:bg-[#f1f5f9] focus:bg-[#f1f5f9] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1465c2]",
                touch && selected && "font-medium text-[#1465c2]",
                touch && !selected && count === 0 && "text-[#94a3b8]"
              )}
            >
              <span className="line-clamp-2 min-w-0 flex-1 break-words">{text}</span>
              {count !== null ? (
                <span
                  className={cn(
                    "shrink-0 text-[13px] tabular-nums text-[#64748b]",
                    count === 0 && "text-[#cbd5e1]"
                  )}
                >
                  {count}
                </span>
              ) : null}
              {selected ? (
                <Check className={touch ? "size-4 shrink-0" : "mt-0.5 size-4 shrink-0"} />
              ) : touch && count !== null ? (
                // Keeps the counts in one column, with or without a tick.
                <span aria-hidden="true" className="size-4 shrink-0" />
              ) : null}
            </button>
          );
        })}
        {query && shownOptions.length === 0 ? (
          <p className="px-2.5 py-2.5 text-[13px] text-[#64748b]">No match</p>
        ) : null}
      </>
    );
  };

  return (
    <div
      ref={wrapRef}
      className="min-w-0"
      onBlur={(event) => {
        // Tabbing away closes it; a press elsewhere is handled above.
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setOpenMenu(null);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        title={value === "all" ? allLabel : value}
        onClick={() => (open ? setOpenMenu(null) : openList())}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            openList();
          }
        }}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-1 rounded-md border border-input bg-background px-2.5 text-sm shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
          touch && "h-11",
          open && "ring-1 ring-ring",
          value === "all" ? "text-muted-foreground" : "font-medium text-foreground",
          // Phone: white box, 12 px corners; a chosen filter is light blue
          // with blue text.
          touch &&
            "rounded-[12px] border-[#e2e8f0] bg-white px-3 text-[14px] shadow-none hover:bg-[#f8fafc] focus-visible:ring-2 focus-visible:ring-[#1465c2] motion-reduce:transition-none",
          touch && open && "ring-2 ring-[#1465c2]/30",
          touch &&
            (value === "all"
              ? "text-[#64748b]"
              : "border-[#d6e5f7] bg-[#eef4fc] text-[#1465c2] hover:bg-[#eef4fc]")
        )}
      >
        <span className="min-w-0 truncate">{value === "all" ? allLabel : value}</span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 opacity-50 transition-transform",
            open && "rotate-180",
            touch && value !== "all" && "opacity-80"
          )}
        />
      </button>

      {open && !searchable ? (
        <div
          ref={listRef}
          role="listbox"
          aria-label={label}
          onKeyDown={onListKeyDown}
          style={{ maxHeight: placement.maxHeight }}
          className={cn(
            "absolute inset-x-0 z-50 overflow-y-auto overscroll-contain rounded-md border bg-popover p-1 text-popover-foreground shadow-lg",
            SLIM_SCROLLBAR,
            placement.up ? "bottom-full mb-1" : "top-full mt-1",
            touch && "rounded-[12px] border-[#e2e8f0] bg-white text-[#0f172a]"
          )}
        >
          {renderOptions()}
        </div>
      ) : null}

      {/* Phone department list: a small search box over the options. It
          sits outside the listbox (which holds options only) and does not
          take the focus on opening, so the keyboard does not pop up. */}
      {open && searchable ? (
        <div
          style={{ maxHeight: placement.maxHeight }}
          className={cn(
            "absolute inset-x-0 z-50 flex flex-col overflow-hidden rounded-[12px] border border-[#e2e8f0] bg-white text-[#0f172a] shadow-lg",
            placement.up ? "bottom-full mb-1" : "top-full mt-1"
          )}
        >
          <div className="relative shrink-0 border-b border-[#eef2f6] p-1.5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#94a3b8]"
            />
            <input
              type="search"
              value={menuQuery}
              onChange={(event) => setMenuQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowDown") return;
                event.preventDefault();
                listRef.current?.querySelector('[role="option"]')?.focus();
              }}
              placeholder={searchLabel}
              aria-label={searchLabel}
              // 16 px text: a smaller one makes iPhone zoom in.
              className="h-10 w-full rounded-[10px] border border-[#e2e8f0] bg-[#f8fafc] pl-8 pr-2 text-base text-[#0f172a] outline-none placeholder:text-[#94a3b8] focus-visible:border-[#1465c2] focus-visible:ring-2 focus-visible:ring-[#1465c2]/25"
            />
          </div>
          <div
            ref={listRef}
            role="listbox"
            aria-label={label}
            onKeyDown={onListKeyDown}
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain p-1", SLIM_SCROLLBAR)}
          >
            {renderOptions()}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* "LOADING CALENDARS…" WHILE THE CALENDAR DRAWS A BIG SELECTION.

   The picker puts the note up just before it hands a big selection to the
   calendar (see sendToCalendar), and the note goes away once the calendar
   holds that selection. It lives outside the panel, so it stays up after the
   panel or the phone sheet closes. Mounted once, by the Calendar. */
const loadingNote = {
  target: null, // the selection being drawn, or null
  listeners: new Set(),
};
function setLoadingTarget(target) {
  loadingNote.target = target;
  loadingNote.listeners.forEach((listener) => listener());
}
const subscribeLoadingNote = (listener) => {
  loadingNote.listeners.add(listener);
  return () => loadingNote.listeners.delete(listener);
};
const readLoadingTarget = () => loadingNote.target;
const readNoLoadingTarget = () => null;

// From this many people on, the calendar takes long enough to draw that
// "Loading calendars…" goes up while it does.
const LOADING_NOTE_MIN_PEOPLE = 20;
// Each send gets a number; a big send still waiting for its frame is
// dropped if a newer one has gone out by then.
let lastSendNumber = 0;

/* Hands a selection to the calendar (filterEventsBySelectedUser). A big one
   first puts up "Loading calendars…" and goes once the note is on the
   screen (the frame after next; the timer covers a hidden tab, where frames
   do not come). everyoneCount: how many people an empty list (everyone)
   means. Used by the panel and by the Undo on the calendar. */
function sendToCalendar(filterEvents, next, everyoneCount) {
  lastSendNumber += 1;
  const sendNumber = lastSendNumber;

  const people = next.length === 0 ? everyoneCount : next.length;
  if (people < LOADING_NOTE_MIN_PEOPLE) {
    if (readLoadingTarget() !== null) setLoadingTarget(null);
    filterEvents(next);
    return;
  }

  setLoadingTarget(next);
  let sent = false;
  const send = () => {
    if (sent || sendNumber !== lastSendNumber) return;
    sent = true;
    filterEvents(next);
  };
  requestAnimationFrame(() => setTimeout(send, 0));
  setTimeout(send, 250);
}

/* "SHOWING ONLY …" WITH UNDO, ON THE CALENDAR.

   A double tap on a row (Enter from the keyboard) shows only that person
   and closes the panel. This toast, at the bottom of the calendar, is the
   way back. Like the loading note it lives outside the panel, so the panel
   closing does not take it away.

   run    what Undo puts back: the selection from before the FIRST "only"
          of a run (from before the double tap's first tap; null =
          everyone), in the same order, and how many people everyone is.
          Only one, open again, only another, Undo: back to the start.
   offer  the toast on screen ({ name }, a new one each time), or null.

   The toast goes on Undo, when its 5 s are up, on any other change to the
   selection (a tick, All, Just me, a department), and when the panel opens
   again. All but the last also end the run: opening again keeps it, for a
   second "only". A panel that then closes without one ends it (seen when
   the panel next opens).

   The phone header's eye card uses the same toast for its bin ("Aakash
   removed") and Clear filter ("Back to your calendar"), see
   offerCardUndo. */
const viewOnlyUndo = {
  run: null,
  offer: null,
  listeners: new Set(),
};
const notifyViewOnlyUndo = () => viewOnlyUndo.listeners.forEach((listener) => listener());
const subscribeViewOnlyUndo = (listener) => {
  viewOnlyUndo.listeners.add(listener);
  return () => viewOnlyUndo.listeners.delete(listener);
};
const readViewOnlyOffer = () => viewOnlyUndo.offer;
const readNoViewOnlyOffer = () => null;
const readViewOnlyRun = () => viewOnlyUndo.run;

// "Only them". `before` is what was in view; a run already going keeps its own.
function offerViewOnlyUndo({ before, everyoneCount, name }) {
  const run = viewOnlyUndo.run;
  viewOnlyUndo.run = {
    before: run ? run.before : before,
    everyoneCount,
    // An "only" since the panel last opened.
    tapped: true,
  };
  viewOnlyUndo.offer = { name };
  notifyViewOnlyUndo();
}

/* The eye card changed the calendar at once (a bin, or Clear filter).
   Undo puts back exactly the list from before THIS change (null =
   everyone); nothing carries on into a later "only". words: { name,
   suffix } shows "<name in bold><suffix>", { text } shows just the text.
   A new object each time, so the 5 s start again. */
function offerCardUndo({ before, everyoneCount, words }) {
  // tapped: false, so the Scheduler or a panel opening ends it.
  viewOnlyUndo.run = { before, everyoneCount, tapped: false };
  viewOnlyUndo.offer = { ...words };
  notifyViewOnlyUndo();
}

// Undo, the 5 s up, or another change: no toast and no run.
function endViewOnlyUndo() {
  if (viewOnlyUndo.run === null && viewOnlyUndo.offer === null) return;
  viewOnlyUndo.run = null;
  viewOnlyUndo.offer = null;
  notifyViewOnlyUndo();
}

// The panel (or a phone sheet) opens: the toast goes. The run stays for one
// more "only", unless the last opening closed with none.
function viewOnlyPanelOpened() {
  const run = viewOnlyUndo.run;
  if (run !== null && !run.tapped) {
    endViewOnlyUndo();
    return;
  }
  if (run !== null) viewOnlyUndo.run = { ...run, tapped: false };
  if (viewOnlyUndo.offer !== null) {
    viewOnlyUndo.offer = null;
    notifyViewOnlyUndo();
  }
}

// Undo: the selection from before the run, back on the calendar.
function undoViewOnly(filterEvents) {
  const run = viewOnlyUndo.run;
  if (run === null) return;
  endViewOnlyUndo();
  sendToCalendar(filterEvents, toCalendarSelection(run.before), run.everyoneCount);
}

const UNDO_SHOW_MS = 5000;

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/* The toast: dark slate, "Showing only <name>" and Undo in a light tint of
   the primary colour, 12 px corners, a soft shadow, and a thin line along
   its bottom edge that runs down with the 5 s. The time stands still while
   the pointer is on it or it holds the focus. In: up 8 px and fade in
   (200 ms); out: fade (150 ms). With reduced motion it does not slide and
   the line is left out; the 5 s still run. The animations are the
   browser's own (element.animate), so a busy page (the calendar drawing)
   does not stall them. Undo is a 44 px finger target. */
function ViewOnlyUndoToast({ offer, onUndo, onTimeUp }) {
  // What is drawn: the offer, or the last one while it fades out.
  const [shown, setShown] = useState(offer);
  if (offer && offer !== shown) setShown(offer);
  const leaving = !offer && shown !== null;
  const visible = shown !== null;

  const toastRef = useRef(null);
  const lineRef = useRef(null);
  const staleLineRef = useRef(null);
  const onTimeUpRef = useRef(onTimeUp);
  // Pointer on it / focus in it: the time stands still.
  const holdRef = useRef({ pointer: false, focus: false });
  const syncClockRef = useRef(null);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  // In. A fresh toast starts with nothing holding its time.
  useEffect(() => {
    if (!visible) return;
    holdRef.current = { pointer: false, focus: false };
    const toast = toastRef.current;
    if (!toast?.animate) return;
    toast.animate(
      prefersReducedMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
      { duration: 200, easing: "ease-out" }
    );
  }, [visible]);

  // Out: fade, then drop it. A new offer during the fade brings it back.
  useEffect(() => {
    if (!leaving) return undefined;
    const toast = toastRef.current;
    if (!toast?.animate) {
      setShown(null);
      return undefined;
    }
    const fade = toast.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      easing: "ease-in",
      fill: "forwards",
    });
    fade.onfinish = () => setShown(null);
    return () => {
      fade.onfinish = null;
      fade.cancel();
    };
  }, [leaving]);

  // The 5 s, from each new offer.
  useEffect(() => {
    if (!offer) return undefined;
    staleLineRef.current?.cancel();
    staleLineRef.current = null;

    let left = UNDO_SHOW_MS;
    let since = 0;
    let timer = null;
    const line = lineRef.current?.animate
      ? lineRef.current.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
          duration: UNDO_SHOW_MS,
          easing: "linear",
          fill: "forwards",
        })
      : null;

    const run = () => {
      line?.play();
      if (timer !== null) return;
      since = Date.now();
      timer = setTimeout(() => onTimeUpRef.current?.(), left);
    };
    const hold = () => {
      line?.pause();
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      left = Math.max(0, left - (Date.now() - since));
    };
    const sync = () => {
      const { pointer, focus } = holdRef.current;
      if (pointer || focus) hold();
      else run();
    };
    syncClockRef.current = sync;
    sync();

    return () => {
      clearTimeout(timer);
      syncClockRef.current = null;
      // Stopped where it is, not snapped back, while the toast fades out.
      line?.pause();
      staleLineRef.current = line;
    };
  }, [offer]);

  const setHold = (key, value) => {
    holdRef.current = { ...holdRef.current, [key]: value };
    syncClockRef.current?.();
  };

  if (!visible) return null;
  const still = prefersReducedMotion();

  return (
    <div
      ref={toastRef}
      // A tap here does not close the phone header's eye card (see
      // isCalendarUndoEvent).
      data-calendar-undo=""
      onPointerEnter={() => setHold("pointer", true)}
      onPointerLeave={() => setHold("pointer", false)}
      onFocus={() => setHold("focus", true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHold("focus", false);
      }}
      className={cn(
        "pointer-events-auto relative flex min-h-11 w-full max-w-[22rem] items-center gap-2 overflow-hidden rounded-[12px] bg-slate-800 pl-4 pr-1.5 text-sm text-white shadow-lg",
        leaving && "pointer-events-none"
      )}
    >
      {shown.suffix != null ? (
        // The eye card's bin: "<name> removed". Only the name is cut with
        // "…", never the word after it.
        <p className="flex min-w-0 flex-1 leading-5">
          <span className="truncate font-semibold">{shown.name}</span>
          <span className="shrink-0 whitespace-pre">{shown.suffix}</span>
        </p>
      ) : shown.text != null ? (
        <p className="min-w-0 flex-1 truncate leading-5">{shown.text}</p>
      ) : (
        <p className="min-w-0 flex-1 truncate leading-5">
          Showing only <span className="font-semibold">{shown.name}</span>
        </p>
      )}
      <button
        type="button"
        tabIndex={leaving ? -1 : undefined}
        onClick={onUndo}
        className={cn(
          // A light tint of the primary colour, readable on the dark toast.
          "relative h-8 shrink-0 cursor-pointer rounded-md px-3 font-semibold text-[color:color-mix(in_srgb,hsl(var(--primary))_40%,white)] transition-colors duration-150 hover:bg-white/10 active:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-reduce:transition-none",
          // An invisible strip above and below: a 44 px finger target.
          "before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
        )}
      >
        Undo
      </button>
      {still ? null : (
        <span
          ref={lineRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-white/35"
        />
      )}
    </div>
  );
}

const subscribeNothing = () => () => {};
const inTheBrowser = () => true;
const onTheServer = () => false;

/* The picker's notes on the calendar: "Loading calendars…" (top centre) and
   the Undo toast (bottom centre, clear of the phone's bottom bar and home
   bar). Mounted once, by the Calendar. */
export function CalendarsLoadingNote() {
  const { selectedUserId, filterEventsBySelectedUser } = useCalendar();
  const target = useSyncExternalStore(
    subscribeLoadingNote,
    readLoadingTarget,
    readNoLoadingTarget
  );
  const undoOffer = useSyncExternalStore(
    subscribeViewOnlyUndo,
    readViewOnlyOffer,
    readNoViewOnlyOffer
  );
  // The page is first drawn on the server, where there is no document.
  const inBrowser = useSyncExternalStore(subscribeNothing, inTheBrowser, onTheServer);

  // The calendar is given the very list the picker sent, so it holds it
  // (same array) once it has drawn it.
  useEffect(() => {
    if (target !== null && selectedUserId === target) setLoadingTarget(null);
  }, [selectedUserId, target]);

  if (!inBrowser) return null;

  return (
    <>
      {target !== null ? createPortal(<LoadingCalendarsPill />, document.body) : null}
      {createPortal(
        // Always there, so a screen reader reads the toast out when it
        // appears. Phone (under 768 px, where the "+" bar sits at the
        // bottom): above that bar, and above the header's eye card (a
        // popover, layer 1000), which can reach this low on a short phone.
        // Otherwise near the bottom edge.
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom)_+_1rem)] z-[100] flex justify-center px-3 max-md:bottom-[max(5.5rem,env(safe-area-inset-bottom)_+_1rem)] max-md:z-[1001]"
        >
          <ViewOnlyUndoToast
            offer={undoOffer}
            onUndo={() => undoViewOnly(filterEventsBySelectedUser)}
            onTimeUp={endViewOnlyUndo}
          />
        </div>,
        document.body
      )}
    </>
  );
}

function LoadingCalendarsPill() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[100] flex justify-center px-3"
    >
      {/* bg-white, like the trigger: on the Planner page another style
          sheet's --background makes bg-background see-through. */}
      <div className="flex items-center gap-2 rounded-full border bg-white px-3.5 py-2 text-[13px] font-medium leading-5 text-foreground shadow-lg">
        {/* The spin is a CSS transform: the browser keeps it turning even
            while the page is busy drawing the calendar. */}
        <Loader2
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
        />
        Loading calendars…
      </div>
    </div>
  );
}

/* A row's face: a plain circle with initials. The Radix Avatar (an image
   loader per row) is only used when there is a picture to load. */
function RowAvatar({ user }) {
  if (user.picturePath) return <PersonAvatar user={user} />;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white",
        getAvatarColorBySeed(user.name || user.id)
      )}
    >
      {getFirstLetters(user.name)}
    </span>
  );
}

/* Every row is exactly this tall (the list below draws only the rows in
   view and works out where they go from it): 56 px on a phone (the
   Scheduler's two-line rows, see SheetRow), 44 on a laptop. */
const ROW_HEIGHT_TOUCH = 56;
const ROW_HEIGHT_POINTER = 44;
const ROW_OVERSCAN = 6;
const ROW_VIEWPORT_GUESS = 480;

/* One person, and ONE target: tick box, face, name (+ "(you)") and the grey
   line. Memoized: ticking a name redraws that row only; its props are plain
   values and handlers the panel keeps the same from tick to tick.

   A tap / click ticks or unticks the person. Two on the same row in quick
   succession show only that person (the panel works that out: see tapRow).
   From the keyboard each row is one Tab stop: Space ticks, Enter shows only
   them. Its name for a screen reader says who, ticked or not, and Enter.

   touch-action: manipulation, so a double tap never zooms the page and a
   tap is not held back. No text selection, so a double-click never
   highlights the name. A tap that turns into a scroll is no click, so it
   ticks nobody. The press state is a darker tint from pointer-down until
   the finger or button lets go, leaves the row, or the press turns into
   a scroll (pointercancel). It is set on the row itself (data-pressed)
   because :active is late or missing on phones. It comes at once, without
   the 150 ms colour change of the hover tint. The flash layer (under the
   content, see `isolate`) confirms "only them". A selected row keeps a
   light tint of the primary colour. */
const pressRow = (event) => {
  if (event.button === 0) event.currentTarget.dataset.pressed = "";
};
const releaseRow = (event) => {
  delete event.currentTarget.dataset.pressed;
};

const EmployeeRow = memo(function EmployeeRow({ user, checked, isYou, touch, onTap, onKey }) {
  const who = [`${user.name || "This employee"}${isYou ? " (you)" : ""}`, user.detail]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      role="checkbox"
      aria-checked={checked}
      aria-label={`${who}, ${checked ? "selected" : "not selected"}. Enter: view only them.`}
      tabIndex={0}
      onClick={(event) => onTap(user, event.currentTarget)}
      onKeyDown={(event) => onKey(user, event)}
      onPointerDown={pressRow}
      onPointerUp={releaseRow}
      onPointerCancel={releaseRow}
      onPointerLeave={releaseRow}
      className={cn(
        "relative isolate flex w-full cursor-pointer touch-manipulation select-none items-center gap-2.5 rounded-md px-2",
        "transition-colors duration-150 data-[pressed]:transition-none motion-reduce:transition-none",
        touch ? "h-12" : "h-11",
        checked
          ? "bg-primary/5 hover:bg-primary/10 data-[pressed]:bg-primary/15"
          : "hover:bg-muted data-[pressed]:bg-slate-200/70",
        // Reached with the keyboard: a ring round the row.
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      )}
    >
      <span
        data-flash=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-md bg-primary/20 opacity-0"
      />

      {/* Drawn like the calendar's Checkbox (same size, border, fill and
          tick). The Radix one measures its styles each time it appears,
          which added up while scrolling a long list. */}
      <span aria-hidden="true" className="relative flex size-4 shrink-0">
        <span
          className={cn(
            "size-4 rounded-sm border border-primary shadow transition-colors duration-150 motion-reduce:transition-none",
            checked && "bg-primary"
          )}
        />
        {checked ? (
          <Check className="absolute inset-0 size-4 text-primary-foreground" />
        ) : null}
      </span>

      <RowAvatar user={user} />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium leading-5 text-foreground">
          {user.name}
          {isYou ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground">(you)</span>
          ) : null}
        </p>
        {user.detail ? (
          <p className="truncate text-xs leading-4 text-muted-foreground" title={user.detail}>
            {user.detail}
          </p>
        ) : null}
      </div>
    </div>
  );
});

/* The scrolling names list. It draws only the rows in view plus a few
   above and below (ROW_OVERSCAN), not all of them: Vishnu sees 452 people,
   and drawing every row made the panel take ~1.5 s to open. A spacer as
   tall as all the rows keeps the scrollbar true. The visible window is
   worked out again on scroll (once per frame) and when the list resizes.

   A soft white fade lies over the top edge once the list is scrolled (the
   names slide under the filters instead of being cut off), and over the
   bottom edge while there are more names below. The fades let taps through.

   The phone Scheduler draws its own rows (`renderRow`, one SheetRow with
   its key per person) and has no line above the list (`wrapClassName`).
   It also passes `swipeIgnore` ("y"): the side menu's drawer then starts
   no swipe from the list, so a mouse click reaches the row (the drawer
   otherwise captured the pointer on mouse-down and the click landed on
   it), a vertical finger drag scrolls the list, and a sideways finger
   swipe still closes the menu. */
function EmployeeRowList({
  users,
  listRef,
  className,
  isAllChecked,
  checkedIdSet,
  touch,
  onTap,
  onKey,
  emptyText,
  renderRow = null,
  wrapClassName = "border-t",
  swipeIgnore,
}) {
  const rowHeight = touch ? ROW_HEIGHT_TOUCH : ROW_HEIGHT_POINTER;
  const [range, setRange] = useState({
    start: 0,
    end: Math.ceil(ROW_VIEWPORT_GUESS / rowHeight) + ROW_OVERSCAN,
  });
  // Which fades show. It starts as a list at the top with more below.
  const [edges, setEdges] = useState({ above: false, below: true });

  const measure = useCallback(() => {
    const element = listRef.current;
    if (!element) return;
    const top = element.scrollTop;
    const height = element.clientHeight || ROW_VIEWPORT_GUESS;
    const start = Math.max(0, Math.floor(top / rowHeight) - ROW_OVERSCAN);
    const end = Math.ceil((top + height) / rowHeight) + ROW_OVERSCAN;
    setRange((current) =>
      current.start === start && current.end === end ? current : { start, end }
    );
    const above = top > 1;
    const below = top + height < element.scrollHeight - 1;
    setEdges((current) =>
      current.above === above && current.below === below ? current : { above, below }
    );
  }, [listRef, rowHeight]);

  // A search or a filter makes the list longer or shorter without a
  // scroll: look again at the next frame (the one that lays it out anyway).
  // The first look, on opening, comes from the ResizeObserver below.
  const usersCount = users.length;
  const measuredCountRef = useRef(usersCount);
  useEffect(() => {
    if (measuredCountRef.current === usersCount) return undefined;
    measuredCountRef.current = usersCount;
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [usersCount, measure]);

  // The list's size comes from the ResizeObserver (it reports once the
  // browser has laid the panel out anyway) and its position from scroll
  // events. Nothing reads them while the panel is being drawn: that forced
  // an extra layout of the whole page and made opening slower.
  useEffect(() => {
    const element = listRef.current;
    if (!element) return undefined;

    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(() => measure()) : null;

    element.addEventListener("scroll", onScroll, { passive: true });
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", onScroll);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [listRef, measure]);

  const start = Math.min(range.start, Math.max(0, users.length - 1));
  const rows = users.slice(start, range.end);

  // The fades stop short of the scrollbar (right-1.5, its width), so its
  // thumb is never washed out.
  const fadeClass =
    "pointer-events-none absolute left-0 right-1.5 z-10 h-3.5 from-white to-transparent transition-opacity duration-150 motion-reduce:transition-none";

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col", wrapClassName)}>
      <div
        ref={listRef}
        data-base-ui-swipe-ignore={swipeIgnore}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain p-1",
          SLIM_SCROLLBAR,
          className
        )}
      >
        {users.length ? (
          <div className="relative" style={{ height: users.length * rowHeight }}>
            <div style={{ transform: `translateY(${start * rowHeight}px)` }}>
              {rows.map((user) =>
                renderRow ? (
                  renderRow(user)
                ) : (
                  <EmployeeRow
                    key={user.id}
                    user={user}
                    checked={isAllChecked || checkedIdSet.has(user.id)}
                    isYou={user.id === LOGGED_IN_USER.id}
                    touch={touch}
                    onTap={onTap}
                    onKey={onKey}
                  />
                )
              )}
            </div>
          </div>
        ) : (
          <p className="px-2 py-3 text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>
      <div
        aria-hidden="true"
        className={cn(
          fadeClass,
          "top-0 bg-gradient-to-b",
          edges.above ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          fadeClass,
          "bottom-0 bg-gradient-to-t",
          edges.below ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}

const NAME_COLLATOR = new Intl.Collator(undefined, { sensitivity: "base" });
const EMPTY_ID_SET = new Set();
// Ticks are sent to the calendar this long after the last one.
const SEND_DELAY_MS = 300;
// Two taps on the same row this close together are a double tap. No longer
// than SEND_DELAY_MS: the first tap's change is then still waiting, so the
// double tap can drop it and the calendar loads once.
const DOUBLE_TAP_MS = 300;
// The row's "only them" flash, before the panel closes.
const FLASH_MS = 150;
const TOUCH_HINT = "Tap to select · double-tap a name to view only them";

/* The panel's selection, and the calendar's.

   The calendar's list (selectedUserId) is empty for "everyone" (no filter).
   The panel needs one more state, "nobody ticked", so it keeps its own:
     null        everyone (the calendar's empty list)
     []          nobody ticked: never sent; the calendar keeps showing
                 the last selection until someone is picked
     [ids...]    those people */
const fromCalendarSelection = (ids) =>
  Array.isArray(ids) && ids.length > 0 ? ids : null;
const toCalendarSelection = (selection) => selection ?? [];
const isNobody = (selection) => Array.isArray(selection) && selection.length === 0;

/* WHO CAN BE PICKED: the people the logged-in user may view. Admin / IT /
   GM / CEO see everyone's Other Work, so they can pick anyone; everybody
   else gets the people under them. Empty while the lists are loading.
   Shared by the laptop panel, the phone Scheduler and the phone header's
   eye (useViewingSummary). */
function usePickerVisibleUsers() {
  const { users = [], usersLoading, elbritRoleEdges, elbritRoleLoading } = useCalendar();

  return useMemo(() => {
    if (usersLoading || elbritRoleLoading) return [];
    if (seesAllOtherWork(users)) return users;
    const allowedEmployeeIds = new Set(resolveVisibleEmployeeIds(elbritRoleEdges, users));
    return users.filter((user) => allowedEmployeeIds.has(user.id));
  }, [users, usersLoading, elbritRoleEdges, elbritRoleLoading]);
}

/* The picker's list: each visible person with their department, HQ, the
   grey line under the name and what the search matches; the same list A→Z;
   every id; and the designation / department choices. */
function usePickerPeople() {
  const { elbritRoleEdges } = useCalendar();
  const visibleUsers = usePickerVisibleUsers();

  // Department and HQ of each seat, from the role profiles already loaded.
  const roleInfoById = useMemo(() => {
    const nextMap = new Map();

    elbritRoleEdges?.forEach(({ node }) => {
      if (!node?.role_id) return;
      nextMap.set(node.role_id, {
        department: node.sales_team__name ?? null,
        hq: node.hq ?? null,
      });
    });

    return nextMap;
  }, [elbritRoleEdges]);

  const enrichedVisibleUsers = useMemo(() => {
    return visibleUsers.map((user) => {
      const info = roleInfoById.get(user.roleId);
      const department = info?.department ?? null;
      const hq = info?.hq ?? null;

      return {
        ...user,
        department,
        hq,
        // The grey line under the name: designation, then HQ (or the
        // department when the seat has no HQ), so look-alike names differ.
        detail: [user.role, hq || department].filter(Boolean).join(" · "),
        // What the search box matches, lower-cased once. Fields are joined
        // by a line break, which cannot be typed, so a search never matches
        // across two fields.
        searchText: [user.name, user.email, user.role, user.roleId, department, hq]
          .filter(Boolean)
          .join("\n")
          .toLowerCase(),
      };
    });
  }, [roleInfoById, visibleUsers]);

  // A→Z once per list, not on every keystroke or tick.
  const sortedVisibleUsers = useMemo(
    () =>
      [...enrichedVisibleUsers].sort((left, right) =>
        NAME_COLLATOR.compare(left.name ?? "", right.name ?? "")
      ),
    [enrichedVisibleUsers]
  );

  const allVisibleIds = useMemo(
    () => enrichedVisibleUsers.map((user) => user.id),
    [enrichedVisibleUsers]
  );

  const designationOptions = useMemo(() => {
    return [...new Set(enrichedVisibleUsers.map((user) => user.role).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
  }, [enrichedVisibleUsers]);

  const departmentOptions = useMemo(() => {
    return [...new Set(enrichedVisibleUsers.map((user) => user.department).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
  }, [enrichedVisibleUsers]);

  return {
    enrichedVisibleUsers,
    sortedVisibleUsers,
    allVisibleIds,
    designationOptions,
    departmentOptions,
  };
}

/* mode:
   "popover" (default) — the desktop header's button and its panel.
   "inline"            — the panel on its own, always open.
   "sheet"             — the phone Scheduler's people picker (see
                         SchedulerPeoplePicker): its own look and rules,
                         nothing reaches the calendar until "View
                         schedule"; onDone closes the Scheduler. */
export function UserSelect({ mode = "popover", onDone }) {
  if (mode === "sheet") return <SchedulerPeoplePicker onDone={onDone} />;
  return <PanelUserSelect mode={mode} />;
}

/* The laptop panel (and the inline one): ticks go to the calendar 300 ms
   after the last one, Just me / Done at the bottom. */
function PanelUserSelect({ mode }) {
  const {
    usersLoading,
    selectedUserId,
    filterEventsBySelectedUser,
    elbritRoleLoading,
  } = useCalendar();
  const {
    enrichedVisibleUsers,
    sortedVisibleUsers,
    allVisibleIds,
    designationOptions,
    departmentOptions,
  } = usePickerPeople();

  // UI-only checkbox state (see fromCalendarSelection), starting from the
  // calendar's so the panel never opens on a wrong count for a moment.
  const [checkedIds, setCheckedIds] = useState(() =>
    fromCalendarSelection(selectedUserId)
  );
  const [search, setSearch] = useState("");
  const [designationFilter, setDesignationFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  // Which filter list is open ("designation" | "department" | null): one at a time.
  const [openMenu, setOpenMenu] = useState(null);
  const [panelOpen, setPanelOpen] = useState(false);
  // The laptop button's width while its panel is open (null when closed):
  // see the button below.
  const [openTriggerWidth, setOpenTriggerWidth] = useState(null);
  // Who goes on top of the list: the people selected when the panel opened
  // (or after Just me / All / a department). Ticking one name does not move
  // the rows under the pointer; the next opening sorts again.
  const [pinnedIds, setPinnedIds] = useState(null);
  // The scrolling names list, so Just me can take it back to the top.
  const namesListRef = useRef(null);
  const shouldForceSingleFallback = mode === "inline";

  /* A TICK SHOWS AT ONCE; THE CALENDAR FOLLOWS LATER.

     checkedIds is the panel's own copy of the selection. A change is drawn
     in the panel straight away and handed to the calendar
     (filterEventsBySelectedUser) SEND_DELAY_MS after the last change: five
     quick ticks reload the calendar once. Done, or closing the panel,
     sends a waiting change at once. Nobody ticked is never sent.

     The calendar gets it as a normal update, not a low-priority one
     (startTransition). Measured with everyone picked (454 people, ~26,000
     events) both finish in the same time; a low-priority redraw is thrown
     away and started again whenever something else updates the page in
     its first 5 s (a click, the 30 s background refresh), a normal one is
     drawn once. For a big selection the panel first puts up "Loading
     calendars…" and lets it reach the screen.

     selectionRef is the latest selection, read by the handlers so they can
     stay the same function from tick to tick (the rows are memoized on
     them). It is written only in handlers and effects, never during render.
     The old toggleUser called filterEventsBySelectedUser INSIDE a setState
     updater, i.e. while React was rendering this component, which is what
     raised "Cannot update a component (CalendarProvider) while rendering a
     different component (UserSelect)". */
  const selectionRef = useRef(checkedIds);
  const pendingSendRef = useRef(null);
  const sendTimerRef = useRef(null);
  const filterEventsRef = useRef(filterEventsBySelectedUser);
  // How many people "everyone" is, for the loading note.
  const everyoneCountRef = useRef(0);
  // The last tap on a row, to tell a double tap (see tapRow).
  const lastTapRef = useRef(null);
  // A row is flashing "only them" and the panel is about to close.
  const closingRef = useRef(false);

  useEffect(() => {
    filterEventsRef.current = filterEventsBySelectedUser;
  }, [filterEventsBySelectedUser]);

  const flushSend = useCallback(() => {
    if (sendTimerRef.current !== null) {
      clearTimeout(sendTimerRef.current);
      sendTimerRef.current = null;
    }
    const next = pendingSendRef.current;
    if (next === null) return;
    pendingSendRef.current = null;
    sendToCalendar(filterEventsRef.current, next, everyoneCountRef.current);
  }, []);

  const commitSelection = useCallback(
    (next, { now = false } = {}) => {
      selectionRef.current = next;
      setCheckedIds(next);
      if (sendTimerRef.current !== null) clearTimeout(sendTimerRef.current);
      sendTimerRef.current = null;
      // Nobody ticked: nothing to send, and a change still waiting is
      // dropped. The calendar keeps what it shows until someone is picked.
      if (isNobody(next)) {
        pendingSendRef.current = null;
        return;
      }
      pendingSendRef.current = toCalendarSelection(next);
      if (now) flushSend();
      else sendTimerRef.current = setTimeout(flushSend, SEND_DELAY_MS);
    },
    [flushSend]
  );

  // Leaving the page with a change still waiting: send it rather than lose it.
  useEffect(() => flushSend, [flushSend]);

  useEffect(() => {
    // A change is waiting to be sent, so the panel is ahead of the calendar:
    // keep it (the waiting send wins) instead of going back to the old list.
    if (pendingSendRef.current !== null) return;
    // Nobody ticked: stay so until someone is picked or the panel closes.
    if (isNobody(selectionRef.current)) return;

    if (!Array.isArray(selectedUserId) || selectedUserId.length === 0) {
      if (shouldForceSingleFallback) {
        filterEventsBySelectedUser([LOGGED_IN_USER.id]);
      }
      selectionRef.current = null;
      setCheckedIds(null);
      setPinnedIds((current) => current ?? new Set());
      return;
    }

    if (shouldForceSingleFallback && !selectedUserId.includes(LOGGED_IN_USER.id)) {
      filterEventsBySelectedUser([LOGGED_IN_USER.id]);
      return;
    }

    selectionRef.current = selectedUserId;
    setCheckedIds(selectedUserId);
    setPinnedIds((current) => current ?? new Set(selectedUserId));
  }, [filterEventsBySelectedUser, selectedUserId, shouldForceSingleFallback]);

  // Back to what the calendar shows: the panel closed with nobody ticked.
  const resetToCalendar = () => {
    const shown = fromCalendarSelection(selectedUserId);
    selectionRef.current = shown;
    setCheckedIds(shown);
    setPinnedIds(new Set(shown ?? []));
  };

  const isAllChecked = checkedIds === null;
  const nobodySelected = isNobody(checkedIds);

  const scrollNamesToTop = () => {
    if (namesListRef.current) namesListRef.current.scrollTop = 0;
  };

  useEffect(() => {
    everyoneCountRef.current = allVisibleIds.length;
  }, [allVisibleIds]);

  // "Everyone" for the All box and "All departments": an empty list (no
  // filter) for the calendar.
  const everyoneSelection = () => null;

  // Picking a department drives the calendar, not just the list: select a
  // department → show that whole team's events (auto-select all its employees).
  // "All departments" clears back to everyone (or self, in single-select mode).
  const handleDepartmentChange = (dept) => {
    endViewOnlyUndo();
    setDepartmentFilter(dept);
    scrollNamesToTop();

    if (dept === "all") {
      const next = shouldForceSingleFallback ? [LOGGED_IN_USER.id] : everyoneSelection();
      setPinnedIds(new Set(next ?? []));
      commitSelection(next);
      return;
    }

    const deptUserIds = enrichedVisibleUsers
      .filter((user) => user.department === dept)
      .map((user) => user.id);

    setPinnedIds(new Set(deptUserIds));
    commitSelection(deptUserIds);
  };

  const handleDesignationChange = (designation) => {
    setDesignationFilter(designation);
    scrollNamesToTop();
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();

    return sortedVisibleUsers.filter((user) => {
      const matchesSearch = !q || user.searchText.includes(q);

      const matchesDesignation =
        designationFilter === "all" || user.role === designationFilter;

      const matchesDepartment =
        departmentFilter === "all" || user.department === departmentFilter;

      return matchesSearch && matchesDesignation && matchesDepartment;
    });
  }, [
    departmentFilter,
    designationFilter,
    sortedVisibleUsers,
    search,
  ]);

  const checkedIdSet = useMemo(() => new Set(checkedIds ?? []), [checkedIds]);

  // You first (always), then the people selected when the panel opened,
  // then A→Z. Ticking does not re-sort: the rows stay under the pointer.
  const orderedUsers = useMemo(() => {
    const first = pinnedIds ?? EMPTY_ID_SET;
    const you = [];
    const picked = [];
    const rest = [];

    for (const user of filteredUsers) {
      if (user.id === LOGGED_IN_USER.id) you.push(user);
      else if (first.has(user.id)) picked.push(user);
      else rest.push(user);
    }

    return you.concat(picked, rest);
  }, [filteredUsers, pinnedIds]);

  const selectedUsers = useMemo(() => {
    if (!checkedIds?.length) return [];

    return enrichedVisibleUsers.filter((user) => checkedIdSet.has(user.id));
  }, [checkedIdSet, checkedIds, enrichedVisibleUsers]);
  const shouldShowAllOption = enrichedVisibleUsers.length > 1;

  const visibleCount = enrichedVisibleUsers.length;
  const selectedCount = isAllChecked ? visibleCount : checkedIds.length;
  // No filter (the calendar's empty list) means everyone is in view: every
  // row shows ticked, and the All box with them.
  const selectedVisibleCount = isAllChecked ? visibleCount : selectedUsers.length;
  const allState =
    isAllChecked || (visibleCount > 0 && selectedVisibleCount === visibleCount)
      ? "all"
      : selectedVisibleCount > 0
      ? "some"
      : "none";

  // A row's tick. The same function from tick to tick; it reads the latest
  // selection from selectionRef and returns the new one. Unticking the last
  // person (you included) leaves nobody ticked.
  const toggleRow = useCallback(
    (id) => {
      const prev = selectionRef.current;
      let next;

      if (prev === null) {
        // Everyone is in view and every row shows ticked, so unticking one
        // keeps all the others.
        next = allVisibleIds.filter((v) => v !== id);
      } else if (prev.includes(id)) {
        next = prev.filter((v) => v !== id);
      } else {
        next = [...prev, id];
      }

      // A change of its own: the Undo for an earlier "only" is over.
      endViewOnlyUndo();
      commitSelection(next);
      return next;
    },
    [allVisibleIds, commitSelection]
  );

  // Everyone ticked → nobody (Done waits until someone is picked).
  // Some or nobody → everyone.
  const toggleAllRows = () => {
    const next = allState === "all" ? [] : everyoneSelection();
    endViewOnlyUndo();
    setPinnedIds(new Set(next ?? []));
    commitSelection(next);
  };

  // Just me: only you ticked, the search and filters reset, and the list
  // back at the top, where "you" is.
  const selectJustMe = () => {
    const next = [LOGGED_IN_USER.id];
    endViewOnlyUndo();
    setSearch("");
    setDesignationFilter("all");
    setDepartmentFilter("all");
    setOpenMenu(null);
    setPinnedIds(new Set(next));
    commitSelection(next);
    scrollNamesToTop();
  };

  const isJustMe =
    search === "" &&
    designationFilter === "all" &&
    departmentFilter === "all" &&
    checkedIds?.length === 1 &&
    checkedIds[0] === LOGGED_IN_USER.id;

  const handlePanelOpenChange = (next) => {
    setPanelOpen(next);
    setOpenMenu(null);
    if (!next) setOpenTriggerWidth(null);
    if (next) {
      viewOnlyPanelOpened();
      lastTapRef.current = null;
      closingRef.current = false;
      setPinnedIds(new Set(selectionRef.current ?? []));
      return;
    }
    // Closed with nobody ticked (a click outside, Esc): back to what the
    // calendar shows. Otherwise a change still waiting goes to it now.
    if (isNobody(selectionRef.current)) resetToCalendar();
    else flushSend();
  };

  // What Undo goes back to if the next change is "only them": the start of
  // an Undo run still going, else what is in view now (nobody ticked was
  // never sent, so then the calendar's own selection).
  const undoStartNow = () => {
    const run = readViewOnlyRun();
    if (run) return run.before;
    const current = selectionRef.current;
    return isNobody(current) ? fromCalendarSelection(selectedUserId) : current;
  };

  const closePanel = () => {
    if (mode === "popover") handlePanelOpenChange(false);
  };

  /* "ONLY THEM": a double tap on a row, or Enter on it.

     The selection becomes just that person and is sent at once: a first
     tap's change still waiting is dropped, so the calendar loads once. The
     row flashes (FLASH_MS, opacity only), then the panel or sheet closes
     and the toast on the calendar offers Undo back to `undoBefore` (see
     viewOnlyUndo). Taps during the flash are ignored.
     If that person was already the only one in view, it just closes. */
  const viewOnly = (user, { shownBefore, undoBefore, row }) => {
    if (shownBefore?.length === 1 && shownBefore[0] === user.id) {
      const calendarIds = Array.isArray(selectedUserId) ? selectedUserId : [];
      if (calendarIds.length === 1 && calendarIds[0] === user.id) {
        // The calendar shows them already: back to that, nothing to send.
        if (sendTimerRef.current !== null) clearTimeout(sendTimerRef.current);
        sendTimerRef.current = null;
        pendingSendRef.current = null;
        selectionRef.current = calendarIds;
        setCheckedIds(calendarIds);
      } else {
        commitSelection([user.id], { now: true });
      }
      closePanel();
      return;
    }

    commitSelection([user.id], { now: true });
    closingRef.current = true;
    row
      ?.querySelector("[data-flash]")
      ?.animate?.([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], {
        duration: FLASH_MS,
        easing: "ease-out",
      });
    setTimeout(() => {
      closingRef.current = false;
      offerViewOnlyUndo({
        before: undoBefore,
        everyoneCount: everyoneCountRef.current,
        name: user.name || "1 employee",
      });
      closePanel();
    }, FLASH_MS);
  };

  /* A TAP OR CLICK ON A ROW: tick or untick at once (sent SEND_DELAY_MS
     later, as any tick). A second one on the SAME row within DOUBLE_TAP_MS,
     with nothing else changed in between, is a double tap: only that
     person, and Undo goes back to what was in view before the FIRST tap.
     Timed here, not from the browser's click count, so mouse and touch
     behave the same. */
  const tapRow = (user, row) => {
    if (closingRef.current) return;
    const now = performance.now();
    const last = lastTapRef.current;
    if (
      last &&
      last.id === user.id &&
      now - last.at <= DOUBLE_TAP_MS &&
      selectionRef.current === last.after
    ) {
      lastTapRef.current = null;
      viewOnly(user, { shownBefore: last.shownBefore, undoBefore: last.undoBefore, row });
      return;
    }
    const current = selectionRef.current;
    const shownBefore = isNobody(current) ? fromCalendarSelection(selectedUserId) : current;
    // Read before the tick, which ends an Undo run.
    const undoBefore = undoStartNow();
    const after = toggleRow(user.id);
    lastTapRef.current = { id: user.id, at: now, shownBefore, undoBefore, after };
  };

  // The keyboard: Space ticks or unticks, Enter shows only them.
  const keyRow = (user, event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (event.repeat || closingRef.current) return;
    lastTapRef.current = null;
    if (event.key === " ") {
      toggleRow(user.id);
      return;
    }
    const current = selectionRef.current;
    viewOnly(user, {
      shownBefore: isNobody(current) ? fromCalendarSelection(selectedUserId) : current,
      undoBefore: undoStartNow(),
      row: event.currentTarget,
    });
  };

  // The rows get one function each for good (they are memoized on them),
  // which call the latest tapRow / keyRow.
  const rowHandlersRef = useRef({ tapRow, keyRow });
  useEffect(() => {
    rowHandlersRef.current = { tapRow, keyRow };
  });
  const onRowTap = useCallback((user, row) => rowHandlersRef.current.tapRow(user, row), []);
  const onRowKey = useCallback((user, event) => rowHandlersRef.current.keyRow(user, event), []);

  const hasDesignations = designationOptions.length > 0;
  const hasDepartments = departmentOptions.length > 0;

  // Both footer buttons: compact 32 px buttons.
  const footerButtonClass = () =>
    cn("text-sm font-semibold motion-reduce:transition-none", "h-8 min-w-20 rounded-lg px-3.5");

  // Search, filters, the list and Just me / Done: the same panel in the
  // popover and the inline mode (the phone has SchedulerPeoplePicker).
  const renderPanel = ({ onDone: onPanelDone, listClassName } = {}) => (
    <>
      <div className={cn("relative z-20 shrink-0 space-y-2 p-2 pb-1.5")}>
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            scrollNamesToTop();
          }}
          placeholder="Search employees…"
          aria-label="Search employees"
          className="h-9"
        />

        {hasDesignations || hasDepartments ? (
          <div
            className={cn(
              "relative grid gap-2",
              hasDesignations && hasDepartments ? "grid-cols-2" : "grid-cols-1"
            )}
          >
            {hasDesignations ? (
              <FilterMenu
                name="designation"
                label="Designation"
                allLabel="All designations"
                value={designationFilter}
                options={designationOptions}
                onChange={handleDesignationChange}
                openMenu={openMenu}
                setOpenMenu={setOpenMenu}
              />
            ) : null}
            {hasDepartments ? (
              <FilterMenu
                name="department"
                label="Department"
                allLabel="All departments"
                value={departmentFilter}
                options={departmentOptions}
                onChange={handleDepartmentChange}
                openMenu={openMenu}
                setOpenMenu={setOpenMenu}
              />
            ) : null}
          </div>
        ) : null}

        <p className={cn("px-1 text-xs leading-4 text-muted-foreground")}>
          {/* "Click" with a mouse, "Tap" on a screen with no mouse (the
              laptop panel can be on a touch screen too). */}
          <span className="[@media(hover:none)]:hidden">
            Click to select · double-click a name to view only them
          </span>
          <span className="hidden [@media(hover:none)]:inline">{TOUCH_HINT}</span>
        </p>

        <div className={cn("flex min-h-7 items-center justify-between gap-2 px-1")}>
          {shouldShowAllOption ? (
            <label
              className={cn(
                "flex cursor-pointer select-none items-center gap-2.5 text-sm font-medium"
              )}
            >
              <AllCheckbox state={allState} onToggle={toggleAllRows} />
              All
            </label>
          ) : (
            <span />
          )}
          <span className="text-xs tabular-nums text-muted-foreground">
            {selectedCount} of {visibleCount} selected
          </span>
        </div>
      </div>

      <EmployeeRowList
        users={orderedUsers}
        listRef={namesListRef}
        className={listClassName}
        isAllChecked={isAllChecked}
        checkedIdSet={checkedIdSet}
        touch={false}
        onTap={onRowTap}
        onKey={onRowKey}
        emptyText={elbritRoleLoading ? "Loading employees…" : "No employees found"}
      />

      <div
        className={cn(
          // A very light shadow above it instead of a line. Above the list
          // (relative z-10), so the names slide under it.
          "relative z-10 shrink-0 p-2 shadow-[0_-6px_14px_-10px_rgb(15_23_42/0.25)]"
        )}
      >
        {/* Read out when it appears; the calendar keeps what it shows. */}
        <div aria-live="polite">
          {nobodySelected ? (
            <p
              className={cn(
                "flex items-center gap-1.5 px-1 pb-2 text-xs font-medium leading-4 text-foreground"
              )}
            >
              <Info aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
              Pick at least one person
            </p>
          ) : null}
        </div>
        {/* Both on the right. */}
        <div className="flex items-center justify-end gap-2">
          {/* A soft secondary button: light grey fill, dark slate text, no
              outline. Greyed out (already "just you") it keeps its shape,
              only paler, instead of fading to an outline. */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={cn(
              footerButtonClass(),
              "gap-1.5 bg-muted text-slate-700 shadow-none hover:bg-muted hover:brightness-95 active:brightness-90 [&_svg]:size-3.5",
              "disabled:bg-muted/70 disabled:text-slate-400 disabled:opacity-100"
            )}
            disabled={isJustMe}
            onClick={selectJustMe}
          >
            <UserRound aria-hidden="true" />
            Just me
          </Button>
          {onPanelDone ? (
            <Button
              type="button"
              size="sm"
              className={cn(footerButtonClass(), "shadow-none active:bg-primary/80")}
              disabled={nobodySelected}
              onClick={onPanelDone}
            >
              Done
            </Button>
          ) : null}
        </div>
      </div>
    </>
  );

  if (usersLoading) {
    return (
      <div className="w-full rounded-md border px-3 py-2 text-sm text-muted-foreground">
        Loading employees…
      </div>
    );
  }

  if (mode === "inline") {
    return (
      <div className="flex w-full flex-col rounded-lg bg-background">
        {renderPanel({ listClassName: "max-h-[min(30rem,70vh)]" })}
      </div>
    );
  }

  // Button: at most 3 faces, "+N" for the rest, and a count in words. While
  // nobody is ticked in the open panel it shows what the calendar shows.
  const shown = nobodySelected ? fromCalendarSelection(selectedUserId) : checkedIds;
  const shownAll = shown === null;
  let shownUsers = selectedUsers;
  if (shownAll) shownUsers = enrichedVisibleUsers;
  else if (shown !== checkedIds) {
    const shownSet = new Set(shown);
    shownUsers = enrichedVisibleUsers.filter((user) => shownSet.has(user.id));
  }
  const shownCount = shownAll ? visibleCount : shown.length;
  const triggerUsers = shownUsers.slice(0, 3);
  const extraCount = Math.max(0, shownCount - triggerUsers.length);
  const triggerLabel = shownAll
    ? "All employees"
    : shown.length === 1
    ? shownUsers[0]?.name ?? "1 employee"
    : `${shown.length} employees`;

  /* While the panel is open the button keeps the width it had when it was
     opened; a longer label ("Abhishek Kumar Singh" after a tick) is cut with
     "…" until the panel closes. Its width follows its label otherwise, and
     on a crowded header (1024 px) a wider button wraps the header: the
     button itself moved ~20 px across and 14 px down, and the panel with
     it. Held still, nothing in the header moves while the panel is open. */
  return (
    <Popover open={panelOpen} onOpenChange={handlePanelOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Choose whose calendars to view"
          onClick={(event) => {
            if (!panelOpen) setOpenTriggerWidth(event.currentTarget.getBoundingClientRect().width);
          }}
          style={openTriggerWidth ? { width: openTriggerWidth } : undefined}
          className="inline-flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-white px-2.5 text-sm shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <span
            className={cn(
              "flex min-w-0 items-center gap-2",
              // Held at its width: what does not fit is cut, not drawn over the arrow.
              openTriggerWidth && "overflow-hidden"
            )}
          >
            {triggerUsers.length ? (
              <span className="flex shrink-0 items-center">
                {triggerUsers.map((user, index) => (
                  <PersonAvatar
                    key={user.id}
                    user={user}
                    className={cn("size-6 ring-2 ring-white", index > 0 && "-ml-1.5")}
                  />
                ))}
                {extraCount > 0 ? (
                  <span className="relative -ml-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-muted px-1 text-[10px] font-semibold text-muted-foreground ring-2 ring-white">
                    +{extraCount}
                  </span>
                ) : null}
              </span>
            ) : null}
            <span className="min-w-0 truncate">{triggerLabel}</span>
          </span>

          <ChevronDown className="size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>

      {/* overflow visible: a filter list may reach past the panel's edge
          instead of being cut off; the list inside scrolls on its own.
          Lined up with the button's RIGHT edge (align end): in the header
          that edge stays put while the button's width follows its label
          ("IT Elbrit" → "Abhishek Kumar Singh" after a tick, All or Just
          me), so the open panel never slides sideways under the pointer.
          Lined up with the left edge, it moved ~100 px and a click landed
          on the wrong row. */}
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={4}
        style={{ overflow: "visible" }}
        className="w-[min(22rem,calc(100vw_-_1.5rem))] p-0"
      >
        <div className="flex max-h-[min(40rem,calc(var(--available-height,40rem)_-_2px))] flex-col">
          {renderPanel({ onDone: () => handlePanelOpenChange(false) })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   THE PHONE SCHEDULER'S PEOPLE PICKER (UserSelect mode="sheet").

   Two modes, switched by "Multi-select" in the bar above the list:
     Normal (off)  no tick boxes; a tap picks that ONE person (light blue
                   row, a blue check on the right).
     Multi  (on)   tick boxes slide in on the left; a tap ticks / unticks;
                   the bar's left side becomes "Select all" for the list
                   in view (search and filters included).
   Turning Multi-select off goes back to you only; the people it unticked
   come back with Undo (a dark toast over the footer, 6 s). The footer's ×
   ("Clear selection") does the same.

   NOTHING REACHES THE CALENDAR UNTIL "VIEW SCHEDULE": the picks live in
   this panel only. View schedule sends them (with "Loading calendars…" for
   a big pick) and closes the Scheduler; the X, a swipe or the back button
   closes it with the calendar unchanged. The one exception is the double
   tap (Enter from the keyboard): only that person, at once, closing, with
   the calendar's own "Showing only … · Undo" toast, as before.

   The Scheduler's drawer unmounts when it closes, so this starts afresh
   from what the calendar shows each time it opens: more than one person
   (or everyone) → Multi-select with them ticked; otherwise Normal with
   that person. You first, then those people A→Z, then everyone else A→Z;
   picking does not move rows. */

const CLEARED_UNDO_MS = 6000;

const faceFontSize = (size) => (size >= 30 ? 12 : size >= 24 ? 10 : 9);

/* A person's circle: their picture when they have one, else the app's own
   coloured circle with white initials (the same colour everywhere). */
export function PersonFace({ user, size = 34, className, style }) {
  const box = { width: size, height: size, fontSize: faceFontSize(size), ...style };
  const color = getAvatarColorBySeed(user?.name || user?.id);

  if (user?.picturePath) {
    return (
      <Avatar aria-hidden="true" className={cn("shrink-0", className)} style={box}>
        <AvatarImage src={user.picturePath} alt="" />
        <AvatarFallback className={cn("font-semibold text-white", color)}>
          {getFirstLetters(user.name)}
        </AvatarFallback>
      </Avatar>
    );
  }

  return (
    <span
      aria-hidden="true"
      style={box}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold leading-none text-white",
        color,
        className
      )}
    >
      {getFirstLetters(user?.name)}
    </span>
  );
}

/* A few faces in a row, each overlapping the one before by `overlap` px,
   with a ring in the colour behind them so they stay apart. */
function FaceStack({ users, size, overlap, ringClassName }) {
  if (!users.length) return null;
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center">
      {users.map((user, index) => (
        <PersonFace
          key={user.id}
          user={user}
          size={size}
          className={cn("ring-2", ringClassName)}
          style={index > 0 ? { marginLeft: -overlap } : undefined}
        />
      ))}
    </span>
  );
}

/* The tick box: 20 px, 6 px corners, a grey 1.5 px border; ticked, solid
   blue with a white tick; "mixed" (Select all, some ticked), a blue dash. */
function TickBox({ state }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] transition-colors duration-150 motion-reduce:transition-none",
        state === "on"
          ? "border-[#1465c2] bg-[#1465c2] text-white"
          : state === "mixed"
          ? "border-[#1465c2] bg-white text-[#1465c2]"
          : "border-[#b8c3d1] bg-white"
      )}
    >
      {state === "on" ? <Check strokeWidth={3} className="size-3.5" /> : null}
      {state === "mixed" ? <Minus strokeWidth={3} className="size-3.5" /> : null}
    </span>
  );
}

const SHEET_EASE = "ease-[cubic-bezier(.22,1,.36,1)]";

/* "Multi-select" and its switch, one 44 px target: a 38×22 track (grey
   off, blue on) and an 18 px white thumb that slides 16 px, with a small
   blue check in it when on. */
function MultiSelectSwitch({ on, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="-mr-1 flex h-11 shrink-0 items-center gap-2.5 rounded-[12px] pl-2 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2]"
    >
      <span className="text-[13.5px] font-semibold text-[#334155]">Multi-select</span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-[240ms] motion-reduce:transition-none",
          SHEET_EASE,
          on ? "bg-[#1465c2]" : "bg-[#cbd5e1]"
        )}
      >
        <span
          className={cn(
            "absolute left-[2px] top-[2px] flex size-[18px] items-center justify-center rounded-full bg-white shadow-[0_1px_2px_rgba(15,23,42,0.25)] transition-transform duration-[240ms] motion-reduce:transition-none",
            SHEET_EASE,
            on && "translate-x-4"
          )}
        >
          <Check
            strokeWidth={3.5}
            className={cn(
              "size-[11px] text-[#1465c2] transition-opacity duration-[240ms] motion-reduce:transition-none",
              on ? "opacity-100" : "opacity-0"
            )}
          />
        </span>
      </span>
    </button>
  );
}

// While searching, the letters of the name that match are bold.
function markMatch(name, query) {
  if (!query || !name) return name;
  const at = name.toLowerCase().indexOf(query);
  if (at < 0) return name;
  return (
    <>
      {name.slice(0, at)}
      <strong className="font-bold">{name.slice(at, at + query.length)}</strong>
      {name.slice(at + query.length)}
    </>
  );
}

/* One person in the phone Scheduler: 56 px, one target. Face (34 px),
   name (+ grey "(you)"), and "Designation · HQ" under it. Picked: a light
   blue row with 12 px corners; in Normal also a blue check on the right.
   In Multi-select a tick box slides in on the left and the text moves
   right. A tap picks / ticks; a double tap (Enter) shows only them now
   (the panel works both out). The press tint, the flash layer, no text
   selection and no double-tap zoom work as in the laptop rows. */
const SheetRow = memo(function SheetRow({ user, picked, isYou, multi, query, onTap, onKey }) {
  const who = [`${user.name || "This employee"}${isYou ? " (you)" : ""}`, user.detail]
    .filter(Boolean)
    .join(", ");
  const state = multi ? (picked ? "ticked" : "not ticked") : picked ? "picked" : "not picked";

  return (
    <div
      role={multi ? "checkbox" : "radio"}
      aria-checked={picked}
      aria-label={`${who}, ${state}. Enter: view only them now.`}
      tabIndex={0}
      onClick={(event) => onTap(user, event.currentTarget)}
      onKeyDown={(event) => onKey(user, event)}
      onPointerDown={pressRow}
      onPointerUp={releaseRow}
      onPointerCancel={releaseRow}
      onPointerLeave={releaseRow}
      className={cn(
        "relative isolate flex h-14 w-full cursor-pointer touch-manipulation select-none items-center rounded-[12px] px-2.5",
        "transition-colors duration-150 data-[pressed]:transition-none motion-reduce:transition-none",
        picked
          ? "bg-[#eef4fc] data-[pressed]:bg-[#e0ebf9]"
          : "hover:bg-[#f8fafc] data-[pressed]:bg-[#f1f5f9]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1465c2]"
      )}
    >
      <span
        data-flash=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-[12px] bg-[#1465c2]/20 opacity-0"
      />

      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 items-center overflow-hidden transition-[width,opacity] duration-[240ms] motion-reduce:transition-none",
          SHEET_EASE,
          multi ? "w-8 opacity-100" : "w-0 opacity-0"
        )}
      >
        <TickBox state={picked ? "on" : "off"} />
      </span>

      <PersonFace user={user} size={34} />

      <div className="ml-3 min-w-0 flex-1">
        <p className="truncate text-[14.5px] font-medium leading-5 text-[#0f172a]">
          {markMatch(user.name, query)}
          {isYou ? (
            <span className="ml-1 text-[13px] font-normal text-[#5b6b80]">(you)</span>
          ) : null}
        </p>
        {user.detail ? (
          <p className="truncate text-[12.5px] leading-[17px] text-[#5b6b80]">{user.detail}</p>
        ) : null}
      </div>

      {!multi && picked ? (
        <Check
          aria-hidden="true"
          strokeWidth={2.5}
          className="ml-2 size-[22px] shrink-0 text-[#1465c2]"
        />
      ) : null}
    </div>
  );
});

/* "3 people cleared · Undo", just above the footer: dark, 14 px corners,
   52 px tall, 12 px from the sides. Faces of the people cleared (up to 3)
   and a 2 px line along the bottom that runs down with the 6 s; then it
   goes. The time stands still while it holds the focus (or the mouse is
   on it). In: up 8 px and fade in; out: fade. With reduced motion it does
   not slide and the line is left out; the 6 s still run. Undo is a 44 px
   target. offer: { faces, text, restore }, a new object each time. */
function ClearedUndoToast({ offer, onUndo, onTimeUp }) {
  // What is drawn: the offer, or the last one while it fades out.
  const [shown, setShown] = useState(offer);
  if (offer && offer !== shown) setShown(offer);
  const leaving = !offer && shown !== null;

  const toastRef = useRef(null);
  const lineRef = useRef(null);
  const staleLineRef = useRef(null);
  const onTimeUpRef = useRef(onTimeUp);
  const holdRef = useRef({ pointer: false, focus: false });
  const syncClockRef = useRef(null);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  // In, and the 6 s, from each new offer.
  useEffect(() => {
    if (!offer) return undefined;
    holdRef.current = { pointer: false, focus: false };
    staleLineRef.current?.cancel();
    staleLineRef.current = null;

    toastRef.current?.animate?.(
      prefersReducedMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
      { duration: 200, easing: "ease-out" }
    );

    let left = CLEARED_UNDO_MS;
    let since = 0;
    let timer = null;
    const line = lineRef.current?.animate
      ? lineRef.current.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
          duration: CLEARED_UNDO_MS,
          easing: "linear",
          fill: "forwards",
        })
      : null;

    const run = () => {
      line?.play();
      if (timer !== null) return;
      since = Date.now();
      timer = setTimeout(() => onTimeUpRef.current?.(), left);
    };
    const hold = () => {
      line?.pause();
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      left = Math.max(0, left - (Date.now() - since));
    };
    const sync = () => {
      const { pointer, focus } = holdRef.current;
      if (pointer || focus) hold();
      else run();
    };
    syncClockRef.current = sync;
    sync();

    return () => {
      clearTimeout(timer);
      syncClockRef.current = null;
      // Stopped where it is, not snapped back, while the toast fades out.
      line?.pause();
      staleLineRef.current = line;
    };
  }, [offer]);

  // Out: fade, then drop it. A new offer during the fade brings it back.
  useEffect(() => {
    if (!leaving) return undefined;
    const toast = toastRef.current;
    if (!toast?.animate) {
      setShown(null);
      return undefined;
    }
    const fade = toast.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      easing: "ease-in",
      fill: "forwards",
    });
    fade.onfinish = () => setShown(null);
    return () => {
      fade.onfinish = null;
      fade.cancel();
    };
  }, [leaving]);

  const setHold = (key, value) => {
    holdRef.current = { ...holdRef.current, [key]: value };
    syncClockRef.current?.();
  };

  return (
    // Always there, so a screen reader reads the toast out when it appears.
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-x-3 bottom-full mb-2"
    >
      {shown ? (
        <div
          ref={toastRef}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setHold("pointer", true);
          }}
          onPointerLeave={() => setHold("pointer", false)}
          onFocus={() => setHold("focus", true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setHold("focus", false);
          }}
          className={cn(
            "pointer-events-auto relative flex h-[52px] items-center gap-2.5 overflow-hidden rounded-[14px] bg-[#0f172a] pl-3 pr-1 text-white shadow-[0_14px_30px_-12px_rgba(15,23,42,0.6)]",
            leaving && "pointer-events-none"
          )}
        >
          <FaceStack users={shown.faces} size={26} overlap={7} ringClassName="ring-[#0f172a]" />
          <p className="min-w-0 flex-1 truncate text-[14px] font-medium leading-5">{shown.text}</p>
          <button
            type="button"
            tabIndex={leaving ? -1 : undefined}
            onClick={onUndo}
            className="h-11 shrink-0 cursor-pointer rounded-[10px] px-3.5 text-[14px] font-bold text-[#8ab6ea] transition-colors duration-150 hover:bg-white/10 active:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-reduce:transition-none"
          >
            Undo
          </button>
          {prefersReducedMotion() ? null : (
            <span
              ref={lineRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[#8ab6ea]/80"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

function SchedulerPeoplePicker({ onDone }) {
  const { usersLoading, selectedUserId, filterEventsBySelectedUser, elbritRoleLoading } =
    useCalendar();
  const {
    enrichedVisibleUsers,
    sortedVisibleUsers,
    allVisibleIds,
    designationOptions,
    departmentOptions,
  } = usePickerPeople();
  const youId = LOGGED_IN_USER.id;

  // What the calendar showed when the Scheduler opened (empty = everyone).
  const [openedWith] = useState(() => (Array.isArray(selectedUserId) ? selectedUserId : []));
  const [multi, setMulti] = useState(() => openedWith.length !== 1);
  // The picks, in the order picked; null = everyone in the list (the
  // calendar's empty list) until something changes.
  const [picked, setPicked] = useState(() => (openedWith.length ? openedWith : null));
  // Who goes on top of the list (after you), fixed for this opening.
  const [pinnedIds] = useState(() => new Set(openedWith));
  const [search, setSearch] = useState("");
  const [designationFilter, setDesignationFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  // Which filter list is open ("designation" | "department" | null).
  const [openMenu, setOpenMenu] = useState(null);
  // The "… cleared · Undo" toast (see ClearedUndoToast), or null.
  const [undoOffer, setUndoOffer] = useState(null);
  const namesListRef = useRef(null);
  // The last tap on a row, to tell a double tap.
  const lastTapRef = useRef(null);
  // A row is flashing "only them" and the Scheduler is about to close.
  const closingRef = useRef(false);

  // The Scheduler opening, for the calendar's "Showing only" toast (see
  // viewOnlyUndo). The ref keeps React's development double run of
  // effects from counting it twice.
  const openedRef = useRef(false);
  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    viewOnlyPanelOpened();
  }, []);

  const byId = useMemo(
    () => new Map(enrichedVisibleUsers.map((user) => [user.id, user])),
    [enrichedVisibleUsers]
  );
  // With nobody but you in the list there is nothing to multi-select.
  const canMulti = allVisibleIds.length > 1;
  const isMulti = multi && canMulti;

  // The picks as shown: Multi, any number (everyone while null); Normal,
  // exactly one (you when there is nobody else).
  const effective = useMemo(() => {
    if (isMulti) return picked ?? allVisibleIds;
    if (picked?.length === 1) return picked;
    return [picked?.length ? picked[picked.length - 1] : youId];
  }, [isMulti, picked, allVisibleIds, youId]);
  const effectiveSet = useMemo(() => new Set(effective), [effective]);

  const query = search.trim().toLowerCase();

  const filteredUsers = useMemo(
    () =>
      sortedVisibleUsers.filter(
        (user) =>
          (!query || user.searchText.includes(query)) &&
          (designationFilter === "all" || user.role === designationFilter) &&
          (departmentFilter === "all" || user.department === departmentFilter)
      ),
    [sortedVisibleUsers, query, designationFilter, departmentFilter]
  );

  // You first, then the people shown when it opened, then A→Z.
  const orderedUsers = useMemo(() => {
    const you = [];
    const pinned = [];
    const rest = [];
    for (const user of filteredUsers) {
      if (user.id === youId) you.push(user);
      else if (pinnedIds.has(user.id)) pinned.push(user);
      else rest.push(user);
    }
    return you.concat(pinned, rest);
  }, [filteredUsers, pinnedIds, youId]);

  // Each filter option's head count, within the search and the OTHER
  // filter (so a designation shows how many there are in the department
  // chosen). Worked out only while a filter list is open.
  const filterCounts = useMemo(() => {
    if (openMenu === null) return null;
    const designation = new Map();
    const department = new Map();
    let designationAll = 0;
    let departmentAll = 0;
    for (const user of sortedVisibleUsers) {
      if (query && !user.searchText.includes(query)) continue;
      if (departmentFilter === "all" || user.department === departmentFilter) {
        designationAll += 1;
        if (user.role) designation.set(user.role, (designation.get(user.role) ?? 0) + 1);
      }
      if (designationFilter === "all" || user.role === designationFilter) {
        departmentAll += 1;
        if (user.department) {
          department.set(user.department, (department.get(user.department) ?? 0) + 1);
        }
      }
    }
    return {
      designation: (option) => (option === "all" ? designationAll : designation.get(option) ?? 0),
      department: (option) => (option === "all" ? departmentAll : department.get(option) ?? 0),
    };
  }, [openMenu, sortedVisibleUsers, query, designationFilter, departmentFilter]);

  // "Select all": ticked when everyone in view is, a dash when some are.
  const inViewState = useMemo(() => {
    let ticked = 0;
    for (const user of filteredUsers) if (effectiveSet.has(user.id)) ticked += 1;
    if (filteredUsers.length > 0 && ticked === filteredUsers.length) return "all";
    return ticked > 0 ? "some" : "none";
  }, [filteredUsers, effectiveSet]);

  const scrollNamesToTop = () => {
    if (namesListRef.current) namesListRef.current.scrollTop = 0;
  };

  // The toast's words and faces for the people a change unticked; Undo
  // puts `restore` back, in Multi-select.
  const offerUndo = (clearedIds, restore) => {
    const faces = clearedIds
      .slice(-3)
      .reverse()
      .map((id) => byId.get(id))
      .filter(Boolean);
    const text =
      clearedIds.length === 1
        ? `${byId.get(clearedIds[0])?.name || "1 person"} cleared`
        : `${clearedIds.length} people cleared`;
    setUndoOffer({ faces, text, restore });
  };

  // A tap: Normal picks that one person; Multi ticks / unticks them.
  const pickRow = (id) => {
    setUndoOffer(null);
    if (!isMulti) {
      setPicked([id]);
      return;
    }
    setPicked((prev) => {
      const base = prev ?? allVisibleIds;
      return base.includes(id) ? base.filter((value) => value !== id) : [...base, id];
    });
  };

  // On: the person picked stays ticked. Off: back to you only; whoever
  // else was ticked comes back with Undo.
  const toggleMulti = () => {
    lastTapRef.current = null;
    if (!isMulti) {
      setUndoOffer(null);
      setPicked(effective);
      setMulti(true);
      return;
    }
    const others = effective.filter((id) => id !== youId);
    setMulti(false);
    setPicked([youId]);
    if (others.length) offerUndo(others, effective);
    else setUndoOffer(null);
  };

  // Footer × in Multi-select: nobody ticked, with Undo.
  const clearPicks = () => {
    lastTapRef.current = null;
    if (!effective.length) return;
    offerUndo(effective, effective);
    setPicked([]);
  };

  // Footer × in Normal: back to you.
  const backToYou = () => {
    lastTapRef.current = null;
    setUndoOffer(null);
    setPicked([youId]);
  };

  const undoClear = () => {
    if (!undoOffer) return;
    const { restore } = undoOffer;
    setUndoOffer(null);
    setMulti(true);
    setPicked(restore);
  };

  // Select all: ticks everyone in view (search and filters included), or
  // unticks them all when they all are. Everyone by name, never the
  // calendar's empty "everyone" list.
  const toggleInView = () => {
    lastTapRef.current = null;
    setUndoOffer(null);
    const ids = orderedUsers.map((user) => user.id);
    if (inViewState === "all") {
      const drop = new Set(ids);
      setPicked(effective.filter((id) => !drop.has(id)));
      return;
    }
    setPicked([...effective, ...ids.filter((id) => !effectiveSet.has(id))]);
  };

  const close = () => {
    setOpenMenu(null);
    onDone?.();
  };

  // View schedule: the picks go to the calendar (unless it shows exactly
  // them already), and the Scheduler closes.
  const viewSchedule = () => {
    if (!effective.length || closingRef.current) return;
    const calendarIds = Array.isArray(selectedUserId) ? selectedUserId : [];
    const shownNow = calendarIds.length ? calendarIds : allVisibleIds;
    const same =
      shownNow.length === effective.length && shownNow.every((id) => effectiveSet.has(id));
    if (!same) {
      // A change of its own: the Undo for an earlier "only" is over.
      endViewOnlyUndo();
      sendToCalendar(filterEventsBySelectedUser, effective, allVisibleIds.length);
    }
    close();
  };

  /* "ONLY THEM", NOW: a double tap on a row, or Enter on it. Only that
     person goes to the calendar at once, the row flashes, the Scheduler
     closes and the calendar's toast offers Undo back to what it showed
     (or to the start of an Undo run still going). Already the only one
     on the calendar: it just closes. */
  const viewOnly = (user, row) => {
    lastTapRef.current = null;
    const calendarIds = Array.isArray(selectedUserId) ? selectedUserId : [];
    if (calendarIds.length === 1 && calendarIds[0] === user.id) {
      close();
      return;
    }
    const run = readViewOnlyRun();
    const undoBefore = run ? run.before : fromCalendarSelection(selectedUserId);

    // The row stays picked while it flashes.
    setUndoOffer(null);
    if (isMulti) {
      setPicked((prev) => {
        const base = prev ?? allVisibleIds;
        return base.includes(user.id) ? base : [...base, user.id];
      });
    } else {
      setPicked([user.id]);
    }

    sendToCalendar(filterEventsBySelectedUser, [user.id], allVisibleIds.length);
    closingRef.current = true;
    row
      ?.querySelector("[data-flash]")
      ?.animate?.([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], {
        duration: FLASH_MS,
        easing: "ease-out",
      });
    setTimeout(() => {
      closingRef.current = false;
      offerViewOnlyUndo({
        before: undoBefore,
        everyoneCount: allVisibleIds.length,
        name: user.name || "1 employee",
      });
      close();
    }, FLASH_MS);
  };

  // A tap picks / ticks at once. A second tap on the SAME row within
  // DOUBLE_TAP_MS is a double tap: only them, now. Timed here, not from
  // the browser's click count, so mouse and touch behave the same.
  const tapRow = (user, row) => {
    if (closingRef.current) return;
    const now = performance.now();
    const last = lastTapRef.current;
    if (last && last.id === user.id && now - last.at <= DOUBLE_TAP_MS) {
      viewOnly(user, row);
      return;
    }
    lastTapRef.current = { id: user.id, at: now };
    pickRow(user.id);
  };

  // The keyboard: Space picks / ticks, Enter shows only them now.
  const keyRow = (user, event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (event.repeat || closingRef.current) return;
    lastTapRef.current = null;
    if (event.key === " ") pickRow(user.id);
    else viewOnly(user, event.currentTarget);
  };

  // The rows get one function each for good (they are memoized on them),
  // which call the latest tapRow / keyRow.
  const rowHandlersRef = useRef({ tapRow, keyRow });
  useEffect(() => {
    rowHandlersRef.current = { tapRow, keyRow };
  });
  const onRowTap = useCallback((user, row) => rowHandlersRef.current.tapRow(user, row), []);
  const onRowKey = useCallback((user, event) => rowHandlersRef.current.keyRow(user, event), []);

  /* THE FOOTER PILL'S FACES: 3, then 2, then 1, as many as leave its words
     ("3 selected", a name) whole. Measured from the pill's real room (the
     row less View schedule), not from the screen width: the Scheduler is
     92 % of the screen, so at 390 px three faces cut "3 select…". Looked
     at again when the picks change and when the row changes width. */
  const footerRowRef = useRef(null);
  const pillRef = useRef(null);
  const pillLabelRef = useRef(null);
  const [pillFaceRoom, setPillFaceRoom] = useState(3);
  const pillFaceCount = Math.min(3, effective.length);
  useLayoutEffect(() => {
    const row = footerRowRef.current;
    if (!row) return undefined;
    const fit = () => {
      const pill = pillRef.current;
      const label = pillLabelRef.current;
      const button = row.lastElementChild;
      if (!pill || !label || !button || button === pill) return;
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const pillMax = row.clientWidth - button.getBoundingClientRect().width - gap;
      // The faces drawn now (the span before the words), if any.
      const stack = label.previousElementSibling;
      const stackNow = stack ? stack.getBoundingClientRect().width : 0;
      // Padding, gaps and the × button: the pill less its faces and words.
      const fixed = pill.getBoundingClientRect().width - stackNow - label.getBoundingClientRect().width;
      // The words' full width (scrollWidth, even while cut), 1 px spare.
      const words = label.scrollWidth + 1;
      // 22 px faces overlapping by 4 (see the FaceStack below).
      const facesWidth = (count) => (count > 0 ? 22 + (count - 1) * 18 : 0);
      let faces = pillFaceCount;
      while (faces > 1 && fixed + facesWidth(faces) + words > pillMax) faces -= 1;
      setPillFaceRoom((current) => (current === faces ? current : faces));
    };
    fit();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [effective, isMulti, pillFaceCount, usersLoading]);

  if (usersLoading) {
    return <p className="px-4 py-6 text-sm text-muted-foreground">Loading employees…</p>;
  }

  const total = allVisibleIds.length;
  const inView = filteredUsers.length;
  const narrowed = inView !== total;
  const hasDesignations = designationOptions.length > 0;
  const hasDepartments = departmentOptions.length > 0;

  // The footer pill: the last 3 picked (newest first), and who.
  const footerFaces = effective
    .slice(-3)
    .reverse()
    .map((id) => byId.get(id))
    .filter(Boolean);
  let footerLabel;
  let footerClear = null;
  if (isMulti) {
    footerLabel = effective.length ? (
      <>
        <span className="font-bold">{effective.length}</span> selected
      </>
    ) : (
      <span className="text-[#64748b]">No one selected</span>
    );
    if (effective.length) footerClear = { label: "Clear selection", onClick: clearPicks };
  } else {
    const one = effective[0];
    footerLabel = one === youId ? "You" : byId.get(one)?.name || "1 person";
    if (one !== youId) footerClear = { label: "Back to you", onClick: backToYou };
  }

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col">
      {/* Above the list (and the footer), so an open filter list lies
          over them. */}
      <div className="relative z-30 shrink-0 space-y-3 px-3 pb-2 pt-1">
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            scrollNamesToTop();
          }}
          placeholder="Search employees…"
          aria-label="Search employees"
          // 16 px text: a smaller one makes iPhone zoom in.
          className="h-11 text-base md:text-base"
        />

        {hasDesignations || hasDepartments ? (
          <div
            className={cn(
              "relative grid gap-2",
              hasDesignations && hasDepartments ? "grid-cols-2" : "grid-cols-1"
            )}
          >
            {hasDesignations ? (
              <FilterMenu
                name="designation"
                label="Designation"
                allLabel="All designations"
                value={designationFilter}
                options={designationOptions}
                onChange={(next) => {
                  setDesignationFilter(next);
                  scrollNamesToTop();
                }}
                openMenu={openMenu}
                setOpenMenu={setOpenMenu}
                touch
                counts={filterCounts?.designation ?? null}
              />
            ) : null}
            {hasDepartments ? (
              <FilterMenu
                name="department"
                label="Department"
                allLabel="All departments"
                value={departmentFilter}
                options={departmentOptions}
                onChange={(next) => {
                  setDepartmentFilter(next);
                  scrollNamesToTop();
                }}
                openMenu={openMenu}
                setOpenMenu={setOpenMenu}
                touch
                counts={filterCounts?.department ?? null}
                searchable
                searchLabel="Search departments"
              />
            ) : null}
          </div>
        ) : null}

        {/* The bar: how many people (or Select all) and Multi-select. */}
        <div
          className={cn(
            "flex h-[52px] items-center justify-between gap-2 rounded-[14px] border pl-3.5 pr-2 transition-colors duration-[240ms] motion-reduce:transition-none",
            SHEET_EASE,
            isMulti ? "border-[#d6e5f7] bg-[#eef4fc]" : "border-[#e2e8f0] bg-[#f8fafc]"
          )}
        >
          {isMulti ? (
            <button
              type="button"
              role="checkbox"
              aria-checked={
                inViewState === "all" ? true : inViewState === "some" ? "mixed" : false
              }
              disabled={inView === 0}
              onClick={toggleInView}
              className="-ml-1.5 flex h-11 min-w-0 items-center gap-3 rounded-[12px] px-1.5 text-[14.5px] font-semibold text-[#0f172a] transition-opacity duration-200 starting:opacity-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2] disabled:opacity-50 motion-reduce:transition-none"
            >
              <TickBox
                state={inViewState === "all" ? "on" : inViewState === "some" ? "mixed" : "off"}
              />
              <span className="truncate">
                Select all
                {narrowed ? (
                  <span className="ml-1 font-normal text-[#5b6b80]">({inView})</span>
                ) : null}
              </span>
            </button>
          ) : (
            <p className="flex min-w-0 items-center gap-2 text-[14.5px] text-[#334155] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none">
              <Users aria-hidden="true" className="size-[18px] shrink-0 text-[#64748b]" />
              <span className="truncate">
                {narrowed ? (
                  <>
                    <span className="font-bold text-[#0f172a]">{inView}</span> of {total} people
                  </>
                ) : (
                  <>
                    <span className="font-bold text-[#0f172a]">{total}</span> people
                  </>
                )}
              </span>
            </p>
          )}
          {canMulti ? <MultiSelectSwitch on={isMulti} onToggle={toggleMulti} /> : null}
        </div>
      </div>

      <EmployeeRowList
        users={orderedUsers}
        listRef={namesListRef}
        className="px-2 pb-2 pt-0.5"
        wrapClassName=""
        swipeIgnore="y"
        isAllChecked={false}
        checkedIdSet={effectiveSet}
        touch
        onTap={onRowTap}
        onKey={onRowKey}
        renderRow={(user) => (
          <SheetRow
            key={user.id}
            user={user}
            picked={effectiveSet.has(user.id)}
            isYou={user.id === youId}
            multi={isMulti}
            query={query}
            onTap={onRowTap}
            onKey={onRowKey}
          />
        )}
        emptyText={elbritRoleLoading ? "Loading employees…" : "No employees found"}
      />

      {/* The footer: who is picked, and View schedule. Clear of the
          phone's home bar. */}
      <div className="relative z-20 shrink-0 border-t border-[#eef2f6] bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <ClearedUndoToast
          offer={undoOffer}
          onUndo={undoClear}
          onTimeUp={() => setUndoOffer(null)}
        />

        {/* As many faces as leave the words whole (pillFaceRoom); below
            380 px a little less padding too. */}
        <div ref={footerRowRef} className="flex items-center gap-2 min-[380px]:gap-3">
          <div
            ref={pillRef}
            className={cn(
              "flex h-10 min-w-0 items-center gap-1.5 rounded-full bg-[#eef4fc] text-[14px] font-medium text-[#0f172a] shadow-[inset_0_0_0_1px_#d6e5f7] min-[380px]:gap-2",
              footerFaces.length ? "pl-[9px]" : "pl-4",
              footerClear ? "pr-1" : "pr-4"
            )}
          >
            <FaceStack
              users={footerFaces.slice(0, pillFaceRoom)}
              size={22}
              overlap={4}
              ringClassName="ring-[#eef4fc]"
            />
            <span ref={pillLabelRef} className="min-w-0 truncate">
              {footerLabel}
            </span>
            {footerClear ? (
              <button
                type="button"
                aria-label={footerClear.label}
                title={footerClear.label}
                onClick={footerClear.onClick}
                className="relative flex size-8 shrink-0 items-center justify-center rounded-full text-[#64748b] transition-colors duration-150 before:absolute before:-inset-1.5 before:content-[''] hover:bg-[#d6e5f7]/60 active:bg-[#d6e5f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2] motion-reduce:transition-none"
              >
                <X aria-hidden="true" strokeWidth={2.25} className="size-4" />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            disabled={!effective.length}
            onClick={viewSchedule}
            className="ml-auto h-11 shrink-0 rounded-[12px] bg-[#1465c2] px-4 text-[14px] min-[380px]:px-5 font-semibold text-white shadow-[0_6px_14px_-6px_rgba(20,101,194,0.55)] transition-colors duration-150 hover:bg-[#115bb0] active:bg-[#0f519d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2] focus-visible:ring-offset-2 disabled:bg-[#e2e8f0] disabled:text-[#94a3b8] disabled:shadow-none motion-reduce:transition-none"
          >
            View schedule
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   THE PHONE HEADER'S EYE CARD (the eye button's popover).

   Whose calendars are on the calendar now, each with a bin, plus Clear
   filter and "+ Add calendar". Unlike the Scheduler it changes the
   calendar at once, as the live app's card does: a bin takes that person
   off (the last one off: back to just you), Clear filter goes back to just
   you (not everyone), and each offers Undo in the calendar's own toast
   (offerCardUndo). "+ Add calendar" closes the card and opens the
   Scheduler. */

const calendarsWord = (count) => (count === 1 ? "1 calendar" : `${count} calendars`);

/* What the calendar shows, for the eye's badge and the card:
   ids            the calendar's list (empty = everyone, no filter)
   everyone       no filter
   everyoneCount  how many people everyone is (0 while loading)
   count          how many calendars are on it
   onlyYou        just your own */
export function useViewingSummary() {
  const { selectedUserId } = useCalendar();
  const visibleUsers = usePickerVisibleUsers();
  const youId = LOGGED_IN_USER.id;

  return useMemo(() => {
    const ids = Array.isArray(selectedUserId) ? selectedUserId : [];
    const everyone = ids.length === 0;
    const everyoneCount = visibleUsers.length;
    return {
      ids,
      everyone,
      everyoneCount,
      count: everyone ? everyoneCount : ids.length,
      onlyYou: everyone
        ? everyoneCount === 1 && visibleUsers[0].id === youId
        : ids.length === 1 && ids[0] === youId,
    };
  }, [selectedUserId, visibleUsers, youId]);
}

// "Viewing 4 calendars", "Viewing 1 calendar", "Viewing all 452
// calendars": the card's title and the eye's aria-label.
export function viewingTitle({ everyone, count }) {
  if (count === 0) return "Viewing all calendars";
  if (everyone && count > 1) return `Viewing all ${calendarsWord(count)}`;
  return `Viewing ${calendarsWord(count)}`;
}

/* A press on (or a focus move to) the calendar's Undo toast. The card
   does not take it as an "outside" tap, so it stays open and the person
   is seen coming back. details: Base UI's onOpenChange event details. */
export function isCalendarUndoEvent(details) {
  const event = details?.event;
  const node = event?.relatedTarget || event?.target;
  return typeof node?.closest === "function" && node.closest("[data-calendar-undo]") !== null;
}

// A removed row slides out over this long (not at all with reduced motion).
const VIEWER_ROW_OUT_MS = 200;

/* A row: 56 px, white, a thin border, 12 px corners; the app's face, the
   name (+ "(you)") over the email, and the red bin (40 px, round). Rows are
   6 px apart: each carries 6 px under it, so a row sliding out (its height
   to 0) takes its gap with it and nothing jumps at the end. */
const ViewerRow = memo(function ViewerRow({ user, isYou, leaving, canRemove, onRemove, onGone }) {
  const rowRef = useRef(null);

  useLayoutEffect(() => {
    if (!leaving) return undefined;
    const row = rowRef.current;
    if (!row?.animate) {
      onGone(user.id);
      return undefined;
    }
    const slide = row.animate(
      [
        { height: `${row.offsetHeight}px`, opacity: 1, transform: "translateX(0)" },
        { height: "0px", opacity: 0, transform: "translateX(24px)" },
      ],
      { duration: VIEWER_ROW_OUT_MS, easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" }
    );
    slide.onfinish = () => onGone(user.id);
    // Back before it had gone (Undo): it stays, as it was.
    return () => {
      slide.onfinish = null;
      slide.cancel();
    };
  }, [leaving, onGone, user.id]);

  const name = user.name || "this employee";
  const binLabel = isYou ? "Stop viewing your calendar" : `Stop viewing ${name}'s calendar`;

  return (
    <li
      ref={rowRef}
      data-viewer-row={user.id}
      inert={leaving || undefined}
      aria-hidden={leaving || undefined}
      className="overflow-hidden pb-1.5"
    >
      <div className="flex h-14 items-center gap-3 rounded-[12px] border border-[#e5e7eb] bg-white pl-3 pr-1.5">
        <PersonFace user={user} size={34} />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-baseline gap-1 text-[14px] font-medium leading-5 text-[#0f172a]">
            <span className="truncate">{name}</span>
            {isYou ? <span className="shrink-0 font-normal text-[#64748b]">(you)</span> : null}
          </p>
          {user.email ? (
            <p className="truncate text-[12px] leading-4 text-[#64748b]">{user.email}</p>
          ) : null}
        </div>
        <button
          type="button"
          data-viewer-bin=""
          disabled={!canRemove}
          aria-label={binLabel}
          title={binLabel}
          onClick={(event) => onRemove(user, event.currentTarget)}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#dc2626] transition-colors duration-150 hover:bg-[#fef2f2] active:bg-[#fef2f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc2626]/40 disabled:cursor-default disabled:text-[#cbd5e1] disabled:hover:bg-transparent disabled:active:bg-transparent motion-reduce:transition-none"
        >
          <Trash2 aria-hidden="true" className="size-[18px]" />
        </button>
      </div>
    </li>
  );
});

/* The card. The popover unmounts when it closes, so each opening starts
   afresh. */
export function PhoneViewerCard({ onAddCalendar }) {
  const { users = [], filterEventsBySelectedUser } = useCalendar();
  const viewing = useViewingSummary();
  const { ids, everyone, everyoneCount, onlyYou } = viewing;
  const youId = LOGGED_IN_USER.id;

  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  // Rows sliding out after a bin: id → person, drawn until their 200 ms
  // are up (the calendar has already let them go).
  const [leaving, setLeaving] = useState(() => new Map());
  const scrollRef = useRef(null);
  const addRef = useRef(null);
  // More rows below the ones in view: the soft white fade at the bottom.
  const [moreBelow, setMoreBelow] = useState(false);

  // You first, then A→Z; a row sliding out keeps its place.
  const rows = useMemo(() => {
    const shown = new Set(ids);
    const list = ids.map((id) => ({ user: usersById.get(id) ?? { id, name: id }, leaving: false }));
    leaving.forEach((user, id) => {
      if (!shown.has(id)) list.push({ user, leaving: true });
    });
    return list.sort((left, right) => {
      if (left.user.id === youId) return -1;
      if (right.user.id === youId) return 1;
      return NAME_COLLATOR.compare(left.user.name ?? "", right.user.name ?? "");
    });
  }, [ids, usersById, leaving, youId]);
  const hasRows = rows.length > 0;

  // The fade shows while there is more to scroll to.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;
    const check = () => {
      const more = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 1;
      setMoreBelow((current) => (current === more ? current : more));
    };
    check();
    scroller.addEventListener("scroll", check, { passive: true });
    let observer = null;
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(check);
      observer.observe(scroller);
      if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    }
    return () => {
      scroller.removeEventListener("scroll", check);
      observer?.disconnect();
    };
  }, [hasRows]);

  const rowGone = useCallback((id) => {
    setLeaving((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);

  /* THE BIN: that person off the calendar now; the last one off, back to
     just you. The card stays open, the row slides out, and the toast
     offers Undo back to the list from before. */
  const removePerson = (user, bin) => {
    if (!ids.includes(user.id) || leaving.has(user.id)) return;
    const before = ids;
    const rest = ids.filter((id) => id !== user.id);
    const next = rest.length ? rest : [youId];

    // The focus moves on first (to the next row's bin, else the one
    // before, else + Add calendar), so it never drops out of the card.
    const bins = [
      ...(scrollRef.current?.querySelectorAll("li:not([inert]) [data-viewer-bin]:not(:disabled)") ??
        []),
    ];
    const at = bins.indexOf(bin);
    const backToYou = next.length === 1 && next[0] === youId;
    const focusTo = backToYou ? addRef.current : bins[at + 1] ?? bins[at - 1] ?? addRef.current;
    focusTo?.focus();

    sendToCalendar(filterEventsBySelectedUser, next, everyoneCount);
    offerCardUndo({
      before,
      everyoneCount,
      words: {
        name: user.id === youId ? "Your calendar" : user.name || "1 employee",
        suffix: " removed",
      },
    });
    if (!prefersReducedMotion()) {
      setLeaving((current) => new Map(current).set(user.id, user));
    }
  };

  // CLEAR FILTER: back to just you (not everyone), with Undo.
  const clearFilter = () => {
    if (onlyYou) return;
    // The button is about to be disabled: the focus goes on first.
    addRef.current?.focus();
    sendToCalendar(filterEventsBySelectedUser, [youId], everyoneCount);
    offerCardUndo({
      before: everyone ? null : ids,
      everyoneCount,
      words: { text: "Back to your calendar" },
    });
  };

  // The rows get one function for good (they are memoized on it).
  const removeRef = useRef(removePerson);
  useEffect(() => {
    removeRef.current = removePerson;
  });
  const onRemove = useCallback((user, bin) => removeRef.current(user, bin), []);

  return (
    <div className="text-[#0f172a]">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-5 text-[#0f172a]">
            {viewingTitle(viewing)}
          </h2>
          <p className="mt-0.5 truncate text-[12px] leading-4 text-[#64748b]">
            {everyone ? "No employee filter applied" : "Selected employees shown below"}
          </p>
        </div>
        {/* 44 px tall to tap; the negative margins keep the top compact. */}
        <button
          type="button"
          onClick={clearFilter}
          disabled={onlyYou}
          className="-my-1 -mr-1 h-11 shrink-0 rounded-[10px] px-2.5 text-[13px] font-semibold text-[#1465c2] transition-colors duration-150 hover:bg-[#eef4fc] active:bg-[#eef4fc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2] disabled:cursor-default disabled:text-[#94a3b8] disabled:hover:bg-transparent disabled:active:bg-transparent motion-reduce:transition-none"
        >
          Clear filter
        </button>
      </div>

      {hasRows ? (
        <div className="relative mt-3">
          {/* At most half the screen, or about 5½ rows (5 × 62 + 28 px). */}
          <div
            ref={scrollRef}
            className={cn(
              "max-h-[min(50vh,338px)] overflow-y-auto overscroll-contain",
              SLIM_SCROLLBAR
            )}
          >
            <ul aria-label="Calendars on view">
              {rows.map(({ user, leaving: isLeaving }) => (
                <ViewerRow
                  key={user.id}
                  user={user}
                  isYou={user.id === youId}
                  leaving={isLeaving}
                  canRemove={!(user.id === youId && onlyYou)}
                  onRemove={onRemove}
                  onGone={rowGone}
                />
              ))}
            </ul>
          </div>
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-transparent transition-opacity duration-150 motion-reduce:transition-none",
              moreBelow ? "opacity-100" : "opacity-0"
            )}
          />
        </div>
      ) : null}

      {/* 12 px under the last row: its own 6 px and this 6 px. */}
      <button
        ref={addRef}
        type="button"
        onClick={onAddCalendar}
        className={cn(
          "flex h-11 w-full items-center justify-center gap-1.5 rounded-[12px] border border-[#d6e5f7] bg-white text-[14px] font-semibold text-[#1465c2] transition-colors duration-150 hover:bg-[#eef4fc] active:bg-[#eef4fc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1465c2] focus-visible:ring-offset-1 motion-reduce:transition-none",
          hasRows ? "mt-1.5" : "mt-3"
        )}
      >
        <Plus aria-hidden="true" strokeWidth={2.25} className="size-4" />
        Add calendar
      </button>
    </div>
  );
}
