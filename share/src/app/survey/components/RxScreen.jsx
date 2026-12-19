'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, Sheet, cx } from '@/design-system';
import { HelpSheet } from './Tickets';
import { shortDate, daysLeft } from '../data/shape';
import { dropFile, keepFile, keptFile } from '../data/localFiles';
import { RX_BAR, RX_Q, rxAiMade, rxCount, rxCountAi, rxCounts, rxDate, rxDupLocal, rxDupText, rxFileKey, rxStop, rxFirst, rxFound, rxGoneList, rxGoneSave, rxGroups, rxInitials, rxLoad, rxReadName, rxRefused, rxSave, rxSent, rxState, rxTwinNext, rxUnread, rxWhen, rxIso, rxDmy } from '../data/rx';
import { RxCamera } from './RxCamera';
import { PeekCards, peekBtn } from './PeekCards';
import { PhotoStrip, SwipeDeck, ViewSwitch } from '@/app/approval-layout/components/swipe/SwipeParts';
import L from '@/app/approval-layout/components/look.module.css';
import { PhotoPop, usePhotos } from './ReadMedia';
import { ZoomPane } from '@/app/approval-layout/components/swipe/ZoomPane';
import { RxFound, RxQty as RxQtyRead, RxTable, rxTotalRow } from './RxTable';
import { rxDayRow, rxDayWords } from './RxDay';

/* 19 Dec 2026 · Send with no connection (or too slow): what to do, in plain words — the photos stay on the phone */
const sendText = (e) => (e?.offline ? 'No internet right now. Your photos are safe on this phone. Tap Send again.' : e?.message || 'could not send');

/* 3 Dec 2026 · A PRESCRIPTIONS SURVEY ON THE PHONE — the canvas "Prescriptions survey — CALBRIT 60K" (Rep 1 to 6).
 *
 *   ‹ CALBRIT 60K prescriptions                pinned: the survey's words and the progress stay in view on every screen
 *   This is the survey to get …
 *   5 prescriptions · 3 doctors   Due · History · N
 *   ▓▓▓▒▒░ 2 ready to send · 2 need you · 1 reading
 *   [Photo]                                    one button; the camera stays open (RxCamera)
 *   (All) (KR) (SG) (?) (MJ) (◌)               All = every photo as a list; a circle = that photo
 *   Needs you · Reading · Ready to send        each photo: its doctor (a dropdown, the AI's pick filled in),
 *                                              its date and whether the product is on it
 *   [Add photos]  [Send N ready]               the ready ones go to their doctors' answers; the rest wait here
 *
 * History (the pressed History pill): "← To do", what was sent back (with Upload again), and each sent prescription
 * with who has it now. Photos not sent yet live on this phone (data/rx.js). Only what the rep took is ever sent. */

const CHECK_MS = 2500;
const JOB_WAIT_MS = 20 * 60000;

function useRx(api, campaign, user) {
  const [items, setItems] = useState(() => (typeof window === 'undefined' ? [] : rxLoad(user, campaign)));
  const ref = useRef(items);
  ref.current = items;
  useEffect(() => {
    setItems(rxLoad(user, campaign));
  }, [user, campaign]);
  const put = useCallback(
    (fn) => {
      setItems((prev) => {
        const next = typeof fn === 'function' ? fn(prev) : fn;
        rxSave(user, campaign, next);
        return next;
      });
    },
    [user, campaign],
  );
  const patch = useCallback((id, p) => put((prev) => prev.map((x) => (x.id === id ? { ...x, ...(typeof p === 'function' ? p(x) : p) } : x))), [put]);
  return { items, ref, put, patch };
}

/* the photos' pictures on this phone (kept in IndexedDB), as addresses to show */
function useThumbs(items) {
  const [thumbs, setThumbs] = useState({});
  const key = items.map((x) => x.id).join('|');
  useEffect(() => {
    let gone = false;
    const want = items.filter((x) => !thumbs[x.id]);
    want.forEach((x) =>
      keptFile(x.key)
        .then((f) => {
          if (!f || gone || typeof URL?.createObjectURL !== 'function') return;
          const u = URL.createObjectURL(f);
          setThumbs((m) => ({ ...m, [x.id]: u }));
        })
        .catch(() => {}),
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return thumbs;
}

/* ---- small parts ---- */

/* one look for every card and button on this screen: soft radius, a gentle rise on entry, a press you can feel */
const CARD =
  'flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-[opacity,transform] duration-300 ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none';
const BTN =
  'flex h-11 items-center justify-center gap-1.5 rounded-xl border text-14 font-medium transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none';
const BTN_SOFT = `${BTN} border-brand-fill text-brand-text hover:bg-brand-tint`;
const BTN_PLAIN = `${BTN} border-line-strong text-heading hover:bg-sunken`;
/* 3 Dec 2026 · the List's rows: compact — one line per photo, a small action only when something is left to do */
const ROW =
  'flex flex-col gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-[opacity,transform] duration-300 ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none';
/* a row's small actions: pills under the doctor's name (the photo's width in from the left) */
const PILL =
  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-12 font-semibold transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none';
const PILL_GO = `${PILL} border-brand-fill bg-surface text-brand-text hover:bg-brand-tint`;
const PILL_WARN = `${PILL} border-warning-border bg-warning-wash text-pending-text hover:border-[#d48806]`;
const PILL_QUIET = `${PILL} border-line-strong bg-surface text-heading hover:bg-sunken`;
const UNDER = 'pl-[46px]';

/* how much of this screen the app's bottom nav covers: the screen's scroll area may end above the nav (app-uat) or run
   under it (a page that scrolls the window). The bar sits exactly on the nav either way, with nothing showing below it. */
function useNavOverlap(ref) {
  const [px, setPx] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const measure = () => {
      let navTop = window.innerHeight;
      document.querySelectorAll('nav').forEach((n) => {
        const r = n.getBoundingClientRect();
        if (window.getComputedStyle(n).position === 'fixed' && r.height > 0 && r.height < 160 && Math.abs(r.bottom - window.innerHeight) < 3 && r.width >= window.innerWidth * 0.6)
          navTop = Math.min(navTop, r.top);
      });
      let p = ref.current?.parentElement || null;
      while (p && p !== document.body && p !== document.documentElement) {
        const o = window.getComputedStyle(p).overflowY;
        if (o === 'auto' || o === 'scroll') break;
        p = p.parentElement;
      }
      const bottom = p && p !== document.body && p !== document.documentElement ? p.getBoundingClientRect().bottom : window.innerHeight;
      setPx(Math.max(0, Math.round(bottom - navTop)));
    };
    measure();
    const timers = [window.setTimeout(measure, 300), window.setTimeout(measure, 1500)];
    window.addEventListener('resize', measure);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('resize', measure);
    };
  }, [ref]);
  return `${px}px`;
}

/* the survey's product, highlighted wherever it appears in a line of words (title, the survey's words) */
function ProductMark({ children, plain = false }) {
  if (plain) return <mark className="bg-transparent font-semibold text-brand-text">{children}</mark>;
  return (
    <mark className="inline-flex items-center gap-1 rounded-md bg-brand-tint px-1.5 align-baseline font-semibold text-brand-text [box-decoration-break:clone]">
      <Icon name="tag" size="var(--fs-10, 10px)" className="shrink-0" />
      {children}
    </mark>
  );
}
function withProduct(text, product, plain = false) {
  const t = String(text || '');
  const p = String(product || '').trim();
  if (!p || p === 'the product') return t;
  const out = [];
  const low = t.toLowerCase();
  const key = p.toLowerCase();
  let i = 0;
  let k = 0;
  for (;;) {
    const j = low.indexOf(key, i);
    if (j < 0) break;
    if (j > i) out.push(t.slice(i, j));
    out.push(
      <ProductMark key={`p${k++}`} plain={plain}>
        {t.slice(j, j + p.length)}
      </ProductMark>,
    );
    i = j + p.length;
  }
  out.push(t.slice(i));
  return out;
}

function Spinner({ className }) {
  return <span aria-hidden="true" className={cx('block size-[18px] animate-spin rounded-full border-[2.5px] border-line-strong border-t-brand-fill motion-reduce:animate-none', className)} />;
}

/* a photo, small: the picture, and a mark for where it is */
function Thumb({ src, state, onOpen, label, small = false }) {
  const mark =
    state === 'ready' ? (
      <span className="absolute -bottom-1.5 -right-1.5 grid size-5 place-items-center rounded-full border-2 border-surface bg-approved-text text-on-brand">
        <Icon name="check" size="var(--fs-8, 8px)" />
      </span>
    ) : state === 'doctor' ? (
      <span className="absolute -bottom-1.5 -right-1.5 grid size-5 place-items-center rounded-full border-2 border-surface bg-[#d48806] text-12 font-bold leading-none text-on-brand">!</span>
    ) : state === 'notfound' || state === 'error' || state === 'dup' ? (
      <span className="absolute -bottom-1.5 -right-1.5 grid size-5 place-items-center rounded-full border-2 border-surface bg-danger-text text-on-brand">
        <Icon name="times" size="var(--fs-8, 8px)" />
      </span>
    ) : null;
  const pic = (
    <span className={cx('relative block shrink-0 rounded-md border border-line bg-[#fffdf6]', small ? 'h-12 w-9' : 'h-[58px] w-11')}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full rounded-[5px] object-cover" />
      ) : (
        <span aria-hidden="true" className="flex size-full flex-col gap-1 px-1.5 py-[7px]">
          <i className="block h-[3px] w-[70%] bg-[#8fa3cc]" />
          <i className="block h-0.5 w-[90%] bg-[#d6d0bd]" />
          <i className="block h-0.5 w-[80%] bg-[#d6d0bd]" />
          <i className="block h-0.5 w-[60%] bg-[#d6d0bd]" />
        </span>
      )}
      {state === 'reading' ? (
        <span className="absolute inset-0 grid place-items-center rounded-[5px] bg-surface/70">
          <Spinner />
        </span>
      ) : null}
      {mark}
    </span>
  );
  return onOpen && src ? (
    <button type="button" onClick={onOpen} aria-label={`See the photo${label ? ` for ${label}` : ''}`} className="shrink-0 rounded-md">
      {pic}
    </button>
  ) : (
    <span aria-hidden="true" className="shrink-0">
      {pic}
    </span>
  );
}

/* 4 Dec 2026 · a doctor's photos, small: the first one on a little stack, and how many */
function StackThumb({ src, n = 1, state }) {
  return (
    <span className="relative shrink-0">
      {n > 1 ? <span aria-hidden="true" className="absolute left-1 top-0.5 h-12 w-9 rotate-6 rounded-md border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.08)]" /> : null}
      <Thumb small src={src} state={state} />
      {n > 1 ? (
        <span className="absolute -left-1.5 -top-1.5 z-[1] grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-surface bg-heading px-1 text-10 font-bold leading-none tabular-nums text-on-brand">
          {n}
        </span>
      ) : null}
    </span>
  );
}

/* 4 Dec 2026 · a doctor's photos opened in a List card or History: the cards' photo, story style (a bar per photo on
   top, tap the sides for the next / the one before, ‹ › and pinch to zoom) */
function RxViewer({ media, index, onIndex }) {
  return (
    <div className="relative h-60 overflow-hidden rounded-xl border border-line">
      <PhotoStrip media={media} index={index} onIndex={onIndex} light />
    </div>
  );
}

/* the product's line under a photo: ✓ CALBRIT 60K · ✕ CALBRIT 60K not found */
function ProductLine({ it, product }) {
  const found = rxFound(it);
  const date = rxDate(it);
  const bad = found !== true;
  return (
    <span className={cx('flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap text-12 leading-[17px]', bad && !it.anyway ? 'font-medium text-danger-text' : 'text-ds-secondary')}>
      {date ? <span className="shrink-0">{date} ·</span> : null}
      {found === true ? (
        <>
          <Icon name="check" size="var(--fs-12, 12px)" className="shrink-0 text-approved-text" />
          <span className="truncate">{product}</span>
        </>
      ) : rxUnread(it) ? (
        <>
          <Icon name="times" size="var(--fs-12, 12px)" className="shrink-0" />
          <span className="truncate">Couldn’t read the photo</span>
        </>
      ) : (
        <>
          <Icon name="times" size="var(--fs-12, 12px)" className="shrink-0" />
          <span className="truncate">{product} not found</span>
        </>
      )}
    </span>
  );
}

/* 4 Dec 2026 · a doctor's colour, always the same one (the List's circles, the picker's tiles) */
const DOC_TONES = ['bg-[#a3520b]', 'bg-[#0e7490]', 'bg-[#92400e]', 'bg-[#c2410c]', 'bg-[#1d4ed8]', 'bg-[#0f766e]', 'bg-[#6d28d9]', 'bg-[#be123c]'];
function docTone(k) {
  let h = 0;
  for (const ch of String(k)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return DOC_TONES[h % DOC_TONES.length];
}

/* THE DOCTOR, a dropdown: the AI's pick filled in ("AI pick"); open: a search over the rep's mapped doctors, the closest
   ones to the name read on the photo, and "Not here? Retake the photo". One is open at a time. */
function DoctorSelect({ api, campaign, it, open, onOpen, onPick, onRetake, compact = false, changeLabel = 'Change', chips = false, pill = null }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  useEffect(() => {
    if (!open) {
      setQ('');
      setFound(null);
      return undefined;
    }
    // the search gets the cursor only with a mouse or trackpad; on a phone the keyboard would cover the closest doctors
    const fine = typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;
    const t = fine ? setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 120) : null;
    return () => t && clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open || !q.trim()) {
      setFound(null);
      return undefined;
    }
    let gone = false;
    setBusy(true);
    const t = setTimeout(() => {
      Promise.resolve(api.rxMatch({ campaign, q }))
        .then((m) => !gone && setFound(m?.doctors ?? []))
        .catch(() => !gone && setFound([]))
        .finally(() => !gone && setBusy(false));
    }, 250);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [api, campaign, open, q]);
  const has = Boolean(it.doctor);
  const ai = has && it.match?.pick && it.doctor.name === it.match.pick;
  const read = rxReadName(it);
  const list = found ?? it.match?.doctors ?? [];
  const cap = found ? (busy ? 'Searching…' : `${found.length} found`) : it.match?.mine || !read ? 'Your doctors' : `Closest to “${read}”`;
  const listId = `rx-docs-${it.id}`;
  /* the closest matches to what the photo says (the AI's list), for one tap; the rest are in the sheet */
  const near = (it.match?.doctors || []).slice(0, 6);
  const showChips = chips && !has;
  return (
    <div className={pill || (compact && has) ? 'shrink-0' : 'flex flex-col gap-1.5'}>
      {pill ? (
        <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-expanded={open} aria-label={has ? `Doctor: ${it.doctor.label}. Change it` : 'Choose the doctor'} className={pill}>
          <Icon name={has ? 'pencil' : 'user-plus'} size="var(--fs-12, 12px)" />
          {has ? changeLabel : 'Choose doctor'}
        </button>
      ) : showChips ? (
        /* 4 Dec 2026 · no doctor yet: "No doctor matched" (10 Dec) on one line, then the closest doctors as tiles in one row (swipe
           it sideways; the AI's closest first), and Search at the end — one tap, no scrolling down the card */
        <div className="flex flex-col gap-2">
          <div className="flex min-w-0 items-center gap-2 rounded-xl bg-warning-wash px-2.5 py-1.5">
            <Icon name="user-plus" size="var(--fs-14, 14px)" className="shrink-0 text-pending-text" />
            <span className="min-w-0 truncate text-12 font-medium leading-4 text-pending-text">
              {read ? 'No doctor matched' : 'Name not readable on the photo'}
            </span>
          </div>
          <div role="listbox" aria-label="Your closest doctors" className="-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {near.map((d, i) => {
              const best = i === 0 && (d.name === it.match?.pick || (it.match?.fit || 0) > 0);
              return (
                <button
                  key={d.name}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onPick({ name: d.name, label: d.label, meta: d.meta || '' })}
                  title={d.meta || d.label}
                  className={cx(
                    'flex w-[136px] shrink-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]',
                    best ? 'border-brand-fill bg-brand-tint' : 'border-line-strong bg-surface hover:bg-sunken',
                  )}
                >
                  <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-11 font-bold text-white', docTone(d.name))}>{rxInitials(d.label)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-12 font-semibold leading-4 text-heading">{d.label}</span>
                    <span className={cx('flex items-center gap-1 truncate text-10 leading-4', best ? 'font-semibold text-brand-text' : 'text-ds-secondary')}>
                      {best ? <Icon name="sparkles" size="var(--fs-10, 10px)" className="shrink-0" /> : null}
                      <span className="truncate">
                        {best
                          ? 'Closest'
                          : String(d.meta || '')
                              .split('·')
                              .pop()
                              .trim() || 'Your doctor'}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onOpen}
              aria-haspopup="dialog"
              aria-expanded={open}
              className="flex w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface px-2 py-1.5 text-12 font-semibold text-ds-secondary transition-colors hover:bg-sunken hover:text-heading"
            >
              <Icon name="search" size="var(--fs-12, 12px)" />
              {near.length ? 'Search' : 'Find doctor'}
            </button>
          </div>
        </div>
      ) : compact && has ? (
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`Doctor: ${it.doctor.label}. Change it`}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-line-strong bg-surface px-2.5 text-12 font-semibold text-heading transition-colors hover:bg-sunken active:scale-[0.97]"
        >
          {changeLabel}
          <Icon name="chevron-down" size="var(--fs-10, 10px)" className="text-ds-secondary" />
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`Doctor: ${has ? it.doctor.label : 'not chosen'}. ${has ? 'Change it' : 'Choose the doctor'}`}
          className={cx(
            'flex w-full items-center gap-2 border text-left transition-[border-color,background-color,box-shadow] duration-200 active:scale-[0.99]',
            compact ? 'h-10 rounded-lg pl-3 pr-2.5' : 'h-12 rounded-xl pl-3.5 pr-3',
            open ? 'border-2 border-brand-fill' : has ? 'border-line-strong bg-surface' : 'border-warning-border bg-warning-wash',
          )}
        >
          <span className="shrink-0 text-12 text-ds-secondary">Doctor</span>
          <span className={cx('min-w-0 flex-1 truncate', compact ? 'text-13' : 'text-14', has ? 'font-semibold text-heading' : 'font-medium text-pending-text')}>
            {has ? it.doctor.label : 'Choose the doctor'}
          </span>
          {has && !compact && !ai ? (
            <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-sunken px-[7px] text-11 font-bold text-ds-secondary">Picked by you</span>
          ) : null}
          <Icon name="chevron-down" size="var(--fs-14, 14px)" className={cx('shrink-0 text-ds-secondary transition-transform', open && 'rotate-180')} />
        </button>
      )}
      {/* open: a sheet over the screen, so the pinned head and the bar never hide the list */}
      <Sheet.Root open={open} onOpenChange={(o) => !o && open && onOpen()}>
        <Sheet.Popup surface="app">
          <Sheet.Header>
            <div className="flex min-w-0 flex-col gap-0.5">
              <Sheet.Title>Choose the doctor</Sheet.Title>
              <Sheet.Description>{read ? `The photo says “${read}”. Pick from your mapped doctors.` : 'Pick from your mapped doctors.'}</Sheet.Description>
            </div>
            <Sheet.Close />
          </Sheet.Header>
          <Sheet.Toolbar>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-ds-muted focus-within:border-brand-fill focus-within:ring-2 focus-within:ring-brand-tint">
              <Icon name="search" size="var(--fs-14, 14px)" />
              <span className="sr-only">Search your doctors</span>
              <input
                ref={inputRef}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search your doctors"
                className="min-w-0 flex-1 border-0 bg-transparent text-16 text-body outline-none"
              />
              {busy ? <Spinner /> : null}
            </label>
          </Sheet.Toolbar>
          <Sheet.Body>
            <div className="flex flex-col gap-1.5 pb-2">
              <span className="px-1 text-11 font-bold uppercase tracking-[0.05em] text-ds-secondary">{cap}</span>
              <div id={listId} role="listbox" aria-label="Doctors" className="flex flex-col gap-1.5">
                {list.map((d) => {
                  const on = it.doctor?.name === d.name;
                  const close = d.name === it.match?.pick;
                  return (
                    <button
                      key={d.name}
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() =>
                        onPick({
                          name: d.name,
                          label: d.label,
                          meta: d.meta || '',
                        })
                      }
                      className={cx(
                        'flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.99] motion-reduce:transition-none',
                        on ? 'border-brand-fill bg-brand-tint' : 'border-line bg-surface hover:bg-sunken',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cx('flex size-9 shrink-0 items-center justify-center rounded-full text-12 font-semibold', on ? 'bg-brand-fill text-on-brand' : 'bg-sunken text-heading')}
                      >
                        {rxInitials(d.label)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <b className="truncate text-14 leading-5 text-heading">{d.label}</b>
                        {d.meta ? <span className="truncate text-12 leading-[17px] text-ds-secondary">{d.meta}</span> : null}
                      </span>
                      {close ? (
                        <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-success-wash px-[7px] text-11 font-bold text-approved-text">
                          Closest
                        </span>
                      ) : null}
                      {on ? <Icon name="check" size="var(--fs-14, 14px)" className="shrink-0 text-brand-text" /> : null}
                    </button>
                  );
                })}
                {!list.length ? (
                  <p className="m-0 rounded-xl border border-dashed border-line-strong px-3 py-4 text-center text-13 text-ds-secondary">
                    {found ? 'None of your doctors match. Check the spelling.' : 'No doctors are mapped to you in the ERP.'}
                  </p>
                ) : null}
              </div>
            </div>
          </Sheet.Body>
          <Sheet.Footer>
            <button type="button" onClick={onRetake} className={cx(BTN_SOFT, 'w-full')}>
              <Icon name="camera" size="var(--fs-14, 14px)" />
              Not here? Retake the photo
            </button>
          </Sheet.Footer>
        </Sheet.Popup>
      </Sheet.Root>
    </div>
  );
}

/* one photo not sent yet: what the AI found, the doctor, and what is left to do */
/* bare (3 Dec 2026): only what is left to do, for a card in the Cards deck — the deck card already shows the photo,
   the doctor and the product line */
