"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { transcribePiece } from "@calendar/lib/calendar/meetingNotes";

/* Records a meeting session or a spoken note (Planner step 10b).

   A long session goes out in pieces of PIECE_SEC: the recorder is stopped and
   started again on the same microphone, so every piece is a whole audio file
   the server can write out on its own while the meeting carries on. Each
   piece is written out as soon as it is done, one after another; a piece
   that fails is kept and tried again on Stop. The screen is kept on while
   recording (Wake Lock), as the reference asks.

   -> { state: idle | asking | recording | paused | finishing, sec, error,
        start(), pause(), resume(), stop() -> Promise<text>, cancel() } */

const PIECE_SEC = 240;
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export const canRecord = () =>
  typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== "undefined";

export default function useRecorder() {
  const [state, setState] = useState("idle");
  const [sec, setSec] = useState(0);
  const [error, setError] = useState("");
  const r = useRef({ stream: null, rec: null, tick: null, pieceSec: 0, texts: [], queue: Promise.resolve(), failed: [], lock: null, type: "" });

  const keepAwake = async (on) => {
    const s = r.current;
    try {
      if (on && !s.lock && navigator.wakeLock) s.lock = await navigator.wakeLock.request("screen");
      if (!on && s.lock) {
        await s.lock.release();
        s.lock = null;
      }
    } catch {
      /* not offered (desktop, an old phone): recording still works */
    }
  };

  // A piece is written out in order; its text keeps its place.
  const send = useCallback((blob, at) => {
    const s = r.current;
    if (!blob || blob.size < 1024) return;
    s.queue = s.queue.then(async () => {
      try {
        s.texts[at] = (await transcribePiece(blob)).text;
      } catch {
        s.failed.push({ blob, at });
      }
    });
  }, []);

  const newRecorder = useCallback(() => {
    const s = r.current;
    const rec = new MediaRecorder(s.stream, s.type ? { mimeType: s.type } : undefined);
    const chunks = [];
    const at = s.texts.length;
    s.texts.push("");
    rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    rec.onstop = () => send(new Blob(chunks, { type: rec.mimeType || s.type || "audio/webm" }), at);
    rec.start();
    s.rec = rec;
    s.pieceSec = 0;
  }, [send]);

  const stopTick = () => {
    clearInterval(r.current.tick);
    r.current.tick = null;
  };
  const startTick = useCallback(() => {
    stopTick();
    r.current.tick = setInterval(() => {
      const s = r.current;
      setSec((n) => n + 1);
      s.pieceSec += 1;
      if (s.pieceSec >= PIECE_SEC && s.rec?.state === "recording") {
        s.rec.stop();
        newRecorder();
      }
    }, 1000);
  }, [newRecorder]);

  const release = useCallback(() => {
    const s = r.current;
    stopTick();
    s.stream?.getTracks().forEach((t) => t.stop());
    s.stream = null;
    s.rec = null;
    keepAwake(false);
  }, []);

  const start = useCallback(async () => {
    setError("");
    if (!canRecord()) {
      setError("This phone's browser cannot record. Type the note instead.");
      return false;
    }
    const s = r.current;
    const blocked = await navigator.permissions
      ?.query({ name: "microphone" })
      .then((p) => p.state === "denied")
      .catch(() => false);
    if (blocked) {
      setError("The microphone is blocked for this app. Allow it in the browser's site settings to record.");
      return false;
    }
    setState("asking");
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setState("idle");
      setError("Allow the microphone for this app to record.");
      return false;
    }
    s.type = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
    s.texts = [];
    s.failed = [];
    s.queue = Promise.resolve();
    setSec(0);
    newRecorder();
    startTick();
    keepAwake(true);
    setState("recording");
    return true;
  }, [newRecorder, startTick]);

  const pause = useCallback(() => {
    const s = r.current;
    if (s.rec?.state === "recording") s.rec.pause();
    stopTick();
    setState("paused");
  }, []);

  const resume = useCallback(() => {
    const s = r.current;
    if (s.rec?.state === "paused") s.rec.resume();
    startTick();
    setState("recording");
  }, [startTick]);

  /** Stops and waits for every piece -> the whole text. Throws if a piece still could not be written out. */
  const stop = useCallback(async () => {
    const s = r.current;
    setState("finishing");
    if (s.rec && s.rec.state !== "inactive") {
      await new Promise((resolve) => {
        const prev = s.rec.onstop;
        s.rec.onstop = (e) => {
          prev?.(e);
          resolve();
        };
        s.rec.stop();
      });
    }
    release();
    await s.queue;
    // one more go for any piece that failed
    const again = s.failed.splice(0);
    for (const { blob, at } of again) {
      try {
        s.texts[at] = (await transcribePiece(blob)).text;
      } catch {
        s.failed.push({ blob, at });
      }
    }
    if (s.failed.length) {
      setState("paused");
      throw new Error("Part of the recording could not be written out. Check the connection and tap Stop again.");
    }
    setState("idle");
    return s.texts.join(" ").replace(/\s+/g, " ").trim();
  }, [release]);

  const cancel = useCallback(() => {
    const s = r.current;
    if (s.rec) s.rec.onstop = null;
    if (s.rec && s.rec.state !== "inactive") s.rec.stop();
    release();
    s.texts = [];
    s.failed = [];
    setSec(0);
    setState("idle");
  }, [release]);

  // Leaving the page stops the microphone.
  useEffect(() => () => release(), [release]);
  // The wake lock is dropped when the screen goes off; take it again on return.
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && r.current.stream && keepAwake(true);
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  return { state, sec, error, setError, start, pause, resume, stop, cancel };
}
