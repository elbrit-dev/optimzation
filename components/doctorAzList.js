import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Kind, parse, print, visit } from "graphql";
import {
  FILTER_INPUT_TYPE,
  buildProbeQuery,
  deriveFilterFieldnames,
  idInClause,
  likeClause,
  noMatchClause,
  readProbeResult,
  readQueryShape,
  toFilterFieldname,
  valueInClause,
} from "@/app/datatable/utils/serverQueryOps";
import { queryRegistry } from "@/app/graphql-playground/services/queryRegistry";
import { cached, evictCachedPrefix, gql, makeConn } from "./features/support-report/data/erpClient";
import { readVerifiedCodes, reloadVerified } from "./doctorVerified";

/**
 * doctorAzList — the Doctor list in TRUE A to Z order, read straight from ERP
 * by DoctorList on a phone (the list engine's own rows are not used there).
 *
 * WHY: ERP orders by the whole lead_name, and how a name starts decides where
 * it lands. Of 33,109 active doctors (2026-12-08): 31,096 "Dr X", 255 "Dr  X"
 * (two or more spaces), 44 "Dr. X", 16 "Dr.X", 1,698 with no "Dr". In
 * lead_name order those are five separate runs, each A to Z on its own. So
 * the list is read as FIVE streams, one per way of writing the name, each in
 * ERP's own lead_name order, and merged by the name after its prefix:
 *
 *   "Dr X"   LIKE "Dr %"  and NOT LIKE "Dr  %"    ordered by what follows "Dr "
 *   "Dr  X"  LIKE "Dr  %"                         ... what follows "Dr  "
 *   "Dr. X"  LIKE "Dr. %"                         ... what follows "Dr. "
 *   "Dr.X"   LIKE "Dr.%"  and NOT LIKE "Dr. %"    ... what follows "Dr."
 *   no "Dr"  NOT LIKE "Dr %" and NOT LIKE "Dr.%"  ... the name itself
 *
 * The merge compares those names the way ERP compares names (capitals and
 * accents ignored, spaces and punctuation before digits before letters), and
 * shows a doctor only once every other stream has loaded past that name (or
 * has nothing more), so rows never jump and letter headers never go back. A
 * stream with nothing more counts as past every name. A name's letter is the
 * first character of that name after its prefix, so "K. Naveen", "K S S
 * Bhatt" and "Dr K Harini" are all K. Only odd names (three spaces after
 * "Dr", a line break, a sign first) file under "#".
 *
 * "#" COMES LAST, like a phone's contacts, though ERP sorts most of those
 * names (a space, sign or digit first) before "A". So the five streams start
 * at "A" ("Dr A", "Dr  A", "Dr. A", "Dr.A", "A"), and once all of them have
 * nothing more, the same five are read again from the top, each keeping only
 * its names before "A" and stopping at its first name with a letter.
 *
 * PAGING, per stream: ERP refuses a page cursor (after) together with a filter
 * ("Filter must be a tuple or list"; checked 2026-12-08), and every stream
 * carries one. So the next page asks for names AFTER the last one loaded
 * (lead_name > last). A page that ends inside a group of doctors sharing the
 * exact same name ("Dr Priya" x 30) first loads that whole group by exact
 * name, so nothing is skipped or loaded twice. Duplicates are dropped by DR
 * code regardless.
 *
 * ERP'S BAD ANSWERS: ERP sometimes answers a request wrongly -- an error
 * ("Cannot return null for non-nullable field Lead.status"), a correct count
 * with no rows, or rows that belong to another request. The same request sent
 * again then works. So:
 *   - the doctor's status is not asked for (the cards never show it; the
 *     status = ACTIVE filter stays);
 *   - every answer is checked: as many rows as ERP's own count says, every
 *     name written the stream's way, the page past the last one;
 *   - a failed or wrong answer is asked again, twice at most. (Wrong only by
 *     those checks, and the same answer twice, is ERP's real answer: kept.)
 *   - no more than two requests are out at once, and each request has its own
 *     name, which ERP's answer must carry back: an answer under any other
 *     name belongs to another request and is asked again.
 *   - a stream that still fails is never taken as finished or empty: the
 *     first load shows "Couldn't load doctors / Try again"; a later page keeps
 *     the doctors shown and offers to try again.
 *
 * JUMPING to a letter that is not loaded restarts every stream at it
 * (lead_name >= "Dr K", "Dr  K", "Dr. K", "Dr.K", "K"): K is at the top, and
 * scrolling carries on into L, M ... Z, then "#". Jumping to "#" reads only
 * the "#" names.
 *
 * LETTER COUNTS come from ONE batched ERP request with the list's own filters,
 * split the same five ways: for each letter X, "Dr X%" + "Dr  X%" + "Dr. X%"
 * + "Dr.X%" + "X%" (for D, minus the names starting "Dr " or "Dr."). "#" is
 * the rest.
 *
 * FILTERS are the list's own, built the way the list engine builds them: the
 * base filter written into the Doctors query (status), the Filter / Sort
 * panel's picks and the chip (same clauses), and the search (same probes: one
 * field matched -> LIKE on it; several -> the matching ids, up to 500, all
 * loaded at once and counted here).
 *
 * Known: a name with a line break right after "Dr" (no space) is not a "Dr"
 * name to ERP's LIKE and files under D. It follows ERP's own order, so
 * nothing jumps.
 */

const PAGE = 20;
// Doctors sharing one exact name, read together when a page ends among them.
const TIE_MAX = 500;
// The list engine's own cap on a search matching several fields.
const MATCH_LIMIT = 500;
const SEARCH_DEBOUNCE_MS = 400;
const NAME = "lead_name";
// A request and up to two more when ERP's answer fails or is wrong.
const TRIES = 3;
const RETRY_WAIT_MS = 400;
// Requests out at once, from this list.
const IN_FLIGHT = 2;
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/* ------------------------------------------------------- name ordering */

/** A name as ERP compares it: capitals and accents ignored, trailing spaces too. */
export function erpFold(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+$/u, "");
}

// ERP's collation puts spaces, then punctuation, then digits, then letters.
const rankOf = (ch) => (/\s/u.test(ch) ? 0 : /\p{L}/u.test(ch) ? 3 : /\p{N}/u.test(ch) ? 2 : 1);

