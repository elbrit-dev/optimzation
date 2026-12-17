import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDoctorVerified } from "./doctorVerified";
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
import DoctorCardFace, { FaceButton, ICONS } from "./DoctorCardFace";
import DoctorPlanFace from "./DoctorPlanFace";

// The preview popup is only ever needed once somebody opens a card, so a list
// of 200 does not pay for it up front.
const DoctorPeekDialog = dynamic(() => import("./DoctorPeekDialog"), { ssr: false });
const DoctorPobDialog = dynamic(() => import("./DoctorPobDialog"), { ssr: false });

/**
 * DoctorCard — ONE doctor row card for the doctor page list view.
 *
 * Deliberately a single card, not a list: place it and repeat it in Plasmic
 * Studio over the doctor rows, binding each instance its own row (currentItem).
 *
 * THE LOOK IS THE LIVE APP CARD, drawn by DoctorCardFace.jsx (shared with the
 * map view): initials circle, name, speciality tag and division tags; on the
 * right the copy-code button, the HQ and the city; Plan visit and Add POB at
 * the bottom right. Add POB (`showAddPob`, off by default) opens
 * DoctorPobDialog.jsx; `onPobSaved` is told after a save).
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
 *   degree      -> custom_qualification__name "MS.ORTHO" (fixed field, no
 *                  prop; a grey pill between speciality and category)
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
@keyframes drDraw{from{stroke-dashoffset:30}}
@keyframes drFade{from{opacity:0}}
.dr-draw{stroke-dasharray:30;animation:drDraw .45s .2s cubic-bezier(.22,1,.36,1) both}
.dr-fade{animation:drFade .25s ease both}
@media (prefers-reduced-motion:reduce){.dr-mcard,.dr-rise,.dr-rule,.dr-pop,.dr-draw,.dr-fade,.dr-copy{animation:none!important;transition:none!important}.dr-mcard[role="button"]:active,.dr-mcard[role="button"]:hover{transform:none}}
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
  saveClinicsToErp,
  planFace = false,
  metrics,
  onPlanVisit,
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
      saveClinicsToErp={saveClinicsToErp}
      planFace={planFace}
      metrics={metrics}
      onPlanVisit={onPlanVisit}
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

/**
 * The same popup a card opens, for a doctor row with no card on screen (the
 * Doctor list's Map view, "View details"). Takes the card's field props, so
 * the popup reads the row exactly as a card would. onClose() when it closes.
 */
