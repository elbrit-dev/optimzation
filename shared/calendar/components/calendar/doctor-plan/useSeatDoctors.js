import { useEffect, useMemo, useState } from "react";
import { fetchDoctorsBySeats } from "@calendar/components/calendar/module/event/services/master-data.service";

/* The doctors mapped to each seat in view, kept per seat so every card knows
   whose doctor it is. Seats are read GROUP seats to one request (the ERP
   join returns each doctor with the seat it matched), so "All teams" -- four
   hundred seats -- is a handful of reads, not four hundred. Each seat is
   cached for the session (the mapping changes rarely), so drilling back up or
   down the team is instant. */

const GROUP = 80;
const PARALLEL = 3;
const seatKey = (seat, hq) => `${seat}@${hq}`;
const seatCache = new Map(); // seatKey -> doctors[]

/** seats: [{ id, hq }] -> { doctorsBySeat: Map(seat -> doctors[]), loaded, total, failed } */
export function useSeatDoctors(seats) {
  // One stable key per set of seats, so a re-render with the same team does
  // not restart the reads.
  const key = useMemo(() => seats.map((s) => `${s.id}@${s.hq}`).sort().join("|"), [seats]);
  const [state, setState] = useState({ key: "", doctorsBySeat: new Map(), loaded: 0, failed: 0 });

  useEffect(() => {
    let alive = true;
    const list = key ? key.split("|").map((part) => part.split("@")) : [];
    const doctorsBySeat = new Map();
    let loaded = 0;
    let failed = 0;
    setState({ key, doctorsBySeat: new Map(), loaded: 0, failed: 0 });
    if (!list.length) return undefined;

    // Cached seats count as read at once; the rest go out in groups.
    const todo = [];
    list.forEach(([seat, hq]) => {
      const hit = seatCache.get(seatKey(seat, hq));
      if (hit) {
        doctorsBySeat.set(seat, hit);
        loaded += 1;
      } else todo.push({ id: seat, hq });
    });
    const groups = Array.from({ length: Math.ceil(todo.length / GROUP) }, (_, i) =>
      todo.slice(i * GROUP, (i + 1) * GROUP)
    );
    let next = 0;
    const publish = () => {
      if (alive) setState({ key, doctorsBySeat: new Map(doctorsBySeat), loaded, failed });
    };
    if (!groups.length) {
      publish();
      return undefined;
    }
    const worker = async () => {
      while (alive && next < groups.length) {
        const group = groups[next++];
        try {
          const read = await fetchDoctorsBySeats(group);
          group.forEach(({ id, hq }) => {
            const doctors = read.get(id) ?? [];
            seatCache.set(seatKey(id, hq), doctors);
            doctorsBySeat.set(id, doctors);
          });
        } catch (error) {
          console.error("Doctor plan: could not load doctors for", group.map((g) => g.id), error);
          failed += group.length;
        }
        loaded += group.length;
        publish();
      }
    };
    Array.from({ length: Math.min(PARALLEL, groups.length) }, worker);
    return () => {
      alive = false;
    };
  }, [key]);

  const total = key ? key.split("|").length : 0;
  return {
    doctorsBySeat: state.key === key ? state.doctorsBySeat : new Map(),
    loaded: state.key === key ? state.loaded : 0,
    failed: state.key === key ? state.failed : 0,
    total,
  };
}
