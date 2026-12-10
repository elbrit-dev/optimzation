"use client";

/* 10 Dec 2026 (the user): the Blinkit peek cards -- the survey approval's viewer (PeekCards +
 * PeekPhoto, share/src/app) -- on the settlement and TA/DA approval pages. Tap a row: its card
 * grows out of it, the ones before / after peek beside it (swipe or tap to move), the bill photo
 * on top (tap it to fill the card and zoom), the details under it, the actions in one bar at the
 * bottom. Pull down or the chevron: back into the list.
 *
 *   entries  [{ id, title, sub, amount, chip: [cls, word], files: [billFile], body(ctx), bar(ctx) }]
 *            ctx = { me, photo(url) } -- photo(url) shows that bill filled in the card
 *   id / onId  the card open (null = closed); rows carry data-peek={id} inside frameRef
 *   onBill(file, files)  a PDF's "Open" (the page's own full-screen viewer)
 *   z  set when opened from inside a sheet: "var(--z-sheet)" (the card over the sheet)
 *   overlay / onOverlayClose  a panel over the card (an edit line), PeekCards' own */

import { useEffect, useMemo, useState } from "react";
import { PeekCards } from "@/app/survey/components/PeekCards";
import { PeekPhoto } from "@/app/approval-layout/components/PeekPhoto";
import { useFileUrls } from "./ui";

const CHIP = {
  ok: "bg-[#ecfdf3] text-[#067647]",
  need: "bg-[#fffaeb] text-[#b54708]",
  bad: "bg-[#fef3f2] text-[#b42318]",
  wait: "bg-[#f2f4f7] text-[#475467]",
  adv: "bg-[#f4f3ff] text-[#5925dc]",
};
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");

function BillHero({ conn, files, index, grown, onGrow, onIndex, onBill }) {
  const imgs = useMemo(() => files.filter((f) => f.kind === "image"), [files]);
  const urls = useFileUrls(conn, imgs);
  const pdf = files.find((f) => f.kind !== "image");
  if (!files.length) return <div className="h-14" aria-hidden="true" />;
  // no photo, only a PDF: a slim strip, not half the card (10 Dec 2026)
  if (!imgs.length) {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); if (pdf) onBill?.(pdf, files); }} className="flex h-24 w-full items-center justify-center gap-3 bg-[#111317] pl-14 pr-4 text-white">
        <span className="grid size-12 place-items-center rounded-xl bg-white/10 text-13 font-extrabold">{pdf?.kind === "pdf" ? "PDF" : "File"}</span>
        <span className="rounded-full bg-white/15 px-3.5 py-1.5 text-13 font-semibold">Open</span>
      </button>
    );
  }
  return (
    <PeekPhoto
      photos={imgs.map((f) => ({ id: f.url, src: urls[f.url], alt: f.name }))}
      index={index}
      grown={grown}
      onGrow={onGrow}
      onIndex={onIndex}
      fallback={
        <div className="grid h-full place-items-center">
          <button type="button" onClick={(e) => { e.stopPropagation(); if (pdf) onBill?.(pdf, files); }} className="grid place-items-center gap-2 text-white">
            <span className="grid size-20 place-items-center rounded-2xl bg-white/10 text-[18px] font-extrabold">{pdf?.kind === "pdf" ? "PDF" : "File"}</span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-12 font-semibold">Open</span>
          </button>
        </div>
      }
    />
  );
}

export function ClaimPeek({ conn, frameRef, entries, id, onId, onBill, z = null, overlay = null, onOverlayClose }) {
  const [mi, setMi] = useState({}); // id -> the photo shown
  const [big, setBig] = useState(null); // the card whose photo fills it
  const idx = entries.findIndex((e) => e.id === id);
  useEffect(() => { if (id && idx < 0) onId(null); }, [id, idx, onId]); // gone from the list (decided, filtered)
  const imgsOf = (e) => (e.files || []).filter((f) => f.kind === "image");
  const ctxOf = (e, me) => ({
    me,
    photo: (url) => {
      const k = imgsOf(e).findIndex((f) => f.url === url);
      if (k >= 0) { setMi((x) => ({ ...x, [e.id]: k })); setBig(e.id); }
      else { const f = (e.files || []).find((x) => x.url === url); if (f) onBill?.(f, e.files); }
    },
  });
  return (
    <PeekCards
      open={idx >= 0}
      z={z}
      overlay={overlay}
      onOverlayClose={onOverlayClose}
      frame={frameRef}
      originOf={(eid) => frameRef.current?.querySelector(`[data-peek="${CSS.escape(eid)}"]`) || null}
      entries={entries}
      index={Math.max(0, idx)}
      onIndex={(i) => { if (entries[i]) { setBig(null); onId(entries[i].id); } }}
      onClose={() => { setBig(null); onId(null); }}
      full={Boolean(big) && entries[idx]?.id === big}
      onUnfull={() => setBig(null)}
      title={(e) => e.title}
      hero={(e) => (
        <BillHero conn={conn} files={e.files || []} index={mi[e.id] || 0} grown={big === e.id}
          onGrow={(on) => setBig(on ? e.id : null)} onIndex={(i) => setMi((x) => ({ ...x, [e.id]: i }))} onBill={onBill} />
      )}
      body={(e, me) => (
        <div className="flex flex-col gap-3 px-1 pb-4 pt-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="min-w-0 text-[19px] font-bold leading-6 text-[#0b1220]">{e.title}</h3>
            {e.amount != null ? <span className="mt-0.5 shrink-0 text-[17px] font-bold tabular-nums text-[#0b1220]">{inr(e.amount)}</span> : null}
          </div>
          {(e.sub || e.chip?.[1]) && (
            <p className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-13 text-ds-secondary">
              {e.sub ? <span className="min-w-0">{e.sub}</span> : null}
              {e.chip?.[1] ? <span className={`rounded-full px-2 py-0.5 text-11 font-bold ${CHIP[e.chip[0]] || CHIP.wait}`}>{e.chip[1]}</span> : null}
            </p>
          )}
          {e.body(ctxOf(e, me))}
        </div>
      )}
      bar={(e, me) => e.bar(ctxOf(e, me))}
      tools={() => null}
      onPhotoStep={(eid, to) => setMi((x) => ({ ...x, [eid]: to }))}
    />
  );
}
