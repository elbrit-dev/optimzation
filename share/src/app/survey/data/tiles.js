/* The survey circles on the home strip — ONE CIRCLE PER SURVEY sent to the
 * person (Ring Nav's tile contract: src/design-system/components/RingNav.jsx),
 * built from survey_my_list (SURVEYS_CONTEXT.md §4). Nobody gets a circle
 * for a survey they were not sent; no survey, no circle.
 *
 *   shown      up to and including the due date (`today` against due_date,
 *              as daysLeft counts it); from the day after, no circle,
 *              whatever its state. A closed survey (missed — closed before
 *              or on its due date) has none either. No due date: shown.
 *              The /survey/<campaign> page still opens by link.
 *
 *   label      the title's first words (shape.shortName); the full title is
 *              in ariaLabel
 *   badge      left to send: a Pre-tag survey's pending rows; a Self-tag one
 *              with nothing added yet counts as 1
 *   caption    the due date — green while on time, "Today" / "Late" in red
 *              when due today or overdue (the tile uppercases it); "Sent" in
 *              green once everything is sent; "Missed" in red for a closed one
 *   ring       the standard Elbrit colours (as the entry and approval
 *              circles): sent in green, left in red, the count in red; all
 *              green once everything is sent; red for a missed survey — no
 *              grey
 *   order      due today / overdue first, then the nearest due date; done
 *              and missed last
 *
 * LATER, ON THE ERP: elbrit_ring_nav.py (the "Elbrit Ring Nav" server
 * script, src/app/ring-nav/server/) should send these same tiles for the
 * caller, by these rules over their Survey Responses, in this order, each
 * linking /survey/<campaign>. Until then the app builds them here. */

import { daysLeft, distinctNames, shortDate, shortName, surveysFromMyList } from './shape';
import { rxSent } from './rx';

export const SURVEY_TILE_PREFIX = 'survey-';

/* 14 Dec 2026 (user) · a prescriptions survey with a target (rx.min): the circle counts the prescriptions sent
   against it, as the rep's dashboard does ("1 of 10 · 9 to go") — one sent is 1 green and 9 red, never "Sent".
   null when the survey has no target (or isn't one). */
function rxGoal(s) {
  let rx = s?.rx;
  if (typeof rx === 'string') {
    try {
      rx = JSON.parse(rx);
    } catch {
      rx = null;
    }
  }
  const min = Number(rx?.min) || 0;
  if (!rx || min <= 0 || s.state === 'missed') return null;
  return { min, sent: rxSent(s.rows).filter((x) => x.file).length };
}

/* The state the circle shows: a prescriptions survey short of its target is still to do. */
function stateOf(s) {
  const g = rxGoal(s);
  return g && g.sent < g.min ? 'todo' : s.state;
}

/* What a survey still owes: its pending rows, or 1 for an open Self-tag
   survey nobody has been added to yet; a prescriptions survey, what is left of its target. */
function owed(s) {
  const g = rxGoal(s);
  if (g) return Math.max(0, g.min - g.sent);
  if (s.state !== 'todo') return 0;
  return s.selfTag && s.total === 0 ? 1 : s.left;
}

/* Sort key: open work first, the most urgent soonest; then done; then missed. */
function rank(s, today) {
  const st = stateOf(s);
  const group = { todo: 0, done: 1, missed: 2 }[st] ?? 3;
  const days = daysLeft(today, s.due_date) ?? 9999;
  return [group, st === 'todo' && days <= 0 ? 0 : 1, days, s.title];
}
function byRank(today) {
  return (a, b) => {
    const x = rank(a, today);
    const y = rank(b, today);
    for (let i = 0; i < x.length; i += 1) {
      if (x[i] < y[i]) return -1;
      if (x[i] > y[i]) return 1;
    }
    return 0;
  };
}

