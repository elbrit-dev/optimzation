/* UAT marker for Elbrit One (app-uat.elbrit.org only; nothing on the live app).

   Same look and intro as the ERP UAT ribbon (erp-core, uat_ribbon.js):
     laptop and monitor   a lavender ribbon left of Impersonate, as tall as the
                          header and never lower, so it never covers a page's
                          own buttons (checked on Planner, Doctor and Report)
     phone                a small sideways ribbon in the top bar, just left of
                          Impersonate, its point facing Impersonate
     every tab            "UAT · <page>" in the browser tab title
   It is a marker only: it never takes a click.

   Intro: the ribbon opens as a night sky with twinkling stars, then a "sunrise"
   turns it lavender (about 3 s). On a phone a sparkle appears beside Impersonate,
   the ribbon unrolls from there toward the logo as a night sky, turns lavender and
   gets one soft shine (about 3.4 s).
   It waits until the Elbrit loading screen has gone and the header is on screen,
   so people see the whole effect. It plays once per browser
   tab, and again after 2+ hours away; other times the ribbon just drops in softly.
   Nothing moves when the device asks for reduced motion.

   Hooks it looks for (added in AppShell.jsx and Navigation.jsx):
     [data-uat-header]   the top header bar
     [data-uat-actions]  the Impersonate + avatar group at its right

   Test on localhost: in the browser console run
     localStorage.setItem('elb_uat_preview', '1')
   then reload. elbUat.replay() plays the intro again.
   localStorage.removeItem('elb_uat_preview') turns it off. */

import { useEffect } from 'react';
import { useRouter } from 'next/router';

const CONFIG = {
  hosts: ['app-uat.elbrit.org'],
  previewKey: 'elb_uat_preview',
  titlePrefix: 'UAT · ',
  replayAfterMs: 2 * 60 * 60 * 1000,
  phoneMax: 768, // same as lib/useIsMobile.js
  gapBelowHeader: 6, // the ribbon ends this many px above the bottom of the header
  gapFromActions: 28, // space between the ribbon and the Impersonate + avatar group
  noHeaderHeight: 64, // pages without the app header (sign-in): ribbon height
  minHeight: 56,
  maxHeight: 108,
  tallFrom: 78, // a taller header (monitors) gets a slightly larger badge and word
  // phone ribbon: normal size, and a shorter "UAT"-only size when the top bar is narrow
  side: { w: 72, h: 26, gap: 10 },
  sideSmall: { w: 52, h: 24, gap: 8 },
  sideRoom: 10, // smallest space kept between the logo and the phone ribbon
};

export function isUatSite() {
  if (typeof window === 'undefined') return false;
  if (CONFIG.hosts.indexOf(window.location.hostname) !== -1) return true;
  try {
    return window.localStorage.getItem(CONFIG.previewKey) === '1';
  } catch (e) {
    return false;
  }
}

