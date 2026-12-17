"use client";

/* AN UPLOAD OPENED (15 Dec 2026) — the app's Blinkit swipe card (PeekCards + PeekPhoto), and only for uploads: a rep's
 * prescriptions, ONE A CARD (user: "the images must not be combined into one card"). The photo large on top (tap it: it
 * fills the card, pinch or + to zoom), the doctor with the quantity, what was read on it, whose it is. Swipe, the arrows on top or the
 * keyboard's go to the next one, 2/4. View only. */

import { useState } from "react";
import { Icon, cx } from "@/design-system";
import { PeekPhoto } from "@/app/approval-layout/components/PeekPhoto";
import { WARN, dayOf, fullDate, hqName } from "../data/teamModel";
import { PeekCards } from "./PeekCards";
import C from "./TeamColours.module.css";
import { usePhotos } from "./TeamPhotos";
import { Avatar } from "./TeamSide";

const HOW = { written: "As written", "dose x days": "Dose × days" };

/* what was read on it: the word, then what it says. What is missing in amber; no ticks (user) */
function Read({ x, ph, className }) {
  const rows = [
    ["Written on it", ph.found ? ph.line || x.product : `No ${x.product} on it`, !ph.found],
    ["Date on it", ph.date ? fullDate(dayOf(ph.date)) || ph.date : "No date on it", !ph.date],
    ph.found && HOW[ph.how] ? ["Quantity counted", HOW[ph.how]] : null,
  ].filter(Boolean);
  return (
    <dl className={cx("m-0 divide-y divide-line-subtle overflow-hidden rounded-2xl border border-line bg-surface px-3.5", className)}>
      {rows.map(([word, says, warn]) => (
        <div key={word} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-px py-2">
          <dt className="text-12 leading-[18px] text-ds-secondary">{word}</dt>
          <dd className={cx("m-0 text-13 font-semibold leading-[18px] [overflow-wrap:anywhere]", warn ? WARN : "text-heading")}>{says}</dd>
        </div>
      ))}
    </dl>
  );
}
/* the quantity, on the green it has in the list */
const Qty = ({ n }) => (
  <span className="flex shrink-0 flex-col items-center rounded-xl bg-[var(--team-done)] px-3 py-1 text-approved-text">
    <b className="text-[20px] font-bold leading-6 tabular-nums">{n}</b>
    <span className="text-11 font-medium leading-[14px]">Quantity</span>
  </span>
);
function Body({ x, row }) {
  const { r, ph } = row;
  return (
    <>
      <div className="flex items-center gap-3 px-1">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-heading [overflow-wrap:anywhere]">{r.name}</h2>
          <p className="m-0 text-13 leading-[18px] text-ds-secondary">{[r.code, `sent ${r.sent}`].filter(Boolean).join(" · ")}</p>
        </div>
        {ph.found && ph.qty != null ? <Qty n={ph.qty} /> : null}
      </div>
      <Read x={x} ph={ph} className="-mb-5" />
    </>
  );
}

/* ---- ‹ 2/4 › on the photo: where you are, and the way on without a swipe ---- */
const LOOK = {
  glass: "bg-white/90 text-heading shadow-[0_1px_6px_rgba(16,24,40,0.16)] backdrop-blur-md",
  dark: "bg-white/10 text-white",
  solid: "bg-sunken text-heading",
};
export function Stepper({ at, n, look, onStep }) {
  const btn = "relative grid size-9 place-items-center rounded-full outline-none transition-colors before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-35";
  return (
    <span className={cx("pointer-events-auto inline-flex h-9 shrink-0 items-center rounded-full", LOOK[look])}>
      <button type="button" aria-label="The one before" disabled={at === 0} onClick={() => onStep(at - 1)} className={btn}>
        <Icon name="chevron-left" size="12px" />
      </button>
      <span aria-live="polite" className="min-w-9 text-center text-13 font-bold tabular-nums">
        {at + 1}/{n}
      </span>
      <button type="button" aria-label="The next one" disabled={at === n - 1} onClick={() => onStep(at + 1)} className={btn}>
        <Icon name="chevron-right" size="12px" />
      </button>
    </span>
  );
}

/* the photo takes all the room the words leave: here it IS what is looked at (and tapped, all but the foot). low: it gives way to them, down
   to a strip (an issue: its chat is read first) */
export function Photo({ grown, low = false, children }) {
  return (
    <div style={{ display: "contents", "--ph": "var(--peek-h, 700px)" }}>
      <div data-peek-photo="" className="flex grow flex-col [&>[data-peek-photo]]:grow" style={{ "--peek-h": grown ? "calc(var(--ph) + 112px)" : low ? "0px" : "var(--ph)" }}>
        {children}
      </div>
    </div>
  );
}

