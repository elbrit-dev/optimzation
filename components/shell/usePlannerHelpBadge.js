/* The number on the Planner nav item (12 Dec 2026, the user): the rep's
   TA/DA help requests that came back to them -- the team replied (waiting
   for the rep) or it was resolved -- and that they haven't opened since.
   Blue, not red: it is routine news, not an alarm. */
import { useEffect, useState } from 'react';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { HELP_SEEN_EVENT, helpBadgeCount, listMonthHelp } from '@calendar/lib/field-expenses/trip-help';

const TTL = 2 * 60 * 1000;
// every page mounts its own AppShell: one fetch shared across them
let cache = { token: null, at: 0, tasks: [] };

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// trips of the last three months: the ones still being claimed or sorted out
function range() {
  const now = new Date();
  return [ymd(new Date(now.getFullYear(), now.getMonth() - 2, 1)), ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
}

export function usePlannerHelpBadge() {
  const [tasks, setTasks] = useState(cache.tasks);
  const [, recount] = useState(0);

  useEffect(() => {
    let live = true;
    const load = async (force = false) => {
      const token = getToken();
      if (!token) return;
      if (!force && cache.token === token && Date.now() - cache.at < TTL) return setTasks(cache.tasks);
      let origin = '';
      try {
        origin = new URL(ERP_GRAPHQL_URL).origin;
      } catch {
        return;
      }
      const [from, to] = range();
      const list = await listMonthHelp(from, to, { origin, token });
      cache = { token, at: Date.now(), tasks: list };
      if (live) setTasks(list);
    };
    load();
    const onSeen = () => recount((n) => n + 1);
    const onVisible = () => document.visibilityState === 'visible' && load();
    window.addEventListener(HELP_SEEN_EVENT, onSeen);
    window.addEventListener('storage', onSeen);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => load(true), 5 * 60 * 1000);
    return () => {
      live = false;
      window.removeEventListener(HELP_SEEN_EVENT, onSeen);
      window.removeEventListener('storage', onSeen);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, []);

  return helpBadgeCount(tasks);
}
