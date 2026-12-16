"use client";

/* THE ISSUES: A SMALL BUTTON BESIDE THE SURVEYS, AND ONE PANEL FROM IT (16 Dec 2026, user: "drop-down based, and it can be shrunk";
 * "it takes up more space"; "a modern, better, compact UI"; "make it in a better UI") — what was reported to Survey Center in this
 * survey. The button stands at the end of the surveys' own row, an icon over its word: no line and no room of its own anywhere.
 *
 *     ‹  OPD - CALBRIT 60K   D-Rise Gold…  │ ⚑②        the number: new for you (red, or blue for an answer that is good), else
 *        4/10 sent           6/8 sent       │Issues      how many are open (amber). None: greyed
 *
 *     ┌──────────────────────────────┐   the list: on a phone it comes up from the bottom, on a computer it drops from the button.
 *     │ Issues                     × │   A row: a round mark in the colour of where it is, who and when, where it is and one fact
 *     │ 2 open · 3 closed            │   (for a manager whose it is), what is new first
 *     │ (×) Dr Rekha Pai    40 min › │
 *     │     Not uploaded · Duplicate•│   A tap: its swipe card grows out of the row, as a prescription's does (TeamIssuePeek; user:
 *     │ (➤) Dr Latha N…     12 min › │   "for issues also, is a peek card view possible?"), and goes back into it
 *     │     Sent · Duplicate found   │
 *     └──────────────────────────────┘
 *
 * A rep: their own. A manager: those of the people in the place they are in. Nothing is raised here: Report is on the photo where
 * the problem happens. */

import { useRef, useState } from "react";
import { Icon, Popover, Sheet, cx } from "@/design-system";
import { useIsDesktop } from "@/design-system/base/useOverlayRoot";
import { IssuePeek } from "./TeamIssuePeek";
import { PILL } from "./TeamStat";
import { Mark, QUIET, TYPES, isDone, issueType, lookOf, reasonOf, standing, when } from "./Tickets";

/* a clock time or a day; within the hour how long ago */
const at = (v) => when(v).replace(/^(\d+)m$/, "$1 min");
const FOCUS = "outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]";
const FEW = 6;
const newest = (a, b) => String(b.last_at || "").localeCompare(String(a.last_at || ""));

/* the parts of the panel where it drops from the button (on a phone they are the Sheet's own) */
const DROP = {
  Title: ({ className, ...rest }) => <Popover.Title className={cx("ds-sheet__title", className)} {...rest} />,
  Close: ({ className, ...rest }) => (
    <Popover.Close aria-label="Close" className={cx("ds-sheet__close", className)} {...rest}>
      <i className="pi pi-times" aria-hidden="true" />
    </Popover.Close>
  ),
  Body: ({ className, ...rest }) => <div className={cx("ds-sheet__body ds-scrollbar", className)} {...rest} />,
};

function Row({ t, rep, named, onPick }) {
  const look = lookOf(t);
  const fresh = rep && isDone(t) && Boolean(t.unread); /* (a manager has not "read" most of them: nothing is new to them) */
  const who = t.doctor_name || t.subject;
  /* one fact more: whose it is; to the rep why, or what Survey Center asks */
  const type = TYPES[issueType(t)].label;
  const fact = named ? t.employee_name : isDone(t) ? reasonOf(t) || type : standing(t) === "you" && t.last_text ? `“${t.last_text}”` : type;
  return (
    <li className="group/row">
      <button type="button" data-issue={t.name} onClick={() => onPick(t)} aria-label={`${who}. ${look.word}${fact ? `, ${fact}` : ""}. ${at(look.at)}${fresh ? ". New" : ""}. Open`} className={cx("flex w-full min-w-0 touch-manipulation items-center gap-3 pl-4 text-left transition-colors duration-150 hover:bg-sunken active:bg-sunken", FOCUS)}>
        <Mark look={look} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 border-t border-line-subtle py-2.5 pr-4 group-first/row:border-t-transparent">
          <span className="flex min-w-0 items-center gap-2">
            <b className={cx("min-w-0 flex-1 truncate text-[15px] leading-5 text-heading", fresh ? "font-bold" : "font-semibold")}>{who}</b>
            <span className="shrink-0 text-12 leading-4 tabular-nums text-ds-secondary">{at(look.at)}</span>
            <Icon name="chevron-right" size="10px" className="-ml-0.5 shrink-0 text-ds-muted" />
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-13 leading-[18px]">
            <span className="shrink-0 font-semibold" style={{ color: look.tone.ink }}>{look.word}</span>
            {fact ? <span className="min-w-0 flex-1 truncate text-ds-secondary">{fact}</span> : null}
            {fresh ? <i aria-hidden="true" className="ml-auto size-2 shrink-0 rounded-full bg-brand" /> : null}
          </span>
        </span>
      </button>
    </li>
  );
}
/* every one in one list, what needs a look first: the first few, "See all" the rest */
function List({ ui: Ui, list, sum, ...row }) {
  const [all, setAll] = useState(false);
  const long = list.length > FEW + 1;
  return (
    <>
      <div className="ds-sheet__head !flex !items-center !gap-2 !border-b-0 !px-4 !pb-1 !pt-2.5">
        <div className="flex min-w-0 flex-1 flex-col">
          <Ui.Title className="!text-[17px] !font-bold !leading-6" style={{ fontFamily: "inherit" }}>
            Issues
          </Ui.Title>
          <span className="text-13 leading-[18px] tabular-nums text-ds-secondary">{sum}</span>
        </div>
        <Ui.Close className="relative !m-0 !size-8 bg-sunken !text-[12px] before:absolute before:-inset-1.5" />
      </div>
      <Ui.Body className={cx("!px-0 !pb-2 !pt-0", QUIET)}>
        <ul aria-label="Issues" className="m-0 list-none p-0">
          {(long && !all ? list.slice(0, FEW) : list).map((t) => (
            <Row key={t.name} t={t} {...row} />
          ))}
        </ul>
        {long ? (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cx("flex h-11 w-full items-center justify-center gap-1.5 border-t border-line-subtle text-13 font-semibold text-brand-text transition-colors hover:bg-sunken", FOCUS)}>
            {all ? "Show less" : `See all ${list.length}`}
            <Icon name={all ? "chevron-up" : "chevron-down"} size="9px" />
          </button>
        ) : null}
      </Ui.Body>
    </>
  );
}
/* items: this survey's, of the people in the place (null: not read yet) · rep: they are your own · named: say whose each one is ·
   look: the colours and the font of the page, which the panel stands outside of · onRead: one was opened · onPhoto: to the survey, for a new photo */
