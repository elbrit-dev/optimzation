import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, LocateFixed, MapPin, X } from "lucide-react";
import ClinicPickMap from "./ClinicPickMap";
import PharmacyPicker from "./PharmacyPicker";
import { gpsPlace, locateMe, nearbyClinics, pickPlace, reverseTown, searchPlaces } from "./doctorLocations";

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
 *   2 · Pharmacies nearby    for each picked place: the pharmacy set-up
 *                            (attached / outside) and the pharmacies within
 *                            500 m on Google's map (PharmacyPicker).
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
 *               With initial the drawer opens at step 2.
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
@keyframes cdrIn{from{transform:translateY(100%)}to{transform:none}}
@keyframes cdrFade{from{opacity:0}to{opacity:1}}
.cdr-shade{position:fixed;inset:0;z-index:1400;background:rgba(15,23,42,.38);animation:cdrFade .2s ease both}
.cdr{position:fixed;left:0;right:0;bottom:0;z-index:1401;max-height:92vh;display:flex;flex-direction:column;background:#fff;border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(15,23,42,.18);color:#1e2a5a;font-family:inherit;animation:cdrIn .28s cubic-bezier(.22,1,.36,1) both;padding-bottom:env(safe-area-inset-bottom)}
@media (min-width:768px){.cdr{left:50%;right:auto;width:520px;transform:translateX(-50%);animation:cdrFade .2s ease both}}
.cdr-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 16px 8px}
.cdr-steps{display:flex;gap:6px;padding:0 16px 10px}
.cdr-steps div{flex:1;font-size:10.5px;font-weight:600;color:#98a2b3;border-top:3px solid #e4e7ec;padding-top:5px}
.cdr-steps div.on{color:#1e2a5a;border-color:#1e2a5a}.cdr-steps div.ok{color:#12805c;border-color:#12805c}
.cdr-in{width:100%;height:42px;border:1px solid #d0d5dd;border-radius:11px;padding:0 12px;font:400 14px inherit;font-family:inherit;color:#1e2a5a;box-sizing:border-box;outline:none}
.cdr-in:focus{border-color:#1e2a5a}
.cdr-res{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;border:0;border-top:1px solid #f2f4f7;background:none;text-align:left;cursor:pointer;font:inherit;color:#1e2a5a}
.cdr-res:disabled{opacity:.5;cursor:default}
.cdr-chip{border:1px solid #d0d5dd;background:#fff;border-radius:999px;padding:5px 12px;font:600 12px inherit;font-family:inherit;color:#1e2a5a;cursor:pointer}
.cdr-chip.on{background:#1e2a5a;border-color:#1e2a5a;color:#fff}
.cdr-btn{flex:1;height:44px;border-radius:12px;font:600 14px inherit;font-family:inherit;cursor:pointer;border:0}
.cdr-btn.g{flex:.55;background:#fff;border:1px solid #d0d5dd;color:#344054}
.cdr-btn.p{background:#1e2a5a;color:#fff}
.cdr-btn:disabled{opacity:.45;cursor:default}
.cdr-lbl{font-size:10.5px;font-weight:700;color:#667085;letter-spacing:.04em;margin:14px 0 6px}
.cdr-tab{border:0;background:none;padding:6px 10px;border-radius:8px;font:600 12px inherit;font-family:inherit;color:#667085;cursor:pointer;white-space:nowrap}
.cdr-tab.on{background:#eef1f8;color:#1e2a5a}
`;

const lc = (s) => String(s ?? "").trim().toLowerCase();

function draftOf(r) {
  return {
    name: r.name,
    addr: r.addr || r.name,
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
export default function ClinicDrawer({ open, title = "Add location", doctorName = "", initial = null, query = "", single = false, linked = null, saveLabel = "Save", busy = false, error = "", home = null, homeBusy = false, fromLabel = "From card", onClose, onDone }) {
  const [step, setStep] = useState(1);
  const [drafts, setDrafts] = useState([]);
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState("");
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
    setDrafts([]);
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
  }, [open]);

  // Where the map starts: the clinic being edited, else the card's address,
  // else the doctor's spot (ERP, else the visits); only with none of them,
  // the phone's spot.
  const lead = editing ? { ...editing, tag: "Editing" } : card.place ? { ...card.place, tag: fromLabel } : null;
  const known = lead?.ll || home?.ll || null;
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

  // The search box shows the address of where the map starts (Add without a
  // card): the visits' address, or "Your location · …".
  const spotKey = !editing && !card.place && !String(query || "").trim() && centre ? centre.join(",") + (known ? "" : "|me") : "";
  useEffect(() => {
    if (!open || !spotKey) return undefined;
    let dead = false;
    reverseTown(centre).then((pr) => {
      if (dead || !live.current) return;
      const p = pr ? gpsPlace(doctorName, centre, pr) : null;
      const where = p ? String(p.addr || "").replace(new RegExp(`^${String(p.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},?\\s*`), "") : "";
      if (!where) return;
      setQ((cur) => (typedRef.current ? cur : known ? where : `Your location · ${where}`));
    });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, spotKey]);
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
    if (full?.tag === "Editing" && editing) {
      setDrafts([{ ...editing }]);
    } else {
      const d = draftOf(full);
      if (full?.tag) d.from = full.tag;
      setDrafts([editing ? { ...d, opd: editing.opd, att: editing.att, out: editing.out } : d]);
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
    addDraft(place);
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
    addDraft({ ...place, ...(named ? { name: named } : null), pinned: true });
  };

  const upd = (i, patch) => {
    setDrafts((ds) => ds.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  };
  const unpick = () => {
    setDrafts([]);
    setStep(1);
    setErr("");
  };

  const cur = drafts[Math.min(tab, drafts.length - 1)];
  const curIx = Math.min(tab, drafts.length - 1);
  const nPh = drafts.reduce((n, d) => n + d.pharmacies.length, 0);
  const shownErr = err || error;
  // Patients a day (OPD) is required for every place.
  const noOpd = drafts.find((d) => !d.opd);

  const steps = (
    <div className="cdr-steps">
      <div className={step === 1 ? "on" : "ok"}>{step === 1 ? "1 · Clinic" : <><Check size={11} strokeWidth={3} aria-hidden="true" style={{ verticalAlign: "-1px" }} /> Clinic</>}</div>
      <div className={step === 2 ? "on" : ""}>2 · Pharmacies nearby</div>
    </div>
  );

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

  const recent = Array.isArray(home?.recent) ? home.recent : [];
  const picked = drafts[0] && step === 1 ? drafts[0] : null;
  const nearList = (near.list ?? []).filter((r) => !lead || lc(r.name) !== lc(lead.name));
  const nearTitle = editing ? "CLINICS NEAR THIS CLINIC" : card.place ? "CLINICS NEAR THIS ADDRESS" : home?.ll ? "CLINICS NEAR THE VISITS" : "CLINICS NEAR YOU";
  const dShort = (d) => {
    const t = new Date(`${d}T00:00:00`);
    return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  };

  const stepOne = picked ? (
    // Picked: the place as one card with Change, then its type and OPD.
    <>
      <ClinicPickMap me={null} visits={null} picks={[picked].filter((d) => d.ll)} onPin={pinAt} height={150} />
      <div className="cdr-lbl">PICKED</div>
      <div style={{ border: "1px solid #edf0f5", borderRadius: 12, padding: "10px 11px", display: "flex", gap: 9, alignItems: "center" }}>
        <MapPin size={16} aria-hidden="true" style={{ color: "#d92d20", flex: "none" }} />
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: "block", fontSize: 13.5, fontWeight: 700 }}>
            {picked.name}
            {picked.from ? <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, background: "#f2f4f7", color: "#475467", borderRadius: 5, padding: "1px 6px", verticalAlign: 1 }}>{picked.from}</span> : null}
          </span>
          <span style={{ display: "block", fontSize: 11.5, color: "#667085" }}>
            {picked.kind} · {picked.addr}
          </span>
        </span>
        <button type="button" onClick={unpick} style={{ border: 0, background: "none", fontSize: 12, fontWeight: 600, color: "#475467", textDecoration: "underline", cursor: "pointer", flex: "none" }}>
          Change
        </button>
      </div>
      <div className="cdr-lbl">
        CLINIC OR HOSPITAL <span style={{ color: "#b42318" }}>*</span>
      </div>
      <div role="radiogroup" aria-label={`${picked.name} is a`} style={{ display: "flex", gap: 6 }}>
        {["Clinic", "Hospital"].map((k) => (
          <button key={k} type="button" role="radio" aria-checked={picked.kind === k} className={"cdr-chip" + (picked.kind === k ? " on" : "")} onClick={() => upd(0, { kind: k, pl: { ...picked.pl, kind: k } })}>
            {k}
          </button>
        ))}
      </div>
      <div className="cdr-lbl">
        PATIENTS A DAY (OPD) <span style={{ color: "#b42318" }}>*</span>
      </div>
      <div role="radiogroup" aria-label={`Patients a day at ${picked.name}`} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {OPD_CHOICES.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={picked.opd === v} className={"cdr-chip" + (picked.opd === v ? " on" : "")} onClick={() => upd(0, { opd: v })}>
            {l}
          </button>
        ))}
      </div>
    </>
  ) : (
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
      <button type="button" className="cdr-res" style={{ borderTop: 0, fontWeight: 600, fontSize: 13 }} onClick={pickHere} disabled={!!working}>
        <LocateFixed size={16} aria-hidden="true" /> Use my current location
      </button>
      <ClinicPickMap
        me={known ? null : meLL}
        visits={recent}
        focus={known}
        picks={lead && Array.isArray(lead.ll) ? [{ name: lead.tag, ll: lead.ll }] : []}
        onPin={pinAt}
      />
      {waiting && !centre ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Finding where the doctor is…</div> : null}
      {recent.length ? (
        <>
          <div style={{ fontSize: 12, color: "#475467", padding: "4px 2px 0" }}>Last {recent.length} visit{recent.length === 1 ? "" : "s"}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "6px 0 2px" }}>
            {recent.map((v, i) => (
              <span key={i} style={{ fontSize: 11.5, background: "#f2f4f7", borderRadius: 6, padding: "3px 7px", color: "#344054" }}>
                <b style={{ color: "#1e2a5a" }}>{i + 1}</b> · {dShort(v.date)}
              </span>
            ))}
          </div>
        </>
      ) : !waiting && !known && meLL ? (
        <div style={{ fontSize: 12, color: "#475467", padding: "4px 2px 0" }}>No visits or location for this doctor yet · showing your location</div>
      ) : null}
      {working ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>{working}</div> : null}
      {typed && q.trim() ? (
        <>
          {search.busy ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Searching…</div> : null}
          {search.failed ? <div style={{ fontSize: 12.5, color: "#b42318", padding: "6px 2px" }}>Couldn&apos;t search. Check the connection and try again.</div> : null}
          {search.results && !search.results.length ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Nothing found. Try another name, or tap the map where the clinic is.</div> : null}
          {(search.results ?? []).map((r, i) => row(r, i))}
        </>
      ) : centre ? (
        <>
          <div className="cdr-lbl">{nearTitle}</div>
          {lead ? row(lead, "lead", lead.tag, editing ? "here" : "") : null}
          {near.busy ? <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>Finding clinics within 500 m…</div> : null}
          {!near.busy && !lead && (near.failed || (near.list && !nearList.length)) ? (
            <div style={{ fontSize: 12.5, color: "#667085", padding: "6px 2px" }}>No clinic or hospital on Google within 500 m. Search by name, or tap the map where the clinic is.</div>
          ) : null}
          {nearList.map((r, i) => row(r, i))}
        </>
      ) : null}
    </>
  );

  const stepTwo = cur ? (
    <>
      {drafts.length > 1 ? (
        <div style={{ display: "flex", gap: 4, overflowX: "auto", paddingBottom: 8 }} role="tablist">
          {drafts.map((d, i) => (
            <button key={d.name + i} type="button" role="tab" aria-selected={i === curIx} className={"cdr-tab" + (i === curIx ? " on" : "")} onClick={() => setTab(i)}>
              {i + 1} · {d.name}
            </button>
          ))}
        </div>
      ) : null}
      <div style={{ border: "1px solid #edf0f5", borderRadius: 12, padding: "9px 11px", display: "flex", gap: 9, alignItems: "center" }}>
        <MapPin size={16} aria-hidden="true" style={{ color: "#d92d20", flex: "none" }} />
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: "block", fontSize: 13.5, fontWeight: 700 }}>{cur.name}</span>
          <span style={{ display: "block", fontSize: 11.5, color: "#667085" }}>
            {cur.kind} · {cur.addr}
          </span>
        </span>
        <button
          type="button"
          onClick={unpick}
          style={{ border: 0, background: "none", fontSize: 12, fontWeight: 600, color: "#475467", textDecoration: "underline", cursor: "pointer" }}
        >
          Change
        </button>
      </div>

      <div className="cdr-lbl">PHARMACY SET-UP</div>
      {cur.kind === "Hospital" ? (
        <div style={{ fontSize: 12.5, color: "#475467" }}>Pharmacy is attached at the hospital</div>
      ) : (
        <div role="radiogroup" aria-label="Pharmacy set-up" style={{ display: "flex", gap: 6 }}>
          {/* One or the other, not both. */}
          <button type="button" role="radio" aria-checked={!!cur.att && !cur.out} className={"cdr-chip" + (cur.att && !cur.out ? " on" : "")} onClick={() => upd(curIx, { att: true, out: false })}>
            Attached
          </button>
          <button type="button" role="radio" aria-checked={!!cur.out && !cur.att} className={"cdr-chip" + (cur.out && !cur.att ? " on" : "")} onClick={() => upd(curIx, { att: false, out: true })}>
            Outside
          </button>
        </div>
      )}

      <div className="cdr-lbl">PHARMACIES NEARBY (OPTIONAL)</div>
      <PharmacyPicker key={curIx + "|" + (cur.ll ? cur.ll.join(",") : "none")} center={cur.ll} name={cur.name} picked={cur.pharmacies} linked={linked} onChange={(ph) => upd(curIx, { pharmacies: ph })} />
    </>
  ) : null;

  const footer =
    step === 1 ? (
      <>
        <button type="button" className="cdr-btn g" onClick={replace >= 0 ? () => (setReplace(-1), setStep(2)) : onClose}>
          {replace >= 0 ? "Back" : "Cancel"}
        </button>
        <button type="button" className="cdr-btn p" disabled={!drafts.length || replace >= 0 || !!noOpd} onClick={() => setStep(2)}>
          {!drafts.length ? "Pick a clinic" : noOpd ? "Pick patients a day" : "Next · Pharmacies"}
        </button>
      </>
    ) : (
      <>
        <button type="button" className="cdr-btn g" onClick={() => setStep(1)} disabled={busy}>
          Back
        </button>
        <button type="button" className="cdr-btn p" disabled={busy || !drafts.length || !!noOpd} onClick={() => onDone?.(drafts)}>
          {busy ? "Saving…" : noOpd ? (drafts.length > 1 ? `Pick patients a day · ${noOpd.name || "a place"}` : "Pick patients a day") : nPh ? `${saveLabel} · ${nPh} ${nPh === 1 ? "pharmacy" : "pharmacies"}` : saveLabel}
        </button>
      </>
    );

  return createPortal(
    <>
      <style>{CSS}</style>
      <div className="cdr-shade" onClick={busy ? undefined : onClose} />
      <div className="cdr" role="dialog" aria-modal="true" aria-label={title}>
        <div style={{ width: 40, height: 4, borderRadius: 3, background: "#d0d5dd", margin: "8px auto 6px" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 16px 8px" }}>
          <b style={{ fontSize: 15.5, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</b>
          <span style={{ marginLeft: "auto", flex: "none", whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: "#667085" }}>Step {step} of 2</span>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" style={{ border: 0, background: "none", color: "#475467", cursor: "pointer", marginLeft: 2, width: 36, height: 36, display: "grid", placeItems: "center" }}>
            <X size={20} />
          </button>
        </div>
        {steps}
        <div className="cdr-body">{step === 1 ? stepOne : stepTwo}</div>
        {shownErr ? <div style={{ padding: "6px 16px 0", fontSize: 12, color: "#b42318" }}>{shownErr}</div> : null}
        <div style={{ display: "flex", gap: 10, padding: "8px 16px 14px", borderTop: "1px solid #edf0f5" }}>{footer}</div>
      </div>
    </>,
    document.body,
  );
}
