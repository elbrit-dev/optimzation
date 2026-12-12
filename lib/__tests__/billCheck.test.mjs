// node --test lib/__tests__/billCheck.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { asFingerprintAnswer, billCheckFields, billNoKey, classifyBill, extrasOf, fyOf, gstinValid, parseEInvoice, phoneOf, utrOf } from "../billCheck.js";

const GSTIN = "27AAPFU0939F1ZV"; // a valid GSTIN (checksum passes)

test("financial year, April to March", () => {
  assert.equal(fyOf("2026-11-27"), "2026-27");
  assert.equal(fyOf("2027-03-31"), "2026-27");
  assert.equal(fyOf("2027-04-01"), "2027-28");
  assert.equal(fyOf("2099-12-01"), "2099-00");
  assert.equal(fyOf(""), "");
});

test("phone and UTR", () => {
  assert.equal(phoneOf("Ph: +91 98765 43210"), "9876543210");
  assert.equal(phoneOf("0422-2345678"), "4222345678");
  assert.equal(phoneOf("Tel 2345"), "");
  assert.equal(utrOf("UTR 4321 5678 9012"), "432156789012");
  assert.equal(utrOf("12345"), "");
});

const jwt = (data) => `x.${Buffer.from(JSON.stringify({ data: JSON.stringify(data), iss: "NIC" })).toString("base64url")}.sig`;
const IRN = "a".repeat(64);

test("e-invoice QR payload", () => {
  const e = parseEInvoice(jwt({ Irn: IRN.toUpperCase(), SellerGstin: GSTIN, DocNo: "INV/26/0451", DocDt: "05/11/2026", TotInvVal: 1180 }));
  assert.deepEqual(e, { irn: IRN, sellerGstin: GSTIN, docNo: "INV/26/0451", docDate: "2026-11-05", total: 1180, sig: "unknown" }); // no IRP keys held in the test
  assert.equal(parseEInvoice("upi://pay?pa=shop@okaxis"), null);
  assert.equal(parseEInvoice(jwt({ Irn: "short" })), null);
});

test("the e-invoice QR's signature (RS256) against the IRP keys we hold", async (t) => {
  const crypto = await import("node:crypto");
  const { verifyEInvoice, parseEInvoice } = await import("../billCheck.js");
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const sign = (key, header, payload) => {
    const head = `${b64(header)}.${b64(payload)}`;
    return `${head}.${crypto.sign("RSA-SHA256", Buffer.from(head), key).toString("base64url")}`;
  };
  const payload = { iss: "NIC", data: JSON.stringify({ Irn: "a".repeat(64), SellerGstin: GSTIN, DocNo: "INV/26/0451", DocDt: "05/11/2026", TotInvVal: 1180 }) };
  const saved = process.env.EINVOICE_IRP_KEYS;
  t.after(() => { process.env.EINVOICE_IRP_KEYS = saved || ""; });

  // a plain public key
  const irp = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const good = sign(irp.privateKey, { alg: "RS256", typ: "JWT" }, payload);
  process.env.EINVOICE_IRP_KEYS = "";
  assert.equal(verifyEInvoice(good), "unknown"); // no keys held: not judged
  process.env.EINVOICE_IRP_KEYS = irp.publicKey.export({ type: "spki", format: "pem" }).replace(/\n/g, "\\n");
  assert.equal(verifyEInvoice(good), "valid");
  assert.equal(parseEInvoice(good).sig, "valid");
  const [h, , s] = good.split(".");
  const changed = `${h}.${b64({ ...payload, data: payload.data.replace("1180", "11800") })}.${s}`;
  assert.equal(verifyEInvoice(changed), "invalid"); // the amount changed after signing
  assert.equal(verifyEInvoice(sign(other.privateKey, { alg: "RS256" }, payload)), "invalid"); // made with another key

  // a certificate, picked by the kid / x5t the QR names (a throwaway test cert, made here)
  const { execFileSync } = await import("node:child_process");
  const os = await import("node:os");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qa-irp-"));
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(dir, "k.pem"), "-out", path.join(dir, "c.pem"), "-days", "2", "-subj", "/CN=QA TEST IRP"], { stdio: "ignore" });
  } catch {
    t.diagnostic("openssl not found: the certificate case is skipped");
    return;
  }
  const certPem = fs.readFileSync(path.join(dir, "c.pem"), "utf8");
  const certKey = fs.readFileSync(path.join(dir, "k.pem"), "utf8");
  fs.rmSync(dir, { recursive: true, force: true });
  const sha1 = crypto.createHash("sha1").update(new crypto.X509Certificate(certPem).raw).digest();
  process.env.EINVOICE_IRP_KEYS = certPem;
  const kid = sha1.toString("hex").toUpperCase();
  assert.equal(verifyEInvoice(sign(certKey, { alg: "RS256", kid, x5t: sha1.toString("base64url"), typ: "JWT" }, payload)), "valid");
  assert.equal(verifyEInvoice(sign(other.privateKey, { alg: "RS256", kid }, payload)), "invalid"); // claims our IRP's kid, not its key
  assert.equal(verifyEInvoice(sign(other.privateKey, { alg: "RS256", kid: "0".repeat(40) }, payload)), "unknown"); // another IRP's certificate
});

