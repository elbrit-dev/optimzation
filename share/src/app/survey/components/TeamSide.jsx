"use client";

/* THE TEAM VIEW'S TOP ROW AND SIDE LIST (15 Dec 2026, user: "for the sidebar follow the Primary one", "By team and By person,
 * make it into one, the dropdown clean and compact"):
 *
 *     TeamTop    the side list's button, "By team ⌄", the path (every step in full)
 *     TeamSide   Primary's side list: "All" of where you are with how many are inside, then only who is directly inside it: a team its
 *                RBM, the RBM their ABMs, an ABM their BEs (user: "I need only the RBM there"). Names and nothing else (user: "don't have the 37/40 in the
 *                sidebar"); a rep in the colour of how far they are (the filters over the list say the same colours)
 *
 * View only. */

import { useLayoutEffect, useRef, useState } from "react";
import { Icon, Popover, cx } from "@/design-system";
import { initialsOf } from "@/app/approval-layout/components/look";
import C from "./TeamColours.module.css";
import { spoken } from "./teamDrill";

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

/* ---- a name in the narrow list (a phone), always whole and never "…" (18 Dec 2026, user: "the r alone coming below"; "I don't need it to
   have …, I need the name to be seen properly"): a word a line; a short one ("&", "S") with the word before it. A word that does not fit is
   set a little smaller; one still too long goes on two lines where the name itself parts (Chandra-sekar, Nandha-kumar), else between two
   syllables near its middle; never a letter or two on their own ---- */
const SIZES = [10.5, 10, 9.5]; /* px: the name's own size, then a little smaller; less is not read on a phone */
const PARTS = ["subramanian", "subramaniam", "subramani", "lingam", "linga", "sankar", "shankar", "kumar", "sekar", "sekhar", "shekar", "shekhar", "raghavan", "murthy", "moorthy", "swamy", "swami", "nathan", "krishnan", "krishna", "lakshmi", "priya", "devi", "rajan", "raja", "sundar", "sundaram", "ganesh", "prakash", "babu", "reddy", "raman", "chandran", "chandra", "anand", "kanth", "kant", "deep", "preet", "jeet", "selvam", "pandian", "murugan", "kannan", "narayan", "narayanan", "venkat", "gopal", "mohan", "vardhan", "nath", "das", "lal", "singh", "kanta", "rani", "valli", "veni", "mathi", "vathi", "vel", "mani", "durai", "samy", "vasan", "rathi", "ranjan", "kishore", "prasad", "pathy", "pati"];
let pen = null;
const widthOf = (text, px, family) => {
  if (typeof document === "undefined") return 0;
  pen = pen || document.createElement("canvas").getContext("2d");
  if (!pen) return 0;
  pen.font = `600 ${px}px ${family}`;
  return pen.measureText(text).width + 1;
};
/* where a word may part, the best first */
function breaksOf(word) {
  const low = word.toLowerCase();
  const named = PARTS.filter((v) => low.endsWith(v) && word.length - v.length >= 3).sort((a, b) => b.length - a.length).map((v) => word.length - v.length);
  const vowel = (c) => /[aeiouy]/i.test(c || "");
  const mid = word.length / 2;
  const syl = [];
  for (let i = 3; i <= word.length - 3; i += 1) if (vowel(word[i - 1]) && !vowel(word[i])) syl.push(i);
  syl.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  const any = [];
  for (let i = 3; i <= word.length - 3; i += 1) any.push(i);
  any.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  return [...new Set([...named, ...syl, ...any])];
}
/* [{ text, px }]: the lines one word takes */
function fitWord(word, room) {
  const fits = (t, px) => widthOf(t, px, room.family) <= room.w;
  for (const px of SIZES) if (fits(word, px)) return [{ text: word, px }];
  /* (a piece too short to part again stays as it is, the smallest: it never parts for ever) */
  if (word.length < 6) return [{ text: word, px: SIZES[SIZES.length - 1] }];
  for (const px of SIZES)
    for (const at of breaksOf(word)) {
      const head = `${word.slice(0, at)}-`;
      if (!fits(head, px)) continue;
      const rest = word.slice(at);
      if (fits(rest, px)) return [{ text: head, px }, { text: rest, px }];
    }
  /* (longer than two lines of the column: the first part, then the rest parted again) */
  const at = breaksOf(word).find((i) => fits(`${word.slice(0, i)}-`, SIZES.at(-1))) || Math.ceil(word.length / 2);
  return [{ text: `${word.slice(0, at)}-`, px: SIZES.at(-1) }, ...fitWord(word.slice(at), room)];
}
function Words({ text, room, max = 3 }) {
  const ws = String(text || "").split(/\s+/).filter(Boolean).reduce((l, v) => (l.length && v.length < 3 ? [...l.slice(0, -1), `${l.at(-1)} ${v}`] : [...l, v]), []);
  const words = ws.length > max ? [...ws.slice(0, max - 1), ws.slice(max - 1).join(" ")] : ws;
  /* (the side list hidden, or not laid out yet: no room to fit to, the words as they are) */
  const lines = room && room.w >= 40 && widthOf("x", 10, room.family) ? words.flatMap((w) => fitWord(w, room)) : words.map((w) => ({ text: w }));
  return lines.map((v, i) => (
    <span key={i} className="block whitespace-nowrap" style={v.px ? { fontSize: v.px } : undefined}>
      {v.text}
    </span>
  ));
}
/* the room a name has in the narrow list, and its letters */
function useRoom(ref, on) {
  const [room, setRoom] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !on) return undefined;
    const look = () => {
      const w = el.clientWidth - 8; /* (the name's sides: px-1) */
      const family = window.getComputedStyle(el).fontFamily;
      setRoom((r) => (r && r.w === w && r.family === family ? r : { w, family }));
    };
    look();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [ref, on]);
  return room;
}

