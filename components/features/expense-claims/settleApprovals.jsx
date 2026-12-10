"use client";

/* Settlement approvals, redesigned (8 Dec 2026, the user's "Elbrit Settlement
 * Approvals" design; UI first, functions to follow). One page for every
 * approver -- ABM up to the CEO -- and the IT overview:
 *
 *   group row      "All" (a pile of the three groupings: team / person / day,
 *                  tap for the menu) then one circle per group with its count
 *   banner         "N of M approved", a progress bar, the advance requests line
 *   status chips   All / Need you / In chain / Flagged / Approved / Rejected
 *   list           a card per group (All) or the chosen group; inside, the
 *                  bills sub-grouped by type / team / person / day, each sub
 *                  group with "Approve N", each bill with Reject
 *   approve bar    sticky: how many wait on you, "Approve N" -> the bulk sheet
 *   sheets         a bill (photo, chain, check, Approve / Reject with a reason),
 *                  the advance requests, one advance, bulk approve
 *
 * Data: the Settlement API queue (waiting / team / decided) or, for the CEO,
 * his batches flattened into requests. Actions: approve_many, decide,
 * reject_many -- as before. Theme: the app's (blue #2563eb, the status
 * colours, Advance purple), not the design's own tokens. */

import { useEffect, useMemo, useRef, useState } from "react";
import { approveSettlements, decideSettlement, rejectSettlements } from "./data/claimsApi";
import { ClaimPeek } from "./claimPeek";
import { MON, WD, inr, salaryWord, shortDate } from "./model";
import { IC, Icon, Note, Sheet, Spinner, billFile, btn, useFileUrl } from "./ui";
import { DupCompare, HELD_NOTE, TypeInfo, drName, proofOf, serviceHeld, toCeo, typeLine } from "./settlement";

/* ------------------------------- helpers -------------------------------- */

const when = (s) => {
  const d = new Date(String(s || "").replace(" ", "T"));
  return isNaN(d) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};
