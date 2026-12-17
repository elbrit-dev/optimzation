"use client";

import { ArrowLeft, X } from "lucide-react";
import { ModalTitle } from "@calendar/components/ui/responsive-modal";
import { cn } from "@calendar/lib/utils";

/* The meeting sheets' chrome, shared with the Actions & Field sheets: a title
   row with back or close, and a footer for the main buttons. Kept apart from
   MeetingBody so a sheet can use it without loading the meeting chunk. */

/* a phone: full screen; a desktop: a centred 520 px popup */
export const MEETING_SHEET_CLASS =
  "flex flex-col overflow-hidden p-0 pb-0 after:hidden data-[edge=bottom]:h-dvh! data-[edge=bottom]:max-h-dvh! data-[edge=center]:w-[520px]! data-[edge=center]:max-w-[calc(100vw-48px)]! data-[edge=center]:h-[min(820px,calc(100dvh-48px))]! data-[edge=center]:max-h-[calc(100dvh-48px)]!";

const SOFT = "transition-colors duration-150 hover:bg-[#edeff3] motion-reduce:transition-none";

/* A phone closes a sheet with a back arrow beside its title, never a cross
   (17 Dec 2026, the user); a desktop keeps the cross on the right. */
export const DESKTOP_ONLY = "max-md:hidden";

/** the phone's back arrow before a sheet's title; nothing from 768px */
export function PhoneBack({ onClick, label = "Close" }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151] md:hidden", SOFT)}>
      <ArrowLeft className="size-5" aria-hidden="true" />
    </button>
  );
}

/** Sheet chrome: a title row with back or close. */
export function SheetHeader({ title, sub, onBack, onClose }) {
  return (
    <header className="flex shrink-0 items-center gap-1 bg-[#f5f6f8] py-2 pl-2 pr-2">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label="Back" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", SOFT)}>
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
      ) : (
        <>
          <PhoneBack onClick={onClose} />
          <span className="w-3 max-md:hidden" />
        </>
      )}
      <ModalTitle className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">{title}</ModalTitle>
      {sub && <span className="shrink-0 text-[13px] font-medium leading-[18px] text-[#374151]">{sub}</span>}
      <button type="button" onClick={onClose} aria-label="Close" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", DESKTOP_ONLY, SOFT)}>
        <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </header>
  );
}

export function Footer({ children }) {
  return (
    <footer className="shrink-0 border-t border-[#e4e7ec] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_#1b25590f]">
      {children}
    </footer>
  );
}