/** Compare two folded names in ERP's order. */
export function erpCompare(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    const rx = rankOf(x);
    const ry = rankOf(y);
    if (rx !== ry) return rx - ry;
    return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

/**
 * True for a folded key filed under "#" that ERP puts BEFORE the letters (a
 * space, sign or digit first, or nothing after the prefix). The list shows
 * those last, after Z, like a phone's contacts.
 */
const beforeLetters = (key) => erpCompare(key, "a") < 0;

/** The letter a folded key files under: A to Z, or "#". */
function letterOf(key) {
  const c = key.charAt(0);
  return c >= "a" && c <= "z" ? c.toUpperCase() : "#";
}

/* -------------------------------------------------------------- streams */

const like = (value) => ({ fieldname: NAME, operator: "LIKE", value });
const notLike = (value) => ({ fieldname: NAME, operator: "NOT_LIKE", value });

/**
 * The five ways a name is written. `test` is the same rule as `clauses`,
 * checked on each name ERP sends back (capitals ignored, as ERP's LIKE does).
 */
const STREAMS = [
  {
    id: "dr",
    prefix: "Dr ",
    clauses: [like("Dr %"), notLike("Dr  %")],
    test: (n) => /^dr /i.test(n) && !/^dr {2}/i.test(n),
  },
  {
    id: "dr2",
    prefix: "Dr  ",
    clauses: [like("Dr  %")],
    test: (n) => /^dr {2}/i.test(n),
  },
  {
    id: "drdot",
    prefix: "Dr. ",
    clauses: [like("Dr. %")],
    test: (n) => /^dr\. /i.test(n),
  },
  {
    id: "drdot0",
    prefix: "Dr.",
    clauses: [like("Dr.%"), notLike("Dr. %")],
    test: (n) => /^dr\./i.test(n) && !/^dr\. /i.test(n),
  },
  {
    id: "plain",
    prefix: "",
    clauses: [notLike("Dr %"), notLike("Dr.%")],
    test: (n) => !/^dr /i.test(n) && !/^dr\./i.test(n),
  },
].map((s) => ({
  ...s,
  keyOf: (name) => name.slice(s.prefix.length),
  from: (ch) => `${s.prefix}${ch}`,
}));

/** One row as the list keeps it. */
function entryOf(row, stream, i) {
  const name = String(row?.[NAME] ?? "");
  const key = erpFold(stream.keyOf(name));
  const code = row?.name != null && row.name !== "" ? String(row.name) : `${stream.id}-${i}-${name}`;
  return { row, code, key, letter: letterOf(key) };
}

/**
 * How far a stream has been read: the name after its prefix of the last
 * doctor ERP sent for it, folded. Null while nothing has been read yet. Kept
 * apart from the rows, so a page whose doctors were all shown already still
 * moves the stream on.
 */
function upToOf(stream, page) {
  return page.last != null ? erpFold(stream.keyOf(page.last)) : null;
}

/** The point every stream still loading has been read to, or "none" if one has not been read at all. */
function readTo(streams) {
  let limit = null;
  for (const s of streams) {
    if (s.done) continue;
    if (s.upTo == null) return { none: true, limit: null };
    if (limit == null || erpCompare(s.upTo, limit) < 0) limit = s.upTo;
  }
  return { none: false, limit };
}

/**
 * The rows that can be shown: every stream merged in ERP order, up to the
 * point every stream still loading has reached. A stream with nothing more
 * (finished, or empty from the start) never holds the others back.
 */
function visibleOf(streams) {
  const { none, limit } = readTo(streams);
  if (none) return [];
  const at = streams.map(() => 0);
  const out = [];
  for (;;) {
    let best = -1;
    for (let k = 0; k < streams.length; k += 1) {
      const e = streams[k].entries[at[k]];
      if (e && (best < 0 || erpCompare(e.key, streams[best].entries[at[best]].key) < 0)) best = k;
    }
    if (best < 0) break;
    const e = streams[best].entries[at[best]];
    if (limit != null && erpCompare(e.key, limit) > 0) break;
    at[best] += 1;
    out.push(e);
  }
  return out;
}

/**
 * Every row that can be shown, in the list's order: A to Z first (the letter
 * streams, read from "A"), then -- once they have nothing more -- the "#"
 * names ERP keeps before the letters (the "#" streams, read from the top).
 */
function visibleAll(s) {
  const letters = visibleOf(s.streams);
  return s.streams.every((x) => x.done) ? letters.concat(visibleOf(s.hash)) : letters;
}
const allDone = (s) => s.streams.every((x) => x.done) && s.hash.every((x) => x.done);

/** Counts per letter worked out from rows that are all loaded. */
function countLocally(entries) {
  const by = { "#": 0 };
  ALPHABET.forEach((ch) => {
    by[ch] = 0;
  });
  entries.forEach((e) => {
    by[e.letter] += 1;
  });
  return { total: entries.length, by };
}

/* ------------------------------------------------------------ ERP reads */

/**
 * The Doctors query as this list sends it: the doctor's status left out (the
 * cards never show it, and it is the field ERP sometimes fails on), ERP's own
 * count of the rows asked for (to check each answer), and a name of its own
 * for every request -- used for the rows too, so an answer that comes back
 * under any other name is known to belong to another request.
 */
function prepareRowsQuery(body, rootAlias, extra = []) {
  const trimmed = visit(parse(body), {
    Field(node, key, parent, path, ancestors) {
      // `extra` fields (the card's qualification) added to each doctor, once.
      if (node.name.value === "node" && node.selectionSet && extra.length) {
        const owners = ancestors.filter((a) => a && !Array.isArray(a) && a.kind === Kind.FIELD);
        const top = owners[0];
        if (owners.length === 2 && owners[1].name.value === "edges" && (top.alias?.value ?? top.name.value) === rootAlias) {
          const have = new Set(node.selectionSet.selections.filter((s) => s.kind === Kind.FIELD).map((s) => s.name.value));
          const add = extra.filter((f) => !have.has(f)).map((f) => ({ kind: Kind.FIELD, name: { kind: Kind.NAME, value: f } }));
          if (add.length) return { ...node, selectionSet: { ...node.selectionSet, selections: [...node.selectionSet.selections, ...add] } };
        }
        return undefined;
      }
      if (node.name.value !== "status" || node.selectionSet) return undefined;
      const owner = [...ancestors].reverse().find((a) => a && a.kind === Kind.FIELD);
      return owner?.name?.value === "node" ? null : undefined;
    },
  });
  const op = trimmed.definitions.find((d) => d.kind === Kind.OPERATION_DEFINITION);
  const isRoot = (sel) =>
    sel.kind === Kind.FIELD && (sel.alias?.value ?? sel.name.value) === rootAlias && Boolean(sel.selectionSet);
  if (!op.selectionSet.selections.some(isRoot)) throw new Error("The Doctors query has no list of doctors.");
  const named = (name) => {
    const selections = op.selectionSet.selections.map((sel) => {
      if (!isRoot(sel)) return sel;
      const counted = sel.selectionSet.selections.some(
        (x) => x.kind === Kind.FIELD && x.name.value === "totalCount" && !x.alias,
      );
      const inner = counted
        ? sel.selectionSet.selections
        : [{ kind: Kind.FIELD, name: { kind: Kind.NAME, value: "totalCount" } }, ...sel.selectionSet.selections];
      return { ...sel, alias: { kind: Kind.NAME, value: name }, selectionSet: { ...sel.selectionSet, selections: inner } };
    });
    return {
      ...trimmed,
      definitions: trimmed.definitions.map((d) =>
        d === op ? { ...op, name: { kind: Kind.NAME, value: name }, selectionSet: { ...op.selectionSet, selections } } : d,
      ),
    };
  };
  return (name) => print(named(name));
}

/**
 * Fields the list's cards need beyond the saved Doctors query: the doctor's
 * degree ("MS.ORTHO"). A Link field on the Lead, so its text is `__name`
 * (as the Doctor detail page reads it). Added in code, never to the saved
 * query; the map's reads do not take it.
 */
const LIST_EXTRA_FIELDS = ["custom_qualification__name"];
// Set once ERP refuses the field: every later read goes without it.
let extraRefused = false;
const refusesExtra = (e) => /qualification|cannot query field/i.test(String(e?.message ?? e));

/** The Doctors query, read once: its text and what the engine reads from it. */
const QUERIES = new Map();
function loadQuery(queryId) {
  if (!QUERIES.has(queryId)) {
    QUERIES.set(
      queryId,
      queryRegistry.loadQuery(queryId).then((doc) => {
        const shape = doc?.body ? readQueryShape(doc.body) : null;
        const usable =
          shape?.ok &&
          shape.filterVariable &&
          shape.sortFieldVariable &&
          shape.sortDirectionVariable &&
          shape.pagingVariable;
        if (!usable) throw new Error("The Doctors query cannot be read in name order.");
        return {
          doc,
          shape,
          // The list's reads ask for the card's qualification too; the plain
          // text is the fallback for an ERP that does not know the field.
          rowsText: prepareRowsQuery(doc.body, shape.rootAlias, LIST_EXTRA_FIELDS),
          rowsPlain: prepareRowsQuery(doc.body, shape.rootAlias),
        };
      }),
    );
    QUERIES.get(queryId).catch(() => QUERIES.delete(queryId));
  }
  return QUERIES.get(queryId);
}

// A request ERP has not answered in this long is given up (and asked again),
// so one lost answer cannot hold up every read after it.
const REQUEST_TIMEOUT_MS = 30000;

// At most IN_FLIGHT requests out at once; the rest wait their turn. A request
// still waiting when its list has moved on (a jump to another letter, a new
// search) is dropped, so the new list does not queue behind the old one.
let inFlight = 0;
const waiting = [];
function limited(run, alive) {
  return new Promise((resolve, reject) => {
    const start = () => {
      if (alive && !alive()) {
        reject(new Error("The list moved on"));
        const next = waiting.shift();
        if (next) next();
        return;
      }
      inFlight += 1;
      let timer = 0;
      const timeout = new Promise((_, fail) => {
        timer = setTimeout(() => fail(new Error("ERP did not answer in time")), REQUEST_TIMEOUT_MS);
      });
      Promise.race([Promise.resolve().then(run), timeout])
        .then(resolve, reject)
        .finally(() => {
          clearTimeout(timer);
          inFlight -= 1;
          const next = waiting.shift();
          if (next) next();
        });
    };
    if (inFlight < IN_FLIGHT) start();
    else waiting.push(start);
  });
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let requestNo = 0;

/** Rows of the Doctors query in name order, and ERP's count of all that match. */
async function readRows(ctx, stream, filter, first) {
  const { shape, rowsText, rowsPlain } = ctx.query;
  requestNo += 1;
  const name = `DoctorAz_${stream.id}_${requestNo}`;
  const ask = (text) =>
    limited(
      () =>
        gql(ctx.conn, text(name), {
          [shape.filterVariable]: filter,
          [shape.sortFieldVariable]: "LEAD_NAME",
          [shape.sortDirectionVariable]: "ASC",
          [shape.pagingVariable]: first,
        }),
      ctx.alive,
    );
  let data;
  if (extraRefused) {
    data = await ask(rowsPlain);
  } else {
    try {
      data = await ask(rowsText);
    } catch (e) {
      // An ERP without the qualification field: the cards go without it.
      if (!refusesExtra(e)) throw e;
      extraRefused = true;
      console.warn(`[DoctorList] Qualification left out: ${String(e?.message ?? e).slice(0, 200)}`);
      data = await ask(rowsPlain);
    }
  }
  // The rows come back under this request's own name, with ERP's count.
  const root = data?.[name];
  const total = Number(root?.totalCount);
  if (!root || root.totalCount == null || !Number.isFinite(total) || !Array.isArray(root.edges)) {
    throw new Error("ERP's answer was not for this request");
  }
  const rows = root.edges.map((e) => e?.node).filter(Boolean);
  return { rows, total };
}

/**
 * A read, checked and asked again when ERP's answer fails or is wrong.
 *   - always wrong: fewer or more rows than ERP's own count says;
 *   - wrong unless ERP says it twice: what `odd(rows)` finds (a name not
 *     written the stream's way, a page that does not move on). The same
 *     answer twice is taken as ERP's real answer, not a glitch.
 */
async function readChecked(ctx, stream, filter, first, odd) {
  let previous = null;
  let failure = null;
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_WAIT_MS * attempt);
    if (ctx.alive && !ctx.alive()) throw new Error("The list moved on");
    try {
      const got = await readRows(ctx, stream, filter, first);
      const expected = Math.min(first, got.total);
      if (got.rows.length !== expected) {
        throw new Error(`ERP sent ${got.rows.length} of ${expected} doctors`);
      }
      const problem = odd(got.rows);
      if (!problem) return got;
      const answer = got.rows.map((r) => r?.name).join(",");
      if (answer === previous) return got;
      previous = answer;
      failure = new Error(problem);
    } catch (e) {
      failure = e;
    }
  }
  throw failure;
}

