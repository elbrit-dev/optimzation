// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEAR, SURE, cutOut, dayOf, decide, matchOf, pictureScore, words } from "../rxDup";

/* 15 Dec 2026 · is this prescription already here: the picture and the words weighed together (made-up people) */
const sent = { doctors: ["Dr. B. Madeup, MBBS", "Dr B.Madeup"], dates: ["2025-12-19", "19/12/2023"], line: "2) TAB. CALBRIT 60K (weekly one) x 8 wks", dose: "weekly one", duration: "8 wks", patient: "aaaa", meds: ["cal", "neu", "gab", "mon"] };
const again = { ...sent, doctors: ["Dr. B. MADEUP,"], dates: ["19/12/2018"], line: "2) TAB. CALBRIT 60K (weekly one) x 4 wks", duration: "4 wks", patient: "bbbb", meds: ["cal", "neu"] };
const other = { doctors: ["Dr B Madeup"], dates: ["10/12/2026"], line: "CALBRIT 60K once weekly", dose: "once weekly", duration: "", patient: "cccc", meds: ["cal", "ros"] };

describe("the words", () => {
  it("the same paper read twice: doctor, day, line and medicines agree; the patient was spelled another way", () => {
    expect(words(again, sent)).toMatchObject({ doctor: 1, day: 1, line: 1, meds: 1, patient: -1, strong: true });
  });
  it("another prescription of the same doctor: another day", () => {
    expect(words(other, sent)).toMatchObject({ doctor: 1, day: -1, strong: false });
  });
  it("a doctor's name a letter or two off still agrees; another doctor doesn't; degrees are not names", () => {
    const d = (a, b) => words({ doctors: [a] }, { doctors: [b] }).doctor;
    expect(d("Dr Sathishkumar", "Dr. Sathiskumar")).toBe(1);
    expect(d("S. Madeup MBBS General Physician", "R. Nobody MBBS General Physician")).toBe(-1);
    expect(d("", "Dr Madeup")).toBe(0);
  });
  it("dates as doctors write them", () => {
    expect([dayOf("19/12/2023"), dayOf("4-12-20"), dayOf("2026-12-04"), dayOf("14.12.24"), dayOf("3 Dec 2026"), dayOf("31/31/20"), dayOf("")].map((x) => x && `${x.d}/${x.m}`)).toEqual(["19/12", "4/12", "4/12", "14/12", "3/12", null, null]);
  });
});

/* a picture: how alike, how much of the writing differs, how much of the sent one is in view, how much of the new one lies on it */
const pic = (like, odd = 0.02, part = 1, own = 1, n = 110) => ({ like, odd, part, own, n, of: 150 });
const W = (over) => ({ doctor: 1, day: 1, patient: 0, line: 1, meds: 0, strong: true, ...over });
const none = { doctor: 0, day: 0, patient: 0, line: 0, meds: 0, strong: false };

describe("the picture as one number", () => {
  it("a copy is over SURE; two of one printed form, where the name and the medicines differ, are not (measured pairs)", () => {
    for (const p of [pic(0.95, 0), pic(0.94, 0.01), pic(0.96, 0.02), pic(0.92, 0)]) expect(pictureScore(p)).toBeGreaterThanOrEqual(SURE);
    for (const p of [pic(0.886, 0.08), pic(0.871, 0.07), pic(0.857, 0.08)]) expect(pictureScore(p)).toBeLessThan(SURE);
    for (const p of [pic(0.741, 0.25), pic(0.714, 0.3), pic(0.5, 0.4)]) expect(pictureScore(p)).toBeLessThan(0.25);
    expect(pictureScore(null)).toBeNull();
  });
  it("a cut-out: nearly all of it lies on a part of the sent one", () => {
    expect(cutOut(pic(0.88, 0, 0.19, 1, 22))).toBe(true);
    expect(cutOut(pic(0.95, 0, 1, 1))).toBe(false);
    expect(cutOut(pic(0.46, 0.4, 0.12, 1, 7))).toBe(false);
  });
});

