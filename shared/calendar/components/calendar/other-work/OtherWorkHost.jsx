"use client";

import dynamic from "next/dynamic";

/* Where the Other work sheet is opened from -- the phone's "+" bar and the
   event form's Other Work chip -- with the same wiring. Its own chunk, loaded
   on the first tap. */

const OtherWorkSheet = dynamic(() => import("./OtherWorkSheet"), { ssr: false });

export default function OtherWorkHost({ open, onOpenChange, date }) {
  if (!open) return null;
  return <OtherWorkSheet open onOpenChange={onOpenChange} date={date} />;
}
