'use client';

/* 2 Dec 2026 · Surveys in the harness, as the person acting, on the picked ERP (UAT for erp-uat):
     Surveys      the rep's side — the home strip's survey circles, a survey, its forms, file uploads, the AI check
     To approve   the approver's side — the shared approval layout (List | Cards), Edit and approve, Reject and redo
   Both read and write the ERP as the token's person, exactly as the app mounts them. */

import { SurveyHome } from '@/app/survey/components/SurveyHome';
import { SurveyPage } from '@/app/survey/components/SurveyPage';
import { surveyHomeMeta, surveyPageMeta } from '@/app/survey/plasmic.meta';
import { emulatedBrowser } from '../addons/emulatedBrowser';

const live = { id: 'live', label: 'ERP', note: 'The survey server scripts, as the person acting — every answer, upload and decision is real on the picked ERP.' };

export const surveyHomeHarness = {
  id: 'survey-home',
  title: 'Surveys (rep)',
  component: SurveyHome,
  meta: surveyHomeMeta,
  bind: ({ envName, token }) => ({ gqlEnvironment: envName, gqlToken: token }),
  hidden: ['className', 'homeContent'],
  defaults: { bottomGap: 'calc(var(--harness-bottom, 0px) + 12px)', openInPlace: true },
  frame: { width: 390, surface: 'app', padded: false },
  modes: [live],
  addons: [emulatedBrowser()],
};

export const surveyApproveHarness = {
  id: 'survey-approve',
  title: 'Surveys · To approve',
  component: SurveyPage,
  meta: surveyPageMeta,
  bind: ({ envName, token }) => ({ gqlEnvironment: envName, gqlToken: token }),
  hidden: ['className'],
  defaults: { campaign: 'approve', bottomGap: 'calc(var(--harness-bottom, 0px) + 12px)' },
  frame: { width: 390, surface: 'app', padded: false },
  modes: [live],
  addons: [emulatedBrowser()],
};