describe("the decision", () => {
  it("a wrong spelling never hides it: the picture close, the doctor and the day agree, the patient differs -> a closer look; without the AI: duplicate", () => {
    const w = words(again, sent);
    expect(decide({ pic: pic(0.95), w })).toEqual({ dup: true, how: "same picture" });
    expect(decide({ pic: pic(0.86, 0.05), w })).toEqual({ ask: 1 });
    expect(decide({ pic: pic(0.86, 0.05), w, ai: "none" }).dup).toBe(true);
    expect(decide({ pic: pic(0.86, 0.05), w, ai: "same" }).dup).toBe(true);
  });
  it("the doctor cut off, or not readable: the picture is enough", () => {
    expect(decide({ pic: pic(0.94, 0, 0.6), w: none }).dup).toBe(true);
    expect(decide({ pic: pic(0.84, 0, 0.6), w: none })).toEqual({ ask: 1 });
    expect(decide({ pic: pic(0.84, 0, 0.6), w: none, ai: "none" }).dup).toBe(true);
  });
  it("only the medicines of it: a closer look; without the AI, a duplicate when the medicine is on it (a letterhead alone is not)", () => {
    const c = pic(0.84, 0, 0.24, 1, 20);
    expect(decide({ pic: c, w: none })).toEqual({ ask: 1 });
    expect(decide({ pic: pic(0.8, 0.12, 0.25, 1, 20), w: none, ai: "none", found: true }).dup).toBe(true);
    expect(decide({ pic: pic(0.8, 0.12, 0.25, 1, 20), w: none, ai: "none", found: false }).dup).toBe(false);
  });
  it("only a clinic's letterhead, however alike: never by itself", () => {
    const h = pic(0.97, 0, 0.2, 1, 40);
    expect(decide({ pic: h, w: none, found: false })).toEqual({ ask: 1 });
    expect(decide({ pic: h, w: none, ai: "none", found: false }).dup).toBe(false);
    expect(decide({ pic: h, w: none, found: true }).dup).toBe(true);
    expect(matchOf({ pic: h, w: none, found: false }).score).toBe(50);
  });
  it("one printed form, another day and another patient: a closer look, even when the pictures are very alike", () => {
    const w = W({ day: -1, patient: -1, strong: false });
    expect(decide({ pic: pic(0.96, 0.02), w })).toEqual({ ask: 1 });
    expect(decide({ pic: pic(0.96, 0.02), w, ai: "different" }).dup).toBe(false);
    expect(decide({ pic: pic(0.886, 0.08), w, ai: "none" }).dup).toBe(false);
  });
  it("taken again from another side (the picture doesn't tell): the words ask for a closer look", () => {
    const w = W({ patient: 1, meds: 1 });
    expect(decide({ pic: pic(0.3, 0.5), w })).toEqual({ ask: 1 });
    expect(decide({ pic: pic(0.3, 0.5), w, ai: "same" })).toEqual({ dup: true, how: "same prescription" });
    expect(decide({ pic: pic(0.3, 0.5), w, ai: "different" }).dup).toBe(false);
    expect(decide({ pic: null, w, ai: "none" }).dup).toBe(true);
  });
  it("can't tell: duplicate, and Report is the way (12 Dec)", () => {
    expect(decide({ pic: pic(0.8, 0.1), w: none, ai: "unsure" }).dup).toBe(true);
  });
  /* 16 Dec 2026 · the big test: the doctor covered with a paper, then photographed again (the pictures no longer lie well on each other) */
  it("many points meet and the doctor can't be read, nothing says otherwise: a closer look; the AI decides", () => {
    const hid = words({ ...sent, doctors: [""] }, sent);
    const p = pic(0.51, 0.56, 0.96, 0.88, 47);
    expect([hid.doctor, hid.day]).toEqual([0, 1]);
    expect(decide({ pic: p, w: hid })).toEqual({ ask: 1 });
    expect(decide({ pic: p, w: hid, ai: "same" })).toEqual({ dup: true, how: "same prescription" });
    expect(decide({ pic: p, w: hid, ai: "different" }).dup).toBe(false);
    expect(decide({ pic: p, w: hid, ai: "none" }).dup).toBe(false); /* never by itself */
    expect(decide({ pic: { ...p, n: 20 }, w: hid }).dup).toBe(false); /* two papers meet in a few too */
    expect(decide({ pic: p, w: words({ ...sent, doctors: [""], dates: [""] }, sent) })).toEqual({ ask: 1 }); /* the date gone too, the patient agrees */
    const bare = words({ ...sent, doctors: [""], dates: [""], patient: "" }, sent);
    expect(decide({ pic: pic(0.52, 0.33, 0.55, 0.68, 32), w: bare }).dup).toBe(false); /* only the same medicines left: another patient's */
    expect(decide({ pic: pic(0.52, 0.33, 0.55, 0.68, 32), w: bare }).ask).toBeUndefined();
  });
  it("the date written over: 65 strokes exactly on each other is the same sheet, whatever the AI makes of the date", () => {
    const w = words({ ...sent, dates: ["25/12/2026"] }, sent);
    const p = pic(0.863, 0.09, 0.78, 0.93, 82);
    expect(w.day).toBe(-1);
    expect(decide({ pic: p, w })).toEqual({ ask: 1 });
    expect(decide({ pic: p, w, ai: "different" })).toEqual({ dup: true, how: "same picture" });
    expect(decide({ pic: p, w, ai: "none" }).dup).toBe(true);
    expect(matchOf({ pic: p, w, ai: "different" }).score).toBeGreaterThan(75);
    expect(matchOf({ pic: p, w, ai: "different" }).by.ai).toBeUndefined();
    expect(decide({ pic: p, w: { ...w, patient: -1 }, ai: "different" }).dup).toBe(false); /* another patient too: the AI's word stands */
    expect(decide({ pic: p, w, ai: "typed" }).dup).toBe(false); /* printed by a computer: next month's lies on it just as well */
    expect(decide({ pic: pic(0.699, 0.21, 0.95, 0.89, 60), w, ai: "different" }).dup).toBe(false); /* the most alike look-alike */
    expect(decide({ pic: pic(0.8, 0.1, 0.3, 1, 70), w, ai: "different" }).dup).toBe(false); /* a letterhead alone */
  });
  it("one clinic's form meets in as many points: another day, or another doctor read, is not looked at again", () => {
    const p = pic(0.55, 0.45, 0.9, 0.85, 55);
    expect(decide({ pic: p, w: words({ ...other, doctors: [""] }, sent) })).toEqual({ dup: false, how: "" });
    expect(decide({ pic: p, w: words({ ...sent, doctors: ["Dr Someone Else"] }, sent) })).toEqual({ dup: false, how: "" });
    expect(decide({ pic: p, w: words(other, sent) })).toEqual({ dup: false, how: "" });
  });
  it("the same doctor another day, or nothing in common: not a duplicate", () => {
    expect(decide({ pic: pic(0.66, 0.35), w: words(other, sent) }).dup).toBe(false);
    expect(decide({ pic: null, w: none }).dup).toBe(false);
  });
});

