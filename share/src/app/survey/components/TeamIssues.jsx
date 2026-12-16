"use client";

/* THE ISSUES, ON THE SURVEY'S OWN PAGE (16 Dec 2026, user: "once it's uploaded or rejected they don't know; add a field for the
 * issues inside this page") — what was reported to Survey Center in this survey, and how far each one is:
 *
 *     Issues ②                                         a manager on a phone: one line with the numbers, a tap opens it here
 *     ▯  Dr Arun Kumar                             ›   a tap: the chat with Survey Center
 *        Duplicate found
 *        ●────────●────────●
 *        Reported Seen     Not uploaded                green: how far it came · the end in its own colour
 *        14:02    14:10    14:31
 *        Duplicate. Take a new photo.                  what the answer means
 *
 * A rep: their own. A manager: those of the people in the place they are in. The few that matter first, "See all" opens the rest.
 * Nothing is raised here: Report is on the photo where the problem happens. */

import { useState } from "react";
import { Icon, cx } from "@/design-system";
import { WARN } from "../data/teamModel";
import { CARD, HEAD, PILL, TITLE } from "./TeamStat";
import { TYPES, endWord, issueType, sayOf, standing, useTicketPhoto, when } from "./Tickets";

/* a clock time or a day; within the hour how long ago */
const at = (v) => when(v).replace(/^\d+m$/, "$& ago");
const FOCUS = "outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]";
const DONE = "bg-[var(--team-progress)] text-white";
const NO = "bg-[var(--status-rejected)] text-white";
/* where it stands: the word over it in the folded line, the colour of its last step */
const LOOK = {
  you: { word: (n, rep) => (rep ? `${n} need${n === 1 ? "s" : ""} your reply` : `${n} waiting for the rep`), ink: "text-danger-text" },
  check: { word: (n) => `${n} being checked`, ink: WARN },
  no: { word: (n) => `${n} not uploaded`, ink: "text-danger-text" },
  up: { word: (n) => `${n} uploaded`, ink: "text-approved-text" },
  ans: { word: (n) => `${n} answered`, ink: "text-approved-text" },
};
const ORDER = ["you", "check", "no", "up", "ans"];
const rank = (t) => (standing(t) === "you" ? 0 : t.unread ? 1 : standing(t) === "check" ? 2 : 3);

/* Reported → Seen → the answer, each with its time */
function Track({ t, rep }) {
  const st = standing(t);
  const ended = st !== "you" && st !== "check";
  const seen = Boolean(t.seen_at) || ended || st === "you";
  const steps = [
    { label: "Reported", at: t.created, on: true },
    { label: "Seen", at: t.seen_at, on: seen },
    ended ? { label: endWord(t), at: t.done_at, on: true, ink: LOOK[st].ink, no: st === "no" } : { label: st === "you" ? (rep ? "Your reply" : "Their reply") : "Answer", on: false, ink: st === "you" ? "text-danger-text" : "", wait: true },
  ];
  return (
    <span role="img" aria-label={steps.map((v) => `${v.label}${v.on ? (v.at ? ` ${at(v.at)}` : "") : ", not yet"}`).join("; ")} className="flex w-full max-w-[340px]">
      {steps.map((v, i) => (
        <span key={i} className={cx("flex min-w-0 flex-col gap-[3px]", i < 2 ? "flex-1" : "shrink-0")}>
          <span className="flex items-center">
            <span className={cx("grid size-3.5 shrink-0 place-items-center rounded-full", v.on ? (v.no ? NO : DONE) : "border-2 border-[var(--team-rest)] bg-surface")}>{v.on ? <Icon name={v.no ? "times" : "check"} size="7px" /> : null}</span>
            {i < 2 ? <i className={cx("mx-1 h-0.5 min-w-2 flex-1 rounded-full", steps[i + 1].on ? "bg-[var(--team-progress)]" : "bg-[var(--team-track)]")} /> : null}
          </span>
          <span className="flex flex-col text-11 leading-[14px]">
            <span className={cx("whitespace-nowrap", v.ink ? cx("font-semibold", v.ink) : v.on ? "text-heading" : "text-ds-secondary")}>{v.label}</span>
            <span className="whitespace-nowrap tabular-nums text-ds-secondary">{v.on ? at(v.at) : "waiting"}</span>
          </span>
        </span>
      ))}
    </span>
  );
}
function Row({ api, t, rep, named, onOpen }) {
  const src = useTicketPhoto(api, t.name, t.photo);
  const type = TYPES[issueType(t)];
  const st = standing(t);
  const say = sayOf(t, rep);
  const who = t.doctor_name || t.subject;
  return (
    <li className="min-w-0">
      <button type="button" data-issue={t.name} onClick={() => onOpen(t)} aria-label={`${who}, ${type.label}${named ? `, ${t.employee_name}` : ""}. ${st === "check" ? "Being checked" : st === "you" ? "Waiting for a reply" : endWord(t)}${t.unread ? ", new" : ""}. ${say} Open`} className={cx("flex w-full min-w-0 touch-manipulation items-start gap-2.5 rounded-xl p-1.5 text-left transition-colors duration-150 hover:bg-sunken active:bg-brand-tint-weak", FOCUS)}>
        <span className="relative grid h-[48px] w-[40px] shrink-0 place-items-center overflow-hidden rounded-lg bg-sunken text-ds-muted ring-1 ring-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src ? <img src={src} alt="" className="absolute inset-0 size-full object-cover object-top" /> : <Icon name={type.icon} size="14px" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5">
              <b className="min-w-0 text-14 font-semibold leading-[19px] text-heading [overflow-wrap:anywhere]">{who}</b>
              {t.unread ? <span className="shrink-0 rounded-full bg-brand px-1.5 text-[10px] font-bold leading-4 text-on-brand">New</span> : null}
            </span>
            <span className="text-12 leading-4 text-ds-secondary [overflow-wrap:anywhere]">{[type.label, named ? t.employee_name : ""].filter(Boolean).join(" · ")}</span>
          </span>
          <Track t={t} rep={rep} />
          {say ? <span className={cx("line-clamp-2 text-12 leading-4", st === "no" || st === "you" ? "font-medium text-danger-text" : "text-ds-secondary")}>{say}</span> : null}
        </span>
        <Icon name="chevron-right" size="10px" className="mt-1.5 shrink-0" style={{ color: "var(--ds-text-muted)" }} />
      </button>
    </li>
  );
}

