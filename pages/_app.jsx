import '../styles/globals.css';
/* The resets and design tokens the pages were designed with in Plasmic
   Studio (plasmic_* / root_reset_* / __wab_* classes), as one static file.
   Delete once no screen uses those classes. */
import '../styles/plasmic-legacy.css';
import 'primeicons/primeicons.css';
import '../firebase'; // Initialize Firebase
import { startConsoleCapture } from '../lib/consoleCapture';
import { followSignedInUser } from '../lib/sentryUser';
import PwaBackGuard from '../components/PwaBackGuard';
import UpdateCheck from '../components/UpdateCheck';
import UatMarker from '../components/UatMarker';
import MaintenanceGate from '../components/MaintenanceGate';
import DeviceCheckGate, { DONE_EVENT as DEVICE_CHECK_DONE } from '../components/DeviceCheckGate';
import NonReportLockGate from '../components/NonReportLockGate';
import { useEffect } from 'react';
import Head from 'next/head';
import { Roboto, Work_Sans } from 'next/font/google';
import { PrimeReactProvider } from 'primereact/api';
import { dsPrimeReactValue } from '../share/src/design-system/primereact/registry';
import Script from 'next/script';
/* The lara-light-cyan THEME is gone: every PrimeReact component now renders
   `unstyled` through the design system's PassThrough presets, so there is
   nothing left for lara to select. Its primary was cyan — a colour absent from
   this palette — and it was leaking onto buttons, inputs, zebra rows and row
   selection.

   `primereact.min.css` STAYS. It is the component BASE css, not the theme, and
   it is what hides `p-hidden-accessible`, `p-dropdown-hidden-select` and
   `p-cell-editor-key-helper`. Drop it and those become visible 1px artefacts —
   in netstar this rendered a native checkbox next to the styled one on every
   selectable row. */
import "primereact/resources/primereact.min.css";
/* PrimeReact's Editor is Quill, and `unstyled` does nothing for it — it needs
   Quill's own stylesheet regardless. lara used to supply this; now we do.
   One call site: share/src/app/datatable/components/DataProviderNew.jsx. */
import "quill/dist/quill.snow.css";
// import "antd/dist/antd.css";

// GraphQL Playground styles
import '@graphiql/plugin-explorer/style.css';
import '@graphiql/react/style.css';
import 'graphiql/graphiql.css';
import 'graphiql/style.css';
import "../share/src/app/graphql-playground/styles/graphql-playground.css";

import "@calendar/styles/globals.css";
import { APP_ICON_DIR, APP_NAME } from "../lib/appName";

/* Elbrit Design System fonts. Roboto is the product face, Work Sans the
   display face; next/font self-hosts both, so there is no render-blocking
   request to Google and no layout shift. The hashed family names are read
   through --font-roboto / --font-work-sans by design-system/tokens/fonts.css. */
const roboto = Roboto({
  variable: '--font-roboto',
  subsets: ['latin'],
  weight: ['300', '400', '500', '700'],
  display: 'swap',
});
const workSans = Work_Sans({
  variable: '--font-work-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

/* DEVIATION FROM netstar, deliberate.

   netstar keeps `unstyled: false` here and passes `unstyled` as a prop at each
   of its ~250 render sites, because it migrated component-by-component and its
   test suite selected on `p-*` classes — flipping the global took it from 73
   passing tests to 2.

   elbrit-app has 558 render sites and NO test suite, so there is nothing to
   break and nothing to gain from 558 individual props. The global flip reaches
   the same end state in one declaration. If a component ever needs the theme
   back, `unstyled={false}` on that call site still wins over the provider. */
const primeReactValue = { ...dsPrimeReactValue, unstyled: true };

if (typeof window !== 'undefined') {
  // First thing on the client, before the handlers below start logging: the
  // errors people report happen during page load, so capture has to be running
  // before then — not when the report form mounts. See lib/consoleCapture.js.
  startConsoleCapture();
  // Sentry (instrumentation-client.js) learns who is signed in.
  followSignedInUser();

  window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled promise rejection:', event.reason);
    
    if (event.reason instanceof TypeError) {
      console.warn('TypeError detected in promise rejection. This might be an authentication race condition.');
      event.preventDefault();
    }
  });
  
  window.addEventListener('error', (event) => {
    console.error('Global error caught:', event.error);
    
    if (event.error instanceof TypeError) {
      console.warn('TypeError detected in global error handler.');
    }
  });
}

