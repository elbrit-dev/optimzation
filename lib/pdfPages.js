/* 11 Dec 2026 (the user): a PDF seen IN the app, never "Open" to another tab.
   A phone's browser draws no PDF in a frame (Android only offers a download),
   so its pages are drawn as pictures here and shown like a bill's photo (the
   peek card's photo, the full-screen viewer). pdf.js comes from cdnjs only
   when a PDF is shown -- the build the bill reader uses.

   pdfPages(url) -> Promise<{ pages: [objectUrl], total }>  (cached per url)
   usePdfPages(url) -> { status: idle | loading | ready | error, pages, total } */

import { useEffect, useState } from "react";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38";
const PX = 1600; // the page's long side: sharp on a phone, zoomable
const MAX = 8; // a bill is a page or two; a long PDF stops here
const cache = new Map();

async function draw(page) {
  const one = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: PX / Math.max(one.width, one.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error("page not drawn");
  return URL.createObjectURL(blob);
}

export function pdfPages(url) {
  if (cache.has(url)) return cache.get(url);
  const p = (async () => {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = new Uint8Array(await res.arrayBuffer());
    const pdfjs = await import(/* webpackIgnore: true */ `${PDFJS}/pdf.min.mjs`);
    pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
    const doc = await pdfjs.getDocument({ data }).promise;
    try {
      const pages = [];
      for (let i = 1; i <= Math.min(doc.numPages, MAX); i += 1) pages.push(await draw(await doc.getPage(i)));
      return { pages, total: doc.numPages };
    } finally {
      doc.destroy();
    }
  })();
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  return p;
}

export function usePdfPages(url) {
  const [st, setSt] = useState({ url: null, status: "idle", pages: [], total: 0 });
  useEffect(() => {
    if (!url || typeof window === "undefined") return undefined;
    let alive = true;
    pdfPages(url).then(
      (r) => alive && setSt({ url, status: "ready", pages: r.pages, total: r.total }),
      () => alive && setSt({ url, status: "error", pages: [], total: 0 }),
    );
    return () => { alive = false; };
  }, [url]);
  if (!url) return { status: "idle", pages: [], total: 0 };
  return st.url === url ? st : { status: "loading", pages: [], total: 0 };
}