/* 16 Dec 2026 (user: "a probability check, like any fingerprint match report") */
describe("the match, in percent", () => {
  it("a clear copy is near 100, a doubtful one in the middle, and it says what it is made of", () => {
    const a = matchOf({ pic: pic(0.95, 0, 1, 1, 128), w: words(again, sent) });
    expect(a.score).toBeGreaterThanOrEqual(97);
    expect(a.by).toMatchObject({ points: [128, 150], part: 1, doctor: 1, day: 1, patient: -1, meds: 1 });
    const b = matchOf({ pic: pic(0.8, 0.12, 0.5, 1, 30), w: none });
    expect(b.score).toBeGreaterThan(35);
    expect(b.score).toBeLessThan(80);
  });
  it("the AI's own look moves it a lot, each way; it is never 0 or 100", () => {
    const p = { pic: pic(0.3, 0.5), w: W({ patient: 1, meds: 1 }) };
    expect(matchOf({ ...p, ai: "same" }).score).toBeGreaterThan(matchOf(p).score + 5);
    expect(matchOf({ ...p, ai: "different" }).score).toBeLessThan(40);
    expect(matchOf({ pic: pic(1, 0), w: W({ patient: 1, meds: 1 }), ai: "same" }).score).toBe(99);
    expect(matchOf({ pic: pic(0.1, 1), w: W({ doctor: -1, day: -1, patient: -1 }) }).score).toBeGreaterThanOrEqual(1);
    expect(NEAR).toBeLessThan(SURE);
  });
});
