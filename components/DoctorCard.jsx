import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  DOCTOR_FONT,
  copyText,
  deriveDoctor,
  payloadOf,
  specialityLabel,
  stripHqPrefix,
  titleCase,
} from "./doctorRow";

// The preview popup is only ever needed once somebody opens a card, so a list
// of 200 does not pay for it up front.
const DoctorPeekDialog = dynamic(() => import("./DoctorPeekDialog"), { ssr: false });

/**
 * DoctorCard — ONE doctor row card for the doctor page list view.
 *
 * Deliberately a single card, not a list: place it and repeat it in Plasmic
 * Studio over the doctor rows, binding each instance its own row (currentItem).
 *
 * THE LOOK IS THE DESIGN'S (main.dc.html, `.dr-mcard`), value for value:
 *   top     a 44px rounded-square initials avatar shaded in the speciality's
 *           colour, the name (up to two lines), then a row of pills: the
 *           speciality with a dot and -- when Show Categories is on (the
 *           default) and the doctor has one -- the main category (GY, SC,
 *           P30 ...) as an outlined pill.
 *   bottom  a dashed rule, then  pin City | HQ name  and the copy-code pill on
 *           the right edge.
 * The design's card has no division chips and no Add POB button, so the card
 * shows neither.
 *
 * ADD POB IS NOT SHOWN. The `showAddPob`, `addPobLabel`, `linkPobToDoctor`,
 * `erpTarget` and `onPobSaved` props are still registered in Plasmic Studio,
 * and a page that binds them keeps working, but the card ignores them. The POB
 * dialog itself (DoctorPobDialog.jsx) is untouched.
 *
 * Clicking the card opens a PREVIEW POPUP by default (`cardClick`), not the
 * detail page: a mis-tap then costs one dismiss, not the reader's place in the
 * list. From the preview, "Doctor detail" fires `onDoctorClick`, so a page
 * already wired to navigate keeps working with no change in Studio. Set
 * `cardClick` to "detail" for straight-to-navigation. The copy button is
 * independently clickable and never counts as a card click.
 *
 * The preview shows this card's own doctor and nothing else: it has no
 * previous / next (in the design that belongs to the map view only).
 *
 * DATA (`data` prop) — ONE doctor row. Tolerant of shape: the row itself, a
 * GraphQL edge ({ node }), or a single-row array/connection.
 *
 * Fields (ERP Lead, all overridable):
 *   name        -> lead_name                "Dr Shanmugam"
 *   code        -> name                     "DR-36661"
 *   speciality  -> custom_specialty__name   "NEURO"
 *   hq          -> territory { name }       "HQ-Trichy"
 *   city        -> city                     "Trichy"
 *   category    -> custom_category__name    "SC"   (fixed field, no prop)
 * How a row becomes those values lives in ./doctorRow, shared with the popup.
 *
 * On the Doctor page the cards are drawn by DoctorList, which repeats this
 * card over the list's rows and passes every prop below through.
 */

/*
 * What Tailwind classes cannot say: the keyframes, and the states the design
 * marks !important. React hoists this into <head> once however many cards
 * render it (same pattern as DoctorDetail/sections/shell.jsx).
 *
 * `drRise` fills BACKWARDS only. The design's own rule fills both ways, which
 * leaves `transform: none` pinned on the first eight cards for good and so
 * cancels their hover lift and press; ending on the card's natural state looks
 * identical and keeps both working.
 */
