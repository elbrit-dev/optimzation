import { CORE_BUILT_AT, CORE_COMMIT } from '../../lib/coreVersion';

/**
 * The Core Version this server runs (lib/coreVersion.js). An open app asks on
 * returning to the foreground and compares it with its own
 * (components/UpdateCheck.jsx).
 *
 * Never cached anywhere: a stale answer is exactly what this exists to catch.
 */
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.status(200).json({ commit: CORE_COMMIT, builtAt: CORE_BUILT_AT });
}
