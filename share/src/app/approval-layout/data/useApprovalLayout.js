'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeItem } from './shape';
import { approveItem, countsOf, groupItems, matchesFilter, rejectItem, statusOf, subOptions } from './selectors';

/* The layout's screen state, and nothing else: which circle, which grouping,
   which status chip, which card is open, which item is in the sheet — plus
   the decisions, held for `undoMs` behind an Undo toast before they are
   handed to the caller. Nothing is fetched or saved here.

   A DECISION is shown at once (the item moves on), and the callback runs
   only when the toast times out. Undo puts the items back and nothing is
   sent. A second decision while a toast is up sends the first one straight
   away; so does leaving the screen. */
export function useApprovalLayout({
  items: itemsProp,
  levels,
  viewers,
  viewerIndex: viewerIndexProp,
  onViewerChange,
  groupByOptions,
  subByOptions,
  defaultFilter = 'need',
  undoMs = 5000,
  onApprove,
  onEditApprove,
  onReject,
}) {
  const [items, setItems] = useState(() => (itemsProp ?? []).map(normalizeItem));
  useEffect(() => setItems((itemsProp ?? []).map(normalizeItem)), [itemsProp]);

  const [viewerLocal, setViewerLocal] = useState(0);
  const viewerIndex = viewerIndexProp ?? viewerLocal;
  const viewer = viewers[viewerIndex] ?? viewers[0] ?? { name: '', role: '', level: 0 };
  const viewerLevel = viewer.level;

  const [groupBy, setGroupByState] = useState(groupByOptions[0] ?? 'team');
  const [group, setGroup] = useState('all');
  const [filter, setFilter] = useState(defaultFilter);
  const subs = useMemo(() => subOptions(groupBy, subByOptions), [groupBy, subByOptions]);
  const [subByState, setSubBy] = useState(null);
  const subBy = subs.includes(subByState) ? subByState : subs[0];
  const [open, setOpen] = useState(() => new Set());
  const [sheetId, setSheetId] = useState(null);
  const [toast, setToast] = useState(null);

  /* ---- worked out ---- */
  const groups = useMemo(() => groupItems(items, groupBy, viewerLevel), [items, groupBy, viewerLevel]);
  const inScope = useMemo(
    () => (group === 'all' ? items : (groups.find((g) => g.id === group)?.items ?? [])),
    [items, groups, group],
  );
  const totals = useMemo(() => countsOf(items, viewerLevel), [items, viewerLevel]);
  const scopeCounts = useMemo(() => countsOf(inScope, viewerLevel), [inScope, viewerLevel]);
  const visibleGroups = useMemo(
    () =>
      groups
        .filter((g) => group === 'all' || g.id === group)
        .map((g) => ({ ...g, shown: g.items.filter((it) => matchesFilter(it, filter, viewerLevel)) }))
        .filter((g) => g.shown.length > 0),
    [groups, group, filter, viewerLevel],
  );
  /* The first card that needs the viewer opens by itself, once per view. */
  useEffect(() => {
    if (group !== 'all' || open.size || !visibleGroups.length) return;
    const first = visibleGroups.find((g) => g.counts.need) ?? visibleGroups[0];
    setOpen(new Set([first.id]));
  }, [visibleGroups, group, open.size]);

  const sheetItem = sheetId == null ? null : (items.find((it) => it.id === sheetId) ?? null);

  /* ---- decisions, behind the undo toast ---- */
  const pending = useRef(null); // { send, timer }
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    p.send();
  }, []);
  useEffect(() => flush, [flush]);

  const decide = useCallback(
    (text, apply, send) => {
      flush();
      const before = items;
      setItems((list) => apply(list));
      const timer = setTimeout(() => {
        pending.current = null;
        setToast(null);
        send();
      }, undoMs);
      pending.current = { send, timer, before };
      setToast({ text, at: Date.now() });
      setSheetId(null);
    },
    [items, undoMs, flush],
  );

  const undo = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    setItems(p.before);
    setToast(null);
  }, []);

  const approve = useCallback(
    (ids) => {
      const list = [].concat(ids).filter((id) => {
        const it = items.find((x) => x.id === id);
        return it && statusOf(it, viewerLevel) === 'need';
      });
      if (!list.length) return;
      decide(
        list.length === 1 ? 'Approved' : `Approved ${list.length}`,
        (all) => all.map((it) => (list.includes(it.id) ? approveItem(it, levels) : it)),
        () => onApprove?.(list),
      );
    },
    [items, viewerLevel, levels, decide, onApprove],
  );

  const editAndApprove = useCallback(
    (id, values) => {
      decide(
        'Edited and approved',
        (all) => all.map((it) => (it.id === id ? approveItem({ ...it, ...values }, levels) : it)),
        () => onEditApprove?.(id, values),
      );
    },
    [levels, decide, onEditApprove],
  );

  /* meta: { question } when the reason named a question */
  const reject = useCallback(
    (id, reason, meta) => {
      decide(
        'Rejected',
        (all) => all.map((it) => (it.id === id ? rejectItem(it, reason) : it)),
        () => (meta ? onReject?.(id, reason, meta) : onReject?.(id, reason)),
      );
    },
    [decide, onReject],
  );

  return {
    items,
    viewer,
    viewerIndex,
    viewerLevel,
    setViewer: (i) => {
      if (viewerIndexProp == null) setViewerLocal(i);
      onViewerChange?.(i);
      setFilter(defaultFilter);
      setOpen(new Set());
      setSheetId(null);
    },
    groupBy,
    setGroupBy: (k) => {
      setGroupByState(k);
      setGroup('all');
      setOpen(new Set());
    },
    group,
    setGroup,
    filter,
    setFilter,
    subBy,
    subs,
    setSubBy,
    open,
    toggleOpen: (id) =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    groups,
    visibleGroups,
    totals,
    scopeCounts,
    inScope,
    sheetItem,
    openItem: setSheetId,
    closeSheet: () => setSheetId(null),
    toast,
    undo,
    approve,
    editAndApprove,
    reject,
  };
}