const inrS = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 0 : 1)}L` : inr(n));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sum = (rs) => rs.reduce((s, r) => s + r.amount, 0);
const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
// a group's avatar letters: "Chennai" -> "CH", "Vignesh Kumar" -> "VK"
const abbr = (n) => { const w = String(n || "?").split(/\s+/).filter((x) => /\w/.test(x)); return (w.length > 1 ? w.map((x) => x[0]).join("") : (w[0] || "?").slice(0, 2)).slice(0, 2).toUpperCase(); };
/* team names that share their first words ("Aura & Proxima Chennai",
   "Aura & Proxima Madurai") are told apart by the rest: "Chennai" */
function shortNames(names) {
  const real = names.filter((n) => !/^No (team|HQ)$/.test(n));
  if (real.length < 2) return names;
  const ws = real.map((n) => String(n).split(/\s+/));
  let k = 0;
  while (ws.every((w) => w.length > k + 1 && w[k] === ws[0][k])) k++;
  return names.map((n) => (k && !/^No (team|HQ)$/.test(n) ? String(n).split(/\s+/).slice(k).join(" ") : n));
}
// the app's own inks, one per person / group (stable by name)
const AV = ["#1d4ed8", "#b54708", "#067647", "#0e7490", "#7c3aed", "#4338ca", "#0f766e", "#c2410c"];
const avColor = (s) => { let h = 0; for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV[h % AV.length]; };
const dayOf = (r) => (r.kind === "cash" ? "" : r.bills[0]?.date) || String(r.created || "").slice(0, 10);
const dayName = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "No date";
  const d = new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
};
const monthName = (k) => `${MON[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
const levelAt = (r) => r.steps[r.step]?.level || "";
const shortLevel = (l) => (l === "CEO" ? "CEO" : l || "Approver");
// the bill check, in the design's words
const scoreOf = (r) => (r.kind === "cash" || !r.bills.length ? 100 : r.bills.reduce((m, b) => Math.min(m, b.score == null ? -1 : b.score), 100));
const dupOf = (r) => (r.kind === "cash" ? null : r.bills.find((b) => b.dup)?.dup || null);
const flagged = (r) => r.kind !== "cash" && (scoreOf(r) < 90 || !!dupOf(r));
const clean = (r) => !serviceHeld(r) && !flagged(r);
const typeKey = (r) => (r.kind === "cash" ? ["adv", "Advance request"]
  : r.type === "Own" || !r.type ? [`own:${r.expenseKind || ""}`, r.expenseKind || "Own expense"]
  : [r.type, r.type]);
const srcTag = (r) => (r.kind === "cash" ? ["ADVANCE", "adv"] : /^Doctor/.test(r.type || "") ? ["DOCTOR", "dr"] : ["OWN", "own"]);

/* how a request looks to this viewer:
     need      waits on them now
     below     in their chain, not with them yet (IT overview: anything waiting)
     up        they approved it, it is still going up
     approved  verified (final)
     rejected  rejected (final) */
function viewOf(r, { ceo, me, waitingIds }) {
  if (r.status === "withdrawn") return "";
  if (ceo) return r.status === "waiting" ? (r._live ? "need" : "below") : r.status === "approved" ? "approved" : r.status === "rejected" ? "rejected" : "";
  if (waitingIds.has(r.id)) return "need";
  const mine = r.steps.find((s) => s.user === me && (s.decision === "Approved" || s.decision === "Rejected"));
  if (mine?.decision === "Rejected" || r.status === "rejected") return "rejected";
  if (r.status === "approved") return "approved";
  if (r.status === "waiting") return mine ? "up" : "below";
  return "";
}

function agg(list) {
  const a = { n: list.length, amt: 0, need: 0, needAmt: 0, below: 0, belowAmt: 0, done: 0, doneAmt: 0, bad: 0, badAmt: 0, flag: 0, flagAmt: 0 };
  for (const r of list) {
    a.amt += r.amount;
    const v = r._v;
    if (v === "need") { a.need++; a.needAmt += r.amount; }
    else if (v === "below") { a.below++; a.belowAmt += r.amount; }
    else if (v === "rejected") { a.bad++; a.badAmt += r.amount; }
    else if (v === "approved" || v === "up") { a.done++; a.doneAmt += r.amount; }
    if (flagged(r)) { a.flag++; a.flagAmt += r.amount; }
  }
  return a;
}
const nodeStatus = (a) => (a.need ? ["need", `${a.need} need you`] : a.below ? ["wait", `${a.below} in chain`] : a.n ? ["ok", a.bad && !a.done ? "all rejected" : "all done"] : ["wait", "nothing"]);

const FILTERS = [
  ["all", "All", (r) => true],
  ["need", "Need you", (r) => r._v === "need"],
  ["below", "In chain", (r) => r._v === "below"],
  ["flag", "Flagged", flagged],
  ["done", "Approved", (r) => r._v === "approved" || r._v === "up"],
  ["bad", "Rejected", (r) => r._v === "rejected"],
];
const FKEY = { all: "n", need: "need", below: "below", flag: "flag", done: "done", bad: "bad" };

/* ------------------------------- icons ---------------------------------- */

const P = {
  team: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM3 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M21 21a6 6 0 0 0-4-5.7",
  person: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21a8 8 0 0 1 16 0",
  day: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18M8 2v4M16 2v4",
  flag: "M5 21V4M5 4h12l-2 4 2 4H5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  warn: "M12 3l9 16H3zM12 10v4M12 17h.01",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  case: "M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
  dot: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
};
const CHIP_ICON = { all: P.grid, need: P.flag, below: P.clock, flag: P.warn, done: IC.check, bad: IC.x };

/* --------------------------------- CSS ----------------------------------- */

/* every phone the same (9 Dec 2026): a size of 4px and up becomes calc(var(--u)*N), --u being
   1px on a 400px-wide screen and up (desktop too) and down to .86px on a narrower one -- a small
   phone or a phone set to large display shows the page as a normal phone does. Media queries and
   hairlines (1-3px) stay as they are. */
const fitPx = (css) => css.replace(/@media[^{]*\{|(-?\d*\.?\d+)px/g, (m, n) => (n === undefined || Math.abs(Number(n)) < 4 ? m : `calc(var(--u,1px)*${n})`));

const SA_CSS = fitPx(`
.sa,.sa-sh{--u:clamp(.86px,calc(100vw / 400),1px);-webkit-text-size-adjust:100%;text-size-adjust:100%}
.sa{display:flex;flex-direction:column;gap:14px;width:100%;max-width:880px;margin:0 auto}
.sa>*{min-width:0}
:where(.sa,.sa-sh) button{border:0;background:none;padding:0;cursor:pointer;font:inherit;color:inherit;text-align:inherit}
:where(.sa,.sa-sh) button:disabled{cursor:not-allowed}
.sa .ttl{display:flex;align-items:center;justify-content:space-between;gap:12px}
.sa .ttl .l{display:flex;align-items:center;gap:12px;min-width:0}
.sa .ttl h1{font-size:20px;font-weight:800;margin:0;letter-spacing:-.02em;line-height:1.15}
.sa .round{width:40px;height:40px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px #e4e7ec;display:grid;place-items:center;color:#0b1220;flex:none}
.sa .month{display:flex;align-items:center;height:38px;border-radius:999px;background:#fff;box-shadow:0 0 0 1px #e4e7ec;padding:0 2px;font-weight:600;font-size:14px;white-space:nowrap;flex:none}
.sa .month button{width:34px;height:36px;border-radius:50%;display:grid;place-items:center;color:#8a93a3}
.sa .month button:disabled{opacity:.3}
.sa .month span{padding:0 4px;min-width:62px;text-align:center}
.sa .role{font-size:13.5px;color:#5b6576;margin-top:-6px}
.sa .role b{color:#0b1220;font-weight:600}

.sa .nodewrap{position:relative}
.sa .noderow{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:8px 2px 0;margin:-4px -2px 0}
.sa .noderow::-webkit-scrollbar{display:none}
.sa .node{flex:0 0 84px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:4px 4px 12px;border-radius:14px;border-bottom:3px solid transparent;transition:background .15s}
@media (hover:hover){.sa .node:hover{background:#fff}}
.sa .node[aria-current="true"]{border-bottom-color:#2563eb}
.sa .node .av{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:16px;color:#fff;position:relative;letter-spacing:-.02em}
.sa .node[aria-current="true"] .av{box-shadow:0 0 0 3px #f4f5f7,0 0 0 5px #2563eb}
.sa .node .av.day{background:#fff;border:3px solid #2563eb;color:#0b1220;font-size:19px}
.sa .bdg{position:absolute;top:-4px;right:-4px;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:#2563eb;color:#fff;font-size:12px;font-weight:700;display:grid;place-items:center;box-shadow:0 0 0 2px #f4f5f7}
.sa .node .nm{font-size:13px;font-weight:600;line-height:1.2;text-align:center;max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa .node[aria-current="true"] .nm{color:#1d4ed8}
.sa .st{font-size:12px;font-weight:600;line-height:1.2;text-align:center;white-space:nowrap}
.sa .st.need{color:#b54708}.sa .st.ok{color:#067647}.sa .st.wait{color:#8a93a3}
.sa .allnode{flex:0 0 100px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.sa .pile{position:relative;display:flex;align-items:center;height:52px;padding-left:2px}
.sa .pav{position:relative;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;color:#475467;background:#fff;border:3px solid #f4f5f7;margin-left:-14px;box-shadow:0 0 0 1px #e4e7ec,0 4px 10px -6px rgba(16,24,40,.35);transition:transform .25s cubic-bezier(.34,1.56,.64,1)}
.sa .pav:first-child{margin-left:0}
.sa .pav.on{color:#fff;background:#475467;transform:scale(1.12)}
.sa .allnode[aria-current="true"] .pav.on{background:#2563eb;box-shadow:0 0 0 2px #f4f5f7,0 0 0 4px #2563eb,0 8px 16px -8px rgba(37,99,235,.7)}
.sa .pile .bdg{top:-4px;right:0;z-index:5}
.sa .allnode .lbl{display:flex;flex-direction:column;align-items:center;gap:6px}
.sa .caret{display:inline-block;width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg) translate(-2px,-2px);margin-left:3px;opacity:.7}
.sa .gmenu{position:absolute;left:2px;top:72px;z-index:20;background:#fff;border-radius:14px;box-shadow:0 0 0 1px #d0d5dd,0 14px 30px -12px rgba(16,24,40,.35);padding:6px;min-width:170px}
.sa .gmenu button{display:flex;align-items:center;gap:10px;width:100%;height:44px;padding:0 12px;border-radius:10px;font-weight:600;font-size:14.5px}
.sa .gmenu button:hover{background:#f7f8fa}
.sa .gmenu button[aria-checked="true"]{background:#eef3fe;color:#1d4ed8}
.sa .gmenu .tick{margin-left:auto}

.sa .banner{background:#eef3fe;box-shadow:0 0 0 1px #d4e0fb;border-radius:16px;padding:14px 16px}
.sa .banner .t{display:flex;justify-content:space-between;gap:12px;align-items:center}
.sa .banner .t strong{font-size:15.5px;font-weight:700;color:#1d4ed8;line-height:1.3}
.sa .banner .t span{font-size:13.5px;color:#475467;text-align:right;max-width:55%;line-height:1.3}
.sa .bar{height:8px;border-radius:4px;background:#d4e0fb;margin-top:10px;overflow:hidden;display:flex}
.sa .bar i{display:block;height:100%}
.sa .advline{display:grid;grid-template-columns:20px 1fr 18px;grid-template-areas:"i b c" "i s c";gap:0 8px;align-items:center;width:100%;margin-top:10px;padding:8px 10px;border-radius:12px;background:#fff;box-shadow:0 0 0 1px #d4e0fb}
.sa .advline .i{grid-area:i;color:#7c3aed}.sa .advline .c{grid-area:c;color:#8a93a3}
.sa .advline b{grid-area:b;font-size:14px;font-weight:600;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .advline span{grid-area:s;font-size:12px;color:#5b6576;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.sa .chips{display:flex;gap:6px;overflow-x:auto;padding:2px 0 4px;margin-top:-4px;scrollbar-width:none}
.sa .chips::-webkit-scrollbar{display:none}
.sa .tagf{flex:none;height:36px;padding:0 10px 0 8px;border-radius:999px;display:inline-flex;align-items:center;gap:6px;background:#fff;box-shadow:0 0 0 1px #d0d5dd;color:#475467;transition:background .15s,color .15s}
.sa .tagf b{font-size:13px;font-weight:600;white-space:nowrap}
.sa .tagf .ic{color:var(--c);display:flex}
.sa .tagf .n{min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--cbg);color:var(--c);font-size:12px;font-weight:700;display:inline-grid;place-items:center}
.sa .tagf.f-need .n{background:var(--c);color:#fff}
.sa .tagf[aria-pressed="true"]{background:var(--c);box-shadow:0 0 0 1px var(--c);color:#fff}
.sa .tagf[aria-pressed="true"] .ic{color:#fff}
.sa .tagf[aria-pressed="true"] .n{background:rgba(255,255,255,.25);color:#fff}
.sa .f-all{--c:#1d4ed8;--cbg:#eef3fe}.sa .f-need{--c:#d97706;--cbg:#fffaeb}.sa .f-below{--c:#667085;--cbg:#f2f4f7}
.sa .f-flag{--c:#b42318;--cbg:#fef3f2}.sa .f-done{--c:#067647;--cbg:#ecfdf3}.sa .f-bad{--c:#d92d20;--cbg:#fef3f2}

.sa .list{display:grid;gap:10px}
.sa .g,.sa .items{background:#fff;border-radius:16px;box-shadow:0 0 0 1px #e4e7ec;overflow:hidden}
.sa .g>summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;padding:14px 14px 12px 16px}
.sa .g>summary::-webkit-details-marker{display:none}
.sa .g .gl{min-width:0;display:flex;gap:12px;align-items:center}
.sa .g strong{display:block;font-size:15.5px;font-weight:700;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa .g .sub{display:block;font-size:13px;color:#5b6576;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .g .bar{height:7px;background:#f2f4f7;margin-top:9px;gap:2px}
.sa .g .cnt{font-size:20px;font-weight:800;letter-spacing:-.02em;color:#98a2b3;min-width:28px;text-align:right}
.sa .g .cnt.hot{color:#b54708}
.sa .chev{color:#8a93a3;transition:transform .2s;display:flex}
.sa .g[open]>summary .chev{transform:rotate(180deg)}
.sa .g .rows{border-top:1px solid #eef1f5;padding:0 16px 6px}
.sa .av,.sa-sh .av{border-radius:50%;display:grid;place-items:center;font-weight:800;color:#fff;flex:none}
.sa .av.day{background:#fff;border:2px solid #2563eb;color:#0b1220}
.sa .items{padding:0 16px 6px}
.sa .items .ih{padding:14px 0 10px;border-bottom:1px solid #eef1f5}
.sa .items .ih strong{display:block;font-size:15.5px;line-height:1.25}
.sa .items .ih span{display:block;font-size:13px;color:#5b6576;margin-top:2px}

.sa .gtool{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 0 8px;border-bottom:1px solid #eef1f5}
.sa .subsw{display:flex;align-items:center;gap:4px;background:#f2f4f7;border-radius:999px;padding:3px;min-width:0;overflow-x:auto;scrollbar-width:none}
.sa .subsw button{height:26px;padding:0 10px;border-radius:999px;color:#475467;font-size:12px;font-weight:600;white-space:nowrap}
.sa .subsw button[aria-pressed="true"]{background:#fff;color:#0b1220;box-shadow:0 1px 2px rgba(16,24,40,.12)}
.sa .quick{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border-radius:999px;background:#2563eb;color:#fff;font-size:13px;font-weight:700;flex:none;white-space:nowrap}
.sa .quick.soft{height:28px;padding:0 10px;background:#eef3fe;color:#1d4ed8;font-size:12px}
.sa .quick.armed{background:#0b1220;color:#fff}
.sa .quick.rej{height:28px;padding:0 9px;background:#fef3f2;color:#b42318}
.sa .quick:disabled{opacity:.5}
.sa .subd{border-top:1px solid #eef1f5}
.sa .subd:first-of-type{border-top:0}
.sa .subd>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0 2px;font-size:12px;color:#5b6576}
.sa .subd>summary::-webkit-details-marker{display:none}
.sa .subd>summary>span{display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .subd>summary b{color:#0b1220;font-weight:700;text-transform:uppercase;letter-spacing:.06em;font-size:11px}
.sa .subd>summary i{font-style:normal;color:#b54708;font-weight:600}
.sa .subd[open]>summary .chev{transform:rotate(180deg)}

.sa .brow{display:grid;grid-template-columns:40px 1fr auto;gap:12px;align-items:center;padding:12px 0;border-top:1px solid #eef1f5;width:100%;cursor:pointer}
.sa .subd .brow:first-of-type{border-top:0}
.sa .brow:hover{background:#f9fafb;margin:0 -16px;padding-left:16px;padding-right:16px;width:calc(100% + 32px)}
.sa .brow .m{min-width:0}
.sa .brow .m strong{display:block;font-size:14.5px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .brow .m>span{display:block;font-size:12.5px;color:#5b6576;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .brow .ai{display:flex !important;align-items:center;gap:5px;margin-top:5px !important;font-size:12px !important;font-weight:600;line-height:1.3;white-space:normal !important;color:#b54708 !important}
.sa .brow .ai.bad{color:#b42318 !important}
.sa .brow .ai.mute{color:#5b6576 !important;font-weight:500}
.sa .src{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.06em;padding:1px 5px;border-radius:5px;margin-right:6px;vertical-align:1px}
.sa .src.own{background:#eef3fe;color:#1d4ed8}.sa .src.dr{background:#ecfeff;color:#155e75}.sa .src.adv{background:#f4f0ff;color:#5b21b6}
.sa .brow .r{text-align:right;display:grid;justify-items:end;gap:4px}
.sa .brow .r b{font-size:15.5px;font-weight:700;white-space:nowrap}
.sa .brow .r small{font-size:12.5px;font-weight:600;white-space:nowrap}
.sa small.need{color:#b54708}.sa small.ok{color:#067647}.sa small.bad{color:#b42318}.sa small.wait{color:#8a93a3}
.sa .pair{display:inline-flex;gap:6px}
.sa .empty{padding:28px 16px;text-align:center;color:#5b6576;font-size:14px;background:#fff;border-radius:16px;box-shadow:0 0 0 1px #e4e7ec}
.sa .empty.flat{background:transparent;box-shadow:none;padding:18px 0}

.sa .abar{position:sticky;bottom:12px;z-index:6;background:#fff;border-radius:16px;box-shadow:0 0 0 1px #e4e7ec,0 12px 28px -14px rgba(16,24,40,.35);display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 10px 10px 16px}
.sa .abar .info{min-width:0;flex:1;padding:4px 8px;margin-left:-8px;border-radius:12px}
.sa .abar .info:hover{background:#f7f8fa}
.sa .abar strong{display:block;font-size:15px;font-weight:700;line-height:1.2}
.sa .abar .info span{display:block;font-size:13px;color:#1d4ed8;font-weight:600;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .bigbtn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 18px;border-radius:13px;font-weight:700;font-size:15px;background:#2563eb;color:#fff;box-shadow:0 8px 20px -10px #2563eb;flex:none;white-space:nowrap}
.sa .bigbtn:disabled{background:#eaecf0;color:#98a2b3;box-shadow:none}

/* sheets */
.sa-sh{display:flex;flex-direction:column;gap:10px;padding:14px}
.sa-sh.peek{padding:0}
.sa-sh .billbox{border-radius:14px;background:#f7f8fa;box-shadow:0 0 0 1px #e4e7ec;overflow:hidden}
.sa-sh .billbox .bv{display:grid;place-items:center;padding:10px;background:repeating-linear-gradient(45deg,#f7f8fa 0 10px,#eaecf0 10px 11px);height:188px;cursor:zoom-in;width:100%}
.sa-sh .billbox .bv img{max-width:100%;max-height:168px;border-radius:4px;box-shadow:0 8px 20px -10px rgba(0,0,0,.5);background:#fff;object-fit:contain}
.sa-sh .billbox .bh{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;font-size:12.5px;color:#5b6576;border-top:1px solid #eaecf0}
.sa-sh .billbox .bh button{color:#1d4ed8;font-weight:600;font-size:13px;height:32px;padding:0 8px;border-radius:8px}
.sa-sh .chainline{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:10px 12px;border-radius:14px;background:#f7f8fa;box-shadow:0 0 0 1px #eaecf0}
.sa-sh .chainline span{height:28px;padding:0 9px;border-radius:999px;font-size:12px;font-weight:700;display:inline-flex;align-items:center;gap:4px;background:#fff;color:#98a2b3;box-shadow:0 0 0 1px #eaecf0;white-space:nowrap}
.sa-sh .chainline span.done{background:#ecfdf3;color:#067647;box-shadow:none}
.sa-sh .chainline span.now{background:#fffaeb;color:#b54708;box-shadow:none}
.sa-sh .chainline span.bad{background:#fef3f2;color:#b42318;box-shadow:none}
.sa-sh .chainline span.skip{text-decoration:line-through}
.sa-sh .chainline i{width:8px;height:1px;background:#d0d5dd;flex:none}
.sa-sh .chainline small{margin-left:auto;font-size:12px;color:#8a93a3;white-space:nowrap}
.sa-sh .head strong{display:block;font-size:16px;line-height:1.3}
.sa-sh .head p{margin:1px 0 0;color:#5b6576;font-size:13px}
.sa-sh .approval{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:14px;background:#f7f8fa}
.sa-sh .approval.ok{background:#ecfdf3}.sa-sh .approval.warn{background:#fffaeb}.sa-sh .approval.bad{background:#fef3f2}.sa-sh .approval.adv{background:#f4f0ff}
.sa-sh .approval .sev{width:40px;height:40px;border-radius:11px;display:grid;place-items:center;flex:none;background:#fff}
.sa-sh .approval strong{display:block;font-size:15px}
.sa-sh .approval p{margin:2px 0 0;font-size:13.5px;color:#475467;line-height:1.45}
.sa-sh .kvt{border-radius:14px;background:#fff;box-shadow:0 0 0 1px #eaecf0;overflow:hidden}
.sa-sh .kvt div{display:grid;grid-template-columns:118px 1fr 20px;gap:10px;align-items:center;padding:8px 12px;border-top:1px solid #eef1f5;min-height:36px}
.sa-sh .kvt div:first-child{border-top:0}
.sa-sh .kvt div.bad{background:#fef3f2}
.sa-sh .kvt small{font-size:12px;font-weight:600;color:#8a93a3}
.sa-sh .kvt b{font-size:13.5px;font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere}
.sa-sh .kvt em{display:block;font-style:normal;font-size:11px;color:#b42318;font-weight:600}
.sa-sh .kvt .ok{color:#067647;display:flex}.sa-sh .kvt .no{color:#b42318;display:flex}
.sa-sh .steps{font-size:12.5px;color:#475467;display:flex;flex-direction:column;gap:3px;padding:0 2px}
.sa-sh .note{font-size:12.5px;color:#8a93a3;margin:0}
.sa-sh .reasons{display:flex;flex-wrap:wrap;gap:8px}
.sa-sh .reasons button{height:40px;padding:0 14px;border-radius:999px;box-shadow:0 0 0 1px #d0d5dd;background:#fff;color:#0b1220;font-weight:600;font-size:13.5px}
.sa-sh .reasons button[aria-pressed="true"]{background:#fef3f2;color:#b42318;box-shadow:0 0 0 1.5px #b42318}
.sa-sh .field{display:grid;gap:6px}
.sa-sh .field label{font-size:13px;font-weight:600;color:#475467}
.sa-sh .field input{font:inherit;color:#0b1220;background:#f7f8fa;border:1px solid #e4e7ec;border-radius:12px;height:46px;padding:0 14px;width:100%;font-size:15px}
.sa-sh .advhead{padding:14px 16px;border-radius:14px;background:#f4f0ff;color:#5b21b6}
.sa-sh .advhead small{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.sa-sh .advhead strong{display:block;font-size:24px;font-weight:800;letter-spacing:-.03em;line-height:1.1;margin-top:2px;color:#0b1220}
.sa-sh .advhead span{display:block;font-size:13.5px;color:#475467;margin-top:2px}
.sa-sh .advlist{border-radius:14px;box-shadow:0 0 0 1px #eaecf0;padding:0 12px;background:#fff}
.sa-sh .detail{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sa-sh .detail div{background:#f7f8fa;border-radius:12px;padding:10px 12px}
.sa-sh .detail small{display:block;font-size:12px;font-weight:600;color:#5b6576}
.sa-sh .detail b{display:block;font-size:15px;margin-top:2px}
/* desktop: groups as a list on the left, dense bill lines on the right */
.sa.desk{max-width:1320px}
.sa .cols{display:grid;grid-template-columns:280px minmax(0,1fr);gap:20px;align-items:start}
.sa .main{display:flex;flex-direction:column;gap:14px;min-width:0}
.sa .rail{position:sticky;top:12px;background:#fff;border-radius:16px;box-shadow:0 0 0 1px #e4e7ec;overflow:hidden;max-height:calc(100vh - 24px);display:flex;flex-direction:column}
.sa .rail .rhead{padding:12px 16px 0;border-bottom:1px solid #eef1f5;flex:none}
.sa .rail .rhead>span{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#667085}
.sa .utabs{display:flex;gap:18px;margin-top:2px}
.sa .utabs button{height:36px;font-size:13.5px;font-weight:600;color:#667085;border-bottom:2px solid transparent;margin-bottom:-1px}
.sa .utabs button[aria-pressed="true"]{color:#0b1220;border-bottom-color:#2563eb}
.sa .glist{overflow:auto;padding:6px;display:flex;flex-direction:column;gap:2px}
.sa .gi{display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;padding:8px 10px;border-radius:10px}
.sa .gi:hover{background:#f7f8fa}
.sa .gi[aria-current="true"]{background:#eef3fe}
.sa .gi .t{min-width:0;display:flex;flex-direction:column;gap:1px}
.sa .gi b{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa .gi[aria-current="true"] b{color:#1d4ed8}
.sa .gi small{font-size:12px;text-align:left}
.sa .gi .c{min-width:22px;height:22px;padding:0 7px;border-radius:11px;background:#fef0c7;color:#b54708;font-size:12px;font-weight:700;display:grid;place-items:center}
.sa .gi .av{width:32px;height:32px;font-size:12px}
.sa .gi .av.all{background:#0b1220;color:#fff}
.sa .gi .av.day{border-width:2px}
.sa.desk .ttl h1{font-size:24px}
.sa.desk .g>summary{padding:12px 16px}
.sa.desk .g .gl .av{width:36px;height:36px}
.sa.desk .g strong{font-size:15.5px}
.sa.desk .g .bar{max-width:360px}
.sa.desk .g .cnt{font-size:20px}
.sa.desk .brow{grid-template-columns:32px minmax(0,1.4fr) minmax(0,1.2fr) 100px 150px;gap:14px;padding:9px 0}
.sa.desk .brow:hover{margin:0 -16px;padding-left:16px;padding-right:16px}
.sa.desk .brow .m strong{font-size:14px}
.sa.desk .brow .fl{min-width:0;display:flex;flex-direction:column;gap:2px}
.sa.desk .brow .fl .ai{margin-top:0 !important}
.sa .brow .ai.ok{color:#067647 !important}
.sa.desk .brow .amt{font-size:14.5px;font-weight:700;text-align:right;white-space:nowrap}
.sa.desk .brow .act{display:flex;justify-content:flex-end;min-width:0}
.sa.desk .brow .act small{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa.desk .subd>summary{padding:12px 0 4px}
.sa.desk .abar{bottom:16px}
@media (prefers-reduced-motion:reduce){.sa *,.sa-sh *{transition:none!important}}
`);

/* --------------------------- small components --------------------------- */

const Av = ({ name, size = 40, day, text }) => (
  <span className={`av${day ? " day" : ""}`} style={{ width: `calc(var(--u,1px)*${size})`, height: `calc(var(--u,1px)*${size})`, fontSize: `calc(var(--u,1px)*${size >= 56 ? 18 : size >= 40 ? 13 : 12})`, background: day ? undefined : avColor(name) }}>
    {day || text || initials(name)}
  </span>
);

const Bar = ({ a, gap }) => {
  const pct = (x) => (a.n ? (x / a.n) * 100 : 0);
  return (
    <span className="bar" aria-hidden style={gap ? { gap: 2 } : undefined}>
      <i style={{ width: `${pct(a.done)}%`, background: "#12b76a" }} />
      <i style={{ width: `${pct(a.need)}%`, background: "#f79009" }} />
      <i style={{ width: `${pct(a.bad)}%`, background: "#d92d20" }} />
      {gap && <i style={{ width: `${pct(a.below)}%`, background: "#d0d5dd" }} />}
    </span>
  );
};

/* the chain, as the design's line of pills: tick / cross / dot, "· you" */
function ChainLine({ r, me }) {
  return (
    <div className="chainline" aria-label="Approval chain">
      {r.steps.map((s, i) => {
        const now = r.status === "waiting" && i === r.step;
        const cls = s.decision === "Approved" ? "done" : s.decision === "Rejected" ? "bad" : s.decision === "Skipped" ? "skip" : now ? "now" : "";
        return (
          <span key={i} style={{ display: "contents" }}>
            {i > 0 && <i />}
            <span className={cls} title={[s.name, s.decision, s.at ? when(s.at) : "", s.note].filter(Boolean).join(" · ")}>
              {cls === "done" ? <Icon d={IC.check} size={12} sw={3} /> : cls === "bad" ? <Icon d={IC.x} size={12} sw={3} /> : now ? <Icon d={P.dot} size={12} sw={2.5} /> : null}
              {shortLevel(s.level)}{now && s.user === me ? " · you" : ""}
            </span>
          </span>
        );
      })}
      <small>{r.status === "approved" ? "verified" : r.status === "rejected" ? `stopped at ${shortLevel(r.steps.find((s) => s.decision === "Rejected")?.level)}` : r.status === "waiting" ? `at ${shortLevel(levelAt(r))}` : ""}</small>
    </div>
  );
}

/* the viewer's status of one request, in a few words */
function statusText(r) {
  const v = r._v;
  if (v === "need") return serviceHeld(r) ? ["need", "Waits for service"] : ["need", "Needs you"];
  if (v === "below") return ["wait", `With ${shortLevel(levelAt(r))}`];
  if (v === "up") return ["ok", `Approved · with ${shortLevel(levelAt(r))}`];
  if (v === "rejected") return ["bad", "Rejected"];
  const b = r.booked;
  if (b?.paid) return ["ok", "Paid"];
  if (b?.withSalary && b.salary) return ["ok", salaryWord(b.payrollDate)];
  return ["ok", "Verified"];
}

/* the flag line under a bill: the check score and why, or a duplicate */
function flagLine(r) {
  if (r.kind === "cash") return r.purpose ? { cls: "mute", icon: P.case, text: r.purpose } : null;
  const d = dupOf(r);
  if (d) return { cls: d.sure ? "bad" : "", icon: P.flag, text: `${d.sure ? "Duplicate" : "Possible duplicate"} · claimed before${d.employeeName ? ` by ${d.employeeName}` : ""}` };
  const s = scoreOf(r);
  if (s < 0) return { cls: "", icon: P.flag, text: "Not checked yet" };
  if (s < 90) {
    const why = r.bills.find((b) => b.score != null && b.score < 90)?.reason;
    return { cls: s < 70 ? "bad" : "", icon: P.flag, text: `${Math.round(s)}%${why ? ` · ${proofOf(why).text.replace(/\.$/, "")}` : ""}` };
  }
  return null;
}

/* ------------------------------- the page -------------------------------- */

export function SettleApprovals({ conn, data, ceo, desk, onBill, onDone, onError, onRefresh }) {
  const ceoMode = !!ceo;
  const me = ceoMode ? "" : data?.me || "";
  const overview = !ceoMode && !!data?.overview;

  // every request, with how it looks to this viewer (r._v)
  const all = useMemo(() => {
    const waitingIds = new Set((data?.waiting || []).map((r) => r.id));
    const raw = ceoMode
      ? (ceo.batches || []).flatMap((b) => b.requests.map((r) => ({ ...r, _live: b.status === "waiting", _batch: b.id })))
      : [...(data?.waiting || []), ...(data?.team || []), ...(data?.decided || [])];
    const seen = new Set();
    const out = [];
    for (const r of raw) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const v = viewOf(r, { ceo: ceoMode, me, waitingIds });
      if (v) out.push({ ...r, _v: v });
    }
    return out;
  }, [data, ceo, ceoMode, me]);

  // who is approving, from the steps they sit in
  const viewer = useMemo(() => {
    if (ceoMode) return { name: "CEO", level: "CEO" };
    const count = {};
    let name = "";
    for (const r of all) for (const s of r.steps) if (s.user === me) { count[s.level] = (count[s.level] || 0) + 1; name = name || s.name; }
    const level = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    return { name: name || me, level };
  }, [all, ceoMode, me]);
  const byTeam = ceoMode || ["SM", "ZSM", "GM", "CEO"].includes(viewer.level);

  /* ---- view state ---- */
  const months = useMemo(() => [...new Set(all.map((r) => dayOf(r).slice(0, 7)).filter((k) => /^\d{4}-\d{2}$/.test(k)))].sort().reverse(), [all]);
  const [month, setMonth] = useState(""); // "" = every month
  const [groupBy, setGroupBy] = useState("team");
  const [subBy, setSubBy] = useState("type");
  const [sel, setSel] = useState("all");
  const [filter, setFilter] = useState(() => (all.some((r) => r._v === "need") ? "need" : "all"));
  const [menu, setMenu] = useState(false);
  const [openCards, setOpenCards] = useState(() => new Set());
  const [subFlip, setSubFlip] = useState(() => new Set());
  const [armed, setArmed] = useState("");
  const [busy, setBusy] = useState("");
  const [sheet, setSheet] = useState(null); // { k: "req" | "advances" | "bulk", r, reject }
  const [peek, setPeek] = useState(null); // a bill open as a peek card: { id, reject }
  const frameRef = useRef(null);
  const seq = []; // the bills in the order the list shows them (the peek cards swipe through these)

  const inMonth = (r) => !month || dayOf(r).startsWith(month);
  const scope = all.filter(inMonth);
  const scopeBills = scope.filter((r) => r.kind !== "cash");
  const scopeAdv = scope.filter((r) => r.kind === "cash");

  const GN = { team: byTeam ? "Team" : "HQ", person: "Person", day: "Day", type: "Type" };
  const GALL = { team: byTeam ? "All teams" : "All HQs", person: "All people", day: "All days" };
  const keyOf = (r, by) => {
    if (by === "person") return { id: `p:${r.employee}`, name: r.employeeName, sub: byTeam ? r.team : r.hq };
    if (by === "day") { const d = dayOf(r); return { id: `d:${d}`, name: dayName(d), day: d, short: /^\d{4}/.test(d) ? String(+d.slice(8, 10)) : "–" }; }
    if (by === "type") { const [id, name] = typeKey(r); return { id: `y:${id}`, name }; }
    const t = (byTeam ? r.team : r.hq) || (byTeam ? "No team" : "No HQ");
    return { id: `t:${t}`, name: t };
  };
  const groups = useMemo(() => {
    const m = new Map();
    for (const r of scopeBills) {
      const k = keyOf(r, groupBy);
      if (!m.has(k.id)) m.set(k.id, { node: k, all: [] });
      m.get(k.id).all.push(r);
    }
    const list = [...m.values()].map((g) => ({ ...g, a: agg(g.all) }));
    list.sort((x, y) => (groupBy === "day" ? String(y.node.day).localeCompare(String(x.node.day)) : y.a.need - x.a.need || y.a.amt - x.a.amt));
    const sh = groupBy === "team" ? shortNames(list.map((x) => x.node.name)) : null;
    return list.map((x, i) => ({ ...x, node: { ...x.node, label: sh ? sh[i] : groupBy === "person" ? x.node.name.split(" ")[0] : x.node.name } }));
  }, [scopeBills, groupBy]); // eslint-disable-line react-hooks/exhaustive-deps
  const g = sel === "all" ? null : groups.find((x) => x.node.id === sel) || null;
  const selBills = g ? g.all : scopeBills;
  const selAdv = !g ? scopeAdv : scopeAdv.filter((r) => (groupBy === "day" ? dayOf(r) === g.node.day : groupBy === "person" ? `p:${r.employee}` === g.node.id : keyOf(r, "team").id === g.node.id));
  const matches = FILTERS.find((f) => f[0] === filter)?.[2] || (() => true);

  const pick = (id) => { setSel(id); setSubFlip(new Set()); setMenu(false); };
  const regroup = (k) => { setMenu(false); setGroupBy(k); setSel("all"); setOpenCards(new Set()); setSubFlip(new Set()); if (subBy === k) setSubBy(["type", "team", "person", "day"].find((x) => x !== k)); };

  /* ---- actions ---- */
  const approve = async (list, where) => {
    const ok = list.filter((r) => r._v === "need" && !serviceHeld(r));
    if (!ok.length) return;
    setArmed("");
    setBusy(`Approving ${ok.length}…`);
    try {
      const m = await approveSettlements(conn, ok.map((r) => r.id));
      if (m.skipped.length) onError?.(`${m.approved} approved; ${m.skipped.length} no longer waited on you`);
      else onDone?.(ceoMode ? `Approved ${plural(m.approved, "bill")} · ${inr(sum(ok))}${m.salary ? " — with salary" : ""}`
        : m.toCeo ? `${plural(m.toCeo, "bill")} sent to the CEO` : `Approved ${m.approved}${where ? ` in ${where}` : ""} · ${inr(sum(ok))}`);
    } catch (e) {
      onError?.(e.message);
    }
    setBusy("");
    setSheet(null);
  };
  // the second tap: a quick button arms first, then approves
  const twoTap = (key, list, where) => () => (armed === key ? approve(list, where) : setArmed(key));
  const quickLabel = (key, list, idle) => (armed === key ? `Tap again · ${inrS(sum(list))}` : idle);
  const approveWord = (list) => (list.length && list.every(toCeo) ? "Send" : "Approve");

  /* ---- pieces ---- */
  const subOptions = ["type", "team", "person", "day"].filter((k) => k !== groupBy);
  const sb = subOptions.includes(subBy) ? subBy : subOptions[0];

  const row = (r) => {
    const [st, txt] = statusText(r);
    const [tag, tcls] = srcTag(r);
    const fl = flagLine(r);
    const sub = r.kind === "cash" ? `${r.employeeName} · ${byTeam ? r.team || r.hq : r.hq}`
      : groupBy === "person" ? `${dayName(dayOf(r))} · ${typeKey(r)[1]}${r.doctorName ? ` · ${drName(r.doctorName)}` : ""}`
      : groupBy === "day" ? `${r.employeeName} · ${r.hq || r.team} · ${typeKey(r)[1]}`
      : `${dayName(dayOf(r))} · ${r.employeeName} · ${typeKey(r)[1]}`;
    if (r.kind !== "cash") seq.push(r);
    const open = () => (r.kind === "cash" ? setSheet({ k: "req", r }) : setPeek({ id: r.id }));
    const openReject = (e) => { e.stopPropagation(); if (r.kind === "cash") setSheet({ k: "req", r, reject: true }); else setPeek({ id: r.id, reject: true }); };
    if (desk) {
      // desktop: one dense line per bill -- who / what, the check, amount, action
      const s = scoreOf(r);
      return (
        <div key={r.id} data-peek={r.id} className="brow" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }}>
          <Av name={r.employeeName} size={32} />
          <span className="m">
            <strong><span className={`src ${tcls}`}>{tag}</span>{r.kind === "cash" ? "Advance request" : r.bills[0]?.title || "Bill"}</strong>
            <span>{sub}{r.resent ? " · sent again" : ""}</span>
          </span>
          <span className="fl">
            {fl ? <span className={`ai ${fl.cls}`}><Icon d={fl.icon} size={13} sw={2.4} />{fl.text}</span>
              : r.kind !== "cash" ? <span className="ai ok"><Icon d={IC.check} size={13} sw={2.6} />Bill matches · {Math.round(s)}%</span> : null}
            {r._v === "need" && serviceHeld(r) && <span className="ai"><Icon d={P.clock} size={13} sw={2.4} />{HELD_NOTE}</span>}
          </span>
          <b className="amt">{inr(r.amount)}</b>
          <span className="act">
            {r._v === "need"
              ? <button type="button" className="quick rej" disabled={!!busy} aria-label={`Reject ${inr(r.amount)}`} onClick={openReject}><Icon d={IC.x} size={13} sw={2.5} />Reject</button>
              : <small className={st}>{txt}</small>}
          </span>
        </div>
      );
    }
    return (
      <div key={r.id} data-peek={r.id} className="brow" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }}>
        <Av name={r.employeeName} />
        <span className="m">
          <strong><span className={`src ${tcls}`}>{tag}</span>{r.kind === "cash" ? "Advance request" : r.bills[0]?.title || "Bill"}</strong>
          <span>{sub}{r.resent ? " · sent again" : ""}</span>
          {fl && <span className={`ai ${fl.cls}`}><Icon d={fl.icon} size={13} sw={2.4} />{fl.text}</span>}
          {r._v === "need" && serviceHeld(r) && <span className="ai"><Icon d={P.clock} size={13} sw={2.4} />{HELD_NOTE}</span>}
        </span>
        <span className="r">
          <b>{inr(r.amount)}</b>
          {r._v === "need"
            ? <button type="button" className="quick rej" disabled={!!busy} aria-label={`Reject ${inr(r.amount)}`} onClick={openReject}><Icon d={IC.x} size={13} sw={2.5} />Reject</button>
            : <small className={st}>{txt}</small>}
        </span>
      </div>
    );
  };

  const rowsOf = (list, owner, approveKey, where) => {
    if (!list.length) return <div className="empty flat">Nothing here.</div>;
    const m = new Map();
    for (const r of list) {
      const k = keyOf(r, sb);
      if (!m.has(k.id)) m.set(k.id, { k, list: [] });
      m.get(k.id).list.push(r);
    }
    const subs = [...m.values()].sort((x, y) => (sb === "day" ? String(y.k.day).localeCompare(String(x.k.day))
      : y.list.filter((r) => r._v === "need").length - x.list.filter((r) => r._v === "need").length || y.list.length - x.list.length));
    const need = list.filter((r) => r._v === "need" && !serviceHeld(r));
    return (
      <>
        <div className="gtool">
          <div className="subsw" role="group" aria-label="Sub-group by">
            {subOptions.map((k) => <button key={k} type="button" aria-pressed={sb === k} onClick={(e) => { e.preventDefault(); setSubBy(k); setSubFlip(new Set()); }}>{GN[k]}</button>)}
          </div>
          {need.length > 0 && approveKey && (
            <button type="button" className={`quick${armed === approveKey ? " armed" : ""}`} disabled={!!busy} onClick={twoTap(approveKey, need, where)} onBlur={() => setArmed((x) => (x === approveKey ? "" : x))}>
              <Icon d={IC.check} size={14} sw={2.5} />{quickLabel(approveKey, need, `${approveWord(need)} all ${need.length}`)}
            </button>
          )}
        </div>
        {subs.map(({ k, list: sl }) => {
          const sn = sl.filter((r) => r._v === "need" && !serviceHeld(r));
          const key = `${owner}|${k.id}`;
          const def = sl.some((r) => r._v === "need") || subs.length === 1;
          const open = subFlip.has(key) ? !def : def;
          const qk = `s:${key}`;
          return (
            <details key={key} className="subd" open={open}>
              <summary onClick={(e) => { e.preventDefault(); setSubFlip((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; }); }}>
                <span><span className="chev"><Icon d={IC.down} size={14} /></span><b>{k.name}</b> · {sl.length} · {inrS(sum(sl))}{sn.length ? <> · <i>{sn.length} need you</i></> : null}</span>
                {sn.length > 0 && (
                  <button type="button" className={`quick soft${armed === qk ? " armed" : ""}`} disabled={!!busy} onClick={(e) => { e.preventDefault(); e.stopPropagation(); twoTap(qk, sn, k.name)(); }} onBlur={() => setArmed((x) => (x === qk ? "" : x))}>
                    <Icon d={IC.check} size={13} sw={2.5} />{quickLabel(qk, sn, `${approveWord(sn)} ${sn.length}`)}
                  </button>
                )}
              </summary>
              {open && sl.slice().sort((x, y) => String(dayOf(y)).localeCompare(String(dayOf(x)))).map(row)}
            </details>
          );
        })}
      </>
    );
  };

  /* ---- render ---- */
  const a = agg(selBills);
  const allA = agg(scopeBills);
  const barA = agg(scopeBills);
  const advNeed = selAdv.filter((r) => r._v === "need");
  const advDone = selAdv.filter((r) => r._v === "approved");
  const order = [groupBy, ...["team", "person", "day"].filter((k) => k !== groupBy)].reverse();
  const [ast, atxt] = nodeStatus(allA);
  const mi = months.indexOf(month);
  const shown = selBills.filter(matches);

  let list;
  if (g) {
    list = (
      <div className="items">
        <div className="ih">
          <strong>{g.node.name}</strong>
          <span>{[g.node.sub, `${plural(a.n, "bill")} · ${inrS(a.amt)}`, a.need ? `${a.need} need you · ${inr(a.needAmt)}` : "nothing waits on you"].filter(Boolean).join(" · ")}</span>
        </div>
        {rowsOf(shown, g.node.id, `g:${g.node.id}`, g.node.name)}
      </div>
    );
  } else {
    const secs = groups.map((x) => ({ ...x, shown: x.all.filter(matches) })).filter((x) => x.shown.length);
    const firstOpen = (secs.find((x) => x.a.need) || secs[0])?.node.id;
    list = secs.length ? secs.map((x) => {
      const open = openCards.has(x.node.id) ? true : openCards.has(`-${x.node.id}`) ? false : x.node.id === firstOpen;
      return (
        <details key={x.node.id} className="g" open={open}>
          <summary onClick={(e) => { e.preventDefault(); setOpenCards((s) => { const n = new Set(s); n.delete(x.node.id); n.delete(`-${x.node.id}`); n.add(open ? `-${x.node.id}` : x.node.id); return n; }); }}>
            <span className="gl">
              {groupBy === "day" ? <Av size={40} day={x.node.short} /> : <Av name={x.node.name} text={abbr(groupBy === "team" ? x.node.label : x.node.name)} size={40} />}
              <span style={{ minWidth: 0, flex: 1 }}>
                <strong>{x.node.name}</strong>
                <span className="sub">{x.shown.length} of {x.a.n} bills · {inrS(x.a.amt)}{x.a.need ? ` · ${x.a.need} need you` : ""}</span>
                <Bar a={x.a} gap />
              </span>
            </span>
            <span className={`cnt${x.a.need ? " hot" : ""}`}>{x.a.need || x.shown.length}</span>
            <span className="chev"><Icon d={IC.down} size={20} /></span>
          </summary>
          {open && <div className="rows">{rowsOf(x.shown, x.node.id, `g:${x.node.id}`, x.node.name)}</div>}
        </details>
      );
    }) : <div className="empty">Nothing here for this status.</div>;
  }

  const mainCol = (
    <>
      <div className="banner">
        <div className="t">
          <strong>{a.done} of {a.n} approved</strong>
          <span>{a.need ? `${a.need} need you · ${inrS(a.needAmt)}` : a.below ? `${a.below} still with managers below` : "Nothing waiting on you"}</span>
        </div>
        <Bar a={a} />
        {selAdv.length > 0 && (
          <button type="button" className="advline" onClick={() => setSheet({ k: "advances" })}>
            <span className="i"><Icon d={P.case} size={20} /></span>
            <b>{advNeed.length ? `${plural(advNeed.length, "advance request")} need${advNeed.length === 1 ? "s" : ""} you · ${inrS(sum(advNeed))}` : "No advance requests waiting"}</b>
            <span>{advDone.length ? `${inrS(sum(advDone))} approved · ` : ""}{selAdv.length} in view</span>
            <span className="c"><Icon d={IC.next} size={18} /></span>
          </button>
        )}
      </div>

      <div className="chips" role="group" aria-label="Filter by status">
        {FILTERS.map(([k, l]) => {
          if (k === "need" && (overview && !viewer.level)) return null;
          const n = a[FKEY[k]];
          return (
            <button key={k} type="button" className={`tagf f-${k}`} aria-pressed={filter === k} onClick={() => setFilter(k)} aria-label={`${l}, ${n} bills`}>
              <span className="ic"><Icon d={CHIP_ICON[k]} size={16} sw={2} /></span><b>{l}</b><span className="n">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="list">{list}</div>

      {busy && <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: "#1d4ed8" }}><Spinner size={12} />{busy}</span>}

      {!(overview && !viewer.level) && (
        <div className="abar">
          <button type="button" className="info" onClick={() => { setSel("all"); setFilter("need"); setOpenCards(new Set()); }} aria-label="Show only the bills waiting for you">
            <strong>{barA.done} of {barA.n} approved</strong>
            <span>{barA.need ? `${barA.need} waiting for you · ${inrS(barA.needAmt)}` : barA.below ? `${barA.below} still with managers below` : "nothing waiting for you"}</span>
          </button>
          <button type="button" className="bigbtn" disabled={!barA.need || !!busy} onClick={() => setSheet({ k: "bulk" })}>
            <Icon d={IC.check} size={18} sw={2.4} />{barA.need ? `${approveWord(scopeBills.filter((r) => r._v === "need"))} ${barA.need}` : "Approve"}
          </button>
        </div>
      )}

    </>
  );

  return (
    <div ref={frameRef} className={`sa${desk ? " desk" : ""}`}>
      <style>{SA_CSS}</style>

      <div className="ttl">
        <div className="l">
          <button type="button" className="round" aria-label="Refresh" onClick={onRefresh}><Icon d={IC.hist} size={18} /></button>
          <h1>Approvals</h1>
        </div>
        <div className="month" role="group" aria-label="Month">
          <button type="button" aria-label="Earlier month" disabled={mi === months.length - 1 || !months.length} onClick={() => setMonth(months[mi + 1])}><Icon d={IC.back} size={18} /></button>
          <span>{month ? monthName(month) : "All"}</span>
          <button type="button" aria-label="Later month" disabled={!month} onClick={() => setMonth(mi > 0 ? months[mi - 1] : "")}><Icon d={IC.next} size={18} /></button>
        </div>
      </div>
      <div className="role">
        {overview && !viewer.level ? <>Overview · <b>every request</b></> : <>Approving as <b>{viewer.name}{viewer.level ? ` · ${viewer.level === "CEO" ? "final approval" : viewer.level}` : ""}</b></>}
      </div>

      {desk ? (
        <div className="cols">
          <aside className="rail" aria-label="Groups">
            <div className="rhead">
              <span>Group by</span>
              <div className="utabs" role="group">
                {["team", "person", "day"].map((k) => <button key={k} type="button" aria-pressed={groupBy === k} onClick={() => regroup(k)}>{GN[k]}</button>)}
              </div>
            </div>
            <div className="glist">
              <button type="button" className="gi" aria-current={sel === "all"} onClick={() => pick("all")}>
                <span className="av all"><Icon d={P.grid} size={16} /></span>
                <span className="t"><b>{GALL[groupBy]}</b><small className={`st ${ast}`}>{atxt} · {inrS(allA.amt)}</small></span>
                {allA.need > 0 ? <span className="c">{allA.need}</span> : <span />}
              </button>
              {groups.map((x) => {
                const [st, txt] = nodeStatus(x.a);
                return (
                  <button key={x.node.id} type="button" className="gi" aria-current={sel === x.node.id} onClick={() => pick(x.node.id)} title={x.node.name}>
                    {groupBy === "day" ? <Av size={32} day={x.node.short} /> : <Av name={x.node.name} text={abbr(groupBy === "team" ? x.node.label : x.node.name)} size={32} />}
                    <span className="t"><b>{groupBy === "person" ? x.node.name : x.node.label}</b><small className={`st ${st}`}>{txt} · {inrS(x.a.amt)}</small></span>
                    {x.a.need > 0 ? <span className="c">{x.a.need}</span> : <span />}
                  </button>
                );
              })}
            </div>
          </aside>
          <div className="main">{mainCol}</div>
        </div>
      ) : <>
      <div className="nodewrap">
        <div className="noderow" role="tablist" aria-label="Groups">
          {/* one tap target, the whole tile: back to All, or (on All) the grouping menu */}
          <button type="button" className="node allnode" role="tab" aria-current={sel === "all"} aria-haspopup="menu" aria-expanded={menu}
            aria-label={`${GALL[groupBy]}, grouped by ${GN[groupBy].toLowerCase()}`}
            onClick={() => (sel !== "all" ? pick("all") : setMenu((m) => !m))}>
            <span className="pile">
              {order.map((k, i) => <span key={k} className={`pav${k === groupBy ? " on" : ""}`} style={{ zIndex: i + 1 }}><Icon d={P[k]} size={18} /></span>)}
              {allA.need > 0 && <span className="bdg">{allA.need}</span>}
            </span>
            <span className="lbl">
              <span className="nm">{GALL[groupBy]}<i className="caret" /></span>
              <span className={`st ${ast}`}>{atxt}</span>
            </span>
          </button>
          {groups.map((x) => {
            const [st, txt] = nodeStatus(x.a);
            return (
              <button key={x.node.id} type="button" className="node" role="tab" aria-current={sel === x.node.id} onClick={() => pick(x.node.id)}>
                <span className={`av${groupBy === "day" ? " day" : ""}`} style={groupBy === "day" ? undefined : { background: avColor(x.node.name) }}>
                  {groupBy === "day" ? x.node.short : abbr(groupBy === "team" ? x.node.label : x.node.name)}
                  {x.a.need > 0 && <span className="bdg">{x.a.need}</span>}
                </span>
                <span className="nm" title={x.node.name}>{x.node.label}</span>
                <span className={`st ${st}`}>{txt}</span>
              </button>
            );
          })}
        </div>
        {menu && (
          <div className="gmenu" role="menu">
            {["team", "person", "day"].map((k) => (
              <button key={k} type="button" role="menuitemradio" aria-checked={groupBy === k} onClick={() => regroup(k)}>
                <Icon d={P[k]} size={18} />By {GN[k].toLowerCase()}{groupBy === k && <span className="tick"><Icon d={IC.check} size={16} /></span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {mainCol}
      </>}

      {sheet?.k === "req" && (
        <RequestSheet key={sheet.r.id} conn={conn} r={sheet.r} me={me} ceo={ceoMode} desk={desk} startReject={!!sheet.reject} onBill={onBill}
          onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); onDone?.(m); }} />
      )}
      <SettlePeek conn={conn} frameRef={frameRef} list={seq} open={peek} me={me} onOpen={setPeek} onBill={onBill} onDone={onDone} />
      {sheet?.k === "advances" && (
        <AdvancesSheet list={selAdv} busy={busy} desk={desk} onClose={() => setSheet(null)}
          onOpen={(r, reject) => setSheet({ k: "req", r, reject })} onApprove={(rs) => approve(rs, "")} />
      )}
      {sheet?.k === "bulk" && (
        <BulkSheet list={scopeBills.filter((r) => r._v === "need")} where={month ? monthName(month) : "your list"} ceo={ceoMode} busy={busy} desk={desk}
          onClose={() => setSheet(null)} onApprove={(rs) => approve(rs, "")} />
      )}
    </div>
  );
}

/* ------------------------------- sheets ---------------------------------- */

const REASONS = ["Personal expense", "Duplicate bill", "Amount does not match", "Not a company expense", "Bill unreadable", "Other"];

/* the bill's photo, in the design's striped box; "Full size" opens the preview */
function BillBox({ conn, r, onBill }) {
  // built once: a fresh file object each render re-runs useFileUrl, whose
  // setState re-renders this box -- an endless loop that froze the app
  const files = useMemo(() => r.bills.map((b) => billFile(b.bill)).filter(Boolean), [r.bills]);
  const f = files[0] || null;
  const img = f?.kind === "image";
  const { status, url } = useFileUrl(img ? conn : null, img ? f : null);
  if (!f) return null;
  return (
    <div className="billbox">
      <button type="button" className="bv" onClick={() => onBill(f, files)} aria-label="Open the bill">
        {img && status === "ready" ? <img src={url} alt="" />
          : img && status === "loading" ? <Spinner size={20} />
          : <span style={{ fontSize: 14, fontWeight: 800, color: f.kind === "pdf" ? "#b42318" : "#475467" }}>{f.kind === "pdf" ? "PDF" : <Icon d={IC.file} size={24} />}</span>}
      </button>
      <div className="bh">
        <span>{r.employeeName} · {shortDate(r.bills[0]?.date)}{files.length > 1 ? ` · ${files.length} photos` : ""}</span>
        <button type="button" onClick={() => onBill(f, files)}>Full size</button>
      </div>
    </div>
  );
}

function RequestSheet({ conn, r, me, ceo, desk, startReject, onBill, onClose, onDone }) {
  const [rejecting, setRejecting] = useState(startReject);
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const need = r._v === "need";
  const held = serviceHeld(r);
  const cash = r.kind === "cash";
  const why = reason === "Other" ? other.trim() : reason;

  const go = async (decision) => {
    setError("");
    if (decision === "Reject" && !why) return setError("Pick a reason.");
    setBusy(decision === "Approve" ? "Approving…" : "Rejecting…");
    try {
      onDone(await decideOne(conn, r, decision, why));
    } catch (e) {
      setBusy("");
      setError(e.message);
    }
  };

  const footer = !need ? (
    <button type="button" className="ec-ghost" onClick={onClose} style={{ ...btn.ghost, flex: 1 }}>Close</button>
  ) : <DecideButtons r={r} rejecting={rejecting} busy={busy} why={why} held={held} onBack={() => { setRejecting(false); setError(""); }} onReject={() => setRejecting(true)} onGo={go} />;

  return (
    <Sheet title={rejecting ? "Reject" : cash ? "Advance request" : need ? "Your decision" : "Bill"} sub={`${r.id} · sent ${when(r.created)}`} onClose={busy ? () => {} : onClose}
      maxWidth={desk ? 600 : 560} footer={footer}>
      <div className="sa-sh">
        {rejecting ? <RejectPick r={r} reason={reason} setReason={setReason} other={other} setOther={setOther} />
          : <ReqInfo conn={conn} r={r} me={me} onBill={onBill} />}
        {error && <Note>{error}</Note>}
      </div>
    </Sheet>
  );
}

/* one decision on one request: the toast's words once it is done */
async function decideOne(conn, r, decision, why) {
  if (decision === "Reject") {
    await rejectSettlements(conn, [r.id], why);
    return `${r.employeeName}: rejected · ${inr(r.amount)}`;
  }
  const x = await decideSettlement(conn, r.id, "Approve", "");
  const nx = x && x.status === "waiting" ? x.steps[x.step] : null;
  return (x ? x.status === "approved" : r.step === r.steps.length - 1) ? `${r.employeeName}: approved and verified · ${inr(r.amount)}`
    : `${r.employeeName}: approved — on to ${nx ? (nx.level === "CEO" ? "the CEO" : nx.name) : "the next approver"}`;
}

/* Reject / Approve (or Back / Reject ₹X while picking the reason) -- the sheet's footer and the peek card's bar */
function DecideButtons({ r, rejecting, busy, why, held, onBack, onReject, onGo }) {
  return rejecting ? <>
    <button type="button" className="ec-ghost" disabled={!!busy} onClick={onBack} style={{ ...btn.ghost, flex: "none" }}>Back</button>
    <button type="button" disabled={!!busy || !why} onClick={() => onGo("Reject")} style={{ ...btn.primary, flex: 1, height: 50, borderRadius: 14, fontSize: 15.5, background: why ? "#d92d20" : "#f2f4f7", color: why ? "#fff" : "#98a2b3", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
      {busy ? <><Spinner />{busy}</> : `Reject ${inr(r.amount)}`}
    </button>
  </> : <>
    <button type="button" disabled={!!busy} onClick={onReject} style={{ ...btn.ghost, flex: "0 0 38%", height: 50, borderRadius: 14, fontSize: 15.5, border: 0, background: "#fef3f2", color: "#b42318" }}>Reject</button>
    <button type="button" className="ec-cta" disabled={!!busy || held} onClick={() => onGo("Approve")} style={{ ...btn.primary, flex: 1, height: 50, borderRadius: 14, fontSize: 15.5, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, ...(held ? { opacity: 0.5 } : null) }}>
      {busy ? <><Spinner />{busy}</> : <><Icon d={IC.check} size={18} sw={2.4} />{toCeo(r) ? "Send to the CEO" : "Approve"}</>}
    </button>
  </>;
}

function RejectPick({ r, reason, setReason, other, setOther }) {
  const cash = r.kind === "cash";
  return <>
    <div className="approval bad">
      <span className="sev" style={{ color: "#b42318" }}><Icon d={IC.x} size={20} /></span>
      <div><strong>{cash ? r.purpose || "Advance request" : r.bills[0]?.title || "Bill"} · {inr(r.amount)}</strong><p>{r.employeeName} sees the reason. Final.</p></div>
    </div>
    <div className="reasons">
      {REASONS.map((x) => <button key={x} type="button" aria-pressed={reason === x} onClick={() => setReason(x)}>{x}</button>)}
    </div>
    {reason === "Other" && (
      <div className="field">
        <label htmlFor={`sa-other-${r.id}`}>Reason</label>
        <input id={`sa-other-${r.id}`} type="text" maxLength={140} autoFocus value={other} onChange={(e) => setOther(e.target.value)} placeholder="In a line" autoComplete="off" />
      </div>
    )}
  </>;
}

/* the request's details: the bill (photo = false on a peek card: its photo is the card's top), the chain,
   the check, the details table, notes, duplicates */
function ReqInfo({ conn, r, me, onBill, photo = true }) {
  const need = r._v === "need";
  const held = serviceHeld(r);
  const cash = r.kind === "cash";
  const b = r.bills[0];
  const score = scoreOf(r);
  const d = dupOf(r);
  const rejectedBy = r.steps.find((s) => s.decision === "Rejected");
  const box = r._v === "rejected"
    ? { cls: "bad", icon: IC.x, color: "#b42318", t: `Rejected${rejectedBy ? ` by ${rejectedBy.name}` : ""}`, p: r.note || rejectedBy?.note || "" }
    : r._v === "approved"
      ? { cls: "ok", icon: IC.check, color: "#067647", t: "Approved and verified", p: r.booked?.paid ? "Paid." : r.booked?.withSalary ? `With ${salaryWord(r.booked.payrollDate).replace(/^N/, "n")}.` : "" }
    : r._v === "up"
      ? { cls: "ok", icon: IC.check, color: "#067647", t: `You approved · with ${shortLevel(levelAt(r))}`, p: "" }
    : cash
      ? { cls: "adv", icon: P.case, color: "#7c3aed", t: need ? "Needs your decision" : `With ${shortLevel(levelAt(r))} first`, p: r.purpose }
      : { cls: score >= 90 && !d ? "ok" : "warn", icon: score >= 90 && !d ? IC.check : P.flag, color: score >= 90 && !d ? "#067647" : "#b54708",
        t: `${need ? "Needs your decision" : `With ${shortLevel(levelAt(r))} first`}${score >= 0 ? ` · ${Math.round(score)}% match` : " · not checked"}`,
        p: b?.reason ? proofOf(b.reason).text : score >= 90 ? "Total and date match the bill." : "" };

  return <>
    {cash ? (
      <div className="advhead"><small>Advance request</small><strong>{inr(r.amount)}</strong><span>{r.purpose || "—"} · sent {shortDate(String(r.created).slice(0, 10))}</span></div>
    ) : photo ? <BillBox conn={conn} r={r} onBill={onBill} /> : null}
    <ChainLine r={r} me={me} />
    {photo && (
      <div className="head">
        <strong>{cash ? r.employeeName : `${b?.title || "Bill"} · ${inr(r.amount)}`}</strong>
        <p>{[cash ? "" : r.employeeName, r.hq, byTeamName(r), cash ? "" : typeKey(r)[1]].filter(Boolean).join(" · ")}</p>
      </div>
    )}
    <div className={`approval ${box.cls}`}>
      <span className="sev" style={{ color: box.color }}><Icon d={box.icon} size={20} /></span>
      <div><strong>{box.t}</strong>{box.p && <p>{box.p}</p>}</div>
    </div>
    {need && held && <Note tone="info" style={{ color: "#b54708", background: "#fffaeb" }}>{HELD_NOTE}{r.service?.state ? ` · ${r.service.state.toLowerCase()}` : ""}</Note>}
    {r.resent && <Note tone="info" style={{ color: "#b54708", background: "#fffaeb" }}>Sent again · rejected before{r.resent.by ? ` by ${r.resent.by}` : ""}{r.resent.note ? `: “${r.resent.note}”` : ""}</Note>}
    {r.type === "Doctor service" && (r.service || held) && <TypeInfo r={r} />}
    <div className="kvt" aria-label="Details">
      {cash ? <>
        <div><small>Purpose</small><b>{r.purpose || "—"}</b><span /></div>
        <div><small>Amount</small><b>{inr(r.amount)}</b><span /></div>
      </> : <>
        <div><small>Bill date</small><b>{shortDate(b?.date) || "—"}</b><span /></div>
        <div><small>Amount</small><b>{inr(r.amount)}</b><span /></div>
        <div className={score >= 0 && score < 70 ? "bad" : ""}><small>Bill check</small><b>{score >= 0 ? `${Math.round(score)}%` : "Not checked"}</b>{score >= 90 ? <span className="ok"><Icon d={IC.check} size={16} sw={2.5} /></span> : score >= 0 ? <span className="no"><Icon d={IC.x} size={16} sw={2.5} /></span> : <span />}</div>
        <div className={d ? "bad" : ""}><small>Duplicate</small><b>{d ? (d.sure ? "Claimed before" : "Looks claimed") : "None found"}{d?.employeeName && <em>{d.employeeName}</em>}</b>{d ? <span className="no"><Icon d={IC.x} size={16} sw={2.5} /></span> : <span className="ok"><Icon d={IC.check} size={16} sw={2.5} /></span>}</div>
        <div><small>Type</small><b>{typeLine(r) || "Own"}</b><span /></div>
      </>}
      <div><small>Sent</small><b>{when(r.created)}</b><span /></div>
    </div>
    {r.steps.some((s) => s.note) && (
      <div className="steps">
        {r.steps.filter((s) => s.note).map((s, i) => <span key={i}><b>{s.name}</b> ({shortLevel(s.level)}): {s.note}</span>)}
      </div>
    )}
    {!cash && r.bills.filter((x) => x.dup).map((x, i) => <DupCompare key={i} conn={conn} b={x} employee={r.employeeName} onBill={onBill} />)}
    {need && <p className="note">Reject is final · not paid.</p>}
  </>;
}
const byTeamName = (r) => (r.team && r.team !== r.hq ? r.team : "");

/* 10 Dec 2026 (the user): a bill opens as a Blinkit peek card (claimPeek.jsx) -- the photo on top,
   the same details as the sheet under it, Reject / Approve in the bar; swipe for the next bill in
   the list. A decision moves on to the next card. Advance requests keep their sheet. */
function SettlePeek({ conn, frameRef, list, open, me, onOpen, onBill, onDone }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const oid = open?.id || null;
  const startReject = !!open?.reject;
  useEffect(() => { setRejecting(startReject); setReason(""); setOther(""); setError(""); setBusy(""); }, [oid, startReject]);
  const why = reason === "Other" ? other.trim() : reason;
  const go = async (r, decision) => {
    setError("");
    if (decision === "Reject" && !why) return setError("Pick a reason.");
    const at = list.findIndex((x) => x.id === r.id);
    const next = list[at + 1]?.id || list[at - 1]?.id || null;
    setBusy(decision === "Approve" ? "Approving…" : "Rejecting…");
    try {
      const msg = await decideOne(conn, r, decision, why);
      setBusy("");
      onOpen(next ? { id: next } : null);
      onDone(msg);
    } catch (e) {
      setBusy("");
      setError(e.message);
    }
  };
  const entries = list.map((r) => {
    const [cls, txt] = statusText(r);
    return {
      id: r.id,
      title: r.bills[0]?.title || "Bill",
      sub: [r.employeeName, dayName(dayOf(r)), typeKey(r)[1]].filter(Boolean).join(" · "),
      amount: r.amount,
      chip: [cls, txt],
      files: r.bills.map((x) => billFile(x.bill)).filter(Boolean),
      body: ({ me: on }) => (
        <div className="sa-sh peek">
          {on && rejecting ? <RejectPick r={r} reason={reason} setReason={setReason} other={other} setOther={setOther} />
            : <ReqInfo conn={conn} r={r} me={me} onBill={onBill} photo={false} />}
          {on && error && <Note>{error}</Note>}
        </div>
      ),
      bar: ({ me: on }) => (r._v !== "need" ? (
        <p className="m-0 py-2 text-center text-13 font-semibold text-ds-secondary">{txt}</p>
      ) : (
        <div className="flex items-center gap-2">
          <DecideButtons r={r} rejecting={on && rejecting} busy={on ? busy : ""} why={why} held={serviceHeld(r)}
            onBack={() => { setRejecting(false); setError(""); }} onReject={() => setRejecting(true)} onGo={(dcs) => go(r, dcs)} />
        </div>
      )),
    };
  });
  return <ClaimPeek conn={conn} frameRef={frameRef} entries={entries} id={oid} onId={(id) => onOpen(id ? { id } : null)} onBill={onBill} />;
}

function AdvancesSheet({ list, busy, desk, onClose, onOpen, onApprove }) {
  const sorted = list.slice().sort((x, y) => (y._v === "need") - (x._v === "need") || String(y.created).localeCompare(String(x.created)));
  const need = sorted.filter((r) => r._v === "need");
  return (
    <Sheet title="Advance requests" sub={need.length ? `${need.length} waiting for you · ${inr(sum(need))}` : `${list.length} in view`} onClose={busy ? () => {} : onClose} maxWidth={desk ? 600 : 560}
      footer={need.length ? (
        <button type="button" className="ec-cta" disabled={!!busy} onClick={() => onApprove(need)} style={{ ...btn.primary, flex: 1, height: 50, borderRadius: 14, fontSize: 15.5, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          {busy ? <><Spinner />{busy}</> : <><Icon d={IC.check} size={18} sw={2.4} />{need.every(toCeo) ? "Send" : "Approve"} all {need.length} · {inrS(sum(need))}</>}
        </button>
      ) : <button type="button" className="ec-ghost" onClick={onClose} style={{ ...btn.ghost, flex: 1 }}>Close</button>}>
      <div className="sa-sh">
        <div className="sa advlist" style={{ display: "block", maxWidth: "none" }}>
          {sorted.map((r, i) => {
            const [st, txt] = statusText(r);
            return (
              <div key={r.id} className="brow" role="button" tabIndex={0} style={{ gridTemplateColumns: "36px 1fr auto", borderTop: i ? undefined : 0 }} onClick={() => onOpen(r)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(r); }}>
                <Av name={r.employeeName} size={36} />
                <span className="m">
                  <strong>{r.purpose || "Advance request"}</strong>
                  <span>{r.employeeName} · {r.hq || r.team} · {shortDate(String(r.created).slice(0, 10))}</span>
                </span>
                <span className="r">
                  <b>{inr(r.amount)}</b>
                  {r._v === "need" ? (
                    <span className="pair">
                      <button type="button" className="quick rej" disabled={!!busy} aria-label="Reject" onClick={(e) => { e.stopPropagation(); onOpen(r, true); }}><Icon d={IC.x} size={13} sw={2.5} /></button>
                      <button type="button" className="quick" style={{ height: 28, padding: "0 10px", fontSize: 12.5 }} disabled={!!busy} aria-label="Approve" onClick={(e) => { e.stopPropagation(); onApprove([r]); }}><Icon d={IC.check} size={13} sw={2.5} />{toCeo(r) ? "Send" : "Approve"}</button>
                    </span>
                  ) : <small className={st}>{txt}</small>}
                </span>
              </div>
            );
          })}
          {!sorted.length && <div className="empty flat">No advance requests in this view.</div>}
        </div>
      </div>
    </Sheet>
  );
}

function BulkSheet({ list, where, ceo, busy, desk, onClose, onApprove }) {
  const can = list.filter((r) => !serviceHeld(r));
  const good = can.filter(clean);
  const look = can.filter((r) => !clean(r));
  const held = list.length - can.length;
  const word = can.length && can.every(toCeo) ? "Send" : "Approve";
  return (
    <Sheet title={`${word} ${can.length}`} sub={inr(sum(can))} onClose={busy ? () => {} : onClose} maxWidth={desk ? 560 : 520}
      footer={<>
        {look.length > 0 && good.length > 0 && (
          <button type="button" className="ec-ghost" disabled={!!busy} onClick={() => onApprove(can)} style={{ ...btn.ghost, flex: "none", height: 50, borderRadius: 14, border: 0, color: "#1d4ed8" }}>All {can.length}</button>
        )}
        <button type="button" className="ec-cta" disabled={!!busy || !can.length} onClick={() => onApprove(good.length ? good : can)} style={{ ...btn.primary, flex: 1, height: 50, borderRadius: 14, fontSize: 15.5, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          {busy ? <><Spinner />{busy}</> : good.length && look.length ? `${word} ${good.length} clean` : `${word} ${can.length}`}
        </button>
      </>}>
      <div className="sa-sh">
        <div className="approval ok">
          <span className="sev" style={{ color: "#067647" }}><Icon d={IC.check} size={20} /></span>
          <div><strong>{plural(can.length, "bill")} · {inr(sum(can))}</strong><p>Waiting on you in {where}.{ceo ? " Final · paid with salary." : ""}</p></div>
        </div>
        <div className="detail">
          <div><small>Bill matches</small><b style={{ color: "#067647" }}>{plural(good.length, "bill")}</b></div>
          <div><small>Needs a look</small><b style={{ color: look.length ? "#b42318" : undefined }}>{plural(look.length, "bill")}</b></div>
        </div>
        {look.length > 0 && <p className="note">Open the flagged ones one by one.</p>}
        {held > 0 && <p className="note">{plural(held, "bill")} wait for doctor service.</p>}
      </div>
    </Sheet>
  );
}

/* the look shared with the expense approvals page (9 Dec 2026: same design, its own data) */
export { SA_CSS, fitPx, Av, Bar, P, abbr, avColor, inrS, monthName, plural, shortNames, sum };
