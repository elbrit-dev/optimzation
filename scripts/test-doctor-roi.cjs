// Run: node scripts/test-doctor-roi.cjs
// The doctor's ROI in rounds (components/doctorRoi.js). Nothing is sent anywhere.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const swc = require('next/dist/build/swc');

const file = path.resolve(__dirname, '../components/doctorRoi.js');
const S = (o) => Object.entries(o).map(([month, amt]) => ({ month, amt }));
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
  const { roiRound, roiText } = mod.exports;

  const sup = { '2026-01': 8000, '2026-02': 14000, '2026-03': 19000, '2026-04': 6000 };
  const upTo = (m) => S(Object.fromEntries(Object.entries(sup).filter(([k]) => k <= m)));

  test('a loss, then profit, with the need to the target', () => {
    const jan = roiRound(upTo('2026-01'), S({ '2026-01': 10000 }));
    assert.equal(jan.roi, -0.2);
    assert.equal(jan.need, 32000);
    const feb = roiRound(upTo('2026-02'), S({ '2026-01': 10000 }));
    assert.equal(feb.roi, 1.2);
    assert.equal(feb.need, 18000);
  });
  test('the target closes the round; its value stays until the next service', () => {
    const r = roiRound(upTo('2026-03'), S({ '2026-01': 10000 }));
    assert.deepEqual([r.state, r.roi, r.need, r.reachedIn], ['reached', 3.1, 0, '2026-03']);
    const apr = roiRound(upTo('2026-04'), S({ '2026-01': 10000 }));
    assert.deepEqual([apr.state, apr.roi], ['reached', 3.1], 'support alone starts no round: the value stays');
  });
  test('the next service starts from zero: what was above the target is dropped', () => {
    const r = roiRound(upTo('2026-04'), S({ '2026-01': 10000, '2026-04': 5000 }));
    assert.deepEqual([r.state, r.roi, r.need, r.start], ['running', 0.2, 14000, '2026-04']);
  });
  test('exactly the target reaches it; support between rounds counts in neither', () => {
    assert.equal(roiRound(S({ '2026-01': 40000 }), S({ '2026-01': 10000 })).state, 'reached');
    const r = roiRound(S({ '2026-01': 40000, '2026-02': 9000, '2026-03': 5000 }), S({ '2026-01': 10000, '2026-03': 10000 }));
    assert.equal(r.support, 5000);
  });
  test('a service in the middle of a round raises the need', () => {
    const r = roiRound(S({ '2026-01': 20000 }), S({ '2026-01': 10000, '2026-02': 5000 }));
    assert.equal(r.need, 40000);
  });
  test('no service ever, or only a zero one: no ROI', () => {
    assert.equal(roiRound(S({ '2026-01': 500 }), []).state, 'none');
    assert.equal(roiRound(S({ '2026-01': 500 }), S({ '2026-01': 0 })).state, 'none');
  });
  test('how it is written', () => {
    assert.deepEqual([roiText(1.84), roiText(-0.2), roiText(-0.04), roiText(2.99), roiText(2.999, 2), roiText(null)], ['1.8x', '−0.2x', '0.0x', '2.9x', '2.99x', '—']);
  });
  console.log(`\n${passed} passed`);
})();
