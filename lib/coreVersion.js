/* What this page is running: the Core Version, the app's own code — the
   commit a build was made from, stamped in by next.config.mjs.

   UpdateCheck compares it with what the server has now. The build time is
   kept only to tell two builds apart when the commit could not be read. */

export const CORE_COMMIT = process.env.NEXT_PUBLIC_CORE_COMMIT || 'unknown';
export const CORE_BUILT_AT = process.env.NEXT_PUBLIC_CORE_BUILT_AT || '';

/** "1f5f1e2" */
export const CORE_VERSION = CORE_COMMIT;

/** Whether the server runs different code from this page. */
export function isOtherCore(server) {
  if (!server?.builtAt && !server?.commit) return false;
  return server.commit !== CORE_COMMIT || server.builtAt !== CORE_BUILT_AT;
}
