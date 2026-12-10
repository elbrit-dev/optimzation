'use client';

import { Fragment, createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Card, Dialog, Field, Icon, ProgressBar, Sheet, StatusPill, cx } from '@/design-system';
import { JOB_WAIT_MS, reviewFile, LOGIN_EXCEPTIONS, TIMING_DAYS, aiEdits, aiFlags, aiIssues, aiOpen, aiReading, aiUnchecked, answerProblem, answerText, fileProblem, fileRules, isAnswered, isEmpty, loginExceptions, mapIsPoint, mapParseLatLng, mapUrl, repeatList, repeatNoun, repeatRows, scaleRange, timingDayError } from '../data/shape';
import { MapLocation, loadMaps } from './MapLocation';
import { PhotoThumb, usePhotos } from './ReadMedia';
import { LiveMap } from '@/app/approval-layout/components/swipe/LiveMap';
import { dropFile, fileKey, keptFile } from '../data/localFiles';
import { NodeCircles, StatusTags, docTone } from './NodeCircles';
import { CircleBadge, initialsOf } from './RecordTabs';
import LK from '@/app/approval-layout/components/look.module.css';
import { SwipeDeck, ViewSwitch } from '@/app/approval-layout/components/swipe/SwipeParts';

/* One question, by its type (SURVEYS_CONTEXT.md §3) — answered, or shown
 * read-only for a sent or missed response.
 *
 * Inputs are authored from tokens, as Secondary Entry's QtyInput is: a boxed
 * DS Field inside a card inside a page is three frames for one answer.
 * Choices are full-width rows (40px, a thumb's target); a pressed one takes
 * the brand tint AND a mark (filled dot, tick, filled star), never a colour
 * swap alone (principle 5). `error` shows under the question, in the ERP
 * page's own words (shape.answerProblem). */

const OPTION =
  'flex min-h-10 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-12 transition-colors disabled:cursor-not-allowed';
const ON = 'border-brand bg-brand-tint-weak font-semibold text-heading';
const OFF = 'border-line bg-surface text-body hover:border-line-strong';
/* No width here: cx joins without resolving conflicts, so each input sets
   its own (full, or a number's narrow box). */
const FIELD =
  'rounded-lg bg-surface px-3 py-2 text-13 text-body shadow-field placeholder:text-placeholder focus:outline-none disabled:bg-sunken';


/* 25 Nov 2026 · Days: Monday … Sunday, pick any */
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/* a Date question can start on today's date (q.today); the person can change it */
function DateInput({ q, value, onChange, disabled }) {
  useEffect(() => {
    if (q.today && !value && !disabled) onChange(todayISO());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);
  return <input aria-label={q.label} type="date" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} className={cx(FIELD, 'h-10 w-48')} />;
}

/* 25 Nov 2026 · Login: Website URL · Login ID · Password (shown as typed).
   26 Nov 2026 · Test login: the app's server signs in to the website with these details, then signs out; the result
   is recorded in the ERP. Signed in → Verified; anything else → Not verified + a REQUIRED reason (OTP, email …).
   Changing any of the three boxes needs a new test. Answer = { url, login, password, test, reason }. */
/* 26 Nov 2026 · "Any exceptions?" (required): No exceptions / OTP required / Mail required / Other (+ a note).
   OTP / Mail / Other count as the reason when the login isn't verified. Answer adds exceptions: [..]. */
function LoginInput({ q, value, onChange, disabled, api, response, onBusy }) {
  const v = value && typeof value === 'object' ? value : {};
  const [busy, setBusy] = useState(false);
  const ready = String(v.url ?? '').trim() && String(v.login ?? '').trim() && String(v.password ?? '').trim();
  const set = (k, x) => {
    const next = { url: v.url ?? '', login: v.login ?? '', password: v.password ?? '', reason: v.reason ?? '', exceptions: loginExceptions(v), [k]: x };
    if (k !== 'reason' && k !== 'exceptions') delete next.test;
    else if (v.test) next.test = v.test;
    onChange(next.url || next.login || next.password ? next : null);
  };
  const test = async () => {
    if (!ready || busy) return;
    setBusy(true);
    onBusy?.(true); // 26 Nov 2026: the old red note goes while the test runs
    let t;
    try {
      const m = typeof api?.testLogin === 'function' ? await api.testLogin({ response, question: q.id, url: v.url, login: v.login, password: v.password }) : null;
      t = m ? { result: m.result === 'verified' ? 'verified' : 'not_verified', code: m.code || '', message: m.message || '' } : { result: 'not_verified', code: 'error', message: 'Testing isn’t available here.' };
    } catch (e) {
      t = { result: 'not_verified', code: 'error', message: `The test could not run (${e?.message || 'no connection'}). Try again, or say why below.` };
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
    onChange({ ...v, test: t });
  };
  const box = (k, label, type, ph) => (
    <label className="flex flex-col gap-1 text-11 font-semibold text-ds-muted">
      {label}
      <input
        aria-label={`${q.label} — ${label}`}
        type={type}
        inputMode={type === 'url' ? 'url' : undefined}
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        value={v[k] ?? ''}
        disabled={disabled}
        readOnly={busy}
        placeholder={ph}
        onChange={(e) => set(k, e.target.value)}
        className={cx(FIELD, 'h-10 w-full')}
      />
    </label>
  );
  const t = v.test;
  const exc = loginExceptions(v);
  const other = exc.includes('Other');
  const bad = !!t && t.result !== 'verified';
  const needNote = other || (bad && !exc.some((x) => x !== 'No exceptions'));
  return (
    <div className="flex flex-col gap-2.5">
      {box('url', 'Website URL', 'url', 'https://…')}
      {box('login', 'Login ID', 'text', 'User ID, email or mobile')}
      {box('password', 'Password', 'text', 'Password')}
      {disabled ? null : busy ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-3 text-12 text-body">
          <Icon name="spinner pi-spin" size="sm" />
          Testing — opening the website and signing in…
        </p>
      ) : t ? (
        <>
          <div role={t.result === 'verified' ? 'status' : 'alert'} className={cx('flex flex-wrap items-center gap-2 rounded-lg px-3 py-3 text-12', t.result === 'verified' ? 'bg-success-wash text-success' : 'bg-danger-wash text-danger-text')}>
            <Icon name={t.result === 'verified' ? 'check-circle' : 'exclamation-circle'} size="sm" />
            <span className="min-w-0 flex-1">
              <b>{t.result === 'verified' ? 'Verified' : 'Not verified'}</b> — {t.message || (t.result === 'verified' ? 'signed in successfully' : 'the sign-in did not work')}
            </span>
            <button type="button" onClick={test} className="text-12 font-semibold underline">
              Test again
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={test}
            disabled={!ready}
            className="flex h-11 items-center gap-1.5 rounded-lg bg-brand px-4 text-12 font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50"
          >
            <Icon name="shield" size="sm" />
            Test login
          </button>
          <span className="text-12 text-ds-muted">{ready ? 'Signs in to the website with these details, then signs out. Required before sending.' : 'Fill all three, then test the login.'}</span>
        </div>
      )}
      {disabled ? null : (
        <div className="flex flex-col gap-1.5 text-11 font-semibold text-ds-muted" role="group" aria-label="Any exceptions">
          <span>
            Any exceptions? <span className="uppercase text-danger-text">required</span>
          </span>
          <span className="flex flex-wrap gap-1.5">
            {LOGIN_EXCEPTIONS.map((c) => {
              const on = exc.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('exceptions', on ? exc.filter((x) => x !== c) : c === 'No exceptions' ? [c] : exc.filter((x) => x !== 'No exceptions').concat(c))}
                  className={cx('flex min-h-10 items-center gap-1 rounded-full border px-3 text-12 font-semibold', on ? 'border-brand bg-brand-tint-weak text-brand-text' : 'border-line bg-surface text-body')}
                >
                  {on ? <Icon name="check" size="var(--fs-11)" /> : null}
                  {c}
                </button>
              );
            })}
          </span>
        </div>
      )}
      {!disabled && (other || bad || String(v.reason ?? '').trim()) ? (
        <label className="flex flex-col gap-1.5 text-11 font-semibold text-ds-muted">
          <span>
            {other ? 'The other exception' : bad ? 'Why isn’t it verified?' : 'Note'}{' '}
            {needNote ? <span className="uppercase text-danger-text">required</span> : <span className="font-normal">(optional)</span>}
          </span>
          <textarea
            rows={3}
            maxLength={1000}
            value={v.reason ?? ''}
            onChange={(e) => set('reason', e.target.value)}
            placeholder={other ? 'e.g. works only on the office computer' : 'e.g. OTP goes to the distributor’s phone; the details were confirmed with him'}
            className={cx(FIELD, 'w-full resize-y text-13 font-normal')}
          />
        </label>
      ) : null}
    </div>
  );
}

/* 25 Nov 2026 · Visiting timings (as the ERP's My Surveys): linked to the Map location question before it (q.of).
   Once that question has a place, its REGULAR weekly hours load from Google (survey_places mode=hours) and fill
   Monday … Sunday; the BE keeps or edits them (up to 3 timings a day, or Closed / Not available). A day Google shows
   as 24 hours must be edited; end before start and overlapping timings are red until fixed. */
/* 26 Nov 2026 · a Separated map question (a list of places): one timetable per chosen place; the answer is the list */
function TimingsInput({ q, value, onChange, disabled, api, answers, showErrors = false }) {
  const m = answers?.[q.of];
  const listRef = useRef([]);
  listRef.current = Array.isArray(value) ? value : [];
  if (!Array.isArray(m)) return <TimingsOne q={q} mapAns={m} value={value} onChange={onChange} disabled={disabled} api={api} showErrors={showErrors} />;
  const P = m.filter((p) => p?.place_id);
  if (!P.length) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-3 text-12 text-ds-muted">
        <Icon name="info-circle" size="sm" />
        Choose the places in the map question above first.
      </p>
    );
  }
  /* each place's timings in the places' order — read from a ref, so two loading at once don't undo each other */
  const setOne = (pid, one) => {
    const cur = listRef.current;
    const next = P.map((p) => (p.place_id === pid ? one : cur.find((x) => x?.place_id === p.place_id))).filter(Boolean);
    listRef.current = next;
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-4">
      {P.map((p, i) => (
        <div key={p.place_id} className="flex flex-col gap-1.5">
          {P.length > 1 ? <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">Place {i + 1} of {P.length}</span> : null}
          <TimingsOne q={q} mapAns={p} value={listRef.current.find((x) => x?.place_id === p.place_id) ?? null} onChange={(one) => setOne(p.place_id, one)} disabled={disabled} api={api} showErrors={showErrors} />
        </div>
      ))}
    </div>
  );
}
/* 28 Nov 2026 · the week in one line: days with the same hours grouped ("Mon–Sat 10:00–13:00 · Sun Closed");
   done = every open day has complete, valid timings */
