"use client";

/* AN ISSUE OPENED (16 Dec 2026, user: "for issues also, is a peek card view possible?") — the app's Blinkit swipe card, as a
 * prescription has it (TeamPeek), out of its row on the page (TeamIssues). Swipe, the arrows or the keyboard's go to the next issue, 2/5; pulled down,
 * or ⌄, it goes back into its row.
 *
 *     ╭──────────────────────────╮
 *     │ ⌄                ‹ 1/5 › │   the photo; a duplicate's two one over the other, their names under them, to compare.
 *     │ [ photo      This photo] │   A tap: it fills the card, to zoom
 *     │ [ photo     Sent 13 Dec] │
 *     │ Dr Rekha Pai   ┌───────┐ │   who, what about, and where it is in its colour, where a prescription has its quantity
 *     │ Karthik Raja   │not up.│ │
 *     │ Duplicate found└───────┘ │
 *     │ ┌──────────────┐         │   the chat (Tickets' Chat), all of it: the longer it is, the lower the photo
 *     │ └──────────────┘         │
 *     │         ┌──────────────┐ │
 *     │         └──────────────┘ │
 *     │ ( Message…       📷 ) (➤)│   the one thing to do: write, or a new photo
 *     ╰──────────────────────────╯
 *
 * It opens at the newest message: a chat too long for the card is the full view at once, its end just over the box.
 * A tap on the message box, or on the chat, fills the screen with it (user: "when I click message it should open in the full view"): the
 * whole chat, from under the doctor's name down to the box, over the phone's keyboard. Back at its top it is the card again.
 *
 * Opening one reads it (the ERP's rule), so only the one in the middle is asked for; the ones beside it show what the list knows. */

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, cx } from "@/design-system";
import { PeekNoFile, PeekPhoto } from "@/app/approval-layout/components/PeekPhoto";
import { PeekCards } from "./PeekCards";
import C from "./TeamColours.module.css";
import { Photo, Stepper } from "./TeamPeek";
import { Actions, BigPhoto, Chat, canDo, isDone, lookOf, msgsOf, photosOf, sayOf, scrollerOf, useAct } from "./Tickets";