export function Issues({ api, items, rep = false, named = false, look, onRead, onPhoto = null }) {
  const desktop = useIsDesktop();
  const [shown, setShown] = useState(false);
  const [view, setView] = useState(null); /* the issue whose card is open, over the list */
  const listRef = useRef(null);
  const all = items || [];
  const fresh = rep ? all.filter((t) => isDone(t) && t.unread) : [];
  const [held] = useState(() => new Set()); /* new since the page was opened: it keeps its place once it is read */
  fresh.forEach((t) => held.add(t.name));
  const shape = "relative flex w-[54px] shrink-0 touch-manipulation flex-col items-center justify-center gap-[3px] self-stretch border-l border-line text-11 font-semibold leading-[13px] outline-none transition-colors duration-150";
  if (!all.length)
    return (
      <span aria-label={items ? "No issues" : "Issues"} title={items ? `No issues${rep ? ". Report is on the photo" : ""}` : undefined} className={cx(shape, "!font-medium text-ds-muted")}>
        <Icon name="flag" size="15px" />
        Issues
      </span>
    );
  const rank = (t) => (!isDone(t) && standing(t) === "you" ? 0 : held.has(t.name) ? 1 : isDone(t) ? 3 : 2);
  const list = [...all].sort((a, b) => rank(a) - rank(b) || newest(a, b));
  const open = all.filter((t) => !isDone(t));
  const asks = rep ? open.filter((t) => standing(t) === "you").length : 0;
  const closed = all.length - open.length;
  const bad = asks > 0 || fresh.some((t) => standing(t) === "no");
  const news = asks + fresh.length;
  const says = [
    [asks, `${asks} need${asks === 1 ? "s" : ""} your reply`],
    [fresh.length, `${fresh.length} new answer${fresh.length === 1 ? "" : "s"}`],
    [open.length - asks, `${open.length - asks} open`],
    [closed - fresh.length, `${closed - fresh.length} closed`],
  ].filter(([n]) => n);
  const trigger = {
    "data-issues": "",
    "aria-label": `Issues: ${says.map(([, say]) => say).join(", ")}`,
    title: "Issues",
    className: cx(shape, "focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]", shown ? "bg-brand-tint text-brand-text" : "text-heading hover:bg-sunken"),
    children: (
      <>
        <span className="relative">
          <Icon name="flag" size="15px" />
          {news || open.length ? <span className={cx(PILL, "absolute -top-2 left-2.5 h-[17px] min-w-[17px] px-1 text-11 leading-none ring-2 ring-surface", news ? (bad ? "bg-danger-fill text-white" : "bg-brand text-on-brand") : "bg-[var(--team-going)] text-[var(--status-pending)]")}>{news || open.length}</span> : null}
        </span>
        Issues
      </>
    ),
  };
  /* while a card is open the list stays under it, whatever is tapped: the card goes back into its row */
  const onOpen = (o) => {
    if (o || !view) setShown(o);
  };
  const panel = (
    <div ref={listRef} className="flex min-h-0 flex-1 flex-col">
      <List
        ui={desktop ? DROP : Sheet}
        list={list}
        sum={[open.length && `${open.length} open`, closed && `${closed} closed`].filter(Boolean).join(" · ")}
        rep={rep}
        named={named}
        onPick={(t) => setView(t.name)}
      />
    </div>
  );
  const card = (
    <IssuePeek
      api={api}
      list={list}
      at={view}
      root={listRef}
      look={look}
      onAt={setView}
      onRead={onRead}
      onPhoto={
        onPhoto
          ? () => {
              setView(null);
              setShown(false);
              onPhoto();
            }
          : null
      }
    />
  );
  if (desktop)
    return (
      <>
        <Popover.Root open={shown} onOpenChange={onOpen} backName="survey-issues">
          <Popover.Trigger {...trigger} />
          <Popover.Portal>
            <Popover.Positioner surface="app" side="bottom" align="end">
              <Popover.Popup aria-label="Issues" style={look?.style} className={cx("flex max-h-[min(640px,var(--available-height))] w-[400px] flex-col overflow-hidden rounded-2xl text-heading shadow-[0_18px_48px_-12px_rgba(16,24,40,0.28),0_2px_6px_rgba(16,24,40,0.06)] transition-[opacity,scale] duration-150 ease-out data-[ending-style]:scale-95 data-[starting-style]:scale-95 motion-reduce:transition-none", look?.className)}>
                {panel}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
        {card}
      </>
    );
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={shown} onClick={() => onOpen(true)} {...trigger} />
      <Sheet.Root open={shown} onOpenChange={onOpen}>
        <Sheet.Popup surface="app" aria-label="Issues" {...look}>
          {panel}
        </Sheet.Popup>
      </Sheet.Root>
      {card}
    </>
  );
}
