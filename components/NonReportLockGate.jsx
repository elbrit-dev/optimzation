import { useEffect, useMemo, useState } from 'react';
import { Clock, Loader2, Lock } from 'lucide-react';
import { getEndpointConfigFromUrlKeyAsync } from '@/app/graphql-playground/constants';
import { loadNrStatus, sendLockReason, useNrStatus } from '@calendar/lib/field-expenses/nonreport-days';

/* The app lock (3 Dec 2026, the owner): LOCK_AT working days IN A ROW not
   reported and not sent (the ERP works them out live -- Server Script "Field
   Non-Reported Day API", action=status) and the WHOLE app is replaced by this
   screen: nothing works until HR unlocks it. The rep gives a reason, which goes
   to the HR team; HR marks each day (LOP or a leave type) or unlocks it for a
   few days to send them.

   Mounted in _app around every page, like MaintenanceGate. Field roster only
   (the ERP answers field: 0 for everyone else); a failed read never locks. */

const POLL_MS = 3 * 60 * 1000;
const SKIP = ['/login', '/plasmic-host', '/google-callback', '/dev', '/device-check'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayLabel = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
};
const when = (s) => {
  const d = new Date(String(s || '').replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

function readToken() {
  try {
    return String(window.localStorage.getItem('token') || '').trim();
  } catch {
    return '';
  }
}

function useConn() {
  const [conn, setConn] = useState(null);
  useEffect(() => {
    if (SKIP.some((p) => window.location.pathname.startsWith(p))) return undefined;
    let alive = true;
    const pick = async () => {
      const token = readToken();
      if (!token) return;
      // the ERP the app is built for (apphosting NEXT_PUBLIC_GRAPHQL_ENDPOINT_ERP), else the signed-in endpoint list
      let endpointUrl = process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT_ERP || '';
      if (!endpointUrl) {
        try {
          endpointUrl = (await getEndpointConfigFromUrlKeyAsync('ERP')).endpointUrl || '';
        } catch {
          /* no ERP: never lock */
        }
      }
      try {
        if (alive && endpointUrl) setConn((c) => (c?.token === token ? c : { origin: new URL(endpointUrl).origin, token }));
      } catch {
        /* a bad URL: never lock */
      }
    };
    pick();
    // signing in later: the token appears
    const id = setInterval(pick, 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return conn;
}

export default function NonReportLockGate({ children }) {
  const conn = useConn();
  const st = useNrStatus(!!conn, conn);
  useEffect(() => {
    if (!conn) return undefined;
    const again = () => document.visibilityState === 'visible' && loadNrStatus(conn);
    const id = setInterval(() => loadNrStatus(conn, true), POLL_MS);
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('focus', again);
    };
  }, [conn]);
  const data = st.data;
  if (!conn || !data?.field || !data.locked) return children;
  return <LockScreen data={data} conn={conn} />;
}

function LockScreen({ data, conn }) {
  const lock = data.lock;
  const waiting = lock?.status === 'waiting';
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const days = useMemo(() => (data.days || []).filter((d) => d.state === 'none').map((d) => d.date), [data.days]);
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      await sendLockReason(reason.trim(), conn);
      setEditing(false);
      setReason('');
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  };
  const form = !waiting || editing;
  return (
    <div className="fixed inset-0 z-[2147483000] flex flex-col bg-gray-50" role="alertdialog" aria-label="The app is locked">
      <div className="mx-auto flex w-full max-w-md min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-4 pt-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className={`flex h-16 w-16 items-center justify-center rounded-full ${form ? 'bg-red-50' : 'bg-amber-50'}`}>
            {form ? <Lock className="h-7 w-7 text-red-700" /> : <Clock className="h-7 w-7 text-amber-700" />}
          </span>
          <b className="text-[20px] font-bold text-gray-900">{form ? 'Elbrit One is locked' : 'Waiting for HR'}</b>
          <p className="text-[13px] leading-snug text-gray-600">
            {form ? `${data.lock_at || 3} working days in a row not reported. Tell HR why to unlock.` : `Sent ${when(lock.edited_at || lock.sent_at)}.`}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-1.5">
          {days.map((d) => (
            <span key={d} className="rounded-lg bg-red-50 px-2 py-1 text-[12px] font-semibold text-red-700">
              {dayLabel(d)}
            </span>
          ))}
        </div>
        {lock?.status === 'kept' && !waiting && lock.note && (
          <p className="rounded-xl bg-white px-3 py-2.5 text-[13px] text-gray-800 shadow-sm">
            <b>HR:</b> “{lock.note}”
          </p>
        )}
        {form ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Why?</span>
            <textarea
              rows={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. unwell, family emergency"
              className="w-full resize-none rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-[14px] text-gray-900 outline-none focus:border-blue-600"
            />
          </label>
        ) : (
          <div className="rounded-xl bg-white px-3 py-2.5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">You wrote</p>
            <p className="mt-1 text-[13px] leading-snug text-gray-900">“{lock.reason}”</p>
          </div>
        )}
        {err && <p className="text-[12.5px] font-semibold text-red-700">{err}</p>}
      </div>
      <div className="border-t border-gray-200 bg-white px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto flex max-w-md flex-col gap-2">
          {form ? (
            <button
              type="button"
              disabled={busy || reason.trim().length < 10}
              onClick={send}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-blue-600 text-[15px] font-bold text-white disabled:bg-gray-200 disabled:text-gray-500"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Send to HR
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (setReason(lock.reason || ''), setEditing(true))}
              className="min-h-[48px] rounded-2xl border border-gray-300 bg-white text-[15px] font-bold text-gray-800"
            >
              Edit my reason
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
