'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, cx } from '@/design-system';

/* 3 Dec 2026 · THE CAMERA FOR MANY PRESCRIPTIONS (the canvas's "Rep 2").
 *
 *   ✕  Prescription N  ⚡          the camera stays open: one tap is one prescription
 *   [ the viewfinder ]           "Fit one prescription in the frame", corner marks
 *   N taken  [thumb ✕] …         each photo taken, ✕ takes it off
 *   Gallery   ( ◯ )   [▣ N] Done photos already on the phone · take the photo · finish
 *
 * Each photo goes to the screen the moment it is taken (`onShot(file)` → its id): the screen uploads it and the AI
 * starts reading while the rep keeps taking photos. Where the browser can't keep a camera open (no camera access, an
 * old phone, permission refused), the shutter opens the phone's own camera, one photo at a time. */

const MAX_SIDE = 2000;

function shotOf(video) {
  return new Promise((resolve) => {
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 960;
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    c.toBlob(
      (b) => resolve(b ? new File([b], `prescription-${Date.now()}.jpg`, { type: 'image/jpeg' }) : null),
      'image/jpeg',
      0.88,
    );
  });
}

export function RxCamera({ open, shots = [], onShot, onRemove, onDone, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeRef = useRef(null);
  const galleryRef = useRef(null);
  const [live, setLive] = useState(false);
  const [problem, setProblem] = useState('');
  const [torch, setTorch] = useState(null); /* null: no torch on this camera */
  const [flash, setFlash] = useState(false);
  const [busy, setBusy] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    let gone = false;
    setProblem('');
    (async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setProblem('This phone can’t keep the camera open here. Each tap opens your phone’s camera.');
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (gone) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        const v = videoRef.current;
        if (v) {
          v.srcObject = s;
          await v.play().catch(() => {});
        }
        const track = s.getVideoTracks()[0];
        const caps = typeof track?.getCapabilities === 'function' ? track.getCapabilities() : {};
        setTorch(caps && caps.torch ? false : null);
        setLive(true);
      } catch {
        setProblem('The camera couldn’t open here (no permission, or another app is using it). Each tap opens your phone’s camera instead.');
      }
    })();
    return () => {
      gone = true;
      stop();
    };
  }, [open, stop]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !flash }] });
      setFlash((x) => !x);
    } catch {
      setTorch(null);
    }
  };

  const shoot = async () => {
    if (!live) {
      nativeRef.current?.click();
      return;
    }
    if (busy || !videoRef.current) return;
    setBusy(true);
    try {
      const f = await shotOf(videoRef.current);
      if (f) onShot?.(f);
    } finally {
      setBusy(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;
  const n = shots.length;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Camera for prescriptions" className="fixed inset-0 z-[1000] flex flex-col bg-[#0b0b0b] text-white">
      <div className="flex h-14 shrink-0 items-center justify-between px-2">
        <button type="button" onClick={onClose} aria-label="Close the camera" className="grid size-11 place-items-center rounded-full text-white hover:bg-white/10">
          <Icon name="times" size="var(--fs-20, 20px)" />
        </button>
        <b className="text-16 font-medium">Prescription {n + 1}</b>
        {torch !== null ? (
          <button type="button" onClick={toggleTorch} aria-label="Flash" aria-pressed={flash} className={cx('grid size-11 place-items-center rounded-full', flash ? 'bg-white text-[#0b0b0b]' : 'text-white hover:bg-white/10')}>
            <Icon name="bolt" size="var(--fs-18, 18px)" />
          </button>
        ) : (
          <span className="size-11" aria-hidden="true" />
        )}
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#262626]">
        <video ref={videoRef} playsInline muted className={cx('absolute inset-0 size-full object-cover', live ? '' : 'hidden')} />
        <span className="absolute left-1/2 top-3.5 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1.5 text-13">Fit one prescription in the frame</span>
        {!live ? (
          <div className="z-10 flex max-w-[18rem] flex-col items-center gap-3 px-6 text-center">
            <Icon name="camera" size="var(--fs-28, 28px)" className="text-white/80" />
            <p className="text-13 leading-5 text-white/85">{problem || 'Opening the camera…'}</p>
          </div>
        ) : null}
        {['left-12 top-[4.6rem] border-l-4 border-t-4 rounded-tl-md', 'right-12 top-[4.6rem] border-r-4 border-t-4 rounded-tr-md', 'bottom-10 left-12 border-b-4 border-l-4 rounded-bl-md', 'bottom-10 right-12 border-b-4 border-r-4 rounded-br-md'].map((c) => (
          <span key={c} aria-hidden="true" className={cx('pointer-events-none absolute z-10 size-[34px] border-white', c)} />
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 px-3.5 pb-1 pt-3">
        <span className="min-w-[52px] text-13 text-[#d9d9d9]">{n} taken</span>
        <div className="flex gap-2 overflow-x-auto py-2.5 [scrollbar-width:none]">
          {shots.map((s, i) => (
            <span key={s.id} className="relative h-[60px] w-[46px] shrink-0 overflow-visible rounded-md border-2 border-white bg-[#fffdf6]">
              {s.src ? <img src={s.src} alt={`Photo ${i + 1}`} className="size-full rounded-[4px] object-cover" /> : null}
              <button
                type="button"
                aria-label={`Remove photo ${i + 1}`}
                onClick={() => onRemove?.(s.id)}
                className="absolute -right-[9px] -top-[9px] grid size-[22px] place-items-center rounded-full border-2 border-[#0b0b0b] bg-white p-0 text-[#0b0b0b]"
              >
                <Icon name="times" size="var(--fs-10, 10px)" />
              </button>
            </span>
          ))}
        </div>
      </div>

      <div className="grid h-[150px] shrink-0 grid-cols-3 items-center justify-items-center pb-3">
        <button type="button" onClick={() => galleryRef.current?.click()} className="flex flex-col items-center gap-1.5 text-13 text-white">
          <span className="grid size-[52px] place-items-center rounded-full bg-white/15">
            <Icon name="image" size="var(--fs-20, 20px)" />
          </span>
          Gallery
        </button>
        <button type="button" onClick={shoot} aria-label="Take the photo" disabled={busy} className="size-20 rounded-full border-4 border-white p-[5px] disabled:opacity-60">
          <span className="block size-full rounded-full bg-white" />
        </button>
        <button type="button" onClick={onDone} aria-label={n ? `Done: read ${n} photo${n === 1 ? '' : 's'}` : 'Done'} className="flex flex-col items-center gap-1.5 text-13 font-medium text-white">
          <span className="relative grid size-[52px] place-items-center rounded-[14px] bg-brand-fill">
            <Icon name="images" size="var(--fs-20, 20px)" />
            {n ? <span className="absolute -right-[7px] -top-[7px] grid h-[22px] min-w-[22px] place-items-center rounded-full bg-white px-[5px] text-12 font-bold text-brand-text">{n}</span> : null}
          </span>
          Done
        </button>
      </div>

      <input
        ref={nativeRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onShot?.(f);
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const list = [...(e.target.files ?? [])].slice(0, 30);
          e.target.value = '';
          list.forEach((f) => onShot?.(f));
        }}
      />
    </div>,
    document.body,
  );
}

export default RxCamera;
