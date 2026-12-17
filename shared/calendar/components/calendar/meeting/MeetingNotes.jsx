"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DESKTOP_ONLY } from "@calendar/components/calendar/meeting/sheet-chrome";
import { ArrowLeft, Camera, Check, Disc3, ImageIcon, Mic, PenLine, Sparkles, Square, X } from "lucide-react";
import { ModalTitle } from "@calendar/components/ui/responsive-modal";
import {
  addMeetingPhoto,
  hasNotes,
  listMeetingPhotos,
  notesFromHtml,
  nowLabel,
  photoObjectUrl,
  removeMeetingPhoto,
  saveNotes,
  summarizeNotes,
} from "@calendar/lib/calendar/meetingNotes";
import useRecorder, { canRecord } from "./useRecorder";
import { cn } from "@calendar/lib/utils";

/* Meeting notes (Planner step 10b, Dec 2026 reference): record a session,
   type or say a note, photograph the board -- through the day. Every note
   makes the AI write the summary, action items and important points again
   over the whole day. All of it is kept in the meeting's ERP Event
   (lib/calendar/meetingNotes.js). Only the organiser adds; the rest read. */

const SOFT = "transition-colors duration-150 hover:bg-[#edeff3] motion-reduce:transition-none";
const MAIN_BTN = "h-12 rounded-[10px] bg-[#1a4fd6] text-[16px] font-medium leading-6 text-white transition-colors duration-150 hover:bg-[#1540b3] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#1a4fd6]";
const QUIET_BTN = "h-12 rounded-[10px] bg-[#f5f6f8] text-[16px] font-medium leading-6 text-[#374151] transition-colors duration-150 hover:bg-[#edeff3] disabled:cursor-not-allowed disabled:opacity-50";
const H2 = "m-0 text-[15px] font-semibold leading-5 text-[#1b2559]";
const ROW_HEAD = "mt-3 flex min-h-6 items-center justify-between gap-2";
const TAG = "shrink-0 rounded-full bg-[#eaf0ff] px-2.5 py-[3px] text-[13px] font-medium leading-[18px] tabular-nums text-[#1b2559]";

