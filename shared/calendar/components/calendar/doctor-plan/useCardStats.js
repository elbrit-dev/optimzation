import { useCallback, useEffect, useMemo, useState } from "react";
import { summariseStats } from "@calendar/lib/calendar/doctorPlan";
import { loadDoctorStats, peekDoctorStats, seatInfo } from "./doctorStats";

/* The ROI / support / visits figures for the cards in `wanted`, read a page at
   a time (doctorStats.js) and summarised per card for its own seat.
   -> { statsOf(card) -> summary | null, pending } */
export function useCardStats(wanted, { team, users }) {
  const ids = useMemo(() => [...new Set(wanted.map((card) => card.doctorId))], [wanted]);
  const key = ids.join("|");
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!key) return undefined;
    const missing = key.split("|").filter((id) => !peekDoctorStats(id));
    if (!missing.length) return undefined;
    let alive = true;
    setPending(true);
    loadDoctorStats(missing, () => alive && setVersion((n) => n + 1))
      .catch((error) => console.error("Doctor plan: card figures could not be read", error))
      .finally(() => {
        if (!alive) return;
        setPending(false);
        setVersion((n) => n + 1);
      });
    return () => {
      alive = false;
    };
  }, [key]);

  // Visits by anyone in the reader's team count; others' stay out, as in the popup.
  const teamSeats = useMemo(() => new Set(team.nodes.keys()), [team]);
  const nameById = useMemo(() => new Map((users ?? []).map((u) => [String(u.id), u.name])), [users]);
  const nameOf = useCallback((id) => nameById.get(String(id)) ?? null, [nameById]);

  // Summaries are cached per card; a new page of rows (version) or a new team
  // starts a fresh cache in the same render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cache = useMemo(() => new Map(), [version, team, teamSeats, nameOf]);

  const statsOf = useCallback(
    (card) => {
      if (cache.has(card.key)) return cache.get(card.key);
      const raw = peekDoctorStats(card.doctorId);
      if (!raw) return null;
      const info = seatInfo(card.seat);
      const hq = team.nodes.get(card.seat)?.hq ?? info?.hq ?? null;
      const summary = summariseStats(raw, { hq, dept: info?.department ?? null }, teamSeats, nameOf);
      cache.set(card.key, summary);
      return summary;
    },
    [cache, team, teamSeats, nameOf]
  );

  return { statsOf, pending, version };
}
