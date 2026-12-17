"use client";

/* The camp's own parts of Other work (17 Dec 2026, after the prototype's camp
   flow), every value from ERP or the public map -- see lib/calendar/campClinics:

   CampClinicIdeas   where to hold it: the clinics of the town's doctors, your
                     camp doctors' own first, numbered on a map.
   PlaceFacts        what the picked place is: as the public map lists it
                     ("Found online") and, for a clinic, its doctors in ERP.
                     A row shows only when a source has it -- there is no
                     opening-hours row: neither source has hours.
   CampDoctorIdeas   who to add: the doctors at that clinic ("sits here"),
                     then the nearest by their own map points. */

import { useEffect, useMemo, useState } from "react";
import { Globe, Plus, Stethoscope } from "lucide-react";
import { clinicPlace, doctorPoint, drName, km, kmLabel, lookupPlace } from "@calendar/lib/calendar/campClinics";
import { hqName } from "@calendar/lib/calendar/otherWorkPlan";
import { IdeaCards, IdeaHead, TownMap } from "./PlaceIdeas";

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const speciality = (d) => d?.fsl_speciality__name || "";

/** the place as the public map lists it, once it is picked */
export function usePlaceLookup(place, town, on) {
  const [hit, setHit] = useState({ key: "", data: null });
  const key = on ? `${place}|${town}` : "";
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    lookupPlace(place, hqName(town)).then((data) => live && setHit({ key, data }));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return hit.key === key ? hit.data : null;
}

/* ---------- where to hold the camp ---------- */

export function CampClinicIdeas({ town, clinics, loading, doctorsById, pickedIds, query, onPick }) {
  const q = query.trim().toLowerCase();
  const mine = (c) => c.doctorIds.some((id) => pickedIds.includes(id));
  const list = useMemo(() => {
    const pool = q ? clinics.filter((c) => clinicPlace(c).toLowerCase().includes(q)) : clinics;
    return [...pool]
      .sort((a, b) => Number(mine(b)) - Number(mine(a)) || b.doctorIds.length - a.doctorIds.length || a.name.localeCompare(b.name))
      .slice(0, q ? 4 : 5);
  }, [clinics, q, pickedIds]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className="flex flex-col gap-2 border-t border-[#e4e7ec] px-2 pb-2 pt-2.5" aria-busy="true">
        <IdeaHead label="Suggestions" lead={`Reading the clinics of your doctors in ${hqName(town)}…`} />
        <div className="h-[92px] animate-pulse rounded-[10px] bg-[#f5f6f8] motion-reduce:animate-none" />
      </div>
    );
  }
  if (!list.length) return null;

  const items = list.map((c) => ({
    key: c.id,
    title: c.name,
    sub: [
      c.area || c.city,
      mine(c)
        ? "Your doctor sits here"
        : c.doctorIds
            .slice(0, 2)
            .map((id) => drName(doctorsById.get(id)?.label))
            .filter(Boolean)
            .join(", ") + (c.doctorIds.length > 2 ? ` +${c.doctorIds.length - 2}` : ""),
    ]
      .filter(Boolean)
      .join(" · "),
    pick: () => onPick(c),
  }));
  const pinned = list.filter((c) => c.point).map((c) => ({ name: c.name, lat: c.point.lat, lng: c.point.lng }));

  return (
    <div className="flex flex-col gap-2 border-t border-[#e4e7ec] px-2 pb-2 pt-2.5">
      <IdeaHead
        label={q ? "Clinics that match" : "Suggestions"}
        lead={["From your doctor list", pickedIds.length ? `${plural(pickedIds.length, "doctor")} added` : "", `in ${hqName(town)}`].filter(Boolean).join(" · ")}
      />
      {!q && pinned.length > 0 && (
        <TownMap town={town} center={pinned[0]} places={list.map((c) => (c.point ? { name: c.name, lat: c.point.lat, lng: c.point.lng } : { name: c.name, lat: null, lng: null }))} />
      )}
      <IdeaCards items={items} />
    </div>
  );
}

/* ---------- what the picked place is ---------- */

