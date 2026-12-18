"use client";

/* THE SURVEYS — /survey/team, one page for everyone (16 Dec 2026, user: "that should lead to team only, a BE can open the surveys
 * from there too"). The surveys sent to the people under you (or that you run), and how far each one is, to read; and the ones sent
 * to you, which you open here to take the photos or fill the form. This file loads them; the numbers are data/teamModel.js, the
 * screen is TeamBoard.jsx (15 Dec 2026: circles down the side, as Service approval).
 *
 * DATA: survey_team (ERP server script "Survey - Team"), as the signed-in person: action=surveys, then action=team per
 * survey — the people between you and the reps it was sent to, and each rep's rows. The reps' teams are their departments
 * (api.teamDepartments), as Primary has them. Your own: survey_my_list and the photos on this phone (data/ownSurveys.js). */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Router from "next/router";
import { Card, Icon, cx } from "@/design-system";
import { ownSurveys } from "../data/ownSurveys";
import { setApi, setModel, showTree } from "../data/teamModel";
import { TeamBoard } from "./TeamBoard";

function PageTitle({ onBack, children }) {
  return (
    <h1 className="m-0 flex items-center gap-2 text-[20px] font-semibold leading-7 text-heading">
      <button
        type="button"
        aria-label="Back"
        onClick={onBack}
        className="grid size-7 place-items-center rounded-full hover:bg-sunken"
      >
        <Icon name="chevron-left" size="var(--fs-14)" />
      </button>
      {children}
    </h1>
  );
}

/* the page around the team view: loading, nothing to show, a failure — then the view itself */
function Notice({ icon, title, text, tone }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span
        className={cx(
          "grid size-11 place-items-center rounded-full",
          tone === "danger"
            ? "bg-danger-wash text-danger-text"
            : "bg-sunken text-ds-secondary",
        )}
      >
        <Icon name={icon} size="var(--fs-14)" />
      </span>
      <b className="text-[15px] text-heading">{title}</b>
      {text ? (
        <span className="max-w-[46ch] text-12 text-ds-secondary">{text}</span>
      ) : null}
    </Card>
  );
}

/* everything the page shows → { me, list, teams, deps, yours (the answers that are your own) }. Either half can be missing (no employee record, no signal for one of
   them): the other still shows; nothing at all and one of them failed: that is the error */
async function loadAll(api) {
  const [seen, sent] = await Promise.allSettled([
    api.team({ action: "surveys" }),
    typeof api.getMyList === "function" ? api.getMyList() : Promise.resolve(null),
  ]);
  const me = seen.value?.me;
  const theirs = seen.value?.surveys || [];
  const own = sent.value ? ownSurveys(sent.value, me?.id, new Set(theirs.map((v) => v.campaign))) : [];
  const failed = seen.reason || sent.reason;
  if (failed && !theirs.length && !own.length) throw failed;
  const shown = await Promise.all(theirs.map((sv) => api.team({ action: "team", campaign: sv.campaign })));
  /* the running ones first, yours after your team's: the page opens on the first */
  const all = [...theirs.map((sv, i) => ({ sv, team: shown[i] })), ...own];
  const open = all.filter((v) => v.sv.status !== "Closed");
  const list = [...open, ...all.filter((v) => v.sv.status === "Closed")];
  /* the teams by name; without them the view still works (a team is then its top manager's) */
  const ids = [...new Set(shown.flatMap((t) => (t?.people || []).filter((p) => p.rep && !p.team).map((p) => p.id)))];
  const deps = ids.length && api.teamDepartments ? await api.teamDepartments(ids).catch(() => ({})) : {};
  const yours = new Set(own.flatMap((v) => Object.values(v.team.rows).flat()).flatMap((r) => [r[0], r[3]]));
  return { me, list: list.map((v) => v.sv), teams: list.map((v) => v.team), deps, yours };
}

const openSurvey = (campaign) => Router.push(`/survey/${encodeURIComponent(campaign)}`);

export function TeamView({ api, onBack, className }) {
  const [st, setSt] = useState({ phase: "loading" });
  const [tick, setTick] = useState(0);
  /* a photo of your own answer is read as yours, anyone else's as their manager */
  const yours = useRef(new Set());
  const reads = useMemo(() => ({ ...api, teamFile: (response, url) => (yours.current.has(response) && api?.myFile ? api.myFile(response, url) : api?.teamFile?.(response, url)) }), [api]);
  useEffect(() => {
    if (typeof api?.team !== "function") {
      setSt({ phase: "error", error: "The surveys are not available here." });
      return undefined;
    }
    let gone = false;
    setSt((o) => (o.phase === "ready" ? o : { phase: "loading" }));
    loadAll(api)
      .then((r) => {
        if (gone) return;
        if (!r.list.length) {
          setSt({ phase: "empty", me: r.me });
          return;
        }
        yours.current = r.yours;
        setApi(reads);
        setModel(r.list, r.teams, r.deps);
        setSt({ phase: "ready", v: Date.now(), rev: 0 });
      })
      .catch((e) => {
        if (!gone) setSt({ phase: "error", error: e?.message || "The surveys could not be loaded." });
      });
    return () => {
      gone = true;
    };
  }, [api, reads, tick]);
  /* Survey Center answered an issue: the numbers again, where you are (a photo it sent for you counts at once) */
  const again = useCallback(
    async (sid) => {
      const r = await loadAll(api).catch(() => null);
      if (!r || !r.list.some((v) => v.campaign === sid)) return;
      yours.current = r.yours;
      setModel(r.list, r.teams, r.deps);
      showTree(sid);
      setSt((o) => (o.phase === "ready" ? { ...o, rev: o.rev + 1 } : o));
    },
    [api],
  );
  const leave = () => (onBack ? onBack() : window.history.back());
  return (
    <section
      data-sv-scroll
      className={cx(
        "h-full min-h-0 w-full overflow-y-auto overscroll-contain",
        className,
      )}
    >
      {st.phase === "ready" ? (
        <TeamBoard key={st.v} rev={st.rev} onBack={leave} onAnswered={again} onSurvey={openSurvey} />
      ) : (
        <div className="flex flex-col gap-3 px-4 pb-6 pt-3">
          <PageTitle onBack={leave}>Survey</PageTitle>
          {st.phase === "loading" ? (
            <Notice
              icon="spinner"
              title="Loading the surveys…"
              text="How far each one is."
            />
          ) : st.phase === "empty" ? (
            <Notice
              icon="users"
              title="No live surveys right now"
              text={st.me?.team ? "Nothing has been sent to you or your team." : "A survey sent to you shows here."}
            />
          ) : (
            <>
              <Notice
                icon="exclamation-triangle"
                tone="danger"
                title="The surveys could not be loaded"
                text={st.error}
              />
              <button
                type="button"
                onClick={() => setTick((n) => n + 1)}
                className="mx-auto inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-13 font-semibold text-heading"
              >
                <Icon name="refresh" size="var(--fs-10)" />
                Try again
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