/* open: { rep, key } */
export function TeamPeek({ d, root, open, onOpen }) {
  const { x } = d;
  const [grown, setGrown] = useState(null); /* the card whose photo fills it */
  const openKey = open?.key;
  const rows = open ? d.uploadsOf(open.rep).filter((r) => r.type === "rx") : [];
  const at = rows.findIndex((r) => r.key === openKey);
  const entries = at < 0 ? [] : rows.map((row) => ({ id: row.key, row }));
  const step = (i) => {
    if (!entries[i]) return;
    setGrown(null);
    onOpen({ rep: open.rep, key: entries[i].id });
  };
  /* this photo, and the ones a swipe away */
  const srcOf = usePhotos(
    [0, 1, -1, 2]
      .map((by) => (at < 0 ? null : rows[at + by]))
      .filter((v) => v?.ph.url)
      .map((v) => ({ response: v.r.id, url: v.ph.url })),
  );
  const rep = open ? d.rowOf(open.rep) : null;
  return (
    <PeekCards
      open={at >= 0}
      frame={root}
      originOf={(id) => root.current?.querySelector(`[data-peek="${CSS.escape(id)}"]`) || null}
      entries={entries}
      index={Math.max(0, at)}
      onIndex={step}
      onClose={() => {
        setGrown(null);
        onOpen(null);
      }}
      full={Boolean(grown) && grown === openKey}
      onUnfull={() => setGrown(null)}
      title={(e) => e.row.r.name}
      tools={(e, me, look) => (me && entries.length > 1 ? <Stepper at={at} n={entries.length} look={look} onStep={step} /> : null)}
      hero={({ id, row }) => {
        const src = srcOf(row.ph.url);
        const big = grown === id;
        return (
          <Photo grown={big}>
            <PeekPhoto photos={[{ id, src: src === "err" ? null : src, alt: `Prescription of ${row.r.name}`, label: src === "err" ? "This photo could not be loaded" : undefined }]} index={0} grown={big} onGrow={(on) => setGrown(on ? id : null)} />
          </Photo>
        );
      }}
      body={({ row }) => (
        /* the card stands outside the screen's box: its colours again */
        <div className={cx("contents", C.primary)}>
          <Body x={x} row={row} />
        </div>
      )}
      bar={() =>
        rep ? (
          <div className={cx("flex items-center gap-3", C.primary)}>
            <Avatar name={rep.m.name} size={36} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-14 font-bold leading-5 text-heading">{rep.m.name}</span>
              <span className="truncate text-12 leading-4 text-ds-secondary">{[rep.m.tier, hqName(rep.m)].filter((v) => v && v !== "—").join(" · ")}</span>
            </span>
          </div>
        ) : null
      }
    />
  );
}

/* ---- on a computer: the one picked stays open beside the list (the service approval's own way). The photo is large; a tap on
   it opens the swipe card, to zoom ---- */
export function TeamPane({ d, rows, at, onPick, onZoom }) {
  const { x } = d;
  const row = rows[at];
  const srcOf = usePhotos([rows[at], rows[at + 1]].filter((v) => v?.ph.url).map((v) => ({ response: v.r.id, url: v.ph.url })));
  if (!row) return null;
  const { r, ph } = row;
  const src = srcOf(ph.url);
  return (
    <aside aria-label="Prescription" className="@container/pane flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-line">
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <h2 className="m-0 truncate text-16 font-bold leading-6 text-heading">{r.name}</h2>
          <span className="truncate text-12 leading-4 text-ds-secondary">{[r.code, `sent ${r.sent}`].filter(Boolean).join(" · ")}</span>
        </span>
        {ph.found && ph.qty != null ? <Qty n={ph.qty} /> : null}
        <Stepper at={at} n={rows.length} look="solid" onStep={(i) => onPick(rows[i].key)} />
      </header>
      <div key={row.key} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3 @[600px]/pane:flex-row">
        <button type="button" onClick={() => onZoom(row.key)} aria-label="Open the photo large" disabled={!src || src === "err"} className="group relative grid min-h-[260px] min-w-0 flex-1 cursor-zoom-in place-items-center overflow-hidden rounded-xl border border-line bg-sunken outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-default">
          {src && src !== "err" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={`Prescription of ${r.name}`} className="absolute inset-0 size-full object-contain p-2" />
          ) : (
            <span className="text-13 text-ds-secondary">{src === "err" ? "This photo could not be loaded" : ""}</span>
          )}
        </button>
        <div className="shrink-0 @[600px]/pane:w-[250px]">
          <Read x={x} ph={ph} />
        </div>
      </div>
    </aside>
  );
}
