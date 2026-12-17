// Run: node scripts/test-doctor-roi.cjs
// The doctor's ROI = support / service (components/doctorRoi.js). Nothing is sent anywhere.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const swc = require('next/dist/build/swc');

const file = path.resolve(__dirname, '../components/doctorRoi.js');
let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log('  ok  ' + name);
};

(async () => {
  await swc.loadBindings();
  const { code } = swc.transformSync(fs.readFileSync(file, 'utf8'), { filename: file, jsc: { target: 'es2022' }, module: { type: 'commonjs' } });
  const mod = { exports: {} };
  new Function('module', 'exports', code)(mod, mod.exports);
  const { roiOf, needOf, roiText } = mod.exports;

  test('ROI is support over service (DR-60780: 48,054 on 20,000 is 2.40x)', () => {
    assert.equal(roiOf(48054, 20000), 2.4027);
    assert.equal(roiText(roiOf(48054, 20000), 2), '2.40x');
    assert.equal(roiText(roiOf(72165, 20000), 2), '3.61x');
  });
  test('support that only paid the service back is 1x', () => {
    assert.equal(roiOf(20000, 20000), 1);
  });
  test('need is the support still to come for 3x', () => {
    assert.equal(needOf(48054, 20000), 11946);
    assert.equal(needOf(72165, 20000), 0);
    assert.equal(needOf(500, 0), 0);
  });
  test('no service, or only a zero one: no ROI', () => {
    assert.equal(roiOf(500, 0), null);
    assert.equal(roiText(roiOf(500, 0)), '—');
  });
  test('how it is written: short of the target never rounds up to it', () => {
    assert.deepEqual([roiText(1.84), roiText(2.99), roiText(2.999, 2), roiText(3.61), roiText(null)], ['1.8x', '2.9x', '2.99x', '3.6x', '—']);
  });
  console.log(`\n${passed} passed`);
})();