export function PlaceFacts({ online, clinic, doctorsById, town }) {
  if (!online && !clinic) return null;
  const docs = clinic
    ? clinic.doctorIds
        .map((id) => doctorsById.get(id))
        .filter(Boolean)
        .map((d) => `${drName(d.label)}${speciality(d) ? ` (${speciality(d)})` : ""}`)
    : [];
  const where = online?.city || clinic?.city || hqName(town);
  const source = [online && "map listing", clinic && "your doctor list"].filter(Boolean).join(" and ");
  return (
    <section aria-label="What this place is" className="flex flex-col gap-1.5 rounded-[10px] bg-[#f5f6f8] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase leading-4 tracking-[0.06em] text-[#1a4fd6]">
          {online ? <Globe className="size-3.5" aria-hidden="true" /> : <Stethoscope className="size-3.5" aria-hidden="true" />}
          {online ? "Found online" : "In your doctor list"}
        </span>
        {online && <span className="shrink-0 text-[12px] leading-4 text-[#6b7280]">Checked today</span>}
      </div>
      <p className="m-0 text-[14px] font-semibold leading-5 text-[#1b2559]">
        {online ? `Listed as ${online.listedAs}` : `${clinic.type || "Clinic"} in ERP`} · {where}
      </p>
      {(docs.length > 0 || (online?.name && clinic && online.name.toLowerCase() !== clinic.name.toLowerCase())) && (
        <dl className="m-0 grid grid-cols-[88px_1fr] gap-x-3 gap-y-1 text-[13px] leading-[18px]">
          {online?.name && clinic && online.name.toLowerCase() !== clinic.name.toLowerCase() && (
            <>
              <dt className="text-[#6b7280]">On the map</dt>
              <dd className="m-0 font-medium text-[#1b2559]">{online.name}</dd>
            </>
          )}
          {docs.length > 0 && (
            <>
              <dt className="text-[#6b7280]">Doctors</dt>
              <dd className="m-0 font-medium text-[#1b2559]">{docs.join(", ")}</dd>
            </>
          )}
        </dl>
      )}
      <p className="m-0 text-[12px] leading-4 text-[#6b7280]">Source: {source}</p>
    </section>
  );
}

/* ---------- who to add ---------- */

const NEAR_KM = 5;

export function CampDoctorIdeas({ clinic, center, doctors, pickedIds, onAdd }) {
  const ideas = useMemo(() => {
    const at = clinic ? clinic.doctorIds : [];
    const here = doctors.filter((d) => at.includes(d.value)).map((d) => ({ d, why: "sits here" }));
    const near = center
      ? doctors
          .filter((d) => !at.includes(d.value))
          .map((d) => ({ d, dist: km(center, doctorPoint(d)) }))
          .filter((x) => x.dist != null && x.dist <= NEAR_KM)
          .sort((a, b) => a.dist - b.dist)
          .map((x) => ({ d: x.d, why: kmLabel(x.dist) }))
      : [];
    return [...here, ...near].filter((x) => !pickedIds.includes(x.d.value)).slice(0, 6);
  }, [clinic, center, doctors, pickedIds]);

  if (!ideas.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 text-[13px] leading-[18px] text-[#6b7280]">{clinic ? "Doctors at and near this clinic. Tap to add." : "Doctors near this place. Tap to add."}</p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ideas.map(({ d, why }) => (
          <button
            key={d.value}
            type="button"
            onClick={() => onAdd(d)}
            aria-label={`Add ${drName(d.label)}${speciality(d) ? `, ${speciality(d)}` : ""}, ${why}`}
            className="flex h-11 shrink-0 items-center"
          >
            <span className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-[#9aa3b5] bg-white px-3 text-[13px] hover:bg-[#f5f6f8]">
              <Plus className="size-3.5 text-[#1a4fd6]" aria-hidden="true" />
              <span className="font-semibold text-[#1b2559]">{drName(d.label)}</span>
              <span className="text-[#6b7280]">{[speciality(d), why].filter(Boolean).join(" · ")}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** a doctor row's grey line: speciality · their clinic (or town) */
export function doctorLine(d, byDoctor) {
  const c = byDoctor.get(d.value)?.[0];
  return [speciality(d), c ? c.name : d.city].filter(Boolean).join(" · ");
}

export const atClinic = (clinic, d) => !!clinic && clinic.doctorIds.includes(d.value);
