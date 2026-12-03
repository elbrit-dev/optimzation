'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Icon, cx } from '@/design-system';
import RingNav from '@/app/ring-nav/components/RingNav';
import { useUnsavedGuard } from '@/app/secondary-entry/components/useUnsavedGuard';
import { createSurveyApi } from '../api';
import { surveysFromMyList, rowState } from '../data/shape';
import { nextToDo, rowsOfTab } from './RecordTabs';
import { SURVEY_TILE_PREFIX, surveyTiles, withSurveyTiles } from '../data/tiles';
import { DEFAULT_REFRESH_MS, useErpTiles } from '@/app/ring-nav/data/useErpTiles';
import { SurveyScreen } from './SurveyScreen';
import { RxScreen } from './RxScreen';
import { DiscardChangesSheet, PageHeader, readDrafts, scroller, writeDrafts } from './parts';
import { SubjectForm } from './SubjectForm';
import { ApprovalQueue, approveTile, useApprovals } from './ApprovalQueue';

/* A survey page scrolls INSIDE the Elbrit frame (under its header, beside its menu) — not the whole browser page,
   which pushed the list of doctors out below the site. Where the frame has no set height it is as before. */
const INSIDE_FRAME = 'h-full min-h-0 overflow-y-auto overscroll-contain';

/* Surveys in the Elbrit app — the rep side of the ERP's Survey system
 * (SURVEYS_CONTEXT.md; Survey Center stays on the ERP).
 *
 *   home      the home strip (Ring Nav) with ONE CIRCLE PER SURVEY sent to
 *             the person, right after the entry tiles (data/tiles.js), and
 *             the home page below it (`homeContent`). No survey, no circle.
 *   survey    a circle opens THAT survey as its OWN PAGE (SurveyScreen):
 *             no strip, a top bar with Back and the title — as every task
 *             page (Secondary Entry's header). Back returns home, scrolled
 *             to where it was, the strip as it was left.
 *   form      a row opens its form (SubjectForm), "S2 › D1", also its own
 *             page; Back returns to the survey.
 * Every way out of a form with unsaved answers asks first — the Back arrow,
 * the phone's back, a link (Secondary's useUnsavedGuard). Like the other
 * task pages, the pages add no history entries of their own: in the app the
 * survey is its own route, /survey/<campaign>, so the phone's back leaves
 * it as it leaves any page; here (the harness) it is drawn in place.
 *
 * DATA comes only through `api` (../api.js) — the ERP's shapes, mocked or
 * real; by default the real ERP as the signed-in person (`gqlToken`, on the
 * /tokens row `gqlEnvironment` names). survey_my_list is asked on mount
 * (for the circles), whenever a survey is opened (§4: "call it whenever the
 * surveys screen opens"), after anything is added or sent, when the app
 * comes back to the foreground (at most once a minute) and every
 * `refreshEvery` ms (5 minutes) — Ring Nav's rhythm. A failed refresh keeps
 * what was on screen.
 *
 * DRAFTS live on this device, per user (the ERP has none — its own page
 * does the same), in localStorage when the browser allows it. */