function weekGroups(v) {
  const word = (d) => {
    const x = v?.days?.[d] || { state: 'closed', slots: [] };
    if (x.state === 'closed') return 'Closed';
    if (x.state === 'na') return 'N/A';
    if (timingDayError(v, d)) return 'to fill';
    return (x.slots || []).map((s2) => `${s2[0]}–${s2[1]}`).join(', ');
  };
  const groups = [];
  TIMING_DAYS.forEach((d, i) => {
    const w = word(d);
    const g = groups[groups.length - 1];
    if (g && g.w === w && g.last === i - 1) {
      g.to = d;
      g.last = i;
    } else groups.push({ from: d, to: d, w, last: i });
  });
  return groups.map((g) => ({ days: `${g.from.slice(0, 3)}${g.to !== g.from ? `–${g.to.slice(0, 3)}` : ''}`, w: g.w }));
}
function weekSummary(v) {
  const groups = weekGroups(v);
  const text = groups.map((g) => `${g.days} ${g.w}`).join(' · ');
  const done = groups.every((g) => g.w !== 'to fill') && TIMING_DAYS.some((d) => v?.days?.[d]?.state === 'open');
  return { text, done };
}
export const weekLine = weekSummary;
function TimingsOne({ q, mapAns, value, onChange, disabled, api, showErrors = false }) {
  /* 27 Nov 2026 · a day's problem shows once that day is touched, or after Submit was tried — not before */
  const [touched, setTouched] = useState({});
  const pid = mapAns?.place_id || '';
  const v = value && typeof value === 'object' && value.days ? value : null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!pid || disabled || (v && v.place_id === pid) || typeof api?.places !== 'function') return undefined;
    let gone = false;
    if (v && v.place_id && v.place_id !== pid) setNote('The place changed — its timings were loaded again.');
    setBusy(true);
    setErr('');
    api
      .places({ mode: 'hours', id: pid })
      .then((m) => {
        if (gone) return;
        const h = m?.hours || {};
        const days = {};
        TIMING_DAYS.forEach((d) => {
          const g = h.days?.[d];
          /* 28 Nov 2026 · an Open day without times (Google lists the place as 24 hours) gets one empty timing to fill */
          const gs = h.has && g ? (g.slots || []).slice(0, 3).map((s) => [s[0], s[1]]) : [];
          days[d] = h.has && g ? { state: g.state === 'open' ? 'open' : 'closed', slots: g.state === 'open' && !gs.length ? [['', '']] : gs } : { state: 'open', slots: [['', '']] };
        });
        onChange({ place_id: pid, place_name: h.name || mapAns?.name || '', days, source: h.has ? 'google' : 'typed', h24: h.h24 || [], special: h.special || [] });
      })
      .catch((e) => !gone && setErr(e?.message || 'Couldn’t load the timings.'))
      .finally(() => !gone && setBusy(false));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, tries]);

  /* 28 Nov 2026 · timings loaded before today with Google's 24 hours as 00:00-23:59 (refused on every day): those days
     are emptied once, for the rep to fill */
  const old24 = v && v.place_id === pid && v.source === 'google' ? TIMING_DAYS.filter((d) => /24 hours/.test(timingDayError(v, d))) : [];
  useEffect(() => {
    if (!old24.length || disabled) return;
    const next = JSON.parse(JSON.stringify(v));
    old24.forEach((d) => (next.days[d].slots = [['', '']]));
    next.h24 = old24;
    onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [old24.join('|')]);

  if (!pid) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-3 text-12 text-ds-muted">
        <Icon name="info-circle" size="sm" />
        Choose the place in the map question above first.
      </p>
    );
  }
  if (!v || v.place_id !== pid) {
    return err ? (
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-danger-wash px-3 py-3 text-12 text-danger-text">
        <Icon name="exclamation-circle" size="sm" />
        <span className="flex-1">{err}</span>
        <button type="button" onClick={() => setTries((n) => n + 1)} className="flex h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-12 font-semibold text-heading">
          <Icon name="refresh" size="sm" />
          Try again
        </button>
      </div>
    ) : (
      <p className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-3 text-12 text-ds-muted">
        <Icon name={busy ? 'spinner pi-spin' : 'clock'} size="sm" />
        Loading the timings of <b className="text-heading">{mapAns?.name || 'the place'}</b> from Google…
      </p>
    );
  }
  const edit = (fn) => {
    const next = JSON.parse(JSON.stringify(v));
    fn(next);
    if (next.source === 'google') next.source = 'edited';
    onChange(next);
  };
  const h24 = Array.isArray(v.h24) ? v.h24 : [];
  const src = h24.length ? '' : v.source === 'google' ? 'Hours from Google — check them' : v.source === 'edited' ? 'From Google, edited' : 'Not on Google — fill them in';
  /* "Copy Monday to all open days": the first open day with complete timings, when another open day differs */
  const copyFrom = (() => {
    const f = TIMING_DAYS.find((d) => v.days[d]?.state === 'open' && (v.days[d].slots || []).length && !timingDayError(v, d));
    if (!f) return '';
    const key = JSON.stringify(v.days[f].slots);
    return TIMING_DAYS.some((d) => d !== f && v.days[d]?.state === 'open' && JSON.stringify(v.days[d].slots || []) !== key) ? f : '';
  })();
  const sum = weekSummary(v);
  const setState = (d, st) =>
    edit((n) => {
      const y = n.days[d] || (n.days[d] = { state: 'closed', slots: [] });
      y.state = st;
      if (st === 'open' && !(y.slots || []).length) y.slots = [['', '']];
      if (st !== 'open') y.slots = [];
    });
  /* 28 Nov 2026 · the timings editor, rebuilt for a phone: the week as rows — the day, a one-tap Open | Closed | N/A
     switch, its times as small pills under it; a problem is one red line and a red outline, not a pink block. A place
     Google lists as 24 hours gets its own amber note and a "24h" tag on those days (that is the hospital, not the
     doctor). A one-line summary of the week sits on top. */
  return (
    <div className="flex flex-col gap-2">
      {h24.length ? (
        <div className="flex items-start gap-2 rounded-lg bg-warning-wash px-3 py-2 text-warning-text">
          <Icon name="clock" size="sm" className="mt-0.5 shrink-0" />
          <span className="flex min-w-0 flex-col">
            <b className="text-13 font-semibold">Open 24 hours on Google{h24.length < 7 ? ` · ${h24.map((d) => d.slice(0, 3)).join(', ')}` : ''}</b>
            <span className="text-12">That’s the hospital. Enter the hours the doctor sits here.</span>
          </span>
        </div>
      ) : (
        <p className="flex min-w-0 items-center gap-1.5 text-12 text-ds-muted">
          <Icon name="map-marker" size="sm" className="shrink-0 text-danger-text" />
          <span className="min-w-0 truncate">
            <b className="font-semibold text-heading">{v.place_name || mapAns?.name || 'Chosen place'}</b> · {src}
          </span>
        </p>
      )}
      {note ? <p className="flex items-center gap-1.5 text-12 text-body"><Icon name="info-circle" size="sm" />{note}</p> : null}
      {(v.special || []).length ? (
        <p className="flex items-center gap-1.5 text-12 text-ds-secondary">
          <Icon name="calendar" size="sm" />
          Special hours on {v.special.join(', ')} (a holiday) — fill the usual week.
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {/* the week at a glance */}
        <div className={cx('flex items-start gap-1.5 border-b border-line px-3 py-2 text-12', sum.done ? 'bg-success-wash text-success' : 'bg-sunken text-ds-secondary')}>
          <Icon name={sum.done ? 'check-circle' : 'clock'} size="sm" className="mt-px shrink-0" />
          <span className="min-w-0 flex-1 font-medium">{sum.text}</span>
          {copyFrom && !disabled ? (
            <button
              type="button"
              onClick={() =>
                edit((n) => {
                  TIMING_DAYS.forEach((d) => {
                    if (d !== copyFrom && n.days[d]?.state === 'open') n.days[d].slots = JSON.parse(JSON.stringify(n.days[copyFrom].slots));
                  });
                })
              }
              className="-my-1 flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-12 font-semibold text-brand-text hover:bg-brand-tint-weak"
            >
              <Icon name="copy" size="var(--fs-12)" />
              Copy {copyFrom.slice(0, 3)} to all
            </button>
          ) : null}
        </div>
        <div className="flex flex-col divide-y divide-line">
          {TIMING_DAYS.map((d) => {
            const x = v.days[d] || { state: 'closed', slots: [] };
            /* a day Google shows as 24 hours (00:00-23:59 typed or kept) is warned at once */
            const er0 = timingDayError(v, d);
            const er = touched[d] || showErrors || /24 hours/.test(er0) ? er0 : '';
            const sl = x.state === 'open' ? x.slots || [] : [];
            return (
              <div key={d} onChangeCapture={() => !touched[d] && setTouched((t) => ({ ...t, [d]: true }))} className="flex flex-col gap-1.5 px-3 py-2">
                <div className="flex items-center gap-2">
                  <b className="w-9 shrink-0 text-13 text-heading" title={d}>{d.slice(0, 3)}</b>
                  {h24.includes(d) ? <span className="shrink-0 rounded-full bg-warning-wash px-1.5 py-0.5 text-10 font-semibold text-warning-text">24h</span> : null}
                  <span className="min-w-0 flex-1" />
                  <div role="radiogroup" aria-label={d} className="flex shrink-0 rounded-lg bg-sunken p-0.5">
                    {[['open', 'Open'], ['closed', 'Closed'], ['na', 'N/A']].map(([st, lb]) => (
                      <button
                        key={st}
                        type="button"
                        role="radio"
                        aria-checked={x.state === st}
                        aria-label={st === 'na' ? 'Not available' : lb}
                        disabled={disabled}
                        onClick={() => x.state !== st && setState(d, st)}
                        className={cx(
                          'h-8 min-w-[3.25rem] rounded-md px-2 text-12 font-semibold transition-colors',
                          x.state === st ? (st === 'open' ? 'bg-surface text-heading shadow-sm' : 'bg-surface text-ds-secondary shadow-sm') : 'text-ds-muted hover:text-heading',
                        )}
                      >
                        {lb}
                      </button>
                    ))}
                  </div>
                </div>
                {sl.length ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sl.map((s, k) => (
                      <span key={k} className={cx('inline-flex h-9 items-center rounded-lg border bg-surface pl-1', er ? 'border-danger-border' : 'border-line-strong', sl.length > 1 ? 'pr-0' : 'pr-1')}>
                        <input
                          aria-label={`${d} start`}
                          type="time"
                          value={s[0] || ''}
                          disabled={disabled}
                          onChange={(e) => edit((n) => (n.days[d].slots[k][0] = e.target.value))}
                          className="h-8 w-[6.25rem] min-w-0 rounded-md bg-transparent px-1 text-center text-13 tabular-nums text-heading focus:bg-brand-tint-weak focus:outline-none"
                        />
                        <span className="px-0.5 text-ds-muted">–</span>
                        <input
                          aria-label={`${d} end`}
                          type="time"
                          value={s[1] || ''}
                          disabled={disabled}
                          onChange={(e) => edit((n) => (n.days[d].slots[k][1] = e.target.value))}
                          className="h-8 w-[6.25rem] min-w-0 rounded-md bg-transparent px-1 text-center text-13 tabular-nums text-heading focus:bg-brand-tint-weak focus:outline-none"
                        />
                        {sl.length > 1 && !disabled ? (
                          <button type="button" aria-label="Remove this timing" onClick={() => edit((n) => n.days[d].slots.splice(k, 1))} className="flex size-8 items-center justify-center rounded-md text-ds-muted hover:text-danger-text">
                            <Icon name="times" size="var(--fs-12)" />
                          </button>
                        ) : null}
                      </span>
                    ))}
                    {sl.length < 3 && !disabled ? (
                      <button
                        type="button"
                        aria-label={`Add a timing on ${d}`}
                        onClick={() => edit((n) => (n.days[d].slots = (n.days[d].slots || []).concat([['', '']]).slice(0, 3)))}
                        className="flex h-9 items-center gap-1 rounded-lg px-2 text-12 font-semibold text-brand-text hover:bg-brand-tint-weak"
                      >
                        <Icon name="plus" size="var(--fs-12)" />
                        Add
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {er ? (
                  <p role="alert" className="text-11 font-medium text-danger-text">
                    {er}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* Time: one time ("09:30"), or a start and an end ("09:30-12:00") when q.range */
function TimeInput({ q, value, onChange, disabled }) {
  if (!q.range) return <input aria-label={q.label} type="time" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} className={cx(FIELD, 'h-10 w-40')} />;
  const [a = '', b = ''] = String(value ?? '').split('-');
  const set = (x, y) => onChange(x || y ? `${x}-${y}` : null);
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="flex flex-col gap-1 text-11 font-semibold text-ds-muted">
        Start
        <input aria-label={`${q.label} — start`} type="time" value={a} disabled={disabled} onChange={(e) => set(e.target.value, b)} className={cx(FIELD, 'h-10 w-full')} />
      </label>
      <label className="flex flex-col gap-1 text-11 font-semibold text-ds-muted">
        End
        <input aria-label={`${q.label} — end`} type="time" value={b} disabled={disabled} onChange={(e) => set(a, e.target.value)} className={cx(FIELD, 'h-10 w-full')} />
      </label>
    </div>
  );
}

function Mark({ on, square }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex size-4.5 shrink-0 items-center justify-center border-2 transition-colors',
        square ? 'rounded-md' : 'rounded-full',
        on ? 'border-brand bg-brand text-on-brand' : 'border-line-strong bg-surface text-transparent',
      )}
    >
      {square ? <Icon name="check" size="var(--fs-10)" /> : <span className={cx('size-1.5 rounded-full', on ? 'bg-on-brand' : 'bg-transparent')} />}
    </span>
  );
}

function Choices({ q, value, onChange, disabled, multi }) {
  const picked = new Set(multi ? (value ?? []) : []);
  return (
    <div role={multi ? 'group' : 'radiogroup'} aria-label={q.label} className="flex flex-col gap-1.5">
      {(q.options ?? []).map((o) => {
        const on = multi ? picked.has(o) : value === o;
        return (
          <button
            key={o}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={on}
            disabled={disabled}
            onClick={() => {
              if (!multi) return onChange(on ? null : o);
              const next = new Set(picked);
              if (on) next.delete(o);
              else next.add(o);
              onChange((q.options ?? []).filter((x) => next.has(x)));
            }}
            className={cx(OPTION, on ? ON : OFF)}
          >
            <Mark on={on} square={multi} />
            <span className="min-w-0 flex-1">{o}</span>
          </button>
        );
      })}
    </div>
  );
}

function Dropdown({ q, value, onChange, disabled }) {
  return (
    <div className="relative">
      <select
        aria-label={q.label}
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        className={cx(FIELD, 'h-10 w-full appearance-none pr-9', !value && 'text-placeholder')}
      >
        <option value="">Choose…</option>
        {(q.options ?? []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" size="sm" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ds-muted" />
    </div>
  );
}

function Scale({ q, value, onChange, disabled }) {
  const { min, max } = scaleRange(q);
  const steps = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div className="flex flex-col gap-1.5">
      <div role="radiogroup" aria-label={q.label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((n) => {
          const on = Number(value) === n && value !== null && value !== '';
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${n}${n === min && q.min_label ? `, ${q.min_label}` : ''}${n === max && q.max_label ? `, ${q.max_label}` : ''}`}
              disabled={disabled}
              onClick={() => onChange(on ? null : n)}
              className={cx(
                'flex h-10 items-center justify-center rounded-lg border text-14 font-semibold tabular-nums transition-colors',
                on ? 'border-brand-fill bg-brand-fill text-on-brand' : 'border-line bg-surface text-heading hover:border-line-strong',
              )}
            >
              {n}
            </button>
          );
        })}
      </div>
      {q.min_label || q.max_label ? (
        <div className="flex justify-between gap-3 text-10 text-ds-muted">
          <span>{q.min_label}</span>
          <span className="text-right">{q.max_label}</span>
        </div>
      ) : null}
    </div>
  );
}

function Stars({ q, value, onChange, disabled }) {
  const { max } = scaleRange(q);
  const n = Number(value) || 0;
  return (
    <div role="radiogroup" aria-label={q.label} className="flex items-center gap-1">
      {Array.from({ length: max }, (_, i) => i + 1).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={n === s}
          aria-label={`${s} star${s === 1 ? '' : 's'}`}
          disabled={disabled}
          onClick={() => onChange(n === s ? null : s)}
          className={cx('flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-sunken', s <= n ? 'text-pending' : 'text-line-strong')}
        >
          <Icon name={s <= n ? 'star-fill' : 'star'} size="var(--fs-20)" />
        </button>
      ))}
      {n ? <span className="ml-1 text-12 tabular-nums text-ds-secondary">{n} of {max}</span> : null}
    </div>
  );
}

function sizeText(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* Pick → check type and size against the question → upload (private) with
   a progress bar → a chip with remove. `value` holds only finished uploads,
   as {url, name, size} — exactly what survey_submit_response takes. */
/* 28 Nov 2026 · every AI-read upload, in every survey: what was read is shown under the file and the rep can correct
   any value or line (no reason needed; a changed cell is marked, the AI's original stays with the file). The AI check's
   flags (lines that aren't Elbrit, a check that didn't pass, something not found) are listed under it with "Why?",
   which is required while any flag is there. Only Elbrit lines are shown when the lines were matched to Elbrit. */
/* the reader's own notes (the Elbrit summary, failed parts) are not values to show or correct */
const hideReadKey = (k) => k.startsWith('_') || k === 'elbrit_summary' || k === 'parts_failed' || k === 'unclear_why';
const readWord = (k) => String(k).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const showVal = (v) => (v === true ? 'Yes' : v === false ? 'No' : v == null ? '' : String(v));
const inr = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
/* 29 Nov 2026 · THE AI CHECK ON A FILE. What was read, to correct; every issue on its own spot in red — a value not
   found on its field, a line that isn't Elbrit on its row, a rule not met on the field it is about, the rest on the
   file — each with quick answers. A solved issue turns back to normal (green tick, or "edited" with the old value);
   Take action goes to each one still red (data-issue). No single "Why?" box any more. */
const QUICK = {
  row: ['Other company'],
  name: ['Billed via this distributor', 'Wrong file — I’ll replace it'],
  date: ['Older bill, still valid', 'Wrong file — I’ll replace it'],
  missing: ['Not on the file'],
  noelbrit: ['Not an Elbrit prescription', 'Wrong file — I’ll replace it'],
  failed: ['Photo not clear — I’ll replace it'],
  rule: ['Checked, it is fine', 'Wrong file — I’ll replace it'],
  erpName: ['Same, spelled differently', 'Wrong file — I’ll replace it'],
  erpMonth: ['Statement is for another month', 'Wrong file — I’ll replace it'],
};
const quickFor = (i) =>
  i.id.startsWith('erp:') ? (/month/.test(i.src || '') ? QUICK.erpMonth : QUICK.erpName) : i.at.list != null ? QUICK.row : i.id === 'file:noelbrit' ? QUICK.noelbrit : i.id === 'file:failed' ? QUICK.failed : i.id.startsWith('f:') ? QUICK.missing : /name/i.test(i.text) ? QUICK.name : /date/i.test(i.text) ? QUICK.date : QUICK.rule;

function IssueAnswer({ issue, disabled, onRes, compact = false }) {
  const [other, setOther] = useState(false);
  const chips = quickFor(issue);
  if (issue.solved) {
    return (
      <p className="flex items-center gap-1 text-11 font-medium text-success">
        <Icon name="check" size="var(--fs-10)" />
        {issue.res ? issue.res : 'Edited'}
        {issue.res && !disabled ? (
          <button type="button" onClick={() => onRes('')} className="ml-1 text-ds-muted underline">
            change
          </button>
        ) : null}
      </p>
    );
  }
  return (
    <div className={cx('flex flex-col gap-1', compact ? '' : 'pt-0.5')}>
      <p className="flex items-start gap-1 text-11 font-semibold text-danger-text">
        <Icon name="exclamation-circle" size="var(--fs-12)" className="mt-px shrink-0" />
        <span>{issue.text}</span>
      </p>
      {disabled ? null : (
        <div className="flex flex-wrap gap-1">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => onRes(c)} className="rounded-full border border-line-strong bg-surface px-2.5 py-1 text-11 font-medium text-heading hover:border-brand">
              {c}
            </button>
          ))}
          <button type="button" onClick={() => setOther((x) => !x)} className="rounded-full border border-dashed border-line-strong bg-surface px-2.5 py-1 text-11 font-medium text-ds-secondary">
            Other…
          </button>
        </div>
      )}
      {other && !disabled ? (
        <input
          type="text"
          placeholder="Say what it is"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.currentTarget.value.trim()) onRes(e.currentTarget.value.trim());
          }}
          onBlur={(e) => e.currentTarget.value.trim() && onRes(e.currentTarget.value.trim())}
          className="h-8 w-full rounded-md border border-danger-border bg-surface px-2 text-12 text-heading"
        />
      ) : null}
    </div>
  );
}

/* 29 Nov 2026 · `review`: the approver's copy (read only) — the rep's corrections in yellow, the lines removed */
/* 4 Dec 2026 · an AI-read value typed over by the approver, by its kind: a date gets the date picker (kept as
   dd/mm/yyyy, as read — no letters), a number takes only digits (and one point), anything else is text */
const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/;
function editInput(k, v, set) {
  const raw = v == null ? '' : String(v).trim();
  if (/date/i.test(k) || DMY.test(raw)) {
    const m = DMY.exec(raw);
    const y = m ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : '';
    const iso = m ? `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
    return {
      type: 'date',
      value: iso,
      onChange: (e) => {
        const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value);
        set(d ? `${d[3]}/${d[2]}/${d[1]}` : '');
      },
    };
  }
  if (typeof v === 'number' || /qty|quantity|tablets?|strips?|count|amount|rate|price|total|units?|\bnos?\b/i.test(k)) {
    return { type: 'text', inputMode: 'decimal', value: raw, placeholder: '0', onChange: (e) => set(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')) };
  }
  return { type: 'text', value: raw, placeholder: 'Not on the file', onChange: (e) => set(e.target.value) };
}

/* 4 Dec 2026 · edit: the approver's Edit — every value read is changed in place (tap it, type); slot(k): a value that
   brings its own control instead (a prescription's doctor: the rep's closest doctors and a search) */
export function AiCheck({ f, disabled, onPatch, onReplace, review = false, edit = false, slot = null }) {
  const ai = f.ai || {};
  const fields = ai.fields && typeof ai.fields === 'object' ? ai.fields : {};
  const issues = aiIssues(f);
  if (!Object.keys(fields).length && !issues.length) return null;
  const byId = Object.fromEntries(issues.map((i) => [i.id, i]));
  const onField = (k) => issues.filter((i) => i.at.field === k);
  const fileIssues = issues.filter((i) => i.at.file);
  const el = fields?.elbrit_summary && typeof fields.elbrit_summary === 'object' ? fields.elbrit_summary : null;
  const values = Object.entries(fields).filter(([k, v]) => !hideReadKey(k) && !/^check_/.test(k) && !Array.isArray(v) && (v == null || typeof v !== 'object'));
  const lists = Object.entries(fields).filter(([k, v]) => !hideReadKey(k) && Array.isArray(v) && v.some((x) => x && typeof x === 'object'));
  const was = (k, i, c) => (i == null ? ai.orig?.[k] : ai.orig?.[k]?.[i]?.[c]);
  const changed = (k, i, c) => !!ai.orig && String(was(k, i, c) ?? '') !== String((i == null ? fields[k] : fields[k]?.[i]?.[c]) ?? '');
  const setCell = (k, i, c, val) => onPatch((a) => ({ ...a, fields: { ...a.fields, [k]: a.fields[k].map((r, j) => (j === i ? { ...r, [c]: val } : r)) } }));
  const setRes = (id, val) => onPatch((a) => ({ ...a, res: { ...(a.res || {}), [id]: val } }));
  const setResMany = (ids, val) => onPatch((a) => ({ ...a, res: { ...(a.res || {}), ...Object.fromEntries(ids.map((id) => [id, val])) } }));
  const key = (i) => `${f.url}|${i.id}`;
  /* 29 Nov 2026 · the file's heading (name, date …) is shown, never typed into; one that is wrong needs a new file */
  const headBad = issues.some((i) => i.replace && !i.solved);
  const open = aiOpen(f).length;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-sunken px-2.5 py-2">
      <span className="flex items-center justify-between gap-2 text-10 font-semibold uppercase tracking-wide text-ds-muted">
        <span>Checked by the AI</span>
        {headBad && !disabled && onReplace ? (
          <button
            type="button"
            onClick={onReplace}
            className="-my-1 flex h-8 shrink-0 items-center gap-1 rounded-full border border-danger-border bg-surface px-2.5 text-11 font-semibold normal-case tracking-normal text-danger-text hover:bg-danger-wash"
          >
            <Icon name="refresh" size="var(--fs-10)" />
            Replace file
          </button>
        ) : review ? (
          aiEdits(f) ? (
            <span className="flex items-center gap-1.5 normal-case tracking-normal text-warning-text">
              <span aria-hidden="true" className="size-2.5 rounded-sm border border-warning bg-warning-wash" />
              Edited by the rep
            </span>
          ) : ai.state === 'clear' && !issues.length ? (
            <span className="flex items-center gap-1 normal-case tracking-normal text-success">
              <Icon name="check-circle" size="var(--fs-10)" />
              Looks right
            </span>
          ) : null
        ) : issues.length ? (
          <span className={cx('normal-case tracking-normal', open ? 'text-danger-text' : 'text-success')}>{open ? `${open} left to fix` : 'All fixed'}</span>
        ) : ai.state === 'clear' ? (
          <span className="flex items-center gap-1 normal-case tracking-normal text-success">
            <Icon name="check-circle" size="var(--fs-10)" />
            Looks right
          </span>
        ) : null}
      </span>

      {fileIssues.map((i) =>
        i.replace ? (
          <p key={i.id} data-issue={i.solved ? undefined : key(i)} className="relative flex items-center gap-1.5 rounded-md border border-line bg-surface py-2 pl-3 pr-2.5 text-12 font-semibold text-danger-text">
            <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-danger-text" />
            <Icon name="exclamation-circle" size="var(--fs-12)" className="shrink-0" />
            {i.text}
          </p>
        ) : (
          <div key={i.id} data-issue={i.solved ? undefined : key(i)} className={cx('flex flex-col gap-1 rounded-md border px-2.5 py-2', i.solved ? 'border-line bg-surface' : 'border-danger-border bg-danger-wash')}>
            <IssueAnswer issue={i} disabled={disabled} onRes={(v) => setRes(i.id, v)} />
          </div>
        ),
      )}

      {values.length ? (
        <dl className="flex flex-col divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">
          {values.slice(0, 20).map(([k, v]) => {
            const iss = onField(k).filter((x) => !x.solved);
            const bad = iss.length > 0;
            const none = v == null || String(v).trim() === '';
            return (
              /* 29 Nov 2026 · the label (and, when wrong, "· Not matching" in red) over the value; a thin red bar marks it */
              <div key={k} data-issue={bad ? key(iss[0]) : undefined} className="relative flex flex-col gap-0.5 px-2.5 py-1.5">
                {bad ? <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-danger-text" /> : null}
                <dt className="flex flex-wrap items-center gap-x-1 text-11 leading-4 text-ds-muted">
                  {readWord(k)}
                  {bad ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-danger-text">{iss[0].text}</span>
                    </>
                  ) : null}
                </dt>
                {slot && slot(k, v) ? (
                  slot(k, v)
                ) : edit && !disabled ? (
                  <dd>
                    <input
                      {...editInput(k, v, (val) => onPatch((a) => ({ ...a, orig: a.orig || { ...(a.fields || {}) }, fields: { ...a.fields, [k]: val } })))}
                      aria-label={readWord(k)}
                      className={cx(
                        '-mx-1 h-7 w-[calc(100%+8px)] rounded-md border border-transparent bg-transparent px-1 text-13 font-semibold text-heading placeholder:font-normal placeholder:text-ds-muted hover:border-line focus:border-brand-fill focus:bg-surface focus:outline-none',
                        changed(k) && 'bg-warning-wash',
                      )}
                    />
                  </dd>
                ) : (
                  <dd className={cx('break-words text-13 leading-5', none ? 'text-ds-muted' : 'font-semibold text-heading')}>{none ? 'Not on the file' : showVal(v)}</dd>
                )}
              </div>
            );
          })}
        </dl>
      ) : null}

      {lists.map(([k, all]) => {
        const allCols = [...new Set(all.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))].filter((c) => c !== 'elbrit_product' && c !== 'unclear_why').slice(0, 20);
        const rowIssue = (i) => byId[`r:${k}:${i}`];
        const openRows = all.map((_, i) => i).filter((i) => rowIssue(i) && !rowIssue(i).solved);
        /* 29 Nov 2026 · a blank cell is its own issue (red until typed in; then yellow = edited by the rep) */
        const cellIssue = (i, c) => byId[`c:${k}:${i}:${c}`];
        /* 3 Dec 2026 · Elbrit lines: what the file calls the product ("TELBRIT 40 STRIP 10S") goes small under the Elbrit
           product, not in a column of its own — so the numbers (tablets, sales, closing …) fit on a phone. It stays a
           column only while a line still has to have it filled in. */
        const nameCol = el ? allCols.find((c) => /product|medicine|item|drug|name/i.test(c) && !/doctor|distributor|party|customer/i.test(c)) : null;
        const cols = nameCol && !all.some((_, i) => cellIssue(i, nameCol) && !cellIssue(i, nameCol).solved) ? allCols.filter((c) => c !== nameCol) : allCols;
        const sub = nameCol && !cols.includes(nameCol) ? nameCol : null;
        const blankRows = all.map((_, i) => i).filter((i) => cols.some((c) => cellIssue(i, c) && !cellIssue(i, c).solved));
        /* 29 Nov 2026 · every line is shown, always (no folding: a line fixed never jumps out of view); Take action
           scrolls the table to the line */
        /* 29 Nov 2026 · a line that isn't an Elbrit product is removed (named under the table) */
        const shown = all.map((_, i) => i).filter((i) => all[i] && typeof all[i] === 'object' && (!el || all[i].elbrit_product)).slice(0, 300);
        /* 1 Dec 2026 · the lines the AI took out, each to answer (Not an Elbrit product / which Elbrit product) when the
           read carries Elbrit's product list; an older read just names them */
        const choices = el && Array.isArray(el.choices) ? [...el.choices].map(String).sort((a, b) => a.localeCompare(b)) : [];
        const origRows = Array.isArray(ai.orig?.[k]) ? ai.orig[k] : all;
        const outIdx = el ? all.map((_, i) => i).filter((i) => all[i] && typeof all[i] === 'object' && (choices.length ? !(origRows[i] && origRows[i].elbrit_product) : !all[i].elbrit_product)) : [];
        const removed = el && !choices.length ? outIdx.map((i) => all[i]) : [];
        const elCount = el ? all.filter((r) => r && r.elbrit_product).length : 0;
        /* 2 Dec 2026 · read-only (History, the approver): a key under the table when any cell was changed */
        return (
          <div key={k} className="flex flex-col gap-1">
            <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">
              {el ? `Elbrit lines · ${elCount} of ${all.filter(Boolean).length}${el.value != null ? ` · ${inr(el.value)}` : ''}` : `${all.filter(Boolean).length} ${all.filter(Boolean).length === 1 ? 'line' : 'lines'} read`}
            </span>
            <StickyGrid
              label={el ? 'Elbrit lines' : 'Lines read'}
              widths={[colWidth(el ? 'Elbrit product' : '#', el ? shown.map((i) => all[i].elbrit_product) : [String(all.length)], true), ...cols.map((c) => colWidth(readWord(c), shown.map((i) => all[i][c])))]}
              head={
                <tr>
                  <th className="sticky left-0 z-10 truncate border-b border-r border-line bg-sunken px-2 py-1 text-left font-medium text-ds-muted">{el ? 'Elbrit product' : '#'}</th>
                  {cols.map((c) => (
                    <th key={c} className="truncate border-b border-line bg-sunken px-2 py-1 text-left font-medium text-ds-muted">
                      {readWord(c)}
                    </th>
                  ))}
                </tr>
              }
            >
                <tbody>
                  {shown.map((i) => {
                    const ri = rowIssue(i);
                    const bad = ri && !ri.solved;
                    const done = ri && ri.solved;
                    const line = blankRows.includes(i);
                    return (
                      <Fragment key={i}>
                        <tr data-issue={bad ? key(ri) : undefined} className={cx('border-t border-line', bad || line ? 'bg-danger-wash' : done ? 'text-ds-muted' : '')}>
                          <td title={el ? [all[i].elbrit_product, sub ? all[i][sub] : ''].filter(Boolean).join(' · ') || undefined : undefined} className={cx('sticky left-0 z-10 max-w-[150px] truncate border-r border-line px-2 py-1 font-semibold', bad || line ? 'bg-danger-wash text-danger-text shadow-[inset_3px_0_0_var(--color-danger-text)]' : 'bg-surface text-heading')}>
                            {el ? all[i].elbrit_product || (bad ? 'Not Elbrit' : done ? ri.res || '—' : '—') : i + 1}
                            {sub && all[i][sub] != null && String(all[i][sub]).trim() ? <span className="block truncate text-10 font-normal leading-3 text-ds-muted">{String(all[i][sub])}</span> : null}
                          </td>
                          {cols.map((c) => {
                            const ci = cellIssue(i, c);
                            const blankBad = Boolean(ci && !ci.solved);
                            const ed = changed(k, i, c);
                            return (
                              <td key={c} data-issue={blankBad ? key(ci) : undefined} className="px-1 py-0.5">
                                {disabled ? (
                                  ed ? (
                                    /* 3 Dec 2026 · changed by the rep, read like a tracked change on one line: an amber edge, what
                                       the AI read struck out and faint, the rep's value in bold. Added (the AI read nothing): the
                                       edge and the value. Same height as every other cell — no boxes, no labels. */
                                    <span
                                      className="inline-flex items-baseline gap-1 whitespace-nowrap border-l-2 border-warning bg-warning-wash/60 py-0.5 pl-1.5 pr-1 leading-tight"
                                      title={String(was(k, i, c) ?? '').trim() ? `Changed by the rep · the AI read ${was(k, i, c)}` : 'Added by the rep · the AI read nothing here'}
                                    >
                                      {String(was(k, i, c) ?? '').trim() ? (
                                        <s className="text-11 text-ds-muted decoration-ds-muted/70">
                                          <span className="sr-only">was </span>
                                          {String(was(k, i, c))}
                                        </s>
                                      ) : (
                                        <span className="sr-only">added </span>
                                      )}
                                      <b className="text-12 font-semibold text-heading">{all[i][c] == null || String(all[i][c]) === '' ? '—' : String(all[i][c])}</b>
                                    </span>
                                  ) : (
                                    <span className="rounded px-1 text-heading">{all[i][c] == null ? '' : String(all[i][c])}</span>
                                  )
                                ) : (
                                  <input
                                    aria-label={`${readWord(c)}, line ${i + 1}`}
                                    aria-invalid={blankBad || undefined}
                                    value={all[i][c] == null ? '' : String(all[i][c])}
                                    placeholder={blankBad ? 'Enter' : undefined}
                                    title={ed ? `was: ${was(k, i, c) ?? ''}` : undefined}
                                    onChange={(e) => setCell(k, i, c, e.target.value)}
                                    className={cx(
                                      'h-7 w-full min-w-[56px] rounded border px-1 text-11 text-heading placeholder:text-danger-text',
                                      blankBad ? 'border-dashed border-danger-text bg-surface' : ed ? 'border-warning bg-warning-wash' : 'border-line bg-surface',
                                    )}
                                  />
                                )}
                              </td>
                            );
                          })}
                        </tr>
                        {bad ? (
                          <tr className="bg-danger-wash">
                            <td colSpan={cols.length + 1} className="px-2 pb-2">
                              <div className="sticky left-2 max-w-[300px]">
                                <IssueAnswer issue={ri} disabled={disabled} compact onRes={(v) => setRes(ri.id, v)} />
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
            </StickyGrid>
            {/* 1 Dec 2026 · the lines the AI took out, each answered: Not an Elbrit product, or which Elbrit product */}
            {choices.length && outIdx.length ? (
              <RemovedLines
                rows={outIdx.map((i) => {
                  const iss = byId[`p:${k}:${i}`];
                  return {
                    i,
                    name: iss?.name || ROW_LABEL(origRows[i] || all[i]),
                    detail: allCols.filter((c) => all[i][c] != null && String(all[i][c]).trim() !== '' && String(all[i][c]) !== (iss?.name || '')).slice(0, 3).map((c) => `${readWord(c)} ${all[i][c]}`).join(' · '),
                    answer: all[i].elbrit_product || (iss?.res === 'Not Elbrit' ? 'Not Elbrit' : ''),
                    issueKey: iss ? key(iss) : undefined,
                  };
                })}
                choices={choices}
                disabled={disabled}
                onPick={(ids, name) =>
                  onPatch((a) => ({ ...a, fields: { ...a.fields, [k]: a.fields[k].map((r, j) => (ids.includes(j) ? { ...r, elbrit_product: name } : r)) }, res: { ...(a.res || {}), ...Object.fromEntries(ids.map((j) => [`p:${k}:${j}`, `Elbrit · ${name}`])) } }))
                }
                onNot={(ids) =>
                  onPatch((a) => ({ ...a, fields: { ...a.fields, [k]: a.fields[k].map((r, j) => (ids.includes(j) ? { ...r, elbrit_product: null } : r)) }, res: { ...(a.res || {}), ...Object.fromEntries(ids.map((j) => [`p:${k}:${j}`, 'Not Elbrit'])) } }))
                }
                onClear={(ids) =>
                  onPatch((a) => ({ ...a, fields: { ...a.fields, [k]: a.fields[k].map((r, j) => (ids.includes(j) ? { ...r, elbrit_product: null } : r)) }, res: { ...(a.res || {}), ...Object.fromEntries(ids.map((j) => [`p:${k}:${j}`, ''])) } }))
                }
              />
            ) : null}
            {/* 29 Nov 2026 · the lines taken out (not Elbrit products): named, struck through, nothing to do */}
            {removed.length ? (
              <div className="flex flex-col gap-1 rounded-md border border-dashed border-line-strong px-2.5 py-1.5">
                <span className="text-10 font-semibold uppercase tracking-wide text-ds-muted">Not Elbrit · removed</span>
                <div className="flex flex-wrap gap-1">
                  {removed.map((r, n) => (
                    <span key={n} className="rounded-full bg-sunken px-2 py-0.5 text-11 text-ds-secondary line-through">
                      {String(Object.entries(r).find(([c, x]) => c !== 'elbrit_product' && typeof x === 'string' && /[A-Za-z]/.test(x))?.[1] || 'A line')}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* 1 Dec 2026 · THE PHOTO OF AN UPLOADED FILE: small on the question; a tap shows it bigger (Back or ✕ closes it).
   It comes from this phone (the copy just taken, or the one kept until Submit), else from the ERP as the person.
   A PDF, or a photo that can't be had, keeps its icon. */
const IMG_RX = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i;
const photoOf = new Map(); /* file address → a picture address on this phone, kept while the app is open */
/* 6 Dec 2026 · the picture of a file answered (the copy kept on this phone first, else the ERP's) — the question's
   thumbnail and a photo survey's card top share it */
export function useFilePhoto(f, api, keyOf) {
  const isImg = IMG_RX.test(f?.name || f?.url || '');
  const [src, setSrc] = useState(() => (f?.url && photoOf.get(f.url)) || null);
  useEffect(() => {
    if (!f?.url) {
      setSrc(null);
      return undefined;
    }
    if (!isImg || !f.url) return undefined;
    if (photoOf.has(f.url)) {
      setSrc(photoOf.get(f.url));
      return undefined;
    }
    let gone = false;
    (async () => {
      let blob = await keptFile(keyOf).catch(() => null);
      if (!blob && typeof api?.fileBlob === 'function') blob = await api.fileBlob(f.url).catch(() => null);
      if (!blob || gone || typeof URL?.createObjectURL !== 'function') return;
      const u = URL.createObjectURL(blob);
      photoOf.set(f.url, u);
      setSrc(u);
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f?.url]);
  /* loaded meanwhile by another view of the same file (the question's thumbnail): use it */
  const cached = f?.url ? photoOf.get(f.url) : null;
  return isImg ? src || cached || null : null;
}
function FilePhoto({ f, api, keyOf }) {
  const isImg = IMG_RX.test(f.name || f.url || '');
  const src = useFilePhoto(f, api, keyOf);
  const [open, setOpen] = useState(false);
  if (!src) {
    return (
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-md bg-sunken text-brand-text">
        <Icon name={/\.pdf$/i.test(f.name || '') ? 'file-pdf' : 'image'} size="sm" />
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`See the photo ${f.name || ''}`.trim()}
        className="relative size-11 shrink-0 overflow-hidden rounded-md border border-line bg-sunken hover:border-brand"
      >
        {/* a picture on this phone (blob:), not one Next can resize */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="size-full object-cover" />
        <span aria-hidden="true" className="absolute bottom-0.5 right-0.5 grid size-4 place-items-center rounded bg-surface/90 text-heading">
          <Icon name="search-plus" size="var(--fs-8)" />
        </span>
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen} backName="photo">
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport className="p-3">
            <Dialog.Popup className="gap-2 p-2">
              <div className="flex items-center gap-2 pl-1">
                <Dialog.Title className="min-w-0 flex-1 truncate text-12 font-semibold text-heading">{f.name || 'Photo'}</Dialog.Title>
                <Dialog.Close aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-md text-ds-muted hover:bg-sunken">
                  <Icon name="times" size="sm" />
                </Dialog.Close>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={f.name || 'Photo'} className="max-h-[70dvh] w-full rounded-md bg-sunken object-contain" />
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

/* 1 Dec 2026 · THE LINES THE AI TOOK OUT, each one to answer: "Not Elbrit", or which Elbrit product (the full list of
   Elbrit's products). One compact row per line; unanswered rows are marked in red. Tick several lines (or all) to answer
   them together; an answer shows with "change". */
const ROW_LABEL = (r) => (r && typeof r === 'object' ? String(Object.entries(r).find(([c, x]) => c !== 'elbrit_product' && c !== 'unclear_why' && typeof x === 'string' && /[A-Za-z]/.test(x))?.[1] || 'A line') : 'A line');
/* 1 Dec 2026 · WHICH ELBRIT PRODUCT: a small "Elbrit…" button; the list opens as the app's own sheet (from the bottom
   on a phone, centred on a desktop), with a search on top — it never spills out of the app like the browser's list did.
   A tap on a product picks it and closes; Back or ✕ closes without picking. */
function ElbritSelect({ choices, label, onPick, className, forWhat, children }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = t ? choices.filter((c) => c.toLowerCase().includes(t)) : choices;
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => {
          setQ('');
          setOpen(true);
        }}
        className={children ? className : cx('flex h-7 min-w-0 items-center justify-between gap-1 rounded-md border border-brand bg-brand-tint-weak pl-2 pr-1.5 text-11 font-semibold text-brand-text hover:bg-brand-tint', className)}
      >
        {children || (
          <>
            <span className="truncate">Elbrit product…</span>
            <Icon name="chevron-down" size="var(--fs-10)" className="shrink-0" />
          </>
        )}
      </button>
      <Sheet.Root open={open} onOpenChange={setOpen}>
        <Sheet.Popup surface="app">
          <Sheet.Header>
            <Sheet.Title>Which Elbrit product?</Sheet.Title>
            {forWhat ? <Sheet.Description>{forWhat}</Sheet.Description> : null}
            <Sheet.Close />
          </Sheet.Header>
          <Sheet.Toolbar>
            <Field size="lg" type="search" placeholder="Search Elbrit products…" value={q} onChange={setQ} aria-label="Search Elbrit products" prefix={<Icon name="search" size="sm" />} />
          </Sheet.Toolbar>
          <Sheet.Body>
            {list.length ? (
              <ul className="flex flex-col">
                {list.map((c) => (
                  <li key={c}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onPick(c);
                      }}
                      className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-line-subtle py-2 text-left text-13 font-semibold text-heading hover:text-brand-text"
                    >
                      <span className="min-w-0 truncate">{c}</span>
                      <Icon name="chevron-right" size="var(--fs-10)" className="shrink-0 text-ds-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-10 text-center text-12 text-ds-muted">No Elbrit product matches “{q}”.</p>
            )}
          </Sheet.Body>
        </Sheet.Popup>
      </Sheet.Root>
    </>
  );
}
/* 3 Dec 2026 · NOT MATCHED TO ELBRIT, the new look (the user's canvas). Each line is one row: its name and amount on
   the left, one slim grey switch on the right — "Elbrit ▾" (opens the product list) | "Not Elbrit". Nothing is red or
   blue until a side is picked; the picked side turns white (✓ product in green, ✕ Not Elbrit in red), and tapping it
   again changes it (the product opens the list, Not Elbrit takes the answer off). "Select" in the heading shows only the
   lines still to do, each with a tick box, and one action at the bottom: Not Elbrit for all ticked — with Undo. */
function RemovedLines({ rows, choices, disabled, onPick, onNot, onClear }) {
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState([]);
  const [undo, setUndo] = useState(null);
  const todo = rows.filter((r) => !r.answer);
  const picked = sel.filter((i) => todo.some((r) => r.i === i));
  const all = todo.length > 0 && picked.length === todo.length;
  const choosing = picking && !disabled && todo.length > 0;
  const toggle = (i) => setSel((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]));
  const stop = () => {
    setPicking(false);
    setSel([]);
  };
  useEffect(() => {
    if (!undo) return undefined;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);
  useEffect(() => {
    if (!choosing) return undefined;
    const esc = (e) => e.key === 'Escape' && stop();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [choosing]);
  const markAll = () => {
    if (!picked.length) return;
    onNot(picked);
    setUndo({ ids: picked, n: picked.length });
    stop();
  };
  const seg = 'flex h-8 min-w-0 items-center justify-center gap-1 rounded-md px-2.5 text-12 transition-colors';
  const bar = (choosing || undo) && typeof document !== 'undefined'
    ? createPortal(
        <div data-surface="app" className="fixed inset-x-3 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-heading py-2 pl-2 pr-2 text-surface shadow-lg" style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }} role={choosing ? 'toolbar' : 'status'} aria-label={choosing ? 'Ticked lines' : undefined}>
          {choosing ? (
            <>
              <button type="button" aria-label="Stop selecting" onClick={stop} className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-surface/10">
                <Icon name="x" size="sm" />
              </button>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <b className="truncate text-13 font-semibold">{picked.length} selected</b>
                <span className="truncate text-11 opacity-75">of {todo.length} to do</span>
              </span>
              <button type="button" onClick={markAll} disabled={!picked.length} title={picked.length ? undefined : 'Tick a line first'} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-surface px-3 text-13 font-semibold text-danger-text disabled:cursor-not-allowed disabled:opacity-50">
                <Icon name="x" size="var(--fs-11)" />
                Not Elbrit
              </button>
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate pl-2 text-13">
                {undo.n} marked Not Elbrit
              </span>
              <button
                type="button"
                onClick={() => {
                  onClear(undo.ids);
                  setUndo(null);
                }}
                className="h-9 shrink-0 rounded-lg px-3 text-13 font-semibold text-surface underline-offset-2 hover:underline"
              >
                Undo
              </button>
            </>
          )}
        </div>,
        document.body,
      )
    : null;
  const shown = choosing ? todo : rows;
  return (
    <div className="flex flex-col overflow-hidden rounded-md border border-line bg-surface">
      <div className="flex min-h-9 items-center gap-2 border-b border-line py-1 pl-2.5 pr-1">
        <span className="min-w-0 flex-1 truncate text-10 font-semibold uppercase tracking-wide text-ds-muted">
          Not matched to Elbrit · {choosing ? `${todo.length} to do` : rows.length}
        </span>
        {choosing ? (
          <button type="button" onClick={() => setSel(all ? [] : todo.map((r) => r.i))} className="h-7 shrink-0 rounded-md px-2 text-11 font-semibold text-brand-text hover:bg-brand-tint-weak">
            {all ? 'Clear all' : 'Select all'}
          </button>
        ) : (
          <>
            <span className={cx('shrink-0 text-11 font-semibold', todo.length ? 'text-danger-text' : 'text-success')}>{todo.length ? `${todo.length} to do` : 'All done'}</span>
            {!disabled && todo.length > 1 ? (
              <button type="button" onClick={() => setPicking(true)} className="h-7 shrink-0 rounded-md px-2 text-11 font-semibold text-brand-text hover:bg-brand-tint-weak">
                Select
              </button>
            ) : (
              <span className="w-1.5 shrink-0" />
            )}
          </>
        )}
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {shown.map((r) => {
          const name = (
            <span className="flex min-w-0 flex-1 flex-col" title={r.detail ? `${r.name} · ${r.detail}` : r.name}>
              <span className="truncate text-13 font-semibold leading-5 text-heading">{r.name}</span>
              {r.detail ? <span className="truncate text-11 leading-4 text-ds-muted">{r.detail}</span> : null}
            </span>
          );
          if (choosing) {
            const on = sel.includes(r.i);
            return (
              <li key={r.i} data-issue={r.issueKey}>
                <label className={cx('flex min-h-12 cursor-pointer items-center gap-2.5 px-2.5 py-1.5', on ? 'bg-brand-tint-weak' : '')}>
                  <input type="checkbox" checked={on} onChange={() => toggle(r.i)} className="size-[18px] shrink-0 cursor-pointer accent-brand" />
                  {name}
                </label>
              </li>
            );
          }
          const isNot = r.answer === 'Not Elbrit';
          const isEl = Boolean(r.answer) && !isNot;
          const on = 'bg-surface font-semibold shadow-sm ring-1';
          const off = r.answer ? 'font-medium text-ds-muted hover:text-heading' : 'font-semibold text-heading hover:bg-surface/70';
          return (
            <li key={r.i} data-issue={!r.answer ? r.issueKey : undefined} className="flex min-h-12 items-center gap-2 py-1.5 pl-2.5 pr-1.5">
              {name}
              {disabled ? (
                <span className={cx('max-w-[55%] shrink-0 truncate text-12 font-semibold', isNot ? 'text-danger-text' : isEl ? 'text-success' : 'text-ds-muted')}>{r.answer || '—'}</span>
              ) : (
                <div role="group" aria-label={`${r.name} is`} className="flex min-w-0 max-w-[62%] shrink-0 items-center gap-0.5 rounded-lg bg-sunken p-0.5">
                  <ElbritSelect choices={choices} label={isEl ? `${r.answer}. Change the Elbrit product for ${r.name}` : `Elbrit product for ${r.name}`} forWhat={`For “${r.name}”${r.detail ? ` · ${r.detail}` : ''}`} onPick={(nm) => onPick([r.i], nm)} className={cx(seg, isEl ? `${on} text-success ring-success-border` : off)}>
                    {isEl ? (
                      <>
                        <Icon name="check" size="var(--fs-11)" className="shrink-0" />
                        <span className="truncate">{r.answer}</span>
                      </>
                    ) : (
                      <>
                        Elbrit
                        <Icon name="chevron-down" size="var(--fs-10)" className="shrink-0" />
                      </>
                    )}
                  </ElbritSelect>
                  <button type="button" aria-pressed={isNot} onClick={() => (isNot ? onClear([r.i]) : onNot([r.i]))} className={cx(seg, 'shrink-0', isNot ? `${on} text-danger-text ring-danger-border` : off)}>
                    {isNot ? <Icon name="x" size="var(--fs-11)" className="shrink-0" /> : null}
                    Not Elbrit
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {bar}
    </div>
  );
}

/* 29 Nov 2026 · a column's width from its heading and the longest value in it (11px text), so the pinned heading and
   the lines below line up exactly */
function colWidth(head, vals, first = false) {
  const long = Math.max(String(head || '').length * 6, ...vals.map((v) => Math.min(26, String(v ?? '').length) * 6.6));
  return Math.round(Math.min(first ? 170 : 150, Math.max(first ? 44 : 72, long + 22)));
}
/* 29 Nov 2026 · A TABLE WHOSE HEADING ROW STAYS IN VIEW. The lines scroll sideways in their own box, and a box that
   scrolls sideways can't pin its heading to the page — so the heading is its own copy, pinned to the top of the page
   while the table is on screen (it goes with the table once the table's end scrolls past) and moved sideways with the
   lines. The first column (the Elbrit product) stays pinned on the left in both. */
function StickyGrid({ widths, head, label, children }) {
  const headRef = useRef(null);
  const total = widths.reduce((a, b) => a + b, 0);
  const cols = (
    <colgroup>
      {widths.map((w, i) => (
        <col key={i} style={{ width: w }} />
      ))}
    </colgroup>
  );
  const fit = { width: total, minWidth: '100%', tableLayout: 'fixed' };
  return (
    <div className="flex flex-col">
      <div ref={headRef} aria-hidden="true" className="sticky top-0 z-30 overflow-hidden rounded-t-md border border-line bg-sunken shadow-[0_2px_4px_-2px_rgb(0_0_0/0.12)]">
        <table className="border-collapse text-11" style={fit}>
          {cols}
          <thead>{head}</thead>
        </table>
      </div>
      <div
        onScroll={(e) => {
          if (headRef.current) headRef.current.scrollLeft = e.currentTarget.scrollLeft;
        }}
        className="overflow-x-auto overscroll-x-contain rounded-b-md border border-t-0 border-line bg-surface"
      >
        <table aria-label={label} className="border-collapse text-11" style={fit}>
          {cols}
          <thead className="sr-only">{head}</thead>
          {children}
        </table>
      </div>
    </div>
  );
}

/* 28 Nov 2026 · pharmacy mapping: after the pharmacy, the rep chooses the distributor that serves it — those with the
   pharmacy's PIN first, then the HQ's (distributors have no map point in the ERP); "Not sure / another one" is allowed */
function ServingPicker({ value, onChange, disabled, api, response }) {
  const pin = (String(value?.address || '').match(/\b\d{6}\b/) || [''])[0];
  const [list, setList] = useState(null);
  useEffect(() => {
    let gone = false;
    if (disabled || typeof api?.servingDistributors !== 'function') return undefined;
    setList(null);
    api
      .servingDistributors({ response, pin })
      .then((r) => !gone && setList(Array.isArray(r?.items) ? r.items : []))
      .catch(() => !gone && setList([]));
    return () => {
      gone = true;
    };
  }, [api, response, pin, disabled]);
  const sv = value?.serving;
  const pick = (x) => onChange({ ...value, serving: x });
  if (disabled) return sv ? <p className="text-12 text-heading">Serving distributor: <b>{sv.none ? 'Not sure / another one' : sv.label || sv.customer}</b></p> : null;
  return (
    /* 29 Nov 2026 · data-need: Take action stops here while no distributor is chosen */
    <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Which distributor serves it?" data-need={value?.serving ? undefined : '1'}>
      <span className="text-13 font-semibold text-heading">
        Which distributor serves it? <span className="text-danger-text">*</span>
      </span>
      {list === null ? <span className="text-11 text-ds-muted">Finding the distributors for {pin ? `PIN ${pin}` : 'this area'}…</span> : null}
      {(list || []).map((x) => {
        const on = sv && !sv.none && sv.customer === x.customer;
        return (
          <button key={x.customer} type="button" role="radio" aria-checked={!!on} onClick={() => pick({ customer: x.customer, label: x.label, why: x.why })}
            className={cx('flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-1.5 text-left', on ? 'border-brand bg-brand-tint-weak' : 'border-line bg-surface hover:border-line-strong')}>
            <span className={cx('size-4 shrink-0 rounded-full border', on ? 'border-[5px] border-brand' : 'border-line-strong')} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-13 font-semibold text-heading">{x.label}</span>
              <span className="text-11 text-ds-muted">{[x.pin && `PIN ${x.pin}`, x.hq].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="shrink-0 text-10 font-semibold text-ds-muted">{x.why}</span>
          </button>
        );
      })}
      {list !== null ? (
        <button type="button" role="radio" aria-checked={!!sv?.none} onClick={() => pick({ none: 1 })}
          className={cx('flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-1.5 text-left', sv?.none ? 'border-brand bg-brand-tint-weak' : 'border-line bg-surface hover:border-line-strong')}>
          <span className={cx('size-4 shrink-0 rounded-full border', sv?.none ? 'border-[5px] border-brand' : 'border-line-strong')} />
          <span className="text-13 text-heading">{list.length ? 'Not sure / another one' : 'No distributor found here: not sure / another one'}</span>
        </button>
      ) : null}
    </div>
  );
}

/* 28 Nov 2026 · what the phone keeps of a file's AI read (right after the read, or the saved one fetched later) */
function aiOfRead(read) {
  /* a file the AI couldn't read is that first (its state is "clerk" too) */
  if (read && read.readable === false) return { state: read.state || '', why: read.reason || read.why || '', redo: 0, unreadable: 1 };
  if (read && (read.state || read.fields))
    return {
      state: read.state || '',
      why: read.why || '',
      redo: read.redo ? 1 : 0,
      ...(read.fields ? { fields: read.fields, orig: JSON.parse(JSON.stringify(read.fields)) } : {}),
      /* 29 Nov 2026 · the survey's mapping: fields the rep can't change, and what the ERP has for the ones it checks */
      ...(read.erp && typeof read.erp === 'object' ? { erp: read.erp } : {}),
      ...(Array.isArray(read.lock) && read.lock.length ? { lock: read.lock } : {}),
    };
  if (read && read.readable === false) return { state: '', why: read.reason || '', redo: 0, unreadable: 1 };
  if (read && read.skipped && /no AI on this question|reader off|not a photo or PDF/i.test(String(read.skipped))) return { skipped: 1 };
  return { failed: 1 }; // no answer in time, or the reader failed: the rep says what the file shows
}
/* 29 Nov 2026 · an AI result landing on a file (not the rep's own change): the form saves it to the draft straight away
   (no "Leave this form?"), so opening the form again shows the result, not the check running again */
export const AiLandCtx = createContext(null);
/* 5 Dec 2026 · the form's Submit (SubjectForm): { submit, ready, busy } — a table of the rep's distributors that is the
   whole form sends it from its last card's ✓ */
export const FormSubmitCtx = createContext(null);
/* what each job last said, and how far its bar got: the form opened again carries on from there, not from 0% */
const jobSeen = new Map();
const jobBar = new Map();
/* who watches a job now: each form that opens with it takes it over (a higher number); a watcher left by a form closed
   earlier then stops, so it never writes an older list of files over a newer one */
const jobOwner = new Map();
let jobSeq = 0;
export const takeJobs = (jobs) => {
  jobSeq += 1;
  jobs.forEach((j) => jobOwner.set(j, jobSeq));
  return jobSeq;
};
/* 29 Nov 2026 · the form closed while a file is checked: its jobs are watched on, and the result is put on the file in
   the draft (through the form's own answer path, which writes to the draft once the form is closed) */
function watchAfterClose(api, jobs, apply) {
  const seq = takeJobs(jobs);
  const left = new Set(jobs);
  const until = Date.now() + JOB_WAIT_MS;
  const look = () => {
    [...left].forEach((j) => jobOwner.get(j) !== seq && left.delete(j));
    if (!left.size || Date.now() > until) return;
    Promise.all([...left].map((j) => Promise.resolve(api.aiJobStatus(j)).catch(() => null).then((st) => [j, st]))).then((got) => {
      const done = {};
      for (const [j, st] of got) {
        if (jobOwner.get(j) !== seq) continue;
        if (st) jobSeen.set(j, st);
        if (st && (st.status === 'Done' || st.status === 'Failed')) done[j] = st.status === 'Done' && st.result ? st.result : { failed: 1 };
      }
      if (Object.keys(done).length) {
        Object.keys(done).forEach((j) => left.delete(j));
        apply(done);
      }
      if (left.size) setTimeout(look, 4000);
    });
  };
  setTimeout(look, 2000);
}
/* how long a saved-for-later file's read may still be running on the server (then: "the check didn't finish") */
const SAVED_WAIT_MS = 300000;

/* 29 Nov 2026 · THE AI CHECK'S PROGRESS, AS IT REALLY IS. The server says which step the check is on (preparing the
   file, reading it with the AI part by part — four parts at a time —, matching Elbrit's products, checking with the
   ERP) and what it is reading (a PDF's text or a sheet: ~80 s a round; a photo: ~20 s). The bar stands on the real step
   and, while a step runs, moves at that pace — so it neither races ahead nor sits still; a part the server finishes
   moves it on at once. Under it: which part, the real time taken, and what the parts read so far found. */
const AI_STEPS = {
  queued: { label: 'Starting the AI check', at: 2, to: 8, s: 6 },
  prepare: { label: 'Preparing the file', at: 9, to: 15, s: 8 },
  read: { label: 'Reading with AI', at: 16, to: 80 },
  match: { label: 'Matching Elbrit products', at: 82, to: 89, s: 4 },
  erp: { label: 'Checking with the ERP', at: 90, to: 97, s: 5 },
};
const AI_ROUND_S = { text: 60, image: 20 };
export function aiStage(st) {
  const key = st?.stage && AI_STEPS[st.stage] ? st.stage : !st || st.status === 'Queued' ? 'queued' : 'read';
  const step = AI_STEPS[key];
  const total = Math.max(1, Number(st?.parts_total) || 1);
  const done = Math.min(total, Math.max(0, Number(st?.parts_done) || 0));
  if (key !== 'read') return { key, label: step.label, from: step.at, to: step.to, secs: step.s, total, done };
  /* 30 Nov 2026 · READING, PART BY PART: each part is its own stretch of the bar (the parts read so far are full); the
     part being read fills only part of its stretch (see JobProgress) — the number moves for real when a part is done */
  const share = (step.to - step.at) / total;
  const from = step.at + share * done;
  return { key, label: step.label, from, to: Math.min(step.to, from + share), secs: AI_ROUND_S[st?.kind] || AI_ROUND_S.text, total, done, share };
}
/* within a step: steady to 90% of its stretch over its expected time, then only a slow creep (never past it) */
export const aiWithin = (dt, secs) => (dt < secs ? 0.85 * (dt / secs) : 0.85 + 0.13 * (1 - Math.exp(-(dt - secs) / (2 * secs))));
function JobProgress({ st, id = '' }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const stage = aiStage(st);
  const own = useRef({ key: '', since: 0, p: 0 });
  /* this job's bar, kept across the form closing and opening again */
  if (id && !jobBar.has(id)) jobBar.set(id, own.current);
  const mark = id ? { current: jobBar.get(id) } : own;
  const sig = `${stage.key}|${stage.done}`;
  if (mark.current.key !== sig) {
    /* reading: when it started, and how long the first part took (the parts are read side by side, four at a time) */
    if (stage.key === 'read' && !mark.current.readAt) mark.current.readAt = now;
    if (stage.key === 'read' && stage.done > 0 && !mark.current.first && mark.current.readAt) mark.current.first = (now - mark.current.readAt) / 1000;
    Object.assign(mark.current, { key: sig, since: now });
  }
  const dt = (now - mark.current.since) / 1000;
  const reading0 = stage.key === 'read';
  /* 30 Nov 2026 · READING, AS IT REALLY GOES: the parts out at once (up to four) fill steadily over the time a part takes
     (the first one's real time, once one is done), up to 85% of theirs; every part read counts in full at once */
  const tRead = mark.current.readAt ? (now - mark.current.readAt) / 1000 : dt;
  const partSecs = Math.max(8, mark.current.first ? mark.current.first * 1.15 : stage.secs || 10);
  const inflight = Math.min(4, Math.max(0, stage.total - stage.done));
  const target = reading0
    ? 16 + 64 * ((stage.done + inflight * 0.85 * Math.min(1, tRead / partSecs)) / Math.max(1, stage.total))
    : stage.from + (stage.to - stage.from) * aiWithin(dt, stage.secs || 10);
  /* eased: it catches up at most ~4% a second (a part read early speeds it up — no leap) */
  const goal = Math.min(target, 99);
  if (goal > mark.current.p) mark.current.p = Math.min(goal, mark.current.p + 2);
  const pct = Math.round(mark.current.p);
  const reading = stage.key === 'read';
  /* 30 Nov 2026 · past the expected time it says so (the shine keeps moving) */
  const slow = reading ? tRead > partSecs * 2 : dt > (stage.secs || 10) * 2;
  const head = st?.found?.head && typeof st.found.head === 'object' ? Object.values(st.found.head).filter(Boolean) : [];
  const lines = Number(st?.found?.lines) || 0;
  const found = [...head.slice(0, 2), lines ? `${lines} ${lines === 1 ? 'line' : 'lines'}` : ''].filter(Boolean).join(' · ');
  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-sunken px-2.5 py-2">
      <div className="flex items-center gap-2">
        <Icon name="spinner pi-spin" size="sm" className="shrink-0 text-brand-text" />
        <span className="min-w-0 flex-1 truncate text-12 font-semibold text-heading" aria-live="polite">
          {stage.label}
          {slow ? <span className="font-normal text-ds-muted"> · taking longer than usual</span> : null}
        </span>
        <span className="shrink-0 text-13 font-bold tabular-nums text-brand-text">{pct}%</span>
      </div>
      <div role="progressbar" aria-label="AI check" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}%, ${stage.label}${slow ? ', still working' : ''}`} className="relative h-2 w-full overflow-hidden rounded-full bg-surface">
        <div className="h-full w-full origin-left rounded-full bg-brand transition-transform duration-700 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${mark.current.p / 100})` }} />
        {/* a light sweeping through the filled part: it is working, even while the number holds */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden rounded-full motion-reduce:hidden" style={{ width: `${mark.current.p}%` }}>
          <div className="ai-shine absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
        </div>
        <style>{'@keyframes aiShine{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}.ai-shine{animation:aiShine 1.6s ease-in-out infinite}'}</style>
      </div>
      <div className="flex items-center gap-2 text-11 text-ds-muted">
        {/* the parts: read ones filled, the ones being read now pulsing */}
        <span className="flex items-center gap-1" aria-hidden="true">
          {Array.from({ length: Math.min(stage.total, 12) }, (_, n) => (
            <span
              key={n}
              className={cx(
                'h-1.5 w-3.5 rounded-full',
                n < stage.done || !['queued', 'prepare', 'read'].includes(stage.key) ? 'bg-brand' : reading && n < stage.done + 4 ? 'animate-pulse bg-brand/40' : 'bg-line-strong',
              )}
            />
          ))}
        </span>
        <span className="tabular-nums">{['queued', 'prepare', 'read'].includes(stage.key) ? `${stage.done} of ${stage.total} ${stage.total === 1 ? 'part' : 'parts'} read` : `All ${stage.total} read`}</span>
      </div>
      {found ? (
        <p className="min-w-0 truncate text-11 text-ds-muted">
          <span className="font-semibold text-ds-secondary">Found: </span>
          {found}
        </p>
      ) : null}
    </div>
  );
}

function FileUpload({ q, value, onChange, disabled, onUpload, api, response }) {
  const rules = fileRules(q);
  const files = value ?? [];
  const inputRef = useRef(null);
  const [ups, setUps] = useState([]); // { id, name, size, progress, error }
  /* 23 Nov 2026: a file the AI could not read (blurry, dark, cut off): { url: reason }.
     The only thing the rep is ever told about the AI read. */
  const [unread, setUnread] = useState({});
  /* 26 Nov 2026: files the AI is still reading ({ url: true }) — the file is already in the answer */
  const [reading, setReading] = useState({});
  /* a one-file question: Replace swaps the file (the box no longer just disappears) */
  const replaceRef = useRef(false);
  const busy = ups.some((u) => !u.error);
  const room = rules.maxFiles - files.length - ups.filter((u) => !u.error).length;
  const valueRef = useRef(files);
  valueRef.current = files;
  const landed = useContext(AiLandCtx);
  const landRef = useRef(null);
  landRef.current = { landed, onChange, api };

  /* 28 Nov 2026 · a file still marked "being checked" that this screen isn't waiting for (saved for later while it
     was read, then opened again): the read kept on the response is fetched — again every 10 s while it may still be
     running; after SAVED_WAIT_MS it counts as not finished (the rep says why, or replaces the file). Before, the file
     stayed "checking…" and Submit stayed shut. */
  const staleOf = (f) => Boolean(f?.reading && !f.ai && !f.job && !reading[f.url]);
  const staleKey = files.filter(staleOf).map((f) => f.url).join('|');
  useEffect(() => {
    if (!staleKey) return undefined;
    let gone = false;
    let timer = 0;
    const look = () => {
      const now = valueRef.current.filter(staleOf);
      if (!now.length) return;
      Promise.all(
        now.map((f) =>
          (typeof api?.savedRead === 'function' && response ? api.savedRead({ response, question: q.id, file_url: f.url }) : Promise.resolve({ failed: 1 }))
            .catch(() => ({ pending: 1 }))
            .then((r) => [f, r]),
        ),
      ).then((got) => {
        if (gone) return;
        const done = {};
        for (const [f, r] of got) {
          if (r && !r.pending) done[f.url] = r;
          else if (Date.now() - Number(f.reading || 0) > SAVED_WAIT_MS) done[f.url] = { failed: 1 };
        }
        const urls = Object.keys(done);
        if (urls.length) {
          urls.forEach((u) => done[u].readable === false && setUnread((m) => ({ ...m, [u]: done[u].reason || 'The file could not be read.' })));
          landed?.();
          onChange(
            valueRef.current.map((x) => {
              if (!done[x.url] || x.ai) return x;
              const rest = { ...x };
              delete rest.reading;
              return { ...rest, ai: aiOfRead(done[x.url]) };
            }),
          );
        }
        if (got.some(([f]) => !done[f.url])) timer = setTimeout(look, 10000);
      });
    };
    look();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staleKey]);

  /* 3 Dec 2026 · a file already sent (a returned answer opened to fix): it comes back with only what was sent (its
     `check`), so the AI check was gone. The read the ERP kept is fetched once and put back on the file with the
     corrections already made on it — the rep's, and an approver's from Edit and approve — so the AI check shows as it
     was sent and can be changed again. */
  const sentOf = (f) => Boolean(q?.ai?.schema && f?.url && !f.ai && !f.job && !aiReading(f));
  const sentKey = files.filter(sentOf).map((f) => f.url).join('|');
  useEffect(() => {
    if (!sentKey || !response || typeof api?.savedRead !== 'function') return undefined;
    let gone = false;
    const now = valueRef.current.filter(sentOf);
    Promise.all(now.map((f) => Promise.resolve(api.savedRead({ response, question: q.id, file_url: f.url })).catch(() => null).then((r) => [f.url, r]))).then((got) => {
      if (gone) return;
      const done = {};
      for (const [u, r] of got) if (r && !r.pending && !r.failed && (r.fields || r.readable === false)) done[u] = r;
      if (!Object.keys(done).length) return;
      landed?.();
      onChange(
        valueRef.current.map((x) => {
          const r = done[x.url];
          if (!r || x.ai) return x;
          const back = r.fields ? reviewFile(x, r) : null;
          return { ...x, ai: { ...aiOfRead(r), ...(back ? back.ai : {}) } };
        }),
      );
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentKey, response]);

  /* 29 Nov 2026 · files checked as a job on our server (f.job): while this screen is open it keeps the check going
     (api.aiJobRun, a call held open) and asks how far it is every 3 s; once the rep has left, the ERP's every-minute
     tick runs it. The result lands on the file as before (aiOfRead). */
  const [prog, setProg] = useState({});
  const runRef = useRef({});
  const jobKey = files.filter((f) => f?.job && !f.ai).map((f) => f.url).join('|');
  useEffect(() => {
    if (!jobKey || typeof api?.aiJobStatus !== 'function') return undefined;
    let gone = false;
    let timer = 0;
    takeJobs(valueRef.current.filter((f) => f?.job && !f.ai).map((f) => f.job));
    const fire = (job) => {
      if (runRef.current[job] || typeof api.aiJobRun !== 'function') return;
      runRef.current[job] = true;
      Promise.resolve(api.aiJobRun(job))
        .catch(() => null)
        .finally(() => {
          delete runRef.current[job];
        });
    };
    const look = () => {
      const now = valueRef.current.filter((f) => f?.job && !f.ai);
      if (!now.length) return;
      Promise.all(now.map((f) => Promise.resolve(api.aiJobStatus(f.job)).catch(() => null).then((st) => [f, st]))).then(async (got) => {
        if (gone) return;
        /* 30 Nov 2026 · whatever happens below, the next check is set (an error used to stop them, and the bar froze) */
        let again = true;
        try {
        const done = {};
        const p = {};
        for (const [f, st] of got) {
          if (st) jobSeen.set(f.job, st);
          if (st && (st.status === 'Done' || st.status === 'Failed')) done[f.url] = st.status === 'Done' && st.result ? st.result : { failed: 1 };
          else if (st && st.status === 'Missing') done[f.url] = { missing: 1 };
          else if (Date.now() - Number(f.reading || 0) > JOB_WAIT_MS) done[f.url] = { failed: 1 };
          else {
            if (st) p[f.url] = st;
            if (st && ((st.status === 'Queued' && Date.now() - Number(f.reading || 0) > 8000) || (st.status === 'Reading' && Number(st.beat_age) > 90))) fire(f.job);
          }
        }
        if (Object.keys(p).length) setProg((m) => ({ ...m, ...p }));
        for (const [u, r] of Object.entries(done)) {
          if (!r.missing) continue;
          const kept = typeof api?.savedRead === 'function' && response ? await api.savedRead({ response, question: q.id, file_url: u }).catch(() => null) : null;
          done[u] = kept && !kept.pending && !kept.failed ? kept : { failed: 1 };
        }
        const urls = Object.keys(done);
        if (urls.length) {
          urls.forEach((u) => done[u].readable === false && setUnread((m) => ({ ...m, [u]: done[u].reason || 'The file could not be read.' })));
          landed?.();
          onChange(
            valueRef.current.map((x) => {
              if (!done[x.url] || x.ai) return x;
              const rest = { ...x };
              delete rest.reading;
              return { ...rest, ai: aiOfRead(done[x.url]) };
            }),
          );
        }
        again = got.some(([f]) => !done[f.url]);
        } catch {
          again = true;
        } finally {
          if (again && !gone) timer = setTimeout(look, 2000);
        }
      });
    };
    look();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobKey]);

  /* the form closes while a file is still checked: the check is watched on and its result kept on the file */
  useEffect(
    () => () => {
      const { api: a, onChange: put, landed: land } = landRef.current || {};
      const left = valueRef.current.filter((f) => f?.job && !f.ai);
      if (!left.length || typeof a?.aiJobStatus !== 'function' || typeof put !== 'function') return;
      watchAfterClose(
        a,
        left.map((f) => f.job),
        (done) => {
          land?.();
          put(
            valueRef.current.map((x) => {
              if (!x?.job || !done[x.job] || x.ai) return x;
              const rest = { ...x };
              delete rest.reading;
              return { ...rest, ai: aiOfRead(done[x.job]) };
            }),
          );
        },
      );
    },
    [],
  );

  const start = (list, replace) => {
    for (const file of list) {
      const id = `${Date.now()}-${Math.random()}`;
      const problem = fileProblem(q, file);
      if (problem) {
        setUps((u) => [...u, { id, name: file.name, size: file.size, error: problem }]);
        continue;
      }
      setUps((u) => [...u, { id, name: file.name, size: file.size, progress: 0 }]);
      onUpload(file, (p) => setUps((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x))), q)
        .then((res) => {
          setUps((u) => u.filter((x) => x.id !== id));
          /* the photo just taken shows at once (a preview never stops the upload) */
          try {
            if ((IMG_RX.test(file.name || '') || /^image\//.test(file.type || '')) && typeof URL.createObjectURL === 'function') photoOf.set(res.file_url, URL.createObjectURL(file));
          } catch {
            /* no preview */
          }
          if (res.read && res.read.readable === false) setUnread((m) => ({ ...m, [res.file_url]: res.read.reason || 'The file could not be read.' }));
          /* 28 Nov 2026 · while the AI reads it, the file says so (Submit waits; Save for later doesn't) */
          const added = { url: res.file_url, name: res.file_name, size: res.file_size, ...(res.job ? { job: res.job, reading: Date.now() } : res.aiSkipped ? { ai: { skipped: 1 } } : res.reading && typeof res.reading.then === 'function' ? { reading: Date.now() } : {}) };
          /* 29 Nov 2026 · "Replace file" on one file (its heading didn't match): that file out, the new one in */
          if (typeof replace === 'string') {
            const gone = valueRef.current.find((x) => x.url === replace);
            if (gone?.job) dropFile(fileKey(response, q.id, gone.url)).catch(() => {});
            onChange([...valueRef.current.filter((x) => x.url !== replace), added]);
          } else onChange(replace ? [added] : [...valueRef.current, added]);
          if (res.reading && typeof res.reading.then === 'function') {
            setReading((m) => ({ ...m, [res.file_url]: true }));
            res.reading.then((read) => {
              setReading((m) => {
                const n = { ...m };
                delete n[res.file_url];
                return n;
              });
              if (read && read.readable === false) setUnread((m) => ({ ...m, [res.file_url]: read.reason || 'The file could not be read.' }));
              /* 26 Nov 2026 · Survey Studio: this file's verdict (Redo blocks Submit) and, with "check on the phone", what was read */
              const ai = aiOfRead(read);
              onChange(valueRef.current.map((x) => {
                if (x.url !== res.file_url) return x;
                const rest = { ...x };
                delete rest.reading;
                return { ...rest, ai: x.ai?.reason ? { ...ai, reason: x.ai.reason } : ai };
              }));
            });
          }
        })
        .catch((e) => setUps((u) => u.map((x) => (x.id === id ? { ...x, error: e?.message || 'Upload failed.' } : x))));
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {room > 0 ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            replaceRef.current = false;
            inputRef.current?.click();
          }}
          className="flex w-full items-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface px-3 py-3 text-left transition-colors hover:border-brand disabled:cursor-not-allowed"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-tint-weak text-brand-text" aria-hidden="true">
            <Icon name={q.camera ? 'camera' : 'upload'} size="sm" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-15 font-semibold text-heading">{q.camera ? (files.length ? 'Take another photo' : 'Take a photo') : files.length ? 'Add another file' : 'Attach a file'}</span>
            <span className="text-11 text-ds-muted">
              {rules.label} · up to {rules.maxMb} MB{rules.maxFiles > 1 && Number.isFinite(rules.maxFiles) ? ` · up to ${rules.maxFiles} files` : rules.maxFiles > 1 ? ' · as many as you need' : ''}
            </span>
          </span>
        </button>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={q.camera ? 'image/*' : rules.exts.length ? rules.exts.map((e) => `.${e}`).join(',') : undefined}
        capture={q.camera ? 'environment' : undefined}
        multiple={!q.camera && room > 1}
        aria-label={q.label}
        onChange={(e) => {
          const replace = replaceRef.current;
          replaceRef.current = false;
          const list = [...(e.target.files ?? [])].slice(0, replace ? 1 : Math.max(room, 0));
          e.target.value = '';
          start(list, replace);
        }}
      />

      {ups.map((u) => (
        <div key={u.id} className={cx('flex flex-col gap-1.5 rounded-lg px-3 py-2', u.error ? 'bg-danger-wash' : 'bg-sunken')}>
          <div className="flex items-center gap-2 text-12">
            <Icon name={u.error ? 'exclamation-circle' : 'file'} size="sm" className={u.error ? 'text-danger-text' : 'text-ds-muted'} />
            <span className={cx('min-w-0 flex-1 truncate', u.error ? 'text-danger-text' : 'text-heading')}>{u.error || u.name}</span>
            {u.error ? (
              <button type="button" aria-label="Dismiss" onClick={() => setUps((x) => x.filter((y) => y.id !== u.id))} className="text-danger-text">
                <Icon name="times" size="sm" />
              </button>
            ) : (
              <span className="shrink-0 tabular-nums text-ds-muted">{Math.round((u.progress ?? 0) * 100)}%</span>
            )}
          </div>
          {u.error ? null : <ProgressBar value={u.progress ?? 0} max={1} size="sm" label={`Uploading ${u.name}`} />}
        </div>
      ))}

      {files.map((f) => (
        <div key={f.url} className={cx('flex flex-col gap-1 rounded-lg border px-3 py-2 text-12', unread[f.url] && !f.ai ? 'border-warning bg-warning-wash' : 'border-line bg-surface')}>
          <div className="flex items-center gap-2">
            <FilePhoto f={f} api={api} keyOf={fileKey(response, q.id, f.url)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold text-heading">{f.name}</span>
              <span className="tabular-nums text-11 text-ds-muted">{sizeText(f.size || 0)}</span>
            </span>
            {/* 29 Nov 2026 · a one-file question: a small "replace" beside the ✕ (no big button above the file) */}
            {rules.maxFiles === 1 && !disabled && !busy ? (
              <button
                type="button"
                aria-label={`Replace ${f.name}`}
                title="Replace file"
                onClick={() => {
                  replaceRef.current = f.url;
                  inputRef.current?.click();
                }}
                className="flex size-7 items-center justify-center rounded-md text-ds-muted transition-colors hover:bg-sunken hover:text-brand-text"
              >
                <Icon name="refresh" size="sm" />
              </button>
            ) : null}
            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              disabled={disabled || busy}
              onClick={() => {
                if (f.job) dropFile(fileKey(response, q.id, f.url)).catch(() => {});
                onChange(files.filter((x) => x.url !== f.url));
              }}
              className="flex size-7 items-center justify-center rounded-md text-ds-muted transition-colors hover:bg-sunken hover:text-danger-text"
            >
              <Icon name="times" size="sm" />
            </button>
          </div>
          {/* 29 Nov 2026 · a file uploaded a while ago: nothing until the server says where its check is (it is mostly done
              already — the result then shows straight away, no "Starting…" flash); a fresh upload shows the bar at once */}
          {f.job && !f.ai ? (
            prog[f.url] || jobSeen.get(f.job) || Date.now() - Number(f.reading || 0) < 60000 ? <JobProgress st={prog[f.url] || jobSeen.get(f.job)} id={f.job} /> : null
          ) : reading[f.url] || aiReading(f) ? (
            <p role="status" className="flex items-center gap-1.5 text-11 text-ds-muted">
              <Icon name="spinner pi-spin" size="sm" className="shrink-0" />
              <span>AI check · reading the file…</span>
            </p>
          ) : null}
          {/* 29 Nov 2026 · "not clear", "couldn't read", "looks right": all said once, in the AI check below */}
          {(f.ai?.fields && Object.keys(f.ai.fields).length) || f.ai?.unreadable || f.ai?.redo || (!reading[f.url] && !(f.job && !f.ai) && aiUnchecked(q, f)) ? (
            <AiCheck
              f={f.ai ? f : { ...f, ai: { failed: 1 } }}
              disabled={disabled}
              onPatch={(fn) => onChange(valueRef.current.map((x) => (x.url === f.url ? { ...x, ai: fn(x.ai || { failed: 1 }) } : x)))}
              onReplace={() => {
                replaceRef.current = f.url;
                inputRef.current?.click();
              }}
            />
          ) : null}
          {unread[f.url] && !f.ai ? (
            <p role="status" className="flex items-start gap-1.5 text-11 font-medium text-warning-text">
              <Icon name="exclamation-triangle" size="sm" className="mt-px shrink-0" />
              <span>{unread[f.url]} Couldn’t read it — please remove it and upload a clearer one.</span>
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Input({ q, value, onChange, disabled, onUpload, api, response, answers, onBusy, showErrors = false, slot = null }) {
  switch (q.type) {
    case 'map_location':
      return (
        <>
          <MapLocation q={q} value={value} onChange={onChange} disabled={disabled} api={api} response={response} searchSlot={slot} />
          {q.serving && q.places === 'pharmacy' && mapIsPoint(value) ? <ServingPicker value={value} onChange={onChange} disabled={disabled} api={api} response={response} /> : null}
        </>
      );
    case 'paragraph':
      return <textarea aria-label={q.label} rows={3} value={value ?? ''} disabled={disabled} placeholder="Your answer…" onChange={(e) => onChange(e.target.value)} className={cx(FIELD, 'w-full resize-y')} />;
    case 'number':
      return <input aria-label={q.label} type="text" inputMode="decimal" value={value ?? ''} disabled={disabled} placeholder="0" onChange={(e) => onChange(e.target.value)} className={cx(FIELD, 'h-10 w-40 tabular-nums')} />;
    case 'date':
      return <DateInput q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'timings':
      return <TimingsInput q={q} value={value} onChange={onChange} disabled={disabled} api={api} answers={answers} showErrors={showErrors} />;
    case 'login':
      return <LoginInput q={q} value={value} onChange={onChange} disabled={disabled} api={api} response={response} onBusy={onBusy} />;
    case 'time':
      return <TimeInput q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'days':
      return <Choices q={{ ...q, options: q.options?.length ? q.options : WEEK }} value={value} onChange={onChange} disabled={disabled} multi />;
    case 'multiple_choice':
      if (q.studio_type === 'yesno') return <YesNo q={q} value={value} onChange={onChange} disabled={disabled} />;
      return <Choices q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'checkboxes':
      return <Choices q={q} value={value} onChange={onChange} disabled={disabled} multi />;
    case 'dropdown':
      return <Dropdown q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'linear_scale':
      return <Scale q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'rating':
      if (q.studio_type === 'rating') return <Rate5 q={q} value={value} onChange={onChange} disabled={disabled} />;
      return <Stars q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'file_upload':
      return <FileUpload q={q} value={value} onChange={onChange} disabled={disabled} onUpload={onUpload} api={api} response={response} />;
    case 'repeat':
      if (q.table) return <TableInput q={q} value={value} onChange={onChange} disabled={disabled} showErrors={showErrors} api={api} />;
      return <RepeatInput q={q} value={value} onChange={onChange} disabled={disabled} onUpload={onUpload} api={api} response={response} showErrors={showErrors} />;
    default:
      /* 25 Nov 2026 · a password is typed hidden (the ERP saves it encrypted to the record, never in the answers);
         a website gets the web keyboard (the ERP checks it opens when the survey is sent) */
      if (q.secret || q.check_url) {
        return (
          <div className="flex flex-col gap-1">
            <input
              aria-label={q.label}
              type={q.secret ? 'password' : 'url'}
              inputMode={q.secret ? undefined : 'url'}
              autoCapitalize="off"
              autoComplete={q.secret ? 'new-password' : 'off'}
              value={value ?? ''}
              disabled={disabled}
              placeholder={q.secret ? 'Type the password' : 'https://…'}
              onChange={(e) => onChange(e.target.value)}
              className={cx(FIELD, 'h-10 w-full')}
            />
            <span className="text-11 text-ds-muted">{q.secret ? 'Saved encrypted to the record — not shown in the answers.' : 'The website must open before you can send.'}</span>
          </div>
        );
      }
      return <input aria-label={q.label} type="text" value={value ?? ''} disabled={disabled} placeholder="Your answer…" onChange={(e) => onChange(e.target.value)} className={cx(FIELD, 'h-10 w-full')} />;
  }
}

/* 27 Nov 2026 · Repeated group: one small card per entry, each asking the group's questions (q.fields) with the
   usual controls; "+ <button text>" under the last one adds an empty entry, ✕ takes one off. It opens with one
   empty entry so the rep just starts filling. */
/* 4 Dec 2026 · TABLE (a Repeated group with q.table): one row per medicine, picked from Elbrit's products (each one
   once), a number in every column (Sales, Closing …) and the totals under them. The answer is the group's own list of
   entries ({ item, <column id>: number }), so Submit, approval, Tracking and export read it as they read a group. */
const tableNum = (v) => {
  const t = String(v ?? '').trim();
  return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null;
};
const tableFmt = (n) => (Math.round(n * 100) / 100).toLocaleString('en-IN');
/* 5 Dec 2026 · what a row is (Survey Center: "Each row is a"): DISTRIBUTOR or DOCTOR (pick: 'distributor' / 'doctor')
   — the rep's own, searched as they type (survey_my_subjects with pick= — the ones mapped to them, else their HQ's;
   typing searches every active one); a row keeps the ERP ID in `item` and its name in `item_label` (Submit sets the
   name from the ERP). MEDICINE (pick: 'product') — Elbrit's products, the same list for every rep, in the question. */
/* 5 Dec 2026 · A TABLE OF THE REP'S DISTRIBUTORS / DOCTORS, IN THE SURVEYS' OWN LAYOUT: a circle per distributor (the
   ones mapped to the rep, and any other already in the table), the chips (All · To fill · Filled), List | Cards. Cards:
   one distributor at a time, its numbers (Sales, Closing …) right in the card; ✓ when they are filled, Later to the
   back. List: the table with its totals (add any other distributor there). One Submit still sends the whole table. */
const tablePk = (q) => (q.fields ?? []).find((k) => k.pick === 'product' || k.pick === 'distributor' || k.pick === 'doctor') || q.fields?.[0] || { id: 'item', options: [] };
function TableInput(props) {
  const pk = tablePk(props.q);
  const listed = pk.pick === 'distributor' || pk.pick === 'doctor';
  return listed && !props.disabled && props.api?.getMySubjects && props.q.campaign ? <TableBoard {...props} /> : <TableGrid {...props} locked={Boolean(props.locked || (listed && props.q.rowsLocked))} />;
}
function TableBoard({ q, value, onChange, disabled, showErrors = false, api }) {
  const form = useContext(FormSubmitCtx);
  const pk = tablePk(q);
  const cols = (q.fields ?? []).filter((k) => k !== pk);
  const noun = pk.pick === 'doctor' ? 'doctor' : 'distributor';
  const rows = (Array.isArray(value) ? value : []).filter((r) => r && typeof r === 'object');
  const [mine, setMine] = useState({ list: [], busy: true, err: '' });
  useEffect(() => {
    let alive = true;
    Promise.resolve(api.getMySubjects(q.campaign, '', { limit: 200, pick: pk.pick }))
      .then((m) => alive && setMine({ list: Array.isArray(m?.rows) ? m.rows : [], busy: false, err: m?.problem || '' }))
      .catch((e) => alive && setMine({ list: [], busy: false, err: e?.message || `Your ${noun}s could not be loaded.` }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.campaign, pk.pick]);
  const [look, setLook] = useState('cards');
  const [chip, setChip] = useState('all');
  const [front, setFront] = useState(null);
  /* 5 Dec 2026 · the List, as the other surveys': each one its own card; the open one shows its numbers */
  const [sel, setSel] = useState(null);
  const listRef = useRef(null);
  /* 5 Dec 2026 · the List's circle: that one on its own page (as the other surveys' circles); All: back to the list */
  const [one, setOne] = useState(null);
  const pageRef = useRef(null);
  const [back, setBack] = useState({});
  /* the one being typed in stays in front until ✓ or Later, even if it now counts as Filled (or leaves the chip) */
  const [typing, setTyping] = useState(null);
  /* the rep's own (pre-tagged for them), and any already in the table */
  const people = (() => {
    const by = new Map();
    mine.list.forEach((r) => by.set(r.name, { id: r.name, label: r.label || r.name, meta: [r.code, r.extra, r.city || r.hq].filter(Boolean) }));
    rows.forEach((r) => {
      const id = r[pk.id];
      if (id && !by.has(id)) by.set(id, { id, label: r[`${pk.id}_label`] || id, meta: [] });
    });
    return [...by.values()];
  })();
  const rowOf = (id) => rows.find((r) => r[pk.id] === id);
  const need = cols.filter((k) => k.required).length ? cols.filter((k) => k.required) : cols;
  const filledN = (id) => {
    const r = rowOf(id);
    return r ? cols.filter((k) => !isEmpty(r[k.id])).length : 0;
  };
  const isDone = (id) => {
    const r = rowOf(id);
    return Boolean(r) && need.every((k) => !isEmpty(r[k.id]) && tableNum(r[k.id]) != null);
  };
  const setCell = (who, colId, v) => {
    const at = rows.findIndex((r) => r[pk.id] === who.id);
    const next = at >= 0 ? rows.map((r, i) => (i === at ? { ...r, [colId]: v } : r)) : [...rows, { [pk.id]: who.id, [`${pk.id}_label`]: who.label, [colId]: v }];
    /* this one with every number cleared leaves the table */
    const kept = next.filter((r) => r[pk.id] !== who.id || cols.some((k) => !isEmpty(r[k.id])));
    onChange(kept.length ? kept : null);
  };
  const nDone = people.filter((x) => isDone(x.id)).length;
  const tags = [
    { id: 'all', label: 'All', icon: 'th-large', tone: 'blue', n: people.length },
    { id: 'todo', label: 'To fill', icon: 'circle', tone: 'amber', n: people.length - nDone },
    { id: 'done', label: 'Filled', icon: 'check', tone: 'green', n: nDone },
  ];
  const chipOn = chip === 'all' || tags.find((x) => x.id === chip)?.n ? chip : 'all';
  const inChip = people.filter((x) => chipOn === 'all' || x.id === typing || (chipOn === 'done') === isDone(x.id));
  /* the deck: the one picked first, then in their order; Later / ✓ send one to the back (nothing moves while typing) */
  const deck = inChip
    .map((x, i) => ({ x, i, at: back[x.id] || 0 }))
    .sort((a, b) => (b.x.id === front) - (a.x.id === front) || (b.x.id === typing) - (a.x.id === typing) || a.at - b.at || a.i - b.i)
    .map((e) => e.x);
  const toBack = (id) => {
    setBack((b) => ({ ...b, [id]: Date.now() }));
    if (front === id) setFront(null);
    if (typing === id) setTyping(null);
  };
  const totals = cols.map((k) => ({ k, t: rows.reduce((t, r) => t + (tableNum(r[k.id]) ?? 0), 0) }));
  /* a pre-tagged row counts once it has a number: a row with none (an old draft) is dropped, so it never blocks Submit */
  useEffect(() => {
    const blank = (r) => !cols.some((k) => !isEmpty(r[k.id]));
    if (!rows.some(blank)) return;
    const kept = rows.filter((r) => !blank(r));
    onChange(kept.length ? kept : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  /* the List: the ones of the chip, each its own card (the one open keeps its place while typed in) */
  const listPeople = people.filter((x) => chipOn === 'all' || x.id === sel || (chipOn === 'done') === isDone(x.id));
  const selOn = sel && listPeople.some((x) => x.id === sel) ? sel : null;
  const openRow = (id) => {
    setSel(id);
    if (!id) return;
    window.setTimeout(() => {
      const el = listRef.current?.querySelector(`[data-row="${CSS.escape(id)}"]`);
      el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      el?.querySelector('input')?.focus({ preventScroll: true });
    }, 60);
  };
  const oneOn = look === 'list' && one && people.some((x) => x.id === one) ? one : null;
  useEffect(() => {
    if (!oneOn) return;
    pageRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    pageRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [oneOn]);
  /* the whole table so far: under the list and under one's page */
  const totalCard = (
    <div className="flex items-center gap-3 rounded-xl bg-sunken px-3 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="text-13 leading-5 text-heading">
          Total · all {people.length} {noun}s
        </b>
        <span className="text-11 leading-4 tabular-nums text-ds-muted">
          {nDone} filled{people.length - nDone ? ` · ${people.length - nDone} to fill` : ''}
        </span>
      </span>
      <span className="flex shrink-0 items-baseline gap-2.5 tabular-nums">
        {totals.map(({ k, t }) => (
          <span key={k.id} className="flex flex-col items-end leading-none">
            <span className="text-[10px] font-medium uppercase tracking-wide text-ds-muted">{k.label}</span>
            <span className="mt-0.5 text-[15px] font-bold text-heading">{tableFmt(t)}</span>
          </span>
        ))}
      </span>
    </div>
  );
  /* one on its own page: who (big), its numbers, ← the one before · the next one → */
  const pageOf = (x) => {
    const d = isDone(x.id);
    const n = filledN(x.id);
    const order = people;
    const at = order.findIndex((p) => p.id === x.id);
    const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;
    return (
      <div key={x.id} ref={pageRef} className={cx('flex scroll-mt-2 flex-col gap-3', LK.rowIn)}>
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setOne(null)} className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-13 font-semibold text-brand-text transition-colors hover:bg-brand-tint-weak">
            <Icon name="arrow-left" size="var(--fs-10, 10px)" />
            All {noun}s
          </button>
          <span className="text-12 font-medium tabular-nums text-ds-muted">
            {noun[0].toUpperCase() + noun.slice(1)} {at + 1} of {order.length}
          </span>
        </div>
        <div className="flex flex-col overflow-clip rounded-2xl border border-line bg-surface shadow-sm">
          <div className="flex items-center gap-3 px-3.5 py-3">
            <span className={cx('relative flex size-12 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-white', docTone(x.id))}>
              {initialsOf(x.label)}
              {d ? <CircleBadge done /> : null}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-16 font-semibold leading-snug text-heading [overflow-wrap:anywhere]">{x.label}</span>
              {x.meta.length ? <span className="truncate text-12 text-ds-muted">{x.meta.slice(0, 3).join(' · ')}</span> : null}
            </span>
            <StatusPill status={d ? 'success' : n ? 'warning' : 'neutral'} className="shrink-0">
              {d ? 'Filled' : n ? `${n} of ${cols.length}` : 'To fill'}
            </StatusPill>
          </div>
          <div className="border-t border-line bg-sunken/40 px-3.5 pb-3.5 pt-3">{numBoxes(x, () => (next ? setOne(next.id) : document.activeElement?.blur?.()))}</div>
        </div>
      </div>
    );
  };
  /* the next one still to fill after `id` (in the List's order), else none */
  const nextToFill = (id) => {
    const at = listPeople.findIndex((x) => x.id === id);
    return [...listPeople.slice(at + 1), ...listPeople.slice(0, Math.max(at, 0))].find((x) => !isDone(x.id))?.id ?? null;
  };
  /* one number's box (the card: a row per number · the List: side by side) */
  const numInput = (who, k, c, onLast, cls) => {
    const id = who.id;
    const r = rowOf(id) || {};
    return (
            <input
              type="text"
              inputMode="decimal"
              enterKeyHint={c < cols.length - 1 ? 'next' : 'done'}
              placeholder="0"
              aria-label={`${who.label} · ${k.label}`}
              value={r[k.id] ?? ''}
              onFocus={() => setTyping(id)}
              onChange={(e) => {
                setTyping(id);
                setCell(who, k.id, e.target.value.replace(/[^\d.]/g, ''));
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const box = e.currentTarget.closest('[data-boxes]')?.querySelectorAll('input');
                const nx = box ? box[c + 1] : null;
                if (nx) nx.focus();
                else if (onLast) onLast();
                else e.currentTarget.blur();
              }}
              className={cx(
                'h-11 shrink-0 rounded-lg border px-3 text-right text-16 font-semibold tabular-nums text-heading transition-colors placeholder:font-normal placeholder:text-placeholder focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20',
                cls,
                showErrors && k.required && rowOf(id) && isEmpty(r[k.id]) ? 'border-danger-border bg-danger-wash' : 'border-line bg-surface',
              )}
            />
    );
  };
  const numBoxes = (who, onLast) => (
    <div data-boxes className="flex flex-col divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-surface">
      {cols.map((k, c) => (
        <label key={k.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
          <span className="min-w-0 text-14 font-semibold text-heading">
            {k.label}
            {k.required ? <span className="text-danger-text"> *</span> : null}
          </span>
          {numInput(who, k, c, onLast, 'w-28')}
        </label>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5">
      {mine.busy ? <p className="m-0 text-12 text-ds-muted">Finding your {noun}s…</p> : null}
      {mine.err ? <p className="m-0 text-12 text-danger-text">{mine.err}</p> : null}
      {people.length ? (
        <>
          <NodeCircles
            ariaLabel={`Your ${noun}s`}
            items={inChip.map((x) => {
              const d = isDone(x.id);
              const n = filledN(x.id);
              return {
                key: x.id,
                label: x.label,
                short: x.label.split(/\s+/)[0],
                initials: initialsOf(x.label),
                tone: docTone(x.id),
                badge: d ? 0 : 1,
                done: d,
                line: d ? 'Filled' : n ? `${n} of ${cols.length}` : 'To fill',
                lineTone: d ? 'ok' : n ? 'need' : 'wait',
              };
            })}
            value={look === 'cards' ? deck[0]?.id ?? null : oneOn}
            all={{ label: `All ${noun}s`, line: people.length - nDone ? `${people.length - nDone} to fill` : 'All filled', lineTone: people.length - nDone ? 'need' : 'ok', badge: people.length - nDone, faces: people.slice(0, 3).map((x) => initialsOf(x.label)) }}
            onChange={(k) => {
              /* Cards: that one comes to the front · List: that one on its own page (All: the list) */
              if (look === 'cards') setFront(k);
              else {
                setOne(k);
                setSel(null);
              }
            }}
          />
          <StatusTags
            tags={tags}
            value={chipOn}
            onChange={(id) => {
              setChip(id);
              setOne(null);
            }}
            ariaLabel="What is left"
          />
        </>
      ) : null}
      <ViewSwitch value={look} onChange={setLook} hint={look === 'cards' ? `One ${noun} at a time · ✓ when filled · Later for later` : `Your ${noun}s · type each one's numbers`} />
      {!people.length ? (
        mine.busy || mine.err ? null : <p className="m-0 rounded-xl bg-sunken px-3 py-3 text-13 text-ds-secondary">No {noun}s are given to you for this survey. Ask your manager.</p>
      ) : look === 'list' && oneOn ? (
        pageOf(people.find((x) => x.id === oneOn))
      ) : look === 'list' ? (
        listPeople.length ? (
          <div className="flex flex-col gap-3">
            <ul ref={listRef} aria-label={`Your ${noun}s`} className="m-0 flex list-none flex-col gap-3 p-0">
              {listPeople.map((x) => {
                const on = x.id === selOn;
                const d = isDone(x.id);
                const n = filledN(x.id);
                const r = rowOf(x.id) || {};
                const nx = on ? nextToFill(x.id) : null;
                return (
                  <li key={x.id} data-row={x.id} className={cx('flex scroll-mt-2 flex-col overflow-clip rounded-xl border bg-surface shadow-sm', on ? 'border-line-strong' : 'border-line')}>
                    <button
                      type="button"
                      aria-expanded={on}
                      onClick={() => (on ? setSel(null) : openRow(x.id))}
                      className={cx('flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-sunken', on && 'bg-sunken')}
                    >
                      <span className={cx('relative flex size-10 shrink-0 items-center justify-center rounded-full text-13 font-bold text-white', docTone(x.id))}>
                        {initialsOf(x.label)}
                        {d ? <CircleBadge done /> : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-14 font-semibold text-heading">{x.label}</span>
                        <span className="truncate text-12 tabular-nums text-ds-muted">
                          {n ? cols.map((k) => `${k.label} ${isEmpty(r[k.id]) ? '—' : tableFmt(tableNum(r[k.id]) ?? 0)}`).join(' · ') : x.meta.slice(0, 2).join(' · ') || 'Not filled yet'}
                        </span>
                      </span>
                      <StatusPill status={d ? 'success' : n ? 'warning' : 'neutral'} className="shrink-0">
                        {d ? 'Filled' : n ? `${n} of ${cols.length}` : 'To fill'}
                      </StatusPill>
                      <Icon name="chevron-down" size="var(--fs-12)" className={cx('shrink-0 text-ds-muted transition-transform', on && 'rotate-180')} />
                    </button>
                    {on ? (
                      <div className={cx('flex flex-col gap-2 border-t border-line px-3 pb-3 pt-2.5', LK.rowIn)}>
                        <div data-boxes className={cx('grid gap-2', cols.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
                          {cols.map((k, c) => (
                            <label key={k.id} className="flex min-w-0 flex-col gap-1">
                              <span className="text-11 font-semibold text-ds-secondary">
                                {k.label}
                                {k.required ? <span className="text-danger-text"> *</span> : null}
                              </span>
                              {numInput(x, k, c, () => openRow(nextToFill(x.id)), 'w-full')}
                            </label>
                          ))}
                        </div>
                        {nx && d ? (
                          <button
                            type="button"
                            onClick={() => openRow(nx)}
                            className={cx('inline-flex h-9 items-center gap-1 self-end rounded-lg px-2.5 text-13 font-semibold text-brand-text transition-colors hover:bg-brand-tint-weak', LK.rowIn)}
                          >
                            Next: {people.find((p) => p.id === nx)?.label.split(/\s+/)[0]}
                            <Icon name="arrow-right" size="var(--fs-10, 10px)" />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {totalCard}
          </div>
        ) : (
          <p className="m-0 rounded-xl bg-sunken px-3 py-3 text-13 text-ds-secondary">{chipOn === 'done' ? `No ${noun} filled yet.` : `Every ${noun} is filled.`}</p>
        )
      ) : (
        <>
          <div className="flex h-[580px] flex-col pr-2">
            <SwipeDeck
              items={deck.map((x) => {
                const d = isDone(x.id);
                return {
                  id: x.id,
                  type: d ? { label: 'Filled', color: 'var(--color-success, #12b76a)' } : { label: 'To fill', color: 'var(--color-warning-text, #8a5a00)' },
                  title: x.label,
                  toneKey: x.id,
                  facts: x.meta.slice(0, 3),
                  progress: { done: filledN(x.id), total: cols.length },
                  detailLabel: 'Show the numbers',
                  checks: [],
                };
              })}
              docked
              cover
              lift={false}
              locked
              count={false}
              stamps={{ right: 'DONE', left: 'LATER', leftTone: 'neutral' }}
              onApprove={(id) => toBack(id)}
              onReject={(id) => toBack(id)}
              renderDetail={(id) => {
                const who = people.find((x) => x.id === id);
                return who ? (
                  <div className="flex flex-col gap-2.5">
                  {/* the whole table so far, inside the card */}
                  <div className="flex flex-col gap-1 rounded-xl bg-sunken px-3 py-2.5">
                    <span className="flex items-baseline justify-between gap-2 text-12 text-ds-secondary">
                      <b className="text-13 text-heading">Total so far</b>
                      <span className="tabular-nums">
                        {nDone} of {people.length} filled
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-13 text-ds-secondary">
                      {totals.map(({ k, t }) => (
                        <span key={k.id}>
                          {k.label} <b className="text-[15px] tabular-nums text-heading">{tableFmt(t)}</b>
                        </span>
                      ))}
                    </span>
                  </div>
                  {numBoxes(who)}
                  </div>
                ) : null;
              }}
              actions={({ approve, reject, canDecide }) => {
                const ok = deck[0] && isDone(deck[0].id);
                const last = Boolean(form) && deck[0] && people.every((x) => x.id === deck[0].id || isDone(x.id));
                const send = last && ok && form.ready && !form.busy;
                const round =
                  'pointer-events-auto grid size-12 place-items-center rounded-full border border-line bg-surface shadow-pop transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none';
                return (
                  <div className="pointer-events-none flex items-start justify-center gap-14">
                    <span className="flex w-20 flex-col items-center gap-1">
                      <button type="button" aria-label="Later: to the back" disabled={!canDecide || deck.length < 2} onClick={reject} className={cx(round, 'text-heading')}>
                        <Icon name="forward" size="var(--fs-16, 16px)" />
                      </button>
                      <span className="text-11 font-semibold text-ds-secondary">Later</span>
                    </span>
                    <span className="flex w-20 flex-col items-center gap-1">
                      <button
                        type="button"
                        aria-label={last ? (send ? 'Submit the table' : 'Fill the numbers first') : ok ? 'Done: next one' : 'Fill the numbers first'}
                        disabled={!canDecide || !ok || (last && !send)}
                        onClick={last ? () => form.submit() : approve}
                        className={cx(round, 'text-[24px] font-extrabold leading-none', ok ? 'text-success' : 'text-ds-muted')}
                      >
                        ✓
                      </button>
                      <span className={cx('whitespace-nowrap text-11 font-semibold', ok ? 'text-success' : 'text-ds-muted')}>
                        {last ? (form.busy ? 'Sending…' : ok ? 'Submit' : 'Fill first') : ok ? 'Next' : 'Fill first'}
                      </span>
                    </span>
                  </div>
                );
              }}
              empty={{ title: chipOn === 'done' ? `No ${noun} filled yet` : `Every ${noun} is filled`, text: 'The List shows the whole table.', action: { label: 'See the List', onClick: () => setLook('list') } }}
            />
          </div>
        </>
      )}
    </div>
  );
}
/* `locked` (5 Dec 2026): the rows are the rep's own distributors / doctors, given (pre-tagged) — only the numbers are
   typed; no row is picked, changed, removed or added */
function TableGrid({ q, value, onChange, disabled, showErrors = false, api = null, locked = false }) {
  const kids = q.fields ?? [];
  const pk = kids.find((k) => k.pick === 'product' || k.pick === 'distributor' || k.pick === 'doctor') || kids[0] || { id: 'item', options: [] };
  /* listed from the ERP, the rep's own (distributors, doctors) — or a fixed list in the question (medicines) */
  const dist = pk.pick === 'distributor' || pk.pick === 'doctor';
  const noun = pk.pick === 'doctor' ? 'doctor' : pk.pick === 'distributor' ? 'distributor' : 'medicine';
  const nameOf = (r) => (r ? r[`${pk.id}_label`] || r[pk.id] : '');
  const cols = kids.filter((k) => k !== pk);
  const rows = (Array.isArray(value) ? value : []).filter((r) => r && typeof r === 'object');
  const max = Number(q.max) || 200;
  /* the medicine search: false (shut), 'new' (adds a row) or the row whose medicine is being changed */
  const [picking, setPicking] = useState(false);
  const [find, setFind] = useState('');
  const findRef = useRef(null);
  const cells = useRef({});
  const [focusCell, setFocusCell] = useState(null);
  useEffect(() => {
    if (picking !== false) findRef.current?.focus();
  }, [picking]);
  useEffect(() => {
    if (!focusCell) return;
    cells.current[focusCell]?.focus();
    setFocusCell(null);
  }, [focusCell]);
  const set = (next) => onChange(next.length ? next : null);
  const used = new Set(rows.map((r) => r[pk.id]).filter(Boolean));
  const mine = picking === false || picking === 'new' ? null : rows[picking]?.[pk.id];
  const needle = find.trim().toLowerCase();
  /* the distributors: asked for when the search opens and as the rep types */
  const [found, setFound] = useState({ rows: [], busy: false, err: '' });
  useEffect(() => {
    if (!dist || picking === false || disabled) return undefined;
    if (!api?.getMySubjects || !q.campaign) {
      setFound({ rows: [], busy: false, err: `Your ${noun}s can’t be listed here.` });
      return undefined;
    }
    let alive = true;
    setFound((f) => ({ ...f, busy: true, err: '' }));
    const t = setTimeout(
      () => {
        api
          .getMySubjects(q.campaign, find, { limit: 50, pick: pk.pick })
          .then((m) => alive && setFound({ rows: Array.isArray(m?.rows) ? m.rows : [], busy: false, err: m?.problem || '' }))
          .catch((e) => alive && setFound({ rows: [], busy: false, err: e?.message || `Your ${noun}s could not be loaded. Try again.` }));
      },
      find.trim() ? 300 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dist, picking === false, find, q.campaign, disabled]);
  const shown = dist
    ? found.rows.map((r) => ({ value: r.name, label: r.label || r.name, meta: [r.code, r.extra, r.city || r.hq].filter(Boolean).join(' · ') }))
    : (pk.options ?? []).filter((o) => !needle || o.toLowerCase().includes(needle)).map((o) => ({ value: o, label: o, meta: '' }));
  const free = shown.filter((o) => !used.has(o.value) || o.value === mine);
  const shut = () => {
    setPicking(false);
    setFind('');
  };
  const pick = (opt) => {
    const o = opt.value;
    /* a distributor / doctor keeps its name beside its ID, to show it */
    const named = dist ? { [pk.id]: o, [`${pk.id}_label`]: opt.label } : { [pk.id]: o };
    if (picking === 'new') {
      set([...rows, named]);
      if (cols.length) setFocusCell(`${rows.length}.0`);
    } else set(rows.map((r, i) => (i === picking ? { ...r, ...named } : r)));
    shut();
  };
  const setCell = (i, id, v) => set(rows.map((r, j) => (j === i ? { ...r, [id]: v } : r)));
  const drop = (i) => {
    if (picking !== false) shut();
    set(rows.filter((_, j) => j !== i));
  };
  const bad = (k, v) => showErrors && ((k.required && isEmpty(v)) || (!isEmpty(v) && tableNum(v) == null));
  /* 5 Dec 2026 · the same table, cleaner: the columns fit the screen (it scrolls sideways only with many columns),
     every number box looks the same (16px, so a phone does not zoom in), the total names how many medicines, a
     full-width Add under it */
  const fixed = disabled || locked;
  const grid = { gridTemplateColumns: `minmax(96px,1fr) repeat(${cols.length}, minmax(60px,78px))${fixed ? '' : ' 32px'}`, minWidth: 96 + cols.length * 64 + (fixed ? 0 : 32) };
  const head = 'px-2 text-11 font-semibold uppercase tracking-wide text-ds-muted';
  const nMed = rows.filter((r) => r[pk.id]).length;
  const addLabel = q.button || `Add ${noun}`;
  return (
    <div className="flex flex-col gap-2.5">
      {rows.length ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface [scrollbar-width:thin]">
          <div role="table" aria-label={q.label} className="w-full">
            <div role="row" style={grid} className="grid h-9 items-center border-b border-line bg-sunken">
              <span role="columnheader" className={head}>
                {pk.label || noun.charAt(0).toUpperCase() + noun.slice(1)}
              </span>
              {cols.map((k) => (
                <span key={k.id} role="columnheader" className={cx(head, 'truncate text-right')} title={k.label}>
                  {k.label}
                </span>
              ))}
              {fixed ? null : <span aria-hidden="true" />}
            </div>
            {rows.map((r, i) => (
              <div key={`${r[pk.id] || 'row'}-${i}`} role="row" style={grid} className={cx('grid items-center border-b border-line-subtle last:border-b-0', disabled ? 'min-h-11' : 'min-h-[52px] py-1', picking === i && 'bg-brand-tint-weak')}>
                <span role="cell" className="min-w-0 px-1">
                  {fixed ? (
                    <span title={nameOf(r) || undefined} className="line-clamp-2 px-1 text-13 font-semibold leading-4 text-heading">{nameOf(r) || '—'}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setFind('');
                        setPicking(picking === i ? false : i);
                      }}
                      aria-label={r[pk.id] ? `${nameOf(r)}: change the ${noun}` : `Pick the ${noun}`}
                      className={cx(
                        'flex min-h-11 w-full items-center gap-1 rounded-lg px-1 text-left hover:bg-sunken',
                        showErrors && !r[pk.id] ? 'text-danger-text' : 'text-heading',
                      )}
                    >
                      <span title={nameOf(r) || undefined} className="line-clamp-2 min-w-0 flex-1 text-13 font-semibold leading-4">{nameOf(r) || `Pick the ${noun}`}</span>
                      <Icon name="chevron-down" size="var(--fs-10, 10px)" className="shrink-0 text-ds-muted" />
                    </button>
                  )}
                </span>
                {cols.map((k, c) => (
                  <span key={k.id} role="cell" className="px-1">
                    {disabled ? (
                      <span className="block pl-1 pr-[9px] text-right text-[15px] font-semibold tabular-nums text-heading">{isEmpty(r[k.id]) ? '—' : tableFmt(Number(r[k.id]))}</span>
                    ) : (
                      <input
                        ref={(el) => {
                          cells.current[`${i}.${c}`] = el;
                        }}
                        aria-label={`${nameOf(r) || `Row ${i + 1}`} · ${k.label}`}
                        type="text"
                        inputMode="decimal"
                        enterKeyHint={c < cols.length - 1 || i < rows.length - 1 ? 'next' : 'done'}
                        placeholder="0"
                        value={r[k.id] ?? ''}
                        onChange={(e) => setCell(i, k.id, e.target.value.replace(/[^\d.]/g, ''))}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          const nx = c < cols.length - 1 ? `${i}.${c + 1}` : `${i + 1}.0`;
                          if (cells.current[nx]) cells.current[nx].focus();
                          else e.currentTarget.blur();
                        }}
                        className={cx(
                          'h-11 w-full rounded-lg border px-2 text-right text-16 font-semibold tabular-nums text-heading transition-colors placeholder:font-normal placeholder:text-placeholder focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20',
                          bad(k, r[k.id]) ? 'border-danger-border bg-danger-wash' : 'border-line bg-sunken/60',
                        )}
                      />
                    )}
                  </span>
                ))}
                {fixed ? null : (
                  <button type="button" aria-label={`Remove ${nameOf(r) || `row ${i + 1}`}`} onClick={() => drop(i)} className="flex size-8 items-center justify-center justify-self-center rounded-full text-ds-muted hover:bg-danger-wash hover:text-danger-text">
                    <Icon name="times" size="var(--fs-12, 12px)" />
                  </button>
                )}
              </div>
            ))}
            {cols.length ? (
              <div role="row" style={grid} className="grid min-h-12 items-center border-t border-line bg-sunken">
                <span role="cell" className="flex flex-col px-2 leading-tight">
                  <span className="text-13 font-bold text-heading">Total</span>
                  <span className="text-11 text-ds-muted">
                    {nMed} {noun}
                    {nMed === 1 ? '' : 's'}
                  </span>
                </span>
                {cols.map((k) => (
                  <span key={k.id} role="cell" className="pl-2 pr-[13px] text-right text-[15px] font-bold tabular-nums text-heading">
                    {tableFmt(rows.reduce((t, r) => t + (tableNum(r[k.id]) ?? 0), 0))}
                  </span>
                ))}
                {fixed ? null : <span aria-hidden="true" />}
              </div>
            ) : null}
          </div>
        </div>
      ) : disabled ? (
        <p className="text-12 text-ds-muted">No {noun}s.</p>
      ) : picking === false ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong bg-sunken/50 px-3 py-3">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-brand-text shadow-[0_1px_3px_rgba(16,24,40,0.08)]">
            <Icon name="table" size="var(--fs-14, 14px)" />
          </span>
          <p className="min-w-0 text-13 leading-5 text-ds-secondary">
            No {noun}s yet. Add each one{cols.length ? `, then type its ${cols.map((k) => k.label).filter(Boolean).join(' and ')}` : ''}.
          </p>
        </div>
      ) : null}
      {fixed ? null : picking !== false ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-brand bg-surface p-2 shadow-pop">
          <div className="flex items-center gap-2">
            <span className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg bg-sunken px-2.5">
              <Icon name="search" size="var(--fs-12, 12px)" className="shrink-0 text-ds-muted" />
              <input
                ref={findRef}
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') shut();
                  if (e.key === 'Enter' && free.length) {
                    e.preventDefault();
                    pick(free[0]);
                  }
                }}
                placeholder={picking === 'new' ? `Search ${noun}s` : `Change ${nameOf(rows[picking]) || `the ${noun}`}`}
                aria-label={dist ? `Search your ${noun}s` : 'Search Elbrit medicines'}
                className="h-full min-w-0 flex-1 bg-transparent text-16 text-heading placeholder:text-placeholder focus:outline-none"
              />
            </span>
            <button type="button" onClick={shut} className="h-10 shrink-0 rounded-lg px-2.5 text-13 font-semibold text-ds-secondary hover:bg-sunken">
              Cancel
            </button>
          </div>
          <ul role="listbox" aria-label={dist ? `Your ${noun}s` : 'Elbrit medicines'} aria-busy={found.busy || undefined} className="max-h-[248px] overflow-y-auto overscroll-contain">
            {shown.slice(0, 120).map((opt) => {
              const o = opt.value;
              const taken = used.has(o) && o !== mine;
              return (
                <li key={o}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={o === mine}
                    disabled={taken}
                    onClick={() => pick(opt)}
                    className={cx(
                      'flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-13',
                      o === mine ? 'bg-brand-tint-weak font-semibold text-brand-text' : taken ? 'cursor-default text-ds-muted' : 'text-heading hover:bg-sunken',
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{opt.label}</span>
                      {opt.meta ? <span className="truncate text-11 font-normal text-ds-muted">{opt.meta}</span> : null}
                    </span>
                    {o === mine ? (
                      <Icon name="check" size="var(--fs-12, 12px)" />
                    ) : taken ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-wash px-2 py-0.5 text-11 font-semibold text-success">
                        <Icon name="check" size="var(--fs-10, 10px)" />
                        Added
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {dist && found.busy && !shown.length ? <li className="px-2.5 py-3 text-12 text-ds-muted">Finding your {noun}s…</li> : null}
            {dist && found.err ? <li className="px-2.5 py-3 text-12 text-danger-text">{found.err}</li> : null}
            {shown.length || (dist && (found.busy || found.err)) ? null : (
              <li className="px-2.5 py-3 text-12 text-ds-muted">{find.trim() ? `No ${noun} matches “${find.trim()}”.` : dist ? `No ${noun}s are mapped to you yet. Type a name to search.` : `No ${noun}s to pick.`}</li>
            )}
          </ul>
        </div>
      ) : rows.length < max && (dist || used.size < (pk.options ?? []).length) ? (
        <button
          type="button"
          onClick={() => {
            setFind('');
            setPicking('new');
          }}
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand bg-surface text-14 font-semibold text-brand-text transition-colors hover:bg-brand-tint-weak"
        >
          <Icon name="plus" size="sm" />
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}

function RepeatInput({ q, value: raw, onChange, disabled, onUpload, api, response, showErrors = false }) {
  const value = repeatList(q, raw);
  /* 27 Nov 2026 · it starts with ONE entry; "+ Add another …" is always there and adds an empty entry, even before
     the first is answered. The answered entries come first, then the empty ones added on this screen; empty entries
     are never saved (an old draft's empty ones are not shown again). */
  const filled = (Array.isArray(value) ? value : []).filter((r) => r && typeof r === 'object' && Object.values(r).some((x) => !isEmpty(x)));
  const [blanks, setBlanks] = useState(0);
  const nb = filled.length ? blanks : Math.max(1, blanks);
  const rows = [...filled, ...Array.from({ length: nb }, () => ({}))];
  const noun = repeatNoun(q);
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const max = Number(q.max) || 50;
  const kids = q.fields ?? [];
  /* 27 Nov 2026 · one entry open at a time (its questions, its map); the others are one line each — tap to edit */
  const [open, setOpen] = useState(() => rows.length - 1);
  /* the open entry's title row: its map's search bar goes there */
  const [slot, setSlot] = useState(null);
  const openI = Math.min(open, rows.length - 1);
  const hasAny = (r) => Object.values(r).some((x) => !isEmpty(x));
  const setOne = (i, id, v) => {
    const row = { ...rows[i], [id]: v };
    const keep = filled.filter((_, j) => j !== i);
    if (i >= filled.length && hasAny(row)) {
      /* an empty entry gets its first answer: it joins the answered ones (kept open) */
      setBlanks(Math.max(0, nb - 1));
      setOpen(filled.length);
      onChange([...filled, row]);
    } else if (i < filled.length && !hasAny(row)) {
      /* an answered entry is cleared: it stays on screen as an empty one (kept open) */
      setBlanks(nb + 1);
      setOpen(keep.length + nb);
      onChange(keep.length ? keep : null);
    } else if (i < filled.length) onChange(filled.map((r, j) => (j === i ? row : r)));
  };
  const drop = (i) => {
    const next = i < filled.length ? filled.filter((_, j) => j !== i) : filled;
    if (i >= filled.length) setBlanks(Math.max(0, nb - 1));
    setOpen(Math.max(0, Math.min(open > i ? open - 1 : open, rows.length - 2)));
    onChange(next.length ? next : null);
  };
  /* a photo / file (read by the AI) and a map get "<group id>.<question id>", so their reads and map keep apart */
  const kidQ = (k) => (k.type === 'file_upload' || k.type === 'map_location' ? { ...k, id: `${q.id}.${k.id}` } : k);
  const summary = (r) => kids.map((k) => (isEmpty(r[k.id]) ? '' : answerText(k, r[k.id]).split('\n')[0])).filter(Boolean).join(' · ');
  const problemOf = (r) => kids.map((k) => answerProblem(k, r[k.id])).find(Boolean) || null;
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((r, i) =>
        i !== openI && !disabled ? (
          <div key={i} className={cx('flex items-center gap-2 rounded-[10px] border bg-sunken px-3 py-2', showErrors && problemOf(r) ? 'border-danger-border' : 'border-line')}>
            <button type="button" onClick={() => setOpen(i)} className="flex min-h-10 min-w-0 flex-1 flex-col items-start justify-center text-left">
              <span className="text-13 font-semibold text-heading">
                {Noun} {i + 1}
              </span>
              <span className={cx('w-full truncate text-12', showErrors && problemOf(r) ? 'text-danger-text' : 'text-ds-muted')}>
                {showErrors && problemOf(r) ? problemOf(r) : summary(r) || 'Not filled yet'}
              </span>
            </button>
            <button type="button" aria-label={`Edit ${noun} ${i + 1}`} onClick={() => setOpen(i)} className="flex size-10 shrink-0 items-center justify-center rounded-md text-ds-muted hover:bg-surface">
              <Icon name="pencil" size="sm" />
            </button>
            <button type="button" aria-label={`Remove ${noun} ${i + 1}`} onClick={() => drop(i)} className="-mr-1.5 flex size-10 shrink-0 items-center justify-center rounded-md text-ds-muted hover:bg-surface">
              <Icon name="times" size="sm" />
            </button>
          </div>
        ) : (
        <div key={i} className="flex flex-col gap-2.5 rounded-[10px] border border-line bg-sunken p-2.5 sm:p-3" role="group" aria-label={`${Noun} ${i + 1}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0 text-13 font-semibold text-heading">
              {Noun} {i + 1}
            </span>
            {/* 28 Nov 2026 · the entry's map puts its search bar here, in the title row */}
            <div ref={setSlot} className="flex min-w-0 max-w-[360px] flex-1 justify-end" />
            {disabled || (rows.length < 2 && !Object.values(r).some((x) => !isEmpty(x))) ? null : (
              <button type="button" aria-label={`Remove ${noun} ${i + 1}`} onClick={() => drop(i)} className="-m-1.5 flex size-10 items-center justify-center rounded-md text-ds-muted hover:bg-surface">
                <Icon name="times" size="sm" />
              </button>
            )}
          </div>
          {kids.map((k) => {
            const p = showErrors ? answerProblem(k, r[k.id]) : null;
            return (
              <div key={k.id} className="flex flex-col gap-1.5">
                {/* one question in the group: the entry title already names it ("Hospital or clinic 1") */}
                {/* 28 Nov 2026 · nor when it is the group's own title again ("Doctor Visit Time" inside "Doctor Visit Time") */}
                {kids.length > 1 && String(k.label || '').trim().toLowerCase() !== String(q.label || '').trim().toLowerCase() ? (
                  <span className="text-13 font-medium text-heading">
                    {k.label}
                    {k.required ? <span className="text-danger-text"> *</span> : null}
                  </span>
                ) : null}
                <Input q={kidQ(k)} value={r[k.id]} onChange={(v) => setOne(i, k.id, v)} disabled={disabled} onUpload={onUpload} api={api} response={response} answers={r} slot={k.type === 'map_location' ? slot : null} showErrors={showErrors} />
                {p ? <span role="alert" data-need="1" className="text-11 font-medium text-danger-text">{p}</span> : null}
              </div>
            );
          })}
        </div>
        ),
      )}
      {disabled || rows.length >= max ? null : (
        <button
          type="button"
          onClick={() => {
            setOpen(rows.length);
            setBlanks(nb + 1);
          }}
          className="flex h-10 items-center gap-1.5 self-start rounded-lg border border-dashed border-brand px-3 text-13 font-semibold text-brand-text hover:bg-brand-tint-weak"
        >
          <Icon name="plus" size="sm" />
          {q.button || 'Add another'}
        </button>
      )}
    </div>
  );
}

/* 26 Nov 2026 · Survey Studio "Show from ERP": saved data of the record to read and check against — nothing to answer */
/* 28 Nov 2026 · a saved location (the Lead's "Latitude and Longitude" is kept as {"x": lat, "y": lng}) is shown as
   "26.776763, 82.178278" with a link to the map, not as the raw value */
function erpPoint(f) {
  const v = String(f?.value ?? '').trim();
  if (!v || !(v.startsWith('{') || /lat|long|location|geo/i.test(`${f.label || ''} ${f.tag || ''}`))) return null;
  return mapParseLatLng(v);
}

function ErpInfoCard({ q }) {
  const fields = (q.fields ?? []).filter((f) => f && f.label);
  return (
    <Card variant="hairline" className="flex flex-col gap-2 bg-sunken" data-question={q.id}>
      <div className="flex items-center justify-between gap-3 text-10 font-semibold uppercase tracking-wide text-ds-muted">
        <span>From ERP</span>
        <span>Read only</span>
      </div>
      <p className="text-13 font-semibold leading-snug text-heading">{q.label}</p>
      {fields.length ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-12">
          {fields.map((f) => (
            <div key={f.tag} className="contents">
              <dt className="text-ds-muted">{f.label}</dt>
              <dd className="min-w-0 break-words font-semibold text-heading">
                {erpPoint(f) ? (
                  <a href={`https://www.google.com/maps?q=${erpPoint(f).lat},${erpPoint(f).lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-text underline-offset-2 hover:underline">
                    <Icon name="map-marker" size="sm" />
                    {erpPoint(f).lat.toFixed(6)}, {erpPoint(f).lng.toFixed(6)}
                  </a>
                ) : f.value && f.value !== '—' ? (
                  f.value
                ) : (
                  <span className="font-normal text-ds-muted">Not on record</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {q.description ? <p className="text-11 text-ds-muted">{q.description}</p> : null}
    </Card>
  );
}

/* 27 Nov 2026 · Survey Studio: Yes / No as two tiles, and Rating 1 to 5 as numbered circles (the artifact's controls) */
function YesNo({ q, value, onChange, disabled }) {
  return (
    <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={q.label}>
      {['Yes', 'No'].map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} disabled={disabled} onClick={() => onChange(value === o ? '' : o)}
          className={cx('flex h-12 items-center justify-center rounded-[10px] border text-15 font-semibold transition-colors', value === o ? 'border-brand bg-brand-tint-weak text-brand-text' : 'border-line bg-surface text-heading hover:bg-sunken')}>
          {o}
        </button>
      ))}
    </div>
  );
}
function Rate5({ q, value, onChange, disabled }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label={q.label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={Number(value) === n} aria-label={`${n} of 5`} disabled={disabled} onClick={() => onChange(Number(value) === n ? '' : n)}
          className={cx('flex size-10 items-center justify-center rounded-full border-[1.5px] text-14 font-semibold transition-colors', Number(value) === n ? 'border-brand bg-brand text-on-brand' : 'border-line-strong text-ds-secondary hover:bg-sunken')}>
          {n}
        </button>
      ))}
    </div>
  );
}

/* 28 Nov 2026 · the "We read this automatically: …" line under a photo / file question is gone (the user: too much
   text); what was read still shows after the upload ("We read · check and correct") */

/* 28 Nov 2026 · an answer as it was sent (History, and anything read-only), laid out by its kind instead of one
   run-on line: a place is its name, kind and address with its distributor; a Repeated group is one block per entry
   with each question's label; visiting timings are the week as rows; files are file rows; choices are chips */
/* 2 Dec 2026 · History: the pin on a map (one finger still scrolls the page) above the place */
function ReadPinMap({ api, v }) {
  if (!api || !mapIsPoint(v)) return null;
  return (
    <div className="relative h-44 overflow-hidden rounded-lg border border-line">
      <LiveMap load={() => loadMaps(api)} point={{ lat: Number(v.lat), lng: Number(v.lng) }} label={v.name || ''} gestures="cooperative" />
    </div>
  );
}

function ReadPlace({ v }) {
  if (!mapIsPoint(v)) return null;
  if (v.how === 'same') {
    return (
      <p className="flex items-center gap-2 text-14 font-medium text-heading">
        <Icon name="check-circle" size="sm" className="text-success" />
        Location on record is correct
      </p>
    );
  }
  const sv = v.serving;
  return (
    <div className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-14 font-semibold leading-5 text-heading [overflow-wrap:anywhere]">{v.name || 'Pinned on the map'}</p>
        {v.kind ? <p className="text-12 text-ds-muted">{v.kind}</p> : null}
        {v.address ? <p className="text-12 leading-[18px] text-ds-secondary">{v.address}</p> : null}
        {sv ? (
          <p className="mt-1 text-12 leading-[18px]">
            <span className="text-ds-muted">Distributor · </span>
            <b className="font-semibold text-heading">{sv.none ? 'Not sure' : sv.label || sv.customer}</b>
          </p>
        ) : null}
      </div>
      <a href={mapUrl(v)} target="_blank" rel="noopener noreferrer" aria-label="Open in Google Maps" className="-mr-1.5 -mt-1.5 flex size-9 shrink-0 items-center justify-center rounded-md text-brand-text hover:bg-brand-tint-weak">
        <Icon name="external-link" size="sm" />
      </a>
    </div>
  );
}
function ReadWeek({ v, inGroup = false }) {
  const one = (x) => (
    <div className="flex flex-col gap-1.5">
      {x.place_name && !inGroup ? (
        <p className="flex items-center gap-1.5 text-12 text-ds-muted">
          <Icon name="clock" size="var(--fs-12)" />
          {x.place_name}
        </p>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-sunken px-3 py-2 text-13">
        {weekGroups(x).map((g) => (
          <div key={g.days} className="contents">
            <dt className="font-semibold text-heading">{g.days}</dt>
            <dd className={cx('tabular-nums', g.w === 'Closed' || g.w === 'N/A' ? 'text-ds-muted' : 'text-heading')}>{g.w === 'N/A' ? 'Not available' : g.w}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  const list = (Array.isArray(v) ? v : [v]).filter((x) => x?.days);
  return <div className="flex flex-col gap-2.5">{list.map((x, i) => <div key={x.place_id || i}>{one(x)}</div>)}</div>;
}
/* 2 Dec 2026 · api / response / qid: the rep's History — photos to see and zoom, the AI check with what it read, a map */
export function ReadAnswer({ q, value, inGroup = false, api = null, response = null, qid = null }) {
  if (isEmpty(value)) return <p className="text-13 text-ds-muted">Skipped</p>;
  if (q.type === 'map_location') {
    const pts = Array.isArray(value) ? value : [value];
    return (
      <div className="flex flex-col gap-3">
        {pts.map((v, i) => (
          <div key={v?.place_id || i} className="flex flex-col gap-2">
            <ReadPinMap api={api} v={v} />
            <ReadPlace v={v} />
          </div>
        ))}
      </div>
    );
  }
  if (q.type === 'timings') return <ReadWeek v={value} inGroup={inGroup} />;
  /* 4 Dec 2026 · a table reads as the table, with its totals */
  if (q.type === 'repeat' && q.table) return <TableInput q={q} value={value} onChange={() => {}} disabled />;
  if (q.type === 'repeat') {
    const rows = repeatRows(repeatList(q, value));
    const kids = q.fields ?? [];
    const noun = repeatNoun(q);
    const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
    const same = (k) => String(k.label || '').trim().toLowerCase() === String(q.label || '').trim().toLowerCase();
    return (
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className={cx('flex flex-col gap-2.5', rows.length > 1 && 'rounded-lg border border-line bg-surface p-3')}>
            {rows.length > 1 ? <p className="text-11 font-semibold uppercase tracking-wide text-ds-muted">{Noun} {i + 1}</p> : null}
            {kids.filter((k) => !isEmpty(r[k.id])).map((k) => (
              <div key={k.id} className="flex flex-col gap-1">
                {kids.length > 1 && !same(k) ? <p className="text-12 font-medium text-ds-muted">{k.label}</p> : null}
                <ReadAnswer q={k} value={r[k.id]} inGroup api={api} response={response} qid={`${qid || q.id}.${k.id}`} />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }
  if (q.type === 'file_upload' && api) {
    return (
      <div className="flex flex-col gap-3">
        {value.map((f) => (
          <FileRead key={f.url || f.name} api={api} f={f} response={response} qid={qid || q.id} aiOn={Boolean(q.ai)} />
        ))}
      </div>
    );
  }
  if (q.type === 'file_upload') {
    return (
      <div className="flex flex-col gap-1.5">
        {value.map((f) => (
          <div key={f.url || f.name} className="flex flex-col gap-1 rounded-lg bg-sunken px-3 py-2">
            <p className="flex items-center gap-2 text-13">
              <Icon name={/\.pdf$/i.test(f.name || '') ? 'file-pdf' : 'image'} size="sm" className="shrink-0 text-brand-text" />
              <span className="min-w-0 flex-1 truncate font-medium text-heading">{f.name}</span>
              {f.size ? <span className="shrink-0 text-11 tabular-nums text-ds-muted">{sizeText(f.size)}</span> : null}
            </p>
            {(f.check?.flags || []).length ? <p className="text-12 text-warning-text">Flagged: {f.check.flags.join('; ')}</p> : null}
            {f.check?.reason ? <p className="text-12 text-ds-secondary">Why: {f.check.reason}</p> : null}
          </div>
        ))}
      </div>
    );
  }
  if (q.type === 'checkboxes' || q.type === 'days') {
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.map((x) => (
          <span key={x} className="rounded-full bg-brand-tint-weak px-2.5 py-1 text-12 font-medium text-brand-text">{x}</span>
        ))}
      </div>
    );
  }
  return <p className="whitespace-pre-line text-14 font-medium leading-5 text-heading [overflow-wrap:anywhere]">{answerText(q, value)}</p>;
}

/* 2 Dec 2026 · History: a sent file — the photo (tap to zoom) or the PDF, then the AI check as it ended: Clear or
   Flagged with why, and what it read with the rep's own corrections marked (the read the ERP kept, as the approver
   sees it) */
const keptReads = new Map(); /* file address → the read the ERP kept, while the app is open */
function useKeptRead(api, response, qid, url, want) {
  const [read, setRead] = useState(() => keptReads.get(url) || null);
  useEffect(() => {
    if (!want || read || !response || !url || typeof api?.savedRead !== 'function') return undefined;
    let gone = false;
    Promise.resolve(api.savedRead({ response, question: qid, file_url: url }))
      .catch(() => null)
      .then((r) => {
        if (!r || r.pending || r.failed || !r.fields) return;
        keptReads.set(url, r);
        if (!gone) setRead(r);
      });
    return () => {
      gone = true;
    };
  }, [api, response, qid, url, want, read]);
  return read;
}

function FileRead({ api, f, response, qid, aiOn = false }) {
  const isImg = /\.(png|jpe?g|webp|gif|heic|heif)(\?|$)/i.test(f.name || f.url || '');
  const photos = usePhotos(api, isImg && f.url ? [{ url: f.url, response, mine: true }] : []);
  const src = f.url ? photos.get(f.url) : null;
  const c = f.check && typeof f.check === 'object' ? f.check : null;
  const read = useKeptRead(api, response, qid, f.url, aiOn || Boolean(c));
  const shown = read ? reviewFile(f, read) : null;
  const flags = Array.isArray(c?.flags) ? c.flags : [];
  /* a clean file is sent without a `check`: clear once the kept read is back */
  const checked = Boolean(c || read);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {isImg ? (
        <PhotoThumb src={src} name={f.name || 'Photo'} size={f.size ? sizeText(f.size) : ''} loading={Boolean(f.url) && !src && photos.has(f.url)} />
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-2.5 text-13">
          <Icon name={/\.pdf$/i.test(f.name || f.url || '') ? 'file-pdf' : 'image'} size="sm" className="shrink-0 text-brand-text" />
          <span className="min-w-0 flex-1 truncate font-medium text-heading">{f.name || 'File'}</span>
          {f.size ? <span className="shrink-0 text-11 tabular-nums text-ds-muted">{sizeText(f.size)}</span> : null}
        </p>
      )}
      {checked ? (
        <p className={cx('flex items-start gap-2 rounded-lg px-3 py-2 text-12', flags.length ? 'bg-warning-wash text-warning-text' : 'bg-success-wash text-success')}>
          <Icon name={flags.length ? 'flag' : 'check-circle'} size="sm" className="mt-px shrink-0" />
          <span className="min-w-0">
            <b className="font-semibold">{flags.length ? `AI flagged ${flags.length}` : 'AI clear'}</b>
            {flags.length ? ` · ${flags.join('; ')}` : ' · every check passed'}
          </span>
        </p>
      ) : null}
      {shown ? <AiCheck f={shown} disabled review /> : null}
    </div>
  );
}

/* 2 Dec 2026 · History: an approver changed this answer — the answer above is theirs; what the rep sent, and who */
function EditNote({ edit }) {
  const was = Array.isArray(edit.before) ? edit.before.join(', ') : edit.before;
  return (
    <p className="flex items-start gap-2 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
      <Icon name="pencil" size="sm" className="mt-px shrink-0" />
      <span className="min-w-0">
        <b className="font-semibold">Changed by {edit.by_name || 'your approver'}</b>
        {was != null && was !== '' && typeof was !== 'object' ? ` · you sent “${was}”` : ''}
      </span>
    </p>
  );
}

export function QuestionCard(props) {
  if (props.q.type === 'erp_info') return <ErpInfoCard q={props.q} />;
  return <AnswerCard {...props} />;
}

function AnswerCard({ q, index, value, onChange, onUpload, api, response, answers, error, readOnly = false, disabled = false, flat = false, hideTitle = false, highlight = false, edit = null }) {
  /* 29 Nov 2026 · the tick only when the answer is complete — not while a file still has something in red */
  const answered = isAnswered(q, value) && !answerProblem(q, value, answers);
  /* 27 Nov 2026 · Survey Studio (the artifact's phone): a short text / number's help sits under its box; a map's
     help that only repeats where the map starts is left out (the map's own tile says it, right for this doctor) */
  const helpBelow = (q.studio_type === 'text' || q.studio_type === 'number') && Boolean(q.description);
  const helpRepeats = q.type === 'map_location' && /^\s*the map starts at/i.test(q.description || '');
  const [busy, setBusy] = useState(false);
  const shownError = busy ? null : error;
  /* 28 Nov 2026 · History's opened row: the answer without a card around it (it sat three boxes deep on a phone) */
  if (flat && readOnly) {
    return (
      <div className="flex flex-col gap-1.5" data-question={q.id}>
        {hideTitle ? null : <p className="text-12 font-semibold text-ds-muted">{q.label}</p>}
        <ReadAnswer q={q} value={value} api={api} response={response} />
        {edit ? <EditNote edit={edit} /> : null}
      </div>
    );
  }
  return (
    <Card variant="hairline" className={cx('flex scroll-mt-20 flex-col gap-3 rounded-xl p-3 transition-shadow sm:p-4', shownError && 'border-danger-border', highlight && 'outline outline-2 outline-offset-2 outline-warning')} data-question={q.id}>
      {/* 28 Nov 2026 · one line: the number, the question and its * (the "Q1 · FILE / REPEATED" line and the word
          "Required" next to the * only repeated it); a tick once it is answered, "Optional" when it may be skipped */}
      <div className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-15 font-semibold leading-[21px] text-heading">
            <span className="font-medium text-ds-muted">{index + 1}. </span>
            {q.label}
            {q.required && !readOnly ? <span className="text-danger-text"> *</span> : null}
          </p>
          {answered ? (
            <Icon name="check-circle" size="var(--fs-16)" className="mt-0.5 shrink-0 text-success" aria-label="Answered" />
          ) : !q.required && !readOnly ? (
            <span className="mt-0.5 shrink-0 text-11 text-ds-muted">Optional</span>
          ) : null}
        </div>
        {q.description && !readOnly && !helpBelow && !helpRepeats ? <p className="text-13 text-ds-muted">{q.description}</p> : null}
      </div>
      {readOnly ? (
        <ReadAnswer q={q} value={value} />
      ) : (
        <Input q={q} value={value} onChange={onChange} disabled={disabled} onUpload={onUpload} api={api} response={response} answers={answers} onBusy={setBusy} showErrors={Boolean(error)} />
      )}
      {helpBelow && !readOnly ? <p className="-mt-1 text-13 text-ds-muted">{q.description}</p> : null}
      {shownError ? (
        <p role="alert" className="flex items-center gap-1.5 text-11 font-medium text-danger-text">
          <Icon name="exclamation-circle" size="var(--fs-12)" />
          {shownError}
        </p>
      ) : null}
    </Card>
  );
}
