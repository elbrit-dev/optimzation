/* /primary — was the Plasmic page "Primary" (v100.0.1).

   Cards view: PrimaryRail, on the drill layout (side bar, teams → HQs →
   customers → bills). Table view: PrimaryTable, the old three
   SmartDataTables ("UAT v2") in a modern skin. The month and the view switch
   sit in the page header (ReportScreen). */

import { ReportScreen } from '../features/report-screen';
import { Glossary, PrimaryRail } from '../features/primary-rail';
import { PrimaryTable } from '../features/primary-table';
import LoginHelpForm from '../LoginHelpForm';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large', render: ({ range, onError }) => <PrimaryRail range={range} onError={onError} /> },
  { id: 'table', label: 'Table', icon: 'pi pi-bars', render: ({ range, onError }) => <PrimaryTable range={range} onError={onError} /> },
];

const HELP = (
  <LoginHelpForm
    accentColor="#2563eb"
    captureConsole
    designationsEndpoint="/api/hr/designations"
    showNoteField
    submitEndpoint="/api/hr/login-help"
    ticketStatusEndpoint="/api/hr/ticket-status"
    variant="in-app"
  />
);

export default function PrimaryScreen() {
  // The "?" (what the words mean) sits by the title (the user, 16 Dec 2026).
  return <ReportScreen title={<span style={{ display: 'inline-flex', alignItems: 'center' }}>Primary<Glossary /></span>} views={VIEWS} help={HELP} compactOnScroll />;
}
