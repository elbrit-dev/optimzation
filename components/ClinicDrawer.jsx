import { useEffect, useRef, useState } from "react";
import { Drawer } from "@/design-system";
import { Camera, Check, Hospital, MapPin, Stethoscope, X } from "lucide-react";
import ClinicPickMap from "./ClinicPickMap";
import PharmacyPicker from "./PharmacyPicker";
import { gpsPlace, locateMe, nearbyClinics, pickPlace, placeById, reverseTown, searchPlaces } from "./doctorLocations";

/**
 * ClinicDrawer — "Add location" / "Edit <clinic>": a drawer from the bottom
 * in two steps.
 *
 *   1 · Clinic               opens on a starting spot, named in the search
 *                            box and centred on the map: the clinic being
 *                            edited, else the card's (photo's) address, else
 *                            the doctor's spot from ERP or the visits, else
 *                            the phone's location. The doctor's last 5 visits
 *                            are numbered pins. Clinics around the spot are
 *                            suggested (the edited one / the card's first).
 *                            One place is picked; only then are Clinic or
 *                            Hospital and patients a day (OPD) asked.
 *                            (16 Dec 2026, the user: one drawer for Add,
 *                            Edit and uploads.)
 *                            Once picked, the clinic's own map: a tap (or
 *                            "Use my location") moves its pin. Next.
 *   2 · Pharmacies           the pharmacies within 500 m on Google's map
 *                            (PharmacyPicker); the clinic pin stays put.
 *                            Back / Save. Edit opens on step 1 already
 *                            picked and saves (Update) from either step.
 *
 * The drawer only collects; the caller saves. Used by the doctor popup's
 * clinic cards ("+ Add", ✎) and by the Add doctor wizard's Locations step.
 *
 * Props
 *   open        shown or not
 *   title       "Add location", "Edit Lakshmi Polyclinic"
 *   doctorName  for "Use my current location" ("Dr X Clinic")
 *   initial     the locations to start with (Edit: one), each a draft:
 *                 { name, addr, kind, ll, pl, opd, att, out, pharmacies }
 *               With initial the drawer opens on step 1, already picked.
 *   query       start step 1 with this search typed (a place read from a photo)
 *   single      one place only (Edit)
 *   linked      place ids of pharmacies already linked to the doctor
 *   saveLabel   the last button's words ("Save", "Add location")
 *   busy        the caller is saving
 *   error       the caller's error, shown above the buttons
 *   onClose()   ✕, Cancel, the shade
 *   onDone(drafts)  the picked locations with their answers
 */

export const OPD_CHOICES = [["10", "10"], ["20", "20"], ["30", "30"], ["40", "40"], ["50", "50"], ["50+", "50+"]];