/* ---- the side list ---- */
const ITEM = "flex w-full shrink-0 touch-manipulation items-center outline-none transition-colors duration-150 focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]";
const ON = "bg-surface shadow-[inset_-3px_0_0_var(--brand-primary)]";
const OFF = "hover:bg-[color-mix(in_srgb,var(--border-default)_35%,transparent)]";
const NAME = "min-w-0 font-semibold text-heading";
export function TeamSide({ d, row = false, open = true }) {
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
  const room = useRoom(listRef, !row);
  const pick = (g) => {
    seen.current[level] = listRef.current?.scrollTop || 0;
    d.go(g);
  };
  const box = row ? "gap-2.5 px-3 text-left" : "flex-col gap-[3px] px-1 text-center";
  const name = row ? "line-clamp-3 flex-1 text-13 leading-[17px]" : "block w-full text-[10.5px] leading-[13px]";
  return (
    <nav aria-label="Who the survey was sent to" inert={!open} className={cx("flex h-full min-h-0 min-w-0 flex-col border-r border-line bg-sunken", !open && "invisible border-r-0")}>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2 [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {/* the place itself; with a person picked, the way back to it */}
      <button type="button" data-all="" aria-pressed={all.on} aria-label={`All of ${all.name}, ${spoken(x, all.s)}`} onClick={() => !all.on && d.up(d.depth - 1)} className={cx(ITEM, box, "border-b border-line", row ? "min-h-14 py-2" : "pb-1.5 pt-2.5", all.on ? ON : OFF)}>
        <span className={cx("relative inline-flex shrink-0 items-center gap-1.5 font-extrabold leading-[18px] text-heading", row ? "min-w-[34px] text-14" : "text-14")}>
          All
          <span className={cx("grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[10.5px] font-bold leading-none tabular-nums text-on-brand", !row && "absolute -top-[7px] left-[calc(100%+2px)]")}>{all.n}</span>
        </span>
        {/* (a person: the first name, as below it; the whole name is in the path) */}
        <span className={cx(NAME, name)}>{row ? all.name : <Words room={room} text={step && d.trail[step - 1]?.kind !== "team" ? all.name.split(/\s+/)[0] : all.name} />}</span>
      </button>
      {d.sections.map((v) => (
        <section key={v.title || "in"} aria-label={v.title || all.name}>
          {v.title ? <p className={cx("m-0 pt-2.5 text-11 font-semibold leading-4 text-ds-secondary", row ? "px-3 pb-0.5" : "px-0.5 text-center")}>{v.title}</p> : null}
          {v.groups.map((g) => (
            <button key={g.id} type="button" data-circle={g.id} aria-pressed={g.current} aria-label={[g.name, g.tier, spoken(x, g.s, g.kind === "rep")].filter(Boolean).join(", ")} title={g.name} onClick={() => pick(g)} className={cx(ITEM, box, row ? "min-h-[46px] py-1.5" : "min-h-[56px] py-[7px]", g.current ? ON : OFF)}>
              <Avatar name={g.name} tone={g.tone} size={row ? 34 : 32} />
              <span className={cx(NAME, name)}>
                {row ? g.name : <Words room={room} text={g.kind === "team" ? g.name : g.name.split(/\s+/)[0]} />}
                {v.post && g.tier ? <span className={cx("font-medium text-ds-secondary", row ? "block text-11 leading-[14px]" : "block text-[10px] leading-3")}>{g.tier}</span> : null}
              </span>
            </button>
          ))}
        </section>
      ))}
      </div>
    </nav>
  );
}

/* ---- "By team ⌄": the two groupings in one small button. It never moves you: the team or manager you are in stays ---- */
function GroupBy({ d }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen} backName="survey-group">
      <Popover.Trigger aria-label={`${d.mode.label}. Change the grouping`} className={cx("relative inline-flex h-8 shrink-0 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 before:absolute before:inset-x-0 before:-inset-y-1.5 text-13 font-semibold text-heading outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand", open ? "border-brand bg-brand-tint-weak" : "border-line bg-surface hover:bg-sunken")}>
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
                  className={cx("flex h-10 items-center gap-2 rounded-md px-2.5 text-left text-13 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand", on ? "bg-brand-tint-weak font-semibold text-brand-text" : "font-medium text-heading hover:bg-sunken")}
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
      <button type="button" aria-pressed={open} aria-label={label} title={label} onClick={onToggle} className={cx("relative -ml-1.5 grid size-8 shrink-0 place-items-center rounded-lg outline-none before:absolute before:-inset-1.5 before:right-0 transition-colors focus-visible:ring-2 focus-visible:ring-brand", open ? "text-ds-secondary hover:bg-sunken" : "bg-brand-tint text-brand-text")}>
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
                <button type="button" onClick={() => d.up(i)} title={g.name} aria-label={g.name} className={cx("relative rounded-md px-1 text-left text-13 font-medium text-brand-text outline-none before:absolute before:inset-x-0 before:-inset-y-1 hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand", wrap ? "leading-6" : "whitespace-nowrap leading-8")}>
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