function MyApp({ Component, pageProps }) {
  useEffect(() => {
    // Service Worker Registration
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      window.addEventListener('load', function() {
        navigator.serviceWorker.register('/sw.js').then(
          function(registration) {
            console.log('Service Worker registration successful with scope: ', registration.scope);
          },
          function(err) {
            console.log('Service Worker registration failed: ', err);
          }
        );
      });
    }

    const loadingScreen = document.getElementById('app-loading-screen');
    const loadingGif = document.querySelector('.loading-gif');
    
    if (loadingScreen && loadingGif) {
      let animationCompleted = false;
      let appReady = false;
      let hidden = false;
      // DeviceCheckGate checks the browser behind the splash, so a phone that
      // can't run the app goes straight to its checklist instead of flashing
      // the login page first. Its effect runs before this one (child first),
      // so it may already be done; and the splash never waits past the cap.
      const DEVICE_CHECK_CAP = 3000;
      let deviceChecked = Boolean(window.__elbritDeviceCheckDone);
      const onDeviceChecked = () => {
        deviceChecked = true;
        checkAndHideLoader();
      };
      window.addEventListener(DEVICE_CHECK_DONE, onDeviceChecked, { once: true });
      setTimeout(onDeviceChecked, DEVICE_CHECK_CAP);
      
      // Long enough for the logo to register, short enough not to hide a
      // ready home: at 3000 ms the first screen sat finished under the splash
      // for ~2 s on every cold start (home's data lands ~1.7–2.4 s in).
      const MIN_DISPLAY_TIME = 800;
      
      setTimeout(() => {
        appReady = true;
        checkAndHideLoader();
      }, 500);
      
      setTimeout(() => {
        animationCompleted = true;
        checkAndHideLoader();
      }, MIN_DISPLAY_TIME);
      
      function checkAndHideLoader() {
        if (animationCompleted && appReady && deviceChecked && !hidden) {
          hidden = true;
          window.removeEventListener(DEVICE_CHECK_DONE, onDeviceChecked);
          loadingScreen.classList.add('loading-hidden');
          document.body.classList.add('loaded');
          setTimeout(() => {
            loadingScreen.remove();
          }, 500);
        }
      }
    }
  }, []);

  return (
    /* display:contents so the wrapper carries the font variables and the
       density scope without introducing a box that could break the pages'
       layout. data-surface="app" selects the field-app density: 22px
       controls and 12px body, vs netstar's console 32/14. */
    <div
      style={{ display: 'contents' }}
      className={`${roboto.variable} ${workSans.variable}`}
      data-surface="app"
    >
    <PrimeReactProvider value={primeReactValue}>
        <Head>
          <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=0" />
          <meta name="theme-color" content="#ffffff" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-status-bar-style" content="default" />
          <meta name="apple-mobile-web-app-title" content={APP_NAME} />
          <meta name="format-detection" content="telephone=no" />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="msapplication-TileColor" content="#ffffff" />
          <meta name="msapplication-tap-highlight" content="no" />
          
          <link rel="manifest" href="/manifest.webmanifest" />
          {/* PNG, not the SVG that used to be here: iOS ignores an SVG
              apple-touch-icon completely and falls back to a screenshot of the
              page, which is why the home-screen tile looked blank on iPhone.
              180x180 is the size iOS asks for and scales down from. */}
          <link rel="apple-touch-icon" sizes="180x180" href={`${APP_ICON_DIR}/apple-touch-icon.png`} />
          <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />
          <link rel="shortcut icon" href="/favicon.ico" />
        </Head>
        <Script
          src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"
          strategy="afterInteractive"
          defer
        />
        <Script id="onesignal-init" strategy="afterInteractive">
          {`
            window.OneSignalDeferred = window.OneSignalDeferred || [];
            OneSignalDeferred.push(async function(OneSignal) {
              await OneSignal.init({
                appId: "9cc963c3-d3c9-4230-b817-6860109d8f3f",
                // Own scope so the OneSignal worker coexists with the PWA's
                // /sw.js (scope "/") instead of fighting it for registration —
                // that fight left init hanging on mobile browsers and PWAs.
                serviceWorkerPath: "onesignal/OneSignalSDKWorker.js",
                serviceWorkerParam: { scope: "/onesignal/" },
              });
            });
          `}
        </Script>
        
        {/* Owns the system back button while the app runs installed: home
            behaves as the root, and no back press can reach /login while
            someone is signed in. Mounted here so it survives every route
            change — the history sentinel it keeps has to outlive the page. */}
        <PwaBackGuard />

        {/* A new release while the app is open: reload quietly or offer it. */}
        <UpdateCheck />
        <UatMarker />

        <MaintenanceGate>
          {/* Once per launch, behind the splash: shows its checklist only when
              this browser can't run the app (Desktop site, location blocked,
              storage blocked or full). */}
          <DeviceCheckGate>
            {/* 3 working days in a row not reported: the whole app locks until HR unlocks it (3 Dec 2026) */}
            <NonReportLockGate>
              <Component {...pageProps} />
            </NonReportLockGate>
          </DeviceCheckGate>
        </MaintenanceGate>
    </PrimeReactProvider>
    </div>
  );
}

export default MyApp;
