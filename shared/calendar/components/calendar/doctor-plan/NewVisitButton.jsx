"use client";

import { Plus } from "lucide-react";

/* The header's "New visit" -- the existing one-visit form, kept so nothing a
   planner could do before is lost while the sheet's own actions arrive. */
export default function NewVisitButton(props) {
  return (
    <button
      type="button"
      {...props}
      className="flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-[10px] border border-[#9aa3b5] bg-white px-2 text-[13px] font-semibold leading-[18px] text-[#1b2559] hover:bg-[#edeff3]"
    >
      <Plus aria-hidden className="size-4" />
      <span className="max-[420px]:sr-only">New visit</span>
    </button>
  );
}
