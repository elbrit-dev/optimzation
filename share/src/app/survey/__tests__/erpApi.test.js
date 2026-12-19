import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSurveyApi } from '../api';
import { CSRF_MESSAGE } from '../data/erpApi';

const ERP = 'https://erp-uat.example.org/api/method/graphql';

function fakeFetch(answer = () => ({ message: { ok: true } }), status = 200) {
  return vi.fn(async () => ({ ok: status < 400, status, json: async () => answer() }));
}
const api = (fetchImpl, extra = {}) => createSurveyApi({ source: 'erp', endpointUrl: ERP, gqlToken: 'k:s', fetchImpl, ...extra });

describe('the ERP survey source (SURVEYS_CONTEXT.md §4, §5)', () => {
  it('asks survey_my_list as the person, with their own token', async () => {
    const f = fakeFetch(() => ({ message: { surveys: [], selftag: [] } }));
    expect(await api(f).getMyList()).toEqual({ surveys: [], selftag: [] });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://erp-uat.example.org/api/method/survey_my_list');
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('token k:s');
  });

  it('searches subjects with campaign, q, start and limit', async () => {
    const f = fakeFetch(() => ({ message: { rows: [] } }));
    await api(f).getMySubjects('SC-1', ' murugan ');
    expect(f.mock.calls[0][0]).toBe('https://erp-uat.example.org/api/method/survey_my_subjects?campaign=SC-1&q=murugan&start=0&limit=200');
  });

  it('posts start and submit as JSON — answers as a JSON string', async () => {
    const f = fakeFetch();
    await api(f).startSubject('SC-1', 'CUST-1');
    await api(f).submitResponse('SR-1', { q1: [{ url: '/private/files/a.pdf', name: 'a.pdf', size: 3 }] });
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ campaign: 'SC-1', subject: 'CUST-1' });
    const body = JSON.parse(f.mock.calls[1][1].body);
    expect(body.response).toBe('SR-1');
    expect(JSON.parse(body.answers)).toEqual({ q1: [{ url: '/private/files/a.pdf', name: 'a.pdf', size: 3 }] });
  });

  it('shows the ERP’s own sentence when it refuses', async () => {
    const f = fakeFetch(() => ({ exc_type: 'ValidationError', _server_messages: JSON.stringify([JSON.stringify({ message: 'This survey is closed.' })]) }), 417);
    await expect(api(f).submitResponse('SR-1', {})).rejects.toThrow('This survey is closed.');
  });

  it('no connection: plain words, marked offline (no developer text)', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const e = await api(f).rxSend({ campaign: 'S1', doctor: 'D1', files: [] }).catch((x) => x);
    expect(e.message).toBe('No internet right now. Check your connection and try again.');
    expect(e.offline).toBe(true);
  });

  it('explains a CSRF refusal instead of failing silently', async () => {
    const f = fakeFetch(() => ({ exc_type: 'CSRFTokenError', exception: 'frappe.exceptions.CSRFTokenError' }), 400);
    await expect(api(f).getMyList()).rejects.toThrow(CSRF_MESSAGE);
    const g = fakeFetch(() => ({ message: 'Invalid Request' }), 400);
    await expect(api(g).getMyList()).rejects.toThrow(CSRF_MESSAGE);
  });

  it('makes no call without the person’s token, and says why', async () => {
    const f = fakeFetch();
    await expect(createSurveyApi({ source: 'erp', endpointUrl: ERP, fetchImpl: f }).getMyList()).rejects.toThrow('Sign in to see your surveys.');
    expect(f).not.toHaveBeenCalled();
  });

  it('refuses writes when writes are off (production in the harness), reads still work', async () => {
    const f = fakeFetch(() => ({ message: { surveys: [] } }));
    const prod = api(f, { allowWrites: false });
    await expect(prod.startSubject('SC-1', 'C')).rejects.toThrow(/production/);
    await expect(prod.submitResponse('SR-1', {})).rejects.toThrow(/production/);
    await expect(prod.uploadFile({ name: 'a.pdf', size: 1 })).rejects.toThrow(/production/);
    expect(f).not.toHaveBeenCalled();
    await prod.getMyList();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('uploads privately, as the person, reporting progress', async () => {
    const sent = {};
    class FakeXHR {
      constructor() {
        this.upload = {};
        this.headers = {};
      }
      open(method, url) {
        Object.assign(sent, { method, url });
      }
      setRequestHeader(k, v) {
        this.headers[k] = v;
      }
      send(form) {
        sent.headers = this.headers;
        sent.isPrivate = form.get('is_private');
        sent.file = form.get('file')?.name;
        this.upload.onprogress({ lengthComputable: true, loaded: 50, total: 100 });
        this.status = 200;
        this.responseText = JSON.stringify({ message: { file_url: '/private/files/a.pdf', file_name: 'a.pdf', file_size: 100 } });
        this.onload();
      }
    }
    const progress = [];
    const file = new File(['x'.repeat(100)], 'a.pdf', { type: 'application/pdf' });
    const res = await api(fakeFetch(), { XHR: FakeXHR }).uploadFile(file, (p) => progress.push(p));
    expect(res).toEqual({ file_url: '/private/files/a.pdf', file_name: 'a.pdf', file_size: 100, file_doc: '' });
    expect(sent).toMatchObject({ method: 'POST', url: 'https://erp-uat.example.org/api/method/upload_file', isPrivate: '1', file: 'a.pdf' });
    expect(sent.headers.Authorization).toBe('token k:s');
    expect(progress).toEqual([0.5, 1]);
  });
});

