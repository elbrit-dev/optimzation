import React, { useState } from "react";
import { extraFor, useProductExtras } from "./ProductStock";

/**
 * ProductMark — the product's tile: the image set on the item in ERP
 * (Item.image, read with the product extras), else the initials in the brand
 * tone (also while the extras load, or if the image fails to load).
 *
 * The page's own tile class sizes it (pl-av / pp-av / pd-av); a logo adds
 * "is-logo", which each page widens for the wordmark.
 */
export default function ProductMark({ name, init, tone, className = "", style }) {
  const extras = useProductExtras();
  const src = extraFor(extras, name)?.image ?? null;
  const [failed, setFailed] = useState(null);
  if (src && failed !== src) {
    return (
      <span className={`${className} is-logo`} aria-hidden="true">
        {/* Plain img: small PNGs from the ERP's /files, nothing for next/image to do. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(src)} />
      </span>
    );
  }
  return (
    <span className={className} style={style ?? (tone ? { background: tone.bg, color: tone.fg } : undefined)} aria-hidden="true">
      {init}
    </span>
  );
}
