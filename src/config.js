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

const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
// An order written before second keys existed (e.g. STT_ORDER=sarvam,groq) still gets them: 'x2' goes right after 'x'.
const withSecondKeys = (order) => order.flatMap((n) => (['sarvam', 'groq'].includes(n) && !order.includes(n + '2') ? [n, n + '2'] : [n]));
const GROQ_CHAT = 'https://api.groq.com/openai/v1/chat/completions';
const GEMINI_CHAT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

// LLM chain, tried in order until one answers; after the last one the rules decide alone.
// Default: Anthropic (only if a key is set; paid) -> Groq key 1 -> Groq key 2 -> Google Gemini (all free tiers).
function buildLlm(env) {
  const order = withSecondKeys(list(pick(env, 'LLM_PROVIDERS', 'anthropic,groq,groq2,gemini')));
  const groqModels = list(pick(env, 'GROQ_LLM_MODELS', 'openai/gpt-oss-120b,qwen/qwen3.8-27b'));
  const groq = (label, key) => groqModels.map((model) => ({ kind: 'openai', label, url: GROQ_CHAT, key, model, jsonMode: true,
    reasoningEffort: /gpt-oss/.test(model) ? 'low' : '', inUsdPerM: 0, outUsdPerM: 0 })); // free tier: no spend
  const providers = [];
  for (const name of order) {
    if (name === 'anthropic' && pick(env, 'ANTHROPIC_API_KEY')) {
      providers.push({ kind: 'anthropic', key: pick(env, 'ANTHROPIC_API_KEY'), model: pick(env, 'ANTHROPIC_MODEL', 'claude-haiku-5-5'),
        inUsdPerM: num(env, 'ANTHROPIC_INPUT_USD_PER_M', 0.10), outUsdPerM: num(env, 'ANTHROPIC_OUTPUT_USD_PER_M', 0.50) });
    }
    if (pick(env, 'GROQ_LLM', '1') !== '0') {
      if (name === 'groq' && pick(env, 'GROQ_API_KEY')) providers.push(...groq('groq', pick(env, 'GROQ_API_KEY')));
      if (name === 'groq2' && pick(env, 'GROQ_API_KEY_2')) providers.push(...groq('groq2', pick(env, 'GROQ_API_KEY_2')));
    }
    if (name === 'gemini' && pick(env, 'GEMINI_API_KEY')) {
      providers.push({ kind: 'openai', label: 'gemini', url: GEMINI_CHAT, key: pick(env, 'GEMINI_API_KEY'),
        model: pick(env, 'GEMINI_MODEL', 'gemini-flash-latest'), jsonMode: pick(env, 'GEMINI_JSON_MODE', '0') === '1',
        reasoningEffort: pick(env, 'GEMINI_REASONING_EFFORT', ''), inUsdPerM: 0, outUsdPerM: 0 });
    }
  }
  return {
    providers,
    budgetUsd: num(env, 'BUDGET_USD', 0.40),             // hard cap for paid providers only
    timeoutMs: num(env, 'LLM_TIMEOUT_MS', 3000),          // per provider
    totalTimeoutMs: num(env, 'LLM_TOTAL_TIMEOUT_MS', 6000), // whole chain
    dailyCap: num(env, 'DAILY_CHECK_CAP', 800),           // below Groq's free 1,000 requests/day per model
    runOnHigh: pick(env, 'LLM_ON_HIGH', '0') === '1',
    breakerAfter: num(env, 'BREAKER_AFTER', 3), breakerSeconds: num(env, 'BREAKER_SECONDS', 60),
  };
}

const sarvamCfg = (env, key) => ({ key, model: pick(env, 'SARVAM_STT_MODEL', 'saaras:v4'),
  mode: pick(env, 'SARVAM_STT_MODE', 'transcribe'), languageCode: pick(env, 'SARVAM_LANGUAGE_CODE', ''),
  url: pick(env, 'SARVAM_STT_URL', 'https://api.sarvam.ai/speech-to-text') });
const groqSttCfg = (env, key) => ({ key, model: pick(env, 'GROQ_STT_MODEL', 'whisper-large-v3'),
  url: 'https://api.groq.com/openai/v1/audio/transcriptions' });

function loadConfig(processEnv = process.env, envFile = '.env') {
  let env = { ...processEnv };
  if (envFile && fs.existsSync(envFile)) env = { ...parseEnvFile(fs.readFileSync(envFile, 'utf8')), ...processEnv };
  const sttOrder = withSecondKeys(list(pick(env, 'STT_ORDER', 'sarvam,sarvam2,groq,groq2')));
  return {
    port: num(env, 'PORT', 8787),
    host: pick(env, 'HOST', '0.0.0.0'),
    trustProxy: pick(env, 'TRUST_PROXY', '0') === '1',
    llm: buildLlm(env),
    stt: {
      order: sttOrder,
      sarvam: sarvamCfg(env, pick(env, 'SARVAM_API_KEY')),
      sarvam2: sarvamCfg(env, pick(env, 'SARVAM_API_KEY_2')),   // second Sarvam key, same settings
      groq: groqSttCfg(env, pick(env, 'GROQ_API_KEY')),
      groq2: groqSttCfg(env, pick(env, 'GROQ_API_KEY_2')),
      timeoutMs: num(env, 'STT_TIMEOUT_MS', 8000),
      breakerAfter: num(env, 'BREAKER_AFTER', 3), breakerSeconds: num(env, 'BREAKER_SECONDS', 60),
    },
    telegram: { token: pick(env, 'TELEGRAM_BOT_TOKEN'), chatId: pick(env, 'TELEGRAM_CHAT_ID'), perHour: num(env, 'ALERT_PER_HOUR', 20),
      botUsername: pick(env, 'TELEGRAM_BOT_USERNAME') || 'PehlePoochBot', pairSecret: pick(env, 'PAIR_SECRET') },
    people: {
      elderName: pick(env, 'ELDER_NAME'), elderPhone: pick(env, 'ELDER_PHONE'),
      familyName: pick(env, 'FAMILY_NAME'), familyPhone: pick(env, 'FAMILY_PHONE'),
    },
    limits: {
      checkPerMin: num(env, 'RATE_CHECK_PER_MIN', 30),
      transcribePerMin: num(env, 'RATE_TRANSCRIBE_PER_MIN', 12),
      alertPerMin: num(env, 'RATE_ALERT_PER_MIN', 6),
      pairPerMin: num(env, 'RATE_PAIR_PER_MIN', 40),
      maxAudioBytes: num(env, 'MAX_AUDIO_BYTES', 4 * 1024 * 1024),
    },
  };
}

module.exports = { loadConfig, parseEnvFile, isPlaceholder };
