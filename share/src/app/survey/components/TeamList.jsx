"use client";

/* THE PAGE'S LISTS (16 Dec 2026):
 *     Board     at every step over a person: who has not submitted, who is in progress, by name, two in a row (a few people: a
 *               line each). On a phone one card with a sliding switch for the two; with room both at once; the one tapped
 *               at the foot of the side list (completed too). Over the names, how far those people are together. The names are to read; the first few, "See all" opens the rest
 *     Rx        the prescriptions, as the items of an order (Blinkit): a doctor once, then a row for each prescription with its
 *               own small photo, what is written on it and the quantity on green, as on the card it opens. Found is the rule, so
 *               only what is NOT is said. Only on a person's own page: they send them, so it is the last step. On a computer the
 *               one tapped stays open beside the list */

import { useState } from "react";
import { Icon, cx } from "@/design-system";
import { WARN, dayOf, fullDate, hqName } from "../data/teamModel";
import { usePhotos, useSeen } from "./TeamPhotos";
import { Avatar, Count } from "./TeamSide";
import { Bar, CARD, HEAD, PILL, Sum, TITLE } from "./TeamStat";
import { farOf, plural } from "./teamDrill";

const REST = "color-mix(in srgb, var(--border-default) 75%, var(--surface-card))";
const FOCUS = "outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]";

/* ---- a prescription ---- */
function Photo({ r, ph, className }) {
  const [ref, seen] = useSeen();
  const src = usePhotos(seen && ph.url ? [{ response: r.id, url: ph.url }] : [])(ph.url);
  return (
    <span ref={ref} className={cx("grid shrink-0 place-items-center overflow-hidden bg-sunken text-ds-muted", className)}>
      {src && src !== "err" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full object-cover object-top" />
      ) : src === "err" ? (
        <Icon name="image" size="16px" />
      ) : null}
    </span>
  );
}
const spokenRx = (x, { r, ph, i, n }) => `${r.name}${n > 1 ? `, prescription ${i + 1} of ${n}` : ""}, ${x.short} ${ph.found ? `found${ph.qty != null ? `, quantity ${ph.qty}` : ""}` : "not found"}. Open`;
/* what is worth a look on one: no date on it, or another day than it was sent */
function noteOf({ ph, r }) {
  if (!ph.found) return null;
  if (!ph.date) return "No date on it";
  const on = dayOf(ph.date);
  return on === r.day ? null : `Dated ${fullDate(on, r.day) || ph.date}`;
}
/* one prescription, as an item of an order: its own photo, what is written on it, the quantity. A doctor with one prescription is
   that one row, with their name on top */
