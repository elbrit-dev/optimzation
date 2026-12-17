// components/VerifiedTick.jsx
//
// The blue tick after a verified doctor's name (a saved visiting card,
// doctorVerified.js): the same mark in the list cards and the doctor popup
// (the user, 16 Dec 2026).

export const VERIFIED_BLUE = "#155dfc";

export default function VerifiedTick({ size = 16, style }) {
  return (
    <span
      role="img"
      aria-label="Verified"
      title="Verified"
      style={{
        display: "inline-grid",
        placeItems: "center",
        flex: "none",
        width: size,
        height: size,
        borderRadius: "50%",
        background: VERIFIED_BLUE,
        color: "#fff",
        verticalAlign: "-0.15em",
        ...style,
      }}
    >
      <svg width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </span>
  );
}
