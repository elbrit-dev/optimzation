import '../styles/globals.css';
import 'primeicons/primeicons.css';
import '../firebase'; // Initialize Firebase
import { DataProvider } from '@plasmicapp/host';
import { startConsoleCapture } from '../lib/consoleCapture';
import { followSignedInUser } from '../lib/sentryUser';
import PwaBackGuard from '../components/PwaBackGuard';
import UpdateCheck from '../components/UpdateCheck';
import { CORE_VERSION, plasmicVersionOf } from '../lib/coreVersion';
import MaintenanceGate from '../components/MaintenanceGate';
import DeviceCheckGate, { DONE_EVENT as DEVICE_CHECK_DONE } from '../components/DeviceCheckGate';
import NonReportLockGate from '../components/NonReportLockGate';
import { useEffect, useState, useCallback, useMemo } from 'react';
import Head from 'next/head';
import { Roboto, Work_Sans } from 'next/font/google';
import { PrimeReactProvider } from 'primereact/api';
import { dsPrimeReactValue } from '../share/src/design-system/primereact/registry';
import Script from 'next/script';
import localforage from 'localforage';
import _ from 'lodash';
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

const flatten = (renameMapOrData, maybeData, options = {}) => {
  const flat = (obj, prefix = '', res = {}) => {
    if (Array.isArray(obj)) {
      obj.forEach((item, i) => flat(item, `${prefix}${prefix ? '_' : ''}${i}`, res));
    } else if (typeof obj === 'object' && obj !== null) {
      Object.entries(obj).forEach(([key, val]) => flat(val, `${prefix}${prefix ? '_' : ''}${key}`, res));
    } else {
      res[prefix] = obj;
    }
    return res;
  };

  const generatePrefixMap = (prefix = 'node_items_', replacement = null, count = 25) => {
    const map = {};
    for (let i = 0; i < count; i++) {
      map[`${prefix}${i}_`] = replacement;
    }
    return map;
  };

  let renameMap = {};
  let input = renameMapOrData;

  if (maybeData !== undefined) {
    renameMap = renameMapOrData || {};
    input = maybeData;
  }

  const prefixMap =
    typeof options.prefixMap === 'function' ? options.prefixMap(generatePrefixMap) : options.prefixMap || {};

  if (Array.isArray(input)) {
    return input.map((entry) => {
      const flatRow = flat(entry);
      const renamed = {};

      Object.entries(flatRow).forEach(([k, v]) => {
        let newKey = renameMap[k];

        if (!newKey) {
          const matchedPrefix = Object.entries(prefixMap).find(([prefix]) => k.startsWith(prefix));

          if (matchedPrefix) {
            const [prefix, replacement] = matchedPrefix;
            newKey = replacement === null ? k.replace(prefix, '') : k.replace(prefix, replacement);
          } else {
            newKey = k;
          }
        }

        renamed[newKey] = v;
      });

      return renamed;
    });
  }

  if (typeof input === 'object' && input !== null) {
    const result = {};
    Object.entries(input).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        result[key] = value.map((entry) => {
          const flatRow = flat(entry);
          const renamed = {};

          Object.entries(flatRow).forEach(([k, v]) => {
            let newKey = renameMap[k];

            if (!newKey) {
              const matchedPrefix = Object.entries(prefixMap).find(([prefix]) => k.startsWith(prefix));

              if (matchedPrefix) {
                const [prefix, replacement] = matchedPrefix;
                newKey = replacement === null ? k.replace(prefix, '') : k.replace(prefix, replacement);
              } else {
                newKey = k;
              }
            }

            renamed[newKey] = v;
          });

          return renamed;
        });
      } else {
        result[key] = value;
      }
    });
    return result;
  }

  return input;
};

