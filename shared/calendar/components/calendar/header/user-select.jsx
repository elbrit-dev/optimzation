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
import { Check, ChevronDown, Minus, Plus, Trash2 } from "lucide-react";
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
      className="peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground"
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        {state === "some" ? <Minus className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

const MENU_MAX_HEIGHT = 288;
const MENU_ROW_HEIGHT = 32;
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
   press, Esc, or Tab away closes it; Esc closes only it, not the panel. */
function FilterMenu({ name, label, allLabel, value, options, onChange, openMenu, setOpenMenu }) {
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
      const wanted = Math.min(MENU_MAX_HEIGHT, (options.length + 1) * MENU_ROW_HEIGHT + 10);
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
                className="flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm leading-5 outline-none hover:bg-accent focus:bg-accent"
              >
                <span className="line-clamp-2 min-w-0 flex-1 break-words">{text}</span>
                {selected ? <Check className="mt-0.5 size-4 shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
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
   view and works out where they go from it). */
const ROW_HEIGHT = 48;
const ROW_OVERSCAN = 6;
const ROW_VIEWPORT_GUESS = 480;

/* One person. Memoized: ticking a name redraws that row only. Its props are
   plain values and handlers the panel keeps the same from tick to tick. */
const EmployeeRow = memo(function EmployeeRow({
  user,
  checked,
  isYou,
  showOnly,
  onToggle,
  onOnly,
}) {
  return (
    <label className="group flex h-12 w-full cursor-pointer select-none items-center gap-2.5 rounded-md px-2 text-left transition hover:bg-muted">
      {/* A native check box drawn like the calendar's Checkbox (same size,
          border, fill and tick). The Radix one measures its styles each
          time it appears, which added up while scrolling a long list. */}
      <span className="relative flex size-4 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggle(user.id)}
          className="peer size-4 shrink-0 cursor-pointer appearance-none rounded-sm border border-primary shadow checked:bg-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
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

      {/* "Only": just this person. Shown on hover (or keyboard focus);
          always shown where there is no hover (touch screens). A button
          inside the label does not tick the row's checkbox. */}
      {showOnly ? (
        <button
          type="button"
          aria-label={`Show only ${user.name}`}
          title={`Show only ${user.name}`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onOnly(user.id);
          }}
          className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-primary opacity-0 transition-opacity hover:bg-accent hover:underline focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          Only
        </button>
      ) : null}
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
  soleSelectedId,
  onToggle,
  onOnly,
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
                showOnly={user.id !== soleSelectedId}
                onToggle={onToggle}
                onOnly={onOnly}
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

export function UserSelect({ mode = "popover", onAddCalendar }) {
  const {
    users = [],
    usersLoading,
    selectedUserId,
    filterEventsBySelectedUser,elbritRoleEdges,
    elbritRoleLoading,
  } = useCalendar();

  // UI-only checkbox state
  const [checkedIds, setCheckedIds] = useState([]);
  const [search, setSearch] = useState("");
  const [designationFilter, setDesignationFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  // Which filter list is open ("designation" | "department" | null): one at a time.
  const [openMenu, setOpenMenu] = useState(null);
  const [panelOpen, setPanelOpen] = useState(false);
  // Who goes on top of the list: the people selected when the panel opened
  // (or after Clear / All / a department). Ticking one name does not move
  // the rows under the pointer; the next opening sorts again.
  const [pinnedIds, setPinnedIds] = useState(null);
  // The scrolling names list, so Clear can take it back to the top.
  const namesListRef = useRef(null);
  const shouldForceSingleFallback = mode === "inline";

  /* A TICK SHOWS AT ONCE; THE CALENDAR FOLLOWS LATER.

     checkedIds is the panel's own copy of the selection. A change is drawn
     in the panel straight away and handed to the calendar
     (filterEventsBySelectedUser) SEND_DELAY_MS after the last change, as a
     low-priority update (startTransition): five quick ticks reload the
     calendar once, and the panel stays responsive while it redraws.
     Closing the panel sends a waiting change at once.

     selectionRef is the latest selection, read by the handlers so they can
     stay the same function from tick to tick (the rows are memoized on
     them). It is written only in handlers and effects, never during render.
     The old toggleUser called filterEventsBySelectedUser INSIDE a setState
     updater, i.e. while React was rendering this component, which is what
     raised "Cannot update a component (CalendarProvider) while rendering a
     different component (UserSelect)". */
  const selectionRef = useRef([]);
  const pendingSendRef = useRef(null);
  const sendTimerRef = useRef(null);
  const filterEventsRef = useRef(filterEventsBySelectedUser);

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
    startTransition(() => {
      filterEventsRef.current(next);
    });
  }, []);

  const commitSelection = useCallback(
    (next, { now = false } = {}) => {
      selectionRef.current = next;
      setCheckedIds(next);
      pendingSendRef.current = next;
      if (sendTimerRef.current !== null) clearTimeout(sendTimerRef.current);
      sendTimerRef.current = null;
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

    if (!Array.isArray(selectedUserId) || selectedUserId.length === 0) {
      if (shouldForceSingleFallback) {
        filterEventsBySelectedUser([LOGGED_IN_USER.id]);
      }
      selectionRef.current = [];
      setCheckedIds([]);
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

  const isAllChecked = checkedIds.length === 0;

  // The phone's viewer ("Clear filter" and its bin buttons): sent at once.
  const toggleAll = () => {
    const next = selectionRef.current.length === 0 ? [LOGGED_IN_USER.id] : [];
    commitSelection(next, { now: true });
  };

  const toggleUser = (id) => {
    const prev = selectionRef.current;
    let next = prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id];
    if (next.length === 0) next = [LOGGED_IN_USER.id];
    commitSelection(next, { now: true });
  };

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
      const next = shouldForceSingleFallback ? [LOGGED_IN_USER.id] : [];
      setPinnedIds(new Set(next));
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

  const checkedIdSet = useMemo(() => new Set(checkedIds), [checkedIds]);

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
    if (!checkedIds.length) return [];

    return enrichedVisibleUsers.filter((user) => checkedIdSet.has(user.id));
  }, [checkedIdSet, checkedIds.length, enrichedVisibleUsers]);
  const shouldShowAllOption = enrichedVisibleUsers.length > 1;

  const effectiveViewedCount = checkedIds.length || enrichedVisibleUsers.length;
  const isViewerMode = mode === "mobile-viewer";

  const visibleCount = enrichedVisibleUsers.length;
  const selectedCount = isAllChecked ? visibleCount : checkedIds.length;
  // No filter (empty selection) means everyone is in view: every row shows
  // ticked, and the All box with them.
  const selectedVisibleCount = isAllChecked ? visibleCount : selectedUsers.length;
  const allState =
    isAllChecked || (visibleCount > 0 && selectedVisibleCount === visibleCount)
      ? "all"
      : selectedVisibleCount > 0
      ? "some"
      : "none";

  // A row's tick. The same function from tick to tick (rows are memoized
  // on it); it reads the latest selection from selectionRef.
  const toggleRow = useCallback(
    (id) => {
      const prev = selectionRef.current;
      let next;

      if (prev.length === 0) {
        // Everyone is in view and every row shows ticked, so unticking one
        // keeps all the others.
        next = allVisibleIds.filter((v) => v !== id);
      } else if (prev.includes(id)) {
        next = prev.filter((v) => v !== id);
      } else {
        next = [...prev, id];
      }

      if (next.length === 0) next = [LOGGED_IN_USER.id];
      commitSelection(next);
    },
    [allVisibleIds, commitSelection]
  );

  // "Only" on a row: just that person. The rows stay where they are.
  const selectOnly = useCallback(
    (id) => {
      commitSelection([id]);
    },
    [commitSelection]
  );

  // All ticked → back to just you (the same fallback as unticking the last
  // name). Dash or empty → everyone.
  const toggleAllRows = () => {
    const next = allState === "all" ? [LOGGED_IN_USER.id] : [];
    setPinnedIds(new Set(next));
    commitSelection(next);
  };

  // Clear: untick everyone (you stay, as the fallback) and reset the filters.
  const clearSelection = () => {
    const next = [LOGGED_IN_USER.id];
    setSearch("");
    setDesignationFilter("all");
    setDepartmentFilter("all");
    setOpenMenu(null);
    setPinnedIds(new Set(next));
    commitSelection(next);
    // Back to the top of the names, where "you" now is.
    scrollNamesToTop();
  };

  const canClear =
    search !== "" ||
    designationFilter !== "all" ||
    departmentFilter !== "all" ||
    !(checkedIds.length === 1 && checkedIds[0] === LOGGED_IN_USER.id);

  const handlePanelOpenChange = (next) => {
    setPanelOpen(next);
    setOpenMenu(null);
    if (next) setPinnedIds(new Set(selectionRef.current));
    // Done / a click outside: a change still waiting goes to the calendar now.
    else flushSend();
  };

  const hasDesignations = designationOptions.length > 0;
  const hasDepartments = departmentOptions.length > 0;

  // Search, filters, the list and Clear / Done: the same in the popover and
  // in the inline (non-popover) mode.
  const renderPanel = ({ onDone, listClassName } = {}) => (
    <>
      <div className="relative z-20 shrink-0 space-y-2 p-2 pb-1.5">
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

        <div className="flex min-h-7 items-center justify-between gap-2 px-1">
          {shouldShowAllOption ? (
            <label className="flex cursor-pointer select-none items-center gap-2.5 text-sm font-medium">
              <AllCheckbox state={allState} onToggle={toggleAllRows} />
              All
            </label>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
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
        soleSelectedId={checkedIds.length === 1 ? checkedIds[0] : null}
        onToggle={toggleRow}
        onOnly={selectOnly}
        emptyText={elbritRoleLoading ? "Loading employees…" : "No employees found"}
      />

      <div className="flex shrink-0 items-center justify-between gap-2 border-t p-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!canClear}
          onClick={clearSelection}
        >
          Clear
        </Button>
        {onDone ? (
          <Button type="button" size="sm" onClick={onDone}>
            Done
          </Button>
        ) : null}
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

  if (isViewerMode) {
    return (
      <div className="w-full rounded-lg bg-background">
        <div className="flex items-start justify-between gap-3 px-2 pb-2 pt-1">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              Viewing {effectiveViewedCount} {effectiveViewedCount === 1 ? "calendar" : "calendars"}
            </p>
            <p className="text-xs text-muted-foreground">
              {checkedIds.length
                ? "Selected employees shown below"
                : "No employee filter applied"}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
            disabled={checkedIds.length === 0}
            onClick={toggleAll}
          >
            Clear filter
          </Button>
        </div>

        {selectedUsers.length > 0 && (
          <div className="space-y-1 px-2 pb-2">
            {selectedUsers.map((user) => (
              <div
                key={user.id}
                className="flex items-center gap-3 rounded-md border px-2 py-2"
              >
                <Avatar className="size-7 shrink-0">
                  <AvatarImage
                    src={user.picturePath ?? undefined}
                    alt={user.name}
                  />
                  <AvatarFallback
                    className={cn(
                      "text-xs font-semibold text-white",
                      getAvatarColorBySeed(user.name || user.id)
                    )}
                  >
                    {getFirstLetters(user.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {user.name}
                    {user.id === LOGGED_IN_USER.id ? (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        (you)
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {user.email}
                  </p>
                </div>

                {/* Every row can be dropped, your own included — looking at a
                    colleague's calendar should not force yours to stay in the
                    view. Removing the last one falls back to your own calendar
                    rather than an empty screen. */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 text-red-600 hover:bg-red-50 hover:text-red-700"
                  aria-label={`Stop viewing ${user.name}'s calendar`}
                  title={`Stop viewing ${user.name}'s calendar`}
                  onClick={() => toggleUser(user.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Adding hands off to the scheduler sheet, which is the one place
            people are picked — no second, smaller picker to keep in step. */}
        {onAddCalendar ? (
          <div className="px-2 pb-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-full justify-center text-xs"
              onClick={onAddCalendar}
            >
              <Plus className="size-4" />
              Add calendar
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  // Button: at most 3 faces, "+N" for the rest, and a count in words.
  const triggerUsers = (isAllChecked ? enrichedVisibleUsers : selectedUsers).slice(0, 3);
  const extraCount = Math.max(0, selectedCount - triggerUsers.length);
  const triggerLabel = isAllChecked
    ? "All employees"
    : checkedIds.length === 1
    ? selectedUsers[0]?.name ?? "1 employee"
    : `${checkedIds.length} employees`;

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
