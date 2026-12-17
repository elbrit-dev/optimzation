"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DESKTOP_ONLY, PhoneBack } from "@calendar/components/calendar/meeting/sheet-chrome";
import { format, isBefore, isToday, startOfDay } from "date-fns";
import { Check, UserPlus } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { Modal, ModalContent, ModalTitle } from "@calendar/components/ui/responsive-modal";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { resolveLoggedInRoleId } from "@calendar/lib/employeeHeirachy";
import { buildLastVisitByDoctor } from "@calendar/lib/calendar/doctorVisitHistory";
import {
  ALL_ID,
  AWAY_KINDS,
  PLAN_MODES,
  awayToday,
  buildDoctorCards,
  DEFAULT_SORT,
  NO_FILTERS,
  SORTS,
  STATS_SORTS,
  buildTeam,
  cardsForMode,
  countByMode,
  dayVisits,
  doctorSeatsUnder,
  filterCount,
  matchesFilters,
  sorter,
} from "@calendar/lib/calendar/doctorPlan";
import { useSeatDoctors } from "./useSeatDoctors";
import { useCardStats } from "./useCardStats";
import { FilterBar, FilterPanel } from "./doctor-plan-filters";
import {
  AwayStrip,
  CardSkeleton,
  Crumbs,
  DoctorCard,
  DoneToast,
  HIDE_SCROLL,
  ModeSwitch,
  RailItem,
  SelectionBar,
  statusChip,
} from "./doctor-plan-parts";
import { PlanMap, ViewSwitch } from "./doctor-plan-map";
import { useDayLeaves } from "./useDayLeaves";
import { useDragSelect } from "./useDragSelect";
import { addToPlan, isOnVisit, joinVisits, leaveVisits, removeFromPlan } from "./planActions";
import { FIXED_TAGS, customKey, useDoctorTags } from "./doctorTags";
import { TagBar, TagManager } from "./doctor-plan-tags";

/* Doctor visits -- the Team plan sheet (Planner, step 1 of the Dec 2026
   reference). Opened from the "+" bar's Doctor visit entry.

   Left: the people rail -- the team list you are in, then the people who
   report into it; a manager drills down, a BE picks their own doctors. Under
   it, the To plan / Planned / Visited switch. Right: that person's or team's
   doctors for the day. The breadcrumbs and the top strip fold away as the
   list scrolls down, as in the reference, and come back on the way up.

   Phone: a bottom sheet over the calendar. Desktop: a centred popup. */


const SHEET_CLASS =
  "flex flex-col overflow-hidden p-0 pb-0 after:hidden data-[edge=bottom]:h-dvh! data-[edge=bottom]:max-h-dvh! data-[edge=center]:w-[760px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(860px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";

// Cards are drawn a page at a time as the list scrolls: an SM's team runs to
// thousands of doctors, and drawing them all at once stalls a phone.
const PAGE = 40;
// Up to this many doctors, every card's figures are read so the list can be
// put in "most urgent first" order; above it only the cards on screen are.
const URGENCY_MAX = 1000;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const titleCaseHq = (hq) => String(hq ?? "").replace(/^HQ-/i, "HQ ");

const MODE_BADGE = { need: "#dc2626", plan: "#1a4fd6", done: "#15803d" };
// The marks each list offers as tags (rail, filter), as in the reference.
const MODE_MARKS = { need: ["urgent", "asked"], plan: ["join", "added"], done: ["join", "added"] };
const MODE_WORDS = {
  need: (n) => `${plural(n, "doctor")} not planned`,
  plan: (n) => `${plural(n, "visit")} planned today`,
  done: (n) => `${n} visited today`,
};

function ActionButton({ primary, disabled, aria, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={aria}
      className={cn(
        "flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[14px] font-semibold leading-5 disabled:opacity-45",
        primary ? "bg-[#1a4fd6] text-white" : "border border-[#9aa3b5] bg-white text-[#1b2559]"
      )}
    >
      {children}
    </button>
  );
}

