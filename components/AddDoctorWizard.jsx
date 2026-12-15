"use client";

import React, { createRef, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Trash2, X } from "lucide-react";

import { DOCTOR_FONT, specialityLabel } from "./doctorRow";
import {
  DEMO_CARD,
  OPDS,
  PHARM,
  QUICK,
  REQ,
  RV_ICON,
  SPEC_ICON,
  SPECS,
  STEP_OF,
  TYPES,
  buildDoctorRequest,
  buildRequest,
  drName,
  errorsOf,
  fmtMobile,
  freshForm,
  initialsFor,
  isDirty,
  pharmacyText,
  placeOf,
  sx,
  tone,
} from "./addDoctorForm";
import { isBound } from "./addDoctorErp";
import { BLOCK_AT, findDuplicates } from "./doctorDupes";
import { findSameRequest, photoPrints, resolveRequester, sendDoctorRequest, shrinkPhoto, textPrint } from "./doctorSave";
import ClinicDrawer from "./ClinicDrawer";
import { metresText } from "./doctorPharmacies";

/**
 * AddDoctorWizard — "Add new doctor", the design's four-step form
 * (D:\app\doctor-design\main.dc.html, the `isForm` / `isDone` views, as
 * Mobile Review.dc.html shows them on 360 / 393 / 412 / 430 px phones).
 *
 *   1 Card      scan a visiting card (or type the details instead)
 *   2 Doctor    name, mobile, degrees, speciality
 *   3 Practice  clinic or hospital, address, patients a day, pharmacy
 *   4 Review    everything on one screen, optional tags and remark
 *   then the "doctor added" screen.
 *
 * Phone first: full screen, the design's header with the step bars, a sticky
 * Back / Next bar at the bottom, the speciality list as a bottom sheet. From
 * 768px it is the design's desktop form: a 760px column, the big title and
 * the speciality list as a dropdown.
 *
 * Props
 *   open        show it (it covers the page, over everything)
 *   onClose()   asked to close: X / Discard / "Back to doctor list"
 *   saveToErp   false (default) = demo. Nothing is written anywhere and the
 *               done screen says "Demo – not saved". true = "Add doctor"
 *               sends one ERP "Visiting Cards" request as the signed-in user
 *               (doctorSave.js sendDoctorRequest): the doctor's details, the
 *               clinic as an "Add" address row, the card photo as a private
 *               ERP file and its fingerprints, status Pending. It goes to the
 *               approval; the doctor is made from it once approved.
 *   erpUrl, authToken   the signed-in user's ERP pair, as the other doctor
 *               components take it. Used for the "already in your list" check
 *               (a read) and, with saveToErp, the request.
 *   onSaved({ demo, requestId, doctorName, answers, request })
 *               after a doctor is added (demo too, with demo: true and
 *               requestId null).
 *
 * The look is the design's, value for value. Its inline styles are carried
 * over as written (addDoctorForm.js `sx`), and its class rules live in
 * ADW_CSS below under an `adw-` prefix. The logic is the design's
 * (`class Component`: errors, wzNext, startScan, submit, placeOf…).
 *
 * Where it differs from the design, and why:
 *   - "Take photo" / "Upload" open the camera / photo picker, and the card
 *     is read by AI (/api/doctors/read-card: Gemma 4 on Cloudflare,
 *     lib/cardReader.js); each detail found fills its field, tagged as from
 *     the card. A card that can't be read says why, then opens step 2 so the
 *     details are typed. With no AI on the server (no CLOUDFLARE_AI_TOKEN),
 *     demo mode fills the design's sample card; with saveToErp on nothing is
 *     made up: it says the card couldn't be read and opens step 2. As in the design, step 1 has no bottom bar until a card is read
 *     (or, with saveToErp on, the read failed: then "Next: Doctor").
 *   - "Already in your list" asks ERP (the reader's own Leads by name) instead
 *     of the design's four sample names, which are used only with no ERP bound.
 *   - With saveToErp on, the done screen says the request went for approval,
 *     because the doctor joins the list only once the ABM approves it.
 */

/* ------------------------------------------------------------------ CSS */

const ADW_CSS = `
.adw-root{-webkit-text-size-adjust:100%;-webkit-font-smoothing:auto;-moz-osx-font-smoothing:auto}
.adw-root *:not(button):not(select),.adw-root *::before,.adw-root *::after{box-sizing:content-box}
.adw-root svg{display:inline;vertical-align:baseline}
.adw-root button{color:revert}
.adw-in::placeholder{color:#99a1af;opacity:1}
.adw-in:focus{border-color:#432dd7!important;box-shadow:0 0 0 3px rgba(67,45,215,.15)}
.adw-ghost:hover{background:#f3f4f6}
.adw-glass:hover{background:rgba(255,255,255,.14)!important}
.adw-primary:hover{background:#3727b5!important}
.adw-press:active,.adw-tile:active{transform:scale(.97)}
.adw-tile:hover{border-color:#a3b3ff!important}
.adw-dash:hover{border-color:#432dd7!important;color:#432dd7!important}
.adw-row:hover{background:#fafafd!important}
.adw-ghost:focus-visible,.adw-press:focus-visible,.adw-tile:focus-visible,.adw-row:focus-visible,.adw-dash:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.adw-hit{position:relative}
.adw-hit::after{content:"";position:absolute;left:50%;top:50%;right:auto;bottom:auto;width:max(100%,44px);height:max(100%,44px);min-height:0;transform:translate(-50%,-50%)}
.adw-tap{position:relative}
.adw-tap::after{content:"";position:absolute;left:0;right:0;top:-8px;bottom:-8px}
@keyframes adwRise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes adwFade{from{opacity:0}to{opacity:1}}
@keyframes adwPop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
@keyframes adwSpin{to{transform:rotate(360deg)}}
@keyframes adwSweep{from{transform:translateY(-100%)}to{transform:translateY(0)}}
@keyframes adwDraw{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}
@keyframes adwToast{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes adwUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes adwDrop{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}
@keyframes adwWzF{from{opacity:0;transform:translateX(28px)}to{opacity:1;transform:none}}
@keyframes adwWzB{from{opacity:0;transform:translateX(-28px)}to{opacity:1;transform:none}}
@keyframes adwScanFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes adwScanIdle{0%{transform:translateY(-110%);opacity:0}12%{opacity:1}55%{transform:translateY(300%);opacity:1}62%,100%{transform:translateY(300%);opacity:0}}
@keyframes adwScanDot{0%,100%{opacity:1}50%{opacity:.35}}
.adw-rise{animation:adwRise .5s cubic-bezier(.22,1,.36,1) both}
.adw-fade{animation:adwFade .25s ease both}
.adw-pop{animation:adwPop .35s cubic-bezier(.22,1,.36,1) both}
.adw-spin{display:inline-block;animation:adwSpin .7s linear infinite}
.adw-sweep{animation:adwSweep 1s cubic-bezier(.45,0,.55,1) infinite alternate}
.adw-draw{stroke-dasharray:30;animation:adwDraw .45s .2s cubic-bezier(.22,1,.36,1) both}
.adw-toast{transform:translateX(-50%);animation:adwToast .3s cubic-bezier(.22,1,.36,1) both}
.adw-sheet{animation:adwUp .34s cubic-bezier(.22,1,.36,1) both}
.adw-drop{animation:adwDrop .2s cubic-bezier(.22,1,.36,1) both}
.adw-opt{animation:adwDrop .24s cubic-bezier(.22,1,.36,1) both}
.adw-scan-float{animation:adwScanFloat 4s ease-in-out infinite}
.adw-scan-idle{animation:adwScanIdle 3.2s cubic-bezier(.45,0,.55,1) infinite}
.adw-scan-dot{animation:adwScanDot 1.6s ease-in-out infinite}
.adw-wz-f{animation:adwWzF .34s cubic-bezier(.22,1,.36,1) both!important}
.adw-wz-b{animation:adwWzB .34s cubic-bezier(.22,1,.36,1) both!important}
.adw-layout{overflow-x:clip}
.adw-sheet-list::-webkit-scrollbar{display:none}
.adw-formcard{background:transparent!important;border:0!important;box-shadow:none!important;display:flex;flex-direction:column;gap:12px}
.adw-div{display:none}
.adw-sec{position:relative;z-index:1;background:#fff;border:1px solid #eef0f3;border-radius:16px;box-shadow:0 1px 3px rgba(16,24,40,.06);animation:adwRise .5s cubic-bezier(.22,1,.36,1) both}
.adw-sec:nth-of-type(2){animation-delay:.07s}
.adw-sec:has([aria-expanded="true"]){z-index:6}
.adw-sec:nth-of-type(3){animation-delay:.14s}
.adw-in{border-radius:12px!important}
.adw-in:focus{background:#fff!important}
.adw-two{grid-template-columns:1fr 1fr!important;gap:8px!important}
.adw-two .adw-tile{flex-direction:column;align-items:flex-start!important;position:relative;padding:12px!important;gap:10px!important;min-height:0!important;border-radius:14px!important}
.adw-two .adw-tile>span:last-child{position:absolute;top:10px;right:10px}
.adw-bar-row{display:grid!important;grid-template-columns:1fr 1.7fr}
.adw-bar-row>button{height:48px!important;border-radius:12px!important}
.adw-bar-row>button.adw-ghost{border:1px solid #e5e7eb!important;background:#fff!important}
.adw-bar-one{grid-template-columns:1fr!important}
@media (max-width:767px){
.adw-root{scrollbar-width:none;-ms-overflow-style:none}
.adw-root::-webkit-scrollbar{display:none}
.adw-root input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]),.adw-root textarea,.adw-root select{font-size:16px!important}
}
@media (min-width:768px){
.adw-layout{width:min(760px,calc(100% - 2 * clamp(16px,2.6vw,38px)))!important;max-width:none;margin-left:auto;margin-right:auto;padding-left:0!important;padding-right:0!important;align-content:start!important;padding-top:28px!important;padding-bottom:32px!important}
.adw-s1 .adw-layout{align-content:center!important;padding-bottom:clamp(32px,12vh,140px)!important}
.adw-hd{padding:calc(14px + env(safe-area-inset-top,0px)) 16px 14px!important;align-items:center!important;flex-wrap:nowrap!important;gap:14px!important}
.adw-hd>div{display:none!important}
.adw-hd>ol{display:none!important}
.adw-hd>button{width:40px!important;height:40px!important;border-radius:12px!important;transition:background .16s,border-color .16s,transform .12s}
.adw-hd>button .adw-hd-x{display:none!important}
.adw-hd>button .adw-hd-arrow{display:block!important;transition:transform .16s cubic-bezier(.2,0,0,1)}
.adw-hd>button:hover{background:#f4f3ff!important;border-color:#c7c2fb!important}
.adw-hd>button:hover .adw-hd-arrow{transform:translateX(-2px)}
.adw-hd>button:active{transform:scale(.96)}
.adw-hd>button:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.adw-steps2{display:grid!important;margin-bottom:6px!important}
.adw-hd2{display:flex!important}
.adw-bar-row{max-width:760px;margin:0 auto}
.adw-scan-card{display:grid!important;grid-template-columns:minmax(220px,45%) minmax(0,1fr);grid-template-rows:1fr auto auto 1fr;gap:20px 32px!important;padding:16px 32px 16px 16px!important;border-radius:20px!important;box-shadow:0 24px 48px -28px rgba(30,42,90,.75)!important;animation:adwRise .5s cubic-bezier(.22,1,.36,1) both}
.adw-scan-card>*{grid-column:2;min-width:0}
.adw-scan-card>[aria-hidden="true"]:first-child{grid-column:1;grid-row:1 / -1;height:auto!important;min-height:268px;border-radius:14px!important}
.adw-scan-card>[aria-hidden="true"]:first-child>div{transform:scale(1.06)!important}
.adw-scan-card>[aria-live]{grid-row:2;padding:0!important;gap:10px!important}
.adw-scan-card>[aria-live]>div{flex-direction:column-reverse!important;align-items:flex-start!important;justify-content:flex-start!important;gap:12px!important}
.adw-scan-card>[aria-live] h2{font-size:24px!important;line-height:1.2!important;letter-spacing:-.02em!important}
.adw-scan-card>[aria-live] p{font-size:15px!important;line-height:1.5!important;max-width:36ch}
.adw-scan-card>div:not([aria-hidden]):not([aria-live]){grid-row:3}
.adw-scan-card>div:not([aria-hidden]):not([aria-live]) button{height:48px!important;border-radius:12px!important}
.adw-scan-card button{transition:transform .12s cubic-bezier(.2,0,0,1),background .18s,box-shadow .18s}
.adw-scan-card button:hover{transform:translateY(-1px)}
.adw-scan-card button:active{transform:scale(.98)}
}
/* Desktop: a popup over the page, not the whole screen. The page dims behind
   (.adw-backdrop); a phone keeps the full screen. */
.adw-backdrop{display:none}
@media (min-width:768px){
.adw-backdrop{display:block;position:fixed;inset:0;z-index:1299;background:rgba(30,42,90,.45);animation:adwFade .2s ease both}
.adw-root{top:max(24px,calc(50dvh - 380px))!important;bottom:max(24px,calc(50dvh - 380px))!important;left:max(24px,calc(50vw - 460px))!important;right:max(24px,calc(50vw - 460px))!important;border-radius:20px;overflow-y:auto;box-shadow:0 30px 80px -24px rgba(15,23,42,.55),0 0 0 1px rgba(30,42,90,.06)}
.adw-root>.adw-hd{border-top-left-radius:20px;border-top-right-radius:20px}
}
@media (min-width:1024px){
.adw-scan-card>[aria-hidden="true"]:first-child>div{transform:scale(1.28)!important}
}
@media (prefers-reduced-motion:reduce){
.adw-rise,.adw-fade,.adw-pop,.adw-sweep,.adw-draw,.adw-toast{animation-duration:.01ms!important;animation-iteration-count:1!important}
.adw-scan-float,.adw-scan-idle,.adw-scan-dot{animation:none!important}
.adw-scan-idle{opacity:0}
.adw-wz-f,.adw-wz-b{animation:adwFade .15s ease both!important}
.adw-sheet,.adw-sec,.adw-opt,.adw-drop,.adw-scan-card{animation:none!important}
}
`;

