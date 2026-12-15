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
import { Check, ChevronDown, Info, Loader2, Minus } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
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
   `touch` (the phone sheet) makes the box and every option 44 px tall. */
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
}) {
  const open = openMenu === name;
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const [placement, setPlacement] = useState({ up: false, maxHeight: MENU_MAX_HEIGHT });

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
      const wanted = Math.min(MENU_MAX_HEIGHT, (options.length + 1) * rowHeight + 10);
      const up = below < wanted && above > below;
      setPlacement({
        up,
        maxHeight: Math.max(96, Math.min(MENU_MAX_HEIGHT, up ? above : below)),
      });
    }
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
          value === "all" ? "text-muted-foreground" : "font-medium text-foreground"
        )}
      >
        <span className="min-w-0 truncate">{value === "all" ? allLabel : value}</span>
        <ChevronDown
          className={cn("size-4 shrink-0 opacity-50 transition-transform", open && "rotate-180")}
        />
      </button>

      {open ? (
        <div
          ref={listRef}
          role="listbox"
          aria-label={label}
          onKeyDown={onListKeyDown}
          style={{ maxHeight: placement.maxHeight }}
          className={cn(
            "absolute inset-x-0 z-50 overflow-y-auto overscroll-contain rounded-md border bg-popover p-1 text-popover-foreground shadow-lg",
            placement.up ? "bottom-full mb-1" : "top-full mt-1"
          )}
        >
          {["all", ...options].map((option) => {
            const selected = option === value;
            const text = option === "all" ? allLabel : option;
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
                  touch && "min-h-11 items-center py-2"
                )}
              >
                <span className="line-clamp-2 min-w-0 flex-1 break-words">{text}</span>
                {selected ? (
                  <Check className={touch ? "size-4 shrink-0" : "mt-0.5 size-4 shrink-0"} />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* "LOADING CALENDARS…" WHILE THE CALENDAR DRAWS A BIG SELECTION.

   The picker puts the note up just before it hands a big selection to the
   calendar (see flushSend), and the note goes away once the calendar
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

export function CalendarsLoadingNote() {
  const { selectedUserId } = useCalendar();
  const target = useSyncExternalStore(
    subscribeLoadingNote,
    readLoadingTarget,
    readNoLoadingTarget
  );

  // The calendar is given the very list the picker sent, so it holds it
  // (same array) once it has drawn it.
  useEffect(() => {
    if (target !== null && selectedUserId === target) setLoadingTarget(null);
  }, [selectedUserId, target]);

  if (target === null || typeof document === "undefined") return null;

  return createPortal(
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
    </div>,
    document.body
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
   view and works out where they go from it). */
const ROW_HEIGHT = 48;
const ROW_OVERSCAN = 6;
const ROW_VIEWPORT_GUESS = 480;

/* One person. Memoized: ticking a name redraws that row only. Its props are
   plain values and a handler the panel keeps the same from tick to tick.
   The whole row is the label of its check box, so a tap anywhere on it
   ticks or unticks that person. */
const EmployeeRow = memo(function EmployeeRow({ user, checked, isYou, onToggle }) {
  return (
    <label
      className={cn(
        "flex h-12 w-full cursor-pointer select-none items-center gap-2.5 rounded-md px-2 text-left transition-colors duration-150 motion-reduce:transition-none",
        // Ticked rows carry a very light tint of the primary colour.
        checked
          ? "bg-primary/5 hover:bg-primary/10 active:bg-primary/10"
          : "hover:bg-muted active:bg-muted",
        // Reached with the keyboard: a ring round the whole row.
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring"
      )}
    >
      {/* A native check box drawn like the calendar's Checkbox (same size,
          border, fill and tick). The Radix one measures its styles each
          time it appears, which added up while scrolling a long list. */}
      <span className="relative flex size-4 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggle(user.id)}
          className="peer size-4 shrink-0 cursor-pointer appearance-none rounded-sm border border-primary shadow transition-colors duration-150 checked:bg-primary focus-visible:outline-none motion-reduce:transition-none"
        />
        <Check
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden size-4 text-primary-foreground peer-checked:block"
        />
      </span>

      <RowAvatar user={user} />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium leading-5 text-foreground">
          {user.name}
          {isYou ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              (you)
            </span>
          ) : null}
        </p>
        {user.detail ? (
          <p
            className="truncate text-xs leading-4 text-muted-foreground"
            title={user.detail}
          >
            {user.detail}
          </p>
        ) : null}
      </div>
    </label>
  );
});

/* The scrolling names list. It draws only the rows in view plus a few
   above and below (ROW_OVERSCAN), not all of them: Vishnu sees 452 people,
   and drawing every row made the panel take ~1.5 s to open. A spacer as
   tall as all the rows keeps the scrollbar true. The visible window is
   worked out again on scroll (once per frame) and when the list resizes. */
function EmployeeRowList({
  users,
  listRef,
  className,
  isAllChecked,
  checkedIdSet,
  onToggle,
  emptyText,
}) {
  const [range, setRange] = useState({
    start: 0,
    end: Math.ceil(ROW_VIEWPORT_GUESS / ROW_HEIGHT) + ROW_OVERSCAN,
  });

  const measure = useCallback(() => {
    const element = listRef.current;
    if (!element) return;
    const top = element.scrollTop;
    const height = element.clientHeight || ROW_VIEWPORT_GUESS;
    const start = Math.max(0, Math.floor(top / ROW_HEIGHT) - ROW_OVERSCAN);
    const end = Math.ceil((top + height) / ROW_HEIGHT) + ROW_OVERSCAN;
    setRange((current) =>
      current.start === start && current.end === end ? current : { start, end }
    );
  }, [listRef]);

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

  return (
    <div
      ref={listRef}
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain border-t p-1",
        className
      )}
    >
      {users.length ? (
        <div className="relative" style={{ height: users.length * ROW_HEIGHT }}>
          <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
            {rows.map((user) => (
              <EmployeeRow
                key={user.id}
                user={user}
                checked={isAllChecked || checkedIdSet.has(user.id)}
                isYou={user.id === LOGGED_IN_USER.id}
                onToggle={onToggle}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="px-2 py-3 text-sm text-muted-foreground">{emptyText}</p>
      )}
    </div>
  );
}

const NAME_COLLATOR = new Intl.Collator(undefined, { sensitivity: "base" });
const EMPTY_ID_SET = new Set();
// Ticks are sent to the calendar this long after the last one.
const SEND_DELAY_MS = 300;
// From this many people on, the calendar takes long enough to draw that
// "Loading calendars…" goes up while it does.
const LOADING_NOTE_MIN_PEOPLE = 20;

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

/* mode:
   "popover" (default) — the desktop header's button and its panel.
   "inline"            — the panel on its own, always open.
   "sheet"             — the panel filling a phone sheet (the eye button's
                         bottom sheet, the Scheduler menu): 44 px targets,
                         Done calls onDone. "All" and "All departments" pick
                         every person in the list by name there. */
export function UserSelect({ mode = "popover", onDone }) {
  const {
    users = [],
    usersLoading,
    selectedUserId,
    filterEventsBySelectedUser,elbritRoleEdges,
    elbritRoleLoading,
  } = useCalendar();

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
  // Who goes on top of the list: the people selected when the panel opened
  // (or after Just me / All / a department). Ticking one name does not move
  // the rows under the pointer; the next opening sorts again.
  const [pinnedIds, setPinnedIds] = useState(null);
  // The scrolling names list, so Just me can take it back to the top.
  const namesListRef = useRef(null);
  const shouldForceSingleFallback = mode === "inline";
  const isSheet = mode === "sheet";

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
  const sendCountRef = useRef(0);
  const filterEventsRef = useRef(filterEventsBySelectedUser);
  // How many people "everyone" is, for the loading note.
  const everyoneCountRef = useRef(0);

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

    // Each send gets a number; a big send still waiting for its frame is
    // dropped if a newer one has gone out by then.
    sendCountRef.current += 1;
    const sendNumber = sendCountRef.current;

    const people = next.length === 0 ? everyoneCountRef.current : next.length;
    if (people < LOADING_NOTE_MIN_PEOPLE) {
      if (readLoadingTarget() !== null) setLoadingTarget(null);
      filterEventsRef.current(next);
      return;
    }

    // Big: "Loading calendars…" first, then the calendar, once the note is
    // on the screen (the frame after next; the timer covers a hidden tab,
    // where frames do not come).
    setLoadingTarget(next);
    let sent = false;
    const send = () => {
      if (sent || sendNumber !== sendCountRef.current) return;
      sent = true;
      filterEventsRef.current(next);
    };
    requestAnimationFrame(() => setTimeout(send, 0));
    setTimeout(send, 250);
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

  // 🔒 Trigger shows only first 4
  // const visibleUsers = users.slice(0, 4);
  const visibleUsers = useMemo(() => {

    if (usersLoading || elbritRoleLoading) return [];

    // Admin / IT / GM / CEO see everyone's Other Work, so they can pick anyone.
    if (seesAllOtherWork(users)) return users;

    const allowedEmployeeIds =
      resolveVisibleEmployeeIds(elbritRoleEdges, users);


    return users.filter(u => allowedEmployeeIds.includes(u.id));
  }, [
    users,
    usersLoading,
    elbritRoleEdges,
    elbritRoleLoading,
  ]);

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

  useEffect(() => {
    everyoneCountRef.current = allVisibleIds.length;
  }, [allVisibleIds]);

  // "Everyone" for the All box and "All departments". The desktop sends an
  // empty list (no filter). The phone sheet names every person in the list
  // instead; with nobody in the list it falls back to you.
  const everyoneSelection = () => {
    if (!isSheet) return null;
    return allVisibleIds.length ? allVisibleIds : [LOGGED_IN_USER.id];
  };

  const designationOptions = useMemo(() => {
    return [...new Set(enrichedVisibleUsers.map((user) => user.role).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
  }, [enrichedVisibleUsers]);

  const departmentOptions = useMemo(() => {
    return [...new Set(enrichedVisibleUsers.map((user) => user.department).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
  }, [enrichedVisibleUsers]);

  // Picking a department drives the calendar, not just the list: select a
  // department → show that whole team's events (auto-select all its employees).
  // "All departments" clears back to everyone (or self, in single-select mode).
  const handleDepartmentChange = (dept) => {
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

  // A row's tick. The same function from tick to tick (rows are memoized
  // on it); it reads the latest selection from selectionRef. Unticking the
  // last person (you included) leaves nobody ticked.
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

      commitSelection(next);
    },
    [allVisibleIds, commitSelection]
  );

  // Everyone ticked → nobody (Done waits until someone is picked).
  // Some or nobody → everyone.
  const toggleAllRows = () => {
    const next = allState === "all" ? [] : everyoneSelection();
    setPinnedIds(new Set(next ?? []));
    commitSelection(next);
  };

  // Just me: only you ticked, the search and filters reset, and the list
  // back at the top, where "you" is.
  const selectJustMe = () => {
    const next = [LOGGED_IN_USER.id];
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
    if (next) {
      setPinnedIds(new Set(selectionRef.current ?? []));
      return;
    }
    // Closed with nobody ticked (a click outside, Esc): back to what the
    // calendar shows. Otherwise a change still waiting goes to it now.
    if (isNobody(selectionRef.current)) resetToCalendar();
    else flushSend();
  };

  // Done in the phone sheet: a change still waiting goes to the calendar
  // now, then the sheet closes.
  const finishSheet = () => {
    setOpenMenu(null);
    flushSend();
    onDone?.();
  };

  const hasDesignations = designationOptions.length > 0;
  const hasDepartments = departmentOptions.length > 0;

  // Both footer buttons: the same height, 44 px on the phone.
  const footerButtonClass = (touch) =>
    cn(
      "text-sm motion-reduce:transition-none",
      touch ? "h-11 min-w-24 px-5" : "h-9 min-w-20 px-4"
    );

  // Search, filters, the list and Just me / Done: the same panel in the
  // popover, the inline mode and the phone sheet. `touch` (the sheet) makes
  // every control a 44 px finger target; only the names list scrolls.
  const renderPanel = ({ onDone: onPanelDone, listClassName, touch = false } = {}) => (
    <>
      <div
        className={cn(
          "relative z-20 shrink-0 space-y-2 p-2 pb-1.5",
          touch && "px-3 pb-1 pt-1"
        )}
      >
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            scrollNamesToTop();
          }}
          placeholder="Search employees…"
          aria-label="Search employees"
          // 16 px text on the phone: a smaller one makes iPhone zoom in.
          className={touch ? "h-11 text-base md:text-base" : "h-9"}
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
                touch={touch}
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
                touch={touch}
              />
            ) : null}
          </div>
        ) : null}

        <p
          className={cn(
            "px-1 text-xs leading-4 text-muted-foreground",
            touch && "text-[13px] leading-5"
          )}
        >
          Tap names to add or remove
        </p>

        <div
          className={cn(
            "flex min-h-7 items-center justify-between gap-2 px-1",
            touch && "min-h-11"
          )}
        >
          {shouldShowAllOption ? (
            <label
              className={cn(
                "flex cursor-pointer select-none items-center gap-2.5 text-sm font-medium",
                touch && "min-h-11 pr-6"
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
        onToggle={toggleRow}
        emptyText={elbritRoleLoading ? "Loading employees…" : "No employees found"}
      />

      <div
        className={cn(
          "shrink-0 border-t p-2",
          // Clear of the phone's home bar.
          touch && "px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        )}
      >
        {/* Read out when it appears; the calendar keeps what it shows. */}
        <div aria-live="polite">
          {nobodySelected ? (
            <p
              className={cn(
                "flex items-center gap-1.5 px-1 pb-2 text-xs font-medium leading-4 text-foreground",
                touch && "text-[13px] leading-5"
              )}
            >
              <Info aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
              Pick at least one person
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(footerButtonClass(touch), "active:bg-accent")}
            disabled={isJustMe}
            onClick={selectJustMe}
          >
            Just me
          </Button>
          {onPanelDone ? (
            <Button
              type="button"
              size="sm"
              className={cn(footerButtonClass(touch), "active:bg-primary/80")}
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
    if (isSheet) {
      return <p className="px-4 py-6 text-sm text-muted-foreground">Loading employees…</p>;
    }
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

  // The phone sheet: the panel fills the sheet, and only the names scroll.
  if (isSheet) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col">
        {renderPanel({ onDone: finishSheet, touch: true })}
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

  return (
    <Popover open={panelOpen} onOpenChange={handlePanelOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Choose whose calendars to view"
          className="inline-flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-white px-2.5 text-sm shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <span className="flex min-w-0 items-center gap-2">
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
          instead of being cut off; the list inside scrolls on its own. */}
      <PopoverContent
        side="bottom"
        align="start"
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
