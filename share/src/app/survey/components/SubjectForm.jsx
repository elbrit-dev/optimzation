'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Icon, cx } from '@/design-system';
import { aiOpen, aiUnchecked, aiWaiting, formProblems, isAnswered, repeatList, shortDate, shortName, toPayload, withErp } from '../data/shape';
import { dropFile, fileKey, keepFile, keptFile, tidyFiles } from '../data/localFiles';
import { filledQuestions } from '../data/view';
import { SubjectCard } from './SubjectCard';
import { AiLandCtx, FormSubmitCtx, QuestionCard } from './QuestionCard';
import { SurveyView } from './SurveyView';

/* the longest the file shows "Checking the file…" (the server finishes and keeps the read anyway) */
const READ_WAIT = 120000;

/* One response — "S2 › D1" (the page's top bar, SurveyHome's): the survey's questions for one distributor,
 * doctor, or the person themself. Secondary Entry's EntryForm, with
 * questions where it has products.
 *
 * TODO rows are answered; DONE and MISSED rows are read-only (the answers
 * sent, or what was never sent).
 *
 * Save for later keeps the answers ON THIS DEVICE (`onDraft`) — the ERP has no
 * draft; its own my-surveys page keeps them locally too. Submit checks every
 * question first (shape.formProblems — the server checks again) and shows
 * each problem under its question, scrolling to the first. It waits for any
 * file still uploading. The server's refusal, if any, is shown as it says it
 * (SURVEYS_CONTEXT.md §4). `onAnswersChange` hears the answers as they are
 * now, so the page's "Leave this form?" can save them for later. */
/* 26 Nov 2026 · Survey Studio: a section's title over its questions, with how many are answered */
function SectionHead({ title, done, total }) {
  /* 28 Nov 2026 · one slim line (it was a card with a bar and took the space the questions need): the section's
     name, a hairline, how many of its questions are answered */
  return (
    <div className="flex items-center gap-2 px-1 pt-1">
      <h3 className="min-w-0 truncate text-12 font-semibold uppercase tracking-wide text-ds-muted">{title}</h3>
      <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-line" />
      {total ? (
        <span className="shrink-0 text-12 font-medium tabular-nums text-ds-muted" aria-label={`${done} of ${total} answered`}>
          <span className={done === total ? 'text-success' : 'text-heading'}>{done}</span>/{total}
        </span>
      ) : null}
    </div>
  );
}

/* 27 Nov 2026 · the app's bottom navigation is fixed at the bottom of the screen; its height is measured so the end of
   the page can be scrolled clear of it. No nav (desktop, a fullscreen page): just the gap. 28 Nov 2026: used by the
   survey screen for every view (History's last answers were stuck under the nav and could not be scrolled to). */
export function useBottomNavGap(gap) {
  const [nav, setNav] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const measure = () => {
      let h = 0;
      document.querySelectorAll('nav').forEach((n) => {
        const r = n.getBoundingClientRect();
        if (window.getComputedStyle(n).position === 'fixed' && r.height > 0 && r.height < 160 && Math.abs(r.bottom - window.innerHeight) < 3 && r.width >= window.innerWidth * 0.6) h = Math.max(h, Math.round(r.height));
      });
      setNav(h);
    };
    measure();
    const timers = [window.setTimeout(measure, 300), window.setTimeout(measure, 1500)];
    window.addEventListener('resize', measure);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('resize', measure);
    };
  }, []);
  return nav ? `calc(${nav}px + ${gap})` : gap;
}

/* 4 Dec 2026 · in a card of the survey's deck: `handle` gets { submit } (the card's ✓ sends it), `onReadyChange` says
   whether it can be sent now, `noActions` leaves out Save for later / Submit (the card has its own buttons) */
