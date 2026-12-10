'use client';

/* The survey circles for Elbrit Ring Nav (18 Nov 2026). Ring Nav is the
 * home strip again — no "Surveys" wrapper, no child slot — and it draws the
 * survey circles itself: one per survey sent to the signed-in person, from
 * survey_my_list (as them), by the rules of ./tiles.js. A circle links to
 * <hrefBase>/<campaign>, the page with Survey Page on it.
 *
 * Same rhythm as the Ring Nav tiles: on mount, every `refreshEvery` ms and
 * back in the foreground (at most once a minute). The last answer per
 * environment + token is kept for the page's life, so a remount draws at
 * once. A failure is quiet — the strip just has no survey circles. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createSurveyApi } from '../api';
import { surveyTiles, teamTile } from './tiles';
import { approveTile } from '../components/ApprovalQueue';
import { DEFAULT_REFRESH_MS } from '@/app/ring-nav/data/useErpTiles';

const MIN_WAKE_MS = 60 * 1000;
const last = new Map();
const lastApprove = new Map();
const lastTeam = new Map();

export function useSurveyTiles({ enabled, gqlEnvironment = 'ERP', gqlToken, today, refreshEvery, hrefBase = '/survey' }) {
  const key = `${gqlEnvironment}|${gqlToken ?? ''}`;
  const [list, setList] = useState(() => last.get(key) ?? null);
  /* 27 Nov 2026 · approvers: answers waiting for them (survey_approval) → a "To approve" circle, as the artifact's Approver */
  const [approve, setApprove] = useState(() => lastApprove.get(key) ?? null);
  /* 9 Dec 2026 · managers: the surveys sent to their team (survey_team) → one "Survey" circle, the team view */
  const [team, setTeam] = useState(() => lastTeam.get(key) ?? null);
  const lastFetch = useRef(0);

  useEffect(() => {
    if (!enabled || !gqlToken?.trim()) return undefined;
    let stale = false;
    setList(last.get(key) ?? null);
    setApprove(lastApprove.get(key) ?? null);
    setTeam(lastTeam.get(key) ?? null);
    const api = createSurveyApi({ source: 'erp', gqlEnvironment, gqlToken });
    const load = async () => {
      lastFetch.current = Date.now();
      try {
        const res = await api.getMyList();
        last.set(key, res);
        if (!stale) setList(res);
      } catch (error) {
        console.warn('[RingNav] could not load the survey circles.', error);
      }
      try {
        const [p, d] = await Promise.all([api.approval({ action: 'list', which: 'pending' }), api.approval({ action: 'list', which: 'done' })]);
        const ap = { loaded: true, items: p?.items ?? [], done: d?.items ?? [] };
        lastApprove.set(key, ap);
        if (!stale) setApprove(ap);
      } catch (error) {
        console.warn('[RingNav] could not load the approvals.', error);
      }
      try {
        const t = await api.team({ action: 'surveys' });
        lastTeam.set(key, t);
        if (!stale) setTeam(t);
      } catch (error) {
        console.warn('[RingNav] could not load the team surveys.', error);
      }
    };
    load();
    const every = Number(refreshEvery) > 0 ? Math.max(Number(refreshEvery), 10000) : DEFAULT_REFRESH_MS;
    const id = setInterval(load, every);
    const wake = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetch.current > MIN_WAKE_MS) load();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      stale = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [enabled, key, gqlEnvironment, gqlToken, refreshEvery]);

  return useMemo(() => {
    if (!enabled || (!list && !approve && !team)) return NONE;
    const at = approveTile(approve, { hrefBase });
    const tt = teamTile(team, { hrefBase, today: today || list?.today || new Date().toISOString().slice(0, 10) });
    const day = today || list?.today || new Date().toISOString().slice(0, 10);
    return [...(tt ? [tt] : []), ...(list ? surveyTiles(list, day, { hrefBase }) : []), ...(at ? [at] : [])];
  }, [enabled, list, approve, team, today, hrefBase]);
}

const NONE = [];
