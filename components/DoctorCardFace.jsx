import React, { useEffect, useRef, useState } from "react";
import { copyText, specialityLabel, titleCase } from "./doctorRow";

/*
 * DoctorCardFace: the inside of a doctor card, shared by the list card
 * (DoctorCard.jsx) and the map's swipe card and side list (DoctorMapView.jsx),
 * so every doctor looks the same everywhere. The look is the live app's card:
 *
 *   [initials]  Name                      ⧉ DR-70337
 *               SPECIALITY                ⌖ HQ-Nellore
 *               Elbrit AP                     Nellore
 *   foot (distance, "Planned Fri 12")     [buttons]
 *
 * Plain white, one quiet button style. The caller passes `info` (deriveDoctor's
 * reading of the row), its own buttons, and what goes at the bottom left.
 */

const MAX_TAGS = 2;

// The rows layout: each row has a left end and a right end.
const R = {
  row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minWidth: 0 },
  end: { flex: "0 1 auto", minWidth: 0, maxWidth: "55%", justifyContent: "flex-end", textAlign: "right", fontSize: 12, color: "#6a7282" },
};

export const FACE_CSS = `
.dcf-btn{transition:background .15s,border-color .15s,transform .12s}
.dcf-btn:active{transform:scale(.97)}
@media (hover:hover){.dcf-btn:hover{background:#e0e7ff;border-color:#a5b4fc}}
.dcf-btn:focus-visible,.dcf-open:focus-visible,.dcf-copy:focus-visible{outline:2px solid #4338ca;outline-offset:2px}
.dcf-copy::after{content:"";position:absolute;inset:-8px -4px}
@media (prefers-reduced-motion:reduce){.dcf-btn{transition:none}.dcf-btn:active{transform:none}}
`;

export function FaceStyles() {
  return <style href="elbrit-doctor-face" precedence="default">{FACE_CSS}</style>;
}

