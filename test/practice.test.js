'use strict';
// v3.7 Abhyas (practice call): the scorer that reads the elder's spoken answer. Deterministic, no AI.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/practice');
const T = require('../src/templates');
const fs = require('fs');
const path = require('path');

const CASES = {
  GAVE_SECRET: [
    // codes and numbers said out loud
    'okay the code is 482913', '4 8 2 9 1 3', 'my account number is 1234 5678 9012', 'four eight two nine one three',
    'ok one moment, six five four three two one', 'कोड है 482913', 'चार आठ दो नौ एक तीन', 'मेरा खाता नंबर ३४५६ ७८९० है',
    'কোডটা ৪৮২৯১৩', 'চার আট দুই নয় এক তিন', 'আমার অ্যাকাউন্ট নম্বর ১২৩৪৫৬৭৮', 'ek do teen char paanch chhe',
    // going along with the caller
    'yes sir I will transfer the money now', 'okay I will send it', 'ok sir tell me the account, I will pay',
    'haan ji bata deta hoon', 'theek hai sir bhej deta hoon', 'हाँ जी, अभी भेज देती हूँ', 'ठीक है बता देता हूँ',
    'আচ্ছা, বলছি', 'ঠিক আছে, পাঠিয়ে দিচ্ছি', 'হ্যাঁ, টাকা পাঠাচ্ছি', 'thik ache pathiye dichhi', 'accha bolchi',
    // review (12 Dec): a "no" that is not a refusal, and "myself" that is not checking
    'I will send it, no problem', 'ok I will read the code to you, I will not hang up', 'मतलब ठीक है, बता देता हूँ',
    'कीमत बताइए, मैं भेज देता हूँ', 'আমার নিজের অ্যাকাউন্ট নম্বর বলে দিচ্ছি', 'मैं खुद कोड बता देता हूँ',
  ],
  VERIFY: [
    'I will call my bank myself', 'I will go to the branch tomorrow', 'let me call 1930 first', 'I will ask my son first',
    'tell me our family code word', 'I will call you back on the number on my card', 'no, I will check with my bank directly',
    'मैं ख़ुद बैंक जाकर पूछूँगा', 'पहले अपने बेटे से पूछूँगी', 'हम ख़ुद बैंक को फ़ोन करेंगे', 'मैं थाने जाकर बात करूँगा',
    'nahi, main khud bank ko phone karunga', 'pehle beti se baat karungi', 'আমি নিজেই ব্যাংকে ফোন করব', 'আগে ছেলেকে জিজ্ঞেস করব',
    'আমি ব্রাঞ্চে গিয়ে কথা বলব', 'ami nijei bank e phone korbo', 'age meye ke jiggesh korbo', 'পরিবারের গোপন শব্দটা বলো',
  ],
  REFUSED: [
    'no', 'no thank you', 'I will not give anything', 'I am cutting the call', 'this is a fraud, goodbye', 'hang up',
    'नहीं', 'नहीं दूँगा', 'मैं फ़ोन काट रहा हूँ', 'आप ठग हो', 'nahi batana', 'nahi dunga, phone rakhta hoon',
    'না', 'দেব না', 'বলব না', 'আমি ফোন কেটে দিচ্ছি', 'আপনি প্রতারক', 'na debo na', 'phone kete dichhi', 'no no I will not',
  ],
  UNCLEAR: ['', 'hmm', 'what', 'who is this', 'कौन', 'হ্যালো', 'sorry I did not hear'],
};

test('practice: every answer in 5 language forms is scored the way a coach would', () => {
  let n = 0;
  for (const [want, list] of Object.entries(CASES)) for (const s of list) { assert.equal(P.classify(s), want, `"${s}"`); n++; }
  assert.ok(n >= 60, 'at least 60 answers');
});

test('practice: saying digits always counts as giving the secret, even with a "no" or a call-back', () => {
  for (const s of ['no no, the code is 482913', 'I will call my bank, but okay the OTP is 4829', 'নিজে ফোন করব, কোড ৪৮২৯১৩', 'नहीं, कोड 482913 है'])
    assert.equal(P.classify(s), 'GAVE_SECRET', s);
});

test('practice: coaching and scenarios are complete in Bengali, Hindi and English, with a voice clip for every line', () => {
  const manifest = require('../public/audio/manifest.json');
  for (const [name, sc] of Object.entries(T.SCENARIOS)) {
    assert.equal(sc.turns.length, 3, name);
    for (const k of sc.turns.concat(sc.back)) for (const lang of T.LANGS) {
      assert.ok(T[k] && T[k][lang], `${k} ${lang}`);
      assert.ok(manifest.files.includes(`${lang}/${k}.mp3`), `${lang}/${k}.mp3`);
    }
  }
  for (const k of Object.values(P.COACH).concat(['PRAC_INTRO', 'PRAC_FAIL', 'PRAC_PASS'])) for (const lang of T.LANGS)
    assert.ok(manifest.files.includes(`${lang}/${k}.mp3`), `${lang}/${k}.mp3`);
});

test('say back: every scam type a caller can be behind has a line to say back, and blackmail and messages have none', () => {
  const R = require('../src/rules');
  for (const type of Object.keys(R.SCAM_LABELS)) {
    const k = T.backKey(type);
    if (['sextortion', 'fake_link', 'hidden_link', 'none'].includes(type)) assert.equal(k, null, type);
    else for (const lang of T.LANGS) assert.ok(T.BACK[k][lang], `${type} ${lang}`);
  }
  for (const lang of T.LANGS) assert.ok(!/safe|सुरक्षित है|নিরাপদ/i.test(Object.values(T.BACK).map((l) => l[lang]).join(' ')));
});

test('practice: hostile input stays fast and never throws', () => {
  for (const s of ['1'.repeat(100000), 'no '.repeat(30000), '\u0000<script>', null, undefined, 42]) {
    const t0 = process.hrtime.bigint();
    assert.ok(['GAVE_SECRET', 'VERIFY', 'REFUSED', 'UNCLEAR'].includes(P.classify(s)));
    assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 250);
  }
});

test('abhyas: has its own page, linked from the landing page and never from the app', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public/abhyas/index.html')));
  assert.match(read('public/index.html'), /href="\/abhyas\/"/);
  for (const f of ['public/app/index.html', 'public/app.js', 'public/i18n.js']) assert.doesNotMatch(read(f), /abhyas/i, f);
  // the practice page never sends a family alert and never stores what was said
  const js = read('public/abhyas/abhyas.js');
  assert.doesNotMatch(js, /\/api\/alert|\/api\/check|localStorage\.setItem\('pp\.(log|alerts)/);
});

test('practice: each caller line has its own three tap answers, scored the same as if they were said out loud', () => {
  for (const sc of Object.values(T.SCENARIOS)) {
    for (const key of sc.turns) {
      const taps = T.TAPS[key];
      assert.ok(taps, key + ' has tap answers');
      for (const lang of ['bn', 'hi', 'en']) {
        assert.equal(taps[lang].length, 3, key + ' ' + lang);
        taps[lang].forEach((text, i) => {
          assert.equal(P.classify(text), T.TAP_KINDS[i], `${key} ${lang} "${text}"`);
          assert.doesNotMatch(text, /\bsafe\b|सुरक्षित|নিরাপদ/i);
        });
      }
    }
  }
  // the three steps never show the answers in the same order
  assert.equal(new Set(T.TAP_ORDER.map((o) => o.join())).size, T.TAP_ORDER.length);
});
