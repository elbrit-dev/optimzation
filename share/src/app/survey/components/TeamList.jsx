"use client";

/* WHAT ONE PERSON SENT (16 Dec 2026; the people over them are TeamTree's):
 *     Rx        the prescriptions by doctor, each a drop-down (17 Dec 2026, user: "bring the doctors as a drop-down, the total quantity
 *               there, then when I click it, this view"):
 *
 *                   Dr Naveen Joshi                    ( 12 )  ⌃      how many, when, and the quantity of all of them
 *                   2 prescriptions  Sent 16 Dec      Quantity
 *                   [photo]  Prescription 1            (  8 )         open: as the items of an order (Blinkit), a row for each with
 *                            Dated 16 Dec             Quantity        the top of its own photo, the day on it and its quantity,
 *                   [photo]  Prescription 2            (  4 )         the numbers under their total
 *
 *               Found is the rule, so only what is NOT is said. Only on a person's own page: they send them, so it is the last step.
 *               On a computer the one tapped stays open beside the list, and the doctor it is of is the one that is open */

import { useState } from "react";
import { Icon, cx } from "@/design-system";
import { WARN, dayOf, fullDate } from "../data/teamModel";
import { usePhotos, useSeen } from "./TeamPhotos";
import { CARD, HEAD, TITLE } from "./TeamStat";
import { Chevron } from "./TeamTree";
import { plural } from "./teamDrill";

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
/* a quantity, on the green it has on the card a prescription opens */
const Qty = ({ n }) => (
  <span className="flex w-10 shrink-0 flex-col items-center rounded-xl bg-[var(--team-done)] py-1 text-approved-text @[270px]/rx:w-[58px]">
    <b className="text-16 font-bold leading-5 tabular-nums">{n.toLocaleString("en-IN")}</b>
    <span className="text-11 font-normal leading-[14px]">
      Q<span className="hidden @[270px]/rx:inline">uanti</span>ty
    </span>
  </span>
);
const ROW = "flex w-full min-w-0 touch-manipulation items-center gap-2 rounded-xl p-1.5 text-left transition-colors duration-150 @[270px]/rx:gap-2.5 @[330px]/rx:gap-3";
const TURN = "grid w-[11px] shrink-0 place-items-center"; /* where the arrow of the drop-down stands: the quantities under it keep clear of it, so they are one column with their total */
/* one prescription (16 Dec 2026, user: "I don't like how the prescriptions look in the list"; what is written is "random", "Once a
   week" is no name): the top of its photo, large enough to tell one from another; its name, "Prescription 2"; the day on it; the
   quantity in the same green box as on the card it opens, where the rest is. Two lines, the same on every row */
function Line({ x, v, on, onOpen }) {
  const { r, ph, i } = v;
  const [dated, odd] = dateOn(v);
  return (
    <button type="button" data-peek={v.key} aria-current={on ? "true" : undefined} onClick={() => onOpen(v)} aria-label={`${spokenRx(x, v).replace(/ Open$/, "")} ${dated}. Open`} className={cx(ROW, on ? "bg-brand-tint" : "hover:bg-sunken active:bg-brand-tint-weak", FOCUS)}>
      <Photo r={r} ph={ph} className={cx("h-[52px] w-[42px] rounded-lg ring-1 @[270px]/rx:w-[52px] @[330px]/rx:w-[70px]", on ? "ring-brand" : "ring-line")} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="text-13 font-semibold leading-[19px] text-heading [overflow-wrap:anywhere] @[270px]/rx:text-14">Prescription {i + 1}</b>
        <span className="flex flex-wrap gap-x-2 text-12 leading-4 text-ds-secondary">
          {ph.found ? null : <span className={cx("font-medium", WARN)}>{`No ${x.product} on it`}</span>}
          <span className={cx("whitespace-nowrap", odd && cx("font-medium", WARN))}>{dated}</span>
        </span>
      </span>
      {ph.found && ph.qty != null ? <Qty n={ph.qty} /> : null}
      <span aria-hidden="true" className={TURN} />
    </button>
  );
}
/* a doctor: the name, how many and when, the quantity of all of them; a tap drops down to each. Shut, it also says what would be missed:
   the survey's tablet is not on one of them. `here`: the one open beside the list is in there */
