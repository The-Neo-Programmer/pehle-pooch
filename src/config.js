'use strict';
// Reads settings from environment variables (and an optional .env file).
// A value that is empty or still a placeholder such as __YOUR_KEY__ counts as "not set",
// and the matching feature is switched off instead of crashing.
const fs = require('fs');

function parseEnvFile(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}

const isPlaceholder = (v) => v == null || String(v).trim() === '' || /^__.*__$/.test(String(v).trim());
const pick = (env, key, fallback = '') => (isPlaceholder(env[key]) ? fallback : String(env[key]).trim());
const num = (env, key, fallback) => {
  const n = Number(pick(env, key, ''));
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function loadConfig(processEnv = process.env, envFile = '.env') {
  let env = { ...processEnv };
  if (envFile && fs.existsSync(envFile)) env = { ...parseEnvFile(fs.readFileSync(envFile, 'utf8')), ...processEnv };
  const sttOrder = pick(env, 'STT_ORDER', 'sarvam,groq').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    port: num(env, 'PORT', 8787),
    host: pick(env, 'HOST', '0.0.0.0'),
    trustProxy: pick(env, 'TRUST_PROXY', '0') === '1',
    anthropic: {
      key: pick(env, 'ANTHROPIC_API_KEY'),
      model: pick(env, 'ANTHROPIC_MODEL', 'claude-haiku-5-5'),
      inUsdPerM: num(env, 'ANTHROPIC_INPUT_USD_PER_M', 0.10),
      outUsdPerM: num(env, 'ANTHROPIC_OUTPUT_USD_PER_M', 0.50),
      budgetUsd: num(env, 'BUDGET_USD', 0.40),
      timeoutMs: num(env, 'LLM_TIMEOUT_MS', 3500),
      dailyCap: num(env, 'DAILY_CHECK_CAP', 300),
      runOnHigh: pick(env, 'LLM_ON_HIGH', '0') === '1',
      breakerAfter: num(env, 'BREAKER_AFTER', 3), breakerSeconds: num(env, 'BREAKER_SECONDS', 60),
    },
    stt: {
      order: sttOrder,
      sarvam: { key: pick(env, 'SARVAM_API_KEY'), model: pick(env, 'SARVAM_STT_MODEL', 'saaras:v4'),
        mode: pick(env, 'SARVAM_STT_MODE', 'transcribe'), languageCode: pick(env, 'SARVAM_LANGUAGE_CODE', ''),
        url: pick(env, 'SARVAM_STT_URL', 'https://api.sarvam.ai/speech-to-text') },
      groq: { key: pick(env, 'GROQ_API_KEY'), model: pick(env, 'GROQ_STT_MODEL', 'whisper-large-v3'),
        url: 'https://api.groq.com/openai/v1/audio/transcriptions' },
      timeoutMs: num(env, 'STT_TIMEOUT_MS', 8000),
      breakerAfter: num(env, 'BREAKER_AFTER', 3), breakerSeconds: num(env, 'BREAKER_SECONDS', 60),
    },
    telegram: { token: pick(env, 'TELEGRAM_BOT_TOKEN'), chatId: pick(env, 'TELEGRAM_CHAT_ID'), perHour: num(env, 'ALERT_PER_HOUR', 20) },
    people: {
      elderName: pick(env, 'ELDER_NAME'), elderPhone: pick(env, 'ELDER_PHONE'),
      familyName: pick(env, 'FAMILY_NAME'), familyPhone: pick(env, 'FAMILY_PHONE'),
    },
    limits: {
      checkPerMin: num(env, 'RATE_CHECK_PER_MIN', 30),
      transcribePerMin: num(env, 'RATE_TRANSCRIBE_PER_MIN', 12),
      alertPerMin: num(env, 'RATE_ALERT_PER_MIN', 6),
      maxAudioBytes: num(env, 'MAX_AUDIO_BYTES', 4 * 1024 * 1024),
    },
  };
}

module.exports = { loadConfig, parseEnvFile, isPlaceholder };