/**
 * The next page of one stream. `after` is the last name loaded (the next page
 * starts past it); `from` is where a restarted stream begins.
 */
async function readPage(ctx, stream, { after, from, size }) {
  const own = [...ctx.filters, ...stream.clauses];
  const bound =
    after != null
      ? { fieldname: NAME, operator: "GT", value: after }
      : from
        ? { fieldname: NAME, operator: "GTE", value: from }
        : null;
  const odd = (rows) => {
    const stray = rows.find((r) => !stream.test(String(r?.[NAME] ?? "")));
    if (stray) return `ERP put ${stray.name} in the "${stream.prefix || "no Dr"}" names`;
    const last = rows[rows.length - 1];
    if (bound && last) {
      const c = erpCompare(erpFold(last[NAME]), erpFold(bound.value));
      if (bound.operator === "GT" ? c <= 0 : c < 0) return `ERP sent a "${stream.prefix || "no Dr"}" page that did not move on`;
    }
    return null;
  };
  const got = await readChecked(ctx, stream, bound ? [...own, bound] : own, size + 1, odd);
  let rows = got.rows.slice(0, size);
  const more = got.rows.length > size;
  let last = null;
  if (more) {
    last = String(rows[rows.length - 1]?.[NAME] ?? "");
    // The page stops inside a group of doctors with the same name: load the
    // whole group now, or the next page ("> name") would skip the rest of it.
    if (erpFold(got.rows[size]?.[NAME]) === erpFold(last)) {
      const same = (rs) =>
        rs.some((r) => erpFold(r?.[NAME]) !== erpFold(last) || !stream.test(String(r?.[NAME] ?? "")))
          ? `ERP sent other names for "${stream.prefix}..." doctors of one name`
          : null;
      const group = await readChecked(ctx, stream, [...own, { fieldname: NAME, operator: "EQ", value: last }], TIE_MAX, same);
      rows = rows.concat(group.rows);
    }
  }
  return { rows, last, done: !more };
}

