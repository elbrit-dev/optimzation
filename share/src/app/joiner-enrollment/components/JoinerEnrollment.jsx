'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, Card, Field, Icon, ProgressBar, SectionLabel, Select, Sheet, StatusPill, Switch, cx, initialsOf } from '@/design-system';
import { getEndpointConfigFromUrlKeyAsync } from '@/app/graphql-playground/constants';
import { useBackLayer } from '@/components/BackGuard';
import { PinnedBar, PinnedBarSpacer } from '@/app/secondary-entry/components/PinnedBar';
import { createErpClient, createMockClient } from '../data/client';
import {
  BANKS, DECLARATION, DOCUMENTS, GROUPS, SECTION, SIGNATURE_KIND, TABLE,
  ageOn, documentRequired, emptyRow, familyMembers, formatDate, isRequired, isShown, fromServer, joinTags, nomineeFromFamily, partTitle, progress,
  sectionOf, splitTags, toPayload, validate,
} from '../data/fields';

/* JoinerEnrollment — Elbrit's Employee Enrollment Form for UPCOMING NEW
 * JOINERS, filled in before day one: personal details, contact, driving
 * licence, bank and EPF, education, previous experience, permanent address
 * (the current one and the UAN come from the job application), family, other
 * information, an emergency contact, EPF Form 11 / Form 2 answers, documents
 * (photo; driving licence and passport if the joiner has them) and the
 * declaration. The paper form's "For office use only" part stays with HR.
 *
 * WHO SEES THE FORM is the ERP's decision, not this screen's: the
 * elbrit_joiner_enrollment server script finds the caller's own Employee and
 * answers eligible only when its Date of Joining is after 1 Dec 2026, and
 * needed only when something the form asks for is still missing. Otherwise
 * this screen renders NOTHING. onStatus reports the decision once per load
 * (also on a load error, as needed: false), so a page can act as a gate
 * between login and home: not needed -> go home; onDone (the thank-you
 * card's Continue) -> go home. Saving and uploading are refused by the script for non-joiners too,
 * so nothing here can be bypassed from the browser.
 *
 * Data: bind gqlToken (the signed-in user's own ERP token) and
 * gqlEnvironment. `client` replaces the ERP (tests, harness); `mockScenario`
 * shows seeded data with nothing sent (Studio previews).
 *
 * Next and Back save whatever is typed as a draft (only malformed values are refused).
 * Submit checks everything, on both sides, records the declaration and the
 * submission on the Employee's timeline for HR. Once submitted it is locked: the
 * screen shows only the Submitted card (no editing), and the script refuses saves and uploads. */

const DOC_ICON = {
  photo: 'user', aadhaar: 'id-card', pan: 'id-card', driving_licence: 'id-card',
  passport: 'id-card', payslip: 'wallet', experience_letter: 'file', form_11: 'file', form_2: 'file',
};

