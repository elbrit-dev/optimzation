/* THE TEAM VIEW'S WAY THROUGH (15 Dec 2026) — By team / By person, moving as Primary does: the one tapped goes away and only
 * what is INSIDE it shows, never what is beside it; the path goes back up.
 *
 *     By team     All teams › a team › a manager › a person     a survey of one team starts inside it
 *     By person   All people › (a manager ›) a person           the managers by post; the people with them once they are few
 *
 * THE PAGE, the same at every step: the KPIs, then the people as a tree of drop-downs (17 Dec 2026, user: "in a tree structure with
 * drop-downs, as Primary"; TeamTree), then their issues as the same tree. A team drops to its ABMs, an ABM to their BEs by how far they
 * are. The last step is one person: what they sent; prescriptions are nowhere above that (user: "they are sent by the BE, so it is the
 * last level"). The card on top is always everyone in the place: nothing but a move changes it (user: "I don't need the stats to
 * change"). Someone who sends themselves (a BE) is on their own page from the start. Grouping only: every number is teamModel's. */

import { useLayoutEffect, useMemo, useState } from "react";
import { BY_ID, KIDS, LEAVES, REPS, ROOT, ROWS, SURVEYS, repStateOf, statsFor } from "../data/teamModel";

/* how wide it is right now (0: not on the page yet) */
export function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => setW(el.clientWidth);
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [ref]);
  return w;
}

/* ---- words: always how many of how many (user: x/x, no percentages) ---- */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const partyWord = (x, n) => (x.party === "self" ? (n === 1 ? "check-in" : "check-ins") : n === 1 ? x.party : `${x.party}s`);
/* what is counted: prescriptions against the target · reps who are done (no target) · doctors / distributors in */
export const unitOf = (x, n = 2) => (x.kind === "rx" ? (x.target ? (n === 1 ? "prescription" : "prescriptions") : n === 1 ? "rep done" : "reps done") : partyWord(x, n));
/* [how many, of how many] — a rep with no target has no "of" */
export const farOf = (x, s, rep = false) => (x.kind === "rx" && rep ? (x.target ? [s.pres, x.target] : [s.pres, null]) : rep && !s.total ? [0, null] : [s.sent, s.total]);
export const spoken = (x, s, rep = false) => {
  const [n, of] = farOf(x, s, rep);
  return of == null ? plural(n, "prescription") : `${n} of ${of} ${unitOf(x, of)}`;
};

/* EACH PRESCRIPTION ON ITS OWN (user: never several photos in one card): a doctor's four photos are four rows, the newest
   first */
export const rxRowsOf = (rows) =>
  rows
    .filter((r) => r.status === "sent")
    .sort((a, b) => (b.day || 0) - (a.day || 0) || a.name.localeCompare(b.name))
    .flatMap((r) => (r.rx || []).map((ph, i) => ({ key: `rx:${r.id}:${i}`, type: "rx", r, ph, i, n: r.rx.length, ok: ph.found })));
/* [{ r, items }] — a doctor once, with each prescription of theirs */
const byDoctor = (items) => [...new Set(items.map((v) => v.r))].map((r) => ({ r, items: items.filter((v) => v.r === r) }));
/* who is not comes first: they are the ones to call */
export const STATUSES = [
  { id: "todo", label: "Not submitted", tone: "danger", fill: "var(--status-rejected)", wash: "var(--team-none)" },
  { id: "progress", label: "In progress", tone: "warning", fill: "var(--status-pending)", wash: "var(--team-going)" },
  { id: "done", label: "Completed", tone: "success", fill: "var(--status-approved)", wash: "var(--team-done)" },
];
/* By person, up to this many reps stand in the side list beside their managers; more, and it is the managers only: who is done and
   who is not is then on the page, not under a long list */
