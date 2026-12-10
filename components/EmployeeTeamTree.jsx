"use client";

import React from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Phone, Search, Users, X } from "lucide-react";
import { Sheet } from "@/design-system";

import { connect, loadSeatTeam } from "./features/my-profile/data/employeeApi";

/**
 * The whole team under the signed-in person's seat, for the Employee Profile Card.
 *
 * Built from the Role Profile tree (seat -> parent seat), not Employee.reports_to.
 * On the card it is one row, "Team · N" (N = everyone Active below, all levels).
 * Tapping it opens a sheet (bottom sheet on a phone, centred popup on desktop)
 * that DRILLS DOWN one level at a time, so an SM or GM sees a short flat list at
 * every level instead of one deep indented tree:
 *   - the sheet lists the direct reports; anyone with people under them shows a
 *     "N in team" and a chevron, and tapping them opens their team in the same sheet;
 *   - a back arrow and a trail (Kamal D › Amjath Basha H) lead back up;
 *   - a search box finds anyone in the whole tree by name or employee code.
 * Every person shows name + designation, employee code (with copy) and date of
 * joining, and a call button (no number or location shown). A seat nobody holds
 * shows as "Vacant seat" and still opens if people sit under it. Nobody below
 * (a BE, or no seat) = no row at all.
 *
 * The tree is read once, whole, from our server (see /api/erp/my-employee?kind=team).
 */

const STYLE_ID = "elbrit-employee-team-tree-styles";

function ensureStyles() {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = STYLE_ID;
  el.textContent = `
    .ett { border-top: 1px solid var(--eep-border, #e5e7eb); }
    .ett-head {
      display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box;
      padding: 11px 14px 11px 18px; border: none; background: transparent;
      font: inherit; color: #111827; text-align: left; cursor: pointer;
    }
    .ett-head:hover { background: #f8fafc; }
    .ett-head:focus-visible { outline: 2px solid var(--eep-accent, #2563eb); outline-offset: -2px; }
    .ett-head-icon { color: #9ca3af; display: flex; }
    .ett-head-label { flex: 1 1 auto; font-size: 14px; }
    .ett-count {
      flex: 0 0 auto; min-width: 22px; padding: 1px 7px; border-radius: 999px;
      background: #f1f5f9; color: #475569; font-size: 12px; font-weight: 600; text-align: center;
    }
    .ett-chev { flex: 0 0 auto; color: #9ca3af; display: flex; }
    .ett-note { padding: 10px 18px; font-size: 12.5px; color: #9ca3af; border-top: 1px solid var(--eep-border, #e5e7eb); }

    .etts-titlerow { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .etts-back {
      flex: 0 0 auto; width: 32px; height: 32px; margin: 4px 0 0 -8px; padding: 0; border: none; border-radius: 8px;
      background: transparent; color: #0b1220; display: flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .etts-back:hover { background: #f1f5f9; }
    .etts-title { margin: 4px 0 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; color: #0b1220;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .etts-sub { margin-top: 2px; font-size: 13px; color: #5b6576; }

    .etts-tools { padding: 10px 20px 10px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid #eef0f3; }
    .etts-search {
      display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px;
      border-radius: 10px; background: #f1f5f9; color: #64748b;
    }
    .etts-search input {
      flex: 1 1 auto; min-width: 0; border: none; outline: none; background: transparent;
      font: inherit; font-size: 14.5px; color: #111827;
    }
    .etts-search button { border: none; background: transparent; padding: 0; color: #94a3b8; display: flex; cursor: pointer; }
    .etts-trail { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; font-size: 12.5px; color: #94a3b8; }
    .etts-trail button { border: none; background: transparent; padding: 2px 4px; border-radius: 6px; font: inherit; color: #2563eb; cursor: pointer; }
    .etts-trail button:hover { background: #eff6ff; }
    .etts-trail .etts-here { padding: 2px 4px; color: #475569; font-weight: 600; }

    .etts-body { padding: 0 20px 28px; color: #111827; }
    .etts-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid #f1f3f6; }
    .etts-row:last-child { border-bottom: none; }
    .etts-row.etts-can { cursor: pointer; }
    .etts-av {
      flex: 0 0 auto; width: 40px; height: 40px; border-radius: 50%; overflow: hidden;
      background: #e0e7ff; color: #3730a3; font-size: 15px; font-weight: 600;
      display: flex; align-items: center; justify-content: center;
    }
    .etts-av img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .etts-av.etts-vac { background: #f1f5f9; color: #94a3b8; }
    .etts-who { flex: 1 1 auto; min-width: 0; }
    .etts-name { font-size: 15px; font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .etts-desig { font-size: 12.5px; color: #2563eb; font-weight: 500; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .etts-l2 { font-size: 12.5px; color: #6b7280; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .etts-under { font-size: 12px; color: #94a3b8; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .etts-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #374151; }
    .etts-copy {
      display: inline-flex; align-items: center; justify-content: center; vertical-align: -3px;
      width: 22px; height: 22px; margin: -4px 0 -4px 2px; padding: 0; border: none; border-radius: 6px;
      background: transparent; color: #9ca3af; cursor: pointer;
    }
    .etts-copy:hover { background: #eef2f7; color: #475569; }
    .etts-copy:focus-visible { outline: 2px solid #2563eb; outline-offset: 1px; }
    .etts-copy.etts-copied { color: #16a34a; }
    .etts-vac-name { font-size: 14px; color: #94a3b8; }
    .etts-end { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; }
    .etts-open { display: flex; align-items: center; gap: 2px; color: #64748b; font-size: 12.5px; font-weight: 600; }
    .etts-call {
      flex: 0 0 auto; width: 40px; height: 40px; border-radius: 50%;
      background: #16a34a; color: #fff; display: flex; align-items: center; justify-content: center;
    }
    .etts-call:hover { background: #15803d; }
    .etts-call:focus-visible { outline: 2px solid #16a34a; outline-offset: 2px; }
    .etts-call-gap { flex: 0 0 auto; width: 40px; }
    .etts-empty { padding: 28px 0; text-align: center; font-size: 13.5px; color: #94a3b8; }
  `;
  document.head.appendChild(el);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* "2024-05-03" -> "3 May 2024". */
function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
}