export function JoinerEnrollment({
  gqlToken,
  gqlEnvironment = 'ERP',
  client: clientProp,
  mockScenario,
  title = 'Joining details',
  bottomGap = 'var(--space-12)',
  onBack,
  onSubmitted,
  onStatus,
  onDone,
  showWelcome = true,
  className,
}) {
  const [client, setClient] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [started, setStarted] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const signedInNow = Boolean(clientProp || mockScenario || gqlToken?.trim());
  /* Once the form has been shown, it stays (a submit makes needed false, and the thank-you card must remain). */
  const shownRef = useRef(false);

  /* ---- which backend ---- */
  useEffect(() => {
    let alive = true;
    setClient(null);
    if (clientProp) { setClient(clientProp); return undefined; }
    if (mockScenario) { setClient(createMockClient({ scenario: mockScenario })); return undefined; }
    if (!gqlToken?.trim()) return undefined;
    getEndpointConfigFromUrlKeyAsync(gqlEnvironment)
      .then(({ endpointUrl }) => {
        if (!alive) return;
        if (!endpointUrl) {
          setLoadError(`No ERP address is set for "${gqlEnvironment}".`);
          onStatus?.({ eligible: false, needed: false, missing: [], error: 'no ERP address' });
        } else setClient(createErpClient({ endpointUrl, token: gqlToken }));
      })
      .catch((e) => {
        if (!alive) return;
        setLoadError(e.message);
        onStatus?.({ eligible: false, needed: false, missing: [], error: e.message });
      });
    return () => { alive = false; };
  }, [clientProp, mockScenario, gqlToken, gqlEnvironment]);

  /* No token after a short grace (Plasmic may bind it a tick after mount): not needed. */
  useEffect(() => {
    if (signedInNow) return undefined;
    const t = setTimeout(() => onStatus?.({ eligible: false, needed: false, missing: [], error: 'not signed in' }), 2000);
    return () => clearTimeout(t);
  }, [signedInNow]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- load ---- */
  useEffect(() => {
    if (!client) return undefined;
    let alive = true;
    setLoadError(null);
    setAnswer(null);
    /* onStatus fires once per load - the gate's decision - not after saves (a submit makes needed false
       and the thank-you card must stay). A failed load reports needed: false so a gate never traps anyone. */
    client.load()
      .then((a) => {
        if (!alive) return;
        setAnswer(a);
        onStatus?.({ eligible: Boolean(a.eligible), needed: Boolean(a.eligible) && a.needed !== false, missing: a.missing ?? [] });
      })
      .catch((e) => {
        if (!alive) return;
        setLoadError(e.message);
        onStatus?.({ eligible: false, needed: false, missing: [], error: e.message });
      });
    return () => { alive = false; };
  }, [client]);

  /* Show only to an eligible joiner with something still to fill in (the ERP's `needed`). */
  const visible = Boolean(answer?.eligible) && (answer.needed !== false || shownRef.current);
  if (visible) shownRef.current = true;

  /* The phone's back gesture / button steps back INSIDE the form - a step, then the welcome
     screen - and never leaves it for the page behind (the dashboard, as the login -> home gate).
     The page is left by submitting (Continue) only. A document viewer or a picker open on top
     takes the press first (the design system's sheets have their own back layer). */
  const formBackRef = useRef(null);
  useBackLayer(visible, ({ rearm }) => {
    formBackRef.current?.();
    rearm();
  }, 'joiner-enrollment');

  /* Nothing at all until the ERP says the form is needed: not signed in, loading, a load error, no
     employee record, not a joiner, nothing missing. As the login -> home gate the page goes home on
     onStatus without anything flashing on screen first. */
  if (!visible) return null;

  let body;
  if (showWelcome && !started && !answer.submitted_on) {
    /* First the welcome screen; its button opens the form. */
    return (
      <div data-surface="app" className={cx('flex min-h-full flex-col p-3', className)} style={THEME}>
        <style>{MOTION_CSS}</style>
        <WelcomeScreen answer={answer} onBack={onBack} onStart={() => setStarted(true)} />
      </div>
    );
  } else {
    body = (
      <EnrollmentForm
        key={answer.employee}
        answer={answer}
        client={client}
        bottomGap={bottomGap}
        onSaved={setAnswer}
        onSubmitted={onSubmitted}
        onDone={onDone}
        onExit={showWelcome && !answer.submitted_on ? () => setStarted(false) : undefined}
        backRef={formBackRef}
      />
    );
  }

  /* A readable column on wide screens; the full width of a phone. */
  return (
    <div data-surface="app" className={cx('flex min-h-full flex-col p-3', className)} style={THEME}>
      <style>{MOTION_CSS}</style>
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-3">
        {/* No back arrow at the top: the form's own Back button goes back (to the welcome screen from step 1). */}
        <header className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="m-0 text-[length:var(--fs-16)] font-semibold text-heading">{title}</h1>
            {answer?.eligible ? (
              <span className="text-[length:var(--fs-12)] text-ds-muted">
                {answer.employee_name} · joining {formatDate(answer.date_of_joining)}
              </span>
            ) : null}
          </div>
          <Logo height={30} />
        </header>
        {body}
      </div>
    </div>
  );
}

export default JoinerEnrollment;

/* ------------------------------------------------------------------ */

/* Red and white: the design system's brand tokens re-pointed to Elbrit red for this
   screen only (buttons, progress, focus, tints), on a white page with a soft red wash. */
const THEME_VARS = {
  '--brand-primary': 'var(--elbrit-red)',
  '--brand-primary-hover': 'rgb(200 30 34)',
  '--brand-primary-active': 'var(--elbrit-red-deep)',
  '--brand-fill': 'rgb(200 30 34)',
  '--brand-fill-hover': 'rgb(170 24 28)',
  '--brand-text': 'rgb(176 26 31)',
  '--brand-tint-weak': 'rgb(220 38 39 / 0.04)',
  '--brand-tint': 'rgb(220 38 39 / 0.08)',
  '--brand-tint-strong': 'rgb(220 38 39 / 0.14)',
};
const THEME = { ...THEME_VARS, backgroundColor: '#fff', backgroundImage: 'linear-gradient(180deg, rgb(220 38 39 / 0.07) 0, #fff 360px)' };


/* The welcome screen plays in steps (banner, avatar, greeting, joining date,
   progress, the button); the form rises in when the button opens it. Each
   animated element starts at its --je-delay. Only opacity / transform move,
   and nothing moves when the device asks for reduced motion. */
const FORM_DELAY = '0ms';
const MOTION_CSS = `
@keyframes je-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes je-pop { 0% { opacity: 0; transform: scale(.5); } 70% { opacity: 1; transform: scale(1.08); } 100% { opacity: 1; transform: scale(1); } }
@keyframes je-wave { 0%, 60%, 100% { transform: rotate(0); } 10%, 30% { transform: rotate(14deg); } 20%, 40% { transform: rotate(-8deg); } }
@keyframes je-float { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(6px, -10px); } }
@keyframes je-glow { 0%, 100% { box-shadow: 0 0 0 0 rgb(220 38 39 / .35); } 50% { box-shadow: 0 0 0 10px rgb(220 38 39 / 0); } }
.je-rise { animation: je-rise 560ms cubic-bezier(.2,.7,.2,1) both; animation-delay: var(--je-delay, 0ms); }
.je-pop { animation: je-pop 640ms cubic-bezier(.2,.7,.2,1) both; animation-delay: var(--je-delay, 0ms); }
.je-wave { transform-origin: 70% 70%; animation: je-wave 1.6s ease-in-out 1s 1 both; }
.je-float { animation: je-float 7s ease-in-out infinite; animation-delay: var(--je-delay, 0ms); }
.je-glow { border-radius: 9999px; animation: je-rise 560ms cubic-bezier(.2,.7,.2,1) both, je-glow 2.4s ease-in-out 2.4s infinite; animation-delay: var(--je-delay, 0ms), 2.4s; }
@keyframes je-draw { to { stroke-dashoffset: 0; } }
@keyframes je-ring { 0% { box-shadow: 0 0 0 0 rgb(22 163 74 / .45); } 100% { box-shadow: 0 0 0 22px rgb(22 163 74 / 0); } }
.je-tick { animation: je-pop 640ms cubic-bezier(.2,.7,.2,1) both, je-ring 1.4s ease-out 500ms 2; }
.je-tick path { stroke-dasharray: 40; stroke-dashoffset: 40; animation: je-draw 520ms ease-out 380ms forwards; }
@media (prefers-reduced-motion: reduce) {
  .je-rise, .je-pop, .je-wave, .je-float, .je-glow, .je-tick { animation: none; }
  .je-tick path { animation: none; stroke-dashoffset: 0; }
}
`;

/* How long the tick shows on its own after a submit, before Continue appears. */
export const CONTINUE_AFTER_MS = 2500;

/* The app's home page (the dashboard), for Continue when the page binds no onDone. */
function goHome() {
  if (typeof window !== 'undefined') window.location.assign('/');
}

/* After a submit: a big green tick and "Submitted"; Continue (to the dashboard) appears after a few
   seconds. Opened again later (already submitted), Continue is there at once. */
function SubmittedCard({ sentOn, justSent, onContinue }) {
  const [ready, setReady] = useState(!justSent);
  useEffect(() => {
    if (!justSent) { setReady(true); return undefined; }
    setReady(false);
    const t = setTimeout(() => setReady(true), CONTINUE_AFTER_MS);
    return () => clearTimeout(t);
  }, [justSent]);
  return (
    <Card padding="app">
      <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 py-6 text-center">
        <div
          className="je-tick flex items-center justify-center rounded-full"
          style={{ width: 112, height: 112, background: 'var(--approved-fill, #16a34a)' }}
          aria-hidden="true"
        >
          <svg width="60" height="60" viewBox="0 0 24 24" fill="none">
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 className="je-rise m-0 text-[length:var(--fs-20,22px)] font-semibold text-heading" style={{ '--je-delay': '500ms' }}>Submitted</h2>
        <p className="je-rise m-0 text-[length:var(--fs-14)] text-body" style={{ '--je-delay': '650ms' }}>
          Thank you — your details are with HR.
        </p>
        <p className="je-rise m-0 text-[length:var(--fs-12)] text-ds-muted" style={{ '--je-delay': '750ms' }}>
          Sent {sentOn ? formatDate(sentOn) : 'just now'}.
        </p>
        {ready ? (
          <div className="je-rise mt-3 flex w-full max-w-[320px] flex-col gap-2">
            <Button type="primary" block onClick={onContinue}>Continue</Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/* Welcome screen styles: design tokens, inline. */
const S = {
  banner: {
    position: 'relative', height: 132, overflow: 'hidden',
    background: 'linear-gradient(135deg, rgb(140 18 22) 0%, var(--elbrit-red) 55%, rgb(242 112 102) 100%)',
  },
  blob: { position: 'absolute', borderRadius: 9999, background: 'rgb(255 255 255 / .10)' },
  eyebrow: {
    position: 'absolute', left: 20, top: 20, color: 'rgb(255 255 255 / .88)', fontSize: 'var(--fs-12)',
    fontWeight: 600, letterSpacing: '.14em', textTransform: 'uppercase', '--je-delay': '200ms',
  },
  body: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '0 20px 24px', textAlign: 'center' },
  avatarRing: {
    marginTop: -48, padding: 6, borderRadius: 9999, background: 'var(--surface-card, #fff)',
    boxShadow: '0 8px 24px rgb(140 18 22 / .22)', '--je-delay': '350ms',
  },
  avatar: {
    display: 'flex', width: 88, height: 88, alignItems: 'center', justifyContent: 'center', borderRadius: 9999,
    background: 'linear-gradient(135deg, var(--elbrit-red), rgb(140 18 22))', color: '#fff',
    fontSize: 'var(--fs-28)', fontWeight: 600,
  },
  headline: { margin: 0, fontSize: 'var(--fs-24)', lineHeight: 1.25, fontWeight: 600, '--je-delay': '550ms' },
  /* Form controls: family blocks, language chips, the bank list. */
  blockHead: { display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottom: '1px solid var(--border-subtle)' },
  blockIcon: {
    display: 'flex', width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 9999,
    backgroundColor: 'var(--brand-tint-strong)', color: 'var(--brand-fill)', flex: 'none',
  },
  chip: {
    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 6px 4px 10px', borderRadius: 9999,
    backgroundColor: 'var(--brand-tint-strong)', color: 'var(--brand-text, var(--elbrit-red))', fontSize: 'var(--fs-12)', fontWeight: 600,
  },
  chipX: {
    display: 'flex', width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 9999,
    border: 0, background: 'none', color: 'inherit', cursor: 'pointer', padding: 0,
  },
  suggest: {
    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 9999, cursor: 'pointer',
    border: '1px dashed var(--border-subtle)', background: 'var(--surface-card, #fff)', color: 'var(--ds-text-secondary, #4a5568)', fontSize: 'var(--fs-12)',
  },
  tagBox: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, minHeight: 44, padding: '6px 10px', borderRadius: 10,
    backgroundColor: 'var(--surface-card, #fff)', boxShadow: 'var(--ds-shadow-field)', cursor: 'text',
  },
  tagInput: { flex: '1 1 120px', minWidth: 120, border: 0, outline: 0, background: 'transparent', fontSize: 'var(--fs-14)', padding: '4px 0' },
  listbox: {
    position: 'absolute', zIndex: 40, left: 0, right: 0, marginTop: 4, maxHeight: 248, overflowY: 'auto', padding: 4, listStyle: 'none',
    backgroundColor: 'var(--surface-card, #fff)', borderRadius: 10, boxShadow: '0 12px 32px rgb(15 23 42 / .16), 0 0 0 1px var(--border-subtle)',
  },
  option: { padding: '10px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 'var(--fs-14)' },
};

/* The first thing a signed-in joiner sees: a big animated welcome, their
   progress so far, and one button that opens the form. */
function WelcomeScreen({ answer, onBack, onStart }) {
  const first = String(answer.employee_name ?? '').trim().split(/\s+/)[0] || 'there';
  const prog = useMemo(() => progress(fromServer(answer), answer.documents ?? {}), [answer]);
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center gap-3 py-2">
      <div className="je-rise flex items-center gap-2">
        <Logo height={44} />
      </div>
      <Card padding="none" className="je-rise overflow-hidden">
        {/* Banner: brand gradient with soft floating shapes. Sizes and colours are inline
            (tokens) rather than one-off Tailwind classes, which this app doesn't generate. */}
        <div style={S.banner} aria-hidden="true">
          <span className="je-float" style={{ ...S.blob, width: 112, height: 112, left: -24, top: -32 }} />
          <span className="je-float" style={{ ...S.blob, width: 64, height: 64, right: 40, top: 16, background: 'rgb(255 255 255 / .16)', '--je-delay': '-2s' }} />
          <span className="je-float" style={{ ...S.blob, width: 96, height: 96, right: '33%', bottom: -40, '--je-delay': '-4s' }} />
          <span className="je-rise" style={S.eyebrow}>Welcome aboard</span>
        </div>

        <div style={S.body}>
          {/* The avatar overlaps the banner. */}
          <span className="je-pop" style={S.avatarRing}>
            <span style={S.avatar}>{initialsOf(answer.employee_name)}</span>
          </span>

          <h2 className="je-rise text-heading" style={S.headline}>
            Welcome to Elbrit, {first} <span className="je-wave" style={{ display: 'inline-block' }} aria-hidden="true">👋</span>
          </h2>

          {prog.done > 0 ? (
            <div className="je-rise" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6, '--je-delay': '700ms' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-12)' }}>
                <span className="text-heading" style={{ fontWeight: 600 }}>{prog.done} of {prog.total} parts already done</span>
                <span className="text-ds-muted">{Math.round((prog.done / prog.total) * 100)}%</span>
              </div>
              <ProgressBar value={prog.done} max={prog.total} label="Joining details complete" />
            </div>
          ) : null}

          <div className="je-glow" style={{ width: '100%', maxWidth: 360, '--je-delay': '850ms' }}>
            <Button type="primary" size="lg" block icon={<Icon name="arrow-right" />} onClick={onStart}>
              Submit your enrollment form
            </Button>
          </div>
          <span className="je-rise text-ds-muted" style={{ fontSize: 'var(--fs-12)', '--je-delay': '1000ms' }}>
            Takes about 10 minutes · You can save and finish later
          </span>
        </div>
      </Card>
    </div>
  );
}


function EnrollmentForm({ answer, client, bottomGap, onSaved, onSubmitted, onDone, onExit, backRef }) {
  const [form, setForm] = useState(() => fromServer(answer));
  const [documents, setDocuments] = useState(() => answer.documents ?? {});
  const [touched, setTouched] = useState(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null); // 'save' | 'submit' | null
  const [message, setMessage] = useState(null); // { tone, text }
  const [editing, setEditing] = useState(!answer.submitted_on);
  /* Set by a submit: the big tick shows on its own for a few seconds before Continue appears. */
  const [justSent, setJustSent] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  /* The form is three steps: 0 your details, 1 documents, 2 declaration. */
  const [step, setStep] = useState(0);
  const [checkedSteps, setCheckedSteps] = useState(() => new Set());
  const topRef = useRef(null);
  /* Files picked in this visit, by their ERP File name: View opens them from
     the device, with nothing fetched. Earlier uploads are fetched with the
     joiner's own token (client.fetchFile). */
  const localFiles = useRef(new Map());
  const [viewing, setViewing] = useState(null); // { name, url?, type?, error? }

  async function viewFile(saved) {
    const local = localFiles.current.get(saved.name);
    setViewing({ name: saved.file_name });
    try {
      if (!local && !client.fetchFile) throw new Error('This file can’t be opened here.');
      const blob = local ?? (await client.fetchFile(saved));
      setViewing({ name: saved.file_name, url: URL.createObjectURL(blob), type: fileKind(blob.type, saved.file_name) });
    } catch (err) {
      setViewing({ name: saved.file_name, error: err.message });
    }
  }
  function closeViewer() {
    if (viewing?.url) URL.revokeObjectURL(viewing.url);
    setViewing(null);
  }
  async function uploadDocument(kind, file, multiple) {
    const { file: saved } = await client.upload(kind, file);
    localFiles.current.set(saved.name, file);
    setDocuments((d) => ({ ...d, [kind]: multiple ? [...(d[kind] ?? []), saved] : [saved] }));
  }

  const options = answer.options ?? {};
  /* Fields and tables we already know - from the joiner's job application, or entered by HR before the
     joiner first saved (answer.prefilled) - are not asked again: they are hidden here (and still saved).
     One that wouldn't pass a submit as it is (e.g. a malformed mobile number) stays visible to be fixed. */
  const hidden = useMemo(() => {
    const initial = fromServer(answer);
    const bad = Object.keys(validate(initial, answer.documents ?? {}, { submit: true }));
    return new Set((answer.prefilled ?? []).filter((n) => !bad.some((k) => k === n || k.startsWith(`${n}.`))));
  }, [answer]);
  /* Missing entries are flagged once their step has been checked (Next), or everywhere after a Submit. */
  const errors = useMemo(() => validate(form, documents, { submit: showAll || checkedSteps.size > 0 }), [form, documents, showAll, checkedSteps]);
  const prog = useMemo(() => progress(form, documents), [form, documents]);
  const shown = (key) => (showAll || touched.has(key) || checkedSteps.has(stepOfKey(key)) ? errors[key] : undefined);

  const toTop = () => topRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  const goTo = (n) => { setStep(n); setMessage(null); toTop(); };

  /* Next: this step must be complete; the answers so far are saved as a draft, then on to the next step. */
  async function next() {
    const missing = Object.keys(validate(form, documents, { submit: true })).filter((k) => stepOfKey(k) === step);
    if (missing.length) {
      setCheckedSteps((s) => new Set(s).add(step));
      const where = [...new Set(missing.map(sectionOf))].map(partTitle).filter(Boolean);
      setMessage({ tone: 'danger', text: `Please check: ${where.join(', ')}.` });
      return;
    }
    if (dirty) {
      setBusy('next');
      setMessage(null);
      try {
        const saved = await client.save(toPayload(form), { submit: false });
        onSaved(saved);
        setDocuments(saved.documents ?? documents);
        setDirty(false);
      } catch (e) {
        setMessage({ tone: 'danger', text: e.message });
        return;
      } finally {
        setBusy(null);
      }
    }
    goTo(step + 1);
  }

  /* Back: the previous step, or from step 1 the welcome screen (the answers so far are saved first,
     as the form closes). */
  async function back() {
    if (step > 0) { goTo(step - 1); return; }
    if (dirty) {
      setBusy('exit');
      try {
        onSaved(await client.save(toPayload(form), { submit: false }));
        setDirty(false);
      } catch (e) {
        setMessage({ tone: 'danger', text: e.message });
        return;
      } finally {
        setBusy(null);
      }
    }
    onExit?.();
  }
  /* The back gesture (JoinerEnrollment's back layer): the same as the Back button, while editing and
     not mid-save. On the Submitted card it does nothing - Continue leaves. */
  if (backRef) backRef.current = () => { if (editing && !busy) back(); };
  useEffect(() => () => { if (backRef) backRef.current = null; }, [backRef]);
  const touch = (key) => setTouched((t) => (t.has(key) ? t : new Set(t).add(key)));

  const change = useCallback((updater) => {
    setForm((f) => updater(f));
    setDirty(true);
    setMessage(null);
  }, []);
  const ifscEdited = useRef(false);
  const setValue = (name, v) => {
    if (name === 'ifsc_code') ifscEdited.current = true;
    /* Picking Father / Mother as the insurance nominee fills in their name (from Family details) and gender. */
    change((f) => ({ ...f, values: { ...f.values, [name]: v, ...(name === 'custom_insurance_nominee' ? nomineeFromFamily(v, f.values) : {}) } }));
  };
  const setRow = (list, i, name, v) => change((f) => ({ ...f, [list]: f[list].map((r, j) => (j === i ? { ...r, [name]: v } : r)) }));
  const patchRow = (list, i, patch) => change((f) => ({ ...f, [list]: f[list].map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const family = useMemo(() => familyMembers(form.values), [form.values]);

  /* A valid IFSC typed by the joiner fills in the bank name and branch. */
  const [ifsc, setIfsc] = useState(null); // { tone, text } shown under the IFSC field
  const ifscCode = String(form.values.ifsc_code ?? '').toUpperCase().replace(/\s/g, '');
  useEffect(() => {
    if (!ifscEdited.current) return undefined;
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) { setIfsc(null); return undefined; }
    let live = true;
    setIfsc({ tone: 'muted', text: 'Looking up the branch…' });
    (client.lookupIfsc ?? lookupIfsc)(ifscCode).then((r) => {
      if (!live) return;
      if (!r) { setIfsc({ tone: 'danger', text: 'No bank branch has this IFSC. Check it, or enter the bank and branch yourself.' }); return; }
      setIfsc({ tone: 'ok', text: `${r.bank} · ${r.branch}` });
      change((f) => ({ ...f, values: { ...f.values, bank_name: r.bank, custom_bank_branch: r.branch } }));
    }).catch(() => {
      if (live) setIfsc({ tone: 'muted', text: 'Couldn’t look up this IFSC just now. Enter the bank and branch yourself.' });
    });
    return () => { live = false; };
  }, [ifscCode, client, change]);
  const addRow = (list) => change((f) => ({ ...f, [list]: [...f[list], emptyRow(list)] }));
  const removeRow = (list, i) => change((f) => {
    const next = f[list].filter((_, j) => j !== i);
    return { ...f, [list]: next.length ? next : [emptyRow(list)] };
  });

  /* Leaving with unsaved changes asks first. */
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save(submit) {
    const check = validate(form, documents, { submit });
    if (submit) setShowAll(true);
    else setTouched(new Set(Object.keys(check)));
    if (Object.keys(check).length) {
      const where = [...new Set(Object.keys(check).map(sectionOf))].map(partTitle).filter(Boolean);
      /* A submit with gaps goes back to the first step that has them. */
      const first = Math.min(...Object.keys(check).map(stepOfKey));
      if (submit && first !== step) { setStep(first); toTop(); }
      setMessage({ tone: 'danger', text: `Please check: ${where.join(', ')}.` });
      return;
    }
    setBusy(submit ? 'submit' : 'save');
    setMessage(null);
    try {
      const next = await client.save(toPayload(form), { submit });
      onSaved(next);
      setDocuments(next.documents ?? documents);
      setDirty(false);
      if (submit) {
        setJustSent(true);
        setEditing(false);
        onSubmitted?.({ employee: next.employee, live: client.live !== false });
        topRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      } else {
        setMessage({ tone: 'success', text: client.live === false ? 'Saved (sample data — nothing was sent).' : 'Saved. You can come back and finish later.' });
      }
    } catch (e) {
      setMessage({ tone: 'danger', text: e.message });
    } finally {
      setBusy(null);
    }
  }

  if (!editing) {
    return (
      <div ref={topRef}>
        <SubmittedCard
          sentOn={answer.submitted_on}
          justSent={justSent}
          onContinue={() => (onDone ? onDone() : goHome())}
        />
      </div>
    );
  }

  const fieldProps = (field) => ({
    field,
    required: isRequired(field, form.values),
    value: form.values[field.name],
    options: field.choices ?? options[field.options],
    error: shown(field.name),
    onChange: (v) => setValue(field.name, v),
    onBlur: () => touch(field.name),
    ...(field.lookup === 'ifsc' && ifsc ? { status: ifsc } : {}),
  });

  const section = (id) => {
    const s = SECTION[id];
    const fields = s.fields.filter((x) => !hidden.has(x.name) && !x.fromApplication && isShown(x, form.values));
    if (!fields.length) return null; // everything here came from the application (e.g. both addresses, from the Aadhaar)
    /* Fields with a `group` (father, mother, spouse) sit together in their own block. */
    const loose = fields.filter((x) => !x.group);
    const groups = [...new Set(fields.filter((x) => x.group).map((x) => x.group))];
    return (
      <section key={id} aria-labelledby={`je-${id}`} className="flex flex-col gap-2">
        <SectionLabel id={`je-${id}`}>{s.title}</SectionLabel>
        {loose.length ? (
          <Card padding="app">
            {/* Two columns where the screen is wide enough; one on a phone. */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {s.hint ? <p className="m-0 text-[length:var(--fs-12)] text-ds-muted sm:col-span-2">{s.hint}</p> : null}
              {loose.map((field) => <FormField key={field.name} {...fieldProps(field)} />)}
            </div>
          </Card>
        ) : null}
        {groups.map((g) => (
          <Card key={g} padding="app" role="group" aria-labelledby={`je-${id}-${g}`}>
            <div className="flex flex-col gap-3">
              <div style={S.blockHead}>
                <span aria-hidden="true" style={S.blockIcon}><Icon name="user" /></span>
                <span id={`je-${id}-${g}`} className="text-heading" style={{ fontSize: 'var(--fs-14)', fontWeight: 600 }}>{GROUPS[g] ?? g}</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {fields.filter((x) => x.group === g).map((field) => <FormField key={field.name} {...fieldProps(field)} />)}
              </div>
            </div>
          </Card>
        ))}
      </section>
    );
  };

  const table = (key, { label = true } = {}) => {
    const t = TABLE[key];
    if (hidden.has(key)) return null;
    return (
      <RowsSection
        key={key}
        id={key}
        title={label ? t.title : null}
        hint={t.hint}
        rows={form[key]}
        fields={t.fields}
        error={shown(key)}
        rowError={(i, name) => shown(`${key}.${i}.${name}`)}
        onTouch={(i, name) => touch(`${key}.${i}.${name}`)}
        onChange={(i, name, v) => setRow(key, i, name, v)}
        onPatch={(i, patch) => patchRow(key, i, patch)}
        family={family}
        onAdd={() => addRow(key)}
        onRemove={(i) => removeRow(key, i)}
        addLabel={t.addLabel}
      />
    );
  };

  return (
    <div ref={topRef} className="je-rise flex flex-col gap-3" style={{ '--je-delay': FORM_DELAY }}>
      <Card padding="app">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-[length:var(--fs-16)] font-semibold text-heading">Submit your enrollment form</h2>
            <p className="m-0 text-[length:var(--fs-12)] text-ds-muted">A few minutes now saves paperwork on your first day.</p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[length:var(--fs-14)] font-semibold text-heading" aria-live="polite">
                {prog.done} of {prog.total} parts complete
              </span>
              <span className="text-[length:var(--fs-12)] font-semibold text-ds-secondary">
                {prog.total ? Math.round((prog.done / prog.total) * 100) : 0}%
              </span>
            </div>
            <ProgressBar value={prog.done} max={prog.total} tone={prog.done === prog.total ? 'approved' : 'brand'} label="Joining details complete" />
          </div>
        </div>
      </Card>

      <Stepper step={step} onPick={(n) => (n < step ? goTo(n) : undefined)} />

      {/* 1 Personal details */}
      {step === 0 ? (
        <div key="step-personal" className="je-rise flex flex-col gap-3">
      {section('personal')}
      {section('contact')}
      {section('ids')}
      {section('other')}

      {table('education')}

      {hidden.has('experience') ? null : (
        <section aria-labelledby="je-experience" className="flex flex-col gap-2">
          <SectionLabel id="je-experience">Previous experience</SectionLabel>
          <Card padding="app">
            <SwitchRow
              label="I have worked before"
              checked={form.hasExperience}
              onChange={(on) => change((f) => ({ ...f, hasExperience: Boolean(on) }))}
            />
          </Card>
        </section>
      )}
      {form.hasExperience ? table('experience', { label: false }) : null}

      {section('current')}
      {section('permanent')}
        </div>
      ) : null}

      {/* 2 Bank and family */}
      {step === 1 ? (
        <div key="step-bank" className="je-rise flex flex-col gap-3">
          {section('bank')}
          {section('family')}
          {section('emergency')}
        </div>
      ) : null}

      {/* 3 EPF (Form 11, Form 2) */}
      {step === 2 ? (
        <div key="step-epf" className="je-rise flex flex-col gap-3">
          {section('epf')}
          {section('nomination')}
          {table('epf_nominees')}
          {/* Once an EPF nominee is named: the EPS nominee is the same, or different ones are entered below. */}
          {hidden.has('eps_family') || !(form.epf_nominees ?? []).some((r) => String(r.nominee_name ?? '').trim()) ? null : (
            <section aria-labelledby="je-eps-same" className="flex flex-col gap-2">
              <SectionLabel id="je-eps-same">EPS (Employee Pension Scheme) nominee</SectionLabel>
              <Card padding="app">
                <SwitchRow
                  label="Same as EPF nominee"
                  checked={form.epsSameAsEpf}
                  onChange={(on) => change((f) => ({ ...f, epsSameAsEpf: Boolean(on) }))}
                />
                <p className="m-0 mt-2 text-[length:var(--fs-12)] text-ds-muted">
                  {form.epsSameAsEpf ? 'Your EPF nominees are saved as your EPS nominees too.' : 'Enter your EPS nominees below.'}
                </p>
              </Card>
            </section>
          )}
          {form.epsSameAsEpf ? null : table('eps_family')}
        </div>
      ) : null}

      {/* 4 Medical insurance */}
      {step === 3 ? (
        <div key="step-insurance" className="je-rise flex flex-col gap-3">
          {section('insurance')}
        </div>
      ) : null}

      {/* 5 Documents */}
      {step === 4 ? (
      <section key="step-documents" aria-labelledby="je-documents" className="je-rise flex flex-col gap-2">
        <SectionLabel id="je-documents">Documents</SectionLabel>
        <Card padding="app">
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[length:var(--fs-12)] text-ds-muted">Up to 5 MB each. Files upload straight away and are only visible to HR.</p>
            {DOCUMENTS.filter((d) => d.required !== 'experience' || form.hasExperience).map((doc) => (
              <DocumentRow
                key={doc.kind}
                doc={doc}
                required={documentRequired(doc, form)}
                files={documents[doc.kind] ?? []}
                error={shown(`doc.${doc.kind}`)}
                upload={(file) => uploadDocument(doc.kind, file, doc.multiple)}
                onView={viewFile}
              />
            ))}
          </div>
        </Card>
      </section>
      ) : null}

      {/* 6 Declaration */}
      {step === 5 ? (
      <section key="step-declaration" aria-labelledby="je-declaration" className="je-rise flex flex-col gap-2">
        <SectionLabel id="je-declaration">Declaration</SectionLabel>
        <Card padding="app">
          <div className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-4 flex-none accent-[var(--brand,#0F2C4C)]"
                checked={form.declaration}
                onChange={(e) => change((f) => ({ ...f, declaration: e.target.checked }))}
              />
              <span className="text-[length:var(--fs-12)] text-body">{DECLARATION}</span>
            </label>
            {shown('declaration') ? <p role="alert" className="m-0 text-[length:var(--fs-12)] font-medium text-danger-text">{errors.declaration}</p> : null}
            <SignaturePad
              saved={documents[SIGNATURE_KIND]?.[0]}
              error={shown('signature')}
              onSave={(file) => uploadDocument(SIGNATURE_KIND, file, false)}
              onView={viewFile}
            />
          </div>
        </Card>
      </section>
      ) : null}

      {/* Save / Submit pinned to the bottom of the SCREEN over the form (PinnedBar:
          fixed and portalled, placed over the form's own box, as in Secondary Entry),
          so they stay in reach on a long form; the spacer lets the last section
          scroll clear of the bar. */}
      <DocumentViewer viewing={viewing} onClose={closeViewer} />
      <PinnedBarSpacer height={barHeight} bottomGap={bottomGap} />
      <PinnedBar anchorRef={topRef} bottomGap={bottomGap} onHeight={setBarHeight}>
        <Card className="je-rise flex flex-col gap-2 shadow-pop" style={{ ...THEME_VARS, '--je-delay': FORM_DELAY }} role="region" aria-label="Save or submit your joining details">
          {/* No separate "Save progress": Next and Back save the answers so far as a draft. */}
          {message ? (
            <p role={message.tone === 'danger' ? 'alert' : 'status'} className={cx('m-0 text-[length:var(--fs-12)] font-medium', message.tone === 'danger' ? 'text-danger-text' : 'text-approved-text')}>
              {message.text}
            </p>
          ) : null}
          {/* Back on every step (step 1 goes back to the welcome screen) · Next, or Submit on the last step. */}
          <div className="grid grid-cols-2 gap-2">
            {step > 0 || onExit ? (
              <Button type="default" size="lg" block icon={<Icon name="arrow-left" />} loading={busy === 'exit'} disabled={Boolean(busy)} onClick={back}>
                Back
              </Button>
            ) : <span />}
            {step < STEPS.length - 1 ? (
              <Button type="primary" size="lg" block loading={busy === 'next'} disabled={Boolean(busy)} onClick={next}>
                Next
              </Button>
            ) : (
              <Button type="primary" size="lg" block loading={busy === 'submit'} disabled={Boolean(busy)} onClick={() => save(true)}>
                Submit
              </Button>
            )}
          </div>
        </Card>
      </PinnedBar>
    </div>
  );
}

/* The form's six steps, and which step each part (section, table, documents, declaration) is on. */
const STEPS = [
  { title: 'Personal details', short: 'Personal' },
  { title: 'Bank & family' },
  { title: 'EPF' },
  { title: 'Medical insurance', short: 'Insurance' },
  { title: 'Documents', short: 'Docs' },
  { title: 'Declaration', short: 'Sign' },
];
const STEP_OF_PART = {
  personal: 0, contact: 0, ids: 0, other: 0, education: 0, experience: 0, current: 0, permanent: 0,
  bank: 1, family: 1, emergency: 1,
  epf: 2, nomination: 2, epf_nominees: 2, eps_family: 2,
  insurance: 3,
  documents: 4,
  declaration: 5,
};
function stepOfKey(key) {
  return STEP_OF_PART[sectionOf(key)] ?? 0;
}

/* 1 — 2 — … — 6 across the top of the form, in equal columns so all six fit on a phone:
   done steps get a tick (and can be revisited), the current one is red. */
function Stepper({ step, onPick }) {
  return (
    <Card padding="app">
      <ol
        aria-label="Enrollment steps"
        style={{ display: 'grid', gridTemplateColumns: `repeat(${STEPS.length}, 1fr)`, margin: 0, padding: 0, listStyle: 'none' }}
      >
        {STEPS.map((s, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={s.title} style={{ position: 'relative', display: 'flex', justifyContent: 'center', minWidth: 0 }}>
              {/* The line to the next step, from this circle's centre to the next one's, behind both. */}
              {i < STEPS.length - 1 ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute', top: 15, left: '50%', width: '100%', height: 2,
                    background: done ? 'var(--brand-fill)' : 'var(--border-subtle)', transition: 'background .3s',
                  }}
                />
              ) : null}
              <button
                type="button"
                onClick={() => onPick(i)}
                disabled={!done}
                aria-current={current ? 'step' : undefined}
                aria-label={`Step ${i + 1}: ${s.title}`}
                style={{
                  position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%',
                  border: 0, background: 'none', padding: '0 2px', cursor: done ? 'pointer' : 'default',
                }}
              >
                <span
                  style={{
                    display: 'flex', width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9999,
                    fontSize: 'var(--fs-14)', fontWeight: 600, flex: 'none',
                    background: done || current ? 'var(--brand-fill)' : 'var(--surface-card, #fff)',
                    color: done || current ? '#fff' : 'var(--ds-text-muted, #8a94a6)',
                    border: done || current ? '0' : '1.5px solid var(--border-subtle)',
                    boxShadow: current ? '0 0 0 4px var(--brand-tint-strong)' : 'none',
                    transition: 'background .3s, box-shadow .3s',
                  }}
                >
                  {done ? <Icon name="check" /> : i + 1}
                </span>
                <span
                  className={current ? 'text-heading' : 'text-ds-muted'}
                  style={{ fontSize: 'var(--fs-11)', lineHeight: 1.25, fontWeight: current ? 600 : 500, textAlign: 'center' }}
                >
                  {s.short ?? s.title}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/* The Elbrit Life Sciences logo, cropped to its artwork (the file has wide white margins). */
const LOGO_SRC = '/joiner-enrollment/elbrit-logo.webp';
function Logo({ height = 36 }) {
  const imgH = height / 0.56;
  const imgW = imgH * (2000 / 713);
  return (
    <span style={{ display: 'inline-block', height, width: imgW * 0.82, overflow: 'hidden', flex: 'none' }}>
      <img
        src={LOGO_SRC}
        alt="Elbrit Life Sciences"
        style={{ display: 'block', height: imgH, width: imgW, maxWidth: 'none', marginTop: -imgH * 0.225, marginLeft: -imgW * 0.092 }}
      />
    </span>
  );
}


/* The design system's Switch has no visible text (its `label` is for screen
   readers), so the row shows it; tapping the text flips the switch too. */
function SwitchRow({ label, checked, onChange }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="cursor-pointer text-[length:var(--fs-14)] text-body">{label}</label>
      <Switch id={id} label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

/* A field is marked "(optional)" only when it can always be left empty;
   one required only in some cases (`when`) says so in its hint instead. */
function FormField({ field, required, value, options, error, status, onChange, onBlur }) {
  const text = field.short ?? field.label;
  const label = required || field.when ? text : `${text} (optional)`;
  if (field.type === 'tags') {
    return <TagsField label={label} value={value} choices={field.choices ?? []} placeholder={field.placeholder} error={error} onChange={onChange} onBlur={onBlur} />;
  }
  if (field.type === 'combo') {
    return <ComboField label={label} value={value} choices={field.choices ?? []} placeholder={field.placeholder} hint={field.hint} error={error} onChange={onChange} onBlur={onBlur} />;
  }
  if (field.type === 'select') {
    return (
      <Select
        label={label}
        options={options ?? []}
        value={value ?? ''}
        placeholder="Choose…"
        error={error}
        onChange={(v) => onChange(v)}
        onBlur={onBlur}
        aria-label={field.short ? field.label : undefined}
      />
    );
  }
  /* Date of birth shows the age it works out to (the paper form's "Age"). */
  const age = field.adult && value ? ageOn(value) : NaN;
  /* The IFSC shows its lookup (bank · branch, or not found) as its hint. */
  const hint = Number.isFinite(age) && age > 0 && age < 120 ? `Age: ${age}` : status?.text ?? field.hint;
  return (
    <Field
      label={label}
      type={field.type === 'tel' ? 'tel' : field.type}
      value={value ?? ''}
      placeholder={field.placeholder}
      inputMode={field.inputMode}
      autoComplete={field.autoComplete ?? 'off'}
      autoCapitalize={field.upper ? 'characters' : undefined}
      suffix={status?.tone === 'ok' ? <Icon name="check-circle" style={{ color: 'var(--approved-fill, #16a34a)' }} /> : null}
      hint={hint}
      error={error ?? (status?.tone === 'danger' ? status.text : undefined)}
      onChange={(v) => onChange(v)}
      onBlur={onBlur}
      aria-label={field.short ? field.label : undefined}
    />
  );
}

/* Looks an IFSC up (Razorpay's public IFSC directory — only the bank code is
   sent): { bank, branch }, or null when no branch has it. The bank is named as
   in BANKS where it is one of them. */
const titleCase = (s) => String(s ?? '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
export async function lookupIfsc(code) {
  const res = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(code)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`IFSC lookup failed (${res.status})`);
  const r = await res.json();
  const bank = BANKS.find((b) => b.toLowerCase() === String(r.BANK).toLowerCase()) ?? r.BANK;
  const branch = titleCase(r.BRANCH);
  const city = titleCase(r.CITY);
  return { bank, branch: city && !branch.toLowerCase().includes(city.toLowerCase()) ? `${branch}, ${city}` : branch };
}

/* A list typed or picked as chips ("Tamil, English"): Enter or comma adds what
   is typed, × removes a chip, the dashed chips below add a common one. */
function TagsField({ label, value, choices, placeholder, error, onChange, onBlur }) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const tags = splitTags(value);
  const has = (t) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const set = (list) => onChange(joinTags(list));
  const add = (...raw) => {
    const next = [...tags];
    for (const r of raw) {
      const t = titleCase(r.trim());
      if (t && !next.some((x) => x.toLowerCase() === t.toLowerCase())) next.push(t);
    }
    if (next.length !== tags.length) set(next);
    setDraft('');
  };
  const left = choices.filter((c) => !has(c));
  /* "Others": a box for a language not in the list (null while closed). */
  const [other, setOther] = useState(null);
  const addOther = () => {
    if (!other?.trim()) return;
    add(...other.split(/[,;]/));
    setOther(null);
  };
  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <label htmlFor={id} className="ds-field-label">{label}</label>
      <div
        style={{ ...S.tagBox, ...(error ? { boxShadow: '0 0 0 1.5px var(--danger-text, #b91c1c)' } : null) }}
        onClick={() => document.getElementById(id)?.focus()}
      >
        {tags.map((t) => (
          <span key={t} style={S.chip}>
            {t}
            <button type="button" style={S.chipX} aria-label={`Remove ${t}`} onClick={(e) => { e.stopPropagation(); set(tags.filter((x) => x !== t)); }}>
              <Icon name="times" size="sm" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          placeholder={tags.length ? '' : placeholder}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          style={S.tagInput}
          onChange={(e) => {
            const parts = e.target.value.split(/[,;]/);
            if (parts.length > 1) {
              add(...parts.slice(0, -1));
              setDraft(parts[parts.length - 1]);
            } else setDraft(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(draft); }
            if (e.key === 'Backspace' && !draft && tags.length) set(tags.slice(0, -1));
          }}
          onBlur={() => { if (draft.trim()) add(draft); onBlur?.(); }}
        />
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Common languages">
        {left.map((c) => (
          <button key={c} type="button" style={S.suggest} onClick={() => add(c)}>
            <Icon name="plus" size="sm" /> {c}
          </button>
        ))}
        {other === null ? (
          <button type="button" style={S.suggest} onClick={() => setOther('')}>
            <Icon name="plus" size="sm" /> Others
          </button>
        ) : null}
      </div>
      {other !== null ? (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Field
              label="Other language"
              value={other}
              placeholder="Type the language"
              autoFocus
              autoComplete="off"
              onChange={(v) => setOther(v)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOther(); } }}
            />
          </div>
          <Button type="primary" size="sm" disabled={!other.trim()} onClick={addOther}>Add</Button>
          <Button type="text" size="sm" onClick={() => setOther(null)}>Cancel</Button>
        </div>
      ) : null}
      {error ? <span className="ds-field-hint ds-field-hint--error">{error}</span> : null}
    </div>
  );
}

/* A text box with a searchable list (the bank name): typing filters the list,
   ↑ ↓ Enter pick from it, and a name not on it can still be typed. */
function ComboField({ label, value, choices, placeholder, hint, error, onChange, onBlur }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = String(value ?? '').trim().toLowerCase();
  const exact = choices.some((c) => c.toLowerCase() === q);
  const list = q && !exact ? choices.filter((c) => c.toLowerCase().includes(q)) : choices;
  const pick = (c) => { onChange(c); setOpen(false); };
  return (
    <div style={{ position: 'relative' }}>
      <Field
        label={label}
        value={value ?? ''}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && list.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && list[active] ? `${listId}-${active}` : undefined}
        suffix={<Icon name="chevron-down" />}
        hint={open ? undefined : hint}
        error={open ? undefined : error}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(v) => { onChange(v); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, list.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter' && open && list[active]) { e.preventDefault(); pick(list[active]); }
          if (e.key === 'Escape') setOpen(false);
        }}
        onBlur={() => { setOpen(false); onBlur?.(); }}
      />
      {open && list.length ? (
        <ul id={listId} role="listbox" aria-label={label} style={S.listbox}>
          {list.map((c, i) => (
            <li
              key={c}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={c.toLowerCase() === q}
              style={{ ...S.option, ...(i === active ? { backgroundColor: 'var(--brand-tint-strong)' } : null), ...(c.toLowerCase() === q ? { fontWeight: 600 } : null) }}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(c); }}
            >
              {c}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/* A nominee / family-member name: picked from the family named in Family
   details (which fills relationship and address too), or "Someone else" typed in. */
const OTHER = '__other';
function FamilyNameField({ field, required, row, family, error, onPatch, onBlur }) {
  const name = row[field.name] ?? '';
  const match = family.find((m) => m.name === name);
  const other = !match && Boolean(row._other || name);
  if (!family.length) {
    return (
      <Field
        label={required ? field.label : `${field.label} (optional)`}
        value={name}
        hint="Add your family in Family details (step 2) to pick them here."
        error={error}
        onChange={(v) => onPatch({ [field.name]: v })}
        onBlur={onBlur}
      />
    );
  }
  const options = [
    ...family.map((m) => ({ value: m.key, label: `${m.name} (${m.relationship})` })),
    { value: OTHER, label: 'Someone else' },
  ];
  const fromFamily = family.some((m) => m.relationship === row.relationship);
  return (
    <div className="flex flex-col gap-2">
      <Select
        label={field.label}
        options={options}
        value={match ? match.key : other ? OTHER : ''}
        placeholder="Choose a family member…"
        error={other ? undefined : error}
        onBlur={onBlur}
        onChange={(k) => {
          if (k === OTHER) {
            onPatch({ [field.name]: '', _other: true, ...(fromFamily ? { relationship: '', address: '' } : null) });
            return;
          }
          const m = family.find((x) => x.key === k);
          if (m) onPatch({ [field.name]: m.name, _other: false, relationship: m.relationship, ...(m.address ? { address: m.address } : null), ...(m.dob ? { date_of_birth: m.dob } : null) });
        }}
      />
      {other ? (
        <Field label="Name" value={name} error={error} autoComplete="off" onChange={(v) => onPatch({ [field.name]: v, _other: true })} onBlur={onBlur} />
      ) : null}
    </div>
  );
}

function RowsSection({ id, title, hint, rows, fields, error, rowError, onTouch, onChange, onPatch, family = [], onAdd, onRemove, addLabel }) {
  return (
    <section aria-labelledby={title ? `je-${id}` : undefined} aria-label={title ? undefined : partTitle(id)} className="flex flex-col gap-2">
      {title ? <SectionLabel id={`je-${id}`}>{title}</SectionLabel> : null}
      {hint ? <p className="m-0 text-[length:var(--fs-12)] text-ds-muted">{hint}</p> : null}
      {rows.map((row, i) => (
        <Card key={i} padding="app">
          <div className="flex flex-col gap-3">
            {rows.length > 1 ? (
              <div className="flex items-center justify-between">
                <span className="text-[length:var(--fs-12)] font-semibold text-heading">{i + 1}</span>
                <Button type="text" size="sm" danger icon={<Icon name="trash" />} onClick={() => onRemove(i)}>Remove</Button>
              </div>
            ) : null}
            {fields.map((field) => (field.family ? (
              <FamilyNameField
                key={field.name}
                field={field}
                required={isRequired(field, row)}
                row={row}
                family={family}
                error={rowError(i, field.name)}
                onPatch={(patch) => onPatch(i, patch)}
                onBlur={() => onTouch(i, field.name)}
              />
            ) : (
              <FormField
                key={field.name}
                field={field}
                required={isRequired(field, row)}
                value={row[field.name]}
                error={rowError(i, field.name)}
                onChange={(v) => onChange(i, field.name, v)}
                onBlur={() => onTouch(i, field.name)}
              />
            )))}
          </div>
        </Card>
      ))}
      {error ? <p role="alert" className="m-0 text-[length:var(--fs-12)] font-medium text-danger-text">{error}</p> : null}
      <Button type="dashed" block icon={<Icon name="plus" />} onClick={onAdd}>{addLabel}</Button>
    </section>
  );
}

function DocumentRow({ doc, required, files, error, upload, onView }) {
  const [state, setState] = useState({ busy: false, error: null });
  const inputRef = useRef(null);

  async function pick(e) {
    const list = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!list.length) return;
    setState({ busy: true, error: null });
    try {
      for (const file of doc.multiple ? list : list.slice(0, 1)) await upload(file);
      setState({ busy: false, error: null });
    } catch (err) {
      setState({ busy: false, error: err.message });
    }
  }

  const has = files.length > 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="flex size-8 flex-none items-center justify-center rounded-md bg-sunken text-ds-secondary"><Icon name={DOC_ICON[doc.kind] ?? 'file'} /></span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[length:var(--fs-12)] font-semibold text-heading">{doc.label}{required ? '' : ' (optional)'}</span>
          {has ? null : <span className="text-[length:var(--fs-12)] text-ds-muted">{doc.hint}</span>}
          {doc.template ? (
            <a href={doc.template} download target="_blank" rel="noreferrer" className="w-fit text-[length:var(--fs-12)] font-medium text-link underline">
              Download blank form
            </a>
          ) : null}
        </div>
        {has ? <StatusPill status="approved">Added</StatusPill> : null}
        <input ref={inputRef} type="file" accept={doc.accept} multiple={doc.multiple} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
        <Button type="default" size="sm" loading={state.busy} disabled={state.busy} onClick={() => inputRef.current?.click()}>
          {has ? (doc.multiple ? 'Add more' : 'Replace') : 'Upload'}
        </Button>
      </div>
      {/* Each uploaded file, with View to check it is the right document. */}
      {has ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 pl-10">
          {files.map((x) => (
            <li key={x.name} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[length:var(--fs-12)] text-ds-muted">{x.file_name}</span>
              <Button type="text" size="sm" icon={<Icon name="eye" />} aria-label={`View ${x.file_name}`} onClick={() => onView(x)}>
                View
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {state.error || error ? (
        <p role="alert" className="m-0 text-[length:var(--fs-12)] font-medium text-danger-text">{state.error ?? error}</p>
      ) : null}
    </div>
  );
}

/* What a file is, for the viewer: 'image', 'pdf' or 'other'. */
function fileKind(type, name = '') {
  if (/^image\//.test(type ?? '') || /\.(png|jpe?g)$/i.test(name)) return 'image';
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  return 'other';
}

/* An uploaded document, opened over the form so the joiner can check it is the
   right one (a bottom sheet on a phone). A PDF also gets a link to open it in a
   new tab, for phones that do not show PDFs inline. */
function DocumentViewer({ viewing, onClose }) {
  const text = 'text-[length:var(--fs-12)]';
  let body = null;
  if (viewing?.error) body = <p role="alert" className={cx('m-0 font-medium text-danger-text', text)}>{viewing.error}</p>;
  else if (viewing && !viewing.url) body = <p role="status" className={cx('m-0 text-ds-muted', text)}>Opening…</p>;
  else if (viewing?.type === 'image') body = <img src={viewing.url} alt={viewing.name} className="mx-auto block max-h-[70vh] max-w-full rounded-md bg-white" />;
  else if (viewing?.type === 'pdf') {
    body = (
      <div className="flex flex-col gap-2">
        <object data={viewing.url} type="application/pdf" aria-label={viewing.name} className="h-[70vh] w-full rounded-md">
          <p className={cx('m-0 text-ds-muted', text)}>This device can’t show the PDF here.</p>
        </object>
        <a href={viewing.url} target="_blank" rel="noreferrer" className={cx('w-fit font-medium text-link underline', text)}>Open the PDF in a new tab</a>
      </div>
    );
  } else if (viewing) {
    body = <a href={viewing.url} download={viewing.name} className={cx('w-fit font-medium text-link underline', text)}>Download {viewing.name}</a>;
  }
  return (
    <Sheet.Root open={Boolean(viewing)} onOpenChange={(open) => (open ? null : onClose())}>
      <Sheet.Popup surface="app">
        {viewing ? (
          <>
            <Sheet.Header>
              <Sheet.Title>{viewing.name}</Sheet.Title>
              <Sheet.Description>Check this is the right document. Upload it again if not.</Sheet.Description>
              <Sheet.Close />
            </Sheet.Header>
            <Sheet.Body className="flex flex-col gap-2">{body}</Sheet.Body>
          </>
        ) : null}
      </Sheet.Popup>
    </Sheet.Root>
  );
}

/* The declaration's e-signature: drawn with a finger or the mouse on a white
   pad, saved as signature.png (document kind 'signature', uploaded straight
   away like the other documents). Once saved it shows as signed, with View
   and Sign again. Submit needs it (validate's `signature`). */
function SignaturePad({ saved, error, onSave, onView }) {
  const canvasRef = useRef(null);
  const last = useRef(null); // the previous point while the pen is down
  const [inked, setInked] = useState(false);
  const [redo, setRedo] = useState(false);
  const [state, setState] = useState({ busy: false, error: null });
  const signing = redo || !saved;
  const text = 'text-[length:var(--fs-12)]';

  const reset = useCallback(() => {
    setInked(false);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext?.('2d');
    if (!ctx) return;
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(width * ratio)); // resizing also clears it
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    Object.assign(ctx, { lineWidth: 2.2, lineCap: 'round', lineJoin: 'round', strokeStyle: '#111827', fillStyle: '#111827' });
  }, []);
  useEffect(() => {
    if (signing) reset();
  }, [signing, reset]);

  const at = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: (e.clientX ?? 0) - r.left, y: (e.clientY ?? 0) - r.top };
  };
  function down(e) {
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    const p = at(e);
    last.current = p;
    const ctx = canvasRef.current.getContext?.('2d');
    if (ctx) { ctx.beginPath(); ctx.arc(p.x, p.y, 1.1, 0, Math.PI * 2); ctx.fill(); } // a tap leaves a dot
    setInked(true);
  }
  function move(e) {
    if (!last.current) return;
    const p = at(e);
    const ctx = canvasRef.current.getContext?.('2d');
    if (ctx) { ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    last.current = p;
  }
  const up = () => { last.current = null; };

  async function save() {
    const canvas = canvasRef.current;
    setState({ busy: true, error: null });
    try {
      const blob = await new Promise((resolve, reject) => {
        if (!canvas?.toBlob) { reject(new Error('This browser can’t save a drawn signature.')); return; }
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t save the signature. Please try again.'))), 'image/png');
      });
      await onSave(new File([blob], 'signature.png', { type: 'image/png' }));
      setRedo(false);
      setState({ busy: false, error: null });
    } catch (err) {
      setState({ busy: false, error: err.message });
    }
  }

  const problem = state.error ?? error;
  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-subtle pt-3">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={cx('font-semibold text-heading', text)}>Your signature</span>
          <span className={cx('text-ds-muted', text)}>{signing ? 'Sign in the box with your finger or mouse.' : 'Signed. View it, or sign again to change it.'}</span>
        </div>
        {signing ? null : <StatusPill status="approved">Signed</StatusPill>}
      </div>
      {signing ? (
        <>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Signature pad"
            className="block w-full cursor-crosshair rounded-md border border-subtle bg-white"
            style={{ height: 160, touchAction: 'none' }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerLeave={up}
            onPointerCancel={up}
          />
          <div className="flex flex-wrap justify-end gap-2">
            {saved ? <Button type="text" size="sm" disabled={state.busy} onClick={() => setRedo(false)}>Cancel</Button> : null}
            <Button type="default" size="sm" icon={<Icon name="eraser" />} disabled={!inked || state.busy} onClick={reset}>Clear</Button>
            <Button type="primary" size="sm" icon={<Icon name="check" />} disabled={!inked} loading={state.busy} onClick={save}>{state.busy ? 'Saving signature…' : 'Save signature'}</Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="default" size="sm" icon={<Icon name="eye" />} onClick={() => onView(saved)}>View signature</Button>
          <Button type="text" size="sm" icon={<Icon name="pencil" />} onClick={() => setRedo(true)}>Sign again</Button>
        </div>
      )}
      {problem ? <p role="alert" className={cx('m-0 font-medium text-danger-text', text)}>{problem}</p> : null}
    </div>
  );
}