function WizardStyles() {
  return <style href="elbrit-add-doctor-wizard" precedence="default">{ADW_CSS}</style>;
}

/* --------------------------------------------------------------- styles */

// The design's inline styles, as written in main.dc.html.
const S = {
  root: sx("position:fixed;inset:0;z-index:1300;overflow-x:hidden;overscroll-behavior:contain;display:flex;flex-direction:column;color:#1d293d;background:#f9fafb;font-size:16px;line-height:normal;text-align:start;outline:none"),
  hd: sx("background:#ffffff;padding:calc(18px + env(safe-area-inset-top, 0px)) clamp(16px,2.6vw,38px) 16px;border-bottom:1px solid #eef0f3;display:flex;flex-wrap:wrap;align-items:center;gap:14px 12px"),
  hdBtn: sx("flex:none;width:40px;height:40px;padding:1px 6px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;display:grid;place-items:center;cursor:pointer;color:#1e2a5a"),
  hdTitleBox: sx("min-width:0;flex:1"),
  hdTitle: sx("margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em;color:#1e2a5a;line-height:1.25"),
  stepsHd: sx("flex:1 1 100%;margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px"),
  steps2: sx("margin:0;padding:0;list-style:none;display:none;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px"),
  stepLi: sx("min-width:0"),
  stepBtn: sx("width:100%;min-height:44px;display:flex;flex-direction:column;align-items:stretch;gap:8px;padding:4px 0 2px;border:0;border-radius:6px;background:none;font:inherit;text-align:left"),
  stepTrack: sx("position:relative;display:block;height:4px;border-radius:999px;background:#e8eaf2;overflow:hidden"),
  stepFill: sx("position:absolute;inset:0;border-radius:inherit;background:#432dd7;transform-origin:left center;transition:transform .5s cubic-bezier(.22,1,.36,1)"),
  stepLbl: sx("display:flex;align-items:center;gap:5px;min-width:0;font-size:12px;line-height:16px;white-space:nowrap;transition:color .2s"),
  stepDot: sx("flex:none;width:18px;height:18px;box-sizing:border-box;border-radius:50%;display:grid;place-items:center;font-size:10.5px;font-weight:700;transition:background .2s,border-color .2s"),
  stepTxt: sx("min-width:0;overflow:hidden;text-overflow:ellipsis"),
  layout: sx("flex:1 0 auto;padding:16px clamp(16px,2.6vw,38px) 0;box-sizing:border-box;width:100%;display:grid;grid-template-columns:minmax(0,1fr);gap:16px 24px;align-items:start"),
  col: sx("min-width:0;display:flex;flex-direction:column;gap:16px"),
  hd2: sx("display:none;align-items:center;gap:16px;margin:0 0 6px;font-size:24px;font-weight:800;line-height:1.2;letter-spacing:-.02em;color:#1e2a5a"),
  hd2Tile: sx("position:relative;flex:none;width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:#432dd7;background-image:linear-gradient(160deg,#5a45ee 0%,#432dd7 60%);color:#fff;box-shadow:0 10px 20px -12px rgba(67,45,215,.85),inset 0 1px 0 rgba(255,255,255,.18)"),
  hd2Plus: sx("position:absolute;right:-5px;bottom:-5px;width:20px;height:20px;box-sizing:border-box;border-radius:50%;background:#fff;border:2px solid #f9fafb;box-shadow:0 2px 6px rgba(30,42,90,.18);display:grid;place-items:center;color:#432dd7"),
  s1Wrap: sx("display:flex;flex-direction:column;gap:12px"),
  // scan card (the design's phone version, `scan.phone`)
  scanCard: sx("position:relative;overflow:hidden;border-radius:18px;background-color:#1e2a5a;background-image:radial-gradient(130% 80% at 50% 0%,rgba(99,91,255,.42) 0%,rgba(99,91,255,0) 62%);color:#fff;padding:12px 12px 14px;display:flex;flex-direction:column;gap:14px;box-shadow:0 18px 36px -26px rgba(30,42,90,.7)"),
  scanStage: sx("position:relative;height:184px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);display:grid;place-items:center;overflow:hidden"),
  scanBox: sx("position:relative;width:220px;height:144px;display:grid;place-items:center;transform:scale(1.02)"),
  scanBrackets: sx("position:absolute;inset:0;transition:transform .45s cubic-bezier(.22,1,.36,1),opacity .35s"),
  brTL: sx("position:absolute;left:0;top:0;width:18px;height:18px;border-left:2px solid rgba(255,255,255,.7);border-top:2px solid rgba(255,255,255,.7);border-top-left-radius:6px"),
  brTR: sx("position:absolute;right:0;top:0;width:18px;height:18px;border-right:2px solid rgba(255,255,255,.7);border-top:2px solid rgba(255,255,255,.7);border-top-right-radius:6px"),
  brBL: sx("position:absolute;left:0;bottom:0;width:18px;height:18px;border-left:2px solid rgba(255,255,255,.7);border-bottom:2px solid rgba(255,255,255,.7);border-bottom-left-radius:6px"),
  brBR: sx("position:absolute;right:0;bottom:0;width:18px;height:18px;border-right:2px solid rgba(255,255,255,.7);border-bottom:2px solid rgba(255,255,255,.7);border-bottom-right-radius:6px"),
  floatWrap: sx("position:relative;display:grid;place-items:center"),
  mockCard: sx("position:relative;width:180px;height:106px;box-sizing:border-box;border-radius:12px;background:#fff;padding:13px;display:flex;flex-direction:column;gap:8px;overflow:hidden;box-shadow:0 16px 30px -12px rgba(0,0,0,.55);transition:transform .6s cubic-bezier(.22,1,.36,1)"),
  mockTop: sx("display:flex;align-items:center;gap:9px"),
  mockPlus: sx("flex:none;width:26px;height:26px;border-radius:50%;background:#eef2ff;display:grid;place-items:center;color:#432dd7;font-size:14px;font-weight:700"),
  mockLines: sx("flex:1;display:flex;flex-direction:column;gap:5px"),
  mockName: sx("height:7px;width:78%;border-radius:4px;background:#1e2a5a"),
  mockLine: sx("height:6px;border-radius:3px;transition:background .35s"),
  scanIdle: sx("position:absolute;left:0;right:0;top:0;height:34%;background:linear-gradient(to bottom,rgba(99,91,255,0),rgba(99,91,255,.14));border-bottom:1.5px solid rgba(99,91,255,.55)"),
  scanSweep: sx("position:absolute;inset:0;border-bottom:2px solid #432dd7;background:linear-gradient(to bottom,rgba(67,45,215,0) 50%,rgba(67,45,215,.28) 100%)"),
  scanTick: sx("position:absolute;right:9px;bottom:9px;width:24px;height:24px;border-radius:50%;background:#0f7b5a;display:grid;place-items:center"),
  scanText: sx("display:flex;flex-direction:column;gap:4px;padding:0 4px"),
  scanTitleRow: sx("display:flex;align-items:center;justify-content:space-between;gap:10px"),
  scanTitle: sx("margin:0;min-width:0;font-size:17px;font-weight:700;line-height:1.3;letter-spacing:-.01em;text-wrap:balance"),
  scanBadge: sx("flex:none;display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);font-size:11.5px;font-weight:600;color:#dadffb"),
  scanDot: sx("width:6px;height:6px;border-radius:50%"),
  scanP: sx("margin:0;font-size:13.5px;line-height:1.45;color:#c9ceea;text-wrap:pretty"),
  scanBtns: sx("display:grid;grid-template-columns:1fr 1fr;gap:8px"),
  scanBtnOne: sx("display:grid;grid-template-columns:1fr;gap:8px"),
  takeBtn: sx("display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 12px;border-radius:10px;font:inherit;font-size:14.5px;cursor:pointer;white-space:nowrap;border:0;background:#fff;color:#1e2a5a;font-weight:600;box-shadow:0 6px 16px -8px rgba(0,0,0,.5)"),
  uploadBtn: sx("display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 12px;border-radius:10px;font:inherit;font-size:14.5px;cursor:pointer;white-space:nowrap;border:1px solid rgba(255,255,255,.45);background:rgba(255,255,255,.08);color:#fff;font-weight:500"),
  retakeBtn: sx("display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 12px;border-radius:10px;font:inherit;font-size:14.5px;cursor:pointer;white-space:nowrap;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.06);color:#fff;font-weight:500"),
  scanBusy: sx("display:flex;align-items:center;justify-content:center;gap:10px;height:46px;border-radius:10px;background:rgba(255,255,255,.06);font-size:14.5px;font-weight:500;color:#dadffb"),
  spinW: sx("width:18px;height:18px;box-sizing:border-box;border-radius:50%;border:2px solid rgba(255,255,255,.3);border-top-color:#fff"),
  // the form card and its sections
  formcard: sx("background:#fff;border:1px solid #f3f4f6;border-radius:16px;box-shadow:0 1px 2px rgba(16,24,40,.06)"),
  scanNote: sx("display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#eef2ff;border:1px solid #dfe5ff;color:#3525b8;font-size:13px;font-weight:500;line-height:1.4"),
  secDoc: sx("padding:20px clamp(16px,2.4vw,26px);display:flex;flex-direction:column;gap:16px"),
  secPrac: sx("padding:20px clamp(16px,2.4vw,26px);display:flex;flex-direction:column;gap:18px"),
  secHead: sx("display:flex;align-items:center;gap:12px"),
  secHeadTx: sx("min-width:0;display:flex;flex-direction:column;gap:2px"),
  secH2: sx("margin:0;font-size:16.5px;font-weight:700;line-height:1.25;letter-spacing:-.01em;color:#1e2a5a"),
  secSub: sx("font-size:13px;line-height:1.35;color:#6a7282"),
  docGrid: sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:16px"),
  field: sx("display:flex;flex-direction:column;gap:6px;min-width:0"),
  labelRow: sx("display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:18px"),
  labelRowB: sx("display:flex;align-items:baseline;justify-content:space-between;gap:8px"),
  labelRowC: sx("display:flex;align-items:center;justify-content:space-between;gap:8px"),
  label: sx("font-size:13px;font-weight:600;color:#364153"),
  hint: sx("font-size:12.5px;color:#6a7282"),
  cardTag: sx("display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#eef2ff;color:#432dd7;font-size:11px;font-weight:600"),
  lockSvg: sx("display:block;flex:none"),
  rel: sx("position:relative"),
  input: sx("width:100%;box-sizing:border-box;height:44px;border-radius:8px;font:inherit;font-size:15px;color:#1e2a5a;outline:none;transition:border-color .15s,box-shadow .15s,background .3s"),
  area: sx("width:100%;box-sizing:border-box;border-radius:8px;font:inherit;font-size:15px;color:#1e2a5a;outline:none;transition:border-color .15s,box-shadow .15s,background .3s;height:auto;min-height:76px;padding:11px 12px;line-height:1.45;resize:vertical"),
  prefix: sx("position:absolute;left:0;top:0;height:44px;width:50px;display:grid;place-items:center;font-size:14px;font-weight:600;color:#6a7282;border-right:1px solid #e5e7eb"),
  okSvg: sx("position:absolute;right:12px;top:13px;pointer-events:none;transition:opacity .2s,transform .3s cubic-bezier(.34,1.56,.64,1)"),
  err: sx("display:flex;align-items:center;gap:5px;font-size:12.5px;color:#b42318"),
  dup: sx("display:flex;align-items:center;gap:6px;font-size:13px"),
  dupDot: sx("width:7px;height:7px;border-radius:50%;background:currentColor"),
  specWrap: sx("display:flex;flex-direction:column;gap:8px"),
  specBtn: sx("width:100%;height:44px;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:0 12px;border-radius:8px;font:inherit;text-align:left;cursor:pointer;outline:none;transition:border-color .15s,box-shadow .15s,background .3s"),
  specTile: sx("flex:none;width:28px;height:28px;margin-left:-4px;border-radius:8px;display:grid;place-items:center"),
  specFull: sx("flex:1;min-width:0;font-size:15px;color:#1d293d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"),
  specCode: sx("flex:none;font-size:11.5px;font-weight:600;letter-spacing:.04em;color:#99a1af"),
  specNone: sx("flex:1;min-width:0;font-size:15px;color:#99a1af"),
  chev: sx("flex:none;transition:transform .2s cubic-bezier(.22,1,.36,1)"),
  drop: sx("position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:25;max-height:440px;transform-origin:top center;overflow:auto;padding:6px;box-sizing:border-box;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 16px 36px -12px rgba(16,24,40,.22),0 2px 6px rgba(16,24,40,.06)"),
  dropHead: sx("padding:6px 10px 6px;font-size:12px;font-weight:600;color:#6a7282"),
  dropOpt: sx("width:100%;display:flex;align-items:center;gap:12px;min-height:52px;padding:6px 10px;border:0;border-radius:12px;font:inherit;text-align:left;cursor:pointer;transition:background .12s"),
  dropTile: sx("flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;transition:background .15s,color .15s"),
  optText: sx("flex:1;min-width:0;display:flex;flex-direction:column;gap:1px"),
  optName: sx("font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"),
  optCode: sx("font-size:11.5px;font-weight:600;letter-spacing:.04em"),
  optChk: sx("flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:#432dd7;transition:opacity .15s,transform .2s cubic-bezier(.22,1,.36,1)"),
  // practice
  group: sx("display:flex;flex-direction:column;gap:8px"),
  two: sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px"),
  tile: sx("display:flex;align-items:center;gap:12px;min-height:58px;padding:10px 14px;box-sizing:border-box;border-radius:10px;color:#1e2a5a;font:inherit;text-align:left;cursor:pointer;transition:border-color .2s,background .2s,transform .12s"),
  tileIc: sx("flex:none;width:34px;height:34px;border-radius:8px;display:grid;place-items:center;transition:background .2s,color .2s"),
  tileTx: sx("flex:1;min-width:0;display:flex;flex-direction:column;gap:1px"),
  tileLbl: sx("font-size:14.5px;font-weight:600"),
  tileSub: sx("font-size:12.5px;color:#6a7282"),
  tileMark: sx("flex:none;width:20px;height:20px;box-sizing:border-box;display:grid;place-items:center;transition:all .2s"),
  geoRow: sx("display:flex;align-items:center;min-height:26px"),
  geoFinding: sx("display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:500;color:#6a7282"),
  geoSpin: sx("width:13px;height:13px;box-sizing:border-box;border-radius:50%;border:2px solid #c6d2ff;border-top-color:#432dd7"),
  geoFound: sx("display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px 12px"),
  geoPin: sx("display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#e6f5ef;color:#0f7b5a;font-size:12.5px;font-weight:600"),
  geoLink: sx("display:inline-flex;align-items:center;padding:10px 8px;margin:-10px -8px;font-size:12.5px;font-weight:600;color:#432dd7;text-decoration:none"),
  amberPill: sx("display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:12.5px;font-weight:600"),
  opdGrid: sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,74px),1fr));gap:6px"),
  opdTile: sx("display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;height:66px;padding:1px 6px;box-sizing:border-box;border-radius:10px;font:inherit;cursor:pointer;transition:all .2s"),
  opdNum: sx("font-size:17px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums"),
  opdBars: sx("display:flex;align-items:flex-end;gap:2px;height:12px"),
  opdBar: sx("display:block;width:4px;border-radius:2px;transition:background .25s"),
  hospNote: sx("display:flex;align-items:center;gap:10px;min-height:46px;padding:0 14px;border-radius:10px;background:#e6f5ef;color:#0f7b5a;font-size:14px;font-weight:600"),
  // review
  rvWrap: sx("display:flex;flex-direction:column;gap:12px"),
  rvTop: sx("background:#fff;border:1px solid #eef0f3;border-radius:16px;box-shadow:0 1px 3px rgba(16,24,40,.06);padding:16px;display:flex;align-items:center;gap:14px"),
  rvAv: sx("flex:none;width:52px;height:52px;border-radius:50%;display:grid;place-items:center;font-size:18px;font-weight:700;letter-spacing:.01em"),
  rvTopTx: sx("min-width:0;flex:1;display:flex;flex-direction:column;gap:6px"),
  rvName: sx("margin:0;font-size:17px;font-weight:700;line-height:1.25;letter-spacing:-.01em;color:#1e2a5a;overflow-wrap:anywhere"),
  rvPills: sx("display:flex;flex-wrap:wrap;gap:6px"),
  rvPill: sx("padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600"),
  rvSec: sx("background:#fff;border:1px solid #eef0f3;border-radius:16px;box-shadow:0 1px 3px rgba(16,24,40,.06);padding:4px 16px 4px"),
  rvSecHead: sx("display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0 6px"),
  rvH2: sx("margin:0;font-size:14.5px;font-weight:700;color:#1e2a5a"),
  rvEdit: sx("display:inline-flex;align-items:center;gap:5px;height:36px;padding:0 10px;margin-right:-10px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:13px;font-weight:600;color:#432dd7;cursor:pointer"),
  rvRow: sx("display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #f1f2f6"),
  rvIc: sx("flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#f3f4fb;color:#432dd7"),
  rvTx: sx("min-width:0;flex:1;display:flex;flex-direction:column;gap:1px"),
  rvK: sx("font-size:12px;font-weight:500;line-height:16px;color:#6a7282"),
  rvV: sx("font-size:14.5px;font-weight:600;line-height:20px;color:#1e2a5a;overflow-wrap:anywhere;white-space:pre-line"),
  // tags and remark
  notesBtn: sx("width:100%;display:flex;align-items:center;gap:12px;padding:18px clamp(16px,2.4vw,26px);border:0;border-radius:0 0 16px 16px;background:transparent;font:inherit;color:#1e2a5a;text-align:left;cursor:pointer"),
  notesTx: sx("flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:2px"),
  notesH: sx("font-size:16.5px;font-weight:700;line-height:1.25;letter-spacing:-.01em"),
  notesSub: sx("font-size:13px;color:#6a7282"),
  notesChev: sx("flex:none;transition:transform .25s"),
  notesBody: sx("padding:0 clamp(16px,2.4vw,26px) 22px;display:flex;flex-direction:column;gap:16px"),
  tagRow: sx("display:flex;flex-wrap:wrap;gap:8px"),
  tagIn: sx("width:100%;box-sizing:border-box;height:44px;border-radius:8px;font:inherit;font-size:15px;color:#1e2a5a;outline:none;transition:border-color .15s,box-shadow .15s,background .3s;flex:1 1 200px;width:auto;min-width:0;max-width:340px;padding:0 12px;border:1px solid #e5e7eb;background:#fff"),
  tagAdd: sx("height:44px;padding:0 14px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;font:inherit;font-size:14px;font-weight:600;color:#1e2a5a;cursor:pointer"),
  chipRow: sx("display:flex;flex-wrap:wrap;gap:6px"),
  tagChip: sx("display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:999px;border:1px solid #c6d2ff;background:#eef2ff;color:#432dd7;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer"),
  remark: sx("width:100%;box-sizing:border-box;border-radius:8px;font:inherit;font-size:15px;color:#1e2a5a;outline:none;transition:border-color .15s,box-shadow .15s,background .3s;height:auto;min-height:84px;padding:11px 12px;line-height:1.45;resize:vertical;border:1px solid #e5e7eb;background:#fff"),
  quick: sx("height:32px;padding:0 11px;border-radius:999px;border:1px dashed #c5cadb;background:#fff;font:inherit;font-size:12.5px;font-weight:500;color:#364153;cursor:pointer"),
  // the bar
  bar: sx("position:sticky;bottom:0;z-index:5;margin-top:16px;background:rgba(255,255,255,.96);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-top:1px solid #e5e7eb;box-shadow:0 -10px 24px -20px rgba(30,42,90,.35);padding:10px clamp(16px,2.6vw,38px) max(10px,env(safe-area-inset-bottom))"),
  barRow: sx("display:flex;align-items:center;justify-content:flex-end;gap:10px"),
  barBack: sx("flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:42px;padding:0 14px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:14px;font-weight:500;color:#364153;cursor:pointer"),
  barNext: sx("flex:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;height:42px;min-width:124px;padding:0 16px;border:0;border-radius:8px;font:inherit;font-size:14px;font-weight:600;white-space:nowrap;cursor:pointer;transition:opacity .2s,background .25s,color .25s,box-shadow .25s"),
  spinBar: sx("width:15px;height:15px;box-sizing:border-box;border-radius:50%;border:2px solid rgba(255,255,255,.4);border-top-color:#fff"),
  // done
  doneWrap: sx("flex:1;display:grid;place-items:center;padding:40px 16px"),
  doneCard: sx("width:100%;max-width:440px;box-sizing:border-box;background:#fff;border:1px solid #f3f4f6;border-radius:16px;padding:32px 24px;box-shadow:0 18px 40px -24px rgba(30,42,90,.3);display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center"),
  doneH1: sx("margin:0;font-size:21px;font-weight:700;color:#1e2a5a;text-wrap:balance"),
  doneP: sx("margin:0;font-size:14px;color:#6a7282;text-wrap:pretty"),
  doneBtns: sx("display:flex;flex-wrap:wrap;justify-content:center;gap:8px;padding-top:4px"),
  doneMain: sx("height:44px;padding:0 16px;border:0;border-radius:8px;background:#432dd7;color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer"),
  doneAgain: sx("height:44px;padding:0 16px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;color:#1e2a5a;font:inherit;font-size:14px;font-weight:600;cursor:pointer"),
  // speciality sheet (phone)
  shade: sx("position:fixed;inset:0;z-index:45;background:rgba(30,42,90,.45)"),
  sheet: sx("position:fixed;left:0;right:0;bottom:0;z-index:46;max-height:85vh;display:flex;flex-direction:column;box-sizing:border-box;background:#fff;border-radius:20px 20px 0 0;box-shadow:0 -20px 40px -20px rgba(30,42,90,.45);padding-bottom:env(safe-area-inset-bottom)"),
  handleRow: sx("flex:none;display:grid;place-items:center;padding:8px 0 0"),
  handle: sx("width:36px;height:4px;border-radius:999px;background:#d5d9e6"),
  sheetHead: sx("flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px 12px 18px"),
  sheetH2: sx("margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em;color:#1e2a5a"),
  sheetX: sx("flex:none;width:40px;height:40px;display:grid;place-items:center;padding:0;border:0;border-radius:50%;background:#f3f4f6;color:#1e2a5a;cursor:pointer"),
  sheetList: sx("flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;padding:8px 10px 14px;border-top:1px solid #f1f2f6;display:flex;flex-direction:column;gap:2px"),
  sheetOpt: sx("width:100%;flex:none;display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 10px;border:0;border-radius:12px;font:inherit;text-align:left;cursor:pointer;transition:background .12s"),
  sheetTile: sx("flex:none;width:36px;height:36px;border-radius:10px;display:grid;place-items:center"),
  sheetTx: sx("flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"),
  sheetName: sx("font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"),
  sheetRing: sx("flex:none;width:22px;height:22px;box-sizing:border-box;border-radius:50%;display:grid;place-items:center;transition:background .15s,border-color .15s"),
  // discard dialog
  dlgShade: sx("position:fixed;inset:0;z-index:40;background:rgba(30,42,90,.45);display:grid;place-items:center;padding:16px"),
  dlg: sx("width:100%;max-width:380px;box-sizing:border-box;background:#fff;border-radius:16px;padding:22px;box-shadow:0 30px 70px -24px rgba(30,42,90,.5);display:flex;flex-direction:column;gap:8px"),
  dlgH2: sx("margin:0;font-size:17px;font-weight:700;color:#1e2a5a"),
  dlgP: sx("margin:0;font-size:14px;color:#6a7282"),
  dlgBtns: sx("display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding-top:10px"),
  dlgKeep: sx("height:42px;padding:0 14px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;font:inherit;font-size:14px;font-weight:600;color:#1e2a5a;cursor:pointer"),
  dlgDiscard: sx("height:42px;padding:0 14px;border:0;border-radius:8px;background:#b42318;color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer"),
  toast: sx("position:fixed;left:50%;bottom:24px;z-index:50;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:11px 16px;border-radius:10px;background:#1e2a5a;color:#fff;font-size:14px;font-weight:500;box-shadow:0 16px 36px -12px rgba(30,42,90,.6)"),
  hidden: sx("display:none"),
};

