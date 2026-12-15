/**
 * The data lists keep each query's last rows in the browser (IndexedDB:
 * elbrit-<query>-db, elbrit-client-index-db, elbrit-view-snapshots) and show
 * them again on the next visit. Those copies belong to no one in particular,
 * so after impersonating a sales seat your own product list could keep that
 * seat's division-only Items (15 Dec 2026: an IT login saw 44 of 213): the
 * copy is only refreshed when its first row changes, never per person.
 *
 * So every change of person drops them: a login, a switch to someone, and the
 * way back (components/screens/Login.jsx, components/Impersonation.jsx).
 * elbrit-survey-files (survey photos not yet sent) is left alone.
 */

const LIST_CACHE = /^elbrit-(.+-db|view-snapshots)$/;

/** Delete the list copies; resolves when done, or after `waitMs` at most. */
export async function dropListCaches(waitMs = 2000) {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return;
  try {
    const names = (await indexedDB.databases()).map((d) => d.name).filter((n) => n && LIST_CACHE.test(n));
    const gone = names.map(
      (name) =>
        new Promise((done) => {
          const req = indexedDB.deleteDatabase(name);
          // "blocked": another tab still has it open; it goes when that closes.
          req.onsuccess = req.onerror = req.onblocked = () => done();
        }),
    );
    await Promise.race([Promise.all(gone), new Promise((done) => setTimeout(done, waitMs))]);
  } catch (e) {
    console.warn('Could not clear the saved lists:', e);
  }
}
