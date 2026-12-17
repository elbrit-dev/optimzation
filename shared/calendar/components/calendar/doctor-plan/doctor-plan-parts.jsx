"use client";

import { memo, useEffect, useRef } from "react";
import { differenceInCalendarDays, format } from "date-fns";
import { Check, ChevronDown, ChevronRight, CircleAlert, MapPin, Tag, X } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { ROI_TARGET, titleCase } from "@calendar/lib/calendar/doctorPlan";

// Sideways strips scroll by finger, without a bar.
export const HIDE_SCROLL = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/* The Team plan sheet's small pieces, drawn to the reference (Elbrit field
   plan, travel and meetings -- Calendar, Dec 2026): 84px people rail, the
   To plan / Planned / Visited switch under it, compact doctor cards. Colours
   are the reference's tokens, not the theme's, so the sheet reads the same on
   every deployment. */

/* ---------- breadcrumbs ---------- */

export function Crumbs({ crumbs, onPick }) {
  // The deepest crumb is where you are: keep it in view on a narrow screen.
  const strip = useRef(null);
  useEffect(() => {
    if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth;
  }, [crumbs]);
  return (
    <nav ref={strip} aria-label="Where you are in the team" className={`${HIDE_SCROLL} flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto`}>
      {crumbs.map((crumb, n) => {
        const current = n === crumbs.length - 1;
        return (
          <span key={crumb.id} className="flex shrink-0 items-center">
            {n > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 text-[#6b7280]" />}
            <button
              type="button"
              onClick={() => onPick(n)}
              aria-current={current ? "page" : undefined}
              aria-label={current ? `${crumb.label}, showing now` : `Back to ${crumb.label}`}
              className={cn(
                "h-11 shrink-0 whitespace-nowrap px-1.5 text-[13px] leading-[18px]",
                current ? "font-semibold text-[#1b2559]" : "font-medium text-[#1a4fd6]"
              )}
            >
              {crumb.label}
            </button>
          </span>
        );
      })}
    </nav>
  );
}

/* ---------- people rail ---------- */

export const RailItem = memo(function RailItem({ item, onPick }) {
  return (
    <button
      type="button"
      onClick={() => onPick(item)}
      aria-pressed={item.on}
      aria-label={item.aria}
      className={cn(
        "relative flex min-h-[104px] w-full flex-col items-center gap-[3px] px-1 pb-2.5 pt-3 text-center transition-colors",
        item.on ? "bg-[#eaf0ff]" : "bg-white hover:bg-[#f5f6f8]"
      )}
      style={{ opacity: item.fade ?? 1 }}
    >
      <span
        aria-hidden
        className="relative flex size-12 shrink-0 items-center justify-center rounded-full text-[15px] font-bold leading-5"
        style={{ background: item.avBg, color: item.avFg }}
      >
        {item.tag ? <Tag className="size-[22px]" strokeWidth={1.8} /> : item.av}
        {item.n > 0 && (
          <span
            className="absolute -right-2 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white px-[5px] text-[11px] font-bold leading-4 text-white tabular-nums"
            style={{ background: item.nBg }}
          >
            {item.n}
          </span>
        )}
      </span>
      <span className={cn("max-w-full text-[12px] font-semibold leading-4 [overflow-wrap:anywhere]", item.on ? "text-[#1a4fd6]" : "text-[#1b2559]")}>
        {item.label}
      </span>
      <span className="text-[11px] leading-[14px] text-[#6b7280]">{item.role}</span>
      {item.away && (
        <span className="rounded-md px-[5px] text-[10px] font-semibold leading-[14px] text-[#1b2559]" style={{ background: item.awayBg }}>
          {item.away}
        </span>
      )}
      <span
        aria-hidden
        className="absolute bottom-3 right-0 top-3 w-[3px] rounded-l-[3px]"
        style={{ background: item.on ? "#1a4fd6" : "transparent" }}
      />
    </button>
  );
});

/* ---------- Not in field today ---------- */

// Past this many people the open strip says how many more there are.
const AWAY_SHOWN = 40;

/* The reference's "Not in field today": a fold-out strip of the people in
   view who are on leave, on other work, or have no plan for the day.
   people: [{ seat, av, avBg, avFg, name, sub, chip, bg, why }] */
export function AwayStrip({ summary, people, open, onToggle }) {
  return (
    <section className="shrink-0 overflow-hidden rounded-xl border border-[#e4e7ec] bg-white">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`Not in field today: ${summary}. ${open ? "Hide" : "Show"} people`}
        className="flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[13px] font-semibold leading-[18px] text-[#1b2559]">Not in field today</span>
          <span className="truncate text-[11px] leading-[14px] text-[#6b7280]">{summary}</span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-[#374151] transition-transform duration-200 motion-reduce:transition-none"
          style={{ transform: open ? "rotate(180deg)" : "none" }}
          strokeWidth={2}
        />
      </button>
      {open && (
        <ul className="m-0 flex list-none flex-col border-t border-[#e4e7ec] p-0">
          {people.slice(0, AWAY_SHOWN).map((who) => (
            <li key={who.seat} className="flex items-center gap-2 border-b border-[#f0f1f4] px-3 py-2 last:border-b-0">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold leading-4"
                style={{ background: who.avBg, color: who.avFg }}
              >
                {who.av}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold leading-[18px] text-[#1b2559]">{who.name}</span>
                <span className="truncate text-[11px] leading-[14px] text-[#6b7280]">{who.why}</span>
                <span className="truncate text-[11px] leading-[14px] text-[#9aa3b5]">{who.sub}</span>
              </span>
              <span
                className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-[15px] text-[#1b2559]"
                style={{ background: who.bg }}
              >
                {who.chip}
              </span>
            </li>
          ))}
          {people.length > AWAY_SHOWN && (
            <li className="px-3 py-2 text-[11px] leading-[14px] text-[#6b7280]">
              and {people.length - AWAY_SHOWN} more · pick a team to see them
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/* ---------- To plan / Planned / Visited ---------- */

const MODE_TONE = {
  need: ["#dc2626", "#fee2e2"],
  plan: ["#1a4fd6", "#eaf0ff"],
  done: ["#15803d", "#dcfce7"],
};

export function ModeSwitch({ modes, value, counts, onChange }) {
  return (
    <div
      role="radiogroup"
      aria-label="Show doctors"
      className="m-1.5 flex shrink-0 flex-col gap-0.5 rounded-xl bg-[#edeff3] p-[3px] shadow-[0_-6px_10px_#ffffff]"
    >
      {modes.map((mode) => {
        const on = mode.key === value;
        const [strong, soft] = MODE_TONE[mode.key];
        return (
          <button
            key={mode.key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${mode.label}, ${counts[mode.key]} doctors`}
            onClick={() => onChange(mode.key)}
            className={cn(
              "flex min-h-14 w-full flex-col items-center justify-center gap-[3px] rounded-[9px] px-0.5 py-1.5 text-center text-[11px] leading-[14px] transition-colors",
              on ? "bg-white font-bold text-[#1b2559] shadow-[0_1px_3px_#1b255926]" : "font-medium text-[#374151]"
            )}
          >
            <span
              className="min-w-[30px] rounded-full border border-white px-2 py-px text-[12px] font-bold leading-5 tabular-nums shadow-[0_0_0_1px_#1b25591a]"
              style={{ background: on ? strong : soft, color: on ? "#ffffff" : "#1b2559" }}
            >
              {counts[mode.key]}
            </span>
            <span>{mode.short}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- doctor card ---------- */


/* The status line: a planned or done visit says so; a doctor still to plan
   says why they matter (the issue from the card's figures), or, until those
   are read, how long since the last visit. */
export function statusChip(card, stats, lastVisit) {
  if (card.status === "done") {
    return {
      text: card.visitedAt ? `Visited ${format(card.visitedAt, "h:mm a").toLowerCase()}` : "Visited today",
      bg: "#d7f0f0",
    };
  }
  if (card.status === "plan") return { text: "In today’s plan", bg: "#dcfce7" };
  if (stats) return { text: stats.issue.text, bg: stats.issueBg };
  if (!lastVisit) return { text: "No visit on record", bg: "#fee2e2" };
  const days = differenceInCalendarDays(new Date(), new Date(lastVisit));
  if (days > 60) return { text: `No visit for ${Math.floor(days / 30)} months`, bg: "#fee2e2" };
  return { text: "Visit due", bg: "#fde68a" };
}

const Shimmer = ({ className }) => <span aria-hidden className={cn("animate-pulse rounded bg-[#edeff3]", className)} />;

function TargetBar({ stats }) {
  if (!stats) return <Shimmer className="h-2 w-full rounded-full" />;
  const text =
    stats.targetPct == null ? "No service yet" : stats.targetPct >= 100 ? "Target met" : `${stats.targetPct}% of target`;
  return (
    <div className="flex items-center gap-2">
      <span
        role="img"
        aria-label={stats.targetPct == null ? "No service yet, no ROI" : `ROI ${stats.roiText} against target ${ROI_TARGET}x, ${stats.targetPct} percent of target`}
        className="relative h-2 min-w-0 flex-1 rounded-full bg-[#edeff3]"
      >
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${stats.barPct}%`, background: stats.roiTone }} />
        <span className="absolute -bottom-[3px] -top-[3px] left-[80%] -ml-px w-0.5 rounded-[1px] bg-[#1b2559]" />
      </span>
      <span aria-hidden className="shrink-0 whitespace-nowrap text-[11px] leading-[14px] text-[#374151] tabular-nums">
        {text}
      </span>
    </div>
  );
}

function Tile({ label, value }) {
  return (
    <span className="flex min-w-0 flex-col rounded-lg bg-[#f5f6f8] px-2 py-[5px]">
      <span className="whitespace-nowrap text-[10px] leading-[13px] text-[#6b7280]">{label}</span>
      {value == null ? (
        <Shimmer className="mt-0.5 h-4 w-14" />
      ) : (
        <span className="whitespace-nowrap text-[14px] font-bold leading-[19px] text-[#1b2559] tabular-nums">{value}</span>
      )}
    </span>
  );
}

function VisitStrip({ stats }) {
  const visits = stats?.visits ?? [];
  const aria = stats
    ? visits.length
      ? `Last ${visits.length} visits, newest first: ${visits.map((v) => `${v.date} by ${v.who}, ${v.pobText}`).join("; ")}`
      : "No visits on record"
    : "Visits loading";
  return (
    <div role="group" aria-label={aria} className="flex items-stretch gap-1.5 border-t border-[#edeff3] pt-1.5">
      <span aria-hidden className="flex w-8 shrink-0 flex-col gap-[3px] py-1 text-[11px] leading-[14px] text-[#6b7280]">
        <span>Visits</span>
        <span className="leading-[17px]">POB</span>
      </span>
      <div className={cn(HIDE_SCROLL, "flex min-w-0 flex-1 snap-x snap-proximity gap-1 overflow-x-auto")}>
        {!stats &&
          Array.from({ length: 3 }, (_, n) => <Shimmer key={n} className="h-[42px] w-16 shrink-0 rounded-lg" />)}
        {stats && !visits.length && (
          <span className="self-center text-[11px] leading-[14px] text-[#6b7280]">No visits on record</span>
        )}
        {visits.map((v) => (
          <span key={v.id} className="flex min-w-16 shrink-0 snap-start flex-col gap-[3px] rounded-lg bg-[#f5f6f8] px-1.5 py-1">
            <span className="flex items-baseline justify-between gap-1 whitespace-nowrap text-[11px] leading-[14px] text-[#374151] tabular-nums">
              {v.date}
              <span className="font-semibold text-[#1b2559]">{v.who}</span>
            </span>
            <span
              className="self-start whitespace-nowrap rounded-md px-[5px] text-[11px] font-semibold leading-[17px] tabular-nums"
              style={{ background: v.pob ? "#dcfce7" : "#edeff3", color: v.pob ? "#15803d" : "#374151" }}
            >
              {v.pobText}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export const DoctorCard = memo(function DoctorCard({ card, beFirst, lastVisit, stats, tagList, selected, onToggle }) {
  const chip = statusChip(card, stats, lastVisit);
  const places = [titleCase(card.city), card.hq.replace(/^HQ-/i, "HQ ")].filter(Boolean);
  const aria = [
    `${card.name}, ${card.spec || "speciality not set"}, BE ${beFirst}`,
    chip.text,
    stats ? `Last ROI ${stats.roiText} of target ${ROI_TARGET}x. Support needed ${stats.needText}. First support ${stats.yearsText}` : "",
  ]
    .concat(tagList?.length ? [`Tags: ${tagList.map((t) => t.label).join(", ")}`] : [])
    .filter(Boolean)
    .join(". ");
  return (
    <article
      aria-label={aria}
      data-dpkey={card.key}
      className={cn(
        "flex shrink-0 cursor-pointer select-none flex-col gap-2 rounded-xl border p-2.5 transition-colors [-webkit-touch-callout:none]",
        selected ? "border-[#1a4fd6] bg-[#f5f8ff]" : "border-[#e4e7ec] bg-white hover:border-[#9aa3b5]"
      )}
      onClick={() => onToggle(card.key)} // the whole card ticks the doctor: it is for arranging visits
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggle(card.key);
          }}
          aria-pressed={selected}
          aria-label={`Select ${card.name}`}
          className="-mb-2 -ml-2.5 -mr-1.5 -mt-2.5 flex size-11 shrink-0 items-center justify-center"
        >
          <span
            aria-hidden
            className="flex size-5 items-center justify-center rounded-md border-2"
            style={{ borderColor: selected ? "#1a4fd6" : "#9aa3b5", background: selected ? "#1a4fd6" : "#ffffff" }}
          >
            {selected && <Check className="size-3 text-white" strokeWidth={3} />}
          </span>
        </button>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-semibold leading-5 text-[#1b2559]">{card.name}</span>
          <span className="truncate text-[12px] leading-4 text-[#6b7280]">
            {[card.spec, `BE ${beFirst}`].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex max-w-[36%] shrink-0 flex-col items-end text-right">
          {stats ? (
            <span className="text-[18px] font-bold leading-[22px] tabular-nums" style={{ color: stats.roiTone }}>
              {stats.roiText}
            </span>
          ) : (
            <Shimmer className="my-0.5 h-[18px] w-10" />
          )}
          <span className="whitespace-nowrap text-[10px] leading-[13px] text-[#6b7280]">ROI · {ROI_TARGET}x</span>
        </span>
      </div>

      {places.length > 0 && (
        <div role="group" aria-label={`Place: ${places.join(", ")}`} className={`${HIDE_SCROLL} -mx-2.5 flex gap-1 overflow-x-auto px-2.5`}>
          {places.map((place) => (
            <span
              key={place}
              className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#e4e7ec] bg-white py-[3px] pl-1.5 pr-2 text-[11px] font-medium leading-[15px] text-[#374151]"
            >
              <MapPin aria-hidden className="size-[11px] shrink-0 text-[#6b7280]" strokeWidth={2} />
              {place}
            </span>
          ))}
        </div>
      )}

      <TargetBar stats={stats} />

      <div className="flex flex-wrap items-center gap-1">
        <span
          className="flex items-center gap-1 whitespace-nowrap rounded-md py-0.5 pl-1.5 pr-2 text-[11px] font-semibold leading-4 text-[#1b2559]"
          style={{ background: chip.bg }}
        >
          <CircleAlert aria-hidden className="size-3 shrink-0" strokeWidth={2.2} />
          {chip.text}
        </span>
        {tagList?.slice(0, 4).map((t) => (
          <TagPill key={t.key} bg={t.bg}>
            {t.label}
          </TagPill>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Tile label="Support needed" value={stats ? stats.needText : null} />
        <Tile label="First support" value={stats ? stats.yearsText : null} />
      </div>

      <VisitStrip stats={stats} />
    </article>
  );
});

export function CardSkeleton() {
  return (
    <div aria-hidden className="flex shrink-0 flex-col gap-2 rounded-xl border border-[#e4e7ec] bg-white p-2.5">
      <div className="flex items-center gap-2">
        <span className="size-5 animate-pulse rounded-md bg-[#edeff3]" />
        <span className="h-4 flex-1 animate-pulse rounded bg-[#edeff3]" />
        <span className="h-5 w-10 animate-pulse rounded bg-[#edeff3]" />
      </div>
      <span className="h-3 w-1/2 animate-pulse rounded bg-[#edeff3]" />
      <span className="h-4 w-1/3 animate-pulse rounded bg-[#edeff3]" />
    </div>
  );
}

/* ---------- selection bar ---------- */

/** One tag as a pill on a card: the reference's rounded chip with a tag mark. */
const TagPill = ({ bg, children }) => (
  <span
    className="flex items-center gap-1 whitespace-nowrap rounded-full py-0.5 pl-1.5 pr-2 text-[11px] font-semibold leading-4 text-[#1b2559]"
    style={{ background: bg }}
  >
    <Tag aria-hidden className="size-3 shrink-0" strokeWidth={2} />
    {children}
  </span>
);

/** What the last action did, with Undo -- the reference's green done strip. */
export function DoneToast({ text, busy, onUndo, onClose }) {
  return (
    <div role="status" className="flex shrink-0 items-center gap-1 rounded-xl bg-[#dcfce7] py-1 pl-3 pr-1">
      <span className="min-w-0 flex-1 text-[13px] font-medium leading-[18px] text-[#1b2559]">{text}</span>
      {onUndo && (
        <button
          type="button"
          onClick={onUndo}
          disabled={busy}
          className="h-11 shrink-0 rounded-[10px] px-2.5 text-[13px] font-bold leading-[18px] text-[#15803d] disabled:opacity-50"
        >
          Undo
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]"
      >
        <X aria-hidden className="size-4" strokeWidth={2} />
      </button>
    </div>
  );
}

/** The bar over the bottom of the list while doctors are picked. `top` is
    the tag row (step 5) above the "N selected" row; `onHeight` reports the
    bar's height so the list and rail can keep their last rows clear of it. */
export function SelectionBar({ count, aria, onClear, top, onHeight, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !onHeight) return undefined;
    const observer = new ResizeObserver(() => onHeight(el.offsetHeight));
    observer.observe(el);
    onHeight(el.offsetHeight);
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onHeight]);
  return (
    <div
      ref={ref}
      role="region"
      aria-label="Actions for the selected doctors"
      className="absolute inset-x-0 bottom-0 z-[2] flex flex-col gap-1 border-t border-[#e4e7ec] bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_12px_#1b255914]"
    >
      {top}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClear}
          aria-label={aria}
          className="flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#e4e7ec] bg-white px-2.5 text-[13px] font-semibold leading-[18px] text-[#1b2559] hover:bg-[#edeff3]"
        >
          {count} selected
          <X aria-hidden className="size-4" />
        </button>
        <span className="flex-1" />
        {children}
      </div>
    </div>
  );
}
