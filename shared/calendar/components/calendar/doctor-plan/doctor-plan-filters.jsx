"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import {
  DEFAULT_SORT,
  FILTER_GROUPS,
  NO_FILTERS,
  SORTS,
  filterCount,
  filterOptions,
  matchesFilters,
  optionLabel,
} from "@calendar/lib/calendar/doctorPlan";
import { HIDE_SCROLL } from "./doctor-plan-parts";

/* Step 3 of the reference: the filter chip row over the doctor list, and the
   "Filters and sort" panel it opens. The panel edits a DRAFT and only "Show N
   doctors" applies it, as in the reference; Clear all in the panel clears the
   draft, the chip row's Clear all clears what is applied. */

const chipBox = (on) =>
  cn(
    "flex h-9 items-center gap-[5px] whitespace-nowrap rounded-[10px] border px-2.5 text-[13px] font-semibold leading-[18px]",
    on ? "border-[#1b2559] bg-[#1b2559] text-white" : "border-[#9aa3b5] bg-white text-[#374151]"
  );

function Chip({ id, label, count, icon, caret, aria, onPick }) {
  return (
    <button type="button" id={id} onClick={onPick} aria-label={aria} className="flex h-[52px] shrink-0 items-center">
      <span className={chipBox(false)}>
        {icon && <SlidersHorizontal aria-hidden className="size-4 shrink-0" strokeWidth={1.8} />}
        {label}
        {count > 0 && (
          <span className="min-w-[18px] rounded-full bg-[#dc2626] px-[5px] text-center text-[11px] font-bold leading-[18px] text-white tabular-nums">
            {count}
          </span>
        )}
        {caret && <ChevronDown aria-hidden className="size-3.5 shrink-0" strokeWidth={2} />}
      </span>
    </button>
  );
}

/** The chip row: Filters (with how many are on), the active filters as
    removable chips, Clear all, then a chip per group and Sort. */
export function FilterBar({ fil, sort, tags, onOpen, onDrop, onClearAll }) {
  const tagLabel = (key) => tags?.info(key)?.label;
  const n = filterCount(fil) + (sort === DEFAULT_SORT ? 0 : 1);
  const active = [
    ...FILTER_GROUPS.flatMap((g) => fil[g.key].map((value) => ({ group: g.key, value, label: optionLabel(g.key, value, tagLabel) }))),
    ...(sort === DEFAULT_SORT ? [] : [{ group: "sort", value: sort, label: SORTS.find((s) => s.key === sort)?.label }]),
  ];
  return (
    <div role="toolbar" aria-label="Filters" className={cn(HIDE_SCROLL, "flex shrink-0 gap-1.5 overflow-x-auto border-b border-[#e4e7ec] bg-white px-2.5")}>
      <Chip
        id="dp-chip-filters"
        label="Filters"
        count={n}
        icon
        aria={`All filters and sort${n ? `, ${n} on` : ""}`}
        onPick={() => onOpen("sort")}
      />
      {active.map((chip) => (
        <button
          key={`${chip.group}:${chip.value}`}
          type="button"
          onClick={() => onDrop(chip.group, chip.value)}
          aria-label={chip.group === "sort" ? "Remove sort" : `Remove filter ${chip.label}`}
          className="flex h-[52px] shrink-0 items-center"
        >
          <span className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#1a4fd6] bg-[#1a4fd6] pl-3 pr-2 text-[12px] font-semibold leading-4 text-white">
            {chip.label}
            <X aria-hidden className="size-3" strokeWidth={2.4} />
          </span>
        </button>
      ))}
      {active.length > 0 && (
        <button
          type="button"
          onClick={onClearAll}
          className="h-[52px] shrink-0 whitespace-nowrap px-1 text-[12px] font-semibold leading-4 text-[#1a4fd6]"
        >
          Clear all
        </button>
      )}
      {FILTER_GROUPS.map((g) => (
        <Chip key={g.key} id={`dp-chip-${g.key}`} label={g.label} caret aria={`Filter by ${g.label}`} onPick={() => onOpen(g.key)} />
      ))}
      <Chip id="dp-chip-sort" label="Sort" caret aria="Sort doctors" onPick={() => onOpen("sort")} />
    </div>
  );
}

const PANEL_GROUPS = [{ key: "sort", label: "Sort by" }, ...FILTER_GROUPS];

/** "Filters and sort": group tabs down the left, that group's options on the
    right with how many doctors each holds, Clear all and "Show N doctors".
    `tags` = { keys, tagsOf, info }: the Tags group's options. */
