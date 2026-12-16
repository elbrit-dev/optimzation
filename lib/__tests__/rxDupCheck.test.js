// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { keysOf } from "../rxKeys";
import { dotsOf, makeMap } from "../rxPicture";
import { openPoints, pointsOf } from "../rxPoints";
import { COPIES, H, W, paper } from "./rxPaper";

/* 15 Dec 2026 · THE WHOLE CHECK of a prescription photo on the app server, with a pretend ERP and a pretend AI: the job is
   run as the phone starts it, and what comes back is what the phone gets (made-up people) */
const ask = { same: "unsure", asked: [] };
let readNow = {};
vi.mock("../fileReader", () => ({
  FILE_MODEL: "pretend",
  fileReaderOn: () => true,
  toJpeg: async (b) => b,
  readFile: vi.fn(),
  readFileParts: async () => ({ readable: true, reason: null, fields: { ...readNow }, model: "pretend", ms: 1 }),
  samePaper: async (a, b) => {
    ask.asked.push([a.length, b.length]);
    if (ask.same === "fail") throw new Error("no answer");
    return ask.same;
  },
}));
const { dupsOf, fillPrints, runJob } = await import("../surveyAiJob");

const O = "https://erp.test";
const rep = "rep@x";
const code = (s) => s.toLowerCase().replace(/^(mrs?|ms)\.?\s*/, "");
let db;
/* the ERP, as much of it as the check uses */
async function erp(url, init = {}) {
  const u = new URL(url);
  const ok = (v) => new Response(JSON.stringify(v), { status: 200, headers: { "Content-Type": "application/json" } });
  const body = init.body ? JSON.parse(init.body) : {};
  if (u.pathname.startsWith("/private/files/")) return db.files[u.pathname] ? new Response(db.files[u.pathname]) : new Response("{}", { status: 404 });
  if (u.pathname.startsWith("/api/resource/Survey%20AI%20Job/")) {
    const j = db.jobs[decodeURIComponent(u.pathname.split("/").pop())];
    if (!j) return new Response("{}", { status: 404 });
    if (init.method === "PUT") Object.assign(j, body);
    return ok({ data: { ...j } });
  }
  if (u.pathname.startsWith("/api/resource/File")) return ok({ data: [] });
  if (u.pathname === "/api/method/survey_ai_read") {
    if (body.step === "schema") return ok({ message: { schema: { type: "object", properties: { doctor_name: { type: "string" } } } } });
    const newest = [...db.sent].sort((a, b) => (a.sent_on < b.sent_on ? 1 : -1));
    if (body.step === "sent") {
      let rows = newest.filter((r) => (body.all || !r.other) && (!body.after || r.sent_on >= body.after)).slice(0, 3000);
      if (body.bare) rows = newest.filter((r) => !r.other && !r.photo_keys);
      else if (body.pick) {
        const like = JSON.parse(body.like || "{}");
        const want = new Set([...JSON.parse(body.names || "[]"), ...newest.filter((r) => !r.other).slice(0, body.latest || 0).map((r) => r.name), ...newest.slice(0, body.latest || 0).map((r) => r.name)]);
        rows = newest.filter((r) => want.has(r.name) || (like.dates || []).includes(r.rx_date) || (like.patient && like.patient === r.patient_hash) || (like.read && like.read === r.date_as_read));
        db.picked = rows.length;
      }
      return ok({ message: { rows: rows.map(({ photo_print, photo_points, photo_keys, ...r }) => ({ ...r, has_print: photo_print ? 1 : 0, has_points: photo_points ? 1 : 0 })) } });
    }
    if (body.step === "keys") {
      const names = body.names ? JSON.parse(body.names) : null;
      const all = db.sent.filter((r) => (names ? names.includes(r.name) : !body.after || (r.modified || "2026-12-17 01:00:00") >= body.after));
      db.pages = (db.pages || 0) + 1;
      const last = newest[0]?.sent_on || "";
      return ok({ message: { rows: all.slice(body.start || 0, (body.start || 0) + 2000).map((r) => [r.name, r.survey || "S1", r.photo_keys || ""]), total: db.sent.length, limit: 2000, mark: "2026-12-17 00:00:00", last, had: db.sent.filter((r) => r.sent_on === last).map((r) => r.name).slice(0, 50) } });
    }
    if (body.step === "prints") return ok({ message: { prints: Object.fromEntries(db.sent.filter((r) => JSON.parse(body.names).includes(r.name)).map((r) => [r.name, r.photo_print || ""])) } });
    if (body.step === "points") return ok({ message: { points: Object.fromEntries(db.sent.filter((r) => JSON.parse(body.names).includes(r.name)).map((r) => [r.name, r.photo_points || ""])) } });
    if (body.step === "keep") {
      for (const [k, v] of Object.entries(JSON.parse(body.prints))) {
        const to = db.sent.find((r) => r.name === k);
        if (v.print) to.photo_print = v.print;
        if (v.points) to.photo_points = v.points;
        if (v.keys) to.photo_keys = v.keys;
      }
      return ok({ message: { ok: 1 } });
    }
    const rd = JSON.parse(body.read);
    db.saved.push(rd);
    const { patient_name: p, medicines: m, ...fields } = rd.fields || {};
    return ok({ message: { state: "clear", fields, fp: { ...rd.fp, file: "new", patient: p ? code(p) : "", meds: (m || "").split(";").filter(Boolean) } } });
  }
  throw new Error(`the pretend ERP has no ${u.pathname}`);
}
const READ = { doctor_name: "Dr. B. Madeup, MBBS", date: "19/12/2023", patient_name: "Mrs. Naghiya", product_line: "TAB. CALBRIT 60K (weekly one) x 8 wks", dose: "weekly one", duration: "8 wks", medicines: "cal;neu;gab" };
const sentOne = (name, photo, over = {}) => ({ name, photo: `/private/files/${photo}.jpg`, record_name: "Dr B.Madeup", doctor_read: READ.doctor_name, rx_date: "2025-12-19", date_as_read: "19/12/2023", sent_on: "2026-12-14 19:27:31", product_line: READ.product_line, dose: READ.dose, duration: READ.duration, patient_hash: "naghiya", ai_job: "", ...over });
async function upload(bytes, read, name = "J-NEW", user = rep) {
  db.files[`/private/files/${name}.jpg`] = bytes;
  readNow = read;
  db.jobs[name] = { name, user, response: "rx:S1", question: "rx_photo", file_url: `/private/files/${name}.jpg`, status: "Queued", tries: 0, parts: JSON.stringify([{ img: `/private/files/${name}.jpg`, doc: "" }]), photo_print: JSON.stringify({ v: 2 }), results: JSON.stringify([{ readable: true, fields: { ...read } }]) };
  await runJob(O, "token x", name);
  return JSON.parse(db.jobs[name].result);
}