function PhotoCard({ api, campaign, product, it, thumb, openPick, setOpenPick, onPick, onRetake, onAnyway, onUndoAnyway, onRemove, onRetry, onReport = null, big = false, bare = false, apOn = true }) {
  /* 12 Dec 2026 (user: "Report should be there once there's an issue, like unable to upload photos") */
  const reportLink = (label) =>
    onReport ? (
      <button type="button" onClick={onReport} className="inline-flex items-center gap-1.5 self-start text-12 font-semibold text-brand-text hover:underline">
        <Icon name="flag" size="var(--fs-10, 10px)" />
        {label}
      </button>
    ) : null;
  const s = rxState(it);
  const read = rxReadName(it);
  const found = rxFound(it);
  const [zoom, setZoom] = useState(false);
  const dense = !big && !bare;
  const pickProps = { api, campaign, it, open: openPick === it.id, onOpen: () => setOpenPick(openPick === it.id ? null : it.id), onPick: (d) => onPick(d), onRetake, compact: true };
  if (dense && s === 'reading') {
    return (
      <article aria-label="A photo still being read" className={ROW}>
        <div className="flex items-center gap-2.5">
          <Thumb small src={thumb} state="reading" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="truncate text-14 font-semibold leading-5 text-heading">{it.step === 'upload' ? 'Sending the photo…' : 'Reading the photo…'}</b>
            <span aria-hidden="true" className="relative h-1 overflow-hidden rounded-full bg-[#e6e6e6]">
              <span className="absolute inset-y-0 left-0 w-2/5 animate-[rxbar_1.4s_ease-in-out_infinite] rounded-full bg-brand-fill motion-reduce:animate-none" />
            </span>
            <style>{'@keyframes rxbar{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}'}</style>
          </span>
        </div>
      </article>
    );
  }
  if (dense && s === 'error') {
    return (
      <article aria-label="A photo that couldn't be sent" className={ROW}>
        <div className="flex items-center gap-2.5">
          <Thumb small src={thumb} state="error" />
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="truncate text-14 font-semibold leading-5 text-heading">The photo didn’t go through</b>
            <span className="truncate text-12 leading-4 text-danger-text">{it.err || 'Check your connection.'}</span>
          </span>
        </div>
        <div className={cx('flex flex-wrap items-center gap-2', UNDER)}>
          <button type="button" onClick={onRetry} className={PILL_GO}>
            <Icon name="replay" size="var(--fs-12, 12px)" />
            Try again
          </button>
          <button type="button" onClick={onRemove} className={PILL_QUIET}>
            Remove
          </button>
        </div>
      </article>
    );
  }
  if (s === 'reading' && bare) {
    return (
      <div className="flex flex-col gap-2">
        <div aria-hidden="true" className="relative h-1 overflow-hidden rounded-full bg-[#e6e6e6]">
          <span className="absolute inset-y-0 left-0 w-2/5 animate-[rxbar_1.4s_ease-in-out_infinite] rounded-full bg-brand-fill motion-reduce:animate-none" />
        </div>
        <style>{'@keyframes rxbar{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}'}</style>
        <span className="text-13 leading-[18px] text-ds-secondary">Finding the doctor and {product}. This fills in by itself in a few seconds.</span>
      </div>
    );
  }
  if (s === 'reading') {
    return (
      <article aria-label="A photo still being read" className={CARD}>
        <div className="flex items-center gap-3">
          <Thumb src={thumb} state="reading" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <b className="truncate text-[15px] font-semibold leading-5 text-heading">{it.step === 'upload' ? 'Sending the photo…' : 'Reading the photo…'}</b>
            <span className="truncate text-12 leading-[17px] text-ds-secondary">Finding the doctor and {product}</span>
          </span>
        </div>
        <div aria-hidden="true" className="relative h-1 overflow-hidden rounded-full bg-[#e6e6e6]">
          <span className="absolute inset-y-0 left-0 w-2/5 animate-[rxbar_1.4s_ease-in-out_infinite] rounded-full bg-brand-fill motion-reduce:animate-none" />
        </div>
        <style>{'@keyframes rxbar{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}'}</style>
        <span className="text-12 leading-[17px] text-ds-secondary">Takes a few seconds. No need to wait: keep taking photos.</span>
      </article>
    );
  }
  if (s === 'error' && bare) {
    return (
      <div className="flex flex-col gap-2.5">
        <span className="text-13 leading-[18px] text-danger-text">{it.err || 'The photo didn’t go through. Check your connection.'}</span>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onRetry} className={BTN_SOFT}>
            <Icon name="replay" size="var(--fs-14, 14px)" />
            Try again
          </button>
          <button type="button" onClick={onRemove} className={BTN_PLAIN}>
            Remove it
          </button>
        </div>
        {reportLink('Still not going? Report it')}
      </div>
    );
  }
  if (s === 'error') {
    return (
      <article aria-label="A photo that couldn't be sent" className={CARD}>
        <div className="flex items-center gap-3">
          <Thumb src={thumb} state="error" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <b className="truncate text-[15px] font-semibold leading-5 text-heading">The photo didn’t go through</b>
            <span className="text-12 leading-[17px] text-danger-text">{it.err || 'Check your connection.'}</span>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onRetry} className={BTN_SOFT}>
            <Icon name="replay" size="var(--fs-14, 14px)" />
            Try again
          </button>
          <button type="button" onClick={onRemove} className={BTN_PLAIN}>
            Remove it
          </button>
        </div>
        {reportLink('Still not going? Report it')}
      </article>
    );
  }
  const title = it.doctor?.label || (read ? `It says “${read}”` : 'Doctor’s name not readable');
  const fit = Number(it.match?.fit) || 0;
  const aiPick = it.doctor && it.match?.pick && it.doctor.name === it.match.pick;
  const say =
    s === 'doctor'
      ? read
        ? 'No doctor matched. Choose the doctor:'
        : 'Name not readable. Choose the doctor:'
      : aiPick && fit > 1 && read
        ? `It says “${read}”. Change the doctor if it’s wrong.`
        : '';
  const inner = (
    <>
      {s === 'notfound' ? (
        <>
          <span className="text-13 leading-[18px] text-ds-secondary">
            {it.step === 'failed'
              ? 'This photo couldn’t be checked. Retake it, or send it anyway.'
              : rxUnread(it)
                ? `Can’t read this photo${it.read?.reason ? ` (${String(it.read.reason).replace(/\.$/, '').toLowerCase()})` : ''}. Retake it if it’s blurry, dark or cut off.`
                : `${product} not found. Retake it if it’s blurry or cut off.`}
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onRetake} className={BTN_SOFT}>
              <Icon name="replay" size="var(--fs-14, 14px)" />
              Retake photo
            </button>
            <button type="button" onClick={onAnyway} className={BTN_PLAIN}>
              Send anyway
            </button>
          </div>
          {/* 14 Dec 2026 (user: "for the product not found, make it submittable anyway, don't need to have report") */}
          {it.claim?.status === 'open' ? (
            <span className="flex items-center gap-1.5 text-12 font-medium text-brand-text">
              <Icon name="clock" size="var(--fs-10, 10px)" />
              With Survey Center
            </span>
          ) : it.claim?.status === 'rejected' ? (
            <span className="flex items-center gap-1.5 text-12 font-medium text-danger-text">
              <Icon name="times-circle" size="var(--fs-10, 10px)" />
              Survey Center: tablet not on it
            </span>
          ) : null}
        </>
      ) : null}
      {s !== 'notfound' && say ? <span className={cx('text-12 leading-[17px]', s === 'doctor' ? 'text-13 leading-[18px] text-pending-text' : 'text-ds-secondary')}>{say}</span> : null}
      {it.anyway && found !== true ? (
        <span className="flex items-center gap-1.5 rounded-lg bg-warning-wash px-2.5 py-1.5 text-12 font-medium text-pending-text">
          <Icon name="flag" size="var(--fs-12, 12px)" className="shrink-0" />
          <span className="min-w-0 flex-1">Goes marked “{product} not found”.{apOn ? ' Your manager checks it.' : ''}</span>
          <button type="button" onClick={onUndoAnyway} className="shrink-0 font-semibold text-brand-text">
            Undo
          </button>
        </span>
      ) : null}
      {/* the doctor can always be changed here (a photo whose product wasn't found too) */}
      <DoctorSelect api={api} campaign={campaign} it={it} open={openPick === it.id} onOpen={() => setOpenPick(openPick === it.id ? null : it.id)} onPick={(d) => onPick(d)} onRetake={onRetake} />
    </>
  );
  const innerBare = (
    <>
      {/* the doctor first, and always changeable (a photo whose product wasn't found too) */}
      <DoctorSelect api={api} campaign={campaign} it={it} open={openPick === it.id} onOpen={() => setOpenPick(openPick === it.id ? null : it.id)} onPick={(d) => onPick(d)} onRetake={onRetake} />
      {s === 'notfound' ? (
        <>
          <span className="text-13 leading-[18px] text-ds-secondary">
            {it.step === 'failed'
              ? 'This photo couldn’t be checked. Retake it, or send it anyway.'
              : rxUnread(it)
                ? `Can’t read this photo${it.read?.reason ? ` (${String(it.read.reason).replace(/\.$/, '').toLowerCase()})` : ''}. Retake it if it’s blurry, dark or cut off.`
                : `${product} not found. Retake it if it’s blurry or cut off.`}
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onRetake} className={BTN_SOFT}>
              <Icon name="replay" size="var(--fs-14, 14px)" />
              Retake photo
            </button>
            <button type="button" onClick={onAnyway} className={BTN_PLAIN}>
              Send anyway
            </button>
          </div>
          {/* 14 Dec 2026 (user: "for the product not found, make it submittable anyway, don't need to have report") */}
          {it.claim?.status === 'open' ? (
            <span className="flex items-center gap-1.5 text-12 font-medium text-brand-text">
              <Icon name="clock" size="var(--fs-10, 10px)" />
              With Survey Center
            </span>
          ) : it.claim?.status === 'rejected' ? (
            <span className="flex items-center gap-1.5 text-12 font-medium text-danger-text">
              <Icon name="times-circle" size="var(--fs-10, 10px)" />
              Survey Center: tablet not on it
            </span>
          ) : null}
        </>
      ) : null}
      {s !== 'notfound' && say ? <span className={cx('text-12 leading-[17px]', s === 'doctor' ? 'text-13 leading-[18px] text-pending-text' : 'text-ds-secondary')}>{say}</span> : null}
      {it.anyway && found !== true ? (
        <span className="flex items-center gap-1.5 rounded-lg bg-warning-wash px-2.5 py-1.5 text-12 font-medium text-pending-text">
          <Icon name="flag" size="var(--fs-12, 12px)" className="shrink-0" />
          <span className="min-w-0 flex-1">Goes marked “{product} not found”.{apOn ? ' Your manager checks it.' : ''}</span>
          <button type="button" onClick={onUndoAnyway} className="shrink-0 font-semibold text-brand-text">
            Undo
          </button>
        </span>
      ) : null}
    </>
  );
  if (bare) return <div className="flex flex-col gap-2.5">{innerBare}</div>;
  if (dense) {
    return (
      <article aria-label={`${title}${s === 'ready' ? ', ready' : s === 'notfound' ? `, ${product} not found` : ', choose the doctor'}`} className={ROW}>
        <div className="flex items-center gap-2.5">
          <Thumb small src={thumb} state={s} onOpen={() => setZoom((z) => !z)} label={title} />
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="flex min-w-0 items-center gap-1 text-14 font-semibold leading-5 text-heading">
              <span className="truncate">{title}</span>
            </b>
            <ProductLine it={it} product={product} />
          </span>
          {it.doctor ? <DoctorSelect {...pickProps} /> : null}
        </div>
        {zoom && thumb ? <PhotoPop src={thumb} name={title} /> : null}
        {!it.doctor ? (
          <div className={UNDER}>
            <DoctorSelect {...pickProps} compact={false} chips />
          </div>
        ) : null}
        {s === 'notfound' ? (
          <div className={cx('flex flex-wrap items-center gap-2', UNDER)}>
            <button type="button" onClick={onRetake} className={PILL_GO}>
              <Icon name="camera" size="var(--fs-12, 12px)" />
              Retake
            </button>
            <button type="button" onClick={onAnyway} className={PILL_WARN}>
              <Icon name="send" size="var(--fs-12, 12px)" />
              Send anyway
            </button>
          </div>
        ) : null}
        {it.anyway && found !== true ? (
          <span className={cx('flex items-center gap-1.5 text-12 font-medium text-pending-text', UNDER)}>
            <Icon name="flag" size="var(--fs-12, 12px)" className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">Goes marked “{product} not found”</span>
            <button type="button" onClick={onUndoAnyway} className="shrink-0 font-semibold text-brand-text">
              Undo
            </button>
          </span>
        ) : null}
      </article>
    );
  }
  return (
    <article aria-label={`${title}${s === 'ready' ? ', ready' : s === 'notfound' ? `, ${product} not found` : ', choose the doctor'}`} className={CARD}>
      <div className="flex items-center gap-3">
        <Thumb src={thumb} state={s} onOpen={() => setZoom((z) => !z)} label={title} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <b className="truncate text-[15px] font-semibold leading-5 text-heading">{title}</b>
          <ProductLine it={it} product={product} />
        </span>
      </div>
      {zoom && thumb ? <PhotoPop src={thumb} name={title} /> : null}
      {big && thumb && !zoom ? <PhotoPop src={thumb} name={title} /> : null}
      {inner}
    </article>
  );
}

/* nothing on the phone yet: one card — what happens to a photo, and the one button, Photo.
   more = some were sent already (the words say "next" instead of "first") */
function FirstPhoto({ product, disabled, onPhoto, more = false, apOn = true }) {
  const steps = [
    ['camera', 'Photo', 'One prescription per photo'],
    ['search', 'It’s read', `The doctor and ${product || 'the product'} are found`],
    /* 11 Dec 2026 · no approval on the survey: nobody approves it */
    ['send', 'You send', apOn ? 'Your manager approves' : 'It counts as soon as it’s sent'],
  ];
  return (
    <section
      aria-label="Take a photo"
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-[opacity,transform] duration-300 ease-out starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none"
    >
      <div className="flex flex-col gap-1">
        <b className="text-16 font-semibold leading-[22px] text-heading">{more ? 'Take the next photos' : 'Take your first photo'}</b>
        <span className="text-13 leading-[19px] text-ds-secondary">Take as many as you have. Each one shows here with its doctor.</span>
      </div>
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
        {steps.map(([icon, title, sub], i) => (
          <li key={title} className="flex items-center gap-3">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand-text">
              <Icon name={icon} size="var(--fs-14, 14px)" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-14 font-medium leading-5 text-heading">
                <span className="sr-only">Step {i + 1}: </span>
                {title}
              </span>
              <span className="text-12 leading-[17px] text-ds-secondary">{sub}</span>
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={disabled}
        onClick={onPhoto}
        className="flex h-[52px] items-center justify-center gap-2.5 rounded-xl bg-brand-fill text-16 font-semibold text-on-brand shadow-[0_4px_12px_rgba(9,88,217,0.25)] transition-[background-color,transform,box-shadow] duration-150 ease-out hover:bg-brand-fill-hover active:scale-[0.98] active:shadow-none disabled:opacity-50 disabled:shadow-none motion-reduce:transition-none"
      >
        <Icon name="camera" size="var(--fs-18, 18px)" />
        Photo
      </button>
    </section>
  );
}

/* the not-found box ("Rep 5"): what the AI read, and Retake / Send it anyway / decide later */
function NotFoundSheet({ it, thumb, rx, onClose, onRetake, onAnyway }) {
  const apOn = rx?.approval == null ? true : Boolean(rx.approval); /* 11 Dec 2026 · no approval: nobody checks it */
  const product = rx?.label || rx?.product || 'the product';
  const open = Boolean(it);
  const read = it ? rxReadName(it) : '';
  return (
    <Sheet.Root open={open} onOpenChange={(o) => !o && onClose()} desktop="dialog">
      <Sheet.Popup surface="app">
        {it ? (
          <>
            <Sheet.Header>
              <div className="flex min-w-0 items-start gap-3">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-danger-wash text-danger-text">
                  <Icon name="exclamation-circle" />
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Sheet.Title>{rx?.nf_title || `${product} not found`}</Sheet.Title>
                  <p className="text-13 leading-[18px] text-ds-secondary">
                    {rx?.nf_text || `${product} isn’t on this prescription. Send it anyway?${apOn ? ' Your manager will check it.' : ''}`}
                  </p>
                </div>
              </div>
              <Sheet.Close />
            </Sheet.Header>
            <Sheet.Body>
              <div className="flex flex-col gap-3.5">
                <div className="flex gap-3 rounded-xl border border-line bg-sunken p-2.5">
                  <span className="relative h-[84px] w-16 shrink-0 overflow-hidden rounded-md border border-line bg-[#fffdf6]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : null}
                  </span>
                  <dl className="m-0 grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] content-start gap-x-2.5 gap-y-1.5 text-13 leading-[18px]">
                    <dt className="text-ds-secondary">Doctor</dt>
                    <dd className="m-0 flex items-center gap-1 font-semibold text-heading">
                      {it.doctor ? <Icon name="check" size="var(--fs-12, 12px)" className="shrink-0 text-approved-text" /> : null}
                      <span className="truncate">{it.doctor?.label || (read ? `“${read}”` : 'Not readable')}</span>
                    </dd>
                    <dt className="text-ds-secondary">Date</dt>
                    <dd className="m-0 text-body">{rxDate(it) || '—'}</dd>
                    <dt className="text-ds-secondary">Product</dt>
                    <dd className="m-0 flex items-center gap-1 font-semibold text-danger-text">
                      <Icon name="times" size="var(--fs-12, 12px)" className="shrink-0" />
                      {rxUnread(it) ? 'Couldn’t read the photo' : `No ${product}`}
                    </dd>
                  </dl>
                </div>
                <b className="text-14 leading-5 text-heading">What do you want to do?</b>
                <button type="button" onClick={onRetake} className="flex min-h-[60px] items-center gap-3 rounded-xl bg-brand-fill px-3.5 py-2.5 text-left text-on-brand">
                  <Icon name="replay" className="shrink-0" />
                  <span className="flex flex-col gap-px">
                    <b className="text-16 font-medium leading-[21px]">No, retake the photo</b>
                    <span className="text-12 leading-4 opacity-90">{product} is on it, but the photo is blurry or cut off</span>
                  </span>
                </button>
                <button type="button" onClick={onAnyway} className="flex min-h-[60px] items-center gap-3 rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-left text-heading">
                  <Icon name="send" className="shrink-0" />
                  <span className="flex flex-col gap-px">
                    <b className="text-16 font-medium leading-[21px]">Yes, send it anyway</b>
                    <span className="text-12 leading-4 text-ds-secondary">{apOn ? 'Your manager checks it. ' : ''}It goes marked “{product} not found”.</span>
                  </span>
                </button>
                <button type="button" onClick={onClose} className="flex min-h-9 items-center self-center text-14 text-brand-text">
                  Decide later. It stays in your list.
                </button>
              </div>
            </Sheet.Body>
          </>
        ) : null}
      </Sheet.Popup>
    </Sheet.Root>
  );
}

/* ---- the screen ---- */

/* 5 Dec 2026 · HOW MANY OF THE PRODUCT IS PRESCRIBED: − / + or typed (digits only), what the AI counted beside it, and
   "was 4 · Undo" once changed. The rep's prescription card and the approver's edit use the same one. */
/* 5 Dec 2026 · the count as a small − n + only (the approver's product line says what it is) */
export function RxQtyMini({ label, value, changed = false, onChange }) {
  const n = value == null ? null : Number(value);
  const btn =
    'grid size-7 shrink-0 place-items-center rounded-full border border-line-strong bg-surface text-heading transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.94] disabled:opacity-40';
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <button type="button" aria-label="One less" disabled={!n} onClick={() => onChange(Math.max(0, (n ?? 0) - 1))} className={btn}>
        <Icon name="minus" size="var(--fs-10, 10px)" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={n ?? ''}
        placeholder="—"
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 4);
          onChange(t === '' ? null : Number(t));
        }}
        className={cx(
          'h-7 w-10 rounded-md border text-center text-16 font-bold tabular-nums text-heading focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20',
          changed ? 'border-warning bg-warning-wash' : 'border-line bg-sunken/60',
        )}
      />
      <button type="button" aria-label="One more" onClick={() => onChange((n ?? 0) + 1)} className={btn}>
        <Icon name="plus" size="var(--fs-10, 10px)" />
      </button>
    </span>
  );
}

export function RxQty({ product, value, ai, onChange, compact = false, from = 'ai' }) {
  /* from: 'ai' (the rep: what the AI counted) or 'sent' (the approver: what the rep sent) */
  const sent = from === 'sent';
  const n = value == null ? null : Number(value);
  const changed = ai != null ? n !== ai : n != null;
  const step = (d) => onChange(Math.max(0, (n ?? 0) + d));
  const btn =
    'grid size-9 shrink-0 place-items-center rounded-full border border-line-strong bg-surface text-heading transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.94] disabled:opacity-40';
  return (
    <div className={cx('flex items-center gap-2', compact ? '' : 'rounded-xl border border-line bg-surface px-2.5 py-2')}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-12 font-semibold leading-4 text-heading">{product} prescribed</span>
        <span className={cx('truncate text-11 leading-4', changed ? 'text-warning-text' : 'text-ds-muted')}>
          {changed ? (
            <>
              {ai != null ? (sent ? `Sent as ${ai}` : 'Changed') : sent ? 'Not counted when sent' : 'Set how many'}
              {ai != null ? (
                <>
                  {' · '}
                  <button type="button" onClick={() => onChange(ai)} className="font-semibold underline underline-offset-2">
                    Undo
                  </button>
                </>
              ) : null}
            </>
          ) : ai != null ? (
            sent ? 'As sent' : ''
          ) : (
            'Type how many'
          )}
        </span>
      </span>
      <button type="button" aria-label="One less" disabled={!n} onClick={() => step(-1)} className={btn}>
        <Icon name="minus" size="var(--fs-10, 10px)" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`How many ${product}`}
        value={n ?? ''}
        placeholder="—"
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 4);
          onChange(t === '' ? null : Number(t));
        }}
        className={cx(
          'h-9 w-14 shrink-0 rounded-lg border text-center text-16 font-bold tabular-nums text-heading focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20',
          changed ? 'border-warning bg-warning-wash' : 'border-line bg-sunken/60',
        )}
      />
      <button type="button" aria-label="One more" onClick={() => step(1)} className={btn}>
        <Icon name="plus" size="var(--fs-10, 10px)" />
      </button>
    </div>
  );
}

