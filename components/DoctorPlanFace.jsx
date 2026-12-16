import React from "react";
import { Check } from "lucide-react";
import { specialityLabel } from "./doctorRow";
import { ROI_TARGET, ago } from "./doctorCardMetrics";
import { openTag, tagsOf, useTagStore } from "./DoctorTagAsk";

/**
 * DoctorPlanFace -- the Doctor page's card body, compact design A (chosen
 * 15 Dec 2026):
 *   1  name, DR code in a light shade ............ ROI (coloured)
 *   2  speciality · HQ · Need · Since
 *   3  clinics and hospitals                         (scrolls sideways)
 *   4  issues, then the manager's tags               (scrolls sideways)
 *   5  visits: date, who went, POB                   (scrolls sideways)
 *
 * Props
 *   info      deriveDoctor's view of the row (name, code, speciality, hq)
 *   metrics   doctorCardMetrics.js numbers | undefined (loading) | "error"
 *   ticked    true / false while selecting, undefined otherwise
 *   foot      a small line under the card (e.g. "Planned Fri 12")
 */

const TONES = {
  good: { ink: "#15803d", bar: "#22a05b", bg: "#ecfdf3" },
  mid: { ink: "#b45309", bar: "#d97706", bg: "#fffaeb" },
  low: { ink: "#b42318", bar: "#e0443a", bg: "#fef3f2" },
  none: { ink: "#667085", bar: "#d0d5dd", bg: "#f2f4f7" },
};
const toneOf = (roi) => (roi == null ? TONES.none : roi >= ROI_TARGET ? TONES.good : roi >= 1.5 ? TONES.mid : TONES.low);
const ISSUE = {
  roi: { bg: "#fef3f2", ink: "#b42318" },
  visit: { bg: "#fffaeb", ink: "#93370d" },
  pob: { bg: "#fffaeb", ink: "#93370d" },
  below: { bg: "#fffaeb", ink: "#93370d" },
};

// The sideways rows: no scrollbar, momentum on phones.
const SCROLL_CSS = `.dpf-x{display:flex;gap:5px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch;min-width:0}.dpf-x::-webkit-scrollbar{display:none}.dpf-x>*{flex:none}.dpf-tags{padding:7px 0;margin:-7px 0}.dpf-tg{position:relative}.dpf-tg::before{content:"";position:absolute;inset:-7px -2px}`;

/**
 * `big`: the doctor popup's header (larger name, wraps instead of cutting).
 * `noPlaces`: leave out the clinics row (the popup lists them below).
 * `codeEl`: draw the code with this (the popup's copy button).
 * `peek`: only the figures for the doctor popup's header (design B, 15 Dec
 *   2026): one line "ROI 7.5x | Need None | Since 2.6y", then the issues and
 *   tags, then the visits with POB. The popup draws the name line itself.
 */
/*
 * A clinic's name alone for the card's chip: ERP's title often carries the
 * whole address ("ANNAI MEDICAL CENTER B 3 CHERAN NAGAR COIMBATORE" ->
 * "Annai Medical Center"). Up to the last facility word (Clinic, Hospital,
 * Center...); else before a comma, a door number or "No", "Plot", "Opp"...;
 * at most 4 words. The full title stays in the tooltip (the user, 16 Dec 2026).
 */
