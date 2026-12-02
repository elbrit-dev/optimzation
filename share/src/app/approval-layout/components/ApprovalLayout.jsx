'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, cx } from '@/design-system';
import L from './look.module.css';
import { PinnedBarSpacer } from '@/app/secondary-entry/components/PinnedBar';
import { DEFAULT_CHIPS, GROUP_BY, STATUS, SUB_BY, dayLabel, formatAmount } from '../data/shape';
import { chainOf, groupItems, statusOf } from '../data/selectors';
import { useApprovalLayout } from '../data/useApprovalLayout';
import { ApprovalHeader } from './ApprovalHeader';
import { ApprovingAs } from './ApprovingAs';
import { CircleRow } from './CircleRow';
import { ProgressBanner } from './ProgressBanner';
import { StatusChips } from './StatusChips';
import { GroupCard } from './GroupCard';
import { SubGroup } from './SubGroupHeader';
import { ApprovalListRow } from './ApprovalListRow';
import { ApproveBar } from './ApproveBar';
import { DecisionSheet } from './DecisionSheet';
import { DecisionFooter } from './DecisionFooter';
import { AIChecks, DeckStats, PhotoStrip, ReasonSheet, SwipeActions, SwipeDeck, ViewSwitch } from './swipe/SwipeParts';
import { UndoToast } from './UndoToast';
import { AIRead } from './AIRead';
import { reasonGroupsFor } from '../data/reasons';
import { QuestionView } from './questions/QuestionViews';

/* ApprovalLayout — the shared approver screen, top to bottom:

     ApprovalHeader    back · title · month (optional)
     ApprovingAs       who is deciding · View as another level
     CircleRow         All ⌄ (By team / person / day) · one circle per group
     ProgressBanner    done of total · needs you · bar or counts
     StatusChips       All · Need you · In chain · AI flagged · Approved · Rejected
     ViewSwitch        List | Cards (when `views` has both)
     Cards:            SwipeDeck (what needs you, one card at a time) · SwipeActions ✕ ↶ ✓ · ReasonSheet
     List:
     GroupCard × n     a group, split by Type / Team / Person / Day,
                       SubGroupHeader + ApprovalListRow under each slice
     ApproveBar        pinned: done of total · Approve N, with the undo toast
     DecisionSheet     one item: chain · the item's own content (slot) ·
                       DecisionFooter (Reject · Edit and approve · Approve)

   LAYOUT ONLY. It knows nothing about what is being approved and fetches
   nothing: the items come in already shaped (data/shape.js), and each
   decision goes out through onApprove / onEditApprove / onReject after the
   undo window. What the sheet shows for an item is `renderDetail(item)`;
   without one it lists the item's own facts. */

/* an item as a swipe card (SwipeParts): the screen can pass its own `toCard`; by default it uses the item's fields */
function defaultToCard(item) {
  return {
    id: item.id,
    type: item.type?.name ? { label: item.type.name, icon: item.type.icon, color: item.type.color } : null,
    title: item.title,
    subtitle: [item.subtitle, item.person?.name && !String(item.subtitle || '').includes(item.person.name) ? `by ${item.person.name}` : '', item.day ? dayLabel(item.day) : ''].filter(Boolean).join(' · '),
    amount: item.amount != null ? formatAmount(item.amount) : null,
    score: item.score ?? null,
    checks: item.checks ?? (item.note ? [{ ok: item.note.tone !== 'danger', text: item.note.text }] : []),
    media: item.media ?? [],
    questionCount: item.questionCount ?? 0,
  };
}

/* the sheet's default body: the item's photos and map (tap to move), the AI checks, what the AI read, every fact and
   a survey's answers. compact (inside a swipe card, which already shows the photos and checks): the rest only. */
function SectionLabel({ children }) {
  return <span className="text-10 font-bold uppercase tracking-wider text-ds-muted">{children}</span>;
}

