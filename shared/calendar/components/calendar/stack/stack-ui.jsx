"use client";

/* The pieces the Actions & Field stack and its sheets share, after the Elbrit
   calendar prototype (17 Dec 2026): faces, pills, tick boxes, buttons, the
   cards in the stack, and the sheet those cards open. The sheet chrome is the
   meeting page's (SheetHeader / Footer), in the app's responsive Modal: a
   bottom sheet on a phone, a centred popup on a desktop. */

import { Check, ChevronRight, Loader2 } from "lucide-react";
import { Modal, ModalContent } from "@calendar/components/ui/responsive-modal";
import { Footer, MEETING_SHEET_CLASS, SheetHeader } from "@calendar/components/calendar/meeting/sheet-chrome";
import { cn } from "@calendar/lib/utils";

export const INK = "text-[#1b2559]";
export const MAIN_BTN =
  "flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#1a4fd6] px-4 text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50";
export const LINE_BTN =
  "flex h-12 items-center justify-center gap-2 rounded-[10px] border border-[#9aa3b5] bg-white px-4 text-[16px] font-medium leading-6 text-[#1b2559] transition-colors duration-150 hover:bg-[#edeff3] disabled:cursor-not-allowed disabled:opacity-50";
export const ROW_CARD = "flex flex-col gap-2 rounded-xl border border-[#e4e7ec] bg-white p-3";

export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/* ---------- faces ---------- */

const TONES = [
  "bg-[#9333ea] text-white",
  "bg-[#5fbdbd] text-[#1b2559]",
  "bg-[#d97706] text-[#1b2559]",
  "bg-[#1a4fd6] text-white",
];
export const initials = (name = "") =>
  String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
const toneOf = (key = "") => TONES[[...String(key)].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];

export function Face({ name, id, size = 28, className }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size >= 36 ? 13 : 10 }}
      className={cn("flex shrink-0 items-center justify-center rounded-full border-2 border-white font-bold", toneOf(id ?? name), className)}
    >
      {initials(name)}
    </span>
  );
}

/* two faces, the second tucked under the first */
export function Faces({ people, size = 28, max = 2 }) {
  return (
    <span className="flex shrink-0">
      {people.slice(0, max).map((p, i) => (
        <Face key={p.id ?? p.name} name={p.name} id={p.id} size={size} className={i ? "-ml-2.5" : ""} />
      ))}
    </span>
  );
}

/* ---------- pills and tick boxes ---------- */

const PILL = {
  wait: "bg-[#fde68a] text-[#1b2559]",
  ok: "bg-[#dcfce7] text-[#15803d]",
  bad: "bg-[#fee2e2] text-[#1b2559]",
  info: "bg-[#eaf0ff] text-[#1b2559]",
  quiet: "bg-[#f5f6f8] text-[#374151]",
};
export function Pill({ tone = "quiet", children, className }) {
  return (
    <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium leading-4", PILL[tone], className)}>{children}</span>
  );
}

export function Tick({ on, label, onToggle, disabled }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className="-m-2.5 flex size-11 shrink-0 items-center justify-center rounded-[10px] disabled:opacity-40"
    >
      <span
        aria-hidden
        className={cn(
          "flex size-[22px] items-center justify-center rounded-md border-2 transition-colors duration-150",
          on ? "border-[#1a4fd6] bg-[#1a4fd6]" : "border-[#9aa3b5] bg-white"
        )}
      >
        {on && <Check className="size-3.5 text-white" strokeWidth={3} />}
      </span>
    </button>
  );
}

/* the sticky "Select all · 1 of 2 selected" row */
export function SelectAll({ all, picked, total, onToggle }) {
  return (
    <div className="sticky top-0 z-[1] flex items-center gap-2 rounded-xl border border-[#e4e7ec] bg-white py-0.5 pl-3.5 pr-3">
      <Tick on={all} label="Select all" onToggle={onToggle} />
      <span className={cn("ml-3 text-[14px] font-semibold", INK)}>Select all</span>
      <span aria-live="polite" className="ml-auto text-[13px] text-[#6b7280]">
        {picked} of {total} selected
      </span>
    </div>
  );
}