test("a QR the portal did not sign is the altered marker; A keeps its IRN", () => {
  const forged = classifyBill({ read: read({}), qr: { irn: IRN, sellerGstin: GSTIN, docNo: "451", docDate: "2026-11-05", sig: "invalid" } });
  assert.equal(forged.category, "A");
  assert.equal(forged.keys.irn, IRN);
  assert.equal(forged.altered, true);
  assert.match(forged.why, /not the e-invoice portal's/);
  for (const sig of ["valid", "unknown", "none"]) {
    assert.equal(classifyBill({ read: read({}), qr: { irn: IRN, docDate: "2026-11-05", sig } }).altered, false);
  }
});

test("a text PDF's IRN, however it is labelled", async () => {
  const { qrFromUpload } = await import("../billCheck.js");
  const irnOfText = async (text) => {
    const fd = new FormData();
    fd.append("files", new Blob([Buffer.from("%PDF-1.4")], { type: "application/pdf" }), "bill.pdf");
    fd.append("text", text);
    const req = new Request("http://x/", { method: "POST", body: fd });
    return (await qrFromUpload(Buffer.from(await req.arrayBuffer()), req.headers.get("content-type")))?.irn || null;
  };
  assert.equal(await irnOfText(`Invoice Reference Number : ${IRN}\nInvoice Date : 03-JUN-2025`), IRN);
  assert.equal(await irnOfText(`IRN: ${IRN.toUpperCase()}`), IRN);
  assert.equal(await irnOfText(`IRN No. ${IRN}`), IRN);
  assert.equal(await irnOfText(`Order ID ${IRN}`), null);
});

const read = (values, extras = {}, more = {}) => ({
  values: { vendor: "Hotel Saravana Bhavan", gstin: null, bill_no: null, date: "2026-11-05", total: 450, ...values },
  confidence: {},
  handwritten: false,
  extras: { ...extrasOf(null), ...extras },
  ...more,
});

test("A: an e-invoice QR -> the IRN, and only the IRN (one key per category)", () => {
  const c = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }), qr: { irn: IRN, sellerGstin: GSTIN, docNo: "INV/26/0451", docDate: "2026-11-05" } });
  assert.equal(c.category, "A");
  assert.equal(c.keys.irn, IRN);
  assert.deepEqual(Object.values(c.keys).filter(Boolean), [IRN]);
  assert.equal(c.date_from, "qr");
  assert.equal(c.altered, false);
});

test("the key's date: QR first, then a clear printed date, then check-out", () => {
  // the QR's signed date wins; a printed date that disagrees = altered
  const q = classifyBill({ read: read({ date: "2026-11-08" }), qr: { irn: IRN, sellerGstin: GSTIN, docNo: "451", docDate: "2026-11-05" } });
  assert.equal(q.date, "2026-11-05");
  assert.equal(q.altered, true);
  assert.match(q.why, /differs from the QR/);
  // a hotel bill with no bill date: the check-out date
  const h = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451", date: null, check_in: "2026-11-03", check_out: "2026-11-05" }) });
  assert.equal(h.date_from, "check-out");
  assert.equal(h.keys.gst_key, `${GSTIN}|451|2026-11-05`);
  // a date written by pen or not clear: no key (the ERP's same-year net still sees it)
  for (const extras of [{ written: ["date"] }, { unclear: ["date"] }]) {
    const c = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }, extras) });
    assert.equal(c.category, "B");
    assert.equal(c.keys.gst_key, "");
    assert.equal(c.fy, "2026-27");
    assert.match(c.why, /date not printed clearly/);
  }
  // a low-confidence date (the fallback reader): no key either
  const lc = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }, {}, { confidence: { date: 0.6 } }) });
  assert.equal(lc.keys.gst_key, "");
});