/* items: this survey's, of the people in the place · rep: they are your own · fold: starts as one line · few: how many before "See all" · hint: with none, where one is made */
export function Issues({ api, items, rep = false, named = false, fold = false, few = 2, hint = "", onOpen }) {
  const [open, setOpen] = useState(!fold);
  const [all, setAll] = useState(false);
  const list = [...items].sort((a, b) => rank(a) - rank(b) || String(b.last_at || "").localeCompare(String(a.last_at || "")));
  const n = list.length;
  const long = n > few + 1;
  const count = n ? <b className={cx(PILL, "h-5 min-w-5 bg-[var(--team-plain)] px-1.5 text-12 text-[var(--team-plain-ink)]")}>{n}</b> : null;
  if (!n)
    return (
      <section aria-label="Issues" className={CARD}>
        <p className="m-0 flex min-h-10 items-center justify-between gap-3 px-3.5 py-2 text-12 leading-4 text-ds-secondary">
          <b className={TITLE}>Issues</b>
          <span className="text-right">{hint ? `None. ${hint}` : "None"}</span>
        </p>
      </section>
    );
  const shut = fold && !open;
  return (
    <section aria-label="Issues" className={cx("@container/issues", CARD)}>
      {fold ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cx("flex min-h-12 w-full touch-manipulation items-center gap-2 px-3.5 py-2 text-left transition-colors hover:bg-sunken", FOCUS)}>
          <span className="flex min-w-0 flex-1 flex-col gap-px">
            <span className="flex items-center gap-2">
              <b className={TITLE}>Issues</b>
              {count}
            </span>
            {shut ? (
              <span className="flex flex-wrap gap-x-2 text-12 font-medium leading-4">
                {ORDER.map((k) => [k, list.filter((t) => standing(t) === k).length])
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <span key={k} className={cx("whitespace-nowrap", LOOK[k].ink)}>
                      {LOOK[k].word(v, rep)}
                    </span>
                  ))}
              </span>
            ) : null}
          </span>
          <Icon name={open ? "chevron-up" : "chevron-down"} size="10px" className="shrink-0 text-ds-secondary" />
        </button>
      ) : (
        <header className={HEAD}>
          <h3 className={TITLE}>Issues</h3>
          {count}
        </header>
      )}
      {shut ? null : (
        <>
          <ul className="m-0 grid list-none gap-x-3 p-0 px-2 pb-1.5 @[640px]/issues:grid-cols-2 @[1000px]/issues:grid-cols-3">
            {(long && !all ? list.slice(0, few) : list).map((t) => (
              <Row key={t.name} api={api} t={t} rep={rep} named={named} onOpen={onOpen} />
            ))}
          </ul>
          {long ? (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cx("flex h-10 w-full items-center justify-center gap-1.5 border-t border-line-subtle text-13 font-semibold text-brand-text transition-colors hover:bg-sunken", FOCUS)}>
              {all ? "Show less" : `See all ${n}`}
              <Icon name={all ? "chevron-up" : "chevron-down"} size="9px" />
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
