import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SPECS } from "./addDoctorForm";

/**
 * DoctorVisitingCard -- the doctor popup's visiting card.
 *
 *   - VisitingCardButton: the design's "Visiting card" button in the popup's
 *     footer, beside "Doctor detail" (main.dc.html, `cl.vcNeed`). It opens the
 *     phone's own picker: take a photo or choose one. Shown only while the
 *     doctor has no card.
 *   - VisitingCardRow: once there is a card, its photo in the popup's details;
 *     a tap shows it full screen.
 *
 * Uploading a card: it is READ first (checkCard) and the doctor's main name
 * must be on it (cardNameMatches); a card that can't be read, or is someone
 * else's, is refused and nothing is sent. On a match the rep checks the
 * details read from the card (VisitingCardConfirm) and sends exactly those for
 * approval as one ERP "Visiting Cards" request (sendCheckedCard), with the
 * photo as a private ERP file and its fingerprints. Nothing is written to the
 * doctor itself. With the popup's switch off: "Demo – not saved".
 */

/* ------------------------------------------------------- the name check */

/** "Dr. K. Balasubramanian" -> ["balasubramanian"]: words of 3+ letters, no Dr. */
function nameWords(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\bdr\b\.?/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/** Edit distance, stopping early above `max`. */
function within(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/**
 * Is the card this doctor's? The doctor's MAIN name (the longest word, Dr,
 * dots and initials ignored) must be on the card, in any order, allowing one
 * letter's slip. "Bala Subramanian" on the card also matches
 * "Balasubramanian". A doctor whose ERP name has no word of 3+ letters
 * ("Dr A K") must have exactly those letters on the card.
 */
export function cardNameMatches(doctorName, cardName) {
  const mine = nameWords(doctorName);
  const theirs = nameWords(cardName);
  if (!mine.length) {
    const a = String(doctorName || "").toLowerCase().replace(/\bdr\b|[^a-z]/g, "");
    const b = String(cardName || "").toLowerCase().replace(/\bdr\b|[^a-z]/g, "");
    return Boolean(a) && a === b;
  }
  if (!theirs.length) return false;
  const main = mine.reduce((x, y) => (y.length > x.length ? y : x));
  // Letters a misread may get wrong (Levenshtein): 0 under 5, 1 from 5, 2 from 9
  // ("Balasubramanian" read as "Balasubramaniyam"). The server script
  // (doctor_card_save.py name_matches) checks the same way.
  const slip = main.length >= 9 ? 2 : main.length >= 5 ? 1 : 0;
  if (theirs.some((w) => within(main, w, slip))) return true;
  // The main name written as two words on the card ("Bala Subramanian").
  for (let i = 0; i + 1 < theirs.length; i += 1) {
    if (within(main, theirs[i] + theirs[i + 1], slip)) return true;
  }
  // Two of the doctor's words written as one on the card ("Senthil Kumar"
  // as "Senthilkumar").
  for (let i = 0; i + 1 < mine.length; i += 1) {
    const two = mine[i] + mine[i + 1];
    if (theirs.some((w) => within(two, w, two.length >= 9 ? 2 : 1))) return true;
  }
  return false;
}

/* ------------------------------------------------------ read, then send */

/**
 * Read an existing doctor's card and check it is theirs. Nothing is sent.
 * -> { ok: true, photo, prints, card }      the card is this doctor's
 *    { ok: false, why: "..." }               refused, in plain words
 *    { same: "<ERP record>" }                this very photo was already sent
 */
export async function checkCard({ creds, doctorName, file }) {
  const { findSameRequest, photoPrints, shrinkPhoto } = await import("./doctorSave");
  const [photo, prints] = await Promise.all([shrinkPhoto(file), photoPrints(file)]);
  if (prints.file_sha256) {
    const hit = await findSameRequest(creds, { file_sha256: prints.file_sha256 }).catch(() => null);
    if (hit) return { same: hit.name };
  }
  let res;
  let body = {};
  try {
    res = await fetch("/api/doctors/read-card", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: String(creds?.authToken || "") },
      body: JSON.stringify({ image: photo.dataUrl }),
    });
    body = await res.json().catch(() => ({}));
  } catch {
    return { ok: false, why: "Couldn't read the card: no connection. Try again." };
  }
  if (!res.ok) {
    if (body?.off) return { ok: false, why: "Reading cards isn't switched on here, so the card can't be checked." };
    return { ok: false, why: body?.error ? `Couldn't read the card: ${body.error}.` : "Couldn't read the card. Take a clearer photo." };
  }
  const card = body?.fields || {};
  if (body?.readable === false || !String(card.name || "").trim()) {
    return { ok: false, why: "Couldn't read the doctor's name on the card. Take a clearer photo." };
  }
  if (!cardNameMatches(doctorName, card.name)) {
    // A card printed in another script names it as printed too (lib/cardReader).
    const shown = String(card.name).trim() + (body?.printed ? ` (${String(body.printed).trim()})` : "");
    return { ok: false, why: `This card is for "${shown}", not ${String(doctorName || "this doctor").trim()}. Not sent.` };
  }
  return { ok: true, photo, prints, card };
}

