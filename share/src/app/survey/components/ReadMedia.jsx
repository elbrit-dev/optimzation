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


/* 2 Dec 2026 · History: a small photo row — the picture as a thumbnail, its name and size, "Tap to view" — and a
   tap opens it FULL SCREEN, the way a phone shows a photo: dark, a back arrow and the name on top, pinch / drag /
   double tap to zoom. While the picture loads the thumbnail shimmers; a file that can't be shown stays a plain row. */
export function PhotoThumb({ src, name = 'Photo', size = '', loading = false }) {
  const [open, setOpen] = useState(false);
  const can = Boolean(src);
  const body = (
    <>
      <span className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-sunken">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="size-full object-cover" />
        ) : loading ? (
          <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-line" />
        ) : (
          <Icon name="image" className="text-brand-text" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-13 font-semibold text-heading">{name}</span>
        <span className="text-12 text-ds-muted">
          {[size, can ? 'Tap to view' : loading ? 'Loading the photo…' : ''].filter(Boolean).join(' · ')}
        </span>
      </span>
      {can ? <Icon name="angle-right" className="shrink-0 text-ds-muted" /> : null}
    </>
  );
  return (
    <>
      {can ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`See the photo ${name}`}
          className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-2 text-left transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.99]"
        >
          {body}
        </button>
      ) : (
        <div className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-2">{body}</div>
      )}
      {can ? <PhotoViewer open={open} onOpenChange={setOpen} src={src} name={name} size={size} /> : null}
    </>
  );
}

export function PhotoViewer({ open, onOpenChange, src, name = 'Photo', size = '' }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} backName="photo">
      <Dialog.Portal>
        <Dialog.Backdrop className="bg-black" />
        <Dialog.Viewport className="p-0">
          <Dialog.Popup className="h-dvh max-h-none w-screen max-w-none gap-0 rounded-none bg-[#0b0f1a] p-0 text-white shadow-none">
            <div className="flex shrink-0 items-center gap-1 px-2 pb-2" style={{ paddingTop: 'max(8px, env(safe-area-inset-top, 0px))' }}>
              <Dialog.Close aria-label="Back" className="grid size-11 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/10">
                <Icon name="arrow-left" />
              </Dialog.Close>
              <div className="min-w-0 flex-1">
                <Dialog.Title className="truncate text-15 font-semibold text-white">{name}</Dialog.Title>
                {size ? <p className="text-12 text-white/60">{size}</p> : null}
              </div>
            </div>
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <ZoomPane resetKey={src}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={name} className="absolute inset-0 size-full object-contain" draggable={false} />
              </ZoomPane>
            </div>
            <p className="shrink-0 pt-3 text-center text-12 text-white/55" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }}>
              Pinch or double tap to zoom · drag to move
            </p>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