const CARD_CSS = `
.dr-mcard{transition:transform .16s cubic-bezier(.22,1,.36,1),box-shadow .2s,border-color .2s,outline-color .15s,opacity .2s;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}
.dr-mcard[role="button"]:active{transform:scale(.985);box-shadow:0 1px 2px rgba(16,24,40,.06)}
@media (hover:hover) and (min-width:768px){.dr-mcard[role="button"]:hover{transform:translateY(-2px);border-color:#d6dcff;box-shadow:0 2px 4px rgba(16,24,40,.04),0 16px 28px -14px rgba(30,42,90,.32)}}
.dr-mcard:focus-visible{outline:2px solid #432dd7!important;outline-offset:2px!important}
.dr-copy{transition:background .2s,color .2s,border-color .2s}
.dr-copy::after{content:"";position:absolute;inset:-11px -4px}
.dr-copy:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
@keyframes drRise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes drRule{from{transform:scaleX(0)}to{transform:none}}
@keyframes drPop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
.dr-rise{animation:drRise .55s cubic-bezier(.22,1,.36,1) var(--dr-delay,0ms) backwards}
.dr-rule{transform-origin:left center;animation:drRule .7s .25s cubic-bezier(.22,1,.36,1) both}
.dr-pop{animation:drPop .35s cubic-bezier(.22,1,.36,1) both}
@media (prefers-reduced-motion:reduce){.dr-mcard,.dr-rise,.dr-rule,.dr-pop,.dr-copy{animation:none!important;transition:none!important}.dr-mcard[role="button"]:active,.dr-mcard[role="button"]:hover{transform:none}}
`;

function CardStyles() {
  return <style href="elbrit-doctor-card" precedence="default">{CARD_CSS}</style>;
}

/*
 * THE RISE-IN. When the list first appears, its first eight cards rise in one
 * after another (the design: 80ms, then 55ms apart). Cards are repeated by
 * Plasmic Studio and are not told their position, so they work it out between
 * themselves: cards that mount in the same React commit are one batch, and a
 * card's turn is the order it mounted in, which is its order on screen.
 *
 * Only a batch that arrives onto an EMPTY list rises. "Load more" adds its
 * cards under doctors already on screen, and those appear at once -- a reader
 * who scrolled for more should not wait on an entrance.
 */
const RISE_CARDS = 8;
let liveCards = 0;
let batch = null;

function claimRiseSlot() {
  if (!batch) {
    batch = { rising: liveCards === 0, next: 0 };
    // Layout effects of one commit run back to back; a microtask is the first
    // moment after them, so the next commit starts a batch of its own.
    queueMicrotask(() => { batch = null; });
  }
  const turn = batch.next;
  batch.next += 1;
  return batch.rising && turn < RISE_CARDS ? turn : -1;
}

