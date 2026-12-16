"use client";

/* THE TEAM VIEW'S TOP ROW AND SIDE LIST (15 Dec 2026, user: "for the sidebar follow the Primary one", "By team and By person,
 * make it into one, the dropdown clean and compact"):
 *
 *     TeamTop    the side list's button, "By team ⌄", the path (every step in full)
 *     TeamSide   Primary's side list: "All" of where you are with how many are inside, then only those, by name and nothing else (user: "don't have
 *                the 37/40 in the sidebar"); a rep in the colour of the three at the foot. At the foot, always: Completed / In progress / Not submitted, with how many,
 *                as a standing switch: a tap shows those names on the page, where you are; the figures on top stay
 *
 * View only. */

import { useLayoutEffect, useRef, useState } from "react";
import { Icon, Popover, cx } from "@/design-system";
import { initialsOf } from "@/app/approval-layout/components/look";
import C from "./TeamColours.module.css";
import { PILL } from "./TeamStat";
import { STATUSES, spoken } from "./teamDrill";

/* ---- a name as a round mark: a rep in the colour of their status, all others plain ---- */
const TINT = {
  neutral: "bg-[var(--team-plain,#eef2f6)] text-[var(--team-plain-ink,#344054)]",
  danger: "bg-[var(--team-none)] text-[var(--status-rejected)]",
  warning: "bg-[var(--team-going)] text-[var(--status-pending)]",
  success: "bg-[var(--team-done)] text-[var(--status-approved)]",
};
export function Avatar({ name, tone = "neutral", size = 34 }) {
  return (
    <span aria-hidden="true" className={cx("grid shrink-0 place-items-center rounded-full font-bold tracking-tight", TINT[tone])} style={{ width: size, height: size, fontSize: Math.round(size * 0.35) }}>
      {initialsOf(name.replace(/&/g, " "))}
    </span>
  );
}

/* ---- the side list ---- */
const ITEM = "flex w-full shrink-0 touch-manipulation items-center outline-none transition-colors duration-150 focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]";
const ON = "bg-surface shadow-[inset_-3px_0_0_var(--brand-primary)]";
const OFF = "hover:bg-[color-mix(in_srgb,var(--border-default)_35%,transparent)]";
const NAME = "line-clamp-3 min-w-0 font-semibold text-heading";
/* ---- how many, on the tint of the status: the same at the foot and over its list ---- */
export const Count = ({ v, n, tight }) => (
  <b className={cx(PILL, "h-5 text-12", !n ? "min-w-5 text-ds-muted" : tight ? "@[230px]/slide:min-w-5 @[230px]/slide:bg-[var(--wash)] @[230px]/slide:px-1.5" : "min-w-5 bg-[var(--wash)] px-1.5")} style={n ? { "--wash": v.wash, color: v.fill } : undefined}>
    {n}
  </b>
);

/* ---- the three at the foot, a switch standing up: they never move, whatever scrolls over them. A tap
   shows those names on the page, with their own line; it takes you nowhere, and the card on top stays. Nobody in one: grey ---- */
