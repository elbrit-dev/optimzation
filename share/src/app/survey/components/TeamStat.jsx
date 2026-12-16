"use client";

/* THE KPIs (16 Dec 2026, user: "46/51: how 51, how 46, we don't know; still complex", for non-IT people) — one card to read,
 * nothing in it to tap. First one sentence, then three figures of the same size, each over its word:
 *
 *     ╭───╮   Prescriptions sent                    one person: 4 of 10
 *     │51 │   19 more needed in 4 days
 *     │/70│   Target: 7 reps, 10 each               where the 70 comes from
 *     ╰───╯
 *     ─────────────────────────────────────
 *     CALBRIT 60K in these 51 prescriptions         the tablet of the survey: have it and don't make up the 51,
 *     ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬ ▬▬▬                    as the green and the grey of one thin line (user: no tick and cross)
 *     46           5                 278
 *     ● Have it    ● Don't have it   Quantity
 *
 * THE COLOURS are Primary's (TeamColours.module.css), one meaning each:
 *     green on grey     how far: the ring, the bars of the surveys. Always, whatever the number
 *     green amber red   Completed / In progress / Not submitted (amber: also what is worth a look)
 *     blue              only what is open or can be tapped
 *
 * How far the reps are is under it, by name (TeamList), and counted at the foot of the side list. */

import { Icon, ProgressRing, cx } from "@/design-system";
import { WARN } from "../data/teamModel";
import { farOf, plural } from "./teamDrill";

const REST = "var(--team-track)";
const WITHOUT = "var(--team-rest)";
const SENT = "var(--team-progress)"; /* how far: one colour, whatever the number */
/* every card on the page: white, round, its name, then its rows (user: "modernize": no grey strips, no lines between the figures) */
export const CARD = "shrink-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]";
export const HEAD = "flex min-h-10 items-center gap-2 px-3.5 pt-1.5";
export const TITLE = "m-0 text-14 font-bold leading-5 text-heading";
/* a count on the tint of its status, or the quantity of a prescription on green */
export const PILL = "inline-grid shrink-0 place-items-center rounded-full font-bold tabular-nums";

/* 6/70 — the number, then of how many, quieter (the list of all surveys) */
export function Far({ n, of }) {
  return (
    <span className="shrink-0 whitespace-nowrap tabular-nums">
      <b className="text-14 font-bold leading-5 text-heading">{n.toLocaleString("en-IN")}</b>
      {of == null ? null : <span className="text-12 font-semibold text-ds-secondary">/{of.toLocaleString("en-IN")}</span>}
    </span>
  );
}
export const Bar = ({ p, className }) => (
  <span aria-hidden="true" className={cx("block overflow-hidden rounded-full", className)} style={{ background: REST }}>
    <i className="block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${p ? Math.max(3, Math.min(100, p)) : 0}%`, background: SENT }} />
  </span>
);

