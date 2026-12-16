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
import { FileText, Paperclip, SendHorizontal, X } from "lucide-react";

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
.dhp-err{color:#b42318;font-size:12.5px}
.dhp-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;background:#f8f9fb;padding:10px 14px;display:flex;flex-direction:column;gap:8px}
.dhp-msg{max-width:86%;border-radius:12px;padding:8px 11px;font-size:13.5px;line-height:1.4;white-space:pre-wrap;word-break:break-word}
.dhp-me{align-self:flex-end;background:#1e2a5a;color:#fff}
.dhp-team{align-self:flex-start;background:#fff;border:1px solid #eaecf0;color:#101828}
.dhp-tag{display:inline-block;font-size:11px;font-weight:600;background:rgba(255,255,255,.14);border-radius:6px;padding:2px 6px;margin-bottom:4px}
.dhp-att{font-size:12px;opacity:.85;margin-top:4px}
.dhp-msg small{display:block;font-size:11px;opacity:.7;margin-top:4px}
.dhp-foot{border-top:1px solid #f2f4f7;padding-top:8px}
.dhp-foot .dhp-ta{min-height:44px}
.dhp-comp{display:flex;flex-direction:column;gap:8px;padding:0 16px 14px}
.dhp-tags{display:flex;flex-wrap:wrap;gap:6px}
.dhp-tag2{display:inline-flex;align-items:center;max-width:100%;box-sizing:border-box;border-radius:999px;background:#f2f4f7;padding:4px 10px;font-size:12px;color:#475467;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dhp-tag2 b{color:#1e2a5a;font-weight:700}
.dhp-tag2-ctx{background:#eef1f8;color:#1e2a5a}
.dhp-box{border:1px solid #d0d5dd;border-radius:14px;background:#fff;transition:border-color .15s,box-shadow .15s;overflow:hidden}
.dhp-box:focus-within{border-color:#1e2a5a;box-shadow:0 0 0 3px rgba(30,42,90,.1)}
.dhp-box-busy{opacity:.7}
.dhp-in{display:block;box-sizing:border-box;width:100%;min-height:84px;max-height:200px;border:0;outline:none;resize:none;padding:12px 14px 6px;font:inherit;font-size:15px;line-height:1.45;color:#101828;background:transparent}
.dhp-in::placeholder{color:#98a2b3}
.dhp-files{display:flex;flex-direction:column;gap:6px;margin:4px 10px 6px;max-height:156px;overflow-y:auto}
.dhp-file{display:flex;align-items:center;gap:10px;flex:none;padding:6px 6px 6px 6px;border:1px solid #eaecf0;border-radius:10px;background:#f9fafb}
.dhp-file-bad{border-color:#fecdca;background:#fef3f2}
.dhp-thumb{flex:none;width:40px;height:40px;border-radius:7px;object-fit:cover;background:#fff;box-shadow:0 0 0 1px rgba(16,24,40,.08)}
.dhp-thumb-doc{display:grid;place-items:center;color:#475467}
.dhp-fname{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:13px;color:#101828}
.dhp-fname span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.dhp-fname small{font-size:11.5px;color:#667085}
.dhp-file-bad .dhp-fname small{color:#b42318}
.dhp-fx{flex:none;display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:50%;background:transparent;color:#667085;cursor:pointer}
.dhp-fx:active{background:#eaecf0}
.dhp-bar2{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px 8px 8px;border-top:1px solid #f2f4f7}
.dhp-att2{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 10px;border:0;border-radius:9px;background:transparent;color:#344054;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.dhp-att2:active{background:#f2f4f7}
.dhp-send2{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 16px;border:0;border-radius:10px;background:#1e2a5a;color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.dhp-send2:disabled{background:#c4cad6;cursor:default}
.dhp-foot .dhp-in{min-height:44px}
.dhp-foot .dhp-comp{padding-top:2px}
@keyframes dhpUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes dhpFade{from{opacity:0}to{opacity:1}}
`;

function Composer({ authToken, doctor, code, onSent, draft = null }) {
  const [text, setText] = useState(() => draft?.text || "");
  const [files, setFiles] = useState(() => (draft?.file ? [draft.file] : []));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = useRef(null);
  const send = async () => {
    if (!text.trim() || busy) return;
    if (files.some(tooBig)) return setErr("A file is over 5 MB. Remove it to send.");
    setBusy(true);
    setErr("");
    try {
      const datas = await Promise.all(files.map(readFile));
      const d = await call(authToken, {
        action: "send",
        doctor,
        code,
        // draft.context: which record this is about, added under the rep's words.
        text: draft?.context ? `${text.trim()}\n\n${draft.context}` : text.trim(),
        file: files[0] ? { name: files[0].name, type: files[0].type, data: datas[0] } : null,
      });
      store = { ...store, data: d, at: Date.now() };
      tell();
      setText("");
      setFiles([]);
      onSent?.();
    } catch (e) {
      setErr(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };
  const addFiles = (list) => {
    const picked = Array.from(list || []);
    if (!picked.length) return;
    setErr("");
    setFiles((cur) => {
      // One file: a new pick replaces the one attached.
      return MAX_FILES === 1 ? picked.slice(0, 1) : [...cur, ...picked].slice(0, MAX_FILES);
    });
  };
  const anyBig = files.some(tooBig);
  const canSend = Boolean(text.trim()) && !busy && !anyBig;
  return (
    <div className="dhp-comp">
      {doctor || code || draft?.context ? (
        <div className="dhp-tags">
          {doctor || code ? (
            <span className="dhp-tag2">
              <b>{doctor || code}</b>
              {doctor && code ? <span>{"\u00a0· "}{code}</span> : null}
            </span>
          ) : null}
          {draft?.context ? <span className="dhp-tag2 dhp-tag2-ctx">{draft.context}</span> : null}
        </div>
      ) : null}
      <div className={`dhp-box${busy ? " dhp-box-busy" : ""}`}>
        <textarea
          className="dhp-in"
          placeholder={draft?.placeholder || "Describe the problem…"}
          aria-label={draft?.placeholder || "Describe the problem"}
          autoFocus={Boolean(draft)}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              if (canSend) send();
            }
          }}
          rows={3}
        />
        {files.length ? (
          <div className="dhp-files">
            {files.map((f, i) => (
              <FileChip key={`${f.name}-${f.size}-${i}`} file={f} busy={busy} onRemove={() => setFiles((cur) => cur.filter((_, k) => k !== i))} />
            ))}
          </div>
        ) : null}
        <div className="dhp-bar2">
          <input ref={pick} type="file" hidden accept="image/*,application/pdf" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <button type="button" className="dhp-att2" onClick={() => pick.current?.click()} disabled={busy}>
            <Paperclip size={15} strokeWidth={2} aria-hidden="true" />
            {files.length ? "Change file" : "Photo or PDF"}
          </button>
          <button type="button" className="dhp-send2" disabled={!canSend} onClick={send}>
            {busy ? "Sending…" : "Send"}
            {busy ? null : <SendHorizontal size={15} strokeWidth={2.2} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {err ? <div className="dhp-err">{err}</div> : null}
    </div>
  );
}

const MAX_FILES = 1; // one file per message (the user, 16 Dec 2026)
const tooBig = (f) => f.size > 5 * 1024 * 1024;

/** One attached file: thumbnail (photos) or a page icon, name, size, remove. */
function FileChip({ file, busy, onRemove }) {
  const [thumb, setThumb] = useState("");
  useEffect(() => {
    if (!String(file.type || "").startsWith("image/")) return undefined;
    const url = URL.createObjectURL(file);
    setThumb(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const big = tooBig(file);
  return (
    <div className={`dhp-file${big ? " dhp-file-bad" : ""}`}>
      {thumb ? <img src={thumb} alt="" className="dhp-thumb" /> : <span className="dhp-thumb dhp-thumb-doc"><FileText size={16} strokeWidth={2} aria-hidden="true" /></span>}
      <span className="dhp-fname">
        <span>{file.name}</span>
        <small>{big ? "Over 5 MB, remove it" : sizeOf(file.size)}</small>
      </span>
      <button type="button" className="dhp-fx" aria-label={`Remove ${file.name}`} onClick={onRemove} disabled={busy}>
        <X size={14} strokeWidth={2.4} aria-hidden="true" />
      </button>
    </div>
  );
}

const sizeOf = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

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
 * `draft`: { text?, file?, placeholder?, context? }. `context` (which record
 * it is about) is shown and sent under the rep's own words.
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