export function SurveyHome({
  api: apiProp,
  source = 'erp',
  gqlEnvironment = 'ERP',
  gqlToken,
  refreshEvery = DEFAULT_REFRESH_MS,
  tiles,
  today: todayProp,
  hrefBase = '/survey',
  bottomGap = 'var(--space-12)',
  /* The home page under the strip — in the app, the home screen itself. */
  homeContent = null,
  /* Passed to the strip — Ring Nav's own props, same meaning. */
  stickyBar = true,
  inset = true,
  ariaLabel = 'Shortcuts',
  /* true (default): a survey circle opens the survey here, in place.
     false: the circle is an ordinary link, like every other tile — it goes
     to <hrefBase>/<campaign>, the page with SurveyPage on it. */
  openInPlace = true,
  className,
}) {
  const [tab, setTab] = useState('todo');
  /* 1 Dec 2026 · bumped to show the All list (Save for later on the last one) */
  const [allSignal, setAllSignal] = useState(0);
  const [notice, setNotice] = useState(null);
  const noticeTimer = useRef(null);
  const say = useCallback((text) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4000);
  }, []);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const api = useMemo(() => apiProp ?? createSurveyApi({ source, gqlEnvironment, gqlToken }), [apiProp, source, gqlEnvironment, gqlToken]);
  const rootRef = useRef(null);
  const [list, setList] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [view, setView] = useState({ campaign: null, response: null });
  const [drafts, setDrafts] = useState({});
  const [dirty, setDirty] = useState(false);

  const lastLoad = useRef(0);
  const load = useCallback(async () => {
    lastLoad.current = Date.now();
    try {
      const res = await api.getMyList();
      setList(res);
      setLoadError(null);
      setDrafts(readDrafts(res.me?.user));
    } catch (e) {
      setLoadError(e?.message || 'Could not load your surveys.');
    } finally {
      setRetrying(false);
    }
  }, [api]);
  useEffect(() => {
    setList(null);
    setLoadError(null);
    setView({ campaign: null, response: null });
    load();
  }, [load]);

  /* Every refreshEvery, and back in the foreground (at most once a minute). */
  useEffect(() => {
    const every = Number(refreshEvery) > 0 ? Math.max(Number(refreshEvery), 10000) : DEFAULT_REFRESH_MS;
    const id = setInterval(load, every);
    const wake = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > 60000) load();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [load, refreshEvery]);

  const today = todayProp || list?.today || new Date().toISOString().slice(0, 10);
  const surveys = useMemo(() => (list ? surveysFromMyList(list) : []), [list]);
  const survey = surveys.find((s) => s.campaign === view.campaign) ?? null;
  /* 26 Nov 2026 · one page per survey (as SurveyPage): the tab's doctors as tags, the picked one's questions below */
  const rowsView = useMemo(() => (survey ? survey.rows.map((r) => ({ ...r, view: rowState(r, drafts) })) : []), [survey, drafts]);
  /* 28 Nov 2026 · a survey of one record (one distributor) has no History button: once it is sent, it opens as sent
     (it showed "Nothing left to do" and the answers could not be seen) */
  const tabNow = tab === 'todo' && rowsView.length === 1 && rowsView[0].view === 'done' ? 'done' : tab;
  const tabRows = useMemo(() => rowsOfTab(rowsView, tabNow), [rowsView, tabNow]);
  const pickedRow = tabRows.find((r) => r.response === view.response) ?? tabRows[0] ?? null;
  const row = pickedRow ? survey.rows.find((r) => r.response === pickedRow.response) ?? null : null;
  /* No `tiles` given (the app's page): the usual ERP tiles, loaded as Ring
     Nav loads them — the same hook, as the signed-in person. */
  const erpTiles = useErpTiles({ enabled: tiles == null && source === 'erp' && !apiProp, gqlEnvironment, gqlToken, today: todayProp, refreshEvery });
  const stripTiles = tiles ?? erpTiles.items;
  /* 26 Nov 2026 · approvers: a "To approve" circle (Survey Studio approvals) */
  const approvals = useApprovals(api);
  const approveItem = approveTile(approvals, { hrefBase });
  const ringItems = useMemo(
    () => withSurveyTiles(stripTiles, [...(list ? surveyTiles(list, today, { hrefBase }) : []), ...(approveItem ? [approveItem] : [])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stripTiles, list, today, hrefBase, approveItem?.count, approveItem?.caption],
  );
  const approving = view.campaign === 'approve';

  const setDraft = (response, answers) =>
    setDrafts((prev) => {
      const next = { ...prev };
      const val = typeof answers === 'function' ? answers(prev[response]) : answers; /* 29 Nov 2026: a change to the saved draft */
      if (val) next[response] = val;
      else delete next[response];
      writeDrafts(list?.me?.user, next);
      return next;
    });

  /* WHERE HOME WAS LEFT — the page's scroll and the strip's — so Back puts
     the person exactly there. A survey or form page starts at its top. */
  const homeAt = useRef(null);
  const leaveHome = () => {
    const sc = scroller(rootRef.current);
    homeAt.current = { top: sc?.scrollTop ?? 0, left: rootRef.current?.querySelector('nav')?.scrollLeft ?? 0 };
  };
  const go = useCallback((next) => {
    setView(next);
    const sc = scroller(rootRef.current);
    if (next.campaign && sc && rootRef.current) sc.scrollTop = Math.min(sc.scrollTop, rootRef.current.offsetTop);
  }, []);
  const toHome = useCallback(() => setView({ campaign: null, response: null }), []);
  const onHome = !view.campaign;
  useLayoutEffect(() => {
    if (!onHome || !homeAt.current) return;
    const at = homeAt.current;
    homeAt.current = null;
    const sc = scroller(rootRef.current);
    if (sc) sc.scrollTop = at.top;
    const strip = rootRef.current?.querySelector('nav');
    if (strip) strip.scrollLeft = at.left;
  }, [onHome]);
  const guard = useUnsavedGuard({ dirty: dirty && row != null, onBack: toHome });
  /* The open form's answers as they are now: "Leave this form?" → Save for
     later keeps them on this device, then leaves as Discard does. */
  const answersRef = useRef(null);
  const saveForLater = () => {
    if (row && answersRef.current) setDraft(row.response, answersRef.current);
    guard.confirm();
  };
  /* 28 Nov 2026 · Discard puts back what the form had when it was opened (the answers are kept as they go) */
  const openedRef = useRef({ key: null, val: null });
  useEffect(() => {
    if (row) openedRef.current = { key: row.response, val: drafts[row.response] ?? null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row?.response]);
  const discard = () => {
    if (row && openedRef.current.key === row.response) setDraft(row.response, openedRef.current.val);
    answersRef.current = null;
    guard.confirm();
  };
  /* moving to another doctor / tab with unsent answers: they are kept on this device */
  const keepUnsent = () => {
    if (row && dirty && answersRef.current) setDraft(row.response, answersRef.current);
    setDirty(false);
  };

  /* A survey's circle opens that survey, wherever the person is — or, with
     openInPlace off, is left to navigate to its own page like any tile. */
  const onTile = (id, href, event) => {
    if (!id.startsWith(SURVEY_TILE_PREFIX) || !openInPlace) return;
    event?.preventDefault();
    const campaign = decodeURIComponent(href.split('/').pop());
    guard.request(() => {
      if (!view.campaign) leaveHome();
      setTab('todo');
      go({ campaign, response: null });
      load();
    });
  };

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

  return (
    <section ref={rootRef} className={cx('@container/survey flex w-full scroll-mt-3 flex-col', survey || approving ? INSIDE_FRAME : '', className)}>
      {/* The strip is home's alone: a survey or form is its own page. */}
      {survey || approving ? null : <RingNav items={ringItems} onItemClick={onTile} stickyBar={stickyBar} inset={inset} ariaLabel={ariaLabel} />}

      {approving ? (
        <div className="flex w-full flex-col gap-3 px-4 pb-4 pt-3 @2xl/survey:gap-4">
          <PageHeader onBack={toHome} backLabel="Back to home" title="To approve" />
          <ApprovalQueue api={api} approvals={approvals} />
        </div>
      ) : survey && survey.rx ? (
        /* 3 Dec 2026 · a prescriptions survey: photos first, its words and progress pinned on top */
        <RxScreen survey={survey} api={api} today={today} user={list?.me?.user} onBack={toHome} onChanged={load} notice={notice} />
      ) : survey ? (
        <div className="flex w-full flex-col gap-3 px-4 pb-4 pt-3 @2xl/survey:gap-4">
          {/* 26 Nov 2026 · Survey Studio: "Survey › Dr name" when a doctor / record of several is open */}
          <PageHeader
            onBack={() => guard.request(toHome)}
            backLabel="Back to home"
            parent={row?.subject && survey.rows.length >= 2 ? survey.title : undefined}
            title={row?.subject && survey.rows.length >= 2 ? row.subject.label : survey.title}
          />
          <SurveyScreen
            survey={survey}
            today={today}
            drafts={drafts}
            api={api}
            tab={tabNow}
            notice={notice}
            onChanged={load}
            openResponse={row ? row.response : null}
            allSignal={allSignal}
            onTab={(k) => {
              if (k === tab) return;
              keepUnsent();
              setTab(k);
              go({ campaign: survey.campaign, response: null });
            }}
            onOpenRow={(response) => {
              if (row && response === row.response) return;
              keepUnsent();
              go({ campaign: survey.campaign, response });
            }}
            form={
              row ? (
                <SubjectForm
                  key={row.response}
                  survey={survey}
                  row={row}
                  me={list.me?.full_name}
                  draft={drafts[row.response] ?? null}
                  api={api}
                  bottomGap={bottomGap}
                  onBack={() => guard.request(toHome)}
                  onDraft={(answers) => setDraft(row.response, answers)}
                  onDirtyChange={setDirty}
                  onAnswersChange={(answers) => {
                    answersRef.current = answers;
                  }}
                  onSavedForLater={(saved) => {
                    /* 1 Dec 2026 · kept on this phone; on to the next one after it still to do (any survey). The last one:
                       this survey's All list, every card closed — never another survey, never home */
                    const next = nextToDo(rowsView, { except: saved.response, after: saved.response, wrap: false });
                    if (!next) {
                      setDirty(false);
                      say('Saved for later.');
                      setTab('todo');
                      setAllSignal((n) => n + 1);
                      return true;
                    }
                    setDirty(false);
                    say(`Saved for later. Next: ${next.subject?.label ?? 'the next one'}.`);
                    setTab('todo');
                    go({ campaign: survey.campaign, response: next.response });
                    return true;
                  }}
                  onSubmitted={(sent) => {
                    /* straight on to the next one still to do; none left → the Submitted list */
                    const next = nextToDo(rowsView, { except: sent.response, after: sent.response });
                    const who = sent.subject?.label;
                    load();
                    setDirty(false);
                    if (next) {
                      say(`${who ? `Sent for ${who}` : 'Sent'}. Next: ${next.subject?.label ?? 'the next one'}.`);
                      setTab('todo');
                      go({ campaign: survey.campaign, response: next.response });
                    } else {
                      say(`${who ? `Sent for ${who}. ` : ''}All submitted — thank you.`);
                      setTab('done');
                      go({ campaign: survey.campaign, response: sent.response });
                    }
                    return true;
                  }}
                />
              ) : null
            }
          />
        </div>
      ) : (
        <>
          {/* The circles could not be fetched: said once, at the top of home,
              with a way to try again — the rest of home is unaffected. */}
          {loadError && !list ? (
            <div className="px-4 pt-3">
              <div role="alert" className="flex items-start gap-3 rounded-xl bg-danger-wash px-3 py-3">
                <Icon name={offline ? 'wifi' : 'exclamation-triangle'} size="sm" className="mt-px shrink-0 text-danger-text" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-12 font-semibold text-danger-text">{offline ? 'You’re offline — surveys can’t load' : 'Couldn’t load your surveys'}</span>
                  <span className="text-11 text-ds-secondary">{offline ? 'Connect to the internet and try again.' : loadError}</span>
                </div>
                <Button
                  type="default"
                  size="sm"
                  loading={retrying}
                  onClick={() => {
                    setRetrying(true);
                    load();
                  }}
                >
                  Try again
                </Button>
              </div>
            </div>
          ) : null}
          {homeContent}
        </>
      )}

      <DiscardChangesSheet open={guard.confirmOpen} onCancel={guard.cancel} onConfirm={discard} onSave={saveForLater} />
    </section>
  );
}

export default SurveyHome;