function Foot({ d, row, on, onPick }) {
  const list = [...STATUSES].reverse();
  const at = list.findIndex((v) => v.id === on);
  return (
    <div role="group" aria-label="Reps by status" className={cx("shrink-0 border-t border-line bg-[var(--team-track)] py-1", row ? "px-1" : "px-0.5")}>
      <div className="relative grid">
        <i aria-hidden="true" className={cx("absolute inset-x-0 top-0 h-1/3 rounded-lg bg-surface shadow-[0_1px_3px_rgba(16,24,40,0.14)] transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none", at < 0 && "opacity-0")} style={{ transform: `translateY(${Math.max(0, at) * 100}%)` }} />
        {list.map((v) => {
          const n = d.counts[v.id];
          return (
            <button key={v.id} type="button" data-status={v.id} aria-pressed={v.id === on} aria-disabled={n ? undefined : true} title={n ? undefined : "Nobody here"} aria-label={`${v.label}, ${n}`} onClick={() => n && onPick(v.id)} className={cx("relative flex touch-manipulation items-center rounded-lg outline-none transition-colors duration-150 focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]", row ? "h-10 justify-between gap-2 px-2.5 text-13" : "h-[43px] flex-col-reverse justify-center gap-px text-[10.5px] leading-[13px] tracking-[-0.02em]", v.id === on ? cx("text-heading", row ? "font-semibold" : "font-medium") : n ? "font-medium text-ds-secondary hover:text-heading" : "cursor-default font-medium text-ds-muted")}>
              <span className="whitespace-nowrap">{v.label}</span>
              <Count v={v} n={n} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function TeamSide({ d, row = false, open = true, status, onStatus }) {
  const { x, all, level, step } = d;
  const listRef = useRef(null);
  const was = useRef({ level, step });
  const seen = useRef({}); /* how far each level was scrolled: going back up finds it as it was left */
  useLayoutEffect(() => {
    const before = was.current;
    if (before.level === level) return;
    was.current = { level, step };
    if (listRef.current) listRef.current.scrollTop = step < before.step ? seen.current[level] || 0 : 0;
  }, [level, step]);
  const pick = (g) => {
    seen.current[level] = listRef.current?.scrollTop || 0;
    d.go(g);
  };
  const box = row ? "gap-2.5 px-3 text-left" : "flex-col gap-[3px] px-1 text-center";
  const name = row ? "flex-1 text-13 leading-[17px]" : "max-w-full text-[10.5px] leading-[13px] [overflow-wrap:anywhere]";
  return (
    <nav aria-label="Who the survey was sent to" inert={!open} className={cx("flex h-full min-h-0 min-w-0 flex-col border-r border-line bg-sunken", !open && "invisible border-r-0")}>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2 [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {/* the place itself; with a person picked, the way back to it */}
      <button type="button" data-all="" aria-pressed={all.on} aria-label={`All of ${all.name}, ${spoken(x, all.s)}`} onClick={() => !all.on && d.up(d.depth - 1)} className={cx(ITEM, box, "border-b border-line", row ? "min-h-14 py-2" : "pb-1.5 pt-2.5", all.on ? ON : OFF)}>
        <span className={cx("relative inline-flex shrink-0 items-center gap-1.5 font-extrabold leading-[18px] text-heading", row ? "min-w-[34px] text-14" : "text-14")}>
          All
          <span className={cx("grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[10.5px] font-bold leading-none tabular-nums text-on-brand", !row && "absolute -top-[7px] left-[calc(100%+2px)]")}>{all.n}</span>
        </span>
        <span className={cx(NAME, name)}>{all.name}</span>
      </button>
      {d.sections.map((v) => (
        <section key={v.title || "in"} aria-label={v.title || all.name}>
          {v.title ? <p className={cx("m-0 pt-2.5 text-11 font-semibold leading-4 text-ds-secondary", row ? "px-3 pb-0.5" : "px-0.5 text-center")}>{v.title}</p> : null}
          {v.groups.map((g) => (
            <button key={g.id} type="button" data-circle={g.id} aria-pressed={g.current} aria-label={[g.name, g.tier, spoken(x, g.s, g.kind === "rep")].filter(Boolean).join(", ")} title={g.name} onClick={() => pick(g)} className={cx(ITEM, box, row ? "min-h-[46px] py-1.5" : "min-h-[56px] py-[7px]", g.current ? ON : OFF)}>
              <Avatar name={g.name} tone={g.tone} size={row ? 34 : 32} />
              <span className={cx(NAME, name)}>
                {row || g.kind === "team" ? g.name : g.name.split(/\s+/)[0]}
                {v.post && g.tier ? <span className={cx("font-medium text-ds-secondary", row ? "block text-11 leading-[14px]" : "block text-[10px] leading-3")}>{g.tier}</span> : null}
              </span>
            </button>
          ))}
        </section>
      ))}
      </div>
      <Foot d={d} row={row} on={status} onPick={onStatus} />
    </nav>
  );
}

/* ---- "By team ⌄": the two groupings in one small button. It never moves you: the team or manager you are in stays ---- */
function GroupBy({ d }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen} backName="survey-group">
      <Popover.Trigger aria-label={`${d.mode.label}. Change the grouping`} className={cx("inline-flex h-8 shrink-0 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-13 font-semibold text-heading outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand", open ? "border-brand bg-brand-tint-weak" : "border-line bg-surface hover:bg-sunken")}>
        <Icon name={d.mode.icon} size="12px" className="text-brand-text" />
        {d.mode.label}
        <Icon name="chevron-down" size="9px" className={cx("text-ds-secondary transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner surface="app" side="bottom" align="start">
          <Popover.Popup role="menu" aria-label="Group by" className={cx("flex w-40 flex-col gap-0.5 p-1", C.primary)}>
            {d.modes.map((m) => {
              const on = m.id === d.mode.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => {
                    d.setMode(m.id);
                    setOpen(false);
                  }}
                  className={cx("flex h-9 items-center gap-2 rounded-md px-2.5 text-left text-13 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand", on ? "bg-brand-tint-weak font-semibold text-brand-text" : "font-medium text-heading hover:bg-sunken")}
                >
                  <Icon name={m.icon} size="12px" />
                  <span className="flex-1">{m.label}</span>
                  {on ? <Icon name="check" size="11px" /> : null}
                </button>
              );
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* ---- the top row. Every step of the path is always there, names in full: short of room it takes the line under, then runs on
   to a second one ---- */
export function TeamTop({ d, width = 0, open, onToggle }) {
  const every = [{ id: "", name: d.root }, ...d.trail];
  const here = every.length - 1;
  const key = `${width}|${d.where}`;
  const [gave, setGave] = useState({ key: "", n: 0 });
  const tight = gave.key === key ? gave.n : 0;
  const list = useRef(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && tight < 2 && el.scrollWidth > el.clientWidth) setGave({ key, n: tight + 1 });
  }, [tight, key]);
  const wrap = tight === 2;
  const label = open ? "Hide the side list" : "Show the side list";
  return (
    <div className={cx("flex min-w-0 items-center gap-x-2 py-1", tight && "flex-wrap")}>
      <button type="button" aria-pressed={open} aria-label={label} title={label} onClick={onToggle} className={cx("-ml-1.5 grid size-8 shrink-0 place-items-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand", open ? "text-ds-secondary hover:bg-sunken" : "bg-brand-tint text-brand-text")}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
          {open ? <path d="M15 10l-2 2 2 2" /> : <path d="M13 10l2 2-2 2" />}
        </svg>
      </button>
      <GroupBy d={d} />
      <nav aria-label="Path" className={cx("min-w-0", tight ? "order-last basis-full" : "flex-1")}>
        <ol ref={list} className={cx("m-0 flex min-w-0 list-none items-center overflow-hidden p-0", wrap && "flex-wrap")}>
          {every.map((g, i) => (
            <li key={g.id || "all"} className={cx("flex items-center", wrap ? "min-w-0 max-w-full" : "shrink-0")}>
              {i ? <Icon name="chevron-right" size="8px" className="text-ds-muted" /> : null}
              {i === here ? (
                <span aria-current="page" title={g.name} className={cx("px-1 text-13 font-bold text-heading", wrap ? "leading-6" : "whitespace-nowrap leading-8")}>
                  {g.name}
                </span>
              ) : (
                <button type="button" onClick={() => d.up(i)} title={g.name} aria-label={g.name} className={cx("rounded-md px-1 text-left text-13 font-medium text-brand-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand", wrap ? "leading-6" : "whitespace-nowrap leading-8")}>
                  {i || here < 2 || width >= 760 || !g.name.startsWith("All ") ? g.name : "All"}
                </button>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
