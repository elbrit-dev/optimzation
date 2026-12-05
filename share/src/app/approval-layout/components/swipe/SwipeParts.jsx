'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Icon, SegmentedControl, Sheet, cx } from '@/design-system';
import { QMap } from '../questions/QuestionViews';
import { ZoomPane } from './ZoomPane';
import { LiveMap } from './LiveMap';
import { ReasonPicker } from '../ReasonPicker';
import L from '../look.module.css';

/* The SWIPE parts (the approval-layout artifact's second tab): the list slot of the approval layout swapped for a deck
   of cards — swipe right to approve, left to reject (a reason first). Layout only: a screen passes its items in,
   already shaped, and gets each decision back.

   A SWIPE ITEM:
     {
       id,
       type:   { label, icon, color },        e.g. { label: 'Prescription survey', icon: '℞', color: '#2563eb' }
       title, subtitle,                       who it is about · where, by whom, when
       score:  { value, low },                the AI's score (optional); low draws it red
       checks: [{ ok, text }],                what the AI compared, as ticks and crosses
       media:  [{ id, kind: 'photo' | 'map', label, src, alt, map }],   the photo and map answers
       questionCount,                         for "All N questions"
     } */

/* ✓ / ✕ — what the AI compared */
export function AIChecks({ checks = [] }) {
  if (!checks.length) return null;
  return (
    <ul aria-label="AI checks" className="flex flex-col gap-1">
      {checks.map((c, i) => (
        <li key={i} className={cx('flex items-start gap-2 text-12 leading-snug', c.ok ? 'text-ds-secondary' : 'font-semibold text-danger-text')}>
          <span
            aria-hidden="true"
            className={cx('mt-px grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-extrabold', c.ok ? 'bg-success-wash text-success' : 'bg-danger-wash text-danger-text')}
          >
            {c.ok ? '✓' : '✕'}
          </span>
          <span className="min-w-0">
            <span className="sr-only">{c.ok ? 'Passed: ' : 'Failed: '}</span>
            {c.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* Every photo and map answer of one item. Zoom in place (+ / − on the side, pinch, double tap); ‹ › at the bottom
   go between the photos and the map. `index` is the screen's (local). */
/* 4 Dec 2026 · light: a light well with the photo lifted on a soft shadow, small zoom buttons, no label chip (the
   prescriptions). With more than one photo it is story style: a bar per photo on top that fills as you go; tap the
   left / right side or swipe the photo (it follows the finger, the next one slides in from that side, a short swipe
   springs back). A swipe on the photos moves the photos, not the card; zoomed in, a drag looks around instead. */
export function PhotoStrip({ media = [], index = 0, onIndex, score = null, light = false, navTop = false, className }) {
  const n = media.length;
  const k = n ? ((index % n) + n) % n : 0;
  const m = media[k];
  const stories = light && n > 1 && Boolean(onIndex);
  const slide = useRef(null);
  const sw = useRef(null);
  const swiped = useRef(false);
  const dir = useRef(0);
  const anim = useRef({ key: null, cls: '' });
  const mk = m?.id ?? k;
  if (anim.current.key !== mk) anim.current = { key: mk, cls: anim.current.key === null ? '' : dir.current > 0 ? L.phNext : dir.current < 0 ? L.phPrev : '' };
  const place = (x, ease) => {
    const el = slide.current;
    if (!el) return;
    el.style.transition = ease ? 'transform .26s cubic-bezier(.2,.8,.2,1)' : 'none';
    el.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  };
  /* the photo shown changed: the one dragged aside goes, the new one slides in (before the screen paints) */
  useLayoutEffect(() => {
    place(0, false);
  }, [mk]);
  const go = (d) => {
    dir.current = d;
    onIndex?.((k + d + n) % n);
  };
  const swDown = (e) => {
    if (!stories || e.button > 0) return;
    e.stopPropagation();
    sw.current = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, lx: e.clientX, lt: performance.now(), v: 0 };
    swiped.current = false;
  };
  const swMove = (e) => {
    const g = sw.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'x') e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (g.axis !== 'x') return;
    swiped.current = true;
    const now = performance.now();
    g.v = (e.clientX - g.lx) / Math.max(1, now - g.lt);
    g.lx = e.clientX;
    g.lt = now;
    place(dx, false);
  };
  const swUp = (e) => {
    const g = sw.current;
    sw.current = null;
    if (!g || g.axis !== 'x') return;
    const dx = e.clientX - g.x;
    const w = slide.current?.offsetWidth || 300;
    const flick = Math.abs(g.v) > 0.45 && Math.abs(dx) > 24 && Math.sign(g.v) === Math.sign(dx);
    if (Math.abs(dx) > w * 0.22 || flick) go(dx < 0 ? 1 : -1);
    else place(0, true);
  };
  const nav = cx('pointer-events-auto grid place-items-center rounded-full font-bold leading-none', light ? 'size-6 text-14 text-heading hover:bg-sunken' : 'size-7 text-16 text-white hover:bg-white/15');
  return (
    <div
      className={cx('relative h-full w-full overflow-hidden', light ? 'bg-sunken' : 'bg-[#111]', stories && 'touch-pan-y', className)}
      onPointerDown={stories ? swDown : undefined}
      onPointerMove={stories ? swMove : undefined}
      onPointerUp={stories ? swUp : undefined}
      onPointerCancel={stories ? swUp : undefined}
      onClickCapture={
        stories
          ? (e) => {
              if (swiped.current) {
                swiped.current = false;
                e.stopPropagation();
                e.preventDefault();
              }
            }
          : undefined
      }
    >
      {m && m.ownZoom ? (
        /* a live map brings its own zoom and moving (LiveMap) */
        <div key={m.id ?? k} className="absolute inset-0">{m.node}</div>
      ) : m && m.kind === 'map' && m.point ? (
        <div key={m.id ?? k} className="absolute inset-0">
          <LiveMap load={m.load} point={m.point} label={m.map?.place || m.label || ''} />
        </div>
      ) : (
      <div ref={slide} className="absolute inset-0 will-change-transform">
      <ZoomPane resetKey={m?.id ?? k} small={light || navTop} controls={navTop ? 'top' : 'right'}>
        {m ? (
          m.node ? (
            <div className="absolute inset-0">{m.node}</div>
          ) : m.kind === 'map' ? (
            <QMap {...(m.map || {})} className="absolute inset-0 h-full rounded-none" />
          ) : m.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={mk} src={m.src} alt={m.alt || m.label || 'Photo'} className={cx('absolute inset-0 size-full object-contain', light && 'p-2 drop-shadow-[0_2px_6px_rgba(16,24,40,0.18)]', light && anim.current.cls)} draggable={false} />
          ) : (
            <span key={mk} className={cx('absolute inset-0 grid place-items-center text-12', light ? 'text-ds-muted' : 'text-white/70', light && anim.current.cls)}>{m.label || 'Photo'}</span>
          )
        ) : (
          <span className={cx('absolute inset-0 grid place-items-center text-12', light ? 'text-ds-muted' : 'text-white/70')}>No photo</span>
        )}
      </ZoomPane>
      </div>
      )}
      {m && !light ? (
        <span className="pointer-events-none absolute left-2.5 top-2.5 z-[2] rounded-full bg-black/55 px-2 py-0.5 text-11 font-bold text-white">
          {m.label || (m.kind === 'map' ? 'Map' : 'Photo')}
        </span>
      ) : null}
      {score ? (
        <span className={cx('pointer-events-none absolute right-2.5 top-2.5 z-[2] rounded-full px-2 py-0.5 text-12 font-bold', score.low ? 'bg-danger-wash text-danger-text' : 'bg-success-wash text-success')}>
          AI {score.value}%
        </span>
      ) : null}
      {/* story style: a bar per photo on top, filled up to the one shown */}
      {light && n > 1 ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-3 top-2 z-[3] flex gap-1">
          {media.map((x, i) => (
            <span key={x.id ?? i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-heading/15">
              <span className={cx('block h-full origin-left rounded-full bg-heading/80 transition-transform duration-300 ease-out motion-reduce:transition-none', i <= k ? 'scale-x-100' : 'scale-x-0')} />
            </span>
          ))}
        </div>
      ) : null}
      {stories ? (
        <>
          <button type="button" aria-label="The photo before" onClick={() => go(-1)} className="absolute inset-y-0 left-0 z-[1] w-1/4 cursor-w-resize" />
          <button type="button" aria-label="The next photo" onClick={() => go(1)} className="absolute inset-y-0 right-0 z-[1] w-1/4 cursor-e-resize" />
        </>
      ) : null}
      {n > 1 && onIndex ? (
        <div className={cx('pointer-events-none absolute z-[3] flex items-center gap-0.5 rounded-full px-0.5 backdrop-blur', navTop ? 'right-2.5 top-5' : 'bottom-2 left-2.5', light ? 'bg-surface/90 shadow-[0_1px_4px_rgba(16,24,40,0.18)]' : 'bg-black/55')}>
          <button type="button" aria-label="Previous photo" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(-1)} className={nav}>
            ‹
          </button>
          <span className={cx('px-0.5 text-11 font-semibold tabular-nums', light ? 'text-heading' : 'text-white')}>
            {k + 1}/{n}
          </span>
          <button type="button" aria-label="Next photo" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(1)} className={nav}>
            ›
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* 4 Dec 2026 · THE COVER CARD (a profile card, as a dating app's, in the app's own light look): the whole photo
   first, in the space above the words (zoom it: + / −, pinch, double tap); under it, one block of words on the white
   card, its top fading softly into the photo's edge: who, what, the checks of the photo on screen. Scroll and the
   block slides up over the photo with everything else (the AI note, where it is, what the AI read of that photo).
   One card, no second view; ⌃ by the name does that scroll in one tap, ⌄ brings the photo back. `lift`: the card is
   being edited — the words rise halfway (the photo's ‹ › stays in reach); the card keeps this look. */
const FOOT = 88; // the ✕ ✎ ✓ under the words
const LAP = 34; // how far the words' soft top sits over the photo's lower edge
/* 4 Dec 2026 · one light look for every photo, as the rest of the app: the words on the white card; the small grey
   text a shade darker so it reads easily */
const GLASS_LIGHT = {
  '--color-ds-muted': 'var(--ds-text-secondary)',
  '--color-ds-secondary': 'var(--ds-text-body)',
};
function CoverCard({ item, front, dx, mediaIndex, onMediaIndex, detail, stamps, lift = false }) {
  const t = item.type || {};
  const pull = Math.min(1, Math.abs(dx) / 110);
  const box = useRef(null);
  const head = useRef(null);
  const [ph, setPh] = useState(null); // the photo's height: what the words leave
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const fit = () => {
      const h = box.current?.clientHeight || 0;
      const w = head.current?.offsetHeight || 0;
      if (h) setPh(Math.round(Math.min(h * 0.74, Math.max(h * 0.56, h - w - FOOT + LAP))));
    };
    fit();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    if (head.current) ro.observe(head.current);
    return () => ro.disconnect();
  }, []);
  const lifted = (ph || 0) - 12;
  useEffect(() => {
    /* editing: the words rise halfway, so the top of the photo (and its ‹ ›, to edit the next one) stays in sight */
    if (lift && box.current && ph) box.current.scrollTo({ top: Math.round(ph * 0.5), behavior: 'smooth' });
  }, [lift, ph]);
  const onScroll = (e) => {
    const y = e.currentTarget.scrollTop;
    if (up !== y > 24) setUp(y > 24);
  };
  const toggle = (e) => {
    e.stopPropagation();
    box.current?.scrollTo({ top: up ? 0 : lifted, behavior: 'smooth' });
  };
  const photoH = ph == null ? '60%' : ph;
  /* the checks of the photo on screen (a prescription's own: product, doctor, date), else the item's */
  const nMedia = Math.max(1, (item.media || []).length);
  const checks = item.mediaChecks?.[((mediaIndex % nMedia) + nMedia) % nMedia] || item.checks;
  return (
    <article aria-label={item.title} className={cx('absolute inset-0 overflow-hidden rounded-[22px] bg-surface shadow-pop', !front && 'pointer-events-none opacity-80')}>
      {/* the words up over the photo: its zoom buttons step aside (they'd show through the words) */}
      <div className={cx('absolute inset-x-0 top-0', up && '[&_[data-zoom-controls]]:invisible')} style={{ height: photoH }}>
        <PhotoStrip media={item.media} index={mediaIndex} onIndex={front ? onMediaIndex : null} score={item.score} light navTop />
      </div>
      {front && item.overlay ? <div className="pointer-events-none absolute inset-x-0 top-0 z-[2] [&>*]:pointer-events-auto" style={{ height: photoH }}>{typeof item.overlay === 'function' ? item.overlay(mediaIndex) : item.overlay}</div> : null}
      {front ? (
        <>
          <span aria-hidden="true" style={{ opacity: dx ? (dx > 0 ? pull : 0) : 'var(--sw-r, 0)' }} className="pointer-events-none absolute left-4 top-10 z-[6] -rotate-[14deg] rounded-lg border-4 border-success bg-surface/85 px-3 py-0.5 text-24 font-black tracking-wider text-success">
            {stamps.right}
          </span>
          <span aria-hidden="true" style={{ opacity: dx ? (dx < 0 ? pull : 0) : 'var(--sw-l, 0)' }} className={cx('pointer-events-none absolute right-4 top-10 z-[6] rotate-[14deg] rounded-lg border-4 bg-surface/85 px-3 py-0.5 text-24 font-black tracking-wider', stamps.leftTone === 'neutral' ? 'border-heading text-heading' : 'border-danger-text text-danger-text')}>
            {stamps.left}
          </span>
        </>
      ) : null}
      {/* the sheet: one scroll; the room above it lets the photo (and its zoom) through */}
      <div
        ref={box}
        onScroll={front ? onScroll : undefined}
        className={cx('pointer-events-none absolute inset-0 z-[3] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', front ? 'touch-pan-y overflow-y-auto overscroll-contain' : 'overflow-hidden')}
      >
        <div aria-hidden="true" style={{ height: ph == null ? '58%' : ph - LAP }} />
        <div className="pointer-events-auto relative isolate flex min-h-full flex-col" style={GLASS_LIGHT}>
          {/* one block of words on the card's own solid colour (the photo's), a short soft fade at its top so it meets the
              photo without a hard line; scrolled up, it slides over the photo as one piece */}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-surface [mask-image:linear-gradient(to_bottom,transparent,#000_40px)]" />
          <div ref={head} className="flex flex-col gap-1.5 px-3.5" style={{ paddingTop: LAP + 6 }}>
            {t.label ? (
              <span className="text-12 font-bold" style={t.color ? { color: t.color } : undefined}>
                {t.icon ? `${t.icon} ` : ''}
                {t.label}
              </span>
            ) : null}
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 text-[20px] font-bold leading-[24px] text-heading">{item.title}</h3>
              {item.amount ? <b className="shrink-0 text-18 font-bold tabular-nums text-heading">{item.amount}</b> : null}
              {front && detail ? (
                <button
                  type="button"
                  aria-label={up ? 'Back to the photo' : 'More about this'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={toggle}
                  className="-mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-line bg-sunken text-heading transition-colors hover:bg-line-subtle"
                >
                  <Icon name={up ? 'chevron-down' : 'chevron-up'} size="var(--fs-12, 12px)" />
                </button>
              ) : null}
            </div>
            {item.subtitle ? <p className="text-13 text-ds-secondary">{item.subtitle}</p> : null}
            {lift ? null : <AIChecks checks={checks} />}
          </div>
          {front && detail ? <div className="mx-3.5 mt-3 border-t border-line-subtle pb-[100px] pt-3">{detail}</div> : <div className="pb-[100px]" />}
        </div>
      </div>
    </article>
  );
}

/* 4 Dec 2026 · THE HERO CARD — an answer with no photo, scrolled as a photo card is: on top, where a photo would be, who
   and what (their initials in their colour, the name big, the survey, the rep and when, the AI's checks); the answers
   right under it. Scroll and the answers slide up over the top and hide it, and a slim line with the name stays above
   them, so the card is still named. One scroll, nothing inside it scrolls on its own. ⌃ / ⌄ does it in one tap. */
const HERO_TONES = ['#a3520b', '#0e7490', '#92400e', '#c2410c', '#1d4ed8', '#0f766e', '#6d28d9', '#be123c'];
const heroTone = (k) => {
  let h = 0;
  for (const ch of String(k || '')) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return HERO_TONES[h % HERO_TONES.length];
};
/* the first and last word's first letters ("Ganga Pharma Agencies" → GA), as the survey's circles show them */
const heroInitials = (t) => {
  const w = String(t || '').replace(/^dr\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[w.length - 1][0]).toUpperCase();
};
/* 4 Dec 2026 · answering a survey (the rep's own cards) uses the same card: `progress` { done, total } draws a ring of
   how much is answered around the initials and a thin bar under the slim line; `facts` are small chips (the code, the
   town, the speciality); `toneKey` keeps one colour per doctor. All optional — an approval card has none of them. */
function HeroRing({ done, total, tone }) {
  const r = 33;
  const c = 2 * Math.PI * r;
  const f = total ? Math.min(1, done / total) : 0;
  return (
    <svg aria-hidden="true" viewBox="0 0 72 72" className="pointer-events-none absolute -inset-2 size-[72px] -rotate-90">
      <circle cx="36" cy="36" r={r} fill="none" stroke="var(--color-line, #e4e7ec)" strokeWidth="3" />
      <circle cx="36" cy="36" r={r} fill="none" stroke={f >= 1 ? 'var(--color-success, #12b76a)' : tone} strokeWidth="3" strokeLinecap="round" strokeOpacity={f > 0 ? 1 : 0} strokeDasharray={`${c * f} ${c}`} className="transition-[stroke-dasharray] duration-500 ease-out motion-reduce:transition-none" />
    </svg>
  );
}
function HeroCard({ item, front, dx, detail, stamps, lift = false }) {
  const t = item.type || {};
  const pull = Math.min(1, Math.abs(dx) / 110);
  const box = useRef(null);
  const hero = useRef(null);
  const [hh, setHh] = useState(null); // the top's height
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const fit = () => setHh(hero.current?.offsetHeight || null);
    fit();
    if (typeof ResizeObserver !== 'function' || !hero.current) return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(hero.current);
    return () => ro.disconnect();
  }, []);
  const lifted = Math.max(0, (hh || 0) - 18);
  useEffect(() => {
    /* editing: the answers come up over the top, so the inputs are in reach */
    if (lift && box.current && hh) box.current.scrollTo({ top: lifted, behavior: 'smooth' });
  }, [lift, hh, lifted]);
  const onScroll = (e) => {
    const y = e.currentTarget.scrollTop;
    if (up !== y > 24) setUp(y > 24);
  };
  const toggle = (e) => {
    e.stopPropagation();
    box.current?.scrollTo({ top: up ? 0 : lifted, behavior: 'smooth' });
  };
  const tone = heroTone(item.toneKey || item.title);
  const pr = item.progress && item.progress.total ? item.progress : null;
  const prDone = pr ? Math.min(pr.done, pr.total) : 0;
  return (
    <article aria-label={item.title} className={cx('absolute inset-0 overflow-hidden rounded-[22px] bg-surface shadow-pop', !front && 'pointer-events-none opacity-80')}>
      <div
        ref={hero}
        className={cx('absolute inset-x-0 top-0 flex flex-col items-center gap-1.5 px-5 pb-9 pt-6 text-center transition-opacity duration-300', up && 'opacity-40')}
        style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${tone} 13%, var(--surface-card)), var(--surface-card))` }}
      >
        <span className="relative grid size-14 place-items-center rounded-full text-18 font-extrabold text-white shadow-[0_4px_14px_rgba(16,24,40,0.18)]" style={{ background: tone }}>
          {heroInitials(item.title)}
          {pr ? <HeroRing done={prDone} total={pr.total} tone={tone} /> : null}
        </span>
        {t.label ? (
          <span className="mt-1 text-12 font-bold" style={t.color ? { color: t.color } : undefined}>
            {t.icon ? `${t.icon} ` : ''}
            {t.label}
          </span>
        ) : null}
        <h3 className="text-[22px] font-extrabold leading-[26px] text-heading">{item.title}</h3>
        {item.subtitle ? <p className="text-13 text-ds-secondary">{item.subtitle}</p> : null}
        {(item.facts || []).length ? (
          <span className="mt-0.5 flex flex-wrap justify-center gap-1.5">
            {item.facts.map((f) => (
              <span key={f} className="rounded-full border border-line bg-surface/80 px-2.5 py-0.5 text-12 font-medium text-ds-secondary">
                {f}
              </span>
            ))}
          </span>
        ) : null}
        {pr ? (
          <span className={cx('mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-12 font-bold tabular-nums', prDone >= pr.total ? 'bg-success-wash text-success' : 'bg-surface text-heading shadow-[0_1px_3px_rgba(16,24,40,0.08)]')}>
            {prDone >= pr.total ? <Icon name="check" size="var(--fs-10, 10px)" /> : null}
            {prDone >= pr.total ? 'All answered · ready to send' : `${prDone} of ${pr.total} answered`}
          </span>
        ) : null}
        {item.score ? (
          <span className={cx('rounded-full px-2 py-0.5 text-12 font-bold', item.score.low ? 'bg-danger-wash text-danger-text' : 'bg-success-wash text-success')}>AI {item.score.value}%</span>
        ) : null}
        {(item.checks || []).length ? (
          <div className="mt-1 text-left">
            <AIChecks checks={item.checks} />
          </div>
        ) : null}
      </div>
      {front ? (
        <>
          <span aria-hidden="true" style={{ opacity: dx ? (dx > 0 ? pull : 0) : 'var(--sw-r, 0)' }} className="pointer-events-none absolute left-4 top-6 z-[6] -rotate-[14deg] rounded-lg border-4 border-success bg-surface/85 px-3 py-0.5 text-24 font-black tracking-wider text-success">
            {stamps.right}
          </span>
          <span aria-hidden="true" style={{ opacity: dx ? (dx < 0 ? pull : 0) : 'var(--sw-l, 0)' }} className={cx('pointer-events-none absolute right-4 top-6 z-[6] rotate-[14deg] rounded-lg border-4 bg-surface/85 px-3 py-0.5 text-24 font-black tracking-wider', stamps.leftTone === 'neutral' ? 'border-heading text-heading' : 'border-danger-text text-danger-text')}>
            {stamps.left}
          </span>
        </>
      ) : null}
      <div
        ref={box}
        /* the top has nothing to tap: the whole card scrolls, the top too (a photo card leaves its photo to zoom) */
        onScroll={front ? onScroll : undefined}
        className={cx('absolute inset-0 z-[3] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', front ? 'touch-pan-y overflow-y-auto overscroll-contain' : 'pointer-events-none overflow-hidden')}
      >
        <div aria-hidden="true" style={{ height: hh == null ? '40%' : hh - 22 }} />
        <div className="pointer-events-auto relative isolate flex min-h-full flex-col">
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-surface [mask-image:linear-gradient(to_bottom,transparent,#000_22px)]" />
          {/* the slim line that names the card once the answers cover its top */}
          <div className="sticky top-0 z-10 flex h-11 items-center gap-2 px-3.5">
            <span aria-hidden="true" className={cx('absolute inset-0 -z-10 border-b border-line-subtle bg-surface transition-opacity duration-200', up ? 'opacity-100' : 'opacity-0')} />
            <span className={cx('flex min-w-0 flex-1 items-center gap-2 transition-opacity duration-200', up ? 'opacity-100' : 'opacity-0')} aria-hidden={!up}>
              <span className="grid size-6 shrink-0 place-items-center rounded-full text-10 font-bold text-white" style={{ background: tone }}>
                {heroInitials(item.title)}
              </span>
              <span className="min-w-0 truncate text-13 font-semibold text-heading">
                {item.title}
                {pr ? null : t.label ? <span className="font-normal text-ds-muted"> · {t.label}</span> : null}
              </span>
              {pr ? (
                <span className={cx('ml-auto shrink-0 text-12 font-bold tabular-nums', prDone >= pr.total ? 'text-success' : 'text-ds-secondary')}>
                  {prDone}/{pr.total}
                </span>
              ) : null}
            </span>
            {pr ? (
              <span aria-hidden="true" className={cx('absolute inset-x-0 bottom-0 h-0.5 bg-line-subtle transition-opacity duration-200', up ? 'opacity-100' : 'opacity-0')}>
                <span className="block h-full transition-[width] duration-500 ease-out" style={{ width: `${(prDone / pr.total) * 100}%`, background: prDone >= pr.total ? 'var(--color-success, #12b76a)' : tone }} />
              </span>
            ) : null}
            {front && detail ? (
              <button
                type="button"
                aria-label={up ? 'Back to the top' : item.detailLabel || 'Show the answers'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={toggle}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface text-heading transition-colors hover:bg-sunken"
              >
                <Icon name={up ? 'chevron-down' : 'chevron-up'} size="var(--fs-12, 12px)" />
              </button>
            ) : null}
          </div>
          {front && detail ? <div className="px-3.5 pb-[100px]">{detail}</div> : <div className="pb-[100px]" />}
        </div>
      </div>
      {/* the buttons at the bottom sit on a soft fade, not on top of the text */}
      {front && detail ? <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-24 bg-gradient-to-t from-surface from-40% to-transparent" /> : null}
    </article>
  );
}

/* One item as a card: its evidence on top (PhotoStrip), what it is, the AI checks and — scrolling inside the card —
   all its details (`detail`: what the AI read, every fact, a survey's answers). While dragged (dx) the APPROVE /
   REJECT stamp fades in. Room at the bottom for the floating ✕ ✓. */
/* 3 Dec 2026 · mediaBasis: how much of the card the photo takes (a class, default 46%) — the prescriptions deck gives
   the photo a little less so the doctor field stays clear of the floating buttons */
/* 4 Dec 2026 · stamps: the words on the card as it leaves (right / left); the prescriptions deck says SENT / LATER */
/* 4 Dec 2026 · mediaLight: the light photo well (PhotoStrip light); item.overlay: buttons over the photo (Retake, Remove);
   item.aside: one control beside the title (the doctor's Change). Both on the front card only. */
const STAMPS = { right: 'APPROVE', left: 'REJECT', leftTone: 'danger' };
/* 4 Dec 2026 · room: space at the bottom for the ✕ ✓ floating over the card; off when they sit in the card's own
   footer (docked): nothing scrolls under them,
   then the details scroll to the card's edge, a short fade shows there is more, and the page scrolls on at the end */
export function SwipeCard({ item, front = true, dx = 0, mediaIndex = 0, onMediaIndex, detail = null, mediaBasis = 'basis-[46%]', stamps = STAMPS, mediaLight = false, room = true, cover = false, lift = false }) {
  const t = item.type || {};
  const pull = Math.min(1, Math.abs(dx) / 110);
  /* 4 Dec 2026 · COVER: the photo is the card and the words are on it (see CoverCard) */
  if (cover && (item.media || []).length) return <CoverCard item={item} front={front} dx={dx} mediaIndex={mediaIndex} onMediaIndex={onMediaIndex} detail={detail} stamps={stamps} lift={lift} />;
  /* 4 Dec 2026 · no photo: the same scroll, its top being who and what (see HeroCard) */
  if (cover && !item.bare) return <HeroCard item={item} front={front} dx={dx} detail={detail} stamps={stamps} lift={lift} />;
  return (
    <article
      aria-label={item.title}
      className={cx('absolute inset-0 flex flex-col overflow-hidden rounded-[22px] bg-surface shadow-pop', !front && 'pointer-events-none opacity-80')}
    >
      {/* no photo or map answers: a slim band (the score, the stamps) instead of an empty photo area */}
      {/* 4 Dec 2026 · item.bare: no photo area at all (a survey's doctor card: its questions are the card) */}
      {item.bare ? null : (
      <div className={cx('relative shrink-0', (item.media || []).length ? mediaBasis : 'h-0')}>
        {(item.media || []).length ? (
          <PhotoStrip media={item.media} index={mediaIndex} onIndex={front ? onMediaIndex : null} score={item.score} light={mediaLight} />
        ) : null}
        {front && item.overlay ? <div className="absolute inset-0 z-[2] [&>*]:pointer-events-auto pointer-events-none">{typeof item.overlay === 'function' ? item.overlay(mediaIndex) : item.overlay}</div> : null}
        {front ? (
          <>
            <span aria-hidden="true" style={{ opacity: dx ? (dx > 0 ? pull : 0) : 'var(--sw-r, 0)' }} className="pointer-events-none absolute left-4 top-3 z-[3] -rotate-[14deg] rounded-lg border-4 border-success px-3 py-0.5 text-24 font-black tracking-wider text-success">
              {stamps.right}
            </span>
            <span aria-hidden="true" style={{ opacity: dx ? (dx < 0 ? pull : 0) : 'var(--sw-l, 0)' }} className={cx('pointer-events-none absolute right-4 top-3 z-[3] rotate-[14deg] rounded-lg border-4 px-3 py-0.5 text-24 font-black tracking-wider', stamps.leftTone === 'neutral' ? 'border-heading text-heading' : 'border-danger-text text-danger-text')}>
              {stamps.left}
            </span>
          </>
        ) : null}
      </div>
      )}
      <div className={cx('flex min-h-0 flex-1 flex-col gap-1.5 px-3.5', (item.media || []).length || item.bare ? 'pt-3' : 'pt-4', front ? (room ? 'touch-pan-y overflow-y-auto overscroll-contain pb-24' : 'touch-pan-y overflow-y-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden') : 'overflow-hidden pb-3')}>
        {t.label || (item.score && !(item.media || []).length) ? (
          <span className="flex items-center justify-between gap-2">
            <span className="text-12 font-bold" style={t.color ? { color: t.color } : undefined}>
              {t.icon ? `${t.icon} ` : ''}
              {t.label}
            </span>
            {item.score && !(item.media || []).length ? (
              <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-12 font-bold', item.score.low ? 'bg-danger-wash text-danger-text' : 'bg-success-wash text-success')}>AI {item.score.value}%</span>
            ) : null}
          </span>
        ) : null}
        <div className={cx('flex justify-between gap-2', front && item.aside ? 'items-center' : 'items-start')}>
          <h3 className="min-w-0 text-18 font-bold leading-tight text-heading">{item.title}</h3>
          {item.amount ? <b className="shrink-0 text-18 font-bold tabular-nums text-heading">{item.amount}</b> : null}
          {front && item.aside ? <div className="shrink-0">{item.aside}</div> : null}
        </div>
        {item.subtitle ? <p className="text-13 text-ds-secondary">{item.subtitle}</p> : null}
        <AIChecks checks={item.checks} />
        {front && detail ? <div className="mt-2 border-t border-line-subtle pt-3">{detail}</div> : null}
        {front && !room ? <div aria-hidden="true" className="pointer-events-none sticky bottom-0 -mx-3.5 -mb-3 mt-auto h-5 shrink-0 bg-gradient-to-t from-surface to-transparent" /> : null}
      </div>
      {/* docked: the card's footer, where the deck's buttons sit (inside the card, under the details) */}
      {!room ? <div aria-hidden="true" className="h-[74px] shrink-0" /> : null}
    </article>
  );
}

/* ✕ and ✓ — the same decisions as the swipe, floating over the bottom of the card (Undo is in the toast) */
/* 2 Dec 2026 · onEdit: an Edit button between ✕ and ✓ — Edit and approve for the front card (when it can be edited) */
export function SwipeActions({ onReject, onApprove, onEdit = null, saved = false, canDecide = true, className }) {
  const round = 'pointer-events-auto grid size-14 place-items-center rounded-full border border-line bg-surface shadow-pop transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-35';
  return (
    <div className={cx('pointer-events-none flex items-center justify-center', onEdit ? 'gap-8' : 'gap-16', className)}>
      <button type="button" aria-label="Reject" disabled={!canDecide} onClick={onReject} className={cx(round, 'text-24 font-extrabold text-danger-text')}>
        ✕
      </button>
      {onEdit ? (
        <button type="button" aria-label={saved ? 'Edit (changes saved for later)' : 'Edit'} disabled={!canDecide} onClick={onEdit} className={cx(round, 'relative size-12 text-brand-text')}>
          <Icon name="pencil" />
          {saved ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 size-2.5 rounded-full border-2 border-surface bg-brand-fill" /> : null}
        </button>
      ) : null}
      <button type="button" aria-label="Approve" disabled={!canDecide} onClick={onApprove} className={cx(round, 'text-28 font-extrabold text-success')}>
        ✓
      </button>
    </div>
  );
}

/* 3 Dec 2026 · while editing: two small round buttons, no words. ← back (nothing kept), ✓ approve with the changes.
   The same pair on a card and in the sheet. */
/* 4 Dec 2026 · onSave: a small bookmark between them — keep the changes on this phone for later, nothing approved */
export function EditActions({ onBack, onApprove, onSave = null, className }) {
  const round = 'pointer-events-auto grid size-12 place-items-center rounded-full border shadow-pop transition-transform active:scale-95';
  return (
    <div className={cx('pointer-events-none flex items-center justify-center', onSave ? 'gap-6' : 'gap-10', className)}>
      <button type="button" aria-label="Back" onClick={onBack} className={cx(round, 'border-line bg-surface text-heading')}>
        <Icon name="arrow-left" />
      </button>
      {onSave ? (
        <button type="button" aria-label="Save the changes for later" title="Save for later" onClick={onSave} className={cx(round, 'size-10 border-line bg-surface text-brand-text')}>
          <Icon name="bookmark" size="var(--fs-14, 14px)" />
        </button>
      ) : null}
      <button type="button" aria-label="Approve with your changes" onClick={onApprove} className={cx(round, 'border-success bg-success text-24 font-extrabold text-white')}>
        ✓
      </button>
    </div>
  );
}

/* Above the deck: which card of how many, and what has been done — ✓ approved, ✕ rejected, ⚑ flagged still to do.
   After a decision the line becomes the Undo toast (`toast`) for a few seconds. */
export function DeckStats({ at = 0, total = 0, approved = 0, rejected = 0, flagged = 0, toast = null }) {
  /* the same height with or without the toast, so the deck never jumps under a finger */
  if (toast) return <div className="flex min-h-12 flex-col justify-center">{toast}</div>;
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-12 tabular-nums">
      <span className="font-semibold text-heading">{total ? `${Math.min(at + 1, total)} of ${total}` : 'Nothing to swipe'}</span>
      <span className="flex items-center gap-3 font-semibold">
        <span className="text-success">✓ {approved} approved</span>
        <span className="text-danger-text">✕ {rejected} rejected</span>
        {flagged ? <span className="text-warning-text">⚑ {flagged} AI flagged</span> : null}
      </span>
    </div>
  );
}

/* Cards to swipe, or a plain list to jump to one */
export function ViewSwitch({ value = 'cards', onChange, hint }) {
  return (
    /* 2 Dec 2026 · the switch on the right, its hint on the left */
    <div className="flex items-center justify-between gap-2">
      <small className="min-w-0 text-left text-12 text-ds-muted">{hint ?? (value === 'cards' ? 'Swipe right to approve, left to reject' : 'Tap one to open its card')}</small>
      <SegmentedControl
        ariaLabel="View"
        value={value}
        onChange={onChange}
        items={[
          { id: 'list', label: 'List', icon: 'pi pi-list' },
          { id: 'cards', label: 'Cards', icon: 'pi pi-clone' },
        ]}
      />
    </div>
  );
}

/* Fills the list slot: one card at a time with the next one behind. Drag the front card right to approve (it flies
   out), left to reject (it comes back and the screen asks why). Arrow keys do the same; a short tap stays a tap
   (photos, "All questions"). Empty: "All caught up". */
const SWIPE_AT = 100;
const FLY_MS = 320;
const BACK_MS = 420;

/* 2 Dec 2026 · THE DECK, SMOOTH: the card follows the finger without re-drawing (its transform is set straight on
   it, once a frame), the next card grows into place under it, a quick flick counts even if short, a short drag
   springs back. ✓ and ✕ fly the card off the same way a swipe does (`actions` can be a function given
   { approve, reject, canDecide }). After ✕ the parent asks why (`holding` while it does); "Keep it" brings the card
   back with a spring. Sideways moves on the card's scrolling details reach the deck too (touch-action pan-y). */
/* 3 Dec 2026 · `locked`: the front card is being edited in place, so it doesn't swipe (typing, scrolling the inputs)
   and the arrow keys stay in the inputs; ✓ still flies it off. */
/* 4 Dec 2026 · mediaLight (see SwipeCard) and count: the "N more" tab on the deck's side (off where the screen shows the count) */
/* 4 Dec 2026 · docked: the buttons inside the card, in its own footer — the details end above them, so nothing is under
   a fade (the prescriptions deck) */
export function SwipeDeck({ items = [], onApprove, onReject, renderDetail, actions = null, empty = null, holding, locked = false, mediaBasis, stamps, mediaLight = false, count = true, docked = false, cover = false, lift = null, className }) {
  const front = items[0] || null;
  const next = items[1] || null;
  const [mi, setMi] = useState(0);
  const [busy, setBusy] = useState(false);
  const card = useRef(null);
  const nextCard = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false);
  const dxRef = useRef(0);
  const raf = useRef(0);
  const flown = useRef(null); // { dir, id } while the front card is off the deck
  const timer = useRef(0);

  const paint = (dx, how = 'none') => {
    dxRef.current = dx;
    const el = card.current;
    if (!el) return;
    const t = how === 'fly' ? `transform ${FLY_MS}ms cubic-bezier(.2,.7,.3,1), opacity ${FLY_MS}ms ease-in` : how === 'back' ? `transform ${BACK_MS}ms cubic-bezier(.34,1.56,.64,1)` : 'none';
    el.style.transition = t;
    el.style.transform = `translate3d(${dx}px, ${-Math.min(24, Math.abs(dx) * 0.04)}px, 0) rotate(${dx / 20}deg)`;
    el.style.opacity = how === 'fly' ? '0' : '1';
    const p = Math.min(1, Math.abs(dx) / 110);
    el.style.setProperty('--sw-r', String(dx > 0 ? p : 0));
    el.style.setProperty('--sw-l', String(dx < 0 ? p : 0));
    const n = nextCard.current;
    if (n) {
      const q = Math.min(1, Math.abs(dx) / ((el.offsetWidth || 360) * 0.6));
      n.style.transition = how === 'none' ? 'none' : `transform ${how === 'fly' ? FLY_MS : BACK_MS}ms cubic-bezier(.2,.8,.2,1)`;
      n.style.transform = `scale(${0.96 + 0.04 * q})`;
    }
  };

  /* a new front card: on the deck, untouched */
  useEffect(() => {
    flown.current = null;
    setBusy(false);
    setMi(0);
    dxRef.current = 0;
    const n = nextCard.current;
    if (n) {
      n.style.transition = 'none';
      n.style.transform = 'scale(.96)';
    }
  }, [front?.id]);
  useEffect(() => () => {
    clearTimeout(timer.current);
    cancelAnimationFrame(raf.current);
  }, []);

  /* "Keep it" (the parent stopped asking why, the card is still here): back onto the deck with a spring */
  const wasHolding = useRef(Boolean(holding));
  useEffect(() => {
    const was = wasHolding.current;
    wasHolding.current = Boolean(holding);
    if (was && !holding && flown.current && front && flown.current.id === front.id) {
      flown.current = null;
      setBusy(false);
      paint(0, 'back');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding]);

  const decide = (dir) => {
    if (!front || flown.current) return;
    const id = front.id;
    flown.current = { dir, id };
    setBusy(true);
    paint(dir * ((card.current?.offsetWidth || 360) * 1.5), 'fly');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (dir > 0) onApprove?.(id);
      else {
        onReject?.(id);
        /* no one asks why here (no `holding`): the card comes straight back */
        if (holding === undefined) {
          flown.current = null;
          setBusy(false);
          paint(0, 'back');
        }
      }
    }, FLY_MS - 60);
  };

  const down = (e) => {
    if (!front || flown.current || e.button > 0 || locked) return;
    const now = performance.now();
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, lastX: e.clientX, lastT: now, v: 0 };
    moved.current = false;
  };
  /* sideways moves drag the card; up-and-down ones scroll its details */
  const move = (e) => {
    const g = drag.current;
    if (!g) return;
    const d = e.clientX - g.x;
    const v = e.clientY - g.y;
    if (!g.axis && (Math.abs(d) > 6 || Math.abs(v) > 6)) g.axis = Math.abs(d) > Math.abs(v) ? 'x' : 'y';
    if (g.axis !== 'x') return;
    if (!moved.current) {
      moved.current = true;
      e.currentTarget.setPointerCapture?.(g.id);
    }
    const now = performance.now();
    g.v = (e.clientX - g.lastX) / Math.max(1, now - g.lastT);
    g.lastX = e.clientX;
    g.lastT = now;
    dxRef.current = d;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => paint(d));
  };
  const up = () => {
    const g = drag.current;
    if (!g) return;
    drag.current = null;
    if (g.axis !== 'x') return;
    cancelAnimationFrame(raf.current);
    const dx = dxRef.current;
    const flick = Math.abs(g.v) > 0.55 && Math.abs(dx) > 30 && Math.sign(g.v) === Math.sign(dx);
    if (Math.abs(dx) >= SWIPE_AT || flick) decide(dx > 0 ? 1 : -1);
    else paint(0, 'back');
  };

  const actionsNode = typeof actions === 'function' ? actions({ approve: () => decide(1), reject: () => decide(-1), canDecide: Boolean(front) && !busy, item: front }) : actions;

  return (
    <div
      className={cx('relative min-h-0 flex-1', className)}
      tabIndex={front ? 0 : -1}
      aria-label={front ? `${front.title}. Right arrow approves, left arrow rejects.` : 'Nothing left'}
      onKeyDown={(e) => {
        if (locked) return;
        if (e.key === 'ArrowRight') decide(1);
        if (e.key === 'ArrowLeft') decide(-1);
      }}
    >
      {front ? (
        <>
          {items.length > 2 ? <div aria-hidden="true" className="absolute inset-y-6 -right-3 left-6 rounded-[22px] border border-line bg-surface shadow-pop" /> : null}
          {next ? (
            <div ref={nextCard} aria-hidden="true" className="absolute inset-y-3 -right-1.5 left-3 origin-bottom will-change-transform" style={{ transform: 'scale(.96)' }}>
              <SwipeCard key={next.id} item={next} front={false} mediaBasis={mediaBasis} stamps={stamps} mediaLight={mediaLight} room={!docked} cover={cover} />
            </div>
          ) : null}
          <div
            key={front.id}
            ref={card}
            className={cx('absolute inset-0 touch-pan-y will-change-transform', !locked && 'select-none', L.deckIn)}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onClickCapture={(e) => {
              if (moved.current) {
                e.stopPropagation();
                e.preventDefault();
                moved.current = false;
              }
            }}
          >
            <SwipeCard item={front} mediaIndex={mi} onMediaIndex={setMi} detail={renderDetail ? renderDetail(front.id, mi) : null} mediaBasis={mediaBasis} stamps={stamps} mediaLight={mediaLight} room={!docked} cover={cover} lift={lift == null ? locked : lift} />
          </div>
          {/* how many are left, on the side of the deck */}
          {count && items.length > 1 ? (
            <span className={cx('pointer-events-none absolute -right-2 z-[5] rounded-l-full', cover ? 'top-14' : 'top-[49%]', ' bg-heading py-1 pl-3 pr-2.5 text-12 font-bold text-on-brand shadow-pop tabular-nums')}>
              {items.length - 1} more
            </span>
          ) : null}
          {/* the floating ✕ ✓, on a soft fade so the details under them stay readable */}
          {actionsNode && docked ? <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] flex h-[74px] flex-col justify-center">{actionsNode}</div> : null}
          {/* a cover card: no fade under the ✕ ✓ (they carry their own white), so the photo and the words' tint show there */}
          {actionsNode && !docked ? (
            <div className={cx('pointer-events-none absolute inset-x-0 bottom-0 z-[4] rounded-b-[22px] bg-gradient-to-t to-transparent pb-4 pt-10', cover && (front.media || []).length ? 'from-transparent' : 'from-surface via-surface/85')}>{actionsNode}</div>
          ) : null}
        </>
      ) : (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div className={cx('flex flex-col items-center gap-1.5', L.deckIn)}>
            <h3 className="text-20 font-bold text-heading">{empty?.title ?? 'All caught up'}</h3>
            {empty?.text ? <p className="text-14 text-ds-secondary">{empty.text}</p> : null}
            {empty?.action ? (
              <Button type="primary" size="lg" className="mt-2" onClick={empty.action.onClick}>
                {empty.action.label}
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

/* Reject is final and needs a reason. The reasons come from the item (data/reasons.js), in groups: From the AI ·
   A question is wrong · General. A tap on a reason rejects; Keep it closes. */
export function ReasonSheet({ open, title: titleIn, note, groups = [], onPick, onClose, keepLabel = 'Keep it' }) {
  const [v, setV] = useState(null);
  useEffect(() => {
    if (open) setV(null);
  }, [open]);
  return (
    <Sheet.Root open={Boolean(open)} onOpenChange={(o) => (o ? null : onClose?.())}>
      <Sheet.Popup surface="app">
        <Sheet.Header>
          <Sheet.Title>{titleIn || 'Why reject?'}</Sheet.Title>
          <Sheet.Description>{note ?? 'Rejecting is final and not sent back. They see the reason.'}</Sheet.Description>
          <Sheet.Close />
        </Sheet.Header>
        <Sheet.Body>
          <ReasonPicker
            groups={groups}
            value={v}
            onChange={(r) => {
              setV(r);
              onPick?.(r.text, r.question ? { question: r.question } : undefined);
            }}
          />
        </Sheet.Body>
        <Sheet.Footer>
          <Button type="default" size="lg" block onClick={onClose}>
            {keepLabel}
          </Button>
        </Sheet.Footer>
      </Sheet.Popup>
    </Sheet.Root>
  );
}
