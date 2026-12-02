/* The Plasmic registration of JoinerEnrollment — its props, as Studio shows
   them. Imported by src/plasmic-init.js and read by the dev harness
   (src/app/dev/harness/entries/joinerEnrollment.jsx). */

export const joinerEnrollmentMeta = {
  name: 'JoinerEnrollment',
  displayName: 'Joiner Enrollment',
  section: 'ElbritCoreLib',
  importPath: './src/app/joiner-enrollment/components/JoinerEnrollment',
  importName: 'JoinerEnrollment',
  description:
    "The enrollment form for UPCOMING NEW JOINERS only — every part of Elbrit's Employee Enrollment Form except office use: personal, contact, licence / passport, bank and EPF, education, experience, addresses, family, other information, an emergency contact, EPF Form 11 and Form 2, documents (photo, bank passbook, EPF Form 11 and Form 2, licence, passport) and the declaration. Bind gqlToken (the signed-in user's own ERP token) and gqlEnvironment: it loads from the ERP's elbrit_joiner_enrollment server script, which finds the caller's own Employee and shows the form only when their Date of Joining is after 1 Dec 2026 AND something the form asks for is still missing — otherwise it renders nothing (use onStatus to hide a link or card), and the script refuses non-joiners' saves. Next keeps a draft on the Employee; Submit checks everything and notes the submission on the Employee's timeline for HR.",
  props: {
    gqlToken: {
      type: 'string',
      helpText:
        "REQUIRED. The signed-in user's own ERP token ('key:secret' or 'token key:secret'). Without it nothing loads and nothing can be saved — there is no shared-credential fallback.",
    },
    gqlEnvironment: {
      type: 'string',
      defaultValue: 'ERP',
      helpText: 'The /tokens registry row NAME the ERP host is resolved from. Never a credential.',
    },
    mockScenario: {
      type: 'choice',
      options: ['', 'new', 'partial', 'submitted', 'complete', 'not-eligible', 'no-employee'],
      helpText: 'Preview with sample data instead of the ERP (nothing is sent). Leave empty in the real app.',
    },
    title: { type: 'string', defaultValue: 'Joining details' },
    showWelcome: {
      type: 'boolean',
      defaultValue: true,
      helpText: 'Open with the animated welcome screen; its "Submit your enrollment form" button opens the form. Not shown once the form has been submitted.',
    },
    bottomGap: {
      type: 'string',
      helpText:
        "Space under the Save / Submit bar pinned to the bottom of the screen. Any CSS length; set e.g. calc(4rem + 12px) to clear the app's bottom navigation. Default 12px.",
    },
    onBack: { type: 'eventHandler', argTypes: [] },
    onSubmitted: {
      type: 'eventHandler',
      argTypes: [{ name: 'info', type: 'object' }],
      helpText: 'Fires after a successful submit with { employee, live }.',
    },
    onStatus: {
      type: 'eventHandler',
      argTypes: [{ name: 'status', type: 'object' }],
      helpText: 'Fires ONCE per load (not after saves) with { eligible, needed, missing, error? }. needed is false when the form is hidden (not a joiner after 1 Dec 2026, nothing left to fill in, or the load failed). As a login -> home gate: if not needed, go to the home page.',
    },
    onDone: {
      type: 'eventHandler',
      argTypes: [],
      helpText: "The thank-you card's Continue button (shown only when this is bound). As a gate: go to the home page.",
    },
    className: { type: 'string' },
  },
};