/* 17 Dec 2026 (user: "it was kept at reading for 2 mins") · an upload whose connection hangs */
describe('an upload that stands still', () => {
  const made = [];
  class Hung {
    constructor() {
      this.upload = {};
      made.push(this);
    }
    open() {}
    setRequestHeader() {}
    abort() {
      this.aborted = true;
    }
    send() {}
  }
  const photo = () => new File(['x'.repeat(100)], 'rx.jpg', { type: 'image/jpeg' });
  const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  beforeEach(() => {
    made.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('goes through our own server after a few seconds, and the hung one is dropped', async () => {
    const f = vi.fn(async () => ok({ file_url: '/private/files/rx.jpg', file_name: 'rx.jpg', file_size: 100, file_doc: 'F-1' }));
    const slow = vi.fn();
    const p = api(f, { XHR: Hung }).uploadFile(photo(), undefined, { onSlow: slow });
    await vi.advanceTimersByTimeAsync(7000);
    expect(f).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    await expect(p).resolves.toEqual({ file_url: '/private/files/rx.jpg', file_name: 'rx.jpg', file_size: 100, file_doc: 'F-1' });
    expect(slow).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe('/api/survey/ai-job');
    expect(f.mock.calls[0][1].body.get('action')).toBe('upload');
    expect(made[0].aborted).toBe(true);
  });

  it('a file still moving is left alone', async () => {
    const f = vi.fn();
    api(f, { XHR: Hung }).uploadFile(photo()).catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 1; i <= 6; i += 1) {
      await vi.advanceTimersByTimeAsync(6000);
      made[0].upload.onprogress({ lengthComputable: true, loaded: i, total: 100 });
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('neither way arrives: it ends with Try again, never an endless wait', async () => {
    const f = vi.fn((_url, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted')))));
    const p = api(f, { XHR: Hung }).uploadFile(photo());
    const said = expect(p).rejects.toThrow('too slow');
    await vi.advanceTimersByTimeAsync(60000);
    await said;
  });

  it('the ERP says no: its own words, no second way', async () => {
    const f = vi.fn();
    const p = api(f, { XHR: Hung }).uploadFile(photo());
    const said = expect(p).rejects.toThrow('Too big');
    await vi.advanceTimersByTimeAsync(0);
    Object.assign(made[0], { status: 417, responseText: JSON.stringify({ exc_type: 'ValidationError', _server_messages: JSON.stringify([JSON.stringify({ message: 'Too big' })]) }) });
    made[0].onload();
    await said;
    expect(f).not.toHaveBeenCalled();
  });

  it('a start that hangs is asked once more, for the same check', async () => {
    const f = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(ok({ job: 'J-1' }));
    await expect(api(f).aiJobStart({ response: 'rx:S1', question: 'rx_photo', file_url: '/private/files/rx.jpg', file_doc: 'F-1', file: photo() })).resolves.toEqual({ job: 'J-1' });
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[1][1].body.get('again')).toBe('1');
  });
});