/**
 * ERP's counts per letter for these filters, in one request, split like the streams.
 * `letters: false` (no A–Z bar and no letter headers on screen): only the total,
 * one count instead of about 80 LIKE counts over the Lead table (17 Dec 2026).
 * Then `by` is null; nothing reads it while the letters are off.
 */
function readLetterCounts(ctx, letters = true) {
  const root = ctx.query.shape.rootField;
  const filters = ctx.filters;
  if (!letters) {
    return cached(ctx.conn, `doctor-total-count-1|${root}|${JSON.stringify(filters)}`, async () => {
      const head = `$f0: [${FILTER_INPUT_TYPE}]`;
      let failure = null;
      for (let attempt = 0; attempt < TRIES; attempt += 1) {
        if (attempt > 0) await sleep(RETRY_WAIT_MS * attempt);
        try {
          const data = await limited(() => gql(ctx.conn, `query DoctorTotalCount(${head}) {\n  all: ${root}(first: 1, filter: $f0) { totalCount }\n}`, { f0: filters }));
          const total = Number(data?.all?.totalCount);
          if (!Number.isFinite(total) || total < 0) throw new Error("ERP sent no count for all");
          return { total, by: null };
        } catch (e) {
          failure = e;
        }
      }
      throw failure;
    });
  }
  return cached(ctx.conn, `doctor-letter-counts-5|${root}|${JSON.stringify(filters)}`, async () => {
    const asks = [
      { alias: "all", filter: filters },
      { alias: "drSpace", filter: [...filters, like("Dr %")] },
      { alias: "drDot", filter: [...filters, like("Dr.%")] },
    ];
    STREAMS.forEach((s, k) => {
      ALPHABET.forEach((ch) => {
        asks.push({ alias: `s${k}${ch}`, filter: [...filters, like(`${s.prefix}${ch}%`)] });
      });
    });
    const head = asks.map((_, i) => `$f${i}: [${FILTER_INPUT_TYPE}]`).join(", ");
    const body = asks.map((a, i) => `  ${a.alias}: ${root}(first: 1, filter: $f${i}) { totalCount }`).join("\n");
    const variables = Object.fromEntries(asks.map((a, i) => [`f${i}`, a.filter]));
    let failure = null;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      if (attempt > 0) await sleep(RETRY_WAIT_MS * attempt);
      try {
        const data = await limited(() => gql(ctx.conn, `query DoctorLetterCounts(${head}) {\n${body}\n}`, variables));
        const n = (alias) => {
          const v = Number(data?.[alias]?.totalCount);
          if (!Number.isFinite(v) || v < 0) throw new Error(`ERP sent no count for ${alias}`);
          return v;
        };
        const by = {};
        let sum = 0;
        ALPHABET.forEach((ch) => {
          let c = 0;
          STREAMS.forEach((s, k) => {
            c += n(`s${k}${ch}`);
          });
          // "D%" with no "Dr" in front also holds every "Dr " and "Dr." name:
          // those are counted under the letter after their prefix.
          if (ch === "D") c -= n("drSpace") + n("drDot");
          if (c < 0) throw new Error("ERP's letter counts do not add up");
          by[ch] = c;
          sum += c;
        });
        const total = n("all");
        if (sum > total) throw new Error("ERP's letter counts do not add up");
        by["#"] = total - sum;
        return { total, by };
      } catch (e) {
        failure = e;
      }
    }
    throw failure;
  });
}

/**
 * The search, the way the list engine does it: try the term on each search
 * field (an id-only LIKE each); one field matched -> filter on that field;
 * several -> the matching ids (up to 500); none -> nothing.
 */
async function resolveSearch(ctx, term, fields) {
  if (!term) return { clauses: [], ids: false };
  if (fields.length === 0) return { clauses: [noMatchClause()], ids: false };
  const root = ctx.query.shape.rootField;
  const probe = buildProbeQuery(root);
  const base = ctx.query.shape.baseFilter ?? [];
  const once = async (field) =>
    readProbeResult(
      { data: await limited(() => gql(ctx.conn, probe, { filter: [...base, likeClause(field, term)], first: MATCH_LIMIT })) },
      root,
    );
  const results = await Promise.all(
    fields.map(async (field) => {
      try {
        let r = await once(field);
        // ERP sometimes sends a count with no rows; ask once more before believing it.
        if (r.totalCount > 0 && r.ids.length === 0) r = await once(field);
        return { field, ...r };
      } catch {
        return { field, totalCount: 0, ids: [], failed: true };
      }
    }),
  );
  // Every field failed: like the engine, the list is shown unsearched.
  if (results.every((r) => r.failed)) return { clauses: [], ids: false };
  const hits = results.filter((r) => !r.failed && r.totalCount > 0);
  if (hits.length === 0) return { clauses: [noMatchClause()], ids: false };
  if (hits.length === 1) return { clauses: [likeClause(hits[0].field, term)], ids: false };
  const union = [];
  const seen = new Set();
  hits.forEach((h) =>
    h.ids.forEach((id) => {
      if (union.length < MATCH_LIMIT && !seen.has(id)) {
        seen.add(id);
        union.push(id);
      }
    }),
  );
  if (union.length === 0) {
    const widest = hits.reduce((x, y) => (y.totalCount > x.totalCount ? y : x));
    return { clauses: [likeClause(widest.field, term)], ids: false };
  }
  return { clauses: [idInClause(union)], ids: true };
}

