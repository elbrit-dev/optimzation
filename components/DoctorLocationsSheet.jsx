import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doctorDataChanged } from "./doctorAzList";
import { Drawer } from "@/design-system";
import { REQUEST_DOCTYPE, saveClinicToErp, clinicRequestRow, locationExtras, locationRow, readAddressPoint, readClinicFacts, readLinkedPharmacies, sendDoctorRequest, typedRequestRow } from "./doctorSave";
import { ATTACHED_ID, attachedPharmacy, locationKey, metresBetween, pharmacyRow } from "./doctorPharmacies";
import PharmacyPicker from "./PharmacyPicker";
import ClinicDrawer from "./ClinicDrawer";
import { doctorHome } from "./doctorHome";
import { gpsPlace, locateMe, mapsLink, pickPlace, readClinics, rememberClinics, reverseTown, searchPlaces } from "./doctorLocations";
import { preloadGoogle } from "./googleMaps";
import { Check } from "lucide-react";

/**
 * DoctorLocationsSheet -- the doctor popup's "Clinic" section and its "Add
 * locations" form, the design's (main.dc.html, `cl.*`), value for value:
 *
 *   - the heading ("Clinic", "Clinics", "Hospital", "Hospitals" or "Clinics &
 *     hospitals") with its count;
 *   - the cards, side by side: type pill, name, address, Directions and Edit;
 *     then the dashed "+ Add" tile. None yet: the dashed empty card and an
 *     "Add" pill in the heading;
 *   - Add: the form takes the section's place (and the history's), with the
 *     search box, the results (Hospital / Clinic tag, distance), the places
 *     picked, each with a read-only Hospital / Clinic tag: the type comes
 *     from the result's badge and the rep can't change it (no badge: Clinic).
 *     Save is ready once a place is picked;
 *     Cancel / Save in the popup's footer.
 *   - The search is Google's when the Google key is set (doctorLocations.js
 *     searchPlaces), with "Google Maps" under its results as Google asks;
 *     else, or when Google fails, the free Photon search as before.
 *   - "Use my current location" above the search: the phone's GPS point,
 *     named "Dr <doctor> Clinic", with the town from Photon.
 *
 * Saving never touches ERP's Address. Add (one or more places) and Edit (a
 * place already there) each send ONE request to ERP's "Visiting Cards"
 * (doctorSave.js sendDoctorRequest): the doctor, "Existing doctor", source
 * "Map / GPS", status Pending, one address row per place ("Add", or "Edit"
 * with the ERP Address it changes). The Address is made or changed only when
 * the request is approved. Until the page reloads the place shows here with
 * "Pending approval". With the switch (saveClinicsToErp) OFF nothing is sent:
 * the request is printed in the browser console ("[DoctorPeek] Demo – would
 * send") and the toast says "Demo – not saved".
 *
 * Left out of the design here: its map pin and the card's "more" pop-up.
 */

const HOSP_ICON = "M5 21V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v15M3 21h18M12 7.5v5M9.5 10h5M10 21v-4h4v4";
const CLINIC_ICON = "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3";
const PIN_ICON = (
  <>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </>
);

const SHEET_CSS = `
.dcl-inline>form{padding:0 14px!important;gap:14px!important}
.dcl-list{scrollbar-width:none}
.dcl-list::-webkit-scrollbar{display:none}
.dcl-act{position:relative;transition:background .16s,border-color .16s,transform .12s}
.dcl-act::after{content:"";position:absolute;inset:-6px;min-height:44px;top:50%;bottom:auto;transform:translateY(-50%)}
.dcl-act:active{transform:scale(.97)}
.dcl-act:focus-visible,.dcl-dash:focus-visible{outline:2px solid #432dd7;outline-offset:2px}
.dcl-dash{transition:border-color .16s cubic-bezier(.2,0,0,1),background .16s cubic-bezier(.2,0,0,1),transform .12s}
.dcl-dash:active{transform:scale(.97)}
.dcl-in::placeholder{color:#99a1af}
.dcl-in:focus{border-color:#432dd7!important;box-shadow:0 0 0 3px rgba(67,45,215,.15);background:#fff!important}
@media (hover:hover){.dcl-here:hover{background:#efedff!important;border-color:#c7c2fb!important}.dcl-in:hover:not(:focus){border-color:#c9cee0!important}.dcl-go:hover{background:#f4f3ff!important;border-color:#d6d2fb!important}.dcl-ed:hover{background:#f6f7fb!important;border-color:#d9dde8!important}.dcl-dash:hover{border-color:#432dd7!important;background:#f5f4ff!important}}
@media (prefers-reduced-motion:reduce){.dcl-act,.dcl-dash{transition:none}.dcl-act:active,.dcl-dash:active{transform:none}}
`;

function Svg({ d, size = 16, stroke = 2, fill, children, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", flex: "none", ...style }}>
      {d ? <path d={d} fill={fill} /> : children}
    </svg>
  );
}

const tone = (kind) =>
  kind === "Hospital"
    ? { tint: "#eef2ff", ink: "#432dd7", bd: "#dcd7fe", grad: "linear-gradient(145deg,#6d5df6,#432dd7)" }
    : kind === "Clinic"
      ? { tint: "#eef7fd", ink: "#0369a1", bd: "#c5e2f6", grad: "linear-gradient(145deg,#2f9be8,#0369a1)" }
      : { tint: "#f1f3f8", ink: "#6a7282", bd: "#e0e3ec", grad: "" };

const lc = (v) => String(v ?? "").trim().toLowerCase();
const near = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) < 3e-4 && Math.abs(a[1] - b[1]) < 3e-4;

/* A place saved from the app (sent to ERP, not yet in its Address list):
   just a small "✓ Verified" tag on its card, no word about approval (the
   user, 15 Dec 2026). */
const PENDING_TAG = { flex: "none", display: "inline-flex", alignItems: "center", gap: 3, padding: "1px 7px", boxSizing: "border-box", borderRadius: 6, background: "#ecfdf3", border: "1px solid #abefc6", color: "#067647", fontSize: 10.5, fontWeight: 700, lineHeight: 1.4, whiteSpace: "nowrap" };
function PendingTag({ c }) {
  if (!c.pending) return null;
  return (
    <span style={PENDING_TAG}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
      Verified
    </span>
  );
}

/**
 * The section's state and pieces for DoctorPeekDialog.
 * -> { section, footer (only while the form is open), editing }
 *
 * `dense`: the doctor detail page's version. That page carries far more than
 * the popup, so each location is one slim row (icon, name, address, actions)
 * instead of the popup's tall card, and the heading and gaps shrink with it.
 */