function DefaultDetail({ item, showAmount, compact = false }) {
  const [mi, setMi] = useState(0);
  const rows = [
    ['Raised by', item.person.name],
    ['Team', item.team.name],
    ['Type', item.type.name],
    ['Day', dayLabel(item.day)],
    showAmount && item.amount != null ? ['Amount', formatAmount(item.amount)] : null,
    item.tag && item.tagLabel ? [item.tagLabel, item.tag] : null,
    item.score ? ['AI score', `${item.score.value}%`] : null,
    !item.checks && item.note ? ['Check', item.note.text] : null,
  ].filter(Boolean);
  /* inside a swipe card: three tight sections with hairlines between — what the AI read, the facts in two columns,
     and a survey's answers as rows (no boxes inside boxes) */
  if (compact) {
    return (
      <div className="flex flex-col divide-y divide-line-subtle">
        {item.aiRead ? (
          <div className="pb-3">
            <AIRead read={item.aiRead} dense />
          </div>
        ) : null}
        <div className="flex flex-col gap-2 py-3">
          <SectionLabel>Details</SectionLabel>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
            {rows.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-11 text-ds-muted">{k}</dt>
                <dd className="m-0 truncate text-13 font-semibold text-heading">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        {item.questions?.length ? (
          <div className="flex flex-col gap-1 pt-3">
            <SectionLabel>Answers · {item.questions.length}</SectionLabel>
            <div className="flex flex-col">
              {item.questions.map((q, i) => (
                <QuestionView key={i} q={q} n={i + 1} dense />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {!compact && item.media?.length ? (
        <div className="h-64 overflow-hidden rounded-lg">
          <PhotoStrip media={item.media} index={mi} onIndex={setMi} score={item.score} />
        </div>
      ) : null}
      {!compact && item.checks?.length ? (
        <div className="flex flex-col gap-1.5 rounded-lg border border-line-subtle p-3">
          <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">AI checks</span>
          <AIChecks checks={item.checks} />
        </div>
      ) : null}
      {/* what the AI read (from the photo, the bill, the map) */}
      {item.aiRead ? <AIRead read={item.aiRead} /> : null}
    <dl className="flex flex-col overflow-hidden rounded-lg border border-line-subtle text-12">
      {rows.map(([k, v], i) => (
        <div key={k} className={cx('flex justify-between gap-3 px-3 py-2', i && 'border-t border-line-subtle')}>
          <dt className="text-ds-secondary">{k}</dt>
          <dd className="m-0 text-right font-medium text-heading">{v}</dd>
        </div>
      ))}
    </dl>
      {/* a survey: every question, drawn by its type */}
      {item.questions?.length ? (
        <div className="flex flex-col gap-2">
          <span className="text-11 font-semibold uppercase tracking-wide text-ds-muted">Answers · {item.questions.length}</span>
          {item.questions.map((q, i) => (
            <QuestionView key={i} q={q} n={i + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* the List / Cards choice, kept for this visit (sessionStorage) */
const VIEW_KEY = 'approval-layout-view';

export function ApprovalLayout({
  title = 'Approvals',
  items,
  levels = [],
  viewers = [],
  viewerIndex,
  onViewerChange,
  groupBy = GROUP_BY,
  subBy = SUB_BY,
  chips = DEFAULT_CHIPS,
  banner = 'bar',
  showAmount = true,
  month,
  reasons = [],
  editFields = [],
  bulk = { label: 'Approve all' },
  renderDetail,
  undoMs = 5000,
  bottomGap,
  onBack,
  onApprove,
  onEditApprove,
  onReject,
  className,
  /* 1 Dec 2026 · List | Cards under the status chips; Cards = the swipe deck of what needs you */
  views = ['list', 'cards'],
  defaultView = 'list',
  toCard = defaultToCard,
  /* 1 Dec 2026 · the screen's own editor for Edit and approve (anything the item has, not only a few fields):
       { can(item) → bool, init(item) → value, render({ item, value, onChange }) → node, changed(item, value) → bool }
     Edit and approve swaps the sheet's content for render(); Done keeps the changes on the answer (it still waits);
     Approve / ✓ then sends onEditApprove(id, value) — 3 Dec 2026: an edit never approves by itself. */
  editor = null,
}) {
  const s = useApprovalLayout({
    items,
    levels,
    viewers,
    viewerIndex,
    onViewerChange,
    groupByOptions: groupBy,
    subByOptions: subBy,
    undoMs,
    onApprove,
    onEditApprove,
    onReject,
  });
  const rootRef = useRef(null);
  const [barHeight, setBarHeight] = useState(0);
  const barGap = bottomGap ?? 'var(--space-12)';
  const [sheetStart, setSheetStart] = useState('decide');
  const [view, setViewState] = useState(() => {
    let kept = null;
    try {
      kept = window.sessionStorage.getItem(VIEW_KEY);
    } catch {
      kept = null;
    }
    return kept && views.includes(kept) ? kept : views.includes(defaultView) ? defaultView : views[0] || 'list';
  });
  const setView = (v) => {
    setViewState(v);
    try {
      window.sessionStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode: kept for this visit only */
    }
  };
  const [reasonFor, setReasonFor] = useState(null);
  /* the deck's size when Cards was opened (or the circle changed), so the line reads 2 of 12, 3 of 12 … */
  const deckStart = useRef({ key: null, n: 0 });

  const needIds = (list) => list.filter((it) => statusOf(it, s.viewerLevel) === STATUS.NEED).map((it) => it.id);
  const open = (id, start = 'decide') => {
    setSheetStart(start);
    s.openItem(id);
  };

  const sheetStatus = s.sheetItem ? statusOf(s.sheetItem, s.viewerLevel) : null;
  const [editing, setEditing] = useState(null); // { id, value }
  /* 3 Dec 2026 · Edit doesn't approve: Done keeps the changes on the answer (it still waits); ✓ / Approve then approves
     WITH them; Reject drops them. { id: value } */
  const [held, setHeld] = useState({});
  const dropHeld = (ids) =>
    setHeld((h) => {
      const n = { ...h };
      [].concat(ids).forEach((id) => delete n[id]);
      return n;
    });
  const approveIds = (ids) => {
    const list = [].concat(ids);
    const withEdits = list.filter((id) => held[id] != null);
    withEdits.forEach((id) => s.editAndApprove(id, held[id]));
    const rest = list.filter((id) => held[id] == null);
    if (rest.length) s.approve(rest);
    if (withEdits.length) dropHeld(withEdits);
  };
  const rejectOne = (id, reason, meta) => {
    dropHeld(id);
    s.reject(id, reason, meta);
  };
  const startEdit = (it) => setEditing({ id: it.id, value: held[it.id] != null ? held[it.id] : editor.init ? editor.init(it) : null });
  const sheetId = s.sheetItem?.id ?? null;
  useEffect(() => setEditing(null), [sheetId]);
  /* 2 Dec 2026 · Edit on a card: open that answer straight into Edit and approve (after the reset above) */
  const [editNext, setEditNext] = useState(null);
  useEffect(() => {
    if (!editNext || sheetId !== editNext || !s.sheetItem) return;
    if (editor) startEdit(s.sheetItem);
    setEditNext(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetId, editNext]);
  const canEditItem = (it) => Boolean(it && ((editor && (editor.can ? editor.can(it) : true)) || (!editor && editFields.length)));
  const editCard = (id) => {
    if (editor) {
      setEditNext(id);
      open(id, 'decide');
    } else open(id, 'edit');
  };
  const isEditing = Boolean(editor && editing && editing.id === sheetId && s.sheetItem);
  const canEditor = Boolean(editor && s.sheetItem && (editor.can ? editor.can(s.sheetItem) : true));
  const scopeNeed = needIds(s.inScope);
  const barAction = bulk
    ? { label: bulk.label ?? 'Approve all', count: scopeNeed.length, onClick: () => approveIds(scopeNeed) }
    : { label: 'Review', count: scopeNeed.length, onClick: () => s.setFilter('need') };

  return (
    <section ref={rootRef} className={cx('flex w-full flex-col gap-3', className)}>
      {title ? <ApprovalHeader title={title} onBack={onBack} month={month} /> : null}
      {viewers.length ? <ApprovingAs viewers={viewers} value={s.viewerIndex} onChange={s.setViewer} /> : null}

      <CircleRow
        groups={s.groups}
        totalNeed={s.totals.need}
        totalChain={s.totals.chain}
        groupBy={s.groupBy}
        groupByOptions={groupBy}
        selected={s.group}
        onSelect={s.setGroup}
        onGroupBy={s.setGroupBy}
      />

      <ProgressBanner counts={s.scopeCounts} mode={banner} showAmount={showAmount} />
      <StatusChips chips={chips} counts={s.scopeCounts} value={s.filter} onChange={s.setFilter} />
      {views.length > 1 ? <ViewSwitch value={view} onChange={setView} /> : null}

      {view === 'cards' ? (
        (() => {
          /* the deck: what needs you in the circle picked, oldest first; approve shows the Undo toast like the list */
          const need = s.inScope.filter((it) => statusOf(it, s.viewerLevel) === STATUS.NEED);
          const deck = need.map(toCard);
          const front = deck[0];
          /* no Approve-all bar here: the line above says where you are; the side tab says how many more */
          return (
            /* 2 Dec 2026 · a phone-sized deck, centred, on a wide screen too */
            <div className="mx-auto flex w-full max-w-[440px] flex-col gap-2.5">
              {(() => {
                const key = `${s.group}|${s.viewerLevel}`;
                if (deckStart.current.key !== key || need.length > deckStart.current.n) deckStart.current = { key, n: need.length };
                return null;
              })()}
              <DeckStats
                at={deckStart.current.n - need.length}
                total={deckStart.current.n}
                approved={s.scopeCounts.done}
                rejected={s.scopeCounts.bad}
                flagged={need.filter((it) => it.note?.tone === 'danger').length}
                toast={s.toast ? <UndoToast text={s.toast.text ?? s.toast} onUndo={s.undo} /> : null}
              />
              <div className="flex h-[560px] flex-col pr-2">
              <SwipeDeck
                items={deck}
                onApprove={(id) => approveIds([id])}
                onReject={(id) => setReasonFor(id)}
                renderDetail={(id) => {
                  const it = need.find((x) => x.id === id);
                  return it ? (renderDetail ? renderDetail(it, { card: true }) : <DefaultDetail item={it} showAmount={showAmount} compact />) : null;
                }}
                holding={reasonFor != null}
                actions={({ approve, reject, canDecide, item }) => (
                  <SwipeActions
                    canDecide={canDecide}
                    onReject={reject}
                    onApprove={approve}
                    onEdit={item && canEditItem(need.find((x) => x.id === item.id)) ? () => editCard(item.id) : null}
                    note={item && held[item.id] != null ? 'Your changes · ✓ approves them' : null}
                  />
                )}
                empty={{ text: `${s.scopeCounts.done} approved · ${s.scopeCounts.bad} rejected` }}
              />
              </div>
            </div>
          );
        })()
      ) : s.visibleGroups.length ? (
        s.visibleGroups.map((g) => {
          const isOpen = s.group !== 'all' || s.open.has(g.id);
          const groupNeed = needIds(g.items);
          return (
            <GroupCard
              key={g.id}
              group={g}
              groupBy={s.groupBy}
              shownCount={g.shown.length}
              open={isOpen}
              onToggle={() => (s.group === 'all' ? s.toggleOpen(g.id) : s.setGroup('all'))}
              subBy={s.subBy}
              subs={s.subs}
              onSubBy={s.setSubBy}
              showAmount={showAmount}
              approveAll={bulk ? { label: bulk.label ?? 'Approve all', count: groupNeed.length, onClick: () => approveIds(groupNeed) } : null}
            >
              {groupItems(g.shown, s.subBy, s.viewerLevel).map((sub) => {
                const subNeed = needIds(sub.items);
                return (
                  <SubGroup
                    key={sub.id}
                    name={sub.name}
                    count={sub.items.length}
                    need={subNeed.length}
                    amount={sub.counts.amount}
                    showAmount={showAmount}
                    onApprove={bulk ? () => approveIds(subNeed) : null}
                  >
                    {sub.items.map((it) => (
                      <ApprovalListRow
                        key={it.id}
                        item={it}
                        status={statusOf(it, s.viewerLevel)}
                        levels={levels}
                        showAmount={showAmount}
                        onOpen={(id) => open(id)}
                        onReject={(id) => open(id, 'reject')}
                      />
                    ))}
                  </SubGroup>
                );
              })}
            </GroupCard>
          );
        })
      ) : (
        <p className="py-10 text-center text-12 text-ds-muted">Nothing here for this status.</p>
      )}

      {view === 'cards' ? null : <PinnedBarSpacer height={barHeight} bottomGap={barGap} />}
      {view === 'cards' ? null : (
      <ApproveBar
        anchorRef={rootRef}
        bottomGap={barGap}
        onHeight={setBarHeight}
        counts={s.totals}
        showAmount={showAmount}
        action={barAction}
        toast={s.toast}
        onUndo={s.undo}
        onInfo={() => {
          s.setGroup('all');
          s.setFilter('need');
        }}
      />
      )}

      <ReasonSheet
        open={reasonFor != null}
        title={(() => {
          const it = s.items.find((x) => x.id === reasonFor);
          return it?.redo ? `Send back to ${it.redo.to}?` : undefined;
        })()}
        note={(() => {
          const it = s.items.find((x) => x.id === reasonFor);
          return it?.redo ? `It goes back to ${it.redo.to} to redo. They see the reason.` : undefined;
        })()}
        groups={(() => {
          const it = s.items.find((x) => x.id === reasonFor);
          return reasonGroupsFor(it, typeof reasons === 'function' ? reasons(it) : reasons);
        })()}
        onPick={(r, meta) => {
          rejectOne(reasonFor, r, meta);
          setReasonFor(null);
        }}
        onClose={() => setReasonFor(null)}
      />

      <DecisionSheet
        item={s.sheetItem}
        status={sheetStatus}
        steps={s.sheetItem ? chainOf(s.sheetItem, levels, s.viewerLevel) : []}
        onClose={s.closeSheet}
        footer={
          isEditing ? (
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
              <button type="button" className={cx(L.sbtn, L.sGhost)} onClick={() => setEditing(null)}>
                Back
              </button>
              <button
                type="button"
                className={cx(L.sbtn, L.sPrimary)}
                disabled={editor.changed ? !editor.changed(s.sheetItem, editing.value) && held[s.sheetItem.id] == null : false}
                onClick={() => {
                  const v = editing.value;
                  const id = s.sheetItem.id;
                  if (editor.changed && !editor.changed(s.sheetItem, v)) dropHeld(id);
                  else setHeld((h) => ({ ...h, [id]: v }));
                  setEditing(null);
                }}
              >
                <Icon name="check" />
                Done
              </button>
            </div>
          ) : s.sheetItem ? (
            <div className="flex flex-col gap-2">
            {held[s.sheetItem.id] != null ? (
              <p role="status" className="flex items-center gap-2 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
                <Icon name="pencil" size="sm" className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <b className="font-semibold">Your changes</b> · not approved yet
                </span>
                <button type="button" onClick={() => dropHeld(s.sheetItem.id)} className="shrink-0 font-semibold underline underline-offset-2">
                  Discard
                </button>
              </p>
            ) : null}
            <DecisionFooter
              item={s.sheetItem}
              reasonGroups={reasonGroupsFor(s.sheetItem, typeof reasons === 'function' ? reasons(s.sheetItem) : reasons)}
              editFields={editFields}
              startIn={sheetStart}
              approveLabel={held[s.sheetItem.id] != null ? 'Approve with your changes' : undefined}
              editLabel={held[s.sheetItem.id] != null ? 'Edit again' : undefined}
              onApprove={() => approveIds([s.sheetItem.id])}
              onEditApprove={editFields.length ? (values) => s.editAndApprove(s.sheetItem.id, values) : null}
              onEditStart={canEditor ? () => startEdit(s.sheetItem) : null}
              onReject={(reason, meta) => rejectOne(s.sheetItem.id, reason, meta)}
            />
            </div>
          ) : null
        }
      >
        {isEditing
          ? editor.render({ item: s.sheetItem, value: editing.value, onChange: (fn) => setEditing((e) => (e ? { ...e, value: typeof fn === 'function' ? fn(e.value) : fn } : e)) })
          : s.sheetItem
            ? renderDetail
              ? renderDetail(s.sheetItem)
              : <DefaultDetail item={s.sheetItem} showAmount={showAmount} />
            : null}
      </DecisionSheet>
    </section>
  );
}
