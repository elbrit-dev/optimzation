# Approval Layout

The shared approver screen, built from the Elbrit design system so it reads as
part of Elbrit One. **Layout only**: it knows nothing about what is being
approved and fetches nothing. A screen passes its items in, already shaped,
and gets each decision back through three callbacks.

```jsx
import { ApprovalLayout } from '@/app/approval-layout/components/ApprovalLayout';

<ApprovalLayout
  title="Approvals"
  items={items}                 // data/shape.js
  levels={[{ key: 'TM', name: 'Territory manager' }, …]}
  viewers={[{ name: 'Sanjay R', role: 'CEO', level: 3 }, …]}
  reasons={['Duplicate', 'Amount does not match']}
  editFields={[{ key: 'amount', label: 'Amount', type: 'number' }]}
  renderDetail={(item) => <MyItemBody item={item} />}
  onApprove={(ids) => …}
  onEditApprove={(id, values) => …}
  onReject={(id, reason) => …}
/>
```

## The parts, top to bottom

| Part | What it shows | Built from |
| --- | --- | --- |
| `ApprovalHeader` | back · title · month (optional) | `Icon` |
| `ApprovingAs` | who is deciding · View as another level | `Popover` (via `MenuList`) |
| `CircleRow` | All ⌄ (By team / By person / By day) · a circle per group with how many need you | `Avatar`, `CountBadge`, `Popover` |
| `ProgressBanner` | done of total · needs you · a bar or three counts | `Card`, `StackedBar` |
| `StatusChips` | All · Need you · In chain · AI flagged · Approved · Rejected | `ChipRow` |
| `GroupCard` | a group: who, counts, a small bar; open: split by Type / Team / Person / Day, Approve all | `Card`, `Avatar`, `StackedBar`, `SegmentedControl`, `Button` |
| `SubGroupHeader` | one slice of a group · Approve N | `Button` |
| `ApprovalListRow` | an item: who, what, the AI note; amount; quick Reject or where it is | `Avatar`, `StatusPill`, `Icon` |
| `ApproveBar` | pinned: done of total · Approve N (or Review N), with the Undo toast | Secondary Entry's `PinnedBar`, `Card`, `Button` |
| `UndoToast` | what just happened · Undo | `Icon` |
| `DecisionSheet` | one item: the chain, the item's own content (slot), the decision | `Sheet` |
| `ApprovalChain` | TM · RM · ZM · CEO — done, waiting (you), rejected, not yet | `StatusPill` |
| `DecisionFooter` | Reject · Edit and approve · Approve; Reject asks for a reason first | `Button`, `ChipRow`, `Field` |
| `ViewSwitch` | under the chips: **List** (the group cards) or **Cards** (swipe) | `SegmentedControl` |
| `SwipeDeck` | Cards: what needs you, one card at a time, the next behind; drag right approves, left asks why; arrow keys too | — |
| `SwipeCard` | one item: its photos and map on top, what it is, the AI checks; APPROVE / REJECT stamps while dragged | — |
| `PhotoStrip` | every photo and map answer of the item, zoomable in place; ‹ 1/2 › to move | `ZoomPane`, `QMap` |
| `ZoomPane` | zoom in place: + / − on the side, pinch, double tap; zoomed in, a drag moves the photo (not the card) | — |
| `AIRead` | what the AI read: verdict, each detail (wrong ones in red, with why), the lines, what was taken out | `QTable` |
| `AIChecks` | what the AI compared, ✓ and ✕ | — |
| `SwipeActions` | ✕ and ✓ floating over the card (Undo is in the toast) | — |
| `DeckStats` | above the deck: 2 of 12 · ✓ approved · ✕ rejected · ⚑ flagged; the Undo toast in its place after a decision | — |
| `ReasonSheet` | Why reject? — the reasons (wrapping), a tap rejects; Keep it closes | `Sheet` |
| `QuestionBlock` + `QPhoto` `QMap` `QTable` `QYesNo` `QChoice` `QNumber` `QText` | one renderer per question type, for a survey's detail (`renderDetail`) | — |
| `ApprovalLayout` | all of the above, wired | — |

State lives in `data/useApprovalLayout.js` (screen state only); everything
that is counted or grouped is a pure function in `data/selectors.js`.

## The rules it keeps

- **Reject reasons come from the item** (`data/reasons.js`, `ReasonPicker`): *From the AI* (its failed
  checks), *A question is wrong* (one per question, worded by type; `q.rejectReason` overrides), *General*
  (`reasons` — a list, or a function of the item). Nothing is typed. A question reason goes out as
  `onReject(id, reason, { question })`. An item can bring its own groups as `item.rejectReasons`.
- **List or Cards.** Under the status chips, `views` (default `['list', 'cards']`) gives a List | Cards switch.
  Cards swipes what needs you in the circle picked; `toCard(item)` shapes an item into a card (default: its
  type, title, subtitle, amount, `score`, `checks` or note, `media`, `questionCount`).
- **Three actions, every level.** Approve, Edit and approve, Reject. No send
  back: Reject is final and always asks why. Edit and approve shows only when
  `editFields` is not empty.
- **Undo before sending.** A decision shows at once and waits `undoMs`
  (5 s) behind an Undo toast; the callback runs only when that time is up.
  Undo puts everything back and sends nothing. A second decision, or leaving
  the screen, sends the first straight away.
- **Approve moves up the chain.** An Approve is final at the item's
  `finalLevel` (default the last level); below it the item moves to the next
  level.
- **The grouping is the approver's.** They pick By team / By person / By day
  on the first circle; a card is split by anything but that.
- **`bulk: false`** removes every Approve all; the bar then offers Review.

## Where to see it

`/dev/harness/approval-layout` — sample data (`data/mockData.js`), phone
width, every decision logged to the browser console when its Undo window
closes.

## Not done yet

- Registering it in `src/plasmic-init.js` (`plasmic.meta.js` is ready).
- Each type's own detail body (`renderDetail`) and its ERP calls.
- The copy into `optimzation/share/src/app/approval-layout/`.

## Tests

`data/__tests__/selectors.test.js`, `components/__tests__/ApprovalLayout.test.jsx`.