// inline: the Add / Edit form opens in a box under the clinic cards, with its
// own Cancel / Save; the cards and the rest of the page stay (the doctor popup).
export function useClinics({ code, doctorName, erpUrl, authToken, saveClinicsToErp, flash, dense = false, inline = false, cardRead = null, cardPick = null }) {
  const formBox = useRef(null);
  const creds = useRef({ erpUrl, authToken });
  creds.current = { erpUrl, authToken };
  const [load, setLoad] = useState({ status: "loading", list: [] });
  const [attempt, setAttempt] = useState(0);
  const [edit, setEdit] = useState(null); // null | { i: -1, picks } | { i, place, addr, kind }
  const [search, setSearch] = useState({ q: "", busy: false, failed: false, results: null, google: false });
  // "Finding your location…" / "Adding the place…" while the GPS or Google answers.
  const [working, setWorking] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const timer = useRef(null);
  const here = useRef(null);
  const asked = useRef(false);
  const qNow = useRef("");
  // Google's search session: one token from the first letters to the pick.
  const gSession = useRef({ token: null });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    let on = true;
    setLoad((l) => ({ ...l, status: "loading" }));
    readClinics(creds.current, code).then(
      (list) => on && setLoad({ status: "ready", list }),
      (e) => {
        console.warn(`[DoctorPeek] Clinics: ${String(e?.message ?? e).slice(0, 200)}`);
        if (on) setLoad({ status: "error", list: [] });
      },
    );
    return () => {
      on = false;
    };
  }, [code, erpUrl, authToken, attempt]);

  const list = load.list;

  // Each clinic's map point, OPD and pharmacies (readClinicFacts), and the
  // clinic whose map is open (the user, 15 Dec 2026).
  const [facts, setFacts] = useState(null);
  const [mapFor, setMapFor] = useState(null);
  useEffect(() => {
    let on = true;
    setFacts(null);
    readClinicFacts(creds.current, code).then((f) => on && setFacts(f));
    return () => {
      on = false;
    };
  }, [code, erpUrl, authToken, attempt]);
  const shown = useMemo(() => list.map((c) => withFacts(c, facts, list)), [list, facts]);

  const isNew = !!edit && edit.i < 0;
  const picks = isNew ? edit.picks : [];

  // The design's search: 3 letters, 350ms after the last key, newest answer wins.
  const runSearch = useCallback((value) => {
    clearTimeout(timer.current);
    const s = String(value ?? "").trim();
    const mine = ++seq.current;
    if (s.length < 3) {
      setSearch((x) => ({ ...x, busy: false, failed: false, results: null }));
      return;
    }
    setSearch((x) => ({ ...x, busy: true, failed: false }));
    timer.current = setTimeout(async () => {
      const r = await searchPlaces(s, here.current, gSession.current);
      if (!live.current || mine !== seq.current) return;
      setSearch((x) => ({ ...x, busy: false, failed: !!r.failed, results: r.failed ? null : r.results, google: !!r.google }));
    }, 350);
  }, []);

  const onQ = (value) => {
    qNow.current = value;
    setSearch((x) => ({ ...x, q: value }));
    // The phone's location, asked once, the first time the rep searches; the
    // search runs at once and again when the location comes.
    if (!asked.current && String(value).trim().length >= 3) {
      asked.current = true;
      locateMe().then((ll) => {
        if (!ll || !live.current) return;
        here.current = ll;
        if (String(qNow.current).trim().length >= 3) runSearch(qNow.current);
      });
    }
    runSearch(value);
  };
  const clearQ = () => {
    qNow.current = "";
    seq.current += 1;
    clearTimeout(timer.current);
    setSearch({ q: "", busy: false, failed: false, results: null, google: false });
  };

  const takenOf = (r) => {
    if (!isNew) return "";
    if (picks.some((p) => lc(p.place) === lc(r.name) && (near(p.ll, r.ll) || lc(p.addr) === lc(r.addr)))) return "Picked";
    if (list.some((c) => lc(c.name) === lc(r.name))) return "Already added";
    return "";
  };

  // A place joins the picks; the type is the result's badge (doctorLocations
  // readResults / kindOf); the rep doesn't see a choice. No badge: Clinic.
  const addPick = (r) =>
    setEdit((e) =>
      e && e.i < 0
        ? { ...e, picks: [...e.picks, { place: r.name, addr: r.addr || r.name, ll: r.ll, kind: r.kind === "Hospital" ? "Hospital" : "Clinic", street: r.street, line1: r.line1, line2: r.line2, city: r.city, state: r.state, pin: r.pin, placeId: r.placeId || "" }] }
        : e,
    );

  const pick = async (r) => {
    qNow.current = "";
    seq.current += 1;
    clearTimeout(timer.current);
    setSearch({ q: "", busy: false, failed: false, results: null, google: false });
    setError("");
    try {
      document.activeElement?.blur?.();
    } catch {
      /* nothing focused */
    }
    if (!isNew) {
      // Edit sends the new place for approval, so a Google result's address
      // and map point are read now, as for Add (this ends the search session).
      let full = r;
      if (r.google) {
        setWorking("Reading the place…");
        full = await pickPlace(r, gSession.current);
        if (!live.current) return;
        setWorking("");
        if (!full) {
          setError("Couldn't read this place. Pick it again or try another.");
          return;
        }
      } else {
        gSession.current.token = null;
      }
      const kind = full.kind === "Hospital" ? "Hospital" : "Clinic";
      const pl = { name: full.name, kind, line1: full.line1, line2: full.line2, street: full.street, city: full.city, state: full.state, pin: full.pin, ll: full.ll, placeId: full.placeId || "" };
      setEdit((e) => ({ ...e, place: full.name, addr: full.addr || full.name, kind, pl }));
      return;
    }
    if (!r.google) {
      addPick(r);
      return;
    }
    // A Google result: its address and map point are read now (this ends the
    // search's session; the next search starts a new one).
    setWorking("Adding the place…");
    const full = await pickPlace(r, gSession.current);
    if (!live.current) return;
    setWorking("");
    if (!full) {
      setError("Couldn't read this place. Pick it again or try another.");
      return;
    }
    addPick(full);
  };

  // "Use my current location": the GPS point (up to 10s), the town from
  // Photon, named after the doctor. Never Google's Geocoding.
  const pickHere = async () => {
    if (working || !isNew) return;
    setError("");
    setWorking("Finding your location…");
    const ll = await locateMe({ precise: true });
    if (!live.current) return;
    if (!ll) {
      setWorking("");
      setError("Location is off. Turn on location and try again.");
      return;
    }
    here.current = ll;
    const pr = await reverseTown(ll);
    if (!live.current) return;
    setWorking("");
    const place = gpsPlace(doctorName, ll, pr);
    if (!place) {
      setError("Couldn't find the town for this spot. Search the clinic by name instead.");
      return;
    }
    if (picks.some((p) => lc(p.place) === lc(place.name) && near(p.ll, place.ll))) {
      flash("Already picked");
      return;
    }
    addPick(place);
  };

  // An inline form scrolls into view as it opens.
  const editKey = edit ? (edit.i ?? -1) : null;
  useEffect(() => {
    if (!inline || editKey == null) return;
    const t = setTimeout(() => formBox.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }), 60);
    return () => clearTimeout(t);
  }, [inline, editKey]);

  // "+ Add" and ✎ open the clinic drawer (ClinicDrawer): 1 · the place,
  // 2 · patients a day, pharmacy set-up and the pharmacies within 500 m on
  // Google's map; the BE confirms they checked it before Save.
  const [drawer, setDrawer] = useState(null); // null | { mode: "add" } | { mode: "edit", i, initial }
  const [linkedPh, setLinkedPh] = useState(null);
  // The doctor's known spot (ERP lat/long, else the visits), read when the
  // drawer first opens: its map starts there instead of the phone's spot.
  const [home, setHome] = useState({ busy: false, v: null, code: "" });
  const drawerOpen = !!drawer;
  useEffect(() => {
    if (!drawerOpen || !code) return undefined;
    let dead = false;
    setHome((h) => (h.code === code && !h.busy ? h : { busy: true, v: null, code }));
    doctorHome(creds.current, code).then(
      (v) => !dead && setHome({ busy: false, v, code }),
      () => !dead && setHome({ busy: false, v: null, code }),
    );
    return () => {
      dead = true;
    };
  }, [drawerOpen, code]);
  const readLinked = () => {
    readLinkedPharmacies(creds.current, code).then((set) => live.current && setLinkedPh(set));
  };
  const openAdd = () => {
    clearQ();
    setError("");
    readLinked();
    setDrawer({ mode: "add" });
  };
  // Tapping a clinic card edits it, starting from what it has (type, OPD,
  // pharmacies, map point), not from a new search (the user, 2026-12-16).
  const openEdit = async (i, facts = null, back = null) => {
    const c = facts ? { ...list[i], ...facts } : list[i];
    clearQ();
    setError("");
    readLinked();
    const known = !(c.pending || String(c.id ?? "").startsWith("new-"));
    // ERP's GraphQL has no map point for an address: read it once (REST).
    const ll = c.ll || (known ? await readAddressPoint(creds.current, c.id) : null);
    if (!live.current) return;
    // The clinic as ERP holds it (lines, city, state, PIN, map point), so a
    // Save without changes sends the same full address back, not a weaker one.
    const pl = c.parts ? { name: c.name, kind: c.kind, ...c.parts, ll } : null;
    setDrawer({ mode: "edit", i, back, initial: [{ name: c.name, addr: c.addr, kind: c.kind, ll, pl: pl || (ll ? { name: c.name, kind: c.kind, ll } : null), opd: c.opd || "", pharmacies: Array.isArray(c.phList) ? c.phList : [] }] });
  };

  // The visiting card's clinic: the drawer opens with the card's address
  // searched; its rows and pharmacies go with the card (one request).
  const openFromCard = ({ query, send, cancel }) => {
    clearQ();
    setError("");
    readLinked();
    setDrawer({ mode: "card", query: String(query || ""), send, cancel });
  };

  const saveDrafts = async (drafts) => {
    if (saving || !drawer || !drafts.length) return;
    const editing = drawer.mode === "edit";
    const i = drawer.i;
    const c = editing ? list[i] : null;
    const erpAddress = editing && !(c.pending || String(c.id ?? "").startsWith("new-")) ? String(c.id ?? "") : "";
    const action = editing ? "Edit" : "Add";
    const rows = [];
    const phRows = [];
    try {
      drafts.forEach((d, k) => {
        const key = locationKey(k);
        // Same row as the Add doctor wizard: the map pick's full row (point,
        // plus code, city, state, PIN), else as typed; never fails on no city.
        rows.push(locationRow(d, key, { code, action, erpAddress }));
        d.pharmacies.forEach((ph) => phRows.push(pharmacyRow(ph.placeId === ATTACHED_ID ? attachedPharmacy(ph, d) : ph, key)));
      });
    } catch (e) {
      setError(e?.message || "It can't be sent.");
      return;
    }
    const req = {
      doctor_name: String(doctorName || "").trim() || code,
      doctor: code,
      card_for: "Existing doctor",
      source_type: "Map / GPS",
      addresses: rows,
      pharmacies: phRows,
    };
    let id = "";
    let savedAs = "";
    setError("");
    if (saveClinicsToErp) {
      // Straight into ERP's Address (the user, 16 Dec 2026): the clinic as
      // Clinic / Hospital, its pharmacies as Pharma, both linked to the doctor,
      // by the "Doctor Clinic Save" server script. A visiting card then goes
      // for approval without an address.
      setSaving(true);
      try {
        const saved = await saveClinicToErp(creds.current, { code, draft: drafts[0], address: erpAddress, pharmacyRow });
        savedAs = String(saved?.address || "");
        // The list's tiles, "No clinic" filter and counts read again now.
        doctorDataChanged();
        if (drawer.mode === "card") await drawer.send(false, false);
      } catch (e) {
        if (live.current) {
          setSaving(false);
          setError(e?.message || "ERP couldn't take it.");
        }
        return;
      }
      if (!live.current) return;
      setSaving(false);
    } else if (drawer.mode === "card") {
      setSaving(true);
      try {
        id = String((await drawer.send(rows, phRows)) || "");
      } catch (e) {
        if (live.current) {
          setSaving(false);
          setError(e?.message || "ERP couldn't take it.");
        }
        return;
      }
      if (!live.current) return;
      setSaving(false);
    } else {
      console.info(`[DoctorPeek] Demo – would send to ${REQUEST_DOCTYPE}:`, req);
    }
    const card = (d, k) => ({ id: savedAs || (editing ? c.id : `new-${Date.now()}-${k}-${d.name}`), name: d.name, kind: d.kind, addr: d.addr, ll: d.ll, map: mapsLink(d.name, d.addr), pending: savedAs ? false : id || true, pharmacies: d.pharmacies.length, opd: d.opd || "", phList: d.pharmacies });
    if (editing) {
      setLoad((l) => ({ ...l, list: l.list.map((x, k) => (k === i ? { ...x, ...card(drafts[0], 0) } : x)) }));
      flash("Location updated", !saveClinicsToErp);
    } else {
      const added = drafts.map(card);
      rememberClinics(creds.current, code, added);
      setLoad((l) => ({ ...l, status: "ready", list: [...l.list, ...added] }));
      const n = added.length;
      if (drawer.mode === "card") flash("Visiting card saved", !saveClinicsToErp);
      else if (saveClinicsToErp) flash(n === 1 ? "Location saved" : `${n} locations saved`);
      else flash(n === 1 ? "Location added" : `${n} locations added`, true);
    }
    setDrawer(null);
  };

  const drawerEl = (
    <ClinicDrawer
      open={!!drawer}
      title={drawer?.mode === "edit" ? `Edit ${list[drawer.i]?.name || "location"}` : drawer?.mode === "card" ? "Clinic from the visiting card" : "Add clinic / hospital"}
      query={drawer?.mode === "card" ? drawer.query : ""}
      doctorName={doctorName}
      initial={drawer?.initial ?? null}
      single={drawer?.mode === "edit"}
      linked={linkedPh}
      saveLabel={drawer?.mode === "edit" ? "Update" : "Save"}
      busy={saving}
      error={error}
      home={home.code === code ? home.v : null}
      homeBusy={home.code === code ? home.busy : !!drawer}
      onClose={() => {
        if (saving) return;
        setError("");
        if (drawer?.mode === "card") drawer.cancel?.();
        // Cancel on an edit goes back to the clinic's view it came from.
        if (drawer?.back) setMapFor(drawer.back);
        setDrawer(null);
      }}
      cardPick={drawer && drawer.mode !== "card" ? cardPick : null}
      onDone={saveDrafts}
    />
  );
  const cancel = () => {
    clearQ();
    setError("");
    setWorking("");
    setEdit(null);
  };

  const ok = isNew ? picks.length > 0 && picks.every((p) => !!p.kind) : !!edit && String(edit.addr || edit.place || "").trim().length >= 4;

  const save = async () => {
    if (saving || !edit) return;
    if (!ok) {
      if (isNew) flash("Search and pick a location");
      return;
    }
    setError("");
    const placeOf = (p) => ({ name: p.place, kind: p.kind, line1: p.line1, line2: p.line2, street: p.street, city: p.city, state: p.state, pin: p.pin, ll: p.ll, placeId: p.placeId });
    // One request for the doctor: who, from where, and the address row(s).
    const request = (rows) => ({
      doctor_name: String(doctorName || "").trim() || code,
      doctor: code,
      card_for: "Existing doctor",
      source_type: "Map / GPS",
      addresses: rows,
    });
    // Send it, or in demo print it. -> ERP's record name, "" in demo; throws when ERP refuses.
    const send = async (req) => {
      if (!saveClinicsToErp) {
        console.info(`[DoctorPeek] Demo – would send to ${REQUEST_DOCTYPE}:`, req);
        return "";
      }
      setSaving(true);
      try {
        const saved = await sendDoctorRequest(creds.current, req);
        return String(saved?.name || "");
      } finally {
        if (live.current) setSaving(false);
      }
    };

    if (!isNew) {
      // An Edit: ERP's Address stays as it is until the change is approved.
      const i = edit.i;
      const c = list[i];
      const name = edit.place || c.name;
      const kind = edit.kind || c.kind;
      // Only a place that is already an ERP Address can be changed in ERP.
      const erpAddress = c.pending || String(c.id ?? "").startsWith("new-") ? "" : String(c.id ?? "");
      let row;
      try {
        row = edit.pl ? clinicRequestRow(code, edit.pl, "Edit", erpAddress) : typedRequestRow({ action: "Edit", erpAddress, kind, name, address: edit.addr });
      } catch (e) {
        setError(e?.message || "It can't be sent.");
        return;
      }
      let id = "";
      try {
        id = await send(request([row]));
      } catch (e) {
        if (live.current) setError(e?.message || "ERP couldn't take it.");
        return;
      }
      if (!live.current) return;
      setLoad((l) => ({
        ...l,
        list: l.list.map((x, k) => (k === i ? { ...x, name, addr: edit.addr, kind, map: mapsLink(name, edit.addr), pending: id || true } : x)),
      }));
      setEdit(null);
      flash("Location updated", !saveClinicsToErp);
      return;
    }

    // Add: every picked place that passes the checks goes in one request.
    const rows = [];
    const good = [];
    const left = [];
    let failMsg = "";
    for (const p of picks) {
      try {
        rows.push(clinicRequestRow(code, placeOf(p), "Add"));
        good.push(p);
      } catch (e) {
        left.push(p);
        if (!failMsg) failMsg = e?.message || "It can't be sent.";
      }
    }
    let added = [];
    if (rows.length) {
      try {
        const id = await send(request(rows));
        added = good.map((p, k) => ({ id: `new-${Date.now()}-${k}-${p.place}`, name: p.place, kind: p.kind, addr: p.addr, map: mapsLink(p.place, p.addr), pending: id || true }));
      } catch (e) {
        left.unshift(...good);
        failMsg = e?.message || "ERP couldn't take it.";
      }
    }
    if (!live.current) return;
    if (added.length) {
      rememberClinics(creds.current, code, added);
      setLoad((l) => ({ ...l, status: "ready", list: [...l.list, ...added] }));
      const n = added.length;
      if (saveClinicsToErp) flash(n === 1 ? "Location saved" : `${n} locations saved`);
      else flash(n === 1 ? "Location added" : `${n} locations added`, true);
    }
    if (left.length) {
      // What was not sent stays picked, with the reason.
      setEdit((e) => ({ ...e, picks: left }));
      setError(failMsg);
      return;
    }
    setEdit(null);
  };

  const dropPick = (j) => setEdit((e) => ({ ...e, picks: e.picks.filter((_, q) => q !== j) }));

  const hosp = list.filter((c) => c.kind === "Hospital").length;
  const clin = list.length - hosp;
  const heading = edit && !inline
    ? isNew
      ? "Add locations"
      : "Edit location"
    : !hosp && !clin
      ? "Clinics & hospitals"
      : !hosp
        ? clin === 1
          ? "Clinic"
          : "Clinics"
        : !clin
          ? hosp === 1
            ? "Hospital"
            : "Hospitals"
          : "Clinics & hospitals";
  const countOn = load.status === "ready" && (!edit || inline || (isNew && picks.length > 0));
  const count = edit && !inline ? picks.length : list.length;
  const countLbl = edit ? (picks.length ? `${picks.length} picked` : "") : list.length ? `${list.length} ${list.length === 1 ? "location" : "locations"}` : "";

  const footer = edit ? (
    <div className="dpk-fade" style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 8 }}>
      <button type="button" onClick={cancel} className="dpk-press dpk-ghost" style={{ height: 48, border: "1px solid #e0e3ec", borderRadius: 12, background: "#fff", font: "inherit", fontSize: 15, fontWeight: 600, color: "#1e2a5a", cursor: "pointer" }}>
        Cancel
      </button>
      <button
        type="button"
        onClick={save}
        aria-disabled={!ok || saving}
        aria-busy={saving || undefined}
        className="dpk-press"
        style={{ height: 48, border: 0, borderRadius: 12, background: ok ? "#432dd7" : "#b9bfd0", color: "#fff", font: "inherit", fontSize: 15, fontWeight: 600, cursor: saving ? "wait" : "pointer", transition: "background .2s", fontVariantNumeric: "tabular-nums", opacity: saving ? 0.75 : 1 }}
      >
        {saving ? "Saving…" : isNew ? (picks.length > 1 ? `Save ${picks.length} locations` : picks.length ? "Save location" : "Save locations") : "Save location"}
      </button>
    </div>
  ) : null;

  // The popup's plain (live app) look: a grey label, small cards side by side.
  const plain = !dense && (!edit || inline);
  // The list stays up under an inline form.
  const listOn = !edit || inline;
  const section = (
    <section
      aria-labelledby="dcl-t"
      style={{ padding: dense ? "4px 0 2px" : plain ? "2px 0 4px" : "10px 0 4px", borderTop: plain ? 0 : "1px solid #f1f2f6", display: "flex", flexDirection: "column", gap: dense ? 2 : plain ? 4 : 6 }}
    >
      <style href="elbrit-doctor-clinics" precedence="default">{SHEET_CSS}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: dense ? 36 : plain ? 40 : 44, padding: dense ? "0 14px" : "0 20px" }}>
        {plain ? (
          <h3 id="dcl-t" style={{ margin: 0, fontSize: 10.5, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "#99a1af" }}>
            {heading}
            {countOn && count ? ` · ${count}` : ""}
          </h3>
        ) : (
        <h3 id="dcl-t" style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8, fontSize: dense ? 14 : 16, fontWeight: 800, lineHeight: "22px", letterSpacing: "-.01em", color: "#1e2a5a" }}>
          <span aria-hidden="true" style={{ width: 4, height: 16, borderRadius: 2, background: "#432dd7", flex: "none" }} />
          {heading}
        </h3>
        )}
        {countOn && !plain ? (
          <span
            aria-label={countLbl || undefined}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 22, height: 22, padding: "0 7px", boxSizing: "border-box", borderRadius: 999, background: "#eef2ff", color: "#432dd7", fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
          >
            {count}
          </span>
        ) : null}
        <span style={{ flex: 1 }} />
        {!edit && load.status === "ready" && (!list.length || dense || plain) ? (
          <button type="button" onClick={openAdd} aria-label="Add clinic or hospital" className="dpk-press" style={{ display: "inline-flex", alignItems: "center", height: 44, padding: 0, marginRight: -2, border: 0, background: "transparent", font: "inherit", cursor: "pointer" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, height: plain ? 28 : 30, padding: "0 11px 0 9px", boxSizing: "border-box", borderRadius: plain ? 9 : 999, background: "#eef2ff", border: plain ? "1px solid #c7d2fe" : "1px solid #e0e7ff", color: plain ? "#4338ca" : "#432dd7", fontSize: plain ? 12.5 : 13, fontWeight: 600, lineHeight: 1 }}>
              <Svg d="M12 5v14M5 12h14" size={13} stroke={2.6} />
              Add
            </span>
          </button>
        ) : null}
      </div>

      {listOn && load.status === "loading" ? (
        <div aria-busy="true" style={{ margin: dense ? "2px 14px 8px" : "2px 20px 10px", height: dense ? 56 : 118, borderRadius: dense ? 14 : 18, background: "#f4f5f9" }}>
          <span className="sr-only">Loading clinics and hospitals…</span>
        </div>
      ) : null}

      {listOn && load.status === "error" ? (
        <div role="alert" style={{ margin: "0 20px 6px", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, background: "#f7f8fb", border: "1px solid #eef0f5", fontSize: 13.5, lineHeight: 1.4, color: "#4a5565" }}>
          <span style={{ flex: 1 }}>Couldn&apos;t load clinics and hospitals.</span>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="dpk-press" style={{ flex: "none", height: 32, padding: "0 12px", border: "1px solid #e0e3ec", borderRadius: 999, background: "#fff", font: "inherit", fontSize: 13, fontWeight: 600, color: "#1e2a5a", cursor: "pointer" }}>
            Try again
          </button>
        </div>
      ) : null}

      {listOn && !edit && cardRead ? (
        <div className="dpk-fade" aria-live="polite" aria-busy={cardRead.status === "reading" ? "true" : undefined} style={{ margin: dense ? "0 14px 8px" : "0 20px 10px", display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", border: "1px dashed #c9cfe0", borderRadius: 12, background: "#fafbff" }}>
          {cardRead.status === "reading" ? (
            <>
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600, color: "#1e2a5a" }}>
                <Spinner /> Reading the visiting card…
              </span>
              <span style={{ height: 10, width: "62%", borderRadius: 5, background: "#eceef5" }} />
              <span style={{ height: 10, width: "84%", borderRadius: 5, background: "#eceef5" }} />
            </>
          ) : (
            <>
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, color: "#667085" }}>
                FROM THE VISITING CARD
                <span style={{ marginLeft: "auto", padding: "1px 7px", borderRadius: 999, background: cardRead.status === "sent" ? "#ecfdf3" : "#eef2ff", color: cardRead.status === "sent" ? "#067647" : "#1e2a5a", fontSize: 10.5 }}>
                  {cardRead.status === "sent" ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <Check size={11} strokeWidth={3} aria-hidden="true" /> Verified
                    </span>
                  ) : (
                    "Check and save"
                  )}
                </span>
              </span>
              <span style={{ fontSize: 14, fontWeight: 700, color: "#1e2a5a" }}>
                {cardRead.place || "No clinic name on the card"} <span style={{ fontSize: 11.5, fontWeight: 600, color: "#667085" }}>· {cardRead.type || "Clinic"}</span>
              </span>
              <span style={{ fontSize: 12.5, lineHeight: 1.45, color: "#4a5565" }}>{cardRead.address || "No address on the card"}</span>
              {[cardRead.degree, cardRead.speciality, cardRead.mobile].filter(Boolean).length ? (
                <span style={{ fontSize: 11.5, color: "#667085" }}>{[cardRead.degree, cardRead.speciality, cardRead.mobile].filter(Boolean).join(" · ")}</span>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {listOn && !edit && !cardRead && load.status === "ready" && !list.length ? (
        // The whole empty card opens Add, like "+ Add" (the user, 2026-12-16).
        <button type="button" onClick={openAdd} aria-label="Add clinic or hospital" className="dpk-fade dpk-press" style={{ margin: dense ? "0 14px 8px" : "0 20px", width: dense ? "calc(100% - 28px)" : "calc(100% - 40px)", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: dense ? "12px 14px" : "16px 14px", border: "1px dashed #d9dee8", borderRadius: 12, background: "#fff", textAlign: "center", font: "inherit", cursor: "pointer" }}>
          <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: "50%", display: "grid", placeItems: "center", background: "#eef2ff", color: "#432dd7" }}>
            <Svg size={18}>{PIN_ICON}</Svg>
          </span>
          <span style={{ fontSize: 14.5, fontWeight: 700, color: "#1e2a5a" }}>No clinic or hospital yet</span>
          <span style={{ fontSize: 13, lineHeight: 1.4, color: "#6a7282" }}>Add the hospital or clinic where this doctor sits.</span>
        </button>
      ) : null}

      {listOn && load.status === "ready" && list.length ? (
        <div
          role="list"
          data-peek-noswipe
          className="dcl-list"
          style={{
            display: "flex",
            alignItems: "stretch",
            gap: 10,
            overflowX: "auto",
            scrollSnapType: "x mandatory",
            scrollPaddingLeft: dense ? 14 : 20,
            scrollPaddingRight: dense ? 14 : 20,
            padding: dense ? "2px 14px 8px" : "2px 20px 10px",
            overscrollBehaviorX: "contain",
            WebkitMaskImage: "linear-gradient(90deg,transparent,#000 16px,#000 calc(100% - 20px),transparent)",
            maskImage: "linear-gradient(90deg,transparent,#000 16px,#000 calc(100% - 20px),transparent)",
          }}
        >
          {shown.map((c, i) => (
            dense
              ? <ClinicRow key={c.id || i} c={c} i={i} wide={list.length > 1} onOpen={() => setMapFor({ c, i })} />
              : <ClinicCard key={c.id || i} c={c} i={i} wide={list.length > 1} onOpen={() => setMapFor({ c, i })} />
          ))}
          {dense || plain ? null : (
          <div role="listitem" className="dpk-rise" style={{ animationDelay: "200ms", flex: "0 0 96px", display: "flex", scrollSnapAlign: "end" }}>
            <button
              type="button"
              onClick={openAdd}
              aria-label="Add another clinic or hospital"
              className="dcl-dash"
              style={{ flex: 1, boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: "16px 12px", border: "1.5px dashed #c6cbe0", borderRadius: 18, background: "#fafbff", font: "inherit", color: "#432dd7", textAlign: "center", cursor: "pointer" }}
            >
              <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: "50%", display: "grid", placeItems: "center", background: "#eef2ff", boxShadow: "inset 0 0 0 1px #e0e7ff,0 6px 14px -8px rgba(67,45,215,.55)", color: "#432dd7" }}>
                <Svg d="M12 5v14M5 12h14" size={18} stroke={2.4} />
              </span>
              <span style={{ fontSize: 14, fontWeight: 700, lineHeight: "18px", letterSpacing: "-.005em", color: "#432dd7" }}>Add</span>
            </button>
          </div>
          )}
        </div>
      ) : null}

      {edit && inline ? (
        <div ref={formBox} className="dpk-fade" style={{ margin: "2px 20px 8px", padding: "12px 0 14px", border: "1px solid #e0e3ec", borderRadius: 14, background: "#fbfbfe", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 14px" }}>
            <b style={{ flex: 1, fontSize: 14, fontWeight: 700, color: "#1e2a5a" }}>{isNew ? "Add location" : "Edit location"}</b>
            <button type="button" onClick={cancel} aria-label="Close" className="dpk-press" style={{ width: 28, height: 28, display: "grid", placeItems: "center", padding: 0, border: "1px solid #e0e3ec", borderRadius: 8, background: "#fff", color: "#6a7282", cursor: "pointer" }}>
              <Svg d="M6 6l12 12M18 6 6 18" size={12} stroke={2.4} />
            </button>
          </div>
          <div className="dcl-inline">
            <LocationForm
              isNew={isNew}
              edit={edit}
              search={search}
              onQ={onQ}
              clearQ={clearQ}
              takenOf={takenOf}
              onPick={pick}
              onDrop={dropPick}
              onSubmit={save}
              error={error}
              working={working}
              onHere={pickHere}
            />
          </div>
          <div style={{ padding: "0 14px" }}>{footer}</div>
        </div>
      ) : edit ? (
        <LocationForm
          isNew={isNew}
          edit={edit}
          search={search}
          onQ={onQ}
          clearQ={clearQ}
          takenOf={takenOf}
          onPick={pick}
          onDrop={dropPick}
          onSubmit={save}
          error={error}
          working={working}
          onHere={pickHere}
        />
      ) : null}
      {drawerEl}
      {mapFor ? (
        <ClinicMapDrawer
          c={mapFor.c}
          onClose={() => setMapFor(null)}
          onEdit={() => {
            const { c, i } = mapFor;
            setMapFor(null);
            openEdit(i, c, mapFor);
          }}
        />
      ) : null}
    </section>
  );

  return { section, footer: inline ? null : footer, editing: !!edit && !inline, openFromCard, drawerOpen: !!drawer || !!mapFor };
}