/**
 * Save a checked card (the user, 16 Dec 2026): the doctor's speciality is set
 * from it (Lead.custom_specialty) and the card is kept as a "Visiting Cards"
 * record with the photo, degree and old speciality (doctorSave.js
 * saveDoctorCard -> server script save_doctor_card).
 * `details`: { degree, speciality } as the rep confirmed them.
 * -> { name, status, old_speciality, speciality, changed }. Throws a SaveError.
 */
export async function sendCheckedCard({ creds, code, checked, details }) {
  const { saveDoctorCard, textPrint } = await import("./doctorSave");
  const d = details || {};
  const cardName = String(checked.card?.name || "").trim();
  const text_hash = await textPrint(cardName, "");
  return saveDoctorCard(creds, {
    code,
    cardName,
    speciality: d.speciality || "",
    degree: d.degree || "",
    detected: detailsOf(checked.card),
    photo: { blob: checked.photo.blob, name: "visiting-card.jpg" },
    prints: { ...checked.prints, text_hash },
  });
}

/** The details the rep checks before sending, from what the card said. */
// Only the name, the speciality and the degree are taken off a card now
// (the user, 16 Dec 2026); the speciality as its Specialty code (CARDIO).
export function detailsOf(card) {
  return {
    degree: String(card?.degrees || "").trim(),
    speciality: card?.spec ? String(card.spec) : "",
  };
}

const SPEC_NAME = Object.fromEntries(SPECS.map(([c, n]) => [c, n]));

/**
 * The confirm sheet: "Name matches", then the details read from the card,
 * each one editable. Send for approval sends exactly these.
 */
