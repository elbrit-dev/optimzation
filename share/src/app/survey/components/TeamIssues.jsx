"use client";

/* THE ISSUES, UNDER THE PEOPLE, IN THE SAME CARDS (17 Dec 2026, user: "bring the issues below that too; drop-down based: an RBM sees the
 * ABMs' issues, then I click an ABM and get the details and the BEs' ones"; "make the issues one in a better UI") — what was reported to
 * Survey Center in this survey, of the people in the place:
 *
 *     Issues  ( Open 4 ) ( Closed 4 )                      which of them: the open ones first
 *     ┌──────────────────────────────┐
 *     │ Naveen Varma  ABM   1 open ⌄ │                     ONE CARD FOR EVERYONE, a team, an ABM or a BE (user: "fix the issues as same
 *     │ Sent Being checked Waiting…  │                     across this, in some places it looks different"): the name, the post, how many.
 *     │ ➤ 1   0              0       │                     Shut: how many are where
 *     └──────────────────────────────┘
 *     ┌──────────────────────────────┐
 *     │ Suresh Gopal  ABM   3 open ⌃ │                     Open: what is inside, and nothing said twice. Over people: their cards, open
 *     │ ┌──────────────────────────┐ │                     already. A BE: the issues
 *     │ │ Karthik Raja  BE  2 open ⌃│ │
 *     │ │ (➤) Dr Latha N…  12 min › │ │                     a round mark in the colour of where it is, the doctor and when, where it is
 *     │ │     Sent · Duplicate found│ │                     and why; a tap: its swipe card (TeamIssuePeek)
 *     │ └──────────────────────────┘ │
 *     └──────────────────────────────┘
 *
 * An ABM's page: their BEs' cards. One person's page, and a BE's own: that person's card, over their prescriptions. For a BE it starts
 * where something waits for them (a question: open; an answer not read yet: closed), and a bubble on the other chip says there is more
 * there. None: one quiet line. Nothing is raised here: Report is on the photo where the problem happens. */

import { useState } from "react";
import { Icon } from "@/design-system";
import { IssuePeek } from "./TeamIssuePeek";
import { HEAD, TITLE } from "./TeamStat";
import { Drop, Two } from "./TeamTree";
import { BY_ID } from "../data/teamModel";
import { IssueRows, TONES, isDone, standing, useIssueTabs, waitWord } from "./Tickets";

/* where they are, as the small figures of a card: the mark and the word of the rows, in its colour */
const WHERE = {
  open: [
    { id: "sent", label: "Sent", icon: "send", fill: TONES.grey.fill },
    { id: "check", label: "Being checked", icon: "clock", fill: TONES.amber.fill },
    { id: "you", icon: "comment", fill: TONES.amber.fill },
  ],
  closed: [
    { id: "up", label: "Uploaded", icon: "check", fill: TONES.green.fill },
    { id: "no", label: "Not uploaded", icon: "times", fill: TONES.red.fill },
    { id: "ans", label: "Answered", icon: "comment", fill: TONES.green.fill },
  ],
};
const whereOf = (t) => (!isDone(t) && standing(t) === "check" && !t.seen_at ? "sent" : standing(t));
const figsOf = (which, l, rep) => WHERE[which].map((v) => ({ ...v, label: v.label || waitWord(rep), n: l.filter((t) => whereOf(t) === v.id).length })).filter((v) => v.n || v.id !== "ans");

/* items: this survey's, of the people in the place (null: not read yet) · page: what the rows stand in (a card grows out of its row) ·
   look: the page's font, for the card · onRead: one was opened · onPhoto: to the survey, for a new photo */
export function Issues({ d, api, items, page, look, onRead, onPhoto = null }) {
  const rep = d.x.self;
  const [turned, setTurned] = useState({});
  const [view, setView] = useState(null); /* { at, among }: the issue whose card is open, and the ones a swipe away */
  const { which, shown, chips } = useIssueTabs(items, rep);
  if (!items) return null;
  if (!items.length)
    return d.rep && !d.own ? null : (
      <p aria-label="No issues" className="m-0 flex min-h-11 shrink-0 items-center gap-2 px-1 text-13 text-ds-secondary">
        <Icon name="flag" size="12px" />
        No issues{rep && d.x.kind === "rx" ? ". Report is on the photo" : ""}
      </p>
    );
  const isOpen = (id, auto) => turned[id] ?? auto;
  const toggle = (id, auto) => setTurned({ ...turned, [id]: !isOpen(id, auto) });
  const card = (
    <IssuePeek
      api={api}
      list={view ? view.among.map((n) => items.find((t) => t.name === n)).filter(Boolean) : []}
      at={view?.at || null}
      root={page}
      look={look}
      onAt={(name) => setView(name ? { ...view, at: name } : null)}
      onRead={onRead}
      onPhoto={onPhoto ? () => { setView(null); onPhoto(); } : null}
    />
  );
  const mine = new Map();
  shown.forEach((t) => mine.set(t.employee, [...(mine.get(t.employee) || []), t]));
  const ofReps = (ids) => ids.flatMap((id) => mine.get(id) || []);
  const most = (a, b) => ofReps(b.reps).length - ofReps(a.reps).length || a.name.localeCompare(b.name);
  /* the one card: g is a team, a manager or a BE */
  const holder = (g, l, deep, auto, flat, inside) => {
    const key = `${which}|${g.id}`;
    const on = isOpen(key, auto);
    return (
      <Drop key={g.id} id={g.id} attr="data-holder" name={g.name} tier={g.tier} figure={[l.length, which]} figs={on ? null : figsOf(which, l, rep)} deep={deep} even flat={flat} open={on} onToggle={() => toggle(key, auto)}>
        {inside()}
      </Drop>
    );
  };
  /* among: the ones a swipe away, the others of the same ABM */
  const person = (id, l, deep, among) => {
    const m = BY_ID.get(id);
    return holder({ id, name: m.name, tier: m.tier }, l, deep, true, true, () => <IssueRows l={l} rep={rep} onPick={(t) => setView({ at: t.name, among: among.map((v) => v.name) })} />);
  };
  const level = (g, deep) => {
    const kids = g.kids.filter((k) => ofReps(k.reps).length).sort(most);
    const people = g.loose.filter((id) => mine.has(id)).sort((a, b) => mine.get(b).length - mine.get(a).length || BY_ID.get(a).name.localeCompare(BY_ID.get(b).name));
    return (
      <>
        {kids.length ? <Two from={deep ? Infinity : 760}>{kids.map((k) => holder(k, ofReps(k.reps), deep, kids.length === 1, false, () => level(k, deep + 1)))}</Two> : null}
        {people.length ? <Two from={600}>{people.map((id) => person(id, mine.get(id), deep, ofReps(g.loose)))}</Two> : null}
      </>
    );
  };
  return (
    <section aria-label="Issues" data-issues="" className="flex shrink-0 flex-col gap-2 pt-1.5">
      <header className={HEAD}>
        <h3 className={TITLE}>Issues</h3>
        {chips}
      </header>
      {d.rep ? person(d.rep, shown, 0, shown) : level(d.tree, 0)}
      {card}
    </section>
  );
}
