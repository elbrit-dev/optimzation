"use client";

import React from "react";
import { ChevronRight, Users } from "lucide-react";

import { connect, loadTeamLevel } from "./features/my-profile/data/employeeApi";

/**
 * The reporting tree under one employee, for the Employee Profile Card.
 *
 * Collapsed to a single "Team · N" row; opening it lists the people who report
 * to this employee, and anyone with their own team opens the same way. Each
 * level is read only when opened, so a BE (nobody under them) costs one empty
 * read and renders NOTHING.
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
    .ett-chev { flex: 0 0 auto; color: #9ca3af; transition: transform .15s ease; display: flex; }
    .ett-chev.ett-open { transform: rotate(90deg); }
    .ett-body { padding: 0 8px 8px 8px; max-height: 420px; overflow-y: auto; }
    .ett-list { list-style: none; margin: 0; padding: 0; }
    .ett-list .ett-list { margin-left: 18px; border-left: 1px dashed #e2e8f0; padding-left: 4px; }
    .ett-row {
      display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box;
      padding: 6px 8px; border: none; border-radius: 8px; background: transparent;
      font: inherit; text-align: left; color: inherit;
    }
    .ett-row.ett-can { cursor: pointer; }
    .ett-row.ett-can:hover { background: #f8fafc; }
    .ett-row:focus-visible { outline: 2px solid var(--eep-accent, #2563eb); outline-offset: -2px; }
    .ett-row .ett-chev { width: 14px; }
    .ett-av {
      flex: 0 0 auto; width: 28px; height: 28px; border-radius: 50%; overflow: hidden;
      background: #e0e7ff; color: #3730a3; font-size: 12px; font-weight: 600;
      display: flex; align-items: center; justify-content: center;
    }
    .ett-av img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ett-av.ett-off { background: #f1f5f9; color: #94a3b8; }
    .ett-who { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
    .ett-name { font-size: 13.5px; color: #111827; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ett-name.ett-off { color: #94a3b8; }
    .ett-sub { font-size: 11.5px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ett-tag { flex: 0 0 auto; font-size: 11px; color: #b45309; background: #fef3c7; border-radius: 6px; padding: 1px 6px; }
    .ett-note { padding: 6px 10px; font-size: 12.5px; color: #9ca3af; }
    .ett-sk { display: block; height: 12px; margin: 10px 10px; border-radius: 6px;
      background: linear-gradient(90deg, #eef0f3 25%, #f6f7f9 50%, #eef0f3 75%); background-size: 200% 100%;
      animation: ett-shimmer 1.3s ease-in-out infinite; }
    @keyframes ett-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
    @media (prefers-reduced-motion: reduce) { .ett-chev { transition: none; } .ett-sk { animation: none; } }
  `;
  document.head.appendChild(el);
}

/* One level, read when first needed and cached per token. */
function useLevel(url, token, managerId, enabled) {
  const [state, setState] = React.useState({ rows: null, error: "" });
  React.useEffect(() => {
    if (!enabled || !managerId || !String(token || "").trim()) return undefined;
    let live = true;
    (async () => {
      try {
        const rows = await loadTeamLevel(await connect({ url, token }), managerId);
        if (live) setState({ rows, error: "" });
      } catch (e) {
        if (live) setState({ rows: [], error: e?.status === 403 ? "Not allowed to see this team" : "Couldn't load team" });
      }
    })();
    return () => {
      live = false;
    };
  }, [url, token, managerId, enabled]);
  return state;
}

function Avatar({ member }) {
  const [failed, setFailed] = React.useState(false);
  const off = !member.active;
  return (
    <span className={`ett-av ${off ? "ett-off" : ""}`} aria-hidden="true">
      {member.avatarUrl && !failed ? (
        <img src={member.avatarUrl} alt="" onError={() => setFailed(true)} />
      ) : (
        member.name.charAt(0).toUpperCase()
      )}
    </span>
  );
}

function Level({ url, token, managerId, onMemberClick }) {
  const { rows, error } = useLevel(url, token, managerId, true);
  if (!rows) return <span className="ett-sk" style={{ width: "60%" }} />;
  if (error) return <div className="ett-note">{error}</div>;
  if (!rows.length) return <div className="ett-note">No one reports here</div>;
  return (
    <ul className="ett-list">
      {rows.map((m) => (
        <Member key={m.id} member={m} url={url} token={token} onMemberClick={onMemberClick} />
      ))}
    </ul>
  );
}

function Member({ member, url, token, onMemberClick }) {
  const [open, setOpen] = React.useState(false);
  const canOpen = member.hasTeam;
  const sub = [member.designation, member.hq].filter(Boolean).join(" · ");
  const click = () => {
    if (canOpen) setOpen((o) => !o);
    onMemberClick?.(member.id);
  };
  return (
    <li>
      <button
        type="button"
        className={`ett-row ${canOpen || onMemberClick ? "ett-can" : ""}`}
        aria-expanded={canOpen ? open : undefined}
        onClick={click}
        tabIndex={canOpen || onMemberClick ? 0 : -1}
        title={member.seat || member.name}
      >
        <span className={`ett-chev ${open ? "ett-open" : ""}`} aria-hidden="true">
          {canOpen ? <ChevronRight size={14} strokeWidth={2} /> : null}
        </span>
        <Avatar member={member} />
        <span className="ett-who">
          <span className={`ett-name ${member.active ? "" : "ett-off"}`}>{member.name}</span>
          {sub ? <span className="ett-sub">{sub}</span> : null}
        </span>
        {!member.active ? <span className="ett-tag">{member.status}</span> : null}
        {member.teamCount ? <span className="ett-count">{member.teamCount}</span> : null}
      </button>
      {open ? <Level url={url} token={token} managerId={member.id} onMemberClick={onMemberClick} /> : null}
    </li>
  );
}

export default function EmployeeTeamTree({ url, token, employeeId, label = "Team", defaultOpen = false, onMemberClick }) {
  ensureStyles();
  const [open, setOpen] = React.useState(defaultOpen);
  // The first level is read up front: it decides whether the row shows at all.
  const { rows } = useLevel(url, token, employeeId, true);
  const count = (rows || []).filter((m) => m.active).length;

  if (!rows || !rows.length) return null; // BE, or still loading: nothing

  return (
    <div className="ett">
      <button type="button" className="ett-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ett-head-icon" aria-hidden="true">
          <Users size={17} strokeWidth={1.9} />
        </span>
        <span className="ett-head-label">{label}</span>
        {count ? <span className="ett-count">{count}</span> : null}
        <span className={`ett-chev ${open ? "ett-open" : ""}`} aria-hidden="true">
          <ChevronRight size={16} strokeWidth={2} />
        </span>
      </button>
      {open ? (
        <div className="ett-body">
          <ul className="ett-list">
            {rows.map((m) => (
              <Member key={m.id} member={m} url={url} token={token} onMemberClick={onMemberClick} />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
