'use client';

import { useEffect, useState } from 'react';
import { Avatar, Button, Icon, StatusPill, Tag, cx } from '@/design-system';
import { PeekCards } from '@/app/survey/components/PeekCards';
import { PeekNoFile, PeekPhoto } from '@/app/approval-layout/components/PeekPhoto';
import { usePdfPages } from '@/lib/pdfPages';
import { appliedLabel, fullRangeLabel, shortDay } from '../data/shape';
import { Balance, Fact, QUICK_REASONS, daysText, typeTone, urgencyStrip, whyText } from './LeaveCard';

/* 10 Dec 2026 (the user): the Blinkit peek cards — the survey approval's viewer (PeekCards + PeekPhoto) — on Leave
 * approvals. Tap a leave: its card grows out of the row, the ones before / after peek beside it (swipe or tap to
 * move), the attachment on top when it is a photo (tap it to fill the card and zoom; a PDF is a tile with Open),
 * the leave under it, Reject / Approve in one bar at the bottom. A decision slides in the next card; the last one
 * decided closes it. Pull down or the chevron: back into the list.
 *
 *   list     the leaves in the list's order (shapeLeaves rows); rows carry data-peek={name} inside frameRef
 *   id / onId  the card open (null = closed)
 *   decide(names, action, reason) → true when done (the page's own decide: its notice, error, undo of nothing)
 *   loadFile(path) → a URL the browser can show (the ERP's private files go through /api/erp/claim-file) */

const IMG = /\.(jpe?g|png|webp|gif|bmp|heic|heif)(\?|#|$)/i;
const PDF = /\.pdf(\?|#|$)/i;

/* one fetch per file for the visit (a failed one is tried again next time) */
const cache = new Map();
function useFile(path, loadFile) {
  const [st, setSt] = useState(null);
  useEffect(() => {
    if (!path) {
      setSt(null);
      return undefined;
    }
    let alive = true;
    let p = cache.get(path);
    if (!p) {
      p = Promise.resolve(loadFile ? loadFile(path) : path).then(
        (url) => (url ? { status: 'ready', url } : { status: 'error' }),
        () => ({ status: 'error' }),
      );
      cache.set(path, p);
      p.then((r) => r.status === 'error' && cache.delete(path));
    }
    setSt({ status: 'loading' });
    p.then((r) => alive && setSt(r));
    return () => {
      alive = false;
    };
  }, [path, loadFile]);
  return st;
}

function Hero({ leave: l, loadFile, grown, onGrow, page = 0, onPage, onViewFile }) {
  const path = l.attachment;
  const isImg = path && IMG.test(path);
  const isPdf = path && PDF.test(path);
  const file = useFile(isImg || isPdf ? path : null, loadFile);
  // 11 Dec 2026 (the user): a PDF is seen in the card -- its pages as photos, never "Open"
  const doc = usePdfPages(isPdf && file?.status === 'ready' ? file.url : null);
  // not a photo or a PDF: a slim strip, not half the card (10 Dec 2026)
  if (path && !isImg && !isPdf) {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); onViewFile?.(path); }} className="flex h-24 w-full items-center justify-center gap-3 bg-[#111317] pl-14 pr-4 text-white">
        <span className="grid size-12 place-items-center rounded-xl bg-white/10 text-13 font-extrabold">{PDF.test(path) ? 'PDF' : 'File'}</span>
        <span className="rounded-full bg-white/15 px-3.5 py-1.5 text-13 font-semibold">Open</span>
      </button>
    );
  }
  if (path) {
    return (
      <PeekPhoto
        photos={
          isImg
            ? file?.status === 'ready' ? [{ id: path, src: file.url, alt: 'Leave attachment' }] : []
            : doc.pages.map((src, i) => ({ id: `${path}#${i}`, src, alt: `Leave attachment · page ${i + 1}` }))
        }
        index={page}
        grown={grown}
        onGrow={onGrow}
        onIndex={(i) => onPage?.(i)}
        fallback={
          <div className="grid h-full place-items-center">
            {file?.status !== 'error' && doc.status !== 'error' ? (
              <span className="text-13 text-white/70">Loading…</span>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewFile?.(path);
                }}
                className="grid place-items-center gap-2 text-white"
              >
                <span className="grid size-20 place-items-center rounded-2xl bg-white/10 text-[18px] font-extrabold">{PDF.test(path) ? 'PDF' : 'File'}</span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-12 font-semibold">Open</span>
              </button>
            )}
          </div>
        }
      />
    );
  }
  /* no attachment: a slim band for the close button; the urgency sits in the body on every card (review, 10 Dec) */
  return <PeekNoFile />;
}

