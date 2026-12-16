// components/DoctorHelp.jsx
//
// Help inside the doctor card (the user, 16 Dec 2026): a one-line bar above
// Coverage. The first time it opens a small drawer (the doctor, a text box, a
// file, Send); after that it opens the BE's one conversation. Each BE has ONE
// ERP Task in the "Doctor Help" project (pages/api/doctors/help.js): a new
// message adds to it and re-opens it. Status: Open, In progress (Working),
// Resolved (Completed).

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Paperclip, X } from "lucide-react";

// One read per page for every card; refreshed after a send.
let store = { data: null, at: 0, promise: null, token: "" };
const listeners = new Set();
const tell = () => listeners.forEach((f) => f(store.data));

async function call(authToken, body) {
  const r = await fetch("/api/doctors/help", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: String(authToken || "") },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || "Couldn't reach the ERP. Try again.");
  return j;
}

function load(authToken, force = false) {
  if (!authToken) return Promise.resolve(null);
  const fresh = store.token === authToken && Date.now() - store.at < 60_000;
  if (!force && fresh && store.data) return Promise.resolve(store.data);
  if (!force && store.promise && store.token === authToken) return store.promise;
  store.token = authToken;
  store.promise = call(authToken, { action: "get" })
    .then((d) => {
      store = { ...store, data: d, at: Date.now(), promise: null };
      tell();
      return d;
    })
    .catch(() => {
      store.promise = null;
      return store.data;
    });
  return store.promise;
}

function useHelp(authToken) {
  const [data, setData] = useState(store.token === authToken ? store.data : null);
  useEffect(() => {
    listeners.add(setData);
    load(authToken);
    return () => listeners.delete(setData);
  }, [authToken]);
  return data;
}

const readFile = (file) =>
  new Promise((ok, bad) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result || "").split(",")[1] || "");
    fr.onerror = () => bad(new Error("Couldn't read the file."));
    fr.readAsDataURL(file);
  });