const CSS = `
.cdr{height:calc(100dvh - 8px);display:flex;flex-direction:column;background:#fff;border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(15,23,42,.18);color:#1e2a5a;font-family:Inter,ui-sans-serif,system-ui,sans-serif;padding-bottom:env(safe-area-inset-bottom)}
.cdr{width:100%;max-width:none}
@media (min-width:768px){.cdr{width:520px;max-width:520px;height:92vh;margin:0 auto}}
.cdr-strip{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x proximity;scroll-padding-inline:16px;padding:2px 2px 6px;margin:0 -16px;padding-left:16px;padding-right:16px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.cdr-strip::-webkit-scrollbar{display:none}
.cdr-card{flex:none;width:200px;scroll-snap-align:start;box-sizing:border-box;border:1px solid #eaecf0;border-radius:12px;padding:9px 10px;background:#fff;text-align:left;font:inherit;color:#1e2a5a;cursor:pointer;display:flex;flex-direction:column;gap:2px}
.cdr-card.lead{border-color:#1e2a5a;background:#f5f7fb}
.cdr-card b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdr-card small{font-size:11px;color:#667085;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdr-card .m{display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:11px;color:#667085}
.cdr-card .m u{text-decoration:none;font-weight:700;color:#1e2a5a;border:1px solid #d0d5dd;border-radius:8px;padding:3px 10px;font-size:11.5px}
.cdr-card .m u.on{background:#12805c;border-color:#12805c;color:#fff}
.cdr-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 16px 8px}
.cdr-fill{display:flex;flex-direction:column}
.cdr-fill>*{flex:none}
.cdr-steps{display:flex;gap:8px;padding:0 16px 10px}
.cdr-steps button{flex:1;display:flex;align-items:center;gap:7px;padding:7px 0 0;border:0;border-top:3px solid #e4e7ec;background:none;font:600 12.5px inherit;font-family:inherit;color:#98a2b3;cursor:pointer;text-align:left;-webkit-tap-highlight-color:transparent}
.cdr-steps button:disabled{cursor:default}
.cdr-steps i{font-style:normal;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;background:#f2f4f7;color:#98a2b3;flex:none}
.cdr-steps .on{color:#1e2a5a;border-color:#1e2a5a}.cdr-steps .on i{background:#1e2a5a;color:#fff}
.cdr-steps .ok{color:#12805c;border-color:#12805c}.cdr-steps .ok i{background:#12805c;color:#fff}
.cdr-in{width:100%;height:42px;border:1px solid #d0d5dd;border-radius:11px;padding:0 12px;font:400 14px inherit;font-family:inherit;color:#1e2a5a;box-sizing:border-box;outline:none}
.cdr-in:focus{border-color:#1e2a5a}
.cdr-res{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;border:0;border-top:1px solid #f2f4f7;background:none;text-align:left;cursor:pointer;font:inherit;color:#1e2a5a}
.cdr-res:disabled{opacity:.5;cursor:default}
.cdr-way{position:relative;display:flex;align-items:center;gap:9px;min-width:0;padding:9px 10px;border:1px solid #e4e7ec;border-radius:12px;background:#fff;color:#1e2a5a;text-align:left;cursor:pointer;font:inherit;box-sizing:border-box}
.cdr-way span{display:flex;flex-direction:column;min-width:0}
.cdr-way b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdr-way small{font-size:11px;color:#667085;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdr-way:disabled,.cdr-way[aria-disabled]{opacity:.55;cursor:default}
.cdr-x{scrollbar-width:none}.cdr-x::-webkit-scrollbar{display:none}
.cdr-card1{flex:none;height:42px;gap:6px;padding:0 11px;border-radius:11px}
.cdr-card1 b{font-size:12.5px}
.cdr-spin{flex:none;width:16px;height:16px;border-radius:50%;border:2px solid #d0d5dd;border-top-color:#1e2a5a;animation:cdrspin .8s linear infinite}
@keyframes cdrspin{to{transform:rotate(360deg)}}
.cdr-kind{display:flex;padding:2px;gap:2px;border-radius:8px;background:#f2f4f7}
.cdr-kind button{width:28px;height:22px;display:grid;place-items:center;padding:0;border:0;border-radius:6px;background:transparent;color:#667085;cursor:pointer;-webkit-tap-highlight-color:transparent}
.cdr-kind button.on{background:#1e2a5a;color:#fff;box-shadow:0 1px 2px rgba(16,24,40,.2)}
.cdr-btn{flex:1;height:44px;border-radius:12px;font:600 14px inherit;font-family:inherit;cursor:pointer;border:0}
.cdr-btn.g{flex:.55;background:#fff;border:1px solid #d0d5dd;color:#344054}
.cdr-btn.p{background:#1e2a5a;color:#fff}
.cdr-btn:disabled{opacity:.45;cursor:default}
.cdr-lbl{font-size:10.5px;font-weight:700;color:#667085;letter-spacing:.04em;margin:14px 0 6px}
.cdr-tab{border:0;background:none;padding:6px 10px;border-radius:8px;font:600 12px inherit;font-family:inherit;color:#667085;cursor:pointer;white-space:nowrap}
.cdr-tab.on{background:#eef1f8;color:#1e2a5a}
`;

const lc = (s) => String(s ?? "").trim().toLowerCase();
// A spot pinned on the map or "my location" has no name until the rep types
// one; till then it reads "Your pin on the map" (the user, 2026-12-16: not
// "Dr X Clinic", and "Custom location" wasn't clear).
const PIN_LABEL = "Your pin on the map";
const nameOf = (r) => String(r?.name ?? "").trim() || PIN_LABEL;

// The drawer's maps take most of the screen (the user, 2026-12-16): over
// half the height, 300 to 520 px.
const MAP_H = "max(300px, min(56vh, 520px))";
// The sheet's heights: half and full, dragged by the grab bar (the user,
// 2026-12-16); it opens full, a pull below half closes it.
const SNAPS = [0.5, 1];

function draftOf(r) {
  return {
    name: r.name,
    addr: r.addr || r.name || "",
    kind: r.kind === "Hospital" ? "Hospital" : "Clinic",
    ll: r.ll || null,
    pinned: !!r.pinned, // dropped by a tap on the map
    pl: { name: r.name, kind: r.kind === "Hospital" ? "Hospital" : "Clinic", line1: r.line1, line2: r.line2, street: r.street, city: r.city, state: r.state, pin: r.pin, ll: r.ll, placeId: r.placeId || "" },
    opd: "",
    att: false,
    out: false,
    pharmacies: [],
  };
}

