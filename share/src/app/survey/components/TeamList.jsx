"use client";

/* THE PAGE'S LISTS (16 Dec 2026):
 *     Board     at every step over a person: who has not submitted, who is in progress, by name, two in a row (a few people: a
 *               line each). On a phone one card with a sliding switch for the two; with room both at once; the one tapped
 *               at the foot of the side list (completed too). Over the names, how far those people are together. The names are to read; the first few, "See all" opens the rest
 *     Rx        the prescriptions, as the items of an order (Blinkit): a doctor once, then a row for each prescription with the top
 *               of its own photo, "Prescription 2", the day on it, and the quantity in the green box of the card it opens.
 *               Found is the rule, so only what is NOT is said. Only on a person's own page: they send them, so it is the last step. On a computer the
 *               one tapped stays open beside the list */

import { useState } from "react";
import { Icon, cx } from "@/design-system";
import { WARN, dayOf, fullDate, hqName } from "../data/teamModel";
import { usePhotos, useSeen } from "./TeamPhotos";
import { Avatar, Count } from "./TeamSide";
import { Bar, CARD, HEAD, PILL, Slide, Sum, TITLE } from "./TeamStat";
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
/* the day written on it. Worth a look (amber): none, another year than it was sent in, or a day still to come */
function dateOn({ ph, r }) {
  if (!ph.date) return ["No date on it", true];
  const on = dayOf(ph.date);
  const says = fullDate(on, r.day);
  return says ? [`Dated ${says}`, / \d{4}$/.test(says) || on > r.day] : [`Dated ${ph.date}`, true];
}
/* one prescription (16 Dec 2026, user: "I don't like how the prescriptions look in the list"; what is written is "random", "Once a
   week" is no name): the top of its photo, large enough to tell one from another; its name, "Prescription 2"; the day on it; the
   quantity in the same green box as on the card it opens, where the rest is. Two lines, the same on every row. A doctor with one
   prescription is that one row, under their own name */
function Line({ x, v, on, name, onOpen }) {
  const { r, ph, i } = v;
  const [dated, odd] = dateOn(v);
  return (
    <button type="button" data-peek={v.key} aria-current={on ? "true" : undefined} onClick={() => onOpen(v)} aria-label={`${spokenRx(x, v).replace(/ Open$/, "")} ${dated}. Open`} className={cx("flex w-full min-w-0 touch-manipulation items-center gap-2 rounded-xl p-1.5 text-left transition-colors duration-150 @[270px]/rx:gap-2.5 @[330px]/rx:gap-3", on ? "bg-brand-tint" : "hover:bg-sunken active:bg-brand-tint-weak", FOCUS)}>
      <Photo r={r} ph={ph} className={cx("h-[52px] w-[42px] rounded-lg ring-1 @[270px]/rx:w-[52px] @[330px]/rx:w-[70px]", on ? "ring-brand" : "ring-line")} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="text-13 font-semibold leading-[19px] text-heading [overflow-wrap:anywhere] @[270px]/rx:text-14">{name || `Prescription ${i + 1}`}</b>
        <span className="flex flex-wrap gap-x-2 text-12 leading-4 text-ds-secondary">
          {ph.found ? null : <span className={cx("font-medium", WARN)}>{`No ${x.product} on it`}</span>}
          <span className={cx("whitespace-nowrap", odd && cx("font-medium", WARN))}>{dated}</span>
          {name ? <span className="whitespace-nowrap">Sent {r.sent}</span> : null}
        </span>
      </span>
      {ph.found && ph.qty != null ? (
        <span className="flex w-10 shrink-0 flex-col items-center rounded-xl bg-[var(--team-done)] py-1 text-approved-text @[270px]/rx:w-[58px]">
          <b className="text-16 font-bold leading-5 tabular-nums">{ph.qty}</b>
          <span className="text-11 leading-[14px]">
            Q<span className="hidden @[270px]/rx:inline">uanti</span>ty
          </span>
        </span>
      ) : null}
    </button>
  );
}
/* a doctor: the name once and when, then their prescriptions */
function Doctor({ x, v, openKey, onOpen }) {
  const { r, items } = v;
  const one = items.length === 1;
  return (
    <section aria-label={r.name} className="border-t border-line-subtle px-2 py-1.5 first-of-type:border-t-0">
      {one ? null : (
        <header className="flex flex-wrap items-baseline justify-between gap-x-2 px-1.5 pb-0.5 pt-1">
          <h4 className="m-0 min-w-0 text-14 font-bold leading-5 text-heading [overflow-wrap:anywhere]">{r.name}</h4>
          <span className="whitespace-nowrap text-12 leading-[18px] text-ds-secondary">Sent {r.sent}</span>
        </header>
      )}
      <div className={cx("grid", !one && "@[620px]/rx:grid-cols-2 @[620px]/rx:gap-x-3")}>
        {items.map((it) => (
          <Line key={it.key} x={x} v={it} on={it.key === openKey} name={one ? r.name : ""} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
function Rx({ x, list, openKey = null, onOpen }) {
  return (
    <section aria-label="Prescriptions" className={cx("@container/rx", CARD)}>
      <header className={HEAD}>
        <h3 className={TITLE}>Prescriptions</h3>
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
    <div data-board="" className={cx("shrink-0", both && shown.length > 1 ? "grid grid-cols-2 items-start gap-3" : "", !both && CARD)}>
      {tabs ? (
        <Slide label="Reps" attr="data-tab-status" items={main.map((v) => ({ id: v.id, label: v.label, controls: `reps-${v.id}`, count: <Count v={v} n={v.rows.length} tight /> }))} at={at} onPick={onAsk} />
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
