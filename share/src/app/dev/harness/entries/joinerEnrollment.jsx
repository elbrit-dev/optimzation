'use client';

import { JoinerEnrollment } from '@/app/joiner-enrollment/components/JoinerEnrollment';
import { joinerEnrollmentMeta } from '@/app/joiner-enrollment/plasmic.meta';

/* Joiner Enrollment in the harness. ERP mode runs the real server script as
   the acting person (pick someone whose Date of Joining is after 1 Dec 2026
   with something still missing to see the form; anyone else sees nothing). Mock mode
   runs a seeded scenario — set mockScenario in Props — with nothing sent. */

const mockMode = {
  id: 'mock',
  label: 'Mock',
  note: 'Seeded sample data; saves and uploads stay in the browser. Change the scenario with mockScenario.',
  defaults: { mockScenario: 'partial' },
};

export const joinerEnrollmentHarness = {
  id: 'joiner-enrollment',
  title: 'Joiner Enrollment',
  component: JoinerEnrollment,
  meta: joinerEnrollmentMeta,
  bind: ({ envName, token }) => ({ gqlEnvironment: envName, gqlToken: token }),
  /* Same lift as the other pinned-bar screens: clears the harness's bottom bar. */
  defaults: { bottomGap: 'calc(var(--harness-bottom, 0px) + 12px)' },
  frame: { width: 390, surface: 'app', padded: false },
  modes: [
    { id: 'live', label: 'ERP', note: 'Live as the acting person: their own Employee, saves and uploads are real.', defaults: { mockScenario: '' } },
    mockMode,
  ],
};