export function RxScreen({ survey, api, today, user, onBack, onChanged, notice: outerNotice = null }) {
  const campaign = survey.campaign;
  const rx = survey.rx || {};
  const product = rx.label || rx.product || 'the product';
  /* 10 Dec 2026 · the survey's approval (the ERP says: rx.approval 1 / 0); off, a sent one is done — nobody checks it */
  const apOn = rx.approval == null ? true : Boolean(rx.approval);
  const { items, ref, put, patch } = useRx(api, campaign, user);
  const thumbs = useThumbs(items);
  const [view, setView] = useState('todo');
  const [sel, setSel] = useState('all');
  const [look, setLook] = useState('list'); /* 5 Dec 2026 · the list only; a row opens as a peek card (PeekCards) */
  const [peek, setPeek] = useState(null); /* the row opened as a card */
  const [peekMi, setPeekMi] = useState({}); /* the photo shown on each card (a doctor's card has several) */
  const [heroBig, setHeroBig] = useState(null);
  /* 10 Dec 2026 · a card open in one view never carries over to the other (To do and History have their own cards) */
  useEffect(() => {
    setPeek(null);
    setHeroBig(null);
  }, [view]);
  const [armDel, setArmDel] = useState(null); /* the photo whose Remove was tapped once (tap again to remove) */
  useEffect(() => {
    if (!armDel) return undefined;
    const t = setTimeout(() => setArmDel(null), 3000);
    return () => clearTimeout(t);
  }, [armDel]); /* the card whose photo has grown (zoom it in the card) */
  const peekAt = useRef(0);
  const [backLater, setBackLater] = useState({}); /* sent-back cards sent to the back of the deck */
  const [openRow, setOpenRow] = useState(null); /* the List's card opened in place */
  const [openMi, setOpenMi] = useState(0); /* the photo shown in an opened card */
  const [lf, setLf] = useState('all'); /* the List's chip: all, need, reading, ready, back */
  const [ld, setLd] = useState(null); /* the List's circle (null: all of them) */
  const [lg, setLg] = useState('doctor'); /* the List's circles: by doctor or by day */
  const [pileOpen, setPileOpen] = useState(false);
  const [sendAsk, setSendAsk] = useState(false); /* Send: the sheet that asks first */
  const pileRef = useRef(null);
  const pileWrap = useRef(null);
  const pileRects = useRef(null);
  const lgPrev = useRef(lg);
  /* the grouping changed: the chosen bubble arcs up and over to the front, the other dips and slides behind */
  useLayoutEffect(() => {
    const box = pileRef.current;
    if (!box) return;
    const b = box.getBoundingClientRect();
    const els = [...box.querySelectorAll('[data-k]')];
    const prev = pileRects.current;
    const was = lgPrev.current;
    const calm = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prev && was !== lg && !calm && typeof els[0]?.animate === 'function') {
      const spring = 'cubic-bezier(.34,1.56,.64,1)';
      els.forEach((el) => {
        const pr = prev[el.dataset.k];
        if (!pr) return;
        const r = el.getBoundingClientRect();
        const dx = pr.x - (r.left - b.left);
        const dy = pr.y - (r.top - b.top);
        if (el.dataset.k === lg)
          el.animate(
            [{ transform: `translate(${dx}px,${dy}px) scale(1)` }, { transform: `translate(${dx * 0.5}px,${dy - 26}px) scale(1.4)`, offset: 0.5 }, { transform: 'translate(0,0) scale(1.12)' }],
            { duration: 560, easing: spring },
          );
        else
          el.animate(
            [{ transform: `translate(${dx}px,${dy}px) scale(1.12)` }, { transform: `translate(${dx * 0.5}px,${dy + 18}px) scale(.8)`, offset: 0.5 }, { transform: 'translate(0,0) scale(1)' }],
            { duration: 560, easing: spring },
          );
      });
      const n = box.querySelector('[data-n]');
      n?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.3)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 400, easing: spring });
    }
    lgPrev.current = lg;
    pileRects.current = Object.fromEntries(
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [el.dataset.k, { x: r.left - b.left, y: r.top - b.top }];
      }),
    );
  });
  useEffect(() => {
    if (!pileOpen) return undefined;
    const off = (e) => {
      if (!pileWrap.current?.contains(e.target)) setPileOpen(false);
    };
    const esc = (e) => e.key === 'Escape' && setPileOpen(false);
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', esc);
    };
  }, [pileOpen]);
  const [nfDoc, setNfDoc] = useState(null); /* Send anyway for a doctor's card: all its photos */
  const frontRef = useRef(null); /* the card in front of the deck, kept in front until it's acted on */
  const [openPick, setOpenPick] = useState(null);
  const [nfId, setNfId] = useState(null);
  const [camera, setCamera] = useState(null); /* null | { redo, session: [ids] } */
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const noteTimer = useRef(null);
  const say = (t) => {
    setNote(t);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 5000);
  };
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);
  const rootRef = useRef(null);
  const navOver = useNavOverlap(rootRef);

  /* ---- each photo: sent to the ERP as a temporary copy, read by the AI as a job, its doctor matched ---- */
  const flight = useRef(new Set());
  const fire = useCallback((job) => Promise.resolve(api.aiJobRun?.(job)).catch(() => {}), [api]);
  const startOne = useCallback(
    async (it) => {
      if (flight.current.has(it.id)) return;
      flight.current.add(it.id);
      try {
        const file = await keptFile(it.key);
        if (!file) {
          patch(it.id, {
            step: 'error',
            err: 'This phone no longer has the photo. Take it again.',
          });
          return;
        }
        let up;
        try {
          up = await api.uploadFile(file, undefined, { onSlow: () => patch(it.id, { slow: 1 }) });
        } catch (e) {
          patch(it.id, {
            slow: 0,
            step: 'error',
            err: e?.message || 'The photo could not be sent. Check your connection.',
          });
          return;
        }
        let st = null;
        try {
          st = await api.aiJobStart({
            response: `rx:${campaign}`,
            question: RX_Q,
            file_url: up.file_url,
            file_name: up.file_name,
            file_doc: up.file_doc,
            file,
          });
        } catch {
          st = null;
        }
        if (st?.job) {
          fire(st.job);
          patch(it.id, {
            temp: up.file_url,
            doc: up.file_doc || '',
            job: st.job,
            slow: 0,
            step: 'reading',
            since: Date.now(),
          });
        } else
          patch(it.id, {
            temp: up.file_url,
            doc: up.file_doc || '',
            job: '',
            step: 'failed',
            read: null,
          });
      } finally {
        flight.current.delete(it.id);
      }
    },
    [api, campaign, fire, patch],
  );
  const matchOne = useCallback(
    async (id, read) => {
      const name = String(read?.fields?.doctor_name || '').trim();
      let m = null;
      try {
        m = await api.rxMatch({ campaign, name });
      } catch {
        m = null;
      }
      patch(id, (x) => {
        const pick = m?.pick ? (m.doctors || []).find((d) => d.name === m.pick) : null;
        if (x.doctor)
          return {
            match: m,
            how: pick && pick.name === x.doctor.name ? 'ai' : x.how || 'rep',
          };
        return {
          match: m,
          ...(pick
            ? {
                doctor: {
                  name: pick.name,
                  label: pick.label,
                  meta: pick.meta || '',
                },
                how: 'ai',
              }
            : {}),
        };
      });
    },
    [api, campaign, patch],
  );
  /* new photos start at once; photos left mid-way (the app was closed) carry on */
  useEffect(() => {
    items.filter((x) => x.step === 'upload').forEach((x) => startOne(x));
    items
      .filter((x) => x.step === 'done' && !x.match && !flight.current.has(`m:${x.id}`))
      .forEach((x) => {
        flight.current.add(`m:${x.id}`);
        matchOne(x.id, x.read).finally(() => flight.current.delete(`m:${x.id}`));
      });
  }, [items, startOne, matchOne]);
  /* the reads: asked every few seconds while any is running (and run again from here when it stalls) */
  const readingKey = items
    .filter((x) => x.step === 'reading' && x.job)
    .map((x) => x.job)
    .join('|');
  useEffect(() => {
    if (!readingKey || typeof api.aiJobStatus !== 'function') return undefined;
    let gone = false;
    const look = async () => {
      const now = ref.current.filter((x) => x.step === 'reading' && x.job);
      for (const x of now) {
        const st = await Promise.resolve(api.aiJobStatus(x.job)).catch(() => null);
        if (gone) return;
        if (st?.status === 'Done') {
          const r = st.result || {};
          const read = {
            readable: r.readable !== false,
            reason: r.reason || '',
            state: r.state || '',
            why: r.why || '',
            fields: r.fields && typeof r.fields === 'object' ? r.fields : {},
            /* 11 Dec 2026 · already in this survey (the same file / picture): "Already sent", Remove */
            ...(r.dup && typeof r.dup === 'object' ? { dup: r.dup } : {}),
            /* 12 Dec 2026 · the fingerprints (file, picture, patient code, medicine codes): the phone checks its own photos */
            ...(r.fp && typeof r.fp === 'object' ? { fp: r.fp } : {}),
            /* 12 Dec 2026 · what the AI flagged on the photo itself (AI generated, a screen, cut off…): it stops the photo */
            ...(Array.isArray(r.flags) && r.flags.length ? { flags: r.flags } : {}),
          };
          if (r.skipped || r.failed) patch(x.id, { step: 'failed', read: null });
          else patch(x.id, { step: 'done', read });
        } else if (st?.status === 'Failed' || st?.status === 'Missing' || Date.now() - Number(x.since || 0) > JOB_WAIT_MS) {
          patch(x.id, { step: 'failed', read: null });
        } else if (st && ((st.status === 'Queued' && Date.now() - Number(x.since || 0) > 8000) || (st.status === 'Reading' && Number(st.beat_age) > 90))) fire(x.job);
      }
      if (!gone) timer = setTimeout(look, CHECK_MS);
    };
    let timer = setTimeout(look, 600);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [api, readingKey, ref, patch, fire]);
  /* 12 Dec 2026 · a stopped photo, or one with a report open: looked at again every few seconds — Survey Center's
     decision shows on it at once: sent for you (it leaves this phone, History has it) · allowed (it can be sent now —
     its corrected read comes with it) · not allowed (Remove or Retake). A duplicate Survey Center cleared, too. */
  const stoppedKey = items
    .filter((x) => x.step === 'done' && x.job && (x.read?.dup?.block || x.claim?.status === 'open'))
    .map((x) => x.job)
    .join('|');
  useEffect(() => {
    if (!stoppedKey || typeof api.aiJobStatus !== 'function') return undefined;
    let gone = false;
    let busyLook = false; /* 13 Dec 2026 (review): one look at a time (a slow ERP never runs two at once) */
    const look = async () => {
      if (busyLook) return;
      busyLook = true;
      try {
      for (const x of ref.current.filter((y) => y.step === 'done' && y.job && (y.read?.dup?.block || y.claim?.status === 'open'))) {
        const st = await Promise.resolve(api.aiJobStatus(x.job)).catch(() => null);
        if (gone) return;
        const r = st?.status === 'Done' ? st.result || {} : null;
        if (!r) continue;
        const c = r.claim && typeof r.claim === 'object' ? r.claim : null;
        if (c && c.status && c.status !== 'open' && c.status !== x.claim?.status) {
          if (c.status === 'sent' || (c.status === 'accepted' && c.sent)) {
            put((prev) => prev.filter((y) => y.id !== x.id));
            say(`Survey Center sent it for you${x.doctor?.label ? `: ${x.doctor.label}` : ''}.`);
            await onChanged?.();
            continue;
          }
          patch(x.id, (cur) => ({
            claim: { ...(cur.claim || {}), ...c },
            ...(c.status === 'allowed'
              ? {
                  read: {
                    ...cur.read,
                    readable: r.readable !== false,
                    fields: r.fields && typeof r.fields === 'object' ? r.fields : cur.read?.fields || {},
                    ...(r.dup && typeof r.dup === 'object' ? { dup: r.dup } : {}),
                    ...(r.flags_cleared ? { flags_cleared: r.flags_cleared } : {}),
                  },
                }
              : {}),
          }));
          if (c.status === 'allowed') say('Survey Center allowed it. You can send it now.');
          continue;
        }
        const d = r.dup;
        if (d && typeof d === 'object' && !d.block && !d.local && x.read?.dup?.block) patch(x.id, (cur) => ({ read: { ...cur.read, dup: d } }));
      }
      } finally {
        busyLook = false;
      }
    };
    const t0 = setTimeout(look, 800);
    const id = setInterval(look, 5000);
    return () => {
      gone = true;
      clearTimeout(t0);
      clearInterval(id);
    };
  }, [api, stoppedKey, ref, patch, put, onChanged]);
  /* 12 Dec 2026 (user: "add the report link on the flagged photo too"): Report on a flagged photo opens the report form
     with that photo picked (and what's wrong filled in from the flag) */
  const [report, setReport] = useState(null);
  const [openTk, setOpenTk] = useState(null);
  /* 12 Dec 2026 · Report on a flagged photo = a CLAIM: ask Survey Center to check what the AI flagged (a duplicate —
     of one sent or of another photo here —, the product not found, not readable). It carries the photo, the one it is
     said to repeat, and what you chose (doctor, how many, date), so Survey Center can send it for you. */
  const base = (it) => ({
    doctor: it.doctor?.name || '',
    doctor_label: it.doctor?.label || '',
    read: rxReadName(it) || '',
    how: it.how === 'ai' ? 'ai' : 'rep',
    qty: rxCount(it) ?? '',
    date: it.date && it.date !== '-' ? it.date : rxDate(it),
  });
  const reportIt = (it) => {
    const stop = rxStop(it);
    let claim = null;
    let shots = [{ id: it.id, src: it.temp || '', label: 'This photo', flag: stop?.flag || (rxFound(it) !== true ? 'Not found' : '') }];
    let sentRef = null;
    if (stop?.kind === 'dup') {
      /* 13 Dec 2026 (user: "only the photo the concern is raised for, not all; for duplicates the one before it, to
         check — nothing else"): this photo, and the one it repeats (the sent one, or the other copy here) */
      const dup = it.read.dup;
      const twin = dup.local ? items.find((y) => y.id === dup.of && y.job) : null;
      /* 14 Dec 2026 (user: "when reporting, Survey Center should receive all the duplicates"): every other copy of it
         here goes too (one answer covers them all) */
      const set = dupSets.find((g) => g.copies.some((y) => y.id === it.id));
      const more = set ? set.copies.filter((y) => y.id !== it.id && y.job && y.claim?.status !== 'open') : [];
      shots = [
        { id: it.id, src: it.temp || '', label: more.length ? 'Copy 1' : 'This photo', flag: stop.flag || '' },
        ...more.map((y, j) => ({ id: y.id, src: y.temp || '', label: `Copy ${j + 2}`, flag: 'Duplicate' })),
        ...(twin ? [{ id: twin.id, src: twin.temp || '', label: 'The original', flag: '', ref: 1 }] : []),
      ];
      if (!dup.local && dup.of) sentRef = { record: dup.of, doctor: dup.doctor || '', at: dup.at || '', survey: dup.survey_title || '' };
      claim = {
        type: 'duplicate',
        photos: [
          { job: it.job, flag: stop.flag || '', doctor_label: it.doctor?.label || '' },
          ...(twin ? [{ job: twin.job, ref: 1 }] : []),
          ...(sentRef ? [{ record: sentRef.record }] : []),
          ...more.map((y) => ({ job: y.job, flag: 'Duplicate', doctor_label: y.doctor?.label || '' })),
        ],
        ...base(it),
      };
    } else if (stop?.kind === 'flag') {
      claim = { type: 'flag', photos: [{ job: it.job, flag: stop.flag }], flags: stop.label.split(' · '), codes: stop.codes, ...base(it) };
    } else if (it.job && rxFound(it) !== true) {
      claim = { type: 'notfound', photos: [{ job: it.job, flag: 'Not found' }], ...base(it) };
    }
    /* the photos on the report that are only on this phone, by their AI check -> their addresses once up */
    const upload = async () => {
      const out = {};
      for (const p of claim?.photos || []) {
        const y = p.job ? ref.current.find((x) => x.job === p.job) : null;
        const file = y ? await keptFile(y.key) : null;
        if (file) out[p.job] = (await api.uploadFile(file)).file_url;
      }
      return out;
    };
    shots = shots.map((x) => ({ ...x, local: thumbs[x.id] || '' }));
    setReport({
      key: it.job || it.temp || it.id,
      upload,
      itemId: it.id,
      itemIds: shots.filter((x) => !x.ref).map((x) => x.id),
      job: it.job || '',
      record: '',
      photo: it.temp || '',
      shots,
      sentRef,
      doctor: it.doctor?.label || rxReadName(it) || '',
      product,
      flag: stop?.flag || '',
      tone: 'danger',
      sent: 0,
      at: '',
      claim,
    });
  };
  const actions = (...b) => <span className="flex shrink-0 flex-col items-end gap-1.5">{b.filter(Boolean)}</span>;
  const reportProblem = (it) => {
    const st = rxState(it);
    if (st === 'error' || it.step === 'failed' || !it.job)
      return setReport({
        key: `p-${it.id}`,
        kind: 'App problem',
        text: st === 'error' ? `A photo doesn’t upload${it.err ? `: “${it.err}”` : ''}. I tried again.` : 'A photo couldn’t be checked by the AI.',
        photo: st === 'error' ? '' : it.temp || '',
        doctor: it.doctor?.label || '',
        flag: st === 'error' ? '' : 'Not checked',
        tone: 'danger',
        sent: 0,
        at: '',
      });
    return reportIt(it);
  };
  const claimLine = (it) => {
    const c = it.claim;
    if (!c) return null;
    const open = () => (c.ticket ? setOpenTk(c.ticket) : null);
    if (c.status === 'open')
      return line('claim', 'ai', 'clock', 'With Survey Center', it.claim.type === 'notfound' ? 'You asked them to check it. If it’s on it, they send it for you.' : 'You asked them to check it. If they say yes, they send it for you. If not, it’s removed here.', c.ticket ? reportBtn(open, 'Open') : null);
    if (c.status === 'rejected' && c.type === 'notfound')
      return line('claim', 'warn', 'times-circle', 'Survey Center: tablet not on it', `${c.note ? `“${c.note}” ` : ''}Send it anyway (it goes marked not found), retake it, or remove it.`, c.ticket ? reportBtn(open, 'Open') : null);
    if (c.status === 'rejected')
      /* 13 Dec 2026 (user: "if not: not uploaded, upload again"): */
      return line('claim', 'bad', 'times-circle', 'Not uploaded', `Survey Center: ${String(c.words || 'not allowed').replace(/\s*·\s*not sent$/, '')}. ${c.note ? `“${c.note}” ` : ''}Take a new photo, or remove it.`, actions(reportBtn(() => retake(it), 'New photo'), c.ticket ? reportBtn(open, 'Open') : null));
    return null;
  };
  const reportBtn = (onClick, label = 'Report') => (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 text-12 font-semibold text-brand-text ring-1 ring-line transition-colors hover:bg-brand-tint-weak active:scale-[0.97]"
    >
      <Icon name={label === 'Retake' || label === 'New photo' ? 'camera' : label === 'Open' ? 'comments' : 'flag'} size="var(--fs-10, 10px)" />
      {label}
    </button>
  );
  /* 16 Dec 2026 (user: "two medicines on it") · sent in another survey: one paper can count in both, and Report is the way
     in, so it leads (the rest of the card keeps its quiet Report) */
  const otherReport = (it) => (
    <div key="other" className="flex items-center gap-3 bg-brand-tint-weak px-3.5 py-3">
      <span className="min-w-0 flex-1 text-13 leading-[18px] text-body">
        <b className="block font-semibold text-heading">{`${product} is on it too?`}</b>
        Report it. Survey Center sees both and can send it for you.
      </span>
      <button
        type="button"
        onClick={() => reportIt(it)}
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-brand-fill px-4 text-13 font-semibold text-on-brand outline-none transition-transform focus-visible:ring-2 focus-visible:ring-brand-fill focus-visible:ring-offset-2 active:scale-[0.97]"
      >
        <Icon name="flag" size="var(--fs-12, 12px)" />
        Report
      </button>
    </div>
  );
  const maybeDup = (it) => Boolean(it?.read?.dup && !it.read.dup.block && !it.read.dup.cleared);
  /* 12 Dec 2026 · the photos here not sent yet, against each other (rxDupLocal): the later of two is marked — the same
     prescription twice is stopped (Remove), maybe the same is said. The ERP's own finding (against the ones sent) wins;
     a mark goes when its other photo is removed. */
  useEffect(() => {
    const local = rxDupLocal(items);
    for (const x of items) {
      if (!x.read) continue;
      const cur = x.read.dup;
      if (cur && !cur.local) continue;
      const want = local.get(x.id) || null;
      if ((cur?.of || '') === (want?.of || '') && Boolean(cur?.block) === Boolean(want?.block) && (cur?.how || '') === (want?.how || '')) continue;
      patch(x.id, (c) => {
        const { dup: _old, ...rest } = c.read || {};
        return { read: want ? { ...rest, dup: want } : rest };
      });
    }
  }, [items, patch]);

  /* 15 Dec 2026 · a photo just read is laid on the others waiting here (the app server has their fingerprints): the same
     prescription twice is marked whatever it looks like — a screenshot, a copy, another angle */
  const twinOn = useRef(false);
  useEffect(() => {
    const next = typeof api.rxDups === 'function' && !twinOn.current ? rxTwinNext(items) : null;
    if (!next) return;
    twinOn.current = true;
    Promise.resolve(api.rxDups({ job: next.it.job, jobs: next.jobs }))
      .catch(() => ({}))
      .then((r) => {
        twinOn.current = false;
        patch(next.it.id, (cur) => ({ laid: [...new Set([...(cur.laid || []), ...next.jobs])], ...(r?.twin?.job ? { twin: r.twin } : {}) }));
      });
  }, [api, items, patch]);

  /* ---- what the rep does ---- */
  /* 16 Dec 2026 · a photo removed or retaken here stops counting as "not sent" for their managers */
  const goneTimer = useRef(null);
  const tellGone = useCallback(
    async (more = []) => {
      const jobs = [...new Set([...rxGoneList(user, campaign), ...more.filter(Boolean)])];
      if (!jobs.length || typeof api.rxGone !== 'function') return;
      rxGoneSave(user, campaign, jobs);
      const r = await Promise.resolve(api.rxGone(jobs)).catch(() => null);
      if (!r) return;
      const later = Array.isArray(r.later) ? r.later : [];
      rxGoneSave(user, campaign, [...later, ...rxGoneList(user, campaign).filter((j) => !jobs.includes(j))]);
      window.clearTimeout(goneTimer.current);
      if (later.length && more.length) goneTimer.current = window.setTimeout(() => tellGone(), 20000);
    },
    [api, campaign, user],
  );
  useEffect(() => {
    tellGone();
    return () => window.clearTimeout(goneTimer.current);
  }, [tellGone]);
  const addShot = useCallback(
    async (file) => {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const key = rxFileKey(campaign, id);
      await keepFile(key, file).catch(() => {});
      const redo = camera?.redo || null;
      /* 5 Dec 2026 · Retake: the photo being retaken goes only now, when its new one is taken (same doctor) */
      const swap = camera?.replace ? ref.current.find((x) => x.id === camera.replace) : null;
      const it = {
        id,
        at: new Date().toISOString(),
        key,
        name: file.name || 'prescription.jpg',
        size: file.size || 0,
        type: file.type || 'image/jpeg',
        step: 'upload',
        anyway: 0,
        doctor: redo?.doctor || swap?.doctor || null,
        how: redo?.doctor || swap?.doctor ? 'rep' : '',
        redo: redo ? { response: redo.response, doctor: redo.doctor } : null,
      };
      put((prev) => [...prev.filter((x) => !swap || x.id !== swap.id), it]);
      if (swap) dropFile(swap.key).catch(() => {});
      if (swap?.job) tellGone([swap.job]);
      setCamera((c) => (c ? { ...c, replace: null, session: [...(c.session || []), id] } : c));
      return id;
    },
    [campaign, camera, put, ref, tellGone],
  );
  const removeIds = useCallback(
    (ids, wasSent = false) => {
      const gone = new Set(ids);
      const off = ref.current.filter((x) => gone.has(x.id));
      off.forEach((x) => dropFile(x.key).catch(() => {}));
      if (!wasSent && off.some((x) => x.job)) tellGone(off.map((x) => x.job));
      put((prev) => prev.filter((x) => !gone.has(x.id)));
      setSel((s) => (gone.has(s) ? 'all' : s));
    },
    [put, ref, tellGone],
  );
  /* 16 Dec 2026 (user) · Survey Center said no: the photo leaves this phone by itself. What happened stays in its issue */
  const refusedKey = items
    .filter(rxRefused)
    .map((x) => x.id)
    .join('|');
  useEffect(() => {
    const off = refusedKey ? ref.current.filter(rxRefused) : [];
    if (!off.length) return;
    const dup = off.every((x) => x.claim.type === 'duplicate');
    const who = off.length === 1 && off[0].doctor?.label ? ` (${off[0].doctor.label})` : '';
    say(`Survey Center: ${off.length === 1 ? (dup ? `a duplicate${who}. It’s removed.` : `not allowed${who}. It’s removed, take a new photo.`) : `${off.length} photos ${dup ? 'are duplicates' : 'not allowed'}. They’re removed.`}`);
    removeIds(off.map((x) => x.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refusedKey, ref, removeIds]);
  const retake = (it) => {
    setNfId(null);
    setNfDoc(null);
    setOpenPick(null);
    setCamera({ redo: it.redo || null, session: [], replace: it.id });
  };
  const redoRow = (r) =>
    setCamera({
      redo: {
        response: r.response,
        doctor: r.subject ? { name: r.subject.name, label: r.subject.label, meta: '' } : null,
      },
      session: [],
    });

  const sent = useMemo(() => rxSent(survey.rows), [survey.rows]);
  const back = useMemo(() => (survey.rows || []).filter((r) => r.returned), [survey.rows]);
  const c = useMemo(() => rxCounts(items, survey.rows), [items, survey.rows]);
  const groups = useMemo(() => rxGroups(items), [items]);
  const readyN = groups.reduce((n, g) => n + g.items.length, 0);
  /* 14 Dec 2026 (user: "if they upload one doc 5 times, combine them: one original, 4 duplicates") · THE COPIES OF ONE
     PRESCRIPTION GO TOGETHER: the photos stopped as a duplicate, with the one they repeat — the first photo here (the
     original: it stays, and goes back to its doctor once the copies are removed) or the one already sent. A copy being
     checked by Survey Center (reported) stays on its own. Two photos or more make a group. */
  const dupSets = (() => {
    const by = new Map();
    items.forEach((x, i) => {
      const sk = rxStop(x)?.kind;
      if (x.ok || x.sending || !x.read?.dup?.block || !(sk === 'dup' || (sk === 'rejected' && x.claim?.type === 'duplicate'))) return;
      const d = x.read.dup;
      const k = d.of ? `dupg:${d.local ? '' : 'sent:'}${d.of}` : `dupg:${x.id}`;
      if (!by.has(k)) by.set(k, { id: k, dup: d, copies: [], i });
      by.get(k).copies.push(x);
    });
    return [...by.values()]
      .map((g) => {
        const orig = g.dup.local ? items.find((y) => y.id === g.dup.of && !y.ok && !y.sending && !rxStop(y)) || null : null;
        const asked = g.copies.filter((x) => x.claim?.status === 'open');
        return { ...g, orig, its: orig ? [orig, ...g.copies] : g.copies, asked, free: g.copies.filter((x) => x.claim?.status !== 'open'), said: g.copies.find((x) => x.claim?.status === 'rejected') || null };
      })
      .filter((g) => g.its.length > 1);
  })();
  const inDup = new Set(dupSets.flatMap((g) => g.its.map((x) => x.id)));
  const needItems = items.filter((x) => ['dup', 'notfound', 'doctor', 'error'].includes(rxState(x)));
  const readingItems = items.filter((x) => rxState(x) === 'reading');
  const readyItems = items.filter((x) => rxState(x) === 'ready');
  const needN = needItems.filter((x) => !inDup.has(x.id)).length + dupSets.length + back.length; /* a group of copies: one thing to do */
  /* the deck keeps the photos' order (a card you just fixed stays in front for its ✓); Later sends one to the back */
  /* 4 Dec 2026 · THE CARDS DECK, in this order: the photos being sent and read (just taken), the answers the manager
     sent back, what needs you, then the rest. Later sends a card to the back. The card in front stays in front until
     it is acted on, so a photo that finishes reading doesn't jump away under the rep's thumb. */
  /* 4 Dec 2026 · the deck: the photos already read first (sent back, need you, ready); the ones the AI is still reading
     wait at the back and come forward once read — alone in the deck, a photo being read shows (Later sends it back) */
  const rankOf = (x) => {
    const st = rxState(x);
    return st === 'reading' ? 9 : st === 'ready' ? 3 : 2;
  };
  /* 4 Dec 2026 · ONE DOCTOR, ONE CARD: the photos read and mapped to the same doctor (not being sent) go together, in
     the deck and in the List, every photo inside it */
  const docGroups = (() => {
    const by = new Map();
    items.forEach((x, i) => {
      const st = rxState(x);
      if (x.ok || x.sending || inDup.has(x.id) || !x.doctor?.name || (st !== 'ready' && st !== 'notfound')) return;
      const k = `doc:${x.doctor.name}`;
      if (!by.has(k)) by.set(k, { id: k, doctor: x.doctor, its: [], i });
      by.get(k).its.push(x);
    });
    return [...by.values()].map((g) => ({ ...g, nf: g.its.filter((x) => rxState(x) === 'notfound') }));
  })();
  const inDoc = new Set(docGroups.flatMap((g) => g.its.map((x) => x.id)));
  const deckEntries = [
    ...items.flatMap((x, i) => (!x.ok && !x.sending && !inDoc.has(x.id) && !inDup.has(x.id) ? [{ id: x.id, it: x, rank: rankOf(x), later: x.later || 0, i }] : [])),
    ...docGroups.map((g) => ({ id: g.id, g, rank: g.nf.length ? 2 : 3, later: Math.min(...g.its.map((x) => x.later || 0)), i: g.i })),
    ...dupSets.map((g) => ({ id: g.id, d: g, rank: 2, later: Math.min(...g.copies.map((x) => x.later || 0)), i: g.i })),
    ...back.map((r, i) => ({ id: `back:${r.response}`, r, rank: 1, later: backLater[r.response] || 0, i })),
  ].sort((x, y) => (x.rank === 9) - (y.rank === 9) || x.later - y.later || x.rank - y.rank || x.i - y.i);
  {
    const at = frontRef.current ? deckEntries.findIndex((e) => e.id === frontRef.current) : -1;
    if (at > 0 && deckEntries[at].rank !== 9) deckEntries.unshift(deckEntries.splice(at, 1)[0]);
  }
  const deckFront = deckEntries[0] || null;
  /* a sent-back answer as a card: the photo(s) sent, the doctor, who sent it back; the reason is in the card's body */
  const backCard = (e) => {
    const b = e.r.returned || {};
    const files = (Array.isArray(e.r.answers?.[RX_Q]) ? e.r.answers[RX_Q] : []).filter((f) => f && f.url);
    return {
      id: e.id,
      type: { label: 'Sent back', color: '#b42318' },
      title: e.r.subject?.label || 'A doctor',
      subtitle: b.by_name ? `Sent back by ${b.by_name}${b.by_role ? ` (${b.by_role})` : ''}` : 'Sent back by your manager',
      checks: [],
      media: files.map((f, i) => ({ id: f.url, kind: 'photo', label: files.length > 1 ? `Sent photo ${i + 1}` : 'Sent photo', src: photos.get(f.url) || null, alt: 'The photo that was sent' })),
    };
  };
  /* the doctor dropdown's wiring for one photo (the card's Change, the closest doctors) */
  const pickFor = (it) => ({
    api,
    campaign,
    it,
    open: openPick === it.id,
    onOpen: () => setOpenPick(openPick === it.id ? null : it.id),
    onPick: (d) => {
      patch(it.id, { doctor: d, how: it.match?.pick && it.match.pick === d.name ? 'ai' : 'rep' });
      setOpenPick(null);
    },
    onRetake: () => retake(it),
  });
  /* 4 Dec 2026 · one photo as a card of the approval layout's deck: the photo on a light well with Retake and Remove
     on it, the doctor once (Change beside the name), the date; the product and who picked the doctor are in the body */
  /* its name on the card. 16 Dec 2026 · one stopped as a duplicate with no doctor read (cut off, covered) asked "Which doctor is it?", as if
     choosing one let it through: it says what it is, and the doctor comes after that */
  const isDup = (it) => rxState(it) === 'dup' && rxStop(it)?.kind === 'dup';
  const nameOf = (it, none = 'Which doctor is it?') => it.doctor?.label || (isDup(it) ? 'Duplicate' : none);
  const toDeckCard = (e) => (e.r ? backCard(e) : e.g ? docCard(e.g) : e.d ? itemCard(e.d.copies[0]) : itemCard(e.it));
  const itemCard = (it) => {
    const st = rxState(it);
    const read = rxReadName(it);
    const onPhoto = 'inline-flex h-8 items-center gap-1 rounded-full bg-surface/95 text-12 font-semibold shadow-[0_1px_4px_rgba(16,24,40,0.18)] backdrop-blur transition-transform active:scale-95';
    const stop = (e) => e.stopPropagation();
    return {
      id: it.id,
      type: st === 'reading' ? { label: 'Reading the photo…', color: '#0958d9' } : st === 'error' ? { label: 'Didn’t go through', color: '#b42318' } : {},
      title: st === 'reading' ? 'Reading the photo…' : nameOf(it),
      subtitle:
        st === 'reading'
          ? `Finding the doctor and ${product}`
          : [rxDate(it) ? `Date on it: ${rxDate(it)}` : '', it.doctor ? '' : rxFound(it) === true ? `${product} found` : `${product} not found`].filter(Boolean).join(' · '),
      checks: [],
      aside: st !== 'reading' && st !== 'error' && it.doctor ? <DoctorSelect {...pickFor(it)} compact /> : null,
      overlay:
        st === 'reading' ? null : (
          <>
            <button type="button" onPointerDown={stop} onClick={() => retake(it)} className={cx(onPhoto, 'absolute left-2.5 top-2.5 px-3 text-heading')}>
              <Icon name="camera" size="var(--fs-14, 14px)" />
              Retake
            </button>
            <button
              type="button"
              onPointerDown={stop}
              onClick={() => removeIds([it.id])}
              aria-label="Remove this photo"
              className={cx(onPhoto, 'absolute right-2.5 top-2.5 w-8 justify-center text-ds-secondary hover:text-danger-text')}
            >
              <Icon name="trash" size="var(--fs-14, 14px)" />
            </button>
          </>
        ),
      media: thumbs[it.id] ? [{ id: it.id, kind: 'photo', label: 'Prescription', src: thumbs[it.id], alt: 'The prescription' }] : [],
    };
  };

  /* 4 Dec 2026 · A DOCTOR'S CARD: all the photos mapped to one doctor in one card — story style (a bar per photo on
     top, tap the sides for the next / the one before), Retake and Remove for the photo shown, the doctor once with
     Change doctor for the photo shown (that photo alone moves to the doctor chosen), Send sends them all */
  const docCard = (g) => {
    const n = g.its.length;
    const first = g.its[0];
    const onPhoto = 'inline-flex h-8 items-center gap-1 rounded-full bg-surface/95 text-12 font-semibold shadow-[0_1px_4px_rgba(16,24,40,0.18)] backdrop-blur transition-transform active:scale-95';
    const stop = (e) => e.stopPropagation();
    const top = n > 1 ? 'top-5' : 'top-2.5';
    return {
      id: g.id,
      type: {},
      title: g.doctor.label,
      subtitle: n > 1 ? `${n} prescriptions${g.nf.length ? ` · ${g.nf.length} without ${product}` : ''}` : rxDate(first) ? `Date on it: ${rxDate(first)}` : '',
      checks: [],
      aside: n === 1 ? <DoctorSelect {...pickFor(first)} compact /> : null,
      overlay: (mi) => {
        const cur = g.its[(mi || 0) % n];
        return (
          <>
            <button type="button" onPointerDown={stop} onClick={() => retake(cur)} className={cx(onPhoto, 'absolute left-2.5 px-3 text-heading', top)}>
              <Icon name="camera" size="var(--fs-14, 14px)" />
              Retake
            </button>
            <button
              type="button"
              onPointerDown={stop}
              onClick={() => removeIds([cur.id])}
              aria-label={n > 1 ? 'Remove this photo (the one shown)' : 'Remove this photo'}
              className={cx(onPhoto, 'absolute right-2.5 w-8 justify-center text-ds-secondary hover:text-danger-text', top)}
            >
              <Icon name="trash" size="var(--fs-14, 14px)" />
            </button>
          </>
        );
      },
      media: g.its.map((x, i) => ({ id: x.id, kind: 'photo', label: `Prescription ${i + 1}`, src: thumbs[x.id] || null, alt: `Prescription ${i + 1} of ${n}` })),
    };
  };
  /* a doctor's card's photos, up to the ERP at once (into that doctor's answer) */
  const sendDoc = async (its) => {
    const d = its[0]?.doctor;
    if (!d?.name) return false;
    its.forEach((x) => patch(x.id, { sending: 1 }));
    setError(null);
    try {
      await sendGroup(d.name, d.label, its);
      await onChanged?.();
      say(`Sent: ${d.label}${its.length > 1 ? ` · ${its.length} prescriptions` : ''}.${apOn ? ' Your manager checks it next.' : ''}`);
      return true;
    } catch (e) {
      its.forEach((x) => patch(x.id, { sending: 0 }));
      setError(`${d.label}: ${sendText(e)}`);
      return false;
    }
  };

  /* one doctor's photos, up to the ERP and into that doctor's answer (throws when it can't) */
  const sendGroup = async (doctor, label, its) => {
    const files = [];
    let found = null;
    for (const it of its) {
      const file = await keptFile(it.key);
      if (!file) throw new Error(`A photo for ${label} is no longer on this phone. Take it again.`);
      const up = await api.uploadFile(file);
      /* 15 Dec 2026 · looked at once more: someone may have sent the same one since it was read */
      if (it.job && it.read?.fp?.v === 2 && !it.read.dup?.cleared && it.claim?.status !== 'allowed' && typeof api.rxDups === 'function') {
        const r = await api.rxDups({ job: it.job, sent: 1, file_url: up.file_url });
        if (r?.dup?.block) {
          patch(it.id, (cur) => ({ read: { ...cur.read, dup: r.dup } }));
          found = r.dup;
          continue;
        }
      }
      files.push({ url: up.file_url, name: up.file_name, size: up.file_size ?? file.size, read_of: it.temp || '', job: it.job || '', anyway: it.anyway ? 1 : 0, how: it.how === 'ai' ? 'ai' : 'rep', ...(rxCount(it) != null ? { qty: rxCount(it) } : {}), ...(it.date ? { date: it.date } : {}) });
    }
    if (found) throw new Error(`${rxDupText(found)}. Remove it, or report it if ${found.survey_title ? `${product} is on it too` : 'it’s a different one'}.`);
    try {
      await api.rxSend({ campaign, doctor, how: its[0].how === 'ai' ? 'ai' : 'rep', read: rxReadName(its[0]), files });
    } catch (e) {
      // refused as the same prescription as one sent: the photo turns stopped (Remove / Report), never a dead end
      await recheckDups(its, /already sent/i.test(String(e?.message || '')));
      throw e;
    }
    removeIds(its.map((x) => x.id), true);
    api.rxPrints?.(campaign);
    // 12 Dec 2026 (night) · the photos still here were read before these went: the ERP checked them against these
    // just now, and the same prescription is stopped at once (Remove / Report) instead of failing when it is sent
    await recheckDups(ref.current.filter((y) => !its.some((x) => x.id === y.id)), false);
  };
  const recheckDups = async (list, refused) => {
    if (typeof api.aiJobStatus !== 'function') return;
    for (const y of list.filter((z) => z.step === 'done' && z.job && !(z.read?.dup?.block && !z.read.dup.local) && !z.claim)) {
      const st = await Promise.resolve(api.aiJobStatus(y.job)).catch(() => null);
      const d = st?.status === 'Done' && st.result && typeof st.result.dup === 'object' ? st.result.dup : null;
      if (d?.block) patch(y.id, (cur) => ({ read: { ...cur.read, dup: d } }));
      else if (refused && list.length === 1) patch(y.id, (cur) => ({ read: { ...cur.read, dup: { how: 'same prescription', block: 1, refused: 1 } } }));
    }
  };
  /* 4 Dec 2026 · a card's ✓ (and Send anyway) sends that prescription now: Send means sent */
  const sendOne = async (it) => {
    if (!it?.doctor?.name) return false;
    patch(it.id, { sending: 1 });
    setError(null);
    try {
      await sendGroup(it.doctor.name, it.doctor.label, [it]);
      await onChanged?.();
      say(`Sent: ${it.doctor.label}.${apOn ? ' Your manager checks it next.' : ''}`);
      return true;
    } catch (e) {
      patch(it.id, { sending: 0 });
      setError(`${it.doctor.label}: ${sendText(e)}`);
      return false;
    }
  };

  const send = async () => {
    setSending(true);
    setError(null);
    let n = 0;
    const errs = [];
    for (const g of groups) {
      try {
        await sendGroup(g.doctor, g.label, g.items);
        n += g.items.length;
      } catch (e) {
        errs.push(`${g.label}: ${sendText(e)}`);
      }
    }
    setSending(false);
    if (n) {
      await onChanged?.();
      say(apOn ? `${n} sent for approval. Your manager checks ${n === 1 ? 'it' : 'them'} next.` : `${n} sent.`);
      setView('history');
      setSel('all');
    }
    if (errs.length) setError(errs.join(' · '));
  };

  /* ---- the screen ---- */
  const late = daysLeft(today, survey.due_date);
  const duePill = survey.due_date ? (
    <span
      className={cx(
        'inline-flex h-6 items-center whitespace-nowrap rounded-full border px-2 text-12 font-semibold',
        late != null && late < 0 ? 'border-danger-border bg-danger-wash text-danger-text' : 'border-warning-border bg-warning-wash text-pending-text',
      )}
    >
      Due {shortDate(survey.due_date)}
    </span>
  ) : null;
  const history = view === 'history';
  const [descOpen, setDescOpen] = useState(false);
  const [hTab, setHTab] = useState('all');
  useEffect(() => {
    frontRef.current = deckFront ? deckFront.id : null;
  });
  const stripRef = useRef(null);
  /* 4 Dec 2026 · a tap on a circle keeps the page where it is: the strip stays at the same place on the screen while the
     view under it changes (one photo ↔ another ↔ the list), instead of the page jumping to the top */
  const placeRef = useRef(null);
  const keepPlace = () => {
    const el = stripRef.current;
    placeRef.current = el ? el.getBoundingClientRect().top : null;
  };
  useLayoutEffect(() => {
    const want = placeRef.current;
    placeRef.current = null;
    const el = stripRef.current;
    if (want == null || !el) return;
    const d = el.getBoundingClientRect().top - want;
    if (Math.abs(d) < 1) return;
    let p = el.parentElement;
    while (p && p !== document.body && p !== document.documentElement) {
      const o = window.getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) break;
      p = p.parentElement;
    }
    if (p && p !== document.body && p !== document.documentElement) p.scrollTop += d;
    else window.scrollBy(0, d);
  }, [sel, lf, ld, lg]);
  useEffect(() => {
    // the open circle stays in view in the strip — sideways only, the page itself never moves
    const box = stripRef.current;
    const el = box?.querySelector('[aria-selected="true"]');
    if (!box || !el) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.left >= b.left && r.right <= b.right) return;
    box.scrollTo({ left: box.scrollLeft + (r.left - b.left) - (b.width - r.width) / 2, behavior: 'smooth' });
  }, [sel, ld]);
  // the words typed in Survey Center, tidied: stray line breaks and spaces read as one paragraph
  const desc = String(survey.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  const shownNote = outerNotice || note;
  const bar = RX_BAR.filter(([k]) => c[k] > 0);
  const total = bar.reduce((t, [k]) => t + c[k], 0);
  const camShots = (camera?.session || [])
    .map((id) => items.find((x) => x.id === id))
    .filter(Boolean)
    .map((x) => ({ id: x.id, src: thumbs[x.id] }));
  const nfItem = nfId ? items.find((x) => x.id === nfId) : null;
  const empty = !items.length && !sent.length;
  const picked = sel !== 'all' ? items.find((x) => x.id === sel) : null;
  const card = (it, big = false, bare = false) => (
    <PhotoCard
      key={it.id}
      bare={bare}
      api={api}
      campaign={campaign}
      product={product}
      apOn={apOn}
      it={it}
      big={big}
      thumb={thumbs[it.id]}
      openPick={openPick}
      setOpenPick={setOpenPick}
      onPick={(d) => {
        patch(it.id, {
          doctor: d,
          how: it.match?.pick && it.match.pick === d.name ? 'ai' : 'rep',
        });
        setOpenPick(null);
      }}
      onRetake={() => retake(it)}
      onAnyway={() => setNfId(it.id)}
      onUndoAnyway={() => patch(it.id, { anyway: 0 })}
      onRemove={() => removeIds([it.id])}
      onRetry={() => patch(it.id, { step: 'upload', err: '' })}
      onReport={() => reportProblem(it)}
    />
  );
  /* the List's row (the approval layout's row): tap it to open the photo's card (change the doctor, retake,
     remove); the one thing to do is the pill on the right */
  const photos = usePhotos(
    api,
    history
      ? sent
          .filter((p) => p.file)
          .slice(0, 40)
          .map((p) => ({
            url: p.file.url,
            response: p.row.response,
            mine: true,
          }))
      : back.flatMap((r) => (Array.isArray(r.answers?.[RX_Q]) ? r.answers[RX_Q] : []).filter((f) => f && f.url).map((f) => ({ url: f.url, response: r.response, mine: true }))),
  );
  /* the List's card frame and its small action pill */
  const TILE = 'overflow-hidden rounded-xl border bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-[border-color,box-shadow] duration-200';
  const QUICK = 'inline-flex h-7 flex-none items-center gap-1 rounded-full px-2.5 text-12 font-bold transition-[filter,transform] duration-150 hover:brightness-95 active:scale-[0.96]';
  /* 4 Dec 2026 · what a photo needs, under it (a card's body, an opened List card): which photo it is, the product and
     who picked the doctor as chips, the closest doctors when none, Sending anyway (Undo) or a hint */
  const photoBody = (it, head = '', change = false) => {
    const found = rxFound(it);
    const aiPick = it.doctor && it.match?.pick && it.doctor.name === it.match.pick;
    const chip = 'inline-flex h-6 items-center gap-1 rounded-full px-2 text-11 font-semibold';
    const prod =
      found === true
        ? ['bg-success-wash text-approved-text', 'check-circle', `${product} found`]
        : it.anyway
          ? ['bg-warning-wash text-pending-text', 'flag', 'Sending anyway']
          : rxUnread(it)
            ? ['bg-danger-wash text-danger-text', 'times-circle', 'Can’t read the photo']
            : ['bg-danger-wash text-danger-text', 'times-circle', `${product} not found`];
    return (
      <div className="flex flex-col gap-2.5">
        {head || change ? (
          <div className="flex min-h-6 items-center justify-between gap-2">
            <span className="min-w-0 truncate text-12 font-semibold leading-4 tabular-nums text-ds-secondary">{head}</span>
            {/* one prescription alone: the doctor of the photo shown (it moves to that doctor's card) */}
            {change && it.doctor ? (
              <DoctorSelect
                {...pickFor(it)}
                changeLabel="Change doctor"
                pill="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-line-strong bg-surface px-2 text-11 font-semibold text-heading transition-colors hover:bg-sunken active:scale-[0.97]"
              />
            ) : null}
          </div>
        ) : null}
        {/* no doctor yet: the product is on the card's date line, the picker gets the room */}
        {it.doctor ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cx(chip, prod[0])}>
              <Icon name={prod[1]} size="var(--fs-12, 12px)" className="shrink-0" />
              {prod[2]}
            </span>
            {it.doctor && !aiPick ? (
              <span className={cx(chip, 'bg-sunken text-ds-secondary')}>
                <Icon name="user" size="var(--fs-12, 12px)" className="shrink-0" />
                Picked by you
              </span>
            ) : null}
          </div>
        ) : null}
        {/* 5 Dec 2026 · how many of the product: the AI's count, changed here if it's wrong */}
        {found === true ? <RxQty product={product} value={rxCount(it)} ai={rxCountAi(it)} onChange={(n) => patch(it.id, { qty: n })} /> : null}
        {/* no doctor yet: the closest matches to tap, or the dropdown */}
        {it.doctor ? null : <DoctorSelect {...pickFor(it)} chips />}
        {it.anyway && found !== true ? (
          <span className="flex items-center gap-1.5 text-12 leading-4 text-ds-secondary">
            <span className="min-w-0 flex-1">It goes marked “{product} not found”.</span>
            <button type="button" onClick={() => patch(it.id, { anyway: 0 })} className="shrink-0 font-semibold text-brand-text hover:underline">
              Undo
            </button>
          </span>
        ) : found !== true && it.doctor ? (
          <span className="text-12 leading-4 text-ds-secondary">Check the photo: retake it, or send it anyway.</span>
        ) : null}
      </div>
    );
  };
  /* the photo(s) of an answer sent, for the viewer (the ERP's copy, fetched for the rep) */
  const sentMedia = (files, name) =>
    files.map((f, i) => ({ id: f.url, kind: 'photo', label: `Prescription ${i + 1}`, src: photos.get(f.url) || null, alt: `${name}: prescription ${i + 1} of ${files.length}` }));
  const closePeek = useCallback(() => {
    setPeek(null);
    setHeroBig(null);
  }, []);
  const openPeek = (key) => {
    /* a row that isn't a card (nothing to do on it here) still opens in place */
    if (!peekEntries.some((e) => e.id === key)) {
      rowOpen(key);
      return;
    }
    setPeek(key);
    setOpenPick(null);
    setOpenRow(null);
  };
  const rowOpen = (key) => {
    setOpenRow((o) => (o === key ? null : key));
    setOpenMi(0);
    setOpenPick(null);
  };
  const OPENED = 'border-brand-fill/40 shadow-[0_4px_14px_rgba(16,24,40,0.08)]';
  /* a doctor's answer the manager sent back: the photo sent (how many), who, why, and Upload again; tap it to see the
     photos (story style) and what was sent */
  const backRow = (r) => {
    const key = `back:${r.response}`;
    const open = openRow === key;
    const b = r.returned || {};
    const name = r.subject?.label || 'A doctor';
    const who = b.by_name ? `By ${b.by_name}${b.by_role ? ` (${b.by_role})` : ''}` : 'By your manager';
    const files = (Array.isArray(r.answers?.[RX_Q]) ? r.answers[RX_Q] : []).filter((f) => f && f.url);
    const n = files.length;
    const k = open && n ? openMi % n : 0;
    const m = files[k]?.rx || {};
    const chip = 'inline-flex h-6 items-center gap-1 rounded-full px-2 text-11 font-semibold';
    return (
      <div key={r.response} data-peek={`back:${r.response}`} className={cx(TILE, open ? 'border-danger-border shadow-[0_4px_14px_rgba(16,24,40,0.08)]' : 'border-line')}>
        <div className="flex items-center gap-2 pr-2.5">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => openPeek(key)}
            aria-label={`${name}: sent back. ${who}. ${open ? 'Close' : 'Open'} it`}
            className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left"
          >
            <StackThumb src={n ? photos.get(files[0].url) : null} n={n} state="error" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-14 font-semibold leading-5 text-heading">{name}</span>
              <span className="block truncate text-12 leading-4 text-ds-secondary">
                {who}
                {n > 1 ? ` · ${n} photos` : ''}
              </span>
              {b.note ? (
                <span className="mt-0.5 flex min-w-0 items-start gap-1 text-12 font-semibold leading-4 text-danger-text">
                  <Icon name="comment" size="var(--fs-10, 10px)" className="mt-[3px] shrink-0" />
                  <span className="line-clamp-2">“{b.note}”</span>
                </span>
              ) : null}
            </span>
          </button>
          <button type="button" onClick={() => redoRow(r)} className={cx(QUICK, 'bg-danger-wash text-danger-text')}>
            <Icon name="camera" size="var(--fs-12, 12px)" />
            Upload again
          </button>
        </div>
        {open ? (
          <div className={cx('flex flex-col gap-2.5 border-t border-line px-2.5 pb-2.5 pt-2.5', L.rowIn)}>
            {n ? <RxViewer media={sentMedia(files, name)} index={k} onIndex={setOpenMi} /> : null}
            {n ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {n > 1 ? (
                  <span className="text-12 font-semibold tabular-nums text-ds-secondary">
                    Photo {k + 1} of {n}
                  </span>
                ) : null}
                {m.anyway || (m.checked && !m.found) ? (
                  <span className={cx(chip, 'bg-warning-wash text-pending-text')}>
                    <Icon name="flag" size="var(--fs-12, 12px)" className="shrink-0" />
                    Sent anyway · {product} not found
                  </span>
                ) : m.checked ? (
                  <span className={cx(chip, 'bg-success-wash text-approved-text')}>
                    <Icon name="check-circle" size="var(--fs-12, 12px)" className="shrink-0" />
                    {product} found
                  </span>
                ) : null}
                {m.how === 'ai' ? (
                  <span className={cx(chip, 'bg-brand-tint text-brand-text')}>
                    <Icon name="sparkles" size="var(--fs-12, 12px)" className="shrink-0" />
                    AI matched
                  </span>
                ) : m.how === 'rep' ? (
                  <span className={cx(chip, 'bg-sunken text-ds-secondary')}>
                    <Icon name="user" size="var(--fs-12, 12px)" className="shrink-0" />
                    Picked by you
                  </span>
                ) : null}
              </div>
            ) : null}
            <span className="text-12 leading-[17px] text-ds-secondary">
              {[m.date ? `Date on it ${m.date}` : '', rxWhen(m.at || r.submitted_on, today)].filter(Boolean).join(' · ')}
              {m.date || m.at || r.submitted_on ? '. ' : ''}
              Take the photo again: it replaces the one sent, and goes back to your manager.
            </span>
          </div>
        ) : null}
      </div>
    );
  };
  /* 4 Dec 2026 · a doctor's photos in the List, as one compact card: the photos on a little stack with how many, the
     doctor, a short line, and the one thing to do; tap it to open the photos (story style) and fix any of them */
  const docRow = (g) => {
    const key = g.id;
    const open = openRow === key;
    const n = g.its.length;
    const k = open ? openMi % n : 0;
    const cur = g.its[k];
    const aiPick = g.its.every((x) => x.match?.pick && x.match.pick === g.doctor.name);
    const anyway = g.its.some((x) => x.anyway && rxFound(x) !== true);
    const many = n > 1 ? `${n} prescriptions · ` : rxDate(g.its[0]) ? `${rxDate(g.its[0])} · ` : '';
    const note = g.nf.length
      ? ['text-danger-text', 'times-circle', n > 1 ? `${n} prescriptions · ${g.nf.length} without ${product}` : `${many}${product} not found`]
      : g.its.some(rxAiMade)
        ? ['text-pending-text', 'flag', `${many}looks AI generated`]
      : anyway
        ? ['text-pending-text', 'flag', `${many}sending anyway`]
        : ['text-approved-text', 'check-circle', n > 1 ? `${n} prescriptions · all found` : `${many}${product} found`];
    const nfFirst = () => {
      setNfDoc(g.doctor.name);
      setNfId(g.nf[0].id);
    };
    return (
      <div key={key} data-peek={key} className={cx(TILE, open ? OPENED : 'border-line')}>
        <div className="flex items-center gap-2 pr-2.5">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => openPeek(key)}
            aria-label={`${g.doctor.label}, ${n} ${n > 1 ? 'prescriptions' : 'prescription'}. ${open ? 'Close' : 'Open'} it`}
            className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left"
          >
            <StackThumb src={thumbs[g.its[0].id]} n={n} state={g.nf.length ? 'notfound' : 'ready'} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1 text-14 font-semibold leading-5 text-heading">
                <span className="truncate">{g.doctor.label}</span>
              </span>
              <span className={cx('mt-0.5 flex min-w-0 items-center gap-1 text-12 font-semibold leading-4', note[0])}>
                <Icon name={note[1]} size="var(--fs-10, 10px)" className="shrink-0" />
                <span className="truncate tabular-nums">{note[2]}</span>
              </span>
            </span>
          </button>
          {g.nf.length ? (
            <button type="button" onClick={nfFirst} aria-label={`Send anyway: ${g.doctor.label}`} className={cx(QUICK, 'bg-warning-wash text-pending-text')}>
              <Icon name="send" size="var(--fs-12, 12px)" />
              Send anyway
            </button>
          ) : (
            <button type="button" onClick={() => sendDoc(g.its)} aria-label={`Send ${g.doctor.label}`} className={cx(QUICK, 'bg-success-wash text-approved-text')}>
              <Icon name="send" size="var(--fs-12, 12px)" />
              {n > 1 ? `Send ${n}` : 'Send'}
            </button>
          )}
        </div>
        {open ? (
          <div className={cx('flex flex-col gap-2.5 border-t border-line px-2.5 pb-2.5 pt-2.5', L.rowIn)}>
            <RxViewer
              media={g.its.map((x, i) => ({ id: x.id, kind: 'photo', label: `Prescription ${i + 1}`, src: thumbs[x.id] || null, alt: `Prescription ${i + 1} of ${n}` }))}
              index={k}
              onIndex={setOpenMi}
            />
            {photoBody(cur, n > 1 ? `Photo ${k + 1} of ${n}${rxDate(cur) ? ` · ${rxDate(cur)}` : ''}` : '', n > 1)}
            <div className={cx('flex items-center gap-2', n === 1 ? 'justify-between' : 'justify-end')}>
              {n === 1 ? <DoctorSelect {...pickFor(cur)} compact changeLabel="Change doctor" /> : null}
              <div className="flex items-center gap-4 text-12 font-semibold">
                <button type="button" onClick={() => retake(cur)} className="inline-flex items-center gap-1.5 text-brand-text hover:underline">
                  <Icon name="camera" size="var(--fs-12, 12px)" />
                  Retake
                </button>
                <button type="button" onClick={() => removeIds([cur.id])} className="inline-flex items-center gap-1.5 text-ds-secondary hover:text-danger-text">
                  <Icon name="trash" size="var(--fs-12, 12px)" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  };
  /* 14 Dec 2026 · A GROUP OF COPIES (dupSets): one row — the photos on a stack, the doctor, "1 original · 4
     duplicates" — and one thing to do: Remove the duplicates (tap, then tap again: they can't be brought back). The
     original stays. Report is only in the card, for the duplicate shown, if it's a different prescription. */
  const dupWords = (g) => {
    const m = g.copies.length;
    const dn = `${m} duplicate${m === 1 ? '' : 's'}`;
    return g.orig ? `1 original · ${dn}` : `Sent before · ${dn} here`;
  };
  const dupName = (g) => (g.orig || g.copies[0]).doctor?.label || g.dup.doctor || '';
  const dropCopies = (g) => {
    const m = g.free.length;
    setArmDel(null);
    removeIds(g.free.map((x) => x.id));
    say(
      g.orig
        ? `Removed ${m} duplicate${m === 1 ? '' : 's'}. The original stays${rxState(g.orig) === 'ready' ? ', ready to send' : ''}.`
        : `Removed ${m} duplicate${m === 1 ? '' : 's'} of the one sent.`,
    );
  };
  const dupRow = (g) => {
    const key = g.id;
    const m = g.free.length;
    const h = g.orig || g.copies[0];
    const name = dupName(g) || 'No doctor';
    const armed = armDel === key;
    const waiting = g.asked.length > 0;
    return (
      <div key={key} data-peek={key} className={cx(TILE, 'border-line')}>
        <div className="flex items-center gap-2 pr-2.5">
          <button type="button" onClick={() => openPeek(key)} aria-label={`${name}, ${dupWords(g)}. Open it`} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left">
            <StackThumb src={thumbs[h.id]} n={g.its.length} state="dup" />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1 text-14 font-semibold leading-5 text-heading">
                <span className="truncate">{name}</span>
              </span>
              <span className={cx('mt-0.5 flex min-w-0 items-center gap-1 text-12 font-semibold leading-4', waiting ? 'text-brand-text' : 'text-danger-text')}>
                <Icon name={waiting ? 'clock' : 'clone'} size="var(--fs-10, 10px)" className="shrink-0" />
                <span className="truncate tabular-nums">{waiting ? `${dupWords(g)} · with Survey Center` : dupWords(g)}</span>
              </span>
            </span>
          </button>
          {m ? (
          <button
            type="button"
            onClick={() => (armed ? dropCopies(g) : setArmDel(key))}
            aria-label={armed ? `Tap again to remove ${m} duplicate${m === 1 ? '' : 's'}` : `Remove ${m} duplicate${m === 1 ? '' : 's'} of ${name}`}
            className={cx(QUICK, armed ? 'bg-danger-text text-white' : 'bg-danger-wash text-danger-text')}
          >
            <Icon name="trash" size="var(--fs-12, 12px)" />
            {armed ? 'Sure?' : `Remove ${m}`}
          </button>
          ) : null}
        </div>
      </div>
    );
  };
  /* its card: who it is and which photo is shown (the original, or duplicate 2 of 4), every photo small (tap one to see
     it), what it is, and Report for the duplicate shown */
  const dupBody = (e) => {
    const g = e.d;
    const n = g.its.length;
    const m = g.copies.length;
    const k = (peekMi[e.id] || 0) % n;
    const cur = g.its[k];
    const isOrig = Boolean(g.orig) && cur.id === g.orig.id;
    const tag = (x) => (g.orig && x.id === g.orig.id ? 'Original' : `Duplicate ${g.copies.indexOf(x) + 1}`);
    const name = dupName(g) || 'Duplicate';
    const date = rxDate(g.orig || g.copies[0]);
    const same = /same (file|picture)/.test(g.dup.how || '');
    return (
      <>
        <div className="px-1 pt-0.5">
          <p className="m-0 flex items-center gap-1.5 text-12 font-semibold text-pending-text">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-[#d97706]" />
            Needs you
            <span className={cx('font-medium', isOrig ? 'text-approved-text' : 'text-danger-text')}>· {isOrig ? 'The original, it stays' : `${tag(cur)} of ${m}`}</span>
          </p>
          <div className="mt-1 flex items-start gap-3">
            <h2 className="m-0 min-w-0 flex-1 text-[22px] font-bold leading-7 tracking-[-0.01em] text-heading [overflow-wrap:anywhere]">{name}</h2>
          </div>
          <p className="m-0 mt-0.5 text-13 text-ds-secondary">{[dupWords(g), date ? `Dated ${date}` : ''].filter(Boolean).join(' · ')}</p>
        </div>
        <div className={cx(LIST, 'divide-y divide-line-subtle')}>
          {/* every photo of it: the original (green ✓) first, then the duplicates (red); the one shown is ringed */}
          <div role="tablist" aria-label="The photos of this prescription" className="flex gap-1.5 overflow-x-auto px-3 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {g.its.map((x, i) => {
              const o = Boolean(g.orig) && x.id === g.orig.id;
              const on = i === k;
              return (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={`${tag(x)}${on ? ', shown' : ''}`}
                  onClick={() => setPeekMi((mm) => ({ ...mm, [e.id]: i }))}
                  className="flex w-[60px] shrink-0 flex-col items-center gap-1 rounded-lg pt-0.5 transition-transform duration-150 active:scale-95"
                >
                  <span className={cx('relative block h-[72px] w-[54px] overflow-hidden rounded-md border bg-[#fffdf6] transition-[box-shadow,border-color] duration-150', on ? 'border-brand-fill ring-2 ring-brand-fill/30' : 'border-line')}>
                    {thumbs[x.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbs[x.id]} alt="" className="size-full object-cover" />
                    ) : null}
                    <span className={cx('absolute bottom-1 right-1 grid size-4 place-items-center rounded-full text-white shadow-[0_0_0_1.5px_#fff]', o ? 'bg-approved-text' : 'bg-danger-text')}>
                      <Icon name={o ? 'check' : 'clone'} size="var(--fs-8, 8px)" />
                    </span>
                  </span>
                  <span className={cx('max-w-full truncate text-11 font-semibold leading-4', o ? 'text-approved-text' : 'text-danger-text')}>{o ? 'Original' : `Dup ${g.copies.indexOf(x) + 1}`}</span>
                </button>
              );
            })}
          </div>
          {line(
            'dup',
            'bad',
            'clone',
            g.orig ? `${same ? 'The same photo' : 'The same prescription'}, ${n} times` : rxDupText(g.dup),
            g.orig
              ? `Keep the original. Remove the ${m === 1 ? 'duplicate' : `${m} duplicates`}: the original then goes back with your other prescriptions.`
              : g.dup.survey_title
                ? `${m === 1 ? 'It’s' : 'They’re'} the same prescription, already counted in that survey.`
                : `${m === 1 ? 'This photo repeats' : `These ${m} photos repeat`} the one already sent, so ${m === 1 ? 'it' : 'they'} can’t be sent. Remove ${m === 1 ? 'it' : 'them'}.`,
          )}
          {g.asked.length
            ? line('asked', 'ai', 'clock', 'With Survey Center', `They check ${g.asked.length === m ? (m === 1 ? 'the duplicate' : `all ${m} duplicates`) : `${g.asked.length} of the duplicates`}. Their answer shows here.`)
            : g.said
              ? line('said', 'bad', 'times-circle', `Survey Center: ${String(g.said.claim.words || 'duplicate').replace(/\s*·\s*not sent$/, '')}`, `${g.said.claim.note ? `“${g.said.claim.note}” ` : ''}Remove the duplicates.`)
              : null}
          {isOrig || cur.claim ? null : g.dup.survey_title && !g.orig ? (
            otherReport(cur)
          ) : (
            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="min-w-0 flex-1 text-12 leading-4 text-ds-secondary">
                {m > 1 ? `Not the same prescription? Report it: Survey Center gets all ${m} duplicates and the original.` : 'Not the same prescription? Report it and Survey Center checks it.'}
              </span>
              {reportBtn(() => reportIt(cur))}
            </div>
          )}
        </div>
      </>
    );
  };
  const dupBar = (e, me) => {
    const g = e.d;
    const m = g.free.length;
    const armed = armDel === e.id;
    if (!m)
      return (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate text-14 font-bold leading-5 text-heading">{g.its.length} photos</p>
            <p className="m-0 truncate text-12 leading-4 text-ds-secondary">{dupWords(g)}</p>
          </div>
          <span className="inline-flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-tint px-4 text-14 font-bold text-brand-text">
            <Icon name="clock" size="var(--fs-14, 14px)" />
            With Survey Center
          </span>
        </div>
      );
    return (
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-14 font-bold leading-5 text-heading">{g.its.length} photos</p>
          <p className={cx('m-0 truncate text-12 leading-4', armed ? 'font-semibold text-danger-text' : 'text-ds-secondary')}>{armed ? 'Tap again. They can’t be brought back.' : dupWords(g)}</p>
        </div>
        <button
          type="button"
          tabIndex={me ? 0 : -1}
          onClick={() => {
            if (!armed) return setArmDel(e.id);
            setPeek(null);
            dropCopies(g);
          }}
          className={cx(
            'inline-flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-14 font-bold text-white shadow-[0_8px_18px_-10px_rgba(16,24,40,0.5)] transition-[filter,transform,background-color] duration-150 hover:brightness-105 active:scale-[0.97]',
            armed ? 'bg-[#912018]' : 'bg-danger-text',
          )}
        >
          <Icon name="trash" size="var(--fs-14, 14px)" />
          {armed ? `Yes, remove ${m}` : m === 1 ? 'Remove duplicate' : `Remove ${m} duplicates`}
        </button>
      </div>
    );
  };
  /* 4 Dec 2026 · HISTORY, tab by tab: each doctor's answer once — what was sent back (why, Upload again) and every sent
     one as a compact card (its photos on a stack, the doctor, when it went, where it is now); tap to see the photos */
  const hResp = (() => {
    const by = new Map();
    sent
      .filter((p) => p.file && p.status !== 'returned')
      .sort((a, b) => String(b.file.rx?.at || b.row.submitted_on || '').localeCompare(String(a.file.rx?.at || a.row.submitted_on || '')))
      .forEach((p) => {
        const k = p.row.response;
        if (!by.has(k)) by.set(k, { key: k, row: p.row, status: p.status, files: [] });
        by.get(k).files.push(p.file);
      });
    return [...by.values()];
  })();
  const hWaiting = hResp.filter((g) => g.status !== 'approved' && g.status !== 'rejected' && g.status !== 'sent');
  const hTabs = [
    { id: 'all', label: 'All', n: back.length + hResp.length },
    { id: 'back', label: 'Sent back', n: back.length, hot: true },
    { id: 'waiting', label: 'Waiting', n: hWaiting.length },
    { id: 'approved', label: 'Approved', n: hResp.filter((g) => g.status === 'approved').length },
    { id: 'rejected', label: 'Rejected', n: hResp.filter((g) => g.status === 'rejected').length },
  ].filter((t) => t.id === 'all' || t.n);
  const hOn = hTabs.some((t) => t.id === hTab) ? hTab : 'all';
  /* 4 Dec 2026 · a sent doctor's answer in History: its photos on a stack, the doctor, how many and when it went, where
     it is now. 10 Dec 2026 · tapped, it opens as a card (Blinkit style, as To do's — sentBody / sentBar): the photos on
     top, the doctor big, its way — Sent → with the approver → Approved / Rejected (by whom, when, why) — and the
     prescription as it was sent. A survey with no approval: just Sent (done, nobody checks it). */
  const hhmm = (at) => (/\d{2}:\d{2}/.exec(String(at || '').slice(10)) || [''])[0];
  const hState = (g) => {
    const ap = g.row.approval || {};
    const role = ap.role || '';
    return g.status === 'approved'
      ? ['bg-success-wash text-approved-text', 'check-circle', ap.auto ? 'Approved · AI' : 'Approved']
      : g.status === 'rejected'
        ? ['bg-danger-wash text-danger-text', 'times-circle', 'Rejected']
        : g.status === 'sent'
          ? ['bg-success-wash text-approved-text', 'check-circle', 'Sent']
          : ['bg-brand-tint text-brand-text', 'clock', role ? `With ${role}` : 'Waiting'];
  };
  const hSentAt = (g) => g.files[0].rx?.at || g.row.submitted_on;
  const sentRow = (g) => {
    const key = `sent:${g.key}`;
    const n = g.files.length;
    const last = g.files[0].rx || {};
    const st = hState(g);
    const name = g.row.subject?.label || 'A doctor';
    const flags = g.files.filter((f) => !f.rx?.by_center && (f.rx?.anyway || (f.rx?.checked && !f.rx?.found) || f.rx?.dup)).length;
    const sentAt = hSentAt(g);
    /* 12 Dec 2026 (night): the ones Survey Center sent for you (a report it allowed) say so */
    const nC = g.files.filter((f) => f.rx?.by_center).length;
    const allC = nC > 0 && nC === n;
    const meta = [
      n > 1 ? `${n} prescriptions` : last.date ? `Dated ${last.date}` : '',
      hhmm(sentAt) ? `sent ${allC ? 'by Survey Center ' : ''}${hhmm(sentAt)}` : allC ? `sent by Survey Center · ${rxWhen(sentAt, today)}` : rxWhen(sentAt, today),
      nC && !allC ? `${nC} by Survey Center` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <div key={g.key} data-peek={key} className={cx(TILE, 'border-line')}>
        <div className="flex items-center gap-2 pr-2.5">
          <button type="button" onClick={() => openPeek(key)} aria-label={`${name}, ${st[2]}. Open it`} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left">
            <StackThumb src={photos.get(g.files[0].url)} n={n} state={g.status === 'rejected' ? 'notfound' : g.status === 'approved' || g.status === 'sent' ? 'ready' : undefined} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1 text-14 font-semibold leading-5 text-heading">
                <span className="truncate">{name}</span>
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1 text-12 leading-4 text-ds-secondary">
                {flags ? <Icon name="flag" size="var(--fs-10, 10px)" className="shrink-0 text-pending-text" /> : null}
                {/* 13 Dec 2026 (user: "not a duplicate: sent automatically, and in their history with the sent ones") */}
                {nC && !flags ? <Icon name="check-circle" size="var(--fs-10, 10px)" className="shrink-0 text-approved-text" /> : null}
                <span className="truncate tabular-nums">{meta}</span>
              </span>
            </span>
          </button>
          <span className={cx('inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-11 font-bold', st[0])}>
            <Icon name={st[1]} size="var(--fs-10, 10px)" />
            {st[2]}
          </span>
        </div>
      </div>
    );
  };
  /* the History list: what was sent back first (it needs you), then the sent ones by the day they went — Today,
     Yesterday, 2 Dec — newest first */
  const dayOf = (g) => String(g.files[0]?.rx?.at || g.row.submitted_on || '').slice(0, 10);
  const dayName = (d) => {
    if (!d) return 'Earlier';
    if (d === today) return 'Today';
    const t = new Date(`${today}T00:00:00`);
    t.setDate(t.getDate() - 1);
    const y = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    if (d === y) return 'Yesterday';
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1] || ''}`;
  };
  const hHead = (id, text, n) => (
    <h3 key={`h:${id}`} className="m-0 flex items-center gap-1.5 px-1 pt-1 text-11 font-bold uppercase tracking-[0.05em] text-ds-secondary">
      {text}
      <span className="font-semibold tabular-nums text-ds-muted">{n}</span>
    </h3>
  );
  /* 10 Dec 2026 · History's cards, in the list's order (a sent-back answer's card, as in To do; a sent one's) */
  const hEntries = [];
  const hRows = (() => {
    const out = [];
    if ((hOn === 'all' || hOn === 'back') && back.length) {
      if (hOn === 'all') out.push(hHead('back', 'Sent back · redo', back.length));
      back.forEach((r) => {
        out.push(backRow(r));
        hEntries.push({ id: `back:${r.response}`, r });
      });
    }
    if (hOn !== 'back') {
      const list = hOn === 'all' ? hResp : hOn === 'waiting' ? hWaiting : hResp.filter((g) => g.status === hOn);
      const days = [];
      list.forEach((g) => {
        const d = dayOf(g);
        if (!days.length || days[days.length - 1].d !== d) days.push({ d, gs: [] });
        days[days.length - 1].gs.push(g);
      });
      days.forEach((x) => {
        out.push(hHead(x.d || 'earlier', dayName(x.d), x.gs.length));
        x.gs.forEach((g) => {
          out.push(sentRow(g));
          hEntries.push({ id: `sent:${g.key}`, s: g });
        });
      });
    }
    return out;
  })();

  /* a photo not sent yet, as a compact card: the photo, the doctor (sparkle when the AI found them), the date and a
     short coloured note on one line, and the one thing to do; tap it to open it right here */
  const listRow = (it) => {
    const st = rxState(it);
    const read = rxReadName(it);
    const found = rxFound(it);
    const open = openRow === it.id;
    const aiPick = it.doctor && it.match?.pick && it.doctor.name === it.match.pick;
    const title = st === 'reading' ? (it.step === 'upload' ? 'Sending the photo…' : 'Reading the photo…') : nameOf(it, 'No doctor');
    const note =
      it.claim?.status === 'open'
        ? ['text-brand-text', 'clock', 'With Survey Center']
        : it.claim?.status === 'rejected'
          ? ['text-danger-text', 'times-circle', `Survey Center: ${it.claim.words || 'not allowed'}`]
          : st === 'reading'
        ? it.step === 'upload'
          ? it.slow
            ? ['text-pending-text', 'info-circle', 'Slow connection, trying another way']
            : ['text-ds-secondary', 'clock', 'The AI reads it next']
          : ['text-brand-text', 'info-circle', 'Reading…']
        : st === 'error'
          ? ['text-danger-text', 'times-circle', 'Didn’t upload']
          : st === 'dup'
            ? ['text-danger-text', 'times-circle', rxStop(it)?.label || 'Stopped']
          : st === 'notfound'
            ? ['text-danger-text', 'times-circle', rxUnread(it) ? 'Can’t read it' : 'Not found']
            : st === 'doctor'
              ? ['text-pending-text', 'user-plus', read ? 'No doctor matched' : 'Name not readable']
              : maybeDup(it)
                ? ['text-pending-text', 'flag', it.read.dup.local ? 'Maybe twice here' : 'Maybe already sent']
              : rxAiMade(it)
                ? ['text-pending-text', 'flag', 'Looks AI generated']
              : it.anyway && found !== true
                ? ['text-pending-text', 'flag', 'Sending anyway']
                : ['text-approved-text', 'check-circle', product];
    const date = st === 'doctor' ? '' : rxDate(it); /* no doctor: the line says what the photo says, not the date */
    return (
      <div key={it.id} data-peek={it.id} className={cx(TILE, open ? 'border-brand-fill/40 shadow-[0_4px_14px_rgba(16,24,40,0.08)]' : 'border-line')}>
        <div className="flex items-center gap-2 pr-2.5">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => openPeek(it.id)}
            aria-label={`${title}. Open it`}
            className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left"
          >
            <Thumb small src={thumbs[it.id]} state={st} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1 text-14 font-semibold leading-5 text-heading">
                <span className="truncate">{title}</span>
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-12 leading-4">
                {date ? <span className="shrink-0 tabular-nums text-ds-secondary">{date}</span> : null}
                {date ? (
                  <span aria-hidden="true" className="text-ds-muted">
                    ·
                  </span>
                ) : null}
                <span className={cx('inline-flex min-w-0 items-center gap-1 font-semibold', note[0])}>
                  <Icon name={note[1]} size="var(--fs-10, 10px)" className="shrink-0" />
                  <span className="truncate">{note[2]}</span>
                </span>
              </span>
            </span>
          </button>
          {st === 'ready' ? (
            <button type="button" onClick={() => sendOne(it)} aria-label={`Send ${title}`} className={cx(QUICK, 'bg-success-wash text-approved-text')}>
              <Icon name="send" size="var(--fs-12, 12px)" />
              Send
            </button>
          ) : st === 'dup' ? (
            <button type="button" onClick={() => removeIds([it.id])} aria-label={`Remove: ${title}, already sent`} className={cx(QUICK, 'bg-danger-wash text-danger-text')}>
              <Icon name="trash" size="var(--fs-12, 12px)" />
              Remove
            </button>
          ) : st === 'notfound' && it.doctor ? (
            <button type="button" onClick={() => setNfId(it.id)} aria-label={`Send anyway: ${title}`} className={cx(QUICK, 'bg-warning-wash text-pending-text')}>
              <Icon name="send" size="var(--fs-12, 12px)" />
              Send anyway
            </button>
          ) : st === 'doctor' || st === 'notfound' ? (
            <DoctorSelect
              api={api}
              campaign={campaign}
              it={it}
              open={openPick === it.id}
              onOpen={() => setOpenPick(openPick === it.id ? null : it.id)}
              onPick={(d) => {
                patch(it.id, { doctor: d, how: it.match?.pick && it.match.pick === d.name ? 'ai' : 'rep' });
                setOpenPick(null);
              }}
              onRetake={() => retake(it)}
              pill={cx(QUICK, 'bg-brand-tint text-brand-text')}
            />
          ) : st === 'error' ? (
            <button type="button" onClick={() => patch(it.id, { step: 'upload', err: '' })} className={cx(QUICK, 'bg-brand-tint text-brand-text')}>
              <Icon name="replay" size="var(--fs-12, 12px)" />
              Try again
            </button>
          ) : null}
        </div>
        {/* opened right here: the photo, the doctor (change it), what is left to do, Retake / Remove */}
        {open ? (
          <div className={cx('flex flex-col gap-2.5 border-t border-line px-2.5 pb-2.5 pt-2.5', L.rowIn)}>
            {thumbs[it.id] ? <RxViewer media={[{ id: it.id, kind: 'photo', label: 'Prescription', src: thumbs[it.id], alt: title }]} index={0} /> : null}
            {st === 'reading' ? null : st === 'error' ? card(it, false, true) : photoBody(it)}
            <div className="flex items-center justify-center gap-5 text-12 font-semibold">
              {st !== 'notfound' ? (
                <button type="button" onClick={() => retake(it)} className="inline-flex items-center gap-1.5 text-brand-text hover:underline">
                  <Icon name="camera" size="var(--fs-12, 12px)" />
                  Retake photo
                </button>
              ) : null}
              <button type="button" onClick={() => removeIds([it.id])} className="inline-flex items-center gap-1.5 text-ds-secondary hover:text-danger-text">
                <Icon name="trash" size="var(--fs-12, 12px)" />
                Remove
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  /* 4 Dec 2026 · THE LIST, like Settlement Approvals: chips for what is left (All · Need you · Sent back · Reading ·
     Ready), a row of circles — All (a pile: tap it again to group by doctor or by day), then a circle per doctor (or
     per day) with what it needs on the line below — then the cards of the chip and the circle chosen. In All, small
     headers keep the order: Sent back, Need you, Reading, Ready. */
  const listEntries = [
    ...back.map((r) => {
      const fs = (Array.isArray(r.answers?.[RX_Q]) ? r.answers[RX_Q] : []).filter((f) => f && f.url);
      return {
        key: `back:${r.response}`,
        cat: 'back',
        doc: r.subject?.name || '_none',
        label: r.subject?.label || 'A doctor',
        day: fs[0]?.rx?.date || '',
        n: Math.max(1, fs.length),
        node: () => backRow(r),
      };
    }),
    ...docGroups.map((g) => ({ key: g.id, cat: g.nf.length ? 'need' : 'ready', doc: g.doctor.name, label: g.doctor.label, day: rxDate(g.its[0]), n: g.its.length, node: () => docRow(g) })),
    ...dupSets.map((g) => {
      const h = g.orig || g.copies[0];
      return { key: g.id, cat: 'need', doc: h.doctor?.name || '_none', label: h.doctor?.label || 'No doctor', day: rxDate(h), n: g.its.length, node: () => dupRow(g) };
    }),
    ...items
      .filter((x) => !inDoc.has(x.id) && !inDup.has(x.id))
      .map((it) => {
        const st = rxState(it);
        return {
          key: it.id,
          cat: st === 'reading' ? 'reading' : st === 'ready' ? 'ready' : 'need',
          doc: it.doctor?.name || (st === 'reading' ? '_reading' : '_none'),
          label: it.doctor?.label || (st === 'reading' ? 'Reading…' : 'No doctor'),
          day: rxDate(it),
          n: 1,
          node: () => listRow(it),
        };
      }),
  ];
  /* the chips, as the Approvals' status tags: an icon and a count in the tag's colour; pressed, the tag fills */
  const CATS = [
    { id: 'all', label: 'All', icon: 'th-large', on: 'border-[#1d4ed8] bg-[#1d4ed8]', ic: 'text-[#1d4ed8]', badge: 'bg-[#e4edff] text-[#1d4ed8]', dot: 'bg-[#1d4ed8]' },
    { id: 'need', label: 'Need you', icon: 'flag', on: 'border-[#d97706] bg-[#d97706]', ic: 'text-[#d97706]', badge: 'bg-[#d97706] text-white', dot: 'bg-[#d97706]', st: 'text-[#9a5b00]' },
    { id: 'back', label: 'Sent back', icon: 'replay', on: 'border-[#b42331] bg-[#b42331]', ic: 'text-[#b42331]', badge: 'bg-[#fde8ea] text-[#b42331]', dot: 'bg-[#b42331]', st: 'text-[#b42331]' },
    { id: 'reading', label: 'Reading', icon: 'clock', on: 'border-[#64748b] bg-[#64748b]', ic: 'text-[#64748b]', badge: 'bg-[#eceff5] text-[#64748b]', dot: 'bg-[#64748b]', st: 'text-ds-muted' },
    { id: 'ready', label: 'Ready', icon: 'check', on: 'border-[#16a34a] bg-[#16a34a]', ic: 'text-[#16a34a]', badge: 'bg-[#e3f6ea] text-[#16a34a]', dot: 'bg-[#16a34a]', st: 'text-[#13713b]' },
  ];
  const catN = (id) => (id === 'all' ? listEntries.length : listEntries.filter((e) => e.cat === id).length);
  const lfOn = lf === 'all' || catN(lf) ? lf : 'all';
  const inCat = lfOn === 'all' ? listEntries : listEntries.filter((e) => e.cat === lfOn);
  /* a circle per doctor (or per day): their photos, and the most pressing thing (sent back, need you, reading, ready) */
  const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WD3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayParts = (d) => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(d || '').trim());
    if (!m) return null;
    const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return { n: Number(m[1]), label: `${WD3[dt.getDay()]} ${Number(m[1])} ${MON3[Number(m[2]) - 1]}`, t: dt.getTime() };
  };
  const gkey = (e) => (lg === 'day' ? (dayParts(e.day) ? e.day : '_none') : e.doc);
  const listDocs = (() => {
    const by = new Map();
    inCat.forEach((e) => {
      const k = gkey(e);
      if (!by.has(k)) by.set(k, { key: k, label: lg === 'day' ? dayParts(e.day)?.label || 'No date' : e.label, n: 0, back: 0, need: 0, reading: 0, ready: 0 });
      const d = by.get(k);
      d.n += e.n;
      d[e.cat] += 1;
    });
    const out = [...by.values()].map((d) => ({ ...d, cat: d.back ? 'back' : d.need ? 'need' : d.reading ? 'reading' : 'ready' }));
    if (lg === 'day') out.sort((x, y) => (dayParts(y.key)?.t || 0) - (dayParts(x.key)?.t || 0));
    else out.sort((x, y) => y.back + y.need - (x.back + x.need) || y.n - x.n);
    return out;
  })();
  const ldOn = ld && listDocs.some((d) => d.key === ld) ? ld : null;
  const listOrder = (() => {
    const shown = ldOn ? inCat.filter((e) => gkey(e) === ldOn) : inCat;
    if (lfOn !== 'all' || ldOn) return shown;
    return ['back', 'need', 'reading', 'ready'].flatMap((id) => shown.filter((e) => e.cat === id));
  })();
  const listShown = (() => {
    const shown = ldOn ? inCat.filter((e) => gkey(e) === ldOn) : inCat;
    if (lfOn !== 'all' || ldOn) return shown.map((e) => e.node());
    const out = [];
    ['back', 'need', 'reading', 'ready'].forEach((id) => {
      const es = shown.filter((e) => e.cat === id);
      if (!es.length) return;
      const cdef = CATS.find((x) => x.id === id);
      out.push(
        <h3 key={`h:${id}`} className="m-0 flex items-center gap-1.5 px-1 pt-1 text-11 font-bold uppercase tracking-[0.05em] text-ds-secondary">
          <span aria-hidden="true" className={cx('size-1.5 rounded-full', cdef.dot)} />
          {cdef.label}
          <span className="font-semibold tabular-nums text-ds-muted">{es.length}</span>
        </h3>,
      );
      es.forEach((e) => out.push(e.node()));
    });
    return out;
  })();
  /* 5 Dec 2026 · Cards follow the circle and the chip picked, as the List does */
  const shownKeys = new Set((ldOn ? inCat.filter((e) => gkey(e) === ldOn) : inCat).map((e) => e.key));
  const deckShown = deckEntries.filter((e) => shownKeys.has(e.id));
  const deckShownFront = deckShown[0] || null;

  /* 5 Dec 2026 · A ROW AS A CARD (Blinkit style, PeekCards): the photo on top, the doctor big, what it needs in white
     sections, Retake / Remove as rows, and the one thing to do in the bar at the bottom */
  /* 10 Dec 2026 · in History, its own cards (hEntries) */
  const peekEntries = history ? hEntries : listOrder.map((x) => deckEntries.find((d) => d.id === x.key)).filter(Boolean);
  const catOfKey = new Map(listEntries.map((x) => [x.key, x.cat]));
  const peekIdx = (() => {
    if (!peek) return -1;
    const i = peekEntries.findIndex((e) => e.id === peek);
    return i >= 0 ? i : Math.min(peekAt.current, peekEntries.length - 1);
  })();
  if (peekIdx >= 0) peekAt.current = peekIdx;
  const peekPhotos = (e) => (e.s ? sentMedia(e.s.files, e.s.row.subject?.label || 'A doctor') : e.r ? toDeckCard(e).media : e.g ? e.g.its : e.d ? e.d.its : [e.it]);
  const peekCur = (e) => {
    const ps = peekPhotos(e);
    return ps[(peekMi[e.id] || 0) % Math.max(1, ps.length)] || null;
  };
  const peekTitle = (e) => (e.s ? e.s.row.subject?.label || 'A doctor' : e.r ? e.r.subject?.label || 'A doctor' : e.g ? e.g.doctor.label : e.d ? dupName(e.d) || 'Duplicate' : rxState(e.it) === 'reading' ? 'Reading the photo…' : nameOf(e.it));
  /* THE PHOTO at the card's top — the photo is its own control, no words on it: a tap and it grows in the card (dark
     around it, to read it clearly), a tap again and it settles back. Grown: double tap / pinch / ctrl + wheel / + − zoom
     in place, drag to look around (zoomed in, a tap never shrinks it). The same picture in both sizes, so it grows
     smoothly — never swapped. A doctor's several photos: the dots under it. */
  const heroTap = useRef({ prev: 0, last: 0, timer: 0 }); /* every lift of a finger / the mouse on the photo, seen first */
  const peekHero = (e) => {
    const ps = peekPhotos(e);
    const n = ps.length;
    const k = (peekMi[e.id] || 0) % Math.max(1, n);
    const src = e.r || e.s ? ps[k]?.src : thumbs[ps[k]?.id];
    const reading = e.it && rxState(e.it) === 'reading';
    const grown = heroBig === e.id && Boolean(src);
    /* grown: one tap shrinks it, but a second tap soon after is a double tap (the zoom's) — wait for it */
    const tap = (ev) => {
      if (!src || reading) return;
      if (!grown) {
        setHeroBig(e.id);
        return;
      }
      const h = heroTap.current;
      clearTimeout(h.timer);
      if (h.last - h.prev < 320) return; /* the second tap of a double tap: that was a zoom */
      const mine = h.last;
      const el = ev.currentTarget;
      h.timer = window.setTimeout(() => {
        if (heroTap.current.last !== mine) return; /* another tap came: a double tap */
        if (el?.querySelector?.('[style*="touch-action: none"]')) return; /* zoomed in: a tap never shrinks it */
        setHeroBig((b) => (b === e.id ? null : b));
      }, 330);
    };
    const SMOOTH = 'duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]';
    return (
      <div
        data-peek-photo=""
        onPointerUpCapture={() => {
          const h = heroTap.current;
          h.prev = h.last;
          h.last = Date.now();
        }}
        onClick={tap}
        className={cx(
          'relative w-full overflow-hidden transition-[height,background-color]',
          SMOOTH,
          grown ? 'h-[max(320px,calc(var(--peek-h,700px)-172px))] cursor-zoom-out bg-[#111317]' : 'h-[calc(var(--peek-h,700px)*0.44)] min-h-[200px] cursor-zoom-in bg-[#e7ebf1]',
        )}
      >
        {src ? (
          /* the zoom is always there (so nothing is swapped); small, it lets taps through and hides its buttons */
          <div
            className={cx(
              'absolute inset-0 transition-[padding,opacity] group-data-[scrolled=true]/peek:opacity-30',
              SMOOTH,
              grown ? cx('px-1 pt-[52px]', n > 1 ? 'pb-8' : 'pb-2') : 'pointer-events-none p-0',
              '[&_[data-zoom-controls]]:transition-opacity [&_[data-zoom-controls]]:duration-300',
              grown ? '[&_[data-zoom-controls]]:opacity-100' : '[&_[data-zoom-controls]]:opacity-0',
            )}
          >
            {/* the photos side by side (a strip): a swipe on it moves to the next photo; the one shown can be zoomed */}
            <div
              data-peek-strip=""
              data-n={n}
              data-k={k}
              className="flex h-full will-change-transform"
              style={{ transform: `translate3d(${-k * 100}%, 0, 0)`, transition: `transform 380ms cubic-bezier(0.22, 1, 0.36, 1)` }}
            >
              {ps.map((x, i) => {
                const sx = e.r || e.s ? x?.src : thumbs[x?.id];
                const pic = (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sx}
                    alt={e.r ? 'The photo that was sent' : e.s ? x?.alt || `Prescription ${i + 1} of ${n}` : `Prescription ${i + 1} of ${n}`}
                    draggable={false}
                    className={cx('absolute inset-0 size-full select-none object-contain transition-[filter]', SMOOTH, grown ? 'drop-shadow-[0_18px_40px_rgba(0,0,0,0.55)]' : '')}
                  />
                );
                return (
                  <div key={x?.id || i} className="relative h-full w-full shrink-0" aria-hidden={i !== k}>
                    {sx ? (
                      i === k ? (
                        <ZoomPane resetKey={`${sx}:${grown ? 1 : 0}`} small>
                          {pic}
                        </ZoomPane>
                      ) : (
                        pic
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <span className="grid size-full place-items-center text-ds-muted">
            <Icon name="image" size="var(--fs-24, 24px)" />
          </span>
        )}
        {reading ? (
          <span className="absolute inset-0 grid place-items-center bg-white/40 backdrop-blur-[2px]">
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-13 font-semibold text-brand-text shadow">
              <Spinner className="size-3.5" />
              Reading the photo…
            </span>
          </span>
        ) : null}
        {/* the fade into the card (light, or from the dark when grown) */}
        <span
          aria-hidden="true"
          className={cx('pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-b from-transparent to-[#f3f5f9] transition-[height,opacity]', SMOOTH, grown ? 'h-0 opacity-0' : 'h-14 opacity-100')}
        />
        {/* a quiet sign it can be tapped (no words), gone once it has grown */}
        {src && !reading ? (
          <span
            aria-hidden="true"
            className={cx(
              'pointer-events-none absolute bottom-3.5 right-3 grid size-7 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,transform] group-data-[scrolled=true]/peek:opacity-0',
              SMOOTH,
              grown ? 'scale-75 opacity-0' : 'scale-100 opacity-100',
            )}
          >
            <Icon name="search-plus" size="var(--fs-12, 12px)" />
          </span>
        ) : null}
        {/* several photos: a dot each (tap one) */}
        {n > 1 ? (
          <span className={cx('absolute inset-x-0 flex justify-center gap-0.5 transition-[bottom,opacity] group-data-[scrolled=true]/peek:opacity-0', SMOOTH, grown ? 'bottom-2' : 'bottom-8')}>
            {ps.map((x, i) => (
              <button
                key={x.id || i}
                type="button"
                aria-label={`Photo ${i + 1} of ${n}`}
                aria-current={i === k}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setPeekMi((m) => ({ ...m, [e.id]: i }));
                }}
                className="grid size-6 place-items-center"
              >
                <span
                  className={cx(
                    'block h-2 rounded-full border border-white/90 shadow-sm transition-[width,background-color] duration-300',
                    i === k ? (grown ? 'w-5 bg-white' : 'w-5 bg-heading') : 'w-2 bg-white/60',
                  )}
                />
              </button>
            ))}
          </span>
        ) : null}
      </div>
    );
  };
  const peekTools = (e, me, look = 'glass') => {
    if (e.r || e.s) return null;
    const it = peekCur(e);
    if (!it || rxState(it) === 'reading') return null;
    return (
      <>
        <button type="button" tabIndex={me ? 0 : -1} aria-label="Retake this photo" onClick={() => { setPeek(null); retake(it); }} className={peekBtn(look)}>
          <Icon name="camera" size="var(--fs-14, 14px)" />
        </button>
        {armDel === it.id ? (
          <button
            type="button"
            tabIndex={me ? 0 : -1}
            aria-label="Tap again to remove this photo"
            onClick={() => {
              setArmDel(null);
              removeIds([it.id]);
            }}
            className={cx('pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-danger-text pl-3 pr-3.5 text-12 font-bold text-white shadow-[0_2px_10px_rgba(180,35,24,0.35)] active:scale-95', L.rowIn)}
          >
            <Icon name="trash" size="var(--fs-12, 12px)" />
            Remove?
          </button>
        ) : (
          <button type="button" tabIndex={me ? 0 : -1} aria-label="Remove this photo" onClick={() => setArmDel(it.id)} className={cx(peekBtn(look), look === 'dark' ? 'hover:text-[#ff8a8a]' : 'hover:text-danger-text')}>
            <Icon name="trash" size="var(--fs-14, 14px)" />
          </button>
        )}
      </>
    );
  };
  /* THE CARD'S BODY — who it is (once, big), then one checklist of what was found (each line: a mark, what it says,
     what to do), then the two quiet actions. Hairline sections, no chips, no shadows piled up. */
  const STATUS = { back: ['Sent back', 'text-danger-text', 'bg-danger-text'], need: ['Needs you', 'text-pending-text', 'bg-[#d97706]'], reading: ['Reading', 'text-ds-secondary', 'bg-[#64748b]'], ready: ['Ready to send', 'text-approved-text', 'bg-[#16a34a]'] };
  const LIST = 'overflow-hidden rounded-2xl border border-line/80 bg-surface';
  const mark = (tone, icon) => (
    <span
      aria-hidden="true"
      className={cx(
        'mt-0.5 grid size-7 shrink-0 place-items-center rounded-full',
        tone === 'ok' ? 'bg-success-wash text-approved-text' : tone === 'bad' ? 'bg-danger-wash text-danger-text' : tone === 'warn' ? 'bg-warning-wash text-pending-text' : tone === 'ai' ? 'bg-brand-tint text-brand-text' : 'bg-sunken text-ds-secondary',
      )}
    >
      <Icon name={icon} size="var(--fs-12, 12px)" />
    </span>
  );
  const line = (key, tone, icon, head, sub, end = null) => (
    <div key={key} className="flex items-start gap-3 px-3.5 py-3">
      {mark(tone, icon)}
      <div className="min-w-0 flex-1">
        <p className="m-0 text-14 font-semibold leading-5 text-heading">{head}</p>
        {sub ? <div className="mt-0.5 text-12 leading-4 text-ds-secondary">{sub}</div> : null}
      </div>
      {end ? <div className="shrink-0 self-center">{end}</div> : null}
    </div>
  );
  /* 10 Dec 2026 · A SENT ANSWER AS A CARD (History, Blinkit style as To do's): the photos on top (peekHero), then who it
     is and where it is now, its way (Sent → with the approver → Approved / Rejected; no approval: just Sent), why it was
     rejected, and the prescription as it was sent — read only, nothing to do on it */
  const sentOk = (f) => !(f?.rx?.anyway || (f?.rx?.checked && !f?.rx?.found));
  const sentBody = (g, kk) => {
    const ap = g.row.approval || {};
    const role = ap.role || '';
    const n = g.files.length;
    const k = kk % Math.max(1, n);
    const m = g.files[k]?.rx || {};
    const st = hState(g);
    const name = g.row.subject?.label || 'A doctor';
    const sentAt = hSentAt(g);
    const done = g.status === 'approved' || g.status === 'rejected';
    const steps =
      g.status === 'sent'
        ? []
        : [
            { label: 'Sent', sub: rxWhen(sentAt, today).replace(/^sent /, ''), tone: 'done' },
            { label: role ? `With ${role}` : 'With approver', sub: done ? '' : 'checking now', tone: done ? 'done' : 'now' },
            done
              ? {
                  label: g.status === 'approved' ? 'Approved' : 'Rejected',
                  sub: [ap.by_name || (ap.auto ? 'AI' : ''), rxWhen(ap.at, today).replace(/^sent /, '')].filter(Boolean).join(' · '),
                  tone: g.status === 'approved' ? 'done' : 'bad',
                }
              : { label: 'Approved', sub: '', tone: 'next' },
          ];
    const dot = { done: 'bg-approved-text', now: 'bg-brand-fill ring-4 ring-brand-tint', bad: 'bg-danger-text', next: 'bg-line-strong' };
    const good = g.status === 'approved' || g.status === 'sent';
    const tone = good ? 'text-approved-text' : g.status === 'rejected' ? 'text-danger-text' : 'text-brand-text';
    const dotc = good ? 'bg-approved-text' : g.status === 'rejected' ? 'bg-danger-text' : 'bg-brand-fill';
    const ok = sentOk(g.files[k]);
    const differs = m.read && String(m.read).replace(/[^a-z]/gi, '').toLowerCase() !== String(name).replace(/[^a-z]/gi, '').toLowerCase();
    const docFoot = [m.how === 'ai' ? 'AI matched' : m.how === 'rep' ? 'Picked by you' : '', differs ? `The photo says “${m.read}”` : ''].filter(Boolean).join(' · ');
    return (
      <>
        {/* who it is, where it is now */}
        <div className="px-1 pt-0.5">
          <p className={cx('m-0 flex items-center gap-1.5 text-12 font-semibold', tone)}>
            <span aria-hidden="true" className={cx('size-1.5 rounded-full', dotc)} />
            {st[2]}
            {n > 1 ? (
              <span className="font-medium text-ds-muted">
                · Photo {k + 1} of {n}
              </span>
            ) : null}
          </p>
          <div className="mt-1 flex items-start gap-3">
            <h2 className="m-0 min-w-0 flex-1 text-[22px] font-bold leading-7 tracking-[-0.01em] text-heading [overflow-wrap:anywhere]">{name}</h2>
          </div>
          <p className="m-0 mt-0.5 text-13 text-ds-secondary">{[n > 1 ? `${n} prescriptions` : '1 prescription', rxWhen(sentAt, today)].filter(Boolean).join(' · ')}</p>
        </div>
        {/* its way */}
        {steps.length ? (
          <div className={cx(LIST, 'px-1 py-3')}>
            <ol aria-label="Where it is" className="m-0 flex list-none items-start p-0">
              {steps.map((x, i) => (
                <li key={x.label} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                  <span className="flex w-full items-center">
                    <span className={cx('h-px flex-1', i === 0 ? 'bg-transparent' : steps[i - 1].tone === 'next' || x.tone === 'next' ? 'bg-line' : 'bg-approved-text/40')} />
                    <span className={cx('size-2.5 shrink-0 rounded-full', dot[x.tone])} />
                    <span className={cx('h-px flex-1', i === steps.length - 1 ? 'bg-transparent' : x.tone === 'next' || steps[i + 1].tone === 'next' ? 'bg-line' : 'bg-approved-text/40')} />
                  </span>
                  <span className={cx('max-w-full truncate px-1 text-11 font-semibold leading-4', x.tone === 'next' ? 'text-ds-muted' : x.tone === 'bad' ? 'text-danger-text' : 'text-heading')}>{x.label}</span>
                  {x.sub ? <span className="-mt-1 max-w-full truncate px-1 text-10 leading-4 text-ds-secondary">{x.sub}</span> : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {g.status === 'rejected' && ap.note ? (
          <p className="m-0 flex items-start gap-1.5 rounded-xl bg-danger-wash px-3 py-2 text-13 leading-5 text-danger-text">
            <Icon name="comment" size="var(--fs-12, 12px)" className="mt-[3px] shrink-0" />
            <span>“{ap.note}”</span>
          </p>
        ) : null}
        {/* 11 Dec 2026 · the same prescription as one already sent (doctor + date + product line + patient): sent, marked */}
        {m.dup ? (
          <p className="m-0 flex items-start gap-1.5 rounded-xl bg-warning-wash px-3 py-2 text-13 leading-5 text-pending-text">
            <Icon name="flag" size="var(--fs-12, 12px)" className="mt-[3px] shrink-0" />
            <span className="min-w-0 flex-1">{rxDupText(m.dup, 'Possible duplicate · the same prescription was sent')}</span>
            <button
              type="button"
              onClick={() =>
                setReport({ key: g.files[k]?.url || '', job: '', record: '', photo: g.files[k]?.url || '', doctor: name, flag: 'Duplicate?', tone: 'danger', sent: 1, at: '', claim: { type: 'sent_dup', response: g.row.response, url: g.files[k]?.url || '' } })
              }
              className="shrink-0 font-semibold text-brand-text hover:underline"
            >
              Report
            </button>
          </p>
        ) : null}
        {/* 13 Dec 2026 (user: "not found has Send anyway — why report again"): no Report on a photo sent marked not found */}
        {!ok && g.files[k]?.url ? (
          <p className="m-0 flex items-start gap-1.5 rounded-xl bg-warning-wash px-3 py-2 text-13 leading-5 text-pending-text">
            <Icon name="flag" size="var(--fs-12, 12px)" className="mt-[3px] shrink-0" />
            <span className="min-w-0 flex-1">Sent marked “{product} not found”.</span>
          </p>
        ) : null}
        {/* the prescription, as it was sent */}
        <RxTable
          rows={[
            { key: 'p', label: product, ok, value: <RxFound found={ok} anyway={Boolean(m.anyway)} />, end: ok && m.qty != null ? <RxQtyRead n={m.qty} /> : null },
            { key: 'd', label: 'Doctor', ok: true, value: name, foot: docFoot ? <span className="text-ds-muted">{docFoot}</span> : null },
            { key: 't', label: 'Date on it', ok: Boolean(m.date), value: m.date || '—' },
            n > 1
              ? rxTotalRow({
                  n,
                  have: g.files.filter(sentOk).length,
                  total: g.files.reduce((t, f) => t + (sentOk(f) ? Number(f.rx?.qty) || 0 : 0), 0),
                  uncounted: g.files.filter((f) => sentOk(f) && f.rx?.qty == null).length,
                  product,
                })
              : null,
          ]}
        />
      </>
    );
  };
  /* its bar: how many and the total, and where it is (nothing to do on a sent one) */
  const sentBar = (g) => {
    const st = hState(g);
    const n = g.files.length;
    const qty = g.files.reduce((t, f) => t + (sentOk(f) ? Number(f.rx?.qty) || 0 : 0), 0);
    return (
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-14 font-bold leading-5 text-heading">
            {n} prescription{n === 1 ? '' : 's'}
          </p>
          <p className="m-0 truncate text-12 leading-4 text-ds-secondary">{qty ? `Total : ${product} : ${qty}` : rxWhen(hSentAt(g), today)}</p>
        </div>
        <span className={cx('inline-flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-14 font-bold', st[0])}>
          <Icon name={st[1]} size="var(--fs-14, 14px)" />
          {st[2]}
        </span>
      </div>
    );
  };
  const peekBody = (e) => {
    if (e.s) return sentBody(e.s, peekMi[e.id] || 0);
    if (e.d) return dupBody(e);
    const cat = catOfKey.get(e.id) || 'need';
    const [word, wordTone, dot] = STATUS[cat] || STATUS.need;
    const it = e.r ? null : peekCur(e);
    const st = it ? rxState(it) : '';
    const n = e.g ? e.g.its.length : 1;
    const k = (peekMi[e.id] || 0) % n;
    const b = e.r?.returned || {};
    const date = it ? rxDate(it) : '';
    const facts = e.r
      ? [b.by_name ? `Sent back by ${b.by_name}${b.by_role ? ` (${b.by_role})` : ''}` : 'Sent back by your manager']
      : [e.g && n > 1 ? `${n} prescriptions` : '1 prescription', date ? `Dated ${rxDayWords(rxIso(date)) || date}` : ''].filter(Boolean);
    const found = it ? rxFound(it) : null;
    const read = it ? rxReadName(it) : '';
    const qty = it ? rxCount(it) : null;
    const rows = [];
    let tbl = null;
    if (e.r) {
      rows.push(line('why', 'bad', 'comment', b.note ? `“${b.note}”` : 'No reason given', 'Upload a new photo: it replaces the one sent.'));
    } else if (st === 'reading') {
      rows.push(line('read', 'quiet', 'clock', 'Reading the photo…', `Finding the doctor and ${product}`));
    } else if (it?.claim && ['open', 'rejected'].includes(it.claim.status)) {
      rows.push(claimLine(it));
    } else if (st === 'dup') {
      const stop = rxStop(it);
      if (stop?.kind === 'flag') rows.push(line('flag', 'bad', 'times-circle', stop.label, stop.say, reportBtn(() => retake(it), 'Retake')));
      else
        rows.push(
          line(
            'dup',
            'bad',
            'times-circle',
            rxDupText(it.read?.dup),
            it.read?.dup?.local
              ? 'You have this prescription more than once here. Remove the copies, or report it if they’re different.'
              : it.read?.dup?.survey_title
                ? 'It’s the same prescription, already counted in that survey.'
                : it.read?.dup?.how === 'same prescription'
                ? 'The same prescription (date, doctor, patient or medicines) is already in this survey. Remove it, or report it if it’s a different one.'
                : 'This photo is already in this survey, so it can’t be sent again. Remove it.',
            it.read?.dup?.survey_title ? null : reportBtn(() => reportIt(it)),
          ),
          ...(it.read?.dup?.survey_title && !it.claim ? [otherReport(it)] : []),
        );
    } else if (it && st !== 'error') {
      if (maybeDup(it))
        rows.push(
          line(
            'maybe',
            'warn',
            'flag',
            rxDupText(it.read.dup, 'Maybe already sent'),
            it.read.dup.local ? 'The same doctor, date and medicine as another photo here. Keep both only if they’re different prescriptions.' : 'The same doctor, date and medicine as one already sent. Send it only if it’s a different prescription.',
            null,
          ),
        );
      if (rxAiMade(it)) rows.push(line('aimade', 'warn', 'flag', 'Looks AI generated', 'It can still be sent. It goes marked, so it gets checked.', null));
      /* 7 Dec 2026 · THE PRESCRIPTION AS ONE TABLE (the same as the approver's): Doctor, Date, then the medicine —
         each changed right there (Change, the date picker, how many), and the card above follows */
      const iso = rxIso(date);
      const dateAi = String(it.read?.fields?.date ?? '').trim();
      const differs = read && it.doctor && read.replace(/[^a-z]/gi, '').toLowerCase() !== String(it.doctor.label).replace(/[^a-z]/gi, '').toLowerCase();
      tbl = (
        <RxTable
          rows={[
            {
              key: 'p',
              label: product,
              ok: found === true ? true : false,
              /* 7 Dec 2026 (user) · just the values, changed in place — no “was 8”, no undo pills */
              value: rxUnread(it) && found !== true ? <span className="text-danger-text">Can’t read the photo</span> : <RxFound found={found === true} anyway={Boolean(it.anyway)} />,
              end: found === true ? <RxQtyMini label={`How many ${product}`} value={qty} onChange={(v) => patch(it.id, { qty: v })} /> : null,
              foot:
                found === true ? null : it.anyway ? (
                  <span className="text-ds-secondary">
                    It goes marked “not found” ·{' '}
                    <button type="button" onClick={() => patch(it.id, { anyway: 0 })} className="font-semibold text-brand-text hover:underline">
                      Undo
                    </button>
                  </span>
                ) : (
                  <span className="text-ds-secondary">
                    {rxUnread(it) ? 'Retake it in good light, flat and close, or send it anyway' : 'Retake the photo, or send it anyway'}
                  </span>
                ),
            },
            it.doctor
              ? {
                  key: 'd',
                  label: 'Doctor',
                  ok: true,
                  value: it.doctor.label,
                  foot: differs ? <span className="text-ds-muted">The photo says “{read}”</span> : null,
                  end: (
                    <DoctorSelect
                      {...pickFor(it)}
                      changeLabel="Change"
                      pill="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-12 font-semibold text-heading transition-[background-color,transform] hover:bg-sunken active:scale-[0.97]"
                    />
                  ),
                }
              : null,
            rxDayRow({
              iso,
              text: date,
              today,
              /* the same day as the AI read (whatever its writing) is no change; cleared is kept as "-" */
              onChange: (day) => {
                const v = rxDmy(day);
                patch(it.id, { date: !v ? (dateAi ? '-' : '') : rxIso(v) === rxIso(dateAi) ? '' : v });
              },
            }),
            /* the doctor's several prescriptions: the total, last */
            e.g && n > 1
              ? rxTotalRow({
                  n,
                  have: e.g.its.filter((x) => rxFound(x) === true).length,
                  total: e.g.its.reduce((t, x) => t + (rxFound(x) === true ? rxCount(x) || 0 : 0), 0),
                  uncounted: e.g.its.filter((x) => rxFound(x) === true && rxCount(x) == null).length,
                  product,
                })
              : null,
          ]}
        />
      );
    }
    const askDoctor =
      it && st !== 'reading' && st !== 'error' && !it.doctor ? (
        <div className={cx(LIST, 'p-3')}>
          <DoctorSelect {...pickFor(it)} chips />
        </div>
      ) : null;
    return (
      <>
        {/* who it is */}
        <div className="px-1 pt-0.5">
          <p className={cx('m-0 flex items-center gap-1.5 text-12 font-semibold', wordTone)}>
            <span aria-hidden="true" className={cx('size-1.5 rounded-full', dot)} />
            {word}
            {e.g && n > 1 ? <span className="font-medium text-ds-muted">· Photo {k + 1} of {n}</span> : null}
          </p>
          <div className="mt-1 flex items-start gap-3">
            <h2 className="m-0 min-w-0 flex-1 text-[22px] font-bold leading-7 tracking-[-0.01em] text-heading [overflow-wrap:anywhere]">{peekTitle(e)}</h2>
          </div>
          {facts.length ? <p className="m-0 mt-0.5 text-13 text-ds-secondary">{facts.join(' · ')}</p> : null}
        </div>
        {/* no doctor yet: the closest ones to tap (a duplicate: after what it is) */}
        {it && !isDup(it) ? askDoctor : null}
        {it && st === 'error' ? <div className={cx(LIST, 'p-3')}>{card(it, false, true)}</div> : null}
        {/* what was found */}
        {rows.length ? <div className={cx(LIST, 'divide-y divide-line-subtle')}>{rows}</div> : null}
        {it && isDup(it) ? askDoctor : null}
        {tbl}
      </>
    );
  };
  const peekBar = (e, me) => {
    if (e.s) return sentBar(e.s);
    if (e.d) return dupBar(e, me);
    const g = e.g;
    const it = e.it;
    const st = it ? rxState(it) : '';
    const main = e.r
      ? { label: 'Upload again', on: () => { setPeek(null); redoRow(e.r); }, cls: 'bg-danger-text text-white' }
      : g
        ? g.nf.length
          ? { label: 'Send anyway', on: () => { setNfDoc(g.doctor.name); setNfId(g.nf[0].id); }, cls: 'bg-[#d48806] text-white' }
          : { label: g.its.length > 1 ? `Send ${g.its.length}` : 'Send', on: () => sendDoc(g.its), cls: 'bg-brand-fill text-on-brand' }
        : st === 'dup'
          ? { label: 'Remove', on: () => { setPeek(null); removeIds([it.id]); }, cls: 'bg-danger-text text-white' }
          : st === 'ready'
          ? { label: 'Send', on: () => sendOne(it), cls: 'bg-brand-fill text-on-brand' }
          : st === 'notfound' && it.doctor
            ? { label: 'Send anyway', on: () => setNfId(it.id), cls: 'bg-[#d48806] text-white' }
            : { label: st === 'reading' ? 'Reading…' : st === 'error' ? 'Try again first' : 'Choose the doctor', on: null, cls: 'bg-sunken text-ds-muted' };
    const its = g ? g.its : it ? [it] : [];
    const qty = its.reduce((t, x) => t + (rxFound(x) === true ? rxCount(x) || 0 : 0), 0);
    const busy = its.some((x) => x.sending);
    return (
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-14 font-bold leading-5 text-heading">
            {e.r ? 'Sent back' : `${its.length} prescription${its.length === 1 ? '' : 's'}`}
          </p>
          <p className="m-0 truncate text-12 leading-4 text-ds-secondary">
            {e.r
              ? 'Upload a new photo'
              : qty
                ? `Total : ${product} : ${qty}`
                : st === 'dup'
                  ? rxStop(it)?.label || 'Stopped'
                : st === 'reading'
                  ? 'Reading the photo…'
                  : (g ? g.nf.length : st === 'notfound')
                    ? `${product} not on it`
                    : st === 'doctor'
                      ? 'Choose the doctor first'
                      : apOn
                        ? 'Your manager checks it next'
                        : 'Ready to send'}
          </p>
        </div>
        <button
          type="button"
          tabIndex={me ? 0 : -1}
          disabled={!main.on || busy}
          onClick={main.on || undefined}
          className={cx('inline-flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-14 font-bold shadow-[0_8px_18px_-10px_rgba(16,24,40,0.5)] transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97] disabled:shadow-none', main.cls)}
        >
          {busy ? <Spinner className="size-4 border-white/40 border-t-white" /> : main.on ? <Icon name={e.r ? 'camera' : st === 'dup' ? 'trash' : 'send'} size="var(--fs-14, 14px)" /> : null}
          {busy ? 'Sending…' : main.label}
        </button>
      </div>
    );
  };
  /* the circles' colours (as the Approvals' teams), each doctor always the same one */
  const AV_TONES = ['bg-[#a3520b]', 'bg-[#0e7490]', 'bg-[#92400e]', 'bg-[#c2410c]', 'bg-[#1d4ed8]', 'bg-[#0f766e]', 'bg-[#6d28d9]', 'bg-[#be123c]'];
  const toneOf = (k) => {
    let h = 0;
    for (const ch of String(k)) h = (h * 31 + ch.charCodeAt(0)) % 997;
    return AV_TONES[h % AV_TONES.length];
  };
  /* 5 Dec 2026 · the bar at the bottom — where things are (tap: what needs you), Add photos, Send N — the same in the
     List and at the end of the Cards */
  /* `cls`: Cards keeps the deck's right gap (the next card peeks out there), so the bar lines up with the card */
  const sendBarOf = (cls = '') => (
    <div className={cx('sticky z-20 mt-1', cls)} style={{ bottom: `calc(${navOver} + 8px)` }}>
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface/95 py-1.5 pl-1.5 pr-1.5 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.35),0_1px_2px_rgba(15,23,42,0.06)] backdrop-blur">
        <button
          type="button"
          onClick={() => {
            if (!needN) return;
            keepPlace();
            setLf(needItems.length ? 'need' : 'back');
            setLd(null);
            setOpenRow(null);
          }}
          aria-label={needN ? `${needN} need you. Show them` : 'Nothing needs you'}
          className="min-w-0 flex-1 rounded-xl px-2 py-1 text-left transition-colors hover:bg-sunken active:scale-[0.99]"
        >
          <strong className="block truncate text-14 font-bold leading-5 tabular-nums text-heading">
            {readyN} of {items.length} ready to send
          </strong>
          <span className={cx('block truncate text-12 font-semibold leading-4', needN ? 'text-pending-text' : 'text-approved-text')}>
            {needN ? `${needN} need you · tap to see` : 'Nothing waiting on you'}
          </span>
        </button>
        <button
        type="button"
        aria-label="Add photos"
        title="Add photos"
        disabled={survey.state === 'missed'}
        onClick={() => setCamera({ redo: null, session: [] })}
        className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand-fill bg-surface text-brand-text transition-[background-color,transform] duration-150 hover:bg-brand-tint active:scale-[0.96] disabled:opacity-50"
      >
        <Icon name="camera" size="var(--fs-18, 18px)" />
      </button>
      <button
        type="button"
        disabled={!readyN || sending || survey.state === 'missed'}
        onClick={() => setSendAsk(true)}
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-brand-fill px-3.5 text-14 font-bold text-on-brand shadow-[0_8px_20px_-10px_rgba(9,88,217,0.9)] transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97] disabled:bg-sunken disabled:text-ds-muted disabled:shadow-none"
      >
        {sending ? <Spinner className="size-3.5 border-on-brand/40 border-t-on-brand" /> : <Icon name="send" size="var(--fs-14, 14px)" />}
        {sending ? 'Sending…' : readyN ? `Send ${readyN}` : 'Send'}
      </button>
      </div>
    </div>
  );
  return (
    <div ref={rootRef} className="mx-auto flex min-h-full w-full max-w-[640px] shrink-0 flex-col">
      {/* THE TOP, the same as every survey (nothing pinned; it scrolls with the page) and on every view — To do, one
          photo, History: back and the title (the product highlighted), the info card, then All and a circle per photo */}
      <div className="flex flex-col gap-3 px-4 pt-3">
        <header aria-label="The survey" className="flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label="Back" className="flex shrink-0 items-center text-heading transition-colors hover:text-brand-hover active:text-brand">
            <Icon name="chevron-left" />
          </button>
          <h1 title={survey.title} className="m-0 min-w-0 flex-1 truncate text-16 font-semibold leading-6 text-heading">
            {withProduct(survey.title, product, true)}
          </h1>
          <button
            type="button"
            aria-pressed={history}
            aria-label={`History, ${c.sent + c.back} sent`}
            onClick={() => {
              setView(history ? 'todo' : 'history');
              setOpenPick(null);
            }}
            className={cx(
              'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-13 font-medium transition-colors',
              history ? 'bg-success text-on-brand' : 'bg-success-wash text-success',
            )}
          >
            <Icon name="check" size="var(--fs-14)" />
            History · <span className="tabular-nums">{c.sent + c.back}</span>
          </button>
          {/* (12 Dec 2026, night · user: issues are not shown inside a survey — they're on your dashboard; Report stays on the photo) */}
        </header>

        <section
          aria-label="About this survey and your prescriptions so far"
          className="flex flex-col gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
        >
          {desc ? (
            <button type="button" onClick={() => setDescOpen((o) => !o)} aria-expanded={descOpen} className="-mx-1 flex items-start gap-1.5 rounded-lg px-1 py-0.5 text-left hover:bg-sunken">
              <Icon name="info-circle" size="var(--fs-12, 12px)" className="mt-[4px] shrink-0 text-brand-text" />
              <span className={cx('min-w-0 flex-1 text-13 leading-[21px] text-body', !descOpen && 'line-clamp-2')}>{withProduct(desc, product)}</span>
              <Icon name={descOpen ? 'chevron-up' : 'chevron-down'} size="var(--fs-10, 10px)" className="mt-[6px] shrink-0 text-ds-muted" />
            </button>
          ) : null}
          <div className={cx('flex items-center justify-between gap-2', desc && 'border-t border-line pt-2')}>
            <span className="min-w-0 truncate text-13 font-medium leading-5 text-ds-secondary">
              {c.photos ? (
                <>
                  <span className="text-16 font-semibold tabular-nums text-heading">{c.photos}</span> prescription{c.photos === 1 ? '' : 's'}
                  <span aria-hidden="true" className="mx-1.5 text-ds-muted">
                    ·
                  </span>
                  <span className="font-semibold tabular-nums text-heading">{c.doctors}</span> doctor{c.doctors === 1 ? '' : 's'}
                </>
              ) : (
                <span className="text-14 font-semibold text-heading">No prescriptions yet</span>
              )}
            </span>
            {duePill}
          </div>
          {total ? (
            <>
              <div aria-hidden="true" className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-sunken">
                {bar.map(([k, bg]) => (
                  <span key={k} className={cx(bg, 'transition-[flex-grow] duration-500 ease-out')} style={{ flex: `${c[k]} 0 0` }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-12 leading-4 text-ds-secondary">
                {bar.map(([k, bg, word]) => (
                  <span key={k} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <i aria-hidden="true" className={cx('block size-2 rounded-full', bg)} />
                    <b className="font-semibold tabular-nums text-heading">{c[k]}</b> {word}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <span className="text-12 leading-[17px] text-ds-secondary">Each photo shows here as it moves: ready, sent, approved.</span>
          )}
          <HelpSheet
            open={Boolean(report || openTk)}
            onOpenChange={(o) => {
              if (!o) {
                setReport(null);
                setOpenTk(null);
              }
            }}
            api={api}
            campaign={campaign}
            campaignTitle={survey.title}
            start={openTk || 'new'}
            preset={openTk ? null : report}
            onReported={(t, p) => {
              if (p?.claim) for (const id of p.itemIds || [p.itemId]) patch(id, { claim: { ticket: t.name, status: 'open' } });
            }}
            onPhoto={
              survey.state === 'missed'
                ? null
                : (t) => {
                    /* not uploaded: from its chat straight to a new photo (tablet not on it: the photo is still here, to send anyway) */
                    setReport(null);
                    setOpenTk(null);
                    if (t.claim?.type !== 'notfound') setCamera({ redo: null, session: [] });
                  }
            }
          />
        </section>

        {/* 4 Dec 2026 · the List, like Settlement Approvals: the status tags, then the circles (All, a doctor or a day each).
            5 Dec 2026 · Cards too: the same circles and chips (the deck shows the ones picked), then List | Cards */}
        {!history && items.length
          ? (() => {
              const allNeed = inCat.filter((e) => e.cat === 'need' || e.cat === 'back').length;
              const allPhotos = inCat.reduce((t, e) => t + e.n, 0);
              const NODE = 'relative flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-[14px] border-b-[3px] px-1 pb-3 pt-1 transition-colors duration-150 hover:bg-surface';
              const NM = 'max-w-[92px] truncate text-center text-14 font-semibold leading-[1.2]';
              const ST = 'whitespace-nowrap text-center text-12 font-semibold leading-[1.2]';
              const BADGE =
                'absolute -right-1 -top-1 z-[5] grid h-[22px] min-w-[22px] place-items-center rounded-full bg-[#2563eb] px-1.5 text-12 font-bold tabular-nums text-white shadow-[0_0_0_2px_#fff]';
              const GICON = { doctor: 'user', day: 'calendar' };
              const pile = [lg === 'doctor' ? 'day' : 'doctor', lg];
              const pickAll = () => {
                keepPlace();
                setLd(null);
                setOpenRow(null);
              };
              return (
                <div className="flex flex-col gap-2.5">
                  {/* the status tags */}
                  <div role="tablist" aria-label="What is left" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {CATS.filter((x) => x.id === 'all' || catN(x.id)).map((x) => {
                      const on = lfOn === x.id;
                      return (
                        <button
                          key={x.id}
                          type="button"
                          role="tab"
                          aria-selected={on}
                          aria-label={`${x.label}, ${catN(x.id)}`}
                          onClick={() => {
                            keepPlace();
                            setLf(x.id);
                            setLd(null);
                            setOpenRow(null);
                          }}
                          className={cx(
                            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border pl-2 pr-2.5 transition-[background-color,border-color,color] duration-150',
                            on ? cx(x.on, 'text-white') : 'border-line-strong bg-surface text-ds-secondary hover:bg-sunken',
                          )}
                        >
                          <Icon name={x.icon} size="var(--fs-14, 14px)" className={on ? 'text-white' : x.ic} />
                          <b className="whitespace-nowrap text-13 font-semibold">{x.label}</b>
                          <span className={cx('grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-12 font-bold tabular-nums', on ? 'bg-white/25 text-white' : x.badge)}>{catN(x.id)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          : null}

      </div>

      <div className="flex flex-1 flex-col gap-3.5 px-4 pb-4 pt-3">
        {shownNote ? (
          <p role="status" className="m-0 flex items-center gap-2 rounded-lg bg-success-wash px-3 py-2 text-12 font-medium text-success">
            <Icon name="check-circle" size="sm" />
            {shownNote}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="m-0 flex items-start gap-2 rounded-lg bg-danger-wash px-3 py-2 text-12 text-danger-text">
            <Icon name="exclamation-circle" size="sm" className="mt-px shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}
        {survey.state === 'missed' ? (
          <p role="note" className="m-0 flex items-center gap-2 rounded-lg bg-sunken px-3 py-2 text-12 text-ds-secondary">
            <Icon name="lock" size="sm" className="shrink-0" />
            This survey has closed. What was sent is shown; new photos can’t be sent now.
          </p>
        ) : null}

        {history ? (
          /* ---- HISTORY (4 Dec 2026): back to To do, the tabs (All · Sent back · Waiting · Approved · Rejected, the ones
             with something in them), and each prescription once, as a compact card that opens right here ---- */
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setView('todo')}
                aria-label={`Back to To do, ${needN + readyN + readingItems.length} left`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-surface pl-2.5 pr-3 text-13 font-semibold text-heading transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.97]"
              >
                <Icon name="arrow-left" size="var(--fs-12, 12px)" />
                To do
                {needN + readyN + readingItems.length ? (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#d48806] px-1 text-11 font-bold tabular-nums text-on-brand">{needN + readyN + readingItems.length}</span>
                ) : null}
              </button>
              <span className="text-12 text-ds-muted">Newest first</span>
            </div>
            {hTabs.length > 1 ? (
              <div role="tablist" aria-label="History" className="ds-scroll-x -mx-1 flex gap-1.5 px-1 py-0.5">
                {hTabs.map((t) => {
                  const on = t.id === hOn;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => {
                        setHTab(t.id);
                        setOpenRow(null);
                      }}
                      className={cx(
                        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border pl-3 pr-1.5 text-13 font-semibold transition-colors duration-150',
                        on ? 'border-heading bg-heading text-on-brand' : 'border-line-strong bg-surface text-body hover:bg-sunken',
                      )}
                    >
                      {t.label}
                      <span
                        className={cx(
                          'grid h-5 min-w-5 place-items-center rounded-full px-1 text-11 font-bold tabular-nums',
                          on ? 'bg-white/20 text-on-brand' : t.hot ? 'bg-danger-wash text-danger-text' : 'bg-sunken text-ds-secondary',
                        )}
                      >
                        {t.n}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {hRows.length ? (
              <div role="tabpanel" aria-label={hTabs.find((t) => t.id === hOn)?.label} className="flex flex-col gap-2">
                {hRows}
              </div>
            ) : (
              <p className="py-8 text-center text-12 text-ds-muted">Nothing sent yet. Prescriptions you send show here, with who has them now.</p>
            )}
          </>
        ) : empty ? (
          /* ---- FIRST TIME: one button, Photo ---- */
          <FirstPhoto product={product} apOn={apOn} disabled={survey.state === 'missed'} onPhoto={() => setCamera({ redo: null, session: [] })} />
        ) : (
          /* ---- TO DO: All, a circle per photo, the photos by what is left to do ---- */
          <>
            {!items.length ? <FirstPhoto product={product} more apOn={apOn} disabled={survey.state === 'missed'} onPhoto={() => setCamera({ redo: null, session: [] })} /> : null}

            {items.length && look === 'cards' ? (
              /* ---- CARDS: the approval layout's deck, one photo at a time — the doctor mapped by the AI, or the
                 dropdown to choose one, right in the card. ✓ / swipe right: it's right. Later / swipe left: to the back. ---- */
              <div className="mx-auto flex w-full max-w-[440px] flex-col gap-2.5">
                <div className="flex h-[min(600px,calc(100dvh-150px))] min-h-[500px] flex-col pr-2">
                  <SwipeDeck
                    items={deckShown.map(toDeckCard)}
                    mediaBasis="basis-[48%]"
                    mediaLight
                    count={false}
                    docked
                    stamps={{ right: 'SENT', left: 'LATER', leftTone: 'neutral' }}
                    locked={Boolean(deckShownFront) && (deckShownFront.r ? true : deckShownFront.g ? deckShownFront.g.nf.length > 0 : rxState(deckShownFront.it) !== 'ready')}
                    onApprove={(id) => {
                      frontRef.current = null;
                      if (String(id).startsWith('doc:')) {
                        const g = docGroups.find((x) => x.id === id);
                        if (!g) return;
                        if (!g.nf.length) sendDoc(g.its);
                        else {
                          g.its.forEach((x) => patch(x.id, { later: Date.now() }));
                          say('That doctor needs you first. The card waits at the back of the deck.');
                        }
                        return;
                      }
                      const it = items.find((x) => x.id === id);
                      if (!it) return;
                      if (rxState(it) === 'ready') sendOne(it);
                      else {
                        patch(id, { later: Date.now() });
                        say(rxState(it) === 'reading' ? 'Still reading that one. It waits at the back of the deck.' : 'That one needs you first. It waits at the back of the deck.');
                      }
                    }}
                    onReject={(id) => {
                      frontRef.current = null;
                      if (String(id).startsWith('back:')) setBackLater((x) => ({ ...x, [String(id).slice(5)]: Date.now() }));
                      else if (String(id).startsWith('doc:')) (docGroups.find((x) => x.id === id)?.its || []).forEach((x) => patch(x.id, { later: Date.now() }));
                      else patch(id, { later: Date.now() });
                    }}
                    renderDetail={(id, mi) => {
                      if (String(id).startsWith('back:')) {
                        const r = back.find((x) => `back:${x.response}` === id);
                        const b = r?.returned || {};
                        return r ? (
                          <div className="flex flex-col gap-2.5">
                            <div className="rounded-xl border border-danger-border bg-danger-wash px-3 py-2">
                              <span className="flex items-center gap-1.5 text-12 font-bold text-danger-text">
                                <Icon name="comment" size="var(--fs-12, 12px)" />
                                Why it was sent back
                              </span>
                              <p className="m-0 mt-0.5 text-13 font-medium leading-5 text-[#7f1d1d]">{b.note ? `“${b.note}”` : 'No reason given.'}</p>
                            </div>
                            <span className="text-12 leading-[17px] text-ds-secondary">Upload again: the new photo replaces the one sent.</span>
                          </div>
                        ) : null;
                      }
                      if (String(id).startsWith('doc:')) {
                        const g = docGroups.find((x) => x.id === id);
                        if (!g) return null;
                        const n = g.its.length;
                        const k = (mi || 0) % n;
                        const cur = g.its[k];
                        return photoBody(cur, n > 1 ? `Photo ${k + 1} of ${n}${rxDate(cur) ? ` · ${rxDate(cur)}` : ''}` : '', n > 1);
                      }
                      const it = items.find((x) => x.id === id);
                      if (!it) return null;
                      const st = rxState(it);
                      if (st === 'reading' || st === 'error') return card(it, false, true);
                      return photoBody(it);
                    }}
                    actions={({ approve, reject, canDecide, item }) => {
                      /* the approval cards' pair: two round buttons of the same kind, a word under each.
                         Left: Later (to the back of the deck). Right: ✓ — It's right (green), Send anyway (amber,
                         asks first) or, until a doctor is chosen, a grey ✓ that waits. */
                      const backR = item && String(item.id).startsWith('back:') ? back.find((x) => `back:${x.response}` === item.id) : null;
                      const g = item && String(item.id).startsWith('doc:') ? docGroups.find((x) => x.id === item.id) : null;
                      const it = item && !backR && !g ? items.find((x) => x.id === item.id) : null;
                      const st = it ? rxState(it) : '';
                      const nf = st === 'notfound' && Boolean(it?.doctor);
                      const main = backR
                        ? { label: 'Upload again', on: () => redoRow(backR), tone: 'text-danger-text', word: 'text-danger-text', icon: 'camera' }
                        : g
                          ? g.nf.length
                            ? {
                                label: 'Send anyway',
                                on: () => {
                                  setNfDoc(g.doctor.name);
                                  setNfId(g.nf[0].id);
                                },
                                tone: 'text-[#d48806]',
                                word: 'text-pending-text',
                              }
                            : { label: g.its.length > 1 ? `Send ${g.its.length}` : 'Send', on: approve, tone: 'text-success', word: 'text-success' }
                          : st === 'dup'
                            ? { label: 'Remove', on: () => removeIds([it.id]), tone: 'text-danger-text', word: 'text-danger-text', icon: 'trash' }
                          : st === 'ready'
                            ? { label: 'Send', on: approve, tone: 'text-success', word: 'text-success' }
                            : nf
                              ? { label: 'Send anyway', on: () => setNfId(it.id), tone: 'text-[#d48806]', word: 'text-pending-text' }
                              : { label: st === 'reading' ? 'Reading…' : st === 'error' ? 'Try again first' : 'Choose the doctor', on: null, tone: 'text-ds-muted', word: 'text-ds-muted' };
                      const round =
                        'pointer-events-auto grid size-12 place-items-center rounded-full border border-line bg-surface shadow-pop transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none';
                      return (
                        <div className="pointer-events-none flex items-start justify-center gap-14">
                          <span className="flex w-20 flex-col items-center gap-1">
                            <button type="button" aria-label="Later: to the back of the deck" disabled={!canDecide} onClick={reject} className={cx(round, 'text-heading')}>
                              <Icon name="forward" size="var(--fs-16, 16px)" />
                            </button>
                            <span className="text-11 font-semibold text-ds-secondary">Later</span>
                          </span>
                          <span className="flex w-20 flex-col items-center gap-1">
                            <button
                              type="button"
                              aria-label={main.label}
                              disabled={!canDecide || !main.on}
                              onClick={main.on || undefined}
                              className={cx(round, 'text-[24px] font-extrabold leading-none', main.tone)}
                            >
                              {main.icon ? <Icon name={main.icon} size="var(--fs-18, 18px)" /> : '✓'}
                            </button>
                            <span className={cx('whitespace-nowrap text-11 font-semibold', main.word)}>{main.label}</span>
                          </span>
                        </div>
                      );
                    }}
                    empty={
                      readyN
                        ? { title: 'All checked', text: `${readyN} ready to send.${apOn ? ' Your manager approves them next.' : ''}`, action: { label: `Send ${readyN} ready`, onClick: () => setSendAsk(true) } }
                        : {
                            title: 'All sent',
                            text: apOn ? 'Your manager approves them next. History shows where each one is.' : 'History shows each one sent.',
                            action: { label: 'Add photos', onClick: () => setCamera({ redo: null, session: [] }) },
                          }
                    }
                  />
                </div>
                {sendBarOf('pr-2')}
              </div>
            ) : picked ? (
              <div className="min-h-[70dvh]">{card(picked, true)}</div>
            ) : (
              <>
                {/* the List's bar, as the Approvals' approve bar: where things are (tap: what needs you), Add photos, Send N (asks first) — it stays in view at the bottom while the list scrolls */}
                <div role="tabpanel" aria-label="Prescriptions" className="flex flex-col gap-2">
                  {listShown.length ? listShown : <p className="py-8 text-center text-12 text-ds-muted">Nothing here.</p>}
                </div>
                {sendBarOf()}
              </>
            )}
          </>
        )}
      </div>

      <div style={{ height: navOver }} aria-hidden="true" />

      <PeekCards
        open={peekIdx >= 0}
        frame={rootRef}
        originOf={(id) => rootRef.current?.querySelector(`[data-peek="${CSS.escape(id)}"]`) || null}
        entries={peekEntries}
        index={peekIdx}
        onIndex={(i) => {
          if (!peekEntries[i]) return;
          setPeek(peekEntries[i].id);
          setHeroBig(null);
        }}
        onClose={closePeek}
        title={peekTitle}
        hero={peekHero}
        body={peekBody}
        bar={peekBar}
        tools={peekTools}
        full={Boolean(heroBig) && peekEntries[peekIdx]?.id === heroBig}
        onUnfull={() => setHeroBig(null)}
        onPhotoStep={(id, to) => setPeekMi((m) => ({ ...m, [id]: to }))}
      />
      <RxCamera
        open={Boolean(camera)}
        shots={camShots}
        onShot={addShot}
        onRemove={(id) => removeIds([id])}
        onClose={() => setCamera(null)}
        onDone={() => {
          setCamera(null);
          setView('todo');
          setSel('all');
          setLook('list');
        }}
      />
      {/* 4 Dec 2026 · Send asks first: who gets sent (each doctor, how many), what stays here, then Send N */}
      <Sheet.Root open={sendAsk} onOpenChange={(o) => !o && setSendAsk(false)}>
        <Sheet.Popup surface="app">
          <Sheet.Header>
            <div className="flex min-w-0 flex-col gap-0.5">
              <Sheet.Title>
                Send {readyN} prescription{readyN === 1 ? '' : 's'}
              </Sheet.Title>
              <Sheet.Description>
                {groups.length} doctor{groups.length === 1 ? '' : 's'}
                {apOn ? ' · your manager checks them next' : ''}
              </Sheet.Description>
            </div>
            <Sheet.Close />
          </Sheet.Header>
          <Sheet.Body>
            <div className="flex flex-col gap-1.5 pb-2">
              {groups.map((g) => {
                const anyway = g.items.filter((x) => x.anyway && rxFound(x) !== true).length;
                return (
                  <div key={g.doctor} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2">
                    <span className={cx('grid size-9 shrink-0 place-items-center rounded-full text-12 font-bold text-white', toneOf(g.doctor))}>{rxInitials(g.label)}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-14 font-semibold leading-5 text-heading">{g.label}</b>
                      <span className="block text-12 leading-4 text-ds-secondary">
                        {g.items.length} prescription{g.items.length === 1 ? '' : 's'}
                        {anyway ? ` · ${anyway} sent anyway` : ''}
                      </span>
                    </span>
                    <Icon name="check-circle" size="var(--fs-16, 16px)" className="shrink-0 text-approved-text" />
                  </div>
                );
              })}
              {needN ? (
                <p className="m-0 mt-1 flex items-center gap-1.5 rounded-lg bg-warning-wash px-3 py-2 text-12 font-medium text-pending-text">
                  <Icon name="flag" size="var(--fs-12, 12px)" className="shrink-0" />
                  {needN} more need you first. They stay here until they are fixed.
                </p>
              ) : null}
            </div>
          </Sheet.Body>
          <Sheet.Footer>
            <div className="flex gap-2">
              <button type="button" onClick={() => setSendAsk(false)} className="h-12 flex-none rounded-[14px] px-5 text-[15px] font-semibold text-brand-text transition-colors hover:bg-brand-tint">
                Not now
              </button>
              <button
                type="button"
                disabled={!readyN || sending}
                onClick={async () => {
                  setSendAsk(false);
                  await send();
                }}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-[14px] bg-brand-fill text-[16px] font-bold text-on-brand shadow-[0_8px_20px_-10px_rgba(9,88,217,0.9)] transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:bg-sunken disabled:text-ds-muted disabled:shadow-none"
              >
                <Icon name="send" size="var(--fs-16, 16px)" />
                Send {readyN}
              </button>
            </div>
          </Sheet.Footer>
        </Sheet.Popup>
      </Sheet.Root>
      <NotFoundSheet
        it={nfItem}
        thumb={nfItem ? thumbs[nfItem.id] : null}
        rx={rx}
        onClose={() => {
          setNfId(null);
          setNfDoc(null);
        }}
        onRetake={() => nfItem && retake(nfItem)}
        onAnyway={() => {
          if (nfDoc) {
            const its = items
              .filter((x) => x.doctor?.name === nfDoc && !x.ok && !x.sending && ['ready', 'notfound'].includes(rxState(x)))
              .map((x) => (rxState(x) === 'notfound' ? { ...x, anyway: 1 } : x));
            its.forEach((x) => x.anyway && patch(x.id, { anyway: 1 }));
            if (its.length) sendDoc(its);
          } else if (nfItem) {
            patch(nfItem.id, { anyway: 1 });
            if (nfItem.doctor) sendOne({ ...nfItem, anyway: 1 });
          }
          setNfId(null);
          setNfDoc(null);
        }}
      />
    </div>
  );
}

export default RxScreen;
