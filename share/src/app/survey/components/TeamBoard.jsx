"use client";

/* THE TEAM VIEW'S ONE SCREEN (15 Dec 2026) — laid out as Primary is, on the survey's own numbers, nothing to approve:
 *
 *     ‹  OPD - CALBRIT 60K   D-Rise Gold prescr…   Distributor …         the surveys as tabs: the name, how many were sent, and
 *        6/70 sent           30/56 sent            14/20 sent            how far that is as the tab's own bottom line; no more
 *        ▬▬───────────────   ▬▬▬▬▬▬▬▬▬▬───────     ▬▬▬▬▬▬▬▬▬▬
 *     ▯ [By team ⌄]  All teams › Elbrit Coimbatore                         how it is grouped, and the path: back up from here
 *     ┌──────────┬────────────────────────────────────────────┐
 *     │ All ③    │ ( 6 )  Prescriptions sent                  │         the KPIs of where you are (TeamStat): what was sent against
 *     │ (AR)     │ (/70)  64 more needed   4 days left        │         the target, and the survey's own tablet, in plain phrases
 *     │ (SG)     │ CALBRIT 60K in these 6: 6 have it …        │         the side list: names only
 *     │──────────│ Not submitted (4)                          │         who has not submitted, who is in progress: the same at
 *     │ 0 done   │ In progress (3)                            │         every step, to read
 *     │ 3 going  │                                            │         the side list and the path are the only way through;
 *     │ 4 not    │                                            │         the three at its foot: whose names the page shows
 *     └──────────┴────────────────────────────────────────────┘         a person: their prescriptions, a row each
 *
 * A survey sent to the person looking (a BE; 16 Dec 2026) is their own page: no side list and no path, their name with "Take photos"
 * beside it, what they sent. The issues of the survey stand on every page (TeamIssues). The side list and the page each scroll on
 * their own. Every number is teamModel's. */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, Popover, cx } from "@/design-system";
import L from "@/app/approval-layout/components/look.module.css";
import { API, ROOT, SURVEYS, WARN, dueText, showTree, statsOf } from "../data/teamModel";
import { Issues } from "./TeamIssues";
import { Board, Uploads } from "./TeamList";
import C from "./TeamColours.module.css";
import { TeamPane, TeamPeek } from "./TeamPeek";
import { TeamSide, TeamTop } from "./TeamSide";
import { Bar, Far, Kpis } from "./TeamStat";
import { Bubble, HelpSheet, isDone, isMine, issueBubble, useTickets } from "./Tickets";
import { farOf, spoken, useTeamDrill } from "./teamDrill";

const ROW = 760; /* from here the side bar has names beside its circles */
const TWO = 640; /* the page this wide: not submitted and in progress beside each other */
const WIDE = 1000; /* from here what is picked stays open beside the list */
const BAR_KEY = "survey.team.sidebar"; /* the side bar shown or hidden, kept on this device */

/* ---- the room there is (the service approval's own rule) ---- */
function scrollParent(el) {
  let a = el?.parentElement || null;
  while (a && a !== document.body && a !== document.documentElement) {
    const o = window.getComputedStyle(a).overflowY;
    if (o === "auto" || o === "scroll") return a;
    a = a.parentElement;
  }
  return null;
}
/* where what can be seen ends: the scroll area's end, or the app's bottom menu where that lies over it */
function screenEnd(sc) {
  let end = Math.min(sc ? sc.getBoundingClientRect().bottom : window.innerHeight, window.innerHeight);
  document.querySelectorAll("nav").forEach((n) => {
    const r = n.getBoundingClientRect();
    if (r.height > 0 && r.height < 160 && Math.abs(r.bottom - window.innerHeight) < 3 && window.getComputedStyle(n).position === "fixed") end = Math.min(end, r.top);
  });
  return end;
}
/* the screen stands still, only its lists scroll (user: "scrolling, the sidebar moved up and a white space below"). The app is as tall
   as the phone WITHOUT the browser's address bar; with the bar there, the whole page could be dragged up by its height */
