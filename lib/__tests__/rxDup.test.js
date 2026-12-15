// @vitest-environment node
import { describe, expect, it } from "vitest";
import { dayOf, decide, words } from "../rxDup";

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

describe("the decision", () => {
  const W = (over) => ({ doctor: 1, day: 1, patient: 0, line: 1, meds: 0, strong: true, ...over });
  const none = { doctor: 0, day: 0, patient: 0, line: 0, meds: 0, strong: false };
  it("a wrong spelling never hides it: the picture close, the doctor and the day agree, the patient differs -> a closer look; without the AI: duplicate", () => {
    const w = words(again, sent);
    expect(decide({ like: 0.95, w })).toEqual({ dup: true, how: "same picture" });
    expect(decide({ like: 0.8, w })).toEqual({ ask: 1 });
    expect(decide({ like: 0.8, w, ai: "none" }).dup).toBe(true);
    expect(decide({ like: 0.8, w, ai: "same" }).dup).toBe(true);
  });
  it("a screenshot whose words can't be read: the picture is enough", () => {
    expect(decide({ like: 0.93, w: none }).dup).toBe(true);
    expect(decide({ like: 0.8, w: none })).toEqual({ ask: 1 });
  });
  it("one printed layout, another day and another patient: a closer look, even when the pictures are very alike", () => {
    const w = W({ day: -1, patient: -1, strong: false });
    expect(decide({ like: 0.92, w })).toEqual({ ask: 1 });
    expect(decide({ like: 0.92, w, ai: "different" }).dup).toBe(false);
    expect(decide({ like: 0.85, w, ai: "none" }).dup).toBe(false);
  });
  it("taken again from another side (the picture doesn't tell): the words ask for a closer look", () => {
    const w = W({ patient: 1, meds: 1 });
    expect(decide({ like: 0.3, w })).toEqual({ ask: 1 });
    expect(decide({ like: 0.3, w, ai: "same" })).toEqual({ dup: true, how: "same prescription" });
    expect(decide({ like: 0.3, w, ai: "different" }).dup).toBe(false);
    expect(decide({ like: null, w, ai: "none" }).dup).toBe(true);
  });
  it("can't tell: duplicate, and Report is the way (12 Dec)", () => {
    expect(decide({ like: 0.7, w: none, ai: "unsure" }).dup).toBe(true);
  });
  it("two patients of one doctor on one day, nothing alike in the pictures: two prescriptions", () => {
    expect(decide({ like: 0.2, w: W({ patient: -1 }) }).dup).toBe(false);
  });
  it("the same doctor another day, or nothing in common: not a duplicate", () => {
    expect(decide({ like: 0.66, w: words(other, sent) }).dup).toBe(false);
    expect(decide({ like: null, w: none }).dup).toBe(false);
  });
});