export function VisitingCardConfirm({ doctorName, checked, sending, onSend, onCancel, container, current = "" }) {
  const seen = detailsOf(checked.card);
  const [d, setD] = useState(() => (seen.speciality === current ? { ...seen, speciality: "" } : seen));
  // The picked row (Keep / On card) is at the top: always open the list there.
  const listRef = useRef(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = 0;
  }, []);
  // Keep (no change) first, then what the card said and what the doctor has
  // now, then the rest A-Z: a short, scannable list instead of a dropdown.
  // "Keep" stands for the doctor's current speciality, so it isn't listed twice.
  const top = seen.speciality && SPEC_NAME[seen.speciality] && seen.speciality !== current ? [seen.speciality] : [];
  const specChoices = [["", ""], ...top.map((c) => [c, SPEC_NAME[c]]), ...SPECS.filter(([c]) => !top.includes(c) && c !== current)];
  const set = (k) => (e) => setD((x) => ({ ...x, [k]: e.target.value }));
  const mobileBad = false;
  if (typeof document === "undefined") return null;
  const field = (label, k, props = {}) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontSize: 11.5, fontWeight: 600, color: "#6a7282" }}>{label}</span>
      <input
        value={d[k]}
        onChange={set(k)}
        style={{ height: 40, padding: "0 12px", border: "1px solid #d9dcea", borderRadius: 10, font: "inherit", fontSize: 14, color: "#1e2a5a", background: "#fff" }}
        {...props}
      />
    </label>
  );
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Check the card's details"
      className="dpk-fade"
      style={{ position: "fixed", inset: 0, zIndex: 2147483001, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(17,24,39,.45)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onCancel();
      }}
    >
      <div style={{ width: "100%", maxWidth: 480, maxHeight: "90dvh", overflowY: "auto", boxSizing: "border-box", padding: "18px 16px calc(16px + env(safe-area-inset-bottom))", borderRadius: "18px 18px 0 0", background: "#fff", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <img src={checked.photo.dataUrl} alt="" style={{ width: 84, height: 54, objectFit: "cover", borderRadius: 8, boxShadow: "0 0 0 1px rgba(30,42,90,.1)" }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#1e2a5a" }}>Check the card&rsquo;s details</div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 4, fontSize: 12.5, fontWeight: 600, color: "#15803d" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              Name matches: {String(checked.card?.name || "").trim()}
            </div>
            <div style={{ fontSize: 11.5, color: "#6a7282", marginTop: 2 }}>{doctorName}</div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: "#5d6779" }}>Fix anything read wrongly, then save. The speciality is set on the doctor.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: "#6a7282" }}>
            Speciality{current ? ` · now ${SPEC_NAME[current] || current}` : ""}
          </span>
          {/* A plain list (the user, 16 Dec 2026): one row each, radio on the
              right; Keep and what the card said first, the rest A-Z below. */}
          <div
            ref={listRef}
            role="radiogroup"
            aria-label="Speciality"
            style={{ maxHeight: 248, overflowY: "auto", overscrollBehavior: "contain", border: "1px solid #e4e7ec", borderRadius: 12, background: "#fff" }}
          >
            {specChoices.map(([c, n], i) => {
              const on = d.speciality === c;
              const tag = (c || current) === seen.speciality && seen.speciality ? "On card" : !c && current ? "Now" : "";
              return (
                <button
                  key={c || "keep"}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setD((x) => ({ ...x, speciality: c }))}
                  style={{
                    display: "flex", alignItems: "center", gap: 8, width: "100%", minHeight: 44, padding: "0 12px", boxSizing: "border-box",
                    border: 0, borderTop: i ? "1px solid #f2f4f7" : 0, background: on ? "#f4f6fb" : "#fff",
                    color: "#1e2a5a", font: "inherit", fontSize: 14, fontWeight: on ? 700 : 500, textAlign: "left", cursor: "pointer",
                  }}
                >
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c ? n : `Keep ${current ? SPEC_NAME[current] || current : "as it is"}`}
                  </span>
                  {tag ? <span style={{ flex: "none", fontSize: 10.5, fontWeight: 700, color: tag === "On card" ? "#067647" : "#667085", background: tag === "On card" ? "#ecfdf3" : "#f2f4f7", borderRadius: 6, padding: "2px 6px" }}>{tag}</span> : null}
                  <span
                    aria-hidden="true"
                    style={{ flex: "none", width: 18, height: 18, borderRadius: "50%", boxSizing: "border-box", border: on ? "5px solid #1e2a5a" : "1.5px solid #c4cad6", background: "#fff" }}
                  />
                </button>
              );
            })}
          </div>
          {(d.speciality || current) !== (seen.speciality || current) ? (
            <span style={{ fontSize: 11.5, color: "#b54708" }}>
              Changed from the card ({seen.speciality ? SPEC_NAME[seen.speciality] || seen.speciality : "none read"}). Both are kept.
            </span>
          ) : null}
        </div>
        {field("Degree", "degree")}
        {d.degree.trim() !== seen.degree ? (
          <span style={{ fontSize: 11.5, color: "#b54708", marginTop: -6 }}>Changed from the card ({seen.degree || "none read"}). Both are kept.</span>
        ) : null}
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <button
            type="button"
            onClick={onCancel}
            disabled={sending}
            style={{ flex: 1, height: 46, border: "1px solid #d9dcea", borderRadius: 12, background: "#fff", color: "#1e2a5a", font: "inherit", fontSize: 15, fontWeight: 600, cursor: "pointer" }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSend({ ...d, degree: d.degree.trim(), speciality: d.speciality || (seen.speciality && seen.speciality === current ? current : "") })}
            disabled={sending || mobileBad}
            style={{ flex: 2, height: 46, border: 0, borderRadius: 12, background: sending || mobileBad ? "#9aa1b9" : "#1e2a5a", color: "#fff", font: "inherit", fontSize: 15, fontWeight: 600, cursor: sending || mobileBad ? "default" : "pointer" }}
          >
            {sending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>,
    container || document.body,
  );
}

// A Specialty code as words, any case ("Endo" / "ENDO" -> Endocrinology).
const specWords = (c) => {
  const k = String(c || "").trim();
  if (!k) return "";
  const hit = SPECS.find(([code]) => code.toLowerCase() === k.toLowerCase());
  return hit ? hit[1] : k;
};