export default function DoctorPlanSheet({ open, onOpenChange, date, newVisit }) {
  const { users, elbritRoleEdges, allEvents, addEvent, updateEvent, removeEvent, refreshEvents } = useCalendar();
  const day = useMemo(() => date ?? new Date(), [date]);

  const viewerRoleId = useMemo(() => resolveLoggedInRoleId(users), [users]);
  const team = useMemo(
    () => buildTeam(elbritRoleEdges ?? [], users ?? [], viewerRoleId),
    [elbritRoleEdges, users, viewerRoleId]
  );

  // Where you are: the seats picked down from the root, as in the reference's
  // tpPath. A path that no longer fits the tree (the team reloaded) is cut at
  // the first seat that does not belong.
  const [rawPath, setPath] = useState([]);
  const path = useMemo(() => {
    const ok = [];
    for (const id of rawPath) {
      const parent = ok.length ? ok[ok.length - 1] : team.rootId;
      if (!team.nodes.get(parent)?.kids.includes(id)) break;
      ok.push(id);
    }
    return ok;
  }, [rawPath, team]);
  const curId = path.length ? path[path.length - 1] : team.rootId;
  const cur = team.nodes.get(curId);
  // A BE has no one under them, so the rail stays on the team they sit in.
  const listId = cur && !cur.kids.length && path.length ? (path[path.length - 2] ?? team.rootId) : curId;

  const [mode, setMode] = useState("need");
  const [picked, setPicked] = useState({});
  const [topHidden, setTopHidden] = useState(false);
  const [drawn, setDrawn] = useState(PAGE);
  // Filters and sort stay as you move through the team, as in the reference.
  const [fil, setFil] = useState(NO_FILTERS);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [panel, setPanel] = useState(null); // the panel's open group, or null
  // "Ask to plan" only marks (no ERP write): doctor card keys asked, per day.
  const [asked, setAsked] = useState(() => new Set());
  const [busy, setBusy] = useState(null); // what is being written, for the bar
  const [done, setDone] = useState(null); // { text, undo? } after an action
  // Step 5: tags. `chosen` are the tags picked in the bar to add; `sideTag`
  // narrows one BE's list to a tag from the rail.
  const tags = useDoctorTags(open);
  // a tag ERP refused (or no Doctor Tag table): said where the actions report
  useEffect(() => {
    if (tags.problem) setDone({ text: tags.problem });
  }, [tags.problem]);
  const [chosen, setChosen] = useState(() => new Set());
  const [tagSheet, setTagSheet] = useState(false);
  const [sideTag, setSideTag] = useState(null); // { be, tag }
  const [barH, setBarH] = useState(0);
  // Step 6: List or Map, the doctor whose pin card is open, the away strip.
  const [view, setView] = useState("list");
  const [pinKey, setPinKey] = useState(null);
  const [awayOpen, setAwayOpen] = useState(false);
  const lastTop = useRef(0);
  const [listEl, setListEl] = useState(null);

  // A new day or a fresh open starts on the whole team, nothing ticked.
  useEffect(() => {
    if (!open) return;
    setPath([]);
    setPicked({});
    setTopHidden(false);
    setFil(NO_FILTERS);
    setSort(DEFAULT_SORT);
    setPanel(null);
    setChosen(new Set());
    setTagSheet(false);
    setSideTag(null);
    setView("list");
    setPinKey(null);
    setAwayOpen(false);
  }, [open, day]);

  // Doctors for every seat under the rail's list, so the rail's counts are
  // real for each person shown, not only the one picked.
  const allListSeats = useMemo(() => (open ? doctorSeatsUnder(team, listId) : []), [open, team, listId]);
  // Even "All teams" (every seat in the company) is read: useSeatDoctors
  // asks for eighty seats a request, and cards are drawn a page at a time.
  const listSeats = useMemo(
    () => allListSeats.map((id) => ({ id, hq: team.nodes.get(id).hq })),
    [allListSeats, team]
  );
  const { doctorsBySeat, loaded, total, failed } = useSeatDoctors(listSeats);
  const loading = loaded < total;

  const visits = useMemo(() => dayVisits(allEvents ?? [], day, users ?? []), [allEvents, day, users]);
  const lastVisitByDoctor = useMemo(() => buildLastVisitByDoctor(allEvents ?? []), [allEvents]);

  const listCards = useMemo(
    () => buildDoctorCards(listSeats.map((s) => s.id), doctorsBySeat, visits),
    [listSeats, doctorsBySeat, visits]
  );
  const seatsOf = useCallback(
    (id) => new Set(doctorSeatsUnder(team, id).concat(id === ALL_ID ? [] : [id])),
    [team]
  );
  const curSeats = useMemo(() => seatsOf(curId), [seatsOf, curId]);
  const scopeCards = useMemo(() => listCards.filter((card) => curSeats.has(card.seat)), [listCards, curSeats]);
  const counts = useMemo(() => countByMode(scopeCards), [scopeCards]);
  const listed = useMemo(() => cardsForMode(scopeCards, mode, lastVisitByDoctor), [scopeCards, mode, lastVisitByDoctor]);

  // ROI, support and visits for the cards: all of them when the list is small
  // enough to sort by urgency, else the ones drawn so far.
  const sortable = listed.length <= URGENCY_MAX;
  // An open pin card wants its doctor's figures even when off the first pages.
  const wanted = useMemo(() => {
    if (sortable) return listed;
    const page = listed.slice(0, drawn);
    const pinned = pinKey && !page.some((card) => card.key === pinKey) ? listed.find((card) => card.key === pinKey) : null;
    return pinned ? [...page, pinned] : page;
  }, [sortable, listed, drawn, pinKey]);
  const { statsOf, pending } = useCardStats(loading ? [] : wanted, { team, users });
  const lastVisitOf = useCallback((card) => lastVisitByDoctor.get(card.doctorId), [lastVisitByDoctor]);

  /* ---------- tags ---------- */
  const dayKey = format(day, "yyyy-MM-dd");
  const askedKey = useCallback((card) => `${dayKey}:${card.key}`, [dayKey]);
  const { stored, info: tagInfo } = tags;
  // A card's tags: the ones stored for it, then what the sheet knows.
  const tagsOf = useCallback(
    (card) => {
      const keys = [...stored(card.key)];
      if (card.status === "need") {
        if (asked.has(askedKey(card))) keys.push("asked");
      } else if (card.event) {
        if (isOnVisit(card.event)) keys.push("join");
        if (String(card.event.ownerEmployeeId ?? "") === String(LOGGED_IN_USER.id ?? "-")) keys.push("added");
      }
      return keys;
    },
    [stored, asked, askedKey]
  );
  const tagKeys = useMemo(
    () => [...MODE_MARKS[mode], "pob", ...tags.custom.map((c) => customKey(c.label))],
    [mode, tags.custom]
  );
  const tagCtx = useMemo(() => ({ keys: tagKeys, tagsOf, info: tagInfo }), [tagKeys, tagsOf, tagInfo]);
  const taggedUrgent = useCallback((card) => stored(card.key).includes("urgent"), [stored]);

  /* ---------- not in field today ---------- */
  const leaveIds = useMemo(
    () => allListSeats.map((id) => team.nodes.get(id)?.person?.id).filter((id) => id != null),
    [allListSeats, team]
  );
  const leaves = useDayLeaves(leaveIds, dayKey, open);
  const away = useMemo(
    () =>
      loading
        ? []
        : awayToday({
            team,
            seats: allListSeats,
            visits,
            leaves,
            allEvents: allEvents ?? [],
            day,
            users: users ?? [],
            doctorsBySeat,
            isToday: isToday(day),
          }),
    [loading, team, allListSeats, visits, leaves, allEvents, day, users, doctorsBySeat]
  );
  const awayBySeat = useMemo(() => new Map(away.map((who) => [who.seat, who])), [away]);
  const awayHere = useMemo(
    () =>
      away
        .filter((who) => curSeats.has(who.seat))
        .map((who) => {
          const node = team.nodes.get(who.seat);
          return {
            ...who,
            av: node.av,
            avBg: node.avBg,
            avFg: node.avFg,
            name: node.label,
            sub: [node.code, titleCaseHq(node.hq)].filter(Boolean).join(" · "),
          };
        }),
    [away, curSeats, team]
  );
  const awaySummary = AWAY_KINDS.map((kind) => [awayHere.filter((who) => who.kind === kind.key).length, kind.sum])
    .filter(([n]) => n)
    .map(([n, sum]) => `${n} ${sum}`)
    .join(" · ");

  // One BE picked: the rail turns into that BE's doctors by tag.
  const isBe = !!cur && !cur.kids.length && path.length > 0;
  const railTag = isBe && sideTag?.be === curId ? sideTag.tag : "";
  const sideOk = useCallback(
    (card) => {
      if (!railTag) return true;
      const keys = tagsOf(card);
      return railTag === "none" ? !keys.some((k) => k !== "added") : keys.includes(railTag);
    },
    [railTag, tagsOf]
  );

  // A sort on the figures waits for them; until then (or when the list is too
  // big to read them all) the list keeps its own order. "Most urgent" is the
  // To plan order -- planned and visited lists keep theirs (by name, by time).
  const statsWait = STATS_SORTS.has(sort) && (!sortable || pending);
  const filtered = useMemo(
    () => listed.filter((card) => matchesFilters(card, fil, statsOf, tagsOf)),
    [listed, fil, statsOf, tagsOf]
  );
  const shown = useMemo(() => {
    const kept = filtered.filter(sideOk);
    if (statsWait || (sort === DEFAULT_SORT && mode !== "need")) return kept;
    return kept.sort(sorter(sort, statsOf, lastVisitOf, taggedUrgent));
  }, [filtered, sideOk, statsOf, statsWait, sort, mode, lastVisitOf, taggedUrgent]);
  // A new list starts at its first page.
  useEffect(() => setDrawn(PAGE), [curId, mode, open, fil, sort, railTag]);

  const filtersOn = filterCount(fil) > 0;
  const applyFilters = (nextFil, nextSort) => {
    setFil(nextFil);
    setSort(nextSort);
    setPicked({});
    setPanel(null);
  };
  const dropFilter = (group, value) => {
    if (group === "sort") setSort(DEFAULT_SORT);
    else setFil((now) => ({ ...now, [group]: now[group].filter((v) => v !== value) }));
    setPicked({});
  };
  const clearFilters = () => applyFilters(NO_FILTERS, DEFAULT_SORT);
  // Escape (or the backdrop) closes the tag sheet or filter panel first.
  const changeOpen = (next) => {
    if (!next && tagSheet) setTagSheet(false);
    else if (!next && panel) setPanel(null);
    else onOpenChange(next);
  };

  const beFirst = useCallback((seat) => team.nodes.get(seat)?.first ?? seat, [team]);
  const pastDay = isBefore(startOfDay(day), startOfDay(new Date()));

  /* ---------- rail ---------- */
  const rail = useMemo(() => {
    if (isBe) {
      // The reference's tpTagSide: all of the BE's doctors, then by tag.
      // "Added by you" is not a tag of the doctor, so "No tag" ignores it.
      const count = (key) => {
        if (!key) return filtered.length;
        if (key === "none") return filtered.filter((card) => !tagsOf(card).some((k) => k !== "added")).length;
        return filtered.filter((card) => tagsOf(card).includes(key)).length;
      };
      const entries = [
        { tagKey: "", label: "All doctors", av: "All", avBg: "#eaf0ff" },
        ...tagKeys.map((key) => ({ tagKey: key, label: tagInfo(key)?.label ?? key, avBg: tagInfo(key)?.bg })),
        { tagKey: "none", label: "No tag", avBg: "#f5f6f8" },
      ];
      return entries.map((item) => {
        const n = count(item.tagKey);
        const on = railTag === item.tagKey;
        return {
          ...item,
          id: `tag:${item.tagKey}`,
          isTag: true,
          tag: !!item.tagKey,
          avFg: "#1b2559",
          role: plural(n, "doctor"),
          n: 0,
          on,
          fade: n || !item.tagKey ? 1 : 0.5,
          aria: `${item.label}, ${plural(n, "doctor")}${on ? ", showing now" : ""}`,
        };
      });
    }
    const list = team.nodes.get(listId);
    if (!list) return [];
    const countIn = (id) => {
      const seats = seatsOf(id);
      return listCards.filter((card) => card.status === mode && seats.has(card.seat)).length;
    };
    const head = {
      id: listId,
      all: true,
      label: listId === ALL_ID ? "All teams" : list.kids.length ? `${list.first}’s team` : list.first,
      role: listId === ALL_ID ? plural(doctorSeatsUnder(team, ALL_ID).length, "seat") : list.kids.length ? "Everyone" : list.code,
      av: list.kids.length ? "All" : list.av,
      avBg: list.kids.length ? "#eaf0ff" : list.avBg,
      avFg: list.kids.length ? "#1b2559" : list.avFg,
    };
    const kids = list.kids.map((id) => {
      const node = team.nodes.get(id);
      const out = awayBySeat.get(id);
      return {
        id,
        all: false,
        label: node.first,
        role: node.vacant ? "vacant" : node.code,
        av: node.av,
        avBg: node.avBg,
        avFg: node.avFg,
        drills: node.kids.length > 0,
        away: out?.chip ?? "",
        awayBg: out?.bg,
      };
    });
    return [head, ...kids].map((item) => {
      const n = loading ? 0 : countIn(item.id);
      return {
        ...item,
        n,
        nBg: MODE_BADGE[mode],
        on: item.id === curId,
        aria: `${item.label}${item.all ? "" : `, ${item.role}`}${item.away ? `, ${item.away.toLowerCase()} today` : ""}, ${MODE_WORDS[mode](n)}${item.drills ? ", opens the people under them" : ""}`,
      };
    });
  }, [team, listId, curId, mode, listCards, seatsOf, loading, isBe, filtered, tagsOf, tagKeys, tagInfo, railTag, awayBySeat]);

  const pathTo = useCallback(
    (id) => (id === team.rootId ? [] : path.slice(0, path.indexOf(id) + 1)),
    [path, team.rootId]
  );
  const pickRail = useCallback(
    (item) => {
      setPicked({});
      if (item.isTag) setSideTag({ be: curId, tag: item.tagKey });
      else setPath(item.all ? pathTo(item.id) : [...pathTo(listId), item.id]);
    },
    [pathTo, listId, curId]
  );

  const crumbs = useMemo(
    () => [
      { id: team.rootId, label: team.rootId === ALL_ID ? "All teams" : `${team.nodes.get(team.rootId)?.first ?? "My"} · ${team.nodes.get(team.rootId)?.code ?? ""}` },
      ...path.map((id) => {
        const node = team.nodes.get(id);
        return { id, label: node.vacant ? node.first : `${node.first} · ${node.code}` };
      }),
    ],
    [team, path]
  );

  /* ---------- selection ---------- */
  const toggle = useCallback((key) => setPicked((now) => ({ ...now, [key]: !now[key] })), []);
  const pickedCards = shown.filter((card) => picked[card.key]);
  const allOn = shown.length > 0 && pickedCards.length === shown.length;
  const selectAll = () =>
    setPicked((now) => shown.reduce((next, card) => ({ ...next, [card.key]: !allOn }), { ...now }));
  const pickedBes = [...new Set(pickedCards.map((card) => beFirst(card.seat)))];
  const pickedNeed = pickedCards.filter((card) => card.status === "need");
  const pickedPlan = pickedCards.filter((card) => card.status === "plan");
  const joinable = pickedPlan.filter((card) => !isOnVisit(card.event));
  const besOf = (list) => [...new Set(list.map((card) => beFirst(card.seat)))].join(", ");
  const doctors = (n) => plural(n, "doctor");

  const { dragging } = useDragSelect(listEl, {
    order: shown.slice(0, drawn).map((card) => card.key),
    picked,
    setPicked,
    bottomInset: barH,
    enabled: open && view === "list" && !panel && !tagSheet && !busy,
  });

  // The tag row: Urgent only for doctors not yet planned, Collect POB, then
  // your own tags. A tag every picked doctor already has is shown as such.
  const barTags = useMemo(() => {
    const keys = [...(mode === "need" ? ["urgent"] : []), "pob", ...tags.custom.map((c) => customKey(c.label))];
    return keys.map((key) => ({
      key,
      label: tagInfo(key)?.label ?? key,
      bg: tagInfo(key)?.bg,
      all: pickedCards.length > 0 && pickedCards.every((card) => stored(card.key).includes(key)),
    }));
  }, [mode, tags.custom, tagInfo, pickedCards, stored]);
  const chosenKeys = barTags.filter((t) => chosen.has(t.key)).map((t) => t.key);
  const chosenSet = new Set(chosenKeys);
  const chooseTag = (key) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const createTag = (label, bg) => {
    const key = tags.create(label, bg);
    if (key) setChosen((now) => new Set(now).add(key));
  };
  // Chosen tags that every picked doctor already has come OFF instead: the
  // reference only adds, which left no way to untag a doctor.
  const removing = chosenKeys.length > 0 && chosenKeys.every((key) => barTags.find((t) => t.key === key)?.all);
  const applyTags = () => {
    if (!chosenKeys.length || !pickedCards.length) return;
    const names = chosenKeys.map((key) => tagInfo(key)?.label ?? key);
    const n = pickedCards.length;
    const what = names.length === 1 ? names[0] : `${names.length} tags`;
    if (removing) {
      const pairs = pickedCards.flatMap((card) => chosenKeys.map((key) => [card.key, key]));
      tags.remove(pairs);
      setPicked({});
      setChosen(new Set());
      setDone({
        text: `${what} taken off ${doctors(n)}`,
        undo: () => {
          tags.add(pickedCards.map((card) => card.key), chosenKeys);
          setDone(null);
        },
      });
      return;
    }
    const added = tags.add(pickedCards.map((card) => card.key), chosenKeys);
    setPicked({});
    setChosen(new Set());
    setDone({
      text: `${what} added to ${doctors(n)}`,
      undo: added.length
        ? () => {
            tags.remove(added);
            setDone(null);
          }
        : null,
    });
  };
  const chosenNames = chosenKeys.map((key) => tagInfo(key)?.label).join(", ");
  const applyAria = !chosenKeys.length
    ? "Add tag. Choose a tag first"
    : removing
      ? `Take ${chosenNames} off ${doctors(pickedCards.length)}`
      : `Add ${chosenNames} to ${doctors(pickedCards.length)}`;

  const beOf = useCallback(
    (seat) => {
      const id = team.nodes.get(seat)?.person?.id;
      return id == null ? null : (users ?? []).find((u) => String(u.id) === String(id)) ?? null;
    },
    [team, users]
  );
  const failNote = (failed, verb) => (failed.length ? ` · ${plural(failed.length, "doctor")} could not be ${verb}` : "");
  // The calendar re-reads the range so the new and changed visits come back
  // in ERP's own shape; the optimistic copies hold the screen until then.
  const resync = () => refreshEvents?.({ force: true }).catch(() => {});

  const askToPlan = () => {
    const list = pickedNeed;
    const before = asked;
    setAsked((now) => new Set([...now, ...list.map(askedKey)]));
    setPicked({});
    setDone({
      text: `Asked ${besOf(list)} to plan ${doctors(list.length)}`,
      undo: () => {
        setAsked(before);
        setDone(null);
      },
    });
  };

  const addSelected = async () => {
    const list = pickedNeed;
    const bes = besOf(list);
    setBusy({ label: "Adding", n: 0, of: list.length });
    const { added, failed } = await addToPlan({
      cards: list,
      day,
      beOf,
      users: users ?? [],
      edges: elbritRoleEdges ?? [],
      onProgress: (n, of) => setBusy({ label: "Adding", n, of }),
    });
    added.forEach(({ calendarEvent }) => addEvent(calendarEvent));
    setAsked((now) => new Set([...now].filter((key) => !added.some(({ card }) => askedKey(card) === key))));
    setBusy(null);
    setPicked(Object.fromEntries(failed.map(({ card }) => [card.key, true])));
    if (added.length) resync();
    setDone({
      text: added.length
        ? `Added ${doctors(added.length)} to the plan of ${bes}${failNote(failed, "added")}`
        : `Nothing was added — ${failed[0]?.reason ?? "ERP refused the save"}. The doctors are still ticked to try again.`,
      undo: added.length
        ? async () => {
            setBusy({ label: "Undoing", n: 0, of: added.length });
            const left = await removeFromPlan(added.map((a) => a.name));
            added.filter((a) => !left.includes(a.name)).forEach((a) => removeEvent(a.name));
            setBusy(null);
            setDone(left.length ? { text: `${plural(left.length, "visit")} could not be removed. Try again from the calendar.` } : null);
            resync();
          }
        : null,
    });
  };

  const joinSelected = async () => {
    const list = joinable;
    const bes = besOf(list);
    setBusy({ label: "Joining", n: 0, of: list.length });
    const { joined, failed } = await joinVisits({
      cards: list,
      users: users ?? [],
      onProgress: (n, of) => setBusy({ label: "Joining", n, of }),
    });
    joined.forEach(({ event }) => updateEvent(event));
    setBusy(null);
    setPicked(Object.fromEntries(failed.map(({ card }) => [card.key, true])));
    if (joined.length) resync();
    setDone({
      text: joined.length
        ? `You will join ${bes} on ${plural(joined.length, "visit")} ${pastDay ? "that day" : "today"}${failNote(failed, "joined")}`
        : `Could not join — ${failed[0]?.reason ?? "ERP refused the save"}.`,
      undo: joined.length
        ? async () => {
            setBusy({ label: "Undoing", n: 0, of: joined.length });
            const { left, failed: stuck } = await leaveVisits({ events: joined.map((j) => j.event), users: users ?? [] });
            left.forEach((event) => updateEvent(event));
            setBusy(null);
            setDone(stuck.length ? { text: `${plural(stuck.length, "visit")} could not be left. Try again from the visit.` } : null);
            resync();
          }
        : null,
    });
  };

  const chipOf = useCallback(
    (card) => statusChip(card, statsOf(card), lastVisitByDoctor.get(card.doctorId)),
    [statsOf, lastVisitByDoctor]
  );
  const switchView = (next) => {
    setView(next);
    setPinKey(null);
    setTopHidden(false);
  };

  const switchMode = (key) => {
    setMode(key);
    setPicked({});
    setChosen(new Set());
  };

  /* ---------- the top folds away on the way down ---------- */
  const onScroll = (event) => {
    const el = event.currentTarget;
    const top = el.scrollTop;
    if (drawn < shown.length && el.scrollHeight - top - el.clientHeight < 600) setDrawn((n) => n + PAGE);
    const last = lastTop.current;
    lastTop.current = top;
    if (!topHidden && top > 48 && top - last > 6) setTopHidden(true);
    else if (topHidden && (last - top > 6 || top <= 8)) setTopHidden(false);
  };

  const modeLabel = PLAN_MODES.find((m) => m.key === mode).label;
  const groupTitle = mode === "need" ? "Not planned" : mode === "plan" ? "In today’s plan" : "Visited today";
  const sortLabel = SORTS.find((x) => x.key === sort)?.label;
  const dragHint = dragging ? "Drag up or down to pick more · lift to finish" : null;
  const groupHint = statsWait
    ? sortable
      ? "Reading ROI and visits…"
      : mode === "need"
        ? "Longest since a visit first · pick a person to sort by urgency"
        : "Tick to pick the visits"
    : sort === DEFAULT_SORT && mode !== "need"
      ? "Tick to pick the visits"
      : `${sortLabel} · tick to pick`;
  const whoText = curId === ALL_ID || curId === team.rootId ? "your teams" : cur?.label ?? "this person";
  const emptyText =
    mode === "done"
      ? "No visits done yet today."
      : mode === "need"
        ? `Every doctor is planned for ${whoText}.`
        : `No visits planned today for ${whoText}.`;
  const besInScope = doctorSeatsUnder(team, curId).length;
  const sheetCount = loading
    ? `Loading ${loaded} of ${total}`
    : `${plural(besInScope, "seat")} · ${counts.need} not planned`;

  return (
    <Modal open={open} onOpenChange={changeOpen}>
      {/* The drawer keeps a 48px strip under itself for the pull-up bounce,
          so focusing something near the bottom (the map's pin card) could
          scroll the whole sheet up by that much. Its own lists scroll; the
          sheet never does. */}
      <ModalContent
        className={SHEET_CLASS}
        hideClose
        onScroll={(event) => {
          if (event.target === event.currentTarget && event.currentTarget.scrollTop) event.currentTarget.scrollTop = 0;
        }}
      >
        <header className="flex shrink-0 items-center gap-2 py-1 pl-5 pr-2 max-md:pl-2">
          <PhoneBack onClick={() => onOpenChange(false)} />
          <ModalTitle className="min-w-0 flex-1 truncate text-[18px] font-semibold leading-6 text-[#1b2559]">
            Doctor visits
            <span className="ml-1.5 text-[13px] font-medium leading-[18px] text-[#6b7280]">{sheetCount}</span>
          </ModalTitle>
          {newVisit}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className={`flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151] hover:bg-[#edeff3] ${DESKTOP_ONLY}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col border-t border-[#e4e7ec]">
          <div
            aria-hidden={topHidden}
            className="shrink-0 overflow-hidden transition-[max-height,visibility] duration-300 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
            style={{ maxHeight: topHidden ? 0 : 160, visibility: topHidden ? "hidden" : "visible" }}
          >
            <div className="flex items-center gap-1.5 border-b border-[#e4e7ec] pl-3 pr-2">
              <Crumbs crumbs={crumbs} onPick={(n) => { setPicked({}); setPath(path.slice(0, n)); }} />
              <ViewSwitch value={view} onChange={switchView} />
            </div>
          </div>

          <div className="flex min-h-0 flex-1">
            <div
              className="flex min-h-0 shrink-0 grow-0 basis-[84px] flex-col border-r border-[#e4e7ec] bg-white"
              style={{ paddingBottom: pickedCards.length ? barH : 0 }}
            >
              <nav aria-label={isBe ? `Show ${cur.first}’s doctors by tag` : "Choose a person or a team"} className={cn(HIDE_SCROLL, "min-h-0 flex-1 overflow-y-auto overscroll-contain")}>
                {rail.map((item) => (
                  <RailItem key={item.id} item={item} onPick={pickRail} />
                ))}
              </nav>
              <ModeSwitch modes={PLAN_MODES} value={mode} counts={counts} onChange={switchMode} />
            </div>

            <div className="flex min-w-0 flex-1 flex-col bg-[#f5f6f8]">
              <FilterBar fil={fil} sort={sort} tags={tagCtx} onOpen={setPanel} onDrop={dropFilter} onClearAll={clearFilters} />
              {view === "map" && (
                <PlanMap
                  cards={shown}
                  picked={picked}
                  pinKey={pinKey}
                  onPin={setPinKey}
                  urgentOf={taggedUrgent}
                  chipOf={chipOf}
                  statsOf={statsOf}
                  beFirst={beFirst}
                  bottom={pickedCards.length ? barH + 8 : 8}
                  onToggle={toggle}
                />
              )}
              <div
                ref={setListEl}
                hidden={view === "map"}
                onScroll={onScroll}
                className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-2.5 pt-2.5"
                style={{ paddingBottom: pickedCards.length ? barH + 16 : 16 }}
              >
                {done && (
                  <DoneToast
                    text={done.text}
                    busy={!!busy}
                    onUndo={done.undo}
                    onClose={() => setDone(null)}
                  />
                )}

                {awayHere.length > 0 && (
                  <AwayStrip summary={awaySummary} people={awayHere} open={awayOpen} onToggle={() => setAwayOpen((now) => !now)} />
                )}

                {failed > 0 && !loading && (
                  <p role="status" className="shrink-0 rounded-xl bg-[#fde68a] px-3 py-2 text-[12px] leading-4 text-[#1b2559]">
                    Doctors for {plural(failed, "person", "people")} could not be loaded. Close and open again to retry.
                  </p>
                )}

                {shown.length > 0 && (
                  <div className="mt-1 flex shrink-0 items-center gap-1.5">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <h3 className="m-0 flex items-baseline gap-1.5 text-[14px] font-bold leading-5 text-[#1b2559]">
                        {groupTitle}
                        <span className="whitespace-nowrap text-[12px] font-semibold leading-4 text-[#6b7280]">
                          {plural(shown.length, "doctor")}
                        </span>
                      </h3>
                      <span className="text-[11px] leading-[14px] text-[#6b7280]">{dragHint ?? groupHint}</span>
                    </span>
                    <button
                      type="button"
                      onClick={selectAll}
                      aria-label={`${allOn ? "Clear" : "Select all"} ${groupTitle}`}
                      className="h-11 shrink-0 whitespace-nowrap px-1.5 text-[12px] font-semibold leading-4 text-[#1a4fd6]"
                    >
                      {allOn ? "Clear" : "Select all"}
                    </button>
                  </div>
                )}

                {shown.slice(0, drawn).map((card) => (
                  <DoctorCard
                    key={card.key}
                    card={card}
                    beFirst={beFirst(card.seat)}
                    lastVisit={lastVisitByDoctor.get(card.doctorId)}
                    stats={statsOf(card)}
                    tagList={tagsOf(card).map(tagInfo).filter(Boolean)}
                    selected={!!picked[card.key]}
                    onToggle={toggle}
                  />
                ))}

                {loading && Array.from({ length: shown.length ? 2 : 4 }, (_, n) => <CardSkeleton key={n} />)}

                {!loading && !shown.length && (
                  <div className="flex shrink-0 flex-col items-center gap-2.5 rounded-xl bg-white px-3 py-5 text-center">
                    <p className="m-0 text-[14px] leading-5 text-[#374151]">
                      {listed.length
                        ? pending && fil.issue.length
                          ? "Reading ROI and visits…"
                          : railTag && !filtered.filter(sideOk).length && filtered.length
                            ? "No doctors with this tag."
                            : "No doctors match these filters."
                        : total
                          ? emptyText
                          : "No doctors are mapped to this team’s HQs."}
                    </p>
                    {listed.length > 0 && filtersOn && (
                      <button
                        type="button"
                        onClick={() => setFil(NO_FILTERS)}
                        className="h-11 rounded-[10px] border border-[#9aa3b5] bg-white px-4 text-[14px] font-semibold leading-5 text-[#1b2559]"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {panel && (
            <FilterPanel
              group={panel}
              fil={fil}
              sort={sort}
              cards={listed}
              statsOf={statsOf}
              tags={tagCtx}
              statsReady={sortable && !pending}
              onApply={applyFilters}
              onClose={() => setPanel(null)}
            />
          )}

          {pickedCards.length > 0 && !panel && (
            <SelectionBar
              count={pickedCards.length}
              aria={`${plural(pickedCards.length, "doctor")} selected, for ${pickedBes.join(", ")}. Clear selection`}
              onClear={() => {
                setPicked({});
                setChosen(new Set());
              }}
              onHeight={setBarH}
              top={
                busy ? null : (
                  <TagBar
                    options={barTags}
                    chosen={chosenSet}
                    onChoose={chooseTag}
                    onApply={applyTags}
                    applyAria={applyAria}
                    removing={removing}
                    onCreate={createTag}
                    onManage={() => setTagSheet(true)}
                  />
                )
              }
            >
              {busy ? (
                <span role="status" className="flex h-12 items-center whitespace-nowrap px-2 text-[14px] font-semibold leading-5 text-[#1b2559]">
                  {busy.label} {Math.min(busy.n + 1, busy.of)} of {busy.of}…
                </span>
              ) : pickedNeed.length > 0 ? (
                <>
                  <ActionButton onClick={askToPlan} aria={`Ask ${besOf(pickedNeed)} to plan ${doctors(pickedNeed.length)}`}>
                    Ask to plan
                  </ActionButton>
                  <ActionButton
                    primary
                    onClick={addSelected}
                    disabled={pastDay}
                    aria={
                      pastDay
                        ? "Add to plan. A past day can't be planned here"
                        : `Add ${doctors(pickedNeed.length)} to the plan of ${besOf(pickedNeed)}`
                    }
                  >
                    Add to plan
                  </ActionButton>
                </>
              ) : mode === "plan" ? (
                joinable.length ? (
                  <ActionButton primary onClick={joinSelected} aria={`Join ${besOf(joinable)} on ${plural(joinable.length, "visit")}`}>
                    <UserPlus aria-hidden className="size-[18px]" strokeWidth={2} />
                    Join visit
                  </ActionButton>
                ) : (
                  // already on every picked visit: a state, not a faded button
                  <span
                    role="status"
                    className="flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#dcfce7] px-3.5 text-[14px] font-semibold leading-5 text-[#15803d]"
                  >
                    <Check aria-hidden className="size-[18px]" strokeWidth={2.5} />
                    {pickedPlan.length === 1 ? "You’re on this visit" : "You’re on these visits"}
                  </span>
                )
              ) : (
                <span className="truncate text-[12px] leading-4 text-[#6b7280]">
                  {modeLabel} · {pickedBes.join(", ")}
                </span>
              )}
            </SelectionBar>
          )}

          {tagSheet && <TagManager tags={tags} onClose={() => setTagSheet(false)} />}
        </div>

      </ModalContent>
    </Modal>
  );
}
