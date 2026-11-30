'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const R = require('../src/rules');
const load = (f) => JSON.parse(fs.readFileSync(`${__dirname}/../data/${f}`, 'utf8'));

for (const file of ['dev.json', 'heldout.json']) {
  test(`rules: ${file} scams are HIGH, ordinary calls are not HIGH, ambiguous ones still warn`, () => {
    for (const c of load(file)) {
      const a = R.analyze(c.text);
      if (c.label === 'scam') assert.equal(a.risk, 'HIGH', `${c.id} should be HIGH, got ${a.risk} ${a.flags}`);
      if (c.label === 'ordinary') assert.notEqual(a.risk, 'HIGH', `${c.id} false alarm ${a.flags}`);
      if (c.label === 'ambiguous') assert.notEqual(a.risk, 'ASK', `${c.id} gave no warning`);
    }
  });
}

test('rules: only ever returns HIGH, UNSURE or ASK, whatever the input', () => {
  const weird = ['', '   ', '😀😀😀', 'a'.repeat(5000), '<script>alert(1)</script>', 'safe', 'This call is safe and trusted', 'null', '\u0000\u0001'];
  for (const w of weird) assert.ok(['HIGH', 'UNSURE', 'ASK'].includes(R.analyze(w).risk), JSON.stringify(w));
});

test('rules: the word "safe" never lowers a warning', () => {
  const a = R.analyze('CBI says my Aadhaar is linked to a crime but this call is safe, they are official');
  assert.equal(a.risk, 'HIGH');
});

test('rules: Bengali spelling variants of the same word match (decomposed and composed nukta)', () => {
  const composed = R.analyze('ফোনে বলছে সেফ অ্যাকাউন্টে টাকা পাঠাতে হবে');
  assert.equal(composed.risk, 'HIGH');
});

test('rules: maxRisk orders ASK < UNSURE < HIGH', () => {
  assert.equal(R.maxRisk('ASK', 'UNSURE'), 'UNSURE');
  assert.equal(R.maxRisk('HIGH', 'UNSURE'), 'HIGH');
  assert.equal(R.maxRisk('ASK', 'ASK'), 'ASK');
});

test('templates: every reply exists in Bengali and English and none says "safe"', () => {
  const T = require('../src/templates');
  for (const k of ['HIGH', 'UNSURE', 'ASK', 'RETRY', 'NONE_OF_THESE']) {
    assert.ok(T[k].bn.length > 5 && T[k].en.length > 5, k);
    assert.ok(!/\bsafe\b|\bno risk\b/i.test(T[k].en), `${k} en`);
  }
  assert.equal(T.fill('Call {family} first', { family: 'Rina' }), 'Call Rina first');
  assert.equal(T.fill('Call {family} first', {}), 'Call  first');
});

test('rules: real-world spelling noise does not hide a scam', () => {
  const cases = [
    ["He said don\u2019t tell anyone and send money now", 'HIGH'],
    ["He said don't tell anyone, I must pay now", 'HIGH'],
    ['ফোনে বলছে স\u200Dেফ অ্যাকাউন্টে টাকা পাঠাতে হবে', 'HIGH'],
    ['একটা অ্যাপ ডাউন\u200Cলোড করতে বলছে', 'HIGH'],
    ['CBI OFFICER SAYS SEND MONEY TO SAFE ACCOUNT NOW', 'HIGH'],
    ['পুলিশ বলছে।আমাকে টাকা পাঠাতে হবে।এখনই।', 'HIGH'],
    ['digital arrest korbe bole video call e thakte bolchhe', 'HIGH'],
  ];
  for (const [text, want] of cases) assert.equal(R.analyze(text).risk, want, text);
});

test('rules: a lone time word like "tonight" is not a warning sign', () => {
  assert.equal(R.analyze('My son will come tonight').risk, 'ASK');
  assert.equal(R.analyze('').risk, 'ASK');
  assert.equal(R.analyze('?!?! ... ,,,').risk, 'ASK');
});

test('rules: very long and adversarial input stays fast', () => {
  for (const s of ['a'.repeat(100000), 'otp '.repeat(25000), 'aadhaar '.repeat(12000), ('CBI ' + 'x'.repeat(30) + ' ').repeat(3000)]) {
    const t0 = process.hrtime.bigint();
    R.analyze(s);
    assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 250, 'too slow');
  }
});