/* The ERP duplicate check's panel. */
const DU = {
  line: sx("display:flex;align-items:center;gap:6px;font-size:13px;margin-top:8px"),
  spin: sx("width:12px;height:12px;border-width:2px"),
  box: sx("border-radius:12px;padding:12px;margin:10px 0;border:1px solid"),
  boxBlock: sx("background:#fef3f2;border-color:#fecdca"),
  boxWarn: sx("background:#fffaeb;border-color:#fedf89"),
  head: sx("display:flex;align-items:center;gap:8px"),
  title: sx("font-size:14px;font-weight:700"),
  sub: sx("font-size:12.5px;color:#475467;margin-top:2px"),
  list: sx("display:flex;flex-direction:column;gap:6px;margin-top:10px"),
  row: sx("display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #eaecf0;border-radius:10px;padding:8px 10px"),
  rowTx: sx("flex:1;min-width:0"),
  nm: sx("font-size:13.5px;font-weight:600;color:#1e2a5a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"),
  code: sx("font-weight:500;color:#98a2b3;font-size:12px"),
  meta: sx("font-size:12px;color:#667085;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"),
  pct: sx("flex:none;font-size:12.5px;font-weight:700;border-radius:999px;padding:3px 8px"),
  pctBlock: sx("background:#fee4e2;color:#b42318"),
  pctWarn: sx("background:#fef0c7;color:#92400e"),
  whyWrap: sx("display:flex;flex-direction:column;gap:4px;margin-top:10px"),
  whyL: sx("font-size:12.5px;font-weight:600;color:#344054"),
  why: sx("font:inherit;font-size:13.5px;border:1px solid;border-radius:10px;padding:8px 10px;resize:vertical;background:#fff"),
  whyErr: sx("font-size:12px;color:#b42318"),
};

