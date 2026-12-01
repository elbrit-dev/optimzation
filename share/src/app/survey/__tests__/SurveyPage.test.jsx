import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SurveyPage } from '../components/SurveyPage';
import { createSurveyApi } from '../api';
import { surveysFromMyList } from '../data/shape';
import { getEndpointConfigFromUrlKeyAsync } from '@/app/graphql-playground/constants';

/* SurveyPage — one survey on ONE page (/survey/<campaign>), 26 Nov 2026 — Survey Studio layout:
   ← Survey › Dr name · "N of M doctors done" + History · N · the doctors still to do as tags (+ Done · N) ·
   the picked doctor's questions. History shows the submitted ones. A tag shows that doctor right here; Back leaves. */

const RX = 'SC-2026-0031'; // Rx audit — vascular range, sent to BE: Anitha (submitted), Prabhu, Meenakshi, Arul (to do)
const NOT_SENT_TO_BE = 'SC-2026-0035'; // Field app feedback: ABM / RBM only
const SURVEY = { name: /^Rx audit — vascular range/ };

function setup(props = {}, options = {}) {
  const api = createSurveyApi({ source: 'mock', role: 'BE', delay: 0, ...options });
  const onBack = vi.fn();
  const utils = render(<SurveyPage api={api} campaign={RX} today="2026-11-11" onBack={onBack} {...props} />);
  return { ...utils, onBack };
}
async function responseOf(label) {
  const list = await createSurveyApi({ source: 'mock', role: 'BE', delay: 0 }).getMyList();
  return surveysFromMyList(list).find((s) => s.campaign === RX).rows.find((r) => r.subject?.label === label).response;
}
const row = () => new URLSearchParams(window.location.search).get('r');
const history = () => screen.getByRole('button', { name: /^History, \d+ done$/ });
const header = () => screen.getByRole('heading', SURVEY).textContent;
const doctorTags = () => screen.getByRole('tablist', { name: /^Doctors: / });
const tagTitles = () => within(doctorTags()).getAllByRole('tab').map((t) => t.getAttribute('title'));
const pickedTag = () => within(doctorTags()).getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')?.getAttribute('title');