export function SubjectForm({ survey, row, rows, me, draft, api, onBack, onDraft, onSubmitted, onSavedForLater, onDirtyChange, onAnswersChange, onSwitchRow, inList = false, handle = null, onReadyChange = null, noActions = false }) {
  /* The questions with this record's values in their {#fields} (data/view.js). */
  const questions = useMemo(() => filledQuestions(survey, row), [survey, row]);
  const rootRef = useRef(null);
  const editable = row.state === 'todo';
  /* 26 Nov 2026: a returned answer opens with what was sent, to fix and send again */
  const start = useMemo(() => (editable ? (draft ?? (row.returned ? row.answers ?? {} : {})) : (row.answers ?? {})), [editable, draft, row.answers, row.returned]);
  const [answers, setAnswers] = useState(start);
  /* What is kept: the opening answers, then the last ones saved for later. */
  const [baseline, setBaseline] = useState(() => JSON.stringify(start));
  /* 29 Nov 2026 · only the rep's own taps and typing change the form: what the form adjusts by itself when it opens
     (an older draft reshaped, a 24-hour day emptied) becomes the starting point — no "Leave this form?", nothing saved */
  const touchedRef = useRef(false);
  const touch = () => {
    touchedRef.current = true;
  };
  useEffect(() => {
    if (touchedRef.current || !editable) return;
    const now = JSON.stringify(answers);
    if (now !== baseline) setBaseline(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers]);
  const dirty = editable && touchedRef.current && JSON.stringify(answers) !== baseline;
  const [tried, setTried] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  const onDirtyRef = useRef(onDirtyChange);
  onDirtyRef.current = onDirtyChange;
  useEffect(() => onDirtyRef.current?.(dirty && !sent), [dirty, sent]);
  useEffect(() => () => onDirtyRef.current?.(false), []);
  const onAnswersRef = useRef(onAnswersChange);
  onAnswersRef.current = onAnswersChange;
  useEffect(() => {
    if (editable) onAnswersRef.current?.(answers);
  }, [editable, answers]);

  /* 29 Nov 2026 · the answers as shown and sent: every AI file with the survey's locked fields and the ERP comparison
     against the record as the ERP has it now */
  const erpCtx = useMemo(() => ({ name: row.subject?.label || '', code: row.subject?.code || '', due: row.due_date || survey.due_date || '' }), [row.subject?.label, row.subject?.code, row.due_date, survey.due_date]);
  const live = useMemo(() => withErp(questions, answers, erpCtx), [questions, answers, erpCtx]);
  const problems = useMemo(() => formProblems(questions, live), [questions, live]);
  /* 28 Nov 2026 · files the AI is still checking: Submit waits (Save for later doesn't); re-checked every few
     seconds so a check that never answers stops blocking and asks for a reason instead */
  const aiBusy = aiWaiting(questions, answers);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!aiBusy) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [aiBusy]);
  /* 26 Nov 2026 · Survey Studio: "Show from ERP" cards are read, not answered — not counted or numbered */
  const answerable = useMemo(() => questions.filter((q) => q.type !== 'erp_info'), [questions]);
  /* 2 Dec 2026 · an approver's changes: each under its own question (by id; an older one by its label), the last one wins */
  const { editOf, editsLeft } = useMemo(() => {
    const byId = {};
    const left = [];
    (row.approval?.edits || []).forEach((e) => {
      const q = questions.find((x) => (e.id && x.id === e.id) || (!e.id && String(x.label || '').trim() === String(e.label || '').trim()));
      if (q) byId[q.id] = e;
      else left.push(e);
    });
    return { editOf: byId, editsLeft: left };
  }, [row.approval?.edits, questions]);
  const answered = answerable.filter((q) => isAnswered(q, answers[q.id])).length;
  /* sections: a question with a section title starts one; each shows how many of its questions are answered */
  const sections = useMemo(() => {
    const out = {};
    let cur = null;
    questions.forEach((q) => {
      const t = String(q.section ?? '').trim();
      if (t && (!cur || cur.title !== t)) {
        cur = { title: t, ids: [] };
        out[q.id] = cur;
      }
      if (cur && q.type !== 'erp_info') cur.ids.push(q.id);
    });
    return out;
  }, [questions]);
  const numberOf = useMemo(() => {
    const m = {};
    answerable.forEach((q, i) => {
      m[q.id] = i;
    });
    return m;
  }, [answerable]);

  /* Count uploads in flight, so Submit waits for them. */
  /* 23 Nov 2026: a question with an AI schema — the file is read right after it
     is stored (api.readFile; our server keeps what it read for Survey Center).
     The upload stays "in progress" while it is read, at most READ_WAIT; the rep
     only learns whether it could be read (res.read.readable). */
  /* 26 Nov 2026: the file is ready as soon as it is stored — the AI read goes on by itself (`reading`, a promise
     of the read; the server keeps it on the response even after Submit). A PDF can take ~1 minute to read; the rep
     no longer waits on it. */
  /* 29 Nov 2026 · THE AI CHECK ON OUR SERVER: the upload is a temporary copy, handed to a check job (api.aiJobStart);
     the file itself stays on this phone (localFiles) and is sent for real on Submit. The temporary copy is deleted
     as soon as the check ends — the check finishes even if the rep leaves. */
  const upload = (file, onProgress, q) => {
    setUploading((n) => n + 1);
    return api
      .uploadFile(file, onProgress)
      .then(async (res) => {
        if (q?.ai?.schema && typeof api.aiJobStart === 'function') {
          try {
            const st = await api.aiJobStart({ response: row.response, question: q.id, file_url: res.file_url, file_name: res.file_name, file_doc: res.file_doc, file });
            if (st?.job) {
              /* 29 Nov 2026 · the check is set going at once, from here (not from the file's card): moving on to
                 another doctor or distributor doesn't stop it; the ERP's every-minute tick is the backup */
              Promise.resolve(api.aiJobRun?.(st.job)).catch(() => {});
              await keepFile(fileKey(row.response, q.id, res.file_url), file);
              return { ...res, job: st.job };
            }
            if (st?.skipped) return { ...res, aiSkipped: 1 };
          } catch {
            /* the job couldn't start: the file is read the earlier way below */
          }
        }
        if (!q?.ai?.schema || typeof api.readFile !== 'function') return res;
        const reading = Promise.race([
          api.readFile({ response: row.response, question: q.id, file_url: res.file_url, file }),
          new Promise((r) => setTimeout(() => r(null), READ_WAIT)),
        ]).catch(() => null);
        return { ...res, reading };
      })
      .finally(() => setUploading((n) => n - 1));
  };

  /* 28 Nov 2026 · no Save for later: the answers are kept on this phone as the rep goes (half a second after a change).
     Leaving before Submit asks Save and leave · Discard · Cancel (the page's sheet); Discard puts back what there was
     when the form was opened. */
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;
  /* 29 Nov 2026 · an answer that arrives after the rep has moved on (an upload finishing, its AI check coming back)
     goes straight into THIS record's saved draft — it is never lost because the form was closed */
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const setQ = (id, v) => {
    if (mountedRef.current) {
      setAnswers((prev) => ({ ...prev, [id]: v }));
      return;
    }
    answersRef.current = { ...answersRef.current, [id]: v };
    onDraftRef.current?.((cur) => ({ ...(cur && typeof cur === 'object' ? cur : {}), [id]: v }));
    /* the same record opened again meanwhile: its form takes the answer too (it was opened before it arrived) */
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('elbrit-survey-late-answer', { detail: { response: row.response, id, value: v } }));
  };
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const take = (e) => {
      const d = e.detail || {};
      if (!mountedRef.current || d.response !== row.response || !d.id) return;
      setAnswers((prev) => ({ ...prev, [d.id]: d.value }));
    };
    window.addEventListener('elbrit-survey-late-answer', take);
    return () => window.removeEventListener('elbrit-survey-late-answer', take);
  }, [row.response]);
  const savedRef = useRef(JSON.stringify(start));
  /* 29 Nov 2026 · an AI result landed on a file (not the rep's own change): kept in the draft at once, with no "Leave
     this form?" — before, it was only kept after the rep tapped something, so each opening ran the check again */
  const landRef = useRef(false);
  const land = useCallback(() => {
    landRef.current = true;
  }, []);
  useEffect(() => {
    if (!landRef.current) return;
    landRef.current = false;
    if (touchedRef.current || !editable || sent) return; /* the rep's own changes are saved as usual */
    const now = JSON.stringify(answers);
    if (now === savedRef.current) return;
    savedRef.current = now;
    onDraftRef.current?.(answers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers]);
  useEffect(() => {
    if (!editable || sent || busy === 'submit' || !touchedRef.current) return undefined;
    const now = JSON.stringify(answers);
    if (now === savedRef.current) return undefined;
    const t = setTimeout(() => {
      savedRef.current = now;
      onDraftRef.current?.(answers);
    }, 500);
    return () => clearTimeout(t);
  }, [answers, editable, sent, busy]);

  /* 28 Nov 2026 · TAKE ACTION: every question that still needs the rep (not answered, in red, an AI flag without its
     why …), in the form's order. Each tap goes to the next one below the last, then wraps to the top. Submit stays
     grey until there are none and no file is being checked. */
  /* 29 Nov 2026 · each thing to do is its own stop: every AI issue still red on a file (its row or field), and every
     other question that needs the rep; Take action goes to the next one further down the page, then wraps to the top */
  const targets = [];
  questions.forEach((q) => {
    const pr = problems[q.id];
    if (!pr || /^Wait for the AI check/.test(pr)) return;
    const v = live[q.id];
    if (q.type === 'file_upload' && Array.isArray(v)) {
      const ids = v.flatMap((f) => aiOpen(f?.ai ? f : aiUnchecked(q, f) ? { ...f, ai: { failed: 1 } } : f).map((i) => `${f.url}|${i.id}`));
      if (ids.length) {
        ids.forEach((id) => targets.push({ q: q.id, issue: id }));
      }
    }
  });
  /* 29 Nov 2026 · Take action is for the AI results only (each red row or field on a checked file); anything else
     left to answer just keeps Submit grey, with a line saying what is left */
  const nLeft = Object.entries(problems).filter(([, pr]) => !/^Wait for the AI check/.test(pr)).length;
  const [focusQ, setFocusQ] = useState(null);
  const spotOf = (t) => {
    const card = rootRef.current?.querySelector(`[data-question="${t.q}"]`);
    if (!card) return null;
    if (t.issue) return card.querySelector(`[data-issue="${t.issue.replace(/"/g, '\\"')}"]`) || card;
    return card.querySelector('[data-need]') || card.querySelector('.border-danger-border') || card.querySelector('[role="alert"]') || card;
  };
  /* 1 Dec 2026 · NO TAKE ACTION: what is left is listed above Submit, in plain words; a tap on a line goes to that
     question (on a file, to its first thing still red) and shows every red mark from then on */
  const goTo = (qid) => {
    setTried(true);
    setTimeout(() => {
      const t = targets.find((x) => x.q === qid) || { q: qid };
      const el = spotOf(t);
      if (!el) return;
      setFocusQ(qid);
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'center' });
      /* a blank cell in the table: the cursor goes in it, ready to type */
      const box = el.tagName === 'INPUT' ? el : el.querySelector?.('input');
      if (box && /\|c:/.test(t.issue || '')) setTimeout(() => box.focus?.({ preventScroll: true }), 400);
      setTimeout(() => setFocusQ((f) => (f === qid ? null : f)), 2200);
    }, 60);
  };
  /* each question still stopping Submit: its number, its name, and what to do */
  const plain = (pr) => {
    const s = String(pr || '').replace(/^Please /, '').replace(/ to continue\.?$/, '.').trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const todo = questions
    .filter((q) => problems[q.id] && !/^Wait for the AI check/.test(problems[q.id]))
    .map((q) => ({ q: q.id, num: numberOf[q.id] != null ? numberOf[q.id] + 1 : null, label: String(q.label || 'A question').trim(), why: plain(problems[q.id]) }));
  const [allTodo, setAllTodo] = useState(false);
  const barRef = useRef(null);

  /* 1 Dec 2026 · SAVE FOR LATER: the answers are kept on this phone and the form closes (no "Leave this form?") —
     the page sees it as saved before it is asked to go back */
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  /* 1 Dec 2026 · Save for later goes on to the next one still to do (the page decides); none left → back, as before */
  const onLaterRef = useRef(onSavedForLater);
  onLaterRef.current = onSavedForLater;
  const saveForLater = () => {
    const now = JSON.stringify(answers);
    savedRef.current = now;
    onDraftRef.current?.(answers);
    setBaseline(now);
    touchedRef.current = false;
    onDirtyRef.current?.(false);
    setTimeout(() => {
      if (!onLaterRef.current?.(row)) onBackRef.current?.();
    }, 0);
  };
  /* why Submit is grey while a file is on its way (the rest is the list above Submit) */
  const whyNot = uploading ? 'Wait — a file is still uploading.' : aiBusy ? 'Wait — the AI is still checking the file.' : '';

  useEffect(() => {
    tidyFiles().catch(() => {});
  }, []);
  /* 29 Nov 2026 · on Submit, every file the AI checked from its temporary copy is sent to the ERP for real (from this
     phone); `read_of` tells the ERP whose check it is. The answers keep the real files, so a retry doesn't send them
     twice. */
  const sendKept = async (ans) => {
    const sent = [];
    const one = (qid) => async (f) => {
      if (!f || !f.job || !f.url) return f;
      const key = fileKey(row.response, qid, f.url);
      const file = (await keptFile(key)) || (await keptFile(f.url));
      if (!file) throw new Error(`Pick “${f.name}” again — this phone no longer has it. Remove it and attach it again.`);
      const up = await api.uploadFile(file);
      sent.push(key);
      const out = { ...f, url: up.file_url, name: up.file_name || f.name, size: up.file_size ?? f.size, read_of: f.url };
      delete out.job;
      delete out.reading;
      return out;
    };
    const files = async (v, qid) => (Array.isArray(v) ? Promise.all(v.map(one(qid))) : v);
    const next = { ...ans };
    for (const q of questions) {
      const v = ans[q.id];
      if (q.type === 'file_upload') next[q.id] = await files(v, q.id);
      else if (q.type === 'repeat' && (q.fields ?? []).some((k) => k.type === 'file_upload')) {
        const lv = repeatList(q, v);
        if (!Array.isArray(lv)) continue;
        const rows = [];
        for (const r of lv) {
          if (!r || typeof r !== 'object') {
            rows.push(r);
            continue;
          }
          const nr = { ...r };
          for (const k of q.fields ?? []) if (k.type === 'file_upload') nr[k.id] = await files(r[k.id], `${q.id}.${k.id}`);
          rows.push(nr);
        }
        next[q.id] = rows;
      }
    }
    return { next, sent };
  };

  const submit = async () => {
    /* the card's ✓ may come before the last change is drawn: the same checks as the button */
    setTried(true);
    setError(null);
    const first = questions.find((q) => problems[q.id]);
    if (first) {
      rootRef.current?.querySelector(`[data-question="${first.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setBusy('submit');
    try {
      const { next, sent } = await sendKept(live);
      if (sent.length) setAnswers(next);
      await api.submitResponse(row.response, toPayload(questions, next));
      sent.forEach((u) => dropFile(u).catch(() => {}));
      savedRef.current = JSON.stringify(next);
      onDraft(null);
      setBaseline(JSON.stringify(next));
      /* 26 Nov 2026: the page opens the next one still to do (returns true) — no "Submitted" page in between */
      const moved = onSubmitted?.(row);
      if (!moved) {
        setSent(true);
        rootRef.current?.scrollIntoView?.({ block: 'start' });
      }
    } catch (e) {
      setError(e?.message || 'Could not send. Try again.');
    } finally {
      setBusy(null);
    }
  };

  if (handle) handle.current = { submit };
  const readyNow = editable && !busy && !uploading && !aiBusy && nLeft === 0;
  /* 5 Dec 2026 · the whole form is one table of the rep's distributors / doctors: its cards' ✓ submits (the last one),
     so no Save for later / Submit under it — leaving asks to save for later */
  const boardOnly =
    editable &&
    answerable.length === 1 &&
    Boolean(answerable[0].table) &&
    (answerable[0].fields ?? []).some((k) => k.pick === 'distributor' || k.pick === 'doctor') &&
    Boolean(api?.getMySubjects) &&
    Boolean(survey.campaign);
  const quiet = noActions || boardOnly;
  const formCtx = boardOnly ? { submit, ready: readyNow, busy: Boolean(busy) || uploading > 0 || aiBusy > 0 } : null;
  /* 4 Dec 2026 · how many are answered, as they are typed (the card's ring) */
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    onReadyChange?.({ ready: readyNow, left: nLeft, busy: Boolean(busy) || uploading > 0 || aiBusy > 0, answered, total: answerable.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyNow, nLeft, busy, uploading, aiBusy, answered, answerable.length]);

  if (sent) {
    return (
      <div ref={rootRef} className="flex flex-col gap-3">
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-success-wash text-success" aria-hidden="true">
            <Icon name="check" size="var(--fs-24)" />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="text-16 font-semibold text-heading">Submitted</h2>
            <p className="text-12 text-ds-secondary">
              {row.subject ? `Your answers for ${row.subject.label} were sent.` : 'Your answers were sent.'} Thank you.
            </p>
          </div>
          <Button type="primary" size="lg" onClick={onBack}>
            Back to {shortName(survey.title)}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <AiLandCtx.Provider value={land}>
    <FormSubmitCtx.Provider value={formCtx}>
    <div ref={rootRef} className="flex flex-col gap-3" onPointerDownCapture={touch} onKeyDownCapture={touch} onChangeCapture={touch}>
      {/* 26 Nov 2026: the doctors / records strip and the progress are the survey's (SurveyScreen), above this form. */}
      {/* 28 Nov 2026 · opened from History's list (`inList`): its row already names the record, the date and the state */}
      {inList ? null : <SubjectCard subject={row.subject} me={me} state={row.state === 'todo' ? (row.returned ? 'returned' : draft ? 'draft' : 'new') : row.state} fields={(survey.studio?.card ?? []).map((f) => ({ k: f.k, l: f.l, v: row.values?.[f.k] ?? '' }))} added={Boolean(row.added)} />}
      <SurveyView survey={survey} row={row} />

      {/* the whole-form count — only when the questions have no sections (each section has its own); 28 Nov 2026: one
         slim line, without the survey's name again (the top bar has it) */}


      {editable && row.returned ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-warning-wash px-3 py-2.5 text-12 text-warning-text">
          <Icon name="replay" size="sm" className="mt-px shrink-0" />
          <span>
            <b className="font-semibold">Returned{row.returned.by_name ? ` by ${row.returned.by_name}${row.returned.by_role ? ` (${row.returned.by_role})` : ''}` : row.returned.by_role ? ` by ${row.returned.by_role}` : ''}</b>
            {row.returned.note ? ` — “${row.returned.note}” ` : '. '}Fix it and send it again.
          </span>
        </p>
      ) : null}
      {row.state === 'done' && row.approval ? (
        <div className="flex flex-col gap-1.5">
          <p role="note" className={`flex items-start gap-2 rounded-lg px-3 py-2 text-12 ${row.approval.status === 'Approved' ? 'bg-success-wash text-success' : row.approval.status === 'Rejected' ? 'bg-danger-wash text-danger-text' : 'bg-sunken text-ds-secondary'}`}>
            <Icon name={row.approval.status === 'Approved' ? 'verified' : row.approval.status === 'Rejected' ? 'times-circle' : 'clock'} size="sm" className="mt-px shrink-0" />
            <span>
              {row.approval.status === 'Approved'
                ? `Approved${row.approval.auto ? ' by the AI (Clear)' : row.approval.by_name ? ` by ${row.approval.by_name}` : ''}.`
                : row.approval.status === 'Rejected'
                  ? `Rejected${row.approval.by_name ? ` by ${row.approval.by_name}` : ''}${row.approval.note ? ` — “${row.approval.note}”` : ''}. It doesn’t count.`
                  : 'Waiting for approval.'}
            </span>
          </p>
          {/* 1 Dec 2026 · what an approver corrected */}
          {/* the changes that sit under their own question show there; any other one (a question no longer in the form) here */}
          {editsLeft.length ? (
            <p role="note" className="flex flex-col gap-0.5 rounded-lg bg-warning-wash px-3 py-2 text-12 text-warning-text">
              <b className="font-semibold">Changed by your approver</b>
              {editsLeft.map((e, i) => (
                <span key={i}>
                  {e.label || 'An answer'}: {Array.isArray(e.before) ? e.before.join(', ') : String(e.before ?? '—')} → {Array.isArray(e.after) ? e.after.join(', ') : String(e.after ?? '—')}
                </span>
              ))}
            </p>
          ) : null}
        </div>
      ) : null}
      {row.state === 'done' && !inList ? (
        <p role="note" className="flex items-center gap-2 rounded-lg bg-success-wash px-3 py-2 text-12 text-success">
          <Icon name="check-circle" size="sm" className="shrink-0" />
          Submitted{row.submitted_on ? ` on ${shortDate(row.submitted_on)}` : ''} — these are the answers you sent.
        </p>
      ) : null}
      {row.state === 'missed' ? (
        <p role="note" className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-2 text-12 text-ds-secondary">
          <Icon name="lock" size="sm" className="shrink-0" />
          This survey closed{row.closed_on ? ` on ${shortDate(row.closed_on)}` : ''} before it was sent. It can’t be answered now.
        </p>
      ) : null}

      {questions.map((q) => (
        <div key={q.id} className="contents">
          {sections[q.id] && Object.keys(sections).length > 1 ? <SectionHead title={sections[q.id].title} done={sections[q.id].ids.filter((id) => isAnswered(questions.find((x) => x.id === id), answers[id])).length} total={sections[q.id].ids.length} /> : null}
        <QuestionCard
          q={q.table ? { ...q, campaign: survey.campaign } /* a table of distributors lists this survey's rep's */ : q}
          index={numberOf[q.id] ?? 0}
          value={live[q.id]}
          readOnly={!editable}
          flat={inList}
          edit={!editable ? editOf[q.id] || null : null}
          hideTitle={inList && answerable.length === 1 && String(q.label || '').trim().toLowerCase() === String(survey.title || '').trim().toLowerCase()}
          disabled={Boolean(busy)}
          error={tried ? problems[q.id] : null}
          highlight={focusQ === q.id}
          onUpload={upload}
          api={api}
          response={row.response}
          answers={answers}
          onChange={(v) => setQ(q.id, v)}
        />
        </div>
      ))}

      {/* 28 Nov 2026 · the end of the form: Submit alone and centred when nothing is left; Take action (n) beside it
          while something needs the rep. Submit is grey until then. */}
      {editable && !(quiet && !error && (boardOnly || !(!whyNot && todo.length))) ? (
        <div className="pt-1" ref={barRef}>
            <Card className="flex flex-col gap-2" role="region" aria-label="Send this survey">
              {error ? (
                <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-wash px-3 py-2 text-11 text-danger-text">
                  <Icon name="exclamation-circle" size="sm" className="mt-px shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}
              {/* 1 Dec 2026 · why Submit is grey: each question still left, in plain words — a tap goes there */}
              {!whyNot && todo.length && !boardOnly ? (
                /* one short line per thing left: the question, then what to do; the whole line goes there */
                <div className="flex flex-col rounded-md bg-danger-wash px-2.5 py-1.5">
                  <p className="text-11 font-semibold text-danger-text">To submit, finish {todo.length === 1 ? 'this' : `these ${todo.length}`}:</p>
                  <ul className="flex flex-col">
                    {(allTodo ? todo : todo.slice(0, 3)).map((t) => (
                      <li key={t.q}>
                        <button type="button" onClick={() => goTo(t.q)} className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded px-1 py-1 text-left text-12 hover:bg-surface/60">
                          {t.num != null ? <span className="shrink-0 tabular-nums text-10 font-bold text-danger-text">{t.num}.</span> : null}
                          <span className="max-w-[45%] shrink-0 truncate font-semibold text-heading">{t.label}</span>
                          <span className="min-w-0 flex-1 truncate text-ds-secondary">{t.why}</span>
                          <Icon name="chevron-right" size="var(--fs-10)" className="shrink-0 text-brand-text" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {todo.length > 3 && !allTodo ? (
                    <button type="button" onClick={() => setAllTodo(true)} className="self-start py-0.5 text-11 font-semibold text-brand-text">
                      Show {todo.length - 3} more
                    </button>
                  ) : null}
                </div>
              ) : null}
              {quiet ? null : (
              <div className="grid grid-cols-2 gap-2">
                <Button type="default" size="lg" block disabled={Boolean(busy)} onClick={saveForLater}>
                  Save for later
                </Button>
                <Button type="primary" size="lg" block loading={busy === 'submit'} disabled={Boolean(busy) || uploading > 0 || aiBusy > 0 || nLeft > 0} onClick={submit}>
                  Submit
                </Button>
              </div>
              )}
              {!quiet && (whyNot || !todo.length) ? (
                <p className={cx('flex items-center justify-center gap-1.5 text-center text-11', whyNot ? 'text-ds-secondary' : 'text-ds-muted')}>
                  {whyNot ? <Icon name="info-circle" size="var(--fs-11)" className="shrink-0" /> : null}
                  <span>{whyNot || 'Ready to send. You can’t change it after.'}</span>
                </p>
              ) : null}
            </Card>
        </div>
      ) : null}
    </div>
    </FormSubmitCtx.Provider>
    </AiLandCtx.Provider>
  );
}
