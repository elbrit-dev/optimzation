// @vitest-environment node
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { dotsOf, mainAt, makeMap, openMap } from "../rxPicture";
import { openPoints, pointsNow, pointsOf } from "../rxPoints";
import { KeyList, keysOf } from "../rxKeys";
import { COPIES, H, W, paper } from "./rxPaper";

/* 17 Dec 2026 · the search code of a prescription: the right one comes first, whatever was done to the copy; quick with very many */
const codeOf = async (b) => keysOf(openPoints(pointsOf(dotsOf(await makeMap(b)))));
/* (as lib/rxDupCheck.js newPhoto: a paper small in a screenshot is looked at from close by too) */
const lookOf = async (b) => {
  const map = await makeMap(b);
  const d = dotsOf(map);
  const maps = [{ m: d, s: 1, dx: 0, dy: 0 }];
  const part = mainAt(openMap(map));
  const z = part ? dotsOf(await makeMap(b, part).catch(() => "")) : null;
  if (z) maps.push({ m: z, s: (part.w * d.w) / z.w, dx: part.x * d.w, dy: part.y * d.h });
  return pointsNow(maps);
};
const page = (i) => paper({ seed: 500 + i, clinic: i % 7, lines: 3 + (i % 4) });

describe("the search code", async () => {
  const codes = await Promise.all(Array.from({ length: 40 }, async (_, i) => codeOf(await page(i))));
  const L = new KeyList();
  codes.forEach((c, i) => L.put(`P${i}`, `S${i % 5}`, c));

  it("is short (about 1 KB), and a paper with no writing has an empty one that is never found", async () => {
    expect(codes[0]).toMatch(/^k1\.72\./);
    expect(codes[0].length).toBeLessThan(1100);
    expect(keysOf(null)).toBe("k1.0.");
    const one = new KeyList();
    expect(one.put("X", "S", "k1.0.")).toBe(true);
    expect(one.put("Y", "S", "")).toBe(false);
    expect(await one.find(await lookOf(await page(1)))).toEqual([]);
  });
  it.each([
    ...Object.entries(COPIES),
    ["the doctor cut off", (b) => sharp(b).extract({ left: 0, top: Math.round(H * 0.26), width: W, height: Math.round(H * 0.74) }).jpeg().toBuffer()],
    ["the medicines, cut close", (b) => sharp(b).extract({ left: 40, top: Math.round(H * 0.3), width: W - 160, height: Math.round(H * 0.3) }).jpeg().toBuffer()],
    ["lying on its side", (b) => sharp(b).rotate(90).jpeg().toBuffer()],
  ])("%s: the one it was copied from comes first", async (_n, how) => {
    for (const i of [4, 23]) expect((await L.find(await lookOf(await how(await page(i)))))[0].name).toBe(`P${i}`);
  }, 30000);
  it("put again (another photo): the new code counts, no second line", async () => {
    const M = new KeyList();
    M.put("A", "S", codes[1]);
    M.put("A", "S", codes[2]);
    expect(M.size).toBe(1);
    expect((await M.find(await lookOf(await page(2))))[0].n).toBeGreaterThan(40);
  });
  it("20,000 of them: found in a few seconds, its own survey's closest too", async () => {
    const M = new KeyList();
    for (let i = 0; i < 20000; i += 1) M.put(`B${i}`, `S${i % 900}`, codes[10 + (i % 30)]);
    M.put("THE ONE", "S7", codes[5]);
    const t = Date.now();
    const got = await M.find(await lookOf(await COPIES["turned a little"](await page(5))), { most: 300, survey: "S3", own: 20 });
    expect(Date.now() - t).toBeLessThan(6000);
    expect(got[0].name).toBe("THE ONE");
    expect(got.length).toBeLessThanOrEqual(320);
    expect(got.filter((x) => Number(x.name.slice(1)) % 900 === 3).length).toBeGreaterThanOrEqual(20);
  }, 30000);
});
