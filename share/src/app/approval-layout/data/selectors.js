import { STATUS, SUB_BY, dayLabel } from './shape';

/* Everything the layout shows is worked out here, from the items and who is
   looking. Pure functions: no React, no fetching — so they are tested alone. */

/* How an item looks to someone at `viewerLevel`. */
export function statusOf(item, viewerLevel) {
  if (item.state === 'approved') return STATUS.DONE;
  if (item.state === 'rejected') return STATUS.BAD;
  if (item.level === viewerLevel) return STATUS.NEED;
  if (item.level < viewerLevel) return STATUS.CHAIN;
  return STATUS.ABOVE;
}

export const isFlagged = (item) => item.note?.tone === 'danger';

export function keyOf(item, by) {
  if (by === 'person') return item.person.id;
  if (by === 'team') return item.team.id;
  if (by === 'day') return item.day;
  return item.type.id;
}

export function nameOf(item, by) {
  if (by === 'person') return item.person.name;
  if (by === 'team') return item.team.name;
  if (by === 'day') return dayLabel(item.day);
  return item.type.name;
}

/* The numbers every banner, chip, circle and card shows. */
export function countsOf(items, viewerLevel) {
  const c = { all: 0, need: 0, chain: 0, above: 0, done: 0, bad: 0, flag: 0, amount: 0, needAmount: 0 };
  for (const it of items) {
    const s = statusOf(it, viewerLevel);
    c.all += 1;
    c[s] += 1;
    if (isFlagged(it) && s === STATUS.NEED) c.flag += 1;
    const amt = Number(it.amount) || 0;
    c.amount += amt;
    if (s === STATUS.NEED) c.needAmount += amt;
  }
  return c;
}

export function matchesFilter(item, filter, viewerLevel) {
  if (!filter || filter === 'all') return true;
  if (filter === 'flag') return isFlagged(item) && statusOf(item, viewerLevel) === STATUS.NEED;
  return statusOf(item, viewerLevel) === filter;
}

/* Items in groups, the groups that need the viewer most first. Days are the
   exception: a calendar reads newest first. */
export function groupItems(items, by, viewerLevel) {
  const map = new Map();
  for (const it of items) {
    const k = keyOf(it, by);
    if (!map.has(k)) map.set(k, { id: k, name: nameOf(it, by), items: [] });
    map.get(k).items.push(it);
  }
  const groups = [...map.values()].map((g) => ({ ...g, counts: countsOf(g.items, viewerLevel) }));
  return groups.sort((a, b) => {
    if (by === 'day') return String(b.id).localeCompare(String(a.id));
    return b.counts.need - a.counts.need || b.counts.all - a.counts.all || a.name.localeCompare(b.name);
  });
}

/* What a group card can be split by: anything but what the circles group by. */
export function subOptions(groupBy, allowed = SUB_BY) {
  return allowed.filter((k) => k !== groupBy);
}

export function finalLevelOf(item, levels) {
  const last = Math.max(0, levels.length - 1);
  const f = Number(item.finalLevel);
  return Number.isFinite(f) ? Math.min(Math.max(0, f), last) : last;
}

/* An Approve at the item's level: final there, or on to the next level. */
export function approveItem(item, levels) {
  if (item.state !== 'pending') return item;
  if (item.level >= finalLevelOf(item, levels)) return { ...item, state: 'approved' };
  return { ...item, level: item.level + 1 };
}

export function rejectItem(item, reason) {
  return { ...item, state: 'rejected', reason: String(reason ?? '') };
}

/* The chain under an item, one step per level up to the final one:
   done (approved there), now (waiting there), bad (rejected there), wait. */
export function chainOf(item, levels, viewerLevel) {
  const final = finalLevelOf(item, levels);
  return levels.slice(0, final + 1).map((lv, i) => {
    let state = 'wait';
    if (item.state === 'approved') state = 'done';
    else if (item.state === 'rejected') state = i < item.level ? 'done' : i === item.level ? 'bad' : 'wait';
    else state = i < item.level ? 'done' : i === item.level ? 'now' : 'wait';
    return { key: lv.key, name: lv.name, state, you: i === viewerLevel, final: i === final };
  });
}
