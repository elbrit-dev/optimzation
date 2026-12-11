"use client";

/**
 * The hero card: who the doctor is, the ROI read, the stat strip, the clinics
 * and the actions.
 *
 * THE LOOK IS THE DOCTOR POPUP'S (components/DoctorPeekDialog.jsx), so a doctor
 * reads the same on the list, in its preview and here: a header fading down
 * from the speciality's colour, the pastel initials tile, the speciality /
 * degree / category pills, the City | HQ | Code strip (the code copies) and the
 * popup's own "Clinics & hospitals" section (passed in as `clinicsSection`).
 * The colours come from components/doctorRow.js, the table the card uses.
 *
 * What the popup does not have and this page does: the ROI chip, the stat strip
 * and the Add POB / Add service / Notes row.
 */

import React, { useEffect, useRef, useState } from "react";

import { copyText, specialityLabel, stripHqPrefix, titleCase, toneOf } from "../../doctorRow";
import { Skeleton } from "./parts";

const ICON = {
  pin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  hq: <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" />,
  code: <path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" />,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  pob: <><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" /></>,
  note: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
};

function Icon({ name, size = 14, stroke = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", flex: "none" }}>
      {ICON[name]}
    </svg>
  );
}

function Cell({ icon, label, value }) {
  return (
    <div className="dx-info-cell">
      <span className="dx-info-l"><Icon name={icon} size={12} />{label}</span>
      <span className="dx-info-v dx-break">{value || "Not set"}</span>
    </div>
  );
}

// Before the first answer there is no doctor yet: draw the frame, not a crash.
const NO_DOCTOR = { id: "", name: "", initials: "", spec: "", qual: "", city: "", hq: "", cats: [], divisions: [] };

export default function Hero({
  doctor: given, compact, loading,
  stats,
  clinicsSection,
  onAddPob, onAddNote, onRequestService, onAddService,
}) {
  const doctor = { ...NO_DOCTOR, ...(given ?? {}) };
  const hex = toneOf(doctor.spec).hex;
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    if (doctor.id && await copyText(doctor.id)) {
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  const depts = (doctor.divisions ?? []).filter((d) => !d.past);

  return (
    <section className="dx-card dx-hero">
      <div className="dx-hd" style={{ background: "linear-gradient(180deg, " + hex.chip + ", #fff)" }}>
        <div className="dx-av" aria-hidden="true"
          style={{ background: "linear-gradient(145deg, " + hex.avatar + ", #fff)", color: hex.text }}>
          {doctor.initials}
        </div>
        <div className="dx-hd-main">
          {doctor.name ? <h1>{doctor.name}</h1> : <Skeleton h={24} w={200} />}
          <div className="dx-pills">
            {doctor.spec ? (
              <span className="dx-pl dx-pl--spec" style={{ color: hex.text }}>
                <i aria-hidden="true" />{specialityLabel(doctor.spec)}
              </span>
            ) : null}
            {doctor.qual ? <span className="dx-pl dx-pl--grey" title={doctor.qual}>{doctor.qual}</span> : null}
            {(doctor.cats ?? []).map((c) => <span className="dx-pl" key={c} title="Category">{c}</span>)}
            {!compact ? depts.map((d) => <span className="dx-pl dx-pl--dept" key={d.key}>{d.key}</span>) : null}
            {loading && !doctor.spec && !doctor.qual ? <Skeleton h={22} w={140} /> : null}
          </div>
        </div>
      </div>

      <div className="dx-info">
        <Cell icon="pin" label="City" value={titleCase(doctor.city)} />
        <Cell icon="hq" label="HQ" value={titleCase(stripHqPrefix(doctor.hq))} />
        <button type="button" className="dx-info-cell dx-info-code" onClick={copy}
          aria-label={"Copy code " + doctor.id} title="Copy code">
          <span className="dx-info-l"><Icon name="code" size={12} />Code</span>
          <span className="dx-info-v dx-num">
            {doctor.id}
            <span className={copied ? "dx-copied" : "dx-copy"}><Icon name={copied ? "check" : "copy"} size={13} stroke={copied ? 2.6 : 2} /></span>
          </span>
          {copied ? <span className="dx-sr" role="status">Copied</span> : null}
        </button>
      </div>

      {clinicsSection ? <div className="dx-hero-clinics">{clinicsSection}</div> : null}

      {stats.length ? (
        <div className="dx-stats">
          {stats.map((s) => (
            <div className={"dx-stat" + (s.accent ? " dx-stat--accent" : "")} key={s.l} title={s.s || undefined}>
              <span className="dx-stat-l">{s.l}</span>
              <div className="dx-stat-v dx-num">{s.v}</div>
              <div className="dx-stat-s dx-break">{s.s}</div>
            </div>
          ))}
        </div>
      ) : null}

      {onAddPob || onAddNote || onAddService || onRequestService ? (
        <div className="dx-acts">
          {onAddPob ? (
            <button type="button" className="dx-btn dx-btn--primary" onClick={onAddPob}>
              <Icon name="pob" size={16} />Add POB
            </button>
          ) : null}
          {/* Doctor Service: only for the MIS team (the ERP says who). */}
          {onAddService ? (
            <button type="button" className="dx-btn dx-btn--soft" onClick={onAddService}>
              <Icon name="plus" size={15} stroke={2.6} />Add service
            </button>
          ) : null}
          {onAddNote ? (
            <button type="button" className="dx-btn" onClick={onAddNote}>
              <Icon name="note" size={15} />Notes
            </button>
          ) : null}
          {onRequestService && !onAddService ? (
            <button type="button" className="dx-btn dx-btn--soft" onClick={onRequestService}>
              {compact ? "Service" : "Request service"}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