const a = {
  explodeWithParent: (data = [], options = {}) => {
    const {
      itemPath = "node.items",
      parentPrefix = "",
      childPrefix = "",
      includeParentPaths = []
    } = options;
  
    const get = (obj, path) =>
      path.split('.').reduce((o, k) => (o ? o[k] : undefined), obj);
  
    const flattenNested = (obj, prefix = '', res = {}) => {
      if (!obj || typeof obj !== 'object') return res;
      for (const [k, v] of Object.entries(obj)) {
        const newKey = prefix ? `${prefix}_${k}` : k;
        if (Array.isArray(v)) {
          continue;
        }
        if (v && typeof v === 'object') {
          flattenNested(v, newKey, res);
        } else {
          res[newKey] = v;
        }
      }
      return res;
    };
  
    return data.flatMap(entry => {
      const parentPath = itemPath.split('.').slice(0, -1).join('.');
      const parentObject = parentPath ? get(entry, parentPath) : entry;
      const parentFlatFull = flattenNested(parentObject, parentPrefix);
  
      const parentFlat = includeParentPaths.length > 0
        ? Object.fromEntries(
            Object.entries(parentFlatFull).filter(([k]) =>
              includeParentPaths.includes(k)
            )
          )
        : parentFlatFull;
  
      const items = get(entry, itemPath) || [];
  
      return items.map(child => {
        const childFlat = flattenNested(child, childPrefix);
        return {
          ...parentFlat,
          ...childFlat
        };
      });
    });
  },

  flatten,
  
  log: (...args) => {
    console.log(`${new Date().toISOString()}`, ...args);
  },

  enocdeui: (value) => {
    const text = value == null ? '' : String(value);
    try { return encodeURI(text); } catch (e) { return text; }
  },
  encodeuicompeont: (value) => {
    const text = value == null ? '' : String(value);
    try { return encodeURIComponent(text); } catch (e) { return text; }
  },
  decodeui: (value) => {
    const text = value == null ? '' : String(value);
    try { return decodeURI(text); } catch (e) { return text; }
  },
  decodeuicompoent: (value) => {
    const text = value == null ? '' : String(value);
    try { return decodeURIComponent(text); } catch (e) { return text; }
  },
  textToBase64: (value) => {
    const text = value == null ? '' : String(value);
    try { 
      if (typeof window !== 'undefined' && typeof btoa !== 'undefined') {
        return btoa(text);
      }
      // Fallback for Node.js environment
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(text, 'utf8').toString('base64');
      }
      return text;
    } catch (e) { 
      return text; 
    }
  },

  base64ToBlob: (base64String, mimeType = 'application/octet-stream') => {
    try {
      if (!base64String || typeof base64String !== 'string') return null;
      const [prefix, data] = base64String.split(',');
      const base64Data = data || base64String;
      const detectedMime = prefix?.match(/data:([^;]+)/)?.[1] || mimeType;
      return new Blob([Uint8Array.from(atob(base64Data), c => c.charCodeAt(0))], { type: detectedMime });
    } catch (e) {
      return null;
    }
  },

  localforage: localforage,
  
  _: _,
  // ✅ Division function: divides value by divisor, multiplies by 100, formats to decimal places
  // Usage: $ctx.fn.percentage(value, divisor, decimalPlaces)
  // Example: $ctx.fn.percentage($props.incentive, $props.target, 1)
  percentage: (value, divisor, decimalPlaces = 1) => {
    if (value && divisor) {
      const result = (value / divisor) * 100;
      // Round to specified decimal places and return as number
      const multiplier = Math.pow(10, decimalPlaces);
      return Math.round(result * multiplier) / multiplier;
    }
    return 0;
  },

  // ✅ Normal division function: divides value by divisor, formats to decimal places (no 100 multiplication)
  // Usage: $ctx.fn.divide(value, divisor, decimalPlaces)
  // Example: $ctx.fn.divide(10, 3, 2) returns 3.33
  divide: (value, divisor, decimalPlaces = 1) => {
    if (value && divisor) {
      const result = value / divisor;
      // Round to specified decimal places and return as number
      const multiplier = Math.pow(10, decimalPlaces);
      return Math.round(result * multiplier) / multiplier;
    }
    return 0;
  }
};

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
  const [globalState, setGlobalState] = useState({});
  // console.log('globalState', process.env);
  const setState = useCallback((stateName, data, callback) => {
    if (typeof stateName === 'string') {
      setGlobalState(prev => {
        // Writing the value that is already there must NOT allocate a new state
        // object. `globalState` is the `state` DataProvider's value, so a fresh
        // object re-renders every Plasmic consumer of $ctx.state for nothing —
        // and a redundant write is exactly what an "on load" interaction does on
        // every render. Returning `prev` untouched is what lets React bail out.
        const unchanged = stateName in prev && Object.is(prev[stateName], data);
        const newState = unchanged ? prev : {
          ...prev,
          [stateName]: data
        };
        if (typeof callback === 'function') {
          setTimeout(() => {
            try {
              callback(newState[stateName], stateName, newState);
            } catch (error) {
              console.error('Error in setState callback:', error);
            }
          }, 0);
        } else if (callback !== undefined && callback !== null) {
          console.warn('setState callback must be a function. Received:', typeof callback);
        }
        return newState;
      });
    } else if (typeof stateName === 'object' && stateName !== null) {
      const actualCallback = typeof data === 'function' ? data : callback;
      setGlobalState(prev => {
        // Same bail-out as the single-key branch above: only a patch that
        // actually moves at least one key is worth a new state object.
        const unchanged = Object.keys(stateName).every(
          key => key in prev && Object.is(prev[key], stateName[key])
        );
        const newState = unchanged ? prev : {
          ...prev,
          ...stateName
        };
        if (typeof actualCallback === 'function') {
          setTimeout(() => {
            try {
              actualCallback(newState);
            } catch (error) {
              console.error('Error in setState callback:', error);
            }
          }, 0);
        }
        return newState;
      });
    }
  }, []);

  // This object IS the `fn` DataProvider's value, so rebuilding it every render
  // marks every Plasmic consumer of $ctx.fn as changed. `a` is module-level and
  // `setState` is a useCallback([]), so there is nothing here that can go stale.
  const fnWithState = useMemo(() => ({
    ...a,
    setState,
    // "Core Version: {$ctx.fn.coreVersion}" next to Plasmic's App Version.
    coreVersion: CORE_VERSION
  }), [setState]);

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
       density scope without introducing a box that could break Plasmic's
       page layout. data-surface="app" selects the field-app density: 22px
       controls and 12px body, vs netstar's console 32/14. */
    <div
      style={{ display: 'contents' }}
      className={`${roboto.variable} ${workSans.variable}`}
      data-surface="app"
    >
    <PrimeReactProvider value={primeReactValue}>
    <DataProvider name="fn" data={fnWithState}>
      <DataProvider name="state" data={globalState}>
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

        {/* A new release (code or Plasmic design) while the app is open:
            reload quietly or offer it. */}
        <UpdateCheck plasmicVersion={plasmicVersionOf(pageProps)} />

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
      </DataProvider>
    </DataProvider>
    </PrimeReactProvider>
    </div>
  );
}

export default MyApp;