export function FilterPanel({ group: startGroup, fil, sort, cards, statsOf, tags, statsReady, onApply, onClose }) {
  const [group, setGroup] = useState(startGroup);
  const [draft, setDraft] = useState(() => ({ ...fil, sort }));
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const options = useMemo(
    () =>
      group === "sort"
        ? SORTS.map((s) => ({ value: s.key, label: s.label }))
        : filterOptions(group, cards, statsOf, tags),
    [group, cards, statsOf, tags]
  );
  const showing = useMemo(
    () => cards.filter((card) => matchesFilters(card, draft, statsOf, tags?.tagsOf)).length,
    [cards, draft, statsOf, tags]
  );
  const radio = group === "sort";
  const groupLabel = PANEL_GROUPS.find((g) => g.key === group)?.label;

  const pick = (value) =>
    setDraft((now) => {
      if (radio) return { ...now, sort: value };
      const list = now[group];
      return { ...now, [group]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] };
    });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Filters and sort"
      className="absolute inset-0 z-[3] flex flex-col bg-white"
    >
      <div className="flex shrink-0 items-center border-b border-[#e4e7ec] py-1 pl-4 pr-1">
        <h3 className="m-0 flex-1 text-[16px] font-bold leading-[22px] text-[#1b2559]">Filters and sort</h3>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close filters"
          className="flex size-11 items-center justify-center rounded-[10px] text-[#374151] hover:bg-[#edeff3]"
        >
          <X aria-hidden className="size-5" strokeWidth={1.8} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Filter groups"
          className="w-[116px] shrink-0 overflow-y-auto border-r border-[#e4e7ec] bg-[#f5f6f8]"
        >
          {PANEL_GROUPS.map((g) => {
            const on = g.key === group;
            const n = g.key === "sort" ? 0 : draft[g.key].length;
            return (
              <button
                key={g.key}
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={`${g.label}${n ? `, ${n} chosen` : ""}`}
                onClick={() => setGroup(g.key)}
                className={cn(
                  "relative flex min-h-14 w-full items-center gap-1.5 py-2 pl-3.5 pr-2.5 text-left text-[13px] leading-[18px]",
                  on ? "bg-white font-semibold text-[#1a4fd6]" : "font-medium text-[#374151]"
                )}
              >
                <span aria-hidden className={cn("absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-r-[3px]", on ? "bg-[#1a4fd6]" : "bg-transparent")} />
                <span className="min-w-0 flex-1">{g.label}</span>
                {n > 0 && (
                  <span className="min-w-[18px] rounded-full bg-[#1a4fd6] px-[5px] text-center text-[11px] font-bold leading-[18px] text-white">
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div role="group" aria-label={groupLabel} className="min-w-0 flex-1 overflow-y-auto px-3 py-1.5">
          {group === "issue" && !statsReady && (
            <p className="m-0 py-2 text-[12px] leading-4 text-[#6b7280]">Still reading ROI and visits — counts will fill in.</p>
          )}
          {!options.length && <p className="m-0 py-3 text-[13px] leading-[18px] text-[#6b7280]">Nothing to filter by here.</p>}
          {options.map((opt) => {
            const on = radio ? draft.sort === opt.value : draft[group].includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                role={radio ? "radio" : "checkbox"}
                aria-checked={on}
                aria-label={`${opt.label}${radio ? "" : `, ${opt.n} ${opt.n === 1 ? "doctor" : "doctors"}`}`}
                onClick={() => pick(opt.value)}
                className="flex min-h-[52px] w-full items-center gap-2.5 border-b border-[#edeff3] px-1 py-1.5 text-left"
              >
                {group === "tags" && (
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-full border border-[#9aa3b5]"
                    style={{ background: tags?.info(opt.value)?.bg }}
                  />
                )}
                <span className="min-w-0 flex-1 text-[14px] leading-5 text-[#1b2559]">{opt.label}</span>
                {!radio && <span className="shrink-0 text-[12px] leading-4 text-[#6b7280] tabular-nums">{opt.n}</span>}
                {radio ? (
                  <span
                    aria-hidden
                    className="flex size-[22px] shrink-0 items-center justify-center rounded-full border-2"
                    style={{ borderColor: on ? "#1a4fd6" : "#9aa3b5" }}
                  >
                    {on && <span className="size-2.5 rounded-full bg-[#1a4fd6]" />}
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="flex size-[22px] shrink-0 items-center justify-center rounded-md border-2"
                    style={{ borderColor: on ? "#1a4fd6" : "#9aa3b5", background: on ? "#1a4fd6" : "#ffffff" }}
                  >
                    {on && <Check className="size-3 text-white" strokeWidth={3} />}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex shrink-0 gap-2.5 border-t border-[#e4e7ec] px-3 pb-3 pt-2.5">
        <button
          type="button"
          onClick={() => setDraft({ ...NO_FILTERS, sort: DEFAULT_SORT })}
          className="h-12 flex-1 rounded-xl border border-[#9aa3b5] bg-white text-[15px] font-semibold leading-5 text-[#1b2559]"
        >
          Clear all
        </button>
        <button
          type="button"
          onClick={() => {
            const { sort: nextSort, ...nextFil } = draft;
            onApply(nextFil, nextSort);
          }}
          className="h-12 flex-[1.4] rounded-xl bg-[#1a4fd6] text-[15px] font-semibold leading-5 text-white"
        >
          Show {showing} {showing === 1 ? "doctor" : "doctors"}
        </button>
      </div>
    </div>
  );
}
