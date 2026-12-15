import { useSyncExternalStore } from 'react';
import Router from 'next/router';
import * as Sentry from '@sentry/nextjs';
import app from '../firebase';
import { dropListCaches } from '../lib/queryCaches';

/**
 * IMPERSONATION: signing in as someone else, and getting back.
 *
 * The header's Switch used to show only when the ACTIVE ERP user (`me`) was
 * in IT / MIS / Marketing or the CEO. Impersonating swaps that ERP token, so
 * after switching into someone without those rights the button vanished and
 * the only way back was to log out and in again. This keeps the real person's
 * own token aside for the whole session:
 *
 *   switchTo(id, reason, name)  the FIRST switch saves your own token; a jump
 *                               from A to B keeps it (A's is never saved)
 *   backToSelf()                puts your own token back
 *
 * The Login page (/login/<id>/<name>/<reason>) still does the swap: it asks
 * /api/auth/impersonate for the person's token (the server checks the real
 * person may impersonate) and stores it as localStorage "token". Both actions load a whole new page rather than
 * routing client-side, so nothing from the previous person's session stays in
 * memory. Logout's localStorage.clear() drops the saved token too.
 *
 * Every switch and return goes to Sentry ("Impersonation: switch" / "back to
 * self"), and while it lasts every event carries the tags impersonating and
 * impersonator.
 *
 * Used by components/ImpersonateSwitch.jsx (the button and sheet) and by the
 * app shell (components/shell/AppShell.jsx).
 */

const STORE = 'elbrit.impersonation';
const TOKEN = 'token';
const LOGIN_PREFIX = '/login/';
const PLACEHOLDER_ID = '[id]';

export const DEFAULT_DEPARTMENTS = ['IT - ELPL', 'MIS - ELPL', 'Marketing - ELPL'];
export const DEFAULT_DESIGNATIONS = ['Chief Executive Officer'];

/* ---------------------------------------------
   STORAGE
--------------------------------------------- */

function readRecord() {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeRecord(record) {
  try {
    if (record) localStorage.setItem(STORE, JSON.stringify(record));
    else localStorage.removeItem(STORE);
  } catch {
    // Storage blocked: impersonation still works, Back to me won't.
  }
}

function readToken() {
  try {
    return localStorage.getItem(TOKEN);
  } catch {
    return null;
  }
}

/** The person really signed in (Firebase), whoever's ERP token is in use. */
/** The real person's ERP token: the one saved on the first switch, or the
    current one when nobody is being impersonated. */
export function actorToken() {
  return readRecord()?.originalToken || (typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN) : null);
}

export function currentActor() {
  try {
    const user = app.auth().currentUser;
    if (!user) return null;
    return {
      uid: user.uid,
      name: user.displayName || null,
      email: user.email || null,
      phone: user.phoneNumber || null,
    };
  } catch {
    return null;
  }
}

export function actorLabel(actor) {
  return actor?.email || actor?.phone || actor?.name || actor?.uid || 'unknown';
}

