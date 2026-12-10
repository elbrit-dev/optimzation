'use client';

/* 10 Dec 2026 (the user): the Blinkit peek cards -- the survey approval's
 * viewer (PeekCards + PeekPhoto) -- on the Doctor Service pages, on a phone
 * (a wide screen keeps the list beside the detail pane). Tap a row: its card
 * grows out of it, the ones before / after peek beside it (swipe or tap to
 * move); the service attachment on top when it is a photo (tap it to fill the
 * card and zoom), a dark tile with Open for a PDF, nothing for no file; the
 * detail's sections under it; this viewer's actions in the bottom bar.
 *
 *   items       the list, in its order (rows carry data-row={id} in frameRef)
 *   id / onId   the card open (null = closed)
 *   body(e, me) / bar(e, me)   the card's sections and its bottom bar
 *   overlay     a modal over the cards (reason, confirm, the edit form)
 *
 * Back (the phone's, or Escape) closes the modal first, then the card --
 * never the page under it. */

import { useEffect, useState } from 'react';
import { PeekCards } from '@/app/survey/components/PeekCards';
import { PeekPhoto } from '@/app/approval-layout/components/PeekPhoto';
import { extOf } from './parts';

// what a browser can draw (HEIC cannot: it gets the tile with Open)
const isImg = (att) => /\.(png|jpe?g|webp|gif)$/i.test(String(att || '').split('?')[0]);

function Hero({ e, fileUrl, grown, onGrow }) {
  const url = e.att ? (fileUrl ? fileUrl(e.att) : e.att) : null;
  const img = isImg(e.att);
  /* the photo is loaded first: one that fails (a private file the browser may not fetch) gets the tile with Open,
     never a broken image over half the card (review, 10 Dec 2026) */
  const [load, setLoad] = useState('loading');
  useEffect(() => {
    if (!url || !img) return undefined;
    let off = false;
    setLoad('loading');
    const im = new window.Image();
    im.onload = () => { if (!off) setLoad('ready'); };
    im.onerror = () => { if (!off) setLoad('error'); };
    im.src = url;
    return () => { off = true; };
  }, [url, img]);
  if (!e.att) return <div className="h-14" aria-hidden="true" />;
  // not a photo (a PDF, a HEIC): a slim strip, not half the card (10 Dec 2026)
  if (!img) {
    return (
      <a href={url} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} className="flex h-24 w-full items-center justify-center gap-3 bg-[#111317] pl-14 pr-4 text-white no-underline">
        <span className="grid size-12 place-items-center rounded-xl bg-white/10 text-13 font-extrabold">{extOf(e.att).ext}</span>
        <span className="rounded-full bg-white/15 px-3.5 py-1.5 text-13 font-semibold">Open</span>
      </a>
    );
  }
  return (
    <PeekPhoto
      photos={load === 'ready' ? [{ id: e.att, src: url, alt: 'Service attachment' }] : []}
      index={0}
      grown={grown}
      onGrow={onGrow}
      onIndex={() => {}}
      fallback={
        <div className="grid h-full place-items-center">
          {load === 'loading' ? <span className="text-13 text-white/70">Loading…</span> : <a href={url} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} className="grid place-items-center gap-2 text-white no-underline">
            <span className="grid size-20 place-items-center rounded-2xl bg-white/10 text-[18px] font-extrabold">{extOf(e.att).ext}</span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-12 font-semibold">Open</span>
          </a>}
        </div>
      }
    />
  );
}

export function ServicePeek({ frameRef, items, id, onId, fileUrl, body, bar, overlay = null, onOverlayClose }) {
  const [big, setBig] = useState(null); // the card whose photo fills it
  const idx = items.findIndex((e) => e.id === id);
  useEffect(() => { if (id && idx < 0) onId(null); }, [id, idx, onId]); // gone from the list (filtered)
  // back / Escape: PeekCards' own back layer (10 Dec 2026) closes the prompt over the card, else the card
  return (
    <PeekCards
      open={idx >= 0}
      frame={frameRef}
      originOf={(eid) => frameRef.current?.querySelector(`[data-row="${CSS.escape(eid)}"]`) || null}
      entries={items}
      index={Math.max(0, idx)}
      onIndex={(i) => { if (items[i]) { setBig(null); onId(items[i].id); } }}
      onClose={() => { setBig(null); onId(null); }}
      full={Boolean(big) && items[idx]?.id === big}
      onUnfull={() => setBig(null)}
      title={(e) => e.doctorName}
      hero={(e) => <Hero e={e} fileUrl={fileUrl} grown={big === e.id} onGrow={(on) => setBig(on ? e.id : null)} />}
      body={(e, me) => body(e, me)}
      bar={(e, me) => bar(e, me)}
      tools={() => null}
      overlay={overlay}
      onOverlayClose={onOverlayClose}
    />
  );
}
