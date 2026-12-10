/* The approval layout's vocabulary — the words and keys every part shares.

   An ITEM is one thing waiting for a decision. The layout knows nothing about
   what it is (a bill, a survey answer, a leave request): a team maps its own
   records into this shape and passes them in.

     {
       id,                       unique
       title, subtitle,          the row's two lines
       tag,                      a short label before the title (optional)
       amount,                   a number shown on the right (optional)
       note: { tone, text },     one line under the row: tone 'danger' flags it,
                                 'success' clears it (optional)
       person: { id, name },     who raised it
       team:   { id, name },     their team
       type:   { id, name },     what kind of item it is (optional)
       day,                      'YYYY-MM-DD', the day it was raised
       level,                    index into `levels`: the level it waits at
       finalLevel,               the level whose Approve makes it final
                                 (optional; default the last level)
       state,                    'pending' | 'approved' | 'rejected'
       reason,                   why it was rejected (set by the layout)
     }

   A LEVEL is one step of the chain: { key: 'RBM', name: 'Regional manager' }.
   A VIEWER is who is looking: { name, role, level }. */

export const STATUS = {
  NEED: 'need', // waiting at the viewer's level
  CHAIN: 'chain', // still with a level below the viewer
  ABOVE: 'above', // past the viewer, waiting higher up
  DONE: 'done', // approved
  BAD: 'bad', // rejected
};

export const CHIP_LABELS = {
  all: 'All',
  need: 'Need you',
  chain: 'In chain',
  flag: 'AI flagged',
  done: 'Approved',
  bad: 'Rejected',
};

export const DEFAULT_CHIPS = ['all', 'need', 'chain', 'flag', 'done', 'bad'];

/* What the circles can be grouped by, and what a group card can be split by. */
export const GROUP_BY = ['team', 'person', 'day'];
export const SUB_BY = ['type', 'team', 'person', 'day'];

export const GROUP_LABELS = { team: 'Team', person: 'Person', day: 'Day', type: 'Type' };
export const ALL_LABELS = { team: 'All teams', person: 'All people', day: 'All days' };
export const GROUP_ICONS = { team: 'users', person: 'user', day: 'calendar' };

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* 'Mon 26 Oct' from '2026-10-26' — read as a calendar date, never through the
   local clock, so it is the same day in every time zone. */
export function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  if (!m) return String(iso ?? '');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${DAY_NAMES[d.getUTCDay()]} ${+m[3]} ${MONTH_NAMES[+m[2] - 1]}`;
}

export function dayNumber(iso) {
  const m = /^\d{4}-\d{2}-(\d{2})/.exec(String(iso ?? ''));
  return m ? String(+m[1]) : '';
}

export function formatAmount(n) {
  if (n == null || !Number.isFinite(Number(n))) return '';
  return `₹${Math.round(Number(n)).toLocaleString('en-IN')}`;
}

/* Fill the gaps in a passed-in item so every part can read it without
   guarding: missing ids, a missing type, a state. */
export function normalizeItem(raw) {
  const it = raw ?? {};
  const person = it.person ?? { id: 'unknown', name: 'Unknown' };
  return {
    ...it,
    id: it.id,
    title: String(it.title ?? ''),
    subtitle: it.subtitle ?? '',
    person: { id: String(person.id ?? person.name), name: String(person.name ?? person.id) },
    team: it.team ? { id: String(it.team.id ?? it.team.name), name: String(it.team.name ?? it.team.id) } : { id: 'none', name: 'No team' },
    type: it.type ? { ...it.type, id: String(it.type.id ?? it.type.name), name: String(it.type.name ?? it.type.id) } : { id: 'other', name: 'Other' },
    day: String(it.day ?? ''),
    level: Number.isFinite(Number(it.level)) ? Number(it.level) : 0,
    state: it.state === 'approved' || it.state === 'rejected' ? it.state : 'pending',
    note: it.note && it.note.text ? it.note : null,
  };
}