const FEW = 12;
export const hasSent = (sid, id) => (ROWS[sid][id] || []).some((r) => r.status === "sent");
/* Not sent = nothing came in, photos still on their phone or not: the same people as in the list of who has not */
export const stateOfRep = (sid, id) => (repStateOf(statsFor(sid, [id])) === "done" ? "done" : hasSent(sid, id) ? "progress" : "todo");

/* people by post: the seniors first */
const POSTS = ["CEO", "GM", "NSM", "ZSM", "SM", "RBM", "ABM", "BE"];
const postRank = (tier) => (POSTS.indexOf(tier) + 1 || 50);
const postName = (tier, n) => (!tier ? (n === 1 ? "Manager" : "Managers") : n === 1 ? tier : `${tier}s`);

/* what was submitted, as the stat counts it: towards the target (9 of 8 is 8 for the team, 9 for the rep) */
const sentIn = (x, s, rep) => (x.kind === "rx" && (rep || !x.target) ? s.pres : s.sent);
/* who submitted the most first; of those who did not, the ones with photos still on their phone first. The order never
   changes under the finger (the data does not) */
const mostSent = (a, b) => b.n - a.n || (b.s.waiting || 0) - (a.s.waiting || 0) || a.name.localeCompare(b.name);

/* rev: another number each time the data was read again */
export function useTeamDrill(sid, rev = 0) {
  const [modeId, setModeId] = useState("team");
  const [path, setPath] = useState([]); /* [{ kind: team | boss | rep, id }] */
  return useMemo(() => {
    const x = SURVEYS.find((v) => v.id === sid);
    const stateOf = (id) => stateOfRep(sid, id);
    const sent = (id) => hasSent(sid, id);
    const teamOf = (id) => BY_ID.get(id).team;

    /* ---- the groups inside a place. A place: the reps in it, and the manager it is narrowed to ---- */
    const make = (kind, id, name, reps, more) => {
      const s = statsFor(sid, reps);
      return { id, kind, name, tier: "", reps, s, n: sentIn(x, s, kind === "rep"), tone: kind === "rep" ? STATUSES.find((v) => v.id === stateOf(id)).tone : "neutral", ...more };
    };
    const teams = (sc) =>
      [...new Set(sc.reps.map(teamOf))]
        .map((name) => make("team", name, name, sc.reps.filter((id) => teamOf(id) === name)))
        .sort(mostSent);
    const person = (m, reps) => make(m.rep ? "rep" : "boss", m.id, m.name, reps, { tier: m.tier });
    const below = (id) => KIDS(id).flatMap((m) => (m.rep ? [] : [m, ...below(m.id)]));
    /* the managers whose reps are all in the place */
    const bosses = (sc) => {
      const here = new Set(sc.reps);
      return below(sc.boss)
        .map((m) => [m, LEAVES(m.id)])
        .filter(([, l]) => l.length && l.every((id) => here.has(id)))
        .map(([m, l]) => person(m, l));
    };
    const people = (sc) => [...bosses(sc), ...sc.reps.map((id) => person(BY_ID.get(id), [id]))].sort((a, b) => postRank(a.tier) - postRank(b.tier) || mostSent(a, b));
    /* By team: the managers, and the reps who are under none of them */
    const staff = (sc) => {
      const held = new Set(bosses(sc).flatMap((g) => g.reps));
      return people(sc).filter((g) => g.kind === "boss" || !held.has(g.id));
    };
    const groups = { team: teams, boss: people, rep: people };
    const into = (sc, g) => ({ reps: g.reps, boss: g.kind === "boss" ? g.id : sc.boss });

    /* ---- the groupings ---- */
    const whole = { reps: REPS.map((m) => m.id), boss: ROOT };
    const many = (sc, of) => new Set(sc.reps.map(of)).size > 1;
    const one = !many(whole, teamOf);
    const modes = [
      { id: "team", label: "By team", icon: "users", all: one ? teamOf(whole.reps[0]) : "All teams" },
      { id: "person", label: "By person", icon: "user", all: "All people" },
    ];
    const mode = modes.find((m) => m.id === modeId);

    /* ---- where you are: what was tapped, as far as it still exists ---- */
    const trail = [];
    const scopes = [whole];
    /* someone who sends themselves (a BE): their own page, nothing to go through */
    const own = BY_ID.get(ROOT)?.rep ? ROOT : null;
    for (const p of own ? [{ kind: "rep", id: own }] : path) {
      const g = groups[p.kind](scopes[trail.length]).find((v) => v.id === p.id);
      if (!g) break;
      scopes.push(into(scopes[trail.length], g));
      trail.push(g);
    }
    const depth = trail.length;
    const sc = scopes[depth];
    const at = trail[depth - 1] || null;
    const rep = at?.kind === "rep" ? at.id : null;
    /* the step that comes next: the teams where there are several, then who is in there; a rep is the last */
    const next = rep ? null : mode.id === "team" && !trail.some((g) => g.kind === "team") && many(sc, teamOf) ? "team" : "rep";
    const step = next ? depth : depth - 1;

    /* ---- the list on the page, as a tree: each step drops down to who is inside it. By team: the teams where there are several, then the
       ones who lead the reps themselves (the ABMs; the RBM over them stands in the side list), then the reps. By person: every manager
       down the line; one who only passes on to a single manager is left out, they would say the same twice ---- */
    const leads = (reps, boss) => {
      const held = new Map();
      const loose = [];
      reps.forEach((id) => {
        const up = BY_ID.get(id).reportsTo;
        if (!up || up === boss || up === ROOT || !BY_ID.has(up)) loose.push(id);
        else held.set(up, [...(held.get(up) || []), id]);
      });
      const over = (id) => ([...held.keys()].some((k) => BY_ID.get(k).reportsTo === id) ? id : BY_ID.get(id).reportsTo);
      const heads = new Set([...held.keys()].map(over));
      const kids = [...held].map(([id, l]) => {
        const g = person(BY_ID.get(id), l);
        const h = heads.size > 1 ? BY_ID.get(over(id)) : null; /* several RBMs: the ABMs of each under their name */
        return { ...g, head: h ? { id: h.id, name: h.name, tier: h.tier } : null, kids: [], loose: l };
      });
      return { kids, loose };
    };
    const branch = (boss, reps) => {
      const here = new Set(reps);
      const kids = KIDS(boss).filter((m) => !m.rep).map((m) => [m, LEAVES(m.id).filter((id) => here.has(id))]).filter(([, l]) => l.length);
      const loose = KIDS(boss).filter((m) => m.rep && here.has(m.id)).map((m) => m.id);
      if (kids.length === 1 && !loose.length) return branch(kids[0][0].id, reps);
      return { loose, kids: kids.map(([m, l]) => ({ ...person(m, l), head: null, ...branch(m.id, l) })) };
    };
    const tree = rep
      ? { kids: [], loose: [] }
      : mode.id === "person"
        ? branch(sc.boss, sc.reps)
        : next === "team"
          ? { loose: [], kids: teams(sc).map((g) => ({ ...g, head: null, ...leads(g.reps, sc.boss) })) }
          : leads(sc.reps, sc.boss);

    /* ---- the side bar (user: "don't give the other ABMs, follow Primary"): the place you are in, then only what is inside it.
       A person has nothing inside: there the people stay, the one picked marked ---- */
    const place = scopes[step];
    const gone = new Set(trail.slice(0, step).map((g) => g.id));
    /* By team: only who is directly inside (user: "I need only the RBM there"): a team its RBM, the RBM their ABMs, an ABM their BEs */
    const direct = (list) => list.filter((g) => !list.some((b) => b.kind === "boss" && b.id === BY_ID.get(g.id)?.reportsTo));
    const inside = (next === "team" ? teams(place) : mode.id === "team" ? direct(staff(place).filter((g) => !gone.has(g.id))) : place.reps.length > FEW ? staff(place) : people(place)).filter((g) => !gone.has(g.id)).map((g) => ({ ...g, step, current: g.kind === "rep" && g.id === rep }));
    /* the reps of the place by how far they are */
    const counts = { done: 0, progress: 0, todo: 0 };
    place.reps.forEach((id) => {
      counts[stateOf(id)] += 1;
    });
    const over = inside.filter((g) => g.kind !== "rep");
    const rank = (g) => STATUSES.findIndex((v) => v.id === stateOf(g.id));
    const reps = inside.filter((g) => g.kind === "rep").sort((a, b) => rank(a) - rank(b));
    /* By team the post stands under the name; By person a heading for each post */
    const sections = [
      ...(mode.id === "team"
        ? [{ title: "", groups: over, post: true }]
        : [...new Set(over.map((g) => g.tier))].map((tier) => over.filter((g) => g.tier === tier)).map((all) => ({ title: postName(all[0].tier, all.length), groups: all }))),
      { title: mode.id === "person" && over.length ? "Reps" : "", groups: reps },
    ];

    /* ---- the page ---- */
    /* [{ r, items }] a doctor (or a distributor) once, with all that was sent for them, the newest first */
    const answersOf = (id) => {
      const rows = [...(ROWS[sid][id] || [])];
      if (x.kind !== "rx") return rows.sort((a, b) => (a.status === b.status ? (b.day || 0) - (a.day || 0) || a.name.localeCompare(b.name) : a.status === "sent" ? -1 : 1)).map((r) => ({ r, items: [] }));
      return byDoctor(rxRowsOf(rows));
    };
    const rowOf = (id) => {
      const m = BY_ID.get(id);
      const s = statsFor(sid, [id]);
      return { id, m, name: m.name, s, n: sentIn(x, s, true), state: stateOf(id) };
    };
    const asPath = (list) => list.map((g) => ({ kind: g.kind, id: g.id }));
    return {
      x,
      modes,
      mode,
      root: mode.all,
      trail,
      depth,
      at,
      /* the place the side bar is of: "All", and back to it from a person */
      all: { name: step ? trail[step - 1].name : (mode.id === "person" && !reps.length && over.length ? "managers" : mode.all.replace(/^All /, "")), n: inside.length, s: statsFor(sid, place.reps), on: !rep },
      sections: sections.filter((v) => v.groups.length),
      own,
      /* the page, at every step over a person: the people inside, as a tree (TeamTree) */
      tree,
      stateOf,
      rep,
      answersOf,
      uploadsOf: (id) => answersOf(id).flatMap((v) => v.items),
      rowOf,
      scope: sc.reps,
      senders: sc.reps.filter(sent).length,
      s: statsFor(sid, sc.reps),
      counts,
      where: `${sid}|${mode.id}|${trail.map((g) => g.id).join("/")}`,
      step,
      level: `${sid}|${mode.id}|${trail.slice(0, step).map((g) => g.id).join("/")}`,
      /* another survey: from its top, in the same grouping */
      reset: () => setPath([]),
      /* another grouping of the same place: only the person, whom the new one is about to show, is let go */
      setMode: (id) => {
        if (id === mode.id) return;
        setModeId(id);
        setPath(asPath(trail.filter((g) => g.kind !== "rep")));
      },
      /* to a circle, whatever its step (the one you are in again: it closes) */
      go: (g) => setPath([...asPath(trail.slice(0, g.step)), ...(g.current ? [] : asPath([g]))]),
      /* back up, keeping the first n steps. The path never changes the grouping (user: "By person, then I click the path on top and it
         changes to the team; make sure it does not"): only its own button does */
      up: (n) => setPath(asPath(trail.slice(0, n))),
    };
  }, [sid, modeId, path, rev]); // eslint-disable-line react-hooks/exhaustive-deps
}
