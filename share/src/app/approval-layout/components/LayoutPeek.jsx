'use client';

import { useEffect, useState } from 'react';
import { Icon, cx } from '@/design-system';
import { PeekCards } from '@/app/survey/components/PeekCards';
import { PeekPhoto } from './PeekPhoto';

/* 8 Dec 2026 · THE BLINKIT CARDS, AS THE LAYOUT'S OWN — the same viewer the survey approval uses, for anything the
 * Approval Layout lists: tap a row and its card opens over the list (the ones before / after peek beside it, swipe or
 * tap to move), the photo on top, the details under it, and at the bottom ONE bar:
 *
 *     [ ✕ Reject ]  [ ✎ Edit ]  [ ✓        Approve        ]
 *
 *   Reject     the reasons as tags (pick one or more; typing only behind "Other…"), then Reject — or Send back, when
 *              the item goes back to be redone (item.redo)
 *   Edit       the screen's editor (or the plain edit fields) in the card, then Save & approve
 *   Approve    approves; the next card slides in
 *
 * Decisions go through the layout's own approve / reject / edit-and-approve (its Undo toast included). */

const GHOST =
  'inline-flex h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-surface px-2 text-[10.5px] font-semibold text-ds-secondary hover:bg-sunken';

export function LayoutPeek({ frameRef, entries, id, onId, openMode = null, renderBody, editor = null, editFields = [], canEdit, reasonGroups, onApprove, onReject, onEditApprove }) {
  const [mode, setMode] = useState(null); /* null | 'reject' | 'edit' */
  const [value, setValue] = useState(null);
  const [tags, setTags] = useState([]);
  const [other, setOther] = useState(false);
  const [note, setNote] = useState('');
  const [mi, setMi] = useState({}); /* id → the photo shown */
  const [big, setBig] = useState(null); /* the card whose photo fills it (tap the photo) */
  const reset = () => {
    setMode(null);
    setValue(null);
    setTags([]);
    setOther(false);
    setNote('');
  };
  /* opened from a list row's Reject: straight into the reasons */
  useEffect(() => {
    if (id && openMode === 'reject') setMode('reject');
  }, [id, openMode]);
  const idx = entries.findIndex((e) => e.id === id);
  /* after a decision the next one slides in first (the card on screen never vanishes under the finger) */
  const decide = (eid, fn) => {
    const at = entries.findIndex((e) => e.id === eid);
    const next = entries[at + 1]?.id || entries[at - 1]?.id || null;
    reset();
    onId(next);
    fn();
  };
  const reason = () => [...tags, other ? note.trim() : ''].filter(Boolean).join('; ');
  const photosOf = (it) => (it.media || []).filter((m) => m.kind === 'photo');

  /* the photo: tap it to fill the card and zoom (the rep's card's own) */
  const hero = (e) => (
    <PeekPhoto
      photos={photosOf(e.it).map((p, i) => ({ id: p.id || String(i), src: p.src, alt: p.alt, label: p.label }))}
      index={mi[e.id] || 0}
      grown={big === e.id}
      onGrow={(on) => setBig(on ? e.id : null)}
      onIndex={(i) => setMi((x) => ({ ...x, [e.id]: i }))}
      fallback={
        <div className="grid h-full place-items-center">
          <span className="grid size-20 place-items-center rounded-full bg-white/10 text-[26px] font-bold text-white">{String(e.it.title || '?').replace(/^Dr\.?\s+/i, '').slice(0, 2).toUpperCase()}</span>
        </div>
      }
    />
  );

  const body = (e) => {
    const it = e.it;
    const me = e.id === id;
    const m = me ? mode : null;
    const tone = it.note?.tone === 'danger' ? 'warn' : it.note ? 'ok' : '';
    const groups = reasonGroups(it) || [];
    return (
      <div className="flex flex-col gap-3 px-4 pb-5 pt-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[20px] font-bold leading-7 text-heading">{it.title}</h3>
          {it.amountText ? <span className="mt-1 shrink-0 text-16 font-bold tabular-nums text-heading">{it.amountText}</span> : null}
        </div>
        <p className="-mt-2 text-13 text-ds-secondary">{[it.person?.name ? <b key="p" className="font-semibold text-heading">{it.person.name}</b> : null, it.team?.name, it.dayText].filter(Boolean).reduce((a, x, i) => (i ? [...a, ' · ', x] : [x]), [])}</p>
        {it.note ? (
          <div className={cx('flex items-start gap-2 rounded-xl px-3 py-2.5 text-13', tone === 'ok' ? 'bg-success-wash text-success' : 'bg-warning-wash text-warning-text')}>
            <Icon name={tone === 'ok' ? 'check-circle' : 'exclamation-triangle'} size="sm" className="mt-0.5 shrink-0" />
            <span>
              <b className="font-bold">{tone === 'ok' ? 'AI clear' : 'Needs a look'}</b>
              {it.note.text && !/^ai clear$/i.test(String(it.note.text).trim()) ? ` · ${it.note.text}` : ''}
            </span>
          </div>
        ) : null}
        {m === 'edit' ? (
          editor ? (
            editor.render({ item: it, value, onChange: (fn) => setValue((v) => (typeof fn === 'function' ? fn(v) : fn)) })
          ) : (
            <div className="flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface">
              {editFields.map((f) => (
                <label key={f.key} className="flex flex-col gap-1 px-3 py-2.5">
                  <span className="text-11 text-ds-muted">{f.label}</span>
                  <input
                    type={f.type === 'number' ? 'number' : 'text'}
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    value={value?.[f.key] ?? ''}
                    onChange={(ev) => setValue((v) => ({ ...(v || {}), [f.key]: ev.target.value }))}
                    className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-[15px] font-semibold text-heading focus:border-brand-fill focus:outline-none"
                  />
                </label>
              ))}
            </div>
          )
        ) : m === 'reject' ? (
          <div className="flex flex-col gap-2.5">
            <span className="text-12 font-semibold text-ds-secondary">{it.redo ? `What ${it.redo.to || 'they'} should fix` : 'Why it is rejected · they see it'}</span>
            {groups.map((g) => (
              <div key={g.key || g.label} className="flex flex-col gap-1.5">
                <span className="text-10 font-bold uppercase tracking-wide text-ds-muted">{g.label}</span>
                <span className="flex flex-wrap gap-2">
                  {g.reasons.map((r) => {
                    const t = r.text;
                    const on = tags.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}
                        className={cx('inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-13 font-semibold transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]', on ? (it.redo ? 'border-brand-fill bg-brand-fill text-on-brand' : 'border-danger-text bg-danger-text text-white') : 'border-line-strong bg-surface text-heading hover:bg-sunken')}
                      >
                        {on ? <Icon name="check" size="var(--fs-10, 10px)" /> : null}
                        {t}
                      </button>
                    );
                  })}
                </span>
              </div>
            ))}
            <span>
              <button
                type="button"
                aria-pressed={other}
                onClick={() => {
                  setOther((o) => !o);
                  setNote('');
                }}
                className={cx('inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed px-3.5 text-13 font-semibold', other ? 'border-heading text-heading' : 'border-line-strong text-ds-secondary hover:text-heading')}
              >
                <Icon name={other ? 'times' : 'pencil'} size="var(--fs-10, 10px)" />
                Other…
              </button>
            </span>
            {other ? (
              // eslint-disable-next-line jsx-a11y/no-autofocus
              <input autoFocus value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Say it in a few words" aria-label="Other reason" className="h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-14 text-heading focus:border-brand-fill focus:outline-none" />
            ) : null}
          </div>
        ) : (
          renderBody(it)
        )}
      </div>
    );
  };

  const bar = (e) => {
    const it = e.it;
    const m = e.id === id ? mode : null;
    if (m === 'edit')
      return (
        <div className="flex items-center gap-2">
          <button type="button" onClick={reset} className="h-11 rounded-xl border border-line bg-surface px-4 text-14 font-semibold text-heading">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const v = editor ? value : Object.fromEntries(editFields.map((f) => [f.key, f.type === 'number' ? Number(value?.[f.key]) : value?.[f.key]]));
              decide(e.id, () => onEditApprove(e.id, v));
            }}
            className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-xl bg-success px-5 text-14 font-bold text-white"
          >
            <Icon name="check" size="sm" />
            Save &amp; approve
          </button>
        </div>
      );
    if (m === 'reject')
      return (
        <div className="flex items-center gap-2">
          <button type="button" onClick={reset} className="h-11 rounded-xl border border-line bg-surface px-4 text-14 font-semibold text-heading">
            Cancel
          </button>
          <button
            type="button"
            disabled={!reason()}
            onClick={() => {
              const r = reason();
              decide(e.id, () => onReject(e.id, r, { tags, other: other ? note.trim() : '' }));
            }}
            className={cx('ml-auto inline-flex h-11 items-center gap-1.5 rounded-xl px-5 text-14 font-bold text-white disabled:opacity-50', it.redo ? 'bg-brand-fill' : 'bg-danger-text')}
          >
            <Icon name={it.redo ? 'send' : 'times'} size="sm" />
            {it.redo ? 'Send back' : 'Reject'}
          </button>
        </div>
      );
    return (
      <div className="flex items-center gap-2">
        {/* ONE "no": Reject (final), or Send back when it goes back to be redone */}
        <button type="button" className={cx(GHOST, 'min-w-[64px] hover:text-danger-text')} onClick={() => { reset(); setMode('reject'); }}>
          <Icon name={it.redo ? 'replay' : 'times'} size="sm" />
          {it.redo ? 'Send back' : 'Reject'}
        </button>
        {canEdit(it) ? (
          <button
            type="button"
            className={GHOST}
            onClick={() => {
              reset();
              setValue(editor ? (editor.init ? editor.init(it) : null) : Object.fromEntries(editFields.map((f) => [f.key, it?.[f.key] ?? ''])));
              setMode('edit');
            }}
          >
            <Icon name="pencil" size="sm" />
            Edit
          </button>
        ) : null}
        <button type="button" onClick={() => decide(e.id, () => onApprove(e.id))} className="ml-auto inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success px-4 text-[15px] font-bold text-white">
          <Icon name="check" size="sm" />
          Approve
        </button>
      </div>
    );
  };

  return (
    <PeekCards
      open={idx >= 0}
      frame={frameRef}
      originOf={(eid) => frameRef.current?.querySelector(`[data-peek="${CSS.escape(eid)}"]`) || null}
      entries={entries}
      index={Math.max(0, idx)}
      onIndex={(i) => {
        if (!entries[i]) return;
        reset();
        setBig(null);
        onId(entries[i].id);
      }}
      onClose={() => {
        reset();
        setBig(null);
        onId(null);
      }}
      full={Boolean(big) && entries[idx]?.id === big}
      onUnfull={() => setBig(null)}
      title={(e) => e.it.title}
      hero={hero}
      body={body}
      bar={bar}
      tools={() => null}
      onPhotoStep={(eid, to) => setMi((x) => ({ ...x, [eid]: to }))}
    />
  );
}
