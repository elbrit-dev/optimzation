import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { PeekCards } from "@/app/survey/components/PeekCards";
import { DOCTOR_FONT, copyText, deriveDoctor, payloadOf, specialityLabel, toneOf } from "./doctorRow";
import DoctorPlanFace from "./DoctorPlanFace";

const DoctorPeekDialog = dynamic(() => import("./DoctorPeekDialog"), { ssr: false });

/**
 * DoctorPeekCards — the doctor list's (and map's) doctor, opened as a
 * PeekCards card (share/src/app/survey/components/PeekCards.jsx), the card
 * the approval screens use. The card grows out of the doctor's row; the
 * doctors before and after it peek at the sides, a swipe sideways goes to the
 * next one; scrolled down it fills the screen; pulled down it goes back into
 * its row.
 *
 * Inside is the doctor popup's own content (DoctorPeekDialog with asCard), its
 * Visiting card / Doctor detail in the card's bottom bar. The cards beside it
 * show only the doctor's header (no ERP reads until one is opened).
 *
 * Props
 *   frameRef     a ref inside the list's screen (PeekCards' room)
 *   rows         the doctor rows in the list's order
 *   id           the open doctor's code, or null
 *   onId(code)   another doctor / null (closed)
 *   fields       the list's field names (deriveDoctor), as its cards get them
 *   fromRows     true: the card grows from the row carrying data-peek-row
 *   metricsOf(code), planFace, and the popup's own props (erpUrl, authToken,
 *   employee, saveClinicsToErp, detailLabel, onDoctorClick, onCopyCode, showCopyCode)
 */
export default function DoctorPeekCards({
  frameRef,
  rows,
  id,
  onId,
  fields,
  fromRows = true,
  metricsOf = null,
  planFace = false,
  erpUrl,
  authToken,
  employee,
  saveClinicsToErp = false,
  detailLabel = "Doctor detail",
  onDoctorClick,
  onPlanVisit,
  onCopyCode,
  showCopyCode = true,
}) {
  const entries = useMemo(
    () =>
      (rows ?? []).map((row) => {
        const own = deriveDoctor(row, fields ?? {});
        return { id: String(own.code || ""), own };
      }).filter((e) => e.id),
    [rows, fields],
  );
  const idx = entries.findIndex((e) => e.id === id);
  // Gone from the list (filtered out): closed.
  useEffect(() => {
    if (id && idx < 0) onId(null);
  }, [id, idx, onId]);

  // The open card's bottom bar, where its Visiting card / Doctor detail go.
  const [slot, setSlot] = useState(null);
  // A sheet opened from the card (clinic drawer, card check) holds the card still.
  const [busy, setBusy] = useState(false);
  useEffect(() => setBusy(false), [id]);

  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const copy = useCallback(
    async (own) => {
      if (!(await copyText(own.code))) return;
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2200);
      onCopyCode?.({ code: own.code, doctor: own.doctor });
    },
    [onCopyCode],
  );

  const originOf = useCallback(
    (eid) => (fromRows ? frameRef.current?.querySelector(`[data-peek-row="${CSS.escape(eid)}"]`) || null : null),
    [fromRows, frameRef],
  );

  return (
    <PeekCards
      open={idx >= 0}
      frame={frameRef}
      originOf={originOf}
      entries={entries}
      index={Math.max(0, idx)}
      onIndex={(i) => entries[i] && onId(entries[i].id)}
      onClose={() => onId(null)}
      closeRight
      title={(e) => e.own.shownName || e.own.name || "Doctor"}
      hero={(e, me) =>
        me ? (
          <DoctorPeekDialog
            key={e.id}
            asCard
            open
            barSlot={slot}
            onBusy={setBusy}
            doctor={e.own}
            erpUrl={erpUrl}
            authToken={authToken}
            employee={employee}
            copied={copied}
            onCopyCode={showCopyCode ? () => copy(e.own) : undefined}
            detailLabel={detailLabel}
            saveClinicsToErp={saveClinicsToErp}
            planFace={planFace}
            metrics={metricsOf ? metricsOf(e.id) : undefined}
            onOpenDetail={onDoctorClick ? () => onDoctorClick(payloadOf(e.own)) : undefined}
            onPlanVisit={onPlanVisit ? () => { onId(null); onPlanVisit(e.own); } : undefined}
          />
        ) : (
          <SideFace own={e.own} planFace={planFace} metrics={metricsOf ? metricsOf(e.id) : undefined} />
        )
      }
      body={() => null}
      bar={(e, me) => (me ? <div ref={setSlot} /> : null)}
      tools={() => null}
      overlay={busy ? <span /> : null}
      onOverlayClose={() => {}}
    />
  );
}

/** A card beside the open one: the doctor's header only. */
function SideFace({ own, planFace, metrics }) {
  const hex = (own.tone ?? toneOf(own.speciality)).hex;
  const title = own.shownName || own.name || "Doctor";
  return (
    <div className="flex grow flex-col bg-white" style={{ ...DOCTOR_FONT, color: "#1d293d", marginBottom: -30, paddingBottom: 30 }}>
      <div className="border-b border-[#eef0f4] px-5 pb-3.5 pt-[56px]">
        <div className="flex items-start gap-3.5">
          <div aria-hidden="true" className="grid h-12 w-12 flex-none place-items-center rounded-full text-[16px] font-bold" style={{ background: hex.avatar, color: hex.text }}>
            {own.initials || "?"}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-[5px] pt-0.5">
            <span className="text-[17px] font-bold leading-[1.25] text-[#1e2a5a] [overflow-wrap:anywhere]">{title}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#5d6779]">
              {own.speciality ? (
                <span className="rounded-[6px] px-[7px] py-[2px] text-[10.5px] font-bold tracking-[.04em]" style={{ background: hex.chip, color: hex.text }}>
                  {specialityLabel(own.speciality)}
                </span>
              ) : null}
              {own.hq ? <span>{own.hq}</span> : null}
              {own.code ? <span className="tabular-nums text-[#7d8696]">{own.code}</span> : null}
            </span>
          </div>
        </div>
        {planFace ? (
          <div className="mt-3">
            <DoctorPlanFace info={{ name: title, code: own.code, speciality: own.speciality, hq: own.hq }} metrics={metrics} peek />
          </div>
        ) : null}
      </div>
    </div>
  );
}