/**
 * The search, asked once per term for a few minutes: the list and the map
 * both need it, and switching between them should not search ERP again.
 * (The search ignores the chip and panel: it runs on the query's own base
 * filter, so that, the term and the fields are the whole key.)
 */
function searchOnce(ctx, term, fields) {
  if (!term) return resolveSearch(ctx, term, fields);
  const base = ctx.query.shape.baseFilter ?? [];
  const key = `doctor-search-1|${ctx.query.shape.rootField}|${JSON.stringify(base)}|${term}|${JSON.stringify(fields)}`;
  return cached(ctx.conn, key, () => resolveSearch(ctx, term, fields));
}

/* --------------------------------------------------------------- map */

/** The most doctors the map loads at once. */
export const MAP_LIMIT = 1000;
// ERP keeps 0 for "no location"; every place in India has a latitude above 0.
// (GT is an operator the app already uses with ERP; NEQ is not known to work.)
const HAS_LOCATION = Object.freeze({ fieldname: "custom_latitude", operator: "GT", value: "0" });
// What the map and the popup it opens read from a doctor: code, name,
// speciality, category, city, HQ (with the HQ rows the popup falls back on)
// and the location. Field props a page sets are added to these.
const MAP_FIELDS = [
  "name",
  "lead_name",
  "first_name",
  "city",
  "territory",
  "territory__name",
  "custom_hq",
  "custom_hq__name",
  "custom_specialty",
  "custom_specialty__name",
  "custom_speciality",
  "custom_category",
  "custom_category__name",
  "custom_role_profile",
  "custom_latitude",
  "custom_longitude",
];
const MUST_HAVE = ["name", "custom_latitude", "custom_longitude"];

/** The field names to keep, from MAP_FIELDS and the page's field props. */
function mapKeepOf(fields) {
  const keep = new Set(MAP_FIELDS);
  Object.values(fields ?? {}).forEach((f) => {
    const text = String(f ?? "").trim();
    if (!text) return;
    keep.add(text);
    keep.add(text.split(/__|\./)[0]);
  });
  return [...keep].sort();
}

/**
 * The Doctors query cut down for the map: the same list, filter and order,
 * but each doctor with only the fields in `keep` (the location added if the
 * query lacks it). Fragments are left as written.
 */
function prepareMapQuery(body, rootAlias, keep) {
  const wanted = new Set(keep);
  const trimmed = visit(parse(body), {
    Field(node, key, parent, path, ancestors) {
      if (node.name.value !== "node" || !node.selectionSet) return undefined;
      const owners = ancestors.filter((a) => a && !Array.isArray(a) && a.kind === Kind.FIELD);
      const top = owners[0];
      if (owners.length !== 2 || owners[1].name.value !== "edges" || (top.alias?.value ?? top.name.value) !== rootAlias) {
        return undefined;
      }
      const selections = node.selectionSet.selections.filter((s) => s.kind !== Kind.FIELD || wanted.has(s.name.value));
      const have = new Set(selections.filter((s) => s.kind === Kind.FIELD).map((s) => s.name.value));
      MUST_HAVE.forEach((f) => {
        if (!have.has(f)) selections.push({ kind: Kind.FIELD, name: { kind: Kind.NAME, value: f } });
      });
      return { ...node, selectionSet: { ...node.selectionSet, selections } };
    },
  });
  return prepareRowsQuery(print(trimmed), rootAlias);
}

/** The map's doctors: up to MAP_LIMIT with a location, in name order, and ERP's count of all of them. */
function readMapDoctors(ctx, filter, keep) {
  const { shape } = ctx.query;
  return cached(ctx.conn, `doctor-map-1|${shape.rootField}|${keep.join(",")}|${JSON.stringify(filter)}`, async () => {
    if (!ctx.query.mapText) ctx.query.mapText = new Map();
    const textKey = keep.join(",");
    if (!ctx.query.mapText.has(textKey)) ctx.query.mapText.set(textKey, prepareMapQuery(ctx.query.doc.body, shape.rootAlias, keep));
    const text = ctx.query.mapText.get(textKey);
    let failure = null;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      if (attempt > 0) await sleep(RETRY_WAIT_MS * attempt);
      try {
        requestNo += 1;
        const name = `DoctorMap_${requestNo}`;
        const data = await limited(() =>
          gql(ctx.conn, text(name), {
            [shape.filterVariable]: filter,
            [shape.sortFieldVariable]: "LEAD_NAME",
            [shape.sortDirectionVariable]: "ASC",
            [shape.pagingVariable]: MAP_LIMIT,
          }),
        );
        const root = data?.[name];
        const total = Number(root?.totalCount);
        if (!root || root.totalCount == null || !Number.isFinite(total) || !Array.isArray(root.edges)) {
          throw new Error("ERP's answer was not for the map");
        }
        const rows = root.edges.map((e) => e?.node).filter(Boolean);
        // ERP sometimes sends a count with fewer (or no) rows: ask again.
        if (rows.length !== Math.min(MAP_LIMIT, total)) throw new Error(`ERP sent ${rows.length} of ${Math.min(MAP_LIMIT, total)} map doctors`);
        return { rows, total };
      } catch (e) {
        failure = e;
      }
    }
    throw failure;
  });
}

const MAP_OFF = Object.freeze({ key: "", status: "off", rows: Object.freeze([]), total: 0 });

/**
 * The doctors for the Map view, read straight from ERP with the list's own
 * search, chip and Filter / Sort choices (and `extra`, a tile tapped on):
 * only doctors with a location, only the fields the map needs, at most
 * MAP_LIMIT. Returns
 *   status  "off" | "loading" | "ready" | "error"
 *   rows    the doctors (ERP Lead rows), in name order
 *   total   ERP's count of every doctor with a location for these choices
 *   retry()
 * `fields` are the page's field props (name, code, speciality ...), so the
 * rows carry the fields the popup reads.
 */