function useStill() {
  useLayoutEffect(() => {
    const page = document.documentElement;
    const was = page.style.overflow;
    if (window.scrollY) window.scrollTo(0, 0);
    page.style.overflow = "hidden";
    return () => {
      page.style.overflow = was;
    };
  }, []);
}
function useFillRoom(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const sc = scrollParent(el);
    let raf = 0;
    const fit = () => {
      raf = 0;
      const h = `${Math.max(320, Math.floor(screenEnd(sc) - el.getBoundingClientRect().top))}px`;
      if (el.style.height !== h) el.style.height = h;
    };
    const later = () => {
      if (!raf) raf = window.requestAnimationFrame(fit);
    };
    fit();
    window.addEventListener("resize", later);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later);
    ro?.observe(sc || document.documentElement);
    return () => {
      window.removeEventListener("resize", later);
      ro?.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [ref]);
}
function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => setW(el.clientWidth);
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [ref]);
  return w;
}
/* a swipe to the left hides the side bar, to the right brings it back */
function useSwipe(open, setOpen) {
  const from = useRef(null);
  return {
    onTouchStart: (e) => {
      const t = e.touches[0];
      from.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    },
    onTouchEnd: (e) => {
      const s = from.current;
      from.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Date.now() - s.at > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
      if (dx < 0 && open) setOpen(false);
      if (dx > 0 && !open) setOpen(true);
    },
  };
}

/* ---- the surveys, a tab each (15 Dec 2026, user: "the top tab should have the progress bar and small details of how many
   sent, and nothing else") ----
   The name on one line, in full; they slide sideways (a wheel does too), and the open one is always whole. */
