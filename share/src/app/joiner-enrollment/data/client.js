/* Talks to the ERP's elbrit_joiner_enrollment server script as the
 * signed-in user (their own token — there is no shared credential), or to a
 * mock with the same three calls for the dev harness and tests:
 *
 *   load()                      → the script's answer (see fields.js / the script header)
 *   save(payload, { submit })   → the answer, re-read after saving
 *   upload(kind, file)          → { kind, file: { name, file_name, file_url } }
 *
 * `live` is false on the mock, so the screen can say nothing was sent. */

import { MAX_FILE_BYTES } from './fields';
import { mockAnswer } from './mockData';

export const METHOD = 'elbrit_joiner_enrollment';

function authHeader(token) {
  const t = String(token ?? '').trim();
  if (!t) return null;
  return /^(token|bearer|basic)\s/i.test(t) ? t : `token ${t}`;
}

/* Frappe's error → one sentence for a person. frappe.throw's text arrives in
   _server_messages (a JSON list of JSON strings); fall back to the type. */
export function erpMessage(json, status) {
  try {
    const list = JSON.parse(json?._server_messages ?? '[]');
    const first = list.length ? JSON.parse(list[0]) : null;
    const text = first?.message ?? (typeof first === 'string' ? first : null);
    if (text) return String(text).replace(/<[^>]+>/g, '');
  } catch { /* not the usual shape */ }
  if (status === 401 || status === 403 || json?.exc_type === 'PermissionError') return 'Your ERP sign-in has expired. Please sign in again.';
  return json?.exc_type ? `ERP error: ${json.exc_type}` : `ERP request failed (${status}).`;
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

export function checkFile(file) {
  if (!file) return 'No file chosen.';
  if (file.size > MAX_FILE_BYTES) return `${file.name} is over 5 MB. Please choose a smaller file.`;
  return null;
}

export function createErpClient({ endpointUrl, token, fetchImpl = fetch }) {
  const origin = new URL(endpointUrl).origin;
  const url = `${origin}/api/method/${METHOD}`;
  const headers = { Authorization: authHeader(token), Accept: 'application/json' };

  async function call(init) {
    const res = await fetchImpl(url, { ...init, headers: { ...headers, ...init?.headers } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.exc_type || json.message == null) throw new Error(erpMessage(json, res.status));
    return json.message;
  }
  const post = (fields) => call({
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });

  return {
    live: true,
    load: () => call({ method: 'GET' }),
    save: (payload, { submit = false } = {}) => post({ action: 'save', data: JSON.stringify(payload), submit: submit ? '1' : '0' }),
    async upload(kind, file) {
      const problem = checkFile(file);
      if (problem) throw new Error(problem);
      return post({ action: 'upload', kind, filename: file.name, content: await fileToBase64(file) });
    },
    /* An uploaded document, to view it. The joiner owns the private File they
       uploaded, so their own token may read it. */
    async fetchFile(file) {
      if (!file?.file_url) throw new Error('This file can’t be opened here.');
      const res = await fetchImpl(new URL(file.file_url, origin).toString(), { headers: { Authorization: authHeader(token) } });
      if (!res.ok) throw new Error('Couldn’t open the file. Please try again.');
      return res.blob();
    },
  };
}

/* The same calls over an in-memory answer. `scenario` picks the seed:
   'new' (an empty form), 'partial', 'submitted', 'complete' (nothing
   missing, so the screen hides), 'not-eligible',
   'no-employee'. Nothing leaves the browser. */
export function createMockClient({ scenario = 'partial', delay = 250 } = {}) {
  let state = mockAnswer(scenario);
  const wait = () => new Promise((r) => setTimeout(r, delay));
  const copy = () => JSON.parse(JSON.stringify(state));
  return {
    live: false,
    async load() { await wait(); return copy(); },
    async save(payload, { submit = false } = {}) {
      await wait();
      if (!state.eligible) throw new Error('The enrollment form is only for new joiners joining after 1 Dec 2026.');
      const { values, declaration, ...tables } = payload;
      state = {
        ...state,
        ...tables,
        values: { ...state.values, ...values },
        declaration: Boolean(declaration),
        submitted_on: submit ? new Date().toISOString() : state.submitted_on,
      };
      return copy();
    },
    async upload(kind, file) {
      await wait();
      const problem = checkFile(file);
      if (problem) throw new Error(problem);
      const entry = { name: `mock-${Date.now()}`, file_name: file.name, file_url: '' };
      const single = ['photo', 'pan', 'passbook', 'signature'].includes(kind);
      state = { ...state, documents: { ...state.documents, [kind]: single ? [entry] : [...(state.documents[kind] ?? []), entry] } };
      return { kind, file: entry };
    },
    /* The sample keeps no file contents: only files picked in this visit open. */
    async fetchFile() {
      throw new Error('The sample has no file to show.');
    },
  };
}
