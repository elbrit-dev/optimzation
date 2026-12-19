/* The rep-side survey API against the real ERP — SURVEYS_CONTEXT.md §4,
 * as the SIGNED-IN PERSON (§5.1). Same functions and shapes as mockApi.js:
 *
 *   getMyList()                    GET  survey_my_list
 *   getMySubjects(campaign, q)     GET  survey_my_subjects (campaign, q, start, limit)
 *   startSubject(campaign, name)   POST survey_start_subject
 *   uploadFile(file, onProgress)   POST upload_file — multipart, is_private=1, with progress
 *   submitResponse(response, a)    POST survey_submit_response — answers as a JSON string
 *
 * HOW IT CALLS, as the rest of the app does (Ring Nav's useErpTiles,
 * Secondary's writer):
 *   host    the /tokens row `gqlEnvironment` names, resolved by
 *           getEndpointConfigFromUrlKeyAsync — or `endpointUrl` given
 *           directly (the dev harness's local UAT)
 *   who     Authorization: token <key:secret> — the person's OWN token
 *           (`gqlToken`). Never a shared key: every script answers for
 *           frappe.session.user. No token, no call.
 *   errors  the ERP's own sentence (Secondary's erpErrorMessage digs it out
 *           of _server_messages) — they are written for people. A CSRF
 *           refusal is explained (§5.2): with token auth it should not
 *           happen; when it does the request went out as a browser session.
 *
 * `allowWrites: false` refuses start / upload / submit before anything is
 * sent — the dev harness sets it on production hosts. */

import { getEndpointConfigFromUrlKeyAsync } from '@/app/graphql-playground/constants';
import { authHeader } from '@/app/ring-nav/data/useErpTiles';
import { erpErrorMessage } from '@/app/secondary-entry/data/writes';

export const CSRF_MESSAGE =
  'The ERP refused this as a browser-session request without its security token (CSRFTokenError). The app should send your own ERP token — sign in again; if it keeps happening, tell IT the app is calling the ERP with cookies instead of a token.';
const SLOW_MESSAGE = 'The connection is too slow right now. Try again.';
/* an upload that stands still: the second way starts after this (plus a little for a bigger file), and both are given up after */
const UPLOAD_QUIET_MS = 8000;
const UPLOAD_GIVE_UP_MS = 45000;
const UPLOAD_SECOND_MAX = 25 * 1024 * 1024; /* what our server takes */
const OFFLINE_MESSAGE = 'No internet right now. Check your connection and try again.';
/* 19 Dec 2026 (a BE's Send said "Could not reach the ERP … CORS — see SURVEYS_CONTEXT.md") · no connection, or too slow:
   in plain words, and marked `offline` so a screen can say what to do next in its own words */
const offline = (msg = OFFLINE_MESSAGE) => Object.assign(new Error(msg), { offline: true });
const PROD_BLOCKED = 'Sending to the production ERP is switched off here — test on UAT.';

/* The person-facing sentence for a refused or failed call. */
export function surveyErrorMessage(json, status) {
  const exc = `${json?.exc_type ?? ''} ${json?.exception ?? ''}`;
  if (/CSRFTokenError/.test(exc) || (status === 400 && /Invalid Request/i.test(JSON.stringify(json ?? {})))) return CSRF_MESSAGE;
  if ((status === 401 || status === 403) && !json?._server_messages) return 'The ERP did not accept your login. Sign in again.';
  return erpErrorMessage(json, status);
}

/* `strictEnvironment`: the /tokens registry answers an unknown name with
   its DEFAULT row — a typo would quietly read and write another ERP. With
   it on, the row found must carry exactly the name asked for, or nothing
   is sent. */
