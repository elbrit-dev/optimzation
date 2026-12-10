/**
 * Is the app in maintenance right now?
 *
 * The switch is the Firestore document appConfig/maintenance (project
 * elbrit-sso-d01d9). Edit it in the Firebase console; open apps pick it up
 * within about a minute, nothing to publish or deploy. Fields:
 *
 *   on           boolean   THE SWITCH
 *   environment  "all" | "live" | "test"   (live = the prod deployment)
 *   title, message, backBy                 shown on the maintenance screen
 *   bypassKey    ?maintenance=<key> lets one device past, to test a fix
 *
 * It used to be the "Maintenance Mode" global context in Plasmic Studio.
 *
 * Fails OPEN: no document, Firestore unreachable, credentials missing -> not
 * in maintenance. A broken switch must never be what locks everyone out.
 */
import { readDocument } from '../../lib/firestoreServer';

// NEXT_PUBLIC_APP_CHANNEL=live on the prod deployment; anything else is test.
const THIS_ENV = process.env.NEXT_PUBLIC_APP_CHANNEL === 'live' ? 'live' : 'test';
const CACHE_MS = 60_000;
let cached = { at: 0, settings: null };
let inflight = null;

async function fetchSettings() {
  const d = (await readDocument('appConfig/maintenance')) || {};
  return {
    on: d.on === true,
    environment: d.environment || 'all',
    title: d.title || '',
    message: d.message || '',
    backBy: d.backBy || '',
    bypassKey: d.bypassKey || '',
  };
}

async function getSettings() {
  if (cached.settings && Date.now() - cached.at < CACHE_MS) return cached.settings;
  inflight ||= fetchSettings()
    .then((settings) => {
      cached = { at: Date.now(), settings };
      return settings;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export default async function handler(req, res) {
  // Shared cache on top of the per-server one: thousands of polling clients
  // cost one origin hit per 30s per edge.
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');

  let s;
  try {
    s = await getSettings();
  } catch (err) {
    console.error('maintenance check failed:', err);
    return res.status(200).json({ enabled: false, error: true });
  }

  const env = String(s.environment).trim().toLowerCase();
  if (!s.on || (env !== 'all' && env !== THIS_ENV)) return res.status(200).json({ enabled: false });

  const key = typeof req.query.key === 'string' ? req.query.key : '';
  if (s.bypassKey && key && key === s.bypassKey) {
    return res.status(200).json({ enabled: false, bypassed: true });
  }

  return res.status(200).json({
    enabled: true,
    title: s.title,
    message: s.message,
    backBy: s.backBy,
  });
}
