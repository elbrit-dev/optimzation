'use client';

import { Card } from '@/design-system';
import { GROUP_BY, normalizeItem } from '@/app/approval-layout/data/shape';
import { ApprovalHeader } from '@/app/approval-layout/components/ApprovalHeader';
import { ApprovingAs } from '@/app/approval-layout/components/ApprovingAs';
import { CircleRow } from '@/app/approval-layout/components/CircleRow';
import { ProgressBanner } from '@/app/approval-layout/components/ProgressBanner';
import { StatusChips } from '@/app/approval-layout/components/StatusChips';
import { GroupCard } from '@/app/approval-layout/components/GroupCard';
import { SubGroupHeader } from '@/app/approval-layout/components/SubGroupHeader';
import { ApprovalListRow } from '@/app/approval-layout/components/ApprovalListRow';
import { ApprovalChain } from '@/app/approval-layout/components/ApprovalChain';
import { DecisionFooter } from '@/app/approval-layout/components/DecisionFooter';
import { UndoToast } from '@/app/approval-layout/components/UndoToast';
import { ApproveBar } from '@/app/approval-layout/components/ApproveBar';
import { AIChecks, PhotoStrip, ReasonSheet, SwipeActions, SwipeCard, SwipeDeck, ViewSwitch } from '@/app/approval-layout/components/swipe/SwipeParts';
import { QChoice, QMap, QNumber, QPhoto, QTable, QText, QYesNo, QuestionBlock } from '@/app/approval-layout/components/questions/QuestionViews';
import { AIRead } from '@/app/approval-layout/components/AIRead';
import { useState } from 'react';

/* Phone 1 — the shared parts on their own, with NO data: each part drawn by
   the real component, outlined and named, with neutral placeholders where a
   screen would put its items. Top to bottom as on the screen; the sheet's
   parts are shown in place instead of over it, and the type's own detail is
   an empty slot. */

const noop = () => {};
const ZERO = { all: 0, need: 0, chain: 0, above: 0, done: 0, bad: 0, flag: 0, amount: 0, needAmount: 0 };
const LEVELS = [
  { key: 'L1', name: 'Level 1' },
  { key: 'L2', name: 'Level 2' },
  { key: 'L3', name: 'Level 3' },
];
/* a swipe card with no record in it: neutral words only */
const CARD = {
  id: 'c',
  type: { label: 'Type' },
  title: 'Item title',
  subtitle: 'Where · by whom · when',
  score: null,
  checks: [
    { ok: true, text: 'A check that passed' },
    { ok: false, text: 'A check that failed' },
  ],
  media: [
    { id: 'p', kind: 'photo', label: 'Photo' },
    { id: 'm', kind: 'map', label: 'Map', map: { distanceM: null } },
  ],
  questionCount: 0,
};
const placeholder = (id) =>
  normalizeItem({ id, title: 'Item title', subtitle: 'Raised by · type', person: { id: 'p', name: 'Person' }, level: 0 });

/* The outline and name tag over each part. Solid for a part that is new to
   the design system, amber for the slot a type fills, dashed otherwise. */
export function Part({ name, why, kind = 'shared', children }) {
  const border = kind === 'new' ? 'border-solid border-brand' : kind === 'type' ? 'border-dashed border-warning' : 'border-dashed border-brand';
  return (
    <section className={`relative flex flex-col gap-2 rounded-xl border-2 ${border} p-2.5`} aria-label={name}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-2">
        <code className="text-12 font-semibold text-brand-text" style={{ fontFamily: 'var(--ds-font-mono)' }}>
          &lt;{name} /&gt;
        </code>
        {kind !== 'shared' ? (
          <span className={`text-10 font-semibold uppercase tracking-wide ${kind === 'new' ? 'text-brand-text' : 'text-pending-text'}`}>
            {kind === 'new' ? 'new part' : 'each type'}
          </span>
        ) : null}
      </header>
      <p className="text-11 text-ds-secondary">{why}</p>
      {children}
    </section>
  );
}