const two = (n) => String(n).padStart(2, "0");
const clockOf = (s) => `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
const lengthOf = (s) => (s < 60 ? `${s} sec` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} hr ${Math.round((s % 3600) / 60)} min`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function MeetingNotes({ event, people, organiser, open, onBack, onClose, updateEvent }) {
  const parsed = useMemo(() => notesFromHtml(event.description), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [notes, setNotes] = useState(parsed.notes);
  const canAdd = organiser && open;
  const [mode, setMode] = useState(parsed.notes.finished ? "finished" : "list");
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(""); // "", "saving", "summary"
  const [error, setError] = useState("");
  const [aiOff, setAiOff] = useState(false);
  const session = useRecorder();
  const talk = useRecorder();
  const startedAt = useRef("");

  /* ---------- saving: one at a time, always the latest notes ---------- */
  const latest = useRef(parsed.notes);
  const chain = useRef(Promise.resolve());
  const commit = useCallback(
    (next, { resummarize = false } = {}) => {
      latest.current = next;
      setNotes(next);
      setError("");
      chain.current = chain.current.then(async () => {
        let cur = latest.current;
        try {
          if (resummarize && cur.entries.length) {
            setBusy("summary");
            try {
              const ai = await summarizeNotes({ event, people: people.map((p) => p.name), notes: cur });
              if (ai.skipped) setAiOff(true);
              else {
                cur = { ...latest.current, summary: ai.summary, actions: ai.actions, points: ai.points };
                latest.current = cur;
                setNotes(cur);
              }
            } catch (err) {
              setError(err.message);
            }
          }
          if (resummarize && !cur.entries.length) {
            cur = { ...cur, summary: "", actions: [], points: [] };
            latest.current = cur;
            setNotes(cur);
          }
          setBusy("saving");
          cur = { ...latest.current, updated: nowLabel() };
          latest.current = cur;
          setNotes(cur);
          const description = await saveNotes(event.erpName, cur);
          updateEvent?.({ ...event, description });
        } catch (err) {
          setError(err?.message || "The notes could not be saved. Try again.");
        } finally {
          setBusy("");
        }
      });
      return chain.current;
    },
    [event, people, updateEvent]
  );

  /* ---------- photos ---------- */
  const [photos, setPhotos] = useState([]);
  const [thumbs, setThumbs] = useState({}); // name -> object URL
  const [openPhoto, setOpenPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef(null);
  const replacing = useRef(null);
  useEffect(() => {
    let live = true;
    listMeetingPhotos(event.erpName)
      .then((list) => live && setPhotos(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [event.erpName]);
  useEffect(() => {
    photos.forEach((p) => {
      if (thumbs[p.name] !== undefined) return;
      setThumbs((t) => ({ ...t, [p.name]: "" }));
      photoObjectUrl(p.url)
        .then((u) => setThumbs((t) => ({ ...t, [p.name]: u })))
        .catch(() => {});
    });
  }, [photos, thumbs]);
  useEffect(() => () => Object.values(thumbs).forEach((u) => u && URL.revokeObjectURL(u)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const pickPhoto = (replace = null) => {
    replacing.current = replace;
    fileRef.current?.click();
  };
  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    setError("");
    try {
      const old = replacing.current;
      const added = await addMeetingPhoto(event.erpName, file);
      if (old) await removeMeetingPhoto(old.name).catch(() => {});
      setThumbs((t) => ({ ...t, [added.name]: URL.createObjectURL(file) }));
      setPhotos((list) => [...list.filter((p) => p.name !== old?.name), added]);
      setOpenPhoto(old ? added.name : null);
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoBusy(false);
      replacing.current = null;
    }
  };
  const dropPhoto = async (p) => {
    setPhotoBusy(true);
    try {
      await removeMeetingPhoto(p.name);
      setPhotos((list) => list.filter((x) => x.name !== p.name));
      setOpenPhoto(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  };
  const shown = photos.find((p) => p.name === openPhoto);

  /* ---------- recording ---------- */
  const startSession = async () => {
    startedAt.current = nowLabel();
    if (await session.start()) setMode("rec");
  };
  const stopSession = async () => {
    try {
      const text = await session.stop();
      setMode("list");
      if (!text) {
        setError("Nothing was heard in that recording. Check the microphone and try again.");
        return;
      }
      const entry = { id: `${Date.now()}`, kind: "session", time: startedAt.current, length: lengthOf(session.sec), text };
      commit({ ...latest.current, entries: [...latest.current.entries, entry] }, { resummarize: true });
    } catch (err) {
      session.setError(err.message);
    }
  };
  const toggleTalk = async () => {
    if (talk.state === "idle") {
      await talk.start();
      return;
    }
    if (talk.state !== "recording") return;
    try {
      const text = await talk.stop();
      if (text) setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text));
      else talk.setError("Nothing was heard. Try again or type it.");
    } catch (err) {
      talk.setError(err.message);
    }
  };
  const cancelNote = () => {
    talk.cancel();
    setComposing(false);
    setDraft("");
  };
  const saveNote = () => {
    const text = draft.trim();
    if (!text) return;
    talk.cancel();
    setComposing(false);
    setDraft("");
    const entry = { id: `${Date.now()}`, kind: "typed", time: nowLabel(), length: "", text };
    commit({ ...latest.current, entries: [...latest.current.entries, entry] }, { resummarize: true });
  };
  const removeEntry = (id) =>
    commit({ ...latest.current, entries: latest.current.entries.filter((e) => e.id !== id) }, { resummarize: true });

  /* ---------- action items: a tap drops one the AI got wrong ---------- */
  const keptSet = new Set(notes.actions.map((a) => a.text));
  const actionRows = [
    ...notes.actions.map((a) => ({ ...a, on: true })),
    ...notes.dropped.filter((d) => !keptSet.has(d)).map((d) => ({ text: d, who: "", when: "", on: false })),
  ];
  const kept = notes.actions.length;
  const flipAction = (row) => {
    const cur = latest.current;
    if (row.on) {
      commit({ ...cur, actions: cur.actions.filter((a) => a.text !== row.text), dropped: [...cur.dropped, row.text] });
    } else {
      commit({ ...cur, actions: [...cur.actions, { text: row.text, who: row.who, when: row.when }], dropped: cur.dropped.filter((d) => d !== row.text) });
    }
  };

  const setFinished = (finished) => {
    commit({ ...latest.current, finished });
    setMode(finished ? "finished" : "list");
  };

  /* ---------- view ---------- */
  const rec = mode === "rec";
  const marked = people.filter((p) => ["yes", "no"].includes(String(p.attending).toLowerCase())).length;
  const summaryText = notes.summary
    ? notes.summary
    : aiOff
      ? "The AI summary is not switched on yet. Your notes are saved."
      : notes.entries.length
        ? "The summary is being written…"
        : canAdd
          ? "Nothing to sum up yet. Record the first session and the summary, action items and important points appear here."
          : organiser
            ? "Notes open on the meeting day."
            : "The organiser has not added notes yet.";
  const status = busy === "summary" ? "Writing the summary…" : busy === "saving" ? "Saving…" : notes.updated ? `Updated ${notes.updated}` : "";

  return (
    <>
      <header className="flex shrink-0 items-center gap-1 bg-[#f5f6f8] py-2 pl-2 pr-3">
        <button
          type="button"
          onClick={() => {
            if (rec) return;
            onBack();
          }}
          disabled={rec || session.state === "finishing"}
          aria-label="Back to meeting"
          className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151] disabled:opacity-40", SOFT)}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <ModalTitle className="min-w-0 flex-1 truncate text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1b2559]">Meeting notes</ModalTitle>
        {mode === "list" && canAdd && hasNotes(notes) ? (
          <button type="button" onClick={() => setFinished(true)} disabled={!!busy} className={cn("h-11 shrink-0 rounded-[10px] border border-[#9aa3b5] bg-white px-3.5 text-[15px] font-medium text-[#374151]", SOFT)}>
            Finish meeting
          </button>
        ) : (
          !rec && (
            <button type="button" onClick={onClose} aria-label="Close" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151]", DESKTOP_ONLY, SOFT)}>
              <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )
        )}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {mode === "list" && (
          <div className="flex flex-col gap-2 p-4">
            <section aria-label="AI summary" className="flex flex-col gap-2 rounded-xl border border-[#1a4fd6] bg-[#eaf0ff] px-4 pb-4 pt-3">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 shrink-0 text-[#1a4fd6]" aria-hidden="true" />
                <h2 className={cn(H2, "flex-1")}>AI summary</h2>
                <span aria-live="polite" className="text-[12px] leading-4 tabular-nums text-[#374151]">
                  {status}
                </span>
              </div>
              <p className="m-0 text-[15px] leading-[22px] text-[#1b2559]">{summaryText}</p>
            </section>

            {actionRows.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className={ROW_HEAD}>
                  <h2 className={H2}>Action items</h2>
                  <span aria-live="polite" className={TAG}>
                    {kept} to do
                  </span>
                </div>
                {actionRows.map((a) => {
                  const meta = [a.who, a.when].filter(Boolean).join(" · ");
                  const body = (
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cn("text-[15px] font-medium leading-5", a.on ? "text-[#1b2559]" : "text-[#6b7280] line-through")}>{a.text}</span>
                      {meta && <span className="text-[12px] leading-4 tabular-nums text-[#6b7280]">{meta}</span>}
                    </span>
                  );
                  return canAdd ? (
                    <button
                      key={`${a.text}-${a.on}`}
                      type="button"
                      aria-pressed={a.on}
                      onClick={() => flipAction(a)}
                      className="flex min-h-[52px] w-full items-center gap-3 rounded-[10px] border border-[#e4e7ec] bg-white px-3 py-2 text-left hover:bg-[#f5f6f8]"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-md border-[1.5px] text-white",
                          a.on ? "border-[#1a4fd6] bg-[#1a4fd6]" : "border-[#9aa3b5] bg-white"
                        )}
                      >
                        {a.on && <Check className="size-4" strokeWidth={2.5} />}
                      </span>
                      {body}
                    </button>
                  ) : (
                    a.on && (
                      <div key={a.text} className="flex min-h-[52px] items-center gap-3 rounded-[10px] border border-[#e4e7ec] px-3 py-2">
                        {body}
                      </div>
                    )
                  );
                })}
                {canAdd && <p className="m-0 text-[12px] leading-4 text-[#6b7280]">Tap one that AI got wrong to drop it.</p>}
              </div>
            )}

            {notes.points.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className={cn(H2, "mt-3")}>Important points</h2>
                <ul className="m-0 flex list-none flex-col gap-2 rounded-xl border border-[#e4e7ec] px-4 py-3">
                  {notes.points.map((p) => (
                    <li key={p} className="flex gap-2.5 text-[15px] leading-[22px] text-[#1b2559]">
                      <span aria-hidden="true" className="mt-[9px] size-[5px] shrink-0 rounded-full bg-[#1b2559]" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {photos.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className={ROW_HEAD}>
                  <h2 className={H2}>Photos</h2>
                  <span aria-live="polite" className="text-[13px] font-medium tabular-nums text-[#374151]">
                    {plural(photos.length, "photo", "photos")}
                  </span>
                </div>
                <div role="group" aria-label="Photos" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1">
                  {photos.map((p) => {
                    const on = openPhoto === p.name;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        aria-expanded={on}
                        aria-label={`Photo from ${p.time}${on ? ", open" : ", tap to open"}`}
                        onClick={() => setOpenPhoto(on ? null : p.name)}
                        className={cn(
                          "relative flex size-[72px] shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-[10px] border bg-[#edeff3] text-[#374151]",
                          on ? "border-[#1a4fd6] ring-1 ring-[#1a4fd6]" : "border-[#edeff3]"
                        )}
                      >
                        {thumbs[p.name] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumbs[p.name]} alt="" className="absolute inset-0 size-full object-cover" />
                        ) : (
                          <ImageIcon className="size-5" aria-hidden="true" />
                        )}
                        <span className="relative rounded bg-white/85 px-1 text-[11px] font-medium leading-4 tabular-nums">{p.time}</span>
                      </button>
                    );
                  })}
                </div>
                {shown && (
                  <section aria-label={`Photo of the board · ${shown.time}`} className="flex flex-col gap-2 rounded-xl border border-[#e4e7ec] p-3">
                    <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[10px] bg-[#edeff3] text-[13px] font-medium text-[#374151]">
                      {thumbs[shown.name] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbs[shown.name]} alt={`Photo of the board, ${shown.time}`} className="size-full object-contain" />
                      ) : (
                        "Opening the photo…"
                      )}
                    </div>
                    <div className="flex gap-2">
                      {canAdd && (
                        <>
                          <button type="button" disabled={photoBusy} onClick={() => dropPhoto(shown)} className={cn(QUIET_BTN, "h-11 flex-1 text-[15px]")}>
                            Remove
                          </button>
                          <button type="button" disabled={photoBusy} onClick={() => pickPhoto(shown)} className={cn(QUIET_BTN, "h-11 flex-1 text-[15px]")}>
                            Take again
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => setOpenPhoto(null)} className={cn(QUIET_BTN, "h-11 flex-1 text-[15px]")}>
                        Close
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}

            <div className={ROW_HEAD}>
              <h2 className={H2}>Recorded today</h2>
              <span aria-live="polite" className="text-[13px] font-medium tabular-nums text-[#374151]">
                {plural(notes.entries.length, "recording", "recordings")}
              </span>
            </div>
            <div className="flex flex-col rounded-xl border border-[#e4e7ec]">
              {notes.entries.map((e, i) => {
                const Icon = e.kind === "session" ? Disc3 : PenLine;
                const head = `${e.time} · ${e.kind === "session" ? `session${e.length ? ` · ${e.length}` : ""}` : "typed note"}`;
                return (
                  <details key={e.id} className={cn("group", i > 0 && "border-t border-[#e4e7ec]")}>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 py-0 pl-3 pr-1 [&::-webkit-details-marker]:hidden">
                      <Icon className="size-4 shrink-0 text-[#6b7280]" aria-hidden="true" />
                      <span className="min-w-0 flex-1 text-[14px] leading-5 tabular-nums text-[#374151]">{head}</span>
                      {canAdd && (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={(ev) => {
                            ev.preventDefault();
                            removeEntry(e.id);
                          }}
                          aria-label={`Remove the ${e.time} ${e.kind === "session" ? "recording" : "note"}`}
                          className={cn("flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#6b7280] disabled:opacity-40", SOFT)}
                        >
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </summary>
                    <p className="m-0 px-4 pb-3 text-[14px] leading-5 text-[#374151]">{e.text}</p>
                  </details>
                );
              })}
              {!notes.entries.length && <p className="m-0 px-4 py-3 text-[14px] leading-5 text-[#374151]">Nothing recorded yet.</p>}
            </div>
          </div>
        )}

        {rec && (
          <div className="flex flex-col items-center gap-4 px-4 pb-4 pt-12 text-center">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-24 items-center justify-center rounded-full",
                session.state === "recording" ? "bg-[#fee2e2] text-[#dc2626] motion-safe:animate-pulse" : "bg-[#f5f6f8] text-[#374151]"
              )}
            >
              <Mic className="size-10" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 role="status" className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">
                {session.state === "finishing" ? "Writing it out…" : session.state === "paused" ? "Paused for a break" : "Recording the session"}
              </h2>
              <span role="timer" className="text-[44px] font-semibold leading-[52px] tracking-[-0.02em] tabular-nums text-[#1b2559]">
                {clockOf(session.sec)}
              </span>
            </div>
            <p className="m-0 max-w-[300px] text-[15px] leading-[22px] text-[#374151]">Keep the phone on the table. The screen stays on so recording does not stop.</p>
            <p className="m-0 mt-2 rounded-[10px] bg-[#fde68a] px-4 py-3 text-[13px] font-medium leading-[18px] text-[#1b2559]">
              Tell everyone in the room that the meeting is being recorded.
            </p>
            {session.error && (
              <p role="alert" className="m-0 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
                {session.error}
              </p>
            )}
          </div>
        )}

        {mode === "finished" && (
          <div className="flex flex-col gap-4 px-4 pb-4 pt-8">
            <span className="flex size-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
              <Check className="size-7" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <div role="status" className="flex flex-col gap-1">
              <h2 className="m-0 text-[18px] font-semibold leading-6 text-[#1b2559]">Meeting finished</h2>
              <p className="m-0 text-[15px] leading-[22px] text-[#374151]">
                The AI summary, {plural(kept, "action item", "action items")}
                {marked ? " and the attendance are" : " are"} saved against the meeting.
              </p>
              {!marked && organiser && <p className="m-0 text-[13px] leading-[18px] text-[#6b7280]">Attendance is not marked yet. Mark it from the meeting page.</p>}
            </div>
          </div>
        )}
      </main>

      <footer className="shrink-0 border-t border-[#e4e7ec] bg-white px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_#1b25590f]">
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhoto} />
        {error && mode !== "rec" && (
          <p role="alert" className="m-0 mb-2 rounded-[10px] bg-[#fef2f2] px-3 py-2 text-[13px] leading-[18px] text-[#991b1b]">
            {error}
          </p>
        )}
        {mode === "list" && !composing && canAdd && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <button type="button" onClick={() => pickPhoto()} disabled={photoBusy} aria-label="Add photo of the board" className={cn(QUIET_BTN, "flex w-12 shrink-0 items-center justify-center")}>
                <Camera className="size-5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setComposing(true)} className={cn(QUIET_BTN, "flex-1 text-[15px]")}>
                Add note
              </button>
              {canRecord() && (
                <button type="button" onClick={startSession} disabled={session.state === "asking"} className={cn(MAIN_BTN, "flex flex-[1.3] items-center justify-center gap-2")}>
                  <Mic className="size-5" aria-hidden="true" />
                  Record session
                </button>
              )}
            </div>
            <p aria-live="polite" className="m-0 text-center text-[12px] leading-4 text-[#6b7280]">
              {photoBusy
                ? "Adding the photo…"
                : session.state === "asking"
                  ? "Allow the microphone when the phone asks."
                  : session.error || "Keep adding through the day. AI rewrites the summary each time."}
            </p>
          </div>
        )}
        {mode === "list" && composing && (
          <div className="flex flex-col gap-2">
            <label htmlFor="meeting-note-text" className="text-[15px] font-semibold leading-5 text-[#1b2559]">
              New note
            </label>
            <div className="relative flex">
              <textarea
                id="meeting-note-text"
                rows={3}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-describedby={canRecord() ? "meeting-talk-hint" : undefined}
                placeholder="Type the note here"
                className={cn(
                  "w-full resize-none rounded-[10px] border border-[#9aa3b5] bg-white px-3 pt-2.5 text-[16px] leading-6 text-[#1b2559] outline-none focus:outline-2 focus:outline-offset-2 focus:outline-[#1a4fd6]",
                  canRecord() ? "pb-[60px]" : "pb-2.5"
                )}
              />
              {canRecord() && (
                <button
                  type="button"
                  aria-pressed={talk.state === "recording"}
                  disabled={talk.state === "finishing" || talk.state === "asking"}
                  onClick={toggleTalk}
                  className={cn(
                    "absolute inset-x-2 bottom-2 flex h-11 items-center gap-2.5 rounded-[10px] border px-3 text-left text-[14px] font-medium leading-5",
                    talk.state === "recording" ? "border-[#dc2626] bg-[#fee2e2] text-[#dc2626]" : "border-[#f5f6f8] bg-[#f5f6f8] text-[#1b2559]"
                  )}
                >
                  {talk.state === "recording" ? <Square className="size-4 shrink-0 fill-current" aria-hidden="true" /> : <Mic className="size-4 shrink-0" aria-hidden="true" />}
                  <span id="meeting-talk-hint" role="status" className="truncate">
                    {talk.error ||
                      (talk.state === "recording"
                        ? "Listening. Tap to stop and add the text."
                        : talk.state === "finishing"
                          ? "Writing it out…"
                          : talk.state === "asking"
                            ? "Allow the microphone when the phone asks."
                          : "Or just talk. Tap here and AI types it for you.")}
                  </span>
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={cancelNote} className={cn(QUIET_BTN, "flex-1")}>
                Cancel
              </button>
              <button type="button" disabled={!draft.trim() || talk.state === "finishing"} onClick={saveNote} className={cn(MAIN_BTN, "flex-[1.3]")}>
                Save note
              </button>
            </div>
          </div>
        )}
        {rec && (
          <div className="flex gap-3">
            <button
              type="button"
              disabled={session.state === "finishing"}
              onClick={session.state === "paused" ? session.resume : session.pause}
              className={cn(QUIET_BTN, "flex-1")}
            >
              {session.state === "paused" ? "Resume recording" : "Pause for break"}
            </button>
            <button type="button" disabled={session.state === "finishing"} onClick={stopSession} className={cn(MAIN_BTN, "flex-1")}>
              {session.state === "finishing" ? "Summing up…" : "Stop and sum up"}
            </button>
          </div>
        )}
        {mode === "finished" && (
          <div className="flex gap-3">
            {canAdd && (
              <button type="button" onClick={() => setFinished(false)} className={cn(QUIET_BTN, "flex-1")}>
                Add more
              </button>
            )}
            <button type="button" onClick={onClose} className={cn(MAIN_BTN, "flex-1")}>
              Open calendar
            </button>
          </div>
        )}
        {mode === "list" && !canAdd && (
          <button type="button" onClick={onBack} className={cn(QUIET_BTN, "w-full")}>
            Back to meeting
          </button>
        )}
      </footer>
    </>
  );
}

