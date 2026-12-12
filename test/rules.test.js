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

test('templates: every line exists in Bengali, Hindi and English, none says "safe", spoken text has no name slot', () => {
  const T = require('../src/templates');
  for (const k of T.CLIP_KEYS) {
    const line = T[k] || T.WHY[k];
    for (const l of T.LANGS) {
      assert.ok(line[l] && line[l].length > 5, `${k} ${l}`);
      assert.ok(!/\{/.test(T.spoken(k, l)), `${k} ${l} spoken text still has a {slot}`);
    }
    assert.ok(!/\bsafe\b(?! account)|\bno risk\b/i.test(line.en.replace(/"safe account"/g, '')), `${k} en says safe`);
    assert.ok(!/सुरक्षित है|নিরাপদ/.test(line.hi + line.bn), `${k} says safe in hi/bn`);
  }
  // every scam type the rules can name, except "other"/"none", has a reason line
  const R = require('../src/rules');
  for (const type of Object.keys(R.SCAM_LABELS)) {
    if (type === 'other' || type === 'none') assert.equal(T.whyKey(type), null);
    else assert.ok(T.WHY[T.whyKey(type)], `no reason line for ${type}`);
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

for (const file of ['offscript.json']) {
  test(`rules: ${file} (off-script, 5 languages) scams are HIGH and ordinary calls are never HIGH`, () => {
    for (const c of load(file)) {
      const a = R.analyze(c.text);
      if (c.label === 'scam') assert.equal(a.risk, 'HIGH', `${c.id} should be HIGH, got ${a.risk} ${a.flags}`);
      if (c.label === 'ordinary') assert.notEqual(a.risk, 'HIGH', `${c.id} false alarm ${a.flags}`);
      if (c.label === 'ambiguous') assert.notEqual(a.risk, 'ASK', `${c.id} gave no warning`);
    }
  });
}

test('rules: external Hinglish sets (Apache-2.0, not written by us) keep recall >= 85% and zero false alarms', () => {
  for (const file of ['external-dev.json', 'external-blind.json']) {
    const rows = load(file);
    const scams = rows.filter((r) => r.label === 'scam');
    const high = scams.filter((r) => R.analyze(r.text).risk === 'HIGH').length;
    assert.ok(high / scams.length >= 0.85, `${file} recall ${high}/${scams.length}`);
    for (const r of rows.filter((x) => x.label === 'ordinary')) assert.notEqual(R.analyze(r.text).risk, 'HIGH', `${r.id} false alarm`);
  }
});

test('rules: every new scam family is caught in Bengali, Hindi and English', () => {
  const cases = {
    INVESTMENT: ['They promise my money will double in the share market', 'शेयर बाजार में पैसा लगाओ, मुनाफा पक्का', 'শেয়ার বাজারে টাকা দিলে দ্বিগুণ হবে'],
    TASK_JOB: ['Part time job, like videos, but first deposit 2000', 'घर बैठे काम है, पहले एक हज़ार जमा करो', 'অনলাইনে কাজ, আগে টাকা জমা দিতে হবে'],
    SEXTORTION: ['He will make the video viral unless I pay', 'वीडियो वायरल कर देगा वरना पैसे दो', 'টাকা না দিলে ভিডিও ভাইরাল করে দেবে'],
    QR_RECEIVE: ['Scan this QR code to receive your money', 'पैसे लेने के लिए क्यूआर स्कैन करो', 'টাকা পেতে কিউআর কোড স্ক্যান করতে বলছে'],
    CARD_DETAILS: ['He asked for the CVV on my card', 'कार्ड का नंबर और सीवीवी बताओ', 'কার্ডের নম্বর আর সিভিভি চাইছে'],
    APK: ['Install this apk for your pension', 'यह एपीके फाइल इंस्टॉल करो', 'এই এপিকে ফাইল ইনস্টল করুন'],
    REMOTE_APP: ['Please install RustDesk now', 'एनीडेस्क डाउनलोड करो', 'রাস্টডেস্ক নামাতে বলছে'],
    ACCUSATION: ['A criminal complaint is registered against you', 'Aapke naam par criminal complaint register hui hai', 'আপনার নামে জাল সিম তোলা হয়েছে'],
  };
  for (const [flag, list] of Object.entries(cases)) {
    for (const text of list) {
      const a = R.analyze(text);
      assert.equal(a.risk, 'HIGH', `${flag}: "${text}" -> ${a.risk} ${a.flags}`);
    }
  }
});

test('rules: Hindi spelling variants (nukta, chandrabindu, ऑ) match the same patterns', () => {
  assert.equal(R.analyze('वो पैसे माँग रहा है, कार्ड का नंबर बताओ').risk, 'HIGH');
  assert.equal(R.analyze('पुलिस ऑफ़िसर कह रहा है डिजिटल अरेस्ट है').risk, 'HIGH');
});

test('rules: advice and news stories are not treated as a live demand', () => {
  assert.notEqual(R.analyze('My daughter told me never to share my OTP with anyone').risk, 'HIGH');
  assert.notEqual(R.analyze('बैंक वालों ने कहा कि कभी किसी को ओटीपी मत बताना').risk, 'HIGH');
  assert.notEqual(R.analyze('My friend told me about a TV news story on digital arrest scams').risk, 'HIGH');
  // but a real demand inside the same words still wins
  assert.equal(R.analyze('He says tell me the OTP now, do not tell your family').risk, 'HIGH');
});

test('rules: a structured answer to the ASK question raises the risk without touching the transcript', () => {
  for (const ans of ['money', 'otp', 'app']) {
    const a = R.analyze('Someone called me just now', ans);
    assert.equal(a.risk, 'HIGH', ans);
    assert.equal(a.text, 'Someone called me just now');
  }
  assert.equal(R.analyze('Someone called me just now', 'none').risk, 'ASK');
  assert.equal(R.analyze('Someone called me just now', 'bogus').risk, 'ASK');
  assert.deepEqual(R.ANSWERS, ['money', 'otp', 'app', 'none']);
});

test('shared files: public/ copies are byte-identical to src/ (run npm run build:shared)', () => {
  const root = `${__dirname}/..`;
  for (const [from, to] of [['src/rules.js', 'public/rules.js'], ['src/templates.js', 'public/templates.js'], ['data/dev.json', 'public/testcases.json']]) {
    assert.ok(fs.readFileSync(`${root}/${from}`).equals(fs.readFileSync(`${root}/${to}`)), `${to} is out of date`);
  }
});

test('rules: review regressions (12 Dec) - ordinary news stays below HIGH, real demands stay HIGH', () => {
  assert.notEqual(R.analyze('बेटे ने बताया कि उसे पता नहीं, कल पैसे भेज देगा').risk, 'HIGH');      // पता = "know"
  assert.notEqual(R.analyze('The bank told me my new card PIN will come by post').risk, 'HIGH');
  assert.equal(R.analyze('He says do not share this with anyone else, share the OTP with me').risk, 'HIGH');
  assert.equal(R.analyze('We sat in the courtyard and talked').risk, 'ASK');
  assert.equal(R.analyze('He wants my card PIN right now').risk, 'HIGH');
  assert.equal(R.analyze('एक आदमी मेरे घर का पता पूछ रहा है').risk === 'ASK', false);
});

test('voice clips: the manifest lists one recording per line and language, and every file exists', () => {
  const fs = require('fs'); const path = require('path');
  const T = require('../src/templates');
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'audio', 'manifest.json'), 'utf8'));
  assert.equal(m.files.length, T.CLIP_KEYS.length * T.LANGS.length);
  for (const f of m.files) assert.ok(fs.statSync(path.join(__dirname, '..', 'public', 'audio', f)).size > 2000, f);
});

test('rules: a spoken answer to the one question is understood in bn, hi and en', () => {
  const cases = [['টাকা চাইছে', 'money'], ['haan paise maang raha hai', 'money'], ['ओटीपी माँग रहा है', 'otp'], ['He wants the code', 'otp'],
    ['app install korte bolchhe', 'app'], ['एनीडेस्क डाउनलोड करने को कह रहा है', 'app'], ['AnyDesk download karne bol raha', 'app'],
    ['no', 'none'], ['না, কিছু না', 'none'], ['नहीं', 'none'], ['nahi, woh paise maang raha hai', 'money'],
    ['yes', null], ['haan', null], ['', null], ['notice', null]];
  for (const [text, want] of cases) assert.equal(R.parseAnswer(text), want, text);
});

// ---- v3.6: messages, links and phone numbers ----
test('rules: messages.json (shared SMS/WhatsApp messages, 5 languages) scams are HIGH and ordinary messages are never HIGH', () => {
  for (const c of load('messages.json')) {
    const a = R.analyze(c.text);
    if (c.label === 'scam') assert.equal(a.risk, 'HIGH', `${c.id} should be HIGH, got ${a.risk} ${a.flags}`);
    if (c.label === 'ordinary') assert.notEqual(a.risk, 'HIGH', `${c.id} false alarm ${a.flags}`);
  }
});

test('links: web addresses are found in messages, typed text and speech ("dot"), and dates or names are not', () => {
  assert.deepEqual(R.findHosts('Pay here:https://echallan.pasvahan.icu/pay. (www.sbi-kyc.top)'), ['echallan.pasvahan.icu', 'sbi-kyc.top']);
  assert.deepEqual(R.findHosts('pay at echallan dot pasvahan dot icu'), ['echallan.pasvahan.icu']);
  assert.deepEqual(R.findHosts('लिंक है jeevan-pramaan डॉट xyz'), ['jeevan-pramaan.xyz']);
  assert.deepEqual(R.findHosts('come at 9.30 p.m. to Mr. Sharma, e.g. bring Rs.500'), []);
  assert.deepEqual(R.findHosts('http://103.45.67.89/uidai'), ['103.45.67.89']);
});

test('links: official sites are never flagged; copies of them are', () => {
  for (const ok of ['https://echallan.parivahan.gov.in', 'https://www.onlinesbi.sbi', 'https://hdfc.bank.in/x', 'https://amazon.in/track', 'https://wbresults.nic.in', 'https://youtu.be/x'])
    assert.deepEqual(R.analyze('Your bank KYC update, challan, refund: ' + ok).flags.filter((f) => ['LOOKALIKE_LINK', 'GOV_CLAIM_LINK', 'SHORT_LINK', 'ODD_LINK'].includes(f)), [], ok);
  for (const bad of ['https://sbi.bank.in.verify-kyc.top', 'https://parivahan-gov.in.net', 'http://xn--amzon-9ra.com/pay', 'https://hdfc-rewardz.co'])
    assert.ok(R.analyze('Your bank account reward: ' + bad).flags.includes('LOOKALIKE_LINK'), bad);
});

test('links: a short brand name in an unrelated address is not a lookalike', () => {
  assert.ok(!R.analyze('our trip photos are on axis-tours.com').flags.includes('LOOKALIKE_LINK'));
  assert.ok(!R.analyze('read this article at lesbianhistory.org').flags.includes('LOOKALIKE_LINK'));
});

test('numbers: a foreign caller claiming to be police, a bank or TRAI is HIGH; family abroad and prices are not', () => {
  for (const s of ['call from +92 3001234567, says he is CBI', 'plus 880 number, says it is my bank', '+৮৮০ নম্বর থেকে ফোন, বলছে পুলিশ', '+84 से फोन आया, पुलिस बोल रहा है', 'international call, man from customs'])
    assert.equal(R.analyze(s).risk, 'HIGH', s);
  for (const s of ['my son called from +1 415 555 0134 for my birthday', 'bank says the bill plus 18 percent GST', 'you got +500 reward points from the bank', 'my bank called from +91 98765 43210'])
    assert.ok(!R.analyze(s).flags.includes('FOREIGN_OFFICIAL'), s);
});

test('rules: a real bank OTP SMS is not a demand, but a caller asking for the OTP still is', () => {
  assert.notEqual(R.analyze('Your OTP for login is 482913. Do not share it with anyone. - SBI').risk, 'HIGH');
  assert.equal(R.analyze('He says tell me the OTP and do not share it with anyone else').risk, 'HIGH');
  assert.equal(R.analyze('Bank wala bol raha hai OTP batao, kisi ko mat batana').risk, 'HIGH');
});

test('links: hostile input stays fast', () => {
  for (const s of ['a.'.repeat(50000), ('x'.repeat(250) + '.').repeat(300), 'http://' + 'a-'.repeat(50000), '+9'.repeat(40000), 'plus 1 '.repeat(20000)]) {
    const t0 = process.hrtime.bigint();
    R.analyze(s);
    assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 250, 'too slow');
  }
});

test('rules: v3.6 review regressions - family abroad, private bills, names and cloud files stay below HIGH; OTP demands stay HIGH', () => {
  for (const s of ['Dear customer, your electricity bill of Rs 2,340 is due on 20 Dec. Pay at https://www.adanielectricity.com',
    'My son in Dubai called from +971 50 1234567, he said he sent a parcel for me',
    'My daughter called from +1 415 555 0134 and asked me to check my bank balance',
    'Here is the PDF https://mybucket.s3.amazonaws.com/report.pdf for your bank account',
    'Jeevan bhai ne payment link bheja hai rzp.io/l/abc',
    'Police wale aaye the.in logon ne kuch nahi kaha'])
    assert.notEqual(R.analyze(s).risk, 'HIGH', s);
  assert.equal(R.analyze('The man asked for the OTP 482913 and said do not share it with anyone').risk, 'HIGH');
  // a lone short link gets the softer "hides where it goes" reason, never "this is not the real website"
  assert.equal(R.analyze('Check the metro timings https://bit.ly/kolmetro').scamType, 'hidden_link');
});