/*
 * home       the doctor's known spot { ll, from: "erp" | "visits", visits } or
 *            null: step 1's map starts there with the clinics within 500 m
 *            as suggestions; the phone's location only when there is none.
 * homeBusy   that spot is still being read from ERP.
 */
export default function ClinicDrawer({ open, title = "Add location", doctorName = "", initial = null, query = "", single = false, linked = null, saveLabel = "Save", busy = false, error = "", home = null, homeBusy = false, fromLabel = "From card", cardPick = null, onClose, onDone }) {
  const [step, setStep] = useState(1);
  const [drafts, setDrafts] = useState([]);
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState("");
  const moveSeq = useRef(0); // the latest clinic-pin move (movePin)
  const stripRef = useRef(null); // the clinics row: back to its start (the pick) on a new pick
  // The search box opens holding the spot the map starts on (the clinic being
  // edited, the card's address, the visits' address, your location); only
  // what the person types searches.
  const [typed, setTyped] = useState(false);
  const [search, setSearch] = useState({ busy: false, failed: false, results: null });
  const [working, setWorking] = useState("");
  const [err, setErr] = useState("");
  const [replace, setReplace] = useState(-1); // kept for the footer; one clinic at a time
  // Google's clinics within 500 m of where the map starts.
  const [near, setNear] = useState({ busy: false, failed: false, list: null });
  // The card's (or photo's) address found on Google: { place, ll }.
  const [card, setCard] = useState({ busy: false, place: null });
  const here = useRef(null);
  // The phone's location, for the blue dot (only when there is nothing else).
  const [meLL, setMeLL] = useState(null);
  const asked = useRef(false);
  const seq = useRef(0);
  const timer = useRef(null);
  const gSession = useRef({ token: null });
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const editing = Array.isArray(initial) && initial.length ? { pharmacies: [], opd: "", att: false, out: false, ...initial[0] } : null;
  const editingNow = !!editing;

  const runSearch = (value) => {
    setQ(value);
    setTyped(true);
    clearTimeout(timer.current);
    const s = value.trim();
    const mine = ++seq.current;
    if (s.length < 3) {
      setSearch({ busy: false, failed: false, results: null });
      return;
    }
    setSearch((x) => ({ ...x, busy: true, failed: false }));
    timer.current = setTimeout(async () => {
      const r = await searchPlaces(s, here.current, gSession.current);
      if (!live.current || mine !== seq.current) return;
      setSearch({ busy: false, failed: !!r.failed, results: r.failed ? null : r.results });
    }, 350);
  };

  // A fresh start every time the drawer opens.
  useEffect(() => {
    if (!open) return;
    asked.current = false;
    // Editing starts on the clinic as it is (picked, with its type, OPD and
    // pharmacies), not on a new search (the user, 2026-12-16).
    setDrafts(editing ? [{ ...editing }] : []);
    setStep(1); // the type and patients a day are asked once a place is picked
    setTab(0);
    setQ(editing?.name || String(query || "").trim());
    setTyped(false);
    setSearch({ busy: false, failed: false, results: null });
    setWorking("");
    setErr("");
    setReplace(-1);
    setMeLL(null);
    setCard({ busy: false, place: null });
    // A card or photo: its address is found on Google and pinned; it is
    // listed first (not picked for the person).
    const s = String(query || "").trim();
    if (!editing && s.length >= 3) {
      setCard({ busy: true, place: null });
      (async () => {
        const r = await searchPlaces(s, null, gSession.current);
        const top = !r.failed && r.results?.length ? await pickPlace(r.results[0], gSession.current) : null;
        if (!live.current) return;
        setCard({ busy: false, place: top && Array.isArray(top.ll) ? top : null });
        if (!top) setErr("The address on the card isn't on Google. Pick a clinic below, search by name, or tap the map.");
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query]);

  // Where the map starts: the clinic being edited, else the card's address,
  // else the doctor's spot (ERP, else the visits); only with none of them,
  // the phone's spot.
  const origin = editing ? { ...editing, tag: "Editing" } : card.place ? { ...card.place, tag: fromLabel } : null;
  // Step 1 keeps one layout (the user, 2026-12-16): the pick stays in the
  // clinics row at the bottom as "✓ Picked", first; no jump to another view.
  const picked0 = drafts[0] || null;
  const lead = picked0 ? { ...picked0, tag: "Picked" } : origin;
  const known = origin?.ll || home?.ll || null;
  // The doctor's saved spot (a geo-tagged clinic or the doctor's own ERP
  // point) as a navy pin, matching "CLINICS NEAR THE CURRENT DOCTOR LOCATION"
  // (the user, 2026-12-16). Force visits already show as numbered pins.
  const docPin = !lead && home?.ll && (home.from === "clinic" || home.from === "erp") ? { ll: home.ll, label: "Current doctor location" } : null;
  const centre = known || meLL;
  const waiting = homeBusy || card.busy;
  const homeKey = centre ? centre.join(",") : waiting ? "busy" : "none";
  useEffect(() => {
    if (!open) return undefined;
    if (centre) {
      here.current = centre;
      setNear({ busy: true, failed: false, list: null });
      let dead = false;
      nearbyClinics(centre, 500).then((r) => {
        if (!dead && live.current) setNear({ busy: false, failed: !!r.failed, list: r.failed ? null : r.results });
      });
      return () => {
        dead = true;
      };
    }
    setNear({ busy: false, failed: false, list: null });
    if (!waiting && !asked.current) {
      asked.current = true;
      locateMe().then((ll) => {
        if (!ll || !live.current) return;
        here.current = ll;
        setMeLL(ll);
      });
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, homeKey]);

  // A new pick is the row's first card: the row slides back to show it.
  const pickName = drafts[0]?.name || "";
  useEffect(() => {
    stripRef.current?.scrollTo?.({ left: 0, behavior: "smooth" });
  }, [pickName]);

  // The map only starts there; the search box stays empty for the rep to
  // search (the user, 2026-12-16).
  const typedRef = useRef(false);
  typedRef.current = typed;

  useEffect(() => {
    if (!open) return;
    // Caught first (capture) and stopped there: Esc closes this drawer only,
    // not the Add doctor wizard or the popup underneath it.
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.stopPropagation();
      onClose?.();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const takenOf = () => "";

  // One clinic at a time: picking one shows it as one card, then its type and
  // patients a day are asked. Edit keeps what was entered for the clinic.
  const addDraft = (full) => {
    if (full?.tag === "Picked") {
      // Already the pick.
    } else if (full?.tag === "Editing" && editing) {
      setDrafts([{ ...editing }]);
    } else {
      const d = draftOf(full);
      if (full?.tag) d.from = full.tag;
      const was = editing;
      // A new place keeps the answers given (OPD); pharmacies were around
      // the old spot, so they are not carried.
      setDrafts([was ? { ...d, opd: was.opd, att: was.att, out: was.out } : d]);
    }
    setTab(0);
    setTyped(false);
    setSearch({ busy: false, failed: false, results: null });
  };

  const pick = async (r) => {
    seq.current += 1;
    clearTimeout(timer.current);
    setErr("");
    let full = r;
    if (r.google) {
      setWorking("Reading the place…");
      full = await pickPlace(r, gSession.current);
      if (!live.current) return;
      setWorking("");
      if (!full) {
        setErr("Couldn't read this place. Pick it again or try another.");
        return;
      }
    }
    addDraft(full);
  };

  const pickHere = async () => {
    if (working) return;
    setErr("");
    setWorking("Finding your location…");
    const ll = await locateMe({ precise: true });
    if (!live.current) return;
    if (!ll) {
      setWorking("");
      setErr("Location is off. Turn on location and try again.");
      return;
    }
    here.current = ll;
    setMeLL(ll);
    const pr = await reverseTown(ll);
    if (!live.current) return;
    setWorking("");
    const place = gpsPlace(doctorName, ll, pr);
    if (!place) {
      setErr("Couldn't find the town for this spot. Search the clinic by name instead.");
      return;
    }
    addDraft({ ...place, name: "" });
  };

  // A tap on the map: that spot becomes the clinic, its address read from
  // the map (lat, long and plus code go with it).
  const pinAt = async (ll) => {
    if (working) return;
    setErr("");
    setWorking("Reading the address here…");
    const pr = await reverseTown(ll);
    if (!live.current) return;
    setWorking("");
    const place = gpsPlace(doctorName, ll, pr);
    if (!place) {
      setErr("Couldn't read an address here. Tap closer to a road, or search the clinic by name.");
      return;
    }
    const named = String(query || "").split(",")[0].trim();
    addDraft({ ...place, name: named, pinned: true });
  };

  const upd = (i, patch) => {
    setDrafts((ds) => ds.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  };
  // The picked clinic's pin moved (dragged, or the map tapped): the new spot
  // is the clinic's lat / long. A Google place keeps its name and address; a
  // pin dropped on the map (or "Use my location") reads the address of the
  // new spot. Its name, type and the rest stay (the user, 2026-12-16).
  // The map's "Use my location" icon after a pick: the clinic moves to
  // where the phone is.
  const moveToMe = async () => {
    if (working) return;
    setErr("");
    setWorking("Finding your location…");
    const ll = await locateMe({ precise: true });
    if (!live.current) return;
    setWorking("");
    if (!ll) {
      setErr("Location is off. Turn on location and try again.");
      return;
    }
    here.current = ll;
    setMeLL(ll);
    movePin(ll);
  };
  const movePin = async (ll) => {
    const d = drafts[0];
    if (!d || !ll) return;
    const n = ++moveSeq.current;
    upd(0, { ll, pl: { ...d.pl, ll } });
    if (d.pl?.placeId) return;
    const pr = await reverseTown(ll);
    if (!live.current || n !== moveSeq.current) return;
    const p = pr ? gpsPlace(doctorName, ll, pr) : null;
    if (!p) return;
    setDrafts((ds) =>
      ds.map((x, k) =>
        k === 0
          ? { ...x, ll, addr: p.addr.replace(p.name, x.name), pl: { ...x.pl, ll, line1: p.line1, line2: p.line2, street: p.street, city: p.city, state: p.state, pin: p.pin } }
          : x,
      ),
    );
  };

  const cur = drafts[Math.min(tab, drafts.length - 1)];
  const curIx = Math.min(tab, drafts.length - 1);
  const shownErr = err || error;
  // Patients a day (OPD) is required for every place.
  const row = (r, i, tag = "", far = "") => (
    <button key={(r.placeId || r.name) + i} type="button" className="cdr-res" disabled={!!working} onClick={() => pick(r)} style={tag ? { border: "1px solid #1e2a5a", borderRadius: 12, padding: "10px 10px", background: "#f5f7fb", marginBottom: 6 } : undefined}>
      <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 8, background: tag ? "#e6eaf7" : "#f2f4f7", display: "grid", placeItems: "center", flex: "none", color: tag ? "#1e2a5a" : "#667085" }}><MapPin size={15} /></span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontSize: 13.5, fontWeight: 600 }}>
          {r.name}
          {tag ? <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, background: "#e6eaf7", color: "#1e2a5a", borderRadius: 5, padding: "1px 6px", verticalAlign: 1 }}>{tag}</span> : null}
        </span>
        <span style={{ display: "block", fontSize: 11.5, color: "#667085", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[r.kind || "Clinic", r.addr].filter(Boolean).join(" · ")}</span>
      </span>
      <span style={{ fontSize: 11, color: "#667085", flex: "none" }}>{far || r.dist || ""}</span>
    </button>
  );

  // The last 5 force visits (pins and the row under the map) only when the
  // map starts at the force visits (case 2); not when it starts at the
  // doctor's location or the phone's (the user, 2026-12-16).
  const recent = home?.from === "visits" && Array.isArray(home?.recent) ? home.recent : [];
  const picked = drafts[0] || null;
  const nearList = (near.list ?? []).filter((r) => !lead || lc(r.name) !== lc(lead.name));
  // Suggestions only with a map point (the user, 16 Dec 2026): a clinic with
  // no lat / long is left out; it can still be searched by name.
  const hasLL = (r) => !!r && Array.isArray(r.ll) && Number.isFinite(+r.ll[0]) && Number.isFinite(+r.ll[1]);
  const sugg = [lead, ...nearList].filter(hasLL);
  const nearTitle = editing ? "CLINICS NEAR THIS CLINIC" : card.place ? "CLINICS NEAR THIS ADDRESS" : home?.from === "clinic" || home?.from === "erp" ? "CLINICS NEAR THE CURRENT DOCTOR LOCATION" : home?.ll ? "CLINICS NEAR THE FORCE VISIT" : "CLINICS NEAR YOU";
  const dShort = (d) => {
    const t = new Date(`${d}T00:00:00`);
    // "3 Sep", not en-IN's "3 Sept": the five visits fit on one line.
    return Number.isNaN(t.getTime()) ? d : `${t.getDate()} ${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[t.getMonth()]}`;
  };

  // The editing clinic stays in the row (second) once another is picked.
  const stripList = [lead, ...(picked && origin && lc(origin.name) !== lc(picked.name) ? [origin] : []), ...nearList.filter((r) => !picked || lc(r.name) !== lc(picked.name))].filter((r) => r && (r.tag === "Picked" || hasLL(r)));
  const spotList = stripList.filter((r) => r.tag !== "Picked" && Array.isArray(r.ll));
  // A tap on the map: with a pick, its pin moves there (name kept); without
  // one, that spot becomes the clinic.
  // A Google clinic is where Google says: a tap elsewhere pins a new spot
  // (it doesn't drag the Google clinic's name along). A spot pinned on the map
  // (or "my location") moves with each tap, keeping its name.
  const ownSpot = !!picked && !picked.pl?.placeId;
  const tapMap = (ll) => {
    if (!picked || !ownSpot) return pinAt(ll);
    if (picked.ll) return movePin(ll);
    upd(0, { ll, pinned: true, pl: { ...picked.pl, ll } });
  };
  // A tap on Google's own icon for a place: a hospital / clinic is picked as
  // it is on Google (the user, 2026-12-16: tapping KMCH didn't pick it); any
  // other place (a shop, a temple) only pins that spot, like a plain tap.
  const tapPoi = async (id, ll) => {
    if (working) return;
    setErr("");
    setWorking("Reading the place…");
    const p = await placeById(id);
    if (!live.current) return;
    setWorking("");
    if (p?.health) {
      seq.current += 1;
      addDraft(p);
      return;
    }
    if (ll) tapMap(ll);
  };
  const kindToggle = picked ? (
    <div role="radiogroup" aria-label={`${nameOf(picked)} is a`} className="cdr-kind">
      {[
        ["Clinic", Stethoscope],
        ["Hospital", Hospital],
      ].map(([k, Icon]) => (
        <button key={k} type="button" role="radio" aria-checked={picked.kind === k} aria-label={k} title={k} className={picked.kind === k ? "on" : ""} onClick={() => upd(0, { kind: k, pl: { ...picked.pl, kind: k } })}>
          <Icon size={13} aria-hidden="true" />
        </button>
      ))}
    </div>
  ) : null;

  // While a search is typed, its results sit right under the box and the map
  // steps aside, so the keyboard never covers them (the user, 2026-12-16).
  const searching = Boolean(typed && q.trim());
  const stepOne = (
    <>
      <div style={{ position: "relative" }}>
        <input
          className="cdr-in"
          value={q}
          onChange={(e) => runSearch(e.target.value)}
          onFocus={(e) => !typed && e.target.select()}
          placeholder="Search hospital or clinic"
          aria-label="Search hospital or clinic"
          autoComplete="off"
          style={{ paddingRight: 36 }}
        />
        {q ? (
          <button type="button" aria-label="Clear the search" onClick={() => (setQ(""), setTyped(true), setSearch({ busy: false, failed: false, results: null }))} style={{ position: "absolute", right: 4, top: 4, width: 34, height: 34, border: 0, background: "none", color: "#98a2b3", cursor: "pointer", display: "grid", placeItems: "center" }}>
            <X size={16} />
          </button>
        ) : null}
      </div>
      {searching ? (
        <div style={{ marginTop: 4 }}>
          {search.busy ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Searching…</div> : null}
          {search.failed ? <div style={{ fontSize: 12.5, color: "#b42318", padding: "6px 2px" }}>Couldn&apos;t search. Check the connection and try again.</div> : null}
          {search.results && !search.results.length ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Nothing found. Try another name, or clear the search and tap the map where the clinic is.</div> : null}
          {(search.results ?? []).map((r, i) => row(r, i))}
        </div>
      ) : (
      <>
      <ClinicPickMap
        onLocate={picked?.ll && ownSpot ? moveToMe : pickHere}
        locating={!!working}
        home={docPin}
        me={known ? null : meLL}
        visits={recent}
        focus={picked?.ll || known}
        picks={picked?.ll ? [{ name: nameOf(picked), ll: picked.ll }] : []}
        spots={spotList.map((r) => ({ name: r.tag ? `${r.name} · ${r.tag}` : r.name, ll: r.ll, r }))}
        onSpot={(i) => spotList[i] && pick(spotList[i])}
        onPin={tapMap}
        onPoi={tapPoi}
        hint={picked ? (!picked.ll ? "Tap the map where the clinic is" : ownSpot ? "Tap the map to move the pin, or tap a clinic" : "Tap a clinic, or tap the map to pin a spot") : ""}
        fill
      />
      {waiting && !centre ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Finding where the doctor is…</div> : null}
      {recent.length ? (
        // The label and the visits on one line, sliding sideways if they
        // don't fit (the user, 2026-12-16).
        <div className="cdr-x" style={{ display: "flex", alignItems: "center", gap: 4, margin: "6px 0 2px", overflowX: "auto", whiteSpace: "nowrap" }}>
          <span style={{ flex: "none", fontSize: 12, color: "#475467", paddingRight: 2 }}>Last {recent.length} force visit{recent.length === 1 ? "" : "s"}</span>
          {recent.map((v, i) => (
            <span key={i} style={{ flex: "none", fontSize: 11, background: "#f2f4f7", borderRadius: 6, padding: "3px 5px", color: "#344054" }}>
              <b style={{ color: "#1e2a5a" }}>{i + 1}</b>·{dShort(v.date)}
            </span>
          ))}
        </div>
      ) : !waiting && !known && meLL && !picked ? (
        <div style={{ fontSize: 12, color: "#475467", padding: "4px 2px 0" }}>No visits or location for this doctor yet · showing your location</div>
      ) : null}
      </>
      )}
      {working ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>{working}</div> : null}
      {searching ? null : centre || picked ? (
        <>
          {/* The row's heading, and with a pick its type as two icons on the right. */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: "12px 0 6px" }}>
            <div className="cdr-lbl" style={{ margin: 0 }}>{picked ? "PICKED · OR PICK ANOTHER" : nearTitle}</div>
            {kindToggle}
          </div>
          <div className="cdr-strip" role="group" aria-label="Clinics nearby" ref={stripRef}>
            {stripList.map((r, i) => (
              <button key={(r.placeId || r.name) + i} type="button" className={"cdr-card" + (r.tag === "Picked" ? " lead" : "")} disabled={!!working} onClick={() => pick(r)} title={`${nameOf(r)} · ${r.addr || ""}`}>
                <b style={String(r.name ?? "").trim() ? undefined : { color: "#d92d20" }}>
                  {String(r.name ?? "").trim() ? r.name : (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <MapPin size={13} strokeWidth={2.5} aria-hidden="true" style={{ flex: "none" }} />
                      {PIN_LABEL}
                    </span>
                  )}
                  {r.tag && r.tag !== "Picked" ? <span style={{ marginLeft: 5, fontSize: 9.5, fontWeight: 700, background: "#e6eaf7", borderRadius: 4, padding: "1px 5px" }}>{r.tag}</span> : null}
                </b>
                <small>{[r.kind || "Clinic", r.addr].filter(Boolean).join(" · ")}</small>
                <span className="m">
                  <span>{r.tag === "Picked" ? "" : r.tag === "Editing" ? "here" : r.dist || ""}</span>
                  {r.tag === "Picked" ? <u className="on" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Check size={12} strokeWidth={3} aria-hidden="true" />Picked</u> : <u>Pick</u>}
                </span>
              </button>
            ))}
          </div>
          {ownSpot ? (
            // Your own pin: the rep names the place (it goes to ERP as the
            // clinic / hospital name).
            <label style={{ display: "block", marginTop: 8 }}>
              <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#344054", marginBottom: 4 }}>
                Name of this {picked.kind === "Hospital" ? "hospital" : "clinic"} <span style={{ color: "#d92d20" }}>*</span>
              </span>
              <input
                className="cdr-in"
                value={picked.name || ""}
                onChange={(e) => upd(0, { name: e.target.value, pl: { ...picked.pl, name: e.target.value } })}
                placeholder={picked.kind === "Hospital" ? "e.g. Sri Ram Hospital" : "e.g. Sri Ram Clinic"}
                autoComplete="off"
                style={{ height: 40 }}
              />
            </label>
          ) : null}
          {near.busy ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Finding clinics within 500 m…</div> : null}
          {!near.busy && !stripList.length && (near.failed || near.list) ? (
            <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>No clinic or hospital on Google within 500 m. Search by name, or tap the map where the clinic is.</div>
          ) : null}
        </>
      ) : null}
    </>
  );

  // Step 2 · the pharmacies around the clinic. The clinic stays where step 1
  // put it (no dragging here); Back or the "1 Clinic" step goes back to step 1.
  // No clinic card on top (the user, 2026-12-16): the map's red pin is it.
  const stepTwo = picked ? (
    <>
      {/* The "PHARMACIES NEARBY · 20 WITHIN 500 M" heading is the picker's own (it knows the count). */}
      <PharmacyPicker key={picked.ll ? picked.ll.join(",") : "none"} center={picked.ll} name={nameOf(picked)} picked={picked.pharmacies} linked={linked} heading fill={!!picked.ll} mapH={MAP_H} onChange={(ph) => upd(0, { pharmacies: ph })} />
    </>
  ) : null;

  // Next takes the pick (or the one kept after "Change") to the pharmacies.
  const nextPick = picked;
  const named = !!String(nextPick?.name ?? "").trim();
  const canNext = !!nextPick?.ll && named;
  const goNext = () => {
    if (!canNext) return;
    setStep(2);
  };
  const save = () => picked && onDone?.(drafts);
  const onTwo = step === 2 && !!picked;
  const nPh = (nextPick?.pharmacies ?? []).length;

  const stepper = (
    <div className="cdr-steps" role="tablist" aria-label="Steps">
      <button type="button" role="tab" aria-selected={!onTwo} className={!onTwo ? "on" : nextPick ? "ok" : ""} onClick={() => setStep(1)}>
        <i>{!onTwo || !nextPick ? "1" : <Check size={11} strokeWidth={3} aria-hidden="true" />}</i>
        <span>Clinic</span>
      </button>
      <button type="button" role="tab" aria-selected={onTwo} className={onTwo ? "on" : ""} disabled={!canNext} onClick={goNext}>
        <i>2</i>
        <span>Pharmacies{nPh ? ` · ${nPh}` : ""}</span>
      </button>
    </div>
  );

  // Add: Cancel | Next → Back | Save. Edit can save from either step:
  // Pharmacies | Update → Back | Update (the user, 2026-12-16).
  const footer = onTwo ? (
    <>
      <button type="button" className="cdr-btn g" onClick={() => setStep(1)} disabled={busy}>
        Back
      </button>
      <button type="button" className="cdr-btn p" disabled={busy} onClick={save}>
        {busy ? "Saving…" : saveLabel}
      </button>
    </>
  ) : editingNow ? (
    <>
      <button type="button" className="cdr-btn g" onClick={goNext} disabled={busy || !canNext}>
        Pharmacies{nPh ? ` · ${nPh}` : ""}
      </button>
      <button type="button" className="cdr-btn p" disabled={busy || !nextPick || !named} onClick={save}>
        {busy ? "Saving…" : saveLabel}
      </button>
    </>
  ) : (
    <>
      <button type="button" className="cdr-btn g" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button type="button" className="cdr-btn p" disabled={busy || !canNext} onClick={goNext}>
        {!nextPick ? "Pick a clinic" : !nextPick.ll ? "Tap the map first" : !named ? "Type the name" : "Next · Pharmacies"}
      </button>
    </>
  );

  // The design system's Drawer (the doctor popup's own sheet): the grab bar
  // and a pull down close it, as do the scrim, Escape and back; it stacks on
  // the popup (the user, 2026-12-16). The maps don't pull it
  // (data-base-ui-swipe-ignore on them).
  return (
    <Drawer.Root open onOpenChange={(next) => { if (!next && !busy) onClose?.(); }} side="bottom" backName="clinic-drawer" snapPoints={SNAPS} defaultSnapPoint={1}>
      <Drawer.Portal>
        <Drawer.Backdrop className="bg-[rgba(15,23,42,.38)]" />
        <Drawer.Viewport>
          <Drawer.Popup aria-label={title} className="cdr box-border outline-none">
            <style>{CSS}</style>
            <Drawer.Handle className="mx-auto mt-2 mb-1.5 h-1 w-10 rounded bg-[#d0d5dd]" />
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 16px 8px" }}>
              <Drawer.Title render={<b />} style={{ margin: 0, fontSize: 15.5, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {title}
              </Drawer.Title>
              <span style={{ marginLeft: "auto" }} />
              <button type="button" onClick={onClose} disabled={busy} aria-label="Close" style={{ border: 0, background: "none", color: "#475467", cursor: "pointer", marginLeft: 2, width: 36, height: 36, display: "grid", placeItems: "center" }}>
                <X size={20} />
              </button>
            </div>
            {stepper}
            {/* Each step's map fills what the rest leaves, so the drawer doesn't
                scroll (the user, 2026-12-16). */}
            <div className={"cdr-body" + (!onTwo || picked.ll ? " cdr-fill" : "")}>{onTwo ? stepTwo : stepOne}</div>
            {shownErr ? <div style={{ padding: "6px 16px 0", fontSize: 12, color: "#b42318" }}>{shownErr}</div> : null}
            <div style={{ display: "flex", gap: 10, padding: "8px 16px 14px", borderTop: "1px solid #edf0f5" }}>{footer}</div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
