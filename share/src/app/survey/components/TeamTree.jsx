"use client";

/* THE PEOPLE AS A TREE (17 Dec 2026, user: "I need it in a tree structure with drop-downs, refer the Primary page, it has the tree, the
 * drop-down and filters too") — laid out as Primary's list, every step opening in its place:
 *
 *     ( All 7 ) ( ● Not submitted 2 ) ( ● In progress 5 ) ( ↕ Lowest first )          filters, with how many
 *     ┌──────────────────────────────────────────┐
 *     │ Suresh Gopal  ABM             7 of 30  ⌃ │   a team, or a manager, as the side list has them (an RBM, inside: their ABMs): how far
 *     │ ▬▬▬▬▬▬▬▬────────────────────────         │   they are, and how many of their BEs are where
 *     │ Not submitted ● 1  In progress ● 2  Completed 0
 *     │ ┌──────────────────────────────────────┐ │   open: who is inside. A team: its ABMs, each a drop-down again
 *     │ │ (GR) Giriram R    ──────────  0 of 10 │ │   An ABM: their BEs in one list, from nothing sent to all of it, to read: nothing in
 *     │ │ (VR) Vijadhiran R ▬▬────────  2 of 10 │ │   a drop-down takes you anywhere, the side list does
 *     │ │ (DN) Dhaneshkumar ▬▬▬▬▬─────  5 of 10 │ │
 *     │ └──────────────────────────────────────┘ │
 *     └──────────────────────────────────────────┘
 *
 * A filter leaves only who is meant and opens the way to them; the card of figures on top never changes with it. */

import { Children, useRef, useState } from "react";
import { Icon, cx } from "@/design-system";
import { WARN, hqName } from "../data/teamModel";
import { Chips, Dot, FOCUS } from "./Chips";
import { Avatar } from "./TeamSide";
import { Bar, CARD } from "./TeamStat";
import { STATUSES, farOf, plural, useWidth } from "./teamDrill";

export const Chevron = ({ open }) => <Icon name="chevron-down" size="11px" className={cx("shrink-0 text-ds-muted transition-transform duration-150 ease-out motion-reduce:transition-none", open && "rotate-180")} />;

/* cards two beside each other where there is room: two columns, each with its own height, so one that is open leaves no hole beside it */
export function Two({ from, children }) {
  const ref = useRef(null);
  const all = Children.toArray(children);
  const two = useWidth(ref) >= from && all.length > 1;
  return (
    <div ref={ref} className={two ? "grid grid-cols-2 items-start gap-2" : "flex min-w-0 flex-col gap-2"}>
      {two ? [0, 1].map((c) => <div key={c} className="flex min-w-0 flex-col gap-2">{all.filter((_, i) => i % 2 === c)}</div>) : all}
    </div>
  );
}

/* ---- one BE, to read: nothing to tap in a drop-down (user, 17 Dec 2026). Their own page is in the side list, under their ABM.
   With room one line: the name over the HQ, the bar, how many; on a phone the HQ and the bar stand under the name. The bars start and end
   at the same place on every row, so the list reads as one picture from nothing to all. None yet: the number in red; all: in green ---- */
function Rep({ x, state, p: { id, m, s } }) {
  const [sent, of] = farOf(x, s, true);
  const n = of == null ? sent : Math.min(sent, of);
  const { tone, fill } = STATUSES.find((v) => v.id === state);
  const note = [s.waiting ? <span key="w" className={cx("font-semibold", WARN)}>{plural(s.waiting, "photo")} not sent</span> : null, sent > n ? <span key="x" className="text-ds-secondary">{sent - n} extra</span> : null].filter(Boolean);
  const mid = note.length ? "@[400px]/reps:row-[1/4]" : "@[400px]/reps:row-[1/3]";
  return (
    <li data-person={id} className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 border-t border-line-subtle px-3 py-2 first:border-t-0 @[400px]/reps:grid-cols-[30px_minmax(0,1fr)_34%_58px] @[400px]/reps:gap-x-3 @[400px]/reps:gap-y-0">
      <span className={note.length ? "row-[1/4]" : "row-[1/3]"}>
        <Avatar name={m.name} tone={tone} size={30} />
      </span>
      <span className="col-start-2 row-start-1 min-w-0 text-13 font-semibold leading-[18px] text-heading [overflow-wrap:anywhere]">{m.name}</span>
      <span className={cx("col-start-3 row-start-1 justify-self-end whitespace-nowrap text-12 leading-[18px] tabular-nums text-ds-secondary @[400px]/reps:col-start-4", mid)}>
        <b className="text-14 font-bold leading-[18px]" style={{ color: state === "progress" ? "var(--color-heading)" : fill }}>{n}</b> {of == null ? "sent" : `of ${of}`}
      </span>
      <span className="col-[2/4] row-start-2 flex items-center gap-2 @[400px]/reps:contents">
        <span className="w-[84px] shrink-0 truncate text-12 leading-4 text-ds-secondary @[400px]/reps:col-start-2 @[400px]/reps:row-start-2 @[400px]/reps:w-auto">{hqName(m)}</span>
        {of ? <Bar p={(n / of) * 100} className={cx("h-1.5 flex-1 @[400px]/reps:col-start-3", mid)} /> : null}
      </span>
      {note.length ? <span className="col-start-2 row-start-3 flex gap-2 text-11 leading-[15px]">{note}</span> : null}
    </li>
  );
}
/* the BEs of one ABM in ONE list, from nothing sent to all of it (user: "I am tired of having in progress, completed and not submitted
   separated in the drop-down, do it in a single one; first not submitted, 0 to 10") */