function Doctor({ x, v, open, openKey, onToggle, onOpen }) {
  const { r, items } = v;
  const without = items.filter((it) => !it.ph.found).length;
  const counted = items.filter((it) => it.ph.found && it.ph.qty != null);
  const here = !open && items.some((it) => it.key === openKey);
  return (
    <section aria-label={r.name} className="border-t border-line-subtle px-2 py-1 first-of-type:border-t-0">
      <h4 className="m-0">
        <button type="button" data-doctor={r.id} aria-expanded={open} onClick={onToggle} className={cx(ROW, "min-h-[54px]", here ? "bg-brand-tint" : "hover:bg-sunken active:bg-sunken", FOCUS)}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-14 font-bold leading-5 text-heading [overflow-wrap:anywhere]">{r.name}</span>
            <span className="flex flex-wrap gap-x-2 text-12 font-normal leading-4 text-ds-secondary">
              <span className="whitespace-nowrap">{plural(items.length, "prescription")}</span>
              <span className="whitespace-nowrap">Sent {r.sent}</span>
              {without && !open ? <span className={cx("font-medium", WARN)}>{items.length === 1 ? `No ${x.product} on it` : `${without} without ${x.product}`}</span> : null}
            </span>
          </span>
          {counted.length ? <Qty n={counted.reduce((n, it) => n + it.ph.qty, 0)} /> : null}
          <span className={TURN}>
            <Chevron open={open} />
          </span>
        </button>
      </h4>
      {open ? (
        <div className={cx("grid", items.length > 1 && "@[620px]/rx:grid-cols-2 @[620px]/rx:gap-x-3")}>
          {items.map((it) => (
            <Line key={it.key} x={x} v={it} on={it.key === openKey} onOpen={onOpen} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
/* openKey: the one open beside the list (a computer) · cardKey: the one on the swipe card over it. The doctor they are of is open, so the
   list shows where you are; one that opened only because you went past it on the way (the arrows, a swipe) shuts again behind you, one you
   opened yourself stays */
function Rx({ x, list, openKey = null, cardKey = null, onOpen }) {
  const at = list.find((v) => v.items.some((it) => it.key === (cardKey || openKey)))?.r.id || null;
  const [open, setOpen] = useState(() => (at ? { [at]: "way" } : {})); /* { doctor: "hand" | "way" } */
  const [was, setWas] = useState(at);
  if (at !== was) {
    setWas(at);
    if (at) setOpen({ [at]: "way", ...Object.fromEntries(Object.entries(open).filter(([, how]) => how === "hand")) });
  }
  const toggle = ({ r, items }) => {
    const next = Object.fromEntries(Object.keys(open).map((id) => [id, "hand"]));
    if (next[r.id]) delete next[r.id];
    else next[r.id] = "hand";
    setOpen(next);
    /* beside the list: the first of the doctor just opened */
    if (openKey && next[r.id] && r.id !== at) onOpen(items[0]);
  };
  return (
    <section aria-label="Prescriptions" className="flex shrink-0 flex-col gap-2 pt-1.5">
      <header className={HEAD}>
        <h3 className={TITLE}>Prescriptions</h3>
      </header>
      <div className={cx("@container/rx", CARD)}>
        {list.map((v) => (
          <Doctor key={v.r.id} x={x} v={v} open={Boolean(open[v.r.id])} openKey={openKey} onToggle={() => toggle(v)} onOpen={onOpen} />
        ))}
      </div>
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
            <span aria-hidden="true" className={cx("grid shrink-0 place-items-center", ok ? "text-approved-text" : "text-ds-secondary")}>
              <Icon name={ok ? "check-circle" : "clock"} size="14px" />
            </span>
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
/* ---- a prescriptions survey with nothing sent yet (18 Dec 2026, user: "the unfilled Prescriptions one should have the best UI, and similar
   to how it is in the other pages"): your own, the survey page's own card, what happens to a photo and the one button; somebody else's,
   in plain words how far they are and what is still needed. (A survey with questions keeps its quiet line) ---- */
export const live = (x) => !(x.left != null && x.left < 0);
function FirstPhotos({ x, onSurvey }) {
  const steps = [
    ["camera", "Photo", "One prescription per photo"],
    ["search", "It’s read", `The doctor and ${x.product || "the product"} are found`],
    ["send", "You send", "It shows here, under its doctor"],
  ];
  return (
    <section aria-label="Prescriptions" className="flex shrink-0 flex-col gap-2 pt-1.5">
      <header className={HEAD}>
        <h3 className={TITLE}>Prescriptions</h3>
      </header>
      <section aria-label="Take a photo" className={cx(CARD, "@container/first flex flex-col gap-4 p-4")}>
        <div className="flex flex-col gap-1">
          <b className="text-16 font-semibold leading-[22px] text-heading">Take your first photo</b>
          <span className="text-13 leading-[19px] text-ds-secondary">Take as many as you have. Each one shows here with its doctor.</span>
        </div>
        {/* (with room, the three steps side by side) */}
        <ol className="m-0 grid list-none gap-2.5 p-0 @[620px]/first:grid-cols-3 @[620px]/first:gap-4">
          {steps.map(([icon, title, sub], i) => (
            <li key={title} className="flex items-center gap-3">
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand-text">
                <Icon name={icon} size="14px" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-14 font-medium leading-5 text-heading">
                  <span className="sr-only">Step {i + 1}: </span>
                  {title}
                </span>
                <span className="text-12 leading-[17px] text-ds-secondary">{sub}</span>
              </span>
            </li>
          ))}
        </ol>
        {onSurvey ? (
          <button type="button" onClick={onSurvey} className="flex h-[52px] touch-manipulation items-center @[620px]/first:w-[300px] @[620px]/first:self-start justify-center gap-2.5 rounded-xl bg-brand text-16 font-semibold text-on-brand shadow-[0_4px_12px_rgba(9,88,217,0.25)] outline-none transition-[opacity,transform,box-shadow] duration-150 ease-out hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98] active:shadow-none motion-reduce:transition-none">
            <Icon name="camera" size="18px" />
            Take photos
          </button>
        ) : null}
      </section>
    </section>
  );
}
function NoneYet({ x, at }) {
  const first = at.name.split(/\s+/)[0];
  const days = x.left === 1 ? "day" : "days";
  const need = !live(x) ? `The survey closed on ${x.due}.` : [x.target ? `${x.target} needed` : "", x.left == null ? "" : x.left ? `${x.target ? "in" : ""} ${x.left} ${days}`.trim() : "today is the last day"].filter(Boolean).join(" ");
  return (
    <section aria-label="Prescriptions" className="flex shrink-0 flex-col gap-2 pt-1.5">
      <header className={HEAD}>
        <h3 className={TITLE}>Prescriptions</h3>
      </header>
      <div className={cx(CARD, "flex items-center gap-3.5 px-4 py-4")}>
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--team-none)] text-[var(--status-rejected)]">
          <Icon name="camera" size="18px" />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <b className="text-[15px] font-bold leading-5 text-heading [overflow-wrap:anywhere]">{live(x) ? `${first} has not sent any yet` : `${first} sent none`}</b>
          {need ? <span className="text-13 leading-[18px] text-ds-secondary">{need.charAt(0).toUpperCase() + need.slice(1)}</span> : null}
        </span>
      </div>
    </section>
  );
}
export function Uploads({ d, openKey = null, cardKey = null, onOpen, onSurvey = null }) {
  const { x, at, rep } = d;
  const list = d.answersOf(rep);
  if (!list.length && x.kind === "rx") return x.self && live(x) ? <FirstPhotos x={x} onSurvey={onSurvey} /> : <NoneYet x={x} at={at} />;
  if (!list.length) return <Empty icon="list" title={x.self ? "Nothing sent yet" : `${at.name} has sent nothing${x.left < 0 ? "" : " yet"}`} />;
  return x.kind === "rx" ? <Rx key={rep} x={x} list={list} openKey={openKey} cardKey={cardKey} onOpen={(v) => onOpen({ rep, key: v.key })} /> : <Answers x={x} list={list} />;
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
