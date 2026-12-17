"use client";

import { Modal, ModalContent } from "@calendar/components/ui/responsive-modal";
import MeetingBody from "./MeetingBody";
import { MEETING_SHEET_CLASS } from "./sheet-chrome";

/* The meeting page, opened from a meeting on the calendar (Planner step 10a). */

export { MEETING_SHEET_CLASS };

export default function MeetingSheet({ open, onOpenChange, event, view = "page", town = null }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className={MEETING_SHEET_CLASS} hideClose>
        <MeetingBody event={event} view={view} town={town} onClose={() => onOpenChange(false)} />
      </ModalContent>
    </Modal>
  );
}