/* two lists in one place: a sliding switch, the count of each beside its word. small: in the line of a title */
export function Slide({ label, attr, items, at, onPick, small = false }) {
  return (
    <div className={small ? "shrink-0" : "@container/slide"}>
      <div role="tablist" aria-label={label} className={cx("relative grid grid-cols-2 bg-[var(--team-track)]", small ? "w-[168px] rounded-[10px] p-0.5" : "m-1 rounded-xl p-1 @[230px]/slide:m-1.5")}>
        <i aria-hidden="true" className={cx("absolute bg-surface shadow-[0_1px_3px_rgba(16,24,40,0.14)] transition-transform duration-200 ease-out motion-reduce:transition-none", small ? "inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-lg" : "inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg")} style={{ transform: `translateX(${at * 100}%)` }} />
        {items.map((v, i) => (
          <button key={v.id} type="button" role="tab" {...{ [attr]: v.id }} aria-selected={i === at} aria-controls={v.controls} onClick={() => onPick(v.id)} className={cx("relative flex min-w-0 touch-manipulation items-center justify-center gap-1 rounded-lg font-semibold outline-none transition-colors duration-150 before:absolute before:inset-x-0 focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]", small ? "h-7 text-12 before:-inset-y-2" : "h-9 text-11 before:-inset-y-1 @[230px]/slide:text-13 @[270px]/slide:gap-1.5", i === at ? "text-heading" : "text-ds-secondary hover:text-heading")}>
            <span className="whitespace-nowrap">{v.label}</span>
            {v.count}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---- the first half: sent against needed, as one sentence. A survey without a target: the reps who sent ---- */
const B = ({ ink, children }) => <b className={cx("font-bold tabular-nums", ink || "text-heading")}>{typeof children === "number" ? children.toLocaleString("en-IN") : children}</b>;
function factsOf(d) {
  const { x, s, rep } = d;
  const rx = x.kind === "rx";
  const free = rx && !x.target; /* no target */
  /* as on the survey's tab: each rep counted up to their own target */
  const [n, of] = rep ? farOf(x, s, true) : free ? [d.senders, s.reps] : [s.sent, s.total];
  const left = of == null ? 0 : Math.max(0, of - n);
  const late = x.state === "closing" ? WARN : "";
  const days = x.left === 1 ? "day" : "days";
  const needed = free ? "still to send" : "more needed";
  let line;
  if (x.left < 0) line = left ? <><B ink="text-danger-text">{left}</B> {rx ? "not sent" : "not done"}, closed {x.due}</> : <>Closed {x.due}</>;
  else if (left) line = x.left == null ? <><B>{left}</B> {needed}</> : x.left ? <><B>{left}</B> {needed} <span className="whitespace-nowrap">in <B ink={late}>{x.left}</B> {days}</span></> : <><B>{left}</B> {needed}, <B ink={WARN}>last day today</B></>;
  else line = <>{of == null ? null : <b className="font-bold text-approved-text">{rx ? "Target reached" : "All done"}</b>}{x.left ? <>{of == null ? "" : ", "}<B ink={late}>{x.left}</B> {days} left</> : null}</>;
  return {
    n,
    of,
    line,
    title: free && !rep ? "Reps who sent" : rx ? "Prescriptions sent" : `${x.Parties} done`,
    /* how the target is worked out */
    how: rep ? "" : rx && x.target ? `Target: ${plural(s.reps, "rep")}, ${x.target} each` : `From ${plural(s.reps, "rep")}`,
  };
}
/* a figure over its word; on a screen narrower than a phone the word, then the figure */
function Figure({ n, word, dot }) {
  return (
    <div className="flex min-w-0 flex-row-reverse items-center justify-between gap-x-2 @[210px]/kpi:flex-col-reverse @[210px]/kpi:items-start">
      <dt className="flex items-center gap-1 whitespace-nowrap text-11 leading-4 text-ds-secondary @[250px]/kpi:gap-1.5 @[250px]/kpi:text-12">
        {dot ? <i aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: dot }} /> : null}
        {word}
      </dt>
      <dd className="m-0 text-18 font-bold leading-6 tabular-nums text-heading @[250px]/kpi:text-[20px]">{n.toLocaleString("en-IN")}</dd>
    </div>
  );
}

/* how far the people of one list are, over their names: as each of them, for all of them (user: "I need it to show the stats", and
   the card on top must not change) */
export function Sum({ x, s }) {
  const [n, of] = farOf(x, s);
  const rx = x.kind === "rx";
  const left = Math.max(0, of - n);
  return (
    <div data-sum="" className="px-3 pb-2 pt-1 @[290px]/group:px-3.5">
      <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3 text-13 leading-5 text-ds-secondary">
        <span className="whitespace-nowrap">
          <B>{n}</B> of <span className="tabular-nums">{of.toLocaleString("en-IN")}</span> {rx ? "sent" : "done"}
        </span>
        {left ? (
          <span className="whitespace-nowrap">
            <B>{left}</B> {x.left < 0 ? (rx ? "not sent" : "not done") : rx ? "more needed" : "to do"}
          </span>
        ) : rx ? (
          <b className="whitespace-nowrap font-semibold text-approved-text">Target reached</b>
        ) : null}
      </p>
      <Bar p={(n / Math.max(1, of)) * 100} className="mt-1 h-1.5" />
    </div>
  );
}

/* what is waiting for YOU in a survey sent to you: a line each, a tap opens the survey */
function Waiting({ d, onSurvey }) {
  const { x, s } = d;
  return [s.waiting ? `${plural(s.waiting, "photo")} on your phone, not sent yet` : "", x.back ? `${x.back} sent back to you` : ""].filter(Boolean).map((say) => (
    <button key={say} type="button" onClick={onSurvey} className={cx("flex min-h-11 w-full touch-manipulation items-center justify-between gap-2 border-t border-line px-3.5 text-left text-12 font-semibold leading-4 outline-none transition-colors hover:bg-sunken focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]", WARN)}>
      {say}
      <Icon name="chevron-right" size="10px" className="shrink-0" />
    </button>
  ));
}
/* everyone in the place (or the one person): the same whatever list is open under it */
export function Kpis({ d, onSurvey = null }) {
  const { x, s, rep } = d;
  const { n, of, line, title, how } = factsOf(d);
  const extra = rep ? 0 : Math.max(0, s.pres - s.sent) * (x.target ? 1 : 0); /* sent over their own target: not in the ring */
  return (
    <section aria-label="KPIs" className={cx("@container/kpi", CARD)}>
      <div className="flex flex-col @[620px]/kpi:flex-row">
        <div className="flex min-w-0 flex-1 flex-col items-center gap-x-4 gap-y-1.5 px-3.5 py-3 @[200px]/kpi:flex-row">
          <ProgressRing segments={[{ key: "in", value: of == null ? (n ? 1 : 0) : Math.min(n, of), color: SENT }, { key: "rest", value: of == null ? (n ? 0 : 1) : Math.max(0, of - n), color: REST }]} label={`${title}: ${n}${of == null ? "" : ` of ${of}`}`} className="shrink-0 [--ds-ring-size:64px] @[250px]/kpi:[--ds-ring-size:84px]">
            <span className="flex flex-col items-center leading-none">
              <b className={cx("text-16 font-bold leading-5 tabular-nums text-heading", String(n).length < 4 && "@[250px]/kpi:text-[22px] @[250px]/kpi:leading-[26px]")}>{n.toLocaleString("en-IN")}</b>
              {of == null ? null : <span className="text-11 font-medium leading-[13px] tabular-nums text-ds-secondary @[250px]/kpi:text-12">of {of.toLocaleString("en-IN")}</span>}
            </span>
          </ProgressRing>
          <div className="flex w-full min-w-0 flex-1 flex-col gap-y-0.5">
            <h3 className="m-0 text-[15px] font-bold leading-5 text-heading">{title}</h3>
            <p className="m-0 text-14 leading-5 text-ds-secondary">{line}</p>
            {how ? <p className="m-0 text-12 leading-[18px] text-ds-secondary">{how}</p> : null}
          </div>
        </div>
        {x.kind === "rx" && s.pres > 0 ? (
          <div className="flex min-w-0 flex-col justify-center gap-2 px-3.5 pb-3 @[620px]/kpi:w-[46%] @[620px]/kpi:py-3">
            <h3 className="m-0 text-13 font-medium leading-[18px] text-ds-secondary">
              <b className="font-bold text-heading">{x.product}</b> in {s.pres === 1 ? "this prescription" : `these ${s.pres.toLocaleString("en-IN")} prescriptions`}
              {extra ? `, ${extra} extra` : null}
            </h3>
            <span aria-hidden="true" className="flex h-2 gap-[3px]">
              {[[s.found, SENT], [s.pres - s.found, WITHOUT]].map(([v, tone]) => (v ? <i key={tone} className="h-full min-w-2 rounded-full" style={{ flexGrow: v, flexBasis: 0, background: tone }} /> : null))}
            </span>
            <dl className="m-0 grid gap-x-3 gap-y-0.5 @[210px]/kpi:grid-cols-[auto_auto_auto] @[210px]/kpi:justify-between">
              <Figure n={s.found} word={s.found === 1 ? "Has it" : "Have it"} dot={SENT} />
              <Figure n={s.pres - s.found} word={s.pres - s.found === 1 ? "Doesn't have it" : "Don't have it"} dot={WITHOUT} />
              <Figure n={s.qty} word="Quantity" />
            </dl>
          </div>
        ) : null}
      </div>
      {/* a person's: photos taken that never left the phone */}
      {onSurvey ? <Waiting d={d} onSurvey={onSurvey} /> : null}
      {rep && s.waiting && !onSurvey ? <p className={cx("m-0 border-t border-line px-3.5 py-1.5 text-12 font-semibold leading-4", WARN)}>{`${plural(s.waiting, "photo")} on ${d.own ? "your" : "their"} phone, not sent yet`}</p> : null}
    </section>
  );
}