export function useMapDoctors({ enabled, erpUrl, authToken, queryId, filterValues, term, searchFields, extra, fields, more, located = true }) {
  const version = useDoctorDataVersion();
  const settledTerm = useSettled(String(term ?? "").trim(), SEARCH_DEBOUNCE_MS);
  // `more`: clauses that narrow everything (the side panel's To plan /
  // Planned / Visited), on top of the panel's own filters.
  const panel = useMemo(() => [...panelClauses(filterValues), ...(Array.isArray(more) ? more : [])], [filterValues, more]);
  const extraList = Array.isArray(extra) ? extra : EMPTY_CLAUSES;
  const keepKey = mapKeepOf(fields).join(",");
  const key = enabled
    ? [erpUrl, authToken, queryId, JSON.stringify(panel), settledTerm, JSON.stringify(Array.isArray(searchFields) ? searchFields : null), JSON.stringify(extraList), keepKey, located ? "L" : "A", version].join("|")
    : "";
  const [state, setState] = useState(MAP_OFF);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) return undefined;
    let dead = false;
    setState({ key, status: "loading", rows: [], total: 0 });
    (async () => {
      try {
        const conn = makeConn({ url: erpUrl, token: authToken });
        const query = await loadQuery(queryId);
        const flds =
          Array.isArray(searchFields) && searchFields.length
            ? searchFields
            : deriveFilterFieldnames(query.doc?.searchFields, query.shape.rootAlias).fields;
        const base = query.shape.baseFilter ?? [];
        const draft = { conn, query, filters: [...base, ...panel], alive: () => !dead };
        const search = await searchOnce(draft, settledTerm, flds);
        if (dead) return;
        // `located` off: every doctor, with a location or not (the Doctor
        // page's ranked list, doctorRanked.js), still up to MAP_LIMIT.
        const filter = [...draft.filters, ...search.clauses, ...extraList, ...(located ? [HAS_LOCATION] : [])];
        const got = await readMapDoctors(draft, filter, keepKey.split(","));
        if (dead) return;
        setState({ key, status: "ready", rows: got.rows, total: got.total });
      } catch (e) {
        if (dead) return;
        console.warn(`[DoctorList] Map: ${String(e?.message ?? e).slice(0, 300)}`);
        setState({ key, status: "error", rows: [], total: 0 });
      }
    })();
    return () => {
      dead = true;
    };
    // `panel`, `extraList`, `searchFields` and `fields` are keyed by their contents in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const shown = key && state.key === key ? state : key ? { ...MAP_OFF, status: "loading" } : MAP_OFF;
  return { status: shown.status, rows: shown.rows, total: shown.total, retry };
}

/* -------------------------------------------------------------- tiles */

/**
 * The Clinics tile and its "missing" filter (the user, 2026-12-16): a doctor
 * HAS a clinic when a Doctor / Clinic / Hospital Address with a map point
 * (custom_latitude) is linked to them -- the same rule as the cards and the
 * popup. It used to be the Lead's "Address Created" tick, which imports and
 * the old address script set without any geo code.
 *
 * ERP's GraphQL Address has no lat / long, so the doctors with a geo-tagged
 * clinic are read once over REST (few: every rep-saved clinic) and the list
 * is filtered by `name IN / NOT_IN` them.
 */
// Clinic and Hospital only (the user, 2026-12-16).
const GEO_TYPES = ["Clinic", "Hospital"];

/** Lead names with a geo-tagged clinic or hospital, read once per login. */
export function readGeoDoctors(conn) {
  return cached(conn, "doctor-geo-clinics-2", async () => {
    const fields = JSON.stringify(["`tabDynamic Link`.link_name as link_name"]);
    const filters = JSON.stringify([
      ["Dynamic Link", "link_doctype", "=", "Lead"],
      ["address_type", "in", GEO_TYPES],
      ["custom_latitude", "is", "set"],
      ["disabled", "=", 0],
    ]);
    const res = await fetch(`${conn.origin}/api/resource/Address?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&limit_page_length=0`, {
      headers: { Accept: "application/json", Authorization: conn.authToken },
    });
    if (!res.ok) throw new Error(`ERP geo clinics: HTTP ${res.status}`);
    const json = await res.json();
    return [...new Set((json?.data ?? []).map((r) => r.link_name).filter(Boolean))].sort();
  });
}

/* ------------------------------------------------------- data changed */

// A save that changes what the list counts (a clinic, a visiting card, a
// speciality) calls doctorDataChanged(): the cached reads are dropped and the
// list, its tiles, filters and map read again at once, not after a refresh
// (the user, 16 Dec 2026).
let dataVersion = 0;
const versionListeners = new Set();
export function doctorDataChanged() {
  evictCachedPrefix(["doctor-tiles", "doctor-geo", "doctor-letter", "doctor-map", "doctor-search", "doctor-verified"]);
  dataVersion += 1;
  reloadVerified();
  versionListeners.forEach((f) => f(dataVersion));
}
export function useDoctorDataVersion() {
  const [v, setV] = useState(dataVersion);
  useEffect(() => {
    versionListeners.add(setV);
    setV(dataVersion);
    return () => versionListeners.delete(setV);
  }, []);
  return v;
}

/** The "no clinic" filter: doctors not among those with a geo-tagged clinic. */
export function clinicMissing(geo) {
  // NOT_IN with nothing in it would match nothing on some ERPs; "-" is no doctor.
  return [{ fieldname: "name", operator: "NOT_IN", values: geo?.length ? geo : ["-"] }];
}

/** The geo-tagged doctors for the page (null while they are read). */
export function useGeoDoctors({ erpUrl, authToken, enabled = true }) {
  const [geo, setGeo] = useState(null);
  const version = useDoctorDataVersion();
  useEffect(() => {
    if (!enabled || !erpUrl || !authToken) return undefined;
    let dead = false;
    readGeoDoctors(makeConn({ url: erpUrl, token: authToken })).then(
      (g) => !dead && setGeo(g),
      (e) => {
        console.warn("[DoctorList] geo clinics:", e?.message ?? e);
        if (!dead) setGeo([]);
      },
    );
    return () => {
      dead = true;
    };
  }, [enabled, erpUrl, authToken, version]);
  return geo;
}

/** How many doctors the search, chip and filters give, and how many of them have a clinic. */
function readTileCounts(ctx, filters) {
  const root = ctx.query.shape.rootField;
  return cached(ctx.conn, `doctor-tiles-4|${root}|${JSON.stringify(filters)}`, async () => {
    const [geo, verified] = await Promise.all([readGeoDoctors(ctx.conn), readVerifiedCodes(ctx.conn).catch(() => [])]);
    const q =
      `query DoctorTiles($f0: [${FILTER_INPUT_TYPE}], $f1: [${FILTER_INPUT_TYPE}], $f2: [${FILTER_INPUT_TYPE}]) {\n` +
      `  all: ${root}(first: 1, filter: $f0) { totalCount }\n` +
      `  pl: ${root}(first: 1, filter: $f1) { totalCount }\n` +
      `  vc: ${root}(first: 1, filter: $f2) { totalCount }\n}`;
    // "Has a clinic": among the doctors with a geo-tagged clinic ("-" is none);
    // "verified": among the doctors with a saved visiting card.
    const vars = {
      f0: filters,
      f1: [...filters, { fieldname: "name", operator: "IN", values: geo.length ? geo : ["-"] }],
      f2: [...filters, { fieldname: "name", operator: "IN", values: verified.length ? verified : ["-"] }],
    };
    let failure = null;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      if (attempt > 0) await sleep(RETRY_WAIT_MS * attempt);
      try {
        const data = await limited(() => gql(ctx.conn, q, vars));
        const total = Number(data?.all?.totalCount);
        const clinics = Number(data?.pl?.totalCount);
        if (!Number.isFinite(total) || !Number.isFinite(clinics) || total < 0 || clinics < 0 || clinics > total) {
          throw new Error("ERP sent no tile counts");
        }
        const vc = Number(data?.vc?.totalCount);
        return { total, clinics, verified: Number.isFinite(vc) && vc >= 0 ? vc : 0 };
      } catch (e) {
        failure = e;
      }
    }
    throw failure;
  });
}

