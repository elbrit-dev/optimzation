"use client";

import { useEffect, useState } from "react";
import { fetchLeavesOnDay } from "@calendar/components/calendar/module/leave/services/leave.service";

const EMPTY = new Map();
// Per day and set of people, so moving through the team does not re-read.
const cache = new Map();

/* The leave of `employeeIds` on `dayKey` ("yyyy-MM-dd"), for the sheet's
   "Not in field today". -> Map(employee id -> { type, half, open }) */
export function useDayLeaves(employeeIds, dayKey, enabled) {
  const idsKey = [...new Set(employeeIds.map(String))].sort().join(",");
  const key = `${dayKey}|${idsKey}`;
  const [state, setState] = useState({ key: "", leaves: EMPTY });

  useEffect(() => {
    if (!enabled || !idsKey) return undefined;
    let live = true;
    if (!cache.has(key)) cache.set(key, fetchLeavesOnDay(idsKey.split(","), dayKey).catch(() => EMPTY));
    cache.get(key).then((leaves) => live && setState({ key, leaves }));
    return () => {
      live = false;
    };
  }, [enabled, key, idsKey, dayKey]);

  return state.key === key ? state.leaves : EMPTY;
}