const CSS = `
:root{--elb-uat-50:#f5f3ff;--elb-uat-100:#ede9fe;--elb-uat-300:#c4b5fd;--elb-uat-400:#a78bfa;--elb-uat-500:#8b5cf6;
--elb-uat-600:#7c3aed;--elb-uat-700:#6d28d9;--elb-uat-ink:#1e0b4b;--elb-uat-rgb:139,92,246;--elb-uat-ease:cubic-bezier(.22,1,.36,1)}
.elb-uat-wrap,.elb-uat-wrap *{box-sizing:border-box}
.elb-uat-wrap{position:fixed;top:0;right:24px;width:44px;height:var(--elb-uat-h,72px);z-index:900;pointer-events:none;
font-family:Inter,"Work Sans",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.elb-uat-wrap[hidden]{display:none!important}
.elb-uat-wrap.is-waiting{visibility:hidden}
.elb-uat-wrap.is-enter .elb-uat-hang{animation:elbUatDrop 360ms both var(--elb-uat-ease)}
.elb-uat-ribbon{display:block;position:relative;width:100%;height:100%;
filter:drop-shadow(0 8px 12px rgba(var(--elb-uat-rgb),.32)) drop-shadow(0 1px 2px rgba(15,23,42,.16))}
.elb-uat-hang{position:absolute;inset:0}
.elb-uat-fold{position:absolute;left:-7px;top:0;width:7px;height:7px;background:var(--elb-uat-700);clip-path:polygon(100% 0,100% 100%,0 100%)}
.elb-uat-shape{clip-path:polygon(0 0,100% 0,100% 100%,50% 88%,0 100%)}
.elb-uat-edge{position:absolute;inset:0;background:var(--elb-uat-600);opacity:.6}
.elb-uat-body{position:absolute;top:0;left:1px;right:1px;bottom:1.5px;overflow:hidden;
background:linear-gradient(180deg,var(--elb-uat-50) 0%,var(--elb-uat-100) 64%,var(--elb-uat-300) 100%)}
.elb-uat-weave{position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(124,58,237,.1) 0 1px,transparent 1px 5px);
-webkit-mask-image:linear-gradient(90deg,#000 0 7px,transparent 7px calc(100% - 7px),#000 calc(100% - 7px)),linear-gradient(180deg,transparent 0 70%,#000 82%);
mask-image:linear-gradient(90deg,#000 0 7px,transparent 7px calc(100% - 7px),#000 calc(100% - 7px)),linear-gradient(180deg,transparent 0 70%,#000 82%);
-webkit-mask-composite:source-over;mask-composite:add}
.elb-uat-sheen{position:absolute;inset:0;opacity:.7;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.65) 46%,transparent 60%);
-webkit-mask-image:linear-gradient(180deg,transparent 0 74%,#000 86%);mask-image:linear-gradient(180deg,transparent 0 74%,#000 86%)}
.elb-uat-sidelight{position:absolute;top:0;bottom:0;left:0;width:2px;background:rgba(255,255,255,.7)}
.elb-uat-cap{display:block;position:relative;z-index:2;height:10px;background:linear-gradient(180deg,var(--elb-uat-400),var(--elb-uat-500));
box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(46,16,101,.18)}
.elb-uat-cap::after{content:"";position:absolute;left:5px;right:5px;top:4.5px;border-top:1px dashed rgba(255,255,255,.55)}
.elb-uat-stitch{position:absolute;z-index:2;top:14px;bottom:5px;border-left:1.2px dashed rgba(124,58,237,.42)}
.elb-uat-stitch.is-l{left:4px}.elb-uat-stitch.is-r{right:4px}
.elb-uat-content{position:absolute;left:0;right:0;top:15px;display:flex;flex-direction:column;align-items:center}
.elb-uat-badge{width:22px;height:22px;border-radius:50%;background:#fff;border:1.4px solid var(--elb-uat-600);display:grid;place-items:center;
box-shadow:0 1px 4px rgba(var(--elb-uat-rgb),.3)}
.elb-uat-badge svg{display:block;width:11px;height:11px}
.elb-uat-word{margin-top:5px;padding-left:.5px;font-size:14px;font-weight:900;letter-spacing:.02em;line-height:1;color:var(--elb-uat-ink)}

/* a taller header (monitors): slightly larger cap, badge and word */
.is-tall .elb-uat-cap{height:12px}.is-tall .elb-uat-cap::after{top:5.5px}
.is-tall .elb-uat-content{top:18px}
.is-tall .elb-uat-badge{width:24px;height:24px}.is-tall .elb-uat-badge svg{width:12px;height:12px}
.is-tall .elb-uat-word{margin-top:7px;font-size:15px}

/* intro: opens top to bottom as a night sky, then a "sunrise" turns it lavender */
.elb-uat-night{position:absolute;inset:0;z-index:1;pointer-events:none;
background:radial-gradient(120% 60% at 50% 105%,rgba(124,58,237,.55) 0%,transparent 70%),linear-gradient(180deg,#0c1532 0%,#142147 45%,#231a63 100%);
--elb-uat-nh:calc(var(--elb-uat-h,72px) + 24px);
-webkit-mask-image:linear-gradient(180deg,#000 0,#000 calc(var(--elb-uat-nh) - 25px),transparent var(--elb-uat-nh));
mask-image:linear-gradient(180deg,#000 0,#000 calc(var(--elb-uat-nh) - 25px),transparent var(--elb-uat-nh));
-webkit-mask-size:100% var(--elb-uat-nh);mask-size:100% var(--elb-uat-nh);-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;
-webkit-mask-position:0 0;mask-position:0 0}
.elb-uat-night .elb-uat-word{color:#fff}
.elb-uat-star{position:absolute;opacity:0;filter:drop-shadow(0 0 1px rgba(255,255,255,.95)) drop-shadow(0 0 3.5px rgba(165,180,252,.75))}
.elb-uat-star svg{display:block;width:100%;height:100%;overflow:visible}
.elb-uat-dot{position:absolute;border-radius:50%;background:#fff;opacity:.2;box-shadow:0 0 3px rgba(255,255,255,.85)}
.elb-uat-wrap.is-intro .elb-uat-hang{animation:elbUatCapIn 220ms 100ms both var(--elb-uat-ease)}
.elb-uat-wrap.is-intro .elb-uat-shape{animation:elbUatOpen 820ms 320ms both cubic-bezier(.33,1,.68,1)}
.elb-uat-wrap.is-intro .elb-uat-night{animation:elbUatSunrise 900ms 2150ms both cubic-bezier(.45,0,.55,1)}
.elb-uat-wrap.is-intro .elb-uat-star{animation:elbUatStar 1300ms both ease-in-out}
.elb-uat-wrap.is-intro .elb-uat-dot{animation:elbUatDot 1100ms both ease-in-out 4 alternate}
@keyframes elbUatCapIn{from{transform:translateY(-17px)}to{transform:translateY(0)}}
@keyframes elbUatDrop{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:translateY(0)}}
@keyframes elbUatOpen{from{clip-path:polygon(0 0,100% 0,100% 14%,50% 14%,0 14%)}to{clip-path:polygon(0 0,100% 0,100% 100%,50% 88%,0 100%)}}
@keyframes elbUatSunrise{from{-webkit-mask-position:0 0;mask-position:0 0}
to{-webkit-mask-position:0 calc(var(--elb-uat-nh) * -1);mask-position:0 calc(var(--elb-uat-nh) * -1)}}
@keyframes elbUatStar{0%{opacity:0;transform:scale(.2) rotate(-15deg)}30%{opacity:1;transform:scale(1.08) rotate(0)}
55%{opacity:.45;transform:scale(.7) rotate(6deg)}80%{opacity:1;transform:scale(1) rotate(0)}100%{opacity:.85;transform:scale(.92) rotate(0)}}
@keyframes elbUatDot{from{opacity:.2}to{opacity:.95}}

/* phone: small sideways ribbon in the top bar, point facing Impersonate */
.elb-uat-side,.elb-uat-side *{box-sizing:border-box}
.elb-uat-side{position:fixed;left:0;top:0;width:72px;height:26px;z-index:900;pointer-events:none;
font-family:Inter,"Work Sans",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;
filter:drop-shadow(0 4px 7px rgba(var(--elb-uat-rgb),.30)) drop-shadow(0 1px 1.5px rgba(15,23,42,.16))}
.elb-uat-side[hidden]{display:none!important}
.elb-uat-side.is-waiting{visibility:hidden}
.elb-uat-side.is-enter{animation:elbUatSIn 380ms both var(--elb-uat-ease)}
.elb-uat-side.is-small{width:52px;height:24px}
.elb-uat-s-fold{position:absolute;left:0;bottom:-5px;width:6px;height:5px;background:#5b21b6;clip-path:polygon(0 0,100% 0,100% 100%);transform-origin:top}
.elb-uat-s-shape{clip-path:polygon(0 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,0 100%)}
.elb-uat-s-edge{position:absolute;inset:0;background:var(--elb-uat-600);opacity:.6}
.elb-uat-s-body{position:absolute;top:1px;bottom:1px;left:0;right:1.5px;overflow:hidden;background:linear-gradient(90deg,var(--elb-uat-50) 0%,var(--elb-uat-100) 62%,var(--elb-uat-300) 100%)}
.elb-uat-s-weave{position:absolute;inset:0;background:repeating-linear-gradient(45deg,rgba(124,58,237,.12) 0 1px,transparent 1px 5px);
-webkit-mask-image:linear-gradient(90deg,transparent 0 76%,#000 90%);mask-image:linear-gradient(90deg,transparent 0 76%,#000 90%)}
.elb-uat-s-sheen{position:absolute;inset:0;opacity:.7;background:linear-gradient(170deg,transparent 30%,rgba(255,255,255,.6) 48%,transparent 62%);
-webkit-mask-image:linear-gradient(90deg,transparent 0 72%,#000 86%);mask-image:linear-gradient(90deg,transparent 0 72%,#000 86%)}
.elb-uat-s-top{position:absolute;left:0;right:0;top:0;height:1.5px;background:rgba(255,255,255,.75)}
.elb-uat-s-cap{position:absolute;left:0;top:0;bottom:0;width:9px;z-index:2;background:linear-gradient(90deg,var(--elb-uat-400),var(--elb-uat-500));
box-shadow:inset 1px 0 0 rgba(255,255,255,.35),inset -1px 0 0 rgba(46,16,101,.18)}
.elb-uat-s-cap::after{content:"";position:absolute;top:4px;bottom:4px;left:4px;border-left:1px dashed rgba(255,255,255,.6)}
.elb-uat-s-stitch{position:absolute;z-index:2;left:12px;right:13px;height:0;border-top:1.1px dashed rgba(124,58,237,.42)}
.elb-uat-s-stitch.is-t{top:3px}.elb-uat-s-stitch.is-b{bottom:3px}
.elb-uat-s-content{position:absolute;top:0;bottom:0;left:9px;right:10px;display:flex;align-items:center;justify-content:center;gap:4px}
.elb-uat-s-badge{flex:none;width:16px;height:16px;border-radius:50%;background:#fff;border:1.3px solid var(--elb-uat-600);display:grid;place-items:center;box-shadow:0 1px 3px rgba(var(--elb-uat-rgb),.3)}
.elb-uat-s-badge svg{display:block;width:9px;height:9px}
.elb-uat-s-word{font-size:12.5px;font-weight:900;letter-spacing:.03em;line-height:1;color:var(--elb-uat-ink);padding-top:.5px}
.is-small .elb-uat-s-badge{display:none}
.is-small .elb-uat-s-word{font-size:12px}
/* opening effect: sparkle beside Impersonate, unroll toward the logo, night sky, lavender, one shine */
.elb-uat-s-night,.elb-uat-s-gleam,.elb-uat-s-spark,.elb-uat-s-ring{display:none}
.elb-uat-side.is-intro .elb-uat-s-night{display:block;position:absolute;inset:0;z-index:1;
background:radial-gradient(70% 140% at 105% 50%,rgba(124,58,237,.6) 0%,transparent 70%),linear-gradient(90deg,#0c1532 0%,#142147 45%,#231a63 100%);
-webkit-mask-image:linear-gradient(90deg,#000 0 50%,transparent 58% 100%);mask-image:linear-gradient(90deg,#000 0 50%,transparent 58% 100%);
-webkit-mask-size:200% 100%;mask-size:200% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;
animation:elbUatSRise 900ms 1900ms both cubic-bezier(.45,0,.55,1)}
.elb-uat-s-night .elb-uat-s-word{color:#fff}
.elb-uat-s-night .elb-uat-star{animation:elbUatStar 1300ms both ease-in-out;filter:drop-shadow(0 0 1px rgba(255,255,255,.95)) drop-shadow(0 0 3px rgba(165,180,252,.8))}
.elb-uat-s-night .elb-uat-dot{animation:elbUatDot 1000ms both ease-in-out 4 alternate}
.elb-uat-side.is-intro .elb-uat-s-edge,.elb-uat-side.is-intro .elb-uat-s-body{animation:elbUatSOpen 820ms 220ms both cubic-bezier(.33,1,.68,1)}
.elb-uat-side.is-intro .elb-uat-s-fold{animation:elbUatSFold 240ms 1000ms both cubic-bezier(.34,1.56,.64,1)}
.elb-uat-side.is-intro .elb-uat-s-gleam{display:block;position:absolute;inset:0;z-index:3;opacity:0;
background:linear-gradient(105deg,transparent 38%,rgba(255,255,255,.8) 50%,transparent 62%);background-size:260% 100%;background-repeat:no-repeat;
animation:elbUatSGleam 650ms 2780ms both ease-in-out}
.elb-uat-side.is-intro .elb-uat-s-spark{display:block;position:absolute;left:100%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;z-index:4;opacity:0;
filter:drop-shadow(0 0 2px #fff) drop-shadow(0 0 6px rgba(167,139,250,.95));animation:elbUatSSpark 900ms both cubic-bezier(.22,1,.36,1)}
.elb-uat-side.is-intro .elb-uat-s-spark svg{display:block;width:100%;height:100%;overflow:visible}
.elb-uat-side.is-intro .elb-uat-s-ring{display:block;position:absolute;left:100%;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;
border:1.5px solid rgba(167,139,250,.95);box-shadow:0 0 8px rgba(var(--elb-uat-rgb),.6);opacity:0;animation:elbUatSRing 700ms 80ms both ease-out}
@keyframes elbUatSSpark{0%{opacity:0;transform:scale(.2) rotate(-45deg)}30%{opacity:1;transform:scale(1.3) rotate(0)}62%{opacity:1;transform:scale(1) rotate(18deg)}100%{opacity:0;transform:translateX(-5px) scale(.35) rotate(45deg)}}
@keyframes elbUatSRing{0%{opacity:.95;transform:scale(.2)}100%{opacity:0;transform:scale(1.25)}}
@keyframes elbUatSOpen{
0%{clip-path:polygon(100% 50%,100% 50%,100% 50%,100% 50%,100% 50%)}
18%{clip-path:polygon(calc(100% - 10px) 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,calc(100% - 10px) 100%)}
100%{clip-path:polygon(0 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,0 100%)}}
@keyframes elbUatSIn{from{opacity:0;transform:translateX(6px)}to{opacity:1;transform:none}}
@keyframes elbUatSFold{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes elbUatSRise{from{-webkit-mask-position:0 0;mask-position:0 0}to{-webkit-mask-position:100% 0;mask-position:100% 0}}
@keyframes elbUatSGleam{0%{opacity:1;background-position:115% 0}85%{opacity:1}100%{opacity:0;background-position:-15% 0}}

@media (prefers-reduced-motion:reduce){.elb-uat-wrap *,.elb-uat-side *{animation:none!important;transition:none!important}.elb-uat-night,.elb-uat-s-night,.elb-uat-s-spark,.elb-uat-s-ring,.elb-uat-s-gleam{display:none!important}}
@media print{.elb-uat-wrap,.elb-uat-side{display:none!important}}
`;

