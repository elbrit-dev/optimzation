/* UAT marker for Elbrit One (app-uat.elbrit.org only; nothing on the live app).

   Same look and intro as the ERP UAT ribbon (erp-core, uat_ribbon.js):
     laptop and monitor   a lavender ribbon left of Impersonate, as tall as the
                          header and never lower, so it never covers a page's
                          own buttons (checked on Planner, Doctor and Report)
     phone                a lavender halo and a "UAT" badge on the centre (home) button
     every tab            "UAT · <page>" in the browser tab title
   It is a marker only: it never takes a click.

   Intro: the ribbon opens as a night sky with twinkling stars, then a "sunrise"
   turns it lavender (about 3 s). On a phone the halo glows twice instead.
   It waits until the Elbrit loading screen has gone and the header (or the phone
   bar) is on screen, so people see the whole effect. It plays once per browser
   tab, and again after 2+ hours away; other times the ribbon just drops in softly.
   Nothing moves when the device asks for reduced motion.

   Hooks it looks for (added in AppShell.jsx and Navigation.jsx):
     [data-uat-header]   the top header bar
     [data-uat-actions]  the Impersonate + avatar group at its right
     [data-nav-key="home"] the centre button of the phone bottom bar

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

/* phone: lavender halo + "UAT" badge on the centre (home) button of the bottom bar */
@media (max-width:768px){
html.elb-uat [data-nav-key="home"]>div:first-child{position:relative;line-height:0}
html.elb-uat [data-nav-key="home"]>div:first-child::after{content:"";position:absolute;inset:-5px;border-radius:50%;
border:2.5px solid #8b5cf6;box-shadow:0 0 0 3px rgba(139,92,246,.16),0 0 16px rgba(139,92,246,.45);pointer-events:none}
html.elb-uat [data-nav-key="home"]>div:first-child::before{content:"UAT";position:absolute;z-index:1;top:-12px;right:-14px;
padding:2px 6px;border-radius:999px;font:800 9.5px/1.2 Inter,"Work Sans",system-ui,sans-serif;letter-spacing:.06em;color:#fff;
background:linear-gradient(180deg,#8b5cf6,#7c3aed);border:2px solid #fff;box-shadow:0 2px 5px rgba(124,58,237,.35);pointer-events:none}
html.elb-uat.elb-uat-glow [data-nav-key="home"]>div:first-child::after{animation:elbUatHalo 800ms 200ms ease-in-out 2}
}
@keyframes elbUatHalo{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.1);opacity:.65}}

@media (prefers-reduced-motion:reduce){.elb-uat-wrap *,html.elb-uat [data-nav-key="home"]>div:first-child::after{animation:none!important;transition:none!important}.elb-uat-night{display:none}}
@media print{.elb-uat-wrap{display:none!important}}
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

  // ---- layout: as tall as the header (less a small gap), left of the Impersonate + avatar group
  function layout() {
    const vw = document.documentElement.clientWidth;
    const phone = vw <= CONFIG.phoneMax;
    wrap.hidden = phone;
    if (phone) {
      state.mode = 'phone';
      return;
    }
    const header = document.querySelector('[data-uat-header]');
    const actions = document.querySelector('[data-uat-actions]');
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
  function playPhoneGlow() {
    html.classList.remove('elb-uat-glow');
    void html.offsetWidth;
    html.classList.add('elb-uat-glow');
    window.setTimeout(() => html.classList.remove('elb-uat-glow'), 2200);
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
    if (state.mode === 'phone') playPhoneGlow();
    else playRibbonIntro();
  }
  function dropIn() {
    if (state.mode === 'phone' || reducedMotion()) return;
    wrap.classList.remove('is-enter');
    void wrap.offsetWidth;
    wrap.classList.add('is-enter');
    window.setTimeout(() => wrap.classList.remove('is-enter'), 500);
  }
  function reveal() {
    layout();
    wrap.classList.remove('is-waiting');
    if (store && (!store.getItem(KEY_PLAYED) || awayTooLong())) playIntro();
    else {
      markActive();
      dropIn();
    }
  }
  // Wait for the Elbrit loading screen to go (body gets "loaded") and for the
  // header, or the phone's bottom bar, to be on screen; then a short pause so
  // the loading screen's fade is nearly done. Pages without the app header
  // (sign-in) go ahead 1.2 s after the loading screen; nothing waits past 10 s.
  function whenScreenReady(done) {
    const started = Date.now();
    let splashGoneAt = 0;
    const anchorOnScreen = () => {
      if (document.documentElement.clientWidth <= CONFIG.phoneMax) return !!document.querySelector('[data-nav-key="home"]');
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