beforeEach(() => {
  window.history.replaceState(null, '', `/survey/${RX}`);
  window.localStorage.clear(); // answers saved for later, from an earlier test
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SurveyPage — one page per survey', () => {
  it('opens on its first doctor to do: "Survey › Dr name", N of M done with History, the doctors to do as tags, that doctor’s questions', async () => {
    const prabhu = await responseOf('Dr. Joseph Prabhu');
    setup();
    expect(await screen.findByRole('heading', SURVEY)).toBeTruthy();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    expect(header()).toBe('Rx audit — vascular rangeDr. Joseph Prabhu'); // "Survey › Dr name" (the › is an icon)
    expect(history().textContent).toBe('History · 1');
    expect(history().getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText(/of 4 done/)).toBeTruthy();
    expect(screen.queryByText(/to do · next/)).toBeNull(); // 28 Nov 2026: the count and the tags say it
    expect(tagTitles()).toEqual(['Dr. Joseph Prabhu', 'Dr. Meenakshi Sundar', 'Dr. Arul Selvan', 'Dr. Anitha Rajan']); // 29 Nov 2026: the sent one last
    /* 28 Nov 2026 · the doctors are circles with the questions left on top; "All" first opens them as a list */
    expect(screen.getByRole('tab', { name: /^Dr\. Joseph Prabhu, \d+ questions? left$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^All doctors as a list, 3 to do$/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Ticagrelor' })).toBeTruthy(); // the doctor's questions, on this page
    expect(screen.queryByText('Pre-tag')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    await waitFor(() => expect(row()).toBe(prabhu));
  });

  it('a tag shows that doctor right here — the title stays, no history entry is added', async () => {
    const user = userEvent.setup();
    const meenakshi = await responseOf('Dr. Meenakshi Sundar');
    setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    const before = window.history.length;
    await user.click(within(doctorTags()).getByRole('tab', { name: /Meenakshi/ }));
    expect(pickedTag()).toBe('Dr. Meenakshi Sundar');
    expect(header()).toBe('Rx audit — vascular rangeDr. Meenakshi Sundar');
    await waitFor(() => expect(row()).toBe(meenakshi));
    expect(window.history.length).toBe(before);
  });

  it('History shows the sent ones (their answers, read-only); "To do" goes back', async () => {
    const user = userEvent.setup();
    setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    await user.click(history());
    expect(history().getAttribute('aria-pressed')).toBe('true');
    /* 28 Nov 2026 · History is a list; the open doctor's answers show under its row, a tap closes them */
    const list = await screen.findByRole('list', { name: /submitted/ });
    const anitha = within(list).getByRole('button', { name: /Dr\. Anitha Rajan/ });
    await waitFor(() => expect(anitha.getAttribute('aria-expanded')).toBe('true'));
    expect(screen.getByText('1 submitted')).toBeTruthy();
    expect(screen.queryByText(/these are the answers you sent/)).toBeNull();
    await user.click(anitha);
    expect(anitha.getAttribute('aria-expanded')).toBe('false');
    await user.click(screen.getByRole('button', { name: /^To do, 3 left$/ }));
    expect(tagTitles()).toEqual(['Dr. Joseph Prabhu', 'Dr. Meenakshi Sundar', 'Dr. Arul Selvan', 'Dr. Anitha Rajan']); // 29 Nov 2026: the sent one last
  });

  it('All lists the doctors to do; a card opens that doctor’s questions to answer right there', async () => {
    const user = userEvent.setup();
    setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    await user.click(screen.getByRole('button', { name: /^All doctors as a list/ }));
    const list = await screen.findByRole('list', { name: /to do/ });
    const cards = within(list).getAllByRole('button', { expanded: false }).concat(within(list).queryAllByRole('button', { expanded: true }));
    expect(cards.length).toBe(4); // the 3 to do, then the sent one
    const meen = within(list).getByRole('button', { name: /Dr\. Meenakshi Sundar/ });
    await user.click(meen);
    await waitFor(() => expect(meen.getAttribute('aria-expanded')).toBe('true'));
    expect(within(list).getByRole('radio', { name: 'Ticagrelor' })).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Submit' })).toBeTruthy();
  });

  it('Back leaves the survey (onBack)', async () => {
    const user = userEvent.setup();
    const { onBack } = setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('Back with changed answers asks first — Cancel stays; Save and leave keeps them and leaves', async () => {
    const user = userEvent.setup();
    const prabhu = await responseOf('Dr. Joseph Prabhu');
    const { onBack } = setup();
    await user.click(await screen.findByRole('radio', { name: 'Ticagrelor' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Leave this form?')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Leave this form?')).toBeNull());
    expect(screen.getByRole('radio', { name: 'Ticagrelor', checked: true })).toBeTruthy();
    expect(onBack).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(await screen.findByRole('button', { name: 'Save and leave' }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    const saved = Object.keys(window.localStorage).map((k) => JSON.parse(window.localStorage.getItem(k) || '{}'));
    expect(saved.some((d) => d && d[prabhu])).toBe(true);
  });

  /* 1 Dec 2026 · Save for later keeps the answers and goes on to the next one to do (not back home) */
  it('Save for later keeps the answers and opens the next one to do', async () => {
    const user = userEvent.setup();
    const { onBack } = setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    await user.click(await screen.findByRole('radio', { name: 'Ticagrelor' }));
    await user.click(screen.getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByText(/^Saved for later\. Next: /)).toBeTruthy();
    await waitFor(() => expect(pickedTag()).not.toBe('Dr. Joseph Prabhu'));
    expect(onBack).not.toHaveBeenCalled();
    await user.click(within(doctorTags()).getByRole('tab', { name: /Joseph/ }));
    expect(await screen.findByRole('radio', { name: 'Ticagrelor', checked: true })).toBeTruthy();
  });

  /* 1 Dec 2026 · on the last one, Save for later shows this survey's All list (no other survey, not home) */
  it('Save for later on the last one shows the All list', async () => {
    const user = userEvent.setup();
    const { onBack } = setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    for (let i = 0; i < 8 && !screen.queryByText(/to do · tap one to answer it here$/); i += 1) {
      await user.click(await screen.findByRole('button', { name: 'Save for later' }));
      await waitFor(() => expect(screen.getAllByText(/^Saved for later/).length).toBeGreaterThan(0));
    }
    expect(screen.getByText(/to do · tap one to answer it here$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^All .* as a list/ }).getAttribute('aria-pressed')).toBe('true');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('moving to another doctor keeps the unsent answers as a draft', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('radio', { name: 'Ticagrelor' }));
    await user.click(within(doctorTags()).getByRole('tab', { name: /Meenakshi/ }));
    expect(screen.queryByText('Leave this form?')).toBeNull();
    await user.click(within(doctorTags()).getByRole('tab', { name: /Joseph/ }));
    expect(await screen.findByRole('radio', { name: 'Ticagrelor', checked: true })).toBeTruthy();
  });

  it('Discard puts back what there was when the form was opened', async () => {
    const user = userEvent.setup();
    const prabhu = await responseOf('Dr. Joseph Prabhu');
    const { onBack } = setup();
    await user.click(await screen.findByRole('radio', { name: 'Ticagrelor' }));
    await new Promise((r) => setTimeout(r, 650)); /* kept as it goes */
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    const saved = Object.keys(window.localStorage).map((k) => JSON.parse(window.localStorage.getItem(k) || '{}'));
    expect(saved.some((d) => d && d[prabhu])).toBe(false);
  });

  /* 1 Dec 2026 · why Submit is grey: each question still left, listed above it in plain words (no Take action) */
  it('Submit is grey until everything needed is answered; the list above it says what is left', async () => {
    setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    expect(screen.getByRole('button', { name: 'Submit' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /^Take action/ })).toBeNull();
    expect(screen.getByText(/^To submit, finish (this|these \d+):$/)).toBeTruthy();
    expect(screen.getAllByText(/^(Answer this question|Choose|Enter|Fill)/).length).toBeGreaterThan(0);
  });

  it('Submit sends and shows the next one still to do', async () => {
    const user = userEvent.setup();
    setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    await user.click(screen.getByRole('radio', { name: 'Ticagrelor' }));
    await user.click(screen.getByRole('radio', { name: '3' }));
    await user.type(screen.getByRole('textbox', { name: 'New patients started on a statin, per week' }), '4');
    await user.click(screen.getByRole('radio', { name: '4 stars' }));
    fireEvent.change(screen.getByLabelText('Date of the visit'), { target: { value: '2026-11-11' } });
    expect(screen.queryByRole('button', { name: /^Take action/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('Sent for Dr. Joseph Prabhu. Next: Dr. Meenakshi Sundar.')).toBeTruthy();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Meenakshi Sundar'));
    expect(header()).toBe('Rx audit — vascular rangeDr. Meenakshi Sundar');
    await waitFor(() => expect(history().textContent).toBe('History · 2'));
    expect(tagTitles()).toEqual(['Dr. Meenakshi Sundar', 'Dr. Arul Selvan', 'Dr. Anitha Rajan', 'Dr. Joseph Prabhu']);
  });

  it('a link with ?r= opens that doctor — a submitted one in History', async () => {
    const anitha = await responseOf('Dr. Anitha Rajan');
    window.history.replaceState(null, '', `/survey/${RX}?r=${encodeURIComponent(anitha)}`);
    setup();
    const list = await screen.findByRole('list', { name: /submitted/ });
    await waitFor(() => expect(within(list).getByRole('button', { name: /Dr\. Anitha Rajan/ }).getAttribute('aria-expanded')).toBe('true'));
    expect(history().getAttribute('aria-pressed')).toBe('true');
    expect(row()).toBe(anitha);
  });

  it('an unknown ?r= opens the first one to do', async () => {
    const prabhu = await responseOf('Dr. Joseph Prabhu');
    window.history.replaceState(null, '', `/survey/${RX}?r=SR-NOT-MINE`);
    setup();
    await waitFor(() => expect(pickedTag()).toBe('Dr. Joseph Prabhu'));
    await waitFor(() => expect(row()).toBe(prabhu));
  });

  it('an unknown campaign is not available — with a Back that fires onBack', async () => {
    const user = userEvent.setup();
    const { onBack } = setup({ campaign: 'SC-9999-0001' });
    expect(await screen.findByText('This survey isn’t available')).toBeTruthy();
    expect(screen.getByText('It may be closed, or not sent to you.')).toBeTruthy();
    const backs = screen.getAllByRole('button', { name: 'Back' });
    await user.click(backs[backs.length - 1]);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('a survey not sent to the person is not available', async () => {
    setup({ campaign: NOT_SENT_TO_BE });
    expect(await screen.findByText('This survey isn’t available')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Field app feedback' })).toBeNull();
  });

  it('asks to sign in when there is no token — and calls nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<SurveyPage campaign={RX} gqlEnvironment="UAT" />);
    expect(await screen.findByText('Sign in to see your surveys')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says so when the ERP cannot be reached, with Try again', async () => {
    setup({}, { scenario: 'error' });
    expect(await screen.findByText('Couldn’t load this survey')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('SurveyPage — the ERP it calls', () => {
  const UAT = 'https://erp-uat.example.org/api/method/graphql';

  it('refuses a gqlEnvironment that is not a /tokens row name exactly — nothing is sent', async () => {
    /* The registry answers an unknown name with its default row. */
    getEndpointConfigFromUrlKeyAsync.mockResolvedValue({ endpointUrl: 'https://erp.example.org/api/method/graphql', authToken: '', name: 'ERP' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<SurveyPage campaign={RX} gqlToken="k:s" gqlEnvironment="UATT" />);
    expect(await screen.findByText(/No ERP named "UATT" in \/tokens/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads survey_my_list as the person from the row named exactly', async () => {
    getEndpointConfigFromUrlKeyAsync.mockResolvedValue({ endpointUrl: UAT, authToken: '', name: 'UAT' });
    const myList = await createSurveyApi({ source: 'mock', role: 'BE', delay: 0 }).getMyList();
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ message: myList }) }));
    vi.stubGlobal('fetch', fetchMock);
    render(<SurveyPage campaign={RX} gqlToken="k:s" gqlEnvironment="UAT" today="2026-11-11" />);
    expect(await screen.findByRole('heading', { name: 'Rx audit — vascular range' })).toBeTruthy();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://erp-uat.example.org/api/method/survey_my_list');
    expect(init.headers.Authorization).toBe('token k:s');
  });
});