export function surveyTile(s, today, { hrefBase = '/survey' } = {}) {
  const base = {
    id: `${SURVEY_TILE_PREFIX}${s.campaign}`,
    label: shortName(s.title),
    href: `${hrefBase}/${encodeURIComponent(s.campaign)}`,
    icon: s.kind === 'announcement' ? 'megaphone' : 'comments',
    statusIcon: 'pencil',
  };
  if (s.state === 'missed') {
    return {
      ...base,
      iconTone: 'danger',
      caption: 'Missed',
      captionTone: 'danger',
      statusTone: 'danger',
      segments: [{ key: 'missed', value: 1, tone: 'danger', label: 'Missed' }],
      ariaLabel: `${s.title}, missed — closed ${shortDate(s.due_date)}`,
    };
  }
  const left = owed(s);
  if (left === 0) {
    return {
      ...base,
      iconTone: 'success',
      caption: 'Sent',
      captionTone: 'success',
      statusIcon: 'check-square',
      statusTone: 'success',
      segments: [{ key: 'done', value: 1, tone: 'success', label: 'All sent' }],
      ariaLabel: `${s.title}, all sent`,
    };
  }
  const days = daysLeft(today, s.due_date);
  const late = days != null && days < 0;
  const dueToday = days === 0;
  const urgent = late || dueToday;
  const when = s.due_date ? (late ? 'overdue' : dueToday ? 'due today' : `due ${shortDate(s.due_date)}`) : null;
  const goal = rxGoal(s);
  return {
    ...base,
    caption: s.due_date ? (late ? 'Late' : dueToday ? 'Today' : shortDate(s.due_date)) : undefined,
    captionTone: urgent ? 'danger' : 'success',
    count: left,
    countTone: 'danger',
    segments: [
      { key: 'sent', value: goal ? goal.sent : s.done, tone: 'success', label: goal ? 'Sent' : 'Submitted' },
      { key: 'left', value: left, tone: 'danger', label: goal ? 'To go' : 'Left' },
    ],
    ariaLabel: [
      s.title,
      goal ? `${goal.sent} of ${goal.min} prescriptions sent` : s.selfTag && s.total === 0 ? 'nothing added yet' : `${left} left of ${s.total}`,
      when,
    ]
      .filter(Boolean)
      .join(', '),
  };
}

/* Has a circle today: not closed, and not past its due date. */
export function onStrip(s, today) {
  if (s.state === 'missed') return false;
  const days = daysLeft(today, s.due_date);
  return days == null || days >= 0;
}

/* survey_my_list → the circles, in order. Empty for someone with no survey. */
export function surveyTiles(list, today, options) {
  const shown = surveysFromMyList(list)
    .filter((s) => onStrip(s, today))
    .sort(byRank(today));
  const names = distinctNames(shown.map((s) => s.title)); // 26 Nov 2026: two circles never share a name
  return shown.map((s, i) => ({ ...surveyTile(s, today, options), label: names[i] }));
}

/* The strip with the survey circles in their place: right after the entry
   tiles (Secondary, Support, Expense — on screen without scrolling on a
   390px phone), before the approvals. Any generic "survey" tile goes. */
export function withSurveyTiles(tiles, surveyItems) {
  const list = (tiles ?? []).filter((t) => t.id !== 'survey');
  const lastEntry = list.reduce((at, t, i) => (/-entry$/.test(t.id) ? i : at), -1);
  return [...list.slice(0, lastEntry + 1), ...surveyItems, ...list.slice(lastEntry + 1)];
}

/* 9 Dec 2026 · THE TEAM VIEW's circle — for anyone with someone under them who was sent a live or closed survey
   (survey_team, action=surveys). It opens <hrefBase>/team. The standard Elbrit colours, as the survey circles, counted in
   REPS across those surveys: done in green, still to finish in red (and as the red count); the nearest due date as the
   caption (red when due today or late); all green, "Done", once every rep is done. */
export function teamTile(team, { hrefBase = '/survey', today } = {}) {
  const list = team?.surveys || [];
  if (!list.length) return null;
  const reps = list.reduce((t, s) => t + (s.reps || 0), 0);
  const done = list.reduce((t, s) => t + Math.min(s.done || 0, s.reps || 0), 0);
  const left = reps - done;
  /* 15 Dec 2026 · "your team" only when the reps are theirs (someone who runs a survey may have none of them) */
  const whose = list.every((s) => s.mine == null || s.mine >= (s.reps || 0)) ? 'Survey · your team' : 'Survey';
  const base = { id: `${SURVEY_TILE_PREFIX}team`, label: 'Survey', href: `${hrefBase}/team`, icon: 'users', statusIcon: 'chart-bar' };
  if (left <= 0) {
    return {
      ...base,
      iconTone: 'success',
      caption: 'Done',
      captionTone: 'success',
      statusTone: 'success',
      segments: [{ key: 'done', value: 1, tone: 'success', label: 'All done' }],
      ariaLabel: `${whose}: all ${reps} done`,
    };
  }
  const open = list.filter((s) => s.status === 'Active' && s.due_date).map((s) => s.due_date).sort();
  const due = open[0] || null;
  const days = due && today ? daysLeft(today, due) : null;
  const late = days != null && days < 0;
  const dueToday = days === 0;
  return {
    ...base,
    caption: due ? (late ? 'Late' : dueToday ? 'Today' : shortDate(due)) : undefined,
    captionTone: late || dueToday ? 'danger' : 'success',
    count: left,
    countTone: 'danger',
    segments: [
      { key: 'done', value: done, tone: 'success', label: 'Done' },
      { key: 'left', value: left, tone: 'danger', label: 'Still to finish' },
    ],
    ariaLabel: `${whose}: ${left} of ${reps} still to finish`,
  };
}
