/* Drill layout -- where the pages live (15 Dec 2026).

   pageStore   one entry per path: { status, data, error }. Kept outside React
               so a page landing (a background read, a card's own read) only
               redraws what reads that page, not the whole list.
   sessionCache  a page read before shows at once, then refreshes. Keyed by
               the signed-in token, so an impersonation never sees another
               person's figures. */

import { useSyncExternalStore } from 'react';

export function createPageStore() {
  let pages = {};
  const subs = new Set();
  return {
    get: (key) => pages[key],
    set(key, next) {
      const val = typeof next === 'function' ? next(pages[key]) : next;
      if (val === pages[key]) return;
      pages = { ...pages, [key]: val };
      subs.forEach((f) => f());
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}

/* One page, redrawn only when that page changes. `key` null = nothing. */
export function usePageEntry(store, key) {
  return useSyncExternalStore(
    store.subscribe,
    () => (key == null ? undefined : store.get(key)),
    () => undefined,
  );
}

function tokenTag() {
  try {
    const t = localStorage.getItem('token') || localStorage.getItem('token1') || '';
    let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  } catch { return 'x'; }
}

export function sessionCache(tag, ttl = 12 * 3600e3) {
  const k = (key) => `${tag}:${tokenTag()}:${key}`;
  return {
    get(key) {
      try {
        const raw = sessionStorage.getItem(k(key));
        if (!raw) return null;
        const v = JSON.parse(raw);
        return Date.now() - v.at < ttl ? v : null;
      } catch { return null; }
    },
    put(key, data) {
      try {
        sessionStorage.setItem(k(key), JSON.stringify({ at: Date.now(), data }));
      } catch {
        // Full: drop this tag's old entries and carry on without caching.
        try { Object.keys(sessionStorage).filter((x) => x.startsWith(`${tag}:`)).forEach((x) => sessionStorage.removeItem(x)); } catch { /* nothing to do */ }
      }
    },
  };
}