export function createErpApi({ endpointUrl, gqlEnvironment = 'ERP', gqlToken, allowWrites = true, strictEnvironment = false, fetchImpl, XHR } = {}) {
  const auth = authHeader(gqlToken);
  const doFetch = fetchImpl ?? ((...a) => fetch(...a));
  let originPromise = null;
  const origin = () => {
    originPromise ??= (async () => {
      let url = endpointUrl;
      if (!url) {
        const config = await getEndpointConfigFromUrlKeyAsync(gqlEnvironment);
        if (strictEnvironment && config?.name !== gqlEnvironment) {
          throw new Error(`No ERP named "${gqlEnvironment}" in /tokens. Set gqlEnvironment to a row name exactly as it is there (e.g. UAT or ERP).`);
        }
        url = config?.endpointUrl;
      }
      if (!url) throw new Error(`No ERP is set up for "${gqlEnvironment}".`);
      return new URL(url).origin;
    })();
    originPromise.catch(() => {
      originPromise = null;
    });
    return originPromise;
  };
  const needAuth = () => {
    if (!auth) throw new Error('Sign in to see your surveys.');
  };
  const needWrites = () => {
    if (!allowWrites) throw new Error(PROD_BLOCKED);
  };

  async function call(method, name, { query, body } = {}) {
    needAuth();
    const base = await origin();
    const qs = query ? `?${new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== ''))}` : '';
    let res;
    try {
      res = await doFetch(`${base}/api/method/${name}${qs}`, {
        method,
        headers: { Authorization: auth, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw offline();
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.exc_type || json?.exception) throw new Error(surveyErrorMessage(json, res.status));
    return json?.message;
  }

  return {
    source: 'erp',

    getMyList: () => call('GET', 'survey_my_list'),

    /* 27 Nov 2026 · Survey Studio: lat / lng = "near me" (5 km), q = search the whole ERP */
    /* 5 Dec 2026 · pick: 'distributor' — a Table's rows: the rep's distributors, whatever the survey is about */
    getMySubjects: (campaign, q = '', { start = 0, limit = 200, lat, lng, pick } = {}) =>
      call('GET', 'survey_my_subjects', { query: { campaign, q: q.trim(), start, limit, ...(lat != null && lng != null ? { lat, lng } : {}), ...(pick ? { pick } : {}) } }),

    async startSubject(campaign, subject) {
      needWrites();
      return call('POST', 'survey_start_subject', { body: { campaign, subject } });
    },

    /* XMLHttpRequest, not fetch: only XHR reports upload progress. Private,
       as the person (§4) — survey_submit_response refuses anyone else's.
       17 Dec 2026 (user: "it was kept at reading for 2 mins") · one connection that hung held a 96 KB photo for 74 s: the
       upload had no limit. A file that stops moving (a few seconds, longer for a big one) now goes a SECOND WAY too, through
       our own server (pages/api/survey/ai-job action=upload), and whichever arrives first is used. Neither → an error with
       Try again, never an endless wait. onSlow: told once when the second way starts. */
    async uploadFile(file, onProgress, { onSlow } = {}) {
      needAuth();
      needWrites();
      const base = await origin();
      const Req = XHR ?? XMLHttpRequest;
      return new Promise((resolve, reject) => {
        const stops = [];
        let over = false;
        let open = 0; /* the ways still trying */
        let second = false;
        let quiet = null;
        let last = null;
        const end = (fn, v) => {
          if (over) return;
          over = true;
          clearTimeout(quiet);
          clearTimeout(last);
          fn(v);
          stops.forEach((stop) => stop());
        };
        const limit = () => {
          clearTimeout(last);
          last = setTimeout(() => end(reject, offline(SLOW_MESSAGE)), UPLOAD_GIVE_UP_MS);
        };
        const arrived = (m) => {
          if (over) return;
          onProgress?.(1);
          end(resolve, { file_url: m.file_url, file_name: m.file_name, file_size: m.file_size ?? file.size, file_doc: m.name || m.file_doc || '' });
        };
        /* this way is lost (no connection): the other one, else the error */
        const lost = (e) => {
          open -= 1;
          if (over) return;
          if (!second && file.size <= UPLOAD_SECOND_MAX) other();
          else if (!open) end(reject, e);
        };
        const other = () => {
          if (second || over) return;
          second = true;
          open += 1;
          clearTimeout(quiet);
          limit();
          onSlow?.();
          const ctl = new AbortController();
          stops.push(() => ctl.abort());
          const form = new FormData();
          form.append('action', 'upload');
          form.append('file', file, file.name);
          doFetch('/api/survey/ai-job', { method: 'POST', headers: { 'x-erp-token': auth, 'x-erp-endpoint': base }, body: form, signal: ctl.signal })
            .then(async (res) => {
              const json = await res.json().catch(() => null);
              if (res.ok && json?.file_url) arrived(json);
              else lost(new Error(json?.error || `The file could not be sent (HTTP ${res.status}).`));
            })
            .catch(() => lost(offline()));
        };
        const moving = () => {
          if (over) return;
          if (second) return limit();
          clearTimeout(quiet);
          if (file.size <= UPLOAD_SECOND_MAX) quiet = setTimeout(other, Math.min(30000, UPLOAD_QUIET_MS + file.size / 200));
        };

        const xhr = new Req();
        open += 1;
        stops.push(() => xhr.abort?.());
        xhr.open('POST', `${base}/api/method/upload_file`);
        xhr.setRequestHeader('Authorization', auth);
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.upload.onprogress = (e) => {
          if (over) return;
          moving();
          if (e.lengthComputable) onProgress?.(e.loaded / e.total);
        };
        xhr.onerror = () => lost(offline());
        xhr.onload = () => {
          let json = null;
          try {
            json = JSON.parse(xhr.responseText);
          } catch {
            /* a proxy error page; the status says enough */
          }
          if (xhr.status < 200 || xhr.status >= 300 || json?.exc_type || json?.exception || !json?.message?.file_url) {
            end(reject, new Error(surveyErrorMessage(json, xhr.status))); /* the ERP said no: the other way would get the same */
            return;
          }
          arrived(json.message);
        };
        const form = new FormData();
        form.append('file', file, file.name);
        form.append('is_private', '1');
        moving();
        xhr.send(form);
      });
    },

    /* 23 Nov 2026: a File upload question with an AI schema — right after the
       upload, our server reads the file (Gemma 4) and keeps what it read on the
       response for Survey Center (pages/api/survey/read-file.js). A PDF goes as
       its text, or its page pictures, copied out here. The rep only ever hears
       back whether the file could be read: { readable, reason } — never the
       fields, never a decision. Any failure here is not the rep's: { skipped }. */
    /* 24 Nov 2026 · Map location question: the ERP's Google Maps browser key
       (as /doctor-connect uses), and the Google place search the ERP runs with
       its server key → { places: [{ id, title, address, lat, lng, url }] }. */
    mapsKey: () => call('GET', 'survey_maps_key'),
    searchPlaces: ({ q, lat, lng }) => call('GET', 'doctor_connect_places', { query: { q, lat, lng, radius_km: lat != null ? 40 : undefined } }),
    /* 25 Nov 2026 · Google hospitals / clinics only (survey_places, the ERP's server key):
       mode=nearby (lat, lng, radius_m, split) | text (q, lat?, lng?) | details (id)
       → { places: [{ id, title, address, lat, lng, url, kind }] } */
    places: (query) => call('GET', 'survey_places', { query }),
    /* 28 Nov 2026 · pharmacy mapping: the distributors that may serve a pharmacy (same PIN, then the HQ)
       → { pin, hq, items: [{ customer, label, pin, hq, why }] } */
    servingDistributors: ({ response, pin }) => call('GET', 'survey_serving_distributors', { query: { response, pin } }),
    /* 25 Nov 2026 · the Login question's Verify: does the website open? → { ok, url, message } */
    checkUrl: (url) => call('GET', 'survey_check_url', { query: { url } }),
    /* 26 Nov 2026 · the Login question's Test login: the app's server signs in to the website (pages/api/survey/test-login)
       → { result: 'verified' | 'not_verified', code, message } */
    async testLogin({ response, question, url, login, password }) {
      needAuth();
      const base = await origin();
      const res = await doFetch('/api/survey/test-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-erp-token': auth, 'x-erp-endpoint': base },
        body: JSON.stringify({ response, question, url, login, password }),
        signal: AbortSignal.timeout(90000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { result: 'not_verified', code: 'error', message: json.error || `The test could not run (HTTP ${res.status}).` };
      return json;
    },
    /* 26 Nov 2026 · Survey Studio approvals (survey_approval):
       { action: 'list', which: 'pending' | 'done' } → { items, all }
       { action: 'decide', response, decision: 'approve' | 'return', note } · { action: 'approve_all', responses: JSON list } */
    approval(args) {
      if (args?.action === 'decide' || args?.action === 'approve_all') {
        needWrites();
        return call('POST', 'survey_approval', { body: args });
      }
      return call('GET', 'survey_approval', { query: args });
    },

    /* 28 Nov 2026 · the read kept for a file (a form opened again while its file was being read) */
    async savedRead({ response, question, file_url }) {
      try {
        needAuth();
        const base = await origin();
        const form = new FormData();
        form.append('response', response);
        form.append('question', question);
        form.append('file_url', file_url);
        form.append('saved', '1');
        const res = await doFetch('/api/survey/read-file', {
          method: 'POST',
          headers: { 'x-erp-token': auth, 'x-erp-endpoint': base },
          body: form,
          signal: AbortSignal.timeout(30000),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return { pending: 1, error: json.error || `HTTP ${res.status}` };
        return json;
      } catch (e) {
        return { pending: 1, error: e?.message || 'failed' };
      }
    },

    async readFile({ response, question, file_url, file }) {
      try {
        needAuth();
        const base = await origin();
        const form = new FormData();
        form.append('response', response);
        form.append('question', question);
        form.append('file_url', file_url);
        if (file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''))) {
          const { pdfForReading } = await import('@calendar/lib/field-expenses/bill-reader');
          const pdf = await pdfForReading(file, { maxPages: 30 });
          if (pdf.text) form.append('text', pdf.text);
          for (const p of pdf.pages || []) form.append('page', p, p.name);
        }
        const res = await doFetch('/api/survey/read-file', {
          method: 'POST',
          headers: { 'x-erp-token': auth, 'x-erp-endpoint': base },
          body: form,
          signal: AbortSignal.timeout(300000),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return { skipped: json.error || `HTTP ${res.status}` };
        return json;
      } catch (e) {
        return { skipped: e?.message || 'failed' };
      }
    },

    /* 29 Nov 2026 · THE AI CHECK AS A JOB on the app's server (pages/api/survey/ai-job.js). The file was uploaded as a
       temporary copy; start hands it over (a PDF with its text, or its page pictures) → { job } | { skipped };
       run keeps the check going while this call is open (the ERP's every-minute tick takes over when the rep leaves);
       status → { status: Queued | Reading | Done | Failed, parts_done, parts_total, elapsed, beat_age, result? } */
    async aiJobStart({ response, question, file_url, file_name, file_doc, file }) {
      needAuth();
      const base = await origin();
      const form = new FormData();
      form.append('action', 'start');
      form.append('response', response);
      form.append('question', question);
      form.append('file_url', file_url);
      form.append('file_name', file_name || file?.name || '');
      if (file_doc) form.append('file_doc', file_doc);
      if (file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''))) {
        const { pdfForReading } = await import('@calendar/lib/field-expenses/bill-reader');
        const pdf = await pdfForReading(file, { maxPages: 30 });
        if (pdf.text) form.append('text', pdf.text);
        else for (const p of pdf.pages || []) form.append('page', p, p.name);
      }
      const ask = (ms) => doFetch('/api/survey/ai-job', { method: 'POST', headers: { 'x-erp-token': auth, 'x-erp-endpoint': base }, body: form, signal: AbortSignal.timeout(ms) });
      /* 17 Dec 2026 · a photo starts in 2-3 s: one that hangs is asked once more (again: the check already made for this
         upload is given back, never a second one). A PDF's pages take longer: one long wait, as before. */
      const photo = Boolean(file_doc) && !form.has('text') && !form.has('page');
      let res;
      try {
        res = await ask(photo ? 30000 : 120000);
      } catch (e) {
        if (!photo) throw e;
        form.append('again', '1');
        res = await ask(45000);
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `The AI check could not start (HTTP ${res.status}).`);
      return json;
    },
    async aiJobRun(job) {
      try {
        needAuth();
        const base = await origin();
        const res = await doFetch('/api/survey/ai-job', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-erp-token': auth, 'x-erp-endpoint': base },
          body: JSON.stringify({ action: 'run', job }),
          signal: AbortSignal.timeout(300000),
        });
        return await res.json().catch(() => ({}));
      } catch (e) {
        return { cut: 1, error: e?.message || 'failed' };
      }
    },
    async aiJobStatus(job) {
      needAuth();
      const base = await origin();
      const res = await doFetch(`/api/survey/ai-job?job=${encodeURIComponent(job)}`, { headers: { 'x-erp-token': auth, 'x-erp-endpoint': base }, signal: AbortSignal.timeout(20000) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 404) return { status: 'Missing' };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      return json;
    },

    /* 15 Dec 2026 · a prescription photo looked at again (the app server, lib/rxDupCheck.js): just before it is sent (sent: 1, the
       photo's address once uploaded) and against the other photos waiting here (jobs) → { dup?, twin?: { job, how } }; {} when
       it can't be asked (the ERP still checks at send) */
    async rxDups({ job, jobs = [], sent = 0, file_url = '' }) {
      try {
        needAuth();
        const base = await origin();
        const res = await doFetch('/api/survey/ai-job', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-erp-token': auth, 'x-erp-endpoint': base },
          body: JSON.stringify({ action: 'dups', job, jobs, sent, file_url }),
          signal: AbortSignal.timeout(45000),
        });
        return res.ok ? await res.json().catch(() => ({})) : {};
      } catch {
        return {};
      }
    },
    /* after a send: the prescriptions sent get their fingerprint (nothing to wait for) */
    rxPrints(campaign) {
      return (async () => {
        needAuth();
        const base = await origin();
        await doFetch('/api/survey/ai-job', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-erp-token': auth, 'x-erp-endpoint': base },
          body: JSON.stringify({ action: 'prints', campaign }),
          keepalive: true,
        });
      })().catch(() => {});
    },

    async submitResponse(response, answers) {
      needWrites();
      return call('POST', 'survey_submit_response', { body: { response, answers: JSON.stringify(answers ?? {}) } });
    },

    /* 3 Dec 2026 · PRESCRIPTIONS FOR A PRODUCT (survey_rx):
       rxMatch({ campaign, name, q }) → { read, pick, fit, doctors: [{ name, label, meta, code, score }], total, mine? }
         the rep's mapped doctors only — ranked against the name the AI read (the closest = the AI's pick), or searched
       rxSend({ campaign, doctor, how, read, files }) → { response, status, approval, photos, added, redo }
         one doctor's photos (each { url, name, size, read_of, job, anyway, how }) into that doctor's answer, sent */
    /* 4 Dec 2026 · response: an approver looking for the rep's doctors (that answer's rep) */
    /* 9 Dec 2026 · THE TEAM VIEW (survey_team, read only): action=surveys → { me, surveys } · action=team, campaign →
       { me, survey, people, rows } — the people under the signed-in person and how the surveys sent to them are going */
    team: ({ action = 'surveys', campaign } = {}) => call('GET', 'survey_team', { query: { action, campaign } }),
    /* 16 Dec 2026 · photos the rep removed or retook on this phone (jobs: their AI checks): no longer "not sent" for their
       managers → { removed, later } (later: ask again — still being read, or with Survey Center) */
    async rxGone(jobs) {
      needWrites();
      return call('POST', 'survey_team', { body: { action: 'removed', jobs: JSON.stringify(jobs || []) } });
    },
    /* 15 Dec 2026 · which team (department) each of these people is in, as Primary groups them: { employee: department }.
       As the signed-in person, read only; whoever the ERP does not let them see is left out */
    teamDepartments: async (ids) => {
      const rows = await call('POST', 'frappe.client.get_list', { body: { doctype: 'Employee', fields: ['name', 'department'], filters: { name: ['in', ids] }, limit_page_length: 0 } });
      return Object.fromEntries((Array.isArray(rows) ? rows : []).map((r) => [r.name, r.department || '']));
    },
    rxMatch: ({ campaign, name = '', q = '', response = '' }) => call('GET', 'survey_rx', { query: { action: 'match', campaign, name: String(name || '').trim(), q: String(q || '').trim(), ...(response ? { response } : {}) } }),
    async rxSend({ campaign, doctor, how = 'ai', read = '', files = [] }) {
      needWrites();
      return call('POST', 'survey_rx', { body: { action: 'send', campaign, doctor, how, read, files: JSON.stringify(files) } });
    },

    /* 11 Dec 2026 · the surveys' help desk (survey_tickets): issues the AI fingerprint reports (a duplicate prescription)
       or anyone raises, each with its chat.
       tickets({ action: 'list' | 'get', campaign, ticket, scope }) → { me, items, counts } | the ticket with its messages and `can`
       ticketDo({ action: 'create' | 'reply' | 'status' | 'update', ... }) → the ticket
       ticketFile(ticket, url) → a Blob of a photo the ticket shows (its own, or the one it repeats), or null */
    /* app: 1 — asked from here: an issue about yourself is yours as its rep, also when you are of Survey Center (17 Dec 2026) */
    tickets: (query = {}) => call('GET', 'survey_tickets', { query: { action: 'list', app: 1, ...query } }),
    /* 12 Dec 2026 · my recent photos for the report form, with what the AI flagged on them → { items, flagged } */
    ticketPhotos: (campaign = '') => call('GET', 'survey_tickets', { query: { action: 'photos', campaign } }),
    async ticketDo(body) {
      needWrites();
      return call('POST', 'survey_tickets', { body: { app: 1, ...body } });
    },
    /* 13 Dec 2026 · opening an issue marks it read on the ERP: that write only sticks on a POST (a GET's are rolled back) */
    ticketGet: (ticket) => call('POST', 'survey_tickets', { body: { action: 'get', app: 1, ticket } }),
    async ticketFile(ticket, url) {
      needAuth();
      const base = await origin();
      const href = new URL('/api/method/survey_tickets', `${base}/`);
      href.searchParams.set('action', 'file');
      href.searchParams.set('ticket', String(ticket || ''));
      href.searchParams.set('url', String(url || ''));
      const res = await doFetch(href.toString(), { headers: { Authorization: auth } }).catch(() => null);
      if (!res || !res.ok) return null;
      return res.blob();
    },

    async markRead(response, ack = 0) {
      needWrites();
      return call('POST', 'survey_mark_read', { body: { response, ack: ack ? 1 : 0 } });
    },

    /* An announcement's attachment: a PRIVATE file that survey_my_list names
       as an ERP path (/api/method/survey_announcement_file?response=…). It is
       fetched as the person — a bare link would arrive without the token —
       and opened from memory in a new tab. */
    async openFile(url, name) {
      needAuth();
      const base = await origin();
      const href = new URL(String(url || ''), `${base}/`);
      if (href.origin !== base) throw new Error('This attachment is not on the ERP.');
      const win = typeof window !== 'undefined' ? window.open('', '_blank') : null;
      let res;
      try {
        res = await doFetch(href.toString(), { headers: { Authorization: auth } });
      } catch {
        win?.close();
        throw offline();
      }
      if (!res.ok) {
        win?.close();
        const json = await res.json().catch(() => null);
        throw new Error(surveyErrorMessage(json, res.status));
      }
      const blobUrl = URL.createObjectURL(await res.blob());
      if (win) win.location.href = blobUrl;
      else if (typeof window !== 'undefined') window.open(blobUrl, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      return { name: name || 'Attachment' };
    },

    /* 1 Dec 2026 · a file the rep uploaded (a PRIVATE file), fetched as the person so its photo can be shown small on
       the question and bigger on a tap. Null when it can't be had (another site, gone, no access). */
    /* 2 Dec 2026 · an answer's photo / file for its approver (private to the rep's answer, so read through
       survey_approval, which checks the approver may see it) */
    /* 2 Dec 2026 · a photo / file in the rep's OWN sent answer, for History (survey_my_file checks the answer is theirs
       and the file is in it) — the app is another site, so the /private/files/ address can't be read directly */
    async myFile(response, url) {
      needAuth();
      const base = await origin();
      const href = new URL('/api/method/survey_my_file', `${base}/`);
      href.searchParams.set('response', String(response || ''));
      href.searchParams.set('url', String(url || ''));
      const res = await doFetch(href.toString(), { headers: { Authorization: auth } }).catch(() => null);
      if (!res || !res.ok) return null;
      return res.blob();
    },
    async approvalFile(response, url) {
      needAuth();
      const base = await origin();
      const href = new URL('/api/method/survey_approval', `${base}/`);
      href.searchParams.set('action', 'file');
      href.searchParams.set('response', String(response || ''));
      href.searchParams.set('url', String(url || ''));
      const res = await doFetch(href.toString(), { headers: { Authorization: auth } }).catch(() => null);
      if (!res || !res.ok) return null;
      return res.blob();
    },
    /* 10 Dec 2026 · a photo of an answer, for the team view (survey_team action=file — the rep's managers only) */
    async teamFile(response, url) {
      needAuth();
      const base = await origin();
      const href = new URL('/api/method/survey_team', `${base}/`);
      href.searchParams.set('action', 'file');
      href.searchParams.set('response', String(response || ''));
      href.searchParams.set('url', String(url || ''));
      const res = await doFetch(href.toString(), { headers: { Authorization: auth } }).catch(() => null);
      if (!res || !res.ok) return null;
      return res.blob();
    },
    async fileBlob(url) {
      needAuth();
      const base = await origin();
      const href = new URL(String(url || ''), `${base}/`);
      if (href.origin !== base) return null;
      const res = await doFetch(href.toString(), { headers: { Authorization: auth } }).catch(() => null);
      if (!res || !res.ok) return null;
      return res.blob();
    },
  };
}
