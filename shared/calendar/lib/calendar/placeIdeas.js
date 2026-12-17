/* Other work's "AI suggestions" for an Exact location (17 Dec 2026): venues
   for the event's kind and name in its town, from /api/places/suggest (the
   server's AI, as meeting notes). One ask per kind + name + town a visit. */

import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import { hqName } from "@calendar/lib/calendar/otherWorkPlan";

const cache = new Map(); // key -> Promise<{ center, places } | null>

export function placeIdeas({ kind, name = "", town }) {
  const key = [kind, name.trim().toLowerCase(), town].join("|");
  if (!cache.has(key)) {
    const ask = fetch("/api/places/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-erp-token": AUTH_CONFIG.authToken, "x-erp-endpoint": AUTH_CONFIG.erpUrl },
      // the town as people say it: "HQ-East Delhi" -> "East Delhi"
      body: JSON.stringify({ kind, name: name.trim(), town: hqName(town) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && !j.skipped && Array.isArray(j.places) && j.places.length ? j : null))
      .catch(() => null);
    // a failed ask is not kept: the next open tries again
    ask.then((j) => j || cache.delete(key));
    cache.set(key, ask);
  }
  return cache.get(key);
}
