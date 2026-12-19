/* useDrill -- the logic of a drill-down page, once for every page (15 Dec 2026).

   A page describes its LEVELS; this hook does the rest: where you are, the
   path, the side bar, chips / sort / search (reset when you move), which
   cards are open, reading + caching each level, background reads of the next
   picks, refresh. The <Drill> pieces (Drill.jsx) draw the result.

   Where you are is a PATH: the names picked so far. [] is the first level,
   [team] the second, [team, hq] the third... so path.length is the level.

   A level (define it at module level, so its functions keep one identity):
     id                       'teams'
     fetch(path, env)    req  → Promise<{ kids: [...] , ...anything }>
     card(kid, ctx)      req  the card for one kid (ctx.open, ctx.toggle)
     rail(kid, ctx)      req  side-bar row { label, value, color, avatar: [bg, fg], initials }
     railTop(ctx)             the "All" row { label, value, color }
     railLabel                'Teams' (side bar's aria label)
     railFrom: 'parent'       the side bar keeps the parent's list (a customer's
                              bills, with its sibling customers on the left);
                              or (data) => 'parent' | null, decided per page
     name(n)                  short name for the path ('… - ELPL' off)
     key(kid)                 kid's name in the path (default kid.name)
     opens(kid)               can it be opened as the next level (default true)
     title(ctx)               list heading
     patch(data, ctx)         adjust a page from others (ctx.root, ctx.parent)
     prep(data, ctx)          extras worked out once per page → ctx.x
     summary(ctx) / callout(ctx)   nodes above the list
     mini(ctx)                pinned bar { name, value, valueColor, pct, pctColor, extra }
     chips(ctx)               [[key, label, kid => bool]]; 'All' comes first by itself
     sorts                    [[key, label, (a, b) => n]]; the first is the default
     search                   show the search box from this many kids (default 8)
     searchText(kid)          what the search box matches (default kid.name)
     empty                    text (or ctx => text | null) when there is nothing

   Options: { levels, env, envKey, start(rootData) → path, rootLabel,
   cacheTag, freshMs, prefetch (how many next picks to read ahead), onError }.
   `env` is whatever the levels need besides the path (a month, its pace);
   `envKey` a string that changes when it does.

   On the last level a side-bar tap has nowhere to go: it opens that card in
   the list instead (unless the level shows its parent's list, railFrom).
   In development, missing level functions and two kids with one name are
   reported in the console. */

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPageStore, sessionCache, usePageEntry } from './store';

const NONE = [];
const DEV = process.env.NODE_ENV !== 'production';

/* Say what a level is missing before it fails inside a card (development
   only; an empty `levels` is always an error). A level needs fetch and card,
   and rail unless its side bar shows the parent's list (railFrom). */
function checkLevels(levels) {
  if (!Array.isArray(levels) || !levels.length) throw new Error('useDrill: `levels` must be a non-empty array');
  if (!DEV) return;
  levels.forEach((lv, i) => {
    const miss = ['fetch', 'card'].filter((f) => typeof lv[f] !== 'function');
    if (lv.railFrom !== 'parent' && typeof lv.rail !== 'function') miss.push('rail');
    if (lv.railFrom === 'parent' && i === 0) console.warn(`useDrill: level ${lv.id || i} has railFrom 'parent' but no parent`);
    if (miss.length) console.warn(`useDrill: level ${lv.id || i} is missing ${miss.join(', ')}`);
  });
}
/* A level setting that throws must not take the page down: log it, use the
   fallback. */
function safe(fn, fallback, what) {
  try { return fn(); } catch (e) { console.error(`useDrill: ${what} failed`, e); return fallback; }
}
function warnDupes(level, kids) {
  if (!DEV || !kids?.length) return;
  const seen = new Set();
  for (const k of kids) {
    const key = keyOfKid(level, k);
    if (key == null || key === '') { console.warn(`useDrill: a kid on level ${level.id} has no name/key`, k); return; }
    if (seen.has(key)) { console.warn(`useDrill: two kids on level ${level.id} share the key "${key}" -- give the level a key(kid)`); return; }
    seen.add(key);
  }
}
const keyOfKid = (level, kid) => (level.key ? level.key(kid) : kid.name);

