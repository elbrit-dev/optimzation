'use client';

/* Service approval on the drill layout (15 Dec 2026, the user: "use the drill
 * layout" -- the Primary side-bar pieces in components/features/drill).
 *
 *   Team › HQ › Person › Services. The side bar lists what is inside where
 *   you are, with how many need you; a tap (or the path) moves there. A card
 *   opens in place to its services; a service opens the detail (the peek
 *   card on a phone, the column beside on a desktop).
 *
 *   Status (Needs you / In approval / Approved / Rejected / All) stays with
 *   you as you move; the summary is what you are looking at: amount,
 *   services, doctors, how many need you. With nothing here in a status, it
 *   says where there is instead of an empty page.
 *
 * All rows are read once by ServiceWorkspace (client.list()); each level is
 * worked out from them here, so a move never waits on the ERP. A page knows
 * only ids; the rows themselves come through SvcCtx. */

import { createContext, memo, useContext, useEffect, useMemo, useState } from 'react';
import { Drill, useDrill, useDrillContext } from '../../../../../components/features/drill';
import ui from '../../../../../components/features/drill/Drill.module.css';
import { APPROVED, CATS, REJECTED, REWORK, WAITING, budgetView, cmp, short, statusOf, wait } from '../data/workflow';

/* ₹12.7L / ₹1.2Cr / ₹65k: for the narrow side list. */
const compact = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(v >= 1e8 ? 0 : 1)}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)}L`;
  if (v >= 1e3) return `₹${Math.round(v / 1e3)}k`;
  return `₹${v}`;
};

const SvcCtx = createContext(null);
const sum = (a) => a.reduce((s, e) => s + e.amount, 0);
const BLUE = '#1d4ed8';
const AV_NEED = ['#dbeafe', BLUE];
const AV_NONE = ['#eef2f6', '#344054'];
const ROLE_RANK = { SM: 0, ZSM: 0, RBM: 1, ABM: 2, BE: 3 };

/* Person ids -> names, for the path (a level's name() gets the id only). */
const NAMES = new Map();

/* ---- the pages, from the rows ---- */

const inPath = (path) => (e) => (path[0] == null || e.dept === path[0]) && (path[1] == null || e.hq === path[1]) && (path[2] == null || e.by === path[2]);
const DIM = [(e) => e.dept, (e) => e.hq, (e) => e.by];

function unitsOf(rows, depth, env) {
  const m = new Map();
  rows.forEach((e) => {
    const k = DIM[depth](e) || '';
    if (!m.has(k)) m.set(k, { name: k, ids: [], v: 0, need: 0, docs: new Set(), oldest: null, role: e.byRole, label: depth === 2 ? e.byName : k });
    const u = m.get(k);
    u.ids.push(e.id);
    u.v += e.amount;
    if (env.needs(e)) u.need += 1;
    u.docs.add(e.doctorId);
    if (!u.oldest || String(e.lastAt) < String(u.oldest)) u.oldest = e.lastAt;
    if (depth === 2) NAMES.set(k, e.byName || k);
  });
  return [...m.values()].map((u) => ({ ...u, n: u.ids.length, docs: u.docs.size }));
}

function pageOf(path, env) {
  const rows = env.rows.filter(inPath(path));
  const total = { n: rows.length, v: sum(rows), need: rows.filter(env.needs).length, docs: new Set(rows.map((e) => e.doctorId)).size, oldest: rows.reduce((o, e) => (!o || String(e.lastAt) < String(o) ? e.lastAt : o), null) };
  const kids = path.length < 3
    ? unitsOf(rows, path.length, env)
    : rows.map((e) => ({ name: e.id, ids: [e.id], n: 1, v: e.amount, need: env.needs(e) ? 1 : 0, docs: 1, oldest: e.lastAt, cat: e.category, date: e.date, doctorAvg: e.doctorAvg }));
  // Where this person starts: one team (an RBM) opens on its HQs, one HQ on its people.
  if (!path.length) {
    const all = env.all;
    const depts = [...new Set(all.map((e) => e.dept))];
    const hqs = [...new Set(all.map((e) => e.hq))];
    return { kids, total, one: { dept: depts.length === 1 ? depts[0] : null, hq: depts.length === 1 && hqs.length === 1 ? hqs[0] : null } };
  }
  return { kids, total };
}
const fetchPage = (path, env) => Promise.resolve(pageOf(path, env));
const startPath = (root) => (root?.one?.hq != null ? [root.one.dept, root.one.hq] : root?.one?.dept != null ? [root.one.dept] : []);

/* Short facts on one line, " · " between them (real text, not a CSS
   pseudo-element: it must read right even where the styles lag behind). */
function Facts({ className, items }) {
  const list = items.filter(Boolean);
  return (
    <span className={className}>
      {list.map((x, i) => <span key={i}>{i ? <i className="sep"> · </i> : null}{x}</span>)}
    </span>
  );
}

/* ---- the levels ---- */

/* An HQ by its place: "HQ-Coimbatore" → "Coimbatore" (the prefix says nothing
   here), and its circle by the code people say (CBE, TRY). */
const hqName = (h) => String(h || '').replace(/^HQ[-\s]+/i, '').trim();
/* Everyday city codes for the HQ circles (Coimbatore → CBE), else initials. */
const PLACES = { coimbatore: 'CBE', chennai: 'CHE', madurai: 'MDU', trichy: 'TRY', tiruchirappalli: 'TRY', tirunelveli: 'TEN', salem: 'SLM', erode: 'ERD', tiruppur: 'TUP', vellore: 'VLR', thanjavur: 'TJV', nagercoil: 'NCJ', tuticorin: 'TCR', thoothukudi: 'TCR', bengaluru: 'BLR', bangalore: 'BLR', mysuru: 'MYS', mysore: 'MYS', mangaluru: 'MLR', mangalore: 'MLR', hubli: 'HBX', hyderabad: 'HYD', vijayawada: 'VGA', kochi: 'KOC', cochin: 'KOC', ernakulam: 'KOC', kozhikode: 'KOZ', calicut: 'KOZ', thiruvananthapuram: 'TRV', trivandrum: 'TRV', puducherry: 'PY', pondicherry: 'PY' };
const placeCode = (name) => PLACES[String(name || '').toLowerCase().split(/[\s-]+/)[0]] || null;
const initials = (s) => String(s || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '·';
const unitLabel = (kid, depth) => (depth === 0 ? short(kid.name) || 'No team' : depth === 1 ? hqName(kid.name) || 'No HQ' : kid.label || kid.name);
const railOf = (depth) => (kid, ctx) => {
  const label = unitLabel(kid, depth);
  const pending = ctx.env.tab === ctx.env.needTab;
  return {
    label,
    initials: (depth === 1 && placeCode(label)) || initials(label),
    value: pending || !kid.need ? String(kid.n) : `${kid.need} · ${kid.n}`,
    color: kid.need ? BLUE : '#344054',
    avatar: kid.need ? AV_NEED : AV_NONE,
  };
};
const nameHere = (path) => (path[2] != null ? NAMES.get(path[2]) || path[2] : path[1] != null ? hqName(path[1]) || 'No HQ' : path[0] != null ? short(path[0]) || 'No team' : 'All teams');
const railTop = (ctx) => ({ label: nameHere(ctx.path), short: 'All', value: ctx.data?.total ? compact(ctx.data.total.v) : '', color: '#344054' });

/* The band on top (the design's header): where everything here stands --
   approved / in approval / sent back / rejected as one bar, how much of the
   money is approved, and doctors. Every status, not only the one picked: it
   is the scope's picture. How many need you sits on the path row. */
function summary(ctx) {
  const all = ctx.env.all.filter(inPath(ctx.path));
  if (!all.length) return null;
  const by = (fn) => all.filter(fn);
  const ok = by((e) => e.state === APPROVED);
  const flow = by((e) => WAITING.includes(e.state));
  const back = by((e) => e.state === REWORK);
  const rej = by((e) => e.state === REJECTED);
  const docs = new Set(all.map((e) => e.doctorId)).size;
  const seg = (list, c, t) => (list.length ? <span key={t} style={{ flexGrow: list.length, background: c }} title={`${list.length} ${t}`} /> : null);
  return (
    <section className="dsv-band" aria-label={`${nameHere(ctx.path)}: where it stands`}>
      <div className="bar" aria-hidden="true">
        {seg(ok, '#16A34A', 'approved')}{seg(flow, '#F59E0B', 'in approval')}{seg(back, '#CBD5E1', 'sent back')}{seg(rej, '#EF4444', 'rejected')}
      </div>
      <div className="line">
        <Facts className="facts" items={[
          <span key="a"><i className="dot" style={{ background: '#16A34A' }} /><b>{ok.length}</b> of {all.length} approved</span>,
          <span key="m"><b>{cmp(sum(ok))}</b> of {compact(sum(all))}</span>,
          <span key="d"><b>{docs}</b> doctor{docs === 1 ? '' : 's'}</span>,
        ]} />
      </div>
    </section>
  );
}

const unitSorts = [
  ['need', 'Most waiting on you', (a, b) => b.need - a.need || b.v - a.v],
  ['amount', 'Highest amount', (a, b) => b.v - a.v],
  ['wait', 'Oldest waiting', (a, b) => String(a.oldest).localeCompare(String(b.oldest))],
  ['az', 'A–Z', (a, b) => String(a.label || a.name).localeCompare(String(b.label || b.name))],
];
// People: SMs, then RBMs, then ABMs (the prototype), then by name.
const peopleSorts = [
  ['role', 'By role', (a, b) => (ROLE_RANK[a.role] ?? 9) - (ROLE_RANK[b.role] ?? 9) || String(a.label).localeCompare(String(b.label))],
  ...unitSorts,
];
const needChip = (ctx) => (ctx.env.tab === ctx.env.needTab ? [] : [['need', ctx.env.needWord.replace(/^./, (c) => c.toUpperCase()), (k) => k.need > 0]]);
const unitCard = (depth) => function unitCardOf(kid, ctx) { return <UnitCard kid={kid} ctx={ctx} depth={depth} />; };
const emptyText = (ctx) => `No services ${ctx.env.tabLabel.toLowerCase()} in ${nameHere(ctx.path)}`;

const LEVELS = [
  { id: 'teams', railLabel: 'Teams', name: (n) => short(n) || 'No team', fetch: fetchPage, railTop, rail: railOf(0), summary, sorts: unitSorts, card: unitCard(0), empty: emptyText },
  { id: 'hqs', railLabel: 'HQs', name: (n) => hqName(n) || 'No HQ', fetch: fetchPage, railTop, rail: railOf(1), summary, sorts: unitSorts, card: unitCard(1), empty: emptyText },
  { id: 'people', railLabel: 'People', name: (n) => NAMES.get(n) || n, fetch: fetchPage, railTop, rail: railOf(2), summary, sorts: peopleSorts, card: unitCard(2), empty: emptyText },
  {
    id: 'services', railFrom: 'parent', fetch: fetchPage, summary,
    chips: (ctx) => [
      ...needChip(ctx),
      ...CATS.filter((c) => ctx.data?.kids?.some((k) => k.cat === c)).map((c) => [c, c, (k) => k.cat === c]),
    ],
    sorts: [
      ['wait', 'Oldest waiting', (a, b) => String(a.oldest).localeCompare(String(b.oldest))],
      ['amount', 'Highest amount', (a, b) => b.v - a.v],
      ['roi', 'Biggest doctors', (a, b) => (b.doctorAvg || 0) - (a.doctorAvg || 0)],
      ['date', 'Newest service', (a, b) => String(b.date).localeCompare(String(a.date))],
    ],
    card: (kid) => <ServiceSlot id={kid.name} />,
    // the last level: one flat list, no group heads
    empty: emptyText,
  },
];

/* ---- cards ---- */

/* A small icon per kind of service (the design's rows). */
const CAT_ICON = {
  Cash: ['#15803D', 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM6 10v4M18 10v4'],
  EMI: ['#1D4ED8', 'M3 6h18v12H3zM3 10h18M7 15h4'],
  Bookings: ['#7C3AED', 'M5 17h14l-1.5-6.5A2 2 0 0 0 15.6 9H8.4a2 2 0 0 0-1.9 1.5zM7 17v2M17 17v2M8 13h1M15 13h1'],
  Gift: ['#DB2777', 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-3-5-3-5-1s5 1 5 1Zm0 0c2-3 5-3 5-1s-5 1-5 1Z'],
  Utilities: ['#B45309', 'M13 2 4 14h7l-1 8 9-12h-7z'],
};
function CatIcon({ cat }) {
  const d = (CAT_ICON[cat] || [null, 'M4 4h16v16H4z'])[1];
  // One quiet colour for every kind: line icons, never read as emoji.
  return <svg className="ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#667085" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label={cat || 'Service'} role="img"><path d={d} /></svg>;
}
const CHECK = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;
const DASH = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>;
const CLIP = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>;
const FLAG = <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H7v9z" /></svg>;
/* What to look twice at, in red / amber: the ones that decide. */
function flagsOf(e) {
  const out = [];
  const b = budgetView(e);
  if (b?.over) out.push(['red', 'Over budget']);
  else if (b?.noBudget) out.push(['amber', 'No budget set']);
  if (!e.doctorAvg) out.push(['red', 'No sales from doctor']);
  if (e.resubmitted) out.push(['amber', 'Resubmitted']);
  return out;
}

/* One service: tick · doctor and amount · kind, service and who · the wait
   on the right · its flags. A tap opens it (the peek card / the column). */
const ServiceRow = memo(function ServiceRow({ e, who, on, focus, can, onTick, onOpen, status }) {
  const flags = flagsOf(e);
  const st = status ? statusOf(e) : null;
  return (
    <div className={'dsv-srow' + (focus ? ' focus' : on ? ' sel' : '') + (can ? '' : ' notick')} data-row={e.id} onClick={() => onOpen(e)}>
      {can ? (
        <button type="button" className="tick" aria-label={`Tick ${e.doctorName}`} aria-pressed={on} onClick={(ev) => { ev.stopPropagation(); onTick(e.id); }}>
          <span className={'dsv-tickbox' + (on ? ' on' : '')} aria-hidden="true">{on ? CHECK : null}</span>
        </button>
      ) : null}
      <div className="body">
        <div className="r1"><b className="doc">{e.doctorName}</b><b className="amt">{cmp(e.amount)}</b></div>
        <div className="r2">
          <span className="what"><CatIcon cat={e.category} />{e.service}{who ? <span className="who"> · {e.byName}</span> : null}{e.att ? <span className="att" title="Bill attached" aria-label="Bill attached">{CLIP}</span> : null}</span>
          <span className="age">{wait(e.lastAt)}</span>
        </div>
        {flags.length || st ? (
          <div className="r3">
            {st ? <span className="st" style={{ color: st.fg, background: st.bg }}>{st.label}</span> : null}
            {flags.map(([t, l]) => <span key={l} className={'flag ' + t}>{FLAG}{l}</span>)}
          </div>
        ) : null}
      </div>
    </div>
  );
});

function useRowProps() {
  const s = useContext(SvcCtx);
  return (e) => ({
    e,
    who: s.showWho,
    on: !!s.sel[e.id],
    focus: s.focusId === e.id,
    can: s.selectable(e),
    onTick: s.tick,
    onOpen: s.onOpen,
    // Off the "needs you" tab the rows are of every stage: say which.
    status: s.showStatus,
  });
}

function ServiceSlot({ id }) {
  const s = useContext(SvcCtx);
  const props = useRowProps();
  const e = s.byId.get(id);
  return e ? <ServiceRow {...props(e)} /> : null;
}

/* A box that ticks every service given that may be ticked; again, unticks. */
function TickBox({ rows, label, text = false }) {
  const s = useContext(SvcCtx);
  const ids = rows.filter(s.selectable).map((e) => e.id);
  if (!ids.length) return null;
  const on = ids.every((id) => s.sel[id]);
  const some = !on && ids.some((id) => s.sel[id]);
  return (
    <button type="button" className={'dsv-tickall' + (text ? '' : ' bare')} aria-pressed={on} aria-label={`${on ? 'Untick' : 'Tick'} ${label} (${ids.length})`}
      onClick={(ev) => { ev.stopPropagation(); s.setSel((p) => { const n = { ...p }; ids.forEach((id) => { if (on) delete n[id]; else n[id] = true; }); return n; }); }}>
      {text ? <span className="long">{on ? 'Untick all' : 'Select all'} {ids.length}</span> : null}
      <span className={'dsv-tickbox' + (on ? ' on' : some ? ' some' : '')} aria-hidden="true">{on ? CHECK : some ? DASH : null}</span>
    </button>
  );
}

const SHOW = 3;
/* A team / HQ / person: one line (tick · name · need you · amount ·
   chevron), a quiet line under it; open, its services as rows, the first
   three and "Show N more". The side list moves you there; this opens here. */
const UnitCard = memo(function UnitCard({ kid, ctx, depth }) {
  const s = useContext(SvcCtx);
  const props = useRowProps();
  const [all, setAll] = useState(false);
  const label = unitLabel(kid, depth);
  const rows = kid.ids.map((id) => s.byId.get(id)).filter(Boolean).sort((a, b) => String(a.lastAt).localeCompare(String(b.lastAt)));
  const shown = all ? rows : rows.slice(0, SHOW);
  return (
    <article className="dsv-ucard" data-open={ctx.open ? '1' : '0'}>
      <div className="head">
        <TickBox rows={rows} label={label} />
        <button type="button" className="toggle" aria-expanded={ctx.open} onClick={ctx.toggle}>
          <span className="top">
            <span className="nm">{depth === 2 && kid.role ? <span className="dsv-role">{kid.role}</span> : null}{label}</span>
            <span className="amt">{cmp(kid.v)}</span>
            <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </span>
          <Facts className="sub" items={[
            kid.need ? <b key="n" className="need">{kid.need} {ctx.env.needWord}</b> : null,
            `${kid.n} service${kid.n === 1 ? '' : 's'}`,
            `${kid.docs} doctor${kid.docs === 1 ? '' : 's'}`,
            kid.oldest ? `oldest ${wait(kid.oldest)}` : null,
          ]} />
        </button>
      </div>
      {ctx.open ? (
        <div className="rows">
          {shown.map((e) => <ServiceRow key={e.id} {...props(e)} />)}
          {rows.length > SHOW ? (
            <button type="button" className="more" onClick={() => setAll((x) => !x)}>
              {all ? 'Show less' : `Show ${rows.length - SHOW} more`}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: all ? 'rotate(180deg)' : undefined }}><path d="M6 9l6 6 6-6" /></svg>
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
});

/* Filter chips (Need you, the kinds) only when there is more than All. */
function FilterChips() {
  const d = useDrillContext();
  return d.chips.length > 1 ? <Drill.Chips sort={false} /> : null;
}

/* How many need you where you are (every status), on the path row. */
function NeedCount() {
  const d = useDrillContext();
  const { env } = d.ctx;
  const n = env.all.filter(inPath(d.path)).filter(env.needs).length;
  return n ? <span className="dsv-pathneed" title={`${n} ${env.needWord} here`}><i />{n}<span className="w"> {env.needWord}</span></span> : null;
}

/* The path row: side list · path · Select all · reload from the ERP. */
function PathRow({ scopeRows, onReload }) {
  const d = useDrillContext();
  return (
    <Drill.Path>
      <Drill.RailToggle />
      <Drill.Crumbs />
      <NeedCount />
      <TickBox rows={scopeRows} label="all here" text />
      <button type="button" className="dsv-reload" onClick={onReload} aria-label="Reload from ERP" title="Reload">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-spin={d.busy ? '1' : '0'}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>
      </button>
    </Drill.Path>
  );
}

/* ---- pieces of this page inside the drill ---- */

function StatusRow({ tabs, tabKey, onTab, needTab }) {
  return (
    <div className={ui.chips} role="group" aria-label="Status">
      {tabs.map((t) => (
        <button type="button" key={t.key} className={ui.chip} aria-pressed={t.key === tabKey}
          onClick={() => onTab(t.key)}>
          {t.label}<b className={t.key === needTab && t.n ? 'dsv-hotcount' : undefined}>{t.n}</b>
        </button>
      ))}
      <Drill.Sort />
    </div>
  );
}

function SearchBox({ value, onChange }) {
  return (
    <label className={ui.search}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Search doctor, service, person" aria-label="Search services" />
    </label>
  );
}

/* Nothing here in this status: where there is -- the nearest level up the
   path that has some (never above where this person starts), and the other
   statuses here. */
function Elsewhere({ tabs, tabKey, onTab, rows }) {
  const d = useDrillContext();
  const cur = tabs.find((t) => t.key === tabKey);
  const word = cur ? cur.label.toLowerCase() : '';
  const startLen = d.path.length - (d.crumbs.length - 1);
  let up = null;
  for (let i = d.crumbs.length - 2; i >= 0 && !up; i -= 1) {
    const n = rows.filter(inPath(d.path.slice(0, startLen + i))).length;
    if (n) up = { n, label: d.crumbs[i].label, onClick: d.crumbs[i].onClick };
  }
  const others = tabs.filter((t) => t.key !== tabKey && t.key !== 'all' && t.n > 0);
  return (
    <div className="dsv-elsewhere">
      <b>Nothing {word} here</b>
      {up ? <button type="button" onClick={up.onClick}>{up.n} {word} in {up.label}</button> : null}
      {others.map((t) => <button type="button" key={t.key} onClick={() => onTab(t.key)}>{t.n} {t.label.toLowerCase()} here</button>)}
    </div>
  );
}

/* Keeps the workspace told where the drill is, so its list (J / K, the peek
   card's next / previous, Tick all) is the same services. */
function PathReporter({ onPath }) {
  const d = useDrillContext();
  const key = d.path.join('\u0001');
  useEffect(() => { onPath(d.path); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/* Tells the workspace the services in the order the list shows them --
   cards in the drill's sort, each card's services oldest first -- so the
   detail opens on the top one and next / previous walk the list as seen
   (the user, 16 Dec 2026: the detail showed a doctor not on top of the list). */
function OrderReporter({ onOrder }) {
  const d = useDrillContext();
  const s = useContext(SvcCtx);
  const ids = useMemo(() => d.list.flatMap((k) => (k.ids || [k.name]).map((id) => s.byId.get(id)).filter(Boolean)
    .sort((a, b) => (k.ids && k.ids.length > 1 ? String(a.lastAt).localeCompare(String(b.lastAt)) : 0))
    .map((e) => e.id)), [d.list, s.byId]);
  const key = ids.join('\u0001');
  useEffect(() => { if (onOrder) onOrder(ids); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/* ---- the view ---- */
/* Props from ServiceWorkspace: the rows (`rows` in the status picked, `all`
   every status), the status tabs, the ticks, onOpen(e) (peek / column),
   focusId (the one open), onReload (read the ERP again). */

export function ServiceDrill({
  rows, all, version, viewer, needs, tab, tabs, onTab, needTab = 'pending', needWord = 'need you',
  search, onSearch, sel, setSel, selectable, scopeRows, onPath, onOrder, onOpen, focusId, onReload, onError,
}) {
  const tabLabel = (tabs.find((t) => t.key === tab) || tabs[0]).label;
  const env = useMemo(() => ({ rows, all, needs, tab, tabLabel, viewer, needTab, needWord }), [rows, all, needs, tab, tabLabel, viewer, needTab, needWord]);
  const drill = useDrill({
    levels: LEVELS,
    env,
    envKey: `${version}|${tab}|${search}`,
    start: startPath,
    rootLabel: 'All teams',
    cacheTag: 'svc1',
    freshMs: 0,
    prefetch: 0,
    onError,
  });
  const byId = useMemo(() => new Map(all.map((e) => [e.id, e])), [all]);
  const tick = useMemo(() => (id) => setSel((p) => { const n = { ...p }; if (n[id]) delete n[id]; else n[id] = true; return n; }), [setSel]);
  // On a person's own page the "· name" on each row says nothing new.
  const showWho = drill.path.length < 3;
  const showStatus = tab !== needTab;
  const svc = useMemo(() => ({ byId, sel, setSel, tick, selectable, onOpen, focusId, showWho, showStatus }), [byId, sel, setSel, tick, selectable, onOpen, focusId, showWho, showStatus]);
  return (
    <SvcCtx.Provider value={svc}>
      <Drill value={drill} railKey="svc.rail" errorText="Could not show the services" onError={onError}>
        <PathReporter onPath={onPath} />
        <OrderReporter onOrder={onOrder} />
        <PathRow scopeRows={scopeRows} onReload={onReload} />
        <Drill.Body>
          <Drill.Rail />
          <Drill.Main>
            {/* no Drill.Mini: its pinned line repeated the path (the user, 15 Dec) */}
            <Drill.Summary />
            <StatusRow tabs={tabs} tabKey={tab} onTab={onTab} needTab={needTab} />
            <SearchBox value={search} onChange={onSearch} />
            {drill.list.length ? <FilterChips /> : null}
            {drill.status === 'ready' && !drill.total
              ? <Elsewhere tabs={tabs} tabKey={tab} onTab={onTab} rows={rows} />
              : <Drill.List />}
          </Drill.Main>
        </Drill.Body>
      </Drill>
    </SvcCtx.Provider>
  );
}