/* the issues of a survey: your own, or those of the people it was sent to */
const issuesOf = (v, tickets, people = v.people) => (tickets?.items || []).filter((t) => t.campaign === v.campaign && (v.self ? isMine(t, tickets.me) : people.has(t.employee)));
function SurveyTabs({ sid, onChange, tickets }) {
  const strip = useRef(null);
  const bubbleOf = (v) => issueBubble(issuesOf(v, tickets), v.self ? {} : { team: true, own: v.own });
  useEffect(() => {
    const box = strip.current;
    const el = box?.querySelector('[aria-selected="true"]');
    if (!box || !el) return;
    const from = el.offsetLeft; /* from the strip itself */
    if (from < box.scrollLeft || from + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = from; /* flush: no half of the one before it */
  }, [sid]);
  const move = (e) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const n = SURVEYS[(SURVEYS.findIndex((v) => v.id === sid) + by + SURVEYS.length) % SURVEYS.length];
    onChange(n.id);
    strip.current?.querySelector(`[data-tab="${CSS.escape(n.id)}"]`)?.focus();
  };
  return (
    <div
      ref={strip}
      role="tablist"
      aria-label="Surveys"
      onKeyDown={move}
      onWheel={(e) => {
        if (!e.deltaX && strip.current) strip.current.scrollLeft += e.deltaY;
      }}
      className="relative flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {SURVEYS.map((v) => {
        const s = statsOf(v.id, ROOT);
        const on = v.id === sid;
        const [n, of] = v.self ? farOf(v, s, true) : [s.sent, s.total];
        return (
          <button
            key={v.id}
            type="button"
            role="tab"
            data-tab={v.id}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            aria-label={`${v.title}, ${spoken(v, s, v.self)} sent`}
            onClick={() => onChange(v.id)}
            className={cx("group relative flex min-w-[132px] shrink-0 touch-manipulation flex-col gap-px rounded-t-lg px-3 pb-[11px] pt-2 text-left outline-none transition-colors duration-150 focus-visible:shadow-[inset_0_0_0_2px_var(--brand-primary)]", on ? "bg-brand-tint" : "hover:bg-sunken")}
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className={cx("text-14 leading-5", on ? "font-bold text-brand-text" : "font-medium text-heading")}>{v.title}</span>
              <Bubble b={bubbleOf(v)} className="shrink-0" />
            </span>
            <span className="whitespace-nowrap text-12 leading-4 text-ds-secondary">
              <b className="font-bold tabular-nums text-heading">{n}</b>
              {of == null ? null : <span className="tabular-nums">/{of}</span>} sent
            </span>
            <Bar p={of == null ? (n ? 100 : 0) : v.self ? (n / of) * 100 : s.p} className="absolute inset-x-0 bottom-0 h-1 !rounded-none" />
          </button>
        );
      })}
    </div>
  );
}
const dueInk = (v) => (v.state === "closing" ? cx("font-semibold", WARN) : "text-ds-secondary");
/* all of them in a list, to find one by name (from seven surveys on) */
function AllSurveys({ sid, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const list = SURVEYS.filter((v) => !t || v.title.toLowerCase().includes(t));
  const shut = () => {
    setOpen(false);
    setQ("");
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : shut())} backName="survey-menu">
      <Popover.Trigger aria-label={`All ${SURVEYS.length} surveys`} title={`All ${SURVEYS.length} surveys`} className="mx-2 grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface text-heading outline-none transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand">
        <Icon name="chevron-down" size="13px" className={cx("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner surface="app" side="bottom" align="end">
          <Popover.Popup aria-label="Surveys" className={cx("flex w-[min(380px,calc(100vw-24px))] flex-col gap-0.5 p-1.5", L.menuPop)}>
            {SURVEYS.length > 6 ? (
              <label className="mb-1 flex items-center gap-2 rounded-lg bg-sunken px-3">
                <Icon name="search" size="12px" className="text-ds-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a survey" aria-label="Find a survey" className="h-10 min-w-0 flex-1 border-0 bg-transparent text-14 text-heading outline-none placeholder:text-ds-muted" />
              </label>
            ) : null}
            <div className="max-h-[min(420px,60vh)] overflow-y-auto">
              {list.map((v) => {
                const s = statsOf(v.id, ROOT);
                const on = v.id === sid;
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    onClick={() => {
                      onChange(v.id);
                      shut();
                    }}
                    className={cx("flex min-h-14 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand", on ? "bg-brand-tint" : "hover:bg-sunken")}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cx("line-clamp-2 text-14 font-semibold leading-[18px]", on ? "text-brand-text" : "text-heading")}>{v.title}</span>
                      <span className={cx("truncate text-12 leading-4", dueInk(v))}>{dueText(v)}</span>
                    </span>
                    <span className="shrink-0">
                      {v.self ? <Far n={farOf(v, s, true)[0]} of={farOf(v, s, true)[1]} /> : <Far n={s.sent} of={s.total} />}
                    </span>
                  </button>
                );
              })}
              {list.length ? null : <p className="m-0 px-3 py-6 text-center text-13 text-ds-secondary">No survey has “{q}” in its name.</p>}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* ---- a survey sent to you: your name, and the way into it ---- */
function OwnTop({ d, onSurvey }) {
  const { x, s, at } = d;
  const [icon, label] = x.kind === "rx" ? ["camera", "Take photos"] : s.total && s.sent >= s.total ? ["list", "Open"] : ["pencil", "Fill it in"];
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 py-1.5">
      <p className="m-0 min-w-0 text-13 font-bold leading-[17px] text-heading [overflow-wrap:anywhere]">{at.name}</p>
      {onSurvey ? (
        <button type="button" onClick={onSurvey} className="relative inline-flex h-9 shrink-0 touch-manipulation items-center gap-2 whitespace-nowrap rounded-full bg-brand px-4 text-13 font-semibold text-on-brand outline-none transition-[opacity,transform] duration-150 before:absolute before:-inset-y-1 before:inset-x-0 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98] motion-reduce:transition-none">
          <Icon name={icon} size="13px" />
          {label}
        </button>
      ) : null}
    </div>
  );
}

