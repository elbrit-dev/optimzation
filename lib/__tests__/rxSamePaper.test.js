import { afterEach, describe, expect, it, vi } from "vitest";
import { samePaper } from "../fileReader";

/* 16 Dec 2026 · the closer look: asked once more when the AI gives no answer */
const say = (answer, medicines = "handwritten") => ({ ok: true, status: 200, json: async () => ({ success: true, result: { choices: [{ message: { content: JSON.stringify({ first_shows: "", second_shows: "", differences: "", medicines, answer }) } }] } }) });
const a = Buffer.from("a");
describe("are these two the same sheet", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("no answer the first time: asked again", async () => {
    const f = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(say("same"));
    vi.stubGlobal("fetch", f);
    expect(await samePaper(a, a)).toBe("same");
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("twice nothing: it says so, the check goes on without it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    await expect(samePaper(a, a)).rejects.toThrow("timeout");
  });
  it("different, and printed by a computer: said apart", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(say("different", "typed")));
    expect(await samePaper(a, a)).toBe("typed");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(say("different")));
    expect(await samePaper(a, a)).toBe("different");
  });
});