/**
 * A clinic with what the doctor's requests and ERP say about it: its map
 * point, patients a day (OPD) and pharmacies (those sent with it, and the
 * doctor's approved Pharma addresses nearest to this clinic, at any distance:
 * one added outside ${PHARMACY_RADIUS_M} m is kept, only not suggested (the
 * user, 2026-12-16). A clinic added on this visit already carries its own.
 */
const lowName = (s) => String(s || "").trim().toLowerCase();
function rowOf(c, f) {
  return f.rows.find((r) => r.erp && r.erp === c.id) || f.rows.find((r) => r.name && lowName(r.name) === lowName(c.name)) || null;
}
function pointOf(c, f) {
  return c.ll || f.points.get(c.id) || rowOf(c, f)?.ll || null;
}
function withFacts(c, f, all = [c]) {
  if (!f || c.phList) return c;
  const row = rowOf(c, f);
  const ll = pointOf(c, f);
  // A pharmacy goes with the doctor's nearest clinic (with a map point).
  const points = all.map((x) => (x === c ? ll : pointOf(x, f))).filter(Boolean);
  const near = (p) => {
    if (!ll || !p.ll) return false;
    const mine = metresBetween(ll, p.ll);
    return points.every((q) => q === ll || metresBetween(q, p.ll) >= mine);
  };
  const seen = new Set();
  const phList = [];
  // Only ERP's own: the doctor's Pharma addresses within 500 m. Pharmacies in
  // old Pending requests are left out: clinics save straight to Address now
  // (the user, 2026-12-16).
  for (const p of f.pharmas.filter(near)) {
    const k = p.placeId || p.name;
    if (seen.has(k)) continue;
    seen.add(k);
    phList.push(p);
  }
  // With no map point and no request about it, the count is unknown: no chip.
  return { ...c, ll, opd: c.opd || row?.opd || "", phList, pharmacies: ll || row || phList.length ? phList.length : undefined };
}

