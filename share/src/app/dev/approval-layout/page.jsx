'use client';

/* /dev/approval-layout — the shared Approval Layout at phone width, with no
   harness rail, no ERP and no sign-in.

     Components    the shared parts on their own, outlined and named, with no
                   data (the default — "phone 1")
     Sample data   the whole layout working on example items; decisions are
                   logged to the browser console when their Undo window closes */

import { useState } from 'react';
import { SegmentedControl } from '@/design-system';
import { ApprovalLayout } from '@/app/approval-layout/components/ApprovalLayout';
import { MOCK_EDIT_FIELDS, MOCK_LEVELS, MOCK_REASONS, MOCK_VIEWERS, buildMockItems } from '@/app/approval-layout/data/mockData';
import { SURVEY_REASONS, buildSurveyItems } from '@/app/approval-layout/data/sampleSurveys';
import { ComponentsPreview } from './ComponentsPreview';

export default function Page() {
  const [view, setView] = useState('components');
  /* bills and surveys (prescriptions, doctor location, stock statements), each with what the AI read */
  const [items] = useState(() => [...buildMockItems(), ...buildSurveyItems()]);
  return (
    <main data-surface="app" className="min-h-screen bg-page py-6">
      <div className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4">
        <SegmentedControl
          block
          ariaLabel="Preview"
          value={view}
          onChange={setView}
          items={[
            { id: 'components', label: 'Components' },
            { id: 'sample', label: 'Sample data' },
          ]}
        />
        {view === 'components' ? (
          <ComponentsPreview />
        ) : (
          <ApprovalLayout
            title="Approvals"
            items={items}
            levels={MOCK_LEVELS}
            viewers={MOCK_VIEWERS}
            reasons={(it) => (it?.tag === 'SURVEY' ? SURVEY_REASONS : MOCK_REASONS)}
            editFields={MOCK_EDIT_FIELDS}
            onBack={() => console.info('[approval-layout] back')}
            onApprove={(ids) => console.info('[approval-layout] approve', ids)}
            onEditApprove={(id, values) => console.info('[approval-layout] edit and approve', id, values)}
            onReject={(id, reason) => console.info('[approval-layout] reject', id, reason)}
          />
        )}
      </div>
    </main>
  );
}
