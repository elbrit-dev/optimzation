'use client';

import { ApprovalLayout } from '@/app/approval-layout/components/ApprovalLayout';
import { approvalLayoutMeta } from '@/app/approval-layout/plasmic.meta';
import { MOCK_EDIT_FIELDS, MOCK_LEVELS, MOCK_REASONS, MOCK_VIEWERS, buildMockItems } from '@/app/approval-layout/data/mockData';

/* The shared approval layout on sample data — no ERP. Every decision lands in
   the browser console (onApprove / onEditApprove / onReject) once its Undo
   window closes; Remount starts the sample afresh. */
export const approvalLayoutHarness = {
  id: 'approval-layout',
  title: 'Approval Layout',
  component: ApprovalLayout,
  meta: approvalLayoutMeta,
  bind: () => ({}),
  hidden: ['className', 'viewerIndex'],
  /* The Approve bar is pinned to the device's screen, not the window's. */
  defaults: { bottomGap: 'calc(var(--harness-bottom, 0px) + 12px)' },
  frame: { width: 390, surface: 'app', padded: true },
  modes: [
    {
      id: 'mock',
      label: 'Sample',
      note: 'Four levels, four viewers, three teams, sixteen items in every state. Edit them in Props.',
      defaults: {
        title: 'Approvals',
        items: buildMockItems(),
        levels: MOCK_LEVELS,
        viewers: MOCK_VIEWERS,
        reasons: MOCK_REASONS,
        editFields: MOCK_EDIT_FIELDS,
      },
    },
  ],
};
