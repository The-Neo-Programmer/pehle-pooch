'use strict';
// OPTIONAL. Makes recorded voice files for the fixed replies, so the app speaks them even on phones with no Bengali voice.
// UNVERIFIED: the endpoint, field names and voice names below come from memory of Sarvam's text-to-speech API and must be
// checked against https://docs.sarvam.ai before relying on this. If a call fails, the app still works with captions.
// Run:  SARVAM_API_KEY=... node scripts/make_tts.js     then listen to every file with a Bengali speaker before using it.
const fs = require('fs');
const path = require('path');
const T = require('../src/templates');
const key = process.env.SARVAM_API_KEY;
if (!key || /^__.*__$/.test(key)) { console.log('Set SARVAM_API_KEY first.'); process.exit(1); }
const URL_ = process.env.SARVAM_TTS_URL || 'https://api.sarvam.ai/text-to-speech';
const MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
const LANGS = { bn: 'bn-IN', en: 'en-IN' };
const out = path.join(__dirname, '..', 'public', 'audio');
fs.mkdirSync(out, { recursive: true });

(async () => {
  for (const reply of ['HIGH', 'UNSURE', 'ASK', 'RETRY', 'NONE_OF_THESE']) {
    for (const [lang, code] of Object.entries(LANGS)) {
      const text = T.fill(T[reply][lang], { family: lang === 'bn' ? 'পরিবারের কাউকে' : 'your family' });
      const res = await fetch(URL_, {
        method: 'POST',
        headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ text, target_language_code: code, model: MODEL }),
      });
      if (!res.ok) { console.log(`${reply}-${lang}: failed (${res.status})`); continue; }
      const j = await res.json();
      const b64 = j.audios && j.audios[0];
      if (!b64) { console.log(`${reply}-${lang}: no audio in response`); continue; }
      fs.writeFileSync(path.join(out, `${reply}-${lang}.wav`), Buffer.from(b64, 'base64'));
      console.log(`${reply}-${lang}: saved`);
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
