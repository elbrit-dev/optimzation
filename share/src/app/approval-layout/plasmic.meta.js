/* The props of ApprovalLayout, as Studio would show them. Kept next to the
   component so the dev harness reads the same list. NOT registered in
   src/plasmic-init.js yet: the layout is being built and checked on its own
   first (see README). */

export const approvalLayoutMeta = {
  name: 'ApprovalLayout',
  displayName: 'Approval Layout',
  section: 'ElbritCoreLib',
  importPath: './src/app/approval-layout/components/ApprovalLayout',
  importName: 'ApprovalLayout',
  description:
    "The shared approver screen: circles by team / person / day, progress, status chips, a card per group with Approve all, rows with a quick Reject, a pinned Approve bar with Undo, and a sheet per item with the chain and Reject / Edit and approve / Approve. Layout only — the items come in shaped, decisions go out through the event handlers.",
  props: {
    title: { type: 'string', defaultValue: 'Approvals' },
    items: { type: 'object', helpText: 'The items to decide, in the shape of app/approval-layout/data/shape.js.' },
    levels: { type: 'object', helpText: 'The chain, lowest first: [{ key, name }].' },
    viewers: { type: 'object', helpText: 'Who may be looking: [{ name, role, level }]. The first is the default.' },
    viewerIndex: { type: 'number', advanced: true },
    groupBy: { type: 'object', defaultValue: ['team', 'person', 'day'], helpText: 'What the circles can group by, first is the default.' },
    subBy: { type: 'object', defaultValue: ['type', 'team', 'person', 'day'], helpText: 'What a group card can be split by.' },
    chips: { type: 'object', defaultValue: ['all', 'need', 'chain', 'flag', 'done', 'bad'] },
    banner: { type: 'choice', options: ['bar', 'counts'], defaultValue: 'bar' },
    showAmount: { type: 'boolean', defaultValue: true },
    reasons: { type: 'object', helpText: 'Reject reasons; "Other" is always added.' },
    editFields: { type: 'object', helpText: 'Fields Edit and approve may change: [{ key, label, type }]. Empty hides the button.' },
    bulk: { type: 'object', defaultValue: { label: 'Approve all' }, helpText: 'false: no Approve all anywhere; the bar offers Review instead.' },
    undoMs: { type: 'number', defaultValue: 5000, helpText: 'How long a decision waits behind Undo before it is sent.' },
    bottomGap: { type: 'string', helpText: 'Space under the pinned Approve bar, e.g. calc(4rem + 12px) over a bottom nav.' },
    onBack: { type: 'eventHandler', argTypes: [] },
    onViewerChange: { type: 'eventHandler', argTypes: [{ name: 'index', type: 'number' }] },
    onApprove: { type: 'eventHandler', argTypes: [{ name: 'ids', type: 'object' }] },
    onEditApprove: {
      type: 'eventHandler',
      argTypes: [
        { name: 'id', type: 'string' },
        { name: 'values', type: 'object' },
      ],
    },
    onReject: {
      type: 'eventHandler',
      argTypes: [
        { name: 'id', type: 'string' },
        { name: 'reason', type: 'string' },
      ],
    },
    className: { type: 'string' },
  },
};
