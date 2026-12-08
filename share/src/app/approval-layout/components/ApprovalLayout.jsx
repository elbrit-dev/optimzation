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
import { AIChecks, DeckStats, EditActions, PhotoStrip, ReasonSheet, SwipeActions, SwipeDeck, ViewSwitch } from './swipe/SwipeParts';
import { UndoToast } from './UndoToast';
import { AIRead } from './AIRead';
import { reasonGroupsFor } from '../data/reasons';
import { QuestionView } from './questions/QuestionViews';
import { LayoutPeek } from './LayoutPeek';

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

const DRAFT_KEY = 'elbrit.approve.drafts';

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
  /* 4 Dec 2026 · cards with a photo: the photo fills the card, the words on it (SwipeCard cover) */
  cardCover = false,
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
     Edit swaps the sheet's content for render(); its ✓ Approve sends onEditApprove(id, value), its ← goes back to
     the card / list with nothing kept — 3 Dec 2026: nothing is approved without that ✓ tap. */
  editor = null,
  /* 7 Dec 2026 · a screen's own viewer for an answer (e.g. the survey's photo cards): return true to open it there
     instead of the sheet */
  onOpenItem = null,
  /* 7 Dec 2026 · true while the screen's own card is open: the pinned Approve bar steps aside */
  barHidden = false,
  /* 8 Dec 2026 · THE BLINKIT CARDS (the survey approval's viewer) are the layout's own: a row of what needs you
     opens its card over the list; Cards opens the first. false: the old sheet / swipe deck. */
  peek = true,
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
  const [peekAt, setPeekAt] = useState(null); /* { id, mode } — the card open */
  /* a screen with its own viewer (onOpenItem, e.g. the survey's) keeps it: the layout's cards stay out */
  const cards = peek && !onOpenItem;
  /* the deck's size when Cards was opened (or the circle changed), so the line reads 2 of 12, 3 of 12 … */
  const deckStart = useRef({ key: null, n: 0 });

  const needIds = (list) => list.filter((it) => statusOf(it, s.viewerLevel) === STATUS.NEED).map((it) => it.id);
  const open = (id, start = 'decide') => {
    setSheetStart(start);
    s.openItem(id);
  };

  const sheetStatus = s.sheetItem ? statusOf(s.sheetItem, s.viewerLevel) : null;
  const [editing, setEditing] = useState(null); // { id, value }
  const startEdit = (it) => setEditing({ id: it.id, value: editor.init ? editor.init(it) : null });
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
  /* 3 Dec 2026 · Edit on a card edits that card in place (no sheet): ← puts it back as it was, ✓ approves with the
     changes. Without an editor (plain edit fields) it opens the sheet as before. */
  const [cardEdit, setCardEdit] = useState(null); // { id, value }
  /* 4 Dec 2026 · a card's changes saved for later (the bookmark): kept on this phone until approved or rejected */
  const [drafts, setDrafts] = useState(() => {
    try {
      return JSON.parse(window.localStorage.getItem(DRAFT_KEY) || '{}') || {};
    } catch {
      return {};
    }
  });
  const keepDraft = (id, v) =>
    setDrafts((d) => {
      const next = { ...d };
      if (v === undefined) delete next[id];
      else next[id] = v;
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
      } catch {
        /* a full phone: the change stays for this visit only */
      }
      return next;
    });
  const cardEditSent = useRef(null); // the value ✓ sent, read when the card has flown
  const editCard = (id) => {
    const it = s.items.find((x) => x.id === id);
    if (editor && it) setCardEdit({ id, value: drafts[id] !== undefined ? drafts[id] : editor.init ? editor.init(it) : null });
    else if (editor) {
      setEditNext(id);
      open(id, 'decide');
    } else open(id, 'edit');
  };
  useEffect(() => setCardEdit(null), [view, s.group, s.viewerLevel]);
  const isEditing = Boolean(editor && editing && editing.id === sheetId && s.sheetItem);
  const canEditor = Boolean(editor && s.sheetItem && (editor.can ? editor.can(s.sheetItem) : true));
  const scopeNeed = needIds(s.inScope);
  const peekEntries = s.inScope
    .filter((it) => statusOf(it, s.viewerLevel) === STATUS.NEED)
    .map((it) => ({ id: it.id, it: { ...it, amountText: showAmount && it.amount != null ? formatAmount(it.amount) : '', dayText: it.day ? dayLabel(it.day) : '' } }));
  const peekOpen = (id, mode = null) => {
    if (!cards || !peekEntries.some((e) => e.id === id)) return false;
    setPeekAt({ id, mode });
    return true;
  };
  const barAction = bulk
    ? { label: bulk.label ?? 'Approve all', count: scopeNeed.length, onClick: () => s.approve(scopeNeed) }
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
      {views.length > 1 ? <ViewSwitch value={cards ? 'list' : view} onChange={(v) => (cards && v === 'cards' ? peekEntries[0] && peekOpen(peekEntries[0].id) : setView(v))} /> : null}

      {view === 'cards' && !cards ? (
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
                locked={Boolean(cardEdit && front && cardEdit.id === front.id)}
                cover={cardCover}
                onApprove={(id) => {
                  const sent = cardEditSent.current;
                  cardEditSent.current = null;
                  setCardEdit(null);
                  if (drafts[id] !== undefined) keepDraft(id, undefined);
                  const it = need.find((x) => x.id === id);
                  if (sent && sent.id === id && it && !(editor.changed && !editor.changed(it, sent.value))) s.editAndApprove(id, sent.value);
                  else s.approve([id]);
                }}
                onReject={(id) => {
                  if (drafts[id] !== undefined) keepDraft(id, undefined);
                  setReasonFor(id);
                }}
                renderDetail={(id, mi) => {
                  const it = need.find((x) => x.id === id);
                  if (it && editor && cardEdit && cardEdit.id === id)
                    return editor.render({ item: it, mediaIndex: mi, value: cardEdit.value, onChange: (fn) => setCardEdit((e) => (e ? { ...e, value: typeof fn === 'function' ? fn(e.value) : fn } : e)) });
                  return it ? (renderDetail ? renderDetail(it, { card: true, mediaIndex: mi }) : <DefaultDetail item={it} showAmount={showAmount} compact />) : null;
                }}
                holding={reasonFor != null}
                actions={({ approve, reject, canDecide, item }) =>
                  cardEdit && item && cardEdit.id === item.id ? (
                    <EditActions
                      onBack={() => setCardEdit(null)}
                      onSave={() => {
                        keepDraft(cardEdit.id, cardEdit.value);
                        setCardEdit(null);
                      }}
                      onApprove={() => {
                        if (!canDecide) return;
                        cardEditSent.current = cardEdit;
                        approve();
                      }}
                    />
                  ) : (
                  <SwipeActions
                    canDecide={canDecide}
                    onReject={reject}
                    onApprove={approve}
                    onEdit={item && canEditItem(need.find((x) => x.id === item.id)) ? () => editCard(item.id) : null}
                    saved={Boolean(item && drafts[item.id] !== undefined)}
                  />
                  )
                }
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
              approveAll={bulk ? { label: bulk.label ?? 'Approve all', count: groupNeed.length, onClick: () => s.approve(groupNeed) } : null}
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
                    onApprove={bulk ? () => s.approve(subNeed) : null}
                  >
                    {sub.items.map((it) => (
                      <ApprovalListRow
                        key={it.id}
                        item={it}
                        status={statusOf(it, s.viewerLevel)}
                        levels={levels}
                        showAmount={showAmount}
                        onOpen={(id) => {
                          if (onOpenItem && onOpenItem(id)) return;
                          if (peekOpen(id)) return;
                          open(id);
                        }}
                        onReject={(id) => {
                          if (peekOpen(id, 'reject')) return;
                          open(id, 'reject');
                        }}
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

      {view === 'cards' && !cards ? null : <PinnedBarSpacer height={barHeight} bottomGap={barGap} />}
      {view === 'cards' && !cards ? null : (
      <ApproveBar
        hidden={barHidden || Boolean(peekAt)}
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

      {cards ? (
        <LayoutPeek
          frameRef={rootRef}
          entries={peekEntries}
          id={peekAt?.id ?? null}
          openMode={peekAt?.mode ?? null}
          onId={(id) => setPeekAt(id ? { id, mode: null } : null)}
          renderBody={(it) => (renderDetail ? renderDetail(it, { card: true }) : <DefaultDetail item={it} showAmount={showAmount} compact />)}
          editor={editor}
          editFields={editFields}
          canEdit={(it) => canEditItem(it)}
          reasonGroups={(it) => reasonGroupsFor(it, typeof reasons === 'function' ? reasons(it) : reasons)}
          onApprove={(id) => s.approve([id])}
          onReject={(id, r, meta) => s.reject(id, r, meta)}
          onEditApprove={(id, v) => {
            const it = s.items.find((x) => x.id === id);
            if (editor && editor.changed && it && !editor.changed(it, v)) s.approve([id]);
            else s.editAndApprove(id, v);
          }}
        />
      ) : null}

      <ReasonSheet
        open={reasonFor != null}
        title={(() => {
          const it = s.items.find((x) => x.id === reasonFor);
          return undefined;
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
          s.reject(reasonFor, r, meta);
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
            /* 3 Dec 2026 · the same two round buttons as on a card: ← back (nothing kept), ✓ approves WITH the
               changes (no change: a plain approve). Nothing is approved without that tap. */
            <EditActions
              className="py-1"
              onBack={() => {
                setEditing(null);
                s.closeSheet();
              }}
              onApprove={() => {
                const v = editing.value;
                const it = s.sheetItem;
                setEditing(null);
                if (editor.changed && !editor.changed(it, v)) s.approve([it.id]);
                else s.editAndApprove(it.id, v);
              }}
            />
          ) : s.sheetItem ? (
            <DecisionFooter
              item={s.sheetItem}
              reasonGroups={reasonGroupsFor(s.sheetItem, typeof reasons === 'function' ? reasons(s.sheetItem) : reasons)}
              editFields={editFields}
              startIn={sheetStart}
              onApprove={() => s.approve([s.sheetItem.id])}
              onEditApprove={editFields.length ? (values) => s.editAndApprove(s.sheetItem.id, values) : null}
              onEditStart={canEditor ? () => startEdit(s.sheetItem) : null}
              onReject={(reason, meta) => s.reject(s.sheetItem.id, reason, meta)}
            />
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
