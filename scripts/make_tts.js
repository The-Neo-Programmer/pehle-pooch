'use strict';
// Records every fixed line (src/templates.js) once, in Bengali, Hindi and English, with Sarvam Bulbul text-to-speech.
// Output: public/audio/<lang>/<KEY>.mp3 plus public/audio/manifest.json (which the app reads). The files are committed,
// so the app never calls a speech service at run time and speaks Bengali and Hindi on any phone.
// Cost: one-time, about 6,000 characters in all (Sarvam bills per character from signup credits). Existing files are
// skipped, so re-running only records new or changed lines (use --force to re-record everything).
// Run:  node scripts/make_tts.js [--force] [--only KEY,KEY] [--lang bn,hi]      (reads SARVAM_API_KEY from .env)
// API checked against docs.sarvam.ai (12 Dec 2026): POST /text-to-speech, header api-subscription-key,
// body { text, language_code, model, speaker, pace, speech_sample_rate, output_audio_codec }, response { audios: [base64] }.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const T = require('../src/templates');

const ROOT = path.join(__dirname, '..');
try { // tiny .env reader, so the key never has to be typed on the command line
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) { /* no .env: fine */ }

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const force = process.argv.includes('--force');
const only = arg('--only') ? arg('--only').split(',') : null;
const langs = arg('--lang') ? arg('--lang').split(',') : T.LANGS;
const key = process.env.SARVAM_API_KEY;
if (!key || /^__.*__$/.test(key)) { console.log('Set SARVAM_API_KEY in .env first.'); process.exit(1); }

const URL_ = process.env.SARVAM_TTS_URL || 'https://api.sarvam.ai/text-to-speech';
const MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
const SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'ritu';
const CALLER_SPEAKER = process.env.SARVAM_TTS_CALLER || 'rahul'; // practice-call "scammer" (CALLER_* lines): a clearly different voice
const PACE = Number(process.env.SARVAM_TTS_PACE || 0.9); // a little slower than normal, for older listeners
const CODE = { bn: 'bn-IN', hi: 'hi-IN', en: 'en-IN' };
const OUT = path.join(ROOT, 'public', 'audio');

(async () => {
  const keys = T.CLIP_KEYS.filter((k) => !only || only.includes(k));
  const index = path.join(OUT, 'manifest.json');
  const old = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, 'utf8')) : { files: [], text: {} };
  const textHash = Object.assign({}, old.text || {});
  let chars = 0, made = 0, failed = 0;
  for (const lang of langs) {
    fs.mkdirSync(path.join(OUT, lang), { recursive: true });
    for (const k of keys) {
      const text = T.spoken(k, lang);
      const rel = `${lang}/${k}.mp3`, file = path.join(OUT, rel);
      const caller = k.startsWith('CALLER_');
      const speaker = caller ? CALLER_SPEAKER : SPEAKER, pace = caller ? 1 : PACE; // the practice caller speaks at normal pace
      const hash = crypto.createHash('sha1').update(`${MODEL}|${speaker}|${caller ? '' : pace}|${text}`).digest('hex').slice(0, 12);
      if (!force && fs.existsSync(file) && textHash[rel] === hash) continue; // same words, same voice: keep
      const res = await fetch(URL_, {
        method: 'POST',
        headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ text, language_code: CODE[lang], model: MODEL, speaker, pace,
          speech_sample_rate: 22050, output_audio_codec: 'mp3', enable_preprocessing: true }),
        signal: AbortSignal.timeout(30000),
      }).catch((e) => ({ ok: false, status: e.name }));
      if (!res.ok) {
        let why = ''; try { why = JSON.stringify((await res.json()).error || '').slice(0, 200); } catch (e) { /* no body */ }
        console.log(`${rel}: failed (${res.status}) ${why}`); failed++; continue;
      }
      const j = await res.json();
      const b64 = j.audios && j.audios[0];
      if (!b64) { console.log(`${rel}: no audio in response`); failed++; continue; }
      fs.writeFileSync(file, Buffer.from(b64, 'base64'));
      // Sarvam returns 128 kbit/s; speech needs far less. If ffmpeg is installed, shrink to 40 kbit/s mono (about 3x smaller).
      const tmp = file + '.tmp.mp3';
      const ff = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-ac', '1', '-b:a', '40k', tmp]);
      if (ff.status === 0 && fs.existsSync(tmp)) fs.renameSync(tmp, file); else if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      textHash[rel] = hash; chars += text.length; made++;
      console.log(`${rel}: saved (${Math.round(fs.statSync(file).size / 1024)} KB, ${text.length} chars)`);
    }
  }
  // the manifest lists every clip on disk, so the app knows which lines it can play
  const files = [];
  for (const lang of T.LANGS) for (const k of T.CLIP_KEYS) if (fs.existsSync(path.join(OUT, lang, `${k}.mp3`))) files.push(`${lang}/${k}.mp3`);
  fs.writeFileSync(index, JSON.stringify({ model: MODEL, speaker: SPEAKER, callerSpeaker: CALLER_SPEAKER, pace: PACE, files, text: textHash }, null, 1) + '\n');
  console.log(`\nRecorded ${made} clips (${chars} characters), ${failed} failed. ${files.length} clips listed in public/audio/manifest.json.`);
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error(e.message); process.exit(1); });
