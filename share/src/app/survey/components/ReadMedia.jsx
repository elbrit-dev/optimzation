'use client';

/* 2 Dec 2026 · photos in a sent answer, shared by To approve and the rep's History: the picture fetched as the person
   (their own file, or an approver's via survey_approval), kept while the app is open; a tap opens it over the page to
   zoom — pinch, drag, double tap, + / − (the cards' zoom). */

import { useEffect, useState } from 'react';
import { Dialog, Icon } from '@/design-system';
import { ZoomPane } from '@/app/approval-layout/components/swipe/ZoomPane';

const photoOf = new Map(); /* file address → a picture address on this phone, kept while the app is open */
/* each photo: a file address, or { url, response } — read signed in, and when that is refused (the file is private to
   the rep's answer) through survey_approval as its approver */
export function usePhotos(api, list) {
  const [, bump] = useState(0);
  const urls = list.map((x) => (typeof x === 'string' ? x : x.url));
  const respOf = Object.fromEntries(list.filter((x) => x && typeof x === 'object').map((x) => [x.url, x.response]));
  /* `mine`: the rep's own answer (History) — read through survey_my_file; else as the answer's approver */
  const mineOf = Object.fromEntries(list.filter((x) => x && typeof x === 'object').map((x) => [x.url, Boolean(x.mine)]));
  const key = urls.join('|');
  useEffect(() => {
    if (typeof api?.fileBlob !== 'function' || typeof URL?.createObjectURL !== 'function') return undefined;
    let gone = false;
    const want = urls.filter((u) => !photoOf.has(u));
    want.forEach((u) => photoOf.set(u, null));
    want.forEach((u) =>
      Promise.resolve(api.fileBlob(u))
        .catch(() => null)
        .then((b) => {
          if (b || !respOf[u]) return b;
          const via = mineOf[u] ? api.myFile : api.approvalFile;
          return typeof via === 'function' ? Promise.resolve(via.call(api, respOf[u], u)).catch(() => null) : null;
        })
        .then((b) => {
          if (!b) return photoOf.delete(u);
          photoOf.set(u, URL.createObjectURL(b));
          if (!gone) bump((n) => n + 1);
          return null;
        }),
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, key]);
  return photoOf;
}

/* 2 Dec 2026 · a photo in the answer: tap it and it opens over the page (not a new page), big, to zoom — pinch, drag
   around, double tap, + / − (the cards' zoom) */
export function PhotoPop({ src, name }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`See the photo ${name}`} className="group relative block w-full overflow-hidden rounded-lg bg-[#111]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name} className="max-h-72 w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]" />
        <span aria-hidden="true" className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-11 font-semibold text-white backdrop-blur-md">
          <Icon name="search-plus" size="sm" />
          Tap to zoom
        </span>
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen} backName="photo">
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport className="p-3">
            <Dialog.Popup className="w-[min(960px,96vw)] max-w-none gap-2 p-2">
              <div className="flex items-center gap-2 pl-1">
                <Dialog.Title className="min-w-0 flex-1 truncate text-12 font-semibold text-heading">{name}</Dialog.Title>
                <Dialog.Close aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-md text-ds-muted hover:bg-sunken">
                  <Icon name="times" size="sm" />
                </Dialog.Close>
              </div>
              <div className="relative h-[78dvh] overflow-hidden rounded-md bg-[#111]">
                <ZoomPane resetKey={src}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={name} className="absolute inset-0 size-full object-contain" draggable={false} />
                </ZoomPane>
              </div>
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

