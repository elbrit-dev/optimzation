'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, Card, Field, Icon, ProgressBar, SectionLabel, Select, StatusPill, Switch, cx, initialsOf } from '@/design-system';
import { getEndpointConfigFromUrlKeyAsync } from '@/app/graphql-playground/constants';
import { PinnedBar, PinnedBarSpacer } from '@/app/secondary-entry/components/PinnedBar';
import { createErpClient, createMockClient } from '../data/client';
import {
  DECLARATION, DOCUMENTS, SECTION, TABLE,
  ageOn, documentRequired, emptyRow, formatDate, isRequired, isShown, fromServer, partTitle, progress, sectionOf, toPayload, validate,
} from '../data/fields';

/* JoinerEnrollment — Elbrit's Employee Enrollment Form for UPCOMING NEW
 * JOINERS, filled in before day one: personal details, contact, driving
 * licence, bank and EPF, education, previous experience, permanent address
 * (the current one and the UAN come from the job application), family, other
 * information, an emergency contact, EPF Form 11 / Form 2 answers, documents
 * (photo, bank passbook, driving licence) and the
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
 * submission on the Employee's timeline for HR. A submitted form can still be
 * edited and sent again until the joining date. */

const DOC_ICON = {
  photo: 'user', aadhaar: 'id-card', pan: 'id-card', passbook: 'wallet', driving_licence: 'id-card',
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
  const [reload, setReload] = useState(0);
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
  }, [client, reload]);

  const signedIn = Boolean(clientProp || mockScenario || gqlToken?.trim());
  /* Show only to an eligible joiner with something still to fill in (the ERP's `needed`). */
  const visible = Boolean(answer?.eligible) && (answer.needed !== false || shownRef.current);
  if (visible) shownRef.current = true;

  let body;
  if (!signedIn) {
    body = <Notice icon="lock" title="Not signed in" text="Sign in to fill in your joining details." />;
  } else if (loadError) {
    body = <Notice icon="exclamation-triangle" tone="danger" title="Could not load your details" text={loadError} action={<Button type="default" onClick={() => setReload((n) => n + 1)}>Try again</Button>} />;
  } else if (!answer) {
    body = <Notice icon="pi pi-spin pi-spinner" title="Loading your details…" />;
  } else if (!answer.employee) {
    body = <Notice icon="user" title="We couldn’t find your employee record" text={`No employee record is linked to ${answer.user}. Please contact HR to get it linked.`} />;
  } else if (!visible) {
    /* Not a new joiner after the cutoff, or nothing left to fill in: the form is not shown at all. */
    return null;
  } else if (showWelcome && !started && !answer.submitted_on) {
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
@media (prefers-reduced-motion: reduce) { .je-rise, .je-pop, .je-wave, .je-float, .je-glow { animation: none; } }
`;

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

function Notice({ icon, title, text, tone, action }) {
  return (
    <Card padding="app">
      <div role={tone === 'danger' ? 'alert' : 'status'} className="flex flex-col items-start gap-2 py-2">
        <span className={cx('text-[length:var(--fs-16)]', tone === 'danger' ? 'text-danger-text' : 'text-ds-secondary')}><Icon name={icon} /></span>
        <h2 className="m-0 text-[length:var(--fs-14)] font-semibold text-heading">{title}</h2>
        {text ? <p className="m-0 text-[length:var(--fs-12)] text-body">{text}</p> : null}
        {action}
      </div>
    </Card>
  );
}

function EnrollmentForm({ answer, client, bottomGap, onSaved, onSubmitted, onDone, onExit }) {
  const [form, setForm] = useState(() => fromServer(answer));
  const [documents, setDocuments] = useState(() => answer.documents ?? {});
  const [touched, setTouched] = useState(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null); // 'save' | 'submit' | null
  const [message, setMessage] = useState(null); // { tone, text }
  const [editing, setEditing] = useState(!answer.submitted_on);
  const [barHeight, setBarHeight] = useState(0);
  /* The form is three steps: 0 your details, 1 documents, 2 declaration. */
  const [step, setStep] = useState(0);
  const [checkedSteps, setCheckedSteps] = useState(() => new Set());
  const topRef = useRef(null);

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
  const touch = (key) => setTouched((t) => (t.has(key) ? t : new Set(t).add(key)));

  const change = useCallback((updater) => {
    setForm((f) => updater(f));
    setDirty(true);
    setMessage(null);
  }, []);
  const setValue = (name, v) => change((f) => ({ ...f, values: { ...f.values, [name]: v } }));
  const setRow = (list, i, name, v) => change((f) => ({ ...f, [list]: f[list].map((r, j) => (j === i ? { ...r, [name]: v } : r)) }));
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
        <Card padding="app">
          <div role="status" className="flex flex-col items-start gap-2 py-2">
            <StatusPill status="approved">Submitted</StatusPill>
            <h2 className="m-0 text-[length:var(--fs-14)] font-semibold text-heading">Thank you — your details are with HR</h2>
            <p className="m-0 text-[length:var(--fs-12)] text-body">
              Sent {answer.submitted_on ? formatDate(answer.submitted_on) : 'just now'}. HR will contact you if anything else is needed before {formatDate(answer.date_of_joining)}.
            </p>
            <div className="flex flex-wrap gap-2">
              {onDone ? <Button type="primary" onClick={() => onDone()}>Continue</Button> : null}
              <Button type="default" icon={<Icon name="pencil" />} onClick={() => setEditing(true)}>Edit my details</Button>
            </div>
          </div>
        </Card>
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
  });

  const section = (id) => {
    const s = SECTION[id];
    const fields = s.fields.filter((x) => !hidden.has(x.name) && !x.fromApplication && isShown(x, form.values));
    if (!fields.length) return null; // everything here came from the application (e.g. both addresses, from the Aadhaar)
    return (
      <section key={id} aria-labelledby={`je-${id}`} className="flex flex-col gap-2">
        <SectionLabel id={`je-${id}`}>{s.title}</SectionLabel>
        <Card padding="app">
          {/* Two columns where the screen is wide enough; one on a phone. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {s.hint ? <p className="m-0 text-[length:var(--fs-12)] text-ds-muted sm:col-span-2">{s.hint}</p> : null}
            {fields.map((field) => <FormField key={field.name} {...fieldProps(field)} />)}
          </div>
        </Card>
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
          {answer.submitted_on ? (
            <p className="m-0 text-[length:var(--fs-12)] text-ds-muted">Already submitted on {formatDate(answer.submitted_on)} — submit again after editing.</p>
          ) : null}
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
          {table('eps_family')}
        </div>
      ) : null}

      {/* 4 Documents */}
      {step === 3 ? (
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
                upload={async (file) => {
                  const { file: saved } = await client.upload(doc.kind, file);
                  setDocuments((d) => ({ ...d, [doc.kind]: doc.multiple ? [...(d[doc.kind] ?? []), saved] : [saved] }));
                }}
              />
            ))}
          </div>
        </Card>
      </section>
      ) : null}

      {/* 5 Declaration */}
      {step === 4 ? (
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
          </div>
        </Card>
      </section>
      ) : null}

      {/* Save / Submit pinned to the bottom of the SCREEN over the form (PinnedBar:
          fixed and portalled, placed over the form's own box, as in Secondary Entry),
          so they stay in reach on a long form; the spacer lets the last section
          scroll clear of the bar. */}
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

/* The form's five steps, and which step each part (section, table, documents, declaration) is on. */
const STEPS = [
  { title: 'Personal details' },
  { title: 'Bank & family' },
  { title: 'EPF' },
  { title: 'Documents' },
  { title: 'Declaration' },
];
const STEP_OF_PART = {
  personal: 0, contact: 0, ids: 0, other: 0, education: 0, experience: 0, current: 0, permanent: 0,
  bank: 1, family: 1, emergency: 1,
  epf: 2, nomination: 2, epf_nominees: 2, eps_family: 2,
  documents: 3,
  declaration: 4,
};
function stepOfKey(key) {
  return STEP_OF_PART[sectionOf(key)] ?? 0;
}

/* 1 — 2 — 3 — 4 — 5 across the top of the form, in equal columns so five fit on a phone:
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
                  {s.title}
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
function FormField({ field, required, value, options, error, onChange, onBlur }) {
  const label = required || field.when ? field.label : `${field.label} (optional)`;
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
      />
    );
  }
  /* Date of birth shows the age it works out to (the paper form's "Age"). */
  const age = field.adult && value ? ageOn(value) : NaN;
  const hint = Number.isFinite(age) && age > 0 && age < 120 ? `Age: ${age}` : field.hint;
  return (
    <Field
      label={label}
      type={field.type === 'tel' ? 'tel' : field.type}
      value={value ?? ''}
      placeholder={field.placeholder}
      inputMode={field.inputMode}
      autoComplete={field.autoComplete ?? 'off'}
      autoCapitalize={field.upper ? 'characters' : undefined}
      hint={hint}
      error={error}
      onChange={(v) => onChange(v)}
      onBlur={onBlur}
    />
  );
}

function RowsSection({ id, title, hint, rows, fields, error, rowError, onTouch, onChange, onAdd, onRemove, addLabel }) {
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
            {fields.map((field) => (
              <FormField
                key={field.name}
                field={field}
                required={isRequired(field, row)}
                value={row[field.name]}
                error={rowError(i, field.name)}
                onChange={(v) => onChange(i, field.name, v)}
                onBlur={() => onTouch(i, field.name)}
              />
            ))}
          </div>
        </Card>
      ))}
      {error ? <p role="alert" className="m-0 text-[length:var(--fs-12)] font-medium text-danger-text">{error}</p> : null}
      <Button type="dashed" block icon={<Icon name="plus" />} onClick={onAdd}>{addLabel}</Button>
    </section>
  );
}

function DocumentRow({ doc, required, files, error, upload }) {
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
          <span className="truncate text-[length:var(--fs-12)] text-ds-muted">
            {has ? files.map((x) => x.file_name).join(', ') : doc.hint}
          </span>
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
      {state.error || error ? (
        <p role="alert" className="m-0 text-[length:var(--fs-12)] font-medium text-danger-text">{state.error ?? error}</p>
      ) : null}
    </div>
  );
}