function Reps({ d, ids, show, sort, card = false }) {
  const rows = ids.filter(show).map(d.rowOf).sort(sort);
  return (
    <section aria-label="BEs" className={cx("@container/reps min-w-0", card ? CARD : "overflow-hidden rounded-xl border border-line-subtle bg-surface")}>
      <ul className="m-0 list-none p-0">
        {rows.map((p) => (
          <Rep key={p.id} x={d.x} state={d.stateOf(p.id)} p={p} />
        ))}
      </ul>
    </section>
  );
}

/* ---- a team or a manager that drops down: a card; inside another, a smaller one. The people's and the issues' are the same: the name, a
   figure, (how far,) small figures as Primary's (the word, then how many, always in the same places), and who is inside.
   even: as large inside another as on its own · flat: what is inside are rows, from edge to edge ---- */
export function Drop({ id, attr = "data-branch", name, tier, figure, part = null, figs = null, deep = 0, even = false, flat = false, open, onToggle, children }) {
  const small = deep > 0 && !even;
  return (
    <article {...{ [attr]: id }} className={cx("min-w-0", deep ? "overflow-hidden rounded-xl border bg-surface" : CARD, open ? "!border-[#c7d2fe]" : deep && "border-line-subtle", open && !deep && "!shadow-[0_2px_10px_rgba(37,99,235,0.07)]")}>
      <button type="button" aria-expanded={open} onClick={onToggle} className={cx("flex w-full touch-manipulation flex-col gap-1.5 text-left transition-colors duration-150 hover:bg-sunken active:bg-sunken", small ? "px-3 py-2" : "px-3.5 py-2.5", FOCUS)}>
        <span className="flex w-full min-w-0 items-start gap-2">
          <span className={cx("min-w-0 flex-1 [overflow-wrap:anywhere]", small ? "leading-[18px]" : "leading-5")}>
            <b className={cx("font-bold text-heading", small ? "text-13 leading-[18px]" : "text-14 leading-5")}>{name}</b>
            {tier ? <span className="ml-1.5 whitespace-nowrap text-12 leading-none text-ds-secondary">{tier}</span> : null}
          </span>
          <span className={cx("shrink-0 whitespace-nowrap tabular-nums text-12 text-ds-secondary", small ? "leading-[18px]" : "leading-5")}>
            <b className={cx("font-bold text-heading", small ? "text-13 leading-[18px]" : "text-16 leading-5")}>{figure[0].toLocaleString("en-IN")}</b> {figure[1]}
          </span>
          <span className={cx("grid place-items-center", small ? "h-[18px]" : "h-5")}>
            <Chevron open={open} />
          </span>
        </span>
        {part == null ? null : <Bar p={part} className={cx("w-full", deep ? "h-1" : "h-1.5")} />}
        {figs ? (
          <span className="grid w-full grid-cols-[repeat(3,minmax(max-content,1fr))] gap-x-2.5">
            {figs.map((v) => (
              <span key={v.id} className="flex min-w-0 flex-col">
                <span className="truncate text-11 leading-[15px] text-ds-secondary">{v.label}</span>
                <span className={cx("flex items-center gap-1.5 text-13 font-bold leading-[17px] tabular-nums", v.n ? "text-heading" : "text-ds-secondary")}>
                  {!v.n ? null : v.icon ? <Icon name={v.icon} size="11px" style={{ color: v.fill }} /> : <Dot c={v.fill} />}
                  {v.n}
                </span>
              </span>
            ))}
          </span>
        ) : null}
      </button>
      {open ? <div className={cx("border-t border-line-subtle", !flat && "flex flex-col gap-2 bg-[#fafbfd]", !flat && (deep ? "p-1.5" : "p-2"))}>{children}</div> : null}
    </article>
  );
}
function Branch({ d, g, deep = 0, tree }) {
  const [n, of] = farOf(d.x, g.s);
  return (
    <Drop id={g.id} name={g.name} tier={g.tier} figure={[n, `of ${of.toLocaleString("en-IN")}`]} part={(n / Math.max(1, of)) * 100} figs={STATUSES.map((v) => ({ ...v, n: g.reps.filter((id) => d.stateOf(id) === v.id).length }))} deep={deep} open={tree.isOpen(g.id)} onToggle={() => tree.toggle(g.id)}>
      <Level d={d} at={g} deep={deep + 1} tree={tree} />
    </Drop>
  );
}
/* what is inside: the managers (under the name of their own, where there are several), then the BEs with nobody between */
function Level({ d, at, deep = 0, tree }) {
  const kids = at.kids.filter((g) => g.reps.some(tree.show)).sort(tree.sort);
  const heads = [...new Map(kids.map((g) => [g.head?.id || "", g.head])).values()];
  const loose = at.loose.filter(tree.show);
  return (
    <>
      {heads.map((h) => (
        <section key={h?.id || "all"} aria-label={h?.name} className="flex min-w-0 flex-col gap-1.5">
          {h ? (
            <h3 className="m-0 px-1 pt-0.5 text-12 font-semibold leading-4 text-ds-secondary">
              {h.name} <span className="font-medium">{h.tier}</span>
            </h3>
          ) : null}
          <Two from={deep ? Infinity : 760}>
            {kids
              .filter((g) => (g.head?.id || "") === (h?.id || ""))
              .map((g) => (
                <Branch key={g.id} d={d} g={g} deep={deep} tree={tree} />
              ))}
          </Two>
        </section>
      ))}
      {loose.length ? <Reps d={d} ids={loose} show={tree.show} sort={tree.sort} card={!deep} /> : null}
    </>
  );
}