/** The Filter / Sort panel's picks (and the chip) as ERP clauses, like the engine's. */
function panelClauses(filterValues) {
  if (!filterValues || typeof filterValues !== "object") return [];
  return Object.keys(filterValues)
    .sort()
    .map((key) => valueInClause(toFilterFieldname(key), filterValues[key]))
    .filter(Boolean);
}

/* ----------------------------------------------------------------- hook */

// ERP's own words when a read fails (never the request itself), for whoever
// looks at the browser console.
const warn = (e) => console.warn(`[DoctorList] A to Z list: ${String(e?.message ?? e).slice(0, 300)}`);

const EMPTY_CLAUSES = Object.freeze([]);
const OFF = { status: "off", session: 0, entries: [], done: true, busy: false, failed: false, start: null, counts: null, tiles: null };

/** The term, once it has stopped changing for a moment. */
function useSettled(value, ms) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (settled === value) return undefined;
    const t = setTimeout(() => setSettled(value), value ? ms : 0);
    return () => clearTimeout(t);
  }, [value, settled, ms]);
  return settled;
}

let sessionNo = 0;

/**
 * The list in true A to Z order. Returns what DoctorList draws:
 *   status   "off" | "loading" | "ready" | "error"
 *   session  a number that changes whenever the list starts again
 *   entries  [{ row, code, key, letter }] in order, the ones that can be shown
 *   done     nothing more to load
 *   busy     a further page is on its way
 *   failed   the last further page failed (entries are kept)
 *   start    the letter the list was restarted at, or null
 *   counts   { total, by: { A: n, ..., "#": n } } or null while unknown
 *   tiles    { total, clinics } for the search, chip and filters WITHOUT
 *            `extra` (a tile's "missing" filter), or null while unknown
 *   loadMore(), restartAt(letter), retry()
 * `extra` is more ERP clauses for the rows only (a tile tapped on).
 * `untiled`: clauses in `more` the tiles leave out -- the side panel's
 * To plan / Planned / Visited: the tiles always count All (the user, 16 Dec 2026).
 */
