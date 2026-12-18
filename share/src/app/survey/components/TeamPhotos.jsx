"use client";

/* The photos of an answer in the team view, fetched as the signed-in manager (survey_team action=file) and kept for the
 * page's life. Asked for only when they are about to be seen. Moved out of TeamView.jsx on 15 Dec 2026. */

import { useEffect, useRef, useState } from "react";
import { API } from "../data/teamModel";

const PHOTOS = new Map(); /* url -> object URL | "err" */
const ASKED = new Map(); /* url -> the request on its way */
function load(response, url) {
  if (PHOTOS.has(url)) return Promise.resolve();
  if (!ASKED.has(url))
    ASKED.set(
      url,
      Promise.resolve(typeof API?.teamFile === "function" ? API.teamFile(response, url) : null)
        .then((b) => PHOTOS.set(url, b && b.size ? URL.createObjectURL(b) : "err"))
        .catch(() => PHOTOS.set(url, "err"))
        .finally(() => ASKED.delete(url)),
    );
  return ASKED.get(url);
}
/* wanted: [{ response, url }] → url => its picture (null: on its way · "err": it could not be had) */
export function usePhotos(wanted) {
  const [, again] = useState(0);
  const key = wanted.map((w) => w.url).join("|");
  useEffect(() => {
    let live = true;
    wanted.forEach((w) => {
      if (w.url && !PHOTOS.has(w.url)) load(w.response, w.url).then(() => live && again((n) => n + 1));
    });
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (url) => PHOTOS.get(url) || null;
}
/* true once it has been on screen (or near it) */
export function useSeen() {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "160px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}