function Line({ x, v, on, name, when, pick, onOpen }) {
  const { r, ph } = v;
  const note = noteOf(v);
  const text = ph.found ? ph.line || x.product : `No ${x.product} on it`;
  return (
    <button type="button" data-peek={v.key} aria-current={on ? "true" : undefined} onClick={() => onOpen(v)} aria-label={spokenRx(x, v)} className={cx("group/line flex w-full min-w-0 touch-manipulation items-center gap-2.5 rounded-xl p-1.5 @[330px]/rx:gap-3 text-left transition-colors duration-150", on ? "bg-brand-tint" : "hover:bg-sunken active:bg-brand-tint-weak", FOCUS)}>
      <Photo r={r} ph={ph} className={cx("h-[48px] w-[40px] rounded-lg ring-1", on ? "ring-brand" : "ring-line")} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        {name ? <b className="text-14 font-semibold leading-[19px] text-heading [overflow-wrap:anywhere]">{name}</b> : null}
        <span className={cx("line-clamp-2 [overflow-wrap:anywhere] [text-wrap:balance]", name ? "text-13 leading-[17px]" : "text-13 font-medium leading-[18px] @[330px]/rx:text-14 @[330px]/rx:leading-[19px]", ph.found ? (name ? "text-ds-secondary" : "text-heading") : WARN)}>{text}</span>
        {when || note ? (
          <span className="flex flex-wrap gap-x-2 text-12 leading-4 text-ds-secondary">
            {when ? <span>{r.sent}</span> : null}
            {note ? <span className={cx("font-medium", WARN)}>{note}</span> : null}
          </span>
        ) : null}
      </span>
      {ph.found && ph.qty != null ? <span className={cx(PILL, "h-7 min-w-9 bg-[var(--team-done)] px-2 text-14 text-approved-text")}>{ph.qty}</span> : <span className={cx(PILL, "h-7 min-w-9 bg-[var(--team-plain)] px-2 text-14 text-ds-secondary")}>–</span>}
      {pick ? null : (
        <span className="-ml-1 hidden shrink-0 @[330px]/rx:inline-flex">
          <Icon name="chevron-right" size="10px" style={{ color: "var(--ds-text-muted)" }} />
        </span>
      )}
    </button>
  );
}
/* a doctor: the name once and when, then their prescriptions */
function Doctor({ x, v, openKey, onOpen }) {
  const { r, items } = v;
  const one = items.length === 1;
  const sameDay = items.every((it) => it.r.sent === r.sent);
  return (
    <section aria-label={r.name} className="border-t border-line-subtle px-2 py-1.5 first-of-type:border-t-0">
      {one ? null : (
        <header className="flex items-baseline justify-between gap-2 px-1.5 pb-0.5 pt-1">
          <h4 className="m-0 min-w-0 text-14 font-bold leading-5 text-heading [overflow-wrap:anywhere]">{r.name}</h4>
          {sameDay ? <span className="shrink-0 whitespace-nowrap text-12 leading-[18px] text-ds-secondary">{r.sent}</span> : null}
        </header>
      )}
      <div className={cx("grid", !one && "@[620px]/rx:grid-cols-2 @[620px]/rx:gap-x-3")}>
        {items.map((it) => (
          <Line key={it.key} x={x} v={it} on={it.key === openKey} name={one ? r.name : ""} when={one || !sameDay} pick={openKey != null} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
function Rx({ x, list, openKey = null, onOpen }) {
  return (
    <section aria-label="Prescriptions" className={cx("@container/rx", CARD)}>
      <header className={cx(HEAD, "justify-between")}>
        <h3 className={TITLE}>Prescriptions</h3>
        <span className="text-12 text-ds-secondary">Quantity</span>
      </header>
      {list.map((v) => (
        <Doctor key={v.r.id} x={x} v={v} openKey={openKey} onOpen={onOpen} />
      ))}
    </section>
  );
}
/* a survey with questions: one distributor / person / check-in a row; no photo to open, so the line says it all */
function Answers({ x, list }) {
  return (
    <ul aria-label="Answers" className={cx("m-0 list-none divide-y divide-line-subtle p-0", CARD)}>
      {list.map(({ r }) => {
        const ok = r.status === "sent";
        return (
          <li key={r.id} className="flex min-h-12 min-w-0 items-center gap-2.5 px-3 py-1.5">
            <Icon name={ok ? "check-circle" : "clock"} size="14px" className={cx("shrink-0", ok ? "text-approved-text" : "text-ds-muted")} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-14 font-semibold leading-5 text-heading">{r.name}</span>
              {ok ? <span className="truncate text-12 leading-4 text-ds-secondary">{[plural(r.answers, "answer"), r.photos ? plural(r.photos, "photo") : ""].filter(Boolean).join(" · ")}</span> : null}
            </span>
            <span className="shrink-0 text-12 text-ds-secondary">{ok ? r.sent : x.left < 0 ? "Not sent" : "To do"}</span>
          </li>
        );
      })}
    </ul>
  );
}
export function Uploads({ d, openKey = null, onOpen }) {
  const { x, at, rep } = d;
  const list = d.answersOf(rep);
  if (!list.length) return <Empty icon="camera" title={x.self ? "Nothing sent yet" : `${at.name} has sent nothing${x.left < 0 ? "" : " yet"}`} />;
  return x.kind === "rx" ? <Rx key={rep} x={x} list={list} openKey={openKey} onOpen={(v) => onOpen({ rep, key: v.key })} /> : <Answers x={x} list={list} />;
}

/* ---- the people of a status, two in a row (user: "an easy way for the not submitted and in progress"). To read: a name takes you
   nowhere. Who has not submitted: the name and the HQ. Who is in progress: how many of how many, and that as a thin bar ---- */
const FEW = 8;
function Person({ x, v, big, p: { m, s } }) {
  const [sent, of] = farOf(x, s, true);
  const n = of == null ? sent : Math.min(sent, of);
  return (
    <li data-person={m.id} className="@container/cell min-w-0">
      <div className={cx("flex min-w-0 py-1.5", big ? "items-center gap-2.5" : "items-start gap-2")}>
        <Avatar name={m.name} tone={v.tone} size={big ? 38 : 28} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={cx("line-clamp-2 text-heading [overflow-wrap:anywhere]", big ? "text-14 font-semibold leading-[19px]" : "text-13 font-medium leading-[17px]")}>{m.name}</span>
          <span className="flex min-w-0 items-baseline justify-between gap-1.5 text-12 leading-4 text-ds-secondary">
            <span className={cx("truncate", n > 0 && "hidden @[160px]/cell:inline")}>{hqName(m)}</span>
            {n ? (
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                <b className="font-bold text-heading">{n}</b>
                {of == null ? " sent" : ` of ${of}`}
                {sent > n ? `, ${sent - n} extra` : ""}
              </span>
            ) : null}
          </span>
          {n && of ? <Bar p={(n / of) * 100} className="mt-1 h-1" /> : null}
          {s.waiting ? <span className={cx("text-11 font-semibold leading-[15px]", WARN)}>{plural(s.waiting, "photo")} not sent</span> : null}
        </div>
      </div>
    </li>
  );
}
function People({ x, v, big }) {
  const [all, setAll] = useState(false);
  const long = v.rows.length > FEW + 1;
  const cut = long && !all;
  return (
    <>
      <ul className={cx("m-0 grid list-none gap-x-2 p-0 px-3 pb-2 pt-0.5 @[290px]/group:px-3.5 @[320px]/group:gap-x-4", !big && "@[230px]/group:grid-cols-2 @[640px]/group:grid-cols-3")}>
        {(cut ? v.rows.slice(0, FEW) : v.rows).map((p) => (
          <Person key={p.id} x={x} v={v} big={big} p={p} />
        ))}
      </ul>
      {long ? (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cx("flex h-10 w-full items-center justify-center gap-1.5 border-t border-line-subtle text-13 font-semibold text-brand-text transition-colors hover:bg-sunken", FOCUS)}>
          {all ? "Show less" : `See all ${v.rows.length}`}
          <Icon name={all ? "chevron-up" : "chevron-down"} size="9px" />
        </button>
      ) : null}
    </>
  );
}
/* Which lists show. As it starts, who is not completed: narrow, one card with a sliding switch for the two, so neither stands under
   the other; with room (both) beside each other. One asked for, on the switch or at the foot of the side list: that list. It changes
   the names and the line over them, NOTHING else (user: "switching here changes every stat, fix that") */
export function Board({ d, both, asked, onAsk }) {
  const { x, board } = d;
  const main = board.filter((v) => v.id !== "done" || board.length === 1);
  const one = board.find((v) => v.id === asked);
  const shown = one ? [one] : both ? main : [main[0]];
  const at = main.indexOf(shown[0]);
  const tabs = !both && main.length > 1 && at >= 0;
  const back = both && one && (main.length > 1 || at < 0);
  const big = (at < 0 ? shown : main).every((v) => v.rows.length <= 3); /* a few people: a line each, larger */
  const sums = board.length > 1 && (x.kind !== "rx" || x.target > 0); /* one list only: the card on top says it */
  return (
    <div data-board="" className={cx("shrink-0", both && shown.length > 1 ? "grid grid-cols-2 items-start gap-3" : "@container/board", !both && CARD)}>
      {tabs ? (
        <div role="tablist" aria-label="Reps" className="relative m-1 grid grid-cols-2 rounded-xl bg-[var(--team-track)] p-1 @[230px]/board:m-1.5">
          <i aria-hidden="true" className={cx("absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg bg-surface shadow-[0_1px_3px_rgba(16,24,40,0.14)] transition-transform duration-200 ease-out motion-reduce:transition-none")} style={{ transform: `translateX(${at * 100}%)` }} />
          {main.map((v, i) => (
            <button key={v.id} type="button" role="tab" data-tab-status={v.id} aria-selected={i === at} aria-controls={`reps-${v.id}`} onClick={() => onAsk(v.id)} className={cx("relative flex h-9 min-w-0 touch-manipulation items-center justify-center gap-1 rounded-lg text-11 font-semibold transition-colors duration-150 before:absolute before:-inset-y-1 before:inset-x-0 @[230px]/board:text-13 @[270px]/board:gap-1.5", i === at ? "text-heading" : "text-ds-secondary hover:text-heading", FOCUS)}>
              <span className="whitespace-nowrap">{v.label}</span>
              <Count v={v} n={v.rows.length} tight />
            </button>
          ))}
        </div>
      ) : null}
      {shown.map((v) => (
        <section key={v.id} id={`reps-${v.id}`} aria-label={v.label} className={cx("@container/group min-w-0", both && CARD)}>
          {tabs ? null : (
            <header className={HEAD}>
              <h3 className={TITLE}>{v.label}</h3>
              <Count v={v} n={v.rows.length} />
              {back ? (
                <button type="button" onClick={() => onAsk(null)} className={cx("-my-1 -mr-2 ml-auto h-8 rounded-lg px-2 text-13 font-semibold text-brand-text transition-colors hover:bg-sunken", FOCUS)}>
                  Back
                </button>
              ) : null}
            </header>
          )}
          {sums ? <Sum x={x} s={v.s} /> : null}
          <People x={x} v={v} big={big} />
        </section>
      ))}
    </div>
  );
}

/* ---- nothing to show: say so ---- */
function Empty({ icon, title, tone }) {
  return (
    <div className="flex flex-col items-center gap-3 px-3 py-10 text-center">
      <span aria-hidden="true" className="grid size-12 place-items-center rounded-full text-heading" style={{ background: tone ? `color-mix(in srgb, ${tone} 16%, var(--surface-card))` : REST }}>
        <Icon name={icon} size="18px" />
      </span>
      <b className="text-16 font-bold leading-5 text-heading">{title}</b>
    </div>
  );
}