/**
 * A saved card, read-only (the user, 16 Dec 2026): the same details as the
 * save screen - photo, name on the card, speciality, degree - with what the
 * card said when the rep changed it, the speciality before, who saved it.
 * "Raise help" opens the Help drawer (onHelp) when something is wrong.
 * `rec`: the Visiting Cards record (or null while it loads / if unreadable).
 */
export function VisitingCardView({ doctorName, photoUrl, rec, onHelp, onClose, container }) {
  const [big, setBig] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || big) return;
      e.stopPropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, big]);
  if (typeof document === "undefined") return null;
  const cardName = (String(rec?.remarks || "").match(/Name on the card: (.*?) \(matched\)/) || [])[1] || "";
  const spec = specWords(rec?.speciality);
  const seenSpec = specWords(rec?.detected_speciality);
  const before = specWords(rec?.old_speciality);
  const degree = String(rec?.degree || "").trim();
  const seenDegree = String(rec?.detected_degree || "").trim();
  const when = rec?.creation ? new Date(String(rec.creation).replace(" ", "T")) : null;
  const whenL = when && !Number.isNaN(when.getTime()) ? when.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const row = (label, value, note) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "10px 12px", borderTop: "1px solid #f2f4f7" }}>
      <span style={{ fontSize: 11.5, fontWeight: 600, color: "#6a7282" }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 600, color: "#1e2a5a" }}>{value || <span style={{ color: "#98a2b3", fontWeight: 500 }}>Not on the card</span>}</span>
      {note ? <span style={{ fontSize: 11.5, color: "#b54708" }}>{note}</span> : null}
    </div>
  );
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved visiting card"
      className="dpk-fade"
      style={{ position: "fixed", inset: 0, zIndex: 2147483001, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(17,24,39,.45)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div style={{ width: "100%", maxWidth: 480, maxHeight: "90dvh", overflowY: "auto", boxSizing: "border-box", padding: "18px 16px calc(16px + env(safe-area-inset-bottom))", borderRadius: "18px 18px 0 0", background: "#fff", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#1e2a5a" }}>Visiting card</div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 4, fontSize: 12.5, fontWeight: 600, color: "#15803d" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              Saved{rec?.status && rec.status !== "Applied" ? ` · ${rec.status}` : ""}
            </div>
            <div style={{ fontSize: 11.5, color: "#6a7282", marginTop: 2 }}>{doctorName}</div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} style={{ border: 0, background: "none", fontSize: 22, lineHeight: 1, color: "#667085", cursor: "pointer", padding: 4 }}>
            ×
          </button>
        </div>
        {photoUrl ? (
          <button
            type="button"
            onClick={() => setBig(true)}
            aria-label="View the card big"
            style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in", borderRadius: 12, overflow: "hidden", boxShadow: "0 0 0 1px rgba(30,42,90,.1)" }}
          >
            <img src={photoUrl} alt="The visiting card" style={{ display: "block", width: "100%", maxHeight: 220, objectFit: "contain", background: "#f7f8fb" }} />
          </button>
        ) : (
          <div style={{ padding: 16, borderRadius: 12, background: "#f7f8fb", color: "#6a7282", fontSize: 13, textAlign: "center" }}>The card&rsquo;s photo couldn&rsquo;t be opened.</div>
        )}
        {rec ? (
          <div style={{ border: "1px solid #e4e7ec", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ marginTop: -1 }}>{row("Name on the card", cardName || doctorName)}</div>
            {row(
              "Speciality",
              spec,
              seenSpec !== spec ? `Card said ${seenSpec || "nothing"}; changed by the rep` : before && before !== spec ? `Was ${before} before this card` : "",
            )}
            {row("Degree", degree, seenDegree !== degree ? `Card said ${seenDegree || "nothing"}; changed by the rep` : "")}
            {row("Saved", whenL ? `${whenL}${rec.captured_by ? ` · ${String(rec.captured_by).split("@")[0]}` : ""}` : "")}
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: "#6a7282" }}>Loading the card&rsquo;s details…</div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, background: "#f9fafb", border: "1px solid #e4e7ec" }}>
          <span style={{ flex: 1, fontSize: 12.5, color: "#344054" }}>Something wrong on this card?</span>
          <button
            type="button"
            onClick={onHelp}
            style={{ flex: "none", height: 32, padding: "0 12px", border: "1px solid #1e2a5a", borderRadius: 8, background: "#fff", color: "#1e2a5a", font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
          >
            Raise help
          </button>
        </div>
      </div>
      {big && photoUrl ? <CardViewer card={{ url: photoUrl, name: "Visiting card" }} onClose={() => setBig(false)} container={container} /> : null}
    </div>,
    container || document.body,
  );
}

const cards = new Map();
const keyOf = (creds, code) => `${creds?.erpUrl ?? ""}|${creds?.authToken ?? ""}|${code}`;

/** [card | null, keep(file)] for one doctor. `card`: { url, name }. */
export function useVisitingCard(creds, code) {
  const key = keyOf(creds, code);
  const [card, setCard] = useState(() => cards.get(key) ?? null);
  const [shownFor, setShownFor] = useState(key);
  if (shownFor !== key) {
    setShownFor(key);
    setCard(cards.get(key) ?? null);
  }
  const keep = useCallback(
    (file) => {
      if (!file || !String(file.type || "").startsWith("image/")) return false;
      const next = { url: URL.createObjectURL(file), name: file.name || "Visiting card" };
      cards.set(key, next);
      setCard(next);
      return true;
    },
    [key],
  );
  return [card, keep];
}

const UPLOAD_ICON = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", flex: "none" }}>
    <path d="M12 15V4" />
    <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </svg>
);