const FLASK =
  '<path d="M9 3h6"/><path d="M10 3v6.5L4.6 18.2A2 2 0 0 0 6.3 21h11.4a2 2 0 0 0 1.7-2.8L14 9.5V3"/><path d="M7.5 15h9"/>';
const CONTENT_HTML =
  '<span class="elb-uat-content">' +
  '<span class="elb-uat-badge"><svg viewBox="0 0 24 24" fill="none" stroke="#6D28D9" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  FLASK +
  '</svg></span>' +
  '<span class="elb-uat-word">UAT</span>' +
  '</span>';

const SIDE_CONTENT_HTML =
  '<span class="elb-uat-s-content">' +
  '<span class="elb-uat-s-badge"><svg viewBox="0 0 24 24" fill="none" stroke="#6D28D9" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  FLASK +
  '</svg></span>' +
  '<span class="elb-uat-s-word">UAT</span>' +
  '</span>';
// Phone ribbon night sky. Stars: [x, y, size, rotation]. Dots: [x, y, size]. y is for a 26px ribbon.
const SIDE_NIGHT = {
  normal: { stars: [[66, 13, 6, -15], [29, 21.5, 3.5, 10]], dots: [[38, 1.6, 1.1], [52, 22.5, 1.1], [45, 1.8, 1], [22, 22.8, 1], [57, 2, 1], [62, 20, 1]] },
  small: { stars: [[46, 12, 6, -15], [16, 20, 3.5, 10]], dots: [[24, 1.6, 1.1], [34, 21.5, 1], [42, 2, 1]] },
};