function CopyIcon({ done }) {
  return done ? (
    <svg className="dr-pop block" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  ) : (
    <svg className="block" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" strokeLinecap="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg className="flex-none" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#8a93a3" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

/**
 * Hosts the preview popup for this card's doctor.
 *
 * Its own component, mounted only while the popup is open, so the popup's
 * "code copied" state and timer exist for the one open card rather than for
 * every card in a 200-doctor list.
 */
function PeekHost({
  own,
  onOpenChange,
  onDoctorClick,
  onCopyCode,
  showCopyCode,
  detailLabel,
  erpUrl,
  authToken,
  employee,
}) {
  // The popup's own "DR-12345 copied" toast, shown for a moment.
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const copy = useCallback(async () => {
    if (!(await copyText(own.code))) return; // blocked: say nothing
    setCopied(true);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2200);
    onCopyCode?.({ code: own.code, doctor: own.doctor });
  }, [own, onCopyCode]);

  return (
    <DoctorPeekDialog
      open
      onOpenChange={onOpenChange}
      doctor={own}
      // The popup reads the doctor's history through the same session the
      // detail page uses. Everything it needs, this card already has.
      erpUrl={erpUrl}
      authToken={authToken}
      employee={employee}
      copied={copied}
      onCopyCode={showCopyCode ? copy : undefined}
      detailLabel={detailLabel}
      /*
       * The popup is deliberately LEFT OPEN on this press. It used to close and
       * then nothing happened for as long as the route took to change and the
       * detail page took to make its own ERP reads -- the reader was looking at
       * the list again with no sign their press had registered, and pressing a
       * second time is the natural response. Staying open lets the dialog show
       * its own "Opening…" state, and a successful navigation unmounts the whole
       * card anyway. If the handler does not navigate, the dialog clears that
       * state on a timer, so the button comes back rather than sitting disabled.
       */
      onOpenDetail={onDoctorClick ? () => onDoctorClick(payloadOf(own)) : undefined}
    />
  );
}

export default function DoctorCard({
  data,
  nameField = "lead_name",
  codeField = "name",
  specialityField = "custom_specialty__name",
  hqField = "territory",
  cityField = "city",
  tagsField = "custom_role_profile",
  tagLabelField = "department__name",
  showAvatar = true,
  showCopyCode = true,
  showCategories = true,
  clickable = true,
  cardClick = "preview",
  detailLabel = "Doctor detail",
  selected = false,
  employee,
  erpUrl,
  authToken,
  onDoctorClick,
  onCopyCode,
  className,
}) {
  const [copied, setCopied] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);

  const fields = useMemo(
    () => ({ nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField }),
    [nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField],
  );
  const self = useMemo(() => deriveDoctor(data, fields), [data, fields]);
  const { doctor, code, name, speciality, hq, city, tone, shownName } = self;

  // Show Categories governs only the card; the popup shows the category either
  // way, as the design's sheet does.
  const category = showCategories ? self.category : "";

  // Display-only forms. The raw values are what the popup and onDoctorClick
  // receive, so nothing downstream sees a reformatted name.
  const shownCity = titleCase(city);
  const shownHq = titleCase(stripHqPrefix(hq));
  const showCode = !!code && code !== name;
  const hasFooter = !!(shownCity || shownHq || showCode);

  // This card's turn in the rise-in, or -1 for "appear at once". The slot is
  // claimed once and kept in a ref, so React's development-mode double mount
  // does not hand the card a second, later turn.
  const [rise, setRise] = useState(-1);
  const riseSlot = useRef(null);
  useLayoutEffect(() => {
    if (riseSlot.current == null) {
      riseSlot.current = claimRiseSlot();
      if (riseSlot.current >= 0) setRise(riseSlot.current);
    }
    liveCards += 1;
    return () => { liveCards -= 1; };
  }, []);

  // "preview" opens the popup; "detail" is straight-to-navigation; anything
  // else makes the card inert. A card that previews stays pressable even with
  // no onDoctorClick wired — the preview is worth opening on its own.
  const fire = useCallback(() => {
    if (!clickable) return;
    if (cardClick === "preview") setPeekOpen(true);
    else if (cardClick === "detail") onDoctorClick?.(payloadOf(self));
  }, [clickable, cardClick, onDoctorClick, self]);

  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const copyCode = useCallback(
    async (e) => {
      // Copying the code must not count as opening the doctor.
      e.stopPropagation();
      if (!(await copyText(code))) return; // blocked: leave the card as is
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1400);
      onCopyCode?.({ code, doctor });
    },
    [code, onCopyCode, doctor],
  );

  const actsOnClick = clickable && (cardClick === "preview" || (cardClick === "detail" && !!onDoctorClick));

  return (
    <>
    <CardStyles />
    <div
      role={actsOnClick ? "button" : undefined}
      tabIndex={actsOnClick ? 0 : undefined}
      aria-label={actsOnClick ? `Open ${name || "doctor"}${code && code !== name ? ` (${code})` : ""}` : undefined}
      onClick={fire}
      onKeyDown={
        actsOnClick
          ? (e) => {
              // Only the card's own key press: Enter on the copy button inside
              // it must copy, not open the doctor as well.
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                fire();
              }
            }
          : undefined
      }
      style={{
        ...DOCTOR_FONT,
        outline: selected ? "2px solid #432dd7" : "2px solid transparent",
        outlineOffset: -1,
        ...(rise >= 0 ? { "--dr-delay": `${80 + rise * 55}ms` } : null),
      }}
      className={`dr-mcard relative box-border flex h-full select-none flex-col gap-3 rounded-2xl border border-[#edf0f5] bg-white px-3.5 pb-3 pt-3.5 shadow-[0_1px_2px_rgba(16,24,40,.04),0_8px_18px_-12px_rgba(30,42,90,.24)] ${
        actsOnClick ? "cursor-pointer" : ""
      } ${rise >= 0 ? "dr-rise" : ""} ${className ?? ""}`}
    >
      {/* TOP — avatar, name, pills */}
      <div className="flex min-w-0 items-start gap-3">
        {showAvatar ? (
          <div
            aria-hidden="true"
            className="grid h-11 w-11 flex-none place-items-center rounded-[14px] text-[14.5px] font-bold tracking-[.02em] shadow-[inset_0_0_0_1px_rgba(30,42,90,.05)]"
            style={{
              background: `linear-gradient(145deg, ${tone.hex.avatar}, ${tone.hex.chip})`,
              color: tone.hex.text,
            }}
          >
            {self.initials}
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col gap-[7px] pt-px">
          {/* Two lines, then "…": a long name is still readable, and the full
              one is a tap away in the popup. */}
          <h3 className="m-0 line-clamp-2 text-[15.5px] font-bold leading-[1.3] tracking-[-.005em] text-[#1e2a5a] [overflow-wrap:anywhere]">
            {shownName}
          </h3>

          {speciality || category ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {speciality ? (
                <span
                  title="Speciality"
                  className="box-border inline-flex h-[22px] items-center gap-[5px] whitespace-nowrap rounded-full pl-[7px] pr-[9px] text-[11px] font-bold leading-none tracking-[.04em]"
                  style={{ background: tone.hex.chip, color: tone.hex.text }}
                >
                  <i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                  {specialityLabel(speciality)}
                </span>
              ) : null}
              {category ? (
                <span
                  title="Category"
                  className="box-border inline-flex h-[22px] items-center whitespace-nowrap rounded-full border border-[#d9dee8] bg-white px-2 text-[11px] font-bold leading-none tracking-[.03em] text-[#364153]"
                >
                  {category}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* BOTTOM — the rule takes mt-auto: in a grid row the cards are stretched
          to one height, and a footer that simply followed the content would
          land at a different height on a card whose name wraps. Pushed down
          instead, every card's City / HQ / code line sits on the same line.
          This needs the card to be a full-height column (h-full flex-col). */}
      {hasFooter ? (
        <>
          <span aria-hidden="true" className="dr-rule mt-auto block h-0 border-t border-dashed border-[#e0e4ec]" />

          <div className="-mt-0.5 flex min-w-0 items-center gap-2 text-[12px] font-medium leading-[1.3] text-[#364153]">
            {shownCity ? (
              <span title="City" className="flex min-w-0 flex-[0_1_auto] items-center gap-1">
                <PinIcon />
                <span className="min-w-0 truncate">{shownCity}</span>
              </span>
            ) : null}
            {shownCity && shownHq ? <i aria-hidden="true" className="h-3 w-px flex-none bg-[#d9dee8]" /> : null}
            {shownHq ? (
              // The design keeps the HQ whole; it is allowed to shorten here
              // only so a very long ERP name cannot push the code off the card.
              <span title="HQ" className="min-w-0 truncate whitespace-nowrap">
                <span className="text-[#6a7282]">HQ</span> {shownHq}
              </span>
            ) : null}

            {showCode ? (
              showCopyCode ? (
                // The visible pill is small; its ::after box (see CARD_CSS)
                // widens what a thumb can hit without widening what the eye sees.
                <button
                  type="button"
                  onClick={copyCode}
                  aria-label={copied ? "Code copied" : `Copy code ${code}`}
                  className={`dr-copy relative -mr-1.5 ml-auto box-border inline-flex h-6 flex-none cursor-pointer items-center gap-1 rounded-full border pl-1.5 pr-[7px] text-[11.5px] font-semibold tabular-nums ${
                    copied
                      ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#007a55]"
                      : "border-transparent bg-transparent text-[#6a7282]"
                  }`}
                >
                  <CopyIcon done={copied} />
                  {copied ? "Copied" : code}
                </button>
              ) : (
                <span className="ml-auto flex-none text-[11.5px] font-semibold tabular-nums text-[#6a7282]">{code}</span>
              )
            ) : null}
          </div>
        </>
      ) : null}
    </div>

    {peekOpen ? (
      <PeekHost
        own={self}
        onOpenChange={setPeekOpen}
        onDoctorClick={onDoctorClick}
        onCopyCode={onCopyCode}
        showCopyCode={showCopyCode}
        detailLabel={detailLabel}
        erpUrl={erpUrl}
        authToken={authToken}
        employee={employee}
      />
    ) : null}
    </>
  );
}
