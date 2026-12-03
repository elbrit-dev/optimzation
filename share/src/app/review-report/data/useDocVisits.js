'use client';

/* The visit history of the doctors on screen — the server's `docvisits`
 * block, asked for as cards appear (the whole scope's history took ~23 s;
 * a page of 40 doctors is well under a second on the indexed Event table).
 *
 * A section calls want(ids) for what it shows and get(id) to read:
 *   undefined  not loaded yet (loading)
 *   false      the call failed
 *   { last: [BE, ABM, RBM, SM], months: [[month, level, n]], prev: [date, name, tier] | null }
 * Kept per (ask, month): `prev` is the last visit before the month. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchReviewAs } from './useReview';

const BATCH = 100;

export const DocVisitsContext = createContext(null);
export const useDocVisitsContext = () => useContext(DocVisitsContext);

export function useDocVisits(ask, month) {
  const askKey = [ask.gqlEnvironment, ask.gqlToken, ask.root ?? '', ask.fy ?? '', ask.upto ?? '', month ?? ''].join('|');
  const [store, setStore] = useState(() => new Map());
  const pending = useRef(new Set());
  const queue = useRef(new Set());
  const timer = useRef(null);
  const keyRef = useRef(askKey);
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => {
    keyRef.current = askKey;
    pending.current = new Set();
    queue.current = new Set();
    setStore(new Map());
  }, [askKey]);

  const flush = useCallback(() => {
    timer.current = null;
    const key = keyRef.current;
    const ids = [...queue.current];
    queue.current = new Set();
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      fetchReviewAs({ ...askRef.current, parts: 'docvisits', month, docs: batch.join(',') }).then(
        (a) => {
          if (keyRef.current !== key) return;
          const got = a?.docVisits?.doctors ?? {};
          setStore((prev) => {
            const next = new Map(prev);
            for (const id of batch) next.set(id, got[id] ?? { last: [null, null, null, null], months: [], prev: null });
            return next;
          });
        },
        () => {
          if (keyRef.current !== key) return;
          setStore((prev) => {
            const next = new Map(prev);
            for (const id of batch) next.set(id, false);
            return next;
          });
        },
      );
    }
  }, [month]);

  const want = useCallback((ids) => {
    let added = false;
    for (const id of ids) {
      if (!id || pending.current.has(id)) continue;
      pending.current.add(id);
      queue.current.add(id);
      added = true;
    }
    if (added && !timer.current) timer.current = setTimeout(flush, 30);
  }, [flush]);

  return useMemo(() => ({ get: (id) => store.get(id), want }), [store, want]);
}

/* For a section: ask for these doctors' visits whenever the list changes. */
export function useWantVisits(ids) {
  const dv = useDocVisitsContext();
  const key = ids.join(',');
  useEffect(() => {
    if (dv && ids.length) dv.want(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, dv?.want]);
  return dv;
}