const KIND = /\b(clinics?|hospitals?|cent(?:er|re)|nursing\s+home|poly\s?clinic|healthcare|health\s+care|care|diagnostics?|labs?|laborator(?:y|ies)|medicals?|pharmacy|maternity|dispensary|institute|speciality|specialty|eye\s+care)\b/gi;
function shortPlace(name) {
  const s = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!s) return s;
  let cut = s.split(/\s*[,;(|]\s*|\s+-\s+/)[0];
  // Up to the last facility word ("Annai Medical Center", "Sri Ram Clinic").
  let last = -1, m;
  KIND.lastIndex = 0;
  while ((m = KIND.exec(cut))) last = m.index + m[0].length;
  if (last > 0) {
    return cut.slice(0, last).trim();
  }
  // Else stop before a door number, "No", "#", "Door", "Plot", "Opp", "Near".
  const stop = cut.search(/\s(?:\S*\d\S*|no\.?|#|door|plot|opp\.?|near|beside|behind)(?=\s|$)/i);
  if (stop > 0) cut = cut.slice(0, stop);
  const words = cut.split(" ");
  return (words.length > 4 ? words.slice(0, 4).join(" ") : cut).trim();
}

export default function DoctorPlanFace({ info, metrics, verified = false, ticked, foot, corner = null, big = false, noPlaces = false, codeEl = null, peek = false, compact = false }) {
  const loading = metrics === undefined;
  const failed = metrics === "error";
  const m = loading || failed ? null : metrics;
  const roi = m?.roi ?? null;
  const tone = toneOf(roi);
  const spec = specialityLabel(info.speciality);
  const pct = roi == null ? null : Math.round((roi / ROI_TARGET) * 100);
  const clinics = m?.clinics ?? [];
  const issues = m?.issues ?? (m?.issue ? [m.issue] : []);
  // A manager's tags (DoctorTagAsk.jsx), before the issues in the same row.
  const tags = tagsOf(useTagStore(), info.code);
  const visits = m?.recent ?? m?.last3 ?? [];
  const need = !m || m.noService || m.svcTotal === 0 ? "—" : m.need > 0 ? short(m.need) : "None";
  const needFull = m && m.need > 0 && !m.noService && m.svcTotal ? `Support needed ${rupees(m.need)}` : undefined;

  const issueChips = issues.map((x) => {
    const c = ISSUE[x.kind] ?? ISSUE.below;
    return (
      <span key={"i" + x.text} style={{ ...P.chip, background: c.bg, color: c.ink, fontWeight: 600 }}>
        <Warn />
        {x.text}
      </span>
    );
  });
  // A tag opens its sheet (Mark done / Confirm); "to confirm" ones are dashed.
  const tagChips = tags.map((t) => (
    <span
      key={"t" + t.key}
      className="dpf-tg"
      role="button"
      tabIndex={0}
      aria-label={`${t.label}${t.waiting ? ", marked done, to confirm" : ""}. Open tag`}
      onClick={(e) => {
        e.stopPropagation();
        openTag(t.rec);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          openTag(t.rec);
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ ...P.chip, ...P.tag, cursor: "pointer", ...(t.waiting ? { borderStyle: "dashed", color: "#667085" } : null) }}
    >
      {t.waiting ? (
        <Check size={10} strokeWidth={3} aria-hidden="true" style={{ flex: "none" }} />
      ) : (
        <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: t.color, flex: "none" }} />
      )}
      {t.label}
      {t.waiting ? " · to confirm" : ""}
    </span>
  ));

  if (peek) {
    return (
      <div style={{ ...P.wrap, gap: 10 }}>
        <style href="elbrit-doctor-plan-face" precedence="default">{SCROLL_CSS}</style>
        <div style={P.strip}>
          {loading ? (
            <Bar w={150} h={22} r={999} />
          ) : (
            <>
              <b
                style={{ ...P.roiPill, background: tone.bg, color: tone.ink }}
                title={pct == null ? "ROI not known" : `${pct}% of the ${ROI_TARGET}x target`}
              >
                ROI {roi == null ? "—" : `${roi.toFixed(1)}x`}
              </b>
              <i aria-hidden="true" style={P.sep} />
              <span title={needFull}>
                Need <b style={P.subB}>{need}</b>
              </span>
              <i aria-hidden="true" style={P.sep} />
              <span title={m?.firstT ? `First support ${ago(m.firstT)}` : undefined}>
                Since <b style={P.subB}>{m?.firstT ? since(m.firstT) : "—"}</b>
              </span>
            </>
          )}
        </div>
        {!loading && (issueChips.length || tagChips.length) ? (
          <div data-peek-noswipe className="dpf-x dpf-tags" aria-label="Issues and tags">
            {issueChips}
            {tagChips}
          </div>
        ) : null}
        {loading ? null : visits.length ? (
          <div data-peek-noswipe className="dpf-x" aria-label="Last visits and POB">
            {visits.map((v, i) => (
              <span key={i} style={{ ...P.visit, height: 24, padding: "0 8px", fontSize: 11.5 }}>
                {shortDate(v.t)} <b style={P.vWho}>{v.who}{v.joint ? "+" : ""}</b>
                {" · "}
                {v.pob ? <b style={P.pobYes}>POB {short(v.pob)}</b> : <span style={P.pobNo}>No POB</span>}
              </span>
            ))}
          </div>
        ) : (
          <div style={{ color: "#7d8696", fontSize: 12 }}>No visits yet</div>
        )}
      </div>
    );
  }

  return (
    <div style={P.wrap}>
      <style href="elbrit-doctor-plan-face" precedence="default">{SCROLL_CSS}</style>

      {/* 1  name, code ........ ROI */}
      <div style={P.row}>
        {ticked !== undefined ? (
          <span aria-hidden="true" style={{ ...P.tick, ...(ticked ? P.tickOn : null) }}>
            {ticked ? (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            ) : null}
          </span>
        ) : null}
        <b data-open="" style={big ? { ...P.name, ...P.nameBig } : P.name}>{info.name || info.code}</b>
        {verified ? (
          // Verified: a visiting card is saved for this doctor (doctorVerified.js).
          <span role="img" aria-label="Verified" title="Verified" style={{ flex: "none", display: "inline-grid", placeItems: "center", width: 16, height: 16, borderRadius: "50%", background: "#12b76a", color: "#fff", alignSelf: "center" }}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
          </span>
        ) : null}
        {info.code && info.code !== info.name ? codeEl ?? <span style={big ? { ...P.code, fontSize: 12 } : P.code}>{info.code}</span> : null}
        <span style={P.grow} />
        {loading ? (
          <Bar w={34} h={14} />
        ) : (
          <b
            style={{ ...P.roi, ...(big ? { fontSize: 16 } : null), color: tone.ink }}
            title={pct == null ? "ROI not known" : `${pct}% of the ${ROI_TARGET}x target`}
            aria-label={roi == null ? "ROI not known" : `ROI ${roi.toFixed(1)}x against ${ROI_TARGET}x`}
          >
            {roi == null ? "—" : `${roi.toFixed(1)}x`}
          </b>
        )}
        {corner}
      </div>

      {/* 2  speciality · HQ · Need · Since */}
      {/* Speciality and HQ give way first; Need and Since always show whole. */}
      <div style={P.sub}>
        <span style={P.subL}>{[spec, info.hq].filter(Boolean).join(" · ") || "—"}</span>
        {compact ? null : (
        <>
        <span style={P.subR} title={needFull}>
          {" · Need "}
          {loading ? <Bar w={30} h={9} /> : <b style={P.subB}>{need}</b>}
        </span>
        <span style={P.subR} title={m?.firstT ? `First support ${ago(m.firstT)}` : undefined}>
          {" · Since "}
          {loading ? <Bar w={18} h={9} /> : <b style={P.subB}>{m?.firstT ? since(m.firstT) : "—"}</b>}
        </span>
        </>
        )}
      </div>

      {/* compact (the map's collapsed card): name, ROI and one line only */}
      {compact ? null : loading ? (
        <>
          <div style={{ ...P.row, marginTop: 6, gap: 4 }}>
            <Bar w={96} h={20} r={5} />
            <Bar w={80} h={20} r={5} />
          </div>
          <div style={{ ...P.row, marginTop: 4, gap: 4 }}>
            <Bar w={120} h={20} r={5} />
          </div>
        </>
      ) : (
        <>
          {/* 3  locations (sideways) */}
          {!noPlaces && clinics.length ? (
            <div data-peek-noswipe className="dpf-x" style={{ marginTop: 6 }} aria-label="Clinics and hospitals">
              {clinics.map((c) => (
                <span key={c.name} style={{ ...P.chip, ...P.place }} title={`${c.name} · ${c.kind}`}>
                  <Pin />
                  {shortPlace(c.name)}
                </span>
              ))}
            </div>
          ) : null}

          {/* 4  issues + tags (sideways) */}
          {issueChips.length || tagChips.length ? (
            <div data-peek-noswipe className="dpf-x dpf-tags" style={{ marginTop: 4 }} aria-label="Issues and tags">
              {issueChips}
              {tagChips}
            </div>
          ) : null}

          {/* 5  visits with POB (sideways) */}
          {visits.length ? (
            <div data-peek-noswipe className="dpf-x" style={{ marginTop: 4 }} aria-label="Last visits and POB">
              {visits.map((v, i) => (
                <span key={i} style={P.visit}>
                  {shortDate(v.t)} <b style={P.vWho}>{v.who}{v.joint ? "+" : ""}</b>
                  {" · "}
                  {v.pob ? <b style={P.pobYes}>POB {short(v.pob)}</b> : <span style={P.pobNo}>No POB</span>}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ marginTop: 4, color: "#7d8696", fontSize: 11 }}>No visits yet</div>
          )}
        </>
      )}

      {foot ? <div style={{ marginTop: 6 }}>{foot}</div> : null}
    </div>
  );
}

function Warn() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}
function Pin() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </svg>
  );
}
function Bar({ w, h = 11, r = 4 }) {
  return <span className="dr-sk" style={{ display: "inline-block", width: w, height: h, borderRadius: r, verticalAlign: "middle" }} />;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (t) => {
  const d = new Date(t);
  return `${d.getDate()} ${MON[d.getMonth()]}`;
};
// First support, short: "8m", "1.5y" ("<1m" this month).
const since = (t) => {
  const months = (Date.now() - t) / (30.44 * 864e5);
  if (months < 1) return "<1m";
  if (months < 12) return `${Math.floor(months)}m`;
  return `${(months / 12).toFixed(1).replace(/\.0$/, "")}y`;
};
const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const short = (n) => {
  if (n >= 100000) return `₹${(n / 100000).toFixed(n >= 1000000 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(n)}`;
};

const NAVY = "#1e2a5a";
const P = {
  wrap: { display: "flex", flexDirection: "column", minWidth: 0 },
  row: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 },
  grow: { flex: 1, minWidth: 4 },
  tick: { flex: "none", width: 16, height: 16, borderRadius: 5, border: "1.5px solid #98a2b3", boxSizing: "border-box", display: "grid", placeItems: "center", background: "#fff" },
  tickOn: { background: NAVY, borderColor: NAVY },
  name: { fontSize: 13.5, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, cursor: "pointer", lineHeight: 1.25 },
  nameBig: { fontSize: 17, lineHeight: 1.25, whiteSpace: "normal", overflowWrap: "anywhere", cursor: "default" },
  code: { flex: "none", fontSize: 11, fontWeight: 500, color: "#7d8696" },
  roi: { flex: "none", fontSize: 14, fontWeight: 800, lineHeight: 1 },
  sub: { marginTop: 2, minWidth: 0, display: "flex", whiteSpace: "pre", fontSize: 11, color: "#5d6779", lineHeight: 1.35 },
  subL: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" },
  subR: { flex: "none" },
  subB: { color: NAVY, fontWeight: 700 },
  strip: { display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: 6, fontSize: 12.5, color: "#5d6779" },
  roiPill: { display: "inline-flex", alignItems: "center", height: 24, padding: "0 10px", borderRadius: 999, fontSize: 12.5, fontWeight: 700 },
  sep: { width: 1, height: 13, background: "#e4e7ec", margin: "0 10px", flex: "none" },
  chip: { display: "inline-flex", alignItems: "center", gap: 3, height: 19, padding: "0 6px", borderRadius: 5, fontSize: 11, boxSizing: "border-box", whiteSpace: "nowrap" },
  place: { background: "#f2f4f7", color: "#475467", fontWeight: 500 },
  tag: { background: "#fff", border: "1px solid #e4e7ec", color: "#344054", fontWeight: 600 },
  visit: { display: "inline-flex", alignItems: "center", gap: 3, height: 19, padding: "0 6px", borderRadius: 5, border: "1px solid #eceef2", background: "#f8f9fb", fontSize: 11, color: "#5d6779", whiteSpace: "nowrap", boxSizing: "border-box" },
  vWho: { color: NAVY, fontWeight: 700 },
  pobYes: { color: "#067647", fontWeight: 700 },
  pobNo: { color: "#a4abb8" },
};