/** The id in /login/<id>/..., or null for any other page or the placeholder. */
function loginTarget(url) {
  const path = String(url || '').split(/[?#]/)[0];
  if (!path.startsWith(LOGIN_PREFIX)) return null;
  let id = path.slice(LOGIN_PREFIX.length).split('/')[0] || '';
  try {
    id = decodeURIComponent(id);
  } catch {
    // keep it raw
  }
  return id && id !== PLACEHOLDER_ID ? id : null;
}

/** Signed in as someone else: a saved own token that isn't the one in use. */
function isActive(record) {
  const token = readToken();
  return Boolean(record?.originalToken && token && token !== record.originalToken);
}

/* ---------------------------------------------
   ONE RELOAD AFTER A SWITCH (20 Nov 2026)
   After the token swap the first page still showed the previous person: the
   greeting ("Good morning, <you>"), and the planner's logged-in user, so its
   Field strip vanished and "your manager" came from the wrong person. The
   app's cached "Me" record catches up a few seconds later, but what was
   already rendered does not. So a switch (or Back to me) leaves a mark; once
   off the Login page and "Me" has turned into someone else, the page reloads
   once, the same as the manual reload that fixed it in testing.
--------------------------------------------- */

const RELOAD_KEY = 'elbrit.identity.reload';
const RELOAD_WAIT_MS = 25000;

function meCode() {
  try {
    return JSON.parse(localStorage.getItem('Me') || '{}').employee || null;
  } catch {
    return null;
  }
}

function markReload() {
  try {
    localStorage.setItem(RELOAD_KEY, JSON.stringify({ before: meCode(), at: Date.now() }));
  } catch {
    // storage blocked: no reload, the old behaviour
  }
}

let reloadWatch = null;
function watchReload() {
  if (reloadWatch || loginTarget(window.location.pathname)) return; // the Login page is still swapping
  let mark = null;
  try {
    mark = JSON.parse(localStorage.getItem(RELOAD_KEY) || 'null');
  } catch {
    mark = null;
  }
  if (!mark) return;
  const drop = () => {
    try {
      localStorage.removeItem(RELOAD_KEY);
    } catch {
      // nothing to drop
    }
  };
  if (Date.now() - (mark.at || 0) > 2 * 60 * 1000) return drop(); // stale mark
  const started = Date.now();
  reloadWatch = setInterval(() => {
    const now = meCode();
    if (now && now !== mark.before) {
      clearInterval(reloadWatch);
      drop();
      window.location.reload();
    } else if (Date.now() - started > RELOAD_WAIT_MS) {
      clearInterval(reloadWatch);
      reloadWatch = null;
      drop();
    }
  }, 500);
}

/**
 * Save the own token before the Login page swaps it. Only the FIRST switch
 * saves: during a jump from A to B the token in use is A's, not yours.
 */
function rememberSelf(target, reason) {
  const existing = readRecord();
  let record = existing?.originalToken ? existing : null;
  if (!record) {
    const token = readToken();
    if (!token) return null; // not signed in to the ERP: nothing to come back to
    record = { originalToken: token, actor: currentActor(), startedAt: new Date().toISOString(), switches: 0 };
  }
  record.target = String(target);
  record.reason = reason || '';
  record.switchedAt = new Date().toISOString();
  record.switches = (record.switches || 0) + 1;
  writeRecord(record);
  markReload();
  return record;
}

/* ---------------------------------------------
   SENTRY
--------------------------------------------- */

function report(kind, record, extra = {}) {
  try {
    Sentry.captureEvent({
      message: `Impersonation: ${kind}`,
      level: 'info',
      fingerprint: ['impersonation', kind],
      tags: {
        'impersonation.kind': kind,
        'impersonation.target': record?.target || 'unknown',
        'impersonation.actor': actorLabel(record?.actor),
      },
      contexts: {
        impersonation: {
          target: record?.target ?? null,
          reason: record?.reason ?? null,
          actor: record?.actor ?? null,
          startedAt: record?.startedAt ?? null,
          switches: record?.switches ?? null,
          ...extra,
        },
      },
    });
  } catch {
    // Telemetry must never block a switch.
  }
}

function tagScope(record, active) {
  try {
    Sentry.setTag('impersonating', active ? record.target : undefined);
    Sentry.setTag('impersonator', active ? actorLabel(record.actor) : undefined);
  } catch {
    // no Sentry
  }
}

/* ---------------------------------------------
   STORE (one per page, shared by every reader)
--------------------------------------------- */

const IDLE = Object.freeze({ active: false, target: null, reason: null, actor: null, startedAt: null, switches: 0 });

let snapshot = IDLE;
const listeners = new Set();
let uninstall = null;

function compute() {
  let record = readRecord();
  // A switch that never took (unknown person, ERP error) leaves our own token
  // in place: forget it once we're off the Login page.
  if (record && !isActive(record) && !loginTarget(window.location.pathname)) {
    writeRecord(null);
    record = null;
  }
  const active = isActive(record);
  tagScope(record, active);
  return active
    ? {
        active: true,
        target: record.target ?? null,
        reason: record.reason ?? null,
        actor: record.actor ?? null,
        startedAt: record.startedAt ?? null,
        switches: record.switches ?? 1,
      }
    : IDLE;
}

function refresh() {
  const next = compute();
  const same = Object.keys(IDLE).every((k) => Object.is(next[k], snapshot[k]));
  if (same) return;
  snapshot = next;
  listeners.forEach((fn) => fn());
}

function install() {
  // A switch that didn't come through switchTo (an old modal, a typed URL):
  // still save the own token before the Login page replaces it. The Login
  // page only writes the token after its ERP call returns, so this is first.
  const onRouteStart = (url) => {
    const target = loginTarget(url);
    if (target && !readRecord()) rememberSelf(target, null);
  };
  const opened = loginTarget(window.location.pathname);
  if (opened && !readRecord()) rememberSelf(opened, null);

  const onVisible = () => document.visibilityState === 'visible' && refresh();
  // the Login page hands over to "/" by route change or a full load: watch either way
  const onRouteDone = () => {
    refresh();
    watchReload();
  };
  Router.events.on('routeChangeStart', onRouteStart);
  Router.events.on('routeChangeComplete', onRouteDone);
  window.addEventListener('storage', refresh);
  document.addEventListener('visibilitychange', onVisible);
  refresh();
  watchReload();
  return () => {
    Router.events.off('routeChangeStart', onRouteStart);
    Router.events.off('routeChangeComplete', onRouteDone);
    window.removeEventListener('storage', refresh);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

function subscribe(fn) {
  listeners.add(fn);
  if (!uninstall) uninstall = install();
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && uninstall) {
      uninstall();
      uninstall = null;
    }
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => IDLE;

/* ---------------------------------------------
   ACTIONS
--------------------------------------------- */

/** Sign in as `id` (phone or email). Returns false if there was nothing to do. */
export function switchTo(id, reason, name) {
  const target = id == null ? '' : String(id).trim();
  if (!target) {
    console.warn('Impersonation: Switch to person needs a phone number or email.');
    return false;
  }
  const record = rememberSelf(target, reason);
  if (!record) {
    console.warn('Impersonation: not signed in to the ERP, nothing to switch from.');
    return false;
  }
  report('switch', record, { jump: record.switches > 1 });
  const who = name || actorLabel(record.actor);
  const seg = (v) => encodeURIComponent(v == null || v === '' ? '-' : String(v));
  window.location.assign(`${LOGIN_PREFIX}${seg(target)}/${seg(who)}/${seg(reason)}`);
  return true;
}

/** Back to the account you signed in with, on the home page. */
export async function backToSelf() {
  const record = readRecord();
  if (record?.originalToken) {
    try {
      localStorage.setItem(TOKEN, record.originalToken);
    } catch {
      return;
    }
    report('back to self', record);
    markReload();
  }
  writeRecord(null);
  // The impersonated person's saved lists must not show as yours.
  await dropListCaches();
  window.location.replace('/');
}

/** May `me` see Switch? Allowed department/designation, or impersonating now. */
export function isAllowed(me, { active, departments = DEFAULT_DEPARTMENTS, designations = DEFAULT_DESIGNATIONS } = {}) {
  if (active) return true;
  const department = me?.department__name || me?.department?.name || me?.department;
  const designation = me?.designation__name || me?.designation?.name || me?.designation;
  return departments.includes(department) || designations.includes(designation);
}

/** { active, target, reason, actor, startedAt, switches } — re-renders on change. */
export function useImpersonation() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