export function ComponentsPreview() {
  return (
    <div className="flex flex-col gap-3">
      <Part name="ApprovalHeader" why="Which approvals these are, and the month when they come a month at a time.">
        <ApprovalHeader title="Approvals" onBack={noop} month={{ label: 'Month', onPrev: noop, onNext: noop }} />
      </Part>

      <Part name="ApprovingAs" why="What needs you depends on your level in the chain.">
        <ApprovingAs
          viewers={[
            { name: 'Viewer', role: 'Level', level: 0 },
            { name: 'Another viewer', role: 'Level', level: 1 },
          ]}
          value={0}
          onChange={noop}
        />
      </Part>

      <Part name="CircleRow" kind="new" why="Who needs you at a glance; the first circle changes the grouping (By team / By person / By day).">
        <CircleRow
          groups={['Group 1', 'Group 2', 'Group 3'].map((n) => ({ id: n, name: n, counts: ZERO }))}
          totalNeed={0}
          groupBy="team"
          groupByOptions={GROUP_BY}
          selected="all"
          onSelect={noop}
          onGroupBy={noop}
        />
      </Part>

      <Part name="ProgressBanner" why="Progress for the circle you picked.">
        <ProgressBanner counts={ZERO} />
      </Part>

      <Part name="StatusChips" why="Narrow the list to one status.">
        <StatusChips chips={['all', 'need', 'chain', 'flag', 'done', 'bad']} counts={ZERO} value="need" onChange={noop} />
      </Part>

      <Part name="ViewSwitch" kind="new" why="Under the chips: List (the group cards below) or Cards (swipe what needs you, one at a time).">
        <ViewSwitch value="list" onChange={noop} />
      </Part>

      <p className="border-t border-line-subtle pt-2 text-center text-11 font-medium text-ds-muted">List view</p>

      <Part name="GroupCard" why="One card per team, person or day, so a whole group can be approved at once.">
        <GroupCard
          group={{ id: 'g', name: 'Group', counts: ZERO }}
          groupBy="team"
          shownCount={0}
          open
          onToggle={noop}
          subBy="type"
          subs={['type', 'person', 'day']}
          onSubBy={noop}
          approveAll={null}
        >
          <Part name="SubGroupHeader" why="Splits a group by type, person or day.">
            <SubGroupHeader name="Slice" count={0} need={0} />
          </Part>
          <Part name="ApprovalListRow" why="Enough to decide from the list, or tap to open the sheet.">
            <ApprovalListRow item={placeholder('a')} status="need" levels={LEVELS} showAmount={false} onOpen={noop} onReject={noop} />
          </Part>
        </GroupCard>
      </Part>

      <p className="border-t border-line-subtle pt-2 text-center text-11 font-medium text-ds-muted">Cards view</p>

      <Part name="SwipeDeck" kind="new" why="Fills the list slot: one card at a time with the next one behind. Right approves, left asks why and rejects.">
        <div className="flex h-[440px] flex-col">
          <SwipeDeck
            items={[CARD, { ...CARD, id: 'd' }]}
            onApprove={noop}
            onReject={noop}
            renderDetail={() => <div className="flex h-24 items-center justify-center rounded-lg bg-sunken text-11 text-ds-muted">All the details, scrolling inside the card</div>}
            actions={<SwipeActions onReject={noop} onApprove={noop} />}
          />
        </div>
        <Part name="SwipeCard" kind="new" why="One item: its evidence on top, what it is, and the AI checks. Dragged, it stamps APPROVE or REJECT.">
          <div className="relative h-[300px]">
            <SwipeCard item={CARD} dx={0} />
          </div>
        </Part>
        <Part name="PhotoStrip" kind="new" why="Every photo and map answer of the item; tap the left or right side to move.">
          <div className="h-[150px] overflow-hidden rounded-lg">
            <PhotoStrip media={CARD.media} index={0} onIndex={noop} />
          </div>
        </Part>
        <Part name="AIChecks" kind="new" why="What the AI compared, as ticks and crosses.">
          <AIChecks checks={CARD.checks} />
        </Part>
      </Part>

      <Part name="SwipeActions" kind="new" why="✕ and ✓ floating over the bottom of the card, for people who prefer taps (Undo is in the toast).">
        <SwipeActions onReject={noop} onApprove={noop} />
      </Part>

      <ReasonPart />

      <p className="border-t border-line-subtle pt-2 text-center text-11 font-medium text-ds-muted">
        When an item is tapped, the sheet opens over the screen
      </p>

      <Part name="DecisionSheet" why="One place to look at and decide one item.">
        <Card padding="app" className="flex flex-col gap-3">
          <Part name="ApprovalChain" why="Where the item sits and whose turn it is.">
            <ApprovalChain
              steps={[
                { key: 'L1', name: 'Level 1', state: 'done' },
                { key: 'L2', name: 'Level 2', state: 'now', you: true },
                { key: 'L3', name: 'Level 3', state: 'wait', final: true },
              ]}
            />
          </Part>
          <Part name="config.Detail" kind="type" why="Not shared: each type passes its own content in here (renderDetail) — for a survey, its questions through the renderers below.">
            <div className="flex h-16 items-center justify-center rounded-lg bg-sunken text-11 text-ds-muted">The type&apos;s own content</div>
          </Part>
          <Part name="AIRead" kind="new" why="What the AI read from a photo, a bill or a map: its verdict, each detail (a wrong one in red, with why), the lines it read, and what it took out.">
            <AIRead
              read={{
                title: 'What was read',
                verdict: { tone: 'success', text: 'The verdict' },
                fields: [
                  { label: 'A detail read', value: 'Value', tone: 'success' },
                  { label: 'A detail that is wrong', value: 'Value', tone: 'danger', why: 'Why it is wrong' },
                ],
                table: { caption: 'Lines read', columns: ['Line', 'Value'], rows: [['Line', '—']] },
                removed: ['A line taken out'],
              }}
            />
          </Part>
          <Part name="Question renderers" kind="new" why="One per question type, the way an approver reads each answer.">
            <QuestionBlock n={1} title="Photo question">
              <QPhoto caption="With the AI's box drawn on it" />
            </QuestionBlock>
            <QuestionBlock n={2} title="Map question">
              <QMap distanceM={null} />
            </QuestionBlock>
            <QuestionBlock n={3} title="Table question">
              <QTable columns={['Column', 'Value', 'ERP']} rows={[['Row', '—', '—']]} />
            </QuestionBlock>
            <QuestionBlock n={4} title="Yes / No question">
              <QYesNo answer={null} note={{ tone: 'success', text: 'The AI reading, when it disagrees' }} />
            </QuestionBlock>
            <QuestionBlock n={5} title="Choice question">
              <QChoice options={['Option A', 'Option B']} answer={null} />
            </QuestionBlock>
            <QuestionBlock n={6} title="Number question">
              <QNumber value={null} />
            </QuestionBlock>
            <QuestionBlock n={7} title="Text question">
              <QText value="" />
            </QuestionBlock>
          </Part>
          <Part name="DecisionFooter" why="The same three actions at every level: Reject, Edit and approve, Approve.">
            <DecisionFooter
              item={placeholder('b')}
              reasons={[]}
              editFields={[{ key: 'value', label: 'Value', type: 'text' }]}
              onApprove={noop}
              onEditApprove={noop}
              onReject={noop}
            />
          </Part>
        </Card>
      </Part>

      <Part name="UndoToast" why="Confirms what happened, with a way back.">
        <UndoToast text="What just happened" onUndo={noop} />
      </Part>

      <Part name="ApproveBar" kind="new" why="Pinned to the bottom: always one tap away from clearing what needs you.">
        <ApproveBar pinned={false} counts={ZERO} action={{ label: 'Approve all', count: 0, onClick: noop }} />
      </Part>
    </div>
  );
}

/* the Reason sheet opens over the screen: shown here behind a button */
function ReasonPart() {
  const [open, setOpen] = useState(false);
  return (
    <Part name="ReasonSheet" why="Reject is final and needs a reason. The reasons come from the item: its failed AI checks, one per question, and the general ones.">
      <button type="button" onClick={() => setOpen(true)} className="h-10 rounded-lg border border-line text-12 font-semibold text-brand-text">
        Open the reason sheet
      </button>
      <ReasonSheet
        open={open}
        groups={[
          { key: 'ai', label: 'From the AI', reasons: [{ text: 'A check that failed' }] },
          { key: 'question', label: 'A question is wrong', reasons: [{ text: 'Question title · what is wrong', question: 'q1', n: 1 }] },
          { key: 'general', label: 'General', reasons: [{ text: 'A general reason' }] },
        ]}
        onPick={() => setOpen(false)}
        onClose={() => setOpen(false)}
      />
    </Part>
  );
}
