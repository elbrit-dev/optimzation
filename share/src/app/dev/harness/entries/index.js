/* Every screen the harness can run. To add one: write an entry in this
   folder (see HarnessShell's ENTRY CONTRACT) and list it here. */

import { visitHarness } from './visit';
import { secondaryEntryHarness } from './secondaryEntry';
import { secondaryApprovalHarness } from './secondaryApproval';
import { ringNavHarness } from './ringNav';
import { reviewReportHarness } from './reviewReport';
import { doctorSupportApprovalHarness, doctorSupportEntryHarness } from './doctorSupport';
import { doctorServiceApprovalHarness, doctorServiceEntryHarness } from './doctorService';
import { doctorServiceFormHarness } from './doctorServiceForm';
import { leaveApprovalHarness } from './leaveApproval';
import { approvalLayoutHarness } from './approvalLayout';
import { joinerEnrollmentHarness } from './joinerEnrollment';
import { surveyApproveHarness, surveyHomeHarness } from './survey';

export const HARNESS_ENTRIES = [visitHarness, secondaryEntryHarness, secondaryApprovalHarness, doctorSupportEntryHarness, doctorSupportApprovalHarness, doctorServiceEntryHarness, doctorServiceApprovalHarness, doctorServiceFormHarness, leaveApprovalHarness, ringNavHarness, reviewReportHarness, approvalLayoutHarness, joinerEnrollmentHarness, surveyHomeHarness, surveyApproveHarness];

export function harnessEntry(id) {
  return HARNESS_ENTRIES.find((e) => e.id === id) ?? null;
}
