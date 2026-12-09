import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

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
 * ERP has no field for a visiting card yet, so NOTHING is written, whatever
 * "Save to ERP" says: the photo is kept in this browser tab until the page
 * reloads, and the toast says "Demo – not saved".
 */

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
export function VisitingCardButton({ onPick }) {
  return (
    <label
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
        background: "#fff",
        color: "#432dd7",
        fontSize: 15,
        fontWeight: 600,
        whiteSpace: "nowrap",
        cursor: "pointer",
        transition: "background .16s cubic-bezier(.2,0,0,1),border-color .16s cubic-bezier(.2,0,0,1)",
      }}
    >
      <input
        type="file"
        accept="image/*"
        aria-label="Upload visiting card"
        onChange={(e) => {
          const f = e.target.files && e.target.files[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }}
      />
      {UPLOAD_ICON}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>Visiting card</span>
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

function CardViewer({ card, onClose, container }) {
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