function Body({ leave: l, balance, viewer, rejecting, reason, setReason, error }) {
  const decided = l.status === 'Approved' || l.status === 'Rejected';
  const watching = l.role === 'watcher';
  const why = decided ? null : whyText(l);
  const strip = decided ? null : urgencyStrip(l);
  const by = l.decidedBy && l.decidedBy === viewer ? 'you' : l.decidedBy?.split('@')[0] ?? null;
  return (
    <div className="flex flex-col gap-3 px-1 pb-4 pt-1">
      <div className="flex items-center gap-3">
        <Avatar name={l.employeeName} size="lg" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="truncate text-[19px] font-bold leading-6 text-heading">{l.employeeName}</h3>
          {l.team ? <span className="truncate text-13 text-ds-muted">{l.team}</span> : null}
        </div>
        {decided ? (
          <StatusPill status={l.status === 'Approved' ? 'approved' : 'rejected'} className="shrink-0">
            {l.status}
          </StatusPill>
        ) : null}
      </div>

      {strip ? (
        <p className={cx('m-0 flex items-center gap-2 rounded-lg px-3 py-2 text-13 font-semibold', strip.tone === 'warning' ? 'bg-warning-wash text-warning-text' : 'bg-surface text-ds-secondary')}>
          <Icon name="clock" size="sm" />
          {strip.text}
        </p>
      ) : null}

      <div className="flex flex-col gap-1 rounded-xl bg-surface px-4 py-3 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-20 font-bold leading-7 text-heading">{fullRangeLabel(l.from, l.to)}</span>
          <Tag tone={typeTone(l.leaveType)} className="shrink-0">
            {l.leaveType}
          </Tag>
        </div>
        <span className="text-13 text-ds-muted">{[daysText(l), appliedLabel(l)].filter(Boolean).join(' · ')}</span>
      </div>

      {rejecting ? (
        <div className="flex flex-col gap-2 rounded-xl bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <label htmlFor={`peek-reject-${l.name}`} className="text-14 font-semibold text-heading">
            Reason <span className="text-danger-text">(required)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={cx(
                  'rounded-full border px-2.5 py-1 text-12 transition-colors',
                  reason === r ? 'border-brand bg-brand-tint-weak text-brand-text' : 'border-line text-ds-secondary',
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <textarea
            id={`peek-reject-${l.name}`}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why it can't be approved"
            className="w-full resize-y rounded-lg border border-line-strong bg-surface p-3 text-16 leading-6 text-heading"
          />
          <span className="text-12 text-ds-muted">{l.employeeName} sees this.</span>
        </div>
      ) : (
        <dl className="m-0 grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2.5 rounded-xl bg-surface p-4 text-14 leading-5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          <Fact label="Balance">
            <Balance balance={balance} leave={l} waiting={!decided} />
          </Fact>
          <Fact label="Reason">{l.reason ? <span className="text-body">{l.reason}</span> : <span className="text-ds-muted">None given</span>}</Fact>
          {why ? <Fact label={watching ? 'Waiting on' : 'Why you'}>{watching ? (l.approverName ?? l.approver ?? 'the approver') : why}</Fact> : null}
          {decided && l.decidedOn ? (
            <Fact label="Decided">
              {l.status}
              {by ? ` by ${by}` : ''} on {shortDay(l.decidedOn)}
            </Fact>
          ) : null}
        </dl>
      )}

      {error ? (
        <p role="alert" className="m-0 flex items-start gap-2 rounded-lg bg-danger-wash px-3 py-2 text-13 text-danger-text">
          <Icon name="exclamation-circle" size="sm" className="mt-px shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

export function LeavePeek({ frameRef, list, id, onId, canDecide, busy, error, viewer, balOf, decide, loadFile, onViewFile, onClearError }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [big, setBig] = useState(null); // the card whose photo fills it
  const [pages, setPages] = useState({}); // name -> the PDF page shown
  const idx = list.findIndex((l) => l.name === id);
  useEffect(() => {
    if (id && idx < 0) onId(null); // gone from the list (decided elsewhere, tab changed)
  }, [id, idx, onId]);
  useEffect(() => {
    setRejecting(false);
    setReason('');
  }, [id]);

  const actionable = (l) => canDecide && l.status !== 'Approved' && l.status !== 'Rejected' && l.role !== 'watcher';
  const go = async (l, action) => {
    const at = list.findIndex((x) => x.name === l.name);
    const next = list.slice(at + 1).find(actionable)?.name || list.slice(0, at).reverse().find(actionable)?.name || null;
    const ok = await decide([l.name], action, action === 'reject' ? reason.trim() : undefined);
    if (ok) onId((cur) => (cur === l.name ? next : cur)); // closed or swiped meanwhile: left alone
  };

  return (
    <PeekCards
      open={idx >= 0}
      frame={frameRef}
      originOf={(name) => frameRef.current?.querySelector(`[data-peek="${CSS.escape(name)}"]`) || null}
      entries={list.map((l) => ({ ...l, id: l.name }))}
      index={Math.max(0, idx)}
      onIndex={(i) => {
        if (list[i]) {
          setBig(null);
          onClearError?.();
          onId(list[i].name);
        }
      }}
      onClose={() => {
        setBig(null);
        onClearError?.();
        onId(null);
      }}
      full={Boolean(big) && list[idx]?.name === big}
      onUnfull={() => setBig(null)}
      title={(l) => l.employeeName}
      hero={(l) => <Hero leave={l} loadFile={loadFile} grown={big === l.name} onGrow={(on) => setBig(on ? l.name : null)} page={pages[l.name] || 0} onPage={(i) => setPages((x) => ({ ...x, [l.name]: i }))} onViewFile={onViewFile} />}
      onPhotoStep={(name, to) => setPages((x) => ({ ...x, [name]: to }))}
      body={(l, me) => (
        <Body
          leave={l}
          balance={balOf(l.employee)}
          viewer={viewer}
          loadFile={loadFile}
          rejecting={me && rejecting && actionable(l)}
          reason={reason}
          setReason={setReason}
          error={me ? error : null}
        />
      )}
      bar={(l, me) => {
        if (!actionable(l)) {
          const decided = l.status === 'Approved' || l.status === 'Rejected';
          return (
            <p className="m-0 py-2 text-center text-13 font-semibold text-ds-secondary">
              {decided ? l.status : l.role === 'watcher' ? `Waiting on ${l.approverName ?? l.approver ?? 'the approver'}` : 'Read-only'}
            </p>
          );
        }
        const mine = me && busy === l.name;
        const off = Boolean(busy);
        if (me && rejecting) {
          return (
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <Button type="default" size="lg" block className="!h-12" disabled={off} onClick={() => { setRejecting(false); onClearError?.(); }}>
                Back
              </Button>
              <Button type="primary" size="lg" danger block className="!h-12" loading={mine} disabled={off || !reason.trim()} onClick={() => go(l, 'reject')}>
                {mine ? 'Rejecting' : 'Reject'}
              </Button>
            </div>
          );
        }
        return (
          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <Button type="default" size="lg" danger block className="!h-12" disabled={off} onClick={() => { onClearError?.(); setRejecting(true); }}>
              Reject
            </Button>
            <Button type="primary" size="lg" block className="!h-12" icon={mine ? null : <Icon name="check" size="sm" />} loading={mine} disabled={off} onClick={() => go(l, 'approve')}>
              {mine ? 'Approving' : 'Approve'}
            </Button>
          </div>
        );
      }}
      tools={() => null}
    />
  );
}

export default LeavePeek;