/** The design's footer button. `onPick(file)`. */
export function VisitingCardButton({ onPick, disabled = false, label = "Visiting card" }) {
  return (
    <label
      aria-disabled={disabled || undefined}
      className="dpk-press dpk-ghost"
      style={{
        minWidth: 0,
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        height: 48,
        padding: "0 12px",
        boxSizing: "border-box",
        border: "1px solid #d9dcea",
        borderRadius: 12,
        color: disabled ? "#98a2b3" : "#432dd7",
        background: disabled ? "#f4f5f8" : "#fff",
        fontSize: 15,
        fontWeight: 600,
        whiteSpace: "nowrap",
        cursor: disabled ? "default" : "pointer",
        transition: "background .16s cubic-bezier(.2,0,0,1),border-color .16s cubic-bezier(.2,0,0,1)",
      }}
    >
      <input
        type="file"
        accept="image/*"
        aria-label="Upload visiting card"
        disabled={disabled}
        onChange={(e) => {
          const f = e.target.files && e.target.files[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: disabled ? "default" : "pointer", display: disabled ? "none" : undefined }}
      />
      {UPLOAD_ICON}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
    </label>
  );
}

/** The card's photo in the popup's details; a tap shows it big. */
export function VisitingCardRow({ card, container }) {
  const [big, setBig] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setBig(true)}
        aria-label="Visiting card. Tap to view it big"
        className="dpk-press dpk-ghost dpk-fade"
        style={{
          width: "100%",
          marginTop: 8,
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: 8,
          boxSizing: "border-box",
          border: "1px solid #eef0f5",
          borderRadius: 14,
          background: "#f7f8fb",
          font: "inherit",
          textAlign: "left",
          cursor: "zoom-in",
        }}
      >
        <img
          src={card.url}
          alt=""
          style={{ flex: "none", width: 76, height: 48, objectFit: "cover", borderRadius: 8, boxShadow: "0 0 0 1px rgba(30,42,90,.08)", background: "#fff" }}
        />
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 600, lineHeight: 1.2, color: "#6a7282" }}>Visiting card</span>
          <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3, color: "#1e2a5a" }}>Tap to view</span>
        </span>
      </button>
      {big ? <CardViewer card={card} onClose={() => setBig(false)} container={container} /> : null}
    </>
  );
}

export function CardViewer({ card, onClose, container }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      // Escape closes the photo, not the popup under it.
      e.stopPropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visiting card"
      onClick={onClose}
      className="dpk-fade"
      style={{ position: "fixed", inset: 0, zIndex: 2147483001, display: "grid", placeItems: "center", padding: 16, boxSizing: "border-box", background: "rgba(17,24,39,.92)" }}
    >
      <img src={card.url} alt="Visiting card" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 12, boxShadow: "0 24px 48px -20px rgba(0,0,0,.6)" }} />
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        style={{ position: "absolute", top: "max(12px, env(safe-area-inset-top))", right: 12, width: 44, height: 44, display: "grid", placeItems: "center", border: 0, borderRadius: 12, background: "rgba(255,255,255,.14)", color: "#fff", cursor: "pointer" }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>,
    container || document.body,
  );
}