export function DoctorPopup({
  data,
  nameField = "lead_name",
  codeField = "name",
  specialityField = "custom_specialty__name",
  hqField = "territory",
  cityField = "city",
  tagsField = "custom_role_profile",
  tagLabelField = "department__name",
  showCopyCode = true,
  detailLabel = "Doctor detail",
  saveClinicsToErp = false,
  employee,
  erpUrl,
  authToken,
  onDoctorClick,
  onCopyCode,
  onClose,
  planFace = false,
  metrics,
}) {
  const own = useMemo(
    () => deriveDoctor(data, { nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField }),
    [data, nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField],
  );
  const change = useCallback((open) => {
    if (!open) onClose?.();
  }, [onClose]);
  return (
    <PeekHost
      own={own}
      onOpenChange={change}
      onDoctorClick={onDoctorClick}
      onCopyCode={onCopyCode}
      showCopyCode={showCopyCode}
      detailLabel={detailLabel}
      erpUrl={erpUrl}
      authToken={authToken}
      employee={employee}
      saveClinicsToErp={saveClinicsToErp}
      planFace={planFace}
      metrics={metrics}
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
  // --- the Doctor list's Select mode (DoctorList draws these; off alone) ---
  // On: tapping the card ticks it (onPick) instead of opening it.
  selecting = false,
  picked = false,
  // A doctor already on the Inactivation list can't be ticked; it shows `statusTag`.
  pickable = true,
  statusTag = "",
  onPick,
  // A 500ms press while Select mode is off: DoctorList turns it on with this card ticked.
  onLongPress,
  // Plan visit (DoctorPlanVisit.jsx): DoctorList passes the opener, and the
  // day this doctor was planned for in this visit ("Fri 12"), if any.
  onPlanVisit,
  plannedLabel = "",
  // Add POB (DoctorPobDialog.jsx), as on the live card. Off: no button.
  showAddPob = false,
  onPobSaved,
  // The list's PeekCards (DoctorPeekCards.jsx): set, a tap opens the doctor
  // there (onOpenPeek(doctor)) instead of this card's own popup.
  onOpenPeek,
  // The popup's extras (DoctorList passes them through).
  saveClinicsToErp = false,
  employee,
  erpUrl,
  authToken,
  onDoctorClick,
  onCopyCode,
  className,
  // The Team plan card (DoctorPlanFace.jsx): on, the card shows ROI, the
  // issue, the BE, support and the last 3 visits instead of the live card.
  planCard = false,
  // doctorCardMetrics.js numbers for this doctor: undefined while loading.
  metrics,
  // (doctor's seats) -> { name } | null: who the doctor's BE is.
  beOf,
}) {
  const [copied, setCopied] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);
  const [pobOpen, setPobOpen] = useState(false);

  const fields = useMemo(
    () => ({ nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField }),
    [nameField, codeField, specialityField, hqField, cityField, tagsField, tagLabelField],
  );
  const self = useMemo(() => deriveDoctor(data, fields), [data, fields]);
  const { doctor, code, name, speciality, hq, city, tone, shownName, qualification } = self;
  // A green tick after the name when the doctor has a saved visiting card.
  const verified = useDoctorVerified({ erpUrl, authToken }, code);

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
  // A long press already did its work; the click that ends it does nothing.
  const pressTimer = useRef(null);
  const pressFired = useRef(false);
  const pressTouch = useRef(false);
  useEffect(() => () => clearTimeout(pressTimer.current), []);
  const pressStart = (e) => {
    pressTouch.current = e.pointerType === "touch";
    if (selecting || !pickable || !onLongPress) return;
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      pressFired.current = true;
      onLongPress();
    }, 500);
  };
  const pressEnd = () => clearTimeout(pressTimer.current);

  const fire = useCallback(() => {
    if (pressFired.current) {
      pressFired.current = false;
      return;
    }
    if (selecting) {
      if (pickable) onPick?.();
      return;
    }
    if (!clickable) return;
    if (cardClick === "preview") {
      if (onOpenPeek) onOpenPeek(self);
      else setPeekOpen(true);
    } else if (cardClick === "detail") onDoctorClick?.(payloadOf(self));
  }, [selecting, pickable, onPick, clickable, cardClick, onDoctorClick, self, onOpenPeek]);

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

  const actsOnClick = selecting
    ? pickable
    : clickable && (cardClick === "preview" || (cardClick === "detail" && !!onDoctorClick));
  const showPicked = selecting && pickable && picked;
  const openLabel = `Open ${name || "doctor"}${code && code !== name ? ` (${code})` : ""}`;
  const label = selecting
    ? pickable
      ? `${picked ? "Deselect" : "Select"} ${name || "doctor"}`
      : `${name || "doctor"}${statusTag ? `, ${statusTag}` : ""}`
    : actsOnClick
      ? openLabel
      : undefined;

  return (
    <>
    <CardStyles />
    <div
      data-peek-row={self.code || undefined}
      role={actsOnClick ? "button" : undefined}
      tabIndex={actsOnClick ? 0 : undefined}
      aria-label={label}
      aria-pressed={selecting && pickable ? picked : undefined}
      onClick={fire}
      onPointerDown={onLongPress ? pressStart : undefined}
      onPointerUp={onLongPress ? pressEnd : undefined}
      onPointerLeave={onLongPress ? pressEnd : undefined}
      onPointerCancel={onLongPress ? pressEnd : undefined}
      // A finger held down must not open the phone's own menu over the card.
      onContextMenu={onLongPress ? (e) => { if (pressTouch.current) e.preventDefault(); } : undefined}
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
        outline: showPicked ? (planCard ? "2px solid #1e2a5a" : "2px solid #155dfc") : selected ? "2px solid #432dd7" : "2px solid transparent",
        outlineOffset: -1,
        opacity: selecting && !pickable ? 0.62 : undefined,
        ...(rise >= 0 ? { "--dr-delay": `${80 + rise * 55}ms` } : null),
      }}
      className={`dr-mcard relative box-border flex h-full select-none flex-col ${planCard ? "rounded-xl px-3 py-2.5" : "rounded-2xl px-4 py-3.5"} border border-[#edf0f5] bg-white shadow-[0_1px_3px_rgba(16,24,40,.08)] ${
        actsOnClick ? "cursor-pointer" : ""
      } ${rise >= 0 ? "dr-rise" : ""} ${className ?? ""}`}
    >
      {planCard ? (
      <DoctorPlanFace
        info={self}
        verified={verified}
        metrics={metrics}
        be={typeof beOf === "function" ? beOf(self.seats) : null}
        ticked={selecting && pickable ? picked : undefined}
        foot={
          selecting && statusTag ? (
            <span style={{ display: "inline-flex", padding: "3px 9px", borderRadius: 999, background: "#f3f4f6", color: "#4a5565", fontSize: 11, fontWeight: 600 }}>{statusTag}</span>
          ) : plannedLabel ? (
            <span style={{ display: "inline-flex", alignItems: "center", height: 22, padding: "0 8px", borderRadius: 999, border: "1px solid #d7dbe3", background: "#fff", color: "#1e2a5a", fontSize: 11, fontWeight: 700 }}>Planned {plannedLabel}</span>
          ) : null
        }
      />
      ) : (
      <DoctorCardFace
        info={self}
        verified={verified}
        rows
        ticked={selecting && pickable ? picked : undefined}
        showCode={showCopyCode}
        onCopyCode={onCopyCode}
        foot={
          selecting && statusTag ? (
            <span style={{ display: "inline-flex", padding: "3px 9px", borderRadius: 999, background: "#eef2ff", color: "#432dd7", fontSize: 11, fontWeight: 600 }}>{statusTag}</span>
          ) : plannedLabel ? (
            <span style={{ display: "inline-flex", alignItems: "center", height: 22, padding: "0 8px", borderRadius: 999, border: "1px solid #bfe6cc", background: "#effaf3", color: "#166534", fontSize: 11, fontWeight: 700 }}>Planned {plannedLabel}</span>
          ) : null
        }
        buttons={
          !selecting && (onPlanVisit || showAddPob) ? (
            <>
              {onPlanVisit ? (
                <FaceButton icon={ICONS.plan} label={`Plan a visit to ${name || "this doctor"}`} onClick={() => onPlanVisit(data)}>
                  Plan visit
                </FaceButton>
              ) : null}
              {showAddPob ? (
                <FaceButton icon={ICONS.pob} label={`Add POB for ${name || "this doctor"}`} onClick={() => setPobOpen(true)}>
                  Add POB
                </FaceButton>
              ) : null}
            </>
          ) : null
        }
      />
      )}
    </div>

    {pobOpen ? (
      <DoctorPobDialog
        open
        onOpenChange={setPobOpen}
        doctorId={code}
        doctorName={name}
        doctorHq={hq}
        employee={employee ?? null}
        erpUrl={erpUrl}
        authToken={authToken}
        onSaved={(payload) => {
          setPobOpen(false);
          onPobSaved?.(payload);
        }}
      />
    ) : null}

    {peekOpen ? (
      <PeekHost
        own={self}
        onOpenChange={setPeekOpen}
        onPlanVisit={onPlanVisit ? () => { setPeekOpen(false); onPlanVisit(data); } : undefined}
        onDoctorClick={onDoctorClick}
        onCopyCode={onCopyCode}
        showCopyCode={showCopyCode}
        detailLabel={detailLabel}
        erpUrl={erpUrl}
        authToken={authToken}
        employee={employee}
        saveClinicsToErp={saveClinicsToErp}
        planFace={Boolean(planCard)}
        metrics={metrics}
      />
    ) : null}
    </>
  );
}