// Night-sky intro, from the ERP ribbon's slim size (108px tall).
// Stars: [x, y, size, delay ms, rotation]. Dots: [x, y, size]. The y values are fitted to the ribbon's height.
const NIGHT = {
  h: 108,
  stars: [[7, 26, 11, 650, 8], [38, 20, 6, 780, -12], [38, 40, 8, 900, 18], [23, 76, 5, 1050, 0], [9, 90, 10, 1150, -10], [35, 86, 8, 1280, 14]],
  dots: [[5, 16, 1.3], [17, 15, 1.1], [33, 15, 1.4], [40, 31, 1.2], [4, 46, 1.4], [40, 54, 1.2], [5, 64, 1.4], [39, 70, 1.3], [16, 82, 1.1], [29, 97, 1.3], [15, 98, 1.2], [26, 70, 1.1]],
};
const STAR_PATH = 'M0 -12C.3 -3 3 -.3 12 0C3 .3 .3 3 0 12C-.3 3 -3 .3 -12 0C-3 -.3 -.3 -3 0 -12Z';

export function startUatMarker() {
  if (typeof window === 'undefined' || !isUatSite()) return null;
  if (window.elbUat) return window.elbUat;

  const html = document.documentElement;
  const state = { mode: '', h: 0, auto: '' };
  const store = (() => {
    try {
      const s = window.sessionStorage;
      s.setItem('__elb_uat_test', '1');
      s.removeItem('__elb_uat_test');
      return s;
    } catch (e) {
      return null; // storage blocked: show the marker, never replay the intro
    }
  })();
  const KEY_PLAYED = 'elb_uat_intro_played';
  const KEY_ACTIVE = 'elb_uat_last_active';
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---- styles and ribbon
  const style = document.createElement('style');
  style.id = 'elb-uat-css';
  style.textContent = CSS;
  document.head.appendChild(style);
  html.classList.add('elb-uat');

  const wrap = document.createElement('div');
  wrap.className = 'elb-uat-wrap is-waiting'; // shown once the loading screen has gone
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', 'UAT test server');
  wrap.innerHTML =
    '<span class="elb-uat-ribbon"><span class="elb-uat-hang">' +
    '<span class="elb-uat-fold"></span><span class="elb-uat-edge elb-uat-shape"></span>' +
    '<span class="elb-uat-body elb-uat-shape"><span class="elb-uat-weave"></span><span class="elb-uat-sheen"></span><span class="elb-uat-sidelight"></span>' +
    '<span class="elb-uat-cap"></span><span class="elb-uat-stitch is-l"></span><span class="elb-uat-stitch is-r"></span>' +
    CONTENT_HTML +
    '</span></span></span>';
  document.body.appendChild(wrap);
  const body = wrap.querySelector('.elb-uat-body');

  const side = document.createElement('div');
  side.className = 'elb-uat-side is-waiting'; // shown once the loading screen has gone
  side.hidden = true;
  side.setAttribute('role', 'img');
  side.setAttribute('aria-label', 'UAT test server');
  side.innerHTML =
    '<span class="elb-uat-s-fold"></span><span class="elb-uat-s-edge elb-uat-s-shape"></span>' +
    '<span class="elb-uat-s-body elb-uat-s-shape"><span class="elb-uat-s-weave"></span><span class="elb-uat-s-sheen"></span><span class="elb-uat-s-top"></span>' +
    '<span class="elb-uat-s-cap"></span><span class="elb-uat-s-stitch is-t"></span><span class="elb-uat-s-stitch is-b"></span>' +
    SIDE_CONTENT_HTML +
    '<span class="elb-uat-s-night"></span><span class="elb-uat-s-gleam"></span></span>' +
    '<span class="elb-uat-s-ring"></span>' +
    `<span class="elb-uat-s-spark"><svg viewBox="-12 -12 24 24" aria-hidden="true" focusable="false"><path d="${STAR_PATH}" fill="#fff"/><path d="${STAR_PATH}" fill="#ede9fe" transform="rotate(45) scale(.45)"/><circle r="1.8" fill="#fff"/></svg></span>`;
  document.body.appendChild(side);
  const sideNight = side.querySelector('.elb-uat-s-night');

  // ---- layout: as tall as the header (less a small gap), left of the Impersonate + avatar group
  function layout() {
    const vw = document.documentElement.clientWidth;
    const phone = vw <= CONFIG.phoneMax;
    wrap.hidden = phone;
    const header = document.querySelector('[data-uat-header]');
    const actions = document.querySelector('[data-uat-actions]');
    if (phone) {
      if (state.mode !== 'phone') finishRibbonIntro();
      state.mode = 'phone';
      layoutSide(header, actions);
      return;
    }
    side.hidden = true;
    const hr = header && header.getBoundingClientRect();
    const h = hr && hr.height > 20
      ? Math.max(CONFIG.minHeight, Math.min(CONFIG.maxHeight, Math.round(hr.bottom - CONFIG.gapBelowHeader)))
      : CONFIG.noHeaderHeight;
    if (state.mode !== 'ribbon' || h !== state.h) finishRibbonIntro();
    state.mode = 'ribbon';
    state.h = h;
    wrap.classList.toggle('is-tall', h >= CONFIG.tallFrom);
    wrap.style.setProperty('--elb-uat-h', h + 'px');
    let right = 24;
    if (actions) {
      const ar = actions.getBoundingClientRect();
      if (ar.width > 0) right = Math.max(8, Math.round(vw - ar.left + CONFIG.gapFromActions));
    }
    wrap.style.right = right + 'px';
  }
  // Phone: the ribbon sits in the top bar, its point 10px left of the Impersonate +
  // avatar group, centred on it. A narrow bar gets the shorter "UAT"-only ribbon;
  // if even that would come too close to the logo, or there is no top bar (sign-in),
  // nothing shows.
  function layoutSide(header, actions) {
    const hr = header && header.getBoundingClientRect();
    const ar = actions && actions.getBoundingClientRect();
    if (!hr || hr.height < 20 || !ar || ar.width <= 0) {
      side.hidden = true;
      return;
    }
    const logo = header.querySelector('img') || header.firstElementChild;
    const logoRight = logo && logo !== actions ? logo.getBoundingClientRect().right : hr.left;
    const room = ar.left - logoRight;
    const big = CONFIG.side, small = CONFIG.sideSmall;
    let size = null;
    if (room >= big.w + big.gap + CONFIG.sideRoom) size = big;
    else if (room >= small.w + small.gap + CONFIG.sideRoom) size = small;
    if (!size) {
      side.hidden = true;
      return;
    }
    const isSmall = size === small;
    if (side.classList.contains('is-small') !== isSmall) finishSideIntro();
    side.classList.toggle('is-small', isSmall);
    side.hidden = false;
    side.style.left = Math.round(ar.left - size.gap - size.w) + 'px';
    side.style.top = Math.round((ar.top + ar.bottom) / 2 - size.h / 2) + 'px';
  }

  let queued = false;
  function queueLayout() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(() => {
      queued = false;
      layout();
    });
  }

  // ---- tab title: "UAT · <page>"
  function pageName() {
    const seg = window.location.pathname.split('/').filter(Boolean)[0];
    if (!seg) return 'Home';
    return seg.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  function fixTitle() {
    const t = document.title.trim();
    if (!t || t === window.location.hostname || t === state.auto) {
      state.auto = CONFIG.titlePrefix + pageName();
      if (document.title !== state.auto) document.title = state.auto;
    } else if (!t.startsWith(CONFIG.titlePrefix)) {
      document.title = CONFIG.titlePrefix + t;
    }
  }

  // ---- intro
  function buildNight() {
    const fy = state.h / NIGHT.h;
    let out = '<span class="elb-uat-night">';
    NIGHT.stars.forEach(([cx, cy, size, delay, rot]) => {
      out +=
        `<span class="elb-uat-star" style="left:${cx - 1 - size / 2}px;top:${cy * fy - size / 2}px;width:${size}px;height:${size}px;animation-delay:${delay}ms">` +
        `<svg viewBox="-12 -12 24 24" style="transform:rotate(${rot}deg)" aria-hidden="true" focusable="false">` +
        `<path d="${STAR_PATH}" fill="#fff"/><path d="${STAR_PATH}" fill="#fff" opacity=".8" transform="rotate(45) scale(.4)"/>` +
        '<circle r="1.6" fill="#fff"/></svg></span>';
    });
    NIGHT.dots.forEach(([cx, cy, size], i) => {
      const duration = 900 + ((i * 137) % 600);
      const delay = (i * 211) % 700;
      out += `<i class="elb-uat-dot" style="left:${cx - 1 - size / 2}px;top:${cy * fy - size / 2}px;width:${size}px;height:${size}px;animation-duration:${duration}ms;animation-delay:${delay}ms"></i>`;
    });
    return out + CONTENT_HTML + '</span>';
  }
  let fallback = 0;
  function finishRibbonIntro() {
    window.clearTimeout(fallback);
    wrap.classList.remove('is-intro');
    const night = body.querySelector('.elb-uat-night');
    if (night) night.remove();
  }
  function playRibbonIntro() {
    finishRibbonIntro();
    body.insertAdjacentHTML('beforeend', buildNight());
    void wrap.offsetWidth; // restart the animations on a replay
    wrap.classList.add('is-intro');
    const night = body.querySelector('.elb-uat-night');
    const done = (e) => {
      if (e && e.target !== night) return; // wait for the sunrise, not the stars
      night.removeEventListener('animationend', done);
      finishRibbonIntro();
    };
    fallback = window.setTimeout(done, 3800);
    night.addEventListener('animationend', done);
  }
  function buildSideNight() {
    const set = side.classList.contains('is-small') ? SIDE_NIGHT.small : SIDE_NIGHT.normal;
    const fy = side.classList.contains('is-small') ? 24 / 26 : 1;
    let out = '';
    set.stars.forEach(([cx, cy, size, rot], i) => {
      out +=
        `<span class="elb-uat-star" style="left:${cx - size / 2}px;top:${cy * fy - size / 2}px;width:${size}px;height:${size}px;animation-delay:${560 + i * 260}ms">` +
        `<svg viewBox="-12 -12 24 24" style="transform:rotate(${rot}deg)" aria-hidden="true" focusable="false"><path d="${STAR_PATH}" fill="#fff"/><circle r="1.6" fill="#fff"/></svg></span>`;
    });
    set.dots.forEach(([cx, cy, size], i) => {
      out += `<i class="elb-uat-dot" style="left:${cx}px;top:${cy * fy}px;width:${size}px;height:${size}px;animation-delay:${(i * 190) % 600}ms"></i>`;
    });
    return out + SIDE_CONTENT_HTML;
  }
  let sideTimer = 0;
  function finishSideIntro() {
    window.clearTimeout(sideTimer);
    side.classList.remove('is-intro');
    sideNight.innerHTML = '';
  }
  function playSideIntro() {
    if (side.hidden) return;
    finishSideIntro();
    sideNight.innerHTML = buildSideNight();
    void side.offsetWidth; // restart the animations on a replay
    side.classList.add('is-intro');
    sideTimer = window.setTimeout(finishSideIntro, 3600);
  }
  function markActive() {
    if (store) store.setItem(KEY_ACTIVE, String(Date.now()));
  }
  function awayTooLong() {
    return Date.now() - (Number(store.getItem(KEY_ACTIVE)) || 0) >= CONFIG.replayAfterMs;
  }
  function playIntro() {
    if (!store || reducedMotion()) return;
    store.setItem(KEY_PLAYED, '1');
    markActive();
    layout();
    if (state.mode === 'phone') playSideIntro();
    else playRibbonIntro();
  }
  function dropIn() {
    if (reducedMotion()) return;
    const el = state.mode === 'phone' ? side : wrap;
    el.classList.remove('is-enter');
    void el.offsetWidth;
    el.classList.add('is-enter');
    window.setTimeout(() => el.classList.remove('is-enter'), 500);
  }
  function reveal() {
    layout();
    wrap.classList.remove('is-waiting');
    side.classList.remove('is-waiting');
    if (store && (!store.getItem(KEY_PLAYED) || awayTooLong())) playIntro();
    else {
      markActive();
      dropIn();
    }
  }
  // Wait for the Elbrit loading screen to go (body gets "loaded") and for the
  // header to be on screen; then a short pause so
  // the loading screen's fade is nearly done. Pages without the app header
  // (sign-in) go ahead 1.2 s after the loading screen; nothing waits past 10 s.
  function whenScreenReady(done) {
    const started = Date.now();
    let splashGoneAt = 0;
    const anchorOnScreen = () => {
      const header = document.querySelector('[data-uat-header]');
      return !!header && header.getBoundingClientRect().height > 20;
    };
    const check = () => {
      const now = Date.now();
      const splashGone = !document.getElementById('app-loading-screen') || document.body.classList.contains('loaded');
      if (splashGone && !splashGoneAt) splashGoneAt = now;
      const ready = splashGone && (anchorOnScreen() || now - splashGoneAt > 1200);
      if (ready || now - started > 10000) window.setTimeout(done, ready ? 400 : 0);
      else window.setTimeout(check, 120);
    };
    check();
  }
  function watchActivity() {
    if (!store) return;
    let lastMark = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastMark < 30000) return;
      lastMark = now;
      if (store.getItem(KEY_PLAYED) && awayTooLong()) playIntro();
      else markActive();
    };
    document.addEventListener('pointerdown', onActivity, { capture: true, passive: true });
    document.addEventListener('keydown', onActivity, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && store.getItem(KEY_PLAYED) && awayTooLong()) playIntro();
    });
  }

  // ---- start
  layout();
  fixTitle();
  window.addEventListener('resize', queueLayout);
  // The header appears after sign-in and changes between pages: lay out again when the page changes.
  new MutationObserver(queueLayout).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(fixTitle).observe(document.head, { childList: true, subtree: true, characterData: true });
  watchActivity();
  whenScreenReady(reveal);

  const api = {
    replay: playIntro, // for testing in the browser console: elbUat.replay()
    refresh() {
      fixTitle();
      queueLayout();
    },
  };
  window.elbUat = api;
  return api;
}

export default function UatMarker() {
  const router = useRouter();
  useEffect(() => {
    startUatMarker();
  }, []);
  useEffect(() => {
    if (window.elbUat) window.elbUat.refresh();
  }, [router.asPath]);
  return null;
}