/* ---- the screen ---- */
export function TeamBoard({ rev = 0, onBack, onAnswered, onSurvey }) {
  const [sid, setSid] = useState(() => SURVEYS[0].id);
  const d = useTeamDrill(sid, rev);
  const { x } = d;
  const { data: tickets, reload: ticketsAgain } = useTickets(API, { every: 20000 });
  /* one more answered than before: what it changed is read again */
  const answered = tickets ? tickets.items?.filter(isDone).length || 0 : null;
  const wasAnswered = useRef(null);
  useEffect(() => {
    if (answered == null) return;
    if (wasAnswered.current != null && answered > wasAnswered.current) onAnswered?.(sid);
    wasAnswered.current = answered;
  }, [answered]); // eslint-disable-line react-hooks/exhaustive-deps
  const rootRef = useRef(null);
  const listRef = useRef(null);
  useStill();
  useFillRoom(rootRef);
  const width = useWidth(rootRef);
  const row = width >= ROW;
  const [barOpen, setBarNow] = useState(() => {
    try {
      return window.localStorage.getItem(BAR_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [slides, setSlides] = useState(false); /* only when it is shown or hidden, not as the page opens */
  const setBarOpen = (v) => {
    setSlides(true);
    setBarNow(v);
    try {
      window.localStorage.setItem(BAR_KEY, v ? "1" : "0");
    } catch {
      /* not kept: shown next time */
    }
  };
  const swipe = useSwipe(barOpen, setBarOpen);

  /* the upload that is open. A move shows something else: closed, from its top */
  const [openUp, setOpenUp] = useState(null); /* { rep, key } */
  /* with room: the one picked in the list, open beside it (the first to begin with) */
  const [picked, setPicked] = useState(null);
  const lastWhere = useRef(d.where);
  useEffect(() => {
    if (lastWhere.current === d.where) return;
    lastWhere.current = d.where;
    setOpenUp(null);
    listRef.current?.scrollTo?.({ top: 0 });
  }, [d.where]);
  const change = (id) => {
    if (id === sid) return;
    showTree(id);
    d.reset();
    setSid(id);
  };

  const toSurvey = x.self ? () => onSurvey?.(x.campaign) : null;
  const barW = row ? 224 : Math.round(Math.max(76, Math.min(84, width * 0.195)));

  const rows = d.rep && x.kind === "rx" ? d.uploadsOf(d.rep) : [];
  const beside = width >= WIDE && rows.length > 0;
  const at = beside ? Math.max(0, rows.findIndex((v) => v.key === picked)) : -1;

  /* whose names the page shows: asked for at the foot of the side list or on the switch over the names. Kept from place to place
     (nobody like that there: as it starts), gone with another survey. The card on top never changes with it */
  const [ask, setAsk] = useState(null); /* { sid, id, foot } */
  const both = width - (d.own || !barOpen ? 0 : barW) - (row ? 24 : 16) >= TWO;
  const lists = d.board || [];
  const main = lists.filter((v) => v.id !== "done" || lists.length === 1);
  /* on a phone the way on from Completed is the foot: with the side list hidden, as it starts */
  const asked = ask?.sid === sid && lists.some((v) => v.id === ask.id) && (both || barOpen || main.some((v) => v.id === ask.id)) ? ask.id : null;
  const status = asked || (both && main.length > 1 ? null : main[0]?.id) || null;
  /* the issues of the people in the place (or your own). With room the names stand first; on a phone the issues are one line over
     them, so nobody has to look for it. A person without any: nothing to say */
  const [chat, setChat] = useState(null); /* the issue that is open */
  const raised = tickets ? issuesOf(x, tickets, new Set(d.scope)) : null;
  const issues = raised && (raised.length || !d.rep || x.self) ? <Issues key={`${sid}|${x.self ? "you" : both}`} api={API} items={raised} rep={x.self} named={!d.rep} fold={!x.self && !both} few={both && !d.rep ? 3 : 2} hint={x.self && x.kind === "rx" ? "Report is on the photo" : ""} onOpen={(t) => setChat(t.name)} /> : null;
  const issuesLast = both && !d.rep;
  /* at the foot: from a person, back at the people it counts; the same one again lets go */
  const onFoot = (id) => {
    if (d.rep) d.up(d.depth - 1);
    setAsk({ sid, id: id === asked && (both || id === "done") ? null : id, foot: true });
  };
  /* on a short screen the names stand below what can be seen: they come up. Where they can be seen, nothing moves */
  useEffect(() => {
    const page = listRef.current;
    const el = ask?.foot ? page?.querySelector("[data-board]") : null;
    if (!el) return;
    const [p, b] = [page.getBoundingClientRect(), el.getBoundingClientRect()];
    if (Math.min(b.bottom, p.bottom) - b.top < Math.min(b.height, 180) || b.top < p.top) page.scrollTo?.({ top: page.scrollTop + b.top - p.top - 8, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ask]);

  return (
    <div ref={rootRef} className={cx("flex w-full flex-col overflow-hidden bg-page text-heading", C.primary)}>
      <header className={cx("flex shrink-0 items-center border-b border-line bg-surface pt-1", row ? "pl-1.5 pr-3" : "pl-0.5")}>
        <h1 className="sr-only">Survey · {x.title}</h1>
        <button type="button" onClick={onBack} aria-label="Back" className="grid size-10 shrink-0 place-items-center rounded-full text-heading outline-none transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand">
          <Icon name="chevron-left" size="sm" />
        </button>
        <SurveyTabs sid={sid} onChange={change} tickets={tickets} />
        {SURVEYS.length > 6 ? <AllSurveys sid={sid} onChange={change} /> : null}
      </header>
      <div className="shrink-0 border-b border-line bg-surface px-3">{d.own ? <OwnTop d={d} onSurvey={toSurvey} /> : <TeamTop d={d} width={width} open={barOpen} onToggle={() => setBarOpen(!barOpen)} />}</div>
      <div {...swipe} className={cx("grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]", slides && "transition-[grid-template-columns] duration-200 ease-out motion-reduce:transition-none")} style={{ gridTemplateColumns: `${d.own ? "" : `${barOpen ? barW : 0}px `}${beside ? "minmax(300px, 390px) " : ""}minmax(0, 1fr)` }}>
        {d.own ? null : <TeamSide d={d} row={row} open={barOpen} status={status} onStatus={onFoot} />}
        <div ref={listRef} data-page="" className={cx("flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain [scrollbar-width:thin]", row ? "p-3" : "p-2")}>
          <Kpis d={d} onSurvey={toSurvey} />
          {issuesLast ? null : issues}
          {d.rep ? (
            <Uploads d={d} openKey={beside ? rows[at].key : null} onOpen={beside ? (v) => setPicked(v.key) : setOpenUp} />
          ) : (
            <Board key={d.where} d={d} both={both} asked={asked} onAsk={(id) => setAsk({ sid, id })} />
          )}
          {issuesLast ? issues : null}
        </div>
        {beside ? <TeamPane d={d} rows={rows} at={at} onPick={setPicked} onZoom={(key) => setOpenUp({ rep: d.rep, key })} /> : null}
      </div>
      <TeamPeek d={d} root={rootRef} open={openUp} onOpen={setOpenUp} />
      <HelpSheet
        open={Boolean(chat)}
        start={chat}
        onOpenChange={(o) => {
          if (o) return;
          setChat(null);
          ticketsAgain(); /* read: no longer new */
        }}
        api={API}
        campaign={x.campaign}
        campaignTitle={x.title}
        only={x.self ? "rep" : "manager"}
        people={x.self ? null : x.people}
        own={x.own}
      />
    </div>
  );
}
