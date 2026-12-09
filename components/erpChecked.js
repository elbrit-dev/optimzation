/**
 * erpChecked — one ERP GraphQL read, checked and asked again when ERP answers
 * wrongly: the same defences the Doctor list's A to Z read has
 * (doctorAzList.js), for every read the doctor popup makes (its history,
 * through DoctorDetail/lib/source.js, and its clinics and hospitals).
 *
 * ERP sometimes answers a read wrongly, and the same read sent again then
 * works:
 *   - an error ("Cannot return null for non-nullable field ...");
 *   - a count with fewer rows than it says (often none at all);
 *   - an answer that belongs to another request.
 * So every read:
 *   - carries a name of its own, on the request and on every list in it,
 *     which ERP's answer must carry back: an answer under any other name
 *     belongs to another request and is asked again;
 *   - is checked: each list must hold as many rows as ERP's own count says
 *     (or as many as were asked for, when there are more);
 *   - is asked again when it fails or is wrong, twice at most, waiting a
 *     little longer each time; an answer ERP gives twice is its real answer
 *     and is kept (a reader who may see fewer rows than are counted gets
 *     what they got before);
 *   - is given up after 30 seconds without an answer, and asked again.
 * Errors that asking again cannot fix (a field this ERP does not have, a
 * query ERP cannot read, no permission, a wrong token) are passed on at once.
 *
 * Reads only. A save is never sent twice by itself: that could make the same
 * record twice.
 */

import { Kind, parse, print } from "graphql";
import { gql } from "./features/support-report/data/erpClient";

const TRIES = 3;
const RETRY_WAIT_MS = 400;
const REQUEST_TIMEOUT_MS = 30000;
const PERMANENT =
  /Cannot query field|Unknown (argument|type|field)|Syntax Error|Expected type|not permitted|PermissionError|Forbidden|Insufficient Permission|token is missing, expired or wrong|AuthenticationError/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** True for an error that asking again cannot fix. */
export function isPermanent(e) {
  return PERMANENT.test(String(e?.message ?? e));
}

let requestNo = 0;

/**
 * The query, read once: its lists (the top-level fields) and how many rows
 * each asks for, and a way to write it under a name of its own.
 */
const PREPARED = new Map();
function prepare(query) {
  let p = PREPARED.get(query);
  if (p) return p;
  const doc = parse(query);
  const op = doc.definitions.find((d) => d.kind === Kind.OPERATION_DEFINITION);
  if (!op) throw new Error("Not a GraphQL query");
  const roots = op.selectionSet.selections
    .filter((s) => s.kind === Kind.FIELD)
    .map((s) => {
      const arg = (s.arguments ?? []).find((a) => a.name.value === "first");
      const first = !arg
        ? null
        : arg.value.kind === Kind.VARIABLE
          ? { variable: arg.value.name.value }
          : arg.value.kind === Kind.INT
            ? { value: parseInt(arg.value.value, 10) }
            : null;
      return { key: s.alias?.value ?? s.name.value, first };
    });
  const base = op.name?.value || "DoctorRead";
  const named = (n) => {
    const selections = op.selectionSet.selections.map((s) =>
      s.kind === Kind.FIELD ? { ...s, alias: { kind: Kind.NAME, value: `${s.alias?.value ?? s.name.value}__r${n}` } } : s,
    );
    const renamed = { ...op, name: { kind: Kind.NAME, value: `${base}_${n}` }, selectionSet: { ...op.selectionSet, selections } };
    return print({ ...doc, definitions: doc.definitions.map((d) => (d === op ? renamed : d)) });
  };
  p = { roots, named };
  PREPARED.set(query, p);
  return p;
}

/** What is wrong with an answer by the counts, or null. */
function oddOf(out, roots, variables) {
  for (const r of roots) {
    const v = out[r.key];
    if (!v || typeof v !== "object" || !Array.isArray(v.edges)) continue;
    if (v.edges.some((e) => !e || e.node == null)) return `ERP sent an empty row in ${r.key}`;
    const total = Number(v.totalCount);
    if (v.totalCount == null || !Number.isFinite(total)) continue;
    const asked = r.first?.variable ? Number(variables?.[r.first.variable]) : r.first?.value;
    const expected = Number.isFinite(asked) && asked >= 0 ? Math.min(asked, total) : total;
    if (v.edges.length !== expected) return `ERP sent ${v.edges.length} of ${expected} rows in ${r.key}`;
  }
  return null;
}

/** A short fingerprint of an answer, to tell when ERP says the same thing twice. */
function signature(out, roots) {
  return roots
    .map((r) => {
      const v = out[r.key];
      if (!v || typeof v !== "object" || !Array.isArray(v.edges)) return JSON.stringify(v ?? null).slice(0, 200);
      return `${v.totalCount}:${v.edges.map((e) => e?.node?.name ?? "").join(",")}`;
    })
    .join("|");
}

function withTimeout(promise) {
  let timer = 0;
  const timeout = new Promise((_, fail) => {
    timer = setTimeout(() => fail(new Error("ERP did not answer in time")), REQUEST_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * `gql(conn, query, variables)`, checked and asked again as above. Resolves
 * with the data under the query's own field names, as gql would.
 */
export async function askChecked(conn, query, variables = {}) {
  const p = prepare(query);
  let previous = null;
  let kept = null;
  let failure = null;
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_WAIT_MS * attempt);
    requestNo += 1;
    const n = requestNo;
    try {
      const data = await withTimeout(gql(conn, p.named(n), variables));
      const out = {};
      for (const r of p.roots) {
        const k = `${r.key}__r${n}`;
        if (!data || !Object.prototype.hasOwnProperty.call(data, k)) throw new Error("ERP's answer was not for this request");
        out[r.key] = data[k];
      }
      const odd = oddOf(out, p.roots, variables);
      if (!odd) return out;
      const sig = signature(out, p.roots);
      // The same answer twice is ERP's real answer, not a glitch.
      if (sig === previous) return out;
      previous = sig;
      kept = out;
      failure = new Error(odd);
    } catch (e) {
      if (isPermanent(e)) throw e;
      failure = e;
    }
  }
  // Still short after every try: what ERP sent, as before these checks.
  if (kept) return kept;
  throw failure;
}
