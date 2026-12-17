"use client";

import dynamic from "next/dynamic";

/* Where the meeting page is opened from -- a meeting's details on the
   calendar. Its own chunk, loaded on the first tap. */

const MeetingSheet = dynamic(() => import("./MeetingSheet"), { ssr: false });

export default function MeetingHost({ event, onOpenChange, view, town }) {
  if (!event) return null;
  return <MeetingSheet open onOpenChange={onOpenChange} event={event} view={view} town={town} />;
}
