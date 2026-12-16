// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CLOSE, SAME, compare, compareClose, makeMap, openMap, rough } from "../rxPicture";
const NEAR = 0.75; /* (the slower look by itself) */
import { COPIES, paper } from "./rxPaper";

/* 15 Dec 2026 · the picture fingerprint: the same prescription however it comes back, and never two of one clinic's form */
describe("the picture fingerprint", () => {
  it.each(Object.keys(COPIES))("finds the prescription in: %s", async (name) => {
    for (const seed of [3, 11]) {
      const p = await paper({ seed });
      const copy = await COPIES[name](p);
      const sent = openMap(await makeMap(p));
      const now = openMap(await makeMap(copy));
      const r = await compareClose(sent, now, copy);
      expect(r.like, `${name}, writing ${seed}`).toBeGreaterThanOrEqual(NEAR);
    }
  }, 60000);
  it("a screenshot sent first, the paper after: the same", async () => {
    const p = await paper({ seed: 5 });
    const shot = openMap(await makeMap(await COPIES["a screenshot of the gallery, black"](p)));
    expect(compare(shot, openMap(await makeMap(p))).like).toBeGreaterThanOrEqual(NEAR);
  }, 60000);
  it("two prescriptions on one clinic's form are two, also when one is a screenshot", async () => {
    const maps = [];
    for (const seed of [1, 2, 3, 4]) maps.push(openMap(await makeMap(await paper({ seed }))));
    const shot = openMap(await makeMap(await COPIES["a screenshot of the gallery, black"](await paper({ seed: 9 }))));
    let top = 0;
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < i; j += 1) top = Math.max(top, compare(maps[i], maps[j]).like);
      top = Math.max(top, compare(maps[i], shot).like);
    }
    expect(top).toBeLessThan(NEAR);
  }, 60000);
  it("the quick look puts the right one first", async () => {
    const sent = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) sent.push(openMap(await makeMap(await paper({ seed })), true));
    const now = openMap(await makeMap(await COPIES["sent on WhatsApp (small, squeezed)"](await paper({ seed: 4 }))), true);
    const by = sent.map((m, i) => [rough(m, now), i + 1]).sort((a, b) => b[0] - a[0]);
    expect(by[0][1]).toBe(4);
  }, 60000);
  it("a blank page, a broken or an older fingerprint is never a match", async () => {
    const sharp = (await import("sharp")).default;
    const blank = await makeMap(await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#eee" } }).jpeg().toBuffer());
    expect(openMap(blank)).toBeNull();
    for (const t of ["", null, "f0e0d0c0b0a09080", "v1.400.300.not-a-map", "v2.400.300.AAAA"]) expect(openMap(t)).toBeNull();
    expect(compare(null, null).like).toBe(0);
    expect(CLOSE).toBeLessThan(SAME);
  });
});
