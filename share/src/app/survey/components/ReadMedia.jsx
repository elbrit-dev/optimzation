'use client';

/* 2 Dec 2026 · photos in a sent answer, shared by To approve and the rep's History: the picture fetched as the person
   (their own file, or an approver's via survey_approval), kept while the app is open; a tap opens it over the page to
   zoom — pinch, drag, double tap, + / − (the cards' zoom). */

import { useEffect, useState } from 'react';
import { Dialog, Icon, cx } from '@/design-system';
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


/* 2 Dec 2026 · History: a small photo row — the thumbnail, the file's name and size, "Tap to view". A tap opens the
   photo RIGHT THERE, under the row in the same card (no new page, nothing over the page): pinch / double tap / + −
   to zoom, one finger still scrolls the page until it is zoomed. A tap on the row again folds it away. While the
   picture loads the thumbnail shimmers; a file that can't be shown stays a plain row. */
export function PhotoThumb({ src, name = 'Photo', size = '', loading = false }) {
  const [open, setOpen] = useState(false);
  const can = Boolean(src);
  const row = (
    <>
      <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-sunken">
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
          {[size, can ? (open ? 'Tap to hide' : 'Tap to view') : loading ? 'Loading the photo…' : ''].filter(Boolean).join(' · ')}
        </span>
      </span>
      {can ? <Icon name="chevron-down" className={cx('shrink-0 text-ds-muted transition-transform duration-200', open && 'rotate-180')} /> : null}
    </>
  );
  return (
    <div className={cx('overflow-hidden rounded-lg border bg-surface transition-colors', open ? 'border-line-strong' : 'border-line')}>
      {can ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={`${open ? 'Hide' : 'See'} the photo ${name}`}
          className="flex w-full items-center gap-3 p-2 text-left transition-colors hover:bg-sunken"
        >
          {row}
        </button>
      ) : (
        <div className="flex w-full items-center gap-3 p-2">{row}</div>
      )}
      {can ? (
        <div className={cx('grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
          <div className="min-h-0 overflow-hidden" aria-hidden={!open}>
            <div className="relative h-[min(62vh,420px)] border-t border-line bg-[#111]">
              <ZoomPane resetKey={open ? src : 'shut'}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={name} className="absolute inset-0 size-full object-contain" draggable={false} />
              </ZoomPane>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