/* ---------------------------------------------------------------- icons */

const TICK = "m5 12.5 4.5 4.5L19 7.5";
const ERR_PATH = "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 5h2v7h-2V7Zm0 9h2v2h-2v-2Z";
const CAMERA = "M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9Z";

/** The design's `icon(path)`: 18px, stroke 1.9. */
function Ico({ d, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Tick({ size, sw = 3 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d={TICK} fill="none" stroke="#fff" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ErrLine({ text }) {
  return (
    <span role="alert" style={S.err}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={ERR_PATH} /></svg>
      {text}
    </span>
  );
}

function CardTag() {
  return (
    <span className="adw-pop" title="Filled from the photo. Retake the photo to change it." style={S.cardTag}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={S.lockSvg}>
        <rect x="5" y="11" width="14" height="9" rx="2.5" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      From card
    </span>
  );
}

function Steps({ steps, className, style }) {
  return (
    <ol aria-label="Steps" className={className} style={style}>
      {steps.map((st) => (
        <li key={st.n} style={S.stepLi}>
          <button
            type="button"
            onClick={st.go}
            disabled={st.locked}
            aria-current={st.cur}
            aria-label={st.aria}
            className="adw-ghost"
            style={{ ...S.stepBtn, cursor: st.cursor }}
          >
            <span style={S.stepTrack}>
              <i style={{ ...S.stepFill, transform: `scaleX(${st.fill})` }} />
            </span>
            <span style={{ ...S.stepLbl, fontWeight: st.fw, color: st.fg }}>
              <span aria-hidden="true" style={{ ...S.stepDot, border: `1.5px solid ${st.dotBd}`, background: st.dotBg, color: st.dotFg }}>
                {st.done ? (
                  <svg width="9" height="9" viewBox="0 0 24 24">
                    <path d={TICK} fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  st.n
                )}
              </span>
              <span style={S.stepTxt}>{st.label}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/* --------------------------------------------------------------- wizard */

const FIELD_IDS = { name: "adw-f-name", mobile: "adw-f-mobile", degrees: "adw-f-degrees", place: "adw-f-place", address: "adw-f-address" };
const reduced = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function fresh() {
  return {
    view: "form",
    form: freshForm(),
    touched: {},
    scanned: {},
    scanWhy: "",
    scanCount: 0,
    tried: false,
    scan: "idle",
    saving: false,
    notesOpen: false,
    geo: "idle",
    geoPlace: "",
    confirm: false,
    step: 1,
    dir: 1,
    triedStep: {},
    ret: 0,
    specOpen: false,
    specHi: 0,
    dup: null,
    // The ERP duplicate check: null | { status: "busy" | "ready" | "nohq" | "error", list, top }.
    dupes: null,
    // Why this doctor is not the similar one already in ERP (50-79% match).
    dupWhy: "",
    doneName: "",
    doneDemo: true,
    doneId: "",
    toast: null,
    // Step 3 "Locations": every place the doctor sees patients (ClinicDrawer
    // drafts), the drawer that adds or edits one, and whether the photo's
    // place was put in as location 1 yet.
    locs: [],
    locDrawer: null,
    locSeeded: false,
  };
}

class Wizard extends React.Component {
  fieldRefs = {
    dupes: createRef(),
    name: createRef(),
    mobile: createRef(),
    degrees: createRef(),
    place: createRef(),
    address: createRef(),
    spec: createRef(),
    opd: createRef(),
    pharmacy: createRef(),
    locs: createRef(),
  };
  rootRef = createRef();
  keepRef = createRef();
  specSheetRef = createRef();
  camRef = createRef();
  upRef = createRef();
  timers = [];
  dupSeq = 0;

  state = { ...fresh(), w: typeof window !== "undefined" ? window.innerWidth : 390 };

  /* ---------------------------------------------------------- life */

  componentDidMount() {
    this.dead = false;
    this.prevFocus = typeof document !== "undefined" ? document.activeElement : null;
    this.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const root = this.rootRef.current;
    if (root) root.focus({ preventScroll: true });

    this.onDown = (e) => {
      if (!this.state.specOpen) return;
      const el = this.fieldRefs.spec.current;
      const sh = this.specSheetRef.current;
      if (el && !el.contains(e.target) && !(sh && sh.contains(e.target))) this.setState({ specOpen: false });
    };
    document.addEventListener("pointerdown", this.onDown);
    this.onResize = () => this.setState({ w: window.innerWidth });
    window.addEventListener("resize", this.onResize);
    this.onKey = (e) => {
      if (e.key !== "Escape") return;
      const s = this.state;
      if (s.specOpen) this.setState({ specOpen: false });
      else if (s.confirm) this.setState({ confirm: false });
      else if (s.view === "form") this.cancelForm();
      else this.props.onClose?.();
    };
    document.addEventListener("keydown", this.onKey);

    // Who is asking (their seats go with the request): read early, kept per login.
    if (this.props.saveToErp && isBound(this.creds())) resolveRequester(this.creds()).catch(() => {});
  }

  componentWillUnmount() {
    this.dead = true;
    this.clear();
    clearTimeout(this.geoT);
    clearTimeout(this.dupT);
    clearTimeout(this.toastT);
    document.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("keydown", this.onKey);
    document.body.style.overflow = this.prevOverflow ?? "";
    const back = this.prevFocus;
    if (back && typeof back.focus === "function" && document.contains(back)) back.focus({ preventScroll: true });
  }

  componentDidUpdate() {
    const s = this.state;
    if (s.confirm && !this.wasConfirm && this.keepRef.current) this.keepRef.current.focus();
    this.wasConfirm = s.confirm;

    // "Finding on map…" -> "Pinned: area, city", as the design does it.
    const a = s.form.address;
    if (a !== (this.lastAddr ?? "")) {
      this.lastAddr = a;
      clearTimeout(this.geoT);
      if (a.trim().length < 4) {
        if (s.geo !== "idle") this.setState({ geo: "idle" });
      } else {
        if (s.geo !== "finding") this.setState({ geo: "finding" });
        this.geoT = setTimeout(() => {
          const pl = placeOf(this.state.form.address);
          this.setState({ geo: pl ? "found" : "missing", geoPlace: pl });
        }, reduced() ? 200 : 900);
      }
    }

    // The ERP duplicate check: the doctors of my HQs, scored on name,
    // speciality and place (lat/long, plus code). Runs again whenever any changes.
    const dk = this.dupKey();
    if (dk !== (this.lastDupKey ?? "")) {
      this.lastDupKey = dk;
      clearTimeout(this.dupT);
      const seq = ++this.dupSeq;
      const creds = this.creds();
      if (errorsOf(s.form, s.locs).name || !isBound(creds)) {
        if (s.dupes) this.setState({ dupes: null });
      } else {
        if (s.dupes?.status !== "busy") this.setState({ dupes: { status: "busy", list: s.dupes?.list || [], top: s.dupes?.top || 0 } });
        this.dupT = setTimeout(() => {
          this.checkDupes().then((r) => {
            if (!this.dead && seq === this.dupSeq) this.setState({ dupes: r });
          });
        }, 600);
      }
    }
  }

  dupMine() {
    const s = this.state;
    return { name: s.form.name, spec: s.form.spec, points: s.locs.map((l) => l.ll).filter(Boolean) };
  }
  dupKey() {
    const m = this.dupMine();
    return [String(m.name || "").trim().toLowerCase(), m.spec || "", m.points.map((p) => p.join(",")).join(";")].join("|");
  }
  checkDupes() {
    return findDuplicates(this.creds(), this.props.me, this.dupMine());
  }
  /** What the approver reads in the request's remarks about a similar doctor. */
  dupNote() {
    const d = this.state.dupes;
    if (d?.status === "nohq") return "Duplicate check: no HQ found for the requester, not checked.";
    if (d?.status !== "ready" || !d.list.length) return "";
    const who = d.list.map((x) => `${x.name} (${x.code}) ${x.pct}%`).join(", ");
    return `Similar doctor in ERP: ${who}. Reason: ${this.state.dupWhy.trim()}`;
  }

  /* ------------------------------------------------------- helpers */

  creds() {
    return { erpUrl: this.props.erpUrl, authToken: this.props.authToken };
  }
  later(fn, ms) {
    this.timers.push(setTimeout(fn, ms));
  }
  clear() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
  top() {
    const r = this.rootRef.current;
    try {
      if (r) r.scrollTo({ top: 0 });
    } catch {
      /* old browsers */
    }
  }
  flash(text, error = false) {
    this.setState({ toast: { text, error } });
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => this.setState({ toast: null }), error ? 5000 : 2800);
  }
  setField(k, v) {
    this.setState((s) => ({ form: { ...s.form, [k]: v }, scanned: { ...s.scanned, [k]: false } }));
  }
  upd(p) {
    this.setState((st) => ({ form: { ...st.form, ...p } }));
  }
  /** Scroll a field into view (120px from the top) and put the cursor in it. */
  jump(k) {
    const r = this.fieldRefs[k];
    const el = r && r.current;
    const root = this.rootRef.current;
    if (!el || !root) return;
    const y = el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 120;
    root.scrollTo({ top: Math.max(0, y), behavior: reduced() ? "auto" : "smooth" });
    const t = el.matches("input,textarea,button") ? el : el.querySelector("button");
    if (t) t.focus({ preventScroll: true });
  }
  goStep(n, dir) {
    this.setState((st) => {
      const next = { step: n, dir, specOpen: false, ret: n === 4 ? 0 : st.step === 4 ? 4 : st.ret };
      // The place read from the photo becomes location 1 (to pin on the map).
      const f = st.form;
      if (n === 3 && !st.locSeeded) {
        next.locSeeded = true;
        if (!st.locs.length && (f.place.trim() || f.address.trim())) {
          next.locs = [{ name: f.place.trim() || f.address.trim().split(",")[0], addr: f.address.trim(), kind: f.type === "Hospital" ? "Hospital" : "Clinic", ll: null, pl: null, opd: f.opd, att: f.att, out: f.out, pharmacies: [], fromPhoto: true }];
        }
      }
      return next;
    });
    this.top();
  }
  cancelForm() {
    if (this.state.saving) return;
    if (isDirty(this.state.form)) this.setState({ confirm: true });
    else this.props.onClose?.();
  }

  /* --------------------------------------------------------- steps */

  wzBack = () => {
    const st = this.state.step || 1;
    if (st > 1) this.goStep(st - 1, -1);
    else this.cancelForm();
  };

  wzNext = () => {
    const s = this.state;
    const st = s.step || 1;
    if (st === 1) {
      if (s.scan !== "busy") this.goStep(2, 1);
      return;
    }
    if (st === 4) {
      this.submit();
      return;
    }
    const e = errorsOf(s.form, s.locs);
    const miss = REQ.filter((k) => e[k] && STEP_OF[k] === st);
    if (miss.length) {
      this.setState((p) => ({ triedStep: { ...p.triedStep, [st]: true } }), () => this.jump(miss[0]));
      return;
    }
    this.goStep(s.ret === 4 ? 4 : st + 1, 1);
  };

  /* ---------------------------------------------------------- scan */

  pickPhoto(which) {
    if (this.state.scan === "busy") return;
    const input = (which === "camera" ? this.camRef : this.upRef).current;
    if (input) input.click();
  }

  onPhoto = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // the same photo can be picked again
    if (file) this.startScan(file);
  };

  /* The card -> /api/doctors/read-card (Gemma 4 on Cloudflare, lib/cardReader.js).
     -> { readable, reason, fields } | "off" when this server has no AI set up. */
  async readCard(photo) {
    const { dataUrl: image } = await photo;
    const res = await fetch("/api/doctors/read-card", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: String(this.props.authToken || "") },
      body: JSON.stringify({ image }),
    });
    if (res.status === 503) return "off";
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { readable: false, reason: j.error || "The photo couldn’t be read just now." };
    return { readable: !!j.readable, reason: j.reason || null, fields: j.fields || {}, kind: j.kind || null };
  }

  /* Fill the form from a card, one detail at a time, then on to step 2. */
  fillFromCard(card) {
    const keys = Object.keys(card);
    this.setState({ scan: "done", scanWhy: "", scanCount: keys.length });
    keys.forEach((k, i) =>
      this.later(
        () => this.setState((s) => ({ form: { ...s.form, [k]: card[k] }, scanned: { ...s.scanned, [k]: true } })),
        reduced() ? 0 : 80 + i * 140,
      ),
    );
    this.later(() => {
      const s = this.state;
      if ((s.step || 1) === 1 && s.view === "form" && s.scan === "done") this.goStep(2, 1);
    }, reduced() ? 400 : 80 + keys.length * 140 + 850);
  }

  /* Not read: say why, then open step 2 so the rep types the details. */
  scanFailed(why) {
    this.setState({ scan: "fail", scanWhy: why || "" });
    this.later(() => {
      const s = this.state;
      if ((s.step || 1) === 1 && s.view === "form" && s.scan === "fail") this.goStep(2, 1);
    }, reduced() ? 400 : 2200);
  }

  /* The card's photo goes with the request (made small: 1600px JPEG), and its
     fingerprints; a card already sent is pointed out (the rep may go on). */
  keepPhoto(file) {
    const photo = shrinkPhoto(file);
    this.photo = photo;
    this.photoFile = file;
    this.prints = null;
    photoPrints(file).then((p) => {
      if (this.dead || this.photo !== photo) return;
      this.prints = p;
      if (!this.props.saveToErp) return;
      findSameRequest(this.creds(), p).then((hit) => {
        if (!hit || this.dead || this.photo !== photo) return;
        this.flash(`This card was already sent: ${hit.name}${hit.doctor_name ? " (" + hit.doctor_name + ")" : ""}, ${String(hit.status || "Pending").toLowerCase()}.`, true);
      });
    });
    return photo;
  }

  /* The photo to send with the request: { blob, name } | null. */
  async photoToSend() {
    if (!this.photo) return null;
    try {
      const { blob } = await this.photo;
      return blob ? { blob, name: "doctor-photo.jpg" } : null;
    } catch {
      return null;
    }
  }

  startScan(file) {
    if (this.state.scan === "busy") return;
    this.clear();
    this.setState({ scan: "busy", scanned: {}, scanWhy: "", photoKind: null });
    const t0 = Date.now();
    this.readCard(this.keepPhoto(file))
      .catch(() => ({ readable: false, reason: "The photo couldn’t be read just now. Check your connection." }))
      .then((r) => {
        if (this.dead) return;
        // Keep "Reading the details…" up long enough to be seen.
        const wait = reduced() ? 0 : Math.max(0, 900 - (Date.now() - t0));
        this.later(() => {
          if (r === "off") {
            // No AI on this server: demo keeps the design's sample card; a live
            // request must never carry it, so the rep types the details.
            if (this.props.saveToErp) this.scanFailed("");
            else this.fillFromCard(DEMO_CARD);
          } else if (r.readable && Object.keys(r.fields).length) {
            this.setState({ photoKind: r.kind || null });
            this.fillFromCard(r.fields);
          } else {
            this.scanFailed(r.reason);
          }
        }, wait);
      });
  }

  /* -------------------------------------------------------- submit */

  submit = () => {
    const s = this.state;
    if (s.saving) return;
    const e = errorsOf(s.form, s.locs);
    const miss = REQ.filter((k) => e[k]);
    if (miss.length) {
      const tgt = STEP_OF[miss[0]];
      if ((s.step || 1) !== tgt) {
        this.setState({ tried: true, step: tgt, dir: -1, ret: 4 }, () => {
          this.top();
          setTimeout(() => this.jump(miss[0]), 80);
        });
      } else {
        this.setState({ tried: true }, () => this.jump(miss[0]));
      }
      return;
    }
    // The ERP duplicate check must have run on what is being sent.
    if (this.props.saveToErp && isBound(this.creds())) {
      const d = s.dupes;
      if (!d || d.status === "busy" || d.status === "error") {
        this.setState({ saving: true, toast: null });
        clearTimeout(this.dupT);
        const seq = ++this.dupSeq;
        this.lastDupKey = this.dupKey();
        this.checkDupes().then((r) => {
          if (this.dead || seq !== this.dupSeq) return;
          this.setState({ dupes: r, saving: false }, () => {
            if (r.status === "ready" || r.status === "nohq") this.submit();
            else this.flash("Couldn't check ERP for the same doctor. Check the network and try again.", true);
          });
        });
        return;
      }
      if (d.status === "ready" && d.top >= BLOCK_AT) {
        const x = d.list[0];
        this.setState({ step: 4 }, () => this.jump("dupes"));
        this.flash(`${x.name} (${x.code}) is already in ERP. The same doctor can't be added again.`, true);
        return;
      }
      if (d.status === "ready" && d.list.length && s.dupWhy.trim().length < 5) {
        this.setState({ tried: true }, () => this.jump("dupes"));
        this.flash("A similar doctor is in ERP. Say why this is a different doctor.", true);
        return;
      }
    }
    this.setState({ saving: true, toast: null });
    if (!this.props.saveToErp) {
      this.later(() => this.finish(null), 1000);
      return;
    }
    const { form, scanned, geoPlace } = this.state;
    this.sendRequest(form, scanned, geoPlace).then(
      (saved) => this.finish(saved),
      (err) => {
        if (this.dead) return;
        this.setState({ saving: false });
        this.flash(err?.message || "Couldn't send the doctor. Try again.", true);
      },
    );
  };

  /* One "Visiting Cards" request: the form, the photo and its fingerprints, and
     who is asking. -> ERP's record. */
  async sendRequest(form, scanned, geoPlace) {
    const creds = this.creds();
    const [requester, text_hash, photo] = await Promise.all([
      resolveRequester(creds).catch(() => null),
      textPrint(form.name, form.mobile),
      this.photoToSend(),
    ]);
    // The photo's fingerprints are of the file as picked (read when it was picked).
    const fromPhoto = photo ? this.prints || (await photoPrints(this.photoFile)) : {};
    const prints = { ...fromPhoto, text_hash };
    const { doc } = buildDoctorRequest({ form, scanned, geoPlace, requester, prints, hasPhoto: !!photo, photoKind: this.state.photoKind, locs: this.state.locs });
    const dn = this.dupNote();
    if (dn) doc.remarks = [doc.remarks, dn].filter(Boolean).join("\n");
    return sendDoctorRequest(creds, doc, photo);
  }

  /** After "Add doctor": the done screen, and onSaved. `saved` is ERP's document, or null in demo. */
  finish(saved) {
    const demo = !this.props.saveToErp;
    const { form, scanned, geoPlace } = this.state;
    const nm = drName(form.name);
    const { doc, answers } = buildRequest({ form, scanned, geoPlace });
    if (!this.dead) {
      this.setState({ saving: false, view: "done", doneName: nm, doneDemo: demo, doneId: saved?.name || "" });
      this.top();
    }
    try {
      this.props.onSaved?.({ demo, requestId: saved?.name ?? null, doctorName: nm, answers, request: demo ? doc : saved });
    } catch (err) {
      console.error("AddDoctorWizard onSaved failed", err);
    }
  }

  again = () => {
    this.clear();
    clearTimeout(this.geoT);
    clearTimeout(this.dupT);
    this.dupSeq++;
    this.lastAddr = "";
    this.lastDupKey = "";
    this.photo = null;
    this.photoFile = null;
    this.prints = null;
    this.setState({ ...fresh() });
    this.top();
  };

  discard = () => {
    this.clear();
    this.setState({ confirm: false });
    this.props.onClose?.();
  };

  /* -------------------------------------------------------- render */

  render() {
    const s = this.state;
    return (
      <div
        ref={this.rootRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="adw-title"
        tabIndex={-1}
        className={"adw-root" + (s.view === "form" && s.step === 1 ? " adw-s1" : "")}
        style={{ ...S.root, ...DOCTOR_FONT, overflowY: s.specOpen && s.w < 768 ? "hidden" : "auto" }}
      >
        <WizardStyles />
        {s.view === "form" ? this.renderForm() : this.renderDone()}
        {this.renderSpecSheet()}
        {this.renderConfirm()}
        {this.renderToast()}
        <input ref={this.camRef} type="file" accept="image/*" capture="environment" onChange={this.onPhoto} style={S.hidden} tabIndex={-1} aria-hidden="true" />
        <input ref={this.upRef} type="file" accept="image/*" onChange={this.onPhoto} style={S.hidden} tabIndex={-1} aria-hidden="true" />
      </div>
    );
  }

  steps() {
    const stp = this.state.step || 1;
    return ["Photo", "Doctor", "Locations", "Review"].map((l, i) => {
      const n = i + 1;
      const dn = n < stp;
      const cu = n === stp;
      return {
        n: String(n),
        label: l,
        done: dn,
        cur: cu ? "step" : "false",
        locked: !dn,
        go: () => { if (dn) this.goStep(n, -1); },
        aria: "Step " + n + ", " + l + (dn ? ", done, tap to edit" : cu ? ", current step" : ""),
        fill: dn ? 1 : cu ? 0.5 : 0,
        fw: cu ? 700 : 600,
        fg: cu ? "#432dd7" : dn ? "#1e2a5a" : "#6a7282",
        dotBg: dn ? "#432dd7" : "#fff",
        dotBd: dn || cu ? "#432dd7" : "#c5cadb",
        dotFg: cu ? "#432dd7" : "#6a7282",
        cursor: dn ? "pointer" : "default",
      };
    });
  }

  renderForm() {
    const s = this.state;
    const stp = s.step || 1;
    const anim = s.dir < 0 ? "adw-wz-b" : "adw-wz-f";
    const steps = this.steps();
    const lit = Object.values(s.scanned).filter(Boolean).length;
    return (
      <>
        <section aria-labelledby="adw-title" className="adw-hd" style={S.hd}>
          <button type="button" className="adw-ghost adw-hit" onClick={() => this.cancelForm()} aria-label="Close and leave Add doctor" style={S.hdBtn}>
            <svg className="adw-hd-x" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
            <svg className="adw-hd-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={S.hidden}>
              <path d="M19 12H5M11 6l-6 6 6 6" />
            </svg>
          </button>
          <div style={S.hdTitleBox}>
            <h1 id="adw-title" style={S.hdTitle}>
              <span>Add new doctor</span>
            </h1>
          </div>
          <Steps steps={steps} style={S.stepsHd} />
        </section>

        <div className="adw-rise adw-layout" style={{ ...S.layout, alignContent: stp === 1 ? "center" : "start", paddingBottom: stp === 1 ? "24px" : "0px" }}>
          <div style={S.col}>
            <h1 className="adw-hd2" style={S.hd2}>
              <span aria-hidden="true" style={S.hd2Tile}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ display: "block" }}>
                  <path d="M11 2v2M5 2v2" />
                  <path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" />
                  <path d="M8 15a6 6 0 0 0 12 0v-3" />
                  <circle cx="20" cy="10" r="2" />
                </svg>
                <span style={S.hd2Plus}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" style={{ display: "block" }}>
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </span>
              <span>
                Add new doctor<span aria-hidden="true" style={{ color: "#432dd7" }}>.</span>
              </span>
            </h1>
            <Steps steps={steps} className="adw-steps2" style={S.steps2} />
            {stp === 1 && (
              <div key="s1" className={anim} style={S.s1Wrap}>
                {this.renderScan(lit)}
              </div>
            )}
            <div className="adw-formcard" style={S.formcard}>
              {stp === 2 && this.renderDoctor(anim)}
              <div className="adw-div" />
              {stp === 3 && this.renderLocations(anim)}
              <div className="adw-div" />
              {stp === 4 && this.renderReview(anim)}
            </div>
          </div>
        </div>
        {(stp > 1 || s.scan === "done" || s.scan === "fail") && this.renderBar()}
      </>
    );
  }

  /* ---- step 1: a photo with the doctor's details (card, board, prescription, anything) */

  renderScan(lit) {
    const sc = this.state.scan;
    const idle = sc === "idle" || sc === "fail";
    const busy = sc === "busy";
    const done = sc === "done";
    const fail = sc === "fail";
    const v = {
      badgeShort: done ? "Filled" : busy ? "Scanning" : fail ? "Not read" : "Optional",
      dot: done ? "#34d399" : busy ? "#a5b4fc" : fail ? "#fcd34d" : "#c9ceea",
      titleShort: busy ? "Reading the details…" : done ? (this.state.scanCount || Object.keys(DEMO_CARD).length) + " details filled from the photo" : fail ? "Couldn’t read the photo" : "Add a photo",
      textShort: done
        ? "Opening the details so you can check them."
        : busy
          ? "Keep this screen open for a moment."
          : fail
            ? (this.state.scanWhy ? this.state.scanWhy + " " : "Reading photos isn’t switched on yet. ") + "Opening the details so you can type them."
            : "Take or upload a photo with the doctor’s details (visiting card, name board, prescription, anything) and we’ll fill them in for you.",
      rot: busy ? "0deg" : done ? "-2deg" : "-6deg",
      br: busy ? 0.9 : done ? 1.08 : 1,
      brOp: done ? 0 : 1,
      l0: lit >= 1 ? "#432dd7" : "#c6d2ff",
      l1: lit >= 2 ? "#818cf8" : "#e5e7eb",
      l2: lit >= 4 ? "#818cf8" : "#e5e7eb",
      l3: lit >= 6 ? "#818cf8" : "#e5e7eb",
    };
    return (
      <section aria-labelledby="adw-scan-t" className="adw-scan-card" style={S.scanCard}>
        <div aria-hidden="true" style={S.scanStage}>
          <div style={S.scanBox}>
            <div style={{ ...S.scanBrackets, transform: `scale(${v.br})`, opacity: v.brOp }}>
              <i style={S.brTL} />
              <i style={S.brTR} />
              <i style={S.brBL} />
              <i style={S.brBR} />
            </div>
            <div className="adw-scan-float" style={S.floatWrap}>
              <div style={{ ...S.mockCard, transform: `rotate(${v.rot})` }}>
                <div style={S.mockTop}>
                  <span style={S.mockPlus}>+</span>
                  <div style={S.mockLines}>
                    <i style={S.mockName} />
                    <i style={{ ...S.mockLine, width: "48%", background: v.l0 }} />
                  </div>
                </div>
                <i style={{ ...S.mockLine, width: "92%", background: v.l1 }} />
                <i style={{ ...S.mockLine, width: "74%", background: v.l2 }} />
                <i style={{ ...S.mockLine, width: "56%", background: v.l3 }} />
                {idle && <span className="adw-scan-idle" style={S.scanIdle} />}
                {busy && <span className="adw-sweep" style={S.scanSweep} />}
                {done && (
                  <span className="adw-pop" style={S.scanTick}>
                    <Tick size="13" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        <div aria-live="polite" style={S.scanText}>
          <div style={S.scanTitleRow}>
            <h2 id="adw-scan-t" style={S.scanTitle}>{v.titleShort}</h2>
            <span style={S.scanBadge}>
              <span className="adw-scan-dot" style={{ ...S.scanDot, background: v.dot }} />
              {v.badgeShort}
            </span>
          </div>
          <p style={S.scanP}>{v.textShort}</p>
        </div>
        {idle && (
          <div style={S.scanBtns}>
            <button type="button" onClick={() => this.pickPhoto("camera")} className="adw-press" style={S.takeBtn}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#432dd7" strokeWidth="2" aria-hidden="true">
                <path d={CAMERA} strokeLinejoin="round" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
              Take photo
            </button>
            <button type="button" onClick={() => this.pickPhoto("upload")} className="adw-press adw-glass" style={S.uploadBtn}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
                <circle cx="9" cy="10" r="1.8" />
                <path d="m20.5 16-5-5-8 8.5" strokeLinejoin="round" />
              </svg>
              Upload
            </button>
          </div>
        )}
        {busy && (
          <div style={S.scanBusy}>
            <span className="adw-spin" style={S.spinW} />
            Reading the photo…
          </div>
        )}
        {done && (
          <div style={S.scanBtnOne}>
            <button type="button" onClick={() => this.pickPhoto("camera")} className="adw-press adw-glass" style={S.retakeBtn}>
              Retake photo
            </button>
          </div>
        )}
      </section>
    );
  }

  /* ---- step 2: the doctor */

  fieldVals(k) {
    const s = this.state;
    const errs = errorsOf(s.form, s.locs);
    const tr = s.tried || !!s.triedStep[STEP_OF[k]];
    const er = errs[k];
    const show = !!er && (tr || (s.touched[k] && s.form[k] !== ""));
    const ok = !er && String(s.form[k]).trim() !== "";
    const sc = !!s.scanned[k];
    return {
      value: k === "mobile" ? fmtMobile(s.form.mobile) : s.form[k],
      err: er || "",
      showErr: show,
      scanned: sc,
      bd: show ? "#b42318" : sc ? "#dfe3ee" : "#e5e7eb",
      bg: sc ? "#f1f3f8" : "#f9fafb",
      ok: ok ? 1 : 0,
      okS: ok ? 1 : 0.4,
      onBlur: () => this.setState((st) => ({ touched: { ...st.touched, [k]: true } })),
      onChange: (e) => {
        if (this.state.scanned[k]) return;
        this.setField(k, k === "mobile" ? e.target.value.replace(/\D/g, "").slice(0, 10) : e.target.value);
      },
    };
  }

  renderInput(k, { label, placeholder, mobile = false }) {
    const f = this.fieldVals(k);
    return (
      <div style={S.field}>
        <div style={S.labelRow}>
          <label htmlFor={FIELD_IDS[k]} style={S.label}>{label}</label>
          {f.scanned && <CardTag />}
        </div>
        <div style={S.rel}>
          {mobile && <span aria-hidden="true" style={S.prefix}>+91</span>}
          <input
            className="adw-in"
            id={FIELD_IDS[k]}
            ref={this.fieldRefs[k]}
            readOnly={f.scanned}
            value={f.value}
            onChange={f.onChange}
            onBlur={f.onBlur}
            placeholder={placeholder}
            autoComplete="off"
            inputMode={mobile ? "numeric" : undefined}
            style={{ ...S.input, padding: mobile ? "0 40px 0 60px" : "0 40px 0 12px", border: `1px solid ${f.bd}`, background: f.bg }}
          />
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ ...S.okSvg, opacity: f.ok, transform: `scale(${f.okS})` }}>
            <circle cx="12" cy="12" r="10" fill="#0f7b5a" />
            <path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        {f.showErr && <ErrLine text={f.err} />}
      </div>
    );
  }

  renderDoctor(anim) {
    const s = this.state;
    const errs = errorsOf(s.form, s.locs);
    const lit = Object.values(s.scanned).filter(Boolean).length;
    const spErr = (s.tried || !!s.triedStep[2]) && !!errs.spec;
    const spScanned = !!s.scanned.spec;
    const cur = SPECS.find((x) => x[0] === s.form.spec);
    const ct = cur ? tone(cur[0]) : null;
    const specBd = spErr ? "#b42318" : s.specOpen ? "#432dd7" : spScanned ? "#a3b3ff" : "#e5e7eb";
    const specBg = spScanned ? "#f5f6ff" : "#f9fafb";
    return (
      <React.Fragment key="doc">
        {lit > 0 && (
          <div role="status" className={anim} style={S.scanNote}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ flex: "none" }}>
              <rect x="3" y="5" width="18" height="14" rx="2.5" />
              <path d="M7 10h6M7 14h4" strokeLinecap="round" />
            </svg>
            {lit} details filled from the card. Check them, then tap Next.
          </div>
        )}
        <section aria-label="Doctor" className={"adw-sec " + anim} style={S.secDoc}>
          <div style={S.secHead}>
            <div style={S.secHeadTx}>
              <h2 style={S.secH2}>Doctor</h2>
              <span style={S.secSub}>Name, contact and qualification</span>
            </div>
          </div>
          <div style={S.docGrid}>
            {this.renderInput("name", { label: "Doctor name", placeholder: "Dr. full name" })}
            {this.renderInput("mobile", { label: "Mobile", placeholder: "10-digit number", mobile: true })}
            {this.renderInput("degrees", { label: "Degrees", placeholder: "MBBS, MD" })}
          </div>
          {!errs.name && this.renderDupes()}
          <div ref={this.fieldRefs.spec} style={S.specWrap}>
            <div style={S.labelRowC}>
              <span id="adw-spec-l" style={S.label}>Speciality</span>
              {spScanned && <CardTag />}
            </div>
            <div style={S.rel}>
              <button
                type="button"
                id="adw-f-spec"
                disabled={spScanned}
                className="adw-in"
                aria-haspopup="listbox"
                aria-expanded={!!s.specOpen}
                aria-labelledby="adw-spec-l adw-f-spec"
                onClick={this.specToggle}
                onKeyDown={this.specKey}
                style={{ ...S.specBtn, border: `1px solid ${specBd}`, background: specBg }}
              >
                {cur ? (
                  <>
                    <span aria-hidden="true" style={{ ...S.specTile, background: ct.avatarBg, color: ct.fg }}>
                      <Ico d={SPEC_ICON[cur[0]]} />
                    </span>
                    <span style={S.specFull}>{cur[1]}</span>
                    <span style={S.specCode}>{specialityLabel(cur[0])}</span>
                  </>
                ) : (
                  <span style={S.specNone}>Choose speciality</span>
                )}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6a7282" strokeWidth="2.2" aria-hidden="true" style={{ ...S.chev, transform: `rotate(${s.specOpen ? "180deg" : "0deg"})` }}>
                  <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {s.specOpen && s.w >= 768 && (
                <div role="listbox" aria-labelledby="adw-spec-l" className="adw-drop" style={S.drop}>
                  <div aria-hidden="true" style={S.dropHead}>Choose a speciality</div>
                  {this.specOpts().map((o) => (
                    <button
                      key={o.code}
                      type="button"
                      role="option"
                      aria-selected={o.on}
                      onClick={o.pick}
                      onMouseEnter={o.hover}
                      className="adw-opt"
                      style={{ ...S.dropOpt, background: o.bg, animationDelay: o.delay }}
                    >
                      <span aria-hidden="true" style={{ ...S.dropTile, background: o.tileBg, color: o.iconFg }}>
                        <Ico d={o.icon} />
                      </span>
                      <span style={S.optText}>
                        <span style={{ ...S.optName, fontWeight: o.fw, color: o.nameFg }}>{o.full}</span>
                        <span style={{ ...S.optCode, color: o.codeFg }}>{specialityLabel(o.code)}</span>
                      </span>
                      <span aria-hidden="true" style={{ ...S.optChk, opacity: o.chk, transform: `scale(${o.chkS})` }}>
                        <Tick size="12" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {spErr && <ErrLine text={errs.spec} />}
          </div>
        </section>
      </React.Fragment>
    );
  }

  specIdx(st) {
    return Math.max(0, SPECS.findIndex((x) => x[0] === st.form.spec));
  }
  specPick(k) {
    this.setField("spec", k);
    this.setState({ specOpen: false });
  }
  specToggle = () => {
    this.setState((st) => ({ specOpen: !st.specOpen, specHi: this.specIdx(st) }));
  };
  specKey = (e) => {
    const n = SPECS.length;
    const s = this.state;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = e.key === "ArrowDown" ? 1 : -1;
      this.setState((st) => (st.specOpen ? { specHi: ((st.specHi || 0) + d + n) % n } : { specOpen: true, specHi: this.specIdx(st) }));
    } else if ((e.key === "Enter" || e.key === " ") && s.specOpen) {
      e.preventDefault();
      this.specPick(SPECS[s.specHi || 0][0]);
    } else if (e.key === "Tab" && s.specOpen) {
      this.setState({ specOpen: false });
    }
  };
  specOpts() {
    const s = this.state;
    return SPECS.map(([k, full], i) => {
      const on = s.form.spec === k;
      const t = tone(k);
      return {
        code: k,
        full,
        on,
        fw: on ? 600 : 500,
        chk: on ? 1 : 0,
        chkS: on ? 1 : 0.5,
        nameFg: on ? "#432dd7" : "#1d293d",
        codeFg: on ? "#7c6fe6" : "#99a1af",
        tileBg: on ? t.fg : t.avatarBg,
        iconFg: on ? "#fff" : t.fg,
        icon: SPEC_ICON[k],
        delay: i * 22 + "ms",
        sbg: on ? "#f5f6ff" : "transparent",
        ringBd: on ? "#432dd7" : "#d5d9e6",
        ringBg: on ? "#432dd7" : "#fff",
        bg: on ? "#f5f6ff" : i === (s.specHi || 0) ? "#f9fafb" : "transparent",
        pick: () => this.specPick(k),
        hover: () => this.setState({ specHi: i }),
      };
    });
  }

  /* ---- step 3: the practice */

  tile(on, label, sub, path, pick, multi, key) {
    const v = {
      bd: on ? "#432dd7" : "#e5e7eb",
      bg: on ? "#f5f6ff" : "#fff",
      ibg: on ? "#432dd7" : "#f3f4f6",
      ifg: on ? "#fff" : "#6a7282",
      ring: on ? "#432dd7" : "#c5cadb",
      fill: on ? "#432dd7" : "#fff",
      chk: on ? 1 : 0,
      shape: multi ? "6px" : "50%",
    };
    return (
      <button key={key} type="button" aria-pressed={on} onClick={pick} className="adw-tile" style={{ ...S.tile, border: `1.5px solid ${v.bd}`, background: v.bg }}>
        <span style={{ ...S.tileIc, background: v.ibg, color: v.ifg }}>
          <Ico d={path} />
        </span>
        <span style={S.tileTx}>
          <span style={S.tileLbl}>{label}</span>
          <span style={S.tileSub}>{sub}</span>
        </span>
        <span aria-hidden="true" style={{ ...S.tileMark, borderRadius: v.shape, border: `2px solid ${v.ring}`, background: v.fill }}>
          <svg width="11" height="11" viewBox="0 0 24 24" style={{ opacity: v.chk }}>
            <path d={TICK} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
    );
  }

  /* ---- step 3: locations (the clinic drawer, ClinicDrawer) */

  openLoc(i) {
    const s = this.state;
    if (i < 0) {
      this.setState({ locDrawer: { i: -1, initial: null, query: "" } });
      return;
    }
    const d = s.locs[i];
    // A place from the photo is not on the map yet: step 1, its name searched.
    if (!d.ll && !d.pl) this.setState({ locDrawer: { i, initial: null, query: [d.name, d.addr.split(",").slice(-2).join(",")].filter(Boolean).join(" ").trim(), keep: d } });
    else this.setState({ locDrawer: { i, initial: [d], query: "" } });
  }

  locDone = (drafts) => {
    const ld = this.state.locDrawer;
    if (!ld) return;
    this.setState((st) => {
      const add = drafts.map((d) => ({ ...d, fromPhoto: false }));
      if (ld.i < 0) return { locs: [...st.locs, ...add], locDrawer: null };
      const keep = ld.keep || {};
      const one = { ...add[0], opd: add[0].opd || keep.opd || "", att: add[0].att || !!keep.att, out: add[0].out || !!keep.out };
      return { locs: st.locs.map((x, k) => (k === ld.i ? one : x)), locDrawer: null };
    });
  };

  dropLoc(i) {
    this.setState((st) => ({ locs: st.locs.filter((_, k) => k !== i) }));
  }

  renderLocations(anim) {
    const s = this.state;
    const errs = errorsOf(s.form, s.locs);
    const tr = s.tried || !!s.triedStep[3];
    const ld = s.locDrawer;
    const chip = (bg, fg, text, k) => (
      <span key={k} style={{ display: "inline-block", padding: "2px 8px", borderRadius: 6, background: bg, color: fg, fontSize: 11.5, fontWeight: 600, lineHeight: 1.5 }}>
        {text}
      </span>
    );
    return (
      <section key="prac" aria-label="Locations" className={"adw-sec " + anim} style={S.secPrac}>
        <div style={S.secHead}>
          <div style={S.secHeadTx}>
            <h2 style={S.secH2}>Locations</h2>
            <span style={S.secSub}>Every place the doctor sees patients. Add as many as needed.</span>
          </div>
        </div>
        <div ref={this.fieldRefs.locs} style={S.group}>
          {s.locs.map((d, i) => {
            const pinned = !!(d.ll || d.pl);
            const setup = d.kind === "Hospital" ? "Pharmacy attached" : d.att && d.out ? "Attached + outside pharmacy" : d.att ? "Attached pharmacy" : d.out ? "Outside pharmacy" : "";
            return (
              <div key={d.name + i} style={{ border: `1px solid ${pinned ? "#eef0f3" : "#c7d7fe"}`, background: pinned ? "#fff" : "#f8faff", borderRadius: 12, padding: "11px 12px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
                  <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, background: "#eef1f8", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700, color: "#1e2a5a", flex: "none" }}>{i + 1}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <b style={{ fontSize: 14, color: "#1e2a5a" }}>{d.name}</b>
                      {chip("#f2f4f7", "#475467", d.kind, "k")}
                      {d.fromPhoto && !pinned ? chip("#eef4ff", "#3538cd", "From photo", "p") : null}
                    </div>
                    {d.addr ? <div style={{ fontSize: 12, color: "#4a5565", marginTop: 2 }}>{d.addr}</div> : null}
                    <div style={{ fontSize: 11.5, color: "#6a7282", marginTop: 3 }}>{[d.opd ? `${d.opd} patients a day` : "", setup].filter(Boolean).join(" · ")}</div>
                  </div>
                  <button type="button" onClick={() => this.openLoc(i)} aria-label={`Edit ${d.name}`} className="adw-ghost adw-tap" style={{ border: 0, background: "none", color: "#6a7282", cursor: "pointer", fontSize: 15, padding: 4, display: "grid", placeItems: "center" }}>
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => this.dropLoc(i)} aria-label={`Remove ${d.name}`} className="adw-ghost adw-tap" style={{ border: 0, background: "none", color: "#6a7282", cursor: "pointer", fontSize: 14, padding: 4, display: "grid", placeItems: "center" }}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", margin: "8px 0 0 31px" }}>
                  {!pinned ? (
                    <button type="button" onClick={() => this.openLoc(i)} style={{ border: "1px dashed #98a2b3", background: "#fff", borderRadius: 6, padding: "2px 8px", fontSize: 11.5, fontWeight: 600, color: "#1e2a5a", cursor: "pointer" }}>
                      Pin on map · pick pharmacies
                    </button>
                  ) : d.pharmacies.length ? (
                    d.pharmacies.map((p) => chip("#ecf7f1", "#0b6b4b", [p.name, metresText(p.m)].filter(Boolean).join(" · "), p.placeId))
                  ) : (
                    chip("#f2f4f7", "#6a7282", "No pharmacy", "n")
                  )}
                </div>
              </div>
            );
          })}
          <button type="button" onClick={() => this.openLoc(-1)} className="adw-tap" style={{ height: 46, border: "1.5px dashed #98a2b3", borderRadius: 12, background: "#fff", fontSize: 14, fontWeight: 600, color: "#1e2a5a", cursor: "pointer" }}>
            + Add location
          </button>
          {tr && errs.locs && <ErrLine text={errs.locs} />}
        </div>
        <ClinicDrawer
          open={!!ld}
          title={ld && ld.i >= 0 ? `Edit ${s.locs[ld.i]?.name || "location"}` : "Add location"}
          doctorName={drName(s.form.name)}
          initial={ld?.initial ?? null}
          query={ld?.query ?? ""}
          single={!!ld && ld.i >= 0}
          saveLabel={ld && ld.i >= 0 ? "Save location" : "Add location"}
          onClose={() => this.setState({ locDrawer: null })}
          onDone={this.locDone}
        />
      </section>
    );
  }

  renderPractice(anim) {
    const s = this.state;
    const f0 = s.form;
    const errs = errorsOf(f0);
    const tr = s.tried || !!s.triedStep[3];
    const hosp = f0.type === "Hospital";
    const fa = this.fieldVals("address");
    return (
      <section key="prac" aria-label="Practice" className={"adw-sec " + anim} style={S.secPrac}>
        <div style={S.secHead}>
          <div style={S.secHeadTx}>
            <h2 style={S.secH2}>Practice</h2>
            <span style={S.secSub}>Where the doctor sees patients</span>
          </div>
        </div>
        <div style={S.group}>
          <span id="adw-type-l" style={S.label}>Works at a</span>
          <div role="group" aria-labelledby="adw-type-l" className="adw-two" style={S.two}>
            {TYPES.map(([t, sub, p]) => this.tile(f0.type === t, t, sub, p, () => this.upd({ type: t }), false, t))}
          </div>
        </div>
        {this.renderInput("place", { label: f0.type + " name", placeholder: hosp ? "Hospital name" : "Clinic name" })}
        <div style={S.field}>
          <div style={S.labelRow}>
            <label htmlFor={FIELD_IDS.address} style={S.label}>Address</label>
            {fa.scanned && <CardTag />}
          </div>
          <textarea
            className="adw-in"
            id={FIELD_IDS.address}
            ref={this.fieldRefs.address}
            readOnly={fa.scanned}
            value={fa.value}
            onChange={fa.onChange}
            onBlur={fa.onBlur}
            rows={2}
            placeholder="Door no., street, area, city, PIN"
            style={{ ...S.area, border: `1px solid ${fa.bd}`, background: fa.bg }}
          />
          {fa.showErr && <ErrLine text={fa.err} />}
          <div aria-live="polite" style={S.geoRow}>
            {s.geo === "finding" && (
              <span className="adw-fade" style={S.geoFinding}>
                <span className="adw-spin" style={S.geoSpin} />
                Finding on map…
              </span>
            )}
            {s.geo === "found" && (
              <span className="adw-pop" style={S.geoFound}>
                <span style={S.geoPin}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2a8 8 0 0 0-8 8c0 6 8 12 8 12s8-6 8-12a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" />
                  </svg>
                  Pinned: <span>{s.geoPlace}</span>
                </span>
                <a href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(f0.address.trim())} target="_blank" rel="noopener noreferrer" style={S.geoLink}>
                  View map
                </a>
              </span>
            )}
            {s.geo === "missing" && (
              <span className="adw-pop" style={S.amberPill}>Couldn&apos;t find this place. Add the area and city.</span>
            )}
          </div>
        </div>
        <div ref={this.fieldRefs.opd} style={S.group}>
          <div style={S.labelRowB}>
            <span id="adw-opd-l" style={S.label}>Patients a day (OPD)</span>
            <span style={S.hint}>Average</span>
          </div>
          <div role="radiogroup" aria-labelledby="adw-opd-l" style={S.opdGrid}>
            {OPDS.map(([val, words], i) => {
              const on = f0.opd === val;
              return (
                <button
                  key={val}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={words + " patients a day"}
                  onClick={() => this.setField("opd", val)}
                  className="adw-tile"
                  style={{
                    ...S.opdTile,
                    border: `1.5px solid ${on ? "#432dd7" : "#e5e7eb"}`,
                    background: on ? "#432dd7" : "#fff",
                    color: on ? "#fff" : "#1e2a5a",
                    boxShadow: on ? "0 10px 20px -10px rgba(67,45,215,.85)" : "0 1px 2px rgba(16,24,40,.05)",
                  }}
                >
                  <span style={S.opdNum}>{val}</span>
                  <span aria-hidden="true" style={S.opdBars}>
                    {[4, 5.5, 7, 8.5, 10, 12].map((hh, j) => (
                      <i
                        key={j}
                        style={{
                          ...S.opdBar,
                          height: hh + "px",
                          background: j <= i ? (on ? "#fff" : "#a3b3ff") : on ? "rgba(255,255,255,.3)" : "#eceef4",
                        }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          {tr && errs.opd && <ErrLine text={errs.opd} />}
        </div>
        <div ref={this.fieldRefs.pharmacy} style={S.group}>
          <div style={S.labelRowB}>
            <span id="adw-ph-l" style={S.label}>Pharmacy</span>
            <span style={S.hint}>{hosp ? "" : "Pick one or both"}</span>
          </div>
          {!hosp && (
            <div role="group" aria-labelledby="adw-ph-l" className="adw-two" style={S.two}>
              {PHARM.map(([k, l, sub, p]) => this.tile(!!f0[k], l, sub, p, () => this.upd({ [k]: !this.state.form[k] }), true, k))}
            </div>
          )}
          {hosp && (
            <div className="adw-fade" style={S.hospNote}>Pharmacy is attached at the hospital</div>
          )}
          {tr && errs.pharmacy && <ErrLine text={errs.pharmacy} />}
        </div>
      </section>
    );
  }

  /* ---- step 4: review */

  renderReview(anim) {
    const s = this.state;
    const f0 = s.form;
    const hosp = f0.type === "Hospital";
    const cs = SPECS.find((x) => x[0] === f0.spec);
    const tn = tone(f0.spec);
    const nm = drName(f0.name);
    const row = (k, v, ic) => ({ k, v: v || "Not added", ic });
    const doc = [
      row("Mobile", f0.mobile ? "+91 " + fmtMobile(f0.mobile) : "", RV_ICON.mobile),
      row("Degrees", f0.degrees.trim(), RV_ICON.degrees),
      row("Speciality", cs ? cs[1] : "", SPEC_ICON[f0.spec] || SPEC_ICON.CP),
    ];
    const prac = s.locs.map((d, i) =>
      row(
        `${i + 1} · ${d.kind}`,
        [
          d.name,
          d.addr,
          [d.opd ? `${d.opd === "50+" ? "More than 50" : d.opd} patients a day` : "", d.kind === "Hospital" ? "pharmacy attached" : d.att && d.out ? "attached + outside pharmacy" : d.att ? "attached pharmacy" : d.out ? "outside pharmacy" : ""].filter(Boolean).join(" · "),
          d.pharmacies.length ? "Pharmacies: " + d.pharmacies.map((p) => [p.name, metresText(p.m)].filter(Boolean).join(" ")).join(", ") : "No pharmacy picked",
        ]
          .filter(Boolean)
          .join("\n"),
        TYPES.find((t) => t[0] === d.kind)?.[2] || RV_ICON.address,
      ),
    );
    const rows = (list) =>
      list.map((r) => (
        <div key={r.k} style={S.rvRow}>
          <span aria-hidden="true" style={S.rvIc}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d={r.ic} />
            </svg>
          </span>
          <div style={S.rvTx}>
            <span style={S.rvK}>{r.k}</span>
            <span style={S.rvV}>{r.v}</span>
          </div>
        </div>
      ));
    return (
      <React.Fragment key="rv">
        <div className={anim} style={S.rvWrap}>
          {this.renderDupes()}
          <section aria-label="New doctor" style={S.rvTop}>
            <span aria-hidden="true" style={{ ...S.rvAv, background: tn.avatarBg, color: tn.fg }}>{initialsFor(nm)}</span>
            <div style={S.rvTopTx}>
              <h2 style={S.rvName}>{nm}</h2>
              <div style={S.rvPills}>
                <span style={{ ...S.rvPill, background: tn.chipBg, color: tn.fg }}>{cs ? cs[1] : "No speciality"}</span>
                <span style={{ ...S.rvPill, background: "#f3f4f6", color: "#4a5565" }}>{f0.type}</span>
              </div>
            </div>
          </section>
          <section aria-labelledby="adw-rv-doc" style={S.rvSec}>
            <div style={S.rvSecHead}>
              <h2 id="adw-rv-doc" style={S.rvH2}>Doctor</h2>
            </div>
            <div>{rows(doc)}</div>
          </section>
          <section aria-labelledby="adw-rv-prac" style={S.rvSec}>
            <div style={S.rvSecHead}>
              <h2 id="adw-rv-prac" style={S.rvH2}>Locations · {s.locs.length}</h2>
              <button type="button" onClick={() => this.goStep(3, -1)} aria-label="Edit locations" className="adw-ghost adw-tap" style={S.rvEdit}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                </svg>
                Edit
              </button>
            </div>
            <div>{rows(prac)}</div>
          </section>
        </div>
        {this.renderNotes(anim)}
      </React.Fragment>
    );
  }

  renderNotes(anim) {
    const s = this.state;
    const f0 = s.form;
    const addTag = () => {
      const t = this.state.form.newTag.trim();
      if (t) this.setState((st) => ({ form: { ...st.form, tags: st.form.tags.includes(t) ? st.form.tags : st.form.tags.concat([t]), newTag: "" } }));
    };
    return (
      <section aria-label="Tags and remark" className={"adw-sec " + anim}>
        <button type="button" onClick={() => this.setState((st) => ({ notesOpen: !st.notesOpen }))} aria-expanded={!!s.notesOpen} className="adw-row" style={S.notesBtn}>
          <span style={S.notesTx}>
            <span style={S.notesH}>Tags and remark</span>
            <span style={S.notesSub}>Optional notes for the next visit</span>
          </span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6a7282" strokeWidth="2.2" aria-hidden="true" style={{ ...S.notesChev, transform: `rotate(${s.notesOpen ? "180deg" : "0deg"})` }}>
            <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {s.notesOpen && (
          <div className="adw-fade" style={S.notesBody}>
            <div style={S.group}>
              <span style={S.label}>Patient tags</span>
              <div style={S.tagRow}>
                <input
                  className="adw-in"
                  aria-label="New tag"
                  value={f0.newTag}
                  onChange={(e) => this.upd({ newTag: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Type a tag and press Enter"
                  style={S.tagIn}
                />
                <button type="button" onClick={addTag} className="adw-ghost" style={S.tagAdd}>Add</button>
              </div>
              <div style={S.chipRow}>
                {f0.tags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => this.setState((st) => ({ form: { ...st.form, tags: st.form.tags.filter((x) => x !== t) } }))}
                    aria-label={"Remove tag " + t}
                    className="adw-pop"
                    style={S.tagChip}
                  >
                    <span>{t}</span> <X size={12} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
            <div style={S.group}>
              <label htmlFor="adw-f-remark" style={S.label}>Remark</label>
              <textarea
                className="adw-in"
                id="adw-f-remark"
                value={f0.remark}
                onChange={(e) => this.upd({ remark: e.target.value })}
                rows={3}
                placeholder="Anything the next visit should know"
                style={S.remark}
              />
              <div style={S.chipRow}>
                {QUICK.map((x) => (
                  <button
                    key={x}
                    type="button"
                    onClick={() => this.setState((st) => ({ form: { ...st.form, remark: (st.form.remark.trim() + " " + x + ".").trim() } }))}
                    className="adw-dash"
                    style={S.quick}
                  >
                    + {x}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  /* ---- the bar */

  /** The ERP duplicate check's result: checking, none, a warning or a block. */
  renderDupes() {
    const s = this.state;
    const d = s.dupes;
    if (!d) return null;
    if (d.status === "busy" && !d.list.length) {
      return (
        <div aria-live="polite" style={DU.line}>
          <span className="adw-spin" style={DU.spin} />
          Checking ERP for the same doctor…
        </div>
      );
    }
    if (d.status === "error") return <div style={{ ...DU.line, color: "#6b7280" }}>{"Couldn't check ERP for the same doctor. It will check again when you add."}</div>;
    if (d.status === "nohq") return <div style={{ ...DU.line, color: "#6b7280" }}>{"No HQ found for you, so ERP wasn't checked for the same doctor."}</div>;
    if (!d.list.length) {
      return (
        <div aria-live="polite" style={{ ...DU.line, color: "#0f7b5a" }}>
          <span style={S.dupDot} />
          No matching doctor in ERP for your HQs
        </div>
      );
    }
    const block = d.top >= BLOCK_AT;
    const whyErr = !block && s.tried && s.dupWhy.trim().length < 5;
    return (
      <div ref={this.fieldRefs.dupes} role="alert" style={{ ...DU.box, ...(block ? DU.boxBlock : DU.boxWarn) }}>
        <div style={DU.head}>
          <span style={{ ...DU.title, color: block ? "#b42318" : "#92400e" }}>{block ? "Already in ERP" : "Similar doctor in ERP"}</span>
          {d.status === "busy" && <span className="adw-spin" style={DU.spin} />}
        </div>
        <div style={DU.sub}>
          {block ? "This doctor is already added. The same doctor can't be sent again." : "Check these doctors. If yours is different, say why below."}
        </div>
        <div style={DU.list}>
          {d.list.slice(0, 3).map((x) => (
            <div key={x.code} style={DU.row}>
              <div style={DU.rowTx}>
                <div style={DU.nm}>
                  {x.name} <span style={DU.code}>{x.code}</span>
                </div>
                <div style={DU.meta}>
                  {[specialityLabel(x.spec) || x.spec, x.hq, x.noPlace ? "no location in ERP" : x.metres != null ? metresText(x.metres) + " away" : ""].filter(Boolean).join(" · ")}
                </div>
              </div>
              <span style={{ ...DU.pct, ...(x.pct >= BLOCK_AT ? DU.pctBlock : DU.pctWarn) }}>{x.pct}%</span>
            </div>
          ))}
        </div>
        {!block && (
          <label style={DU.whyWrap}>
            <span style={DU.whyL}>Why is this a different doctor?</span>
            <textarea
              rows={2}
              value={s.dupWhy}
              onChange={(e) => this.setState({ dupWhy: e.target.value })}
              placeholder="e.g. Same hospital, different doctor"
              style={{ ...DU.why, borderColor: whyErr ? "#b42318" : "#e5e7eb" }}
            />
            {whyErr && <span style={DU.whyErr}>Add a reason to send this doctor.</span>}
          </label>
        )}
      </div>
    );
  }

  renderBar() {
    const s = this.state;
    const stp = s.step || 1;
    const blocked = stp === 4 && s.dupes?.status === "ready" && s.dupes.top >= BLOCK_AT;
    // Step 1 shows this bar only once the card is read (the design's barShow),
    // or a read failed (Save to ERP on), so Back to step 1 can go on again.
    const label = stp === 1
      ? "Next: Doctor"
      : s.ret === 4 ? "Back to review" : stp === 2 ? "Next: Practice" : "Next: Review";
    const isAdd = stp === 4;
    return (
      <div className="adw-bar" style={S.bar}>
        <div className={"adw-bar-row" + (stp === 1 ? " adw-bar-one" : "")} style={S.barRow}>
          {stp > 1 && (
            <button type="button" onClick={this.wzBack} className="adw-ghost" style={S.barBack}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Back
            </button>
          )}
          <button
            type="button"
            onClick={this.wzNext}
            aria-busy={s.saving || undefined}
            className="adw-press adw-primary"
            style={{
              ...S.barNext,
              background: blocked ? "#9ca3af" : "#432dd7",
              color: "#fff",
              boxShadow: blocked ? "none" : "0 8px 18px -10px rgba(67,45,215,.8)",
            }}
          >
            {s.saving ? (
              <>
                <span className="adw-spin" style={S.spinBar} />
                Adding…
              </>
            ) : isAdd ? (
              <>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
                {blocked ? "Already in ERP" : "Add doctor"}
              </>
            ) : (
              <>
                {label}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  /* ---- done */

  renderDone() {
    const s = this.state;
    const demo = s.doneDemo;
    return (
      <div style={S.doneWrap}>
        <div role="status" className="adw-rise" style={S.doneCard}>
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="adw-pop">
            <circle cx="32" cy="32" r="32" fill="#e6f5ef" />
            <path className="adw-draw" d="M21 33l8 8 14-16" fill="none" stroke="#0f7b5a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {demo && <span style={S.amberPill}>Demo – not saved</span>}
          <h1 id="adw-title" style={S.doneH1}>
            {demo ? s.doneName + " is in your list" : s.doneName + " is sent for approval"}
          </h1>
          <p style={S.doneP}>
            {demo
              ? "It goes to your ABM for approval when you submit from the doctor list."
              : "Your ABM approves it, then the doctor joins your list." + (s.doneId ? " Request " + s.doneId + "." : "")}
          </p>
          <div style={S.doneBtns}>
            <button type="button" onClick={() => this.props.onClose?.()} className="adw-press adw-primary" style={S.doneMain}>
              Back to doctor list
            </button>
            <button type="button" onClick={this.again} className="adw-ghost" style={S.doneAgain}>
              Add another
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---- overlays */

  renderSpecSheet() {
    const s = this.state;
    if (!(s.view === "form" && s.specOpen && s.w < 768)) return null;
    const close = () => this.setState({ specOpen: false });
    return (
      <div ref={this.specSheetRef}>
        <div onClick={close} className="adw-fade" aria-hidden="true" style={S.shade} />
        <div role="dialog" aria-modal="true" aria-labelledby="adw-sps-t" className="adw-sheet" style={S.sheet}>
          <div aria-hidden="true" style={S.handleRow}>
            <span style={S.handle} />
          </div>
          <div style={S.sheetHead}>
            <h2 id="adw-sps-t" style={S.sheetH2}>Choose speciality</h2>
            <button type="button" onClick={close} aria-label="Close" className="adw-press" style={S.sheetX}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div role="listbox" aria-labelledby="adw-sps-t" className="adw-sheet-list" style={S.sheetList}>
            {this.specOpts().map((o) => (
              <button
                key={o.code}
                type="button"
                role="option"
                aria-selected={o.on}
                onClick={o.pick}
                className="adw-opt"
                style={{ ...S.sheetOpt, background: o.sbg, animationDelay: o.delay }}
              >
                <span aria-hidden="true" style={{ ...S.sheetTile, background: o.tileBg, color: o.iconFg }}>
                  <Ico d={o.icon} />
                </span>
                <span style={S.sheetTx}>
                  <span style={{ ...S.sheetName, fontWeight: o.fw, color: o.nameFg }}>{o.full}</span>
                  <span style={{ ...S.optCode, color: o.codeFg }}>{specialityLabel(o.code)}</span>
                </span>
                <span aria-hidden="true" style={{ ...S.sheetRing, border: `2px solid ${o.ringBd}`, background: o.ringBg }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" style={{ opacity: o.chk }}>
                    <path d={TICK} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  renderConfirm() {
    if (!this.state.confirm) return null;
    const keep = () => this.setState({ confirm: false });
    return (
      <div onClick={keep} className="adw-fade" style={S.dlgShade}>
        <div role="alertdialog" aria-modal="true" aria-labelledby="adw-dlg-t" onClick={(e) => e.stopPropagation()} className="adw-rise" style={S.dlg}>
          <h2 id="adw-dlg-t" style={S.dlgH2}>Discard this doctor?</h2>
          <p style={S.dlgP}>The details you entered will be lost.</p>
          <div style={S.dlgBtns}>
            <button type="button" ref={this.keepRef} onClick={keep} className="adw-ghost" style={S.dlgKeep}>Keep editing</button>
            <button type="button" onClick={this.discard} style={S.dlgDiscard}>Discard</button>
          </div>
        </div>
      </div>
    );
  }

  renderToast() {
    const t = this.state.toast;
    if (!t) return null;
    return (
      <div role={t.error ? "alert" : "status"} className="adw-toast" style={S.toast}>
        {t.error ? (
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
            <circle cx="12" cy="12" r="10" fill="#f87171" />
            <path d="M12 7v6M12 16.5v.5" fill="none" stroke="#1e2a5a" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
            <circle cx="12" cy="12" r="10" fill="#34d399" />
            <path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#1e2a5a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {t.text}
      </div>
    );
  }
}

/* ---------------------------------------------------------------- export */

/**
 * The wizard, in a portal on <body> so it covers the whole page. Closing
 * (open=false) unmounts it, so every opening starts on a fresh form.
 */
export default function AddDoctorWizard({ open = false, onClose, saveToErp = false, erpUrl, authToken, onSaved }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!open || !mounted || typeof document === "undefined") return null;
  return createPortal(
    <>
      {/* Desktop only (ADW_CSS): dims the page behind the popup. */}
      <div className="adw-backdrop" aria-hidden="true" />
      <Wizard onClose={onClose} saveToErp={!!saveToErp} erpUrl={erpUrl} authToken={authToken} onSaved={onSaved} />
    </>,
    document.body,
  );
}