export function useDrill({
  levels, env, envKey = '', start = () => [], rootLabel = 'All',
  cacheTag = 'drill', freshMs = 5 * 60e3, prefetch = 3, onError,
}) {
  useMemo(() => checkLevels(levels), [levels]);
  const store = useMemo(createPageStore, []);
  const cache = useMemo(() => sessionCache(cacheTag), [cacheTag]);
  const keyOf = useCallback((path) => `${envKey}|${path.join('|')}`, [envKey]);
  const envRef = useRef(env);
  envRef.current = env;
  const errRef = useRef(onError);
  errRef.current = onError;

  const [path, setPath] = useState(null);
  const [startPath, setStartPath] = useState(null);
  const [open, setOpen] = useState({});
  const [chip, setChipState] = useState('all');
  const [sortKey, setSortKey] = useState(null);
  const [q, setQ] = useState('');
  const [stamp, setStamp] = useState(() => new Date());
  const [scrollKey, setScrollKey] = useState(0);

  /* Read one path. A page read before shows at once from the cache and
     refreshes behind it; `quiet` (a prefetch, a card's own read) leaves the
     time stamp and the error alone. */
  const load = useCallback((p, { force = false, quiet = false } = {}) => {
    const level = levels[p.length];
    if (!level) return Promise.resolve();
    const key = keyOf(p);
    const cur = store.get(key);
    if (!force && cur && cur.status !== 'error') return Promise.resolve();
    const hit = !force ? cache.get(key) : null;
    if (hit && Date.now() - hit.at < freshMs) {
      store.set(key, { status: 'ready', data: hit.data });
      return Promise.resolve();
    }
    store.set(key, (old) => ({ status: hit ? 'refreshing' : 'loading', data: hit?.data ?? old?.data }));
    return level.fetch(p, envRef.current)
      .then((got) => {
        const data = got && typeof got === 'object' ? got : { kids: [] };
        cache.put(key, data);
        store.set(key, { status: 'ready', data });
        if (!quiet) setStamp(new Date());
      })
      .catch((e) => {
        store.set(key, (old) => ({ status: 'error', error: e?.message || String(e), data: old?.data }));
        if (!quiet) errRef.current?.(e);
      });
  }, [levels, keyOf, store, cache, freshMs]);

  const need = useCallback((p, force = false) => load(p, { quiet: true, force }), [load]);

  // The top first: its shape says where this person starts.
  useEffect(() => { load([]); }, [load]);
  const rootEntry = usePageEntry(store, keyOf([]));
  useEffect(() => {
    if (startPath || !rootEntry?.data) return;
    const s = safe(() => start(rootEntry.data), [], 'start') || [];
    setStartPath(s);
    setPath(s);
  }, [rootEntry, startPath, start]);

  const p = path || [];
  const depth = p.length;
  const level = levels[Math.min(depth, levels.length - 1)];
  const entry = usePageEntry(store, path ? keyOf(path) : null);
  /* The side bar shows the parent's list on a level that says so (railFrom),
     and on any level whose read failed -- so you can pick another (or the
     same one again, which reads it again). */
  const failedHere = depth > 0 && entry?.status === 'error' && !entry.data;
  /* railFrom may also be a function of the page (RxOrbit: a doctors page
     sits at any depth): (data) => 'parent' | null. */
  const fromParent = typeof level.railFrom === 'function'
    ? !!entry?.data && safe(() => level.railFrom(entry.data), null, `${level.id}.railFrom`) === 'parent'
    : level.railFrom === 'parent';
  const parentPath = useMemo(() => ((fromParent || failedHere) && depth > 0 ? p.slice(0, -1) : null), [fromParent, depth, path, failedHere]); // eslint-disable-line react-hooks/exhaustive-deps
  const parentLevel = parentPath ? levels[parentPath.length] : null;
  useEffect(() => { if (path) load(path); }, [path, load]);
  useEffect(() => { if (parentPath) load(parentPath); }, [parentPath, load]);

  const parentEntry = usePageEntry(store, parentPath ? keyOf(parentPath) : null);

  const [reveal, setReveal] = useState(null);
  /* Moving: a new path starts with every card shut and every filter off.
     go(next, { open: key }) opens that one card there and brings it into view
     (19 Dec 2026: a doctor named inside a card opens on its list, in place). */
  const go = useCallback((next, opts) => {
    if (!Array.isArray(next) || next.length > levels.length - 1) return;
    setPath(next);
    setOpen(opts?.open != null ? { [opts.open]: true } : {});
    if (opts?.open != null) setReveal({ key: opts.open, at: Date.now() });
    setChipState('all');
    setSortKey(null);
    setQ('');
    setScrollKey((n) => n + 1);
  }, [levels.length]);
  /* Last level: a side-bar tap opens that card in the list and brings it
     into view (filters off, so it is there). */
  const show = useCallback((k) => {
    setChipState('all');
    setQ('');
    setOpen((o) => ({ ...o, [k]: true }));
    setReveal({ key: k, at: Date.now() });
  }, []);
  const toggle = useCallback((k) => setOpen((o) => ({ ...o, [k]: !o[k] })), []);
  const setChip = useCallback((k) => setChipState((c) => (c === k ? 'all' : k)), []);

  /* The page as the level sees it: patched from the others, plus its extras. */
  const base = useMemo(() => ({ path: p, env, level, go, setChip, need, store, keyOf, root: rootEntry?.data, parent: parentEntry?.data }),
    [path, env, level, go, setChip, need, store, keyOf, rootEntry, parentEntry]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useMemo(() => {
    const d = entry?.data;
    return d && level.patch ? safe(() => level.patch(d, base), d, `${level.id}.patch`) : d;
  }, [entry, level, base]);
  const x = useMemo(() => (data && level.prep ? safe(() => level.prep(data, base), null, `${level.id}.prep`) : null), [data, level, base]);
  const ctx = useMemo(() => ({ ...base, data, x, page: entry }), [base, data, x, entry]);

  /* Background reads: once a page is in, its first few picks are read one at
     a time, so a tap in the side bar opens at once. */
  const sorts = level.sorts || NONE;
  const defaultCmp = sorts[0]?.[2];
  useEffect(() => {
    if (!data || !path || !levels[depth + 1] || !prefetch) return undefined;
    let stop = false;
    const kids = (data.kids || []).filter((k) => !level.opens || level.opens(k));
    const next = (defaultCmp ? kids.slice().sort(defaultCmp) : kids).slice(0, prefetch).map((k) => [...path, keyOfKid(level, k)]);
    const t = setTimeout(async () => {
      for (const n of next) { if (stop) return; await load(n, { quiet: true }); } // eslint-disable-line no-await-in-loop
    }, 900);
    return () => { stop = true; clearTimeout(t); };
  }, [data, path, depth, level, levels, defaultCmp, prefetch, load]);

  /* ---- the side bar ---- */
  const railLevel = parentLevel || level;
  const railCtx = useMemo(() => {
    if (!parentPath) return ctx;
    const pd = parentEntry?.data;
    const pctx = { ...base, path: parentPath, level: parentLevel };
    return { ...pctx, data: pd && parentLevel.patch ? safe(() => parentLevel.patch(pd, pctx), pd, `${parentLevel.id}.patch`) : pd };
  }, [ctx, base, parentPath, parentLevel, parentEntry]);
  const railSrc = railCtx.data;
  const railPath = parentPath || p;
  // On the last level (its own list in the side bar) there is no level below.
  const lastHere = !parentPath && !levels[railPath.length + 1];
  const rail = useMemo(() => {
    const kids = railSrc?.kids || [];
    const cmp = railLevel.sorts?.[0]?.[2];
    const list = cmp ? kids.slice().sort(cmp) : kids;
    const items = list.map((k) => {
      const key = keyOfKid(railLevel, k);
      const r = safe(() => railLevel.rail(k, railCtx), { label: String(key), value: '' }, `${railLevel.id}.rail`);
      return {
        key, ...r,
        on: parentPath ? p[p.length - 1] === key : !!(lastHere && open[key]),
        onClick: lastHere ? () => show(key) : () => go([...railPath, key]),
      };
    });
    const top = { count: items.length, ...(railLevel.railTop ? safe(() => railLevel.railTop(railCtx), {}, `${railLevel.id}.railTop`) : {}), on: !parentPath, onClick: () => go(railPath) };
    return { label: railLevel.railLabel || 'List', top, items };
  }, [railCtx, railLevel, parentPath, path, go, show, lastHere, lastHere && open]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- the path ---- */
  const crumbs = useMemo(() => {
    if (!startPath || !path) return [];
    const out = [];
    for (let i = startPath.length; i <= path.length; i += 1) {
      const to = path.slice(0, i);
      const nm = i === 0 ? rootLabel : (levels[i - 1].name ? safe(() => levels[i - 1].name(path[i - 1]), path[i - 1], 'name') : path[i - 1]);
      out.push({ key: to.join('|') || '/', label: nm, onClick: () => go(to) });
    }
    return out;
    // The page's data too: a level's name() may learn names from it.
  }, [startPath, path, levels, rootLabel, go, entry?.data]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- the list: chip → search → sort ---- */
  const kids = data?.kids || NONE;
  useEffect(() => { warnDupes(level, kids); }, [level, kids]);
  const chipDefs = useMemo(() => (level.chips ? safe(() => level.chips(ctx), NONE, `${level.id}.chips`) : NONE), [level, ctx]);
  const chips = useMemo(() => (kids.length
    ? [{ key: 'all', label: 'All', count: kids.length }, ...chipDefs.map(([key, label, test]) => ({ key, label, count: safe(() => kids.filter(test).length, 0, `${level.id} chip ${key}`) }))]
      .filter((c) => c.key === 'all' || c.count > 0)
    : NONE), [kids, chipDefs, level.id]);
  const sortNow = sorts.find(([k]) => k === sortKey) || sorts[0];
  const nextSort = useCallback(() => {
    if (!sorts.length) return;
    const i = sorts.findIndex(([k]) => k === (sortKey || sorts[0][0]));
    setSortKey(sorts[(i + 1) % sorts.length][0]);
  }, [sorts, sortKey]);
  const dq = useDeferredValue(q);
  const list = useMemo(() => safe(() => {
    const test = chipDefs.find(([k]) => k === chip)?.[2];
    const needle = dq.trim().toLowerCase();
    let out = test ? kids.filter(test) : kids.slice();
    if (needle) out = out.filter((k) => String((level.searchText ? level.searchText(k) : k.name) || '').toLowerCase().includes(needle));
    return sortNow ? out.sort(sortNow[2]) : out;
  }, kids, `${level.id} list`), [kids, chipDefs, chip, dq, sortNow, level]);

  const refresh = useCallback(() => {
    load([], { force: true });
    if (path) load(path, { force: true });
    if (parentPath) load(parentPath, { force: true });
  }, [load, path, parentPath]);

  const loading = !path || !entry || (entry.status === 'loading' && !entry.data);
  const failed = (rootEntry?.status === 'error' && !rootEntry.data) || (entry?.status === 'error' && !entry.data);

  return {
    path: p, level, ctx, store, keyOf,
    status: failed ? 'error' : loading ? 'loading' : 'ready',
    busy: entry?.status === 'loading' || entry?.status === 'refreshing',
    stamp, refresh, scrollKey, reveal,
    crumbs, rail, go,
    title: data && level.title ? safe(() => level.title(ctx), '', `${level.id}.title`) : '',
    summary: data && level.summary ? safe(() => level.summary(ctx), null, `${level.id}.summary`) : null,
    mini: data && level.mini ? safe(() => level.mini(ctx), null, `${level.id}.mini`) : null,
    callout: data && level.callout && chip === 'all' ? safe(() => level.callout(ctx), null, `${level.id}.callout`) : null,
    chips, chip, setChip,
    sort: sortNow ? { label: sortNow[1], next: nextSort } : null,
    search: kids.length > (level.search ?? 8) ? { value: q, onChange: setQ } : null,
    list, total: kids.length, open, toggle, kidKey: (k) => keyOfKid(level, k),
    empty: kids.length ? 'Nothing matches' : (typeof level.empty === 'function' ? safe(() => level.empty(ctx), 'Nothing here', `${level.id}.empty`) : (level.empty ?? 'Nothing here')),
  };
}

/* A card that opens into another level's page (a team card's HQ, its
   customers): reads it once `path` is given, redraws only when it changes. */
export function useSubPage(ctx, path) {
  const key = path ? ctx.keyOf(path) : null;
  useEffect(() => { if (path) ctx.need(path); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return usePageEntry(ctx.store, key);
}