// `letters`: false while the A–Z bar and letter headers are off -- only the total is counted.
export function useAzList({ enabled, erpUrl, authToken, queryId, filterValues, term, searchFields, extra, more, untiled, letters = true }) {
  const settledTerm = useSettled(String(term ?? "").trim(), SEARCH_DEBOUNCE_MS);
  // `more`: clauses that narrow the rows AND the counts (the side panel's
  // To plan / Planned / Visited).
  const panel = useMemo(() => [...panelClauses(filterValues), ...(Array.isArray(more) ? more : [])], [filterValues, more]);
  const panelKey = useMemo(() => JSON.stringify(panel), [panel]);
  const fieldsKey = JSON.stringify(Array.isArray(searchFields) ? searchFields : null);
  const extraList = Array.isArray(extra) ? extra : EMPTY_CLAUSES;
  const extraKey = JSON.stringify(extraList);
  const [start, setStart] = useState(null);
  const version = useDoctorDataVersion();
  const baseKey = enabled ? [erpUrl, authToken, queryId, panelKey, settledTerm, fieldsKey, version].join("|") : "";
  const listKey = baseKey ? `${baseKey}|${extraKey}` : "";
  const sessionKey = listKey ? `${listKey}|${start ?? ""}` : "";

  // A new search or filter starts at the top again.
  const [startFor, setStartFor] = useState(listKey);
  if (startFor !== listKey) {
    setStartFor(listKey);
    if (start !== null) setStart(null);
  }

  const [view, setView] = useState({ key: "", ...OFF });
  const live = useRef(null);
  const [attempt, setAttempt] = useState(0);

  // The last letter counts per list, so a restart at a letter keeps the rail's
  // letters and numbers while its rows load.
  const lastCounts = useRef({ key: "", counts: null });
  // The tiles' last numbers for the search and filters, so tapping a tile
  // (a new list) keeps them on screen.
  const lastTiles = useRef({ key: "", tiles: null });

  const publish = useCallback((s) => {
    if (live.current !== s || s.broken) return;
    if (s.counts) lastCounts.current = { key: s.listKey, counts: s.counts };
    if (s.tiles) lastTiles.current = { key: s.baseKey, tiles: s.tiles };
    setView({
      key: s.key,
      session: s.id,
      status: s.ready ? "ready" : "loading",
      entries: s.ready ? visibleAll(s) : [],
      done: allDone(s),
      busy: s.busy,
      failed: s.failed,
      start: s.start,
      counts: s.counts,
      tiles: s.tiles,
    });
  }, []);

  // Pages the streams that hold the list back, until enough rows can be shown.
  const pageOn = useCallback(
    async (s, want) => {
      if (s.busy) return;
      s.busy = true;
      s.failed = false;
      publish(s);
      try {
        await fillAll(s, want, () => live.current === s);
      } catch (e) {
        s.failed = true;
        warn(e);
      }
      if (live.current !== s) return;
      s.busy = false;
      publish(s);
    },
    [publish],
  );

  useEffect(() => {
    if (!sessionKey) {
      live.current = null;
      return undefined;
    }
    sessionNo += 1;
    const id = sessionNo;
    let conn;
    try {
      conn = makeConn({ url: erpUrl, token: authToken });
    } catch (e) {
      live.current = null;
      warn(e);
      setView({ key: sessionKey, ...OFF, session: id, status: "error", failed: true });
      return undefined;
    }
    const kept = lastCounts.current.key === listKey ? lastCounts.current.counts : null;
    const keptTiles = lastTiles.current.key === baseKey ? lastTiles.current.tiles : null;
    const s = {
      id,
      key: sessionKey,
      listKey,
      baseKey,
      tiles: keptTiles,
      start,
      busy: true,
      failed: false,
      broken: false,
      ready: false,
      counts: kept,
      ctx: null,
      // Per stream: rows kept, codes seen, the last name read (the next page
      // starts past it), how far that is in list order, where a restarted
      // stream begins, and whether it has nothing more.
      // The letter streams start at "A" (or the letter jumped to), so the list
      // opens on A; a jump to "#" skips them.
      streams: STREAMS.map((def) => ({
        def,
        entries: [],
        seen: new Set(),
        after: null,
        upTo: null,
        from: def.from(start && start !== "#" ? start : "A"),
        done: start === "#",
      })),
      // The same five streams read again from the top for the "#" names ERP
      // keeps before "A": each stops at its first name with a letter.
      hash: STREAMS.map((def) => ({
        def,
        entries: [],
        seen: new Set(),
        after: null,
        upTo: null,
        from: null,
        done: false,
        hashOnly: true,
      })),
    };
    live.current = s;
    setView({ key: sessionKey, ...OFF, session: id, status: "loading", done: false, busy: true, start, counts: kept, tiles: keptTiles });
    const isLive = () => live.current === s;

    (async () => {
      try {
        const query = await loadQuery(queryId);
        const fields =
          Array.isArray(searchFields) && searchFields.length
            ? searchFields
            : deriveFilterFieldnames(query.doc?.searchFields, query.shape.rootAlias).fields;
        const base = query.shape.baseFilter ?? [];
        const draft = { conn, query, filters: [...base, ...panel], alive: isLive };
        const search = await searchOnce(draft, settledTerm, fields);
        if (!isLive()) return;
        const searched = [...draft.filters, ...search.clauses];
        s.ctx = { ...draft, filters: [...searched, ...extraList] };

        // The tiles count the search, chip and filters, never a tile's own
        // "missing" filter (asked once per search: the answer is kept).
        const skip = new Set(Array.isArray(untiled) ? untiled : []);
        readTileCounts(draft, skip.size ? searched.filter((c) => !skip.has(c)) : searched)
          .then((t) => {
            s.tiles = t;
            publish(s);
          })
          .catch(warn);

        // Letter counts alongside the first pages. A search on several fields
        // brings every match at once, so those are counted here instead.
        if (!search.ids) {
          readLetterCounts(s.ctx, letters)
            .then((c) => {
              s.counts = c;
              publish(s);
            })
            .catch(warn);
        }
        const size = search.ids ? MATCH_LIMIT : PAGE;
        // A search on several fields: every match at once, letters and "#".
        const first = search.ids ? [...s.streams.filter((x) => !x.done), ...s.hash] : s.streams.some((x) => !x.done) ? s.streams : s.hash;
        const pages = await Promise.all(first.map((x) => readPage(s.ctx, x.def, { after: null, from: x.from, size })));
        if (!isLive()) return;
        first.forEach((x, i) => add(s, x, pages[i]));
        if (search.ids) {
          [...s.streams, ...s.hash].forEach((x) => {
            x.done = true;
          });
          s.counts = countLocally(visibleAll(s));
        }
        // Topped up to a first page before anything is shown, so the list
        // never flashes empty while one stream catches up with the others.
        await fillAll(s, PAGE, isLive);
        if (!isLive()) return;
        s.ready = true;
        s.busy = false;
        publish(s);
      } catch (e) {
        if (!isLive()) return;
        // Never a part of the list, nor "No doctor found": a plain failure.
        s.busy = false;
        s.broken = true;
        warn(e);
        setView({ key: sessionKey, ...OFF, session: id, status: "error", failed: true, start, counts: null, tiles: s.tiles });
      }
    })();

    return () => {
      if (live.current === s) live.current = null;
    };
    // `panel`, `extraList` and `searchFields` are keyed by their contents in sessionKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, attempt]);

  const loadMore = useCallback(() => {
    const s = live.current;
    if (!s || s.busy || !s.ready || s.failed || allDone(s)) return;
    pageOn(s, visibleAll(s).length + PAGE);
  }, [pageOn]);

  const restartAt = useCallback((letter) => {
    setStart(letter === "#" ? "#" : String(letter ?? "").toUpperCase() || null);
  }, []);

  // A later page that failed is asked for again; a list that never loaded
  // starts over.
  const retry = useCallback(() => {
    const s = live.current;
    if (s && s.ready && !s.broken && s.failed && !s.busy) pageOn(s, visibleAll(s).length + PAGE);
    else setAttempt((n) => n + 1);
  }, [pageOn]);

  const current = sessionKey && view.key === sessionKey ? view : sessionKey ? { ...OFF, status: "loading", done: false } : OFF;
  // The key holds the login; it stays in here.
  const { key: _key, ...shown } = current;
  void _key;
  return { ...shown, loadMore, restartAt, retry };
}

/**
 * Page the letter streams, and once they have nothing more the "#" streams,
 * until `want` doctors can be shown or nothing is left.
 */
async function fillAll(s, want, isLive) {
  if (!s.streams.every((x) => x.done)) {
    await fillTo(s, s.streams, want, isLive);
    if (!isLive() || visibleAll(s).length >= want || !s.streams.every((x) => x.done)) return;
  }
  await fillTo(s, s.hash, want, isLive);
}

/**
 * Page the stream(s) of `list` that hold the list back -- the ones loaded the
 * least far -- until `want` doctors can be shown or nothing is left. Every
 * round moves at least one stream on; the cap only stops a runaway. Stops
 * quietly once `isLive()` says the list has moved on.
 */
async function fillTo(s, list, want, isLive) {
  for (let round = 0; round < 12; round += 1) {
    const open = list.filter((x) => !x.done);
    if (open.length === 0) return;
    // The streams read the least far. One never read yet (none should be,
    // but if so) is read first, from where its list begins.
    const { none, limit } = readTo(list);
    const behind = none
      ? open.filter((x) => x.upTo == null)
      : open.filter((x) => erpCompare(x.upTo, limit) === 0);
    const pages = await Promise.all(
      behind.map((x) => readPage(s.ctx, x.def, { after: x.after, from: x.after == null ? x.from : null, size: PAGE })),
    );
    if (!isLive()) return;
    behind.forEach((x, i) => add(s, x, pages[i]));
    if (visibleAll(s).length >= want) return;
  }
}

/**
 * Add a page to a stream: new rows only (by DR code), and where it got to --
 * even when every row on it was shown already, so the stream still moves on.
 */
function add(s, stream, page) {
  const every = [...s.streams, ...s.hash];
  let cut = false;
  for (const row of page.rows) {
    const e = entryOf(row, stream.def, stream.entries.length);
    // A "#" stream ends at its first name with a letter: the letter streams
    // already have it and the rest.
    if (stream.hashOnly && !beforeLetters(e.key)) {
      cut = true;
      break;
    }
    if (stream.seen.has(e.code) || every.some((x) => x !== stream && x.seen.has(e.code))) continue;
    stream.seen.add(e.code);
    stream.entries.push(e);
  }
  stream.after = page.last;
  stream.upTo = upToOf(stream.def, page);
  stream.done = page.done || cut;
}
