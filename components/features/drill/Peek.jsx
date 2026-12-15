/* Peek -- a card's details (15 Dec 2026, the user): a sheet from the bottom on
   a phone, a centred popup from 768px. A tinted head (the card's status
   colour), the details scrolling in between, and an action at the foot
   (open that level's page).

   <Peek open onClose kicker="HQ" title="HQ-Trichy" tint="#b42318"
     pills={<Status s={s} />} action={{ label: 'Open HQ page', onClick }}>
     …details…
   </Peek>

   Built like the app's other peeks (ProductPeek): the body scrolls inside
   Drawer.Content, never the Popup (the Popup is touch-action:none on a phone). */

import { useEffect, useId, useRef, useState } from 'react';
import { Drawer } from '@/design-system';
import ui from './Peek.module.css';

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return wide;
}

/* '#b42318' -> 'rgba(180,35,24,a)' */
const tintOf = (hex, a) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(hex || ''));
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : null;
};

export function Peek({ open, onClose, kicker, title, pills, tint, action, children }) {
  const wide = useWide();
  const titleId = useId();
  const panelRef = useRef(null);
  const bg = tintOf(tint, 0.1) || '#eef3ff';
  return (
    <Drawer.Root open={!!open} onOpenChange={(next) => { if (!next) onClose?.(); }} side={wide ? 'center' : 'bottom'} backName="drill-peek">
      <Drawer.Portal>
        <Drawer.Backdrop className={ui.backdrop} />
        <Drawer.Viewport>
          <Drawer.Popup ref={panelRef} aria-labelledby={titleId} initialFocus={panelRef} className={ui.popup}>
            <div aria-hidden="true" className={ui.grab} style={{ background: bg }}>
              <Drawer.Handle className={ui.handle} />
            </div>
            <div className={ui.head} style={{ background: `linear-gradient(180deg, ${bg}, #fff)` }}>
              {kicker && <span className={ui.kicker} style={tint ? { color: tint } : undefined}>{kicker}</span>}
              <Drawer.Title render={<h2 id={titleId} className={ui.title} />}>{title}</Drawer.Title>
              {pills && <div className={ui.pills}>{pills}</div>}
              <button type="button" onClick={onClose} aria-label="Close" className={ui.x}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
            <Drawer.Content className={ui.body}>{open ? children : null}</Drawer.Content>
            {action && (
              <div className={ui.foot}>
                <button type="button" className={ui.cta} onClick={() => { onClose?.(); action.onClick(); }}>
                  {action.label}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </button>
              </div>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