test("bill numbers for keys: any length", () => {
  assert.equal(billNoKey("INV-0451"), "451");
  assert.equal(billNoKey("87"), "87");
  assert.equal(billNoKey("No. 0"), "0");
  assert.equal(billNoKey("INV 261021IMRTN05360"), "261021105360");
  assert.equal(billNoKey("CASH"), "");
});

test("B: valid GSTIN + printed invoice no", () => {
  const c = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }) });
  assert.equal(c.category, "B");
  assert.equal(c.keys.gst_key, `${GSTIN}|451|2026-11-05`);
  assert.equal(c.keys.phone_key, "");
});

test("B needs a GSTIN that is printed and clear", () => {
  const c = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }, { unclear: ["gstin"], phone: "98765 43210" }) });
  assert.equal(c.category, "C");
  assert.equal(c.keys.gst_key, "");
  assert.equal(c.keys.phone_key, "9876543210|451|2026-11-05");
});

test("C: printed bill no with no valid GSTIN; no phone -> no key", () => {
  const c = classifyBill({ read: read({ gstin: "27AAPFU0939F1ZW", bill_no: "1045" }) });
  assert.equal(c.category, "C");
  assert.deepEqual(Object.values(c.keys).filter(Boolean), []);
  assert.match(c.why, /no key/);
});

test("D: a handwritten bill book with a printed serial", () => {
  const c = classifyBill({ read: read({ bill_no: null }, { serial: "No. 0452" }, { handwritten: true }) });
  assert.equal(c.category, "D");
  assert.equal(c.keys.book_key, "hotelsaravanabhavan|452");
});

test("D: vendor written by hand -> no key", () => {
  const c = classifyBill({ read: read({}, { serial: "0452", written: ["vendor"] }, { handwritten: true }) });
  assert.equal(c.category, "D");
  assert.equal(c.keys.book_key, "");
});

test("E: handwritten, paid by UPI -> UTR only", () => {
  const c = classifyBill({ read: read({ bill_no: "12" }, { utr: "432156789012", paid_by: "upi", written: ["bill_no"] }, { handwritten: true }) });
  assert.equal(c.category, "E");
  assert.equal(c.keys.utr, "432156789012");
  assert.match(c.why, /UPI ref/);
});

test("E: a printed receipt with no number is not called handwritten", () => {
  const c = classifyBill({ read: read({ bill_no: null }) });
  assert.equal(c.category, "E");
  assert.match(c.why, /no bill no, GSTIN or serial printed/);
});

test("a UTR written by pen is not a key", () => {
  const c = classifyBill({ read: read({ bill_no: null }, { utr: "6321 4587 0912", paid_by: "upi", written: ["vendor", "date", "total", "utr"] }, { handwritten: true }) });
  assert.equal(c.category, "E");
  assert.equal(c.keys.utr, "");
});

test("entered by hand, keyed by the photo's read (typed)", () => {
  // a bill book: the serial and vendor printed, the rest by pen
  const d = classifyBill({ read: read({ bill_no: "0452" }, { written: ["date", "total"] }, { handwritten: true }), typed: true });
  assert.equal(d.category, "D");
  assert.equal(d.keys.book_key, "hotelsaravanabhavan|452");
  assert.equal(d.unclear, true);
  assert.match(d.why, /entered by hand/);
  // a GST bill whose total was changed by pen: still B with its key, and altered
  const b = classifyBill({ read: read({ gstin: GSTIN, bill_no: "KM-5530" }, { altered: true, written: ["total"] }, { handwritten: true }), typed: true });
  assert.equal(b.category, "B");
  assert.equal(b.keys.gst_key, `${GSTIN}|5530|2026-11-05`);
  assert.equal(b.altered, true);
});

// ---- what the AI read off REAL bills (27 Nov 2026, Downloads)
const real = (values, extras, handwritten = true) => ({ values: { gstin: null, ...values }, confidence: {}, handwritten, extras: { ...extrasOf(null), ...extras } });