/** The clinic's map in a drawer: the clinic, the ${PHARMACY_RADIUS_M} m around it and its pharmacies. */
const MBTN = { flex: 1, height: 44, display: "grid", placeItems: "center", boxSizing: "border-box", margin: 0, padding: "0 10px", border: "1px solid #d0d5dd", borderRadius: 12, background: "#fff", color: "#1e2a5a", font: "600 14px Inter, ui-sans-serif, system-ui, sans-serif", textDecoration: "none", cursor: "pointer", whiteSpace: "nowrap" };

/* Tapping a clinic card: its map and pharmacies, with Close, Edit and Go to
   location (the user, 2026-12-16). */
function ClinicMapDrawer({ c, onClose, onEdit = null }) {
  const meta = [c.kind, c.opd ? `OPD ${c.opd}/day` : "", c.phList ? `${c.phList.length} ${c.phList.length === 1 ? "pharmacy" : "pharmacies"}` : ""].filter(Boolean).join(" · ");
  // The design system's Drawer, like the doctor popup: the grab bar and a
  // pull down close it (the user, 2026-12-16); the map doesn't pull it.
  return (
    <Drawer.Root open onOpenChange={(next) => { if (!next) onClose(); }} side="bottom" backName="clinic-view" snapPoints={[0.5, 1]} defaultSnapPoint={1}>
      <Drawer.Portal>
        <Drawer.Backdrop className="bg-[rgba(15,23,42,.45)]" />
        <Drawer.Viewport>
          <Drawer.Popup aria-label={`${c.name || c.kind} on the map`} className="box-border outline-none" style={{ width: "100%", maxWidth: 560, margin: "0 auto", maxHeight: "88vh", overflowY: "auto", background: "#fff", borderRadius: "18px 18px 0 0", padding: "6px 16px max(16px, env(safe-area-inset-bottom))", fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" }}>
            <Drawer.Handle className="mx-auto mb-2 h-1 w-10 rounded bg-[#d0d5dd]" />
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#1e2a5a", overflowWrap: "anywhere" }}>{c.name || c.kind}</h3>
                {meta ? <div style={{ fontSize: 12, color: "#667085", marginTop: 2 }}>{meta}</div> : null}
                {c.addr ? <div style={{ fontSize: 11.5, color: "#98a2b3", marginTop: 2 }}>{c.addr}</div> : null}
              </div>
              <button type="button" onClick={onClose} aria-label="Close map" style={{ flex: "none", width: 32, height: 32, border: 0, background: "none", color: "#667085", cursor: "pointer", display: "grid", placeItems: "center" }}>
                <Svg size={16} stroke={2.2}>
                  <path d="M6 6l12 12M18 6 6 18" />
                </Svg>
              </button>
            </div>
            {c.ll ? (
              <PharmacyPicker readOnly center={c.ll} name={c.name} picked={c.phList || []} onChange={() => {}} mapH={300} />
            ) : (
              <div style={{ height: 120, borderRadius: 12, background: "#f2f4f7", display: "grid", placeItems: "center", textAlign: "center", padding: 16, fontSize: 12.5, fontWeight: 600, color: "#98a2b3" }}>
                This clinic has no map point yet. Edit it and pick it on the map.
              </div>
            )}
            {/* Inline styles: this sheet is portalled to <body>, outside the
                section's stylesheet. */}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button type="button" onClick={onClose} style={MBTN}>
                Close
              </button>
              {onEdit ? (
                <button type="button" onClick={onEdit} style={MBTN}>
                  Edit
                </button>
              ) : null}
              <a href={c.map} target="_blank" rel="noopener noreferrer" style={{ ...MBTN, flex: 1.4, background: "#1e2a5a", borderColor: "#1e2a5a", color: "#fff" }}>
                Go to location
              </a>
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function ClinicCard({ c, i, wide, onOpen }) {
  // The live app's plain card: name, a grey Clinic / Hospital tag, OPD and
  // pharmacies, the address. Tapping it opens the clinic's view (map,
  // Close / Edit / Go to location); no pencil icon.
  const btn = { flex: "none", width: 28, height: 28, boxSizing: "border-box", display: "grid", placeItems: "center", padding: 0, border: "1px solid #eef0f4", borderRadius: 8, background: "#fff", cursor: "pointer", textDecoration: "none" };
  return (
    <article
      role="listitem"
      className="dpk-rise"
      tabIndex={onOpen ? 0 : undefined}
      aria-label={onOpen ? `${c.name || c.kind}: open` : undefined}
      onClick={(e) => {
        if (!onOpen || e.target.closest?.("a,button")) return;
        onOpen();
      }}
      onKeyDown={(e) => {
        if (onOpen && (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
          e.preventDefault();
          onOpen();
        }
      }}
      style={{
        cursor: onOpen ? "pointer" : undefined,
        animationDelay: `${60 + i * 70}ms`,
        flex: wide ? "0 0 200px" : "1 1 auto",
        boxSizing: "border-box",
        minWidth: 0,
        scrollSnapAlign: "start",
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: "11px 12px",
        borderRadius: 12,
        background: "#fff",
        border: "1px solid #eef0f4",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 6, minWidth: 0 }}>
        <h4 title={c.name} style={{ flex: 1, minWidth: 0, margin: "4px 0 0", fontSize: 13.5, fontWeight: 600, lineHeight: "18px", color: "#1e2a5a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {c.name || c.kind}
        </h4>
        <a href={c.map} target="_blank" rel="noopener noreferrer" aria-label="Directions" title="Directions" className="dcl-act dcl-go" style={{ ...btn, color: "#4338ca" }}>
          <Svg d="M3 11l18-8-8 18-2-8-8-2Z" size={13} style={{ transform: "translate(-.5px,.5px)" }} />
        </a>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ display: "inline-block", padding: "2px 7px", borderRadius: 6, background: "#f1f3f7", color: "#4a5565", fontSize: 10.5, fontWeight: 600, lineHeight: 1.4 }}>{c.kind}</span>
        <PendingTag c={c} />
        {c.opd ? (
          <span style={{ display: "inline-block", padding: "2px 7px", borderRadius: 6, background: "#eef2ff", color: "#3538cd", fontSize: 10.5, fontWeight: 600, lineHeight: 1.4 }}>{`OPD ${c.opd}/day`}</span>
        ) : null}
        {Number.isFinite(c.pharmacies) ? (
          <span style={{ display: "inline-block", padding: "2px 7px", borderRadius: 6, background: c.pharmacies ? "#ecf7f1" : "#f1f3f7", color: c.pharmacies ? "#0b6b4b" : "#6a7282", fontSize: 10.5, fontWeight: 600, lineHeight: 1.4 }}>
            {c.pharmacies ? `${c.pharmacies} ${c.pharmacies === 1 ? "pharmacy" : "pharmacies"}` : "No pharmacy"}
          </span>
        ) : null}
      </div>
      {c.addr ? (
        <p title={c.addr} style={{ margin: 0, fontSize: 11.5, lineHeight: "16px", color: "#6a7282", overflowWrap: "anywhere", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}>
          {c.addr}
        </p>
      ) : null}
    </article>
  );
}

/* The dense (doctor detail page) form of ClinicCard: one row, ~56px tall. */
function ClinicRow({ c, i, wide, onOpen }) {
  const t = tone(c.kind);
  const act = { flex: "none", width: 30, height: 30, boxSizing: "border-box", display: "grid", placeItems: "center", padding: 0, border: "1px solid #e4e7ef", borderRadius: 9, background: "#fff", cursor: "pointer" };
  return (
    <article
      role="listitem"
      className="dpk-rise"
      tabIndex={0}
      aria-label={`${c.name || c.kind}: open`}
      onClick={(e) => {
        if (e.target.closest?.("a,button")) return;
        onOpen?.();
      }}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
          e.preventDefault();
          onOpen?.();
        }
      }}
      style={{
        cursor: "pointer",
        animationDelay: `${60 + i * 70}ms`,
        flex: `0 0 ${wide ? "88%" : "100%"}`,
        boxSizing: "border-box",
        minWidth: 0,
        scrollSnapAlign: "start",
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "9px 10px",
        borderRadius: 14,
        background: `linear-gradient(90deg,${t.tint} 0,#fff 70px) #fff`,
        border: "1px solid #e3e6f0",
        boxShadow: "0 1px 2px rgba(16,24,40,.05),0 10px 18px -16px rgba(30,42,90,.45)",
      }}
    >
      <span title={c.kind} aria-label={c.kind} style={{ flex: "none", width: 32, height: 32, borderRadius: 10, display: "grid", placeItems: "center", background: t.grad || t.tint, color: t.grad ? "#fff" : t.ink }}>
        <Svg d={c.kind === "Hospital" ? HOSP_ICON : CLINIC_ICON} size={15} stroke={2.1} />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span title={c.name} style={{ fontSize: 13.5, fontWeight: 700, lineHeight: "18px", color: "#1e2a5a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {c.name || c.kind}
        </span>
        {c.addr ? (
          <span title={c.addr} style={{ fontSize: 12, lineHeight: "16px", color: "#5b6577", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {c.addr}
          </span>
        ) : null}
      </span>
      <PendingTag c={c} />
      <a href={c.map} target="_blank" rel="noopener noreferrer" aria-label="Directions" title="Directions" className="dcl-act dcl-go" style={{ ...act, textDecoration: "none", color: "#432dd7" }}>
        <Svg d="M3 11l18-8-8 18-2-8-8-2Z" size={13} style={{ transform: "translate(-.5px,.5px)" }} />
      </a>
    </article>
  );
}

function KindIcon({ kind, size }) {
  return <Svg d={kind === "Hospital" ? HOSP_ICON : CLINIC_ICON} size={size} />;
}

function KindPill({ kind, h = 24 }) {
  const t = tone(kind);
  return (
    <span className="dpk-pop" style={{ display: "inline-flex", alignItems: "center", gap: 5, height: h, boxSizing: "border-box", padding: "0 9px 0 7px", borderRadius: 999, background: t.tint, color: t.ink, border: `1px solid ${t.bd}`, fontSize: 11.5, fontWeight: 700, lineHeight: 1, letterSpacing: ".01em", whiteSpace: "nowrap" }}>
      <Svg d={kind === "Hospital" ? HOSP_ICON : CLINIC_ICON} size={13} stroke={2.2} />
      {kind}
    </span>
  );
}

function Spinner() {
  return <span className="dpk-spin" style={{ display: "inline-block", width: 14, height: 14, boxSizing: "border-box", borderRadius: "50%", border: "2px solid #d9dee8", borderTopColor: "#432dd7" }} />;
}

const MSG = { display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "10px 14px", boxSizing: "border-box", fontSize: 13.5, lineHeight: 1.4, color: "#4a5565" };

function LocationForm({ isNew, edit, search, onQ, clearQ, takenOf, onPick, onDrop, onSubmit, error, working, onHere }) {
  const q = search.q;
  const res = search.results ?? [];
  const showRes = q.trim().length >= 3 && (search.busy || !!search.results || search.failed);
  // The search only starts at 3 letters; say so, or 1–2 letters look broken.
  const picked = isNew && edit.picks.length > 0;
  // A pick removes the row that had focus; hand it back to the search box so
  // the next place can be typed at once. Not on a touch screen, where focusing
  // would throw the keyboard up unasked.
  const inputRef = useRef(null);
  const pickAndRefocus = (r) => {
    onPick(r);
    if (typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }
  };
  // Only once 1–2 letters are typed: the empty box shows no hint (the user's
  // call, 2026-12-09).
  const short = q.trim().length > 0 && q.trim().length < 3;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="dpk-fade"
      style={{ margin: 0, padding: "0 20px", display: "flex", flexDirection: "column", gap: 18 }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 22 }}>
          <span id="dcl-loc" style={{ fontSize: 13, fontWeight: 600, color: "#364153" }}>Location</span>
        </div>
        {isNew ? (
          <button
            type="button"
            onClick={onHere}
            aria-disabled={!!working || undefined}
            className="dpk-press dcl-here"
            style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, padding: "0 14px", boxSizing: "border-box", border: "1px solid #dcd9fb", borderRadius: 14, background: "#f7f6ff", font: "inherit", fontSize: 14, fontWeight: 600, color: "#432dd7", textAlign: "left", cursor: working ? "default" : "pointer" }}
          >
            <Svg size={18} stroke={2.2}>
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
              <circle cx="12" cy="12" r="7.5" />
            </Svg>
            Use my current location
          </button>
        ) : null}
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#6a7282", pointerEvents: "none" }}>
            <Svg size={18}>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </Svg>
          </span>
          <input
            ref={inputRef}
            className="dcl-in"
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            value={q}
            onFocus={preloadGoogle}
            onChange={(e) => onQ(e.target.value)}
            placeholder={picked ? "Add another hospital or clinic" : "Search hospital or clinic"}
            aria-label="Search hospital or clinic"
            aria-describedby={short ? "dcl-loc-hint" : undefined}
            style={{ width: "100%", boxSizing: "border-box", height: 48, padding: "0 46px 0 42px", border: "1px solid #e0e3ec", borderRadius: 14, background: "#fff", font: "inherit", fontSize: 16, color: "#1e2a5a", outline: "none", transition: "border-color .15s,box-shadow .15s" }}
          />
          {q ? (
            <button type="button" onClick={clearQ} aria-label="Clear search" className="dpk-press" style={{ position: "absolute", right: 2, top: 2, width: 44, height: 44, display: "grid", placeItems: "center", border: 0, borderRadius: 12, background: "transparent", color: "#6a7282", cursor: "pointer" }}>
              <Svg d="M6 6l12 12M18 6 6 18" />
            </button>
          ) : null}
        </div>
        {working ? (
          <div role="status" style={{ ...MSG, minHeight: 40, padding: "6px 2px" }}>
            <Spinner />
            {working}
          </div>
        ) : null}
        {short ? (
          <span id="dcl-loc-hint" style={{ margin: "-2px 0 0 2px", fontSize: 12.5, lineHeight: 1.4, color: "#6a7282" }}>
            Keep typing: search starts at 3 letters.
          </span>
        ) : null}

        {showRes ? (
          <div className="dpk-fade" role="listbox" aria-label="Search results" style={{ display: "flex", flexDirection: "column", border: "1px solid #e0e3ec", borderRadius: 14, background: "#fff", overflow: "hidden", boxShadow: "0 14px 26px -20px rgba(30,42,90,.55)" }}>
            {search.busy ? (
              <div style={MSG}>
                <Spinner />
                Searching…
              </div>
            ) : null}
            {!search.busy
              ? res.map((r, i) => {
                  const taken = takenOf(r);
                  const t = tone(r.kind);
                  return (
                    <button
                      key={r.placeId || `${r.name}|${r.ll ? r.ll.join(",") : ""}`}
                      type="button"
                      role="option"
                      aria-selected={!!taken}
                      aria-disabled={!!taken}
                      onClick={taken ? undefined : () => pickAndRefocus(r)}
                      className="dpk-press dpk-ghost dpk-rise"
                      style={{ animationDelay: `${i * 40}ms`, cursor: taken ? "default" : "pointer", flex: "none", display: "flex", alignItems: "center", gap: 12, minHeight: 60, padding: "8px 12px", border: 0, borderBottom: "1px solid #f1f2f6", background: "transparent", font: "inherit", textAlign: "left" }}
                    >
                      <span style={{ flex: "none", width: 36, height: 36, borderRadius: 11, display: "grid", placeItems: "center", background: t.tint, color: t.ink }}>
                        <KindIcon kind={r.kind} size={18} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3, color: "#1e2a5a", overflowWrap: "anywhere" }}>{r.name}</span>
                        <span style={{ fontSize: 12.5, lineHeight: 1.35, color: "#6a7282", overflowWrap: "anywhere" }}>{r.addr || "Address not listed"}</span>
                      </span>
                      <span style={{ flex: "none", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                        {r.kind ? <KindPill kind={r.kind} /> : null}
                        {taken ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 22, padding: "0 8px", borderRadius: 999, background: "#ecfdf5", color: "#007a55", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>
                            <Svg d="M5 12.5 10 17 19 7" size={12} />
                            {taken}
                          </span>
                        ) : null}
                        {r.dist ? <span style={{ fontSize: 11.5, color: "#6a7282", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{r.dist}</span> : null}
                      </span>
                    </button>
                  );
                })
              : null}
            {!search.busy && !search.failed && search.results && !res.length ? (
              <div style={MSG}>
                <span>No hospital or clinic found for “{q}”. Try another name or check the spelling.</span>
              </div>
            ) : null}
            {!search.busy && search.failed ? (
              <div style={MSG}>
                <span>Search isn’t available right now. Please try again.</span>
              </div>
            ) : null}
            {/* Google's attribution, as its policy asks: the words "Google
                Maps", untranslated, in the results' own box. */}
            {!search.busy && search.google && res.length ? (
              <div style={{ display: "flex", justifyContent: "flex-end", padding: "6px 12px 7px", background: "#fafbfc" }}>
                <span translate="no" style={{ fontFamily: "Roboto, Arial, sans-serif", fontSize: 12, fontWeight: 500, lineHeight: 1.2, color: "#5f6368", whiteSpace: "nowrap" }}>
                  Google Maps
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        {picked ? (
          <div role="list" aria-label="Picked locations" style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 2 }}>
            {edit.picks.map((p, j) => {
              const H = p.kind === "Hospital";
              const C = p.kind === "Clinic";
              const t = tone(p.kind);
              return (
                <div key={`${p.place}|${j}`} role="listitem" className="dpk-rise" style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 4px 12px 12px", border: "1px solid #e6e8f0", borderRadius: 16, background: "#fff", boxShadow: "0 1px 2px rgba(16,24,40,.04), 0 8px 18px -14px rgba(30,42,90,.28)" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                    <span aria-hidden="true" style={{ flex: "none", width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: t.tint, color: t.ink, transition: "background .2s,color .2s" }}>
                      {H || C ? <KindIcon kind={p.kind} size={19} /> : <Svg size={19}>{PIN_ICON}</Svg>}
                    </span>
                    <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3, paddingTop: 1 }}>
                      <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 8px" }}>
                        <span style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.3, color: "#1e2a5a", overflowWrap: "anywhere" }}>{p.place}</span>
                        <KindPill kind={p.kind} />
                      </span>
                      <span style={{ fontSize: 12.5, lineHeight: 1.4, color: "#6a7282", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.addr}</span>
                    </span>
                    <button type="button" onClick={() => onDrop(j)} aria-label={`Remove ${p.place}`} className="dpk-press dpk-ghost" style={{ flex: "none", width: 44, height: 44, margin: "-2px 0", display: "grid", placeItems: "center", border: 0, borderRadius: 12, background: "transparent", color: "#6a7282", cursor: "pointer" }}>
                      <Svg d="M6 6l12 12M18 6 6 18" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {!isNew && (edit.place || edit.addr) ? (
          <div aria-live="polite" style={{ display: "flex", alignItems: "flex-start", gap: 10, minHeight: 44, boxSizing: "border-box", padding: "11px 12px", borderRadius: 12, background: "#f7f8fb", border: "1px solid #eef0f5" }}>
            <span style={{ flex: "none", marginTop: 1, color: "#432dd7" }}>
              <Svg size={17}>{PIN_ICON}</Svg>
            </span>
            <span className="dpk-fade" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
              {edit.place ? (
                <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 8px" }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.3, color: "#1e2a5a", overflowWrap: "anywhere" }}>{edit.place}</span>
                  {edit.kind ? <KindPill kind={edit.kind} /> : null}
                </span>
              ) : null}
              <span style={{ fontSize: 13.5, fontWeight: edit.place ? 400 : 600, lineHeight: 1.4, color: edit.place ? "#4a5565" : "#1e2a5a", overflowWrap: "anywhere" }}>{edit.addr}</span>
            </span>
          </div>
        ) : null}
      </div>


      {error ? (
        <p role="alert" style={{ margin: "-6px 0 0", fontSize: 13, fontWeight: 500, lineHeight: 1.4, color: "#b42318" }}>
          {error}
        </p>
      ) : null}
      {/* Enter in the search box searches; it never saves. */}
      <button type="submit" hidden aria-hidden="true" tabIndex={-1} disabled />
    </form>
  );
}
