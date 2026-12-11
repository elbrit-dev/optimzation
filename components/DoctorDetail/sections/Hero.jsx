"use client";

/**
 * Doctor · Hero card — a component in its own right.
 *
 * The identity card, whole, in the doctor popup's look: initials tile, name,
 * speciality / degree / category pills, the ROI chip, the City | HQ | Code
 * strip, the popup's "Clinics & hospitals" section, the stat strip and the
 * Add POB / Add service / Notes row.
 *
 * This is normally the card a page binds the doctor on, because it is the one
 * that must have one. The other cards then attach to the same reading.
 *
 * The note composer and the POB dialog are rendered here rather than by some
 * page-level layer, so a page that places only the hero still gets every
 * button on it working.
 */

import React from "react";
import dynamic from "next/dynamic";

import Hero from "../ui/Hero";
import { NoteModal } from "../ui/Modals";
import { CardShell, Unbound, useContainerMode } from "./shell";
import { PeekStyles } from "../../DoctorPeekDialog";
import { useClinics } from "../../DoctorLocationsSheet";
import { useToast } from "../../doctorToast";

// The POB capture drags in the calendar's form kit, its ERP services and the
// item master. The card renders fine without any of it, so it arrives the first
// time somebody presses Add POB.
const DoctorPobDialog = dynamic(() => import("../../DoctorPobDialog"), { ssr: false });

export default function DoctorHeroCard(props) {
  const {
    showRoi = true, showActions = true, layout = "auto",
    onRequestService, onPobSaved, onAddService,
    className, style,
  } = props;

  // The page reads once and hands every section the same console object.
  const { c } = props;
  const [ref, measured] = useContainerMode(720);

  // The doctor popup's "Clinics & hospitals" section, the same hook and the
  // same switch: saveClinicsToErp off (the default) means Save shows "Demo –
  // not saved" and writes nothing; on (app-uat), it saves through ERP.
  const [toastNode, flash] = useToast(null);
  const erpUrl = props.url || props.erpUrl;
  const authToken = props.token || props.authToken;
  const clinics = useClinics({
    code: c?.doctorId ?? "", doctorName: c?.doctor?.name ?? "",
    erpUrl, authToken, saveClinicsToErp: !!props.saveClinicsToErp, flash, dense: true,
  });

  if (!c) return <Unbound what="The doctor hero card" innerRef={ref} className={className} style={style} />;

  const compact = layout === "auto" ? measured : layout === "compact";
  const { on, ui } = c;
  const ident = { doctor: c.doctor, code: c.doctorId };

  return (
    <CardShell innerRef={ref} compact={compact} className={className} style={style}>
      <PeekStyles />
      {c.fatal ? <div className="dx-warn" role="alert"><span>{c.fatal}</span></div> : null}

      <Hero
        doctor={c.doctor}
        compact={compact}
        loading={c.loading}
        // `showRoi` can only HIDE the figures. Which ones the reader may see at
        // all (ROI and service, or support alone) is decided by their ERP token
        // in lib/console.js, never by a prop.
        stats={showRoi ? c.stats : []}
        clinicsSection={c.doctorId && erpUrl && authToken ? (
          <>
            {clinics.section}
            {clinics.editing ? <div className="dx-clinic-foot">{clinics.footer}</div> : null}
          </>
        ) : null}
        onAddPob={showActions ? on.openPob : undefined}
        onAddNote={showActions ? on.noteOpen : undefined}
        onRequestService={showActions && onRequestService ? () => onRequestService(ident) : undefined}
        onAddService={showActions ? onAddService : undefined}
      />
      {toastNode}

      {ui.modal === "note" ? (
        <NoteModal
          form={ui.noteForm}
          setForm={on.setNoteField}
          // The attribution ERP will actually store, shown before the write.
          author={c.viewer?.employeeName ?? c.viewer?.email ?? null}
          saving={ui.noteSaving}
          error={ui.noteError}
          onSave={on.saveNote}
          onClose={on.closeModal}
        />
      ) : null}

      {ui.pobOpen ? (
        <DoctorPobDialog
          open
          onOpenChange={on.setPobOpen}
          doctorId={c.doctorId}
          doctorName={c.doctor?.name}
          doctorHq={c.doctor?.hq}
          // The signed-in Employee, resolved from the token rather than bound.
          // Add POB defaults to them and narrows the dropdown to them plus
          // everyone under them.
          employee={c.viewer?.employee ?? null}
          erpUrl={props.url || props.erpUrl}
          authToken={props.token || props.authToken}
          onSaved={(payload) => { on.setPobOpen(false); on.refresh(); onPobSaved?.(payload); }}
        />
      ) : null}
    </CardShell>
  );
}