/* a section heading inside a sheet: icon, title, pill */
export function SectionHead({ icon: Icon, title, pill, tone }) {
  return (
    <div className="flex items-center gap-2 px-1">
      {Icon && <Icon className="size-[18px] shrink-0 text-[#1b2559]" strokeWidth={1.5} aria-hidden />}
      <h3 className={cn("m-0 min-w-0 flex-1 text-[15px] font-semibold leading-5", INK)}>{title}</h3>
      {pill != null && <Pill tone={tone}>{pill}</Pill>}
    </div>
  );
}

/* ---------- a card in the stack's row ---------- */

export function StackTile({ title, pill, tone, onOpen, label, children, className }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={label}
      className={cn(
        "flex h-[148px] w-[264px] shrink-0 snap-start flex-col gap-1.5 rounded-lg border border-[#e4e7ec] bg-white p-3 text-left text-inherit transition-colors duration-150 hover:bg-[#edeff3] active:bg-[#edeff3]",
        className
      )}
    >
      <span className="flex min-h-6 w-full items-center gap-2">
        <span className={cn("min-w-0 flex-1 truncate text-[16px] font-semibold leading-[22px]", INK)}>{title}</span>
        {pill && <Pill tone={tone}>{pill}</Pill>}
        <ChevronRight className="size-[18px] shrink-0 text-[#6b7280]" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex min-h-0 w-full flex-col gap-1 overflow-hidden">{children}</span>
    </button>
  );
}

/* A Field card, as the prototype's Help and Car · Ola · Uber cards: title,
   pill and chevron; one grey line; then up to three figures over a dashed
   rule, each a small uppercase label above its value.
   figs: [[label, value, valueClass?]] */
export function FigureTile({ title, pill, tone, line, figs, onOpen, label, busy }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={label}
      className="flex h-[148px] w-[264px] shrink-0 snap-start flex-col gap-1.5 rounded-lg border border-[#e4e7ec] bg-white p-3 text-left text-inherit transition-colors duration-150 hover:bg-[#edeff3] active:bg-[#edeff3]"
    >
      <span className="flex min-h-6 w-full items-center gap-2">
        <span className={cn("min-w-0 flex-1 truncate text-[16px] font-semibold leading-[22px]", INK)}>{title}</span>
        {busy ? <Loader2 className="size-4 shrink-0 animate-spin text-[#6b7280]" aria-hidden /> : pill && <Pill tone={tone}>{pill}</Pill>}
        <ChevronRight className="size-[18px] shrink-0 text-[#6b7280]" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex min-h-0 w-full flex-1 items-start gap-1.5 overflow-hidden text-[12px] leading-4 text-[#6b7280]">{line}</span>
      {figs?.length > 0 && (
        <span className="flex w-full gap-2 border-t border-dashed border-[#e4e7ec] pt-2">
          {figs.map(([name, value, tone]) => (
            <span key={name} className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[11px] font-medium uppercase leading-4 tracking-[0.06em] text-[#6b7280]">{name}</span>
              <span className={cn("truncate text-[18px] font-semibold leading-6 tabular-nums", tone || INK)}>{value}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

/* faces, a bold line and a grey line: a row of a stack card */
export function TileRow({ people, title, meta }) {
  return (
    <span className="flex min-h-11 items-center gap-2">
      {people && <Faces people={people} />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("truncate text-[13px] font-semibold leading-[18px]", INK)}>{title}</span>
        {meta && <span className="truncate text-[12px] leading-4 text-[#6b7280]">{meta}</span>}
      </span>
    </span>
  );
}

/* ---------- the sheet a card opens ---------- */

export function StackSheet({ open, onOpenChange, title, sub, footer, children, onKeyDown }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className={MEETING_SHEET_CLASS} hideClose onKeyDown={onKeyDown}>
        <SheetHeader title={title} sub={sub} onClose={() => onOpenChange(false)} />
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f5f6f8]">{children}</main>
        {footer && <Footer>{footer}</Footer>}
      </ModalContent>
    </Modal>
  );
}
