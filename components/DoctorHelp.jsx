// components/DoctorHelp.jsx
//
// Help on the doctor page (the user, 16 Dec 2026): one chat per person, a
// status per ticket (pages/api/doctors/help.js: a sub-task per ticket in ERP).
// Typing continues the current ticket until "New ticket" is tapped: from a
// doctor's card that doctor's newest one (none yet: a new ticket about them),
// from the Doctors bar the newest of all. A comment the team writes in ERP shows as a reply tagged with its
// ticket; Reply under it (or swiping a message towards the middle) sends to that ticket,
// then the box is back on the current one. Open, In progress (Working), Resolved (Completed).

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, Paperclip, Plus, Reply, SendHorizontal, X } from "lucide-react";

// One read per page for every card; refreshed after a send.
let store = { data: null, at: 0, promise: null, token: "", sent: 0 };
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
  const sent = store.sent; // a read that started before a send is stale
  store.promise = call(authToken, { action: "get" })
    .then((d) => {
      if (sent !== store.sent) return store.data;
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

const STATE_BG = { Open: "#eceef2", "In progress": "#fff1e3", Resolved: "#dcfae6" };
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
.dhp-st{flex:none;display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;border-radius:99px;padding:2px 8px}
.dhp-st:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.dhp-about{margin:0 16px 8px;background:#f2f4f7;border-radius:8px;padding:7px 10px;font-size:12.5px;color:#475467;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dhp-about b{color:#1e2a5a}
.dhp-foot .dhp-err{margin:0 16px 8px}
.dhp-err{color:#b42318;font-size:12.5px}
.dhp-list{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;background:#f8f9fb;padding:10px 14px;display:flex;flex-direction:column;gap:8px}
.dhp-msg{max-width:86%;border-radius:12px;padding:8px 11px;font-size:13.5px;line-height:1.4;white-space:pre-wrap;word-break:break-word}
.dhp-me{align-self:flex-end;background:#1e2a5a;color:#fff}
.dhp-team{align-self:flex-start;background:#fff;border:1px solid #eaecf0;color:#101828}
.dhp-me,.dhp-team{min-width:min(210px,70%)}
.dhp-qh{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:12px;margin-bottom:5px;white-space:nowrap}
.dhp-dr{font-size:11.5px;font-weight:600;opacity:.8;margin-bottom:2px}
.dhp-tag{border-left:3px solid #1e2a5a;background:#eef1f8;border-radius:6px;padding:4px 9px;margin-bottom:6px;font-size:12px;color:#475467;white-space:normal}
.dhp-tag b{display:block;font-size:11.5px;color:#1e2a5a}
.dhp-tag span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dhp-me .dhp-tag{background:rgba(255,255,255,.13);border-color:#9fabd0;color:#dfe4f3}
.dhp-me .dhp-tag b{color:#fff}
.dhp-sw{position:relative;touch-action:pan-y}
.dhp-swi{position:absolute;left:-34px;top:50%;width:26px;height:26px;margin-top:-13px;border-radius:50%;background:#e4e7ec;color:#1e2a5a;display:grid;place-items:center;opacity:var(--dhp-swipe,0);pointer-events:none}
.dhp-me .dhp-swi{left:auto;right:-34px}
.dhp-re{display:inline-flex;align-items:center;gap:5px;border:0;background:none;color:#1e2a5a;font:inherit;font-size:12px;font-weight:600;padding:2px 6px 6px;margin-top:-4px;cursor:pointer}
.dhp-cur{display:flex;align-items:center;gap:8px;margin:0 14px 8px;font-size:12.5px;color:#475467;min-height:30px}
.dhp-cur.on{background:#eef1f8;border-radius:8px;padding:2px 4px 2px 10px}
.dhp-cur>span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dhp-cur b{color:#1e2a5a}
.dhp-who{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis}
.dhp-new{flex:none;display:inline-flex;align-items:center;gap:4px;border:1px solid #d0d5dd;border-radius:99px;background:#fff;color:#1e2a5a;font:inherit;font-size:12px;font-weight:600;padding:5px 11px 5px 8px;cursor:pointer}
.dhp-line{display:flex;align-items:flex-end;gap:8px;margin:0 14px 14px}
.dhp-line textarea{flex:1;min-width:0;box-sizing:border-box;height:42px;max-height:120px;border:1px solid #d0d5dd;border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;line-height:20px;resize:none;outline:none}
.dhp-line textarea:focus{border-color:#1e2a5a}
.dhp-ic{flex:none;width:42px;height:42px;display:grid;place-items:center;border:0;border-radius:12px;background:none;color:#667085;cursor:pointer}
.dhp-ic.go{background:#1e2a5a;color:#fff}
.dhp-ic:disabled{opacity:.5;cursor:default}
.dhp-att{font-size:12px;opacity:.85;margin-top:4px}
.dhp-msg small{display:block;font-size:11px;opacity:.7;margin-top:4px}
.dhp-foot{border-top:1px solid #f2f4f7;padding-top:8px}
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
.dhp-foot .dhp-files{margin:0 14px 8px}
.dhp-foot .dhp-tags{margin:0 14px 8px}
@keyframes dhpUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes dhpFade{from{opacity:0}to{opacity:1}}
`;

const State = ({ s }) => <span className="dhp-st" style={{ color: STATE_COLOR[s], background: STATE_BG[s] }}>{s}</span>;
const Tag = ({ t }) => (
  <div className="dhp-tag">
    <b>Ticket #{t.n}</b>
    <span>{t.title}</span>
  </div>
);

const tooBig = (f) => f.size > 5 * 1024 * 1024;

/**
 * Text, file and Send. `ticket` null starts a new ticket. `draft.context`
 * (which record this is about) goes under the rep's words, on one message only.
 */
function useComposer({ authToken, ticket, doctor, code, onSent, draft }) {
  const [text, setText] = useState(() => draft?.text || "");
  const [file, setFile] = useState(() => draft?.file || null);
  const [context, setContext] = useState(() => draft?.context || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // A photo or PDF can go on its own, without words.
  const ready = Boolean(text.trim() || file) && !busy;
  const send = async () => {
    if (!ready) return;
    if (file && tooBig(file)) return setErr("The file is over 5 MB. Remove it to send.");
    setBusy(true);
    setErr("");
    try {
      const data = file ? await readFile(file) : "";
      const { warn, ...d } = await call(authToken, {
        action: "send",
        ticket: ticket || "",
        doctor,
        code,
        text: [text.trim(), context].filter(Boolean).join("\n\n"),
        file: file ? { name: file.name, type: file.type, data } : null,
      });
      store = { ...store, data: d, at: Date.now(), sent: store.sent + 1 };
      tell();
      setText("");
      setFile(null);
      setContext("");
      if (warn) setErr(warn);
      onSent?.(warn);
    } catch (e) {
      setErr(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };
  return { text, setText, file, setFile, context, busy, err, ready, send };
}

const ACCEPT = "image/*,application/pdf";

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

/** The very first message: a small drawer, no chat yet. */
function FirstTicket({ c, doctor, code, draft }) {
  const pick = useRef(null);
  const canSend = c.ready && !(c.file && tooBig(c.file));
  const hint = draft?.placeholder || "Describe the problem";
  return (
    <div className="dhp-comp">
      {doctor || code || c.context ? (
        <div className="dhp-tags">
          {doctor || code ? (
            <span className="dhp-tag2">
              <b>{doctor || code}</b>
              {doctor && code ? <span>{"\u00a0· "}{code}</span> : null}
            </span>
          ) : null}
          {c.context ? <span className="dhp-tag2 dhp-tag2-ctx">{c.context}</span> : null}
        </div>
      ) : null}
      <div className={`dhp-box${c.busy ? " dhp-box-busy" : ""}`}>
        <textarea
          className="dhp-in"
          placeholder={draft?.placeholder || "Describe the problem…"}
          aria-label={hint}
          autoFocus={Boolean(draft)}
          value={c.text}
          onChange={(e) => c.setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              if (canSend) c.send();
            }
          }}
          rows={3}
        />
        {c.file ? (
          <div className="dhp-files">
            <FileChip file={c.file} busy={c.busy} onRemove={() => c.setFile(null)} />
          </div>
        ) : null}
        <div className="dhp-bar2">
          <input
            ref={pick}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(e) => {
              if (e.target.files?.[0]) c.setFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <button type="button" className="dhp-att2" onClick={() => pick.current?.click()} disabled={c.busy}>
            <Paperclip size={15} strokeWidth={2} aria-hidden="true" />
            {c.file ? "Change file" : "Photo or PDF"}
          </button>
          <button type="button" className="dhp-send2" disabled={!canSend} onClick={c.send}>
            {c.busy ? "Sending…" : "Send"}
            {c.busy ? null : <SendHorizontal size={15} strokeWidth={2.2} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {c.err ? <div className="dhp-err">{c.err}</div> : null}
    </div>
  );
}

const SWIPE_AT = 52; // px across before letting go replies

/**
 * Swipe a message towards the middle to reply (touch; the Reply button does the
 * same): the team's, on the left, to the right (dir 1); your own, on the right,
 * to the left (dir -1). The user, 16 Dec 2026.
 */
function useSwipeReply(on, dir) {
  const row = useRef(null);
  const start = useRef(null);
  const show = (x, ease) => {
    const el = row.current;
    if (!el) return;
    el.style.transition = ease ? "transform .18s ease" : "none";
    el.style.transform = x ? `translateX(${x * dir}px)` : "";
    el.style.setProperty("--dhp-swipe", String(Math.min(1, x / SWIPE_AT)));
  };
  const end = (reply) => {
    const s = start.current;
    start.current = null;
    if (!s?.side) return;
    show(0, true);
    if (reply && s.x >= SWIPE_AT) on();
  };
  if (!on) return {};
  return {
    ref: row,
    onPointerDown: (e) => {
      // The screen's edges are the phone's own Back swipe.
      if (e.pointerType === "mouse" || e.clientX < 24 || e.clientX > window.innerWidth - 24) return;
      start.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, side: false };
    },
    onPointerMove: (e) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = (e.clientX - s.x0) * dir;
      const dy = Math.abs(e.clientY - s.y0);
      if (!s.side) {
        if (dy > 10) start.current = null; // scrolling the chat
        else if (dx > 10 && dx > dy * 1.5) {
          s.side = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        if (!s.side) return;
      }
      s.x = Math.max(0, Math.min(72, dx));
      show(s.x, false);
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
  };
}

function Message({ m, t, current, onReply }) {
  const swipe = useSwipeReply(t ? () => onReply(t.id) : null, m.mine ? -1 : 1);
  // The doctor is on the ticket; said again only when a message is about another.
  const doctor = m.mine && (m.first || m.doctor !== t?.doctor) ? m.doctor : "";
  const replyable = t && (!m.mine || (m.first && t.id !== current));
  return (
    <>
      <div className={`dhp-msg ${m.mine ? "dhp-me" : "dhp-team"}${t ? " dhp-sw" : ""}`} {...swipe}>
        {t ? (
          <span className="dhp-swi" aria-hidden="true">
            <Reply size={16} strokeWidth={2} />
          </span>
        ) : null}
        {t && m.first ? (
          <div className="dhp-qh">
            <b>Ticket #{t.n}</b>
            <State s={t.state} />
          </div>
        ) : t ? (
          <Tag t={t} />
        ) : null}
        {doctor ? <div className="dhp-dr">{doctor}</div> : null}
        {m.text}
        {m.file ? (
          <div className="dhp-att" style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <Paperclip size={12} strokeWidth={2} aria-hidden="true" style={{ flex: "none" }} /> {m.file}
          </div>
        ) : null}
        <small>
          {m.mine ? "You" : m.by} · {fmt(m.at)}
        </small>
      </div>
      {replyable ? (
        <button type="button" className="dhp-re" style={{ alignSelf: m.mine ? "flex-end" : "flex-start" }} onClick={() => onReply(t.id)} aria-label={`Reply on ticket #${t.n}`}>
          <Reply size={14} strokeWidth={2} aria-hidden="true" /> Reply
        </button>
      ) : null}
    </>
  );
}

function Sheet({ data, authToken, doctor, code, onClose, draft = null }) {
  const messages = data?.messages ?? [];
  const tickets = data?.tickets ?? [];
  const byId = new Map(tickets.map((t) => [t.id, t]));
  // Opened from a doctor: that doctor's newest ticket, or a new one about them.
  // Opened from the Doctors bar: the newest ticket of all.
  const about = [doctor, code].filter(Boolean).join(" · ");
  const ofDoctor = (t) => Boolean(code) && String(t.doctor).split(" · ").pop().trim() === String(code).trim();
  const current = (about ? tickets.filter(ofDoctor) : tickets).at(-1) ?? null;
  // Where the box sends: "" the current ticket, "new", or the ticket replied to.
  const [to, setTo] = useState("");
  const target = to === "new" ? null : byId.get(to) ?? current;
  // A reply on another doctor's ticket is not about the doctor on screen.
  const here = !target || ofDoctor(target);
  const c = useComposer({ authToken, ticket: target?.id, doctor: here ? doctor : "", code: here ? code : "", draft, onSent: (warn) => {
    setTo("");
    // "Raise help" with no chat yet: sent, so the drawer closes.
    if (draft && !tickets.length && !warn) onClose();
  } });
  const pick = useRef(null);
  const box = useRef(null);
  const listRef = useRef(null);
  const aim = (next) => {
    setTo(next);
    box.current?.focus();
  };
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "42px";
    el.style.height = `${Math.min(120, el.scrollHeight + 2)}px`;
  }, [c.text]);
  useEffect(() => {
    load(authToken, true);
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [authToken, onClose]);
  const aimed = target?.id !== current?.id; // away from where the box starts
  const who = target ? target.doctor : about;
  return createPortal(
    <div className="dhp-wrap" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <style>{CSS}</style>
      <div className="dhp-dim" onClick={onClose} />
      <div className={`dhp-sheet ${tickets.length ? "dhp-tall" : ""}`} role="dialog" aria-label="Help">
        <div className="dhp-grab" />
        <div className="dhp-hd">
          <b>Help</b>
          <button type="button" className="dhp-x" aria-label="Close" onClick={onClose}>
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        {!data ? (
          <div className="dhp-about" style={{ background: "none" }}>Loading your tickets…</div>
        ) : !tickets.length ? (
          <FirstTicket c={c} doctor={doctor} code={code} draft={draft} />
        ) : (
          <>
            <div className="dhp-list" ref={listRef}>
              {messages.map((m) => (
                <Message key={m.id} m={m} t={byId.get(m.ticket)} current={current?.id} onReply={aim} />
              ))}
            </div>
            <div className="dhp-foot">
              <div className={`dhp-cur${aimed ? " on" : ""}`} aria-live="polite">
                <span>
                  {who ? <b className="dhp-who">{who}</b> : null}
                  {target ? `${aimed ? "Replying to ticket" : "Ticket"} #${target.n} · ${target.title}` : "New ticket"}
                </span>
                {aimed ? (
                  <button type="button" className="dhp-x" aria-label={current ? `Back to ticket #${current.n}` : "Back to the new ticket"} onClick={() => aim("")}>
                    <X size={16} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                ) : !target ? null : (
                  <button type="button" className="dhp-new" onClick={() => aim("new")}>
                    <Plus size={14} strokeWidth={2.2} aria-hidden="true" /> New ticket
                  </button>
                )}
              </div>
              {c.err ? <div className="dhp-err">{c.err}</div> : null}
              {c.context ? (
                <div className="dhp-tags">
                  <span className="dhp-tag2 dhp-tag2-ctx">{c.context}</span>
                </div>
              ) : null}
              {c.file ? (
                <div className="dhp-files">
                  <FileChip file={c.file} busy={c.busy} onRemove={() => c.setFile(null)} />
                </div>
              ) : null}
              <div className="dhp-line">
                <input
                  ref={pick}
                  type="file"
                  hidden
                  accept={ACCEPT}
                  onChange={(e) => {
                    c.setFile(e.target.files?.[0] || null);
                    e.target.value = "";
                  }}
                />
                <button type="button" className="dhp-ic" style={{ width: 28 }} aria-label="Attach a file" onClick={() => pick.current?.click()}>
                  <Paperclip size={19} strokeWidth={2} aria-hidden="true" />
                </button>
                <textarea ref={box} rows={1} aria-label="Message" placeholder={c.context && draft?.placeholder ? draft.placeholder : target ? "Type a message" : "Describe the problem"} value={c.text} onChange={(e) => c.setText(e.target.value)} />
                <button type="button" className="dhp-ic go" aria-label={c.busy ? "Sending" : "Send"} disabled={!c.ready} onClick={c.send}>
                  <SendHorizontal size={18} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** All the tickets in two words: how many still wait, or that none does. */
function summary(tickets) {
  if (!tickets?.length) return null;
  const left = tickets.filter((t) => t.state !== "Resolved");
  if (!left.length) return { text: "All resolved", color: STATE_COLOR.Resolved };
  return { text: `${left.length} pending`, color: STATE_COLOR[left.some((t) => t.state === "In progress") ? "In progress" : "Open"] };
}

/**
 * The Help card, first in the Doctors bar: how many tickets and how many are
 * pending; tapping it opens the same drawer (not about one doctor).
 */
export function DoctorHelpCard({ authToken }) {
  const data = useHelp(authToken);
  const [open, setOpen] = useState(false);
  const n = data?.tickets?.length ?? 0;
  const sum = summary(data?.tickets);
  const last = n ? data.messages[data.messages.length - 1] : null;
  return (
    <div className="dab-card dab-card1">
      <span className="dab-ch">Help</span>
      <span className="dab-cd">{last ? (last.mine ? "Your last message: " : "Team: ") + (last.text || last.file) : "Ask the team about a doctor"}</span>
      <button type="button" className="dab-pr" onClick={() => setOpen(true)} aria-label={sum ? `Help: ${sum.text}. Open the chat` : "Get help"}>
        <span className="dhp-q" style={{ width: 17, height: 17 }}>?</span>
        <span className="dab-pt">{n ? `${n} ticket${n === 1 ? "" : "s"}` : "Get help"}</span>
        <span className="dab-pn">
          {sum ? <b style={{ fontSize: 12.5, color: sum.color }}>{sum.text}</b> : <span style={{ color: "#98a2b3" }}>›</span>}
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

/** The one-line Help bar for a doctor card: no status here (the user, 16 Dec 2026). */
export function DoctorHelpBar({ authToken, doctor, code }) {
  const data = useHelp(authToken);
  const [open, setOpen] = useState(false);
  if (!authToken) return null;
  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="dhp-bar" onClick={() => setOpen(true)}>
        <span className="dhp-q">?</span>
        <span>
          Need help? <b style={{ color: "#1e2a5a" }}>Get help</b>
        </span>
        <span style={{ marginLeft: "auto", color: "#98a2b3" }}>›</span>
      </button>
      {open ? <Sheet data={data} authToken={authToken} doctor={doctor} code={code} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