const F = {
  wrap: { display: "flex", flexDirection: "column", gap: 10, minWidth: 0, height: "100%" },
  top: { display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0 },
  av: { position: "relative", flex: "none", width: 40, height: 40, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 14, fontWeight: 700, letterSpacing: ".02em" },
  mid: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 7 },
  name: { maxWidth: "100%", margin: 0, fontSize: 15, fontWeight: 700, lineHeight: 1.3, color: "#1e2a5a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  spec: { display: "inline-block", padding: "3px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 700, letterSpacing: ".04em", lineHeight: 1.35, whiteSpace: "nowrap" },
  tags: { display: "flex", flexWrap: "nowrap", overflow: "hidden", gap: 5, marginTop: 3, maxWidth: "100%" },
  tag: { display: "inline-block", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 600, lineHeight: 1.35, background: "#eef2ff", color: "#4338ca" },
  right: { flex: "none", maxWidth: "42%", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5, fontSize: 12, color: "#6a7282", textAlign: "right" },
  line: { display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", whiteSpace: "nowrap" },
  ell: { overflow: "hidden", textOverflow: "ellipsis" },
  city: { fontSize: 11, color: "#99a1af", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  copy: { position: "relative", display: "inline-flex", alignItems: "center", gap: 5, margin: 0, padding: 0, border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", fontVariantNumeric: "tabular-nums" },
  foot: { display: "flex", alignItems: "center", gap: 8, minWidth: 0, marginTop: "auto" },
  left: { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, fontWeight: 600, color: "#6a7282", whiteSpace: "nowrap", overflow: "hidden" },
  btns: { display: "flex", gap: 8, flex: "none" },
  openBtn: { display: "contents" },
};

/** One quiet button, the live card's Add POB look. `href` makes it a link. */
export function FaceButton({ icon, children, onClick, href, label }) {
  const style = {
    boxSizing: "border-box",
    height: 30,
    padding: "0 11px",
    borderRadius: 9,
    border: "1px solid #c7d2fe",
    background: "#eef2ff",
    color: "#4338ca",
    fontSize: 12.5,
    fontWeight: 600,
    fontFamily: "inherit",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    cursor: "pointer",
    textDecoration: "none",
    whiteSpace: "nowrap",
  };
  const stop = (e) => e.stopPropagation();
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="dcf-btn" style={style} onClick={stop} onPointerDown={stop}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      className="dcf-btn"
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * Directions, as a corner icon: the road sign (a diamond with a turn arrow)
 * maps apps use, so it cannot be mistaken for a share / send arrow.
 */
export function DirectionsCorner({ href, label = "Directions" }) {
  const stop = (e) => e.stopPropagation();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title="Directions"
      className="dcf-btn"
      onClick={stop}
      onPointerDown={stop}
      style={{ flex: "none", width: 32, height: 32, boxSizing: "border-box", display: "grid", placeItems: "center", borderRadius: 9, border: "1px solid #c7d2fe", background: "#eef2ff", color: "#4338ca", textDecoration: "none" }}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10.6 2.9a2 2 0 0 1 2.8 0l7.7 7.7a2 2 0 0 1 0 2.8l-7.7 7.7a2 2 0 0 1-2.8 0l-7.7-7.7a2 2 0 0 1 0-2.8Z" />
        <path d="M9 15v-2.5a2 2 0 0 1 2-2h4.5" />
        <path d="m13.5 8 2.5 2.5-2.5 2.5" />
      </svg>
    </a>
  );
}

const svg = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
export const ICONS = {
  plan: (
    <svg {...svg}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  ),
  pob: (
    <svg {...svg} strokeWidth={2.4}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  dir: (
    <svg {...svg}>
      <path d="m3 11 18-8-8 18-2-8-8-2Z" />
    </svg>
  ),
};

function CopyIcon({ done }) {
  return done ? (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  ) : (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" strokeLinecap="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function TickMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * @param info        deriveDoctor(row)
 * @param onOpen      tapping the initials or the name (omit: not a button)
 * @param ticked      Select mode: true ticked, false tickable, undefined off
 * @param tickColor   the ticked avatar's colour
 * @param showCode    draw the DR code with its copy button
 * @param onCopyCode  told after a copy
 * @param foot        bottom left (distance, "Planned Fri 12", a status tag)
 * @param buttons     bottom right
 * @param corner      a node pinned to the top-right corner (the map's Directions)
 * @param rows        list card: three rows, each with a left and a right end --
 *                    badge + name | code, speciality | HQ, division | city
 * @param stacked     narrow card (phone map): details stack under the name and
 *                    `foot` joins the city line, leaving the bottom to the buttons
 */
export default function DoctorCardFace({ info, verified = false, onOpen, ticked, tickColor = "#155dfc", showCode = true, onCopyCode, foot, buttons, stacked = false, rows = false, corner }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const tone = info.tone.hex;
  const spec = specialityLabel(info.speciality);
  const code = showCode && info.code && info.code !== info.name ? info.code : "";
  const hq = info.hq || "";
  const city = titleCase(info.city);
  const tags = info.tags || [];
  const shown = tags.slice(0, MAX_TAGS);
  const more = tags.length - shown.length;

  const copy = async (e) => {
    e.stopPropagation();
    if (!(await copyText(code))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1400);
    onCopyCode?.({ code, doctor: info.doctor });
  };

  const isTicked = ticked === true;
  const avatar = (
    <span
      aria-hidden="true"
      data-open=""
      style={{
        ...F.av,
        background: isTicked ? tickColor : tone.avatar,
        color: tone.text,
        boxShadow: ticked === false ? "inset 0 0 0 2px #c5cadb" : "none",
      }}
    >
      {isTicked ? <TickMark /> : info.initials}
    </span>
  );
  // The rows layout's badge: smaller, on the name's line.
  const smallAvatar = (
    <span
      aria-hidden="true"
      data-open=""
      style={{
        ...F.av,
        width: 30,
        height: 30,
        fontSize: 11.5,
        background: isTicked ? tickColor : tone.avatar,
        color: tone.text,
        boxShadow: ticked === false ? "inset 0 0 0 2px #c5cadb" : "none",
      }}
    >
      {isTicked ? <TickMark /> : info.initials}
    </span>
  );
  const name = (
    <span data-open="" style={{ ...F.name, display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%" }} title={info.shownName}>
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{info.shownName}</span>
      {verified ? (
        // Verified: a visiting card is saved for this doctor (doctorVerified.js).
        <span role="img" aria-label="Verified" title="Verified" style={{ flex: "none", display: "grid", placeItems: "center", width: 16, height: 16, borderRadius: "50%", background: "#12b76a", color: "#fff" }}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
        </span>
      ) : null}
    </span>
  );
  const opener = (node, key) =>
    onOpen ? (
      <button
        key={key}
        type="button"
        className="dcf-open"
        aria-label={`Open ${info.shownName}`}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        onKeyDown={(e) => e.stopPropagation()}
        style={{ margin: 0, padding: 0, border: 0, background: "transparent", font: "inherit", textAlign: "left", cursor: "pointer", minWidth: 0, maxWidth: "100%", display: "block", borderRadius: key === "av" ? "50%" : 4 }}
      >
        {node}
      </button>
    ) : (
      node
    );

  return (
    <div style={F.wrap}>
      <FaceStyles />
      {rows ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
          <div style={R.row}>
            <span style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0, flex: 1 }}>
              {opener(smallAvatar, "av")}
              {opener(name, "nm")}
            </span>
            {code ? (
              <button type="button" className="dcf-copy" onClick={copy} onPointerDown={(e) => e.stopPropagation()} aria-label={copied ? "Code copied" : `Copy code ${code}`} style={{ ...F.copy, flex: "none", fontSize: 12, color: copied ? "#047857" : "#6a7282" }}>
                <CopyIcon done={copied} />
                {copied ? "Copied" : code}
              </button>
            ) : null}
          </div>
          {spec || hq ? (
            <div style={R.row}>
              {spec ? <span style={{ ...F.spec, flex: "none", background: tone.chip, color: tone.text }}>{spec}</span> : <span />}
              {hq ? (
                <span style={{ ...F.line, ...R.end }} title="HQ">
                  <PinIcon />
                  <span style={F.ell}>{hq}</span>
                </span>
              ) : null}
            </div>
          ) : null}
          {shown.length || city ? (
            <div style={R.row}>
              <span style={{ display: "flex", gap: 5, minWidth: 0, overflow: "hidden" }}>
                {shown.map((t) => (
                  <span key={t} style={{ ...F.tag, minWidth: 0 }} title={t}>
                    {t}
                  </span>
                ))}
                {more > 0 ? <span style={{ ...F.tag, flex: "none", background: "#f1f3f7", color: "#4a5565" }}>+{more}</span> : null}
              </span>
              {city ? <span style={{ ...R.end, fontSize: 11.5, color: "#99a1af", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{city}</span> : null}
            </div>
          ) : null}
        </div>
      ) : stacked ? (
        // Phone map card: a small badge on the name's line, and every line
        // under it starts at the left edge; the distance joins the city line.
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
            {opener(smallAvatar, "av")}
            {opener(name, "nm")}
            {corner ? <span style={{ marginLeft: "auto", flex: "none" }}>{corner}</span> : null}
          </span>
          {spec || shown.length ? (
            <div style={{ ...F.tags, marginTop: 0 }}>
              {spec ? <span style={{ ...F.spec, flex: "none", background: tone.chip, color: tone.text }}>{spec}</span> : null}
              {shown.map((t) => (
                <span key={t} style={{ ...F.tag, minWidth: 0 }} title={t}>
                  {t}
                </span>
              ))}
              {more > 0 ? <span style={{ ...F.tag, flex: "none", background: "#f1f3f7", color: "#4a5565" }}>+{more}</span> : null}
            </div>
          ) : null}
          {code || hq ? (
            <span style={{ ...F.line, gap: 6, fontSize: 12, color: "#6a7282", minWidth: 0 }}>
              {code ? (
                <button type="button" className="dcf-copy" onClick={copy} onPointerDown={(e) => e.stopPropagation()} aria-label={copied ? "Code copied" : `Copy code ${code}`} style={{ ...F.copy, flex: "none", color: copied ? "#047857" : "#6a7282" }}>
                  <CopyIcon done={copied} />
                  {copied ? "Copied" : code}
                </button>
              ) : null}
              {code && hq ? <span aria-hidden="true">·</span> : null}
              {hq ? (
                <span style={{ ...F.line, gap: 4, minWidth: 0 }} title="HQ">
                  <PinIcon />
                  <span style={F.ell}>{hq}</span>
                </span>
              ) : null}
            </span>
          ) : null}
          {city || foot ? (
            <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%", fontSize: 11.5, fontWeight: 500, color: "#99a1af", whiteSpace: "nowrap", overflow: "hidden" }}>
              {city ? <span style={F.ell}>{city}</span> : null}
              {city && foot ? <span aria-hidden="true">·</span> : null}
              {foot}
            </span>
          ) : null}
        </div>
      ) : (
      <div style={F.top}>
        {opener(avatar, "av")}
        <div style={F.mid}>
          {opener(name, "nm")}
          {spec ? <span style={{ ...F.spec, background: tone.chip, color: tone.text }}>{spec}</span> : null}
          {shown.length ? (
            <div style={F.tags}>
              {shown.map((t) => (
                <span key={t} style={F.tag} title={t}>
                  {t}
                </span>
              ))}
              {more > 0 ? <span style={{ ...F.tag, background: "#f1f3f7", color: "#4a5565" }}>+{more}</span> : null}
            </div>
          ) : null}
        </div>
        {code || hq || city ? (
          <div style={F.right}>
            {code ? (
              <button type="button" className="dcf-copy" onClick={copy} onPointerDown={(e) => e.stopPropagation()} aria-label={copied ? "Code copied" : `Copy code ${code}`} style={{ ...F.copy, color: copied ? "#047857" : "#6a7282" }}>
                <CopyIcon done={copied} />
                {copied ? "Copied" : code}
              </button>
            ) : null}
            {hq ? (
              <span style={F.line} title="HQ">
                <PinIcon />
                <span style={F.ell}>{hq}</span>
              </span>
            ) : null}
            {city ? <span style={F.city}>{city}</span> : null}
          </div>
        ) : null}
        {corner ? <span style={{ flex: "none" }}>{corner}</span> : null}
      </div>
      )}
      {(stacked ? buttons : foot || buttons) ? (
        <div style={F.foot}>
          <div style={F.left}>{stacked ? null : foot}</div>
          {buttons ? <div style={F.btns}>{buttons}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
