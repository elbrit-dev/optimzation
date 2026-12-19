/* RxOrbit on the home page (19 Dec 2026, user: "not a circle, like the
   survey bar"): the widget row's shape (Settle / Surveys) -- 12px caps over a
   60px white card filled as far as the team has got. RBM and above only:
   anyone the API says { allowed: false } to gets nothing. Opens /rxorbit. */

import { useEffect, useState } from 'react';
import Router from 'next/router';
import { Icon, cx } from '@/design-system';
import { nos, rxCall } from './data';

const last = new Map();
const EVERY = 5 * 60e3;

export default function RxWidget({ token, pad = '16px', className }) {
  const [m, setM] = useState(() => last.get(token) ?? null);
  useEffect(() => {
    if (!token) return undefined;
    let on = true;
    const load = () => rxCall({ only: 'total' }, { token })
      .then((r) => { last.set(token, r); if (on) setM(r); })
      .catch((e) => console.warn('[RxOrbit] widget', e));
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, EVERY);
    return () => { on = false; clearInterval(id); };
  }, [token]);

  if (!m || m.allowed === false || !Array.isArray(m.total)) return null;
  const [doctors, , , done] = m.total.map((n) => Number(n) || 0);
  if (!doctors) return null;
  const left = Math.max(0, doctors - done);
  const r = done / doctors;
  // under 10% one decimal, so a start (0.3%) does not read as nothing (0%)
  const pctText = r > 0 && r < 0.1 ? `${(r * 100).toFixed(1)}%` : `${Math.round(r * 100)}%`;
  const td = m.done_today == null ? null : Number(m.done_today) || 0;
  return (
    <section aria-label="Doctor map & card" className={cx('flex min-w-0 flex-col gap-2', className)} style={{ padding: `14px ${pad} 0` }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: '#5b6576' }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#16a34a' }} />
        Doctor map &amp; card · your team
      </span>
      <button
        type="button"
        onClick={() => Router.push('/rxorbit')}
        aria-label={`Doctor map and card, your team: ${done} of ${doctors} doctors done, ${left} left${td ? `, ${td} today` : ''}. Open`}
        className="relative flex min-h-[60px] w-full items-center gap-2.5 bg-white text-left outline-none transition-[box-shadow] duration-200 hover:shadow-[0_0_0_1px_#cfd4dc] focus-visible:ring-2 focus-visible:ring-brand-fill"
        style={{ borderRadius: 14, boxShadow: '0 0 0 1px #e4e7ec', padding: '9px 10px 10px 14px' }}
      >
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <span className="flex min-w-0 items-center gap-1.5" style={{ fontSize: 12.5, fontWeight: 600, color: '#5b6576' }}>
            <Icon name="map-marker" size="15px" className="shrink-0 text-brand-text" />
            <span className="min-w-0 truncate">Doctors done</span>
            {td != null && <span className="shrink-0 whitespace-nowrap tabular-nums" style={{ color: td ? '#067647' : '#8a93a3' }}>{`· +${nos(td)} today`}</span>}
          </span>
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="shrink-0 whitespace-nowrap tabular-nums" style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: '#0b1220' }}>{`${nos(done)} of ${nos(doctors)}`}</span>
            <span className="shrink-0 tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: '#067647' }}>{pctText}</span>
          </span>
          {/* the progress: green as far as the team has got (a start always shows) */}
          <span aria-hidden="true" style={{ display: 'block', height: 6, borderRadius: 999, background: '#eef1f5', overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${r * 100}%`, minWidth: done > 0 ? 6 : 0, borderRadius: 999, background: '#16a34a' }} />
          </span>
        </span>
        <span className="shrink-0 rounded-full border border-danger-border bg-danger-wash px-2 py-px text-11 font-semibold text-danger-text tabular-nums">{`${nos(left)} left`}</span>
        <Icon name="chevron-right" size="var(--fs-12, 12px)" className="shrink-0 text-ds-muted" />
      </button>
    </section>
  );
}
