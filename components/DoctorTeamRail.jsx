import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { initialsOf } from "./doctorRow";
import { roleOfSeat, scopeFor, seatsUnder, setDoctorScope } from "./doctorScope";
import { loadTeam, pathTo, readTeamStatusCounts } from "./doctorTeam";
import { STATUSES, readMonthStatus, resetDoctorStatus, setDoctorStatus, setStatusSets, useDoctorStatus } from "./doctorStatus";

/**
 * DoctorTeamRail -- the Doctor page's side panel (the user's Team plan
 * picture, 14 Dec 2026): the reader's team down the left with a red badge of
 * each person's doctors still to plan this month, a breadcrumb above, and the
 * To plan / Planned / Visited buttons at the foot. Picking a person narrows
 * the list AND the map to that person's team (doctorScope.js); a button
 * narrows them to its doctors (doctorStatus.js). Read only.
 *
 * Props
 *   erpUrl, authToken   the reader's ERP address and token
 *   readBase()          -> Promise<{ root, base }>: the Doctors query's root
 *                       field and base filter, for the counts
 *   wide                desktop layout (names beside the avatars)
 *   children            the list or the map, drawn to the right
 *
 * At the reader's own seat nothing is narrowed by person. A login with no seat
 * (an admin) sees the buttons once a team is picked: a whole company's month
 * is too much to send with every list read.
 */

/*
 * The breadcrumb ("All teams › Ravi · ABM") is drawn by the list, in the row
 * above the cards where "N doctors" was (the user, 2026-12-16): the panel hands
 * it down through this context as { crumb } (crumb null at your own seat);
 * the context is null outside the panel, or before the team loads.
 */
const TeamCrumbContext = createContext(null);
export const useTeamCrumb = () => useContext(TeamCrumbContext);

// Avatar colours by role, as in the picture.
const ROLE_TONE = {
  ZBM: { bg: "#6366f1", ink: "#fff" },
  RBM: { bg: "#4fb3b0", ink: "#fff" },
  ABM: { bg: "#9b3fe0", ink: "#fff" },
  BE: { bg: "#f08c3a", ink: "#fff" },
};
const toneOf = (seat) => ROLE_TONE[roleOfSeat(seat)] ?? { bg: "#e4e7ec", ink: "#344054" };

/** A speciality's short name for its circle: GASTRO SURGEON -> GS, CARDIO -> CARD. */
const shortSpec = (label) => {
  const w = String(label ?? "").trim().toUpperCase().split(/[\s/&-]+/).filter(Boolean);
  if (w.length > 1) return w.slice(0, 3).map((x) => x[0]).join("");
  return (w[0] ?? "").slice(0, 4);
};

/*
 * specs     [{ value, label }]: the specialities of the doctors in view; on a BE's
 *           seat the panel lists them instead of people (the user, 16 Dec 2026)
 *           -- now Prescriber / Non Prescriber: { value, label, short?, n? }
 *           (the user, 2026-12-16); specsSub the All row's small line
 * onBeSeat  (seat | null): the BE seat the panel is on, own seat included
 *           (the root of a BE's own tree has no scope), so the page can read
 *           that seat's lists
 * specOn    the one picked ("" = All); onSpec(value | "") picks it, as the
 *           Filters panel's Speciality tab does, so it works with the buttons below.
 */