const STATE_COLOR = { Open: "#475467", "In progress": "#b54708", Resolved: "#067647" };
const fmt = (at) => {
  const d = new Date(String(at || "").replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

const CSS = `
.dhp-bar{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;border:1px solid #e4e7ec;border-radius:8px;padding:6px 10px;background:#f9fafb;font-size:12.5px;color:#344054;white-space:nowrap;cursor:pointer;text-align:left;font-family:inherit}
.dhp-bar:active{background:#f2f4f7}
.dhp-q{width:16px;height:16px;flex:none;border-radius:50%;background:#eef1f8;color:#1e2a5a;display:grid;place-items:center;font-weight:700;font-size:10px}
.dhp-wrap{position:fixed;inset:0;z-index:2147482990;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
.dhp-dim{position:absolute;inset:0;background:rgba(16,24,40,.38);animation:dhpFade .2s ease}
.dhp-sheet{position:relative;width:min(520px,100%);background:#fff;border-radius:18px 18px 0 0;display:flex;flex-direction:column;box-shadow:0 -12px 40px -16px rgba(16,24,40,.35);animation:dhpUp .26s cubic-bezier(.2,.8,.2,1);padding-bottom:env(safe-area-inset-bottom)}
.dhp-tall{height:min(82vh,720px)}
.dhp-grab{width:40px;height:4px;border-radius:4px;background:#d0d5dd;margin:8px auto 0}
.dhp-hd{display:flex;align-items:center;gap:10px;padding:10px 16px 8px}
.dhp-hd b{font-size:16px;color:#101828;flex:1}
.dhp-x{border:0;background:none;font-size:20px;line-height:1;color:#667085;cursor:pointer;padding:4px}
.dhp-st{font-size:11.5px;font-weight:600}
.dhp-about{margin:0 16px 8px;background:#f2f4f7;border-radius:8px;padding:7px 10px;font-size:12.5px;color:#475467;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dhp-about b{color:#1e2a5a}
.dhp-ta{display:block;box-sizing:border-box;margin:0 16px;width:calc(100% - 32px);min-height:96px;border:1px solid #d0d5dd;border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;resize:vertical;outline:none}
.dhp-ta:focus{border-color:#1e2a5a}
.dhp-row{display:flex;gap:8px;align-items:center;margin:8px 16px 14px}
.dhp-up{flex:1;min-width:0;border:1px dashed #c4cad6;border-radius:10px;padding:10px;font-size:13px;color:#344054;background:#fff;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:inherit}
.dhp-send{flex:none;border:0;border-radius:10px;background:#1e2a5a;color:#fff;font-weight:600;font-size:14px;padding:10px 20px;cursor:pointer;font-family:inherit}
.dhp-send:disabled{opacity:.5;cursor:default}
.dhp-err{margin:0 16px 8px;color:#b42318;font-size:12.5px}
.dhp-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;background:#f8f9fb;padding:10px 14px;display:flex;flex-direction:column;gap:8px}
.dhp-msg{max-width:86%;border-radius:12px;padding:8px 11px;font-size:13.5px;line-height:1.4;white-space:pre-wrap;word-break:break-word}
.dhp-me{align-self:flex-end;background:#1e2a5a;color:#fff}
.dhp-team{align-self:flex-start;background:#fff;border:1px solid #eaecf0;color:#101828}
.dhp-tag{display:inline-block;font-size:11px;font-weight:600;background:rgba(255,255,255,.14);border-radius:6px;padding:2px 6px;margin-bottom:4px}
.dhp-att{font-size:12px;opacity:.85;margin-top:4px}
.dhp-msg small{display:block;font-size:11px;opacity:.7;margin-top:4px}
.dhp-foot{border-top:1px solid #f2f4f7;padding-top:8px}
.dhp-foot .dhp-ta{min-height:44px}
@keyframes dhpUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes dhpFade{from{opacity:0}to{opacity:1}}
`;

function Composer({ authToken, doctor, code, onSent, draft = null }) {
  const [text, setText] = useState(() => draft?.text || "");
  const [file, setFile] = useState(() => draft?.file || null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = useRef(null);
  const send = async () => {
    if (!text.trim() || busy) return;
    if (file && file.size > 5 * 1024 * 1024) return setErr("The file is over 5 MB.");
    setBusy(true);
    setErr("");
    try {
      const data = file ? await readFile(file) : "";
      const d = await call(authToken, {
        action: "send",
        doctor,
        code,
        text: text.trim(),
        file: file ? { name: file.name, type: file.type, data } : null,
      });
      store = { ...store, data: d, at: Date.now() };
      tell();
      setText("");
      setFile(null);
      onSent?.();
    } catch (e) {
      setErr(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {doctor || code ? (
        <div className="dhp-about">
          About <b>{doctor || code}</b>
          {doctor && code ? ` · ${code}` : ""}
        </div>
      ) : null}
      <textarea className="dhp-ta" placeholder="Describe the problem…" value={text} onChange={(e) => setText(e.target.value)} />
      <input ref={pick} type="file" hidden accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      {err ? <div className="dhp-err" style={{ marginTop: 8 }}>{err}</div> : null}
      <div className="dhp-row">
        <button type="button" className="dhp-up" onClick={() => pick.current?.click()}>
          <Paperclip size={14} strokeWidth={2} aria-hidden="true" style={{ flex: "none" }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file ? file.name : "Attach file"}</span>
        </button>
        <button type="button" className="dhp-send" disabled={busy || !text.trim()} onClick={send}>
          {busy ? "Sending…" : "Send"}
        </button>
      </div>
    </>
  );
}

function Sheet({ data, authToken, doctor, code, onClose, draft = null }) {
  const messages = data?.messages ?? [];
  const first = !messages.length;
  const listRef = useRef(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  useEffect(() => {
    load(authToken, true);
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [authToken, onClose]);
  const state = data?.state;
  return createPortal(
    <div className="dhp-wrap" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <style>{CSS}</style>
      <div className="dhp-dim" onClick={onClose} />
      <div className={`dhp-sheet ${first ? "" : "dhp-tall"}`} role="dialog" aria-label="Help">
        <div className="dhp-grab" />
        <div className="dhp-hd">
          <b>Help</b>
          {state ? <span className="dhp-st" style={{ color: STATE_COLOR[state] }}>{state}</span> : null}
          <button type="button" className="dhp-x" aria-label="Close" onClick={onClose}>
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        {first ? (
          <Composer authToken={authToken} doctor={doctor} code={code} draft={draft} onSent={draft ? onClose : undefined} />
        ) : (
          <>
            <div className="dhp-list" ref={listRef}>
              {messages.map((m) => (
                <div key={m.id} className={`dhp-msg ${m.mine ? "dhp-me" : "dhp-team"}`}>
                  {m.mine && m.doctor ? (
                    <>
                      <span className="dhp-tag">{m.doctor}</span>
                      <br />
                    </>
                  ) : null}
                  {m.text}
                  {m.file ? (
                  <div className="dhp-att" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Paperclip size={12} strokeWidth={2} aria-hidden="true" /> {m.file}
                  </div>
                ) : null}
                  <small>
                    {m.mine ? "You" : m.by} · {fmt(m.at)}
                  </small>
                </div>
              ))}
            </div>
            <div className="dhp-foot">
              <Composer authToken={authToken} doctor={doctor} code={code} draft={draft} />
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The Help card, first in the Doctors bar: the BE's Task status and how many
 * messages; tapping it opens the same drawer (not about one doctor).
 */
export function DoctorHelpCard({ authToken }) {
  const data = useHelp(authToken);
  const [open, setOpen] = useState(false);
  const n = data?.messages?.length ?? 0;
  const state = n ? data.state : null;
  const last = n ? data.messages[n - 1] : null;
  return (
    <div className="dab-card dab-card1">
      <span className="dab-ch">Help</span>
      <span className="dab-cd">{last ? (last.mine ? "Your last message: " : "Team: ") + last.text : "Ask the team about a doctor"}</span>
      <button type="button" className="dab-pr" onClick={() => setOpen(true)} aria-label={state ? `Help: ${state}. Open the conversation` : "Get help"}>
        <span className="dhp-q" style={{ width: 17, height: 17 }}>?</span>
        <span className="dab-pt">{state ? `${n} message${n === 1 ? "" : "s"}` : "Get help"}</span>
        <span className="dab-pn">
          {state ? <b style={{ fontSize: 12.5, color: STATE_COLOR[state] }}>{state}</b> : <span style={{ color: "#98a2b3" }}>›</span>}
        </span>
      </button>
      <style>{CSS}</style>
      {open ? <Sheet data={data} authToken={authToken} doctor="" code="" onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

/**
 * The same Help drawer opened from elsewhere with a message already written
 * (e.g. a visiting card that can't be saved, the user 16 Dec 2026).
 * `draft`: { text, file? }. The rep can still edit it before Send.
 */
export function DoctorHelpSheet({ authToken, doctor, code, draft, onClose }) {
  const data = useHelp(authToken);
  if (!authToken) return null;
  return (
    <>
      <style>{CSS}</style>
      <Sheet data={data} authToken={authToken} doctor={doctor} code={code} draft={draft} onClose={onClose} />
    </>
  );
}

/** The one-line Help bar for a doctor card. */
export function DoctorHelpBar({ authToken, doctor, code }) {
  const data = useHelp(authToken);
  const [open, setOpen] = useState(false);
  if (!authToken) return null;
  const state = data?.messages?.length ? data.state : null;
  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="dhp-bar" onClick={() => setOpen(true)}>
        <span className="dhp-q">?</span>
        <span>
          Need help? <b style={{ color: "#1e2a5a" }}>Get help</b>
        </span>
        {state ? (
          <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, color: STATE_COLOR[state] }}>{state}</span>
        ) : (
          <span style={{ marginLeft: "auto" }} />
        )}
        <span style={{ color: "#98a2b3" }}>›</span>
      </button>
      {open ? <Sheet data={data} authToken={authToken} doctor={doctor} code={code} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
