"use client";

import dynamic from "next/dynamic";

/* Where the Leave sheet is opened from -- the phone's "+" bar and the event
   form's Leave chip -- with the same wiring. Its own chunk, loaded on the
   first tap. */

const LeaveSheet = dynamic(() => import("./LeaveSheet"), { ssr: false });

export default function LeaveHost({ open, onOpenChange, date }) {
  if (!open) return null;
  return <LeaveSheet open onOpenChange={onOpenChange} date={date} />;
}