export default function DoctorTeamRail({ erpUrl, authToken, readBase, wide = false, head = null, toolbar = null, specs = null, specsSub = "", specOn = "", onSpec = null, onBeSeat = null, children }) {
  const bodyRef = useRef(null);
  // The panel can be hidden: the ☰ button, or a swipe (left to right from the
  // left edge opens it; right to left on the panel closes it). Remembered.
  const [railOpen, setRailOpen] = useState(() => {
    try {
      return typeof window === "undefined" || window.localStorage.getItem(RAIL_OPEN_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const showRail = (on) => {
    setRailOpen(on);
    try {
      window.localStorage.setItem(RAIL_OPEN_KEY, on ? "1" : "0");
    } catch {
      /* not kept */
    }
  };
  // A sideways swipe anywhere on the panel or the cards (not from the screen's
  // very edge: phones keep that for "back"). Rows that scroll sideways (clinics,
  // visits, filters) and the map keep their own swipes.
  // Listened for on the whole page, before anything inside can stop it, and
  // kept only when the touch starts inside the panel's body.
  const openRef = useRef(railOpen);
  openRef.current = railOpen;
  const showRef = useRef(showRail);
  showRef.current = showRail;
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    let s0 = null;
    const start = (x, y, target) => {
      const body = bodyRef.current;
      s0 = null;
      if (!body || !target || !body.contains(target)) return;
      if (target.closest?.(".dpf-x,.dfb-x,.dtr-crumb,.dtr-sts,.leaflet-container,.gm-style,.mp-strip,input,textarea,[data-noswipe]")) return;
      // The screen's own sides are the phone's "back" swipe: start in the middle.
      if (x < EDGE_PX || x > window.innerWidth - EDGE_PX) return;
      s0 = { x, y };
    };
    const end = (x, y) => {
      const a = s0;
      s0 = null;
      if (!a) return;
      const dx = x - a.x;
      const dy = Math.abs(y - a.y);
      if (Math.abs(dx) < SWIPE_PX || dy > Math.abs(dx) * 0.8) return;
      if (dx > 0 && !openRef.current) showRef.current(true);
      else if (dx < 0 && openRef.current) showRef.current(false);
    };
    const ts = (e) => {
      if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, e.target);
      else s0 = null;
    };
    const te = (e) => {
      const t = e.changedTouches[0];
      if (t) end(t.clientX, t.clientY);
    };
    const tc = () => {
      s0 = null;
    };
    // A mouse drag does the same on a computer.
    const pd = (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      start(e.clientX, e.clientY, e.target);
      // Text left selected by an earlier drag would be dragged instead.
      if (s0) window.getSelection?.()?.removeAllRanges?.();
    };
    const pu = (e) => {
      if (e.pointerType === "mouse") end(e.clientX, e.clientY);
    };
    const o = { capture: true, passive: true };
    document.addEventListener("touchstart", ts, o);
    document.addEventListener("touchend", te, o);
    document.addEventListener("touchcancel", tc, o);
    document.addEventListener("pointerdown", pd, o);
    document.addEventListener("pointerup", pu, o);
    return () => {
      document.removeEventListener("touchstart", ts, o);
      document.removeEventListener("touchend", te, o);
      document.removeEventListener("touchcancel", tc, o);
      document.removeEventListener("pointerdown", pd, o);
      document.removeEventListener("pointerup", pu, o);
    };
  }, []);
  const [team, setTeam] = useState(null);
  const [node, setNode] = useState(null);
  const [counts, setCounts] = useState({ key: "", data: null });
  const { status } = useDoctorStatus();

  useEffect(() => {
    let alive = true;
    if (!erpUrl || !authToken) return undefined;
    loadTeam({ erpUrl, authToken })
      .then((t) => {
        if (!alive) return;
        setTeam(t);
        setNode((n) => (n == null ? t.root : n));
      })
      .catch((e) => console.warn(`[DoctorList] team panel: ${String(e?.message ?? e).slice(0, 200)}`));
    return () => {
      alive = false;
    };
  }, [erpUrl, authToken]);

  // The list follows the person picked; leaving the page clears it all.
  const scope = useMemo(() => (team && node != null && node !== team.root ? scopeFor(node, team.children) : null), [team, node]);
  useEffect(() => {
    if (!team || node == null) return;
    setDoctorScope(scope);
  }, [team, node, scope]);
  useEffect(
    () => () => {
      setDoctorScope(null);
      resetDoctorStatus();
    },
    [],
  );

  const kids = useMemo(() => (team && node != null ? team.children.get(node) ?? [] : []), [team, node]);
  // Leaving a BE's seat (a manager going back up): its speciality pick goes too.
  const beRef = useRef(onBeSeat);
  beRef.current = onBeSeat;
  const beNode = team && node && team.isBe(node) && !(team.children.get(node) ?? []).length ? node : null;
  useEffect(() => {
    beRef.current?.(beNode);
  }, [beNode]);
  useEffect(() => () => beRef.current?.(null), []);
  const wasBe = useRef(false);
  useEffect(() => {
    const be = Boolean(team && node && team.isBe(node));
    if (wasBe.current && !be && specOn && typeof onSpec === "function") onSpec("");
    wasBe.current = be;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, node]);
  const path = useMemo(() => (team && node != null ? pathTo(team, node) : []), [team, node]);
  // The buttons need a seat: an admin's whole company is too big a month.
  const statusOn = Boolean(team && node);

  // This month's visits of the team in view, then the panel's numbers.
  const countKey = team && node != null ? `${node}` : "";
  useEffect(() => {
    if (!team || node == null) return undefined;
    if (!statusOn) {
      setStatusSets(node, null);
      setCounts({ key: countKey, data: null });
      return undefined;
    }
    let alive = true;
    const employees = seatsUnder(node, team.children).map((s) => team.employeeOf(s)).filter(Boolean);
    readMonthStatus({ erpUrl, authToken, employees, seat: node || "" })
      .then(async (sets) => {
        if (!alive) return;
        setStatusSets(node, sets);
        if (typeof readBase !== "function") return;
        const { root, base } = await readBase();
        const data = await readTeamStatusCounts({ erpUrl, authToken, root, base, scope: scope?.clauses ?? [], sets, seats: kids, children: team.children });
        if (alive) setCounts({ key: countKey, data });
      })
      .catch((e) => console.warn(`[DoctorList] month status: ${String(e?.message ?? e).slice(0, 200)}`));
    return () => {
      alive = false;
    };
  }, [team, node, kids, scope, statusOn, countKey, readBase, erpUrl, authToken]);

  useFillScreen(bodyRef, Boolean(team && node != null));

  if (!team || node == null) {
    return (
      <div className="dtr">
        <style href="elbrit-doctor-team-rail" precedence="default">{CSS}</style>
        {head ? (
          <div className="dtr-head">
            <span className="dtr-crumb" />
            {head}
          </div>
        ) : null}
        {toolbar}
        <div className="dtr-body">{children}</div>
      </div>
    );
  }

  const data = counts.key === countKey ? counts.data : null;
  const first = (seat) => String(team.nameOf(seat) ?? "").trim().split(/\s+/)[0] || null;
  const label = (seat) => {
    if (!seat) return "All teams";
    const role = roleOfSeat(seat);
    return `${first(seat) ?? "Vacant"}${role ? ` · ${role}` : ""}`;
  };
  const bes = seatsUnder(node, team.children).filter((s) => s && team.isBe(s)).length;
  const allTitle = !node || node === team.root ? (kids.length ? "All teams" : "My doctors") : kids.length ? `${first(node) ?? "Vacant"}'s team` : "All doctors";
  const allSub = kids.length ? `${bes} BE${bes === 1 ? "" : "s"}` : roleOfSeat(node) || "";
  const badge = (n) => (n != null && n > 0 ? <i className="dtr-n">{n > 999 ? `${Math.floor(n / 1000)}k` : n}</i> : null);
  // On a BE's seat (BE seats only, the user): the specialities, not people.
  const beSpecs = Boolean(node && team.isBe(node) && !kids.length && Array.isArray(specs) && typeof onSpec === "function");

  const allItem = (
    <button key={`all-${node}`} type="button" aria-pressed="true" className="dtr-it dtr-on" aria-label={`${allTitle}${data ? `, ${data.toplan} to plan` : ""}`}>
      <span className="dtr-av dtr-all" aria-hidden="true">
        All
        {badge(data?.toplan)}
      </span>
      <span className="dtr-tx">
        <b>{allTitle}</b>
        {allSub ? <small>{allSub}</small> : null}
      </span>
    </button>
  );

  const person = (seat) => {
    const name = first(seat) ?? "Vacant";
    const role = roleOfSeat(seat);
    const n = data?.bySeat?.get(seat);
    const vacant = !team.nameOf(seat);
    const tone = toneOf(seat);
    return (
      <button
        key={seat}
        type="button"
        aria-label={`${name}${role ? `, ${role}` : ""}${n != null ? `, ${n} to plan` : ""}`}
        title={seat}
        onClick={() => setNode(seat)}
        className="dtr-it"
      >
        <span className={`dtr-av${vacant ? " dtr-vac" : ""}`} aria-hidden="true" style={vacant ? undefined : { background: tone.bg, color: tone.ink }}>
          {vacant ? "–" : initialsOf(team.nameOf(seat))}
          {badge(n)}
        </span>
        <span className="dtr-tx">
          <b>{name}</b>
          {role ? <small>{role}</small> : null}
        </span>
      </button>
    );
  };

  // Where you are in the team, for the row above the cards: the whole path,
  // your own seat first; a tap on an earlier name goes back up.
  // Only when needed (the user, 2026-12-16): once someone below you is
  // picked. At your own seat there is nothing to go back to.
  const trail = team.root ? path : ["", ...path.filter(Boolean)];
  const crumb = trail.length < 2 ? null : (
    <nav aria-label="Where you are in the team" className="dtr-crumb">
      {trail.map((s, i, arr) => {
        const last = i === arr.length - 1;
        return (
          <React.Fragment key={s || "top"}>
            {i ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                <path d="m9 18 6-6-6-6" />
              </svg>
            ) : null}
            <button type="button" aria-current={last ? "page" : undefined} onClick={last ? undefined : () => setNode(s)} className={last ? "dtr-cur" : ""}>
              {label(s)}
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );

  return (
    <div className={`dtr${wide ? " dtr-wide" : ""}`}>
      <style href="elbrit-doctor-team-rail" precedence="default">{CSS}</style>
      <div className="dtr-head">
        <button
          type="button"
          onClick={() => showRail(!railOpen)}
          aria-expanded={railOpen}
          aria-label={railOpen ? "Hide the team panel" : "Show the team panel"}
          className="dtr-menu"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        {/* All / To plan / Planned / Visited beside ☰ (the user, 2026-12-16; was
            at the foot of the panel). */}
        {statusOn ? (
          <div className="dtr-sts" role="group" aria-label="This month">
            {STATUSES.map((st) => {
              const n = data ? data[st.key] : null;
              const on = status === st.key;
              return (
                <button key={st.key} type="button" aria-pressed={on} onClick={() => setDoctorStatus(st.key)} className={`dtr-st dtr-st-${st.key}${on ? " dtr-st-on" : ""}`}>
                  <span className="dtr-stn">{n == null ? "…" : n > 9999 ? `${Math.floor(n / 1000)}k` : n}</span>
                  <span className="dtr-stl">{st.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <span style={{ flex: 1 }} />
        )}
        {head}
      </div>
      <div ref={bodyRef} className={`dtr-body${railOpen ? "" : " dtr-shut"}`}>
        <div className="dtr-railbox" aria-hidden={railOpen ? undefined : true} inert={railOpen ? undefined : true}>
        <aside aria-label="Team members" className="dtr-rail">
          <div className="dtr-people">
            {beSpecs ? (
              <>
                <button type="button" aria-pressed={!specOn} onClick={() => onSpec("")} className={`dtr-it${specOn ? "" : " dtr-on"}`} aria-label={`All doctors${data ? `, ${data.toplan} to plan` : ""}`}>
                  <span className="dtr-av dtr-all" aria-hidden="true">
                    All
                    {badge(data?.toplan)}
                  </span>
                  <span className="dtr-tx">
                    <b>All</b>
                    <small>{specsSub || `${specs.length} specialit${specs.length === 1 ? "y" : "ies"}`}</small>
                  </span>
                </button>
                {specs.map((x) => {
                  const on = specOn === x.value;
                  return (
                    <button key={x.value} type="button" aria-pressed={on} title={x.label} onClick={() => onSpec(on ? "" : x.value)} className={`dtr-it${on ? " dtr-on" : ""}`}>
                      <span className="dtr-av dtr-sp" aria-hidden="true">{x.short ?? shortSpec(x.label)}</span>
                      <span className="dtr-tx">
                        <b>{x.label}</b>
                        {x.n != null ? <small>{`${x.n.toLocaleString("en-IN")} doctor${x.n === 1 ? "" : "s"}`}</small> : null}
                      </span>
                    </button>
                  );
                })}
              </>
            ) : (
              <>
                {allItem}
                {kids.map(person)}
              </>
            )}
          </div>
        </aside>
        </div>
        <div className="dtr-main">
          <div className="dtr-scroll">
            {/* The filter row scrolls away with the cards, not pinned (the user, 16 Dec 2026). */}
            {toolbar}
            <TeamCrumbContext.Provider value={{ crumb }}>{children}</TeamCrumbContext.Provider>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ pinning */

/** The element the page scrolls in: the nearest scrolling ancestor, or null for the window. */
function scrollParentOf(el) {
  for (let n = el?.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const { overflowY } = getComputedStyle(n);
    if (/(auto|scroll|overlay)/.test(overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

/**
 * Where bars fixed to the top or bottom of the screen (the app's header, its
 * tab bar, the Select bar) end. Looks across the screen, not just at the
 * panel's column, and only at bars most of the screen wide, so a small
 * floating badge (Next's dev button) or the list's own sticky letter
 * headers (inside `skip`) are not taken for one.
 */
function fixedEdge(skip, top) {
  const h = window.innerHeight;
  const w = window.innerWidth;
  const y = top ? 2 : h - 2;
  let edge = top ? 0 : h;
  for (const x of [w * 0.2, w * 0.5, w * 0.8]) {
    const stack = (document.elementsFromPoint?.(x, y) ?? []).slice(0, 8);
    for (const hit of stack) {
      if (skip.contains(hit)) continue;
      for (let n = hit; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        const { position } = getComputedStyle(n);
        if (position !== "fixed" && position !== "sticky") continue;
        const b = n.getBoundingClientRect();
        if (b.width >= w * 0.6) {
          if (top && b.top <= 1 && b.bottom < h / 2) edge = Math.max(edge, b.bottom);
          if (!top && b.top > h / 2 && b.bottom >= h - 4) edge = Math.min(edge, b.top);
        }
        break;
      }
    }
  }
  return edge;
}

/**
 * Makes the panel's body exactly fill the screen from where it starts down to
 * the tab bar (or the bottom of the scrolling area), so the page itself does
 * not scroll: the header, search, filter row and breadcrumb stay put, and
 * only the doctor cards (in .dtr-scroll) and the people list scroll.
 * The height is worked out from the body's position on the page, not on the
 * screen, so a page scrolled by a few pixels can't make it grow and grow.
 */
function useFillScreen(bodyRef, ready) {
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || typeof window === "undefined") return undefined;
    let raf = 0;
    const place = () => {
      raf = 0;
      const sp = scrollParentOf(body.parentElement);
      const spr = sp?.getBoundingClientRect();
      const skip = body.closest(".dtr") ?? body;
      const scrolled = sp ? sp.scrollTop : window.scrollY;
      const top = body.getBoundingClientRect().top + scrolled;
      const bottomEdge = Math.min(window.innerHeight, spr ? spr.bottom : Infinity, fixedEdge(skip, false));
      const h = Math.max(320, Math.round(bottomEdge - top));
      if (body.style.height !== `${h}px`) body.style.height = `${h}px`;
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(place);
    };
    place();
    window.addEventListener("resize", ask);
    // The rows above (search, action bar, filter row) can change height after
    // loading: watch the page and check now and then.
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(ask) : null;
    ro?.observe(document.body);
    const tick = setInterval(ask, 400);
    // While the Doctors bar and search row slide away or back (phone,
    // .dl-topwrap), follow every frame so the panel grows with them smoothly.
    let follow = 0;
    let until = 0;
    const loop = () => {
      place();
      follow = performance.now() < until ? requestAnimationFrame(loop) : 0;
    };
    const onSlide = (e) => {
      if (!e.target?.classList?.contains("dl-topwrap")) return;
      until = performance.now() + 450;
      if (!follow) follow = requestAnimationFrame(loop);
    };
    document.addEventListener("transitionrun", onSlide, true);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (follow) cancelAnimationFrame(follow);
      document.removeEventListener("transitionrun", onSlide, true);
      clearInterval(tick);
      window.removeEventListener("resize", ask);
      ro?.disconnect();
    };
  }, [bodyRef, ready]);
}

const RAIL_OPEN_KEY = "elbrit-doctor-rail-open";
const EDGE_PX = 32; // swipes starting this close to the screen's side are the phone's own
const SWIPE_PX = 44; // a swipe that opens or hides the panel moves at least this far

const CSS = `
.dtr{min-width:0}
.dtr-head{display:flex;align-items:center;gap:3px;min-height:44px;padding:0 6px 0 10px;border-bottom:1px solid #e4e7ec;background:#fff}
.dtr-crumb{flex:1;min-width:0;display:flex;align-items:center;gap:2px;overflow-x:auto;scrollbar-width:none}
.dtr-crumb::-webkit-scrollbar{display:none}
.dtr-crumb button{flex-shrink:0;height:32px;margin:0;padding:0 4px;border:0;background:transparent;font:inherit;font-size:12px;line-height:16px;color:#1a4fd6;font-weight:600;white-space:nowrap;cursor:pointer}
.dtr-crumb button:first-child{padding-left:0}
.dtr-crumb button.dtr-cur{color:#1b2559;font-weight:600;cursor:default}
.dtr-crumb button:focus-visible{outline:2px solid #1a4fd6;outline-offset:-2px;border-radius:6px}
.dtr-body{display:flex;align-items:stretch;min-width:0;overflow:hidden}
.dtr-railbox{flex:none;position:relative;width:58px;height:100%;overflow:hidden;transition:width .28s cubic-bezier(.22,1,.36,1)}
.dtr-shut .dtr-railbox{width:0!important}
.dtr-menu{flex:none;display:grid;place-items:center;width:30px;height:34px;margin:0 0 0 -6px;padding:0;border:0;border-radius:8px;background:transparent;color:#1e2a5a;cursor:pointer}
.dtr-menu:hover{background:#f2f4f7}
.dtr-menu:focus-visible{outline:2px solid #1a4fd6;outline-offset:-2px}
.dtr-menu[aria-expanded="false"]{color:#1a4fd6}
.dtr-rail{position:relative;width:100%;min-width:58px;height:100%;box-sizing:border-box;display:flex;flex-direction:column;border-right:1px solid #e9ecf2;background:#fff;z-index:3}
.dtr-people{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;scrollbar-width:none;-webkit-mask-image:linear-gradient(#000 calc(100% - 16px),transparent);mask-image:linear-gradient(#000 calc(100% - 16px),transparent);padding-bottom:12px}
.dtr-people::-webkit-scrollbar{display:none}
.dtr-main{flex:1;min-width:0;display:flex;flex-direction:column;height:100%}
.dtr-main>*{flex:none}
.dtr-main>.dtr-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.dtr-it{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;width:100%;padding:9px 2px 7px;border:0;background:none;font:inherit;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.dtr-it:hover{background:#f8f9fc}
.dtr-it.dtr-on{background:#eaf1ff}
.dtr-it.dtr-on::after{content:"";position:absolute;right:0;top:0;bottom:0;width:3px;background:#2563eb}
.dtr-it:focus-visible{outline:2px solid #2563eb;outline-offset:-2px}
.dtr-av{position:relative;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#e4e7ec;color:#344054;font-size:11px;font-weight:700;letter-spacing:.02em}
.dtr-av.dtr-all{background:transparent;color:#1e2a5a;font-size:13px;font-weight:800;width:auto;min-width:32px;height:24px}
.dtr-av.dtr-sp{background:#eef1f8;color:#1e2a5a;font-size:9.5px;letter-spacing:0}
.dtr-on .dtr-av.dtr-sp{background:#1e2a5a;color:#fff}
.dtr-av.dtr-vac{background:#fff;border:1px dashed #c9ced8;color:#98a2b3}
.dtr-n{position:absolute;top:-5px;right:-8px;min-width:17px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;border:1.5px solid #fff;background:#e5242b;color:#fff;font-style:normal;font-size:9px;font-weight:800;display:grid;place-items:center;font-variant-numeric:tabular-nums}
.dtr-all .dtr-n{top:-7px;right:-12px}
.dtr-tx{display:flex;flex-direction:column;align-items:center;min-width:0;max-width:100%}
.dtr-tx b{font-size:10.5px;font-weight:700;color:#1e2a5a;line-height:1.25;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dtr-on .dtr-tx b{color:#2563eb}
.dtr-tx small{font-size:10px;color:#5d6779;margin-top:1px}
.dtr-sts{flex:0 1 auto;margin-right:auto;min-width:0;display:flex;align-items:center;gap:0;padding:2px;border-radius:10px;background:#f1f3f8;overflow-x:auto;scrollbar-width:none}
.dtr-sts::-webkit-scrollbar{display:none}
.dtr-st{flex:none;display:flex;align-items:center;gap:3px;height:28px;padding:0 4px 0 2px;border:1px solid transparent;border-radius:8px;background:none;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;white-space:nowrap}
.dtr-st:focus-visible{outline:2px solid #2563eb;outline-offset:1px}
.dtr-st-on{background:#fff;border-color:#d7def0;box-shadow:0 1px 3px rgba(16,24,40,.1)}
.dtr-stn{min-width:20px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:9px;display:grid;place-items:center;font-size:10.5px;font-weight:800;font-variant-numeric:tabular-nums}
.dtr-st-all .dtr-stn{background:#eaecf0;color:#344054}
.dtr-st-all.dtr-st-on .dtr-stn{background:#1e2a5a;color:#fff}
.dtr-st-toplan .dtr-stn{background:#fde8e8;color:#c81e1e}
.dtr-st-toplan.dtr-st-on .dtr-stn{background:#e5242b;color:#fff}
.dtr-st-planned .dtr-stn{background:#e6ebff;color:#3538cd}
.dtr-st-planned.dtr-st-on .dtr-stn{background:#444ce7;color:#fff}
.dtr-st-visited .dtr-stn{background:#dcfae6;color:#067647}
.dtr-st-visited.dtr-st-on .dtr-stn{background:#17b26a;color:#fff}
.dtr-stl{font-size:10.5px;font-weight:600;color:#475467}
.dtr-st-on .dtr-stl{color:#1e2a5a;font-weight:700}
.dtr-pick{margin:0;padding:6px 4px;font-size:11px;line-height:1.35;color:#5d6779;text-align:center}
.dtr-wide .dtr-railbox{width:168px}
.dtr-wide .dtr-rail{min-width:168px}
.dtr-wide .dtr-it{flex-direction:row;justify-content:flex-start;gap:10px;padding:8px 12px;text-align:left}
.dtr-wide .dtr-av.dtr-all{min-width:32px;margin-right:8px}
.dtr-wide .dtr-tx{align-items:flex-start}
.dtr-wide .dtr-tx b{font-size:12px}
.dtr-wide .dtr-tx small{font-size:11px}
.dtr-wide .dtr-head{padding:0 8px 0 4px}
.dtr-wide .dtr-stl{font-size:12px}
.dtr-wide .dtr-pick{font-size:11.5px}
@media (prefers-reduced-motion:no-preference){.dtr-st,.dtr-it{transition:background-color .15s ease,border-color .15s ease}}
`;