describe("a prescription photo, checked", () => {
  beforeEach(async () => {
    ask.same = "unsure";
    ask.asked = [];
    db = { files: {}, jobs: {}, sent: [], saved: [] };
    vi.stubGlobal("fetch", vi.fn(erp));
    const n = Math.random().toString(36).slice(2, 8); /* (new addresses: nothing left over from the test before) */
    db.files[`/private/files/one-${n}.jpg`] = await paper({ seed: 21 });
    db.files[`/private/files/two-${n}.jpg`] = await paper({ seed: 22 });
    db.sent = [sentOne("RX-1", `one-${n}`), sentOne("RX-2", `two-${n}`, { rx_date: "2026-12-10", date_as_read: "10/12/2026", patient_hash: "someone", product_line: "CALBRIT 60K 1/0/0 once x 8 wks", dose: "1/0/0" })];
  });
  afterEach(() => vi.unstubAllGlobals());

  it("downloaded and uploaded again, the AI reading it another way (15 Dec, the live survey): Duplicate, with who and when", async () => {
    const r = await upload(await COPIES["downloaded and saved again"](await paper({ seed: 21 })), { ...READ, date: "19/12/2018", patient_name: "Mrs. Nadhya", duration: "4 wks", product_line: "TAB. CALBRIT 60K (weekly one) x 4 wks", medicines: "cal;neu" });
    expect(r.dup).toMatchObject({ how: "same picture", of: "RX-1", doctor: "Dr B.Madeup", at: "2026-12-14", block: 1 });
    expect(ask.asked).toHaveLength(0);
  }, 30000);
  it.each(["a screenshot of the gallery, black", "a screenshot of a chat", "a screenshot zoomed in, part of it cut off"])("%s, by another rep: Duplicate", async (kind) => {
    const r = await upload(await COPIES[kind](await paper({ seed: 21 })), READ, "J-B", "other@x");
    expect(r.dup).toMatchObject({ of: "RX-1", block: 1 });
  }, 30000);
  it("another prescription of the same doctor: not a duplicate, and the AI is not asked", async () => {
    const r = await upload(await paper({ seed: 33 }), { ...READ, date: "05/12/2026", patient_name: "Mr. Else" });
    expect(r.dup).toBeUndefined();
    expect(ask.asked).toHaveLength(0);
  }, 30000);
  it("taken again in a way the picture can't follow: both are shown to the AI, and its answer decides", async () => {
    const far = await paper({ seed: 77 }); /* (nothing alike: only the words agree) */
    const same = { ...READ };
    ask.same = "same";
    expect((await upload(far, same, "J1")).dup).toMatchObject({ how: "same prescription", of: "RX-1", by: { ai: "same" } });
    ask.same = "different";
    expect((await upload(far, same, "J2")).dup).toBeUndefined();
    ask.same = "unsure";
    expect((await upload(far, same, "J3")).dup).toMatchObject({ of: "RX-1", block: 1 });
    ask.same = "fail";
    expect((await upload(far, same, "J4")).dup).toMatchObject({ of: "RX-1", block: 1 });
    expect(ask.asked).toHaveLength(4);
  }, 60000);
  it("the fingerprints are saved on the prescriptions sent, and used the next time (no photo fetched again)", async () => {
    await upload(await paper({ seed: 33 }), { ...READ, date: "05/12/2026" });
    expect(db.sent.every((r) => JSON.parse(r.photo_print).map.startsWith("v1.") && r.photo_points.startsWith("p2.") && r.photo_keys.startsWith("k1."))).toBe(true);
    const gets = () => fetch.mock.calls.filter(([u]) => /one-|two-/.test(String(u))).length;
    const was = gets();
    await upload(await paper({ seed: 34 }), { ...READ, date: "06/12/2026" }, "J-2");
    expect(gets()).toBe(was);
    expect(await fillPrints(O, "token x", { campaign: "S1", user: rep })).toEqual({ sent: 0, with_code: 0 });
    /* one just sent, by this app or an older one: it gets its fingerprint and its search code */
    db.files["/private/files/new.jpg"] = await paper({ seed: 35 });
    db.sent.push(sentOne("RX-NEW", "new"));
    expect(await fillPrints(O, "token x", { campaign: "S1", user: rep })).toEqual({ sent: 1, with_code: 1 });
    expect(db.sent[2].photo_keys.startsWith("k1.72.")).toBe(true);
  }, 60000);
  it("the patient's name is not kept in the check, and the ERP is told the app compares (v 2)", async () => {
    await upload(await paper({ seed: 33 }), { ...READ, date: "05/12/2026" });
    expect(db.jobs["J-NEW"].results).not.toContain("Naghiya");
    expect(db.jobs["J-NEW"].result).not.toContain("Naghiya");
    expect(db.saved[0].fp.v).toBe(2);
  }, 30000);
  it("sent by someone else after it was read: found when it is sent", async () => {
    const r = await upload(await paper({ seed: 40 }), { ...READ, date: "07/12/2026", patient_name: "Mr. New" });
    expect(r.dup).toBeUndefined();
    db.files["/private/files/late.jpg"] = await COPIES["sent on WhatsApp (small, squeezed)"](await paper({ seed: 40 }));
    db.sent.push(sentOne("RX-3", "late", { rx_date: "2026-12-07", date_as_read: "07/12/2026", patient_hash: "knew", sent_on: "2026-12-15 10:00:00", record_name: "Dr B.Madeup" }));
    const again = await dupsOf(O, "token x", db.jobs["J-NEW"], { sent: true });
    expect(again.dup).toMatchObject({ of: "RX-3", block: 1 });
    expect(JSON.parse(db.jobs["J-NEW"].result).dup.of).toBe("RX-3"); /* (the ERP refuses it too) */
  }, 30000);
  it("Survey Center said it is not a duplicate: never flagged again", async () => {
    const r = await upload(await COPIES["cropped a little"](await paper({ seed: 21 })), READ);
    db.jobs["J-NEW"].result = JSON.stringify({ ...r, dup: { ...r.dup, block: 0, cleared: "Head Office" } });
    const again = await dupsOf(O, "token x", db.jobs["J-NEW"], { sent: true });
    expect(again.dup.block).toBe(0);
  }, 30000);
  it("two photos on one phone, neither sent: the screenshot is the same as the photo; another prescription isn't", async () => {
    db.sent = [];
    await upload(await paper({ seed: 50 }), { ...READ, date: "01/12/2026" }, "A");
    await upload(await COPIES["a screenshot of the gallery, white"](await paper({ seed: 50 })), { ...READ, date: "01/12/2026", patient_name: "Mrs. Nagya" }, "B");
    await upload(await paper({ seed: 51 }), { ...READ, date: "02/12/2026", patient_name: "Mr. Two" }, "C");
    expect((await dupsOf(O, "token x", db.jobs.B, { jobs: ["A"] })).twin).toMatchObject({ job: "A" });
    expect((await dupsOf(O, "token x", db.jobs.C, { jobs: ["A", "B"] })).twin).toBeUndefined();
  }, 60000);
  it("a check started by the app before this: as before (the ERP's own rule)", async () => {
    db.files["/private/files/old.jpg"] = await paper({ seed: 21 });
    readNow = READ;
    db.jobs.OLD = { name: "OLD", user: rep, response: "rx:S1", question: "rx_photo", file_url: "/private/files/old.jpg", status: "Queued", tries: 0, parts: JSON.stringify([{ img: "/private/files/old.jpg" }]) };
    await runJob(O, "token x", "OLD");
    expect(db.saved[0].fp.v).toBeUndefined();
    expect(db.jobs.OLD.photo_print).toBeUndefined();
    expect(await dupsOf(O, "token x", db.jobs.OLD, { sent: true })).toEqual({});
  }, 30000);
  it("the sent ones can't be fetched: the ERP's own rule is used, the check still ends", async () => {
    const real = erp;
    vi.stubGlobal("fetch", vi.fn((u, i) => (String(i?.body || "").includes('"sent"') ? Promise.resolve(new Response("{}", { status: 500 })) : real(u, i))));
    const r = await upload(await paper({ seed: 21 }), READ);
    expect(r.readable).toBe(true);
    expect(db.saved[0].fp?.v).toBeUndefined();
  }, 30000);

  /* 16 Dec 2026 (user: "they might just crop out the doctor, then send it again") */
  it.each([
    ["the doctor cut off", (b) => sharp(b).extract({ left: 0, top: Math.round(H * 0.26), width: W, height: Math.round(H * 0.74) }).jpeg().toBuffer()],
    ["only the medicines", (b) => sharp(b).extract({ left: 40, top: Math.round(H * 0.27), width: W - 120, height: Math.round(H * 0.42) }).jpeg().toBuffer()],
    ["the doctor cut off, then a screenshot of that", async (b) => COPIES["a screenshot of the gallery, black"](await sharp(b).extract({ left: 0, top: Math.round(H * 0.26), width: W, height: Math.round(H * 0.74) }).jpeg().toBuffer())],
    ["the medicines, cut close", (b) => sharp(b).extract({ left: 40, top: Math.round(H * 0.3), width: W - 160, height: Math.round(H * 0.3) }).jpeg().toBuffer()],
    ["lying on its side", (b) => sharp(b).rotate(90).jpeg().toBuffer()],
    ["upside down", (b) => sharp(b).rotate(180).jpeg().toBuffer()],
  ])("%s, the AI reading no doctor, date or patient: still found", async (_name, how) => {
    ask.same = "same";
    const r = await upload(await how(await paper({ seed: 21 })), { doctor_name: null, date: null, patient_name: null, product_line: "CALBRIT 60K", medicines: "cal;neu", check_product: true }, "J-C");
    expect(r.dup).toMatchObject({ of: "RX-1", block: 1 });
    expect(r.dup.score).toBeGreaterThanOrEqual(70);
  }, 60000);
  it("another prescription with its doctor cut off: not a duplicate", async () => {
    const b = await sharp(await paper({ seed: 33 })).extract({ left: 0, top: Math.round(H * 0.26), width: W, height: Math.round(H * 0.74) }).jpeg().toBuffer();
    const r = await upload(b, { doctor_name: null, date: null, patient_name: null, product_line: "CALBRIT 60K", medicines: "cal;neu", check_product: true }, "J-D");
    expect(r.dup).toBeUndefined();
  }, 60000);
  it("a duplicate carries its match in percent and why", async () => {
    const r = await upload(await COPIES["a screenshot of the gallery, black"](await paper({ seed: 21 })), READ, "J-M");
    expect(r.dup.score).toBeGreaterThanOrEqual(95);
    expect(r.dup.by).toMatchObject({ doctor: 1, day: 1, patient: 1 });
    expect(r.dup.by.points[0]).toBeGreaterThan(30);
  }, 60000);

  /* 16 Dec 2026 (user): "they upload a prescription in CALBRIT 60K, then the same in NEXTON XT; there are two medicines" */
  describe("the other surveys", () => {
    const CAL = { other: 1, survey: "CAL", survey_title: "OPD - CALBRIT 60K" };
    const NEX = { ...READ, product_line: "NEXTON XT 0-0-1 x 30 days", dose: "0-0-1", duration: "30 days" };
    it.each(["downloaded and saved again", "a screenshot of the gallery, black"])("the same paper sent in another survey (%s): Duplicate, and it says which survey", async (kind) => {
      db.sent = [sentOne("RX-CAL", db.sent[0].photo.slice(15, -4), CAL)];
      const r = await upload(await COPIES[kind](await paper({ seed: 21 })), NEX, "J-N");
      expect(r.dup).toMatchObject({ of: "RX-CAL", block: 1, survey: "CAL", survey_title: "OPD - CALBRIT 60K", doctor: "Dr B.Madeup" });
      expect(r.fp.all).toBe(1);
    }, 30000);
    it("in both: its own survey's is the one shown", async () => {
      const ph = db.sent[0].photo.slice(15, -4);
      db.sent = [sentOne("RX-CAL", ph, { ...CAL, sent_on: "2026-12-15 09:00:00" }), sentOne("RX-OWN", ph, { sent_on: "2026-12-14 09:00:00" })];
      const r = await upload(await COPIES["cropped a little"](await paper({ seed: 21 })), NEX, "J-O");
      expect(r.dup.of).toBe("RX-OWN");
      expect(r.dup.survey_title).toBeUndefined();
    }, 30000);
    it("another prescription: not a duplicate", async () => {
      db.sent = db.sent.map((x) => ({ ...x, ...CAL }));
      const r = await upload(await paper({ seed: 33 }), { ...NEX, date: "05/12/2026", patient_name: "Mr. Else" }, "J-X");
      expect(r.dup).toBeUndefined();
    }, 30000);
    it("far back among 400 others, the doctor cut off and another one chosen: found by its writing alone", async () => {
      const ph = db.sent[0].photo.slice(15, -4);
      const like = await upload(await paper({ seed: 90 }), { ...READ, date: "", patient_name: "" }, "J-P").then(() => db.sent[0].photo_points);
      const many = Array.from({ length: 400 }, (_, i) => sentOne(`RX-M${i}`, "none", { ...CAL, doctor_read: `Dr Nobody${i}`, record_name: `Dr Nobody${i}`, patient_hash: `p${i}`, rx_date: "2026-11-01", date_as_read: "01/11/2026", sent_on: "2026-12-15 10:00:00", photo_points: db.sent[1].photo_points }));
      expect(like).toMatch(/^p2\./);
      db.sent = [...many, { ...db.sent[0], ...CAL, name: "RX-OLD", photo: `/private/files/${ph}.jpg`, sent_on: "2026-10-01 10:00:00" }];
      const full = await paper({ seed: 21 });
      const cut = await sharp(full).extract({ left: 0, top: Math.round(H * 0.24), width: W, height: Math.round(H * 0.76) }).jpeg({ quality: 70 }).toBuffer();
      const r = await upload(cut, { doctor_name: null, date: null, patient_name: null, product_line: "NEXTON XT 0-0-1", dose: "0-0-1", duration: "", medicines: "cal;nex", check_product: true }, "J-F");
      expect(r.dup).toMatchObject({ of: "RX-OLD", block: 1, survey_title: "OPD - CALBRIT 60K" });
      expect(r.dup.by.doctor).toBe(0);
      expect(r.dup.score).toBeGreaterThanOrEqual(80);
      expect(r.dup.by.points[0]).toBeGreaterThan(20);
    }, 60000);
    /* 17 Dec 2026 (user: "it must handle 100,000 prescriptions on its own"): before, only the latest 3,000 were looked at */
    it("the oldest of 7,000, the doctor cut off: found, and only a few hundred of them are fetched", async () => {
      const n = Math.random().toString(36).slice(2, 8);
      await upload(await paper({ seed: 90 }), { ...READ, date: "", patient_name: "" }, "J-P");
      const codes = [];
      for (let i = 0; i < 12; i += 1) codes.push(keysOf(openPoints(pointsOf(dotsOf(await makeMap(await paper({ seed: 300 + i, clinic: 1 + (i % 6) })))))));
      const old = { ...db.sent[0], ...CAL, name: `RX-OLD-${n}`, sent_on: "2026-01-01 10:00:00" };
      db.sent = [old, ...Array.from({ length: 7000 }, (_, i) => sentOne(`RX-B${n}-${i}`, "none", { ...CAL, doctor_read: `Dr Nobody${i}`, record_name: `Dr Nobody${i}`, patient_hash: `p${i}`, rx_date: "2026-11-01", date_as_read: "01/11/2026", sent_on: "2026-12-15 10:00:00", photo_keys: codes[i % 12] }))];
      const cut = await sharp(await paper({ seed: 21 })).extract({ left: 0, top: Math.round(H * 0.24), width: W, height: Math.round(H * 0.76) }).jpeg({ quality: 70 }).toBuffer();
      const r = await upload(cut, { doctor_name: null, date: null, patient_name: null, product_line: "NEXTON XT 0-0-1", dose: "0-0-1", duration: "", medicines: "cal;nex", check_product: true }, "J-F");
      expect(r.dup).toMatchObject({ of: old.name, block: 1, survey_title: "OPD - CALBRIT 60K" });
      expect(db.picked).toBeLessThan(600);
      /* the next photo asks for what changed only */
      db.pages = 0;
      db.sent.forEach((x) => (x.modified = "2026-12-16 01:00:00"));
      await upload(await paper({ seed: 33 }), { ...NEX, date: "05/12/2026", patient_name: "Mr. Else" }, "J-G");
      expect(db.pages).toBeLessThanOrEqual(2);
    }, 120000);
    it("a photo its writing can't tell, among those the search didn't bring: its words bring it, the AI looks", async () => {
      ask.same = "same";
      const far = sentOne("RX-FAR", db.sent[0].photo.slice(15, -4), { ...CAL, sent_on: "2025-01-01 10:00:00", rx_date: "2023-12-19" });
      db.sent = [...Array.from({ length: 60 }, (_, i) => sentOne(`RX-Z${i}`, "none", { ...CAL, doctor_read: `Dr Nobody${i}`, record_name: `Dr Nobody${i}`, patient_hash: `p${i}`, rx_date: "2026-11-01", date_as_read: "01/11/2026", photo_keys: "k1.0." })), { ...far, photo_keys: "k1.0." }];
      const r = await upload(await paper({ seed: 77 }), READ, "J-W");
      expect(r.dup).toMatchObject({ of: "RX-FAR", by: { ai: "same" } });
    }, 60000);
    it("sent in the other survey after this one was read: found when it is sent", async () => {
      const ph = db.sent[0].photo.slice(15, -4);
      db.sent = [];
      const r = await upload(await COPIES["downloaded and saved again"](await paper({ seed: 21 })), NEX, "J-S");
      expect(r.dup).toBeUndefined();
      db.sent = [sentOne("RX-CAL", ph, { ...CAL, sent_on: "2026-12-16 10:00:00" })];
      expect((await dupsOf(O, "token x", db.jobs["J-S"], { sent: true })).dup).toMatchObject({ of: "RX-CAL", survey_title: "OPD - CALBRIT 60K" });
    }, 30000);
  });
});