test("real: a printed GST POS bill with a pen '+20' is a printed bill, not a bill book", () => {
  const goa = (vendor) => classifyBill({ read: real({ vendor, gstin: "30AGT PB9519JI27", bill_no: "000038", date: "2026-08-18", total: 970 }, { phone: "9763822983", written: ["total"], altered: true }), typed: true });
  const a = goa("JIGTSHA BLDG VU ROAD MARGAO GOA");
  // the GSTIN was misread (fails its checksum) -> not B; a printed bill no -> C, its phone key only
  assert.equal(a.category, "C");
  assert.deepEqual(Object.values(a.keys).filter(Boolean), ["9763822983|38|2026-08-18"]);
  assert.equal(a.altered, true);
  // the second photo read the address another way: the same key
  assert.equal(goa("JIGTSHA BLDG UV ROAD MARGAO GOA").keys.phone_key, a.keys.phone_key);
});

test("real: a Tamil bill book -> D, vendor + serial (the name in its own script)", () => {
  const anbu = (vendor) => classifyBill({ read: real({ vendor, bill_no: "1220", date: "2025-10-27", total: 400 }, { phone: "99446 90465", written: ["date", "total"] }), typed: true });
  const a = anbu("அன்பு மெஸ்");
  assert.equal(a.category, "D");
  assert.deepEqual(Object.values(a.keys).filter(Boolean), ["அன்புமெஸ்|1220"]);
});

test("real: an e-invoice PDF whose IRN is printed as text -> A, the IRN only", () => {
  const c = classifyBill({ read: real({ vendor: "Reliance Jio Infocomm Limited", gstin: "33AABCI6363G1ZQ", bill_no: "553000282212", date: "2025-06-03", total: 3493.58 }, {}, false),
    qr: { irn: IRN, sellerGstin: "", docNo: "", docDate: "", total: null, fromText: true } });
  assert.equal(c.category, "A");
  assert.deepEqual(Object.values(c.keys).filter(Boolean), [IRN]);
});

test("one key per category: a printed UTR on a B bill is not keyed; any unclear field is low confidence", () => {
  const b = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }, { utr: "432156789012", paid_by: "upi" }) });
  assert.equal(b.category, "B");
  assert.equal(b.keys.utr, "");
  assert.equal(classifyBill({ read: read({}, { unclear: ["vendor"] }) }).unclear, true);
  assert.equal(classifyBill({ read: read({}, {}, { confidence: { vendor: 0.5 } }) }).unclear, true);
  assert.equal(classifyBill({ read: read({}) }).unclear, false);
});

test("signals: altered, unclear, typed in by hand", () => {
  assert.equal(classifyBill({ read: read({}, { altered: true }) }).altered, true);
  assert.equal(classifyBill({ read: read({}, { unclear: ["total"] }) }).unclear, true);
  assert.equal(classifyBill({ read: read({}, {}, { confidence: { total: 0.7 } }) }).unclear, true);
  const m = classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }), manual: true });
  assert.equal(m.category, "E");
  assert.equal(m.unclear, true);
  assert.deepEqual(Object.values(m.keys).filter(Boolean), []);
  // no read at all (a settlement bill whose photo was not the one read)
  assert.equal(classifyBill({ read: null, manual: true }).unclear, true);
});

test("form fields for the ERP", () => {
  const f = billCheckFields(classifyBill({ read: read({ gstin: GSTIN, bill_no: "INV-0451" }) }));
  assert.equal(f.category, "B");
  assert.equal(f.gst_key, `${GSTIN}|451|2026-11-05`);
  assert.equal(f.unclear, "0");
});

test("the ERP's answer in the fingerprint's shape", () => {
  const m = { name: "BC-00001", mine: 0, employee_name: "Ravi", where: "the trip of 2026-11-02", why: "the same GST invoice", bill_date: "2026-11-05", amount: 450, vendor: "X", claimed_on: "2026-11-06" };
  const rej = asFingerprintAnswer({ ok: 0, outcome: "Rejected", reason: "Already claimed by Ravi.", matched: m });
  assert.equal(rej.ok, 0);
  assert.equal(rej.matched, "BC-00001");
  assert.equal(rej.dup.sure, true);
  const flag = asFingerprintAnswer({ ok: 1, name: "BC-00002", outcome: "Flagged", reasons: ["Looks like Ravi's bill BC-00001."], matched: m, task: { name: "TASK-1", officer: "Bala" } });
  assert.equal(flag.ok, 1);
  assert.match(flag.flag, /Sent to Bala for review/);
  assert.equal(flag.dup.sure, false);
  const clean = asFingerprintAnswer({ ok: 1, name: "BC-00003", outcome: "Clean", reasons: [], matched: null });
  assert.equal(clean.flag, null);
  assert.equal(asFingerprintAnswer(null), null);
  assert.deepEqual(asFingerprintAnswer({ error: "x" }), { error: "x" });
});