/* ---- the order: who is furthest behind first, as Primary. A team by what is in of what is needed, a BE by what they sent (over their
   target too) ---- */
const part = (v) => (v.m && v.s.rx ? v.s.pres : v.s.sent) / Math.max(1, v.s.total || 1) || 0;
const az = (a, b) => a.name.localeCompare(b.name);
const SORTS = [
  { id: "low", label: "Lowest first", by: (a, b) => part(a) - part(b) || az(a, b) },
  { id: "high", label: "Highest first", by: (a, b) => part(b) - part(a) || az(a, b) },
  { id: "az", label: "A–Z", by: az },
];

/* f: the filter (kept by the page from place to place) */
export function TeamTree({ d, f, onFilter }) {
  const [order, setOrder] = useState(0);
  const [turned, setTurned] = useState({}); /* opened or shut by hand */
  const sort = SORTS[order];
  const at = f && d.counts[f] ? f : "all";
  const show = (id) => at === "all" || d.stateOf(id) === at;
  const auto = at !== "all"; /* all shut: a tap opens one step (user: "I should see only the RBM; when I click the drop-down, the ABMs") */
  const isOpen = (id) => turned[`${at}|${id}`] ?? auto;
  const tree = { show, sort: sort.by, isOpen, toggle: (id) => setTurned({ ...turned, [`${at}|${id}`]: !isOpen(id) }) };
  return (
    <div data-tree="" className="flex shrink-0 flex-col gap-2">
      <Chips label="Show" at={at} onPick={(id) => onFilter(id === "all" ? null : id)} items={[{ id: "all", label: "All", n: d.scope.length }, ...STATUSES.filter((v) => d.counts[v.id]).map((v) => ({ id: v.id, label: v.label, n: d.counts[v.id], dot: v.fill }))]}>
        {d.scope.length > 1 ? (
          <button type="button" aria-label={`Sorted: ${sort.label}. Change`} onClick={() => setOrder((order + 1) % SORTS.length)} className="relative inline-flex h-8 shrink-0 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-full border border-[#d0d5dd] bg-surface px-3 text-12 font-medium text-ds-secondary outline-none transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-1.5 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand">
            <Icon name="sort-alt" size="11px" />
            {sort.label}
          </button>
        ) : null}
      </Chips>
      <Level d={d} at={d.tree} tree={tree} />
    </div>
  );
}