/* Active people in a branch, all levels. */
function headcount(members) {
  return (members || []).reduce((n, m) => n + (m.vacant ? 0 : 1) + headcount(m.team), 0);
}
function vacantCount(members) {
  return (members || []).reduce((n, m) => n + (m.vacant ? 1 : 0) + vacantCount(m.team), 0);
}

/* "32 people · 3 Regional Business Managers · 4 vacant seats" -- the two most common
   designations at this level only, so a mixed back-office team doesn't spill over. */
function summary(members) {
  const people = headcount(members);
  const parts = [`${people} ${people === 1 ? "person" : "people"}`];
  const tiers = new Map();
  for (const m of members) if (!m.vacant && m.designation) tiers.set(m.designation, (tiers.get(m.designation) || 0) + 1);
  for (const [tier, n] of [...tiers].sort((a, b) => b[1] - a[1]).slice(0, 2)) parts.push(`${n} ${tier}${n === 1 ? "" : "s"}`);
  const vac = vacantCount(members);
  if (vac) parts.push(`${vac} vacant seat${vac === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

const keyOf = (m) => `${m.seat}|${m.id}`;
const labelOf = (m) => (m.vacant ? "Vacant seat" : m.name);

/* Everyone in the tree with the chain of people above them (for search and the trail). */
function flatten(members, above = [], out = []) {
  for (const m of members || []) {
    out.push({ member: m, above });
    flatten(m.team, [...above, m], out);
  }
  return out;
}

/* The whole tree, read once and cached per token. */
function useSeatTeam(url, token) {
  const [state, setState] = React.useState({ data: null, error: "" });
  React.useEffect(() => {
    if (!String(token || "").trim()) return undefined;
    let live = true;
    (async () => {
      try {
        const data = await loadSeatTeam(await connect({ url, token }));
        if (live) setState({ data, error: "" });
      } catch {
        if (live) setState({ data: { members: [] }, error: "Couldn't load team" });
      }
    })();
    return () => {
      live = false;
    };
  }, [url, token]);
  return state;
}

/* Clipboard, with the hidden-textarea fallback for http:// hosts and old webviews. */
function copyText(text) {
  const legacy = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {
      /* nothing more to try */
    }
    document.body.removeChild(ta);
  };
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).catch(legacy);
  legacy();
  return Promise.resolve();
}

/* Copy button beside an employee code; flashes a tick. */
function CopyCode({ code }) {
  const [done, setDone] = React.useState(false);
  const timer = React.useRef(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  if (!code) return null;
  return (
    <button
      type="button"
      className={`etts-copy ${done ? "etts-copied" : ""}`}
      aria-label={done ? `${code} copied` : `Copy ${code}`}
      onClick={(e) => {
        e.stopPropagation();
        copyText(code).then(() => {
          setDone(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setDone(false), 1400);
        });
      }}
    >
      {done ? <Check size={13} strokeWidth={2.6} /> : <Copy size={13} strokeWidth={2} />}
    </button>
  );
}

function Avatar({ member }) {
  const [failed, setFailed] = React.useState(false);
  if (member.vacant) return <span className="etts-av etts-vac" aria-hidden="true">–</span>;
  return (
    <span className="etts-av" aria-hidden="true">
      {member.avatarUrl && !failed ? <img src={member.avatarUrl} alt="" onError={() => setFailed(true)} /> : member.name.charAt(0).toUpperCase()}
    </span>
  );
}

/* One person (or empty seat). With people under them the whole row opens their
   team; the copy and call buttons keep their own taps. `under` names who they sit
   under (search results only). */
function Row({ member, under, onOpen, onMemberClick }) {
  const below = headcount(member.team);
  const opens = (member.team || []).length > 0;
  const tap = opens ? () => onOpen(member) : !member.vacant && onMemberClick ? () => onMemberClick(member.id) : null;
  const joined = fmtDate(member.doj);
  return (
    <div
      className={`etts-row ${tap ? "etts-can" : ""}`}
      role={tap ? "button" : undefined}
      tabIndex={tap ? 0 : undefined}
      onClick={tap || undefined}
      onKeyDown={tap ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), tap()) : undefined}
      title={member.seat}
    >
      <Avatar member={member} />
      <div className="etts-who">
        {member.vacant ? (
          <>
            <div className="etts-vac-name">Vacant seat</div>
            <div className="etts-l2">{member.designation ? `${member.designation} · ` : ""}{member.seat}</div>
          </>
        ) : (
          <>
            <div className="etts-name">
              {member.name}
            </div>
            {member.designation ? <div className="etts-desig">{member.designation}</div> : null}
            <div className="etts-l2">
              <span className="etts-code">{member.code}</span>
              <CopyCode code={member.code} />
              {joined ? ` · Joined ${joined}` : ""}
            </div>
          </>
        )}
        {opens ? <div className="etts-under">{below} in team</div> : null}
        {under ? <div className="etts-under">Under {under}</div> : null}
      </div>
      <div className="etts-end">
        {opens ? (
          <span className="etts-open" aria-hidden="true">
            <ChevronRight size={18} strokeWidth={2} />
          </span>
        ) : null}
        {member.phone ? (
          <a className="etts-call" href={`tel:${member.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${member.name}`} onClick={(e) => e.stopPropagation()}>
            <Phone size={18} strokeWidth={2.2} />
          </a>
        ) : (
          <span className="etts-call-gap" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

function TeamSheet({ open, onOpenChange, ownerName, label, members, onMemberClick }) {
  // path = the people drilled into, top first. [] = the signed-in person's own level.
  const [path, setPath] = React.useState([]);
  const [query, setQuery] = React.useState("");
  const bodyRef = React.useRef(null);

  React.useEffect(() => {
    if (!open) {
      setPath([]);
      setQuery("");
    }
  }, [open]);
  React.useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [path]);

  const everyone = React.useMemo(() => flatten(members), [members]);
  const here = path[path.length - 1] || null;
  const list = here ? here.team : members;
  const ownerLabel = ownerName || label;

  const q = query.trim().toLowerCase();
  const hits = q
    ? everyone.filter(({ member: m }) => !m.vacant && (m.name.toLowerCase().includes(q) || String(m.code || "").toLowerCase().includes(q))).slice(0, 50)
    : null;

  const openMember = (m, above) => {
    setPath(above ? [...above, m] : [...path, m]);
    setQuery("");
  };

  return (
    <Sheet.Root open={open} onOpenChange={onOpenChange}>
      <Sheet.Popup style={{ blockSize: "min(88dvh, 52rem)" }}>
        <Sheet.Header>
          <div className="etts-titlerow">
            {here && !hits ? (
              <button type="button" className="etts-back" aria-label="Back" onClick={() => setPath(path.slice(0, -1))}>
                <ChevronLeft size={22} strokeWidth={2.2} />
              </button>
            ) : null}
            <Sheet.Title className="etts-title">{`${here && !hits ? labelOf(here) : ownerLabel}'s team`}</Sheet.Title>
          </div>
          <Sheet.Description className="etts-sub">
            {hits ? `${hits.length} match${hits.length === 1 ? "" : "es"} in ${headcount(members)} people` : summary(list)}
          </Sheet.Description>
          <Sheet.Close />
        </Sheet.Header>

        <Sheet.Toolbar className="etts-tools">
          <label className="etts-search">
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or employee code" aria-label="Search team" />
            {query ? (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={16} strokeWidth={2} />
              </button>
            ) : null}
          </label>
          {path.length && !hits ? (
            <nav className="etts-trail" aria-label="Team levels">
              <button type="button" onClick={() => setPath([])}>
                {ownerLabel}
              </button>
              {path.map((m, i) => (
                <React.Fragment key={keyOf(m)}>
                  <ChevronRight size={13} strokeWidth={2} aria-hidden="true" />
                  {i === path.length - 1 ? (
                    <span className="etts-here">{labelOf(m)}</span>
                  ) : (
                    <button type="button" onClick={() => setPath(path.slice(0, i + 1))}>
                      {labelOf(m)}
                    </button>
                  )}
                </React.Fragment>
              ))}
            </nav>
          ) : null}
        </Sheet.Toolbar>

        <Sheet.Body className="etts-body" ref={bodyRef}>
          {hits ? (
            hits.length ? (
              hits.map(({ member, above }) => (
                <Row
                  key={keyOf(member)}
                  member={member}
                  under={above.length ? labelOf(above[above.length - 1]) : ownerLabel}
                  onOpen={(m) => openMember(m, above)}
                  onMemberClick={onMemberClick}
                />
              ))
            ) : (
              <div className="etts-empty">No one in your team matches “{query.trim()}”</div>
            )
          ) : (
            list.map((m) => <Row key={keyOf(m)} member={m} onOpen={(x) => openMember(x)} onMemberClick={onMemberClick} />)
          )}
        </Sheet.Body>
      </Sheet.Popup>
    </Sheet.Root>
  );
}

export default function EmployeeTeamTree({ url, token, ownerName = "", label = "Team", defaultOpen = false, onMemberClick }) {
  ensureStyles();
  const [open, setOpen] = React.useState(defaultOpen);
  const { data, error } = useSeatTeam(url, token);
  const members = data?.members || [];
  const count = data?.count ?? headcount(members);

  if (error) return <div className="ett-note">{error}</div>;
  if (!members.length) return null; // BE, no seat, or still loading: nothing

  return (
    <div className="ett">
      <button type="button" className="ett-head" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="ett-head-icon" aria-hidden="true">
          <Users size={17} strokeWidth={1.9} />
        </span>
        <span className="ett-head-label">{label}</span>
        {count ? <span className="ett-count">{count}</span> : null}
        <span className="ett-chev" aria-hidden="true">
          <ChevronRight size={16} strokeWidth={2} />
        </span>
      </button>
      <TeamSheet
        open={open}
        onOpenChange={setOpen}
        ownerName={ownerName}
        label={label}
        members={members}
        onMemberClick={onMemberClick}
      />
    </div>
  );
}
