'use client';

import { useRef } from 'react';
import { Icon, cx } from '@/design-system';
import { ZoomPane } from './swipe/ZoomPane';

/* 8 Dec 2026 · THE CARD'S PHOTO, AS THE REP'S CARD HAS IT — for every Blinkit card (the survey approval, the Approval
 * Layout): tap the photo and it GROWS to (almost) the whole card — the cards beside it step aside (PeekCards `full`)
 * — and it can be zoomed (pinch, double tap, the + / − buttons) and moved; a swipe goes to the next photo; a tap
 * shrinks it back (a double tap is the zoom's, never a shrink; a zoomed photo never shrinks on a tap). Several photos:
 * a dot each (tap one). With no photo: `fallback` (initials, a skeleton).
 *
 *   photos    [{ id, src, alt, dot: 'ok' | 'bad' | undefined, label }]
 *   index     the photo shown (PeekCards' onPhotoStep moves it on a swipe)
 *   grown     true while it fills the card
 *   onGrow    (true | false)
 *   onIndex   (i) a dot tapped */
/* 11 Dec 2026 (the user): a card with no file looks like every other card in the row -- the same top (light) where the
 * photo would be, saying there is none, and taking the room a short card leaves (PeekCards grows [data-peek-photo]).
 * Never a shorter card (it broke the row of cards) and never a blank one.
 *   big  the photo's own size (a bill card, where a file is expected); else a band that only fills the room left */
export function PeekNoFile({ label = 'No attachment', big = false }) {
  return (
    <div data-peek-photo="" className={cx('grid place-items-center border-b border-line bg-sunken px-14', big ? 'h-[calc(var(--peek-h,700px)*0.46)] min-h-[220px]' : 'min-h-14')}>
      {big ? (
        <span className="flex flex-col items-center gap-2 text-ds-muted">
          <span className="grid size-14 place-items-center rounded-2xl bg-surface shadow-[0_1px_4px_rgba(16,24,40,0.08)]">
            <Icon name="paperclip" size="var(--fs-20, 20px)" />
          </span>
          <span className="text-13 font-semibold">{label}</span>
        </span>
      ) : (
        <span className="flex items-center gap-2 text-13 font-semibold text-ds-muted">
          <Icon name="paperclip" size="var(--fs-14, 14px)" />
          {label}
        </span>
      )}
    </div>
  );
}

export function PeekPhoto({ photos = [], index = 0, grown = false, onGrow, onIndex, fallback = null }) {
  const tapRef = useRef({ prev: 0, last: 0, timer: 0 });
  const n = photos.length;
  const k = n ? ((index % n) + n) % n : 0;
  const src = photos[k]?.src;
  const big = grown && Boolean(src);
  const SMOOTH = 'duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]';
  const tap = (ev) => {
    if (!src) return;
    if (!big) {
      onGrow(true);
      return;
    }
    const h = tapRef.current;
    clearTimeout(h.timer);
    if (h.last - h.prev < 320) return; /* the second tap of a double tap: that was a zoom */
    const mine = h.last;
    const el = ev.currentTarget;
    h.timer = window.setTimeout(() => {
      if (tapRef.current.last !== mine) return;
      if (el?.querySelector?.('[style*="touch-action: none"]')) return; /* zoomed in: a tap never shrinks it */
      onGrow(false);
    }, 330);
  };
  return (
    <div
      data-peek-photo=""
      onPointerUpCapture={() => {
        const h = tapRef.current;
        h.prev = h.last;
        h.last = Date.now();
      }}
      onClick={tap}
      className={cx(
        'relative w-full overflow-hidden bg-[#111317] transition-[height]',
        SMOOTH,
        big ? 'h-[max(320px,calc(var(--peek-h,700px)-172px))] cursor-zoom-out' : cx('h-[calc(var(--peek-h,700px)*0.46)] min-h-[220px]', src && 'cursor-zoom-in'),
      )}
    >
      {n ? (
        /* the zoom is always there (nothing is swapped); small, it lets taps through and hides its buttons */
        <div
          className={cx(
            'absolute inset-0 transition-[padding,opacity] group-data-[scrolled=true]/peek:opacity-30',
            SMOOTH,
            big ? cx('px-1 pt-[52px]', n > 1 ? 'pb-8' : 'pb-2') : 'pointer-events-none p-0',
            '[&_[data-zoom-controls]]:transition-opacity [&_[data-zoom-controls]]:duration-300',
            big ? '[&_[data-zoom-controls]]:opacity-100' : '[&_[data-zoom-controls]]:opacity-0',
          )}
        >
          {/* the photos side by side: a swipe on it moves to the next one; the one shown can be zoomed */}
          <div data-peek-strip="" data-n={n} data-k={k} className="flex h-full will-change-transform" style={{ transform: `translate3d(${-k * 100}%, 0, 0)`, transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' }}>
            {photos.map((p, i) => {
              const pic = p.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.src} alt={p.alt || `Photo ${i + 1} of ${n}`} draggable={false} className={cx('absolute inset-0 size-full select-none object-contain transition-[filter]', SMOOTH, big ? 'drop-shadow-[0_18px_40px_rgba(0,0,0,0.55)]' : '')} />
              ) : (
                <span className="absolute inset-0 grid place-items-center text-12 text-white/70">Loading the photo…</span>
              );
              return (
                <div key={p.id || i} className="relative h-full w-full shrink-0" aria-hidden={i !== k}>
                  {p.src && i === k ? (
                    <ZoomPane resetKey={`${p.src}:${big ? 1 : 0}`} small>
                      {pic}
                    </ZoomPane>
                  ) : (
                    pic
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        fallback
      )}
      {/* what the photo is (a bill, the clinic front), until it grows */}
      {n && photos[k]?.label ? (
        <span className={cx('pointer-events-none absolute left-3 top-14 rounded-full bg-black/55 px-2.5 py-1 text-11 font-semibold text-white transition-opacity', SMOOTH, big ? 'opacity-0' : 'opacity-100')}>{photos[k].label}</span>
      ) : null}
      {/* a quiet sign it can be tapped (no words), gone once it has grown */}
      {src ? (
        <span
          aria-hidden="true"
          className={cx('pointer-events-none absolute bottom-3.5 right-3 grid size-7 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,transform] group-data-[scrolled=true]/peek:opacity-0', SMOOTH, big ? 'scale-75 opacity-0' : 'scale-100 opacity-100')}
        >
          <Icon name="search-plus" size="var(--fs-12, 12px)" />
        </span>
      ) : null}
      {/* several photos: a dot each (tap one); a prescription's dot says found (green) / not found (red) */}
      {n > 1 ? (
        <span className={cx('absolute inset-x-0 flex justify-center gap-0.5 transition-[bottom,opacity] group-data-[scrolled=true]/peek:opacity-0', SMOOTH, big ? 'bottom-2' : 'bottom-3')}>
          {photos.map((p, i) => (
            <button
              key={p.id || i}
              type="button"
              aria-label={`Photo ${i + 1} of ${n}`}
              aria-current={i === k}
              onClick={(ev) => {
                ev.stopPropagation();
                onIndex?.(i);
              }}
              className="grid size-6 place-items-center"
            >
              <span
                className={cx(
                  'block h-2 rounded-full border border-white/90 shadow-sm transition-[width,background-color] duration-300',
                  p.dot === 'ok' ? 'bg-success' : p.dot === 'bad' ? 'bg-danger' : i === k ? 'bg-white' : 'bg-white/60',
                  i === k ? 'w-5' : 'w-2',
                )}
              />
            </button>
          ))}
        </span>
      ) : null}
    </div>
  );
}