/* the photos of one issue: the image once it is here, false when it cannot be shown */
function usePics(api, ticket, urls) {
  const [pics, setPics] = useState({});
  const key = urls.join("|");
  useEffect(() => {
    let live = true;
    const made = [];
    urls.forEach((url) =>
      Promise.resolve(api.ticketFile?.(ticket, url))
        .then((b) => {
          if (!live) return;
          const src = b ? URL.createObjectURL(b) : false;
          if (src) made.push(src);
          setPics((v) => ({ ...v, [url]: src }));
        })
        .catch(() => live && setPics((v) => ({ ...v, [url]: false }))),
    );
    return () => {
      live = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [api, ticket, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return pics;
}
/* big: which of the photos fills the card (null: none) */
function Hero({ api, t, big, onBig }) {
  const photos = photosOf(t);
  const pics = usePics(api, t.name, photos.map((x) => x.photo));
  const grown = big != null;
  if (!photos.length) return <PeekNoFile label="No photo" />;
  const k = big || 0;
  const many = photos.length > 1;
  const src = pics[photos[k].photo];
  return (
    <Photo grown={grown} low>
      <div data-peek-photo="" className={cx("relative flex grow flex-col [&>[data-peek-photo]]:grow", !grown && (many ? "[&>[data-peek-photo]]:!min-h-[196px]" : "[&>[data-peek-photo]]:!min-h-[136px]"))}>
        <PeekPhoto photos={[{ id: `${t.name}:${k}`, src: src || null, alt: `${photos[k].label}: ${t.doctor_name || t.subject}`, label: src === false && !many ? "This photo could not be loaded" : undefined }]} index={0} grown={grown} onGrow={(on) => onBig(on ? k : null)} />
        {many ? (
          <div data-peek-swipe="" inert={grown} className={cx("absolute inset-0 bg-[#111317] px-2.5 pb-2 pt-[54px] transition-opacity duration-200", grown && "pointer-events-none opacity-0")}>
            {/* one over the other, each as wide as the card (the names and the lines can be read and compared); with little height, beside each other */}
            <div className="size-full [container-type:size]">
              <div className={cx("grid size-full auto-cols-fr grid-flow-col gap-1.5", photos.length > 2 ? "[@container(min-height:400px)]:grid-flow-row [@container(min-height:400px)]:auto-rows-fr" : "[@container(min-height:250px)]:grid-flow-row [@container(min-height:250px)]:auto-rows-fr")}>
                {photos.map((x, i) => (
                  <button key={x.photo} type="button" disabled={!pics[x.photo]} onClick={() => onBig(i)} aria-label={`${x.label}: open the photo`} className="group flex min-h-0 min-w-0 cursor-zoom-in flex-col gap-1 outline-none disabled:cursor-default">
                    <span className="relative min-h-0 w-full flex-1 overflow-hidden rounded-xl bg-white/5 group-focus-visible:ring-2 group-focus-visible:ring-white">
                      {pics[x.photo] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={pics[x.photo]} alt="" draggable={false} className={cx("absolute inset-0 size-full", photos.length > 2 ? "object-contain [@container(min-height:400px)]:object-cover [@container(min-height:400px)]:object-top" : "object-cover object-top")} />
                      ) : (
                        <Icon name={pics[x.photo] === false ? "image" : "spinner"} size="16px" className="absolute inset-0 m-auto text-white/50" />
                      )}
                    </span>
                    <span className="flex w-full items-center justify-center gap-1.5 text-12 font-semibold leading-4 text-white">
                      <span className="truncate">{x.label}</span>
                      <Icon name="search-plus" size="11px" className="shrink-0 text-white/60" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Photo>
  );
}
/* where it is, in the corner where a prescription has its quantity */
const Where = ({ look }) => (
  <span className="flex w-[100px] shrink-0 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-center" style={{ background: look.tone.bg, color: look.tone.ink }}>
    <Icon name={look.icon} size="16px" />
    <b className="text-12 font-bold leading-4">{look.word}</b>
  </span>
);
/* me: the card in the middle · talk: the chat fills the screen · bar: how tall what stands at the foot is (0: nothing there) · pending: a message on its way */
function Body({ api, t, me, got, bar, talk, pending, onTalk, onZoom }) {
  const say = sayOf(t);
  const look = lookOf(t);
  const ref = useRef(null);
  const toEnd = (smooth) => {
    const sc = scrollerOf(ref.current);
    sc?.scrollTo({ top: sc.scrollHeight, behavior: smooth && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  };
  /* is the newest message under the box (or under the card's edge)? The card always has a little to scroll, so its length says nothing */
  const hidden = () => {
    const box = ref.current?.closest("section");
    const foot = box?.querySelector("[data-foot]");
    return Boolean(box) && ref.current.getBoundingClientRect().bottom > (foot ? foot.getBoundingClientRect().top : box.getBoundingClientRect().bottom) - 6;
  };
  /* to its end: as the full view opens, when a message comes, goes out or has gone (a line more under it), as the box grows, and as the
     keyboard takes its room */
  const going = Boolean(pending);
  const count = msgsOf(t).length + (going ? 1 : 0);
  const had = useRef({ count: 0, going: false });
  useEffect(() => {
    const was = had.current;
    if (talk || (was.count && (count > was.count || (was.going && !going)) && hidden())) toEnd(true);
    had.current = { count, going };
  }, [talk, count, going, bar]);
  /* it opens at its newest message (after the card has been put at its top) */
  useEffect(() => {
    if (!me || !got) return undefined;
    const id = window.setTimeout(() => hidden() && toEnd(false), 60);
    return () => window.clearTimeout(id);
  }, [me, got]);
  useEffect(() => {
    const sc = talk ? scrollerOf(ref.current) : null;
    if (!sc || typeof ResizeObserver === "undefined") return undefined;
    let h = sc.clientHeight;
    const ro = new ResizeObserver(() => {
      if (sc.clientHeight === h) return;
      h = sc.clientHeight;
      toEnd(false);
    });
    ro.observe(sc);
    return () => ro.disconnect();
  }, [talk]);
  /* PeekCards leaves 96px at the foot for a bar (20 without one): the rest of a taller one, or less. Filling the screen: from under
     the line on top (48 + 10) down to there */
  const foot = bar ? bar - 68 : 0;
  return (
    <div ref={ref} className="flex flex-col gap-2.5" style={{ marginBottom: foot, minHeight: talk ? `calc(var(--peek-h) - ${58 + (bar ? 96 : 20) + foot}px)` : undefined }}>
      <div className="flex items-center gap-3 px-1">
        <div className="min-w-0 flex-1">
          {/* (filling the screen, the line on top has the name) */}
          <h2 className={cx("m-0 text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-heading [overflow-wrap:anywhere]", talk && "hidden")}>{t.doctor_name || t.subject}</h2>
          {t.employee_name ? <p className="m-0 text-13 leading-[18px] text-ds-secondary">{t.employee_name}</p> : null}
          {say ? <p className={cx("m-0 text-13 leading-[18px]", talk ? "font-semibold text-heading" : "text-ds-secondary")}>{say}</p> : null}
        </div>
        <Where look={look} />
      </div>
      <section
        onClick={(e) => {
          if (!talk && !e.target.closest("button,a")) onTalk();
        }}
        className={cx("grow pt-1", !talk && "cursor-pointer")}
      >
        <Chat api={api} t={t} got={got} pending={pending} onZoom={onZoom} />
      </section>
    </div>
  );
}
/* what stands at the foot of a card; the one in the middle says how tall it is */
function Foot({ me, onTall, children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = me ? ref.current : null;
    if (!el) return undefined;
    const tell = () => onTall(el.offsetHeight);
    tell();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(tell);
    ro.observe(el);
    return () => ro.disconnect();
  }, [me, onTall]);
  return (
    <div ref={ref} {...rest}>
      {children}
    </div>
  );
}
/* This photo | Sent 13 Dec: from one to the other while it fills the card */
function Which({ photos, at, onPick }) {
  return (
    <span role="group" aria-label="Photo" className="inline-flex h-9 items-center rounded-full bg-white/10 p-0.5">
      {photos.map((x, i) => (
        <button key={x.photo} type="button" aria-pressed={i === at} onClick={() => onPick(i)} className={cx("h-8 whitespace-nowrap rounded-full px-3 text-12 font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white", i === at ? "bg-white text-[#0b1220]" : "text-white")}>
          {x.label}
        </button>
      ))}
    </span>
  );
}

/* list: the ones a swipe away, in order · at: the issue that is open (its name; null: none) · root: the page, whose rows the cards come out of · look: the page's font */
export function IssuePeek({ api, list, at, root, look, onAt, onRead, onPhoto = null }) {
  const [full, setFull] = useState({}); /* name → the whole issue, once it was opened */
  const [big, setBig] = useState(null); /* { id, k }: the photo that fills its card */
  const [zoom, setZoom] = useState(null); /* a photo from the messages */
  const [talk, setTalk] = useState(null); /* the issue whose conversation fills the screen */
  const [tall, setTall] = useState(48);
  const keep = useCallback((t) => t?.name && setFull((v) => ({ ...v, [t.name]: t })), []);
  const { act, busy, err, setErr, pending } = useAct(api, at, keep);
  useEffect(() => {
    if (!at) return undefined;
    let live = true;
    setErr("");
    const load = () =>
      api
        .ticketGet(at)
        .then((t) => live && keep(t))
        .catch((e) => live && setErr(e?.message || "Could not open this issue."));
    load();
    const id = setInterval(load, 6000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [api, at, keep, setErr]);
  const entries = list.map((t) => {
    const f = full[t.name];
    return { id: t.name, got: Boolean(f), t: !f ? t : t.name === at ? { ...t, ...f } : { ...f, ...t, messages: f.messages, claim: f.claim } };
  });
  const i = at ? entries.findIndex((e) => e.id === at) : -1;
  const step = (n) => {
    if (!entries[n]) return;
    setBig(null);
    setTalk(null);
    onAt(entries[n].id);
    onRead?.();
  };
  /* until the issue itself is here: an open one can be written to */
  const canOf = (e) => (e.got ? e.t.can || {} : { reply: !isDone(e.t) });
  const toTalk = () => {
    setBig(null);
    setTalk(at);
  };
  /* back at its top: the card again, and the keyboard goes; what was typed stays in the box */
  const rest = () => {
    document.activeElement?.closest?.("[data-foot] textarea")?.blur();
    setTalk(null);
  };
  return (
    <PeekCards
      open={i >= 0}
      writing={Boolean(talk) && talk === at}
      onTop={rest}
      frame={root}
      z="var(--z-sheet)"
      originOf={(id) => root.current?.querySelector(`[data-issue="${CSS.escape(id)}"]`) || null}
      entries={entries}
      index={Math.max(0, i)}
      onIndex={step}
      onClose={() => {
        setBig(null);
        setTalk(null);
        onAt(null);
        onRead?.();
      }}
      full={Boolean(big) && big.id === at}
      onUnfull={() => setBig(null)}
      title={(e) => e.t.doctor_name || e.t.subject}
      tools={(e, me, top) => {
        if (!me) return null;
        const photos = photosOf(e.t);
        if (top === "dark") return photos.length > 1 ? photos.length > 2 ? <Stepper at={big?.k || 0} n={photos.length} look={top} onStep={(k) => setBig({ id: e.id, k })} /> : <Which photos={photos} at={big?.k || 0} onPick={(k) => setBig({ id: e.id, k })} /> : null;
        return entries.length > 1 ? <Stepper at={i} n={entries.length} look={top} onStep={step} /> : null;
      }}
      hero={(e) => <Hero api={api} t={e.t} big={big?.id === e.id ? big.k : null} onBig={(k) => setBig(k == null ? null : { id: e.id, k })} />}
      body={(e, me) => (
        /* the card stands outside the screen's box: its colours and font again */
        <div className={cx("contents", C.primary)} style={look?.style}>
          <Body api={api} t={e.t} me={me} got={e.got} pending={me ? pending : null} bar={canDo(e.t, canOf(e), onPhoto) ? (me ? tall : 48) : 0} talk={me && talk === e.id} onTalk={toTalk} onZoom={setZoom} />
        </div>
      )}
      bar={(e, me) => {
        const can = canOf(e);
        if (!canDo(e.t, can, onPhoto) && !(me && err)) return null;
        return (
          <Foot me={me} onTall={setTall} data-foot="" className={C.primary} style={look?.style}>
            <Actions slim api={api} t={e.t} can={can} busy={busy || !e.got} err={me ? err : ""} act={act} onPhoto={onPhoto} onWrite={toTalk} />
          </Foot>
        );
      }}
      overlay={zoom ? <BigPhoto src={zoom} onClose={() => setZoom(null)} className="size-full" /> : null}
      onOverlayClose={() => setZoom(null)}
    />
  );
}
