"use client";

/* THE TEAM VIEW — /survey/team, the Survey circle for anyone with a team (9 Dec 2026). The surveys sent to the people
 * under you (or that you run), and how far each one is. View only. This file loads them; the numbers are
 * data/teamModel.js, the screen is TeamBoard.jsx (15 Dec 2026: circles down the side, as Service approval).
 *
 * DATA: survey_team (ERP server script "Survey - Team"), as the signed-in person: action=surveys, then action=team per
 * survey — the people between you and the reps it was sent to, and each rep's rows. The reps' teams are their departments
 * (api.teamDepartments), as Primary has them. */

import { useEffect, useState } from "react";
import { Card, Icon, cx } from "@/design-system";
import { setApi, setModel } from "../data/teamModel";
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

export function TeamView({ api, onBack, className }) {
  const [st, setSt] = useState({ phase: "loading" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (typeof api?.team !== "function") {
      setSt({ phase: "error", error: "The team view is not available here." });
      return undefined;
    }
    let gone = false;
    setSt((o) => (o.phase === "ready" ? o : { phase: "loading" }));
    (async () => {
      try {
        const res = await api.team({ action: "surveys" });
        /* live ones first: the page opens on the survey that is running */
        const list = [...(res?.surveys || [])].sort(
          (a, b) => (a.status === "Closed") - (b.status === "Closed"),
        );
        if (!list.length) {
          if (!gone) setSt({ phase: "empty", me: res?.me });
          return;
        }
        const teams = await Promise.all(
          list.map((sv) => api.team({ action: "team", campaign: sv.campaign })),
        );
        if (gone) return;
        setApi(api);
        /* the teams by name; without them the view still works (a team is then its top manager's) */
        const ids = [...new Set(teams.flatMap((t) => (t?.people || []).filter((p) => p.rep && !p.team).map((p) => p.id)))];
        const deps = ids.length && api.teamDepartments ? await api.teamDepartments(ids).catch(() => ({})) : {};
        if (gone) return;
        setModel(list, teams, deps);
        setSt({ phase: "ready", v: Date.now() });
      } catch (e) {
        if (!gone)
          setSt({
            phase: "error",
            error: e?.message || "Your team could not be loaded.",
          });
      }
    })();
    return () => {
      gone = true;
    };
  }, [api, tick]);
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
        <TeamBoard key={st.v} onBack={leave} />
      ) : (
        <div className="flex flex-col gap-3 px-4 pb-6 pt-3">
          <PageTitle onBack={leave}>Survey</PageTitle>
          {st.phase === "loading" ? (
            <Notice
              icon="spinner"
              title="Loading the surveys…"
              text="Who each one was sent to, and how far it is."
            />
          ) : st.phase === "empty" ? (
            <Notice
              icon="users"
              title={
                st.me?.team
                  ? "No survey for your team yet"
                  : "No one reports to you"
              }
              text={
                st.me?.team
                  ? `None of the ${st.me.team} people under you has been sent a survey that is live or closed.`
                  : "This view shows the surveys of the people under you in the reporting line."
              }
            />
          ) : (
            <>
              <Notice
                icon="exclamation-triangle"
                tone="danger"
                title="Your team could not be loaded"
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
